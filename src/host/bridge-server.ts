import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import {
  applyNoteOrganizerConfigPatch,
  type NoteOrganizerConfigPatch,
} from '../core/note-organizer.ts'
import { isLookupMarkDue } from '../core/lookup-review.ts'
import {
  READING_SPACE_WEB_PROTOCOL_VERSION,
  type AiPromptsConfig,
  type AnnotationStyle,
  type ArchiveCardStyle,
  type ArchiveItem,
  type ArchiveItemType,
  type ArchiveSortBy,
  type ArchiveViewMode,
  type BackupRestoreMode,
  type BridgeRuntimeStatus,
  type BuiltinHighlightColor,
  type DshModelRoute,
  type ExcerptAutoMindGroupMode,
  type ExcerptAutoMindWriteAction,
  type HeatmapPaletteId,
  type HighlightAnchorMeta,
  type HighlightCardLayout,
  type HighlightColor,
  type HighlightPaletteItem,
  type HighlightSortBy,
  type HighlightSourceKind,
  type HomeWidgetLayoutItem,
  type IntegrationsConfig,
  type LookupMarkRecord,
  type MarginNoteExportPackage,
  type MindArrangeMode,
  type MindCardStyle,
  type MindConnectorMode,
  type MindGroupFrame,
  type MindMapDoc,
  type MindMapNode,
  type MiniDockChatCorner,
  type NoteOrganizeApplyRequest,
  type NoteOrganizerSettings,
  type OnlineDictionarySourceId,
  type ReadingSpaceStatusNotice,
  type QuickNotePayload,
  type QuickNoteRecord,
  type QuickQueryTemplate,
  type ReadingSpaceOverview,
  type ReadingSpacePluginConfig,
  type ReadingStatus,
  type ReadingStatusStylesConfig,
  type RsColorMode,
  type RsSkinId,
  type RsThemeId,
  type SortDirection,
  type SpaceId,
  type SynapseConvertBehavior,
  type ToolbarId,
  type TtsEngineConfig,
  type VisualChartDoc,
  type VisualChartKind,
  type VocabMasteryLevel,
  type WebPageUpsertPayload,
} from '../core/types.ts'
import { readEpubChapterHtml } from '../core/epub-service.ts'
import {
  MAX_VISUAL_WIDGET_SUMMARY,
  MAX_VISUAL_WIDGET_TITLE,
  normalizeVisualChartKind,
  sanitizeVisualWidgetHtml,
} from '../core/visual-widget.ts'
import { discoverObsidianVaultsOptIn, parseWeReadExportText } from '../core/vault-store.ts'
import {
  getLocalizedDefaultPrompts,
  getLocalizedDefaultQuickTemplates,
  ReadingSpaceConfigManager,
} from './config-manager.ts'
import type { DshNativeQueryRuntime } from './dsh-query-service.ts'
import type { EdgeVoiceCompanionHub } from './edge-companion-service.ts'
import { lookupOnlineDictionary } from './online-dictionary-service.ts'
import {
  applyNoteOrganization,
  buildNoteOrganizeBundle,
  detectNoteOrganizerEnvironment,
} from './note-organizer-service.ts'
import { getBuiltinEdgeVoices, getTtsCloudPresets } from './tts-service.ts'
import { WeReadLeaseBusy, WeReadSyncService } from './weread-sync-service.ts'
import { translate, type LocaleId } from '../i18n/engine.ts'
import type { RsErrorCode } from '../i18n/errors.ts'

function bridgeError(message: string, errorCode?: RsErrorCode, statusCode?: number): Error {
  return Object.assign(new Error(message), {
    ...(errorCode ? { errorCode } : {}),
    ...(statusCode ? { statusCode } : {}),
  })
}

export const wereadSync = new WeReadSyncService()

const MAX_JSON_BODY = 256 * 1024 * 1024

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
          pluginVersion: '0.2.4',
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
  private statusKind: 'disabled_default' | 'disabled_standalone' | 'listening' | 'occupied' | 'error' =
    'disabled_default'
  private statusPort = 0
  private statusError = ''

  private readonly configMgr: ReadingSpaceConfigManager

  constructor(configMgr: ReadingSpaceConfigManager = new ReadingSpaceConfigManager()) {
    this.configMgr = configMgr
  }

  setDshRouteActive(active: boolean): void {
    this.dshRouteActive = active
  }

  getStatus(locale: LocaleId = 'zh-CN'): BridgeRuntimeStatus {
    const cfg = this.configMgr.getConfig()
    let standaloneMessage: string
    if (this.statusKind === 'disabled_default') {
      standaloneMessage = translate(locale, 'host.bridge.statusDisabledDefault')
    } else if (this.statusKind === 'disabled_standalone') {
      standaloneMessage = translate(locale, 'host.bridge.statusDisabledStandalone')
    } else if (this.statusKind === 'listening') {
      standaloneMessage = translate(locale, 'host.bridge.statusListening', { port: this.statusPort })
    } else if (this.statusKind === 'occupied') {
      standaloneMessage = translate(locale, 'host.bridge.statusPortOccupied', { port: this.statusPort })
    } else {
      standaloneMessage = this.statusError
    }
    return {
      dshRouteActive: this.dshRouteActive,
      webMnBridgeEnabled: cfg.integrations.webMnBridgeEnabled,
      standalonePort: cfg.integrations.bridgePort,
      standaloneState: this.state,
      standaloneMessage,
    }
  }

  async sync(): Promise<void> {
    await this.stop()
    const cfg = this.configMgr.getConfig()
    if (!cfg.integrations.webMnBridgeEnabled) {
      this.state = 'disabled'
      this.statusKind = 'disabled_standalone'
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
      this.statusKind = 'listening'
      this.statusPort = port
    } catch (error) {
      const code = (error as { code?: string })?.code
      if (code === 'EADDRINUSE') {
        this.state = 'obsidian-occupied'
        this.statusKind = 'occupied'
        this.statusPort = port
      } else {
        this.state = 'error'
        this.statusKind = 'error'
        this.statusError = error instanceof Error ? error.message : String(error)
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

function parseWeReadListEntry(value: unknown) {
  if (!value || typeof value !== 'object') return undefined
  const entry = value as Record<string, unknown>
  const validNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
  return {
    title: typeof entry.title === 'string' ? entry.title : undefined,
    author: typeof entry.author === 'string' ? entry.author : undefined,
    category: typeof entry.category === 'string' ? entry.category : undefined,
    cover: typeof entry.cover === 'string' ? entry.cover : undefined,
    progress: validNumber(entry.progress),
    readingSeconds: validNumber(entry.readingSeconds),
    noteCount: validNumber(entry.noteCount),
    reviewCount: validNumber(entry.reviewCount),
    bookmarkCount: validNumber(entry.bookmarkCount),
    readUpdateTime: validNumber(entry.readUpdateTime),
    finishReading: typeof entry.finishReading === 'boolean' ? entry.finishReading : undefined,
  }
}

async function buildPanelOverview(
  configMgr: ReadingSpaceConfigManager,
  bridgeCtrl: StandaloneBridgeController,
  locale: LocaleId = 'zh-CN',
): Promise<ReadingSpaceOverview> {
  const store = configMgr.getStore()
  const isStandalone = configMgr.isStandaloneMode()
  const standaloneImported = isStandalone
    ? undefined
    : await configMgr.getStandaloneStore().countImportedObsidianHighlights()
  const weReadActivity = isStandalone ? await wereadSync.readingActivity(store.getLibraryPath(locale)) : {}
  const overview = await store.getOverview(bridgeCtrl.getStatus(locale), isStandalone, standaloneImported, weReadActivity, locale)
  if (!isStandalone) {
    const standaloneCharts = await configMgr.getStandaloneStore().listVisualCharts()
    return {
      ...overview,
      totalVisualCharts: standaloneCharts.length,
      visualCharts: standaloneCharts,
    }
  }
  return overview
}

function resolveDidaProjectIdForRecord(qn: QuickNoteRecord, cfgProjectId?: string): string {
  if (qn.externalProjectId?.trim()) return qn.externalProjectId.trim()
  if (qn.externalTaskUrl) {
    const m = qn.externalTaskUrl.match(/#p\/([^/]+)\/tasks\//)
    if (m?.[1]) return m[1]
  }
  return cfgProjectId?.trim() || ''
}

function buildDidaTaskPayload(qn: QuickNoteRecord, projectId?: string): Record<string, unknown> {
  const priorityNum =
    qn.priority === 'high' ? 5 : qn.priority === 'medium' ? 3 : qn.priority === 'low' ? 1 : 0
  const body: Record<string, unknown> = {
    title: qn.title,
    content: qn.content,
    priority: priorityNum,
    reminders: [],
    ...(projectId ? { projectId } : {}),
  }
  if (qn.dueAt) {
    body.dueDate = new Date(qn.dueAt).toISOString().replace(/\.\d{3}Z$/, '+0000')
    body.isAllDay = false
    body.reminders = ['TRIGGER:PT0S']
  }
  return body
}

async function createRemoteDidaTask(
  cfg: IntegrationsConfig,
  qn: QuickNoteRecord,
  locale: LocaleId = 'zh-CN',
): Promise<{ taskId: string; projectId: string; taskUrl: string } | null> {
  const token = cfg.didaAccessToken?.trim()
  if (!cfg.didaEnabled || !token) return null
  const server = cfg.didaServer === 'ticktick' ? 'ticktick' : 'dida365'
  const apiBase = server === 'ticktick' ? 'https://api.ticktick.com' : 'https://api.dida365.com'
  const webHost = server === 'ticktick' ? 'https://ticktick.com' : 'https://dida365.com'

  const res = await fetch(`${apiBase}/open/v1/task`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildDidaTaskPayload(qn, cfg.didaProjectId?.trim() || undefined)),
  })
  if (!res.ok) {
    const errBody = await res.text().catch(() => '')
    throw bridgeError(
      translate(locale, 'host.bridge.didaSyncFailedHttp', {
        status: res.status,
        detail: errBody ? `: ${errBody.slice(0, 120)}` : '',
      }),
      'dida_network_failed',
    )
  }
  const created = (await res.json()) as { id?: string; projectId?: string }
  const taskId = created.id || ''
  const projectId = created.projectId || cfg.didaProjectId?.trim() || 'inbox'
  const taskUrl =
    taskId && projectId
      ? `${webHost}/webapp/#p/${projectId}/tasks/${taskId}`
      : `${webHost}/webapp/`
  return taskId ? { taskId, projectId, taskUrl } : null
}

async function syncUpdateRemoteDidaTaskBestEffort(
  cfg: IntegrationsConfig,
  qn: QuickNoteRecord,
): Promise<void> {
  const token = cfg.didaAccessToken?.trim()
  if (!cfg.didaEnabled || !token || cfg.didaSyncUpdates === false || !qn.externalTaskId) return
  const server = cfg.didaServer === 'ticktick' ? 'ticktick' : 'dida365'
  const apiBase = server === 'ticktick' ? 'https://api.ticktick.com' : 'https://api.dida365.com'
  const projectId = resolveDidaProjectIdForRecord(qn, cfg.didaProjectId)

  try {
    await fetch(`${apiBase}/open/v1/task/${encodeURIComponent(qn.externalTaskId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: qn.externalTaskId,
        ...buildDidaTaskPayload(qn, projectId || undefined),
        status: qn.completed ? 2 : 0,
      }),
    })
  } catch {
    // Non-blocking remote update
  }
}

async function syncCompleteRemoteDidaTaskBestEffort(
  cfg: IntegrationsConfig,
  qn: QuickNoteRecord,
): Promise<void> {
  const token = cfg.didaAccessToken?.trim()
  if (!cfg.didaEnabled || !token || cfg.didaSyncUpdates === false || !qn.externalTaskId) return
  const projectId = resolveDidaProjectIdForRecord(qn, cfg.didaProjectId)
  if (!projectId) return
  const server = cfg.didaServer === 'ticktick' ? 'ticktick' : 'dida365'
  const apiBase = server === 'ticktick' ? 'https://api.ticktick.com' : 'https://api.dida365.com'

  try {
    if (qn.completed) {
      await fetch(
        `${apiBase}/open/v1/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(qn.externalTaskId)}/complete`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        },
      )
    } else {
      await syncUpdateRemoteDidaTaskBestEffort(cfg, qn)
    }
  } catch {
    // Non-blocking remote completion sync
  }
}

async function syncDeleteRemoteDidaTaskBestEffort(
  cfg: IntegrationsConfig,
  qn: QuickNoteRecord,
): Promise<void> {
  const token = cfg.didaAccessToken?.trim()
  if (!cfg.didaEnabled || !token || !cfg.didaSyncDelete || !qn.externalTaskId) return
  const projectId = resolveDidaProjectIdForRecord(qn, cfg.didaProjectId)
  if (!projectId) return
  const server = cfg.didaServer === 'ticktick' ? 'ticktick' : 'dida365'
  const apiBase = server === 'ticktick' ? 'https://api.ticktick.com' : 'https://api.dida365.com'
  try {
    await fetch(
      `${apiBase}/open/v1/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(qn.externalTaskId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      },
    )
  } catch {
    // Non-blocking remote delete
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
  queryRuntime?: DshNativeQueryRuntime,
  edgeCompanion?: EdgeVoiceCompanionHub,
  reqSignal?: AbortSignal,
  locale: LocaleId = 'zh-CN',
): Promise<unknown> {
  const store = configMgr.getStore()

  switch (method) {
    case 'config.chatShortcuts': {
      const { chatAliases, chatPrompts, chatIntegration } = configMgr.getConfig()
      const dismissedVisualWidgetIds = await configMgr.getStandaloneStore().getDismissedVisualWidgetIds()
      return { chatAliases, chatPrompts, chatIntegration, dismissedVisualWidgetIds }
    }
    case 'overview': {
      const compStatus = edgeCompanion?.getStatus(locale) ?? null
      const libraryError = configMgr.getStandaloneLibraryError(locale)
      return {
        overview: libraryError ? null : await buildPanelOverview(configMgr, bridgeCtrl, locale),
        libraryError,
        config: configMgr.getConfig(),
        dshQueryReady: queryRuntime?.isAvailable() ?? false,
        dshModels: queryRuntime
          ? await queryRuntime.listConfiguredModels()
          : { defaultRoute: null, models: [] },
        ttsVoices: compStatus?.voices?.length ? compStatus.voices : getBuiltinEdgeVoices(locale),
        edgeCompanion: compStatus,
        ttsCloudPresets: getTtsCloudPresets(locale),
        defaultAiPrompts: getLocalizedDefaultPrompts(locale),
        defaultQuickTemplates: getLocalizedDefaultQuickTemplates(locale),
      }
    }

    // ── Edge Browser Voice Companion Bridge (100% W3C speechSynthesis · Zero 403) ──
    case 'tts.edgeCompanionStatus': {
      if (!edgeCompanion) return { status: null }
      if (payload.ensure === true) {
        await edgeCompanion.ensureServer()
      }
      return { status: edgeCompanion.getStatus(locale) }
    }

    case 'tts.edgeCompanionOpen': {
      if (!edgeCompanion) {
        throw bridgeError(translate(locale, 'host.bridge.edgeCompanionNotInitialized'), 'tts_unavailable')
      }
      return edgeCompanion.openInMicrosoftEdge(locale)
    }

    case 'tts.edgeCompanionSpeak': {
      if (!edgeCompanion) {
        throw bridgeError(translate(locale, 'host.bridge.edgeCompanionNotInitialized'), 'tts_unavailable')
      }
      const res = await edgeCompanion.speakSentence(
        {
          text: String(payload.text ?? ''),
          voice: typeof payload.voice === 'string' ? payload.voice : undefined,
          rate: typeof payload.rate === 'number' ? payload.rate : undefined,
        },
        reqSignal,
        locale,
      )
      return { spoken: res.spoken, status: edgeCompanion.getStatus(locale) }
    }

    case 'tts.edgeCompanionStop': {
      edgeCompanion?.stopSpeaking()
      return { ok: true }
    }

    // ── Archive & Reader ──
    case 'archives.list': {
      const archives = await store.listArchives({
        status: (payload.status as ReadingStatus | 'all' | undefined) ?? 'all',
        itemType: (payload.itemType as ArchiveItemType | 'all' | undefined) ?? 'all',
        query: typeof payload.query === 'string' ? payload.query : undefined,
      })
      return {
        archives,
        ...(payload.includeNoteMetrics === true ? { noteMetrics: await store.countArchiveNotes(archives) } : {}),
      }
    }

    case 'archives.create': {
      const title = String(payload.title ?? '').trim()
      const content = String(payload.content ?? '').trim()
      if (!title || !content) throw new Error(translate(locale, 'host.bridge.titleAndContentRequired'))
      const archive = await store.createOrUpdateArchiveDocument({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title,
        author: typeof payload.author === 'string' ? payload.author : undefined,
        itemType: (payload.itemType as ArchiveItemType | undefined) ?? 'markdown',
        content,
        sourceUrl: typeof payload.sourceUrl === 'string' ? payload.sourceUrl : undefined,
        summary: typeof payload.summary === 'string' ? payload.summary : undefined,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
      })
      return { archive }
    }

    case 'archives.importBinary': {
      const fileName = String(payload.fileName ?? '').trim()
      const base64Data = String(payload.base64Data ?? '').trim()
      if (!fileName || !base64Data) {
        throw bridgeError(translate(locale, 'host.bridge.fileNameAndBinaryRequired'), 'import_failed')
      }
      const archive = await store.importBinaryArchive(
        {
          fileName,
          base64Data,
          title: typeof payload.title === 'string' ? payload.title : undefined,
          author: typeof payload.author === 'string' ? payload.author : undefined,
          tags: Array.isArray(payload.tags) ? payload.tags.map(String) : undefined,
        },
        { locale },
      )
      return { archive }
    }

    case 'archives.importUrl': {
      const url = String(payload.url ?? '').trim()
      if (!url) throw bridgeError(translate(locale, 'host.bridge.validUrlRequired'), 'import_failed')
      const archive = await store.importUrlToArchive(
        url,
        typeof payload.title === 'string' ? payload.title : undefined,
        Array.isArray(payload.tags) ? payload.tags : undefined,
        locale,
      )
      return { archive }
    }

    case 'archives.progress': {
      const archiveId = String(payload.archiveId ?? '').trim()
      const archive = await store.updateArchiveProgress(archiveId, {
        progress: typeof payload.progress === 'number' ? payload.progress : undefined,
        readingStatus: payload.readingStatus as ReadingStatus | undefined,
        addMinutes: typeof payload.addMinutes === 'number' ? payload.addMinutes : undefined,
        lastLocation: payload.lastLocation as ArchiveItem['lastLocation'] | undefined,
        readingOpened: payload.readingOpened === true,
        restoreRemoteStatus: payload.restoreRemoteStatus === true,
      })
      return { archive }
    }

    case 'archives.saveCover': {
      const archiveId = String(payload.archiveId ?? '').trim()
      const base64Data = String(payload.base64Data ?? '').trim()
      if (!archiveId || !base64Data) return { archive: null }
      const archive = await store.saveArchiveCoverBase64(archiveId, base64Data)
      return { archive }
    }

    case 'archives.delete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianDeleteArchiveForbidden'))
      }
      const archiveId = String(payload.archiveId ?? '').trim()
      if (!archiveId) throw new Error(translate(locale, 'host.bridge.archiveIdRequired'))
      const res = await store.deleteArchive(archiveId, { forbidExternalObsidianVault: true, locale })
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'archives.batchDelete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianBatchDeleteArchiveForbidden'))
      }
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : []
      const res = await store.batchDeleteArchives(ids, { forbidExternalObsidianVault: true, locale })
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'archives.batchUpdateStatus': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianBatchUpdateStatusForbidden'))
      }
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : []
      const readingStatus: ReadingStatus =
        payload.readingStatus === 'finished' || payload.readingStatus === 'unread' ? payload.readingStatus : 'reading'
      const res = await store.batchUpdateArchivesStatus(ids, readingStatus, locale)
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'archives.updateTags': {
      if (!configMgr.isStandaloneMode()) throw new Error(translate(locale, 'host.bridge.switchStandaloneForTags'))
      const ids = Array.isArray(payload.ids) ? payload.ids.filter((id): id is string => typeof id === 'string') : []
      return {
        updatedCount: await store.updateArchiveTags(ids, {
          add: Array.isArray(payload.add) ? payload.add : undefined,
          remove: Array.isArray(payload.remove) ? payload.remove : undefined,
        }, locale),
      }
    }

    case 'documents.read': {
      const target = String(payload.target ?? '').trim()
      if (!target) throw new Error('target is required')
      return store.readDocument(target, {
        chapterIndex: typeof payload.chapterIndex === 'number' ? payload.chapterIndex : undefined,
        includeBinaryText: payload.includeBinaryText === true,
        locale,
      })
    }

    case 'epub.chapter': {
      const archiveId = String(payload.archiveId ?? '').trim()
      const chapterIndex = typeof payload.chapterIndex === 'number' ? payload.chapterIndex : 0
      const rawBaseUrl = String(payload.rawAssetBaseUrl ?? '/readingspace/raw/epub')
      const { archive, absPath } = await store.resolveArchiveFile(archiveId)
      return readEpubChapterHtml(archive?.id || archiveId, absPath, chapterIndex, rawBaseUrl, locale)
    }

    case 'lookupMarks.list': {
      const filePath = typeof payload.filePath === 'string' ? payload.filePath : undefined
      return { marks: await store.listLookupMarks(filePath) }
    }

    case 'lookupMarks.upsert': {
      const filePath = String(payload.filePath ?? '').trim()
      const term = String(payload.term ?? '').trim()
      const brief = String(payload.brief ?? '').trim()
      if (!filePath || !term || !brief) throw new Error(translate(locale, 'host.bridge.lookupMarkFieldsRequired'))
      const mastery: VocabMasteryLevel | undefined =
        payload.mastery === 'learning' || payload.mastery === 'reviewing' || payload.mastery === 'mastered'
          ? payload.mastery
          : undefined
      const syncedComments: Array<{ highlightId: string; commentId: string }> = []
      const mark = await store.upsertLookupMark(
        {
          id: typeof payload.id === 'string' ? payload.id : undefined,
          filePath,
          archiveId: typeof payload.archiveId === 'string' ? payload.archiveId : undefined,
          sourceTitle: typeof payload.sourceTitle === 'string' ? payload.sourceTitle : undefined,
          term,
          brief,
          detailMd: typeof payload.detailMd === 'string' ? payload.detailMd : undefined,
          templateId: typeof payload.templateId === 'string' ? payload.templateId : undefined,
          sentence: typeof payload.sentence === 'string' ? payload.sentence : undefined,
          chapterIndex: typeof payload.chapterIndex === 'number' ? payload.chapterIndex : undefined,
          pageNumber: typeof payload.pageNumber === 'number' ? payload.pageNumber : undefined,
          inVocabBook: typeof payload.inVocabBook === 'boolean' ? payload.inVocabBook : undefined,
          mastery,
        },
        {
          attachFusionToHighlight: payload.attachFusionToHighlight === true,
          onAttached: (receipt) => syncedComments.push(receipt),
        },
      )
      return { mark, marks: await store.listLookupMarks(filePath), syncedComments }
    }

    case 'lookupMarks.review': {
      const id = String(payload.id ?? '').trim()
      const mastery: VocabMasteryLevel =
        payload.mastery === 'mastered' || payload.mastery === 'reviewing' ? payload.mastery : 'learning'
      const mark = await store.reviewLookupMark(id, mastery)
      return { mark, marks: await store.listLookupMarks() }
    }

    case 'lookupMarks.delete': {
      const id = String(payload.id ?? '').trim()
      const filePath = typeof payload.filePath === 'string' ? payload.filePath : undefined
      const removed = await store.deleteLookupMarks(id ? [id] : [])
      return { removed, marks: await store.listLookupMarks(filePath) }
    }

    case 'lookupMarks.batchDelete': {
      const ids = Array.isArray(payload.ids) ? payload.ids.map((x) => String(x ?? '').trim()).filter(Boolean) : []
      const filePath = typeof payload.filePath === 'string' ? payload.filePath : undefined
      const removed = await store.deleteLookupMarks(ids)
      return { removed, marks: await store.listLookupMarks(filePath) }
    }

    case 'lookupMarks.restore': {
      const records = Array.isArray(payload.records) ? (payload.records as LookupMarkRecord[]) : []
      const filePath = typeof payload.filePath === 'string' ? payload.filePath : undefined
      const restored = await store.restoreLookupMarks(records)
      return { restored, marks: await store.listLookupMarks(filePath) }
    }

    case 'lookupMarks.enrollHighlight': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianEnrollFlashcardForbidden'))
      }
      const highlightId = String(payload.highlightId ?? '').trim()
      if (!highlightId) throw new Error(translate(locale, 'host.bridge.highlightIdRequired'))
      const res = await store.enrollHighlightAsFlashcard(highlightId, locale)
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── Pomodoro Focus History (`.reading-space/pomodoro/history.json`) ──
    case 'pomodoro.historyList':
      return { history: await store.listPomodoroHistory() }

    case 'pomodoro.historyAppend': {
      const focusSeconds = Number(payload.focusSeconds ?? 0)
      if (!Number.isFinite(focusSeconds) || focusSeconds <= 0) {
        throw new Error(translate(locale, 'host.bridge.invalidFocusSeconds'))
      }
      const res = await store.appendPomodoroHistory({
        focusSeconds,
        endedAt: typeof payload.endedAt === 'number' ? payload.endedAt : undefined,
        archiveId: typeof payload.archiveId === 'string' ? payload.archiveId : undefined,
        notePath: typeof payload.notePath === 'string' ? payload.notePath : undefined,
        noteName: typeof payload.noteName === 'string' ? payload.noteName : undefined,
        rotten: Boolean(payload.rotten),
        phase:
          payload.phase === 'shortBreak' || payload.phase === 'longBreak' || payload.phase === 'focus'
            ? payload.phase
            : 'focus',
      })
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'pomodoro.historyDelete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianDeletePomodoroForbidden'))
      }
      const history = await store.deletePomodoroHistoryEntry(String(payload.id ?? ''), locale)
      return {
        history,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'pomodoro.historyClear': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianClearPomodoroForbidden'))
      }
      await store.clearPomodoroHistory(locale)
      return {
        history: [],
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── Highlights ──
    case 'highlights.list':
      return {
        highlights: await store.getAllHighlights({
          id: typeof payload.id === 'string' && payload.id.trim() !== '' ? payload.id.trim() : undefined,
          query: typeof payload.query === 'string' ? payload.query : undefined,
          archiveId: typeof payload.archiveId === 'string' ? payload.archiveId : undefined,
          filePath: typeof payload.filePath === 'string' ? payload.filePath : undefined,
          style: (payload.style as AnnotationStyle | 'all' | undefined) ?? 'all',
          color: (payload.color as HighlightColor | 'all' | undefined) ?? 'all',
          sourceKind: (payload.sourceKind as HighlightSourceKind | 'all' | undefined) ?? 'all',
          tag: typeof payload.tag === 'string' ? payload.tag : undefined,
          feature: payload.feature === 'doodle' || payload.feature === 'withComment' ||
            payload.feature === 'noComment' || payload.feature === 'remoteDeleted' ? payload.feature : undefined,
          createdAfter: typeof payload.createdAfter === 'number' && Number.isFinite(payload.createdAfter) ? payload.createdAfter : undefined,
          createdBefore: typeof payload.createdBefore === 'number' && Number.isFinite(payload.createdBefore) ? payload.createdBefore : undefined,
          sortBy:
            payload.sortBy === 'bookOrder' ||
            payload.sortBy === 'updated' ||
            payload.sortBy === 'created' ||
            payload.sortBy === 'commentCount'
              ? (payload.sortBy as HighlightSortBy)
              : undefined,
          sortOrder:
            payload.sortOrder === 'asc' || payload.sortOrder === 'desc'
              ? (payload.sortOrder as SortDirection)
              : undefined,
          limit: typeof payload.limit === 'number' ? payload.limit : 120,
        }),
      }

    case 'highlights.delete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianDeleteHighlightForbidden'))
      }
      const highlightId = String(payload.highlightId ?? '').trim()
      if (!highlightId) throw new Error(translate(locale, 'host.bridge.highlightIdRequired'))
      const res = await store.deleteHighlight(highlightId, { forbidExternalObsidianVault: true, locale })
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'highlights.batchUpdate': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianBatchUpdateHighlightForbidden'))
      }
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : []
      const res = await store.batchUpdateHighlights(ids, {
        restoreWeReadStyle: payload.restoreWeReadStyle === true,
        color: typeof payload.color === 'string' ? (payload.color as HighlightColor) : undefined,
        style:
          payload.style === 'highlight' || payload.style === 'underline' || payload.style === 'wavy'
            ? payload.style
            : undefined,
        addTags: Array.isArray(payload.addTags) ? payload.addTags.map(String) : undefined,
        removeTags: Array.isArray(payload.removeTags) ? payload.removeTags.map(String) : undefined,
        replaceTags: Array.isArray(payload.replaceTags) ? payload.replaceTags.map(String) : undefined,
      }, locale)
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'highlights.batchDelete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianBatchDeleteHighlightForbidden'))
      }
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : []
      const res = await store.batchDeleteHighlights(ids, { forbidExternalObsidianVault: true, locale })
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'highlights.upsert': {
      const content = String(payload.content ?? '').trim()
      if (!content) throw new Error(translate(locale, 'host.bridge.highlightContentRequired'))
      // i18n-ignore: canonical vault path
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
        sourceKind: payload.sourceKind as HighlightSourceKind | undefined,
        sourceUrl: typeof payload.sourceUrl === 'string' ? payload.sourceUrl : undefined,
        pageNumber: typeof payload.pageNumber === 'number' ? payload.pageNumber : undefined,
        position: typeof payload.position === 'number' ? payload.position : undefined,
        endPosition: typeof payload.endPosition === 'number' ? payload.endPosition : undefined,
        meta: payload.meta as HighlightAnchorMeta | undefined,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : undefined,
        images: Array.isArray(payload.images) ? payload.images.map(String).filter(Boolean) : undefined,
        comments:
          (typeof payload.comment === 'string' && payload.comment.trim() !== '') ||
          (Array.isArray(payload.commentImages) && payload.commentImages.length > 0)
            ? [
                {
                  id: `cmt-${Date.now()}`,
                  content: typeof payload.comment === 'string' ? payload.comment.trim() : '',
                  type: 'manual',
                  timestamp: new Date().toISOString(),
                  created: Date.now(),
                  updated: Date.now(),
                  ...(Array.isArray(payload.commentImages) && payload.commentImages.length > 0
                    ? { images: payload.commentImages.map(String).filter(Boolean) }
                    : {}),
                },
              ]
            : undefined,
      })
      return { highlight }
    }

    case 'media.upload': {
      const dataUrl = String(payload.dataUrl ?? '').trim()
      const mimeHint = typeof payload.mimeType === 'string' ? payload.mimeType : undefined
      const targetStore = configMgr.isStandaloneMode() ? store : configMgr.getStandaloneStore()
      return targetStore.saveMediaAsset(dataUrl, mimeHint, locale)
    }

    case 'highlights.updateImages': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianUpdateImagesForbidden'))
      }
      const highlightId = String(payload.highlightId ?? '').trim()
      const images = Array.isArray(payload.images) ? payload.images.map(String) : []
      const updated = await store.updateHighlightImages(highlightId, images, locale)
      if (!updated) throw new Error(translate(locale, 'host.bridge.targetCardNotFound'))
      return { highlight: updated }
    }

    case 'highlights.comment': {
      const highlightId = String(payload.highlightId ?? '').trim()
      const comment = String(payload.comment ?? '').trim()
      const images = Array.isArray(payload.images) ? payload.images.map(String).filter(Boolean) : undefined
      const commentType =
        payload.type === 'ai' ? 'ai' : payload.type === 'fusion' ? 'fusion' : 'manual'
      const updated = await store.addHighlightComment(highlightId, comment, commentType, images, locale)
      if (!updated) throw new Error(translate(locale, 'host.bridge.targetCardNotFound'))
      return { highlight: updated }
    }

    case 'highlights.updateComment': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianUpdateCommentForbidden'))
      }
      const highlightId = String(payload.highlightId ?? '').trim()
      const commentId = String(payload.commentId ?? '').trim()
      const comment = String(payload.comment ?? '')
      const images = Array.isArray(payload.images) ? payload.images.map(String).filter(Boolean) : undefined
      const updated = await store.updateHighlightComment(highlightId, commentId, comment, images, locale)
      if (!updated) throw new Error(translate(locale, 'host.bridge.targetCardNotFound'))
      return { highlight: updated }
    }

    case 'highlights.restoreOriginalComment': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianUpdateCommentForbidden'))
      }
      const highlightId = String(payload.highlightId ?? '').trim()
      const commentId = String(payload.commentId ?? '').trim()
      const updated = await store.restoreOriginalWeReadComment(highlightId, commentId, locale)
      if (!updated) throw new Error(translate(locale, 'host.bridge.targetCardNotFound'))
      return { highlight: updated }
    }

    case 'highlights.deleteComment': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianDeleteCommentForbidden'))
      }
      const highlightId = String(payload.highlightId ?? '').trim()
      const commentId = String(payload.commentId ?? '').trim()
      const updated = await store.deleteHighlightComment(highlightId, commentId, locale)
      if (!updated) throw new Error(translate(locale, 'host.bridge.targetCardNotFound'))
      return { highlight: updated }
    }

    case 'activity.record': {
      const day = await store.recordReadingActivity({
        readingMinutes: typeof payload.readingMinutes === 'number' ? payload.readingMinutes : undefined,
        highlightsCreated: typeof payload.highlightsCreated === 'number' ? payload.highlightsCreated : undefined,
        notesCreated: typeof payload.notesCreated === 'number' ? payload.notesCreated : undefined,
        checkedIn: typeof payload.checkedIn === 'boolean' ? payload.checkedIn : undefined,
        pomodorosCompleted:
          typeof payload.pomodorosCompleted === 'number' ? payload.pomodorosCompleted : undefined,
      })
      return {
        day,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'activity.clear': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianClearActivityForbidden'))
      }
      await store.clearReadingActivity({
        includePomodoroHistory: payload.includePomodoroHistory === true,
        locale,
      })
      return {
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'archives.previewWeRead': {
      const rawText = String(payload.rawText ?? '')
      const preview = parseWeReadExportText(
        rawText,
        typeof payload.overrideTitle === 'string' ? payload.overrideTitle : undefined,
        typeof payload.overrideAuthor === 'string' ? payload.overrideAuthor : undefined,
        locale,
      )
      return { preview }
    }

    case 'archives.importWeRead': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianImportWeReadForbidden'))
      }
      const rawText = String(payload.rawText ?? '')
      const result = await store.importWeReadNotes(rawText, {
        overrideTitle: typeof payload.overrideTitle === 'string' ? payload.overrideTitle : undefined,
        overrideAuthor: typeof payload.overrideAuthor === 'string' ? payload.overrideAuthor : undefined,
        tags: Array.isArray(payload.tags) ? payload.tags : undefined,
        locale,
      })
      return {
        result,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── WeRead QR Login & Online Bookshelf Sync (#9) ──
    case 'weread.sessionStatus': {
      const libPath = configMgr.getStandaloneStore().getLibraryPath(locale)
      return { session: await wereadSync.getSessionStatus(libPath, locale), sync: await wereadSync.getSyncStatus(libPath) }
    }

    case 'weread.startQrLogin': {
      return { qrState: await wereadSync.startQrLogin(configMgr.getStandaloneStore().getLibraryPath(locale), locale) }
    }

    case 'weread.pollQrLogin': {
      const libPath = configMgr.getStandaloneStore().getLibraryPath(locale)
      const uid = String(payload.uid ?? '').trim()
      if (!uid) throw bridgeError(translate(locale, 'host.bridge.wereadMissingUid'), 'weread_sync_failed')
      return { qrState: await wereadSync.pollQrLogin(libPath, uid, locale) }
    }

    case 'weread.saveCookie': {
      const libPath = configMgr.getStandaloneStore().getLibraryPath(locale)
      const rawCookie = String(payload.cookie ?? '').trim()
      if (!rawCookie) throw bridgeError(translate(locale, 'host.bridge.wereadCookieRequired'), 'weread_sync_failed')
      return { session: await wereadSync.saveManualCookie(libPath, rawCookie, locale) }
    }

    case 'weread.logout': {
      const libPath = configMgr.getStandaloneStore().getLibraryPath(locale)
      await wereadSync.logout(libPath, locale)
      return { session: { loggedIn: false }, sync: await wereadSync.getSyncStatus(libPath) }
    }

    case 'weread.settings': {
      const path = configMgr.getStandaloneStore().getLibraryPath(locale)
      const schedule = payload.schedule
      const remoteDeletePolicy = payload.remoteDeletePolicy
      return { sync: await wereadSync.settings(path, {
        ...(schedule === 'off' || schedule === 'startup' || schedule === '6h' || schedule === '12h' || schedule === 'daily' ? { schedule } : {}),
        ...(typeof payload.includeShelf === 'boolean' ? { includeShelf: payload.includeShelf } : {}),
        ...(typeof payload.includeDailyReading === 'boolean' ? { includeDailyReading: payload.includeDailyReading } : {}),
        ...(remoteDeletePolicy === 'ask' || remoteDeletePolicy === 'tag' || remoteDeletePolicy === 'delete'
          ? { remoteDeletePolicy }
          : {}),
      }) }
    }

    case 'weread.notebooks': {
      const forceRefresh = payload.forceRefresh === true
      const useCache = payload.useCache === true
      return {
        books: await wereadSync.fetchNotebooks(configMgr.getStandaloneStore(), {
          forceRefresh,
          useCache,
          locale,
        }),
      }
    }

    case 'weread.syncJob':
      return wereadSync.getSyncJob(configMgr.getStandaloneStore().getLibraryPath(locale), locale)

    case 'weread.cancelSync':
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.switchStandaloneGeneral'), 'weread_sync_failed')
      }
      return wereadSync.cancelSync(configMgr.getStandaloneStore().getLibraryPath(locale), String(payload.jobId ?? ''), locale)

    case 'weread.startSync': {
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.switchStandaloneWeReadSync'), 'weread_sync_failed')
      }
      const mode = payload.mode
      if (mode !== 'incremental' && mode !== 'full') {
        throw bridgeError(translate(locale, 'host.bridge.wereadModeRequired'), 'weread_sync_failed')
      }
      const preview = payload.preview === true
      const resumeJobId = typeof payload.resumeJobId === 'string' ? payload.resumeJobId : undefined
      if (!preview && !resumeJobId && mode === 'full' && payload.confirmOverwrite !== true) {
        throw bridgeError(translate(locale, 'host.bridge.wereadConfirmFullOverwrite'), 'weread_sync_failed')
      }
      const bookIds = Array.isArray(payload.bookIds)
        ? payload.bookIds.filter((id): id is string => typeof id === 'string' && /^[\w-]{1,128}$/.test(id))
        : undefined
      if (bookIds && bookIds.length === 0) {
        throw bridgeError(translate(locale, 'host.bridge.wereadSelectBooks'), 'weread_sync_failed')
      }
      const tags = Array.isArray(payload.tags) ? payload.tags.filter((tag): tag is string => typeof tag === 'string') : []
      const standaloneStore = configMgr.getStandaloneStore()
      const libPath = standaloneStore.getLibraryPath(locale)
      const current = await wereadSync.getSyncJob(libPath, locale)
      if (current.busy) return { ...current, attachedExisting: current.job?.state === 'running' || current.job?.state === 'stopping' }

      if (preview || (!resumeJobId && payload.checkRateGuard === true && payload.forceBypassGuard !== true)) {
        const targetBookCount =
          typeof payload.targetBookCount === 'number' ? payload.targetBookCount : bookIds?.length
        const guardWarning = await wereadSync.evaluateRateGuard(libPath, { mode, targetBookCount, wholeShelf: !bookIds, locale })
        if (preview || guardWarning.triggered) {
          return { guardWarning }
        }
      }

      for (let attempt = 0; ; attempt++) {
        try {
          const job = await wereadSync.startSync(standaloneStore, {
            mode, bookIds, tags, resumeJobId,
            restoreDismissed: payload.restoreDismissed === true,
            recordManual: !resumeJobId && (payload.checkRateGuard === true || payload.forceBypassGuard === true),
            locale,
          })
          return { busy: true, job }
        } catch (error) {
          if (!(error instanceof WeReadLeaseBusy)) throw error
          const latest = await wereadSync.getSyncJob(libPath, locale)
          if (latest.busy) {
            return { ...latest, attachedExisting: latest.job?.state === 'running' || latest.job?.state === 'stopping' }
          }
          if (attempt >= 3) throw error
          await wait(20 + Math.random() * 40)
        }
      }
    }

    case 'weread.recheckAuthorization': {
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.switchStandaloneGeneral'), 'weread_sync_failed')
      }
      return wereadSync.recheckAuthorization(configMgr.getStandaloneStore().getLibraryPath(locale), locale)
    }

    case 'weread.verifySession': {
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.switchStandaloneGeneral'), 'weread_sync_failed')
      }
      return wereadSync.verifyAndRenewSession(configMgr.getStandaloneStore().getLibraryPath(locale), {
        forceResume: payload.forceResume === true,
        locale,
      })
    }

    case 'weread.resolveRemoteDeletes': {
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.switchStandaloneWeReadRemoteDeletes'), 'weread_sync_failed')
      }
      const action =
        payload.action === 'delete' || payload.action === 'tag' || payload.action === 'dismiss'
          ? payload.action
          : 'tag'
      const res = await wereadSync.resolvePendingRemoteDeletes(configMgr.getStandaloneStore(), {
        action,
        archiveId: typeof payload.archiveId === 'string' && payload.archiveId.trim() ? payload.archiveId.trim() : undefined,
        forceDeleteProtected: payload.forceDeleteProtected === true,
      })
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'weread.bookPreview': {
      const path = configMgr.getStandaloneStore().getLibraryPath(locale)
      const bookId = String(payload.bookId ?? '').trim()
      return { preview: await wereadSync.fetchBookPreview(path, bookId, parseWeReadListEntry(payload.meta), { used: false }, false, locale) }
    }

    case 'weread.syncBooks': {
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.switchStandaloneWeReadImport'), 'weread_sync_failed')
      }
      const books = (Array.isArray(payload.books) ? payload.books : []).flatMap((book) => {
        if (!book || typeof book !== 'object' || typeof book.bookId !== 'string' || !book.bookId.trim()) return []
        return [{ ...parseWeReadListEntry(book), bookId: book.bookId.trim() }]
      })
      if (!books.length) throw bridgeError(translate(locale, 'host.bridge.wereadSelectBooks'), 'weread_sync_failed')
      const syncRes = await wereadSync.syncSelectedBooks(
        configMgr.getStandaloneStore(), books, Array.isArray(payload.tags) ? payload.tags : [], locale,
      )
      return { ...syncRes, overview: await buildPanelOverview(configMgr, bridgeCtrl, locale) }
    }

    case 'reader.translateParagraphs': {
      if (!queryRuntime || !queryRuntime.isAvailable()) {
        throw new Error(translate(locale, 'host.bridge.dshModelUnavailable'))
      }
      const rawList = Array.isArray(payload.paragraphs) ? payload.paragraphs.map((p) => String(p ?? '').trim()) : []
      const paragraphs = rawList.slice(0, 18)
      if (paragraphs.length === 0) return { translations: [], model: '' }

      const numberedSource = paragraphs.map((p, idx) => `[[${idx + 1}]] ${p}`).join('\n\n')
      const abortCtrl = new AbortController()
      const timer = setTimeout(() => abortCtrl.abort(), 55_000)
      reqSignal?.addEventListener('abort', () => abortCtrl.abort(), { once: true })

      try {
        const { fullText, route } = await queryRuntime.runTextCompletion(configMgr, {
          systemPrompt: translate(locale, 'host.bridge.translateParagraphsSystem'),
          userPrompt: translate(locale, 'host.bridge.translateParagraphsUser', {
            count: paragraphs.length,
            source: numberedSource,
          }),
          maxTokens: 3200,
          purpose: 'query',
          templateId: 'quick-translate',
          signal: abortCtrl.signal,
          locale,
        })

        const translations = paragraphs.map(() => '')
        const regex = /\[\[(\d+)\]\]\s*([\s\S]*?)(?=(?:\n*\[\[\d+\]\])|$)/g
        let match: RegExpExecArray | null
        while ((match = regex.exec(fullText)) !== null) {
          const idx = Number(match[1]) - 1
          if (idx >= 0 && idx < translations.length) {
            translations[idx] = match[2].trim()
          }
        }
        // Fallback line-by-line split if model omitted `[[n]]` markers
        if (translations.every((t) => !t) && fullText.trim()) {
          const splitBlocks = fullText
            .split(/\n{2,}/)
            .map((s) => s.replace(/^\s*(?:\[\d+\]|\d+[.)、])\s*/, '').trim())
            .filter(Boolean)
          for (let i = 0; i < Math.min(translations.length, splitBlocks.length); i++) {
            translations[i] = splitBlocks[i]
          }
        }
        return { translations, model: route.model }
      } finally {
        clearTimeout(timer)
      }
    }

    // ── QuickNotes & Synapse Staging ──
    case 'quicknotes.list':
      return {
        quickNotes: await store.listQuickNotes(),
        synapsePrompts: await store.listSynapsePrompts(),
      }

    case 'quicknotes.upsert': {
      const content = String(payload.content ?? '').trim()
      if (!content) throw new Error(translate(locale, 'host.bridge.contentRequired'))
      const upserted = await store.upsertQuickNote({
        clientNoteId: typeof payload.clientNoteId === 'string' ? payload.clientNoteId : `qn-${Date.now()}`,
        kind: payload.kind === 'todo' ? 'todo' : 'note',
        completed: typeof payload.completed === 'boolean' ? payload.completed : undefined,
        linkedArchiveId: typeof payload.linkedArchiveId === 'string' ? payload.linkedArchiveId : undefined,
        linkedHighlightId: typeof payload.linkedHighlightId === 'string' ? payload.linkedHighlightId : undefined,
        dueAt: payload.dueAt === null ? null : typeof payload.dueAt === 'number' ? payload.dueAt : undefined,
        remindedAt:
          payload.remindedAt === null ? null : typeof payload.remindedAt === 'number' ? payload.remindedAt : undefined,
        recurrence:
          payload.recurrence === 'daily' || payload.recurrence === 'weekly' || payload.recurrence === 'none'
            ? payload.recurrence
            : undefined,
        priority:
          payload.priority === 'high' ||
          payload.priority === 'medium' ||
          payload.priority === 'low' ||
          payload.priority === 'none'
            ? payload.priority
            : undefined,
        externalTaskId: typeof payload.externalTaskId === 'string' ? payload.externalTaskId : undefined,
        externalProjectId: typeof payload.externalProjectId === 'string' ? payload.externalProjectId : undefined,
        externalTaskUrl: typeof payload.externalTaskUrl === 'string' ? payload.externalTaskUrl : undefined,
        title: typeof payload.title === 'string' && payload.title.trim() !== '' ? payload.title.trim() : content.slice(0, 28),
        content,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
        images: Array.isArray(payload.images) ? payload.images.map(String).filter(Boolean) : undefined,
      }, { locale })

      // Full-lifecycle Dida365 / TickTick auto-sync (auto-create on new todo OR auto-update on edited todo)
      const intCfg = configMgr.getConfig().integrations
      if (intCfg.didaEnabled && intCfg.didaAccessToken?.trim()) {
        const savedQn = await store.readQuickNote(upserted.clientNoteId)
        if (savedQn && savedQn.kind === 'todo') {
          if (!savedQn.externalTaskId && intCfg.didaAutoSync) {
            try {
              const remote = await createRemoteDidaTask(intCfg, savedQn, locale)
              if (remote) {
                await store.upsertQuickNote({
                  ...savedQn,
                  externalTaskId: remote.taskId,
                  externalProjectId: remote.projectId,
                  externalTaskUrl: remote.taskUrl,
                }, { locale })
              }
            } catch {
              // Keep local todo saved even if network is offline
            }
          } else if (savedQn.externalTaskId && payload.skipExternalSync !== true) {
            void syncUpdateRemoteDidaTaskBestEffort(intCfg, savedQn)
          }
        }
      }
      return upserted
    }

    case 'quicknotes.toggleTodo': {
      const id = String(payload.clientNoteId ?? '')
      const reminderDueAt = typeof payload.reminderDueAt === 'number' ? payload.reminderDueAt : undefined
      if (reminderDueAt !== undefined) {
        const current = await store.readQuickNote(id)
        if (current && (current.completed || current.dueAt !== reminderDueAt)) return { item: current }
      }
      const item = await store.toggleQuickNoteTodo(id)
      if (item && item.externalTaskId) {
        const intCfg = configMgr.getConfig().integrations
        if (item.completed) {
          await syncCompleteRemoteDidaTaskBestEffort(intCfg, item)
        } else {
          await syncUpdateRemoteDidaTaskBestEffort(intCfg, item)
        }
      }
      return { item }
    }

    case 'quicknotes.delete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianDeleteQuickNoteForbidden'))
      }
      const targetId = String(payload.clientNoteId ?? '')
      const beforeDelete = await store.readQuickNote(targetId)
      const deleted = await store.deleteQuickNote(targetId, locale)
      if (deleted && beforeDelete?.externalTaskId) {
        void syncDeleteRemoteDidaTaskBestEffort(configMgr.getConfig().integrations, beforeDelete)
      }
      return {
        deleted,
        quickNotes: await store.listQuickNotes(),
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'synapse.upsert': {
      const item = await store.upsertSynapsePrompt({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title: typeof payload.title === 'string' ? payload.title : undefined,
        content: String(payload.content ?? ''),
        sourceTitle: typeof payload.sourceTitle === 'string' ? payload.sourceTitle : undefined,
        sourceRef: typeof payload.sourceRef === 'string' ? payload.sourceRef : undefined,
        selected: typeof payload.selected === 'boolean' ? payload.selected : undefined,
        pinned: typeof payload.pinned === 'boolean' ? payload.pinned : undefined,
        completed: typeof payload.completed === 'boolean' ? payload.completed : undefined,
        pinnedAt: typeof payload.pinnedAt === 'number' ? payload.pinnedAt : undefined,
        completedAt: typeof payload.completedAt === 'number' ? payload.completedAt : undefined,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : undefined,
        images: Array.isArray(payload.images) ? payload.images.map(String).filter(Boolean) : undefined,
      })
      return { item, synapsePrompts: await store.listSynapsePrompts() }
    }

    case 'synapse.reorder': {
      const list = await store.reorderSynapsePrompt(
        String(payload.id ?? ''),
        typeof payload.targetId === 'string' ? { targetId: payload.targetId } : payload.direction === 'up' ? 'up' : 'down',
      )
      return { synapsePrompts: list }
    }

    case 'synapse.setOrder': {
      const ids = payload.orderedIds ?? payload.ids
      const orderedIds = Array.isArray(ids) ? ids.map(String) : []
      const list = await store.setSynapsePromptOrder(orderedIds)
      return { synapsePrompts: list }
    }

    case 'synapse.sortTime': {
      const list = await store.sortSynapsePromptsByTime(payload.order === 'asc' ? 'asc' : 'desc')
      return { synapsePrompts: list }
    }

    case 'synapse.merge': {
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : []
      return store.mergeSynapsePrompts(ids)
    }

    case 'synapse.delete': {
      await store.deleteSynapsePrompt(String(payload.id ?? ''))
      return { synapsePrompts: await store.listSynapsePrompts() }
    }

    case 'synapse.batchDelete': {
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : undefined
      const synapsePrompts = await store.batchDeleteSynapsePrompts(ids)
      return { synapsePrompts }
    }

    case 'synapse.convertToQuickNote': {
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : []
      const kind: 'note' | 'todo' = payload.kind === 'todo' ? 'todo' : 'note'
      const removeSource = Boolean(payload.removeSource)
      const res = await store.convertSynapseToQuickNote(ids, kind, removeSource)
      if (kind === 'todo') {
        const intCfg = configMgr.getConfig().integrations
        if (intCfg.didaEnabled && intCfg.didaAutoSync && intCfg.didaAccessToken?.trim()) {
          for (const created of res.createdNotes) {
            try {
              const remote = await createRemoteDidaTask(intCfg, created)
              if (remote) {
                await store.upsertQuickNote({
                  ...created,
                  externalTaskId: remote.taskId,
                  externalProjectId: remote.projectId,
                  externalTaskUrl: remote.taskUrl,
                })
              }
            } catch {
              // Keep local todo saved even if offline
            }
          }
        }
      }
      return {
        createdNotes: res.createdNotes,
        synapsePrompts: res.synapsePrompts,
        quickNotes: await store.listQuickNotes(),
        overview: await buildPanelOverview(configMgr, bridgeCtrl),
      }
    }

    case 'quicknotes.sendToSynapse': {
      const clientNoteId = String(payload.clientNoteId ?? '').trim()
      const removeQuickNote = Boolean(payload.removeQuickNote)
      const res = await store.sendQuickNoteToSynapse(clientNoteId, removeQuickNote)
      return {
        ...res,
        overview: await buildPanelOverview(configMgr, bridgeCtrl),
      }
    }

    // ── Mind Space ──
    case 'mindmaps.list':
      return { mindMaps: await store.listMindMaps() }

    case 'mindmaps.save': {
      const doc = await store.saveMindMap({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title: String(payload.title ?? translate(locale, 'host.bridge.untitledMindMap')),
        description: typeof payload.description === 'string' ? payload.description : undefined,
        linkedArchiveId: typeof payload.linkedArchiveId === 'string' ? payload.linkedArchiveId : undefined,
        connectorMode: payload.connectorMode as MindConnectorMode | undefined,
        arrangeMode: payload.arrangeMode as MindArrangeMode | undefined,
        cardStyle: payload.cardStyle as MindCardStyle | undefined,
        groupFrames: Array.isArray(payload.groupFrames) ? (payload.groupFrames as MindGroupFrame[]) : undefined,
        floatingTopics: Array.isArray(payload.floatingTopics)
          ? (payload.floatingTopics as MindMapNode[])
          : undefined,
        relationships: Array.isArray(payload.relationships)
          ? (payload.relationships as MindMapDoc['relationships'])
          : undefined,
        root: payload.root as MindMapNode,
      }, locale)
      return { mindMap: doc, mermaid: store.exportMindMapAsMermaid(doc, locale) }
    }

    case 'mindmaps.autoGenerate': {
      if (!queryRuntime) throw new Error(translate(locale, 'host.bridge.queryEngineNotInitialized'))
      const archiveId = typeof payload.archiveId === 'string' ? payload.archiveId : undefined
      const title = String(payload.title ?? translate(locale, 'host.bridge.defaultMindMapTitle')).trim()
      const scopeMode =
        payload.scopeMode === 'chapters' || payload.scopeMode === 'highlights' ? payload.scopeMode : 'full'
      const chapterIndices = Array.isArray(payload.chapterIndices)
        ? payload.chapterIndices.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 0)
        : undefined
      let scopeLabel = typeof payload.scopeLabel === 'string' ? payload.scopeLabel : undefined
      let sourceText = typeof payload.sourceText === 'string' ? payload.sourceText : ''

      if (!sourceText.trim() && archiveId) {
        if (scopeMode === 'highlights') {
          const cards = await store.getAllHighlights({ archiveId, limit: 300 })
          if (cards.length === 0) {
            throw new Error(translate(locale, 'host.bridge.noHighlightsForMindMap'))
          }
          const cmtJoiner = translate(locale, 'host.bridge.mindMapSourceCommentJoiner')
          sourceText = cards
            .map((c, idx) => {
              const ch = c.meta?.chapterTitle
                ? translate(locale, 'host.bridge.mindMapSourceChapterWrap', { chapter: c.meta.chapterTitle })
                : ''
              const cmt = c.comments?.length
                ? translate(locale, 'host.bridge.mindMapSourceCommentLine', {
                    comments: c.comments.map((x) => x.content).join(cmtJoiner),
                  })
                : ''
              return `${idx + 1}. ${ch}${c.content}${cmt}`
            })
            .join('\n\n')
          scopeLabel = scopeLabel || translate(locale, 'host.bridge.mindMapScopeHighlights', { count: cards.length })
        } else if (scopeMode === 'chapters' && chapterIndices && chapterIndices.length > 0) {
          const resolved = await store.resolveArchiveFile(archiveId)
          if (resolved.itemType === 'epub') {
            const parts: string[] = []
            for (const chIdx of chapterIndices.slice(0, 12)) {
              const ch = await readEpubChapterHtml(archiveId, resolved.absPath, chIdx, '/readingspace/raw/epub', locale)
              if (ch.plainText.trim()) {
                parts.push(
                  `## ${ch.chapterTitle || translate(locale, 'host.epub.chapterFallback', { n: chIdx + 1 })}\n\n${ch.plainText.trim()}`,
                )
              }
            }
            sourceText = parts.join('\n\n')
            scopeLabel = scopeLabel || translate(locale, 'host.bridge.mindMapScopeChapters', { count: chapterIndices.length })
          } else {
            const doc = await store.readDocument(archiveId, { includeBinaryText: true, locale })
            sourceText = doc.content
          }
        } else {
          const doc = await store.readDocument(archiveId, {
            chapterIndex: typeof payload.chapterIndex === 'number' ? payload.chapterIndex : undefined,
            includeBinaryText: true,
            locale,
          })
          sourceText = doc.content
        }
      }

      const mindMap = await queryRuntime.generateAutoMindMap(configMgr, {
        archiveId,
        title,
        sourceText,
        scopeLabel,
        granularity:
          payload.granularity === 'concise' || payload.granularity === 'detailed'
            ? payload.granularity
            : undefined,
        autoGroupFrames: Boolean(payload.autoGroupFrames),
        targetMindMapId:
          typeof payload.targetMindMapId === 'string' && payload.targetMindMapId.trim()
            ? payload.targetMindMapId.trim()
            : undefined,
        targetParentNodeId:
          typeof payload.targetParentNodeId === 'string' && payload.targetParentNodeId.trim()
            ? payload.targetParentNodeId.trim()
            : undefined,
        modelOverride: (payload.modelOverride as DshModelRoute | null | undefined) ?? null,
      }, locale)
      return { mindMap, mermaid: store.exportMindMapAsMermaid(mindMap, locale) }
    }

    case 'mindmaps.attachHighlight': {
      return store.attachHighlightToMindMap(
        String(payload.highlightId ?? ''),
        typeof payload.mindMapId === 'string' ? payload.mindMapId : undefined,
        typeof payload.parentNodeId === 'string' ? payload.parentNodeId : undefined,
      )
    }

    case 'mindmaps.autoAttachHighlight': {
      return store.autoAttachHighlightToMindMap({
        highlightId: String(payload.highlightId ?? ''),
        mindMapId: typeof payload.mindMapId === 'string' ? payload.mindMapId : undefined,
        newMindMapTitle: typeof payload.newMindMapTitle === 'string' ? payload.newMindMapTitle : undefined,
        groupMode:
          payload.groupMode === 'toc-chapter' || payload.groupMode === 'root' || payload.groupMode === 'selected-node'
            ? payload.groupMode
            : undefined,
        writeAction: payload.writeAction === 'merge' || payload.writeAction === 'child' ? payload.writeAction : undefined,
        targetNodeId: typeof payload.targetNodeId === 'string' ? payload.targetNodeId : undefined,
        sectionPath: Array.isArray(payload.sectionPath)
          ? payload.sectionPath.map((s) => String(s ?? '')).filter(Boolean)
          : undefined,
      })
    }

    case 'mindmaps.mermaid': {
      const maps = await store.listMindMaps()
      const found = maps.find((m) => m.id === payload.id) ?? maps[0]
      return { mermaid: found ? store.exportMindMapAsMermaid(found) : '' }
    }

    case 'mindmaps.attachNodeItem': {
      const res = await store.attachItemToMindMapNode({
        mindMapId: typeof payload.mindMapId === 'string' ? payload.mindMapId : undefined,
        newMapTitle: typeof payload.newMapTitle === 'string' ? payload.newMapTitle : undefined,
        targetNodeId: typeof payload.targetNodeId === 'string' ? payload.targetNodeId : undefined,
        mountAs:
          payload.mountAs === 'note' || payload.mountAs === 'replace' ? payload.mountAs : 'child',
        text: typeof payload.text === 'string' ? payload.text : undefined,
        note: typeof payload.note === 'string' ? payload.note : undefined,
        imageUrl: typeof payload.imageUrl === 'string' ? payload.imageUrl : undefined,
        linkedHighlightId:
          typeof payload.linkedHighlightId === 'string' ? payload.linkedHighlightId : undefined,
        linkedArchiveId:
          typeof payload.linkedArchiveId === 'string' ? payload.linkedArchiveId : undefined,
        branches: Array.isArray(payload.branches)
          ? (payload.branches as MindMapNode[])
          : undefined,
        replacementRoot:
          payload.replacementRoot && typeof payload.replacementRoot === 'object'
            ? (payload.replacementRoot as MindMapNode)
            : undefined,
      })
      return res
    }

    case 'mindmaps.delete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianDeleteMindMapForbidden'))
      }
      const mindMapId = String(payload.mindMapId ?? payload.id ?? '').trim()
      if (!mindMapId) throw new Error(translate(locale, 'host.bridge.mindMapIdRequired'))
      const res = await store.deleteMindMap(mindMapId, { forbidExternalObsidianVault: true, locale })
      return {
        ...res,
        mindMaps: await store.listMindMaps(),
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'mindmaps.batchDelete': {
      if (!configMgr.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.bridge.obsidianBatchDeleteMindMapForbidden'))
      }
      const ids = Array.isArray(payload.ids)
        ? Array.from(new Set(payload.ids.map((x) => String(x ?? '').trim()).filter(Boolean)))
        : []
      let removedCount = 0
      for (const id of ids) {
        const res = await store.deleteMindMap(id, { forbidExternalObsidianVault: true, locale })
        if (res.deleted) removedCount += 1
      }
      return {
        removedCount,
        mindMaps: await store.listMindMaps(),
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── Visual Charts Library (Always stored in standalone DSH space) ──
    case 'visualCharts.list': {
      const chartStore = configMgr.getStandaloneStore()
      const [visualCharts, dismissedVisualWidgetIds] = await Promise.all([
        chartStore.listVisualCharts(),
        chartStore.getDismissedVisualWidgetIds(),
      ])
      return { visualCharts, dismissedVisualWidgetIds }
    }

    case 'visualCharts.save': {
      const chartStore = configMgr.getStandaloneStore()
      const title = String(payload.title ?? '').trim()
      const widgetCode = String(payload.widgetCode ?? '').trim()
      if (!title || !widgetCode) {
        throw new Error(translate(locale, 'host.bridge.chartTitleAndCodeRequired'))
      }
      const chart = await chartStore.saveVisualChart({
        id: typeof payload.id === 'string' ? payload.id : undefined,
        title,
        summary: typeof payload.summary === 'string' ? payload.summary : undefined,
        kind: typeof payload.kind === 'string' ? (payload.kind as VisualChartKind) : undefined,
        widgetCode,
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : undefined,
        starred: typeof payload.starred === 'boolean' ? payload.starred : undefined,
        sourceKind:
          payload.sourceKind === 'manual_import'
            ? 'manual_import'
            : payload.sourceKind === 'chat_reply'
              ? 'chat_reply'
              : undefined,
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
        turn: typeof payload.turn === 'number' ? payload.turn : undefined,
        linkedArchiveId: typeof payload.linkedArchiveId === 'string' ? payload.linkedArchiveId : undefined,
        createdAt: typeof payload.createdAt === 'number' ? payload.createdAt : undefined,
      }, locale)
      return {
        chart,
        visualCharts: await chartStore.listVisualCharts(),
        dismissedVisualWidgetIds: await chartStore.getDismissedVisualWidgetIds(),
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'visualCharts.setStarred': {
      const chartStore = configMgr.getStandaloneStore()
      const chartId = String(payload.chartId ?? payload.id ?? '').trim()
      if (!chartId) throw new Error(translate(locale, 'host.bridge.chartIdRequired'))
      const starred = payload.starred !== false
      const fallbackRaw =
        payload.widget && typeof payload.widget === 'object'
          ? (payload.widget as Record<string, unknown>)
          : undefined
      const fallbackDoc =
        fallbackRaw && typeof fallbackRaw.title === 'string' && typeof fallbackRaw.widgetCode === 'string'
          ? {
              title: fallbackRaw.title,
              summary: typeof fallbackRaw.summary === 'string' ? fallbackRaw.summary : undefined,
              kind: typeof fallbackRaw.kind === 'string' ? (fallbackRaw.kind as VisualChartKind) : undefined,
              widgetCode: fallbackRaw.widgetCode,
              tags: Array.isArray(fallbackRaw.tags)
                ? fallbackRaw.tags.map(String)
                : [translate(locale, 'host.bridge.tagVisualReply')],
              sessionId: typeof fallbackRaw.sessionId === 'string' ? fallbackRaw.sessionId : undefined,
              turn: typeof fallbackRaw.turn === 'number' ? fallbackRaw.turn : undefined,
              createdAt: typeof fallbackRaw.createdAt === 'number' ? fallbackRaw.createdAt : undefined,
            }
          : undefined
      const chart = await chartStore.setVisualChartStarred(chartId, starred, fallbackDoc, locale)
      return {
        chart,
        visualCharts: await chartStore.listVisualCharts(),
        dismissedVisualWidgetIds: await chartStore.getDismissedVisualWidgetIds(),
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'visualCharts.syncHistoryBatch': {
      const chartStore = configMgr.getStandaloneStore()
      let syncedCount = 0
      if (configMgr.getChatIntegration().visualAutoSaveHistory !== false) {
        const items = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : []
        for (const raw of items) {
          const id = typeof raw?.id === 'string' ? raw.id.trim() : ''
          const title = typeof raw?.title === 'string' ? raw.title.trim() : ''
          const widgetCode = typeof raw?.widgetCode === 'string' ? raw.widgetCode.trim() : ''
          if (!id || !title || !widgetCode) continue
          const saved = await chartStore.archiveVisualChart({
            id: id.startsWith('vchart-') ? id : `vchart-${id}`,
            title,
            summary: typeof raw.summary === 'string' ? raw.summary : undefined,
            kind: normalizeVisualChartKind(raw.kind),
            widgetCode,
            tags: [translate(locale, 'host.bridge.tagVisualReply')],
            sessionId: typeof raw.sessionId === 'string' && raw.sessionId ? raw.sessionId : undefined,
            turn: typeof raw.turn === 'number' && Number.isSafeInteger(raw.turn) ? raw.turn : undefined,
            createdAt: typeof raw.createdAt === 'number' && raw.createdAt > 0 ? raw.createdAt : undefined,
          })
          if (saved) syncedCount++
        }
      }
      return {
        syncedCount,
        visualCharts: await chartStore.listVisualCharts(),
        dismissedVisualWidgetIds: await chartStore.getDismissedVisualWidgetIds(),
      }
    }

    case 'visualCharts.delete': {
      const chartStore = configMgr.getStandaloneStore()
      const chartId = String(payload.chartId ?? payload.id ?? '').trim()
      if (!chartId) throw new Error(translate(locale, 'host.bridge.chartIdRequired'))
      const res = await chartStore.deleteVisualChart(chartId, locale)
      return {
        ...res,
        visualCharts: await chartStore.listVisualCharts(),
        dismissedVisualWidgetIds: res.dismissedIds,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'visualCharts.batchDelete': {
      const chartStore = configMgr.getStandaloneStore()
      const ids = Array.isArray(payload.ids)
        ? Array.from(new Set(payload.ids.map((x) => String(x ?? '').trim()).filter(Boolean)))
        : []
      let removedCount = 0
      let dismissedIds: string[] = []
      for (const id of ids) {
        const res = await chartStore.deleteVisualChart(id, locale)
        if (res.deleted) removedCount += 1
        dismissedIds = res.dismissedIds
      }
      if (!ids.length) {
        dismissedIds = await chartStore.getDismissedVisualWidgetIds()
      }
      return {
        removedCount,
        visualCharts: await chartStore.listVisualCharts(),
        dismissedVisualWidgetIds: dismissedIds,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'visualCharts.clearUnstarred': {
      const chartStore = configMgr.getStandaloneStore()
      const res = await chartStore.clearUnstarredVisualCharts(locale)
      return {
        removedCount: res.removedCount,
        visualCharts: res.visualCharts,
        dismissedVisualWidgetIds: res.dismissedIds,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── Lookup, Search & Backup ──
    case 'lookup.term':
      return store.lookupTerm(String(payload.term ?? ''), locale)

    case 'lookup.onlineDict': {
      const term = String(payload.term ?? '').trim()
      const source: OnlineDictionarySourceId = payload.source === 'bing' ? 'bing' : 'youdao'
      return {
        result: await lookupOnlineDictionary(term, source, locale),
      }
    }

    case 'search.global': {
      const res = await store.globalSearch(String(payload.query ?? ''))
      if (!configMgr.isStandaloneMode()) {
        const qLower = String(payload.query ?? '').trim().toLowerCase()
        const standaloneCharts = await configMgr.getStandaloneStore().listVisualCharts()
        res.visualCharts = standaloneCharts
          .filter(
            (c: VisualChartDoc) =>
              qLower === '' ||
              `${c.title}\n${c.summary ?? ''}\n${c.tags.join(' ')}`.toLowerCase().includes(qLower),
          )
          .slice(0, 20)
      }
      return res
    }

    case 'data.exportBackup':
      return store.exportFullBackupBundle()

    case 'notices.next': {
      if (!configMgr.isStandaloneMode()) return {}
      const path = store.getLibraryPath(locale)
      const [marks, { job, busy }, sync, restore] = await Promise.all([
        store.listLookupMarks(), wereadSync.getSyncJob(path, locale), wereadSync.getSyncStatus(path), store.readLastBackupRestore(),
      ])
      const now = new Date()
      const count = marks.filter((mark) => isLookupMarkDue(mark, now.getTime())).length
      const entries: Array<{ key: string; notice: ReadingSpaceStatusNotice }> = []
      if (restore) entries.push({
        key: 'restore:' + restore.id,
        notice: {
          kind: 'restore',
          message: translate(locale, 'host.bridge.noticeBackupRestored', {
            archives: restore.result.counts.archives,
            highlights: restore.result.counts.highlights,
          }),
        },
      })
      if (!busy && (job?.state === 'interrupted' || sync.pauseReason)) entries.push({
        key: 'weread:' + (job?.state === 'interrupted' ? job.id + ':' + job.updatedAt : (sync.retryAfterAt ?? sync.lastAttemptAt ?? 0) + ':' + sync.pauseReason),
        notice: {
          kind: 'weread',
          message:
            job?.state === 'interrupted'
              ? translate(locale, 'host.bridge.noticeWeReadInterrupted')
              : translate(locale, 'host.bridge.noticeWeReadPaused'),
        },
      })
      if (count) entries.push({
        key: 'flashcards:' + now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate(),
        notice: {
          kind: 'flashcards',
          message: translate(locale, 'host.bridge.noticeDueFlashcards', { count }),
        },
      })
      for (const entry of entries) {
        if (await store.claimNotice(entry.key)) return { notice: entry.notice }
      }
      return {}
    }

    case 'notices.dueReminder': {
      if (!configMgr.isStandaloneMode()) return {}
      const now = Date.now()
      for (const note of await store.listQuickNotes()) {
        const dueAt = note.dueAt
        if (note.kind !== 'todo' || note.completed || !dueAt || dueAt > now || (note.remindedAt ?? 0) >= dueAt) continue
        const next = new Date(dueAt)
        const step = note.recurrence === 'daily' ? 1 : note.recurrence === 'weekly' ? 7 : undefined
        if (step) {
          const days = Math.floor((now - dueAt) / 86_400_000)
          next.setDate(next.getDate() + Math.max(1, Math.floor(days / step)) * step)
          while (next.getTime() <= now) next.setDate(next.getDate() + step)
        }
        let updated = false
        if (await store.claimNotice('remind:' + note.clientNoteId + ':' + dueAt, async () => {
          const current = await store.readQuickNote(note.clientNoteId)
          if (!current || current.completed || current.dueAt !== dueAt) return
          await store.upsertQuickNote({ ...current, dueAt: next.getTime(), remindedAt: now })
          updated = true
        }) && updated) return { reminder: note }
      }
      return {}
    }

    case 'data.importBackup': {
      if (!configMgr.isStandaloneMode()) {
        throw bridgeError(translate(locale, 'host.bridge.obsidianImportBackupForbidden'), 'backup_restore_failed')
      }
      const mode: BackupRestoreMode = payload.mode === 'replace' ? 'replace' : 'merge'
      let result
      if (typeof payload.base64Zip === 'string' && payload.base64Zip.trim() !== '') {
        const cleanB64 = payload.base64Zip.replace(/^data:[^;]+;base64,/, '').trim()
        const zipBytes = new Uint8Array(Buffer.from(cleanB64, 'base64'))
        result = await store.importFullLibraryArchiveZip(zipBytes, { mode, locale })
      } else if (payload.bundle && typeof payload.bundle === 'object') {
        result = await store.importBackupBundle(payload.bundle as Record<string, unknown>, { mode, locale })
      } else {
        throw bridgeError(translate(locale, 'host.bridge.backupPayloadRequired'), 'backup_restore_failed')
      }
      return {
        result,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── Settings & Opt-in External Connectors ──
    case 'config.update': {
      const updated = await configMgr.update({
        chatAliases: Array.isArray(payload.chatAliases) ? payload.chatAliases as ReadingSpacePluginConfig['chatAliases'] : undefined,
        chatPrompts: Array.isArray(payload.chatPrompts) ? payload.chatPrompts as ReadingSpacePluginConfig['chatPrompts'] : undefined,
        chatIntegration: payload.chatIntegration as ReadingSpacePluginConfig['chatIntegration'],
        standaloneLibraryPath: typeof payload.standaloneLibraryPath === 'string' ? payload.standaloneLibraryPath : undefined,
        defaultPresentation:
          payload.defaultPresentation === 'workspace' || payload.defaultPresentation === 'companion'
            ? payload.defaultPresentation
            : undefined,
        language:
          payload.language === 'auto' ||
          payload.language === 'zh-CN' ||
          payload.language === 'en' ||
          payload.language === 'ja'
            ? payload.language
            : undefined,
        uiSkin:
          payload.uiSkin === 'classic' || payload.uiSkin === 'nebula' || payload.uiSkin === 'feather'
            ? (payload.uiSkin as RsSkinId)
            : undefined,
        theme:
          payload.theme === 'editorial-ink' ||
          payload.theme === 'linear-slate' ||
          payload.theme === 'warm-craft' ||
          payload.theme === 'violet-ink' ||
          payload.theme === 'emerald-mint' ||
          payload.theme === 'yunmoor-blue' ||
          payload.theme === 'amber-gilt'
            ? (payload.theme as RsThemeId)
            : undefined,
        colorMode:
          payload.colorMode === 'auto' || payload.colorMode === 'light' || payload.colorMode === 'dark'
            ? (payload.colorMode as RsColorMode)
            : undefined,
        heatmapPalette:
          payload.heatmapPalette === 'forest' ||
          payload.heatmapPalette === 'ocean' ||
          payload.heatmapPalette === 'amber' ||
          payload.heatmapPalette === 'twilight' ||
          payload.heatmapPalette === 'coral' ||
          payload.heatmapPalette === 'theme'
            ? (payload.heatmapPalette as HeatmapPaletteId)
            : undefined,
        iconStyle:
          payload.iconStyle === 'lucide' || payload.iconStyle === 'emoji'
            ? payload.iconStyle
            : undefined,
        buttonDisplayMode:
          payload.buttonDisplayMode === 'both' ||
          payload.buttonDisplayMode === 'icon' ||
          payload.buttonDisplayMode === 'text'
            ? payload.buttonDisplayMode
            : undefined,
        colorLabels:
          payload.colorLabels && typeof payload.colorLabels === 'object'
            ? (payload.colorLabels as Record<BuiltinHighlightColor, string>)
            : undefined,
        highlightPalette: Array.isArray(payload.highlightPalette)
          ? (payload.highlightPalette as HighlightPaletteItem[])
          : undefined,
        navTabOrder: Array.isArray(payload.navTabOrder)
          ? (payload.navTabOrder as SpaceId[])
          : undefined,
        hiddenNavTabs: Array.isArray(payload.hiddenNavTabs)
          ? (payload.hiddenNavTabs as SpaceId[])
          : undefined,
        selectionToolbarRows:
          payload.selectionToolbarRows === 'auto' || payload.selectionToolbarRows === 1 ||
          payload.selectionToolbarRows === 2 || payload.selectionToolbarRows === 3
            ? payload.selectionToolbarRows
            : undefined,
        toolbarHiddenItems:
          payload.toolbarHiddenItems && typeof payload.toolbarHiddenItems === 'object'
            ? (payload.toolbarHiddenItems as Partial<Record<ToolbarId, string[]>>)
            : undefined,
        defaultMindCardStyle:
          typeof payload.defaultMindCardStyle === 'string'
            ? (payload.defaultMindCardStyle as MindCardStyle)
            : undefined,
        archiveViewMode:
          payload.archiveViewMode === 'card' || payload.archiveViewMode === 'list'
            ? (payload.archiveViewMode as ArchiveViewMode)
            : undefined,
        archiveCardStyle:
          payload.archiveCardStyle === 'gallery' || payload.archiveCardStyle === 'classic'
            ? (payload.archiveCardStyle as ArchiveCardStyle)
            : undefined,
        archiveSortBy:
          typeof payload.archiveSortBy === 'string'
            ? (payload.archiveSortBy as ArchiveSortBy)
            : undefined,
        archiveSortOrder:
          payload.archiveSortOrder === 'asc' || payload.archiveSortOrder === 'desc'
            ? (payload.archiveSortOrder as SortDirection)
            : undefined,
        highlightViewMode: payload.highlightViewMode === 'card' || payload.highlightViewMode === 'list' ? payload.highlightViewMode : undefined,
        highlightCardLayout:
          payload.highlightCardLayout === 'grid' || payload.highlightCardLayout === 'masonry'
            ? (payload.highlightCardLayout as HighlightCardLayout)
            : undefined,
        highlightSortBy:
          typeof payload.highlightSortBy === 'string'
            ? (payload.highlightSortBy as HighlightSortBy)
            : undefined,
        highlightSortOrder:
          payload.highlightSortOrder === 'asc' || payload.highlightSortOrder === 'desc'
            ? (payload.highlightSortOrder as SortDirection)
            : undefined,
        showCardTimestamp:
          typeof payload.showCardTimestamp === 'boolean' ? payload.showCardTimestamp : undefined,
        showCardTags:
          typeof payload.showCardTags === 'boolean' ? payload.showCardTags : undefined,
        readingStatusStyles:
          payload.readingStatusStyles && typeof payload.readingStatusStyles === 'object'
            ? (payload.readingStatusStyles as Partial<ReadingStatusStylesConfig>)
            : undefined,
        homeWidgets: Array.isArray(payload.homeWidgets)
          ? (payload.homeWidgets as HomeWidgetLayoutItem[])
          : undefined,
        synapseConvertBehavior:
          payload.synapseConvertBehavior === 'ask' ||
          payload.synapseConvertBehavior === 'move' ||
          payload.synapseConvertBehavior === 'keep'
            ? (payload.synapseConvertBehavior as SynapseConvertBehavior)
            : undefined,
        miniDockChatCorner:
          payload.miniDockChatCorner === 'bottom-right' ||
          payload.miniDockChatCorner === 'top-right' ||
          payload.miniDockChatCorner === 'bottom-left' ||
          payload.miniDockChatCorner === 'top-left'
            ? (payload.miniDockChatCorner as MiniDockChatCorner)
            : undefined,
        persistentMiniDock:
          typeof payload.persistentMiniDock === 'boolean' ? payload.persistentMiniDock : undefined,
        readerAutoMindStyle:
          payload.readerAutoMindStyle === 'highlight' ||
          payload.readerAutoMindStyle === 'underline' ||
          payload.readerAutoMindStyle === 'wavy'
            ? (payload.readerAutoMindStyle as AnnotationStyle)
            : undefined,
        readerAutoMindColor:
          typeof payload.readerAutoMindColor === 'string' && payload.readerAutoMindColor.trim()
            ? (payload.readerAutoMindColor.trim() as HighlightColor)
            : undefined,
        readerAutoMindGroupMode:
          payload.readerAutoMindGroupMode === 'selected-node' ||
          payload.readerAutoMindGroupMode === 'toc-chapter' ||
          payload.readerAutoMindGroupMode === 'root'
            ? (payload.readerAutoMindGroupMode as ExcerptAutoMindGroupMode)
            : undefined,
        readerAutoMindWriteAction:
          payload.readerAutoMindWriteAction === 'child' || payload.readerAutoMindWriteAction === 'merge'
            ? (payload.readerAutoMindWriteAction as ExcerptAutoMindWriteAction)
            : undefined,
        pomodoroSoundEnabled:
          typeof payload.pomodoroSoundEnabled === 'boolean' ? payload.pomodoroSoundEnabled : undefined,
        ttsRate: typeof payload.ttsRate === 'number' ? payload.ttsRate : undefined,
        audioQueueAutoContinue:
          typeof payload.audioQueueAutoContinue === 'boolean' ? payload.audioQueueAutoContinue : undefined,
        tts: payload.tts as Partial<TtsEngineConfig> | undefined,
        quickTemplates: Array.isArray(payload.quickTemplates)
          ? (payload.quickTemplates as QuickQueryTemplate[])
          : undefined,
        quickQueryUnifiedModel:
          typeof payload.quickQueryUnifiedModel === 'boolean' ? payload.quickQueryUnifiedModel : undefined,
        quickExplainModelOverride:
          payload.quickExplainModelOverride !== undefined
            ? (payload.quickExplainModelOverride as DshModelRoute | null)
            : undefined,
        quickTranslateModelOverride:
          payload.quickTranslateModelOverride !== undefined
            ? (payload.quickTranslateModelOverride as DshModelRoute | null)
            : undefined,
        quickQueryModelOverride:
          payload.quickQueryModelOverride !== undefined
            ? (payload.quickQueryModelOverride as DshModelRoute | null)
            : undefined,
        mindMapModelOverride:
          payload.mindMapModelOverride !== undefined
            ? (payload.mindMapModelOverride as DshModelRoute | null)
            : undefined,
        aiPrompts:
          payload.aiPrompts && typeof payload.aiPrompts === 'object'
            ? (payload.aiPrompts as Partial<AiPromptsConfig>)
            : undefined,
        noteOrganizer:
          payload.noteOrganizer && typeof payload.noteOrganizer === 'object'
            ? (payload.noteOrganizer as Partial<NoteOrganizerSettings>)
            : undefined,
        integrations: payload.integrations as Partial<IntegrationsConfig> | undefined,
      })
      await bridgeCtrl.sync()
      return {
        config: updated,
        bridge: bridgeCtrl.getStatus(locale),
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'integrations.didaListProjects': {
      const cfg = configMgr.getConfig().integrations
      const server =
        payload.didaServer === 'ticktick' || cfg.didaServer === 'ticktick' ? 'ticktick' : 'dida365'
      const token = String(payload.didaAccessToken ?? cfg.didaAccessToken ?? '').trim()
      if (!token) {
        throw bridgeError(translate(locale, 'host.bridge.didaTokenRequired'), 'dida_network_failed')
      }
      const apiBase = server === 'ticktick' ? 'https://api.ticktick.com' : 'https://api.dida365.com'
      const res = await fetch(`${apiBase}/open/v1/project`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        const body = await res.text().catch(() => '')
        throw bridgeError(
          translate(locale, 'host.bridge.didaConnectFailedHttp', {
            status: res.status,
            detail: body ? `: ${body.slice(0, 120)}` : '',
          }),
          'dida_network_failed',
        )
      }
      const projects = (await res.json()) as Array<{ id: string; name: string; color?: string }>
      return { projects: Array.isArray(projects) ? projects : [] }
    }

    case 'integrations.didaSyncTodo': {
      const cfg = configMgr.getConfig().integrations
      if (!cfg.didaEnabled || !cfg.didaAccessToken?.trim()) {
        throw bridgeError(translate(locale, 'host.bridge.didaConfigRequired'), 'dida_network_failed')
      }
      const clientNoteId = String(payload.clientNoteId ?? '').trim()
      const qn = await store.readQuickNote(clientNoteId)
      if (!qn) throw new Error(translate(locale, 'host.bridge.targetTodoNotFound'))

      const remote = await createRemoteDidaTask(cfg, qn, locale)
      if (!remote) throw bridgeError(translate(locale, 'host.bridge.didaNoTaskId'), 'dida_network_failed')

      await store.upsertQuickNote({
        ...qn,
        externalTaskId: remote.taskId,
        externalProjectId: remote.projectId,
        externalTaskUrl: remote.taskUrl,
      }, { locale })
      return {
        ok: true,
        externalTaskId: remote.taskId,
        externalProjectId: remote.projectId,
        externalTaskUrl: remote.taskUrl,
        taskId: remote.taskId,
        taskUrl: remote.taskUrl,
        item: await store.readQuickNote(clientNoteId),
        quickNotes: await store.listQuickNotes(),
      }
    }

    case 'integrations.didaPullStatus': {
      const cfg = configMgr.getConfig().integrations
      const token = cfg.didaAccessToken?.trim()
      if (!cfg.didaEnabled || !token || cfg.didaSyncUpdates === false) {
        return { syncedCount: 0, quickNotes: await store.listQuickNotes() }
      }
      const server = cfg.didaServer === 'ticktick' ? 'ticktick' : 'dida365'
      const apiBase = server === 'ticktick' ? 'https://api.ticktick.com' : 'https://api.dida365.com'
      const notes = await store.listQuickNotes()
      const linkedPending = notes.filter((n) => n.kind === 'todo' && !n.completed && n.externalTaskId)
      let syncedCount = 0

      for (const n of linkedPending.slice(0, 15)) {
        const projectId = resolveDidaProjectIdForRecord(n, cfg.didaProjectId)
        if (!projectId || !n.externalTaskId) continue
        try {
          const res = await fetch(
            `${apiBase}/open/v1/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(n.externalTaskId)}`,
            { headers: { Authorization: `Bearer ${token}` } },
          )
          if (res.ok) {
            const remote = (await res.json()) as { status?: number; title?: string }
            if (remote && remote.status === 2) {
              await store.upsertQuickNote({ ...n, completed: true }, { locale })
              syncedCount++
            }
          }
        } catch {
          // Ignore transient network errors during status pull
        }
      }

      return {
        syncedCount,
        quickNotes: await store.listQuickNotes(),
        overview: syncedCount > 0 ? await buildPanelOverview(configMgr, bridgeCtrl, locale) : undefined,
      }
    }

    case 'integrations.scanObsidian': {
      // Strictly called ONLY when the user explicitly toggles Obsidian integration ON
      const vaults = await discoverObsidianVaultsOptIn()
      return { vaults }
    }

    case 'integrations.syncObsidian': {
      const vaultPath = String(payload.obsidianVaultPath || configMgr.getConfig().integrations.obsidianVaultPath || '').trim()
      if (!vaultPath) throw new Error(translate(locale, 'host.bridge.obsidianPathRequired'))
      const direction =
        payload.direction === 'import' || payload.direction === 'export' || payload.direction === 'both'
          ? payload.direction
          : 'import'
      const result = await store.syncWithExternalObsidianVault(vaultPath, direction)
      return {
        ...result,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'integrations.purgeObsidianImports': {
      const cfg = configMgr.getConfig()
      const standaloneStore = configMgr.getStandaloneStore()
      const obsPath = cfg.integrations.obsidianVaultPath.trim()
      if (obsPath !== '' && resolve(standaloneStore.getLibraryPath(locale)) === resolve(obsPath)) {
        throw new Error(translate(locale, 'host.bridge.obsidianSamePathGuard'))
      }
      const result = await standaloneStore.purgeImportedObsidianContent(locale)
      return {
        ...result,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    // ── Annotation Symbol Library & Dual-Form Essence Note Organizer ──
    case 'noteOrganizer.envStatus': {
      const envStatus = await detectNoteOrganizerEnvironment({
        forceRefresh: Boolean(payload.forceRefresh),
      })
      return { envStatus }
    }

    case 'noteOrganizer.bundle': {
      const bundle = await buildNoteOrganizeBundle(
        store,
        configMgr.getConfig(),
        {
          archiveId: typeof payload.archiveId === 'string' ? payload.archiveId : undefined,
          bookQuery: typeof payload.bookQuery === 'string' ? payload.bookQuery : undefined,
          highlightIds: Array.isArray(payload.highlightIds)
            ? payload.highlightIds.map((x) => String(x)).filter(Boolean)
            : undefined,
          modeId: typeof payload.modeId === 'string' ? payload.modeId : undefined,
          runLocalOcr: payload.runLocalOcr === false ? false : true,
        },
        reqSignal,
      )
      return { bundle }
    }

    case 'noteOrganizer.apply': {
      const result = await applyNoteOrganization(store, payload as unknown as NoteOrganizeApplyRequest)
      return {
        result,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'noteOrganizer.deleteEssenceDoc': {
      const archiveId = String(payload.archiveId ?? '').trim()
      if (!archiveId) throw new Error(translate(locale, 'host.bridge.archiveIdRequired'))
      const deleted = await store.deleteArchiveEssenceNote(archiveId, locale)
      return {
        deleted,
        overview: await buildPanelOverview(configMgr, bridgeCtrl, locale),
      }
    }

    case 'noteOrganizer.applyConfigPatch': {
      const patch = (payload.patch ?? payload) as NoteOrganizerConfigPatch
      const { nextSettings, diffItems } = applyNoteOrganizerConfigPatch(configMgr.getConfig().noteOrganizer, patch)
      const config = await configMgr.update({ noteOrganizer: nextSettings })
      return {
        config,
        noteOrganizer: config.noteOrganizer,
        diffItems,
      }
    }

    default:
      throw Object.assign(new Error(`Unknown ReadingSpace API method: "${method}"`), { statusCode: 404 })
  }
}

export async function executeVisualWidgetGeneration(
  configMgr: ReadingSpaceConfigManager,
  args: { title: string; widget_code: string; kind?: string; summary?: string },
  opts?: { sessionId?: string; turn?: number; locale?: LocaleId },
): Promise<{
  id: string
  title: string
  kind: VisualChartKind
  summary?: string
  widgetCode: string
  createdAt: number
  renderMode: 'svg' | 'html'
}> {
  const locale: LocaleId = opts?.locale ?? 'zh-CN'
  const cleanTitle =
    String(args.title ?? '').trim().slice(0, MAX_VISUAL_WIDGET_TITLE) ||
    translate(locale, 'host.bridge.visualWidgetDefaultTitle')
  const cleanCode = sanitizeVisualWidgetHtml(args.widget_code)
  if (!cleanCode) {
    throw new Error(translate(locale, 'host.bridge.visualWidgetInvalidCode'))
  }
  const cleanKind = normalizeVisualChartKind(args.kind)
  const cleanSummary =
    typeof args.summary === 'string' && args.summary.trim()
      ? args.summary.trim().slice(0, MAX_VISUAL_WIDGET_SUMMARY)
      : undefined
  const createdAt = Date.now()
  const widgetId = `vw-${randomUUID()}`
  // Module H1: Auto-archive generated visual widget into standalone history (`starred: false`) when enabled
  if (configMgr.getChatIntegration().visualAutoSaveHistory !== false) {
    try {
      await configMgr.getStandaloneStore().archiveVisualChart({
        id: `vchart-${widgetId}`,
        title: cleanTitle,
        summary: cleanSummary,
        kind: cleanKind,
        widgetCode: cleanCode,
        tags: [translate(locale, 'host.bridge.tagVisualReply')],
        sessionId: opts?.sessionId,
        turn: opts?.turn,
        createdAt,
      })
    } catch {
      // Non-fatal: inline chat reply still renders cleanly
    }
  }
  return {
    id: widgetId,
    title: cleanTitle,
    kind: cleanKind,
    ...(cleanSummary ? { summary: cleanSummary } : {}),
    widgetCode: cleanCode,
    createdAt,
    renderMode: /<svg\b/i.test(cleanCode) ? 'svg' : 'html',
  }
}
