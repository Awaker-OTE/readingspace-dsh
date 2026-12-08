import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { MAX_CHAT_PDF_BYTES } from '../../core/chat-actions.ts'
import { isChatOperationMenuRequest } from '../../core/chat-shortcuts.ts'
import type { ArchiveItem, GlobalSearchResult, OnlineDictionarySourceId, OptimizedHighlight, QuickNoteRecord, ReadingSpaceOverview, ReadingStatus } from '../../core/types.ts'
import { translateDynamic, type MessageKey } from '../../i18n/engine.ts'
import { useI18n } from '../../i18n/store.ts'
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

const READING_STATUS_KEYS: Record<ReadingStatus, MessageKey> = {
  unread: 'chat.panels.status.unread',
  reading: 'chat.panels.status.reading',
  finished: 'chat.panels.status.finished',
}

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
  const { t } = useI18n()
  if (busy) return <span role="status">{t('chat.panels.processing')}</span>
  if (error) return <span role="alert">{error}</span>
  return result ? <div role="status" style={ACTIONS}>{result}</div> : null
}

interface TextFormConfig {
  buttonKey: MessageKey
  titleKey: MessageKey
  titleRequired: boolean
  contentKey?: MessageKey
  contentRequired?: boolean
  tags?: boolean
}

const TEXT_FORMS = {
  'local-file': { buttonKey: 'chat.panels.forms.localFileBtn', titleKey: 'chat.panels.forms.localFileTitle', titleRequired: false, tags: true },
  'web-import': { buttonKey: 'chat.panels.forms.webImportBtn', titleKey: 'chat.panels.forms.webImportTitle', titleRequired: false, tags: true },
  'new-book': { buttonKey: 'chat.panels.forms.newBookBtn', titleKey: 'chat.panels.forms.newBookTitle', titleRequired: true, contentKey: 'chat.panels.forms.newBookContent', contentRequired: true, tags: true },
  'note-new': { buttonKey: 'chat.panels.forms.noteNewBtn', titleKey: 'chat.panels.forms.noteNewTitle', titleRequired: false, contentKey: 'chat.panels.forms.noteNewContent', contentRequired: true, tags: true },
  'todo-new': { buttonKey: 'chat.panels.forms.todoNewBtn', titleKey: 'chat.panels.forms.todoNewTitle', titleRequired: true, contentKey: 'chat.panels.forms.todoNewContent', contentRequired: false, tags: true },
  'synapse-new': { buttonKey: 'chat.panels.forms.synapseNewBtn', titleKey: 'chat.panels.forms.synapseNewTitle', titleRequired: false, contentKey: 'chat.panels.forms.synapseNewContent', contentRequired: true, tags: true },
  'mind-new': { buttonKey: 'chat.panels.forms.mindNewBtn', titleKey: 'chat.panels.forms.mindNewTitle', titleRequired: true },
  'mind-generate': { buttonKey: 'chat.panels.forms.mindGenerateBtn', titleKey: 'chat.panels.forms.mindGenerateTitle', titleRequired: true, contentKey: 'chat.panels.forms.mindGenerateContent', contentRequired: true },
  'speak-text': { buttonKey: 'chat.panels.forms.speakTextBtn', titleKey: 'chat.panels.forms.speakTextTitle', titleRequired: false, contentKey: 'chat.panels.forms.speakTextContent', contentRequired: true },
  'report-draft': { buttonKey: 'chat.panels.forms.reportDraftBtn', titleKey: 'chat.panels.forms.reportDraftTitle', titleRequired: true, contentKey: 'chat.panels.forms.reportDraftContent', contentRequired: true },
} as const satisfies Record<string, TextFormConfig>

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
  const { locale, t } = useI18n()
  const definition: TextFormConfig = TEXT_FORMS[kind]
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
  const ready = (!definition.titleRequired || Boolean(heading)) && (!definition.contentRequired || Boolean(text)) &&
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
    return {
      message: t('chat.panels.result.archivedBook', { title: archive.title }),
      openLabel: t('chat.panels.result.openReader'),
      open: () => uiStore.openReaderInMiniPanel(archive.id, undefined, { fromChat: true }),
    }
  }

  function openMind(map: { id: string; title: string }): ActionResult {
    uiStore.bumpRefresh()
    return {
      message: t('chat.panels.result.savedMindMap', { title: map.title }),
      openLabel: t('chat.panels.result.openMindMap'),
      open: () => { uiStore.navigateToMindMap(map.id); openWorkspace() },
    }
  }

  async function perform(): Promise<ActionResult> {
    const tags = parseArchiveTags(tagInput)
    switch (kind) {
      case 'local-file': {
        if (!file || !file.size || !/\.(pdf|epub|md|markdown|txt|html?)$/i.test(file.name)) {
          throw new Error(t('chat.panels.errors.invalidLocalFile'))
        }
        if (file.size > MAX_CHAT_PDF_BYTES) throw new Error(t('chat.panels.errors.fileTooLarge'))
        const result = await importLocalArchive(file, tags, heading || undefined)
        if ('weReadText' in result) return {
          message: t('chat.panels.result.wereadDetected'),
          openLabel: t('chat.panels.result.openTextImport'),
          open: () => {
            uiStore.openArchiveImportModal('weread', { tab: 'paste', text: result.weReadText })
            openWorkspace()
          },
        }
        if (!result.archive) throw new Error(t('chat.panels.errors.noArchiveResult'))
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
        if (dueAt !== undefined && !(dueAt > Date.now())) throw new Error(t('chat.panels.errors.futureDueTime'))
        const noteTitle = heading || text.slice(0, 40)
        const savedNote = await rsApi.upsertQuickNote({ clientNoteId: `chat-${noteKind}-${id}`, kind: noteKind, title: noteTitle, content: text || noteTitle, dueAt, tags })
        uiStore.bumpRefresh()
        return {
          message: t('chat.panels.result.savedItem', { title: noteTitle }),
          openLabel: t('chat.panels.result.openItem'),
          open: () => { uiStore.navigateToQuickNote(savedNote.clientNoteId, noteKind); openWorkspace() },
        }
      }
      case 'synapse-new':
        await rsApi.upsertSynapse({ id: `chat-${id}`, title: heading || text.slice(0, 40), content: text, tags, selected: true })
        uiStore.bumpRefresh()
        return {
          message: t('chat.panels.result.addedToStaging'),
          openLabel: t('chat.panels.result.openStagingBoard'),
          open: () => uiStore.openMiniPanel('synapse'),
        }
      case 'mind-new':
        return openMind((await rsApi.saveMindMap({ id: `chat-map-${id}`, title: heading, root: { id: 'root', text: heading, children: [] } })).mindMap)
      case 'mind-generate':
        return openMind((await rsApi.autoGenerateMindMap({ title: heading, sourceText: text, scopeLabel: t('chat.panels.mindGenerateScope'), modelOverride: ui.mindMapModelOverride })).mindMap)
      case 'speak-text':
        uiStore.playTrackNow({
          id: `chat-tts-${id}`,
          title: heading || t('chat.panels.speakDefaultTitle'),
          sourceTitle: t('chat.panels.speakSourceTitle'),
          text,
        })
        return {
          message: t('chat.panels.result.sentToPlayer'),
          openLabel: t('chat.panels.result.openAudioQueue'),
          open: () => uiStore.openMiniPanel('audio'),
        }
      case 'report-draft': {
        if (!fillPrompt) throw new Error(t('chat.panels.errors.composerUnavailable'))
        const draft = t('chat.panels.reportTemplate', {
          heading,
          steps: text,
          actual: actual.trim(),
          expected: expected.trim(),
        })
        if (fillPrompt(draft) === false) throw new Error(t('chat.panels.errors.cannotFillReport'))
        return { message: t('chat.panels.result.reportDraftFilled') }
      }
    }
  }

  return (
    <form className="rs-chat-lookup" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (ready && !saved) void task.run(perform) }}>
      <fieldset className="rs-chat-lookup rs-chat-form-fields" disabled={task.busy || saved}>
        {kind === 'local-file' && (
          <label className="rs-chat-field">
            {t('chat.panels.field.localFile')}
            <input
              key={id}
              className="rs-input"
              type="file"
              aria-label={t('chat.panels.field.selectLocalFileAria')}
              accept=".pdf,.epub,.md,.markdown,.txt,.html,.htm"
              onChange={(event) => setFile(event.target.files?.[0])}
            />
          </label>
        )}
        {kind === 'web-import' && (
          <label className="rs-chat-field">
            {t('chat.panels.field.webUrl')}
            <input className="rs-input" value={url} maxLength={4000} onChange={(event) => setUrl(event.target.value)} />
          </label>
        )}
        <label className="rs-chat-field">
          {translateDynamic(locale, definition.titleKey)}
          <input className="rs-input" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} />
        </label>
        {definition.contentKey && (
          <label className="rs-chat-field">
            {translateDynamic(locale, definition.contentKey)}
            <textarea className="rs-input" rows={4} value={content} onChange={(event) => setContent(event.target.value)} />
          </label>
        )}
        {definition.tags && (
          <label className="rs-chat-field">
            {t('chat.panels.field.tagsOptional')}
            <input className="rs-input" value={tagInput} onChange={(event) => setTags(event.target.value)} />
          </label>
        )}
        {kind === 'todo-new' && (
          <label className="rs-chat-field">
            {t('chat.panels.field.reminderTimeOptional')}
            <input className="rs-input" type="datetime-local" value={dueDate} onChange={(event) => setDue(event.target.value)} />
          </label>
        )}
        {kind === 'report-draft' && <>
          <label className="rs-chat-field">
            {t('chat.panels.field.actualResult')}
            <input className="rs-input" value={actual} onChange={(event) => setActual(event.target.value)} />
          </label>
          <label className="rs-chat-field">
            {t('chat.panels.field.expectedResult')}
            <input className="rs-input" value={expected} onChange={(event) => setExpected(event.target.value)} />
          </label>
        </>}
        <div style={ACTIONS}>
          <ActionButton
            ui={ui}
            label={translateDynamic(locale, definition.buttonKey)}
            icon={kind === 'speak-text' ? 'volume' : 'check'}
            submit
            disabled={!ready || task.busy || saved}
          />
        </div>
      </fieldset>
      <OperationFeedback {...task} result={task.result && <>
        <span>{task.result.message}</span>
        {task.result.open && task.result.openLabel && <ActionButton ui={ui} label={task.result.openLabel} icon="arrowUpRight" onClick={task.result.open} />}
        {saved && <ActionButton ui={ui} label={t('chat.panels.result.continueAdd')} icon="plus" onClick={startNext} />}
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
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const task = useOperation<T>()
  return <div className="rs-chat-lookup">
    <form className="rs-chat-lookup-search" onSubmit={(event) => { event.preventDefault(); if (query.trim()) void task.run(() => load(query.trim())) }}>
      <input type="search" aria-label={label} className="rs-input" placeholder={label} maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} />
      <ActionButton ui={ui} label={t('chat.panels.search.findBtn')} icon="search" submit disabled={task.busy || !query.trim()} />
    </form>
    <OperationFeedback busy={task.busy} error={task.error} />
    {task.result !== undefined && results(task.result)}
  </div>
}

const BOOK_ACTION_KEYS = {
  'book-reader': 'chat.panels.bookActions.bookReader',
  'pdf-page': 'chat.panels.bookActions.pdfPage',
  'book-status': 'chat.panels.bookActions.bookStatus',
  'book-tags': 'chat.panels.bookActions.bookTags',
  'book-highlights': 'chat.panels.bookActions.bookHighlights',
  'book-notes': 'chat.panels.bookActions.bookNotes',
  'book-reference': 'chat.panels.bookActions.bookReference',
} as const satisfies Record<string, MessageKey>

type BookAction = keyof typeof BOOK_ACTION_KEYS
type BookChanges = Partial<Pick<ArchiveItem, 'readingStatus' | 'tags'>>

function BookPicker({ kind, context, ui }: { kind: BookAction; context: CatalogPanelContext; ui: ReadingSpaceUiState }) {
  const { locale, t } = useI18n()
  const [selected, setSelected] = useState<ArchiveItem>()
  const [changesById, setChangesById] = useState<Record<string, BookChanges>>({})
  return <div className="rs-chat-lookup">
    <CatalogSearch ui={ui} label={t('chat.panels.search.searchDocs')} load={async (query) => {
      setSelected(undefined)
      setChangesById({})
      return (await rsApi.listArchives({ query, itemType: kind === 'pdf-page' ? 'pdf' : undefined })).archives
    }} results={(items) => items.length ? (
      <div className="rs-chat-lookup-list" aria-label={t('chat.panels.search.matchedDocsAria')}>
        {items.slice(0, 12).map((item) => {
          const book = { ...item, ...changesById[item.id] }
          return (
            <div className="rs-chat-lookup-row" key={book.id}>
              <div>
                <strong>{book.title}</strong>
                <div className="rs-chat-result-meta">
                  {[book.author, translateDynamic(locale, READING_STATUS_KEYS[book.readingStatus]), book.itemType.toUpperCase()].filter(Boolean).join(' · ')}
                </div>
              </div>
              <ActionButton ui={ui} label={t('chat.panels.search.selectDoc')} icon="check" pressed={selected?.id === book.id} onClick={() => setSelected(book)} />
            </div>
          )
        })}
      </div>
    ) : <span role="status">{t('chat.panels.search.noMatchedDocs')}</span>} />
    {selected && <BookActionForm key={selected.id} book={{ ...selected, ...changesById[selected.id] }} kind={kind} context={context} ui={ui}
      onUpdate={(patch) => setChangesById((current) => ({ ...current, [selected.id]: { ...current[selected.id], ...patch } }))} />}
  </div>
}

function BookActionForm({ kind, book, context, ui, onUpdate }: { kind: BookAction; book: ArchiveItem; context: CatalogPanelContext; ui: ReadingSpaceUiState; onUpdate: (patch: BookChanges) => void }) {
  const { locale, t } = useI18n()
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
        if (!insertArchive) throw new Error(t('chat.panels.errors.cannotInsertRef'))
        insertArchive(book)
        return ''
      case 'book-notes':
        return t('chat.panels.result.exportedFile', { name: downloadBookNotes(await rsApi.readDocument(book.id), ui.colorLabels) })
      case 'book-status': {
        const result = await rsApi.batchUpdateArchivesStatus([book.id], status)
        if (!result.updatedCount) throw new Error(t('chat.panels.errors.bookUnavailable'))
        onUpdate({ readingStatus: status })
        uiStore.bumpRefresh()
        return t('chat.panels.result.statusUpdated', { status: translateDynamic(locale, READING_STATUS_KEYS[status]) })
      }
      case 'book-tags': {
        const add = parseArchiveTags(addTags)
        const remove = parseArchiveTags(removeTags)
        if (add.some((tag) => remove.includes(tag))) throw new Error(t('chat.panels.errors.duplicateAddRemoveTag'))
        if ([...add, ...remove].some((tag) => tag.length > 80)) throw new Error(t('chat.panels.errors.tagTooLong'))
        const result = await rsApi.updateArchiveTags([book.id], { add, remove })
        if (!result.updatedCount) return t('chat.panels.result.tagsUnchanged')
        onUpdate({ tags: [...new Set([...book.tags, ...add])].filter((tag) => !remove.includes(tag)) })
        setAddTags('')
        setRemoveTags('')
        uiStore.bumpRefresh()
        return t('chat.panels.result.tagsUpdated')
      }
    }
  }

  return <form className="rs-chat-lookup" onSubmit={(event) => { event.preventDefault(); void task.run(perform) }}>
    <div>{t('chat.toolCards.bookWrap', { title: book.title })}</div>
    {kind === 'pdf-page' && (
      <label className="rs-chat-field">
        {t('chat.panels.field.pdfPage')}
        <input className="rs-input" type="number" min={1} step={1} value={page} onChange={(event) => setPage(event.target.value)} />
      </label>
    )}
    {kind === 'book-status' && (
      <label className="rs-chat-field">
        {t('chat.panels.field.readingStatus')}
        <select className="rs-input" value={status} onChange={(event) => setStatus(event.target.value as ReadingStatus)}>
          {(Object.entries(READING_STATUS_KEYS) as Array<[ReadingStatus, MessageKey]>).map(([key, labelKey]) => (
            <option key={key} value={key}>{translateDynamic(locale, labelKey)}</option>
          ))}
        </select>
      </label>
    )}
    {kind === 'book-tags' && <>
      {book.tags.length > 0 && <span className="rs-chat-result-meta">{book.tags.map((tag) => `#${tag}`).join(' ')}</span>}
      <label className="rs-chat-field">{t('chat.panels.field.addTags')}<input className="rs-input" value={addTags} onChange={(event) => setAddTags(event.target.value)} /></label>
      <label className="rs-chat-field">{t('chat.panels.field.removeTags')}<input className="rs-input" value={removeTags} onChange={(event) => setRemoveTags(event.target.value)} /></label>
    </>}
    <div style={ACTIONS}>
      <ActionButton
        ui={ui}
        label={translateDynamic(locale, BOOK_ACTION_KEYS[kind])}
        icon={kind === 'book-notes' ? 'download' : 'check'}
        submit
        disabled={task.busy || (kind === 'pdf-page' && !validPage) || (kind === 'book-tags' && !addTags.trim() && !removeTags.trim())}
      />
    </div>
    <OperationFeedback {...task} />
  </form>
}

function HighlightResult({ item, context, ui }: { item: OptimizedHighlight; context: CatalogPanelContext; ui: ButtonStyle }) {
  const { t } = useI18n()
  const task = useOperation<string>()
  const { uiStore, openWorkspace } = context
  const title = item.cardTitle || item.sourceTitle || t('chat.panels.highlight.fallbackTitle')
  const page = item.pageNumber ?? item.meta?.pageStart
  const source = [item.sourceTitle, item.meta?.chapterTitle || (page ? t('chat.panels.highlight.pageN', { page }) : '')].filter(Boolean).join(' · ')
  return <div className="rs-chat-search-hit">
    <div className="rs-chat-result-meta">{source}</div>
    <div className="rs-chat-result-text">{item.content}</div>
    <div style={ACTIONS}>
      <ActionButton ui={ui} label={t('chat.panels.highlight.openSource')} icon="reader" onClick={() => uiStore.openReaderInMiniPanel(item.archiveId || item.filePath, item.content, { fromChat: true, pageNumber: item.archiveId ? page : undefined })} />
      <ActionButton ui={ui} label={t('chat.panels.highlight.editExcerpt')} icon="pencil" onClick={() => { uiStore.navigateToHighlights({ subView: 'cards', archiveId: item.archiveId ?? null, focusHighlightId: item.id, tagFilter: '' }); openWorkspace() }} />
      <ActionButton ui={ui} label={t('nav.staging.addToBoard')} icon="synapse" disabled={task.busy} onClick={() => void task.run(async () => {
        await rsApi.upsertSynapse({ id: `chat-highlight-${item.id}`, title, content: item.content, sourceRef: `highlight:${item.id}`, sourceTitle: item.sourceTitle, tags: item.tags, selected: true })
        uiStore.bumpRefresh()
        return t('chat.panels.result.addedToStaging')
      })} />
      <ActionButton ui={ui} label={t('chat.panels.highlight.addToFlashcard')} icon="vocab" disabled={task.busy} onClick={() => void task.run(async () => {
        await rsApi.enrollHighlightAsFlashcard(item.id)
        uiStore.bumpRefresh()
        return t('chat.panels.result.addedToFlashcards')
      })} />
    </div>
    <OperationFeedback {...task} />
  </div>
}

function KnowledgeLookup({ kind, ui, context }: { kind: 'global-search' | 'highlight-search' | 'mind-search'; ui: ButtonStyle; context: CatalogPanelContext }) {
  const { t } = useI18n()
  const { uiStore, openWorkspace } = context
  const label =
    kind === 'highlight-search'
      ? t('chat.panels.search.searchExcerpts')
      : kind === 'mind-search'
        ? t('chat.panels.search.searchMindOrNode')
        : t('chat.panels.search.searchKnowledgeBase')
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
    <div className="rs-chat-lookup-list" aria-label={t('chat.panels.search.searchResultsAria')}>
      {!result.archives.length && !result.highlights.length && !result.quickNotes.length && !result.mindMaps.length && (
        <span role="status">{t('chat.panels.search.noMatchedData')}</span>
      )}
      {result.archives.slice(0, 8).map((book) => (
        <div key={book.id} className="rs-chat-lookup-row">
          <div><strong>{book.title}</strong><div className="rs-chat-result-meta">{t('chat.panels.search.archiveMeta')}</div></div>
          <ActionButton ui={ui} label={t('chat.panels.result.openReader')} icon="reader" onClick={() => uiStore.openReaderInMiniPanel(book.id, undefined, { fromChat: true })} />
        </div>
      ))}
      {result.highlights.slice(0, 10).map((item) => <HighlightResult key={item.id} item={item} ui={ui} context={context} />)}
      {result.quickNotes.slice(0, 8).map((note) => (
        <div key={note.clientNoteId} className="rs-chat-lookup-row">
          <div><strong>{note.title}</strong><div className="rs-chat-result-meta">{note.kind === 'todo' ? t('chat.panels.search.todoMeta') : t('chat.panels.search.noteMeta')}</div></div>
          <ActionButton ui={ui} label={t('chat.panels.result.openItem')} icon="fileText" onClick={() => { uiStore.navigateToQuickNote(note.clientNoteId, note.kind); openWorkspace() }} />
        </div>
      ))}
      {result.mindMaps.slice(0, 10).map((map) => (
        <div key={`${map.docId}:${map.nodeId}`} className="rs-chat-lookup-row">
          <div><strong>{map.docTitle}</strong><div className="rs-chat-result-meta">{map.nodeText}</div></div>
          <ActionButton ui={ui} label={t('chat.panels.search.openMindNode')} icon="mind" onClick={() => { uiStore.navigateToMindMap(map.docId, map.nodeId); openWorkspace() }} />
        </div>
      ))}
    </div>
  )} />
}

function NoteList({ todo, ui, context }: { todo: boolean; ui: ReadingSpaceUiState; context: CatalogPanelContext }) {
  const { t, formatDate } = useI18n()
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
  const filterPlaceholder = todo ? t('chat.panels.notes.filterTodos') : t('chat.panels.notes.filterNotes')
  return <section className="rs-chat-lookup" aria-label={todo ? t('chat.panels.notes.todoListAria') : t('chat.panels.notes.noteListAria')}>
    <input type="search" className="rs-input" aria-label={filterPlaceholder} placeholder={filterPlaceholder} value={query} onChange={(event) => setQuery(event.target.value)} />
    {todo && (
      <label>
        <input type="checkbox" checked={includeCompleted} onChange={(event) => setIncludeCompleted(event.target.checked)} />
        {t('chat.panels.notes.showCompleted')}
      </label>
    )}
    <OperationFeedback busy={task.busy} error={task.error} />
    {task.error && <ActionButton ui={ui} label={t('chat.panels.notes.reload')} icon="refresh" onClick={() => void load()} />}
    {task.result && !items.length && (
      <span role="status">{todo ? t('chat.panels.notes.noMatchedTodos') : t('chat.panels.notes.noMatchedNotes')}</span>
    )}
    {!!items.length && <div className="rs-chat-lookup-list">
      {items.slice(0, 20).map((item) => (
        <div className="rs-chat-search-hit" key={item.clientNoteId}>
          <strong>{item.title}</strong>
          <div className="rs-chat-result-meta">
            {item.dueAt
              ? t('chat.panels.notes.reminderAt', { time: formatDate(item.dueAt, { dateStyle: 'medium', timeStyle: 'short' }) })
              : item.content.slice(0, 180)}
          </div>
          <div style={ACTIONS}>
            <ActionButton ui={ui} label={t('chat.panels.result.openItem')} icon="fileText" onClick={() => { uiStore.navigateToQuickNote(item.clientNoteId, item.kind); openWorkspace() }} />
            {todo && <ActionButton ui={ui} label={item.completed ? t('chat.panels.notes.reopenTodo') : t('chat.panels.notes.markDone')} icon="checkSquare" disabled={task.busy} onClick={() => void run(async () => {
              const { item: updated } = await rsApi.toggleTodo(item.clientNoteId)
              if (!updated) throw new Error(t('chat.panels.errors.todoNotFound'))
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
  const { t } = useI18n()
  const [source, setSource] = useState<'local' | OnlineDictionarySourceId>('local')
  return <section className="rs-chat-lookup" aria-label={t('chat.panels.dict.aria')}>
    <label className="rs-chat-field">
      {t('chat.panels.field.dictSource')}
      <select className="rs-input" value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
        <option value="local">{t('chat.panels.dict.sourceLocal')}</option>
        <option value="youdao">{t('chat.panels.dict.sourceYoudao')}</option>
        <option value="bing">{t('chat.panels.dict.sourceBing')}</option>
      </select>
    </label>
    <CatalogSearch key={source} ui={ui} label={t('chat.panels.dict.searchTerm')} load={async (term) => {
      if (source === 'local') {
        const hit = await rsApi.lookupTerm(term)
        return { word: hit.term, phonetic: hit.phonetic, definitions: hit.definitions }
      }
      const { result } = await rsApi.lookupOnlineDictionary(term, source)
      if (result.error) throw new Error(result.error)
      return { word: result.word || term, phonetic: result.ipas.join(' / '), definitions: result.senses.flatMap(({ pos, meanings }) => meanings.map((text) => pos ? `${pos} ${text}` : text)) }
    }} results={({ word, phonetic, definitions }) => <div className="rs-chat-search-hit">
      <strong>{word}{phonetic && ` · ${phonetic}`}</strong>
      {definitions.length ? <ul>{definitions.map((definition, index) => <li key={index}>{definition}</li>)}</ul> : <span role="status">{t('chat.panels.dict.noDefinition')}</span>}
    </div>} />
  </section>
}

function OverviewWidget({ kind, context }: { kind: 'pomodoro' | 'reading-goals' | 'focus-history' | 'library-overview'; context: CatalogPanelContext }) {
  const { t } = useI18n()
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
  if (!overview) return <span role="status">{t('chat.panels.overview.loadingData')}</span>
  if (kind === 'pomodoro') return <PomodoroClockWidget uiStore={uiStore} overview={overview} />
  if (kind === 'reading-goals') return <DailyReadingGoalsWidget uiStore={uiStore} overview={overview} onReloadOverview={refreshOverview} />
  if (kind === 'focus-history') return <PomodoroBoardWidget uiStore={uiStore} overview={overview} onReloadOverview={refreshOverview} />
  return <dl className="rs-chat-library-overview">
    {([
      ['archives', t('chat.panels.overview.archives'), overview.totalArchives],
      ['reading', t('chat.panels.overview.reading'), overview.readingArchives],
      ['finished', t('chat.panels.overview.finished'), overview.finishedArchives],
      ['highlights', t('chat.panels.overview.highlights'), overview.totalHighlights],
      ['quickNotes', t('chat.panels.overview.quickNotes'), overview.totalQuickNotes],
      ['pendingTodos', t('chat.panels.overview.pendingTodos'), overview.pendingTodos],
      ['mindMaps', t('chat.panels.overview.mindMaps'), overview.totalMindMaps],
      ['streakDays', t('chat.panels.overview.streakDays'), overview.streakDays],
    ] as const).map(([key, label, value]) => <div key={key}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

function ReplyLibrary({ context, ui }: { context: CatalogPanelContext; ui: ButtonStyle }) {
  const { locale, t } = useI18n()
  const [selection, setSelection] = useState<number>()
  const [excerpt, setExcerpt] = useState<string>()
  const { uiStore, turnNumber, sessionId, replyActions, getChatSnapshot, fillPrompt, openWorkspace } = context
  const task = useOperation<string>()
  const latest = extractTurnsFromChatSnapshot(getChatSnapshot?.(), locale).filter((turn) => turn.turnNumber < turnNumber && turn.assistantText.trim() &&
    !isChatOperationMenuRequest(turn.userText) && !/^#?rs$/i.test(turn.userText.trim())).slice(-8).reverse()
  const selected = latest.find((turn) => turn.turnNumber === selection) ?? latest[0]
  if (!selected) return <span role="status">{t('chat.panels.reply.noEarlierReply')}</span>
  const label = selected.userText.trim().split('\n')[0]?.slice(0, 48) || selected.assistantText.slice(0, 48)
  const stableSource = `${sessionId}-${selected.turnNumber}`
  return <section className="rs-chat-lookup" aria-label={t('chat.panels.reply.aria')}>
    <label className="rs-chat-field">
      {t('chat.panels.field.selectReply')}
      <select className="rs-input" value={selected.turnNumber} disabled={task.busy} onChange={(event) => {
        setSelection(Number(event.target.value))
        setExcerpt(undefined)
        task.clear()
      }}>
        {latest.map((turn) => <option key={turn.turnNumber} value={turn.turnNumber}>{(turn.userText.trim() || turn.assistantText).split('\n')[0].slice(0, 90)}</option>)}
      </select>
    </label>
    <div className="rs-chat-search-hit rs-chat-result-text">{selected.assistantText.slice(0, 700)}</div>
    {replyActions?.(selected.turnNumber)}
    <div style={ACTIONS}>
      <ActionButton ui={ui} label={t('chat.panels.reply.saveAsCard')} icon="highlights" disabled={task.busy} pressed={excerpt !== undefined}
        onClick={() => setExcerpt((value) => value === undefined ? selected.assistantText.slice(0, 1800) : undefined)} />
      {fillPrompt && (
        <ActionButton
          ui={ui}
          label={t('chat.panels.reply.quoteReply')}
          icon="link"
          onClick={() =>
            fillPrompt(
              t('chat.panels.reply.quoteReplyTemplate', {
                label,
                quoted: `> ${selected.assistantText.slice(0, 5000).replace(/\n/g, '\n> ')}`,
              }),
            )
          }
        />
      )}
    </div>
    {excerpt !== undefined && <form className="rs-chat-lookup" onSubmit={(event) => { event.preventDefault(); void task.run(async () => {
      const text = excerpt.trim()
      if (!text) throw new Error(t('chat.panels.errors.emptyExcerpt'))
      const sourceUrl = `dsh://session/${sessionId}#turn=${selected.turnNumber}`
      const { archive } = await rsApi.createArchive({
        id: `arc-chat-source-${stableSource}`,
        title: t('chat.panels.reply.archiveTitlePrefix', { label }),
        content: selected.assistantText,
        itemType: 'article',
        sourceUrl,
        tags: [t('chat.panels.reply.tagDshChat'), t('chat.panels.reply.tagChatExcerpt')],
      })
      const { highlight } = await rsApi.upsertHighlight({
        id: `hl-chat-reply-${stableSource}`,
        archiveId: archive.id,
        filePath: archive.notePath,
        sourceTitle: archive.title,
        sourceUrl,
        cardTitle: label,
        content: text,
        style: 'highlight',
        color: 'yellow',
        tags: [t('chat.panels.reply.tagChatExcerpt')],
      })
      uiStore.bumpRefresh()
      return highlight.id
    }) }}>
      <label className="rs-chat-field">
        {t('chat.panels.field.excerptToSave')}
        <textarea className="rs-input" rows={5} value={excerpt} maxLength={12000} disabled={task.busy} onChange={(event) => setExcerpt(event.target.value)} />
      </label>
      <div style={ACTIONS}><ActionButton ui={ui} label={t('chat.panels.reply.saveExcerpt')} icon="check" submit disabled={task.busy || !excerpt.trim()} /></div>
    </form>}
    <OperationFeedback {...task} result={task.result && <>
      <span>{t('chat.panels.result.savedExcerptCard')}</span>
      <ActionButton ui={ui} label={t('chat.panels.result.viewExcerptCard')} icon="highlights" onClick={() => {
        uiStore.navigateToHighlights({ subView: 'cards', archiveId: null, tagFilter: '', focusHighlightId: task.result }); openWorkspace()
      }} />
    </>} />
  </section>
}

function BackupDownload({ ui }: { ui: ButtonStyle }) {
  const { t } = useI18n()
  const task = useOperation<string>()
  return <div className="rs-chat-lookup">
    <div style={ACTIONS}>
      <ActionButton ui={ui} label={t('chat.panels.backup.downloadZip')} icon="download" disabled={task.busy} onClick={() => void task.run(async () => {
        const blob = await rsApi.downloadFullLibraryZip()
        downloadReadingSpaceFile(blob, `readingspace-library-${new Date().toISOString().slice(0, 10)}.zip`)
        return t('chat.panels.result.backupGenerated')
      })} />
    </div>
    <OperationFeedback {...task} />
  </div>
}

export function ChatCatalogPanel({ id, context, ui }: { id: ChatInlineOperation; context: CatalogPanelContext; ui: ReadingSpaceUiState }) {
  if (Object.hasOwn(TEXT_FORMS, id)) return <TextOperation kind={id as TextAction} context={context} ui={ui} />
  if (Object.hasOwn(BOOK_ACTION_KEYS, id)) return <BookPicker kind={id as BookAction} context={context} ui={ui} />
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
