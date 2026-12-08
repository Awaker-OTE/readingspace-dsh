import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import type { AnnotationStyle, HighlightColor, LookupMarkRecord, OptimizedHighlight } from '../../core/types.ts'
import { useI18n } from '../../i18n/index.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import {
  DEFAULT_HIGHLIGHT_PALETTE,
  resolveColorToken,
  resolveSwatchDisplayColor,
} from '../spaces/shared-styles.ts'
import type { ReadingSpaceUiStore } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'

export interface RectLike {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface SelectionToolbarProps {
  uiStore: ReadingSpaceUiStore
  mode: 'create' | 'edit'
  /** Default `'above'` inside Reader; `'below'` in DSH Chat so native bar (above) and ours never collide */
  preferPlacement?: 'above' | 'below'
  /** When true, scans live DOM for DSH's native floating selection bar and dodges any overlap */
  avoidNativeSelectionBar?: boolean
  anchorRect: RectLike | null
  selectedText: string
  existingHighlight?: OptimizedHighlight | null
  existingLookupMark?: LookupMarkRecord | null
  onCreateHighlight: (color: HighlightColor, style: AnnotationStyle) => Promise<void> | void
  onUpdateHighlight?: (
    hl: OptimizedHighlight,
    patch: { color?: HighlightColor; style?: AnnotationStyle; comment?: string },
  ) => Promise<void> | void
  onDeleteHighlight?: (hl: OptimizedHighlight) => Promise<void> | void
  onDeleteLookupMark?: (mark: LookupMarkRecord) => Promise<void> | void
  onDeleteBoth?: (hl: OptimizedHighlight, mark: LookupMarkRecord) => Promise<void> | void
  onQuickQuery: (preset?: { templateId?: string; engine?: 'fast-llm' | 'dsh-agent' }) => void
  onAttachMindMap: (existingHl?: OptimizedHighlight | null) => Promise<void> | void
  onAddToSynapse: (text: string) => Promise<void> | void
  onClipSelection?: (text: string) => Promise<void> | void
  onSpeakText: (text: string) => void
  onInsertReference?: (text: string) => void
  onRevealInSidebar?: (hl: OptimizedHighlight) => void
  onClose: () => void
}

function findNativeSelectionPopupRects(anchor: RectLike): DOMRect[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return []
  const out: DOMRect[] = []
  const candidates = document.querySelectorAll<HTMLElement>(
    '[data-text-interaction-surface], [role="toolbar"], [class*="selection"], [class*="popover"], [class*="floating"], div[style*="position: absolute"], div[style*="position: fixed"]',
  )
  for (const el of candidates) {
    if (el.closest('.rs-root, [data-rs-ignore-anchor="true"]')) continue
    const st = window.getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue
    if (st.position !== 'absolute' && st.position !== 'fixed') continue
    const r = el.getBoundingClientRect()
    if (r.width < 36 || r.width > 640 || r.height < 22 || r.height > 110) continue
    const vertDist =
      r.bottom < anchor.top
        ? anchor.top - r.bottom
        : r.top > anchor.bottom
          ? r.top - anchor.bottom
          : 0
    const horizDist =
      r.right < anchor.left
        ? anchor.left - r.right
        : r.left > anchor.right
          ? r.left - anchor.right
          : 0
    if (vertDist <= 110 && horizDist <= 220) {
      out.push(r)
    }
  }
  return out
}

function rectsOverlap(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
  pad = 6,
): boolean {
  return !(
    a.right + pad < b.left ||
    a.left - pad > b.right ||
    a.bottom + pad < b.top ||
    a.top - pad > b.bottom
  )
}

export function SelectionToolbar({
  uiStore,
  mode,
  preferPlacement = 'above',
  avoidNativeSelectionBar = false,
  anchorRect,
  selectedText,
  existingHighlight,
  existingLookupMark,
  onCreateHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onDeleteLookupMark,
  onDeleteBoth,
  onQuickQuery,
  onAttachMindMap,
  onAddToSynapse,
  onClipSelection,
  onSpeakText,
  onInsertReference,
  onRevealInSidebar,
  onClose,
}: SelectionToolbarProps) {
  ensureRsThemeStyles()
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)

  const [activeStyle, setActiveStyle] = useState<AnnotationStyle>(
    existingHighlight?.style ?? 'highlight',
  )
  const [activeColor, setActiveColor] = useState<HighlightColor>(
    (existingHighlight?.color as HighlightColor) ?? 'yellow',
  )
  const [commentOpen, setCommentOpen] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const [deleteAllMenuOpen, setDeleteAllMenuOpen] = useState(false)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; placement: 'above' | 'below' }>({
    left: -9999,
    top: -9999,
    placement: preferPlacement,
  })

  useEffect(() => {
    if (existingHighlight) {
      setActiveStyle(existingHighlight.style ?? 'highlight')
      setActiveColor((existingHighlight.color as HighlightColor) ?? 'yellow')
    }
    setCommentOpen(false)
    setCommentDraft('')
    setDeleteAllMenuOpen(false)
  }, [existingHighlight, existingLookupMark, mode, selectedText])

  const computePosition = useCallback(() => {
    if (!anchorRect || typeof window === 'undefined') return
    const el = pillRef.current
    const pillW = el?.offsetWidth || 450
    const pillH = el?.offsetHeight || 42
    const vw = window.innerWidth
    const vh = window.innerHeight

    const centerX = anchorRect.left + anchorRect.width / 2
    const clampedLeft = Math.max(10, Math.min(vw - pillW - 10, Math.round(centerX - pillW / 2)))

    const aboveTop = Math.round(anchorRect.top - pillH - 10)
    const belowTop = Math.round(anchorRect.bottom + 10)

    let top: number
    let placement: 'above' | 'below'

    if (preferPlacement === 'below') {
      if (belowTop + pillH <= vh - 10) {
        top = belowTop
        placement = 'below'
      } else {
        top = Math.max(10, aboveTop)
        placement = 'above'
      }
    } else {
      if (aboveTop >= 54) {
        top = aboveTop
        placement = 'above'
      } else {
        top = Math.min(vh - pillH - 10, belowTop)
        placement = 'below'
      }
    }

    if (avoidNativeSelectionBar) {
      const nativeRects = findNativeSelectionPopupRects(anchorRect)
      for (const nr of nativeRects) {
        const candidate = { left: clampedLeft, top, right: clampedLeft + pillW, bottom: top + pillH }
        if (rectsOverlap(candidate, nr, 6)) {
          const dodgeBelow = Math.round(Math.max(anchorRect.bottom, nr.bottom) + 8)
          const dodgeAbove = Math.round(Math.min(anchorRect.top, nr.top) - pillH - 8)
          if (dodgeBelow + pillH <= vh - 10) {
            top = dodgeBelow
            placement = 'below'
          } else if (dodgeAbove >= 10) {
            top = dodgeAbove
            placement = 'above'
          }
        }
      }
    }

    setPos({ left: clampedLeft, top: Math.max(10, Math.min(top, vh - pillH - 10)), placement })
  }, [anchorRect, preferPlacement, avoidNativeSelectionBar])

  useLayoutEffect(() => {
    if (!anchorRect || !pillRef.current) return
    computePosition()
    const observer = new ResizeObserver(computePosition)
    observer.observe(pillRef.current)
    window.addEventListener('resize', computePosition)
    const timer = avoidNativeSelectionBar ? setTimeout(computePosition, 50) : undefined
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', computePosition)
      clearTimeout(timer)
    }
  }, [computePosition, avoidNativeSelectionBar, anchorRect, mode, commentOpen, selectedText])

  useEffect(() => {
    if (!anchorRect || typeof document === 'undefined') return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const handlePointerDown = (e: PointerEvent | MouseEvent) => {
      const targetEl = e.target as HTMLElement | null
      if (pillRef.current && targetEl && pillRef.current.contains(targetEl)) return
      if (targetEl?.closest?.('[data-rs-keep-selection-toolbar="true"]')) return
      onClose()
    }
    const handleSelectionChange = () => {
      if (mode !== 'create' || commentOpen) return
      const activeEl = document.activeElement
      if (activeEl && pillRef.current?.contains(activeEl)) return
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKey)
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('mousedown', handlePointerDown, true)
    document.addEventListener('selectionchange', handleSelectionChange)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('mousedown', handlePointerDown, true)
      document.removeEventListener('selectionchange', handleSelectionChange)
    }
  }, [anchorRect, mode, commentOpen, onClose])

  if (!anchorRect || typeof document === 'undefined') return null
  const effectiveText = (existingHighlight?.content || existingLookupMark?.term || selectedText || '').trim()
  if (!effectiveText) return null
  const hasDeletableHighlight = Boolean(existingHighlight && onDeleteHighlight)
  const hasDeletableLookup = Boolean(existingLookupMark && onDeleteLookupMark)
  const hasBothDeletable = hasDeletableHighlight && hasDeletableLookup

  const handleDeleteAllOverlap = async () => {
    setDeleteAllMenuOpen(false)
    if (!existingHighlight || !existingLookupMark) return
    if (onDeleteBoth) {
      await onDeleteBoth(existingHighlight, existingLookupMark)
    } else {
      await onDeleteHighlight?.(existingHighlight)
      await onDeleteLookupMark?.(existingLookupMark)
    }
  }

  const handleColorDotClick = async (color: HighlightColor) => {
    setActiveColor(color)
    if (mode === 'edit' && existingHighlight && onUpdateHighlight) {
      await onUpdateHighlight(existingHighlight, { color })
    } else {
      await onCreateHighlight(color, activeStyle)
    }
  }

  const handleStyleClick = async (style: AnnotationStyle) => {
    setActiveStyle(style)
    if (mode === 'edit' && existingHighlight && onUpdateHighlight) {
      await onUpdateHighlight(existingHighlight, { style })
    } else {
      await onCreateHighlight(activeColor, style)
    }
  }

  const handleSaveInlineComment = async () => {
    if (!commentDraft.trim()) return
    if (mode === 'edit' && existingHighlight && onUpdateHighlight) {
      await onUpdateHighlight(existingHighlight, { comment: commentDraft.trim() })
      setCommentOpen(false)
      setCommentDraft('')
    }
  }

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(effectiveText)
      uiStore.showToast(t('reader.selection.copiedToast'))
    }
    onClose()
  }

  const rows = ui.selectionToolbarRows === 'auto'
    ? ui.buttonDisplayMode === 'icon' ? 1 : 3
    : ui.selectionToolbarRows

  const maxSwatchChars = locale === 'zh-CN' ? 4 : locale === 'ja' ? 6 : 16

  return createPortal(
    <div
      className="rs-root rs-controls-compact rs-mini-panel-card"
      role="toolbar"
      aria-label={t('reader.selection.toolbarAria')}
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={resolvedScheme}
      data-rs-ignore-anchor="true"
      data-rs-selection-toolbar="true"
      ref={pillRef}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault()
        }
        e.stopPropagation()
      }}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        zIndex: 10200,
        background: 'var(--rs-header-bg, rgba(255,255,255,0.94))',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        border: '1px solid var(--rs-border-strong)',
        borderRadius: 12,
        boxShadow: 'var(--rs-shadow-pop, 0 14px 36px rgba(0,0,0,0.18))',
        padding: '6px 9px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        maxHeight: 'calc(100dvh - 20px)',
        overflowY: deleteAllMenuOpen ? 'visible' : 'auto',
        width: 'max-content',
        boxSizing: 'border-box',
        maxWidth: rows === 1 ? 'calc(100vw - 20px)' : 'min(480px, calc(100vw - 20px))',
        userSelect: 'none',
        transition: 'left 130ms ease-out, top 130ms ease-out',
      }}
    >
      <div className="rs-selection-layout">
        <div className="rs-selection-tools" data-rows={rows}>
          <div className="rs-selection-row">
            {/* 1-Click Extensible Semantic Color Dots (Base 5 + Custom Palette, respects 3-state ButtonDisplayMode) */}
            {isToolbarItemVisible(ui, 'selection-toolbar', 'palette') && (
              <div className="rs-selection-palette" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '0 3px' }}>
                {(ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE).map((item) => {
                  const c = item.id
                  const selected = activeColor === c
                  const cTok = resolveColorToken(c, ui.colorLabels)
                  const swatchLabel = resolveHighlightColorLabel(c, item.label || cTok.label, locale)
                  const swatchDisplay =
                    swatchLabel.length > maxSwatchChars
                      ? `${swatchLabel.slice(0, maxSwatchChars - 1).trimEnd()}…`
                      : swatchLabel
                  const swatchHint =
                    mode === 'edit'
                      ? t('reader.selection.colorSwitchTitle', { label: swatchLabel })
                      : t('reader.selection.colorCreateTitle', { label: swatchLabel })
                  const showDot = ui.buttonDisplayMode !== 'text'
                  const showText = ui.buttonDisplayMode !== 'icon'
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-label={swatchHint}
                      title={swatchHint}
                      onClick={() => void handleColorDotClick(c)}
                      style={
                        ui.buttonDisplayMode === 'icon'
                          ? {
                              width: 15,
                              height: 15,
                              padding: 0,
                              borderRadius: '50%',
                              border: 'none',
                              background: resolveSwatchDisplayColor(c, item.hex),
                              cursor: 'pointer',
                              boxShadow: selected
                                ? '0 0 0 2px var(--rs-surface), 0 0 0 3.5px var(--rs-ink-1)'
                                : 'inset 0 0 0 1px rgba(0,0,0,0.12)',
                              transition: 'transform 110ms ease',
                            }
                          : {
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 6px',
                              borderRadius: 999,
                              border: selected ? '1px solid var(--rs-ink-1)' : '1px solid var(--rs-border)',
                              background: selected ? 'var(--rs-surface-hover)' : 'var(--rs-surface-subtle)',
                              color: 'var(--rs-ink-1)',
                              fontSize: 10.5,
                              fontWeight: selected ? 600 : 500,
                              cursor: 'pointer',
                            }
                      }
                    >
                      {showDot && (
                        <span
                          aria-hidden="true"
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: '50%',
                            background: resolveSwatchDisplayColor(c, item.hex),
                            display: 'inline-block',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      {showText && <span>{swatchDisplay}</span>}
                    </button>
                  )
                })}
              </div>
            )}

            {/* 3 Annotation Style Pills */}
            {isToolbarItemVisible(ui, 'selection-toolbar', 'styles') &&
              (
                [
                  ['highlight', 'highlighter', t('reader.style.highlightShort')],
                  ['underline', 'underline', t('reader.style.underlineShort')],
                  ['wavy', 'wavy', t('reader.style.wavyShort')],
                ] as const
              ).map(([st, icon, label]) => (
                <button
                  key={st}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={activeStyle === st ? 'true' : 'false'}
                  aria-label={label}
                  title={
                    mode === 'edit' && existingHighlight
                      ? t('reader.selection.styleSwitchTitle', { label })
                      : t('reader.selection.styleCreateTitle', { label })
                  }
                  onClick={() => void handleStyleClick(st)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={icon} label={label} size={12} />
                </button>
              ))}

            {(hasDeletableHighlight || hasDeletableLookup) && (
              <div
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                  marginLeft: 3,
                  paddingLeft: 5,
                  borderLeft: '1px solid var(--rs-border)',
                }}
              >
                {hasDeletableHighlight && existingHighlight && onDeleteHighlight && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('reader.selection.deleteHighlightAria')}
                    title={
                      hasBothDeletable
                        ? t('reader.selection.deleteHighlightKeepLookupTitle')
                        : t('reader.selection.deleteHighlightTitle')
                    }
                    onClick={() => {
                      setDeleteAllMenuOpen(false)
                      void onDeleteHighlight(existingHighlight)
                    }}
                    style={{ padding: '4px 6px', fontSize: 11.5, color: 'var(--rs-danger)' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="highlighterSlash"
                      label={t('reader.selection.deleteHighlightShort')}
                      size={13}
                    />
                  </button>
                )}

                {hasDeletableLookup && existingLookupMark && onDeleteLookupMark && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('reader.selection.deleteLookupAria')}
                    title={
                      hasBothDeletable
                        ? t('reader.selection.deleteLookupKeepHighlightTitle')
                        : t('reader.selection.deleteLookupTitle')
                    }
                    onClick={() => {
                      setDeleteAllMenuOpen(false)
                      void onDeleteLookupMark(existingLookupMark)
                    }}
                    style={{ padding: '4px 6px', fontSize: 11.5, color: 'var(--rs-accent)' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="dictBookDelete"
                      label={t('reader.selection.deleteLookupShort')}
                      size={13.5}
                    />
                  </button>
                )}

                {hasBothDeletable && existingHighlight && existingLookupMark && (
                  <>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('reader.selection.moreDeleteAria')}
                      aria-expanded={deleteAllMenuOpen}
                      title={t('reader.selection.moreDeleteTitle')}
                      onClick={() => setDeleteAllMenuOpen((v) => !v)}
                      style={{
                        padding: '4px 3px',
                        minWidth: 18,
                        fontSize: 11,
                        color: deleteAllMenuOpen ? 'var(--rs-danger)' : 'var(--rs-ink-2)',
                      }}
                    >
                      <RsIcon name="chevronDown" mode={ui.iconStyle} size={11.5} />
                    </button>

                    {deleteAllMenuOpen && (
                      <div
                        role="menu"
                        aria-label={t('reader.selection.overlapDeleteMenuAria')}
                        style={{
                          position: 'absolute',
                          top: 'calc(100% + 6px)',
                          right: 0,
                          minWidth: 214,
                          padding: 6,
                          borderRadius: 10,
                          background: 'var(--rs-surface)',
                          border: '1px solid var(--rs-border-strong)',
                          boxShadow: 'var(--rs-shadow-pop, 0 12px 30px rgba(0,0,0,0.2))',
                          zIndex: 10260,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('reader.selection.deleteAllLabel')}
                          title={t('reader.selection.deleteAllTitle')}
                          onClick={() => void handleDeleteAllOverlap()}
                          style={{
                            justifyContent: 'flex-start',
                            padding: '6px 8px',
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--rs-danger)',
                            width: '100%',
                          }}
                        >
                          <RsBtnLabel
                            mode="both"
                            iconStyle={ui.iconStyle}
                            icon="trash"
                            label={t('reader.selection.deleteAllLabel')}
                            size={12.5}
                          />
                        </button>
                        <div
                          style={{
                            padding: '3px 8px 2px',
                            borderTop: '1px solid var(--rs-border)',
                            fontSize: 11,
                            color: 'var(--rs-ink-3)',
                            lineHeight: 1.45,
                            whiteSpace: 'normal',
                          }}
                        >
                          {t('reader.selection.deleteAllPreview', {
                            highlight: `${existingHighlight.content.slice(0, 14)}${existingHighlight.content.length > 14 ? '…' : ''}`,
                            term: `${existingLookupMark.term.slice(0, 14)}${existingLookupMark.term.length > 14 ? '…' : ''}`,
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="rs-selection-row rs-selection-analysis">
            <div className="rs-selection-query">

              {/* Deduplicated AI Actions: Explain (`lightbulb`), Translate (`translate`), Dict (`dictionary`) */}
              {isToolbarItemVisible(ui, 'selection-toolbar', 'explain') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label={t('reader.selection.explainLabel')}
                  title={t('reader.selection.explainTitle')}
                  onClick={() => onQuickQuery({ templateId: 'quick-explain', engine: 'fast-llm' })}
                  style={{ padding: '4px 9px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label={t('reader.selection.explainLabel')} size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'translate') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.translateLabel')}
                  title={t('reader.selection.translateTitle')}
                  onClick={() => onQuickQuery({ templateId: 'quick-translate', engine: 'fast-llm' })}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="translate" label={t('reader.selection.translateLabel')} size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'dictionary') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.dictLabel')}
                  title={t('reader.selection.dictTitle')}
                  onClick={() => onQuickQuery({ templateId: 'word-detail', engine: 'fast-llm' })}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="dictionary" label={t('reader.selection.dictLabel')} size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'syntax') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.syntaxLabel')}
                  title={t('reader.selection.syntaxTitle')}
                  onClick={() => onQuickQuery({ templateId: 'syntax-tree', engine: 'fast-llm' })}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="syntax" label={t('reader.selection.syntaxLabel')} />
                </button>
              )}
            </div>
            <div className="rs-selection-actions">

              {mode === 'edit' && existingHighlight && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={commentOpen ? 'true' : 'false'}
                  aria-label={t('reader.selection.noteLabel')}
                  title={t('reader.selection.noteTitle')}
                  onClick={() => {
                    const next = !commentOpen
                    setCommentOpen(next)
                    if (existingHighlight) onRevealInSidebar?.(existingHighlight)
                  }}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label={t('reader.selection.noteLabel')} size={11.5} />
                </button>
              )}

              {/* Clip / MindMap / SpeedBoard / Read-Aloud / Quote / Copy / Delete */}
              {onClipSelection && isToolbarItemVisible(ui, 'selection-toolbar', 'clip') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.clipLabel')}
                  title={t('reader.selection.clipTitle')}
                  onClick={() => void onClipSelection(effectiveText)}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clip" label={t('reader.selection.clipLabel')} size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'mind') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.mindLabel')}
                  title={t('reader.selection.mindTitle')}
                  onClick={() => void onAttachMindMap(existingHighlight)}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('reader.selection.mindLabel')} size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'transfer') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.transferAria')}
                  title={t('reader.selection.transferTitle')}
                  onClick={() => {
                    uiStore.openTransferModal(
                      {
                        title: existingHighlight?.cardTitle || effectiveText.slice(0, 48),
                        content: effectiveText,
                        note: (existingHighlight?.comments ?? [])
                          .map((c) => c.content)
                          .filter(Boolean)
                          .join('\n'),
                        sourceTitle: existingHighlight?.sourceTitle,
                        archiveId: existingHighlight?.archiveId,
                        highlightId: existingHighlight?.id,
                        images: existingHighlight?.images,
                        tags: existingHighlight?.tags,
                      },
                      'mind',
                    )
                    onClose()
                  }}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('reader.selection.transferLabel')} size={11.5} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'synapse') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.synapseAria')}
                  title={t('reader.selection.synapseTitle')}
                  onClick={() => void onAddToSynapse(effectiveText)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label={t('reader.selection.synapseLabel')} size={11.5} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'speak') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.speakLabel')}
                  title={t('reader.selection.speakTitle')}
                  onClick={() => onSpeakText(effectiveText)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('reader.selection.speakLabel')} size={12} />
                </button>
              )}

              {onInsertReference && isToolbarItemVisible(ui, 'selection-toolbar', 'quote') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.quoteLabel')}
                  title={t('reader.selection.quoteTitle')}
                  onClick={() => onInsertReference(effectiveText)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="quote"
                    label={t('reader.selection.quoteLabel')}
                    size={12}
                  />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'copy') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('reader.selection.copyLabel')}
                  title={t('reader.selection.copyTitle')}
                  onClick={handleCopy}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('reader.selection.copyLabel')} size={11.5} />
                </button>
              )}
            </div>
          </div>
        </div>

        <ToolbarCustomizer
          uiStore={uiStore}
          toolbarId="selection-toolbar"
          title={t('reader.selection.customizerTitle')}
          compact
          items={[
            { key: 'palette', label: t('workbench.toolbars.registry.selectionPalette') },
            { key: 'styles', label: t('workbench.toolbars.registry.selectionStyles') },
            { key: 'explain', label: t('workbench.toolbars.registry.selectionExplain') },
            { key: 'translate', label: t('workbench.toolbars.registry.selectionTranslate') },
            { key: 'dictionary', label: t('workbench.toolbars.registry.selectionDictionary') },
            { key: 'syntax', label: t('workbench.toolbars.registry.selectionSyntax') },
            ...(onClipSelection ? [{ key: 'clip', label: t('workbench.toolbars.registry.selectionClip') }] : []),
            { key: 'mind', label: t('workbench.toolbars.registry.selectionMind') },
            { key: 'transfer', label: t('workbench.toolbars.registry.selectionTransfer') },
            { key: 'synapse', label: t('workbench.toolbars.registry.selectionSynapse') },
            { key: 'speak', label: t('workbench.toolbars.registry.selectionSpeak') },
            { key: 'quote', label: t('workbench.toolbars.registry.selectionQuote') },
            { key: 'copy', label: t('workbench.toolbars.registry.selectionCopy') },
          ]}
        />
      </div>

      {mode === 'edit' && existingHighlight?.comments && existingHighlight.comments.length > 0 && (
        <div
          style={{
            padding: '5px 8px',
            borderRadius: 7,
            background: 'var(--rs-surface-subtle)',
            fontSize: 11.5,
            color: 'var(--rs-ink-2)',
            maxWidth: 460,
            maxHeight: 88,
            overflowY: 'auto',
          }}
        >
          {existingHighlight.comments.map((c) => (
            <div key={c.id} style={{ lineHeight: 1.45 }}>
              <strong style={{ color: 'var(--rs-ink-1)' }}>
                {c.type === 'ai' ? t('reader.selection.commentAuthorAi') : t('reader.selection.commentAuthorManual')}
              </strong>
              {c.content}
            </div>
          ))}
        </div>
      )}

      {mode === 'edit' && commentOpen && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="text"
            className="rs-input"
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSaveInlineComment()
            }}
            placeholder={t('reader.selection.commentPlaceholder')}
            autoFocus
            style={{ flex: 1, fontSize: 12, padding: '5px 9px' }}
          />
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            aria-label={t('reader.selection.commentSaveAria')}
            title={t('reader.selection.commentSaveAria')}
            onClick={() => void handleSaveInlineComment()}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={11.5} />
          </button>
        </div>
      )}
    </div>,
    document.body,
  )
}
