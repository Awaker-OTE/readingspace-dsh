import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { HighlightSourceKind, MarginNoteExportPackage } from '../core/types.ts'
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
          'Get an overview of the active ReadingSpace knowledge vault across Obsidian, ReadingSpace Web clips, MarginNote PDF cards, and QuickNotes.',
        parameters: {},
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              vaultName: { type: 'string', required: true },
              vaultPath: { type: 'string', required: true },
              totalHighlights: { type: 'number', required: true },
              totalQuickNotes: { type: 'number', required: true },
              totalMarkdownNotes: { type: 'number', required: true },
            },
          },
          presentationMeta: (_args: Record<string, never>, value: Record<string, unknown>) => ({
            vaultName: value.vaultName,
            totalHighlights: value.totalHighlights,
            totalQuickNotes: value.totalQuickNotes,
            totalMarkdownNotes: value.totalMarkdownNotes,
            bySource: value.bySource,
          }),
          render: (_args: Record<string, never>, value: Record<string, unknown>): ContentTextBlock[] => {
            const bySource = (value.bySource ?? {}) as Record<string, number>
            const lines = [
              `ReadingSpace Vault: ${String(value.vaultName)} (${String(value.vaultPath)})`,
              `- Total Highlights: ${String(value.totalHighlights)} (Obsidian: ${bySource.obsidian ?? 0}, Web: ${bySource.web ?? 0}, MarginNote: ${bySource.marginnote ?? 0}, DSH: ${bySource.dsh ?? 0})`,
              `- QuickNotes: ${String(value.totalQuickNotes)} | Markdown Notes: ${String(value.totalMarkdownNotes)}`,
            ]
            return [{ type: 'text', text: lines.join('\n') }]
          },
        },
        execute: async (_args: Record<string, never>, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const overview = await configMgr.getStore().getOverview(bridgeCtrl.getStatus())
          return overview as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 2. rs_search_highlights
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'rs_search_highlights',
        description:
          'Search highlights, book excerpts, web annotations, and MarginNote cards stored in the ReadingSpace vault.',
        parameters: {
          query: {
            type: 'string',
            description: 'Optional keyword to match highlight text, book/article title, tags, or comments.',
          },
          sourceKind: {
            type: 'string',
            description: 'Optional source filter: all | obsidian | web | marginnote | dsh.',
          },
          tag: {
            type: 'string',
            description: 'Optional exact tag filter.',
          },
          limit: {
            type: 'number',
            description: 'Maximum highlights to return (default 15, max 50).',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              totalMatched: { type: 'number', required: true },
              items: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  additionalProperties: true,
                  properties: {
                    id: { type: 'string', required: true },
                    content: { type: 'string', required: true },
                    filePath: { type: 'string', required: true },
                  },
                },
              },
            },
          },
          presentationMeta: (_args: unknown, value: { totalMatched: number; items: Array<Record<string, unknown>> }) => ({
            totalMatched: value.totalMatched,
            previewItems: value.items.slice(0, 5).map((item) => ({
              id: item.id,
              content: String(item.content ?? '').slice(0, 220),
              filePath: item.filePath,
              sourceKind: item.sourceKind,
              sourceTitle: item.sourceTitle,
              pageNumber: item.pageNumber,
              tags: item.tags,
            })),
          }),
          render: (_args: unknown, value: { totalMatched: number; items: Array<Record<string, unknown>> }): ContentTextBlock[] => {
            if (value.items.length === 0) {
              return [{ type: 'text', text: 'No matching ReadingSpace highlights found.' }]
            }
            const formatted = value.items.map((item, idx) => {
              const page = item.pageNumber ? ` (P.${String(item.pageNumber)})` : ''
              const comments = Array.isArray(item.comments) && item.comments.length > 0
                ? `\n  Comments: ${(item.comments as Array<{ content: string }>).map((c) => c.content).join(' | ')}`
                : ''
              return `[${idx + 1}] (${String(item.sourceKind ?? 'obsidian')}) id=${String(item.id)} | ${String(item.sourceTitle || item.filePath)}${page}\n  Quote: "${String(item.content)}"${comments}`
            })
            return [{ type: 'text', text: `Found ${value.totalMatched} ReadingSpace highlights:\n\n${formatted.join('\n\n')}` }]
          },
        },
        execute: async (
          args: { query?: string; sourceKind?: string; tag?: string; limit?: number },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const limit = Math.max(1, Math.min(50, Math.trunc(args.limit ?? 15)))
          const items = await configMgr.getStore().getAllHighlights({
            query: args.query,
            sourceKind: (args.sourceKind as HighlightSourceKind | 'all' | undefined) ?? 'all',
            tag: args.tag,
            limit,
          })
          return {
            totalMatched: items.length,
            items: items as unknown as Array<Record<string, unknown>>,
          }
        },
      }),
    ),
  )

  // 3. rs_read_note
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'rs_read_note',
        description:
          'Read the full Markdown content and linked highlights of a note, book summary, web clip, or MarginNote export inside the ReadingSpace vault.',
        parameters: {
          notePath: {
            type: 'string',
            required: true,
            description: 'Vault-relative Markdown path, e.g. "ReadingSpace/Books/Demo.md".',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              notePath: { type: 'string', required: true },
              title: { type: 'string', required: true },
              content: { type: 'string', required: true },
              highlightCount: { type: 'number', required: true },
            },
          },
          presentationMeta: (_args: unknown, value: Record<string, unknown>) => ({
            notePath: value.notePath,
            title: value.title,
            highlightCount: value.highlightCount,
          }),
          render: (_args: unknown, value: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: `# ${String(value.title)} (${String(value.notePath)})\nLinked Highlights: ${String(value.highlightCount)}\n\n${String(value.content)}`,
            },
          ],
        },
        execute: async (args: { notePath: string }, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const note = await configMgr.getStore().readMarkdownNote(args.notePath)
          return {
            notePath: note.notePath,
            title: note.title,
            content: note.content,
            highlightCount: note.highlights.length,
            highlights: note.highlights,
          }
        },
      }),
    ),
  )

  // 4. rs_save_insight
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'rs_save_insight',
        description:
          'Save an AI reading insight, synthesis note, or annotation back into the ReadingSpace vault (either as an AI comment on an existing highlight or as a new QuickNote Markdown file).',
        parameters: {
          mode: {
            type: 'string',
            required: true,
            description: '"comment" to attach an AI note to an existing highlight, or "quicknote" to create a standalone Markdown note in ReadingSpace/Inbox.',
          },
          content: {
            type: 'string',
            required: true,
            description: 'The insight, annotation, or Markdown body to persist.',
          },
          targetHighlightId: {
            type: 'string',
            description: 'Required when mode="comment": the id of the highlight (e.g. "mn:MN-CARD-1001" or "obs-seed-001").',
          },
          title: {
            type: 'string',
            description: 'Optional title when mode="quicknote".',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional tags for a new quicknote.',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              savedMode: { type: 'string', required: true },
              target: { type: 'string', required: true },
              summary: { type: 'string', required: true },
            },
          },
          presentationMeta: (_args: unknown, value: Record<string, unknown>) => ({
            savedMode: value.savedMode,
            target: value.target,
            summary: value.summary,
          }),
          render: (_args: unknown, value: Record<string, unknown>): ContentTextBlock[] => [
            { type: 'text', text: String(value.summary) },
          ],
        },
        execute: async (
          args: { mode: string; content: string; targetHighlightId?: string; title?: string; tags?: string[] },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const store = configMgr.getStore()
          if (args.mode === 'comment') {
            if (!args.targetHighlightId?.trim()) {
              throw new Error('targetHighlightId is required when mode is "comment".')
            }
            const updated = await store.addHighlightComment(args.targetHighlightId.trim(), args.content, 'ai')
            if (!updated) {
              throw new Error(`Highlight "${args.targetHighlightId}" was not found in the active vault.`)
            }
            return {
              savedMode: 'comment',
              target: updated.id,
              summary: `Saved AI insight comment onto highlight "${updated.id}" (${updated.filePath}).`,
            }
          }

          const res = await store.upsertQuickNote({
            clientNoteId: `dsh-ai-${Date.now()}`,
            title: args.title?.trim() || 'AI 深度助读笔记',
            content: args.content,
            tags: args.tags && args.tags.length > 0 ? args.tags : ['ai-insight', 'dsh'],
            targetFolder: 'ReadingSpace/Inbox',
          })
          return {
            savedMode: 'quicknote',
            target: res.notePath,
            summary: `Saved new ReadingSpace QuickNote at "${res.notePath}".`,
          }
        },
      }),
    ),
  )

  // 5. rs_import_marginnote
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'rs_import_marginnote',
        description:
          'Idempotently import a MarginNote 4 `reading-space.mn-export.v1` JSON package into ReadingSpace Markdown & Highlight Space.',
        parameters: {
          packageJson: {
            type: 'string',
            required: true,
            description: 'Serialized JSON string of a `reading-space.mn-export.v1` package.',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              markdownPath: { type: 'string', required: true },
              importedHighlights: { type: 'number', required: true },
            },
          },
          render: (_args: unknown, value: Record<string, unknown>): ContentTextBlock[] => [
            {
              type: 'text',
              text: `Imported ${String(value.importedHighlights)} MarginNote excerpts into "${String(value.markdownPath)}".`,
            },
          ],
        },
        execute: async (args: { packageJson: string }, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const parsed = JSON.parse(args.packageJson) as MarginNoteExportPackage
          return configMgr.getStore().importMarginNotePackage(parsed)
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
