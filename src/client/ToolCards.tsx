import { useState, useSyncExternalStore } from 'react'
import type { AnnotationStyle, HighlightColor } from '../core/types.ts'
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

const TOOL_TITLES: Record<string, string> = {
  rs_overview: 'ReadingSpace 个人知识空间总览',
  rs_list_library: 'ReadingSpace 藏书文献检索',
  rs_import_url: 'ReadingSpace 网页正文提取入库',
  rs_read_document: 'ReadingSpace 精读文献读取',
  rs_search_knowledge: 'ReadingSpace 全空间跨维检索',
  rs_save_card_or_note: 'ReadingSpace 洞见沉淀回写',
  rs_upsert_mindmap: 'ReadingSpace 思维导图构建',
  rs_show_widget: 'ReadingSpace 可视化图表生成',
}

const noopSubscribe = () => () => {}

export function ReadingSpaceToolCard({
  toolName,
  block,
  uiStore,
  onOpenReader,
  onOpenMindMap,
}: ReadingSpaceToolCardProps) {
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
            {TOOL_TITLES[toolName] || toolName}
            {args.query ? ` · "${String(args.query)}"` : ''}
          </span>
        </div>
        <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>{expanded ? '收起 ▾' : '展开 ▸'}</span>
      </div>

      {expanded && (
        <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {toolName === 'rs_overview' && meta.libraryName !== undefined && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {(
                [
                  ['archive', '藏书文献', meta.totalArchives],
                  ['highlights', '摘录卡', meta.totalHighlights],
                  ['synapse', '闪念/待办', meta.totalQuickNotes],
                  ['mind', '思维导图', meta.totalMindMaps],
                ] as const
              ).map(([ic, lbl, val]) => (
                <span
                  key={lbl}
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
                    {lbl}：<strong className="rs-num">{String(val ?? 0)}</strong>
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
                      [{resolveStyleLabel(st)}] 《{String(item.sourceTitle || item.filePath || '')}》
                    </div>
                    <div className="rs-reading" style={{ lineHeight: 1.55 }}>
                      <span style={annotationQuoteStyle(st, col)}>“{String(item.content ?? '')}”</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {(toolName === 'rs_read_document' || toolName === 'rs_import_url') && meta.notePath !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span className="rs-display">《{String(meta.title || meta.notePath)}》</span>
              {onOpenReader && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="在阅读器中打开"
                  title="在阅读器中打开"
                  onClick={() => onOpenReader(String(meta.id || meta.notePath))}
                >
                  <RsBtnLabel
                    mode={buttonDisplayMode}
                    iconStyle={iconStyle}
                    icon="reader"
                    label="在阅读器中打开"
                    size={12}
                  />
                </button>
              )}
            </div>
          )}

          {toolName === 'rs_upsert_mindmap' && meta.id !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ color: 'var(--rs-accent)', fontWeight: 600 }}>已写入思维导图《{String(meta.title)}》</span>
              {onOpenMindMap && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="查看导图"
                  title="查看导图"
                  onClick={() => onOpenMindMap(String(meta.id))}
                >
                  <RsBtnLabel
                    mode={buttonDisplayMode}
                    iconStyle={iconStyle}
                    icon="mind"
                    label="查看导图"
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
            const chartTitle = String(vw?.title ?? args.title ?? '可视化回复')
            const chartId = typeof vw?.id === 'string' ? vw.id : undefined
            return (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ color: 'var(--rs-accent)', fontWeight: 600 }}>已生成可视化图表《{chartTitle}》</span>
                {uiStore && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="侧栏查看图表"
                    title="在右侧栏「可视化图表」Tab 中打开"
                    onClick={() => uiStore.openVisualChartsSidebar({ focusChartId: chartId, subTab: 'session' })}
                  >
                    <RsBtnLabel
                      mode={buttonDisplayMode}
                      iconStyle={iconStyle}
                      icon="charts"
                      label="侧栏查看"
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
