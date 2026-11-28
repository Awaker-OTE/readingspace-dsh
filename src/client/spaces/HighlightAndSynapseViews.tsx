import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {
  AnnotationStyle,
  ArchiveItem,
  HighlightColor,
  OptimizedHighlight,
  QuickNoteRecord,
  SynapsePromptItem,
  TodoPriorityLevel,
  TodoRecurrenceRule,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, SpaceIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import {
  annotationQuoteStyle,
  DEFAULT_HIGHLIGHT_PALETTE,
  resolveColorToken,
  resolveStyleLabel,
  resolveSwatchDisplayColor,
} from './shared-styles.ts'
import { VocabularyFlashcardDeck } from './VocabDeckAndHomeWidgets.tsx'

function formatIcsUtc(ts: number): string {
  return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function escapeIcsText(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

export function downloadTodoAsIcs(todo: QuickNoteRecord): void {
  const startMs = todo.dueAt || Date.now() + 3600_000
  const endMs = startMs + 30 * 60_000
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ReadingSpace//ReadingTodo//CN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${todo.clientNoteId}@readingspace.local`,
    `DTSTAMP:${formatIcsUtc(Date.now())}`,
    `DTSTART:${formatIcsUtc(startMs)}`,
    `DTEND:${formatIcsUtc(endMs)}`,
    `SUMMARY:${escapeIcsText(`阅读待办：${todo.title}`)}`,
    `DESCRIPTION:${escapeIcsText(todo.content || todo.title)}`,
    ...(todo.recurrence === 'daily'
      ? ['RRULE:FREQ=DAILY']
      : todo.recurrence === 'weekly'
        ? ['RRULE:FREQ=WEEKLY']
        : []),
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(todo.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `阅读待办-${todo.title.slice(0, 16).replace(/[\\/:*?"<>|]/g, '_')}.ics`
  a.click()
  URL.revokeObjectURL(url)
}

function computeDuePreset(preset: '30m' | 'tonight' | 'tomorrow' | 'weekend'): number {
  const now = new Date()
  if (preset === '30m') return now.getTime() + 30 * 60 * 1000
  if (preset === 'tonight') {
    const d = new Date(now)
    d.setHours(20, 0, 0, 0)
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1)
    return d.getTime()
  }
  if (preset === 'tomorrow') {
    const d = new Date(now)
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
    return d.getTime()
  }
  const d = new Date(now)
  const day = d.getDay()
  const addDays = day === 6 ? 7 : (6 - day + 7) % 7 || 6
  d.setDate(d.getDate() + addDays)
  d.setHours(10, 0, 0, 0)
  return d.getTime()
}

function formatDueBadge(dueAt: number): { text: string; overdue: boolean } {
  const now = Date.now()
  const d = new Date(dueAt)
  const pad = (n: number) => String(n).padStart(2, '0')
  const label = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  return {
    text: dueAt < now ? `已到期 · ${label}` : `提醒 · ${label}`,
    overdue: dueAt < now,
  }
}

/**
 * Clean inline Markdown + `#hashtag` renderer for highlight comments
 * (eliminates raw `**总结**` asterisks while highlighting `#标签` tokens).
 */
function renderFormattedCommentText(raw: string, onClickTag?: (tag: string) => void): ReactNode {
  const lines = raw.split('\n')
  return lines.map((line, lIdx) => {
    const cleanedLine = line.replace(/^\s*[-*]\s+/, '• ')
    const tokens = cleanedLine.split(/(\*\*[^*]+\*\*|`[^`]+`|#[\p{L}\p{N}_/-]{1,24})/gu)
    return (
      <div key={lIdx} style={{ lineHeight: 1.55 }}>
        {tokens.map((tok, tIdx) => {
          if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
            return (
              <strong key={tIdx} style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}>
                {tok.slice(2, -2)}
              </strong>
            )
          }
          if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
            return (
              <code
                key={tIdx}
                style={{
                  padding: '0 4px',
                  borderRadius: 4,
                  background: 'var(--rs-surface)',
                  fontFamily: 'var(--rs-font-mono)',
                  fontSize: '0.92em',
                }}
              >
                {tok.slice(1, -1)}
              </code>
            )
          }
          if (tok.startsWith('#') && tok.length > 1) {
            const pureTag = tok.slice(1)
            return (
              <span
                key={tIdx}
                onClick={onClickTag ? () => onClickTag(pureTag) : undefined}
                style={{
                  color: 'var(--rs-accent)',
                  fontWeight: 500,
                  cursor: onClickTag ? 'pointer' : 'default',
                }}
              >
                {tok}
              </span>
            )
          }
          return <span key={tIdx}>{tok}</span>
        })}
      </div>
    )
  })
}

export function HighlightSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [subView, setSubView] = useState<'cards' | 'vocab'>('cards')
  const [highlights, setHighlights] = useState<OptimizedHighlight[]>([])
  const [query, setQuery] = useState('')
  const [styleFilter, setStyleFilter] = useState<AnnotationStyle | 'all'>('all')
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'native' | 'dsh' | 'weread' | 'obsidian'>('all')
  const [tagFilter, setTagFilter] = useState<string>('')

  const [commentingId, setCommentingId] = useState<string | null>(null)
  const [commentDraft, setCommentDraft] = useState('')
  const [addingTagForId, setAddingTagForId] = useState<string | null>(null)
  const [singleTagDraft, setSingleTagDraft] = useState('')

  // Multi-Select Batch Card Editing Mode
  const [batchMode, setBatchMode] = useState(false)
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([])
  const [batchTagDraft, setBatchTagDraft] = useState('')
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [confirmPurgeObsidian, setConfirmPurgeObsidian] = useState(false)
  const [busyAction, setBusyAction] = useState(false)

  const importedObsidianCount = overview?.importedObsidianHighlights ?? 0
  const canDeleteInDsh = overview?.isStandaloneMode !== false

  const loadCards = useCallback(async () => {
    const res = await rsApi.listHighlights({
      query,
      archiveId: ui.highlightArchiveFilter ?? undefined,
      style: styleFilter,
      color: colorFilter,
      sourceKind: sourceFilter,
      tag: tagFilter || undefined,
      limit: 200,
    })
    setHighlights(res.highlights)
  }, [query, ui.highlightArchiveFilter, styleFilter, colorFilter, sourceFilter, tagFilter])

  useEffect(() => {
    void loadCards()
  }, [loadCards, ui.refreshTick])

  // Collect all tags and frequencies for top Tag Cloud & autocomplete datalist
  const allTagStats = useMemo(() => {
    const counts = new Map<string, number>()
    for (const h of highlights) {
      for (const rawT of h.tags ?? []) {
        const t = rawT.replace(/^#+/, '').trim()
        if (!t) continue
        counts.set(t, (counts.get(t) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }))
  }, [highlights])

  const selectedCardTags = useMemo(() => {
    const s = new Set<string>()
    for (const h of highlights) {
      if (!selectedCardIds.includes(h.id)) continue
      for (const t of h.tags ?? []) {
        const clean = t.replace(/^#+/, '').trim()
        if (clean) s.add(clean)
      }
    }
    return Array.from(s)
  }, [highlights, selectedCardIds])

  const parseTagsInput = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[\s,，;；]+/)
          .map((x) => x.replace(/^#+/, '').trim())
          .filter((x) => x.length > 0 && x.length <= 28),
      ),
    )

  const handleSaveComment = async (id: string) => {
    if (!commentDraft.trim()) return
    await rsApi.addComment(id, commentDraft.trim(), 'manual')
    setCommentingId(null)
    setCommentDraft('')
    uiStore.showToast('已保存卡片批注（批注中的 #标签 已自动归集）')
    await loadCards()
    await onReloadOverview()
  }

  const handleAddSingleCardTags = async (id: string) => {
    const tags = parseTagsInput(singleTagDraft)
    if (tags.length === 0) {
      setAddingTagForId(null)
      return
    }
    await rsApi.batchUpdateHighlights({ ids: [id], addTags: tags })
    setAddingTagForId(null)
    setSingleTagDraft('')
    await loadCards()
    uiStore.showToast(`已添加标签：${tags.map((t) => `#${t}`).join(' ')}`)
  }

  const handleRemoveSingleCardTag = async (id: string, tag: string) => {
    await rsApi.batchUpdateHighlights({ ids: [id], removeTags: [tag] })
    await loadCards()
  }

  const handleBatchAddTags = async () => {
    if (selectedCardIds.length === 0) return
    const tags = parseTagsInput(batchTagDraft)
    if (tags.length === 0) {
      uiStore.showToast('请输入至少一个标签名称')
      return
    }
    setBusyAction(true)
    try {
      await rsApi.batchUpdateHighlights({ ids: selectedCardIds, addTags: tags })
      setBatchTagDraft('')
      await loadCards()
      uiStore.showToast(`已为 ${selectedCardIds.length} 张卡片批量添加 ${tags.map((t) => `#${t}`).join(' ')}`)
    } finally {
      setBusyAction(false)
    }
  }

  const handleBatchRemoveTag = async (tag: string) => {
    if (!tag || selectedCardIds.length === 0) return
    setBusyAction(true)
    try {
      await rsApi.batchUpdateHighlights({ ids: selectedCardIds, removeTags: [tag] })
      await loadCards()
      uiStore.showToast(`已从所选卡片移除 #${tag}`)
    } finally {
      setBusyAction(false)
    }
  }

  const handleBatchUpdateAppearance = async (patch: { color?: HighlightColor; style?: AnnotationStyle }) => {
    if (selectedCardIds.length === 0) return
    setBusyAction(true)
    try {
      await rsApi.batchUpdateHighlights({ ids: selectedCardIds, ...patch })
      await loadCards()
      await onReloadOverview()
      uiStore.showToast(`已批量更新 ${selectedCardIds.length} 张卡片外观`)
    } finally {
      setBusyAction(false)
    }
  }

  const handleBatchPushSynapse = async () => {
    const chosen = highlights.filter((h) => selectedCardIds.includes(h.id))
    if (chosen.length === 0) return
    for (const h of chosen) {
      await rsApi.upsertSynapse({
        title: h.cardTitle || `卡片：${h.content.slice(0, 18)}`,
        content: `“${h.content}”`,
        sourceTitle: h.sourceTitle,
        selected: true,
      })
    }
    uiStore.revealSynapseSmart()
    await onReloadOverview()
    uiStore.showToast(`已将 ${chosen.length} 张卡片加入速记板`)
  }

  const handleBatchSendToChat = () => {
    const chosen = highlights.filter((h) => selectedCardIds.includes(h.id))
    if (chosen.length === 0) return
    const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
    const assembled = [
      ...chosen.map(
        (h, i) =>
          `<readingspace-card index="${i + 1}" source="${h.sourceTitle || h.filePath}">\n“${h.content}”\n</readingspace-card>`,
      ),
      ...(rawPrefix ? [rawPrefix] : []),
    ].join('\n\n')
    onInsertToComposer(
      {
        id: `batch-hl:${Date.now()}`,
        label: `摘录卡片组 (${chosen.length} 张)`,
        serializedBlock: assembled,
      },
      true,
    )
  }

  const handleBatchExportMarkdown = () => {
    const chosen = highlights.filter((h) => selectedCardIds.includes(h.id))
    if (chosen.length === 0) return
    const mdLines = [
      `# ReadingSpace 摘录卡片导出 (${chosen.length} 张)`,
      '',
      ...chosen.flatMap((h, i) => {
        const cTok = resolveColorToken(h.color, ui.colorLabels)
        const tagsStr = (h.tags ?? []).map((t) => `#${t.replace(/^#+/, '')}`).join(' ')
        return [
          `## ${i + 1}. ${h.cardTitle || h.content.slice(0, 24)}`,
          `- 来源：《${h.sourceTitle || h.filePath}》 | 样式：${resolveStyleLabel(h.style)} · ${cTok.label}${tagsStr ? ` | 标签：${tagsStr}` : ''}`,
          '',
          `> ${h.content.replace(/\n/g, '\n> ')}`,
          '',
          ...(h.comments ?? []).map((c) => `- **${c.type === 'ai' ? 'AI 批注' : '批注'}**：${c.content}`),
          '',
        ]
      }),
    ].join('\n')
    const blob = new Blob([mdLines], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `摘录卡片批量导出-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(`已导出 ${chosen.length} 张卡片 Markdown`)
  }

  const handleBatchDelete = async () => {
    if (selectedCardIds.length === 0) return
    setBusyAction(true)
    try {
      const res = await rsApi.batchDeleteHighlights(selectedCardIds)
      setSelectedCardIds([])
      setConfirmBatchDelete(false)
      await loadCards()
      await onReloadOverview()
      uiStore.showToast(`已从独立空间批量删除 ${res.removedCount} 张卡片`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyAction(false)
    }
  }

  const handleDeleteCard = async (id: string) => {
    setBusyAction(true)
    try {
      await rsApi.deleteHighlight(id)
      setConfirmDeleteId(null)
      uiStore.showToast('已从 DSH 独立空间删除该卡片')
      await loadCards()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyAction(false)
    }
  }

  const handlePurgeObsidianCards = async () => {
    setBusyAction(true)
    try {
      const res = await rsApi.purgeObsidianImports()
      setConfirmPurgeObsidian(false)
      if (sourceFilter === 'obsidian') setSourceFilter('all')
      uiStore.showToast(`已从 DSH 独立空间清理 ${res.removedHighlights} 条 Obsidian 导入卡片（原 Obsidian 库不受影响）`)
      await loadCards()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyAction(false)
    }
  }

  const paletteItems = ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Sub-View Switcher: Excerpt Cards vs Vocabulary & Terminology Flashcard Deck */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div className="rs-segmented" style={{ padding: 3 }}>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={subView === 'cards' ? 'true' : 'false'}
            onClick={() => setSubView('cards')}
            style={{ padding: '5px 14px', fontSize: 12.5 }}
          >
            <SpaceIcon uiStore={uiStore} name="highlights" size={13.5} />
            <span>摘录卡片 ({overview?.totalHighlights ?? highlights.length})</span>
          </button>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={subView === 'vocab' ? 'true' : 'false'}
            onClick={() => setSubView('vocab')}
            style={{ padding: '5px 14px', fontSize: 12.5 }}
          >
            <SpaceIcon uiStore={uiStore} name="bookMarked" size={13.5} />
            <span>生词与术语本 (闪卡自测)</span>
          </button>
        </div>
      </div>

      {subView === 'vocab' ? (
        <VocabularyFlashcardDeck uiStore={uiStore} canDeleteInDsh={canDeleteInDsh} />
      ) : (
        <>
          <datalist id="rs-highlight-tag-suggestions">
            {allTagStats.map((item) => (
              <option key={item.tag} value={item.tag} />
            ))}
          </datalist>

          {/* Clean Filter & Batch Mode Header */}
      <div className="rs-card" style={{ padding: '12px 15px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="rs-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索卡片标题、摘录原句、#标签或批注思考..."
            style={{ flex: '1 1 200px', minWidth: 0 }}
          />
          <select
            className="rs-input"
            value={ui.highlightArchiveFilter ?? ''}
            onChange={(e) => uiStore.navigateToBookHighlights(e.target.value || null)}
            style={{ maxWidth: 220 }}
          >
            <option value="">全部书籍与文章</option>
            {(overview?.recentArchives ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                《{a.title}》
              </option>
            ))}
          </select>

          <button
            type="button"
            className={batchMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            onClick={() => {
              setBatchMode((v) => !v)
              setSelectedCardIds([])
              setConfirmBatchDelete(false)
            }}
          >
            <SpaceIcon uiStore={uiStore} name="checkSquare" size={13} />
            <span>{batchMode ? '退出批量编辑' : '批量管理'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div className="rs-segmented">
            {(
              [
                ['all', null, '全部样式'],
                ['highlight', 'highlighter', '高亮'],
                ['underline', 'underline', '下划线'],
                ['wavy', 'wavy', '波浪存疑'],
              ] as Array<[AnnotationStyle | 'all', RsIconName | null, string]>
            ).map(([st, ic, label]) => (
              <button
                key={st}
                type="button"
                className="rs-segmented-item"
                data-active={styleFilter === st ? 'true' : 'false'}
                onClick={() => setStyleFilter(st)}
              >
                {ic && <SpaceIcon uiStore={uiStore} name={ic} size={12} />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>语义：</span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={colorFilter === 'all' ? 'true' : 'false'}
              onClick={() => setColorFilter('all')}
            >
              全部
            </button>
            {paletteItems.map((item) => {
              const c = item.id
              const cTok = resolveColorToken(c, ui.colorLabels)
              return (
                <button
                  key={c}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={colorFilter === c ? 'true' : 'false'}
                  onClick={() => setColorFilter(c)}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: resolveSwatchDisplayColor(c, item.hex),
                    }}
                  />
                  <span>{item.label || cTok.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* #Hashtag Cloud Filter Strip */}
        {(allTagStats.length > 0 || tagFilter) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
              paddingTop: 6,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <SpaceIcon uiStore={uiStore} name="tag" size={11.5} />
              <span>标签筛选：</span>
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={tagFilter === '' ? 'true' : 'false'}
              onClick={() => setTagFilter('')}
              style={{ padding: '3px 8px', fontSize: 11 }}
            >
              全部标签
            </button>
            {allTagStats.slice(0, 18).map(({ tag, count }) => (
              <button
                key={tag}
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={tagFilter === tag ? 'true' : 'false'}
                onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                <span>#{tag}</span>
                <span className="rs-num" style={{ opacity: 0.65 }}>
                  {count}
                </span>
              </button>
            ))}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            paddingTop: 8,
            borderTop: '1px solid var(--rs-border)',
          }}
        >
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>来源：</span>
            {(
              [
                ['all', '全部来源'],
                ['native', '阅读器自建'],
                ['dsh', 'DSH 对话摘录'],
                ['weread', '微信读书导入'],
                ...(importedObsidianCount > 0 ? ([['obsidian', `Obsidian 导入 (${importedObsidianCount})`]] as const) : []),
              ] as const
            ).map(([src, label]) => (
              <button
                key={src}
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={sourceFilter === src ? 'true' : 'false'}
                onClick={() => setSourceFilter(src)}
              >
                {label}
              </button>
            ))}
          </div>

          {canDeleteInDsh && importedObsidianCount > 0 && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {confirmPurgeObsidian ? (
                <>
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-solid"
                    disabled={busyAction}
                    onClick={() => void handlePurgeObsidianCards()}
                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                  >
                    <SpaceIcon uiStore={uiStore} name="trash" size={12} />
                    <span>确认仅从 DSH 删除全部导入 ({importedObsidianCount})</span>
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    disabled={busyAction}
                    onClick={() => setConfirmPurgeObsidian(false)}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  onClick={() => setConfirmPurgeObsidian(true)}
                  style={{ fontSize: 11.5, padding: '5px 10px' }}
                >
                  <SpaceIcon uiStore={uiStore} name="trash" size={12} />
                  <span>删除 Obsidian 导入内容 ({importedObsidianCount})</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Multi-Select Batch Editing Console */}
      {batchMode && (
        <div
          className="rs-card"
          style={{
            padding: '11px 14px',
            border: '1.5px solid var(--rs-accent)',
            background: 'var(--rs-surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 650, fontSize: 12.5, color: 'var(--rs-accent)' }}>
                已选 {selectedCardIds.length} / {highlights.length} 张摘录卡片
              </span>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => setSelectedCardIds(highlights.map((h) => h.id))}
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                全选当前列表
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() =>
                  setSelectedCardIds((prev) =>
                    highlights.filter((h) => !prev.includes(h.id)).map((h) => h.id),
                  )
                }
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                反选
              </button>
              {selectedCardIds.length > 0 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() => setSelectedCardIds([])}
                  style={{ padding: '3px 8px', fontSize: 11 }}
                >
                  清空选择
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0 || busyAction}
                onClick={() => void handleBatchPushSynapse()}
              >
                <SpaceIcon uiStore={uiStore} name="synapse" size={11.5} />
                <span>批量入速记板</span>
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0}
                onClick={handleBatchSendToChat}
              >
                <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={11.5} />
                <span>合并发至对话框</span>
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0}
                onClick={handleBatchExportMarkdown}
              >
                <SpaceIcon uiStore={uiStore} name="download" size={11.5} />
                <span>导出 Markdown</span>
              </button>
              {canDeleteInDsh &&
                (confirmBatchDelete ? (
                  <>
                    <button
                      type="button"
                      className="rs-btn rs-btn-danger-solid"
                      disabled={selectedCardIds.length === 0 || busyAction}
                      onClick={() => void handleBatchDelete()}
                      style={{ fontSize: 11.5, padding: '4px 9px' }}
                    >
                      确认删除 ({selectedCardIds.length})
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => setConfirmBatchDelete(false)}
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-outline"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    onClick={() => setConfirmBatchDelete(true)}
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                  >
                    <SpaceIcon uiStore={uiStore} name="trash" size={11.5} />
                    <span>批量删除</span>
                  </button>
                ))}
            </div>
          </div>

          {/* Batch Tags, Batch Color & Batch Style Controls */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTop: '1px solid var(--rs-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="text"
                list="rs-highlight-tag-suggestions"
                className="rs-input"
                value={batchTagDraft}
                onChange={(e) => setBatchTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleBatchAddTags()
                }}
                placeholder="输入 #标签（空格分隔多个）..."
                style={{ width: 185, fontSize: 12, padding: '4px 8px' }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={selectedCardIds.length === 0 || !batchTagDraft.trim() || busyAction}
                onClick={() => void handleBatchAddTags()}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                + 批量加标签
              </button>

              {selectedCardTags.length > 0 && (
                <select
                  className="rs-input"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) void handleBatchRemoveTag(e.target.value)
                  }}
                  style={{ fontSize: 11.5, padding: '4px 7px' }}
                >
                  <option value="">批量移除已有标签…</option>
                  {selectedCardTags.map((t) => (
                    <option key={t} value={t}>
                      移除 #{t}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>批量改色：</span>
                {paletteItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    title={`批量改为：${item.label}`}
                    onClick={() => void handleBatchUpdateAppearance({ color: item.id })}
                    style={{
                      width: 14,
                      height: 14,
                      padding: 0,
                      borderRadius: '50%',
                      border: 'none',
                      background: resolveSwatchDisplayColor(item.id, item.hex),
                      cursor: selectedCardIds.length === 0 ? 'not-allowed' : 'pointer',
                      boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.14)',
                    }}
                  />
                ))}
              </div>

              <div className="rs-segmented" style={{ padding: 2 }}>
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
                    disabled={selectedCardIds.length === 0 || busyAction}
                    onClick={() => void handleBatchUpdateAppearance({ style: st })}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editorial Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(305px, 1fr))', gap: 14 }}>
        {highlights.map((h) => {
          const cToken = resolveColorToken(h.color, ui.colorLabels)
          const sourceBadge =
            h.sourceKind === 'dsh' || h.filePath?.startsWith('dsh-session://')
              ? 'DSH 对话'
              : h.sourceKind === 'weread'
                ? '微信读书'
                : h.sourceKind === 'obsidian'
                  ? 'Obsidian 导入'
                  : h.sourceKind === 'web'
                    ? 'Web 剪藏'
                    : h.sourceKind === 'marginnote'
                      ? 'MarginNote'
                      : null
          const docLabel = String(h.sourceTitle || h.filePath || '未命名文献').split('/').pop()
          const isCardSelected = selectedCardIds.includes(h.id)
          const cleanTags = Array.from(
            new Set((h.tags ?? []).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)),
          )

          return (
            <article
              key={h.id}
              className="rs-card"
              onClick={
                batchMode
                  ? () =>
                      setSelectedCardIds((prev) =>
                        prev.includes(h.id) ? prev.filter((x) => x !== h.id) : [...prev, h.id],
                      )
                  : undefined
              }
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 10,
                border: isCardSelected ? '1.5px solid var(--rs-accent)' : undefined,
                cursor: batchMode ? 'pointer' : 'default',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 11.5,
                    marginBottom: 8,
                    gap: 8,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {batchMode && (
                      <input
                        type="checkbox"
                        checked={isCardSelected}
                        onChange={() => {}}
                        style={{ margin: 0, accentColor: 'var(--rs-accent)', pointerEvents: 'none' }}
                      />
                    )}
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        color: 'var(--rs-ink-2)',
                        fontWeight: 500,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: cToken.hex,
                          flexShrink: 0,
                        }}
                      />
                      <span>
                        {resolveStyleLabel(h.style)} · {cToken.label}
                      </span>
                    </span>
                    {sourceBadge && (
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: 'var(--rs-surface-subtle)',
                          border: '1px solid var(--rs-border)',
                          color: 'var(--rs-ink-3)',
                          fontSize: 10.5,
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {sourceBadge}
                      </span>
                    )}
                  </div>
                  <span
                    onClick={(e) => {
                      e.stopPropagation()
                      uiStore.navigateToReader(h.archiveId || h.filePath, h.content)
                    }}
                    title={`点击跳转原文：《${docLabel}》`}
                    style={{
                      color: 'var(--rs-ink-3)',
                      cursor: 'pointer',
                      flex: '0 1 auto',
                      minWidth: 0,
                      maxWidth: '52%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      textAlign: 'right',
                    }}
                  >
                    《{docLabel}》
                  </span>
                </div>

                {(() => {
                  const trimmedTitle = (h.cardTitle || '').trim()
                  const trimmedBody = (h.content || '').trim()
                  const normTitle = trimmedTitle.replace(/^[“"「『]+|[”"」』….\s]+$/gu, '')
                  const normBody = trimmedBody.replace(/^[“"「『]+/gu, '')
                  const isAutoPrefixTitle =
                    !trimmedTitle ||
                    trimmedTitle === trimmedBody ||
                    (normTitle.length > 0 && normBody.startsWith(normTitle))
                  if (isAutoPrefixTitle) return null
                  return (
                    <div className="rs-display" style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>
                      {trimmedTitle}
                    </div>
                  )
                })()}

                {h.meta?.cropImageDataUrl && (
                  <img
                    src={h.meta.cropImageDataUrl}
                    alt="PDF 区域框选摘录"
                    style={{
                      width: '100%',
                      borderRadius: 7,
                      border: '1px solid var(--rs-border)',
                      marginBottom: 8,
                    }}
                  />
                )}

                <div className="rs-reading" style={{ lineHeight: 1.72, fontSize: 13.5, marginBottom: 8 }}>
                  <span style={annotationQuoteStyle(h.style, h.color)}>
                    {h.content.replace(/[“"「『]+$/u, '').trim() || h.content}
                  </span>
                </div>

                {/* Card #Hashtag Chips & Quick Inline Tag Adder */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}
                >
                  {cleanTags.map((tag) => (
                    <span
                      key={tag}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: '1px 7px',
                        borderRadius: 99,
                        fontSize: 11,
                        background: tagFilter === tag ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                        color: tagFilter === tag ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
                        border: '1px solid var(--rs-border)',
                      }}
                    >
                      <span
                        onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                        title={`按 #${tag} 筛选卡片`}
                        style={{ cursor: 'pointer' }}
                      >
                        #{tag}
                      </span>
                      {canDeleteInDsh && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveSingleCardTag(h.id, tag)}
                          title={`移除 #${tag}`}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--rs-ink-3)',
                            cursor: 'pointer',
                            padding: '0 1px',
                            fontSize: 11,
                            lineHeight: 1,
                          }}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}

                  {addingTagForId === h.id ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="text"
                        list="rs-highlight-tag-suggestions"
                        className="rs-input"
                        value={singleTagDraft}
                        onChange={(e) => setSingleTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleAddSingleCardTags(h.id)
                          if (e.key === 'Escape') setAddingTagForId(null)
                        }}
                        placeholder="#标签 回车保存"
                        autoFocus
                        style={{ width: 116, fontSize: 11, padding: '2px 6px' }}
                      />
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        onClick={() => void handleAddSingleCardTags(h.id)}
                        style={{ padding: '2px 6px', fontSize: 10.5 }}
                      >
                        确定
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => {
                        setAddingTagForId(h.id)
                        setSingleTagDraft('')
                      }}
                      style={{ padding: '1px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                    >
                      + 标签
                    </button>
                  )}
                </div>

                {h.comments && h.comments.length > 0 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      fontSize: 12,
                      color: 'var(--rs-ink-2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      marginBottom: 8,
                    }}
                  >
                    {h.comments.map((c) => (
                      <div key={c.id}>
                        <strong style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}>
                          {c.type === 'fusion' ? '词条融合：' : c.type === 'ai' ? 'AI 批注：' : '批注：'}
                        </strong>
                        {renderFormattedCommentText(c.content, (tg) => setTagFilter(tg))}
                      </div>
                    ))}
                  </div>
                )}

                {commentingId === h.id && (
                  <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <input
                      type="text"
                      className="rs-input"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void handleSaveComment(h.id)}
                      placeholder="输入批注（可带 #标签 自动提取）..."
                      style={{ flex: 1 }}
                    />
                    <button type="button" className="rs-btn rs-btn-primary" onClick={() => void handleSaveComment(h.id)}>
                      保存
                    </button>
                  </div>
                )}
              </div>

              {/* Card Action Footer */}
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  flexWrap: 'wrap',
                  paddingTop: 8,
                  borderTop: '1px solid var(--rs-border)',
                }}
              >
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  title="作为引用填入对话输入框"
                  onClick={() => {
                    const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
                    const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                    onInsertToComposer({
                      id: `hl:${h.id}`,
                      label: `摘录卡 · ${(h.cardTitle || h.content).slice(0, 14)}`,
                      serializedBlock: `<readingspace-card id="${h.id}" title="${h.cardTitle || ''}" source="${h.sourceTitle || h.filePath}">\n“${h.content}”\n</readingspace-card>${suffix}`,
                    })
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label="引用"
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  title="加入速记板"
                  onClick={() => {
                    void rsApi
                      .upsertSynapse({
                        title: h.cardTitle || `卡片：${h.content.slice(0, 18)}`,
                        content: `“${h.content}”`,
                        sourceTitle: h.sourceTitle,
                        selected: true,
                      })
                      .then(() => {
                        uiStore.revealSynapseSmart()
                        uiStore.showToast('已加入速记板')
                        void onReloadOverview()
                      })
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="synapse"
                    label="速记板"
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  title="加入思维导图"
                  onClick={() => {
                    void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap, alreadyAttached, nodeId }) => {
                      uiStore.revealMindMapSmart(mindMap.id, nodeId)
                      uiStore.showToast(
                        alreadyAttached
                          ? `已在脑图《${mindMap.title}》中，已为你闪烁定位`
                          : `已加入脑图《${mindMap.title}》`,
                      )
                    })
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="mind"
                    label="脑图"
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  title="添加批注"
                  onClick={() => {
                    setCommentingId(commentingId === h.id ? null : h.id)
                    setCommentDraft('')
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="pencil"
                    label="批注"
                    size={11.5}
                  />
                </button>

                {canDeleteInDsh && (
                  <div
                    style={{
                      marginLeft: 'auto',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      flexShrink: 0,
                    }}
                  >
                    {confirmDeleteId === h.id ? (
                      <>
                        <button
                          type="button"
                          className="rs-btn rs-btn-danger-solid"
                          disabled={busyAction}
                          onClick={() => void handleDeleteCard(h.id)}
                          style={{ fontSize: 11.5, padding: '4px 9px', whiteSpace: 'nowrap' }}
                        >
                          确认删除
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          disabled={busyAction}
                          onClick={() => setConfirmDeleteId(null)}
                          style={{ fontSize: 11.5, padding: '4px 8px', whiteSpace: 'nowrap' }}
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        onClick={() => setConfirmDeleteId(h.id)}
                        title="仅从 DSH 独立空间删除此卡片（不影响外部原库）"
                        style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--rs-danger)', whiteSpace: 'nowrap' }}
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
                  </div>
                )}
              </div>
            </article>
          )
        })}
      </div>
        </>
      )}
    </div>
  )
}

/**
 * Full-Featured `速记板` (`SynapsePromptBoard`):
 * - Drag-and-drop card reordering (`synapse.setOrder`) + fine-grained `↑ / ↓`
 * - Independent per-item `[填入 ↗]`, `[复制]`, `[编辑]`, `[置顶]`
 * - Toolbar visibility customization (`synapse-toolbar`)
 */
export function SynapsePromptBoard({
  uiStore,
  onReloadOverview,
  onInsertToComposer,
  compact = false,
}: {
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
  compact?: boolean
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [staging, setStaging] = useState<SynapsePromptItem[]>([])
  const [stagingInput, setStagingInput] = useState('')
  const [customInstruction, setCustomInstruction] = useState('')

  const [multiSelectMode, setMultiSelectMode] = useState(false)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [showCompleted, setShowCompleted] = useState(false)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')

  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)

  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editItemTitle, setEditItemTitle] = useState('')
  const [editItemContent, setEditItemContent] = useState('')

  const reloadStaging = useCallback(async () => {
    const res = await rsApi.listQuickNotes()
    setStaging(res.synapsePrompts)
  }, [])

  useEffect(() => {
    void reloadStaging()
  }, [reloadStaging, ui.refreshTick])

  const { activeList, completedList } = useMemo(() => {
    const active = staging.filter((s) => !s.completedAt)
    const completed = staging.filter((s) => Boolean(s.completedAt))
    active.sort((a, b) => {
      const pa = a.pinnedAt ?? 0
      const pb = b.pinnedAt ?? 0
      if (pa !== pb) return pb - pa
      return 0
    })
    return { activeList: active, completedList: completed }
  }, [staging])

  const handleDropReorder = async (targetId: string) => {
    const srcId = draggingId
    setDraggingId(null)
    setDragOverId(null)
    if (!srcId || srcId === targetId) return
    const nextActive = [...activeList]
    const fromIdx = nextActive.findIndex((x) => x.id === srcId)
    const toIdx = nextActive.findIndex((x) => x.id === targetId)
    if (fromIdx < 0 || toIdx < 0) return
    const [moved] = nextActive.splice(fromIdx, 1)
    nextActive.splice(toIdx, 0, moved)
    const nextAllIds = [...nextActive.map((x) => x.id), ...completedList.map((x) => x.id)]
    setStaging([...nextActive, ...completedList])
    try {
      const res = await rsApi.setSynapseOrder(nextAllIds)
      setStaging(res.synapsePrompts)
    } catch {
      void reloadStaging()
    }
  }

  const handleAddStaging = async () => {
    if (!stagingInput.trim()) return
    const res = await rsApi.upsertSynapse({
      title: stagingInput.trim().slice(0, 24),
      content: stagingInput.trim(),
      selected: true,
    })
    setStaging(res.synapsePrompts)
    setStagingInput('')
    await onReloadOverview()
  }

  const handleSendSingleItem = (item: SynapsePromptItem) => {
    if (!onInsertToComposer) return
    onInsertToComposer(
      {
        id: `synapse-item:${item.id}`,
        label: item.title || item.content.slice(0, 16),
        serializedBlock: item.content,
      },
      true,
    )
  }

  const handleCopyItem = (item: SynapsePromptItem) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(item.content)
      uiStore.showToast('已复制该条速记内容')
    }
  }

  const handleTogglePin = async (item: SynapsePromptItem) => {
    const res = await rsApi.upsertSynapse({
      id: item.id,
      title: item.title,
      content: item.content,
      pinned: !item.pinnedAt,
    })
    setStaging(res.synapsePrompts)
  }

  const handleToggleCompleted = async (item: SynapsePromptItem) => {
    const res = await rsApi.upsertSynapse({
      id: item.id,
      title: item.title,
      content: item.content,
      completed: !item.completedAt,
    })
    setStaging(res.synapsePrompts)
    await onReloadOverview()
  }

  const handleSaveInlineEdit = async () => {
    if (!editingItemId || !editItemContent.trim()) return
    const res = await rsApi.upsertSynapse({
      id: editingItemId,
      title: editItemTitle.trim() || editItemContent.trim().slice(0, 24),
      content: editItemContent.trim(),
    })
    setStaging(res.synapsePrompts)
    setEditingItemId(null)
    uiStore.showToast('已更新速记条目')
  }

  const handleToggleSortByTime = async () => {
    const nextOrder = sortOrder === 'desc' ? 'asc' : 'desc'
    setSortOrder(nextOrder)
    const res = await rsApi.sortSynapseByTime(nextOrder)
    setStaging(res.synapsePrompts)
    uiStore.showToast(nextOrder === 'desc' ? '已按最新添加排序' : '已按最早添加排序')
  }

  const handleMergeChecked = async () => {
    if (checkedIds.length < 2) {
      uiStore.showToast('请至少勾选 2 条片段进行合并')
      return
    }
    const res = await rsApi.mergeSynapse(checkedIds)
    setStaging(res.synapsePrompts)
    setCheckedIds([])
    setMultiSelectMode(false)
    await onReloadOverview()
    uiStore.showToast(`已将 ${checkedIds.length} 条片段合并为一条`)
  }

  const handleBatchDeleteChecked = async () => {
    if (checkedIds.length === 0) return
    const res = await rsApi.batchDeleteSynapse(checkedIds)
    setStaging(res.synapsePrompts)
    setCheckedIds([])
    setMultiSelectMode(false)
    await onReloadOverview()
    uiStore.showToast(`已删除所选 ${checkedIds.length} 条速记`)
  }

  const handleClearAll = async () => {
    const res = await rsApi.batchDeleteSynapse()
    setStaging(res.synapsePrompts)
    setCheckedIds([])
    setConfirmClearAll(false)
    await onReloadOverview()
    uiStore.showToast('已清空速记板')
  }

  const handleComposeBundle = (itemsToCompose: SynapsePromptItem[]) => {
    if (!onInsertToComposer) return
    if (itemsToCompose.length === 0 && !customInstruction.trim()) {
      uiStore.showToast('请至少保留一条待填入的速记内容')
      return
    }
    if (itemsToCompose.length === 1 && !customInstruction.trim()) {
      handleSendSingleItem(itemsToCompose[0])
      return
    }
    const assembled = [
      '<readingspace-synapse-bundle>',
      ...itemsToCompose.map((item, idx) => `[片段 ${idx + 1}] ${item.title}\n${item.content}`),
      '</readingspace-synapse-bundle>',
      ...(customInstruction.trim() ? ['', customInstruction.trim()] : []),
    ].join('\n\n')

    onInsertToComposer(
      {
        id: `synapse-bundle:${Date.now()}`,
        label: `速记板组装 (${itemsToCompose.length} 项)`,
        serializedBlock: assembled,
      },
      true,
    )
  }

  const renderItemCard = (item: SynapsePromptItem, idx: number, isCompletedSection = false) => {
    const isEditing = editingItemId === item.id
    const isChecked = checkedIds.includes(item.id)
    const lineCount = item.content.split('\n').length
    const isLong = lineCount > 3 || item.content.length > 140
    const isExpanded = Boolean(expandedIds[item.id])
    const canDrag = !isEditing && !isCompletedSection
    const isDropTarget = dragOverId === item.id && draggingId !== item.id

    return (
      <div
        key={item.id}
        draggable={canDrag}
        onDragStart={(e) => {
          if (!canDrag) return
          setDraggingId(item.id)
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', item.id)
        }}
        onDragOver={(e) => {
          if (!canDrag || !draggingId) return
          e.preventDefault()
          if (dragOverId !== item.id) setDragOverId(item.id)
        }}
        onDragEnd={() => {
          setDraggingId(null)
          setDragOverId(null)
        }}
        onDrop={(e) => {
          if (!canDrag) return
          e.preventDefault()
          void handleDropReorder(item.id)
        }}
        style={{
          padding: compact ? '8px 9px' : '9px 11px',
          borderRadius: 'var(--rs-radius-ctrl)',
          background: item.pinnedAt ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
          border: isDropTarget
            ? '1.5px dashed var(--rs-accent)'
            : isChecked || item.pinnedAt
              ? '1px solid var(--rs-accent)'
              : '1px solid var(--rs-border)',
          opacity: draggingId === item.id ? 0.52 : isCompletedSection ? 0.68 : 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
        }}
      >
        {isEditing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              type="text"
              className="rs-input"
              value={editItemTitle}
              onChange={(e) => setEditItemTitle(e.target.value)}
              placeholder="片段标题..."
              style={{ fontSize: 12, padding: '4px 8px', fontWeight: 600 }}
            />
            <textarea
              rows={3}
              className="rs-input"
              value={editItemContent}
              onChange={(e) => setEditItemContent(e.target.value)}
              style={{ fontSize: 12, padding: '5px 8px', resize: 'vertical', lineHeight: 1.5 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => setEditingItemId(null)}
                style={{ fontSize: 11, padding: '3px 8px' }}
              >
                取消
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                onClick={() => void handleSaveInlineEdit()}
                style={{ fontSize: 11, padding: '3px 9px' }}
              >
                保存
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                {canDrag && (
                  <span
                    title="按住上下拖动调整顺序"
                    style={{
                      display: 'inline-flex',
                      color: 'var(--rs-ink-3)',
                      cursor: 'grab',
                      flexShrink: 0,
                    }}
                  >
                    <SpaceIcon uiStore={uiStore} name="grip" size={12} />
                  </span>
                )}
                {multiSelectMode ? (
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() =>
                      setCheckedIds((prev) =>
                        prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id],
                      )
                    }
                    title="勾选参与合并或批量操作"
                    style={{ accentColor: 'var(--rs-accent)', flexShrink: 0 }}
                  />
                ) : (
                  <input
                    type="checkbox"
                    checked={Boolean(item.completedAt)}
                    onChange={() => void handleToggleCompleted(item)}
                    title={item.completedAt ? '移回待处理列表' : '标记为已处理归档'}
                    style={{ accentColor: 'var(--rs-accent)', flexShrink: 0 }}
                  />
                )}
                {item.pinnedAt && (
                  <span style={{ color: 'var(--rs-accent)', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>置顶</span>
                )}
                <span
                  style={{
                    fontWeight: 600,
                    fontSize: 12,
                    color: 'var(--rs-ink-1)',
                    textDecoration: isCompletedSection ? 'line-through' : 'none',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {!isCompletedSection && (
                    <span className="rs-num" style={{ color: 'var(--rs-ink-3)', marginRight: 4 }}>
                      #{idx + 1}
                    </span>
                  )}
                  {item.title}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                {onInsertToComposer && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    onClick={() => handleSendSingleItem(item)}
                    title="仅将当前这一条直接填入 DSH 对话输入框（不捆绑其他条目）"
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    <span>填入</span>
                    <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={10.5} />
                  </button>
                )}

                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() => handleCopyItem(item)}
                  title="复制此条文本"
                  style={{ padding: '2px 5px' }}
                >
                  <SpaceIcon uiStore={uiStore} name="copy" size={11} />
                </button>

                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() => {
                    setEditingItemId(item.id)
                    setEditItemTitle(item.title)
                    setEditItemContent(item.content)
                  }}
                  title="编辑此条内容"
                  style={{ padding: '2px 5px' }}
                >
                  <SpaceIcon uiStore={uiStore} name="pencil" size={11} />
                </button>

                {!isCompletedSection && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    onClick={() => void handleTogglePin(item)}
                    title={item.pinnedAt ? '取消置顶' : '置顶此条'}
                    style={{
                      padding: '2px 5px',
                      color: item.pinnedAt ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
                    }}
                  >
                    <SpaceIcon uiStore={uiStore} name="pin" size={11} />
                  </button>
                )}

                {!compact && !isCompletedSection && (
                  <>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => void rsApi.reorderSynapse(item.id, 'up').then((r) => setStaging(r.synapsePrompts))}
                      title="上移"
                      style={{ padding: '2px 5px', fontSize: 11 }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => void rsApi.reorderSynapse(item.id, 'down').then((r) => setStaging(r.synapsePrompts))}
                      title="下移"
                      style={{ padding: '2px 5px', fontSize: 11 }}
                    >
                      ↓
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() =>
                    void rsApi.deleteSynapse(item.id).then((r) => {
                      setStaging(r.synapsePrompts)
                      void onReloadOverview()
                    })
                  }
                  title="删除此条"
                  style={{ padding: '2px 5px', color: 'var(--rs-ink-3)' }}
                >
                  <SpaceIcon uiStore={uiStore} name="close" size={11} />
                </button>
              </div>
            </div>

            <div
              className="rs-reading"
              style={{
                fontSize: 12,
                color: 'var(--rs-ink-2)',
                whiteSpace: 'pre-wrap',
                lineHeight: 1.55,
                ...(isLong && !isExpanded
                  ? {
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }
                  : {}),
              }}
            >
              {item.content}
            </div>

            {isLong && (
              <div>
                <button
                  type="button"
                  onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !isExpanded }))}
                  style={{
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    color: 'var(--rs-accent)',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {isExpanded ? '收起全文 ▲' : '展开全文 ▼'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 8 : 11,
        flex: compact ? 1 : undefined,
        minHeight: compact ? 0 : undefined,
        padding: compact ? 10 : 0,
      }}
    >
      {!compact && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="synapse" size={15} />
              <span>速记板</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2, lineHeight: 1.45 }}>
              支持按住左侧把手上下拖动调整顺序，单条「填入 ↗」直达对话框，或多选合并组装发送。
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Input */}
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="rs-input"
          value={stagingInput}
          onChange={(e) => setStagingInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void handleAddStaging()}
          placeholder="新增速记片段或追问要点（回车添加）..."
          style={{ flex: 1, minWidth: 0, fontSize: 12, padding: compact ? '5px 9px' : undefined }}
        />
        <button
          type="button"
          className="rs-btn rs-btn-primary"
          disabled={!stagingInput.trim()}
          onClick={() => void handleAddStaging()}
          style={{ padding: compact ? '5px 9px' : '6px 11px', fontSize: 12 }}
        >
          + 添加
        </button>
      </div>

      {/* Batch, Sort & Customizable Utility Bar */}
      {staging.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
            {isToolbarItemVisible(ui, 'synapse-toolbar', 'multiSelect') && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={multiSelectMode ? 'true' : 'false'}
                onClick={() => {
                  setMultiSelectMode((v) => !v)
                  setCheckedIds([])
                }}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <span>{multiSelectMode ? '退出多选' : '多选/合并'}</span>
              </button>
            )}

            {isToolbarItemVisible(ui, 'synapse-toolbar', 'sortTime') && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => void handleToggleSortByTime()}
                title="按创建时间正序/倒序排列"
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <SpaceIcon uiStore={uiStore} name="arrowUpDown" size={10.5} />
                <span>{sortOrder === 'desc' ? '最新在前' : '最早在前'}</span>
              </button>
            )}

            {multiSelectMode && checkedIds.length >= 2 && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => void handleMergeChecked()}
                style={{ padding: '2px 8px', fontSize: 11, color: 'var(--rs-accent)' }}
              >
                <SpaceIcon uiStore={uiStore} name="gitMerge" size={11} />
                <span>合并为一条 ({checkedIds.length})</span>
              </button>
            )}

            {multiSelectMode && checkedIds.length > 0 && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                onClick={() => void handleBatchDeleteChecked()}
                style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-danger)' }}
              >
                删除所选 ({checkedIds.length})
              </button>
            )}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {isToolbarItemVisible(ui, 'synapse-toolbar', 'clearAll') &&
              (confirmClearAll ? (
                <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-solid"
                    onClick={() => void handleClearAll()}
                    style={{ padding: '2px 7px', fontSize: 10.5 }}
                  >
                    确认清空
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => setConfirmClearAll(false)}
                    style={{ padding: '2px 6px', fontSize: 10.5 }}
                  >
                    取消
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() => setConfirmClearAll(true)}
                  style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                >
                  清空
                </button>
              ))}

            <ToolbarCustomizer
              uiStore={uiStore}
              toolbarId="synapse-toolbar"
              title="速记板工具栏显隐"
              compact
              items={[
                { key: 'multiSelect', label: '多选 / 合并按钮' },
                { key: 'sortTime', label: '时间排序切换' },
                { key: 'clearAll', label: '清空按钮' },
                { key: 'composeAll', label: '底部整板组装按钮' },
              ]}
            />
          </div>
        </div>
      )}

      {/* Scrollable Items List */}
      <div
        className="rs-scroll"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          ...(compact ? { flex: 1, overflowY: 'auto', minHeight: 0 } : {}),
        }}
      >
        {activeList.map((item, idx) => renderItemCard(item, idx, false))}

        {activeList.length === 0 && completedList.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '12px 4px' }}>
            划选阅读器或对话中的任意语句点击「速记板」即可收集至此，支持拖拽调序、单条直填、置顶与合并。
          </div>
        )}

        {completedList.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={() => setShowCompleted((v) => !v)}
              style={{ padding: '3px 6px', fontSize: 11.5, color: 'var(--rs-ink-3)' }}
            >
              <span>
                {showCompleted ? '▾' : '▸'} 已完成归档 ({completedList.length})
              </span>
            </button>
            {showCompleted && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 5 }}>
                {completedList.map((item, idx) => renderItemCard(item, idx, true))}
              </div>
            )}
          </div>
        )}
      </div>

      {!compact && activeList.length > 0 && isToolbarItemVisible(ui, 'synapse-toolbar', 'composeAll') && (
        <textarea
          rows={2}
          className="rs-input"
          value={customInstruction}
          onChange={(e) => setCustomInstruction(e.target.value)}
          placeholder="可选：补充批量组装时的统一分析指令..."
          style={{ width: '100%', resize: 'vertical', fontSize: 12 }}
        />
      )}

      {onInsertToComposer && activeList.length > 0 && isToolbarItemVisible(ui, 'synapse-toolbar', 'composeAll') && (
        <button
          type="button"
          className="rs-btn rs-btn-secondary"
          onClick={() => {
            const targets =
              multiSelectMode && checkedIds.length > 0
                ? activeList.filter((x) => checkedIds.includes(x.id))
                : activeList
            handleComposeBundle(targets)
          }}
          style={{ width: '100%', padding: compact ? '6px 10px' : '8px 12px', fontSize: 12 }}
        >
          <span>
            {multiSelectMode && checkedIds.length > 0
              ? `合并填入所选 (${checkedIds.length} 项)`
              : `全部组装填入对话框 (${activeList.length} 项)`}
          </span>
          <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={12} />
        </button>
      )}
    </div>
  )
}

export function SynapseSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [quickNotes, setQuickNotes] = useState<QuickNoteRecord[]>([])
  const [archives, setArchives] = useState<ArchiveItem[]>([])
  const [noteTitle, setNoteTitle] = useState('')
  const [noteBody, setNoteBody] = useState('')
  const [kind, setKind] = useState<'note' | 'todo'>('note')

  const [dueAtMs, setDueAtMs] = useState<number | null>(null)
  const [priority, setPriority] = useState<TodoPriorityLevel>('none')
  const [recurrence, setRecurrence] = useState<TodoRecurrenceRule>('none')
  const [linkedArchiveId, setLinkedArchiveId] = useState('')
  const [syncingDidaId, setSyncingDidaId] = useState<string | null>(null)
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null)

  // Inline Edit State for Existing Todo / QuickNote (syncs modifications to Dida365 when enabled!)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editDueAt, setEditDueAt] = useState<number | null>(null)
  const [editPriority, setEditPriority] = useState<TodoPriorityLevel>('none')
  const [editRecurrence, setEditRecurrence] = useState<TodoRecurrenceRule>('none')

  const canDeleteInDsh = overview?.isStandaloneMode !== false

  const reload = useCallback(async () => {
    const [qnRes, arcRes] = await Promise.all([
      rsApi.listQuickNotes(),
      rsApi.listArchives().catch(() => ({ archives: [] as ArchiveItem[] })),
    ])
    setQuickNotes(qnRes.quickNotes)
    setArchives(arcRes.archives)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload, ui.refreshTick])

  // Reconcile remote Dida365 / TickTick completion status lightly when viewing Todos
  useEffect(() => {
    if (!ui.didaEnabled || !ui.didaSyncUpdates) return
    let cancelled = false
    void rsApi
      .didaPullStatus()
      .then((res) => {
        if (!cancelled && res.syncedCount > 0) {
          setQuickNotes(res.quickNotes)
          void onReloadOverview()
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [ui.didaEnabled, ui.didaSyncUpdates, onReloadOverview])

  const handleCreateQuick = async () => {
    if (!noteBody.trim()) return
    if (kind === 'todo' && dueAtMs && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {})
    }
    const created = await rsApi.upsertQuickNote({
      kind,
      title: noteTitle.trim() || noteBody.trim().slice(0, 26),
      content: noteBody.trim(),
      dueAt: kind === 'todo' ? dueAtMs : null,
      priority: kind === 'todo' ? priority : undefined,
      recurrence: kind === 'todo' ? recurrence : undefined,
      linkedArchiveId: kind === 'todo' && linkedArchiveId ? linkedArchiveId : undefined,
      tags: [kind === 'todo' ? '待办' : '闪念'],
    })
    setNoteTitle('')
    setNoteBody('')
    setDueAtMs(null)
    setPriority('none')
    setRecurrence('none')
    uiStore.showToast(
      kind === 'todo'
        ? ui.didaEnabled && ui.didaAutoSync
          ? '已保存待办并自动同步至滴答清单'
          : '已保存阅读待办'
        : '已保存灵感闪念',
    )
    await reload()
    await onReloadOverview()
    return created
  }

  const startEditNote = (qn: QuickNoteRecord) => {
    setEditingNoteId(qn.clientNoteId)
    setEditTitle(qn.title)
    setEditContent(qn.content)
    setEditDueAt(qn.dueAt ?? null)
    setEditPriority(qn.priority ?? 'none')
    setEditRecurrence(qn.recurrence ?? 'none')
  }

  const handleSaveEditedNote = async (qn: QuickNoteRecord) => {
    if (!editContent.trim()) return
    await rsApi.upsertQuickNote({
      clientNoteId: qn.clientNoteId,
      kind: qn.kind,
      completed: qn.completed,
      linkedArchiveId: qn.linkedArchiveId,
      linkedHighlightId: qn.linkedHighlightId,
      dueAt: qn.kind === 'todo' ? editDueAt : null,
      priority: qn.kind === 'todo' ? editPriority : undefined,
      recurrence: qn.kind === 'todo' ? editRecurrence : undefined,
      externalTaskId: qn.externalTaskId,
      externalProjectId: qn.externalProjectId,
      externalTaskUrl: qn.externalTaskUrl,
      title: editTitle.trim() || editContent.trim().slice(0, 26),
      content: editContent.trim(),
      tags: qn.tags,
    })
    setEditingNoteId(null)
    await reload()
    await onReloadOverview()
    uiStore.showToast(
      qn.externalTaskId && ui.didaEnabled && ui.didaSyncUpdates
        ? '已保存修改并同步更新滴答清单任务'
        : '已更新待办内容',
    )
  }

  const handleSyncToDida = async (qn: QuickNoteRecord) => {
    setSyncingDidaId(qn.clientNoteId)
    try {
      await rsApi.didaSyncTodo(qn.clientNoteId)
      uiStore.showToast('已同步至你的滴答清单 / TickTick')
      await reload()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncingDidaId(null)
    }
  }

  const handleDeleteNote = async (clientNoteId: string) => {
    try {
      await rsApi.deleteQuickNote(clientNoteId)
      setConfirmDeleteNoteId(null)
      uiStore.showToast('已删除该条记录')
      await reload()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const toDatetimeLocalValue = (ms: number | null): string => {
    if (!ms) return ''
    const d = new Date(ms)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 16 }}>
      {/* Left Column: Unified `闪念待办` with Built-in Reminders, `.ics` Export & Automatic Dida365 Two-Way Sync */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="synapse" size={14.5} />
              <span>闪念待办</span>
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {kind === 'todo' &&
                (ui.didaEnabled ? (
                  <label
                    title="开启后，新建、修改或勾选完成待办都会自动同步至滴答清单 / TickTick"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11.5,
                      color: ui.didaAutoSync ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={ui.didaAutoSync}
                      onChange={(e) => {
                        const checked = e.target.checked
                        uiStore.setDidaQuickFlags({ didaAutoSync: checked })
                        uiStore.showToast(checked ? '已开启新建待办自动同步滴答清单' : '已切换为手动按需同步滴答')
                      }}
                      style={{ margin: 0, accentColor: 'var(--rs-accent)' }}
                    />
                    <span>自动同步滴答</span>
                  </label>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    onClick={() => uiStore.setActiveSpace('settings')}
                    style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                  >
                    配置滴答同步 ↗
                  </button>
                ))}

              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={kind === 'note' ? 'true' : 'false'}
                  onClick={() => setKind('note')}
                >
                  灵感闪念
                </button>
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={kind === 'todo' ? 'true' : 'false'}
                  onClick={() => setKind('todo')}
                >
                  阅读待办
                </button>
              </div>
            </div>
          </div>

          <input
            type="text"
            className="rs-input"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder={kind === 'todo' ? '待办事项标题（如：精读第 3 章并整理导图）...' : '简短标题（可选）...'}
          />

          {kind === 'todo' && (
            <div
              style={{
                padding: '9px 10px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 11.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <SpaceIcon uiStore={uiStore} name="bell" size={12} />
                <span style={{ color: 'var(--rs-ink-2)', fontWeight: 500 }}>提醒：</span>
                {(
                  [
                    ['30m', '30分钟后'],
                    ['tonight', '今晚20:00'],
                    ['tomorrow', '明早09:00'],
                    ['weekend', '本周末'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => setDueAtMs(computeDuePreset(key))}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    {label}
                  </button>
                ))}
                {dueAtMs && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    onClick={() => setDueAtMs(null)}
                    style={{ padding: '2px 6px', fontSize: 11 }}
                  >
                    清除时间
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="datetime-local"
                  className="rs-input"
                  value={toDatetimeLocalValue(dueAtMs)}
                  onChange={(e) => {
                    const parsed = e.target.value ? new Date(e.target.value).getTime() : null
                    setDueAtMs(parsed && Number.isFinite(parsed) ? parsed : null)
                  }}
                  style={{ fontSize: 11.5, padding: '4px 7px' }}
                />

                <select
                  className="rs-input"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TodoPriorityLevel)}
                  style={{ fontSize: 11.5, padding: '4px 7px' }}
                  title="优先级"
                >
                  <option value="none">优先级：无</option>
                  <option value="high">优先级：高</option>
                  <option value="medium">优先级：中</option>
                  <option value="low">优先级：低</option>
                </select>

                <select
                  className="rs-input"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as TodoRecurrenceRule)}
                  style={{ fontSize: 11.5, padding: '4px 7px' }}
                  title="重复提醒周期"
                >
                  <option value="none">不重复</option>
                  <option value="daily">每天重复</option>
                  <option value="weekly">每周重复</option>
                </select>
              </div>

              {archives.length > 0 && (
                <select
                  className="rs-input"
                  value={linkedArchiveId}
                  onChange={(e) => setLinkedArchiveId(e.target.value)}
                  style={{ fontSize: 11.5, padding: '4px 8px' }}
                >
                  <option value="">关联阅读文献（可选，提醒时可一键打开阅读）...</option>
                  {archives.map((a) => (
                    <option key={a.id} value={a.id}>
                      《{a.title}》
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="rs-composer">
            <textarea
              rows={3}
              className="rs-composer-textarea"
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder={
                kind === 'todo'
                  ? '输入具体阅读计划、章节目标或思考问题...'
                  : '记录一闪而过的读书念头、写作提纲或待查问题...'
              }
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={!noteBody.trim()}
                onClick={() => void handleCreateQuick()}
              >
                保存{kind === 'todo' ? '待办' : '闪念'}
              </button>
            </div>
          </div>
        </div>

        {quickNotes.map((qn) => {
          const isEditingThis = editingNoteId === qn.clientNoteId
          const dueBadge = qn.kind === 'todo' && qn.dueAt && !qn.completed ? formatDueBadge(qn.dueAt) : null
          const linkedArc = qn.linkedArchiveId ? archives.find((a) => a.id === qn.linkedArchiveId) : undefined
          const priorityColor =
            qn.priority === 'high'
              ? 'var(--rs-danger)'
              : qn.priority === 'medium'
                ? '#D97706'
                : qn.priority === 'low'
                  ? 'var(--rs-accent)'
                  : null

          return (
            <div
              key={qn.clientNoteId}
              className="rs-card"
              style={{
                opacity: qn.completed && !isEditingThis ? 0.65 : 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {isEditingThis ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    type="text"
                    className="rs-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="标题..."
                    style={{ fontWeight: 600 }}
                  />
                  {qn.kind === 'todo' && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        type="datetime-local"
                        className="rs-input"
                        value={toDatetimeLocalValue(editDueAt)}
                        onChange={(e) => {
                          const parsed = e.target.value ? new Date(e.target.value).getTime() : null
                          setEditDueAt(parsed && Number.isFinite(parsed) ? parsed : null)
                        }}
                        style={{ fontSize: 11.5, padding: '4px 7px' }}
                      />
                      <select
                        className="rs-input"
                        value={editPriority}
                        onChange={(e) => setEditPriority(e.target.value as TodoPriorityLevel)}
                        style={{ fontSize: 11.5, padding: '4px 7px' }}
                      >
                        <option value="none">优先级：无</option>
                        <option value="high">优先级：高</option>
                        <option value="medium">优先级：中</option>
                        <option value="low">优先级：低</option>
                      </select>
                      <select
                        className="rs-input"
                        value={editRecurrence}
                        onChange={(e) => setEditRecurrence(e.target.value as TodoRecurrenceRule)}
                        style={{ fontSize: 11.5, padding: '4px 7px' }}
                      >
                        <option value="none">不重复</option>
                        <option value="daily">每天重复</option>
                        <option value="weekly">每周重复</option>
                      </select>
                    </div>
                  )}
                  <textarea
                    rows={3}
                    className="rs-input"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    style={{ resize: 'vertical', lineHeight: 1.55 }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => setEditingNoteId(null)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      onClick={() => void handleSaveEditedNote(qn)}
                    >
                      保存修改
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      {qn.kind === 'todo' ? (
                        <input
                          type="checkbox"
                          checked={qn.completed}
                          onChange={() =>
                            void rsApi.toggleTodo(qn.clientNoteId).then((res) => {
                              void reload()
                              void onReloadOverview()
                              if (res.item?.completed && qn.externalTaskId && ui.didaEnabled && ui.didaSyncUpdates) {
                                uiStore.showToast('已完成待办并同步勾选滴答清单')
                              }
                            })
                          }
                          style={{ accentColor: 'var(--rs-accent)', flexShrink: 0 }}
                        />
                      ) : (
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: 'var(--rs-accent)',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <span
                        className="rs-display"
                        style={{
                          fontWeight: 600,
                          fontSize: 13.5,
                          textDecoration: qn.completed ? 'line-through' : 'none',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {qn.title}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                      {priorityColor && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 6px',
                            borderRadius: 99,
                            border: `1px solid ${priorityColor}`,
                            color: priorityColor,
                            fontWeight: 600,
                          }}
                        >
                          {qn.priority === 'high' ? '高优' : qn.priority === 'medium' ? '中优' : '低优'}
                        </span>
                      )}
                      {qn.recurrence && qn.recurrence !== 'none' && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 6px',
                            borderRadius: 99,
                            background: 'var(--rs-surface-subtle)',
                            color: 'var(--rs-ink-3)',
                          }}
                        >
                          {qn.recurrence === 'daily' ? '每天' : '每周'}
                        </span>
                      )}
                      {dueBadge && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 7px',
                            borderRadius: 99,
                            background: dueBadge.overdue ? 'var(--rs-danger-soft)' : 'var(--rs-accent-soft)',
                            color: dueBadge.overdue ? 'var(--rs-danger)' : 'var(--rs-accent)',
                            fontWeight: 600,
                          }}
                        >
                          {dueBadge.text}
                        </span>
                      )}
                    </div>
                  </div>

                  {linkedArc && (
                    <div>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        onClick={() => uiStore.navigateToReader(linkedArc.id)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <SpaceIcon uiStore={uiStore} name="reader" size={11} />
                        <span>去读《{linkedArc.title}》</span>
                      </button>
                    </div>
                  )}

                  <div style={{ fontSize: 13, color: 'var(--rs-ink-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {qn.content}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => startEditNote(qn)}
                      title="编辑内容与提醒设置"
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="pencil"
                        label="编辑"
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => {
                        void rsApi.upsertSynapse({ title: qn.title, content: qn.content, selected: true }).then(() => {
                          uiStore.bumpRefresh()
                          uiStore.showToast('已加入速记板')
                          void onReloadOverview()
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="synapse"
                        label="速记板"
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => {
                        const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
                        const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                        onInsertToComposer({
                          id: `qn:${qn.clientNoteId}`,
                          label: `闪念 · ${qn.title.slice(0, 14)}`,
                          serializedBlock: `<readingspace-note title="${qn.title}">\n${qn.content}\n</readingspace-note>${suffix}`,
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowUpRight"
                        label="引用"
                        size={11.5}
                      />
                    </button>

                    {qn.kind === 'todo' && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        onClick={() => downloadTodoAsIcs(qn)}
                        title="导出通用 .ics 日历文件"
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="calendar"
                          label="导出日历"
                          size={11.5}
                        />
                      </button>
                    )}

                    {qn.kind === 'todo' && ui.didaEnabled && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        disabled={syncingDidaId === qn.clientNoteId}
                        onClick={() => {
                          if (qn.externalTaskUrl && typeof window !== 'undefined') {
                            window.open(qn.externalTaskUrl, '_blank', 'noopener,noreferrer')
                          } else {
                            void handleSyncToDida(qn)
                          }
                        }}
                        title={
                          qn.externalTaskUrl
                            ? '已同步至滴答清单，点击在浏览器打开'
                            : '同步至你的滴答清单 / TickTick 账号'
                        }
                      >
                        <SpaceIcon uiStore={uiStore} name={qn.externalTaskUrl ? 'check' : 'arrowUpRight'} size={11.5} />
                        <span>
                          {syncingDidaId === qn.clientNoteId
                            ? '同步中…'
                            : qn.externalTaskUrl
                              ? '打开滴答'
                              : '同步至滴答'}
                        </span>
                      </button>
                    )}

                    {canDeleteInDsh && (
                      <div style={{ marginLeft: 'auto', display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                        {confirmDeleteNoteId === qn.clientNoteId ? (
                          <>
                            <button
                              type="button"
                              className="rs-btn rs-btn-danger-solid"
                              onClick={() => void handleDeleteNote(qn.clientNoteId)}
                              style={{ fontSize: 11, padding: '3px 8px' }}
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              onClick={() => setConfirmDeleteNoteId(null)}
                              style={{ fontSize: 11, padding: '3px 7px' }}
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            onClick={() => setConfirmDeleteNoteId(qn.clientNoteId)}
                            style={{ padding: '3px 6px', color: 'var(--rs-danger)', fontSize: 11.5 }}
                            title="删除此条记录"
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="trash"
                              label="删除"
                              size={11.5}
                            />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>

      {/* Right Column: Full-Featured `速记板` */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SynapsePromptBoard
            uiStore={uiStore}
            onReloadOverview={onReloadOverview}
            onInsertToComposer={onInsertToComposer}
          />
        </div>
      </div>
    </div>
  )
}
