import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { CHAT_ACTIONS, type ChatActionRequest } from '../core/chat-actions.ts'
import { isReadingSpaceToolEnabled } from '../core/chat-shortcuts.ts'
import type { AnnotationStyle, HighlightColor, MindMapNode } from '../core/types.ts'
import { findGuideSections, readGuideSections } from '../core/user-guide.ts'
import { VISUAL_CHART_KINDS } from '../core/visual-widget.ts'
import { executeVisualWidgetGeneration, type StandaloneBridgeController } from './bridge-server.ts'
import type { ReadingSpaceChatActions } from './chat-actions.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'
import { parseMindMapJsonResilient } from './dsh-query-service.ts'

const GUIDE_URL = new URL('../assets/user-guide/guide.zh-CN.md', import.meta.url)

interface ContentTextBlock {
  type: 'text'
  text: string
}

interface GuideAnswer {
  version: string
  guide: string
  topics: string[]
  sections: Array<{ title: string; markdown: string }>
}

interface ToolsHostContext {
  tools: {
    register(tool: unknown, options?: { when: () => boolean | Promise<boolean> }): () => void
  }
}

export function registerReadingSpaceTools(
  ctx: ToolsHostContext,
  configMgr: ReadingSpaceConfigManager,
  bridgeCtrl: StandaloneBridgeController,
  chatActions: ReadingSpaceChatActions,
  ready: Promise<unknown>,
): () => void {
  const disposers: Array<() => void> = []
  const register = (tool: ReturnType<typeof defineTool>) => {
    const when = async () => {
      await ready
      return isReadingSpaceToolEnabled(tool.name, configMgr.getChatIntegration())
    }
    return ctx.tools.register({
      ...tool,
      async execute(args: unknown, exec: ToolRunContext) {
        if (!await when()) {
          throw new Error(
            tool.name === 'rs_show_widget'
              ? '可视化回复已在「DSH 对话集成」中关闭'
              : '此 ReadingSpace 对话工具已在「DSH 对话集成」中关闭',
          )
        }
        return tool.execute(args, exec)
      },
    }, { when })
  }

  disposers.push(register(defineTool({
    name: 'rs_prepare_action',
    description: 'Use only when the user asks to act in ReadingSpace. Opens an answer panel for PDF import, selecting saved excerpts for staging or a mind map, or scheduling a reading reminder. Use the real attachments and confirmed book context. Users choose missing files or details and submit in the panel. For a how-to question, call rs_help.',
    parameters: {
      kind: { type: 'string', enum: [...CHAT_ACTIONS], required: true, description: 'import_pdf, collect_excerpts, or reading_reminder.' },
      query: { type: 'string', description: 'Keyword for excerpts or a ReadingSpace book title. Omit for recent records.' },
      archiveId: { type: 'string', description: 'Exact ReadingSpace document ID when the user identifies a specific document. For an ambiguous reminder, use the book title keyword or omit both and let the user choose.' },
      latestBatch: { type: 'boolean', description: 'For collect_excerpts, use when the user asks for the last saved batch. Can be combined with a book or keyword.' },
      title: { type: 'string', description: 'Optional PDF title or short reminder text.' },
      due: { type: 'string', description: 'Reading reminder time as ISO 8601 with an explicit time zone. Omit if the user wants to choose in the panel.' },
      delayMinutes: { type: 'number', description: 'Reading reminder delay in minutes when explicitly relative, for example 10 for “10 分钟后”.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { id: { type: 'string', required: true }, message: { type: 'string', required: true } },
      },
      presentationMeta: (_args: ChatActionRequest, result: { id: string; message: string }) => ({ readingSpaceActionId: result.id }),
      render: (_args: ChatActionRequest, result: { id: string; message: string }): ContentTextBlock[] =>
        [{ type: 'text', text: result.message }],
    },
    execute: async (args: ChatActionRequest, exec: ToolRunContext) => {
      const sessionId = exec.agent?.session.id
      if (!sessionId) throw new Error('请在 DSH 会话中发起 ReadingSpace 操作')
      const action = await chatActions.prepare(args, sessionId, exec.rootCallId ?? exec.callId, exec.signal)
      let instruction: string
      if (action.kind === 'import_pdf') {
        instruction = action.files.length > 0
          ? `面板有 ${action.files.length} 份 PDF 附件可选，请用户核对书名和标签后点击导入。`
          : '请用户在面板点「选择 PDF 文件」，核对书名和标签后点击导入。'
      } else if (action.kind === 'collect_excerpts') {
        instruction = `面板可勾选 ${action.excerpts.length} 条摘录，含原句与出处。引导用户在面板选取，不用在正文逐条复述。`
      } else {
        const preselected = action.preferredArchiveId || action.archives.length === 1
        instruction = `面板提供 ${action.archives.length} 篇可关联文献。请用户${preselected ? '核对已选文献' : '选择文献'}和提醒时间后保存。`
      }
      return { id: action.id, message: `本条回答末尾会显示 ReadingSpace 操作面板。${instruction}` }
    },
  })))

  disposers.push(
    register(
      defineTool({
        name: 'rs_help',
        description: 'Read the installed ReadingSpace guide for usage, feature location, or troubleshooting questions. Returns exact steps, prerequisites and original screenshot links. Use for how-to questions without preparing an action. General chat and unrelated programming questions need no ReadingSpace tool.',
        parameters: {
          query: { type: 'string', description: 'Question, feature name, or a few keywords in the user’s language. Omit to list topics.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              version: { type: 'string', required: true },
              guide: { type: 'string', required: true },
              topics: { type: 'array', items: { type: 'string' }, required: true },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    title: { type: 'string', required: true },
                    markdown: { type: 'string', required: true },
                  },
                },
                required: true,
              },
            },
          },
          render: (_args: unknown, result: GuideAnswer): ContentTextBlock[] => [{
            type: 'text',
            text: [
              `ReadingSpace v${result.version} · [操作手册](<${result.guide}>)`,
              ...result.sections.map(({ title, markdown }) => `### ${title}\n\n${markdown}`),
              ...(result.topics.length ? [`手册目录：${result.topics.join('、')}`] : []),
            ].join('\n\n'),
          }],
        },
        execute: async ({ query = '' }: { query?: string }, exec: ToolRunContext) => {
          const [guide, manifest] = await Promise.all([
            readFile(GUIDE_URL, { encoding: 'utf8', signal: exec.signal }),
            readFile(new URL('../package.json', import.meta.url), { encoding: 'utf8', signal: exec.signal }),
          ])
          const entries = readGuideSections(guide)
          const matches = findGuideSections(entries, query)
          const guideDirectory = fileURLToPath(new URL('.', GUIDE_URL)).replaceAll('\\', '/')
          return {
            version: (JSON.parse(manifest) as { version: string }).version,
            guide: `${guideDirectory}guide.zh-CN.md`,
            topics: matches.length ? [] : entries.map(({ title }) => title),
            sections: matches.map(({ title, markdown }) => ({
              title,
              markdown: markdown.replace(
                /\[!\[([^\]]+)\]\((images\/[a-z\d-]+\.png)\)\]\(\2\)/g,
                (_preview, caption: string, imagePath: string) => `[${caption}（原图）](<${guideDirectory}${imagePath}>)`,
              ),
            })),
          }
        },
      }),
    ),
  )

  // 1. rs_overview
  disposers.push(
    register(
      defineTool({
        name: 'rs_overview',
        description:
          'Get an overview of the personal ReadingSpace library: books/articles count, reading progress, highlight cards (highlight/underline/wavy), flash notes/tasks, and mindmaps.',
        parameters: {},
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              libraryName: { type: 'string', required: true },
              totalArchives: { type: 'number', required: true },
              totalHighlights: { type: 'number', required: true },
              totalQuickNotes: { type: 'number', required: true },
              totalMindMaps: { type: 'number', required: true },
            },
          },
          presentationMeta: (_args: Record<string, never>, value: Record<string, unknown>) => ({
            libraryName: value.libraryName,
            totalArchives: value.totalArchives,
            totalHighlights: value.totalHighlights,
            totalQuickNotes: value.totalQuickNotes,
            totalMindMaps: value.totalMindMaps,
            streakDays: value.streakDays,
          }),
          render: (_args: Record<string, never>, v: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: [
                `ReadingSpace: ${String(v.libraryName)}`,
                `- 藏书与文章: ${String(v.totalArchives)} (在读: ${String(v.readingArchives)}, 已读完: ${String(v.finishedArchives)})`,
                `- 高亮摘录卡: ${String(v.totalHighlights)} | 闪念待办: ${String(v.totalQuickNotes)} (待完成: ${String(v.pendingTodos)})`,
                '到期闪卡 ' + String(v.dueLookupMarks ?? 0) + ' 张',
                `- 思维导图: ${String(v.totalMindMaps)} | 活跃阅读天数: ${String(v.streakDays)}`,
              ].join('\n'),
            },
          ],
        },
        execute: async (_args: Record<string, never>, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const ov = await configMgr.getStore().getOverview(bridgeCtrl.getStatus(), configMgr.isStandaloneMode())
          return ov as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 2. rs_list_library
  disposers.push(
    register(
      defineTool({
        name: 'rs_list_library',
        description: 'List books, articles, and Markdown documents in the ReadingSpace archive shelf with reading progress.',
        parameters: {
          status: { type: 'string', description: 'Optional filter: all | unread | reading | finished.' },
          query: { type: 'string', description: 'Optional keyword filter.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              total: { type: 'number', required: true },
              items: {
                type: 'array',
                required: true,
                items: { type: 'object', additionalProperties: true, properties: { id: { type: 'string', required: true }, title: { type: 'string', required: true } } },
              },
            },
          },
          presentationMeta: (_args: unknown, v: { total: number; items: Array<Record<string, unknown>> }) => ({
            readingSpaceReply: true,
            total: v.total,
            items: v.items.slice(0, 6),
          }),
          render: (_args: unknown, v: { total: number; items: Array<Record<string, unknown>> }): ContentTextBlock[] => [
            {
              type: 'text',
              text:
                v.items.length === 0
                  ? 'ReadingSpace 书架暂无匹配条目。'
                  : v.items
                      .map(
                        (a, i) =>
                          `[${i + 1}] id=${String(a.id)} | 《${String(a.title)}》 (${String(a.readingStatus)}, ${String(a.progress)}%) — path="${String(a.notePath)}"`,
                      )
                      .join('\n'),
            },
          ],
        },
        execute: async (args: { status?: string; query?: string }, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const items = await configMgr.getStore().listArchives({
            status: (args.status as 'all' | 'unread' | 'reading' | 'finished' | undefined) ?? 'all',
            query: args.query,
          })
          return { total: items.length, items: items as unknown as Array<Record<string, unknown>> }
        },
      }),
    ),
  )

  // 3. rs_import_url
  disposers.push(
    register(
      defineTool({
        name: 'rs_import_url',
        description: 'Fetch an HTTP(S) web article URL, extract clean readable Markdown content, and add it to the ReadingSpace library shelf.',
        parameters: {
          url: { type: 'string', required: true, description: 'HTTP(S) URL to import into ReadingSpace.' },
          title: { type: 'string', description: 'Optional custom title.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              notePath: { type: 'string', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            id: v.id,
            title: v.title,
            notePath: v.notePath,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => [
            { type: 'text', text: `已抓取网页正文入库：《${String(v.title)}》 (${String(v.notePath)})` },
          ],
        },
        execute: async (args: { url: string; title?: string }, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const arc = await configMgr.getStore().importUrlToArchive(args.url, args.title)
          return arc as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 4. rs_read_document
  disposers.push(
    register(
      defineTool({
        name: 'rs_read_document',
        description:
          'Read the text, structure (TOC/chapters), and all highlight/annotation cards of a Markdown, EPUB, or PDF item in ReadingSpace by archive id or notePath.',
        parameters: {
          target: { type: 'string', required: true, description: 'Archive id (e.g. "arc-smart-reading") or relative path.' },
          chapterIndex: { type: 'number', description: 'Optional 0-based chapter index when reading a specific EPUB chapter.' },
          pageStart: { type: 'number', description: 'Optional 1-based start page when reading/paging through a PDF document.' },
          pageEnd: { type: 'number', description: 'Optional 1-based end page when reading/paging through a PDF document.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              title: { type: 'string', required: true },
              notePath: { type: 'string', required: true },
              content: { type: 'string', required: true },
              highlightCount: { type: 'number', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            title: v.title,
            notePath: v.notePath,
            highlightCount: v.highlightCount,
            readingSpaceReply: true,
            ...(v.readingSpaceSource ? { readingSpaceSource: v.readingSpaceSource } : {}),
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: `# ${String(v.title)} (${String(v.notePath)})\n已关联标注卡片: ${String(v.highlightCount)} 张\n\n${String(v.content)}`,
            },
          ],
        },
        execute: async (
          args: { target: string; chapterIndex?: number; pageStart?: number; pageEnd?: number },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const doc = await configMgr.getStore().readDocument(args.target, {
            chapterIndex: args.chapterIndex,
            pageStart: args.pageStart,
            pageEnd: args.pageEnd,
            includeBinaryText: true,
          })
          const tocLine = doc.epubSummary
            ? `EPUB 共 ${doc.epubSummary.chapterCount} 章：${doc.epubSummary.chapters.map((c) => `[${c.index}] ${c.title}`).join(' | ')}\n\n`
            : doc.pdfSummary && doc.pdfSummary.numPages > 0
              ? `PDF 共 ${doc.pdfSummary.numPages} 页（当前读取第 ${doc.pdfSummary.pageStart}-${doc.pdfSummary.pageEnd} 页；可传 pageStart / pageEnd 翻页继续精读）\n\n`
              : ''
          return {
            title: doc.title,
            notePath: doc.notePath,
            itemType: doc.itemType,
            content: `${tocLine}${doc.content || '（扫描版或无文本层 PDF 文献，已加载关联高亮与批注上下文）'}`,
            highlightCount: doc.highlights.length,
            highlights: doc.highlights,
            ...(doc.archive && doc.pdfSummary && doc.pdfSummary.numPages > 0 ? {
              readingSpaceSource: { archiveId: doc.archive.id, title: doc.title, page: doc.pdfSummary.pageStart },
            } : {}),
          }
        },
      }),
    ),
  )

  // 5. rs_search_knowledge
  disposers.push(
    register(
      defineTool({
        name: 'rs_search_knowledge',
        description:
          'Unified search across all ReadingSpace dimensions: library books/articles, three-state highlight cards (highlight/underline/wavy), flash notes/tasks, and mindmap nodes.',
        parameters: {
          query: { type: 'string', required: true, description: 'Keyword or phrase to search across ReadingSpace.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              query: { type: 'string', required: true },
              totalHits: { type: 'number', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceReply: true,
            query: v.query,
            totalHits: v.totalHits,
            previewHighlights: Array.isArray(v.highlights) ? (v.highlights as unknown[]).slice(0, 5) : [],
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => {
            const hls = (v.highlights ?? []) as Array<Record<string, unknown>>
            const arcs = (v.archives ?? []) as Array<Record<string, unknown>>
            const qns = (v.quickNotes ?? []) as Array<Record<string, unknown>>
            const mms = (v.mindMaps ?? []) as Array<Record<string, unknown>>
            const sections: string[] = [`ReadingSpace 全域检索 "${String(v.query)}" 共命中 ${String(v.totalHits)} 项：`]
            if (arcs.length > 0) {
              sections.push(`\n[藏书/文章]\n` + arcs.map((a) => `- (${String(a.id)}) 《${String(a.title)}》: ${String(a.summary ?? '')}`).join('\n'))
            }
            if (hls.length > 0) {
              sections.push(
                `\n[高亮摘录卡片]\n` +
                  hls
                    .map(
                      (h) =>
                        `- (${String(h.id)}) [${String(h.style ?? 'highlight')}/${String(h.color ?? 'yellow')}] ${String(h.cardTitle || h.sourceTitle || h.filePath)}: “${String(h.content)}”`,
                    )
                    .join('\n'),
              )
            }
            if (qns.length > 0) {
              sections.push(`\n[闪念待办]\n` + qns.map((q) => `- [${String(q.kind)}] ${String(q.title)}: ${String(q.content)}`).join('\n'))
            }
            if (mms.length > 0) {
              sections.push(`\n[思维导图节点]\n` + mms.map((m) => `- 《${String(m.docTitle)}》 → ${String(m.nodeText)}`).join('\n'))
            }
            return [{ type: 'text', text: sections.join('\n') }]
          },
        },
        execute: async (args: { query: string }, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const res = await configMgr.getStore().globalSearch(args.query)
          const totalHits =
            res.archives.length + res.highlights.length + res.quickNotes.length + res.mindMaps.length
          return { ...res, totalHits } as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 6. rs_save_card_or_note
  disposers.push(
    register(
      defineTool({
        name: 'rs_save_card_or_note',
        description:
          'Persist an AI reading insight back into ReadingSpace: attach an AI comment to a highlight card ("comment"), create a new three-state highlight card ("highlight"), create a flash note or reading todo ("quicknote"), or archive a full synthesis essay onto the shelf ("document").',
        parameters: {
          mode: {
            type: 'string',
            required: true,
            description: '"comment" | "highlight" | "quicknote" | "document".',
          },
          content: { type: 'string', required: true, description: 'Content text or Markdown body.' },
          title: { type: 'string', description: 'Title for card, quicknote, or document.' },
          targetHighlightId: { type: 'string', description: 'Highlight id when mode="comment".' },
          filePath: { type: 'string', description: 'Optional target document path when mode="highlight".' },
          style: { type: 'string', description: 'Optional annotation style: highlight | underline | wavy.' },
          color: { type: 'string', description: 'Optional color: yellow | green | blue | purple | red.' },
          isTodo: { type: 'boolean', description: 'When mode="quicknote", set true to save as an actionable reading todo.' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              savedMode: { type: 'string', required: true },
              targetId: { type: 'string', required: true },
              summary: { type: 'string', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            savedMode: v.savedMode,
            targetId: v.targetId,
            summary: v.summary,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => [
            { type: 'text', text: String(v.summary) },
          ],
        },
        execute: async (
          args: {
            mode: string
            content: string
            title?: string
            targetHighlightId?: string
            filePath?: string
            style?: string
            color?: string
            isTodo?: boolean
            tags?: string[]
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const store = configMgr.getStore()

          if (args.mode === 'comment') {
            if (!args.targetHighlightId?.trim()) throw new Error('targetHighlightId is required for mode="comment"')
            const updated = await store.addHighlightComment(args.targetHighlightId.trim(), args.content, 'ai')
            if (!updated) throw new Error(`Highlight card "${args.targetHighlightId}" not found.`)
            return {
              savedMode: 'comment',
              targetId: updated.id,
              summary: `已将 AI 深度批注写入卡片 "${updated.cardTitle || updated.id}"`,
            }
          }

          if (args.mode === 'highlight') {
            const hl = await store.upsertHighlight({
              filePath: args.filePath?.trim() || 'Library/Inbox/AI 伴读精选卡片.md',
              cardTitle: args.title?.trim(),
              content: args.content,
              style: (args.style as AnnotationStyle | undefined) ?? 'highlight',
              color: (args.color as HighlightColor | undefined) ?? 'purple',
              tags: args.tags ?? ['AI提炼'],
              sourceKind: 'dsh',
            })
            return {
              savedMode: 'highlight',
              targetId: hl.id,
              summary: `已创建新的摘录卡片 "${hl.cardTitle || hl.id}"`,
            }
          }

          if (args.mode === 'document') {
            const arc = await store.createOrUpdateArchiveDocument({
              title: args.title?.trim() || 'AI 深度精读综述',
              author: 'DeepSeek Companion',
              itemType: 'markdown',
              content: args.content,
              tags: args.tags ?? ['精读报告'],
            })
            return {
              savedMode: 'document',
              targetId: arc.id,
              summary: `已归档长文报告《${arc.title}》至藏书空间 (${arc.notePath})`,
            }
          }

          const qn = await store.upsertQuickNote({
            clientNoteId: `qn-ai-${Date.now()}`,
            kind: args.isTodo ? 'todo' : 'note',
            title: args.title?.trim() || 'AI 伴读闪念',
            content: args.content,
            tags: args.tags ?? ['AI洞察'],
          })
          return {
            savedMode: 'quicknote',
            targetId: qn.clientNoteId,
            summary: `已保存${args.isTodo ? '阅读待办' : '灵感闪念'}至 ${qn.notePath}`,
          }
        },
      }),
    ),
  )

  // 7. rs_upsert_mindmap
  disposers.push(
    register(
      defineTool({
        name: 'rs_upsert_mindmap',
        description:
          'Create or update a structured interactive MindMap inside ReadingSpace Mind Space (nodes can optionally link to highlight card IDs or archive IDs).',
        parameters: {
          id: { type: 'string', description: 'Optional existing mindmap id to update.' },
          title: { type: 'string', required: true, description: 'MindMap title.' },
          description: { type: 'string', description: 'Optional subtitle/description.' },
          linkedArchiveId: { type: 'string', description: 'Optional linked book/article archiveId.' },
          rootJson: {
            type: 'string',
            required: true,
            description:
              'JSON string of root MindMapNode: {"id":"root","text":"Central Topic","children":[{"id":"n1","text":"Branch","linkedHighlightId":"hl-seed-1","children":[]}]}',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              mermaid: { type: 'string', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            id: v.id,
            title: v.title,
            mermaid: v.mermaid,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: `已保存思维导图《${String(v.title)}》(id=${String(v.id)}) 至 ReadingSpace 思维导图空间：\n\n\`\`\`mermaid\n${String(v.mermaid)}\n\`\`\``,
            },
          ],
        },
        execute: async (
          args: { id?: string; title: string; description?: string; linkedArchiveId?: string; rootJson: string },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const rawRoot = parseMindMapJsonResilient<MindMapNode>(args.rootJson, '工具 rs_upsert_mindmap 解析 rootJson')
          if (!rawRoot || typeof rawRoot !== 'object' || typeof rawRoot.text !== 'string') {
            throw new Error('rootJson 格式无效：必须为包含字符串 `text` 与数组 `children` 的根节点对象（已有导图未受影响）')
          }
          rawRoot.id ||= 'root'
          rawRoot.children = Array.isArray(rawRoot.children) ? rawRoot.children : []
          const store = configMgr.getStore()
          const doc = await store.saveMindMap({
            id: args.id,
            title: args.title,
            description: args.description,
            linkedArchiveId: args.linkedArchiveId,
            root: rawRoot,
          })
          return {
            id: doc.id,
            title: doc.title,
            mermaid: store.exportMindMapAsMermaid(doc),
          }
        },
      }),
    ),
  )

  // 8. rs_show_widget (Single-step inline Visual Reply / Visual Chart renderer)
  disposers.push(
    register(
      defineTool({
        name: 'rs_show_widget',
        description:
          'Render an inline interactive visual reply card (responsive SVG diagram, architecture/workflow chart, comparison matrix, quantitative chart, or pure-CSS tabbed summary card) for the current response. Single-step call: pass clean inline `<svg viewBox="0 0 680 H" ...>` or semantic HTML/CSS using host theme variables (`var(--color-background-primary)`, `var(--color-text-primary)`, `var(--color-border-tertiary)`). No `<script>` or external URLs.',
        parameters: {
          title: {
            type: 'string',
            required: true,
            description: 'Concise visual card title matching the response topic (max 80 chars).',
          },
          widget_code: {
            type: 'string',
            required: true,
            description: 'Self-contained inline `<svg viewBox="0 0 680 H" width="100%">...</svg>` or semantic HTML/CSS snippet without `<script>`.',
          },
          kind: {
            type: 'string',
            enum: [...VISUAL_CHART_KINDS],
            description: 'Optional visual category: diagram | comparison | process | chart | summary | interactive.',
          },
          summary: {
            type: 'string',
            description: 'Optional one-sentence takeaway or caption for accessibility and chart library search.',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              kind: { type: 'string', required: true },
              summary: { type: 'string' },
              widgetCode: { type: 'string', required: true },
              createdAt: { type: 'number', required: true },
              renderMode: { type: 'string', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceVisualWidget: {
              id: v.id,
              title: v.title,
              kind: v.kind,
              ...(typeof v.summary === 'string' && v.summary ? { summary: v.summary } : {}),
              widgetCode: v.widgetCode,
              createdAt: v.createdAt,
            },
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: `已渲染可视化回复图表《${String(v.title)}》(id=${String(v.id)}, render_mode=${String(v.renderMode)})。无需在正文中重复输出图表源码。`,
            },
          ],
        },
        execute: async (
          args: { title: string; widget_code: string; kind?: string; summary?: string },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const execRec = exec as unknown as Record<string, unknown>
          const sessionId =
            typeof execRec?.sessionId === 'string' && execRec.sessionId ? execRec.sessionId : undefined
          const turn =
            typeof execRec?.turn === 'number' && Number.isSafeInteger(execRec.turn) ? execRec.turn : undefined
          return executeVisualWidgetGeneration(configMgr, args, { sessionId, turn })
        },
      }),
    ),
  )

  // 9. rs_propose_mindmap (Inline Three-Mode Authorized MindMap Writeback Card)
  disposers.push(
    register(
      defineTool({
        name: 'rs_propose_mindmap',
        description:
          'Render an inline Three-Mode MindMap Writeback Authorization Card in the chat reply so the user can review the proposed MindMap branches and authorize writing them back in one click (1. Append to a chosen node via tree picker, 2. Replace entire MindMap with 1-click Undo snapshot, or 3. Save as a new MindMap) without manual copy-paste.',
        parameters: {
          title: { type: 'string', required: true, description: 'Proposed MindMap or branch collection title.' },
          targetMindMapId: {
            type: 'string',
            description: 'Optional existing MindMap ID when collaborating on an active MindMap.',
          },
          targetNodeId: {
            type: 'string',
            description: 'Optional target parent node ID when expanding a specific subtree.',
          },
          linkedArchiveId: {
            type: 'string',
            description: 'Optional linked book/article archiveId.',
          },
          defaultMode: {
            type: 'string',
            enum: ['append', 'replace', 'create_new'],
            description: 'Default selected authorization mode on the card (defaults to "append").',
          },
          rootJson: {
            type: 'string',
            required: true,
            description:
              'JSON string of root MindMapNode: {"id":"root","text":"Central Topic","children":[{"id":"n1","text":"Branch","note":"Optional detail","children":[]}]}',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              branchCount: { type: 'number', required: true },
              rootJson: { type: 'string', required: true },
              targetMindMapId: { type: 'string' },
              targetNodeId: { type: 'string' },
              linkedArchiveId: { type: 'string' },
              defaultMode: { type: 'string', required: true },
              createdAt: { type: 'number', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceMindMapProposal: {
              id: v.id,
              title: v.title,
              rootJson: v.rootJson,
              defaultMode: v.defaultMode,
              createdAt: v.createdAt,
              ...(typeof v.targetMindMapId === 'string' && v.targetMindMapId ? { targetMindMapId: v.targetMindMapId } : {}),
              ...(typeof v.targetNodeId === 'string' && v.targetNodeId ? { targetNodeId: v.targetNodeId } : {}),
              ...(typeof v.linkedArchiveId === 'string' && v.linkedArchiveId ? { linkedArchiveId: v.linkedArchiveId } : {}),
            },
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: `已在回答下方生成思维导图三模式授权写回卡片《${String(v.title)}》（共 ${String(v.branchCount)} 个主分支），用户可选择「追加到指定节点 / 覆盖整张导图（支持一键撤回） / 另存为新导图」直接落盘。`,
            },
          ],
        },
        execute: async (
          args: {
            title: string
            targetMindMapId?: string
            targetNodeId?: string
            linkedArchiveId?: string
            defaultMode?: 'append' | 'replace' | 'create_new'
            rootJson: string
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const rawRoot = parseMindMapJsonResilient<MindMapNode>(args.rootJson, '工具 rs_propose_mindmap 解析 rootJson')
          if (!rawRoot || typeof rawRoot !== 'object' || typeof rawRoot.text !== 'string') {
            throw new Error('rootJson 格式无效：必须为包含字符串 `text` 与数组 `children` 的根节点对象')
          }
          rawRoot.id ||= 'root'
          rawRoot.children = Array.isArray(rawRoot.children) ? rawRoot.children : []
          const proposalId = `mmprop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
          return {
            id: proposalId,
            title: args.title.trim() || rawRoot.text,
            branchCount: rawRoot.children.length,
            rootJson: JSON.stringify(rawRoot),
            ...(args.targetMindMapId ? { targetMindMapId: args.targetMindMapId } : {}),
            ...(args.targetNodeId ? { targetNodeId: args.targetNodeId } : {}),
            ...(args.linkedArchiveId ? { linkedArchiveId: args.linkedArchiveId } : {}),
            defaultMode: args.defaultMode ?? 'append',
            createdAt: Date.now(),
          }
        },
      }),
    ),
  )

  return () => {
    for (const d of disposers) {
      try { d() } catch { /* ignore */ }
    }
  }
}
