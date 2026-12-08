import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type {
  ArchiveItem,
  BackupRestoreMode,
  GlobalSearchResult,
  HeatmapPaletteId,
  HomeWidgetId,
  HomeWidgetLayoutItem,
  HomeWidgetSize,
  OptimizedHighlight,
  ReadingActivityDay,
  ReadingSpaceOverview,
  SynapsePromptItem,
  TtsProviderKind,
} from '../../core/types.ts'
import { useI18n } from '../../i18n/index.ts'
import {
  CLIENT_DEFAULT_HOME_WIDGETS,
  CLIENT_DEFAULT_TTS_CONFIG,
  CLIENT_DEFAULT_TTS_VOICES,
  normalizeClientHomeWidgets,
  rsApi,
} from '../api.ts'
import { RsBtnLabel, RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import { ReorderArrows, ReorderHandle, useListReorder } from '../ListReorder.tsx'
import { canUseLocalEdgeCompanion, type ReadingSpaceUiStore } from '../state.ts'
import { DEFAULT_TODO_REMINDER, TodoReminderFields } from './HighlightAndSynapseViews.tsx'
import { BookCoverThumb, HEATMAP_PALETTE_DEFINITIONS, RsCardHeader, useResolvedColorScheme } from '../theme.tsx'
import { annotationQuoteStyle, COLOR_TOKENS, primaryModifierLabel, resolveColorToken, resolveStyleLabel } from './shared-styles.ts'
import { TagDisclosure } from './TagSections.tsx'
import {
  DailyReadingGoalsWidget,
  HomeFlashcardMiniWidget,
  PomodoroBoardWidget,
  PomodoroClockWidget,
} from './VocabDeckAndHomeWidgets.tsx'

export interface SpaceCommonProps {
  overview: ReadingSpaceOverview | null
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
  onInsertToComposer: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}

function buildHeatmapWeeks(activityDays: ReadingActivityDay[], weekCount = 14) {
  const byDate = new Map<string, ReadingActivityDay>()
  for (const d of activityDays) byDate.set(d.date, d)

  const totalDays = weekCount * 7
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const dayOfWeek = (today.getDay() + 6) % 7
  const endCursor = new Date(today)
  endCursor.setDate(today.getDate() + (6 - dayOfWeek))

  const weeks: Array<
    Array<{
      date: string
      level: 0 | 1 | 2 | 3 | 4
      minutes: number
      highlights: number
      notes: number
      checkedIn: boolean
      isFuture: boolean
    }>
  > = []

  for (let w = weekCount - 1; w >= 0; w--) {
    const col: (typeof weeks)[number] = []
    for (let r = 0; r < 7; r++) {
      const offset = w * 7 + (6 - r)
      const cellDate = new Date(endCursor)
      cellDate.setDate(endCursor.getDate() - offset)
      const iso = [
        cellDate.getFullYear(),
        String(cellDate.getMonth() + 1).padStart(2, '0'),
        String(cellDate.getDate()).padStart(2, '0'),
      ].join('-')
      const isFuture = cellDate.getTime() > today.getTime()
      const rec = byDate.get(iso)
      const minutes = rec?.readingMinutes ?? 0
      const highlights = rec?.highlightsCreated ?? 0
      const notes = rec?.notesCreated ?? 0
      const checkedIn = Boolean(rec?.checkedIn)
      const score = minutes + highlights * 6 + notes * 5
      const level: 0 | 1 | 2 | 3 | 4 = isFuture
        ? 0
        : score === 0
          ? checkedIn
            ? 1
            : 0
          : score < 15
            ? 1
            : score < 32
              ? 2
              : score < 55
                ? 3
                : 4
      col.push({ date: iso, level, minutes, highlights, notes, checkedIn, isFuture })
    }
    if (col.length === 7 && weeks.length * 7 < totalDays) {
      weeks.push(col)
    }
  }
  return weeks
}

const HOME_WIDGET_CATALOG = [
  { id: 'stats-overview', titleKey: 'home.widgets.statsOverviewTitle', descKey: 'home.widgets.statsOverviewDesc', icon: 'home' },
  { id: 'pomodoro-clock', titleKey: 'home.widgets.pomodoroClockTitle', descKey: 'home.widgets.pomodoroClockDesc', icon: 'timer' },
  { id: 'daily-goals', titleKey: 'home.widgets.dailyGoalsTitle', descKey: 'home.widgets.dailyGoalsDesc', icon: 'target' },
  { id: 'pomodoro-board', titleKey: 'home.widgets.pomodoroBoardTitle', descKey: 'home.widgets.pomodoroBoardDesc', icon: 'data' },
  { id: 'vocab-flashcard', titleKey: 'home.widgets.vocabFlashcardTitle', descKey: 'home.widgets.vocabFlashcardDesc', icon: 'vocab' },
  { id: 'recent-reading', titleKey: 'home.widgets.recentReadingTitle', descKey: 'home.widgets.recentReadingDesc', icon: 'reader' },
  { id: 'daily-review', titleKey: 'home.widgets.dailyReviewTitle', descKey: 'home.widgets.dailyReviewDesc', icon: 'dice' },
  { id: 'quick-capture', titleKey: 'home.widgets.quickCaptureTitle', descKey: 'home.widgets.quickCaptureDesc', icon: 'synapse' },
  { id: 'mini-audio', titleKey: 'home.widgets.miniAudioTitle', descKey: 'home.widgets.miniAudioDesc', icon: 'audio' },
  { id: 'synapse-preview', titleKey: 'home.widgets.synapsePreviewTitle', descKey: 'home.widgets.synapsePreviewDesc', icon: 'inbox' },
  { id: 'mind-tags', titleKey: 'home.widgets.mindTagsTitle', descKey: 'home.widgets.mindTagsDesc', icon: 'mind' },
  { id: 'activity-heatmap', titleKey: 'home.widgets.activityHeatmapTitle', descKey: 'home.widgets.activityHeatmapDesc', icon: 'flame' },
] as const satisfies ReadonlyArray<{
  id: HomeWidgetId
  titleKey: string
  descKey: string
  icon: RsIconName
}>

export function HomeSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const { t, formatDate } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)
  const [quickText, setQuickText] = useState('')
  const [isTodo, setIsTodo] = useState(false)
  const [reminder, setReminder] = useState(DEFAULT_TODO_REMINDER)
  const [savingQuick, setSavingQuick] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [draggingWidgetId, setDraggingWidgetId] = useState<HomeWidgetId | null>(null)
  const [dragOverWidgetId, setDragOverWidgetId] = useState<HomeWidgetId | null>(null)
  const [gridCols, setGridCols] = useState<1 | 2 | 4>(4)
  const [synapseItems, setSynapseItems] = useState<SynapsePromptItem[]>([])
  const gridContainerRef = useRef<HTMLDivElement | null>(null)

  // Daily Review Random Walk & Inline Reflection State (#30)
  const [customReviewCard, setCustomReviewCard] = useState<OptimizedHighlight | null>(null)
  const [reviewPool, setReviewPool] = useState<OptimizedHighlight[]>([])
  const [reviewNoteOpen, setReviewNoteOpen] = useState(false)
  const [reviewNoteDraft, setReviewNoteDraft] = useState('')
  const [savingReviewNote, setSavingReviewNote] = useState(false)

  // Adaptive Heatmap Pixel Measurement (#31)
  const heatmapContainerRef = useRef<HTMLDivElement | null>(null)
  const [heatmapPxWidth, setHeatmapPxWidth] = useState<number>(0)

  useEffect(() => {
    const el = gridContainerRef.current
    if (!el || typeof window === 'undefined') return
    const measure = () => {
      const w = el.getBoundingClientRect().width
      if (w <= 0) return
      setGridCols(w >= 860 ? 4 : w >= 520 ? 2 : 1)
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  const widgets = useMemo(() => normalizeClientHomeWidgets(ui.homeWidgets), [ui.homeWidgets])
  const synapsePreviewVisible = widgets.some((w) => w.id === 'synapse-preview' && w.visible)
  const heatmapWidgetItem = widgets.find((w) => w.id === 'activity-heatmap' && w.visible)

  useEffect(() => {
    if (!heatmapWidgetItem || typeof window === 'undefined') return
    const el = heatmapContainerRef.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width)
      if (w > 0) setHeatmapPxWidth(w)
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [heatmapWidgetItem?.size, heatmapWidgetItem?.visible, gridCols])

  useEffect(() => {
    if (!synapsePreviewVisible) return
    void rsApi.listQuickNotes().then((res) => setSynapseItems(res.synapsePrompts))
  }, [synapsePreviewVisible, ui.refreshTick, overview?.totalSynapseItems])

  const handleQuickCapture = async () => {
    if (!quickText.trim() || savingQuick) return
    setSavingQuick(true)
    try {
      await rsApi.upsertQuickNote({
        kind: isTodo ? 'todo' : 'note',
        title: quickText.trim().slice(0, 28),
        content: quickText.trim(),
        tags: [isTodo ? t('home.quickCapture.tagTodo') : t('home.quickCapture.tagNote')],
        ...(isTodo ? reminder : {}),
      })
      setQuickText('')
      setReminder(DEFAULT_TODO_REMINDER)
      uiStore.showToast(isTodo ? t('home.quickCapture.toastTodoAdded') : t('home.quickCapture.toastNoteSaved'))
      await onReloadOverview()
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setSavingQuick(false)
    }
  }

  const updateWidgets = (next: HomeWidgetLayoutItem[]) => {
    uiStore.setHomeWidgets(next, true)
  }

  const handleToggleWidgetVisible = (id: HomeWidgetId) => {
    updateWidgets(widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)))
  }

  const handleCycleWidgetSize = (id: HomeWidgetId, nextSize: HomeWidgetSize) => {
    updateWidgets(widgets.map((w) => (w.id === id ? { ...w, size: nextSize } : w)))
  }

  const handleMoveWidgetOffset = (id: HomeWidgetId, delta: -1 | 1) => {
    const visibleOnly = widgets.filter((w) => w.visible)
    const curVisIdx = visibleOnly.findIndex((w) => w.id === id)
    const targetVisIdx = curVisIdx + delta
    if (curVisIdx < 0 || targetVisIdx < 0 || targetVisIdx >= visibleOnly.length) return
    const targetId = visibleOnly[targetVisIdx].id
    const full = [...widgets]
    const from = full.findIndex((w) => w.id === id)
    const to = full.findIndex((w) => w.id === targetId)
    if (from < 0 || to < 0) return
    const [moved] = full.splice(from, 1)
    full.splice(to, 0, moved)
    updateWidgets(full)
  }

  const handleDropWidget = (targetId: HomeWidgetId) => {
    const srcId = draggingWidgetId
    setDraggingWidgetId(null)
    setDragOverWidgetId(null)
    if (!srcId || srcId === targetId) return
    const full = [...widgets]
    const from = full.findIndex((w) => w.id === srcId)
    const to = full.findIndex((w) => w.id === targetId)
    if (from < 0 || to < 0) return
    const [moved] = full.splice(from, 1)
    full.splice(to, 0, moved)
    updateWidgets(full)
  }

  const handleAutoPackWidgets = () => {
    // Group L (4-col) widgets cleanly while packing S/M widgets so rows have minimal holes
    const vis = widgets.filter((w) => w.visible)
    const hid = widgets.filter((w) => !w.visible)
    const topFull = vis.filter((w) => w.id === 'stats-overview')
    const midCards = vis.filter((w) => w.id !== 'stats-overview' && w.size !== 'L')
    const bottomWide = vis.filter((w) => w.id !== 'stats-overview' && w.size === 'L')
    updateWidgets([...topFull, ...midCards, ...bottomWide, ...hid])
    uiStore.showToast(t('home.toolbar.autoPackToast'))
  }

  const statCards: Array<{
    label: string
    value: string | number
    sub: string
    space: 'archive' | 'highlights' | 'synapse' | 'mind'
    icon: RsIconName
  }> = [
    {
      label: t('nav.spaces.archive'),
      value: overview?.totalArchives ?? 0,
      sub: t('home.stats.archivesSub', {
        reading: overview?.readingArchives ?? 0,
        finished: overview?.finishedArchives ?? 0,
      }),
      space: 'archive',
      icon: 'archive',
    },
    {
      label: t('nav.spaces.highlights'),
      value: overview?.totalHighlights ?? 0,
      sub: t('home.stats.highlightsSub', {
        highlight: overview?.byStyle?.highlight ?? 0,
        underline: overview?.byStyle?.underline ?? 0,
        wavy: overview?.byStyle?.wavy ?? 0,
      }),
      space: 'highlights',
      icon: 'highlights',
    },
    {
      label: t('home.stats.quickNotesLabel'),
      value: overview?.totalQuickNotes ?? 0,
      sub: t('home.stats.quickNotesSub', {
        todos: overview?.pendingTodos ?? 0,
        staging: overview?.totalSynapseItems ?? 0,
      }),
      space: 'synapse',
      icon: 'synapse',
    },
    {
      label: t('nav.spaces.mind'),
      value: `${overview?.totalMindMaps ?? 0} / ${overview?.streakDays ?? 0}d`,
      sub: t('home.stats.mindSub'),
      space: 'mind',
      icon: 'mind',
    },
  ]

  const review = customReviewCard ?? overview?.reviewHighlight ?? null

  const handleShuffleReviewCard = async () => {
    let pool = reviewPool
    if (pool.length === 0) {
      try {
        const res = await rsApi.listHighlights({ limit: 200 })
        pool = res.highlights
        setReviewPool(pool)
      } catch {
        pool = overview?.recentHighlights ?? []
      }
    }
    if (pool.length <= 1) {
      uiStore.showToast(pool.length === 1 ? t('home.dailyReview.onlyOneToast') : t('home.dailyReview.emptyPoolToast'))
      return
    }
    const candidates = pool.filter((h) => h.id !== review?.id)
    const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0]
    setCustomReviewCard(picked)
    setReviewNoteOpen(false)
    setReviewNoteDraft('')
  }

  const handleSaveReviewNote = async () => {
    if (!review || !reviewNoteDraft.trim() || savingReviewNote) return
    setSavingReviewNote(true)
    try {
      const res = await rsApi.addComment(review.id, reviewNoteDraft.trim(), 'manual')
      if (res.highlight) {
        setCustomReviewCard(res.highlight)
        setReviewPool((prev) => prev.map((h) => (h.id === res.highlight.id ? res.highlight : h)))
      }
      setReviewNoteDraft('')
      setReviewNoteOpen(false)
      await onReloadOverview()
      uiStore.showToast(t('home.dailyReview.noteSavedToast'))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingReviewNote(false)
    }
  }

  const heatmapSize: HomeWidgetSize = heatmapWidgetItem?.size ?? 'M'
  const effectiveWeekCount = useMemo(() => {
    if (heatmapSize === 'L' || heatmapPxWidth >= 700) return 52
    if (heatmapSize === 'S' || (heatmapPxWidth > 0 && heatmapPxWidth < 380)) {
      return heatmapPxWidth > 0 ? Math.max(12, Math.min(16, Math.floor((heatmapPxWidth - 8) / 16))) : 14
    }
    if (heatmapPxWidth > 0) {
      return Math.max(20, Math.min(34, Math.floor((heatmapPxWidth - 28) / 15)))
    }
    return 26
  }, [heatmapSize, heatmapPxWidth])

  const heatmapWeeks = useMemo(
    () => buildHeatmapWeeks(overview?.activityDays ?? [], effectiveWeekCount),
    [overview?.activityDays, effectiveWeekCount],
  )

  const activeHeatPalette = useMemo(
    () =>
      HEATMAP_PALETTE_DEFINITIONS.find((p) => p.id === ui.heatmapPalette) ??
      HEATMAP_PALETTE_DEFINITIONS[0],
    [ui.heatmapPalette],
  )
  const heatColors = resolvedScheme === 'dark' ? activeHeatPalette.dark : activeHeatPalette.light

  const heatmapMonthTicks = useMemo(() => {
    const ticks: Array<{ col: number; label: string }> = []
    let lastMonth = -1
    heatmapWeeks.forEach((week, idx) => {
      const firstCell = week[0]
      if (!firstCell) return
      const m = Number(firstCell.date.slice(5, 7))
      if (m !== lastMonth) {
        if (ticks.length === 0 || idx - ticks[ticks.length - 1].col >= 3) {
          ticks.push({ col: idx, label: formatDate(new Date(2026, m - 1, 1), { month: 'short' }) })
        }
        lastMonth = m
      }
    })
    return ticks
  }, [heatmapWeeks, formatDate])

  const topTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const h of overview?.recentHighlights ?? []) {
      for (const t of h.tags ?? []) {
        const clean = t.replace(/^#+/, '').trim()
        if (clean) counts.set(clean, (counts.get(clean) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
  }, [overview?.recentHighlights])


  const renderWidgetBody = (id: HomeWidgetId) => {
    switch (id) {
      case 'stats-overview':
        return (
          <div className="rs-stats-strip">
            {statCards.map((c) => (
              <div
                key={c.space}
                className="rs-card rs-card-interactive rs-stat-cell"
                onClick={() => !editMode && uiStore.setActiveSpace(c.space)}
                style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}
              >
                <span className="rs-stat-icon-box">
                  <SpaceIcon uiStore={uiStore} name={c.icon} size={15} />
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, color: 'var(--rs-ink-2)', fontWeight: 500 }}>{c.label}</span>
                  </div>
                  <div
                    className="rs-num"
                    style={{
                      fontSize: 23,
                      fontWeight: 680,
                      lineHeight: 1.15,
                      color: 'var(--rs-ink-1)',
                    }}
                  >
                    {c.value}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.sub}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )

      case 'pomodoro-clock':
        return <PomodoroClockWidget overview={overview} uiStore={uiStore} />

      case 'daily-goals':
        return <DailyReadingGoalsWidget overview={overview} uiStore={uiStore} onReloadOverview={onReloadOverview} />

      case 'pomodoro-board':
        return <PomodoroBoardWidget overview={overview} uiStore={uiStore} onReloadOverview={onReloadOverview} />

      case 'vocab-flashcard':
        return <HomeFlashcardMiniWidget uiStore={uiStore} />

      case 'recent-reading':
        return (
          <section className="rs-card rs-section-card" style={{ height: '100%' }}>
            <RsCardHeader
              uiStore={uiStore}
              icon="reader"
              watermark="reader"
              title={t('home.recentReading.title')}
              badge={(overview?.recentArchives ?? []).length || undefined}
              actions={
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost rs-action-link"
                  aria-label={t('home.recentReading.viewAllAria')}
                  title={t('home.recentReading.viewAllAria')}
                  onClick={() => uiStore.setActiveSpace('archive')}
                  style={{ padding: '4px 8px', fontSize: 12 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label={t('home.recentReading.viewAllLabel')}
                    size={12.5}
                    iconPosition="right"
                  />
                </button>
              }
            />

            <div className="rs-card-body">
              <div className="rs-inset-list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(overview?.recentArchives ?? []).slice(0, 3).map((arc, idx) => (
                  <div
                    key={arc.id}
                    onClick={() => uiStore.navigateToReader(arc.id)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      border: '1px solid var(--rs-border)',
                      background: 'var(--rs-surface-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 13,
                    }}
                  >
                    <BookCoverThumb title={arc.title} archive={arc} seedIndex={idx} size="sm" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        className="rs-display"
                        style={{
                          fontWeight: 600,
                          fontSize: 13.5,
                          marginBottom: 7,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          color: 'var(--rs-ink-1)',
                        }}
                      >
                        {arc.title}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 3,
                            borderRadius: 99,
                            background: 'var(--rs-border-strong)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${arc.progress}%`,
                              height: '100%',
                              background: 'var(--rs-accent)',
                              borderRadius: 99,
                            }}
                          />
                        </div>
                        <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                          {arc.progress}%
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
                {(overview?.recentArchives ?? []).length === 0 && (
                  <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '12px 0' }}>
                    {t('home.recentReading.empty')}
                  </div>
                )}
              </div>
            </div>
          </section>
        )

      case 'quick-capture':
        return (
          <section className="rs-card rs-section-card" style={{ height: '100%' }}>
            <RsCardHeader
              uiStore={uiStore}
              icon="synapse"
              watermark="synapse"
              title={t('home.quickCapture.title')}
              actions={<span className="rs-kbd">{t('home.quickCapture.shortcutHint', { mod: primaryModifierLabel() })}</span>}
            />

            <div className="rs-card-body">
              <div className="rs-composer">
                <textarea
                  rows={3}
                  className="rs-composer-textarea"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault()
                      void handleQuickCapture()
                    }
                  }}
                  placeholder={t('home.quickCapture.placeholder')}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: '1px solid var(--rs-border)',
                  }}
                >
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={isTodo ? 'true' : 'false'}
                    aria-label={isTodo ? t('home.quickCapture.isTodoAria') : t('home.quickCapture.setTodoAria')}
                    title={isTodo ? t('home.quickCapture.isTodoTitle') : t('home.quickCapture.setTodoTitle')}
                    onClick={() => setIsTodo((v) => !v)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="check"
                      label={isTodo ? t('home.quickCapture.todoLabel') : t('home.quickCapture.setTodoLabel')}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    disabled={!quickText.trim() || savingQuick}
                    aria-label={t('home.quickCapture.saveAria')}
                    title={t('home.quickCapture.saveTitle')}
                    onClick={() => void handleQuickCapture()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('home.quickCapture.saveLabel')} size={12} />
                  </button>
                </div>
              </div>
              {isTodo && <TodoReminderFields uiStore={uiStore} value={reminder} onChange={setReminder} />}
            </div>
          </section>
        )

      case 'daily-review':
        return (
          <section className="rs-card rs-section-card" style={{ height: '100%' }}>
            <RsCardHeader
              uiStore={uiStore}
              icon="dice"
              watermark="sparkles"
              title={t('home.dailyReview.title')}
              actions={
                review ? (
                  <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>{resolveStyleLabel(review.style)}</span>
                ) : undefined
              }
            />

            <div className="rs-card-body">
              {review ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--rs-ink-3)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {t('home.dailyReview.fromSource', {
                      title: String(review.sourceTitle || review.filePath || t('home.dailyReview.untitledSource')).split('/').pop() || t('home.dailyReview.untitledSource'),
                    })}
                  </div>

                  <div
                    className="rs-reading"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      borderLeft: `2px solid ${resolveColorToken(review.color).hex}`,
                      lineHeight: 1.75,
                      fontSize: 13.5,
                      color: 'var(--rs-ink-1)',
                    }}
                  >
                    <span style={annotationQuoteStyle(review.style, review.color)}>“{review.content}”</span>
                  </div>

                  {(review.comments ?? []).length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {(review.comments ?? []).slice(-2).map((cmt) => (
                        <div key={cmt.id} style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55, paddingLeft: 2 }}>
                          {t('home.dailyReview.commentPrefix', { content: cmt.content })}
                        </div>
                      ))}
                    </div>
                  )}

                  {reviewNoteOpen && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        padding: '8px 10px',
                        borderRadius: 'var(--rs-radius-ctrl)',
                        background: 'var(--rs-surface-subtle)',
                        border: '1px solid var(--rs-border)',
                      }}
                    >
                      <textarea
                        rows={2}
                        className="rs-input"
                        value={reviewNoteDraft}
                        onChange={(e) => setReviewNoteDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                            e.preventDefault()
                            void handleSaveReviewNote()
                          }
                        }}
                        placeholder={t('home.dailyReview.notePlaceholder')}
                        style={{ width: '100%', fontSize: 12, resize: 'vertical' }}
                        autoFocus
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={t('home.dailyReview.cancelNoteAria')}
                          title={t('common.action.cancel')}
                          onClick={() => setReviewNoteOpen(false)}
                          style={{ padding: '2px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          disabled={!reviewNoteDraft.trim() || savingReviewNote}
                          aria-label={t('home.dailyReview.saveNoteAria')}
                          title={t('home.dailyReview.saveNoteTitle')}
                          onClick={() => void handleSaveReviewNote()}
                          style={{ padding: '2px 10px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('home.dailyReview.saveNoteLabel')} size={11} />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="rs-controls-compact" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('home.dailyReview.locateAria')}
                      title={t('home.dailyReview.locateTitle')}
                      onClick={() => uiStore.navigateToReader(review.archiveId || review.filePath, review.content)}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="reader"
                        label={t('home.dailyReview.locateLabel')}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('home.dailyReview.shuffleAria')}
                      title={t('home.dailyReview.shuffleTitle')}
                      onClick={() => void handleShuffleReviewCard()}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="dice"
                        label={t('home.dailyReview.shuffleLabel')}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={reviewNoteOpen ? 'true' : 'false'}
                      aria-label={t('home.dailyReview.addNoteAria')}
                      title={t('home.dailyReview.addNoteTitle')}
                      onClick={() => setReviewNoteOpen((v) => !v)}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="pencil"
                        label={t('home.dailyReview.addNoteLabel')}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('nav.staging.addToBoard')}
                      title={t('home.dailyReview.stageTitle')}
                      onClick={async () => {
                        await rsApi.upsertSynapse({
                          title: review.cardTitle || review.content.slice(0, 22),
                          content: `“${review.content}”`,
                          sourceTitle: review.sourceTitle,
                          selected: true,
                        })
                        uiStore.revealSynapseSmart()
                        await onReloadOverview()
                        uiStore.showToast(t('home.dailyReview.stagedToast'))
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="synapse"
                        label={t('nav.staging.addToBoard')}
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('home.dailyReview.sendToChatAria')}
                      title={t('home.dailyReview.sendToChatTitle')}
                      onClick={() =>
                        onInsertToComposer(
                          {
                            id: `hl:${review.id}`,
                            label: t('home.dailyReview.composerLabel', { snippet: (review.cardTitle || review.content).slice(0, 14) }),
                            serializedBlock: `<readingspace-card title="${review.cardTitle || ''}" source="${review.sourceTitle || review.filePath}">\n“${review.content}”\n</readingspace-card>\n\n`,
                          },
                          true,
                        )
                      }
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="messageSquare"
                        label={t('home.dailyReview.sendToChatLabel')}
                        size={11.5}
                      />
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>
                  {t('home.dailyReview.empty')}
                </div>
              )}
            </div>
          </section>
        )

      case 'mini-audio':
        return <AudioSpaceView overview={overview} uiStore={uiStore} onReloadOverview={onReloadOverview} compact />

      case 'synapse-preview':
        return (
          <section className="rs-card rs-section-card" style={{ height: '100%' }}>
            <RsCardHeader
              uiStore={uiStore}
              icon="inbox"
              watermark="inbox"
              title={t('home.synapsePreview.title')}
              badge={synapseItems.length || undefined}
              actions={
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost rs-action-link"
                  aria-label={t('home.synapsePreview.openAria')}
                  title={t('home.synapsePreview.openTitle')}
                  onClick={() => uiStore.setActiveSpace('synapse')}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label={t('nav.spaces.synapse')}
                    size={12}
                    iconPosition="right"
                  />
                </button>
              }
            />

            <div className="rs-card-body">
              {synapseItems.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '8px 0' }}>
                  {t('home.synapsePreview.empty')}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="rs-inset-list" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {synapseItems.slice(0, 3).map((it) => (
                      <div
                        key={it.id}
                        style={{
                          padding: '7px 10px',
                          borderRadius: 7,
                          background: 'var(--rs-surface-subtle)',
                          border: '1px solid var(--rs-border)',
                          fontSize: 12,
                          color: 'var(--rs-ink-2)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {it.content}
                      </div>
                    ))}
                  </div>
                  <div>
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      aria-label={t('home.synapsePreview.composeAllAria')}
                      title={t('home.synapsePreview.composeAllTitle')}
                      onClick={() => {
                        const active = synapseItems.filter((s) => !s.completedAt)
                        if (active.length === 0) return
                        onInsertToComposer({
                          id: `syn-home:${Date.now()}`,
                          label: t('home.synapsePreview.composerLabel', { count: active.length }),
                          serializedBlock: active.map((x, idx) => `${idx + 1}. ${x.content}`).join('\n\n'),
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowUpRight"
                        label={t('home.synapsePreview.composeBtnLabel', { count: synapseItems.length })}
                        size={12}
                        iconPosition="right"
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )

      case 'mind-tags':
        return (
          <section className="rs-card rs-section-card" style={{ height: '100%' }}>
            <RsCardHeader
              uiStore={uiStore}
              icon="mind"
              watermark="mind"
              title={t('home.mindTags.title')}
              badge={(overview?.mindMaps ?? []).length || undefined}
              actions={
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost rs-action-link"
                  aria-label={t('home.mindTags.openAria')}
                  title={t('home.mindTags.openTitle')}
                  onClick={() => uiStore.setActiveSpace('mind')}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label={t('home.mindTags.viewAllLabel')}
                    size={12}
                    iconPosition="right"
                  />
                </button>
              }
            />

            <div className="rs-card-body">
              <div className="rs-inset-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(overview?.mindMaps ?? []).slice(0, 3).map((m) => (
                  <div
                    key={m.id}
                    onClick={() => uiStore.navigateToMindMap(m.id)}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 7,
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 12.5,
                    }}
                  >
                    <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.title}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', flexShrink: 0 }}>
                      {t('home.mindTags.branchCount', { count: m.root?.children?.length ?? 0 })}
                    </span>
                  </div>
                ))}
              </div>
              <TagDisclosure ui={ui} label={t('home.mindTags.topTagsLabel')} count={topTags.length}>
                <div className="rs-tag-list">
                  {topTags.map(([tag, count]) => (
                    <button
                      key={tag}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('home.mindTags.tagAria', { tag })}
                      title={t('home.mindTags.tagTitle', { tag })}
                      onClick={() => uiStore.navigateToHighlights({ subView: 'cards', tagFilter: tag })}
                      style={{ padding: '2px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag} (${count})`} size={10.5} />
                    </button>
                  ))}
                </div>
              </TagDisclosure>
            </div>
          </section>
        )

      case 'activity-heatmap': {
        const showAxis = effectiveWeekCount >= 24
        const cellGap = effectiveWeekCount >= 46 ? 3 : 4
        return (
          <section className="rs-card rs-section-card" style={{ height: '100%' }}>
            <RsCardHeader
              uiStore={uiStore}
              icon="flame"
              watermark="calendar"
              title={t('home.heatmap.title')}
              badge={t('home.heatmap.streakBadge', { days: overview?.streakDays ?? 0 })}
              actions={
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                    {t('home.heatmap.pastWeeks', { count: effectiveWeekCount })}
                  </span>
                  <div
                    role="group"
                    aria-label={t('home.heatmap.paletteGroupAria')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 5px',
                      borderRadius: 999,
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    {HEATMAP_PALETTE_DEFINITIONS.map((pal) => {
                      const active = ui.heatmapPalette === pal.id
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          aria-label={t('home.heatmap.paletteItemAria', { name: pal.name })}
                          title={t('home.heatmap.paletteItemAria', { name: pal.name })}
                          onClick={() => uiStore.setHeatmapPalette(pal.id as HeatmapPaletteId, true)}
                          style={{
                            width: 14,
                            height: 14,
                            padding: 0,
                            borderRadius: '50%',
                            border: active ? '2px solid var(--rs-ink-1)' : '1px solid rgba(128,128,128,0.32)',
                            background: pal.swatch,
                            cursor: 'pointer',
                            transform: active ? 'scale(1.12)' : 'none',
                            transition: 'transform 120ms ease',
                          }}
                        />
                      )
                    })}
                  </div>
                </div>
              }
            />

            <div className="rs-card-body">
              <div ref={heatmapContainerRef} style={{ width: '100%', overflowX: 'auto', paddingBottom: 2 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: effectiveWeekCount >= 48 ? 620 : undefined }}>
                  {showAxis && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `24px repeat(${heatmapWeeks.length}, minmax(10px, 1fr))`,
                        gap: cellGap,
                        fontSize: 10,
                        color: 'var(--rs-ink-3)',
                        lineHeight: 1.2,
                      }}
                    >
                      <span />
                      {heatmapWeeks.map((_, colIdx) => {
                        const found = heatmapMonthTicks.find((tk) => tk.col === colIdx)
                        return (
                          <span key={colIdx} style={{ whiteSpace: 'nowrap', overflow: 'visible' }}>
                            {found ? found.label : ''}
                          </span>
                        )
                      })}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: showAxis
                        ? `24px repeat(${heatmapWeeks.length}, minmax(10px, 1fr))`
                        : `repeat(${heatmapWeeks.length}, minmax(10px, 1fr))`,
                      gap: cellGap,
                      alignItems: 'center',
                    }}
                  >
                    {showAxis && (
                      <div style={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gap: cellGap, fontSize: 9.5, color: 'var(--rs-ink-3)' }}>
                        {[t('home.heatmap.weekdayMon'), '', t('home.heatmap.weekdayWed'), '', t('home.heatmap.weekdayFri'), '', t('home.heatmap.weekdaySun')].map((wd, idx) => (
                          <span key={idx} style={{ height: 11, display: 'flex', alignItems: 'center' }}>
                            {wd}
                          </span>
                        ))}
                      </div>
                    )}

                    {heatmapWeeks.map((week, wIdx) => (
                      <div key={wIdx} style={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gap: cellGap }}>
                        {week.map((cell) => (
                          <div
                            key={cell.date}
                            title={
                              cell.isFuture
                                ? cell.date
                                : t('home.heatmap.cellTooltip', {
                                    date: cell.date,
                                    minutes: cell.minutes,
                                    highlights: cell.highlights,
                                    notes: cell.notes,
                                    checkedIn: cell.checkedIn ? t('home.heatmap.cellCheckedInSuffix') : '',
                                  })
                            }
                            style={{
                              width: '100%',
                              aspectRatio: '1 / 1',
                              minWidth: 10,
                              maxWidth: 16,
                              borderRadius: 3,
                              background: heatColors[cell.level],
                              opacity: cell.isFuture ? 0.26 : 1,
                            }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                  fontSize: 11,
                  color: 'var(--rs-ink-3)',
                }}
              >
                <span>{t('home.heatmap.footerSummary', { palette: activeHeatPalette.name })}</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span>{t('home.heatmap.less')}</span>
                  {([0, 1, 2, 3, 4] as const).map((lv) => (
                    <span
                      key={lv}
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 2,
                        background: heatColors[lv],
                      }}
                    />
                  ))}
                  <span>{t('home.heatmap.more')}</span>
                </div>
              </div>
            </div>
          </section>
        )
      }
    }
  }

  const visibleWidgets = widgets.filter((w) => w.visible)
  const hiddenCount = widgets.length - visibleWidgets.length

  return (
    <div ref={gridContainerRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Home Overview Widget Customization Bar (#17, #24) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 650, fontSize: 14, color: 'var(--rs-ink-1)' }}>{t('nav.spaces.home')}</span>
          {editMode && (
            <span style={{ fontSize: 11.5, color: 'var(--rs-accent)', fontWeight: 500 }}>
              {t('home.toolbar.editHint')}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {editMode && (
            <>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('home.toolbar.galleryAria')}
                title={t('home.toolbar.galleryTitle')}
                onClick={() => setGalleryOpen((v) => !v)}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="plus"
                  label={
                    hiddenCount > 0
                      ? t('home.toolbar.galleryLabelWithHidden', { count: hiddenCount })
                      : t('home.toolbar.galleryLabel')
                  }
                  size={12}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('home.toolbar.autoPackAria')}
                title={t('home.toolbar.autoPackTitle')}
                onClick={handleAutoPackWidgets}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layoutGrid" label={t('home.toolbar.autoPackLabel')} size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('home.toolbar.resetLayoutAria')}
                title={t('home.toolbar.resetLayoutTitle')}
                onClick={() => {
                  updateWidgets(CLIENT_DEFAULT_HOME_WIDGETS.map((w) => ({ ...w })))
                  uiStore.showToast(t('home.toolbar.resetLayoutToast'))
                }}
                style={{ padding: '4px 8px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('home.toolbar.resetLayoutLabel')} size={12} />
              </button>
            </>
          )}

          <button
            type="button"
            className={editMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-ghost'}
            aria-label={editMode ? t('home.toolbar.doneEditAria') : t('home.toolbar.editWidgetsAria')}
            title={editMode ? t('home.toolbar.doneEditTitle') : t('home.toolbar.editWidgetsTitle')}
            onClick={() => {
              setEditMode((v) => {
                if (v) setGalleryOpen(false)
                return !v
              })
            }}
            style={{ padding: '4px 10px', fontSize: 12 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon={editMode ? 'check' : 'layoutGrid'}
              label={editMode ? t('home.toolbar.doneEditLabel') : t('home.toolbar.editWidgetsLabel')}
              size={12.5}
            />
          </button>
        </div>
      </div>

      {/* iPhone-style Widget Gallery Drawer */}
      {editMode && galleryOpen && (
        <div
          className="rs-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            border: '1.5px dashed var(--rs-accent)',
            background: 'var(--rs-surface-subtle)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>{t('home.toolbar.galleryHeading', { count: HOME_WIDGET_CATALOG.length })}</span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('home.toolbar.closeGalleryAria')}
              title={t('home.toolbar.closeGalleryAria')}
              onClick={() => setGalleryOpen(false)}
              style={{ padding: '2px 6px', fontSize: 11 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))', gap: 8 }}>
            {HOME_WIDGET_CATALOG.map((meta) => {
              const stateItem = widgets.find((w) => w.id === meta.id)
              const active = Boolean(stateItem?.visible)
              const widgetTitle = t(meta.titleKey)
              const widgetDesc = t(meta.descKey)
              return (
                <button
                  key={meta.id}
                  type="button"
                  aria-label={
                    active
                      ? t('home.toolbar.hideWidgetAria', { title: widgetTitle })
                      : t('home.toolbar.addWidgetAria', { title: widgetTitle })
                  }
                  title={widgetDesc}
                  onClick={() => handleToggleWidgetVisible(meta.id)}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    border: active ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                    background: active ? 'var(--rs-accent-soft)' : 'var(--rs-surface)',
                    color: 'var(--rs-ink-1)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon={meta.icon} label={widgetTitle} size={13} />
                    </span>
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: active ? 'var(--rs-accent)' : 'var(--rs-ink-3)' }}>
                      {active ? t('home.toolbar.widgetEnabled') : t('home.toolbar.widgetAdd')}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>{widgetDesc}</div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Responsive 4-Column Widget Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
          gap: 14,
          alignItems: 'stretch',
        }}
      >
        {visibleWidgets.map((wItem) => {
          const meta = HOME_WIDGET_CATALOG.find((c) => c.id === wItem.id)
          const metaTitle = meta ? t(meta.titleKey) : wItem.id
          const rawSpan = wItem.size === 'L' ? 4 : wItem.size === 'M' ? 2 : 1
          const effectiveSpan = Math.min(gridCols, rawSpan)
          const isDropTarget = dragOverWidgetId === wItem.id && draggingWidgetId !== wItem.id

          return (
            <div
              key={wItem.id}
              draggable={editMode}
              onDragStart={(e) => {
                if (!editMode) return
                setDraggingWidgetId(wItem.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', wItem.id)
              }}
              onDragOver={(e) => {
                if (!editMode) return
                e.preventDefault()
                if (dragOverWidgetId !== wItem.id) setDragOverWidgetId(wItem.id)
              }}
              onDragEnd={() => {
                setDraggingWidgetId(null)
                setDragOverWidgetId(null)
              }}
              onDrop={(e) => {
                if (!editMode) return
                e.preventDefault()
                handleDropWidget(wItem.id)
              }}
              style={{
                gridColumn: `span ${effectiveSpan}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                borderRadius: 'var(--rs-radius-card)',
                outline: isDropTarget
                  ? '2px dashed var(--rs-accent)'
                  : editMode
                    ? '1px dashed var(--rs-border-strong)'
                    : 'none',
                outlineOffset: 3,
                opacity: draggingWidgetId === wItem.id ? 0.52 : 1,
                transition: 'opacity 140ms ease',
              }}
            >
              {editMode && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: 'var(--rs-surface-subtle)',
                    border: '1px solid var(--rs-border)',
                    cursor: 'grab',
                    fontSize: 11,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                    <SpaceIcon uiStore={uiStore} name="grip" size={12} />
                    <span>{metaTitle}</span>
                  </span>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <div className="rs-segmented" style={{ padding: 1 }}>
                      {([['S', 'widgetSmall'], ['M', 'widgetMedium'], ['L', 'widgetLarge']] as const).map(([sz, icon]) => (
                        <button
                          key={sz}
                          type="button"
                          className="rs-segmented-item"
                          data-active={wItem.size === sz ? 'true' : 'false'}
                          aria-label={t('home.toolbar.sizeAria', { size: sz })}
                          title={
                            sz === 'S'
                              ? t('home.toolbar.sizeSmallTitle')
                              : sz === 'M'
                                ? t('home.toolbar.sizeMediumTitle')
                                : t('home.toolbar.sizeLargeTitle')
                          }
                          onClick={() => handleCycleWidgetSize(wItem.id, sz)}
                          style={{ padding: '1px 6px', fontSize: 10.5 }}
                        >
                          <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon={icon} label={sz} size={10} />
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('home.toolbar.moveEarlierAria')}
                      title={t('home.toolbar.moveEarlierTitle')}
                      onClick={() => handleMoveWidgetOffset(wItem.id, -1)}
                      style={{ padding: '1px 4px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUp" label={t('home.toolbar.moveEarlierLabel')} size={10.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('home.toolbar.moveLaterAria')}
                      title={t('home.toolbar.moveLaterTitle')}
                      onClick={() => handleMoveWidgetOffset(wItem.id, 1)}
                      style={{ padding: '1px 4px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowDown" label={t('home.toolbar.moveLaterLabel')} size={10.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('home.toolbar.hideCardAria', { title: metaTitle })}
                      title={t('home.toolbar.hideCardTitle')}
                      onClick={() => handleToggleWidgetVisible(wItem.id)}
                      style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-danger)' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="eyeOff" label={t('home.toolbar.hideCardLabel')} size={10.5} />
                    </button>
                  </div>
                </div>
              )}

              <div style={{ flex: 1, minHeight: 0 }}>{renderWidgetBody(wItem.id)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function AudioSpaceView({ overview, uiStore, onReloadOverview, compact = false }: Pick<SpaceCommonProps, 'overview' | 'uiStore' | 'onReloadOverview'> & { compact?: boolean }) {
  const { t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [allArchives, setAllArchives] = useState<ArchiveItem[]>([])
  const [loadingArcId, setLoadingArcId] = useState<string | null>(null)
  const getTrackOrder = useListReorder([ui.audioQueue.map((track) => track.id)], uiStore.reorderAudioQueue)

  useEffect(() => {
    if (!compact) void rsApi.listArchives().then((r) => setAllArchives(r.archives)).catch(() => {})
  }, [compact, ui.refreshTick])

  const canConnectEdge = canUseLocalEdgeCompanion()
  const namedMode = ui.buttonDisplayMode === 'text' ? 'text' : 'both'
  const current = ui.audioQueue[ui.currentTrackIndex]
  const sentences = current?.sentences ?? []
  const ttsCfg = ui.ttsConfig ?? CLIENT_DEFAULT_TTS_CONFIG
  const voiceList =
    Array.isArray(ui.ttsVoices) && ui.ttsVoices.length > 0
      ? ui.ttsVoices
      : CLIENT_DEFAULT_TTS_VOICES

  const handleListenAllHighlights = () => {
    const list = overview?.recentHighlights ?? []
    if (list.length === 0) {
      uiStore.showToast(t('home.audio.noHighlightsToast'))
      return
    }
    const combined = list
      .map((h, i) =>
        t('home.audio.highlightDigestItem', {
          index: i + 1,
          title: h.cardTitle || '',
          content: h.content,
          comment: h.comments?.[0]?.content || '',
        }),
      )
      .join(t('home.audio.highlightDigestJoin'))
    uiStore.playTrackNow({
      id: 'highlights-digest',
      title: t('home.audio.highlightDigestTitle', { count: list.length }),
      sourceTitle: overview?.libraryName,
      text: combined,
    }, !compact)
  }

  const activeLyricRef = useCallback((el: HTMLDivElement | null) => {
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [])

  const handlePlayArchive = async (arc: ArchiveItem) => {
    setLoadingArcId(arc.id)
    try {
      const doc = await rsApi.readDocument(arc.id, { includeBinaryText: true })
      // EPUB chapter-by-chapter playlist auto-advance!
      if (arc.itemType === 'epub' && doc.epubSummary && doc.epubSummary.chapters.length > 1) {
        const ch0 = await rsApi.readDocument(arc.id, { chapterIndex: 0, includeBinaryText: true })
        const firstTrackId = `arc:${arc.id}:ch:0`
        uiStore.playTrackNow({
          id: firstTrackId,
          title: `${doc.title} · ${doc.epubSummary.chapters[0]?.title || t('home.audio.chapterFallback', { index: 1 })}`,
          archiveId: arc.id,
          text: ch0.content || doc.content,
        }, !compact)
        // Enqueue subsequent chapters asynchronously so Prev/Next Chapter works seamlessly
        void (async () => {
          const maxCh = Math.min(doc.epubSummary!.chapters.length, 24)
          for (let ci = 1; ci < maxCh; ci++) {
            try {
              const chDoc = await rsApi.readDocument(arc.id, { chapterIndex: ci, includeBinaryText: true })
              if (!uiStore.getSnapshot().audioQueue.some((track) => track.id === firstTrackId)) break
              if (chDoc.content.trim().length > 20) {
                uiStore.enqueueTrack({
                  id: `arc:${arc.id}:ch:${ci}`,
                  title: `${doc.title} · ${doc.epubSummary!.chapters[ci]?.title || t('home.audio.chapterFallback', { index: ci + 1 })}`,
                  archiveId: arc.id,
                  text: chDoc.content,
                })
              }
            } catch {
              /* ignore empty chapter */
            }
          }
        })()
        return
      }

      if (!doc.content.trim()) {
        uiStore.showToast(t('home.audio.noReadableTextToast'))
        return
      }
      uiStore.playTrackNow({
        id: `arc:${arc.id}`,
        title: doc.title,
        archiveId: arc.id,
        text: doc.content,
      }, !compact)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingArcId(null)
    }
  }

  const handleSwitchProvider = async (provider: TtsProviderKind) => {
    if (provider === 'https' && !ttsCfg.httpsEndpoint.trim()) {
      uiStore.navigateToSettings('tts', { ttsSubTab: 'https', focusSection: 'tts-https' })
      uiStore.showToast(t('home.audio.needHttpsConfigToast'))
      return
    }
    const res = await rsApi.updateConfig({ tts: { provider } })
    uiStore.syncRuntimeConfig(res.config.tts, res.config.ttsRate, res.config.quickTemplates)
    await onReloadOverview()
    uiStore.showToast(
      provider === 'edge'
        ? t('home.audio.switchedEdgeToast')
        : provider === 'https'
          ? t('home.audio.switchedHttpsToast')
          : t('home.audio.switchedBrowserToast'),
    )
  }

  const handleSelectEdgeVoice = async (edgeVoice: string) => {
    const res = await rsApi.updateConfig({ tts: { edgeVoice } })
    uiStore.syncRuntimeConfig(res.config.tts, res.config.ttsRate, res.config.quickTemplates)
  }

  const shelfList = allArchives.length > 0 ? allArchives : (overview?.recentArchives ?? [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Neural Studio Player Deck */}
      <div className={compact ? "rs-card rs-controls-compact" : "rs-card"} style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: compact ? 8 : 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <SpaceIcon uiStore={uiStore} name="audio" size={16} />
              <span>{compact ? t('home.audio.miniTitle') : t('nav.spaces.audio')}</span>
            </div>
            {!compact && <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3 }}>
              {t('home.audio.subtitle')}
            </div>}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="rs-segmented" style={{ flexWrap: 'wrap', maxWidth: '100%' }}>
              {(
                [
                  ['edge', 'volume', t('home.audio.providerEdge')],
                  ['https', 'cloud', t('home.audio.providerHttps')],
                  ['browser', 'monitor', t('home.audio.providerBrowser')],
                ] as const
              ).map(([p, ic, label]) => (
                <button
                  key={p}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ttsCfg.provider === p ? 'true' : 'false'}
                  aria-label={label}
                  title={t('home.audio.switchProviderTitle', { label })}
                  onClick={() => void handleSwitchProvider(p)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
                </button>
              ))}
            </div>

            {ttsCfg.provider === 'edge' && (
              <>
                <select
                  className="rs-input"
                  aria-label={t('home.audio.edgeVoiceAria')}
                  value={ttsCfg.edgeVoice}
                  onChange={(e) => void handleSelectEdgeVoice(e.target.value)}
                  style={{ fontSize: 12, padding: '5px 9px' }}
                >
                  {voiceList.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                {ui.edgeCompanion?.activated ? (
                  <span
                    title={t('home.audio.edgeOnlineTitle')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11.5,
                      padding: '4px 10px',
                      borderRadius: 99,
                      background: 'var(--rs-accent-soft)',
                      color: 'var(--rs-accent)',
                      fontWeight: 600,
                    }}
                  >
                    <span className="rs-status-dot" data-tone="online" />
                    <span>{t('home.audio.edgeOnlineLabel')}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('home.audio.connectEdgeLabel')}
                    disabled={!canConnectEdge}
                    onClick={() => void uiStore.openEdgeCompanionInBrowser()}
                    title={t('home.audio.connectEdgeTitle')}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="arrowUpRight"
                      label={t('home.audio.connectEdgeLabel')}
                      size={11.5}
                    />
                  </button>
                )}
              </>
            )}

            {ttsCfg.provider === 'https' && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('home.audio.configHttpsAria')}
                onClick={() => uiStore.navigateToSettings('tts', { ttsSubTab: 'https', focusSection: 'tts-https' })}
                title={t('home.audio.configHttpsTitle')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="settings"
                  label={`${ttsCfg.httpsModel || 'AI TTS'} · ${ttsCfg.httpsVoice || 'default'}`}
                  size={11.5}
                />
              </button>
            )}

            {!compact && <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('home.audio.listenAllHighlights')}
              title={t('home.audio.listenAllHighlightsTitle')}
              onClick={handleListenAllHighlights}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="play" label={t('home.audio.listenAllHighlights')} size={12.5} />
            </button>}
          </div>
        </div>

        {ttsCfg.provider === 'edge' && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'rgba(217, 119, 6, 0.09)',
              border: '1px solid rgba(217, 119, 6, 0.28)',
              fontSize: 12,
              color: 'var(--rs-ink-2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span>{canConnectEdge
              ? t('home.audio.edgeBannerSupported')
              : t('home.audio.edgeBannerWebUnsupported')}</span>
          </div>
        )}

        {/* Transport & Progress Bar */}
        <div
          style={{
            padding: compact ? 8 : '16px 18px',
            borderRadius: 'var(--rs-radius-ctrl)',
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0 }}>
              <div
                style={{
                  width: compact ? 28 : 44,
                  height: compact ? 28 : 44,
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-primary-bg)',
                  color: 'var(--rs-primary-fg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <SpaceIcon uiStore={uiStore} name="audio" size={19} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="rs-display" style={{ fontWeight: 600, fontSize: 14.5, color: 'var(--rs-ink-1)' }}>
                  {current ? current.title : t('home.audio.noTrackPlaying')}
                </div>
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3 }}>
                  {current
                    ? t('home.audio.statusLine', {
                        state: ui.isLoadingAudio
                          ? t('home.audio.stateSynthesizing')
                          : ui.isPlaying
                            ? t('home.audio.statePlaying')
                            : t('home.audio.statePaused'),
                        current: ui.currentSentenceIndex + 1,
                        total: Math.max(1, sentences.length),
                        queuePart: ui.audioQueue.length > 1
                          ? t('home.audio.statusQueuePart', {
                              current: ui.currentTrackIndex + 1,
                              total: ui.audioQueue.length,
                            })
                          : '',
                        fallbackPart: ui.ttsFallbackActive ? t('home.audio.statusFallbackPart') : '',
                      })
                    : compact ? t('home.audio.idleHintCompact') : t('home.audio.idleHintFull')}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              {(compact || ui.audioQueue.length > 1) && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={ui.currentTrackIndex <= 0}
                  aria-label={t('home.audio.prevChapter')}
                  onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex - 1)}
                  title={t('home.audio.prevChapterTitle')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="chevronLeft" label={t('home.audio.prevChapter')} size={12} />
                </button>
              )}

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={!current}
                aria-label={t('home.audio.prevSentenceAria')}
                onClick={() => uiStore.stepSentence(-1)}
                title={t('home.audio.prevSentenceAria')}
                style={{ padding: '6px 9px' }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="skipBack" label={t('home.audio.prevSentenceShort')} size={13} />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={ui.isPlaying ? t('home.audio.pauseLabel') : t('home.audio.playLabel')}
                title={ui.isPlaying ? t('home.audio.pauseLabel') : t('home.audio.playLabel')}
                onClick={uiStore.togglePlayPause}
                disabled={!current}
                style={{ padding: '7px 15px' }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={ui.isPlaying ? 'pause' : 'play'}
                  label={ui.isPlaying ? t('home.audio.pauseLabel') : t('home.audio.playLabel')}
                  size={13}
                />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={!current}
                aria-label={t('home.audio.nextSentenceAria')}
                onClick={() => uiStore.stepSentence(1)}
                title={t('home.audio.nextSentenceAria')}
                style={{ padding: '6px 9px' }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="skipForward" label={t('home.audio.nextSentenceShort')} size={13} />
              </button>

              {(compact || ui.audioQueue.length > 1) && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={ui.currentTrackIndex + 1 >= ui.audioQueue.length}
                  aria-label={t('home.audio.nextChapter')}
                  onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex + 1)}
                  title={t('home.audio.nextChapterTitle')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="chevronRight"
                    label={t('home.audio.nextChapter')}
                    size={12}
                    iconPosition="right"
                  />
                </button>
              )}

              <div className="rs-segmented" style={{ flexWrap: 'wrap', maxWidth: '100%' }}>
                {([0.75, 1.0, 1.25, 1.5, 2.0, 2.5] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="rs-segmented-item rs-num"
                    data-active={ui.speechRate === r ? 'true' : 'false'}
                    aria-label={t('home.audio.rateAria', { rate: r })}
                    title={t('home.audio.rateTitle', { rate: r })}
                    onClick={() => uiStore.setSpeechRate(r)}
                    style={{ padding: '4px 7px', fontSize: 11.5 }}
                  >
                    <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="gauge" label={`${r}x`} size={11} />
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={ui.audioQueueAutoContinue ? 'true' : 'false'}
                aria-label={t('home.audio.autoContinueAria')}
                title={
                  ui.audioQueueAutoContinue
                    ? t('home.audio.autoContinueOnTitle')
                    : t('home.audio.autoContinueOffTitle')
                }
                onClick={() => {
                  const next = !ui.audioQueueAutoContinue
                  void rsApi.updateConfig({ audioQueueAutoContinue: next }).then(() => {
                    uiStore.setAudioQueueAutoContinueLocal(next)
                  }).catch((error: Error) => uiStore.showToast(error.message))
                }}
                style={{ fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="refresh"
                  label={ui.audioQueueAutoContinue ? t('home.audio.autoContinueOnLabel') : t('home.audio.autoContinueOffLabel')}
                  size={11.5}
                />
              </button>

              {!compact && ui.audioQueue.length > 0 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('home.audio.clearQueueAria')}
                  title={t('home.audio.clearQueueTitle')}
                  onClick={uiStore.clearAudioQueue}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('home.audio.clearQueueLabel')} size={12} />
                </button>
              )}
            </div>
          </div>

          {current && sentences.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                {t('home.audio.sentenceIndexPrefix', { index: ui.currentSentenceIndex + 1 })}
              </span>
              <input
                type="range"
                aria-label={t('home.audio.sentenceSeekAria')}
                min={0}
                max={Math.max(0, sentences.length - 1)}
                value={ui.currentSentenceIndex}
                onChange={(e) => uiStore.seekToSentence(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--rs-accent)' }}
              />
              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                {t('home.audio.sentenceTotalSuffix', { total: sentences.length })}
              </span>
            </div>
          )}

          <details open={compact ? undefined : true}>
            <summary style={{ cursor: 'pointer', fontSize: 12 }}>{t('home.audio.queueSummary', { count: ui.audioQueue.length })}</summary>
            <div style={{ display: 'grid', gap: 4, marginTop: 6, maxHeight: 180, overflowY: 'auto' }}>
              {ui.audioQueue.map((track, index) => {
                const row = getTrackOrder(track.id)
                const reorderProps = { row, label: track.title, mode: ui.buttonDisplayMode, iconStyle: ui.iconStyle }
                return (
                  <div key={track.id} {...row.target} style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                    {row.handle.draggable && <ReorderHandle {...reorderProps} />}
                    <button type="button" className="rs-btn rs-btn-pill rs-queue-track"
                      data-active={index === ui.currentTrackIndex}
                      aria-pressed={index === ui.currentTrackIndex}
                      title={track.title} onClick={() => uiStore.selectQueueIndex(index)}
                      style={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', paddingInline: 6 }}>
                      <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="audio" label={`${index + 1}. ${track.title}`} />
                    </button>
                    {ui.audioQueue.length > 1 && <ReorderArrows {...reorderProps} />}
                    <button type="button" className="rs-btn rs-btn-ghost"
                      aria-label={t('home.audio.removeFromQueueAria', { title: track.title })} title={t('home.audio.removeFromQueueAria', { title: track.title })}
                      onClick={() => uiStore.removeAudioTrack(track.id)} style={{ paddingInline: 6 }}>
                      <RsIcon name="close" mode={ui.iconStyle} size={12} />
                    </button>
                  </div>
                )
              })}
            </div>
            {compact && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
              {ui.audioQueue.length > 0
                ? <button type="button" className="rs-btn rs-btn-ghost" aria-label={t('home.audio.clearQueueAria')}
                    title={t('home.audio.clearQueueTitle')} onClick={uiStore.clearAudioQueue}>
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('home.audio.clearQueueLabel')} />
                  </button>
                : <>
                    <button type="button" className="rs-btn rs-btn-primary" aria-label={t('home.audio.listenAllHighlights')}
                      title={t('home.audio.listenAllHighlightsTitle')} onClick={handleListenAllHighlights}>
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="play" label={t('home.audio.listenAllHighlightsShort')} />
                    </button>
                    {shelfList[0] && <button type="button" className="rs-btn rs-btn-secondary"
                      aria-label={t('home.audio.playRecentArchive')} title={shelfList[0].title}
                      disabled={loadingArcId !== null} onClick={() => void handlePlayArchive(shelfList[0])}>
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('home.audio.playRecentArchive')} />
                    </button>}
                  </>}
            </div>}
          </details>
        </div>

        {/* Live Click-to-Seek & Auto-Scrolling Lyric Transcript */}
        {current && sentences.length > 0 && (
          <div
            className="rs-scroll"
            style={{
              maxHeight: compact ? 112 : 220,
              overflowY: 'auto',
              padding: '10px 12px',
              borderRadius: 'var(--rs-radius-ctrl)',
              border: '1px solid var(--rs-border)',
              background: 'var(--rs-surface)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {sentences.map((sent, idx) => {
              if (compact && idx !== ui.currentSentenceIndex) return null
              const active = idx === ui.currentSentenceIndex
              return (
                <div
                  key={idx}
                  ref={active && !compact ? activeLyricRef : undefined}
                  onClick={() => uiStore.seekToSentence(idx)}
                  className="rs-reading"
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontSize: 13,
                    lineHeight: 1.65,
                    background: active ? 'var(--rs-accent-soft)' : 'transparent',
                    borderLeft: active ? '3px solid var(--rs-accent)' : '3px solid transparent',
                    fontWeight: active ? 600 : 400,
                    color: active ? 'var(--rs-ink-1)' : 'var(--rs-ink-2)',
                    transition: 'background-color 120ms ease',
                  }}
                >
                  {sent}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Multi-Format Bookshelf Full-Book Playlist with Real Covers */}
      {!compact && <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
          <SpaceIcon uiStore={uiStore} name="archive" size={14.5} />
          <span>{t('home.audio.shelfHeading')}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {shelfList.map((arc, idx) => (
            <div
              key={arc.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '9px 12px',
                borderRadius: 'var(--rs-radius-ctrl)',
                border: '1px solid var(--rs-border)',
                background: 'var(--rs-surface-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                <BookCoverThumb title={arc.title} archive={arc} seedIndex={idx} size="sm" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        fontSize: 10,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'var(--rs-accent-soft)',
                        color: 'var(--rs-accent)',
                        fontWeight: 600,
                      }}
                    >
                      {String(arc.itemType || 'markdown').toUpperCase()}
                    </span>
                    <span className="rs-display" style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {arc.title}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--rs-ink-3)',
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {arc.summary}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={loadingArcId === arc.id}
                  aria-label={t('home.audio.playArchiveAria', { title: arc.title })}
                  title={t('home.audio.playArchiveTitle', { title: arc.title })}
                  onClick={() => void handlePlayArchive(arc)}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="play"
                    label={loadingArcId === arc.id ? t('home.audio.extractingLabel') : t('home.audio.playNowLabel')}
                    size={12}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('home.audio.enqueueArchiveAria', { title: arc.title })}
                  title={t('home.audio.enqueueArchiveTitle', { title: arc.title })}
                  onClick={() => {
                    void rsApi.readDocument(arc.id, { includeBinaryText: true }).then((doc) => {
                      uiStore.enqueueTrack({
                        id: `arc:${arc.id}`,
                        title: doc.title,
                        archiveId: arc.id,
                        text: doc.content,
                      })
                    })
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('home.audio.enqueueLabel')} size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>}
    </div>
  )
}

export function DataSpaceView({ overview, uiStore, onReloadOverview }: SpaceCommonProps) {
  const { t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GlobalSearchResult | null>(null)
  const [searching, setSearching] = useState(false)
  const [exportingZip, setExportingZip] = useState(false)
  const [importDrawerOpen, setImportDrawerOpen] = useState(false)
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge')
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null)
  const [importingBackup, setImportingBackup] = useState(false)
  const [confirmReplaceReady, setConfirmReplaceReady] = useState(false)
  const [resetActivityOpen, setResetActivityOpen] = useState(false)
  const [resetWithPomodoro, setResetWithPomodoro] = useState(false)
  const [clearingActivity, setClearingActivity] = useState(false)

  useEffect(() => {
    if (!ui.backupRestoreRequested) return
    setRestoreMode('merge')
    setConfirmReplaceReady(false)
    setResetActivityOpen(false)
    setImportDrawerOpen(true)
    uiStore.consumeBackupRestore()
  }, [ui.backupRestoreRequested, uiStore])

  const isStandalone = overview?.isStandaloneMode !== false

  const handleSearch = async (q: string) => {
    setQuery(q)
    setSearching(true)
    try {
      const res = await rsApi.globalSearch(q)
      setResults(res)
    } finally {
      setSearching(false)
    }
  }

  const handleDownloadJsonSnapshot = async () => {
    const bundle = await rsApi.exportBackup()
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `readingspace-snapshot-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(t('home.data.jsonExportedToast'))
  }

  const handleDownloadFullZipBackup = async () => {
    setExportingZip(true)
    try {
      const blob = await rsApi.downloadFullLibraryZip()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `readingspace-library-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
      URL.revokeObjectURL(url)
      uiStore.showToast(t('home.data.zipExportedToast'))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setExportingZip(false)
    }
  }

  const handleExecuteImportBackup = async () => {
    if (!pendingRestoreFile) return
    if (restoreMode === 'replace' && !confirmReplaceReady) {
      setConfirmReplaceReady(true)
      return
    }
    setImportingBackup(true)
    try {
      const lower = pendingRestoreFile.name.toLowerCase()
      let res
      if (lower.endsWith('.zip')) {
        res = await rsApi.uploadBackupZip(pendingRestoreFile, restoreMode)
      } else {
        const rawText = await pendingRestoreFile.text()
        const parsed = JSON.parse(rawText) as Record<string, unknown>
        res = await rsApi.importBackupJson(parsed, restoreMode)
      }
      setPendingRestoreFile(null)
      setConfirmReplaceReady(false)
      setImportDrawerOpen(false)
      uiStore.bumpRefresh()
      await onReloadOverview()
      uiStore.showToast(
        t('home.data.restoreSuccessToast', {
          mode: res.result.mode === 'replace' ? t('home.data.restoreModeReplace') : t('home.data.restoreModeMerge'),
          archives: res.result.counts.archives,
          files: res.result.restoredFiles,
          highlights: res.result.counts.highlights,
          mindMaps: res.result.counts.mindMaps,
        }),
      )
    } catch (err) {
      uiStore.showToast(t('home.data.restoreFailedToast', { error: err instanceof Error ? err.message : String(err) }))
    } finally {
      setImportingBackup(false)
    }
  }

  const handleResetReadingActivity = async () => {
    if (clearingActivity) return
    setClearingActivity(true)
    try {
      await rsApi.clearActivity({ includePomodoroHistory: resetWithPomodoro })
      setResetActivityOpen(false)
      setResetWithPomodoro(false)
      uiStore.bumpRefresh()
      await onReloadOverview()
      uiStore.showToast(
        resetWithPomodoro
          ? t('home.data.activityResetWithPomodoroToast')
          : t('home.data.activityResetToast'),
      )
    } catch (err) {
      uiStore.showToast(t('home.data.activityResetFailedToast', { error: err instanceof Error ? err.message : String(err) }))
    } finally {
      setClearingActivity(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="rs-page-header">
        <div className="rs-toolbar-row" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: '1 1 320px', minWidth: 0 }}>
            <input
              type="search"
              className="rs-input"
              value={query}
              onChange={(e) => void handleSearch(e.target.value)}
              placeholder={t('home.data.searchPlaceholder')}
              style={{ flex: '1 1 240px', minWidth: 0 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('home.data.searchAria')}
              title={t('home.data.searchTitle')}
              onClick={() => void handleSearch(query)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="search"
                label={searching ? t('home.data.searchingLabel') : t('home.data.searchLabel')}
                size={12.5}
              />
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={exportingZip}
              aria-label={t('home.data.exportZipAria')}
              title={t('home.data.exportZipTitle')}
              onClick={() => void handleDownloadFullZipBackup()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="download"
                label={exportingZip ? t('home.data.exportingZipLabel') : t('home.data.exportZipLabel')}
                size={12}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('home.data.exportJsonAria')}
              title={t('home.data.exportJsonTitle')}
              onClick={() => void handleDownloadJsonSnapshot()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="fileText"
                label={t('home.data.exportJsonLabel')}
                size={12}
              />
            </button>
            <button
              type="button"
              className={importDrawerOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
              disabled={!isStandalone}
              aria-label={t('home.data.importBackupAria')}
              title={
                isStandalone
                  ? t('home.data.importBackupTitleStandalone')
                  : t('home.data.importBackupTitleMounted')
              }
              onClick={() => {
                setImportDrawerOpen((v) => !v)
                setResetActivityOpen(false)
                setConfirmReplaceReady(false)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="archiveRestore"
                label={t('home.data.importBackupLabel')}
                size={12}
              />
            </button>
            <button
              type="button"
              className={resetActivityOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
              disabled={!isStandalone}
              aria-label={t('home.data.resetActivityAria')}
              title={
                isStandalone
                  ? t('home.data.resetActivityTitleStandalone')
                  : t('home.data.resetActivityTitleMounted')
              }
              onClick={() => {
                setResetActivityOpen((v) => !v)
                setImportDrawerOpen(false)
                setConfirmReplaceReady(false)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="refresh"
                label={t('home.data.resetActivityLabel')}
                size={12}
              />
            </button>
          </div>
        </div>

        {resetActivityOpen && isStandalone && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border-strong)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              {t('home.data.resetPanelHeading')}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--rs-ink-2)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={resetWithPomodoro}
                  onChange={(e) => setResetWithPomodoro(e.target.checked)}
                />
                <span>{t('home.data.resetWithPomodoroLabel')}</span>
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('home.data.cancelResetAria')}
                  title={t('home.data.cancelResetTitle')}
                  onClick={() => {
                    setResetActivityOpen(false)
                    setResetWithPomodoro(false)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  disabled={clearingActivity}
                  aria-label={t('home.data.confirmResetAria')}
                  title={t('home.data.confirmResetTitle')}
                  onClick={() => void handleResetReadingActivity()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="trash"
                    label={clearingActivity ? t('home.data.resettingLabel') : t('home.data.confirmResetLabel')}
                    size={12}
                  />
                </button>
              </div>
            </div>
          </div>
        )}

        {importDrawerOpen && isStandalone && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border-strong)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              {t('home.data.importPanelHeading')}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label className="rs-btn rs-btn-secondary" style={{ cursor: 'pointer' }}>
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="upload"
                    label={pendingRestoreFile ? pendingRestoreFile.name : t('home.data.chooseBackupFile')}
                    size={12.5}
                  />
                  <input
                    type="file"
                    accept=".zip,.json,application/zip,application/json"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null
                      e.target.value = ''
                      setPendingRestoreFile(f)
                      setConfirmReplaceReady(false)
                    }}
                    style={{ display: 'none' }}
                  />
                </label>

                <div className="rs-segmented" style={{ padding: 2 }}>
                  <button
                    type="button"
                    className="rs-segmented-item"
                    data-active={restoreMode === 'merge' ? 'true' : 'false'}
                    aria-label={t('home.data.restoreModeMerge')}
                    title={t('home.data.mergeModeTitle')}
                    onClick={() => {
                      setRestoreMode('merge')
                      setConfirmReplaceReady(false)
                    }}
                    style={{ padding: '3px 9px', fontSize: 11.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('home.data.mergeModeLabel')} size={11.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-segmented-item"
                    data-active={restoreMode === 'replace' ? 'true' : 'false'}
                    aria-label={t('home.data.restoreModeReplace')}
                    title={t('home.data.replaceModeTitle')}
                    onClick={() => {
                      setRestoreMode('replace')
                      setConfirmReplaceReady(false)
                    }}
                    style={{ padding: '3px 9px', fontSize: 11.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('home.data.replaceModeLabel')} size={11.5} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('home.data.cancelImportAria')}
                  title={t('home.data.cancelImportTitle')}
                  onClick={() => {
                    setImportDrawerOpen(false)
                    setPendingRestoreFile(null)
                    setConfirmReplaceReady(false)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
                </button>
                <button
                  type="button"
                  className={restoreMode === 'replace' && confirmReplaceReady ? 'rs-btn rs-btn-danger-solid' : 'rs-btn rs-btn-primary'}
                  disabled={!pendingRestoreFile || importingBackup}
                  aria-label={t('home.data.startImportAria')}
                  title={t('home.data.startImportTitle')}
                  onClick={() => void handleExecuteImportBackup()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={
                      importingBackup
                        ? t('home.data.restoringLabel')
                        : restoreMode === 'replace' && confirmReplaceReady
                          ? t('home.data.confirmReplaceLabel')
                          : restoreMode === 'replace'
                            ? t('home.data.replaceNeedConfirmLabel')
                            : t('home.data.startMergeLabel')
                    }
                    size={12}
                  />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        {(
          [
            ['highlight', t('home.data.styleCardHighlight', { label: resolveColorToken('yellow', ui.colorLabels).label }), overview?.byStyle.highlight ?? 0, COLOR_TOKENS.yellow.hex],
            ['underline', t('home.data.styleCardUnderline', { label: resolveColorToken('green', ui.colorLabels).label }), overview?.byStyle.underline ?? 0, COLOR_TOKENS.green.hex],
            ['wavy', t('home.data.styleCardWavy', { label: resolveColorToken('purple', ui.colorLabels).label }), overview?.byStyle.wavy ?? 0, COLOR_TOKENS.purple.hex],
          ] as const
        ).map(([k, label, count, dotColor]) => (
          <div key={k} className="rs-card" style={{ padding: '13px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--rs-ink-2)' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor }} />
              <span>{label}</span>
            </div>
            <div className="rs-num" style={{ fontSize: 24, fontWeight: 650, marginTop: 6 }}>
              {count}
            </div>
          </div>
        ))}
      </div>

      {results && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--rs-ink-2)' }}>
            {t('home.data.searchHitSummary', {
              archives: results.archives.length,
              highlights: results.highlights.length,
              quickNotes: results.quickNotes.length,
              mindMaps: results.mindMaps.length,
              charts: (results.visualCharts ?? []).length,
            })}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {results.archives.map((a) => (
              <div
                key={a.id}
                onClick={() => uiStore.navigateToReader(a.id)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  background: 'var(--rs-surface-subtle)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <SpaceIcon uiStore={uiStore} name="archive" size={13.5} />
                  <span>{t('home.data.resultArchiveTitle', { title: a.title })}</span>
                </span>
                {a.summary && <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}> — {a.summary}</span>}
              </div>
            ))}
            {results.highlights.map((h) => (
              <div
                key={h.id}
                onClick={() => uiStore.navigateToReader(h.archiveId || h.filePath, h.content)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  background: 'var(--rs-surface-subtle)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 6 }}>
                  <SpaceIcon uiStore={uiStore} name="highlights" size={13.5} />
                  <span>{t('home.data.resultHighlightTitle', { title: h.cardTitle || h.sourceTitle || t('home.data.resultHighlightFallback') })}</span>
                </span>
                <span className="rs-reading">“{h.content}”</span>
              </div>
            ))}
            {results.quickNotes.map((qn) => (
              <div
                key={qn.clientNoteId}
                onClick={() => uiStore.navigateToQuickNote(qn.clientNoteId, qn.kind)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  background: 'var(--rs-surface-subtle)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 6 }}>
                  <SpaceIcon uiStore={uiStore} name="synapse" size={13.5} />
                  <span>
                    {qn.kind === 'todo'
                      ? t('home.data.resultTodoPrefix', { title: qn.title })
                      : t('home.data.resultNotePrefix', { title: qn.title })}
                  </span>
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--rs-ink-2)' }}>{qn.content.slice(0, 120)}</span>
              </div>
            ))}
            {results.mindMaps.map((m) => (
              <div
                key={`${m.docId}:${m.nodeId}`}
                onClick={() => uiStore.navigateToMindMap(m.docId, m.nodeId)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  background: 'var(--rs-surface-subtle)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 6 }}>
                  <SpaceIcon uiStore={uiStore} name="mind" size={13.5} />
                  <span>{t('home.data.resultMindPrefix', { title: m.docTitle })}</span>
                </span>
                <span>{m.nodeText}</span>
              </div>
            ))}
            {(results.visualCharts ?? []).map((ch) => (
              <div
                key={ch.id}
                onClick={() => uiStore.navigateToVisualCharts({ subTab: 'saved', focusChartId: ch.id })}
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  background: 'var(--rs-surface-subtle)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 6 }}>
                  <SpaceIcon uiStore={uiStore} name="charts" size={13.5} />
                  <span>{t('home.data.resultChartPrefix', { title: ch.title })}</span>
                </span>
                {ch.summary && <span style={{ fontSize: 12.5, color: 'var(--rs-ink-2)' }}>{ch.summary}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
