import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { unzipSync, zipSync, strToU8 } from 'fflate'
import { CLIENT_DEFAULT_TTS_CONFIG, normalizePluginConfig } from '../client/api.ts'
import {
  extractTurnsFromChatSnapshot,
  parseReplyToMindMapBranches,
} from '../client/chat-integration/chat-snapshot-parser.ts'
import { ReadingSpaceUiStore } from '../client/state.ts'
import { CHAT_OPERATION_GROUPS, QUICK_CHAT_OPERATIONS, searchChatOperations } from '../client/chat-integration/chat-operation-catalog.ts'
import { resizeMiniPanel } from '../client/mini-panel-geometry.ts'
import { executeVisualWidgetGeneration, handleInternalPanelApi, StandaloneBridgeController } from '../host/bridge-server.ts'
import { ReadingSpaceChatActions } from '../host/chat-actions.ts'
import { ReadingSpaceConfigManager } from '../host/config-manager.ts'
import { parseMindMapJsonResilient } from '../host/dsh-query-service.ts'
import { parseBingHtml, parseYoudaoHtml, parseYoudaoJsonApi } from '../host/online-dictionary-service.ts'
import { handleBundledAssetRoute, handleRawContentRoute } from '../host/raw-routes.ts'
import { createNoteOrganizerSkillProvider, detectNoteOrganizerEnvironment } from '../host/note-organizer-service.ts'
import { encodeQrSvgDataUrl, parseRawCookieString, WeReadSyncService } from '../host/weread-sync-service.ts'
import {
  ANNOTATION_SYMBOL_PRESETS,
  analyzeHighlightsForOrganize,
  applyNoteOrganizerConfigPatch,
  buildAiCustomizeNoteOrganizerPrompt,
  buildOcrInstallPrompt,
  DEFAULT_ANNOTATION_SYMBOLS,
  DEFAULT_NOTE_ORGANIZE_MODES,
  DEFAULT_NOTE_ORGANIZER_SETTINGS,
  ESSENCE_VISUAL_LAYOUTS,
  isBuiltinModeCustomized,
  normalizeNoteOrganizerSettings,
  renderNoteOrganizerSkill,
  restoreAllNoteOrganizerDefaults,
  restoreBuiltinModeTemplate,
  restoreDefaultSymbols,
} from './note-organizer.ts'
import { buildReadingSpaceIntentPrompt, CHAT_OPERATION_MENU_PROMPT, CHAT_SHORTCUT_SOURCE, DEFAULT_CHAT_ALIASES, DEFAULT_CHAT_PROMPTS, isChatOperationMenuRequest, isPanelPrompt, isReadingSpaceToolEnabled, matchChatAlias, normalizeChatIntegration, restoreChatPromptDefaults } from './chat-shortcuts.ts'
import { isLookupMarkDue } from './lookup-review.ts'
import { findGuideSections, readGuideSections } from './user-guide.ts'
import { buildVisualReplySystemPrompt, extractStandaloneSvgFromWidget, sanitizeVisualWidgetHtml } from './visual-widget.ts'
import { TOOLBAR_REGISTRY } from './toolbar-registry.ts'
import { zhCN } from '../i18n/locales/zh-CN/index.ts'
import { DEFAULT_READING_STATUS_STYLES, normalizeReadingStatusStyles } from './types.ts'
import { normalizeHighlightColor, parseWeReadExportText, ReadingSpaceVaultStore } from './vault-store.ts'
import type { OptimizedHighlight } from './types.ts'

test('chat shortcuts persist enabled prompts, keep custom entries on reset and match only the leading alias', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-chat-shortcuts-'))
  const originalHome = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    await rm(root, { recursive: true, force: true })
  })
  const config = new ReadingSpaceConfigManager()
  const bridge = new StandaloneBridgeController(config)
  const defaults = await handleInternalPanelApi(config, bridge, 'config.chatShortcuts', {})
  assert.deepEqual(defaults, {
    chatAliases: DEFAULT_CHAT_ALIASES,
    chatPrompts: DEFAULT_CHAT_PROMPTS,
    chatIntegration: normalizeChatIntegration(undefined),
    dismissedVisualWidgetIds: [],
  })
  assert.equal(matchChatAlias('RS', DEFAULT_CHAT_ALIASES), '')
  assert.equal(matchChatAlias('＃ＲＳ： 导入 PDF', DEFAULT_CHAT_ALIASES), '导入 PDF')
  assert.equal(isChatOperationMenuRequest(CHAT_OPERATION_MENU_PROMPT), true)
  assert.equal(isChatOperationMenuRequest(`保留输入框里的草稿\r\n\r\n${CHAT_OPERATION_MENU_PROMPT}。`), true)
  assert.equal(isChatOperationMenuRequest(`如何${CHAT_OPERATION_MENU_PROMPT}？`), false)
  for (const text of ['@rs', '/rs', 'rs工具', '试试 rs', 'rs.txt', '`rs`']) {
    assert.equal(matchChatAlias(text, DEFAULT_CHAT_ALIASES), undefined)
  }

  const custom = { id: 'custom-1', title: '阅读计划', text: '整理今天的阅读计划', enabled: true }
  const edited = { ...DEFAULT_CHAT_PROMPTS[0], title: '先核对附件', enabled: false }
  await handleInternalPanelApi(config, bridge, 'config.update', {
    chatAliases: [' #追读 ', '＃追读', 'Ｒｅａｄ', '@rs', '/rs'],
    chatPrompts: [edited, custom, { ...custom, title: '重复' }],
  })
  const reopened = new ReadingSpaceConfigManager()
  const saved = await reopened.load()
  assert.deepEqual(saved.chatAliases, ['#追读', 'read'])
  assert.deepEqual(saved.chatPrompts, [edited, custom])
  assert.equal(matchChatAlias('#追读 阅读提醒', saved.chatAliases!), '阅读提醒')
  assert.equal(matchChatAlias('READ', saved.chatAliases!), '')
  assert.equal(matchChatAlias('#rs', saved.chatAliases!), undefined)
  assert.deepEqual(restoreChatPromptDefaults(saved.chatPrompts!), [...DEFAULT_CHAT_PROMPTS, custom])

  await handleInternalPanelApi(config, bridge, 'config.update', { chatAliases: [], chatPrompts: [] })
  const empty = await reopened.load()
  assert.deepEqual(empty.chatAliases, [])
  assert.deepEqual(empty.chatPrompts, [])
})

test('chat integration switches merge and persist independently and guard only their own operations', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-chat-integration-'))
  const originalHome = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    await rm(root, { recursive: true, force: true })
  })
  const config = new ReadingSpaceConfigManager({ chatAliases: ['#我的书'] })
  const bridge = new StandaloneBridgeController(config)
  await config.load()
  assert.deepEqual(config.getChatIntegration(), {
    aliasesEnabled: true,
    slashCommandEnabled: true,
    panelsEnabled: true,
    toolsEnabled: true,
    visualReplyMode: 'on_demand',
    visualReplyPlacement: 'turn_tail',
    visualAutoOpenSidebar: true,
    visualAutoOpenQuickHub: true,
    visualShowHistory: true,
    visualAutoSaveHistory: true,
  })
  await Promise.all([
    handleInternalPanelApi(config, bridge, 'config.update', { chatIntegration: { aliasesEnabled: false, panelsEnabled: false } }),
    handleInternalPanelApi(config, bridge, 'config.update', { chatIntegration: { slashCommandEnabled: false, panelsEnabledTypo: true } }),
  ])
  const reopened = new ReadingSpaceConfigManager()
  assert.deepEqual((await reopened.load()).chatAliases, ['#我的书'])
  assert.deepEqual(reopened.getChatIntegration(), {
    aliasesEnabled: false,
    slashCommandEnabled: false,
    panelsEnabled: false,
    toolsEnabled: true,
    visualReplyMode: 'on_demand',
    visualReplyPlacement: 'turn_tail',
    visualAutoOpenSidebar: true,
    visualAutoOpenQuickHub: true,
    visualShowHistory: true,
    visualAutoSaveHistory: true,
  })
  assert.equal(isReadingSpaceToolEnabled('rs_help', reopened.getChatIntegration()), true)
  assert.equal(isReadingSpaceToolEnabled('rs_prepare_action', reopened.getChatIntegration()), false)

  const actions = new ReadingSpaceChatActions(reopened)
  const signal = new AbortController().signal
  const menu = { sessionId: 'session-switches', menuSeq: 7, kind: 'import_pdf' }
  await assert.rejects(actions.prepareFromMenu(menu, signal), { statusCode: 403 })
  await assert.rejects(actions.apply('unused', { kind: 'import_pdf' }, signal), { statusCode: 403 })
  await handleInternalPanelApi(reopened, bridge, 'config.update', { chatIntegration: { panelsEnabled: true, toolsEnabled: false } })
  assert.equal(isReadingSpaceToolEnabled('rs_help', reopened.getChatIntegration()), false)
  assert.equal(isReadingSpaceToolEnabled('rs_prepare_action', reopened.getChatIntegration()), false)
  actions.sessionQuery = {
    async observeSession() {
      return {
        events: [{ type: 'user/message', seq: 7, data: { source: { kind: CHAT_SHORTCUT_SOURCE, readingSpaceMenuTurn: 1 } } }],
        [Symbol.dispose]() {},
      }
    },
  }
  const result = await actions.prepareFromMenu(menu, signal)
  assert.equal(result.kind, 'import_pdf')
  assert.deepEqual(await actions.get(result.id), result)
  assert.equal(isPanelPrompt(DEFAULT_CHAT_PROMPTS[0]), true)
  assert.equal(isPanelPrompt({ ...DEFAULT_CHAT_PROMPTS[0], text: '用户改成文字提示词' }), false)
})

test('the full chat catalog has unique entries and finds actions by keyword and destination', () => {
  const entries = CHAT_OPERATION_GROUPS.flatMap(({ entries }) => entries)
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length)
  assert.deepEqual(QUICK_CHAT_OPERATIONS.map(({ id }) => id), ['import_pdf', 'library', 'resume', 'collect_excerpts', 'reading_reminder', 'guide'])
  const pdf = searchChatOperations('ＰＤＦ 页码').flatMap(({ entries }) => entries)
  assert.ok(pdf.some(({ id }) => id === 'pdf-page'))
  assert.ok(searchChatOperations('PDF页码').some(({ entries }) => entries.some(({ id }) => id === 'pdf-page')))
  const paste = searchChatOperations('WeRead 粘贴').flatMap(({ entries }) => entries)
  assert.deepEqual(paste[0]?.link, { kind: 'weread', tab: 'paste' })
  const settings = searchChatOperations('关闭 工具').flatMap(({ entries }) => entries)
  assert.ok(settings.some(({ id }) => id === 'dialogue'))
  assert.deepEqual(searchChatOperations('无此功能 -检验-'), [])
  for (const [query, id] of [
    ['微信读书续期', 'weread-connector'],
    ['历史图表', 'visual-charts-history'],
    ['导入SVG', 'visual-charts-import'],
    ['经典卡片', 'bookshelf'],
    ['原书章节排序', 'manage-highlights'],
  ] as const) {
    assert.ok(searchChatOperations(query).some(({ entries }) => entries.some((entry) => entry.id === id)))
  }
  assert.match(buildReadingSpaceIntentPrompt(true, true), /rs_prepare_action/)
  assert.match(buildReadingSpaceIntentPrompt(true, false), /rs_help/)
  assert.doesNotMatch(buildReadingSpaceIntentPrompt(true, false), /rs_prepare_action/)
  assert.equal(buildReadingSpaceIntentPrompt(false, true), '')
  const ui = new ReadingSpaceUiStore()
  ui.openArchiveImportModal('weread', { tab: 'paste', text: '导出的阅读笔记' })
  assert.deepEqual(ui.getSnapshot().archiveWeReadImport, { tab: 'paste', text: '导出的阅读笔记' })
  ui.consumeArchiveQuickModal()
  assert.equal(ui.getSnapshot().archiveWeReadImport, null)
  ui.openBackupRestore()
  assert.equal(ui.getSnapshot().activeSpace, 'data')
  assert.ok(ui.getSnapshot().backupRestoreRequested)
})

test('same-title quick notes have independent Markdown files and concurrent upserts preserve both', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-quick-note-path-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new ReadingSpaceVaultStore(root)
  const args = { title: '同名阅读待办', kind: 'todo' as const, tags: [] }
  const [first, second] = await Promise.all([
    store.upsertQuickNote({ ...args, clientNoteId: 'first', content: '第一条正文' }),
    store.upsertQuickNote({ ...args, clientNoteId: 'second', content: '第二条正文' }),
  ])
  assert.notEqual(first.notePath, second.notePath)
  assert.equal((await store.listQuickNotes()).length, 2)
  assert.match(await readFile(join(root, first.notePath), 'utf8'), /第一条正文/)
  assert.match(await readFile(join(root, second.notePath), 'utf8'), /第二条正文/)
  const retry = await store.upsertQuickNote({ ...args, clientNoteId: 'first', content: '本条已更新' })
  assert.equal(retry.notePath, first.notePath)
  assert.match(await readFile(join(root, second.notePath), 'utf8'), /第二条正文/)
})

test('operation menu replays its own turn and never replaces a saved action during preparation', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-operation-menu-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const store = config.getStore()
  const signal = new AbortController().signal
  const pdf = Buffer.from('%PDF-1.7\nSelected menu attachment\n')
  const fileMessage = (seq: number, name: string) => ({
    type: 'user/message', seq,
    data: { source: { kind: 'user' }, content: [{ type: 'file', attachment: { name, bytes: pdf.length, attachmentId: String(seq) } }] },
  })
  const events = [
    { type: 'turn/start', seq: 1, data: {} }, fileMessage(2, '上一轮.pdf'),
    { type: 'turn/end', seq: 3, data: {} }, { type: 'turn/start', seq: 4, data: {} }, fileMessage(5, '这一轮.pdf'),
    { type: 'user/message', seq: 6, data: { source: { kind: CHAT_SHORTCUT_SOURCE, readingSpaceMenuTurn: 2 } } },
    { type: 'turn/end', seq: 7, data: {} }, { type: 'turn/start', seq: 8, data: {} }, fileMessage(9, '下一轮.pdf'),
  ]
  const reads: string[] = []
  const first = new ReadingSpaceChatActions(config)
  const second = new ReadingSpaceChatActions(config)
  for (const service of [first, second]) {
    service.sessionQuery = { async observeSession(id) { return { events: id === 'session-menu' ? events : [], [Symbol.dispose]() {} } } }
    service.attachments = { async *readFileStream(file) { reads.push(file.attachmentId); yield pdf } }
  }
  const menu = { sessionId: 'session-menu', menuSeq: 6 }
  const pdfRequest = { ...menu, kind: 'import_pdf' }
  await assert.rejects(first.prepareFromMenu({ ...pdfRequest, menuSeq: 5 }, signal), /不可用/)
  await assert.rejects(first.prepareFromMenu({ ...pdfRequest, sessionId: 'other-session' }, signal), /不可用/)
  const [a, b] = await Promise.all([first.prepareFromMenu(pdfRequest, signal), second.prepareFromMenu(pdfRequest, signal)])
  assert.equal(a.kind, 'import_pdf')
  assert.deepEqual(a, b)
  assert.deepEqual(a.files, [{ name: '这一轮.pdf', bytes: pdf.length }])
  const imported = await first.apply(a.id, { kind: 'import_pdf', fileIndex: 0, title: '清单演示' }, signal)
  assert.deepEqual(reads, ['5'])
  assert.deepEqual(await second.prepareFromMenu(pdfRequest, signal), imported)

  for (let i = 0; i < 10; i++) {
    await store.createOrUpdateArchiveDocument({ id: `demo-menu-${i}`, title: `清单选书 ${i}`, content: '阅读提醒测试' })
  }
  const reminder = await first.prepareFromMenu({ ...menu, kind: 'reading_reminder' }, signal)
  assert.equal(reminder.kind, 'reading_reminder')
  const target = (await store.listArchives()).find(({ id }) => !reminder.archives.some((item) => item.id === id))
  assert.ok(target)
  const dueAt = Date.now() + 60_000
  const submission = { kind: reminder.kind, archiveId: target.id, title: '阅读新检索的文献', dueAt }
  const saved = await second.apply(reminder.id, submission, signal)
  assert.equal(saved.kind, 'reading_reminder')
  assert.equal(saved.result?.archiveId, target.id)
  assert.deepEqual(await first.prepareFromMenu({ ...menu, kind: 'reading_reminder' }, signal), saved)
  assert.equal((await store.listQuickNotes()).filter(({ clientNoteId }) => clientNoteId === saved.result?.noteId).length, 1)

  const ui = new ReadingSpaceUiStore()
  ui.navigateToReader('last-workbench-book')
  ui.openReaderInMiniPanel(target.id, undefined, { fromChat: true, pageNumber: 2 })
  assert.equal(ui.getSnapshot().miniPanels.reader.open, true)
  assert.deepEqual(ui.getSnapshot().readerPageTarget, { archiveId: target.id, pageNumber: 2 })
})

test('chat action drafts use the current attachment and apply each selected library operation durably', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-chat-actions-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const store = config.getStore()
  const actions = new ReadingSpaceChatActions(config)
  const signal = new AbortController().signal
  const first = Buffer.from('%PDF-1.7\nFirst sample\n')
  const second = Buffer.from('%PDF-1.7\nSecond sample\n')
  const firstRef = { attachmentId: 'first-file', name: 'sample.PDF', bytes: first.length }
  const secondRef = { attachmentId: 'second-file', name: 'sample.PDF', bytes: second.length }
  const reads: string[] = []
  actions.attachments = {
    async *readFileStream(ref) {
      reads.push(ref.attachmentId)
      yield ref.attachmentId === firstRef.attachmentId ? first : second
    },
  }
  const fileMessage = (file: typeof firstRef) => ({
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'file', attachment: file }] },
  })
  let attached: typeof firstRef[] = []
  actions.sessionQuery = {
    async observeSession() {
      return {
        events: [
          fileMessage(secondRef),
          { type: 'turn/end', data: {} },
          { type: 'turn/start', data: {} },
          { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '@/Users/example/local.pdf' }] } },
          ...attached.map(fileMessage),
          { type: 'tool/call', data: { callId: 'call-1' } },
        ],
        [Symbol.dispose]() {},
      }
    },
  }
  const preparePdf = () => actions.prepare({ kind: 'import_pdf' }, 'session-1', 'call-1', signal)
  const picker = await preparePdf()
  assert.equal(picker.kind, 'import_pdf')
  assert.deepEqual(picker.files, [])
  assert.deepEqual(reads, [])
  attached = [firstRef]
  const draft = await preparePdf()
  assert.equal(draft.kind, 'import_pdf')
  assert.deepEqual(draft.files, [{ name: 'sample.PDF', bytes: first.length }])
  assert.deepEqual(reads, [])
  await assert.rejects(actions.apply(draft.id, { kind: 'import_pdf', fileIndex: 1, title: '样本' }, signal), /请选择/)
  const pdfSubmission = { kind: 'import_pdf', fileIndex: 0, title: '样本', tags: ['测试'] }
  const [saved, retry] = await Promise.all([
    actions.apply(draft.id, pdfSubmission, signal),
    actions.apply(draft.id, pdfSubmission, signal),
  ])
  assert.deepEqual(saved, retry)
  assert.equal(saved.kind, 'import_pdf')
  assert.ok(saved.result)
  assert.deepEqual(await readFile((await store.resolveArchiveFile(saved.result.archiveId)).absPath), first)
  assert.deepEqual(await new ReadingSpaceChatActions(config).get(saved.id), saved)
  assert.deepEqual(reads, ['first-file'])
  const repeatDraft = await preparePdf()
  const repeated = await actions.apply(repeatDraft.id, { ...pdfSubmission, title: '改名的同一份' }, signal)
  assert.equal(repeated.kind, 'import_pdf')
  assert.deepEqual(repeated.result, { ...saved.result, existing: true })
  attached = [secondRef]
  const other = await actions.apply((await preparePdf()).id, pdfSubmission, signal)
  assert.equal(other.kind, 'import_pdf')
  assert.ok(other.result)
  assert.notEqual(other.result.archiveId, saved.result.archiveId)
  assert.deepEqual(await readFile((await store.resolveArchiveFile(other.result.archiveId)).absPath), second)
  assert.deepEqual(await readFile((await store.resolveArchiveFile(saved.result.archiveId)).absPath), first)

  const cited = await store.upsertHighlight({ id: 'selection-a', filePath: 'test.md', content: '关键词：第一条', sourceTitle: '资料' })
  await store.upsertHighlight({ id: 'selection-b', filePath: 'test.md', content: '关键词：第二条', sourceTitle: '资料' })
  const excerpts = await actions.prepare({ kind: 'collect_excerpts', query: '关键词' }, 'session-1', 'call-1', signal)
  await assert.rejects(actions.apply(excerpts.id, { kind: excerpts.kind, selectedIds: ['outside'] }, signal), /这条回答/)
  await actions.apply(excerpts.id, { kind: excerpts.kind, selectedIds: [cited.id] }, signal)
  assert.deepEqual((await store.listSynapsePrompts()).map((item) => item.content), [cited.content])
  const diagram = await actions.prepare({ kind: 'collect_excerpts', query: '关键词' }, 'session-1', 'call-excerpts-diagram', signal)
  assert.equal(diagram.kind, 'collect_excerpts')
  assert.equal(diagram.excerpts.find(({ id }) => id === cited.id)?.origin?.target, cited.filePath)
  const selection = { kind: diagram.kind, selectedIds: [cited.id, 'selection-b'], target: 'mindmap' }
  const mapped = await actions.apply(diagram.id, selection, signal)
  assert.equal(mapped.kind, 'collect_excerpts')
  assert.ok(mapped.result?.mindMap)
  const doc = (await store.listMindMaps()).find(({ id }) => id === mapped.result?.mindMap?.id)
  assert.deepEqual(doc?.root.children[0].children[0].children.map(({ linkedHighlightId }) => linkedHighlightId).sort(),
    [cited.id, 'selection-b'].sort())
  assert.deepEqual(await actions.apply(diagram.id, selection, signal), mapped)

  const reminder = await actions.prepare({
    kind: 'reading_reminder', archiveId: saved.result.archiveId, title: '读第二页', delayMinutes: 20,
  }, 'session-1', 'call-1', signal)
  assert.equal(reminder.kind, 'reading_reminder')
  assert.ok(reminder.dueAt)
  const reminderSubmission = { kind: reminder.kind, archiveId: saved.result.archiveId, title: reminder.title, dueAt: Math.ceil(reminder.dueAt) }
  const updated = await actions.apply(reminder.id, reminderSubmission, signal)
  assert.equal(updated.kind, 'reading_reminder')
  assert.ok(updated.result)
  const dueAt = reminderSubmission.dueAt + 60_000
  await actions.apply(reminder.id, { ...reminderSubmission, dueAt, recurrence: 'weekly' }, signal)
  const notes = await store.listQuickNotes()
  assert.equal(notes.length, 1)
  assert.equal(notes[0].clientNoteId, updated.result.noteId)
  assert.equal(notes[0].dueAt, dueAt)
  assert.equal(notes[0].linkedArchiveId, saved.result.archiveId)
  assert.equal(notes[0].recurrence, 'weekly')
})

test('chat panels agree with the latest batch and let the user choose between matching volumes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-chat-panel-choices-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const store = config.getStore()
  const upper = await store.createOrUpdateArchiveDocument({ title: '书名 上卷', content: '上卷原文' })
  const lower = await store.createOrUpdateArchiveDocument({ title: '书名 下卷', content: '下卷原文' })
  const batchTime = Date.now()
  for (let i = 0; i < 14; i++) {
    await store.upsertHighlight({
      id: `test-item-${i}`,
      filePath: upper.notePath,
      archiveId: upper.id,
      content: `第 ${i + 1} 条摘录`,
      sourceTitle: upper.title,
      updated: i < 13 ? batchTime : batchTime - 1000,
      meta: { chapterTitle: '第一章' },
    }, { recordActivity: false })
  }
  const actions = new ReadingSpaceChatActions(config)
  const signal = new AbortController().signal
  const excerpts = await actions.prepare({ kind: 'collect_excerpts' }, 'session', 'call', signal)
  assert.equal(excerpts.kind, 'collect_excerpts')
  assert.equal(excerpts.excerpts.length, 13)
  assert.ok(excerpts.excerpts.every(({ source }) => source === '书名 上卷 · 第一章'))
  assert.ok(excerpts.excerpts.every(({ id }) => id !== 'test-item-13'))
  const filtered = await actions.prepare({ kind: 'collect_excerpts', query: '书名', latestBatch: true }, 'session', 'call', signal)
  assert.equal(filtered.kind, 'collect_excerpts')
  assert.equal(filtered.excerpts.length, 13)

  const ambiguous = await actions.prepare({ kind: 'reading_reminder', query: '书名' }, 'session', 'call', signal)
  assert.equal(ambiguous.kind, 'reading_reminder')
  assert.deepEqual(new Set(ambiguous.archives.map(({ id }) => id)), new Set([upper.id, lower.id]))
  assert.equal(ambiguous.preferredArchiveId, undefined)
  const reminder = await actions.prepare({ kind: 'reading_reminder', archiveId: upper.id }, 'session', 'call', signal)
  assert.equal(reminder.kind, 'reading_reminder')
  assert.equal(reminder.preferredArchiveId, upper.id)
  assert.ok(reminder.archives.some(({ id }) => id === lower.id))
  const saved = await actions.apply(reminder.id, {
    kind: 'reading_reminder', archiveId: lower.id, title: '读下一节', dueAt: Date.now() + 60_000,
  }, signal)
  assert.equal(saved.kind, 'reading_reminder')
  assert.equal(saved.result?.archiveId, lower.id)
})

test('a text-only PDF action imports only bytes explicitly submitted through its picker', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-chat-pdf-picker-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const actions = new ReadingSpaceChatActions(config)
  const draft = await actions.prepare({ kind: 'import_pdf' }, 'session', 'call', new AbortController().signal)
  const store = config.getStore()
  const countBeforeUpload = (await store.listArchives()).length
  assert.equal(draft.kind, 'import_pdf')
  assert.deepEqual(draft.files, [])

  const server = createServer((req, res) => void handleRawContentRoute(config, req, res, actions))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const url = new URL(`http://127.0.0.1:${address.port}/readingspace/raw/chat-pdf`)
  url.search = new URLSearchParams({ id: draft.id, name: '所选文件.pdf', title: '确认后的书名', tag: '对话测试' }).toString()
  const pdf = Buffer.from('%PDF-1.7\nSample for the picker\n')
  const invalid = new URL(url)
  invalid.searchParams.set('name', '/home/user/other.pdf')
  assert.equal((await fetch(invalid, { method: 'POST', body: pdf })).ok, false)
  assert.equal((await fetch(url, { method: 'POST', body: 'not a PDF' })).ok, false)
  assert.equal((await store.listArchives()).length, countBeforeUpload)
  const response = await fetch(url, { method: 'POST', body: pdf })
  const payload = await response.json()
  assert.equal(response.status, 200, JSON.stringify(payload))
  const archive = await store.resolveArchiveFile(payload.value.result.archiveId)
  assert.equal(archive.archive?.title, '确认后的书名')
  assert.ok(archive.archive?.tags.includes('对话测试'))
  assert.deepEqual(await readFile(archive.absPath), pdf)
  assert.equal((await store.listArchives()).length, countBeforeUpload + 1)
})

test('local guide, issue statuses and toolbar index pass maintainer checks', () => {
  const syncScript = fileURLToPath(new URL('../../local/scripts/sync-user-guide.mjs', import.meta.url))
  if (!existsSync(syncScript)) return
  execFileSync(process.execPath, ['--experimental-strip-types', syncScript, '--check', '--if-local'], { stdio: 'pipe' })
})

test('bundled guide answers usage questions with matching steps and leaves unmatched questions unresolved', async () => {
  const guideUrl = new URL('../../assets/user-guide/guide.zh-CN.md', import.meta.url)
  const guideMarkdown = await readFile(guideUrl, 'utf8')
  assert.doesNotMatch(guideMarkdown, /待补实拍图/)
  const sections = readGuideSections(guideMarkdown)
  assert.equal(new Set(sections.map(({ title }) => title)).size, sections.length)
  for (const section of sections) {
    assert.ok(section.keywords.length, section.title)
    assert.match(section.markdown, /→/)
    const images = [...section.markdown.matchAll(/!\[[^\]]+\]\((images\/[a-z\d-]+\.png)\)/g)]
    assert.ok(images.length, `Missing screenshot for ${section.title}`)
    for (const [preview, path] of images) {
      assert.ok(section.markdown.includes(`[${preview}](${path})`), `Screenshot must link to its original: ${path}`)
      const png = await readFile(new URL(path, guideUrl))
      assert.equal(png.subarray(1, 4).toString(), 'PNG', path)
      assert.ok(png.readUInt32BE(16) >= 1600, `Screenshot must be at least 1600 px wide: ${path}`)
    }
  }
  const lookup = (question: string) => findGuideSections(sections, question)
  const promptDirectory = lookup('请查 ReadingSpace 对话提示词目录')[0]
  assert.equal(promptDirectory.title, '对话提示词目录')
  for (const { title, text } of DEFAULT_CHAT_PROMPTS) {
    assert.ok(promptDirectory.markdown.includes(text), `Missing bundled prompt example: ${title}`)
  }
  assert.equal(lookup('怎么恢复默认简写')[0].title, '使用与修改对话简写')
  assert.equal(lookup('怎么打开操作清单')[0].title, '用 /rs 打开操作清单')
  assert.equal(lookup('怎么关闭 AI 工具')[0].title, '开关 DSH 对话集成')
  assert.equal(lookup('怎么开启可视化回复设置')[0].title, '开关 DSH 对话集成')
  assert.equal(lookup('怎么在侧栏查看对话图表')[0].title, '查看与切换对话可视化回复')
  assert.equal(lookup('怎么收藏图表到可视化图表库')[0].title, '收藏与管理可视画布图表库')
  assert.equal(lookup('怎么收藏图表到可视画布图表库')[0].title, '收藏与管理可视画布图表库')
  assert.equal(lookup('怎么清理未收藏历史图表')[0].title, '收藏与管理可视画布图表库')
  assert.equal(lookup('怎么导入外部 SVG 或 HTML 图表')[0].title, '导入外部 SVG 或 HTML 图表')
  assert.equal(lookup('怎么用 AI 笔记整理生成笔记看板和整理长文')[0].title, '用 AI 笔记整理生成笔记看板与整理长文')
  assert.equal(lookup('怎么让 AI 帮我定制标注符号库和整理模式')[0].title, '配置 AI 笔记整理、标注符号库与 AI 引导定制')
  assert.match(lookup('可视化回复费多少 token')[0].markdown, /600～2,500 输出 Tokens/)
  assert.match(lookup('ReadingSpace 怎么导入本地 ＰＤＦ？')[0].markdown, /导入 PDF \/ EPUB \/ MD.*→ 选择文件/)
  assert.match(lookup('How do I import a local PDF in ReadingSpace?')[0].markdown, /导入 PDF \/ EPUB \/ MD.*→ 选择文件/)
  assert.match(lookup('微信读书怎么做增量同步？')[0].markdown, /「增量同步」/)
  assert.equal(lookup('微信读书远端删除怎么处理')[0].title, '处理微信读书远端删除与防风控提醒')
  assert.equal(lookup('微信读书想法本地已修订怎么看原版对照')[0].title, '修订微信读书批注并对照原版想法')
  assert.equal(lookup('怎么在生态连接器检测并续期连接')[0].title, '在生态连接器管理微信读书账号与续期')
  assert.equal(lookup('怎么切换经典进度柱卡和列表视图')[0].title, '切换藏书卡片版式、列表视图与阅读状态')
  assert.equal(lookup('怎么按原书章节位置排序卡片')[0].title, '按原书章节位置排序卡片与查看详情')
  assert.match(lookup('PDF 图表怎么框选？')[0].markdown, /框选图表\/公式/)
  assert.match(lookup('Where is WeRead sync?')[0].markdown, /「增量同步」/)
  assert.deepEqual(lookup('如何重置操作系统密码'), [])
})

test('flashcards leave the due queue after grading and return at the saved review time', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rs-due-flashcards-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const store = new ReadingSpaceVaultStore(directory)
  const grades = ['learning', 'reviewing', 'mastered'] as const
  for (const mastery of grades) {
    const mark = await store.upsertLookupMark({ filePath: 'fixture.md', term: mastery, brief: 'Definition' })
    assert.equal(isLookupMarkDue(mark, Date.now()), true)
    const graded = await store.reviewLookupMark(mark.id, mastery)
    assert.ok(graded?.nextReviewAt)
    assert.equal(isLookupMarkDue(graded, graded.nextReviewAt - 1), false)
    assert.equal(isLookupMarkDue(graded, graded.nextReviewAt), true)
  }
  assert.equal((await store.listLookupMarks()).filter((mark) => isLookupMarkDue(mark, Date.now())).length, 0)
  assert.equal(isLookupMarkDue({ mastery: 'learning' }, Date.now()), true)
  assert.equal(isLookupMarkDue({ mastery: 'mastered' }, Date.now()), false)
})

test('Activity stats count only real reading minutes, track live local highlights on delete, and support safe reset', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rs-weread-activity-'))
  const obsDir = await mkdtemp(join(tmpdir(), 'rs-obs-activity-guard-'))
  await mkdir(join(obsDir, '.obsidian'), { recursive: true })
  t.after(async () => {
    await rm(directory, { recursive: true, force: true })
    await rm(obsDir, { recursive: true, force: true })
  })
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: directory })
  const store = config.getStore()
  await store.initialize()

  // Freshly seeded standalone library starts at 0 active days without fabricated 14-day history
  const bridge = new StandaloneBridgeController(config)
  const freshOverview = await store.getOverview(bridge.getStatus())
  assert.deepEqual(await store.getActivityDays(), [])
  assert.equal(freshOverview.streakDays, 0)
  assert.deepEqual(freshOverview.activityDays, [])

  // Importing/creating archives must NOT inject phantom focus minutes
  await store.createOrUpdateArchiveDocument({
    title: '入库不送时长验证',
    content: '# 第一节\n只入库尚未阅读。',
    itemType: 'article',
  })
  assert.equal((await store.getOverview(bridge.getStatus())).streakDays, 0)

  // Manual check-in at 0 minutes lights up active day without adding fake minutes
  await store.recordReadingActivity({ checkedIn: true })
  const afterZeroCheckIn = await store.getOverview(bridge.getStatus())
  assert.equal(afterZeroCheckIn.streakDays, 1)
  assert.equal(afterZeroCheckIn.activityDays[0]?.readingMinutes, 0)
  assert.equal(afterZeroCheckIn.activityDays[0]?.checkedIn, true)

  const initial = await store.recordReadingActivity({ readingMinutes: 199, checkedIn: true })
  const legacy = { date: initial.date, readingMinutes: 199, highlightsCreated: 492, notesCreated: 2, checkedIn: true }
  const path = join(directory, '.reading-space', 'metadata', 'reading-activity.json')
  await writeFile(path, JSON.stringify([legacy]), 'utf8')
  const today = async () => (await store.getOverview(bridge.getStatus())).activityDays.find((day) => day.date === legacy.date)

  const raw = '# 《导入的书》\n作者：演示作者\n## 第一章\n> 这条微信读书摘录应收录在馆藏。'
  await store.importWeReadNotes(raw)
  await store.importWeReadNotes(raw)
  const online = {
    bookId: 'activity', title: '在线同步的书', chapterCount: 1, bookmarkCount: 1, reviewCount: 0,
    entries: [{ chapter: '第一章', quote: '同步的划线应收录在馆藏。', bookmarkId: 'fixture-mark' }],
  }
  await store.importWeReadOnlineBook(online)
  await store.importWeReadOnlineBook(online, [], true)
  assert.equal((await store.getAllHighlights({ sourceKind: 'weread' })).length, 2)
  assert.deepEqual(await store.getActivityDays(), [legacy])
  assert.deepEqual(await today(), { ...legacy, highlightsCreated: 0 })

  const prior = await store.upsertHighlight({ filePath: '旧摘录.md', content: '有可核验的旧本地摘录' }, { recordActivity: false })
  assert.equal((await today())?.highlightsCreated, 1)
  const card = await store.upsertHighlight({ filePath: '新摘录.md', content: '在 ReadingSpace 主动创建的摘录' })
  await store.upsertHighlight({ ...card, content: '编辑已有摘录' })
  assert.equal((await today())?.highlightsCreated, 2)
  await store.deleteHighlight(prior.id)
  assert.equal((await today())?.highlightsCreated, 1)
  await store.deleteHighlight(card.id)
  const verified = await today()
  assert.equal(verified?.highlightsCreated, 0)
  assert.equal(verified?.readingMinutes, 199)
  assert.equal(verified?.checkedIn, true)

  // External Obsidian vault safety guard rejects clearReadingActivity
  const obsStore = new ReadingSpaceVaultStore(obsDir, { allowStandaloneSeed: false })
  await assert.rejects(() => obsStore.clearReadingActivity(), /Obsidian/)

  // Standalone reset clears activity log and optionally clears pomodoro history
  await store.appendPomodoroHistory({ focusSeconds: 1500, noteName: '专注测试', phase: 'focus' })
  await store.clearReadingActivity()
  assert.deepEqual(await store.getActivityDays(), [])
  assert.equal((await store.listPomodoroHistory()).length, 1)

  await store.recordReadingActivity({ readingMinutes: 15, checkedIn: true })
  const clearViaRpc = (await handleInternalPanelApi(
    config,
    bridge,
    'activity.clear',
    { includePomodoroHistory: true },
  )) as { overview: { streakDays: number; pomodoroHistory: unknown[] } }
  assert.equal(clearViaRpc.overview.streakDays, 0)
  assert.equal(clearViaRpc.overview.pomodoroHistory.length, 0)
})

test('Standalone ReadingSpaceVaultStore powers all 9 unified spaces and opt-in Mode B sync', async () => {
  const standaloneDir = await mkdtemp(join(tmpdir(), 'rs-standalone-'))
  const externalObsDir = await mkdtemp(join(tmpdir(), 'rs-external-obs-'))

  try {
    const store = new ReadingSpaceVaultStore(standaloneDir, { allowStandaloneSeed: true })
    await store.initialize()

    const archives = await store.listArchives()
    assert.equal(archives.length, 2)

    const highlights = await store.getAllHighlights()
    assert.equal(highlights.length, 4)
    assert.equal(highlights.filter((h) => h.style === 'wavy').length, 1)
    assert.equal(highlights.filter((h) => h.style === 'underline').length, 1)

    // Cross-space linkage + idempotent MindMap deduplication!
    const newHl = await store.upsertHighlight({
      archiveId: archives[0].id,
      filePath: archives[0].notePath,
      cardTitle: '测试跨模块联通卡片',
      content: '一次构建统一模型，所有空间天然互联。',
      style: 'wavy',
      color: 'blue',
      tags: ['架构'],
    })
    const linked1 = await store.attachHighlightToMindMap(newHl.id)
    assert.equal(linked1.alreadyAttached, false)
    assert.ok(linked1.nodeId)
    assert.ok(linked1.highlight.linkedMindMapIds?.includes(linked1.mindMap.id))

    const countBefore = linked1.mindMap.root.children.length
    const linked2 = await store.attachHighlightToMindMap(newHl.id, linked1.mindMap.id)
    assert.equal(linked2.alreadyAttached, true)
    assert.equal(linked2.nodeId, linked1.nodeId)
    assert.equal(linked2.mindMap.root.children.length, countBefore)

    const mermaid = store.exportMindMapAsMermaid(linked1.mindMap)
    assert.ok(mermaid.startsWith('mindmap'))

    // Synapse todo toggle & prompt staging reorder
    const qns = await store.listQuickNotes()
    const todo = qns.find((q) => q.kind === 'todo')
    assert.ok(todo)
    const toggled = await store.toggleQuickNoteTodo(todo.clientNoteId)
    assert.equal(toggled?.completed, true)

    const stagingBefore = await store.listSynapsePrompts()
    assert.equal(stagingBefore.length, 2)
    const stagingAfter = await store.reorderSynapsePrompt(stagingBefore[1].id, 'up')
    assert.equal(stagingAfter[0].id, stagingBefore[1].id)

    // Global search across archives, highlights, notes, and mindmaps
    const searchRes = await store.globalSearch('速记板')
    assert.ok(searchRes.highlights.length >= 1)
    assert.ok(searchRes.mindMaps.length >= 1)

    // Opt-in Mode B external Obsidian Vault sync
    const syncRes = await store.syncWithExternalObsidianVault(externalObsDir, 'export')
    assert.equal(syncRes.exportedHighlights, 5)
    const extStore = new ReadingSpaceVaultStore(externalObsDir)
    assert.equal((await extStore.getAllHighlights()).length, 5)
  } finally {
    await rm(standaloneDir, { recursive: true, force: true })
    await rm(externalObsDir, { recursive: true, force: true })
  }
})

test('EPUB binary archive import, chapter parsing, LookupMark CRUD, and XMind MindMap fields persist cleanly', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'rs-epub-lookup-'))
  try {
    const store = new ReadingSpaceVaultStore(tempDir, { allowStandaloneSeed: false })
    await store.initialize()

    // Construct a valid in-memory EPUB zip archive
    const epubBytes = zipSync({
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
          <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
        <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>Deep Reading in Practice</dc:title>
            <dc:creator>Cosmos Lab</dc:creator>
          </metadata>
          <manifest>
            <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
            <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine>
            <itemref idref="ch1"/>
            <itemref idref="ch2"/>
          </spine>
        </package>`),
      'OEBPS/ch1.xhtml': strToU8(
        `<html><head><title>Chapter One</title></head><body><h1>Chapter One</h1><p>Active synthesis turns passive highlights into durable insight.</p></body></html>`,
      ),
      'OEBPS/ch2.xhtml': strToU8(
        `<html><head><title>Chapter Two</title></head><body><h1>Chapter Two</h1><p>Mind maps reveal structural gaps across chapters.</p></body></html>`,
      ),
    })

    const base64Epub = Buffer.from(epubBytes).toString('base64')
    const imported = await store.importBinaryArchive({
      fileName: 'deep-reading.epub',
      base64Data: base64Epub,
    })
    assert.equal(imported.itemType, 'epub')
    assert.equal(imported.title, 'Deep Reading in Practice')

    const docRead = await store.readDocument(imported.id, { includeBinaryText: true })
    assert.equal(docRead.epubSummary?.chapterCount, 2)
    assert.match(docRead.content, /Active synthesis/)

    // LookupMark CRUD + case/whitespace dedup + batchDelete & lossless SRS restore
    const lm = await store.upsertLookupMark({
      filePath: imported.notePath,
      archiveId: imported.id,
      term: 'Active synthesis',
      brief: '主动综合：用自己的问题树重组作者论据',
      chapterIndex: 0,
    })
    const lmDup = await store.upsertLookupMark({
      filePath: imported.notePath,
      archiveId: imported.id,
      term: '  active   SYNTHESIS ',
      brief: '主动综合（更新释义）',
      chapterIndex: 0,
    })
    assert.equal(lmDup.id, lm.id)
    const marks = await store.listLookupMarks(imported.notePath)
    assert.equal(marks.length, 1)
    assert.equal(marks[0].id, lm.id)
    const reviewed = await store.reviewLookupMark(lm.id, 'mastered')
    assert.equal(reviewed?.reviewCount, 1)
    const removed = await store.deleteLookupMarks([lm.id])
    assert.equal(removed.length, 1)
    assert.equal((await store.listLookupMarks(imported.notePath)).length, 0)
    const restoredCount = await store.restoreLookupMarks(removed)
    assert.equal(restoredCount, 1)
    const restoredMarks = await store.listLookupMarks(imported.notePath)
    assert.equal(restoredMarks.length, 1)
    assert.equal(restoredMarks[0].reviewCount, 1)
    assert.equal(restoredMarks[0].mastery, 'mastered')
    assert.equal(await store.deleteLookupMark(lm.id), true)
    assert.equal((await store.listLookupMarks(imported.notePath)).length, 0)

    // XMind-grade MindMap fields persistence
    const savedMap = await store.saveMindMap({
      title: 'XMind 结构测试',
      connectorMode: 'rounded',
      arrangeMode: 'both',
      groupFrames: [{ id: 'gf-1', title: '核心组', nodeIds: ['n-1'] }],
      root: {
        id: 'root',
        text: '中心主题',
        children: [{ id: 'n-1', text: '分支一', dir: 'right', color: '#2563EB', children: [] }],
      },
    })
    const reloadedMaps = await store.listMindMaps()
    const hit = reloadedMaps.find((m) => m.id === savedMap.id)
    assert.equal(hit?.connectorMode, 'rounded')
    assert.equal(hit?.arrangeMode, 'both')
    assert.equal(hit?.groupFrames?.length, 1)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})

test('ReadingSpaceUiStore coordinates Top-Row Mini-Windows and symmetric Role Swap without dual-window overlap', () => {
  const uiStore = new ReadingSpaceUiStore()

  // 1. User is in Reader Space and clicks `加入脑图` -> opens Mind Mini-Window while staying in Reader!
  uiStore.setActiveSpace('reader')
  uiStore.revealMindMapSmart('mm-1', 'node-42')
  assert.equal(uiStore.getSnapshot().activeSpace, 'reader')
  assert.equal(uiStore.getSnapshot().miniPanels.mind.open, true)
  assert.equal(uiStore.getSnapshot().focusedMindNodeId, 'node-42')

  // 2. Clicking `⇄ 设为主视图` on Mind Mini-Window promotes Mind to Main Space and demotes Reader to Mini-Window!
  uiStore.swapMainWithMiniPanel('mind')
  assert.equal(uiStore.getSnapshot().activeSpace, 'mind')
  assert.equal(uiStore.getSnapshot().miniPanels.mind.open, false)
  assert.equal(uiStore.getSnapshot().miniPanels.reader.open, true)

  // 3. Clicking `⇄ 设为主视图` on Reader Mini-Window swaps them right back symmetrically!
  uiStore.swapMainWithMiniPanel('reader')
  assert.equal(uiStore.getSnapshot().activeSpace, 'reader')
  assert.equal(uiStore.getSnapshot().miniPanels.reader.open, false)
  assert.equal(uiStore.getSnapshot().miniPanels.mind.open, true)

  // 4. When already on Main Mind Space, clicking `加入脑图` focuses in-place without opening a duplicate mini-panel!
  uiStore.closeMiniPanel('mind')
  uiStore.setActiveSpace('mind')
  uiStore.revealMindMapSmart('mm-1', 'node-99')
  assert.equal(uiStore.getSnapshot().miniPanels.mind.open, false)
  assert.equal(uiStore.getSnapshot().focusedMindNodeId, 'node-99')

  // 5. Legacy Host payload compatibility: syncing undefined `tts` or `quickTemplates` never wipes defaults!
  uiStore.syncRuntimeConfig(undefined, undefined, undefined, undefined)
  assert.equal(uiStore.getSnapshot().ttsConfig.provider, 'edge')
  assert.ok(uiStore.getSnapshot().quickTemplates.length >= 5)

  const normalizedCfg = normalizePluginConfig({ standaloneLibraryPath: '/tmp/rs' })
  assert.equal(normalizedCfg.tts.provider, 'edge')
  assert.ok(Array.isArray(normalizedCfg.quickTemplates) && normalizedCfg.quickTemplates.length >= 5)
})

test('ReadingSpaceConfigManager defaults iconStyle, TTS, and QuickTemplates cleanly and persists updates', async () => {
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-dsh-home-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome
  try {
    const mgr1 = new ReadingSpaceConfigManager()
    const initial = await mgr1.load()
    assert.equal(initial.iconStyle, 'lucide')
    assert.equal(initial.theme, 'editorial-ink')
    assert.equal(initial.colorMode, 'auto')
    assert.equal(initial.tts.provider, 'edge')
    assert.ok(initial.quickTemplates.length >= 5)

    const updated = await mgr1.update({
      iconStyle: 'emoji',
      theme: 'linear-slate',
      colorMode: 'dark',
      tts: { provider: 'https', httpsEndpoint: 'https://example.com/v1/audio/speech', httpsVoice: 'nova' },
    })
    assert.equal(updated.iconStyle, 'emoji')
    assert.equal(updated.theme, 'linear-slate')
    assert.equal(updated.tts.provider, 'https')
    assert.equal(updated.tts.httpsVoice, 'nova')

    const mgr2 = new ReadingSpaceConfigManager()
    const reloaded = await mgr2.load()
    assert.equal(reloaded.tts.provider, 'https')
    assert.equal(reloaded.tts.httpsEndpoint, 'https://example.com/v1/audio/speech')
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
  }
})

test('Purging or deleting Obsidian-imported items in DSH works even after disabling Obsidian connector and never touches source Obsidian vault', async () => {
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-dsh-purge-home-'))
  const realObsidianVault = await mkdtemp(join(tmpdir(), 'rs-real-obsidian-vault-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome

  try {
    await mkdir(join(realObsidianVault, '.obsidian'), { recursive: true })
    const obsStore = new ReadingSpaceVaultStore(realObsidianVault, { allowStandaloneSeed: false })
    await obsStore.initialize()
    const obs1 = await obsStore.upsertHighlight({
      id: 'obs-card-1',
      filePath: 'ReadingSpace/Books/BookA.md',
      sourceTitle: 'Book A',
      content: '来自 Obsidian 原库的第一条摘录',
    })
    await obsStore.upsertHighlight({
      id: 'obs-card-2',
      filePath: 'ReadingSpace/Books/BookA.md',
      sourceTitle: 'Book A',
      content: '来自 Obsidian 原库的第二条摘录',
    })
    await obsStore.upsertHighlight({
      id: 'obs-card-3',
      filePath: 'ReadingSpace/Books/BookB.md',
      sourceTitle: 'Book B',
      content: '来自 Obsidian 原库的第三条摘录',
    })

    await assert.rejects(() => obsStore.purgeImportedObsidianContent(), /\.obsidian/)
    await assert.rejects(() => obsStore.deleteHighlight(obs1.id), /原 Obsidian/)

    const configMgr = new ReadingSpaceConfigManager()
    await configMgr.load()
    const bridgeCtrl = new StandaloneBridgeController(configMgr)

    await handleInternalPanelApi(configMgr, bridgeCtrl, 'config.update', {
      integrations: {
        obsidianEnabled: true,
        obsidianMode: 'sync',
        obsidianVaultPath: realObsidianVault,
      },
    })
    const syncRes = (await handleInternalPanelApi(configMgr, bridgeCtrl, 'integrations.syncObsidian', {
      obsidianVaultPath: realObsidianVault,
      direction: 'import',
    })) as { importedHighlights: number; overview: { totalHighlights: number; importedObsidianHighlights: number } }
    assert.equal(syncRes.importedHighlights, 3)
    assert.equal(syncRes.overview.totalHighlights, 7)
    assert.equal(syncRes.overview.importedObsidianHighlights, 3)

    const disabledRes = (await handleInternalPanelApi(configMgr, bridgeCtrl, 'config.update', {
      integrations: { obsidianEnabled: false },
    })) as { overview: { totalHighlights: number; importedObsidianHighlights: number } }
    assert.equal(disabledRes.overview.importedObsidianHighlights, 3)

    const singleDel = (await handleInternalPanelApi(configMgr, bridgeCtrl, 'highlights.delete', {
      highlightId: 'obs-card-1',
    })) as { deleted: boolean; overview: { totalHighlights: number; importedObsidianHighlights: number } }
    assert.equal(singleDel.deleted, true)
    assert.equal(singleDel.overview.totalHighlights, 6)
    assert.equal(singleDel.overview.importedObsidianHighlights, 2)
    assert.equal((await obsStore.getAllHighlights()).length, 3)

    const purgeRes = (await handleInternalPanelApi(
      configMgr,
      bridgeCtrl,
      'integrations.purgeObsidianImports',
      {},
    )) as { removedHighlights: number; overview: { totalHighlights: number; importedObsidianHighlights: number } }
    assert.equal(purgeRes.removedHighlights, 2)
    assert.equal(purgeRes.overview.totalHighlights, 4)
    assert.equal(purgeRes.overview.importedObsidianHighlights, 0)

    const sourceRemaining = await obsStore.getAllHighlights()
    assert.equal(sourceRemaining.length, 3)
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
    await rm(realObsidianVault, { recursive: true, force: true })
  }
})

test('Obsidian hex highlight colors (#fffb8f, #ccfdc4, #f3aebe) normalize cleanly without crashing overview or filters', async () => {
  assert.equal(normalizeHighlightColor('#fffb8f'), 'yellow')
  assert.equal(normalizeHighlightColor('#FFF0A6'), 'yellow')
  assert.equal(normalizeHighlightColor('#ccfdc4'), 'green')
  assert.equal(normalizeHighlightColor('#90ee90'), 'green')
  assert.equal(normalizeHighlightColor('#f3aebe'), 'red')
  assert.equal(normalizeHighlightColor('#ffc0cb'), 'red')
  assert.equal(normalizeHighlightColor('unknown-custom'), 'yellow')

  const tempDir = await mkdtemp(join(tmpdir(), 'rs-hex-colors-'))
  try {
    const store = new ReadingSpaceVaultStore(tempDir, { allowStandaloneSeed: false })
    await store.initialize()
    await store.upsertHighlight({
      id: 'hex-1',
      filePath: 'ReadingSpace/PDF/Test.md',
      content: 'alumni',
      color: '#fffb8f' as unknown as 'yellow',
      sourceKind: 'obsidian',
    })
    const list = await store.getAllHighlights({ color: 'yellow' })
    assert.equal(list.length, 1)
    assert.equal(list[0].color, 'yellow')
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})

test('handleBundledAssetRoute serves pdf.min.mjs, pdf.worker.min.mjs, and about contact QR assets with HTTP 200', async () => {
  for (const assetName of [
    'pdf.min.mjs',
    'pdf.worker.min.mjs',
    'readingspace-companion.md',
    'about/reading-space-logo.svg',
    'about/qq-contact.jpg',
    'about/xhs-qrcode.png',
    'about/logo-xiaohongshu.svg',
    'about/logo-bilibili.svg',
  ]) {
    let statusCode = 0
    const headers: Record<string, string> = {}
    await new Promise<void>((resolvePromise) => {
      const req = { method: 'GET', url: `/readingspace/assets/${assetName}`, headers: {} } as never
      const chunks: Buffer[] = []
      const res = {
        headersSent: false,
        writeHead(code: number, h?: Record<string, string>) {
          statusCode = code
          if (h) Object.assign(headers, h)
        },
        write(chunk: Buffer) {
          chunks.push(Buffer.from(chunk))
          return true
        },
        end(chunk?: Buffer) {
          if (chunk) chunks.push(Buffer.from(chunk))
          resolvePromise()
        },
        on() {
          return this
        },
        once() {
          return this
        },
        emit() {
          return false
        },
        destroy() {
          resolvePromise()
        },
      } as never
      void handleBundledAssetRoute(req, res)
    })
    assert.equal(statusCode, 200, `Expected HTTP 200 for ${assetName}`)
  }
})

test('EPUB embedded cover extraction, PDF base64 cover persistence, and deleteArchive .obsidian safety guard work end-to-end', async () => {
  const standaloneDir = await mkdtemp(join(tmpdir(), 'rs-covers-'))
  const fakeObsidianDir = await mkdtemp(join(tmpdir(), 'rs-obs-guard-'))
  try {
    const store = new ReadingSpaceVaultStore(standaloneDir, { allowStandaloneSeed: false })
    await store.initialize()

    const fakePngBytes = new Uint8Array(128)
    fakePngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
    const epubWithCover = zipSync({
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
          <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
        <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>Island Village</dc:title>
            <meta name="cover" content="cover-img"/>
          </metadata>
          <manifest>
            <item id="cover-img" href="images/cover.png" media-type="image/png" properties="cover-image"/>
            <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine><itemref idref="ch1"/></spine>
        </package>`),
      'OEBPS/images/cover.png': fakePngBytes,
      'OEBPS/ch1.xhtml': strToU8('<html><body><h1>Chapter 1</h1><p>Hello village.</p></body></html>'),
    })

    const imported = await store.importBinaryArchive({
      fileName: 'island-village.epub',
      base64Data: Buffer.from(epubWithCover).toString('base64'),
    })
    assert.ok(imported.coverImage, 'Expected coverImage relative path to be populated on EPUB import')

    const resolvedCoverPath = await store.ensureArchiveCoverFile(imported.id)
    assert.ok(resolvedCoverPath?.endsWith('.png'))

    // Save rendered PDF page-1 thumbnail via base64 data URL
    const mdItem = await store.createOrUpdateArchiveDocument({
      title: 'Clipped Dialogue',
      content: '# Dialogue\n\nClean content.',
    })
    const savedCoverItem = await store.saveArchiveCoverBase64(
      mdItem.id,
      `data:image/png;base64,${Buffer.from(fakePngBytes).toString('base64')}`,
    )
    assert.ok(savedCoverItem?.coverImage?.includes('.reading-space/covers/'))

    // Deleting standalone archive succeeds cleanly
    const delRes = await store.deleteArchive(mdItem.id)
    assert.equal(delRes.deleted, true)
    assert.equal((await store.listArchives()).some((a) => a.id === mdItem.id), false)

    // Deleting inside a real .obsidian vault is strictly rejected
    await mkdir(join(fakeObsidianDir, '.obsidian'), { recursive: true })
    const obsStore = new ReadingSpaceVaultStore(fakeObsidianDir, { allowStandaloneSeed: false })
    await obsStore.initialize()
    await assert.rejects(() => obsStore.deleteArchive('any-id'), /外部 Obsidian/)
  } finally {
    await rm(standaloneDir, { recursive: true, force: true })
    await rm(fakeObsidianDir, { recursive: true, force: true })
  }
})

test('DshNativeQueryRuntime enumerates configured models, honors route overrides, and ConfigManager persists AI prompts', async () => {
  const { DshNativeQueryRuntime } = await import('../host/dsh-query-service.ts')
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-ai-cfg-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome

  try {
    const mgr = new ReadingSpaceConfigManager()
    await mgr.load()
    const updated = await mgr.update({
      tts: { provider: 'https', httpsPreset: 'dashscope', httpsModel: 'qwen-tts', httpsVoice: 'Cherry' },
      quickQueryModelOverride: { provider: 'openai', model: 'gpt-4.1-mini' },
      mindMapModelOverride: { provider: 'deepseek', model: 'deepseek-reasoner' },
      aiPrompts: {
        mindMapAutoGenPrompt: '自定义导图提示词：{bookTitle} / {scopeLabel}\n{sourceText}',
        reviewQuizPrompt: '自定义考考我提示词',
        mindMapCollabPrompt: '自定义导图协同提示词',
      },
    })
    assert.equal(updated.tts.httpsPreset, 'dashscope')
    assert.equal(updated.quickQueryModelOverride?.model, 'gpt-4.1-mini')
    assert.equal(updated.mindMapModelOverride?.model, 'deepseek-reasoner')
    assert.match(updated.aiPrompts.mindMapAutoGenPrompt, /自定义导图提示词/)
    assert.equal(
      updated.quickTemplates.find((t) => t.id === 'quick-translate')?.shortLabel,
      '快译',
    )

    const runtime = new DshNativeQueryRuntime()
    runtime.attachLlm(
      {
        listProviders: () => [
          { id: 'deepseek', displayName: 'DeepSeek' },
          { id: 'openai', displayName: 'OpenAI' },
        ],
        listModels: async (provider: string) =>
          provider === 'deepseek'
            ? [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }]
            : [{ id: 'gpt-4.1-mini' }],
        prepareCall: async () => ({ config: {}, async *stream() {} }),
      },
      {
        currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
      },
    )

    const listed = await runtime.listConfiguredModels()
    assert.equal(listed.models.length, 3)
    assert.deepEqual(listed.defaultRoute, { provider: 'deepseek', model: 'deepseek-chat' })
    assert.deepEqual(runtime.resolveRoute(mgr, undefined, 'query'), {
      provider: 'openai',
      model: 'gpt-4.1-mini',
    })
    assert.deepEqual(runtime.resolveRoute(mgr, undefined, 'mindmap'), {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
    })
    assert.deepEqual(
      runtime.resolveRoute(mgr, { provider: 'deepseek', model: 'deepseek-chat' }, 'query'),
      { provider: 'deepseek', model: 'deepseek-chat' },
    )

    const { extractTurnsFromChatSnapshot } = await import('../client/chat-integration/chat-snapshot-parser.ts')
    const fakeSnap = {
      nodes: new Map<string, Record<string, unknown>>([
        ['u1', { kind: 'user', data: { turn: 1, text: '请帮我查一下卡片' } }],
        [
          'a1',
          {
            kind: 'assistant-step',
            data: {
              turn: 1,
              messageId: 'm-1',
              blocks: [
                { kind: 'reasoning', text: '先调用检索工具' },
                { kind: 'tool_use', toolName: 'rs_search_knowledge', text: 'query=速记板' },
                { kind: 'text', text: '为你找到 2 条相关摘录。' },
              ],
            },
          },
        ],
      ]),
    }
    const turns = extractTurnsFromChatSnapshot(fakeSnap)
    assert.equal(turns.length, 1)
    assert.match(turns[0].reasoningText, /先调用检索工具/)
    assert.match(turns[0].toolSummaryText, /rs_search_knowledge/)
    assert.equal(turns[0].assistantText, '为你找到 2 条相关摘录。')
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
  }
})

test('Seamless ~/.dsh/readingspace migration, MindMap non-duplicate note & FloatingTopics, Synapse Merge/Pin/Complete, Todo recurrence, and 4-way model routing', async () => {
  const { DshNativeQueryRuntime } = await import('../host/dsh-query-service.ts')
  const { writeFile } = await import('node:fs/promises')
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-v3-upgrade-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome

  try {
    // 1. Simulate legacy `~/.dsh/readingspace-space` alongside pre-existing `~/.dsh/readingspace/config-v2.json`
    const legacyDir = join(tempDshHome, 'readingspace-space')
    const cleanDir = join(tempDshHome, 'readingspace')
    await mkdir(join(legacyDir, '.reading-space'), { recursive: true })
    await mkdir(join(legacyDir, 'Library'), { recursive: true })
    await mkdir(cleanDir, { recursive: true })
    await writeFile(join(legacyDir, 'Library', 'migrated-book.md'), '# Migrated Book\n', 'utf-8')
    await writeFile(
      join(cleanDir, 'config-v2.json'),
      JSON.stringify({ standaloneLibraryPath: legacyDir }),
      'utf-8',
    )

    const mgr = new ReadingSpaceConfigManager()
    const cfg = await mgr.load()
    assert.equal(cfg.standaloneLibraryPath, cleanDir)
    assert.equal(cfg.buttonDisplayMode, 'both')
    assert.equal(cfg.colorLabels.yellow, '核心命题')

    const store = new ReadingSpaceVaultStore(cfg.standaloneLibraryPath, { allowStandaloneSeed: false })
    await store.initialize()

    // 2. Highlight -> MindMap strips `**` and NEVER duplicates title into `node.note`
    const hl = await store.upsertHighlight({
      filePath: 'Library/migrated-book.md',
      sourceTitle: 'Migrated Book',
      cardTitle: '**系统工具与配置指南**',
      content: '**系统工具与配置指南** 详细介绍了跨空间协作架构。',
    })
    const attached = await store.attachHighlightToMindMap(hl.id)
    const walkFind = (n: typeof attached.mindMap.root): typeof attached.mindMap.root | null => {
      if (n.linkedHighlightId === hl.id) return n
      for (const c of n.children) {
        const hit = walkFind(c)
        if (hit) return hit
      }
      return null
    }
    const attachedNode = walkFind(attached.mindMap.root)
    assert.ok(attachedNode)
    assert.equal(attachedNode!.text, '系统工具与配置指南')
    assert.equal(attachedNode!.note, undefined)

    // Save FloatingTopics & Relationships round-trip
    const savedMap = await store.saveMindMap({
      id: attached.mindMap.id,
      title: attached.mindMap.title,
      root: attached.mindMap.root,
      floatingTopics: [{ id: 'ft-1', text: '自由主题 A', freeX: 300, freeY: -120, markers: ['P1'], children: [] }],
      relationships: [{ id: 'rel-1', fromId: attachedNode!.id, toId: 'ft-1', label: '因果关联' }],
    })
    assert.equal(savedMap.floatingTopics?.length, 1)
    assert.deepEqual(savedMap.floatingTopics?.[0].markers, ['P1'])
    assert.equal(savedMap.relationships?.[0].label, '因果关联')

    // 3. Synapse Pin, Complete, and Multi-item Merge
    const s1 = await store.upsertSynapsePrompt({ title: '片段一', content: '第一段上下文' })
    const s2 = await store.upsertSynapsePrompt({ title: '片段二', content: '第二段上下文', pinned: true })
    assert.ok(typeof s2.pinnedAt === 'number')
    const mergedRes = await store.mergeSynapsePrompts([s1.id, s2.id])
    assert.ok(mergedRes.merged)
    assert.match(mergedRes.merged!.content, /第一段上下文/)
    assert.match(mergedRes.merged!.content, /第二段上下文/)
    assert.equal(mergedRes.synapsePrompts.length, 1)

    const completedSyn = await store.upsertSynapsePrompt({
      id: mergedRes.merged!.id,
      title: mergedRes.merged!.title,
      content: mergedRes.merged!.content,
      completed: true,
    })
    assert.ok(typeof completedSyn.completedAt === 'number')

    // 4. Generic Reading Todo dueAt + daily recurrence auto-advance
    const dueBase = Date.now()
    const createdTodo = await store.upsertQuickNote({
      clientNoteId: 'todo-recur-1',
      kind: 'todo',
      title: '每日精读 20 页',
      content: '坚持阅读并整理卡片',
      dueAt: dueBase,
      priority: 'high',
      recurrence: 'daily',
      tags: ['待办'],
    })
    const advancedTodo = await store.toggleQuickNoteTodo(createdTodo.clientNoteId)
    assert.equal(advancedTodo?.completed, false, 'Recurring todo advances to next cycle instead of closing permanently')
    assert.ok((advancedTodo?.dueAt ?? 0) >= dueBase + 24 * 3600 * 1000 - 1000)

    const delOk = await store.deleteQuickNote(createdTodo.clientNoteId)
    assert.equal(delOk, true)

    // 5. Four-way independent AI model routing (`explain` vs `translate` vs `query` vs `mindmap`)
    await mgr.update({
      quickExplainModelOverride: { provider: 'deepseek', model: 'deepseek-chat' },
      quickTranslateModelOverride: { provider: 'openai', model: 'gpt-4.1-mini' },
      quickQueryModelOverride: { provider: 'deepseek', model: 'deepseek-reasoner' },
      mindMapModelOverride: { provider: 'openai', model: 'o3-mini' },
    })
    const runtime = new DshNativeQueryRuntime()
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'quick-explain'), {
      provider: 'deepseek',
      model: 'deepseek-chat',
    })
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'quick-translate'), {
      provider: 'openai',
      model: 'gpt-4.1-mini',
    })
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'word-detail'), {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
    })
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'mindmap'), { provider: 'openai', model: 'o3-mini' })
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
  }
})

test('EdgeVoiceCompanionHub token security & SSE speak/callback flow, extensible highlightPalette (c-#rrggbb + deleted color retention), and Master-Detail AI model routing', async () => {
  const { EdgeVoiceCompanionHub } = await import('../host/edge-companion-service.ts')
  const { DshNativeQueryRuntime } = await import('../host/dsh-query-service.ts')
  const { resolveColorToken, setRuntimeHighlightPalette } = await import('../client/spaces/shared-styles.ts')

  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-v32-suite-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome

  const hub = new EdgeVoiceCompanionHub()
  const sseAbort = new AbortController()
  try {
    // 1. EdgeVoiceCompanionHub loopback security, SSE stream, voice upload, and speak/callback round-trip
    const companionUrl = await hub.ensureServer()
    assert.match(companionUrl, /^http:\/\/127\.0\.0\.1:\d+\/companion\?token=[0-9a-f]{32}$/)
    const parsedUrl = new URL(companionUrl)
    const origin = parsedUrl.origin
    const token = parsedUrl.searchParams.get('token')!

    // Unauthenticated request without token must return 403
    const unauthRes = await fetch(`${origin}/companion`)
    assert.equal(unauthRes.status, 403)

    // Authenticated companion page returns 200 HTML
    const pageRes = await fetch(companionUrl)
    assert.equal(pageRes.status, 200)
    const html = await pageRes.text()
    assert.match(html, /Edge TTS 语音服务/)

    // Connect simulated Edge SSE client and handle incoming `speak` event -> post `/callback`
    const sseRes = await fetch(`${origin}/events?token=${token}&edge=1`, {
      signal: sseAbort.signal,
    })
    assert.equal(sseRes.status, 200)
    const reader = sseRes.body!.getReader()
    const decoder = new TextDecoder()

    const pumpSse = (async () => {
      let buf = ''
      while (!sseAbort.signal.aborted) {
        const { value, done } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        let idx = buf.indexOf('\n\n')
        while (idx >= 0) {
          const frame = buf.slice(0, idx)
          buf = buf.slice(idx + 2)
          idx = buf.indexOf('\n\n')
          if (frame.includes('event: speak')) {
            const dataLine = frame.split('\n').find((l) => l.startsWith('data:'))
            if (dataLine) {
              const cmd = JSON.parse(dataLine.slice(5).trim()) as { utteranceId: string }
              await fetch(`${origin}/callback?token=${token}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ utteranceId: cmd.utteranceId, status: 'ended' }),
              })
            }
          }
        }
      }
    })().catch(() => {})

    // Report Edge activation & Online (Natural) voice list
    const voiceRes = await fetch(`${origin}/voices?token=${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        activated: true,
        isEdgeBrowser: true,
        voices: [
          {
            id: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)',
            name: 'Xiaoxiao · 自然神经 · Chinese (Mainland)',
            lang: 'zh',
            gender: 'female',
            natural: true,
          },
        ],
      }),
    })
    assert.equal(voiceRes.status, 200)

    const st = hub.getStatus()
    assert.equal(st.activated, true)
    assert.equal(st.isEdgeBrowser, true)
    assert.equal(st.voices[0].id, 'Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)')

    const spokenRes = await hub.speakSentence({
      text: '测试微软原版晓晓神经语音伴侣桥接。',
      voice: 'zh-CN-XiaoxiaoNeural',
      rate: 1.25,
    })
    assert.equal(spokenRes.spoken, true)

    sseAbort.abort()
    await pumpSse

    // 2. Extensible Highlight Palette (`c-#rrggbb`) + deleted custom color retention
    const mgr = new ReadingSpaceConfigManager()
    await mgr.load()
    const customPaletteCfg = await mgr.update({
      highlightPalette: [
        ...(mgr.getConfig().highlightPalette ?? []),
        { id: 'c-#0d9488', label: '金句摘抄', hex: '#0d9488', builtin: false },
        { id: 'c-#ea580c', label: '行动启发', hex: '#ea580c', builtin: false },
      ],
    })
    assert.equal(customPaletteCfg.highlightPalette?.length, 7)
    setRuntimeHighlightPalette(customPaletteCfg.highlightPalette)
    assert.equal(normalizeHighlightColor('c-#0d9488'), 'c-#0d9488')
    assert.equal(resolveColorToken('c-#0d9488').label, '金句摘抄')
    assert.equal(resolveColorToken('c-#0d9488').hex, '#0d9488')

    // Persist a highlight with custom color `c-#0d9488`, then delete `c-#0d9488` from palette:
    // the card keeps `c-#0d9488` and still resolves its original `#0d9488` hex!
    const store = mgr.getStore()
    const customHl = await store.upsertHighlight({
      filePath: 'Library/CustomPaletteTest.md',
      content: '这是一条使用青碧色自定义色卡的高亮摘录。',
      color: 'c-#0d9488',
    })
    assert.equal(customHl.color, 'c-#0d9488')

    const filteredByCustom = await store.getAllHighlights({ color: 'c-#0d9488' })
    assert.equal(filteredByCustom.length, 1)

    setRuntimeHighlightPalette(customPaletteCfg.highlightPalette?.filter((p) => p.id !== 'c-#0d9488'))
    const afterDeleteTok = resolveColorToken(customHl.color)
    assert.equal(afterDeleteTok.hex, '#0d9488')
    assert.match(afterDeleteTok.softBg, /rgba\(13,\s*148,\s*136/)

    // 3. Master-Detail ("总—分") per-sub-feature AI model override (`word-detail`, `syntax-tree`, `knowledge-link`)
    const updatedTemplates = mgr.getConfig().quickTemplates.map((t) =>
      t.id === 'word-detail'
        ? { ...t, modelOverride: { provider: 'openai', model: 'gpt-4.1-nano' } }
        : t.id === 'knowledge-link'
          ? { ...t, modelOverride: { provider: 'deepseek', model: 'deepseek-reasoner' } }
          : { ...t, modelOverride: null },
    )
    await mgr.update({
      quickQueryModelOverride: { provider: 'deepseek', model: 'deepseek-chat' },
      quickTemplates: updatedTemplates,
    })

    const runtime = new DshNativeQueryRuntime()
    // Sub-feature with its own override uses its dedicated model:
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'word-detail'), {
      provider: 'openai',
      model: 'gpt-4.1-nano',
    })
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'knowledge-link'), {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
    })
    // Sub-feature with `modelOverride: null` falls back cleanly to Master Default (`quickQueryModelOverride`):
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'syntax-tree'), {
      provider: 'deepseek',
      model: 'deepseek-chat',
    })
    assert.deepEqual(runtime.resolveRoute(mgr, null, 'query', 'quick-explain'), {
      provider: 'deepseek',
      model: 'deepseek-chat',
    })
  } finally {
    sseAbort.abort()
    await hub.stop()
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
  }
})

test('Zero hardcoded Emoji & unified terminology static gate across all non-registry source files', async () => {
  const { readdir, readFile } = await import('node:fs/promises')
  const { relative, resolve } = await import('node:path')
  const srcRoot = resolve(import.meta.dirname, '..')

  async function walkTsFiles(dir: string): Promise<string[]> {
    const out: string[] = []
    const entries = await readdir(dir, { withFileTypes: true })
    for (const ent of entries) {
      const full = join(dir, ent.name)
      if (ent.isDirectory()) {
        out.push(...(await walkTsFiles(full)))
      } else if (/\.(ts|tsx)$/.test(ent.name) && !ent.name.endsWith('.test.ts')) {
        out.push(full)
      }
    }
    return out
  }

  const emojiPattern = /[\u{1F300}-\u{1FAFF}\u{26A1}\u{2728}]/gu
  const bannedTerms = /(旁批|朗读空间|三态摘录|语音伴侣|针对上面这句话)/g
  const violations: string[] = []

  for (const absFile of await walkTsFiles(srcRoot)) {
    const rel = relative(srcRoot, absFile).replace(/\\/g, '/')
    const text = await readFile(absFile, 'utf8')
    const lines = text.split('\n')
    lines.forEach((line, idx) => {
      if (rel !== 'client/icons.tsx') {
        const em = line.match(emojiPattern)
        if (em) {
          violations.push(`[Hardcoded Emoji] src/${rel}:${idx + 1}: ${em.join(' ')}`)
        }
      }
      const tm = line.match(bannedTerms)
      if (tm) {
        violations.push(`[Deprecated Term] src/${rel}:${idx + 1}: ${tm.join(', ')}`)
      }
    })
  }

  assert.deepEqual(
    violations,
    [],
    `Found UI icon or terminology policy violations:\n${violations.join('\n')}`,
  )

  const themeSrc = await readFile(join(srcRoot, 'client/theme.tsx'), 'utf8')
  assert.match(themeSrc, /@container \(max-width: 310px\)[\s\S]*?\.rs-hl-direct-staging \{ display: none; \}/)
  assert.match(themeSrc, /@container \(max-width: 220px\)[\s\S]*?\.rs-hl-direct-quote \{ display: none; \}/)
  const chatIntSrc = await readFile(join(srcRoot, 'client/chat-integration/DshChatIntegration.tsx'), 'utf8')
  assert.match(chatIntSrc, /addEventListener\('scroll', onScroll/)
  const archiveSrc = await readFile(join(srcRoot, 'client/spaces/ArchiveAndReaderViews.tsx'), 'utf8')
  const highlightSrc = await readFile(join(srcRoot, 'client/spaces/HighlightAndSynapseViews.tsx'), 'utf8')
  assert.ok(archiveSrc.includes("t('archive.shelf.clearFilterChip'"))
  assert.equal(zhCN.archive.shelf.clearFilterChip, '清除筛选 {label}')
  assert.ok(highlightSrc.includes("t('highlights.cards.filters.clearChipAria'"))
  assert.equal(zhCN.highlights.cards.filters.clearChipAria, '清除筛选 {label}')
})

test('Web extractor (WeChat / Xiaohongshu / share copy), highlight #tags & batch editing, Synapse drag order, MindCardStyle, Nav/Toolbar customization, and Dida lifecycle config', async () => {
  const { extractFirstHttpUrl, extractArticleFromHtml } = await import('../host/web-extractor.ts')
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-v33-ux-'))
  const fakeObsDir = await mkdtemp(join(tmpdir(), 'rs-v33-obs-guard-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome

  try {
    // 1. Share-text URL extraction + WeChat Official Account (`#js_content` + `data-src`) + Xiaohongshu (`__INITIAL_STATE__`)
    assert.equal(
      extractFirstHttpUrl('58 深度好文推荐！http://xhslink.com/a/AbCdEf，复制本条信息打开【小红书】查看！'),
      'http://xhslink.com/a/AbCdEf',
    )

    const wechatHtml = `
      <html><head>
        <meta property="og:title" content="微信公众号深度长文测试" />
        <meta name="author" content="知识工坊" />
      </head><body>
        <div id="js_name">测试公众号</div>
        <div id="js_content">
          <section><p>第一段公众号核心论述，嵌套在多层 section 中。</p></section>
          <p><img data-src="https://mmbiz.qpic.cn/mmbiz_png/demo123/640?wx_fmt=png" alt="架构示意图" /></p>
          <section><div><p>第二段总结升华，验证平衡闭合标签提取不会提前截断。</p></div></section>
        </div>
      </body></html>
    `
    const wxExtracted = extractArticleFromHtml(wechatHtml, 'https://mp.weixin.qq.com/s/test123')
    assert.equal(wxExtracted.platformTag, '公众号')
    assert.equal(wxExtracted.title, '微信公众号深度长文测试')
    assert.match(wxExtracted.markdown, /第一段公众号核心论述/)
    assert.match(wxExtracted.markdown, /第二段总结升华/)
    assert.match(wxExtracted.markdown, /https:\/\/mmbiz\.qpic\.cn\/mmbiz_png\/demo123/)

    const xhsState = {
      note: {
        firstNoteId: '67890abcdef',
        noteDetailMap: {
          '67890abcdef': {
            note: {
              title: '小红书读书笔记方法论',
              desc: '用三步法把碎片阅读转化为结构化导图 #深度阅读[话题]# #知识管理[话题]#',
              user: { nickname: '爱读书的小明' },
              tagList: [{ name: '深度阅读' }, { name: '知识管理' }],
              imageList: [{ urlDefault: 'http://sns-webpic-qc.xhscdn.com/pic1.jpg' }],
            },
          },
        },
      },
    }
    const xhsHtml = `<html><head><title>小红书</title></head><body><script>window.__INITIAL_STATE__=${JSON.stringify(xhsState)}</script></body></html>`
    const xhsExtracted = extractArticleFromHtml(xhsHtml, 'https://www.xiaohongshu.com/explore/67890abcdef')
    assert.equal(xhsExtracted.platformTag, '小红书')
    assert.equal(xhsExtracted.title, '小红书读书笔记方法论')
    assert.equal(xhsExtracted.author, '爱读书的小明')
    assert.ok(xhsExtracted.extraTags.includes('深度阅读'))
    assert.match(xhsExtracted.markdown, /https:\/\/sns-webpic-qc\.xhscdn\.com\/pic1\.jpg/)

    // 2. Highlight `#hashtag` extraction from comments + batchUpdateHighlights + batchDeleteHighlights + .obsidian safety
    const mgr = new ReadingSpaceConfigManager()
    await mgr.load()
    const store = mgr.getStore()

    const c1Raw = await store.upsertHighlight({
      filePath: 'Library/TagTest.md',
      content: '第一条待批量编辑卡片',
      color: 'yellow',
      style: 'highlight',
      comments: [
        {
          id: 'cm-1',
          content: '值得反复推敲 #认知科学 #精读笔记',
          timestamp: new Date().toISOString(),
          created: Date.now(),
          updated: Date.now(),
          type: 'manual',
        },
      ],
    })
    assert.ok(c1Raw.tags?.includes('认知科学'))
    assert.ok(c1Raw.tags?.includes('精读笔记'))

    const c2 = await store.upsertHighlight({
      filePath: 'Library/TagTest.md',
      content: '第二条待批量编辑卡片',
      color: 'green',
      style: 'underline',
      tags: ['旧标签'],
    })

    const batchUpd = await store.batchUpdateHighlights([c1Raw.id, c2.id], {
      addTags: ['#方法论', '年度精选'],
      removeTags: ['旧标签'],
      color: 'purple',
      style: 'wavy',
    })
    assert.equal(batchUpd.updatedCount, 2)
    const byTag = await store.getAllHighlights({ tag: '方法论' })
    assert.equal(byTag.length, 2)
    assert.equal(byTag[0].color, 'purple')
    assert.equal(byTag[0].style, 'wavy')
    assert.equal(byTag.find((h) => h.id === c2.id)?.tags?.includes('旧标签'), false)

    const batchDel = await store.batchDeleteHighlights([c1Raw.id, c2.id])
    assert.equal(batchDel.removedCount, 2)

    await mkdir(join(fakeObsDir, '.obsidian'), { recursive: true })
    const obsGuardStore = new ReadingSpaceVaultStore(fakeObsDir, { allowStandaloneSeed: false })
    await obsGuardStore.initialize()
    await assert.rejects(() => obsGuardStore.batchDeleteHighlights(['any']), /原 Obsidian/)

    // 3. Synapse drag-and-drop arbitrary order (`setSynapsePromptOrder`) & MindMap `cardStyle`
    const spA = await store.upsertSynapsePrompt({ title: 'A', content: 'Item A' })
    const spB = await store.upsertSynapsePrompt({ title: 'B', content: 'Item B' })
    const spC = await store.upsertSynapsePrompt({ title: 'C', content: 'Item C' })
    const reordered = await store.setSynapsePromptOrder([spC.id, spA.id, spB.id])
    assert.equal(reordered[0].id, spC.id)
    assert.equal(reordered[1].id, spA.id)

    const styledMap = await store.saveMindMap({
      title: '样式持久化导图',
      cardStyle: 'minimal-underline',
      root: { id: 'root', text: '中心', children: [] },
    })
    assert.equal(styledMap.cardStyle, 'minimal-underline')
    assert.equal((await store.listMindMaps()).find((m) => m.id === styledMap.id)?.cardStyle, 'minimal-underline')

    // 4. ConfigManager persists Nav Tab order, hidden tabs (never hides `settings`), toolbarHiddenItems, quoteFollowUpPrefix, & Dida flags
    const initialCfg = mgr.getConfig()
    assert.equal(initialCfg.aiPrompts.quoteFollowUpPrefix, '追问：')
    assert.equal(initialCfg.integrations.didaSyncUpdates, true)

    const savedCfg = await mgr.update({
      navTabOrder: ['reader', 'settings', 'highlights', 'mind', 'home'],
      hiddenNavTabs: ['data', 'settings'],
      toolbarHiddenItems: { 'selection-toolbar': ['copy', 'speak'] },
      defaultMindCardStyle: 'filled-pill',
      aiPrompts: { quoteFollowUpPrefix: '' },
      integrations: { didaAutoSync: true, didaSyncUpdates: true, didaSyncDelete: true },
    })
    assert.equal(savedCfg.navTabOrder?.[0], 'reader')
    assert.equal(savedCfg.navTabOrder?.length, 10)
    assert.ok(savedCfg.navTabOrder?.includes('charts'))
    assert.equal(
      savedCfg.navTabOrder?.[savedCfg.navTabOrder.length - 1],
      'settings',
      'settings tab must always remain locked at the very end',
    )
    assert.deepEqual(savedCfg.hiddenNavTabs, ['data'], 'settings tab must never be hidden')
    assert.deepEqual(savedCfg.toolbarHiddenItems?.['selection-toolbar'], ['copy', 'speak'])
    assert.equal(savedCfg.defaultMindCardStyle, 'filled-pill')
    assert.equal(savedCfg.aiPrompts.quoteFollowUpPrefix, '', 'empty quote prefix should be honored')
    assert.equal(savedCfg.integrations.didaAutoSync, true)
    assert.equal(savedCfg.integrations.didaSyncDelete, true)
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
    await rm(fakeObsDir, { recursive: true, force: true })
  }
})

test('WeRead 3-format import, highlight comment CRUD, fusion lookup marks & vocab mastery review', async () => {
  const prevDshHome = process.env.DSH_HOME
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-weread-vocab-home-'))
  const fakeObsDir = await mkdtemp(join(tmpdir(), 'rs-obs-comment-guard-'))
  process.env.DSH_HOME = tempDshHome

  try {
    // 1. Standard WeRead `\u25C6` clipboard format (including thought + quote pairing)
    const wereadClipboard = [
      '《思考，快与慢》',
      '丹尼尔·卡尼曼',
      '14 个笔记',
      '',
      '\u25C6 第一章 故事中的两个角色',
      '',
      '\u25C6 系统1的运行是无意识且快速的，不怎么费脑力，没有感觉，完全处于自主控制状态。',
      '',
      '2026/11/20 发表想法',
      '这就是直觉启发式偏差的根源 #认知心理学',
      '原文：系统2将注意力转移到需要费脑力的大脑活动上来，例如复杂的运算。',
    ].join('\n')

    const parsedStd = parseWeReadExportText(wereadClipboard)
    assert.equal(parsedStd.bookTitle, '思考，快与慢')
    assert.equal(parsedStd.author, '丹尼尔·卡尼曼')
    assert.equal(parsedStd.entries.length, 2)
    assert.equal(parsedStd.thoughtCount, 1)
    assert.equal(parsedStd.entries[0].chapter, '第一章 故事中的两个角色')
    assert.match(parsedStd.entries[1].thought ?? '', /直觉启发式偏差/)

    // 2. Markdown blockquote export format & JSON export format
    const wereadMd = [
      '# 《纳瓦尔宝典》',
      '作者：埃里克·乔根森',
      '## 第一部分 财富',
      '> 追求财富，而不是金钱或地位。',
      '想法：复利效应的起点',
    ].join('\n')
    const parsedMd = parseWeReadExportText(wereadMd)
    assert.equal(parsedMd.bookTitle, '纳瓦尔宝典')
    assert.equal(parsedMd.entries.length, 1)
    assert.equal(parsedMd.entries[0].thought, '复利效应的起点')

    const wereadJson = JSON.stringify({
      book: { title: '代码整洁之道', author: 'Robert C. Martin' },
      bookmarks: [{ chapterTitle: '第 2 章 有意义的命名', markText: '名副其实是最重要的命名原则。', colorStyle: 2 }],
      reviews: [{ chapterTitle: '第 3 章 函数', abstract: '函数应该只做一件事。', content: '短小精悍 #工程规范' }],
    })
    const parsedJson = parseWeReadExportText(wereadJson)
    assert.equal(parsedJson.bookTitle, '代码整洁之道')
    assert.equal(parsedJson.entries.length, 2)
    assert.equal(parsedJson.thoughtCount, 1)

    // 3. Idempotent import into standalone store + comment edit/delete + fusion lookup + vocab review
    const mgr = new ReadingSpaceConfigManager()
    await mgr.load()
    const store = mgr.getStore()

    const imp1 = await store.importWeReadNotes(wereadClipboard)
    assert.equal(imp1.importedHighlights, 2)
    assert.equal(imp1.archive.title, '思考，快与慢')

    await store.importWeReadNotes(wereadClipboard)
    const wrCards = await store.getAllHighlights({ sourceKind: 'weread' })
    assert.equal(wrCards.length, 2, 're-importing identical WeRead notes must be idempotent without duplicate cards')
    const withThought = wrCards.find((c) => (c.comments?.length ?? 0) > 0)
    assert.ok(withThought)
    assert.ok(withThought.tags?.includes('认知心理学'))
    assert.ok(withThought.tags?.includes('微信读书'))

    // Edit & delete highlight comments
    const cmId = withThought.comments![0].id
    const editedCard = await store.updateHighlightComment(withThought.id, cmId, '更新后的想法 #双系统理论')
    assert.equal(editedCard?.comments?.[0].content, '更新后的想法 #双系统理论')
    assert.ok(editedCard?.tags?.includes('双系统理论'))

    const afterDelCm = await store.deleteHighlightComment(withThought.id, cmId)
    assert.equal(afterDelCm?.comments?.length ?? 0, 0)

    // Fusion Card attachment (`attachFusionToHighlight`) + Vocab flashcard mastery review
    const targetCard = wrCards.find((c) => c.content.includes('系统1'))!
    assert.ok(targetCard)
    const lookup = await store.upsertLookupMark(
      {
        filePath: targetCard.filePath,
        sourceTitle: targetCard.sourceTitle,
        term: '系统1',
        brief: '快思考、无意识自动运行的认知系统',
        detailMd: '**系统1（System 1）**：卡尼曼双系统理论中的快思考模式。',
        sentence: targetCard.content,
        templateId: 'word-detail',
      },
      { attachFusionToHighlight: true },
    )
    assert.equal(lookup.mastery ?? 'learning', 'learning')

    const refreshedTarget = (await store.getAllHighlights({ sourceKind: 'weread' })).find((h) => h.id === targetCard.id)
    assert.ok(refreshedTarget?.comments?.some((c) => c.type === 'fusion' && c.content.includes('系统1')))

    // Same-chapter / same-page scoping prevents cross-chapter pollution while returning undo receipts
    const scopedFile = 'Library/Books/fusion-scope-test.md'
    const hlCh1 = await store.upsertHighlight({
      filePath: scopedFile,
      sourceTitle: '作用域测试书',
      content: '刻意练习与及时反馈同等重要',
      color: 'yellow',
      style: 'highlight',
      meta: { chapterIndex: 1 },
    })
    const hlCh2 = await store.upsertHighlight({
      filePath: scopedFile,
      sourceTitle: '作用域测试书',
      content: '刻意练习需要走出舒适区',
      color: 'yellow',
      style: 'highlight',
      meta: { chapterIndex: 2 },
    })
    const receipts: Array<{ highlightId: string; commentId: string }> = []
    await store.upsertLookupMark(
      {
        filePath: scopedFile,
        sourceTitle: '作用域测试书',
        term: '刻意练习',
        brief: '有目的的高质量训练',
        detailMd: '有目的、带反馈的刻意训练。',
        chapterIndex: 1,
      },
      {
        attachFusionToHighlight: true,
        onAttached: (r) => receipts.push(r),
      },
    )
    assert.equal(receipts.length, 1)
    assert.equal(receipts[0].highlightId, hlCh1.id)
    const scopedAfter = await store.getAllHighlights({ filePath: scopedFile })
    assert.equal(scopedAfter.find((h) => h.id === hlCh1.id)?.comments?.length, 1)
    assert.equal(scopedAfter.find((h) => h.id === hlCh2.id)?.comments?.length ?? 0, 0)
    // Undo receipt removes the synced comment cleanly
    await store.deleteHighlightComment(receipts[0].highlightId, receipts[0].commentId)
    const scopedUndone = await store.getAllHighlights({ filePath: scopedFile })
    assert.equal(scopedUndone.find((h) => h.id === hlCh1.id)?.comments?.length ?? 0, 0)

    const reviewed1 = await store.reviewLookupMark(lookup.id, 'reviewing')
    assert.equal(reviewed1?.mastery, 'reviewing')
    assert.equal(reviewed1?.reviewCount, 1)

    const reviewed2 = await store.reviewLookupMark(lookup.id, 'mastered')
    assert.equal(reviewed2?.mastery, 'mastered')
    assert.equal(reviewed2?.reviewCount, 2)

    // Activity check-in & pomodoro accumulation
    const act1 = await store.recordReadingActivity({ readingMinutes: 25, pomodorosCompleted: 1, checkedIn: true })
    assert.equal(act1.checkedIn, true)
    assert.equal(act1.pomodorosCompleted, 1)
    assert.ok(act1.readingMinutes >= 25)

    // Toolbar customization persists `reader-card-toolbar`
    const cfgSaved = await mgr.update({
      toolbarHiddenItems: { 'reader-card-toolbar': ['speak', 'copy'] },
    })
    assert.deepEqual(cfgSaved.toolbarHiddenItems?.['reader-card-toolbar'], ['speak', 'copy'])

    // External `.obsidian` vault safety guard blocks comment mutation/deletion
    await mkdir(join(fakeObsDir, '.obsidian'), { recursive: true })
    const obsStore = new ReadingSpaceVaultStore(fakeObsDir, { allowStandaloneSeed: false })
    await obsStore.initialize()
    await assert.rejects(() => obsStore.updateHighlightComment('any', 'cm', 'x'), /Obsidian/)
    await assert.rejects(() => obsStore.deleteHighlightComment('any', 'cm'), /Obsidian/)
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
    await rm(fakeObsDir, { recursive: true, force: true })
  }
})

test('Full library .zip backup/restore with original books, resilient mindmap/card deletion, body search, online dict & chat snapshot parser', async () => {
  const prevDshHome = process.env.DSH_HOME
  const srcHome = await mkdtemp(join(tmpdir(), 'rs-fullzip-src-'))
  const dstHome = await mkdtemp(join(tmpdir(), 'rs-fullzip-dst-'))
  const extObsDir = await mkdtemp(join(tmpdir(), 'rs-fullzip-obs-'))
  process.env.DSH_HOME = srcHome

  try {
    const mgr = new ReadingSpaceConfigManager()
    await mgr.load()
    const store = mgr.getStore()

    // 1. Verify DSH Chat Snapshot parser extracts multi-turn Q&A cleanly (`location.turn` + `turn-tail.closing`)
    const fakeNodeMap = new Map<string, Record<string, unknown>>([
      [
        'u1',
        {
          key: 'u1',
          kind: 'user',
          location: { kind: 'turn', turn: 1 },
          data: { content: [{ type: 'text', text: '什么是卡片盒笔记法？' }] },
        },
      ],
      [
        'a1',
        {
          key: 'a1',
          kind: 'assistant-step',
          location: { kind: 'turn', turn: { turn: 1 } },
          data: {
            blocks: [
              { kind: 'reasoning', text: '先梳理卢曼卡片盒的核心机制' },
              { kind: 'text', text: '卡片盒笔记法强调原子化笔记与双链网络。' },
            ],
          },
        },
      ],
      [
        'u2',
        {
          key: 'u2',
          kind: 'user',
          location: { kind: 'turn', turn: 2 },
          data: { text: '如何与深度阅读结合？' },
        },
      ],
      [
        'tail2',
        {
          key: 'tail2',
          kind: 'turn-tail',
          location: { kind: 'turn', turn: 2 },
          data: {
            closing: {
              finalNode: { messageId: 'msg-2' },
              blocks: [{ kind: 'markdown', text: '将摘录转化为可检验的解释，而非机械划线。' }],
            },
          },
        },
      ],
    ])
    const extractedTurns = extractTurnsFromChatSnapshot({
      order: ['u1', 'a1', 'u2', 'tail2'],
      nodes: fakeNodeMap,
    })
    assert.equal(extractedTurns.length, 2)
    assert.equal(extractedTurns[0].userText, '什么是卡片盒笔记法？')
    assert.match(extractedTurns[0].assistantText, /原子化笔记/)
    assert.equal(extractedTurns[1].userText, '如何与深度阅读结合？')
    assert.match(extractedTurns[1].assistantText, /可检验的解释/)

    // 2. Fix #11: Deleting single/batch highlights when a MindMap node lacks `children` must NEVER throw `node.children is not iterable`
    const hlDel1 = await store.upsertHighlight({
      filePath: 'Library/DelTest.md',
      content: '待删除卡片一',
      linkedMindMapIds: ['broken-children-map'],
    })
    const hlDel2 = await store.upsertHighlight({
      filePath: 'Library/DelTest.md',
      content: '待删除卡片二',
      linkedMindMapIds: ['broken-children-map'],
    })
    const mindDir = join(store.getLibraryPath(), '.reading-space/mindmaps')
    await mkdir(mindDir, { recursive: true })
    await writeFile(
      join(mindDir, 'broken-children-map.json'),
      JSON.stringify({
        id: 'broken-children-map',
        title: '缺省 children 字段导图',
        root: {
          id: 'root',
          text: '中心主题',
          children: [
            { id: 'leaf-no-children-1', text: '子节点1', linkedHighlightId: hlDel1.id },
            { id: 'leaf-no-children-2', text: '子节点2', linkedHighlightId: hlDel2.id },
          ],
        },
      }),
      'utf8',
    )
    const singleDeleted = await store.deleteHighlight(hlDel1.id)
    assert.equal(singleDeleted.deleted, true)
    const batchDeleted = await store.batchDeleteHighlights([hlDel2.id])
    assert.equal(batchDeleted.removedCount, 1)

    // 3. Fix #5 & #12: Resilient MindMap JSON repair + MindMap deletion & reference cleanup
    const repairedJson = parseMindMapJsonResilient<{ root: { text: string; children: Array<{ text: string }> } }>(
      '下面是为你生成的导图：\n```json\n{\n  "title": "容错导图",\n  "root": {\n    "id": "root",\n    "text": "第一行\n第二行",\n    "children": [\n      { "id": "c1", "text": "分支A", },\n    ],\n  },\n}\n```\n希望对你有帮助！',
    )
    assert.equal(repairedJson.root.children[0].text, '分支A')
    assert.match(repairedJson.root.text, /第一行\n第二行/)

    const hlLinkedToMap = await store.upsertHighlight({
      filePath: 'Library/MindDel.md',
      content: '挂接后删导图但保留卡片本体',
    })
    const attached = await store.attachHighlightToMindMap(hlLinkedToMap.id)
    assert.ok(attached.highlight.linkedMindMapIds?.includes(attached.mindMap.id))
    const delMapRes = await store.deleteMindMap(attached.mindMap.id)
    assert.equal(delMapRes.deleted, true)
    const cardStillExists = (await store.getAllHighlights()).find((h) => h.id === hlLinkedToMap.id)
    assert.ok(cardStillExists, 'deleting a MindMap must preserve the highlight card itself')
    assert.equal(cardStillExists.linkedMindMapIds?.includes(attached.mindMap.id) ?? false, false)

    // 4. Fix #2 & #25: Global search penetrates local Markdown & EPUB full-text body + batch archive status/delete
    const bodyDoc = await store.createOrUpdateArchiveDocument({
      title: '普通标题文献',
      content: '# 第一章\n\n这里包含独一无二的正文暗号：量子拓扑涌现假说2026。',
      itemType: 'markdown',
    })
    const pdfMagicBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8')
    const importedPdf = await store.importBinaryArchive({
      fileName: 'sample-paper.pdf',
      base64Data: pdfMagicBytes.toString('base64'),
      title: '本地导入测试论文 PDF',
      author: 'Test Author',
    })

    const searchHit = await store.globalSearch('量子拓扑涌现假说2026')
    assert.ok(
      searchHit.archives.some((a) => a.id === bodyDoc.id),
      'globalSearch must match unique phrases inside local Markdown body content',
    )

    const statusBatch = await store.batchUpdateArchivesStatus([bodyDoc.id, importedPdf.id], 'finished')
    assert.equal(statusBatch.updatedCount, 2)
    assert.equal((await store.listArchives()).find((a) => a.id === importedPdf.id)?.readingStatus, 'finished')

    // 5. Fix #3 & #21: Full library `.zip` export (with PDF/MD originals) + restore into fresh library + `.obsidian` safety guard
    const exportedZip = await store.exportFullLibraryArchiveZip()
    assert.ok(exportedZip.fileCount >= 2, 'zip archive must bundle physical PDF and Markdown files')
    assert.ok(exportedZip.zipBytes.byteLength > 100)

    const dstStore = new ReadingSpaceVaultStore(dstHome, { allowStandaloneSeed: false })
    await dstStore.initialize()
    const restoreRes = await dstStore.importFullLibraryArchiveZip(exportedZip.zipBytes, { mode: 'replace' })
    assert.equal(restoreRes.mode, 'replace')
    assert.equal(restoreRes.includedFiles, true)
    assert.ok(restoreRes.restoredFiles >= 2)

    const restoredArchives = await dstStore.listArchives()
    const restoredPdf = restoredArchives.find((a) => a.id === importedPdf.id)
    assert.ok(restoredPdf, 'PDF archive metadata must be restored from .zip')
    const restoredPdfAbs = join(dstStore.getLibraryPath(), restoredPdf.notePath)
    assert.equal(existsSync(restoredPdfAbs), true, 'physical PDF original file must be restored on disk')
    assert.deepEqual(await readFile(restoredPdfAbs), pdfMagicBytes)

    // Batch delete archives in destination standalone library
    const batchArcDel = await dstStore.batchDeleteArchives([restoredPdf.id])
    assert.equal(batchArcDel.removedCount, 1)
    assert.equal(existsSync(restoredPdfAbs), false)

    // External `.obsidian` vault must block backup import, archive batch delete, and mindmap delete
    await mkdir(join(extObsDir, '.obsidian'), { recursive: true })
    const obsGuard = new ReadingSpaceVaultStore(extObsDir, { allowStandaloneSeed: false })
    await obsGuard.initialize()
    await assert.rejects(() => obsGuard.importFullLibraryArchiveZip(exportedZip.zipBytes, { mode: 'merge' }), /Obsidian/)
    await assert.rejects(() => obsGuard.batchDeleteArchives(['any']), /Obsidian/)
    await assert.rejects(() => obsGuard.deleteMindMap('any'), /Obsidian/)

    // 6. Fix #7: Offline Youdao & Bing dictionary parsers
    const ydJson = parseYoudaoJsonApi(
      {
        ec: {
          word: [
            {
              'return-phrase': { l: { i: 'epistemology' } },
              ukphone: 'ɪˌpɪstəˈmɒlədʒi',
              usphone: 'ɪˌpɪstəˈmɑːlədʒi',
              trs: [{ tr: [{ l: { i: ['n. 认识论；知识论'] } }] }],
              wfs: [{ wf: { name: '复数', value: 'epistemologies' } }],
            },
          ],
        },
      },
      'epistemology',
    )
    assert.ok(ydJson?.found)
    assert.equal(ydJson?.word, 'epistemology')
    assert.equal(ydJson?.senses[0].pos, 'n.')
    assert.ok((ydJson?.audio.length ?? 0) >= 2)

    const ydHtml = parseYoudaoHtml(
      '<div id="phrsListTab"><span class="keyword">serendipity</span><span class="pronounce">英 [ˌserənˈdɪpəti]</span><div class="trans-container"><ul><li>n. 意外发现珍奇事物的本领；机缘凑巧</li></ul></div></div>',
      'serendipity',
    )
    assert.ok(ydHtml?.found)
    assert.match(ydHtml?.markdown ?? '', /机缘凑巧/)

    const bingRes = parseBingHtml(
      '<div class="qdef"><div id="headword"><h1>paradigm</h1></div><div class="hd_prUS">美 [&#39;pærə.daɪm]</div><ul><li><span class="pos">n.</span><span class="def">范式；典范；样式</span></li></ul><div class="hd_if">复数：paradigms</div></div><div id="sentenceSeg"><div class="se_li1"><div class="sen_en">A new programming paradigm.</div><div class="sen_cn">一种新的编程范式。</div></div></div>',
      'paradigm',
    )
    assert.ok(bingRes?.found)
    assert.equal(bingRes?.word, 'paradigm')
    assert.equal(bingRes?.senses[0].pos, 'n.')
    assert.ok(bingRes?.examples?.[0]?.includes('编程范式'))

    // 7. Fix #6, #10, #13 & #8: Unified model switch, independent `card-explain`, reversible check-in & registered deduplicated icons
    const updatedCfg = await mgr.update({
      quickQueryUnifiedModel: true,
      audioQueueAutoContinue: false,
    })
    assert.equal(updatedCfg.quickQueryUnifiedModel, true)
    assert.equal(updatedCfg.audioQueueAutoContinue, false)
    const cardExplainTpl = updatedCfg.quickTemplates.find((t) => t.id === 'card-explain')
    assert.ok(cardExplainTpl, 'card-explain template must exist independently from quick-explain')
    assert.equal(cardExplainTpl.hiddenInCapsule, true)

    const normClientCfg = normalizePluginConfig(updatedCfg)
    assert.equal(normClientCfg.quickQueryUnifiedModel, true)
    assert.ok(normClientCfg.quickTemplates.some((t) => t.id === 'card-explain' && t.hiddenInCapsule))

    const checkedOn = await store.recordReadingActivity({ checkedIn: true, readingMinutes: 35 })
    assert.equal(checkedOn.checkedIn, true)
    const checkedOff = await store.recordReadingActivity({ checkedIn: false })
    assert.equal(checkedOff.checkedIn, false, 'clicking today check-in again must allow cancelling check-in')

    const uiStore = new ReadingSpaceUiStore()
    uiStore.enqueueTrack({ id: 'ch-1', title: '第一章', text: '这是第一章的正文内容。' })
    assert.equal(uiStore.getSnapshot().audioQueue.length, 1)
    assert.equal(uiStore.getSnapshot().audioQueueAutoContinue, false)

    const iconsSource = await readFile(join(process.cwd(), 'src/client/icons.tsx'), 'utf8')
    assert.match(iconsSource, /translate:\s*\{\s*lucide:\s*Languages,\s*emoji:\s*'🈯'\s*\}/)
    assert.match(iconsSource, /globe:\s*\{\s*lucide:\s*Globe,\s*emoji:\s*'🌐'\s*\}/)
    assert.match(iconsSource, /dictionary:\s*\{\s*lucide:\s*BookA,\s*emoji:\s*'📕'\s*\}/)
    assert.match(iconsSource, /clip:\s*\{\s*lucide:\s*BookmarkPlus,\s*emoji:\s*'📥'\s*\}/)
    assert.match(iconsSource, /quote:\s*\{\s*lucide:\s*Quote,\s*emoji:\s*'❝'\s*\}/)
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(srcHome, { recursive: true, force: true })
    await rm(dstHome, { recursive: true, force: true })
    await rm(extObsDir, { recursive: true, force: true })
  }
})

test('Batch 3 features: Home widgets, Pomodoro history, SRS flashcards, Synapse <-> QuickNote conversion, WeRead QR & online sync, and MindMap reply write-back', async () => {
  const prevDshHome = process.env.DSH_HOME
  const testHome = await mkdtemp(join(tmpdir(), 'rs-batch3-'))
  const extObsDir = await mkdtemp(join(tmpdir(), 'rs-batch3-obs-'))
  await mkdir(join(extObsDir, '.obsidian'), { recursive: true })
  process.env.DSH_HOME = testHome

  try {
    const libPath = join(testHome, 'readingspace')
    const mgr = new ReadingSpaceConfigManager()
    await mgr.load()
    await mgr.update({ standaloneLibraryPath: libPath })

    // 1. Config normalization for Home widgets (#17/#24), Synapse convert behavior (#22), MiniDock corner (#16), Pomodoro sound (#13)
    const cfg0 = mgr.getConfig()
    assert.equal(cfg0.homeWidgets?.length, 12, 'All 12 Home widgets must be registered by default')
    assert.equal(cfg0.synapseConvertBehavior, 'ask', 'Default Synapse conversion behavior must ask via modal')
    assert.equal(cfg0.miniDockChatCorner, 'bottom-right')
    assert.equal(cfg0.pomodoroSoundEnabled, true)

    const cfgUpdated = await mgr.update({
      synapseConvertBehavior: 'move',
      miniDockChatCorner: 'top-left',
      pomodoroSoundEnabled: false,
      homeWidgets: (cfg0.homeWidgets ?? []).map((w) =>
        w.id === 'pomodoro-clock' ? { ...w, size: 'L' } : w,
      ),
    })
    assert.equal(cfgUpdated.synapseConvertBehavior, 'move')
    assert.equal(cfgUpdated.miniDockChatCorner, 'top-left')
    assert.equal(cfgUpdated.pomodoroSoundEnabled, false)
    assert.equal(cfgUpdated.homeWidgets?.find((w) => w.id === 'pomodoro-clock')?.size, 'L')

    const clientNorm = normalizePluginConfig(cfgUpdated)
    assert.equal(clientNorm.synapseConvertBehavior, 'move')
    assert.equal(clientNorm.miniDockChatCorner, 'top-left')
    assert.equal(clientNorm.homeWidgets?.length, 12)

    const store = new ReadingSpaceVaultStore(libPath, { allowStandaloneSeed: true })
    await store.initialize()

    // 2. Pomodoro history board (#13/#24) aligned with Obsidian `.reading-space/pomodoro/history.json`
    const p1 = await store.appendPomodoroHistory({
      endedAt: Date.now() - 3600_000,
      focusSeconds: 25 * 60,
      archiveId: 'arc-smart-reading',
      noteName: '如何阅读一本书',
      rotten: false,
      phase: 'focus',
    })
    assert.equal(p1.entry.rotten, false)
    assert.equal(p1.entry.focusSeconds, 1500)

    const p2 = await store.appendPomodoroHistory({
      focusSeconds: 180,
      noteName: '中途打断记录',
      rotten: true,
      phase: 'focus',
    })
    assert.equal(p2.entry.rotten, true)
    assert.ok(existsSync(join(libPath, '.reading-space/pomodoro/history.json')))

    const historyList = await store.listPomodoroHistory()
    assert.equal(historyList.length, 2)
    await store.deletePomodoroHistoryEntry(p2.entry.id)
    assert.equal((await store.listPomodoroHistory()).length, 1)

    // External Obsidian guard must reject clearing pomodoro history
    const obsGuard = new ReadingSpaceVaultStore(extObsDir, { allowStandaloneSeed: false })
    await obsGuard.initialize()
    await assert.rejects(() => obsGuard.clearPomodoroHistory(), /Obsidian/)

    // 3. Flashcard SRS scheduling & highlight-to-flashcard enrollment (#24)
    const allHighlights = await store.getAllHighlights()
    assert.ok(allHighlights.length > 0)
    const enrolled1 = await store.enrollHighlightAsFlashcard(allHighlights[0].id)
    assert.equal(enrolled1.alreadyExists, false)
    assert.equal(enrolled1.mark.cardKind, 'highlight')
    assert.equal(enrolled1.mark.linkedHighlightId, allHighlights[0].id)

    const enrolled2 = await store.enrollHighlightAsFlashcard(allHighlights[0].id)
    assert.equal(enrolled2.alreadyExists, true)
    assert.equal(enrolled2.mark.id, enrolled1.mark.id)

    const reviewedLearning = await store.reviewLookupMark(enrolled1.mark.id, 'learning')
    assert.ok(reviewedLearning)
    assert.equal(reviewedLearning.srsIntervalDays, 0)
    assert.ok((reviewedLearning.nextReviewAt ?? 0) > Date.now())

    const reviewedReviewing = await store.reviewLookupMark(enrolled1.mark.id, 'reviewing')
    assert.ok(reviewedReviewing)
    assert.ok((reviewedReviewing.srsIntervalDays ?? 0) >= 1)

    const reviewedMastered = await store.reviewLookupMark(enrolled1.mark.id, 'mastered')
    assert.ok(reviewedMastered)
    assert.ok((reviewedMastered.srsIntervalDays ?? 0) >= 4)

    // 4. Synapse <-> QuickNote / Todo bidirectional conversion (#22)
    const synItem1 = await store.upsertSynapsePrompt({
      title: '测试速记 A',
      content: '把这条速记保留原件转为灵感闪念 #方法论',
      tags: ['方法论'],
      sourceTitle: '测试来源 A',
    })
    const synItem2 = await store.upsertSynapsePrompt({
      title: '测试速记 B',
      content: '把这条速记移动转为阅读待办并移除原速记',
      tags: [],
      sourceTitle: '测试来源 B',
    })

    const convKeep = await store.convertSynapseToQuickNote([synItem1.id], 'note', false)
    assert.equal(convKeep.createdNotes.length, 1)
    assert.equal(convKeep.createdNotes[0].kind, 'note')
    assert.ok(convKeep.synapsePrompts.some((p) => p.id === synItem1.id), 'Original synapse item kept when removeSource=false')

    const convMove = await store.convertSynapseToQuickNote([synItem2.id], 'todo', true)
    assert.equal(convMove.createdNotes.length, 1)
    assert.equal(convMove.createdNotes[0].kind, 'todo')
    assert.ok(!convMove.synapsePrompts.some((p) => p.id === synItem2.id), 'Original synapse item removed when removeSource=true')

    const backToSynapse = await store.sendQuickNoteToSynapse(convKeep.createdNotes[0].clientNoteId, false)
    assert.ok(backToSynapse.item)
    assert.match(backToSynapse.item.content, /方法论/)

    // 5. WeRead ISO QR SVG generator & online sync deduplication with previously pasted book (#9)
    const qrDataUrl = encodeQrSvgDataUrl('https://weread.qq.com/web/confirm?pf=2&uid=test_uid_123456')
    assert.ok(qrDataUrl.startsWith('data:image/svg+xml;base64,'))
    const decodedSvg = Buffer.from(qrDataUrl.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8')
    assert.match(decodedSvg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(decodedSvg, /<path d="M/)

    const parsedCookies = parseRawCookieString('Cookie: wr_vid=998877; wr_skey=sec_abc; wr_name=Cosmos')
    assert.equal(parsedCookies.wr_vid, '998877')
    assert.equal(parsedCookies.wr_skey, 'sec_abc')

    // First import a book via manual paste, add a local user comment, then sync the same book via online WeRead sync
    const pastedBook = await store.importWeReadNotes(
      '《深度工作》\n卡尔·纽波特\n◆ 第一章\n◆ 浮浅工作无法创造持久价值。',
      { overrideTitle: '深度工作', overrideAuthor: '卡尔·纽波特' },
    )
    const pastedCards = await store.getAllHighlights({ archiveId: pastedBook.archive.id })
    assert.equal(pastedCards.length, 1)
    await store.addHighlightComment(pastedCards[0].id, '这是我在本地手工写的深度读书批注，绝不能被联网同步覆盖！')

    const onlineSynced = await store.importWeReadOnlineBook({
      bookId: '3300012345',
      title: '深度工作',
      author: '卡尔·纽波特',
      chapterCount: 2,
      bookmarkCount: 2,
      reviewCount: 1,
      entries: [
        {
          chapter: '第一章',
          quote: '浮浅工作无法创造持久价值。',
        },
        {
          chapter: '第二章',
          quote: '高质量工作产出 = 时间 × 专注度。',
          thought: '微信读书端新写的想法',
          bookmarkId: 'bm-new-2',
        },
      ],
    })
    assert.equal(onlineSynced.archive.id, pastedBook.archive.id, 'Online sync must match existing pasted book seamlessly')
    assert.equal(onlineSynced.archive.sourceUrl, 'weread://book-id/3300012345')
    assert.equal(onlineSynced.importedHighlights, 2)

    const mergedCards = await store.getAllHighlights({ archiveId: pastedBook.archive.id })
    assert.equal(mergedCards.length, 2, 'Existing pasted highlight must be merged in-place without duplicate cards')
    const originalCardAfterSync = mergedCards.find((c) => c.id === pastedCards[0].id)
    assert.ok(
      originalCardAfterSync?.comments?.some((cm) => cm.content.includes('绝不能被联网同步覆盖')),
      'Local user comments must be preserved intact during incremental WeRead online sync',
    )

    // 6. MindMap AI reply write-back parser (#18): both Mermaid `mindmap` and Markdown indented outlines
    const fromMermaid = parseReplyToMindMapBranches(
      '```mermaid\nmindmap\n  root((核心议题))\n    理论基础\n      认知负荷\n      刻意练习\n    实践路径\n      时间块管理\n```',
    )
    assert.equal(fromMermaid.length, 2)
    assert.equal(fromMermaid[0].text, '理论基础')
    assert.equal(fromMermaid[0].children.length, 2)
    assert.equal(fromMermaid[1].text, '实践路径')

    const fromBullets = parseReplyToMindMapBranches(
      '- 第一分支：核心命题\n  - 子论据 A\n  - 子论据 B\n- 第二分支：边界条件',
    )
    assert.equal(fromBullets.length, 2)
    assert.equal(fromBullets[0].children.length, 2)
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(testHome, { recursive: true, force: true })
    await rm(extObsDir, { recursive: true, force: true })
  }
})

test('WeRead sync imports progress, book reviews, and real styles once while preserving local edits', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rs-weread-rework-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const store = new ReadingSpaceVaultStore(directory)
  await store.initialize()
  const service = new WeReadSyncService()
  assert.equal((await service.getSyncStatus(directory)).schedule, 'off')
  await service.saveManualCookie(directory, 'wr_vid=demo; wr_skey=synthetic')
  await service.settings(directory, { includeDailyReading: true, includeShelf: true })
  const calls: string[] = []
  let blocked = false
  let revised = false
  let colorStyle = 2
  let style = 0
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    calls.push(url.pathname)
    if (blocked) return Response.json({}, { status: 429 })
    switch (url.pathname) {
      case '/user/notebooks':
        return Response.json({ books: [{ book: { bookId: 'demo', title: '阅读原理' }, noteCount: 1, sort: revised ? 1795835000 : 1795834000 }] })
      case '/web/shelf/sync':
        return Response.json({
          books: [{ bookId: 'quiet', title: '无划线的在读书' }],
          bookProgress: [{ bookId: 'quiet', progress: 44, updateTime: 1795830000 }],
        })
      case '/web/book/readInfo':
        return Response.json({
          bookInfo: { author: '演示作者', categoryTitle: '阅读', encodeId: 'demoBook' },
          dailyReading: { '2026-11-28': 300 },
        })
      case '/web/book/getProgress':
        return Response.json({ book: url.searchParams.get('bookId') === 'quiet'
          ? { progress: 44, readingTime: 400 }
          : { progress: 62, readingTime: 8100, updateTime: 1795834000 } })
      case '/book/bookmarklist':
        return Response.json({
          chapters: [{ chapterUid: 4, title: '第一章' }],
          updated: [{ bookmarkId: 'mark', markText: '阅读需要回到原文。', chapterUid: 4, colorStyle, style }],
        })
      case '/review/list':
        return Response.json({ reviews: [{ review: { isBookReview: true, content: '适合反复复读。', star: 4 } }] })
      default:
        assert.fail(`Unexpected WeRead request: ${url.pathname}`)
    }
  })
  const listed = await service.fetchNotebooks(store)
  assert.deepEqual(listed.map(({ bookId, syncStatus }) => [bookId, syncStatus]), [['demo', 'new'], ['quiet', 'new']])
  const [book] = listed
  const [{ archive }] = (await service.syncSelectedBooks(store, [book], ['#复盘', '复盘'])).results
  assert.equal(archive.progress, 62)
  assert.equal(archive.readingStatus, 'reading')
  assert.equal(archive.wereadMeta?.category, '阅读')
  assert.equal(archive.wereadMeta?.readingSeconds, 8100)
  assert.equal(archive.wereadMeta?.readerUrl, 'https://weread.qq.com/web/reader/demoBook')
  assert.ok(archive.tags.includes('复盘'))
  assert.match((await store.readDocument(archive.id)).content, /整书书评[\s\S]+4 \/ 5[\s\S]+适合反复复读/)
  const [highlight] = await store.getAllHighlights({ archiveId: archive.id })
  assert.equal(highlight.color, 'purple')
  assert.equal(highlight.style, 'underline')
  assert.equal((await service.readingActivity(directory))['2026-11-28'], 300)

  calls.length = 0
  const nextList = await service.fetchNotebooks(store)
  assert.deepEqual(calls, ['/user/notebooks', '/web/shelf/sync'])
  assert.equal(nextList[0].syncStatus, 'current')
  const [quiet] = (await service.syncSelectedBooks(store, [nextList[1]])).results
  assert.equal(quiet.archive.progress, 44)
  assert.equal(quiet.importedHighlights, 0)

  await store.upsertHighlight({ ...highlight, color: 'green' })
  await store.addHighlightComment(highlight.id, '保留本地批注')
  colorStyle = 1
  style = 2
  revised = true
  const [changed] = await service.fetchNotebooks(store)
  assert.equal(changed.syncStatus, 'updated')
  await service.syncSelectedBooks(store, [changed])
  const [updated] = await store.getAllHighlights({ archiveId: archive.id })
  assert.equal(updated.id, highlight.id)
  assert.equal(updated.color, 'green')
  assert.equal(updated.style, 'wavy')
  assert.ok(updated.comments?.some((comment) => comment.content === '保留本地批注'))

  calls.length = 0
  blocked = true
  await assert.rejects(() => service.syncSelectedBooks(store, [changed]), /HTTP 429/)
  assert.deepEqual(calls, ['/web/book/readInfo'])
  assert.match((await service.getSyncStatus(directory)).pauseReason ?? '', /已暂停/)
  await assert.rejects(() => service.fetchNotebooks(store), /已暂停/)
  assert.equal(calls.length, 1)
})

test('Archive tags support repeatable add/remove, same-title books stay independent, and local ownership is protected', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rs-archive-tags-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const store = new ReadingSpaceVaultStore(directory)
  const first = await store.createOrUpdateArchiveDocument({
    title: '同名样本', content: '第一份正文', sourceUrl: 'dsh://session/demo', tags: ['#资料'],
  })
  const second = await store.createOrUpdateArchiveDocument({ title: '同名样本', content: '第二份正文' })
  assert.notEqual(first.notePath, second.notePath)
  assert.equal((await store.readDocument(first.id)).content, '第一份正文')
  assert.deepEqual(first.tags, ['资料', 'DSH对话'])
  assert.equal(await store.updateArchiveTags([first.id, second.id, second.id, 'constructor'], { add: ['#复盘', '复盘'] }), 2)
  assert.equal(await store.updateArchiveTags([first.id, second.id], { add: ['复盘'] }), 0)
  assert.equal(await store.updateArchiveTags([first.id], { remove: ['#资料'] }), 1)
  assert.deepEqual((await store.listArchives()).find((item) => item.id === first.id)?.tags, ['DSH对话', '复盘'])
  await mkdir(join(directory, '.obsidian'))
  await assert.rejects(() => store.updateArchiveTags([first.id], { remove: ['复盘'] }), /外部 Obsidian/)
})

test('Removing audio queue entries preserves the selected track or resets playback on removal', () => {
  const ui = new ReadingSpaceUiStore()
  for (const id of ['a', 'b', 'c']) ui.enqueueTrack({ id, title: id, text: '一段可读取的测试文本。' })
  ui.removeAudioTrack('c')
  assert.deepEqual(ui.getSnapshot().audioQueue.map((track) => track.id), ['a', 'b'])
  ui.removeAudioTrack('a')
  assert.equal(ui.getSnapshot().audioQueue[ui.getSnapshot().currentTrackIndex]?.id, 'b')
  assert.equal(ui.getSnapshot().isPlaying, false)
  ui.removeAudioTrack('b')
  assert.equal(ui.getSnapshot().audioQueue.length, 0)
})

test('palette and template order survive host and client normalization and config reload', async () => {
  const home = await mkdtemp(join(tmpdir(), 'rs-sort-config-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const manager = new ReadingSpaceConfigManager()
    const initial = await manager.load()
    const palette = initial.highlightPalette!
    const customColor = { id: 'c-#0d9488', hex: '#0d9488', label: '回归色', builtin: false } as const
    const desiredColors = [palette[2], customColor, palette[0], palette[1], ...palette.slice(3)]
    const [first, second, ...others] = initial.quickTemplates
    await manager.update({
      highlightPalette: desiredColors,
      quickTemplates: [second, first, ...others],
      selectionToolbarRows: 2,
    })

    const config = await new ReadingSpaceConfigManager().load()
    const client = normalizePluginConfig(config)
    assert.deepEqual(client.highlightPalette?.map((item) => item.id), desiredColors.map((item) => item.id))
    assert.equal(client.highlightPalette?.[1].label, '回归色')
    assert.deepEqual(client.quickTemplates.slice(0, 2).map((tpl) => tpl.id), [second.id, first.id])
    assert.equal(client.selectionToolbarRows, 2)

    const configWithoutOptionalFields = normalizePluginConfig({ highlightPalette: [customColor] })
    assert.equal(configWithoutOptionalFields.selectionToolbarRows, 'auto')
    assert.deepEqual(configWithoutOptionalFields.highlightPalette?.map((item) => item.id),
      [customColor.id, 'yellow', 'green', 'purple', 'blue', 'red'])
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    await rm(home, { recursive: true, force: true })
  }
})

test('Synapse relative reordering persists, preserves group membership, and handles concurrent moves', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rs-synapse-sort-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: directory })
  const store = config.getStore()
  const controller = new StandaloneBridgeController(config)
  const write = (id: string) => store.upsertSynapsePrompt({ id, title: id, content: '样本文本 ' + id })
  for (const id of ['a', 'b', 'c', 'd', 'old']) await write(id)
  for (const id of ['b', 'd']) await store.upsertSynapsePrompt({ id, content: id, pinned: true })
  await store.upsertSynapsePrompt({ id: 'old', content: '已完成片段', completed: true })
  const move = (id: string, targetId: string) => handleInternalPanelApi(config, controller, 'synapse.reorder', { id, targetId })
  const order = async () => (await store.listSynapsePrompts()).map((item) => item.id)

  assert.deepEqual((await order()).slice(0, 2), ['d', 'b'])
  await Promise.all([move('b', 'd'), move('a', 'c')])
  assert.deepEqual(await order(), ['b', 'd', 'old', 'a', 'c'])
  await move('a', 'b')
  await move('a', 'old')
  assert.deepEqual(await order(), ['b', 'd', 'old', 'a', 'c'])
  await handleInternalPanelApi(config, controller, 'synapse.setOrder', { ids: ['b', 'd', 'old', 'c', 'a'] })
  assert.deepEqual(await order(), ['b', 'd', 'old', 'c', 'a'])
})

test('Changing audio queue order follows the same current track and sentence', () => {
  const ui = new ReadingSpaceUiStore()
  ui.syncRuntimeConfig({ ...CLIENT_DEFAULT_TTS_CONFIG, provider: 'browser' }, 1, [])
  for (const id of ['a', 'b', 'c']) {
    ui.enqueueTrack({ id, title: id, text: '第一句。第二句。', sentences: ['第一句。', '第二句。'] })
  }
  ui.selectQueueIndex(1)
  ui.seekToSentence(1)
  const before = ui.getSnapshot()
  ui.reorderAudioQueue('b', 'c')
  ui.reorderAudioQueue('missing', 'b')
  const after = ui.getSnapshot()
  assert.deepEqual(after.audioQueue.map((track) => track.id), ['a', 'c', 'b'])
  assert.equal(after.audioQueue[after.currentTrackIndex].id, 'b')
  assert.equal(after.currentSentenceIndex, 1)
  assert.equal(after.isPlaying, before.isPlaying)
  assert.equal(after.activeSpokenSentence, before.activeSpokenSentence)
})

test('WeRead revisits an unchanged old book missing progress and refreshes only archive metadata', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rs-weread-progress-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const service = new WeReadSyncService()
  const store = new ReadingSpaceVaultStore(dir)
  await service.saveManualCookie(dir, 'wr_vid=demo; wr_skey=synthetic')
  const readUpdated = 1795834000
  const watermark = JSON.stringify([readUpdated * 1000, 1, undefined, false])
  const { archive } = await store.importWeReadOnlineBook({
    bookId: '1042', title: '保留原文的旧书',
    chapterCount: 1, bookmarkCount: 1, reviewCount: 0,
    entries: [{ bookmarkId: 'b', quote: '已有摘录' }],
    metadata: { bookId: '1042', kind: 'book', watermark },
  })
  const prior = await store.readDocument(archive.id)
  const paths: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    paths.push(url.pathname)
    if (url.pathname === '/user/notebooks') {
      return Response.json({ books: [{ book: { bookId: '1042', title: archive.title }, noteCount: 1, sort: readUpdated }] })
    }
    if (url.pathname === '/web/book/getProgress') {
      return Response.json({ bookId: '1042', book: { progress: 38, readingTime: 6200, updateTime: readUpdated } })
    }
    assert.fail('Progress-only refresh attempted ' + url.pathname)
  })

  const [book] = await service.fetchNotebooks(store)
  assert.equal(book.syncStatus, 'updated')
  await service.syncSelectedBooks(store, [book])
  const updated = (await store.listArchives()).find((item) => item.id === archive.id)
  assert.equal(updated?.wereadMeta?.progress, 38)
  assert.equal(updated?.wereadMeta?.readingSeconds, 6200)
  assert.equal((await store.readDocument(archive.id)).content, prior.content)
  assert.deepEqual(paths, ['/user/notebooks', '/web/book/getProgress'])
})

test('WeRead sync skips the book-only route for official accounts and retains other successful items', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rs-weread-partial-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = new ReadingSpaceVaultStore(dir)
  const service = new WeReadSyncService()
  await service.saveManualCookie(dir, 'wr_vid=demo; wr_skey=synthetic')
  const paths: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    const id = url.searchParams.get('bookId')
    paths.push(url.pathname)
    if (url.pathname === '/web/book/readInfo') {
      if (id?.startsWith('MP_WXS_')) return Response.json({ errCode: -2012 })
      return Response.json({}, { status: 503 })
    }
    if (url.pathname === '/book/bookmarklist') {
      return Response.json({ book: { title: '公众号文章' }, updated: [{ bookmarkId: '1', markText: '公众号的划线内容' }] })
    }
    if (url.pathname === '/review/list') return Response.json({ reviews: [] })
    if (url.pathname === '/web/mp/cover') return Response.json({ coverBoxInfo: {} })
    assert.fail(url.pathname)
  })
  const result = await service.syncSelectedBooks(store, [
    { bookId: 'book-503', title: '单本暂不可用' },
    { bookId: 'MP_WXS_demo', title: '公众号文章' },
  ])
  assert.deepEqual(paths, ['/web/book/readInfo', '/book/bookmarklist', '/review/list', '/web/mp/cover'])
  assert.equal(result.totalBooks, 1)
  assert.equal(result.results[0].archive.wereadMeta?.kind, 'article')
  assert.equal(result.results[0].importedHighlights, 1)
  assert.deepEqual(result.failures.map((failure) => failure.bookId), ['book-503'])
  assert.match(result.failures[0].message, /readInfo.*503/)
  assert.equal((await service.getSyncStatus(dir)).pauseReason, undefined)
})

test('Mini panels anchor the opposite edge and resize within the available workspace', () => {
  const rect = { left: 220, right: 640, top: 300, bottom: 710 }
  const bounds = { left: 70, right: 800, top: 100, bottom: 810 }
  const left = resizeMiniPanel(rect, bounds, 'left', -200, 50)
  assert.deepEqual(left, { dx: -150, width: 570, height: 410 })
  assert.equal(rect.left + left.dx + left.width, rect.right)
  const right = resizeMiniPanel(rect, bounds, 'right', 300, -200)
  assert.deepEqual(right, { dx: 0, width: 580, height: 410 })
  const corner = resizeMiniPanel(rect, bounds, 'bottom-left', 220, 200)
  assert.deepEqual(corner, { dx: 120, width: 300, height: 510 })
})

test('Rechecking WeRead clears a legacy login pause only after the catalog accepts the current authorization', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rs-weread-recheck-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const service = new WeReadSyncService()
  const store = new ReadingSpaceVaultStore(directory)
  await service.saveManualCookie(directory, 'wr_vid=demo; wr_skey=synthetic')
  const requests: string[] = []
  let response: unknown = { errCode: -2012 }
  let status = 200
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    requests.push(url.pathname)
    if (url.pathname === '/web/login/renewal') return Response.json({})
    assert.equal(url.pathname, '/user/notebooks')
    return Response.json(response, { status })
  })

  await assert.rejects(() => service.fetchNotebooks(store), /登录已过期/)
  assert.equal((await service.getSyncStatus(directory)).canRecheckAuthorization, true)
  await assert.rejects(() => service.recheckAuthorization(directory), /登录已过期/)
  assert.deepEqual(requests, ['/user/notebooks', '/web/login/renewal', '/user/notebooks'])
  response = {}
  await assert.rejects(() => service.recheckAuthorization(directory), /未返回可验证/)
  assert.equal((await service.getSyncStatus(directory)).canRecheckAuthorization, true)
  response = { books: [] }
  const validated = await service.recheckAuthorization(directory)
  assert.ok(validated.session.loggedIn)
  assert.equal(validated.sync.pauseReason, undefined)
  status = 429
  await assert.rejects(() => service.fetchNotebooks(store), /HTTP 429/)
  assert.equal((await service.getSyncStatus(directory)).canRecheckAuthorization, false)
  const count = requests.length
  await assert.rejects(() => service.recheckAuthorization(directory), /HTTP 429/)
  assert.equal(requests.length, count)
})

test('WeRead manual sync returns before the catalog and reports each committed book across hosts', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-weread-background-'))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: path })
  const store = config.getStore()
  const login = new WeReadSyncService()
  const bridge = new StandaloneBridgeController(config)
  await login.saveManualCookie(path, 'wr_vid=demo; wr_skey=synthetic')
  let allowCatalog!: () => void
  let releaseLastBook!: () => void
  const catalogGate = new Promise<void>((resolve) => { allowCatalog = resolve })
  const finishGate = new Promise<void>((resolve) => { releaseLastBook = resolve })
  t.after(async () => {
    allowCatalog()
    releaseLastBook()
    await rm(path, { recursive: true, force: true })
  })
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    const bookId = url.searchParams.get('bookId')
    if (url.pathname === '/user/notebooks') {
      await catalogGate
      return Response.json({ books: ['101', '102'].map((id) => ({ book: { bookId: id, title: '演示书' + id }, noteCount: 0, sort: 1795834000 })) })
    }
    if (url.pathname === '/web/book/readInfo') {
      if (bookId === '102') await finishGate
      return Response.json({ bookInfo: {} })
    }
    if (url.pathname === '/web/book/getProgress') return Response.json({ book: { progress: 24, readingTime: 420 } })
    assert.fail(url.pathname)
  })
  const start = () => handleInternalPanelApi(config, bridge, 'weread.startSync', { mode: 'incremental' })
  const started = await start() as { job: { id: string; state: string; total?: number } }
  assert.equal(started.job.state, 'running')
  assert.equal(started.job.total, undefined)
  const attached = await start() as { busy: boolean; job?: { id: string }; attachedExisting?: boolean }
  assert.equal(attached.busy, true)
  assert.equal(attached.attachedExisting, true)
  assert.equal(attached.job?.id, started.job.id)
  allowCatalog()
  const remote = new WeReadSyncService()
  const readJob = async () => (await remote.getSyncJob(path)).job
  try {
    const busy = await waitForWeReadJob(readJob, (job) => job.state === 'running' && job.processed === 1)
    assert.equal(busy.id, started.job.id)
    assert.equal(busy.total, 2)
    assert.equal((await store.listArchives()).filter(a => a.wereadMeta).length, 1)
  } finally {
    releaseLastBook()
    await waitForWeReadJob(readJob, (job) => job.state !== 'running')
  }
  const completed = await readJob()
  assert.equal(completed?.state, 'completed')
  assert.equal(completed?.processed, 2)
  assert.equal(completed?.updated, 2)
})

async function waitForWeReadJob(
  readJob: () => Promise<import('./types.ts').WeReadSyncJob | undefined>,
  done: (job: import('./types.ts').WeReadSyncJob) => boolean,
) {
  const until = Date.now() + 7_000
  while (Date.now() < until) {
    const job = await readJob()
    if (job && done(job)) return job
    await new Promise<void>((resolve) => setTimeout(resolve, 30))
  }
  assert.fail('WeRead sync status did not reach the expected state')
}

test('WeRead full sync refreshes current books, includes shelf books, and protects local content when remote data is incomplete', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-weread-full-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: path })
  const bridge = new StandaloneBridgeController(config)
  const service = new WeReadSyncService()
  const store = config.getStore()
  await service.saveManualCookie(path, 'wr_vid=demo; wr_skey=synthetic')
  await service.settings(path, { remoteDeletePolicy: 'delete' })
  const time = 1795834000
  const seed = async (id: string, title: string, quotes: Array<{ bookmarkId: string; quote: string; thought?: string }>) =>
    store.importWeReadOnlineBook({
      bookId: id, title,
      chapterCount: 1, bookmarkCount: quotes.length, reviewCount: 0,
      metadata: {
        bookId: id, kind: 'book', progress: 25, readingSeconds: 120,
        watermark: JSON.stringify([time * 1000, quotes.length, undefined, false]),
      },
      entries: quotes,
    })
  const { archive } = await seed('301', '可覆盖云端书稿', [
    { bookmarkId: 'keep', quote: '云端旧划线', thought: '远端旧想法' },
    { bookmarkId: 'deleted', quote: '已删除的远端划线' },
    { bookmarkId: 'local', quote: '曾同步后本地补写的摘录' },
  ])
  const { archive: incomplete } = await seed('302', '远端想法未取全的书', [{ bookmarkId: 'old', quote: '应保留的本地正文' }])
  const independent = await store.createOrUpdateArchiveDocument({ title: '独立书稿', content: '独立正文' })
  await store.addHighlightComment('wr:301:keep', '本地手写批注')
  await store.addHighlightComment('wr:301:local', '远端删除后保留的本地批注')
  const originalIncomplete = (await store.readDocument(incomplete.id)).content
  const requests: Array<{ route: string; id: string | null; cursor: string | null }> = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    const id = url.searchParams.get('bookId')
    const cursor = url.searchParams.get('maxIdx')
    requests.push({ route: url.pathname, id, cursor })
    switch (url.pathname) {
      case '/user/notebooks':
        return Response.json({ books: [
          { book: { bookId: '301', title: archive.title }, noteCount: 3, sort: time },
          { book: { bookId: '302', title: incomplete.title }, noteCount: 1, sort: time },
        ] })
      case '/web/shelf/sync':
        return Response.json({ books: [{ bookId: 'MP_WXS_303', title: '仅个人书架的公众号' }] })
      case '/web/mp/cover':
        return Response.json({ coverBoxInfo: {} })
      case '/web/book/readInfo':
        assert.notEqual(id, 'MP_WXS_303')
        return Response.json({ bookInfo: {} })
      case '/web/book/getProgress':
        return Response.json({ book: { progress: 39, readingTime: 600 } })
      case '/book/bookmarklist':
        return Response.json({ chapters: [{ chapterUid: 1, title: '第一章' }],
          updated: id === '301' ? [{ bookmarkId: 'keep', markText: '云端新划线', chapterUid: 1 }] : [] })
      case '/review/list':
        if (id === '301') {
          if (cursor === '44') {
            return Response.json({ hasMore: 0, reviews: [{ review: { reviewId: 'review-2', content: '第二页想法' } }] })
          }
          return Response.json({ hasMore: 1, maxIdx: 44, totalCount: 2,
            reviews: [{ review: { reviewId: 'review-1', abstract: '云端新划线', content: '远端新想法' } }] })
        }
        return Response.json(id === '302' ? { hasMore: 1, reviews: [] } : { reviews: [] })
      default:
        assert.fail(url.pathname)
    }
  })
  const request = (mode: 'incremental' | 'full', confirmOverwrite = false) =>
    handleInternalPanelApi(config, bridge, 'weread.startSync', { mode, confirmOverwrite }) as Promise<{ job: { id: string } }>
  const waitForTerminal = (id: string) => waitForWeReadJob(async () => {
    const status = await service.getSyncJob(path)
    return status.busy ? undefined : status.job
  }, (job) => job.id === id && job.state !== 'running')
  const incremental = await request('incremental')
  const skipped = await waitForTerminal(incremental.job.id)
  assert.equal(skipped.updated, 0)
  assert.equal(skipped.skipped, 2)
  assert.deepEqual(requests.map((request) => request.route), ['/user/notebooks'])

  await assert.rejects(() => request('full'), /确认全量覆盖范围/)
  const full = await request('full', true)
  const result = await waitForTerminal(full.job.id)
  assert.equal(result.total, 3)
  assert.equal(result.processed, 3)
  assert.equal(result.updated, 2)
  assert.equal(result.skipped, 0)
  assert.deepEqual(result.failures.map((failure) => failure.bookId), ['302'])
  assert.ok(requests.some(({ route }) => route === '/web/shelf/sync'))
  assert.ok(requests.some(({ route, id, cursor }) => route === '/review/list' && id === '301' && cursor === '44'))
  const newDoc = (await store.readDocument(archive.id)).content
  assert.match(newDoc, /云端新划线/)
  assert.match(newDoc, /第二页想法/)
  assert.doesNotMatch(newDoc, /已删除的远端划线/)
  const cards = await store.getAllHighlights({ archiveId: archive.id })
  assert.equal(cards.some((card) => card.id === 'wr:301:deleted'), false)
  assert.deepEqual(cards.find(({ id }) => id === 'wr:301:keep')?.comments?.map(({ content }) => content),
    ['本地手写批注', '远端新想法'])
  assert.equal(cards.find(({ id }) => id === 'wr:301:local')?.comments?.[0].content, '远端删除后保留的本地批注')
  assert.equal((await store.readDocument(incomplete.id)).content, originalIncomplete)
  assert.equal((await store.readDocument(independent.id)).content, '独立正文')
})

test('WeRead full sync refreshes empty-note books from shelf progress without per-book requests', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-weread-shelf-fast-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const service = new WeReadSyncService()
  const store = new ReadingSpaceVaultStore(path)
  await service.saveManualCookie(path, 'wr_vid=demo; wr_skey=synthetic')
  const time = 1795834000
  const seeds = ['501', '502', '503']
  for (const id of seeds) {
    await store.importWeReadOnlineBook({
      bookId: id, title: '书目' + id, chapterCount: 0, bookmarkCount: 0, reviewCount: 0, entries: [],
      metadata: { bookId: id, kind: 'book', progress: 3, readingSeconds: 80, watermark: JSON.stringify([time * 1000, 0, 3, false]) },
    })
  }
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    calls.push(url.pathname)
    if (url.pathname === '/user/notebooks') return Response.json({ books: [] })
    if (url.pathname === '/web/shelf/sync') return Response.json({
      books: seeds.map((bookId) => ({ bookId, title: '书架标题' + bookId })),
      bookProgress: seeds.map((bookId) => ({ bookId, progress: 14, readingTime: 1_500, updateTime: time + 600 })),
    })
    assert.fail('A full-sync book with complete shelf metadata made a redundant call: ' + url.pathname)
  })
  const started = await service.startSync(store, { mode: 'full' })
  const done = await waitForWeReadJob(async () => (await service.getSyncJob(path)).job, (job) => job.id === started.id && job.state !== 'running')
  assert.equal(done.state, 'completed')
  assert.equal(done.updated, 3)
  assert.deepEqual(calls, ['/user/notebooks', '/web/shelf/sync'])
  const archive = (await store.listArchives()).find((item) => item.wereadMeta?.bookId === '503')
  assert.equal(archive?.title, '书架标题503')
  assert.equal(archive?.progress, 14)
  assert.equal(archive?.wereadMeta?.readingSeconds, 1_500)
})

test('WeRead official-account avatar uses coverBoxInfo.mp_avatar and backfills unchanged archives', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-weread-mp-cover-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const service = new WeReadSyncService()
  const store = new ReadingSpaceVaultStore(path)
  await service.saveManualCookie(path, 'wr_vid=demo; wr_skey=synthetic')
  const time = 1795834000
  const id = 'MP_WXS_demo'
  const { archive } = await store.importWeReadOnlineBook({
    bookId: id, title: '公众号示例', chapterCount: 1, bookmarkCount: 1, reviewCount: 0,
    entries: [{ bookmarkId: 'keep', quote: '已有划线' }],
    metadata: { bookId: id, kind: 'article', watermark: JSON.stringify([time * 1000, 1, undefined, false]) },
  })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfi8AAAAASUVORK5CYII=', 'base64')
  await store.saveArchiveCoverBase64(archive.id, `data:image/png;base64,${png.toString('base64')}`)
  const prior = await store.readDocument(archive.id)
  const requested: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    requested.push(url.hostname + url.pathname)
    if (url.pathname === '/user/notebooks') {
      return Response.json({ books: [{ book: { bookId: id, title: archive.title }, noteCount: 0, sort: time }] })
    }
    if (url.pathname === '/web/mp/cover') {
      assert.equal(url.searchParams.get('bookId'), id)
      return Response.json({ cover: 'https://static.reader.qq.com/generic-book', coverBoxInfo: {
        mp_avatar: 'http://mmbiz.qpic.cn/avatar/square',
      } })
    }
    if (url.pathname === '/book/bookmarklist') return Response.json({ updated: [] })
    if (url.pathname === '/review/list') return Response.json({ reviews: [] })
    if (url.hostname === 'mmbiz.qpic.cn') {
      assert.equal(url.protocol, 'https:')
      assert.equal(new Headers(init?.headers).has('cookie'), false)
      return new Response(png, { headers: { 'content-type': 'image/png' } })
    }
    assert.fail(url.pathname)
  })
  const started = await service.startSync(store, { mode: 'incremental' })
  const done = await waitForWeReadJob(async () => (await service.getSyncJob(path)).job, (job) => job.id === started.id && job.state !== 'running')
  assert.equal(done.state, 'completed')
  assert.equal(done.updated, 1)
  assert.deepEqual(requested, ['i.weread.qq.com/user/notebooks', 'weread.qq.com/web/mp/cover', 'mmbiz.qpic.cn/avatar/square'])
  const updated = (await store.listArchives()).find((item) => item.id === archive.id)
  assert.ok(updated?.wereadMeta?.avatarCached)
  assert.ok(updated.wereadMeta.avatarCheckedAt)
  const cover = await store.ensureArchiveCoverFile(archive.id)
  assert.ok(cover)
  assert.deepEqual(await readFile(cover), png)
  assert.equal((await store.readDocument(archive.id)).content, prior.content)
  requested.length = 0
  const recheck = await service.startSync(store, { mode: 'incremental' })
  const preserved = await waitForWeReadJob(async () => (await service.getSyncJob(path)).job, (job) => job.id === recheck.id && job.state !== 'running')
  assert.equal(preserved.state, 'completed')
  assert.deepEqual((await service.getSyncStatus(path)).pendingRemoteDeletes?.[0].highlightIds, ['wr:MP_WXS_demo:keep'])
  assert.deepEqual(requested, ['i.weread.qq.com/user/notebooks', 'i.weread.qq.com/book/bookmarklist', 'i.weread.qq.com/review/list'])
  assert.match((await store.readDocument(archive.id)).content, /本书尚无同步的划线、涂鸦或想法/)
  assert.equal((await store.getAllHighlights({ archiveId: archive.id })).length, 1)

})

test('WeRead only reconciles complete snapshots and keeps decisions and local edits independent', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-weread-reconcile-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const service = new WeReadSyncService()
  const store = new ReadingSpaceVaultStore(path)
  await service.saveManualCookie(path, 'wr_vid=demo; wr_skey=synthetic')

  const book = { bookId: 'reconcile', title: '核对书稿', noteCount: 2, reviewCount: 0, bookmarkCount: 2 }
  const chapter = '第一章'
  const first = { bookmarkId: 'kept', markText: '保留的原句', chapterUid: 472302, range: '18-30' }
  const second = { bookmarkId: 'styled', markText: '本地已改颜色的原句', chapterUid: 472302, range: '42-63' }
  let state = 'initial'
  let cursorFetched = false
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    if (url.pathname === '/user/notebooks') return Response.json({ books: [{ book, noteCount: state === 'empty' ? 0 : 2 }] })
    if (url.pathname === '/web/book/readInfo') return Response.json({ bookInfo: book })
    if (url.pathname === '/web/book/getProgress') return Response.json({ book: { progress: 32 } })
    if (url.pathname === '/book/chapterInfos') return Response.json({ data: [{ updated: [{ chapterUid: first.chapterUid, title: chapter }] }] })
    if (url.pathname === '/book/bookmarklist') {
      if (state === 'incomplete') return Response.json({ updated: [first], hasMore: true })
      const updated = state === 'empty' ? [] : state === 'initial' ? [first, second] : [first]
      return Response.json({ updated, chapters: [{ chapterUid: first.chapterUid, title: chapter }] })
    }
    if (url.pathname === '/review/list') {
      if (state === 'empty') return Response.json({ reviews: [] })
      const review = (id: string, content: string) => ({ review: { reviewId: id, abstract: first.markText, range: first.range, content, chapterUid: first.chapterUid } })
      if (url.searchParams.has('maxIdx')) {
        cursorFetched = true
        return Response.json({ reviews: [review('thought-b', '第二条远端想法')] })
      }
      return Response.json({ reviews: [review('thought-a', '第一条远端想法')], totalCount: 2, hasMore: 1, maxIdx: 10 })
    }
    assert.fail(url.pathname)
  })

  const sync = async (mode: 'incremental' | 'full') => {
    const { id } = await service.startSync(store, { mode, bookIds: [book.bookId] })
    return waitForWeReadJob(async () => {
      const result = await service.getSyncJob(path)
      return result.busy ? undefined : result.job
    }, (job) => job.id === id && job.state !== 'running')
  }
  assert.equal((await sync('incremental')).state, 'completed')
  assert.equal(cursorFetched, true)
  const [archive] = await store.listArchives()
  const cards = () => store.getAllHighlights({ archiveId: archive.id })
  const kept = (await cards()).find((card) => card.content === first.markText)!
  const styled = (await cards()).find((card) => card.content === second.markText)!
  const [thoughtA, thoughtB] = kept.comments ?? []
  assert.deepEqual([thoughtA.content, thoughtB.content], ['第一条远端想法', '第二条远端想法'])
  await store.updateHighlightComment(kept.id, thoughtA.id, '我的本地修订')
  await store.deleteHighlightComment(kept.id, thoughtB.id)
  await store.batchUpdateHighlights([styled.id], { color: 'blue' })
  await store.updateArchiveProgress(archive.id, { readingStatus: 'unread' })
  assert.equal((await store.updateArchiveProgress(archive.id, { progress: 90 }))?.readingStatus, 'unread')

  const note = join(path, archive.notePath)
  const handWritten = '## 我的手写附记\n\n这一段保留原字。'
  await writeFile(note, `# ${book.title}\n\n> 来源：微信读书在线同步 · 共 2 条划线\n\n## ${chapter}\n\n> ${first.markText}\n\n${handWritten}\n`)
  const beforePartial = await readFile(note, 'utf8')
  state = 'incomplete'
  assert.equal((await sync('incremental')).state, 'failed')
  assert.equal(await readFile(note, 'utf8'), beforePartial)
  assert.equal((await service.getSyncStatus(path)).pendingRemoteDeletes, undefined)

  state = 'removed'
  assert.equal((await sync('full')).state, 'completed')
  const pending = (await service.getSyncStatus(path)).pendingRemoteDeletes?.[0]
  assert.deepEqual(pending?.highlightIds, [styled.id])
  assert.deepEqual(pending?.protectedHighlightIds, [styled.id])
  assert.equal((await cards()).length, 2)
  const merged = await readFile(note, 'utf8')
  assert.ok(merged.includes(handWritten))
  assert.match(merged, /我的本地修订/)
  assert.doesNotMatch(merged, /第二条远端想法/)
  assert.equal(merged.split(first.markText).length, 2)
  const confirmation = await service.resolvePendingRemoteDeletes(store, { action: 'delete' })
  assert.equal(confirmation.removedCount, 0)
  assert.equal(confirmation.taggedCount, 1)
  assert.ok((await cards()).find((card) => card.id === styled.id)?.tags?.includes('远端已删'))
})

test('Round 10 (#27-#34): 3 UI skins (zero Switch/Magpie wording, safe radii), synapse title sanitization, batch mindmap delete, and deep-link navigation', async () => {
  const standaloneDir = await mkdtemp(join(tmpdir(), 'rs-r10-standalone-'))
  const externalObsDir = await mkdtemp(join(tmpdir(), 'rs-r10-ext-obs-'))
  await mkdir(join(externalObsDir, '.obsidian'), { recursive: true })

  try {
    // 1. Verify UI Skin & Theme & Heatmap Palette persistence + zero forbidden brand strings + safe border-radius
    const themeSrc = await readFile(new URL('../client/theme.tsx', import.meta.url), 'utf8')
    assert.equal(/Switch Cockpit|Magpie HUD|WorkBuddy/i.test(themeSrc), false)
    assert.equal(/--rs-radius-ctrl:\s*999px/i.test(themeSrc), false)

    const cfgMgr = new ReadingSpaceConfigManager({ standaloneLibraryPath: standaloneDir })
    await cfgMgr.load()
    const updatedCfg = await cfgMgr.update({
      uiSkin: 'feather',
      theme: 'yunmoor-blue',
      heatmapPalette: 'twilight',
    })
    assert.equal(updatedCfg.uiSkin, 'feather')
    assert.equal(updatedCfg.theme, 'yunmoor-blue')
    assert.equal(updatedCfg.heatmapPalette, 'twilight')

    const normClientCfg = normalizePluginConfig(updatedCfg)
    assert.equal(normClientCfg.uiSkin, 'feather')
    assert.equal(normClientCfg.theme, 'yunmoor-blue')
    assert.equal(normClientCfg.heatmapPalette, 'twilight')

    // 2. Verify Synapse title sanitization (#29) strips <readingspace-card ...> tags
    const store = cfgMgr.getStore()
    await store.initialize()
    const sanitizedPrompt = await store.upsertSynapsePrompt({
      title: '<readingspace-card id="hl_123" source="深度工作">注意力是认知时代的复利本金</readingspace-card>',
      content: '“注意力是认知时代的复利本金”',
    })
    assert.equal(sanitizedPrompt.title.includes('<readingspace-card'), false)
    assert.ok(sanitizedPrompt.title.includes('注意力是认知时代的复利本金'))

    // 3. Verify MindMap batch delete (#32) & strict external Obsidian `.obsidian` safety guard
    const bridgeCtrl = new StandaloneBridgeController(cfgMgr)
    const mm1 = await store.saveMindMap({
      title: '测试批量导图 A',
      root: { id: 'root_a', text: '中心 A', children: [] },
    })
    const mm2 = await store.saveMindMap({
      title: '测试批量导图 B',
      root: { id: 'root_b', text: '中心 B', children: [] },
    })
    const batchDelRes = await handleInternalPanelApi(cfgMgr, bridgeCtrl, 'mindmaps.batchDelete', {
      ids: [mm1.id, mm2.id],
    }) as { removedCount: number; mindMaps: Array<{ id: string }> }
    assert.equal(batchDelRes.removedCount, 2)
    assert.equal(batchDelRes.mindMaps.some((m) => m.id === mm1.id || m.id === mm2.id), false)

    const extCfgMgr = new ReadingSpaceConfigManager({
      standaloneLibraryPath: standaloneDir,
      integrations: {
        obsidianEnabled: true,
        obsidianMode: 'mount',
        obsidianVaultPath: externalObsDir,
        webMnBridgeEnabled: false,
        bridgePort: 27124,
        bridgeToken: 'rs-test-token',
      },
    })
    const extBridgeCtrl = new StandaloneBridgeController(extCfgMgr)
    await assert.rejects(
      () =>
        handleInternalPanelApi(extCfgMgr, extBridgeCtrl, 'mindmaps.batchDelete', {
          ids: ['any-id'],
        }),
      /外部 Obsidian 库/,
    )

    // 4. Verify UiStore deep-link navigation helpers (#33) & skin auto-theme matching (#34)
    const uiStore = new ReadingSpaceUiStore()
    const matchedNebulaTheme = uiStore.setUiSkin('nebula', true)
    assert.equal(matchedNebulaTheme, 'emerald-mint')
    assert.equal(uiStore.getSnapshot().uiSkin, 'nebula')
    assert.equal(uiStore.getSnapshot().theme, 'emerald-mint')

    uiStore.navigateToSettings('tts', { focusSection: 'tts-https' })
    assert.equal(uiStore.getSnapshot().activeSpace, 'settings')
    assert.equal(uiStore.getSnapshot().settingsTarget?.tab, 'tts')
    assert.equal(uiStore.getSnapshot().settingsTarget?.focusSection, 'tts-https')

    uiStore.navigateToHighlights({ subView: 'vocab' })
    assert.equal(uiStore.getSnapshot().activeSpace, 'highlights')
    assert.equal(uiStore.getSnapshot().highlightsTarget?.subView, 'vocab')

    uiStore.navigateToQuickNote('qn_demo_1', 'todo')
    assert.equal(uiStore.getSnapshot().activeSpace, 'synapse')
    assert.equal(uiStore.getSnapshot().synapseTarget?.focusNoteId, 'qn_demo_1')
    assert.equal(uiStore.getSnapshot().synapseTarget?.kind, 'todo')
  } finally {
    await rm(standaloneDir, { recursive: true, force: true })
    await rm(externalObsDir, { recursive: true, force: true })
  }
})

test('SynapseSpaceView & TodoReminderFields layout overflow guards and Synapse board max-height scroll', async () => {
  const [themeSrc, synapseSrc, turnActionsSrc] = await Promise.all([
    readFile(new URL('../client/theme.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../client/spaces/HighlightAndSynapseViews.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../client/chat-integration/ReadingSpaceTurnActions.tsx', import.meta.url), 'utf8'),
  ])

  // Global .rs-input & select overflow guard prevents long book titles from blowing out grid columns
  assert.match(themeSrc, /\.rs-input\s*\{[\s\S]*?min-width:\s*0;[\s\S]*?max-width:\s*100%;/)
  assert.match(themeSrc, /select\.rs-input\s*\{[\s\S]*?text-overflow:\s*ellipsis;/)

  // TodoReminderFields & SynapseSpaceView left column use bounded minmax(0, 1fr) grid tracks and 100%-width selects
  assert.match(synapseSrc, /aria-label=\{t\('highlights\.todo\.reminderGroupAria'\)\}[\s\S]*?gridTemplateColumns:\s*'minmax\(0, 1fr\)'/)
  assert.match(synapseSrc, /aria-label=\{t\('highlights\.synapse\.linkedArchiveAria'\)\}[\s\S]*?width:\s*'100%',\s*minWidth:\s*0,\s*maxWidth:\s*'100%'/)
  assert.equal(zhCN.highlights.todo.reminderGroupAria, '待办提醒设置')
  assert.equal(zhCN.highlights.synapse.linkedArchiveAria, '关联阅读文献')
  assert.match(synapseSrc, /gridTemplateColumns:\s*'repeat\(auto-fit, minmax\(min\(310px, 100%\), 1fr\)\)'/)

  // Synapse board card & list enforce responsive maxHeight + internal vertical scroll
  assert.match(synapseSrc, /data-rs-synapse-board-card="true"[\s\S]*?maxHeight:\s*'clamp\(420px, calc\(100vh - 140px\), 740px\)'/)
  assert.match(synapseSrc, /data-rs-synapse-list="true"[\s\S]*?overflowY:\s*'auto'[\s\S]*?maxHeight:\s*maxListHeight \?\? 'clamp\(220px, calc\(100vh - 360px\), 480px\)'/)

  // Chat turn action forms also constrain grid tracks so long archive/file titles never overflow
  assert.match(turnActionsSrc, /const FIELD_STYLE = \{ display: 'grid', gridTemplateColumns: 'minmax\(0, 1fr\)', gap: 4, minWidth: 0 \} as const/)
})

test('Visual Reply & Visual Charts: sanitizer, independent tool gating, standalone library CRUD, .obsidian guard, and 4-surface auto-open routing', async (t) => {
  const standaloneDir = await mkdtemp(join(tmpdir(), 'rs-visual-charts-'))
  const externalObsDir = await mkdtemp(join(tmpdir(), 'rs-visual-obs-guard-'))
  await mkdir(join(externalObsDir, '.obsidian'), { recursive: true })
  const originalHome = process.env.DSH_HOME
  process.env.DSH_HOME = standaloneDir
  t.after(async () => {
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    await rm(standaloneDir, { recursive: true, force: true })
    await rm(externalObsDir, { recursive: true, force: true })
  })

  // 1. Whitelist sanitizer strips XSS vectors while keeping SVG, CSS variables, and radio-tab inputs
  const dirtyMarkup = [
    '<script>alert(1)</script>',
    '<style>@import url("https://evil.example/a.css"); .box { background: var(--color-background-primary); width: expression(alert(1)); }</style>',
    '<div onclick="steal()" style="color:var(--color-text-primary);background:url(https://evil.example/p.png)">',
    '<input type="radio" name="tab" id="t1" checked><label for="t1">Tab 1</label>',
    '<input type="password" name="secret">',
    '<a href="javascript:alert(2)">Bad</a>',
    '<a href="https://example.com/docs">Docs</a>',
    '<svg viewBox="0 0 680 220" onload="hack()"><rect x="20" y="20" width="640" height="80" fill="var(--color-background-secondary)"/><image xlink:href="https://evil.example/t.svg"/></svg>',
    '<iframe src="https://evil.example"></iframe>',
    '</div>',
  ].join('\n')
  const sanitized = sanitizeVisualWidgetHtml(dirtyMarkup)
  assert.equal(/<script|<iframe|onclick|onload|javascript:|@import|expression\(|evil\.example|type="password"/i.test(sanitized), false)
  assert.match(sanitized, /<svg viewBox="0 0 680 220"/)
  assert.match(sanitized, /<input type="radio" name="tab" id="t1" checked>/)
  assert.match(sanitized, /href="https:\/\/example\.com\/docs" target="_blank" rel="noopener noreferrer"/)
  const exportedWidget = extractStandaloneSvgFromWidget(sanitized, '架构总览')
  assert.match(exportedWidget, /<iframe [^>]* sandbox srcdoc=/)

  // 2. Prompt & tool gating: `rs_show_widget` follows `visualReplyMode` independently of library `toolsEnabled`
  assert.equal(buildVisualReplySystemPrompt('off'), '')
  assert.match(buildVisualReplySystemPrompt('on_demand'), /Smart On-Demand/)
  assert.match(buildVisualReplySystemPrompt('always'), /Mandatory Every Turn/)

  const cfg = new ReadingSpaceConfigManager({ standaloneLibraryPath: join(standaloneDir, 'readingspace') })
  const bridge = new StandaloneBridgeController(cfg)
  await cfg.load()
  assert.equal(isReadingSpaceToolEnabled('rs_show_widget', cfg.getChatIntegration()), true)

  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    chatIntegration: {
      toolsEnabled: false,
      visualReplyMode: 'always',
      visualReplyPlacement: 'sidebar_tab',
      visualAutoOpenSidebar: false,
      visualAutoOpenQuickHub: true,
      visualShowHistory: false,
    },
  })
  assert.equal(isReadingSpaceToolEnabled('rs_overview', cfg.getChatIntegration()), false)
  assert.equal(isReadingSpaceToolEnabled('rs_show_widget', cfg.getChatIntegration()), true)
  assert.equal(cfg.getChatIntegration().visualReplyPlacement, 'sidebar_tab')
  assert.equal(cfg.getChatIntegration().visualShowHistory, false)

  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    chatIntegration: { visualReplyMode: 'off' },
  })
  assert.equal(isReadingSpaceToolEnabled('rs_show_widget', cfg.getChatIntegration()), false)

  // 3. Visual Chart library CRUD, globalSearch, backup/restore, and external .obsidian safety guard
  const obsStore = new ReadingSpaceVaultStore(externalObsDir)
  await assert.rejects(
    obsStore.saveVisualChart({ title: 'Forbidden', widgetCode: '<svg viewBox="0 0 680 120"></svg>' }),
    /外部 Obsidian/,
  )
  await assert.rejects(obsStore.deleteVisualChart('vchart-any'), /外部 Obsidian/)

  // Even when Obsidian mount mode is active, `visualCharts.*` RPC safely writes only to standalone DSH library
  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    integrations: { obsidianEnabled: true, obsidianMode: 'mount', obsidianVaultPath: externalObsDir },
  })
  const savedRes = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.save', {
    id: 'vchart-demo-1',
    title: '三层插件架构对比',
    summary: 'Core / Host / Client 职责边界',
    kind: 'comparison',
    widgetCode: '<svg viewBox="0 0 680 200"><text x="340" y="100">Architecture</text></svg>',
    tags: ['#架构', 'DSH'],
    sessionId: 'sess-101',
    turn: 3,
  })) as { chart: { id: string; tags: string[] }; visualCharts: unknown[]; overview: { totalVisualCharts?: number } }
  assert.equal(savedRes.chart.id, 'vchart-demo-1')
  assert.deepEqual(savedRes.chart.tags, ['架构', 'DSH'])
  assert.equal(savedRes.overview.totalVisualCharts, 1)
  assert.equal(existsSync(join(externalObsDir, '.reading-space', 'visual-charts')), false)

  const searchHit = (await handleInternalPanelApi(cfg, bridge, 'search.global', { query: '三层插件' })) as {
    visualCharts?: Array<{ id: string }>
  }
  assert.equal(searchHit.visualCharts?.length, 1)
  assert.equal(searchHit.visualCharts?.[0]?.id, 'vchart-demo-1')

  const delRes = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.delete', { chartId: 'vchart-demo-1' })) as {
    deleted: boolean
    visualCharts: unknown[]
  }
  assert.equal(delRes.deleted, true)
  assert.equal(delRes.visualCharts.length, 0)

  // 4. UiStore live vs historical auto-open anti-disturbance rules
  const uiStore = new ReadingSpaceUiStore()
  let sidebarOpenedWith: string | undefined
  uiStore.registerOpenVisualChartsSidebarHandler((opts) => {
    sidebarOpenedWith = opts?.focusChartId ?? 'opened'
  })
  uiStore.setActiveChatSessionId('sess-live')
  uiStore.setChatIntegration(
    normalizeChatIntegration({
      visualReplyMode: 'on_demand',
      visualReplyPlacement: 'sidebar_tab',
      visualAutoOpenSidebar: true,
      visualAutoOpenQuickHub: true,
    }),
  )

  // Historical chart (created 10 minutes ago) must NOT auto-open sidebar when hydrating old session
  uiStore.syncTurnVisualWidgets('sess-live', 1, [
    {
      id: 'vw-old',
      title: '历史图表',
      kind: 'diagram',
      widgetCode: '<svg viewBox="0 0 680 180"></svg>',
      seq: 2,
      createdAt: Date.now() - 600_000,
    },
  ])
  assert.equal(sidebarOpenedWith, undefined)
  assert.equal(uiStore.getSnapshot().sessionVisualWidgets['sess-live']?.length, 1)

  // Freshly generated live chart auto-opens `可视化图表` sidebar tab and focuses it
  uiStore.syncTurnVisualWidgets('sess-live', 2, [
    {
      id: 'vw-fresh-1',
      title: '实时新图表',
      kind: 'process',
      widgetCode: '<svg viewBox="0 0 680 180"></svg>',
      seq: 5,
      createdAt: Date.now(),
    },
  ])
  assert.equal(sidebarOpenedWith, 'vw-fresh-1')

  // Switching placement to `quick_hub` auto-opens RS Quick Hub on the `charts` tab for the next live chart
  uiStore.setChatIntegration(
    normalizeChatIntegration({
      visualReplyMode: 'always',
      visualReplyPlacement: 'quick_hub',
      visualAutoOpenQuickHub: true,
    }),
  )
  uiStore.setQuickHubOpen(false)
  uiStore.syncTurnVisualWidgets('sess-live', 3, [
    {
      id: 'vw-fresh-2',
      title: '快捷台图表',
      kind: 'summary',
      widgetCode: '<svg viewBox="0 0 680 180"></svg>',
      seq: 9,
      createdAt: Date.now(),
    },
  ])
  assert.equal(uiStore.getSnapshot().quickHubOpen, true)
  assert.equal(uiStore.getSnapshot().quickHubTab, 'charts')
  assert.equal(uiStore.getSnapshot().quickHubFocusChartId, 'vw-fresh-2')

  uiStore.navigateToVisualCharts({ subTab: 'saved', focusChartId: 'vchart-demo-1', tagFilter: '架构' })
  assert.equal(uiStore.getSnapshot().activeSpace, 'charts')
  assert.equal(uiStore.getSnapshot().chartsTarget?.subTab, 'saved')
  assert.equal(uiStore.getSnapshot().chartsTarget?.focusChartId, 'vchart-demo-1')

  const [settingsSrc, chartsSrc] = await Promise.all([
    readFile(new URL('../client/spaces/ChatShortcutSettings.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../client/spaces/VisualChartsView.tsx', import.meta.url), 'utf8'),
  ])
  assert.ok(settingsSrc.includes('settings.chat.visualModeOffTokenNotice'))
  assert.match(zhCN.settings.chat.visualModeOffTokenNotice, /额外 Token 消耗为 0/)
  assert.match(zhCN.settings.chat.visualModeOnDemandTokenNotice, /600～2,500 输出 Tokens/)
  assert.ok(chartsSrc.includes('mind.charts.space.modeTooltipAlways'))
  assert.match(zhCN.mind.charts.space.modeTooltipAlways, /600～2,500 输出 Tokens/)
})

test('WeRead Pencil/Doodle notes sync page PNG snapshots, preserve empty-abstract cross-page doodles, cache idempotently, and bundle into .zip backups', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rs-weread-doodle-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const service = new WeReadSyncService()
  const store = new ReadingSpaceVaultStore(dir)
  await service.saveManualCookie(dir, 'wr_vid=demo; wr_skey=synthetic')

  const time = 1796028176
  const bookId = '3300200209'
  const watermark = JSON.stringify([time * 1000, 4, 100, true])

  // Simulate a legacy synced archive before doodle support (`doodleChecked` is undefined)
  const { archive: legacyArc } = await store.importWeReadOnlineBook({
    bookId,
    title: '系统思维示范书',
    author: '演示作者',
    chapterCount: 2,
    bookmarkCount: 1,
    reviewCount: 1,
    entries: [{ bookmarkId: 'bm-1', quote: '以证据迭代判断', chapter: '第 8 章' }],
    metadata: { bookId, kind: 'book', progress: 100, readingSeconds: 1800, watermark },
  })
  // Strip `doodleChecked` to mimic pre-upgrade persisted archive metadata
  await store.refreshWeReadArchiveProgress(legacyArc.id, bookId, { doodleChecked: undefined })

  // Valid >=64-byte PNG fixture
  const validPng = Buffer.concat([
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfi8AAAAASUVORK5CYII=', 'base64'),
    Buffer.alloc(32, 0),
  ])
  let pngFetchCount = 0

  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    if (url.pathname === '/user/notebooks') {
      return Response.json({
        books: [
          {
            book: { bookId, title: '系统思维示范书', author: '演示作者' },
            bookmarkCount: 1,
            reviewCount: 3,
            noteCount: 4,
            readingProgress: { progress: 100, readingTime: 1800 },
            finishReading: 1,
            sort: time,
          },
        ],
      })
    }
    if (url.pathname === '/web/book/readInfo') {
      return Response.json({ bookInfo: { bookId, title: '系统思维示范书', author: '演示作者' } })
    }
    if (url.pathname === '/web/book/getProgress') {
      return Response.json({ book: { progress: 100, readingTime: 1800, updateTime: time } })
    }
    if (url.pathname === '/book/bookmarklist') {
      return Response.json({
        chapters: [
          { chapterUid: 11, title: '第 7 章 五个习惯' },
          { chapterUid: 14, title: '附录：延伸资源' },
        ],
        updated: [{ bookmarkId: 'bm-1', markText: '以证据迭代判断', chapterUid: 11, style: 1, colorStyle: 2 }],
      })
    }
    if (url.pathname === '/review/list') {
      return Response.json({
        totalCount: 4,
        hasMore: 0,
        reviews: [
          {
            reviewId: 'rv-thought',
            review: {
              reviewId: 'rv-thought',
              abstract: '以证据迭代判断',
              content: '面对新事实随时修正结论',
              chapterUid: 11,
              type: 1,
              createTime: time,
            },
          },
          {
            reviewId: 'rv-doodle-a',
            review: {
              reviewId: 'rv-doodle-a',
              abstract: '附录整页正文内容：多元思维模型与概率思考',
              content: '',
              chapterUid: 14,
              type: 1,
              createTime: time,
              pencilNote: {
                imageUrl: 'http://review.weread.qq.com/76/doodle_a.png',
                imageWidth: 1366,
                imageHeight: 1024,
                doddleDrawingUrl: 'https://review.weread.qq.com/76/doodle_a.bin',
              },
            },
          },
          {
            reviewId: 'rv-doodle-b',
            review: {
              reviewId: 'rv-doodle-b',
              abstract: '附录整页正文内容：多元思维模型与概率思考',
              content: '',
              chapterUid: 14,
              type: 1,
              createTime: time,
              pencilNote: {
                imageUrl: 'https://review.weread.qq.com/76/doodle_b.png',
                imageWidth: 1366,
                imageHeight: 1024,
              },
            },
          },
          {
            reviewId: 'rv-doodle-cross',
            review: {
              reviewId: 'rv-doodle-cross',
              abstract: '',
              contextAbstract: '人都陷入僵化。\n[插图]\n\uFFFC\n',
              content: '',
              chapterUid: 11,
              type: 1,
              createTime: time,
              pencilNote: {
                imageUrl: 'https://review.weread.qq.com/76/doodle_cross.png',
                imageWidth: 1366,
                imageHeight: 1024,
                abstract: '\uFFFC',
              },
            },
          },
        ],
      })
    }
    if (url.hostname === 'review.weread.qq.com') {
      assert.equal(url.protocol, 'https:')
      assert.equal(new Headers(init?.headers).has('cookie'), false)
      pngFetchCount++
      return new Response(validPng, { headers: { 'content-type': 'image/png' } })
    }
    assert.fail(`Unexpected URL in doodle test: ${url.href}`)
  })

  // 1. Pre-upgrade archive with reviewCount > 0 is marked `updated` for doodle backfill
  const [listed] = await service.fetchNotebooks(store)
  assert.equal(listed.syncStatus, 'updated')

  const batch = await service.syncSelectedBooks(store, [listed])
  assert.equal(batch.totalBooks, 1)
  assert.equal(pngFetchCount, 3)

  const syncedArchive = batch.results[0].archive
  assert.equal(syncedArchive.wereadMeta?.doodleCount, 3)
  assert.equal(syncedArchive.wereadMeta?.doodleChecked, true)
  assert.match(syncedArchive.summary ?? '', /3 幅涂鸦/)

  // 2. Subsequent notebook check marks the book `current` (no redundant re-sync)
  const [listedAfter] = await service.fetchNotebooks(store)
  assert.equal(listedAfter.syncStatus, 'current')

  // 3. Verify all 4 entries (1 bookmark+thought + 2 same-page doodles + 1 empty-abstract cross-page doodle) persisted
  const cards = await store.getAllHighlights({ archiveId: syncedArchive.id })
  assert.equal(cards.length, 4)
  const doodleCards = cards.filter((c) => Boolean(c.meta?.imageAssetPath))
  assert.equal(doodleCards.length, 3)
  for (const dc of doodleCards) {
    assert.ok(dc.tags?.includes('涂鸦笔记'))
    assert.equal(dc.meta?.imageWidth, 1366)
    assert.equal(dc.meta?.imageHeight, 1024)
    assert.equal(dc.content.includes('\uFFFC'), false)
  }
  const crossCard = cards.find((c) => c.id.endsWith('rv-doodle-cross'))
  assert.ok(crossCard)
  assert.match(crossCard.content, /人都陷入僵化/)

  // 4. Verify generated Markdown embeds POSIX relative image links resolvable via `resolveRelativeAssetPath`
  const doc = await store.readDocument(syncedArchive.id)
  const mdImageMatches = [...doc.content.matchAll(/!\[涂鸦笔记\]\(([^)]+)\)/g)]
  assert.equal(mdImageMatches.length, 3)
  for (const m of mdImageMatches) {
    assert.equal(m[1].includes('\\'), false)
    const resolvedAbs = await store.resolveRelativeAssetPath(doc.notePath, m[1])
    assert.deepEqual(await readFile(resolvedAbs), validPng)
  }

  // 5. Re-importing the same preview hits cached local PNGs with zero network downloads
  const previewAgain = await service.fetchBookPreview(dir, bookId, listedAfter)
  pngFetchCount = 0
  await store.importWeReadOnlineBook(previewAgain)
  assert.equal(pngFetchCount, 0)

  // 6. Full `.zip` backup bundles all synced doodle PNG files
  const { zipBytes } = await store.exportFullLibraryArchiveZip()
  const unzipped = unzipSync(zipBytes)
  for (const dc of doodleCards) {
    const zipKey = `files/${dc.meta?.imageAssetPath}`
    assert.ok(unzipped[zipKey], `Expected ${zipKey} inside full library .zip backup`)
  }
})

test('WeRead Batch 1 (Modules A/B/E/G): managed .md region, local tombstones, dual-track thought original comparison, remote-delete 3-tier policy + 0-note book detection, single-flight renewal + wr_rt rotation, backup auth preservation, and bypassable rate guard', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rs-weread-batch1-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  t.after(async () => {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(dir, { recursive: true, force: true })
  })
  const cfg = new ReadingSpaceConfigManager({ standaloneLibraryPath: dir })
  const bridge = new StandaloneBridgeController(cfg)
  const store = cfg.getStore()
  const service = new WeReadSyncService()
  await service.saveManualCookie(dir, 'wr_vid=88001; wr_skey=stale_skey; wr_rt=old_refresh_token')

  // ── 1. Module G1: Single-flight renewal mutex + `wr_rt` rotation under concurrent `-2012` ──
  let renewalCallCount = 0
  let activeSkey = 'stale_skey'
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    const cookieHdr = new Headers(init?.headers).get('cookie') || ''
    if (url.pathname === '/' && url.hostname === 'weread.qq.com') {
      return new Response('<html></html>', { headers: { 'set-cookie': 'wr_fp=fp_demo; Path=/' } })
    }
    if (url.pathname === '/web/login/renewal') {
      renewalCallCount++
      await new Promise((r) => setTimeout(r, 40))
      activeSkey = 'fresh_skey_v2'
      return Response.json({
        succ: 1,
        vid: 88001,
        accessToken: 'fresh_skey_v2',
        refreshToken: 'rotated_rt_v2',
      })
    }
    if (url.pathname === '/user/notebooks') {
      if (!cookieHdr.includes(`wr_skey=${activeSkey}`) || cookieHdr.includes('wr_skey=stale_skey')) {
        return Response.json({ errcode: -2012 }, { status: 401 })
      }
      return Response.json({ books: [] })
    }
    return Response.json({})
  })

  const [nbA, nbB] = await Promise.all([
    service.fetchNotebooks(store, { forceRefresh: true }),
    service.fetchNotebooks(store, { forceRefresh: true }),
  ])
  assert.equal(nbA.length, 0)
  assert.equal(nbB.length, 0)
  assert.equal(renewalCallCount, 1, 'Concurrent -2012 requests must share a single renewal flight')
  const authDisk = JSON.parse(await readFile(join(dir, '.reading-space/metadata/weread-auth.json'), 'utf8')) as {
    cookies: Record<string, string>
  }
  assert.equal(authDisk.cookies.wr_skey, 'fresh_skey_v2')
  assert.equal(authDisk.cookies.wr_rt, 'rotated_rt_v2')

  // ── 2. Module A + B: Managed `.md` region, local deletion tombstones & restore, and dual-track thought original comparison ──
  const bookId = '99001'
  const impInit = await store.importWeReadOnlineBook({
    bookId,
    title: '双轨保护测试书',
    author: '测试作者',
    chapterCount: 1,
    bookmarkCount: 3,
    reviewCount: 1,
    metadata: { bookId, kind: 'book', readingStatus: 'reading', progress: 45 },
    entries: [
      { bookmarkId: 'bm-keep', reviewId: 'rv-1', quote: '第一条核心原句', thought: '微信读书原始想法版本一', chapter: '第一章' },
      { bookmarkId: 'bm-tomb', quote: '第二条准备本地删除的废划线', chapter: '第一章' },
      { bookmarkId: 'bm-rem-del', quote: '第三条稍后远端删除但含本地手写批注的划线', chapter: '第一章' },
    ],
  })

  // Append handwritten personal notes outside `<!-- reading-space-weread-sync:start/end -->`
  const absNote = join(dir, impInit.archive.notePath)
  const rawMdBefore = await readFile(absNote, 'utf8')
  assert.match(rawMdBefore, /<!-- reading-space-weread-sync:start -->/)
  await writeFile(
    absNote,
    `${rawMdBefore}\n## 我的本地手写读后感\n\n这段个人总结绝不能被微信读书同步冲掉。\n`,
    'utf8',
  )

  // Locally edit the synced WeRead thought -> sets `localEdited: true` & preserves `wereadOriginalContent`
  const keepCard0 = (await store.getAllHighlights({ archiveId: impInit.archive.id })).find((c) => c.id === 'wr:99001:bm-keep')!
  const wrCommentId = keepCard0.comments![0].id
  const afterEditThought = await store.updateHighlightComment(keepCard0.id, wrCommentId, '我在本地精炼后的深度思考 #精读')
  assert.equal(afterEditThought?.comments?.[0].localEdited, true)
  assert.equal(afterEditThought?.comments?.[0].wereadOriginalContent, '微信读书原始想法版本一')
  assert.ok(afterEditThought?.tags?.includes('精读'))

  // Add a local manual comment onto `bm-rem-del` so it qualifies as locally enriched
  await store.addHighlightComment('wr:99001:bm-rem-del', '本地手写补充批注')

  // Locally delete `bm-tomb` -> recorded in `dismissedHighlightIds` tombstone
  await store.deleteHighlight('wr:99001:bm-tomb')
  const arcAfterDel = (await store.listArchives()).find((a) => a.id === impInit.archive.id)!
  assert.ok(arcAfterDel.wereadMeta?.dismissedHighlightIds?.includes('wr:99001:bm-tomb'))

  // Locally override readingStatus to `finished` -> protected against remote `reading`
  await store.updateArchiveProgress(impInit.archive.id, { readingStatus: 'finished' })
  assert.equal((await store.listArchives()).find((a) => a.id === impInit.archive.id)?.localStatusOverride, true)

  // Re-sync (even with `replaceSource = true` and updated remote thought text, while `bm-tomb` is still on remote):
  await store.importWeReadOnlineBook(
    {
      bookId,
      title: '双轨保护测试书',
      author: '测试作者',
      chapterCount: 1,
      bookmarkCount: 3,
      reviewCount: 1,
      metadata: { bookId, kind: 'book', readingStatus: 'reading', progress: 50 },
      entries: [
        { bookmarkId: 'bm-keep', reviewId: 'rv-1', quote: '第一条核心原句', thought: '微信读书远端后来微调的想法版本二', chapter: '第一章' },
        { bookmarkId: 'bm-tomb', quote: '第二条准备本地删除的废划线', chapter: '第一章' },
        { bookmarkId: 'bm-rem-del', quote: '第三条稍后远端删除但含本地手写批注的划线', chapter: '第一章' },
      ],
    },
    [],
    true,
  )

  // Verify: handwritten `.md` footer intact, `bm-tomb` NOT resurrected, local thought preserved + remote v2 stored for comparison, local `finished` status preserved!
  const mdAfterSync = await readFile(absNote, 'utf8')
  assert.match(mdAfterSync, /这段个人总结绝不能被微信读书同步冲掉/)
  assert.doesNotMatch(mdAfterSync, /第二条准备本地删除的废划线/)

  const cardsAfterSync = await store.getAllHighlights({ archiveId: impInit.archive.id })
  assert.equal(cardsAfterSync.some((c) => c.id === 'wr:99001:bm-tomb'), false, 'Tombstoned card must not bounce back')
  const keepCardAfter = cardsAfterSync.find((c) => c.id === 'wr:99001:bm-keep')!
  assert.equal(keepCardAfter.comments?.[0].content, '我在本地精炼后的深度思考 #精读')
  assert.equal(keepCardAfter.comments?.[0].wereadOriginalContent, '微信读书远端后来微调的想法版本二')

  const arcProtected = (await store.listArchives()).find((a) => a.id === impInit.archive.id)!
  assert.equal(arcProtected.readingStatus, 'finished')
  assert.equal(arcProtected.wereadMeta?.readingStatus, 'reading')

  // Restore remote reading status & restore original WeRead thought via RPC
  await handleInternalPanelApi(cfg, bridge, 'archives.progress', {
    archiveId: impInit.archive.id,
    restoreRemoteStatus: true,
  })
  assert.equal((await store.listArchives()).find((a) => a.id === impInit.archive.id)?.readingStatus, 'reading')

  const restoredThoughtRes = (await handleInternalPanelApi(cfg, bridge, 'highlights.restoreOriginalComment', {
    highlightId: keepCardAfter.id,
    commentId: wrCommentId,
  })) as { highlight: { comments?: Array<{ content: string; localEdited?: boolean }> } }
  assert.equal(restoredThoughtRes.highlight.comments?.[0].content, '微信读书远端后来微调的想法版本二')
  assert.equal(restoredThoughtRes.highlight.comments?.[0].localEdited, undefined)

  // Restore locally dismissed card when `restoreDismissed: true` is checked
  await store.importWeReadOnlineBook(
    {
      bookId,
      title: '双轨保护测试书',
      author: '测试作者',
      chapterCount: 1,
      bookmarkCount: 3,
      reviewCount: 1,
      entries: [
        { bookmarkId: 'bm-keep', reviewId: 'rv-1', quote: '第一条核心原句', thought: '微信读书远端后来微调的想法版本二', chapter: '第一章' },
        { bookmarkId: 'bm-tomb', quote: '第二条准备本地删除的废划线', chapter: '第一章' },
        { bookmarkId: 'bm-rem-del', quote: '第三条稍后远端删除但含本地手写批注的划线', chapter: '第一章' },
      ],
    },
    [],
    true,
    { restoreDismissed: true },
  )
  assert.equal((await store.getAllHighlights({ archiveId: impInit.archive.id })).length, 3)

  // ── 3. Module E: Remote deletion (`ask` -> resolve `delete` protects local work with `#远端已删`, re-highlight clears tag, 0-note book detected) ──
  const askRes = await store.importWeReadOnlineBook(
    {
      bookId,
      title: '双轨保护测试书',
      author: '测试作者',
      chapterCount: 1,
      bookmarkCount: 1,
      reviewCount: 1,
      entries: [
        { bookmarkId: 'bm-keep', reviewId: 'rv-1', quote: '第一条核心原句', thought: '微信读书远端后来微调的想法版本二', chapter: '第一章' },
      ],
    },
    [],
    false,
    { remoteDeletePolicy: 'ask' },
  )
  assert.equal(askRes.remoteDeletedIds?.length, 2)
  assert.deepEqual(askRes.protectedRemoteDeletedIds, ['wr:99001:bm-rem-del'])

  // User chooses `delete`: unmodified `bm-tomb` is deleted, while locally commented `bm-rem-del` is kept & tagged `#远端已删`!
  const resolvedDel = await store.resolveWeReadRemoteDeletes(askRes.remoteDeletedIds!, 'delete')
  assert.equal(resolvedDel.removedCount, 1)
  assert.equal(resolvedDel.taggedCount, 1)
  const protectedAfterDel = (await store.getAllHighlights({ archiveId: impInit.archive.id })).find(
    (c) => c.id === 'wr:99001:bm-rem-del',
  )!
  assert.ok(protectedAfterDel.tags?.includes('远端已删'))
  assert.ok(typeof protectedAfterDel.meta?.wereadRemoteDeletedAt === 'number')

  // Re-highlighting `bm-rem-del` on WeRead automatically clears `#远端已删`!
  await store.importWeReadOnlineBook({
    bookId,
    title: '双轨保护测试书',
    author: '测试作者',
    chapterCount: 1,
    bookmarkCount: 2,
    reviewCount: 1,
    entries: [
      { bookmarkId: 'bm-keep', reviewId: 'rv-1', quote: '第一条核心原句', thought: '微信读书远端后来微调的想法版本二', chapter: '第一章' },
      { bookmarkId: 'bm-rem-del', quote: '第三条稍后远端删除但含本地手写批注的划线', chapter: '第一章' },
    ],
  })
  const rehighlighted = (await store.getAllHighlights({ archiveId: impInit.archive.id })).find(
    (c) => c.id === 'wr:99001:bm-rem-del',
  )!
  assert.equal(rehighlighted.tags?.includes('远端已删'), false)
  assert.equal(rehighlighted.meta?.wereadRemoteDeletedAt, undefined)

  // ── 4. Module G3 & G1.4 & G2: Bypassable rate guard, full backup `replace` preserving `weread-auth.json`, and `logout` keeping local books ──
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    if (url.pathname === '/user/notebooks') return Response.json({ books: [] })
    if (url.pathname === '/web/book/readInfo') return Response.json({ bookInfo: { bookId, title: '双轨保护测试书' } })
    if (url.pathname === '/web/book/getProgress') return Response.json({ book: { progress: 60, readingTime: 900 } })
    if (url.pathname === '/book/bookmarklist') return Response.json({ updated: [] })
    if (url.pathname === '/review/list') return Response.json({ totalCount: 0, reviews: [] })
    return Response.json({})
  })

  // First manual UI sync records timestamp AND detects 0-note book missing from `/user/notebooks` -> populates `pendingRemoteDeletes`!
  const firstUiSync = (await handleInternalPanelApi(cfg, bridge, 'weread.startSync', {
    mode: 'incremental',
    checkRateGuard: true,
  })) as { job?: { id: string } }
  assert.ok(firstUiSync.job?.id)
  await waitForWeReadJob(
    async () => (await service.getSyncJob(dir)).job,
    (job) => job.id === firstUiSync.job!.id && job.state !== 'running',
  )
  const syncAfterZero = await service.getSyncStatus(dir)
  assert.equal(syncAfterZero.pendingRemoteDeletes?.length, 1)
  assert.equal(syncAfterZero.pendingRemoteDeletes?.[0].highlightIds.length, 2)

  // Resolve pending remote deletes via RPC with `'tag'`
  const rpcTagRes = (await handleInternalPanelApi(cfg, bridge, 'weread.resolveRemoteDeletes', {
    action: 'tag',
  })) as { taggedCount: number; sync: { pendingRemoteDeletes?: unknown[] } }
  assert.equal(rpcTagRes.taggedCount, 2)
  assert.equal(rpcTagRes.sync.pendingRemoteDeletes, undefined)

  // Immediate second manual UI sync (< 45s) triggers soft rate-guard warning without locking out user
  const rapidSecond = (await handleInternalPanelApi(cfg, bridge, 'weread.startSync', {
    mode: 'incremental',
    checkRateGuard: true,
  })) as { job?: unknown; guardWarning?: { triggered: boolean; reason: string } }
  assert.equal(rapidSecond.job, undefined)
  assert.equal(rapidSecond.guardWarning?.triggered, true)
  assert.match(rapidSecond.guardWarning?.reason ?? '', /距离上次手动同步/)

  // Passing `forceBypassGuard: true` immediately overrides the soft warning and launches sync
  const bypassedSync = (await handleInternalPanelApi(cfg, bridge, 'weread.startSync', {
    mode: 'incremental',
    checkRateGuard: true,
    forceBypassGuard: true,
  })) as { job?: { id: string } }
  assert.ok(bypassedSync.job?.id)
  await waitForWeReadJob(
    async () => (await service.getSyncJob(dir)).job,
    (job) => job.id === bypassedSync.job!.id && job.state !== 'running',
  )

  // Full backup `replace` restore preserves `weread-auth.json` so user stays logged in without re-scanning QR
  const snapshotBundle = await store.exportFullBackupBundle()
  await store.importBackupBundle(snapshotBundle, { mode: 'replace' })
  assert.equal((await service.getSessionStatus(dir)).loggedIn, true)

  // Explicit `weread.logout` deletes `weread-auth.json` cookies while keeping local books & cards intact
  await handleInternalPanelApi(cfg, bridge, 'weread.logout', {})
  assert.equal((await service.getSessionStatus(dir)).loggedIn, false)
  assert.equal(existsSync(join(dir, '.reading-space/metadata/weread-auth.json')), false)
  assert.equal((await store.listArchives()).some((a) => a.id === impInit.archive.id), true)
  assert.equal((await store.getAllHighlights({ archiveId: impInit.archive.id })).length, 2)
})

test('Batch 2: WeRead book-order normalization, legacy self-healing, shelf/card view config & highlight sort modes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rs-batch2-order-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  t.after(async () => {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(dir, { recursive: true, force: true })
  })

  const cfg = new ReadingSpaceConfigManager({ standaloneLibraryPath: dir })
  const bridge = new StandaloneBridgeController(cfg)
  const store = cfg.getStore()
  await store.initialize()
  const service = new WeReadSyncService()
  await service.saveManualCookie(dir, 'wr_vid=778899; wr_skey=batch2token')

  // 1. Verify WeRead reverse-chronological API responses are sorted into natural book chapter + paragraph offset order
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    switch (url.pathname) {
      case '/web/book/readInfo':
        return Response.json({
          bookInfo: {
            bookId: '3300099111',
            title: '系统思维与知识管理示范',
            author: '示范作者',
            categoryTitle: '方法论',
          },
        })
      case '/web/book/getProgress':
        return Response.json({ book: { progress: 86, readingTime: 5400, updateTime: 1796040000 } })
      case '/book/chapterInfos':
        return Response.json({
          data: [
            {
              bookId: '3300099111',
              updated: [
                { chapterUid: 901, chapterIdx: 1, title: '前言 回归问题的基本结构' },
                { chapterUid: 404, chapterIdx: 2, title: '4 系统方法在日常工作中的应用' },
                { chapterUid: 808, chapterIdx: 3, title: '8 方法的边界与复盘' },
                { chapterUid: 999, chapterIdx: 4, title: '附录：推荐阅读与延伸资源' },
              ],
            },
          ],
        })
      case '/book/bookmarklist':
        // Intentionally returned in reverse chronological order (Chapter 8 first, then Chapter 4, then Preface)
        return Response.json({
          chapters: [
            { chapterUid: 808, chapterIdx: 3, title: '8 方法的边界与复盘' },
            { chapterUid: 404, chapterIdx: 2, title: '4 系统方法在日常工作中的应用' },
            { chapterUid: 901, chapterIdx: 1, title: '前言 回归问题的基本结构' },
          ],
          updated: [
            {
              bookmarkId: 'bm-ch8',
              chapterUid: 808,
              range: '520-532',
              markText: '依据新证据及时更新结论',
              colorStyle: 0,
              style: 1,
              createTime: 1796039000,
            },
            {
              bookmarkId: 'bm-ch4-late',
              chapterUid: 404,
              range: '410-468',
              markText: '人脑不擅长存储孤立的信息，它擅长的是建立连接。',
              colorStyle: 2,
              style: 0,
              createTime: 1796035000,
            },
            {
              bookmarkId: 'bm-preface',
              chapterUid: 901,
              range: '45-88',
              markText: '系统思考要求我们拆解隐含前提。',
              colorStyle: 1,
              style: 1,
              createTime: 1796010000,
            },
          ],
        })
      case '/review/list':
        return Response.json({
          reviews: [
            {
              review: {
                reviewId: 'rv-appendix-doodle',
                chapterUid: 999,
                chapterTitle: '附录：推荐阅读与延伸资源',
                range: '80-160',
                abstract: '费曼技巧：学习任何新知识时，尝试用简单的语言向他人解释。',
                content: '',
                contextAbstract: 'https://cdn.weread.example/doodle-appendix.png',
                createTime: 1796039500,
              },
            },
            {
              review: {
                reviewId: 'rv-ch4-early-doodle',
                chapterUid: 404,
                chapterTitle: '4 系统方法在日常工作中的应用',
                range: '120-185',
                abstract: '决策前先列出隐含假设并逐一检验。',
                content: '把假设写出来本身就能消解焦虑',
                contextAbstract: 'https://cdn.weread.example/doodle-ch4.png',
                createTime: 1796038000,
              },
            },
            {
              review: {
                reviewId: 'rv-ch8-thought',
                chapterUid: 808,
                range: '520-532',
                abstract: '依据新证据及时更新结论',
                content: '既要有清晰判断，也随时准备被新证据修正。',
                createTime: 1796039100,
              },
            },
          ],
        })
      default:
        return new Response('fake-png', { status: 200, headers: { 'content-type': 'image/png' } })
    }
  })

  const preview = await service.fetchBookPreview(dir, '3300099111', {
    bookId: '3300099111',
    title: '系统思维与知识管理示范',
    author: '示范作者',
    noteCount: 5,
    reviewCount: 3,
    bookmarkCount: 3,
  })
  assert.deepEqual(
    preview.entries.map((e) => e.quote),
    [
      '系统思考要求我们拆解隐含前提。',
      '决策前先列出隐含假设并逐一检验。',
      '人脑不擅长存储孤立的信息，它擅长的是建立连接。',
      '依据新证据及时更新结论',
      '费曼技巧：学习任何新知识时，尝试用简单的语言向他人解释。',
    ],
    'Preview entries must be ordered by book chapter order + in-chapter range startOffset (interleaving highlights & doodles)',
  )

  const imported = await store.importWeReadOnlineBook(preview)
  assert.equal(imported.archive.wereadMeta?.orderNormalizedVersion, 1)

  const docRead = await store.readDocument(imported.archive.id)
  const posPreface = docRead.content.indexOf('## 前言 回归问题的基本结构')
  const posCh4 = docRead.content.indexOf('## 4 系统方法在日常工作中的应用')
  const posCh8 = docRead.content.indexOf('## 8 方法的边界与复盘')
  const posAppendix = docRead.content.indexOf('## 附录：推荐阅读与延伸资源')
  assert.ok(posPreface > 0 && posPreface < posCh4 && posCh4 < posCh8 && posCh8 < posAppendix)

  // Verify `highlights.list` RPC sort modes (`bookOrder`, `created`, `commentCount`)
  const byBookOrderAsc = (await handleInternalPanelApi(cfg, bridge, 'highlights.list', {
    archiveId: imported.archive.id,
    sortBy: 'bookOrder',
    sortOrder: 'asc',
  })) as { highlights: Array<{ content: string }> }
  assert.deepEqual(
    byBookOrderAsc.highlights.map((h) => h.content),
    [
      '系统思考要求我们拆解隐含前提。',
      '决策前先列出隐含假设并逐一检验。',
      '人脑不擅长存储孤立的信息，它擅长的是建立连接。',
      '依据新证据及时更新结论',
      '费曼技巧：学习任何新知识时，尝试用简单的语言向他人解释。',
    ],
  )

  const byCreatedDesc = (await handleInternalPanelApi(cfg, bridge, 'highlights.list', {
    archiveId: imported.archive.id,
    sortBy: 'created',
    sortOrder: 'desc',
  })) as { highlights: Array<{ content: string }> }
  assert.equal(byCreatedDesc.highlights[0].content, '费曼技巧：学习任何新知识时，尝试用简单的语言向他人解释。')
  assert.equal(
    byCreatedDesc.highlights[byCreatedDesc.highlights.length - 1].content,
    '系统思考要求我们拆解隐含前提。',
  )

  // Add an extra manual comment on one card and verify `commentCount` sort
  const ch8Card = (await store.getAllHighlights({ archiveId: imported.archive.id })).find((h: { content: string }) =>
    h.content.includes('依据新证据及时更新结论'),
  )!
  await store.addHighlightComment(ch8Card.id, '补充第二条本地思考 #系统思维')
  const byCommentDesc = await store.getAllHighlights({
    archiveId: imported.archive.id,
    sortBy: 'commentCount',
    sortOrder: 'desc',
  })
  assert.equal(byCommentDesc[0].id, ch8Card.id)

  // 2. Legacy out-of-order WeRead book self-healing on startup (preserves local comments & handwritten notes)
  const legacyDir = await mkdtemp(join(tmpdir(), 'rs-batch2-legacy-heal-'))
  t.after(() => rm(legacyDir, { recursive: true, force: true }))
  const legacyStore1 = new ReadingSpaceVaultStore(legacyDir)
  await legacyStore1.initialize()

  // Simulate an older WeRead book imported in reverse chapter order without `orderNormalizedVersion`
  const legacySync = await legacyStore1.importWeReadOnlineBook({
    bookId: 'legacy-99',
    title: '旧版乱序测试书',
    author: '测试作者',
    chapterCount: 2,
    bookmarkCount: 2,
    reviewCount: 1,
    entries: [
      {
        chapter: '8 第八章结论',
        chapterIdx: 8,
        wereadRange: '300-350',
        quote: '第八章的末尾金句',
        thought: '原版想法',
        bookmarkId: 'lg-8',
      },
      {
        chapter: '1 第一章起点',
        chapterIdx: 1,
        wereadRange: '20-60',
        quote: '第一章的开篇定义',
        bookmarkId: 'lg-1',
      },
    ],
  })

  // Corrupt the markdown managed block & metadata to mimic pre-fix state (Chapter 8 before Chapter 1, missing orderNormalizedVersion)
  const archiveJsonPath = join(legacyDir, '.reading-space/metadata/archives-index.json')
  const rawIndex = JSON.parse(await readFile(archiveJsonPath, 'utf-8')) as Record<string, Record<string, unknown>>
  const legacyArc = rawIndex[legacySync.archive.id] as {
    notePath: string
    wereadMeta: Record<string, unknown>
  }
  delete legacyArc.wereadMeta.orderNormalizedVersion
  await writeFile(archiveJsonPath, JSON.stringify(rawIndex, null, 2), 'utf-8')

  const absMdPath = join(legacyDir, legacyArc.notePath)
  await writeFile(
    absMdPath,
    [
      '# 旧版乱序测试书',
      '',
      '<!-- reading-space-weread-sync:start -->',
      '> 来源：微信读书在线同步 · 作者：测试作者',
      '',
      '## 8 第八章结论',
      '',
      '> 第八章的末尾金句',
      '',
      '**想法批注**：原版想法',
      '',
      '## 1 第一章起点',
      '',
      '> 第一章的开篇定义',
      '<!-- reading-space-weread-sync:end -->',
      '',
      '## 我的本地手写读后感',
      '',
      '这段手写总结绝不能丢失！',
      '',
    ].join('\n'),
    'utf-8',
  )

  // Also locally edit the comment on Chapter 8 card and corrupt `chapterIndex`
  const [lgCard8] = (await legacyStore1.getAllHighlights({ archiveId: legacySync.archive.id })).filter((c) =>
    c.content.includes('第八章'),
  )
  await legacyStore1.updateHighlightComment(lgCard8.id, lgCard8.comments![0].id, '本地深度修订后的第八章批注')

  const { readdir: listDir } = await import('node:fs/promises')
  const hlShardDir = join(legacyDir, '.reading-space/highlights')
  for (const shardName of await listDir(hlShardDir)) {
    if (!shardName.endsWith('.json')) continue
    const shardPath = join(hlShardDir, shardName)
    const rawHl = JSON.parse(await readFile(shardPath, 'utf-8')) as {
      highlights: Record<string, { content: string; position?: number; meta?: Record<string, unknown> }>
    }
    for (const h of Object.values(rawHl.highlights ?? {})) {
      delete h.position
      if (h.meta) {
        delete h.meta.chapterIndex
        if (h.content.includes('第八章')) h.meta.chapterIdx = 999888 // bogus raw chapterUid
        if (h.content.includes('第一章')) h.meta.chapterIdx = 777666
      }
    }
    await writeFile(shardPath, JSON.stringify(rawHl, null, 2), 'utf-8')
  }

  // Re-open store: `initialize()` must heal the legacy book seamlessly without network access!
  const healedStore = new ReadingSpaceVaultStore(legacyDir)
  await healedStore.initialize()
  const healedDoc = await healedStore.readDocument(legacySync.archive.id)
  assert.equal(healedDoc.archive?.wereadMeta?.orderNormalizedVersion, 1)
  assert.ok(
    healedDoc.content.indexOf('## 1 第一章起点') < healedDoc.content.indexOf('## 8 第八章结论'),
    'Self-healing must reorder managed Markdown sections into natural chapter order',
  )
  assert.match(healedDoc.content, /我的本地手写读后感[\s\S]+这段手写总结绝不能丢失/)

  const healedCards = await healedStore.getAllHighlights({
    archiveId: legacySync.archive.id,
    sortBy: 'bookOrder',
    sortOrder: 'asc',
  })
  assert.deepEqual(
    healedCards.map((c) => c.content),
    ['第一章的开篇定义', '第八章的末尾金句'],
  )
  assert.equal(healedCards[1].comments?.[0].content, '本地深度修订后的第八章批注')
  assert.equal(healedCards[1].comments?.[0].localEdited, true)

  // 3. Verify 7 new shelf/card view, sort & timestamp preferences round-trip via RPC `config.update`
  const updatedCfgRes = (await handleInternalPanelApi(cfg, bridge, 'config.update', {
    archiveViewMode: 'list',
    archiveCardStyle: 'classic',
    archiveSortBy: 'noteCount',
    archiveSortOrder: 'asc',
    highlightSortBy: 'bookOrder',
    highlightSortOrder: 'asc',
    showCardTimestamp: true,
  })) as { config: Record<string, unknown> }
  assert.equal(updatedCfgRes.config.archiveViewMode, 'list')
  assert.equal(updatedCfgRes.config.archiveCardStyle, 'classic')
  assert.equal(updatedCfgRes.config.archiveSortBy, 'noteCount')
  assert.equal(updatedCfgRes.config.archiveSortOrder, 'asc')
  assert.equal(updatedCfgRes.config.highlightSortBy, 'bookOrder')
  assert.equal(updatedCfgRes.config.highlightSortOrder, 'asc')
  assert.equal(updatedCfgRes.config.showCardTimestamp, true)
})

test('Batch 3 (Module H): Visual Canvas 3-tab lifecycle, auto-save history, legacy starred compatibility, bidirectional bookmarking, tombstone anti-resurrection, clear unstarred, and external SVG/HTML import', async (t) => {
  const dshHomeDir = await mkdtemp(join(tmpdir(), 'rs-mod-h-dsh-home-'))
  const standaloneDir = join(dshHomeDir, 'readingspace')
  const externalObsDir = await mkdtemp(join(tmpdir(), 'rs-mod-h-obsidian-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = dshHomeDir
  t.after(async () => {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(dshHomeDir, { recursive: true, force: true })
    await rm(externalObsDir, { recursive: true, force: true })
  })
  await mkdir(join(externalObsDir, '.obsidian'), { recursive: true })

  const cfg = new ReadingSpaceConfigManager({ standaloneLibraryPath: standaloneDir })
  const bridge = new StandaloneBridgeController(cfg)
  const store = cfg.getStore()
  await store.initialize()

  // 1. Default `visualAutoSaveHistory` is `true` and legacy JSON without `starred` normalizes to `starred: true`
  assert.equal(cfg.getChatIntegration().visualAutoSaveHistory, true)
  const chartDir = join(standaloneDir, '.reading-space/visual-charts')
  await mkdir(chartDir, { recursive: true })
  await writeFile(
    join(chartDir, 'vchart-legacy-01.json'),
    JSON.stringify({
      id: 'vchart-legacy-01',
      title: '旧版已收藏图表（无 starred 字段）',
      kind: 'diagram',
      widgetCode: '<svg viewBox="0 0 680 120"><text x="20" y="60">Legacy</text></svg>',
      tags: ['历史兼容'],
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    }),
    'utf8',
  )
  const initialList = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.list', {})) as {
    visualCharts: Array<{ id: string; starred?: boolean; sourceKind?: string }>
    dismissedVisualWidgetIds: string[]
  }
  assert.equal(initialList.visualCharts.length, 1)
  assert.equal(initialList.visualCharts[0].id, 'vchart-legacy-01')
  assert.equal(initialList.visualCharts[0].starred, true, 'Legacy chart without starred field must default to starred: true')
  assert.equal(initialList.visualCharts[0].sourceKind, 'chat_reply')

  // 2. Even when external Obsidian vault is mounted, `rs_show_widget` & `syncHistoryBatch` write ONLY to standalone library (`starred: false`)
  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    integrations: { obsidianEnabled: true, obsidianMode: 'mount', obsidianVaultPath: externalObsDir },
  })
  const gen1 = await executeVisualWidgetGeneration(cfg, {
    title: '自动归档架构流转图',
    widget_code: '<svg viewBox="0 0 680 160"><rect x="10" y="10" width="200" height="80"/></svg>',
    kind: 'process',
    summary: '验证生成即自动写入全部历史',
  })
  assert.ok(String(gen1.id).startsWith('vw-'))
  assert.equal(existsSync(join(externalObsDir, '.reading-space/visual-charts')), false)

  // Backfill sessionId & turn via `visualCharts.syncHistoryBatch` + add a second replayed historical session widget
  const syncBatchRes = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.syncHistoryBatch', {
    items: [
      {
        id: String(gen1.id),
        title: String(gen1.title),
        summary: '验证生成即自动写入全部历史',
        kind: 'process',
        widgetCode: String(gen1.widgetCode),
        sessionId: 'sess-h-01',
        turn: 2,
        createdAt: Number(gen1.createdAt),
      },
      {
        id: 'vw-replay-02',
        title: '旧会话回放补录图表',
        kind: 'comparison',
        widgetCode: '<svg viewBox="0 0 680 140"><text x="16" y="70">Replay</text></svg>',
        sessionId: 'sess-h-00',
        turn: 1,
        createdAt: Date.now() - 120_000,
      },
    ],
  })) as { syncedCount: number; visualCharts: Array<{ id: string; starred?: boolean; sessionId?: string; turn?: number }> }
  assert.equal(syncBatchRes.syncedCount, 2)
  const autoDoc1 = syncBatchRes.visualCharts.find((c) => c.id === `vchart-${String(gen1.id)}`)!
  assert.equal(autoDoc1.starred, false, 'Auto-saved history chart starts unstarred')
  assert.equal(autoDoc1.sessionId, 'sess-h-01')
  assert.equal(autoDoc1.turn, 2)

  // 3. Bidirectional star toggle (`visualCharts.setStarred`: false -> true -> false)
  const starOn = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.setStarred', {
    chartId: String(gen1.id),
    starred: true,
  })) as { chart: { starred?: boolean } }
  assert.equal(starOn.chart.starred, true)

  // Re-running `syncHistoryBatch` must NEVER downgrade an already-starred chart back to `false`!
  await handleInternalPanelApi(cfg, bridge, 'visualCharts.syncHistoryBatch', {
    items: [
      {
        id: String(gen1.id),
        title: String(gen1.title),
        widgetCode: String(gen1.widgetCode),
        sessionId: 'sess-h-01',
        turn: 2,
      },
    ],
  })
  const afterReplayStarred = (await store.listVisualCharts()).find((c) => c.id === `vchart-${String(gen1.id)}`)!
  assert.equal(afterReplayStarred.starred, true)

  // Unstar moves it out of Saved Library (`starred: false`) while keeping it in All History
  const starOff = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.setStarred', {
    chartId: `vchart-${String(gen1.id)}`,
    starred: false,
  })) as { chart: { starred?: boolean } }
  assert.equal(starOff.chart.starred, false)

  // 4. Turning OFF `visualAutoSaveHistory` stops auto-saving new widgets
  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    chatIntegration: { visualAutoSaveHistory: false },
  })
  assert.equal(cfg.getChatIntegration().visualAutoSaveHistory, false)
  const genWhenOff = await executeVisualWidgetGeneration(cfg, {
    title: '关闭自动归档时生成的临时图',
    widget_code: '<svg viewBox="0 0 680 120"><circle cx="60" cy="60" r="30"/></svg>',
  })
  assert.equal(
    (await store.listVisualCharts()).some((c) => c.id === `vchart-${String(genWhenOff.id)}`),
    false,
    'Disabling visualAutoSaveHistory must skip disk persistence',
  )
  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    chatIntegration: { visualAutoSaveHistory: true },
  })

  // 5. External manual SVG/HTML import (`sourceKind: 'manual_import'`, script sanitization, `starred: true`)
  const importedRes = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.save', {
    title: '外部导入结构对比矩阵',
    summary: '手动上传 SVG 架构图',
    kind: 'comparison',
    widgetCode: '<svg viewBox="0 0 680 180" onload="alert(1)"><script>evil()</script><rect width="120" height="60"/></svg>',
    tags: ['#手动导入', '系统思维'],
    starred: true,
    sourceKind: 'manual_import',
  })) as { chart: { id: string; starred?: boolean; sourceKind?: string; widgetCode: string } }
  assert.equal(importedRes.chart.starred, true)
  assert.equal(importedRes.chart.sourceKind, 'manual_import')
  assert.equal(/<script|onload=/i.test(importedRes.chart.widgetCode), false)

  // 6. Delete tombstone (`dismissedVisualWidgetIds`) prevents resurrection in both backend replay & `ReadingSpaceUiStore`
  const delReplay = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.delete', {
    chartId: 'vw-replay-02',
  })) as { deleted: boolean; dismissedVisualWidgetIds: string[] }
  assert.equal(delReplay.deleted, true)
  assert.ok(delReplay.dismissedVisualWidgetIds.includes('vw-replay-02'))

  // Attempting to replay deleted `vw-replay-02` via `syncHistoryBatch` is ignored by tombstone!
  const replayDeleted = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.syncHistoryBatch', {
    items: [
      {
        id: 'vw-replay-02',
        title: '旧会话回放补录图表',
        widgetCode: '<svg viewBox="0 0 680 140"></svg>',
        sessionId: 'sess-h-00',
        turn: 1,
      },
    ],
  })) as { syncedCount: number }
  assert.equal(replayDeleted.syncedCount, 0)

  const uiStore = new ReadingSpaceUiStore()
  uiStore.setDismissedVisualWidgetIds(delReplay.dismissedVisualWidgetIds)
  uiStore.syncTurnVisualWidgets('sess-h-00', 1, [
    {
      id: 'vw-replay-02',
      title: '被删图表不应复活',
      kind: 'comparison',
      widgetCode: '<svg viewBox="0 0 680 140"></svg>',
      seq: 3,
      createdAt: Date.now() - 50_000,
    },
    {
      id: 'vw-alive-03',
      title: '未删图表正常保留',
      kind: 'diagram',
      widgetCode: '<svg viewBox="0 0 680 140"></svg>',
      seq: 4,
      createdAt: Date.now() - 50_000,
    },
  ])
  assert.deepEqual(
    uiStore.getSnapshot().sessionVisualWidgets['sess-h-00'].map((w) => w.id),
    ['vw-alive-03'],
  )
  uiStore.navigateToVisualCharts({ subTab: 'history' })
  assert.equal(uiStore.getSnapshot().chartsTarget?.subTab, 'history')

  // 7. `visualCharts.clearUnstarred` removes ONLY `starred === false` history charts while preserving all starred charts!
  const clearRes = (await handleInternalPanelApi(cfg, bridge, 'visualCharts.clearUnstarred', {})) as {
    removedCount: number
    visualCharts: Array<{ id: string; starred?: boolean }>
    dismissedVisualWidgetIds: string[]
  }
  assert.equal(clearRes.removedCount, 1, 'Only unstarred auto-history chart should be cleared')
  assert.deepEqual(
    clearRes.visualCharts.map((c) => c.id).sort(),
    ['vchart-legacy-01', importedRes.chart.id].sort(),
    'Both legacy starred chart and manually imported starred chart must remain intact',
  )
  assert.ok(clearRes.dismissedVisualWidgetIds.includes(String(gen1.id)))

  // 8. Full-library backup & `replace` restore preserves `dismissedVisualWidgetIds` tombstones so deleted charts never resurrect
  const backupSnap = await store.exportFullBackupBundle()
  assert.ok(Array.isArray(backupSnap.dismissedVisualWidgetIds))
  assert.ok((backupSnap.dismissedVisualWidgetIds as string[]).includes('vw-replay-02'))
  const restoredTargetDir = await mkdtemp(join(tmpdir(), 'rs-mod-h-restore-'))
  t.after(() => rm(restoredTargetDir, { recursive: true, force: true }))
  const restoredStore = new ReadingSpaceVaultStore(restoredTargetDir)
  await restoredStore.importBackupBundle(backupSnap, { mode: 'replace' })
  const restoredTombstones = await restoredStore.getDismissedVisualWidgetIds()
  assert.ok(restoredTombstones.includes('vw-replay-02'))
  assert.ok(restoredTombstones.includes(String(gen1.id)))
})

test('visual deletions beat archived replay, parallel edits and older backups', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-visual-reconcile-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const desktop = new ReadingSpaceVaultStore(path)
  const web = new ReadingSpaceVaultStore(path)
  const widget = { id: 'vchart-vw-sample', title: '阅读记录图', widgetCode: '<svg viewBox="0 0 680 100"><rect width="680" height="100"/></svg>' }
  await desktop.archiveVisualChart(widget)
  const oldBackup = await desktop.exportFullBackupBundle()

  await Promise.all([
    desktop.setVisualChartStarred(widget.id, true),
    web.archiveVisualChart({ ...widget, title: '旧对话标题', sessionId: 'fixture-session', turn: 2 }),
  ])
  const [bookmarked] = await web.listVisualCharts()
  assert.equal(bookmarked.title, widget.title)
  assert.equal(bookmarked.starred, true)
  assert.equal(bookmarked.turn, 2)

  await Promise.all([desktop.deleteVisualChart(widget.id), web.deleteVisualChart('vw-inline-only')])
  await assert.rejects(web.setVisualChartStarred(widget.id, true, widget), /图表已删除/)
  assert.equal(await web.archiveVisualChart(widget), false)
  for (const mode of ['replace', 'merge'] as const) {
    await desktop.importBackupBundle(oldBackup, { mode })
    assert.deepEqual(await web.listVisualCharts(), [])
    assert.ok((await web.getDismissedVisualWidgetIds()).includes('vw-inline-only'))
    assert.ok((await web.getDismissedVisualWidgetIds()).includes(widget.id))
  }
  const exported = extractStandaloneSvgFromWidget('<div><details><summary>章节</summary>证据</details></div>')
  assert.match(exported, /<iframe [^>]* sandbox srcdoc=/)
  assert.match(exported, /Content-Security-Policy/)
  assert.match(extractStandaloneSvgFromWidget(widget.widgetCode), /<image [^>]*href="data:image\/svg\+xml,/)
})

test('full archive counts include legacy path-only cards and shape/date filters run before the result limit', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'rs-archive-counts-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const store = new ReadingSpaceVaultStore(path)
  const archive = await store.createOrUpdateArchiveDocument({ title: '带有旧摘录的书', content: '正文' })
  const another = await store.createOrUpdateArchiveDocument({ title: '空书', content: '正文' })
  const fixtures: Array<Partial<OptimizedHighlight> & { content: string }> = [
    { id: 'legacy-path', content: '旧版摘录', updated: 1, created: 2, meta: { imageAssetPath: 'clipping.png', remoteCreatedAt: 500 } },
    { id: 'recent-text', content: '普通摘录', archiveId: archive.id, updated: 1000, created: 800 },
    { id: 'outside-date', content: '时间范围外', archiveId: archive.id, updated: 1002, created: 300, meta: { imageAssetPath: 'older.png' } },
  ]
  for (const card of fixtures) await store.upsertHighlight({ ...card, filePath: archive.notePath })
  const counts = await store.countArchiveNotes([archive, another])
  assert.deepEqual([counts[archive.id].totalCards, counts[archive.id].doodleCards, counts[another.id].totalCards], [3, 2, 0])
  const matches = await store.getAllHighlights({ archiveId: archive.id, feature: 'doodle', createdAfter: 400, createdBefore: 700, limit: 1 })
  assert.deepEqual(matches.map((card) => card.id), ['legacy-path'])
})

test('WeRead stop survives a fresh host and resumes the same batch by book ID', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-weread-stop-'))
  const store = new ReadingSpaceVaultStore(root)
  const worker = new WeReadSyncService()
  const observer = new WeReadSyncService()
  t.after(async () => { await worker.shutdown(); await rm(root, { recursive: true, force: true }) })
  await worker.saveManualCookie(root, 'wr_vid=7120; wr_skey=demo')
  const readIds: string[] = []
  let catalogCalls = 0
  let block = true
  let signalSeen!: () => void
  const secondRequested = new Promise<void>((resolve) => { signalSeen = resolve })
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const target = new URL(input)
    const id = target.searchParams.get('bookId')
    if (target.pathname === '/user/notebooks') {
      catalogCalls++
      return Response.json({ books: ['101', '102'].map((bookId) => ({ book: { bookId, title: '演示书' + bookId }, noteCount: 0 })) })
    }
    if (target.pathname === '/web/book/readInfo') {
      readIds.push(id!)
      if (id === '102' && block) {
        signalSeen()
        return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true }))
      }
      return Response.json({ bookInfo: {} })
    }
    if (target.pathname === '/web/book/getProgress') return Response.json({ book: { readingProgress: 0 } })
    assert.fail(target.pathname)
  })
  const started = await worker.startSync(store, { mode: 'incremental' })
  await secondRequested
  const stopping = await observer.cancelSync(root, started.id)
  assert.ok(stopping.job?.state === 'stopping' || stopping.job?.state === 'stopped')
  const idleJob = async () => {
    const { busy, job } = await new WeReadSyncService().getSyncJob(root)
    return busy ? undefined : job
  }
  const stopped = await waitForWeReadJob(idleJob, (job) => job.state === 'stopped')
  assert.equal(stopped.updated, 1)
  assert.equal(stopped.total, 2)
  assert.ok(stopped.finishedAt! >= stopped.startedAt)
  assert.equal((await observer.getSyncStatus(root)).schedule, 'off')
  assert.deepEqual(stopped.updatedBooks.map(({ bookId }) => bookId), ['101'])
  block = false
  const resumed = await worker.startSync(store, { mode: 'incremental', resumeJobId: stopped.id })
  assert.notEqual(resumed.id, stopped.id)
  await observer.cancelSync(root, stopped.id)
  const finished = await waitForWeReadJob(idleJob, (job) => job.id === resumed.id && job.state === 'completed')
  assert.equal(finished.updated, 2)
  assert.equal(catalogCalls, 1)
  assert.deepEqual(readIds, ['101', '102', '102'])
  assert.equal((await store.listArchives()).length, 2)
})

test('two real WeRead hosts can recover a fresh orphan lock with one active writer', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-weread-lease-'))
  const metadata = join(root, '.reading-space', 'metadata')
  await mkdir(metadata, { recursive: true })
  const orphan = join(metadata, 'weread-sync.json.lock')
  await writeFile(orphan, '2147483647\nold-job')
  const moduleUrl = new URL('../host/weread-sync-service.ts', import.meta.url).href
  const code = [
    'const { WeReadSyncService } = await import(process.argv[1]);',
    'process.send("ready");',
    'process.once("message", async () => {',
    'const service = new WeReadSyncService();',
    'for (let attempt = 0; attempt < 5; attempt++) {',
    'try { await service.withSyncLease(process.argv[2], async () => {',
    '  process.send("owner"); await new Promise((resolve) => process.once("message", resolve));',
    '}, "demo"); break; } catch {',
    '  if ((await service.getSyncJob(process.argv[2])).busy) { process.send("busy"); break; }',
    '  await new Promise((r) => setTimeout(r, 25 + Math.random()*20));',
    '}',
    '}',
    'process.disconnect();',
    '});',
  ].join('\n')
  const children = [1, 2].map(() => spawn(process.execPath,
    ['--experimental-strip-types', '--input-type=module', '-e', code, moduleUrl, root],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }))
  t.after(async () => {
    for (const child of children) if (child.connected) child.kill()
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all(children.map((child) => once(child, 'message')))
  const results = children.map((child) => once(child, 'message'))
  children.forEach((child) => child.send('start'))
  const observed = (await Promise.all(results)).map(([event]) => event)
  assert.deepEqual([...observed].sort(), ['busy', 'owner'])
  const exit = children.map((child) => child.exitCode === null ? once(child, 'exit') : Promise.resolve())
  children[observed.indexOf('owner')].send('release')
  await Promise.all(exit)
  assert.equal(existsSync(orphan), false)
})

test('stopping the startup sync preserves its scheduling preference', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-weread-scheduled-stop-'))
  const store = new ReadingSpaceVaultStore(root)
  const worker = new WeReadSyncService()
  const observer = new WeReadSyncService()
  t.after(async () => { await worker.shutdown(); await rm(root, { recursive: true, force: true }) })
  await worker.saveManualCookie(root, 'wr_vid=7122; wr_skey=demo')
  await worker.settings(root, { schedule: 'startup' })
  let reachedCatalog!: () => void
  const requested = new Promise<void>((resolve) => { reachedCatalog = resolve })
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    assert.equal(new URL(input).pathname, '/user/notebooks')
    reachedCatalog()
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true }))
  })
  const dispose = worker.startAutoSync(() => store)
  t.after(dispose)
  await requested
  const { job } = await observer.getSyncJob(root)
  assert.ok(job)
  await observer.cancelSync(root, job.id)
  const stopped = await waitForWeReadJob(async () => {
    const { busy, job: current } = await observer.getSyncJob(root)
    return busy ? undefined : current
  }, (current) => current.state === 'stopped')
  assert.equal(stopped.id, job.id)
  assert.equal((await observer.getSyncStatus(root)).schedule, 'startup')
})

test('reading time tracks actual reading, and two hosts claim recurring and restore notices only once', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-reading-notices-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const cfg = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const another = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const service = (config: ReadingSpaceConfigManager, name: string) =>
    handleInternalPanelApi(config, new StandaloneBridgeController(config), name, {})
  const store = cfg.getStore()
  const book = await store.createOrUpdateArchiveDocument({ title: '演示读物', content: '正文' })
  assert.equal(book.lastReadAt, undefined)
  assert.equal((await store.updateArchiveProgress(book.id, { readingStatus: 'finished' }))?.lastReadAt, undefined)
  assert.ok((await store.updateArchiveProgress(book.id, { readingOpened: true }))?.lastReadAt)
  const dueAt = Date.now() - 3_600_000
  const note = await store.upsertQuickNote({ clientNoteId: 'qn-due-demo', kind: 'todo', title: '读一章', content: '读一章', tags: [], dueAt, recurrence: 'daily' })
  const reminders = await Promise.all([cfg, another].map((config) => service(config, 'notices.dueReminder'))) as Array<{ reminder?: unknown }>
  assert.equal(reminders.filter(({ reminder }) => reminder).length, 1)
  const nextDueAt = (await store.readQuickNote(note.clientNoteId))!.dueAt!
  assert.ok(nextDueAt > Date.now())
  await handleInternalPanelApi(cfg, new StandaloneBridgeController(cfg), 'quicknotes.toggleTodo', { clientNoteId: note.clientNoteId, reminderDueAt: dueAt })
  assert.equal((await store.readQuickNote(note.clientNoteId))?.dueAt, nextDueAt)
  await store.importBackupBundle(await store.exportFullBackupBundle())
  const notices = await Promise.all([cfg, another].map((config) => service(config, 'notices.next'))) as Array<{ notice?: { kind: string } }>
  assert.equal(notices.filter(({ notice }) => notice?.kind === 'restore').length, 1)
  assert.deepEqual(await service(another, 'notices.next'), {})
})
test('a missing saved standalone directory stays missing until the user selects a library', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-isolated-config-'))
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    await rm(root, { recursive: true, force: true })
  })
  const configured = join(root, 'custom', 'removed')
  await mkdir(join(root, 'readingspace'))
  await writeFile(join(root, 'readingspace', 'config-v2.json'), JSON.stringify({ standaloneLibraryPath: configured }))
  const config = new ReadingSpaceConfigManager()
  await config.load()
  assert.equal(config.getConfig().standaloneLibraryPath, configured)
  assert.match(config.getStandaloneLibraryError() ?? '', /重新选择/)
  assert.equal(existsSync(configured), false)
  const next = join(root, 'custom', 'new-library')
  await config.update({ standaloneLibraryPath: next, highlightViewMode: 'list' })
  assert.equal(config.getStandaloneStore().getLibraryPath(), next)
  const restored = new ReadingSpaceConfigManager()
  await restored.load()
  assert.equal(restored.getConfig().highlightViewMode, 'list')
  assert.equal(restored.getStandaloneLibraryError(), undefined)
  assert.equal((await new WeReadSyncService().getSyncJob(next)).job, undefined)
})

test('toolbar registry stays in sync with client toolbars', async () => {
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
  const clientFiles = [
    'src/client/ReadingSpaceWorkbench.tsx',
    'src/client/reader/SelectionToolbar.tsx',
    'src/client/mind/MindMapCanvas.tsx',
    'src/client/spaces/ArchiveAndReaderViews.tsx',
    'src/client/spaces/HighlightAndSynapseViews.tsx',
  ]
  const seenToolbarIds = new Set<string>()
  for (const rel of clientFiles) {
    const src = await readFile(join(repoRoot, rel), 'utf8')
    for (const m of src.matchAll(/toolbarId="([^"]+)"/g)) {
      const id = m[1]
      seenToolbarIds.add(id)
      assert.ok(id in TOOLBAR_REGISTRY, `Unregistered toolbarId "${id}" in ${rel}`)
    }
    for (const m of src.matchAll(/isToolbarItemVisible\(\s*\w+\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g)) {
      const [, id, itemKey] = m
      const reg = TOOLBAR_REGISTRY[id as keyof typeof TOOLBAR_REGISTRY]
      assert.ok(reg, `Unknown toolbar "${id}" referenced in ${rel}`)
      assert.ok(
        reg.items.some((it) => it.key === itemKey),
        `Toolbar "${id}" item "${itemKey}" in ${rel} is missing from TOOLBAR_REGISTRY`,
      )
    }
  }
  assert.deepEqual(
    Array.from(seenToolbarIds).sort(),
    Object.keys(TOOLBAR_REGISTRY).sort(),
    'Every registered ToolbarId must correspond to an active ToolbarCustomizer in client views',
  )
})

test('card layout, tag visibility and custom reading status styles normalize and persist across reloads', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-card-prefs-'))
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    await rm(root, { recursive: true, force: true })
  })

  assert.deepEqual(normalizeReadingStatusStyles({ reading: { color: '#7c3aed', icon: 'flame' }, unread: { color: 'bad', icon: '../bad' } }), {
    reading: { color: '#7C3AED', icon: 'flame' },
    unread: DEFAULT_READING_STATUS_STYLES.unread,
    finished: DEFAULT_READING_STATUS_STYLES.finished,
  })

  const cfg = new ReadingSpaceConfigManager()
  await cfg.load()
  assert.equal(cfg.getConfig().highlightCardLayout, 'grid')
  assert.equal(cfg.getConfig().showCardTags, false)
  assert.deepEqual(cfg.getConfig().readingStatusStyles, DEFAULT_READING_STATUS_STYLES)

  await handleInternalPanelApi(cfg, new StandaloneBridgeController(cfg), 'config.update', {
    highlightCardLayout: 'masonry',
    showCardTags: true,
    readingStatusStyles: {
      reading: { color: '#4f46e5', icon: 'flame' },
      unread: { color: '#ea580c', icon: 'bookMarked' },
      finished: { color: '#0d9488', icon: 'star' },
    },
  })

  const reloaded = new ReadingSpaceConfigManager()
  await reloaded.load()
  const pub = reloaded.getConfig()
  assert.equal(pub.highlightCardLayout, 'masonry')
  assert.equal(pub.showCardTags, true)
  assert.deepEqual(pub.readingStatusStyles, {
    reading: { color: '#4F46E5', icon: 'flame' },
    unread: { color: '#EA580C', icon: 'bookMarked' },
    finished: { color: '#0D9488', icon: 'star' },
  })
})

test('exact highlight lookup by id, mindmap node image persistence and persistentMiniDock config work across reloads', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-batch3-prefs-'))
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    await rm(root, { recursive: true, force: true })
  })

  const cfg = new ReadingSpaceConfigManager()
  await cfg.load()
  const bridge = new StandaloneBridgeController(cfg)
  assert.equal(cfg.getConfig().persistentMiniDock, true)

  const h1 = await cfg.getStore().upsertHighlight({
    filePath: 'Library/Inbox/独立摘录卡片盒.md',
    content: '第一条用于按 ID 检索的摘录',
    color: 'yellow',
  })
  const h2 = await cfg.getStore().upsertHighlight({
    filePath: 'Library/Inbox/独立摘录卡片盒.md',
    content: '第二条用于按 ID 检索的摘录',
    color: 'blue',
  })
  const exactRes = (await handleInternalPanelApi(cfg, bridge, 'highlights.list', {
    id: h1.id,
    limit: 1,
  })) as { highlights: Array<{ id: string; content: string }> }
  assert.equal(exactRes.highlights.length, 1)
  assert.equal(exactRes.highlights[0].id, h1.id)
  assert.notEqual(exactRes.highlights[0].id, h2.id)

  const sampleImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const savedMap = await cfg.getStore().saveMindMap({
    title: '节点附图测试导图',
    root: {
      id: 'root',
      text: '中心主题',
      children: [{ id: 'n1', text: '带图分支', imageUrl: sampleImg, linkedHighlightId: h1.id, children: [] }],
    },
  })
  assert.equal(savedMap.root.children[0].imageUrl, sampleImg)

  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    persistentMiniDock: false,
    miniDockChatCorner: 'bottom-left',
  })

  const reloaded = new ReadingSpaceConfigManager()
  await reloaded.load()
  assert.equal(reloaded.getConfig().persistentMiniDock, false)
  assert.equal(reloaded.getConfig().miniDockChatCorner, 'bottom-left')
})

test('Batch 4: media asset deduplication & Obsidian safety boundary, multi-surface image CRUD + zip backup, and 3-mode MindMap targeted node mounting with replace undo snapshot', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-batch4-media-mind-'))
  const obsRoot = await mkdtemp(join(tmpdir(), 'rs-batch4-obsidian-'))
  const restoreRoot = await mkdtemp(join(tmpdir(), 'rs-batch4-restore-'))
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    await rm(root, { recursive: true, force: true })
    await rm(obsRoot, { recursive: true, force: true })
    await rm(restoreRoot, { recursive: true, force: true })
  })

  // 1. Verify `rs_propose_mindmap` obeys `toolsEnabled && panelsEnabled`
  assert.equal(isReadingSpaceToolEnabled('rs_propose_mindmap', normalizeChatIntegration({ toolsEnabled: true, panelsEnabled: true })), true)
  assert.equal(isReadingSpaceToolEnabled('rs_propose_mindmap', normalizeChatIntegration({ toolsEnabled: true, panelsEnabled: false })), false)
  assert.equal(isReadingSpaceToolEnabled('rs_propose_mindmap', normalizeChatIntegration({ toolsEnabled: false, panelsEnabled: true })), false)

  // 2. Verify external Obsidian vault safety boundary blocks `saveMediaAsset`
  await mkdir(join(obsRoot, '.obsidian'), { recursive: true })
  const obsStore = new ReadingSpaceVaultStore(obsRoot, { allowStandaloneSeed: false })
  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  await assert.rejects(() => obsStore.saveMediaAsset(tinyPngDataUrl), /外部 Obsidian/)

  // 3. Standalone library deduplicated media storage & multi-surface attachment persistence
  const cfg = new ReadingSpaceConfigManager({ standaloneLibraryPath: root })
  const bridge = new StandaloneBridgeController(cfg)
  const store = cfg.getStore()

  const up1 = (await handleInternalPanelApi(cfg, bridge, 'media.upload', {
    dataUrl: tinyPngDataUrl,
  })) as { assetPath: string; byteLength: number }
  const up2 = await store.saveMediaAsset(tinyPngDataUrl)
  assert.equal(up1.assetPath, up2.assetPath, 'Identical images must deduplicate by content hash')
  assert.match(up1.assetPath, /^\.reading-space\/media-assets\/media-[0-9a-f]{16}\.png$/)
  assert.equal(existsSync(join(root, up1.assetPath)), true)

  // Highlight card images & pure-image / mixed comments
  const hl = await store.upsertHighlight({
    filePath: 'Library/Inbox/独立摘录卡片盒.md',
    content: '跨空间图文流转测试原句',
    images: [up1.assetPath],
  })
  assert.deepEqual(hl.images, [up1.assetPath])

  const withImgComment = await store.addHighlightComment(hl.id, '', 'manual', [up1.assetPath])
  assert.equal(withImgComment?.comments?.length, 1)
  assert.deepEqual(withImgComment?.comments?.[0].images, [up1.assetPath])

  const cmtId = withImgComment!.comments![0].id
  const updatedCmt = await store.updateHighlightComment(hl.id, cmtId, '补充图示说明 #图解', [up1.assetPath])
  assert.equal(updatedCmt?.comments?.[0].content, '补充图示说明 #图解')
  assert.deepEqual(updatedCmt?.comments?.[0].images, [up1.assetPath])

  // QuickNote & Synapse images + cross-conversion preservation
  const qn = await store.upsertQuickNote({
    clientNoteId: 'qn-b4-1',
    kind: 'note',
    title: '带图灵感闪念',
    content: '架构草图记录',
    tags: ['闪念'],
    images: [up1.assetPath],
  })
  const qnList = await store.listQuickNotes()
  const qnStored = qnList.find((x) => x.clientNoteId === qn.clientNoteId)!
  assert.deepEqual(qnStored.images, [up1.assetPath])

  const synSent = await store.sendQuickNoteToSynapse(qn.clientNoteId, false)
  assert.deepEqual(synSent.item.images, [up1.assetPath])

  const syn2 = await store.upsertSynapsePrompt({
    title: '第二条速记',
    content: '补充要点',
    images: [up1.assetPath],
  })
  const merged = await store.mergeSynapsePrompts([synSent.item.id, syn2.id])
  assert.deepEqual(merged.merged?.images, [up1.assetPath], 'Merged staging item deduplicates attached images')

  const converted = await store.convertSynapseToQuickNote([merged.merged!.id], 'todo', false)
  assert.deepEqual(converted.createdNotes[0].images, [up1.assetPath])

  // 4. Targeted MindMap node mounting (`child` / `note` / `replace` with `previousDoc` Undo snapshot)
  const baseMap = await store.saveMindMap({
    title: '知识网络主图',
    root: {
      id: 'root',
      text: '核心论点',
      children: [{ id: 'ch-1', text: '第一章脉络', children: [] }],
    },
  })

  const mountChildRes = (await handleInternalPanelApi(cfg, bridge, 'mindmaps.attachNodeItem', {
    mindMapId: baseMap.id,
    targetNodeId: 'ch-1',
    mountAs: 'child',
    text: '挂载的子节点',
    note: '附带图表的推导结论',
    imageUrl: up1.assetPath,
  })) as { mindMap: { id: string; root: { children: Array<{ id: string; children: Array<{ id: string; text: string; imageUrl?: string }> }> } }; nodeId: string; previousDoc?: unknown }
  assert.equal(mountChildRes.mindMap.root.children[0].children.length, 1)
  assert.equal(mountChildRes.mindMap.root.children[0].children[0].text, '挂载的子节点')
  assert.equal(mountChildRes.mindMap.root.children[0].children[0].imageUrl, up1.assetPath)
  assert.ok(mountChildRes.previousDoc)

  const replaceRes = await store.attachItemToMindMapNode({
    mindMapId: baseMap.id,
    mountAs: 'replace',
    replacementRoot: {
      id: 'root',
      text: 'AI 全新重构总纲',
      children: [{ id: 'r-1', text: '重构分支一', children: [] }],
    },
  })
  assert.equal(replaceRes.mindMap.root.text, 'AI 全新重构总纲')
  assert.equal(replaceRes.previousDoc?.root.text, '核心论点', 'Replace mode must return pre-overwrite snapshot for 1-click Undo')

  // Simulate 1-click Undo restore using `previousDoc`
  const undoneMap = await store.saveMindMap(replaceRes.previousDoc!)
  assert.equal(undoneMap.root.text, '核心论点')
  assert.equal(undoneMap.root.children[0].children[0].imageUrl, up1.assetPath)

  // 5. Full `.zip` archive export & restore preserves `.reading-space/media-assets/*` and all `images` arrays
  const { zipBytes } = await store.exportFullLibraryArchiveZip()
  const unzipped = unzipSync(zipBytes)
  assert.ok(unzipped[`files/${up1.assetPath}`], 'Full .zip archive must bundle media-assets binary')

  const restoreStore = new ReadingSpaceConfigManager({ standaloneLibraryPath: restoreRoot }).getStore()
  await restoreStore.importFullLibraryArchiveZip(zipBytes)
  assert.equal(existsSync(join(restoreRoot, up1.assetPath)), true)
  const restoredHl = (await restoreStore.getAllHighlights({ id: hl.id }))[0]
  assert.deepEqual(restoredHl.images, [up1.assetPath])
})

test('MarginNote-style continuous excerpt auto-mind: selected-card sibling children, merge-into-card deduplication, TOC chapter hierarchy auto-creation, and config persistence', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-auto-excerpt-mind-'))
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    await rm(root, { recursive: true, force: true })
  })

  const cfg = new ReadingSpaceConfigManager()
  await cfg.load()
  const bridge = new StandaloneBridgeController(cfg)
  const store = cfg.getStore()

  // 1. Default & persisted `readerAutoMind*` config fields
  assert.equal(cfg.getConfig().readerAutoMindStyle, 'highlight')
  assert.equal(cfg.getConfig().readerAutoMindColor, 'yellow')
  assert.equal(cfg.getConfig().readerAutoMindGroupMode, 'selected-node')
  assert.equal(cfg.getConfig().readerAutoMindWriteAction, 'child')

  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    readerAutoMindStyle: 'wavy',
    readerAutoMindColor: 'purple',
    readerAutoMindGroupMode: 'toc-chapter',
    readerAutoMindWriteAction: 'merge',
  })
  const reloadedCfg = new ReadingSpaceConfigManager()
  await reloadedCfg.load()
  assert.equal(reloadedCfg.getConfig().readerAutoMindStyle, 'wavy')
  assert.equal(reloadedCfg.getConfig().readerAutoMindColor, 'purple')
  assert.equal(reloadedCfg.getConfig().readerAutoMindGroupMode, 'toc-chapter')
  assert.equal(reloadedCfg.getConfig().readerAutoMindWriteAction, 'merge')

  // 2. Book-bound MindMap auto-creation + `selected-node` sibling children (`child`) & `merge` into card
  const book = await store.createOrUpdateArchiveDocument({
    title: '深度精读测试手册',
    itemType: 'markdown',
    content: '# 深度精读测试手册\n\n## 第一章 认知框架\n\n### 1.1 系统快慢\n\n第一句划词。\n\n第二句划词。',
  })
  const hlA = await store.upsertHighlight({
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '系统 1 依赖直觉启发式快速给出判断',
    color: 'yellow',
    style: 'highlight',
  })
  const hlB = await store.upsertHighlight({
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '系统 2 负责在遇到认知冲突时介入慢速核查',
    color: 'green',
    style: 'underline',
  })
  const hlC = await store.upsertHighlight({
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '补充合并进同一张导图卡片内部的反例论据',
    color: 'purple',
    style: 'wavy',
  })

  // First auto-attach creates book-bound MindMap and mounts `hlA` under root
  const firstRes = (await handleInternalPanelApi(cfg, bridge, 'mindmaps.autoAttachHighlight', {
    highlightId: hlA.id,
    groupMode: 'selected-node',
    writeAction: 'child',
  })) as { mindMap: { id: string; linkedArchiveId?: string; root: { id: string; children: Array<{ id: string; text: string; note?: string; children: Array<{ id: string; text: string }> }> } }; nodeId: string; merged?: boolean }
  assert.equal(firstRes.mindMap.linkedArchiveId, book.id)
  assert.equal(firstRes.merged, false)
  const parentCardId = firstRes.nodeId

  // Selecting `parentCardId` and capturing `hlB` in `child` mode adds `hlB` under `parentCardId`
  const secondRes = (await handleInternalPanelApi(cfg, bridge, 'mindmaps.autoAttachHighlight', {
    highlightId: hlB.id,
    mindMapId: firstRes.mindMap.id,
    groupMode: 'selected-node',
    writeAction: 'child',
    targetNodeId: parentCardId,
  })) as typeof firstRes
  const parentCardAfterChild = secondRes.mindMap.root.children.find((c) => c.id === parentCardId)!
  assert.equal(parentCardAfterChild.children.length, 1)
  assert.match(parentCardAfterChild.children[0].text, /系统 2/)

  // Capturing `hlC` in `merge` mode appends into `parentCardId`'s `note` without creating extra child nodes, and is idempotent!
  const mergeRes = (await handleInternalPanelApi(cfg, bridge, 'mindmaps.autoAttachHighlight', {
    highlightId: hlC.id,
    mindMapId: firstRes.mindMap.id,
    groupMode: 'selected-node',
    writeAction: 'merge',
    targetNodeId: parentCardId,
  })) as typeof firstRes & { alreadyAttached?: boolean }
  assert.equal(mergeRes.merged, true)
  assert.equal(mergeRes.nodeId, parentCardId)
  const parentAfterMerge = mergeRes.mindMap.root.children.find((c) => c.id === parentCardId)!
  assert.equal(parentAfterMerge.children.length, 1)
  assert.match(parentAfterMerge.note ?? '', /补充合并进同一张导图卡片内部的反例论据/)

  const mergeDup = (await handleInternalPanelApi(cfg, bridge, 'mindmaps.autoAttachHighlight', {
    highlightId: hlC.id,
    mindMapId: firstRes.mindMap.id,
    groupMode: 'selected-node',
    writeAction: 'merge',
    targetNodeId: parentCardId,
  })) as typeof mergeRes
  assert.equal(mergeDup.alreadyAttached, true)

  // 3. `toc-chapter` mode strips duplicate root book title, builds nested chapter nodes, and reuses existing chapter path!
  const hlToc1 = await store.upsertHighlight({
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '目录章节自动建树摘录一',
  })
  const hlToc2 = await store.upsertHighlight({
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '目录章节自动建树摘录二',
  })
  await handleInternalPanelApi(cfg, bridge, 'mindmaps.autoAttachHighlight', {
    highlightId: hlToc1.id,
    mindMapId: firstRes.mindMap.id,
    groupMode: 'toc-chapter',
    writeAction: 'child',
    sectionPath: ['深度精读测试手册', '第一章 认知框架', '1.1 系统快慢'],
  })
  const tocRes2 = (await handleInternalPanelApi(cfg, bridge, 'mindmaps.autoAttachHighlight', {
    highlightId: hlToc2.id,
    mindMapId: firstRes.mindMap.id,
    groupMode: 'toc-chapter',
    writeAction: 'child',
    sectionPath: ['深度精读测试手册', '第一章 认知框架', '1.1 系统快慢'],
  })) as { mindMap: { root: { children: Array<{ text: string; children: Array<{ text: string; children: Array<{ text: string }> }> }> } } }
  const ch1Node = tocRes2.mindMap.root.children.find((c) => c.text === '第一章 认知框架')
  assert.ok(ch1Node, 'Chapter 1 node should be created directly under root without duplicating book title')
  assert.equal(ch1Node.children.length, 1)
  assert.equal(ch1Node.children[0].text, '1.1 系统快慢')
  assert.equal(ch1Node.children[0].children.length, 2, 'Both excerpts in 1.1 should group under the same 1.1 sub-chapter node')
})

test('AI note organizer generic example presets (4 defaults), 4 modes, dynamic skill injection, AI config patch, noise pre-screen, OCR prompt, dual-view persistence, Obsidian guard & privacy gate', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rs-note-organizer-'))
  const obsDir = await mkdtemp(join(tmpdir(), 'rs-note-organizer-obs-'))
  await mkdir(join(obsDir, '.obsidian'), { recursive: true })
  const originalHome = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    await rm(root, { recursive: true, force: true })
    await rm(obsDir, { recursive: true, force: true })
  })

  // 1. Default 4 generic e-book example symbols + 3 generic presets + 5 built-in organize modes (incl. paper-photo-scan)
  assert.equal(DEFAULT_ANNOTATION_SYMBOLS.length, 4)
  assert.equal(DEFAULT_NOTE_ORGANIZE_MODES.length, 5)
  assert.ok(DEFAULT_NOTE_ORGANIZE_MODES.some((m) => m.id === 'paper-photo-scan' && m.title === '纸书拍照整理'))
  assert.equal(DEFAULT_NOTE_ORGANIZER_SETTINGS.defaultModeId, 'symbol-structured')
  assert.equal(DEFAULT_NOTE_ORGANIZER_SETTINGS.activePresetId, 'ebook-minimal')
  assert.equal(DEFAULT_NOTE_ORGANIZER_SETTINGS.saveBehavior, 'ask-every-time')

  // Cross-platform zero-URL install prompts & graceful env detection (OCR + optional paper scan CLI)
  for (const plat of ['darwin', 'win32', 'linux'] as const) {
    const prompt = buildOcrInstallPrompt(plat)
    assert.ok(prompt.includes('Tesseract'))
    assert.ok(prompt.includes('chi_sim'))
    assert.equal(/https?:\/\//i.test(prompt), false, `Install prompt for ${plat} must contain zero external URLs`)
  }
  const missingEnv = await detectNoteOrganizerEnvironment({
    forceRefresh: true,
    tesseractBin: '__nonexistent_tesseract_binary_for_test__',
    scanToolBin: '__nonexistent_scan_book_page_binary_for_test__',
  })
  assert.equal(missingEnv.tesseractAvailable, false)
  assert.equal(missingEnv.ocrReady, false)
  assert.match(missingEnv.ocrMessage, /未检测到本地 OCR/)
  assert.equal(missingEnv.scanToolAvailable, false)
  assert.match(missingEnv.scanToolMessage ?? '', /未检测到本地纸书拉平脚本/)

  // Legacy saved configs (with only 4 modes) automatically merge newly added built-in paper-photo-scan mode
  const upgradedLegacy = normalizeNoteOrganizerSettings({
    modes: DEFAULT_NOTE_ORGANIZE_MODES.filter((m) => m.id !== 'paper-photo-scan').map((m) => ({ ...m })),
  })
  assert.equal(upgradedLegacy.modes.length, 5)
  assert.ok(upgradedLegacy.modes.some((m) => m.id === 'paper-photo-scan'))

  // 2. Dynamic skill registration reflects saved symbol & mode customizations without restart
  const cfg = new ReadingSpaceConfigManager()
  const bridge = new StandaloneBridgeController(cfg)
  await cfg.load()
  const orgProvider = createNoteOrganizerSkillProvider(cfg, {
    providerName: 'readingspace-note-organizer',
    resourceBase: { kind: 'directory', path: root },
    locator: new URL('file:///virtual/readingspace-note-organizer.md'),
    rank: 0,
  })
  const listed = await orgProvider.list()
  assert.equal(listed[0]?.name, 'readingspace-note-organizer')
  const beforeSkill = (await orgProvider.get()).content
  assert.match(beforeSkill, /核心要点/)
  assert.match(beforeSkill, /标准分栏整理/)
  assert.doesNotMatch(beforeSkill, /精粹/)
  assert.deepEqual(
    ESSENCE_VISUAL_LAYOUTS.map((l) => l.shortLabel),
    ['总览看板', '图解卡片', '康奈尔双栏', '脉络自测'],
  )
  assert.equal(ANNOTATION_SYMBOL_PRESETS.length, 3)
  assert.equal(ANNOTATION_SYMBOL_PRESETS.find((p) => p.id === 'ebook-minimal')?.symbols.length, 4)
  assert.equal(ANNOTATION_SYMBOL_PRESETS.find((p) => p.id === 'paper-general')?.symbols.length, 6)
  assert.equal(ANNOTATION_SYMBOL_PRESETS.find((p) => p.id === 'academic-6')?.symbols.length, 6)
  assert.match(buildAiCustomizeNoteOrganizerPrompt(DEFAULT_NOTE_ORGANIZER_SETTINGS, 'onboard'), /rs_propose_note_organizer_config/)
  assert.match(buildAiCustomizeNoteOrganizerPrompt(DEFAULT_NOTE_ORGANIZER_SETTINGS, 'optimize'), /rs_propose_note_organizer_config/)

  // Verify AI config patch helper & Panel RPC (`noteOrganizer.applyConfigPatch`) work cleanly and hot-update skill
  const patchPreview = applyNoteOrganizerConfigPatch(DEFAULT_NOTE_ORGANIZER_SETTINGS, {
    presetId: 'paper-general',
    upsertSymbols: [{ symbol: '※', label: '金句收藏', category: 'margin', actionPrompt: '单独归入金句收藏区' }],
    defaultVisualLayout: 'swiss-cornell',
    defaultModeId: 'one-page-brief',
  })
  assert.equal(patchPreview.nextSettings.symbols.length, 7)
  assert.equal(patchPreview.nextSettings.defaultVisualLayout, 'swiss-cornell')
  assert.equal(patchPreview.nextSettings.defaultModeId, 'one-page-brief')
  assert.ok(patchPreview.diffItems.length >= 3)
  const rpcPatched = (await handleInternalPanelApi(cfg, bridge, 'noteOrganizer.applyConfigPatch', {
    patch: {
      presetId: 'academic-6',
      upsertSymbols: [{ symbol: '※', label: '金句收藏', category: 'margin', actionPrompt: '归入金句摘录' }],
      defaultVisualLayout: 'timeline-recall',
    },
  })) as { noteOrganizer: import('./note-organizer.ts').NoteOrganizerSettings; diffItems: string[] }
  assert.equal(rpcPatched.noteOrganizer.symbols.length, 7)
  assert.equal(rpcPatched.noteOrganizer.defaultVisualLayout, 'timeline-recall')
  assert.match((await orgProvider.get()).content, /金句收藏/)
  // Restore back to 4-symbol generic default before continuing remaining assertions
  await handleInternalPanelApi(cfg, bridge, 'config.update', { noteOrganizer: DEFAULT_NOTE_ORGANIZER_SETTINGS })

  // Customize symbol + edit built-in mode + add custom mode via RPC config.update
  const customSymbol = {
    id: 'sym-custom-case',
    symbol: '◇',
    category: 'margin' as const,
    label: '案例金句',
    scopeRule: '画在经典案例旁',
    actionPrompt: '归入「经典案例库」并提炼迁移法则',
    enabled: true,
  }
  const editedBuiltinModes = DEFAULT_NOTE_ORGANIZER_SETTINGS.modes.map((m) =>
    m.id === 'symbol-structured'
      ? { ...m, skillTemplate: `${m.skillTemplate}\n\n## 自定义追加要求\n请附带案例卡片。` }
      : m,
  )
  assert.equal(isBuiltinModeCustomized(editedBuiltinModes[0]), true)
  const customMode = {
    id: 'mode-academic',
    title: '论文精读模式',
    shortLabel: '论文精读',
    description: '提炼研究问题与实验基线',
    skillTemplate: '# 论文精读\n{{symbol_table}}\n{{judgment_rules}}',
  }
  await handleInternalPanelApi(cfg, bridge, 'config.update', {
    noteOrganizer: {
      symbols: [...DEFAULT_NOTE_ORGANIZER_SETTINGS.symbols, customSymbol],
      modes: [...editedBuiltinModes, customMode],
      defaultModeId: 'mode-academic',
      defaultVisualLayout: 'mental-model-atlas',
      saveBehavior: 'use-default-targets',
      defaultTargets: ['visual-essence', 'markdown-doc', 'quicknote-todo'],
    },
  })

  // Dynamic skill immediately reflects the new symbol & default mode without restart!
  const afterSkill = (await orgProvider.get()).content
  assert.match(afterSkill, /◇/)
  assert.match(afterSkill, /案例金句/)
  assert.match(afterSkill, /当前默认执行模式：`mode-academic` · 论文精读模式/)
  assert.match(afterSkill, /请附带案例卡片/)

  // Restore single built-in mode & restore all defaults (keeping custom modes)
  const restoredModeList = restoreBuiltinModeTemplate(cfg.getConfig().noteOrganizer!.modes, 'symbol-structured')
  assert.equal(isBuiltinModeCustomized(restoredModeList.find((m) => m.id === 'symbol-structured')!), false)
  const restoredAll = restoreAllNoteOrganizerDefaults(cfg.getConfig().noteOrganizer!, true)
  assert.equal(restoredAll.symbols.length, 4)
  assert.equal(restoredAll.defaultModeId, 'symbol-structured')
  assert.ok(restoredAll.modes.some((m) => m.id === 'mode-academic'), 'Custom mode should be preserved on default restore')
  assert.equal(restoreDefaultSymbols(cfg.getConfig().noteOrganizer!.symbols, false).length, 4)
  assert.equal(normalizeNoteOrganizerSettings(null).symbols.length, 4)
  assert.match(renderNoteOrganizerSkill(restoredAll), /总览看板/)

  // Reopen ConfigManager and verify persistence
  const reopened = new ReadingSpaceConfigManager()
  const reloadedCfg = await reopened.load()
  assert.equal(reloadedCfg.noteOrganizer?.defaultModeId, 'mode-academic')
  assert.equal(reloadedCfg.noteOrganizer?.defaultVisualLayout, 'mental-model-atlas')
  assert.equal(reloadedCfg.noteOrganizer?.symbols.length, 5)

  // 3. Heuristic noise pre-screen & bundle construction + dual-view persistence
  const store = cfg.getStore()
  const book = await store.createOrUpdateArchiveDocument({
    id: 'arc-demo-systems',
    title: '系统思维入门指南',
    author: '示范作者',
    content: '# 第一章\n通过拆解系统反馈回路理解复杂问题。',
  })
  const doodleRel = '.reading-space/weread-assets/demo-sys/page-28.png'
  const doodleAbs = join(store.getLibraryPath(), doodleRel)
  await mkdir(join(store.getLibraryPath(), '.reading-space/weread-assets/demo-sys'), { recursive: true })
  await writeFile(doodleAbs, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]), 'binary')

  const hlKeep = await store.upsertHighlight({
    id: 'hl-sys-core',
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '清晰的反馈回路比零散经验更能帮助系统稳定演化。',
    style: 'highlight',
    color: 'yellow',
    meta: { chapterTitle: '第 1 章', wereadRange: '100-140' },
  })
  const hlTest = await store.upsertHighlight({
    id: 'hl-sys-test',
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '测试',
    meta: { chapterTitle: '前言' },
  })
  const hlRvDup = await store.upsertHighlight({
    id: 'weread:rv-sys-dup',
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '清晰的反馈回路比零散经验更能帮助系统稳定演化。',
    meta: { chapterTitle: '第 1 章', wereadRange: '100-140' },
  })
  const hlFrag = await store.upsertHighlight({
    id: 'hl-sys-frag',
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '回路',
    meta: { chapterTitle: '第 1 章' },
  })
  const hlDoodle = await store.upsertHighlight({
    id: 'hl-sys-doodle',
    archiveId: book.id,
    filePath: book.notePath,
    sourceTitle: book.title,
    content: '[插图]',
    tags: ['涂鸦笔记'],
    meta: { chapterTitle: '第 3 章', imageAssetPath: doodleRel },
  })

  const pre = analyzeHighlightsForOrganize([hlKeep, hlTest, hlRvDup, hlFrag, hlDoodle])
  assert.ok(pre.noiseCandidates.some((n) => n.highlightId === hlTest.id && n.reason === 'test-card'))
  assert.ok(pre.noiseCandidates.some((n) => n.highlightId === hlRvDup.id && n.reason === 'duplicate-review'))
  assert.ok(pre.noiseCandidates.some((n) => n.highlightId === hlFrag.id && n.reason === 'short-fragment'))
  assert.equal(pre.doodleCandidates.length, 1)
  assert.equal(pre.doodleCandidates[0]?.needsRightPageCompletion, true)

  const bundleRes = (await handleInternalPanelApi(cfg, bridge, 'noteOrganizer.bundle', {
    archiveId: book.id,
    runLocalOcr: false,
  })) as { bundle: import('./note-organizer.ts').NoteOrganizeBundle }
  assert.equal(bundleRes.bundle.stats.totalCards, 5)
  assert.equal(bundleRes.bundle.stats.doodleCards, 1)
  assert.equal(bundleRes.bundle.stats.noiseCandidateCount, 3)
  assert.equal(bundleRes.bundle.doodleCandidates[0]?.absImagePath, doodleAbs)

  // Unconfirmed noise deletion MUST be skipped
  const unconfirmedApply = (await handleInternalPanelApi(cfg, bridge, 'noteOrganizer.apply', {
    archiveId: book.id,
    cleanHighlightIds: [hlTest.id],
  })) as { result: import('./note-organizer.ts').NoteOrganizeApplyResult }
  assert.equal(unconfirmedApply.result.cleanedHighlightIds.length, 0)
  assert.ok(unconfirmedApply.result.skippedReasons.length >= 1)

  // Confirmed atomic dual-view persistence (Visual Note Board + Attached Markdown Doc + Clean + Enrich + Todo)
  const applyRes = (await handleInternalPanelApi(cfg, bridge, 'noteOrganizer.apply', {
    archiveId: book.id,
    visualEssence: {
      title: '笔记看板 · 《系统思维入门指南》',
      summary: '反馈回路拆解与结构化复盘总览',
      layoutId: 'bento-poster',
      widgetCode: '<div class="board"><h2>系统思维</h2><svg viewBox="0 0 680 120"><rect x="20" y="20" width="200" height="60" rx="8"/></svg></div>',
    },
    markdownDoc: {
      title: 'AI 整理笔记 · 《系统思维入门指南》',
      content: '# AI 整理笔记 · 《系统思维入门指南》\n\n> [!IMPORTANT]\n> 识别变量 → 梳理回路 → 定期复盘。',
    },
    confirmCleanHighlights: true,
    cleanHighlightIds: [hlTest.id, hlRvDup.id],
    enrichHighlights: [
      {
        highlightId: hlDoodle.id,
        appendComment: '[右页手写补全] 在日常知识复盘中建立正负反馈闭环',
        addTags: ['系统思维', '方法论'],
      },
    ],
    todos: [
      {
        title: '每周做一次结构化复盘',
        content: '对照目标与反馈记录微调下一步动作',
        priority: 'high',
      },
    ],
  })) as { result: import('./note-organizer.ts').NoteOrganizeApplyResult }

  assert.ok(applyRes.result.visualChart?.id)
  assert.equal(applyRes.result.essenceDoc?.essenceDocPath, `.reading-space/essence-notes/${book.id}.md`)
  assert.deepEqual(applyRes.result.cleanedHighlightIds.sort(), [hlTest.id, hlRvDup.id].sort())
  assert.deepEqual(applyRes.result.enrichedHighlightIds, [hlDoodle.id])
  assert.equal(applyRes.result.createdTodoIds.length, 1)

  // Attached organized doc MUST NOT clutter the main archive shelf with a duplicate card
  const archivesAfter = await store.listArchives()
  assert.equal(archivesAfter.filter((a) => a.title.includes('系统思维入门指南')).length, 1)
  const updatedBook = archivesAfter.find((a) => a.id === book.id)!
  assert.equal(updatedBook.essenceDocPath, `.reading-space/essence-notes/${book.id}.md`)
  assert.equal(updatedBook.essenceVisualChartId, applyRes.result.visualChart!.id)

  // Reader seamlessly loads `essence:<archiveId>` with bidirectional deep-link metadata
  const essenceDocRead = await store.readDocument(`essence:${book.id}`)
  assert.equal(essenceDocRead.isEssenceDoc, true)
  assert.equal(essenceDocRead.sourceArchiveId, book.id)
  assert.equal(essenceDocRead.sourceArchiveTitle, book.title)
  assert.equal(essenceDocRead.sourceEssenceVisualChartId, applyRes.result.visualChart!.id)
  assert.match(essenceDocRead.content, /识别变量/)

  // Visual chart stored with `kind: 'essence'` and `linkedArchiveId`
  const charts = await store.listVisualCharts()
  const savedEssenceChart = charts.find((c) => c.id === applyRes.result.visualChart!.id)
  assert.equal(savedEssenceChart?.kind, 'essence')
  assert.equal(savedEssenceChart?.linkedArchiveId, book.id)

  // Enriched doodle card received comment and deduplicated tags; cleaned cards removed
  const remainingHighlights = await store.getAllHighlights()
  assert.equal(remainingHighlights.some((h) => h.id === hlTest.id), false)
  const enrichedDoodle = remainingHighlights.find((h) => h.id === hlDoodle.id)!
  assert.ok(enrichedDoodle.comments?.some((c) => c.content.includes('在日常知识复盘中建立正负反馈闭环')))
  assert.ok(enrichedDoodle.tags?.includes('系统思维'))

  // UI store deep-links & operation catalog search
  const ui = new ReadingSpaceUiStore()
  ui.navigateToEssenceDoc(book.id)
  assert.equal(ui.getSnapshot().activeSpace, 'reader')
  assert.equal(ui.getSnapshot().readerTarget, `essence:${book.id}`)
  ui.navigateToSettings('ai', { focusSection: 'note-organizer' })
  assert.equal(ui.getSnapshot().settingsTarget?.focusSection, 'note-organizer')
  assert.ok(
    searchChatOperations('标注符号库').some(({ entries }) => entries.some((entry) => entry.id === 'note-organizer')),
  )

  // Full library .zip backup & restore preserves attached organized doc and visual board
  const exported = await store.exportFullLibraryArchiveZip()
  const restoreDir = await mkdtemp(join(tmpdir(), 'rs-note-organizer-restore-'))
  t.after(() => rm(restoreDir, { recursive: true, force: true }))
  const restoredStore = new ReadingSpaceVaultStore(restoreDir, { allowStandaloneSeed: false })
  await restoredStore.importFullLibraryArchiveZip(exported.zipBytes, { mode: 'replace' })
  const restoredDoc = await restoredStore.readDocument(`essence:${book.id}`)
  assert.equal(restoredDoc.isEssenceDoc, true)
  assert.match(restoredDoc.content, /识别变量/)
  assert.ok((await restoredStore.listVisualCharts()).some((c) => c.kind === 'essence' && c.linkedArchiveId === book.id))

  // External Obsidian safety boundary rejects writing or deleting organized docs
  const obsStore = new ReadingSpaceVaultStore(obsDir, { allowStandaloneSeed: false })
  await assert.rejects(() => obsStore.saveArchiveEssenceNote(book.id, '# test'), /Obsidian/)
  await assert.rejects(() => obsStore.deleteArchiveEssenceNote(book.id), /Obsidian/)

  // Guard: bundled note organizer defaults & starter presets stay minimal and generic
  assert.deepEqual(
    ANNOTATION_SYMBOL_PRESETS.map((p) => p.id),
    ['ebook-minimal', 'paper-general', 'academic-6'],
  )
  assert.equal(DEFAULT_ANNOTATION_SYMBOLS.length, 4)
  assert.ok(ANNOTATION_SYMBOL_PRESETS.every((p) => p.symbols.length <= 6))

  // Guard: every `type: 'object'` in `src/host/tools.ts` MUST explicitly declare `additionalProperties: true | false`
  // so DSH's strict `defineTool` JSON Schema validator never throws and rolls back all `rs_*` tools.
  const toolsSource = await readFile(new URL('../host/tools.ts', import.meta.url), 'utf8')
  const objectMatches = [...toolsSource.matchAll(/type:\s*['"]object['"]/g)]
  assert.ok(objectMatches.length >= 15, 'Expected at least 15 object schemas in src/host/tools.ts')
  for (const m of objectMatches) {
    const start = m.index ?? 0
    const windowSlice = toolsSource.slice(start, start + 200)
    assert.match(
      windowSlice,
      /additionalProperties:\s*(true|false)/,
      `Every object JSON schema in src/host/tools.ts must explicitly declare additionalProperties (near offset ${start})`,
    )
  }
  assert.equal(
    isReadingSpaceToolEnabled('rs_propose_note_organizer_config', normalizeChatIntegration({ toolsEnabled: true, panelsEnabled: true })),
    true,
  )
  assert.equal(
    isReadingSpaceToolEnabled('rs_propose_note_organizer_config', normalizeChatIntegration({ toolsEnabled: true, panelsEnabled: false })),
    false,
  )
  assert.equal(
    isReadingSpaceToolEnabled('rs_update_note_organizer_config', normalizeChatIntegration({ toolsEnabled: true, panelsEnabled: false })),
    true,
  )
})

test('Lookup marks decouple underline trace from vocab book, default prefs stay opt-in, and toolbar delete icons are wired', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rs-lookup-vocab-decouple-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const config = new ReadingSpaceConfigManager({ standaloneLibraryPath: dir })
  const store = config.getStore()
  await store.initialize()
  const bridge = new StandaloneBridgeController(config)

  // 1. Default trace-only lookup (`inVocabBook: false`) stays in doc lookup marks but stays out of vocab overview
  const traceOnly = await store.upsertLookupMark({
    filePath: 'book.md',
    term: 'serendipity',
    brief: '意外发现珍奇事物的运气',
    inVocabBook: false,
  })
  assert.equal(traceOnly.inVocabBook, false)

  // 2. Legacy/default mark without explicit `inVocabBook` remains treated as enrolled (`!== false`)
  const legacyEnrolled = await store.upsertLookupMark({
    filePath: 'book.md',
    term: 'heuristic',
    brief: '启发式方法',
  })
  assert.equal(legacyEnrolled.inVocabBook, undefined)

  // 3. Explicit enrolled mark (`inVocabBook: true`)
  const explicitEnrolled = await store.upsertLookupMark({
    filePath: 'book.md',
    term: 'epistemology',
    brief: '认识论',
    inVocabBook: true,
  })
  assert.equal(explicitEnrolled.inVocabBook, true)

  const allMarks = await store.listLookupMarks('book.md')
  assert.equal(allMarks.length, 3)
  const overviewBefore = await store.getOverview(bridge.getStatus())
  assert.equal(overviewBefore.totalLookupMarks, 2)
  assert.equal(overviewBefore.dueLookupMarks, 2)

  // 4. Updating definition without `inVocabBook` preserves prior `false` state
  const refreshedTrace = await store.upsertLookupMark({
    id: traceOnly.id,
    filePath: 'book.md',
    term: 'serendipity',
    brief: '意外发现珍奇事物的运气（更新释义）',
  })
  assert.equal(refreshedTrace.inVocabBook, false)

  // 5. Reversible enrollment toggle: false -> true -> false keeps lookup mark intact
  const promoted = await store.upsertLookupMark({
    id: traceOnly.id,
    filePath: 'book.md',
    term: 'serendipity',
    brief: refreshedTrace.brief,
    inVocabBook: true,
  })
  assert.equal(promoted.inVocabBook, true)
  assert.equal((await store.getOverview(bridge.getStatus())).totalLookupMarks, 3)

  const demoted = await store.upsertLookupMark({
    id: traceOnly.id,
    filePath: 'book.md',
    term: 'serendipity',
    brief: refreshedTrace.brief,
    inVocabBook: false,
  })
  assert.equal(demoted.inVocabBook, false)
  assert.equal((await store.listLookupMarks('book.md')).length, 3)
  assert.equal((await store.getOverview(bridge.getStatus())).totalLookupMarks, 2)

  // 6. UI store defaults & undo banner / active lookup mark sync
  const ui = new ReadingSpaceUiStore()
  assert.equal(ui.getSnapshot().readerPrefs.autoUnderlineOnLookup, true)
  assert.equal(ui.getSnapshot().readerPrefs.autoAddLookupToVocabBook, false)
  ui.setActiveQueryLookupMark(demoted)
  assert.equal(ui.getSnapshot().activeQueryLookupMark?.id, demoted.id)
  ui.showLookupUndoBanner('已删除查词「serendipity」', [demoted], 'book.md')
  assert.equal(ui.getSnapshot().lookupUndoBanner?.records.length, 1)
  ui.dismissLookupUndoBanner()
  assert.equal(ui.getSnapshot().lookupUndoBanner, null)

  // 7. Static source checks for new icons, flat delete actions, overlap dropdown & plain-Chinese copy
  const iconsSrc = await readFile(new URL('../client/icons.tsx', import.meta.url), 'utf8')
  assert.match(iconsSrc, /highlighterSlash:\s*\{\s*lucide:\s*HighlighterSlash/)
  assert.match(iconsSrc, /dictBookDelete:\s*\{\s*lucide:\s*DictBookDelete/)
  const toolbarSrc = await readFile(new URL('../client/reader/SelectionToolbar.tsx', import.meta.url), 'utf8')
  assert.ok(toolbarSrc.includes('icon="highlighterSlash"'))
  assert.ok(toolbarSrc.includes('icon="dictBookDelete"'))
  assert.ok(toolbarSrc.includes('reader.selection.deleteAllLabel'))
  assert.equal(zhCN.reader.selection.deleteAllLabel, '全部删除（标画 + 查词）')
  const querySrc = await readFile(new URL('../client/reader/QuickQueryFloatingWindow.tsx', import.meta.url), 'utf8')
  assert.ok(querySrc.includes('reader.quickQuery.autoVocabLabel'))
  assert.equal(zhCN.reader.quickQuery.autoVocabLabel, '自动加入生词本')
  assert.ok(querySrc.includes('reader.quickQuery.removedVocabToast'))
  assert.equal(zhCN.reader.quickQuery.removedVocabToast, '已移出生词本（保留查词虚线）')

  // 8. Global toolbar visibility overview & resetAllToolbars
  ui.toggleToolbarItem('selection-toolbar', 'copy')
  ui.toggleToolbarItem('reader-toolbar', 'bilingual')
  assert.deepEqual(ui.getSnapshot().toolbarHiddenItems['selection-toolbar'], ['copy'])
  assert.deepEqual(ui.getSnapshot().toolbarHiddenItems['reader-toolbar'], ['bilingual'])
  ui.resetAllToolbars()
  assert.deepEqual(ui.getSnapshot().toolbarHiddenItems, {})
  assert.equal(ui.getSnapshot().selectionToolbarRows, 'auto')
  const customizerSrc = await readFile(new URL('../client/ToolbarCustomizer.tsx', import.meta.url), 'utf8')
  assert.ok(customizerSrc.includes('ToolbarVisibilityOverviewPanel'))
  assert.ok(customizerSrc.includes('workbench.toolbars.overviewTitle'))
  assert.equal(zhCN.workbench.toolbars.overviewTitle, '全局工具栏显隐总览')
  const settingsSrc = await readFile(new URL('../client/spaces/MindAndSettingsViews.tsx', import.meta.url), 'utf8')
  assert.ok(settingsSrc.includes('<ToolbarVisibilityOverviewPanel'))
})
