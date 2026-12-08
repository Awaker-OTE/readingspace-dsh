import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import type {
  AnnotationStyle,
  ArchiveItem,
  EpubBookSummary,
  EpubTocItem,
  HighlightAnchorMeta,
  HighlightColor,
  LookupMarkRecord,
  OptimizedHighlight,
  ReaderTypographyPrefs,
} from '../../core/types.ts'
import { useI18n } from '../../i18n/index.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel } from '../icons.tsx'
import { resolveColorToken } from '../spaces/shared-styles.ts'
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

export interface EpubReaderEngineProps {
  uiStore: ReadingSpaceUiStore
  archive: ArchiveItem
  notePath: string
  title: string
  epubSummary?: EpubBookSummary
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
  onChapterPlainTextLoaded?: (chapterTitle: string, plainText: string) => void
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

export function EpubReaderEngine({
  uiStore,
  archive,
  notePath,
  title,
  epubSummary,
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
  onChapterPlainTextLoaded,
  onInsertReference,
  onSelectExistingHighlight,
  onAutoCaptureSelection,
}: EpubReaderEngineProps) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [chapterIndex, setChapterIndex] = useState<number>(
    archive.lastLocation?.chapterIndex ?? 0,
  )
  const [chapterData, setChapterData] = useState<{
    chapterIndex: number
    chapterTitle: string
    chapterCount: number
    html: string
    plainText: string
  } | null>(null)
  const [loadingChapter, setLoadingChapter] = useState(false)
  const [localPagingMode, setLocalPagingMode] = useState<'scroll' | 'columns'>('scroll')
  const [columnPage, setColumnPage] = useState(0)
  const [columnStride, setColumnStride] = useState(0)

  const effectivePrefs: ReaderTypographyPrefs = typography ?? {
    ...DEFAULT_READER_TYPOGRAPHY_PREFS,
    fontSize,
    pagingMode: localPagingMode,
  }
  const pagingMode = typography ? typography.pagingMode : localPagingMode
  const setPagingMode = (mode: 'scroll' | 'columns') => {
    setLocalPagingMode(mode)
    if (typography) uiStore.setReaderPrefs({ pagingMode: mode })
  }
  const surfaceStyle = resolveReaderSurfaceStyle(effectivePrefs)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const chapterBodyRef = useRef<HTMLDivElement | null>(null)
  const archiveRef = useRef(archive)
  archiveRef.current = archive
  const onPlainTextLoadedRef = useRef(onChapterPlainTextLoaded)
  onPlainTextLoadedRef.current = onChapterPlainTextLoaded
  const onSelectExistingRef = useRef(onSelectExistingHighlight)
  onSelectExistingRef.current = onSelectExistingHighlight

  // Reset chapter index when switching to a different EPUB book
  const prevArchiveIdRef = useRef(archive.id)
  useEffect(() => {
    if (prevArchiveIdRef.current !== archive.id) {
      prevArchiveIdRef.current = archive.id
      setChapterIndex(archive.lastLocation?.chapterIndex ?? 0)
    }
  }, [archive.id, archive.lastLocation?.chapterIndex])

  const [toolbarState, setToolbarState] = useState<{
    mode: 'create' | 'edit'
    rect: RectLike
    selectedText: string
    paragraphContext?: string
    position?: number
    endPosition?: number
    meta?: HighlightAnchorMeta
    existingHighlight?: OptimizedHighlight | null
    existingLookupMark?: LookupMarkRecord | null
  } | null>(null)
  const toolbarStateRef = useRef(toolbarState)
  toolbarStateRef.current = toolbarState

  const [hoveredLookup, setHoveredLookup] = useState<{
    mark: LookupMarkRecord
    rect: DOMRect
  } | null>(null)
  const programmaticRelocateUntilRef = useRef(0)
  const pendingColumnRelocateRef = useRef(false)

  // If jumping via `focusQuote`, check if a matching highlight specifies `meta.chapterIndex`
  useEffect(() => {
    if (!focusQuote) return
    const matched = highlights.find(
      (h) =>
        typeof h.meta?.chapterIndex === 'number' &&
        (h.content.includes(focusQuote.slice(0, 16)) || focusQuote.includes(h.content.slice(0, 16))),
    )
    if (matched && typeof matched.meta?.chapterIndex === 'number') {
      setChapterIndex(matched.meta.chapterIndex)
    }
  }, [focusQuote, highlights])

  const loadChapter = useCallback(
    async (idx: number) => {
      let cancelled = false
      setLoadingChapter(true)
      setToolbarState(null)
      setHoveredLookup(null)
      try {
        const res = await rsApi.readEpubChapter(archive.id, idx)
        if (cancelled) return
        setChapterData(res)
        setColumnPage(0)
        onPlainTextLoadedRef.current?.(res.chapterTitle, res.plainText)

        const curArc = archiveRef.current
        const pct = Math.round(((res.chapterIndex + 1) / Math.max(1, res.chapterCount)) * 100)
        void rsApi.updateProgress(archive.id, {
          progress: Math.max(curArc.progress ?? 0, pct),
          lastLocation: { ...curArc.lastLocation, chapterIndex: res.chapterIndex },
        })
      } catch (err) {
        uiStore.showToast(err instanceof Error ? err.message : String(err))
      } finally {
        if (!cancelled) setLoadingChapter(false)
      }
      return () => {
        cancelled = true
      }
    },
    [archive.id, uiStore],
  )

  useEffect(() => {
    void loadChapter(chapterIndex)
  }, [chapterIndex, loadChapter])

  const chapterHighlights = useMemo(
    () =>
      highlights.filter(
        (h) => h.meta?.chapterIndex === undefined || h.meta.chapterIndex === chapterIndex,
      ),
    [highlights, chapterIndex],
  )

  const chapterLookups = useMemo(
    () =>
      lookupMarks.filter(
        (m) => m.chapterIndex === undefined || m.chapterIndex === chapterIndex,
      ),
    [lookupMarks, chapterIndex],
  )

  useEffect(() => {
    const container = chapterBodyRef.current
    if (!container || !chapterData) return
    applyHighlightsAndLookupsToContainer(container, chapterHighlights, chapterLookups, {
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
          location: chapterData.chapterTitle || t('reader.epub.chapterFallback', { n: chapterIndex + 1 }),
          archiveId: archive.id,
          filePath: notePath,
          existingLookupMarkId: mark.id,
        })
      },
      onHoverLookup: (mark, rect) => {
        if (mark && rect) setHoveredLookup({ mark, rect })
        else setHoveredLookup(null)
      },
    })
    if (focusQuote) {
      setTimeout(() => {
        if (chapterBodyRef.current) {
          scrollAndFlashQuoteInContainer(chapterBodyRef.current, focusQuote)
        }
      }, 80)
    }
  }, [chapterData, chapterHighlights, chapterLookups, activeSpokenSentence, focusQuote, archive.id, chapterIndex, notePath, title, uiStore, locale, t])

  // Sync toolbar references if underlying highlight or lookup mark was updated/deleted externally
  useEffect(() => {
    setToolbarState((prev) => {
      if (!prev || prev.mode !== 'edit') return prev
      const nextHl = prev.existingHighlight
        ? chapterHighlights.find((h) => h.id === prev.existingHighlight!.id) ?? null
        : null
      const nextLm = prev.existingLookupMark
        ? chapterLookups.find((m) => m.id === prev.existingLookupMark!.id) ?? null
        : null
      if (!nextHl && !nextLm) return null
      if (nextHl === prev.existingHighlight && nextLm === prev.existingLookupMark) return prev
      return { ...prev, existingHighlight: nextHl, existingLookupMark: nextLm }
    })
  }, [chapterHighlights, chapterLookups])

  const bilingualStatusRef = useRef(onBilingualStatus)
  bilingualStatusRef.current = onBilingualStatus
  useEffect(() => {
    const container = chapterBodyRef.current
    if (!container || !chapterData) return
    if (!bilingualActive) {
      clearBilingualNodes(container)
      bilingualStatusRef.current?.({ loading: false, translatedCount: 0 })
      return
    }
    return runBilingualParagraphTranslation(
      container,
      `epub:${archive.id}:ch:${chapterData.chapterIndex}`,
      (st) => bilingualStatusRef.current?.(st),
    )
  }, [bilingualActive, chapterData, archive.id, columnPage])

  const handleMouseUpSelection = () => {
    const container = chapterBodyRef.current
    const sel = typeof window !== 'undefined' ? window.getSelection() : null
    if (!container || !sel || sel.isCollapsed || sel.rangeCount === 0) {
      setToolbarState((prev) => (prev?.mode === 'create' ? null : prev))
      return
    }
    const range = sel.getRangeAt(0)
    if (!container.contains(range.commonAncestorContainer)) return
    const anchor = buildDomSelectionAnchor(container, range, {
      type: 'epub',
      chapterIndex,
      chapterTitle: chapterData?.chapterTitle,
    })
    if (!anchor || anchor.selectedText.length < 2) return

    setToolbarState({
      mode: 'create',
      rect: range.getBoundingClientRect(),
      selectedText: anchor.selectedText,
      paragraphContext: anchor.paragraphContext,
      position: anchor.position,
      endPosition: anchor.endPosition,
      meta: anchor.meta,
    })

    uiStore.notifySelectionChangedForPinnedQuery({
      selectedText: anchor.selectedText,
      context: anchor.paragraphContext,
      bookTitle: title,
      location: chapterData?.chapterTitle || t('reader.epub.chapterFallback', { n: chapterIndex + 1 }),
      archiveId: archive.id,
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
  }

  const totalChapters = chapterData?.chapterCount ?? epubSummary?.chapterCount ?? 1

  const renderTocTree = (items: EpubTocItem[], depth = 0) =>
    items.map((item) => (
      <div key={item.id}>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          data-active={item.chapterIndex === chapterIndex ? 'true' : 'false'}
          aria-label={item.label}
          title={item.label}
          onClick={() => setChapterIndex(item.chapterIndex)}
          style={{
            width: '100%',
            justifyContent: 'flex-start',
            padding: `5px 8px 5px ${8 + depth * 12}px`,
            fontSize: 12,
            fontWeight: item.chapterIndex === chapterIndex ? 600 : 400,
            color: item.chapterIndex === chapterIndex ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
            textAlign: 'left',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="fileText"
            label={item.label}
            size={11.5}
          />
        </button>
        {item.children && item.children.length > 0 && renderTocTree(item.children, depth + 1)}
      </div>
    ))

  const columnPageRef = useRef(0)
  columnPageRef.current = columnPage
  const pagingModeRef = useRef(pagingMode)
  pagingModeRef.current = pagingMode

  const computeColumnMetrics = useCallback(() => {
    const vp = viewportRef.current
    const body = chapterBodyRef.current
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
      const vp = viewportRef.current
      const body = chapterBodyRef.current
      if (!tb || !vp || !body) return

      const measured = measureAnchorRectInContainer(body, {
        highlightId: tb.existingHighlight?.id,
        lookupId: tb.existingLookupMark?.id,
      })
      if (!measured) return

      const { rect, firstEl } = measured
      const vpRect = vp.getBoundingClientRect()

      if (pagingModeRef.current === 'columns') {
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
    const vp = viewportRef.current
    if (!vp) return
    let rafId = 0
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    const syncLayout = () => {
      if (pagingModeRef.current === 'columns') {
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
  }, [pagingMode, chapterData, computeColumnMetrics, relocateToolbarAnchor])

  // Re-measure anchor when typography, bilingual mode or TOC layout reflows content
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
    pagingMode,
    bilingualActive,
    showToc,
    relocateToolbarAnchor,
  ])

  // Finish toolbar positioning after automatic column page follow transition completes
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

  const stepColumnPage = (dir: -1 | 1) => {
    const { stride, maxPages } = computeColumnMetrics()
    if (stride <= 0) return
    setToolbarState(null)
    if (stride !== columnStride) setColumnStride(stride)
    const next = columnPage + dir
    if (next < 0 && chapterIndex > 0) {
      setChapterIndex((c) => c - 1)
      return
    }
    if (next > maxPages && chapterIndex + 1 < totalChapters) {
      setChapterIndex((c) => c + 1)
      return
    }
    const clamped = Math.max(0, Math.min(maxPages, next))
    setColumnPage(clamped)
  }

  useEffect(() => {
    if (pagingMode !== 'columns' || typeof window === 'undefined') return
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
  })

  return (
    <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
      {showToc && (
        <aside
          className="rs-card rs-scroll"
          style={{
            width: 224,
            padding: '12px 10px',
            overflowY: 'auto',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-3)', padding: '0 6px 6px' }}>
            {t('reader.epub.tocHeading', { count: totalChapters })}
          </div>
          {epubSummary?.toc?.length
            ? renderTocTree(epubSummary.toc)
            : (epubSummary?.chapters ?? []).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={ch.title}
                  title={ch.title}
                  onClick={() => setChapterIndex(ch.index)}
                  style={{
                    justifyContent: 'flex-start',
                    fontSize: 12,
                    fontWeight: ch.index === chapterIndex ? 600 : 400,
                    color: ch.index === chapterIndex ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
                    iconStyle={ui.iconStyle}
                    icon="fileText"
                    label={ch.title}
                    size={11.5}
                  />
                </button>
              ))}
        </aside>
      )}

      <div
        className="rs-card"
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          background: surfaceStyle.paperBg,
          color: surfaceStyle.paperFg,
        }}
      >
        {/* Chapter Sub-Bar: Chapter Nav + Vertical Scroll vs Two-Column Paging */}
        <div
          style={{
            padding: '7px 14px',
            borderBottom: '1px solid var(--rs-border)',
            background: 'var(--rs-surface-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={chapterIndex <= 0}
              aria-label={t('reader.epub.prevChapter')}
              title={t('reader.epub.prevChapter')}
              onClick={() => setChapterIndex((c) => Math.max(0, c - 1))}
              style={{ padding: '3px 8px' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="chevronLeft"
                label={t('reader.epub.prevChapter')}
                size={11.5}
              />
            </button>
            <span
              style={{
                fontWeight: 600,
                color: 'var(--rs-ink-1)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: 280,
              }}
            >
              {chapterData?.chapterTitle || t('reader.epub.chapterFallback', { n: chapterIndex + 1 })}
            </span>
            <span className="rs-num" style={{ color: 'var(--rs-ink-3)', fontSize: 11 }}>
              ({chapterIndex + 1}/{totalChapters})
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={chapterIndex + 1 >= totalChapters}
              aria-label={t('reader.epub.nextChapter')}
              title={t('reader.epub.nextChapter')}
              onClick={() => setChapterIndex((c) => Math.min(totalChapters - 1, c + 1))}
              style={{ padding: '3px 8px' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="chevronRight"
                label={t('reader.epub.nextChapter')}
                size={11.5}
                iconPosition="right"
              />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="rs-segmented" data-rs-keep-selection-toolbar="true" style={{ padding: 2 }}>
              <button
                type="button"
                className="rs-segmented-item"
                data-active={pagingMode === 'scroll' ? 'true' : 'false'}
                aria-label={t('reader.epub.scrollMode')}
                title={t('reader.epub.scrollModeTitle')}
                onClick={() => setPagingMode('scroll')}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="arrowDown"
                  label={t('reader.epub.scrollMode')}
                  size={11}
                />
              </button>
              <button
                type="button"
                className="rs-segmented-item"
                data-active={pagingMode === 'columns' ? 'true' : 'false'}
                aria-label={t('reader.epub.columnsMode')}
                title={t('reader.epub.columnsModeTitle')}
                onClick={() => setPagingMode('columns')}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="columns"
                  label={t('reader.epub.columnsMode')}
                  size={11}
                />
              </button>
            </div>
            {pagingMode === 'columns' && (
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('reader.engine.prevPage')}
                  title={t('reader.engine.prevPage')}
                  onClick={() => stepColumnPage(-1)}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="chevronLeft"
                    label={t('reader.engine.prevPage')}
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('reader.engine.nextPage')}
                  title={t('reader.engine.nextPage')}
                  onClick={() => stepColumnPage(1)}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="chevronRight"
                    label={t('reader.engine.nextPage')}
                    size={11.5}
                    iconPosition="right"
                  />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* EPUB Chapter Body */}
        <div
          ref={viewportRef}
          onMouseUp={handleMouseUpSelection}
          onScroll={() => {
            if (!toolbarStateRef.current) return
            const isProgrammatic = Date.now() < programmaticRelocateUntilRef.current
            relocateToolbarAnchor(isProgrammatic)
          }}
          className="rs-reading rs-scroll"
          style={
            pagingMode === 'columns'
              ? {
                  flex: 1,
                  padding: 0,
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  position: 'relative',
                  height: '100%',
                }
              : {
                  flex: 1,
                  padding: '26px 36px 46px',
                  overflowY: 'auto',
                }
          }
        >
          <style>{`
            .rs-epub-body img, .rs-epub-body svg { max-width: 100%; max-height: 74vh; width: auto; height: auto; object-fit: contain; border-radius: 6px; display: block; margin: 8px auto; }
            .rs-epub-body p { margin: 0.75em 0; line-height: inherit; text-align: justify; }
            .rs-epub-body h1, .rs-epub-body h2, .rs-epub-body h3 { line-height: 1.35; margin: 1em 0 0.5em; }
            .rs-epub-body a { color: var(--rs-accent); text-decoration: underline; }
          `}</style>
          {loadingChapter ? (
            <div style={{ color: 'var(--rs-ink-3)', fontSize: 13, padding: '24px 36px' }}>
              {t('reader.epub.loadingChapter')}
            </div>
          ) : (
            <div
              ref={chapterBodyRef}
              className="rs-epub-body"
              style={
                pagingMode === 'columns'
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
              dangerouslySetInnerHTML={{ __html: chapterData?.html || '' }}
            />
          )}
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
            archiveId: archive.id,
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
          uiStore.showToast(t('reader.epub.createdHighlightToast', { style: styleText }))
          await onReloadDoc()
          await onReloadOverview()
        }}
        onUpdateHighlight={async (hl, patch) => {
          if (patch.comment) await rsApi.addComment(hl.id, patch.comment, 'manual')
          if (patch.color || patch.style) {
            await rsApi.upsertHighlight({
              id: hl.id,
              archiveId: archive.id,
              filePath: notePath,
              sourceTitle: title,
              cardTitle: hl.cardTitle,
              content: hl.content,
              color: patch.color ?? hl.color,
              style: patch.style ?? hl.style,
              meta: hl.meta,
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
            context: toolbarState.paragraphContext,
            bookTitle: title,
            location: chapterData?.chapterTitle || t('reader.epub.chapterFallback', { n: chapterIndex + 1 }),
            archiveId: archive.id,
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
              archiveId: archive.id,
              filePath: notePath,
              sourceTitle: title,
              content: toolbarState.selectedText,
              style: 'highlight',
              color: 'yellow',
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
              ? t('reader.engine.mindAlreadyAttachedToast')
              : t('reader.engine.mindAddedToast', { title: attached.mindMap.title }),
          )
        }}
        onClipSelection={async (text) => {
          const chapterLabel = chapterData?.chapterTitle || t('reader.epub.chapterFallback', { n: chapterIndex + 1 })
          const { archive: clipped } = await rsApi.createArchive({
            title: t('reader.engine.clippedArchiveTitle', { title: title.slice(0, 18) }),
            author: archive.author || title,
            itemType: 'article',
            content: t('reader.engine.clippedFromChapterQuote', { title, chapter: chapterLabel, text }),
            tags: [t('reader.engine.clipTag')],
          })
          window.getSelection()?.removeAllRanges()
          setToolbarState(null)
          await onReloadOverview()
          uiStore.showToast(t('reader.engine.clippedToast', { title: clipped.title }))
        }}
        onAddToSynapse={async (text) => {
          await rsApi.upsertSynapse({
            title: chapterData?.chapterTitle
              ? t('reader.engine.synapseFromChapterTitle', { title, chapter: chapterData.chapterTitle })
              : t('reader.engine.synapseFromTitle', { title }),
            content: t('reader.engine.synapseQuoteBody', { text }),
            sourceTitle: title,
            selected: true,
          })
          setToolbarState(null)
          await onReloadOverview()
          uiStore.revealSynapseSmart()
          uiStore.showToast(t('reader.engine.addedToSynapseToast'))
        }}
        onSpeakText={(text) => {
          uiStore.playTrackNow({
            id: `epub-sel:${Date.now()}`,
            title: t('reader.engine.speakExcerptTitle', { snippet: text.slice(0, 16) }),
            sourceTitle: title,
            archiveId: archive.id,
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
    </div>
  )
}
