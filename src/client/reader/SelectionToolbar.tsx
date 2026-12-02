import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { AnnotationStyle, HighlightColor, OptimizedHighlight } from '../../core/types.ts'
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
  onCreateHighlight: (color: HighlightColor, style: AnnotationStyle) => Promise<void> | void
  onUpdateHighlight?: (
    hl: OptimizedHighlight,
    patch: { color?: HighlightColor; style?: AnnotationStyle; comment?: string },
  ) => Promise<void> | void
  onDeleteHighlight?: (hl: OptimizedHighlight) => Promise<void> | void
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
  onCreateHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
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
  }, [existingHighlight, mode, selectedText])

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
    const handlePointerDown = (e: MouseEvent) => {
      if (pillRef.current && pillRef.current.contains(e.target as Node)) return
      if (mode === 'edit') onClose()
    }
    document.addEventListener('keydown', handleKey)
    document.addEventListener('mousedown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.removeEventListener('mousedown', handlePointerDown)
    }
  }, [anchorRect, mode, onClose])

  if (!anchorRect || typeof document === 'undefined') return null
  const effectiveText = (existingHighlight?.content || selectedText || '').trim()
  if (!effectiveText) return null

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
      uiStore.showToast('已复制选中文本')
    }
    onClose()
  }

  const rows = ui.selectionToolbarRows === 'auto'
    ? ui.buttonDisplayMode === 'icon' ? 1 : 3
    : ui.selectionToolbarRows

  return createPortal(
    <div
      className="rs-root rs-controls-compact rs-mini-panel-card"
      role="toolbar"
      aria-label="ReadingSpace 划词工具栏"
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
        overflowY: 'auto',
        width: 'max-content',
        boxSizing: 'border-box',
        maxWidth: rows === 1 ? 'calc(100vw - 20px)' : 'min(480px, calc(100vw - 20px))',
        userSelect: 'none',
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
                  const swatchLabel = item.label || cTok.label
                  const showDot = ui.buttonDisplayMode !== 'text'
                  const showText = ui.buttonDisplayMode !== 'icon'
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-label={`${mode === 'edit' ? '切换为' : '一键高亮：'}${swatchLabel}`}
                      title={`${mode === 'edit' ? '切换为' : '一键高亮：'}${swatchLabel}`}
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
                      {showText && <span>{swatchLabel.slice(0, 4)}</span>}
                    </button>
                  )
                })}
              </div>
            )}

            {/* 3 Annotation Style Pills */}
            {isToolbarItemVisible(ui, 'selection-toolbar', 'styles') &&
              (
                [
                  ['highlight', 'highlighter', '高亮'],
                  ['underline', 'underline', '下划'],
                  ['wavy', 'wavy', '波浪'],
                ] as const
              ).map(([st, icon, label]) => (
                <button
                  key={st}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={activeStyle === st ? 'true' : 'false'}
                  aria-label={label}
                  title={`${mode === 'edit' ? '切换线型：' : '创建'}${label}`}
                  onClick={() => void handleStyleClick(st)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={icon} label={label} size={12} />
                </button>
              ))}
          </div>
          <div className="rs-selection-row rs-selection-analysis">
            <div className="rs-selection-query">

              {/* Deduplicated AI Actions: `[快解]` (`lightbulb`), `[快译]` (`translate`), `[词典]` (`dictionary`) */}
              {isToolbarItemVisible(ui, 'selection-toolbar', 'explain') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label="快解"
                  title="快速解释（打开 AI 速查浮窗，可切换词典、句法、全库关联）"
                  onClick={() => onQuickQuery({ templateId: 'quick-explain', engine: 'fast-llm' })}
                  style={{ padding: '4px 9px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label="快解" size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'translate') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="快译"
                  title="一键双语快译"
                  onClick={() => onQuickQuery({ templateId: 'quick-translate', engine: 'fast-llm' })}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="translate" label="快译" size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'dictionary') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="词典"
                  title="在线词典与 AI 单词详解（支持有道词典、Bing 词典、AI 词典）"
                  onClick={() => onQuickQuery({ templateId: 'word-detail', engine: 'fast-llm' })}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="dictionary" label="词典" size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'syntax') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="句法"
                  title="拆解选中文字的句法结构"
                  onClick={() => onQuickQuery({ templateId: 'syntax-tree', engine: 'fast-llm' })}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="syntax" label="句法" />
                </button>
              )}
            </div>
            <div className="rs-selection-actions">

              {mode === 'edit' && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={commentOpen ? 'true' : 'false'}
                  aria-label="批注"
                  title="编辑批注并联动展开定位页边批注卡片"
                  onClick={() => {
                    const next = !commentOpen
                    setCommentOpen(next)
                    if (existingHighlight) onRevealInSidebar?.(existingHighlight)
                  }}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label="批注" size={11.5} />
                </button>
              )}

              {/* Clip / MindMap / SpeedBoard / Read-Aloud / Quote / Copy / Delete */}
              {onClipSelection && isToolbarItemVisible(ui, 'selection-toolbar', 'clip') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="剪藏"
                  title="将选中片段剪藏为独立文献入库"
                  onClick={() => void onClipSelection(effectiveText)}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clip" label="剪藏" size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'mind') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="导图"
                  title="幂等加入思维导图并打开导图浮窗"
                  onClick={() => void onAttachMindMap(existingHighlight)}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="导图" size={12} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'transfer') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="定点流转"
                  title="定点挂入指定导图节点，或流转至文献批注、闪念待办、速记板"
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
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="流转" size={11.5} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'synapse') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="加入速记"
                  title="加入速记"
                  onClick={() => void onAddToSynapse(effectiveText)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label="速记" size={11.5} />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'speak') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="朗读"
                  title="流式朗读选段"
                  onClick={() => onSpeakText(effectiveText)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="朗读" size={12} />
                </button>
              )}

              {onInsertReference && isToolbarItemVisible(ui, 'selection-toolbar', 'quote') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="引用"
                  title="作为引用填入 DeepSeek 对话输入框"
                  onClick={() => onInsertReference(effectiveText)}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="quote"
                    label="引用"
                    size={12}
                  />
                </button>
              )}

              {isToolbarItemVisible(ui, 'selection-toolbar', 'copy') && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="复制"
                  title="复制原文"
                  onClick={handleCopy}
                  style={{ padding: '4px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label="复制" size={11.5} />
                </button>
              )}

              {mode === 'edit' && existingHighlight && onDeleteHighlight && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="删除"
                  title="删除此高亮卡片"
                  onClick={() => void onDeleteHighlight(existingHighlight)}
                  style={{ padding: '4px 6px', fontSize: 11.5, color: 'var(--rs-danger)' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除" size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        <ToolbarCustomizer
          uiStore={uiStore}
          toolbarId="selection-toolbar"
          title="划词工具栏设置"
          compact
          items={[
            { key: 'palette', label: '颜色圆点栏' },
            { key: 'styles', label: '线型 (高亮/下划/波浪)' },
            { key: 'explain', label: '快解' },
            { key: 'translate', label: '快译' },
            { key: 'dictionary', label: '词典' },
            { key: 'syntax', label: '句法' },
            ...(onClipSelection ? [{ key: 'clip', label: '剪藏' }] : []),
            { key: 'mind', label: '导图' },
            { key: 'transfer', label: '定点流转' },
            { key: 'synapse', label: '速记' },
            { key: 'speak', label: '朗读' },
            { key: 'quote', label: '引用' },
            { key: 'copy', label: '复制' },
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
              <strong style={{ color: 'var(--rs-ink-1)' }}>{c.type === 'ai' ? 'AI：' : '批注：'}</strong>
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
            placeholder="输入你的精读批注，回车保存..."
            autoFocus
            style={{ flex: 1, fontSize: 12, padding: '5px 9px' }}
          />
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            aria-label="保存批注"
            title="保存批注"
            onClick={() => void handleSaveInlineComment()}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存" size={11.5} />
          </button>
        </div>
      )}
    </div>,
    document.body,
  )
}
