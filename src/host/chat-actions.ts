import { createHash, randomUUID } from 'node:crypto'
import { link, readFile, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { isChatActionId, isChatActionKind, MAX_CHAT_PDF_BYTES, parseChatReminderDate, type ChatAction, type ChatActionRequest } from '../core/chat-actions.ts'
import { getChatMenuTurn } from '../core/chat-shortcuts.ts'
import { atomicWriteUtf8 } from '../core/vault-store.ts'
import { translate, type LocaleId } from '../i18n/engine.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'

interface FileAttachment {
  attachmentId: string
  name: string
  bytes: number
}

interface SessionEvent {
  type: string
  seq?: number
  data: {
    callId?: unknown
    source?: { kind?: string; readingSpaceMenuTurn?: unknown }
    content?: readonly { type: string; attachment?: FileAttachment }[]
  }
}

export interface ChatSessionQuery {
  observeSession(sessionId: string, options: { signal: AbortSignal; projectionMode: 'none' }): Promise<{
    events: readonly SessionEvent[]
    [Symbol.dispose](): void
  }>
}

export interface ChatAttachmentReader {
  readFileStream(ref: FileAttachment, signal?: AbortSignal): AsyncIterable<Uint8Array>
}

interface StoredChatAction {
  action: ChatAction
  files?: FileAttachment[]
  library: string
}

interface PickedPdf {
  name: string
  bytes?: number
  data: AsyncIterable<Uint8Array>
}

export function getCurrentTurnPdfs(events: readonly SessionEvent[], callId: string): FileAttachment[] {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]
    if (event.type === 'turn/end') return []
    if (event.type === 'tool/call' && event.data.callId === callId) return getPdfsBefore(events, index)
  }
  return []
}

function getPdfsBefore(events: readonly SessionEvent[], beforeIndex: number): FileAttachment[] {
  const files: FileAttachment[] = []
  for (let index = beforeIndex - 1; index >= 0; index--) {
    const event = events[index]
    if (event.type === 'turn/start' || event.type === 'turn/end') break
    if (event.type !== 'user/message' || event.data.source?.kind !== 'user') continue
    for (const block of event.data.content ?? []) {
      const file = block.attachment
      if (block.type === 'file' && file && typeof file.attachmentId === 'string' &&
        typeof file.name === 'string' && /\.pdf$/i.test(file.name) &&
        Number.isSafeInteger(file.bytes) && file.bytes > 0 &&
        !files.some((entry) => entry.attachmentId === file.attachmentId && entry.name === file.name)) {
        files.push({ attachmentId: file.attachmentId, name: file.name, bytes: file.bytes })
      }
    }
  }
  return files
}

export class ReadingSpaceChatActions {
  sessionQuery?: ChatSessionQuery
  attachments?: ChatAttachmentReader
  private writes = Promise.resolve()
  private readonly config: ReadingSpaceConfigManager

  constructor(config: ReadingSpaceConfigManager) {
    this.config = config
  }

  private requirePanel(locale: LocaleId = 'zh-CN'): void {
    if (!this.config.getChatIntegration().panelsEnabled) {
      throw Object.assign(new Error(translate(locale, 'host.chatActions.panelsDisabled')), { statusCode: 403 })
    }
  }

  private recordPath(id: unknown, locale: LocaleId = 'zh-CN'): string {
    if (!isChatActionId(id)) throw new Error(translate(locale, 'host.chatActions.invalidActionId'))
    const store = this.config.getStandaloneStore()
    return join(store.getLibraryPath(locale), '.reading-space', 'metadata', 'chat-actions', `${id}.json`)
  }

  private async read(id: unknown, locale: LocaleId = 'zh-CN'): Promise<StoredChatAction> {
    const raw = await readFile(this.recordPath(id, locale), 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') throw new Error(translate(locale, 'host.chatActions.actionUnavailable'))
      throw err
    })
    const record = JSON.parse(raw) as StoredChatAction
    if (record.library !== this.config.getStore().getLibraryPath(locale)) {
      throw new Error(translate(locale, 'host.chatActions.actionOtherLibrary'))
    }
    return record
  }

  async get(id: unknown, locale: LocaleId = 'zh-CN'): Promise<ChatAction> {
    this.requirePanel(locale)
    const { action } = await this.read(id, locale)
    if (action.kind === 'reading_reminder' && action.result) {
      const note = await this.config.getStore().readQuickNote(action.result.noteId)
      if (note?.dueAt && note.linkedArchiveId) {
        return {
          ...action,
          result: {
            ...action.result,
            title: note.title,
            dueAt: note.dueAt,
            archiveId: note.linkedArchiveId,
            recurrence: note.recurrence ?? 'none',
          },
        }
      }
    }
    return action
  }

  async prepare(
    request: ChatActionRequest,
    sessionId: string,
    callId: string,
    signal: AbortSignal,
    locale: LocaleId = 'zh-CN',
  ): Promise<ChatAction> {
    this.requirePanel(locale)
    let files: FileAttachment[] = []
    if (request.kind === 'import_pdf' && this.config.isStandaloneMode() && this.sessionQuery && this.attachments) {
      const observation = await this.sessionQuery.observeSession(sessionId, { signal, projectionMode: 'none' })
      try {
        files = getCurrentTurnPdfs(observation.events, callId)
      } finally {
        observation[Symbol.dispose]()
      }
    }
    return this.createAction(request, signal, files, undefined, locale)
  }

  async prepareFromMenu(
    payload: Record<string, unknown>,
    signal: AbortSignal,
    locale: LocaleId = 'zh-CN',
  ): Promise<ChatAction> {
    this.requirePanel(locale)
    const { kind, sessionId, menuSeq } = payload
    if (!isChatActionKind(kind) || typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > 200 ||
      typeof menuSeq !== 'number' || !Number.isSafeInteger(menuSeq) || menuSeq < 0) {
      throw new Error(translate(locale, 'host.chatActions.invalidMenuRequest'))
    }
    if (!this.sessionQuery) throw new Error(translate(locale, 'host.chatActions.sessionUnavailable'))
    const observation = await this.sessionQuery.observeSession(sessionId, { signal, projectionMode: 'none' })
    let files: FileAttachment[] = []
    try {
      const index = observation.events.findIndex((event) => event.seq === menuSeq && event.type === 'user/message' && getChatMenuTurn(event.data.source) !== undefined)
      if (index < 0) throw new Error(translate(locale, 'host.chatActions.menuUnavailable'))
      if (kind === 'import_pdf' && this.attachments) files = getPdfsBefore(observation.events, index)
    } finally {
      observation[Symbol.dispose]()
    }
    signal.throwIfAborted()
    const id = createHash('sha256').update(JSON.stringify([this.config.getStore().getLibraryPath(locale), sessionId, menuSeq, kind])).digest('hex').slice(0, 32)
    const exists = await stat(this.recordPath(id, locale)).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return false
      throw error
    })
    if (exists) return this.get(id, locale)
    return this.createAction({ kind, latestBatch: kind === 'collect_excerpts' }, signal, files, id, locale)
  }

  private async createAction(
    request: ChatActionRequest,
    signal: AbortSignal,
    files: FileAttachment[],
    menuId?: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<ChatAction> {
    signal.throwIfAborted()
    const id = menuId ?? randomUUID().replaceAll('-', '')
    const store = this.config.getStore()
    const recordPath = this.recordPath(id, locale)
    const title = request.title?.trim().slice(0, 160) ?? ''
    const query = request.query?.trim().slice(0, 200) || undefined
    let action: ChatAction
    if (request.kind === 'import_pdf') {
      if (!this.config.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.chatActions.switchStandaloneForAttachment'))
      }
      action = { id, kind: request.kind, title, files: files.map(({ name, bytes }) => ({ name, bytes })) }
    } else if (request.kind === 'collect_excerpts') {
      const cards = await store.getAllHighlights({ query, archiveId: request.archiveId })
      if (!cards.length) throw new Error(translate(locale, 'host.chatActions.noMatchingExcerpts'))
      const latest = cards[0].updated || cards[0].created
      const batch = cards.filter((card) => (card.updated || card.created) === latest)
      // space-seed: existing cards record save timestamps, not batch IDs. Explicit
      // batch requests group by that timestamp; simultaneous independent saves can tie.
      const showBatch = request.latestBatch === true || (!query && !request.archiveId && batch.length > 1)
      const matching = showBatch ? batch : cards
      action = {
        id,
        kind: request.kind,
        matchedCount: matching.length,
        excerpts: matching.slice(0, showBatch ? 50 : 20).map((card) => {
          const source =
            card.sourceTitle || basename(card.filePath) || translate(locale, 'host.chatActions.excerptDefaultSource')
          const page = card.pageNumber ?? card.meta?.pageStart
          const location =
            card.meta?.chapterTitle ||
            (page && page > 0 ? translate(locale, 'host.chatActions.pageNumber', { page }) : '')
          return {
            id: card.id,
            quote: card.content.length > 600 ? `${card.content.slice(0, 600)}…` : card.content,
            source: location ? `${source} · ${location}` : source,
            origin: {
              target: card.archiveId || card.filePath,
              quote: card.content.slice(0, 600),
              ...(card.archiveId && page ? { pageNumber: page } : {}),
            },
          }
        }),
      }
    } else if (request.kind === 'reading_reminder') {
      const matching = await store.listArchives(query ? { query } : undefined)
      const recent = request.archiveId && query ? await store.listArchives() : matching
      const preferred = request.archiveId ? recent.find((archive) => archive.id === request.archiveId) : undefined
      if (request.archiveId && !preferred) throw new Error(translate(locale, 'host.chatActions.archiveNotFound'))
      const candidates = preferred ? [preferred, ...matching, ...(query ? recent : [])] : matching
      const unique = new Map(candidates.map((archive) => [archive.id, archive]))
      const archives = Array.from(unique.values()).slice(0, 8).map(({ id, title }) => ({ id, title }))
      if (!archives.length) throw new Error(translate(locale, 'host.chatActions.noLinkableArchives'))
      action = {
        id, kind: request.kind, archives, title, dueAt: parseChatReminderDate(request, Date.now()),
        preferredArchiveId: preferred?.id,
        ...(menuId ? { searchableArchives: true } : {}),
      }
    } else {
      throw new Error(translate(locale, 'host.chatActions.unsupportedActionKind'))
    }
    signal.throwIfAborted()
    const record = JSON.stringify({ action, files, library: store.getLibraryPath(locale) })
    if (!menuId) {
      await atomicWriteUtf8(recordPath, record)
      return action
    }
    // Publish a complete record without replacing a concurrent preparation or a saved result.
    const temporary = `${recordPath}.${randomUUID()}`
    await atomicWriteUtf8(temporary, record)
    try {
      await link(temporary, recordPath)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      return this.get(id, locale)
    } finally {
      await rm(temporary, { force: true })
    }
    return action
  }

  async apply(
    id: unknown,
    submission: Record<string, unknown>,
    signal: AbortSignal,
    pickedPdf?: PickedPdf,
    locale: LocaleId = 'zh-CN',
  ): Promise<ChatAction> {
    this.requirePanel(locale)
    const pending = this.writes.then(() => this.applyAction(id, submission, signal, pickedPdf, locale))
    this.writes = pending.then(() => {}, () => {})
    return pending
  }

  private async applyAction(
    id: unknown,
    submission: Record<string, unknown>,
    signal: AbortSignal,
    pickedPdf?: PickedPdf,
    locale: LocaleId = 'zh-CN',
  ): Promise<ChatAction> {
    signal.throwIfAborted()
    const path = this.recordPath(id, locale)
    const { action, files, library } = await this.read(id, locale)
    if (submission.kind !== action.kind) throw new Error(translate(locale, 'host.chatActions.kindMismatch'))
    const store = this.config.getStore()
    const title = typeof submission.title === 'string' ? submission.title.trim().slice(0, 160) : ''
    if (action.kind === 'import_pdf') {
      if (action.result) return action
      if (!this.config.isStandaloneMode()) {
        throw new Error(translate(locale, 'host.chatActions.switchStandaloneForAttachment'))
      }
      const fileIndex = submission.fileIndex
      const file = typeof fileIndex === 'number' && Number.isInteger(fileIndex) ? files?.[fileIndex] : undefined
      const source = pickedPdf ?? (file && this.attachments ? {
        ...file,
        data: this.attachments.readFileStream(file, signal),
      } : undefined)
      if (!source || !title || !/^[^/\\\x00-\x1f]{1,255}\.pdf$/i.test(source.name)) {
        throw new Error(translate(locale, 'host.chatActions.selectPdfAndTitle'))
      }
      // space-seed: bound the buffer used by the Vault's existing binary importer.
      // Attachments above this size can use the workbench import until the Vault accepts streaming input.
      const tooLarge = () =>
        Object.assign(new Error(translate(locale, 'host.chatActions.pdfTooLarge')), {
          statusCode: 413,
          errorCode: 'import_failed' as const,
        })
      const expected = source.bytes
      if (expected !== undefined && (!Number.isSafeInteger(expected) || expected <= 0)) {
        throw new Error(translate(locale, 'host.chatActions.pdfEmptyOrInvalidSize'))
      }
      if (expected !== undefined && expected > MAX_CHAT_PDF_BYTES) throw tooLarge()
      const chunks: Uint8Array[] = []
      let total = 0
      for await (const chunk of source.data) {
        signal.throwIfAborted()
        total += chunk.byteLength
        if (total > MAX_CHAT_PDF_BYTES) throw tooLarge()
        if (expected !== undefined && total > expected) {
          throw new Error(translate(locale, 'host.chatActions.pdfSizeMismatch'))
        }
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks, total)
      if ((expected !== undefined && total !== expected) || !bytes.subarray(0, 1024).includes('%PDF-')) {
        throw new Error(translate(locale, 'host.chatActions.selectValidPdf'))
      }
      const existing = await store.findMatchingPdf(bytes)
      signal.throwIfAborted()
      const tags = Array.isArray(submission.tags)
        ? submission.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 20).map((tag) => tag.slice(0, 80))
        : []
      const archive = existing ?? await store.importBinaryArchive(
        { fileName: source.name, bytes, title, tags: [translate(locale, 'host.chatActions.tagChatImport'), 'PDF', ...tags] },
        { preserveExistingPdf: true, locale },
      )
      action.result = { archiveId: archive.id, title: archive.title, existing: existing !== undefined }
    } else if (action.kind === 'collect_excerpts') {
      if (action.result) return action
      const ids: string[] = Array.isArray(submission.selectedIds) ? [...new Set(submission.selectedIds)] : []
      if (!ids.length || ids.some((id) => !action.excerpts.some((item) => item.id === id))) {
        throw new Error(translate(locale, 'host.chatActions.selectExcerptsInReply'))
      }
      const cards = (await store.getAllHighlights()).filter((card) => ids.includes(card.id))
      if (cards.length !== ids.length) throw new Error(translate(locale, 'host.chatActions.someExcerptsDeleted'))
      if (submission.target === 'mindmap') {
        if (!this.config.isStandaloneMode()) {
          throw new Error(translate(locale, 'host.chatActions.switchStandaloneForMindMap'))
        }
        const mapId = 'mind-chat-' + action.id
        const prior = (await store.listMindMaps()).find((doc) => doc.id === mapId)
        const grouped = new Map<string, typeof cards>()
        for (const card of cards) {
          const key = card.archiveId || card.filePath
          const group = grouped.get(key) ?? []
          group.push(card)
          grouped.set(key, group)
        }
        const rootTitle =
          grouped.size === 1 && cards[0].sourceTitle
            ? translate(locale, 'host.chatActions.singleBookExcerptsTitle', { sourceTitle: cards[0].sourceTitle })
            : translate(locale, 'host.chatActions.defaultExcerptsMindMapTitle')
        signal.throwIfAborted()
        const doc = prior ?? await store.saveMindMap({
          id: mapId,
          title: rootTitle,
          root: {
            id: 'root',
            text: rootTitle,
            children: [...grouped.values()].map((group, index) => {
              const chapters = new Map<string, typeof cards>()
              for (const card of group) {
                const title = card.meta?.chapterTitle || translate(locale, 'host.chatActions.defaultExcerptSection')
                const section = chapters.get(title) ?? []
                section.push(card)
                chapters.set(title, section)
              }
              return {
                id: 'book-' + index,
                text:
                  group[0].sourceTitle ||
                  basename(group[0].filePath) ||
                  translate(locale, 'host.chatActions.defaultDocumentNode'),
                linkedArchiveId: group[0].archiveId,
                children: [...chapters.entries()].map(([chapter, entries], i) => ({
                  id: 'chapter-' + index + '-' + i,
                  text: chapter,
                  children: entries.map((card) => ({
                    id: 'excerpt-' + card.id,
                    text: card.cardTitle || card.content.slice(0, 140),
                    linkedHighlightId: card.id,
                    children: [],
                  })),
                })),
              }
            }),
          },
        }, locale)
        action.result = { selectedIds: ids, count: ids.length, mindMap: { id: doc.id, title: doc.title } }
        await atomicWriteUtf8(path, JSON.stringify({ action, files, library }))
        return action
      }
      const staged = new Set((await store.listSynapsePrompts()).map(({ id }) => id))
      for (const card of cards) {
        signal.throwIfAborted()
        const itemId = `syn-chat-${action.id}-${card.id}`
        if (staged.has(itemId)) continue
        await store.upsertSynapsePrompt({
          id: itemId,
          title: card.cardTitle,
          content: card.content,
          ...(card.sourceTitle ? { sourceTitle: card.sourceTitle } : {}),
          sourceRef: `highlight:${card.id}`,
          tags: card.tags,
        }, locale)
      }
      action.result = { selectedIds: ids, count: ids.length }
    } else {
      let target = action.archives.find((archive) => archive.id === submission.archiveId)
      if (!target && action.searchableArchives && typeof submission.archiveId === 'string') {
        const { archive } = await store.resolveArchiveFile(submission.archiveId)
        if (archive?.id === submission.archiveId) {
          target = { id: archive.id, title: archive.title }
          action.archives.push(target)
        }
      }
      const dueAt = submission.dueAt
      if (!target || !title || typeof dueAt !== 'number' || !Number.isSafeInteger(dueAt) ||
        dueAt <= Date.now() || dueAt > 8.64e15) {
        throw new Error(translate(locale, 'host.chatActions.selectReminderFields'))
      }
      await store.resolveArchiveFile(target.id)
      signal.throwIfAborted()
      const recurrence = submission.recurrence === 'daily' || submission.recurrence === 'weekly'
        ? submission.recurrence
        : 'none'
      const noteId = `qn-chat-${action.id}`
      const prior = await store.readQuickNote(noteId)
      await store.upsertQuickNote({
        clientNoteId: noteId,
        kind: 'todo',
        linkedArchiveId: target.id,
        title,
        content: prior && prior.content !== prior.title ? prior.content : title,
        tags: prior?.tags ?? [],
        completed: false,
        dueAt,
        recurrence,
        remindedAt: null,
      })
      action.result = { noteId, title, archiveId: target.id, dueAt, recurrence }
    }
    await atomicWriteUtf8(path, JSON.stringify({ action, files, library }))
    return action
  }
}
