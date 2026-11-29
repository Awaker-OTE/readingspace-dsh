import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { MAX_CHAT_PDF_BYTES } from '../../core/chat-actions.ts'
import { isChatOperationMenuRequest } from '../../core/chat-shortcuts.ts'
import type { ArchiveItem, GlobalSearchResult, OnlineDictionarySourceId, OptimizedHighlight, QuickNoteRecord, ReadingSpaceOverview, ReadingStatus } from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { downloadBookNotes, downloadReadingSpaceFile, importLocalArchive, parseArchiveTags } from '../document-transfer.ts'
import { DailyReadingGoalsWidget, HomeFlashcardMiniWidget, PomodoroBoardWidget, PomodoroClockWidget } from '../spaces/VocabDeckAndHomeWidgets.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from '../state.ts'
import { ActionButton, type ButtonStyle } from './ChatOperationCatalog.tsx'
import type { ChatInlineOperation } from './chat-operation-catalog.ts'
import { extractTurnsFromChatSnapshot } from './chat-snapshot-parser.ts'

export interface CatalogPanelContext {
  uiStore: ReadingSpaceUiStore
  sessionId: string
  turnNumber: number
  openWorkspace: () => void
  insertArchive?: (archive: ArchiveItem) => void
  fillPrompt?: (text: string) => boolean | void
  getChatSnapshot?: () => unknown
  replyActions?: (turnNumber: number) => ReactNode
}

const ACTIONS = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const
const READING_STATUS: Record<ReadingStatus, string> = { unread: '待读', reading: '在读', finished: '已读' }

function useOperation<T>() {
  const [result, setResult] = useState<T>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const run = useCallback(async (operation: () => T | Promise<T>) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    setResult(undefined)
    try {
      const value = await operation()
      setResult(value)
      return value
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }, [])
  function clear() {
    if (pending.current) return
    setResult(undefined)
    setError('')
  }
  return { result, busy, error, run, clear }
}

function OperationFeedback({ busy, error, result }: { busy: boolean; error: string; result?: ReactNode }) {
  if (busy) return <span role="status">处理中…</span>
  if (error) return <span role="alert">{error}</span>
  return result ? <div role="status" style={ACTIONS}>{result}</div> : null
}

const TEXT_FORMS = {
  'local-file': { button: '导入文件', title: '书名（可选）', tags: true },
  'web-import': { button: '抓取并入库', title: '书名（可选）', tags: true },
  'new-book': { button: '保存书稿', title: '书名', content: '正文', tags: true },
  'note-new': { button: '保存闪念', title: '标题（可选）', content: '闪念内容', tags: true },
  'todo-new': { button: '保存待办', title: '待办标题', content: '补充说明（可选）', tags: true },
  'synapse-new': { button: '加入速记板', title: '标题（可选）', content: '速记内容', tags: true },
  'mind-new': { button: '新建导图', title: '导图名称' },
  'mind-generate': { button: '生成并保存导图', title: '导图名称', content: '用于提炼的文字' },
  'speak-text': { button: '开始朗读', title: '朗读标题（可选）', content: '要朗读的文字' },
  'report-draft': { button: '填入对话输入框', title: '问题标题', content: '复现步骤' },
} as const

type TextAction = keyof typeof TEXT_FORMS

interface ActionResult {
  message: string
  open?: () => void
  openLabel?: string
}

function localActionId(): string {
  return typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function TextOperation({ kind, context, ui }: { kind: TextAction; context: CatalogPanelContext; ui: ReadingSpaceUiState }) {
  const definition = TEXT_FORMS[kind]
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tagInput, setTags] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<File>()
  const [dueDate, setDue] = useState('')
  const [actual, setActual] = useState('')
  const [expected, setExpected] = useState('')
  const [id, setId] = useState(localActionId)
  const { uiStore, openWorkspace, fillPrompt } = context
  const task = useOperation<ActionResult>()
  const heading = title.trim()
  const text = content.trim()
  const titleRequired = !definition.title.includes('可选')
  const contentRequired = 'content' in definition && !definition.content.includes('可选')
  const ready = (!titleRequired || Boolean(heading)) && (!contentRequired || Boolean(text)) &&
    (kind !== 'local-file' || Boolean(file)) && (kind !== 'web-import' || Boolean(url.trim()))
  const saved = Boolean(task.result) && kind !== 'speak-text' && kind !== 'report-draft'

  function startNext() {
    setTitle('')
    setContent('')
    setTags('')
    setUrl('')
    setFile(undefined)
    setDue('')
    setId(localActionId())
    task.clear()
  }

  function openBook(archive: ArchiveItem): ActionResult {
    uiStore.bumpRefresh()
    return { message: `已入库《${archive.title}》`, openLabel: '打开阅读器', open: () => uiStore.openReaderInMiniPanel(archive.id, undefined, { fromChat: true }) }
  }

  function openMind(map: { id: string; title: string }): ActionResult {
    uiStore.bumpRefresh()
    return { message: `已保存《${map.title}》`, openLabel: '打开导图', open: () => { uiStore.navigateToMindMap(map.id); openWorkspace() } }
  }

  async function perform(): Promise<ActionResult> {
    const tags = parseArchiveTags(tagInput)
    switch (kind) {
      case 'local-file': {
        if (!file || !file.size || !/\.(pdf|epub|md|markdown|txt|html?)$/i.test(file.name)) throw new Error('请选择 PDF、EPUB、Markdown、TXT 或 HTML 文件')
        if (file.size > MAX_CHAT_PDF_BYTES) throw new Error('请选择 128 MiB 以内的文件')
        const result = await importLocalArchive(file, tags, heading || undefined)
        if ('weReadText' in result) return {
          message: '已识别为微信读书笔记。', openLabel: '打开文本导入', open: () => {
            uiStore.openArchiveImportModal('weread', { tab: 'paste', text: result.weReadText })
            openWorkspace()
          },
        }
        if (!result.archive) throw new Error('没有收到入库结果')
        return openBook(result.archive)
      }
      case 'web-import':
        return openBook((await rsApi.importUrl(url.trim(), heading || undefined, tags)).archive)
      case 'new-book':
        return openBook((await rsApi.createArchive({ id: `chat-book-${id}`, title: heading, content: text, itemType: 'markdown', tags })).archive)
      case 'note-new':
      case 'todo-new': {
        const noteKind = kind === 'todo-new' ? 'todo' : 'note'
        const dueAt = dueDate ? Date.parse(dueDate) : undefined
        if (dueAt !== undefined && !(dueAt > Date.now())) throw new Error('请选择未来的待办时间')
        const noteTitle = heading || text.slice(0, 40)
        const saved = await rsApi.upsertQuickNote({ clientNoteId: `chat-${noteKind}-${id}`, kind: noteKind, title: noteTitle, content: text || noteTitle, dueAt, tags })
        uiStore.bumpRefresh()
        return { message: `已保存「${noteTitle}」`, openLabel: '打开条目', open: () => { uiStore.navigateToQuickNote(saved.clientNoteId, noteKind); openWorkspace() } }
      }
      case 'synapse-new':
        await rsApi.upsertSynapse({ id: `chat-${id}`, title: heading || text.slice(0, 40), content: text, tags, selected: true })
        uiStore.bumpRefresh()
        return { message: '已加入速记板', openLabel: '打开速记板', open: () => uiStore.openMiniPanel('synapse') }
      case 'mind-new':
        return openMind((await rsApi.saveMindMap({ id: `chat-map-${id}`, title: heading, root: { id: 'root', text: heading, children: [] } })).mindMap)
      case 'mind-generate':
        return openMind((await rsApi.autoGenerateMindMap({ title: heading, sourceText: text, scopeLabel: '对话面板', modelOverride: ui.mindMapModelOverride })).mindMap)
      case 'speak-text':
        uiStore.playTrackNow({ id: `chat-tts-${id}`, title: heading || '对话文字朗读', sourceTitle: 'ReadingSpace 对话', text })
        return { message: '已将文字交给播放器', openLabel: '打开播放队列', open: () => uiStore.openMiniPanel('audio') }
      case 'report-draft': {
        if (!fillPrompt) throw new Error('当前会话的输入框不可用')
        if (fillPrompt(`## ${heading}\n\n运行端与插件版本：\n\n复现步骤：\n${text}\n\n实际结果：${actual.trim()}\n\n预期结果：${expected.trim()}\n\n截图或报错：`) === false) throw new Error('当前对话无法填入问题记录')
        return { message: '已填入问题记录草稿' }
      }
    }
  }

  return (
    <form className="rs-chat-lookup" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (ready && !saved) void task.run(perform) }}>
      <fieldset className="rs-chat-lookup rs-chat-form-fields" disabled={task.busy || saved}>
        {kind === 'local-file' && <label className="rs-chat-field">本地文件<input key={id} className="rs-input" type="file"
          aria-label="选择本地文献" accept=".pdf,.epub,.md,.markdown,.txt,.html,.htm" onChange={(event) => setFile(event.target.files?.[0])} /></label>}
        {kind === 'web-import' && <label className="rs-chat-field">网址或分享链接<input className="rs-input" value={url} maxLength={4000}
          onChange={(event) => setUrl(event.target.value)} /></label>}
        <label className="rs-chat-field">{definition.title}<input className="rs-input" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} /></label>
        {'content' in definition && <label className="rs-chat-field">{definition.content}<textarea className="rs-input" rows={4} value={content}
          onChange={(event) => setContent(event.target.value)} /></label>}
        {'tags' in definition && <label className="rs-chat-field">标签（可选）<input className="rs-input" value={tagInput} onChange={(event) => setTags(event.target.value)} /></label>}
        {kind === 'todo-new' && <label className="rs-chat-field">提醒时间（可选）<input className="rs-input" type="datetime-local" value={dueDate} onChange={(event) => setDue(event.target.value)} /></label>}
        {kind === 'report-draft' && <>
          <label className="rs-chat-field">实际结果<input className="rs-input" value={actual} onChange={(event) => setActual(event.target.value)} /></label>
          <label className="rs-chat-field">预期结果<input className="rs-input" value={expected} onChange={(event) => setExpected(event.target.value)} /></label>
        </>}
        <div style={ACTIONS}><ActionButton ui={ui} label={definition.button} icon={kind === 'speak-text' ? 'volume' : 'check'} submit disabled={!ready || task.busy || saved} /></div>
      </fieldset>
      <OperationFeedback {...task} result={task.result && <>
        <span>{task.result.message}</span>
        {task.result.open && task.result.openLabel && <ActionButton ui={ui} label={task.result.openLabel} icon="arrowUpRight" onClick={task.result.open} />}
        {saved && <ActionButton ui={ui} label="继续添加" icon="plus" onClick={startNext} />}
      </>} />
    </form>
  )
}

function CatalogSearch<T>({ ui, label, load, results }: {
  ui: ButtonStyle
  label: string
  load: (query: string) => Promise<T>
  results: (data: T) => ReactNode
}) {
  const [query, setQuery] = useState('')
  const task = useOperation<T>()
  return <div className="rs-chat-lookup">
    <form className="rs-chat-lookup-search" onSubmit={(event) => { event.preventDefault(); if (query.trim()) void task.run(() => load(query.trim())) }}>
      <input type="search" aria-label={label} className="rs-input" placeholder={label} maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} />
      <ActionButton ui={ui} label="查找" icon="search" submit disabled={task.busy || !query.trim()} />
    </form>
    <OperationFeedback busy={task.busy} error={task.error} />
    {task.result !== undefined && results(task.result)}
  </div>
}

const BOOK_ACTIONS = {
  'book-reader': '打开阅读器',
  'pdf-page': '打开指定页',
  'book-status': '保存阅读状态',
  'book-tags': '保存标签',
  'book-highlights': '打开本书摘录',
  'book-notes': '导出 Markdown 笔记',
  'book-reference': '引用到当前对话',
} as const

type BookAction = keyof typeof BOOK_ACTIONS
type BookChanges = Partial<Pick<ArchiveItem, 'readingStatus' | 'tags'>>

function BookPicker({ kind, context, ui }: { kind: BookAction; context: CatalogPanelContext; ui: ReadingSpaceUiState }) {
  const [selected, setSelected] = useState<ArchiveItem>()
  const [changesById, setChangesById] = useState<Record<string, BookChanges>>({})
  return <div className="rs-chat-lookup">
    <CatalogSearch ui={ui} label="搜索文献" load={async (query) => {
      setSelected(undefined)
      setChangesById({})
      return (await rsApi.listArchives({ query, itemType: kind === 'pdf-page' ? 'pdf' : undefined })).archives
    }} results={(items) => items.length ? (
      <div className="rs-chat-lookup-list" aria-label="匹配文献">
        {items.slice(0, 12).map((item) => {
          const book = { ...item, ...changesById[item.id] }
          return (
            <div className="rs-chat-lookup-row" key={book.id}>
              <div><strong>{book.title}</strong><div className="rs-chat-result-meta">{[book.author, READING_STATUS[book.readingStatus], book.itemType.toUpperCase()].filter(Boolean).join(' · ')}</div></div>
              <ActionButton ui={ui} label="选择文献" icon="check" pressed={selected?.id === book.id} onClick={() => setSelected(book)} />
            </div>
          )
        })}
      </div>
    ) : <span role="status">没有匹配的文献。</span>} />
    {selected && <BookActionForm key={selected.id} book={{ ...selected, ...changesById[selected.id] }} kind={kind} context={context} ui={ui}
      onUpdate={(patch) => setChangesById((current) => ({ ...current, [selected.id]: { ...current[selected.id], ...patch } }))} />}
  </div>
}

function BookActionForm({ kind, book, context, ui, onUpdate }: { kind: BookAction; book: ArchiveItem; context: CatalogPanelContext; ui: ReadingSpaceUiState; onUpdate: (patch: BookChanges) => void }) {
  const task = useOperation<string>()
  const { uiStore, openWorkspace, insertArchive } = context
  const [page, setPage] = useState('1')
  const [status, setStatus] = useState(book.readingStatus)
  const [addTags, setAddTags] = useState('')
  const [removeTags, setRemoveTags] = useState('')
  const pageNumber = Number(page)
  const validPage = Number.isSafeInteger(pageNumber) && pageNumber >= 1

  async function perform(): Promise<string> {
    switch (kind) {
      case 'book-reader':
        uiStore.navigateToReader(book.id)
        openWorkspace()
        return ''
      case 'pdf-page':
        uiStore.openReaderInMiniPanel(book.id, undefined, { pageNumber, fromChat: true })
        return ''
      case 'book-highlights':
        uiStore.navigateToBookHighlights(book.id)
        openWorkspace()
        return ''
      case 'book-reference':
        if (!insertArchive) throw new Error('当前会话不可插入文献引用')
        insertArchive(book)
        return ''
      case 'book-notes':
        return `已导出 ${downloadBookNotes(await rsApi.readDocument(book.id), ui.colorLabels)}`
      case 'book-status': {
        const result = await rsApi.batchUpdateArchivesStatus([book.id], status)
        if (!result.updatedCount) throw new Error('文献已不可用，请重新查找')
        onUpdate({ readingStatus: status })
        uiStore.bumpRefresh()
        return `已设为${READING_STATUS[status]}`
      }
      case 'book-tags': {
        const add = parseArchiveTags(addTags)
        const remove = parseArchiveTags(removeTags)
        if (add.some((tag) => remove.includes(tag))) throw new Error('同一个标签请只填写新增或移除')
        if ([...add, ...remove].some((tag) => tag.length > 80)) throw new Error('标签长度最多为 80 个字符')
        const result = await rsApi.updateArchiveTags([book.id], { add, remove })
        if (!result.updatedCount) return '标签已是所选状态'
        onUpdate({ tags: [...new Set([...book.tags, ...add])].filter((tag) => !remove.includes(tag)) })
        setAddTags('')
        setRemoveTags('')
        uiStore.bumpRefresh()
        return '已更新文献标签'
      }
    }
  }

  return <form className="rs-chat-lookup" onSubmit={(event) => { event.preventDefault(); void task.run(perform) }}>
    <div>《{book.title}》</div>
    {kind === 'pdf-page' && <label className="rs-chat-field">PDF 页码<input className="rs-input" type="number" min={1} step={1} value={page} onChange={(event) => setPage(event.target.value)} /></label>}
    {kind === 'book-status' && <label className="rs-chat-field">阅读状态<select className="rs-input" value={status} onChange={(event) => setStatus(event.target.value as ReadingStatus)}>
      {Object.entries(READING_STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>}
    {kind === 'book-tags' && <>
      {book.tags.length > 0 && <span className="rs-chat-result-meta">{book.tags.map((tag) => `#${tag}`).join(' ')}</span>}
      <label className="rs-chat-field">新增标签<input className="rs-input" value={addTags} onChange={(event) => setAddTags(event.target.value)} /></label>
      <label className="rs-chat-field">移除标签<input className="rs-input" value={removeTags} onChange={(event) => setRemoveTags(event.target.value)} /></label>
    </>}
    <div style={ACTIONS}><ActionButton ui={ui} label={BOOK_ACTIONS[kind]} icon={kind === 'book-notes' ? 'download' : 'check'} submit
      disabled={task.busy || (kind === 'pdf-page' && !validPage) || (kind === 'book-tags' && !addTags.trim() && !removeTags.trim())} /></div>
    <OperationFeedback {...task} />
  </form>
}

function HighlightResult({ item, context, ui }: { item: OptimizedHighlight; context: CatalogPanelContext; ui: ButtonStyle }) {
  const task = useOperation<string>()
  const { uiStore, openWorkspace } = context
  const title = item.cardTitle || item.sourceTitle || '摘录'
  const page = item.pageNumber ?? item.meta?.pageStart
  const source = [item.sourceTitle, item.meta?.chapterTitle || (page ? `第 ${page} 页` : '')].filter(Boolean).join(' · ')
  return <div className="rs-chat-search-hit">
    <div className="rs-chat-result-meta">{source}</div>
    <div className="rs-chat-result-text">{item.content}</div>
    <div style={ACTIONS}>
      <ActionButton ui={ui} label="打开出处" icon="reader" onClick={() => uiStore.openReaderInMiniPanel(item.archiveId || item.filePath, item.content, { fromChat: true, pageNumber: item.archiveId ? page : undefined })} />
      <ActionButton ui={ui} label="编辑摘录" icon="pencil" onClick={() => { uiStore.navigateToHighlights({ subView: 'cards', archiveId: item.archiveId ?? null, focusHighlightId: item.id, tagFilter: '' }); openWorkspace() }} />
      <ActionButton ui={ui} label="入速记板" icon="synapse" disabled={task.busy} onClick={() => void task.run(async () => {
        await rsApi.upsertSynapse({ id: `chat-highlight-${item.id}`, title, content: item.content, sourceRef: `highlight:${item.id}`, sourceTitle: item.sourceTitle, tags: item.tags, selected: true })
        uiStore.bumpRefresh()
        return '已加入速记板'
      })} />
      <ActionButton ui={ui} label="加入闪卡" icon="vocab" disabled={task.busy} onClick={() => void task.run(async () => {
        await rsApi.enrollHighlightAsFlashcard(item.id)
        uiStore.bumpRefresh()
        return '已加入闪卡'
      })} />
    </div>
    <OperationFeedback {...task} />
  </div>
}

function KnowledgeLookup({ kind, ui, context }: { kind: 'global-search' | 'highlight-search' | 'mind-search'; ui: ButtonStyle; context: CatalogPanelContext }) {
  const { uiStore, openWorkspace } = context
  const label = kind === 'highlight-search' ? '搜索摘录' : kind === 'mind-search' ? '搜索导图或节点' : '搜索 ReadingSpace 资料'
  async function load(query: string): Promise<GlobalSearchResult> {
    if (kind === 'highlight-search') {
      const { highlights } = await rsApi.listHighlights({ query, limit: 12 })
      return { query, archives: [], highlights, quickNotes: [], mindMaps: [] }
    }
    if (kind === 'mind-search') {
      const [matches, { mindMaps }] = await Promise.all([rsApi.globalSearch(query), rsApi.listMindMaps()])
      const titles = mindMaps.filter((map) => map.title.toLowerCase().includes(query.toLowerCase()))
        .map((map) => ({ docId: map.id, docTitle: map.title, nodeId: map.root.id, nodeText: map.title }))
      const exact = new Set(titles.map(({ docId, nodeId }) => `${docId}:${nodeId}`))
      return { query, archives: [], highlights: [], quickNotes: [], mindMaps: [...titles, ...matches.mindMaps.filter(({ docId, nodeId }) => !exact.has(`${docId}:${nodeId}`))] }
    }
    return rsApi.globalSearch(query)
  }

  return <CatalogSearch ui={ui} label={label} load={load} results={(result) => (
    <div className="rs-chat-lookup-list" aria-label="检索结果">
      {!result.archives.length && !result.highlights.length && !result.quickNotes.length && !result.mindMaps.length && <span role="status">没有匹配的资料。</span>}
      {result.archives.slice(0, 8).map((book) => (
        <div key={book.id} className="rs-chat-lookup-row"><div><strong>{book.title}</strong><div className="rs-chat-result-meta">藏书文献</div></div>
          <ActionButton ui={ui} label="打开阅读器" icon="reader" onClick={() => uiStore.openReaderInMiniPanel(book.id, undefined, { fromChat: true })} />
        </div>
      ))}
      {result.highlights.slice(0, 10).map((item) => <HighlightResult key={item.id} item={item} ui={ui} context={context} />)}
      {result.quickNotes.slice(0, 8).map((note) => (
        <div key={note.clientNoteId} className="rs-chat-lookup-row"><div><strong>{note.title}</strong><div className="rs-chat-result-meta">{note.kind === 'todo' ? '待办' : '闪念'}</div></div>
          <ActionButton ui={ui} label="打开条目" icon="fileText" onClick={() => { uiStore.navigateToQuickNote(note.clientNoteId, note.kind); openWorkspace() }} />
        </div>
      ))}
      {result.mindMaps.slice(0, 10).map((map) => (
        <div key={`${map.docId}:${map.nodeId}`} className="rs-chat-lookup-row"><div><strong>{map.docTitle}</strong><div className="rs-chat-result-meta">{map.nodeText}</div></div>
          <ActionButton ui={ui} label="打开导图节点" icon="mind" onClick={() => { uiStore.navigateToMindMap(map.docId, map.nodeId); openWorkspace() }} />
        </div>
      ))}
    </div>
  )} />
}

function NoteList({ todo, ui, context }: { todo: boolean; ui: ReadingSpaceUiState; context: CatalogPanelContext }) {
  const { uiStore, openWorkspace } = context
  const [query, setQuery] = useState('')
  const [includeCompleted, setIncludeCompleted] = useState(false)
  const task = useOperation<QuickNoteRecord[]>()
  const run = task.run
  const load = useCallback(() => run(async () => (await rsApi.listQuickNotes()).quickNotes), [run])
  useEffect(() => { void load() }, [load, ui.refreshTick])
  const needle = query.trim().toLowerCase()
  const items = task.result?.filter((item) => item.kind === (todo ? 'todo' : 'note') &&
    (includeCompleted || !item.completed) && `${item.title} ${item.content}`.toLowerCase().includes(needle)) ?? []
  return <section className="rs-chat-lookup" aria-label={todo ? '阅读待办列表' : '闪念列表'}>
    <input type="search" className="rs-input" aria-label={todo ? '筛选待办' : '筛选闪念'} placeholder={todo ? '筛选待办' : '筛选闪念'} value={query} onChange={(event) => setQuery(event.target.value)} />
    {todo && <label><input type="checkbox" checked={includeCompleted} onChange={(event) => setIncludeCompleted(event.target.checked)} />显示已完成</label>}
    <OperationFeedback busy={task.busy} error={task.error} />
    {task.error && <ActionButton ui={ui} label="重新读取" icon="refresh" onClick={() => void load()} />}
    {task.result && !items.length && <span role="status">{todo ? '没有匹配的阅读待办。' : '没有匹配的闪念。'}</span>}
    {!!items.length && <div className="rs-chat-lookup-list">
      {items.slice(0, 20).map((item) => (
        <div className="rs-chat-search-hit" key={item.clientNoteId}>
          <strong>{item.title}</strong>
          <div className="rs-chat-result-meta">{item.dueAt ? `提醒 ${new Date(item.dueAt).toLocaleString()}` : item.content.slice(0, 180)}</div>
          <div style={ACTIONS}>
            <ActionButton ui={ui} label="打开条目" icon="fileText" onClick={() => { uiStore.navigateToQuickNote(item.clientNoteId, item.kind); openWorkspace() }} />
            {todo && <ActionButton ui={ui} label={item.completed ? '恢复待办' : '标记完成'} icon="checkSquare" disabled={task.busy} onClick={() => void run(async () => {
              const { item: updated } = await rsApi.toggleTodo(item.clientNoteId)
              if (!updated) throw new Error('待办已不存在，请重新读取')
              const { quickNotes } = await rsApi.listQuickNotes()
              uiStore.bumpRefresh()
              return quickNotes
            })} />}
          </div>
        </div>
      ))}
    </div>}
  </section>
}

function DictionaryLookup({ ui }: { ui: ButtonStyle }) {
  const [source, setSource] = useState<'local' | OnlineDictionarySourceId>('local')
  return <section className="rs-chat-lookup" aria-label="词典">
    <label className="rs-chat-field">词典来源<select className="rs-input" value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
      <option value="local">本地资料</option><option value="youdao">有道词典</option><option value="bing">Bing 词典</option>
    </select></label>
    <CatalogSearch key={source} ui={ui} label="查询词语" load={async (term) => {
      if (source === 'local') {
        const hit = await rsApi.lookupTerm(term)
        return { word: hit.term, phonetic: hit.phonetic, definitions: hit.definitions }
      }
      const { result } = await rsApi.lookupOnlineDictionary(term, source)
      if (result.error) throw new Error(result.error)
      return { word: result.word || term, phonetic: result.ipas.join(' / '), definitions: result.senses.flatMap(({ pos, meanings }) => meanings.map((text) => pos ? `${pos} ${text}` : text)) }
    }} results={({ word, phonetic, definitions }) => <div className="rs-chat-search-hit">
      <strong>{word}{phonetic && ` · ${phonetic}`}</strong>
      {definitions.length ? <ul>{definitions.map((definition, index) => <li key={index}>{definition}</li>)}</ul> : <span role="status">没有查到释义。</span>}
    </div>} />
  </section>
}

function OverviewWidget({ kind, context }: { kind: 'pomodoro' | 'reading-goals' | 'focus-history' | 'library-overview'; context: CatalogPanelContext }) {
  const { uiStore } = context
  const refresh = useSyncExternalStore(uiStore.subscribe, () => uiStore.getSnapshot().refreshTick, () => 0)
  const [overview, setOverview] = useState<ReadingSpaceOverview | null>(null)
  const [error, setError] = useState('')
  const refreshOverview = useCallback(async () => {
    setError('')
    try { setOverview((await rsApi.overview()).overview) }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }, [])
  useEffect(() => { void refreshOverview() }, [refreshOverview, refresh])
  if (error) return <span role="alert">{error}</span>
  if (!overview) return <span role="status">正在读取资料…</span>
  if (kind === 'pomodoro') return <PomodoroClockWidget uiStore={uiStore} overview={overview} />
  if (kind === 'reading-goals') return <DailyReadingGoalsWidget uiStore={uiStore} overview={overview} onReloadOverview={refreshOverview} />
  if (kind === 'focus-history') return <PomodoroBoardWidget uiStore={uiStore} overview={overview} onReloadOverview={refreshOverview} />
  return <dl className="rs-chat-library-overview">
    {([
      ['藏书文献', overview.totalArchives], ['正在阅读', overview.readingArchives], ['已读文献', overview.finishedArchives],
      ['摘录卡片', overview.totalHighlights], ['闪念条目', overview.totalQuickNotes], ['未完成待办', overview.pendingTodos],
      ['思维导图', overview.totalMindMaps], ['连续阅读日', overview.streakDays],
    ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

function ReplyLibrary({ context, ui }: { context: CatalogPanelContext; ui: ButtonStyle }) {
  const [selection, setSelection] = useState<number>()
  const [excerpt, setExcerpt] = useState<string>()
  const { uiStore, turnNumber, sessionId, replyActions, getChatSnapshot, fillPrompt, openWorkspace } = context
  const task = useOperation<string>()
  const latest = extractTurnsFromChatSnapshot(getChatSnapshot?.()).filter((turn) => turn.turnNumber < turnNumber && turn.assistantText.trim() &&
    !isChatOperationMenuRequest(turn.userText) && !/^#?rs$/i.test(turn.userText.trim())).slice(-8).reverse()
  const selected = latest.find((turn) => turn.turnNumber === selection) ?? latest[0]
  if (!selected) return <span role="status">这次操作清单之前暂无可处理的回答。</span>
  const label = selected.userText.trim().split('\n')[0]?.slice(0, 48) || selected.assistantText.slice(0, 48)
  const stableSource = `${sessionId}-${selected.turnNumber}`
  return <section className="rs-chat-lookup" aria-label="本会话回答">
    <label className="rs-chat-field">选择回答<select className="rs-input" value={selected.turnNumber} disabled={task.busy} onChange={(event) => {
      setSelection(Number(event.target.value))
      setExcerpt(undefined)
      task.clear()
    }}>
      {latest.map((turn) => <option key={turn.turnNumber} value={turn.turnNumber}>{(turn.userText.trim() || turn.assistantText).split('\n')[0].slice(0, 90)}</option>)}
    </select></label>
    <div className="rs-chat-search-hit rs-chat-result-text">{selected.assistantText.slice(0, 700)}</div>
    {replyActions?.(selected.turnNumber)}
    <div style={ACTIONS}>
      <ActionButton ui={ui} label="保存为摘录卡" icon="highlights" disabled={task.busy} pressed={excerpt !== undefined}
        onClick={() => setExcerpt((value) => value === undefined ? selected.assistantText.slice(0, 1800) : undefined)} />
      {fillPrompt && <ActionButton ui={ui} label="引用这条回答" icon="link" onClick={() => fillPrompt(`引用本会话回答「${label}」\n\n> ${selected.assistantText.slice(0, 5000).replace(/\n/g, '\n> ')}`)} />}
    </div>
    {excerpt !== undefined && <form className="rs-chat-lookup" onSubmit={(event) => { event.preventDefault(); void task.run(async () => {
      const text = excerpt.trim()
      if (!text) throw new Error('请输入要保存的摘录')
      const sourceUrl = `dsh://session/${sessionId}#turn=${selected.turnNumber}`
      const { archive } = await rsApi.createArchive({ id: `arc-chat-source-${stableSource}`, title: `对话原文 · ${label}`, content: selected.assistantText,
        itemType: 'article', sourceUrl, tags: ['DSH对话', '对话摘录'] })
      const { highlight } = await rsApi.upsertHighlight({ id: `hl-chat-reply-${stableSource}`, archiveId: archive.id, filePath: archive.notePath,
        sourceTitle: archive.title, sourceUrl, cardTitle: label, content: text, style: 'highlight', color: 'yellow', tags: ['对话摘录'] })
      uiStore.bumpRefresh()
      return highlight.id
    }) }}>
      <label className="rs-chat-field">要保存的摘录<textarea className="rs-input" rows={5} value={excerpt} maxLength={12000} disabled={task.busy} onChange={(event) => setExcerpt(event.target.value)} /></label>
      <div style={ACTIONS}><ActionButton ui={ui} label="保存摘录" icon="check" submit disabled={task.busy || !excerpt.trim()} /></div>
    </form>}
    <OperationFeedback {...task} result={task.result && <><span>已保存摘录卡</span><ActionButton ui={ui} label="查看摘录卡" icon="highlights" onClick={() => {
      uiStore.navigateToHighlights({ subView: 'cards', archiveId: null, tagFilter: '', focusHighlightId: task.result }); openWorkspace()
    }} /></>} />
  </section>
}

function BackupDownload({ ui }: { ui: ButtonStyle }) {
  const task = useOperation<string>()
  return <div className="rs-chat-lookup">
    <div style={ACTIONS}><ActionButton ui={ui} label="下载全库 ZIP" icon="download" disabled={task.busy} onClick={() => void task.run(async () => {
      const blob = await rsApi.downloadFullLibraryZip()
      downloadReadingSpaceFile(blob, `readingspace-library-${new Date().toISOString().slice(0, 10)}.zip`)
      return '已生成全库备份，查看下载记录。'
    })} /></div>
    <OperationFeedback {...task} />
  </div>
}

export function ChatCatalogPanel({ id, context, ui }: { id: ChatInlineOperation; context: CatalogPanelContext; ui: ReadingSpaceUiState }) {
  if (Object.hasOwn(TEXT_FORMS, id)) return <TextOperation kind={id as TextAction} context={context} ui={ui} />
  if (Object.hasOwn(BOOK_ACTIONS, id)) return <BookPicker kind={id as BookAction} context={context} ui={ui} />
  switch (id) {
    case 'global-search':
    case 'highlight-search':
    case 'mind-search': return <KnowledgeLookup kind={id} context={context} ui={ui} />
    case 'note-list':
    case 'todo-list': return <NoteList todo={id === 'todo-list'} context={context} ui={ui} />
    case 'dictionary': return <DictionaryLookup ui={ui} />
    case 'flashcards': return <HomeFlashcardMiniWidget uiStore={context.uiStore} onOpenDeck={context.openWorkspace} />
    case 'pomodoro':
    case 'reading-goals':
    case 'focus-history':
    case 'library-overview': return <OverviewWidget kind={id} context={context} />
    case 'reply-library': return <ReplyLibrary context={context} ui={ui} />
    case 'backup-zip': return <BackupDownload ui={ui} />
    default: return null
  }
}
