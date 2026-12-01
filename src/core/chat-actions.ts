import type { TodoRecurrenceRule } from './types.ts'

export const CHAT_ACTIONS = ['import_pdf', 'collect_excerpts', 'reading_reminder'] as const
export const MAX_CHAT_PDF_BYTES = 128 * 1024 * 1024

export type ChatActionKind = (typeof CHAT_ACTIONS)[number]

export function isChatActionKind(value: unknown): value is ChatActionKind {
  return CHAT_ACTIONS.some((kind) => kind === value)
}

export interface ChatActionRequest {
  kind: ChatActionKind
  query?: string
  archiveId?: string
  latestBatch?: boolean
  title?: string
  due?: string
  delayMinutes?: number
}

export interface ChatPdfFile {
  name: string
  bytes: number
}

export interface ChatActionChoice {
  id: string
  title: string
}

export type ChatAction =
  | {
      id: string
      kind: 'import_pdf'
      files: ChatPdfFile[]
      title: string
      result?: { archiveId: string; title: string; existing: boolean }
    }
  | {
      id: string
      kind: 'collect_excerpts'
      excerpts: Array<{
        id: string
        quote: string
        source: string
        origin?: { target: string; quote: string; pageNumber?: number }
      }>
      matchedCount?: number
      result?: { selectedIds: string[]; count: number; mindMap?: { id: string; title: string } }
    }
  | {
      id: string
      kind: 'reading_reminder'
      archives: ChatActionChoice[]
      searchableArchives?: boolean
      preferredArchiveId?: string
      title: string
      dueAt: number | null
      result?: { noteId: string; archiveId: string; title: string; dueAt: number; recurrence: TodoRecurrenceRule }
    }

export type ChatActionSubmission =
  | { kind: 'import_pdf'; fileIndex: number; title: string; tags: string[] }
  | { kind: 'collect_excerpts'; selectedIds: string[]; target?: 'synapse' | 'mindmap' }
  | { kind: 'reading_reminder'; archiveId: string; title: string; dueAt: number; recurrence: TodoRecurrenceRule }

export function isChatActionId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
}

export function parseChatReminderDate(request: Pick<ChatActionRequest, 'due' | 'delayMinutes'>, now: number): number | null {
  const dueAt = typeof request.delayMinutes === 'number' && request.delayMinutes >= 1
    ? now + request.delayMinutes * 60_000
    : typeof request.due === 'string' && /T.+(?:Z|[+-]\d\d:\d\d)$/i.test(request.due)
      ? Date.parse(request.due)
      : NaN
  return Number.isFinite(dueAt) && dueAt > now && dueAt <= 8.64e15 ? dueAt : null
}
