import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from 'node:path'
import {
  SAMPLE_MN_EXPORT,
  SAMPLE_OBSIDIAN_BOOK_NOTE,
  SAMPLE_OBSIDIAN_HIGHLIGHTS,
  SAMPLE_QUICK_NOTE,
  SAMPLE_WEB_CLIP,
} from './seed.ts'
import {
  MARGINNOTE_EXPORT_SCHEMA,
  type BridgeRuntimeStatus,
  type DiscoveredVault,
  type FileMappingData,
  type HighlightSourceKind,
  type HighlightSpaceData,
  type MarginNoteExportPackage,
  type OptimizedComment,
  type OptimizedHighlight,
  type QuickNotePayload,
  type QuickNoteRecord,
  type ReadingSpaceOverview,
  type SynapsePromptItem,
  type VaultNoteSummary,
  type WebPageUpsertPayload,
} from './types.ts'

const STORAGE_DIR = '.reading-space'
const HIGHLIGHTS_SUBDIR = `${STORAGE_DIR}/highlights`
const METADATA_SUBDIR = `${STORAGE_DIR}/metadata`
const FILE_MAPPING_REL = `${METADATA_SUBDIR}/file-mapping.json`
const SYNAPSE_BUFFER_REL = `${STORAGE_DIR}/synapse-buffer.json`
const QUICKNOTE_INDEX_REL = `${METADATA_SUBDIR}/quicknote-index.json`
const MN_MANAGED_START = '<!-- reading-space-mn-export:start -->'
const MN_MANAGED_END = '<!-- reading-space-mn-export:end -->'

/**
 * Exact FNV-1a 32-bit hash matching Obsidian `HighlightSpaceDataManager.hashFilePath`
 * bit-for-bit so `.reading-space/highlights/<hash>_<ts>.json` files are 100% interoperable.
 */
export function hashFilePath(filePath: string): string {
  const input = String(filePath || '')
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

export function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

export function sanitizeFileName(raw: string, fallback = 'Untitled'): string {
  const cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96)
  return cleaned || fallback
}

function normalizeVaultRelPath(relPath: string): string {
  const cleaned = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim()
  const parts = cleaned.split('/').filter((part) => part !== '' && part !== '.')
  if (parts.some((part) => part === '..')) {
    throw new Error(`Unsafe vault-relative path: "${relPath}"`)
  }
  return parts.join('/')
}

async function atomicWriteUtf8(absPath: string, content: string): Promise<void> {
  await mkdir(dirname(absPath), { recursive: true })
  const tmpPath = `${absPath}.tmp.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  await writeFile(tmpPath, content, 'utf8')
  await rename(tmpPath, absPath)
}

function inferHighlightSource(h: OptimizedHighlight): HighlightSourceKind {
  if (h.sourceKind) return h.sourceKind
  if (h.id.startsWith('mn:') || h.filePath.startsWith('marginnote:') || h.filePath.includes('MarginNote')) {
    return 'marginnote'
  }
  if (h.id.startsWith('web:') || h.filePath.startsWith('ReadingSpace/Web/')) {
    return 'web'
  }
  if (h.id.startsWith('dsh:')) {
    return 'dsh'
  }
  return 'obsidian'
}

/**
 * Discover local Obsidian vaults registered on macOS/Linux/Windows + the default DSH standalone vault.
 * Strictly read-only inspection.
 */
export async function discoverLocalVaults(defaultDshVaultPath: string): Promise<DiscoveredVault[]> {
  const results: DiscoveredVault[] = []
  const seen = new Set<string>()

  const pushCandidate = (name: string, rawPath: string, kind: DiscoveredVault['kind']) => {
    const abs = resolve(rawPath)
    if (seen.has(abs)) return
    seen.add(abs)
    const hasReadingSpaceData = existsSync(join(abs, '.reading-space'))
    const hasObsidianPlugin = existsSync(join(abs, '.obsidian', 'plugins', 'reading-space'))
    results.push({
      name,
      path: abs,
      kind: hasReadingSpaceData || hasObsidianPlugin ? 'obsidian-readingspace' : kind,
      hasReadingSpaceData,
      hasObsidianPlugin,
    })
  }

  pushCandidate('DSH 独立阅读空间库 (默认安全沙盒)', defaultDshVaultPath, 'dsh-default')
  if (results[0]) results[0].kind = 'dsh-default'

  const home = homedir()
  const obsidianConfigCandidates = [
    join(home, 'Library', 'Application Support', 'obsidian', 'obsidian.json'),
    join(home, '.config', 'obsidian', 'obsidian.json'),
  ]

  for (const cfgPath of obsidianConfigCandidates) {
    if (!existsSync(cfgPath)) continue
    try {
      const raw = JSON.parse(await readFile(cfgPath, 'utf8')) as {
        vaults?: Record<string, { path?: string }>
      }
      for (const entry of Object.values(raw.vaults ?? {})) {
        if (typeof entry?.path === 'string' && entry.path.trim() !== '' && existsSync(entry.path)) {
          pushCandidate(basename(entry.path), entry.path, 'obsidian-vault')
        }
      }
    } catch {
      // Ignore unreadable obsidian.json
    }
  }

  return results
}

/**
 * Unified ReadingSpace Vault Store.
 * Reads and writes the exact on-disk structures of ReadingSpace Obsidian, Web, and MarginNote.
 */
export class ReadingSpaceVaultStore {
  private vaultRoot: string
  private readonly defaultSeedAllowed: boolean

  constructor(vaultRoot: string, options?: { allowSeedWhenEmpty?: boolean }) {
    this.vaultRoot = resolve(vaultRoot)
    this.defaultSeedAllowed = options?.allowSeedWhenEmpty === true
  }

  getVaultPath(): string {
    return this.vaultRoot
  }

  getVaultName(): string {
    return basename(this.vaultRoot) || 'ReadingSpace'
  }

  private resolveSafe(relPath: string): string {
    const cleanRel = normalizeVaultRelPath(relPath)
    const target = resolve(this.vaultRoot, cleanRel)
    const rel = relative(this.vaultRoot, target)
    if (rel.startsWith('..') || (rel.includes(sep) && normalize(rel).startsWith('..'))) {
      throw new Error(`Path escapes vault root: "${relPath}"`)
    }
    return target
  }

  async initialize(): Promise<void> {
    const isBrandNew = !existsSync(join(this.vaultRoot, STORAGE_DIR))
    await mkdir(join(this.vaultRoot, HIGHLIGHTS_SUBDIR), { recursive: true })
    await mkdir(join(this.vaultRoot, METADATA_SUBDIR), { recursive: true })

    if (isBrandNew && this.defaultSeedAllowed) {
      // Only seed if this is NOT an existing Obsidian vault
      const isObsidianVault = existsSync(join(this.vaultRoot, '.obsidian'))
      if (!isObsidianVault) {
        await this.seedInitialShowcaseData()
      }
    }
  }

  private async seedInitialShowcaseData(): Promise<void> {
    await atomicWriteUtf8(
      this.resolveSafe(SAMPLE_OBSIDIAN_BOOK_NOTE.notePath),
      SAMPLE_OBSIDIAN_BOOK_NOTE.content,
    )
    const now = Date.now()
    for (const item of SAMPLE_OBSIDIAN_HIGHLIGHTS) {
      await this.upsertHighlight({
        id: item.id,
        filePath: item.filePath,
        content: item.content,
        tags: item.tags,
        sourceKind: item.sourceKind,
        sourceTitle: item.sourceTitle,
        created: now - 3600_000,
        updated: now - 1800_000,
        comments: [
          {
            id: `${item.id}-cmt`,
            type: 'ai',
            content: item.comment,
            timestamp: new Date(now - 1800_000).toISOString(),
            created: now - 1800_000,
            updated: now - 1800_000,
          },
        ],
      })
    }
    await this.upsertWebPage(SAMPLE_WEB_CLIP)
    await this.importMarginNotePackage(SAMPLE_MN_EXPORT)
    await this.upsertQuickNote(SAMPLE_QUICK_NOTE)
  }

  // ── Highlight Space Data Layer (100% compatible with HighlightSpaceDataManager) ──

  private async readFileMapping(): Promise<Map<string, string>> {
    const mapPath = join(this.vaultRoot, FILE_MAPPING_REL)
    const map = new Map<string, string>()
    if (!existsSync(mapPath)) return map
    try {
      const parsed = JSON.parse(await readFile(mapPath, 'utf8')) as FileMappingData
      if (parsed?.mapping && typeof parsed.mapping === 'object') {
        for (const [orig, storage] of Object.entries(parsed.mapping)) {
          map.set(orig, storage)
        }
      }
    } catch {
      // Fallback to scanning highlights directory if corrupted
    }
    return map
  }

  private async writeFileMapping(map: Map<string, string>): Promise<void> {
    const data: FileMappingData = {
      version: '1.0',
      mapping: Object.fromEntries(map),
      lastUpdated: Date.now(),
    }
    await atomicWriteUtf8(join(this.vaultRoot, FILE_MAPPING_REL), JSON.stringify(data, null, 2))
  }

  async getAllHighlights(options?: {
    query?: string
    sourceKind?: HighlightSourceKind | 'all'
    tag?: string
    filePath?: string
    limit?: number
  }): Promise<OptimizedHighlight[]> {
    const highlightsDir = join(this.vaultRoot, HIGHLIGHTS_SUBDIR)
    if (!existsSync(highlightsDir)) return []

    const entries = await readdir(highlightsDir).catch(() => [] as string[])
    const all: OptimizedHighlight[] = []

    for (const file of entries) {
      if (!file.endsWith('.json')) continue
      try {
        const raw = JSON.parse(await readFile(join(highlightsDir, file), 'utf8')) as HighlightSpaceData
        for (const h of Object.values(raw.highlights ?? {})) {
          if (!h || h.deleted) continue
          all.push({
            ...h,
            sourceKind: inferHighlightSource(h),
          })
        }
      } catch {
        // Ignore unreadable highlight shard
      }
    }

    // Deduplicate by highlight id (newest `updated` wins if shards overlap)
    const deduped = new Map<string, OptimizedHighlight>()
    for (const h of all) {
      const prev = deduped.get(h.id)
      if (!prev || (h.updated ?? 0) >= (prev.updated ?? 0)) {
        deduped.set(h.id, h)
      }
    }

    const q = options?.query?.trim().toLowerCase() ?? ''
    const tagFilter = options?.tag?.trim().toLowerCase() ?? ''
    const sourceFilter = options?.sourceKind && options.sourceKind !== 'all' ? options.sourceKind : undefined
    const fileFilter = options?.filePath?.trim() ?? ''

    let filtered = [...deduped.values()].filter((h) => {
      if (sourceFilter && inferHighlightSource(h) !== sourceFilter) return false
      if (fileFilter && h.filePath !== fileFilter && !h.filePath.includes(fileFilter)) return false
      if (tagFilter && !(h.tags ?? []).some((t) => t.toLowerCase() === tagFilter)) return false
      if (q !== '') {
        const hay = [
          h.content,
          h.filePath,
          h.sourceTitle ?? '',
          ...(h.tags ?? []),
          ...(h.comments ?? []).map((c) => c.content),
        ]
          .join('\n')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    filtered.sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0))
    if (options?.limit && options.limit > 0) {
      filtered = filtered.slice(0, options.limit)
    }
    return filtered
  }

  async upsertHighlight(
    input: Partial<OptimizedHighlight> & { filePath: string; content: string },
    options?: { preserveExistingComments?: boolean },
  ): Promise<OptimizedHighlight> {
    await this.initialize()
    const mapping = await this.readFileMapping()
    const filePath = input.filePath.trim()
    let storageRel = mapping.get(filePath)

    if (!storageRel) {
      const key = hashFilePath(filePath)
      storageRel = `${HIGHLIGHTS_SUBDIR}/${key}_${Date.now()}.json`
      mapping.set(filePath, storageRel)
      await this.writeFileMapping(mapping)
    }

    const absShard = join(this.vaultRoot, storageRel.replace(/^\/+/, ''))
    let shard: HighlightSpaceData = {
      version: '1.0',
      lastModified: Date.now(),
      highlights: {},
    }
    if (existsSync(absShard)) {
      try {
        shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
        shard.highlights ??= {}
      } catch {
        // Reinitialize broken shard
      }
    }

    const now = Date.now()
    const id = input.id?.trim() || `dsh:${randomUUID()}`
    const existing = shard.highlights[id]

    let mergedComments = input.comments ?? existing?.comments ?? []
    if (options?.preserveExistingComments && existing?.comments?.length) {
      const byId = new Map<string, OptimizedComment>()
      for (const c of existing.comments) byId.set(c.id, c)
      for (const c of input.comments ?? []) {
        if (!byId.has(c.id)) byId.set(c.id, c)
      }
      mergedComments = [...byId.values()]
    }

    const mergedTags = Array.from(new Set([...(existing?.tags ?? []), ...(input.tags ?? [])]))

    const record: OptimizedHighlight = {
      ...existing,
      ...input,
      id,
      filePath,
      content: input.content,
      created: existing?.created ?? input.created ?? now,
      updated: input.updated ?? now,
      comments: mergedComments,
      tags: mergedTags,
      deleted: false,
    }
    record.sourceKind = inferHighlightSource(record)

    shard.highlights[id] = record
    shard.lastModified = now
    await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
    return record
  }

  async addHighlightComment(
    highlightId: string,
    commentText: string,
    commentType: 'ai' | 'manual' = 'manual',
  ): Promise<OptimizedHighlight | null> {
    const all = await this.getAllHighlights()
    const target = all.find((h) => h.id === highlightId)
    if (!target) return null
    const now = Date.now()
    const newComment: OptimizedComment = {
      id: `cmt-${now}-${Math.random().toString(36).slice(2, 6)}`,
      content: commentText.trim(),
      type: commentType,
      timestamp: new Date(now).toISOString(),
      created: now,
      updated: now,
    }
    return this.upsertHighlight({
      ...target,
      updated: now,
      comments: [...(target.comments ?? []), newComment],
    })
  }

  // ── ReadingSpace Web Extension Compatibility (`/api/v1/pages/upsert` & QuickNotes) ──

  async upsertWebPage(payload: WebPageUpsertPayload): Promise<{
    pageId: string
    notePath: string
    annotationCount: number
    syncedAt: string
  }> {
    await this.initialize()
    const page = payload.page
    const safeTitle = sanitizeFileName(page.title || page.pageId || 'Web Clip')
    const folder = 'ReadingSpace/Web'
    const notePath = `${folder}/${safeTitle}.md`
    const absNote = this.resolveSafe(notePath)
    const syncedAt = new Date().toISOString()

    const activeAnnotations = (payload.annotations ?? []).filter((a) => a.status === 'active')
    const tags = Array.from(new Set(['readingspace-web', ...(page.tags ?? [])]))

    const lines: string[] = [
      '---',
      `title: ${JSON.stringify(page.title || safeTitle)}`,
      `pageId: ${JSON.stringify(page.pageId)}`,
      `url: ${JSON.stringify(page.canonicalUrl || page.url || '')}`,
      `readingStatus: ${JSON.stringify(page.readingStatus || 'reading')}`,
      `syncedAt: ${JSON.stringify(syncedAt)}`,
      'tags:',
      ...tags.map((t) => `  - ${JSON.stringify(t)}`),
      '---',
      '',
      `# ${page.title || safeTitle}`,
      '',
      `- 来源链接：${page.canonicalUrl || page.url || '未知'}`,
      ...(page.author ? [`- 作者：${page.author}`] : []),
      '',
    ]

    if (page.pageNote?.trim()) {
      lines.push('## 页面笔记', '', page.pageNote.trim(), '')
    }

    if (activeAnnotations.length > 0) {
      lines.push('## 网页高亮与批注', '')
      for (const ann of activeAnnotations) {
        lines.push(`> ${ann.quote.replace(/\n/g, '\n> ')}`)
        if (ann.comment?.trim()) {
          lines.push('', `- **批注**：${ann.comment.trim()}`)
        }
        lines.push('')
      }
    }

    if (payload.pageSnapshot?.textContent?.trim() && payload.syncMode !== 'annotations') {
      lines.push('## 网页快照正文', '', payload.pageSnapshot.textContent.trim(), '')
    }

    await atomicWriteUtf8(absNote, lines.join('\n'))

    for (const ann of activeAnnotations) {
      const now = Date.now()
      const comments: OptimizedComment[] = ann.comment?.trim()
        ? [
            {
              id: `web-cmt:${ann.annotationId}`,
              content: ann.comment.trim(),
              type: 'manual',
              timestamp: ann.updatedAt || syncedAt,
              created: now,
              updated: now,
            },
          ]
        : []
      await this.upsertHighlight(
        {
          id: `web:${ann.annotationId}`,
          filePath: notePath,
          content: ann.quote,
          tags,
          color: ann.color,
          sourceKind: 'web',
          sourceUrl: page.canonicalUrl || page.url,
          sourceTitle: page.title || safeTitle,
          comments,
        },
        { preserveExistingComments: true },
      )
    }

    return {
      pageId: page.pageId,
      notePath,
      annotationCount: activeAnnotations.length,
      syncedAt,
    }
  }

  private async readQuickNoteIndex(): Promise<Record<string, QuickNoteRecord>> {
    const idxPath = join(this.vaultRoot, QUICKNOTE_INDEX_REL)
    if (!existsSync(idxPath)) return {}
    try {
      return JSON.parse(await readFile(idxPath, 'utf8')) as Record<string, QuickNoteRecord>
    } catch {
      return {}
    }
  }

  private async writeQuickNoteIndex(index: Record<string, QuickNoteRecord>): Promise<void> {
    await atomicWriteUtf8(join(this.vaultRoot, QUICKNOTE_INDEX_REL), JSON.stringify(index, null, 2))
  }

  async upsertQuickNote(payload: QuickNotePayload): Promise<{
    clientNoteId: string
    notePath: string
    contentHash: string
    created: boolean
    syncedAt: string
    vaultName: string
  }> {
    await this.initialize()
    const index = await this.readQuickNoteIndex()
    const clientNoteId = payload.clientNoteId?.trim() || `qn-${randomUUID()}`
    const existing = index[clientNoteId]
    const folder = normalizeVaultRelPath(payload.targetFolder || 'ReadingSpace/Inbox') || 'ReadingSpace/Inbox'
    const safeTitle = sanitizeFileName(payload.title || payload.content.slice(0, 28) || '闪念笔记')
    const notePath = existing?.notePath || normalizeVaultRelPath(payload.notePath || `${folder}/${safeTitle}.md`)
    const nowIso = new Date().toISOString()
    const tags = Array.from(new Set(payload.tags ?? []))

    const mdLines = [
      '---',
      `clientNoteId: ${JSON.stringify(clientNoteId)}`,
      `title: ${JSON.stringify(payload.title || safeTitle)}`,
      `createdAt: ${JSON.stringify(existing?.createdAt || payload.createdAt || nowIso)}`,
      `updatedAt: ${JSON.stringify(payload.updatedAt || nowIso)}`,
      ...(payload.sourceContext?.url ? [`sourceUrl: ${JSON.stringify(payload.sourceContext.url)}`] : []),
      ...(payload.sourceContext?.title ? [`sourceTitle: ${JSON.stringify(payload.sourceContext.title)}`] : []),
      'tags:',
      ...tags.map((t) => `  - ${JSON.stringify(t)}`),
      '---',
      '',
      `# ${payload.title || safeTitle}`,
      '',
      payload.content.trim(),
      '',
    ]
    const mdText = mdLines.join('\n')
    const absNote = this.resolveSafe(notePath)
    await atomicWriteUtf8(absNote, mdText)
    const contentHash = sha256Hex(mdText)

    const record: QuickNoteRecord = {
      clientNoteId,
      notePath,
      title: payload.title || safeTitle,
      content: payload.content.trim(),
      tags,
      sourceContext: payload.sourceContext,
      createdAt: existing?.createdAt || payload.createdAt || nowIso,
      updatedAt: payload.updatedAt || nowIso,
      lastSyncedAt: nowIso,
      contentHash,
    }
    index[clientNoteId] = record
    await this.writeQuickNoteIndex(index)

    return {
      clientNoteId,
      notePath,
      contentHash,
      created: !existing,
      syncedAt: nowIso,
      vaultName: this.getVaultName(),
    }
  }

  async listQuickNotes(): Promise<QuickNoteRecord[]> {
    const index = await this.readQuickNoteIndex()
    return Object.values(index).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async readQuickNote(notePathOrClientId: string): Promise<QuickNoteRecord | null> {
    const index = await this.readQuickNoteIndex()
    if (index[notePathOrClientId]) return index[notePathOrClientId]
    return Object.values(index).find((n) => n.notePath === notePathOrClientId) ?? null
  }

  // ── Synapse Prompt Buffer (`/api/v1/synapse-notes/*`) ──

  async listSynapsePrompts(): Promise<SynapsePromptItem[]> {
    const p = join(this.vaultRoot, SYNAPSE_BUFFER_REL)
    if (!existsSync(p)) return []
    try {
      const items = JSON.parse(await readFile(p, 'utf8')) as SynapsePromptItem[]
      return Array.isArray(items) ? items : []
    } catch {
      return []
    }
  }

  async upsertSynapsePrompt(item: Partial<SynapsePromptItem> & { content: string }): Promise<SynapsePromptItem> {
    await this.initialize()
    const list = await this.listSynapsePrompts()
    const nowIso = new Date().toISOString()
    const id = item.id?.trim() || `syn-${randomUUID()}`
    const idx = list.findIndex((x) => x.id === id)
    const next: SynapsePromptItem = {
      id,
      title: item.title?.trim() || item.content.trim().slice(0, 32) || 'Synapse Prompt',
      content: item.content.trim(),
      tags: item.tags ?? [],
      sourceUrl: item.sourceUrl,
      sourceTitle: item.sourceTitle,
      createdAt: idx >= 0 ? list[idx].createdAt : item.createdAt || nowIso,
      updatedAt: nowIso,
    }
    if (idx >= 0) list[idx] = next
    else list.unshift(next)
    await atomicWriteUtf8(join(this.vaultRoot, SYNAPSE_BUFFER_REL), JSON.stringify(list, null, 2))
    return next
  }

  async deleteSynapsePrompt(id: string): Promise<boolean> {
    const list = await this.listSynapsePrompts()
    const next = list.filter((x) => x.id !== id)
    if (next.length === list.length) return false
    await atomicWriteUtf8(join(this.vaultRoot, SYNAPSE_BUFFER_REL), JSON.stringify(next, null, 2))
    return true
  }

  // ── MarginNote Export v1 Idempotent Importer (`reading-space.mn-export.v1`) ──

  async importMarginNotePackage(pkg: MarginNoteExportPackage): Promise<{
    ok: true
    markdownPath: string
    importedHighlights: number
    updatedAt: number
    warnings: string[]
  }> {
    if (pkg?.schema !== MARGINNOTE_EXPORT_SCHEMA) {
      throw new Error(`Unsupported MarginNote export schema: "${String(pkg?.schema)}"`)
    }
    await this.initialize()

    const warnings: string[] = []
    const doc = pkg.documents?.[0]
    const mnDocMd5 = doc?.mnDocMd5 || pkg.excerpts?.[0]?.mnDocMd5 || 'unknown-doc'
    const docTitle = doc?.title || doc?.fileName?.replace(/\.pdf$/i, '') || `MarginNote-${mnDocMd5.slice(0, 8)}`
    const folder = normalizeVaultRelPath(pkg.destination?.markdownFolder || 'ReadingSpace/MarginNote 导入')
    const markdownPath = `${folder}/${sanitizeFileName(docTitle)}.md`
    const targetHighlightFilePath = doc?.obsidianFilePath?.trim() || markdownPath

    const cardsById = new Map((pkg.cards ?? []).map((c) => [c.mnNoteId ?? '', c]))
    const excerpts = (pkg.excerpts ?? []).filter((e) => (e.text ?? '').trim() !== '')
    if (excerpts.length === 0 && (pkg.cards ?? []).length === 0) {
      throw new Error('MarginNote export package contains no importable excerpts or cards.')
    }

    const managedBlockLines: string[] = [
      MN_MANAGED_START,
      `> 文档来源：MarginNote (\`${mnDocMd5}\`) · 最近同步：${new Date().toISOString()}`,
      '',
    ]

    let importedHighlights = 0
    const now = Date.now()

    for (const ex of excerpts) {
      const noteId = ex.mnNoteId || sha256Hex(`${mnDocMd5}:${ex.text}`).slice(0, 16)
      const card = cardsById.get(noteId)
      const pageLabel = ex.range?.startPage ? `P.${ex.range.startPage}` : '摘录'
      const cardTitle = card?.title?.trim()
      managedBlockLines.push(`### ${cardTitle ? `${cardTitle} (${pageLabel})` : pageLabel}`)
      managedBlockLines.push('', `> ${(ex.text ?? '').trim().replace(/\n/g, '\n> ')}`, '')

      const comments: OptimizedComment[] = (card?.comments ?? [])
        .filter((c) => (c.content ?? '').trim() !== '')
        .map((c, idx) => ({
          id: c.id || `mn-cmt:${noteId}:${idx}`,
          content: (c.content ?? '').trim(),
          type: c.type === 'ai' ? 'ai' : 'manual',
          timestamp: c.createdAt || new Date(now).toISOString(),
          created: now,
          updated: now,
        }))

      for (const c of comments) {
        managedBlockLines.push(`- **批注**：${c.content}`)
      }
      if (comments.length > 0) managedBlockLines.push('')

      await this.upsertHighlight(
        {
          id: `mn:${noteId}`,
          filePath: targetHighlightFilePath,
          content: (ex.text ?? '').trim(),
          tags: Array.from(new Set(['marginnote', ...(card?.tags ?? [])])),
          sourceKind: 'marginnote',
          sourceTitle: cardTitle ? `${docTitle} · ${cardTitle}` : docTitle,
          pageNumber: ex.range?.startPage,
          color: ex.color || 'yellow',
          comments,
        },
        { preserveExistingComments: true },
      )
      importedHighlights++
    }

    managedBlockLines.push(MN_MANAGED_END)
    const managedSection = managedBlockLines.join('\n')

    const absMd = this.resolveSafe(markdownPath)
    let nextMd: string
    if (existsSync(absMd)) {
      const prev = await readFile(absMd, 'utf8')
      const startIdx = prev.indexOf(MN_MANAGED_START)
      const endIdx = prev.indexOf(MN_MANAGED_END)
      if (startIdx >= 0 && endIdx > startIdx) {
        nextMd = `${prev.slice(0, startIdx)}${managedSection}${prev.slice(endIdx + MN_MANAGED_END.length)}`
      } else {
        nextMd = `${prev.trimEnd()}\n\n${managedSection}\n`
      }
    } else {
      nextMd = [
        '---',
        `title: ${JSON.stringify(docTitle)}`,
        `mnDocMd5: ${JSON.stringify(mnDocMd5)}`,
        'source: marginnote',
        'tags:',
        '  - marginnote',
        '  - reading-space',
        '---',
        '',
        `# ${docTitle}`,
        '',
        managedSection,
        '',
      ].join('\n')
    }

    await atomicWriteUtf8(absMd, nextMd)
    if (!doc?.obsidianFilePath) {
      warnings.push(`未绑定 Vault 实体 PDF，高亮已关联至可读导入笔记 ${markdownPath}`)
    }

    return {
      ok: true,
      markdownPath,
      importedHighlights,
      updatedAt: now,
      warnings,
    }
  }

  // ── Markdown Notes Discovery, Reading & Folder Listing ──

  async listFolders(): Promise<Array<{ path: string; name: string; parentPath: string; depth: number }>> {
    const folders: Array<{ path: string; name: string; parentPath: string; depth: number }> = []
    const walk = async (relDir: string, depth: number) => {
      if (depth > 4) return
      const absDir = relDir === '' ? this.vaultRoot : join(this.vaultRoot, relDir)
      const items = await readdir(absDir, { withFileTypes: true }).catch(() => [])
      for (const entry of items) {
        if (!entry.isDirectory()) continue
        if (entry.name.startsWith('.')) continue
        if (entry.name === 'node_modules') continue
        const childRel = relDir === '' ? entry.name : `${relDir}/${entry.name}`
        folders.push({
          path: childRel,
          name: entry.name,
          parentPath: relDir,
          depth,
        })
        await walk(childRel, depth + 1)
      }
    }
    await walk('', 0)
    return folders
  }

  async listMarkdownNotes(limit = 60): Promise<VaultNoteSummary[]> {
    const allHighlights = await this.getAllHighlights()
    const highlightCounts = new Map<string, number>()
    for (const h of allHighlights) {
      highlightCounts.set(h.filePath, (highlightCounts.get(h.filePath) ?? 0) + 1)
    }

    const notes: VaultNoteSummary[] = []
    const walk = async (relDir: string, depth: number) => {
      if (depth > 5 || notes.length >= 250) return
      const absDir = relDir === '' ? this.vaultRoot : join(this.vaultRoot, relDir)
      const items = await readdir(absDir, { withFileTypes: true }).catch(() => [])
      for (const entry of items) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        const childRel = relDir === '' ? entry.name : `${relDir}/${entry.name}`
        if (entry.isDirectory()) {
          await walk(childRel, depth + 1)
        } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
          const info = await stat(join(this.vaultRoot, childRel)).catch(() => null)
          if (!info) continue
          const sourceKind: VaultNoteSummary['sourceKind'] = childRel.startsWith('ReadingSpace/Web/')
            ? 'web'
            : childRel.includes('MarginNote')
              ? 'marginnote'
              : 'markdown'
          notes.push({
            notePath: childRel,
            title: basename(entry.name, '.md'),
            folder: relDir || '/',
            updatedAt: info.mtimeMs,
            size: info.size,
            highlightCount: highlightCounts.get(childRel) ?? 0,
            sourceKind,
          })
        }
      }
    }
    await walk('', 0)
    notes.sort((a, b) => b.updatedAt - a.updatedAt)
    return notes.slice(0, limit)
  }

  async readMarkdownNote(notePath: string): Promise<{
    notePath: string
    title: string
    content: string
    updatedAt: number
    highlights: OptimizedHighlight[]
  }> {
    const cleanRel = normalizeVaultRelPath(notePath)
    const abs = this.resolveSafe(cleanRel)
    const [content, info, highlights] = await Promise.all([
      readFile(abs, 'utf8'),
      stat(abs),
      this.getAllHighlights({ filePath: cleanRel }),
    ])
    return {
      notePath: cleanRel,
      title: basename(cleanRel, '.md'),
      content,
      updatedAt: info.mtimeMs,
      highlights,
    }
  }

  async saveAsset(relFolder: string, filename: string, dataBase64: string): Promise<string> {
    const cleanFolder = normalizeVaultRelPath(relFolder || 'ReadingSpace/Assets')
    const safeName = sanitizeFileName(filename, `asset-${Date.now()}.bin`)
    const relPath = `${cleanFolder}/${safeName}`
    const abs = this.resolveSafe(relPath)
    await mkdir(dirname(abs), { recursive: true })
    await writeFile(abs, Buffer.from(dataBase64, 'base64'))
    return relPath
  }

  async getOverview(bridge: BridgeRuntimeStatus): Promise<ReadingSpaceOverview> {
    const [highlights, quickNotes, synapsePrompts, notes] = await Promise.all([
      this.getAllHighlights(),
      this.listQuickNotes(),
      this.listSynapsePrompts(),
      this.listMarkdownNotes(40),
    ])

    const bySource: Record<HighlightSourceKind, number> = {
      obsidian: 0,
      web: 0,
      marginnote: 0,
      dsh: 0,
    }
    for (const h of highlights) {
      const kind = inferHighlightSource(h)
      bySource[kind] = (bySource[kind] ?? 0) + 1
    }

    return {
      vaultName: this.getVaultName(),
      vaultPath: this.vaultRoot,
      totalHighlights: highlights.length,
      bySource,
      totalQuickNotes: quickNotes.length,
      totalSynapsePrompts: synapsePrompts.length,
      totalMarkdownNotes: notes.length,
      recentHighlights: highlights.slice(0, 12),
      recentQuickNotes: quickNotes.slice(0, 8),
      recentNotes: notes.slice(0, 12),
      bridge,
    }
  }
}
