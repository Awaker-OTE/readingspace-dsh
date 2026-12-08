import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { CHAT_ACTIONS, type ChatActionRequest } from '../core/chat-actions.ts'
import { isReadingSpaceToolEnabled } from '../core/chat-shortcuts.ts'
import type { AnnotationStyle, HighlightColor, MindMapNode } from '../core/types.ts'
import { findGuideSections, readGuideSections } from '../core/user-guide.ts'
import { VISUAL_CHART_KINDS, sanitizeVisualWidgetHtml } from '../core/visual-widget.ts'
import {
  ANNOTATION_SYMBOL_PRESETS,
  DEFAULT_NOTE_ORGANIZER_SETTINGS,
  ESSENCE_VISUAL_LAYOUTS,
  NOTE_ORGANIZE_OUTPUT_TARGETS,
  applyNoteOrganizerConfigPatch,
  normalizeNoteOrganizerSettings,
  type AnnotationSymbolPresetId,
  type AnnotationSymbolRule,
  type EssenceVisualLayoutId,
  type NoteOrganizeEnrichPatch,
  type NoteOrganizeModePreset,
  type NoteOrganizeOutputTarget,
  type NoteOrganizeSaveBehavior,
  type NoteOrganizeTodoItem,
  type NoteOrganizerConfigPatch,
} from '../core/note-organizer.ts'
import { executeVisualWidgetGeneration, type StandaloneBridgeController } from './bridge-server.ts'
import type { ReadingSpaceChatActions } from './chat-actions.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'
import { parseMindMapJsonResilient } from './dsh-query-service.ts'
import { applyNoteOrganization, buildNoteOrganizeBundle } from './note-organizer-service.ts'
import { normalizeLocaleId, translate, type LocaleId } from '../i18n/engine.ts'

const GUIDE_URLS: Record<LocaleId, URL> = {
  'zh-CN': new URL('../assets/user-guide/guide.zh-CN.md', import.meta.url),
  en: new URL('../assets/user-guide/guide.en.md', import.meta.url),
  ja: new URL('../assets/user-guide/guide.ja.md', import.meta.url),
}

const GUIDE_FILENAMES: Record<LocaleId, string> = {
  'zh-CN': 'guide.zh-CN.md',
  en: 'guide.en.md',
  ja: 'guide.ja.md',
}

function inferGuideLocale(query: string, fallback: LocaleId): LocaleId {
  const clean = query.trim()
  if (!clean) return fallback
  if (/[\u3040-\u30FF]/.test(clean)) return 'ja'
  if (/[\p{Script=Han}]/u.test(clean)) return 'zh-CN'
  if (/[A-Za-z]{2,}/.test(clean)) return 'en'
  return fallback
}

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
  onSystemPromptChange?: () => void,
): () => void {
  const disposers: Array<() => void> = []
  const toolLocale = (): LocaleId => normalizeLocaleId(configMgr.getConfig().language) ?? 'zh-CN'
  const register = (tool: ReturnType<typeof defineTool>) => {
    const when = async () => {
      await ready
      return isReadingSpaceToolEnabled(tool.name, configMgr.getChatIntegration())
    }
    return ctx.tools.register({
      ...tool,
      async execute(args: unknown, exec: ToolRunContext) {
        if (!await when()) {
          const loc = toolLocale()
          throw new Error(
            tool.name === 'rs_show_widget'
              ? translate(loc, 'host.tools.visualReplyDisabled')
              : translate(loc, 'host.tools.chatToolDisabled'),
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
      delayMinutes: { type: 'number', description: 'Reading reminder delay in minutes when explicitly relative, for example 10 for "in 10 minutes".' },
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
      const loc = toolLocale()
      const sessionId = exec.agent?.session.id
      if (!sessionId) throw new Error(translate(loc, 'host.tools.requireDshSession'))
      const action = await chatActions.prepare(args, sessionId, exec.rootCallId ?? exec.callId, exec.signal, loc)
      let instruction: string
      if (action.kind === 'import_pdf') {
        instruction = action.files.length > 0
          ? translate(loc, 'host.tools.preparePdfWithFiles', { count: action.files.length })
          : translate(loc, 'host.tools.preparePdfPicker')
      } else if (action.kind === 'collect_excerpts') {
        instruction = translate(loc, 'host.tools.prepareCollectExcerpts', { count: action.excerpts.length })
      } else {
        const preselected = action.preferredArchiveId || action.archives.length === 1
        instruction = translate(loc, 'host.tools.prepareReminder', {
          count: action.archives.length,
          action: preselected
            ? translate(loc, 'host.tools.prepareReminderVerify')
            : translate(loc, 'host.tools.prepareReminderSelect'),
        })
      }
      return { id: action.id, message: translate(loc, 'host.tools.preparePanelFooter', { instruction }) }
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
          render: (_args: unknown, result: GuideAnswer): ContentTextBlock[] => {
            const loc = toolLocale()
            return [{
              type: 'text',
              text: [
                translate(loc, 'host.tools.helpHeader', { version: result.version, guide: result.guide }),
                ...result.sections.map(({ title, markdown }) => `### ${title}\n\n${markdown}`),
                ...(result.topics.length
                  ? [
                      translate(loc, 'host.tools.helpTopics', {
                        topics: result.topics.join(translate(loc, 'host.tools.helpTopicsJoiner')),
                      }),
                    ]
                  : []),
              ].join('\n\n'),
            }]
          },
        },
        execute: async ({ query = '' }: { query?: string }, exec: ToolRunContext) => {
          const fallbackLoc = toolLocale()
          const preferredLoc = inferGuideLocale(query, fallbackLoc)
          const tryOrder: LocaleId[] = [
            preferredLoc,
            ...(['zh-CN', 'en', 'ja'] as const).filter((l) => l !== preferredLoc),
          ]
          const manifest = await readFile(new URL('../package.json', import.meta.url), {
            encoding: 'utf8',
            signal: exec.signal,
          })

          let chosenLoc: LocaleId = preferredLoc
          let chosenEntries: ReturnType<typeof readGuideSections> = []
          let matches: ReturnType<typeof findGuideSections> = []
          for (const candidateLoc of tryOrder) {
            const raw = await readFile(GUIDE_URLS[candidateLoc], { encoding: 'utf8', signal: exec.signal }).catch(
              () => '',
            )
            if (!raw) continue
            const entries = readGuideSections(raw)
            if (chosenEntries.length === 0) {
              chosenLoc = candidateLoc
              chosenEntries = entries
            }
            if (!query.trim()) break
            const found = findGuideSections(entries, query)
            if (found.length > 0) {
              chosenLoc = candidateLoc
              chosenEntries = entries
              matches = found
              break
            }
          }

          const guideUrl = GUIDE_URLS[chosenLoc]
          const guideDirectory = fileURLToPath(new URL('.', guideUrl)).replaceAll('\\', '/')
          return {
            version: (JSON.parse(manifest) as { version: string }).version,
            guide: `${guideDirectory}${GUIDE_FILENAMES[chosenLoc]}`,
            topics: matches.length ? [] : chosenEntries.map(({ title }) => title),
            sections: matches.map(({ title, markdown }) => ({
              title,
              markdown: markdown.replace(
                /\[!\[([^\]]+)\]\((images\/[a-z\d-]+\.png)\)\]\(\2\)/g,
                (_preview, caption: string, imagePath: string) =>
                  translate(chosenLoc, 'host.tools.helpOriginalImage', { caption, url: `${guideDirectory}${imagePath}` }),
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
          render: (_args: Record<string, never>, v: Record<string, unknown>): ContentTextBlock[] => {
            const loc = toolLocale()
            return [
              {
                type: 'text',
                text: [
                  `ReadingSpace: ${String(v.libraryName)}`,
                  translate(loc, 'host.tools.overviewArchives', {
                    total: String(v.totalArchives),
                    reading: String(v.readingArchives),
                    finished: String(v.finishedArchives),
                  }),
                  translate(loc, 'host.tools.overviewHighlights', {
                    highlights: String(v.totalHighlights),
                    quickNotes: String(v.totalQuickNotes),
                    pendingTodos: String(v.pendingTodos),
                  }),
                  translate(loc, 'host.tools.overviewDueFlashcards', { count: String(v.dueLookupMarks ?? 0) }),
                  translate(loc, 'host.tools.overviewMindMaps', {
                    mindMaps: String(v.totalMindMaps),
                    streakDays: String(v.streakDays),
                  }),
                ].join('\n'),
              },
            ]
          },
        },
        execute: async (_args: Record<string, never>, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const loc = toolLocale()
          const ov = await configMgr.getStore().getOverview(bridgeCtrl.getStatus(loc), configMgr.isStandaloneMode(), undefined, undefined, loc)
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
          render: (_args: unknown, v: { total: number; items: Array<Record<string, unknown>> }): ContentTextBlock[] => {
            const loc = toolLocale()
            return [
              {
                type: 'text',
                text:
                  v.items.length === 0
                    ? translate(loc, 'host.tools.libraryEmpty')
                    : v.items
                        .map((a, i) =>
                          translate(loc, 'host.tools.libraryItemLine', {
                            index: i + 1,
                            id: String(a.id),
                            title: String(a.title),
                            status: String(a.readingStatus),
                            progress: String(a.progress),
                            notePath: String(a.notePath),
                          }),
                        )
                        .join('\n'),
              },
            ]
          },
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
            {
              type: 'text',
              text: translate(toolLocale(), 'host.tools.importUrlResult', {
                title: String(v.title),
                notePath: String(v.notePath),
              }),
            },
          ],
        },
        execute: async (args: { url: string; title?: string }, exec: ToolRunContext) => {
          exec.signal.throwIfAborted()
          const arc = await configMgr.getStore().importUrlToArchive(args.url, args.title, undefined, toolLocale())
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
              text: translate(toolLocale(), 'host.tools.readDocHeader', {
                title: String(v.title),
                notePath: String(v.notePath),
                count: String(v.highlightCount),
                content: String(v.content),
              }),
            },
          ],
        },
        execute: async (
          args: { target: string; chapterIndex?: number; pageStart?: number; pageEnd?: number },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const loc = toolLocale()
          const doc = await configMgr.getStore().readDocument(args.target, {
            chapterIndex: args.chapterIndex,
            pageStart: args.pageStart,
            pageEnd: args.pageEnd,
            includeBinaryText: true,
            locale: loc,
          })
          const tocLine = doc.epubSummary
            ? translate(loc, 'host.tools.readDocEpubToc', {
                count: doc.epubSummary.chapterCount,
                chapters: doc.epubSummary.chapters.map((c) => `[${c.index}] ${c.title}`).join(' | '),
              })
            : doc.pdfSummary && doc.pdfSummary.numPages > 0
              ? translate(loc, 'host.tools.readDocPdfPages', {
                  total: doc.pdfSummary.numPages,
                  start: doc.pdfSummary.pageStart,
                  end: doc.pdfSummary.pageEnd,
                })
              : ''
          return {
            title: doc.title,
            notePath: doc.notePath,
            itemType: doc.itemType,
            content: `${tocLine}${doc.content || translate(loc, 'host.tools.readDocScannedPdfFallback')}`,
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
            const loc = toolLocale()
            const hls = (v.highlights ?? []) as Array<Record<string, unknown>>
            const arcs = (v.archives ?? []) as Array<Record<string, unknown>>
            const qns = (v.quickNotes ?? []) as Array<Record<string, unknown>>
            const mms = (v.mindMaps ?? []) as Array<Record<string, unknown>>
            const sections: string[] = [
              translate(loc, 'host.tools.searchHeader', { query: String(v.query), total: String(v.totalHits) }),
            ]
            if (arcs.length > 0) {
              sections.push(
                translate(loc, 'host.tools.searchSectionArchives', {
                  lines: arcs
                    .map((a) =>
                      translate(loc, 'host.tools.searchArchiveLine', {
                        id: String(a.id),
                        title: String(a.title),
                        summary: String(a.summary ?? ''),
                      }),
                    )
                    .join('\n'),
                }),
              )
            }
            if (hls.length > 0) {
              sections.push(
                translate(loc, 'host.tools.searchSectionHighlights', {
                  lines: hls
                    .map((h) =>
                      translate(loc, 'host.tools.searchHighlightLine', {
                        id: String(h.id),
                        style: String(h.style ?? 'highlight'),
                        color: String(h.color ?? 'yellow'),
                        label: String(h.cardTitle || h.sourceTitle || h.filePath),
                        content: String(h.content),
                      }),
                    )
                    .join('\n'),
                }),
              )
            }
            if (qns.length > 0) {
              sections.push(
                translate(loc, 'host.tools.searchSectionQuickNotes', {
                  lines: qns
                    .map((q) =>
                      translate(loc, 'host.tools.searchQuickNoteLine', {
                        kind: String(q.kind),
                        title: String(q.title),
                        content: String(q.content),
                      }),
                    )
                    .join('\n'),
                }),
              )
            }
            if (mms.length > 0) {
              sections.push(
                translate(loc, 'host.tools.searchSectionMindMaps', {
                  lines: mms
                    .map((m) =>
                      translate(loc, 'host.tools.searchMindMapLine', {
                        docTitle: String(m.docTitle),
                        nodeText: String(m.nodeText),
                      }),
                    )
                    .join('\n'),
                }),
              )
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
          const loc = toolLocale()
          const store = configMgr.getStore()

          if (args.mode === 'comment') {
            if (!args.targetHighlightId?.trim()) throw new Error('targetHighlightId is required for mode="comment"')
            const updated = await store.addHighlightComment(args.targetHighlightId.trim(), args.content, 'ai', undefined, loc)
            if (!updated) throw new Error(`Highlight card "${args.targetHighlightId}" not found.`)
            return {
              savedMode: 'comment',
              targetId: updated.id,
              summary: translate(loc, 'host.tools.saveCommentSummary', { label: updated.cardTitle || updated.id }),
            }
          }

          if (args.mode === 'highlight') {
            const hl = await store.upsertHighlight({
              // i18n-ignore: canonical vault path
              filePath: args.filePath?.trim() || 'Library/Inbox/AI 伴读精选卡片.md',
              cardTitle: args.title?.trim(),
              content: args.content,
              style: (args.style as AnnotationStyle | undefined) ?? 'highlight',
              color: (args.color as HighlightColor | undefined) ?? 'purple',
              tags: args.tags ?? [translate(loc, 'host.tools.saveHighlightDefaultTag')],
              sourceKind: 'dsh',
            })
            return {
              savedMode: 'highlight',
              targetId: hl.id,
              summary: translate(loc, 'host.tools.saveHighlightSummary', { label: hl.cardTitle || hl.id }),
            }
          }

          if (args.mode === 'document') {
            const arc = await store.createOrUpdateArchiveDocument({
              title: args.title?.trim() || translate(loc, 'host.tools.saveDocDefaultTitle'),
              author: 'DeepSeek Companion',
              itemType: 'markdown',
              content: args.content,
              tags: args.tags ?? [translate(loc, 'host.tools.saveDocDefaultTag')],
            })
            return {
              savedMode: 'document',
              targetId: arc.id,
              summary: translate(loc, 'host.tools.saveDocSummary', { title: arc.title, notePath: arc.notePath }),
            }
          }

          const qn = await store.upsertQuickNote({
            clientNoteId: `qn-ai-${Date.now()}`,
            kind: args.isTodo ? 'todo' : 'note',
            title: args.title?.trim() || translate(loc, 'host.tools.saveQuickNoteDefaultTitle'),
            content: args.content,
            tags: args.tags ?? [translate(loc, 'host.tools.saveQuickNoteDefaultTag')],
          }, { locale: loc })
          return {
            savedMode: 'quicknote',
            targetId: qn.clientNoteId,
            summary: translate(loc, 'host.tools.saveQuickNoteSummary', {
              kindLabel: args.isTodo
                ? translate(loc, 'host.tools.saveQuickNoteTodoLabel')
                : translate(loc, 'host.tools.saveQuickNoteIdeaLabel'),
              notePath: qn.notePath,
            }),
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
              text: translate(toolLocale(), 'host.tools.upsertMindMapRender', {
                title: String(v.title),
                id: String(v.id),
                mermaid: String(v.mermaid),
              }),
            },
          ],
        },
        execute: async (
          args: { id?: string; title: string; description?: string; linkedArchiveId?: string; rootJson: string },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const loc = toolLocale()
          const rawRoot = parseMindMapJsonResilient<MindMapNode>(
            args.rootJson,
            translate(loc, 'host.tools.upsertMindMapStep'),
            loc,
          )
          if (!rawRoot || typeof rawRoot !== 'object' || typeof rawRoot.text !== 'string') {
            throw new Error(translate(loc, 'host.tools.upsertMindMapInvalidRoot'))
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
          }, loc)
          return {
            id: doc.id,
            title: doc.title,
            mermaid: store.exportMindMapAsMermaid(doc, loc),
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
              text: translate(toolLocale(), 'host.tools.showWidgetRender', {
                title: String(v.title),
                id: String(v.id),
                renderMode: String(v.renderMode),
              }),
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
          return executeVisualWidgetGeneration(configMgr, args, { sessionId, turn, locale: toolLocale() })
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
              text: translate(toolLocale(), 'host.tools.proposeMindMapRender', {
                title: String(v.title),
                count: String(v.branchCount),
              }),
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
          const loc = toolLocale()
          const rawRoot = parseMindMapJsonResilient<MindMapNode>(
            args.rootJson,
            translate(loc, 'host.tools.proposeMindMapStep'),
            loc,
          )
          if (!rawRoot || typeof rawRoot !== 'object' || typeof rawRoot.text !== 'string') {
            throw new Error(translate(loc, 'host.tools.proposeMindMapInvalidRoot'))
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

  // 10. rs_get_note_organize_bundle (Fetch book/selected highlights, symbol rules, noise pre-screen & doodle OCR/paths)
  disposers.push(
    register(
      defineTool({
        name: 'rs_get_note_organize_bundle',
        description:
          'Load structured highlights, active annotation symbol rules, selected organize mode, noise pre-screening candidates (test cards, rv- duplicates, repeated doodles, tiny fragments), local doodle snapshot paths, and optional local OCR text for a ReadingSpace book or selected highlight IDs.',
        parameters: {
          archiveId: {
            type: 'string',
            description: 'Target book/document archiveId in ReadingSpace.',
          },
          bookQuery: {
            type: 'string',
            description: 'Optional book title keyword if archiveId is not yet known.',
          },
          highlightIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional explicit highlight card IDs when organizing only selected cards.',
          },
          modeId: {
            type: 'string',
            description: 'Optional organize mode preset ID (e.g. symbol-structured | clean-and-enrich | insight-synthesis | one-page-brief).',
          },
          runLocalOcr: {
            type: 'boolean',
            description: 'Whether to run local Tesseract OCR pre-extraction on doodle snapshots when available (defaults to true).',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              scope: { type: 'string', required: true },
              channel: { type: 'string', required: true },
              stats: {
                type: 'object',
                additionalProperties: true,
                properties: {},
                required: true,
              },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceReply: true,
            scope: v.scope,
            channel: v.channel,
            stats: v.stats,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => {
            const loc = toolLocale()
            const stats = (v.stats ?? {}) as Record<string, number>
            const archive = v.archive as Record<string, unknown> | undefined
            const mode = v.mode as Record<string, unknown> | undefined
            const env = v.envStatus as Record<string, unknown> | undefined
            const noise = (v.noiseCandidates ?? []) as Array<Record<string, unknown>>
            const doodles = (v.doodleCandidates ?? []) as Array<Record<string, unknown>>
            const highlights = (v.highlights ?? []) as Array<Record<string, unknown>>
            const lines: string[] = [
              archive
                ? translate(loc, 'host.tools.orgBundleTitleWithArchive', {
                    title: String(archive.title),
                    id: String(archive.id),
                  })
                : translate(loc, 'host.tools.orgBundleTitleSelected'),
              translate(loc, 'host.tools.orgBundleModeLine', {
                modeTitle: String(mode?.title ?? ''),
                modeId: String(mode?.id ?? ''),
                layout: String(v.defaultVisualLayout ?? 'bento-poster'),
              }),
              translate(loc, 'host.tools.orgBundleSaveLine', {
                saveBehavior: String(v.saveBehavior ?? 'ask-every-time'),
                targets: Array.isArray(v.defaultTargets) ? (v.defaultTargets as string[]).join(', ') : '',
              }),
              translate(loc, 'host.tools.orgBundleStatsLine', {
                total: stats.totalCards ?? 0,
                doodles: stats.doodleCards ?? 0,
                comments: stats.commentCount ?? 0,
                noise: stats.noiseCandidateCount ?? 0,
                needsRight: stats.doodleNeedsCompletionCount ?? 0,
                ocr: stats.ocrExtractedCount ?? 0,
                unparsed: stats.unparsedImageCount ?? 0,
              }),
              translate(loc, 'host.tools.orgBundleChannelLine', {
                channel: String(v.channel ?? 'text-only'),
                platform: String(env?.platformLabel ?? ''),
                ocrMessage: String(env?.ocrMessage ?? ''),
              }),
            ]
            if (noise.length > 0) {
              lines.push(
                translate(loc, 'host.tools.orgBundleNoiseHeading'),
                ...noise.map(
                  (n) =>
                    `- \`${String(n.highlightId)}\` [${String(n.reasonLabel)}]${n.chapter ? ` (${String(n.chapter)})` : ''}: ${String(n.preview)}`,
                ),
              )
            }
            if (doodles.length > 0) {
              lines.push(
                translate(loc, 'host.tools.orgBundleDoodlesHeading'),
                ...doodles.map((d) => {
                  const ocrSnippet =
                    typeof d.ocrText === 'string' && d.ocrText.trim()
                      ? translate(loc, 'host.tools.orgBundleDoodleOcrSnippet', {
                          text: d.ocrText.replace(/\s+/g, ' ').slice(0, 260),
                        })
                      : ''
                  return translate(loc, 'host.tools.orgBundleDoodleLine', {
                    id: String(d.highlightId),
                    chapter: d.chapter ? ` (${String(d.chapter)})` : '',
                    anchor: String(d.anchorText),
                    needsRight: d.needsRightPageCompletion
                      ? translate(loc, 'host.tools.orgBundleYes')
                      : translate(loc, 'host.tools.orgBundleNo'),
                    path: String(d.absImagePath ?? translate(loc, 'host.tools.orgBundleMissing')),
                    ocrStatus: String(d.ocrStatus),
                    ocrSnippet,
                  })
                }),
              )
            }
            lines.push(
              translate(loc, 'host.tools.orgBundleHighlightsHeading'),
              ...highlights.map((h, i) => {
                const cmts = Array.isArray(h.comments)
                  ? (h.comments as Array<{ type: string; content: string }>)
                      .map((c) => `[${c.type}] ${c.content}`)
                      .join(' ; ')
                  : ''
                const tagStr = Array.isArray(h.tags) && h.tags.length > 0 ? ` #${(h.tags as string[]).join(' #')}` : ''
                const chapterPart = h.chapter
                  ? translate(loc, 'host.tools.orgBundleChapterWrap', { chapter: String(h.chapter) })
                  : ''
                const doodleBadge = h.isDoodle ? translate(loc, 'host.tools.orgBundleDoodleBadge') : ''
                const quoteLine = translate(loc, 'host.tools.orgBundleQuoteLine', { content: String(h.content) })
                const commentLine = cmts ? translate(loc, 'host.tools.orgBundleCommentLine', { comments: cmts }) : ''
                const ocrLine = h.ocrText
                  ? translate(loc, 'host.tools.orgBundleOcrLine', {
                      ocr: String(h.ocrText).replace(/\s+/g, ' ').slice(0, 280),
                    })
                  : ''
                return `${i + 1}. \`${String(h.id)}\` [${String(h.style)}/${String(h.color)}]${chapterPart}${doodleBadge}${tagStr}${quoteLine}${commentLine}${ocrLine}`
              }),
            )
            return [{ type: 'text', text: lines.join('\n') }]
          },
        },
        execute: async (
          args: {
            archiveId?: string
            bookQuery?: string
            highlightIds?: string[]
            modeId?: string
            runLocalOcr?: boolean
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const bundle = await buildNoteOrganizeBundle(
            configMgr.getStore(),
            configMgr.getConfig(),
            args,
            exec.signal,
          )
          return bundle as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 11. rs_propose_note_organization (Interactive Dual-View Note Organization Preview & Save Card in Chat)
  disposers.push(
    register(
      defineTool({
        name: 'rs_propose_note_organization',
        description:
          'Render an interactive AI Note Organization Preview & Confirmation Card at the end of the chat reply. Lets the user preview both Visual Note Board and Markdown Organized Doc side-by-side, inspect and toggle noise card deletions, doodle transcription enrichments, and reading todos, and commit selected actions in one click.',
        parameters: {
          title: {
            type: 'string',
            required: true,
            description: 'Note organization title (e.g. "Systems Thinking Guide - AI Organized Notes").',
          },
          archiveId: {
            type: 'string',
            description: 'Optional linked book archiveId so Markdown organized note attaches cleanly under the book.',
          },
          modeId: {
            type: 'string',
            description: 'Organize mode ID used (defaults to user default mode).',
          },
          summary: {
            type: 'string',
            required: true,
            description: 'Concise one-sentence summary of the organization & noise cleaning stats.',
          },
          visualLayoutId: {
            type: 'string',
            enum: ESSENCE_VISUAL_LAYOUTS.map((l) => l.id),
            description: 'Optional visual note board layout ID.',
          },
          visualTitle: {
            type: 'string',
            description: 'Title for the Visual Canvas note board.',
          },
          visualSummary: {
            type: 'string',
            description: 'One-sentence takeaway for the Visual Canvas note board.',
          },
          visualWidgetCode: {
            type: 'string',
            description: 'Self-contained inline SVG/HTML+CSS visual note board (no <script>, theme CSS variables only).',
          },
          markdownTitle: {
            type: 'string',
            description: 'Title for the structured Markdown organized note.',
          },
          markdownContent: {
            type: 'string',
            description: 'Complete structured Markdown organized note body.',
          },
          cleanCandidatesJson: {
            type: 'string',
            description: 'Optional JSON array of noise cards proposed for deletion: [{"highlightId":"...","reason":"...","preview":"..."}].',
          },
          enrichCandidatesJson: {
            type: 'string',
            description: 'Optional JSON array of card enrichment patches: [{"highlightId":"...","preview":"...","appendComment":"...","addTags":["..."]}].',
          },
          todoCandidatesJson: {
            type: 'string',
            description: 'Optional JSON array of actionable todos: [{"title":"...","content":"...","priority":"medium","tags":["..."]}].',
          },
          mindMapTitle: {
            type: 'string',
            description: 'Optional MindMap title if syncing a book MindMap.',
          },
          mindMapRootJson: {
            type: 'string',
            description: 'Optional JSON string of root MindMapNode if syncing a book MindMap.',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              summary: { type: 'string', required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceNoteOrganizeProposal: v,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => {
            const loc = toolLocale()
            const cleanCount = Array.isArray(v.cleanCandidates) ? v.cleanCandidates.length : 0
            const enrichCount = Array.isArray(v.enrichCandidates) ? v.enrichCandidates.length : 0
            const todoCount = Array.isArray(v.todoCandidates) ? v.todoCandidates.length : 0
            const hasVisual = Boolean(v.visualEssence)
            const hasDoc = Boolean(v.markdownDoc)
            return [
              {
                type: 'text',
                text: translate(loc, 'host.tools.orgProposeRender', {
                  title: String(v.title),
                  visualState: hasVisual
                    ? translate(loc, 'host.tools.orgProposeReady')
                    : translate(loc, 'host.tools.orgProposeNone'),
                  docState: hasDoc
                    ? translate(loc, 'host.tools.orgProposeReady')
                    : translate(loc, 'host.tools.orgProposeNone'),
                  cleanCount,
                  enrichCount,
                  todoCount,
                }),
              },
            ]
          },
        },
        execute: async (
          args: {
            title: string
            archiveId?: string
            modeId?: string
            summary: string
            visualLayoutId?: EssenceVisualLayoutId
            visualTitle?: string
            visualSummary?: string
            visualWidgetCode?: string
            markdownTitle?: string
            markdownContent?: string
            cleanCandidatesJson?: string
            enrichCandidatesJson?: string
            todoCandidatesJson?: string
            mindMapTitle?: string
            mindMapRootJson?: string
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const settings = normalizeNoteOrganizerSettings(
            configMgr.getConfig().noteOrganizer,
            DEFAULT_NOTE_ORGANIZER_SETTINGS,
          )
          const mode =
            (args.modeId ? settings.modes.find((m) => m.id === args.modeId) : undefined) ??
            settings.modes.find((m) => m.id === settings.defaultModeId) ??
            settings.modes[0]

          const allArchives = await configMgr.getStore().listArchives()
          const archive = args.archiveId?.trim()
            ? allArchives.find((a) => a.id === args.archiveId!.trim())
            : undefined

          const parseJsonArray = <T,>(raw: string | undefined): T[] => {
            if (!raw?.trim()) return []
            try {
              const parsed = JSON.parse(raw)
              return Array.isArray(parsed) ? (parsed as T[]) : []
            } catch {
              return []
            }
          }

          const loc = toolLocale()
          const cleanWidget = args.visualWidgetCode?.trim()
            ? sanitizeVisualWidgetHtml(args.visualWidgetCode)
            : ''
          const cleanCandidates = parseJsonArray<{ highlightId?: string; reason?: string; preview?: string }>(
            args.cleanCandidatesJson,
          )
            .filter((x) => typeof x?.highlightId === 'string' && x.highlightId.trim())
            .map((x) => ({
              highlightId: x.highlightId!.trim(),
              reason: String(x.reason || translate(loc, 'host.tools.orgProposeNoiseDefaultReason')).trim(),
              preview: String(x.preview || x.highlightId).trim(),
            }))
          const enrichCandidates = parseJsonArray<{
            highlightId?: string
            preview?: string
            appendComment?: string
            addTags?: string[]
          }>(args.enrichCandidatesJson)
            .filter((x) => typeof x?.highlightId === 'string' && x.highlightId.trim())
            .map((x) => ({
              highlightId: x.highlightId!.trim(),
              ...(x.preview ? { preview: String(x.preview).trim() } : {}),
              ...(x.appendComment ? { appendComment: String(x.appendComment).trim() } : {}),
              ...(Array.isArray(x.addTags) ? { addTags: x.addTags.map((t) => String(t).trim()).filter(Boolean) } : {}),
            }))
          const todoCandidates = parseJsonArray<NoteOrganizeTodoItem>(args.todoCandidatesJson).filter(
            (x) => typeof x?.title === 'string' && x.title.trim(),
          )

          const defaultOrgTag = translate(loc, 'host.tools.orgProposeTagDefault')
          const proposal = {
            id: `orgprop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            title:
              args.title.trim() ||
              (archive
                ? translate(loc, 'host.tools.orgProposeTitleWithArchive', { title: archive.title })
                : translate(loc, 'host.tools.orgProposeTitleDefault')),
            ...(archive ? { archiveId: archive.id, archiveTitle: archive.title } : args.archiveId ? { archiveId: args.archiveId } : {}),
            modeId: mode.id,
            modeTitle: mode.title,
            summary: args.summary.trim(),
            visualLayoutId: args.visualLayoutId ?? settings.defaultVisualLayout,
            ...(cleanWidget
              ? {
                  visualEssence: {
                    title:
                      args.visualTitle?.trim() ||
                      (archive
                        ? translate(loc, 'host.tools.orgProposeVisualTitleWithArchive', { title: archive.title })
                        : args.title.trim()),
                    ...(args.visualSummary?.trim() ? { summary: args.visualSummary.trim() } : {}),
                    widgetCode: cleanWidget,
                    tags: [defaultOrgTag, mode.shortLabel],
                  },
                }
              : {}),
            ...(args.markdownContent?.trim()
              ? {
                  markdownDoc: {
                    title:
                      args.markdownTitle?.trim() ||
                      (archive
                        ? translate(loc, 'host.tools.orgProposeTitleWithArchive', { title: archive.title })
                        : args.title.trim()),
                    content: args.markdownContent.trim(),
                    tags: [defaultOrgTag, mode.shortLabel],
                  },
                }
              : {}),
            cleanCandidates,
            enrichCandidates,
            todoCandidates,
            ...(args.mindMapRootJson?.trim()
              ? {
                  mindMap: {
                    title:
                      args.mindMapTitle?.trim() ||
                      (archive
                        ? translate(loc, 'host.tools.orgProposeMindMapTitleWithArchive', { title: archive.title })
                        : args.title.trim()),
                    rootJson: args.mindMapRootJson.trim(),
                  },
                }
              : {}),
            defaultTargets: settings.defaultTargets,
            createdAt: Date.now(),
          }
          return proposal as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 12. rs_apply_note_organization (Atomic persistence after explicit user confirmation)
  disposers.push(
    register(
      defineTool({
        name: 'rs_apply_note_organization',
        description:
          'Atomically persist user-confirmed note organization outputs: save Visual Essence Board to Visual Canvas (`kind: "essence"`), mount Markdown Essence Doc under `.reading-space/essence-notes/{archiveId}.md`, optionally clean confirmed noise cards (requires `confirmCleanHighlights: true`), append doodle transcription comments/tags, create reading todos, and/or sync MindMap.',
        parameters: {
          archiveId: { type: 'string', description: 'Optional target book archiveId.' },
          visualTitle: { type: 'string', description: 'Title for the Visual Essence Board.' },
          visualSummary: { type: 'string', description: 'Summary caption for the Visual Essence Board.' },
          visualWidgetCode: { type: 'string', description: 'Self-contained inline SVG/HTML+CSS widget code (no <script>).' },
          visualLayoutId: { type: 'string', enum: ESSENCE_VISUAL_LAYOUTS.map((l) => l.id) },
          markdownTitle: { type: 'string', description: 'Title for the Markdown Essence Doc.' },
          markdownContent: { type: 'string', description: 'Full structured Markdown Essence Doc content.' },
          confirmCleanHighlights: {
            type: 'boolean',
            description: 'MUST be explicitly true ONLY after the user confirmed deleting the listed noise highlight cards.',
          },
          cleanHighlightIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Confirmed noise highlight IDs to remove from standalone ReadingSpace library.',
          },
          enrichHighlightsJson: {
            type: 'string',
            description: 'Optional JSON array of NoteOrganizeEnrichPatch: [{"highlightId":"...","appendComment":"...","addTags":["..."]}].',
          },
          todosJson: {
            type: 'string',
            description: 'Optional JSON array of NoteOrganizeTodoItem: [{"title":"...","content":"...","priority":"medium"}].',
          },
          mindMapTitle: { type: 'string', description: 'Optional MindMap title.' },
          mindMapRootJson: { type: 'string', description: 'Optional MindMap rootJson.' },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              cleanedHighlightIds: { type: 'array', items: { type: 'string' }, required: true },
              enrichedHighlightIds: { type: 'array', items: { type: 'string' }, required: true },
              createdTodoIds: { type: 'array', items: { type: 'string' }, required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceReply: true,
            archiveId: v.archiveId,
            visualChart: v.visualChart,
            essenceDoc: v.essenceDoc,
            cleanedCount: Array.isArray(v.cleanedHighlightIds) ? v.cleanedHighlightIds.length : 0,
            enrichedCount: Array.isArray(v.enrichedHighlightIds) ? v.enrichedHighlightIds.length : 0,
            todoCount: Array.isArray(v.createdTodoIds) ? v.createdTodoIds.length : 0,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => {
            const loc = toolLocale()
            const parts: string[] = [translate(loc, 'host.tools.orgApplyHeading')]
            const vc = v.visualChart as { id: string; title: string } | undefined
            const ed = v.essenceDoc as { essenceDocPath?: string; standaloneArchiveId?: string; title: string } | undefined
            const mm = v.mindMap as { id: string; title: string } | undefined
            const cleaned = (v.cleanedHighlightIds as string[] | undefined) ?? []
            const enriched = (v.enrichedHighlightIds as string[] | undefined) ?? []
            const todos = (v.createdTodoIds as string[] | undefined) ?? []
            const skipped = (v.skippedReasons as string[] | undefined) ?? []
            if (vc) parts.push(translate(loc, 'host.tools.orgApplyVisualLine', { title: vc.title, id: vc.id }))
            if (ed) {
              parts.push(
                ed.essenceDocPath
                  ? translate(loc, 'host.tools.orgApplyDocAttachedLine', { title: ed.title, path: ed.essenceDocPath })
                  : translate(loc, 'host.tools.orgApplyDocStandaloneLine', {
                      title: ed.title,
                      id: String(ed.standaloneArchiveId ?? ''),
                    }),
              )
            }
            if (cleaned.length > 0) parts.push(translate(loc, 'host.tools.orgApplyCleanedLine', { count: cleaned.length }))
            if (enriched.length > 0) parts.push(translate(loc, 'host.tools.orgApplyEnrichedLine', { count: enriched.length }))
            if (todos.length > 0) parts.push(translate(loc, 'host.tools.orgApplyTodosLine', { count: todos.length }))
            if (mm) parts.push(translate(loc, 'host.tools.orgApplyMindMapLine', { title: mm.title, id: mm.id }))
            for (const s of skipped) parts.push(translate(loc, 'host.tools.orgApplySkippedLine', { reason: s }))
            return [{ type: 'text', text: parts.join('\n') }]
          },
        },
        execute: async (
          args: {
            archiveId?: string
            visualTitle?: string
            visualSummary?: string
            visualWidgetCode?: string
            visualLayoutId?: EssenceVisualLayoutId
            markdownTitle?: string
            markdownContent?: string
            confirmCleanHighlights?: boolean
            cleanHighlightIds?: string[]
            enrichHighlightsJson?: string
            todosJson?: string
            mindMapTitle?: string
            mindMapRootJson?: string
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const parseArr = <T,>(raw: string | undefined): T[] => {
            if (!raw?.trim()) return []
            try {
              const parsed = JSON.parse(raw)
              return Array.isArray(parsed) ? (parsed as T[]) : []
            } catch {
              return []
            }
          }
          const loc = toolLocale()
          const applied = await applyNoteOrganization(configMgr.getStore(), {
            archiveId: args.archiveId,
            ...(args.visualWidgetCode?.trim()
              ? {
                  visualEssence: {
                    title: args.visualTitle?.trim() || translate(loc, 'host.tools.orgApplyDefaultVisualTitle'),
                    summary: args.visualSummary,
                    widgetCode: args.visualWidgetCode,
                    layoutId: args.visualLayoutId,
                  },
                }
              : {}),
            ...(args.markdownContent?.trim()
              ? {
                  markdownDoc: {
                    title: args.markdownTitle,
                    content: args.markdownContent,
                  },
                }
              : {}),
            confirmCleanHighlights: args.confirmCleanHighlights,
            cleanHighlightIds: args.cleanHighlightIds,
            enrichHighlights: parseArr<NoteOrganizeEnrichPatch>(args.enrichHighlightsJson),
            todos: parseArr<NoteOrganizeTodoItem>(args.todosJson),
            ...(args.mindMapRootJson?.trim()
              ? {
                  mindMap: {
                    title: args.mindMapTitle?.trim() || translate(loc, 'host.tools.orgApplyDefaultMindMapTitle'),
                    rootJson: args.mindMapRootJson,
                  },
                }
              : {}),
          })
          return applied as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  const parseConfigPatchFromArgs = (args: {
    presetId?: AnnotationSymbolPresetId
    symbolsJson?: string
    upsertSymbolsJson?: string
    removeSymbolIds?: string[]
    judgmentRules?: string
    defaultModeId?: string
    defaultVisualLayout?: EssenceVisualLayoutId
    saveBehavior?: NoteOrganizeSaveBehavior
    defaultTargets?: NoteOrganizeOutputTarget[]
    upsertModesJson?: string
  }): NoteOrganizerConfigPatch => {
    const parseArr = <T,>(raw: string | undefined): T[] | undefined => {
      if (!raw?.trim()) return undefined
      try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? (parsed as T[]) : undefined
      } catch {
        return undefined
      }
    }
    return {
      ...(args.presetId ? { presetId: args.presetId } : {}),
      ...(args.symbolsJson ? { symbols: parseArr<AnnotationSymbolRule>(args.symbolsJson) } : {}),
      ...(args.upsertSymbolsJson
        ? { upsertSymbols: parseArr<Partial<AnnotationSymbolRule> & { symbol: string; label: string }>(args.upsertSymbolsJson) }
        : {}),
      ...(Array.isArray(args.removeSymbolIds) && args.removeSymbolIds.length > 0
        ? { removeSymbolIds: args.removeSymbolIds }
        : {}),
      ...(args.judgmentRules?.trim() ? { judgmentRules: args.judgmentRules.trim() } : {}),
      ...(args.defaultModeId?.trim() ? { defaultModeId: args.defaultModeId.trim() } : {}),
      ...(args.defaultVisualLayout ? { defaultVisualLayout: args.defaultVisualLayout } : {}),
      ...(args.saveBehavior ? { saveBehavior: args.saveBehavior } : {}),
      ...(Array.isArray(args.defaultTargets) && args.defaultTargets.length > 0 ? { defaultTargets: args.defaultTargets } : {}),
      ...(args.upsertModesJson
        ? {
            upsertModes: parseArr<Partial<NoteOrganizeModePreset> & { id?: string; title: string; skillTemplate: string }>(
              args.upsertModesJson,
            ),
          }
        : {}),
    }
  }

  const configPatchParameters = {
    presetId: {
      type: 'string' as const,
      enum: ANNOTATION_SYMBOL_PRESETS.map((p) => p.id),
      description: 'Optional built-in symbol preset example to switch to: ebook-minimal (4 items), paper-general (6 items), or academic-6 (6 items).',
    },
    symbolsJson: {
      type: 'string' as const,
      description: 'Optional JSON array replacing the full symbol list: [{"id":"...","symbol":"★","category":"margin","label":"Key Concept","scopeRule":"...","actionPrompt":"...","enabled":true}].',
    },
    upsertSymbolsJson: {
      type: 'string' as const,
      description: 'Optional JSON array to add or update specific symbols incrementally without replacing the rest.',
    },
    removeSymbolIds: {
      type: 'array' as const,
      items: { type: 'string' as const },
      description: 'Optional symbol IDs to remove.',
    },
    judgmentRules: {
      type: 'string' as const,
      description: 'Optional updated general judgment rules text.',
    },
    defaultModeId: {
      type: 'string' as const,
      description: 'Optional default organize mode ID (symbol-structured | clean-and-enrich | insight-synthesis | one-page-brief | custom id).',
    },
    defaultVisualLayout: {
      type: 'string' as const,
      enum: ESSENCE_VISUAL_LAYOUTS.map((l) => l.id),
      description: 'Optional default visual note board layout ID.',
    },
    saveBehavior: {
      type: 'string' as const,
      enum: ['ask-every-time', 'use-default-targets'],
      description: 'Optional save confirmation preference.',
    },
    defaultTargets: {
      type: 'array' as const,
      items: { type: 'string' as const, enum: NOTE_ORGANIZE_OUTPUT_TARGETS.map((t) => t.id) },
      description: 'Optional default save targets.',
    },
    upsertModesJson: {
      type: 'string' as const,
      description: 'Optional JSON array to update or add organize modes: [{"id":"...","title":"...","shortLabel":"...","description":"...","skillTemplate":"..."}].',
    },
  }

  // 13. rs_propose_note_organizer_config (Interactive AI Configuration Preview & Apply Card in Chat)
  disposers.push(
    register(
      defineTool({
        name: 'rs_propose_note_organizer_config',
        description:
          'Render an interactive AI Note Organizer Configuration Preview & Apply Card at the end of the chat reply after asking the user about their reading habits. Shows a clear diff of proposed symbol presets, custom symbols, organizing mode, and visual layout so the user can apply changes with one click without restarting DSH.',
        parameters: {
          title: {
            type: 'string',
            description: 'Short card title (defaults to "AI Note Organizer Config Proposal").',
          },
          summary: {
            type: 'string',
            required: true,
            description: 'One-sentence summary of the customized configuration.',
          },
          reasoning: {
            type: 'string',
            description: 'Brief explanation of why this setup fits the user’s reading workflow.',
          },
          ...configPatchParameters,
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              id: { type: 'string', required: true },
              title: { type: 'string', required: true },
              summary: { type: 'string', required: true },
              diffItems: { type: 'array', items: { type: 'string' }, required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceNoteOrganizerConfigProposal: v,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => {
            const loc = toolLocale()
            const diffs = Array.isArray(v.diffItems) ? (v.diffItems as string[]) : []
            const diffsSection = diffs.length
              ? translate(loc, 'host.tools.orgConfigProposeDiffsSection', {
                  lines: diffs.map((d) => `- ${d}`).join('\n'),
                })
              : ''
            return [
              {
                type: 'text',
                text: translate(loc, 'host.tools.orgConfigProposeRender', {
                  summary: String(v.summary),
                  diffsSection,
                }),
              },
            ]
          },
        },
        execute: async (
          args: {
            title?: string
            summary: string
            reasoning?: string
            presetId?: AnnotationSymbolPresetId
            symbolsJson?: string
            upsertSymbolsJson?: string
            removeSymbolIds?: string[]
            judgmentRules?: string
            defaultModeId?: string
            defaultVisualLayout?: EssenceVisualLayoutId
            saveBehavior?: NoteOrganizeSaveBehavior
            defaultTargets?: NoteOrganizeOutputTarget[]
            upsertModesJson?: string
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const loc = toolLocale()
          const patch = parseConfigPatchFromArgs(args)
          const { nextSettings, diffItems } = applyNoteOrganizerConfigPatch(configMgr.getConfig().noteOrganizer, patch)
          const proposal = {
            id: `orgcfg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            title: args.title?.trim() || translate(loc, 'host.tools.orgConfigProposeDefaultTitle'),
            summary: args.summary.trim(),
            ...(args.reasoning?.trim() ? { reasoning: args.reasoning.trim() } : {}),
            patch,
            nextSettings,
            diffItems,
            createdAt: Date.now(),
          }
          return proposal as unknown as Record<string, unknown>
        },
      }),
    ),
  )

  // 14. rs_update_note_organizer_config (Direct persistence after explicit user confirmation)
  disposers.push(
    register(
      defineTool({
        name: 'rs_update_note_organizer_config',
        description:
          'Apply user-confirmed updates to ReadingSpace AI Note Organizer settings (symbol presets, add/edit/remove symbols, organizing mode templates, default visual layout) and hot-reload the dynamic readingspace-note-organizer skill immediately without restarting DSH.',
        parameters: {
          ...configPatchParameters,
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              updated: { type: 'boolean', required: true },
              enabledSymbolCount: { type: 'number', required: true },
              defaultModeId: { type: 'string', required: true },
              defaultVisualLayout: { type: 'string', required: true },
              diffItems: { type: 'array', items: { type: 'string' }, required: true },
            },
          },
          presentationMeta: (_args: unknown, v: Record<string, unknown>) => ({
            readingSpaceReply: true,
            updated: v.updated,
            diffItems: v.diffItems,
          }),
          render: (_args: unknown, v: Record<string, unknown>): ContentTextBlock[] => {
            const diffs = Array.isArray(v.diffItems) ? (v.diffItems as string[]) : []
            return [
              {
                type: 'text',
                text: translate(toolLocale(), 'host.tools.orgConfigUpdateRender', {
                  lines: diffs.map((d) => `- ${d}`).join('\n'),
                }),
              },
            ]
          },
        },
        execute: async (
          args: {
            presetId?: AnnotationSymbolPresetId
            symbolsJson?: string
            upsertSymbolsJson?: string
            removeSymbolIds?: string[]
            judgmentRules?: string
            defaultModeId?: string
            defaultVisualLayout?: EssenceVisualLayoutId
            saveBehavior?: NoteOrganizeSaveBehavior
            defaultTargets?: NoteOrganizeOutputTarget[]
            upsertModesJson?: string
          },
          exec: ToolRunContext,
        ) => {
          exec.signal.throwIfAborted()
          const patch = parseConfigPatchFromArgs(args)
          const { nextSettings, diffItems } = applyNoteOrganizerConfigPatch(configMgr.getConfig().noteOrganizer, patch)
          await configMgr.update({ noteOrganizer: nextSettings })
          onSystemPromptChange?.()
          return {
            updated: true,
            enabledSymbolCount: nextSettings.symbols.filter((s) => s.enabled !== false).length,
            defaultModeId: nextSettings.defaultModeId,
            defaultVisualLayout: nextSettings.defaultVisualLayout,
            diffItems,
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
