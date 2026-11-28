import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { zipSync, strToU8 } from 'fflate'
import { normalizePluginConfig } from '../client/api.ts'
import { ReadingSpaceUiStore } from '../client/state.ts'
import { handleInternalPanelApi, StandaloneBridgeController } from '../host/bridge-server.ts'
import { ReadingSpaceConfigManager } from '../host/config-manager.ts'
import { handleBundledAssetRoute } from '../host/raw-routes.ts'
import { normalizeHighlightColor, parseWeReadExportText, ReadingSpaceVaultStore } from './vault-store.ts'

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

    // LookupMark CRUD
    const lm = await store.upsertLookupMark({
      filePath: imported.notePath,
      archiveId: imported.id,
      term: 'Active synthesis',
      brief: '主动综合：用自己的问题树重组作者论据',
      chapterIndex: 0,
    })
    const marks = await store.listLookupMarks(imported.notePath)
    assert.equal(marks.length, 1)
    assert.equal(marks[0].id, lm.id)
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

test('handleBundledAssetRoute serves pdf.min.mjs and pdf.worker.min.mjs with HTTP 200', async () => {
  for (const assetName of ['pdf.min.mjs', 'pdf.worker.min.mjs', 'readingspace-companion.md']) {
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
      navTabOrder: ['reader', 'highlights', 'mind', 'home'],
      hiddenNavTabs: ['data', 'settings'],
      toolbarHiddenItems: { 'selection-toolbar': ['copy', 'speak'] },
      defaultMindCardStyle: 'filled-pill',
      aiPrompts: { quoteFollowUpPrefix: '' },
      integrations: { didaAutoSync: true, didaSyncUpdates: true, didaSyncDelete: true },
    })
    assert.equal(savedCfg.navTabOrder?.[0], 'reader')
    assert.equal(savedCfg.navTabOrder?.length, 9)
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
