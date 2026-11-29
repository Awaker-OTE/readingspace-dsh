import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { normalizeChatIntegration } from '../../core/chat-shortcuts.ts'
import type { ReadingSpaceOverview, VisualChartDoc, VisualChartKind } from '../../core/types.ts'
import {
  extractStandaloneSvgFromWidget,
  sanitizeVisualWidgetHtml,
  type VisualReplyTurnPayload,
} from '../../core/visual-widget.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore, SessionVisualWidgetItem } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'

const KIND_LABELS: Record<VisualChartKind, string> = {
  diagram: '结构图解',
  comparison: '对比矩阵',
  process: '流程步骤',
  chart: '数据图表',
  summary: '要点卡片',
  interactive: '交互视图',
}

function buildShadowHostCss(scheme: 'light' | 'dark'): string {
  const isDark = scheme === 'dark'
  return `
    :host {
      display: block;
      width: 100%;
      box-sizing: border-box;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif;
      --font-serif: "Songti SC", "STSong", "SimSun", "Times New Roman", serif;
      --font-mono: "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
      --color-background-primary: ${isDark ? '#1c1c21' : '#ffffff'};
      --color-background-secondary: ${isDark ? '#26262e' : '#f6f5f2'};
      --color-background-tertiary: ${isDark ? '#30303a' : '#eceae4'};
      --color-text-primary: ${isDark ? '#f4f4f6' : '#1c1917'};
      --color-text-secondary: ${isDark ? '#a8a8b3' : '#57534e'};
      --color-text-tertiary: ${isDark ? '#787885' : '#78716c'};
      --color-text-info: ${isDark ? '#60a5fa' : '#2563eb'};
      --color-text-success: ${isDark ? '#34d399' : '#059669'};
      --color-text-warning: ${isDark ? '#fbbf24' : '#d97706'};
      --color-text-danger: ${isDark ? '#fb7185' : '#dc2626'};
      --color-border-primary: ${isDark ? 'rgba(255,255,255,0.28)' : 'rgba(28,25,23,0.24)'};
      --color-border-secondary: ${isDark ? 'rgba(255,255,255,0.18)' : 'rgba(28,25,23,0.15)'};
      --color-border-tertiary: ${isDark ? 'rgba(255,255,255,0.11)' : 'rgba(28,25,23,0.10)'};
      color: var(--color-text-primary);
      font-family: var(--font-sans);
      font-size: 13.5px;
      line-height: 1.6;
    }
    .rs-vw-stage {
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      overflow-x: auto;
    }
    .rs-vw-stage svg {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .rs-vw-stage *, .rs-vw-stage *::before, .rs-vw-stage *::after {
      box-sizing: border-box;
    }
    .rs-vw-stage a {
      color: var(--color-text-info);
      text-decoration: underline;
    }
    .rs-vw-stage table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .rs-vw-stage th, .rs-vw-stage td {
      padding: 7px 10px;
      border: 1px solid var(--color-border-tertiary);
      text-align: left;
    }
    .rs-vw-stage th {
      background: var(--color-background-secondary);
      font-weight: 600;
    }
  `
}

export function VisualWidgetShadowCanvas({
  widgetCode,
  scheme,
  maxHeight,
}: {
  widgetCode: string
  scheme: 'light' | 'dark'
  maxHeight?: number
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const sanitized = useMemo(() => sanitizeVisualWidgetHtml(widgetCode), [widgetCode])

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const shadow = el.shadowRoot ?? el.attachShadow({ mode: 'open' })
    const styleEl = document.createElement('style')
    styleEl.textContent = buildShadowHostCss(scheme)
    const stageEl = document.createElement('div')
    stageEl.className = 'rs-vw-stage'
    if (typeof maxHeight === 'number' && maxHeight > 0) {
      stageEl.style.maxHeight = `${maxHeight}px`
      stageEl.style.overflowY = 'auto'
    }
    stageEl.innerHTML = sanitized
    shadow.replaceChildren(styleEl, stageEl)
  }, [sanitized, scheme, maxHeight])

  return <div ref={hostRef} data-rs-visual-shadow="true" style={{ width: '100%', minWidth: 0 }} />
}

function downloadVisualWidgetFile(title: string, widgetCode: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
  const payload = extractStandaloneSvgFromWidget(widgetCode, title)
  const isSvg = payload.trimStart().toLowerCase().startsWith('<svg')
  const ext = isSvg ? 'svg' : 'html'
  const mime = isSvg ? 'image/svg+xml;charset=utf-8' : 'text/html;charset=utf-8'
  const safeName =
    title
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, '-')
      .slice(0, 48) || 'visual-chart'
  const blob = new Blob([payload], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${safeName}.${ext}`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export interface VisualReplyCardProps {
  uiStore: ReadingSpaceUiStore
  widget: {
    id: string
    title: string
    summary?: string
    kind: VisualChartKind
    widgetCode: string
    tags?: string[]
    sessionId?: string
    turn?: number
    createdAt?: number
  }
  surface: 'turn_tail' | 'rs_panel' | 'quick_hub' | 'sidebar_tab' | 'workspace'
  savedId?: string
  highlighted?: boolean
  defaultExpanded?: boolean
  onSavedChange?: () => void
  onDeleteSaved?: (id: string) => void
  onUpdateTags?: (id: string, tags: string[]) => void
}

export function VisualReplyCard({
  uiStore,
  widget,
  surface,
  savedId,
  highlighted,
  defaultExpanded = true,
  onSavedChange,
  onDeleteSaved,
  onUpdateTags,
}: VisualReplyCardProps) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [savingChart, setSavingChart] = useState(false)
  const [localSaved, setLocalSaved] = useState(Boolean(savedId))
  const [addingSynapse, setAddingSynapse] = useState(false)
  const [tagDraft, setTagDraft] = useState('')
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const cardRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    setLocalSaved(Boolean(savedId))
  }, [savedId])

  useEffect(() => {
    if (highlighted && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [highlighted])

  useEffect(() => {
    if (!lightboxOpen || typeof window === 'undefined') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxOpen])

  const handleSaveToLibrary = async () => {
    if (savingChart) return
    setSavingChart(true)
    try {
      const deterministicId = savedId || (widget.id.startsWith('vchart-') ? widget.id : `vchart-${widget.id}`)
      await rsApi.saveVisualChart({
        id: deterministicId,
        title: widget.title,
        summary: widget.summary,
        kind: widget.kind,
        widgetCode: widget.widgetCode,
        tags: widget.tags?.length ? widget.tags : ['可视化回复'],
        sessionId: widget.sessionId,
        turn: widget.turn,
      })
      setLocalSaved(true)
      uiStore.bumpRefresh()
      uiStore.showToast('已收藏至可视化图表库')
      onSavedChange?.()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '收藏图表失败')
    } finally {
      setSavingChart(false)
    }
  }

  const handleAddToSynapse = async () => {
    if (addingSynapse) return
    setAddingSynapse(true)
    try {
      const textSummary = widget.summary
        ? `【可视化图表】${widget.title}\n要点：${widget.summary}`
        : `【可视化图表】${widget.title}`
      const res = await rsApi.upsertSynapse({
        title: widget.title,
        content: textSummary,
        sourceTitle: widget.sessionId ? `DSH 对话 #${widget.turn ?? 1}` : '可视化图表',
        sourceRef: widget.sessionId ? `dsh-session://${widget.sessionId}` : undefined,
        tags: ['可视化图表', ...(widget.tags ?? [])].slice(0, 6),
      })
      uiStore.setBadges(ui.totalHighlightsBadge, res.synapsePrompts.length)
      uiStore.bumpRefresh()
      uiStore.showToast('已加入速记')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '加入速记失败')
    } finally {
      setAddingSynapse(false)
    }
  }

  const handleAddTag = () => {
    const clean = tagDraft.replace(/^#+/, '').trim()
    if (!clean || !savedId || !onUpdateTags) return
    const next = Array.from(new Set([...(widget.tags ?? []), clean]))
    onUpdateTags(savedId, next)
    setTagDraft('')
    setTagInputOpen(false)
  }

  const kindLabel = KIND_LABELS[widget.kind] || '可视化图表'
  const showTurnPrefix = surface === 'turn_tail' || surface === 'rs_panel'

  return (
    <>
      <section
        ref={cardRef}
        className="rs-root rs-card"
        aria-label={`可视化图表：${widget.title}`}
        data-rs-skin={ui.uiSkin}
        data-rs-theme={ui.theme}
        data-rs-scheme={scheme}
        data-rs-visual-card={widget.id}
        data-rs-ignore-anchor="true"
        style={{
          margin: surface === 'rs_panel' ? '8px 0 0' : surface === 'turn_tail' ? '10px 0' : 0,
          padding: 0,
          overflow: 'hidden',
          border: highlighted
            ? '1.5px solid var(--rs-accent, #2563eb)'
            : '1px solid var(--rs-border, rgba(120,113,108,0.22))',
          borderRadius: 'var(--rs-radius-card, 12px)',
          background: 'var(--rs-surface, #ffffff)',
          boxShadow: highlighted ? '0 0 0 3px rgba(59,130,246,0.16)' : 'var(--rs-shadow-card)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '9px 12px',
            background: 'var(--rs-surface-subtle, rgba(128,128,145,0.06))',
            borderBottom: expanded ? '1px solid var(--rs-border, rgba(120,113,108,0.16))' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: '1 1 180px' }}>
            <RsIcon name="charts" mode={ui.iconStyle} size={15} />
            <span
              style={{
                fontWeight: 600,
                fontSize: 13,
                color: 'var(--rs-ink-1)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={widget.title}
            >
              {showTurnPrefix ? `「可视化回复」 · ${widget.title}` : widget.title}
            </span>
            <span
              style={{
                fontSize: 10.5,
                padding: '1px 6px',
                borderRadius: 999,
                background: 'rgba(59, 130, 246, 0.12)',
                color: 'var(--rs-accent, #2563eb)',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              {kindLabel}
            </span>
            {typeof widget.turn === 'number' && surface !== 'turn_tail' && surface !== 'rs_panel' && (
              <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', flexShrink: 0 }}>第 {widget.turn} 轮</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
            {surface !== 'workspace' && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                disabled={savingChart}
                aria-label={localSaved ? '已收藏至图表库' : '收藏图表'}
                title={localSaved ? '已收藏至可视化图表库（点击可更新）' : '收藏至 ReadingSpace 可视化图表库'}
                onClick={() => void handleSaveToLibrary()}
                style={{ padding: '3px 7px', fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={localSaved ? 'check' : 'star'}
                  label={localSaved ? '已收藏' : '收藏图表'}
                  size={12}
                />
              </button>
            )}

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              disabled={addingSynapse}
              aria-label="加入速记"
              title="将图表标题与要点加入速记板"
              onClick={() => void handleAddToSynapse()}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="synapse"
                label="加入速记"
                size={12}
              />
            </button>

            {(surface === 'turn_tail' || surface === 'rs_panel' || surface === 'quick_hub') && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="侧栏查看"
                title="在右侧栏「可视化图表」Tab 中打开查看"
                onClick={() => {
                  if (surface === 'quick_hub' && !ui.quickHubPinned) {
                    uiStore.setQuickHubOpen(false)
                  }
                  uiStore.openVisualChartsSidebar({ focusChartId: widget.id, subTab: 'session' })
                }}
                style={{ padding: '3px 7px', fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="sidebar"
                  label="侧栏查看"
                  size={12}
                />
              </button>
            )}

            {(surface === 'sidebar_tab' || surface === 'workspace') && widget.sessionId && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="定位对话"
                title="跳转回生成该图表的 DSH 对话会话"
                onClick={() => uiStore.jumpToDshSession(widget.sessionId!, widget.turn)}
                style={{ padding: '3px 7px', fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="messageSquare"
                  label="定位对话"
                  size={12}
                />
              </button>
            )}

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="导出图表"
              title="导出为独立 SVG 或自适应 HTML 文件"
              onClick={() => downloadVisualWidgetFile(widget.title, widget.widgetCode)}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="download"
                label="导出"
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="放大预览"
              title="全屏放大查看图表细节"
              onClick={() => setLightboxOpen(true)}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="fullscreen"
                label="放大"
                size={12}
              />
            </button>

            {savedId && onDeleteSaved && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="删除收藏图表"
                title="从图表库中移除该收藏图表"
                onClick={() => onDeleteSaved(savedId)}
                style={{ padding: '3px 7px', fontSize: 11.5, color: 'var(--rs-danger, #dc2626)' }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="trash"
                  label="删除"
                  size={12}
                />
              </button>
            )}

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={expanded ? '收起图表' : '展开图表'}
              title={expanded ? '收起图表内容' : '展开图表内容'}
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={expanded ? 'chevronUp' : 'chevronDown'}
                label={expanded ? '收起' : '展开'}
                size={12}
              />
            </button>
          </div>
        </div>

        {expanded && (
          <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <VisualWidgetShadowCanvas
              widgetCode={widget.widgetCode}
              scheme={scheme}
              maxHeight={surface === 'quick_hub' ? 380 : undefined}
            />

            {widget.summary && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--rs-ink-2)',
                  paddingTop: 6,
                  borderTop: '1px dashed var(--rs-border, rgba(120,113,108,0.18))',
                }}
              >
                {widget.summary}
              </div>
            )}

            {savedId && onUpdateTags && (
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5, paddingTop: 2 }}>
                {(widget.tags ?? []).map((t) => (
                  <span
                    key={t}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 7px',
                      borderRadius: 999,
                      fontSize: 11,
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    <span>#{t}</span>
                    <button
                      type="button"
                      aria-label={`移除标签 ${t}`}
                      title={`移除标签 #${t}`}
                      onClick={() => onUpdateTags(savedId, (widget.tags ?? []).filter((x) => x !== t))}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        cursor: 'pointer',
                        color: 'var(--rs-ink-3)',
                      }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={10} />
                    </button>
                  </span>
                ))}
                {tagInputOpen ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="text"
                      className="rs-input"
                      value={tagDraft}
                      placeholder="输入标签"
                      aria-label="新增图表标签"
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddTag()
                        } else if (e.key === 'Escape') {
                          setTagInputOpen(false)
                        }
                      }}
                      style={{ width: 96, padding: '2px 6px', fontSize: 11.5 }}
                    />
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      aria-label="确认添加标签"
                      title="确认添加标签"
                      onClick={handleAddTag}
                      style={{ padding: '2px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确定" size={11} />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="添加标签"
                    title="为收藏图表添加 #标签"
                    onClick={() => setTagInputOpen(true)}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label="加标签" size={11} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {lightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="rs-root"
            data-rs-skin={ui.uiSkin}
            data-rs-theme={ui.theme}
            data-rs-scheme={scheme}
            role="dialog"
            aria-modal="true"
            aria-label={`放大预览：${widget.title}`}
            onClick={() => setLightboxOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 12000,
              background: 'rgba(15, 15, 20, 0.62)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 'min(960px, calc(100vw - 36px))',
                maxHeight: 'calc(100dvh - 48px)',
                overflowY: 'auto',
                borderRadius: 16,
                background: 'var(--rs-surface, #ffffff)',
                color: 'var(--rs-ink-1)',
                border: '1px solid var(--rs-border-strong)',
                boxShadow: 'var(--rs-shadow-pop)',
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
                  <RsIcon name="charts" mode={ui.iconStyle} size={17} />
                  <span>{widget.title}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label="导出图表"
                    title="导出图表文件"
                    onClick={() => downloadVisualWidgetFile(widget.title, widget.widgetCode)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label="导出" size={12.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="关闭预览"
                    title="关闭预览"
                    onClick={() => setLightboxOpen(false)}
                    style={{ padding: 6 }}
                  >
                    <RsIcon name="close" mode={ui.iconStyle} size={15} />
                  </button>
                </div>
              </div>
              <VisualWidgetShadowCanvas widgetCode={widget.widgetCode} scheme={scheme} />
              {widget.summary && (
                <div style={{ fontSize: 12.5, color: 'var(--rs-ink-2)' }}>{widget.summary}</div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export interface VisualChartSpaceViewProps {
  uiStore: ReadingSpaceUiStore
  overview?: ReadingSpaceOverview | null
  onReloadOverview?: () => Promise<void>
  standaloneSidebarTab?: boolean
  onOpenSettingsInWorkspace?: () => void
}

export function VisualChartSpaceView({
  uiStore,
  onReloadOverview,
  standaloneSidebarTab = false,
  onOpenSettingsInWorkspace,
}: VisualChartSpaceViewProps) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const chatSettings = normalizeChatIntegration(ui.chatIntegration)

  const sessionWidgets: SessionVisualWidgetItem[] = useMemo(() => {
    const sid = ui.activeChatSessionId
    if (sid && ui.sessionVisualWidgets[sid]?.length) {
      return [...ui.sessionVisualWidgets[sid]].reverse()
    }
    const allLists = Object.values(ui.sessionVisualWidgets)
    if (allLists.length > 0) {
      return [...(allLists[allLists.length - 1] ?? [])].reverse()
    }
    return []
  }, [ui.activeChatSessionId, ui.sessionVisualWidgets])

  const [subTab, setSubTab] = useState<'session' | 'saved'>(() =>
    standaloneSidebarTab ? 'session' : sessionWidgets.length > 0 ? 'session' : 'saved',
  )
  const [savedCharts, setSavedCharts] = useState<VisualChartDoc[]>([])
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [kindFilter, setKindFilter] = useState<VisualChartKind | 'all'>('all')
  const [focusChartId, setFocusChartId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const lastAppliedSeqRef = useRef<number>(0)

  const loadSavedCharts = useCallback(async () => {
    try {
      const res = await rsApi.listVisualCharts()
      setSavedCharts(res.visualCharts)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    void loadSavedCharts()
  }, [loadSavedCharts, ui.refreshTick])

  useEffect(() => {
    const target = ui.chartsTarget
    if (!target || target.seq === lastAppliedSeqRef.current) return
    lastAppliedSeqRef.current = target.seq
    if (target.subTab) setSubTab(target.subTab)
    if (target.tagFilter !== undefined) setTagFilter(target.tagFilter)
    if (target.focusChartId) setFocusChartId(target.focusChartId)
  }, [ui.chartsTarget])

  const savedBySourceWidgetId = useMemo(() => {
    const map = new Map<string, VisualChartDoc>()
    for (const c of savedCharts) {
      map.set(c.id, c)
      if (c.id.startsWith('vchart-')) {
        map.set(c.id.slice('vchart-'.length), c)
      }
    }
    return map
  }, [savedCharts])

  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const c of savedCharts) {
      for (const t of c.tags) set.add(t)
    }
    return Array.from(set)
  }, [savedCharts])

  const qLower = query.trim().toLowerCase()

  const filteredSessionWidgets = useMemo(() => {
    return sessionWidgets.filter((w) => {
      if (kindFilter !== 'all' && w.kind !== kindFilter) return false
      if (qLower && !`${w.title}\n${w.summary ?? ''}`.toLowerCase().includes(qLower)) return false
      return true
    })
  }, [sessionWidgets, kindFilter, qLower])

  const filteredSavedCharts = useMemo(() => {
    return savedCharts.filter((c) => {
      if (kindFilter !== 'all' && c.kind !== kindFilter) return false
      if (tagFilter && !c.tags.includes(tagFilter)) return false
      if (qLower && !`${c.title}\n${c.summary ?? ''}\n${c.tags.join(' ')}`.toLowerCase().includes(qLower)) {
        return false
      }
      return true
    })
  }, [savedCharts, kindFilter, tagFilter, qLower])

  const handleDeleteSaved = async (id: string) => {
    try {
      const res = await rsApi.deleteVisualChart(id)
      setSavedCharts(res.visualCharts)
      setSelectedIds((prev) => prev.filter((x) => x !== id))
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast('已删除收藏图表')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '删除图表失败')
    }
  }

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return
    try {
      const res = await rsApi.batchDeleteVisualCharts(selectedIds)
      setSavedCharts(res.visualCharts)
      setSelectedIds([])
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast(`已删除 ${res.removedCount} 张收藏图表`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '批量删除失败')
    }
  }

  const handleBatchAddToSynapse = async () => {
    const picked = savedCharts.filter((c) => selectedIds.includes(c.id))
    if (picked.length === 0) return
    try {
      let latestCount = ui.synapseStagingBadge
      for (const c of picked) {
        const res = await rsApi.upsertSynapse({
          title: c.title,
          content: c.summary ? `【可视化图表】${c.title}\n要点：${c.summary}` : `【可视化图表】${c.title}`,
          sourceTitle: '可视化图表库',
          tags: ['可视化图表', ...c.tags].slice(0, 6),
        })
        latestCount = res.synapsePrompts.length
      }
      uiStore.setBadges(ui.totalHighlightsBadge, latestCount)
      setSelectedIds([])
      uiStore.bumpRefresh()
      uiStore.showToast('已加入速记')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '批量加入速记失败')
    }
  }

  const handleUpdateTags = async (id: string, nextTags: string[]) => {
    const target = savedCharts.find((c) => c.id === id)
    if (!target) return
    try {
      const res = await rsApi.saveVisualChart({
        id: target.id,
        title: target.title,
        summary: target.summary,
        kind: target.kind,
        widgetCode: target.widgetCode,
        tags: nextTags,
        sessionId: target.sessionId,
        turn: target.turn,
        linkedArchiveId: target.linkedArchiveId,
      })
      setSavedCharts(res.visualCharts)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '更新标签失败')
    }
  }

  const handleJumpToSettings = () => {
    uiStore.navigateToSettings('ai', { focusSection: 'chat-integration' })
    onOpenSettingsInWorkspace?.()
  }

  const modeBadgeLabel =
    chatSettings.visualReplyMode === 'always'
      ? '每轮必带'
      : chatSettings.visualReplyMode === 'on_demand'
        ? '按需生成'
        : '已关闭生成'

  const modeTokenTooltip =
    chatSettings.visualReplyMode === 'always'
      ? '当前为「每轮必带」：每次回答末尾均生成图表，每张预计额外消耗约 600～2,500 输出 Tokens（点击右侧「回复设置」可调整）'
      : chatSettings.visualReplyMode === 'on_demand'
        ? '当前为「按需生成」：触发绘图时每张图表预计额外消耗约 600～2,500 输出 Tokens；未画图轮次不产生额外输出'
        : '当前已关闭可视化回复生成：额外 Token 消耗为 0'

  const contentBody = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: standaloneSidebarTab ? 12 : 0 }}>
      <div
        className="rs-card"
        style={{
          padding: '10px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div className="rs-segmented" role="tablist" aria-label="可视化图表范围切换">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'session'}
              className="rs-segmented-item"
              data-active={subTab === 'session'}
              onClick={() => setSubTab('session')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="messageSquare"
                label={`当前对话 (${sessionWidgets.length})`}
                size={12.5}
              />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'saved'}
              className="rs-segmented-item"
              data-active={subTab === 'saved'}
              onClick={() => setSubTab('saved')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label={`收藏图表库 (${savedCharts.length})`}
                size={12.5}
              />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 8px',
                borderRadius: 999,
                fontSize: 11.5,
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
              }}
              title={modeTokenTooltip}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: chatSettings.visualReplyMode === 'off' ? '#9ca3af' : '#10b981',
                  flexShrink: 0,
                }}
              />
              <span>{modeBadgeLabel}</span>
            </span>

            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="可视化回复设置"
              title="前往设置面板调整可视化回复生成模式与展示位置"
              onClick={handleJumpToSettings}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sliders"
                label="回复设置"
                size={12}
              />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="search"
            className="rs-input"
            value={query}
            placeholder={subTab === 'session' ? '搜索本对话图表标题或要点' : '搜索收藏图表标题、要点或 #标签'}
            aria-label="搜索可视化图表"
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: '1 1 180px', minWidth: 0 }}
          />
          <select
            className="rs-input"
            aria-label="按图表类型筛选"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as VisualChartKind | 'all')}
            style={{ width: 'auto', minWidth: 112 }}
          >
            <option value="all">全部类型</option>
            {(Object.entries(KIND_LABELS) as Array<[VisualChartKind, string]>).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        {subTab === 'saved' && allTags.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
            <button
              type="button"
              className={`rs-btn ${tagFilter === '' ? 'rs-btn-primary' : 'rs-btn-ghost'}`}
              aria-label="全部标签"
              title="显示全部标签"
              onClick={() => setTagFilter('')}
              style={{ padding: '2px 8px', fontSize: 11.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label="全部" size={11} />
            </button>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                className={`rs-btn ${tagFilter === t ? 'rs-btn-primary' : 'rs-btn-ghost'}`}
                aria-label={`筛选标签 ${t}`}
                title={`按标签 #${t} 筛选`}
                onClick={() => setTagFilter(tagFilter === t ? '' : t)}
                style={{ padding: '2px 8px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${t}`} size={11} />
              </button>
            ))}
          </div>
        )}

        {subTab === 'saved' && selectedIds.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
              paddingTop: 6,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600 }}>已选 {selectedIds.length} 项</span>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="批量加入速记"
              title="将所选图表批量加入速记板"
              onClick={() => void handleBatchAddToSynapse()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label="批量加入速记" size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="批量删除"
              title="批量删除所选收藏图表"
              onClick={() => void handleBatchDelete()}
              style={{ color: 'var(--rs-danger, #dc2626)' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="批量删除" size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="清空选择"
              title="清空当前勾选"
              onClick={() => setSelectedIds([])}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清空选择" size={12} />
            </button>
          </div>
        )}
      </div>

      {subTab === 'session' ? (
        filteredSessionWidgets.length === 0 ? (
          <div
            className="rs-card"
            style={{ padding: '24px 18px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}
          >
            <RsIcon name="charts" mode={ui.iconStyle} size={26} />
            <div style={{ fontWeight: 600, fontSize: 14 }}>当前对话暂无可视化图表</div>
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
              {chatSettings.visualReplyMode === 'off'
                ? '当前已关闭「可视化回复生成」。点击下方按钮开启「按需生成」或「每轮必带」后，AI 会在回答时自动绘制可视化图解。'
                : '在 DSH 对话中提问概念讲解、流程架构、方案对比或数据拆解时，AI 生成的可视化回复图表会自动汇总在此处。'}
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label="前往可视化回复设置"
              title="前往可视化回复设置"
              onClick={handleJumpToSettings}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sliders"
                label="配置可视化回复"
                size={12.5}
              />
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {filteredSessionWidgets.map((w) => {
              const matchedSaved = savedBySourceWidgetId.get(w.id)
              return (
                <VisualReplyCard
                  key={`${w.sessionId}:${w.id}`}
                  uiStore={uiStore}
                  widget={w}
                  surface={standaloneSidebarTab ? 'sidebar_tab' : 'workspace'}
                  savedId={matchedSaved?.id}
                  highlighted={focusChartId === w.id}
                  onSavedChange={() => void loadSavedCharts()}
                />
              )
            })}
          </div>
        )
      ) : filteredSavedCharts.length === 0 ? (
        <div
          className="rs-card"
          style={{ padding: '24px 18px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}
        >
          <RsIcon name="star" mode={ui.iconStyle} size={24} />
          <div style={{ fontWeight: 600, fontSize: 14 }}>收藏图表库暂无匹配内容</div>
          <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
            在对话中的任意「可视化回复」卡片右上角点击「收藏图表」，即可跨会话沉淀至此并添加 #标签 管理。
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filteredSavedCharts.map((c) => {
            const checked = selectedIds.includes(c.id)
            return (
              <div key={c.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--rs-ink-3)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    aria-label={`选择图表 ${c.title}`}
                    onChange={(e) =>
                      setSelectedIds((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))
                    }
                  />
                  <span>选择此图表</span>
                </label>
                <VisualReplyCard
                  uiStore={uiStore}
                  widget={c}
                  surface="workspace"
                  savedId={c.id}
                  highlighted={focusChartId === c.id}
                  onDeleteSaved={(id) => void handleDeleteSaved(id)}
                  onUpdateTags={(id, tags) => void handleUpdateTags(id, tags)}
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  if (standaloneSidebarTab) {
    return (
      <div
        className="rs-root"
        data-rs-skin={ui.uiSkin}
        data-rs-theme={ui.theme}
        data-rs-scheme={scheme}
        data-rs-visual-sidebar="true"
        style={{
          height: '100%',
          overflowY: 'auto',
          background: 'var(--rs-bg, transparent)',
          color: 'var(--rs-ink-1)',
        }}
      >
        {contentBody}
      </div>
    )
  }

  return contentBody
}
