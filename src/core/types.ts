/**
 * ReadingSpace for DeepSeek Harness — Unified Cross-Space Domain Model (v0.3 Flagship).
 *
 * Designed standalone-first around the core philosophy:
 * 「藏 (Archive) － 读 (Read) － 思 (Think) － 查 (Lookup) － 记 (Note) － 写 (Write) － 图 (Mind/Chart) － 朗 (Audio)」
 *
 * External connectors (Obsidian Vault mount/sync, ReadingSpace Web, MarginNote 4, Dida365/TickTick)
 * are strictly opt-in, generic, and disabled by default.
 */

import type { LanguagePreference } from '../i18n/types.ts'

export const READING_SPACE_WEB_PROTOCOL_VERSION = 2
export const DEFAULT_READING_SPACE_BRIDGE_PORT = 27124
export const MARGINNOTE_EXPORT_SCHEMA = 'reading-space.mn-export.v1'

export type { LanguagePreference }

export type SpaceId =
  | 'home'
  | 'archive'
  | 'reader'
  | 'highlights'
  | 'synapse'
  | 'mind'
  | 'charts'
  | 'audio'
  | 'data'
  | 'settings'

/**
 * Top-row horizontal collapsible floating mini-windows (`FloatingMiniDock`).
 * Automatically hides whichever panel matches the currently active main SpaceId.
 */
export type MiniDockPanelId = 'reader' | 'mind' | 'query' | 'synapse' | 'audio' | 'charts' | 'tools'

export type ArchiveItemType = 'markdown' | 'article' | 'book' | 'pdf' | 'epub'
export type ReadingStatus = 'unread' | 'reading' | 'finished'
export type ArchiveViewMode = 'card' | 'list'
export type ArchiveCardStyle = 'gallery' | 'classic'
export type SortDirection = 'asc' | 'desc'
export type ArchiveSortBy = 'lastRead' | 'createdAt' | 'progress' | 'noteCount' | 'readingTime' | 'title'
export type HighlightSortBy = 'bookOrder' | 'updated' | 'created' | 'commentCount'
export type WeReadRemoteDeletePolicy = 'ask' | 'tag' | 'delete'

export type AnnotationStyle = 'highlight' | 'underline' | 'wavy'
export type BuiltinHighlightColor = 'yellow' | 'green' | 'blue' | 'purple' | 'red'
export type CustomHighlightColor = `c-#${string}`
export type HighlightColor = BuiltinHighlightColor | CustomHighlightColor
export type HighlightSourceKind = 'native' | 'obsidian' | 'web' | 'marginnote' | 'dsh' | 'weread'

export type ButtonDisplayMode = 'both' | 'icon' | 'text'
export type SelectionToolbarRows = 'auto' | 1 | 2 | 3
export type ColorLabelsConfig = Record<BuiltinHighlightColor, string>

export interface HighlightPaletteItem {
  id: HighlightColor
  label: string
  hex: string
  builtin?: boolean
}

export interface EdgeCompanionVoiceInfo {
  id: string
  name: string
  lang: 'zh' | 'en' | 'ja'
  gender: 'female' | 'male'
  natural?: boolean
}

export interface EdgeCompanionStatus {
  running: boolean
  companionUrl: string
  connectedClients: number
  activated: boolean
  isEdgeBrowser: boolean
  voices: EdgeCompanionVoiceInfo[]
}

export interface ArchiveItem {
  id: string
  title: string
  author?: string
  itemType: ArchiveItemType
  readingStatus: ReadingStatus
  /** 0..100 reading progress percentage */
  progress: number
  /** Last read chapter index (EPUB) or 1-based page number (PDF) or scroll ratio */
  lastLocation?: {
    chapterIndex?: number
    pageNumber?: number
    scrollRatio?: number
  }
  notePath: string
  sourceUrl?: string
  coverColor: string
  /** Relative path to extracted real book cover image inside `.reading-space/covers/` */
  coverImage?: string
  /** Prevents re-scanning binary files that genuinely have no embedded cover */
  coverChecked?: boolean
  summary?: string
  tags: string[]
  createdAt: number
  updatedAt: number
  lastReadAt?: number
  /** True when user manually changed readingStatus locally so WeRead sync preserves it while recording remote status */
  localStatusOverride?: boolean
  wereadMeta?: WeReadArchiveMetadata
  /** Attached Markdown essence note path under `.reading-space/essence-notes/{archiveId}.md` (never clutters main shelf) */
  essenceDocPath?: string
  /** Last update epoch ms of the attached Markdown essence note */
  essenceUpdatedAt?: number
  /** Linked visual essence board `VisualChartDoc.id` (`kind: 'essence'`) for 1-click cross-space jump */
  essenceVisualChartId?: string
}

export interface WeReadArchiveMetadata {
  bookId: string
  accountVid?: string
  kind: 'book' | 'article'
  category?: string
  progress?: number
  progressCheckedAt?: number
  avatarCheckedAt?: number
  avatarCached?: boolean
  readingStatus?: ReadingStatus
  readingSeconds?: number
  lastReadAt?: number
  finishedAt?: number
  readerUrl?: string
  chapterCount?: number
  bookmarkCount?: number
  doodleCount?: number
  doodleChecked?: boolean
  thoughtCount?: number
  watermark?: string
  /** Tombstone list of synced highlight IDs deleted locally by the user so incremental sync never resurrects them */
  dismissedHighlightIds?: string[]
  /** Schema version marker once legacy out-of-order WeRead chapters & positions have been normalized */
  orderNormalizedVersion?: number
}

export interface ArchiveNoteMetrics {
  totalCards: number
  highlightCards: number
  doodleCards: number
  commentCount: number
  latestCardAt: number
}

export type HighlightFeatureFilter = 'doodle' | 'withComment' | 'noComment' | 'remoteDeleted'

export interface OptimizedComment {
  id: string
  content: string
  type: 'ai' | 'manual' | 'fusion'
  timestamp: string
  created: number
  updated: number
  /** Stable remote WeRead comment ID when synced from WeRead personal thoughts */
  wereadSourceId?: string
  /** True when user edited a synced WeRead thought locally (protected from sync/full overwrite) */
  localEdited?: boolean
  /** Preserved original WeRead thought text before local edit, shown on demand for comparison or 1-click restore */
  wereadOriginalContent?: string
  /** Attached image paths (`.reading-space/media-assets/...`) or DataURLs on this annotation comment */
  images?: string[]
}

// ── Cross-Format Precision Anchor Metadata (Compatible with Obsidian ReadingSpace shards) ──

export interface PdfNormalizedRect {
  page: number
  /** 0..1 normalized coordinates relative to page viewport width & height */
  x: number
  y: number
  w: number
  h: number
}

export interface PdfTextContextMeta {
  prefix?: string
  suffix?: string
}

export interface HighlightAnchorMeta {
  type?: 'markdown' | 'epub' | 'pdf' | 'dsh-chat'
  // Markdown & DSH Chat TextQuoteSelector fields
  exact?: string
  prefix?: string
  suffix?: string
  startOffset?: number
  endOffset?: number

  // DSH Conversation Turn origin fields (`dsh-session://<sessionId>`)
  sessionId?: string
  turn?: number
  messageId?: string
  role?: 'user' | 'assistant' | 'reasoning'
  wereadStyle?: { color: HighlightColor; style: AnnotationStyle }
  wereadLocalStyleOverride?: { color?: boolean; style?: boolean }

  // EPUB DOM Range fields (matching Obsidian `epub-highlight-manager.ts`)
  id?: string
  chapterIndex?: number
  chapterTitle?: string
  startContainerPath?: string
  startNodeIndex?: number
  endContainerPath?: string
  endNodeIndex?: number
  startContext?: string
  endContext?: string
  textPosition?: number
  textEndPosition?: number

  // PDF fields (matching Obsidian `pdf-highlight-manager.ts` + normalized rects + area crop)
  pageStart?: number
  pageEnd?: number
  normStart?: number
  normLength?: number
  context?: PdfTextContextMeta
  normRects?: PdfNormalizedRect[]
  /** Optional base64 PNG snapshot when user crops a formula/diagram/scanned region on PDF */
  cropImageDataUrl?: string
  /** Relative path inside `.reading-space/weread-assets/...` for synced WeRead Pencil/Doodle page snapshot */
  imageAssetPath?: string
  imageWidth?: number
  imageHeight?: number
  /** Source WeRead doodle snapshot URL used to detect remote doodle edits idempotently */
  wereadDoodleUrl?: string
  /** WeRead character range string (e.g. `"3537-3551"`) for in-chapter position ordering */
  wereadRange?: string
  /** WeRead chapter index/uid for book-order sorting */
  chapterIdx?: number
  /** Remote creation/update timestamps (epoch ms) from WeRead */
  remoteCreatedAt?: number
  remoteUpdatedAt?: number
  /** Epoch ms when remote deletion was detected while retaining the local card with `#远端已删` */
  wereadRemoteDeletedAt?: number
  /** Tombstone list of `wr-cmt:*` comment IDs deleted locally on this card */
  dismissedWeReadCommentIds?: string[]
  range?: {
    startPage?: number
    endPage?: number
    startPos?: { x?: number; y?: number } | null
    endPos?: { x?: number; y?: number } | null
  } | null
}

export interface OptimizedHighlight {
  id: string
  content: string
  cardTitle?: string
  parentCardId?: string
  archiveId?: string
  position?: number
  endPosition?: number
  originalLength?: number
  created: number
  updated: number
  filePath: string
  style?: AnnotationStyle
  color?: HighlightColor
  comments?: OptimizedComment[]
  /** Optional user-attached images on the highlight card itself */
  images?: string[]
  tags?: string[]
  linkedMindMapIds?: string[]
  lastSeen?: number
  deleted?: boolean
  sourceKind?: HighlightSourceKind
  sourceUrl?: string
  sourceTitle?: string
  pageNumber?: number
  meta?: HighlightAnchorMeta
}

export type VocabMasteryLevel = 'learning' | 'reviewing' | 'mastered'
export type FlashcardKind = 'vocab' | 'highlight'

export interface LookupMarkRecord {
  id: string
  filePath: string
  archiveId?: string
  sourceTitle?: string
  term: string
  brief: string
  detailMd?: string
  templateId?: string
  sentence?: string
  chapterIndex?: number
  pageNumber?: number
  prefix?: string
  suffix?: string
  cardKind?: FlashcardKind
  linkedHighlightId?: string
  /** 是否收入「生词与术语本 / 闪卡」；历史老记录缺省视为 true，false 表示仅保留查词虚线留痕 */
  inVocabBook?: boolean
  mastery?: VocabMasteryLevel
  reviewCount?: number
  lastReviewedAt?: number
  nextReviewAt?: number
  srsIntervalDays?: number
  createdAt: number
  updatedAt: number
}

export interface HighlightSpaceData {
  version: string
  lastModified: number
  highlights: Record<string, OptimizedHighlight>
}

export interface FileMappingData {
  version: string
  mapping: Record<string, string>
  lastUpdated: number
}

export interface QuickNoteSourceContext {
  title: string
  url: string
}

export type TodoPriorityLevel = 'high' | 'medium' | 'low' | 'none'
export type TodoRecurrenceRule = 'none' | 'daily' | 'weekly'

export interface QuickNotePayload {
  protocolVersion?: number
  clientNoteId: string
  kind?: 'note' | 'todo'
  completed?: boolean
  linkedArchiveId?: string
  linkedHighlightId?: string
  /** Optional reminder / due timestamp in epoch ms */
  dueAt?: number | null
  /** Last timestamp when reminder notification fired */
  remindedAt?: number | null
  recurrence?: TodoRecurrenceRule
  priority?: TodoPriorityLevel
  externalTaskId?: string
  externalProjectId?: string
  externalTaskUrl?: string
  notePath?: string
  baseContentHash?: string
  targetFolder?: string
  title: string
  content: string
  tags: string[]
  images?: string[]
  sourceContext?: QuickNoteSourceContext
  createdAt?: string
  updatedAt?: string
}

export interface QuickNoteRecord {
  clientNoteId: string
  kind: 'note' | 'todo'
  completed: boolean
  linkedArchiveId?: string
  linkedHighlightId?: string
  dueAt?: number
  remindedAt?: number
  recurrence?: TodoRecurrenceRule
  priority?: TodoPriorityLevel
  externalTaskId?: string
  externalProjectId?: string
  externalTaskUrl?: string
  notePath: string
  title: string
  content: string
  tags: string[]
  images?: string[]
  sourceContext?: QuickNoteSourceContext
  createdAt: string
  updatedAt: string
  lastSyncedAt: string
  contentHash: string
}

export interface SynapsePromptItem {
  id: string
  title: string
  content: string
  tags: string[]
  images?: string[]
  sourceRef?: string
  sourceUrl?: string
  sourceTitle?: string
  selected?: boolean
  /** Epoch ms if pinned to top (matching `readingspace-web` PromptBufferPanel) */
  pinnedAt?: number
  /** Epoch ms if marked completed/archived (matching `readingspace-web` PromptBufferPanel) */
  completedAt?: number
  createdAt: string
  updatedAt: string
}

// ── XMind-Grade MindMap Model (Compatible with Obsidian `space-mind` + Floating Topics & Relationships) ──

export type MindConnectorMode = 'rounded' | 'smooth' | 'elbow'
export type MindArrangeMode = 'both' | 'right' | 'left'
export type MindBranchDir = 'left' | 'right'
export type MindCardStyle = 'classic' | 'minimal-underline' | 'filled-pill' | 'crisp-outline' | 'compact'

export type ToolbarId =
  | 'workbench-header'
  | 'selection-toolbar'
  | 'reader-toolbar'
  | 'reader-card-toolbar'
  | 'mindmap-toolbar'
  | 'mind-node-toolbar'
  | 'synapse-toolbar'

export type ReaderPageWidth = 'narrow' | 'standard' | 'wide' | 'full'
export type ReaderFontFamily = 'default' | 'serif' | 'kai' | 'sans'
export type ReaderPaperTone = 'theme' | 'pure' | 'sepia' | 'green' | 'gray' | 'night'
export type ReaderPagingMode = 'scroll' | 'columns'

export interface ReaderTypographyPrefs {
  fontSize: number
  lineHeight: number
  pageWidth: ReaderPageWidth
  fontFamily: ReaderFontFamily
  paperTone: ReaderPaperTone
  pagingMode: ReaderPagingMode
  fusionCardEnabled: boolean
  /** 划词快解/快译/词典后是否在正文自动画蓝色查词虚线（默认开启） */
  autoUnderlineOnLookup: boolean
  /** 划词查词时是否同步自动收入生词与术语本（默认关闭） */
  autoAddLookupToVocabBook: boolean
}

export interface ReadingGoalsConfig {
  dailyMinutesTarget: number
  dailyHighlightsTarget: number
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
}

export type HomeWidgetId =
  | 'stats-overview'
  | 'pomodoro-clock'
  | 'daily-goals'
  | 'pomodoro-board'
  | 'vocab-flashcard'
  | 'recent-reading'
  | 'quick-capture'
  | 'daily-review'
  | 'mini-audio'
  | 'synapse-preview'
  | 'mind-tags'
  | 'activity-heatmap'

export type HomeWidgetSize = 'S' | 'M' | 'L'

export interface HomeWidgetLayoutItem {
  id: HomeWidgetId
  visible: boolean
  size: HomeWidgetSize
}

export interface PomodoroHistoryEntry {
  id: string
  endedAt: number
  focusSeconds: number
  archiveId?: string
  notePath?: string
  noteName?: string
  rotten?: boolean
  phase?: 'focus' | 'shortBreak' | 'longBreak'
}

export type SynapseConvertBehavior = 'ask' | 'move' | 'keep'
export type MiniDockChatCorner = 'bottom-right' | 'top-right' | 'bottom-left' | 'top-left'

export interface WeReadAuthSessionInfo {
  loggedIn: boolean
  vid?: string
  userName?: string
  avatar?: string
  updatedAt?: number
}

export interface WeReadQrLoginState {
  uid: string
  qrUrl: string
  qrSvgDataUrl: string
  status: 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error'
  message?: string
  session?: WeReadAuthSessionInfo
}

export interface WeReadRemoteBookItem {
  bookId: string
  title: string
  author?: string
  cover?: string
  category?: string
  noteCount: number
  reviewCount: number
  bookmarkCount: number
  readUpdateTime?: number
  lastReadAt?: number
  finishReading?: boolean
  progress?: number
  readingSeconds?: number
  kind?: WeReadArchiveMetadata['kind']
  syncStatus?: 'new' | 'updated' | 'current'
}

export interface WeReadRemoteBookPreview {
  bookId: string
  title: string
  author?: string
  cover?: string
  chapterCount: number
  bookmarkCount: number
  reviewCount: number
  doodleCount?: number
  metadata?: WeReadArchiveMetadata
  bookReviews?: Array<{ text: string; stars?: number }>
  readingSecondsByDay?: Record<string, number>
  /** False when a shelf-only preview did not read the remote notes. */
  notesComplete?: boolean
  entries: Array<
    WeReadParsedEntry & {
      bookmarkId?: string
      reviewId?: string
      chapterUid?: number
      chapterIdx?: number
      wereadRange?: string
      remoteCreatedAt?: number
      remoteUpdatedAt?: number
      thoughts?: Array<{
        reviewId: string
        content: string
        createdAt?: number
        updatedAt?: number
      }>
      color?: HighlightColor
      style?: AnnotationStyle
      pencilImageUrl?: string
      pencilImageWidth?: number
      pencilImageHeight?: number
    }
  >
}

export interface WeReadPendingRemoteDeleteGroup {
  archiveId: string
  bookId: string
  bookTitle: string
  highlightIds: string[]
  protectedHighlightIds: string[]
  detectedAt: number
}

export interface WeReadRateGuardWarning {
  triggered: boolean
  reason: string
  recentManualCount10m: number
  lastManualSyncAt?: number
  lastFullSyncAt?: number
  targetBookCount?: number
}

export interface WeReadSyncBatchResult {
  results: WeReadImportResult[]
  failures: Array<{ bookId: string; title: string; message: string }>
  pausedReason?: string
  totalBooks: number
  totalHighlights: number
  totalThoughts: number
  pendingRemoteDeletes?: WeReadPendingRemoteDeleteGroup[]
}

export type WeReadSyncMode = 'incremental' | 'full'

export interface WeReadSyncJob {
  id: string
  mode: WeReadSyncMode
  state: 'running' | 'stopping' | 'stopped' | 'completed' | 'failed' | 'paused' | 'interrupted'
  canResume?: boolean
  total?: number
  processed: number
  skipped: number
  updated: number
  highlights: number
  pendingRemoteDeleteCount?: number
  taggedRemoteDeleted?: number
  removedRemoteDeleted?: number
  failures: WeReadSyncBatchResult['failures']
  updatedBooks: Array<{ bookId: string; progress?: number }>
  currentTitle?: string
  message?: string
  startedAt: number
  updatedAt: number
  finishedAt?: number
}

export interface WeReadSyncJobStatus {
  busy: boolean
  job?: WeReadSyncJob
  attachedExisting?: boolean
}

export type WeReadSyncSchedule = 'off' | 'startup' | '6h' | '12h' | 'daily'

export interface WeReadSyncOptions {
  schedule: WeReadSyncSchedule
  includeShelf: boolean
  includeDailyReading: boolean
  remoteDeletePolicy?: WeReadRemoteDeletePolicy
}

export interface WeReadSyncStatus extends WeReadSyncOptions {
  lastAttemptAt?: number
  lastSyncedAt?: number
  nextRunAt?: number
  pauseReason?: string
  retryAfterAt?: number
  canRecheckAuthorization?: boolean
  hasSavedCredentials?: boolean
  dailyReadingAvailable?: boolean
  recentManualCount10m?: number
  lastManualSyncAt?: number
  lastFullSyncAt?: number
  pendingRemoteDeletes?: WeReadPendingRemoteDeleteGroup[]
}

export interface WeReadParsedEntry {
  quote: string
  thought?: string
  chapter?: string
  timestamp?: string
}

export interface WeReadImportPreview {
  bookTitle: string
  author?: string
  chapterCount: number
  highlightCount: number
  thoughtCount: number
  entries: WeReadParsedEntry[]
}

export interface WeReadImportResult {
  archive: ArchiveItem
  importedHighlights: number
  thoughtCount: number
  doodleCount?: number
  chapterCount: number
  remoteDeletedIds?: string[]
  protectedRemoteDeletedIds?: string[]
  taggedRemoteDeletedCount?: number
  removedRemoteDeletedCount?: number
}

export interface MindGroupFrame {
  id: string
  title?: string
  nodeIds: string[]
  color?: string
  padding?: number
}

export interface MindRelationship {
  id: string
  fromId: string
  toId: string
  label?: string
  color?: string
}

export interface MindMapNode {
  id: string
  text: string
  note?: string
  color?: string
  collapsed?: boolean
  dir?: MindBranchDir
  offsetX?: number
  offsetY?: number
  /** World canvas coordinates when detached as an XMind-style Free-Floating Topic */
  freeX?: number
  freeY?: number
  /** XMind-style priority & status badges: `'P1' | 'P2' | 'P3' | 'star' | 'question' | 'done'` */
  markers?: string[]
  /** Optional attached image DataURL or local asset URL rendered inside the node card */
  imageUrl?: string
  linkedHighlightId?: string
  linkedArchiveId?: string
  children: MindMapNode[]
}

export interface MindMapDoc {
  id: string
  title: string
  description?: string
  linkedArchiveId?: string
  connectorMode?: MindConnectorMode
  arrangeMode?: MindArrangeMode
  cardStyle?: MindCardStyle
  groupFrames?: MindGroupFrame[]
  /** Detached free-floating topic trees placed anywhere on the infinite canvas */
  floatingTopics?: MindMapNode[]
  /** Cross-branch dashed bezier relationship arrows */
  relationships?: MindRelationship[]
  root: MindMapNode
  createdAt: number
  updatedAt: number
}

export type VisualChartKind =
  | 'diagram'
  | 'comparison'
  | 'process'
  | 'chart'
  | 'summary'
  | 'interactive'
  | 'essence'
export type VisualChartSourceKind = 'chat_reply' | 'manual_import'
export type VisualChartSubTab = 'session' | 'history' | 'saved'

export interface VisualChartDoc {
  id: string
  title: string
  summary?: string
  kind: VisualChartKind
  widgetCode: string
  tags: string[]
  /** True when explicitly bookmarked into Saved Library (`true` by default for legacy files & manual imports; `false` for auto-archived chat history). */
  starred?: boolean
  sourceKind?: VisualChartSourceKind
  sessionId?: string
  turn?: number
  linkedArchiveId?: string
  createdAt: number
  updatedAt: number
}

// ── EPUB Structured Reader Payload ──

export interface EpubTocItem {
  id: string
  label: string
  href: string
  chapterIndex: number
  children?: EpubTocItem[]
}

export interface EpubBookSummary {
  archiveId: string
  title: string
  creator?: string
  language?: string
  publisher?: string
  chapterCount: number
  chapters: Array<{ index: number; id: string; href: string; title: string }>
  toc: EpubTocItem[]
}

// ── Quick Query Floating Window & Micro-Templates (Native DSH Dual-Engine + Per-Template Model) ──

export type QuickQueryEngineMode = 'fast-llm' | 'dsh-agent'

export interface QuickQueryTemplate {
  id: string
  label: string
  shortLabel?: string
  icon?: string
  engine: QuickQueryEngineMode
  builtin?: boolean
  enabled: boolean
  /** True for dedicated surface actions like `card-explain` (margin card button) that shouldn't crowd the selection capsule bar */
  hiddenInCapsule?: boolean
  /** Optional per-template DSH model route override */
  modelOverride?: DshModelRoute | null
  /** Supports `{selectedText}`, `{context}`, `{bookTitle}`, `{location}` */
  prompt: string
}

export type OnlineDictionarySourceId = 'youdao' | 'bing'

export interface OnlineDictionarySense {
  pos?: string
  meanings: string[]
}

export interface OnlineDictionaryAudio {
  label: string
  url: string
}

export interface OnlineDictionaryResult {
  source: OnlineDictionarySourceId
  sourceName: string
  query: string
  word: string
  found: boolean
  ipas: string[]
  audio: OnlineDictionaryAudio[]
  senses: OnlineDictionarySense[]
  inflections?: string[]
  phrases?: string[]
  examples?: string[]
  markdown: string
  sourceUrl: string
  error?: string
}

export type BackupRestoreMode = 'merge' | 'replace'

export interface BackupImportResult {
  mode: BackupRestoreMode
  includedFiles: boolean
  restoredFiles: number
  counts: {
    archives: number
    highlights: number
    lookupMarks: number
    quickNotes: number
    synapse: number
    mindMaps: number
    activityDays: number
  }
}

// ── Neural Speech & Multi-Cloud TTS Configuration (`smart-audio` + Azure Official Edge Voices) ──

export interface ReadingSpaceStatusNotice {
  kind: 'flashcards' | 'weread' | 'restore'
  message: string
}

export type TtsProviderKind = 'edge' | 'https' | 'browser'
export type TtsCloudPresetId = 'azure' | 'openai' | 'dashscope' | 'siliconflow' | 'custom'

export interface TtsEngineConfig {
  provider: TtsProviderKind
  /** Default Edge Neural voice, e.g. `zh-CN-XiaoxiaoNeural`, `zh-CN-YunxiNeural`, `en-US-JennyNeural` */
  edgeVoice: string
  /** Structured cloud AI voice provider preset when `provider === 'https'` */
  httpsPreset?: TtsCloudPresetId
  /** Custom HTTPS TTS endpoint (Azure Speech, OpenAI `/v1/audio/speech`, DashScope Qwen-TTS, SiliconFlow, etc.) */
  httpsEndpoint: string
  httpsApiKey: string
  httpsModel: string
  httpsVoice: string
}

export interface DshModelRoute {
  provider: string
  model: string
}

export interface DshConfiguredModelOption {
  provider: string
  providerName: string
  model: string
  modelName: string
  isDefault?: boolean
}

export interface AiPromptsConfig {
  /** Supports `{bookTitle}`, `{scopeLabel}`, `{sourceText}` */
  mindMapAutoGenPrompt: string
  /** Appended when clicking `让 AI 考考我` on Daily Review card */
  reviewQuizPrompt: string
  /** Appended when clicking `发给 AI 协同推演` in Mind Space */
  mindMapCollabPrompt: string
  /** Default follow-up prefix appended below `> quote` when clicking `引用` (default: `'追问：'`) */
  quoteFollowUpPrefix?: string
}

export interface ReadingActivityDay {
  /** YYYY-MM-DD */
  date: string
  readingMinutes: number
  highlightsCreated: number
  notesCreated: number
  checkedIn?: boolean
  pomodorosCompleted?: number
}

export interface LookupResult {
  term: string
  phonetic?: string
  definitions: string[]
  relatedHighlights: Array<{ id: string; content: string; sourceTitle: string; filePath: string }>
}

export interface GlobalSearchResult {
  query: string
  archives: ArchiveItem[]
  highlights: OptimizedHighlight[]
  quickNotes: QuickNoteRecord[]
  mindMaps: Array<{ docId: string; docTitle: string; nodeId: string; nodeText: string }>
  visualCharts?: VisualChartDoc[]
}

// ── Opt-in External Ecosystem Connectors (Disabled by Default & 100% Generic for All Users!) ──

export type ObsidianIntegrationMode = 'mount' | 'sync'
export type IconStyle = 'lucide' | 'emoji'
export type RsSkinId = 'classic' | 'nebula' | 'feather'
export type RsThemeId =
  | 'editorial-ink'
  | 'linear-slate'
  | 'warm-craft'
  | 'violet-ink'
  | 'emerald-mint'
  | 'yunmoor-blue'
  | 'amber-gilt'
export type RsColorMode = 'auto' | 'light' | 'dark'
export type HeatmapPaletteId = 'forest' | 'ocean' | 'amber' | 'twilight' | 'coral' | 'theme'
export type SettingsTabId = 'appearance' | 'reading' | 'ai' | 'tts' | 'storage' | 'connectors' | 'about'
export type DidaServerRegion = 'dida365' | 'ticktick'

export interface IntegrationsConfig {
  /** Default false: do NOT scan or connect to Obsidian unless explicitly turned on. */
  obsidianEnabled: boolean
  /** Option A ('mount'): share folder directly; Option B ('sync'): keep standalone library and import/export. */
  obsidianMode: ObsidianIntegrationMode
  /** Selected Obsidian Vault path when obsidianEnabled is true. */
  obsidianVaultPath: string
  /** Default false: do NOT open port 27124 unless user enables Web / MarginNote connector. */
  webMnBridgeEnabled: boolean
  bridgePort: number
  bridgeToken: string
  /** Generic opt-in Dida365 / TickTick Official OpenAPI task connector (disabled by default). */
  didaEnabled?: boolean
  didaServer?: DidaServerRegion
  didaAccessToken?: string
  didaProjectId?: string
  didaAutoSync?: boolean
  /** Automatically sync edits & completion status back to Dida365 / TickTick (default true when didaEnabled) */
  didaSyncUpdates?: boolean
  /** Optional: also delete remote Dida365 / TickTick task when deleting local todo (default false) */
  didaSyncDelete?: boolean
}

export type HighlightCardLayout = 'grid' | 'masonry'

export type ExcerptAutoMindGroupMode = 'selected-node' | 'toc-chapter' | 'root'

export type ExcerptAutoMindWriteAction = 'child' | 'merge'

export interface ReadingStatusStyleItem {
  color: string
  icon: string
}

export type ReadingStatusStylesConfig = Record<ReadingStatus, ReadingStatusStyleItem>

export const DEFAULT_READING_STATUS_STYLES: ReadingStatusStylesConfig = {
  reading: { color: '#2563EB', icon: 'reader' },
  unread: { color: '#D97706', icon: 'clock' },
  finished: { color: '#059669', icon: 'check' },
}

export function normalizeReadingStatusStyles(raw: unknown): ReadingStatusStylesConfig {
  const src = raw && typeof raw === 'object' ? (raw as Partial<Record<ReadingStatus, Partial<ReadingStatusStyleItem>>>) : {}
  const normOne = (key: ReadingStatus): ReadingStatusStyleItem => {
    const def = DEFAULT_READING_STATUS_STYLES[key]
    const item = src[key]
    const color =
      typeof item?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color.trim())
        ? item.color.trim().toUpperCase()
        : def.color
    const icon =
      typeof item?.icon === 'string' && /^[a-zA-Z][a-zA-Z0-9]{1,28}$/.test(item.icon.trim())
        ? item.icon.trim()
        : def.icon
    return { color, icon }
  }
  return {
    reading: normOne('reading'),
    unread: normOne('unread'),
    finished: normOne('finished'),
  }
}

export interface ReadingSpacePluginConfig {
  chatAliases?: string[]
  chatPrompts?: import('./chat-shortcuts.ts').ChatPromptEntry[]
  chatIntegration?: Partial<import('./chat-shortcuts.ts').ChatIntegrationSettings>
  /** Dedicated standalone ReadingSpace library directory (`~/.dsh/readingspace`). */
  standaloneLibraryPath: string
  /** Default UI presentation mode when clicking top bar button. */
  defaultPresentation: 'workspace' | 'companion'
  /** Interface language (`'auto'` follows DSH host / system, or explicit `'zh-CN'` / `'en'` / `'ja'`). */
  language?: LanguagePreference
  /** Structural UI skin paradigm (`'classic'` | `'nebula'` | `'feather'`, `'classic'` by default). */
  uiSkin?: RsSkinId
  /** Visual color palette preset across all spaces (`'editorial-ink'` by default). */
  theme: RsThemeId
  /** Light/dark appearance strategy (`'auto'` follows DSH host, or explicit `'light'` / `'dark'`). */
  colorMode: RsColorMode
  /** Preferred color ramp for the Home Activity Heatmap (`'forest'` by default). */
  heatmapPalette?: HeatmapPaletteId
  /** UI icon set across navigation & spaces (`'lucide'` by default, or `'emoji'`). */
  iconStyle: IconStyle
  /** Global action button rendering style (`'both'` icon+text, `'icon'` only, or `'text'` only). */
  buttonDisplayMode: ButtonDisplayMode
  selectionToolbarRows?: SelectionToolbarRows
  /** Customizable semantic names for the 5 built-in highlight colors. */
  colorLabels: ColorLabelsConfig
  /** Extensible highlight color palette (5 built-in semantic colors + up to 7 custom `c-#rrggbb` colors, max 12). */
  highlightPalette?: HighlightPaletteItem[]
  /** User-customized order of top/side space navigation tabs. */
  navTabOrder?: SpaceId[]
  /** Space navigation tabs hidden by the user (`'settings'` is always kept visible). */
  hiddenNavTabs?: SpaceId[]
  /** Per-toolbar hidden button keys configured in-place on each toolbar. */
  toolbarHiddenItems?: Partial<Record<ToolbarId, string[]>>
  /** Default visual card style for MindMap nodes. */
  defaultMindCardStyle?: MindCardStyle
  /** Preferred view mode in Archive Space (`'card'` | `'list'`, `'card'` by default). */
  archiveViewMode?: ArchiveViewMode
  /** Preferred card layout in Archive Space (`'gallery'` | `'classic'`, `'gallery'` by default). */
  archiveCardStyle?: ArchiveCardStyle
  /** Default sort field in Archive Space (`'lastRead'` by default). */
  archiveSortBy?: ArchiveSortBy
  /** Default sort direction in Archive Space (`'desc'` by default). */
  archiveSortOrder?: SortDirection
  /** Default sort field in Highlight Cards Space when viewing all books (`'updated'` by default). */
  highlightSortBy?: HighlightSortBy
  highlightViewMode?: ArchiveViewMode
  /** Preferred layout when `highlightViewMode === 'card'` (`'grid'` | `'masonry'`, `'grid'` by default). */
  highlightCardLayout?: HighlightCardLayout
  /** Default sort direction in Highlight Cards Space (`'desc'` by default). */
  highlightSortOrder?: SortDirection
  /** Whether to show timestamps directly on highlight/archive card faces (`false` by default). */
  showCardTimestamp?: boolean
  /** Whether to show `#tag` chips directly on highlight card corners (`false` by default; tags live in `更多 -> 标签`). */
  showCardTags?: boolean
  /** User-customizable colors and icons for each reading status (`reading` / `unread` / `finished`). */
  readingStatusStyles?: ReadingStatusStylesConfig
  /** Customizable iPhone-style Home Overview widget layout (order, visibility, S/M/L size). */
  homeWidgets?: HomeWidgetLayoutItem[]
  /** Default action when converting a Synapse staging item into a QuickNote/Todo (`'ask'` | `'move'` | `'keep'`). */
  synapseConvertBehavior?: SynapseConvertBehavior
  /** Default corner anchor for collapsed FloatingMiniDock capsules when viewing DSH Chat (`'bottom-right'` by default). */
  miniDockChatCorner?: MiniDockChatCorner
  /** Whether the `停靠角` launcher capsule stays persistently visible in DSH Chat even when all mini-panels are closed (`true` by default). */
  persistentMiniDock?: boolean
  /** Preferred annotation style for Reader continuous `划词入导图` mode (`'highlight'` by default). */
  readerAutoMindStyle?: AnnotationStyle
  /** Preferred highlight color for Reader continuous `划词入导图` mode (`'yellow'` by default). */
  readerAutoMindColor?: HighlightColor
  /** Grouping strategy for Reader continuous `划词入导图` mode (`'selected-node'` by default). */
  readerAutoMindGroupMode?: ExcerptAutoMindGroupMode
  /** Node write mode for Reader continuous `划词入导图` mode (`'child'` by default, or `'merge'` into target card). */
  readerAutoMindWriteAction?: ExcerptAutoMindWriteAction
  /** Whether Pomodoro phase completion plays a gentle chime (`true` by default). */
  pomodoroSoundEnabled?: boolean
  /** Default speech playback rate (`0.75` - `2.5`). */
  ttsRate: number
  /** Whether finishing a regular audio queue track automatically advances to the next track (`false` by default). */
  audioQueueAutoContinue?: boolean
  /** Neural & HTTPS TTS voice engine configuration. */
  tts: TtsEngineConfig
  /** Ordered prompt micro-templates shown in AI Lookup Floating Window (each supports independent `modelOverride`). */
  quickTemplates: QuickQueryTemplate[]
  /** When `true`, all AI Quick Query & Card Explain actions use `quickQueryModelOverride` (or DSH default) uniformly. */
  quickQueryUnifiedModel?: boolean
  /** @deprecated Migrated automatically into `quickTemplates` (`quick-explain` `modelOverride`). */
  quickExplainModelOverride?: DshModelRoute | null
  /** @deprecated Migrated automatically into `quickTemplates` (`quick-translate` `modelOverride`). */
  quickTranslateModelOverride?: DshModelRoute | null
  /** Master default model override for all `AI 速查` sub-features unless overridden on a specific template row. */
  quickQueryModelOverride?: DshModelRoute | null
  /** Master default model override for Auto-Generate MindMap. */
  mindMapModelOverride?: DshModelRoute | null
  /** Customizable global AI prompts (MindMap generation, Daily Review quiz, MindMap collaboration). */
  aiPrompts: AiPromptsConfig
  /** Annotation symbol library (14 defaults), multi-mode organizer skill presets, and save preferences. */
  noteOrganizer?: import('./note-organizer.ts').NoteOrganizerSettings
  integrations: IntegrationsConfig
}

export interface DiscoveredVault {
  name: string
  path: string
  hasReadingSpaceData: boolean
  hasObsidianPlugin: boolean
}

export interface BridgeRuntimeStatus {
  dshRouteActive: boolean
  webMnBridgeEnabled: boolean
  standalonePort: number
  standaloneState: 'disabled' | 'listening' | 'obsidian-occupied' | 'error'
  standaloneMessage: string
}

export interface ReadingSpaceOverview {
  libraryName: string
  activeLibraryPath: string
  isStandaloneMode: boolean
  totalArchives: number
  readingArchives: number
  finishedArchives: number
  totalHighlights: number
  /** Count of highlights imported from Obsidian currently stored inside DSH standalone space. */
  importedObsidianHighlights: number
  byStyle: Record<AnnotationStyle, number>
  totalQuickNotes: number
  pendingTodos: number
  totalSynapseItems: number
  totalMindMaps: number
  totalVisualCharts?: number
  totalLookupMarks?: number
  dueLookupMarks?: number
  pomodoroHistory?: PomodoroHistoryEntry[]
  streakDays: number
  activityDays: ReadingActivityDay[]
  recentArchives: ArchiveItem[]
  recentHighlights: OptimizedHighlight[]
  reviewHighlight: OptimizedHighlight | null
  recentQuickNotes: QuickNoteRecord[]
  mindMaps: MindMapDoc[]
  visualCharts?: VisualChartDoc[]
  bridge: BridgeRuntimeStatus
}

// ── External Sync Wire Payloads (Used ONLY when user opts into Web / MN / Obsidian sync) ──

export interface WebAnnotationPayload {
  annotationId: string
  pageId: string
  quote: string
  comment: string
  color: 'yellow' | 'green' | 'red'
  style?: AnnotationStyle
  status: 'active' | 'deleted' | 'orphaned'
  createdAt: string
  updatedAt: string
}

export interface WebPageUpsertPayload {
  protocolVersion?: number
  syncMode?: 'annotations' | 'clip-fulltext' | 'clip-fulltext-marked'
  page: {
    pageId: string
    url: string
    canonicalUrl?: string
    title: string
    source?: string
    author?: string
    pageNote?: string
    tags?: string[]
    readingStatus?: ReadingStatus
  }
  annotations: WebAnnotationPayload[]
  pageSnapshot?: {
    textContent?: string
  }
}

export interface MarginNoteExportPackage {
  schema: string
  exportId?: string
  createdAt?: string
  documents?: Array<{
    mnDocMd5?: string
    title?: string
    fileName?: string
    obsidianFilePath?: string
  }>
  excerpts?: Array<{
    mnNoteId?: string
    mnDocMd5?: string
    text?: string
    range?: { startPage?: number; endPage?: number }
    color?: string
  }>
  cards?: Array<{
    mnNoteId?: string
    title?: string
    comments?: Array<{ id?: string; type?: string; content?: string; createdAt?: string }>
    tags?: string[]
  }>
  destination?: { markdownFolder?: string }
}

export type {
  AnnotationSymbolPresetId,
  AnnotationSymbolRule,
  EssenceVisualLayoutId,
  NoteOrganizeApplyRequest,
  NoteOrganizeApplyResult,
  NoteOrganizeBundle,
  NoteOrganizeDoodleCandidate,
  NoteOrganizeEnrichPatch,
  NoteOrganizeHighlightItem,
  NoteOrganizeModePreset,
  NoteOrganizeNoiseCandidate,
  NoteOrganizeNoiseReason,
  NoteOrganizeOutputTarget,
  NoteOrganizeProposal,
  NoteOrganizeSaveBehavior,
  NoteOrganizeTodoItem,
  NoteOrganizerConfigPatch,
  NoteOrganizerConfigProposal,
  NoteOrganizerEnvStatus,
  NoteOrganizerSettings,
  SymbolMarkCategory,
} from './note-organizer.ts'
