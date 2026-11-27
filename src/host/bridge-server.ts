import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import {
  READING_SPACE_WEB_PROTOCOL_VERSION,
  type AnnotationStyle,
  type ArchiveItemType,
  type BridgeRuntimeStatus,
  type HighlightColor,
  type IntegrationsConfig,
  type MarginNoteExportPackage,
  type MindMapNode,
  type QuickNotePayload,
  type ReadingStatus,
  type WebPageUpsertPayload,
} from '../core/types.ts'
import { discoverObsidianVaultsOptIn } from '../core/vault-store.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'

const MAX_JSON_BODY = 12 * 1024 * 1024

export async function readJsonBody(req: IncomingMessage, maxBytes = MAX_JSON_BODY): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > maxBytes) {
      throw Object.assign(new Error('Payload too large'), { statusCode: 413, code: 'TOO_LARGE' })
    }
    chunks.push(buf)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (raw === '') return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    throw Object.assign(new Error('Invalid JSON payload'), { statusCode: 400, code: 'INVALID_JSON' })
  }
}

export function writeJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  if (res.headersSent) {
    res.destroy()
    return
  }
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...extraHeaders,
  })
  res.end(JSON.stringify(body))
}

/**
 * Optional external Bridge protocol (`/api/v1/*`) — strictly gated on
 * `config.integrations.webMnBridgeEnabled === true`!
 */
export async function handleReadingSpaceBridgeV1(
  configMgr: ReadingSpaceConfigManager,
  req: IncomingMessage,
  res: ServerResponse,
  subPath: string,
): Promise<void> {
  const cfg = configMgr.getConfig()
  if (!cfg.integrations.webMnBridgeEnabled) {
    writeJson(res, 403, {
      ok: false,
      error: {
        code: 'BRIDGE_DISABLED',
        message: 'External Web/MarginNote connector is disabled by default. Enable it in ReadingSpace Settings → Integrations.',
      },
    })
    return
  }

  const origin = req.headers.origin
  const corsHeaders: Record<string, string> = origin
    ? {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization, X-ReadingSpace-Token',
      }
    : {}

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders)
    res.end()
    return
  }

  if (subPath !== '/api/v1/health') {
    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
    const headerToken = String(req.headers['x-readingspace-token'] || '').trim()
    const provided = auth || headerToken
    if (cfg.integrations.bridgeToken && provided !== cfg.integrations.bridgeToken) {
      writeJson(res, 401, { ok: false, error: { code: 'INVALID_TOKEN', message: 'Invalid bridge token.' } }, corsHeaders)
      return
    }
  }

  const store = configMgr.getStore()
  try {
    if (req.method === 'GET' && subPath === '/api/v1/health') {
      writeJson(
        res,
        200,
        {
          ok: true,
          service: 'ReadingSpace DSH Bridge',
          protocolVersion: READING_SPACE_WEB_PROTOCOL_VERSION,
          pluginVersion: '0.2.0',
          libraryName: store.getLibraryName(),
        },
        corsHeaders,
      )
      return
    }

    if (req.method === 'GET' && subPath === '/api/v1/folders') {
      const folders = await store.listFolders()
      writeJson(res, 200, { ok: true, folders, defaultFolder: 'Library/Inbox' }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/pages/upsert') {
      const body = (await readJsonBody(req)) as unknown as WebPageUpsertPayload
      const result = await store.upsertWebPage(body)
      writeJson(res, 200, { ok: true, ...result }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/marginnote/import') {
      const body = (await readJsonBody(req)) as unknown as MarginNoteExportPackage
      const result = await store.importMarginNotePackage(body)
      writeJson(res, 200, result, corsHeaders)
      return
    }

    if (req.method === 'GET' && subPath === '/api/v1/quick-notes') {
      const notes = await store.listQuickNotes()
      writeJson(res, 200, { ok: true, vaultName: store.getLibraryName(), notes }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/quick-notes/upsert') {
      const body = (await readJsonBody(req)) as unknown as QuickNotePayload
      const result = await store.upsertQuickNote(body)
      writeJson(res, 200, { ok: true, ...result }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/synapse-notes/upsert') {
      const body = await readJsonBody(req)
      const note = await store.upsertSynapsePrompt({
        id: typeof body.id === 'string' ? body.id : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        content: String(body.content || ''),
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      })
      writeJson(res, 200, { ok: true, note }, corsHeaders)
      return
    }

    writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `Unknown route: ${subPath}` } }, corsHeaders)
  } catch (error) {
    const err = error as { statusCode?: number; code?: string; message?: string }
    writeJson(
      res,
      err.statusCode ?? 500,
      { ok: false, error: { code: err.code ?? 'INTERNAL_ERROR', message: err.message ?? String(error) } },
      corsHeaders,
    )
  }
}

/**
 * Standalone localhost bridge controller — stays completely OFF by default
 * until the user explicitly enables `integrations.webMnBridgeEnabled`.
 */
export class StandaloneBridgeController {
  private server: Server | null = null
  private dshRouteActive = false
  private state: BridgeRuntimeStatus['standaloneState'] = 'disabled'
  private message = '未开启（默认独立运行，不监听外部端口）'

  constructor(private readonly configMgr: ReadingSpaceConfigManager) {}

  setDshRouteActive(active: boolean): void {
    this.dshRouteActive = active
  }

  getStatus(): BridgeRuntimeStatus {
    const cfg = this.configMgr.getConfig()
    return {
      dshRouteActive: this.dshRouteActive,
      webMnBridgeEnabled: cfg.integrations.webMnBridgeEnabled,
      standalonePort: cfg.integrations.bridgePort,
      standaloneState: this.state,
      standaloneMessage: this.message,
    }
  }

  async sync(): Promise<void> {
    await this.stop()
    const cfg = this.configMgr.getConfig()
    if (!cfg.integrations.webMnBridgeEnabled) {
      this.state = 'disabled'
      this.message = '未开启（当前为纯独立空间模式）'
      return
    }

    const port = cfg.integrations.bridgePort
    const srv = createServer((req, res) => {
      const url = new URL(req.url || '/', `http://127.0.0.1:${port}`)
      void handleReadingSpaceBridgeV1(this.configMgr, req, res, url.pathname)
    })

    try {
      await new Promise<void>((resolvePromise, rejectPromise) => {
        srv.once('error', rejectPromise)
        srv.listen(port, '127.0.0.1', () => {
          srv.off('error', rejectPromise)
          resolvePromise()
        })
      })
      this.server = srv
      this.state = 'listening'
      this.message = `外部接收服务运行中 (127.0.0.1:${port})`
    } catch (error) {
      const code = (error as { code?: string })?.code
      if (code === 'EADDRINUSE') {
        this.state = 'obsidian-occupied'
        this.message = `端口 ${port} 已被本机其他服务占用`
      } else {
        this.state = 'error'
        this.message = error instanceof Error ? error.message : String(error)
      }
    }
  }

  async stop(): Promise<void> {
    const srv = this.server
    this.server = null
    if (!srv) return
    await new Promise<void>((r) => {
      try {
        srv.close(() => r())
      } catch {
        r()
      }
    })
  }
}

/**
 * Unified same-origin RPC dispatcher (`/readingspace/api/<method>`) for all 9 spaces.
 */
export async function handleInternalPanelApi(
  configMgr: ReadingSpaceConfigManager,
  bridgeCtrl: StandaloneBridgeController,
  method: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  const store = configMgr.getStore()

  switch (method) {
    case 'overview':
      return {
        overview: await store.getOverview(bridgeCtrl.getStatus(), configMgr.isStandaloneMode()),
        config: configMgr.getConfig(),
      }

    // ── Archive & Reader ──
    case 'archives.list':
      return {
        archives: await store.listArchives({
          status: (payload.status as ReadingStatus | 'all' | undefined) ?? 'all',
          itemType: (payload.itemType as ArchiveItemType | 'all' | undefined) ?? 'all',
          query: typeof payload.query === 'string' ? payload.query : undefined,
        }),
      }

    case 'archives.create': {
      const title = String(payload.title ?? '').trim()
      const content = String(payload.content ?? '').trim()
      if (!title || !content) throw new Error('标题与正文不能为空')
      const archive = await store.createOrUpdateArchiveDocument({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title,
        author: typeof payload.author === 'string' ? payload.author : undefined,
        itemType: (payload.itemType as ArchiveItemType | undefined) ?? 'markdown',
        content,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
      })
      return { archive }
    }

    case 'archives.importUrl': {
      const url = String(payload.url ?? '').trim()
      if (!url) throw new Error('请输入有效的网页 URL')
      const archive = await store.importUrlToArchive(
        url,
        typeof payload.title === 'string' ? payload.title : undefined,
      )
      return { archive }
    }

    case 'archives.progress': {
      const archiveId = String(payload.archiveId ?? '').trim()
      const archive = await store.updateArchiveProgress(archiveId, {
        progress: typeof payload.progress === 'number' ? payload.progress : undefined,
        readingStatus: payload.readingStatus as ReadingStatus | undefined,
        addMinutes: typeof payload.addMinutes === 'number' ? payload.addMinutes : undefined,
      })
      return { archive }
    }

    case 'documents.read': {
      const target = String(payload.target ?? '').trim()
      if (!target) throw new Error('target is required')
      return store.readDocument(target)
    }

    // ── Highlights ──
    case 'highlights.list':
      return {
        highlights: await store.getAllHighlights({
          query: typeof payload.query === 'string' ? payload.query : undefined,
          archiveId: typeof payload.archiveId === 'string' ? payload.archiveId : undefined,
          filePath: typeof payload.filePath === 'string' ? payload.filePath : undefined,
          style: (payload.style as AnnotationStyle | 'all' | undefined) ?? 'all',
          color: (payload.color as HighlightColor | 'all' | undefined) ?? 'all',
          tag: typeof payload.tag === 'string' ? payload.tag : undefined,
          limit: typeof payload.limit === 'number' ? payload.limit : 120,
        }),
      }

    case 'highlights.upsert': {
      const content = String(payload.content ?? '').trim()
      if (!content) throw new Error('摘录内容不能为空')
      const filePath = String(payload.filePath ?? 'Library/Inbox/独立摘录卡片盒.md').trim()
      const highlight = await store.upsertHighlight({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        archiveId: typeof payload.archiveId === 'string' ? payload.archiveId : undefined,
        filePath,
        sourceTitle: typeof payload.sourceTitle === 'string' ? payload.sourceTitle : undefined,
        cardTitle: typeof payload.cardTitle === 'string' ? payload.cardTitle : undefined,
        parentCardId: typeof payload.parentCardId === 'string' ? payload.parentCardId : undefined,
        content,
        style: (payload.style as AnnotationStyle | undefined) ?? 'highlight',
        color: (payload.color as HighlightColor | undefined) ?? 'yellow',
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
        comments:
          typeof payload.comment === 'string' && payload.comment.trim() !== ''
            ? [
                {
                  id: `cmt-${Date.now()}`,
                  content: payload.comment.trim(),
                  type: 'manual',
                  timestamp: new Date().toISOString(),
                  created: Date.now(),
                  updated: Date.now(),
                },
              ]
            : undefined,
      })
      return { highlight }
    }

    case 'highlights.comment': {
      const highlightId = String(payload.highlightId ?? '').trim()
      const comment = String(payload.comment ?? '').trim()
      const updated = await store.addHighlightComment(
        highlightId,
        comment,
        payload.type === 'ai' ? 'ai' : 'manual',
      )
      if (!updated) throw new Error('未找到目标卡片')
      return { highlight: updated }
    }

    // ── QuickNotes & Synapse Staging ──
    case 'quicknotes.list':
      return {
        quickNotes: await store.listQuickNotes(),
        synapsePrompts: await store.listSynapsePrompts(),
      }

    case 'quicknotes.upsert': {
      const content = String(payload.content ?? '').trim()
      if (!content) throw new Error('内容不能为空')
      return store.upsertQuickNote({
        clientNoteId: typeof payload.clientNoteId === 'string' ? payload.clientNoteId : `qn-${Date.now()}`,
        kind: payload.kind === 'todo' ? 'todo' : 'note',
        completed: typeof payload.completed === 'boolean' ? payload.completed : false,
        linkedArchiveId: typeof payload.linkedArchiveId === 'string' ? payload.linkedArchiveId : undefined,
        linkedHighlightId: typeof payload.linkedHighlightId === 'string' ? payload.linkedHighlightId : undefined,
        title: typeof payload.title === 'string' && payload.title.trim() !== '' ? payload.title.trim() : content.slice(0, 28),
        content,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
      })
    }

    case 'quicknotes.toggleTodo': {
      const item = await store.toggleQuickNoteTodo(String(payload.clientNoteId ?? ''))
      return { item }
    }

    case 'synapse.upsert': {
      const item = await store.upsertSynapsePrompt({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title: typeof payload.title === 'string' ? payload.title : undefined,
        content: String(payload.content ?? ''),
        sourceTitle: typeof payload.sourceTitle === 'string' ? payload.sourceTitle : undefined,
        sourceRef: typeof payload.sourceRef === 'string' ? payload.sourceRef : undefined,
        selected: typeof payload.selected === 'boolean' ? payload.selected : true,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
      })
      return { item, synapsePrompts: await store.listSynapsePrompts() }
    }

    case 'synapse.reorder': {
      const list = await store.reorderSynapsePrompt(
        String(payload.id ?? ''),
        payload.direction === 'up' ? 'up' : 'down',
      )
      return { synapsePrompts: list }
    }

    case 'synapse.delete': {
      await store.deleteSynapsePrompt(String(payload.id ?? ''))
      return { synapsePrompts: await store.listSynapsePrompts() }
    }

    // ── Mind Space ──
    case 'mindmaps.list':
      return { mindMaps: await store.listMindMaps() }

    case 'mindmaps.save': {
      const doc = await store.saveMindMap({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title: String(payload.title ?? '未命名思维导图'),
        description: typeof payload.description === 'string' ? payload.description : undefined,
        linkedArchiveId: typeof payload.linkedArchiveId === 'string' ? payload.linkedArchiveId : undefined,
        root: payload.root as MindMapNode,
      })
      return { mindMap: doc, mermaid: store.exportMindMapAsMermaid(doc) }
    }

    case 'mindmaps.attachHighlight': {
      return store.attachHighlightToMindMap(
        String(payload.highlightId ?? ''),
        typeof payload.mindMapId === 'string' ? payload.mindMapId : undefined,
        typeof payload.parentNodeId === 'string' ? payload.parentNodeId : undefined,
      )
    }

    case 'mindmaps.mermaid': {
      const maps = await store.listMindMaps()
      const found = maps.find((m) => m.id === payload.id) ?? maps[0]
      return { mermaid: found ? store.exportMindMapAsMermaid(found) : '' }
    }

    // ── Lookup, Search & Backup ──
    case 'lookup.term':
      return store.lookupTerm(String(payload.term ?? ''))

    case 'search.global':
      return store.globalSearch(String(payload.query ?? ''))

    case 'data.exportBackup':
      return store.exportFullBackupBundle()

    // ── Settings & Opt-in External Connectors ──
    case 'config.update': {
      const updated = await configMgr.update({
        standaloneLibraryPath: typeof payload.standaloneLibraryPath === 'string' ? payload.standaloneLibraryPath : undefined,
        defaultPresentation:
          payload.defaultPresentation === 'workspace' || payload.defaultPresentation === 'companion'
            ? payload.defaultPresentation
            : undefined,
        iconStyle:
          payload.iconStyle === 'lucide' || payload.iconStyle === 'emoji'
            ? payload.iconStyle
            : undefined,
        ttsRate: typeof payload.ttsRate === 'number' ? payload.ttsRate : undefined,
        integrations: payload.integrations as Partial<IntegrationsConfig> | undefined,
      })
      await bridgeCtrl.sync()
      return {
        config: updated,
        bridge: bridgeCtrl.getStatus(),
        overview: await configMgr.getStore().getOverview(bridgeCtrl.getStatus(), configMgr.isStandaloneMode()),
      }
    }

    case 'integrations.scanObsidian': {
      // Strictly called ONLY when the user explicitly toggles Obsidian integration ON
      const vaults = await discoverObsidianVaultsOptIn()
      return { vaults }
    }

    case 'integrations.syncObsidian': {
      const vaultPath = String(payload.obsidianVaultPath || configMgr.getConfig().integrations.obsidianVaultPath || '').trim()
      if (!vaultPath) throw new Error('请先选择或填写要同步的 Obsidian 库目录路径')
      const direction =
        payload.direction === 'import' || payload.direction === 'export' || payload.direction === 'both'
          ? payload.direction
          : 'import'
      const result = await store.syncWithExternalObsidianVault(vaultPath, direction)
      return {
        ...result,
        overview: await store.getOverview(bridgeCtrl.getStatus(), configMgr.isStandaloneMode()),
      }
    }

    default:
      throw Object.assign(new Error(`Unknown ReadingSpace API method: "${method}"`), { statusCode: 404 })
  }
}
