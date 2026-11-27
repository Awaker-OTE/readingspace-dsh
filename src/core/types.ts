/**
 * ReadingSpace cross-edition canonical types and contracts.
 *
 * Compatible with:
 * 1. Obsidian ReadingSpace (`reading-space`): `.reading-space/highlights/*`, `.reading-space/metadata/file-mapping.json`, Markdown notes.
 * 2. ReadingSpace Web (`readingspace-web`): Protocol v2 (`/api/v1/pages/upsert`, `/api/v1/quick-notes/*`, `/api/v1/synapse-notes/*`).
 * 3. ReadingSpace MarginNote (`readingspace-mn`): Schema `reading-space.mn-export.v1` (`/api/v1/marginnote/import`).
 */

export const READING_SPACE_WEB_PROTOCOL_VERSION = 2
export const DEFAULT_READING_SPACE_BRIDGE_PORT = 27124
export const MARGINNOTE_EXPORT_SCHEMA = 'reading-space.mn-export.v1'

export type HighlightSourceKind = 'obsidian' | 'web' | 'marginnote' | 'dsh'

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
  position?: number
  endPosition?: number
  originalLength?: number
  created: number
  updated: number
  filePath: string
  comments?: OptimizedComment[]
  tags?: string[]
  lastSeen?: number
  deleted?: boolean
  /** Optional enriched source metadata preserved seamlessly in JSON. */
  sourceKind?: HighlightSourceKind
  sourceUrl?: string
  sourceTitle?: string
  pageNumber?: number
  color?: string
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
  sourceUrl?: string
  sourceTitle?: string
  createdAt: string
  updatedAt: string
}

export interface WebAnnotationPayload {
  annotationId: string
  pageId: string
  quote: string
  comment: string
  color: 'yellow' | 'green' | 'red'
  style?: 'highlight' | 'underline' | 'wavy'
  anchor?: {
    exact: string
    prefix?: string
    suffix?: string
  }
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
    readingStatus?: 'unread' | 'reading' | 'finished' | 'archived'
    createdAt?: string
    updatedAt?: string
  }
  annotations: WebAnnotationPayload[]
  pageSnapshot?: {
    capturedAt?: string
    baseUrl?: string
    extractionMethod?: string
    contentHtml?: string
    textContent?: string
    truncated?: boolean
  }
}

export interface MarginNoteExportPackage {
  schema: string
  exportId?: string
  createdAt?: string
  source?: {
    app?: string
    addon?: string
    addonVersion?: string
  }
  destination?: {
    markdownFolder?: string
  }
  documents?: Array<{
    mnDocMd5?: string
    title?: string
    fileName?: string
    obsidianFilePath?: string
    virtualFilePath?: string
    metadata?: Record<string, unknown>
  }>
  excerpts?: Array<{
    mnNoteId?: string
    mnDocMd5?: string
    text?: string
    textHash?: string
    sourceKind?: string
    range?: {
      startPage?: number
      endPage?: number
      startPos?: { x?: number; y?: number } | null
      endPos?: { x?: number; y?: number } | null
    }
    context?: {
      prefix?: string
      suffix?: string
    }
    color?: string
    createdAt?: string
    updatedAt?: string
  }>
  cards?: Array<{
    mnNoteId?: string
    parentMnNoteId?: string
    childMnNoteIds?: string[]
    title?: string
    excerptText?: string
    comments?: Array<{
      id?: string
      type?: string
      content?: string
      createdAt?: string
      updatedAt?: string
    }>
    tags?: string[]
  }>
}

export interface DiscoveredVault {
  name: string
  path: string
  kind: 'dsh-default' | 'obsidian-readingspace' | 'obsidian-vault'
  hasReadingSpaceData: boolean
  hasObsidianPlugin: boolean
}

export interface ReadingSpacePluginConfig {
  vaultPath: string
  bridgeEnabled: boolean
  bridgePort: number
  bridgeToken: string
  autoTakeoverPort: boolean
}

export interface BridgeRuntimeStatus {
  dshRouteActive: boolean
  dshRoutePrefix: string
  standalonePort: number
  standaloneState: 'listening' | 'obsidian-occupied' | 'disabled' | 'error'
  standaloneMessage: string
}

export interface VaultNoteSummary {
  notePath: string
  title: string
  folder: string
  updatedAt: number
  size: number
  highlightCount: number
  sourceKind: HighlightSourceKind | 'markdown'
}

export interface ReadingSpaceOverview {
  vaultName: string
  vaultPath: string
  totalHighlights: number
  bySource: Record<HighlightSourceKind, number>
  totalQuickNotes: number
  totalSynapsePrompts: number
  totalMarkdownNotes: number
  recentHighlights: OptimizedHighlight[]
  recentQuickNotes: QuickNoteRecord[]
  recentNotes: VaultNoteSummary[]
  bridge: BridgeRuntimeStatus
}
