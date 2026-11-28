import { randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import type {
  DshConfiguredModelOption,
  DshModelRoute,
  MindMapDoc,
  MindMapNode,
  QuickQueryEngineMode,
} from '../core/types.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'

export interface DshLlmStreamChunk {
  type: string
  index?: number
  text?: string
  blockType?: string
  block?: { type: string; text?: string }
}

export interface DshLlmPreparedCall {
  config: Record<string, unknown>
  stream(options: Record<string, unknown>): AsyncIterable<DshLlmStreamChunk>
}

export interface DshLlmServiceLike {
  listProviders?(): Array<{ id: string; displayName?: string; name?: string }>
  listModels?(provider: string): Promise<Array<{ id: string; name?: string; displayName?: string }>>
  prepareCall(
    route: { provider: string; model: string; maxTokens?: number },
    signal: AbortSignal,
    configure?: (controls: Record<string, unknown>, model: unknown) => Record<string, unknown>,
  ): Promise<DshLlmPreparedCall>
}

export interface DshDefaultModelServiceLike {
  currentSelection?(): { provider: string; model: string; reasoningEffort?: string } | undefined
  get?(): { provider: string; model: string; reasoningEffort?: string } | undefined
}

export class DshNativeQueryRuntime {
  private llmService: DshLlmServiceLike | null = null
  private defaultModelService: DshDefaultModelServiceLike | null = null

  attachLlm(llm: DshLlmServiceLike | undefined, defaultModel: DshDefaultModelServiceLike | undefined): void {
    this.llmService = llm ?? null
    this.defaultModelService = defaultModel ?? null
  }

  detachLlm(): void {
    this.llmService = null
    this.defaultModelService = null
  }

  isAvailable(): boolean {
    return this.llmService !== null && this.defaultModelService !== null
  }

  private readHostDefaultRoute(): DshModelRoute | null {
    if (!this.defaultModelService) return null
    try {
      const sel =
        (typeof this.defaultModelService.currentSelection === 'function'
          ? this.defaultModelService.currentSelection()
          : undefined) ??
        (typeof this.defaultModelService.get === 'function'
          ? this.defaultModelService.get()
          : undefined)
      if (sel?.provider && sel?.model) {
        return { provider: sel.provider, model: sel.model }
      }
    } catch {
      /* ignore */
    }
    return null
  }

  /**
   * Lists all AI models already configured by the user inside DeepSeek Harness (`ctx.llm.listProviders` + `listModels`).
   */
  async listConfiguredModels(): Promise<{
    defaultRoute: DshModelRoute | null
    models: DshConfiguredModelOption[]
  }> {
    const defaultRoute = this.readHostDefaultRoute()
    const options: DshConfiguredModelOption[] = []
    const seen = new Set<string>()

    if (this.llmService && typeof this.llmService.listProviders === 'function') {
      let providers: Array<{ id: string; displayName?: string; name?: string }> = []
      try {
        providers = this.llmService.listProviders() ?? []
      } catch {
        providers = []
      }

      await Promise.all(
        providers.map(async (prov) => {
          if (!prov?.id || typeof this.llmService?.listModels !== 'function') return
          try {
            const models = (await this.llmService.listModels(prov.id)) ?? []
            const providerName = prov.displayName || prov.name || prov.id
            for (const m of models) {
              if (!m?.id) continue
              const key = `${prov.id}::${m.id}`
              if (seen.has(key)) continue
              seen.add(key)
              options.push({
                provider: prov.id,
                providerName,
                model: m.id,
                modelName: m.name || m.displayName || m.id,
                isDefault:
                  Boolean(defaultRoute) &&
                  defaultRoute!.provider === prov.id &&
                  defaultRoute!.model === m.id,
              })
            }
          } catch {
            // Skip provider whose model listing is temporarily unavailable
          }
        }),
      )
    }

    if (defaultRoute) {
      const key = `${defaultRoute.provider}::${defaultRoute.model}`
      if (!seen.has(key)) {
        options.unshift({
          provider: defaultRoute.provider,
          providerName: defaultRoute.provider,
          model: defaultRoute.model,
          modelName: defaultRoute.model,
          isDefault: true,
        })
      }
    }

    return { defaultRoute, models: options }
  }

  resolveRoute(
    configMgr: ReadingSpaceConfigManager,
    explicitOverride?: DshModelRoute | null,
    purpose: 'query' | 'mindmap' = 'query',
    templateId?: string,
  ): DshModelRoute {
    if (explicitOverride?.provider && explicitOverride?.model) {
      return { provider: explicitOverride.provider, model: explicitOverride.model }
    }
    const cfg = configMgr.getConfig()

    if (purpose === 'mindmap') {
      if (cfg.mindMapModelOverride?.provider && cfg.mindMapModelOverride?.model) {
        return {
          provider: cfg.mindMapModelOverride.provider,
          model: cfg.mindMapModelOverride.model,
        }
      }
    } else {
      // Master-Detail ("总—分") 2-Tier Routing:
      // 1) Per-sub-feature independent override (`tpl.modelOverride`)
      if (templateId) {
        const tpl = cfg.quickTemplates.find((t) => t.id === templateId)
        if (tpl?.modelOverride?.provider && tpl?.modelOverride?.model) {
          return { provider: tpl.modelOverride.provider, model: tpl.modelOverride.model }
        }
      }
      // 2) Master default model for AI Lookup (`cfg.quickQueryModelOverride`)
      if (cfg.quickQueryModelOverride?.provider && cfg.quickQueryModelOverride?.model) {
        return {
          provider: cfg.quickQueryModelOverride.provider,
          model: cfg.quickQueryModelOverride.model,
        }
      }
    }

    const hostDefault = this.readHostDefaultRoute()
    if (!hostDefault) {
      throw new Error('未检测到当前已选的 DSH 模型，请先在 DeepSeek Harness 对话框下方或设置中选择一个模型')
    }
    return hostDefault
  }

  private async buildUserMessages(promptText: string): Promise<unknown[]> {
    try {
      const llmPkg = await import('@deepseek-ai/dsh-llm')
      if (typeof llmPkg.createUserMessage === 'function') {
        return [
          llmPkg.createUserMessage({
            content: [{ type: 'text', text: promptText }],
            source: { kind: 'dsh-readingspace-query' },
          }),
        ]
      }
    } catch {
      // Fallback plain message shape for test mocks
    }
    return [
      Object.freeze({
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: promptText }],
        source: { kind: 'dsh-readingspace-query' },
      }),
    ]
  }

  async runTextCompletion(
    configMgr: ReadingSpaceConfigManager,
    options: {
      systemPrompt: string
      userPrompt: string
      maxTokens?: number
      routeOverride?: DshModelRoute | null
      purpose?: 'query' | 'mindmap'
      templateId?: string
      signal: AbortSignal
      onTextDelta?: (delta: string) => void
      onReasoningDelta?: (delta: string) => void
    },
  ): Promise<{ fullText: string; route: DshModelRoute }> {
    if (!this.llmService) {
      throw new Error('当前宿主环境未挂载 DSH llm 服务')
    }
    const route = this.resolveRoute(
      configMgr,
      options.routeOverride,
      options.purpose ?? 'query',
      options.templateId,
    )
    const messages = await this.buildUserMessages(options.userPrompt)
    const call = await this.llmService.prepareCall(
      {
        provider: route.provider,
        model: route.model,
        maxTokens: options.maxTokens ?? 2048,
      },
      options.signal,
    )

    const streamOpts = Object.freeze({
      ...call.config,
      messages,
      system: options.systemPrompt,
      purpose: 'readingspace-inline-query',
      signal: options.signal,
    })

    let fullText = ''
    for await (const chunk of call.stream(streamOpts)) {
      options.signal.throwIfAborted()
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
        fullText += chunk.text
        options.onTextDelta?.(chunk.text)
      } else if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string') {
        options.onReasoningDelta?.(chunk.text)
      }
    }
    return { fullText, route }
  }

  /**
   * Handles SSE streaming for the Quick Query Floating Window (`fast-llm` & `dsh-agent` modes).
   */
  async handleQuickQuerySse(
    configMgr: ReadingSpaceConfigManager,
    payload: {
      mode?: QuickQueryEngineMode
      templateId?: string
      customPrompt?: string
      followUpQuestion?: string
      previousAnswer?: string
      selectedText?: string
      context?: string
      bookTitle?: string
      location?: string
      archiveId?: string
      modelOverride?: DshModelRoute | null
    },
    res: ServerResponse,
    reqSignal: AbortSignal,
  ): Promise<void> {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    })

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded || res.destroyed) return
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 65_000)
    const onReqAbort = () => controller.abort()
    reqSignal.addEventListener('abort', onReqAbort, { once: true })

    try {
      const cfg = configMgr.getConfig()
      const store = configMgr.getStore()
      const selectedText = String(payload.selectedText || '').trim()
      const context = String(payload.context || '').trim().slice(0, 1800)
      const bookTitle = String(payload.bookTitle || '当前文献').trim()
      const location = String(payload.location || '当前选段').trim()

      const matchedTemplate =
        cfg.quickTemplates.find((t) => t.id === payload.templateId) ?? cfg.quickTemplates[0]
      const engineMode: QuickQueryEngineMode =
        payload.mode ?? matchedTemplate?.engine ?? 'fast-llm'

      let agentKnowledgeAppendix = ''
      if (engineMode === 'dsh-agent') {
        sendEvent('tool_step', {
          tool: 'rs_search_knowledge',
          status: 'running',
          summary: `正在检索 ReadingSpace 全库与「${selectedText.slice(0, 22)}」相关的历史摘录卡与脑图…`,
        })
        const keywords = selectedText
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .trim()
          .split(/\s+/)
          .slice(0, 4)
          .join(' ')
          .slice(0, 36)
        const searchRes = await store.globalSearch(keywords || selectedText.slice(0, 18))
        const hitLines: string[] = []
        for (const h of searchRes.highlights.slice(0, 6)) {
          hitLines.push(
            `- [卡片《${h.sourceTitle || h.filePath}》]: “${h.content.slice(0, 160)}”${
              h.comments?.[0]?.content ? ` （批注：${h.comments[0].content.slice(0, 100)}）` : ''
            }`,
          )
        }
        for (const m of searchRes.mindMaps.slice(0, 4)) {
          hitLines.push(`- [脑图《${m.docTitle}》节点]: ${m.nodeText}`)
        }
        for (const q of searchRes.quickNotes.slice(0, 3)) {
          hitLines.push(`- [闪念速记《${q.title}》]: ${q.content.slice(0, 120)}`)
        }
        sendEvent('tool_step', {
          tool: 'rs_search_knowledge',
          status: 'done',
          summary: `已检索全库，命中 ${searchRes.highlights.length} 张卡片、${searchRes.mindMaps.length} 个脑图节点`,
        })

        if (payload.archiveId) {
          try {
            sendEvent('tool_step', {
              tool: 'rs_read_document',
              status: 'running',
              summary: `正在读取《${bookTitle}》结构与标注上下文…`,
            })
            const doc = await store.readDocument(payload.archiveId)
            if (doc.highlights.length > 0) {
              hitLines.push(
                `- [本书已有批注 (${doc.highlights.length} 条)]: ` +
                  doc.highlights
                    .slice(0, 4)
                    .map((h) => `“${h.content.slice(0, 80)}”`)
                    .join('；'),
              )
            }
            sendEvent('tool_step', {
              tool: 'rs_read_document',
              status: 'done',
              summary: `已关联本书 ${doc.highlights.length} 条批注上下文`,
            })
          } catch {
            // Ignore optional doc context error
          }
        }

        agentKnowledgeAppendix =
          hitLines.length > 0
            ? `\n\n【DSH Agent 工具检索到的个人知识库证据】\n${hitLines.join('\n')}`
            : '\n\n【DSH Agent 工具检索结果】当前知识库暂无直接同词历史卡片，可基于当前文献上下文与跨学科视角给出关联启发。'
      }

      const rawTemplate =
        payload.customPrompt?.trim() ||
        matchedTemplate?.prompt ||
        '请结合上下文精炼解析以下内容：\n{selectedText}\n\n上下文：{context}'

      let finalUserPrompt = rawTemplate
        .split('{selectedText}')
        .join(selectedText || '（未选中文本）')
        .split('{context}')
        .join(context || '无额外上下文')
        .split('{bookTitle}')
        .join(bookTitle)
        .split('{location}')
        .join(location)

      if (payload.followUpQuestion?.trim()) {
        finalUserPrompt = [
          `【原始选段】（摘自《${bookTitle}》· ${location}）：\n${selectedText}`,
          payload.previousAnswer ? `【上一轮解答】：\n${payload.previousAnswer.slice(0, 1800)}` : '',
          `【用户追问（请直接针对此追问简明深入作答）】：\n${payload.followUpQuestion.trim()}`,
        ]
          .filter(Boolean)
          .join('\n\n')
      }

      finalUserPrompt += agentKnowledgeAppendix

      const systemPrompt =
        engineMode === 'dsh-agent'
          ? '你是 DeepSeek Harness 内置的 ReadingSpace 深度伴读智能体。请充分利用已检索到的用户知识库卡片与当前文献语境，给出结构清晰、洞见深刻的 Markdown 回答。'
          : '你是 DeepSeek Harness 内置的 ReadingSpace 极速阅读查询助手。严格遵循用户提示词模板的结构与格式，直接输出高质量 Markdown 内容，不要寒暄。'

      const { route, fullText } = await this.runTextCompletion(configMgr, {
        systemPrompt,
        userPrompt: finalUserPrompt,
        maxTokens: engineMode === 'dsh-agent' ? 2600 : 1400,
        routeOverride: payload.modelOverride ?? null,
        purpose: 'query',
        templateId: matchedTemplate?.id || payload.templateId,
        signal: controller.signal,
        onTextDelta: (delta) => sendEvent('delta', { text: delta }),
      })

      sendEvent('done', {
        fullText,
        engineMode,
        model: `${route.provider}/${route.model}`,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      sendEvent('error', { message: msg })
    } finally {
      clearTimeout(timer)
      reqSignal.removeEventListener('abort', onReqAbort)
      if (!res.writableEnded) res.end()
    }
  }

  /**
   * One-click AI MindMap generator supporting user-customizable prompt template & model override!
   */
  async generateAutoMindMap(
    configMgr: ReadingSpaceConfigManager,
    input: {
      archiveId?: string
      title: string
      itemType?: string
      sourceText: string
      scopeLabel?: string
      modelOverride?: DshModelRoute | null
    },
  ): Promise<MindMapDoc> {
    const cleanText = input.sourceText.trim().slice(0, 90_000)
    if (!cleanText) {
      throw new Error('当前章节或页面暂无可提炼的正文文本')
    }

    const cfg = configMgr.getConfig()
    const scopeStr = input.scopeLabel ? `（${input.scopeLabel}）` : ''
    const customTemplate = cfg.aiPrompts?.mindMapAutoGenPrompt?.trim() || ''

    const baseUserPrompt = customTemplate
      ? customTemplate
          .split('{bookTitle}')
          .join(input.title)
          .split('{scopeLabel}')
          .join(scopeStr)
          .split('{sourceText}')
          .join(cleanText) +
        (customTemplate.includes('{sourceText}') ? '' : `\n\n【原文内容】：\n${cleanText}`)
      : `请根据以下《${input.title}》${scopeStr}的内容，生成一个覆盖全面、层级清晰、紧扣原文逻辑结构的中文思维导图。\n\n【原文内容】：\n${cleanText}`

    const jsonSchemaAppendix = `\n\n【严格输出协议（必须遵守）】
仅输出可严格 JSON.parse 解析的纯 JSON 字符串，绝不包含 Markdown 代码块围栏：
{
  "title": "核心导图标题",
  "nodes": [
    {
      "text": "一级分支标题",
      "note": "关键论点或证据简述",
      "children": [
        { "text": "二级概念/论据", "note": "补充说明", "children": [] }
      ]
    }
  ]
}`

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 55_000)
    try {
      const { fullText } = await this.runTextCompletion(configMgr, {
        systemPrompt: '你是专业的知识结构化与思维导图架构师，只输出严格合法的 JSON 对象。',
        userPrompt: baseUserPrompt + jsonSchemaAppendix,
        maxTokens: 3200,
        routeOverride: input.modelOverride ?? null,
        purpose: 'mindmap',
        signal: controller.signal,
      })

      const jsonMatch = fullText.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        throw new Error('模型未返回有效导图 JSON 结构，请重试')
      }
      const parsed = JSON.parse(jsonMatch[0]) as {
        title?: string
        nodes?: Array<{ text?: string; content?: string; note?: string; children?: unknown[] }>
      }

      const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes : []
      if (rawNodes.length === 0) {
        throw new Error('导图节点列表为空')
      }

      const BRANCH_PALETTE = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2']
      const convertNode = (
        raw: Record<string, unknown>,
        branchColor: string,
        topDir?: 'left' | 'right',
      ): MindMapNode => {
        const kids = Array.isArray(raw.children) ? (raw.children as Array<Record<string, unknown>>) : []
        return {
          id: `n-${randomUUID().slice(0, 7)}`,
          text: String(raw.text || '要点').trim().slice(0, 48),
          note: String(raw.note || raw.content || '').trim().slice(0, 160) || undefined,
          color: branchColor,
          dir: topDir,
          collapsed: false,
          linkedArchiveId: input.archiveId,
          children: kids.map((k) => convertNode(k, branchColor)),
        }
      }

      const children = rawNodes.map((n, idx) => {
        const color = BRANCH_PALETTE[idx % BRANCH_PALETTE.length]
        const dir: 'left' | 'right' = idx % 2 === 0 ? 'right' : 'left'
        return convertNode(n as Record<string, unknown>, color, dir)
      })

      const mapTitle = `${input.title}${input.scopeLabel ? ` · ${input.scopeLabel}` : ''}`
      return configMgr.getStore().saveMindMap({
        title: parsed.title?.trim() || mapTitle,
        description: `由 DSH 智能提炼自《${input.title}》`,
        linkedArchiveId: input.archiveId,
        connectorMode: 'rounded',
        arrangeMode: 'both',
        root: {
          id: 'root',
          text: parsed.title?.trim() || input.title,
          linkedArchiveId: input.archiveId,
          children,
        },
      })
    } finally {
      clearTimeout(timer)
    }
  }
}
