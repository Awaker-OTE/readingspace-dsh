import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {
  AnnotationStyle,
  ArchiveItem,
  HighlightColor,
  HighlightSortBy,
  LookupMarkRecord,
  MindMapDoc,
  OptimizedHighlight,
  QuickNoteRecord,
  SortDirection,
  SynapsePromptItem,
  TodoPriorityLevel,
  TodoRecurrenceRule,
} from '../../core/types.ts'
import { resolveHighlightInChapterOffset } from '../../core/book-order.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import { ReorderHandle, useListReorder } from '../ListReorder.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import {
  annotationQuoteStyle,
  closeContainingDetails,
  DEFAULT_HIGHLIGHT_PALETTE,
  primaryModifierLabel,
  resolveColorToken,
  resolveStyleLabel,
  resolveSwatchDisplayColor,
} from './shared-styles.ts'
import { TagFilterSection } from './TagSections.tsx'
import { ArchivePickerPopover } from './ArchivePickerPopover.tsx'
import {
  extractClipboardImageFiles,
  HighlightImageLightbox,
  isWeReadDoodleHighlight,
  MediaAttachmentStrip,
  MediaUploadButton,
  resolveHighlightImageSrc,
  uploadClientImageFile,
  type HighlightImagePreviewData,
} from './HighlightImageLightbox.tsx'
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
  d.setDate(d.getDate() + (6 - day + 7) % 7)
  d.setHours(10, 0, 0, 0)
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + (day === 6 ? 1 : 7))
  return d.getTime()
}

function toDatetimeLocalValue(ms: number | null): string {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface TodoReminder {
  dueAt: number | null
  priority: TodoPriorityLevel
  recurrence: TodoRecurrenceRule
}

export const DEFAULT_TODO_REMINDER: TodoReminder = { dueAt: null, priority: 'none', recurrence: 'none' }

export function TodoReminderFields({ uiStore, value, onChange }: {
  uiStore: ReadingSpaceUiStore
  value: TodoReminder
  onChange: (value: TodoReminder) => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const mode = ui.buttonDisplayMode === 'text' ? 'text' : 'both'
  return (
    <div className="rs-controls-compact" role="group" aria-label="待办提醒设置"
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 8,
        padding: 8,
        background: 'var(--rs-surface-subtle)',
        borderRadius: 'var(--rs-radius-ctrl)',
        border: '1px solid var(--rs-border)',
        minWidth: 0,
        maxWidth: '100%',
      }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
        {([
          ['30m', '30分钟后'],
          ['tonight', '今晚20:00'],
          ['tomorrow', '明早09:00'],
          ['weekend', '本周末'],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" className="rs-btn rs-btn-pill"
            onClick={() => onChange({ ...value, dueAt: computeDuePreset(key) })}
            style={{ paddingInline: 6 }}>
            <RsBtnLabel mode={mode} iconStyle={ui.iconStyle} icon="clock" label={label} />
          </button>
        ))}
        <button type="button" className="rs-btn rs-btn-ghost" aria-label="清除提醒时间"
          title="清除提醒时间" disabled={value.dueAt === null}
          onClick={() => onChange({ ...value, dueAt: null })} style={{ paddingInline: 6 }}>
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清除时间" />
        </button>
      </div>
      <input type="datetime-local" className="rs-input" aria-label="提醒时间" value={toDatetimeLocalValue(value.dueAt)}
        onChange={(event) => {
          const dueAt = Date.parse(event.target.value)
          onChange({ ...value, dueAt: Number.isFinite(dueAt) ? dueAt : null })
        }}
        style={{ minWidth: 0, width: '100%', maxWidth: '100%', boxSizing: 'border-box', padding: '5px 8px', fontSize: 11.5 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(120px, 100%), 1fr))', gap: 6, minWidth: 0 }}>
        <select className="rs-input" aria-label="重复周期" value={value.recurrence}
          onChange={(event) => onChange({ ...value, recurrence: event.target.value as TodoRecurrenceRule })}
          style={{ width: '100%', minWidth: 0, maxWidth: '100%', padding: '5px 8px', fontSize: 11.5 }}>
          <option value="none">不重复</option>
          <option value="daily">每天重复</option>
          <option value="weekly">每周重复</option>
        </select>
        <select className="rs-input" aria-label="优先级" value={value.priority}
          onChange={(event) => onChange({ ...value, priority: event.target.value as TodoPriorityLevel })}
          style={{ width: '100%', minWidth: 0, maxWidth: '100%', padding: '5px 8px', fontSize: 11.5 }}>
          <option value="none">优先级：无</option>
          <option value="high">优先级：高</option>
          <option value="medium">优先级：中</option>
          <option value="low">优先级：低</option>
        </select>
      </div>
    </div>
  )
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
  const [focusMarkId, setFocusMarkId] = useState<string | null>(null)
  const [highlights, setHighlights] = useState<OptimizedHighlight[]>([])
  const [allArchives, setAllArchives] = useState<ArchiveItem[]>([])
  const [archiveCardCounts, setArchiveCardCounts] = useState<Record<string, number>>({})
  const [mindMaps, setMindMaps] = useState<MindMapDoc[]>([])
  const [quickNotes, setQuickNotes] = useState<QuickNoteRecord[]>([])
  const [lookupMarks, setLookupMarks] = useState<LookupMarkRecord[]>([])
  const [query, setQuery] = useState('')
  const [styleFilter, setStyleFilter] = useState<AnnotationStyle | 'all'>('all')
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'native' | 'dsh' | 'weread' | 'obsidian'>('all')
  const [featureFilter, setFeatureFilter] = useState<'all' | 'doodle' | 'withComment' | 'noComment' | 'remoteDeleted'>('all')
  const [timeSpanFilter, setTimeSpanFilter] = useState<'all' | 'today' | '7d' | '30d'>('all')
  const [tagFilter, setTagFilter] = useState<string>('')
  const [singleBookSortOverride, setSingleBookSortOverride] = useState<{
    archiveId: string
    sortBy: HighlightSortBy
    sortOrder: SortDirection
  } | null>(null)
  const [detailCardId, setDetailCardId] = useState<string | null>(null)

  const [commentingId, setCommentingId] = useState<string | null>(null)
  const [commentDraft, setCommentDraft] = useState('')
  const [commentImages, setCommentImages] = useState<string[]>([])
  const [uploadingHlImg, setUploadingHlImg] = useState(false)
  const hlCardImgInputRef = useRef<HTMLInputElement | null>(null)
  const [hlCardImgTargetId, setHlCardImgTargetId] = useState<string | null>(null)
  const [addingTagForId, setAddingTagForId] = useState<string | null>(null)
  const [singleTagDraft, setSingleTagDraft] = useState('')
  const [restyleCardId, setRestyleCardId] = useState<string | null>(null)

  // Multi-Select Batch Card Editing Mode
  const [batchMode, setBatchMode] = useState(false)
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([])
  const [batchTagDraft, setBatchTagDraft] = useState('')
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [confirmPurgeObsidian, setConfirmPurgeObsidian] = useState(false)
  const [busyAction, setBusyAction] = useState(false)
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null)
  const [lightboxPreview, setLightboxPreview] = useState<HighlightImagePreviewData | null>(null)
  const [expandedQuoteIds, setExpandedQuoteIds] = useState<Record<string, boolean>>({})

  const importedObsidianCount = overview?.importedObsidianHighlights ?? 0
  const canDeleteInDsh = overview?.isStandaloneMode !== false

  // Smart sort resolution (User-confirmed Enhancement 1 & 2):
  // - Single book selected -> auto-default to `bookOrder` + `'asc'` (unless overridden temporarily for that book)
  // - All books -> honor & persist global preference `ui.highlightSortBy` + `ui.highlightSortOrder`
  const activeBookFilter = ui.highlightArchiveFilter ?? ''
  const effectiveSortBy: HighlightSortBy = activeBookFilter
    ? singleBookSortOverride?.archiveId === activeBookFilter
      ? singleBookSortOverride.sortBy
      : 'bookOrder'
    : ui.highlightSortBy
  const effectiveSortOrder: SortDirection = activeBookFilter
    ? singleBookSortOverride?.archiveId === activeBookFilter
      ? singleBookSortOverride.sortOrder
      : 'asc'
    : ui.highlightSortOrder

  const handleSelectHighlightSort = (nextBy: HighlightSortBy, nextOrder: SortDirection) => {
    if (activeBookFilter) {
      setSingleBookSortOverride({ archiveId: activeBookFilter, sortBy: nextBy, sortOrder: nextOrder })
    } else {
      uiStore.setHighlightSortPrefs(nextBy, nextOrder)
    }
  }

  // Honor cross-space deep links (#33: vocab tab, #tag filter, or specific standalone highlight focus)
  useEffect(() => {
    const tgt = ui.highlightsTarget
    if (!tgt) return
    if (tgt.subView) {
      setFocusMarkId(null)
      setSubView(tgt.subView)
    }
    if (tgt.tagFilter !== undefined) setTagFilter(tgt.tagFilter)
    if (tgt.focusHighlightId) {
      setQuery('')
      setStyleFilter('all')
      setColorFilter('all')
      setSourceFilter('all')
      setFeatureFilter('all')
      setTimeSpanFilter('all')
      setTagFilter('')
      setFocusedCardId(tgt.focusHighlightId)
      const timer = setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-rs-highlight-id="${tgt.focusHighlightId}"]`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 120)
      const clearTimer = setTimeout(() => setFocusedCardId(null), 2600)
      return () => {
        clearTimeout(timer)
        clearTimeout(clearTimer)
      }
    }
    return undefined
  }, [ui.highlightsTarget?.seq])

  const loadCards = useCallback(async () => {
    const now = new Date()
    const since = new Date(now)
    since.setHours(0, 0, 0, 0)
    if (timeSpanFilter === '7d') since.setDate(since.getDate() - 6)
    if (timeSpanFilter === '30d') since.setDate(since.getDate() - 29)
    const [res, arcRes, mmRes, qnRes, lmRes] = await Promise.all([
      rsApi.listHighlights({
        query,
        archiveId: ui.highlightArchiveFilter ?? undefined,
        style: styleFilter,
        color: colorFilter,
        sourceKind: sourceFilter,
        tag: tagFilter || undefined,
        feature: featureFilter === 'all' ? undefined : featureFilter,
        ...(timeSpanFilter === 'all' ? {} : { createdAfter: since.getTime(), createdBefore: now.getTime() }),
        sortBy: effectiveSortBy,
        sortOrder: effectiveSortOrder,
        limit: 500,
      }),
      rsApi.listArchives({ includeNoteMetrics: true }),
      rsApi.listMindMaps().catch(() => ({ mindMaps: [] as MindMapDoc[] })),
      rsApi.listQuickNotes().catch(() => ({ quickNotes: [] as QuickNoteRecord[] })),
      rsApi.listLookupMarks().catch(() => ({ marks: [] as LookupMarkRecord[] })),
    ])
    setHighlights(res.highlights)
    setAllArchives(arcRes.archives)
    setMindMaps(mmRes.mindMaps)
    setQuickNotes(qnRes.quickNotes)
    setLookupMarks(lmRes.marks)
    setArchiveCardCounts(Object.fromEntries(Object.entries(arcRes.noteMetrics).map(([id, counts]) => [id, counts.totalCards])))
  }, [query, ui.highlightArchiveFilter, styleFilter, colorFilter, sourceFilter, tagFilter, featureFilter, timeSpanFilter, effectiveSortBy, effectiveSortOrder])

  useEffect(() => {
    void loadCards().catch((error: unknown) => uiStore.showToast(error instanceof Error ? error.message : '无法加载摘录卡片'))
  }, [loadCards, ui.refreshTick, uiStore])

  const archiveMap = useMemo(() => {
    const m = new Map<string, ArchiveItem>()
    for (const a of allArchives) {
      m.set(a.id, a)
      m.set(a.notePath, a)
    }
    return m
  }, [allArchives])

  const mindMapLinkByHighlightId = useMemo(() => {
    const m = new Map<string, { mindMapId: string; mindMapTitle: string; nodeId: string }>()
    const visit = (doc: MindMapDoc, node: MindMapDoc['root']) => {
      if (node.linkedHighlightId && !m.has(node.linkedHighlightId)) {
        m.set(node.linkedHighlightId, { mindMapId: doc.id, mindMapTitle: doc.title, nodeId: node.id })
      }
      for (const child of node.children ?? []) visit(doc, child)
    }
    for (const doc of mindMaps) {
      if (doc.root) visit(doc, doc.root)
      for (const fl of doc.floatingTopics ?? []) visit(doc, fl)
    }
    return m
  }, [mindMaps])

  const quickNoteByHighlightId = useMemo(() => {
    const m = new Map<string, QuickNoteRecord>()
    for (const qn of quickNotes) {
      if (qn.linkedHighlightId && !m.has(qn.linkedHighlightId)) {
        m.set(qn.linkedHighlightId, qn)
      }
    }
    return m
  }, [quickNotes])

  const lookupMarkByHighlightId = useMemo(() => {
    const m = new Map<string, LookupMarkRecord>()
    for (const lm of lookupMarks) {
      if (lm.linkedHighlightId && !m.has(lm.linkedHighlightId)) {
        m.set(lm.linkedHighlightId, lm)
      }
    }
    return m
  }, [lookupMarks])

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

  const [editingCardComment, setEditingCardComment] = useState<{
    hlId: string
    cmtId: string
    text: string
    images: string[]
  } | null>(null)
  const [expandedOrigCommentIds, setExpandedOrigCommentIds] = useState<Record<string, boolean>>({})

  const handleUploadFilesForHl = async (files: File[], appendFn: (urls: string[]) => void) => {
    if (files.length === 0) return
    setUploadingHlImg(true)
    try {
      const uploaded: string[] = []
      for (const f of files) {
        uploaded.push(await uploadClientImageFile(f))
      }
      appendFn(uploaded)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setUploadingHlImg(false)
    }
  }

  const handleSaveComment = async (id: string) => {
    if (!commentDraft.trim() && commentImages.length === 0) return
    await rsApi.addComment(id, commentDraft.trim(), 'manual', commentImages)
    setCommentingId(null)
    setCommentDraft('')
    setCommentImages([])
    uiStore.showToast('已保存卡片批注（批注中的 #标签 已自动归集）')
    await loadCards()
    await onReloadOverview()
  }

  const handleUpdateCardComment = async () => {
    if (!editingCardComment) return
    try {
      await rsApi.updateComment(
        editingCardComment.hlId,
        editingCardComment.cmtId,
        editingCardComment.text,
        editingCardComment.images,
      )
      setEditingCardComment(null)
      uiStore.showToast('已保存批注修改（微信读书原版想法已自动留底保护）')
      await loadCards()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteCardComment = async (hlId: string, cmtId: string) => {
    try {
      await rsApi.deleteComment(hlId, cmtId)
      uiStore.showToast('已删除该条批注')
      await loadCards()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRestoreCardComment = async (hlId: string, cmtId: string) => {
    try {
      await rsApi.restoreOriginalComment(hlId, cmtId)
      setExpandedOrigCommentIds((prev) => ({ ...prev, [cmtId]: false }))
      uiStore.showToast('已恢复微信读书原版想法')
      await loadCards()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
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

  const handleUpdateSingleCardAppearance = async (
    id: string,
    patch: { color?: HighlightColor; style?: AnnotationStyle },
  ) => {
    await rsApi.batchUpdateHighlights({ ids: [id], ...patch })
    await loadCards()
    await onReloadOverview()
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
    uiStore.showToast(`已将 ${chosen.length} 张卡片加入速记`)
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
  const archivePickerList = allArchives.length > 0 ? allArchives : (overview?.recentArchives ?? [])

  const subViewSwitcher = (
    <div className="rs-segmented" role="tablist" aria-label="摘录与生词本切换">
      <button
        type="button"
        role="tab"
        aria-selected={subView === 'cards'}
        className="rs-segmented-item"
        data-active={subView === 'cards' ? 'true' : 'false'}
        aria-label={`摘录卡片 (${overview?.totalHighlights ?? highlights.length})`}
        title="查看摘录卡片与批注"
        onClick={() => setSubView('cards')}
      >
        <RsBtnLabel
          mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
          iconStyle={ui.iconStyle}
          icon="highlights"
          label={`摘录卡片 (${overview?.totalHighlights ?? highlights.length})`}
          size={12}
        />
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={subView === 'vocab'}
        className="rs-segmented-item"
        data-active={subView === 'vocab' ? 'true' : 'false'}
        aria-label="生词与术语本 (闪卡自测)"
        title="查看生词与术语本并开启闪卡自测"
        onClick={() => {
          setFocusMarkId(null)
          setSubView('vocab')
        }}
      >
        <RsBtnLabel
          mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
          iconStyle={ui.iconStyle}
          icon="vocab"
          label="生词与术语本"
          size={12}
        />
      </button>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {subView === 'vocab' ? (
        <VocabularyFlashcardDeck
          uiStore={uiStore}
          canDeleteInDsh={canDeleteInDsh}
          focusMarkId={focusMarkId}
          subViewSwitcher={subViewSwitcher}
        />
      ) : (
        <>
          <datalist id="rs-highlight-tag-suggestions">
            {allTagStats.map((item) => (
              <option key={item.tag} value={item.tag} />
            ))}
          </datalist>

          {/* Unified Borderless Page Header (Aligned with Archive 2-Row Slot Formula) */}
          <div className="rs-page-header">
            <div className="rs-toolbar-row">
              <input
                type="search"
                className="rs-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索卡片标题、摘录原句、#标签或批注思考…"
                style={{ flex: '1 1 200px', minWidth: 0, maxWidth: 290 }}
              />

              <ArchivePickerPopover
                ui={ui}
                archives={archivePickerList}
                value={ui.highlightArchiveFilter ?? ''}
                allowAll
                allLabel={`全部书籍与文章 (${overview?.totalHighlights ?? highlights.length})`}
                cardCounts={archiveCardCounts}
                ariaLabel="按书籍或文章筛选卡片"
                maxTriggerWidth={240}
                onChange={(val) => {
                  setSingleBookSortOverride(null)
                  uiStore.navigateToBookHighlights(val || null)
                }}
              />

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <select
                  className="rs-input"
                  aria-label="摘录卡片排序方式"
                  value={effectiveSortBy}
                  onChange={(e) => handleSelectHighlightSort(e.target.value as HighlightSortBy, effectiveSortOrder)}
                >
                  <option value="bookOrder">排序：原书章节位置</option>
                  <option value="updated">排序：最近更新</option>
                  <option value="created">排序：划线与涂鸦时间</option>
                  <option value="commentCount">排序：批注数量</option>
                </select>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={effectiveSortOrder === 'asc' ? '当前升序，点击切为降序' : '当前降序，点击切为升序'}
                  title={
                    effectiveSortBy === 'bookOrder'
                      ? effectiveSortOrder === 'asc'
                        ? '按原书从前到后（点击切换从后往前）'
                        : '按原书从后往前（点击切换从前到后）'
                      : effectiveSortOrder === 'asc'
                        ? '升序排列（点击切换降序）'
                        : '降序排列（点击切换升序）'
                  }
                  onClick={() => handleSelectHighlightSort(effectiveSortBy, effectiveSortOrder === 'asc' ? 'desc' : 'asc')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={effectiveSortOrder === 'asc' ? 'arrowUp' : 'arrowDown'}
                    label={effectiveSortOrder === 'asc' ? '升序' : '降序'}
                    size={11.5}
                  />
                </button>
              </div>

              <div className="rs-segmented" role="group" aria-label="摘录视图模式">
                {(['card', 'list'] as const).map((mode) => {
                  const label = mode === 'card' ? '卡片' : '列表'
                  return (
                    <button key={mode} type="button" className="rs-segmented-item" aria-label={label + '视图'} title={label + '视图'}
                      aria-pressed={ui.highlightViewMode === mode} data-active={ui.highlightViewMode === mode}
                      onClick={() => uiStore.setHighlightViewMode(mode)}>
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle}
                        icon={mode === 'card' ? 'layout' : 'listOrdered'} label={label} />
                    </button>
                  )
                })}
              </div>

              {ui.highlightViewMode === 'card' && (
                <div className="rs-segmented" role="group" aria-label="摘录卡片布局">
                  {(
                    [
                      ['grid', 'layoutGrid', '网格'],
                      ['masonry', 'columns', '瀑布流'],
                    ] as const
                  ).map(([layoutKey, ic, lb]) => {
                    const active = ui.highlightCardLayout === layoutKey
                    return (
                      <button
                        key={layoutKey}
                        type="button"
                        className="rs-segmented-item"
                        data-active={active ? 'true' : 'false'}
                        aria-pressed={active}
                        aria-label={`${lb}卡片版式`}
                        title={
                          layoutKey === 'masonry'
                            ? '多列紧凑瀑布流排布（消除长短不等卡片间的纵向留白）'
                            : '等宽同行网格排布'
                        }
                        onClick={() => uiStore.setHighlightCardLayout(layoutKey)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                      </button>
                    )
                  })}
                </div>
              )}
              <button
                type="button"
                className={batchMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
                aria-label={batchMode ? '退出批量编辑' : '批量管理'}
                title={batchMode ? '退出卡片批量管理' : '多选卡片进行批量加标签、改色、导出或删除'}
                onClick={() => {
                  setBatchMode((v) => !v)
                  setSelectedCardIds([])
                  setConfirmBatchDelete(false)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="checkSquare"
                  label={batchMode ? '退出批量编辑' : '批量管理'}
                  size={13}
                />
              </button>
            </div>

            <div className="rs-toolbar-row">
              {subViewSwitcher}

              <div className="rs-segmented">
                {(
                  [
                    ['all', 'layout', '全部样式'],
                    ['highlight', 'highlighter', '高亮'],
                    ['underline', 'underline', '下划线'],
                    ['wavy', 'wavy', '波浪存疑'],
                  ] as Array<[AnnotationStyle | 'all', RsIconName, string]>
                ).map(([st, ic, label]) => (
                  <button
                    key={st}
                    type="button"
                    className="rs-segmented-item"
                    data-active={styleFilter === st ? 'true' : 'false'}
                    aria-label={label}
                    title={`按样式筛选：${label}`}
                    onClick={() => setStyleFilter(st)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={12} />
                  </button>
                ))}
              </div>

          {(() => {
            const activeAdvChips: Array<{ key: string; label: string; onClear: () => void }> = []
            if (colorFilter !== 'all') {
              const activeSwatch = paletteItems.find((p) => p.id === colorFilter)
              const swatchName = activeSwatch?.label || resolveColorToken(colorFilter, ui.colorLabels).label
              activeAdvChips.push({
                key: 'color',
                label: `语义：${swatchName}`,
                onClear: () => setColorFilter('all'),
              })
            }
            if (sourceFilter !== 'all') {
              const srcLabel =
                sourceFilter === 'native'
                  ? '阅读器自建'
                  : sourceFilter === 'dsh'
                    ? 'DSH 对话摘录'
                    : sourceFilter === 'weread'
                      ? '微信读书导入'
                      : 'Obsidian 导入'
              activeAdvChips.push({
                key: 'source',
                label: srcLabel,
                onClear: () => setSourceFilter('all'),
              })
            }
            if (featureFilter !== 'all') {
              const featLabel =
                featureFilter === 'doodle'
                  ? '含涂鸦/截图'
                  : featureFilter === 'withComment'
                    ? '含批注'
                    : featureFilter === 'noComment'
                      ? '无批注'
                      : '远端已删'
              activeAdvChips.push({
                key: 'feature',
                label: featLabel,
                onClear: () => setFeatureFilter('all'),
              })
            }
            if (timeSpanFilter !== 'all') {
              const timeLabel = timeSpanFilter === 'today' ? '今日新增' : timeSpanFilter === '7d' ? '近 7 天' : '近 30 天'
              activeAdvChips.push({
                key: 'time',
                label: timeLabel,
                onClear: () => setTimeSpanFilter('all'),
              })
            }
            return (
              <>
          <details className="rs-advanced-filters">
            <summary className="rs-btn rs-btn-secondary" aria-label="摘录高级筛选" title="语义、来源、特征与时间">
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="layout"
                label={activeAdvChips.length > 0 ? `筛选（${activeAdvChips.length}）` : '筛选'}
              />
            </summary>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>语义：</span>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={colorFilter === 'all' ? 'true' : 'false'}
                aria-label="全部语义颜色"
                title="显示全部语义颜色"
                onClick={() => setColorFilter('all')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label="全部" size={11.5} />
              </button>
              {paletteItems.map((item) => {
                const c = item.id
                const cTok = resolveColorToken(c, ui.colorLabels)
                const swatchName = item.label || cTok.label
                return (
                  <button
                    key={c}
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={colorFilter === c ? 'true' : 'false'}
                    aria-label={`按语义色筛选：${swatchName}`}
                    title={`按语义色筛选：${swatchName}`}
                    onClick={() => setColorFilter(c)}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: resolveSwatchDisplayColor(c, item.hex),
                        flexShrink: 0,
                      }}
                    />
                    {ui.buttonDisplayMode !== 'icon' && <span>{swatchName}</span>}
                  </button>
                )
              })}
            </div>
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
                  ['all', 'layout', '全部来源'],
                  ['native', 'reader', '阅读器自建'],
                  ['dsh', 'messageSquare', 'DSH 对话摘录'],
                  ['weread', 'bookMarked', '微信读书导入'],
                  ...(importedObsidianCount > 0
                    ? ([['obsidian', 'link', `Obsidian 导入 (${importedObsidianCount})`]] as const)
                    : []),
                ] as const
              ).map(([src, ic, label]) => (
                <button
                  key={src}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={sourceFilter === src ? 'true' : 'false'}
                  aria-label={label}
                  title={`按来源筛选：${label}`}
                  onClick={() => setSourceFilter(src)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>特征：</span>
              {(
                [
                  ['all', 'layout', '全部形态'],
                  ['doodle', 'crop', '含涂鸦/截图'],
                  ['withComment', 'messageSquare', '含批注'],
                  ['noComment', 'fileText', '无批注'],
                  ['remoteDeleted', 'archiveRestore', '远端已删'],
                ] as Array<['all' | 'doodle' | 'withComment' | 'noComment' | 'remoteDeleted', RsIconName, string]>
              ).map(([fk, ic, lb]) => (
                <button
                  key={fk}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={featureFilter === fk ? 'true' : 'false'}
                  aria-label={`按特征筛选：${lb}`}
                  title={`按形态特征筛选：${lb}`}
                  onClick={() => setFeatureFilter(fk)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}

              <select
                className="rs-input"
                aria-label="按时间范围筛选卡片"
                value={timeSpanFilter}
                onChange={(e) => setTimeSpanFilter(e.target.value as typeof timeSpanFilter)}
                style={{ fontSize: 11.5, padding: '4px 8px' }}
              >
                <option value="all">全部时间</option>
                <option value="today">今日新增</option>
                <option value="7d">近 7 天</option>
                <option value="30d">近 30 天</option>
              </select>
            </div>

            {canDeleteInDsh && importedObsidianCount > 0 && (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {confirmPurgeObsidian ? (
                  <>
                    <button
                      type="button"
                      className="rs-btn rs-btn-danger-solid"
                      disabled={busyAction}
                      aria-label="确认仅从 DSH 删除全部导入"
                      title="仅清理 DSH 本地独立空间中的导入卡片，绝不影响原 Obsidian 库"
                      onClick={() => void handlePurgeObsidianCards()}
                      style={{ fontSize: 11.5, padding: '5px 10px' }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="check"
                        label={`确认仅从 DSH 删除全部导入 (${importedObsidianCount})`}
                        size={12}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      disabled={busyAction}
                      aria-label="取消清理"
                      title="取消清理"
                      onClick={() => setConfirmPurgeObsidian(false)}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-outline"
                    aria-label="删除 Obsidian 导入内容"
                    title="仅从 DSH 独立空间移除 Obsidian 导入卡片"
                    onClick={() => setConfirmPurgeObsidian(true)}
                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="trash"
                      label={`删除 Obsidian 导入内容 (${importedObsidianCount})`}
                      size={12}
                    />
                  </button>
                )}
              </div>
            )}
          </div>
          </details>
          {activeAdvChips.map((chip) => (
            <span key={chip.key} className="rs-tag-active">
              <span title={`当前筛选 ${chip.label}`}>{chip.label}</span>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={`清除筛选 ${chip.label}`}
                title={`清除筛选 ${chip.label}`}
                onClick={chip.onClear}
              >
                <RsIcon mode={ui.iconStyle} name="close" size={12} />
              </button>
            </span>
          ))}
              </>
            )
          })()}

          <TagFilterSection ui={ui} name="摘录标签筛选" tags={allTagStats} activeTag={tagFilter} onChange={setTagFilter} />

          <button
            type="button"
            className="rs-btn rs-btn-pill"
            data-active={ui.showCardTimestamp ? 'true' : 'false'}
            aria-pressed={ui.showCardTimestamp}
            aria-label={ui.showCardTimestamp ? '隐藏卡片时间' : '显示卡片时间'}
            title="在卡片角落显示或隐藏划线/涂鸦时间戳（自动同步设置）"
            onClick={() => uiStore.setShowCardTimestamp(!ui.showCardTimestamp)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="clock"
              label="显示时间"
              size={11.5}
            />
          </button>

          <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
            共 {highlights.length} 张卡片
          </span>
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
                aria-label="全选当前列表"
                title="全选当前筛选结果"
                onClick={() => setSelectedCardIds(highlights.map((h) => h.id))}
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="全选当前列表" size={11} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="反选"
                title="反向选择当前列表"
                onClick={() =>
                  setSelectedCardIds((prev) =>
                    highlights.filter((h) => !prev.includes(h.id)).map((h) => h.id),
                  )
                }
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="swap" label="反选" size={11} />
              </button>
              {selectedCardIds.length > 0 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="清空选择"
                  title="清空已勾选卡片"
                  onClick={() => setSelectedCardIds([])}
                  style={{ padding: '3px 8px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清空选择" size={11} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0 || busyAction}
                aria-label="批量加入速记"
                title="将所选卡片批量加入速记板"
                onClick={() => void handleBatchPushSynapse()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label="批量加入速记" size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0}
                aria-label="合并发至对话框"
                title="将所选卡片合并填入 DSH 对话输入框"
                onClick={handleBatchSendToChat}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="合并发至对话框" size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0}
                aria-label="导出 Markdown"
                title="将所选卡片导出为 Markdown 文件"
                onClick={handleBatchExportMarkdown}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label="导出 Markdown" size={11.5} />
              </button>
              {canDeleteInDsh &&
                (confirmBatchDelete ? (
                  <>
                    <button
                      type="button"
                      className="rs-btn rs-btn-danger-solid"
                      disabled={selectedCardIds.length === 0 || busyAction}
                      aria-label={`确认删除 ${selectedCardIds.length} 张卡片`}
                      title="确认仅从 DSH 独立空间删除所选卡片"
                      onClick={() => void handleBatchDelete()}
                      style={{ fontSize: 11.5, padding: '4px 9px' }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="check"
                        label={`确认删除 (${selectedCardIds.length})`}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label="取消批量删除"
                      title="取消批量删除"
                      onClick={() => setConfirmBatchDelete(false)}
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-outline"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    aria-label="批量删除"
                    title="仅从 DSH 独立空间批量删除所选卡片"
                    onClick={() => setConfirmBatchDelete(true)}
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="批量删除" size={11.5} />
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
                aria-label="批量加标签"
                title="为所选卡片批量添加标签"
                onClick={() => void handleBatchAddTags()}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label="+ 批量加标签" size={11.5} />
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
                    aria-label={`批量改为：${item.label}`}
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
                    ['highlight', 'highlighter', '高亮'],
                    ['underline', 'underline', '下划'],
                    ['wavy', 'wavy', '波浪'],
                  ] as Array<[AnnotationStyle, RsIconName, string]>
                ).map(([st, ic, label]) => (
                  <button
                    key={st}
                    type="button"
                    className="rs-segmented-item"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    aria-label={`批量设为${label}`}
                    title={`批量设为${label}样式`}
                    onClick={() => void handleBatchUpdateAppearance({ style: st })}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div
        className="rs-highlight-items"
        data-view={
          ui.highlightViewMode === 'list'
            ? 'list'
            : ui.highlightCardLayout === 'masonry'
              ? 'masonry'
              : 'card'
        }
      >
        {highlights.map((h) => {
          const cToken = resolveColorToken(h.color, ui.colorLabels)
          const cardImageSrc = resolveHighlightImageSrc(h)
          const isDoodleCard = isWeReadDoodleHighlight(h)
          const longQuote = h.content.length > (isDoodleCard ? 96 : 240)
          const quoteExpanded = Boolean(expandedQuoteIds[h.id])
          const sourceBadge =
            h.sourceKind === 'dsh' || h.filePath?.startsWith('dsh-session://')
              ? 'DSH 对话'
              : h.sourceKind === 'weread'
                ? isDoodleCard
                  ? '微信读书 · 涂鸦'
                  : '微信读书'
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
          const parentArchive = (h.archiveId ? archiveMap.get(h.archiveId) : undefined) ?? archiveMap.get(h.filePath)
          const linkedMindNode = mindMapLinkByHighlightId.get(h.id)
          const linkedQuickNote = quickNoteByHighlightId.get(h.id)
          const linkedFlashcard = lookupMarkByHighlightId.get(h.id)
          const displayTs = h.meta?.remoteCreatedAt || h.created || h.updated
          const origStyleDiff = Boolean(
            h.meta?.wereadStyle &&
              (h.meta.wereadLocalStyleOverride?.color || h.meta.wereadLocalStyleOverride?.style ||
                h.meta.wereadStyle.color !== h.color || h.meta.wereadStyle.style !== h.style),
          )

              const renderQuoteBtn = (slotClass: string) => (
                <button
                  type="button"
                  className={`rs-btn rs-btn-ghost ${slotClass}`}
                  aria-label="引用卡片"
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
                    icon="quote"
                    label="引用"
                    size={11.5}
                  />
                </button>
              )
              const renderStagingBtn = (slotClass: string) => (
                <button
                  type="button"
                  className={`rs-btn rs-btn-ghost ${slotClass}`}
                  aria-label="加入速记"
                  title="加入速记"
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
                        uiStore.showToast('已加入速记')
                        void onReloadOverview()
                      })
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="synapse"
                    label="加入速记"
                    size={11.5}
                  />
                </button>
              )
          return (
            <article
              key={h.id}
              data-rs-highlight-id={h.id}
              className="rs-card rs-highlight-item"
              data-view={ui.highlightViewMode}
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
                border:
                  focusedCardId === h.id
                    ? '2px solid var(--rs-accent)'
                    : isCardSelected
                      ? '1.5px solid var(--rs-accent)'
                      : undefined,
                boxShadow: focusedCardId === h.id ? '0 0 0 4px var(--rs-accent-soft)' : undefined,
                cursor: batchMode ? 'pointer' : 'default',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    fontSize: 11.5,
                    marginBottom: 6,
                    gap: 6,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                      minWidth: 0,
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
                    {(Boolean(h.meta?.wereadRemoteDeletedAt) || cleanTags.includes('远端已删')) && (
                      <span
                        title="此条划线/涂鸦已在微信读书远端删除，本地已安全保留"
                        style={{
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: 'rgba(245, 158, 11, 0.14)',
                          border: '1px solid rgba(245, 158, 11, 0.38)',
                          color: '#d97706',
                          fontSize: 10.5,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        远端已删
                      </span>
                    )}
                  </div>
                    <a href="#" className="rs-highlight-origin"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        uiStore.navigateToReader(h.archiveId || h.filePath, h.content)
                      }}
                      title={`点击跳转原文：《${docLabel}》`}
                      style={{
                        color: 'var(--rs-ink-3)',
                        cursor: 'pointer',
                        minWidth: 0,
                      }}
                    >
                      《{docLabel}》
                    </a>
                </div>

                {(h.meta?.chapterTitle || (ui.showCardTimestamp && displayTs)) && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 11,
                      color: 'var(--rs-ink-3)',
                      marginBottom: 6,
                    }}
                  >
                    {h.meta?.chapterTitle ? (
                      <span
                        title={h.meta.chapterTitle}
                        style={{
                          overflowWrap: 'anywhere',
                          minWidth: 0,
                        }}
                      >
                        {h.meta.chapterTitle}
                      </span>
                    ) : (
                      <span />
                    )}
                    {ui.showCardTimestamp && displayTs ? (
                      <span className="rs-num" style={{ flexShrink: 0, fontSize: 10.5 }}>
                        {new Date(displayTs).toLocaleString('zh-CN', {
                          year: 'numeric',
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </span>
                    ) : null}
                  </div>
                )}

                {detailCardId === h.id && (
                  <div
                    className="rs-popover-panel"
                    role="region"
                    aria-label="摘录卡片详细元数据"
                    onClick={(e) => e.stopPropagation()}
                    style={{ marginBottom: 8, marginTop: 0 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ color: 'var(--rs-ink-1)', fontSize: 11.5 }}>卡片定位与同步档案</strong>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="关闭卡片详情"
                        title="关闭"
                        onClick={() => setDetailCardId(null)}
                        style={{ padding: '2px 4px' }}
                      >
                        <RsIcon name="close" mode={ui.iconStyle} size={11} />
                      </button>
                    </div>
                    <div className="rs-meta-kv-grid">
                      <div><strong>所属文献：</strong>《{docLabel}》</div>
                      <div>
                        <strong>章节位置：</strong>
                        {h.meta?.chapterTitle || (h.pageNumber ? `第 ${h.pageNumber} 页` : '正文')}
                        {(() => {
                          const chapter = h.meta?.chapterIndex ?? h.meta?.chapterIdx
                          const chapterText = chapter !== undefined && Number.isSafeInteger(chapter) && chapter >= 0 && chapter < 9_998
                            ? `章序 ${chapter}` : ''
                          const off = resolveHighlightInChapterOffset(h)
                          const rangeText = h.meta?.wereadRange
                            ? `区间 ${h.meta.wereadRange}`
                            : off !== undefined
                              ? `偏移 ${off}`
                              : ''
                          const location = [chapterText, rangeText].filter(Boolean).join(' · ')
                          return location ? `（${location}）` : ''
                        })()}
                      </div>
                      {h.meta?.remoteCreatedAt ? (
                        <div>
                          <strong>远端划线：</strong>
                          {new Date(h.meta.remoteCreatedAt).toLocaleString('zh-CN', { hour12: false })}
                        </div>
                      ) : null}
                      {h.meta?.remoteUpdatedAt && h.meta.remoteUpdatedAt !== h.meta.remoteCreatedAt ? (
                        <div>
                          <strong>远端更新：</strong>
                          {new Date(h.meta.remoteUpdatedAt).toLocaleString('zh-CN', { hour12: false })}
                        </div>
                      ) : null}
                      <div>
                        <strong>本地入库：</strong>
                        {h.created ? new Date(h.created).toLocaleString('zh-CN', { hour12: false }) : '—'}
                      </div>
                      <div>
                        <strong>最近修订：</strong>
                        {h.updated ? new Date(h.updated).toLocaleString('zh-CN', { hour12: false }) : '—'}
                      </div>
                      <div>
                        <strong>导图关联：</strong>
                        {linkedMindNode ? `已入《${linkedMindNode.mindMapTitle}》` : '暂未加入导图'}
                      </div>
                      <div>
                        <strong>待办/闪卡：</strong>
                        {linkedQuickNote
                          ? `${linkedQuickNote.kind === 'todo' ? '已建待办' : '已存闪念'}`
                          : '未建待办'}
                        {' · '}
                        {linkedFlashcard ? '已入闪卡自测' : '未入闪卡'}
                      </div>
                      {h.sourceKind === 'weread' && (
                        <div>
                          <strong>同步状态：</strong>
                          {h.meta?.wereadRemoteDeletedAt
                            ? '远端已删除（本地保留）'
                            : origStyleDiff
                              ? '本地已改样式（受双轨保护）'
                              : '与微信读书一致'}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px dashed var(--rs-border)' }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label="跳转阅读器原文定位"
                        title="在沉浸阅读器中打开并高亮定位此段落"
                        onClick={() => uiStore.navigateToReader(h.archiveId || h.filePath, h.content)}
                        style={{ fontSize: 10.5, padding: '2px 8px' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label="定位原文" size={10.5} />
                      </button>
                      {origStyleDiff && canDeleteInDsh && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label="恢复微信读书远端原始划线样式"
                          title="恢复微信读书原始颜色与线型"
                          onClick={async () => {
                            if (!h.meta?.wereadStyle) return
                            await rsApi.batchUpdateHighlights({
                              ids: [h.id],
                              restoreWeReadStyle: true,
                            })
                            await loadCards()
                            uiStore.showToast('已恢复微信读书原始划线颜色与线型')
                          }}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复远端样式" size={10.5} />
                        </button>
                      )}
                      {linkedMindNode && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label="跳转关联思维导图节点"
                          title={`定位到导图《${linkedMindNode.mindMapTitle}》对应节点`}
                          onClick={() => uiStore.navigateToMindMap(linkedMindNode.mindMapId, linkedMindNode.nodeId)}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="定位导图节点" size={10.5} />
                        </button>
                      )}
                      {linkedQuickNote && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label="跳转关联闪念待办"
                          title={`定位到${linkedQuickNote.kind === 'todo' ? '阅读待办' : '灵感闪念'}：${linkedQuickNote.title || ''}`}
                          onClick={() => uiStore.navigateToQuickNote(linkedQuickNote.clientNoteId, linkedQuickNote.kind)}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="定位待办" size={10.5} />
                        </button>
                      )}
                      {linkedFlashcard && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label="跳转生词与术语闪卡自测"
                          title={`查看已加入闪卡自测词条：${linkedFlashcard.term}`}
                          onClick={() => {
                            setFocusMarkId(linkedFlashcard.id)
                            setSubView('vocab')
                          }}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="vocab" label="查看闪卡" size={10.5} />
                        </button>
                      )}
                      {parentArchive?.wereadMeta?.readerUrl && (
                        <a
                          className="rs-btn rs-btn-pill"
                          href={parentArchive.wereadMeta.readerUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="打开微信读书网页版"
                          title="在浏览器打开微信读书网页版"
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="微信读书原文" size={10.5} />
                        </a>
                      )}
                    </div>
                  </div>
                )}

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

                {cardImageSrc && (
                  <div style={{ marginBottom: 8 }}>
                    <button type="button" className="rs-highlight-image" aria-label={batchMode ? '选择摘录' : '查看原图'}
                      onClick={(e) => {
                        if (batchMode) return
                        e.stopPropagation()
                        setLightboxPreview({
                          src: cardImageSrc,
                          title: isDoodleCard ? `《${docLabel}》涂鸦手写快照` : `《${docLabel}》区域截图`,
                          subtitle: h.meta?.chapterTitle,
                          onJumpReader: () => uiStore.navigateToReader(h.archiveId || h.filePath, h.content),
                        })
                      }}
                      title="点击放大查看高清原图"
                      style={{
                        borderRadius: 8,
                        border: '1px solid var(--rs-border)',
                        background: '#f8f6f1',
                        overflow: 'hidden',
                        cursor: batchMode ? 'pointer' : 'zoom-in',
                      }}
                    >
                      <img
                        src={cardImageSrc}
                        alt={isDoodleCard ? '微信读书涂鸦书页快照' : 'PDF 区域框选摘录'}
                        loading="lazy"
                        style={{
                          width: '100%',
                          objectFit: 'contain',
                          display: 'block',
                        }}
                      />
                      {!batchMode && <span className="rs-highlight-image-label">
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomIn" label="查看原图" />
                      </span>}
                    </button>
                  </div>
                )}

                <div className="rs-reading rs-highlight-quote" data-collapsed={longQuote && !quoteExpanded}
                  style={isDoodleCard ? { paddingInlineStart: 8, borderInlineStart: '2px solid var(--rs-border-strong)' } : undefined}>
                  <span style={isDoodleCard ? undefined : annotationQuoteStyle(h.style, h.color)}>
                    {h.content.replace(/[“"「『]+$/u, '').trim() || h.content}
                  </span>
                </div>
                {longQuote && !batchMode && (
                  <button type="button" className="rs-btn rs-btn-ghost" aria-expanded={quoteExpanded}
                    aria-label={quoteExpanded ? '收起原文' : '展开原文'} title={quoteExpanded ? '收起原文' : '展开原文'}
                    onClick={(event) => {
                      event.stopPropagation()
                      setExpandedQuoteIds((previous) => ({ ...previous, [h.id]: !quoteExpanded }))
                    }}>
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle}
                      icon={quoteExpanded ? 'chevronUp' : 'chevronDown'} label={quoteExpanded ? '收起原文' : '展开原文'} />
                  </button>
                )}

                {(h.images ?? []).length > 0 && !batchMode && (
                  <div style={{ marginTop: 6, marginBottom: 6 }}>
                    <MediaAttachmentStrip
                      images={h.images}
                      title={`《${docLabel}》卡片附图`}
                      subtitle={h.meta?.chapterTitle}
                      editable={canDeleteInDsh}
                      buttonDisplayMode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      onRemoveAt={
                        canDeleteInDsh
                          ? async (idx: number) => {
                              const nextImgs = (h.images ?? []).filter((_, i) => i !== idx)
                              await rsApi.updateHighlightImages(h.id, nextImgs)
                              await loadCards()
                              await onReloadOverview()
                            }
                          : undefined
                      }
                    />
                  </div>
                )}

                {restyleCardId === h.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 6,
                      padding: '6px 8px',
                      marginBottom: 8,
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      {paletteItems.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          aria-label={p.label}
                          title={p.label}
                          onClick={() => void handleUpdateSingleCardAppearance(h.id, { color: p.id })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            width: ui.buttonDisplayMode === 'icon' ? 16 : undefined,
                            height: ui.buttonDisplayMode === 'icon' ? 16 : 22,
                            borderRadius: 999,
                            padding: ui.buttonDisplayMode === 'icon' ? 0 : '0 7px',
                            border:
                              (h.color ?? 'yellow') === p.id
                                ? '2px solid var(--rs-ink-1)'
                                : '1px solid rgba(0,0,0,0.18)',
                            background:
                              ui.buttonDisplayMode === 'icon'
                                ? resolveSwatchDisplayColor(p.id, p.hex)
                                : 'var(--rs-surface)',
                            fontSize: 10.5,
                            cursor: 'pointer',
                          }}
                        >
                          {ui.buttonDisplayMode === 'both' && (
                            <span
                              style={{
                                width: 9,
                                height: 9,
                                borderRadius: '50%',
                                background: resolveSwatchDisplayColor(p.id, p.hex),
                              }}
                            />
                          )}
                          {ui.buttonDisplayMode !== 'icon' && <span>{p.label}</span>}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <div className="rs-segmented" style={{ padding: 2 }}>
                        {(
                          [
                            ['highlight', 'highlighter', '高亮'],
                            ['underline', 'underline', '下划'],
                            ['wavy', 'wavy', '波浪'],
                          ] as const
                        ).map(([st, ic, lb]) => (
                          <button
                            key={st}
                            type="button"
                            className="rs-segmented-item"
                            data-active={(h.style ?? 'highlight') === st ? 'true' : 'false'}
                            aria-label={lb}
                            title={lb}
                            onClick={() => void handleUpdateSingleCardAppearance(h.id, { style: st })}
                            style={{ padding: '2px 6px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={10.5} />
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="收起换色面板"
                        title="关闭"
                        onClick={() => setRestyleCardId(null)}
                        style={{ padding: '2px 4px' }}
                      >
                        <RsIcon name="close" mode={ui.iconStyle} size={11} />
                      </button>
                    </div>
                  </div>
                )}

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
                      gap: 7,
                      marginBottom: 8,
                    }}
                  >
                    {h.comments.map((c) => {
                      const isEditing =
                        editingCardComment?.hlId === h.id && editingCardComment?.cmtId === c.id
                      const typeLabel =
                        c.type === 'fusion' ? '词条融合' : c.type === 'ai' ? 'AI 批注' : '批注'
                      return (
                        <div
                          key={c.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            paddingBottom: h.comments && h.comments.length > 1 ? 5 : 0,
                            borderBottom:
                              h.comments && h.comments.length > 1 && c.id !== h.comments[h.comments.length - 1]?.id
                                ? '1px solid var(--rs-border)'
                                : undefined,
                          }}
                        >
                          {isEditing ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <textarea
                                rows={2}
                                className="rs-input"
                                value={editingCardComment.text}
                                onChange={(e) =>
                                  setEditingCardComment({ ...editingCardComment, text: e.target.value })
                                }
                                onPaste={(e) => {
                                  const files = extractClipboardImageFiles(e)
                                  if (files.length > 0) {
                                    e.preventDefault()
                                    void handleUploadFilesForHl(files, (urls) =>
                                      setEditingCardComment((prev) =>
                                        prev ? { ...prev, images: [...prev.images, ...urls] } : prev,
                                      ),
                                    )
                                  }
                                }}
                                style={{ width: '100%', fontSize: 12, resize: 'vertical' }}
                              />
                              {editingCardComment.images.length > 0 && (
                                <MediaAttachmentStrip
                                  images={editingCardComment.images}
                                  title="批注附图预览"
                                  editable
                                  buttonDisplayMode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  onRemoveAt={(idx: number) =>
                                    setEditingCardComment((prev) =>
                                      prev ? { ...prev, images: prev.images.filter((_, i) => i !== idx) } : prev,
                                    )
                                  }
                                />
                              )}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 5 }}>
                                <MediaUploadButton
                                  compact
                                  buttonDisplayMode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  label="附图"
                                  onUploaded={(urls) =>
                                    setEditingCardComment((prev) =>
                                      prev ? { ...prev, images: [...prev.images, ...urls] } : prev,
                                    )
                                  }
                                  onError={(msg) => uiStore.showToast(msg)}
                                />
                                <div style={{ display: 'inline-flex', gap: 5 }}>
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-pill"
                                    aria-label="取消编辑批注"
                                    title="取消编辑"
                                    onClick={() => setEditingCardComment(null)}
                                    style={{ padding: '2px 8px', fontSize: 11 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-primary"
                                    aria-label="保存批注修改"
                                    title="保存批注修改"
                                    onClick={() => void handleUpdateCardComment()}
                                    style={{ padding: '2px 9px', fontSize: 11 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存" size={11} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 6,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                  <strong style={{ color: 'var(--rs-ink-1)', fontWeight: 600, fontSize: 11.5 }}>
                                    {typeLabel}
                                  </strong>
                                  {c.localEdited && (
                                    <span
                                      style={{
                                        padding: '0 5px',
                                        borderRadius: 4,
                                        background: 'var(--rs-accent-soft)',
                                        color: 'var(--rs-accent)',
                                        fontSize: 10,
                                        fontWeight: 600,
                                      }}
                                    >
                                      本地已修订
                                    </span>
                                  )}
                                </span>
                                {canDeleteInDsh && !batchMode && (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                    {c.localEdited && c.wereadOriginalContent && (
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-ghost"
                                        aria-label="对照微信读书原版想法"
                                        title="展开或收起微信读书原版想法对照"
                                        onClick={() =>
                                          setExpandedOrigCommentIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                                        }
                                        style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-accent)' }}
                                      >
                                        <RsBtnLabel
                                          mode={ui.buttonDisplayMode}
                                          iconStyle={ui.iconStyle}
                                          icon="eye"
                                          label="原版对照"
                                          size={10.5}
                                        />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-ghost"
                                      aria-label="编辑此条批注"
                                      title="编辑此条批注"
                                      onClick={() =>
                                        setEditingCardComment({
                                          hlId: h.id,
                                          cmtId: c.id,
                                          text: c.content,
                                          images: [...(c.images ?? [])],
                                        })
                                      }
                                      style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-ink-3)' }}
                                    >
                                      <RsBtnLabel
                                        mode={ui.buttonDisplayMode}
                                        iconStyle={ui.iconStyle}
                                        icon="pencil"
                                        label="编辑"
                                        size={10.5}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-ghost"
                                      aria-label="删除此条批注"
                                      title="删除此条批注"
                                      onClick={() => void handleDeleteCardComment(h.id, c.id)}
                                      style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-ink-3)' }}
                                    >
                                      <RsBtnLabel
                                        mode={ui.buttonDisplayMode}
                                        iconStyle={ui.iconStyle}
                                        icon="trash"
                                        label="删除"
                                        size={10.5}
                                      />
                                    </button>
                                  </div>
                                )}
                              </div>
                              {c.content ? <div>{renderFormattedCommentText(c.content, (tg) => setTagFilter(tg))}</div> : null}
                              {(c.images ?? []).length > 0 && (
                                <MediaAttachmentStrip
                                  images={c.images}
                                  title={`《${docLabel}》批注附图`}
                                  subtitle={typeLabel}
                                  buttonDisplayMode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                />
                              )}
                              {c.localEdited && c.wereadOriginalContent && expandedOrigCommentIds[c.id] && (
                                <div
                                  style={{
                                    marginTop: 4,
                                    padding: '6px 8px',
                                    borderRadius: 6,
                                    background: 'var(--rs-surface)',
                                    border: '1px dashed var(--rs-border-strong)',
                                    fontSize: 11.5,
                                    color: 'var(--rs-ink-3)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 5,
                                  }}
                                >
                                  <div>
                                    <strong style={{ color: 'var(--rs-ink-2)' }}>微信读书原版想法：</strong>
                                    {c.wereadOriginalContent}
                                  </div>
                                  {canDeleteInDsh && (
                                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-pill"
                                        aria-label="恢复微信读书原版想法"
                                        title="放弃本地修改，恢复为微信读书原版想法"
                                        onClick={() => void handleRestoreCardComment(h.id, c.id)}
                                        style={{ padding: '2px 8px', fontSize: 10.5 }}
                                      >
                                        <RsBtnLabel
                                          mode={ui.buttonDisplayMode}
                                          iconStyle={ui.iconStyle}
                                          icon="undo"
                                          label="恢复原版"
                                          size={10.5}
                                        />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {commentingId === h.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}
                  >
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        type="text"
                        className="rs-input"
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        onPaste={(e) => {
                          const files = extractClipboardImageFiles(e)
                          if (files.length > 0) {
                            e.preventDefault()
                            void handleUploadFilesForHl(files, (urls) =>
                              setCommentImages((prev) => [...prev, ...urls]),
                            )
                          }
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && void handleSaveComment(h.id)}
                        placeholder="输入批注（支持粘贴图片、带 #标签 自动提取）..."
                        style={{ flex: 1, minWidth: 0 }}
                      />
                      <MediaUploadButton
                        compact
                        buttonDisplayMode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        label="附图"
                        onUploaded={(urls) => setCommentImages((prev) => [...prev, ...urls])}
                        onError={(msg) => uiStore.showToast(msg)}
                      />
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        disabled={!commentDraft.trim() && commentImages.length === 0}
                        aria-label="保存批注"
                        title="保存批注"
                        onClick={() => void handleSaveComment(h.id)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存" size={12} />
                      </button>
                    </div>
                    {commentImages.length > 0 && (
                      <MediaAttachmentStrip
                        images={commentImages}
                        title="待存批注附图"
                        editable
                        buttonDisplayMode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        onRemoveAt={(idx: number) =>
                          setCommentImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                      />
                    )}
                  </div>
                )}

                {addingTagForId === h.id ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: '7px 9px',
                      marginBottom: 4,
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                        卡片标签管理 ({cleanTags.length})
                      </span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="收起卡片标签面板"
                        title="关闭"
                        onClick={() => setAddingTagForId(null)}
                        style={{ padding: '2px 4px' }}
                      >
                        <RsIcon name="close" mode={ui.iconStyle} size={11} />
                      </button>
                    </div>
                    {cleanTags.length > 0 && (
                      <div className="rs-tag-list">
                        {cleanTags.map((tag) => (
                          <span key={tag} className="rs-tag-chip">
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              data-active={tagFilter === tag}
                              aria-label={`按 #${tag} 筛选卡片`}
                              aria-pressed={tagFilter === tag}
                              title={`按 #${tag} 筛选卡片`}
                              onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag}`} size={10.5} />
                            </button>
                            {canDeleteInDsh && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={`移除标签 #${tag}`}
                                title={`移除标签 #${tag}`}
                                onClick={() => void handleRemoveSingleCardTag(h.id, tag)}
                              >
                                <RsIcon name="close" mode={ui.iconStyle} size={10} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                    {canDeleteInDsh && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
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
                          placeholder="输入 #标签 回车添加…"
                          autoFocus
                          style={{ flex: 1, minWidth: 0, fontSize: 11.5, padding: '3px 7px' }}
                        />
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          aria-label="确定添加标签"
                          title="确定添加标签"
                          onClick={() => void handleAddSingleCardTags(h.id)}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="添加" size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                ) : ui.showCardTags && cleanTags.length > 0 ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="rs-tag-list"
                    style={{ marginTop: 2 }}
                  >
                    {cleanTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={tagFilter === tag}
                        aria-label={`按 #${tag} 筛选卡片`}
                        aria-pressed={tagFilter === tag}
                        title={`按 #${tag} 筛选卡片`}
                        onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                        style={{ height: 21, padding: '0 7px', fontSize: 10.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag}`} size={10} />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="rs-highlight-actions" onClick={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="添加批注"
                  title="添加批注"
                  onClick={() => {
                    setCommentingId(commentingId === h.id ? null : h.id)
                    setCommentDraft('')
                    setCommentImages([])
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
                <div className="rs-highlight-direct-actions">
                  {renderQuoteBtn('rs-hl-direct-quote')}
                  {renderStagingBtn('rs-hl-direct-staging')}
                </div>
                <details
                  className="rs-highlight-more"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && event.currentTarget.open) {
                      event.currentTarget.open = false
                      event.currentTarget.querySelector('summary')?.focus()
                    }
                  }}
                >
                  <summary className="rs-btn rs-btn-ghost" aria-label="更多操作" title="更多操作">
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label="更多" size={11.5} />
                  </summary>
                  <div className="rs-highlight-more-items">
                    {renderQuoteBtn('rs-hl-overflow-quote')}
                    {renderStagingBtn('rs-hl-overflow-staging')}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={cleanTags.length > 0 ? `管理标签 (${cleanTags.length})` : '添加标签'}
                      title="查看或添加卡片 #标签"
                      onClick={(e) => {
                        e.stopPropagation()
                        closeContainingDetails(e.currentTarget)
                        setAddingTagForId((prev) => (prev === h.id ? null : h.id))
                        setSingleTagDraft('')
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="tag"
                        label={cleanTags.length > 0 ? `标签 (${cleanTags.length})` : '添加标签'}
                        size={11.5}
                      />
                    </button>

                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="修改颜色与线型"
                        title="修改此卡片高亮颜色与线型"
                        onClick={(e) => {
                          e.stopPropagation()
                          closeContainingDetails(e.currentTarget)
                          setRestyleCardId((prev) => (prev === h.id ? null : h.id))
                        }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="palette"
                          label="换色与线型"
                          size={11.5}
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="加入思维导图"
                      title="加入关联思维导图"
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap, alreadyAttached, nodeId }) => {
                          uiStore.revealMindMapSmart(mindMap.id, nodeId)
                          uiStore.showToast(
                            alreadyAttached
                              ? `已在导图《${mindMap.title}》中，已为你闪烁定位`
                              : `已加入导图《${mindMap.title}》`,
                          )
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="mind"
                        label="加入导图"
                        size={11.5}
                      />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="定点加入导图指定节点"
                      title="展开导图节点树，定点挂载至指定节点下"
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        uiStore.openTransferModal(
                          {
                            title: h.cardTitle || h.content.slice(0, 48),
                            content: h.content,
                            note: (h.comments ?? []).map((c) => c.content).filter(Boolean).join('\n'),
                            sourceTitle: h.sourceTitle || docLabel,
                            archiveId: h.archiveId,
                            highlightId: h.id,
                            images: [
                              ...(h.images ?? []),
                              ...(h.comments ?? []).flatMap((c) => c.images ?? []),
                            ],
                            tags: cleanTags,
                          },
                          'mind',
                        )
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="gitMerge"
                        label="定点入导图"
                        size={11.5}
                      />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="流转到其他空间"
                      title="流转至导图节点、闪念待办、速记板或其他文献批注"
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        uiStore.openTransferModal(
                          {
                            title: h.cardTitle || h.content.slice(0, 48),
                            content: h.content,
                            note: (h.comments ?? []).map((c) => c.content).filter(Boolean).join('\n'),
                            sourceTitle: h.sourceTitle || docLabel,
                            archiveId: h.archiveId,
                            highlightId: h.id,
                            images: [
                              ...(h.images ?? []),
                              ...(h.comments ?? []).flatMap((c) => c.images ?? []),
                            ],
                            tags: cleanTags,
                          },
                          'quicknote',
                        )
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowUpRight"
                        label="流转到空间"
                        size={11.5}
                      />
                    </button>

                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="为卡片添加图片"
                        title="为当前摘录卡片上传附图"
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          setHlCardImgTargetId(h.id)
                          hlCardImgInputRef.current?.click()
                        }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="crop"
                          label="添加图片"
                          size={11.5}
                        />
                      </button>
                    )}

                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="加入闪卡自测"
                        title="将此摘录卡片加入生词与闪卡自测问答队列"
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          void rsApi.enrollHighlightAsFlashcard(h.id).then((res) => {
                            uiStore.bumpRefresh()
                            uiStore.showToast(
                              res.alreadyExists
                                ? '该摘录卡片已在闪卡自测队列中'
                                : '已加入闪卡自测，可在生词与术语本或主页闪卡速测复习',
                            )
                            void onReloadOverview()
                          })
                        }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="vocab"
                          label="加入闪卡"
                          size={11.5}
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="朗读此卡片"
                      title="使用语音朗读此摘录"
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        uiStore.playTrackNow({
                          id: `hl-audio:${h.id}`,
                          title: `卡片朗读 · ${(h.cardTitle || h.content).slice(0, 14)}`,
                          sourceTitle: h.sourceTitle || docLabel,
                          archiveId: h.archiveId,
                          text: h.content,
                        })
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="朗读" size={11.5} />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="复制摘录原文"
                      title="复制摘录原文到剪贴板"
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        void navigator.clipboard?.writeText(h.content)
                        uiStore.showToast('已复制摘录文本')
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label="复制" size={11.5} />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      data-active={detailCardId === h.id ? 'true' : 'false'}
                      aria-label="查看卡片元数据详情"
                      title="查看章节偏移、远端/本地时间戳与同步档案"
                      onClick={(e) => {
                        e.stopPropagation()
                        closeContainingDetails(e.currentTarget)
                        setDetailCardId((prev) => (prev === h.id ? null : h.id))
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="info" label="详情" size={11.5} />
                    </button>

                    {canDeleteInDsh && (
                      <div
                        style={{
                          paddingTop: 4,
                          marginTop: 2,
                          borderTop: '1px solid var(--rs-border)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {confirmDeleteId === h.id ? (
                          <>
                            <button
                              type="button"
                              className="rs-btn rs-btn-danger-solid"
                              disabled={busyAction}
                              aria-label="确认删除此卡片"
                              title="确认仅从 DSH 独立空间删除此卡片"
                              onClick={() => void handleDeleteCard(h.id)}
                              style={{ flex: 1, fontSize: 11, padding: '3px 7px', whiteSpace: 'nowrap' }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认删除" size={11} />
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              disabled={busyAction}
                              aria-label="取消删除"
                              title="取消删除"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{ fontSize: 11, padding: '3px 7px', whiteSpace: 'nowrap' }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="删除卡片"
                            onClick={() => setConfirmDeleteId(h.id)}
                            title="仅从 DSH 独立空间删除此卡片（不影响外部原库）"
                            style={{
                              width: '100%',
                              justifyContent: 'flex-start',
                              height: 26,
                              padding: '0 8px',
                              fontSize: 11.5,
                              color: 'var(--rs-danger)',
                              whiteSpace: 'nowrap',
                            }}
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
                </details>
              </div>
            </article>
          )
        })}
      </div>
        </>
      )}
      <input
        ref={hlCardImgInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          const targetId = hlCardImgTargetId
          if (!targetId || files.length === 0) return
          const targetHl = highlights.find((x) => x.id === targetId)
          if (!targetHl) return
          setUploadingHlImg(true)
          try {
            const uploaded: string[] = []
            for (const f of files) {
              uploaded.push(await uploadClientImageFile(f))
            }
            await rsApi.updateHighlightImages(targetId, [...(targetHl.images ?? []), ...uploaded])
            await loadCards()
            await onReloadOverview()
            uiStore.showToast(`已添加 ${uploaded.length} 张卡片附图`)
          } catch (err) {
            uiStore.showToast(err instanceof Error ? err.message : String(err))
          } finally {
            setUploadingHlImg(false)
            setHlCardImgTargetId(null)
          }
        }}
      />
      <HighlightImageLightbox
        preview={lightboxPreview}
        onClose={() => setLightboxPreview(null)}
        buttonDisplayMode={ui.buttonDisplayMode}
        iconStyle={ui.iconStyle}
      />
    </div>
  )
}

/**
 * Full-Featured `速记板` (`SynapsePromptBoard`):
 * - Drag-and-drop card reordering and step-by-step movement within each section
 * - Independent per-item `[填入 ↗]`, `[复制]`, `[编辑]`, `[置顶]`
 * - Toolbar visibility customization (`synapse-toolbar`)
 */
export function SynapsePromptBoard({
  uiStore,
  onReloadOverview,
  onInsertToComposer,
  compact = false,
  maxListHeight,
}: {
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
  compact?: boolean
  maxListHeight?: string
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [staging, setStaging] = useState<SynapsePromptItem[]>([])
  const [stagingInput, setStagingInput] = useState('')
  const [stagingImages, setStagingImages] = useState<string[]>([])
  const [customInstruction, setCustomInstruction] = useState('')

  const [multiSelectMode, setMultiSelectMode] = useState(false)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [showCompleted, setShowCompleted] = useState(false)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')

  const [reordering, setReordering] = useState(false)

  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editItemTitle, setEditItemTitle] = useState('')
  const [editItemContent, setEditItemContent] = useState('')
  const [editItemImages, setEditItemImages] = useState<string[]>([])
  const [uploadingStagingImg, setUploadingStagingImg] = useState(false)
  const [stagingLightbox, setStagingLightbox] = useState<HighlightImagePreviewData | null>(null)

  const reloadStaging = useCallback(async () => {
    const res = await rsApi.listQuickNotes()
    setStaging(res.synapsePrompts)
  }, [])

  useEffect(() => {
    void reloadStaging()
  }, [reloadStaging, ui.refreshTick])

  const { activeList, completedList, orderGroups } = useMemo(() => {
    const pinned = staging.filter((item) => item.pinnedAt && !item.completedAt)
    const regular = staging.filter((item) => !item.pinnedAt && !item.completedAt)
    return {
      activeList: [...pinned, ...regular],
      completedList: staging.filter((item) => Boolean(item.completedAt)),
      orderGroups: [pinned.map((item) => item.id), regular.map((item) => item.id)],
    }
  }, [staging])

  const getRowOrder = useListReorder(orderGroups, async (from, to) => {
    setReordering(true)
    try {
      const { synapsePrompts } = await rsApi.reorderSynapse(from, to)
      setStaging(synapsePrompts)
      uiStore.bumpRefresh()
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setReordering(false)
    }
  }, reordering || editingItemId !== null)

  const handleUploadFilesForStaging = async (files: File[], appendFn: (urls: string[]) => void) => {
    if (files.length === 0) return
    setUploadingStagingImg(true)
    try {
      const uploaded: string[] = []
      for (const f of files) {
        uploaded.push(await uploadClientImageFile(f))
      }
      appendFn(uploaded)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setUploadingStagingImg(false)
    }
  }

  const handleAddStaging = async () => {
    if (!stagingInput.trim() && stagingImages.length === 0) return
    const textVal = stagingInput.trim() || '（附图速记）'
    const res = await rsApi.upsertSynapse({
      title: stagingInput.trim().slice(0, 24) || '附图速记',
      content: textVal,
      images: stagingImages.length > 0 ? stagingImages : undefined,
      selected: true,
    })
    setStaging(res.synapsePrompts)
    setStagingInput('')
    setStagingImages([])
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
    if (!editingItemId || (!editItemContent.trim() && editItemImages.length === 0)) return
    const nextBody = editItemContent.trim() || '（附图速记）'
    const res = await rsApi.upsertSynapse({
      id: editingItemId,
      title: editItemTitle.trim() || nextBody.slice(0, 24),
      content: nextBody,
      images: editItemImages,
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

  // Synapse -> QuickNote / Todo Conversion Dialog State (#22)
  const [convertPromptModal, setConvertPromptModal] = useState<{
    ids: string[]
    kind: 'note' | 'todo'
  } | null>(null)
  const [rememberConvertChoice, setRememberConvertChoice] = useState(false)

  const executeSynapseConversion = async (
    ids: string[],
    kind: 'note' | 'todo',
    removeSource: boolean,
    remember?: boolean,
  ) => {
    if (ids.length === 0) return
    if (remember) {
      uiStore.setSynapseConvertBehavior(removeSource ? 'move' : 'keep', true)
    }
    const res = await rsApi.convertSynapseToQuickNote(ids, kind, removeSource)
    setStaging(res.synapsePrompts)
    setCheckedIds((prev) => prev.filter((id) => !ids.includes(id)))
    setConvertPromptModal(null)
    setRememberConvertChoice(false)
    uiStore.bumpRefresh()
    await onReloadOverview()
    const targetName = kind === 'todo' ? '阅读待办' : '灵感闪念'
    uiStore.showToast(
      `已转为 ${res.createdNotes.length} 条${targetName}${removeSource ? '（已从速记板移除）' : '（保留原速记）'}`,
    )
  }

  const requestConvertSynapse = (ids: string[], kind: 'note' | 'todo') => {
    if (ids.length === 0) return
    const behavior = ui.synapseConvertBehavior ?? 'ask'
    if (behavior === 'move') {
      void executeSynapseConversion(ids, kind, true, false)
      return
    }
    if (behavior === 'keep') {
      void executeSynapseConversion(ids, kind, false, false)
      return
    }
    setRememberConvertChoice(false)
    setConvertPromptModal({ ids, kind })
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
      '<readingspace-notes-bundle>',
      ...itemsToCompose.map((item, idx) => `[片段 ${idx + 1}] ${item.title}\n${item.content}`),
      '</readingspace-notes-bundle>',
      ...(customInstruction.trim() ? ['', customInstruction.trim()] : []),
    ].join('\n\n')

    onInsertToComposer(
      {
        id: `notes-bundle:${Date.now()}`,
        label: `速记板组装 (${itemsToCompose.length} 项)`,
        serializedBlock: assembled,
      },
      true,
    )
  }

  const cleanDisplayTitle = (raw: string, fallbackContent: string): string => {
    const cleaned = (raw || '')
      .replace(/<\/?readingspace-(?:card|note|notes-bundle|synapse-bundle|mindmap(?:-subtree)?)\b[^>]*>/gi, ' ')
      .replace(/<\/?[a-z][\w-]*\b[^>]*>/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (cleaned) return cleaned
    const fromBody = (fallbackContent || '')
      .replace(/<\/?readingspace-(?:card|note|notes-bundle|synapse-bundle|mindmap(?:-subtree)?)\b[^>]*>/gi, ' ')
      .replace(/<\/?[a-z][\w-]*\b[^>]*>/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 28)
    return fromBody || '速记片段'
  }

  const renderItemCard = (item: SynapsePromptItem, idx: number, isCompletedSection = false) => {
    const isEditing = editingItemId === item.id
    const isChecked = checkedIds.includes(item.id)
    const displayTitle = cleanDisplayTitle(item.title, item.content)
    const lineCount = item.content.split('\n').length
    const isLong = lineCount > 3 || item.content.length > 140
    const isExpanded = Boolean(expandedIds[item.id])
    const canReorder = !isEditing && !isCompletedSection
    const row = getRowOrder(item.id)
    const reorderProps = { row, label: displayTitle, mode: ui.buttonDisplayMode, iconStyle: ui.iconStyle }

    return (
      <div
        key={item.id}
        data-rs-card-shell="true"
        {...row.target}
        style={{
          padding: compact ? '8px 9px' : '9px 11px',
          borderRadius: 'var(--rs-radius-ctrl)',
          background: item.pinnedAt ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
          border: isChecked || item.pinnedAt ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
          opacity: isCompletedSection ? 0.68 : 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          minWidth: 0,
          flexShrink: 0,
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
              onPaste={(e) => {
                const files = extractClipboardImageFiles(e)
                if (files.length > 0) {
                  e.preventDefault()
                  void handleUploadFilesForStaging(files, (urls) =>
                    setEditItemImages((prev) => [...prev, ...urls]),
                  )
                }
              }}
              style={{ fontSize: 12, padding: '5px 8px', resize: 'vertical', lineHeight: 1.5 }}
            />
            {editItemImages.length > 0 && (
              <MediaAttachmentStrip
                images={editItemImages}
                title="速记附图预览"
                editable
                buttonDisplayMode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                onRemoveAt={(idx: number) =>
                  setEditItemImages((prev) => prev.filter((_, i) => i !== idx))
                }
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <MediaUploadButton
                compact
                buttonDisplayMode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                label="附图"
                onUploaded={(urls) => setEditItemImages((prev) => [...prev, ...urls])}
                onError={(msg) => uiStore.showToast(msg)}
              />
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="取消编辑"
                  title="取消编辑"
                  onClick={() => setEditingItemId(null)}
                  style={{ fontSize: 11, padding: '3px 8px' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label="保存速记"
                  title="保存速记修改"
                  onClick={() => void handleSaveInlineEdit()}
                  style={{ fontSize: 11, padding: '3px 9px' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存" size={11} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Top Row: Handle + Checkbox + Title + Pure Close Icon (#27, #29) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                {canReorder && <ReorderHandle {...reorderProps} />}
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
                  title={displayTitle}
                  style={{
                    fontWeight: 600,
                    fontSize: 12,
                    color: 'var(--rs-ink-1)',
                    textDecoration: isCompletedSection ? 'line-through' : 'none',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                  }}
                >
                  {!isCompletedSection && (
                    <span className="rs-num" style={{ color: 'var(--rs-ink-3)', marginRight: 4 }}>
                      #{idx + 1}
                    </span>
                  )}
                  {displayTitle}
                </span>
              </div>

              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="删除此条"
                onClick={() =>
                  void rsApi.deleteSynapse(item.id).then((r) => {
                    setStaging(r.synapsePrompts)
                    void onReloadOverview()
                  })
                }
                title="删除此条"
                style={{ padding: '2px 4px', height: 22, color: 'var(--rs-ink-3)', flexShrink: 0 }}
              >
                <RsIcon name="close" mode={ui.iconStyle} size={12} />
              </button>
            </div>

            {/* Middle Body: Clean Uninterrupted Staging Content */}
            <div
              className="rs-reading"
              style={{
                fontSize: 12,
                color: 'var(--rs-ink-2)',
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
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
                  aria-label={isExpanded ? '收起全文' : '展开全文'}
                  title={isExpanded ? '收起全文' : '展开全文'}
                  onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !isExpanded }))}
                  style={{
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    color: 'var(--rs-accent)',
                    fontSize: 11,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={isExpanded ? 'chevronUp' : 'chevronDown'}
                    label={isExpanded ? '收起全文' : '展开全文'}
                    size={11}
                  />
                </button>
              </div>
            )}

            {(item.images ?? []).length > 0 && (
              <MediaAttachmentStrip
                images={item.images}
                title={displayTitle}
                subtitle="速记附图"
                buttonDisplayMode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
              />
            )}

            {/* Unified Card Footer: `填入` -> `编辑` -> `转闪念` + Right `更多` */}
            <div className="rs-card-footer">
              {onInsertToComposer && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="填入对话框"
                  onClick={() => handleSendSingleItem(item)}
                  title="仅将当前这一条直接填入 DSH 对话输入框（不捆绑其他条目）"
                  style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label="填入"
                    size={11}
                    iconPosition="right"
                  />
                </button>
              )}

              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="编辑此条内容"
                onClick={() => {
                  setEditingItemId(item.id)
                  setEditItemTitle(displayTitle)
                  setEditItemContent(item.content)
                  setEditItemImages([...(item.images ?? [])])
                }}
                title="编辑此条内容与附图"
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label="编辑" size={11} />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="转为灵感闪念"
                onClick={() => requestConvertSynapse([item.id], 'note')}
                title="将此条速记转为长期沉淀的灵感闪念"
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label="转闪念" size={11} />
              </button>

              <details
                className="rs-highlight-more"
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && event.currentTarget.open) {
                    event.currentTarget.open = false
                    event.currentTarget.querySelector('summary')?.focus()
                  }
                }}
              >
                <summary className="rs-btn rs-btn-ghost" aria-label="更多速记操作" title="更多速记操作">
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label="更多" size={11} />
                </summary>
                <div className="rs-highlight-more-items">
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="转为阅读待办"
                    onClick={(e) => {
                      closeContainingDetails(e.currentTarget)
                      requestConvertSynapse([item.id], 'todo')
                    }}
                    title="将此条速记转为阅读待办清单项"
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="转待办" size={11.5} />
                  </button>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="定点加入导图指定节点"
                    onClick={(e) => {
                      closeContainingDetails(e.currentTarget)
                      uiStore.openTransferModal(
                        {
                          title: displayTitle,
                          content: item.content,
                          sourceTitle: item.sourceTitle,
                          images: item.images,
                        },
                        'mind',
                      )
                    }}
                    title="展开导图节点树，定点挂载至指定节点下"
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="定点入导图" size={11.5} />
                  </button>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="流转到其他空间"
                    onClick={(e) => {
                      closeContainingDetails(e.currentTarget)
                      uiStore.openTransferModal(
                        {
                          title: displayTitle,
                          content: item.content,
                          sourceTitle: item.sourceTitle,
                          images: item.images,
                        },
                        'archiveComment',
                      )
                    }}
                    title="流转至导图节点、文献批注或独立卡片"
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="流转到空间" size={11.5} />
                  </button>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="复制此条文本"
                    onClick={(e) => {
                      closeContainingDetails(e.currentTarget)
                      handleCopyItem(item)
                    }}
                    title="复制此条文本"
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label="复制" size={11.5} />
                  </button>

                  {!isCompletedSection && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={item.pinnedAt ? '取消置顶' : '置顶此条'}
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        void handleTogglePin(item)
                      }}
                      title={item.pinnedAt ? '取消置顶' : '置顶此条'}
                      style={item.pinnedAt ? { color: 'var(--rs-accent)' } : undefined}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="pin"
                        label={item.pinnedAt ? '取消置顶' : '置顶'}
                        size={11.5}
                      />
                    </button>
                  )}

                  {canReorder && (row.up || row.down) && (
                    <div
                      style={{
                        paddingTop: 3,
                        marginTop: 2,
                        borderTop: '1px solid var(--rs-border)',
                        display: 'grid',
                        gap: 2,
                      }}
                    >
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        disabled={!row.up}
                        aria-label={`上移 ${displayTitle}`}
                        title={`上移「${displayTitle}」`}
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          row.up?.()
                        }}
                        style={{ width: '100%', justifyContent: 'flex-start', height: 25, padding: '0 8px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUp" label="上移" size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        disabled={!row.down}
                        aria-label={`下移 ${displayTitle}`}
                        title={`下移「${displayTitle}」`}
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          row.down?.()
                        }}
                        style={{ width: '100%', justifyContent: 'flex-start', height: 25, padding: '0 8px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowDown" label="下移" size={11.5} />
                      </button>
                    </div>
                  )}
                </div>
              </details>
            </div>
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
        flex: compact ? 1 : '1 1 auto',
        minHeight: 0,
        minWidth: 0,
        padding: compact ? 10 : 0,
      }}
    >
      {!compact && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexShrink: 0, minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="synapse" size={15} />
              <span>速记板</span>
              {activeList.length > 0 && (
                <span className="rs-count-pill rs-num" title={`当前待处理 ${activeList.length} 条速记`}>
                  {activeList.length}
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2, lineHeight: 1.45 }}>
              拖动把手或使用上移、下移调整顺序。单条可填入对话框，多条可合并后填入。
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Input */}
      {convertPromptModal && (
        <div
          className="rs-card"
          style={{
            padding: '12px 14px',
            border: '1.5px solid var(--rs-accent)',
            background: 'var(--rs-surface)',
            boxShadow: 'var(--rs-shadow-pop)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <SpaceIcon
                uiStore={uiStore}
                name={convertPromptModal.kind === 'todo' ? 'checkSquare' : 'lightbulb'}
                size={14}
              />
              <span>
                将 {convertPromptModal.ids.length} 条速记转为
                {convertPromptModal.kind === 'todo' ? '「阅读待办」' : '「灵感闪念」'}
              </span>
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭弹窗"
              title="关闭"
              onClick={() => setConvertPromptModal(null)}
              style={{ padding: '2px 5px', fontSize: 11 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>

          <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
            请选择转换后对原速记板条目的处理方式：
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              color: 'var(--rs-ink-2)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={rememberConvertChoice}
              onChange={(e) => setRememberConvertChoice(e.target.checked)}
              style={{ accentColor: 'var(--rs-accent)' }}
            />
            <span>以后不再提醒，默认使用我本次点击的方式（可在「设置 → 外观与导航」中随时修改）</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 7, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="转存但保留原速记"
              title="复制生成闪念/待办，同时保留速记板中的原条目"
              onClick={() =>
                void executeSynapseConversion(
                  convertPromptModal.ids,
                  convertPromptModal.kind,
                  false,
                  rememberConvertChoice,
                )
              }
              style={{ fontSize: 11.5, padding: '5px 10px' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="copy"
                label="保留原速记"
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label="转存并从速记板移除"
              title="转为闪念/待办后自动从速记板移除该条目"
              onClick={() =>
                void executeSynapseConversion(
                  convertPromptModal.ids,
                  convertPromptModal.kind,
                  true,
                  rememberConvertChoice,
                )
              }
              style={{ fontSize: 11.5, padding: '5px 11px' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="archiveRestore"
                label="转存并移除原速记"
                size={11.5}
              />
            </button>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
          <input
            type="text"
            className="rs-input"
            value={stagingInput}
            onChange={(e) => setStagingInput(e.target.value)}
            onPaste={(e) => {
              const files = extractClipboardImageFiles(e)
              if (files.length > 0) {
                e.preventDefault()
                void handleUploadFilesForStaging(files, (urls) =>
                  setStagingImages((prev) => [...prev, ...urls]),
                )
              }
            }}
            onKeyDown={(e) => e.key === 'Enter' && void handleAddStaging()}
            placeholder="新增速记片段或粘贴图片（回车添加）..."
            style={{ flex: 1, minWidth: 0, fontSize: 12, padding: compact ? '5px 9px' : undefined }}
          />
          <MediaUploadButton
            compact
            buttonDisplayMode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            label="附图"
            onUploaded={(urls) => setStagingImages((prev) => [...prev, ...urls])}
            onError={(msg) => uiStore.showToast(msg)}
          />
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={!stagingInput.trim() && stagingImages.length === 0}
            aria-label="添加速记"
            title="添加到速记板"
            onClick={() => void handleAddStaging()}
            style={{ padding: compact ? '5px 9px' : '6px 11px', fontSize: 12, flexShrink: 0 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="添加" size={12} />
          </button>
        </div>
        {stagingImages.length > 0 && (
          <MediaAttachmentStrip
            images={stagingImages}
            title="待添加速记附图"
            editable
            buttonDisplayMode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            onRemoveAt={(idx: number) => setStagingImages((prev) => prev.filter((_, i) => i !== idx))}
          />
        )}
      </div>

      {/* Batch, Sort & Customizable Utility Bar (Uniform 28px Compact Toolbar Row) */}
      {staging.length > 0 && (
        <div className="rs-toolbar-row rs-toolbar-compact" style={{ justifyContent: 'space-between', flexShrink: 0 }}>
          <div className="rs-toolbar-row rs-toolbar-compact">
            {isToolbarItemVisible(ui, 'synapse-toolbar', 'multiSelect') && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={multiSelectMode ? 'true' : 'false'}
                aria-label={multiSelectMode ? '退出多选' : '多选/合并'}
                title={multiSelectMode ? '退出多选模式' : '开启多选合并模式'}
                onClick={() => {
                  setMultiSelectMode((v) => !v)
                  setCheckedIds([])
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="checkSquare"
                  label={multiSelectMode ? '退出多选' : '多选/合并'}
                  size={11}
                />
              </button>
            )}

            {isToolbarItemVisible(ui, 'synapse-toolbar', 'sortTime') && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={sortOrder === 'desc' ? '最新在前' : '最早在前'}
                onClick={() => void handleToggleSortByTime()}
                title="按创建时间正序/倒序排列"
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="arrowUpDown"
                  label={sortOrder === 'desc' ? '最新在前' : '最早在前'}
                  size={11}
                />
              </button>
            )}

            {multiSelectMode && checkedIds.length >= 2 && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={`合并为一条 (${checkedIds.length})`}
                title="将勾选片段合并为一条"
                onClick={() => void handleMergeChecked()}
                style={{ padding: '2px 8px', fontSize: 11, color: 'var(--rs-accent)' }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="gitMerge"
                  label={`合并为一条 (${checkedIds.length})`}
                  size={11}
                />
              </button>
            )}

            {multiSelectMode && checkedIds.length > 0 && (
              <>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={`转为闪念 (${checkedIds.length})`}
                  title="将所选速记批量转为灵感闪念"
                  onClick={() => requestConvertSynapse(checkedIds, 'note')}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="lightbulb"
                    label={`转闪念 (${checkedIds.length})`}
                    size={11}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={`转为待办 (${checkedIds.length})`}
                  title="将所选速记批量转为阅读待办"
                  onClick={() => requestConvertSynapse(checkedIds, 'todo')}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="checkSquare"
                    label={`转待办 (${checkedIds.length})`}
                    size={11}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={`删除所选 (${checkedIds.length})`}
                  title="删除已勾选速记"
                  onClick={() => void handleBatchDeleteChecked()}
                  style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-danger)' }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="trash"
                    label={`删除所选 (${checkedIds.length})`}
                    size={11}
                  />
                </button>
              </>
            )}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {isToolbarItemVisible(ui, 'synapse-toolbar', 'clearAll') &&
              (confirmClearAll ? (
                <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-solid"
                    aria-label="确认清空速记板"
                    title="确认清空全部速记"
                    onClick={() => void handleClearAll()}
                    style={{ padding: '2px 7px', fontSize: 10.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认清空" size={10.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="取消清空"
                    title="取消清空"
                    onClick={() => setConfirmClearAll(false)}
                    style={{ padding: '2px 6px', fontSize: 10.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={10.5} />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="清空速记板"
                  title="清空速记板"
                  onClick={() => setConfirmClearAll(true)}
                  style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="清空" size={11} />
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
        data-rs-synapse-list="true"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          minWidth: 0,
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          padding: '2px 3px 2px 1px',
          ...(compact
            ? { flex: 1 }
            : {
                flex: '1 1 auto',
                maxHeight: maxListHeight ?? 'clamp(220px, calc(100vh - 360px), 480px)',
              }),
        }}
      >
        {activeList.map((item, idx) => renderItemCard(item, idx, false))}

        {activeList.length === 0 && completedList.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '12px 4px' }}>
            划选阅读器或对话中的任意语句点击「速记」或「加入速记」即可收集至此，支持拖拽调序、单条直填、置顶与合并。
          </div>
        )}

        {completedList.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={`已完成归档 (${completedList.length})`}
              title={showCompleted ? '收起已完成归档' : '展开已完成归档'}
              onClick={() => setShowCompleted((v) => !v)}
              style={{ padding: '3px 6px', fontSize: 11.5, color: 'var(--rs-ink-3)' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={showCompleted ? 'chevronDown' : 'chevronRight'}
                label={`已完成归档 (${completedList.length})`}
                size={11}
              />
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
          style={{ width: '100%', resize: 'vertical', fontSize: 12, flexShrink: 0 }}
        />
      )}

      {onInsertToComposer && activeList.length > 0 && isToolbarItemVisible(ui, 'synapse-toolbar', 'composeAll') && (
        <button
          type="button"
          className="rs-btn rs-btn-secondary"
          aria-label={
            multiSelectMode && checkedIds.length > 0
              ? `合并填入所选 (${checkedIds.length} 项)`
              : `全部组装填入对话框 (${activeList.length} 项)`
          }
          title="将速记条目批量组装填入 DSH 对话输入框"
          onClick={() => {
            const targets =
              multiSelectMode && checkedIds.length > 0
                ? activeList.filter((x) => checkedIds.includes(x.id))
                : activeList
            handleComposeBundle(targets)
          }}
          style={{ width: '100%', padding: compact ? '6px 10px' : '8px 12px', fontSize: 12, flexShrink: 0 }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="arrowUpRight"
            label={
              multiSelectMode && checkedIds.length > 0
                ? `合并填入所选 (${checkedIds.length} 项)`
                : `全部组装填入对话框 (${activeList.length} 项)`
            }
            size={12}
            iconPosition="right"
          />
        </button>
      )}
      <HighlightImageLightbox
        preview={stagingLightbox}
        onClose={() => setStagingLightbox(null)}
        buttonDisplayMode={ui.buttonDisplayMode}
        iconStyle={ui.iconStyle}
      />
    </div>
  )
}

export function SynapseSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [quickNotes, setQuickNotes] = useState<QuickNoteRecord[]>([])
  const [archives, setArchives] = useState<ArchiveItem[]>([])
  const [noteTitle, setNoteTitle] = useState('')
  const [noteBody, setNoteBody] = useState('')
  const [noteImages, setNoteImages] = useState<string[]>([])
  const [kind, setKind] = useState<'note' | 'todo'>('note')

  const [reminder, setReminder] = useState(DEFAULT_TODO_REMINDER)
  const [linkedArchiveId, setLinkedArchiveId] = useState('')
  const [syncingDidaId, setSyncingDidaId] = useState<string | null>(null)
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null)

  // Inline Edit State for Existing Todo / QuickNote (syncs modifications to Dida365 when enabled!)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editNoteImages, setEditNoteImages] = useState<string[]>([])
  const [uploadingNoteImg, setUploadingNoteImg] = useState(false)
  const [noteLightbox, setNoteLightbox] = useState<HighlightImagePreviewData | null>(null)
  const [editDueAt, setEditDueAt] = useState<number | null>(null)
  const [editPriority, setEditPriority] = useState<TodoPriorityLevel>('none')
  const [editRecurrence, setEditRecurrence] = useState<TodoRecurrenceRule>('none')
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null)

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

  // Honor cross-space deep link from Global Search (#33: focus & scroll to matched QuickNote / Todo)
  useEffect(() => {
    const tgt = ui.synapseTarget
    if (!tgt?.focusNoteId) return
    if (tgt.kind) setKind(tgt.kind)
    setFocusedNoteId(tgt.focusNoteId)
    const timer = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-rs-quicknote-id="${tgt.focusNoteId}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 120)
    const clearTimer = setTimeout(() => setFocusedNoteId(null), 2600)
    return () => {
      clearTimeout(timer)
      clearTimeout(clearTimer)
    }
  }, [ui.synapseTarget?.seq, quickNotes.length])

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

  const handleUploadFilesForQuickNote = async (files: File[], appendFn: (urls: string[]) => void) => {
    if (files.length === 0) return
    setUploadingNoteImg(true)
    try {
      const uploaded: string[] = []
      for (const f of files) {
        uploaded.push(await uploadClientImageFile(f))
      }
      appendFn(uploaded)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setUploadingNoteImg(false)
    }
  }

  const handleCreateQuick = async () => {
    if (!noteBody.trim() && noteImages.length === 0) return
    if (kind === 'todo' && reminder.dueAt && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {})
    }
    const cleanBody = noteBody.trim() || '（附图笔记）'
    const created = await rsApi.upsertQuickNote({
      kind,
      title: noteTitle.trim() || cleanBody.slice(0, 26),
      content: cleanBody,
      images: noteImages.length > 0 ? noteImages : undefined,
      ...(kind === 'todo' ? reminder : {}),
      linkedArchiveId: kind === 'todo' && linkedArchiveId ? linkedArchiveId : undefined,
      tags: [kind === 'todo' ? '待办' : '闪念'],
    })
    setNoteTitle('')
    setNoteBody('')
    setNoteImages([])
    setReminder(DEFAULT_TODO_REMINDER)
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
    setEditNoteImages([...(qn.images ?? [])])
    setEditDueAt(qn.dueAt ?? null)
    setEditPriority(qn.priority ?? 'none')
    setEditRecurrence(qn.recurrence ?? 'none')
  }

  const handleSaveEditedNote = async (qn: QuickNoteRecord) => {
    if (!editContent.trim() && editNoteImages.length === 0) return
    const cleanBody = editContent.trim() || '（附图笔记）'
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
      title: editTitle.trim() || cleanBody.slice(0, 26),
      content: cleanBody,
      images: editNoteImages,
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

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(310px, 100%), 1fr))',
        gap: 16,
        alignItems: 'start',
      }}
    >
      {/* Left Column: Unified `闪念待办` with Built-in Reminders, `.ics` Export & Automatic Dida365 Two-Way Sync */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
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
                    aria-label="配置滴答同步"
                    title="前往设置连接滴答清单 / TickTick"
                    onClick={() => uiStore.navigateToSettings('connectors', { focusSection: 'dida' })}
                    style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="settings" label="配置滴答同步" size={11} />
                  </button>
                ))}

              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={kind === 'note' ? 'true' : 'false'}
                  aria-label="灵感闪念"
                  title="记录灵感闪念"
                  onClick={() => setKind('note')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label="灵感闪念" size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={kind === 'todo' ? 'true' : 'false'}
                  aria-label="阅读待办"
                  title="新建阅读待办"
                  onClick={() => setKind('todo')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="阅读待办" size={11.5} />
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
            style={{ width: '100%', minWidth: 0 }}
          />

          {kind === 'todo' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, minWidth: 0 }}>
              <TodoReminderFields uiStore={uiStore} value={reminder} onChange={setReminder} />
              {archives.length > 0 && (
                <select
                  className="rs-input"
                  aria-label="关联阅读文献"
                  value={linkedArchiveId}
                  onChange={(e) => setLinkedArchiveId(e.target.value)}
                  style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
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
              onPaste={(e) => {
                const files = extractClipboardImageFiles(e)
                if (files.length > 0) {
                  e.preventDefault()
                  void handleUploadFilesForQuickNote(files, (urls) =>
                    setNoteImages((prev) => [...prev, ...urls]),
                  )
                }
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault()
                  void handleCreateQuick()
                }
              }}
              placeholder={
                kind === 'todo'
                  ? `输入具体阅读计划、章节目标或粘贴截图（${primaryModifierLabel()} + Enter 速存）...`
                  : `记录一闪而过的读书念头、粘贴截图或待查问题（${primaryModifierLabel()} + Enter 速存）...`
              }
            />
            {noteImages.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <MediaAttachmentStrip
                  images={noteImages}
                  title="待存附图预览"
                  editable
                  buttonDisplayMode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  onRemoveAt={(idx: number) => setNoteImages((prev) => prev.filter((_, i) => i !== idx))}
                />
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
              <MediaUploadButton
                compact
                buttonDisplayMode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                label="附图"
                onUploaded={(urls) => setNoteImages((prev) => [...prev, ...urls])}
                onError={(msg) => uiStore.showToast(msg)}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={!noteBody.trim() && noteImages.length === 0}
                aria-label={kind === 'todo' ? '保存待办' : '保存闪念'}
                title={kind === 'todo' ? '保存阅读待办' : '保存灵感闪念'}
                onClick={() => void handleCreateQuick()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="save"
                  label={kind === 'todo' ? '保存待办' : '保存闪念'}
                  size={12}
                />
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
              data-rs-quicknote-id={qn.clientNoteId}
              className="rs-card"
              style={{
                opacity: qn.completed && !isEditingThis ? 0.65 : 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                border: focusedNoteId === qn.clientNoteId ? '2px solid var(--rs-accent)' : undefined,
                boxShadow: focusedNoteId === qn.clientNoteId ? '0 0 0 4px var(--rs-accent-soft)' : undefined,
              }}
            >
              {isEditingThis ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                  <input
                    type="text"
                    className="rs-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="标题..."
                    style={{ fontWeight: 600, width: '100%', minWidth: 0 }}
                  />
                  {qn.kind === 'todo' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6, minWidth: 0 }}>
                      <input
                        type="datetime-local"
                        className="rs-input"
                        aria-label="提醒时间"
                        value={toDatetimeLocalValue(editDueAt)}
                        onChange={(e) => {
                          const parsed = e.target.value ? new Date(e.target.value).getTime() : null
                          setEditDueAt(parsed && Number.isFinite(parsed) ? parsed : null)
                        }}
                        style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(120px, 100%), 1fr))', gap: 6, minWidth: 0 }}>
                        <select
                          className="rs-input"
                          aria-label="优先级"
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as TodoPriorityLevel)}
                          style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
                        >
                          <option value="none">优先级：无</option>
                          <option value="high">优先级：高</option>
                          <option value="medium">优先级：中</option>
                          <option value="low">优先级：低</option>
                        </select>
                        <select
                          className="rs-input"
                          aria-label="重复周期"
                          value={editRecurrence}
                          onChange={(e) => setEditRecurrence(e.target.value as TodoRecurrenceRule)}
                          style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
                        >
                          <option value="none">不重复</option>
                          <option value="daily">每天重复</option>
                          <option value="weekly">每周重复</option>
                        </select>
                      </div>
                    </div>
                  )}
                  <textarea
                    rows={3}
                    className="rs-input"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    onPaste={(e) => {
                      const files = extractClipboardImageFiles(e)
                      if (files.length > 0) {
                        e.preventDefault()
                        void handleUploadFilesForQuickNote(files, (urls) =>
                          setEditNoteImages((prev) => [...prev, ...urls]),
                        )
                      }
                    }}
                    style={{ width: '100%', minWidth: 0, resize: 'vertical', lineHeight: 1.55 }}
                  />
                  {editNoteImages.length > 0 && (
                    <MediaAttachmentStrip
                      images={editNoteImages}
                      title="编辑附图预览"
                      editable
                      buttonDisplayMode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      onRemoveAt={(idx: number) =>
                        setEditNoteImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                    />
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <MediaUploadButton
                      compact
                      buttonDisplayMode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      label="附图"
                      onUploaded={(urls) => setEditNoteImages((prev) => [...prev, ...urls])}
                      onError={(msg) => uiStore.showToast(msg)}
                    />
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label="取消修改"
                        title="取消修改"
                        onClick={() => setEditingNoteId(null)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        aria-label="保存修改"
                        title="保存修改"
                        onClick={() => void handleSaveEditedNote(qn)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存修改" size={11.5} />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 160px' }}>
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
                    <div style={{ minWidth: 0, maxWidth: '100%' }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={`去读《${linkedArc.title}》`}
                        title={`打开关联文献《${linkedArc.title}》`}
                        onClick={() => uiStore.navigateToReader(linkedArc.id)}
                        style={{ padding: '2px 8px', fontSize: 11, maxWidth: '100%' }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="reader"
                          label={`去读《${linkedArc.title}》`}
                          size={11}
                        />
                      </button>
                    </div>
                  )}

                  <div style={{ fontSize: 13, color: 'var(--rs-ink-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {qn.content}
                  </div>

                  {(qn.images ?? []).length > 0 && (
                    <MediaAttachmentStrip
                      images={qn.images}
                      title={qn.title}
                      subtitle={qn.kind === 'todo' ? '阅读待办附图' : '灵感闪念附图'}
                      buttonDisplayMode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                    />
                  )}

                  <div className="rs-card-footer">
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="编辑"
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
                      className="rs-btn rs-btn-ghost"
                      aria-label="引用至对话框"
                      title="作为引用填入对话输入框"
                      onClick={() => {
                        const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
                        const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                        onInsertToComposer({
                          id: `qn:${qn.clientNoteId}`,
                          label: `${qn.kind === 'todo' ? '待办' : '闪念'} · ${qn.title.slice(0, 14)}`,
                          serializedBlock: `<readingspace-note title="${qn.title}">\n${qn.content}\n</readingspace-note>${suffix}`,
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="quote"
                        label="引用"
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="加入速记"
                      title="将此条闪念/待办加入速记板组装区"
                      onClick={() => {
                        void rsApi.sendQuickNoteToSynapse(qn.clientNoteId, false).then(() => {
                          uiStore.bumpRefresh()
                          uiStore.showToast('已加入速记')
                          void onReloadOverview()
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="synapse"
                        label="加入速记"
                        size={11.5}
                      />
                    </button>

                    <details
                      className="rs-highlight-more"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && event.currentTarget.open) {
                          event.currentTarget.open = false
                          event.currentTarget.querySelector('summary')?.focus()
                        }
                      }}
                    >
                      <summary className="rs-btn rs-btn-ghost" aria-label="更多操作" title="更多操作">
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label="更多" size={11.5} />
                      </summary>
                      <div className="rs-highlight-more-items">
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label="定点加入导图指定节点"
                          title="展开导图节点树，定点挂载至指定节点下"
                          onClick={(e) => {
                            closeContainingDetails(e.currentTarget)
                            uiStore.openTransferModal(
                              {
                                title: qn.title,
                                content: qn.content,
                                sourceTitle: linkedArc?.title,
                                archiveId: qn.linkedArchiveId,
                                highlightId: qn.linkedHighlightId,
                                images: qn.images,
                                tags: qn.tags,
                              },
                              'mind',
                            )
                          }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="定点入导图" size={11.5} />
                        </button>

                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label="流转到其他空间"
                          title="流转至导图节点、文献批注或独立卡片"
                          onClick={(e) => {
                            closeContainingDetails(e.currentTarget)
                            uiStore.openTransferModal(
                              {
                                title: qn.title,
                                content: qn.content,
                                sourceTitle: linkedArc?.title,
                                archiveId: qn.linkedArchiveId,
                                highlightId: qn.linkedHighlightId,
                                images: qn.images,
                                tags: qn.tags,
                              },
                              'archiveComment',
                            )
                          }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="流转到空间" size={11.5} />
                        </button>

                        {canDeleteInDsh && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={qn.kind === 'todo' ? '转为灵感闪念' : '转为阅读待办'}
                            title={qn.kind === 'todo' ? '切换为普通灵感闪念' : '转为可勾选提醒的阅读待办'}
                            onClick={(e) => {
                              closeContainingDetails(e.currentTarget)
                              const nextKind = qn.kind === 'todo' ? 'note' : 'todo'
                              void rsApi
                                .upsertQuickNote({
                                  clientNoteId: qn.clientNoteId,
                                  kind: nextKind,
                                  completed: nextKind === 'todo' ? qn.completed : false,
                                  linkedArchiveId: qn.linkedArchiveId,
                                  linkedHighlightId: qn.linkedHighlightId,
                                  dueAt: nextKind === 'todo' ? (qn.dueAt ?? null) : null,
                                  priority: nextKind === 'todo' ? qn.priority : undefined,
                                  recurrence: nextKind === 'todo' ? qn.recurrence : undefined,
                                  externalTaskId: qn.externalTaskId,
                                  externalProjectId: qn.externalProjectId,
                                  externalTaskUrl: qn.externalTaskUrl,
                                  title: qn.title,
                                  content: qn.content,
                                  tags: qn.tags,
                                })
                                .then(async () => {
                                  await reload()
                                  await onReloadOverview()
                                  uiStore.showToast(nextKind === 'todo' ? '已转为阅读待办' : '已转为灵感闪念')
                                })
                            }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon={qn.kind === 'todo' ? 'lightbulb' : 'checkSquare'}
                              label={qn.kind === 'todo' ? '转为闪念' : '转为待办'}
                              size={11.5}
                            />
                          </button>
                        )}

                        {qn.kind === 'todo' && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="导出日历"
                            onClick={(e) => {
                              closeContainingDetails(e.currentTarget)
                              downloadTodoAsIcs(qn)
                            }}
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
                            className="rs-btn rs-btn-ghost"
                            disabled={syncingDidaId === qn.clientNoteId}
                            aria-label={qn.externalTaskUrl ? '打开滴答' : '同步至滴答'}
                            onClick={(e) => {
                              closeContainingDetails(e.currentTarget)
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
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon={qn.externalTaskUrl ? 'check' : 'arrowUpRight'}
                              label={
                                syncingDidaId === qn.clientNoteId
                                  ? '同步中…'
                                  : qn.externalTaskUrl
                                    ? '打开滴答'
                                    : '同步至滴答'
                              }
                              size={11.5}
                            />
                          </button>
                        )}

                        {canDeleteInDsh && (
                          <div
                            style={{
                              paddingTop: 4,
                              marginTop: 2,
                              borderTop: '1px solid var(--rs-border)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {confirmDeleteNoteId === qn.clientNoteId ? (
                              <>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-danger-solid"
                                  aria-label="确认删除记录"
                                  title="确认删除此条记录"
                                  onClick={() => void handleDeleteNote(qn.clientNoteId)}
                                  style={{ flex: 1, fontSize: 11, padding: '3px 8px' }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认删除" size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  aria-label="取消删除"
                                  title="取消删除"
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                  style={{ fontSize: 11, padding: '3px 7px' }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label="删除此条记录"
                                onClick={() => setConfirmDeleteNoteId(qn.clientNoteId)}
                                style={{
                                  width: '100%',
                                  justifyContent: 'flex-start',
                                  height: 26,
                                  padding: '0 8px',
                                  color: 'var(--rs-danger)',
                                  fontSize: 11.5,
                                }}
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
                    </details>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>

      {/* Right Column: Full-Featured `速记板` */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div
          className="rs-card"
          data-rs-synapse-board-card="true"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            minWidth: 0,
            maxHeight: 'clamp(420px, calc(100vh - 140px), 740px)',
          }}
        >
          <SynapsePromptBoard
            uiStore={uiStore}
            onReloadOverview={onReloadOverview}
            onInsertToComposer={onInsertToComposer}
          />
        </div>
      </div>
      <HighlightImageLightbox
        preview={noteLightbox}
        onClose={() => setNoteLightbox(null)}
        buttonDisplayMode={ui.buttonDisplayMode}
        iconStyle={ui.iconStyle}
      />
    </div>
  )
}
