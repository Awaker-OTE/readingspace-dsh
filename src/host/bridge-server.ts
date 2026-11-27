import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { SAMPLE_MN_EXPORT, SAMPLE_WEB_CLIP } from '../core/seed.ts'
import {
  READING_SPACE_WEB_PROTOCOL_VERSION,
  type BridgeRuntimeStatus,
  type HighlightSourceKind,
  type MarginNoteExportPackage,
  type QuickNotePayload,
  type WebPageUpsertPayload,
} from '../core/types.ts'
import { discoverLocalVaults } from '../core/vault-store.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'

const MAX_JSON_BODY = 10 * 1024 * 1024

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
 * Shared protocol handler for `/api/v1/*` requests coming from `readingspace-web`
 * browser extension or `readingspace-mn` MarginNote 4 addon.
 */
export async function handleReadingSpaceBridgeV1(
  configMgr: ReadingSpaceConfigManager,
  req: IncomingMessage,
  res: ServerResponse,
  subPath: string,
  options?: { requireBearerToken?: boolean },
): Promise<void> {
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

  const cfg = configMgr.getConfig()
  if (options?.requireBearerToken && subPath !== '/api/v1/health') {
    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
    const headerToken = String(req.headers['x-readingspace-token'] || '').trim()
    const provided = auth || headerToken
    // Accept token when configured; allow empty token only if user cleared token intentionally
    if (cfg.bridgeToken && provided !== cfg.bridgeToken) {
      writeJson(
        res,
        401,
        { ok: false, error: { code: 'INVALID_TOKEN', message: 'Invalid ReadingSpace bridge token.' } },
        corsHeaders,
      )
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
          host: 'DeepSeek Harness',
          protocolVersion: READING_SPACE_WEB_PROTOCOL_VERSION,
          pluginVersion: '0.1.0',
          vaultName: store.getVaultName(),
        },
        corsHeaders,
      )
      return
    }

    if (req.method === 'GET' && subPath === '/api/v1/folders') {
      const folders = await store.listFolders()
      writeJson(res, 200, { ok: true, folders, defaultFolder: 'ReadingSpace/Inbox' }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/pages/upsert') {
      const body = (await readJsonBody(req)) as unknown as WebPageUpsertPayload
      if (!body?.page?.pageId && !body?.page?.url) {
        writeJson(res, 400, { ok: false, error: { code: 'INVALID_PAYLOAD', message: 'page.pageId or page.url is required.' } }, corsHeaders)
        return
      }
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
      writeJson(
        res,
        200,
        {
          ok: true,
          vaultName: store.getVaultName(),
          notes: notes.map((n) => ({ ...n, obsidianUri: '' })),
        },
        corsHeaders,
      )
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/quick-notes/upsert') {
      const body = (await readJsonBody(req)) as unknown as QuickNotePayload
      const result = await store.upsertQuickNote(body)
      writeJson(res, 200, { ok: true, ...result }, corsHeaders)
      return
    }

    if (req.method === 'POST' && (subPath === '/api/v1/quick-notes/read' || subPath === '/api/v1/quick-notes/find-by-client-note-id')) {
      const body = await readJsonBody(req)
      const key = String(body.clientNoteId || body.notePath || '')
      const found = await store.readQuickNote(key)
      if (!found) {
        writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'QuickNote not found.' } }, corsHeaders)
        return
      }
      writeJson(res, 200, { ok: true, ...found }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/synapse-notes/upsert') {
      const body = await readJsonBody(req)
      const saved = await store.upsertSynapsePrompt({
        id: typeof body.id === 'string' ? body.id : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        content: String(body.content || ''),
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
        sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : undefined,
        sourceTitle: typeof body.sourceTitle === 'string' ? body.sourceTitle : undefined,
      })
      writeJson(res, 200, { ok: true, note: saved }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/synapse-notes/read') {
      const items = await store.listSynapsePrompts()
      writeJson(res, 200, { ok: true, items }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/synapse-notes/delete') {
      const body = await readJsonBody(req)
      const deleted = await store.deleteSynapsePrompt(String(body.id || ''))
      writeJson(res, 200, { ok: true, deleted }, corsHeaders)
      return
    }

    if (req.method === 'POST' && subPath === '/api/v1/assets/upload') {
      const body = await readJsonBody(req, 30 * 1024 * 1024)
      const assetPath = await store.saveAsset(
        'ReadingSpace/Assets',
        String(body.filename || 'upload.bin'),
        String(body.dataBase64 || ''),
      )
      writeJson(res, 200, { ok: true, assetPath }, corsHeaders)
      return
    }

    writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `Unknown bridge route: ${subPath}` } }, corsHeaders)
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
 * Manages the optional standalone `127.0.0.1:27124` HTTP listener with graceful
 * coexistence when Obsidian ReadingSpace already holds port 27124.
 */
export class StandaloneBridgeController {
  private server: Server | null = null
  private dshRouteActive = false
  private state: BridgeRuntimeStatus['standaloneState'] = 'disabled'
  private message = '未启用'

  constructor(private readonly configMgr: ReadingSpaceConfigManager) {}

  setDshRouteActive(active: boolean): void {
    this.dshRouteActive = active
  }

  getStatus(): BridgeRuntimeStatus {
    const cfg = this.configMgr.getConfig()
    return {
      dshRouteActive: this.dshRouteActive,
      dshRoutePrefix: '/readingspace/bridge/api/v1',
      standalonePort: cfg.bridgePort,
      standaloneState: this.state,
      standaloneMessage: this.message,
    }
  }

  async sync(): Promise<void> {
    await this.stop()
    const cfg = this.configMgr.getConfig()
    if (!cfg.bridgeEnabled || !cfg.autoTakeoverPort) {
      this.state = 'disabled'
      this.message = '独立端口监听已关闭（仍可通过 DSH 内置路由访问）'
      return
    }

    const srv = createServer((req, res) => {
      const url = new URL(req.url || '/', `http://127.0.0.1:${cfg.bridgePort}`)
      void handleReadingSpaceBridgeV1(this.configMgr, req, res, url.pathname, {
        requireBearerToken: true,
      })
    })

    try {
      await new Promise<void>((resolvePromise, rejectPromise) => {
        srv.once('error', rejectPromise)
        srv.listen(cfg.bridgePort, '127.0.0.1', () => {
          srv.off('error', rejectPromise)
          resolvePromise()
        })
      })
      this.server = srv
      this.state = 'listening'
      this.message = `DSH 已守护监听 127.0.0.1:${cfg.bridgePort}（可直接接收 Web / MarginNote 推送）`
    } catch (error) {
      const code = (error as { code?: string })?.code
      if (code === 'EADDRINUSE') {
        this.state = 'obsidian-occupied'
        this.message = `端口 ${cfg.bridgePort} 已由 Obsidian ReadingSpace 占用，已自动切换为共享 Vault 协同模式`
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
    await new Promise<void>((resolvePromise) => {
      try {
        srv.close(() => resolvePromise())
      } catch {
        resolvePromise()
      }
    })
  }
}

/**
 * Internal same-origin RPC handler mounted at `/readingspace/api/<method>`
 * for the DSH Web & Desktop UI panel and `@rs` inline reference trigger.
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
      return store.getOverview(bridgeCtrl.getStatus())

    case 'highlights.list':
      return {
        highlights: await store.getAllHighlights({
          query: typeof payload.query === 'string' ? payload.query : undefined,
          sourceKind: (payload.sourceKind as HighlightSourceKind | 'all' | undefined) ?? 'all',
          tag: typeof payload.tag === 'string' ? payload.tag : undefined,
          filePath: typeof payload.filePath === 'string' ? payload.filePath : undefined,
          limit: typeof payload.limit === 'number' ? payload.limit : 100,
        }),
      }

    case 'highlights.create': {
      const content = String(payload.content ?? '').trim()
      if (!content) throw new Error('高亮内容不能为空')
      const filePath = String(payload.filePath ?? 'ReadingSpace/DSH 摘录收集.md').trim()
      const created = await store.upsertHighlight({
        filePath,
        content,
        sourceKind: (payload.sourceKind as HighlightSourceKind | undefined) ?? 'dsh',
        sourceTitle: typeof payload.sourceTitle === 'string' ? payload.sourceTitle : undefined,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : ['dsh'],
        comments: typeof payload.comment === 'string' && payload.comment.trim() !== ''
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
          : [],
      })
      return { highlight: created }
    }

    case 'highlights.comment': {
      const highlightId = String(payload.highlightId ?? '').trim()
      const comment = String(payload.comment ?? '').trim()
      if (!highlightId || !comment) throw new Error('highlightId and comment are required')
      const updated = await store.addHighlightComment(
        highlightId,
        comment,
        payload.type === 'ai' ? 'ai' : 'manual',
      )
      if (!updated) throw new Error(`未找到高亮卡片: ${highlightId}`)
      return { highlight: updated }
    }

    case 'quicknotes.list':
      return {
        quickNotes: await store.listQuickNotes(),
        synapsePrompts: await store.listSynapsePrompts(),
      }

    case 'quicknotes.create': {
      const content = String(payload.content ?? '').trim()
      if (!content) throw new Error('闪念内容不能为空')
      const res = await store.upsertQuickNote({
        clientNoteId: typeof payload.clientNoteId === 'string' ? payload.clientNoteId : `dsh-qn-${Date.now()}`,
        title: typeof payload.title === 'string' && payload.title.trim() !== ''
          ? payload.title.trim()
          : content.slice(0, 28),
        content,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : ['闪念', 'dsh'],
        targetFolder: typeof payload.targetFolder === 'string' ? payload.targetFolder : 'ReadingSpace/Inbox',
      })
      return res
    }

    case 'notes.list':
      return {
        notes: await store.listMarkdownNotes(typeof payload.limit === 'number' ? payload.limit : 60),
      }

    case 'notes.read': {
      const notePath = String(payload.notePath ?? '').trim()
      if (!notePath) throw new Error('notePath is required')
      return store.readMarkdownNote(notePath)
    }

    case 'vaults.discover': {
      const vaults = await discoverLocalVaults(configMgr.getDefaultVaultPath())
      return {
        currentConfig: configMgr.getConfig(),
        bridge: bridgeCtrl.getStatus(),
        vaults,
      }
    }

    case 'config.update': {
      const updated = await configMgr.update({
        vaultPath: typeof payload.vaultPath === 'string' ? payload.vaultPath : undefined,
        bridgeEnabled: typeof payload.bridgeEnabled === 'boolean' ? payload.bridgeEnabled : undefined,
        bridgePort: typeof payload.bridgePort === 'number' ? payload.bridgePort : undefined,
        bridgeToken: typeof payload.bridgeToken === 'string' ? payload.bridgeToken : undefined,
        autoTakeoverPort: typeof payload.autoTakeoverPort === 'boolean' ? payload.autoTakeoverPort : undefined,
      })
      await bridgeCtrl.sync()
      return {
        config: updated,
        bridge: bridgeCtrl.getStatus(),
        overview: await configMgr.getStore().getOverview(bridgeCtrl.getStatus()),
      }
    }

    case 'bridge.simulate': {
      const kind = String(payload.kind || 'web')
      if (kind === 'marginnote') {
        const pkg: MarginNoteExportPackage = {
          ...SAMPLE_MN_EXPORT,
          exportId: `mn-sim-${Date.now()}`,
          excerpts: [
            {
              mnNoteId: `MN-SIM-${Date.now().toString(36).toUpperCase()}`,
              mnDocMd5: '9f8e7d6c5b4a3210fedcba9876543210',
              text: String(payload.text || '知识的价值不在于收集了多少摘录，而在于它们在下一次思考时能否与当前问题产生碰撞。'),
              range: { startPage: 88, endPage: 88 },
              color: 'yellow',
              createdAt: new Date().toISOString(),
            },
          ],
          cards: [],
        }
        return store.importMarginNotePackage(pkg)
      }
      return store.upsertWebPage({
        ...SAMPLE_WEB_CLIP,
        annotations: [
          {
            annotationId: `web-sim-${Date.now().toString(36)}`,
            pageId: SAMPLE_WEB_CLIP.page.pageId,
            quote: String(payload.text || 'ReadingSpace Bridge 实时连通测试：网页划线已同步至 DeepSeek Harness 高亮空间。'),
            comment: '通过多端兼容测试按钮实时写入',
            color: 'green',
            status: 'active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      })
    }

    case 'references.search': {
      const query = typeof payload.query === 'string' ? payload.query.trim() : ''
      const [highlights, quickNotes, notes] = await Promise.all([
        store.getAllHighlights({ query, limit: 12 }),
        store.listQuickNotes(),
        store.listMarkdownNotes(15),
      ])
      const qLower = query.toLowerCase()
      const matchedQuick = quickNotes
        .filter((qn) => qLower === '' || `${qn.title}\n${qn.content}`.toLowerCase().includes(qLower))
        .slice(0, 6)
      const matchedNotes = notes
        .filter((n) => qLower === '' || `${n.title}\n${n.notePath}`.toLowerCase().includes(qLower))
        .slice(0, 6)
      return {
        highlights,
        quickNotes: matchedQuick,
        notes: matchedNotes,
      }
    }

    default:
      throw Object.assign(new Error(`Unknown ReadingSpace API method: "${method}"`), { statusCode: 404 })
  }
}
