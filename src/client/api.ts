import type {
  AnnotationStyle,
  ArchiveItem,
  ArchiveItemType,
  BridgeRuntimeStatus,
  DiscoveredVault,
  GlobalSearchResult,
  HighlightColor,
  IconStyle,
  IntegrationsConfig,
  LookupResult,
  MindMapDoc,
  MindMapNode,
  OptimizedHighlight,
  QuickNoteRecord,
  ReadingSpaceOverview,
  ReadingSpacePluginConfig,
  ReadingStatus,
  SynapsePromptItem,
} from '../core/types.ts'

export function resolveHostApiUrl(method: string): string {
  const pageBase =
    typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://127.0.0.1:3080/'
  const url = new URL(pageBase)
  url.search = ''
  url.hash = ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return new URL(`readingspace/api/${method.replace(/^\/+/, '')}`, url.href).href
}

export async function callReadingSpaceApi<T>(
  method: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(resolveHostApiUrl(method), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  const json = (await res.json()) as {
    ok?: boolean
    value?: T
    error?: { code?: string; message?: string }
  }
  if (!res.ok || !json.ok) {
    throw new Error(json?.error?.message || `ReadingSpace API "${method}" failed (${res.status})`)
  }
  return json.value as T
}

export const rsApi = {
  overview: (signal?: AbortSignal) =>
    callReadingSpaceApi<{ overview: ReadingSpaceOverview; config: ReadingSpacePluginConfig }>('overview', {}, signal),

  listArchives: (params?: { status?: ReadingStatus | 'all'; itemType?: ArchiveItemType | 'all'; query?: string }) =>
    callReadingSpaceApi<{ archives: ArchiveItem[] }>('archives.list', params ?? {}),

  createArchive: (params: {
    id?: string
    title: string
    author?: string
    itemType?: ArchiveItemType
    content: string
    tags?: string[]
  }) => callReadingSpaceApi<{ archive: ArchiveItem }>('archives.create', params),

  importUrl: (url: string, title?: string) =>
    callReadingSpaceApi<{ archive: ArchiveItem }>('archives.importUrl', { url, title }),

  updateProgress: (archiveId: string, patch: { progress?: number; readingStatus?: ReadingStatus; addMinutes?: number }) =>
    callReadingSpaceApi<{ archive: ArchiveItem | null }>('archives.progress', { archiveId, ...patch }),

  readDocument: (target: string, signal?: AbortSignal) =>
    callReadingSpaceApi<{
      archive?: ArchiveItem
      notePath: string
      title: string
      content: string
      updatedAt: number
      highlights: OptimizedHighlight[]
    }>('documents.read', { target }, signal),

  listHighlights: (params?: {
    query?: string
    archiveId?: string
    filePath?: string
    style?: AnnotationStyle | 'all'
    color?: HighlightColor | 'all'
    tag?: string
    limit?: number
  }) => callReadingSpaceApi<{ highlights: OptimizedHighlight[] }>('highlights.list', params ?? {}),

  upsertHighlight: (params: {
    id?: string
    archiveId?: string
    filePath?: string
    sourceTitle?: string
    cardTitle?: string
    parentCardId?: string
    content: string
    style?: AnnotationStyle
    color?: HighlightColor
    comment?: string
    tags?: string[]
  }) => callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.upsert', params),

  addComment: (highlightId: string, comment: string, type: 'ai' | 'manual' = 'manual') =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.comment', { highlightId, comment, type }),

  listQuickNotes: () =>
    callReadingSpaceApi<{ quickNotes: QuickNoteRecord[]; synapsePrompts: SynapsePromptItem[] }>('quicknotes.list'),

  upsertQuickNote: (params: {
    clientNoteId?: string
    kind?: 'note' | 'todo'
    completed?: boolean
    linkedArchiveId?: string
    linkedHighlightId?: string
    title?: string
    content: string
    tags?: string[]
  }) => callReadingSpaceApi<{ clientNoteId: string; notePath: string }>('quicknotes.upsert', params),

  toggleTodo: (clientNoteId: string) =>
    callReadingSpaceApi<{ item: QuickNoteRecord | null }>('quicknotes.toggleTodo', { clientNoteId }),

  upsertSynapse: (params: {
    id?: string
    title?: string
    content: string
    sourceTitle?: string
    sourceRef?: string
    selected?: boolean
    tags?: string[]
  }) => callReadingSpaceApi<{ item: SynapsePromptItem; synapsePrompts: SynapsePromptItem[] }>('synapse.upsert', params),

  reorderSynapse: (id: string, direction: 'up' | 'down') =>
    callReadingSpaceApi<{ synapsePrompts: SynapsePromptItem[] }>('synapse.reorder', { id, direction }),

  deleteSynapse: (id: string) =>
    callReadingSpaceApi<{ synapsePrompts: SynapsePromptItem[] }>('synapse.delete', { id }),

  listMindMaps: () => callReadingSpaceApi<{ mindMaps: MindMapDoc[] }>('mindmaps.list'),

  saveMindMap: (params: {
    id?: string
    title: string
    description?: string
    linkedArchiveId?: string
    root: MindMapNode
  }) => callReadingSpaceApi<{ mindMap: MindMapDoc; mermaid: string }>('mindmaps.save', params),

  attachHighlightToMindMap: (highlightId: string, mindMapId?: string, parentNodeId?: string) =>
    callReadingSpaceApi<{ mindMap: MindMapDoc; highlight: OptimizedHighlight }>('mindmaps.attachHighlight', {
      highlightId,
      mindMapId,
      parentNodeId,
    }),

  lookupTerm: (term: string) => callReadingSpaceApi<LookupResult>('lookup.term', { term }),

  globalSearch: (query: string, signal?: AbortSignal) =>
    callReadingSpaceApi<GlobalSearchResult>('search.global', { query }, signal),

  exportBackup: () => callReadingSpaceApi<Record<string, unknown>>('data.exportBackup'),

  updateConfig: (patch: {
    standaloneLibraryPath?: string
    defaultPresentation?: 'workspace' | 'companion'
    iconStyle?: IconStyle
    ttsRate?: number
    integrations?: Partial<IntegrationsConfig>
  }) =>
    callReadingSpaceApi<{
      config: ReadingSpacePluginConfig
      bridge: BridgeRuntimeStatus
      overview: ReadingSpaceOverview
    }>('config.update', patch),

  scanObsidianVaults: () => callReadingSpaceApi<{ vaults: DiscoveredVault[] }>('integrations.scanObsidian'),

  syncObsidianVault: (obsidianVaultPath: string, direction: 'import' | 'export' | 'both') =>
    callReadingSpaceApi<{
      importedHighlights: number
      exportedHighlights: number
      overview: ReadingSpaceOverview
    }>('integrations.syncObsidian', { obsidianVaultPath, direction }),
}
