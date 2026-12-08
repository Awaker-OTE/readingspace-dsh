import type { AnnotationStyle, HighlightAnchorMeta, HighlightColor, LookupMarkRecord, OptimizedHighlight } from '../../core/types.ts'
import { getResolvedLocale, translate } from '../../i18n/index.ts'
import { resolveColorToken } from '../spaces/shared-styles.ts'

interface TextNodeEntry {
  node: Text
  start: number
  end: number
}

function collectTextNodes(container: HTMLElement): { fullText: string; entries: TextNodeEntry[] } {
  const entries: TextNodeEntry[] = []
  let cursor = 0
  const doc = container.ownerDocument || document
  const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      const tag = parent.tagName.toLowerCase()
      if (tag === 'script' || tag === 'style' || tag === 'noscript') {
        return NodeFilter.FILTER_REJECT
      }
      if (parent.closest('[data-rs-ignore-anchor="true"]')) {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let current = walker.nextNode()
  let fullText = ''
  while (current) {
    const textNode = current as Text
    const val = textNode.nodeValue || ''
    if (val.length > 0) {
      entries.push({
        node: textNode,
        start: cursor,
        end: cursor + val.length,
      })
      fullText += val
      cursor += val.length
    }
    current = walker.nextNode()
  }
  return { fullText, entries }
}

function computeCssNodePath(root: HTMLElement, target: Node): { path: string; textIndex: number } {
  let textIndex = 0
  let el: HTMLElement | null = target.nodeType === Node.TEXT_NODE ? target.parentElement : (target as HTMLElement)
  if (target.nodeType === Node.TEXT_NODE && el) {
    let idx = 0
    for (const child of Array.from(el.childNodes)) {
      if (child === target) {
        textIndex = idx
        break
      }
      if (child.nodeType === Node.TEXT_NODE) idx++
    }
  }
  const parts: string[] = []
  while (el && el !== root && root.contains(el)) {
    const parent = el.parentElement
    if (!parent) break
    const siblings = Array.from(parent.children)
    const pos = siblings.indexOf(el) + 1
    parts.unshift(`${el.tagName.toLowerCase()}:nth-child(${pos})`)
    el = parent
  }
  return { path: parts.join(' > '), textIndex }
}

/**
 * Extract surrounding sentence and paragraph context around `[startOffset, endOffset]`.
 */
export function extractSelectionSurroundingContext(
  fullText: string,
  startOffset: number,
  endOffset: number,
): { prefix: string; suffix: string; sentence: string; paragraphContext: string } {
  const prefix = fullText.slice(Math.max(0, startOffset - 36), startOffset)
  const suffix = fullText.slice(endOffset, Math.min(fullText.length, endOffset + 36))

  let sentStart = startOffset
  while (sentStart > 0 && !/[。！？.!?\n]/.test(fullText[sentStart - 1])) {
    sentStart--
    if (startOffset - sentStart > 180) break
  }
  let sentEnd = endOffset
  while (sentEnd < fullText.length && !/[。！？.!?\n]/.test(fullText[sentEnd])) {
    sentEnd++
    if (sentEnd - endOffset > 180) break
  }
  const sentence = fullText.slice(sentStart, sentEnd).replace(/\s+/g, ' ').trim()
  const paragraphContext = fullText
    .slice(Math.max(0, startOffset - 220), Math.min(fullText.length, endOffset + 220))
    .replace(/\s+/g, ' ')
    .trim()

  return { prefix, suffix, sentence, paragraphContext }
}

/**
 * Extract the active hierarchical heading trail (`h1` ~ `h6`) preceding `range` inside `container`,
 * used for MarginNote-style TOC / Chapter auto-grouping into MindMaps.
 */
export function resolveDomHeadingTrail(container: HTMLElement, range: Range): string[] {
  const headings = container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')
  const stack: Array<{ level: number; text: string }> = []
  const target = range.startContainer
  for (const h of headings) {
    const pos = h.compareDocumentPosition(target)
    const isBeforeOrContaining =
      h === target ||
      Boolean(pos & Node.DOCUMENT_POSITION_FOLLOWING) ||
      Boolean(pos & Node.DOCUMENT_POSITION_CONTAINED_BY)
    if (!isBeforeOrContaining) break
    const text = (h.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const level = Number(h.tagName.slice(1)) || 2
    while (stack.length > 0 && stack[stack.length - 1].level >= level) {
      stack.pop()
    }
    stack.push({ level, text })
  }
  return stack.map((s) => s.text)
}

/**
 * Build an Obsidian & W3C `TextQuoteSelector` compatible anchor from a live DOM `Range`.
 */
export function buildDomSelectionAnchor(
  container: HTMLElement,
  range: Range,
  options?: {
    type?: 'markdown' | 'epub' | 'dsh-chat'
    chapterIndex?: number
    chapterTitle?: string
    sessionId?: string
    turn?: number
    messageId?: string
  },
): {
  selectedText: string
  sentence: string
  paragraphContext: string
  position: number
  endPosition: number
  meta: HighlightAnchorMeta
  sectionPath: string[]
} | null {
  const selectedText = range.toString().trim()
  if (selectedText.length < 1) return null

  const { fullText, entries } = collectTextNodes(container)
  let rawStart = -1
  let rawEnd = -1

  for (const entry of entries) {
    if (entry.node === range.startContainer) {
      rawStart = entry.start + range.startOffset
    }
    if (entry.node === range.endContainer) {
      rawEnd = entry.start + range.endOffset
    }
  }

  // Fallback when start/end container is an Element node instead of Text node
  if (rawStart < 0 || rawEnd <= rawStart) {
    const probeIdx = fullText.indexOf(selectedText)
    if (probeIdx >= 0) {
      rawStart = probeIdx
      rawEnd = probeIdx + selectedText.length
    } else {
      rawStart = 0
      rawEnd = selectedText.length
    }
  }

  // Trim leading/trailing whitespace offsets so `<mark>` wraps exact visible characters
  while (rawStart < rawEnd && /\s/.test(fullText[rawStart] || '')) rawStart++
  while (rawEnd > rawStart && /\s/.test(fullText[rawEnd - 1] || '')) rawEnd--

  const exact = fullText.slice(rawStart, rawEnd) || selectedText
  const { prefix, suffix, sentence, paragraphContext } = extractSelectionSurroundingContext(
    fullText,
    rawStart,
    rawEnd,
  )

  const anchorType = options?.type ?? 'markdown'
  const meta: HighlightAnchorMeta = {
    type: anchorType,
    exact,
    prefix,
    suffix,
    startOffset: rawStart,
    endOffset: rawEnd,
  }

  if (anchorType === 'epub') {
    const startNodeMeta = computeCssNodePath(container, range.startContainer)
    const endNodeMeta = computeCssNodePath(container, range.endContainer)
    meta.chapterIndex = options?.chapterIndex ?? 0
    meta.chapterTitle = options?.chapterTitle
    meta.startContainerPath = startNodeMeta.path
    meta.startNodeIndex = startNodeMeta.textIndex
    meta.endContainerPath = endNodeMeta.path
    meta.endNodeIndex = endNodeMeta.textIndex
    meta.startContext = prefix
    meta.endContext = suffix
    meta.textPosition = rawStart
    meta.textEndPosition = rawEnd
  }

  if (anchorType === 'dsh-chat') {
    meta.sessionId = options?.sessionId
    meta.turn = options?.turn
    meta.messageId = options?.messageId
  }

  const domTrail = resolveDomHeadingTrail(container, range)
  const sectionPath: string[] = []
  if (options?.chapterTitle?.trim()) {
    sectionPath.push(options.chapterTitle.trim())
  }
  for (const item of domTrail) {
    if (!sectionPath.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
      sectionPath.push(item)
    }
  }

  return {
    selectedText: exact,
    sentence,
    paragraphContext,
    position: rawStart,
    endPosition: rawEnd,
    meta,
    sectionPath,
  }
}

export function resolveHighlightOffsetsInText(
  fullText: string,
  hl: Pick<OptimizedHighlight, 'content' | 'position' | 'endPosition' | 'meta'>,
): { start: number; end: number } | null {
  const exact = (hl.meta?.exact || hl.content || '').trim()
  if (!exact) return null

  const hintStart =
    typeof hl.meta?.startOffset === 'number'
      ? hl.meta.startOffset
      : typeof hl.meta?.textPosition === 'number'
        ? hl.meta.textPosition
        : typeof hl.position === 'number'
          ? hl.position
          : -1

  // 1. Direct offset match
  if (hintStart >= 0 && hintStart + exact.length <= fullText.length) {
    if (fullText.slice(hintStart, hintStart + exact.length) === exact) {
      return { start: hintStart, end: hintStart + exact.length }
    }
  }

  // 2. Context-scored exact search across all occurrences
  const prefix = hl.meta?.prefix || hl.meta?.startContext || ''
  const suffix = hl.meta?.suffix || hl.meta?.endContext || ''
  let bestIdx = -1
  let bestScore = -1
  let searchFrom = 0

  while (searchFrom < fullText.length) {
    const idx = fullText.indexOf(exact, searchFrom)
    if (idx < 0) break
    let score = 0
    if (prefix) {
      const actualPre = fullText.slice(Math.max(0, idx - prefix.length), idx)
      if (actualPre === prefix) score += 20
      else if (actualPre.endsWith(prefix.slice(-10))) score += 10
    }
    if (suffix) {
      const actualSuf = fullText.slice(idx + exact.length, idx + exact.length + suffix.length)
      if (actualSuf === suffix) score += 20
      else if (actualSuf.startsWith(suffix.slice(0, 10))) score += 10
    }
    if (hintStart >= 0) {
      const dist = Math.abs(idx - hintStart)
      score += Math.max(0, 8 - dist / 200)
    }
    if (score > bestScore) {
      bestScore = score
      bestIdx = idx
    }
    searchFrom = idx + Math.max(1, Math.floor(exact.length / 2))
  }

  if (bestIdx >= 0) {
    return { start: bestIdx, end: bestIdx + exact.length }
  }

  // 3. Normalized whitespace fallback (handles Markdown strip vs rendered DOM linebreaks)
  const compactProbe = exact.replace(/\s+/g, ' ').slice(0, 36).trim()
  if (compactProbe.length >= 4) {
    const fallbackIdx = fullText.indexOf(compactProbe)
    if (fallbackIdx >= 0) {
      return { start: fallbackIdx, end: Math.min(fullText.length, fallbackIdx + exact.length) }
    }
  }

  return null
}

function applyMarkInlineStyles(
  el: HTMLElement,
  style: AnnotationStyle | undefined,
  color: HighlightColor | string | undefined,
): void {
  const token = resolveColorToken(color)
  el.style.cursor = 'pointer'
  el.style.color = 'inherit'
  el.style.transition = 'background-color 140ms ease, box-shadow 140ms ease'

  if (style === 'underline') {
    el.style.background = 'transparent'
    el.style.textDecorationLine = 'underline'
    el.style.textDecorationStyle = 'solid'
    el.style.textDecorationColor = token.hex
    el.style.textDecorationThickness = '2px'
    el.style.textUnderlineOffset = '4px'
  } else if (style === 'wavy') {
    el.style.background = 'transparent'
    el.style.textDecorationLine = 'underline'
    el.style.textDecorationStyle = 'wavy'
    el.style.textDecorationColor = token.hex
    el.style.textUnderlineOffset = '4px'
  } else {
    el.style.background = token.softBg
    el.style.borderRadius = '3px'
    el.style.padding = '1px 0'
    el.style.borderBottom = `1.5px solid ${token.hex}`
  }
}

export function clearDecoratedMarksInContainer(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark[data-rs-hl-id], span[data-rs-lookup-id], span[data-rs-spoken="true"]')
  marks.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark)
    }
    parent.removeChild(mark)
    parent.normalize()
  })
}

function wrapTextRangeInContainer(
  entries: TextNodeEntry[],
  start: number,
  end: number,
  createWrapper: () => HTMLElement,
): HTMLElement[] {
  const created: HTMLElement[] = []
  // Process in reverse order so splitting later TextNodes does not invalidate earlier TextNode references!
  const matching = entries.filter((e) => e.end > start && e.start < end).reverse()

  for (const entry of matching) {
    const localStart = Math.max(0, start - entry.start)
    const localEnd = Math.min(entry.node.nodeValue?.length ?? 0, end - entry.start)
    if (localEnd <= localStart) continue

    let targetNode = entry.node
    if (localEnd < (targetNode.nodeValue?.length ?? 0)) {
      targetNode.splitText(localEnd)
    }
    if (localStart > 0) {
      targetNode = targetNode.splitText(localStart)
    }

    const wrapper = createWrapper()
    const parent = targetNode.parentNode
    if (parent) {
      parent.insertBefore(wrapper, targetNode)
      wrapper.appendChild(targetNode)
      created.push(wrapper)
    }
  }

  return created.reverse()
}

function getElementsUnionRect(elements: HTMLElement[]): DOMRect | null {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const el of elements) {
    const rects = Array.from(el.getClientRects())
    const source = rects.length > 0 ? rects : [el.getBoundingClientRect()]
    for (const r of source) {
      if (r.width <= 0.5 && r.height <= 0.5) continue
      if (r.left < left) left = r.left
      if (r.top < top) top = r.top
      if (r.right > right) right = r.right
      if (r.bottom > bottom) bottom = r.bottom
    }
  }
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null
  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top))
}

/**
 * Re-measure the live viewport bounding box for an existing highlight / lookup mark (or active text selection)
 * inside a reader container so floating toolbars track reflows seamlessly.
 */
export function measureAnchorRectInContainer(
  container: HTMLElement,
  target: {
    highlightId?: string | null
    lookupId?: string | null
  },
): { rect: DOMRect; firstEl: HTMLElement | null } | null {
  const esc = (raw: string) =>
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(raw)
      : raw.replace(/(["\\])/g, '\\$1')

  if (target.highlightId) {
    const els = Array.from(
      container.querySelectorAll<HTMLElement>(`mark[data-rs-hl-id="${esc(target.highlightId)}"]`),
    )
    if (els.length > 0) {
      const rect = getElementsUnionRect(els)
      if (rect) return { rect, firstEl: els[0] }
    }
  }

  if (target.lookupId) {
    const els = Array.from(
      container.querySelectorAll<HTMLElement>(`span[data-rs-lookup-id="${esc(target.lookupId)}"]`),
    )
    if (els.length > 0) {
      const rect = getElementsUnionRect(els)
      if (rect) return { rect, firstEl: els[0] }
    }
  }

  if (!target.highlightId && !target.lookupId && typeof window !== 'undefined') {
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0)
      if (container.contains(range.commonAncestorContainer)) {
        const rect = range.getBoundingClientRect()
        if (rect.width > 0.5 || rect.height > 0.5) {
          const anchorNode = range.startContainer
          const firstEl =
            anchorNode.nodeType === Node.ELEMENT_NODE
              ? (anchorNode as HTMLElement)
              : anchorNode.parentElement
          return { rect, firstEl }
        }
      }
    }
  }

  return null
}

/**
 * Non-invasively paint all active `OptimizedHighlight` and inline `LookupMarkRecord` tooltips
 * onto a rendered HTML/Markdown/EPUB DOM container without mutating source files.
 */
export function applyHighlightsAndLookupsToContainer(
  container: HTMLElement,
  highlights: OptimizedHighlight[] | undefined | null,
  lookupMarks: LookupMarkRecord[] | undefined | null,
  handlers: {
    onClickHighlight?: (
      hl: OptimizedHighlight,
      anchorRect: DOMRect,
      overlappingLookup?: LookupMarkRecord | null,
    ) => void
    onClickLookup?: (
      mark: LookupMarkRecord,
      anchorRect: DOMRect,
      overlappingHighlight?: OptimizedHighlight | null,
    ) => void
    onHoverLookup?: (mark: LookupMarkRecord | null, anchorRect: DOMRect | null) => void
    activeSpokenSentence?: string | null
  },
): void {
  clearDecoratedMarksInContainer(container)
  const doc = container.ownerDocument || document
  const safeHighlights = Array.isArray(highlights) ? highlights : []
  const safeLookups = Array.isArray(lookupMarks) ? lookupMarks : []
  const hlById = new Map<string, OptimizedHighlight>()
  const lookupById = new Map<string, LookupMarkRecord>()
  for (const h of safeHighlights) hlById.set(h.id, h)
  for (const l of safeLookups) lookupById.set(l.id, l)

  // 1. Paint highlights (sorted descending by start offset so non-overlapping ranges stay clean)
  const { fullText } = collectTextNodes(container)
  if (!fullText) return

  const resolvedRanges: Array<{ start: number; end: number; hl: OptimizedHighlight }> = []
  for (const hl of safeHighlights) {
    if (hl.deleted) continue
    const pos = resolveHighlightOffsetsInText(fullText, hl)
    if (pos && pos.end > pos.start) {
      resolvedRanges.push({ ...pos, hl })
    }
  }

  // Deduplicate overlapping ranges cleanly (prefer earliest/longer)
  resolvedRanges.sort((a, b) => a.start - b.start || b.end - a.end)
  const nonOverlapping: typeof resolvedRanges = []
  let lastEnd = -1
  for (const r of resolvedRanges) {
    if (r.start >= lastEnd) {
      nonOverlapping.push(r)
      lastEnd = r.end
    }
  }

  const esc = (raw: string) =>
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(raw)
      : raw.replace(/(["\\])/g, '\\$1')

  // Apply from back to front so offsets remain stable!
  for (let i = nonOverlapping.length - 1; i >= 0; i--) {
    const { start, end, hl } = nonOverlapping[i]
    const freshEntries = collectTextNodes(container).entries
    wrapTextRangeInContainer(freshEntries, start, end, () => {
      const mark = doc.createElement('mark')
      mark.setAttribute('data-rs-hl-id', hl.id)
      applyMarkInlineStyles(mark, hl.style, hl.color)
      if (hl.comments?.length) {
        const locale = getResolvedLocale()
        mark.title = hl.comments
          .map((c) =>
            translate(locale, 'reader.anchor.commentTooltipLine', {
              author:
                c.type === 'ai'
                  ? translate(locale, 'reader.anchor.commentPrefixAi')
                  : translate(locale, 'reader.anchor.commentPrefixManual'),
              content: c.content,
            }),
          )
          .join('\n')
      }
      mark.addEventListener('click', (ev) => {
        ev.stopPropagation()
        const allMarks = Array.from(container.querySelectorAll<HTMLElement>(`mark[data-rs-hl-id="${esc(hl.id)}"]`))
        const rect = getElementsUnionRect(allMarks) ?? mark.getBoundingClientRect()
        const nestedLookupEl =
          (ev.target as HTMLElement | null)?.closest?.('span[data-rs-lookup-id]') ||
          mark.querySelector<HTMLElement>('span[data-rs-lookup-id]') ||
          allMarks.map((el) => el.querySelector<HTMLElement>('span[data-rs-lookup-id]')).find(Boolean) ||
          mark.closest<HTMLElement>('span[data-rs-lookup-id]')
        const overlapLookupId = nestedLookupEl?.getAttribute('data-rs-lookup-id') || null
        const overlapLookup = overlapLookupId ? lookupById.get(overlapLookupId) ?? null : null
        handlers.onClickHighlight?.(hl, rect, overlapLookup)
      })
      return mark
    })
  }

  // 2. Paint LookupMarks (subtle dashed knowledge underline — supports overlapping inside `<mark>` too!)
  for (const lm of safeLookups) {
    const cleanTerm = lm.term?.trim()
    if (!cleanTerm || cleanTerm.length < 1) continue
    const fresh = collectTextNodes(container)
    const idx = fresh.fullText.indexOf(cleanTerm)
    if (idx < 0) continue
    const targetEntry = fresh.entries.find((e) => idx >= e.start && idx < e.end)
    if (targetEntry?.node.parentElement?.closest('span[data-rs-lookup-id]')) continue

    wrapTextRangeInContainer(fresh.entries, idx, idx + cleanTerm.length, () => {
      const span = doc.createElement('span')
      span.setAttribute('data-rs-lookup-id', lm.id)
      span.style.borderBottom = '1.5px dashed var(--rs-accent, #2D6A4F)'
      span.style.cursor = 'pointer'
      span.style.paddingBottom = '1px'
      span.title = translate(getResolvedLocale(), 'reader.anchor.lookupTooltipLine', {
        term: lm.term,
        brief: lm.brief,
      })
      span.addEventListener('mouseenter', () => {
        handlers.onHoverLookup?.(lm, span.getBoundingClientRect())
      })
      span.addEventListener('mouseleave', () => {
        handlers.onHoverLookup?.(null, null)
      })
      span.addEventListener('click', (ev) => {
        ev.stopPropagation()
        handlers.onHoverLookup?.(null, null)
        const allSpans = Array.from(container.querySelectorAll<HTMLElement>(`span[data-rs-lookup-id="${esc(lm.id)}"]`))
        const rect = getElementsUnionRect(allSpans) ?? span.getBoundingClientRect()
        const parentMark =
          span.closest<HTMLElement>('mark[data-rs-hl-id]') ||
          span.querySelector<HTMLElement>('mark[data-rs-hl-id]') ||
          allSpans.map((el) => el.closest<HTMLElement>('mark[data-rs-hl-id]')).find(Boolean)
        const overlapHlId = parentMark?.getAttribute('data-rs-hl-id') || null
        const overlapHl = overlapHlId ? hlById.get(overlapHlId) ?? null : null
        if (handlers.onClickLookup) {
          handlers.onClickLookup(lm, rect, overlapHl)
        } else if (overlapHl) {
          handlers.onClickHighlight?.(overlapHl, rect, lm)
        }
      })
      return span
    })
  }

  // 3. Paint active TTS spoken sentence follow-along highlight
  if (handlers.activeSpokenSentence && handlers.activeSpokenSentence.trim().length >= 4) {
    const probe = handlers.activeSpokenSentence.trim().slice(0, 28)
    const fresh = collectTextNodes(container)
    const idx = fresh.fullText.indexOf(probe)
    if (idx >= 0) {
      const endIdx = Math.min(fresh.fullText.length, idx + handlers.activeSpokenSentence.trim().length)
      const els = wrapTextRangeInContainer(fresh.entries, idx, endIdx, () => {
        const span = doc.createElement('span')
        span.setAttribute('data-rs-spoken', 'true')
        span.style.background = 'var(--rs-accent-soft, rgba(45, 106, 79, 0.16))'
        span.style.boxShadow = '0 0 0 2px var(--rs-accent-soft, rgba(45, 106, 79, 0.16))'
        span.style.borderRadius = '4px'
        return span
      })
      if (els[0]) {
        els[0].scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }
  }
}

/**
 * Scroll smoothly to a target quote inside a DOM container and pulse-flash it.
 */
export function scrollAndFlashQuoteInContainer(container: HTMLElement, quote: string): boolean {
  const clean = quote.trim()
  if (!clean) return false

  // Check if an existing `<mark>` already wraps this quote
  const marks = Array.from(container.querySelectorAll<HTMLElement>('mark[data-rs-hl-id]'))
  const matchedMark = marks.find((m) => {
    const txt = (m.textContent || '').trim()
    return txt.length >= 3 && (clean.includes(txt) || txt.includes(clean.slice(0, 18)))
  })
  if (matchedMark) {
    matchedMark.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const prevOutline = matchedMark.style.outline
    matchedMark.style.outline = '2.5px solid var(--rs-accent, #2D6A4F)'
    matchedMark.style.outlineOffset = '2px'
    setTimeout(() => {
      matchedMark.style.outline = prevOutline
    }, 1800)
    return true
  }

  // Fallback: locate any paragraph/block containing the quote
  const blocks = Array.from(container.querySelectorAll<HTMLElement>('p, li, blockquote, h1, h2, h3, h4, div'))
  const probe = clean.slice(0, 20)
  const hit = blocks.find((b) => (b.textContent || '').includes(probe))
  if (hit) {
    hit.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const prevBg = hit.style.backgroundColor
    hit.style.backgroundColor = 'var(--rs-accent-soft, rgba(45, 106, 79, 0.14))'
    setTimeout(() => {
      hit.style.backgroundColor = prevBg
    }, 1800)
    return true
  }
  return false
}
