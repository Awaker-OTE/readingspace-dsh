import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from 'node:path'
import {
  generateSeedActivityDays,
  SEED_ARCHIVES,
  SEED_HIGHLIGHTS,
  SEED_MINDMAP,
  SEED_QUICKNOTES,
  SEED_SYNAPSE_STAGING,
} from './seed.ts'
import {
  MARGINNOTE_EXPORT_SCHEMA,
  type AnnotationStyle,
  type ArchiveItem,
  type ArchiveItemType,
  type BridgeRuntimeStatus,
  type DiscoveredVault,
  type FileMappingData,
  type GlobalSearchResult,
  type HighlightColor,
  type HighlightSourceKind,
  type HighlightSpaceData,
  type LookupResult,
  type MarginNoteExportPackage,
  type MindMapDoc,
  type MindMapNode,
  type OptimizedComment,
  type OptimizedHighlight,
  type QuickNotePayload,
  type QuickNoteRecord,
  type ReadingActivityDay,
  type ReadingSpaceOverview,
  type ReadingStatus,
  type SynapsePromptItem,
  type WebPageUpsertPayload,
} from './types.ts'

const STORAGE_DIR = '.reading-space'
const HIGHLIGHTS_SUBDIR = `${STORAGE_DIR}/highlights`
const METADATA_SUBDIR = `${STORAGE_DIR}/metadata`
const MINDMAPS_SUBDIR = `${STORAGE_DIR}/mindmaps`
const FILE_MAPPING_REL = `${METADATA_SUBDIR}/file-mapping.json`
const ARCHIVES_INDEX_REL = `${METADATA_SUBDIR}/archives-index.json`
const QUICKNOTE_INDEX_REL = `${METADATA_SUBDIR}/quicknote-index.json`
const ACTIVITY_LOG_REL = `${METADATA_SUBDIR}/reading-activity.json`
const SYNAPSE_BUFFER_REL = `${STORAGE_DIR}/synapse-buffer.json`
const MN_MANAGED_START = '<!-- reading-space-mn-export:start -->'
const MN_MANAGED_END = '<!-- reading-space-mn-export:end -->'

const BUILTIN_LEXICON: Record<string, { phonetic?: string; defs: string[] }> = {
  harness: {
    phonetic: '/ˈhɑːrnɪs/',
    defs: [
      'n. 智能体运行基座 / 执行挂载架（在 AI 领域指统一编排模型、工具、会话日志与插件生命周期的宿主系统）',
      'v. 驾驭，利用并整合（力量或资源）',
    ],
  },
  cordis: {
    phonetic: '/ˈkɔːrdɪs/',
    defs: ['n. 基于可逆副作用（Effect）与依赖注入的时空可组合插件微内核框架'],
  },
  synapse: {
    phonetic: '/ˈsɪnæps/',
    defs: [
      'n. 神经元突触；在 ReadingSpace 中指连接零散阅读摘录与深度思考提问的「思跃速记组装台」',
    ],
  },
  zettelkasten: {
    phonetic: '/ˈtsɛtlˌkɑːstən/',
    defs: ['n. 卢曼卡片盒笔记法：强调原子化卡片、用自己的话重述，以及卡片之间的网络化双向链接'],
  },
  idempotent: {
    phonetic: '/ˌaɪdɛmˈpoʊtənt/',
    defs: ['adj. 幂等的：同一操作执行一次与重复执行多次产生的系统状态结果完全一致'],
  },
}

/**
 * Exact FNV-1a 32-bit hash matching ReadingSpace HighlightSpaceDataManager
 * so underlying shard files remain effortlessly compatible if Obsidian sync is ever turned on.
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

function normalizeRelPath(relPath: string): string {
  const cleaned = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim()
  const parts = cleaned.split('/').filter((p) => p !== '' && p !== '.')
  if (parts.some((p) => p === '..')) {
    throw new Error(`Unsafe relative path: "${relPath}"`)
  }
  return parts.join('/')
}

async function atomicWriteUtf8(absPath: string, content: string): Promise<void> {
  await mkdir(dirname(absPath), { recursive: true })
  const tmpPath = `${absPath}.tmp.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  await writeFile(tmpPath, content, 'utf8')
  await rename(tmpPath, absPath)
}

function stripHtmlToReadableMarkdown(html: string): { title: string; author?: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '网页精读文章'
  const authorMatch = html.match(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i)
  const author = authorMatch ? decodeHtmlEntities(authorMatch[1].trim()) : undefined

  // Prefer <article> or <main> if present
  const bodyFocus =
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
    html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ||
    html

  const text = decodeHtmlEntities(
    bodyFocus
      .replace(/<(script|style|noscript|svg|nav|footer|header|aside|iframe)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
      .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
      .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n\n> $1\n\n')
      .replace(/<(p|div|section|br|tr)[^>]*>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  )

  return { title: rawTitle, author, markdown: text }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

/**
 * Explicitly opt-in Obsidian vault scanner — ONLY called when the user turns on
 * `integrations.obsidianEnabled` in Settings! Never called in standalone mode.
 */
export async function discoverObsidianVaultsOptIn(): Promise<DiscoveredVault[]> {
  const results: DiscoveredVault[] = []
  const seen = new Set<string>()
  const home = homedir()
  const candidates = [
    join(home, 'Library', 'Application Support', 'obsidian', 'obsidian.json'),
    join(home, '.config', 'obsidian', 'obsidian.json'),
  ]

  for (const cfgPath of candidates) {
    if (!existsSync(cfgPath)) continue
    try {
      const raw = JSON.parse(await readFile(cfgPath, 'utf8')) as {
        vaults?: Record<string, { path?: string }>
      }
      for (const entry of Object.values(raw.vaults ?? {})) {
        if (typeof entry?.path === 'string' && entry.path.trim() !== '' && existsSync(entry.path)) {
          const abs = resolve(entry.path)
          if (seen.has(abs)) continue
          seen.add(abs)
          results.push({
            name: basename(abs),
            path: abs,
            hasReadingSpaceData: existsSync(join(abs, '.reading-space')),
            hasObsidianPlugin: existsSync(join(abs, '.obsidian', 'plugins', 'reading-space')),
          })
        }
      }
    } catch {
      // Ignore unreadable file
    }
  }
  return results
}

const COVER_PALETTE = [
  'linear-gradient(135deg, #4f46e5, #7c3aed)',
  'linear-gradient(135deg, #0284c7, #2563eb)',
  'linear-gradient(135deg, #059669, #10b981)',
  'linear-gradient(135deg, #d97706, #f59e0b)',
  'linear-gradient(135deg, #db2777, #9333ea)',
]

/**
 * Unified ReadingSpace Store powering all 9 native spaces in standalone or connected mode.
 */
export class ReadingSpaceVaultStore {
  private readonly libraryRoot: string
  private readonly allowStandaloneSeed: boolean

  constructor(libraryRoot: string, options?: { allowStandaloneSeed?: boolean }) {
    this.libraryRoot = resolve(libraryRoot)
    this.allowStandaloneSeed = options?.allowStandaloneSeed === true
  }

  getLibraryPath(): string {
    return this.libraryRoot
  }

  getLibraryName(): string {
    const base = basename(this.libraryRoot)
    return base === 'readingspace-space' ? 'ReadingSpace 个人空间' : base || 'ReadingSpace'
  }

  private resolveSafe(relPath: string): string {
    const cleanRel = normalizeRelPath(relPath)
    const target = resolve(this.libraryRoot, cleanRel)
    const rel = relative(this.libraryRoot, target)
    if (rel.startsWith('..') || (rel.includes(sep) && normalize(rel).startsWith('..'))) {
      throw new Error(`Path escapes library root: "${relPath}"`)
    }
    return target
  }

  async initialize(): Promise<void> {
    const isBrandNew = !existsSync(join(this.libraryRoot, STORAGE_DIR))
    await mkdir(join(this.libraryRoot, HIGHLIGHTS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, METADATA_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, MINDMAPS_SUBDIR), { recursive: true })

    if (isBrandNew && this.allowStandaloneSeed && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      await this.seedStandaloneSpace()
    }
  }

  private async seedStandaloneSpace(): Promise<void> {
    const now = Date.now()
    const archivesIndex: Record<string, ArchiveItem> = {}

    for (let i = 0; i < SEED_ARCHIVES.length; i++) {
      const item = SEED_ARCHIVES[i]
      await atomicWriteUtf8(this.resolveSafe(item.meta.notePath), item.markdownBody)
      archivesIndex[item.meta.id] = {
        ...item.meta,
        createdAt: now - (i + 2) * 3600_000,
        updatedAt: now - i * 1800_000,
        lastReadAt: item.meta.readingStatus === 'reading' ? now - 900_000 : undefined,
      }
    }
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(archivesIndex, null, 2))

    for (const hl of SEED_HIGHLIGHTS) {
      await this.upsertHighlight({
        id: hl.id,
        archiveId: hl.archiveId,
        filePath: hl.filePath,
        sourceTitle: hl.sourceTitle,
        cardTitle: hl.cardTitle,
        parentCardId: hl.parentCardId,
        content: hl.content,
        style: hl.style,
        color: hl.color,
        tags: hl.tags,
        linkedMindMapIds: hl.linkedMindMapIds,
        sourceKind: 'native',
        comments: [
          {
            id: `${hl.id}-cmt`,
            type: 'manual',
            content: hl.comment,
            timestamp: new Date(now - 1200_000).toISOString(),
            created: now - 1200_000,
            updated: now - 1200_000,
          },
        ],
      })
    }

    await this.saveMindMap(SEED_MINDMAP)

    for (const qn of SEED_QUICKNOTES) {
      await this.upsertQuickNote(qn)
    }

    const staging: SynapsePromptItem[] = SEED_SYNAPSE_STAGING.map((s, idx) => ({
      ...s,
      createdAt: new Date(now - (idx + 1) * 600_000).toISOString(),
      updatedAt: new Date(now - idx * 300_000).toISOString(),
    }))
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(staging, null, 2))

    await atomicWriteUtf8(
      join(this.libraryRoot, ACTIVITY_LOG_REL),
      JSON.stringify(generateSeedActivityDays(), null, 2),
    )
  }

  // ── 1. Archive Space (「藏 & 读」) ──

  private async readArchivesIndex(): Promise<Record<string, ArchiveItem>> {
    const p = join(this.libraryRoot, ARCHIVES_INDEX_REL)
    let index: Record<string, ArchiveItem> = {}
    if (existsSync(p)) {
      try {
        index = JSON.parse(await readFile(p, 'utf8')) as Record<string, ArchiveItem>
      } catch {
        index = {}
      }
    }

    // Auto-discover any unindexed Markdown files in the library (e.g., when mounting an existing folder)
    const knownPaths = new Set(Object.values(index).map((a) => a.notePath))
    const discovered = await this.scanMarkdownFiles(50)
    let mutated = false
    for (const f of discovered) {
      if (f.relPath.startsWith('Library/Inbox/') || f.relPath.startsWith('ReadingSpace/Inbox/')) continue
      if (!knownPaths.has(f.relPath)) {
        const id = `arc-${hashFilePath(f.relPath)}`
        index[id] = {
          id,
          title: basename(f.relPath, extname(f.relPath)),
          itemType: f.relPath.includes('Articles') || f.relPath.includes('Web') ? 'article' : 'markdown',
          readingStatus: 'unread',
          progress: 0,
          notePath: f.relPath,
          coverColor: COVER_PALETTE[Object.keys(index).length % COVER_PALETTE.length],
          tags: [],
          createdAt: f.mtimeMs,
          updatedAt: f.mtimeMs,
        }
        mutated = true
      }
    }
    if (mutated) {
      await atomicWriteUtf8(p, JSON.stringify(index, null, 2))
    }
    return index
  }

  private async scanMarkdownFiles(maxFiles = 80): Promise<Array<{ relPath: string; mtimeMs: number; size: number }>> {
    const out: Array<{ relPath: string; mtimeMs: number; size: number }> = []
    const walk = async (relDir: string, depth: number) => {
      if (depth > 4 || out.length >= maxFiles) return
      const absDir = relDir === '' ? this.libraryRoot : join(this.libraryRoot, relDir)
      const entries = await readdir(absDir, { withFileTypes: true }).catch(() => [])
      for (const e of entries) {
        if (e.name.startsWith('.') || e.name === 'node_modules') continue
        const childRel = relDir === '' ? e.name : `${relDir}/${e.name}`
        if (e.isDirectory()) {
          await walk(childRel, depth + 1)
        } else if (e.isFile() && /\.(md|txt)$/i.test(e.name)) {
          const st = await stat(join(this.libraryRoot, childRel)).catch(() => null)
          if (st) out.push({ relPath: childRel, mtimeMs: st.mtimeMs, size: st.size })
        }
      }
    }
    await walk('', 0)
    return out
  }

  async listArchives(filter?: {
    status?: ReadingStatus | 'all'
    itemType?: ArchiveItemType | 'all'
    query?: string
  }): Promise<ArchiveItem[]> {
    const index = await this.readArchivesIndex()
    const q = filter?.query?.trim().toLowerCase() ?? ''
    return Object.values(index)
      .filter((item) => {
        if (filter?.status && filter.status !== 'all' && item.readingStatus !== filter.status) return false
        if (filter?.itemType && filter.itemType !== 'all' && item.itemType !== filter.itemType) return false
        if (q !== '') {
          const hay = `${item.title}\n${item.author ?? ''}\n${item.summary ?? ''}\n${item.tags.join(' ')}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => (b.lastReadAt ?? b.updatedAt) - (a.lastReadAt ?? a.updatedAt))
  }

  async createOrUpdateArchiveDocument(input: {
    id?: string
    title: string
    author?: string
    itemType?: ArchiveItemType
    content: string
    sourceUrl?: string
    summary?: string
    tags?: string[]
  }): Promise<ArchiveItem> {
    await this.initialize()
    const index = await this.readArchivesIndex()
    const now = Date.now()
    const id = input.id?.trim() || `arc-${randomUUID().slice(0, 8)}`
    const existing = index[id]
    const itemType = input.itemType ?? existing?.itemType ?? 'markdown'
    const subFolder = itemType === 'article' ? 'Library/Articles' : 'Library/Books'
    const safeTitle = sanitizeFileName(input.title)
    const notePath = existing?.notePath || `${subFolder}/${safeTitle}.md`

    await atomicWriteUtf8(this.resolveSafe(notePath), input.content)

    const record: ArchiveItem = {
      id,
      title: input.title.trim() || safeTitle,
      author: input.author ?? existing?.author,
      itemType,
      readingStatus: existing?.readingStatus ?? 'reading',
      progress: existing?.progress ?? 0,
      notePath,
      sourceUrl: input.sourceUrl ?? existing?.sourceUrl,
      coverColor: existing?.coverColor ?? COVER_PALETTE[Object.keys(index).length % COVER_PALETTE.length],
      summary: input.summary ?? existing?.summary ?? input.content.replace(/[#>*`-]/g, '').trim().slice(0, 110),
      tags: input.tags ?? existing?.tags ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastReadAt: now,
    }
    index[id] = record
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    await this.recordReadingActivity({ readingMinutes: 2 })
    return record
  }

  /**
   * Built-in clean Web Reader importer: fetches an HTTP(S) article URL directly
   * from Node and converts its readable body into a Library article!
   */
  async importUrlToArchive(rawUrl: string, customTitle?: string): Promise<ArchiveItem> {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('仅支持 http:// 或 https:// 网页地址')
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15_000)
    try {
      const res = await fetch(parsed.href, {
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; ReadingSpaceDSH/0.2)',
          accept: 'text/html,application/xhtml+xml,text/plain,*/*',
        },
        signal: controller.signal,
      })
      if (!res.ok) {
        throw new Error(`抓取网页失败 (HTTP ${res.status})`)
      }
      const rawText = await res.text()
      const contentType = res.headers.get('content-type') || ''
      if (contentType.includes('text/plain') || contentType.includes('markdown')) {
        const title = customTitle?.trim() || parsed.pathname.split('/').pop() || parsed.hostname
        return this.createOrUpdateArchiveDocument({
          title,
          author: parsed.hostname,
          itemType: 'article',
          sourceUrl: parsed.href,
          content: `# ${title}\n\n> 来源：${parsed.href}\n\n${rawText}`,
          tags: ['网页精读'],
        })
      }

      const extracted = stripHtmlToReadableMarkdown(rawText)
      const finalTitle = customTitle?.trim() || extracted.title || parsed.hostname
      const mdContent = [
        `# ${finalTitle}`,
        '',
        `> 原文链接：${parsed.href}${extracted.author ? ` · 作者：${extracted.author}` : ''}`,
        '',
        extracted.markdown || '（未能提取到正文段落，请检查目标页面是否需要动态登录）',
        '',
      ].join('\n')

      return this.createOrUpdateArchiveDocument({
        title: finalTitle,
        author: extracted.author || parsed.hostname,
        itemType: 'article',
        sourceUrl: parsed.href,
        content: mdContent,
        tags: ['网页精读'],
      })
    } finally {
      clearTimeout(timer)
    }
  }

  async updateArchiveProgress(
    archiveId: string,
    patch: { progress?: number; readingStatus?: ReadingStatus; addMinutes?: number },
  ): Promise<ArchiveItem | null> {
    const index = await this.readArchivesIndex()
    const item = index[archiveId]
    if (!item) return null
    const now = Date.now()
    const progress =
      typeof patch.progress === 'number'
        ? Math.max(0, Math.min(100, Math.round(patch.progress)))
        : item.progress
    const readingStatus: ReadingStatus =
      patch.readingStatus ?? (progress >= 100 ? 'finished' : progress > 0 ? 'reading' : item.readingStatus)

    const updated: ArchiveItem = {
      ...item,
      progress,
      readingStatus,
      updatedAt: now,
      lastReadAt: now,
    }
    index[archiveId] = updated
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    if (patch.addMinutes && patch.addMinutes > 0) {
      await this.recordReadingActivity({ readingMinutes: patch.addMinutes })
    }
    return updated
  }

  async readDocument(archiveIdOrPath: string): Promise<{
    archive?: ArchiveItem
    notePath: string
    title: string
    content: string
    updatedAt: number
    highlights: OptimizedHighlight[]
  }> {
    const index = await this.readArchivesIndex()
    const byId = index[archiveIdOrPath]
    const byPath = Object.values(index).find((a) => a.notePath === archiveIdOrPath)
    const archive = byId ?? byPath
    const cleanRel = normalizeRelPath(archive ? archive.notePath : archiveIdOrPath)
    const abs = this.resolveSafe(cleanRel)

    const [content, info, highlights] = await Promise.all([
      readFile(abs, 'utf8'),
      stat(abs),
      this.getAllHighlights({ filePath: cleanRel }),
    ])

    return {
      archive,
      notePath: cleanRel,
      title: archive?.title || basename(cleanRel, extname(cleanRel)),
      content,
      updatedAt: info.mtimeMs,
      highlights,
    }
  }

  // ── 2. Highlight Card Space (「读 & 记」 Three-State Annotations + Card Tree) ──

  private async readFileMapping(): Promise<Map<string, string>> {
    const mapPath = join(this.libraryRoot, FILE_MAPPING_REL)
    const map = new Map<string, string>()
    if (!existsSync(mapPath)) return map
    try {
      const parsed = JSON.parse(await readFile(mapPath, 'utf8')) as FileMappingData
      for (const [k, v] of Object.entries(parsed?.mapping ?? {})) {
        map.set(k, v)
      }
    } catch {
      // Ignore broken mapping
    }
    return map
  }

  private async writeFileMapping(map: Map<string, string>): Promise<void> {
    const data: FileMappingData = {
      version: '1.0',
      mapping: Object.fromEntries(map),
      lastUpdated: Date.now(),
    }
    await atomicWriteUtf8(join(this.libraryRoot, FILE_MAPPING_REL), JSON.stringify(data, null, 2))
  }

  async getAllHighlights(options?: {
    query?: string
    archiveId?: string
    filePath?: string
    style?: AnnotationStyle | 'all'
    color?: HighlightColor | 'all'
    tag?: string
    limit?: number
  }): Promise<OptimizedHighlight[]> {
    const dir = join(this.libraryRoot, HIGHLIGHTS_SUBDIR)
    if (!existsSync(dir)) return []
    const files = await readdir(dir).catch(() => [] as string[])
    const deduped = new Map<string, OptimizedHighlight>()

    for (const file of files) {
      if (!file.endsWith('.json')) continue
      try {
        const raw = JSON.parse(await readFile(join(dir, file), 'utf8')) as HighlightSpaceData
        for (const h of Object.values(raw.highlights ?? {})) {
          if (!h || h.deleted) continue
          const prev = deduped.get(h.id)
          if (!prev || (h.updated ?? 0) >= (prev.updated ?? 0)) {
            deduped.set(h.id, {
              ...h,
              style: h.style ?? 'highlight',
              color: h.color ?? 'yellow',
            })
          }
        }
      } catch {
        // Ignore broken shard
      }
    }

    const q = options?.query?.trim().toLowerCase() ?? ''
    const tagFilter = options?.tag?.trim().toLowerCase() ?? ''
    const styleFilter = options?.style && options.style !== 'all' ? options.style : undefined
    const colorFilter = options?.color && options.color !== 'all' ? options.color : undefined

    let list = [...deduped.values()].filter((h) => {
      if (options?.archiveId && h.archiveId !== options.archiveId) return false
      if (options?.filePath && h.filePath !== options.filePath && !h.filePath.includes(options.filePath)) return false
      if (styleFilter && (h.style ?? 'highlight') !== styleFilter) return false
      if (colorFilter && (h.color ?? 'yellow') !== colorFilter) return false
      if (tagFilter && !(h.tags ?? []).some((t) => t.toLowerCase() === tagFilter)) return false
      if (q !== '') {
        const hay = [
          h.cardTitle ?? '',
          h.content,
          h.sourceTitle ?? '',
          h.filePath,
          ...(h.tags ?? []),
          ...(h.comments ?? []).map((c) => c.content),
        ]
          .join('\n')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    list.sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0))
    if (options?.limit && options.limit > 0) {
      list = list.slice(0, options.limit)
    }
    return list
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
      storageRel = `${HIGHLIGHTS_SUBDIR}/${hashFilePath(filePath)}_${Date.now()}.json`
      mapping.set(filePath, storageRel)
      await this.writeFileMapping(mapping)
    }

    const absShard = join(this.libraryRoot, storageRel.replace(/^\/+/, ''))
    let shard: HighlightSpaceData = { version: '1.0', lastModified: Date.now(), highlights: {} }
    if (existsSync(absShard)) {
      try {
        shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
        shard.highlights ??= {}
      } catch {
        shard = { version: '1.0', lastModified: Date.now(), highlights: {} }
      }
    }

    const now = Date.now()
    const id = input.id?.trim() || `hl-${randomUUID().slice(0, 10)}`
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

    const record: OptimizedHighlight = {
      ...existing,
      ...input,
      id,
      filePath,
      content: input.content.trim(),
      style: input.style ?? existing?.style ?? 'highlight',
      color: input.color ?? existing?.color ?? 'yellow',
      created: existing?.created ?? input.created ?? now,
      updated: input.updated ?? now,
      comments: mergedComments,
      tags: Array.from(new Set([...(existing?.tags ?? []), ...(input.tags ?? [])])),
      linkedMindMapIds: Array.from(
        new Set([...(existing?.linkedMindMapIds ?? []), ...(input.linkedMindMapIds ?? [])]),
      ),
      sourceKind: input.sourceKind ?? existing?.sourceKind ?? 'native',
      deleted: false,
    }

    shard.highlights[id] = record
    shard.lastModified = now
    await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
    if (!existing) {
      await this.recordReadingActivity({ highlightsCreated: 1 })
    }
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
    const comment: OptimizedComment = {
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
      comments: [...(target.comments ?? []), comment],
    })
  }

  // ── 3. Synapse Notes, Reading Tasks & Prompt Staging Board (「思 & 写」) ──

  private async readQuickNoteIndex(): Promise<Record<string, QuickNoteRecord>> {
    const p = join(this.libraryRoot, QUICKNOTE_INDEX_REL)
    if (!existsSync(p)) return {}
    try {
      return JSON.parse(await readFile(p, 'utf8')) as Record<string, QuickNoteRecord>
    } catch {
      return {}
    }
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
    const clientNoteId = payload.clientNoteId?.trim() || `qn-${randomUUID().slice(0, 8)}`
    const existing = index[clientNoteId]
    const folder = normalizeRelPath(payload.targetFolder || 'Library/Inbox') || 'Library/Inbox'
    const safeTitle = sanitizeFileName(payload.title || payload.content.slice(0, 28) || '思跃闪念')
    const notePath = existing?.notePath || normalizeRelPath(payload.notePath || `${folder}/${safeTitle}.md`)
    const nowIso = new Date().toISOString()
    const kind = payload.kind ?? existing?.kind ?? 'note'
    const completed = typeof payload.completed === 'boolean' ? payload.completed : existing?.completed ?? false
    const tags = Array.from(new Set(payload.tags ?? []))

    const mdText = [
      '---',
      `clientNoteId: ${JSON.stringify(clientNoteId)}`,
      `kind: ${JSON.stringify(kind)}`,
      `completed: ${String(completed)}`,
      `title: ${JSON.stringify(payload.title || safeTitle)}`,
      `updatedAt: ${JSON.stringify(nowIso)}`,
      'tags:',
      ...tags.map((t) => `  - ${JSON.stringify(t)}`),
      '---',
      '',
      `# ${kind === 'todo' ? (completed ? '[x] ' : '[ ] ') : ''}${payload.title || safeTitle}`,
      '',
      payload.content.trim(),
      '',
    ].join('\n')

    await atomicWriteUtf8(this.resolveSafe(notePath), mdText)
    const contentHash = sha256Hex(mdText)

    index[clientNoteId] = {
      clientNoteId,
      kind,
      completed,
      linkedArchiveId: payload.linkedArchiveId ?? existing?.linkedArchiveId,
      linkedHighlightId: payload.linkedHighlightId ?? existing?.linkedHighlightId,
      notePath,
      title: payload.title || safeTitle,
      content: payload.content.trim(),
      tags,
      sourceContext: payload.sourceContext ?? existing?.sourceContext,
      createdAt: existing?.createdAt || payload.createdAt || nowIso,
      updatedAt: nowIso,
      lastSyncedAt: nowIso,
      contentHash,
    }
    await atomicWriteUtf8(join(this.libraryRoot, QUICKNOTE_INDEX_REL), JSON.stringify(index, null, 2))
    if (!existing) {
      await this.recordReadingActivity({ notesCreated: 1 })
    }
    return {
      clientNoteId,
      notePath,
      contentHash,
      created: !existing,
      syncedAt: nowIso,
      vaultName: this.getLibraryName(),
    }
  }

  async toggleQuickNoteTodo(clientNoteId: string): Promise<QuickNoteRecord | null> {
    const index = await this.readQuickNoteIndex()
    const item = index[clientNoteId]
    if (!item) return null
    await this.upsertQuickNote({
      ...item,
      kind: 'todo',
      completed: !item.completed,
    })
    return (await this.readQuickNoteIndex())[clientNoteId] ?? null
  }

  async listQuickNotes(): Promise<QuickNoteRecord[]> {
    const index = await this.readQuickNoteIndex()
    return Object.values(index).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async readQuickNote(key: string): Promise<QuickNoteRecord | null> {
    const index = await this.readQuickNoteIndex()
    return index[key] ?? Object.values(index).find((n) => n.notePath === key) ?? null
  }

  // ── Synapse Prompt Staging Board ──

  async listSynapsePrompts(): Promise<SynapsePromptItem[]> {
    const p = join(this.libraryRoot, SYNAPSE_BUFFER_REL)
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
    const id = item.id?.trim() || `syn-${randomUUID().slice(0, 8)}`
    const idx = list.findIndex((x) => x.id === id)
    const next: SynapsePromptItem = {
      id,
      title: item.title?.trim() || item.content.trim().slice(0, 30) || '速记片段',
      content: item.content.trim(),
      tags: item.tags ?? [],
      sourceRef: item.sourceRef,
      sourceUrl: item.sourceUrl,
      sourceTitle: item.sourceTitle,
      selected: item.selected ?? true,
      createdAt: idx >= 0 ? list[idx].createdAt : item.createdAt || nowIso,
      updatedAt: nowIso,
    }
    if (idx >= 0) list[idx] = next
    else list.push(next)
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(list, null, 2))
    return next
  }

  async reorderSynapsePrompt(id: string, direction: 'up' | 'down'): Promise<SynapsePromptItem[]> {
    const list = await this.listSynapsePrompts()
    const idx = list.findIndex((x) => x.id === id)
    if (idx < 0) return list
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= list.length) return list
    const copy = [...list]
    ;[copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]]
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(copy, null, 2))
    return copy
  }

  async deleteSynapsePrompt(id: string): Promise<boolean> {
    const list = await this.listSynapsePrompts()
    const next = list.filter((x) => x.id !== id)
    if (next.length === list.length) return false
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(next, null, 2))
    return true
  }

  // ── 4. Mind Space & Visual Knowledge Graph (「图」) ──

  async listMindMaps(): Promise<MindMapDoc[]> {
    const dir = join(this.libraryRoot, MINDMAPS_SUBDIR)
    if (!existsSync(dir)) return []
    const files = await readdir(dir).catch(() => [] as string[])
    const docs: MindMapDoc[] = []
    for (const f of files) {
      if (!f.endsWith('.json')) continue
      try {
        docs.push(JSON.parse(await readFile(join(dir, f), 'utf8')) as MindMapDoc)
      } catch {
        // Ignore broken mindmap json
      }
    }
    return docs.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async saveMindMap(doc: Partial<MindMapDoc> & { title: string; root: MindMapNode }): Promise<MindMapDoc> {
    await this.initialize()
    const now = Date.now()
    const id = doc.id?.trim() || `mind-${randomUUID().slice(0, 8)}`
    const full: MindMapDoc = {
      id,
      title: doc.title.trim() || '未命名思维导图',
      description: doc.description,
      linkedArchiveId: doc.linkedArchiveId,
      root: doc.root,
      createdAt: doc.createdAt ?? now,
      updatedAt: now,
    }
    await atomicWriteUtf8(join(this.libraryRoot, MINDMAPS_SUBDIR, `${id}.json`), JSON.stringify(full, null, 2))
    return full
  }

  async attachHighlightToMindMap(
    highlightId: string,
    mindMapId?: string,
    parentNodeId?: string,
  ): Promise<{ mindMap: MindMapDoc; highlight: OptimizedHighlight }> {
    const highlights = await this.getAllHighlights()
    const hl = highlights.find((h) => h.id === highlightId)
    if (!hl) throw new Error(`未找到高亮卡片: ${highlightId}`)

    const maps = await this.listMindMaps()
    let targetMap = mindMapId ? maps.find((m) => m.id === mindMapId) : maps[0]
    if (!targetMap) {
      targetMap = await this.saveMindMap({
        title: `${hl.sourceTitle || '阅读摘录'} 思维导图`,
        linkedArchiveId: hl.archiveId,
        root: { id: 'root', text: hl.sourceTitle || '核心主题', children: [] },
      })
    }

    const newNode: MindMapNode = {
      id: `node-${randomUUID().slice(0, 6)}`,
      text: hl.cardTitle?.trim() || hl.content.slice(0, 38) + (hl.content.length > 38 ? '…' : ''),
      note: hl.content,
      linkedHighlightId: hl.id,
      linkedArchiveId: hl.archiveId,
      color: '#6366f1',
      children: [],
    }

    const insertInto = (node: MindMapNode): boolean => {
      if (!parentNodeId || node.id === parentNodeId) {
        node.children.push(newNode)
        return true
      }
      for (const child of node.children) {
        if (insertInto(child)) return true
      }
      return false
    }
    if (!insertInto(targetMap.root)) {
      targetMap.root.children.push(newNode)
    }

    const savedMap = await this.saveMindMap(targetMap)
    const savedHl = await this.upsertHighlight({
      ...hl,
      linkedMindMapIds: [...(hl.linkedMindMapIds ?? []), savedMap.id],
    })
    return { mindMap: savedMap, highlight: savedHl }
  }

  exportMindMapAsMermaid(doc: MindMapDoc): string {
    const lines = ['mindmap']
    const walk = (node: MindMapNode, indent: number) => {
      const safe = node.text.replace(/[()[\]{}"`]/g, ' ').trim() || '节点'
      const pad = '  '.repeat(indent)
      lines.push(indent === 1 ? `${pad}root((${safe}))` : `${pad}${safe}`)
      for (const c of node.children) walk(c, indent + 1)
    }
    walk(doc.root, 1)
    return lines.join('\n')
  }

  // ── 5. Smart Lookup, Activity Stats & Global Cross-Space Search (「查 & 统」) ──

  async lookupTerm(rawTerm: string): Promise<LookupResult> {
    const term = rawTerm.trim()
    const key = term.toLowerCase()
    const entry = BUILTIN_LEXICON[key]
    const related = await this.getAllHighlights({ query: term, limit: 5 })
    return {
      term,
      phonetic: entry?.phonetic,
      definitions: entry?.defs ?? [
        `知识库内共检索到 ${related.length} 处包含「${term}」的上下文语境摘录。可点击「让 AI 深度解析」结合当前段落推导精确释义。`,
      ],
      relatedHighlights: related.map((h) => ({
        id: h.id,
        content: h.content,
        sourceTitle: h.sourceTitle || h.filePath,
        filePath: h.filePath,
      })),
    }
  }

  async recordReadingActivity(delta: {
    readingMinutes?: number
    highlightsCreated?: number
    notesCreated?: number
  }): Promise<void> {
    const p = join(this.libraryRoot, ACTIVITY_LOG_REL)
    let days: ReadingActivityDay[] = []
    if (existsSync(p)) {
      try {
        days = JSON.parse(await readFile(p, 'utf8')) as ReadingActivityDay[]
      } catch {
        days = []
      }
    }
    const today = new Date().toISOString().slice(0, 10)
    const idx = days.findIndex((d) => d.date === today)
    if (idx >= 0) {
      days[idx] = {
        date: today,
        readingMinutes: days[idx].readingMinutes + (delta.readingMinutes ?? 0),
        highlightsCreated: days[idx].highlightsCreated + (delta.highlightsCreated ?? 0),
        notesCreated: days[idx].notesCreated + (delta.notesCreated ?? 0),
      }
    } else {
      days.push({
        date: today,
        readingMinutes: delta.readingMinutes ?? 0,
        highlightsCreated: delta.highlightsCreated ?? 0,
        notesCreated: delta.notesCreated ?? 0,
      })
    }
    if (days.length > 90) days = days.slice(days.length - 90)
    await atomicWriteUtf8(p, JSON.stringify(days, null, 2))
  }

  async getActivityDays(): Promise<ReadingActivityDay[]> {
    const p = join(this.libraryRoot, ACTIVITY_LOG_REL)
    if (!existsSync(p)) return []
    try {
      return JSON.parse(await readFile(p, 'utf8')) as ReadingActivityDay[]
    } catch {
      return []
    }
  }

  async globalSearch(rawQuery: string): Promise<GlobalSearchResult> {
    const query = rawQuery.trim()
    const [archives, highlights, quickNotes, mindMaps] = await Promise.all([
      this.listArchives({ query }),
      this.getAllHighlights({ query, limit: 30 }),
      this.listQuickNotes(),
      this.listMindMaps(),
    ])
    const qLower = query.toLowerCase()
    const matchedQuick = quickNotes.filter(
      (n) => qLower === '' || `${n.title}\n${n.content}\n${n.tags.join(' ')}`.toLowerCase().includes(qLower),
    )

    const matchedNodes: GlobalSearchResult['mindMaps'] = []
    for (const doc of mindMaps) {
      const walk = (n: MindMapNode) => {
        if (qLower === '' || `${n.text}\n${n.note ?? ''}`.toLowerCase().includes(qLower)) {
          matchedNodes.push({ docId: doc.id, docTitle: doc.title, nodeId: n.id, nodeText: n.text })
        }
        for (const c of n.children) walk(c)
      }
      walk(doc.root)
    }

    return {
      query,
      archives: archives.slice(0, 15),
      highlights,
      quickNotes: matchedQuick.slice(0, 15),
      mindMaps: matchedNodes.slice(0, 15),
    }
  }

  async exportFullBackupBundle(): Promise<Record<string, unknown>> {
    const [archives, highlights, quickNotes, synapse, mindMaps, activity] = await Promise.all([
      this.listArchives(),
      this.getAllHighlights({ limit: 2000 }),
      this.listQuickNotes(),
      this.listSynapsePrompts(),
      this.listMindMaps(),
      this.getActivityDays(),
    ])
    return {
      schema: 'readingspace.dsh.backup.v1',
      exportedAt: new Date().toISOString(),
      libraryName: this.getLibraryName(),
      counts: {
        archives: archives.length,
        highlights: highlights.length,
        quickNotes: quickNotes.length,
        mindMaps: mindMaps.length,
      },
      archives,
      highlights,
      quickNotes,
      synapse,
      mindMaps,
      activity,
    }
  }

  // ── 6. Opt-in External Ecosystem Connectors (Mode B Sync + Web/MN Importers) ──

  /**
   * Mode B: Keep DSH's own standalone library untouched in structure, and
   * import/export highlights & notes with an external Obsidian ReadingSpace Vault on demand!
   */
  async syncWithExternalObsidianVault(
    externalVaultPath: string,
    direction: 'import' | 'export' | 'both',
  ): Promise<{ importedHighlights: number; exportedHighlights: number }> {
    const extStore = new ReadingSpaceVaultStore(resolve(externalVaultPath), { allowStandaloneSeed: false })
    await extStore.initialize()

    let importedHighlights = 0
    let exportedHighlights = 0

    if (direction === 'import' || direction === 'both') {
      const extHighlights = await extStore.getAllHighlights({ limit: 500 })
      for (const h of extHighlights) {
        await this.upsertHighlight(
          {
            ...h,
            sourceKind: 'obsidian',
          },
          { preserveExistingComments: true },
        )
        importedHighlights++
      }
    }

    if (direction === 'export' || direction === 'both') {
      const myHighlights = await this.getAllHighlights({ limit: 500 })
      for (const h of myHighlights) {
        await extStore.upsertHighlight(h, { preserveExistingComments: true })
        exportedHighlights++
      }
    }

    return { importedHighlights, exportedHighlights }
  }

  async upsertWebPage(payload: WebPageUpsertPayload): Promise<{
    pageId: string
    notePath: string
    annotationCount: number
    syncedAt: string
  }> {
    const page = payload.page
    const syncedAt = new Date().toISOString()
    const activeAnns = (payload.annotations ?? []).filter((a) => a.status === 'active')
    const bodyLines = [
      `# ${page.title || '网页剪藏'}`,
      '',
      `> 来源：${page.canonicalUrl || page.url}`,
      '',
      ...(page.pageNote ? [page.pageNote, ''] : []),
      ...activeAnns.map((a) => `> ${a.quote}${a.comment ? `\n>\n> — 批注：${a.comment}` : ''}\n`),
      ...(payload.pageSnapshot?.textContent ? ['## 正文快照', '', payload.pageSnapshot.textContent] : []),
    ]

    const arc = await this.createOrUpdateArchiveDocument({
      id: `arc-web-${hashFilePath(page.pageId || page.url)}`,
      title: page.title || '网页剪藏',
      author: page.author,
      itemType: 'article',
      sourceUrl: page.canonicalUrl || page.url,
      content: bodyLines.join('\n'),
      tags: page.tags ?? ['网页剪藏'],
    })

    for (const ann of activeAnns) {
      await this.upsertHighlight(
        {
          id: `web:${ann.annotationId}`,
          archiveId: arc.id,
          filePath: arc.notePath,
          sourceTitle: arc.title,
          content: ann.quote,
          style: ann.style ?? 'highlight',
          color: ann.color,
          sourceKind: 'web',
          comments: ann.comment
            ? [
                {
                  id: `web-cmt:${ann.annotationId}`,
                  content: ann.comment,
                  type: 'manual',
                  timestamp: syncedAt,
                  created: Date.now(),
                  updated: Date.now(),
                },
              ]
            : [],
        },
        { preserveExistingComments: true },
      )
    }

    return {
      pageId: page.pageId,
      notePath: arc.notePath,
      annotationCount: activeAnns.length,
      syncedAt,
    }
  }

  async importMarginNotePackage(pkg: MarginNoteExportPackage): Promise<{
    ok: true
    markdownPath: string
    importedHighlights: number
    updatedAt: number
    warnings: string[]
  }> {
    if (pkg?.schema !== MARGINNOTE_EXPORT_SCHEMA) {
      throw new Error(`Unsupported MarginNote schema: "${String(pkg?.schema)}"`)
    }
    await this.initialize()
    const doc = pkg.documents?.[0]
    const mnDocMd5 = doc?.mnDocMd5 || pkg.excerpts?.[0]?.mnDocMd5 || 'unknown'
    const docTitle = doc?.title || doc?.fileName?.replace(/\.pdf$/i, '') || `PDF-${mnDocMd5.slice(0, 8)}`
    const folder = normalizeRelPath(pkg.destination?.markdownFolder || 'Library/Books')
    const markdownPath = `${folder}/${sanitizeFileName(docTitle)}.md`
    const cardsById = new Map((pkg.cards ?? []).map((c) => [c.mnNoteId ?? '', c]))
    const excerpts = (pkg.excerpts ?? []).filter((e) => (e.text ?? '').trim() !== '')

    const managedLines = [MN_MANAGED_START, '']
    let count = 0
    const now = Date.now()

    for (const ex of excerpts) {
      const noteId = ex.mnNoteId || sha256Hex(`${mnDocMd5}:${ex.text}`).slice(0, 12)
      const card = cardsById.get(noteId)
      managedLines.push(`### ${card?.title || (ex.range?.startPage ? `P.${ex.range.startPage}` : '摘录')}`)
      managedLines.push('', `> ${(ex.text ?? '').trim()}`, '')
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

      await this.upsertHighlight(
        {
          id: `mn:${noteId}`,
          filePath: markdownPath,
          sourceTitle: docTitle,
          cardTitle: card?.title,
          content: (ex.text ?? '').trim(),
          pageNumber: ex.range?.startPage,
          sourceKind: 'marginnote',
          tags: card?.tags ?? [],
          comments,
        },
        { preserveExistingComments: true },
      )
      count++
    }
    managedLines.push(MN_MANAGED_END)
    const managedBlock = managedLines.join('\n')
    const absMd = this.resolveSafe(markdownPath)
    if (existsSync(absMd)) {
      const prev = await readFile(absMd, 'utf8')
      const s = prev.indexOf(MN_MANAGED_START)
      const e = prev.indexOf(MN_MANAGED_END)
      const next =
        s >= 0 && e > s
          ? `${prev.slice(0, s)}${managedBlock}${prev.slice(e + MN_MANAGED_END.length)}`
          : `${prev.trimEnd()}\n\n${managedBlock}\n`
      await atomicWriteUtf8(absMd, next)
    } else {
      await this.createOrUpdateArchiveDocument({
        id: `arc-mn-${mnDocMd5.slice(0, 10)}`,
        title: docTitle,
        itemType: 'pdf',
        content: `# ${docTitle}\n\n${managedBlock}\n`,
      })
    }
    return { ok: true, markdownPath, importedHighlights: count, updatedAt: now, warnings: [] }
  }

  async listFolders(): Promise<Array<{ path: string; name: string; parentPath: string; depth: number }>> {
    const out: Array<{ path: string; name: string; parentPath: string; depth: number }> = []
    const walk = async (relDir: string, depth: number) => {
      if (depth > 3) return
      const absDir = relDir === '' ? this.libraryRoot : join(this.libraryRoot, relDir)
      const items = await readdir(absDir, { withFileTypes: true }).catch(() => [])
      for (const e of items) {
        if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue
        const child = relDir === '' ? e.name : `${relDir}/${e.name}`
        out.push({ path: child, name: e.name, parentPath: relDir, depth })
        await walk(child, depth + 1)
      }
    }
    await walk('', 0)
    return out
  }

  async getOverview(bridge: BridgeRuntimeStatus, isStandaloneMode = true): Promise<ReadingSpaceOverview> {
    const [archives, highlights, quickNotes, synapse, mindMaps, activityDays] = await Promise.all([
      this.listArchives(),
      this.getAllHighlights(),
      this.listQuickNotes(),
      this.listSynapsePrompts(),
      this.listMindMaps(),
      this.getActivityDays(),
    ])

    const byStyle: Record<AnnotationStyle, number> = {
      highlight: 0,
      underline: 0,
      wavy: 0,
    }
    for (const h of highlights) {
      const s = h.style ?? 'highlight'
      byStyle[s] = (byStyle[s] ?? 0) + 1
    }

    const activeDaysCount = activityDays.filter(
      (d) => d.readingMinutes > 0 || d.highlightsCreated > 0 || d.notesCreated > 0,
    ).length
    const reviewHighlight =
      highlights.length > 0 ? highlights[new Date().getDate() % highlights.length] : null

    return {
      libraryName: this.getLibraryName(),
      activeLibraryPath: this.libraryRoot,
      isStandaloneMode,
      totalArchives: archives.length,
      readingArchives: archives.filter((a) => a.readingStatus === 'reading').length,
      finishedArchives: archives.filter((a) => a.readingStatus === 'finished').length,
      totalHighlights: highlights.length,
      byStyle,
      totalQuickNotes: quickNotes.length,
      pendingTodos: quickNotes.filter((q) => q.kind === 'todo' && !q.completed).length,
      totalSynapseItems: synapse.length,
      totalMindMaps: mindMaps.length,
      streakDays: activeDaysCount,
      activityDays,
      recentArchives: archives.slice(0, 8),
      recentHighlights: highlights.slice(0, 12),
      reviewHighlight,
      recentQuickNotes: quickNotes.slice(0, 8),
      mindMaps,
      bridge,
    }
  }
}
