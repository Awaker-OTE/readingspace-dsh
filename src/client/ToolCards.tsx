import { useState } from 'react'

interface ToolViewBlockShape {
  status?: string
  isError?: boolean
  arguments?: Record<string, unknown>
  meta?: Record<string, unknown>
  content?: unknown
}

export interface ReadingSpaceToolCardProps {
  toolName: string
  block?: ToolViewBlockShape
  onOpenNote?: (notePath: string) => void
}

const SOURCE_BADGE_MAP: Record<string, { label: string; color: string; bg: string }> = {
  obsidian: { label: 'Obsidian', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.12)' },
  web: { label: 'Web 剪藏', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.12)' },
  marginnote: { label: 'MarginNote', color: '#d97706', bg: 'rgba(217, 119, 6, 0.14)' },
  dsh: { label: 'DSH 洞见', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
}

export function ReadingSpaceToolCard({ toolName, block, onOpenNote }: ReadingSpaceToolCardProps) {
  const [expanded, setExpanded] = useState(true)
  const meta = (block?.meta ?? {}) as Record<string, unknown>
  const args = (block?.arguments ?? {}) as Record<string, unknown>
  const isError = block?.isError === true

  const titleByTool: Record<string, string> = {
    rs_overview: 'ReadingSpace 知识库总览',
    rs_search_highlights: `ReadingSpace 高亮书摘检索${args.query ? ` · "${String(args.query)}"` : ''}`,
    rs_read_note: `ReadingSpace 阅读笔记 · ${String(meta.title || args.notePath || '')}`,
    rs_save_insight: 'ReadingSpace 洞见沉淀回写',
    rs_import_marginnote: 'ReadingSpace MarginNote 摘录包导入',
  }

  const previewItems = Array.isArray(meta.previewItems)
    ? (meta.previewItems as Array<Record<string, unknown>>)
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
          userSelect: 'none',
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
          <span>{titleByTool[toolName] || toolName}</span>
        </div>
        <span style={{ fontSize: 11, opacity: 0.7 }}>
          {isError ? '执行异常' : expanded ? '收起 ▾' : '展开 ▸'}
        </span>
      </div>

      {expanded && (
        <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {toolName === 'rs_overview' && meta.vaultName !== undefined && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(99,102,241,0.12)', fontSize: 12 }}>
                知识库：{String(meta.vaultName)}
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(245,158,11,0.12)', fontSize: 12 }}>
                总高亮：{String(meta.totalHighlights ?? 0)}
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(16,185,129,0.12)', fontSize: 12 }}>
                闪念：{String(meta.totalQuickNotes ?? 0)}
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(59,130,246,0.12)', fontSize: 12 }}>
                Markdown 笔记：{String(meta.totalMarkdownNotes ?? 0)}
              </span>
            </div>
          )}

          {toolName === 'rs_search_highlights' && previewItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {previewItems.map((item, idx) => {
                const sk = String(item.sourceKind || 'obsidian')
                const badge = SOURCE_BADGE_MAP[sk] || SOURCE_BADGE_MAP.obsidian
                return (
                  <div
                    key={String(item.id || idx)}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 7,
                      borderLeft: `3px solid ${badge.color}`,
                      background: 'var(--dsw-alias-bg-base, rgba(255,255,255,0.04))',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 11 }}>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: 4,
                          color: badge.color,
                          background: badge.bg,
                          fontWeight: 600,
                        }}
                      >
                        {badge.label}
                      </span>
                      <span
                        onClick={() => item.filePath && onOpenNote?.(String(item.filePath))}
                        style={{ opacity: 0.75, cursor: item.filePath ? 'pointer' : 'default', textDecoration: item.filePath ? 'underline' : 'none' }}
                      >
                        {String(item.sourceTitle || item.filePath || '')}
                        {item.pageNumber ? ` · P.${String(item.pageNumber)}` : ''}
                      </span>
                    </div>
                    <div style={{ lineHeight: 1.5, opacity: 0.92 }}>“{String(item.content)}”</div>
                  </div>
                )
              })}
            </div>
          )}

          {toolName === 'rs_save_insight' && meta.summary !== undefined && (
            <div style={{ fontSize: 12, color: '#10b981', fontWeight: 500 }}>
              ✓ {String(meta.summary)}
            </div>
          )}

          {toolName === 'rs_read_note' && meta.notePath !== undefined && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
              <span>已读取 `{String(meta.notePath)}`（关联高亮 {String(meta.highlightCount ?? 0)} 条）</span>
              {onOpenNote && (
                <button
                  type="button"
                  onClick={() => onOpenNote(String(meta.notePath))}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 5,
                    border: '1px solid rgba(99,102,241,0.35)',
                    background: 'rgba(99,102,241,0.1)',
                    color: 'inherit',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  在阅读空间打开
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
