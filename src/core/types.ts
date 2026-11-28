/**
 * ReadingSpace for DeepSeek Harness — Unified Cross-Space Domain Model (v0.3 Flagship).
 *
 * Designed standalone-first around the core philosophy:
 * 「藏 (Archive) － 读 (Read) － 思 (Think) － 查 (Lookup) － 记 (Note) － 写 (Write) － 图 (Mind/Chart) － 朗 (Audio)」
 *
 * External connectors (Obsidian Vault mount/sync, ReadingSpace Web, MarginNote 4, Dida365/TickTick)
 * are strictly opt-in, generic, and disabled by default.
 */

export const READING_SPACE_WEB_PROTOCOL_VERSION = 2
export const DEFAULT_READING_SPACE_BRIDGE_PORT = 27124
export const MARGINNOTE_EXPORT_SCHEMA = 'reading-space.mn-export.v1'

export type SpaceId =
  | 'home'
  | 'archive'
  | 'reader'
  | 'highlights'
  | 'synapse'
  | 'mind'
  | 'audio'
  | 'data'
  | 'settings'

/**
 * Top-row horizontal collapsible floating mini-windows (`FloatingMiniDock`).
 * Automatically hides whichever panel matches the currently active main SpaceId.
 */
export type MiniDockPanelId = 'reader' | 'mind' | 'query' | 'synapse' | 'audio'

export type ArchiveItemType = 'markdown' | 'article' | 'book' | 'pdf' | 'epub'
export type ReadingStatus = 'unread' | 'reading' | 'finished'

export type AnnotationStyle = 'highlight' | 'underline' | 'wavy'
export type BuiltinHighlightColor = 'yellow' | 'green' | 'blue' | 'purple' | 'red'
export type CustomHighlightColor = `c-#${string}`
export type HighlightColor = BuiltinHighlightColor | CustomHighlightColor
export type HighlightSourceKind = 'native' | 'obsidian' | 'web' | 'marginnote' | 'dsh' | 'weread'

export type ButtonDisplayMode = 'both' | 'icon' | 'text'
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
  lang: 'zh' | 'en'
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
}

export interface OptimizedComment {
  id: string
  content: string
  type: 'ai' | 'manual' | 'fusion'
  timestamp: string
  created: number
  updated: number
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
  mastery?: VocabMasteryLevel
  reviewCount?: number
  lastReviewedAt?: number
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
}

export interface ReadingGoalsConfig {
  dailyMinutesTarget: number
  dailyHighlightsTarget: number
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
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
  chapterCount: number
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
  /** Optional per-template DSH model route override */
  modelOverride?: DshModelRoute | null
  /** Supports `{selectedText}`, `{context}`, `{bookTitle}`, `{location}` */
  prompt: string
}

// ── Neural Speech & Multi-Cloud TTS Configuration (`smart-audio` + Azure Official Edge Voices) ──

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
}

// ── Opt-in External Ecosystem Connectors (Disabled by Default & 100% Generic for All Users!) ──

export type ObsidianIntegrationMode = 'mount' | 'sync'
export type IconStyle = 'lucide' | 'emoji'
export type RsThemeId = 'editorial-ink' | 'linear-slate' | 'warm-craft' | 'violet-ink'
export type RsColorMode = 'auto' | 'light' | 'dark'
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

export interface ReadingSpacePluginConfig {
  /** Dedicated standalone ReadingSpace library directory (`~/.dsh/readingspace`). */
  standaloneLibraryPath: string
  /** Default UI presentation mode when clicking top bar button. */
  defaultPresentation: 'workspace' | 'companion'
  /** Visual design system preset across all spaces (`'editorial-ink'` by default). */
  theme: RsThemeId
  /** Light/dark appearance strategy (`'auto'` follows DSH host, or explicit `'light'` / `'dark'`). */
  colorMode: RsColorMode
  /** UI icon set across navigation & spaces (`'lucide'` by default, or `'emoji'`). */
  iconStyle: IconStyle
  /** Global action button rendering style (`'both'` icon+text, `'icon'` only, or `'text'` only). */
  buttonDisplayMode: ButtonDisplayMode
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
  /** Default speech playback rate (`0.75` - `2.5`). */
  ttsRate: number
  /** Neural & HTTPS TTS voice engine configuration. */
  tts: TtsEngineConfig
  /** Ordered prompt micro-templates shown in AI Lookup Floating Window (each supports independent `modelOverride`). */
  quickTemplates: QuickQueryTemplate[]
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
  streakDays: number
  activityDays: ReadingActivityDay[]
  recentArchives: ArchiveItem[]
  recentHighlights: OptimizedHighlight[]
  reviewHighlight: OptimizedHighlight | null
  recentQuickNotes: QuickNoteRecord[]
  mindMaps: MindMapDoc[]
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
