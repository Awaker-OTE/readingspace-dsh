import type { IncomingMessage, ServerResponse } from 'node:http'
import { buildReadingSpaceIntentPrompt, CHAT_SHORTCUT_SOURCE, isChatOperationMenuRequest, matchChatAlias } from './core/chat-shortcuts.ts'
import type { ReadingSpacePluginConfig } from './core/types.ts'
import { buildVisualReplySystemPrompt } from './core/visual-widget.ts'
import { ReadingSpaceChatActions, type ChatAttachmentReader, type ChatSessionQuery } from './host/chat-actions.ts'
import {
  handleInternalPanelApi,
  handleReadingSpaceBridgeV1,
  readJsonBody,
  StandaloneBridgeController,
  wereadSync,
  writeJson,
} from './host/bridge-server.ts'
import { ReadingSpaceConfigManager } from './host/config-manager.ts'
import {
  DshNativeQueryRuntime,
  type DshDefaultModelServiceLike,
  type DshLlmServiceLike,
} from './host/dsh-query-service.ts'
import { EdgeVoiceCompanionHub } from './host/edge-companion-service.ts'
import {
  handleBundledAssetRoute,
  handleRawContentRoute,
  handleStreamQueryRoute,
} from './host/raw-routes.ts'
import { registerReadingSpaceSkill, type SkillsHostContext } from './host/skill-provider.ts'
import { registerReadingSpaceTools } from './host/tools.ts'
import { normalizeLocaleId, resolveRequestLocale, translate, type LocaleId } from './i18n/engine.ts'

export const name = 'dsh-readingspace'

interface ChatShortcutStep {
  turn: number
  signal: AbortSignal
  messages: readonly {
    source?: { kind?: string }
    content: readonly { type: string; text?: string }[]
  }[]
}

type ChatShortcutDecision = { kind: 'reject' } | { kind: 'enter'; messages: readonly unknown[] }

/**
 * Minimal structural Cordis context face so this plugin works cleanly across
 * `desktop`, `web`, `headless`, `sdk`, and `acp` profiles without hard-blocking
 * non-GUI profiles on `webServer`.
 */
export interface HostCordisContext {
  effect(fn: () => () => void | Promise<void>, label?: string): void
  inject(deps: readonly string[], callback: (subCtx: HostCordisContext) => void): void
  provide?(serviceName: string, value: unknown): void
  get?(name: string): unknown
  emit?(event: string, ...args: unknown[]): void
  on?(event: 'agent/pre-step', listener: (
    step: ChatShortcutStep,
    next: () => Promise<ChatShortcutDecision>,
  ) => Promise<ChatShortcutDecision>): void
  systemPrompt?: {
    section(spec: {
      name: string
      order: number
      interpolate?: boolean
      text: string | ((context?: unknown) => string)
    }): () => void
    getSectionOrder?(key: string): number
  }
  logger?: {
    info?(...args: unknown[]): void
    warn?(...args: unknown[]): void
    error?(...args: unknown[]): void
  }
  tools?: {
    register(tool: unknown, options?: { when: () => boolean | Promise<boolean> }): () => void
  }
  skills?: SkillsHostContext['skills']
  attachments?: ChatAttachmentReader
  sessionQuery?: ChatSessionQuery
  llm?: DshLlmServiceLike
  agentDefaultModel?: DshDefaultModelServiceLike
  webServer?: {
    register(route: {
      kind: 'exact' | 'prefix'
      path: string
      handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
    }): () => void
  }
  connection?: {
    requestRejection?: (req: IncomingMessage) => unknown
    admit?: (req: IncomingMessage) => unknown
  }
}

export function apply(ctx: HostCordisContext, inlineConfig?: Partial<ReadingSpacePluginConfig>): void {
  const configMgr = new ReadingSpaceConfigManager(inlineConfig)
  const bridgeCtrl = new StandaloneBridgeController(configMgr)
  const chatActions = new ReadingSpaceChatActions(configMgr)
  const queryRuntime = new DshNativeQueryRuntime()
  const edgeCompanion = new EdgeVoiceCompanionHub(() => {
    const cfg = configMgr.getConfig()
    return {
      buttonDisplayMode: cfg.buttonDisplayMode,
      iconStyle: cfg.iconStyle,
      language: cfg.language,
    }
  })

  // Initialize configuration, vault store, and optional standalone 27124 bridge
  const initPromise = configMgr
    .load()
    .then(() => bridgeCtrl.sync())
    .catch((err) => {
      ctx.logger?.warn?.('[dsh-readingspace] initialization warning:', err)
    })

  ctx.on?.('agent/pre-step', async (step, next) => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    const message = [...step.messages].reverse().find(({ source }) => source?.kind === 'user')
    if (!message) return decision
    const text = message.content.flatMap(({ type, text }) => type === 'text' && text?.trim() ? [text] : []).join('\n\n')
    if (!text) return decision
    await initPromise
    step.signal.throwIfAborted()
    const { aliasesEnabled, panelsEnabled, toolsEnabled } = configMgr.getChatIntegration()
    const request = aliasesEnabled ? matchChatAlias(text, configMgr.getConfig().chatAliases ?? []) : undefined
    const wantsMenu = request === '' || isChatOperationMenuRequest(text)
    if (!wantsMenu && request === undefined) return decision
    const showMenu = wantsMenu && panelsEnabled
    const preStepLocale: LocaleId = normalizeLocaleId(configMgr.getConfig().language) ?? 'zh-CN'
    let hint: string
    if (wantsMenu) {
      hint = showMenu
        ? translate(preStepLocale, 'host.index.preStepShowMenu')
        : translate(preStepLocale, 'host.index.preStepPanelsDisabled')
    } else if (!toolsEnabled) {
      hint = translate(preStepLocale, 'host.index.preStepToolsDisabled')
    } else {
      hint =
        translate(preStepLocale, 'host.index.preStepAliasUsed') +
        '\n' +
        buildReadingSpaceIntentPrompt(toolsEnabled, panelsEnabled)
    }
    const { createUserMessage } = await import('@deepseek-ai/dsh-llm')
    const context = createUserMessage({
      content: [{ type: 'text', text: hint }],
      source: {
        kind: CHAT_SHORTCUT_SOURCE,
        form: 'instructions',
        ...(showMenu ? { readingSpaceMenuTurn: step.turn } : {}),
      },
    })
    return { ...decision, messages: [...decision.messages, context] }
  })

  ctx.effect(() => {
    return () => {
      void bridgeCtrl.stop()
      void edgeCompanion.stop()
    }
  }, 'dsh-readingspace: standalone bridge & edge companion lifecycle')

  // Expose service on Cordis context for programmatic consumers
  ctx.provide?.('readingSpace', {
    getConfig: () => configMgr.getConfig(),
    getStore: () => configMgr.getStore(),
    getBridgeStatus: () => bridgeCtrl.getStatus(),
  })

  // 0. Connect native DSH `llm` + `agentDefaultModel` services (zero API-key config!)
  ctx.inject(['llm', 'agentDefaultModel'], (llmCtx) => {
    const llm = llmCtx.llm ?? (llmCtx.get?.('llm') as DshLlmServiceLike | undefined)
    const defModel =
      llmCtx.agentDefaultModel ?? (llmCtx.get?.('agentDefaultModel') as DshDefaultModelServiceLike | undefined)
    queryRuntime.attachLlm(llm, defModel)
    llmCtx.effect(() => {
      return () => {
        queryRuntime.detachLlm()
      }
    }, 'dsh-readingspace: native llm binding')
  })

  // 1. Register `rs_*` tools in every profile that carries `tools` (web, desktop, headless, sdk, acp)
  ctx.inject(['tools'], (toolsCtx) => {
    if (!toolsCtx.tools) return
    const dispose = registerReadingSpaceTools(
      { tools: toolsCtx.tools },
      configMgr,
      bridgeCtrl,
      chatActions,
      initPromise,
      () => ctx.emit?.('system-prompt/change'),
    )
    toolsCtx.effect(() => dispose, 'dsh-readingspace: tools')
  })

  ctx.inject(['sessionQuery'], (sessionCtx) => {
    chatActions.sessionQuery = sessionCtx.sessionQuery
    sessionCtx.effect(() => () => { chatActions.sessionQuery = undefined }, 'dsh-readingspace: chat session query')
  })

  ctx.inject(['attachments'], (attachmentCtx) => {
    chatActions.attachments = attachmentCtx.attachments
    attachmentCtx.effect(() => () => { chatActions.attachments = undefined }, 'dsh-readingspace: chat file attachments')
  })

  // 2. Register bundled `readingspace-companion` and dynamic `readingspace-note-organizer` skills
  ctx.inject(['skills'], (skillsCtx) => {
    if (!skillsCtx.skills) return
    const dispose = registerReadingSpaceSkill({ skills: skillsCtx.skills }, configMgr)
    skillsCtx.effect(() => dispose, 'dsh-readingspace: bundled & dynamic skills')
  })

  // 2b. Register dynamic Visual Reply system prompt section (`off` emits empty string => zero token cost)
  ctx.inject(['systemPrompt'], (spCtx) => {
    const sp = spCtx.systemPrompt ?? (spCtx.get?.('systemPrompt') as HostCordisContext['systemPrompt'])
    if (!sp || typeof sp.section !== 'function') return
    spCtx.effect(() => sp.section({
      name: 'dsh-readingspace:intent',
      order: 675,
      interpolate: false,
      text: () => {
        const { toolsEnabled, panelsEnabled } = configMgr.getChatIntegration()
        return buildReadingSpaceIntentPrompt(toolsEnabled, panelsEnabled)
      },
    }), 'dsh-readingspace: intent routing')
    spCtx.effect(
      () =>
        sp.section({
          name: 'dsh-readingspace:visual-reply',
          order: 680,
          interpolate: false,
          text: () => buildVisualReplySystemPrompt(configMgr.getChatIntegration().visualReplyMode),
        }),
      'dsh-readingspace: visual reply system prompt',
    )
  })

  // 3. Register Web & Desktop same-origin routes when `webServer` + `connection` are active
  ctx.inject(['webServer', 'connection'], (webCtx) => {
    const webServer = webCtx.webServer
    const connection = webCtx.connection
    if (!webServer || !connection) return

    const admitted = (verdict: unknown): boolean =>
      !(verdict !== null && typeof verdict === 'object' && 'rejection' in verdict)

    let admitThroughAuth: ((req: IncomingMessage) => boolean) | undefined
    webCtx.inject(['connection.authentication'], (authCtx) => {
      const conn = authCtx.connection
      if (typeof conn?.admit === 'function') {
        const fn = conn.admit
        admitThroughAuth = (req) => admitted(fn.call(conn, req))
      }
    })

    const isAuthorizedSameOrigin = (req: IncomingMessage): boolean => {
      if (typeof connection.requestRejection === 'function') {
        return connection.requestRejection.call(connection, req) === undefined
      }
      if (admitThroughAuth !== undefined) return admitThroughAuth(req)
      if (typeof connection.admit === 'function') {
        return admitted(connection.admit.call(connection, req))
      }
      return false
    }

    webCtx.effect(() => {
      let stop: (() => void) | undefined
      let disposed = false
      void initPromise.then(() => {
        if (!disposed) stop = wereadSync.startAutoSync(() => configMgr.isStandaloneMode()
          ? configMgr.getStandaloneStore() : null)
      })
      return () => {
        disposed = true
        stop?.()
        return wereadSync.shutdown()
      }
    }, 'dsh-readingspace: scheduled WeRead sync')

    bridgeCtrl.setDshRouteActive(true)
    webCtx.effect(() => {
      return () => {
        bridgeCtrl.setDshRouteActive(false)
      }
    }, 'dsh-readingspace: route status flag')

    // 3a. Same-origin UI & `@` Reference RPC endpoint (`/readingspace/api/<method>`)
    webCtx.effect(
      () =>
        webServer.register({
          kind: 'prefix',
          path: '/readingspace/api',
          handler: async (req, res) => {
            if (!isAuthorizedSameOrigin(req)) {
              writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'Forbidden' } })
              return
            }
            if (req.method !== 'POST') {
              writeJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'POST required' } })
              return
            }
            await initPromise
            const pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname
            const method = pathname.startsWith('/readingspace/api/')
              ? pathname.slice('/readingspace/api/'.length)
              : ''
            if (!method || method.includes('/')) {
              writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Unknown method' } })
              return
            }
            const reqLocale = resolveRequestLocale(req.headers, configMgr.getConfig().language)
            const reqAbort = new AbortController()
            res.on('close', () => {
              if (!res.writableEnded) reqAbort.abort()
            })
            try {
              const body = await readJsonBody(req)
              const value = method === 'chatActions.get' ? await chatActions.get(body.id, reqLocale)
                : method === 'chatActions.apply' ? await chatActions.apply(body.id, body, reqAbort.signal, undefined, reqLocale)
                : method === 'chatActions.prepare' ? await chatActions.prepareFromMenu(body, reqAbort.signal, reqLocale)
                : await handleInternalPanelApi(
                    configMgr,
                    bridgeCtrl,
                    method,
                    body,
                    queryRuntime,
                    edgeCompanion,
                    reqAbort.signal,
                    reqLocale,
                  )
              if (
                (method === 'config.update' && (body.chatIntegration !== undefined || body.noteOrganizer !== undefined)) ||
                method === 'noteOrganizer.applyConfigPatch'
              ) {
                ctx.emit?.('system-prompt/change')
              }
              writeJson(res, 200, { ok: true, value })
            } catch (error) {
              const err = error as {
                statusCode?: number
                errorCode?: string
                errorParams?: Record<string, string | number>
                message?: string
              }
              writeJson(res, err.statusCode ?? 500, {
                ok: false,
                error: {
                  code: 'API_ERROR',
                  ...(err.errorCode ? { errorCode: err.errorCode } : {}),
                  ...(err.errorParams ? { errorParams: err.errorParams } : {}),
                  message: err.message ?? String(error),
                },
              })
            }
          },
        }),
      'dsh-readingspace: /readingspace/api routes',
    )

    // 3b. SSE Streaming Query endpoint (`/readingspace/stream/query`) for Quick Query Floating Window
    webCtx.effect(
      () =>
        webServer.register({
          kind: 'prefix',
          path: '/readingspace/stream/query',
          handler: async (req, res) => {
            if (!isAuthorizedSameOrigin(req)) {
              writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'Forbidden' } })
              return
            }
            await initPromise
            const reqLocale = resolveRequestLocale(req.headers, configMgr.getConfig().language)
            await handleStreamQueryRoute(configMgr, queryRuntime, req, res, reqLocale)
          },
        }),
      'dsh-readingspace: /readingspace/stream/query route',
    )

    // 3c. Same-origin Binary Range & EPUB/TTS Asset Streaming (`/readingspace/raw/*`)
    webCtx.effect(
      () =>
        webServer.register({
          kind: 'prefix',
          path: '/readingspace/raw',
          handler: async (req, res) => {
            if (!isAuthorizedSameOrigin(req)) {
              writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'Forbidden' } })
              return
            }
            await initPromise
            const reqLocale = resolveRequestLocale(req.headers, configMgr.getConfig().language)
            await handleRawContentRoute(configMgr, req, res, chatActions, reqLocale)
          },
        }),
      'dsh-readingspace: /readingspace/raw routes',
    )

    // 3d. Bundled Static Runtime Assets (`/readingspace/assets/*`, e.g. pdf.min.mjs & pdf.worker.min.mjs)
    webCtx.effect(
      () =>
        webServer.register({
          kind: 'prefix',
          path: '/readingspace/assets',
          handler: async (req, res) => {
            if (!isAuthorizedSameOrigin(req)) {
              writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'Forbidden' } })
              return
            }
            await handleBundledAssetRoute(req, res)
          },
        }),
      'dsh-readingspace: /readingspace/assets routes',
    )

    // 3e. Embedded Bridge endpoint (`/readingspace/bridge/api/v1/*`) on DSH webServer port
    webCtx.effect(
      () =>
        webServer.register({
          kind: 'prefix',
          path: '/readingspace/bridge',
          handler: async (req, res) => {
            await initPromise
            const pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname
            const subPath = pathname.slice('/readingspace/bridge'.length) || '/'
            await handleReadingSpaceBridgeV1(configMgr, req, res, subPath)
          },
        }),
      'dsh-readingspace: /readingspace/bridge routes',
    )
  })
}
