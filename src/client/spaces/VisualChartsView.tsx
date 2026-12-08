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
import { useI18n } from '../../i18n/index.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore, SessionVisualWidgetItem } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'

type VisualChartKindKey =
  | 'mind.charts.kinds.essence'
  | 'mind.charts.kinds.diagram'
  | 'mind.charts.kinds.comparison'
  | 'mind.charts.kinds.process'
  | 'mind.charts.kinds.chart'
  | 'mind.charts.kinds.summary'
  | 'mind.charts.kinds.interactive'

const KIND_LABEL_KEYS: Record<VisualChartKind, VisualChartKindKey> = {
  essence: 'mind.charts.kinds.essence',
  diagram: 'mind.charts.kinds.diagram',
  comparison: 'mind.charts.kinds.comparison',
  process: 'mind.charts.kinds.process',
  chart: 'mind.charts.kinds.chart',
  summary: 'mind.charts.kinds.summary',
  interactive: 'mind.charts.kinds.interactive',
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

export function VisualWidgetSandbox({
  widgetCode,
  scheme,
  maxHeight,
  initialHeight,
}: {
  widgetCode: string
  scheme: 'light' | 'dark'
  maxHeight?: number
  initialHeight?: number
}) {
  const { t } = useI18n()
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [height, setHeight] = useState(initialHeight ?? 112)
  const nonce = useMemo(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''), [])
  const srcDoc = useMemo(() => {
    const clean = sanitizeVisualWidgetHtml(widgetCode)
    // The opaque-origin frame permits only this measurement script. Chart markup cannot run scripts.
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${visualWidgetContentPolicy(nonce)}">
      <style>${buildVisualFrameCss(scheme)}</style></head><body><div class="rs-vw-stage" id="rs-vw-stage">${clean}</div>
      <script nonce="${nonce}">
        const stage = document.getElementById('rs-vw-stage');
        const measure = () => {
          const rectH = stage ? stage.getBoundingClientRect().height : 0;
          const h = Math.max(stage ? stage.scrollHeight : 0, Math.ceil(rectH));
          if (h > 24) parent.postMessage({frame: '${nonce}', height: h}, '*');
        };
        if (stage) new ResizeObserver(measure).observe(stage);
        document.addEventListener('click', event => {
          const link = event.target.closest?.('a');
          if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault();
        });
        window.addEventListener('load', measure);
        requestAnimationFrame(measure);
        setTimeout(measure, 80);
        setTimeout(measure, 240);
        measure();
      </script></body></html>`
  }, [widgetCode, scheme, nonce])

  useEffect(() => {
    const onResize = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow || event.origin !== 'null' || event.data?.frame !== nonce) return
      const next = event.data.height
      if (Number.isFinite(next) && next > 24) {
        setHeight(Math.max(48, Math.min(maxHeight ?? 820, Math.ceil(next) + 2)))
      }
    }
    window.addEventListener('message', onResize)
    return () => window.removeEventListener('message', onResize)
  }, [nonce, maxHeight])

  return <iframe ref={frameRef} data-rs-visual-sandbox title={t('mind.charts.sandboxTitle')} sandbox="allow-scripts" referrerPolicy="no-referrer"
    srcDoc={srcDoc} style={{ display: 'block', width: '100%', minWidth: 0, height, border: 0 }} />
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
    linkedArchiveId?: string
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
  const { t } = useI18n()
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
        tags: widget.tags?.length ? widget.tags : [t('mind.charts.card.defaultTagVisualReply')],
        sessionId: widget.sessionId,
        turn: widget.turn,
        createdAt: widget.createdAt,
      })
      if (!res.chart) throw new Error(t('mind.charts.card.chartUnavailableError'))
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
      uiStore.bumpRefresh()
      uiStore.showToast(nextStar ? t('mind.charts.card.starredToast') : t('mind.charts.card.unstarredToast'))
      onSavedChange?.()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.card.toggleStarFailToast'))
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
        ? t('mind.charts.card.synapseBodyWithSummary', { title: widget.title, summary: widget.summary })
        : t('mind.charts.card.synapseBodyTitleOnly', { title: widget.title })
      const res = await rsApi.upsertSynapse({
        title: widget.title,
        content: textSummary,
        sourceTitle: widget.sessionId ? t('mind.charts.card.synapseDshSource', { turn: widget.turn ?? 1 }) : t('nav.spaces.charts'),
        sourceRef: widget.sessionId ? `dsh-session://${widget.sessionId}` : undefined,
        tags: [t('nav.spaces.charts'), ...(widget.tags ?? [])].slice(0, 6),
      })
      uiStore.setBadges(ui.totalHighlightsBadge, res.synapsePrompts.length)
      uiStore.bumpRefresh()
      uiStore.showToast(t('mind.charts.card.synapseAddedToast'))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.card.synapseAddFailToast'))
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

  const kindLabel = KIND_LABEL_KEYS[widget.kind] ? t(KIND_LABEL_KEYS[widget.kind]) : t('nav.spaces.charts')
  const showTurnPrefix = surface === 'turn_tail' || surface === 'rs_panel'
  const needsConfirmBeforeDelete =
    isStarred && (surface === 'turn_tail' || surface === 'rs_panel' || surface === 'quick_hub')

  return (
    <>
      <section
        ref={cardRef}
        className="rs-root rs-card"
        aria-label={t('mind.charts.card.sectionAria', { title: widget.title })}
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
              {showTurnPrefix ? t('mind.charts.card.turnPrefix', { title: widget.title }) : widget.title}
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
                {t('mind.charts.card.manualImportBadge')}
              </span>
            )}
            {typeof widget.turn === 'number' && surface !== 'turn_tail' && surface !== 'rs_panel' && (
              <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', flexShrink: 0 }}>{t('mind.charts.card.turnNumber', { turn: widget.turn })}</span>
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
              aria-label={isStarred ? t('mind.charts.card.unstarAria') : t('mind.charts.card.starAria')}
              title={isStarred ? t('mind.charts.card.unstarTitle') : t('mind.charts.card.starTitle')}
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
                label={isStarred ? t('mind.charts.card.starredLabel') : t('mind.charts.card.starLabel')}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              disabled={addingSynapse}
              aria-label={t('mind.charts.card.addToStagingAria')}
              title={t('mind.charts.card.addToStagingTitle')}
              onClick={() => void handleAddToSynapse()}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="synapse"
                label={t('nav.staging.addToBoard')}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('mind.charts.card.transferMindAria')}
              title={t('mind.charts.card.transferMindTitle')}
              onClick={() =>
                uiStore.openTransferModal(
                  {
                    title: widget.title,
                    content: widget.summary ? `${widget.title}\n${widget.summary}` : widget.title,
                    sourceTitle: widget.sessionId ? t('mind.charts.card.synapseDshSource', { turn: widget.turn ?? 1 }) : t('nav.spaces.charts'),
                    widgetCode: widget.widgetCode,
                    widgetKind: widget.kind,
                    tags: [t('nav.spaces.charts'), ...(widget.tags ?? [])].slice(0, 6),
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
                label={t('mind.charts.card.transferMindShort')}
                size={12}
              />
            </button>

            {(surface === 'turn_tail' || surface === 'rs_panel' || surface === 'quick_hub') && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('mind.charts.card.openSidebarAria')}
                title={t('mind.charts.card.openSidebarTitle')}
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
                  label={t('mind.charts.card.openSidebarLabel')}
                  size={12}
                />
              </button>
            )}

            {(surface === 'sidebar_tab' || surface === 'workspace') && widget.linkedArchiveId && (
              <>
                {widget.kind === 'essence' && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('mind.charts.card.openEssenceAria')}
                    title={t('mind.charts.card.openEssenceTitle')}
                    onClick={() => {
                      if (surface === 'workspace') {
                        uiStore.navigateToEssenceDoc(widget.linkedArchiveId!)
                      } else {
                        uiStore.openReaderInMiniPanel(`essence:${widget.linkedArchiveId!}`, undefined, { fromChat: true })
                      }
                    }}
                    style={{ padding: '3px 7px', fontSize: 11.5, color: 'var(--rs-accent, #2563eb)' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="fileText"
                      label={t('mind.charts.card.openEssenceLabel')}
                      size={12}
                    />
                  </button>
                )}
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('mind.charts.card.openBookAria')}
                  title={t('mind.charts.card.openBookTitle')}
                  onClick={() => {
                    if (surface === 'workspace') {
                      uiStore.navigateToReader(widget.linkedArchiveId!)
                    } else {
                      uiStore.openReaderInMiniPanel(widget.linkedArchiveId!, undefined, { fromChat: true })
                    }
                  }}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="reader"
                    label={t('mind.charts.card.openBookLabel')}
                    size={12}
                  />
                </button>
              </>
            )}

            {(surface === 'sidebar_tab' || surface === 'workspace') && widget.sessionId && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('mind.charts.card.jumpSessionAria')}
                title={t('mind.charts.card.jumpSessionTitle')}
                onClick={() => uiStore.jumpToDshSession(widget.sessionId!, widget.turn)}
                style={{ padding: '3px 7px', fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="messageSquare"
                  label={t('mind.charts.card.jumpSessionLabel')}
                  size={12}
                />
              </button>
            )}

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('mind.charts.card.exportAria')}
              title={t('mind.charts.card.exportTitle')}
              onClick={() => downloadVisualWidgetFile(widget.title, widget.widgetCode)}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="download"
                label={t('mind.charts.card.exportShort')}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('mind.charts.card.enlargeAria')}
              title={t('mind.charts.card.enlargeTitle')}
              onClick={() => setLightboxOpen(true)}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="fullscreen"
                label={t('mind.charts.card.enlargeShort')}
                size={12}
              />
            </button>

            {/* Module H3: Universal delete action across inline chat, quick hub, session, history & saved views */}
            {confirmingStarredDelete ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  aria-label={t('mind.charts.card.confirmDeleteStarredAria')}
                  title={t('mind.charts.card.confirmDeleteStarredTitle')}
                  onClick={() => void handleTriggerDelete()}
                  style={{ padding: '3px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('mind.charts.card.confirmDeleteLabel')} size={11} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('mind.charts.card.cancelDeleteAria')}
                  title={t('common.action.cancel')}
                  onClick={() => setConfirmingStarredDelete(false)}
                  style={{ padding: '3px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('mind.charts.card.deleteAria')}
                title={t('mind.charts.card.deleteTitle')}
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
                  label={t('common.action.delete')}
                  size={12}
                />
              </button>
            )}

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={expanded ? t('mind.charts.card.collapseAria') : t('mind.charts.card.expandAria')}
              title={expanded ? t('mind.charts.card.collapseTitle') : t('mind.charts.card.expandTitle')}
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              style={{ padding: '3px 7px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={expanded ? 'chevronUp' : 'chevronDown'}
                label={expanded ? t('mind.charts.card.collapseShort') : t('mind.charts.card.expandShort')}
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
              maxHeight={surface === 'quick_hub' ? 380 : widget.kind === 'essence' ? 860 : undefined}
              initialHeight={widget.kind === 'essence' ? 460 : undefined}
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
                {(widget.tags ?? []).map((tag) => (
                  <span
                    key={tag}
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
                    <span>#{tag}</span>
                    <button
                      type="button"
                      aria-label={t('mind.charts.card.removeTagAria', { tag })}
                      title={t('mind.charts.card.removeTagTitle', { tag })}
                      onClick={() => onUpdateTags(savedId, (widget.tags ?? []).filter((x) => x !== tag))}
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
                      placeholder={t('mind.charts.card.tagPlaceholder')}
                      aria-label={t('mind.charts.card.tagInputAria')}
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
                      aria-label={t('mind.charts.card.confirmAddTagAria')}
                      title={t('mind.charts.card.confirmAddTagAria')}
                      onClick={handleAddTag}
                      style={{ padding: '2px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('mind.charts.card.confirmAddTagShort')} size={11} />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('mind.charts.card.addTagAria')}
                    title={t('mind.charts.card.addTagTitle')}
                    onClick={() => setTagInputOpen(true)}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={t('mind.charts.card.addTagShort')} size={11} />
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
            aria-label={t('mind.charts.card.lightboxAria', { title: widget.title })}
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
                    aria-label={isStarred ? t('mind.charts.card.unstarAria') : t('mind.charts.card.starAria')}
                    title={isStarred ? t('mind.charts.card.lightboxUnstarTitle') : t('mind.charts.card.lightboxStarTitle')}
                    onClick={() => void handleToggleStar()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={isStarred ? 'check' : 'star'}
                      label={isStarred ? t('mind.charts.card.starredLabel') : t('mind.charts.card.starLabel')}
                      size={12.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label={t('mind.charts.card.exportAria')}
                    title={t('mind.charts.card.lightboxExportTitle')}
                    onClick={() => downloadVisualWidgetFile(widget.title, widget.widgetCode)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label={t('mind.charts.card.exportShort')} size={12.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('mind.charts.card.lightboxCloseAria')}
                    title={t('mind.charts.card.lightboxCloseAria')}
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
  const { t } = useI18n()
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
  const [importTagsText, setImportTagsText] = useState(() => t('mind.charts.card.manualImportBadge'))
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
      for (const tag of c.tags) set.add(tag)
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
      uiStore.showToast(t('mind.charts.space.deletedToast'))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.deleteFailToast'))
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
      uiStore.showToast(t('mind.charts.space.batchDeletedToast', { count: res.removedCount || count }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.batchDeleteFailToast'))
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
              tags: [t('mind.charts.card.defaultTagVisualReply')],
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
      uiStore.showToast(t('mind.charts.space.batchBookmarkedToast', { count: n }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.batchBookmarkFailToast'))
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
          content: c.summary
            ? t('mind.charts.card.synapseBodyWithSummary', { title: c.title, summary: c.summary })
            : t('mind.charts.card.synapseBodyTitleOnly', { title: c.title }),
          sourceTitle: t('nav.spaces.charts'),
          tags: [t('nav.spaces.charts'), ...c.tags].slice(0, 6),
        })
        latestCount = res.synapsePrompts.length
      }
      uiStore.setBadges(ui.totalHighlightsBadge, latestCount)
      setSelectedIds([])
      uiStore.bumpRefresh()
      uiStore.showToast(t('mind.charts.card.synapseAddedToast'))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.batchStagingFailToast'))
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
          ? t('mind.charts.space.clearedUnstarredToast', { count: res.removedCount })
          : t('mind.charts.space.noUnstarredToClearToast'),
      )
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.clearUnstarredFailToast'))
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
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.updateTagsFailToast'))
    }
  }

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.(svg|html|htm)$/i.test(file.name) || file.size > MAX_VISUAL_WIDGET_BYTES) {
      uiStore.showToast(t('mind.charts.space.importFileTooLargeToast'))
      return
    }
    try {
      setImportCode(await file.text())
      const stem = file.name.replace(/\.(svg|html|htm)$/i, '').trim()
      setImportTitle((title) => title.trim() ? title : stem.slice(0, 80))
    } catch {
      uiStore.showToast(t('mind.charts.space.importFileReadFailToast'))
    }
  }

  const sanitizedImportPreview = useMemo(
    () => (importCode.trim() ? sanitizeVisualWidgetHtml(importCode) : ''),
    [importCode],
  )

  const handleConfirmImportChart = async () => {
    if (!importTitle.trim()) {
      uiStore.showToast(t('mind.charts.space.importTitleRequiredToast'))
      return
    }
    if (new TextEncoder().encode(importCode).length > MAX_VISUAL_WIDGET_BYTES) {
      uiStore.showToast(t('mind.charts.space.importCodeTooLargeToast'))
      return
    }
    if (!sanitizedImportPreview) {
      uiStore.showToast(t('mind.charts.space.importInvalidCodeToast'))
      return
    }
    setImportingBusy(true)
    try {
      const parsedTags = Array.from(
        new Set(
          importTagsText
            .split(/[\s,，;；]+/)
            .map((tag) => tag.replace(/^#+/, '').trim())
            .filter(Boolean),
        ),
      )
      const res = await rsApi.saveVisualChart({
        title: importTitle.trim(),
        summary: importSummary.trim() || undefined,
        kind: importKind,
        widgetCode: sanitizedImportPreview,
        tags: parsedTags.length > 0 ? parsedTags : [t('mind.charts.card.manualImportBadge')],
        starred: true,
        sourceKind: 'manual_import',
      })
      setAllCharts(res.visualCharts)
      uiStore.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
      setImportModalOpen(false)
      setImportTitle('')
      setImportSummary('')
      setImportCode('')
      setImportTagsText(t('mind.charts.card.manualImportBadge'))
      setQuery('')
      setTagFilter('')
      setKindFilter('all')
      setSelectedIds([])
      setSubTab('saved')
      setFocusChartId(res.chart.id)
      uiStore.bumpRefresh()
      await onReloadOverview?.()
      uiStore.showToast(t('mind.charts.space.importedToast', { title: res.chart.title }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('mind.charts.space.importFailToast'))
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
      ? t('mind.charts.space.modeAlways')
      : chatSettings.visualReplyMode === 'on_demand'
        ? t('mind.charts.space.modeOnDemand')
        : t('mind.charts.space.modeOff')

  const modeTokenTooltip =
    chatSettings.visualReplyMode === 'always'
      ? t('mind.charts.space.modeTooltipAlways')
      : chatSettings.visualReplyMode === 'on_demand'
        ? t('mind.charts.space.modeTooltipOnDemand')
        : t('mind.charts.space.modeTooltipOff')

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
                ? t('mind.charts.space.searchSessionPlaceholder')
                : subTab === 'history'
                  ? t('mind.charts.space.searchHistoryPlaceholder')
                  : t('mind.charts.space.searchSavedPlaceholder')
            }
            aria-label={t('mind.charts.space.searchAria')}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: '1 1 190px', minWidth: 0, maxWidth: 320 }}
          />
          <select
            className="rs-input"
            aria-label={t('mind.charts.space.filterKindAria')}
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as VisualChartKind | 'all')}
            style={{ width: 'auto', minWidth: 112 }}
          >
            <option value="all">{t('mind.charts.space.filterAllKinds')}</option>
            {(Object.entries(KIND_LABEL_KEYS) as Array<[VisualChartKind, VisualChartKindKey]>).map(([k, key]) => (
              <option key={k} value={k}>
                {t(key)}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={importModalOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            aria-label={t('mind.charts.space.importBtnAria')}
            title={t('mind.charts.space.importBtnTitle')}
            onClick={() => setImportModalOpen((v) => !v)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="upload"
              label={t('mind.charts.space.importBtnLabel')}
              size={12}
            />
          </button>

          {currentSelectableIds.length > 0 && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('mind.charts.space.selectAllAria')}
              title={t('mind.charts.space.selectAllTitle')}
              onClick={() => setSelectedIds(currentSelectableIds)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('mind.charts.space.selectAllLabel')} size={11.5} />
            </button>
          )}

          {subTab === 'history' && unstarredHistoryCount > 0 && (
            confirmClearUnstarred ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  aria-label={t('mind.charts.space.confirmClearAria', { count: unstarredHistoryCount })}
                  title={t('mind.charts.space.confirmClearTitle')}
                  onClick={() => void handleClearUnstarredHistory()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={t('mind.charts.space.confirmClearLabel', { count: unstarredHistoryCount })}
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('mind.charts.space.cancelClearAria')}
                  title={t('common.action.cancel')}
                  onClick={() => setConfirmClearUnstarred(false)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="rs-btn rs-btn-danger-outline"
                aria-label={t('mind.charts.space.clearUnstarredAria')}
                title={t('mind.charts.space.clearUnstarredTitle')}
                onClick={() => setConfirmClearUnstarred(true)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="trash"
                  label={t('mind.charts.space.clearUnstarredLabel', { count: unstarredHistoryCount })}
                  size={11.5}
                />
              </button>
            )
          )}

          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={t('mind.charts.space.replySettingsAria')}
            title={t('mind.charts.space.replySettingsTitle')}
            onClick={handleJumpToSettings}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="sliders"
              label={t('mind.charts.space.replySettingsLabel')}
              size={12}
            />
          </button>
        </div>

        {/* Row 2 (Compact Left-Aligned): Three-Tier Lifecycle Tabs + Live Mode Status + Tag Pills */}
        <div className="rs-toolbar-row">
          <div className="rs-segmented" role="tablist" aria-label={t('mind.charts.space.scopeTablistAria')}>
            <button
              type="button"
              role="tab"
              aria-label={t('mind.charts.space.tabSessionCount', { count: sessionWidgets.length })}
              title={t('mind.charts.space.tabSession')}
              aria-selected={subTab === 'session'}
              className="rs-segmented-item"
              data-active={subTab === 'session'}
              onClick={() => switchSubTab('session')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="messageSquare"
                label={t('mind.charts.space.tabSessionCount', { count: sessionWidgets.length })}
                size={12}
              />
            </button>
            <button
              type="button"
              role="tab"
              aria-label={t('mind.charts.space.tabHistoryCount', { count: allCharts.length })}
              title={t('mind.charts.space.tabHistory')}
              aria-selected={subTab === 'history'}
              className="rs-segmented-item"
              data-active={subTab === 'history'}
              onClick={() => switchSubTab('history')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="clock"
                label={t('mind.charts.space.tabHistoryCount', { count: allCharts.length })}
                size={12}
              />
            </button>
            <button
              type="button"
              role="tab"
              aria-label={t('mind.charts.space.tabSavedCount', { count: starredCharts.length })}
              title={t('mind.charts.space.tabSaved')}
              aria-selected={subTab === 'saved'}
              className="rs-segmented-item"
              data-active={subTab === 'saved'}
              onClick={() => switchSubTab('saved')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label={t('mind.charts.space.tabSavedCount', { count: starredCharts.length })}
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
                aria-label={t('mind.charts.space.allTagsAria')}
                title={t('mind.charts.space.allTagsTitle')}
                onClick={() => setTagFilter('')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={t('mind.charts.space.allTagsLabel')} size={11.5} />
              </button>
              {allStarredTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={tagFilter === tag ? 'true' : 'false'}
                  aria-label={t('mind.charts.space.filterTagAria', { tag })}
                  title={t('mind.charts.space.filterTagTitle', { tag })}
                  onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag}`} size={11.5} />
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
            <span style={{ fontSize: 12, fontWeight: 600 }}>{t('mind.charts.space.selectedCount', { count: selectedIds.length })}</span>
            {subTab !== 'saved' && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('mind.charts.space.batchBookmarkAria')}
                title={t('mind.charts.space.batchBookmarkTitle')}
                onClick={() => void handleBatchBookmark()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="star" label={t('mind.charts.space.batchBookmarkLabel')} size={12} />
              </button>
            )}
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('mind.charts.space.batchStagingAria')}
              title={t('mind.charts.space.batchStagingTitle')}
              onClick={() => void handleBatchAddToSynapse()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label={t('mind.charts.space.batchStagingLabel')} size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('mind.charts.space.batchDeleteAria')}
              title={t('mind.charts.space.batchDeleteTitle')}
              onClick={() => void handleBatchDelete()}
              style={{ color: 'var(--rs-danger, #dc2626)' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('mind.charts.space.batchDeleteLabel')} size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('mind.charts.space.clearSelectAria')}
              title={t('mind.charts.space.clearSelectTitle')}
              onClick={() => setSelectedIds([])}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('mind.charts.space.clearSelectLabel')} size={12} />
            </button>
          </div>
        )}
      </div>

      {/* Module H4: Dual-Channel External SVG / HTML Chart Importer Drawer */}
      {importModalOpen && (
        <section
          className="rs-card"
          role="region"
          aria-label={t('mind.charts.space.importDrawerAria')}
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
                <span>{t('mind.charts.space.importDrawerHeading')}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('mind.charts.space.importDrawerDescBefore')} <code>.svg</code> / <code>.html</code> {t('mind.charts.space.importDrawerDescAfter')}
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('mind.charts.space.importDrawerCloseAria')}
              title={t('common.action.close')}
              onClick={() => setImportModalOpen(false)}
              style={{ padding: 4 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="rs-btn rs-btn-secondary" title={t('mind.charts.space.chooseFileTitle')} style={{ cursor: 'pointer' }}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label={t('mind.charts.space.chooseFileLabel')} size={12} />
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
              aria-label={t('mind.charts.space.importTitleAria')}
              placeholder={t('mind.charts.space.importTitlePlaceholder')}
              value={importTitle}
              onChange={(e) => setImportTitle(e.target.value)}
              style={{ flex: '2 1 180px', minWidth: 140 }}
            />
            <select
              className="rs-input"
              aria-label={t('mind.charts.space.importKindAria')}
              value={importKind}
              onChange={(e) => setImportKind(e.target.value as VisualChartKind)}
              style={{ width: 'auto', minWidth: 110 }}
            >
              {(Object.entries(KIND_LABEL_KEYS) as Array<[VisualChartKind, VisualChartKindKey]>).map(([k, key]) => (
                <option key={k} value={k}>
                  {t(key)}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="rs-input"
              aria-label={t('mind.charts.space.importTagsAria')}
              placeholder={t('mind.charts.space.importTagsPlaceholder')}
              value={importTagsText}
              onChange={(e) => setImportTagsText(e.target.value)}
              style={{ flex: '1 1 130px', minWidth: 120 }}
            />
          </div>

          <input
            type="text"
            className="rs-input"
            aria-label={t('mind.charts.space.importSummaryAria')}
            placeholder={t('mind.charts.space.importSummaryPlaceholder')}
            value={importSummary}
            onChange={(e) => setImportSummary(e.target.value)}
          />

          <textarea
            rows={5}
            className="rs-input"
            aria-label={t('mind.charts.space.importCodeAria')}
            placeholder={t('mind.charts.space.importCodePlaceholder')}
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
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('mind.charts.space.livePreviewHeading')}</span>
                <VisualWidgetSandbox widgetCode={sanitizedImportPreview} scheme={scheme} maxHeight={260} />
              </div>
            ) : (
              <div role="alert" style={{ fontSize: 12, color: 'var(--rs-danger, #dc2626)' }}>
                {t('mind.charts.space.invalidPreviewAlert')}
              </div>
            )
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('mind.charts.space.cancelImportAria')}
              title={t('common.action.cancel')}
              onClick={() => setImportModalOpen(false)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={importingBusy || !importTitle.trim() || !sanitizedImportPreview}
              aria-label={t('mind.charts.space.saveToLibraryAria')}
              title={t('mind.charts.space.saveToLibraryTitle')}
              onClick={() => void handleConfirmImportChart()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="save"
                label={importingBusy ? t('mind.charts.space.savingLabel') : t('mind.charts.space.saveToLibraryLabel')}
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
            <div style={{ fontWeight: 600, fontSize: 14 }}>{t('mind.charts.space.emptySessionTitle')}</div>
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
              {chatSettings.visualReplyMode === 'off'
                ? t('mind.charts.space.emptySessionOffDesc')
                : t('mind.charts.space.emptySessionOnDesc')}
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('mind.charts.space.configureVisualReplyAria')}
              title={t('mind.charts.space.configureVisualReplyAria')}
              onClick={handleJumpToSettings}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sliders"
                label={t('mind.charts.space.configureVisualReplyLabel')}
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
                      aria-label={t('mind.charts.space.selectChartAria', { title: w.title })}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, w.id] : prev.filter((x) => x !== w.id)))
                      }
                    />
                    <span>{t('mind.charts.space.selectChartLabel')}</span>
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
            <div style={{ fontWeight: 600, fontSize: 14 }}>{t('mind.charts.space.emptyHistoryTitle')}</div>
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
              {chatSettings.visualAutoSaveHistory
                ? t('mind.charts.space.emptyHistoryAutoOnDesc')
                : t('mind.charts.space.emptyHistoryAutoOffDesc')}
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
                      aria-label={t('mind.charts.space.selectChartAria', { title: c.title })}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))
                      }
                    />
                    <span>{t('mind.charts.space.selectChartLabel')}</span>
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
          <div style={{ fontWeight: 600, fontSize: 14 }}>{t('mind.charts.space.emptySavedTitle')}</div>
          <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', maxWidth: 420 }}>
            {t('mind.charts.space.emptySavedDesc')}
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={t('mind.charts.space.openImportAria')}
            title={t('mind.charts.space.openImportTitle')}
            onClick={() => setImportModalOpen(true)}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label={t('mind.charts.space.importBtnLabel')} size={12} />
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
                    aria-label={t('mind.charts.space.selectChartAria', { title: c.title })}
                    onChange={(e) =>
                      setSelectedIds((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))
                    }
                  />
                  <span>{t('mind.charts.space.selectChartLabel')}</span>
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
