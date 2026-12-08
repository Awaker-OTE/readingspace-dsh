import { useState, useSyncExternalStore } from 'react'
import type { AnnotationStyle, HighlightColor } from '../core/types.ts'
import { translateDynamic, type MessageKey } from '../i18n/engine.ts'
import { useI18n } from '../i18n/store.ts'
import { RsBtnLabel, RsIcon } from './icons.tsx'
import { annotationQuoteStyle, resolveColorToken, resolveStyleLabel } from './spaces/shared-styles.ts'
import type { ReadingSpaceUiStore } from './state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from './theme.tsx'

interface ToolViewBlockShape {
  isError?: boolean
  arguments?: Record<string, unknown>
  meta?: Record<string, unknown>
}

export interface ReadingSpaceToolCardProps {
  toolName: string
  block?: ToolViewBlockShape
  uiStore?: ReadingSpaceUiStore
  onOpenReader?: (target: string) => void
  onOpenMindMap?: (id: string) => void
}

const TOOL_TITLE_KEYS: Record<string, MessageKey> = {
  rs_overview: 'chat.toolCards.titles.rs_overview',
  rs_list_library: 'chat.toolCards.titles.rs_list_library',
  rs_import_url: 'chat.toolCards.titles.rs_import_url',
  rs_read_document: 'chat.toolCards.titles.rs_read_document',
  rs_search_knowledge: 'chat.toolCards.titles.rs_search_knowledge',
  rs_save_card_or_note: 'chat.toolCards.titles.rs_save_card_or_note',
  rs_upsert_mindmap: 'chat.toolCards.titles.rs_upsert_mindmap',
  rs_show_widget: 'chat.toolCards.titles.rs_show_widget',
  rs_propose_mindmap: 'chat.toolCards.titles.rs_propose_mindmap',
  rs_get_note_organize_bundle: 'chat.toolCards.titles.rs_get_note_organize_bundle',
  rs_propose_note_organization: 'chat.toolCards.titles.rs_propose_note_organization',
  rs_apply_note_organization: 'chat.toolCards.titles.rs_apply_note_organization',
  rs_propose_note_organizer_config: 'chat.toolCards.titles.rs_propose_note_organizer_config',
  rs_update_note_organizer_config: 'chat.toolCards.titles.rs_update_note_organizer_config',
}

const noopSubscribe = () => () => {}

export function ReadingSpaceToolCard({
  toolName,
  block,
  uiStore,
  onOpenReader,
  onOpenMindMap,
}: ReadingSpaceToolCardProps) {
  const { locale, t } = useI18n()
  const [expanded, setExpanded] = useState(true)
  const iconStyle = useSyncExternalStore(
    uiStore ? uiStore.subscribe : noopSubscribe,
    () => (uiStore ? uiStore.getSnapshot().iconStyle : 'lucide'),
    () => (uiStore ? uiStore.getSnapshot().iconStyle : 'lucide'),
  )
  const buttonDisplayMode = useSyncExternalStore(
    uiStore ? uiStore.subscribe : noopSubscribe,
    () => (uiStore ? uiStore.getSnapshot().buttonDisplayMode : 'both'),
    () => (uiStore ? uiStore.getSnapshot().buttonDisplayMode : 'both'),
  )
  const theme = useSyncExternalStore(
    uiStore ? uiStore.subscribe : noopSubscribe,
    () => (uiStore ? uiStore.getSnapshot().theme : 'editorial-ink'),
    () => (uiStore ? uiStore.getSnapshot().theme : 'editorial-ink'),
  )
  const colorMode = useSyncExternalStore(
    uiStore ? uiStore.subscribe : noopSubscribe,
    () => (uiStore ? uiStore.getSnapshot().colorMode : 'auto'),
    () => (uiStore ? uiStore.getSnapshot().colorMode : 'auto'),
  )
  const resolvedScheme = useResolvedColorScheme(colorMode)
  ensureRsThemeStyles()

  const meta = (block?.meta ?? {}) as Record<string, unknown>
  const args = (block?.arguments ?? {}) as Record<string, unknown>
  const isError = block?.isError === true

  const previewHighlights = Array.isArray(meta.previewHighlights)
    ? (meta.previewHighlights as Array<Record<string, unknown>>)
    : []

  const titleKey = TOOL_TITLE_KEYS[toolName]
  const resolvedTitle = titleKey ? translateDynamic(locale, titleKey) : toolName

  return (
    <div
      className="rs-root"
      data-rs-theme={theme}
      data-rs-scheme={resolvedScheme}
      style={{
        margin: '6px 0',
        borderRadius: 'var(--rs-radius-card)',
        border: `1px solid ${isError ? 'var(--rs-danger-border)' : 'var(--rs-border)'}`,
        background: 'var(--rs-surface)',
        boxShadow: 'var(--rs-shadow-card)',
        overflow: 'hidden',
        fontSize: 13,
      }}
    >
      <div
        onClick={() => setExpanded((v) => !v)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          cursor: 'pointer',
          background: 'var(--rs-surface-subtle)',
          borderBottom: expanded ? '1px solid var(--rs-border)' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 19,
              height: 19,
              borderRadius: 5,
              background: 'var(--rs-primary-bg)',
              color: 'var(--rs-primary-fg)',
              fontFamily: 'var(--rs-font-display)',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            R
          </span>
          <span>
            {resolvedTitle}
            {args.query ? ` · "${String(args.query)}"` : ''}
          </span>
        </div>
        <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
          {expanded ? t('chat.toolCards.collapseCaret') : t('chat.toolCards.expandCaret')}
        </span>
      </div>

      {expanded && (
        <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {toolName === 'rs_overview' && meta.libraryName !== undefined && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {(
                [
                  ['archive', t('chat.toolCards.statArchives'), meta.totalArchives],
                  ['highlights', t('chat.toolCards.statHighlights'), meta.totalHighlights],
                  ['synapse', t('chat.toolCards.statQuickNotes'), meta.totalQuickNotes],
                  ['mind', t('chat.toolCards.statMindMaps'), meta.totalMindMaps],
                ] as const
              ).map(([ic, lbl, val]) => (
                <span
                  key={ic}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    background: 'var(--rs-surface-subtle)',
                    border: '1px solid var(--rs-border)',
                    fontSize: 12,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <RsIcon name={ic} mode={iconStyle} size={12.5} />
                  <span>
                    {t('chat.toolCards.statColon', { label: lbl })}
                    <strong className="rs-num">{String(val ?? 0)}</strong>
                  </span>
                </span>
              ))}
            </div>
          )}

          {toolName === 'rs_search_knowledge' && previewHighlights.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {previewHighlights.map((item, idx) => {
                const st = (item.style as AnnotationStyle | undefined) ?? 'highlight'
                const col = (item.color as HighlightColor | undefined) ?? 'yellow'
                const token = resolveColorToken(col)
                return (
                  <div
                    key={String(item.id || idx)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      borderLeft: `2px solid ${token.hex}`,
                      background: 'var(--rs-surface-subtle)',
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', marginBottom: 4 }}>
                      {t('chat.toolCards.highlightHeader', {
                        style: resolveStyleLabel(st),
                        source: String(item.sourceTitle || item.filePath || ''),
                      })}
                    </div>
                    <div className="rs-reading" style={{ lineHeight: 1.55 }}>
                      <span style={annotationQuoteStyle(st, col)}>
                        {t('chat.toolCards.quoteText', { text: String(item.content ?? '') })}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {(toolName === 'rs_read_document' || toolName === 'rs_import_url') && meta.notePath !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span className="rs-display">
                {t('chat.toolCards.bookWrap', { title: String(meta.title || meta.notePath) })}
              </span>
              {onOpenReader && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('chat.turnActions.openInReader')}
                  title={t('chat.turnActions.openInReader')}
                  onClick={() => onOpenReader(String(meta.id || meta.notePath))}
                >
                  <RsBtnLabel
                    mode={buttonDisplayMode}
                    iconStyle={iconStyle}
                    icon="reader"
                    label={t('chat.turnActions.openInReader')}
                    size={12}
                  />
                </button>
              )}
            </div>
          )}

          {toolName === 'rs_upsert_mindmap' && meta.id !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ color: 'var(--rs-accent)', fontWeight: 600 }}>
                {t('chat.toolCards.mindMapWritten', { title: String(meta.title) })}
              </span>
              {onOpenMindMap && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('chat.toolCards.viewMindMap')}
                  title={t('chat.toolCards.viewMindMap')}
                  onClick={() => onOpenMindMap(String(meta.id))}
                >
                  <RsBtnLabel
                    mode={buttonDisplayMode}
                    iconStyle={iconStyle}
                    icon="mind"
                    label={t('chat.toolCards.viewMindMap')}
                    size={12}
                  />
                </button>
              )}
            </div>
          )}

          {toolName === 'rs_save_card_or_note' && meta.summary !== undefined && (
            <div style={{ fontSize: 12, color: 'var(--rs-accent)', fontWeight: 500 }}>{String(meta.summary)}</div>
          )}

          {toolName === 'rs_show_widget' && (() => {
            const vw = meta.readingSpaceVisualWidget as Record<string, unknown> | undefined
            const chartTitle = String(vw?.title ?? args.title ?? t('chat.turnActions.defaultVisualTitle'))
            const chartId = typeof vw?.id === 'string' ? vw.id : undefined
            return (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ color: 'var(--rs-accent)', fontWeight: 600 }}>
                  {t('chat.toolCards.visualGenerated', { title: chartTitle })}
                </span>
                {uiStore && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('chat.toolCards.viewChartSidebarAria')}
                    title={t('chat.toolCards.viewChartSidebarTitle')}
                    onClick={() => uiStore.openVisualChartsSidebar({ focusChartId: chartId, subTab: 'session' })}
                  >
                    <RsBtnLabel
                      mode={buttonDisplayMode}
                      iconStyle={iconStyle}
                      icon="charts"
                      label={t('chat.toolCards.viewChartSidebarLabel')}
                      size={12}
                    />
                  </button>
                )}
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}
