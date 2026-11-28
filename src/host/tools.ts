import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { AnnotationStyle, HighlightColor, MindMapNode } from '../core/types.ts'
import type { StandaloneBridgeController } from './bridge-server.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'

interface ContentTextBlock {
  type: 'text'
  text: string
}

interface ToolsHostContext {
  tools: {
    register(tool: unknown): () => void
  }
}

export function registerReadingSpaceTools(
  ctx: ToolsHostContext,
  configMgr: ReadingSpaceConfigManager,
  bridgeCtrl: StandaloneBridgeController,
): () => void {
  const disposers: Array<() => void> = []

  // 1. rs_overview
  disposers.push(
    ctx.tools.register(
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
    ctx.tools.register(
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
    ctx.tools.register(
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
    ctx.tools.register(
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
          }
        },
      }),
    ),
  )

  // 5. rs_search_knowledge
  disposers.push(
    ctx.tools.register(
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
    ctx.tools.register(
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
    ctx.tools.register(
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
              text: `已保存思维导图《${String(v.title)}》(id=${String(v.id)}) 至 ReadingSpace 脑图空间：\n\n\`\`\`mermaid\n${String(v.mermaid)}\n\`\`\``,
            },
          ],
        },
        execute: async (
          args: { id?: string; title: string; description?: string; linkedArchiveId?: string; rootJson: string },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const root = JSON.parse(args.rootJson) as MindMapNode
          if (!root || typeof root.text !== 'string') {
            throw new Error('rootJson must be a valid MindMapNode object with `text` and `children`.')
          }
          root.id ||= 'root'
          root.children ||= []
          const store = configMgr.getStore()
          const doc = await store.saveMindMap({
            id: args.id,
            title: args.title,
            description: args.description,
            linkedArchiveId: args.linkedArchiveId,
            root,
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

  return () => {
    for (const d of disposers) {
      try { d() } catch { /* ignore */ }
    }
  }
}
