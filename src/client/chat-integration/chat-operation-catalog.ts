import type { SettingsTabId, VisualChartSubTab } from '../../core/types.ts'
import { LOCALE_IDS, translateDynamic, type MessageKey, type ResolvedLocaleId } from '../../i18n/engine.ts'
import { getResolvedLocale } from '../../i18n/store.ts'
import type { RsIconName } from '../icons.tsx'
import type { SettingsDeepLinkTarget } from '../state.ts'

export type ChatInlineOperation =
  | 'import_pdf' | 'library' | 'resume' | 'collect_excerpts' | 'reading_reminder' | 'guide'
  | 'local-file' | 'web-import' | 'new-book'
  | 'book-reader' | 'pdf-page' | 'book-status' | 'book-tags' | 'book-highlights' | 'book-notes' | 'book-reference'
  | 'global-search' | 'highlight-search' | 'mind-search'
  | 'note-new' | 'todo-new' | 'note-list' | 'todo-list' | 'synapse-new'
  | 'mind-new' | 'mind-generate' | 'dictionary' | 'flashcards'
  | 'speak-text' | 'pomodoro' | 'reading-goals' | 'focus-history' | 'library-overview'
  | 'reply-library' | 'report-draft' | 'backup-zip'

type ChatOperationLink =
  | { kind: 'settings'; tab: SettingsTabId; focus?: SettingsDeepLinkTarget['focusSection'] }
  | { kind: 'weread'; tab: 'qr' | 'paste' }
  | { kind: 'mini'; panel: 'synapse' | 'audio' }
  | { kind: 'highlights'; tab: 'cards' | 'vocab' }
  | { kind: 'visual-charts'; subTab: VisualChartSubTab; openImporter?: boolean }
  | { kind: 'visual-sidebar' }
  | { kind: 'archive' | 'archive-batch' | 'backup-restore' | 'multi-turn' }

interface CatalogItem {
  label: string
  icon: RsIconName
  keywords?: string
}

export type ChatOperationEntry = CatalogItem & (
  | { id: ChatInlineOperation; link?: undefined }
  | { id: string; link: ChatOperationLink }
)

export interface OperationGroup {
  key: string
  label: string
  icon: RsIconName
  entries: readonly ChatOperationEntry[]
}

interface RawCatalogItem {
  labelKey: MessageKey
  icon: RsIconName
  keywordsKey?: MessageKey
}

type RawCatalogEntry = RawCatalogItem & (
  | { id: ChatInlineOperation; link?: undefined }
  | { id: string; link: ChatOperationLink }
)

interface RawOperationGroup {
  key: string
  labelKey: MessageKey
  icon: RsIconName
  entries: readonly RawCatalogEntry[]
}

const RAW_OPERATION_GROUPS: readonly RawOperationGroup[] = [
  { key: 'libraryImport', labelKey: 'chat.catalog.groups.libraryImport', icon: 'archive', entries: [
    { id: 'import_pdf', labelKey: 'chat.catalog.entries.importPdf', icon: 'fileText', keywordsKey: 'chat.catalog.entries.importPdfKw' },
    { id: 'local-file', labelKey: 'chat.catalog.entries.localFile', icon: 'upload', keywordsKey: 'chat.catalog.entries.localFileKw' },
    { id: 'web-import', labelKey: 'chat.catalog.entries.webImport', icon: 'link', keywordsKey: 'chat.catalog.entries.webImportKw' },
    { id: 'new-book', labelKey: 'chat.catalog.entries.newBook', icon: 'fileText', keywordsKey: 'chat.catalog.entries.newBookKw' },
    { id: 'library', labelKey: 'chat.catalog.entries.library', icon: 'search', keywordsKey: 'chat.catalog.entries.libraryKw' },
    { id: 'book-status', labelKey: 'chat.catalog.entries.bookStatus', icon: 'checkSquare', keywordsKey: 'chat.catalog.entries.bookStatusKw' },
    { id: 'book-tags', labelKey: 'chat.catalog.entries.bookTags', icon: 'tag', keywordsKey: 'chat.catalog.entries.bookTagsKw' },
    { id: 'bookshelf', labelKey: 'chat.catalog.entries.bookshelf', icon: 'archive', keywordsKey: 'chat.catalog.entries.bookshelfKw', link: { kind: 'archive' } },
    { id: 'book-batch', labelKey: 'chat.catalog.entries.bookBatch', icon: 'listOrdered', keywordsKey: 'chat.catalog.entries.bookBatchKw', link: { kind: 'archive-batch' } },
    { id: 'weread-sync', labelKey: 'chat.catalog.entries.wereadSync', icon: 'refresh', keywordsKey: 'chat.catalog.entries.wereadSyncKw', link: { kind: 'weread', tab: 'qr' } },
    { id: 'weread-paste', labelKey: 'chat.catalog.entries.wereadPaste', icon: 'fileText', keywordsKey: 'chat.catalog.entries.wereadPasteKw', link: { kind: 'weread', tab: 'paste' } },
  ] },
  { key: 'readingExcerpts', labelKey: 'chat.catalog.groups.readingExcerpts', icon: 'reader', entries: [
    { id: 'resume', labelKey: 'chat.catalog.entries.resume', icon: 'reader', keywordsKey: 'chat.catalog.entries.resumeKw' },
    { id: 'book-reader', labelKey: 'chat.catalog.entries.bookReader', icon: 'reader', keywordsKey: 'chat.catalog.entries.bookReaderKw' },
    { id: 'pdf-page', labelKey: 'chat.catalog.entries.pdfPage', icon: 'fileText', keywordsKey: 'chat.catalog.entries.pdfPageKw' },
    { id: 'collect_excerpts', labelKey: 'chat.catalog.entries.collectExcerpts', icon: 'synapse', keywordsKey: 'chat.catalog.entries.collectExcerptsKw' },
    { id: 'highlight-search', labelKey: 'chat.catalog.entries.highlightSearch', icon: 'search', keywordsKey: 'chat.catalog.entries.highlightSearchKw' },
    { id: 'book-highlights', labelKey: 'chat.catalog.entries.bookHighlights', icon: 'highlights', keywordsKey: 'chat.catalog.entries.bookHighlightsKw' },
    { id: 'book-notes', labelKey: 'chat.catalog.entries.bookNotes', icon: 'download', keywordsKey: 'chat.catalog.entries.bookNotesKw' },
    { id: 'manage-highlights', labelKey: 'chat.catalog.entries.manageHighlights', icon: 'highlights', keywordsKey: 'chat.catalog.entries.manageHighlightsKw', link: { kind: 'highlights', tab: 'cards' } },
    { id: 'reader-toolbar', labelKey: 'chat.catalog.entries.readerToolbar', icon: 'settings', keywordsKey: 'chat.catalog.entries.readerToolbarKw', link: { kind: 'settings', tab: 'appearance', focus: 'selection-toolbar' } },
    { id: 'annotation-colors', labelKey: 'chat.catalog.entries.annotationColors', icon: 'palette', keywordsKey: 'chat.catalog.entries.annotationColorsKw', link: { kind: 'settings', tab: 'reading', focus: 'highlight-palette' } },
  ] },
  { key: 'sparksStaging', labelKey: 'chat.catalog.groups.sparksStaging', icon: 'synapse', entries: [
    { id: 'note-new', labelKey: 'chat.catalog.entries.noteNew', icon: 'pencil', keywordsKey: 'chat.catalog.entries.noteNewKw' },
    { id: 'todo-new', labelKey: 'chat.catalog.entries.todoNew', icon: 'checkSquare', keywordsKey: 'chat.catalog.entries.todoNewKw' },
    { id: 'note-list', labelKey: 'chat.catalog.entries.noteList', icon: 'fileText' },
    { id: 'todo-list', labelKey: 'chat.catalog.entries.todoList', icon: 'checkSquare', keywordsKey: 'chat.catalog.entries.todoListKw' },
    { id: 'reading_reminder', labelKey: 'chat.catalog.entries.readingReminder', icon: 'calendar', keywordsKey: 'chat.catalog.entries.readingReminderKw' },
    { id: 'synapse-new', labelKey: 'chat.catalog.entries.synapseNew', icon: 'synapse', keywordsKey: 'chat.catalog.entries.synapseNewKw' },
    { id: 'synapse-open', labelKey: 'chat.catalog.entries.synapseOpen', icon: 'synapse', keywordsKey: 'chat.catalog.entries.synapseOpenKw', link: { kind: 'mini', panel: 'synapse' } },
  ] },
  { key: 'vocabFlashcards', labelKey: 'chat.catalog.groups.vocabFlashcards', icon: 'vocab', entries: [
    { id: 'dictionary', labelKey: 'chat.catalog.entries.dictionary', icon: 'vocab', keywordsKey: 'chat.catalog.entries.dictionaryKw' },
    { id: 'flashcards', labelKey: 'chat.catalog.entries.flashcards', icon: 'vocab', keywordsKey: 'chat.catalog.entries.flashcardsKw' },
    { id: 'vocab', labelKey: 'chat.catalog.entries.vocab', icon: 'vocab', keywordsKey: 'chat.catalog.entries.vocabKw', link: { kind: 'highlights', tab: 'vocab' } },
  ] },
  { key: 'mindMap', labelKey: 'chat.catalog.groups.mindMap', icon: 'mind', entries: [
    { id: 'mind-search', labelKey: 'chat.catalog.entries.mindSearch', icon: 'search', keywordsKey: 'chat.catalog.entries.mindSearchKw' },
    { id: 'mind-new', labelKey: 'chat.catalog.entries.mindNew', icon: 'mind', keywordsKey: 'chat.catalog.entries.mindNewKw' },
    { id: 'mind-generate', labelKey: 'chat.catalog.entries.mindGenerate', icon: 'sparkles', keywordsKey: 'chat.catalog.entries.mindGenerateKw' },
    { id: 'visual-sidebar-open', labelKey: 'chat.catalog.entries.visualSidebarOpen', icon: 'charts', keywordsKey: 'chat.catalog.entries.visualSidebarOpenKw', link: { kind: 'visual-sidebar' } },
    { id: 'visual-charts-library', labelKey: 'chat.catalog.entries.visualChartsLibrary', icon: 'charts', keywordsKey: 'chat.catalog.entries.visualChartsLibraryKw', link: { kind: 'visual-charts', subTab: 'saved' } },
    { id: 'visual-charts-history', labelKey: 'chat.catalog.entries.visualChartsHistory', icon: 'clock', keywordsKey: 'chat.catalog.entries.visualChartsHistoryKw', link: { kind: 'visual-charts', subTab: 'history' } },
    { id: 'visual-charts-import', labelKey: 'chat.catalog.entries.visualChartsImport', icon: 'download', keywordsKey: 'chat.catalog.entries.visualChartsImportKw', link: { kind: 'visual-charts', subTab: 'saved', openImporter: true } },
  ] },
  { key: 'audioFocus', labelKey: 'chat.catalog.groups.audioFocus', icon: 'volume', entries: [
    { id: 'speak-text', labelKey: 'chat.catalog.entries.speakText', icon: 'volume', keywordsKey: 'chat.catalog.entries.speakTextKw' },
    { id: 'audio-queue', labelKey: 'chat.catalog.entries.audioQueue', icon: 'volume', keywordsKey: 'chat.catalog.entries.audioQueueKw', link: { kind: 'mini', panel: 'audio' } },
    { id: 'pomodoro', labelKey: 'chat.catalog.entries.pomodoro', icon: 'timer', keywordsKey: 'chat.catalog.entries.pomodoroKw' },
    { id: 'reading-goals', labelKey: 'chat.catalog.entries.readingGoals', icon: 'checkSquare', keywordsKey: 'chat.catalog.entries.readingGoalsKw' },
    { id: 'focus-history', labelKey: 'chat.catalog.entries.focusHistory', icon: 'timer', keywordsKey: 'chat.catalog.entries.focusHistoryKw' },
    { id: 'library-overview', labelKey: 'chat.catalog.entries.libraryOverview', icon: 'home', keywordsKey: 'chat.catalog.entries.libraryOverviewKw' },
  ] },
  { key: 'chatHelp', labelKey: 'chat.catalog.groups.chatHelp', icon: 'clip', entries: [
    { id: 'reply-library', labelKey: 'chat.catalog.entries.replyLibrary', icon: 'clip', keywordsKey: 'chat.catalog.entries.replyLibraryKw' },
    { id: 'multi-clip', labelKey: 'chat.catalog.entries.multiClip', icon: 'clip', keywordsKey: 'chat.catalog.entries.multiClipKw', link: { kind: 'multi-turn' } },
    { id: 'book-reference', labelKey: 'chat.catalog.entries.bookReference', icon: 'link', keywordsKey: 'chat.catalog.entries.bookReferenceKw' },
    { id: 'guide', labelKey: 'chat.catalog.entries.guide', icon: 'helpCircle', keywordsKey: 'chat.catalog.entries.guideKw' },
    { id: 'report-draft', labelKey: 'chat.catalog.entries.reportDraft', icon: 'pencil', keywordsKey: 'chat.catalog.entries.reportDraftKw' },
  ] },
  { key: 'knowledgeSettings', labelKey: 'chat.catalog.groups.knowledgeSettings', icon: 'settings', entries: [
    { id: 'global-search', labelKey: 'chat.catalog.entries.globalSearch', icon: 'search', keywordsKey: 'chat.catalog.entries.globalSearchKw' },
    { id: 'backup-zip', labelKey: 'chat.catalog.entries.backupZip', icon: 'download', keywordsKey: 'chat.catalog.entries.backupZipKw' },
    { id: 'restore', labelKey: 'chat.catalog.entries.restore', icon: 'upload', keywordsKey: 'chat.catalog.entries.restoreKw', link: { kind: 'backup-restore' } },
    { id: 'appearance', labelKey: 'chat.catalog.entries.appearance', icon: 'palette', keywordsKey: 'chat.catalog.entries.appearanceKw', link: { kind: 'settings', tab: 'appearance' } },
    { id: 'dialogue', labelKey: 'chat.catalog.entries.dialogue', icon: 'settings', keywordsKey: 'chat.catalog.entries.dialogueKw', link: { kind: 'settings', tab: 'ai', focus: 'chat-integration' } },
    { id: 'note-organizer', labelKey: 'chat.catalog.entries.noteOrganizer', icon: 'wand', keywordsKey: 'chat.catalog.entries.noteOrganizerKw', link: { kind: 'settings', tab: 'ai', focus: 'note-organizer' } },
    { id: 'prompts-settings', labelKey: 'chat.catalog.entries.promptsSettings', icon: 'listOrdered', keywordsKey: 'chat.catalog.entries.promptsSettingsKw', link: { kind: 'settings', tab: 'ai', focus: 'chat-prompts' } },
    { id: 'ai-models', labelKey: 'chat.catalog.entries.aiModels', icon: 'cpu', keywordsKey: 'chat.catalog.entries.aiModelsKw', link: { kind: 'settings', tab: 'ai', focus: 'ai-models' } },
    { id: 'tts-settings', labelKey: 'chat.catalog.entries.ttsSettings', icon: 'volume', keywordsKey: 'chat.catalog.entries.ttsSettingsKw', link: { kind: 'settings', tab: 'tts' } },
    { id: 'library-storage', labelKey: 'chat.catalog.entries.libraryStorage', icon: 'folder', keywordsKey: 'chat.catalog.entries.libraryStorageKw', link: { kind: 'settings', tab: 'storage' } },
    { id: 'weread-connector', labelKey: 'chat.catalog.entries.wereadConnector', icon: 'weread', keywordsKey: 'chat.catalog.entries.wereadConnectorKw', link: { kind: 'settings', tab: 'connectors', focus: 'weread' } },
    { id: 'obsidian', labelKey: 'chat.catalog.entries.obsidian', icon: 'link', keywordsKey: 'chat.catalog.entries.obsidianKw', link: { kind: 'settings', tab: 'connectors', focus: 'obsidian' } },
    { id: 'dida', labelKey: 'chat.catalog.entries.dida', icon: 'calendar', keywordsKey: 'chat.catalog.entries.didaKw', link: { kind: 'settings', tab: 'connectors', focus: 'dida' } },
    { id: 'web-mn', labelKey: 'chat.catalog.entries.webMn', icon: 'link', keywordsKey: 'chat.catalog.entries.webMnKw', link: { kind: 'settings', tab: 'connectors', focus: 'web-mn' } },
    { id: 'about', labelKey: 'chat.catalog.entries.about', icon: 'info', keywordsKey: 'chat.catalog.entries.aboutKw', link: { kind: 'settings', tab: 'about' } },
  ] },
]

function materializeEntry(raw: RawCatalogEntry, locale: ResolvedLocaleId): ChatOperationEntry {
  const base: CatalogItem = {
    label: translateDynamic(locale, raw.labelKey),
    icon: raw.icon,
    ...(raw.keywordsKey ? { keywords: translateDynamic(locale, raw.keywordsKey) } : {}),
  }
  if (raw.link) {
    return { ...base, id: raw.id, link: raw.link }
  }
  return { ...base, id: raw.id }
}

function buildSearchCorpus(group: RawOperationGroup, entry: RawCatalogEntry): string {
  const chunks: string[] = []
  for (const loc of LOCALE_IDS) {
    chunks.push(translateDynamic(loc, group.labelKey))
    chunks.push(translateDynamic(loc, entry.labelKey))
    if (entry.keywordsKey) chunks.push(translateDynamic(loc, entry.keywordsKey))
  }
  return chunks.join(' ').normalize('NFKC').toLowerCase()
}

export function getChatOperationGroups(locale: ResolvedLocaleId = getResolvedLocale()): OperationGroup[] {
  return RAW_OPERATION_GROUPS.map((group) => ({
    key: group.key,
    label: translateDynamic(locale, group.labelKey),
    icon: group.icon,
    entries: group.entries.map((entry) => materializeEntry(entry, locale)),
  }))
}

const rawOperationEntries = RAW_OPERATION_GROUPS.flatMap(({ entries }) => entries)
const quickIds: ChatInlineOperation[] = ['import_pdf', 'library', 'resume', 'collect_excerpts', 'reading_reminder', 'guide']

export function getQuickChatOperations(locale: ResolvedLocaleId = getResolvedLocale()): ChatOperationEntry[] {
  return quickIds.flatMap((id) =>
    rawOperationEntries
      .filter((entry) => entry.id === id && !entry.link)
      .map((entry) => materializeEntry(entry, locale)),
  )
}

export const CHAT_OPERATION_GROUPS: readonly OperationGroup[] = getChatOperationGroups('zh-CN')
export const QUICK_CHAT_OPERATIONS: readonly ChatOperationEntry[] = getQuickChatOperations('zh-CN')

export function chatOperationLabel(id: ChatInlineOperation, locale: ResolvedLocaleId = getResolvedLocale()): string {
  const raw = rawOperationEntries.find((entry) => entry.id === id)
  return raw ? translateDynamic(locale, raw.labelKey) : id
}

export function searchChatOperations(
  query: string,
  locale: ResolvedLocaleId = getResolvedLocale(),
): OperationGroup[] {
  const terms = query.normalize('NFKC').trim().toLowerCase().split(/[\s,，、]+/u).filter(Boolean)
  return RAW_OPERATION_GROUPS.map((group) => ({
    key: group.key,
    label: translateDynamic(locale, group.labelKey),
    icon: group.icon,
    entries: group.entries
      .filter((entry) => {
        const text = buildSearchCorpus(group, entry)
        const compact = text.replace(/\s+/gu, '')
        return terms.every((term) => text.includes(term) || compact.includes(term))
      })
      .map((entry) => materializeEntry(entry, locale)),
  })).filter(({ entries }) => entries.length)
}
