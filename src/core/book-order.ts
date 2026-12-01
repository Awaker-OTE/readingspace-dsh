import type { OptimizedHighlight } from './types.ts'

const CN_CHAPTER_NUM_MAP: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
  十三: 13,
  十四: 14,
  十五: 15,
  十六: 16,
  十七: 17,
  十八: 18,
  十九: 19,
  二十: 20,
  二十一: 21,
  二十二: 22,
  二十三: 23,
  二十四: 24,
  二十五: 25,
  二十六: 26,
  二十七: 27,
  二十八: 28,
  二十九: 29,
  三十: 30,
}

/**
 * Parse WeRead character range strings like `"3537-3551"` or `"120"` into numeric offsets.
 * Returns `undefined` when empty or `"0-0"` (e.g. unanchored full-page doodle snapshots).
 */
export function parseWeReadRangeOffsets(rawRange?: string): { start: number; end: number } | undefined {
  const s = String(rawRange ?? '').trim()
  if (!s) return undefined
  const m = s.match(/^(\d+)(?:-(\d+))?$/)
  if (!m) return undefined
  const start = Number(m[1])
  const end = m[2] !== undefined ? Number(m[2]) : start
  if (!Number.isFinite(start) || !Number.isFinite(end) || (start === 0 && end === 0)) return undefined
  return { start, end: Math.max(start, end) }
}

/**
 * Infer logical book chapter sequence from a chapter heading when explicit TOC index is missing or corrupted:
 * - Front matter (`前言`, `序言`, `导读`, `引言`, etc.) -> `0`
 * - Numbered chapters (`1 ...`, `第 4 章 ...`, `第四章 ...`) -> `1..N`
 * - Back matter (`附录`, `后记`, `致谢`, `参考文献`, etc.) -> `9999`
 */
export function inferChapterOrderFromTitle(rawTitle?: string): number | undefined {
  const t = String(rawTitle ?? '').trim()
  if (!t) return undefined
  if (/^(?:封面|版权|扉页|目录|前言|序言?|自序|推荐序|译者序|导读|引子|引言|楔子|开篇)\b/u.test(t)) return 0
  if (/^(?:封面|版权|扉页|目录|前言|序言?|自序|推荐序|译者序|导读|引子|引言|楔子|开篇)(?:[：:·\s—-]|$)/u.test(t)) {
    return 0
  }
  if (/^(?:附录|后记|跋|致谢|参考文献|延伸阅读|结尾|结语)(?:[：:·\s—\dA-Za-z-]|$)/u.test(t)) return 9_999
  const numMatch = t.match(/^(?:第\s*)?(\d{1,3})(?:\s*[章节回篇部讲]|\b|[.、:：\s])/u)
  if (numMatch) return Number(numMatch[1])
  const cnMatch = t.match(/^第\s*([零一二两三四五六七八九十]{1,3})\s*[章节回篇部讲]/u)
  if (cnMatch && CN_CHAPTER_NUM_MAP[cnMatch[1]] !== undefined) {
    return CN_CHAPTER_NUM_MAP[cnMatch[1]]
  }
  return undefined
}

/**
 * Resolve a normalized chapter order for a highlight card across EPUB, PDF, Markdown, and WeRead:
 * Guards against legacy non-monotonic large random `chapterUid` hashes (> 10000).
 */
export function resolveHighlightChapterOrder(h: Pick<OptimizedHighlight, 'pageNumber' | 'meta'>): number {
  const m = h.meta
  if (typeof m?.chapterIndex === 'number' && Number.isFinite(m.chapterIndex) && m.chapterIndex >= 0 && m.chapterIndex < 10_000) {
    return m.chapterIndex
  }
  const inferred = inferChapterOrderFromTitle(m?.chapterTitle)
  if (inferred !== undefined) return inferred
  const rawIdx = m?.chapterIdx
  if (typeof rawIdx === 'number' && Number.isFinite(rawIdx) && rawIdx >= 0 && rawIdx < 10_000) {
    return rawIdx
  }
  const page = h.pageNumber ?? m?.pageStart
  if (typeof page === 'number' && Number.isFinite(page) && page >= 0) return page
  return Number.MAX_SAFE_INTEGER
}

/**
 * Resolve normalized in-chapter / in-page reading offset for a highlight card.
 */
export function resolveHighlightInChapterOffset(
  h: Pick<OptimizedHighlight, 'position' | 'meta'>,
): number | undefined {
  const rangeOffsets = parseWeReadRangeOffsets(h.meta?.wereadRange)
  if (rangeOffsets) return rangeOffsets.start
  for (const cand of [h.position, h.meta?.startOffset, h.meta?.textPosition, h.meta?.normStart]) {
    if (typeof cand === 'number' && Number.isFinite(cand) && cand >= 0 && cand < 1_000_000) {
      return cand
    }
  }
  return undefined
}

/**
 * Canonical comparator for sorting highlights in true front-to-back book appearance order.
 * When highlights span multiple books, groups by `archiveId / filePath` then orders by chapter & offset.
 */
export function compareHighlightBookOrder(a: OptimizedHighlight, b: OptimizedHighlight): number {
  const bookA = a.archiveId || a.filePath || ''
  const bookB = b.archiveId || b.filePath || ''
  if (bookA !== bookB) {
    const titleCmp = (a.sourceTitle || bookA).localeCompare(b.sourceTitle || bookB, 'zh-CN')
    if (titleCmp !== 0) return titleCmp
    return bookA.localeCompare(bookB)
  }

  const chA = resolveHighlightChapterOrder(a)
  const chB = resolveHighlightChapterOrder(b)
  if (chA !== chB) return chA - chB

  const offA = resolveHighlightInChapterOffset(a)
  const offB = resolveHighlightInChapterOffset(b)
  if (offA !== undefined && offB !== undefined && offA !== offB) return offA - offB
  if (offA !== undefined && offB === undefined) return -1
  if (offA === undefined && offB !== undefined) return 1

  const tsA = a.meta?.remoteCreatedAt ?? a.created ?? 0
  const tsB = b.meta?.remoteCreatedAt ?? b.created ?? 0
  if (tsA !== tsB) return tsA - tsB
  return a.id.localeCompare(b.id)
}
