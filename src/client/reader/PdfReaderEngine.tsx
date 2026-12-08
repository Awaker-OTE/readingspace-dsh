import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import type {
  AnnotationStyle,
  ArchiveItem,
  HighlightAnchorMeta,
  HighlightColor,
  LookupMarkRecord,
  OptimizedHighlight,
  PdfNormalizedRect,
} from '../../core/types.ts'
import { getResolvedLocale, translate, useI18n } from '../../i18n/index.ts'
import { resolveBundledAssetUrl, resolveRawFileUrl, rsApi } from '../api.ts'
import { RsBtnLabel } from '../icons.tsx'
import { resolveColorToken } from '../spaces/shared-styles.ts'
import type { ReadingSpaceUiStore } from '../state.ts'
import { SelectionToolbar, type RectLike } from './SelectionToolbar.tsx'

interface PdfJsPageProxy {
  getViewport: (opts: { scale: number }) => { width: number; height: number; transform: number[] }
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> }
  getTextContent: () => Promise<{
    items: Array<{ str?: string; transform?: number[]; width?: number; height?: number }>
  }>
}

interface PdfJsDocumentProxy {
  numPages: number
  getPage: (pageNumber: number) => Promise<PdfJsPageProxy>
  getOutline: () => Promise<Array<{ title: string; dest: unknown; items?: unknown[] }> | null>
  getDestination: (dest: string) => Promise<unknown[] | null>
  getPageIndex: (ref: unknown) => Promise<number>
}

interface PdfJsModule {
  GlobalWorkerOptions: { workerSrc: string }
  getDocument: (
    src: { url?: string; data?: Uint8Array; rangeChunkSize?: number },
  ) => { promise: Promise<PdfJsDocumentProxy> }
  Util?: { transform: (m1: number[], m2: number[]) => number[] }
}

let cachedPdfJsPromise: Promise<PdfJsModule> | null = null

export function loadPdfJsRuntime(): Promise<PdfJsModule> {
  if (!cachedPdfJsPromise) {
    const assetUrl = resolveBundledAssetUrl('pdf.min.mjs')
    const workerUrl = resolveBundledAssetUrl('pdf.worker.min.mjs')
    const dynamicImporter = new Function('u', 'return import(u)') as (u: string) => Promise<Record<string, unknown>>

    const importEsmWithFallback = async (targetUrl: string): Promise<Record<string, unknown>> => {
      try {
        return await dynamicImporter(targetUrl)
      } catch {
        const res = await fetch(targetUrl)
        if (!res.ok) {
          throw new Error(
            translate(getResolvedLocale(), 'reader.pdf.engineAssetFailed', {
              asset: targetUrl.split('/').pop() || 'pdf.js',
              status: res.status,
            }),
          )
        }
        const code = await res.text()
        const blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
        return dynamicImporter(blobUrl)
      }
    }

    cachedPdfJsPromise = (async () => {
      // Pre-populate `globalThis.pdfjsWorker` so `pdfjs-dist` never fails even if Electron
      // restricts `new Worker("dsh-app://...")` on custom schemes!
      const [modRaw, workerMod] = await Promise.all([
        importEsmWithFallback(assetUrl),
        importEsmWithFallback(workerUrl),
      ])
      if (workerMod) {
        ;(globalThis as Record<string, unknown>).pdfjsWorker = workerMod
      }
      const mod = modRaw as unknown as PdfJsModule
      if (mod?.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = workerUrl
      }
      return mod
    })().catch((err) => {
      cachedPdfJsPromise = null
      throw err
    })
  }
  return cachedPdfJsPromise
}

function multiplyTransform(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ]
}

interface PdfPageSurfaceProps {
  pdfDoc: PdfJsDocumentProxy
  pageNumber: number
  scale: number
  pageHighlights: OptimizedHighlight[]
  pageLookupMarks: LookupMarkRecord[]
  cropMode: boolean
  onSelectHighlight: (hl: OptimizedHighlight, rect: DOMRect, overlappingLookup?: LookupMarkRecord | null) => void
  onSelectLookupMark: (mark: LookupMarkRecord, rect: DOMRect, overlappingHighlight?: OptimizedHighlight | null) => void
  onTextSelectedOnPage: (
    pageNumber: number,
    selectedText: string,
    pageFullText: string,
    normRects: PdfNormalizedRect[],
    clientRect: DOMRect,
  ) => void
  onAreaCropped: (
    pageNumber: number,
    normRect: PdfNormalizedRect,
    cropDataUrl: string,
    clientRect: DOMRect,
  ) => void
  onPageTextExtracted?: (pageNumber: number, text: string) => void
}

function PdfPageSurface({
  pdfDoc,
  pageNumber,
  scale,
  pageHighlights,
  pageLookupMarks,
  cropMode,
  onSelectHighlight,
  onSelectLookupMark,
  onTextSelectedOnPage,
  onAreaCropped,
  onPageTextExtracted,
}: PdfPageSurfaceProps) {
  const { t } = useI18n()
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: Math.round(612 * scale), h: Math.round(792 * scale) })
  const [isVisible, setIsVisible] = useState(pageNumber <= 2)
  const [textRuns, setTextRuns] = useState<
    Array<{ str: string; left: number; top: number; fontSize: number; width: number }>
  >([])
  const [cropBox, setCropBox] = useState<{ sx: number; sy: number; cx: number; cy: number } | null>(null)

  useEffect(() => {
    const el = wrapperRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true)
        }
      },
      { rootMargin: '600px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!isVisible) return
    let cancelled = false

    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber)
        if (cancelled) return
        const viewport = page.getViewport({ scale })
        setDims({ w: Math.round(viewport.width), h: Math.round(viewport.height) })

        const canvas = canvasRef.current
        if (canvas) {
          const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
          canvas.width = Math.round(viewport.width * dpr)
          canvas.height = Math.round(viewport.height * dpr)
          canvas.style.width = `${Math.round(viewport.width)}px`
          canvas.style.height = `${Math.round(viewport.height)}px`
          const ctx2d = canvas.getContext('2d')
          if (ctx2d) {
            ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
            await page.render({ canvasContext: ctx2d, viewport }).promise
          }
        }

        const tc = await page.getTextContent()
        if (cancelled) return
        const runs: Array<{ str: string; left: number; top: number; fontSize: number; width: number }> = []
        const plainParts: string[] = []
        for (const item of tc.items) {
          const str = item.str || ''
          if (!str.trim() || !item.transform) continue
          plainParts.push(str)
          const tx = multiplyTransform(viewport.transform, item.transform)
          const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(tx[3]) || 12
          runs.push({
            str,
            left: tx[4],
            top: tx[5] - fontHeight * 0.86,
            fontSize: fontHeight,
            width: (item.width || 0) * scale,
          })
        }
        setTextRuns(runs)
        onPageTextExtracted?.(pageNumber, plainParts.join(' '))
      } catch {
        // Ignore transient render cancel
      }
    })()

    return () => {
      cancelled = true
    }
  }, [isVisible, pdfDoc, pageNumber, scale, onPageTextExtracted])

  const handleMouseUpTextLayer = () => {
    if (cropMode) return
    const wrap = wrapperRef.current
    const sel = typeof window !== 'undefined' ? window.getSelection() : null
    if (!wrap || !sel || sel.isCollapsed || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)
    if (!wrap.contains(range.commonAncestorContainer)) return
    const selected = range.toString().replace(/\s+/g, ' ').trim()
    if (selected.length < 2) return

    const pageRect = wrap.getBoundingClientRect()
    const clientRects = Array.from(range.getClientRects())
    const normRects: PdfNormalizedRect[] = clientRects
      .filter((r) => r.width > 1 && r.height > 1)
      .map((r) => ({
        page: pageNumber,
        x: Number(Math.max(0, (r.left - pageRect.left) / pageRect.width).toFixed(4)),
        y: Number(Math.max(0, (r.top - pageRect.top) / pageRect.height).toFixed(4)),
        w: Number(Math.min(1, r.width / pageRect.width).toFixed(4)),
        h: Number(Math.min(1, r.height / pageRect.height).toFixed(4)),
      }))

    const fullPageText = textRuns.map((r) => r.str).join(' ')
    onTextSelectedOnPage(
      pageNumber,
      selected,
      fullPageText,
      normRects,
      range.getBoundingClientRect(),
    )
  }

  // Area Crop Box Handlers
  const handleCropDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropMode || !wrapperRef.current) return
    e.preventDefault()
    const rect = wrapperRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setCropBox({ sx: x, sy: y, cx: x, cy: y })
  }

  const handleCropMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropBox || !wrapperRef.current) return
    const rect = wrapperRef.current.getBoundingClientRect()
    setCropBox((prev) =>
      prev ? { ...prev, cx: e.clientX - rect.left, cy: e.clientY - rect.top } : null,
    )
  }

  const handleCropUp = () => {
    if (!cropBox || !wrapperRef.current || !canvasRef.current) {
      setCropBox(null)
      return
    }
    const left = Math.min(cropBox.sx, cropBox.cx)
    const top = Math.min(cropBox.sy, cropBox.cy)
    const w = Math.abs(cropBox.cx - cropBox.sx)
    const h = Math.abs(cropBox.cy - cropBox.sy)
    setCropBox(null)
    if (w < 14 || h < 14) return

    const pageRect = wrapperRef.current.getBoundingClientRect()
    const norm: PdfNormalizedRect = {
      page: pageNumber,
      x: Number((left / dims.w).toFixed(4)),
      y: Number((top / dims.h).toFixed(4)),
      w: Number((w / dims.w).toFixed(4)),
      h: Number((h / dims.h).toFixed(4)),
    }

    // Extract cropped region PNG from high-DPI canvas!
    const srcCanvas = canvasRef.current
    const ratioX = srcCanvas.width / dims.w
    const ratioY = srcCanvas.height / dims.h
    const outCanvas = document.createElement('canvas')
    outCanvas.width = Math.max(1, Math.round(w * ratioX))
    outCanvas.height = Math.max(1, Math.round(h * ratioY))
    const octx = outCanvas.getContext('2d')
    if (octx) {
      octx.drawImage(
        srcCanvas,
        Math.round(left * ratioX),
        Math.round(top * ratioY),
        outCanvas.width,
        outCanvas.height,
        0,
        0,
        outCanvas.width,
        outCanvas.height,
      )
    }
    const dataUrl = outCanvas.toDataURL('image/png')
    const clientRect = new DOMRect(pageRect.left + left, pageRect.top + top, w, h)
    onAreaCropped(pageNumber, norm, dataUrl, clientRect)
  }

  // Build normalized rect overlays (including fallback text-run match for legacy Obsidian PDF highlights!)
  const overlayRects = useMemo(() => {
    const items: Array<{ key: string; hl: OptimizedHighlight; rect: PdfNormalizedRect }> = []
    for (const hl of pageHighlights) {
      if (hl.meta?.normRects?.length) {
        hl.meta.normRects
          .filter((r) => r.page === pageNumber)
          .forEach((r, idx) => items.push({ key: `${hl.id}-${idx}`, hl, rect: r }))
      } else if (hl.content && textRuns.length > 0) {
        const probe = hl.content.trim().slice(0, 18)
        const hitRun = textRuns.find((r) => r.str.includes(probe) || probe.includes(r.str.trim()))
        if (hitRun && hitRun.str.trim().length >= 3) {
          items.push({
            key: `${hl.id}-legacy`,
            hl,
            rect: {
              page: pageNumber,
              x: Math.max(0, hitRun.left / dims.w),
              y: Math.max(0, hitRun.top / dims.h),
              w: Math.min(1, Math.max(48, hitRun.width) / dims.w),
              h: Math.min(1, (hitRun.fontSize * 1.2) / dims.h),
            },
          })
        }
      }
    }
    return items
  }, [pageHighlights, pageNumber, textRuns, dims.w, dims.h])

  const lookupOverlayRects = useMemo(() => {
    const items: Array<{ key: string; mark: LookupMarkRecord; rect: PdfNormalizedRect }> = []
    if (!pageLookupMarks.length || !textRuns.length || dims.w <= 0 || dims.h <= 0) return items
    for (const mark of pageLookupMarks) {
      const cleanTerm = mark.term.trim()
      if (!cleanTerm) continue
      const lower = cleanTerm.toLowerCase()
      const hitRun = textRuns.find((r) => {
        const runText = r.str.trim().toLowerCase()
        return runText.length > 0 && (runText.includes(lower) || (runText.length >= 2 && lower.includes(runText)))
      })
      if (!hitRun) continue
      const matchIdx = hitRun.str.toLowerCase().indexOf(lower)
      const ratioStart =
        matchIdx >= 0 && hitRun.str.length > 0 ? matchIdx / hitRun.str.length : 0
      const ratioLen =
        matchIdx >= 0 && hitRun.str.length > 0
          ? Math.min(1 - ratioStart, Math.max(0.18, cleanTerm.length / hitRun.str.length))
          : 1
      const baseWidth = Math.max(24, hitRun.width || hitRun.fontSize * hitRun.str.length * 0.55)
      items.push({
        key: `lm-${mark.id}`,
        mark,
        rect: {
          page: pageNumber,
          x: Math.max(0, (hitRun.left + baseWidth * ratioStart) / dims.w),
          y: Math.max(0, hitRun.top / dims.h),
          w: Math.min(1, Math.max(20, baseWidth * ratioLen) / dims.w),
          h: Math.min(1, (hitRun.fontSize * 1.2) / dims.h),
        },
      })
    }
    return items
  }, [pageLookupMarks, pageNumber, textRuns, dims.w, dims.h])

  const findOverlappingLookup = (hl: OptimizedHighlight): LookupMarkRecord | null => {
    const hlLower = hl.content.trim().toLowerCase()
    if (!hlLower) return null
    return (
      pageLookupMarks.find((m) => {
        const t = m.term.trim().toLowerCase()
        return t.length > 0 && (hlLower === t || hlLower.includes(t) || t.includes(hlLower))
      }) ?? null
    )
  }

  const findOverlappingHighlight = (mark: LookupMarkRecord): OptimizedHighlight | null => {
    const t = mark.term.trim().toLowerCase()
    if (!t) return null
    return (
      pageHighlights.find((hl) => {
        const hlLower = hl.content.trim().toLowerCase()
        return hlLower.length > 0 && (hlLower === t || hlLower.includes(t) || t.includes(hlLower))
      }) ?? null
    )
  }

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      onMouseUp={handleMouseUpTextLayer}
      onMouseDown={handleCropDown}
      onMouseMove={handleCropMove}
      style={{
        position: 'relative',
        width: dims.w,
        height: dims.h,
        margin: '0 auto 18px',
        background: '#FFFFFF',
        boxShadow: '0 4px 18px rgba(0,0,0,0.10)',
        borderRadius: 4,
        overflow: 'hidden',
        cursor: cropMode ? 'crosshair' : 'auto',
      }}
    >
      <canvas ref={canvasRef} style={{ display: 'block' }} />

      {/* Normalized Highlight Rect Overlays */}
      {overlayRects.map(({ key, hl, rect }) => {
        const token = resolveColorToken(hl.color)
        const isUnderline = hl.style === 'underline' || hl.style === 'wavy'
        return (
          <div
            key={key}
            data-rs-hl-id={hl.id}
            title={hl.content}
            onClick={(e) => {
              e.stopPropagation()
              onSelectHighlight(
                hl,
                (e.currentTarget as HTMLDivElement).getBoundingClientRect(),
                findOverlappingLookup(hl),
              )
            }}
            style={{
              position: 'absolute',
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
              background: isUnderline ? 'transparent' : token.softBg,
              borderBottom: isUnderline
                ? `2px ${hl.style === 'wavy' ? 'wavy' : 'solid'} ${token.hex}`
                : hl.meta?.cropImageDataUrl
                  ? `1.5px dashed ${token.hex}`
                  : 'none',
              mixBlendMode: 'multiply',
              cursor: 'pointer',
              zIndex: 4,
            }}
          />
        )
      })}

      {/* LookupMark Dashed Underline Overlays */}
      {lookupOverlayRects.map(({ key, mark, rect }) => (
        <div
          key={key}
          data-rs-lookup-id={mark.id}
          title={t('reader.anchor.lookupTooltipLine', { term: mark.term, brief: mark.brief })}
          onClick={(e) => {
            e.stopPropagation()
            onSelectLookupMark(
              mark,
              (e.currentTarget as HTMLDivElement).getBoundingClientRect(),
              findOverlappingHighlight(mark),
            )
          }}
          style={{
            position: 'absolute',
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${rect.w * 100}%`,
            height: `${rect.h * 100}%`,
            borderBottom: '1.5px dashed var(--rs-accent, #2D6A4F)',
            cursor: 'pointer',
            zIndex: 5,
          }}
        />
      ))}

      {/* Selectable Transparent Text Spans */}
      {!cropMode && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 3,
            userSelect: 'text',
          }}
        >
          {textRuns.map((r, i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                left: r.left,
                top: r.top,
                fontSize: r.fontSize,
                lineHeight: 1,
                color: 'transparent',
                whiteSpace: 'pre',
                cursor: 'text',
              }}
            >
              {r.str}
            </span>
          ))}
        </div>
      )}

      {/* Live Area Crop Rubberband */}
      {cropMode && (
        <div
          onMouseUp={handleCropUp}
          style={{ position: 'absolute', inset: 0, zIndex: 8 }}
        >
          {cropBox && (
            <div
              style={{
                position: 'absolute',
                left: Math.min(cropBox.sx, cropBox.cx),
                top: Math.min(cropBox.sy, cropBox.cy),
                width: Math.abs(cropBox.cx - cropBox.sx),
                height: Math.abs(cropBox.cy - cropBox.sy),
                border: '2px dashed var(--rs-accent, #2563EB)',
                background: 'rgba(37, 99, 235, 0.12)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
      )}

      {/* Subtle Page Number Footer */}
      <span
        className="rs-num"
        style={{
          position: 'absolute',
          right: 10,
          bottom: 6,
          fontSize: 10.5,
          color: '#888',
          pointerEvents: 'none',
          zIndex: 5,
        }}
      >
        P.{pageNumber}
      </span>
    </div>
  )
}

export interface PdfReaderEngineProps {
  uiStore: ReadingSpaceUiStore
  archive: ArchiveItem
  notePath: string
  title: string
  highlights: OptimizedHighlight[]
  lookupMarks?: LookupMarkRecord[]
  showToc: boolean
  focusQuote?: string | null
  onReloadDoc: () => Promise<void>
  onReloadOverview: () => Promise<void>
  onExtractedBookText?: (text: string) => void
  onInsertReference?: (text: string) => void
  onSelectExistingHighlight?: (hl: OptimizedHighlight, forceExpandSidebar?: boolean) => void
  onAutoCaptureSelection?: (input: {
    selectedText: string
    pageNumber?: number
    meta?: HighlightAnchorMeta
    sectionPath?: string[]
  }) => Promise<OptimizedHighlight | null>
}

export function PdfReaderEngine({
  uiStore,
  archive,
  notePath,
  title,
  highlights,
  lookupMarks = [],
  showToc,
  onReloadDoc,
  onReloadOverview,
  onExtractedBookText,
  onInsertReference,
  onSelectExistingHighlight,
  onAutoCaptureSelection,
}: PdfReaderEngineProps) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [pdfDoc, setPdfDoc] = useState<PdfJsDocumentProxy | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [currentPage, setCurrentPage] = useState<number>(archive.lastLocation?.pageNumber ?? 1)
  const [pageInput, setPageInput] = useState(String(archive.lastLocation?.pageNumber ?? 1))
  const [scale, setScale] = useState(1.18)
  const [cropMode, setCropMode] = useState(false)
  const [outline, setOutline] = useState<Array<{ title: string; page: number; level: number; path: string[] }>>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const loadedArchiveId = useRef<string>()
  const appliedPageTarget = useRef<typeof ui.readerPageTarget>(null)
  const pageTextsRef = useRef<Map<number, string>>(new Map())
  const onExtractedBookTextRef = useRef(onExtractedBookText)
  onExtractedBookTextRef.current = onExtractedBookText

  const [toolbarState, setToolbarState] = useState<{
    mode: 'create' | 'edit'
    rect: RectLike
    selectedText: string
    pageContext?: string
    pageNumber?: number
    meta?: HighlightAnchorMeta
    existingHighlight?: OptimizedHighlight | null
    existingLookupMark?: LookupMarkRecord | null
  } | null>(null)
  const toolbarStateRef = useRef(toolbarState)
  toolbarStateRef.current = toolbarState
  const programmaticRelocateUntilRef = useRef(0)

  const lookupMarksByPage = useMemo(() => {
    const map = new Map<number, LookupMarkRecord[]>()
    for (const m of lookupMarks) {
      const p = m.pageNumber ?? 1
      const arr = map.get(p) ?? []
      arr.push(m)
      map.set(p, arr)
    }
    return map
  }, [lookupMarks])

  const relocatePdfToolbarAnchor = useCallback((allowAutoFollow: boolean) => {
    const tb = toolbarStateRef.current
    const sc = scrollRef.current
    if (!tb || !sc) return
    const esc = (raw: string) =>
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(raw)
        : raw.replace(/(["\\])/g, '\\$1')

    let targetEl: HTMLElement | null = null
    if (tb.existingHighlight?.id) {
      targetEl = sc.querySelector<HTMLElement>(`[data-rs-hl-id="${esc(tb.existingHighlight.id)}"]`)
    }
    if (!targetEl && tb.existingLookupMark?.id) {
      targetEl = sc.querySelector<HTMLElement>(`[data-rs-lookup-id="${esc(tb.existingLookupMark.id)}"]`)
    }

    let rect: DOMRect | null = null
    if (targetEl) {
      rect = targetEl.getBoundingClientRect()
    } else if (typeof window !== 'undefined') {
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0)
        if (sc.contains(range.commonAncestorContainer)) {
          rect = range.getBoundingClientRect()
        }
      }
    }
    if (!rect || (rect.width <= 0.5 && rect.height <= 0.5)) return

    const scRect = sc.getBoundingClientRect()
    const outOfView = rect.bottom <= scRect.top + 8 || rect.top >= scRect.bottom - 8
    if (outOfView) {
      if (allowAutoFollow && targetEl) {
        programmaticRelocateUntilRef.current = Date.now() + 450
        targetEl.scrollIntoView({ behavior: 'auto', block: 'center' })
        requestAnimationFrame(() => {
          const after = targetEl?.getBoundingClientRect()
          if (after && (after.width > 0.5 || after.height > 0.5)) {
            setToolbarState((prev) => (prev ? { ...prev, rect: after } : null))
          }
        })
        return
      }
      setToolbarState(null)
      return
    }

    setToolbarState((prev) => {
      if (!prev) return null
      if (
        Math.abs(prev.rect.left - rect!.left) < 0.5 &&
        Math.abs(prev.rect.top - rect!.top) < 0.5 &&
        Math.abs(prev.rect.width - rect!.width) < 0.5 &&
        Math.abs(prev.rect.height - rect!.height) < 0.5
      ) {
        return prev
      }
      return { ...prev, rect: rect! }
    })
  }, [])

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

  useEffect(() => {
    const sc = scrollRef.current
    if (!sc) return
    let rafId = 0
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    const onResize = () => {
      if (!toolbarStateRef.current) return
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => relocatePdfToolbarAnchor(true))
      if (settleTimer) clearTimeout(settleTimer)
      settleTimer = setTimeout(() => relocatePdfToolbarAnchor(true), 240)
    }
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(onResize)
    ro.observe(sc)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(rafId)
      if (settleTimer) clearTimeout(settleTimer)
    }
  }, [relocatePdfToolbarAnchor])

  useEffect(() => {
    if (!toolbarStateRef.current) return
    const rafId = requestAnimationFrame(() => relocatePdfToolbarAnchor(true))
    const timer = setTimeout(() => relocatePdfToolbarAnchor(true), 220)
    return () => {
      cancelAnimationFrame(rafId)
      clearTimeout(timer)
    }
  }, [scale, showToc, relocatePdfToolbarAnchor])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    setPdfDoc(null)

    void (async () => {
      try {
        const pdfjs = await loadPdfJsRuntime()
        const url = resolveRawFileUrl(archive.id)
        let doc: PdfJsDocumentProxy
        // Under Electron custom protocol `dsh-app://`, load binary ArrayBuffer directly via `fetch`
        // so custom-scheme Range header translation differences never stall PDF opening!
        const isCustomProtocol = typeof location !== 'undefined' && location.protocol !== 'http:' && location.protocol !== 'https:'
        if (isCustomProtocol) {
          const fileRes = await fetch(url)
          if (!fileRes.ok) {
            throw new Error(translate(getResolvedLocale(), 'reader.pdf.fileLoadHttpError', { status: fileRes.status }))
          }
          const buf = await fileRes.arrayBuffer()
          doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise
        } else {
          try {
            doc = await pdfjs.getDocument({ url, rangeChunkSize: 65536 }).promise
          } catch {
            const fileRes = await fetch(url)
            if (!fileRes.ok) {
              throw new Error(translate(getResolvedLocale(), 'reader.pdf.fileLoadHttpError', { status: fileRes.status }))
            }
            const buf = await fileRes.arrayBuffer()
            doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise
          }
        }
        if (cancelled) return
        loadedArchiveId.current = archive.id
        setPdfDoc(doc)
        setNumPages(doc.numPages)

        const rawOutline = await doc.getOutline().catch(() => null)
        if (!cancelled && rawOutline?.length) {
          const parsed: Array<{ title: string; page: number; level: number; path: string[] }> = []
          const walkOutline = async (
            nodes: Array<{ title: string; dest: unknown; items?: unknown[] }>,
            ancestors: string[],
            depth: number,
          ) => {
            if (depth > 4 || parsed.length >= 160) return
            for (const item of nodes) {
              if (parsed.length >= 160) break
              const cleanTitle = String(item.title || '').replace(/\s+/g, ' ').trim()
              if (!cleanTitle) continue
              let pNum = 1
              try {
                const dest =
                  typeof item.dest === 'string'
                    ? await doc.getDestination(item.dest)
                    : (item.dest as unknown[])
                if (Array.isArray(dest) && dest[0]) {
                  pNum = (await doc.getPageIndex(dest[0])) + 1
                }
              } catch {
                /* ignore */
              }
              const nextPath = [...ancestors, cleanTitle]
              parsed.push({ title: cleanTitle, page: pNum, level: depth, path: nextPath })
              if (Array.isArray(item.items) && item.items.length > 0) {
                await walkOutline(
                  item.items as Array<{ title: string; dest: unknown; items?: unknown[] }>,
                  nextPath,
                  depth + 1,
                )
              }
            }
          }
          await walkOutline(rawOutline, [], 0)
          if (!cancelled) setOutline(parsed)
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err))
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [archive.id])

  useEffect(() => {
    const target = ui.readerPageTarget
    const scroll = scrollRef.current
    if (!target || target === appliedPageTarget.current || !scroll || !pdfDoc || numPages < 1 ||
      target.archiveId !== archive.id || loadedArchiveId.current !== archive.id) return
    const page = Math.min(numPages, target.pageNumber)
    const pageEl = scroll.querySelector<HTMLElement>(`[data-pdf-page="${page}"]`)
    if (!pageEl) return
    appliedPageTarget.current = target
    setCurrentPage(page)
    setPageInput(String(page))
    scroll.scrollTop += pageEl.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 18
  }, [archive.id, numPages, pdfDoc, ui.readerPageTarget])

  const jumpToPage = useCallback(
    (p: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, p))
      setCurrentPage(clamped)
      setPageInput(String(clamped))
      const pageEl = scrollRef.current?.querySelector<HTMLElement>(`[data-pdf-page="${clamped}"]`)
      pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      void rsApi.updateProgress(archive.id, {
        progress: Math.round((clamped / Math.max(1, numPages)) * 100),
        lastLocation: { ...archive.lastLocation, pageNumber: clamped },
      })
    },
    [archive, numPages],
  )

  const handlePageTextExtracted = useCallback((pageNum: number, text: string) => {
    pageTextsRef.current.set(pageNum, text)
    if (onExtractedBookTextRef.current && pageTextsRef.current.size <= 15) {
      const combined = Array.from(pageTextsRef.current.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, t]) => t)
        .join('\n\n')
      onExtractedBookTextRef.current(combined)
    }
  }, [])

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, OptimizedHighlight[]>()
    for (const h of highlights) {
      const p = h.pageNumber ?? h.meta?.pageStart ?? h.meta?.normRects?.[0]?.page ?? 1
      const arr = map.get(p) ?? []
      arr.push(h)
      map.set(p, arr)
    }
    return map
  }, [highlights])

  return (
    <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
      {showToc && outline.length > 0 && (
        <aside
          className="rs-card rs-scroll"
          style={{
            width: 220,
            padding: '12px 10px',
            overflowY: 'auto',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-3)', padding: '0 6px 6px' }}>
            {t('reader.pdf.outlineHeading')}
          </div>
          {outline.map((o, i) => (
            <button
              key={i}
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('reader.pdf.outlineItemAria', { title: o.title, page: o.page })}
              title={`${o.title} (P.${o.page})`}
              onClick={() => jumpToPage(o.page)}
              style={{
                justifyContent: 'space-between',
                fontSize: 12,
                textAlign: 'left',
                paddingLeft: 8 + Math.min(3, o.level) * 10,
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
                iconStyle={ui.iconStyle}
                icon="fileText"
                label={o.title}
                size={11.5}
              />
              <span className="rs-num" style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
                {o.page}
              </span>
            </button>
          ))}
        </aside>
      )}

      <div
        className="rs-card"
        style={{
          flex: 1,
          minWidth: 0,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* PDF Controls Sub-Bar */}
        <div
          style={{
            padding: '7px 14px',
            borderBottom: '1px solid var(--rs-border)',
            background: 'var(--rs-surface-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={currentPage <= 1}
              aria-label={t('reader.engine.prevPage')}
              title={t('reader.engine.prevPage')}
              onClick={() => jumpToPage(currentPage - 1)}
              style={{ padding: '3px 7px' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="chevronLeft"
                label={t('reader.engine.prevPageShort')}
                size={11.5}
              />
            </button>
            <input
              type="text"
              className="rs-input rs-num"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') jumpToPage(Number(pageInput) || 1)
              }}
              style={{ width: 46, textAlign: 'center', padding: '3px 6px', fontSize: 12 }}
            />
            <span className="rs-num" style={{ color: 'var(--rs-ink-3)' }}>
              {t('reader.pdf.totalPages', { total: numPages || '…' })}
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={currentPage >= numPages}
              aria-label={t('reader.engine.nextPage')}
              title={t('reader.engine.nextPage')}
              onClick={() => jumpToPage(currentPage + 1)}
              style={{ padding: '3px 7px' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="chevronRight"
                label={t('reader.engine.nextPageShort')}
                size={11.5}
                iconPosition="right"
              />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={cropMode ? 'true' : 'false'}
              aria-label={cropMode ? t('reader.pdf.cropExit') : t('reader.pdf.cropAreaAria')}
              onClick={() => setCropMode((v) => !v)}
              title={t('reader.pdf.cropAreaTitle')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="crop"
                label={cropMode ? t('reader.pdf.cropExit') : t('reader.pdf.cropAreaLabel')}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              data-rs-keep-selection-toolbar="true"
              aria-label={t('reader.pdf.zoomOutAria')}
              title={t('reader.pdf.zoomOutAria')}
              onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.15).toFixed(2))))}
              style={{ padding: '4px 6px', fontSize: 11 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomOut" label={t('reader.pdf.zoomOutShort')} size={13} />
            </button>
            <span className="rs-num" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center' }}>
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              data-rs-keep-selection-toolbar="true"
              aria-label={t('reader.pdf.zoomInAria')}
              title={t('reader.pdf.zoomInAria')}
              onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
              style={{ padding: '4px 6px', fontSize: 11 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomIn" label={t('reader.pdf.zoomInShort')} size={13} />
            </button>
          </div>
        </div>

        {/* Scrollable Virtualized PDF Pages */}
        <div
          ref={scrollRef}
          className="rs-scroll"
          onScroll={() => {
            if (!toolbarStateRef.current) return
            const isProgrammatic = Date.now() < programmaticRelocateUntilRef.current
            relocatePdfToolbarAnchor(isProgrammatic)
          }}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '18px 20px 40px',
            background: 'var(--rs-canvas)',
          }}
        >
          {loadError ? (
            <div style={{ padding: 24, color: 'var(--rs-danger)', fontSize: 13 }}>
              {t('reader.pdf.loadFailed', { error: loadError })}
            </div>
          ) : !pdfDoc ? (
            <div style={{ padding: 24, color: 'var(--rs-ink-3)', fontSize: 13 }}>
              {t('reader.pdf.loadingStream')}
            </div>
          ) : (
            Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => (
              <PdfPageSurface
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                scale={scale}
                pageHighlights={highlightsByPage.get(pageNum) ?? []}
                pageLookupMarks={lookupMarksByPage.get(pageNum) ?? []}
                cropMode={cropMode}
                onPageTextExtracted={handlePageTextExtracted}
                onSelectHighlight={(hl, rect, overlapLookup) => {
                  setToolbarState({
                    mode: 'edit',
                    rect,
                    selectedText: hl.content,
                    pageNumber: pageNum,
                    existingHighlight: hl,
                    existingLookupMark: overlapLookup ?? null,
                  })
                  onSelectExistingHighlight?.(hl, false)
                }}
                onSelectLookupMark={(mark, rect, overlapHl) => {
                  setToolbarState({
                    mode: 'edit',
                    rect,
                    selectedText: overlapHl?.content || mark.term,
                    pageContext: mark.sentence,
                    pageNumber: pageNum,
                    existingHighlight: overlapHl ?? null,
                    existingLookupMark: mark,
                  })
                  if (overlapHl) {
                    onSelectExistingHighlight?.(overlapHl, false)
                  }
                  uiStore.openQuickQuery({
                    selectedText: mark.term,
                    context: mark.sentence,
                    bookTitle: title,
                    location: t('reader.pdf.pdfPageLocation', { page: pageNum }),
                    archiveId: archive.id,
                    filePath: notePath,
                    existingLookupMarkId: mark.id,
                  })
                }}
                onTextSelectedOnPage={(pNum, selected, fullPageText, normRects, clientRect) => {
                  const meta: HighlightAnchorMeta = {
                    type: 'pdf',
                    exact: selected,
                    pageStart: pNum,
                    pageEnd: pNum,
                    normRects,
                  }
                  const activeOutline = [...outline].reverse().find((o) => o.page <= pNum)
                  const sectionPath = activeOutline?.path?.length
                    ? activeOutline.path
                    : [t('reader.pdf.pageNumber', { page: pNum })]
                  setToolbarState({
                    mode: 'create',
                    rect: clientRect,
                    selectedText: selected,
                    pageContext: fullPageText.slice(0, 600),
                    pageNumber: pNum,
                    meta,
                  })
                  uiStore.notifySelectionChangedForPinnedQuery({
                    selectedText: selected,
                    context: fullPageText.slice(0, 500),
                    bookTitle: title,
                    location: t('reader.pdf.pageNumber', { page: pNum }),
                    archiveId: archive.id,
                    filePath: notePath,
                    meta,
                  })
                  if (ui.readerAutoMindEnabled && onAutoCaptureSelection) {
                    void onAutoCaptureSelection({
                      selectedText: selected,
                      pageNumber: pNum,
                      meta,
                      sectionPath,
                    }).then((createdHl) => {
                      if (!createdHl) return
                      setToolbarState((prev) =>
                        prev && prev.selectedText === selected
                          ? { ...prev, mode: 'edit', existingHighlight: createdHl }
                          : prev,
                      )
                    })
                  }
                }}
                onAreaCropped={(pNum, normRect, cropDataUrl, clientRect) => {
                  setCropMode(false)
                  const cropLabel = t('reader.pdf.cropExcerptLabel', { page: pNum })
                  const activeOutline = [...outline].reverse().find((o) => o.page <= pNum)
                  const sectionPath = activeOutline?.path?.length
                    ? activeOutline.path
                    : [t('reader.pdf.pageNumber', { page: pNum })]
                  const meta: HighlightAnchorMeta = {
                    type: 'pdf',
                    pageStart: pNum,
                    pageEnd: pNum,
                    normRects: [normRect],
                    cropImageDataUrl: cropDataUrl,
                  }
                  setToolbarState({
                    mode: 'create',
                    rect: clientRect,
                    selectedText: cropLabel,
                    pageContext: pageTextsRef.current.get(pNum)?.slice(0, 500),
                    pageNumber: pNum,
                    meta,
                  })
                  if (ui.readerAutoMindEnabled && onAutoCaptureSelection) {
                    void onAutoCaptureSelection({
                      selectedText: cropLabel,
                      pageNumber: pNum,
                      meta,
                      sectionPath,
                    }).then((createdHl) => {
                      if (!createdHl) return
                      setToolbarState((prev) =>
                        prev && prev.selectedText === cropLabel
                          ? { ...prev, mode: 'edit', existingHighlight: createdHl }
                          : prev,
                      )
                    })
                  }
                }}
              />
            ))
          )}
        </div>
      </div>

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
            cardTitle: toolbarState.selectedText.slice(0, 28),
            content: toolbarState.selectedText,
            style,
            color,
            pageNumber: toolbarState.pageNumber,
            meta: toolbarState.meta,
            tags: [colorLabel],
          })
          window.getSelection()?.removeAllRanges()
          setToolbarState(null)
          uiStore.showToast(
            t('reader.pdf.createdHighlightToast', {
              page: toolbarState.pageNumber ?? 1,
              style: styleText,
            }),
          )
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
              pageNumber: hl.pageNumber,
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
            context: toolbarState.pageContext,
            bookTitle: title,
            location: t('reader.pdf.pdfPageLocation', { page: toolbarState.pageNumber ?? 1 }),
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
              cardTitle: toolbarState.selectedText.slice(0, 28),
              content: toolbarState.selectedText,
              style: 'highlight',
              color: 'yellow',
              pageNumber: toolbarState.pageNumber,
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
          const pageNo = toolbarState?.pageNumber ?? currentPage
          const imgMd = toolbarState?.meta?.cropImageDataUrl
            ? `\n\n![${t('reader.pdf.cropImageAlt')}](${toolbarState.meta.cropImageDataUrl})`
            : ''
          const { archive: clipped } = await rsApi.createArchive({
            title: t('reader.pdf.clipTitle', { title: title.slice(0, 16), page: pageNo }),
            author: archive.author || title,
            itemType: 'article',
            content: t('reader.pdf.clipQuote', { title, page: pageNo, text, imageMd: imgMd }),
            tags: [t('reader.pdf.clipTag')],
          })
          setToolbarState(null)
          await onReloadOverview()
          uiStore.showToast(t('reader.engine.clippedToast', { title: clipped.title }))
        }}
        onAddToSynapse={async (text) => {
          await rsApi.upsertSynapse({
            title: t('reader.pdf.synapseTitle', { title, page: toolbarState?.pageNumber ?? 1 }),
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
            id: `pdf-sel:${Date.now()}`,
            title: t('reader.pdf.speakExcerptTitle', { snippet: text.slice(0, 16) }),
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
