import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type {
  AnnotationStyle,
  ArchiveItem,
  HighlightColor,
  LookupMarkRecord,
  OptimizedHighlight,
  VocabMasteryLevel,
} from '../../core/types.ts'
import { rsApi, streamReadingSpaceQuery } from '../api.ts'
import { RsBtnLabel, RsIcon, SpaceIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'
import {
  annotationQuoteStyle,
  DEFAULT_HIGHLIGHT_PALETTE,
  resolveColorToken,
  resolveStyleLabel,
  resolveSwatchDisplayColor,
} from './shared-styles.ts'

function stripOuterQuotes(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^[“"「『']+/, '')
    .replace(/[”"」』']+$/, '')
    .trim()
}

function hasCustomDistinctTitle(cardTitle: string | undefined, content: string): boolean {
  const t = String(cardTitle || '').trim()
  if (!t) return false
  const cleanC = stripOuterQuotes(content)
  if (cleanC.startsWith(t) || content.trim().startsWith(t)) return false
  return true
}

export interface ReaderMarginNotesSidebarProps {
  uiStore: ReadingSpaceUiStore
  doc: {
    archive?: ArchiveItem
    notePath: string
    title: string
    highlights: OptimizedHighlight[]
    lookupMarks: LookupMarkRecord[]
  } | null
  canDeleteInDsh: boolean
  onReloadDoc: () => Promise<void>
  onReloadOverview: () => Promise<void>
  onInsertToComposer: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}

export function ReaderMarginNotesSidebar({
  uiStore,
  doc,
  canDeleteInDsh,
  onReloadDoc,
  onReloadOverview,
  onInsertToComposer,
}: ReaderMarginNotesSidebarProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)

  const [tabMode, setTabMode] = useState<'highlights' | 'lookups'>('highlights')
  const [searchQuery, setSearchQuery] = useState('')
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all')
  const [sortOrder, setSortOrder] = useState<'position' | 'recent'>('position')

  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({})
  const [stylePickerId, setStylePickerId] = useState<string | null>(null)
  const [addingCommentForId, setAddingCommentForId] = useState<string | null>(null)
  const [newCommentDraft, setNewCommentDraft] = useState('')
  const [editingCommentKey, setEditingCommentKey] = useState<string | null>(null)
  const [editCommentDraft, setEditCommentDraft] = useState('')
  const [addingTagForId, setAddingTagForId] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const [explainingId, setExplainingId] = useState<string | null>(null)
  const [explainStreamText, setExplainStreamText] = useState('')
  const explainAbortRef = useRef<AbortController | null>(null)

  const paletteItems = ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE
  const fusionEnabled = ui.readerPrefs?.fusionCardEnabled !== false

  const filteredHighlights = useMemo(() => {
    const raw = doc?.highlights ?? []
    const q = searchQuery.trim().toLowerCase()
    const filtered = raw.filter((h) => {
      if (colorFilter !== 'all' && (h.color ?? 'yellow') !== colorFilter) return false
      if (q) {
        const hay = [
          h.cardTitle ?? '',
          h.content,
          ...(h.tags ?? []),
          ...(h.comments ?? []).map((c) => c.content),
        ]
          .join('\n')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'recent') {
        return (b.updated || b.created || 0) - (a.updated || a.created || 0)
      }
      const chA = a.meta?.chapterIndex ?? a.pageNumber ?? a.meta?.pageStart ?? 0
      const chB = b.meta?.chapterIndex ?? b.pageNumber ?? b.meta?.pageStart ?? 0
      if (chA !== chB) return chA - chB
      const posA = a.position ?? a.meta?.startOffset ?? a.meta?.textPosition ?? a.created ?? 0
      const posB = b.position ?? b.meta?.startOffset ?? b.meta?.textPosition ?? b.created ?? 0
      return posA - posB
    })
  }, [doc?.highlights, searchQuery, colorFilter, sortOrder])

  const filteredLookups = useMemo(() => {
    const raw = doc?.lookupMarks ?? []
    const q = searchQuery.trim().toLowerCase()
    return raw.filter((m) => {
      if (!q) return true
      return `${m.term}\n${m.brief}\n${m.sentence ?? ''}`.toLowerCase().includes(q)
    })
  }, [doc?.lookupMarks, searchQuery])

  const handleExportBookNotesMarkdown = () => {
    if (!doc || doc.highlights.length === 0) {
      uiStore.showToast('当前文献暂无可导出的批注记录')
      return
    }
    const lines: string[] = [
      `# 《${doc.title}》读书批注与摘录`,
      '',
      `> 导出时间：${new Date().toLocaleString()} · 共 ${doc.highlights.length} 条批注${doc.lookupMarks.length ? ` · ${doc.lookupMarks.length} 条查词` : ''}`,
      '',
    ]
    filteredHighlights.forEach((h, idx) => {
      const cTok = resolveColorToken(h.color, ui.colorLabels)
      const loc =
        h.meta?.chapterTitle ||
        (typeof h.meta?.chapterIndex === 'number' ? `第 ${h.meta.chapterIndex + 1} 章` : '') ||
        (h.pageNumber || h.meta?.pageStart ? `P.${h.pageNumber || h.meta?.pageStart}` : '')
      const tagStr = (h.tags ?? []).map((t) => `#${t.replace(/^#+/, '')}`).join(' ')
      lines.push(
        `### ${idx + 1}. ${cTok.label} · ${resolveStyleLabel(h.style)}${loc ? ` (${loc})` : ''}`,
      )
      if (tagStr) lines.push(`标签：${tagStr}`)
      lines.push('', `> ${stripOuterQuotes(h.content).replace(/\n/g, '\n> ')}`, '')
      for (const c of h.comments ?? []) {
        const prefix = c.type === 'ai' ? 'AI 解析' : c.type === 'fusion' ? '查词融合' : '个人批注'
        lines.push(`- **${prefix}**：${c.content}`)
      }
      lines.push('')
    })

    if (doc.lookupMarks.length > 0) {
      lines.push('## 附：本篇生词与术语速查', '')
      for (const m of doc.lookupMarks) {
        lines.push(`- **${m.term}**：${m.brief}`)
      }
      lines.push('')
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `读书笔记-${doc.title.slice(0, 24).replace(/[\\/:*?"<>|]/g, '_')}.md`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(`已导出《${doc.title}》批注 Markdown`)
  }

  const handleInlineAiExplain = async (h: OptimizedHighlight) => {
    if (explainingId === h.id) {
      explainAbortRef.current?.abort()
      setExplainingId(null)
      return
    }
    explainAbortRef.current?.abort()
    const ctrl = new AbortController()
    explainAbortRef.current = ctrl
    setExplainingId(h.id)
    setExplainStreamText('')
    setCollapsedIds((prev) => ({ ...prev, [h.id]: false }))

    let full = ''
    try {
      await streamReadingSpaceQuery(
        {
          mode: 'fast-llm',
          templateId: 'quick-explain',
          selectedText: h.content,
          context: h.content,
          bookTitle: doc?.title,
          archiveId: doc?.archive?.id,
        },
        {
          onDelta: (delta) => {
            full += delta
            setExplainStreamText(full)
          },
        },
        ctrl.signal,
      )
      if (!ctrl.signal.aborted && full.trim()) {
        await rsApi.addComment(h.id, full.trim().slice(0, 1500), 'ai')
        await onReloadDoc()
        await onReloadOverview()
        uiStore.showToast('已生成 AI 解析并沉淀至当前卡片')
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        uiStore.showToast(err instanceof Error ? err.message : String(err))
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setExplainingId(null)
        setExplainStreamText('')
      }
    }
  }

  const handleUpdateStyleOrColor = async (
    h: OptimizedHighlight,
    patch: { color?: HighlightColor; style?: AnnotationStyle },
  ) => {
    await rsApi.upsertHighlight({
      id: h.id,
      archiveId: h.archiveId ?? doc?.archive?.id,
      filePath: h.filePath || doc?.notePath || '',
      sourceTitle: h.sourceTitle || doc?.title,
      cardTitle: h.cardTitle,
      content: h.content,
      color: patch.color ?? h.color,
      style: patch.style ?? h.style,
      position: h.position,
      endPosition: h.endPosition,
      pageNumber: h.pageNumber,
      meta: h.meta,
      tags: h.tags,
    })
    await onReloadDoc()
    await onReloadOverview()
  }

  const handleSaveNewComment = async (highlightId: string) => {
    const text = newCommentDraft.trim()
    if (!text) return
    await rsApi.addComment(highlightId, text, 'manual')
    setAddingCommentForId(null)
    setNewCommentDraft('')
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast('已添加批注')
  }

  const handleSaveEditedComment = async (highlightId: string, commentId: string) => {
    await rsApi.updateComment(highlightId, commentId, editCommentDraft)
    setEditingCommentKey(null)
    setEditCommentDraft('')
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast('已更新批注')
  }

  const handleDeleteComment = async (highlightId: string, commentId: string) => {
    try {
      await rsApi.deleteComment(highlightId, commentId)
      await onReloadDoc()
      await onReloadOverview()
      uiStore.showToast('已删除该条批注')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleAddTags = async (highlightId: string) => {
    const tags = Array.from(
      new Set(
        tagDraft
          .split(/[\s,，;；]+/)
          .map((t) => t.replace(/^#+/, '').trim())
          .filter(Boolean),
      ),
    )
    if (tags.length === 0) {
      setAddingTagForId(null)
      return
    }
    await rsApi.batchUpdateHighlights({ ids: [highlightId], addTags: tags })
    setAddingTagForId(null)
    setTagDraft('')
    await onReloadDoc()
  }

  const handleRemoveTag = async (highlightId: string, tag: string) => {
    await rsApi.batchUpdateHighlights({ ids: [highlightId], removeTags: [tag] })
    await onReloadDoc()
  }

  const handleDeleteHighlight = async (highlightId: string) => {
    try {
      await rsApi.deleteHighlight(highlightId)
      setConfirmDeleteId(null)
      await onReloadDoc()
      await onReloadOverview()
      uiStore.showToast('已取消高亮并从独立空间移除')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleReviewLookup = async (id: string, mastery: VocabMasteryLevel) => {
    await rsApi.reviewLookupMark(id, mastery)
    await onReloadDoc()
    uiStore.showToast(
      mastery === 'mastered' ? '已标记为掌握' : mastery === 'reviewing' ? '已加入巩固队列' : '已标记为待强化',
    )
  }

  return (
    <aside
      className="rs-card rs-scroll"
      style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 9, padding: '11px 12px' }}
    >
      {/* Obsidian Highlight-Space Parity Top Mode Switcher + Fusion Toggle + Export */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div className="rs-segmented" style={{ padding: 2 }}>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={tabMode === 'highlights' ? 'true' : 'false'}
            onClick={() => setTabMode('highlights')}
            style={{ padding: '3px 9px', fontSize: 11.5 }}
          >
            <SpaceIcon uiStore={uiStore} name="highlights" size={12} />
            <span>批注 ({doc?.highlights.length ?? 0})</span>
          </button>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={tabMode === 'lookups' ? 'true' : 'false'}
            onClick={() => setTabMode('lookups')}
            style={{ padding: '3px 9px', fontSize: 11.5 }}
          >
            <SpaceIcon uiStore={uiStore} name="bookMarked" size={12} />
            <span>查词 ({doc?.lookupMarks.length ?? 0})</span>
          </button>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            data-active={fusionEnabled ? 'true' : 'false'}
            onClick={() => {
              const next = !fusionEnabled
              uiStore.setReaderPrefs({ fusionCardEnabled: next })
              uiStore.showToast(
                next
                  ? '已开启融合卡片：AI 速查结果将自动挂载至对应高亮卡片'
                  : '已关闭融合卡片自动挂载',
              )
            }}
            title={
              fusionEnabled
                ? '融合卡片：已开启（AI 速查自动汇入本篇同句批注卡）'
                : '融合卡片：已关闭（点击开启）'
            }
            style={{
              padding: '4px 6px',
              color: fusionEnabled ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
            }}
          >
            <SpaceIcon uiStore={uiStore} name="gitMerge" size={13} />
          </button>

          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            onClick={handleExportBookNotesMarkdown}
            title="导出本篇全部批注与查词为 Markdown 读书笔记"
            style={{ padding: '4px 6px' }}
          >
            <SpaceIcon uiStore={uiStore} name="download" size={13} />
          </button>

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="reader-card-toolbar"
            title="批注卡片按钮显隐"
            compact
            items={[
              { key: 'comment', label: '添加批注' },
              { key: 'explain', label: 'AI 解释沉淀' },
              { key: 'quote', label: '引用追问' },
              { key: 'synapse', label: '加入速记板' },
              { key: 'mind', label: '加入脑图' },
              { key: 'tag', label: '#标签按钮' },
              { key: 'speak', label: '语音朗读' },
              { key: 'copy', label: '复制摘录' },
              { key: 'delete', label: '删除高亮' },
            ]}
          />
        </div>
      </div>

      {/* In-Document Search + Color Dots + Sort Toggle */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <input
            type="text"
            className="rs-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tabMode === 'highlights' ? '搜索本篇摘录、批注或 #标签...' : '搜索本篇查词记录...'}
            style={{ flex: 1, minWidth: 0, padding: '4px 8px', fontSize: 11.5 }}
          />
          {tabMode === 'highlights' && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              onClick={() => setSortOrder((s) => (s === 'position' ? 'recent' : 'position'))}
              title="切换按原文位置排序或按最新时间排序"
              style={{ padding: '4px 7px', fontSize: 11, flexShrink: 0 }}
            >
              <SpaceIcon uiStore={uiStore} name="arrowUpDown" size={11} />
              <span>{sortOrder === 'position' ? '位置序' : '最新序'}</span>
            </button>
          )}
        </div>

        {tabMode === 'highlights' && (doc?.highlights.length ?? 0) > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={colorFilter === 'all' ? 'true' : 'false'}
              onClick={() => setColorFilter('all')}
              style={{ padding: '1px 7px', fontSize: 10.5 }}
            >
              全部
            </button>
            {paletteItems.map((item) => {
              const active = colorFilter === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setColorFilter(active ? 'all' : item.id)}
                  title={`筛选：${item.label}`}
                  style={{
                    width: 15,
                    height: 15,
                    borderRadius: '50%',
                    padding: 0,
                    border: active ? '2px solid var(--rs-ink-1)' : '1px solid rgba(0,0,0,0.16)',
                    background: resolveSwatchDisplayColor(item.id, item.hex),
                    cursor: 'pointer',
                    transform: active ? 'scale(1.12)' : 'none',
                  }}
                />
              )
            })}
          </div>
        )}
      </div>

      {/* Mode A: Highlight & Annotation Cards */}
      {tabMode === 'highlights' && (
        <>
          {filteredHighlights.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', lineHeight: 1.6, padding: '8px 2px' }}>
              {(doc?.highlights.length ?? 0) === 0
                ? '在左侧正文中划选任意语句，浮动工具栏会自动紧贴选区弹出，支持多色高亮、快解、快译、融合批注与朗读。'
                : '没有匹配的本篇批注卡片。'}
            </div>
          )}

          {filteredHighlights.map((h) => {
            const cTok = resolveColorToken(h.color, ui.colorLabels)
            const cleanQuote = stripOuterQuotes(h.content)
            const showCustomTitle = hasCustomDistinctTitle(h.cardTitle, h.content)
            const isCollapsed = Boolean(collapsedIds[h.id])
            const locBadge =
              h.meta?.chapterTitle?.slice(0, 14) ||
              (typeof h.meta?.chapterIndex === 'number' ? `第 ${h.meta.chapterIndex + 1} 章` : '') ||
              (h.pageNumber || h.meta?.pageStart ? `P.${h.pageNumber || h.meta?.pageStart}` : '')

            return (
              <div
                key={h.id}
                style={{
                  padding: '9px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  borderLeft: `3px solid ${cTok.hex}`,
                  background: 'var(--rs-surface-subtle)',
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                {/* Clean Non-Redundant Card Meta Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setStylePickerId((cur) => (cur === h.id ? null : h.id))}
                    title="点击切换高亮颜色或划线样式"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'var(--rs-ink-2)',
                      fontSize: 11,
                      fontWeight: 600,
                      fontFamily: 'inherit',
                    }}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: cTok.hex,
                        flexShrink: 0,
                      }}
                    />
                    <span>
                      {cTok.label} · {resolveStyleLabel(h.style)}
                    </span>
                  </button>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {locBadge && (
                      <span
                        style={{
                          fontSize: 10.5,
                          color: 'var(--rs-ink-3)',
                          padding: '1px 5px',
                          borderRadius: 4,
                          background: 'var(--rs-surface)',
                        }}
                      >
                        {locBadge}
                      </span>
                    )}
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() =>
                        setCollapsedIds((prev) => ({ ...prev, [h.id]: !prev[h.id] }))
                      }
                      title={isCollapsed ? '展开批注详情' : '收起批注详情'}
                      style={{ padding: '2px 4px' }}
                    >
                      <RsIcon
                        name={isCollapsed ? 'chevronDown' : 'chevronUp'}
                        mode={ui.iconStyle}
                        size={11.5}
                      />
                    </button>
                  </div>
                </div>

                {/* Inline Color & 3-State Style Switcher Strip */}
                {stylePickerId === h.id && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 6,
                      padding: '5px 7px',
                      borderRadius: 6,
                      background: 'var(--rs-surface)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      {paletteItems.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void handleUpdateStyleOrColor(h, { color: p.id })}
                          title={p.label}
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: '50%',
                            padding: 0,
                            border:
                              (h.color ?? 'yellow') === p.id
                                ? '2px solid var(--rs-ink-1)'
                                : '1px solid rgba(0,0,0,0.2)',
                            background: resolveSwatchDisplayColor(p.id, p.hex),
                            cursor: 'pointer',
                          }}
                        />
                      ))}
                    </div>

                    <div className="rs-segmented" style={{ padding: 1 }}>
                      {(
                        [
                          ['highlight', '高亮'],
                          ['underline', '下划'],
                          ['wavy', '波浪'],
                        ] as Array<[AnnotationStyle, string]>
                      ).map(([st, label]) => (
                        <button
                          key={st}
                          type="button"
                          className="rs-segmented-item"
                          data-active={(h.style ?? 'highlight') === st ? 'true' : 'false'}
                          onClick={() => void handleUpdateStyleOrColor(h, { style: st })}
                          style={{ padding: '1px 6px', fontSize: 10.5 }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {showCustomTitle && (
                  <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--rs-ink-1)' }}>
                    {h.cardTitle}
                  </div>
                )}

                {h.meta?.cropImageDataUrl && (
                  <img
                    src={h.meta.cropImageDataUrl}
                    alt="PDF 区域框选"
                    style={{
                      width: '100%',
                      borderRadius: 6,
                      border: '1px solid var(--rs-border)',
                    }}
                  />
                )}

                {/* Highlight Excerpt Quote (Click to jump & flash in left reader!) */}
                <div
                  className="rs-reading"
                  onClick={() =>
                    uiStore.navigateToReader(doc?.archive?.id || doc?.notePath || '', h.content)
                  }
                  title="点击在阅读器正文中定位闪烁"
                  style={{
                    lineHeight: 1.62,
                    cursor: 'pointer',
                    display: isCollapsed ? '-webkit-box' : 'block',
                    WebkitLineClamp: isCollapsed ? 2 : undefined,
                    WebkitBoxOrient: isCollapsed ? 'vertical' : undefined,
                    overflow: isCollapsed ? 'hidden' : 'visible',
                  }}
                >
                  <span style={annotationQuoteStyle(h.style, h.color)}>
                    {cleanQuote ? `“${cleanQuote}”` : h.content}
                  </span>
                </div>

                {!isCollapsed && (
                  <>
                    {/* #Tags Row */}
                    {((h.tags ?? []).length > 0 || addingTagForId === h.id) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        {(h.tags ?? []).map((rawT) => {
                          const t = rawT.replace(/^#+/, '').trim()
                          if (!t) return null
                          return (
                            <span
                              key={t}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: '1px 6px',
                                borderRadius: 999,
                                fontSize: 10.5,
                                background: 'var(--rs-accent-soft)',
                                color: 'var(--rs-accent)',
                              }}
                            >
                              <span>#{t}</span>
                              {canDeleteInDsh && (
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveTag(h.id, t)}
                                  title="移除标签"
                                  style={{
                                    border: 'none',
                                    background: 'transparent',
                                    color: 'inherit',
                                    padding: 0,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                  }}
                                >
                                  <RsIcon name="close" mode={ui.iconStyle} size={9.5} />
                                </button>
                              )}
                            </span>
                          )
                        })}
                        {addingTagForId === h.id && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                            <input
                              type="text"
                              className="rs-input"
                              value={tagDraft}
                              onChange={(e) => setTagDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleAddTags(h.id)
                                if (e.key === 'Escape') setAddingTagForId(null)
                              }}
                              placeholder="输入标签回车..."
                              style={{ width: 105, padding: '2px 6px', fontSize: 11 }}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              onClick={() => void handleAddTags(h.id)}
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                            >
                              添加
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Multi-Comment List (Manual / AI / Fusion) with Inline Edit & Delete */}
                    {(h.comments ?? []).map((c) => {
                      const editKey = `${h.id}::${c.id}`
                      const isEditing = editingCommentKey === editKey
                      const badgeText =
                        c.type === 'ai' ? 'AI 解析' : c.type === 'fusion' ? '速查融合' : '批注'

                      return (
                        <div
                          key={c.id}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 6,
                            background: 'var(--rs-surface)',
                            borderLeft:
                              c.type === 'ai' || c.type === 'fusion'
                                ? '2.5px solid var(--rs-accent)'
                                : '2.5px solid var(--rs-border-strong)',
                            fontSize: 11.5,
                            color: 'var(--rs-ink-1)',
                            lineHeight: 1.55,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: 3,
                              fontSize: 10.5,
                              color: 'var(--rs-ink-3)',
                            }}
                          >
                            <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>{badgeText}</span>
                            {canDeleteInDsh && !isEditing && (
                              <div style={{ display: 'inline-flex', gap: 4 }}>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-ghost"
                                  onClick={() => {
                                    setEditingCommentKey(editKey)
                                    setEditCommentDraft(c.content)
                                  }}
                                  title="编辑此条批注"
                                  style={{ padding: '1px 4px' }}
                                >
                                  <RsIcon name="pencil" mode={ui.iconStyle} size={10.5} />
                                </button>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-ghost"
                                  onClick={() => void handleDeleteComment(h.id, c.id)}
                                  title="删除此条批注"
                                  style={{ padding: '1px 4px', color: 'var(--rs-danger)' }}
                                >
                                  <RsIcon name="trash" mode={ui.iconStyle} size={10.5} />
                                </button>
                              </div>
                            )}
                          </div>

                          {isEditing ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              <textarea
                                rows={2}
                                className="rs-input"
                                value={editCommentDraft}
                                onChange={(e) => setEditCommentDraft(e.target.value)}
                                style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                              />
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5 }}>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  onClick={() => setEditingCommentKey(null)}
                                  style={{ padding: '2px 7px', fontSize: 10.5 }}
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-primary"
                                  onClick={() => void handleSaveEditedComment(h.id, c.id)}
                                  style={{ padding: '2px 8px', fontSize: 10.5 }}
                                >
                                  保存
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.content}</div>
                          )}
                        </div>
                      )
                    })}

                    {/* Streaming Inline AI Explanation Box */}
                    {explainingId === h.id && (
                      <div
                        style={{
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: 'var(--rs-accent-soft)',
                          borderLeft: '2.5px solid var(--rs-accent)',
                          fontSize: 11.5,
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {explainStreamText || '正在结合语境生成 AI 解释…'}
                      </div>
                    )}

                    {/* New Manual Comment Composer */}
                    {addingCommentForId === h.id && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <textarea
                          rows={2}
                          className="rs-input"
                          value={newCommentDraft}
                          onChange={(e) => setNewCommentDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault()
                              void handleSaveNewComment(h.id)
                            }
                          }}
                          placeholder="写下你的批注思考（输入 #标签 可自动归集，⌘+Enter 保存）..."
                          style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                          autoFocus
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5 }}>
                          <button
                            type="button"
                            className="rs-btn rs-btn-pill"
                            onClick={() => {
                              setAddingCommentForId(null)
                              setNewCommentDraft('')
                            }}
                            style={{ padding: '2px 7px', fontSize: 10.5 }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="rs-btn rs-btn-primary"
                            disabled={!newCommentDraft.trim()}
                            onClick={() => void handleSaveNewComment(h.id)}
                            style={{ padding: '2px 8px', fontSize: 10.5 }}
                          >
                            保存批注
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Full Obsidian-Grade Card Action Toolbar */}
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', paddingTop: 2 }}>
                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'comment') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => {
                            setAddingCommentForId((cur) => (cur === h.id ? null : h.id))
                            setNewCommentDraft('')
                          }}
                          title="添加个人批注"
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="messageSquare"
                            label="批注"
                            size={11}
                          />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'explain') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          data-active={explainingId === h.id ? 'true' : 'false'}
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => void handleInlineAiExplain(h)}
                          title="行内流式生成 AI 解释并沉淀至本卡片"
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="lightbulb"
                            label={explainingId === h.id ? '停止' : '解释'}
                            size={11}
                          />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'quote') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => {
                            const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
                            const followSuffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                            onInsertToComposer({
                              id: `hl:${h.id}`,
                              label: `摘录 · ${cleanQuote.slice(0, 12)}`,
                              serializedBlock: `<readingspace-card id="${h.id}" source="${doc?.title || ''}">\n“${cleanQuote}”\n</readingspace-card>${followSuffix}`,
                            })
                          }}
                          title="带入对话输入框追问"
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="arrowUpRight"
                            label="引用"
                            size={11}
                          />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'synapse') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={async () => {
                            await rsApi.upsertSynapse({
                              title: `摘自《${doc?.title || '阅读'}》`,
                              content: `“${cleanQuote}”`,
                              sourceTitle: doc?.title,
                              selected: true,
                            })
                            await onReloadOverview()
                            uiStore.revealSynapseSmart()
                            uiStore.showToast('已加入速记板')
                          }}
                          title="加入速记板"
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="synapse"
                            label="速记"
                            size={11}
                          />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'mind') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => {
                            void rsApi
                              .attachHighlightToMindMap(h.id)
                              .then(({ mindMap, alreadyAttached, nodeId }) => {
                                uiStore.revealMindMapSmart(mindMap.id, nodeId)
                                uiStore.showToast(
                                  alreadyAttached
                                    ? '脑图已存在该摘录节点，已定位闪烁'
                                    : `已加入脑图《${mindMap.title}》`,
                                )
                              })
                          }}
                          title="挂入思维导图"
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="mind"
                            label="脑图"
                            size={11}
                          />
                        </button>
                      )}

                      {canDeleteInDsh && isToolbarItemVisible(ui, 'reader-card-toolbar', 'tag') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          style={{ padding: '2px 5px', fontSize: 11 }}
                          onClick={() => {
                            setAddingTagForId((cur) => (cur === h.id ? null : h.id))
                            setTagDraft('')
                          }}
                          title="添加 #标签"
                        >
                          <RsIcon name="tag" mode={ui.iconStyle} size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'speak') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          style={{ padding: '2px 5px', fontSize: 11 }}
                          onClick={() =>
                            uiStore.playTrackNow({
                              id: `hl-audio:${h.id}`,
                              title: `摘录朗读 · ${cleanQuote.slice(0, 14)}`,
                              archiveId: doc?.archive?.id,
                              text: cleanQuote,
                            })
                          }
                          title="朗读此条摘录"
                        >
                          <RsIcon name="audio" mode={ui.iconStyle} size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'copy') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          style={{ padding: '2px 5px', fontSize: 11 }}
                          onClick={() => {
                            void navigator.clipboard?.writeText(cleanQuote)
                            uiStore.showToast('已复制摘录文本')
                          }}
                          title="复制摘录原文"
                        >
                          <RsIcon name="copy" mode={ui.iconStyle} size={11.5} />
                        </button>
                      )}

                      {canDeleteInDsh &&
                        isToolbarItemVisible(ui, 'reader-card-toolbar', 'delete') &&
                        (confirmDeleteId === h.id ? (
                          <div style={{ display: 'inline-flex', gap: 3, marginLeft: 'auto' }}>
                            <button
                              type="button"
                              className="rs-btn rs-btn-danger-solid"
                              onClick={() => void handleDeleteHighlight(h.id)}
                              style={{ padding: '2px 7px', fontSize: 10.5 }}
                            >
                              确认删
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            onClick={() => setConfirmDeleteId(h.id)}
                            title="取消高亮并删除此卡片"
                            style={{ padding: '2px 5px', color: 'var(--rs-ink-3)', marginLeft: 'auto' }}
                          >
                            <RsIcon name="trash" mode={ui.iconStyle} size={11.5} />
                          </button>
                        ))}
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </>
      )}

      {/* Mode B: In-Document Vocabulary & Lookup Marks */}
      {tabMode === 'lookups' && (
        <>
          {filteredLookups.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', lineHeight: 1.6, padding: '8px 2px' }}>
              在阅读器中划选生词或术语点击「快解 / 快译 / 词典」，释义会自动留痕于此并同步进入「摘录卡片 → 生词与术语本」。
            </div>
          )}

          {filteredLookups.map((m) => {
            const mastery = m.mastery ?? 'learning'
            return (
              <div
                key={m.id}
                style={{
                  padding: '9px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  borderLeft: '3px solid var(--rs-accent)',
                  background: 'var(--rs-surface-subtle)',
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span
                    onClick={() =>
                      uiStore.navigateToReader(doc?.archive?.id || doc?.notePath || '', m.term)
                    }
                    style={{ fontWeight: 650, color: 'var(--rs-accent)', cursor: 'pointer', fontSize: 12.5 }}
                    title="点击定位原文位置"
                  >
                    {m.term}
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() =>
                        uiStore.playTrackNow({
                          id: `vocab:${m.id}`,
                          title: `发音 · ${m.term}`,
                          text: m.term,
                        })
                      }
                      title="朗读发音"
                      style={{ padding: '2px 4px' }}
                    >
                      <RsIcon name="audio" mode={ui.iconStyle} size={11.5} />
                    </button>
                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        onClick={async () => {
                          await rsApi.deleteLookupMark(m.id, doc?.notePath)
                          await onReloadDoc()
                        }}
                        title="移除此查词标记"
                        style={{ padding: '2px 4px', color: 'var(--rs-ink-3)' }}
                      >
                        <RsIcon name="trash" mode={ui.iconStyle} size={11} />
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-1)', lineHeight: 1.55 }}>{m.brief}</div>

                {m.sentence && (
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', fontStyle: 'italic', lineHeight: 1.45 }}>
                    例：{m.sentence}
                  </div>
                )}

                {canDeleteInDsh && (
                  <div style={{ display: 'flex', gap: 4, paddingTop: 2 }}>
                    {(
                      [
                        ['learning', '待强化'],
                        ['reviewing', '巩固中'],
                        ['mastered', '已掌握'],
                      ] as Array<[VocabMasteryLevel, string]>
                    ).map(([lv, label]) => (
                      <button
                        key={lv}
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={mastery === lv ? 'true' : 'false'}
                        onClick={() => void handleReviewLookup(m.id, lv)}
                        style={{ padding: '1px 7px', fontSize: 10.5 }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </>
      )}
    </aside>
  )
}
