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
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import {
  buildNoteOrganizeChatPrompt,
  DEFAULT_NOTE_ORGANIZER_SETTINGS,
  normalizeNoteOrganizerSettings,
} from '../../core/note-organizer.ts'
import { getResolvedLocale, translate, useI18n, type ResolvedLocaleId } from '../../i18n/index.ts'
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
  const locale = getResolvedLocale()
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
    `SUMMARY:${escapeIcsText(translate(locale, 'highlights.todo.icsSummary', { title: todo.title }))}`,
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
  a.download = `${translate(locale, 'highlights.todo.icsFilePrefix')}-${todo.title.slice(0, 16).replace(/[\\/:*?"<>|]/g, '_')}.ics`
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
  const { t } = useI18n()
  const mode = ui.buttonDisplayMode === 'text' ? 'text' : 'both'
  return (
    <div className="rs-controls-compact" role="group" aria-label={t('highlights.todo.reminderGroupAria')}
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
          ['30m', t('highlights.todo.preset30m')],
          ['tonight', t('highlights.todo.presetTonight')],
          ['tomorrow', t('highlights.todo.presetTomorrow')],
          ['weekend', t('highlights.todo.presetWeekend')],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" className="rs-btn rs-btn-pill"
            onClick={() => onChange({ ...value, dueAt: computeDuePreset(key) })}
            style={{ paddingInline: 6 }}>
            <RsBtnLabel mode={mode} iconStyle={ui.iconStyle} icon="clock" label={label} />
          </button>
        ))}
        <button type="button" className="rs-btn rs-btn-ghost" aria-label={t('highlights.todo.clearDueAria')}
          title={t('highlights.todo.clearDueAria')} disabled={value.dueAt === null}
          onClick={() => onChange({ ...value, dueAt: null })} style={{ paddingInline: 6 }}>
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('highlights.todo.clearDueLabel')} />
        </button>
      </div>
      <input type="datetime-local" className="rs-input" aria-label={t('highlights.todo.dueInputAria')} value={toDatetimeLocalValue(value.dueAt)}
        onChange={(event) => {
          const dueAt = Date.parse(event.target.value)
          onChange({ ...value, dueAt: Number.isFinite(dueAt) ? dueAt : null })
        }}
        style={{ minWidth: 0, width: '100%', maxWidth: '100%', boxSizing: 'border-box', padding: '5px 8px', fontSize: 11.5 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(120px, 100%), 1fr))', gap: 6, minWidth: 0 }}>
        <select className="rs-input" aria-label={t('highlights.todo.recurrenceAria')} value={value.recurrence}
          onChange={(event) => onChange({ ...value, recurrence: event.target.value as TodoRecurrenceRule })}
          style={{ width: '100%', minWidth: 0, maxWidth: '100%', padding: '5px 8px', fontSize: 11.5 }}>
          <option value="none">{t('highlights.todo.recurrenceNone')}</option>
          <option value="daily">{t('highlights.todo.recurrenceDaily')}</option>
          <option value="weekly">{t('highlights.todo.recurrenceWeekly')}</option>
        </select>
        <select className="rs-input" aria-label={t('highlights.todo.priorityAria')} value={value.priority}
          onChange={(event) => onChange({ ...value, priority: event.target.value as TodoPriorityLevel })}
          style={{ width: '100%', minWidth: 0, maxWidth: '100%', padding: '5px 8px', fontSize: 11.5 }}>
          <option value="none">{t('highlights.todo.priorityNone')}</option>
          <option value="high">{t('highlights.todo.priorityHigh')}</option>
          <option value="medium">{t('highlights.todo.priorityMedium')}</option>
          <option value="low">{t('highlights.todo.priorityLow')}</option>
        </select>
      </div>
    </div>
  )
}

function formatDueBadge(dueAt: number, locale: ResolvedLocaleId): { text: string; overdue: boolean } {
  const now = Date.now()
  const d = new Date(dueAt)
  const pad = (n: number) => String(n).padStart(2, '0')
  const label = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  return {
    text: translate(locale, dueAt < now ? 'highlights.todo.dueOverdue' : 'highlights.todo.dueReminder', { time: label }),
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
  const { t, locale, formatDate } = useI18n()
  const resolveStyleText = (style?: string | null) =>
    style === 'underline'
      ? t('highlights.styles.underline')
      : style === 'wavy'
        ? t('highlights.styles.wavy')
        : t('highlights.styles.highlight')
  const paletteItems = ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE
  const resolveColorDisplayName = (color?: HighlightColor | null, explicitLabel?: string): string => {
    const cid = (color ?? 'yellow') as HighlightColor
    const paletteMatch = paletteItems.find((p) => p.id === cid)
    const fallbackLabel = explicitLabel ?? paletteMatch?.label ?? resolveColorToken(cid, ui.colorLabels).label
    return resolveHighlightColorLabel(cid, fallbackLabel, locale)
  }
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
    void loadCards().catch((error: unknown) => uiStore.showToast(error instanceof Error ? error.message : t('highlights.cards.loadFailedToast')))
  }, [loadCards, ui.refreshTick, uiStore, t])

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
      if (lm.inVocabBook === false) continue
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
    uiStore.showToast(t('highlights.cards.toasts.commentSaved'))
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
      uiStore.showToast(t('highlights.cards.toasts.commentUpdated'))
      await loadCards()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteCardComment = async (hlId: string, cmtId: string) => {
    try {
      await rsApi.deleteComment(hlId, cmtId)
      uiStore.showToast(t('highlights.cards.toasts.commentDeleted'))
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
      uiStore.showToast(t('highlights.cards.toasts.commentRestored'))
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
    uiStore.showToast(t('highlights.cards.toasts.tagsAdded', { tags: tags.map((tg) => `#${tg}`).join(' ') }))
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
      uiStore.showToast(t('highlights.cards.toasts.enterTagRequired'))
      return
    }
    setBusyAction(true)
    try {
      await rsApi.batchUpdateHighlights({ ids: selectedCardIds, addTags: tags })
      setBatchTagDraft('')
      await loadCards()
      uiStore.showToast(t('highlights.cards.toasts.batchTagsAdded', { count: selectedCardIds.length, tags: tags.map((tg) => `#${tg}`).join(' ') }))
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
      uiStore.showToast(t('highlights.cards.toasts.batchTagRemoved', { tag }))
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
      uiStore.showToast(t('highlights.cards.toasts.batchAppearanceUpdated', { count: selectedCardIds.length }))
    } finally {
      setBusyAction(false)
    }
  }

  const handleBatchPushSynapse = async () => {
    const chosen = highlights.filter((h) => selectedCardIds.includes(h.id))
    if (chosen.length === 0) return
    for (const h of chosen) {
      await rsApi.upsertSynapse({
        title: h.cardTitle || t('highlights.cards.batch.cardTitleFallback', { snippet: h.content.slice(0, 18) }),
        content: `“${h.content}”`,
        sourceTitle: h.sourceTitle,
        selected: true,
      })
    }
    uiStore.revealSynapseSmart()
    await onReloadOverview()
    uiStore.showToast(t('highlights.cards.toasts.batchStaged', { count: chosen.length }))
  }

  const handleBatchSendToChat = () => {
    const chosen = highlights.filter((h) => selectedCardIds.includes(h.id))
    if (chosen.length === 0) return
    const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('highlights.common.quoteFollowUpPrefix')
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
        label: t('highlights.cards.batch.composerBundleLabel', { count: chosen.length }),
        serializedBlock: assembled,
      },
      true,
    )
  }

  const handleBatchExportMarkdown = () => {
    const chosen = highlights.filter((h) => selectedCardIds.includes(h.id))
    if (chosen.length === 0) return
    const mdLines = [
      t('highlights.cards.exportMd.heading', { count: chosen.length }),
      '',
      ...chosen.flatMap((h, i) => {
        const colorName = resolveColorDisplayName(h.color)
        const tagsStr = (h.tags ?? []).map((tg) => `#${tg.replace(/^#+/, '')}`).join(' ')
        const metaLine = t('highlights.cards.exportMd.metaLine', {
          source: h.sourceTitle || h.filePath,
          style: resolveStyleText(h.style),
          color: colorName,
        })
        return [
          `## ${i + 1}. ${h.cardTitle || h.content.slice(0, 24)}`,
          `${metaLine}${tagsStr ? t('highlights.cards.exportMd.tagsSuffix', { tags: tagsStr }) : ''}`,
          '',
          `> ${h.content.replace(/\n/g, '\n> ')}`,
          '',
          ...(h.comments ?? []).map((c) => `- **${c.type === 'ai' ? t('highlights.cards.exportMd.aiCommentPrefix') : t('highlights.cards.exportMd.manualCommentPrefix')}**：${c.content}`),
          '',
        ]
      }),
    ].join('\n')
    const blob = new Blob([mdLines], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${t('highlights.cards.exportMd.filePrefix')}-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(t('highlights.cards.exportMd.exportedToast', { count: chosen.length }))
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
      uiStore.showToast(t('highlights.cards.toasts.batchDeleted', { count: res.removedCount }))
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
      uiStore.showToast(t('highlights.cards.toasts.cardDeleted'))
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
      uiStore.showToast(t('highlights.cards.toasts.obsidianPurged', { count: res.removedHighlights }))
      await loadCards()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyAction(false)
    }
  }

  const archivePickerList = allArchives.length > 0 ? allArchives : (overview?.recentArchives ?? [])

  const subViewSwitcher = (
    <div className="rs-segmented" role="tablist" aria-label={t('highlights.cards.subView.switcherAria')}>
      <button
        type="button"
        role="tab"
        aria-selected={subView === 'cards'}
        className="rs-segmented-item"
        data-active={subView === 'cards' ? 'true' : 'false'}
        aria-label={t('highlights.cards.subView.cardsLabel', { count: overview?.totalHighlights ?? highlights.length })}
        title={t('highlights.cards.subView.cardsTitle')}
        onClick={() => setSubView('cards')}
      >
        <RsBtnLabel
          mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
          iconStyle={ui.iconStyle}
          icon="highlights"
          label={t('highlights.cards.subView.cardsLabel', { count: overview?.totalHighlights ?? highlights.length })}
          size={12}
        />
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={subView === 'vocab'}
        className="rs-segmented-item"
        data-active={subView === 'vocab' ? 'true' : 'false'}
        aria-label={t('highlights.cards.subView.vocabAria')}
        title={t('highlights.cards.subView.vocabTitle')}
        onClick={() => {
          setFocusMarkId(null)
          setSubView('vocab')
        }}
      >
        <RsBtnLabel
          mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'}
          iconStyle={ui.iconStyle}
          icon="vocab"
          label={t('highlights.cards.subView.vocabLabel')}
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
                placeholder={t('highlights.cards.filters.searchPlaceholder')}
                style={{ flex: '1 1 200px', minWidth: 0, maxWidth: 290 }}
              />

              <ArchivePickerPopover
                ui={ui}
                archives={archivePickerList}
                value={ui.highlightArchiveFilter ?? ''}
                allowAll
                allLabel={t('highlights.cards.filters.allBooksLabel', { count: overview?.totalHighlights ?? highlights.length })}
                cardCounts={archiveCardCounts}
                ariaLabel={t('highlights.cards.filters.bookPickerAria')}
                maxTriggerWidth={240}
                onChange={(val) => {
                  setSingleBookSortOverride(null)
                  uiStore.navigateToBookHighlights(val || null)
                }}
              />

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <select
                  className="rs-input"
                  aria-label={t('highlights.cards.filters.sortAria')}
                  value={effectiveSortBy}
                  onChange={(e) => handleSelectHighlightSort(e.target.value as HighlightSortBy, effectiveSortOrder)}
                >
                  <option value="bookOrder">{t('highlights.cards.filters.sortBookOrder')}</option>
                  <option value="updated">{t('highlights.cards.filters.sortUpdated')}</option>
                  <option value="created">{t('highlights.cards.filters.sortCreated')}</option>
                  <option value="commentCount">{t('highlights.cards.filters.sortCommentCount')}</option>
                </select>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={effectiveSortOrder === 'asc' ? t('highlights.cards.filters.sortAscAria') : t('highlights.cards.filters.sortDescAria')}
                  title={
                    effectiveSortBy === 'bookOrder'
                      ? effectiveSortOrder === 'asc'
                        ? t('highlights.cards.filters.sortBookAscTitle')
                        : t('highlights.cards.filters.sortBookDescTitle')
                      : effectiveSortOrder === 'asc'
                        ? t('highlights.cards.filters.sortGenericAscTitle')
                        : t('highlights.cards.filters.sortGenericDescTitle')
                  }
                  onClick={() => handleSelectHighlightSort(effectiveSortBy, effectiveSortOrder === 'asc' ? 'desc' : 'asc')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={effectiveSortOrder === 'asc' ? 'arrowUp' : 'arrowDown'}
                    label={effectiveSortOrder === 'asc' ? t('highlights.cards.filters.sortAscLabel') : t('highlights.cards.filters.sortDescLabel')}
                    size={11.5}
                  />
                </button>
              </div>

              <div className="rs-segmented" role="group" aria-label={t('highlights.cards.filters.viewModeGroupAria')}>
                {(['card', 'list'] as const).map((mode) => {
                  const label = mode === 'card' ? t('highlights.cards.filters.viewCardLabel') : t('highlights.cards.filters.viewListLabel')
                  const viewTitle = mode === 'card' ? t('highlights.cards.filters.viewCardTitle') : t('highlights.cards.filters.viewListTitle')
                  return (
                    <button key={mode} type="button" className="rs-segmented-item" aria-label={viewTitle} title={viewTitle}
                      aria-pressed={ui.highlightViewMode === mode} data-active={ui.highlightViewMode === mode}
                      onClick={() => uiStore.setHighlightViewMode(mode)}>
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle}
                        icon={mode === 'card' ? 'layout' : 'listOrdered'} label={label} />
                    </button>
                  )
                })}
              </div>

              {ui.highlightViewMode === 'card' && (
                <div className="rs-segmented" role="group" aria-label={t('highlights.cards.filters.layoutGroupAria')}>
                  {(
                    [
                      ['grid', 'layoutGrid', t('highlights.cards.filters.layoutGridLabel'), t('highlights.cards.filters.layoutGridAria'), t('highlights.cards.filters.layoutGridTitle')],
                      ['masonry', 'columns', t('highlights.cards.filters.layoutMasonryLabel'), t('highlights.cards.filters.layoutMasonryAria'), t('highlights.cards.filters.layoutMasonryTitle')],
                    ] as const
                  ).map(([layoutKey, ic, lb, ariaLb, titleLb]) => {
                    const active = ui.highlightCardLayout === layoutKey
                    return (
                      <button
                        key={layoutKey}
                        type="button"
                        className="rs-segmented-item"
                        data-active={active ? 'true' : 'false'}
                        aria-pressed={active}
                        aria-label={ariaLb}
                        title={titleLb}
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
                aria-label={batchMode ? t('highlights.cards.filters.exitBatchLabel') : t('highlights.cards.filters.enterBatchLabel')}
                title={batchMode ? t('highlights.cards.filters.exitBatchTitle') : t('highlights.cards.filters.enterBatchTitle')}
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
                  label={batchMode ? t('highlights.cards.filters.exitBatchLabel') : t('highlights.cards.filters.enterBatchLabel')}
                  size={13}
                />
              </button>
            </div>

            <div className="rs-toolbar-row">
              {subViewSwitcher}

              <div className="rs-segmented">
                {(
                  [
                    ['all', 'layout', t('highlights.styles.all')],
                    ['highlight', 'highlighter', t('highlights.styles.highlight')],
                    ['underline', 'underline', t('highlights.styles.underline')],
                    ['wavy', 'wavy', t('highlights.styles.wavyFilter')],
                  ] as Array<[AnnotationStyle | 'all', RsIconName, string]>
                ).map(([st, ic, label]) => (
                  <button
                    key={st}
                    type="button"
                    className="rs-segmented-item"
                    data-active={styleFilter === st ? 'true' : 'false'}
                    aria-label={label}
                    title={t('highlights.cards.filters.styleFilterTitle', { label })}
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
              const swatchName = resolveColorDisplayName(colorFilter, activeSwatch?.label)
              activeAdvChips.push({
                key: 'color',
                label: t('highlights.cards.filters.colorChipLabel', { name: swatchName }),
                onClear: () => setColorFilter('all'),
              })
            }
            if (sourceFilter !== 'all') {
              const srcLabel =
                sourceFilter === 'native'
                  ? t('highlights.cards.filters.sourceNative')
                  : sourceFilter === 'dsh'
                    ? t('highlights.cards.filters.sourceDsh')
                    : sourceFilter === 'weread'
                      ? t('highlights.cards.filters.sourceWeRead')
                      : t('highlights.cards.filters.sourceObsidian')
              activeAdvChips.push({
                key: 'source',
                label: srcLabel,
                onClear: () => setSourceFilter('all'),
              })
            }
            if (featureFilter !== 'all') {
              const featLabel =
                featureFilter === 'doodle'
                  ? t('highlights.cards.filters.featureDoodle')
                  : featureFilter === 'withComment'
                    ? t('highlights.cards.filters.featureWithComment')
                    : featureFilter === 'noComment'
                      ? t('highlights.cards.filters.featureNoComment')
                      : t('highlights.cards.filters.featureRemoteDeleted')
              activeAdvChips.push({
                key: 'feature',
                label: featLabel,
                onClear: () => setFeatureFilter('all'),
              })
            }
            if (timeSpanFilter !== 'all') {
              const timeLabel =
                timeSpanFilter === 'today'
                  ? t('highlights.cards.filters.timeToday')
                  : timeSpanFilter === '7d'
                    ? t('highlights.cards.filters.time7d')
                    : t('highlights.cards.filters.time30d')
              activeAdvChips.push({
                key: 'time',
                label: timeLabel,
                onClear: () => setTimeSpanFilter('all'),
              })
            }
            return (
              <>
          <details className="rs-advanced-filters">
            <summary className="rs-btn rs-btn-secondary" aria-label={t('highlights.cards.filters.advSummaryAria')} title={t('highlights.cards.filters.advSummaryTitle')}>
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="layout"
                label={activeAdvChips.length > 0 ? t('highlights.cards.filters.advSummaryCountLabel', { count: activeAdvChips.length }) : t('highlights.cards.filters.advSummaryLabel')}
              />
            </summary>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('highlights.cards.filters.colorSectionLabel')}</span>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={colorFilter === 'all' ? 'true' : 'false'}
                aria-label={t('highlights.cards.filters.allColorsAria')}
                title={t('highlights.cards.filters.allColorsTitle')}
                onClick={() => setColorFilter('all')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label={t('highlights.cards.filters.allShort')} size={11.5} />
              </button>
              {paletteItems.map((item) => {
                const c = item.id
                const swatchName = resolveColorDisplayName(c, item.label)
                return (
                  <button
                    key={c}
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={colorFilter === c ? 'true' : 'false'}
                    aria-label={t('highlights.cards.filters.colorFilterAria', { name: swatchName })}
                    title={t('highlights.cards.filters.colorFilterAria', { name: swatchName })}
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
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('highlights.cards.filters.sourceSectionLabel')}</span>
              {(
                [
                  ['all', 'layout', t('highlights.cards.filters.sourceAll')],
                  ['native', 'reader', t('highlights.cards.filters.sourceNative')],
                  ['dsh', 'messageSquare', t('highlights.cards.filters.sourceDsh')],
                  ['weread', 'bookMarked', t('highlights.cards.filters.sourceWeRead')],
                  ...(importedObsidianCount > 0
                    ? ([['obsidian', 'link', t('highlights.cards.filters.sourceObsidianCount', { count: importedObsidianCount })]] as const)
                    : []),
                ] as const
              ).map(([src, ic, label]) => (
                <button
                  key={src}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={sourceFilter === src ? 'true' : 'false'}
                  aria-label={label}
                  title={t('highlights.cards.filters.sourceFilterTitle', { label })}
                  onClick={() => setSourceFilter(src)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('highlights.cards.filters.featureSectionLabel')}</span>
              {(
                [
                  ['all', 'layout', t('highlights.cards.filters.featureAll')],
                  ['doodle', 'crop', t('highlights.cards.filters.featureDoodle')],
                  ['withComment', 'messageSquare', t('highlights.cards.filters.featureWithComment')],
                  ['noComment', 'fileText', t('highlights.cards.filters.featureNoComment')],
                  ['remoteDeleted', 'archiveRestore', t('highlights.cards.filters.featureRemoteDeleted')],
                ] as Array<['all' | 'doodle' | 'withComment' | 'noComment' | 'remoteDeleted', RsIconName, string]>
              ).map(([fk, ic, lb]) => (
                <button
                  key={fk}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={featureFilter === fk ? 'true' : 'false'}
                  aria-label={t('highlights.cards.filters.featureFilterAria', { label: lb })}
                  title={t('highlights.cards.filters.featureFilterTitle', { label: lb })}
                  onClick={() => setFeatureFilter(fk)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}

              <select
                className="rs-input"
                aria-label={t('highlights.cards.filters.timeSpanAria')}
                value={timeSpanFilter}
                onChange={(e) => setTimeSpanFilter(e.target.value as typeof timeSpanFilter)}
                style={{ fontSize: 11.5, padding: '4px 8px' }}
              >
                <option value="all">{t('highlights.cards.filters.timeAll')}</option>
                <option value="today">{t('highlights.cards.filters.timeToday')}</option>
                <option value="7d">{t('highlights.cards.filters.time7d')}</option>
                <option value="30d">{t('highlights.cards.filters.time30d')}</option>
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
                      aria-label={t('highlights.cards.filters.purgeObsidianConfirmAria')}
                      title={t('highlights.cards.filters.purgeObsidianConfirmTitle')}
                      onClick={() => void handlePurgeObsidianCards()}
                      style={{ fontSize: 11.5, padding: '5px 10px' }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="check"
                        label={t('highlights.cards.filters.purgeObsidianConfirmLabel', { count: importedObsidianCount })}
                        size={12}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      disabled={busyAction}
                      aria-label={t('highlights.cards.filters.cancelPurgeAria')}
                      title={t('highlights.cards.filters.cancelPurgeAria')}
                      onClick={() => setConfirmPurgeObsidian(false)}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-outline"
                    aria-label={t('highlights.cards.filters.purgeObsidianAria')}
                    title={t('highlights.cards.filters.purgeObsidianTitle')}
                    onClick={() => setConfirmPurgeObsidian(true)}
                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="trash"
                      label={t('highlights.cards.filters.purgeObsidianLabel', { count: importedObsidianCount })}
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
              <span title={t('highlights.cards.filters.activeChipTitle', { label: chip.label })}>{chip.label}</span>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('highlights.cards.filters.clearChipAria', { label: chip.label })}
                title={t('highlights.cards.filters.clearChipAria', { label: chip.label })}
                onClick={chip.onClear}
              >
                <RsIcon mode={ui.iconStyle} name="close" size={12} />
              </button>
            </span>
          ))}
              </>
            )
          })()}

          <TagFilterSection ui={ui} name={t('highlights.cards.filters.tagFilterGroupName')} tags={allTagStats} activeTag={tagFilter} onChange={setTagFilter} />

          <button
            type="button"
            className="rs-btn rs-btn-pill"
            data-active={ui.showCardTimestamp ? 'true' : 'false'}
            aria-pressed={ui.showCardTimestamp}
            aria-label={ui.showCardTimestamp ? t('highlights.cards.filters.hideTimestampAria') : t('highlights.cards.filters.showTimestampAria')}
            title={t('highlights.cards.filters.timestampToggleTitle')}
            onClick={() => uiStore.setShowCardTimestamp(!ui.showCardTimestamp)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="clock"
              label={t('highlights.cards.filters.timestampToggleLabel')}
              size={11.5}
            />
          </button>

          <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
            {t('highlights.cards.filters.totalCardsCount', { count: highlights.length })}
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
                {t('highlights.cards.batch.selectedCount', { selected: selectedCardIds.length, total: highlights.length })}
              </span>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('highlights.cards.batch.selectAllLabel')}
                title={t('highlights.cards.batch.selectAllTitle')}
                onClick={() => setSelectedCardIds(highlights.map((h) => h.id))}
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('highlights.cards.batch.selectAllLabel')} size={11} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('highlights.cards.batch.invertLabel')}
                title={t('highlights.cards.batch.invertTitle')}
                onClick={() =>
                  setSelectedCardIds((prev) =>
                    highlights.filter((h) => !prev.includes(h.id)).map((h) => h.id),
                  )
                }
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="swap" label={t('highlights.cards.batch.invertLabel')} size={11} />
              </button>
              {selectedCardIds.length > 0 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('highlights.cards.batch.clearSelectionLabel')}
                  title={t('highlights.cards.batch.clearSelectionTitle')}
                  onClick={() => setSelectedCardIds([])}
                  style={{ padding: '3px 8px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('highlights.cards.batch.clearSelectionLabel')} size={11} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={selectedCardIds.length === 0}
                aria-label={t('highlights.cards.batch.organizeAria')}
                title={t('highlights.cards.batch.organizeTitle')}
                onClick={() => {
                  const picked = highlights.filter((h) => selectedCardIds.includes(h.id))
                  if (picked.length === 0) return
                  const cfg = normalizeNoteOrganizerSettings(ui.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS)
                  const mode = cfg.modes.find((m) => m.id === cfg.defaultModeId) ?? cfg.modes[0]
                  const doodleCount = picked.filter((h) => isWeReadDoodleHighlight(h)).length
                  const prompt = buildNoteOrganizeChatPrompt({
                    scope: 'selection',
                    highlightIds: picked.map((h) => h.id),
                    mode,
                    visualLayoutId: cfg.defaultVisualLayout,
                    doodleCount,
                    ocrReady: Boolean(ui.noteOrganizerEnv?.ocrReady),
                  })
                  onInsertToComposer(
                    {
                      id: `organize-selection:${Date.now()}`,
                      label: t('highlights.cards.batch.organizeComposerLabel', { count: picked.length }),
                      serializedBlock: prompt,
                    },
                    true,
                  )
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="wand" label={t('highlights.cards.batch.organizeLabel')} size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0 || busyAction}
                aria-label={t('highlights.cards.batch.pushStagingLabel')}
                title={t('highlights.cards.batch.pushStagingTitle')}
                onClick={() => void handleBatchPushSynapse()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label={t('highlights.cards.batch.pushStagingLabel')} size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0}
                aria-label={t('highlights.cards.batch.sendToChatLabel')}
                title={t('highlights.cards.batch.sendToChatTitle')}
                onClick={handleBatchSendToChat}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('highlights.cards.batch.sendToChatLabel')} size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={selectedCardIds.length === 0}
                aria-label={t('highlights.cards.batch.exportMdLabel')}
                title={t('highlights.cards.batch.exportMdTitle')}
                onClick={handleBatchExportMarkdown}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label={t('highlights.cards.batch.exportMdLabel')} size={11.5} />
              </button>
              {canDeleteInDsh &&
                (confirmBatchDelete ? (
                  <>
                    <button
                      type="button"
                      className="rs-btn rs-btn-danger-solid"
                      disabled={selectedCardIds.length === 0 || busyAction}
                      aria-label={t('highlights.cards.batch.confirmDeleteAria', { count: selectedCardIds.length })}
                      title={t('highlights.cards.batch.confirmDeleteTitle')}
                      onClick={() => void handleBatchDelete()}
                      style={{ fontSize: 11.5, padding: '4px 9px' }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="check"
                        label={t('highlights.cards.batch.confirmDeleteLabel', { count: selectedCardIds.length })}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('highlights.cards.batch.cancelDeleteAria')}
                      title={t('highlights.cards.batch.cancelDeleteAria')}
                      onClick={() => setConfirmBatchDelete(false)}
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-outline"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    aria-label={t('highlights.cards.batch.deleteLabel')}
                    title={t('highlights.cards.batch.deleteTitle')}
                    onClick={() => setConfirmBatchDelete(true)}
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('highlights.cards.batch.deleteLabel')} size={11.5} />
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
                placeholder={t('highlights.cards.batch.tagPlaceholder')}
                style={{ width: 185, fontSize: 12, padding: '4px 8px' }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={selectedCardIds.length === 0 || !batchTagDraft.trim() || busyAction}
                aria-label={t('highlights.cards.batch.addTagsAria')}
                title={t('highlights.cards.batch.addTagsTitle')}
                onClick={() => void handleBatchAddTags()}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={t('highlights.cards.batch.addTagsLabel')} size={11.5} />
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
                  <option value="">{t('highlights.cards.batch.removeTagPlaceholder')}</option>
                  {selectedCardTags.map((tg) => (
                    <option key={tg} value={tg}>
                      {t('highlights.cards.batch.removeTagOption', { tag: tg })}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('highlights.cards.batch.recolorPrefix')}</span>
                {paletteItems.map((item) => {
                  const swatchName = resolveColorDisplayName(item.id, item.label)
                  return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    aria-label={t('highlights.cards.batch.recolorAria', { label: swatchName })}
                    title={t('highlights.cards.batch.recolorAria', { label: swatchName })}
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
                  )
                })}
              </div>

              <div className="rs-segmented" style={{ padding: 2 }}>
                {(
                  [
                    ['highlight', 'highlighter', t('highlights.styles.highlight')],
                    ['underline', 'underline', t('highlights.styles.underlineShort')],
                    ['wavy', 'wavy', t('highlights.styles.wavyShort')],
                  ] as Array<[AnnotationStyle, RsIconName, string]>
                ).map(([st, ic, label]) => (
                  <button
                    key={st}
                    type="button"
                    className="rs-segmented-item"
                    disabled={selectedCardIds.length === 0 || busyAction}
                    aria-label={t('highlights.cards.batch.restyleAria', { label })}
                    title={t('highlights.cards.batch.restyleTitle', { label })}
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
          const colorDisplayName = resolveColorDisplayName(h.color)
          const cardImageSrc = resolveHighlightImageSrc(h)
          const isDoodleCard = isWeReadDoodleHighlight(h)
          const longQuote = h.content.length > (isDoodleCard ? 96 : 240)
          const quoteExpanded = Boolean(expandedQuoteIds[h.id])
          const sourceBadge =
            h.sourceKind === 'dsh' || h.filePath?.startsWith('dsh-session://')
              ? t('highlights.cards.item.sourceDsh')
              : h.sourceKind === 'weread'
                ? isDoodleCard
                  ? t('highlights.cards.item.sourceWeReadDoodle')
                  : t('highlights.cards.item.sourceWeRead')
                : h.sourceKind === 'obsidian'
                  ? t('highlights.cards.item.sourceObsidian')
                  : h.sourceKind === 'web'
                    ? t('highlights.cards.item.sourceWeb')
                    : h.sourceKind === 'marginnote'
                      ? 'MarginNote'
                      : null
          const docLabel = String(h.sourceTitle || h.filePath || t('highlights.common.untitledDoc')).split('/').pop() || t('highlights.common.untitledDoc')
          const isCardSelected = selectedCardIds.includes(h.id)
          const cleanTags = Array.from(
            new Set((h.tags ?? []).map((tg) => tg.replace(/^#+/, '').trim()).filter(Boolean)),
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
                  aria-label={t('highlights.cards.item.quoteCardAria')}
                  title={t('highlights.common.quoteTitle')}
                  onClick={() => {
                    const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('highlights.common.quoteFollowUpPrefix')
                    const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                    onInsertToComposer({
                      id: `hl:${h.id}`,
                      label: t('highlights.cards.item.quoteComposerLabel', { snippet: (h.cardTitle || h.content).slice(0, 14) }),
                      serializedBlock: `<readingspace-card id="${h.id}" title="${h.cardTitle || ''}" source="${h.sourceTitle || h.filePath}">\n“${h.content}”\n</readingspace-card>${suffix}`,
                    })
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="quote"
                    label={t('highlights.common.quoteLabel')}
                    size={11.5}
                  />
                </button>
              )
              const renderStagingBtn = (slotClass: string) => (
                <button
                  type="button"
                  className={`rs-btn rs-btn-ghost ${slotClass}`}
                  aria-label={t('highlights.common.addToStaging')}
                  title={t('highlights.common.addToStaging')}
                  onClick={() => {
                    void rsApi
                      .upsertSynapse({
                        title: h.cardTitle || t('highlights.cards.batch.cardTitleFallback', { snippet: h.content.slice(0, 18) }),
                        content: `“${h.content}”`,
                        sourceTitle: h.sourceTitle,
                        selected: true,
                      })
                      .then(() => {
                        uiStore.revealSynapseSmart()
                        uiStore.showToast(t('highlights.common.addedToStagingToast'))
                        void onReloadOverview()
                      })
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="synapse"
                    label={t('highlights.common.addToStaging')}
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
                        {resolveStyleText(h.style)} · {colorDisplayName}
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
                    {/* i18n-ignore: legacy WeRead remote-deleted tag marker */}
                    {(Boolean(h.meta?.wereadRemoteDeletedAt) || cleanTags.includes('远端已删')) && (
                      <span
                        title={t('highlights.cards.item.remoteDeletedTitle')}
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
                        {t('highlights.cards.item.remoteDeletedBadge')}
                      </span>
                    )}
                  </div>
                    <a href="#" className="rs-highlight-origin"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        uiStore.navigateToReader(h.archiveId || h.filePath, h.content)
                      }}
                      title={t('highlights.cards.item.jumpOriginTitle', { title: docLabel })}
                      style={{
                        color: 'var(--rs-ink-3)',
                        cursor: 'pointer',
                        minWidth: 0,
                      }}
                    >
                      {t('highlights.common.bookTitle', { title: docLabel })}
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
                        {formatDate(displayTs, {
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
                    aria-label={t('highlights.cards.detail.regionAria')}
                    onClick={(e) => e.stopPropagation()}
                    style={{ marginBottom: 8, marginTop: 0 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ color: 'var(--rs-ink-1)', fontSize: 11.5 }}>{t('highlights.cards.detail.heading')}</strong>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('highlights.cards.detail.closeAria')}
                        title={t('common.action.close')}
                        onClick={() => setDetailCardId(null)}
                        style={{ padding: '2px 4px' }}
                      >
                        <RsIcon name="close" mode={ui.iconStyle} size={11} />
                      </button>
                    </div>
                    <div className="rs-meta-kv-grid">
                      <div><strong>{t('highlights.cards.detail.fieldSource')}</strong>{t('highlights.common.bookTitle', { title: docLabel })}</div>
                      <div>
                        <strong>{t('highlights.cards.detail.fieldLocation')}</strong>
                        {h.meta?.chapterTitle || (h.pageNumber ? t('highlights.cards.detail.pageNumber', { page: h.pageNumber }) : t('highlights.cards.detail.bodyFallback'))}
                        {(() => {
                          const chapter = h.meta?.chapterIndex ?? h.meta?.chapterIdx
                          const chapterText = chapter !== undefined && Number.isSafeInteger(chapter) && chapter >= 0 && chapter < 9_998
                            ? t('highlights.cards.detail.chapterIndex', { index: chapter }) : ''
                          const off = resolveHighlightInChapterOffset(h)
                          const rangeText = h.meta?.wereadRange
                            ? t('highlights.cards.detail.wereadRange', { range: h.meta.wereadRange })
                            : off !== undefined
                              ? t('highlights.cards.detail.charOffset', { offset: off })
                              : ''
                          const location = [chapterText, rangeText].filter(Boolean).join(' · ')
                          return location ? t('highlights.cards.detail.locationParens', { location }) : ''
                        })()}
                      </div>
                      {h.meta?.remoteCreatedAt ? (
                        <div>
                          <strong>{t('highlights.cards.detail.fieldRemoteCreated')}</strong>
                          {formatDate(h.meta.remoteCreatedAt, { dateStyle: 'short', timeStyle: 'medium', hour12: false })}
                        </div>
                      ) : null}
                      {h.meta?.remoteUpdatedAt && h.meta.remoteUpdatedAt !== h.meta.remoteCreatedAt ? (
                        <div>
                          <strong>{t('highlights.cards.detail.fieldRemoteUpdated')}</strong>
                          {formatDate(h.meta.remoteUpdatedAt, { dateStyle: 'short', timeStyle: 'medium', hour12: false })}
                        </div>
                      ) : null}
                      <div>
                        <strong>{t('highlights.cards.detail.fieldLocalCreated')}</strong>
                        {h.created ? formatDate(h.created, { dateStyle: 'short', timeStyle: 'medium', hour12: false }) : '—'}
                      </div>
                      <div>
                        <strong>{t('highlights.cards.detail.fieldLastUpdated')}</strong>
                        {h.updated ? formatDate(h.updated, { dateStyle: 'short', timeStyle: 'medium', hour12: false }) : '—'}
                      </div>
                      <div>
                        <strong>{t('highlights.cards.detail.fieldMindLink')}</strong>
                        {linkedMindNode ? t('highlights.cards.detail.mindLinked', { title: linkedMindNode.mindMapTitle }) : t('highlights.cards.detail.mindUnlinked')}
                      </div>
                      <div>
                        <strong>{t('highlights.cards.detail.fieldTodoFlashcard')}</strong>
                        {linkedQuickNote
                          ? (linkedQuickNote.kind === 'todo' ? t('highlights.cards.detail.linkedTodo') : t('highlights.cards.detail.linkedSpark'))
                          : t('highlights.cards.detail.unlinkedTodo')}
                        {' · '}
                        {linkedFlashcard ? t('highlights.cards.detail.linkedFlashcard') : t('highlights.cards.detail.unlinkedFlashcard')}
                      </div>
                      {h.sourceKind === 'weread' && (
                        <div>
                          <strong>{t('highlights.cards.detail.fieldSyncStatus')}</strong>
                          {h.meta?.wereadRemoteDeletedAt
                            ? t('highlights.cards.detail.syncRemoteDeleted')
                            : origStyleDiff
                              ? t('highlights.cards.detail.syncLocalStyleOverride')
                              : t('highlights.cards.detail.syncMatched')}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px dashed var(--rs-border)' }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={t('highlights.cards.detail.jumpReaderAria')}
                        title={t('highlights.cards.detail.jumpReaderTitle')}
                        onClick={() => uiStore.navigateToReader(h.archiveId || h.filePath, h.content)}
                        style={{ fontSize: 10.5, padding: '2px 8px' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('highlights.cards.detail.jumpReaderLabel')} size={10.5} />
                      </button>
                      {origStyleDiff && canDeleteInDsh && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={t('highlights.cards.detail.restoreWeReadStyleAria')}
                          title={t('highlights.cards.detail.restoreWeReadStyleTitle')}
                          onClick={async () => {
                            if (!h.meta?.wereadStyle) return
                            await rsApi.batchUpdateHighlights({
                              ids: [h.id],
                              restoreWeReadStyle: true,
                            })
                            await loadCards()
                            uiStore.showToast(t('highlights.cards.toasts.wereadStyleRestored'))
                          }}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('highlights.cards.detail.restoreWeReadStyleLabel')} size={10.5} />
                        </button>
                      )}
                      {linkedMindNode && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={t('highlights.cards.detail.jumpMindAria')}
                          title={t('highlights.cards.detail.jumpMindTitle', { title: linkedMindNode.mindMapTitle })}
                          onClick={() => uiStore.navigateToMindMap(linkedMindNode.mindMapId, linkedMindNode.nodeId)}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('highlights.cards.detail.jumpMindLabel')} size={10.5} />
                        </button>
                      )}
                      {linkedQuickNote && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={t('highlights.cards.detail.jumpQuickNoteAria')}
                          title={linkedQuickNote.kind === 'todo'
                            ? t('highlights.cards.detail.jumpTodoTitle', { title: linkedQuickNote.title || '' })
                            : t('highlights.cards.detail.jumpSparkTitle', { title: linkedQuickNote.title || '' })}
                          onClick={() => uiStore.navigateToQuickNote(linkedQuickNote.clientNoteId, linkedQuickNote.kind)}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('highlights.cards.detail.jumpQuickNoteLabel')} size={10.5} />
                        </button>
                      )}
                      {linkedFlashcard && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={t('highlights.cards.detail.jumpFlashcardAria')}
                          title={t('highlights.cards.detail.jumpFlashcardTitle', { term: linkedFlashcard.term })}
                          onClick={() => {
                            setFocusMarkId(linkedFlashcard.id)
                            setSubView('vocab')
                          }}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="vocab" label={t('highlights.cards.detail.jumpFlashcardLabel')} size={10.5} />
                        </button>
                      )}
                      {parentArchive?.wereadMeta?.readerUrl && (
                        <a
                          className="rs-btn rs-btn-pill"
                          href={parentArchive.wereadMeta.readerUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={t('highlights.cards.detail.openWeReadWebAria')}
                          title={t('highlights.cards.detail.openWeReadWebTitle')}
                          style={{ fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('highlights.cards.detail.openWeReadWebLabel')} size={10.5} />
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
                    <button type="button" className="rs-highlight-image" aria-label={batchMode ? t('highlights.cards.item.selectCardAria') : t('highlights.cards.item.viewOriginalImage')}
                      onClick={(e) => {
                        if (batchMode) return
                        e.stopPropagation()
                        setLightboxPreview({
                          src: cardImageSrc,
                          title: isDoodleCard
                            ? t('highlights.cards.item.doodlePreviewTitle', { title: docLabel })
                            : t('highlights.cards.item.cropPreviewTitle', { title: docLabel }),
                          subtitle: h.meta?.chapterTitle,
                          onJumpReader: () => uiStore.navigateToReader(h.archiveId || h.filePath, h.content),
                        })
                      }}
                      title={t('highlights.cards.item.clickToZoomImageTitle')}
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
                        alt={isDoodleCard ? t('highlights.cards.item.doodleAlt') : t('highlights.cards.item.cropAlt')}
                        loading="lazy"
                        style={{
                          width: '100%',
                          objectFit: 'contain',
                          display: 'block',
                        }}
                      />
                      {!batchMode && <span className="rs-highlight-image-label">
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomIn" label={t('highlights.cards.item.viewOriginalImage')} />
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
                    aria-label={quoteExpanded ? t('highlights.cards.item.collapseQuote') : t('highlights.cards.item.expandQuote')} title={quoteExpanded ? t('highlights.cards.item.collapseQuote') : t('highlights.cards.item.expandQuote')}
                    onClick={(event) => {
                      event.stopPropagation()
                      setExpandedQuoteIds((previous) => ({ ...previous, [h.id]: !quoteExpanded }))
                    }}>
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle}
                      icon={quoteExpanded ? 'chevronUp' : 'chevronDown'} label={quoteExpanded ? t('highlights.cards.item.collapseQuote') : t('highlights.cards.item.expandQuote')} />
                  </button>
                )}

                {(h.images ?? []).length > 0 && !batchMode && (
                  <div style={{ marginTop: 6, marginBottom: 6 }}>
                    <MediaAttachmentStrip
                      images={h.images}
                      title={t('highlights.cards.item.cardAttachmentsTitle', { title: docLabel })}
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
                      {paletteItems.map((p) => {
                        const swatchName = resolveColorDisplayName(p.id, p.label)
                        return (
                        <button
                          key={p.id}
                          type="button"
                          aria-label={swatchName}
                          title={swatchName}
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
                          {ui.buttonDisplayMode !== 'icon' && <span>{swatchName}</span>}
                        </button>
                        )
                      })}
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <div className="rs-segmented" style={{ padding: 2 }}>
                        {(
                          [
                            ['highlight', 'highlighter', t('highlights.styles.highlight')],
                            ['underline', 'underline', t('highlights.styles.underlineShort')],
                            ['wavy', 'wavy', t('highlights.styles.wavyShort')],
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
                        aria-label={t('highlights.cards.item.closeRestyleAria')}
                        title={t('common.action.close')}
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
                        c.type === 'fusion'
                          ? t('highlights.cards.comments.typeFusion')
                          : c.type === 'ai'
                            ? t('highlights.cards.comments.typeAi')
                            : t('highlights.cards.comments.typeManual')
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
                                  title={t('highlights.cards.comments.previewAttachmentsTitle')}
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
                                  label={t('highlights.common.attachImageShort')}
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
                                    aria-label={t('highlights.cards.comments.cancelEditAria')}
                                    title={t('highlights.cards.comments.cancelEditTitle')}
                                    onClick={() => setEditingCardComment(null)}
                                    style={{ padding: '2px 8px', fontSize: 11 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-primary"
                                    aria-label={t('highlights.cards.comments.saveEditAria')}
                                    title={t('highlights.cards.comments.saveEditAria')}
                                    onClick={() => void handleUpdateCardComment()}
                                    style={{ padding: '2px 9px', fontSize: 11 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={11} />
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
                                      {t('highlights.cards.comments.localEditedBadge')}
                                    </span>
                                  )}
                                </span>
                                {canDeleteInDsh && !batchMode && (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                    {c.localEdited && c.wereadOriginalContent && (
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-ghost"
                                        aria-label={t('highlights.cards.comments.compareOriginalAria')}
                                        title={t('highlights.cards.comments.compareOriginalTitle')}
                                        onClick={() =>
                                          setExpandedOrigCommentIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                                        }
                                        style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-accent)' }}
                                      >
                                        <RsBtnLabel
                                          mode={ui.buttonDisplayMode}
                                          iconStyle={ui.iconStyle}
                                          icon="eye"
                                          label={t('highlights.cards.comments.compareOriginalLabel')}
                                          size={10.5}
                                        />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-ghost"
                                      aria-label={t('highlights.cards.comments.editAria')}
                                      title={t('highlights.cards.comments.editAria')}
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
                                        label={t('common.action.edit')}
                                        size={10.5}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-ghost"
                                      aria-label={t('highlights.cards.comments.deleteAria')}
                                      title={t('highlights.cards.comments.deleteAria')}
                                      onClick={() => void handleDeleteCardComment(h.id, c.id)}
                                      style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-ink-3)' }}
                                    >
                                      <RsBtnLabel
                                        mode={ui.buttonDisplayMode}
                                        iconStyle={ui.iconStyle}
                                        icon="trash"
                                        label={t('common.action.delete')}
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
                                  title={t('highlights.cards.comments.attachmentsTitle', { title: docLabel })}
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
                                    <strong style={{ color: 'var(--rs-ink-2)' }}>{t('highlights.cards.comments.originalWeReadHeading')}</strong>
                                    {c.wereadOriginalContent}
                                  </div>
                                  {canDeleteInDsh && (
                                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-pill"
                                        aria-label={t('highlights.cards.comments.restoreOriginalAria')}
                                        title={t('highlights.cards.comments.restoreOriginalTitle')}
                                        onClick={() => void handleRestoreCardComment(h.id, c.id)}
                                        style={{ padding: '2px 8px', fontSize: 10.5 }}
                                      >
                                        <RsBtnLabel
                                          mode={ui.buttonDisplayMode}
                                          iconStyle={ui.iconStyle}
                                          icon="undo"
                                          label={t('highlights.cards.comments.restoreOriginalLabel')}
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
                        placeholder={t('highlights.cards.comments.inputPlaceholder')}
                        style={{ flex: 1, minWidth: 0 }}
                      />
                      <MediaUploadButton
                        compact
                        buttonDisplayMode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        label={t('highlights.common.attachImageShort')}
                        onUploaded={(urls) => setCommentImages((prev) => [...prev, ...urls])}
                        onError={(msg) => uiStore.showToast(msg)}
                      />
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        disabled={!commentDraft.trim() && commentImages.length === 0}
                        aria-label={t('highlights.cards.comments.saveNoteAria')}
                        title={t('highlights.cards.comments.saveNoteAria')}
                        onClick={() => void handleSaveComment(h.id)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={12} />
                      </button>
                    </div>
                    {commentImages.length > 0 && (
                      <MediaAttachmentStrip
                        images={commentImages}
                        title={t('highlights.cards.comments.pendingAttachmentsTitle')}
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
                        {t('highlights.cards.cardTags.panelHeading', { count: cleanTags.length })}
                      </span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('highlights.cards.cardTags.closePanelAria')}
                        title={t('common.action.close')}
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
                              aria-label={t('highlights.cards.cardTags.filterByTagAria', { tag })}
                              aria-pressed={tagFilter === tag}
                              title={t('highlights.cards.cardTags.filterByTagAria', { tag })}
                              onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag}`} size={10.5} />
                            </button>
                            {canDeleteInDsh && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('highlights.cards.cardTags.removeTagAria', { tag })}
                                title={t('highlights.cards.cardTags.removeTagAria', { tag })}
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
                          placeholder={t('highlights.cards.cardTags.inputPlaceholder')}
                          autoFocus
                          style={{ flex: 1, minWidth: 0, fontSize: 11.5, padding: '3px 7px' }}
                        />
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          aria-label={t('highlights.cards.cardTags.confirmAddAria')}
                          title={t('highlights.cards.cardTags.confirmAddAria')}
                          onClick={() => void handleAddSingleCardTags(h.id)}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('common.action.add')} size={11} />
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
                        aria-label={t('highlights.cards.cardTags.filterByTagAria', { tag })}
                        aria-pressed={tagFilter === tag}
                        title={t('highlights.cards.cardTags.filterByTagAria', { tag })}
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
                  aria-label={t('highlights.cards.actions.addCommentAria')}
                  title={t('highlights.cards.actions.addCommentAria')}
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
                    label={t('highlights.cards.actions.commentShort')}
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
                  <summary className="rs-btn rs-btn-ghost" aria-label={t('highlights.common.moreActions')} title={t('highlights.common.moreActions')}>
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label={t('highlights.common.moreShort')} size={11.5} />
                  </summary>
                  <div className="rs-highlight-more-items">
                    {renderQuoteBtn('rs-hl-overflow-quote')}
                    {renderStagingBtn('rs-hl-overflow-staging')}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.cards.actions.aiOrganizeAria')}
                      title={t('highlights.cards.actions.aiOrganizeTitle')}
                      onClick={(e) => {
                        e.stopPropagation()
                        closeContainingDetails(e.currentTarget)
                        const cfg = normalizeNoteOrganizerSettings(ui.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS)
                        const preferredMode = isWeReadDoodleHighlight(h)
                          ? cfg.modes.find((m) => m.id === 'clean-and-enrich') ??
                            cfg.modes.find((m) => m.id === cfg.defaultModeId) ??
                            cfg.modes[0]
                          : cfg.modes.find((m) => m.id === cfg.defaultModeId) ?? cfg.modes[0]
                        const prompt = buildNoteOrganizeChatPrompt({
                          scope: 'selection',
                          highlightIds: [h.id],
                          mode: preferredMode,
                          visualLayoutId: cfg.defaultVisualLayout,
                          doodleCount: isWeReadDoodleHighlight(h) ? 1 : 0,
                          ocrReady: Boolean(ui.noteOrganizerEnv?.ocrReady),
                        })
                        onInsertToComposer(
                          {
                            id: `organize-card:${h.id}`,
                            label: t('highlights.cards.actions.organizeCardComposerLabel', { snippet: (h.cardTitle || h.sourceTitle || t('highlights.cards.actions.organizeCardFallback')).slice(0, 14) }),
                            serializedBlock: prompt,
                          },
                          true,
                        )
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="wand"
                        label={isWeReadDoodleHighlight(h) ? t('highlights.cards.actions.ocrEnrichLabel') : t('highlights.cards.batch.organizeLabel')}
                        size={11.5}
                      />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={cleanTags.length > 0 ? t('highlights.cards.actions.manageTagsAria', { count: cleanTags.length }) : t('highlights.cards.actions.addTagLabel')}
                      title={t('highlights.cards.actions.tagsTitle')}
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
                        label={cleanTags.length > 0 ? t('highlights.cards.actions.tagsWithCount', { count: cleanTags.length }) : t('highlights.cards.actions.addTagLabel')}
                        size={11.5}
                      />
                    </button>

                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('highlights.cards.actions.restyleAria')}
                        title={t('highlights.cards.actions.restyleTitle')}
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
                          label={t('highlights.cards.actions.restyleLabel')}
                          size={11.5}
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.cards.actions.addToMindAria')}
                      title={t('highlights.cards.actions.addToMindTitle')}
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap, alreadyAttached, nodeId }) => {
                          uiStore.revealMindMapSmart(mindMap.id, nodeId)
                          uiStore.showToast(
                            alreadyAttached
                              ? t('highlights.cards.toasts.mindAlreadyAttached', { title: mindMap.title })
                              : t('highlights.cards.toasts.mindAttached', { title: mindMap.title }),
                          )
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="mind"
                        label={t('highlights.cards.actions.addToMindLabel')}
                        size={11.5}
                      />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.common.attachToMindNodeAria')}
                      title={t('highlights.common.attachToMindNodeTitle')}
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
                        label={t('highlights.common.attachToMindNodeLabel')}
                        size={11.5}
                      />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.common.transferAria')}
                      title={t('highlights.cards.actions.transferCardTitle')}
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
                        label={t('highlights.common.transferToSpaceLabel')}
                        size={11.5}
                      />
                    </button>

                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('highlights.cards.actions.addCardImageAria')}
                        title={t('highlights.cards.actions.addCardImageTitle')}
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
                          label={t('highlights.cards.actions.addCardImageLabel')}
                          size={11.5}
                        />
                      </button>
                    )}

                    {canDeleteInDsh && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('highlights.cards.actions.enrollFlashcardAria')}
                        title={t('highlights.cards.actions.enrollFlashcardTitle')}
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          void rsApi.enrollHighlightAsFlashcard(h.id).then((res) => {
                            uiStore.bumpRefresh()
                            uiStore.showToast(
                              res.alreadyExists
                                ? t('highlights.cards.toasts.flashcardAlreadyExists')
                                : t('highlights.cards.toasts.flashcardEnrolled'),
                            )
                            void onReloadOverview()
                          })
                        }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="vocab"
                          label={t('highlights.cards.actions.enrollFlashcardLabel')}
                          size={11.5}
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.cards.actions.speakAria')}
                      title={t('highlights.cards.actions.speakTitle')}
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        uiStore.playTrackNow({
                          id: `hl-audio:${h.id}`,
                          title: t('highlights.cards.actions.speakTrackTitle', { snippet: (h.cardTitle || h.content).slice(0, 14) }),
                          sourceTitle: h.sourceTitle || docLabel,
                          archiveId: h.archiveId,
                          text: h.content,
                        })
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('highlights.cards.actions.speakLabel')} size={11.5} />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.cards.actions.copyQuoteAria')}
                      title={t('highlights.cards.actions.copyQuoteTitle')}
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        void navigator.clipboard?.writeText(h.content)
                        uiStore.showToast(t('highlights.cards.toasts.quoteCopied'))
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('common.action.copy')} size={11.5} />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      data-active={detailCardId === h.id ? 'true' : 'false'}
                      aria-label={t('highlights.cards.actions.detailsAria')}
                      title={t('highlights.cards.actions.detailsTitle')}
                      onClick={(e) => {
                        e.stopPropagation()
                        closeContainingDetails(e.currentTarget)
                        setDetailCardId((prev) => (prev === h.id ? null : h.id))
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="info" label={t('highlights.cards.actions.detailsLabel')} size={11.5} />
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
                              aria-label={t('highlights.cards.actions.confirmDeleteCardAria')}
                              title={t('highlights.cards.actions.confirmDeleteCardTitle')}
                              onClick={() => void handleDeleteCard(h.id)}
                              style={{ flex: 1, fontSize: 11, padding: '3px 7px', whiteSpace: 'nowrap' }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('highlights.common.confirmDelete')} size={11} />
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              disabled={busyAction}
                              aria-label={t('highlights.common.cancelDelete')}
                              title={t('highlights.common.cancelDelete')}
                              onClick={() => setConfirmDeleteId(null)}
                              style={{ fontSize: 11, padding: '3px 7px', whiteSpace: 'nowrap' }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('highlights.cards.actions.deleteCardAria')}
                            onClick={() => setConfirmDeleteId(h.id)}
                            title={t('highlights.cards.actions.deleteCardTitle')}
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
                              label={t('common.action.delete')}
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
            uiStore.showToast(t('highlights.cards.toasts.imagesAdded', { count: uploaded.length }))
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
  const { t } = useI18n()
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
    const textVal = stagingInput.trim() || t('highlights.staging.imageOnlyBody')
    const res = await rsApi.upsertSynapse({
      title: stagingInput.trim().slice(0, 24) || t('highlights.staging.imageOnlyTitle'),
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
      uiStore.showToast(t('highlights.staging.copiedToast'))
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
    const nextBody = editItemContent.trim() || t('highlights.staging.imageOnlyBody')
    const res = await rsApi.upsertSynapse({
      id: editingItemId,
      title: editItemTitle.trim() || nextBody.slice(0, 24),
      content: nextBody,
      images: editItemImages,
    })
    setStaging(res.synapsePrompts)
    setEditingItemId(null)
    uiStore.showToast(t('highlights.staging.updatedToast'))
  }

  const handleToggleSortByTime = async () => {
    const nextOrder = sortOrder === 'desc' ? 'asc' : 'desc'
    setSortOrder(nextOrder)
    const res = await rsApi.sortSynapseByTime(nextOrder)
    setStaging(res.synapsePrompts)
    uiStore.showToast(nextOrder === 'desc' ? t('highlights.staging.sortedDescToast') : t('highlights.staging.sortedAscToast'))
  }

  const handleMergeChecked = async () => {
    if (checkedIds.length < 2) {
      uiStore.showToast(t('highlights.staging.mergeMinToast'))
      return
    }
    const res = await rsApi.mergeSynapse(checkedIds)
    setStaging(res.synapsePrompts)
    setCheckedIds([])
    setMultiSelectMode(false)
    await onReloadOverview()
    uiStore.showToast(t('highlights.staging.mergedToast', { count: checkedIds.length }))
  }

  const handleBatchDeleteChecked = async () => {
    if (checkedIds.length === 0) return
    const res = await rsApi.batchDeleteSynapse(checkedIds)
    setStaging(res.synapsePrompts)
    setCheckedIds([])
    setMultiSelectMode(false)
    await onReloadOverview()
    uiStore.showToast(t('highlights.staging.batchDeletedToast', { count: checkedIds.length }))
  }

  const handleClearAll = async () => {
    const res = await rsApi.batchDeleteSynapse()
    setStaging(res.synapsePrompts)
    setCheckedIds([])
    setConfirmClearAll(false)
    await onReloadOverview()
    uiStore.showToast(t('highlights.staging.clearedToast'))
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
    uiStore.showToast(
      kind === 'todo'
        ? removeSource
          ? t('highlights.staging.convertedTodoMovedToast', { count: res.createdNotes.length })
          : t('highlights.staging.convertedTodoKeptToast', { count: res.createdNotes.length })
        : removeSource
          ? t('highlights.staging.convertedNoteMovedToast', { count: res.createdNotes.length })
          : t('highlights.staging.convertedNoteKeptToast', { count: res.createdNotes.length }),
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
      uiStore.showToast(t('highlights.staging.composeEmptyToast'))
      return
    }
    if (itemsToCompose.length === 1 && !customInstruction.trim()) {
      handleSendSingleItem(itemsToCompose[0])
      return
    }
    const assembled = [
      '<readingspace-notes-bundle>',
      ...itemsToCompose.map((item, idx) => `${t('highlights.staging.bundleSnippetPrefix', { index: idx + 1 })} ${item.title}\n${item.content}`),
      '</readingspace-notes-bundle>',
      ...(customInstruction.trim() ? ['', customInstruction.trim()] : []),
    ].join('\n\n')

    onInsertToComposer(
      {
        id: `notes-bundle:${Date.now()}`,
        label: t('highlights.staging.bundleComposerLabel', { count: itemsToCompose.length }),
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
    return fromBody || t('highlights.staging.defaultItemTitle')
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
              placeholder={t('highlights.staging.editTitlePlaceholder')}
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
                title={t('highlights.staging.editImagesTitle')}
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
                label={t('highlights.common.attachImageShort')}
                onUploaded={(urls) => setEditItemImages((prev) => [...prev, ...urls])}
                onError={(msg) => uiStore.showToast(msg)}
              />
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('highlights.cards.comments.cancelEditTitle')}
                  title={t('highlights.cards.comments.cancelEditTitle')}
                  onClick={() => setEditingItemId(null)}
                  style={{ fontSize: 11, padding: '3px 8px' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label={t('highlights.staging.saveEditAria')}
                  title={t('highlights.staging.saveEditTitle')}
                  onClick={() => void handleSaveInlineEdit()}
                  style={{ fontSize: 11, padding: '3px 9px' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={11} />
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
                    title={t('highlights.staging.selectForBatchTitle')}
                    style={{ accentColor: 'var(--rs-accent)', flexShrink: 0 }}
                  />
                ) : (
                  <input
                    type="checkbox"
                    checked={Boolean(item.completedAt)}
                    onChange={() => void handleToggleCompleted(item)}
                    title={item.completedAt ? t('highlights.staging.restoreActiveTitle') : t('highlights.staging.markDoneTitle')}
                    style={{ accentColor: 'var(--rs-accent)', flexShrink: 0 }}
                  />
                )}
                {item.pinnedAt && (
                  <span style={{ color: 'var(--rs-accent)', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{t('highlights.staging.pinnedBadge')}</span>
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
                aria-label={t('highlights.staging.deleteItemAria')}
                onClick={() =>
                  void rsApi.deleteSynapse(item.id).then((r) => {
                    setStaging(r.synapsePrompts)
                    void onReloadOverview()
                  })
                }
                title={t('highlights.staging.deleteItemAria')}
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
                  aria-label={isExpanded ? t('highlights.staging.collapseText') : t('highlights.staging.expandText')}
                  title={isExpanded ? t('highlights.staging.collapseText') : t('highlights.staging.expandText')}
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
                    label={isExpanded ? t('highlights.staging.collapseText') : t('highlights.staging.expandText')}
                    size={11}
                  />
                </button>
              </div>
            )}

            {(item.images ?? []).length > 0 && (
              <MediaAttachmentStrip
                images={item.images}
                title={displayTitle}
                subtitle={t('highlights.staging.attachmentsSubtitle')}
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
                  aria-label={t('highlights.staging.insertSingleAria')}
                  onClick={() => handleSendSingleItem(item)}
                  title={t('highlights.staging.insertSingleTitle')}
                  style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label={t('highlights.staging.insertSingleLabel')}
                    size={11}
                    iconPosition="right"
                  />
                </button>
              )}

              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('highlights.staging.editItemAria')}
                onClick={() => {
                  setEditingItemId(item.id)
                  setEditItemTitle(displayTitle)
                  setEditItemContent(item.content)
                  setEditItemImages([...(item.images ?? [])])
                }}
                title={t('highlights.staging.editItemTitle')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label={t('common.action.edit')} size={11} />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('highlights.staging.convertNoteAria')}
                onClick={() => requestConvertSynapse([item.id], 'note')}
                title={t('highlights.staging.convertNoteTitle')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label={t('highlights.staging.convertNoteShort')} size={11} />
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
                <summary className="rs-btn rs-btn-ghost" aria-label={t('highlights.staging.moreAria')} title={t('highlights.staging.moreAria')}>
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label={t('highlights.common.moreShort')} size={11} />
                </summary>
                <div className="rs-highlight-more-items">
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('highlights.staging.convertTodoAria')}
                    onClick={(e) => {
                      closeContainingDetails(e.currentTarget)
                      requestConvertSynapse([item.id], 'todo')
                    }}
                    title={t('highlights.staging.convertTodoTitle')}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('highlights.staging.convertTodoShort')} size={11.5} />
                  </button>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('highlights.common.attachToMindNodeAria')}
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
                    title={t('highlights.common.attachToMindNodeTitle')}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('highlights.common.attachToMindNodeLabel')} size={11.5} />
                  </button>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('highlights.common.transferAria')}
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
                    title={t('highlights.staging.transferItemTitle')}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('highlights.common.transferToSpaceLabel')} size={11.5} />
                  </button>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('highlights.staging.copyItemAria')}
                    onClick={(e) => {
                      closeContainingDetails(e.currentTarget)
                      handleCopyItem(item)
                    }}
                    title={t('highlights.staging.copyItemAria')}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('common.action.copy')} size={11.5} />
                  </button>

                  {!isCompletedSection && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={item.pinnedAt ? t('highlights.staging.unpinAria') : t('highlights.staging.pinAria')}
                      onClick={(e) => {
                        closeContainingDetails(e.currentTarget)
                        void handleTogglePin(item)
                      }}
                      title={item.pinnedAt ? t('highlights.staging.unpinAria') : t('highlights.staging.pinAria')}
                      style={item.pinnedAt ? { color: 'var(--rs-accent)' } : undefined}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="pin"
                        label={item.pinnedAt ? t('highlights.staging.unpinAria') : t('highlights.staging.pinShort')}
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
                        aria-label={t('workbench.reorder.moveUpAria', { label: displayTitle })}
                        title={t('workbench.reorder.moveUpTitle', { label: displayTitle })}
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          row.up?.()
                        }}
                        style={{ width: '100%', justifyContent: 'flex-start', height: 25, padding: '0 8px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUp" label={t('workbench.reorder.moveUp')} size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        disabled={!row.down}
                        aria-label={t('workbench.reorder.moveDownAria', { label: displayTitle })}
                        title={t('workbench.reorder.moveDownTitle', { label: displayTitle })}
                        onClick={(e) => {
                          closeContainingDetails(e.currentTarget)
                          row.down?.()
                        }}
                        style={{ width: '100%', justifyContent: 'flex-start', height: 25, padding: '0 8px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowDown" label={t('workbench.reorder.moveDown')} size={11.5} />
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
              <span>{t('highlights.dock.panels.synapseTitle')}</span>
              {activeList.length > 0 && (
                <span className="rs-count-pill rs-num" title={t('highlights.staging.headerCountTitle', { count: activeList.length })}>
                  {activeList.length}
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2, lineHeight: 1.45 }}>
              {t('highlights.staging.headerSubtitle')}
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
                {convertPromptModal.kind === 'todo'
                  ? t('highlights.staging.convertModalTodoTitle', { count: convertPromptModal.ids.length })
                  : t('highlights.staging.convertModalNoteTitle', { count: convertPromptModal.ids.length })}
              </span>
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('highlights.staging.closeModalAria')}
              title={t('common.action.close')}
              onClick={() => setConvertPromptModal(null)}
              style={{ padding: '2px 5px', fontSize: 11 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>

          <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
            {t('highlights.staging.convertModalDesc')}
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
            <span>{t('highlights.staging.convertRememberLabel')}</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 7, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('highlights.staging.convertKeepAria')}
              title={t('highlights.staging.convertKeepTitle')}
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
                label={t('highlights.staging.convertKeepLabel')}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('highlights.staging.convertMoveAria')}
              title={t('highlights.staging.convertMoveTitle')}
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
                label={t('highlights.staging.convertMoveLabel')}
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
            placeholder={t('highlights.staging.addPlaceholder')}
            style={{ flex: 1, minWidth: 0, fontSize: 12, padding: compact ? '5px 9px' : undefined }}
          />
          <MediaUploadButton
            compact
            buttonDisplayMode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            label={t('highlights.common.attachImageShort')}
            onUploaded={(urls) => setStagingImages((prev) => [...prev, ...urls])}
            onError={(msg) => uiStore.showToast(msg)}
          />
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={!stagingInput.trim() && stagingImages.length === 0}
            aria-label={t('highlights.staging.addAria')}
            title={t('highlights.staging.addTitle')}
            onClick={() => void handleAddStaging()}
            style={{ padding: compact ? '5px 9px' : '6px 11px', fontSize: 12, flexShrink: 0 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('common.action.add')} size={12} />
          </button>
        </div>
        {stagingImages.length > 0 && (
          <MediaAttachmentStrip
            images={stagingImages}
            title={t('highlights.staging.pendingImagesTitle')}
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
                aria-label={multiSelectMode ? t('highlights.staging.exitMultiSelectLabel') : t('highlights.staging.multiSelectLabel')}
                title={multiSelectMode ? t('highlights.staging.exitMultiSelectTitle') : t('highlights.staging.multiSelectTitle')}
                onClick={() => {
                  setMultiSelectMode((v) => !v)
                  setCheckedIds([])
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="checkSquare"
                  label={multiSelectMode ? t('highlights.staging.exitMultiSelectLabel') : t('highlights.staging.multiSelectLabel')}
                  size={11}
                />
              </button>
            )}

            {isToolbarItemVisible(ui, 'synapse-toolbar', 'sortTime') && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={sortOrder === 'desc' ? t('highlights.staging.sortDescLabel') : t('highlights.staging.sortAscLabel')}
                onClick={() => void handleToggleSortByTime()}
                title={t('highlights.staging.sortTimeTitle')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="arrowUpDown"
                  label={sortOrder === 'desc' ? t('highlights.staging.sortDescLabel') : t('highlights.staging.sortAscLabel')}
                  size={11}
                />
              </button>
            )}

            {multiSelectMode && checkedIds.length >= 2 && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('highlights.staging.mergeCheckedLabel', { count: checkedIds.length })}
                title={t('highlights.staging.mergeCheckedTitle')}
                onClick={() => void handleMergeChecked()}
                style={{ padding: '2px 8px', fontSize: 11, color: 'var(--rs-accent)' }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="gitMerge"
                  label={t('highlights.staging.mergeCheckedLabel', { count: checkedIds.length })}
                  size={11}
                />
              </button>
            )}

            {multiSelectMode && checkedIds.length > 0 && (
              <>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('highlights.staging.batchConvertNoteAria', { count: checkedIds.length })}
                  title={t('highlights.staging.batchConvertNoteTitle')}
                  onClick={() => requestConvertSynapse(checkedIds, 'note')}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="lightbulb"
                    label={t('highlights.staging.batchConvertNoteShort', { count: checkedIds.length })}
                    size={11}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('highlights.staging.batchConvertTodoAria', { count: checkedIds.length })}
                  title={t('highlights.staging.batchConvertTodoTitle')}
                  onClick={() => requestConvertSynapse(checkedIds, 'todo')}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="checkSquare"
                    label={t('highlights.staging.batchConvertTodoShort', { count: checkedIds.length })}
                    size={11}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('highlights.staging.batchDeleteLabel', { count: checkedIds.length })}
                  title={t('highlights.staging.batchDeleteTitle')}
                  onClick={() => void handleBatchDeleteChecked()}
                  style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-danger)' }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="trash"
                    label={t('highlights.staging.batchDeleteLabel', { count: checkedIds.length })}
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
                    aria-label={t('highlights.staging.confirmClearAria')}
                    title={t('highlights.staging.confirmClearTitle')}
                    onClick={() => void handleClearAll()}
                    style={{ padding: '2px 7px', fontSize: 10.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('highlights.staging.confirmClearLabel')} size={10.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('highlights.staging.cancelClearAria')}
                    title={t('highlights.staging.cancelClearAria')}
                    onClick={() => setConfirmClearAll(false)}
                    style={{ padding: '2px 6px', fontSize: 10.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={10.5} />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('highlights.staging.clearAllAria')}
                  title={t('highlights.staging.clearAllAria')}
                  onClick={() => setConfirmClearAll(true)}
                  style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.clear')} size={11} />
                </button>
              ))}

            <ToolbarCustomizer
              uiStore={uiStore}
              toolbarId="synapse-toolbar"
              title={t('highlights.staging.toolbarTitle')}
              compact
              items={[
                { key: 'multiSelect', label: t('workbench.toolbars.registry.synapseMultiSelect') },
                { key: 'sortTime', label: t('workbench.toolbars.registry.synapseSortTime') },
                { key: 'clearAll', label: t('workbench.toolbars.registry.synapseClearAll') },
                { key: 'composeAll', label: t('workbench.toolbars.registry.synapseComposeAll') },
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
            {t('highlights.staging.emptyHint')}
          </div>
        )}

        {completedList.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('highlights.staging.completedArchiveLabel', { count: completedList.length })}
              title={showCompleted ? t('highlights.staging.collapseCompletedTitle') : t('highlights.staging.expandCompletedTitle')}
              onClick={() => setShowCompleted((v) => !v)}
              style={{ padding: '3px 6px', fontSize: 11.5, color: 'var(--rs-ink-3)' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={showCompleted ? 'chevronDown' : 'chevronRight'}
                label={t('highlights.staging.completedArchiveLabel', { count: completedList.length })}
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
          placeholder={t('highlights.staging.instructionPlaceholder')}
          style={{ width: '100%', resize: 'vertical', fontSize: 12, flexShrink: 0 }}
        />
      )}

      {onInsertToComposer && activeList.length > 0 && isToolbarItemVisible(ui, 'synapse-toolbar', 'composeAll') && (
        <button
          type="button"
          className="rs-btn rs-btn-secondary"
          aria-label={
            multiSelectMode && checkedIds.length > 0
              ? t('highlights.staging.composeSelectedLabel', { count: checkedIds.length })
              : t('highlights.staging.composeAllLabel', { count: activeList.length })
          }
          title={t('highlights.staging.composeTitle')}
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
                ? t('highlights.staging.composeSelectedLabel', { count: checkedIds.length })
                : t('highlights.staging.composeAllLabel', { count: activeList.length })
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
  const { t, locale } = useI18n()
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
    const cleanBody = noteBody.trim() || t('highlights.synapse.imageOnlyBody')
    const created = await rsApi.upsertQuickNote({
      kind,
      title: noteTitle.trim() || cleanBody.slice(0, 26),
      content: cleanBody,
      images: noteImages.length > 0 ? noteImages : undefined,
      ...(kind === 'todo' ? reminder : {}),
      linkedArchiveId: kind === 'todo' && linkedArchiveId ? linkedArchiveId : undefined,
      tags: [kind === 'todo' ? t('highlights.synapse.tagTodo') : t('highlights.synapse.tagNote')],
    })
    setNoteTitle('')
    setNoteBody('')
    setNoteImages([])
    setReminder(DEFAULT_TODO_REMINDER)
    uiStore.showToast(
      kind === 'todo'
        ? ui.didaEnabled && ui.didaAutoSync
          ? t('highlights.synapse.toastTodoSavedDida')
          : t('highlights.synapse.toastTodoSaved')
        : t('highlights.synapse.toastNoteSaved'),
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
    const cleanBody = editContent.trim() || t('highlights.synapse.imageOnlyBody')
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
        ? t('highlights.synapse.toastUpdatedDida')
        : t('highlights.synapse.toastUpdated'),
    )
  }

  const handleSyncToDida = async (qn: QuickNoteRecord) => {
    setSyncingDidaId(qn.clientNoteId)
    try {
      await rsApi.didaSyncTodo(qn.clientNoteId)
      uiStore.showToast(t('highlights.synapse.toastDidaSynced'))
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
      uiStore.showToast(t('highlights.synapse.toastDeleted'))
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
              <span>{t('highlights.synapse.heading')}</span>
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {kind === 'todo' &&
                (ui.didaEnabled ? (
                  <label
                    title={t('highlights.synapse.didaAutoSyncTitle')}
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
                        uiStore.showToast(checked ? t('highlights.synapse.didaAutoSyncOnToast') : t('highlights.synapse.didaAutoSyncOffToast'))
                      }}
                      style={{ margin: 0, accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('highlights.synapse.didaAutoSyncLabel')}</span>
                  </label>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('highlights.synapse.configDidaLabel')}
                    title={t('highlights.synapse.configDidaTitle')}
                    onClick={() => uiStore.navigateToSettings('connectors', { focusSection: 'dida' })}
                    style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="settings" label={t('highlights.synapse.configDidaLabel')} size={11} />
                  </button>
                ))}

              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={kind === 'note' ? 'true' : 'false'}
                  aria-label={t('highlights.synapse.kindNoteLabel')}
                  title={t('highlights.synapse.kindNoteTitle')}
                  onClick={() => setKind('note')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label={t('highlights.synapse.kindNoteLabel')} size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={kind === 'todo' ? 'true' : 'false'}
                  aria-label={t('highlights.synapse.kindTodoLabel')}
                  title={t('highlights.synapse.kindTodoTitle')}
                  onClick={() => setKind('todo')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('highlights.synapse.kindTodoLabel')} size={11.5} />
                </button>
              </div>
            </div>
          </div>

          <input
            type="text"
            className="rs-input"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder={kind === 'todo' ? t('highlights.synapse.todoTitlePlaceholder') : t('highlights.synapse.noteTitlePlaceholder')}
            style={{ width: '100%', minWidth: 0 }}
          />

          {kind === 'todo' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, minWidth: 0 }}>
              <TodoReminderFields uiStore={uiStore} value={reminder} onChange={setReminder} />
              {archives.length > 0 && (
                <select
                  className="rs-input"
                  aria-label={t('highlights.synapse.linkedArchiveAria')}
                  value={linkedArchiveId}
                  onChange={(e) => setLinkedArchiveId(e.target.value)}
                  style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
                >
                  <option value="">{t('highlights.synapse.linkedArchivePlaceholder')}</option>
                  {archives.map((a) => (
                    <option key={a.id} value={a.id}>
                      {t('highlights.common.bookTitle', { title: a.title })}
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
                  ? t('highlights.synapse.todoBodyPlaceholder', { mod: primaryModifierLabel() })
                  : t('highlights.synapse.noteBodyPlaceholder', { mod: primaryModifierLabel() })
              }
            />
            {noteImages.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <MediaAttachmentStrip
                  images={noteImages}
                  title={t('highlights.synapse.pendingAttachmentsTitle')}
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
                label={t('highlights.common.attachImageShort')}
                onUploaded={(urls) => setNoteImages((prev) => [...prev, ...urls])}
                onError={(msg) => uiStore.showToast(msg)}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={!noteBody.trim() && noteImages.length === 0}
                aria-label={kind === 'todo' ? t('highlights.synapse.saveTodoLabel') : t('highlights.synapse.saveNoteLabel')}
                title={kind === 'todo' ? t('highlights.synapse.saveTodoTitle') : t('highlights.synapse.saveNoteTitle')}
                onClick={() => void handleCreateQuick()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="save"
                  label={kind === 'todo' ? t('highlights.synapse.saveTodoLabel') : t('highlights.synapse.saveNoteLabel')}
                  size={12}
                />
              </button>
            </div>
          </div>
        </div>

        {quickNotes.map((qn) => {
          const isEditingThis = editingNoteId === qn.clientNoteId
          const dueBadge = qn.kind === 'todo' && qn.dueAt && !qn.completed ? formatDueBadge(qn.dueAt, locale) : null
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
                    placeholder={t('highlights.synapse.editTitlePlaceholder')}
                    style={{ fontWeight: 600, width: '100%', minWidth: 0 }}
                  />
                  {qn.kind === 'todo' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6, minWidth: 0 }}>
                      <input
                        type="datetime-local"
                        className="rs-input"
                        aria-label={t('highlights.todo.dueInputAria')}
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
                          aria-label={t('highlights.todo.priorityAria')}
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as TodoPriorityLevel)}
                          style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
                        >
                          <option value="none">{t('highlights.todo.priorityNone')}</option>
                          <option value="high">{t('highlights.todo.priorityHigh')}</option>
                          <option value="medium">{t('highlights.todo.priorityMedium')}</option>
                          <option value="low">{t('highlights.todo.priorityLow')}</option>
                        </select>
                        <select
                          className="rs-input"
                          aria-label={t('highlights.todo.recurrenceAria')}
                          value={editRecurrence}
                          onChange={(e) => setEditRecurrence(e.target.value as TodoRecurrenceRule)}
                          style={{ width: '100%', minWidth: 0, maxWidth: '100%', fontSize: 11.5, padding: '5px 8px' }}
                        >
                          <option value="none">{t('highlights.todo.recurrenceNone')}</option>
                          <option value="daily">{t('highlights.todo.recurrenceDaily')}</option>
                          <option value="weekly">{t('highlights.todo.recurrenceWeekly')}</option>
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
                      title={t('highlights.synapse.editAttachmentsTitle')}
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
                      label={t('highlights.common.attachImageShort')}
                      onUploaded={(urls) => setEditNoteImages((prev) => [...prev, ...urls])}
                      onError={(msg) => uiStore.showToast(msg)}
                    />
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={t('highlights.synapse.cancelEditAria')}
                        title={t('highlights.synapse.cancelEditAria')}
                        onClick={() => setEditingNoteId(null)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        aria-label={t('highlights.synapse.saveEditLabel')}
                        title={t('highlights.synapse.saveEditLabel')}
                        onClick={() => void handleSaveEditedNote(qn)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('highlights.synapse.saveEditLabel')} size={11.5} />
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
                                uiStore.showToast(t('highlights.synapse.todoCompletedDidaToast'))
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
                          {qn.priority === 'high'
                            ? t('highlights.todo.priorityBadgeHigh')
                            : qn.priority === 'medium'
                              ? t('highlights.todo.priorityBadgeMedium')
                              : t('highlights.todo.priorityBadgeLow')}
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
                          {qn.recurrence === 'daily' ? t('highlights.todo.recurrenceBadgeDaily') : t('highlights.todo.recurrenceBadgeWeekly')}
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
                        aria-label={t('highlights.synapse.readBookLabel', { title: linkedArc.title })}
                        title={t('highlights.synapse.readBookTitle', { title: linkedArc.title })}
                        onClick={() => uiStore.navigateToReader(linkedArc.id)}
                        style={{ padding: '2px 8px', fontSize: 11, maxWidth: '100%' }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="reader"
                          label={t('highlights.synapse.readBookLabel', { title: linkedArc.title })}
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
                      subtitle={qn.kind === 'todo' ? t('highlights.synapse.todoImagesSubtitle') : t('highlights.synapse.noteImagesSubtitle')}
                      buttonDisplayMode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                    />
                  )}

                  <div className="rs-card-footer">
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('common.action.edit')}
                      onClick={() => startEditNote(qn)}
                      title={t('highlights.synapse.editItemTitle')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="pencil"
                        label={t('common.action.edit')}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.synapse.quoteToChatAria')}
                      title={t('highlights.common.quoteTitle')}
                      onClick={() => {
                        const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('highlights.common.quoteFollowUpPrefix')
                        const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                        onInsertToComposer({
                          id: `qn:${qn.clientNoteId}`,
                          label: qn.kind === 'todo'
                            ? t('highlights.synapse.composerLabelTodo', { title: qn.title.slice(0, 14) })
                            : t('highlights.synapse.composerLabelNote', { title: qn.title.slice(0, 14) }),
                          serializedBlock: `<readingspace-note title="${qn.title}">\n${qn.content}\n</readingspace-note>${suffix}`,
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="quote"
                        label={t('highlights.common.quoteLabel')}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('highlights.common.addToStaging')}
                      title={t('highlights.synapse.addToStagingTitle')}
                      onClick={() => {
                        void rsApi.sendQuickNoteToSynapse(qn.clientNoteId, false).then(() => {
                          uiStore.bumpRefresh()
                          uiStore.showToast(t('highlights.common.addedToStagingToast'))
                          void onReloadOverview()
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="synapse"
                        label={t('highlights.common.addToStaging')}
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
                      <summary className="rs-btn rs-btn-ghost" aria-label={t('highlights.common.moreActions')} title={t('highlights.common.moreActions')}>
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label={t('highlights.common.moreShort')} size={11.5} />
                      </summary>
                      <div className="rs-highlight-more-items">
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('highlights.common.attachToMindNodeAria')}
                          title={t('highlights.common.attachToMindNodeTitle')}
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
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('highlights.common.attachToMindNodeLabel')} size={11.5} />
                        </button>

                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('highlights.common.transferAria')}
                          title={t('highlights.staging.transferItemTitle')}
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
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('highlights.common.transferToSpaceLabel')} size={11.5} />
                        </button>

                        {canDeleteInDsh && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={qn.kind === 'todo' ? t('highlights.synapse.convertToNoteAria') : t('highlights.synapse.convertToTodoAria')}
                            title={qn.kind === 'todo' ? t('highlights.synapse.convertToNoteTitle') : t('highlights.synapse.convertToTodoTitle')}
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
                                  uiStore.showToast(nextKind === 'todo' ? t('highlights.synapse.convertedToTodoToast') : t('highlights.synapse.convertedToNoteToast'))
                                })
                            }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon={qn.kind === 'todo' ? 'lightbulb' : 'checkSquare'}
                              label={qn.kind === 'todo' ? t('highlights.synapse.convertToNoteShort') : t('highlights.synapse.convertToTodoShort')}
                              size={11.5}
                            />
                          </button>
                        )}

                        {qn.kind === 'todo' && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('highlights.synapse.exportCalendarLabel')}
                            onClick={(e) => {
                              closeContainingDetails(e.currentTarget)
                              downloadTodoAsIcs(qn)
                            }}
                            title={t('highlights.synapse.exportCalendarTitle')}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="calendar"
                              label={t('highlights.synapse.exportCalendarLabel')}
                              size={11.5}
                            />
                          </button>
                        )}

                        {qn.kind === 'todo' && ui.didaEnabled && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            disabled={syncingDidaId === qn.clientNoteId}
                            aria-label={qn.externalTaskUrl ? t('highlights.synapse.openDidaLabel') : t('highlights.synapse.syncDidaLabel')}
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
                                ? t('highlights.synapse.openDidaTitle')
                                : t('highlights.synapse.syncDidaTitle')
                            }
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon={qn.externalTaskUrl ? 'check' : 'arrowUpRight'}
                              label={
                                syncingDidaId === qn.clientNoteId
                                  ? t('highlights.synapse.syncingDidaLabel')
                                  : qn.externalTaskUrl
                                    ? t('highlights.synapse.openDidaLabel')
                                    : t('highlights.synapse.syncDidaLabel')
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
                                  aria-label={t('highlights.synapse.confirmDeleteAria')}
                                  title={t('highlights.synapse.confirmDeleteTitle')}
                                  onClick={() => void handleDeleteNote(qn.clientNoteId)}
                                  style={{ flex: 1, fontSize: 11, padding: '3px 8px' }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('highlights.common.confirmDelete')} size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  aria-label={t('highlights.common.cancelDelete')}
                                  title={t('highlights.common.cancelDelete')}
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                  style={{ fontSize: 11, padding: '3px 7px' }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('highlights.synapse.deleteEntryAria')}
                                onClick={() => setConfirmDeleteNoteId(qn.clientNoteId)}
                                style={{
                                  width: '100%',
                                  justifyContent: 'flex-start',
                                  height: 26,
                                  padding: '0 8px',
                                  color: 'var(--rs-danger)',
                                  fontSize: 11.5,
                                }}
                                title={t('highlights.synapse.deleteEntryAria')}
                              >
                                <RsBtnLabel
                                  mode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  icon="trash"
                                  label={t('common.action.delete')}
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
