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

const HOME_WIDGET_CATALOG: ReadonlyArray<{
  id: HomeWidgetId
  title: string
  desc: string
  icon: RsIconName
}> = [
  { id: 'stats-overview', title: '知识空间总览指标', desc: '藏书、摘录卡片、闪念待办与思维导图四维实时统计', icon: 'home' },
  { id: 'pomodoro-clock', title: '番茄时钟', desc: '支持绑定在读文献、到点提示音与弹出独立悬浮小钟', icon: 'timer' },
  { id: 'daily-goals', title: '今日阅读目标与打卡', desc: '每日专注时长与摘录目标进度条，支持一键可逆打卡', icon: 'target' },
  { id: 'pomodoro-board', title: '番茄专注记录板', desc: '按流水与书籍排行展示每次专注时长与中断记录', icon: 'data' },
  { id: 'vocab-flashcard', title: '生词闪卡速测', desc: '无需跳页，直接在主页点击翻卡自测待复习词条与摘录卡', icon: 'vocab' },
  { id: 'recent-reading', title: '最近在读', desc: '展示近期阅读的文献封面与进度，点击直达阅读器', icon: 'reader' },
  { id: 'daily-review', title: '每日漫步 · 卡片重温', desc: '随机唤醒历史摘录卡片，支持换一张漫步、原地追加新感悟或纯净加入对话', icon: 'dice' },
  { id: 'quick-capture', title: '闪念速记捕获', desc: '随时记录一闪而过的阅读思考或设为阅读待办', icon: 'synapse' },
  { id: 'mini-audio', title: '迷你播放器', desc: '控制当前朗读队列、语速与上下句，或一键续听最近书稿', icon: 'audio' },
  { id: 'synapse-preview', title: '速记板暂存预览', desc: '预览速记板中的灵感碎片并一键组装发送至对话框', icon: 'inbox' },
  { id: 'mind-tags', title: '近期导图与高频标签', desc: '快速打开最近编辑的思维导图及高频 #标签 摘录', icon: 'mind' },
  { id: 'activity-heatmap', title: '阅读与思考律动热力图', desc: '支持 S/M/L 宽度自适应（最高 52 周整年坐标）与 6 套配色切换', icon: 'flame' },
]

export function HomeSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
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
        tags: [isTodo ? '待办' : '闪念'],
        ...(isTodo ? reminder : {}),
      })
      setQuickText('')
      setReminder(DEFAULT_TODO_REMINDER)
      uiStore.showToast(isTodo ? '已添加阅读待办' : '已存入闪念速记')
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
    uiStore.showToast('已按网格密度自动紧凑排列主页小组件')
  }

  const statCards: Array<{
    label: string
    value: string | number
    sub: string
    space: 'archive' | 'highlights' | 'synapse' | 'mind'
    icon: RsIconName
  }> = [
    {
      label: '藏书文献',
      value: overview?.totalArchives ?? 0,
      sub: `在读 ${overview?.readingArchives ?? 0} · 已读 ${overview?.finishedArchives ?? 0}`,
      space: 'archive',
      icon: 'archive',
    },
    {
      label: '摘录卡片',
      value: overview?.totalHighlights ?? 0,
      sub: `高亮 ${overview?.byStyle?.highlight ?? 0} · 下划 ${overview?.byStyle?.underline ?? 0} · 波浪 ${overview?.byStyle?.wavy ?? 0}`,
      space: 'highlights',
      icon: 'highlights',
    },
    {
      label: '闪念待办',
      value: overview?.totalQuickNotes ?? 0,
      sub: `待办 ${overview?.pendingTodos ?? 0} · 速记板 ${overview?.totalSynapseItems ?? 0}`,
      space: 'synapse',
      icon: 'synapse',
    },
    {
      label: '思维导图',
      value: `${overview?.totalMindMaps ?? 0} / ${overview?.streakDays ?? 0}d`,
      sub: '知识结构化图谱与活跃天数',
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
      uiStore.showToast(pool.length === 1 ? '当前卡片库仅有 1 张卡片' : '暂无可漫步的摘录卡片')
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
      uiStore.showToast('已将新感悟追加至该摘录卡片')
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
          ticks.push({ col: idx, label: `${m}月` })
        }
        lastMonth = m
      }
    })
    return ticks
  }, [heatmapWeeks])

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
                key={c.label}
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
              title="最近在读"
              badge={(overview?.recentArchives ?? []).length || undefined}
              actions={
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost rs-action-link"
                  aria-label="查看全部藏书文献"
                  title="查看全部藏书文献"
                  onClick={() => uiStore.setActiveSpace('archive')}
                  style={{ padding: '4px 8px', fontSize: 12 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label="全部藏书"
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
                    书架暂空，点击右上角「导入文章 / 新建」开启第一篇深度阅读。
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
              title="闪念速记"
              actions={<span className="rs-kbd">{primaryModifierLabel()} + Enter 速存</span>}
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
                  placeholder="记录一闪而过的阅读思考、质疑或待查问题..."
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
                    aria-label={isTodo ? '当前为阅读待办' : '设为阅读待办'}
                    title={isTodo ? '当前为阅读待办（点击切换回普通闪念）' : '点击设为阅读待办'}
                    onClick={() => setIsTodo((v) => !v)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="check"
                      label={isTodo ? '阅读待办' : '设为待办'}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    disabled={!quickText.trim() || savingQuick}
                    aria-label="存入空间"
                    title="保存到闪念速记空间"
                    onClick={() => void handleQuickCapture()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="存入空间" size={12} />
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
              title="每日漫步 · 卡片重温"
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
                    出自《{String(review.sourceTitle || review.filePath || '未命名文献').split('/').pop()}》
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
                          批注：{cmt.content}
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
                        placeholder="写下重读这张卡片的新感悟或批注…"
                        style={{ width: '100%', fontSize: 12, resize: 'vertical' }}
                        autoFocus
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label="取消批注"
                          title="取消"
                          onClick={() => setReviewNoteOpen(false)}
                          style={{ padding: '2px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          disabled={!reviewNoteDraft.trim() || savingReviewNote}
                          aria-label="保存新感悟"
                          title="保存新感悟到原卡片"
                          onClick={() => void handleSaveReviewNote()}
                          style={{ padding: '2px 10px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存感悟" size={11} />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="rs-controls-compact" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label="定位原文阅读"
                      title="跳转到文献原文位置阅读"
                      onClick={() => uiStore.navigateToReader(review.archiveId || review.filePath, review.content)}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="reader"
                        label="定位原文阅读"
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label="换一张漫步卡片"
                      title="随机漫步切换下一张历史摘录卡片"
                      onClick={() => void handleShuffleReviewCard()}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="dice"
                        label="换一张"
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={reviewNoteOpen ? 'true' : 'false'}
                      aria-label="追加新感悟"
                      title="原地写下重读体会并追加回原摘录卡片"
                      onClick={() => setReviewNoteOpen((v) => !v)}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="pencil"
                        label="追加新感悟"
                        size={11.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label="加入速记"
                      title="一键将该卡片加入速记板备用"
                      onClick={async () => {
                        await rsApi.upsertSynapse({
                          title: review.cardTitle || review.content.slice(0, 22),
                          content: `“${review.content}”`,
                          sourceTitle: review.sourceTitle,
                          selected: true,
                        })
                        uiStore.revealSynapseSmart()
                        await onReloadOverview()
                        uiStore.showToast('已加入速记')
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
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label="加入对话框"
                      title="将该卡片内容纯净插入对话输入框自由提问（不预设提示词）"
                      onClick={() =>
                        onInsertToComposer(
                          {
                            id: `hl:${review.id}`,
                            label: `摘录卡 · ${(review.cardTitle || review.content).slice(0, 14)}`,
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
                        label="加入对话框"
                        size={11.5}
                      />
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>
                  在阅读器中划下第一条句子后，这里将随时唤醒旧知。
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
              title="速记板暂存"
              badge={synapseItems.length || undefined}
              actions={
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost rs-action-link"
                  aria-label="打开速记板"
                  title="进入速记板组装或转为闪念待办"
                  onClick={() => uiStore.setActiveSpace('synapse')}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label="闪念速记"
                    size={12}
                    iconPosition="right"
                  />
                </button>
              }
            />

            <div className="rs-card-body">
              {synapseItems.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '8px 0' }}>
                  速记板暂空。阅读时点击「速记」可将跨书片段暂存至此组装提问。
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
                      aria-label="全部组装填入对话框"
                      title="将当前速记板条目组装填入 DSH 对话框"
                      onClick={() => {
                        const active = synapseItems.filter((s) => !s.completedAt)
                        if (active.length === 0) return
                        onInsertToComposer({
                          id: `syn-home:${Date.now()}`,
                          label: `速记组装 (${active.length})`,
                          serializedBlock: active.map((x, idx) => `${idx + 1}. ${x.content}`).join('\n\n'),
                        })
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowUpRight"
                        label={`组装发至对话 (${synapseItems.length})`}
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
              title="近期导图与高频标签"
              badge={(overview?.mindMaps ?? []).length || undefined}
              actions={
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost rs-action-link"
                  aria-label="打开思维导图空间"
                  title="前往思维导图空间"
                  onClick={() => uiStore.setActiveSpace('mind')}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label="全部导图"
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
                      {(m.root?.children?.length ?? 0)} 主支
                    </span>
                  </div>
                ))}
              </div>
              <TagDisclosure ui={ui} label="高频标签" count={topTags.length}>
                <div className="rs-tag-list">
                  {topTags.map(([t, count]) => (
                    <button
                      key={t}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={`查看标签 #${t}`}
                      title={`前往摘录卡片并筛选 #${t}`}
                      onClick={() => uiStore.navigateToHighlights({ subView: 'cards', tagFilter: t })}
                      style={{ padding: '2px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${t} (${count})`} size={10.5} />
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
              title="阅读与思考律动"
              badge={`活跃 ${overview?.streakDays ?? 0}d`}
              actions={
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                    过去 {effectiveWeekCount} 周
                  </span>
                  <div
                    role="group"
                    aria-label="切换热力图配色"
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
                          aria-label={`热力图配色：${pal.name}`}
                          title={`热力图配色：${pal.name}`}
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
                        gridTemplateColumns: `22px repeat(${heatmapWeeks.length}, minmax(10px, 1fr))`,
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
                        ? `22px repeat(${heatmapWeeks.length}, minmax(10px, 1fr))`
                        : `repeat(${heatmapWeeks.length}, minmax(10px, 1fr))`,
                      gap: cellGap,
                      alignItems: 'center',
                    }}
                  >
                    {showAxis && (
                      <div style={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gap: cellGap, fontSize: 9.5, color: 'var(--rs-ink-3)' }}>
                        {['一', '', '三', '', '五', '', '日'].map((wd, idx) => (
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
                                : `${cell.date} · 阅读 ${cell.minutes} 分钟 · 摘录 ${cell.highlights} 条 · 速记 ${cell.notes} 条${cell.checkedIn ? ' · 已打卡' : ''}`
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
                <span>综合统计阅读时长、摘录卡片与闪念速记 · 当前色卡：{activeHeatPalette.name}</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span>少</span>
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
                  <span>多</span>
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
          <span style={{ fontWeight: 650, fontSize: 14, color: 'var(--rs-ink-1)' }}>主页概览</span>
          {editMode && (
            <span style={{ fontSize: 11.5, color: 'var(--rs-accent)', fontWeight: 500 }}>
              编辑模式：按住卡片顶部拖动排序，或点击 S / M / L 切换卡片跨度
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {editMode && (
            <>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="打开小组件库添加或隐藏小组件"
                title="添加或隐藏主页小组件"
                onClick={() => setGalleryOpen((v) => !v)}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="plus"
                  label={`小组件库${hiddenCount > 0 ? ` (+${hiddenCount})` : ''}`}
                  size={12}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="自动紧凑排列"
                title="按网格宽度自动消除空隙紧凑排布"
                onClick={handleAutoPackWidgets}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layoutGrid" label="紧凑排列" size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="恢复默认主页布局"
                title="恢复主页默认小组件与尺寸"
                onClick={() => {
                  updateWidgets(CLIENT_DEFAULT_HOME_WIDGETS.map((w) => ({ ...w })))
                  uiStore.showToast('已恢复默认主页小组件布局')
                }}
                style={{ padding: '4px 8px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复默认" size={12} />
              </button>
            </>
          )}

          <button
            type="button"
            className={editMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-ghost'}
            aria-label={editMode ? '完成主页排版' : '编辑主页小组件'}
            title={editMode ? '保存并退出主页小组件编辑' : '自由拖动排版、切换卡片尺寸或添加功能小组件'}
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
              label={editMode ? '完成排版' : '编辑小组件'}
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
            <span style={{ fontWeight: 600, fontSize: 13 }}>主页小组件库（点击开启或隐藏，支持 12 款模块化卡片）</span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="收起小组件库"
              title="收起小组件库"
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
              return (
                <button
                  key={meta.id}
                  type="button"
                  aria-label={`${active ? '隐藏' : '添加'}小组件：${meta.title}`}
                  title={meta.desc}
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
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon={meta.icon} label={meta.title} size={13} />
                    </span>
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: active ? 'var(--rs-accent)' : 'var(--rs-ink-3)' }}>
                      {active ? '已启用' : '+ 添加'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>{meta.desc}</div>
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
                    <span>{meta?.title || wItem.id}</span>
                  </span>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <div className="rs-segmented" style={{ padding: 1 }}>
                      {([['S', 'widgetSmall'], ['M', 'widgetMedium'], ['L', 'widgetLarge']] as const).map(([sz, icon]) => (
                        <button
                          key={sz}
                          type="button"
                          className="rs-segmented-item"
                          data-active={wItem.size === sz ? 'true' : 'false'}
                          aria-label={`尺寸 ${sz}`}
                          title={sz === 'S' ? '小尺寸 (1列)' : sz === 'M' ? '标准半宽 (2列)' : '通栏宽幅 (4列)'}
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
                      aria-label="前移小组件"
                      title="向前移动"
                      onClick={() => handleMoveWidgetOffset(wItem.id, -1)}
                      style={{ padding: '1px 4px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUp" label="前移" size={10.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="后移小组件"
                      title="向后移动"
                      onClick={() => handleMoveWidgetOffset(wItem.id, 1)}
                      style={{ padding: '1px 4px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowDown" label="后移" size={10.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={`隐藏 ${meta?.title || wItem.id}`}
                      title="从主页隐藏此小组件（可随时从小组件库重新开启）"
                      onClick={() => handleToggleWidgetVisible(wItem.id)}
                      style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-danger)' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="eyeOff" label="隐藏" size={10.5} />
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
      uiStore.showToast('当前暂无可朗读的摘录卡片')
      return
    }
    const combined = list
      .map((h, i) => `第 ${i + 1} 张卡片，${h.cardTitle || ''}。${h.content}。${h.comments?.[0]?.content || ''}`)
      .join('。 ')
    uiStore.playTrackNow({
      id: 'highlights-digest',
      title: `近期摘录卡片连播 (${list.length} 张)`,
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
          title: `${doc.title} · ${doc.epubSummary.chapters[0]?.title || '第 1 章'}`,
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
                  title: `${doc.title} · ${doc.epubSummary!.chapters[ci]?.title || `第 ${ci + 1} 章`}`,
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
        uiStore.showToast('该文献未提取到可朗读的文本层（可能为纯扫描图像 PDF）')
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
      uiStore.showToast('请先在「Edge TTS 与语音 → 云端语音 API」填写密钥与端点配置')
      return
    }
    const res = await rsApi.updateConfig({ tts: { provider } })
    uiStore.syncRuntimeConfig(res.config.tts, res.config.ttsRate, res.config.quickTemplates)
    await onReloadOverview()
    uiStore.showToast(
      provider === 'edge'
        ? '已切换为 Edge TTS 语音'
        : provider === 'https'
          ? '已切换为 AI 语音 API'
          : '已切换为系统本地离线语音',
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
              <span>{compact ? '迷你播放器' : '音频朗读'}</span>
            </div>
            {!compact && <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3 }}>
              支持全书点播（PDF / EPUB 分章连播 / Markdown）、对话回答朗读与摘录连播，内置 Edge TTS 语音、微软 Azure 官方语音与多云 AI 语音 API
            </div>}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="rs-segmented" style={{ flexWrap: 'wrap', maxWidth: '100%' }}>
              {(
                [
                  ['edge', 'volume', 'Edge TTS 语音'],
                  ['https', 'cloud', 'AI 语音 API'],
                  ['browser', 'monitor', '系统本地语音'],
                ] as const
              ).map(([p, ic, label]) => (
                <button
                  key={p}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ttsCfg.provider === p ? 'true' : 'false'}
                  aria-label={label}
                  title={`切换语音通道：${label}`}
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
                  aria-label="Edge 播报音色"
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
                    title="已连接本机 Microsoft Edge 浏览器 Edge TTS 语音服务"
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
                    <span>Edge TTS 在线</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="连接 Edge TTS 语音"
                    disabled={!canConnectEdge}
                    onClick={() => void uiStore.openEdgeCompanionInBrowser()}
                    title="打开本机 Microsoft Edge 浏览器语音服务页，连接晓晓 / 云希等 Edge TTS 语音"
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="arrowUpRight"
                      label="连接 Edge TTS 语音"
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
                aria-label="配置 AI 语音 API"
                onClick={() => uiStore.navigateToSettings('tts', { ttsSubTab: 'https', focusSection: 'tts-https' })}
                title="前往语音设置面板调整 AI 语音模型与发音人"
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
              aria-label="连播摘录卡片"
              title="连播近期摘录卡片"
              onClick={handleListenAllHighlights}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="play" label="连播摘录卡片" size={12.5} />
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
              ? '适用于 Windows / macOS 桌面端和本机 Web。朗读期间请保持 Edge 及语音服务标签页开启。'
              : '当前 Web 端无法打开本机 Edge 伴随页。可切换为系统本地语音或 AI 语音 API。'}</span>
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
                  {current ? current.title : '暂未播放曲目'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3 }}>
                  {current
                    ? `${ui.isLoadingAudio ? '正在合成神经网络音频…' : ui.isPlaying ? '正在播报' : '已暂停'} · 第 ${ui.currentSentenceIndex + 1} / ${Math.max(1, sentences.length)} 句${
                        ui.audioQueue.length > 1 ? ` · 队列 ${ui.currentTrackIndex + 1}/${ui.audioQueue.length}` : ''
                      }${ui.ttsFallbackActive ? ' · 本地降级' : ''}`
                    : compact ? '选择摘录或最近文献开始播放' : '从下方藏书文献选择内容播放'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              {(compact || ui.audioQueue.length > 1) && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={ui.currentTrackIndex <= 0}
                  aria-label="上一章"
                  onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex - 1)}
                  title="上一章 / 上一曲"
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="chevronLeft" label="上一章" size={12} />
                </button>
              )}

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={!current}
                aria-label="上一句"
                onClick={() => uiStore.stepSentence(-1)}
                title="上一句"
                style={{ padding: '6px 9px' }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="skipBack" label="上句" size={13} />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={ui.isPlaying ? '暂停' : '播放'}
                title={ui.isPlaying ? '暂停' : '播放'}
                onClick={uiStore.togglePlayPause}
                disabled={!current}
                style={{ padding: '7px 15px' }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={ui.isPlaying ? 'pause' : 'play'}
                  label={ui.isPlaying ? '暂停' : '播放'}
                  size={13}
                />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={!current}
                aria-label="下一句"
                onClick={() => uiStore.stepSentence(1)}
                title="下一句"
                style={{ padding: '6px 9px' }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="skipForward" label="下句" size={13} />
              </button>

              {(compact || ui.audioQueue.length > 1) && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={ui.currentTrackIndex + 1 >= ui.audioQueue.length}
                  aria-label="下一章"
                  onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex + 1)}
                  title="下一章 / 下一曲"
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="chevronRight"
                    label="下一章"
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
                    aria-label={`倍速 ${r}x`}
                    title={`切换倍速为 ${r}x`}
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
                aria-label="队列连续播放开关"
                title={
                  ui.audioQueueAutoContinue
                    ? '队列连续播放：已开启（当前章节播完自动跳下一章；试听与查词发音始终单次停止）'
                    : '队列连续播放：已关闭（单章/单篇播完自动停止）'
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
                  label={ui.audioQueueAutoContinue ? '队列连播：开' : '队列连播：关'}
                  size={11.5}
                />
              </button>

              {!compact && ui.audioQueue.length > 0 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="清空朗读队列"
                  title="停止并清空待播队列"
                  onClick={uiStore.clearAudioQueue}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="清空队列" size={12} />
                </button>
              )}
            </div>
          </div>

          {current && sentences.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                第 {ui.currentSentenceIndex + 1}
              </span>
              <input
                type="range"
                aria-label="朗读句子进度"
                min={0}
                max={Math.max(0, sentences.length - 1)}
                value={ui.currentSentenceIndex}
                onChange={(e) => uiStore.seekToSentence(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--rs-accent)' }}
              />
              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                / {sentences.length} 句
              </span>
            </div>
          )}

          <details open={compact ? undefined : true}>
            <summary style={{ cursor: 'pointer', fontSize: 12 }}>待播队列 ({ui.audioQueue.length})</summary>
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
                      aria-label={`从队列移除 ${track.title}`} title={`从队列移除 ${track.title}`}
                      onClick={() => uiStore.removeAudioTrack(track.id)} style={{ paddingInline: 6 }}>
                      <RsIcon name="close" mode={ui.iconStyle} size={12} />
                    </button>
                  </div>
                )
              })}
            </div>
            {compact && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
              {ui.audioQueue.length > 0
                ? <button type="button" className="rs-btn rs-btn-ghost" aria-label="清空朗读队列"
                    title="停止并清空待播队列" onClick={uiStore.clearAudioQueue}>
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="清空队列" />
                  </button>
                : <>
                    <button type="button" className="rs-btn rs-btn-primary" aria-label="连播摘录卡片"
                      title="连播近期摘录卡片" onClick={handleListenAllHighlights}>
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="play" label="连播摘录" />
                    </button>
                    {shelfList[0] && <button type="button" className="rs-btn rs-btn-secondary"
                      aria-label="朗读最近文献" title={shelfList[0].title}
                      disabled={loadingArcId !== null} onClick={() => void handlePlayArchive(shelfList[0])}>
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label="朗读最近文献" />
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
          <span>从藏书文献点播全文（支持 PDF / EPUB / Markdown / 对话剪藏）</span>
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
                  aria-label={`立即朗读 ${arc.title}`}
                  title={`立即朗读《${arc.title}》`}
                  onClick={() => void handlePlayArchive(arc)}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="play"
                    label={loadingArcId === arc.id ? '提取中…' : '立即朗读'}
                    size={12}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={`将 ${arc.title} 加入朗读队列`}
                  title={`将《${arc.title}》加入待播队列`}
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
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="队列" size={12} />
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
    uiStore.showToast('已导出全量 JSON 数据快照（无条数上限）')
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
      uiStore.showToast('已导出完整知识库备份包 (.zip，含全部 PDF / EPUB / Markdown 原件)')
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
        `备份恢复成功（${res.result.mode === 'replace' ? '覆盖恢复' : '合并导入'}）：文献 ${res.result.counts.archives} 篇（原件 ${res.result.restoredFiles} 个）· 卡片 ${res.result.counts.highlights} 张 · 导图 ${res.result.counts.mindMaps} 张`,
      )
    } catch (err) {
      uiStore.showToast(`导入备份失败：${err instanceof Error ? err.message : String(err)}`)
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
          ? '已重置阅读统计、打卡记录与番茄专注历史'
          : '已重置阅读统计与打卡记录',
      )
    } catch (err) {
      uiStore.showToast(`重置统计失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setClearingActivity(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <SpaceIcon uiStore={uiStore} name="data" size={16} />
              <span>全域检索与全库备份</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              一次搜索同时穿透藏书文献（书名/作者/摘要/标签及 Markdown·剪藏·EPUB·PDF 本地正文）、摘录卡片与批注、闪念待办及思维导图节点
            </div>
          </div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={exportingZip}
              aria-label="导出完整知识库备份包 (.zip)"
              title="导出完整知识库备份包 (.zip)：包含全部 JSON 元数据以及已导入的所有 PDF、EPUB、Markdown 文献原件与封面"
              onClick={() => void handleDownloadFullZipBackup()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="download"
                label={exportingZip ? '正在打包…' : '导出完整库 (.zip 含书籍原件)'}
                size={13}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="导出轻量 JSON 快照"
              title="仅导出全量卡片、导图、待办、查词与书目索引 JSON（不含二进制 PDF/EPUB 原件）"
              onClick={() => void handleDownloadJsonSnapshot()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="fileText"
                label="轻量快照 (.json)"
                size={13}
              />
            </button>
            <button
              type="button"
              className={importDrawerOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
              disabled={!isStandalone}
              aria-label="导入全库备份"
              title={
                isStandalone
                  ? '导入 .zip 完整知识库备份包（连同 PDF/EPUB/Markdown 书籍原件一并恢复）或 .json 快照'
                  : '当前挂载外部库，为保护外部 Obsidian 目录安全已禁用备份覆写，请先切回 DSH 独立空间'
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
                label="导入全库备份"
                size={13}
              />
            </button>
            <button
              type="button"
              className={resetActivityOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
              disabled={!isStandalone}
              aria-label="重置阅读统计与打卡记录"
              title={
                isStandalone
                  ? '仅清空 DSH 独立空间的阅读时长、打卡与热力图统计（不删除任何藏书、卡片或笔记）'
                  : '当前挂载外部库，仅限 DSH 独立空间支持重置阅读统计，请先切回 DSH 独立空间'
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
                label="重置阅读统计"
                size={13}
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
              重置阅读统计与打卡记录（仅清空 DSH 独立空间的每日时长、打卡与活跃天数，不删除任何藏书、摘录卡片、闪念或思维导图）
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--rs-ink-2)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={resetWithPomodoro}
                  onChange={(e) => setResetWithPomodoro(e.target.checked)}
                />
                <span>同时清空番茄专注历史记录</span>
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="取消重置统计"
                  title="收起重置统计确认面板"
                  onClick={() => {
                    setResetActivityOpen(false)
                    setResetWithPomodoro(false)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  disabled={clearingActivity}
                  aria-label="确认重置阅读统计"
                  title="确认清空 DSH 独立空间的阅读统计与打卡记录"
                  onClick={() => void handleResetReadingActivity()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="trash"
                    label={clearingActivity ? '正在重置…' : '确认重置统计'}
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
              恢复全库备份（支持包含 PDF / EPUB / Markdown 原件的 `.zip` 完整包或 `.json` 数据快照）
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label className="rs-btn rs-btn-secondary" style={{ cursor: 'pointer' }}>
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="upload"
                    label={pendingRestoreFile ? pendingRestoreFile.name : '选择 .zip 或 .json 备份文件'}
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
                    aria-label="合并导入"
                    title="合并导入：保留现有内容并按 ID 合并新文献、原件与卡片"
                    onClick={() => {
                      setRestoreMode('merge')
                      setConfirmReplaceReady(false)
                    }}
                    style={{ padding: '3px 9px', fontSize: 11.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="合并导入（推荐）" size={11.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-segmented-item"
                    data-active={restoreMode === 'replace' ? 'true' : 'false'}
                    aria-label="覆盖恢复"
                    title="覆盖恢复：仅清空 DSH 独立空间现有数据并完整还原该备份包（绝不触碰任何外部 Obsidian 库）"
                    onClick={() => {
                      setRestoreMode('replace')
                      setConfirmReplaceReady(false)
                    }}
                    style={{ padding: '3px 9px', fontSize: 11.5 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label="全量覆盖恢复" size={11.5} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="取消导入"
                  title="收起导入面板"
                  onClick={() => {
                    setImportDrawerOpen(false)
                    setPendingRestoreFile(null)
                    setConfirmReplaceReady(false)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
                </button>
                <button
                  type="button"
                  className={restoreMode === 'replace' && confirmReplaceReady ? 'rs-btn rs-btn-danger-solid' : 'rs-btn rs-btn-primary'}
                  disabled={!pendingRestoreFile || importingBackup}
                  aria-label="开始导入备份"
                  title="执行备份导入"
                  onClick={() => void handleExecuteImportBackup()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={
                      importingBackup
                        ? '正在恢复…'
                        : restoreMode === 'replace' && confirmReplaceReady
                          ? '确认清空独立库并覆盖恢复'
                          : restoreMode === 'replace'
                            ? '覆盖恢复（需二次确认）'
                            : '开始合并导入'
                    }
                    size={12}
                  />
                </button>
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="rs-input"
            value={query}
            onChange={(e) => void handleSearch(e.target.value)}
            placeholder="输入关键词跨空间检索（书名、本地正文、摘录批注、闪念待办或导图节点）…"
            style={{ flex: '1 1 200px', minWidth: 0 }}
          />
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            aria-label="全域搜索"
            title="执行跨空间全域检索"
            onClick={() => void handleSearch(query)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="search"
              label={searching ? '检索中…' : '全域搜索'}
              size={13}
            />
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        {(
          [
            ['highlight', `高亮卡片 · ${resolveColorToken('yellow', ui.colorLabels).label}`, overview?.byStyle.highlight ?? 0, COLOR_TOKENS.yellow.hex],
            ['underline', `下划线卡片 · ${resolveColorToken('green', ui.colorLabels).label}`, overview?.byStyle.underline ?? 0, COLOR_TOKENS.green.hex],
            ['wavy', `波浪线卡片 · ${resolveColorToken('purple', ui.colorLabels).label}`, overview?.byStyle.wavy ?? 0, COLOR_TOKENS.purple.hex],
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
            检索命中：藏书文献 {results.archives.length} · 卡片 {results.highlights.length} · 闪念 {results.quickNotes.length} · 导图节点 {results.mindMaps.length} · 可视化图表 {(results.visualCharts ?? []).length}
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
                  <span>《{a.title}》</span>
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
                  <span>{h.cardTitle || h.sourceTitle || '摘录卡'}：</span>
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
                  <span>{qn.kind === 'todo' ? '阅读待办' : '闪念速记'} · {qn.title}：</span>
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
                  <span>导图《{m.docTitle}》：</span>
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
                  <span>可视化图表《{ch.title}》</span>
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
