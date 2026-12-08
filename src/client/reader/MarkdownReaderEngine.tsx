import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import type {
  AnnotationStyle,
  ArchiveItem,
  HighlightAnchorMeta,
  HighlightColor,
  LookupMarkRecord,
  OptimizedHighlight,
  ReaderTypographyPrefs,
} from '../../core/types.ts'
import { useI18n } from '../../i18n/index.ts'
import { resolveRawFileUrl, rsApi } from '../api.ts'
import { RsBtnLabel } from '../icons.tsx'
import { resolveColorToken } from '../spaces/shared-styles.ts'
import { HighlightImageLightbox, type HighlightImagePreviewData } from '../spaces/HighlightImageLightbox.tsx'
import { DEFAULT_READER_TYPOGRAPHY_PREFS, type ReadingSpaceUiStore } from '../state.ts'
import {
  applyHighlightsAndLookupsToContainer,
  buildDomSelectionAnchor,
  measureAnchorRectInContainer,
  scrollAndFlashQuoteInContainer,
} from './dom-anchor.ts'
import {
  clearBilingualNodes,
  resolveReaderSurfaceStyle,
  runBilingualParagraphTranslation,
} from './reader-typography.ts'
import { SelectionToolbar, type RectLike } from './SelectionToolbar.tsx'

export interface TocHeadingItem {
  id: string
  level: number
  text: string
}

function stripFrontmatter(md: string): string {
  let body = md
  if (body.startsWith('---\n')) {
    const endIdx = body.indexOf('\n---\n', 4)
    if (endIdx >= 0) body = body.slice(endIdx + 5)
  }
  return body.replace(/^\s*<!--\s*reading-space-[a-z-]+:(?:start|end)\s*-->[ \t]*\r?\n?/gm, '')
}

export interface MarkdownReaderEngineProps {
  uiStore: ReadingSpaceUiStore
  archive?: ArchiveItem
  notePath: string
  title: string
  content: string
  highlights: OptimizedHighlight[]
  lookupMarks: LookupMarkRecord[]
  fontSize: number
  typography?: ReaderTypographyPrefs
  bilingualActive?: boolean
  onBilingualStatus?: (state: { loading: boolean; translatedCount: number; error?: string }) => void
  showToc: boolean
  focusQuote?: string | null
  activeSpokenSentence?: string | null
  onReloadDoc: () => Promise<void>
  onReloadOverview: () => Promise<void>
  onInsertReference?: (text: string) => void
  onSelectExistingHighlight?: (hl: OptimizedHighlight, forceExpandSidebar?: boolean) => void
  onAutoCaptureSelection?: (input: {
    selectedText: string
    position?: number
    endPosition?: number
    meta?: HighlightAnchorMeta
    sectionPath?: string[]
  }) => Promise<OptimizedHighlight | null>
}

export function MarkdownReaderEngine({
  uiStore,
  archive,
  notePath,
  title,
  content,
  highlights,
  lookupMarks,
  fontSize,
  typography,
  bilingualActive = false,
  onBilingualStatus,
  showToc,
  focusQuote,
  activeSpokenSentence,
  onReloadDoc,
  onReloadOverview,
  onInsertReference,
  onSelectExistingHighlight,
  onAutoCaptureSelection,
}: MarkdownReaderEngineProps) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const onSelectExistingRef = useRef(onSelectExistingHighlight)
  onSelectExistingRef.current = onSelectExistingHighlight
  const scrollWrapRef = useRef<HTMLDivElement | null>(null)
  const proseRef = useRef<HTMLDivElement | null>(null)
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [columnPage, setColumnPage] = useState(0)
  const [columnStride, setColumnStride] = useState(0)
  const [readerImagePreview, setReaderImagePreview] = useState<HighlightImagePreviewData | null>(null)

  const effectivePrefs: ReaderTypographyPrefs = typography ?? {
    ...DEFAULT_READER_TYPOGRAPHY_PREFS,
    fontSize,
  }
  const surfaceStyle = resolveReaderSurfaceStyle(effectivePrefs)
  const isColumns = effectivePrefs.pagingMode === 'columns'

  const [toolbarState, setToolbarState] = useState<{
    mode: 'create' | 'edit'
    rect: RectLike
    selectedText: string
    sentence?: string
    paragraphContext?: string
    position?: number
    endPosition?: number
    meta?: HighlightAnchorMeta
    existingHighlight?: OptimizedHighlight | null
    existingLookupMark?: LookupMarkRecord | null
  } | null>(null)
  const toolbarStateRef = useRef(toolbarState)
  toolbarStateRef.current = toolbarState
  const programmaticRelocateUntilRef = useRef(0)
  const pendingColumnRelocateRef = useRef(false)

  const [hoveredLookup, setHoveredLookup] = useState<{
    mark: LookupMarkRecord
    rect: DOMRect
  } | null>(null)

  // Build GFM HTML + Heading TOC + local asset image rewrites
  const { html, toc } = useMemo(() => {
    const cleanMd = stripFrontmatter(content || '')
    const headings: TocHeadingItem[] = []
    const md = new MarkdownIt({
      html: false,
      linkify: true,
      breaks: true,
      typographer: true,
    })

    const defaultImageRule =
      md.renderer.rules.image ||
      ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

    md.renderer.rules.image = (tokens, idx, options, env, self) => {
      const token = tokens[idx]
      const srcIdx = token.attrIndex('src')
      if (srcIdx >= 0 && token.attrs) {
        const src = String(token.attrs[srcIdx][1] || '')
        if (src && !/^(https?:|data:|blob:)/i.test(src)) {
          token.attrs[srcIdx][1] = resolveRawFileUrl(notePath, src)
        }
      }
      token.attrSet('style', 'max-width:100%;border-radius:8px;margin:10px 0;cursor:zoom-in;border:1px solid var(--rs-border);background:#f8f6f1;')
      return defaultImageRule(tokens, idx, options, env, self)
    }

    md.renderer.rules.heading_open = (tokens, idx, options, _env, self) => {
      const token = tokens[idx]
      const inline = tokens[idx + 1]
      const level = Number(token.tag.slice(1)) || 2
      const text = inline?.content?.trim() || ''
      const slug = `rs-hd-${headings.length}-${text.slice(0, 16).replace(/\W+/g, '-')}`
      if (text) headings.push({ id: slug, level, text })
      token.attrSet('id', slug)
      return self.renderToken(tokens, idx, options)
    }

    return {
      html: md.render(cleanMd),
      toc: headings,
    }
  }, [content, notePath])

  // Paint non-invasive `<mark>` highlights, `LookupMark` dashed spans, and active TTS spoken sentence!
  useEffect(() => {
    const container = proseRef.current
    if (!container) return
    applyHighlightsAndLookupsToContainer(container, highlights, lookupMarks, {
      activeSpokenSentence,
      onClickHighlight: (hl, rect, overlapLookup) => {
        setToolbarState({
          mode: 'edit',
          rect,
          selectedText: hl.content,
          existingHighlight: hl,
          existingLookupMark: overlapLookup ?? null,
        })
        onSelectExistingRef.current?.(hl, false)
      },
      onClickLookup: (mark, rect, overlapHl) => {
        setToolbarState({
          mode: 'edit',
          rect,
          selectedText: overlapHl?.content || mark.term,
          sentence: mark.sentence,
          paragraphContext: mark.sentence,
          existingHighlight: overlapHl ?? null,
          existingLookupMark: mark,
        })
        if (overlapHl) {
          onSelectExistingRef.current?.(overlapHl, false)
        }
        uiStore.openQuickQuery({
          selectedText: mark.term,
          context: mark.sentence,
          bookTitle: title,
          archiveId: archive?.id,
          filePath: notePath,
          existingLookupMarkId: mark.id,
        })
      },
      onHoverLookup: (mark, rect) => {
        if (mark && rect) setHoveredLookup({ mark, rect })
        else setHoveredLookup(null)
      },
    })
  }, [html, highlights, lookupMarks, activeSpokenSentence, archive?.id, notePath, title, uiStore, locale])

  // Sync toolbar references if underlying highlight or lookup mark was updated/deleted externally
  useEffect(() => {
    setToolbarState((prev) => {
      if (!prev || prev.mode !== 'edit') return prev
      const nextHl = prev.existingHighlight
        ? highlights.find((h) => h.id === prev.existingHighlight!.id) ?? null
        : null
      const nextLm = prev.existingLookupMark
        ? lookupMarks.find((m) => m.id === prev.existingLookupMark!.id) ?? null
        : null
      if (!nextHl && !nextLm) return null
      if (nextHl === prev.existingHighlight && nextLm === prev.existingLookupMark) return prev
      return { ...prev, existingHighlight: nextHl, existingLookupMark: nextLm }
    })
  }, [highlights, lookupMarks])

  // Focus & flash quote when jumping from MindMap or Card
  useEffect(() => {
    if (!focusQuote || !proseRef.current) return
    const timer = setTimeout(() => {
      if (proseRef.current) {
        scrollAndFlashQuoteInContainer(proseRef.current, focusQuote)
      }
    }, 60)
    return () => clearTimeout(timer)
  }, [focusQuote, html])

  // Paragraph-by-paragraph inline bilingual translation (`data-rs-ignore-anchor="true"`)
  const bilingualStatusRef = useRef(onBilingualStatus)
  bilingualStatusRef.current = onBilingualStatus
  useEffect(() => {
    const container = proseRef.current
    if (!container) return
    if (!bilingualActive) {
      clearBilingualNodes(container)
      bilingualStatusRef.current?.({ loading: false, translatedCount: 0 })
      return
    }
    return runBilingualParagraphTranslation(container, `md:${notePath}`, (st) => {
      bilingualStatusRef.current?.(st)
    })
  }, [bilingualActive, html, notePath, columnPage])

  const columnPageRef = useRef(0)
  columnPageRef.current = columnPage
  const isColumnsRef = useRef(isColumns)
  isColumnsRef.current = isColumns

  const computeColumnMetrics = useCallback(() => {
    const vp = scrollWrapRef.current
    const body = proseRef.current
    if (!vp) return { stride: 0, maxPages: 0 }
    const rawW = Math.max(2, Math.floor(vp.clientWidth))
    const stride = Math.max(2, rawW - (rawW % 2))
    const scrollW = body ? body.scrollWidth : vp.scrollWidth
    const maxPages = Math.max(0, Math.ceil((scrollW - 2) / stride) - 1)
    return { stride, maxPages }
  }, [])

  const relocateToolbarAnchor = useCallback(
    (allowAutoFollow: boolean) => {
      const tb = toolbarStateRef.current
      const vp = scrollWrapRef.current
      const body = proseRef.current
      if (!tb || !vp || !body) return

      const measured = measureAnchorRectInContainer(body, {
        highlightId: tb.existingHighlight?.id,
        lookupId: tb.existingLookupMark?.id,
      })
      if (!measured) return

      const { rect, firstEl } = measured
      const vpRect = vp.getBoundingClientRect()

      if (isColumnsRef.current) {
        const { stride, maxPages } = computeColumnMetrics()
        const outOfPage = rect.right <= vpRect.left + 8 || rect.left >= vpRect.right - 8
        if (outOfPage && stride > 0) {
          if (allowAutoFollow) {
            const absX = rect.left - vpRect.left + columnPageRef.current * stride
            const targetPage = Math.max(0, Math.min(maxPages, Math.floor(Math.max(0, absX) / stride)))
            if (targetPage !== columnPageRef.current) {
              programmaticRelocateUntilRef.current = Date.now() + 520
              pendingColumnRelocateRef.current = true
              setColumnStride((prev) => (prev === stride ? prev : stride))
              setColumnPage(targetPage)
              return
            }
          } else {
            setToolbarState(null)
            return
          }
        }
      } else {
        const outOfView = rect.bottom <= vpRect.top + 8 || rect.top >= vpRect.bottom - 8
        if (outOfView) {
          if (allowAutoFollow && firstEl) {
            programmaticRelocateUntilRef.current = Date.now() + 450
            firstEl.scrollIntoView({ behavior: 'auto', block: 'center' })
            requestAnimationFrame(() => {
              const after = measureAnchorRectInContainer(body, {
                highlightId: tb.existingHighlight?.id,
                lookupId: tb.existingLookupMark?.id,
              })
              if (after) {
                setToolbarState((prev) => (prev ? { ...prev, rect: after.rect } : null))
              }
            })
            return
          }
          setToolbarState(null)
          return
        }
      }

      setToolbarState((prev) => {
        if (!prev) return null
        if (
          Math.abs(prev.rect.left - rect.left) < 0.5 &&
          Math.abs(prev.rect.top - rect.top) < 0.5 &&
          Math.abs(prev.rect.width - rect.width) < 0.5 &&
          Math.abs(prev.rect.height - rect.height) < 0.5
        ) {
          return prev
        }
        return { ...prev, rect }
      })
    },
    [computeColumnMetrics],
  )

  useEffect(() => {
    const vp = scrollWrapRef.current
    if (!vp) return
    let rafId = 0
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    const syncLayout = () => {
      if (isColumnsRef.current) {
        const { stride, maxPages } = computeColumnMetrics()
        if (stride > 0) setColumnStride((prev) => (prev === stride ? prev : stride))
        const clamped = Math.max(0, Math.min(maxPages, columnPageRef.current))
        if (clamped !== columnPageRef.current) setColumnPage(clamped)
      }
      if (toolbarStateRef.current) {
        cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => relocateToolbarAnchor(true))
        if (settleTimer) clearTimeout(settleTimer)
        settleTimer = setTimeout(() => relocateToolbarAnchor(true), 240)
      }
    }
    syncLayout()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(syncLayout)
    ro.observe(vp)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(rafId)
      if (settleTimer) clearTimeout(settleTimer)
    }
  }, [isColumns, html, computeColumnMetrics, relocateToolbarAnchor])

  useEffect(() => {
    if (!toolbarStateRef.current) return
    const rafId = requestAnimationFrame(() => relocateToolbarAnchor(true))
    const timer = setTimeout(() => relocateToolbarAnchor(true), 220)
    return () => {
      cancelAnimationFrame(rafId)
      clearTimeout(timer)
    }
  }, [
    surfaceStyle.fontSize,
    surfaceStyle.lineHeight,
    surfaceStyle.maxWidth,
    surfaceStyle.fontFamily,
    isColumns,
    bilingualActive,
    showToc,
    relocateToolbarAnchor,
  ])

  useEffect(() => {
    if (!pendingColumnRelocateRef.current) return
    pendingColumnRelocateRef.current = false
    const rafId = requestAnimationFrame(() => relocateToolbarAnchor(false))
    const timer = setTimeout(() => relocateToolbarAnchor(false), 260)
    return () => {
      cancelAnimationFrame(rafId)
      clearTimeout(timer)
    }
  }, [columnPage, columnStride, relocateToolbarAnchor])

  const stepColumnPage = useCallback((dir: -1 | 1) => {
    const { stride, maxPages } = computeColumnMetrics()
    if (stride <= 0) return
    setToolbarState(null)
    setColumnStride((prev) => (prev === stride ? prev : stride))
    setColumnPage((prev) => Math.max(0, Math.min(maxPages, prev + dir)))
  }, [computeColumnMetrics])

  useEffect(() => {
    setColumnPage(0)
    if (scrollWrapRef.current) scrollWrapRef.current.scrollLeft = 0
  }, [notePath, isColumns])

  useEffect(() => {
    if (!isColumns || typeof window === 'undefined') return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        stepColumnPage(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepColumnPage(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isColumns, stepColumnPage])

  // Restore saved scrollRatio on initial open
  const restoredForPathRef = useRef<string>('')
  useEffect(() => {
    if (focusQuote) return
    const ratio = archive?.lastLocation?.scrollRatio
    if (
      scrollWrapRef.current &&
      typeof ratio === 'number' &&
      ratio > 0 &&
      restoredForPathRef.current !== notePath
    ) {
      restoredForPathRef.current = notePath
      requestAnimationFrame(() => {
        const el = scrollWrapRef.current
        if (el) {
          el.scrollTop = ratio * Math.max(0, el.scrollHeight - el.clientHeight)
        }
      })
    }
  }, [archive?.lastLocation?.scrollRatio, notePath, focusQuote])

  const handleMouseUpSelection = useCallback(() => {
    const container = proseRef.current
    const sel = typeof window !== 'undefined' ? window.getSelection() : null
    if (!container || !sel || sel.isCollapsed || sel.rangeCount === 0) {
      setToolbarState((prev) => (prev?.mode === 'create' ? null : prev))
      return
    }
    const range = sel.getRangeAt(0)
    if (!container.contains(range.commonAncestorContainer)) return
    const anchor = buildDomSelectionAnchor(container, range, { type: 'markdown' })
    if (!anchor || anchor.selectedText.length < 2) return

    const rect = range.getBoundingClientRect()
    setToolbarState({
      mode: 'create',
      rect,
      selectedText: anchor.selectedText,
      sentence: anchor.sentence,
      paragraphContext: anchor.paragraphContext,
      position: anchor.position,
      endPosition: anchor.endPosition,
      meta: anchor.meta,
    })

    uiStore.notifySelectionChangedForPinnedQuery({
      selectedText: anchor.selectedText,
      context: anchor.paragraphContext,
      bookTitle: title,
      archiveId: archive?.id,
      filePath: notePath,
      meta: anchor.meta,
    })

    if (ui.readerAutoMindEnabled && onAutoCaptureSelection) {
      void onAutoCaptureSelection({
        selectedText: anchor.selectedText,
        position: anchor.position,
        endPosition: anchor.endPosition,
        meta: anchor.meta,
        sectionPath: anchor.sectionPath,
      }).then((createdHl) => {
        if (!createdHl) return
        setToolbarState((prev) =>
          prev && prev.selectedText === anchor.selectedText
            ? { ...prev, mode: 'edit', existingHighlight: createdHl }
            : prev,
        )
      })
    }
  }, [archive?.id, notePath, onAutoCaptureSelection, title, ui.readerAutoMindEnabled, uiStore])

  const handleScroll = () => {
    if (toolbarStateRef.current) {
      const isProgrammatic = Date.now() < programmaticRelocateUntilRef.current
      relocateToolbarAnchor(isProgrammatic)
    }
    if (!archive || !scrollWrapRef.current) return
    const el = scrollWrapRef.current
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight)
    const ratio = Math.max(0, Math.min(1, el.scrollTop / maxScroll))
    const pct = Math.round(ratio * 100)

    if (progressTimerRef.current) clearTimeout(progressTimerRef.current)
    progressTimerRef.current = setTimeout(() => {
      void rsApi.updateProgress(archive.id, {
        progress: Math.max(archive.progress, pct),
        lastLocation: { ...archive.lastLocation, scrollRatio: Number(ratio.toFixed(4)) },
      })
    }, 900)
  }

  return (
    <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0, position: 'relative' }}>
      {/* Collapsible Markdown Heading TOC */}
      {showToc && toc.length > 0 && (
        <aside
          className="rs-card rs-scroll"
          style={{
            width: 210,
            padding: '12px 10px',
            overflowY: 'auto',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-3)', padding: '0 6px 6px' }}>
            {t('reader.markdown.tocHeading', { count: toc.length })}
          </div>
          {toc.map((item) => (
            <button
              key={item.id}
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={item.text}
              title={item.text}
              onClick={() => {
                const el = proseRef.current?.querySelector(`#${CSS.escape(item.id)}`)
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              style={{
                justifyContent: 'flex-start',
                padding: `5px 8px 5px ${8 + Math.max(0, item.level - 1) * 10}px`,
                fontSize: 12,
                textAlign: 'left',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
                iconStyle={ui.iconStyle}
                icon="fileText"
                label={item.text}
                size={11.5}
              />
            </button>
          ))}
        </aside>
      )}

      {/* Main Markdown Immersive Reading Surface (Supports Paper Tones, Typography & 2-Column Paging!) */}
      <div
        className="rs-card"
        style={{
          flex: 1,
          minWidth: 0,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: surfaceStyle.paperBg,
          color: surfaceStyle.paperFg,
        }}
      >
        {isColumns && (
          <div
            data-rs-ignore-anchor="true"
            style={{
              padding: '6px 14px',
              borderBottom: '1px solid var(--rs-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 11.5,
              color: surfaceStyle.paperSubFg,
            }}
          >
            <span>{t('reader.markdown.columnsHint')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('reader.engine.prevPage')}
                title={t('reader.engine.prevPage')}
                onClick={() => stepColumnPage(-1)}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="chevronLeft"
                  label={t('reader.engine.prevPage')}
                  size={11}
                />
              </button>
              <span className="rs-num">{t('reader.markdown.columnScreenNumber', { n: columnPage + 1 })}</span>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('reader.engine.nextPage')}
                title={t('reader.engine.nextPage')}
                onClick={() => stepColumnPage(1)}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="chevronRight"
                  label={t('reader.engine.nextPage')}
                  size={11}
                  iconPosition="right"
                />
              </button>
            </div>
          </div>
        )}

        <div
          ref={scrollWrapRef}
          onScroll={handleScroll}
          onMouseUp={handleMouseUpSelection}
          className="rs-reading rs-scroll"
          style={
            isColumns
              ? {
                  flex: 1,
                  minWidth: 0,
                  padding: 0,
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  position: 'relative',
                  height: '100%',
                }
              : {
                  flex: 1,
                  minWidth: 0,
                  padding: '28px 36px 48px',
                  overflowY: 'auto',
                }
          }
        >
          <style>{`
            .rs-md-article h1 { font-size: 1.55em; font-weight: 700; margin: 0.6em 0 0.5em; line-height: 1.32; }
            .rs-md-article h2 { font-size: 1.32em; font-weight: 650; margin: 1.2em 0 0.45em; line-height: 1.36; border-bottom: 1px solid var(--rs-border); padding-bottom: 0.25em; }
            .rs-md-article h3 { font-size: 1.14em; font-weight: 600; margin: 1em 0 0.4em; }
            .rs-md-article p { margin: 0.8em 0; line-height: inherit; }
            .rs-md-article ul, .rs-md-article ol { margin: 0.7em 0; padding-left: 1.5em; line-height: inherit; }
            .rs-md-article blockquote { margin: 0.9em 0; padding: 10px 15px; border-left: 3px solid var(--rs-accent); background: rgba(128,128,145,0.08); border-radius: 0 7px 7px 0; }
            .rs-md-article pre { margin: 0.9em 0; padding: 12px 14px; border-radius: 8px; background: rgba(128,128,145,0.09); border: 1px solid var(--rs-border); overflow-x: auto; font-family: var(--rs-font-mono); font-size: 0.86em; line-height: 1.55; }
            .rs-md-article code { font-family: var(--rs-font-mono); font-size: 0.88em; padding: 1px 5px; border-radius: 4px; background: rgba(128,128,145,0.1); }
            .rs-md-article pre code { padding: 0; background: transparent; }
            .rs-md-article table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 0.92em; }
            .rs-md-article th, .rs-md-article td { border: 1px solid var(--rs-border-strong); padding: 7px 10px; text-align: left; }
            .rs-md-article th { background: rgba(128,128,145,0.08); font-weight: 600; }
          `}</style>
          <div
            ref={proseRef}
            className="rs-md-article"
            onClick={(e) => {
              const target = e.target as HTMLElement | null
              if (target && target.tagName === 'IMG') {
                const img = target as HTMLImageElement
                if (img.src) {
                  e.stopPropagation()
                  setReaderImagePreview({
                    src: img.src,
                    title: img.alt
                      ? t('reader.markdown.imagePreviewWithAlt', { title, alt: img.alt })
                      : t('reader.markdown.imagePreviewFallback', { title }),
                  })
                }
              }
            }}
            style={
              isColumns
                ? {
                    columnCount: 2,
                    columnGap: 48,
                    columnFill: 'auto',
                    columnRule: '1px solid var(--rs-border)',
                    width: columnStride > 0 ? columnStride : '100%',
                    height: '100%',
                    padding: '24px 24px',
                    boxSizing: 'border-box',
                    transform: columnStride > 0 ? `translateX(-${columnPage * columnStride}px)` : undefined,
                    transition: 'transform 0.22s ease-out',
                    fontSize: surfaceStyle.fontSize,
                    lineHeight: surfaceStyle.lineHeight,
                    fontFamily: surfaceStyle.fontFamily,
                    color: surfaceStyle.paperFg,
                  }
                : {
                    maxWidth: surfaceStyle.maxWidth,
                    margin: '0 auto',
                    fontSize: surfaceStyle.fontSize,
                    lineHeight: surfaceStyle.lineHeight,
                    fontFamily: surfaceStyle.fontFamily,
                    color: surfaceStyle.paperFg,
                  }
            }
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </div>

      {/* Inline LookupMark Hover Tooltip */}
      {hoveredLookup && (
        <div
          style={{
            position: 'fixed',
            left: Math.max(12, Math.min(window.innerWidth - 280, hoveredLookup.rect.left)),
            top: Math.max(12, hoveredLookup.rect.bottom + 6),
            width: 268,
            zIndex: 10150,
            padding: '8px 11px',
            borderRadius: 9,
            background: 'var(--rs-surface)',
            border: '1px solid var(--rs-accent-border)',
            boxShadow: 'var(--rs-shadow-pop)',
            fontSize: 12,
            lineHeight: 1.55,
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontWeight: 600, color: 'var(--rs-accent)', marginBottom: 3 }}>
            {hoveredLookup.mark.term}
          </div>
          <div style={{ color: 'var(--rs-ink-1)' }}>{hoveredLookup.mark.brief}</div>
        </div>
      )}

      {/* Selection-Anchored Frosted Pill Toolbar */}
      <SelectionToolbar
        uiStore={uiStore}
        mode={toolbarState?.mode ?? 'create'}
        anchorRect={toolbarState?.rect ?? null}
        selectedText={toolbarState?.selectedText ?? ''}
        existingHighlight={toolbarState?.existingHighlight}
        existingLookupMark={toolbarState?.existingLookupMark}
        onRevealInSidebar={(hl) => onSelectExistingHighlight?.(hl, true)}
        onClose={() => setToolbarState(null)}
        onCreateHighlight={async (color: HighlightColor, style: AnnotationStyle) => {
          if (!toolbarState) return
          const token = resolveColorToken(color, ui.colorLabels)
          const colorLabel = resolveHighlightColorLabel(color, token.label, locale)
          const styleText =
            style === 'underline'
              ? t('reader.style.underline')
              : style === 'wavy'
                ? t('reader.style.wavy')
                : t('reader.style.highlight')
          await rsApi.upsertHighlight({
            archiveId: archive?.id,
            filePath: notePath,
            sourceTitle: title,
            content: toolbarState.selectedText,
            style,
            color,
            position: toolbarState.position,
            endPosition: toolbarState.endPosition,
            meta: toolbarState.meta,
            tags: [colorLabel],
          })
          window.getSelection()?.removeAllRanges()
          setToolbarState(null)
          uiStore.showToast(t('reader.markdown.createdHighlightToast', { style: styleText, color: colorLabel }))
          await onReloadDoc()
          await onReloadOverview()
        }}
        onUpdateHighlight={async (hl, patch) => {
          if (patch.comment) {
            await rsApi.addComment(hl.id, patch.comment, 'manual')
          }
          if (patch.color || patch.style) {
            await rsApi.upsertHighlight({
              id: hl.id,
              archiveId: hl.archiveId ?? archive?.id,
              filePath: hl.filePath || notePath,
              sourceTitle: hl.sourceTitle || title,
              cardTitle: hl.cardTitle,
              content: hl.content,
              color: patch.color ?? hl.color,
              style: patch.style ?? hl.style,
              position: hl.position,
              endPosition: hl.endPosition,
              meta: hl.meta,
              tags: hl.tags,
            })
          }
          setToolbarState(null)
          await onReloadDoc()
          await onReloadOverview()
        }}
        onDeleteHighlight={async (hl) => {
          await rsApi.deleteHighlight(hl.id)
          setToolbarState(null)
          uiStore.showToast(t('reader.engine.deletedHighlightToast'))
          await onReloadDoc()
          await onReloadOverview()
        }}
        onDeleteLookupMark={async (mark) => {
          const res = await rsApi.deleteLookupMark(mark.id, notePath)
          const removed = res.removed?.length ? res.removed : [mark]
          setToolbarState(null)
          uiStore.showLookupUndoBanner(t('reader.engine.deletedLookupBanner', { term: mark.term }), removed, notePath)
          await onReloadDoc()
          await onReloadOverview()
          uiStore.bumpRefresh()
        }}
        onDeleteBoth={async (hl, mark) => {
          await rsApi.deleteHighlight(hl.id)
          const res = await rsApi.deleteLookupMark(mark.id, notePath)
          const removed = res.removed?.length ? res.removed : [mark]
          setToolbarState(null)
          uiStore.showLookupUndoBanner(t('reader.engine.deletedBothBanner', { term: mark.term }), removed, notePath)
          await onReloadDoc()
          await onReloadOverview()
          uiStore.bumpRefresh()
        }}
        onQuickQuery={(preset) => {
          if (!toolbarState) return
          uiStore.openQuickQuery({
            selectedText: toolbarState.selectedText,
            context: toolbarState.paragraphContext || toolbarState.sentence,
            bookTitle: title,
            archiveId: archive?.id,
            filePath: notePath,
            meta: toolbarState.meta,
            templateId: preset?.templateId,
            preferredEngine: preset?.engine,
          })
          setToolbarState(null)
        }}
        onAttachMindMap={async (existingHl) => {
          let targetHlId = existingHl?.id
          if (!targetHlId && toolbarState) {
            const created = await rsApi.upsertHighlight({
              archiveId: archive?.id,
              filePath: notePath,
              sourceTitle: title,
              content: toolbarState.selectedText,
              style: 'highlight',
              color: 'yellow',
              position: toolbarState.position,
              endPosition: toolbarState.endPosition,
              meta: toolbarState.meta,
            })
            targetHlId = created.highlight.id
          }
          if (!targetHlId) return
          const selMind = ui.activeMindSelection
          const attached = await rsApi.attachHighlightToMindMap(
            targetHlId,
            selMind?.mindMapId,
            selMind?.nodeId,
          )
          setToolbarState(null)
          window.getSelection()?.removeAllRanges()
          await onReloadDoc()
          await onReloadOverview()
          uiStore.revealMindMapSmart(attached.mindMap.id, attached.nodeId)
          uiStore.notifyMindMapMutated(attached.mindMap.id, attached.nodeId)
          uiStore.showToast(
            attached.alreadyAttached
              ? t('reader.engine.mindAlreadyAttachedWithTitleToast', { title: attached.mindMap.title })
              : t('reader.engine.mindAddedToast', { title: attached.mindMap.title }),
          )
        }}
        onClipSelection={async (text) => {
          const { archive: clipped } = await rsApi.createArchive({
            title: t('reader.engine.clippedArchiveTitle', { title: title.slice(0, 18) }),
            author: archive?.author || title,
            itemType: 'article',
            content: t('reader.engine.clippedFromQuote', { title, text }),
            tags: [t('reader.engine.clipTag')],
          })
          setToolbarState(null)
          window.getSelection()?.removeAllRanges()
          await onReloadOverview()
          uiStore.showToast(t('reader.engine.clippedToast', { title: clipped.title }))
        }}
        onAddToSynapse={async (text) => {
          await rsApi.upsertSynapse({
            title: t('reader.engine.synapseFromTitle', { title }),
            content: t('reader.engine.synapseQuoteBody', { text }),
            sourceTitle: title,
            selected: true,
          })
          setToolbarState(null)
          window.getSelection()?.removeAllRanges()
          await onReloadOverview()
          uiStore.revealSynapseSmart()
          uiStore.showToast(t('reader.engine.addedToSynapseToast'))
        }}
        onSpeakText={(text) => {
          uiStore.playTrackNow({
            id: `sel:${Date.now()}`,
            title: t('reader.engine.speakExcerptTitle', { snippet: text.slice(0, 16) }),
            sourceTitle: title,
            archiveId: archive?.id,
            text,
          })
          setToolbarState(null)
        }}
        onInsertReference={
          onInsertReference
            ? (text) => {
                onInsertReference(text)
                setToolbarState(null)
              }
            : undefined
        }
      />
      <HighlightImageLightbox
        preview={readerImagePreview}
        onClose={() => setReaderImagePreview(null)}
        buttonDisplayMode={ui.buttonDisplayMode}
        iconStyle={ui.iconStyle}
      />
    </div>
  )
}
