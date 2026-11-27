import type {
  BridgeRuntimeStatus,
  DiscoveredVault,
  HighlightSourceKind,
  OptimizedHighlight,
  QuickNoteRecord,
  ReadingSpaceOverview,
  ReadingSpacePluginConfig,
  SynapsePromptItem,
  VaultNoteSummary,
} from '../core/types.ts'

/**
 * Resolve same-origin host route URL safely across both:
 * - Official Electron Desktop Shell (`dsh-app://app/...` forwarded same-origin to Host)
 * - Browser Web UI (`http://127.0.0.1:3080/...` or reverse-proxied subpaths)
 */
export function resolveHostApiUrl(method: string): string {
  const pageBase = typeof document !== 'undefined' && document.baseURI
    ? document.baseURI
    : 'http://127.0.0.1:3080/'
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
    callReadingSpaceApi<ReadingSpaceOverview>('overview', {}, signal),

  listHighlights: (
    params?: {
      query?: string
      sourceKind?: HighlightSourceKind | 'all'
      tag?: string
      filePath?: string
      limit?: number
    },
    signal?: AbortSignal,
  ) => callReadingSpaceApi<{ highlights: OptimizedHighlight[] }>('highlights.list', params ?? {}, signal),

  createHighlight: (params: {
    content: string
    filePath?: string
    sourceTitle?: string
    comment?: string
    tags?: string[]
  }) => callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.create', params),

  addComment: (highlightId: string, comment: string, type: 'ai' | 'manual' = 'manual') =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.comment', { highlightId, comment, type }),

  listQuickNotes: (signal?: AbortSignal) =>
    callReadingSpaceApi<{ quickNotes: QuickNoteRecord[]; synapsePrompts: SynapsePromptItem[] }>(
      'quicknotes.list',
      {},
      signal,
    ),

  createQuickNote: (params: { title?: string; content: string; tags?: string[] }) =>
    callReadingSpaceApi<{ clientNoteId: string; notePath: string }>('quicknotes.create', params),

  listNotes: (limit = 60, signal?: AbortSignal) =>
    callReadingSpaceApi<{ notes: VaultNoteSummary[] }>('notes.list', { limit }, signal),

  readNote: (notePath: string, signal?: AbortSignal) =>
    callReadingSpaceApi<{
      notePath: string
      title: string
      content: string
      updatedAt: number
      highlights: OptimizedHighlight[]
    }>('notes.read', { notePath }, signal),

  discoverVaults: (signal?: AbortSignal) =>
    callReadingSpaceApi<{
      currentConfig: ReadingSpacePluginConfig
      bridge: BridgeRuntimeStatus
      vaults: DiscoveredVault[]
    }>('vaults.discover', {}, signal),

  updateConfig: (patch: Partial<ReadingSpacePluginConfig>) =>
    callReadingSpaceApi<{
      config: ReadingSpacePluginConfig
      bridge: BridgeRuntimeStatus
      overview: ReadingSpaceOverview
    }>('config.update', patch),

  simulateBridge: (kind: 'web' | 'marginnote', text?: string) =>
    callReadingSpaceApi<Record<string, unknown>>('bridge.simulate', { kind, text }),

  searchReferences: (query: string, signal?: AbortSignal) =>
    callReadingSpaceApi<{
      highlights: OptimizedHighlight[]
      quickNotes: QuickNoteRecord[]
      notes: VaultNoteSummary[]
    }>('references.search', { query }, signal),
}
