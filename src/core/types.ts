/**
 * ReadingSpace for DeepSeek Harness — Unified Cross-Space Domain Model (v0.2).
 *
 * Designed standalone-first around the core philosophy:
 * 「藏 (Archive) － 读 (Read) － 思 (Think) － 查 (Lookup) － 记 (Note) － 写 (Write) － 图 (Mind/Chart) － 听 (Audio)」
 *
 * External connectors (Obsidian Vault mount/sync, ReadingSpace Web, MarginNote 4)
 * are strictly opt-in and disabled by default.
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

export type ArchiveItemType = 'markdown' | 'article' | 'book' | 'pdf' | 'epub'
export type ReadingStatus = 'unread' | 'reading' | 'finished'

export type AnnotationStyle = 'highlight' | 'underline' | 'wavy'
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'purple' | 'red'
export type HighlightSourceKind = 'native' | 'obsidian' | 'web' | 'marginnote' | 'dsh'

export interface ArchiveItem {
  id: string
  title: string
  author?: string
  itemType: ArchiveItemType
  readingStatus: ReadingStatus
  /** 0..100 reading progress percentage */
  progress: number
  notePath: string
  sourceUrl?: string
  coverColor: string
  summary?: string
  tags: string[]
  createdAt: number
  updatedAt: number
  lastReadAt?: number
}

export interface OptimizedComment {
  id: string
  content: string
  type: 'ai' | 'manual'
  timestamp: string
  created: number
  updated: number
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

export interface QuickNotePayload {
  protocolVersion?: number
  clientNoteId: string
  kind?: 'note' | 'todo'
  completed?: boolean
  linkedArchiveId?: string
  linkedHighlightId?: string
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
  createdAt: string
  updatedAt: string
}

export interface MindMapNode {
  id: string
  text: string
  note?: string
  color?: string
  linkedHighlightId?: string
  linkedArchiveId?: string
  children: MindMapNode[]
}

export interface MindMapDoc {
  id: string
  title: string
  description?: string
  linkedArchiveId?: string
  root: MindMapNode
  createdAt: number
  updatedAt: number
}

export interface ReadingActivityDay {
  /** YYYY-MM-DD */
  date: string
  readingMinutes: number
  highlightsCreated: number
  notesCreated: number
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

// ── Opt-in External Ecosystem Connectors (Disabled by Default!) ──

export type ObsidianIntegrationMode = 'mount' | 'sync'
export type IconStyle = 'lucide' | 'emoji'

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
}

export interface ReadingSpacePluginConfig {
  /** Dedicated standalone ReadingSpace library directory (`~/.dsh/readingspace-space`). */
  standaloneLibraryPath: string
  /** Default UI presentation mode when clicking top bar button. */
  defaultPresentation: 'workspace' | 'companion'
  /** UI icon set across navigation & spaces (`'lucide'` by default, or `'emoji'`). */
  iconStyle: IconStyle
  /** Default speech playback rate (`0.75` - `2.0`). */
  ttsRate: number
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
