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

function extractBalancedJsonObject(raw: string): string | null {
  const stripped = raw
    .replace(/^[\s\S]*?```(?:json)?\s*/i, (m) => (raw.includes('```') ? '' : m))
    .replace(/\s*```[\s\S]*$/i, '')
    .trim()

  const src = stripped.includes('{') ? stripped : raw
  const start = src.indexOf('{')
  if (start < 0) return null

  let depth = 0
  let inStr = false
  let escaped = false
  for (let i = start; i < src.length; i++) {
    const ch = src[i]
    if (inStr) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inStr = false
      }
      continue
    }
    if (ch === '"') {
      inStr = true
    } else if (ch === '{') {
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0) {
        return src.slice(start, i + 1)
      }
    }
  }
  const lastBrace = src.lastIndexOf('}')
  return lastBrace > start ? src.slice(start, lastBrace + 1) : null
}

function repairCommonLlmJsonSyntax(candidate: string): string {
  let out = ''
  let inStr = false
  let escaped = false
  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i]
    if (inStr) {
      if (escaped) {
        out += ch
        escaped = false
      } else if (ch === '\\') {
        out += ch
        escaped = true
      } else if (ch === '"') {
        out += ch
        inStr = false
      } else if (ch === '\n') {
        out += '\\n'
      } else if (ch === '\r') {
        // skip CR
      } else if (ch === '\t') {
        out += '\\t'
      } else {
        out += ch
      }
    } else {
      if (ch === '"') inStr = true
      out += ch
    }
  }

  out = out
    .replace(/,\s*([\]}])/g, '$1')
    .replace(/\}\s+(?=\{)/g, '}, ')
    .replace(/\]\s+(?=\[|\{)/g, '], ')
    .replace(/(true|false|null|\d+|")\s*\n\s*(?="[^"]+"\s*:)/g, '$1,\n')

  return out
}

export function parseMindMapJsonResilient<T = Record<string, unknown>>(
  rawText: string,
  stepLabel = '生成思维导图',
): T {
  const trimmed = String(rawText || '').trim()
  if (!trimmed) {
    throw new Error(`${stepLabel}失败：输入内容为空（已有导图未受影响）`)
  }

  try {
    return JSON.parse(trimmed) as T
  } catch {
    // Try balanced extraction + LLM syntax repair
  }

  const extracted = extractBalancedJsonObject(trimmed)
  if (!extracted) {
    throw new Error(`${stepLabel}失败：未找到有效的导图 JSON 对象结构，已有导图已安全保留，请重试`)
  }

  try {
    return JSON.parse(extracted) as T
  } catch {
    try {
      const repaired = repairCommonLlmJsonSyntax(extracted)
      return JSON.parse(repaired) as T
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err)
      throw new Error(
        `${stepLabel}时导图 JSON 解析未通过（${detail}）。已有思维导图未受影响，请点击重试或切换更稳健的模型。`,
      )
    }
  }
}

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
    const cfg = configMgr.getConfig()

    if (purpose === 'mindmap') {
      if (explicitOverride?.provider && explicitOverride?.model) {
        return { provider: explicitOverride.provider, model: explicitOverride.model }
      }
      if (cfg.mindMapModelOverride?.provider && cfg.mindMapModelOverride?.model) {
        return {
          provider: cfg.mindMapModelOverride.provider,
          model: cfg.mindMapModelOverride.model,
        }
      }
    } else {
      // Unified AI Lookup Model Switch (`cfg.quickQueryUnifiedModel === true`):
      // Forces all AI Quick Query & Margin Card Explain actions onto Master Default (`quickQueryModelOverride` -> DSH default),
      // while preserving saved per-template overrides in config so turning Unified OFF restores them!
      if (cfg.quickQueryUnifiedModel) {
        if (cfg.quickQueryModelOverride?.provider && cfg.quickQueryModelOverride?.model) {
          return {
            provider: cfg.quickQueryModelOverride.provider,
            model: cfg.quickQueryModelOverride.model,
          }
        }
      } else {
        if (explicitOverride?.provider && explicitOverride?.model) {
          return { provider: explicitOverride.provider, model: explicitOverride.model }
        }
        // Master-Detail ("总—分") 2-Tier Routing:
        // 1) Per-sub-feature independent override (`tpl.modelOverride`, including `card-explain`)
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
          summary: `正在检索 ReadingSpace 全库与「${selectedText.slice(0, 22)}」相关的历史摘录卡与思维导图…`,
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
          hitLines.push(`- [思维导图《${m.docTitle}》节点]: ${m.nodeText}`)
        }
        for (const q of searchRes.quickNotes.slice(0, 3)) {
          hitLines.push(`- [闪念速记《${q.title}》]: ${q.content.slice(0, 120)}`)
        }
        sendEvent('tool_step', {
          tool: 'rs_search_knowledge',
          status: 'done',
          summary: `已检索全库，命中 ${searchRes.highlights.length} 张卡片、${searchRes.mindMaps.length} 个导图节点`,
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
      granularity?: 'concise' | 'detailed'
      autoGroupFrames?: boolean
      targetMindMapId?: string
      targetParentNodeId?: string
      modelOverride?: DshModelRoute | null
    },
  ): Promise<MindMapDoc> {
    const cleanText = input.sourceText.trim().slice(0, 90_000)
    if (!cleanText) {
      throw new Error('当前所选范围暂无可提炼的正文或摘录文本')
    }

    const cfg = configMgr.getConfig()
    const scopeStr = input.scopeLabel ? `（${input.scopeLabel}）` : ''
    const customTemplate = cfg.aiPrompts?.mindMapAutoGenPrompt?.trim() || ''
    const granularityHint =
      input.granularity === 'detailed'
        ? '\n【颗粒度要求】：详尽论据模式——包含 6 至 9 个一级主题，每个一级主题包含 3 至 6 个二级节点及必要的三级细节论据。'
        : input.granularity === 'concise'
          ? '\n【颗粒度要求】：精要骨架模式——提炼最核心的 4 至 6 个主干章节/命题，每支 2 至 3 个关键要点。'
          : ''

    const baseUserPrompt =
      (customTemplate
        ? customTemplate
            .split('{bookTitle}')
            .join(input.title)
            .split('{scopeLabel}')
            .join(scopeStr)
            .split('{sourceText}')
            .join(cleanText) +
          (customTemplate.includes('{sourceText}') ? '' : `\n\n【原文内容】：\n${cleanText}`)
        : `请根据以下《${input.title}》${scopeStr}的内容，生成一个覆盖全面、层级清晰、紧扣原文逻辑结构的中文思维导图。\n\n【原文内容】：\n${cleanText}`) +
      granularityHint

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

      const parsed = parseMindMapJsonResilient<{
        title?: string
        nodes?: Array<{ text?: string; content?: string; note?: string; children?: unknown[] }>
      }>(fullText, '自动生成思维导图')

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

      const collectSubtreeIds = (node: MindMapNode): string[] => {
        const ids = [node.id]
        for (const c of node.children) ids.push(...collectSubtreeIds(c))
        return ids
      }

      const generatedFrames = input.autoGroupFrames
        ? children.map((branch, idx) => ({
            id: `gf-${randomUUID().slice(0, 7)}`,
            title: branch.text.slice(0, 20),
            nodeIds: collectSubtreeIds(branch),
            color: BRANCH_PALETTE[idx % BRANCH_PALETTE.length],
            padding: 14,
          }))
        : []

      // Optional: mount extracted branches under an existing MindMap node (#19)
      if (input.targetMindMapId) {
        const existingMaps = await configMgr.getStore().listMindMaps()
        const targetMap = existingMaps.find((m) => m.id === input.targetMindMapId)
        if (targetMap) {
          const branchWrapper: MindMapNode = {
            id: `n-${randomUUID().slice(0, 7)}`,
            text: parsed.title?.trim() || `${input.title}${input.scopeLabel ? ` · ${input.scopeLabel}` : ''}`,
            color: '#2563eb',
            linkedArchiveId: input.archiveId,
            children: children.map((c) => ({ ...c, dir: undefined })),
          }
          const mountParentId = input.targetParentNodeId || 'root'
          let mounted = false
          const insertWalk = (cur: MindMapNode): boolean => {
            if (cur.id === mountParentId) {
              cur.children.push(...(mountParentId === 'root' ? children : [branchWrapper]))
              mounted = true
              return true
            }
            return cur.children.some(insertWalk)
          }
          if (!insertWalk(targetMap.root)) {
            targetMap.root.children.push(...children)
            mounted = true
          }
          if (mounted) {
            return configMgr.getStore().saveMindMap({
              ...targetMap,
              groupFrames: [...(targetMap.groupFrames ?? []), ...generatedFrames],
            })
          }
        }
      }

      const mapTitle = `${input.title}${input.scopeLabel ? ` · ${input.scopeLabel}` : ''}`
      return configMgr.getStore().saveMindMap({
        title: parsed.title?.trim() || mapTitle,
        description: `由 DSH 智能提炼自《${input.title}》${scopeStr}`,
        linkedArchiveId: input.archiveId,
        connectorMode: 'rounded',
        arrangeMode: 'both',
        cardStyle: cfg.defaultMindCardStyle ?? 'classic',
        ...(generatedFrames.length > 0 ? { groupFrames: generatedFrames } : {}),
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
