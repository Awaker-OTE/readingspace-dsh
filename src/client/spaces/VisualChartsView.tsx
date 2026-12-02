import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { normalizeChatIntegration } from '../../core/chat-shortcuts.ts'
import type {
  ReadingSpaceOverview,
  VisualChartDoc,
  VisualChartKind,
  VisualChartSubTab,
} from '../../core/types.ts'
import {
  extractStandaloneSvgFromWidget,
  MAX_VISUAL_WIDGET_BYTES,
  sanitizeVisualWidgetHtml,
  visualWidgetContentPolicy,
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

function buildVisualFrameCss(scheme: 'light' | 'dark'): string {
  const isDark = scheme === 'dark'
  return `
    body {
      display: block;
      width: 100%;
      box-sizing: border-box;
      margin: 0;
      color-scheme: ${scheme};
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

function VisualWidgetSandbox({
  widgetCode,
  scheme,
  maxHeight,
}: {
  widgetCode: string
  scheme: 'light' | 'dark'
  maxHeight?: number
}) {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [height, setHeight] = useState(112)
  const nonce = useMemo(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''), [])
  const srcDoc = useMemo(() => {
    const clean = sanitizeVisualWidgetHtml(widgetCode)
    // The opaque-origin frame permits only this measurement script. Chart markup cannot run scripts.
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${visualWidgetContentPolicy(nonce)}">
      <style>${buildVisualFrameCss(scheme)}</style></head><body><div class="rs-vw-stage" id="rs-vw-stage">${clean}</div>
      <script nonce="${nonce}">
        const stage = document.getElementById('rs-vw-stage');
        const measure = () => parent.postMessage({frame: '${nonce}', height: stage.scrollHeight}, '*');
        new ResizeObserver(measure).observe(stage);
        document.addEventListener('click', event => {
          const link = event.target.closest?.('a');
          if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault();
        });
        measure();
      </script></body></html>`
  }, [widgetCode, scheme, nonce])

  useEffect(() => {
    const onResize = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow || event.origin !== 'null' || event.data?.frame !== nonce) return
      const next = event.data.height
      if (Number.isFinite(next)) setHeight(Math.max(48, Math.min(maxHeight ?? 680, Math.ceil(next) + 2)))
    }
    window.addEventListener('message', onResize)
    return () => window.removeEventListener('message', onResize)
  }, [nonce, maxHeight])

  return <iframe ref={frameRef} data-rs-visual-sandbox title="图表预览" sandbox="allow-scripts" referrerPolicy="no-referrer"
    srcDoc={srcDoc} loading="lazy" style={{ display: 'block', width: '100%', minWidth: 0, height, border: 0 }} />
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
    starred?: boolean
    sourceKind?: 'chat_reply' | 'manual_import'
    sessionId?: string
    turn?: number
    createdAt?: number
  }
  surface: 'turn_tail' | 'rs_panel' | 'quick_hub' | 'sidebar_tab' | 'workspace'
  savedId?: string
  starred?: boolean
  highlighted?: boolean
  defaultExpanded?: boolean
  onSavedChange?: () => void
  onDeleteSaved?: (id: string) => void
  onUpdateTags?: (id: string, tags: string[]) => void
  onPreviewChange?: (open: boolean) => void
}

export function VisualReplyCard({
  uiStore,
  widget,
  surface,
  savedId,
  starred,
  highlighted,
  defaultExpanded = true,
  onSavedChange,
  onDeleteSaved,
  onUpdateTags,
  onPreviewChange,
}: VisualReplyCardProps) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [lightboxOpen, setLightbox] = useState(false)
  const [savingChart, setSavingChart] = useState(false)
  const [addingSynapse, setAddingSynapse] = useState(false)
  const [confirmingStarredDelete, setConfirmingStarredDelete] = useState(false)
  const [tagDraft, setTagDraft] = useState('')
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const cardRef = useRef<HTMLElement | null>(null)
  const setLightboxOpen = useCallback((open: boolean) => {
    setLightbox(open)
    onPreviewChange?.(open)
  }, [onPreviewChange])

  const deterministicDocId =
    savedId || (widget.id.startsWith('vchart-') ? widget.id : `vchart-${widget.id}`)
  const isStarred =
    typeof starred === 'boolean'
      ? starred
      : typeof widget.starred === 'boolean'
        ? widget.starred
        : uiStore.isVisualWidgetStarred(widget.id)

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
  }, [lightboxOpen, setLightboxOpen])

  const handleToggleStar = async () => {
    if (savingChart) return
    setSavingChart(true)
    try {
      const nextStar = !isStarred
      const res = await rsApi.setVisualChartStarred(deterministicDocId, nextStar, {
        title: widget.title,
        summary: widget.summary,
        kind: widget.kind,
        widgetCode: widget.widgetCode,
        tags: widget.tags?.length ? widget.tags : ['可视化回复'],
        sessionId: widget.sessionId,
        turn: widget.turn,
        createdAt: widget.createdAt,
      })
      if (!res.chart) throw new Error('图表已不可用')
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
      uiStore.bumpRefresh()
      uiStore.showToast(nextStar ? '已收藏至收藏图表库' : '已取消收藏（仍保留在历史记录中）')
      onSavedChange?.()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '操作收藏状态失败')
    } finally {
      setSavingChart(false)
    }
  }

  const handleTriggerDelete = async () => {
    const targetId = savedId || widget.id
    if (onDeleteSaved) {
      onDeleteSaved(targetId)
      setConfirmingStarredDelete(false)
      return
    }
    await uiStore.dismissVisualWidgets(targetId)
    setConfirmingStarredDelete(false)
  }

  const handleAddToSynapse = async () => {
    if (addingSynapse) return
    setAddingSynapse(true)
    try {
      const textSummary = widget.summary
        ? `【可视画布】${widget.title}\n要点：${widget.summary}`
        : `【可视画布】${widget.title}`
      const res = await rsApi.upsertSynapse({
        title: widget.title,
        content: textSummary,
        sourceTitle: widget.sessionId ? `DSH 对话 #${widget.turn ?? 1}` : '可视画布',
        sourceRef: widget.sessionId ? `dsh-session://${widget.sessionId}` : undefined,
        tags: ['可视画布', ...(widget.tags ?? [])].slice(0, 6),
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

  const kindLabel = KIND_LABELS[widget.kind] || '可视画布'
  const showTurnPrefix = surface === 'turn_tail' || surface === 'rs_panel'
  const needsConfirmBeforeDelete =
    isStarred && (surface === 'turn_tail' || surface === 'rs_panel' || surface === 'quick_hub')

  return (
    <>
      <section
        ref={cardRef}
        className="rs-root rs-card"
        aria-label={`可视画布：${widget.title}`}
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
            {widget.sourceKind === 'manual_import' && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 6px',
                  borderRadius: 999,
                  background: 'var(--rs-surface)',
                  border: '1px solid var(--rs-border)',
                  color: 'var(--rs-ink-3)',
                  flexShrink: 0,
                }}
              >
                手动导入
              </span>
            )}
            {typeof widget.turn === 'number' && surface !== 'turn_tail' && surface !== 'rs_panel' && (
              <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', flexShrink: 0 }}>第 {widget.turn} 轮</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
            {/* Module H2: Bidirectional bookmark button available across ALL surfaces including workspace */}
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              data-active={isStarred ? 'true' : 'false'}
              disabled={savingChart}
              aria-pressed={isStarred}
              aria-label={isStarred ? '取消收藏图表' : '收藏图表'}
              title={isStarred ? '已收藏至收藏图表库（再次点击取消收藏并保留在历史中）' : '收藏至 ReadingSpace 收藏图表库'}
              onClick={() => void handleToggleStar()}
              style={{
                padding: '3px 7px',
                fontSize: 11.5,
                color: isStarred ? 'var(--rs-accent, #2563eb)' : undefined,
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={isStarred ? 'check' : 'star'}
                label={isStarred ? '已收藏' : '收藏图表'}
                size={12}
              />
            </button>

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

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="定点加入导图或跨空间流转"
              title="将可视化图表（含高清图表快照）定点挂入思维导图节点、文献批注或闪念待办"
              onClick={() =>
                uiStore.openTransferModal(
                  {
                    title: widget.title,
                    content: widget.summary ? `${widget.title}\n${widget.summary}` : widget.title,
                    sourceTitle: widget.sessionId ? `DSH 对话 #${widget.turn ?? 1}` : '可视画布',
                    widgetCode: widget.widgetCode,
                    widgetKind: widget.kind,
                    tags: ['可视画布', ...(widget.tags ?? [])].slice(0, 6),
                  },
                  'mind',
                )
              }
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="mind"
                label="入导图"
                size={12}
              />
            </button>

            {(surface === 'turn_tail' || surface === 'rs_panel' || surface === 'quick_hub') && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="侧栏查看"
                title="在右侧栏「可视画布」Tab 中打开查看"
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

            {/* Module H3: Universal delete action across inline chat, quick hub, session, history & saved views */}
            {confirmingStarredDelete ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  aria-label="确认删除已收藏图表"
                  title="确认从收藏库与对话中一并移除该图表"
                  onClick={() => void handleTriggerDelete()}
                  style={{ padding: '3px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认删除" size={11} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="取消删除图表"
                  title="取消"
                  onClick={() => setConfirmingStarredDelete(false)}
                  style={{ padding: '3px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="删除图表"
                title="移除此图表并记入本地删除墓碑（刷新或重开会话不再回弹）"
                onClick={() => {
                  if (needsConfirmBeforeDelete) setConfirmingStarredDelete(true)
                  else void handleTriggerDelete()
                }}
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
            <VisualWidgetSandbox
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
                    title="为图表添加 #标签"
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
                  {/* Module H2: Bookmark toggle directly inside fullscreen Lightbox header */}
                  <button
                    type="button"
                    className={isStarred ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
                    disabled={savingChart}
                    aria-pressed={isStarred}
                    aria-label={isStarred ? '取消收藏图表' : '收藏图表'}
                    title={isStarred ? '已收藏至收藏图表库（点击取消收藏）' : '收藏此图表至收藏图表库'}
                    onClick={() => void handleToggleStar()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={isStarred ? 'check' : 'star'}
                      label={isStarred ? '已收藏' : '收藏图表'}
                      size={12.5}
                    />
                  </button>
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
              <VisualWidgetSandbox widgetCode={widget.widgetCode} scheme={scheme} />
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
    const rawList = sid ? ui.sessionVisualWidgets[sid] ?? [] : []
    return [...rawList].filter((w) => !uiStore.isVisualWidgetDismissed(w.id)).reverse()
  }, [ui.activeChatSessionId, ui.sessionVisualWidgets, ui.dismissedVisualWidgetIds, uiStore])

  const [subTab, setSubTab] = useState<VisualChartSubTab>(() =>
    standaloneSidebarTab ? 'session' : sessionWidgets.length > 0 ? 'session' : 'saved',
  )
  const [allCharts, setAllCharts] = useState<VisualChartDoc[]>([])
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [kindFilter, setKindFilter] = useState<VisualChartKind | 'all'>('all')
  const [focusChartId, setFocusChartId] = useState<string | null>(null)
  const [openSavedPreviewId, setOpenSavedPreviewId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmClearUnstarred, setConfirmClearUnstarred] = useState(false)

  // Module H4: External SVG / HTML Chart Import Modal State
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importTitle, setImportTitle] = useState('')
  const [importSummary, setImportSummary] = useState('')
  const [importKind, setImportKind] = useState<VisualChartKind>('diagram')
  const [importTagsText, setImportTagsText] = useState('手动导入')
  const [importCode, setImportCode] = useState('')
  const [importingBusy, setImportingBusy] = useState(false)

  const lastAppliedSeqRef = useRef<number>(0)

  const loadAllCharts = useCallback(async () => {
    try {
      const res = await rsApi.listVisualCharts()
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
    } catch {
      /* ignore */
    }
  }, [uiStore])

  useEffect(() => {
    void loadAllCharts()
  }, [loadAllCharts, ui.refreshTick])

  useEffect(() => {
    const target = ui.chartsTarget
    if (!target || target.seq === lastAppliedSeqRef.current) return
    lastAppliedSeqRef.current = target.seq
    if (target.openImporter) setImportModalOpen(true)
    if (target.subTab) {
      setSubTab(target.subTab)
      setSelectedIds([])
      setConfirmClearUnstarred(false)
    }
    if (target.tagFilter !== undefined) setTagFilter(target.tagFilter)
    if (target.focusChartId) {
      setQuery('')
      setKindFilter('all')
      if (target.tagFilter === undefined) setTagFilter('')
      setFocusChartId(target.focusChartId)
    }
  }, [ui.chartsTarget])

  const starredCharts = useMemo(() => allCharts.filter((c) => c.starred !== false), [allCharts])
  const unstarredHistoryCount = useMemo(
    () => allCharts.filter((c) => c.starred === false).length,
    [allCharts],
  )

  const chartBySourceWidgetId = useMemo(() => {
    const map = new Map<string, VisualChartDoc>()
    for (const c of allCharts) {
      map.set(c.id, c)
      if (c.id.startsWith('vchart-')) {
        map.set(c.id.slice('vchart-'.length), c)
      }
    }
    return map
  }, [allCharts])

  const allStarredTags = useMemo(() => {
    const set = new Set<string>()
    for (const c of starredCharts) {
      for (const t of c.tags) set.add(t)
    }
    return Array.from(set)
  }, [starredCharts])

  const qLower = query.trim().toLowerCase()

  const filteredSessionWidgets = useMemo(() => {
    return sessionWidgets.filter((w) => {
      if (kindFilter !== 'all' && w.kind !== kindFilter) return false
      if (qLower && !`${w.title}\n${w.summary ?? ''}`.toLowerCase().includes(qLower)) return false
      return true
    })
  }, [sessionWidgets, kindFilter, qLower])

  const filteredHistoryCharts = useMemo(() => {
    return allCharts.filter((c) => {
      if (kindFilter !== 'all' && c.kind !== kindFilter) return false
      if (qLower && !`${c.title}\n${c.summary ?? ''}\n${c.tags.join(' ')}`.toLowerCase().includes(qLower)) {
        return false
      }
      return true
    })
  }, [allCharts, kindFilter, qLower])

  const filteredSavedCharts = useMemo(() => {
    return allCharts.filter((c) => {
      if (c.id === openSavedPreviewId) return true
      if (c.starred === false) return false
      if (kindFilter !== 'all' && c.kind !== kindFilter) return false
      if (tagFilter && !c.tags.includes(tagFilter)) return false
      if (qLower && !`${c.title}\n${c.summary ?? ''}\n${c.tags.join(' ')}`.toLowerCase().includes(qLower)) {
        return false
      }
      return true
    })
  }, [allCharts, kindFilter, tagFilter, qLower, openSavedPreviewId])

  const handleDeleteSingle = async (id: string) => {
    try {
      const res = await rsApi.deleteVisualChart(id)
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds ?? [id])
      setSelectedIds((prev) => prev.filter((x) => x !== id))
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast('已删除图表')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '删除图表失败')
    }
  }

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return
    try {
      const res = await rsApi.batchDeleteVisualCharts(selectedIds)
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds ?? selectedIds)
      const count = selectedIds.length
      setSelectedIds([])
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast(`已删除 ${res.removedCount || count} 张图表`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '批量删除失败')
    }
  }

  const handleBatchBookmark = async () => {
    if (selectedIds.length === 0) return
    try {
      let latestList = allCharts
      let latestDismissed: string[] | undefined
      for (const targetId of selectedIds) {
        const fromSession = sessionWidgets.find((w) => w.id === targetId || `vchart-${w.id}` === targetId)
        const fromHistory = allCharts.find((c) => c.id === targetId)
        const docPayload = fromHistory ?? (fromSession
          ? {
              title: fromSession.title,
              summary: fromSession.summary,
              kind: fromSession.kind,
              widgetCode: fromSession.widgetCode,
              tags: ['可视化回复'],
              sessionId: fromSession.sessionId,
              turn: fromSession.turn,
              createdAt: fromSession.createdAt,
            }
          : undefined)
        const res = await rsApi.setVisualChartStarred(targetId, true, docPayload)
        latestList = res.visualCharts
        latestDismissed = res.dismissedVisualWidgetIds
      }
      setAllCharts(latestList)
      uiStore.syncVisualChartCatalogMeta(latestList, latestDismissed)
      const n = selectedIds.length
      setSelectedIds([])
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast(`已将 ${n} 张图表批量收藏至收藏图表库`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '批量收藏失败')
    }
  }

  const handleBatchAddToSynapse = async () => {
    const pickedDocs: Array<{ title: string; summary?: string; tags: string[] }> = []
    for (const id of selectedIds) {
      const doc = allCharts.find((c) => c.id === id) ?? chartBySourceWidgetId.get(id)
      if (doc) {
        pickedDocs.push({ title: doc.title, summary: doc.summary, tags: doc.tags })
        continue
      }
      const sw = sessionWidgets.find((w) => w.id === id)
      if (sw) {
        pickedDocs.push({ title: sw.title, summary: sw.summary, tags: [] })
      }
    }
    if (pickedDocs.length === 0) return
    try {
      let latestCount = ui.synapseStagingBadge
      for (const c of pickedDocs) {
        const res = await rsApi.upsertSynapse({
          title: c.title,
          content: c.summary ? `【可视画布】${c.title}\n要点：${c.summary}` : `【可视画布】${c.title}`,
          sourceTitle: '可视画布',
          tags: ['可视画布', ...c.tags].slice(0, 6),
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

  const handleClearUnstarredHistory = async () => {
    try {
      const res = await rsApi.clearUnstarredVisualCharts()
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
      setConfirmClearUnstarred(false)
      setSelectedIds([])
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast(
        res.removedCount > 0
          ? `已清理 ${res.removedCount} 张未收藏历史图表（已收藏图表完整保留）`
          : '当前没有待清理的未收藏历史图表',
      )
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '清理历史图表失败')
    }
  }

  const handleUpdateTags = async (id: string, nextTags: string[]) => {
    const target = allCharts.find((c) => c.id === id)
    if (!target) return
    try {
      const res = await rsApi.saveVisualChart({
        id: target.id,
        title: target.title,
        summary: target.summary,
        kind: target.kind,
        widgetCode: target.widgetCode,
        tags: nextTags,
        starred: target.starred,
        sourceKind: target.sourceKind,
        sessionId: target.sessionId,
        turn: target.turn,
        linkedArchiveId: target.linkedArchiveId,
      })
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '更新标签失败')
    }
  }

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.(svg|html|htm)$/i.test(file.name) || file.size > MAX_VISUAL_WIDGET_BYTES) {
      uiStore.showToast('请选择不超过 160 KB 的 SVG 或 HTML 文件')
      return
    }
    try {
      setImportCode(await file.text())
      const stem = file.name.replace(/\.(svg|html|htm)$/i, '').trim()
      setImportTitle((title) => title.trim() ? title : stem.slice(0, 80))
    } catch {
      uiStore.showToast('无法读取图表文件')
    }
  }

  const sanitizedImportPreview = useMemo(
    () => (importCode.trim() ? sanitizeVisualWidgetHtml(importCode) : ''),
    [importCode],
  )

  const handleConfirmImportChart = async () => {
    if (!importTitle.trim()) {
      uiStore.showToast('请填写图表标题')
      return
    }
    if (new TextEncoder().encode(importCode).length > MAX_VISUAL_WIDGET_BYTES) {
      uiStore.showToast('图表代码超过 160 KB')
      return
    }
    if (!sanitizedImportPreview) {
      uiStore.showToast('请输入或选择有效的 SVG / HTML 图表片段（不含脚本标签）')
      return
    }
    setImportingBusy(true)
    try {
      const parsedTags = Array.from(
        new Set(
          importTagsText
            .split(/[\s,，;；]+/)
            .map((t) => t.replace(/^#+/, '').trim())
            .filter(Boolean),
        ),
      )
      const res = await rsApi.saveVisualChart({
        title: importTitle.trim(),
        summary: importSummary.trim() || undefined,
        kind: importKind,
        widgetCode: sanitizedImportPreview,
        tags: parsedTags.length > 0 ? parsedTags : ['手动导入'],
        starred: true,
        sourceKind: 'manual_import',
      })
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
      setImportModalOpen(false)
      setImportTitle('')
      setImportSummary('')
      setImportCode('')
      setImportTagsText('手动导入')
      setQuery('')
      setTagFilter('')
      setKindFilter('all')
      setSelectedIds([])
      setSubTab('saved')
      setFocusChartId(res.chart.id)
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast(`已导入《${res.chart.title}》至收藏图表库`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '导入图表失败')
    } finally {
      setImportingBusy(false)
    }
  }

  const handleJumpToSettings = () => {
    uiStore.navigateToSettings('ai', { focusSection: 'chat-integration' })
    onOpenSettingsInWorkspace?.()
  }

  const switchSubTab = (next: VisualChartSubTab) => {
    setSubTab(next)
    setOpenSavedPreviewId(null)
    setSelectedIds([])
    setConfirmClearUnstarred(false)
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

  const currentSelectableIds =
    subTab === 'session'
      ? filteredSessionWidgets.map((w) => w.id)
      : subTab === 'history'
        ? filteredHistoryCharts.map((c) => c.id)
        : filteredSavedCharts.map((c) => c.id)

  const contentBody = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: standaloneSidebarTab ? 12 : 0 }}>
      <div className="rs-page-header">
        {/* Row 1 (Fixed Slot Formula): Search -> Kind Filter -> Import -> Batch/Clear -> Settings */}
        <div className="rs-toolbar-row">
          <input
            type="search"
            className="rs-input"
            value={query}
            placeholder={
              subTab === 'session'
                ? '搜索本对话图表标题或要点…'
                : subTab === 'history'
                  ? '搜索全部历史图表标题、要点或标签…'
                  : '搜索收藏图表标题、要点或 #标签…'
            }
            aria-label="搜索可视画布"
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: '1 1 190px', minWidth: 0, maxWidth: 320 }}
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

          <button
            type="button"
            className={importModalOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            aria-label="导入外部图表"
            title="选择本地 .svg / .html 文件或直接粘贴代码导入收藏图表库"
            onClick={() => setImportModalOpen((v) => !v)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="upload"
              label="导入图表"
              size={12}
            />
          </button>

          {currentSelectableIds.length > 0 && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="全选当前列表图表"
              title="勾选当前筛选结果中的全部图表"
              onClick={() => setSelectedIds(currentSelectableIds)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="全选" size={11.5} />
            </button>
          )}

          {subTab === 'history' && unstarredHistoryCount > 0 && (
            confirmClearUnstarred ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  aria-label={`确认清理 ${unstarredHistoryCount} 张未收藏历史图表`}
                  title="仅清理未收藏的历史记录，已标星收藏的图表完整保留"
                  onClick={() => void handleClearUnstarredHistory()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={`确认清理 (${unstarredHistoryCount})`}
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="取消清理历史图表"
                  title="取消"
                  onClick={() => setConfirmClearUnstarred(false)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="rs-btn rs-btn-danger-outline"
                aria-label="清理未收藏历史"
                title="清空全部未收藏的过渡历史图表（已收藏至收藏图表库的条目完整保留）"
                onClick={() => setConfirmClearUnstarred(true)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="trash"
                  label={`清理未收藏历史 (${unstarredHistoryCount})`}
                  size={11.5}
                />
              </button>
            )
          )}

          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="可视化回复设置"
            title="前往设置面板调整可视化回复生成模式、自动保存历史与展示位置"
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

        {/* Row 2 (Compact Left-Aligned): Three-Tier Lifecycle Tabs + Live Mode Status + Tag Pills */}
        <div className="rs-toolbar-row">
          <div className="rs-segmented" role="tablist" aria-label="可视画布范围切换">
            <button
              type="button"
              role="tab"
              aria-label={`当前对话 (${sessionWidgets.length})`}
              title="当前对话"
              aria-selected={subTab === 'session'}
              className="rs-segmented-item"
              data-active={subTab === 'session'}
              onClick={() => switchSubTab('session')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="messageSquare"
                label={`当前对话 (${sessionWidgets.length})`}
                size={12}
              />
            </button>
            <button
              type="button"
              role="tab"
              aria-label={`全部历史 (${allCharts.length})`}
              title="全部历史"
              aria-selected={subTab === 'history'}
              className="rs-segmented-item"
              data-active={subTab === 'history'}
              onClick={() => switchSubTab('history')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="clock"
                label={`全部历史 (${allCharts.length})`}
                size={12}
              />
            </button>
            <button
              type="button"
              role="tab"
              aria-label={`收藏图表库 (${starredCharts.length})`}
              title="收藏图表库"
              aria-selected={subTab === 'saved'}
              className="rs-segmented-item"
              data-active={subTab === 'saved'}
              onClick={() => switchSubTab('saved')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label={`收藏图表库 (${starredCharts.length})`}
                size={12}
              />
            </button>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              height: 30,
              boxSizing: 'border-box',
              gap: 5,
              padding: '0 9px',
              borderRadius: 'var(--rs-radius-ctrl)',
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

          {subTab === 'saved' && allStarredTags.length > 0 && (
            <>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={tagFilter === '' ? 'true' : 'false'}
                aria-label="全部标签"
                title="显示全部标签"
                onClick={() => setTagFilter('')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label="全部标签" size={11.5} />
              </button>
              {allStarredTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={tagFilter === t ? 'true' : 'false'}
                  aria-label={`筛选标签 ${t}`}
                  title={`按标签 #${t} 筛选`}
                  onClick={() => setTagFilter(tagFilter === t ? '' : t)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${t}`} size={11.5} />
                </button>
              ))}
            </>
          )}
        </div>

        {selectedIds.length > 0 && (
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
            {subTab !== 'saved' && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="批量收藏"
                title="将所选图表批量标星加入收藏图表库"
                onClick={() => void handleBatchBookmark()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="star" label="批量收藏" size={12} />
              </button>
            )}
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
              title="批量删除所选图表并写入删除墓碑"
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

      {/* Module H4: Dual-Channel External SVG / HTML Chart Importer Drawer */}
      {importModalOpen && (
        <section
          className="rs-card"
          role="region"
          aria-label="导入图表至收藏图表库"
          style={{
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            border: '1.5px solid var(--rs-accent, #2563eb)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 650, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <RsIcon name="upload" mode={ui.iconStyle} size={14.5} />
                <span>导入外部 SVG / HTML 图表至收藏图表库</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                支持选择本地 <code>.svg</code> / <code>.html</code> 文件或直接粘贴内联代码，自动执行安全清洗并在下方沙盒实时预览
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭导入图表面板"
              title="关闭"
              onClick={() => setImportModalOpen(false)}
              style={{ padding: 4 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="rs-btn rs-btn-secondary" title="选择本地 .svg 或 .html 图表文件" style={{ cursor: 'pointer' }}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label="选择 .svg / .html 文件" size={12} />
              <input
                type="file"
                accept=".svg,.html,.htm,image/svg+xml,text/html"
                onChange={handleImportFileChange}
                style={{ display: 'none' }}
              />
            </label>
            <input
              type="text"
              className="rs-input"
              aria-label="导入图表标题"
              placeholder="图表标题（必填，选文件时可自动回填）"
              value={importTitle}
              onChange={(e) => setImportTitle(e.target.value)}
              style={{ flex: '2 1 180px', minWidth: 140 }}
            />
            <select
              className="rs-input"
              aria-label="导入图表类型"
              value={importKind}
              onChange={(e) => setImportKind(e.target.value as VisualChartKind)}
              style={{ width: 'auto', minWidth: 110 }}
            >
              {(Object.entries(KIND_LABELS) as Array<[VisualChartKind, string]>).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="rs-input"
              aria-label="导入图表标签"
              placeholder="初始 #标签（空格分隔）"
              value={importTagsText}
              onChange={(e) => setImportTagsText(e.target.value)}
              style={{ flex: '1 1 130px', minWidth: 120 }}
            />
          </div>

          <input
            type="text"
            className="rs-input"
            aria-label="导入图表要点摘要"
            placeholder="可选：一句话核心要点摘要（便于全域检索与加入速记）"
            value={importSummary}
            onChange={(e) => setImportSummary(e.target.value)}
          />

          <textarea
            rows={5}
            className="rs-input"
            aria-label="粘贴图表 SVG 或 HTML 代码"
            placeholder={'粘贴 <svg viewBox="0 0 680 240">...</svg> 或语义化 HTML/CSS 片段（自动剥离 <script> 脚本）'}
            value={importCode}
            onChange={(e) => setImportCode(e.target.value)}
            style={{ width: '100%', fontFamily: 'var(--rs-font-mono)', fontSize: 12, resize: 'vertical' }}
          />

          {importCode.trim() && (
            sanitizedImportPreview ? (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px dashed var(--rs-border-strong)',
                  background: 'var(--rs-surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>实时安全沙盒预览</span>
                <VisualWidgetSandbox widgetCode={sanitizedImportPreview} scheme={scheme} maxHeight={260} />
              </div>
            ) : (
              <div role="alert" style={{ fontSize: 12, color: 'var(--rs-danger, #dc2626)' }}>
                当前内容未通过安全清洗（可能仅包含不受支持的脚本标签或内容为空），请提供有效的 SVG 或 HTML/CSS 标记。
              </div>
            )
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="取消导入图表"
              title="取消"
              onClick={() => setImportModalOpen(false)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={importingBusy || !importTitle.trim() || !sanitizedImportPreview}
              aria-label="保存至收藏库"
              title="保存图表至收藏图表库"
              onClick={() => void handleConfirmImportChart()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="save"
                label={importingBusy ? '正在保存…' : '保存至收藏库'}
                size={12}
              />
            </button>
          </div>
        </section>
      )}

      {subTab === 'session' ? (
        filteredSessionWidgets.length === 0 ? (
          <div
            className="rs-card"
            style={{ padding: '24px 18px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}
          >
            <RsIcon name="charts" mode={ui.iconStyle} size={26} />
            <div style={{ fontWeight: 600, fontSize: 14 }}>当前对话暂无可视画布内容</div>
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
              const matchedDoc = chartBySourceWidgetId.get(w.id)
              const checked = selectedIds.includes(w.id)
              return (
                <div key={`${w.sessionId}:${w.id}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--rs-ink-3)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={`选择图表 ${w.title}`}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, w.id] : prev.filter((x) => x !== w.id)))
                      }
                    />
                    <span>选择此图表</span>
                  </label>
                  <VisualReplyCard
                    uiStore={uiStore}
                    widget={{ ...w, tags: matchedDoc?.tags, starred: matchedDoc?.starred }}
                    surface={standaloneSidebarTab ? 'sidebar_tab' : 'workspace'}
                    savedId={matchedDoc?.id}
                    starred={Boolean(matchedDoc?.starred)}
                    highlighted={focusChartId === w.id}
                    onSavedChange={() => void loadAllCharts()}
                    onDeleteSaved={async (targetId) => {
                      if (!await uiStore.dismissVisualWidgets(targetId)) return
                      await loadAllCharts()
                      await onReloadOverview?.()
                    }}
                  />
                </div>
              )
            })}
          </div>
        )
      ) : subTab === 'history' ? (
        filteredHistoryCharts.length === 0 ? (
          <div
            className="rs-card"
            style={{ padding: '24px 18px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}
          >
            <RsIcon name="clock" mode={ui.iconStyle} size={24} />
            <div style={{ fontWeight: 600, fontSize: 14 }}>全部历史暂无图表记录</div>
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
              {chatSettings.visualAutoSaveHistory
                ? '当「自动保存历史对话图表」处于开启状态时，各次对话生成的图表均会自动归档至此，切换会话或重启 DSH 随时可查。'
                : '当前已在回复设置中关闭「自动保存历史对话图表」，仅手动收藏或导入的图表会保留在库中。'}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {filteredHistoryCharts.map((c) => {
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
                    surface={standaloneSidebarTab ? 'sidebar_tab' : 'workspace'}
                    savedId={c.id}
                    starred={c.starred !== false}
                    highlighted={focusChartId === c.id}
                    onSavedChange={() => void loadAllCharts()}
                    onDeleteSaved={(id) => void handleDeleteSingle(id)}
                    onUpdateTags={(id, tags) => void handleUpdateTags(id, tags)}
                  />
                </div>
              )
            })}
          </div>
        )
      ) : filteredSavedCharts.length === 0 ? (
        <div
          className="rs-card"
          style={{ padding: '24px 18px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}
        >
          <RsIcon name="star" mode={ui.iconStyle} size={24} />
          <div style={{ fontWeight: 600, fontSize: 14 }}>收藏图表库暂无匹配内容</div>
          <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
            在任意可视化回复卡片上点击「收藏图表」，或点击右上角「导入图表」选择本地 SVG / HTML 文件即可跨会话沉淀至此。
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="打开导入图表面板"
            title="导入本地 SVG / HTML 图表"
            onClick={() => setImportModalOpen(true)}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label="导入图表" size={12} />
          </button>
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
                  surface={standaloneSidebarTab ? 'sidebar_tab' : 'workspace'}
                  savedId={c.id}
                  starred={c.starred !== false}
                  highlighted={focusChartId === c.id}
                  onPreviewChange={(open) => setOpenSavedPreviewId(open ? c.id : null)}
                  onSavedChange={() => void loadAllCharts()}
                  onDeleteSaved={(id) => void handleDeleteSingle(id)}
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
