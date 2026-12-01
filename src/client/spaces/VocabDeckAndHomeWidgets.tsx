import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { isLookupMarkDue } from '../../core/lookup-review.ts'
import type {
  ArchiveItem,
  FlashcardKind,
  LookupMarkRecord,
  PomodoroHistoryEntry,
  ReadingSpaceOverview,
  VocabMasteryLevel,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import type { PomodoroPhase, ReadingSpaceUiStore } from '../state.ts'
import { RsCardHeader } from '../theme.tsx'

const vocabMd = new MarkdownIt({ html: false, linkify: true, breaks: true })

function getLocalTodayIso(): string {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

function formatDurationMinutes(seconds: number): string {
  const mins = Math.round(seconds / 60)
  if (mins < 1) return `${Math.max(1, Math.round(seconds))} 秒`
  if (mins < 60) return `${mins} 分钟`
  const h = Math.floor(mins / 60)
  const rem = mins % 60
  return rem > 0 ? `${h} 小时 ${rem} 分` : `${h} 小时`
}

function useLookupReviewTime(marks: LookupMarkRecord[]): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const next = marks.reduce((earliest, { nextReviewAt }) => (
      typeof nextReviewAt === 'number' && nextReviewAt > now ? Math.min(earliest, nextReviewAt) : earliest
    ), Infinity)
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, Math.max(0, next - Date.now())))
    return () => clearTimeout(timer)
  }, [marks, now])
  return now
}

function formatSrsNextReviewBadge(mark: LookupMarkRecord, now: number): { label: string; due: boolean } {
  const mastery = mark.mastery ?? 'learning'
  if (isLookupMarkDue(mark, now)) {
    return { label: mastery === 'mastered' ? '到期复习' : '今日待复习', due: true }
  }
  if (typeof mark.nextReviewAt === 'number' && mark.nextReviewAt > now && Number.isFinite(mark.nextReviewAt)) {
    const diffMs = mark.nextReviewAt - now
    if (diffMs < 3_600_000) return { label: `${Math.ceil(diffMs / 60_000)} 分钟后复习`, due: false }
    const days = Math.ceil(diffMs / 86_400_000)
    return { label: `${days} 天后复习`, due: false }
  }
  return { label: '已掌握', due: false }
}

function maskClozeSentence(sentence: string, term: string): string {
  const cleanTerm = term.trim()
  if (!sentence || !cleanTerm || cleanTerm.length > 36) return sentence
  const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const replaced = sentence.replace(new RegExp(escaped, 'gi'), ' ______ ')
  return replaced === sentence ? `${sentence}（请回忆对应核心概念）` : replaced
}

/**
 * Widget: Pomodoro Clock (`番茄时钟`, supports book binding, chime toggle & floating mini timer)
 */
export function PomodoroClockWidget({
  overview,
  uiStore,
}: {
  overview: ReadingSpaceOverview | null
  uiStore: ReadingSpaceUiStore
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [editingPomodoro, setEditingPomodoro] = useState(false)

  const pom = ui.pomodoro
  const goals = ui.readingGoals
  const todayIso = getLocalTodayIso()
  const todayRec = useMemo(
    () => (overview?.activityDays ?? []).find((d) => d.date === todayIso),
    [overview?.activityDays, todayIso],
  )
  const todayPomodoros = Math.max(pom.completedToday, todayRec?.pomodorosCompleted ?? 0)

  const totalPhaseSecs = Math.max(
    60,
    (pom.phase === 'focus'
      ? goals.focusMinutes
      : pom.phase === 'shortBreak'
        ? goals.shortBreakMinutes
        : goals.longBreakMinutes) * 60,
  )
  const ringPct = Math.max(0, Math.min(1, 1 - pom.secondsLeft / totalPhaseSecs))
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - ringPct)

  const recentBooks: ArchiveItem[] = overview?.recentArchives ?? []

  return (
    <section className="rs-card rs-section-card" style={{ padding: '14px 16px', height: '100%' }}>
      <RsCardHeader
        uiStore={uiStore}
        icon="timer"
        watermark="timer"
        title="番茄时钟"
        badge={todayPomodoros > 0 ? `今日 ${todayPomodoros} 轮` : undefined}
        actions={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['focus', 'flame', '专注'],
                  ['shortBreak', 'clock', '小憩'],
                  ['longBreak', 'moon', '长休'],
                ] as Array<[PomodoroPhase, RsIconName, string]>
              ).map(([ph, ic, label]) => (
                <button
                  key={ph}
                  type="button"
                  className="rs-segmented-item"
                  data-active={pom.phase === ph ? 'true' : 'false'}
                  aria-label={label}
                  title={`切换至${label}模式`}
                  onClick={() => uiStore.switchPomodoroPhase(ph)}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11} />
                </button>
              ))}
            </div>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={ui.pomodoroSoundEnabled ? '已开启到点提示音' : '已静音到点提示音'}
              title={ui.pomodoroSoundEnabled ? '到点提示音：开启（点击静音）' : '到点提示音：静音（点击开启）'}
              onClick={() => uiStore.setPomodoroSoundEnabled(!ui.pomodoroSoundEnabled)}
              style={{
                padding: '3px 6px',
                fontSize: 11,
                color: ui.pomodoroSoundEnabled ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="bell"
                label={ui.pomodoroSoundEnabled ? '铃声' : '静音'}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={ui.floatingPomodoroOpen ? '收起悬浮小钟' : '弹出悬浮小钟'}
              title={ui.floatingPomodoroOpen ? '收起屏幕悬浮番茄小钟' : '将番茄时钟钉为屏幕悬浮小窗（对话页同步可见）'}
              onClick={() => uiStore.setFloatingPomodoroOpen(!ui.floatingPomodoroOpen)}
              style={{
                padding: '3px 6px',
                fontSize: 11,
                color: ui.floatingPomodoroOpen ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pin" label="小钟" size={12} />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="时长设置"
              onClick={() => setEditingPomodoro((v) => !v)}
              title="自定义专注与休息分钟数"
              style={{ padding: '3px 6px', fontSize: 11 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sliders"
                label={editingPomodoro ? '完成' : '时长'}
                size={12}
              />
            </button>
          </div>
        }
      />

      <div className="rs-card-body">

      {editingPomodoro ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 'var(--rs-radius-ctrl)',
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
            fontSize: 11.5,
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: 'var(--rs-ink-3)' }}>专注 (分钟)</span>
            <input
              type="number"
              min={5}
              max={120}
              className="rs-input"
              value={goals.focusMinutes}
              onChange={(e) => uiStore.setReadingGoals({ focusMinutes: Number(e.target.value) || 25 })}
              style={{ padding: '4px 7px' }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: 'var(--rs-ink-3)' }}>小憩 (分钟)</span>
            <input
              type="number"
              min={1}
              max={45}
              className="rs-input"
              value={goals.shortBreakMinutes}
              onChange={(e) => uiStore.setReadingGoals({ shortBreakMinutes: Number(e.target.value) || 5 })}
              style={{ padding: '4px 7px' }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: 'var(--rs-ink-3)' }}>长休 (分钟)</span>
            <input
              type="number"
              min={5}
              max={60}
              className="rs-input"
              value={goals.longBreakMinutes}
              onChange={(e) => uiStore.setReadingGoals({ longBreakMinutes: Number(e.target.value) || 15 })}
              style={{ padding: '4px 7px' }}
            />
          </label>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
            <div style={{ position: 'relative', width: 78, height: 78, flexShrink: 0 }}>
              <svg width="78" height="78" style={{ transform: 'rotate(-90deg)' }}>
                <circle
                  cx="39"
                  cy="39"
                  r={radius}
                  fill="none"
                  stroke="var(--rs-surface-subtle)"
                  strokeWidth="5.5"
                />
                <circle
                  cx="39"
                  cy="39"
                  r={radius}
                  fill="none"
                  stroke="var(--rs-accent)"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  style={{ transition: 'stroke-dashoffset 0.4s ease' }}
                />
              </svg>
              <div
                className="rs-num"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: 15,
                  color: 'var(--rs-ink-1)',
                }}
              >
                {formatClock(pom.secondsLeft)}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--rs-ink-1)' }}>
                {pom.phase === 'focus'
                  ? pom.running
                    ? '沉浸阅读专注中…'
                    : '准备开启沉浸阅读'
                  : pom.phase === 'shortBreak'
                    ? '远眺小憩放松双眼'
                    : '深度长休恢复精力'}
              </div>
              {recentBooks.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <SpaceIcon uiStore={uiStore} name="link" size={11.5} style={{ color: 'var(--rs-ink-3)' }} />
                  <select
                    className="rs-input"
                    value={pom.boundArchiveId || ''}
                    onChange={(e) => {
                      const id = e.target.value
                      const found = recentBooks.find((b) => b.id === id)
                      uiStore.bindPomodoroArchive(id || null, found?.title || null)
                    }}
                    title="绑定本轮专注关联的阅读文献（计入专注记录板书籍统计）"
                    style={{ padding: '2px 6px', fontSize: 11, maxWidth: 195 }}
                  >
                    <option value="">不绑定特定文献</option>
                    {recentBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        《{b.title.slice(0, 18)}》
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>
                后台跨空间持续计时，完成后自动写入专注记录与阅读时长
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={pom.running ? '暂停番茄时钟' : '开始番茄时钟'}
              title={pom.running ? '暂停番茄时钟' : '开始番茄时钟'}
              onClick={uiStore.togglePomodoroRunning}
              style={{ padding: '6px 13px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={pom.running ? 'pause' : 'play'}
                label={pom.running ? '暂停' : '开始'}
                size={12}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="重置番茄时钟"
              title="重置当前倒计时（若已专注满 1 分钟将记为中断记录）"
              onClick={uiStore.resetPomodoro}
              style={{ padding: '4px 10px', fontSize: 11, justifyContent: 'center' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="重置" size={11} />
            </button>
          </div>
        </div>
      )}
      </div>
    </section>
  )
}

/**
 * Widget: Daily Reading Goals & Reversible 1-Click Habit Check-in
 */
export function DailyReadingGoalsWidget({
  overview,
  uiStore,
  onReloadOverview,
}: {
  overview: ReadingSpaceOverview | null
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [editingGoals, setEditingGoals] = useState(false)
  const [checkingIn, setCheckingIn] = useState(false)

  const goals = ui.readingGoals
  const todayIso = getLocalTodayIso()
  const todayRec = useMemo(
    () => (overview?.activityDays ?? []).find((d) => d.date === todayIso),
    [overview?.activityDays, todayIso],
  )

  const todayMinutes = todayRec?.readingMinutes ?? 0
  const todayHighlights = todayRec?.highlightsCreated ?? 0
  const isGoalReached =
    todayMinutes >= goals.dailyMinutesTarget && todayHighlights >= goals.dailyHighlightsTarget
  const isCheckedIn = todayRec?.checkedIn !== undefined ? todayRec.checkedIn : isGoalReached

  const minProgressPct = Math.min(100, Math.round((todayMinutes / Math.max(1, goals.dailyMinutesTarget)) * 100))
  const hlProgressPct = Math.min(
    100,
    Math.round((todayHighlights / Math.max(1, goals.dailyHighlightsTarget)) * 100),
  )

  const handleToggleCheckIn = async () => {
    if (checkingIn) return
    setCheckingIn(true)
    try {
      if (isCheckedIn) {
        await rsApi.recordActivity({ checkedIn: false })
        await onReloadOverview()
        uiStore.showToast('已取消今日阅读打卡')
      } else {
        await rsApi.recordActivity({
          checkedIn: true,
        })
        await onReloadOverview()
        uiStore.showToast('已完成今日阅读打卡，继续保持阅读律动')
      }
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setCheckingIn(false)
    }
  }

  return (
    <section className="rs-card rs-section-card" style={{ padding: '14px 16px', height: '100%' }}>
      <RsCardHeader
        uiStore={uiStore}
        icon="target"
        watermark="target"
        title="今日阅读目标与打卡"
        badge={`活跃 ${overview?.streakDays ?? 0}d`}
        actions={
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label="目标设置"
            onClick={() => setEditingGoals((v) => !v)}
            title="调整每日阅读时长与摘录卡片目标"
            style={{ padding: '3px 6px', fontSize: 11 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="sliders"
              label={editingGoals ? '完成' : '目标'}
              size={12}
            />
          </button>
        }
      />

      <div className="rs-card-body">

      {editingGoals ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            padding: '8px 10px',
            borderRadius: 'var(--rs-radius-ctrl)',
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
            fontSize: 11.5,
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: 'var(--rs-ink-3)' }}>每日目标时长 (分钟)</span>
            <input
              type="number"
              min={5}
              max={360}
              className="rs-input"
              value={goals.dailyMinutesTarget}
              onChange={(e) =>
                uiStore.setReadingGoals({ dailyMinutesTarget: Number(e.target.value) || 30 })
              }
              style={{ padding: '4px 7px' }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: 'var(--rs-ink-3)' }}>每日目标卡片 (张)</span>
            <input
              type="number"
              min={1}
              max={50}
              className="rs-input"
              value={goals.dailyHighlightsTarget}
              onChange={(e) =>
                uiStore.setReadingGoals({ dailyHighlightsTarget: Number(e.target.value) || 3 })
              }
              style={{ padding: '4px 7px' }}
            />
          </label>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
              <span style={{ color: 'var(--rs-ink-2)' }}>今日专注时长</span>
              <span className="rs-num" style={{ fontWeight: 600 }}>
                {todayMinutes} / {goals.dailyMinutesTarget} 分钟 ({minProgressPct}%)
              </span>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 99,
                background: 'var(--rs-surface-subtle)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${minProgressPct}%`,
                  height: '100%',
                  borderRadius: 99,
                  background: 'var(--rs-accent)',
                  transition: 'width 0.35s ease',
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
              <span style={{ color: 'var(--rs-ink-2)' }}>今日新增摘录卡片</span>
              <span className="rs-num" style={{ fontWeight: 600 }}>
                {todayHighlights} / {goals.dailyHighlightsTarget} 张 ({hlProgressPct}%)
              </span>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 99,
                background: 'var(--rs-surface-subtle)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${hlProgressPct}%`,
                  height: '100%',
                  borderRadius: 99,
                  background: '#10b981',
                  transition: 'width 0.35s ease',
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 2 }}>
            <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
              {isCheckedIn ? '今日阅读习惯已点亮（再次点击可取消）' : '完成一次阅读或点击右侧即可打卡'}
            </span>
            <button
              type="button"
              className={isCheckedIn ? 'rs-btn rs-btn-pill' : 'rs-btn rs-btn-primary'}
              data-active={isCheckedIn ? 'true' : 'false'}
              disabled={checkingIn}
              aria-label={isCheckedIn ? '今日已打卡（点击取消打卡）' : '今日阅读打卡'}
              title={isCheckedIn ? '今日已打卡，点击可取消今日打卡状态' : '点击完成今日阅读打卡'}
              onClick={() => void handleToggleCheckIn()}
              style={{ padding: '4px 11px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="check"
                label={isCheckedIn ? '今日已打卡' : '今日阅读打卡'}
                size={11.5}
              />
            </button>
          </div>
        </div>
      )}
      </div>
    </section>
  )
}

/**
 * Legacy wrapper preserved for compatibility if referenced directly
 */
export function HomeFocusAndGoalsRow({
  overview,
  uiStore,
  onReloadOverview,
}: {
  overview: ReadingSpaceOverview | null
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
      <PomodoroClockWidget overview={overview} uiStore={uiStore} />
      <DailyReadingGoalsWidget overview={overview} uiStore={uiStore} onReloadOverview={onReloadOverview} />
    </div>
  )
}

/**
 * Widget: Pomodoro Focus Board (`番茄专注记录板`, #13 Item 4/5 — Aligned with Obsidian `PomodoroBoardWidget`)
 */
export function PomodoroBoardWidget({
  overview,
  uiStore,
  onReloadOverview,
}: {
  overview: ReadingSpaceOverview | null
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [boardTab, setBoardTab] = useState<'timeline' | 'books'>('timeline')
  const [confirmClear, setConfirmClear] = useState(false)
  const [localHistory, setLocalHistory] = useState<PomodoroHistoryEntry[] | null>(null)

  const history = localHistory ?? overview?.pomodoroHistory ?? []

  useEffect(() => {
    setLocalHistory(null)
  }, [overview?.pomodoroHistory, ui.refreshTick])

  const stats = useMemo(() => {
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const startOfWeek = startOfToday - 6 * 86_400_000
    let todayFocusSecs = 0
    let todayCount = 0
    let weekFocusSecs = 0
    let rottenCount = 0
    const byBook = new Map<
      string,
      { key: string; archiveId?: string; title: string; focusSeconds: number; count: number }
    >()

    for (const item of history) {
      if (item.phase && item.phase !== 'focus') continue
      if (item.rotten) {
        rottenCount++
        continue
      }
      if (item.endedAt >= startOfToday) {
        todayFocusSecs += item.focusSeconds
        todayCount++
      }
      if (item.endedAt >= startOfWeek) {
        weekFocusSecs += item.focusSeconds
      }
      const bookKey = item.archiveId || item.noteName || '未绑定文献专注'
      const cur = byBook.get(bookKey) ?? {
        key: bookKey,
        archiveId: item.archiveId,
        title: item.noteName || '自由沉浸阅读',
        focusSeconds: 0,
        count: 0,
      }
      cur.focusSeconds += item.focusSeconds
      cur.count += 1
      byBook.set(bookKey, cur)
    }

    const bookRanks = Array.from(byBook.values()).sort((a, b) => b.focusSeconds - a.focusSeconds)
    return { todayFocusSecs, todayCount, weekFocusSecs, rottenCount, bookRanks }
  }, [history])

  const handleExportMarkdown = () => {
    const lines = [
      `# ReadingSpace 番茄专注记录导出`,
      `导出时间：${new Date().toLocaleString()}`,
      '',
      `- 今日有效专注：${stats.todayCount} 轮（${formatDurationMinutes(stats.todayFocusSecs)}）`,
      `- 近 7 天专注：${formatDurationMinutes(stats.weekFocusSecs)}`,
      `- 中断记录（烂番茄）：${stats.rottenCount} 次`,
      '',
      `## 详细专注流水`,
      ...history.map((h) => {
        const dt = new Date(h.endedAt).toLocaleString()
        const status = h.rotten ? '[中断]' : '[完成]'
        const book = h.noteName ? ` · 《${h.noteName}》` : ''
        return `- ${dt} ${status} ${formatDurationMinutes(h.focusSeconds)}${book}`
      }),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pomodoro-records-${getLocalTodayIso()}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    uiStore.showToast('已导出番茄专注记录 Markdown')
  }

  return (
    <section className="rs-card rs-section-card" style={{ padding: '14px 16px', height: '100%' }}>
      <RsCardHeader
        uiStore={uiStore}
        icon="data"
        watermark="data"
        title="番茄专注记录"
        actions={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['timeline', 'clock', '专注流水'],
                  ['books', 'archive', '书籍排行'],
                ] as const
              ).map(([k, ic, lb]) => (
                <button
                  key={k}
                  type="button"
                  className="rs-segmented-item"
                  data-active={boardTab === k ? 'true' : 'false'}
                  aria-label={lb}
                  title={lb}
                  onClick={() => setBoardTab(k)}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                </button>
              ))}
            </div>

            {history.length > 0 && (
              <>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="导出专注记录"
                  title="导出番茄专注历史记录 (.md)"
                  onClick={handleExportMarkdown}
                  style={{ padding: '3px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label="导出" size={11.5} />
                </button>
                {overview?.isStandaloneMode !== false &&
                  (confirmClear ? (
                    <>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label="确认清空专注记录"
                        title="确认清空独立空间中的专注记录"
                        onClick={async () => {
                          const res = await rsApi.clearPomodoroHistory()
                          setLocalHistory(res.history)
                          setConfirmClear(false)
                          await onReloadOverview()
                          uiStore.showToast('已清空专注历史记录')
                        }}
                        style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-danger)' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="确认清空" size={11} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="取消清空"
                        title="取消清空"
                        onClick={() => setConfirmClear(false)}
                        style={{ padding: '2px 6px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="清空记录"
                      title="清空专注记录"
                      onClick={() => setConfirmClear(true)}
                      style={{ padding: '3px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="清空" size={11.5} />
                    </button>
                  ))}
              </>
            )}
          </div>
        }
      />

      <div className="rs-card-body">

      {/* Compact 3-Stat Summary Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <div style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--rs-surface-subtle)', border: '1px solid var(--rs-border)' }}>
          <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>今日有效</div>
          <div className="rs-num" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
            {stats.todayCount} 轮 · {Math.round(stats.todayFocusSecs / 60)}m
          </div>
        </div>
        <div style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--rs-surface-subtle)', border: '1px solid var(--rs-border)' }}>
          <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>近 7 天累计</div>
          <div className="rs-num" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
            {formatDurationMinutes(stats.weekFocusSecs)}
          </div>
        </div>
        <div style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--rs-surface-subtle)', border: '1px solid var(--rs-border)' }}>
          <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>中途中断</div>
          <div className="rs-num" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2, color: stats.rottenCount > 0 ? 'var(--rs-ink-2)' : 'var(--rs-ink-3)' }}>
            {stats.rottenCount} 次
          </div>
        </div>
      </div>

      {history.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '8px 0', lineHeight: 1.5 }}>
          暂无番茄专注记录。开启一轮番茄时钟后，每次完成的专注（及绑定的在读文献）都将自动沉淀于此。
        </div>
      ) : boardTab === 'timeline' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 176, overflowY: 'auto' }}>
          {history.slice(0, 12).map((item) => {
            const d = new Date(item.endedAt)
            const timeLabel = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: 'var(--rs-surface-subtle)',
                  border: '1px solid var(--rs-border)',
                  fontSize: 11.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: item.rotten ? '#d97706' : '#10b981',
                      flexShrink: 0,
                    }}
                  />
                  <span className="rs-num" style={{ color: 'var(--rs-ink-3)', flexShrink: 0 }}>
                    {timeLabel}
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--rs-ink-1)', flexShrink: 0 }}>
                    {formatDurationMinutes(item.focusSeconds)}
                  </span>
                  {item.rotten && (
                    <span style={{ fontSize: 10, color: '#d97706', fontWeight: 600, flexShrink: 0 }}>中断</span>
                  )}
                  {item.noteName && (
                    <span
                      style={{
                        color: 'var(--rs-ink-2)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      《{item.noteName}》
                    </span>
                  )}
                </div>
                {overview?.isStandaloneMode !== false && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="删除此条专注记录"
                    title="删除此条记录"
                    onClick={async () => {
                      const res = await rsApi.deletePomodoroHistory(item.id)
                      setLocalHistory(res.history)
                      await onReloadOverview()
                    }}
                    style={{ padding: '1px 5px', fontSize: 10.5, color: 'var(--rs-ink-3)' }}
                  >
                    <RsIcon name="close" mode={ui.iconStyle} size={11} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rs-inset-list" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 176, overflowY: 'auto' }}>
          {stats.bookRanks.map((row, idx) => (
            <div
              key={row.key}
              onClick={() => row.archiveId && uiStore.navigateToReader(row.archiveId)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 7,
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
                cursor: row.archiveId ? 'pointer' : 'default',
                fontSize: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <span className="rs-num" style={{ fontWeight: 700, color: 'var(--rs-accent)', fontSize: 11 }}>
                  #{idx + 1}
                </span>
                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {row.archiveId ? `《${row.title}》` : row.title}
                </span>
              </div>
              <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', flexShrink: 0 }}>
                {row.count} 轮 · {formatDurationMinutes(row.focusSeconds)}
              </span>
            </div>
          ))}
        </div>
      )}
      </div>
    </section>
  )
}

/**
 * Widget: Home Flashcard Quick Quiz (`生词闪卡速测`, #24 Item 2)
 */
export function HomeFlashcardMiniWidget({
  uiStore,
  onOpenDeck,
}: {
  uiStore: ReadingSpaceUiStore
  onOpenDeck?: () => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [marks, setMarks] = useState<LookupMarkRecord[]>([])
  const [flipped, setFlipped] = useState(false)
  const [grading, setGrading] = useState(false)
  const gradingRef = useRef(false)

  const load = useCallback(async () => {
    const res = await rsApi.listLookupMarks()
    setMarks(res.marks)
  }, [])

  useEffect(() => {
    void load()
  }, [load, ui.refreshTick])

  const now = useLookupReviewTime(marks)
  const dueDeck = useMemo(() => marks.filter((mark) => isLookupMarkDue(mark, now)), [marks, now])
  const active = dueDeck[0] ?? null

  const handleGrade = async (mastery: VocabMasteryLevel) => {
    if (!active || gradingRef.current) return
    gradingRef.current = true
    setGrading(true)
    try {
      const result = await rsApi.reviewLookupMark(active.id, mastery)
      setMarks(result.marks)
      setFlipped(false)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      gradingRef.current = false
      setGrading(false)
    }
  }

  return (
    <section className="rs-card rs-section-card" style={{ padding: '14px 16px', height: '100%' }}>
      <RsCardHeader
        uiStore={uiStore}
        icon="vocab"
        watermark="vocab"
        title="闪卡速测"
        badge={dueDeck.length > 0 ? `待测 ${dueDeck.length}` : undefined}
        actions={
          <button
            type="button"
            className="rs-btn rs-btn-ghost rs-action-link"
            aria-label="打开完整闪卡与生词本"
            title="前往生词与术语本开启全屏闪卡自测"
            onClick={() => {
              uiStore.navigateToHighlights({ subView: 'vocab', archiveId: null, tagFilter: '' })
              onOpenDeck?.()
            }}
            style={{ padding: '3px 7px', fontSize: 11.5 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="arrowUpRight"
              label="完整词表"
              size={12}
              iconPosition="right"
            />
          </button>
        }
      />

      <div className="rs-card-body">

      {!active ? (
        <div role="status" style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '12px 0', lineHeight: 1.55 }}>
          {marks.length ? '今日复习完成' : '暂无闪卡词条。在阅读器查词保存，或在摘录卡片点击「加入闪卡」后，可直接在主页随手翻卡复习。'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div
            onClick={() => setFlipped((v) => !v)}
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--rs-ink-1)' }}>{active.term}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="rs-btn rs-btn-ghost" aria-label={flipped ? '返回词条' : '翻看答案'}
                  title={flipped ? '返回词条' : '翻看答案'} aria-expanded={flipped} onClick={(event) => {
                    event.stopPropagation()
                    setFlipped((value) => !value)
                  }}>
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={flipped ? 'chevronUp' : 'chevronDown'} label={flipped ? '返回词条' : '翻看答案'} />
                </button>
                <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={`发音 ${active.term}`}
                title="单次发音朗读"
                onClick={(e) => {
                  e.stopPropagation()
                  uiStore.playOneShotPreview({
                    id: `home-fc:${active.id}`,
                    title: active.term,
                    text: active.term,
                    ephemeral: true,
                  })
                }}
                style={{ padding: '2px 5px', fontSize: 11 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="发音" size={11.5} />
                </button>
              </div>
            </div>
            {flipped ? (
              <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>{active.brief}</div>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--rs-accent)' }}>
                点击翻看释义{active.sourceTitle ? ` · 出自《${active.sourceTitle}》` : ''}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="还需强化"
              disabled={grading}
              title="标为还需强化并看下一张"
              onClick={() => void handleGrade('learning')}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '4px 6px' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="flame" label="强化" size={11} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="巩固中"
              disabled={grading}
              title="标为巩固中并看下一张"
              onClick={() => void handleGrade('reviewing')}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '4px 6px' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label="巩固" size={11} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label="已掌握"
              disabled={grading}
              title="标为已掌握并看下一张"
              onClick={() => void handleGrade('mastered')}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '4px 6px' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="掌握" size={11} />
            </button>
          </div>
        </div>
      )}
      </div>
    </section>
  )
}

type QuizPromptStyle = 'term-to-def' | 'cloze-to-term' | 'listen-to-term'

/**
 * Vocabulary & Highlight Flashcard Deck (`生词与术语本 · 闪卡自测`, #24 Deepened):
 * - SRS Spaced Repetition (`今日待复习` smart queue + interval calculation)
 * - 3 Self-Test Modes: Term->Def, Context Cloze->Term (`____`), Audio->Term
 * - Keyboard Flow: `Space` flip, `1/2/3` grade, `R` pronounce, `Left/Right` navigate
 * - Supports both Vocab LookupMarks and Highlight Q&A Flashcards + Manual Card Creation!
 */
export function VocabularyFlashcardDeck({
  uiStore,
  canDeleteInDsh,
  focusMarkId,
}: {
  uiStore: ReadingSpaceUiStore
  canDeleteInDsh: boolean
  focusMarkId?: string | null
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [marks, setMarks] = useState<LookupMarkRecord[]>([])
  const [masteryFilter, setMasteryFilter] = useState<VocabMasteryLevel | 'all' | 'due'>('all')
  const [kindFilter, setKindFilter] = useState<'all' | FlashcardKind>('all')
  const [query, setQuery] = useState('')
  const [quizMode, setQuizMode] = useState(false)
  const [quizStyle, setQuizStyle] = useState<QuizPromptStyle>('term-to-def')
  const [shuffledIds, setShuffledIds] = useState<string[] | null>(null)
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizFlipped, setQuizFlipped] = useState(false)
  const [grading, setGrading] = useState(false)
  const gradingRef = useRef(false)
  const [expandedId, setExpandedId] = useState<string | null>(focusMarkId ?? null)
  const focusLinkedCard = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    element.focus({ preventScroll: true })
    element.scrollIntoView({ block: 'center' })
  }, [])
  const [creatingCard, setCreatingCard] = useState(false)
  const [newTerm, setNewTerm] = useState('')
  const [newBrief, setNewBrief] = useState('')
  const [newSentence, setNewSentence] = useState('')

  const loadMarks = useCallback(async () => {
    const res = await rsApi.listLookupMarks()
    setMarks(res.marks)
  }, [])

  useEffect(() => {
    void loadMarks()
  }, [loadMarks, ui.refreshTick])

  const now = useLookupReviewTime(marks)
  const counts = useMemo(() => {
    let learning = 0
    let reviewing = 0
    let mastered = 0
    let due = 0
    let highlightCards = 0
    for (const m of marks) {
      const st = m.mastery ?? 'learning'
      if (st === 'mastered') mastered++
      else if (st === 'reviewing') reviewing++
      else learning++
      if (isLookupMarkDue(m, now)) due++
      if (m.cardKind === 'highlight') highlightCards++
    }
    return { all: marks.length, due, learning, reviewing, mastered, highlightCards }
  }, [marks, now])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = marks.filter((m) => {
      const st = m.mastery ?? 'learning'
      const kd: FlashcardKind = m.cardKind === 'highlight' ? 'highlight' : 'vocab'
      if (kindFilter !== 'all' && kd !== kindFilter) return false
      if (masteryFilter === 'due') {
        if (!isLookupMarkDue(m, now)) return false
      } else if (masteryFilter !== 'all' && st !== masteryFilter) {
        return false
      }
      if (q) {
        const hay = `${m.term}\n${m.brief}\n${m.detailMd ?? ''}\n${m.sentence ?? ''}\n${m.sourceTitle ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    if (!shuffledIds) return base
    const orderMap = new Map(shuffledIds.map((id, i) => [id, i]))
    return [...base].sort((a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999))
  }, [marks, masteryFilter, kindFilter, query, shuffledIds, now])

  const activeQuizCard = filtered[quizIndex] ?? filtered[0] ?? null

  const speakCard = useCallback(
    (card: LookupMarkRecord) => {
      uiStore.playOneShotPreview({
        id: `quiz-speak:${card.id}`,
        title: `词条发音 · ${card.term}`,
        text: card.term,
        ephemeral: true,
      })
    },
    [uiStore],
  )

  useEffect(() => {
    if (quizMode && quizStyle === 'listen-to-term' && activeQuizCard && !quizFlipped) {
      speakCard(activeQuizCard)
    }
  }, [quizMode, quizStyle, activeQuizCard?.id, quizFlipped, speakCard])

  const handleGradeCard = useCallback(
    async (id: string, nextMastery: VocabMasteryLevel, advanceQuiz = false) => {
      if (gradingRef.current) return
      gradingRef.current = true
      setGrading(true)
      try {
        const result = await rsApi.reviewLookupMark(id, nextMastery)
        setMarks(result.marks)
        if (advanceQuiz) {
          setQuizFlipped(false)
          setQuizIndex((idx) => masteryFilter === 'due'
            ? idx % Math.max(1, filtered.length - 1)
            : (idx + 1) % Math.max(1, filtered.length))
        }
      } catch (err) {
        uiStore.showToast(err instanceof Error ? err.message : String(err))
      } finally {
        gradingRef.current = false
        setGrading(false)
      }
    },
    [filtered.length, masteryFilter, uiStore],
  )

  // Keyboard flow inside Flashcard Self-Test mode
  useEffect(() => {
    if (!quizMode || !activeQuizCard || typeof window === 'undefined') return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      if (e.code === 'Space') {
        e.preventDefault()
        setQuizFlipped((v) => !v)
      } else if (e.key === '1') {
        e.preventDefault()
        void handleGradeCard(activeQuizCard.id, 'learning', true)
      } else if (e.key === '2') {
        e.preventDefault()
        void handleGradeCard(activeQuizCard.id, 'reviewing', true)
      } else if (e.key === '3') {
        e.preventDefault()
        void handleGradeCard(activeQuizCard.id, 'mastered', true)
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault()
        speakCard(activeQuizCard)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setQuizFlipped(false)
        setQuizIndex((i) => (i - 1 + filtered.length) % filtered.length)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setQuizFlipped(false)
        setQuizIndex((i) => (i + 1) % filtered.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [quizMode, activeQuizCard, filtered.length, handleGradeCard, speakCard])

  const handleShuffleDeck = () => {
    const ids = filtered.map((m) => m.id)
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    setShuffledIds(ids)
    setQuizIndex(0)
    setQuizFlipped(false)
    uiStore.showToast('已随机打乱闪卡顺序')
  }

  const handleCreateManualCard = async () => {
    if (!newTerm.trim() || !newBrief.trim()) return
    await rsApi.upsertLookupMark({
      filePath: 'QuickQuery',
      term: newTerm.trim(),
      brief: newBrief.trim(),
      sentence: newSentence.trim() || undefined,
      mastery: 'learning',
    })
    setNewTerm('')
    setNewBrief('')
    setNewSentence('')
    setCreatingCard(false)
    await loadMarks()
    uiStore.showToast('已新增自定义闪卡词条')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Filter & Flashcard Quiz Mode Bar */}
      <div
        className="rs-card"
        style={{
          padding: '12px 15px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="rs-segmented">
            {(
              [
                ['all', 'vocab', `全部 (${counts.all})`],
                ['due', 'bell', `今日待复习 (${counts.due})`],
                ['learning', 'flame', `待强化 (${counts.learning})`],
                ['reviewing', 'clock', `巩固中 (${counts.reviewing})`],
                ['mastered', 'check', `已掌握 (${counts.mastered})`],
              ] as Array<[VocabMasteryLevel | 'all' | 'due', RsIconName, string]>
            ).map(([lv, ic, label]) => (
              <button
                key={lv}
                type="button"
                className="rs-segmented-item"
                data-active={masteryFilter === lv ? 'true' : 'false'}
                aria-label={label}
                title={label}
                onClick={() => {
                  setMasteryFilter(lv)
                  setQuizIndex(0)
                  setQuizFlipped(false)
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
              </button>
            ))}
          </div>

          {counts.highlightCards > 0 && (
            <div className="rs-segmented">
              {(
                [
                  ['all', 'layout', '全类型'],
                  ['vocab', 'dictionary', '生词术语'],
                  ['highlight', 'highlights', `摘录闪卡 (${counts.highlightCards})`],
                ] as const
              ).map(([kd, ic, lb]) => (
                <button
                  key={kd}
                  type="button"
                  className="rs-segmented-item"
                  data-active={kindFilter === kd ? 'true' : 'false'}
                  aria-label={lb}
                  title={lb}
                  onClick={() => {
                    setKindFilter(kd)
                    setQuizIndex(0)
                    setQuizFlipped(false)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                </button>
              ))}
            </div>
          )}

          <input
            type="text"
            className="rs-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索生词、专业术语、原句或书名..."
            style={{ width: 210 }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          {canDeleteInDsh && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={creatingCard ? '收起新建闪卡' : '新建闪卡'}
              title="手动新建生词、概念或自测问答卡"
              onClick={() => setCreatingCard((v) => !v)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={creatingCard ? 'close' : 'plus'}
                label={creatingCard ? '收起新建' : '新建闪卡'}
                size={12.5}
              />
            </button>
          )}

          {filtered.length > 1 && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="随机洗牌"
              title="随机打乱当前闪卡顺序"
              onClick={handleShuffleDeck}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label="洗牌" size={12.5} />
            </button>
          )}

          <button
            type="button"
            className={quizMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            disabled={filtered.length === 0}
            aria-label={quizMode ? '返回词表视图' : '开启闪卡自测'}
            title={quizMode ? '返回生词词表列表视图' : '开启正反面翻转与多题型闪卡自测'}
            onClick={() => {
              setQuizMode((v) => !v)
              setQuizIndex(0)
              setQuizFlipped(false)
            }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="dice"
              label={quizMode ? '返回词表视图' : '开启闪卡自测'}
              size={13}
            />
          </button>
        </div>
      </div>

      {creatingCard && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>手动新建闪卡（支持词汇术语或知识点提问）</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            <input
              type="text"
              className="rs-input"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder="正面：单词 / 专业术语 / 核心提问..."
            />
            <input
              type="text"
              className="rs-input"
              value={newSentence}
              onChange={(e) => setNewSentence(e.target.value)}
              placeholder="可选：包含该词的原句语境（用于挖空自测）..."
            />
          </div>
          <textarea
            rows={2}
            className="rs-input"
            value={newBrief}
            onChange={(e) => setNewBrief(e.target.value)}
            placeholder="背面：释义、答案解析或助记笔记..."
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="取消新建闪卡"
              title="取消"
              onClick={() => setCreatingCard(false)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={!newTerm.trim() || !newBrief.trim()}
              aria-label="保存闪卡"
              title="保存到闪卡本"
              onClick={() => void handleCreateManualCard()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存闪卡" size={12} />
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rs-card" role="status" style={{ padding: 24, color: 'var(--rs-ink-3)', fontSize: 13, lineHeight: 1.6 }}>
          {masteryFilter === 'due' && marks.length > 0 && counts.due === 0
            ? '今日复习完成'
            : '暂无匹配的闪卡记录。您可以在阅读器或对话中划词使用「快解 / 快译 / 词典」沉淀词条，也可以在摘录卡片底部点击「加入闪卡」或点击右上角「新建闪卡」。'}
        </div>
      ) : quizMode && activeQuizCard ? (
        /* Interactive Multi-Mode Flashcard Self-Test Stage */
        <div
          className="rs-card"
          style={{
            maxWidth: 680,
            width: '100%',
            margin: '6px auto',
            padding: '22px 26px',
            display: 'flex',
            flexDirection: 'column',
            gap: 15,
            boxShadow: 'var(--rs-shadow-card)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>
              闪卡自测 · 第 {Math.min(quizIndex + 1, filtered.length)} / {filtered.length} 张
              {activeQuizCard.sourceTitle ? ` · 出自《${activeQuizCard.sourceTitle}》` : ''}
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <div className="rs-segmented" style={{ padding: 2 }}>
                {(
                  [
                    ['term-to-def', 'vocab', '看词想义'],
                    ['cloze-to-term', 'puzzle', '语境猜词'],
                    ['listen-to-term', 'volume', '听音辨词'],
                  ] as Array<[QuizPromptStyle, RsIconName, string]>
                ).map(([st, ic, lb]) => (
                  <button
                    key={st}
                    type="button"
                    className="rs-segmented-item"
                    data-active={quizStyle === st ? 'true' : 'false'}
                    aria-label={lb}
                    title={`切换题型：${lb}`}
                    onClick={() => {
                      setQuizStyle(st)
                      setQuizFlipped(false)
                    }}
                    style={{ padding: '2px 8px', fontSize: 11 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="单次发音朗读"
                title="单次朗读当前词条 (快捷键 R)"
                onClick={() => speakCard(activeQuizCard)}
                style={{ padding: '3px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="发音" size={12} />
              </button>
            </div>
          </div>

          <div
            onClick={() => setQuizFlipped((v) => !v)}
            style={{
              padding: '24px 22px',
              borderRadius: 12,
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
              cursor: 'pointer',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {quizStyle === 'term-to-def' && (
              <>
                <div className="rs-display" style={{ fontSize: 24, fontWeight: 700, color: 'var(--rs-ink-1)' }}>
                  {activeQuizCard.term}
                </div>
                {activeQuizCard.sentence && activeQuizCard.cardKind !== 'highlight' && (
                  <div className="rs-reading" style={{ fontSize: 13.5, color: 'var(--rs-ink-2)', lineHeight: 1.65 }}>
                    “{activeQuizCard.sentence}”
                  </div>
                )}
              </>
            )}

            {quizStyle === 'cloze-to-term' && (
              <>
                <div style={{ fontSize: 13, color: 'var(--rs-ink-2)', lineHeight: 1.65 }}>
                  释义线索：{activeQuizCard.brief}
                </div>
                {activeQuizCard.sentence && (
                  <div className="rs-reading" style={{ fontSize: 15, fontWeight: 600, color: 'var(--rs-ink-1)', lineHeight: 1.7 }}>
                    “{quizFlipped ? activeQuizCard.sentence : maskClozeSentence(activeQuizCard.sentence, activeQuizCard.term)}”
                  </div>
                )}
              </>
            )}

            {quizStyle === 'listen-to-term' && (
              <>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                  {quizFlipped ? activeQuizCard.term : '请根据语音播报回忆词形与释义（按 R 重听）'}
                </div>
                {activeQuizCard.sentence && !quizFlipped && (
                  <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)' }}>
                    语境提示：{maskClozeSentence(activeQuizCard.sentence, activeQuizCard.term)}
                  </div>
                )}
              </>
            )}

            {!quizFlipped && (
              <div style={{ fontSize: 11.5, color: 'var(--rs-accent)', marginTop: 4, fontWeight: 500 }}>
                点击卡片或按 Space 键翻转揭晓答案
              </div>
            )}
          </div>

          {quizFlipped && (
            <div
              className="rs-reading"
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                borderLeft: '3px solid var(--rs-accent)',
                background: 'var(--rs-surface)',
                border: '1px solid var(--rs-border)',
                fontSize: 13,
                lineHeight: 1.7,
              }}
            >
              {quizStyle !== 'term-to-def' && (
                <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6, color: 'var(--rs-accent)' }}>
                  答案：{activeQuizCard.term}
                </div>
              )}
              <div
                dangerouslySetInnerHTML={{
                  __html: vocabMd.render(activeQuizCard.detailMd || activeQuizCard.brief),
                }}
              />
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="上一张"
                title="上一张闪卡 (←)"
                onClick={() => {
                  setQuizFlipped(false)
                  setQuizIndex((i) => (i - 1 + filtered.length) % filtered.length)
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="chevronLeft" label="上一张" size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="下一张"
                title="下一张闪卡 (→)"
                onClick={() => {
                  setQuizFlipped(false)
                  setQuizIndex((i) => (i + 1) % filtered.length)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="chevronRight"
                  label="下一张"
                  size={12}
                  iconPosition="right"
                />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="还需强化"
                disabled={grading}
                title="标记为还需强化 · 10分钟后重现 (快捷键 1)"
                onClick={() => void handleGradeCard(activeQuizCard.id, 'learning', true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="flame" label="1 还需强化" size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="巩固中"
                disabled={grading}
                title="标记为巩固中 · 间隔翻倍复习 (快捷键 2)"
                onClick={() => void handleGradeCard(activeQuizCard.id, 'reviewing', true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label="2 巩固中" size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label="已掌握"
                disabled={grading}
                title="标记为已掌握 · 长周期巩固 (快捷键 3)"
                onClick={() => void handleGradeCard(activeQuizCard.id, 'mastered', true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="3 已掌握" size={12} />
              </button>
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', textAlign: 'center' }}>
            快捷键：<code>Space</code> 翻面 · <code>1 / 2 / 3</code> 评定熟练度 · <code>R</code> 发音 · <code>← / →</code> 切卡
          </div>
        </div>
      ) : (
        /* Vocabulary & Highlight Flashcard Grid List */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: 12 }}>
          {filtered.map((m) => {
            const mastery = m.mastery ?? 'learning'
            const isExpanded = expandedId === m.id
            const srsBadge = formatSrsNextReviewBadge(m, now)
            return (
              <div
                key={m.id}
                ref={focusMarkId === m.id ? focusLinkedCard : undefined}
                data-rs-lookup-id={m.id}
                tabIndex={-1}
                aria-label={m.term}
                className="rs-card"
                style={{
                  display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10,
                  outline: focusMarkId === m.id && isExpanded ? '2px solid var(--rs-accent)' : undefined,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <span
                        className="rs-display"
                        style={{ fontWeight: 700, fontSize: 15.5, color: 'var(--rs-ink-1)' }}
                      >
                        {m.term}
                      </span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={`发音 ${m.term}`}
                        onClick={() =>
                          uiStore.playOneShotPreview({
                            id: `vocab-list:${m.id}`,
                            title: `发音 · ${m.term}`,
                            text: m.term,
                            ephemeral: true,
                          })
                        }
                        title="单次发音（播完即停）"
                        style={{ padding: '2px 6px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="发音" size={12} />
                      </button>
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      {m.cardKind === 'highlight' && (
                        <span
                          style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'var(--rs-surface-subtle)',
                            color: 'var(--rs-ink-2)',
                          }}
                        >
                          摘录卡
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: '2px 7px',
                          borderRadius: 999,
                          fontWeight: 600,
                          background:
                            mastery === 'mastered'
                              ? 'rgba(16, 185, 129, 0.14)'
                              : srsBadge.due
                                ? 'var(--rs-accent-soft)'
                                : 'var(--rs-surface-subtle)',
                          color:
                            mastery === 'mastered'
                              ? '#059669'
                              : srsBadge.due
                                ? 'var(--rs-accent)'
                                : 'var(--rs-ink-2)',
                        }}
                      >
                        {srsBadge.label}
                        {m.reviewCount ? ` · ${m.reviewCount}次` : ''}
                      </span>
                    </div>
                  </div>

                  {m.sourceTitle && (
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                      来源：《{m.sourceTitle}》
                    </div>
                  )}

                  {isExpanded && m.detailMd ? (
                    <div
                      className="rs-reading"
                      style={{
                        fontSize: 12.5,
                        lineHeight: 1.65,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--rs-surface-subtle)',
                      }}
                      dangerouslySetInnerHTML={{ __html: vocabMd.render(m.detailMd) }}
                    />
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--rs-ink-1)', lineHeight: 1.6 }}>{m.brief}</div>
                  )}

                  {m.sentence && (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--rs-ink-3)',
                        paddingLeft: 8,
                        borderLeft: '2px solid var(--rs-border-strong)',
                        lineHeight: 1.5,
                      }}
                    >
                      {m.sentence}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 5 }}>
                    {m.detailMd && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={isExpanded ? '收起详解' : '展开详解'}
                        title={isExpanded ? '收起详解' : '展开详解'}
                        onClick={() => setExpandedId(isExpanded ? null : m.id)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={isExpanded ? 'chevronUp' : 'chevronDown'}
                          label={isExpanded ? '收起详解' : '展开详解'}
                          size={11}
                        />
                      </button>
                    )}
                    {m.filePath && m.filePath !== 'QuickQuery' && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label="定位原文"
                        title="跳转至文献原文位置"
                        onClick={() => uiStore.navigateToReader(m.archiveId || m.filePath, m.sentence || m.term)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label="定位原文" size={11} />
                      </button>
                    )}
                  </div>

                  {canDeleteInDsh && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={mastery === 'mastered' ? '重回学习' : '标为已掌握'}
                        disabled={grading}
                        title={mastery === 'mastered' ? '安排 10 分钟后强化' : '标记为已掌握'}
                        onClick={() =>
                          void handleGradeCard(m.id, mastery === 'mastered' ? 'learning' : 'mastered')
                        }
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={mastery === 'mastered' ? 'undo' : 'check'}
                          label={mastery === 'mastered' ? '重回学习' : '标为已掌握'}
                          size={11}
                        />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="删除此词条"
                        onClick={async () => {
                          await rsApi.deleteLookupMark(m.id)
                          await loadMarks()
                        }}
                        title="删除此词条"
                        style={{ padding: '3px 6px', color: 'var(--rs-ink-3)', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除" size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
