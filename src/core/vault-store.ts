import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, normalize, posix, relative, resolve, sep } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { fetchAndExtractWebArticle } from '../host/web-extractor.ts'
import { extractEpubCoverImage, extractEpubPlainText, inspectEpubBook } from './epub-service.ts'
import {
  compareHighlightBookOrder,
  inferChapterOrderFromTitle,
  parseWeReadRangeOffsets,
  resolveHighlightChapterOrder,
} from './book-order.ts'
import { moveListItem } from './list-order.ts'
import { isLookupMarkDue } from './lookup-review.ts'
import { buildSeedLibrary, SEED_HIGHLIGHTS } from './seed.ts'
import { translate, type LocaleId } from '../i18n/engine.ts'
import { RsApiError } from '../i18n/errors.ts'
import {
  MARGINNOTE_EXPORT_SCHEMA,
  type AnnotationStyle,
  type ArchiveItem,
  type ArchiveItemType,
  type ArchiveNoteMetrics,
  type BackupImportResult,
  type BackupRestoreMode,
  type BridgeRuntimeStatus,
  type DiscoveredVault,
  type EpubBookSummary,
  type ExcerptAutoMindGroupMode,
  type ExcerptAutoMindWriteAction,
  type FileMappingData,
  type GlobalSearchResult,
  type HighlightColor,
  type HighlightFeatureFilter,
  type HighlightSortBy,
  type HighlightSourceKind,
  type HighlightSpaceData,
  type LookupMarkRecord,
  type LookupResult,
  type MarginNoteExportPackage,
  type MindMapDoc,
  type MindMapNode,
  type OptimizedComment,
  type OptimizedHighlight,
  type PomodoroHistoryEntry,
  type QuickNotePayload,
  type QuickNoteRecord,
  type ReadingActivityDay,
  type ReadingSpaceOverview,
  type ReadingStatus,
  type SortDirection,
  type SynapsePromptItem,
  type VisualChartDoc,
  type VocabMasteryLevel,
  type WeReadImportPreview,
  type WeReadImportResult,
  type WeReadParsedEntry,
  type WeReadRemoteBookPreview,
  type WeReadRemoteDeletePolicy,
  type WebPageUpsertPayload,
} from './types.ts'

import {
  MAX_VISUAL_WIDGET_SUMMARY,
  MAX_VISUAL_WIDGET_TITLE,
  normalizeVisualChartKind,
  sanitizeVisualWidgetHtml,
} from './visual-widget.ts'

const STORAGE_DIR = '.reading-space'
const HIGHLIGHTS_SUBDIR = `${STORAGE_DIR}/highlights`
const METADATA_SUBDIR = `${STORAGE_DIR}/metadata`
const MINDMAPS_SUBDIR = `${STORAGE_DIR}/mindmaps`
const VISUAL_CHARTS_SUBDIR = `${STORAGE_DIR}/visual-charts`
const ESSENCE_NOTES_SUBDIR = `${STORAGE_DIR}/essence-notes`
const AUDIO_CACHE_SUBDIR = `${STORAGE_DIR}/audio-cache`
const COVERS_SUBDIR = `${STORAGE_DIR}/covers`
const WEREAD_ASSETS_SUBDIR = `${STORAGE_DIR}/weread-assets`
const MEDIA_ASSETS_SUBDIR = `${STORAGE_DIR}/media-assets`
const POMODORO_SUBDIR = `${STORAGE_DIR}/pomodoro`
const POMODORO_HISTORY_REL = `${POMODORO_SUBDIR}/history.json`
const FILE_MAPPING_REL = `${METADATA_SUBDIR}/file-mapping.json`
const ARCHIVES_INDEX_REL = `${METADATA_SUBDIR}/archives-index.json`
const QUICKNOTE_INDEX_REL = `${METADATA_SUBDIR}/quicknote-index.json`
const ACTIVITY_LOG_REL = `${METADATA_SUBDIR}/reading-activity.json`
const LOOKUP_MARKS_REL = `${METADATA_SUBDIR}/lookup-marks.json`
const VISUAL_CHARTS_META_REL = `${METADATA_SUBDIR}/visual-charts-meta.json`
const VISUAL_CHART_TOMBSTONES_REL = `${METADATA_SUBDIR}/visual-chart-tombstones`
const NOTICE_RECEIPTS_REL = METADATA_SUBDIR + '/notice-receipts'
const BACKUP_RESTORE_RESULT_REL = METADATA_SUBDIR + '/last-backup-restore.json'
const visualChartWrites = new Map<string, Promise<unknown>>()
const SYNAPSE_BUFFER_REL = `${STORAGE_DIR}/synapse-buffer.json`
// i18n-ignore: canonical vault path
const CHAT_PDF_DIR = 'Library/Books/对话导入'
const MN_MANAGED_START = '<!-- reading-space-mn-export:start -->'
const MN_MANAGED_END = '<!-- reading-space-mn-export:end -->'
const WEREAD_MANAGED_START = '<!-- reading-space-weread-sync:start -->'
const WEREAD_MANAGED_END = '<!-- reading-space-weread-sync:end -->'
// i18n-ignore: canonical weread system tag
const WEREAD_REMOTE_DELETED_TAG = '远端已删'

function weReadDoodleDirectory(archiveId: string, bookId: string): string {
  return archiveId.startsWith('arc-weread-account-') ? archiveId : bookId.replace(/[^\w-]/g, '_')
}

function isWeReadComment(comment: OptimizedComment): boolean {
  return comment.id.startsWith('wr-cmt:') || Boolean(comment.wereadSourceId)
}

function legacyWeReadCommentId(cardId: string, content: string): string {
  return `wr-cmt:${hashFilePath(`${cardId}::${content}`)}`
}

function mergeWeReadMarkdown(existing: string, title: string, managed: string, cards: OptimizedHighlight[]): string {
  // Replace only one intact block. A partial delimiter in a user's legacy text must never claim the rest of the file.
  const block = /^<!-- reading-space-weread-sync:start -->\r?$\n(?:(?!^<!-- reading-space-weread-sync:start -->\r?$)[\s\S])*?^<!-- reading-space-weread-sync:end -->\r?$/m
  if (block.test(existing)) return existing.replace(block, () => existing.includes('\r\n') ? managed.replace(/\r?\n/g, '\r\n') : managed)
  const heading = `# ${title}`
  if (!existing) return `${heading}\n\n${managed}\n`

  // The old writer used blank-line-delimited paragraphs. Remove only recognized generated paragraphs.
  // Unrecognized text (including old book reviews that exist only in the document) stays in the file.
  const known = new Set<string>()
  const legacyHeader = /^> 来源：微信读书在线同步(?: · 作者：[^\n]*)? · 共 \d+ 条划线(?:、\d+ (?:条想法|幅涂鸦笔记))*$/
  const paragraphs = existing.split(/((?:\r?\n){2,})/)
  const comparable = paragraphs.map((part, i) => i % 2 ? '' : part.replace(/\r\n/g, '\n').trimEnd())
  const headerIndex = comparable.findIndex((part) => legacyHeader.test(part))
  if (headerIndex !== -1) {
    // i18n-ignore: legacy weread markdown parser
    const chapters = new Set(cards.map((card) => card.meta?.chapterTitle || '精选划线与想法'))
    for (const chapter of chapters) known.add(`## ${chapter}`)
    for (const card of cards) {
      known.add(`> ${card.content.replace(/\n/g, '\n> ')}`)
      for (const comment of card.comments ?? []) {
        if (!isWeReadComment(comment)) continue
        const original = comment.wereadOriginalContent ?? comment.content
        // i18n-ignore: legacy weread markdown parser
        known.add(`**想法批注**：${original}`)
        // i18n-ignore: legacy weread markdown parser
        known.add(`**想法批注** (${comment.timestamp.slice(0, 10)})：${original}`)
      }
    }
    // i18n-ignore: legacy weread markdown parser
    known.add('本书尚无同步的划线或想法。')
  }
  const counts = new Map<string, number>()
  for (const part of comparable) counts.set(part, (counts.get(part) ?? 0) + 1)
  const kept = paragraphs.flatMap((part, i) => {
    if (i % 2) return []
    const value = comparable[i]
    if ((i === 0 && value === heading) || i === headerIndex ||
      (headerIndex >= 0 && i > headerIndex && known.has(value) && counts.get(value) === 1)) return []
    return [part, paragraphs[i + 1] ?? '']
  }).join('')
  return `${heading}\n\n${managed}\n${kept ? `\n${kept}` : ''}`
}

function archiveIdForFile(relPath: string): string {
  const pdfHash = relPath.startsWith(`${CHAT_PDF_DIR}/`)
    ? /^([a-f0-9]{64})\.pdf$/.exec(relPath.slice(CHAT_PDF_DIR.length + 1))?.[1]
    : undefined
  return pdfHash ? `arc-pdf-${pdfHash}` : `arc-${hashFilePath(relPath)}`
}

function getBuiltinLexicon(locale: LocaleId = 'zh-CN'): Record<string, { phonetic?: string; defs: string[] }> {
  return {
    harness: {
      phonetic: '/ˈhɑːrnɪs/',
      defs: [
        translate(locale, 'host.vault.lexicon.harnessDef1'),
        translate(locale, 'host.vault.lexicon.harnessDef2'),
      ],
    },
    cordis: {
      phonetic: '/ˈkɔːrdɪs/',
      defs: [translate(locale, 'host.vault.lexicon.cordisDef1')],
    },
    synapse: {
      phonetic: '/ˈsɪnæps/',
      defs: [translate(locale, 'host.vault.lexicon.synapseDef1')],
    },
    zettelkasten: {
      phonetic: '/ˈtsɛtlˌkɑːstən/',
      defs: [translate(locale, 'host.vault.lexicon.zettelkastenDef1')],
    },
    idempotent: {
      phonetic: '/ˌaɪdɛmˈpoʊtənt/',
      defs: [translate(locale, 'host.vault.lexicon.idempotentDef1')],
    },
  }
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

export async function atomicWriteUtf8(absPath: string, content: string): Promise<void> {
  await mkdir(dirname(absPath), { recursive: true })
  const tmpPath = `${absPath}.tmp.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  await writeFile(tmpPath, content, 'utf8')
  await rename(tmpPath, absPath)
}

function stripHtmlToReadableMarkdown(
  html: string,
  locale: LocaleId = 'zh-CN',
): { title: string; author?: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const rawTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim())
    : translate(locale, 'host.vault.webArticleDefaultTitle')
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
    ...(process.env.APPDATA ? [join(process.env.APPDATA, 'obsidian', 'obsidian.json')] : []),
    join(home, 'AppData', 'Roaming', 'obsidian', 'obsidian.json'),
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

export function normalizeAnnotationStyle(raw: unknown): AnnotationStyle {
  if (raw === 'underline' || raw === 'wavy' || raw === 'highlight') return raw
  return 'highlight'
}

/**
 * Parse WeChat Reading (微信读书 WeRead) exported notes from:
 * 1) Standard App / Web clipboard export (`《书名》` + `◆ 章节` + `◆ YYYY/MM/DD 发表想法` + `原文：...` + `◆ 纯划线`)
 * 2) Markdown quote exports (`# 书名` + `## 章节` + `> 划线` + `- 想法：...`)
 * 3) JSON exports (`{ book, bookmarks/highlights, reviews }` or array)
 */
export function parseWeReadExportText(
  rawInput: string,
  overrideTitle?: string,
  overrideAuthor?: string,
  locale: LocaleId = 'zh-CN',
): WeReadImportPreview {
  const defaultTitle = translate(locale, 'host.vault.wereadNotesDefaultTitle')
  const raw = String(rawInput || '').replace(/\r\n/g, '\n').trim()
  if (!raw) {
    return {
      bookTitle: overrideTitle?.trim() || defaultTitle,
      author: overrideAuthor?.trim() || undefined,
      chapterCount: 0,
      highlightCount: 0,
      thoughtCount: 0,
      entries: [],
    }
  }

  // 1) JSON format support
  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as unknown
      const entries: WeReadParsedEntry[] = []
      let jsonTitle = ''
      let jsonAuthor = ''
      if (Array.isArray(parsed)) {
        for (const row of parsed) {
          if (!row || typeof row !== 'object') continue
          const r = row as Record<string, unknown>
          const quote = String(r.markText || r.quote || r.content || r.text || '').trim()
          const thought = String(r.thought || r.review || r.abstract || r.comment || '').trim()
          const chapter = String(r.chapterTitle || r.chapter || '').trim()
          if (quote) {
            entries.push({
              quote,
              ...(thought && thought !== quote ? { thought } : {}),
              ...(chapter ? { chapter } : {}),
            })
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>
        const book = (obj.book ?? {}) as Record<string, unknown>
        jsonTitle = String(book.title || obj.title || obj.bookTitle || '').trim()
        jsonAuthor = String(book.author || obj.author || '').trim()
        const bookmarks = Array.isArray(obj.bookmarks)
          ? obj.bookmarks
          : Array.isArray(obj.highlights)
            ? obj.highlights
            : []
        const reviews = Array.isArray(obj.reviews)
          ? obj.reviews
          : Array.isArray(obj.thoughts)
            ? obj.thoughts
            : []
        for (const bm of bookmarks) {
          if (!bm || typeof bm !== 'object') continue
          const b = bm as Record<string, unknown>
          const quote = String(b.markText || b.quote || b.content || '').trim()
          const chapter = String(b.chapterTitle || b.chapter || '').trim()
          if (quote) entries.push({ quote, ...(chapter ? { chapter } : {}) })
        }
        for (const rv of reviews) {
          if (!rv || typeof rv !== 'object') continue
          const v = rv as Record<string, unknown>
          const inner = (v.review && typeof v.review === 'object' ? v.review : v) as Record<string, unknown>
          const quote = String(inner.abstract || inner.markText || inner.quote || '').trim()
          const thought = String(inner.content || inner.thought || '').trim()
          const chapter = String(inner.chapterTitle || inner.chapter || '').trim()
          if (quote || thought) {
            entries.push({
              quote: quote || thought,
              ...(quote && thought ? { thought } : {}),
              ...(chapter ? { chapter } : {}),
            })
          }
        }
      }
      if (entries.length > 0) {
        const chapters = new Set(entries.map((e) => e.chapter).filter(Boolean))
        return {
          bookTitle:
            overrideTitle?.trim() ||
            jsonTitle.replace(/^[《「]|[》」]$/g, '').trim() ||
            defaultTitle,
          author: overrideAuthor?.trim() || jsonAuthor || undefined,
          chapterCount: Math.max(1, chapters.size),
          highlightCount: entries.length,
          thoughtCount: entries.filter((e) => Boolean(e.thought)).length,
          entries,
        }
      }
    } catch {
      // Fall through to text parser
    }
  }

  // 2) Standard WeRead `◆` clipboard format
  if (raw.includes('◆')) {
    const firstDiamondIdx = raw.indexOf('◆')
    const headerLines = raw
      .slice(0, firstDiamondIdx)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^\d+\s*个?(?:笔记|划线|想法)/.test(l) && !/^点评/.test(l))

    const rawBookTitle = (headerLines[0] || '')
      .replace(/^#+\s*/, '')
      .replace(/^[《「『]+|[》」』]+$/g, '')
      .trim()
    const rawAuthor = (headerLines[1] || '')
      .replace(/^(?:作者|著)[:：\s]*/, '')
      .trim()

    const rawBlocks = raw
      .slice(firstDiamondIdx)
      .split(/\n(?=(?:◆\s*|\d{4}[./-]\d{1,2}[./-]\d{1,2}\s*发表想法|发表想法[:：\s]|发表想法$))/m)
      .map((b) => b.replace(/^◆\s*/, '').trim())
      .filter(Boolean)

    const isLikelyChapterHeading = (block: string, idx: number, total: number): boolean => {
      if (block.includes('\n')) return false
      if (/发表想法/.test(block)) return false
      if (/^(?:第[一二三四五六七八九十百千万0-9]+[章节部篇回卷讲]|Chapter\s+\d+|Part\s+\d+|序言?|前言|导言|引言|结语|后记|跋|附录|目录)/i.test(block)) {
        return true
      }
      // Short single line without sentence-ending punctuation followed by another block
      if (
        total > 1 &&
        idx < total - 1 &&
        block.length <= 26 &&
        !/[。！？.!?;；”"’']$/.test(block)
      ) {
        return true
      }
      return false
    }

    const entries: WeReadParsedEntry[] = []
    let currentChapter = ''

    for (let i = 0; i < rawBlocks.length; i++) {
      const block = rawBlocks[i]
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
      if (lines.length === 0) continue

      const firstLine = lines[0]
      // Case A: `2024/05/12 发表想法`
      const thoughtHeaderMatch = firstLine.match(/^(\d{4}[./-]\d{1,2}[./-]\d{1,2})?\s*发表想法[:：]?\s*(.*)$/)
      if (thoughtHeaderMatch) {
        const ts = thoughtHeaderMatch[1] || undefined
        const restLines = [thoughtHeaderMatch[2], ...lines.slice(1)].map((l) => l.trim()).filter(Boolean)
        // i18n-ignore: weread export format parser
        const origIdx = restLines.findIndex((l) => /^(?:原文|>\s*原文)[:：]?/.test(l) || l.startsWith('原文：') || l.startsWith('原文:'))
        if (origIdx >= 0) {
          const thought = restLines.slice(0, origIdx).join('\n').trim()
          const quote = restLines
            .slice(origIdx)
            .join('\n')
            .replace(/^(?:>\s*)?原文[:：]\s*/, '')
            .trim()
          if (quote || thought) {
            entries.push({
              quote: quote || thought,
              ...(quote && thought ? { thought } : {}),
              ...(currentChapter ? { chapter: currentChapter } : {}),
              ...(ts ? { timestamp: ts } : {}),
            })
          }
          continue
        }
        const combined = restLines.join('\n').trim()
        if (combined) {
          entries.push({
            quote: combined,
            thought: combined,
            ...(currentChapter ? { chapter: currentChapter } : {}),
            ...(ts ? { timestamp: ts } : {}),
          })
        }
        continue
      }

      if (isLikelyChapterHeading(block, i, rawBlocks.length)) {
        currentChapter = firstLine
        continue
      }

      // Case B: Quote block optionally containing trailing `想法：...`
      const inlineThoughtIdx = lines.findIndex((l, li) => li > 0 && /^(?:想法|批注|笔记)[:：]/.test(l))
      if (inlineThoughtIdx > 0) {
        const quote = lines.slice(0, inlineThoughtIdx).join('\n').replace(/^>\s*/gm, '').trim()
        const thought = lines
          .slice(inlineThoughtIdx)
          .join('\n')
          .replace(/^(?:想法|批注|笔记)[:：]\s*/, '')
          .trim()
        if (quote) {
          entries.push({
            quote,
            ...(thought ? { thought } : {}),
            ...(currentChapter ? { chapter: currentChapter } : {}),
          })
        }
      } else {
        const cleanQuote = block.replace(/^>\s*/gm, '').trim()
        if (cleanQuote) {
          entries.push({
            quote: cleanQuote,
            ...(currentChapter ? { chapter: currentChapter } : {}),
          })
        }
      }
    }

    const chapters = new Set(entries.map((e) => e.chapter).filter(Boolean))
    return {
      bookTitle: overrideTitle?.trim() || rawBookTitle || defaultTitle,
      author: overrideAuthor?.trim() || rawAuthor || undefined,
      chapterCount: Math.max(entries.length > 0 ? 1 : 0, chapters.size),
      highlightCount: entries.length,
      thoughtCount: entries.filter((e) => Boolean(e.thought)).length,
      entries,
    }
  }

  // 3) Markdown blockquote / plain lines fallback
  const lines = raw.split('\n')
  let mdTitle = ''
  let mdAuthor = ''
  let currentChapter = ''
  const entries: WeReadParsedEntry[] = []
  let quoteBuffer: string[] = []

  const flushQuote = (thought?: string) => {
    const q = quoteBuffer.join('\n').trim()
    quoteBuffer = []
    if (q) {
      entries.push({
        quote: q,
        ...(thought ? { thought } : {}),
        ...(currentChapter ? { chapter: currentChapter } : {}),
      })
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushQuote()
      continue
    }
    if (line.startsWith('# ') && !mdTitle) {
      flushQuote()
      mdTitle = line.slice(2).replace(/^[《「]|[》」]$/g, '').trim()
      continue
    }
    if (/^#{2,4}\s+/.test(line)) {
      flushQuote()
      currentChapter = line.replace(/^#{2,4}\s+/, '').trim()
      continue
    }
    const authorMatch = line.match(/^(?:-\s*)?(?:作者|Author)[:：]\s*(.+)$/i)
    if (authorMatch && !mdAuthor && entries.length === 0) {
      mdAuthor = authorMatch[1].trim()
      continue
    }
    if (line.startsWith('>')) {
      quoteBuffer.push(line.replace(/^>\s?/, ''))
      continue
    }
    const thoughtMatch = line.match(/^(?:[-*]\s*)?(?:\*\*)?(?:想法|批注|思考|点评)(?:\*\*)?[:：]\s*(.+)$/)
    if (thoughtMatch) {
      if (quoteBuffer.length > 0) {
        flushQuote(thoughtMatch[1].trim())
      } else if (entries.length > 0 && !entries[entries.length - 1].thought) {
        entries[entries.length - 1].thought = thoughtMatch[1].trim()
      }
      continue
    }
    if (!mdTitle && entries.length === 0 && line.startsWith('《') && line.endsWith('》')) {
      mdTitle = line.slice(1, -1).trim()
      continue
    }
  }
  flushQuote()

  const chapters = new Set(entries.map((e) => e.chapter).filter(Boolean))
  return {
    bookTitle: overrideTitle?.trim() || mdTitle || defaultTitle,
    author: overrideAuthor?.trim() || mdAuthor || undefined,
    chapterCount: Math.max(entries.length > 0 ? 1 : 0, chapters.size),
    highlightCount: entries.length,
    thoughtCount: entries.filter((e) => Boolean(e.thought)).length,
    entries,
  }
}

/**
 * Safely map canonical `HighlightColor` names, custom palette hex IDs (`c-#rrggbb`),
 * AND arbitrary CSS hex/rgb strings imported from external Obsidian ReadingSpace vaults
 * (e.g. `#fffb8f`, `#f3aebe`, `#ccfdc4`) so UI tokens and filters never crash on unknown strings.
 */
export function normalizeHighlightColor(raw: unknown): HighlightColor {
  if (raw === 'yellow' || raw === 'green' || raw === 'purple' || raw === 'blue' || raw === 'red') {
    return raw
  }
  if (typeof raw !== 'string') return 'yellow'
  const s = raw.trim().toLowerCase()
  if (s === '') return 'yellow'
  if (/^c-#[0-9a-f]{6}$/.test(s)) {
    return s as HighlightColor
  }
  if (s.includes('green') || s.includes('mint') || s.includes('emerald')) return 'green'
  if (s.includes('blue') || s.includes('cyan') || s.includes('sky')) return 'blue'
  if (s.includes('purple') || s.includes('violet')) return 'purple'
  if (s.includes('red') || s.includes('pink') || s.includes('rose')) return 'red'

  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hexMatch) {
    const hex = hexMatch[1]
    const r =
      hex.length === 3
        ? parseInt(hex[0] + hex[0], 16)
        : parseInt(hex.slice(0, 2), 16)
    const g =
      hex.length === 3
        ? parseInt(hex[1] + hex[1], 16)
        : parseInt(hex.slice(2, 4), 16)
    const b =
      hex.length === 3
        ? parseInt(hex[2] + hex[2], 16)
        : parseInt(hex.slice(4, 6), 16)

    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const delta = max - min
    if (delta >= 12) {
      let hue = 0
      if (max === r) hue = ((g - b) / delta) % 6
      else if (max === g) hue = (b - r) / delta + 2
      else hue = (r - g) / delta + 4
      hue = Math.round(hue * 60)
      if (hue < 0) hue += 360

      if (hue >= 35 && hue < 78) return 'yellow'
      if (hue >= 78 && hue < 168) return 'green'
      if (hue >= 168 && hue < 250) return 'blue'
      if (hue >= 250 && hue < 315) return 'purple'
      return 'red'
    }
  }
  return 'yellow'
}

/**
 * Unified ReadingSpace Store powering all 9 native spaces in standalone or connected mode.
 */
function normalizeArchiveTags(tags: readonly unknown[] = []): string[] {
  return [...new Set(tags.flatMap((tag) => {
    if (typeof tag !== 'string') return []
    const name = tag.trim().replace(/^#+/, '').trim()
    return name && name.length <= 80 ? [name] : []
  }))]
}

function isLocallyCreatedHighlight(source: HighlightSourceKind | undefined): boolean {
  return source === 'native' || source === 'dsh'
}

function activityDate(timestamp: number): string {
  const date = new Date(timestamp)
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

function sanitizeSynapseTitleInput(raw: string): string {
  return raw
    .replace(/<\/?readingspace-(?:card|note|synapse-bundle|mindmap(?:-subtree)?)\b[^>]*>/gi, ' ')
    .replace(/<\/?[a-z][\w-]*\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export class ReadingSpaceVaultStore {
  private readonly libraryRoot: string
  private readonly allowStandaloneSeed: boolean
  private readonly requireExistingRoot: boolean
  private synapseReorder = Promise.resolve()
  private readingActivityWrite = Promise.resolve()
  private quickNoteWrite = Promise.resolve()

  constructor(libraryRoot: string, options?: { allowStandaloneSeed?: boolean; requireExistingRoot?: boolean }) {
    this.libraryRoot = resolve(libraryRoot)
    this.allowStandaloneSeed = options?.allowStandaloneSeed === true
    this.requireExistingRoot = options?.requireExistingRoot === true
  }

  getLibraryPath(locale: LocaleId = 'zh-CN'): string {
    if (this.requireExistingRoot && !existsSync(this.libraryRoot)) {
      throw new RsApiError('library_unavailable', translate(locale, 'host.vault.standaloneDirMissing'))
    }
    return this.libraryRoot
  }

  getLibraryName(locale: LocaleId = 'zh-CN'): string {
    const base = basename(this.libraryRoot)
    return base === 'readingspace-space' ? translate(locale, 'host.vault.personalSpaceName') : base || 'ReadingSpace'
  }

  async claimNotice(key: string, onClaim?: () => Promise<void>): Promise<boolean> {
    if (existsSync(join(this.getLibraryPath(), '.obsidian'))) return false
    const receipts = this.resolveSafe(NOTICE_RECEIPTS_REL)
    await mkdir(receipts, { recursive: true })
    const receipt = join(receipts, createHash('sha256').update(key).digest('hex'))
    try {
      await writeFile(receipt, '', { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
      throw error
    }
    try {
      await onClaim?.()
      return true
    } catch (error) {
      await rm(receipt, { force: true })
      throw error
    }
  }

  readLastBackupRestore(): Promise<{ id: string; result: BackupImportResult } | undefined> {
    return readFile(this.resolveSafe(BACKUP_RESTORE_RESULT_REL), 'utf8')
      .then((text) => JSON.parse(text) as { id: string; result: BackupImportResult })
      .catch(() => undefined)
  }

  private resolveSafe(relPath: string): string {
    this.getLibraryPath()
    const cleanRel = normalizeRelPath(relPath)
    const target = resolve(this.libraryRoot, cleanRel)
    const rel = relative(this.libraryRoot, target)
    if (rel.startsWith('..') || (rel.includes(sep) && normalize(rel).startsWith('..'))) {
      throw new Error(`Path escapes library root: "${relPath}"`)
    }
    return target
  }

  async initialize(locale: LocaleId = 'zh-CN'): Promise<void> {
    this.getLibraryPath(locale)
    const isBrandNew = !existsSync(join(this.libraryRoot, STORAGE_DIR))
    await mkdir(join(this.libraryRoot, HIGHLIGHTS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, METADATA_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, MINDMAPS_SUBDIR), { recursive: true })
    if (!existsSync(join(this.libraryRoot, '.obsidian'))) {
      await mkdir(join(this.libraryRoot, VISUAL_CHARTS_SUBDIR), { recursive: true })
      await mkdir(join(this.libraryRoot, COVERS_SUBDIR), { recursive: true })
      await mkdir(join(this.libraryRoot, WEREAD_ASSETS_SUBDIR), { recursive: true })
    }

    if (isBrandNew && this.allowStandaloneSeed && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      await this.seedStandaloneSpace(locale)
    } else if (!existsSync(join(this.libraryRoot, '.obsidian'))) {
      await this.repairLegacyWeReadBooksIfNeeded(locale).catch(() => {})
    }
  }

  /**
   * One-time lossless in-place normalization for existing WeRead books synced before canonical book-order sorting:
   * - Repairs `meta.chapterIndex`, `meta.chapterIdx`, `position`, `meta.startOffset` on existing highlight shards
   *   without altering `updated` timestamps or user-edited comments/tags;
   * - Rebuilds the managed Markdown section (`<!-- reading-space-weread-sync:start/end -->` or legacy pure WeRead `.md`)
   *   in strict front-to-back chapter & passage order while preserving any handwritten text outside the managed block.
   */
  private async repairLegacyWeReadBooksIfNeeded(locale: LocaleId = 'zh-CN'): Promise<void> {
    const index = await this.readArchivesIndex()
    const legacyWeReadBooks = Object.values(index).filter(
      (arc) =>
        Boolean(arc?.wereadMeta?.bookId || arc?.sourceUrl?.startsWith('weread://book-id/')) &&
        arc.wereadMeta?.orderNormalizedVersion !== 1,
    )
    if (legacyWeReadBooks.length === 0) return

    let indexChanged = false
    for (const arc of legacyWeReadBooks) {
      await this.repairSingleWeReadBookOrder(arc, index, locale)
      indexChanged = true
    }
    if (indexChanged) {
      await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    }
  }

  private async repairSingleWeReadBookOrder(
    arc: ArchiveItem,
    indexRef: Record<string, ArchiveItem>,
    locale: LocaleId = 'zh-CN',
  ): Promise<void> {
    const mapping = await this.readFileMapping()
    const shardRel = mapping.get(arc.notePath)
    let orderedCards: OptimizedHighlight[] = []

    if (shardRel) {
      const absShard = join(this.libraryRoot, shardRel)
      if (existsSync(absShard)) {
        try {
          const shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
          const rawCards = Object.values(shard.highlights ?? {}).filter((h) => h && !h.deleted)
          // Infer chapter order per unique chapter title when legacy `chapterIdx` was missing or stored raw large `chapterUid`
          rawCards.sort(compareHighlightBookOrder)
          let fallbackSlot = 0
          let shardMutated = false
          for (const h of rawCards) {
            const normCh = resolveHighlightChapterOrder(h)
            const rangeOff = parseWeReadRangeOffsets(h.meta?.wereadRange)
            const nextPos = rangeOff ? rangeOff.start : 1_000_000 + fallbackSlot++
            const nextMeta = {
              ...(h.meta ?? {}),
              chapterIndex: normCh,
              ...(normCh < 9_998 ? { chapterIdx: normCh } : {}),
              ...(rangeOff ? { startOffset: rangeOff.start, endOffset: rangeOff.end } : {}),
            }
            if (
              h.position !== nextPos ||
              h.meta?.chapterIndex !== normCh ||
              (rangeOff && h.meta?.startOffset !== rangeOff.start)
            ) {
              shard.highlights[h.id] = {
                ...h,
                position: nextPos,
                ...(rangeOff ? { endPosition: rangeOff.end } : {}),
                meta: nextMeta,
              }
              shardMutated = true
            }
          }
          if (shardMutated) {
            await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
          }
          orderedCards = Object.values(shard.highlights ?? {})
            .filter((h) => h && !h.deleted && !h.meta?.wereadRemoteDeletedAt && !(h.tags ?? []).includes(WEREAD_REMOTE_DELETED_TAG))
            .sort(compareHighlightBookOrder)
        } catch {
          return // Leave the migration pending so it can retry after the shard is repaired.
        }
      }
    }

    // Rebuild the WeRead `.md` managed block in true front-to-back chapter & passage order
    if (orderedCards.length > 0) {
      try {
        const absMd = this.resolveSafe(arc.notePath)
        if (existsSync(absMd)) {
          const existingMd = await readFile(absMd, 'utf8')
          const noteDir = posix.dirname(normalizeRelPath(arc.notePath))
          const chapterGroups = new Map<string, OptimizedHighlight[]>()
          for (const h of orderedCards) {
            const ch = h.meta?.chapterTitle || translate(locale, 'host.vault.wereadDefaultChapter')
            const arr = chapterGroups.get(ch) ?? []
            arr.push(h)
            chapterGroups.set(ch, arr)
          }
          const doodleCount = orderedCards.filter((h) => Boolean(h.meta?.imageAssetPath)).length
          const textCount = orderedCards.length - doodleCount
          const thoughtCount = orderedCards.reduce(
            (sum, h) => sum + (h.comments?.filter((c) => c.type === 'manual').length ?? 0),
            0,
          )
          const headerStats = [
            translate(locale, 'host.vault.wereadStatHighlights', { count: textCount }),
            ...(doodleCount > 0 ? [translate(locale, 'host.vault.wereadStatDoodles', { count: doodleCount })] : []),
            ...(thoughtCount > 0 ? [translate(locale, 'host.vault.wereadStatThoughts', { count: thoughtCount })] : []),
          ].join(translate(locale, 'host.vault.wereadStatJoiner'))
          const authorPart = arc.author ? translate(locale, 'host.vault.wereadAuthorPart', { author: arc.author }) : ''
          const lines: string[] = [
            WEREAD_MANAGED_START,
            '',
            translate(locale, 'host.vault.wereadSyncHeader', { authorPart, stats: headerStats }),
            '',
          ]
          for (const [chTitle, items] of chapterGroups.entries()) {
            lines.push(`## ${chTitle}`, '')
            for (const item of items) {
              if (item.meta?.imageAssetPath) {
                const mdHref =
                  noteDir && noteDir !== '.'
                    ? posix.relative(noteDir, item.meta.imageAssetPath)
                    : item.meta.imageAssetPath
                lines.push(`![${translate(locale, 'host.vault.wereadDoodleAlt')}](${mdHref})`, '')
              }
              lines.push(`> ${item.content.replace(/\n/g, '\n> ')}`, '')
              for (const cmt of item.comments ?? []) {
                if (cmt.type === 'manual' && cmt.content.trim()) {
                  const datePart = cmt.timestamp ? ` (${cmt.timestamp.slice(0, 10)})` : ''
                  lines.push(
                    translate(locale, 'host.vault.wereadThoughtLine', { datePart, content: cmt.content.trim() }),
                    '',
                  )
                }
              }
            }
          }
          lines.push(WEREAD_MANAGED_END)
          const managedBlock = lines.join('\n')

          await atomicWriteUtf8(absMd, mergeWeReadMarkdown(existingMd, arc.title, managedBlock, orderedCards))
        }
      } catch {
        return
      }
    }

    indexRef[arc.id] = {
      ...arc,
      wereadMeta: {
        bookId: arc.wereadMeta?.bookId || arc.sourceUrl?.replace(/^weread:\/\/book-id\//, '') || arc.id,
        kind: arc.wereadMeta?.kind ?? 'book',
        ...(arc.wereadMeta ?? {}),
        orderNormalizedVersion: 1,
      },
    }
  }

  private async seedStandaloneSpace(locale: LocaleId = 'zh-CN'): Promise<void> {
    const seed = buildSeedLibrary(locale)
    const now = Date.now()
    const archivesIndex: Record<string, ArchiveItem> = {}

    for (let i = 0; i < seed.archives.length; i++) {
      const item = seed.archives[i]
      await atomicWriteUtf8(this.resolveSafe(item.meta.notePath), item.markdownBody)
      archivesIndex[item.meta.id] = {
        ...item.meta,
        createdAt: now - (i + 2) * 3600_000,
        updatedAt: now - i * 1800_000,
        lastReadAt: item.meta.readingStatus === 'reading' ? now - 900_000 : undefined,
      }
    }
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(archivesIndex, null, 2))

    for (const hl of seed.highlights) {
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
      }, { recordActivity: false })
    }

    await this.saveMindMap(seed.mindMap, locale)

    for (const qn of seed.quickNotes) {
      await this.upsertQuickNote(qn, { recordActivity: false, locale })
    }

    const staging: SynapsePromptItem[] = seed.synapseStaging.map((s, idx) => ({
      ...s,
      createdAt: new Date(now - (idx + 1) * 600_000).toISOString(),
      updatedAt: new Date(now - idx * 300_000).toISOString(),
    }))
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(staging, null, 2))

    await atomicWriteUtf8(
      join(this.libraryRoot, ACTIVITY_LOG_REL),
      JSON.stringify([], null, 2),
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

    // Auto-discover any unindexed Markdown, EPUB, or PDF files in the library (e.g., when mounting an existing folder)
    const knownPaths = new Set(Object.values(index).map((a) => a.notePath))
    const discovered = await this.scanLibraryDocumentFiles(120)
    let mutated = false
    for (const f of discovered) {
      if (f.relPath.startsWith('Library/Inbox/') || f.relPath.startsWith('ReadingSpace/Inbox/')) continue
      if (!knownPaths.has(f.relPath)) {
        const id = archiveIdForFile(f.relPath)
        const lowerExt = extname(f.relPath).toLowerCase()
        const inferredType: ArchiveItemType =
          lowerExt === '.pdf'
            ? 'pdf'
            : lowerExt === '.epub'
              ? 'epub'
              : f.relPath.includes('Articles') || f.relPath.includes('Web')
                ? 'article'
                : 'markdown'
        index[id] = {
          id,
          title: basename(f.relPath, extname(f.relPath)),
          itemType: inferredType,
          readingStatus: 'unread',
          progress: 0,
          notePath: f.relPath,
          coverColor: COVER_PALETTE[Object.keys(index).length % COVER_PALETTE.length],
          tags: lowerExt === '.pdf' ? ['PDF'] : lowerExt === '.epub' ? ['EPUB'] : [],
          createdAt: f.mtimeMs,
          updatedAt: f.mtimeMs,
        }
        mutated = true
      }
    }

    // Backfill embedded covers for already-imported standalone EPUB books once
    if (!existsSync(join(this.libraryRoot, '.obsidian'))) {
      for (const item of Object.values(index)) {
        if (item.itemType === 'epub' && !item.coverImage && !item.coverChecked) {
          item.coverChecked = true
          mutated = true
          try {
            const absBook = this.resolveSafe(item.notePath)
            if (existsSync(absBook)) {
              const extracted = await extractEpubCoverImage(absBook)
              if (extracted) {
                const relCover = `${COVERS_SUBDIR}/${item.id}.${extracted.ext}`
                const absCover = join(this.libraryRoot, relCover)
                await mkdir(dirname(absCover), { recursive: true })
                await writeFile(absCover, Buffer.from(extracted.bytes))
                item.coverImage = relCover
              }
            }
          } catch {
            // Non-fatal if EPUB has no valid cover
          }
        }
      }
    }

    if (mutated) {
      await atomicWriteUtf8(p, JSON.stringify(index, null, 2))
    }
    return index
  }

  private async scanLibraryDocumentFiles(maxFiles = 120): Promise<Array<{ relPath: string; mtimeMs: number; size: number }>> {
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
        } else if (e.isFile() && /\.(md|txt|markdown|epub|pdf)$/i.test(e.name)) {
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
    const [index, visualCharts] = await Promise.all([
      this.readArchivesIndex(),
      this.listVisualCharts().catch(() => [] as VisualChartDoc[]),
    ])
    const chartIdSet = new Set(visualCharts.map((c) => c.id))
    const latestEssenceChartByArchive = new Map<string, string>()
    for (const chart of visualCharts) {
      if (chart.kind === 'essence' && chart.linkedArchiveId && !latestEssenceChartByArchive.has(chart.linkedArchiveId)) {
        latestEssenceChartByArchive.set(chart.linkedArchiveId, chart.id)
      }
    }
    const q = filter?.query?.trim().toLowerCase() ?? ''
    return Object.values(index)
      .map((item) => {
        const expectedEssenceRel = this.getEssenceNoteRelPathSafe(item.id)
        let essenceDocPath = item.essenceDocPath
        if (essenceDocPath) {
          try {
            if (!existsSync(this.resolveSafe(essenceDocPath))) essenceDocPath = undefined
          } catch {
            essenceDocPath = undefined
          }
        }
        if (!essenceDocPath && expectedEssenceRel) {
          try {
            if (existsSync(this.resolveSafe(expectedEssenceRel))) essenceDocPath = expectedEssenceRel
          } catch {
            /* ignore */
          }
        }
        const rawChartId = item.essenceVisualChartId
        const essenceVisualChartId =
          rawChartId && chartIdSet.has(rawChartId)
            ? rawChartId
            : latestEssenceChartByArchive.get(item.id)
        if (essenceDocPath === item.essenceDocPath && essenceVisualChartId === item.essenceVisualChartId) {
          return item
        }
        return {
          ...item,
          ...(essenceDocPath ? { essenceDocPath } : { essenceDocPath: undefined }),
          ...(essenceVisualChartId ? { essenceVisualChartId } : { essenceVisualChartId: undefined }),
        }
      })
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
    content?: string
    sourceUrl?: string
    summary?: string
    tags?: string[]
    readingStatus?: ReadingStatus
    progress?: number
    localStatusOverride?: boolean
    wereadMeta?: ArchiveItem['wereadMeta']
  }): Promise<ArchiveItem> {
    await this.initialize()
    const index = await this.readArchivesIndex()
    const now = Date.now()
    const id = input.id?.trim() || `arc-${randomUUID().slice(0, 8)}`
    const existing = index[id]
    const itemType = input.itemType ?? existing?.itemType ?? 'markdown'
    const subFolder = itemType === 'article' ? 'Library/Articles' : 'Library/Books'
    const safeTitle = sanitizeFileName(input.title)
    const preferredPath = `${subFolder}/${safeTitle}.md`
    const notePath = existing?.notePath || (Object.values(index).some((item) => item.notePath === preferredPath)
      ? `${subFolder}/${safeTitle}-${hashFilePath(id)}.md`
      : preferredPath)

    if (input.content !== undefined) await atomicWriteUtf8(this.resolveSafe(notePath), input.content)

    const localStatusOverride =
      input.localStatusOverride !== undefined ? input.localStatusOverride : existing?.localStatusOverride

    const record: ArchiveItem = {
      id,
      title: input.title.trim() || safeTitle,
      author: input.author ?? existing?.author,
      itemType,
      readingStatus: input.readingStatus ?? existing?.readingStatus ?? 'reading',
      progress: input.progress ?? existing?.progress ?? 0,
      lastLocation: existing?.lastLocation,
      coverImage: existing?.coverImage,
      coverChecked: existing?.coverChecked,
      ...(localStatusOverride ? { localStatusOverride: true } : {}),
      wereadMeta: input.wereadMeta ?? existing?.wereadMeta,
      ...(existing?.essenceDocPath ? { essenceDocPath: existing.essenceDocPath } : {}),
      ...(existing?.essenceUpdatedAt ? { essenceUpdatedAt: existing.essenceUpdatedAt } : {}),
      ...(existing?.essenceVisualChartId ? { essenceVisualChartId: existing.essenceVisualChartId } : {}),
      notePath,
      sourceUrl: input.sourceUrl ?? existing?.sourceUrl,
      coverColor: existing?.coverColor ?? COVER_PALETTE[Object.keys(index).length % COVER_PALETTE.length],
      summary: input.summary ?? existing?.summary ?? input.content?.replace(/[#>*`-]/g, '').trim().slice(0, 110),
      tags: normalizeArchiveTags([
        ...(input.tags ?? existing?.tags ?? []),
        // i18n-ignore: canonical dsh session tag
        ...(input.sourceUrl?.startsWith('dsh://session/') ? ['DSH对话'] : []),
      ]),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastReadAt: existing?.lastReadAt,
    }
    index[id] = record
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return record
  }

  /**
   * Multi-Platform Web Reader importer: supports WeChat Official Accounts (`mp.weixin.qq.com`),
   * Xiaohongshu (`xiaohongshu.com` / `xhslink.com` share texts), and general articles!
   */
  async importUrlToArchive(
    rawUrlOrShareText: string,
    customTitle?: string,
    tags?: string[],
    locale: LocaleId = 'zh-CN',
  ): Promise<ArchiveItem> {
    const extracted = await fetchAndExtractWebArticle(rawUrlOrShareText, customTitle, locale)
    const finalTitle = customTitle?.trim() || extracted.title || translate(locale, 'host.vault.webArticleDefaultTitle')
    const authorPart = extracted.author
      ? translate(locale, 'host.vault.webSourceAuthorPart', { author: extracted.author })
      : ''
    const mdContent = [
      `# ${finalTitle}`,
      '',
      translate(locale, 'host.vault.webSourceLinkLine', { url: extracted.finalUrl, authorPart }),
      '',
      extracted.markdown || translate(locale, 'host.vault.webExtractEmptyFallback'),
      '',
    ].join('\n')

    const item = await this.createOrUpdateArchiveDocument({
      title: finalTitle,
      author: extracted.author,
      itemType: 'article',
      sourceUrl: extracted.finalUrl,
      content: mdContent,
      tags: normalizeArchiveTags([extracted.platformTag, ...extracted.extraTags, ...(tags ?? [])]),
    })

    // Best-effort download of remote cover image (e.g. Xiaohongshu note image or WeChat cover) into `.reading-space/covers/`
    if (extracted.coverImageUrl && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      try {
        const ctrl = new AbortController()
        const t = setTimeout(() => ctrl.abort(), 6000)
        const imgRes = await fetch(extracted.coverImageUrl, {
          headers: {
            'user-agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          },
          signal: ctrl.signal,
        }).finally(() => clearTimeout(t))
        if (imgRes.ok) {
          const ct = (imgRes.headers.get('content-type') || '').toLowerCase()
          const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg'
          const bytes = Buffer.from(await imgRes.arrayBuffer())
          if (bytes.byteLength > 256 && bytes.byteLength < 8 * 1024 * 1024) {
            const b64 = `data:image/${ext};base64,${bytes.toString('base64')}`
            const withCover = await this.saveArchiveCoverBase64(item.id, b64)
            if (withCover) return withCover
          }
        }
      } catch {
        // Fallback to typographic cover if hotlink blocks direct cover fetch
      }
    }
    return item
  }

  async findMatchingPdf(bytes: Buffer): Promise<ArchiveItem | undefined> {
    const index = await this.readArchivesIndex()
    for (const archive of Object.values(index)) {
      if (archive.itemType !== 'pdf') continue
      const path = this.resolveSafe(archive.notePath)
      const info = await lstat(path).catch(() => null)
      if (info?.isFile() && info.size === bytes.length && (await readFile(path).catch(() => null))?.equals(bytes)) {
        return archive
      }
    }
    return undefined
  }

  async importBinaryArchive(input: {
    fileName: string
    title?: string
    author?: string
    tags?: string[]
  } & ({ base64Data: string; bytes?: never } | { bytes: Buffer; base64Data?: never }),
  options?: { preserveExistingPdf?: boolean; locale?: LocaleId }): Promise<ArchiveItem> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('import_failed', translate(locale, 'host.vault.obsidianImportBinaryForbidden'))
    }
    await this.initialize(locale)
    const ext = extname(input.fileName).toLowerCase()
    if (ext !== '.pdf' && ext !== '.epub') {
      throw new RsApiError('import_failed', translate(locale, 'host.vault.binaryOnlyPdfEpub'))
    }
    const itemType: ArchiveItemType = ext === '.pdf' ? 'pdf' : 'epub'
    const rawBaseName = basename(input.fileName).slice(0, -ext.length)
    const safeName = sanitizeFileName(input.title?.trim() || rawBaseName, 'Book')
    const bytes = input.bytes ?? Buffer.from(input.base64Data.replace(/^data:[^;]+;base64,/, ''), 'base64')
    const digest = options?.preserveExistingPdf && ext === '.pdf'
      ? createHash('sha256').update(bytes).digest('hex')
      : undefined
    const relPath = digest ? `${CHAT_PDF_DIR}/${digest}.pdf` : `Library/Books/${safeName}${ext}`
    const absTarget = this.resolveSafe(relPath)
    await mkdir(dirname(absTarget), { recursive: true })

    const tmpPath = `${absTarget}.tmp.${randomUUID()}`
    try {
      await writeFile(tmpPath, bytes)
      await rename(tmpPath, absTarget)
    } finally {
      await rm(tmpPath, { force: true })
    }

    let resolvedTitle = input.title?.trim() || safeName
    let resolvedAuthor = input.author?.trim() || undefined
    let resolvedSummary =
      itemType === 'pdf'
        ? translate(locale, 'host.vault.pdfSummary', { sizeMb: (bytes.byteLength / (1024 * 1024)).toFixed(2) })
        : translate(locale, 'host.vault.epubSummaryFallback')

    if (itemType === 'epub') {
      try {
        const summary = await inspectEpubBook('preview', absTarget, locale)
        if (!input.title?.trim() && summary.title) resolvedTitle = summary.title
        if (!resolvedAuthor && summary.creator) resolvedAuthor = summary.creator
        resolvedSummary = translate(locale, 'host.vault.epubSummaryChapters', {
          count: summary.chapterCount,
          publisherPart: summary.publisher ? ` · ${summary.publisher}` : '',
        })
      } catch {
        // Fallback to filename metadata
      }
    }

    const index = await this.readArchivesIndex()
    const id = archiveIdForFile(relPath)
    const now = Date.now()
    const existing = index[id]
    let coverImage = existing?.coverImage
    let coverChecked = existing?.coverChecked

    if (itemType === 'epub') {
      coverChecked = true
      try {
        const extracted = await extractEpubCoverImage(absTarget)
        if (extracted) {
          const relCover = `${COVERS_SUBDIR}/${id}.${extracted.ext}`
          const absCover = join(this.libraryRoot, relCover)
          await mkdir(dirname(absCover), { recursive: true })
          await writeFile(absCover, Buffer.from(extracted.bytes))
          coverImage = relCover
        }
      } catch {
        // Fallback to typographic cover if no embedded image
      }
    }

    const record: ArchiveItem = {
      id,
      title: resolvedTitle,
      author: resolvedAuthor ?? existing?.author,
      itemType,
      readingStatus: existing?.readingStatus ?? 'reading',
      progress: existing?.progress ?? 0,
      lastLocation: existing?.lastLocation,
      notePath: relPath,
      coverColor: existing?.coverColor ?? COVER_PALETTE[Object.keys(index).length % COVER_PALETTE.length],
      ...(coverImage ? { coverImage } : {}),
      ...(coverChecked ? { coverChecked } : {}),
      summary: resolvedSummary,
      tags: normalizeArchiveTags([...(existing?.tags ?? []), ...(input.tags ?? [itemType.toUpperCase()])]),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastReadAt: existing?.lastReadAt,
    }
    index[id] = record
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return record
  }

  async resolveArchiveFile(archiveIdOrPath: string): Promise<{
    archive?: ArchiveItem
    relPath: string
    absPath: string
    itemType: ArchiveItemType
  }> {
    const index = await this.readArchivesIndex()
    const byId = index[archiveIdOrPath]
    const byPath = Object.values(index).find((a) => a.notePath === archiveIdOrPath)
    const archive = byId ?? byPath
    const relPath = normalizeRelPath(archive ? archive.notePath : archiveIdOrPath)
    const absPath = this.resolveSafe(relPath)
    const ext = extname(relPath).toLowerCase()
    const itemType: ArchiveItemType =
      archive?.itemType ?? (ext === '.pdf' ? 'pdf' : ext === '.epub' ? 'epub' : 'markdown')
    return { archive, relPath, absPath, itemType }
  }

  async resolveRelativeAssetPath(baseNotePath: string, assetRelHref: string): Promise<string> {
    const cleanBase = normalizeRelPath(baseNotePath)
    const cleanHref = String(assetRelHref || '').replace(/\\/g, '/').trim()
    if (!cleanHref || cleanHref.startsWith('/')) {
      return this.resolveSafe(cleanHref)
    }
    const baseDir = posix.dirname(cleanBase)
    const joined = baseDir === '.' ? cleanHref : `${baseDir}/${cleanHref}`
    const collapsed = posix.normalize(joined)
    return this.resolveSafe(collapsed)
  }

  getAudioCacheDir(): string {
    return join(this.libraryRoot, AUDIO_CACHE_SUBDIR)
  }

  async ensureArchiveCoverFile(archiveId: string): Promise<string | null> {
    const index = await this.readArchivesIndex()
    const item = index[archiveId]
    if (!item) return null
    if (item.coverImage) {
      const abs = this.resolveSafe(item.coverImage)
      if (existsSync(abs)) return abs
    }
    if (item.itemType === 'epub' && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      try {
        const absBook = this.resolveSafe(item.notePath)
        const extracted = await extractEpubCoverImage(absBook)
        if (extracted) {
          const relCover = `${COVERS_SUBDIR}/${item.id}.${extracted.ext}`
          const absCover = join(this.libraryRoot, relCover)
          await mkdir(dirname(absCover), { recursive: true })
          await writeFile(absCover, Buffer.from(extracted.bytes))
          item.coverImage = relCover
          item.coverChecked = true
          await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
          return absCover
        }
      } catch {
        // Ignore
      }
    }
    return null
  }

  async saveArchiveCoverBase64(archiveId: string, base64Data: string, accountAvatar = false): Promise<ArchiveItem | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) return null
    const index = await this.readArchivesIndex()
    const item = index[archiveId]
    if (!item) return null
    const mimeMatch = base64Data.match(/^data:image\/([a-z0-9+.-]+);base64,/i)
    const rawExt = mimeMatch?.[1]?.toLowerCase() || 'jpeg'
    const ext = rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg'
    const cleanB64 = base64Data.replace(/^data:[^;]+;base64,/, '').trim()
    if (!cleanB64) return null
    const bytes = Buffer.from(cleanB64, 'base64')
    if (bytes.byteLength < 64) return null

    const relCover = `${COVERS_SUBDIR}/${item.id}.${ext}`
    const absCover = join(this.libraryRoot, relCover)
    await mkdir(dirname(absCover), { recursive: true })
    await writeFile(absCover, bytes)

    const updated: ArchiveItem = {
      ...item,
      coverImage: relCover,
      coverChecked: true,
      ...(accountAvatar && item.wereadMeta?.kind === 'article'
        ? { wereadMeta: { ...item.wereadMeta, avatarCached: true, avatarCheckedAt: Date.now() } }
        : {}),
      updatedAt: Date.now(),
    }
    index[archiveId] = updated
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return updated
  }

  async deleteArchive(
    archiveId: string,
    options?: { forbidExternalObsidianVault?: boolean; locale?: LocaleId },
  ): Promise<{ deleted: boolean; removedId: string }> {
    const locale = options?.locale ?? 'zh-CN'
    const cleanId = archiveId.trim()
    if (!cleanId) return { deleted: false, removedId: cleanId }
    if (options?.forbidExternalObsidianVault !== false && existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeleteArchiveForbidden'))
    }
    const index = await this.readArchivesIndex()
    const item = index[cleanId]
    if (!item) return { deleted: false, removedId: cleanId }

    delete index[cleanId]
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))

    try {
      const absNote = this.resolveSafe(item.notePath)
      if (existsSync(absNote)) await rm(absNote, { force: true })
    } catch {
      /* ignore */
    }
    if (item.coverImage) {
      try {
        const absCover = this.resolveSafe(item.coverImage)
        if (existsSync(absCover)) await rm(absCover, { force: true })
      } catch {
        /* ignore */
      }
    }
    const essenceRel = item.essenceDocPath || this.getEssenceNoteRelPathSafe(item.id)
    if (essenceRel && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      try {
        const absEssence = this.resolveSafe(essenceRel)
        if (existsSync(absEssence)) await rm(absEssence, { force: true })
      } catch {
        /* ignore */
      }
    }
    if (item.wereadMeta?.bookId && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      try {
        const safeBookDir = weReadDoodleDirectory(item.id, item.wereadMeta.bookId)
        if (safeBookDir) {
          const absDoodleDir = this.resolveSafe(`${WEREAD_ASSETS_SUBDIR}/${safeBookDir}`)
          if (existsSync(absDoodleDir)) await rm(absDoodleDir, { recursive: true, force: true })
        }
      } catch {
        /* ignore */
      }
    }
    return { deleted: true, removedId: cleanId }
  }

  async batchDeleteArchives(
    archiveIds: string[],
    options?: { forbidExternalObsidianVault?: boolean; locale?: LocaleId },
  ): Promise<{ removedCount: number; removedIds: string[] }> {
    const locale = options?.locale ?? 'zh-CN'
    if (options?.forbidExternalObsidianVault !== false && existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianBatchDeleteArchiveForbidden'))
    }
    const removedIds: string[] = []
    for (const rawId of archiveIds) {
      const res = await this.deleteArchive(rawId, options)
      if (res.deleted) removedIds.push(res.removedId)
    }
    return { removedCount: removedIds.length, removedIds }
  }

  async batchUpdateArchivesStatus(
    archiveIds: string[],
    readingStatus: ReadingStatus,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ updatedCount: number }> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianBatchUpdateStatusForbidden'))
    }
    const targetIds = new Set(archiveIds.map((x) => x.trim()).filter(Boolean))
    if (targetIds.size === 0) return { updatedCount: 0 }
    const index = await this.readArchivesIndex()
    const now = Date.now()
    let updatedCount = 0
    for (const id of targetIds) {
      const item = index[id]
      if (!item) continue
      const nextProgress =
        readingStatus === 'finished' ? 100 : readingStatus === 'unread' ? 0 : Math.max(item.progress, 1)
      const nextItem: ArchiveItem = {
        ...item,
        readingStatus,
        progress: nextProgress,
        updatedAt: now,
      }
      if (item.wereadMeta) nextItem.localStatusOverride = true
      index[id] = nextItem
      updatedCount++
    }
    if (updatedCount > 0) {
      await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    }
    return { updatedCount }
  }

  async updateArchiveTags(
    ids: string[],
    patch: { add?: string[]; remove?: string[] },
    locale: LocaleId = 'zh-CN',
  ): Promise<number> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianUpdateTagsForbidden'))
    }
    const index = await this.readArchivesIndex()
    const remove = new Set(normalizeArchiveTags(patch.remove))
    const add = normalizeArchiveTags(patch.add)
    let changed = 0
    for (const id of new Set(ids)) {
      const item = Object.hasOwn(index, id) ? index[id] : undefined
      if (!item) continue
      const tags = normalizeArchiveTags([...normalizeArchiveTags(item.tags).filter((tag) => !remove.has(tag)), ...add])
      if (tags.length === item.tags?.length && tags.every((tag, i) => tag === item.tags[i])) continue
      index[id] = { ...item, tags, updatedAt: Date.now() }
      changed++
    }
    if (changed) await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return changed
  }

  async updateArchiveProgress(
    archiveId: string,
    patch: {
      progress?: number
      readingStatus?: ReadingStatus
      addMinutes?: number
      lastLocation?: ArchiveItem['lastLocation']
      readingOpened?: boolean
      restoreRemoteStatus?: boolean
    },
  ): Promise<ArchiveItem | null> {
    const index = await this.readArchivesIndex()
    const item = index[archiveId]
    if (!item) return null
    const now = Date.now()

    if (patch.restoreRemoteStatus && item.wereadMeta) {
      const restoredStatus = item.wereadMeta.readingStatus ?? item.readingStatus
      const restoredProgress =
        item.wereadMeta.progress !== undefined
          ? item.wereadMeta.progress
          : restoredStatus === 'finished'
            ? 100
            : restoredStatus === 'unread'
              ? 0
              : item.progress
      const restored: ArchiveItem = {
        ...item,
        readingStatus: restoredStatus,
        progress: restoredProgress,
        updatedAt: now,
      }
      delete restored.localStatusOverride
      index[archiveId] = restored
      await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
      return restored
    }

    const automaticStatusLocked = !patch.readingStatus && item.localStatusOverride
    let progress =
      typeof patch.progress === 'number' && Number.isFinite(patch.progress)
        ? Math.max(0, Math.min(100, Math.round(patch.progress)))
        : patch.readingStatus === 'finished'
          ? 100
          : patch.readingStatus === 'unread'
            ? 0
            : item.progress
    if (automaticStatusLocked) {
      progress = item.readingStatus === 'reading' ? Math.min(progress, 99) : item.progress
    } else if (patch.readingStatus === 'reading' && progress >= 100 && item.wereadMeta) {
      progress = (item.wereadMeta.progress ?? 100) < 100 ? item.wereadMeta.progress! : 0
    }
    const readingStatus: ReadingStatus =
      patch.readingStatus ?? (automaticStatusLocked ? item.readingStatus : progress >= 100 ? 'finished' : progress > 0 ? 'reading' : item.readingStatus)

    let nextLocalOverride = item.localStatusOverride
    if (patch.readingStatus && item.wereadMeta) {
      nextLocalOverride = true
    }

    const updated: ArchiveItem = {
      ...item,
      progress,
      readingStatus,
      lastLocation: patch.lastLocation ? { ...item.lastLocation, ...patch.lastLocation } : item.lastLocation,
      updatedAt: now,
      lastReadAt: patch.readingOpened || patch.lastLocation || (patch.addMinutes ?? 0) > 0 ? now : item.lastReadAt,
    }
    if (nextLocalOverride) updated.localStatusOverride = true
    else delete updated.localStatusOverride
    index[archiveId] = updated
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    if (patch.addMinutes && patch.addMinutes > 0) {
      await this.recordReadingActivity({ readingMinutes: patch.addMinutes })
    }
    return updated
  }

  private async extractNodePdfPlainText(
    absPdfPath: string,
    opts?: { pageStart?: number; pageEnd?: number; maxChars?: number; locale?: LocaleId },
  ): Promise<{ text: string; numPages: number; pageStart: number; pageEnd: number }> {
    const locale = opts?.locale ?? 'zh-CN'
    const { fileURLToPath, pathToFileURL } = await import('node:url')
    const thisDir = dirname(fileURLToPath(import.meta.url))
    const candidates = [
      resolve(thisDir, '../assets', 'pdf.min.mjs'),
      resolve(thisDir, '../../assets', 'pdf.min.mjs'),
    ]
    const pdfMjsPath = candidates.find((p) => existsSync(p))
    if (!pdfMjsPath) {
      return { text: '', numPages: 0, pageStart: 1, pageEnd: 0 }
    }
    const workerPath = resolve(dirname(pdfMjsPath), 'pdf.worker.min.mjs')
    const dynamicImporter = new Function('u', 'return import(u)') as (u: string) => Promise<{
      GlobalWorkerOptions?: { workerSrc: string }
      getDocument: (src: {
        data: Uint8Array
        disableFontFace?: boolean
        isEvalSupported?: boolean
      }) => {
        promise: Promise<{
          numPages: number
          getPage: (n: number) => Promise<{
            getTextContent: () => Promise<{ items: Array<{ str?: string; hasEOL?: boolean }> }>
          }>
          destroy?: () => Promise<void>
        }>
      }
    }>
    const pdfjs = await dynamicImporter(pathToFileURL(pdfMjsPath).href)
    if (pdfjs.GlobalWorkerOptions && existsSync(workerPath)) {
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href
    }

    const bytes = await readFile(absPdfPath)
    const doc = await pdfjs.getDocument({
      data: new Uint8Array(bytes),
      disableFontFace: true,
      isEvalSupported: false,
    }).promise

    try {
      const numPages = doc.numPages || 0
      if (numPages === 0) return { text: '', numPages: 0, pageStart: 1, pageEnd: 0 }
      const pStart = Math.max(1, Math.min(numPages, Math.floor(opts?.pageStart ?? 1)))
      const pEnd = Math.max(
        pStart,
        Math.min(numPages, Math.floor(opts?.pageEnd ?? Math.min(numPages, pStart + 19))),
      )
      const maxChars = opts?.maxChars ?? 75_000
      const pageBlocks: string[] = []
      let totalLen = 0

      for (let p = pStart; p <= pEnd; p++) {
        const page = await doc.getPage(p)
        const tc = await page.getTextContent()
        const pageStr = tc.items
          .map((it) => `${it.str ?? ''}${it.hasEOL ? '\n' : ' '}`)
          .join('')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/[ \t]{2,}/g, ' ')
          .trim()
        if (pageStr) {
          const block = translate(locale, 'host.vault.pdfPageHeading', { page: p, text: pageStr })
          pageBlocks.push(block)
          totalLen += block.length
          if (totalLen >= maxChars) break
        }
      }

      return {
        text: pageBlocks.join('\n\n').slice(0, maxChars),
        numPages,
        pageStart: pStart,
        pageEnd: Math.min(pEnd, pStart + Math.max(0, pageBlocks.length - 1)),
      }
    } finally {
      await doc.destroy?.().catch(() => {})
    }
  }

  private getEssenceNoteRelPathSafe(archiveId: string): string | null {
    const clean = String(archiveId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '')
    if (!clean) return null
    return `${ESSENCE_NOTES_SUBDIR}/${clean}.md`
  }

  async saveArchiveEssenceNote(
    archiveId: string,
    markdown: string,
    options?: { visualChartId?: string; locale?: LocaleId },
  ): Promise<{ archive: ArchiveItem; essenceDocPath: string; updatedAt: number }> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianEssenceWriteForbidden'))
    }
    const cleanId = archiveId.trim()
    const relPath = this.getEssenceNoteRelPathSafe(cleanId)
    if (!relPath) throw new Error(translate(locale, 'host.vault.invalidArchiveIdForEssence'))
    const index = await this.readArchivesIndex()
    const item = index[cleanId]
    if (!item) throw new Error(translate(locale, 'host.vault.archiveNotFound', { id: cleanId }))
    const body = String(markdown || '').trim()
    if (!body) throw new Error(translate(locale, 'host.vault.essenceBodyRequired'))
    const absPath = this.resolveSafe(relPath)
    await mkdir(dirname(absPath), { recursive: true })
    await atomicWriteUtf8(absPath, `${body}\n`)
    const now = Date.now()
    const updated: ArchiveItem = {
      ...item,
      essenceDocPath: relPath,
      essenceUpdatedAt: now,
      ...(options?.visualChartId ? { essenceVisualChartId: options.visualChartId } : {}),
      updatedAt: now,
    }
    index[cleanId] = updated
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return { archive: updated, essenceDocPath: relPath, updatedAt: now }
  }

  async linkArchiveEssenceVisualChart(archiveId: string, visualChartId: string | null): Promise<ArchiveItem | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) return null
    const cleanId = archiveId.trim()
    if (!cleanId) return null
    const index = await this.readArchivesIndex()
    const item = index[cleanId]
    if (!item) return null
    const updated: ArchiveItem = {
      ...item,
      ...(visualChartId ? { essenceVisualChartId: visualChartId } : { essenceVisualChartId: undefined }),
      updatedAt: Date.now(),
    }
    if (!visualChartId) delete updated.essenceVisualChartId
    index[cleanId] = updated
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return updated
  }

  async deleteArchiveEssenceNote(archiveId: string, locale: LocaleId = 'zh-CN'): Promise<boolean> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianEssenceDeleteForbidden'))
    }
    const cleanId = archiveId.trim()
    const index = await this.readArchivesIndex()
    const item = index[cleanId]
    const relPath = item?.essenceDocPath || this.getEssenceNoteRelPathSafe(cleanId)
    let removed = false
    if (relPath) {
      try {
        const abs = this.resolveSafe(relPath)
        if (existsSync(abs)) {
          await rm(abs, { force: true })
          removed = true
        }
      } catch {
        /* ignore */
      }
    }
    if (item && (item.essenceDocPath || item.essenceUpdatedAt)) {
      const next: ArchiveItem = { ...item, updatedAt: Date.now() }
      delete next.essenceDocPath
      delete next.essenceUpdatedAt
      index[cleanId] = next
      await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    }
    return removed
  }

  async readDocument(
    archiveIdOrPath: string,
    options?: { chapterIndex?: number; pageStart?: number; pageEnd?: number; includeBinaryText?: boolean; locale?: LocaleId },
  ): Promise<{
    archive?: ArchiveItem
    notePath: string
    title: string
    itemType: ArchiveItemType
    content: string
    fileSize: number
    epubSummary?: EpubBookSummary
    pdfSummary?: { numPages: number; pageStart: number; pageEnd: number }
    updatedAt: number
    highlights: OptimizedHighlight[]
    lookupMarks: LookupMarkRecord[]
    isEssenceDoc?: boolean
    sourceArchiveId?: string
    sourceArchiveTitle?: string
    sourceEssenceVisualChartId?: string
  }> {
    const locale = options?.locale ?? 'zh-CN'
    if (archiveIdOrPath.startsWith('essence:') || normalizeRelPath(archiveIdOrPath).startsWith(`${ESSENCE_NOTES_SUBDIR}/`)) {
      const rawTarget = archiveIdOrPath.startsWith('essence:')
        ? archiveIdOrPath.slice('essence:'.length).trim()
        : basename(normalizeRelPath(archiveIdOrPath), '.md')
      const relPath = archiveIdOrPath.startsWith('essence:')
        ? this.getEssenceNoteRelPathSafe(rawTarget)
        : normalizeRelPath(archiveIdOrPath)
      if (!relPath) throw new Error(translate(locale, 'host.vault.invalidEssencePath'))
      const absPath = this.resolveSafe(relPath)
      const [info, content, index, visualCharts, highlights, lookupMarks] = await Promise.all([
        stat(absPath),
        readFile(absPath, 'utf8'),
        this.readArchivesIndex(),
        this.listVisualCharts().catch(() => [] as VisualChartDoc[]),
        this.getAllHighlights({ filePath: relPath }),
        this.listLookupMarks(relPath),
      ])
      const sourceArchive =
        index[rawTarget] ??
        Object.values(index).find((a) => a.essenceDocPath && normalizeRelPath(a.essenceDocPath) === relPath)
      const linkedVisualId =
        sourceArchive?.essenceVisualChartId && visualCharts.some((c) => c.id === sourceArchive.essenceVisualChartId)
          ? sourceArchive.essenceVisualChartId
          : sourceArchive
            ? visualCharts.find((c) => c.kind === 'essence' && c.linkedArchiveId === sourceArchive.id)?.id
            : undefined
      return {
        archive: sourceArchive,
        notePath: relPath,
        title: sourceArchive
          ? translate(locale, 'host.vault.essenceTitleWithBook', { title: sourceArchive.title })
          : translate(locale, 'host.vault.essenceTitleFallback', { target: rawTarget }),
        itemType: 'markdown',
        content,
        fileSize: info.size,
        updatedAt: info.mtimeMs,
        highlights,
        lookupMarks,
        isEssenceDoc: true,
        sourceArchiveId: sourceArchive?.id ?? rawTarget,
        sourceArchiveTitle: sourceArchive?.title,
        ...(linkedVisualId ? { sourceEssenceVisualChartId: linkedVisualId } : {}),
      }
    }

    if (archiveIdOrPath.startsWith('dsh-session://')) {
      const highlights = await this.getAllHighlights({ filePath: archiveIdOrPath })
      const lookupMarks = await this.listLookupMarks(archiveIdOrPath)
      return {
        notePath: archiveIdOrPath,
        title: highlights[0]?.sourceTitle || translate(locale, 'host.vault.dshSessionDefaultTitle'),
        itemType: 'article',
        content: highlights.map((h) => `> ${h.content}`).join('\n\n'),
        fileSize: 0,
        updatedAt: Date.now(),
        highlights,
        lookupMarks,
      }
    }

    const { archive, relPath, absPath, itemType } = await this.resolveArchiveFile(archiveIdOrPath)
    const [info, highlights, lookupMarks] = await Promise.all([
      stat(absPath),
      this.getAllHighlights({ filePath: relPath }),
      this.listLookupMarks(relPath),
    ])

    if (itemType === 'epub' || relPath.toLowerCase().endsWith('.epub')) {
      const epubSummary = await inspectEpubBook(archive?.id || relPath, absPath, locale)
      let content = ''
      if (options?.includeBinaryText || typeof options?.chapterIndex === 'number') {
        const extracted = await extractEpubPlainText(absPath, options?.chapterIndex, 90_000, locale)
        content = extracted.text
      }
      return {
        archive,
        notePath: relPath,
        title: archive?.title || epubSummary.title || basename(relPath, extname(relPath)),
        itemType: 'epub',
        content,
        fileSize: info.size,
        epubSummary,
        updatedAt: info.mtimeMs,
        highlights,
        lookupMarks,
      }
    }

    if (itemType === 'pdf' || relPath.toLowerCase().endsWith('.pdf')) {
      let content = ''
      let pdfSummary: { numPages: number; pageStart: number; pageEnd: number } | undefined
      if (
        options?.includeBinaryText ||
        typeof options?.pageStart === 'number' ||
        typeof options?.pageEnd === 'number'
      ) {
        try {
          const extracted = await this.extractNodePdfPlainText(absPath, {
            pageStart: options?.pageStart,
            pageEnd: options?.pageEnd,
            maxChars: 75_000,
            locale,
          })
          content = extracted.text
          pdfSummary = {
            numPages: extracted.numPages,
            pageStart: extracted.pageStart,
            pageEnd: extracted.pageEnd,
          }
        } catch {
          // Graceful fallback if encrypted/corrupted PDF cannot be parsed in Node
        }
      }
      return {
        archive,
        notePath: relPath,
        title: archive?.title || basename(relPath, extname(relPath)),
        itemType: 'pdf',
        content,
        fileSize: info.size,
        ...(pdfSummary ? { pdfSummary } : {}),
        updatedAt: info.mtimeMs,
        highlights,
        lookupMarks,
      }
    }

    const content = await readFile(absPath, 'utf8')
    return {
      archive,
      notePath: relPath,
      title: archive?.title || basename(relPath, extname(relPath)),
      itemType,
      content,
      fileSize: info.size,
      updatedAt: info.mtimeMs,
      highlights,
      lookupMarks,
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
    id?: string
    query?: string
    archiveId?: string
    filePath?: string
    style?: AnnotationStyle | 'all'
    color?: HighlightColor | 'all'
    sourceKind?: HighlightSourceKind | 'all'
    tag?: string
    feature?: HighlightFeatureFilter
    createdAfter?: number
    createdBefore?: number
    sortBy?: HighlightSortBy
    sortOrder?: SortDirection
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
              content: typeof h.content === 'string' ? h.content : String(h.content ?? ''),
              filePath: typeof h.filePath === 'string' ? h.filePath : String(h.filePath ?? ''),
              style: normalizeAnnotationStyle(h.style),
              color: normalizeHighlightColor(h.color),
            })
          }
        }
      } catch {
        // Ignore broken shard
      }
    }

    if (options?.id) {
      const exact = deduped.get(options.id)
      return exact ? [exact] : []
    }

    const q = options?.query?.trim().toLowerCase() ?? ''
    const tagFilter = options?.tag?.trim().toLowerCase() ?? ''
    const styleFilter = options?.style && options.style !== 'all' ? options.style : undefined
    const colorFilter = options?.color && options.color !== 'all' ? options.color : undefined
    const sourceFilter =
      options?.sourceKind && options.sourceKind !== 'all' ? options.sourceKind : undefined
    const legacyNotePath = options?.archiveId ? (await this.readArchivesIndex())[options.archiveId]?.notePath : undefined

    let list = [...deduped.values()].filter((h) => {
      if (options?.archiveId && (h.archiveId ? h.archiveId !== options.archiveId : h.filePath !== legacyNotePath)) return false
      if (options?.filePath && h.filePath !== options.filePath && !h.filePath.includes(options.filePath)) return false
      if (styleFilter && (h.style ?? 'highlight') !== styleFilter) return false
      if (colorFilter && (h.color ?? 'yellow') !== colorFilter) return false
      if (sourceFilter && (h.sourceKind ?? 'native') !== sourceFilter) return false
      if (tagFilter && !(h.tags ?? []).some((t) => t.toLowerCase() === tagFilter)) return false
      if (options?.feature === 'doodle' && !(h.meta?.imageAssetPath || h.meta?.wereadDoodleUrl || h.meta?.cropImageDataUrl)) return false
      if (options?.feature === 'withComment' && !h.comments?.length) return false
      if (options?.feature === 'noComment' && h.comments?.length) return false
      if (options?.feature === 'remoteDeleted' && !(h.meta?.wereadRemoteDeletedAt || h.tags?.includes(WEREAD_REMOTE_DELETED_TAG))) return false
      const created = h.meta?.remoteCreatedAt ?? h.created ?? 0
      if (options?.createdAfter !== undefined && created < options.createdAfter) return false
      if (options?.createdBefore !== undefined && created > options.createdBefore) return false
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

    const sortBy: HighlightSortBy = options?.sortBy ?? 'updated'
    const sortDirMul = options?.sortOrder === 'asc' ? 1 : -1
    list.sort((a, b) => {
      if (sortBy === 'bookOrder') {
        const cmp = compareHighlightBookOrder(a, b)
        return options?.sortOrder === 'desc' ? -cmp : cmp
      }
      if (sortBy === 'created') {
        const ta = a.meta?.remoteCreatedAt ?? a.created ?? 0
        const tb = b.meta?.remoteCreatedAt ?? b.created ?? 0
        return (ta - tb) * sortDirMul
      }
      if (sortBy === 'commentCount') {
        const ca = a.comments?.length ?? 0
        const cb = b.comments?.length ?? 0
        if (ca !== cb) return (ca - cb) * sortDirMul
        return ((b.updated || b.created || 0) - (a.updated || a.created || 0))
      }
      const ua = a.updated || a.created || 0
      const ub = b.updated || b.created || 0
      return (ua - ub) * sortDirMul
    })
    if (options?.limit && options.limit > 0) {
      list = list.slice(0, options.limit)
    }
    return list
  }

  async countArchiveNotes(archives: readonly ArchiveItem[]): Promise<Record<string, ArchiveNoteMetrics>> {
    const byPath = new Map(archives.map((archive) => [archive.notePath, archive.id]))
    const byId = new Map(archives.map((archive) => [archive.id, {
      totalCards: 0, highlightCards: 0, doodleCards: 0, commentCount: 0, latestCardAt: 0,
    }]))
    for (const card of await this.getAllHighlights()) {
      const id = card.archiveId || byPath.get(card.filePath)
      const stats = id ? byId.get(id) : undefined
      if (!stats) continue
      stats.totalCards++
      if (card.meta?.imageAssetPath || card.meta?.wereadDoodleUrl) stats.doodleCards++
      else stats.highlightCards++
      stats.commentCount += card.comments?.length ?? 0
      stats.latestCardAt = Math.max(stats.latestCardAt, card.meta?.remoteCreatedAt ?? 0, card.updated ?? card.created ?? 0)
    }
    return Object.fromEntries(byId)
  }

  async upsertHighlight(
    input: Partial<OptimizedHighlight> & { filePath: string; content: string },
    options?: {
      preserveExistingComments?: boolean
      replaceWeReadComments?: boolean
      restoreDismissed?: boolean
      recordActivity?: boolean
    },
  ): Promise<OptimizedHighlight> {
    const [record] = await this.upsertHighlightsForFile(input.filePath, [input], options)
    return record
  }

  private async upsertHighlightsForFile(
    path: string,
    inputs: Array<Partial<OptimizedHighlight> & { content: string }>,
    options?: {
      preserveExistingComments?: boolean
      replaceWeReadComments?: boolean
      restoreDismissed?: boolean
      recordActivity?: boolean
    },
  ): Promise<OptimizedHighlight[]> {
    if (inputs.length === 0) return []
    await this.initialize()
    const mapping = await this.readFileMapping()
    const filePath = path.trim()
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
    const records: OptimizedHighlight[] = []
    for (const input of inputs) {
      const id = input.id?.trim() || `hl-${randomUUID().slice(0, 10)}`
      const existing = shard.highlights[id]

      const dismissedCommentIds = new Set(
        options?.restoreDismissed
          ? []
          : (input.meta?.dismissedWeReadCommentIds ?? existing?.meta?.dismissedWeReadCommentIds ?? []),
      )
      const filteredIncomingComments = (input.comments ?? []).filter((c) => {
        const srcId = c.wereadSourceId || (c.id.startsWith('wr-cmt:') ? c.id : undefined)
        return !srcId || (!dismissedCommentIds.has(srcId) && !dismissedCommentIds.has(legacyWeReadCommentId(id, c.content)))
      })

      let mergedComments = filteredIncomingComments.length || input.comments !== undefined
        ? filteredIncomingComments
        : existing?.comments ?? []

      if (options?.preserveExistingComments && existing?.comments?.length) {
        const incomingBySource = new Map<string, OptimizedComment>()
        for (const inc of filteredIncomingComments) {
          incomingBySource.set(inc.id, inc)
          if (inc.wereadSourceId) incomingBySource.set(inc.wereadSourceId, inc)
        }

        const byId = new Map<string, OptimizedComment>()
        const consumedIncomingIds = new Set<string>()

        for (const c of existing.comments) {
          if (c.localEdited) {
            // Dual-track protection: NEVER overwrite locally edited WeRead thoughts even during full overwrite!
            const matchedRemote = incomingBySource.get(c.wereadSourceId ?? c.id)
            if (matchedRemote) {
              consumedIncomingIds.add(matchedRemote.id)
              byId.set(c.id, { ...c, wereadOriginalContent: matchedRemote.content })
            } else {
              byId.set(c.id, c)
            }
            continue
          }

          if (c.wereadSourceId && incomingBySource.has(c.wereadSourceId)) {
            const updatedRemote = incomingBySource.get(c.wereadSourceId)!
            consumedIncomingIds.add(updatedRemote.id)
            byId.set(c.id, { ...updatedRemote, id: c.id })
            continue
          }

          if (!options.replaceWeReadComments || !isWeReadComment(c)) {
            byId.set(c.id, c)
          }
        }

        for (const c of filteredIncomingComments) {
          if (!byId.has(c.id) && !consumedIncomingIds.has(c.id)) {
            byId.set(c.id, c)
          }
        }
        mergedComments = [...byId.values()]
      }

      // Extract inline `#tag` tokens from manual comments (Obsidian / Flomo style)
      const inlineTagsFromComments: string[] = []
      for (const c of mergedComments) {
        if (c.type !== 'manual') continue
        const tagRe = /(?:^|\s)#([^\s#,，。；;:：!！?？"'()[\]{}]+)/g
        let tm: RegExpExecArray | null
        while ((tm = tagRe.exec(c.content)) !== null) {
          const cleanTag = tm[1].trim()
          if (cleanTag && cleanTag.length <= 24) {
            inlineTagsFromComments.push(cleanTag)
          }
        }
      }

      const baseTags =
        input.tags !== undefined
          ? input.tags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)
          : (existing?.tags ?? []).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)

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
        tags: Array.from(new Set([...baseTags, ...inlineTagsFromComments])),
        linkedMindMapIds: Array.from(
          new Set([...(existing?.linkedMindMapIds ?? []), ...(input.linkedMindMapIds ?? [])]),
        ),
        sourceKind: input.sourceKind ?? existing?.sourceKind ?? 'native',
        deleted: false,
      }

      shard.highlights[id] = record
      records.push(record)
    }
    shard.lastModified = now
    await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
    return records
  }

  private async unlinkHighlightIdsFromMindMaps(removedIds: Set<string>): Promise<void> {
    if (removedIds.size === 0) return
    const maps = await this.listMindMaps()
    for (const doc of maps) {
      if (!doc || typeof doc !== 'object') continue
      let changed = false
      const scrub = (node: MindMapNode | undefined | null) => {
        if (!node || typeof node !== 'object') return
        if (node.linkedHighlightId && removedIds.has(node.linkedHighlightId)) {
          delete node.linkedHighlightId
          changed = true
        }
        if (Array.isArray(node.children)) {
          for (const child of node.children) scrub(child)
        } else {
          ;(node as { children: MindMapNode[] }).children = []
          changed = true
        }
      }
      scrub(doc.root)
      if (Array.isArray(doc.floatingTopics)) {
        for (const ft of doc.floatingTopics) scrub(ft)
      }
      if (changed) {
        await atomicWriteUtf8(
          join(this.libraryRoot, MINDMAPS_SUBDIR, `${doc.id}.json`),
          JSON.stringify({ ...doc, updatedAt: Date.now() }, null, 2),
        )
      }
    }
  }

  /**
   * Delete a single highlight card from DSH standalone space.
   * Refuses to touch a directory containing `.obsidian` when `forbidExternalObsidianVault` is enabled (default).
   */
  async deleteHighlight(
    highlightId: string,
    options?: { forbidExternalObsidianVault?: boolean; recordWeReadTombstone?: boolean; locale?: LocaleId },
  ): Promise<{ deleted: boolean; removedId: string }> {
    const locale = options?.locale ?? 'zh-CN'
    const cleanId = highlightId.trim()
    if (!cleanId) return { deleted: false, removedId: cleanId }
    if (options?.forbidExternalObsidianVault !== false && existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeleteHighlightForbidden'))
    }

    const dir = join(this.libraryRoot, HIGHLIGHTS_SUBDIR)
    if (!existsSync(dir)) return { deleted: false, removedId: cleanId }
    const files = await readdir(dir).catch(() => [] as string[])
    const removedShardRels = new Set<string>()
    const stillReferencedDoodleAssets = new Set<string>()
    let deletedRecord: OptimizedHighlight | undefined
    let deleted = false

    for (const file of files) {
      if (!file.endsWith('.json')) continue
      const shardRel = `${HIGHLIGHTS_SUBDIR}/${file}`
      const absShard = join(dir, file)
      try {
        const shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
        for (const [hid, h] of Object.entries(shard.highlights ?? {})) {
          if (hid !== cleanId && h && !h.deleted && h.meta?.imageAssetPath) {
            stillReferencedDoodleAssets.add(normalizeRelPath(h.meta.imageAssetPath))
          }
        }
        if (!shard.highlights || !(cleanId in shard.highlights)) continue
        const target = shard.highlights[cleanId]
        if (target && !target.deleted) {
          deleted = true
          deletedRecord = target
        }
        delete shard.highlights[cleanId]
        const remainingActive = Object.values(shard.highlights).filter((h) => h && !h.deleted)
        if (remainingActive.length === 0) {
          await rm(absShard, { force: true })
          removedShardRels.add(shardRel)
        } else {
          shard.lastModified = Date.now()
          await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
        }
      } catch {
        // Ignore unreadable shard
      }
    }

    if (removedShardRels.size > 0) {
      const mapping = await this.readFileMapping()
      let mapChanged = false
      for (const [docPath, rel] of mapping.entries()) {
        if (removedShardRels.has(rel.replace(/^\/+/, ''))) {
          mapping.delete(docPath)
          mapChanged = true
        }
      }
      if (mapChanged) await this.writeFileMapping(mapping)
    }

    if (deleted) {
      await this.unlinkHighlightIdsFromMindMaps(new Set([cleanId]))

      // Record local tombstone on parent WeRead archive so incremental sync won't resurrect user-deleted cards
      if (
        options?.recordWeReadTombstone !== false &&
        deletedRecord?.sourceKind === 'weread' &&
        deletedRecord.archiveId &&
        !existsSync(join(this.libraryRoot, '.obsidian'))
      ) {
        const index = await this.readArchivesIndex()
        const arc = index[deletedRecord.archiveId]
        if (arc?.wereadMeta) {
          const nextDismissed = Array.from(new Set([...(arc.wereadMeta.dismissedHighlightIds ?? []), cleanId]))
          index[arc.id] = {
            ...arc,
            wereadMeta: {
              ...arc.wereadMeta,
              dismissedHighlightIds: nextDismissed,
            },
            updatedAt: Date.now(),
          }
          await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
        }
      }

      // Clean up orphaned WeRead doodle PNG asset if no other card references it
      const assetRel = deletedRecord?.meta?.imageAssetPath
      if (
        assetRel &&
        !stillReferencedDoodleAssets.has(normalizeRelPath(assetRel)) &&
        !existsSync(join(this.libraryRoot, '.obsidian'))
      ) {
        try {
          const absAsset = this.resolveSafe(assetRel)
          if (existsSync(absAsset)) await rm(absAsset, { force: true })
        } catch {
          /* ignore */
        }
      }
    }
    return { deleted, removedId: cleanId }
  }

  /**
   * Batch update color, annotation style, and `#tags` across multiple selected highlight cards.
   */
  async batchUpdateHighlights(
    ids: string[],
    patch: {
      color?: HighlightColor
      style?: AnnotationStyle
      restoreWeReadStyle?: boolean
      addTags?: string[]
      removeTags?: string[]
      replaceTags?: string[]
    },
    locale: LocaleId = 'zh-CN',
  ): Promise<{ updatedCount: number }> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianBatchUpdateHighlightForbidden'))
    }
    const targetIds = new Set(ids.map((x) => x.trim()).filter(Boolean))
    if (targetIds.size === 0) return { updatedCount: 0 }

    const dir = join(this.libraryRoot, HIGHLIGHTS_SUBDIR)
    if (!existsSync(dir)) return { updatedCount: 0 }
    const files = await readdir(dir).catch(() => [] as string[])
    let updatedCount = 0
    const now = Date.now()

    const cleanAdd = (patch.addTags ?? []).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)
    const cleanRemove = new Set((patch.removeTags ?? []).map((t) => t.replace(/^#+/, '').trim().toLowerCase()))
    const cleanReplace =
      patch.replaceTags !== undefined
        ? patch.replaceTags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)
        : undefined

    for (const file of files) {
      if (!file.endsWith('.json')) continue
      const absShard = join(dir, file)
      try {
        const shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
        if (!shard.highlights) continue
        let shardMutated = false

        for (const [id, hl] of Object.entries(shard.highlights)) {
          if (!hl || hl.deleted || !targetIds.has(hl.id || id)) continue
          if (patch.color) hl.color = normalizeHighlightColor(patch.color)
          if (patch.style) hl.style = normalizeAnnotationStyle(patch.style)
          if (hl.sourceKind === 'weread' && hl.meta) {
            if (patch.restoreWeReadStyle && hl.meta.wereadStyle) {
              const { color, style } = hl.meta.wereadStyle
              hl.color = color
              hl.style = style
              delete hl.meta.wereadLocalStyleOverride
            } else if (patch.color || patch.style) {
              hl.meta.wereadLocalStyleOverride = {
                ...hl.meta.wereadLocalStyleOverride,
                ...(patch.color ? { color: true } : {}),
                ...(patch.style ? { style: true } : {}),
              }
            }
          }
          if (cleanReplace !== undefined) {
            hl.tags = Array.from(new Set(cleanReplace))
          } else if (cleanAdd.length > 0 || cleanRemove.size > 0) {
            const cur = (hl.tags ?? []).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)
            const merged = Array.from(new Set([...cur, ...cleanAdd])).filter(
              (t) => !cleanRemove.has(t.toLowerCase()),
            )
            hl.tags = merged
          }
          hl.updated = now
          shardMutated = true
          updatedCount++
        }

        if (shardMutated) {
          shard.lastModified = now
          await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
        }
      } catch {
        // Ignore broken shard
      }
    }

    return { updatedCount }
  }

  /**
   * Batch delete multiple highlight cards strictly inside DSH standalone library.
   */
  async batchDeleteHighlights(
    ids: string[],
    options?: { forbidExternalObsidianVault?: boolean; recordWeReadTombstone?: boolean; locale?: LocaleId },
  ): Promise<{ removedCount: number }> {
    const locale = options?.locale ?? 'zh-CN'
    if (options?.forbidExternalObsidianVault !== false && existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianBatchDeleteHighlightForbidden'))
    }
    let removedCount = 0
    for (const rawId of ids) {
      const res = await this.deleteHighlight(rawId, options)
      if (res.deleted) removedCount++
    }
    return { removedCount }
  }

  /**
   * Count how many active `sourceKind === 'obsidian'` imported cards currently reside in this DSH standalone library.
   */
  async countImportedObsidianHighlights(): Promise<number> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) return 0
    const list = await this.getAllHighlights({ sourceKind: 'obsidian' })
    return list.length
  }

  /**
   * Purge ONLY copies imported from Obsidian (`sourceKind === 'obsidian'`) inside DSH standalone library.
   * Strictly refuses to run if `libraryRoot` contains `.obsidian`, ensuring 0 risk to the user's real Obsidian Vault.
   */
  async purgeImportedObsidianContent(
    locale: LocaleId = 'zh-CN',
  ): Promise<{ removedHighlights: number; removedShards: number }> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianPurgeGuard'))
    }

    const dir = join(this.libraryRoot, HIGHLIGHTS_SUBDIR)
    if (!existsSync(dir)) return { removedHighlights: 0, removedShards: 0 }

    const files = await readdir(dir).catch(() => [] as string[])
    const removedIds = new Set<string>()
    const removedShardRels = new Set<string>()
    let removedShards = 0

    for (const file of files) {
      if (!file.endsWith('.json')) continue
      const shardRel = `${HIGHLIGHTS_SUBDIR}/${file}`
      const absShard = join(dir, file)
      try {
        const shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
        const entries = Object.entries(shard.highlights ?? {})
        let mutated = false
        for (const [id, h] of entries) {
          if (h && h.sourceKind === 'obsidian') {
            if (!h.deleted) removedIds.add(h.id || id)
            delete shard.highlights[id]
            mutated = true
          }
        }
        if (!mutated) continue

        const remainingActive = Object.values(shard.highlights ?? {}).filter((h) => h && !h.deleted)
        if (remainingActive.length === 0) {
          await rm(absShard, { force: true })
          removedShardRels.add(shardRel)
          removedShards++
        } else {
          shard.lastModified = Date.now()
          await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
        }
      } catch {
        // Ignore broken shard
      }
    }

    if (removedShardRels.size > 0) {
      const mapping = await this.readFileMapping()
      let mapChanged = false
      for (const [docPath, rel] of mapping.entries()) {
        if (removedShardRels.has(rel.replace(/^\/+/, ''))) {
          mapping.delete(docPath)
          mapChanged = true
        }
      }
      if (mapChanged) await this.writeFileMapping(mapping)
    }

    if (removedIds.size > 0) {
      await this.unlinkHighlightIdsFromMindMaps(removedIds)
    }

    return {
      removedHighlights: removedIds.size,
      removedShards,
    }
  }

  async saveMediaAsset(
    dataUrlOrBase64: string,
    mimeHint?: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ assetPath: string; mimeType: string; byteLength: number }> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianMediaWriteForbidden'))
    }
    await this.initialize(locale)
    const trimmed = String(dataUrlOrBase64 ?? '').trim()
    if (!trimmed) throw new Error(translate(locale, 'host.vault.imageEmpty'))

    let mimeType = (mimeHint || 'image/png').toLowerCase()
    let rawPayload = trimmed
    let isSvgUtf8 = false

    const dataMatch = trimmed.match(/^data:([^;,]+)(;base64)?,([\s\S]+)$/i)
    if (dataMatch) {
      mimeType = dataMatch[1].trim().toLowerCase()
      const isB64 = Boolean(dataMatch[2])
      rawPayload = dataMatch[3]
      if (!isB64 && mimeType.includes('svg')) {
        isSvgUtf8 = true
      }
    }

    const bytes = isSvgUtf8
      ? Buffer.from(decodeURIComponent(rawPayload), 'utf8')
      : Buffer.from(rawPayload.replace(/\s+/g, ''), 'base64')

    if (bytes.byteLength === 0) throw new Error(translate(locale, 'host.vault.imageDecodedEmpty'))
    if (bytes.byteLength > 12 * 1024 * 1024) {
      throw new Error(translate(locale, 'host.vault.imageTooLarge'))
    }

    const ext = mimeType.includes('svg')
      ? 'svg'
      : mimeType.includes('jpeg') || mimeType.includes('jpg')
        ? 'jpg'
        : mimeType.includes('webp')
          ? 'webp'
          : mimeType.includes('gif')
            ? 'gif'
            : 'png'

    const hash16 = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
    const relPath = `${MEDIA_ASSETS_SUBDIR}/media-${hash16}.${ext}`
    const absDest = this.resolveSafe(relPath)
    if (!existsSync(absDest)) {
      await mkdir(dirname(absDest), { recursive: true })
      const tmp = `${absDest}.tmp.${process.pid}.${Date.now()}`
      await writeFile(tmp, bytes)
      await rename(tmp, absDest)
    }
    return { assetPath: relPath, mimeType, byteLength: bytes.byteLength }
  }

  async addHighlightComment(
    highlightId: string,
    commentText: string,
    commentType: 'ai' | 'manual' | 'fusion' = 'manual',
    images?: string[],
    _locale: LocaleId = 'zh-CN',
  ): Promise<OptimizedHighlight | null> {
    const cleanImages = Array.isArray(images) ? images.map((x) => String(x).trim()).filter(Boolean) : []
    if (!commentText.trim() && cleanImages.length === 0) return null
    const all = await this.getAllHighlights({ id: highlightId })
    const target = all[0]
    if (!target) return null
    const now = Date.now()
    const comment: OptimizedComment = {
      id: `cmt-${now}-${Math.random().toString(36).slice(2, 6)}`,
      content: commentText.trim(),
      type: commentType,
      timestamp: new Date(now).toISOString(),
      created: now,
      updated: now,
      ...(cleanImages.length > 0 ? { images: cleanImages } : {}),
    }
    return this.upsertHighlight({
      ...target,
      updated: now,
      comments: [...(target.comments ?? []), comment],
    })
  }

  async updateHighlightComment(
    highlightId: string,
    commentId: string,
    nextContent: string,
    nextImages?: string[],
    locale: LocaleId = 'zh-CN',
  ): Promise<OptimizedHighlight | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianEditCommentForbidden'))
    }
    const trimmed = nextContent.trim()
    const all = await this.getAllHighlights({ id: highlightId })
    const target = all[0]
    if (!target) return null
    const existingCmt = (target.comments ?? []).find((c) => c.id === commentId)
    const resolvedImages =
      nextImages !== undefined
        ? nextImages.map((x) => String(x).trim()).filter(Boolean)
        : existingCmt?.images ?? []
    if (!trimmed && resolvedImages.length === 0) {
      return this.deleteHighlightComment(highlightId, commentId, locale)
    }
    const now = Date.now()
    const nextComments = (target.comments ?? []).map((c) => {
      if (c.id !== commentId) return c
      const imgPatch = resolvedImages.length > 0 ? { images: resolvedImages } : { images: undefined }
      if (!isWeReadComment(c)) {
        return { ...c, content: trimmed, ...imgPatch, updated: now }
      }
      const orig = c.wereadOriginalContent ?? c.content
      const sourceId = c.wereadSourceId || c.id
      if (trimmed === orig.trim() && resolvedImages.length === 0) {
        const { localEdited: _le, wereadOriginalContent: _orig, images: _im, ...rest } = c
        return { ...rest, content: orig, wereadSourceId: sourceId, updated: now }
      }
      return {
        ...c,
        content: trimmed,
        ...imgPatch,
        updated: now,
        wereadSourceId: sourceId,
        localEdited: true,
        wereadOriginalContent: orig,
      }
    })
    return this.upsertHighlight({
      ...target,
      updated: now,
      comments: nextComments,
    })
  }

  async updateHighlightImages(
    highlightId: string,
    images: string[],
    locale: LocaleId = 'zh-CN',
  ): Promise<OptimizedHighlight | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianEditCardImagesForbidden'))
    }
    const all = await this.getAllHighlights({ id: highlightId })
    const target = all[0]
    if (!target) return null
    const cleanImages = images.map((x) => String(x).trim()).filter(Boolean)
    return this.upsertHighlight({
      ...target,
      images: cleanImages.length > 0 ? cleanImages : undefined,
      updated: Date.now(),
    })
  }

  async restoreOriginalWeReadComment(
    highlightId: string,
    commentId: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<OptimizedHighlight | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianEditCommentForbidden'))
    }
    const all = await this.getAllHighlights()
    const target = all.find((h) => h.id === highlightId)
    if (!target) return null
    const now = Date.now()
    let restored = false
    const nextComments = (target.comments ?? []).map((c) => {
      if (c.id !== commentId || !c.wereadOriginalContent) return c
      restored = true
      const { localEdited: _le, wereadOriginalContent: orig, ...rest } = c
      return {
        ...rest,
        content: orig,
        updated: now,
      }
    })
    if (!restored) return target
    return this.upsertHighlight({
      ...target,
      updated: now,
      comments: nextComments,
    })
  }

  async deleteHighlightComment(
    highlightId: string,
    commentId: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<OptimizedHighlight | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeleteCommentForbidden'))
    }
    const all = await this.getAllHighlights()
    const target = all.find((h) => h.id === highlightId)
    if (!target) return null
    const now = Date.now()
    const deleting = (target.comments ?? []).find((c) => c.id === commentId)
    const nextComments = (target.comments ?? []).filter((c) => c.id !== commentId)
    let nextMeta = target.meta
    if (deleting && isWeReadComment(deleting)) {
      const srcId = deleting.wereadSourceId || deleting.id
      nextMeta = {
        ...(target.meta ?? {}),
        dismissedWeReadCommentIds: Array.from(
          new Set([...(target.meta?.dismissedWeReadCommentIds ?? []), srcId]),
        ),
      }
    }
    return this.upsertHighlight({
      ...target,
      meta: nextMeta,
      updated: now,
      comments: nextComments,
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

  async upsertQuickNote(
    payload: QuickNotePayload,
    options?: { recordActivity?: boolean; locale?: LocaleId },
  ): Promise<{
    clientNoteId: string
    notePath: string
    contentHash: string
    created: boolean
    syncedAt: string
    vaultName: string
  }> {
    await this.initialize(options?.locale)
    const pending = this.quickNoteWrite.then(() => this.writeQuickNote(payload, options))
    this.quickNoteWrite = pending.then(() => undefined, () => undefined)
    return pending
  }

  private async writeQuickNote(payload: QuickNotePayload, options?: { recordActivity?: boolean; locale?: LocaleId }) {
    const locale = options?.locale ?? 'zh-CN'
    const index = await this.readQuickNoteIndex()
    const clientNoteId = payload.clientNoteId?.trim() || `qn-${randomUUID().slice(0, 8)}`
    const existing = index[clientNoteId]
    const folder = normalizeRelPath(payload.targetFolder || 'Library/Inbox') || 'Library/Inbox'
    const safeTitle = sanitizeFileName(
      payload.title || payload.content.slice(0, 28) || translate(locale, 'host.vault.quickNoteDefaultTitle'),
    )
    let notePath = existing?.notePath || normalizeRelPath(payload.notePath || `${folder}/${safeTitle}.md`)
    const pathsInUse = new Set(Object.values(index).filter((item) => item.clientNoteId !== clientNoteId).map((item) => item.notePath))
    if (pathsInUse.has(notePath) || (!existing && !payload.notePath && existsSync(this.resolveSafe(notePath)))) {
      const base = `${folder}/${safeTitle}-${hashFilePath(clientNoteId)}`
      notePath = `${base}.md`
      for (let suffix = 2; pathsInUse.has(notePath) || existsSync(this.resolveSafe(notePath)); suffix++) {
        notePath = `${base}-${suffix}.md`
      }
    }
    const nowIso = new Date().toISOString()
    const kind = payload.kind ?? existing?.kind ?? 'note'
    const completed = typeof payload.completed === 'boolean' ? payload.completed : existing?.completed ?? false
    const tags = Array.from(new Set(payload.tags ?? existing?.tags ?? []))
    const dueAt =
      payload.dueAt === null
        ? undefined
        : typeof payload.dueAt === 'number' && Number.isFinite(payload.dueAt)
          ? payload.dueAt
          : existing?.dueAt
    const remindedAt =
      payload.remindedAt === null
        ? undefined
        : typeof payload.remindedAt === 'number' && Number.isFinite(payload.remindedAt)
          ? payload.remindedAt
          : existing?.remindedAt
    const recurrence = payload.recurrence ?? existing?.recurrence ?? 'none'
    const priority = payload.priority ?? existing?.priority ?? 'none'
    const externalTaskId = payload.externalTaskId ?? existing?.externalTaskId
    const externalProjectId = payload.externalProjectId ?? existing?.externalProjectId
    const externalTaskUrl = payload.externalTaskUrl ?? existing?.externalTaskUrl
    const images =
      payload.images !== undefined
        ? payload.images.map((x) => String(x).trim()).filter(Boolean)
        : existing?.images

    const mdText = [
      '---',
      `clientNoteId: ${JSON.stringify(clientNoteId)}`,
      `kind: ${JSON.stringify(kind)}`,
      `completed: ${String(completed)}`,
      `title: ${JSON.stringify(payload.title || safeTitle)}`,
      ...(dueAt ? [`dueAt: ${dueAt}`] : []),
      ...(priority && priority !== 'none' ? [`priority: ${JSON.stringify(priority)}`] : []),
      ...(recurrence && recurrence !== 'none' ? [`recurrence: ${JSON.stringify(recurrence)}`] : []),
      `updatedAt: ${JSON.stringify(nowIso)}`,
      'tags:',
      ...tags.map((t) => `  - ${JSON.stringify(t)}`),
      '---',
      '',
      `# ${kind === 'todo' ? (completed ? '[x] ' : '[ ] ') : ''}${payload.title || safeTitle}`,
      '',
      payload.content.trim(),
      ...(images && images.length > 0
        ? ['', ...images.map((img, idx) => `![${translate(locale, 'host.vault.imageAltN', { n: idx + 1 })}](${img})`)]
        : []),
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
      ...(dueAt ? { dueAt } : {}),
      ...(remindedAt ? { remindedAt } : {}),
      ...(recurrence && recurrence !== 'none' ? { recurrence } : {}),
      ...(priority && priority !== 'none' ? { priority } : {}),
      ...(externalTaskId ? { externalTaskId } : {}),
      ...(externalProjectId ? { externalProjectId } : {}),
      ...(externalTaskUrl ? { externalTaskUrl } : {}),
      notePath,
      title: payload.title || safeTitle,
      content: payload.content.trim(),
      tags,
      ...(images && images.length > 0 ? { images } : {}),
      sourceContext: payload.sourceContext ?? existing?.sourceContext,
      createdAt: existing?.createdAt || payload.createdAt || nowIso,
      updatedAt: nowIso,
      lastSyncedAt: nowIso,
      contentHash,
    }
    await atomicWriteUtf8(join(this.libraryRoot, QUICKNOTE_INDEX_REL), JSON.stringify(index, null, 2))
    if (!existing && options?.recordActivity !== false) {
      await this.recordReadingActivity({ notesCreated: 1 })
    }
    return {
      clientNoteId,
      notePath,
      contentHash,
      created: !existing,
      syncedAt: nowIso,
      vaultName: this.getLibraryName(locale),
    }
  }

  async toggleQuickNoteTodo(clientNoteId: string): Promise<QuickNoteRecord | null> {
    const index = await this.readQuickNoteIndex()
    const item = index[clientNoteId]
    if (!item) return null
    const nextCompleted = !item.completed
    // If recurring todo is marked completed, advance `dueAt` to next cycle and keep actionable if desired, or complete cleanly:
    if (nextCompleted && item.dueAt && item.recurrence && item.recurrence !== 'none') {
      const stepMs = item.recurrence === 'daily' ? 86_400_000 : 7 * 86_400_000
      const base = Math.max(Date.now(), item.dueAt)
      await this.upsertQuickNote({
        ...item,
        kind: 'todo',
        completed: false,
        dueAt: base + stepMs,
        remindedAt: null,
      })
      return (await this.readQuickNoteIndex())[clientNoteId] ?? null
    }
    await this.upsertQuickNote({
      ...item,
      kind: 'todo',
      completed: nextCompleted,
    })
    return (await this.readQuickNoteIndex())[clientNoteId] ?? null
  }

  async deleteQuickNote(clientNoteId: string, locale: LocaleId = 'zh-CN'): Promise<boolean> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeleteQuickNoteForbidden'))
    }
    const index = await this.readQuickNoteIndex()
    const item = index[clientNoteId]
    if (!item) return false
    delete index[clientNoteId]
    await atomicWriteUtf8(join(this.libraryRoot, QUICKNOTE_INDEX_REL), JSON.stringify(index, null, 2))
    try {
      const abs = this.resolveSafe(item.notePath)
      if (existsSync(abs)) await rm(abs, { force: true })
    } catch {
      /* ignore */
    }
    return true
  }

  async listQuickNotes(): Promise<QuickNoteRecord[]> {
    const index = await this.readQuickNoteIndex()
    return Object.values(index).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async readQuickNote(key: string): Promise<QuickNoteRecord | null> {
    const index = await this.readQuickNoteIndex()
    return index[key] ?? Object.values(index).find((n) => n.notePath === key) ?? null
  }

  // ── Synapse Prompt Staging Board (`readingspace-web` PromptBufferPanel full parity) ──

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

  async upsertSynapsePrompt(
    item: Partial<SynapsePromptItem> & { content: string; pinned?: boolean; completed?: boolean },
    locale: LocaleId = 'zh-CN',
  ): Promise<SynapsePromptItem> {
    await this.initialize(locale)
    const list = await this.listSynapsePrompts()
    const nowIso = new Date().toISOString()
    const nowMs = Date.now()
    const id = item.id?.trim() || `syn-${randomUUID().slice(0, 8)}`
    const idx = list.findIndex((x) => x.id === id)
    const prev = idx >= 0 ? list[idx] : undefined

    const pinnedAt =
      typeof item.pinned === 'boolean'
        ? item.pinned
          ? prev?.pinnedAt || nowMs
          : undefined
        : item.pinnedAt !== undefined
          ? item.pinnedAt
          : prev?.pinnedAt

    const completedAt =
      typeof item.completed === 'boolean'
        ? item.completed
          ? prev?.completedAt || nowMs
          : undefined
        : item.completedAt !== undefined
          ? item.completedAt
          : prev?.completedAt

    const cleanedExplicitTitle = item.title ? sanitizeSynapseTitleInput(item.title) : ''
    const cleanedPrevTitle = prev?.title ? sanitizeSynapseTitleInput(prev.title) : ''
    const cleanedFallbackTitle = sanitizeSynapseTitleInput(item.content).slice(0, 30)

    const resolvedImages =
      item.images !== undefined
        ? item.images.map((x) => String(x).trim()).filter(Boolean)
        : prev?.images

    const next: SynapsePromptItem = {
      id,
      title:
        cleanedExplicitTitle ||
        cleanedPrevTitle ||
        cleanedFallbackTitle ||
        translate(locale, 'host.vault.synapseSnippetDefault'),
      content: item.content.trim(),
      tags: item.tags ?? prev?.tags ?? [],
      ...(resolvedImages && resolvedImages.length > 0 ? { images: resolvedImages } : {}),
      sourceRef: item.sourceRef ?? prev?.sourceRef,
      sourceUrl: item.sourceUrl ?? prev?.sourceUrl,
      sourceTitle: item.sourceTitle ?? prev?.sourceTitle,
      selected: item.selected ?? prev?.selected ?? true,
      ...(pinnedAt ? { pinnedAt } : {}),
      ...(completedAt ? { completedAt } : {}),
      createdAt: prev ? prev.createdAt : item.createdAt || nowIso,
      updatedAt: nowIso,
    }
    if (idx >= 0 && pinnedAt && !prev?.pinnedAt) {
      list.splice(idx, 1)
      list.unshift(next)
    } else if (idx >= 0) {
      list[idx] = next
    } else {
      list.unshift(next)
    }
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(list, null, 2))
    return next
  }

  reorderSynapsePrompt(id: string, destination: 'up' | 'down' | { targetId: string }): Promise<SynapsePromptItem[]> {
    const pending = this.synapseReorder.then(async () => {
      const list = await this.listSynapsePrompts()
      const idx = list.findIndex((x) => x.id === id)
      if (idx < 0) return list
      const to = typeof destination === 'string'
        ? idx + (destination === 'up' ? -1 : 1)
        : list.findIndex((item) => item.id === destination.targetId)
      if (typeof destination !== 'string') {
        const source = list[idx]
        const target = list[to]
        if (!target || source.completedAt || target.completedAt || Boolean(source.pinnedAt) !== Boolean(target.pinnedAt)) return list
      }
      const copy = moveListItem(list, idx, to)
      if (copy === list) return list
      await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(copy, null, 2))
      return copy
    })
    this.synapseReorder = pending.then(() => undefined, () => undefined)
    return pending
  }

  async setSynapsePromptOrder(orderedIds: string[]): Promise<SynapsePromptItem[]> {
    const list = await this.listSynapsePrompts()
    if (list.length <= 1 || orderedIds.length === 0) return list
    const byId = new Map(list.map((item) => [item.id, item]))
    const reordered: SynapsePromptItem[] = []
    const seen = new Set<string>()
    for (const id of orderedIds) {
      const hit = byId.get(id)
      if (hit && !seen.has(id)) {
        reordered.push(hit)
        seen.add(id)
      }
    }
    for (const item of list) {
      if (!seen.has(item.id)) {
        reordered.push(item)
      }
    }
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(reordered, null, 2))
    return reordered
  }

  async sortSynapsePromptsByTime(order: 'asc' | 'desc'): Promise<SynapsePromptItem[]> {
    const list = await this.listSynapsePrompts()
    const sorted = [...list].sort((a, b) =>
      order === 'asc' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt),
    )
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(sorted, null, 2))
    return sorted
  }

  async mergeSynapsePrompts(
    ids: string[],
    locale: LocaleId = 'zh-CN',
  ): Promise<{ merged: SynapsePromptItem | null; synapsePrompts: SynapsePromptItem[] }> {
    const list = await this.listSynapsePrompts()
    const idSet = new Set(ids)
    const chosen = list.filter((x) => idSet.has(x.id))
    if (chosen.length < 2) {
      return { merged: null, synapsePrompts: list }
    }
    const nowIso = new Date().toISOString()
    const mergedImages = Array.from(new Set(chosen.flatMap((c) => c.images ?? [])))
    const mergedItem: SynapsePromptItem = {
      id: `syn-${randomUUID().slice(0, 8)}`,
      title: translate(locale, 'host.vault.synapseMergedTitle', {
        count: chosen.length,
        preview: chosen[0].title.slice(0, 18),
      }),
      content: chosen.map((c) => c.content).join('\n\n'),
      tags: Array.from(new Set(chosen.flatMap((c) => c.tags))),
      ...(mergedImages.length > 0 ? { images: mergedImages } : {}),
      sourceTitle: chosen.map((c) => c.sourceTitle).filter(Boolean).join(' / ') || undefined,
      selected: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    const firstIdx = list.findIndex((x) => idSet.has(x.id))
    const remaining = list.filter((x) => !idSet.has(x.id))
    remaining.splice(Math.max(0, firstIdx), 0, mergedItem)
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(remaining, null, 2))
    return { merged: mergedItem, synapsePrompts: remaining }
  }

  async deleteSynapsePrompt(id: string): Promise<boolean> {
    const list = await this.listSynapsePrompts()
    const next = list.filter((x) => x.id !== id)
    if (next.length === list.length) return false
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(next, null, 2))
    return true
  }

  async batchDeleteSynapsePrompts(ids?: string[]): Promise<SynapsePromptItem[]> {
    if (!ids || ids.length === 0) {
      await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify([], null, 2))
      return []
    }
    const idSet = new Set(ids)
    const list = await this.listSynapsePrompts()
    const next = list.filter((x) => !idSet.has(x.id))
    await atomicWriteUtf8(join(this.libraryRoot, SYNAPSE_BUFFER_REL), JSON.stringify(next, null, 2))
    return next
  }

  /**
   * Convert one or more Synapse staging items into QuickNote (`note` or `todo`) with optional source removal (#22).
   */
  async convertSynapseToQuickNote(
    ids: string[],
    kind: 'note' | 'todo',
    removeSource: boolean,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ createdNotes: QuickNoteRecord[]; synapsePrompts: SynapsePromptItem[] }> {
    const idSet = new Set(ids.map((x) => x.trim()).filter(Boolean))
    const list = await this.listSynapsePrompts()
    const targets = list.filter((x) => idSet.has(x.id))
    const createdNotes: QuickNoteRecord[] = []

    for (const item of targets) {
      const upserted = await this.upsertQuickNote(
        {
          clientNoteId: `qn-from-syn-${randomUUID().slice(0, 8)}`,
          kind,
          completed: false,
          title:
            item.title ||
            item.content.slice(0, 28) ||
            translate(locale, kind === 'todo' ? 'host.vault.todoDefaultTitle' : 'host.vault.ideaDefaultTitle'),
          content: item.sourceTitle
            ? translate(locale, 'host.vault.synapseConvertSourceQuote', {
                content: item.content,
                sourceTitle: item.sourceTitle,
              })
            : item.content,
          tags: item.tags,
          ...(item.images && item.images.length > 0 ? { images: item.images } : {}),
          ...(item.sourceUrl || item.sourceTitle
            ? {
                sourceContext: {
                  title: item.sourceTitle || item.title || translate(locale, 'host.vault.synapseConvertDefaultSource'),
                  url: item.sourceUrl || '',
                },
              }
            : {}),
        },
        { locale },
      )
      const saved = await this.readQuickNote(upserted.clientNoteId)
      if (saved) createdNotes.push(saved)
    }

    let synapsePrompts = list
    if (removeSource && targets.length > 0) {
      synapsePrompts = await this.batchDeleteSynapsePrompts(targets.map((t) => t.id))
    }
    return { createdNotes, synapsePrompts }
  }

  /**
   * Send a QuickNote / Todo item into the Synapse staging board (#22).
   */
  async sendQuickNoteToSynapse(
    clientNoteId: string,
    removeQuickNote = false,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ item: SynapsePromptItem; synapsePrompts: SynapsePromptItem[]; quickNotes: QuickNoteRecord[] }> {
    const qn = await this.readQuickNote(clientNoteId)
    if (!qn) {
      throw new Error(translate(locale, 'host.vault.quickNoteNotFound'))
    }
    const item = await this.upsertSynapsePrompt(
      {
        title: qn.title,
        content: qn.content,
        tags: qn.tags,
        ...(qn.images && qn.images.length > 0 ? { images: qn.images } : {}),
        sourceTitle:
          qn.sourceContext?.title ||
          translate(locale, qn.kind === 'todo' ? 'host.vault.todoDefaultTitle' : 'host.vault.ideaDefaultTitle'),
        sourceUrl: qn.sourceContext?.url,
        selected: true,
      },
      locale,
    )
    if (removeQuickNote && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      await this.deleteQuickNote(clientNoteId, locale)
    }
    return {
      item,
      synapsePrompts: await this.listSynapsePrompts(),
      quickNotes: await this.listQuickNotes(),
    }
  }

  // ── 4. Mind Space & Visual Knowledge Graph (「图」) ──

  private normalizeMindMapNodeTree(raw: unknown, fallbackId = 'root', locale: LocaleId = 'zh-CN'): MindMapNode {
    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `${fallbackId}-${randomUUID().slice(0, 6)}`
    const text =
      typeof obj.text === 'string' && obj.text.trim()
        ? obj.text.trim()
        : typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim()
          : translate(locale, 'host.vault.untitledNode')
    const rawChildren = Array.isArray(obj.children) ? obj.children : []
    const children = rawChildren
      .filter((c) => c && typeof c === 'object')
      .map((c, idx) => this.normalizeMindMapNodeTree(c, `n-${idx}`, locale))

    return {
      ...(obj as Partial<MindMapNode>),
      id,
      text,
      children,
    }
  }

  async listMindMaps(locale: LocaleId = 'zh-CN'): Promise<MindMapDoc[]> {
    const dir = join(this.libraryRoot, MINDMAPS_SUBDIR)
    if (!existsSync(dir)) return []
    const files = await readdir(dir).catch(() => [] as string[])
    const docs: MindMapDoc[] = []
    for (const f of files) {
      if (!f.endsWith('.json')) continue
      try {
        const parsed = JSON.parse(await readFile(join(dir, f), 'utf8')) as MindMapDoc
        if (!parsed || typeof parsed !== 'object' || !parsed.id) continue
        docs.push({
          ...parsed,
          root: this.normalizeMindMapNodeTree(parsed.root, 'root', locale),
          floatingTopics: Array.isArray(parsed.floatingTopics)
            ? parsed.floatingTopics.map((ft, idx) => this.normalizeMindMapNodeTree(ft, `ft-${idx}`, locale))
            : [],
          groupFrames: Array.isArray(parsed.groupFrames) ? parsed.groupFrames : [],
          relationships: Array.isArray(parsed.relationships) ? parsed.relationships : [],
        })
      } catch {
        // Ignore broken mindmap json
      }
    }
    return docs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  }

  async saveMindMap(
    doc: Partial<MindMapDoc> & { title: string; root: MindMapNode },
    locale: LocaleId = 'zh-CN',
  ): Promise<MindMapDoc> {
    await this.initialize(locale)
    const now = Date.now()
    const id = doc.id?.trim() || `mind-${randomUUID().slice(0, 8)}`
    let prev: MindMapDoc | undefined
    const targetPath = join(this.libraryRoot, MINDMAPS_SUBDIR, `${id}.json`)
    if (existsSync(targetPath)) {
      try {
        prev = JSON.parse(await readFile(targetPath, 'utf8')) as MindMapDoc
      } catch {
        prev = undefined
      }
    }
    const normalizedRoot = this.normalizeMindMapNodeTree(doc.root, 'root', locale)
    const rawFloating = doc.floatingTopics ?? prev?.floatingTopics ?? []
    const normalizedFloating = Array.isArray(rawFloating)
      ? rawFloating.map((ft, idx) => this.normalizeMindMapNodeTree(ft, `ft-${idx}`, locale))
      : []

    const full: MindMapDoc = {
      id,
      title: doc.title.trim() || translate(locale, 'host.vault.untitledMindMap'),
      description: doc.description ?? prev?.description,
      linkedArchiveId: doc.linkedArchiveId ?? prev?.linkedArchiveId,
      connectorMode: doc.connectorMode ?? prev?.connectorMode ?? 'rounded',
      arrangeMode: doc.arrangeMode ?? prev?.arrangeMode ?? 'both',
      cardStyle: doc.cardStyle ?? prev?.cardStyle ?? 'classic',
      groupFrames: Array.isArray(doc.groupFrames)
        ? doc.groupFrames
        : Array.isArray(prev?.groupFrames)
          ? prev.groupFrames
          : [],
      floatingTopics: normalizedFloating,
      relationships: Array.isArray(doc.relationships)
        ? doc.relationships
        : Array.isArray(prev?.relationships)
          ? prev.relationships
          : [],
      root: normalizedRoot,
      createdAt: doc.createdAt ?? prev?.createdAt ?? now,
      updatedAt: now,
    }
    await atomicWriteUtf8(targetPath, JSON.stringify(full, null, 2))
    return full
  }

  private expandVisualWidgetTombstoneVariants(rawId: string): string[] {
    const clean = rawId.trim()
    const id = clean.startsWith('vchart-') ? clean.slice('vchart-'.length) : clean
    if (!/^[a-zA-Z0-9_-]{1,160}$/.test(id)) return []
    return [id, `vchart-${id}`]
  }

  private async withVisualChartWrite<T>(operation: () => Promise<T>, locale: LocaleId = 'zh-CN'): Promise<T> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianVisualChartForbidden'))
    }
    const root = this.libraryRoot
    const result = (visualChartWrites.get(root) ?? Promise.resolve()).then(operation)
    const settled = result.catch(() => {})
    visualChartWrites.set(root, settled)
    try {
      return await result
    } finally {
      if (visualChartWrites.get(root) === settled) visualChartWrites.delete(root)
    }
  }

  async getDismissedVisualWidgetIds(): Promise<string[]> {
    const legacyPath = join(this.libraryRoot, VISUAL_CHARTS_META_REL)
    const journal = join(this.libraryRoot, VISUAL_CHART_TOMBSTONES_REL)
    const dismissed = new Set<string>()
    if (existsSync(legacyPath)) {
      const legacy = JSON.parse(await readFile(legacyPath, 'utf8')) as { dismissedIds?: unknown }
      if (Array.isArray(legacy.dismissedIds)) {
        for (const id of legacy.dismissedIds) {
          if (typeof id !== 'string') continue
          for (const variant of this.expandVisualWidgetTombstoneVariants(id)) dismissed.add(variant)
        }
      }
    }
    if (existsSync(journal)) {
      for (const name of await readdir(journal)) {
        for (const variant of this.expandVisualWidgetTombstoneVariants(name)) dismissed.add(variant)
      }
    }
    return [...dismissed]
  }

  private async recordVisualChartDeletions(ids: readonly string[]): Promise<void> {
    if (!ids.length) return
    const journal = this.resolveSafe(VISUAL_CHART_TOMBSTONES_REL)
    await mkdir(journal, { recursive: true })
    for (const id of new Set(ids.map((value) => this.expandVisualWidgetTombstoneVariants(value)[0]).filter(Boolean))) {
      // A marker per ID is additive even when Desktop and Web share the library.
      await writeFile(join(journal, id), '', { flag: 'wx' }).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      })
    }
  }

  async listVisualCharts(): Promise<VisualChartDoc[]> {
    const dir = join(this.libraryRoot, VISUAL_CHARTS_SUBDIR)
    if (!existsSync(dir)) return []
    const files = await readdir(dir).catch(() => [] as string[])
    const docs: VisualChartDoc[] = []
    const dismissed = new Set(await this.getDismissedVisualWidgetIds())
    for (const f of files) {
      if (!f.endsWith('.json') || dismissed.has(f.slice(0, -5))) continue
      try {
        const parsed = JSON.parse(await readFile(join(dir, f), 'utf8')) as VisualChartDoc
        if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || !parsed.widgetCode) continue
        docs.push({
          ...parsed,
          kind: normalizeVisualChartKind(parsed.kind),
          tags: Array.isArray(parsed.tags) ? parsed.tags.map((t) => String(t).trim()).filter(Boolean) : [],
          // Legacy saved charts without `starred` field default to `true` so existing bookmarks stay in Saved Library
          starred: typeof parsed.starred === 'boolean' ? parsed.starred : true,
          sourceKind: parsed.sourceKind === 'manual_import' ? 'manual_import' : 'chat_reply',
        })
      } catch {
        // Ignore broken visual chart json
      }
    }
    return docs.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
  }

  async saveVisualChart(
    doc: Partial<VisualChartDoc> & { title: string; widgetCode: string },
    locale: LocaleId = 'zh-CN',
  ): Promise<VisualChartDoc> {
    return this.withVisualChartWrite(async () => {
      const id = doc.id?.trim() || `vchart-${randomUUID()}`
      if (await this.isVisualChartDismissed(id, locale)) throw new Error(translate(locale, 'host.vault.visualChartDeleted'))
      return this.writeVisualChart({ ...doc, id }, await this.readVisualChart(id), locale)
    }, locale)
  }

  async archiveVisualChart(
    doc: Partial<VisualChartDoc> & { id: string; title: string; widgetCode: string },
    locale: LocaleId = 'zh-CN',
  ): Promise<boolean> {
    return this.withVisualChartWrite(async () => {
      if (await this.isVisualChartDismissed(doc.id, locale)) return false
      const previous = await this.readVisualChart(doc.id)
      if (previous) {
        const sessionId = previous.sessionId ?? doc.sessionId
        const turn = previous.turn ?? doc.turn
        if (sessionId === previous.sessionId && turn === previous.turn) return false
        await this.writeVisualChart({ ...previous, sessionId, turn }, previous, locale)
      } else {
        await this.writeVisualChart({ ...doc, starred: false, sourceKind: 'chat_reply' }, undefined, locale)
      }
      return true
    }, locale)
  }

  private async isVisualChartDismissed(id: string, locale: LocaleId = 'zh-CN'): Promise<boolean> {
    const variants = this.expandVisualWidgetTombstoneVariants(id)
    if (!variants.length) throw new Error(translate(locale, 'host.vault.visualChartInvalidId'))
    return (await this.getDismissedVisualWidgetIds()).some((id) => variants.includes(id))
  }

  private async readVisualChart(id: string): Promise<VisualChartDoc | undefined> {
    const ids = this.expandVisualWidgetTombstoneVariants(id)
    for (const candidate of new Set([id, ...ids])) {
      const path = this.resolveSafe(`${VISUAL_CHARTS_SUBDIR}/${candidate}.json`)
      try {
        return JSON.parse(await readFile(path, 'utf8')) as VisualChartDoc
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
  }

  private async writeVisualChart(
    doc: Partial<VisualChartDoc> & { id: string; title: string; widgetCode: string },
    prev?: VisualChartDoc,
    locale: LocaleId = 'zh-CN',
  ): Promise<VisualChartDoc> {
    const now = Date.now()
    const cleanId = prev?.id ?? doc.id
    if (!this.expandVisualWidgetTombstoneVariants(cleanId).length) {
      throw new Error(translate(locale, 'host.vault.visualChartInvalidId'))
    }
    const targetPath = this.resolveSafe(`${VISUAL_CHARTS_SUBDIR}/${cleanId}.json`)
    const cleanWidgetCode = sanitizeVisualWidgetHtml(doc.widgetCode)
    if (!cleanWidgetCode) {
      throw new Error(translate(locale, 'host.vault.visualChartInvalidContent'))
    }
    const untitledChart = translate(locale, 'host.vault.untitledVisualChart')
    const cleanTitle = (doc.title || prev?.title || untitledChart).trim().slice(0, MAX_VISUAL_WIDGET_TITLE)
    const rawSummary = doc.summary ?? prev?.summary
    const cleanSummary = typeof rawSummary === 'string' && rawSummary.trim()
      ? rawSummary.trim().slice(0, MAX_VISUAL_WIDGET_SUMMARY)
      : undefined
    const rawTags = Array.isArray(doc.tags) ? doc.tags : prev?.tags ?? []
    const cleanTags = Array.from(
      new Set(rawTags.map((t) => String(t ?? '').replace(/^#+/, '').trim()).filter(Boolean)),
    ).slice(0, 16)
    const prevStarred = prev ? (typeof prev.starred === 'boolean' ? prev.starred : true) : undefined
    const resolvedStarred = typeof doc.starred === 'boolean' ? doc.starred : (prevStarred ?? true)
    const resolvedSourceKind =
      doc.sourceKind === 'manual_import' || prev?.sourceKind === 'manual_import'
        ? 'manual_import'
        : 'chat_reply'

    const full: VisualChartDoc = {
      id: cleanId,
      title: cleanTitle || untitledChart,
      ...(cleanSummary ? { summary: cleanSummary } : {}),
      kind: normalizeVisualChartKind(doc.kind ?? prev?.kind),
      widgetCode: cleanWidgetCode,
      tags: cleanTags,
      starred: resolvedStarred,
      sourceKind: resolvedSourceKind,
      ...(doc.sessionId ?? prev?.sessionId ? { sessionId: doc.sessionId ?? prev?.sessionId } : {}),
      ...(typeof (doc.turn ?? prev?.turn) === 'number' ? { turn: doc.turn ?? prev?.turn } : {}),
      ...(doc.linkedArchiveId ?? prev?.linkedArchiveId
        ? { linkedArchiveId: doc.linkedArchiveId ?? prev?.linkedArchiveId }
        : {}),
      createdAt: doc.createdAt ?? prev?.createdAt ?? now,
      updatedAt: prev && doc.starred === undefined && doc.tags === undefined && doc.title === prev.title ? prev.updatedAt : now,
    }
    await atomicWriteUtf8(targetPath, JSON.stringify(full, null, 2))
    return full
  }

  async setVisualChartStarred(
    chartId: string,
    starred: boolean,
    fallbackDoc?: Partial<VisualChartDoc> & { title: string; widgetCode: string },
    locale: LocaleId = 'zh-CN',
  ): Promise<VisualChartDoc | null> {
    return this.withVisualChartWrite(async () => {
      if (await this.isVisualChartDismissed(chartId, locale)) {
        throw new Error(translate(locale, 'host.vault.visualChartDeleted'))
      }
      const existing = await this.readVisualChart(chartId)
      if (existing) return this.writeVisualChart({ ...existing, starred }, existing, locale)
      if (!starred || !fallbackDoc) return null
      const [, id] = this.expandVisualWidgetTombstoneVariants(chartId)
      return this.writeVisualChart({ ...fallbackDoc, id, starred }, undefined, locale)
    }, locale)
  }

  private async removeDismissedChartFiles(ids: readonly string[]): Promise<number> {
    let removedCount = 0
    for (const id of ids) {
      let removed = false
      for (const variant of this.expandVisualWidgetTombstoneVariants(id)) {
        try {
          await rm(this.resolveSafe(`${VISUAL_CHARTS_SUBDIR}/${variant}.json`))
          removed = true
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      }
      if (removed) removedCount++
    }
    return removedCount
  }

  async deleteVisualChart(
    chartId: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ deleted: boolean; removedId: string; dismissedIds: string[] }> {
    return this.withVisualChartWrite(async () => {
      const removedId = chartId.trim()
      if (!this.expandVisualWidgetTombstoneVariants(removedId).length) {
        throw new Error(translate(locale, 'host.vault.visualChartInvalidId'))
      }
      await this.recordVisualChartDeletions([removedId])
      const deleted = (await this.removeDismissedChartFiles([removedId])) > 0
      return { deleted, removedId, dismissedIds: await this.getDismissedVisualWidgetIds() }
    }, locale)
  }

  async clearUnstarredVisualCharts(locale: LocaleId = 'zh-CN'): Promise<{
    removedCount: number
    visualCharts: VisualChartDoc[]
    dismissedIds: string[]
  }> {
    return this.withVisualChartWrite(async () => {
      const ids = (await this.listVisualCharts()).filter((chart) => chart.starred === false).map((chart) => chart.id)
      await this.recordVisualChartDeletions(ids)
      return {
        removedCount: await this.removeDismissedChartFiles(ids),
        visualCharts: await this.listVisualCharts(),
        dismissedIds: await this.getDismissedVisualWidgetIds(),
      }
    }, locale)
  }

  async deleteMindMap(
    mindMapId: string,
    options?: { forbidExternalObsidianVault?: boolean; locale?: LocaleId },
  ): Promise<{ deleted: boolean; removedId: string }> {
    const locale = options?.locale ?? 'zh-CN'
    const cleanId = mindMapId.trim()
    if (!cleanId) return { deleted: false, removedId: cleanId }
    if (options?.forbidExternalObsidianVault !== false && existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeleteMindMapForbidden'))
    }
    const safeFile = `${cleanId.replace(/[^a-zA-Z0-9_-]/g, '')}.json`
    const targetPath = join(this.libraryRoot, MINDMAPS_SUBDIR, safeFile)
    if (!existsSync(targetPath)) {
      return { deleted: false, removedId: cleanId }
    }
    await rm(targetPath, { force: true })

    // Scrub `linkedMindMapIds` references on highlight shards so no dangling link remains
    const hlDir = join(this.libraryRoot, HIGHLIGHTS_SUBDIR)
    if (existsSync(hlDir)) {
      const files = await readdir(hlDir).catch(() => [] as string[])
      for (const file of files) {
        if (!file.endsWith('.json')) continue
        const absShard = join(hlDir, file)
        try {
          const shard = JSON.parse(await readFile(absShard, 'utf8')) as HighlightSpaceData
          let mutated = false
          for (const hl of Object.values(shard.highlights ?? {})) {
            if (Array.isArray(hl?.linkedMindMapIds) && hl.linkedMindMapIds.includes(cleanId)) {
              hl.linkedMindMapIds = hl.linkedMindMapIds.filter((id) => id !== cleanId)
              mutated = true
            }
          }
          if (mutated) {
            shard.lastModified = Date.now()
            await atomicWriteUtf8(absShard, JSON.stringify(shard, null, 2))
          }
        } catch {
          // Ignore unreadable shard
        }
      }
    }
    return { deleted: true, removedId: cleanId }
  }

  async attachHighlightToMindMap(
    highlightId: string,
    mindMapId?: string,
    parentNodeId?: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ mindMap: MindMapDoc; highlight: OptimizedHighlight; alreadyAttached?: boolean; nodeId: string }> {
    const highlights = await this.getAllHighlights()
    const hl = highlights.find((h) => h.id === highlightId)
    if (!hl) throw new Error(translate(locale, 'host.vault.highlightNotFound', { id: highlightId }))

    const cleanInlineText = (raw: string): string =>
      raw
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^[#>*\-\s]+/, '')
        .replace(/\*\*/g, '')
        .replace(/\s+/g, ' ')
        .trim()

    const maps = await this.listMindMaps(locale)
    let targetMap = mindMapId
      ? maps.find((m) => m.id === mindMapId)
      : (hl.archiveId ? maps.find((m) => m.linkedArchiveId === hl.archiveId) : undefined) ?? maps[0]

    if (!targetMap) {
      targetMap = await this.saveMindMap(
        {
          title: translate(locale, 'host.vault.mindMapTitleSuffix', {
            source: hl.sourceTitle || translate(locale, 'host.vault.defaultExcerptSource'),
          }),
          linkedArchiveId: hl.archiveId,
          connectorMode: 'rounded',
          arrangeMode: 'both',
          root: { id: 'root', text: hl.sourceTitle || translate(locale, 'host.vault.defaultRootTopic'), children: [] },
        },
        locale,
      )
    }

    // Idempotent deduplication: check both main root tree and floatingTopics!
    let existingNodeId: string | null = null
    const findExisting = (node: MindMapNode): boolean => {
      if (node.linkedHighlightId === hl.id) {
        existingNodeId = node.id
        return true
      }
      return node.children.some(findExisting)
    }
    if (
      (findExisting(targetMap.root) || (targetMap.floatingTopics ?? []).some(findExisting)) &&
      existingNodeId
    ) {
      return {
        mindMap: targetMap,
        highlight: hl,
        alreadyAttached: true,
        nodeId: existingNodeId,
      }
    }

    const cleanedQuote = cleanInlineText(hl.content)
    const cleanedTitle = cleanInlineText(hl.cardTitle || '')
    const finalNodeTitle =
      cleanedTitle ||
      (cleanedQuote.length > 36 ? `${cleanedQuote.slice(0, 36)}…` : cleanedQuote) ||
      translate(locale, 'host.vault.defaultExcerptNodeText')
    const firstComment = hl.comments?.[0]?.content?.trim()
    const firstImage =
      hl.images?.[0] ||
      hl.comments?.find((c) => (c.images?.length ?? 0) > 0)?.images?.[0] ||
      hl.meta?.imageAssetPath ||
      hl.meta?.cropImageDataUrl

    const newNodeId = `node-${randomUUID().slice(0, 6)}`
    const newNode: MindMapNode = {
      id: newNodeId,
      text: finalNodeTitle,
      // Do NOT duplicate the highlight title/quote into `note`! Only carry over user's comment if present.
      ...(firstComment ? { note: firstComment } : {}),
      ...(firstImage ? { imageUrl: firstImage } : {}),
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
    if (
      !insertInto(targetMap.root) &&
      !(targetMap.floatingTopics ?? []).some((ft) => insertInto(ft))
    ) {
      targetMap.root.children.push(newNode)
    }

    const savedMap = await this.saveMindMap(targetMap)
    const nextLinkedMapIds = Array.from(new Set([...(hl.linkedMindMapIds ?? []), savedMap.id]))
    const savedHl = await this.upsertHighlight({
      ...hl,
      linkedMindMapIds: nextLinkedMapIds,
    })
    return { mindMap: savedMap, highlight: savedHl, alreadyAttached: false, nodeId: newNodeId }
  }

  /**
   * MarginNote-style continuous excerpt -> MindMap auto-mounting:
   * - `selected-node`: mounts under (or merges into) the currently selected node in MindMap canvas/mini-window;
   * - `toc-chapter`: resolves or auto-creates nested TOC / heading nodes (`sectionPath`) under root;
   * - `root`: mounts directly under the MindMap root (or explicit `targetNodeId` if provided).
   */
  async autoAttachHighlightToMindMap(
    params: {
      highlightId: string
      mindMapId?: string
      newMindMapTitle?: string
      groupMode?: ExcerptAutoMindGroupMode
      writeAction?: ExcerptAutoMindWriteAction
      targetNodeId?: string
      sectionPath?: string[]
    },
    locale: LocaleId = 'zh-CN',
  ): Promise<{
    mindMap: MindMapDoc
    highlight: OptimizedHighlight
    alreadyAttached?: boolean
    merged?: boolean
    nodeId: string
  }> {
    const highlights = await this.getAllHighlights()
    const hl = highlights.find((h) => h.id === params.highlightId)
    if (!hl) throw new Error(translate(locale, 'host.vault.highlightNotFound', { id: params.highlightId }))

    const cleanInlineText = (raw: string): string =>
      raw
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^[#>*\-\s]+/, '')
        .replace(/\*\*/g, '')
        .replace(/\s+/g, ' ')
        .trim()

    const normalizeHeadingKey = (raw: string): string =>
      cleanInlineText(raw)
        .replace(/^[《「『【\s]+|[》」』】\s]+$/g, '')
        .toLowerCase()

    const groupMode: ExcerptAutoMindGroupMode =
      params.groupMode === 'toc-chapter' || params.groupMode === 'root' ? params.groupMode : 'selected-node'
    const writeAction: ExcerptAutoMindWriteAction = params.writeAction === 'merge' ? 'merge' : 'child'

    const maps = await this.listMindMaps(locale)
    let targetMap: MindMapDoc | undefined
    if (params.newMindMapTitle?.trim()) {
      const title = params.newMindMapTitle.trim()
      targetMap = await this.saveMindMap(
        {
          title,
          linkedArchiveId: hl.archiveId,
          connectorMode: 'rounded',
          arrangeMode: 'both',
          root: { id: 'root', text: title, children: [] },
        },
        locale,
      )
    } else if (params.mindMapId?.trim()) {
      targetMap = maps.find((m) => m.id === params.mindMapId!.trim())
    } else if (hl.archiveId) {
      targetMap = maps.find((m) => m.linkedArchiveId === hl.archiveId)
    } else {
      targetMap = maps[0]
    }

    if (!targetMap) {
      const autoTitle = translate(locale, 'host.vault.mindMapTitleSuffix', {
        source: hl.sourceTitle || translate(locale, 'host.vault.defaultExcerptSource'),
      })
      targetMap = await this.saveMindMap(
        {
          title: autoTitle,
          linkedArchiveId: hl.archiveId,
          connectorMode: 'rounded',
          arrangeMode: 'both',
          root: { id: 'root', text: hl.sourceTitle || translate(locale, 'host.vault.defaultRootTopic'), children: [] },
        },
        locale,
      )
    }

    const findNodeById = (node: MindMapNode, id: string): MindMapNode | null => {
      if (node.id === id) return node
      for (const child of node.children) {
        const hit = findNodeById(child, id)
        if (hit) return hit
      }
      return null
    }
    const locateTargetNode = (id?: string): MindMapNode | null => {
      if (!id || !targetMap) return null
      const inMain = findNodeById(targetMap.root, id)
      if (inMain) return inMain
      for (const ft of targetMap.floatingTopics ?? []) {
        const inFt = findNodeById(ft, id)
        if (inFt) return inFt
      }
      return null
    }

    let containerNode: MindMapNode = targetMap.root
    if (groupMode === 'toc-chapter') {
      const rootKey = normalizeHeadingKey(targetMap.root.text)
      const bookKey = normalizeHeadingKey(hl.sourceTitle || '')
      const cleanedTrail = (params.sectionPath ?? [])
        .map((s) => cleanInlineText(String(s || '')))
        .filter(Boolean)
        .filter((s, idx) => {
          if (idx !== 0) return true
          const k = normalizeHeadingKey(s)
          return k.length > 0 && k !== rootKey && k !== bookKey
        })
        .slice(0, 4)

      let cursor = targetMap.root
      cursor.collapsed = false
      for (const secTitle of cleanedTrail) {
        const secKey = normalizeHeadingKey(secTitle)
        let childHit = cursor.children.find((c) => normalizeHeadingKey(c.text) === secKey)
        if (!childHit) {
          childHit = {
            id: `sec-${randomUUID().slice(0, 6)}`,
            text: secTitle.length > 48 ? `${secTitle.slice(0, 48)}…` : secTitle,
            color: '#0ea5e9',
            collapsed: false,
            children: [],
          }
          cursor.children.push(childHit)
        } else {
          childHit.collapsed = false
        }
        cursor = childHit
      }
      containerNode = cursor
    } else if (groupMode === 'selected-node') {
      containerNode = locateTargetNode(params.targetNodeId) ?? targetMap.root
      containerNode.collapsed = false
    } else {
      containerNode = (params.targetNodeId ? locateTargetNode(params.targetNodeId) : null) ?? targetMap.root
      containerNode.collapsed = false
    }

    const cleanedQuote = cleanInlineText(hl.content)
    const cleanedTitle = cleanInlineText(hl.cardTitle || '')
    const finalNodeTitle =
      cleanedTitle ||
      (cleanedQuote.length > 36 ? `${cleanedQuote.slice(0, 36)}…` : cleanedQuote) ||
      translate(locale, 'host.vault.defaultExcerptNodeText')
    const firstComment = hl.comments?.[0]?.content?.trim()
    const firstImage =
      hl.images?.[0] ||
      hl.comments?.find((c) => (c.images?.length ?? 0) > 0)?.images?.[0] ||
      hl.meta?.imageAssetPath ||
      hl.meta?.cropImageDataUrl

    if (writeAction === 'merge') {
      const existingNote = (containerNode.note ?? '').trim()
      const alreadyMerged =
        containerNode.linkedHighlightId === hl.id ||
        (cleanedQuote.length > 0 &&
          (containerNode.text.trim() === cleanedQuote || existingNote.includes(cleanedQuote)))
      if (alreadyMerged) {
        return {
          mindMap: targetMap,
          highlight: hl,
          alreadyAttached: true,
          merged: true,
          nodeId: containerNode.id,
        }
      }
      const mergeSegment = firstComment
        ? translate(locale, 'host.vault.mergedNodeNoteWithComment', { quote: cleanedQuote, comment: firstComment })
        : cleanedQuote
      if (mergeSegment) {
        containerNode.note = existingNote ? `${existingNote}\n• ${mergeSegment}` : `• ${mergeSegment}`
      }
      if (!containerNode.linkedHighlightId) {
        containerNode.linkedHighlightId = hl.id
      }
      if (!containerNode.linkedArchiveId && hl.archiveId) {
        containerNode.linkedArchiveId = hl.archiveId
      }
      if (firstImage && !containerNode.imageUrl) {
        containerNode.imageUrl = firstImage
      }
      const savedMap = await this.saveMindMap(targetMap)
      const nextLinkedMapIds = Array.from(new Set([...(hl.linkedMindMapIds ?? []), savedMap.id]))
      const savedHl = await this.upsertHighlight({
        ...hl,
        linkedMindMapIds: nextLinkedMapIds,
      })
      return {
        mindMap: savedMap,
        highlight: savedHl,
        alreadyAttached: false,
        merged: true,
        nodeId: containerNode.id,
      }
    }

    // `writeAction === 'child'` — check idempotent deduplication across full MindMap first
    let existingNodeId: string | null = null
    const findExisting = (node: MindMapNode): boolean => {
      if (node.linkedHighlightId === hl.id) {
        existingNodeId = node.id
        return true
      }
      return node.children.some(findExisting)
    }
    if (
      (findExisting(targetMap.root) || (targetMap.floatingTopics ?? []).some(findExisting)) &&
      existingNodeId
    ) {
      return {
        mindMap: targetMap,
        highlight: hl,
        alreadyAttached: true,
        merged: false,
        nodeId: existingNodeId,
      }
    }

    const newNodeId = `node-${randomUUID().slice(0, 6)}`
    const newNode: MindMapNode = {
      id: newNodeId,
      text: finalNodeTitle,
      ...(firstComment ? { note: firstComment } : {}),
      ...(firstImage ? { imageUrl: firstImage } : {}),
      linkedHighlightId: hl.id,
      linkedArchiveId: hl.archiveId,
      color: '#6366f1',
      children: [],
    }
    containerNode.children.push(newNode)

    const savedMap = await this.saveMindMap(targetMap)
    const nextLinkedMapIds = Array.from(new Set([...(hl.linkedMindMapIds ?? []), savedMap.id]))
    const savedHl = await this.upsertHighlight({
      ...hl,
      linkedMindMapIds: nextLinkedMapIds,
    })
    return {
      mindMap: savedMap,
      highlight: savedHl,
      alreadyAttached: false,
      merged: false,
      nodeId: newNodeId,
    }
  }

  async attachItemToMindMapNode(
    params: {
      mindMapId?: string
      newMapTitle?: string
      targetNodeId?: string
      mountAs?: 'child' | 'note' | 'replace'
      text?: string
      note?: string
      imageUrl?: string
      linkedHighlightId?: string
      linkedArchiveId?: string
      branches?: MindMapNode[]
      replacementRoot?: MindMapNode
    },
    locale: LocaleId = 'zh-CN',
  ): Promise<{ mindMap: MindMapDoc; nodeId: string; previousDoc?: MindMapDoc }> {
    const maps = await this.listMindMaps(locale)
    let targetMap = params.mindMapId ? maps.find((m) => m.id === params.mindMapId) : maps[0]

    if (!targetMap || params.newMapTitle) {
      const cleanMapTitle = (
        params.newMapTitle ||
        params.text ||
        translate(locale, 'host.vault.newMindMapDefaultTitle')
      )
        .trim()
        .slice(0, 48)
      if (params.replacementRoot) {
        const created = await this.saveMindMap(
          {
            title: cleanMapTitle,
            linkedArchiveId: params.linkedArchiveId,
            root: this.normalizeMindMapNodeTree(params.replacementRoot, 'root', locale),
          },
          locale,
        )
        return { mindMap: created, nodeId: created.root.id }
      }
      targetMap = await this.saveMindMap(
        {
          title: cleanMapTitle,
          linkedArchiveId: params.linkedArchiveId,
          root: { id: 'root', text: cleanMapTitle, children: [] },
        },
        locale,
      )
    }

    const previousSnapshot = structuredClone(targetMap)
    const mountAs = params.mountAs ?? 'child'

    if (mountAs === 'replace' && params.replacementRoot) {
      const normRoot = this.normalizeMindMapNodeTree(params.replacementRoot, 'root', locale)
      const replaced = await this.saveMindMap(
        {
          ...targetMap,
          title: normRoot.text || targetMap.title,
          linkedArchiveId: params.linkedArchiveId ?? targetMap.linkedArchiveId,
          root: normRoot,
        },
        locale,
      )
      return { mindMap: replaced, nodeId: replaced.root.id, previousDoc: previousSnapshot }
    }

    const targetNodeId = params.targetNodeId?.trim() || targetMap.root.id
    let affectedNodeId = targetMap.root.id

    const findNode = (cur: MindMapNode): MindMapNode | null => {
      if (cur.id === targetNodeId) return cur
      for (const ch of cur.children) {
        const hit = findNode(ch)
        if (hit) return hit
      }
      return null
    }
    let destNode = findNode(targetMap.root)
    if (!destNode) {
      for (const ft of targetMap.floatingTopics ?? []) {
        const hit = findNode(ft)
        if (hit) {
          destNode = hit
          break
        }
      }
    }
    if (!destNode) destNode = targetMap.root

    if (mountAs === 'note') {
      const addNote = [params.text?.trim(), params.note?.trim()].filter(Boolean).join('\n')
      if (addNote) {
        destNode.note = destNode.note ? `${destNode.note}\n${addNote}` : addNote
      }
      if (params.imageUrl) destNode.imageUrl = params.imageUrl
      if (params.linkedHighlightId && !destNode.linkedHighlightId) {
        destNode.linkedHighlightId = params.linkedHighlightId
      }
      if (params.linkedArchiveId && !destNode.linkedArchiveId) {
        destNode.linkedArchiveId = params.linkedArchiveId
      }
      affectedNodeId = destNode.id
    } else if (Array.isArray(params.branches) && params.branches.length > 0) {
      const normalizedBranches = params.branches.map((b, idx) =>
        this.normalizeMindMapNodeTree(b, `br-${Date.now().toString(36)}-${idx}`, locale),
      )
      destNode.collapsed = false
      destNode.children.push(...normalizedBranches)
      affectedNodeId = normalizedBranches[0].id
    } else {
      const defaultNewNode = translate(locale, 'host.vault.newNodeDefaultText')
      const cleanTitle = (params.text || defaultNewNode)
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/^[#>*\-\s]+/, '')
        .replace(/\s+/g, ' ')
        .trim()
      const displayTitle = cleanTitle.length > 42 ? `${cleanTitle.slice(0, 42)}…` : cleanTitle
      const newNodeId = `node-${randomUUID().slice(0, 6)}`
      const extraNote =
        params.note?.trim() || (cleanTitle.length > 42 ? cleanTitle : undefined)
      const child: MindMapNode = {
        id: newNodeId,
        text: displayTitle || defaultNewNode,
        ...(extraNote && extraNote !== displayTitle ? { note: extraNote } : {}),
        ...(params.imageUrl ? { imageUrl: params.imageUrl } : {}),
        ...(params.linkedHighlightId ? { linkedHighlightId: params.linkedHighlightId } : {}),
        ...(params.linkedArchiveId ? { linkedArchiveId: params.linkedArchiveId } : {}),
        children: [],
      }
      destNode.collapsed = false
      destNode.children.push(child)
      affectedNodeId = newNodeId
    }

    const saved = await this.saveMindMap(targetMap, locale)
    if (params.linkedHighlightId) {
      const hls = await this.getAllHighlights({ id: params.linkedHighlightId })
      if (hls[0]) {
        await this.upsertHighlight({
          ...hls[0],
          linkedMindMapIds: Array.from(new Set([...(hls[0].linkedMindMapIds ?? []), saved.id])),
        })
      }
    }
    return { mindMap: saved, nodeId: affectedNodeId, previousDoc: previousSnapshot }
  }

  // ── Inline Lookup Marks Persistence (`.reading-space/metadata/lookup-marks.json`) ──

  async listLookupMarks(filePath?: string): Promise<LookupMarkRecord[]> {
    const p = join(this.libraryRoot, LOOKUP_MARKS_REL)
    if (!existsSync(p)) return []
    try {
      const list = JSON.parse(await readFile(p, 'utf8')) as LookupMarkRecord[]
      if (!Array.isArray(list)) return []
      if (!filePath) return list
      return list.filter((m) => m.filePath === filePath)
    } catch {
      return []
    }
  }

  async upsertLookupMark(
    input: Partial<LookupMarkRecord> & { filePath: string; term: string; brief: string },
    options?: {
      attachFusionToHighlight?: boolean
      onAttached?: (receipt: { highlightId: string; commentId: string }) => void
    },
  ): Promise<LookupMarkRecord> {
    await this.initialize()
    const list = await this.listLookupMarks()
    const now = Date.now()
    const id = input.id?.trim() || `lm-${randomUUID().slice(0, 8)}`
    const normTerm = input.term.trim().replace(/\s+/g, ' ').toLowerCase()
    const idx = list.findIndex(
      (m) =>
        m.id === id ||
        (m.filePath === input.filePath && m.term.trim().replace(/\s+/g, ' ').toLowerCase() === normTerm),
    )
    const prev = idx >= 0 ? list[idx] : undefined
    const record: LookupMarkRecord = {
      id: prev ? prev.id : id,
      filePath: input.filePath,
      archiveId: input.archiveId ?? prev?.archiveId,
      sourceTitle: input.sourceTitle ?? prev?.sourceTitle,
      term: input.term.trim(),
      brief: input.brief.trim(),
      detailMd: input.detailMd ?? prev?.detailMd,
      templateId: input.templateId ?? prev?.templateId,
      sentence: input.sentence ?? prev?.sentence,
      chapterIndex: input.chapterIndex ?? prev?.chapterIndex,
      pageNumber: input.pageNumber ?? prev?.pageNumber,
      prefix: input.prefix ?? prev?.prefix,
      suffix: input.suffix ?? prev?.suffix,
      cardKind: input.cardKind ?? prev?.cardKind ?? 'vocab',
      linkedHighlightId: input.linkedHighlightId ?? prev?.linkedHighlightId,
      inVocabBook: typeof input.inVocabBook === 'boolean' ? input.inVocabBook : prev?.inVocabBook,
      mastery: input.mastery ?? prev?.mastery ?? 'learning',
      reviewCount: typeof input.reviewCount === 'number' ? input.reviewCount : (prev?.reviewCount ?? 0),
      lastReviewedAt: input.lastReviewedAt ?? prev?.lastReviewedAt,
      nextReviewAt: input.nextReviewAt ?? prev?.nextReviewAt ?? now,
      srsIntervalDays: input.srsIntervalDays ?? prev?.srsIntervalDays ?? 0,
      createdAt: prev ? prev.createdAt : now,
      updatedAt: now,
    }
    if (idx >= 0) list[idx] = record
    else list.unshift(record)
    await atomicWriteUtf8(join(this.libraryRoot, LOOKUP_MARKS_REL), JSON.stringify(list, null, 2))

    // Auto-sync lookup insight onto matching highlight card (same page/chapter first; full-book fallback only when unanchored)
    if (options?.attachFusionToHighlight && !existsSync(join(this.libraryRoot, '.obsidian'))) {
      const cleanTerm = record.term.trim()
      const fusionText = (record.detailMd || record.brief).trim().slice(0, 800)
      if (cleanTerm.length >= 2 && cleanTerm.length <= 120 && fusionText) {
        const docHighlights = await this.getAllHighlights({ filePath: record.filePath, limit: 200 })
        const hasLocation = record.pageNumber != null || record.chapterIndex != null
        let candidates = docHighlights
        if (hasLocation) {
          const located = docHighlights.filter((hl) => {
            const hlPageStart = hl.meta?.pageStart ?? hl.pageNumber
            const hlPageEnd = hl.meta?.pageEnd ?? hlPageStart
            if (record.pageNumber != null && hlPageStart != null) {
              return record.pageNumber >= hlPageStart && record.pageNumber <= (hlPageEnd ?? hlPageStart)
            }
            const hlCh = hl.meta?.chapterIndex ?? hl.meta?.chapterIdx
            if (record.chapterIndex != null && hlCh != null) {
              return record.chapterIndex === hlCh
            }
            return false
          })
          if (located.length > 0) {
            candidates = located
          } else {
            // Fall back only to highlights that themselves lack page/chapter anchors (e.g. legacy WeRead cards)
            candidates = docHighlights.filter(
              (hl) =>
                hl.pageNumber == null &&
                hl.meta?.pageStart == null &&
                hl.meta?.chapterIndex == null &&
                hl.meta?.chapterIdx == null,
            )
          }
        }

        const termLower = cleanTerm.toLowerCase()
        const prefixKey = termLower.slice(0, 12)
        for (const hl of candidates) {
          const hlText = hl.content.trim().toLowerCase()
          if (!hlText) continue
          const hit =
            hlText === termLower ||
            hlText.includes(termLower) ||
            (hlText.length >= 2 && termLower.includes(hlText))
          if (!hit) continue
          const alreadyHas = (hl.comments ?? []).some((c) => {
            if (c.type !== 'fusion') return false
            const body = c.content.trim().toLowerCase()
            return body.includes(`**[${termLower}]**`) || (prefixKey.length >= 2 && body.startsWith(`**[${prefixKey}`))
          })
          if (!alreadyHas) {
            const updated = await this.addHighlightComment(
              hl.id,
              `**[${cleanTerm}]** ${fusionText}`,
              'fusion',
            )
            const added = updated?.comments?.[updated.comments.length - 1]
            if (added) {
              options.onAttached?.({ highlightId: hl.id, commentId: added.id })
            }
          }
        }
      }
    }

    return record
  }

  async reviewLookupMark(
    id: string,
    mastery: VocabMasteryLevel,
    locale: LocaleId = 'zh-CN',
  ): Promise<LookupMarkRecord | null> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianModifyMarksForbidden'))
    }
    const list = await this.listLookupMarks()
    const idx = list.findIndex((m) => m.id === id)
    if (idx < 0) return null
    const now = Date.now()
    const prevDays = list[idx].srsIntervalDays ?? 0
    const nextIntervalDays =
      mastery === 'learning'
        ? 0
        : mastery === 'reviewing'
          ? Math.min(14, Math.max(1, prevDays > 0 ? prevDays * 2 : 2))
          : Math.min(60, Math.max(7, prevDays > 0 ? prevDays * 3 : 7))
    const nextReviewAt =
      mastery === 'learning'
        ? now + 10 * 60_000
        : now + nextIntervalDays * 86_400_000
    const updated: LookupMarkRecord = {
      ...list[idx],
      mastery,
      reviewCount: (list[idx].reviewCount ?? 0) + 1,
      lastReviewedAt: now,
      nextReviewAt,
      srsIntervalDays: nextIntervalDays,
      updatedAt: now,
    }
    list[idx] = updated
    await atomicWriteUtf8(join(this.libraryRoot, LOOKUP_MARKS_REL), JSON.stringify(list, null, 2))
    return updated
  }

  /**
   * Enroll a regular Highlight Card into the Flashcard Self-Test deck (#24) with idempotent deduplication.
   */
  async enrollHighlightAsFlashcard(
    highlightId: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ mark: LookupMarkRecord; alreadyExists: boolean; marks: LookupMarkRecord[] }> {
    const highlights = await this.getAllHighlights()
    const hl = highlights.find((h) => h.id === highlightId)
    if (!hl) throw new Error(translate(locale, 'host.vault.highlightCardNotFound'))

    const existingList = await this.listLookupMarks()
    const fcId = `fc-hl:${hl.id}`
    const hit = existingList.find((m) => m.id === fcId || m.linkedHighlightId === hl.id)
    if (hit) {
      if (hit.inVocabBook === false) {
        const promoted = await this.upsertLookupMark({
          ...hit,
          inVocabBook: true,
        })
        return { mark: promoted, alreadyExists: false, marks: await this.listLookupMarks() }
      }
      return { mark: hit, alreadyExists: true, marks: existingList }
    }

    const cleanQuote = hl.content.replace(/\s+/g, ' ').trim()
    const firstComment = hl.comments?.[0]?.content?.trim() || ''
    const promptTitle =
      hl.cardTitle?.trim() ||
      (cleanQuote.length <= 28 ? cleanQuote : `${cleanQuote.slice(0, 26)}…`)
    const brief = firstComment
      ? firstComment.slice(0, 140)
      : cleanQuote.slice(0, 140)
    const detailMd = [
      translate(locale, 'host.vault.flashcardQuoteHeading'),
      `> ${hl.content}`,
      ...(hl.comments && hl.comments.length > 0
        ? ['', translate(locale, 'host.vault.flashcardCommentsHeading'), ...hl.comments.map((c) => `- ${c.content}`)]
        : []),
    ].join('\n')

    const mark = await this.upsertLookupMark({
      id: fcId,
      filePath: hl.filePath,
      archiveId: hl.archiveId,
      sourceTitle: hl.sourceTitle,
      term: promptTitle,
      brief,
      detailMd,
      sentence: cleanQuote,
      pageNumber: hl.pageNumber,
      chapterIndex: hl.meta?.chapterIndex,
      cardKind: 'highlight',
      linkedHighlightId: hl.id,
      inVocabBook: true,
      mastery: 'learning',
    })
    return { mark, alreadyExists: false, marks: await this.listLookupMarks() }
  }

  async deleteLookupMark(id: string, locale: LocaleId = 'zh-CN'): Promise<boolean> {
    const removed = await this.deleteLookupMarks([id], locale)
    return removed.length > 0
  }

  async deleteLookupMarks(ids: string[], locale: LocaleId = 'zh-CN'): Promise<LookupMarkRecord[]> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeleteMarksForbidden'))
    }
    const idSet = new Set(ids.map((s) => s.trim()).filter(Boolean))
    if (idSet.size === 0) return []
    const list = await this.listLookupMarks()
    const removed: LookupMarkRecord[] = []
    const next: LookupMarkRecord[] = []
    for (const item of list) {
      if (idSet.has(item.id)) removed.push(item)
      else next.push(item)
    }
    if (removed.length === 0) return []
    await atomicWriteUtf8(join(this.libraryRoot, LOOKUP_MARKS_REL), JSON.stringify(next, null, 2))
    return removed
  }

  async restoreLookupMarks(records: LookupMarkRecord[], locale: LocaleId = 'zh-CN'): Promise<number> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianModifyMarksForbidden'))
    }
    if (!Array.isArray(records) || records.length === 0) return 0
    await this.initialize(locale)
    const list = await this.listLookupMarks()
    const byId = new Map(list.map((m) => [m.id, m]))
    let restored = 0
    for (const raw of records) {
      if (!raw || typeof raw.id !== 'string' || !raw.id.trim() || typeof raw.term !== 'string') continue
      if (!byId.has(raw.id)) {
        list.unshift({ ...raw, updatedAt: Date.now() })
        byId.set(raw.id, raw)
        restored++
      }
    }
    if (restored > 0) {
      await atomicWriteUtf8(join(this.libraryRoot, LOOKUP_MARKS_REL), JSON.stringify(list, null, 2))
    }
    return restored
  }

  exportMindMapAsMermaid(doc: MindMapDoc, locale: LocaleId = 'zh-CN'): string {
    const fallbackNode = translate(locale, 'host.vault.mermaidFallbackNode')
    const lines = ['mindmap']
    const walk = (node: MindMapNode, indent: number) => {
      const safe = node.text.replace(/[()[\]{}"`]/g, ' ').trim() || fallbackNode
      const pad = '  '.repeat(indent)
      lines.push(indent === 1 ? `${pad}root((${safe}))` : `${pad}${safe}`)
      for (const c of node.children) walk(c, indent + 1)
    }
    walk(doc.root, 1)
    return lines.join('\n')
  }

  // ── 5. Smart Lookup, Activity Stats & Global Cross-Space Search (「查 & 统」) ──

  async lookupTerm(rawTerm: string, locale: LocaleId = 'zh-CN'): Promise<LookupResult> {
    const term = rawTerm.trim()
    const key = term.toLowerCase()
    const entry = getBuiltinLexicon(locale)[key]
    const related = await this.getAllHighlights({ query: term, limit: 5 })
    return {
      term,
      phonetic: entry?.phonetic,
      definitions: entry?.defs ?? [
        translate(locale, 'host.vault.lookupRelatedSummary', { count: related.length, term }),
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
    checkedIn?: boolean
    pomodorosCompleted?: number
  }): Promise<ReadingActivityDay> {
    const today = activityDate(Date.now())
    const pending = this.readingActivityWrite.then(async () => {
      const days = await this.getActivityDays()
      const idx = days.findIndex((day) => day.date === today)
      const prev = days[idx]
      const created = delta.highlightsCreated ?? 0
      const record: ReadingActivityDay = {
        date: today,
        readingMinutes: (prev?.readingMinutes ?? 0) + (delta.readingMinutes ?? 0),
        highlightsCreated: (prev?.highlightsCreated ?? 0) + created,
        notesCreated: (prev?.notesCreated ?? 0) + (delta.notesCreated ?? 0),
        checkedIn: delta.checkedIn ?? prev?.checkedIn,
        pomodorosCompleted: (prev?.pomodorosCompleted ?? 0) + (delta.pomodorosCompleted ?? 0),
      }
      if (idx >= 0) days[idx] = record
      else days.push(record)
      await atomicWriteUtf8(join(this.libraryRoot, ACTIVITY_LOG_REL), JSON.stringify(days.slice(-120), null, 2))
      return record
    })
    this.readingActivityWrite = pending.then(() => undefined, () => undefined)
    return pending
  }

  async clearReadingActivity(options?: { includePomodoroHistory?: boolean; locale?: LocaleId }): Promise<void> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianClearActivityForbidden'))
    }
    const pending = this.readingActivityWrite.then(async () => {
      const p = join(this.libraryRoot, ACTIVITY_LOG_REL)
      if (existsSync(p)) {
        await atomicWriteUtf8(p, JSON.stringify([], null, 2))
      }
    })
    this.readingActivityWrite = pending.then(() => undefined, () => undefined)
    await pending
    if (options?.includePomodoroHistory) {
      await this.clearPomodoroHistory(locale)
    }
  }

  async getActivityDays(): Promise<ReadingActivityDay[]> {
    const p = join(this.libraryRoot, ACTIVITY_LOG_REL)
    if (!existsSync(p)) return []
    try {
      const days = JSON.parse(await readFile(p, 'utf8')) as unknown
      return Array.isArray(days) ? days.filter((day): day is ReadingActivityDay => typeof day?.date === 'string') : []
    } catch {
      return []
    }
  }

  // ── Pomodoro Focus Session History (`.reading-space/pomodoro/history.json`, Obsidian-compatible) ──

  async listPomodoroHistory(): Promise<PomodoroHistoryEntry[]> {
    const p = join(this.libraryRoot, POMODORO_HISTORY_REL)
    if (!existsSync(p)) return []
    try {
      const raw = JSON.parse(await readFile(p, 'utf8')) as unknown
      const arr = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { entries?: unknown[] }).entries)
          ? (raw as { entries: unknown[] }).entries
          : []
      const out: PomodoroHistoryEntry[] = []
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i]
        if (!it || typeof it !== 'object') continue
        const r = it as Record<string, unknown>
        const endedAt = Number(r.endedAt ?? 0)
        const focusSeconds = Number(r.focusSeconds ?? 0)
        if (!Number.isFinite(endedAt) || endedAt <= 0 || !Number.isFinite(focusSeconds) || focusSeconds <= 0) continue
        const id =
          typeof r.id === 'string' && r.id.trim()
            ? r.id.trim()
            : `pom-${endedAt}-${i}`
        out.push({
          id,
          endedAt,
          focusSeconds: Math.round(focusSeconds),
          archiveId: typeof r.archiveId === 'string' && r.archiveId ? r.archiveId : undefined,
          notePath: typeof r.notePath === 'string' && r.notePath ? r.notePath : undefined,
          noteName: typeof r.noteName === 'string' && r.noteName ? r.noteName : undefined,
          rotten: Boolean(r.rotten),
          phase:
            r.phase === 'shortBreak' || r.phase === 'longBreak' || r.phase === 'focus'
              ? r.phase
              : 'focus',
        })
      }
      out.sort((a, b) => b.endedAt - a.endedAt)
      return out
    } catch {
      return []
    }
  }

  async appendPomodoroHistory(
    input: Omit<PomodoroHistoryEntry, 'id' | 'endedAt'> & { id?: string; endedAt?: number },
  ): Promise<{ entry: PomodoroHistoryEntry; history: PomodoroHistoryEntry[] }> {
    await this.initialize()
    const list = await this.listPomodoroHistory()
    const endedAt = typeof input.endedAt === 'number' && input.endedAt > 0 ? input.endedAt : Date.now()
    const entry: PomodoroHistoryEntry = {
      id: input.id?.trim() || `pom-${endedAt}-${randomUUID().slice(0, 6)}`,
      endedAt,
      focusSeconds: Math.max(1, Math.round(input.focusSeconds)),
      archiveId: input.archiveId,
      notePath: input.notePath,
      noteName: input.noteName,
      rotten: Boolean(input.rotten),
      phase: input.phase ?? 'focus',
    }
    const next = [entry, ...list.filter((x) => x.id !== entry.id)].slice(0, 1000)
    await atomicWriteUtf8(join(this.libraryRoot, POMODORO_HISTORY_REL), JSON.stringify(next, null, 2))
    return { entry, history: next }
  }

  async deletePomodoroHistoryEntry(id: string, locale: LocaleId = 'zh-CN'): Promise<PomodoroHistoryEntry[]> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianDeletePomodoroForbidden'))
    }
    const list = await this.listPomodoroHistory()
    const next = list.filter((x) => x.id !== id)
    await atomicWriteUtf8(join(this.libraryRoot, POMODORO_HISTORY_REL), JSON.stringify(next, null, 2))
    return next
  }

  async clearPomodoroHistory(locale: LocaleId = 'zh-CN'): Promise<void> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new Error(translate(locale, 'host.vault.obsidianClearPomodoroForbidden'))
    }
    const p = join(this.libraryRoot, POMODORO_HISTORY_REL)
    if (existsSync(p)) {
      await atomicWriteUtf8(p, JSON.stringify([], null, 2))
    }
  }

  async globalSearch(rawQuery: string): Promise<GlobalSearchResult> {
    const query = rawQuery.trim()
    const [allArchives, highlights, quickNotes, mindMaps, visualCharts] = await Promise.all([
      this.listArchives(),
      this.getAllHighlights({ query, limit: 50 }),
      this.listQuickNotes(),
      this.listMindMaps(),
      this.listVisualCharts(),
    ])
    const qLower = query.toLowerCase()

    // Match archives by metadata first, then scan local readable full-text (Markdown/TXT/HTML & EPUB text)!
    const matchedArchives: ArchiveItem[] = []
    if (qLower === '') {
      matchedArchives.push(...allArchives.slice(0, 15))
    } else {
      const candidatesForBodyScan: ArchiveItem[] = []
      for (const item of allArchives) {
        const metaHay = `${item.title}\n${item.author ?? ''}\n${item.summary ?? ''}\n${item.tags.join(' ')}`.toLowerCase()
        if (metaHay.includes(qLower)) {
          matchedArchives.push(item)
        } else {
          candidatesForBodyScan.push(item)
        }
      }
      for (const item of candidatesForBodyScan) {
        if (matchedArchives.length >= 20) break
        try {
          const abs = this.resolveSafe(item.notePath)
          if (!existsSync(abs)) continue
          const ext = extname(item.notePath).toLowerCase()
          if (ext === '.md' || ext === '.markdown' || ext === '.txt' || ext === '.html') {
            const st = await stat(abs)
            if (st.size <= 5 * 1024 * 1024) {
              const body = await readFile(abs, 'utf8')
              if (body.toLowerCase().includes(qLower)) {
                matchedArchives.push(item)
              }
            }
          } else if (ext === '.epub' || item.itemType === 'epub') {
            const st = await stat(abs)
            if (st.size <= 30 * 1024 * 1024) {
              const extracted = await extractEpubPlainText(abs, undefined, 150_000)
              if (extracted.text.toLowerCase().includes(qLower)) {
                matchedArchives.push(item)
              }
            }
          } else if (ext === '.pdf' || item.itemType === 'pdf') {
            const st = await stat(abs)
            if (st.size <= 25 * 1024 * 1024) {
              const extracted = await this.extractNodePdfPlainText(abs, {
                pageStart: 1,
                pageEnd: 30,
                maxChars: 60_000,
              })
              if (extracted.text.toLowerCase().includes(qLower)) {
                matchedArchives.push(item)
              }
            }
          }
        } catch {
          // Ignore unreadable body file during search
        }
      }
    }

    const matchedQuick = quickNotes.filter(
      (n) => qLower === '' || `${n.title}\n${n.content}\n${n.tags.join(' ')}`.toLowerCase().includes(qLower),
    )

    const matchedNodes: GlobalSearchResult['mindMaps'] = []
    for (const doc of mindMaps) {
      const walk = (n: MindMapNode | undefined) => {
        if (!n) return
        if (qLower === '' || `${n.text}\n${n.note ?? ''}`.toLowerCase().includes(qLower)) {
          matchedNodes.push({ docId: doc.id, docTitle: doc.title, nodeId: n.id, nodeText: n.text })
        }
        for (const c of Array.isArray(n.children) ? n.children : []) walk(c)
      }
      walk(doc.root)
      for (const ft of doc.floatingTopics ?? []) walk(ft)
    }

    const matchedCharts = visualCharts.filter(
      (c) =>
        qLower === '' ||
        `${c.title}\n${c.summary ?? ''}\n${c.tags.join(' ')}`.toLowerCase().includes(qLower),
    )

    return {
      query,
      archives: matchedArchives.slice(0, 20),
      highlights,
      quickNotes: matchedQuick.slice(0, 20),
      mindMaps: matchedNodes.slice(0, 20),
      visualCharts: matchedCharts.slice(0, 20),
    }
  }

  async exportFullBackupBundle(): Promise<Record<string, unknown>> {
    const [
      archives,
      highlights,
      lookupMarks,
      quickNotes,
      synapse,
      mindMaps,
      visualCharts,
      dismissedVisualWidgetIds,
      activity,
      pomodoroHistory,
    ] = await Promise.all([
        this.listArchives(),
        this.getAllHighlights(),
        this.listLookupMarks(),
        this.listQuickNotes(),
        this.listSynapsePrompts(),
        this.listMindMaps(),
        this.listVisualCharts(),
        this.getDismissedVisualWidgetIds(),
        this.getActivityDays(),
        this.listPomodoroHistory(),
      ])
    return {
      schema: 'readingspace.dsh.backup.v2',
      includesOriginalFiles: false,
      exportedAt: new Date().toISOString(),
      libraryName: this.getLibraryName(),
      counts: {
        archives: archives.length,
        highlights: highlights.length,
        lookupMarks: lookupMarks.length,
        quickNotes: quickNotes.length,
        synapse: synapse.length,
        mindMaps: mindMaps.length,
        visualCharts: visualCharts.length,
        pomodoroHistory: pomodoroHistory.length,
      },
      archives,
      highlights,
      lookupMarks,
      quickNotes,
      synapse,
      mindMaps,
      visualCharts,
      dismissedVisualWidgetIds,
      activity,
      pomodoroHistory,
    }
  }

  /**
   * Export a complete self-contained `.zip` library archive including:
   * - `backup-bundle.json` (all metadata, unlimited highlights, lookup marks, quicknotes, synapse, mindmaps, activity)
   * - `files/<relPath>` (every imported PDF, EPUB, Markdown book/article, and extracted cover image)
   */
  async exportFullLibraryArchiveZip(): Promise<{
    zipBytes: Uint8Array
    fileCount: number
    bundle: Record<string, unknown>
  }> {
    const bundle = await this.exportFullBackupBundle()
    bundle.includesOriginalFiles = true
    const archives = (bundle.archives as ArchiveItem[]) ?? []

    const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 | 6 }]> = {}
    const addedRelPaths = new Set<string>()

    const tryIncludeRelPath = async (rawRel: string | undefined) => {
      if (!rawRel) return
      const cleanRel = normalizeRelPath(rawRel)
      if (!cleanRel || addedRelPaths.has(cleanRel) || cleanRel.toLowerCase().startsWith(`${METADATA_SUBDIR}/`)) return
      try {
        const abs = this.resolveSafe(cleanRel)
        if (!existsSync(abs)) return
        const st = await stat(abs)
        if (!st.isFile()) return
        const bytes = new Uint8Array(await readFile(abs))
        const ext = extname(cleanRel).toLowerCase()
        const alreadyCompressed =
          ext === '.pdf' || ext === '.epub' || ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp'
        entries[`files/${cleanRel}`] = [bytes, { level: alreadyCompressed ? 0 : 6 }]
        addedRelPaths.add(cleanRel)
      } catch {
        // Ignore missing/unreadable optional asset
      }
    }

    for (const arc of archives) {
      await tryIncludeRelPath(arc.notePath)
      if (arc.coverImage) {
        await tryIncludeRelPath(arc.coverImage)
      }
      if (arc.essenceDocPath) {
        await tryIncludeRelPath(arc.essenceDocPath)
      }
    }
    const allHighlights = (bundle.highlights as OptimizedHighlight[]) ?? []
    for (const hl of allHighlights) {
      if (hl.meta?.imageAssetPath) {
        await tryIncludeRelPath(hl.meta.imageAssetPath)
      }
      for (const img of hl.images ?? []) await tryIncludeRelPath(img)
      for (const cmt of hl.comments ?? []) {
        for (const img of cmt.images ?? []) await tryIncludeRelPath(img)
      }
    }
    const allQuickNotes = (bundle.quickNotes as QuickNoteRecord[]) ?? []
    for (const qn of allQuickNotes) {
      for (const img of qn.images ?? []) await tryIncludeRelPath(img)
    }
    const allSynapse = (bundle.synapse as SynapsePromptItem[]) ?? []
    for (const syn of allSynapse) {
      for (const img of syn.images ?? []) await tryIncludeRelPath(img)
    }
    const allMindMaps = (bundle.mindMaps as MindMapDoc[]) ?? []
    const collectMindImgs = async (node: MindMapNode | undefined) => {
      if (!node) return
      if (node.imageUrl && !node.imageUrl.startsWith('data:') && !/^https?:/i.test(node.imageUrl)) {
        await tryIncludeRelPath(node.imageUrl)
      }
      for (const c of node.children ?? []) await collectMindImgs(c)
    }
    for (const mm of allMindMaps) {
      await collectMindImgs(mm.root)
      for (const ft of mm.floatingTopics ?? []) await collectMindImgs(ft)
    }

    ;(bundle.counts as Record<string, number>).bundledFiles = addedRelPaths.size
    entries['backup-bundle.json'] = [strToU8(JSON.stringify(bundle, null, 2)), { level: 6 }]

    const zipBytes = zipSync(entries)
    return { zipBytes, fileCount: addedRelPaths.size, bundle }
  }

  /**
   * Restore a JSON snapshot bundle (`merge` or `replace`) strictly inside DSH standalone library.
   * Refuses to overwrite or mutate a real external `.obsidian` Vault.
   */
  async importBackupBundle(
    rawBundle: Record<string, unknown>,
    options?: {
      mode?: BackupRestoreMode
      extractedFiles?: Map<string, Uint8Array>
      locale?: LocaleId
    },
  ): Promise<BackupImportResult> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('backup_restore_failed', translate(locale, 'host.vault.obsidianBackupImportForbidden'))
    }
    const schema = String(rawBundle?.schema || '')
    if (!schema.startsWith('readingspace.dsh.backup.')) {
      throw new RsApiError('backup_restore_failed', translate(locale, 'host.vault.invalidBackupBundleFormat'))
    }

    const mode: BackupRestoreMode = options?.mode === 'replace' ? 'replace' : 'merge'
    const extractedFiles = options?.extractedFiles

    if (mode === 'replace') {
      // Credentials, request cooldown and active host locks belong to this installation.
      const metadata = this.resolveSafe(METADATA_SUBDIR)
      if (existsSync(metadata)) {
        for (const name of await readdir(metadata)) {
          if (!name.toLowerCase().startsWith('weread-') &&
            name !== basename(VISUAL_CHARTS_META_REL) && name !== basename(VISUAL_CHART_TOMBSTONES_REL) &&
            name !== basename(NOTICE_RECEIPTS_REL)) {
            await rm(join(metadata, name), { recursive: true, force: true })
          }
        }
      }

      // Strictly clean only DSH standalone data subdirs (`Library` + `.reading-space` content, keeping config-v2.json untouched)
      for (const relTarget of [
        HIGHLIGHTS_SUBDIR,
        MINDMAPS_SUBDIR,
        VISUAL_CHARTS_SUBDIR,
        ESSENCE_NOTES_SUBDIR,
        COVERS_SUBDIR,
        WEREAD_ASSETS_SUBDIR,
        MEDIA_ASSETS_SUBDIR,
        SYNAPSE_BUFFER_REL,
        'Library',
      ]) {
        const absTarget = this.resolveSafe(relTarget)
        if (existsSync(absTarget)) {
          await rm(absTarget, { recursive: true, force: true })
        }
      }
    }

    // Re-create base folder structure without seeding showcase data
    await mkdir(join(this.libraryRoot, HIGHLIGHTS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, METADATA_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, MINDMAPS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, VISUAL_CHARTS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, ESSENCE_NOTES_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, COVERS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, WEREAD_ASSETS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, MEDIA_ASSETS_SUBDIR), { recursive: true })
    await mkdir(join(this.libraryRoot, 'Library/Books'), { recursive: true })
    await mkdir(join(this.libraryRoot, 'Library/Articles'), { recursive: true })
    await mkdir(join(this.libraryRoot, 'Library/Inbox'), { recursive: true })

    // 1. Restore bundled original files (`PDF`, `EPUB`, `Markdown`, covers) if present
    let restoredFiles = 0
    if (extractedFiles && extractedFiles.size > 0) {
      for (const [relPath, bytes] of extractedFiles.entries()) {
        const cleanRel = normalizeRelPath(relPath)
        if (!cleanRel || cleanRel.toLowerCase() === 'config-v2.json' || cleanRel.toLowerCase().startsWith(`${METADATA_SUBDIR}/`)) continue
        const absDest = this.resolveSafe(cleanRel)
        await mkdir(dirname(absDest), { recursive: true })
        const tmp = `${absDest}.tmp.${process.pid}.${Date.now()}.${restoredFiles}`
        await writeFile(tmp, Buffer.from(bytes))
        await rename(tmp, absDest)
        restoredFiles++
      }
    }

    // 2. Restore Archives metadata (and create placeholder Markdown if JSON-only snapshot has no physical `.md` file yet)
    const incomingArchives = Array.isArray(rawBundle.archives) ? (rawBundle.archives as ArchiveItem[]) : []
    const existingIndex: Record<string, ArchiveItem> = mode === 'replace' ? {} : await this.readArchivesIndex()
    for (const arc of incomingArchives) {
      if (!arc || typeof arc.id !== 'string' || !arc.notePath) continue
      const cleanNotePath = normalizeRelPath(arc.notePath)
      if (cleanNotePath.toLowerCase().startsWith(`${METADATA_SUBDIR}/`)) continue
      const prev = existingIndex[arc.id]
      existingIndex[arc.id] = {
        ...(prev ?? {}),
        ...arc,
        notePath: cleanNotePath,
        tags: Array.isArray(arc.tags) ? arc.tags : prev?.tags ?? [],
      }
      const absNote = this.resolveSafe(cleanNotePath)
      if (!existsSync(absNote) && /\.md$/i.test(cleanNotePath)) {
        await atomicWriteUtf8(
          absNote,
          `# ${arc.title || translate(locale, 'host.vault.restoredArchiveTitle')}\n\n${arc.summary ? `> ${arc.summary}\n` : ''}`,
        )
      }
    }
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(existingIndex, null, 2))

    // 3. Restore Highlights (preserving IDs, comments, tags, anchors)
    const incomingHighlights = Array.isArray(rawBundle.highlights)
      ? (rawBundle.highlights as OptimizedHighlight[])
      : []
    for (const hl of incomingHighlights) {
      if (!hl || typeof hl.content !== 'string' || !hl.filePath) continue
      await this.upsertHighlight(hl, { preserveExistingComments: mode === 'merge', recordActivity: false })
    }

    // 4. Restore LookupMarks (vocabulary & terms)
    const incomingMarks = Array.isArray(rawBundle.lookupMarks) ? (rawBundle.lookupMarks as LookupMarkRecord[]) : []
    if (incomingMarks.length > 0) {
      const currentMarks = mode === 'replace' ? [] : await this.listLookupMarks()
      const byId = new Map<string, LookupMarkRecord>(currentMarks.map((m) => [m.id, m]))
      for (const m of incomingMarks) {
        if (!m || !m.id || !m.term) continue
        byId.set(m.id, m)
      }
      const mergedMarks = Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      await atomicWriteUtf8(join(this.libraryRoot, LOOKUP_MARKS_REL), JSON.stringify(mergedMarks, null, 2))
    }

    // 5. Restore QuickNotes & Todos
    const incomingQuickNotes = Array.isArray(rawBundle.quickNotes) ? (rawBundle.quickNotes as QuickNoteRecord[]) : []
    for (const qn of incomingQuickNotes) {
      if (!qn || !qn.clientNoteId) continue
      await this.upsertQuickNote(
        {
          ...qn,
          content: qn.content || qn.title || translate(locale, 'host.vault.restoredNoteFallback'),
        },
        { recordActivity: false, locale },
      )
    }

    // 6. Restore Synapse Prompt Staging Board
    const incomingSynapse = Array.isArray(rawBundle.synapse) ? (rawBundle.synapse as SynapsePromptItem[]) : []
    if (incomingSynapse.length > 0 || mode === 'replace') {
      const baseSynapse = mode === 'replace' ? [] : await this.listSynapsePrompts()
      const synMap = new Map<string, SynapsePromptItem>(baseSynapse.map((s) => [s.id, s]))
      for (const s of incomingSynapse) {
        if (!s || !s.id || typeof s.content !== 'string') continue
        synMap.set(s.id, s)
      }
      await atomicWriteUtf8(
        join(this.libraryRoot, SYNAPSE_BUFFER_REL),
        JSON.stringify(Array.from(synMap.values()), null, 2),
      )
    }

    // 7. Restore MindMaps & VisualCharts
    const incomingMindMaps = Array.isArray(rawBundle.mindMaps) ? (rawBundle.mindMaps as MindMapDoc[]) : []
    for (const mm of incomingMindMaps) {
      if (!mm || !mm.root) continue
      await this.saveMindMap(mm)
    }
    const incomingCharts = Array.isArray(rawBundle.visualCharts) ? (rawBundle.visualCharts as VisualChartDoc[]) : []
    const incomingDismissals = Array.isArray(rawBundle.dismissedVisualWidgetIds)
      ? rawBundle.dismissedVisualWidgetIds.filter((id): id is string => typeof id === 'string')
      : []
    await this.withVisualChartWrite(async () => {
      await this.recordVisualChartDeletions(incomingDismissals)
      await this.removeDismissedChartFiles(incomingDismissals)
      const dismissed = new Set(await this.getDismissedVisualWidgetIds())
      for (const chart of incomingCharts) {
        if (!chart || typeof chart.widgetCode !== 'string' || !chart.widgetCode.trim()) continue
        if (typeof chart.id !== 'string') continue
        const variants = this.expandVisualWidgetTombstoneVariants(chart.id)
        if (!variants.length || variants.some((id) => dismissed.has(id))) continue
        await this.writeVisualChart(chart, await this.readVisualChart(chart.id))
      }
    })

    // 8. Restore Reading Activity Days
    const incomingActivity = Array.isArray(rawBundle.activity) ? (rawBundle.activity as ReadingActivityDay[]) : []
    const baseActivity = mode === 'replace' ? [] : await this.getActivityDays()
    const actMap = new Map<string, ReadingActivityDay>(baseActivity.map((d) => [d.date, d]))
    for (const d of incomingActivity) {
      if (!d || typeof d.date !== 'string') continue
      const prev = actMap.get(d.date)
      if (!prev || mode === 'replace') {
        actMap.set(d.date, d)
      } else {
        actMap.set(d.date, {
          date: d.date,
          readingMinutes: Math.max(prev.readingMinutes || 0, d.readingMinutes || 0),
          highlightsCreated: Math.max(prev.highlightsCreated || 0, d.highlightsCreated || 0),
          notesCreated: Math.max(prev.notesCreated || 0, d.notesCreated || 0),
          checkedIn: Boolean(prev.checkedIn || d.checkedIn),
          pomodorosCompleted: Math.max(prev.pomodorosCompleted || 0, d.pomodorosCompleted || 0),
        })
      }
    }
    const sortedAct = Array.from(actMap.values()).sort((a, b) => a.date.localeCompare(b.date))
    await atomicWriteUtf8(join(this.libraryRoot, ACTIVITY_LOG_REL), JSON.stringify(sortedAct, null, 2))

    // 8. Restore Pomodoro History if present
    const incomingPomodoro = Array.isArray(rawBundle.pomodoroHistory)
      ? (rawBundle.pomodoroHistory as PomodoroHistoryEntry[])
      : []
    if (incomingPomodoro.length > 0) {
      const existingPom = mode === 'replace' ? [] : await this.listPomodoroHistory()
      const pomMap = new Map<string, PomodoroHistoryEntry>()
      for (const p of existingPom) pomMap.set(p.id, p)
      for (const p of incomingPomodoro) {
        if (!p || typeof p.endedAt !== 'number' || typeof p.focusSeconds !== 'number') continue
        const pid = p.id || `pom-${p.endedAt}`
        pomMap.set(pid, { ...p, id: pid })
      }
      const mergedPom = Array.from(pomMap.values()).sort((a, b) => b.endedAt - a.endedAt)
      await atomicWriteUtf8(join(this.libraryRoot, POMODORO_HISTORY_REL), JSON.stringify(mergedPom, null, 2))
    }

    const result: BackupImportResult = {
      mode,
      includedFiles: Boolean(extractedFiles && extractedFiles.size > 0),
      restoredFiles,
      counts: {
        archives: incomingArchives.length,
        highlights: incomingHighlights.length,
        lookupMarks: incomingMarks.length,
        quickNotes: incomingQuickNotes.length,
        synapse: incomingSynapse.length,
        mindMaps: incomingMindMaps.length,
        activityDays: incomingActivity.length,
      },
    }
    await atomicWriteUtf8(this.resolveSafe(BACKUP_RESTORE_RESULT_REL), JSON.stringify({ id: randomUUID(), result })).catch(() => {})
    return result
  }

  /**
   * Unpack and restore a complete `.zip` library backup archive (`backup-bundle.json` + `files/**`).
   */
  async importFullLibraryArchiveZip(
    zipBytes: Uint8Array,
    options?: { mode?: BackupRestoreMode; locale?: LocaleId },
  ): Promise<BackupImportResult> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('backup_restore_failed', translate(locale, 'host.vault.obsidianBackupZipImportForbidden'))
    }
    let unzipped: Record<string, Uint8Array>
    try {
      unzipped = unzipSync(zipBytes)
    } catch (err) {
      throw new RsApiError(
        'backup_restore_failed',
        translate(locale, 'host.vault.unzipBackupFailed', { detail: err instanceof Error ? err.message : String(err) }),
      )
    }
    const bundleBytes = unzipped['backup-bundle.json']
    if (!bundleBytes) {
      throw new RsApiError('backup_restore_failed', translate(locale, 'host.vault.invalidBackupZipNoManifest'))
    }
    let bundle: Record<string, unknown>
    try {
      bundle = JSON.parse(strFromU8(bundleBytes)) as Record<string, unknown>
    } catch {
      throw new RsApiError('backup_restore_failed', translate(locale, 'host.vault.invalidBackupZipParseFailed'))
    }

    const extractedFiles = new Map<string, Uint8Array>()
    for (const [entryName, bytes] of Object.entries(unzipped)) {
      if (!entryName.startsWith('files/') || entryName.endsWith('/')) continue
      const rel = entryName.slice('files/'.length)
      if (!rel || rel.includes('..')) continue
      extractedFiles.set(rel, bytes)
    }

    return this.importBackupBundle(bundle, {
      mode: options?.mode,
      extractedFiles,
      locale,
    })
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
          { preserveExistingComments: true, recordActivity: false },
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

  async upsertWebPage(
    payload: WebPageUpsertPayload,
    locale: LocaleId = 'zh-CN',
  ): Promise<{
    pageId: string
    notePath: string
    annotationCount: number
    syncedAt: string
  }> {
    const page = payload.page
    const syncedAt = new Date().toISOString()
    const activeAnns = (payload.annotations ?? []).filter((a) => a.status === 'active')
    const defaultClipTitle = translate(locale, 'host.vault.webClipDefaultTitle')
    const bodyLines = [
      `# ${page.title || defaultClipTitle}`,
      '',
      translate(locale, 'host.vault.webClipSourceLine', { url: page.canonicalUrl || page.url }),
      '',
      ...(page.pageNote ? [page.pageNote, ''] : []),
      ...activeAnns.map(
        (a) =>
          `> ${a.quote}${a.comment ? translate(locale, 'host.vault.webClipCommentLine', { comment: a.comment }) : ''}\n`,
      ),
      ...(payload.pageSnapshot?.textContent
        ? [translate(locale, 'host.vault.webClipSnapshotHeading'), '', payload.pageSnapshot.textContent]
        : []),
    ]

    const arc = await this.createOrUpdateArchiveDocument({
      id: `arc-web-${hashFilePath(page.pageId || page.url)}`,
      title: page.title || defaultClipTitle,
      author: page.author,
      itemType: 'article',
      sourceUrl: page.canonicalUrl || page.url,
      content: bodyLines.join('\n'),
      tags: page.tags ?? [defaultClipTitle],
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

  async importMarginNotePackage(
    pkg: MarginNoteExportPackage,
    locale: LocaleId = 'zh-CN',
  ): Promise<{
    ok: true
    markdownPath: string
    importedHighlights: number
    updatedAt: number
    warnings: string[]
  }> {
    if (pkg?.schema !== MARGINNOTE_EXPORT_SCHEMA) {
      throw new Error(`Unsupported MarginNote schema: "${String(pkg?.schema)}"`)
    }
    await this.initialize(locale)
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
    const mnExcerptFallback = translate(locale, 'host.vault.mnExcerptFallback')

    for (const ex of excerpts) {
      const noteId = ex.mnNoteId || sha256Hex(`${mnDocMd5}:${ex.text}`).slice(0, 12)
      const card = cardsById.get(noteId)
      managedLines.push(`### ${card?.title || (ex.range?.startPage ? `P.${ex.range.startPage}` : mnExcerptFallback)}`)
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

  /**
   * Import WeChat Reading (微信读书 WeRead) highlights & personal thoughts into DSH standalone space
   * with idempotent deduplication (`wr:<hash>`).
   */
  async importWeReadNotes(
    rawText: string,
    options?: { overrideTitle?: string; overrideAuthor?: string; tags?: string[]; locale?: LocaleId },
  ): Promise<WeReadImportResult> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('import_failed', translate(locale, 'host.vault.obsidianWeReadImportForbidden'))
    }
    const preview = parseWeReadExportText(rawText, options?.overrideTitle, options?.overrideAuthor, locale)
    if (preview.entries.length === 0) {
      throw new RsApiError('import_failed', translate(locale, 'host.vault.wereadParseEmpty'))
    }

    await this.initialize(locale)
    const bookTitle = preview.bookTitle || translate(locale, 'host.vault.wereadNotesDefaultTitle')
    const author = preview.author
    const arcId = `arc-weread-${hashFilePath(bookTitle)}`

    const chapterGroups = new Map<string, WeReadParsedEntry[]>()
    const defaultChapter = translate(locale, 'host.vault.wereadDefaultChapter')
    for (const entry of preview.entries) {
      const ch = entry.chapter || defaultChapter
      const arr = chapterGroups.get(ch) ?? []
      arr.push(entry)
      chapterGroups.set(ch, arr)
    }

    const authorPart = author ? translate(locale, 'host.vault.wereadAuthorPart', { author }) : ''
    const thoughtsPart =
      preview.thoughtCount > 0 ? translate(locale, 'host.vault.wereadImportThoughtsPart', { count: preview.thoughtCount }) : ''
    const mdLines: string[] = [
      `# ${bookTitle}`,
      '',
      translate(locale, 'host.vault.wereadImportHeader', {
        authorPart,
        highlights: preview.highlightCount,
        thoughtsPart,
      }),
      '',
    ]

    for (const [chTitle, items] of chapterGroups.entries()) {
      mdLines.push(`## ${chTitle}`, '')
      for (const it of items) {
        mdLines.push(`> ${it.quote.replace(/\n/g, '\n> ')}`, '')
        if (it.thought) {
          const datePart = it.timestamp ? ` (${it.timestamp})` : ''
          mdLines.push(translate(locale, 'host.vault.wereadThoughtLine', { datePart, content: it.thought }), '')
        }
      }
    }

    const existing = (await this.readArchivesIndex())[arcId]
    const summaryThoughts = preview.thoughtCount
      ? translate(locale, 'host.vault.wereadImportSummaryThoughts', { count: preview.thoughtCount })
      : ''
    const archive = await this.createOrUpdateArchiveDocument({
      id: arcId,
      title: bookTitle,
      author,
      itemType: 'book',
      sourceUrl: existing?.sourceUrl ?? `weread://book/${encodeURIComponent(bookTitle)}`,
      summary: translate(locale, 'host.vault.wereadImportSummary', {
        chapters: preview.chapterCount,
        highlights: preview.highlightCount,
        thoughtsPart: summaryThoughts,
      }),
      content: mdLines.join('\n'),
      // i18n-ignore: canonical weread system tag
      tags: [...(existing?.tags ?? []), '微信读书', ...(author ? [author] : []), ...(options?.tags ?? [])],
    })

    const now = Date.now()
    let importedCount = 0
    for (let i = 0; i < preview.entries.length; i++) {
      const entry = preview.entries[i]
      const deterministicId = `wr:${hashFilePath(`${bookTitle}::${entry.quote.trim()}`)}`
      const comments: OptimizedComment[] = entry.thought
        ? [
            {
              id: `wr-cmt:${hashFilePath(`${deterministicId}::${entry.thought}`)}`,
              content: entry.thought,
              type: 'manual',
              timestamp: entry.timestamp || new Date(now).toISOString(),
              created: now - (preview.entries.length - i) * 1000,
              updated: now,
            },
          ]
        : []

      await this.upsertHighlight(
        {
          id: deterministicId,
          archiveId: archive.id,
          filePath: archive.notePath,
          sourceTitle: bookTitle,
          sourceUrl: archive.sourceUrl,
          sourceKind: 'weread',
          content: entry.quote,
          style: entry.thought ? 'wavy' : 'highlight',
          color: entry.thought ? 'purple' : 'yellow',
          meta: {
            type: 'markdown',
            exact: entry.quote,
            chapterTitle: entry.chapter,
          },
          // i18n-ignore: canonical weread system tag
          tags: ['微信读书', ...(entry.chapter ? [entry.chapter.slice(0, 20)] : [])],
          comments,
        },
        { preserveExistingComments: true, recordActivity: false },
      )
      importedCount++
    }

    return {
      archive,
      importedHighlights: importedCount,
      thoughtCount: preview.thoughtCount,
      chapterCount: preview.chapterCount,
    }
  }

  async claimLegacyWeReadArchives(accountVid: string, locale: LocaleId = 'zh-CN'): Promise<void> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.wereadSyncStandaloneOnly'))
    }
    const file = this.resolveSafe(ARCHIVES_INDEX_REL)
    if (!existsSync(file)) return
    const index = JSON.parse(await readFile(file, 'utf8')) as Record<string, ArchiveItem>
    let changed = false
    for (const arc of Object.values(index)) {
      if (!arc.sourceUrl?.startsWith('weread://book-id/') || arc.wereadMeta?.accountVid) continue
      const bookId = arc.wereadMeta?.bookId || arc.sourceUrl.slice('weread://book-id/'.length)
      arc.wereadMeta = { kind: bookId.startsWith('MP_WXS_') ? 'article' : 'book', ...arc.wereadMeta, bookId, accountVid }
      changed = true
    }
    if (changed) await atomicWriteUtf8(file, JSON.stringify(index, null, 2))
  }

  async refreshWeReadArchiveProgress(
    archiveId: string,
    bookId: string,
    metadata: Partial<NonNullable<ArchiveItem['wereadMeta']>>,
    tags: string[] = [],
    details?: Partial<Pick<ArchiveItem, 'title' | 'author'>> & { locale?: LocaleId },
  ): Promise<ArchiveItem> {
    const locale = details?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.wereadProgressStandaloneOnly'))
    }
    const index = await this.readArchivesIndex()
    const previous = index[archiveId]
    if (previous?.sourceUrl !== `weread://book-id/${encodeURIComponent(bookId)}`) {
      throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.localArchiveChanged'))
    }
    const wereadMeta: NonNullable<ArchiveItem['wereadMeta']> = {
      kind: bookId.startsWith('MP_WXS_') ? 'article' : 'book',
      ...previous.wereadMeta,
      ...metadata,
      bookId,
    }
    const keepLocalStatus = Boolean(previous.localStatusOverride)
    const archive: ArchiveItem = {
      ...previous,
      title: details?.title ?? previous.title,
      author: details?.author ?? previous.author,
      wereadMeta,
      progress: keepLocalStatus ? previous.progress : (metadata.progress ?? previous.progress),
      readingStatus: keepLocalStatus ? previous.readingStatus : (metadata.readingStatus ?? previous.readingStatus),
      lastReadAt: Math.max(previous.lastReadAt ?? 0, metadata.lastReadAt ?? 0) || undefined,
      tags: normalizeArchiveTags([...(previous.tags ?? []), ...tags]),
      updatedAt: Date.now(),
    }
    index[archiveId] = archive
    await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(index, null, 2))
    return archive
  }

  async refreshWeReadAccountAvatar(
    archive: ArchiveItem,
    bookId: string,
    avatar: string | null,
    signal?: AbortSignal,
    locale: LocaleId = 'zh-CN',
  ): Promise<ArchiveItem> {
    if (!avatar) {
      return this.refreshWeReadArchiveProgress(archive.id, bookId, { avatarCheckedAt: Date.now() }, [], { locale })
    }
    const image = await this.downloadWeReadCover(avatar, signal)
    if (!image) throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.wereadAvatarDownloadFailed'))
    const updated = await this.saveArchiveCoverBase64(archive.id, image, true)
    if (!updated) throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.wereadAvatarWriteFailed'))
    return updated
  }

  private async downloadWeReadImageBytes(
    source: string,
    limitBytes: number,
    timeoutMs = 8_500,
    signal?: AbortSignal,
  ): Promise<{ bytes: Buffer; contentType: string; ext: 'png' | 'jpg' | 'webp' } | null> {
    let url: URL
    try {
      url = new URL(source.replace(/^http:/i, 'https:'))
    } catch {
      return null
    }
    const allowed = /(^|\.)(qq\.com|qpic\.cn|qlogo\.cn|myqcloud\.com)$/i.test(url.hostname)
    if (!allowed || url.protocol !== 'https:' || url.username || url.password || url.port) return null
    signal?.throwIfAborted()
    const timeout = AbortSignal.timeout(timeoutMs)
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect: 'error' })
    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    if (
      !response.ok ||
      !contentType ||
      !/^image\/(png|jpeg|webp)$/.test(contentType) ||
      Number(response.headers.get('content-length')) > limitBytes ||
      !response.body
    ) {
      await response.body?.cancel()
      return null
    }
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > limitBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(chunk.value)
    }
    if (size < 64) return null
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
    return { bytes: Buffer.concat(chunks), contentType, ext }
  }

  private async downloadWeReadCover(source: string, signal?: AbortSignal): Promise<string | null> {
    const img = await this.downloadWeReadImageBytes(source, 6 * 1024 * 1024, 5_500, signal)
    if (!img) return null
    return `data:${img.contentType};base64,${img.bytes.toString('base64')}`
  }

  private async cacheWeReadDoodleAsset(
    bookId: string,
    entryKey: string,
    sourceUrl: string,
    existingAssetPath?: string,
    existingSourceUrl?: string,
    signal?: AbortSignal,
  ): Promise<{ relPath?: string; ok: boolean }> {
    if (existsSync(join(this.libraryRoot, '.obsidian'))) return { ok: false }
    if (existingAssetPath && existingSourceUrl === sourceUrl) {
      try {
        const absExisting = this.resolveSafe(existingAssetPath)
        const st = await stat(absExisting)
        if (st.isFile() && st.size >= 64) {
          return { relPath: normalizeRelPath(existingAssetPath), ok: true }
        }
      } catch {
        // Re-download when cached file was deleted externally.
      }
    }
    try {
      const downloaded = await this.downloadWeReadImageBytes(sourceUrl, 15 * 1024 * 1024, 12_000, signal)
      if (!downloaded) return { relPath: existingAssetPath, ok: false }
      const safeBookDir = bookId.replace(/[^\w-]/g, '_') || 'book'
      const safeStem = entryKey.replace(/[^\w-]/g, '_') || hashFilePath(sourceUrl)
      const relPath = `${WEREAD_ASSETS_SUBDIR}/${safeBookDir}/${safeStem}.${downloaded.ext}`
      const absDest = this.resolveSafe(relPath)
      await mkdir(dirname(absDest), { recursive: true })
      const tmp = `${absDest}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`
      await writeFile(tmp, downloaded.bytes)
      await rename(tmp, absDest)
      return { relPath, ok: true }
    } catch {
      return { relPath: existingAssetPath, ok: false }
    }
  }

  /**
   * Merge online bookmarks, reviews, and Pencil/Doodle page snapshots by stable WeRead IDs,
   * including books first imported from the clipboard, with:
   * - Managed Markdown region (`<!-- reading-space-weread-sync:start/end -->`) preserving external handwritten notes
   * - Local deletion tombstone filtering (`dismissedHighlightIds` & `dismissedWeReadCommentIds`) + optional restore
   * - Dual-track reading status override protection (`localStatusOverride`)
   * - Remote deletion detection & 3-tier policy (`'ask'` | `'tag'` | `'delete'`) + auto-untag on re-highlight
   */
  async importWeReadOnlineBook(
    preview: WeReadRemoteBookPreview,
    tags: string[] = [],
    replaceSource = false,
    options?: {
      restoreDismissed?: boolean
      remoteDeletePolicy?: WeReadRemoteDeletePolicy
      signal?: AbortSignal
      locale?: LocaleId
    },
  ): Promise<WeReadImportResult> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.obsidianWeReadSyncForbidden'))
    }
    await this.initialize(locale)
    const bookTitle = preview.title.trim() || translate(locale, 'host.vault.wereadNotesDefaultTitle')
    const author = preview.author?.trim() || undefined
    const restoreDismissed = Boolean(options?.restoreDismissed)

    // Check if user already pasted this book earlier (`arc-weread-<titleHash>`) or synced by `bookId`
    const index = await this.readArchivesIndex()
    const legacyTitleArcId = `arc-weread-${hashFilePath(bookTitle)}`
    const bookIdSourceUrl = `weread://book-id/${encodeURIComponent(preview.bookId)}`
    const accountVid = preview.metadata?.accountVid ?? await readFile(this.resolveSafe(`${METADATA_SUBDIR}/weread-sync.json`), 'utf8').then(
      (raw) => (JSON.parse(raw) as { accountVid?: string }).accountVid,
      (error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; return undefined },
    )
    const sameBook = Object.values(index).filter((a) => a.sourceUrl === bookIdSourceUrl)
    const matchedExisting =
      sameBook.find((a) => a.wereadMeta?.accountVid === accountVid) ??
      Object.values(index).find((a) => !sameBook.length && a.title === bookTitle && a.sourceUrl?.startsWith('weread://book/')
        && (!a.author || !author || a.author === author))
    const scopedId = `arc-weread-account-${createHash('sha256').update(JSON.stringify([accountVid, preview.bookId])).digest('hex').slice(0, 32)}`
    const arcId = matchedExisting?.id ?? (sameBook.length ? scopedId
      : index[legacyTitleArcId] ? `arc-weread-${hashFilePath(bookIdSourceUrl)}` : legacyTitleArcId)
    const scoped = arcId.startsWith('arc-weread-account-')
    const cardPrefix = scoped ? `wr:${preview.bookId}:${arcId}:` : `wr:${preview.bookId}:`

    const existingRecord = index[arcId]
    const safeTitle = sanitizeFileName(bookTitle)
    const preferredNotePath = `Library/Books/${safeTitle}.md`
    const predictedNotePath = existingRecord?.notePath || (
      Object.values(index).some((item) => item.notePath === preferredNotePath)
        ? `Library/Books/${safeTitle}-${hashFilePath(arcId)}.md`
        : preferredNotePath
    )

    // Pre-load existing highlights so cached doodle PNGs and user edits are matched before Markdown generation
    const existingBookHighlights = existingRecord ? await this.getAllHighlights({ archiveId: arcId }) : []
    const byId = new Map(existingBookHighlights.map((highlight) => [highlight.id, highlight]))
    const byQuote = new Map(
      existingBookHighlights
        .filter((highlight) => highlight.sourceKind === 'weread' && !highlight.meta?.imageAssetPath)
        .map((highlight) => [highlight.content.trim(), highlight]),
    )

    const resolveEntryMatch = (entry: WeReadRemoteBookPreview['entries'][number]) => {
      const cleanQuote = entry.quote.trim()
      const legacyPasteId = `${scoped ? cardPrefix : 'wr:'}${hashFilePath(`${bookTitle}::${cleanQuote}`)}`
      const stableOnlineId = entry.bookmarkId
        ? `${cardPrefix}${entry.bookmarkId}`
        : entry.reviewId
          ? `${cardPrefix}rv-${entry.reviewId}`
          : entry.pencilImageUrl
            ? `${cardPrefix}dl-${hashFilePath(entry.pencilImageUrl)}`
            : legacyPasteId
      const existingMatch =
        byId.get(stableOnlineId) ??
        (!entry.pencilImageUrl ? byId.get(legacyPasteId) : undefined) ??
        (!matchedExisting?.wereadMeta && !entry.pencilImageUrl ? byQuote.get(cleanQuote) : undefined)
      return { cleanQuote, finalCardId: existingMatch?.id ?? stableOnlineId, existingMatch }
    }

    const dismissedCardSet = new Set(
      restoreDismissed ? [] : (matchedExisting?.wereadMeta?.dismissedHighlightIds ?? []),
    )
    const remoteAllIds = new Set<string>()
    const activeEntries: Array<{
      entry: WeReadRemoteBookPreview['entries'][number]
      cleanQuote: string
      finalCardId: string
      existingMatch?: OptimizedHighlight
    }> = []

    for (const entry of preview.entries) {
      const resolved = resolveEntryMatch(entry)
      if (!resolved.cleanQuote) continue
      remoteAllIds.add(resolved.finalCardId)
      if (dismissedCardSet.has(resolved.finalCardId)) continue
      activeEntries.push({ entry, ...resolved })
    }

    // Ensure `activeEntries` strictly follow canonical front-to-back book order (chapter TOC index -> in-chapter range offset)
    // even when callers pass unsorted `preview.entries`.
    const indexedActive = activeEntries.map((item, origIdx) => {
      const explicitIdx = item.entry.chapterIdx
      const validExplicit =
        typeof explicitIdx === 'number' && Number.isFinite(explicitIdx) && explicitIdx >= 0 && explicitIdx < 10_000
          ? explicitIdx
          : undefined
      const chOrder = validExplicit ?? inferChapterOrderFromTitle(item.entry.chapter) ?? Number.MAX_SAFE_INTEGER
      const rangeOff = parseWeReadRangeOffsets(item.entry.wereadRange)
      return { item, origIdx, chOrder, rangeOff }
    })
    indexedActive.sort((a, b) => {
      if (a.chOrder !== b.chOrder) return a.chOrder - b.chOrder
      if (a.item.entry.chapter && b.item.entry.chapter && a.item.entry.chapter !== b.item.entry.chapter) {
        return a.origIdx - b.origIdx
      }
      if (a.rangeOff && b.rangeOff && a.rangeOff.start !== b.rangeOff.start) {
        return a.rangeOff.start - b.rangeOff.start
      }
      if (a.rangeOff && !b.rangeOff) return -1
      if (!a.rangeOff && b.rangeOff) return 1
      const tsA = a.item.entry.remoteCreatedAt ?? a.item.entry.remoteUpdatedAt ?? Number.MAX_SAFE_INTEGER
      const tsB = b.item.entry.remoteCreatedAt ?? b.item.entry.remoteUpdatedAt ?? Number.MAX_SAFE_INTEGER
      if (tsA !== tsB) return tsA - tsB
      return a.origIdx - b.origIdx
    })
    activeEntries.splice(0, activeEntries.length, ...indexedActive.map((x) => x.item))

    // Download/verify WeRead Pencil/Doodle page snapshots with bounded concurrency (max 3 parallel fetches)
    const doodleAssetByEntry = new Map<WeReadRemoteBookPreview['entries'][number], string>()
    const verifiedDoodles = new Set<WeReadRemoteBookPreview['entries'][number]>()
    let allDoodlesCached = true
    const doodleJobs = activeEntries
      .map((item, idx) => ({ ...item, idx }))
      .filter((item): item is typeof item & { entry: WeReadRemoteBookPreview['entries'][number] & { pencilImageUrl: string } } =>
        Boolean(item.entry.pencilImageUrl),
      )

    if (doodleJobs.length > 0) {
      let cursor = 0
      const workerCount = Math.min(3, doodleJobs.length)
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          for (;;) {
            const job = doodleJobs[cursor++]
            if (!job) break
            const entryKey = job.entry.reviewId || job.entry.bookmarkId || `doodle_${job.idx}_${hashFilePath(job.entry.pencilImageUrl)}`
            const cached = await this.cacheWeReadDoodleAsset(
              weReadDoodleDirectory(arcId, preview.bookId),
              entryKey,
              job.entry.pencilImageUrl,
              job.existingMatch?.meta?.imageAssetPath,
              job.existingMatch?.meta?.wereadDoodleUrl,
              options?.signal,
            )
            if (cached.relPath) doodleAssetByEntry.set(job.entry, cached.relPath)
            if (cached.ok) verifiedDoodles.add(job.entry)
            else allDoodlesCached = false
          }
        }),
      )
    }

    const thoughtCount = activeEntries.reduce((count, { entry }) => count + (entry.thoughts?.length ?? (entry.thought ? 1 : 0)), 0)
    const doodleCount = doodleJobs.length
    const textHighlightCount = activeEntries.filter((x) => !x.entry.pencilImageUrl).length
    const headerStats = [
      translate(locale, 'host.vault.wereadStatHighlights', { count: textHighlightCount }),
      ...(doodleCount > 0 ? [translate(locale, 'host.vault.wereadStatDoodles', { count: doodleCount })] : []),
      ...(thoughtCount > 0 ? [translate(locale, 'host.vault.wereadStatThoughts', { count: thoughtCount })] : []),
    ].join(translate(locale, 'host.vault.wereadStatJoiner'))

    const authorPart = author ? translate(locale, 'host.vault.wereadAuthorPart', { author }) : ''
    const defaultChapter = translate(locale, 'host.vault.wereadDefaultChapter')
    const doodleAlt = translate(locale, 'host.vault.wereadDoodleAlt')

    const buildManagedMarkdownSection = (targetNotePath: string, cards: OptimizedHighlight[]): string => {
      const noteDir = posix.dirname(normalizeRelPath(targetNotePath))
      const lines: string[] = [
        WEREAD_MANAGED_START,
        '',
        translate(locale, 'host.vault.wereadSyncHeader', { authorPart, stats: headerStats }),
        '',
      ]
      if (preview.bookReviews?.length) {
        lines.push(translate(locale, 'host.vault.wereadBookReviewsHeading'), '')
        for (const review of preview.bookReviews) {
          if (review.stars) lines.push(translate(locale, 'host.vault.wereadReviewStars', { stars: review.stars }), '')
          if (review.text) lines.push(review.text, '')
        }
      }
      if (!activeEntries.length && !preview.bookReviews?.length) {
        lines.push(translate(locale, 'host.vault.wereadNoNotesYet'), '')
      }

      let lastChapter: string | undefined
      for (const card of cards) {
        const chapter = card.meta?.chapterTitle || defaultChapter
        if (chapter !== lastChapter) {
          lines.push(`## ${chapter}`, '')
          lastChapter = chapter
        }
        const doodleRel = card.meta?.imageAssetPath
        if (doodleRel) {
          const mdHref = noteDir && noteDir !== '.' ? posix.relative(noteDir, doodleRel) : doodleRel
          lines.push(`![${doodleAlt}](${mdHref})`, '')
        }
        lines.push(`> ${card.content.replace(/\n/g, '\n> ')}`, '')
        for (const comment of (card.comments ?? []).filter(isWeReadComment)) {
          const datePart = comment.timestamp?.slice(0, 10) ? ` (${comment.timestamp.slice(0, 10)})` : ''
          lines.push(translate(locale, 'host.vault.wereadThoughtLine', { datePart, content: comment.content }), '')
        }
      }
      const body = lines.slice(1).join('\n').replace(/<!-- reading-space-weread-sync:(start|end) -->/g, '&lt;!-- reading-space-weread-sync:$1 -->')
      return `${WEREAD_MANAGED_START}\n${body}\n${WEREAD_MANAGED_END}`
    }

    const readExistingMarkdown = async (targetNotePath: string): Promise<string> => {
      try {
        return await readFile(this.resolveSafe(targetNotePath), 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        return ''
      }
    }

    const nextDismissedIds = (matchedExisting?.wereadMeta?.dismissedHighlightIds ?? [])
      .filter((id) => !restoreDismissed || !remoteAllIds.has(id))
    const weReadMeta: NonNullable<ArchiveItem['wereadMeta']> = {
      bookId: preview.bookId,
      kind: preview.bookId.startsWith('MP_WXS_') ? 'article' as const : 'book' as const,
      ...matchedExisting?.wereadMeta,
      ...preview.metadata,
      lastReadAt: Math.max(matchedExisting?.wereadMeta?.lastReadAt ?? 0, preview.metadata?.lastReadAt ?? 0) || undefined,
      ...(accountVid ? { accountVid } : {}),
      watermark: matchedExisting?.wereadMeta?.watermark,
      chapterCount: preview.chapterCount,
      bookmarkCount: textHighlightCount,
      doodleCount,
      doodleChecked: allDoodlesCached,
      thoughtCount,
      orderNormalizedVersion: 1,
    }
    if (nextDismissedIds.length > 0) {
      weReadMeta.dismissedHighlightIds = nextDismissedIds
    } else {
      delete weReadMeta.dismissedHighlightIds
    }

    const keepLocalStatus = Boolean(matchedExisting?.localStatusOverride)
    const effectiveReadingStatus = keepLocalStatus
      ? matchedExisting?.readingStatus
      : weReadMeta.readingStatus
    const effectiveProgress = keepLocalStatus
      ? matchedExisting?.progress
      : weReadMeta.progress

    const doodlesPart =
      doodleCount > 0 ? translate(locale, 'host.vault.wereadOnlineSummaryDoodles', { count: doodleCount }) : ''
    const reviewsPart = preview.bookReviews?.length
      ? translate(locale, 'host.vault.wereadOnlineSummaryReviews', { count: preview.bookReviews.length })
      : ''
    const summaryText = translate(locale, 'host.vault.wereadOnlineSummary', {
      chapters: preview.chapterCount,
      highlights: textHighlightCount,
      doodlesPart,
      thoughts: thoughtCount,
      reviewsPart,
    })

    await readExistingMarkdown(predictedNotePath)
    let archive = await this.createOrUpdateArchiveDocument({
      id: arcId,
      title: bookTitle,
      author,
      itemType: 'book',
      sourceUrl: bookIdSourceUrl,
      readingStatus: effectiveReadingStatus,
      progress: effectiveProgress,
      localStatusOverride: keepLocalStatus ? true : undefined,
      wereadMeta: weReadMeta,
      summary: summaryText,
      tags: normalizeArchiveTags([
        // i18n-ignore: canonical weread system tag
        ...(matchedExisting?.tags ?? []).filter((t) => !(doodleCount === 0 && t === '涂鸦笔记')),
        // i18n-ignore: canonical weread system tag
        '微信读书',
        // i18n-ignore: canonical weread system tag
        ...(doodleCount > 0 ? ['涂鸦笔记'] : []),
        ...(author ? [author] : []),
        ...tags,
      ]),
    })

    if (preview.cover && !archive.coverImage && weReadMeta.kind === 'book') {
      try {
        const image = await this.downloadWeReadCover(preview.cover, options?.signal)
        if (image) archive = await this.saveArchiveCoverBase64(archive.id, image) ?? archive
      } catch {
        // A later sync can try a missing cover again.
      }
    }

    const now = Date.now()
    const inputs: Array<Partial<OptimizedHighlight> & { content: string }> = []

    for (let i = 0; i < activeEntries.length; i++) {
      const { entry, cleanQuote, finalCardId, existingMatch } = activeEntries[i]
      const savedDoodleRel = doodleAssetByEntry.get(entry) ?? existingMatch?.meta?.imageAssetPath

      const isThoughtOnly = Boolean(entry.thought && !entry.bookmarkId)
      const remoteStyle = entry.style ?? (isThoughtOnly ? 'wavy' : 'highlight')
      const remoteColor = entry.color ?? (isThoughtOnly ? 'purple' : 'yellow')
      const oldDefaults = {
        style: isThoughtOnly ? 'wavy' : 'highlight',
        color: isThoughtOnly ? 'purple' : 'yellow',
      }
      const previous = existingMatch?.meta?.wereadStyle ?? oldDefaults
      const keepStyle = existingMatch?.style && (existingMatch.meta?.wereadLocalStyleOverride?.style || existingMatch.style !== previous.style)
      const keepColor = existingMatch?.color && (existingMatch.meta?.wereadLocalStyleOverride?.color || existingMatch.color !== previous.color)
      const style = keepStyle ? existingMatch.style : remoteStyle
      const color = keepColor ? existingMatch.color : remoteColor

      const thoughts = entry.thoughts ?? (entry.thought ? [{
        reviewId: entry.reviewId, content: entry.thought, createdAt: entry.remoteCreatedAt, updatedAt: entry.remoteUpdatedAt,
      }] : [])
      const comments: OptimizedComment[] = thoughts.map((thought) => {
        const sourceId = thought.reviewId ? `wr-rv:${preview.bookId}:${thought.reviewId}` : `wr-cmt-src:${finalCardId}`
        return {
          id: `wr-cmt:${hashFilePath(`${finalCardId}::${sourceId}`)}`,
          wereadSourceId: sourceId,
          content: thought.content,
          type: 'manual',
          timestamp: thought.createdAt ? new Date(thought.createdAt).toISOString() : entry.timestamp || new Date(now).toISOString(),
          created: thought.createdAt ?? (now - (activeEntries.length - i) * 1000),
          updated: thought.updatedAt ?? now,
        }
      })

      const cleanedPrevMeta = { ...(existingMatch?.meta ?? {}) }
      // Auto-recover: if a previously remote-deleted card was re-highlighted on WeRead, clear remote-deleted marker!
      delete cleanedPrevMeta.wereadRemoteDeletedAt
      if (restoreDismissed && cleanedPrevMeta.dismissedWeReadCommentIds) {
        const present = new Set(comments.flatMap((comment) => [comment.wereadSourceId, comment.id, legacyWeReadCommentId(finalCardId, comment.content)]))
        cleanedPrevMeta.dismissedWeReadCommentIds = cleanedPrevMeta.dismissedWeReadCommentIds.filter((id) => !present.has(id))
      }

      const prevTagsCleaned = (existingMatch?.tags ?? []).filter((t) => t !== WEREAD_REMOTE_DELETED_TAG)
      const rangeOffsets = parseWeReadRangeOffsets(entry.wereadRange)
      const canonicalChIdx =
        (typeof entry.chapterIdx === 'number' && entry.chapterIdx >= 0 && entry.chapterIdx < 10_000
          ? entry.chapterIdx
          : undefined) ??
        inferChapterOrderFromTitle(entry.chapter ?? existingMatch?.meta?.chapterTitle)
      const canonicalPosition = rangeOffsets ? rangeOffsets.start : 1_000_000 + i

      inputs.push({
        id: finalCardId,
        archiveId: archive.id,
        filePath: archive.notePath,
        sourceTitle: bookTitle,
        sourceUrl: bookIdSourceUrl,
        sourceKind: 'weread',
        content: cleanQuote,
        position: canonicalPosition,
        ...(rangeOffsets ? { endPosition: rangeOffsets.end } : {}),
        style,
        color,
        meta: {
          ...cleanedPrevMeta,
          type: 'markdown',
          wereadStyle: { style: remoteStyle, color: remoteColor },
          ...(keepStyle || keepColor ? { wereadLocalStyleOverride: { style: Boolean(keepStyle), color: Boolean(keepColor) } } : {}),
          exact: cleanQuote,
          chapterTitle: entry.chapter ?? existingMatch?.meta?.chapterTitle,
          ...(canonicalChIdx !== undefined ? { chapterIndex: canonicalChIdx, chapterIdx: canonicalChIdx } : {}),
          ...(rangeOffsets ? { startOffset: rangeOffsets.start, endOffset: rangeOffsets.end } : {}),
          ...(entry.wereadRange ? { wereadRange: entry.wereadRange } : {}),
          ...(entry.remoteCreatedAt ? { remoteCreatedAt: entry.remoteCreatedAt } : {}),
          ...(entry.remoteUpdatedAt ? { remoteUpdatedAt: entry.remoteUpdatedAt } : {}),
          ...(savedDoodleRel ? { imageAssetPath: savedDoodleRel } : {}),
          ...(entry.pencilImageWidth ? { imageWidth: entry.pencilImageWidth } : {}),
          ...(entry.pencilImageHeight ? { imageHeight: entry.pencilImageHeight } : {}),
          ...(entry.pencilImageUrl && verifiedDoodles.has(entry) ? { wereadDoodleUrl: entry.pencilImageUrl } : {}),
        },
        tags: Array.from(
          new Set([
            ...prevTagsCleaned,
            // i18n-ignore: canonical weread system tag
            '微信读书',
            // i18n-ignore: canonical weread system tag
            ...(entry.pencilImageUrl || savedDoodleRel ? ['涂鸦笔记'] : []),
            ...(entry.chapter ? [entry.chapter.slice(0, 20)] : []),
          ]),
        ),
        comments,
      })
    }

    const imported = await this.upsertHighlightsForFile(archive.notePath, inputs, {
      preserveExistingComments: true,
      replaceWeReadComments: replaceSource || preview.notesComplete === true,
      recordActivity: false,
    })
    const importedCount = imported.length
    if (preview.notesComplete !== false || !existingRecord) {
      const existing = await readExistingMarkdown(archive.notePath)
      const managed = buildManagedMarkdownSection(archive.notePath, imported)
      await atomicWriteUtf8(this.resolveSafe(archive.notePath), mergeWeReadMarkdown(existing, bookTitle, managed, existingBookHighlights))
    }

    // Detect remote deletions among online-synced WeRead cards of this book
    const candidateStale = preview.notesComplete === false ? [] : existingBookHighlights.filter(
      (card) =>
        card.sourceKind === 'weread' &&
        card.sourceUrl === bookIdSourceUrl &&
        !remoteAllIds.has(card.id),
    )

    let remoteDeletedIds: string[] | undefined
    let protectedRemoteDeletedIds: string[] | undefined
    let taggedRemoteDeletedCount = 0
    let removedRemoteDeletedCount = 0

    if (candidateStale.length > 0) {
      const policy = options?.remoteDeletePolicy ?? 'ask'
      if (policy === 'ask') {
        const newlyStale = candidateStale.filter((card) =>
          !(card.meta?.wereadRemoteDeletedAt && card.tags?.includes(WEREAD_REMOTE_DELETED_TAG)),
        )
        if (newlyStale.length > 0) {
          remoteDeletedIds = newlyStale.map((card) => card.id)
          protectedRemoteDeletedIds = [...await this.protectedWeReadCardIds(newlyStale)]
        }
      } else {
        const resolved = await this.resolveWeReadRemoteDeletes(candidateStale.map((card) => card.id), policy, { locale })
        removedRemoteDeletedCount = resolved.removedCount
        taggedRemoteDeletedCount = resolved.taggedCount
      }
    }

    if (preview.metadata?.watermark !== undefined && allDoodlesCached) {
      const currentIndex = await this.readArchivesIndex()
      const current = currentIndex[archive.id]
      if (current?.wereadMeta) {
        archive = { ...current, wereadMeta: { ...current.wereadMeta, watermark: preview.metadata.watermark } }
        currentIndex[archive.id] = archive
        await atomicWriteUtf8(join(this.libraryRoot, ARCHIVES_INDEX_REL), JSON.stringify(currentIndex, null, 2))
      }
    }

    return {
      archive,
      importedHighlights: importedCount,
      thoughtCount,
      doodleCount,
      chapterCount: preview.chapterCount,
      ...(remoteDeletedIds?.length ? { remoteDeletedIds } : {}),
      ...(protectedRemoteDeletedIds?.length ? { protectedRemoteDeletedIds } : {}),
      ...(taggedRemoteDeletedCount ? { taggedRemoteDeletedCount } : {}),
      ...(removedRemoteDeletedCount ? { removedRemoteDeletedCount } : {}),
    }
  }

  private async protectedWeReadCardIds(cards: OptimizedHighlight[]): Promise<Set<string>> {
    const [quickNotes, lookupMarks, mindMaps] = await Promise.all([this.listQuickNotes(), this.listLookupMarks(), this.listMindMaps()])
    const linked = new Set([...quickNotes.map((note) => note.linkedHighlightId), ...lookupMarks.map((mark) => mark.linkedHighlightId)])
    for (const map of mindMaps) {
      const nodes = [map.root, ...(map.floatingTopics ?? [])]
      while (nodes.length > 0) {
        const node = nodes.pop()!
        if (node.linkedHighlightId) linked.add(node.linkedHighlightId)
        for (const child of node.children ?? []) nodes.push(child)
      }
    }
    return new Set(cards.filter((card) => {
      const chapterTag = card.meta?.chapterTitle?.slice(0, 20)
      const original = card.meta?.wereadStyle
      const overrides = card.meta?.wereadLocalStyleOverride
      return card.cardTitle || card.parentCardId || card.linkedMindMapIds?.length || linked.has(card.id) ||
        card.comments?.some((comment) => !isWeReadComment(comment) || comment.localEdited) ||
        // i18n-ignore: canonical weread system tag
        card.tags?.some((tag) => !['微信读书', '涂鸦笔记', WEREAD_REMOTE_DELETED_TAG, chapterTag].includes(tag)) ||
        overrides?.style || overrides?.color || (original && (card.style !== original.style || card.color !== original.color))
    }).map((card) => card.id))
  }

  /**
   * Resolve pending remote-deleted WeRead cards chosen by the user (`'delete'` vs `'tag'`).
   * Cards with local user edits/mindmap links are automatically protected via `#远端已删` tag unless `forceDeleteProtected` is set.
   */
  async resolveWeReadRemoteDeletes(
    highlightIds: string[],
    action: 'delete' | 'tag',
    options?: { forceDeleteProtected?: boolean; locale?: LocaleId },
  ): Promise<{ removedCount: number; taggedCount: number }> {
    const locale = options?.locale ?? 'zh-CN'
    if (existsSync(join(this.libraryRoot, '.obsidian'))) {
      throw new RsApiError('weread_sync_failed', translate(locale, 'host.vault.obsidianWeReadResolveForbidden'))
    }
    const idSet = new Set(highlightIds.map((x) => x.trim()).filter(Boolean))
    if (idSet.size === 0) return { removedCount: 0, taggedCount: 0 }

    const all = await this.getAllHighlights()
    const targets = all.filter((h) => h.sourceKind === 'weread' && idSet.has(h.id))
    if (targets.length === 0) return { removedCount: 0, taggedCount: 0 }

    const now = Date.now()
    let removedCount = 0
    let taggedCount = 0

    const protectedIds = action === 'delete' && !options?.forceDeleteProtected
      ? await this.protectedWeReadCardIds(targets)
      : new Set<string>()
    const toDelete = action === 'delete' ? targets.filter((card) => !protectedIds.has(card.id)).map((card) => card.id) : []
    const toProtectTag = action === 'tag' ? targets : targets.filter((card) => protectedIds.has(card.id))

    if (toDelete.length > 0) {
      const res = await this.batchDeleteHighlights(toDelete, { recordWeReadTombstone: false })
      removedCount = res.removedCount
    }
    for (const card of toProtectTag) {
      if (card.meta?.wereadRemoteDeletedAt && card.tags?.includes(WEREAD_REMOTE_DELETED_TAG)) continue
      await this.upsertHighlight(
        {
          ...card,
          meta: { ...(card.meta ?? {}), wereadRemoteDeletedAt: card.meta?.wereadRemoteDeletedAt ?? now },
          tags: Array.from(new Set([...(card.tags ?? []), WEREAD_REMOTE_DELETED_TAG])),
          updated: now,
        },
        { preserveExistingComments: true, recordActivity: false },
      )
      taggedCount++
    }
    return { removedCount, taggedCount }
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

  async getOverview(
    bridge: BridgeRuntimeStatus,
    isStandaloneMode = true,
    standaloneImportedObsidianCount?: number,
    weReadSecondsByDay: Record<string, number> = {},
    locale: LocaleId = 'zh-CN',
  ): Promise<ReadingSpaceOverview> {
    const [archives, highlights, quickNotes, synapse, mindMaps, visualCharts, activityDays, lookupMarks, pomodoroHistory] =
      await Promise.all([
        this.listArchives(),
        this.getAllHighlights(),
        this.listQuickNotes(),
        this.listSynapsePrompts(),
        this.listMindMaps(locale),
        this.listVisualCharts(),
        this.getActivityDays(),
        this.listLookupMarks(),
        this.listPomodoroHistory(),
      ])

    const byStyle: Record<AnnotationStyle, number> = {
      highlight: 0,
      underline: 0,
      wavy: 0,
    }
    const liveHighlightsByDate = new Map<string, number>()
    for (const h of highlights) {
      const s = h.style ?? 'highlight'
      byStyle[s] = (byStyle[s] ?? 0) + 1
      if (!isLocallyCreatedHighlight(h.sourceKind) || !Number.isFinite(h.created) || h.created <= 0) continue
      if (SEED_HIGHLIGHTS.some((seed) => seed.id === h.id)) continue
      const date = activityDate(h.created)
      liveHighlightsByDate.set(date, (liveHighlightsByDate.get(date) ?? 0) + 1)
    }

    const days = new Map<string, ReadingActivityDay>()
    for (const day of activityDays) {
      days.set(day.date, {
        date: day.date,
        readingMinutes: day.readingMinutes || 0,
        highlightsCreated: liveHighlightsByDate.get(day.date) ?? 0,
        notesCreated: day.notesCreated || 0,
        ...(day.checkedIn !== undefined ? { checkedIn: day.checkedIn } : {}),
        ...(day.pomodorosCompleted !== undefined ? { pomodorosCompleted: day.pomodorosCompleted } : {}),
      })
    }
    for (const [date, count] of liveHighlightsByDate.entries()) {
      if (!days.has(date)) {
        days.set(date, { date, readingMinutes: 0, highlightsCreated: count, notesCreated: 0 })
      }
    }
    for (const [date, seconds] of Object.entries(weReadSecondsByDay)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(seconds) || seconds < 60) continue
      const day = days.get(date) ?? { date, readingMinutes: 0, highlightsCreated: 0, notesCreated: 0 }
      days.set(date, { ...day, readingMinutes: day.readingMinutes + Math.floor(seconds / 60) })
    }
    const combinedActivity = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-120)
    const activeDaysCount = combinedActivity.filter(
      (d) => d.readingMinutes > 0 || d.highlightsCreated > 0 || d.notesCreated > 0 || Boolean(d.checkedIn),
    ).length
    const reviewHighlight =
      highlights.length > 0 ? highlights[new Date().getDate() % highlights.length] : null
    const importedObsidianHighlights =
      typeof standaloneImportedObsidianCount === 'number'
        ? standaloneImportedObsidianCount
        : isStandaloneMode
          ? highlights.filter((h) => h.sourceKind === 'obsidian').length
          : 0

    const vocabLookupMarks = lookupMarks.filter((mark) => mark.inVocabBook !== false)

    return {
      libraryName: this.getLibraryName(locale),
      activeLibraryPath: this.libraryRoot,
      isStandaloneMode,
      totalArchives: archives.length,
      readingArchives: archives.filter((a) => a.readingStatus === 'reading').length,
      finishedArchives: archives.filter((a) => a.readingStatus === 'finished').length,
      totalHighlights: highlights.length,
      importedObsidianHighlights,
      byStyle,
      totalQuickNotes: quickNotes.length,
      pendingTodos: quickNotes.filter((q) => q.kind === 'todo' && !q.completed).length,
      totalSynapseItems: synapse.length,
      totalMindMaps: mindMaps.length,
      totalVisualCharts: visualCharts.length,
      totalLookupMarks: vocabLookupMarks.length,
      dueLookupMarks: vocabLookupMarks.filter((mark) => isLookupMarkDue(mark, Date.now())).length,
      pomodoroHistory: pomodoroHistory.slice(0, 60),
      streakDays: activeDaysCount,
      activityDays: combinedActivity,
      recentArchives: archives.slice(0, 8),
      recentHighlights: highlights.slice(0, 12),
      reviewHighlight,
      recentQuickNotes: quickNotes.slice(0, 8),
      mindMaps,
      visualCharts,
      bridge,
    }
  }
}
