import MarkdownIt from 'markdown-it'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { isChatActionId, isChatActionKind, MAX_CHAT_PDF_BYTES, type ChatAction, type ChatActionChoice, type ChatActionKind, type ChatActionSubmission } from '../../core/chat-actions.ts'
import { getChatMenuTurn, normalizeChatIntegration, type ChatPromptEntry } from '../../core/chat-shortcuts.ts'
import type { ArchiveItem, MindMapNode, TodoRecurrenceRule } from '../../core/types.ts'
import { findGuideSections, readGuideSections } from '../../core/user-guide.ts'
import {
  normalizeVisualChartKind,
  sanitizeVisualWidgetHtml,
  type VisualReplyTurnPayload,
} from '../../core/visual-widget.ts'
import { callReadingSpaceApi, resolveBundledAssetUrl, rsApi, uploadChatPdf } from '../api.ts'
import { RsBtnLabel, RsIcon, type RsIconName } from '../icons.tsx'
import { VisualReplyCard } from '../spaces/VisualChartsView.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from '../state.ts'
import { useResolvedColorScheme } from '../theme.tsx'
import { ActionButton, ChatOperationCatalog, openChatOperationLink, type ButtonStyle } from './ChatOperationCatalog.tsx'
import { ChatCatalogPanel, type CatalogPanelContext } from './ChatCatalogPanels.tsx'
import { chatOperationLabel, QUICK_CHAT_OPERATIONS, type ChatInlineOperation, type ChatOperationEntry } from './chat-operation-catalog.ts'
import { MindMapWritebackAuthCard, type MindMapWritebackProposal } from './MindMapWritebackCard.tsx'

const TURN_KEY = 'readingspace-actions'

interface ActionEvent {
  type: string
  seq: number
  data: {
    turn: number
    meta?: {
      readingSpaceActionId?: unknown
      readingSpaceReply?: unknown
      readingSpaceSource?: { archiveId?: unknown; title?: unknown; page?: unknown }
      readingSpaceVisualWidget?: unknown
      readingSpaceMindMapProposal?: unknown
    }
    message?: { isError?: boolean }
    source?: { kind?: string; readingSpaceMenuTurn?: number }
  }
}

interface TurnAction {
  id: string
  seq: number
}

interface TurnActions {
  turn: number
  actions: readonly TurnAction[]
  menuSeq?: number
  replySeq?: number
  sources: readonly { archiveId: string; title: string; page: number; seq: number }[]
  visualWidgets: readonly VisualReplyTurnPayload[]
  mindMapProposals: readonly MindMapWritebackProposal[]
}

function getMindMapProposal(event: ActionEvent): MindMapWritebackProposal | undefined {
  const raw = event.data.meta?.readingSpaceMindMapProposal
  if (!raw || typeof raw !== 'object') return undefined
  const rec = raw as Record<string, unknown>
  if (typeof rec.id !== 'string' || !rec.id) return undefined
  let rootObj: MindMapNode | undefined
  if (typeof rec.rootJson === 'string' && rec.rootJson) {
    try {
      rootObj = JSON.parse(rec.rootJson) as MindMapNode
    } catch {
      return undefined
    }
  } else if (rec.root && typeof rec.root === 'object') {
    rootObj = rec.root as MindMapNode
  }
  if (!rootObj || typeof rootObj.text !== 'string') return undefined
  const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : rootObj.text
  const defaultMode =
    rec.defaultMode === 'replace' || rec.defaultMode === 'create_new' ? rec.defaultMode : 'append'
  return {
    id: rec.id,
    title,
    targetMindMapId: typeof rec.targetMindMapId === 'string' ? rec.targetMindMapId : undefined,
    targetNodeId: typeof rec.targetNodeId === 'string' ? rec.targetNodeId : undefined,
    linkedArchiveId: typeof rec.linkedArchiveId === 'string' ? rec.linkedArchiveId : undefined,
    defaultMode,
    root: rootObj,
    seq: event.seq,
    createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : 0,
  }
}

function getVisualWidget(event: ActionEvent): VisualReplyTurnPayload | undefined {
  const raw = event.data.meta?.readingSpaceVisualWidget
  if (!raw || typeof raw !== 'object') return undefined
  const rec = raw as Record<string, unknown>
  if (typeof rec.id !== 'string' || !rec.id || typeof rec.widgetCode !== 'string' || !rec.widgetCode) return undefined
  const cleanCode = sanitizeVisualWidgetHtml(rec.widgetCode)
  if (!cleanCode) return undefined
  const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : '可视化回复'
  const summary = typeof rec.summary === 'string' && rec.summary.trim() ? rec.summary.trim() : undefined
  const createdAt = typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) ? rec.createdAt : 0
  return {
    id: rec.id,
    title,
    ...(summary ? { summary } : {}),
    kind: normalizeVisualChartKind(rec.kind),
    widgetCode: cleanCode,
    seq: event.seq,
    createdAt,
  }
}

function getReadingSource(event: ActionEvent): TurnActions['sources'][number] | undefined {
  const source = event.data.meta?.readingSpaceSource
  if (typeof source?.archiveId !== 'string' || !source.archiveId || typeof source.title !== 'string' ||
    typeof source.page !== 'number' || !Number.isSafeInteger(source.page) || source.page < 1) return undefined
  return { archiveId: source.archiveId, title: source.title, page: source.page, seq: event.seq }
}

export const readingSpaceTurnActionDefinition = {
  kind: TURN_KEY,
  match(event: ActionEvent) {
    if (event.type === 'turn/start') return { id: String(event.data.turn), role: 'start' as const }
    if (event.type === 'tool/result' && event.data.message?.isError !== true &&
      (isChatActionId(event.data.meta?.readingSpaceActionId) ||
        event.data.meta?.readingSpaceReply === true ||
        event.data.meta?.readingSpaceVisualWidget !== undefined ||
        event.data.meta?.readingSpaceMindMapProposal !== undefined)) {
      return { id: String(event.data.turn), role: 'update' as const }
    }
    const menuTurn = event.type === 'user/message' ? getChatMenuTurn(event.data.source) : undefined
    if (menuTurn !== undefined) return { id: String(menuTurn), role: 'update' as const }
    return null
  },
  start(_context: unknown, { event }: { event: ActionEvent }): TurnActions {
    return { turn: event.data.turn, actions: [], sources: [], visualWidgets: [], mindMapProposals: [] }
  },
  update({ state }: { state: TurnActions }, { event }: { event: ActionEvent }): TurnActions {
    if (event.type === 'user/message' && getChatMenuTurn(event.data.source) === state.turn) return { ...state, menuSeq: event.seq }
    const visual = getVisualWidget(event)
    if (visual) {
      const visualWidgets = [...state.visualWidgets.filter((item) => item.id !== visual.id), visual]
      return { ...state, visualWidgets }
    }
    const mmProp = getMindMapProposal(event)
    if (mmProp) {
      const mindMapProposals = [...state.mindMapProposals.filter((item) => item.id !== mmProp.id), mmProp]
      return { ...state, mindMapProposals }
    }
    const id = event.data.meta?.readingSpaceActionId
    if (isChatActionId(id)) return { ...state, actions: [...state.actions, { id, seq: event.seq }] }
    if (event.data.meta?.readingSpaceReply !== true) return state
    const source = getReadingSource(event)
    const sources = source ? [...state.sources.filter((item) => item.archiveId !== source.archiveId || item.page !== source.page), source] : state.sources
    return { ...state, sources, replySeq: state.replySeq ?? event.seq }
  },
  buildLocationData({ state }: { state?: TurnActions }, scope: string, previous?: { kind: string; turn: number; key: string; value: unknown }) {
    if (
      scope !== 'turn' ||
      !state ||
      (!state.actions.length &&
        state.menuSeq === undefined &&
        state.replySeq === undefined &&
        !state.visualWidgets.length &&
        !state.mindMapProposals.length)
    ) {
      return null
    }
    if (previous?.kind === 'turn' && previous.turn === state.turn && previous.key === TURN_KEY && previous.value === state) {
      return previous
    }
    return { kind: 'turn', turn: state.turn, key: TURN_KEY, value: state }
  },
}

interface TurnActionOwner {
  turn?: { data?: { get(key: string): unknown }; end?: { seq: number } }
  seq: number
  sessionId?: string
  uiStore: ReadingSpaceUiStore
  openReminder: (id: string) => void
  openWorkspace: () => void
  fillPrompt?: CatalogPanelContext['fillPrompt']
  insertArchive?: CatalogPanelContext['insertArchive']
  getChatSnapshot?: CatalogPanelContext['getChatSnapshot']
  replyActions?: (turnNumber: number) => ReactNode
}

export function ReadingSpaceTurnActions({ turn, seq, sessionId, uiStore, openReminder, openWorkspace, fillPrompt, replyActions, insertArchive, getChatSnapshot }: TurnActionOwner) {
  const uiSnap = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const rawIntegration = uiSnap.chatIntegration
  const settings = normalizeChatIntegration(rawIntegration)
  const panelsVisible = rawIntegration !== null && settings.panelsEnabled === true
  const data = turn?.data?.get(TURN_KEY) as TurnActions | undefined
  const end = turn?.end?.seq ?? seq
  const rawTurnVisuals = data ? data.visualWidgets.filter((w) => w.seq <= end) : []
  const turnVisuals = rawTurnVisuals.filter((w) => !uiStore.isVisualWidgetDismissed(w.id))
  const turnMindProposals = data ? (data.mindMapProposals ?? []).filter((p) => (p.seq ?? 0) <= end) : []

  useEffect(() => {
    if (sessionId && data && turnVisuals.length > 0) {
      uiStore.syncTurnVisualWidgets(sessionId, data.turn, turnVisuals)
    }
  }, [sessionId, data, turnVisuals, uiStore])

  if (!data) return null

  const showInlineTurnTailVisuals =
    settings.visualShowHistory && settings.visualReplyPlacement === 'turn_tail' && turnVisuals.length > 0
  const showRsPanelVisuals =
    panelsVisible && settings.visualShowHistory && settings.visualReplyPlacement === 'rs_panel' && turnVisuals.length > 0
  const showReplyPanel =
    panelsVisible &&
    Boolean(turn?.end) &&
    ((data.replySeq !== undefined && data.replySeq <= end) || showRsPanelVisuals)

  if (!panelsVisible && !showInlineTurnTailVisuals) return null

  const handleDeleteInlineVisual = async (targetId: string) => {
    await uiStore.dismissVisualWidgets(targetId)
  }

  return (
    <>
      {showInlineTurnTailVisuals &&
        turnVisuals.map((vw) => (
          <VisualReplyCard
            key={vw.id}
            uiStore={uiStore}
            widget={{ ...vw, sessionId, turn: data.turn }}
            surface="turn_tail"
            onDeleteSaved={(id) => void handleDeleteInlineVisual(id)}
          />
        ))}
      {panelsVisible &&
        turnMindProposals.map((prop) => (
          <MindMapWritebackAuthCard key={prop.id} uiStore={uiStore} proposal={prop} />
        ))}
      {panelsVisible && data.menuSeq !== undefined && data.menuSeq <= end && sessionId && (
        <ChatOperationMenu key={`${sessionId}:${data.menuSeq}`} menuSeq={data.menuSeq} openReminder={openReminder}
          context={{ sessionId, turnNumber: data.turn, uiStore, openWorkspace, fillPrompt, replyActions, insertArchive, getChatSnapshot }} />
      )}
      {panelsVisible && data.actions.filter((action) => action.seq <= end).map(({ id }) => (
        <ChatActionPanel key={id} id={id} uiStore={uiStore} openReminder={openReminder} />
      ))}
      {showReplyPanel && (
        <ChatReplyPanel uiStore={uiStore} sources={data.sources.filter((source) => source.seq <= end).slice(-3)}>
          {showRsPanelVisuals &&
            turnVisuals.map((vw) => (
              <VisualReplyCard
                key={vw.id}
                uiStore={uiStore}
                widget={{ ...vw, sessionId, turn: data.turn }}
                surface="rs_panel"
                onDeleteSaved={(id) => void handleDeleteInlineVisual(id)}
              />
            ))}
          {replyActions?.(data.turn)}
        </ChatReplyPanel>
      )}
    </>
  )
}

const PROMPT_ICONS = new Map<string, RsIconName>([
  ['recent-excerpts', 'synapse'],
  ['reading-reminder', 'calendar'],
  ['guide', 'reader'],
  ['search-library', 'search'],
])

function ChatCard({ ui, label, title, action, busy, children }: {
  ui: ReadingSpaceUiState
  label: string
  title: ReactNode
  action?: string
  busy?: boolean
  children: ReactNode
}) {
  const scheme = useResolvedColorScheme(ui.colorMode)
  const [expanded, setExpanded] = useState(true)
  const bodyId = useId()
  return (
    <section className="rs-root rs-card rs-chat-operation-menu" aria-label={label} aria-busy={busy}
      data-rs-skin={ui.uiSkin} data-rs-theme={ui.theme} data-rs-scheme={scheme}
      data-rs-chat-action={action} data-rs-ignore-anchor="true">
      <div className="rs-chat-card-heading">
        <h3>{title}</h3>
        <ActionButton ui={ui} label={expanded ? '收起' : '展开'} icon={expanded ? 'chevronUp' : 'chevronDown'}
          expanded={expanded} controls={bodyId} onClick={() => setExpanded((value) => !value)} />
      </div>
      <div className="rs-chat-card-body" id={bodyId} hidden={!expanded}>{children}</div>
    </section>
  )
}

type MenuPanel = ChatInlineOperation | 'prompts' | 'catalog'

function ChatOperationMenu({ menuSeq, context, openReminder }: { menuSeq: number; context: CatalogPanelContext; openReminder: (id: string) => void }) {
  const { sessionId, uiStore, fillPrompt, openWorkspace } = context
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [current, setCurrent] = useState<MenuPanel>()
  const [opened, setOpened] = useState<MenuPanel[]>([])
  function toggle(kind: MenuPanel) {
    setCurrent((panel) => panel === kind ? undefined : kind)
    setOpened((panels) => panels.includes(kind) ? panels : [...panels, kind])
  }

  function select(entry: ChatOperationEntry) {
    if (entry.link) openChatOperationLink(entry.link, uiStore, sessionId, openWorkspace)
    else toggle(entry.id)
  }

  function render(kind: MenuPanel): ReactNode {
    if (isChatActionKind(kind)) return <PreparedChatAction kind={kind} sessionId={sessionId} menuSeq={menuSeq} uiStore={uiStore} openReminder={openReminder} />
    if (kind === 'prompts') return fillPrompt && <ChatPromptMenu uiStore={uiStore} fillPrompt={fillPrompt} />
    if (kind === 'catalog') return <ChatOperationCatalog ui={ui} onChoose={select} />
    if (kind === 'guide') return <ChatGuideLookup ui={ui} />
    if (kind === 'library' || kind === 'resume') return <ChatArchiveLookup ui={ui} resume={kind === 'resume'} openReader={uiStore.openReaderInMiniPanel} />
    const label = chatOperationLabel(kind)
    return <section className="rs-chat-lookup" aria-label={label}>
      <h4>{label}</h4>
      <ChatCatalogPanel id={kind} context={context} ui={ui} />
    </section>
  }

  return (
    <ChatCard ui={ui} label="ReadingSpace 操作清单" title="ReadingSpace 操作">
      <div className="rs-chat-prompt-choices">
        {QUICK_CHAT_OPERATIONS.map((entry) => (
          <ActionButton key={entry.id} ui={ui} label={entry.label} icon={entry.icon} pressed={current === entry.id} onClick={() => select(entry)} />
        ))}
      </div>
      {opened.map((kind) => (
        <div className="rs-chat-operation-content" key={kind} hidden={current !== kind}>
          {render(kind)}
        </div>
      ))}
      <div className="rs-chat-catalog-footer">
        <ActionButton ui={ui} label="全部功能" icon="layout" pressed={current === 'catalog'} onClick={() => toggle('catalog')} />
        {fillPrompt && <ActionButton ui={ui} label="提示词" icon="listOrdered" pressed={current === 'prompts'} onClick={() => toggle('prompts')} />}
      </div>
    </ChatCard>
  )
}

function PreparedChatAction({ kind, sessionId, menuSeq, uiStore, openReminder }: Pick<TurnActionOwner, 'uiStore' | 'openReminder'> & {
  kind: ChatActionKind
  sessionId: string
  menuSeq: number
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [action, setAction] = useState<ChatAction>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const ctrl = new AbortController()
    void callReadingSpaceApi<ChatAction>('chatActions.prepare', { kind, sessionId, menuSeq }, ctrl.signal).then((result) => {
      if (!ctrl.signal.aborted) setAction(result)
    }).catch((error: unknown) => {
      if (!ctrl.signal.aborted) setError(error instanceof Error ? error.message : String(error))
    })
    return () => ctrl.abort()
  }, [kind, sessionId, menuSeq, retry])
  if (action) return <ChatActionPanel key={action.id} id={action.id} initialAction={action} embedded uiStore={uiStore} openReminder={openReminder} />
  if (!error) return <span role="status">正在打开操作…</span>
  return <div style={ACTION_STYLE}>
    <span role="alert">{error}</span>
    <ActionButton ui={ui} label="重试" icon="refresh" onClick={() => { setError(''); setRetry((count) => count + 1) }} />
  </div>
}

function ChatReplyPanel({ uiStore, sources, children }: { uiStore: ReadingSpaceUiStore; sources: TurnActions['sources']; children: ReactNode }) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  return (
    <ChatCard ui={ui} label="ReadingSpace 本条回答" title="ReadingSpace · 本条回答">
      {sources.map(({ archiveId, title, page }) => (
        <div style={ACTION_STYLE} key={`${archiveId}:${page}`}>
          <span>《{title}》 · 第 {page} 页</span>
          <ActionButton ui={ui} label="打开原文" icon="reader" onClick={() => uiStore.openReaderInMiniPanel(archiveId, undefined, { pageNumber: page, fromChat: true })} />
        </div>
      ))}
      {children}
    </ChatCard>
  )
}

function ChatPromptMenu({ uiStore, fillPrompt }: {
  uiStore: ReadingSpaceUiStore
  fillPrompt: (text: string) => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [prompts, setPrompts] = useState<ChatPromptEntry[] | null>()
  useEffect(() => {
    const abort = new AbortController()
    void rsApi.chatShortcuts(abort.signal).then(({ chatPrompts }) => {
      if (!abort.signal.aborted) setPrompts(chatPrompts.filter(({ enabled }) => enabled))
    }).catch(() => {
      if (!abort.signal.aborted) setPrompts(null)
    })
    return () => abort.abort()
  }, [ui.refreshTick])
  return (
    <section
      aria-label="ReadingSpace 提示词目录"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}
    >
      <h3>提示词目录</h3>
      {prompts === null ? <div role="status">暂时无法读取提示词目录。</div>
        : !prompts ? <div role="status">正在读取提示词…</div>
          : prompts.length === 0 ? <div role="status">没有已启用的提示词，请在 ReadingSpace 设置中启用。</div>
            : (
                <div className="rs-chat-prompt-choices">
                  {prompts.map(({ id, title, text }) => (
                    <ActionButton key={id} ui={ui} label={title} icon={PROMPT_ICONS.get(id) ?? 'fileText'} onClick={() => fillPrompt(text)} />
                  ))}
                </div>
              )}
    </section>
  )
}

const READING_STATUS = { unread: '待读', reading: '在读', finished: '已读' } as const

function savedLocation(archive: ArchiveItem): string | undefined {
  const location = archive.lastLocation
  if (archive.itemType === 'pdf' && typeof location?.pageNumber === 'number' && location.pageNumber > 0) {
    return `第 ${location.pageNumber} 页`
  }
  if (archive.itemType === 'epub' && typeof location?.chapterIndex === 'number' && location.chapterIndex >= 0) {
    return `第 ${location.chapterIndex + 1} 章`
  }
  if (archive.itemType !== 'pdf' && archive.itemType !== 'epub' && typeof location?.scrollRatio === 'number') {
    return `阅读进度 ${Math.round(archive.progress)}%`
  }
  return undefined
}

function ChatArchiveLookup({ ui, resume, openReader }: {
  ui: ButtonStyle
  resume: boolean
  openReader: ReadingSpaceUiStore['openReaderInMiniPanel']
}) {
  const [input, setInput] = useState('')
  const [request, setRequest] = useState<{ query: string } | undefined>(resume ? { query: '' } : undefined)
  const [results, setResults] = useState<ArchiveItem[]>()
  const [error, setError] = useState('')
  function search(query: string) {
    setResults(undefined)
    setError('')
    setRequest({ query })
  }
  useEffect(() => {
    if (!request) return
    const ctrl = new AbortController()
    void rsApi.listArchives({ query: request.query || undefined }, ctrl.signal).then(({ archives }) => {
      if (!ctrl.signal.aborted) setResults(resume ? archives.filter((archive) => savedLocation(archive)).slice(0, 12) : archives)
    }).catch((error: unknown) => {
      if (!ctrl.signal.aborted) setError(error instanceof Error ? error.message : String(error))
    })
    return () => ctrl.abort()
  }, [request, resume])

  const visible = results?.slice(0, 12) ?? []
  return (
    <section className="rs-chat-lookup" aria-label={resume ? '继续阅读列表' : '藏书查询'}>
      {!resume && <form className="rs-chat-lookup-search" onSubmit={(event) => { event.preventDefault(); if (input.trim()) search(input.trim()) }}>
        <input type="search" className="rs-input" aria-label="搜索藏书" placeholder="书名或关键词" value={input} maxLength={160}
          onChange={(event) => setInput(event.target.value)} />
        <ActionButton ui={ui} label="查找" icon="search" submit disabled={!input.trim()} />
      </form>}
      {error ? <div style={ACTION_STYLE}>
        <span role="alert">{error}</span>
        {request && <ActionButton ui={ui} label="重试" icon="refresh" onClick={() => search(request.query)} />}
      </div> : request && !results ? <span role="status">正在读取藏书…</span>
        : results && !results.length ? <span role="status">{resume ? '暂无保存阅读位置的文献。' : '没有找到匹配的文献。'}</span> : null}
      {visible.length > 0 && <div className="rs-chat-lookup-list">
        {visible.map((archive) => (
          <div className="rs-chat-lookup-row" key={archive.id}>
            <div><strong>{archive.title}</strong><div className="rs-chat-result-meta">
              {resume ? savedLocation(archive) : [archive.author, READING_STATUS[archive.readingStatus], archive.itemType.toUpperCase()].filter(Boolean).join(' · ')}
            </div></div>
            <ActionButton ui={ui} label={resume ? '回到上次位置' : '打开阅读器'} icon="reader"
              onClick={() => openReader(archive.id, undefined, { fromChat: true, pageNumber: resume && archive.itemType === 'pdf' ? archive.lastLocation?.pageNumber : undefined })} />
          </div>
        ))}
      </div>}
      {results && results.length > visible.length && <span className="rs-chat-result-meta">显示前 {visible.length} 项，共 {results.length} 项。</span>}
    </section>
  )
}

const guideMarkdown = new MarkdownIt({ html: false })
guideMarkdown.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
  tokens[index].attrSet('target', '_blank')
  tokens[index].attrSet('rel', 'noopener noreferrer')
  return renderer.renderToken(tokens, index, options)
}

function ChatGuideLookup({ ui }: { ui: ButtonStyle }) {
  const [entries, setEntries] = useState<ReturnType<typeof readGuideSections>>()
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const ctrl = new AbortController()
    void fetch(resolveBundledAssetUrl('user-guide/guide.zh-CN.md'), { signal: ctrl.signal }).then(async (response) => {
      if (!response.ok) throw new Error('无法读取随包手册')
      const sections = readGuideSections(await response.text())
      if (!sections.length) throw new Error('随包手册暂无可查询的操作')
      if (!ctrl.signal.aborted) setEntries(sections)
    }).catch((error: unknown) => {
      if (!ctrl.signal.aborted) setError(error instanceof Error ? error.message : String(error))
    })
    return () => ctrl.abort()
  }, [retry])
  const results = entries && query ? findGuideSections(entries, query) : undefined
  return (
    <section className="rs-chat-lookup" aria-label="查手册">
      <form className="rs-chat-lookup-search" onSubmit={(event) => { event.preventDefault(); setQuery(input.trim()) }}>
        <input type="search" className="rs-input" aria-label="搜索手册" placeholder="功能名，例如导入本地文件" value={input} maxLength={240}
          onChange={(event) => setInput(event.target.value)} />
        <ActionButton ui={ui} label="查找" icon="search" submit disabled={!entries || !input.trim()} />
      </form>
      {error ? <div style={ACTION_STYLE}><span role="alert">{error}</span><ActionButton ui={ui} label="重试" icon="refresh"
        onClick={() => { setError(''); setRetry((count) => count + 1) }} /></div>
        : !entries ? <span role="status">正在读取随包手册…</span> : null}
      {results && (!results.length ? <span role="status">没有匹配的操作，试试功能名称。</span> : (
        <div className="rs-chat-lookup-list">
          {results.map(({ title, markdown }) => (
            <article className="rs-chat-guide-entry" key={title}>
              <h4>{title}</h4>
              <div dangerouslySetInnerHTML={{ __html: guideMarkdown.render(markdown.replace(/\]\((images\/[a-z\d-]+\.png)\)/gu,
                (_match, path: string) => `](${resolveBundledAssetUrl(`user-guide/${path}`)})`)) }} />
            </article>
          ))}
        </div>
      ))}
    </section>
  )
}

const HEADINGS: Record<ChatAction['kind'], { title: string; icon: RsIconName }> = {
  import_pdf: { title: '导入 PDF', icon: 'fileText' },
  collect_excerpts: { title: '摘录加入速记', icon: 'synapse' },
  reading_reminder: { title: '阅读提醒', icon: 'calendar' },
}

function ChatActionPanel({ id, uiStore, openReminder, initialAction, embedded }: Pick<TurnActionOwner, 'uiStore' | 'openReminder'> & {
  id: string
  initialAction?: ChatAction
  embedded?: boolean
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [action, setAction] = useState(initialAction)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    if (initialAction) return
    const ctrl = new AbortController()
    void callReadingSpaceApi<ChatAction>('chatActions.get', { id }, ctrl.signal).then((result) => {
      if (!ctrl.signal.aborted) setAction(result)
    }).catch((err: unknown) => {
      if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : String(err))
    })
    return () => ctrl.abort()
  }, [id, initialAction, retry])

  async function submit(submission: ChatActionSubmission, file?: File) {
    if (submitting.current) return false
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const next = file && submission.kind === 'import_pdf'
        ? await uploadChatPdf(id, file, submission)
        : await callReadingSpaceApi<ChatAction>('chatActions.apply', { id, ...submission })
      setAction(next)
      uiStore.bumpRefresh()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const heading = action ? HEADINGS[action.kind] : null
  const label = heading ? `ReadingSpace · ${heading.title}` : 'ReadingSpace 操作'
  const kind = action?.kind || 'loading'
  const content = (
    <>
      {!action && !error && <span role="status">正在读取操作…</span>}
      {action?.kind === 'import_pdf' && <PdfAction action={action} ui={ui} submit={submit} busy={busy}
        openReader={(id) => uiStore.openReaderInMiniPanel(id, undefined, { fromChat: true })} />}
      {action?.kind === 'collect_excerpts' && <ExcerptsAction action={action} ui={ui} submit={submit} busy={busy} uiStore={uiStore} />}
      {action?.kind === 'reading_reminder' && <ReminderAction action={action} ui={ui} submit={submit} busy={busy} openReminder={openReminder} />}
      {error && <div role="alert" style={{ color: 'var(--rs-danger)' }}>{error}</div>}
      {!action && error && (
        <ActionButton ui={ui} label="重新读取" icon="refresh" onClick={() => { setError(''); setRetry((count) => count + 1) }} />
      )}
      {busy && <span role="status">正在保存…</span>}
    </>
  )
  if (embedded) {
    return <section className="rs-chat-card-body" data-rs-chat-action={kind} aria-label={label} aria-busy={busy}>{content}</section>
  }
  return (
    <ChatCard ui={ui} label={label} action={kind} busy={busy} title={<>
      <RsIcon mode={ui.iconStyle} name={heading?.icon ?? 'reader'} size={16} />
      {label}
    </>}>
      {content}
    </ChatCard>
  )
}

interface FormProps<Kind extends ChatAction['kind']> {
  action: Extract<ChatAction, { kind: Kind }>
  ui: ButtonStyle
  submit: (submission: ChatActionSubmission, file?: File) => Promise<boolean>
  busy: boolean
}

function ActionForm({ disabled, onSubmit, children }: { disabled: boolean; onSubmit: () => void; children: ReactNode }) {
  return (
    <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); onSubmit() }}>
      <fieldset disabled={disabled} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, margin: 0, padding: 0, minWidth: 0, border: 0 }}>
        {children}
      </fieldset>
    </form>
  )
}

const FIELD_STYLE = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4, minWidth: 0 } as const
const ACTION_STYLE = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } as const

function PdfAction({ action, ui, submit, busy, openReader }: FormProps<'import_pdf'> & { openReader: (id: string) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState<File>()
  const [fileError, setFileError] = useState('')
  const [fileIndex, setFileIndex] = useState(0)
  const [title, setTitle] = useState(action.title || action.files[0]?.name.replace(/\.pdf$/i, '') || '')
  const [tags, setTags] = useState('')
  if (action.result) {
    const result = action.result
    return (
      <div style={ACTION_STYLE}>
        <span role="status">{result.existing ? '文献已在库中' : '已导入'}《{result.title}》</span>
        <ActionButton ui={ui} label="在阅读器中打开" icon="reader" onClick={() => openReader(result.archiveId)} />
      </div>
    )
  }
  return (
    <ActionForm disabled={busy} onSubmit={() => void submit({
      kind: action.kind,
      fileIndex,
      title,
      tags: tags.split(/[\s,，、]+/u).map((tag) => tag.replace(/^#+/, '')).filter(Boolean),
    }, picked)}>
      <div style={ACTION_STYLE}>
        <ActionButton ui={ui} label="选择 PDF 文件" icon="folder" onClick={() => picker.current?.click()} />
        <input
          ref={picker}
          type="file"
          accept="application/pdf,.pdf"
          aria-label="选择本地 PDF"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (!file) return
            if (!/\.pdf$/i.test(file.name) || !file.size) {
              setFileError('请选择有效的 PDF 文件')
              return
            }
            if (file.size > MAX_CHAT_PDF_BYTES) {
              setFileError('对话导入支持 128 MiB 以内的 PDF，请在藏书文献中导入更大的文件')
              return
            }
            setFileError('')
            setPicked(file)
            const previousName = picked?.name ?? action.files[fileIndex]?.name
            setTitle((current) => current.trim() && current !== previousName?.replace(/\.pdf$/i, '')
              ? current
              : file.name.replace(/\.pdf$/i, ''))
          }}
        />
        {picked && <span style={{ color: 'var(--rs-ink-3)' }}>{picked.name} · {new Intl.NumberFormat().format(picked.size)} B</span>}
        {!picked && !action.files.length && <span style={{ color: 'var(--rs-ink-3)' }}>从电脑选择要导入的文件</span>}
        {!picked && action.files.length === 1 && (
          <span style={{ color: 'var(--rs-ink-3)' }}>{action.files[0].name} · {new Intl.NumberFormat().format(action.files[0].bytes)} B</span>
        )}
      </div>
      {!picked && action.files.length > 1 && (
        <label style={FIELD_STYLE}>
          PDF 附件
          <select className="rs-input" style={{ width: '100%', minWidth: 0 }} value={fileIndex} onChange={(event) => {
            const next = Number(event.target.value)
            setFileIndex(next)
            setTitle(action.files[next].name.replace(/\.pdf$/i, ''))
          }}>
            {action.files.map((file, index) => <option key={index} value={index}>{file.name} · {new Intl.NumberFormat().format(file.bytes)} B</option>)}
          </select>
        </label>
      )}
      {fileError && <div role="alert" style={{ color: 'var(--rs-danger)' }}>{fileError}</div>}
      <label style={FIELD_STYLE}>书名<input className="rs-input" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} /></label>
      <label style={FIELD_STYLE}>标签<input className="rs-input" value={tags} maxLength={400} placeholder="用逗号或空格分隔" onChange={(event) => setTags(event.target.value)} /></label>
      <div style={ACTION_STYLE}>
        <ActionButton ui={ui} label="导入到 ReadingSpace" icon="download" submit disabled={Boolean(fileError) || !title.trim() || (!picked && !action.files.length)} />
      </div>
    </ActionForm>
  )
}

function ExcerptsAction({ action, ui, submit, busy, uiStore }: FormProps<'collect_excerpts'> & { uiStore: ReadingSpaceUiStore }) {
  const [selected, setSelected] = useState<string[]>([])
  if (action.result) {
    const result = action.result
    const map = result.mindMap
    return (
      <div style={ACTION_STYLE}>
        <span role="status">{map ? '已从 ' + result.count + ' 条摘录生成导图《' + map.title + '》' : '已加入 ' + result.count + ' 条摘录'}</span>
        {map
          ? <ActionButton ui={ui} label="打开导图" icon="mind" onClick={() => uiStore.revealMindMapSmart(map.id)} />
          : <ActionButton ui={ui} label="打开速记板" icon="synapse" onClick={() => uiStore.openMiniPanel('synapse')} />}
      </div>
    )
  }
  return (
    <ActionForm disabled={busy} onSubmit={() => void submit({ kind: action.kind, selectedIds: selected })}>
      {(action.matchedCount ?? 0) > action.excerpts.length && (
        <span style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>显示 {action.excerpts.length} / {action.matchedCount} 条，可用关键词缩小范围。</span>
      )}
      <div style={{ display: 'grid', gap: 6, maxHeight: 330, overflowY: 'auto' }}>
        {action.excerpts.map((excerpt) => (
          <div key={excerpt.id} style={{ display: 'grid', gap: 5, padding: '8px 10px', borderRadius: 'var(--rs-radius-ctrl)', background: 'var(--rs-surface-subtle)' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <input type="checkbox" checked={selected.includes(excerpt.id)} onChange={(event) => {
              const checked = event.target.checked
              setSelected((ids) => checked ? [...ids, excerpt.id] : ids.filter((id) => id !== excerpt.id))
            }} />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', color: 'var(--rs-ink-3)', fontSize: 12 }}>{excerpt.source}</span>
              <span>{excerpt.quote}</span>
            </span>
            </label>
            {excerpt.origin && (
              <ActionButton ui={ui} label="定位原文" icon="reader" onClick={() => {
                const origin = excerpt.origin
                if (origin) uiStore.openReaderInMiniPanel(origin.target, origin.quote, { fromChat: true, pageNumber: origin.pageNumber })
              }} />
            )}
          </div>
        ))}
      </div>
      <div style={ACTION_STYLE}>
        <ActionButton ui={ui} label="加入速记" icon="synapse" submit disabled={!selected.length} />
        <ActionButton ui={ui} label="生成导图" icon="mind" disabled={!selected.length}
          onClick={() => void submit({ kind: 'collect_excerpts', selectedIds: selected, target: 'mindmap' })} />
        <span style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>已选 {selected.length} 条</span>
      </div>
    </ActionForm>
  )
}

function localDateFieldValue(ms: number | null): string {
  if (ms === null) return ''
  const date = new Date(ms)
  return new Date(ms - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function ReminderAction({ action, ui, submit, busy, openReminder }: FormProps<'reading_reminder'> & { openReminder: (id: string) => void }) {
  const result = action.result
  const [editing, setEditing] = useState(false)
  const [archiveId, setArchiveId] = useState(result?.archiveId ?? action.preferredArchiveId
    ?? (action.archives.length === 1 ? action.archives[0].id : ''))
  const [title, setTitle] = useState(result?.title ?? action.title)
  const [when, setWhen] = useState(localDateFieldValue(result?.dueAt ?? action.dueAt))
  const [recurrence, setRecurrence] = useState<TodoRecurrenceRule>(result?.recurrence ?? 'none')
  const [archiveSearch, setArchiveSearch] = useState('')
  const [pickedArchive, setPickedArchive] = useState<ChatActionChoice>()
  const [matches, setMatches] = useState<{ query: string; archives: ChatActionChoice[]; error?: string }>()
  const query = archiveSearch.trim()
  useEffect(() => {
    if (!action.searchableArchives || !query) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => void rsApi.listArchives({ query }, ctrl.signal).then(({ archives }) => {
      if (!ctrl.signal.aborted) setMatches({ query, archives: archives.slice(0, 12) })
    }).catch((error: unknown) => {
      if (!ctrl.signal.aborted) setMatches({ query, archives: [], error: error instanceof Error ? error.message : String(error) })
    }), 180)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [action.searchableArchives, query])
  if (result && !editing) {
    const time = new Date(result.dueAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
    return (
      <div style={ACTION_STYLE}>
        <span role="status">已保存「{result.title}」 · {time}</span>
        <ActionButton ui={ui} label="修改提醒" icon="pencil" onClick={() => {
          setArchiveId(result.archiveId)
          setTitle(result.title)
          setWhen(localDateFieldValue(result.dueAt))
          setRecurrence(result.recurrence)
          setEditing(true)
        }} />
        <ActionButton ui={ui} label="查看阅读待办" icon="checkSquare" onClick={() => openReminder(result.noteId)} />
      </div>
    )
  }
  const dueAt = Date.parse(when)
  const matching = query && matches?.query === query ? matches : undefined
  const choices = matching?.archives ?? action.archives
  const selected = choices.some((archive) => archive.id === archiveId) ? undefined
    : action.archives.find((archive) => archive.id === archiveId) ?? (pickedArchive?.id === archiveId ? pickedArchive : undefined)
  return (
    <ActionForm disabled={busy} onSubmit={() => {
      void submit({ kind: action.kind, archiveId, title, dueAt, recurrence }).then((saved) => {
        if (saved) setEditing(false)
      })
    }}>
      {action.searchableArchives && <label style={FIELD_STYLE}>
        搜索关联文献
        <input type="search" className="rs-input" value={archiveSearch} maxLength={160} placeholder="输入书名或关键词"
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }} onChange={(event) => setArchiveSearch(event.target.value)} />
        {matching?.error ? <span role="alert">{matching.error}</span> : query && !matching ? <span role="status">正在查找文献…</span>
          : matching && !choices.length ? <span role="status">没有匹配的文献。</span> : null}
      </label>}
      <label style={FIELD_STYLE}>
        关联文献
        <select aria-label="关联文献" className="rs-input" style={{ width: '100%', minWidth: 0 }} value={archiveId} onChange={(event) => {
          const id = event.target.value
          setArchiveId(id)
          setPickedArchive(choices.find((archive) => archive.id === id))
        }}>
          <option value="">选择文献</option>
          {selected && <option value={selected.id}>{selected.title}</option>}
          {choices.map((archive) => <option key={archive.id} value={archive.id}>{archive.title}</option>)}
        </select>
      </label>
      <label style={FIELD_STYLE}>提醒内容<input className="rs-input" value={title} maxLength={160} placeholder="例如读完第二章" onChange={(event) => setTitle(event.target.value)} /></label>
      <label style={FIELD_STYLE}>提醒时间<input type="datetime-local" className="rs-input" value={when} onChange={(event) => setWhen(event.target.value)} /></label>
      <label style={FIELD_STYLE}>
        重复周期
        <select className="rs-input" value={recurrence} onChange={(event) => setRecurrence(event.target.value as TodoRecurrenceRule)}>
          <option value="none">不重复</option><option value="daily">每天</option><option value="weekly">每周</option>
        </select>
      </label>
      <div style={ACTION_STYLE}>
        <ActionButton ui={ui} label="保存阅读提醒" icon="save" submit disabled={!archiveId || !title.trim() || !(dueAt > Date.now())} />
        {result && <ActionButton ui={ui} label="取消修改" icon="close" onClick={() => setEditing(false)} />}
      </div>
    </ActionForm>
  )
}
