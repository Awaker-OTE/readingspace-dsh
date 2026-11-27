import { useState, useSyncExternalStore } from 'react'
import type { AnnotationStyle, HighlightColor } from '../core/types.ts'
import { RsIcon } from './icons.tsx'
import { annotationQuoteStyle, COLOR_TOKENS, STYLE_LABELS } from './spaces/shared-styles.ts'
import type { ReadingSpaceUiStore } from './state.ts'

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
  rs_list_library: 'ReadingSpace 藏书架检索',
  rs_import_url: 'ReadingSpace 网页正文提取入库',
  rs_read_document: 'ReadingSpace 精读文献读取',
  rs_search_knowledge: 'ReadingSpace 全空间跨维检索',
  rs_save_card_or_note: 'ReadingSpace 洞见沉淀回写',
  rs_upsert_mindmap: 'ReadingSpace 思维导图构建',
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
  )
  const meta = (block?.meta ?? {}) as Record<string, unknown>
  const args = (block?.arguments ?? {}) as Record<string, unknown>
  const isError = block?.isError === true

  const previewHighlights = Array.isArray(meta.previewHighlights)
    ? (meta.previewHighlights as Array<Record<string, unknown>>)
    : []

  return (
    <div
      style={{
        margin: '6px 0',
        borderRadius: 10,
        border: `1px solid ${isError ? 'rgba(239,68,68,0.4)' : 'var(--dsw-alias-border-subtle, rgba(128,128,145,0.22))'}`,
        background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.06))',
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
          background: 'linear-gradient(90deg, rgba(99,102,241,0.10), rgba(139,92,246,0.04))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 20,
              height: 20,
              borderRadius: 5,
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              color: '#fff',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            RS
          </span>
          <span>
            {TOOL_TITLES[toolName] || toolName}
            {args.query ? ` · "${String(args.query)}"` : ''}
          </span>
        </div>
        <span style={{ fontSize: 11, opacity: 0.7 }}>{expanded ? '收起 ▾' : '展开 ▸'}</span>
      </div>

      {expanded && (
        <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {toolName === 'rs_overview' && meta.libraryName !== undefined && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(99,102,241,0.12)', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <RsIcon name="archive" mode={iconStyle} size={13} />
                <span>藏书：{String(meta.totalArchives ?? 0)}</span>
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(234,179,8,0.14)', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <RsIcon name="highlights" mode={iconStyle} size={13} />
                <span>摘录卡：{String(meta.totalHighlights ?? 0)}</span>
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(16,185,129,0.12)', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <RsIcon name="synapse" mode={iconStyle} size={13} />
                <span>闪念/待办：{String(meta.totalQuickNotes ?? 0)}</span>
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(139,92,246,0.14)', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <RsIcon name="mind" mode={iconStyle} size={13} />
                <span>脑图：{String(meta.totalMindMaps ?? 0)}</span>
              </span>
            </div>
          )}

          {toolName === 'rs_search_knowledge' && previewHighlights.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {previewHighlights.map((item, idx) => {
                const st = (item.style as AnnotationStyle | undefined) ?? 'highlight'
                const col = (item.color as HighlightColor | undefined) ?? 'yellow'
                const token = COLOR_TOKENS[col] ?? COLOR_TOKENS.yellow
                return (
                  <div
                    key={String(item.id || idx)}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 7,
                      borderLeft: `3px solid ${token.hex}`,
                      background: 'var(--dsw-alias-bg-base, rgba(255,255,255,0.04))',
                    }}
                  >
                    <div style={{ fontSize: 11, opacity: 0.78, marginBottom: 4 }}>
                      [{STYLE_LABELS[st]}] 《{String(item.sourceTitle || item.filePath || '')}》
                    </div>
                    <div style={{ lineHeight: 1.5 }}>
                      <span style={annotationQuoteStyle(st, col)}>“{String(item.content ?? '')}”</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {(toolName === 'rs_read_document' || toolName === 'rs_import_url') && meta.notePath !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span>《{String(meta.title || meta.notePath)}》</span>
              {onOpenReader && (
                <button
                  type="button"
                  onClick={() => onOpenReader(String(meta.id || meta.notePath))}
                  style={{
                    padding: '3px 9px',
                    borderRadius: 6,
                    border: '1px solid rgba(99,102,241,0.35)',
                    background: 'rgba(99,102,241,0.1)',
                    color: 'inherit',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  在阅读器中打开
                </button>
              )}
            </div>
          )}

          {toolName === 'rs_upsert_mindmap' && meta.id !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ color: '#10b981', fontWeight: 600 }}>✓ 已写入思维导图《{String(meta.title)}》</span>
              {onOpenMindMap && (
                <button
                  type="button"
                  onClick={() => onOpenMindMap(String(meta.id))}
                  style={{
                    padding: '3px 9px',
                    borderRadius: 6,
                    border: '1px solid rgba(139,92,246,0.4)',
                    background: 'rgba(139,92,246,0.14)',
                    color: 'inherit',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  打开脑图空间查看
                </button>
              )}
            </div>
          )}

          {toolName === 'rs_save_card_or_note' && meta.summary !== undefined && (
            <div style={{ fontSize: 12, color: '#10b981', fontWeight: 500 }}>✓ {String(meta.summary)}</div>
          )}
        </div>
      )}
    </div>
  )
}
