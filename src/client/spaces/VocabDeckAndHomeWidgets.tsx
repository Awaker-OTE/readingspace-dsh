import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { isLookupMarkDue } from '../../core/lookup-review.ts'
import type {
  ArchiveItem,
  FlashcardKind,
  LookupMarkRecord,
  PomodoroHistoryEntry,
  ReadingSpaceOverview,
  VocabMasteryLevel,
} from '../../core/types.ts'
import { translate, useI18n, type ResolvedLocaleId } from '../../i18n/index.ts'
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

function formatDurationMinutes(seconds: number, locale: ResolvedLocaleId): string {
  const mins = Math.round(seconds / 60)
  if (mins < 1) return translate(locale, 'home.duration.seconds', { n: Math.max(1, Math.round(seconds)) })
  if (mins < 60) return translate(locale, 'home.duration.minutes', { n: mins })
  const h = Math.floor(mins / 60)
  const rem = mins % 60
  return rem > 0
    ? translate(locale, 'home.duration.hoursMinutes', { h, m: rem })
    : translate(locale, 'home.duration.hours', { h })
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

function formatSrsNextReviewBadge(
  mark: LookupMarkRecord,
  now: number,
  locale: ResolvedLocaleId,
): { label: string; due: boolean } {
  const mastery = mark.mastery ?? 'learning'
  if (isLookupMarkDue(mark, now)) {
    return {
      label: mastery === 'mastered'
        ? translate(locale, 'home.vocabDeck.srsDueReview')
        : translate(locale, 'home.vocabDeck.srsDueToday'),
      due: true,
    }
  }
  if (typeof mark.nextReviewAt === 'number' && mark.nextReviewAt > now && Number.isFinite(mark.nextReviewAt)) {
    const diffMs = mark.nextReviewAt - now
    if (diffMs < 3_600_000) {
      return {
        label: translate(locale, 'home.vocabDeck.srsMinutesLater', { n: Math.ceil(diffMs / 60_000) }),
        due: false,
      }
    }
    const days = Math.ceil(diffMs / 86_400_000)
    return { label: translate(locale, 'home.vocabDeck.srsDaysLater', { n: days }), due: false }
  }
  return { label: translate(locale, 'home.vocabDeck.srsMastered'), due: false }
}

function maskClozeSentence(sentence: string, term: string, locale: ResolvedLocaleId): string {
  const cleanTerm = term.trim()
  if (!sentence || !cleanTerm || cleanTerm.length > 36) return sentence
  const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const replaced = sentence.replace(new RegExp(escaped, 'gi'), ' ______ ')
  return replaced === sentence ? `${sentence}${translate(locale, 'home.vocabDeck.clozeFallbackSuffix')}` : replaced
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
  const { t } = useI18n()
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
        title={t('home.pomodoro.title')}
        badge={todayPomodoros > 0 ? t('home.pomodoro.todayRoundsBadge', { count: todayPomodoros }) : undefined}
        actions={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['focus', 'flame', t('home.pomodoro.phaseFocus')],
                  ['shortBreak', 'clock', t('home.pomodoro.phaseShortBreak')],
                  ['longBreak', 'moon', t('home.pomodoro.phaseLongBreak')],
                ] as Array<[PomodoroPhase, RsIconName, string]>
              ).map(([ph, ic, label]) => (
                <button
                  key={ph}
                  type="button"
                  className="rs-segmented-item"
                  data-active={pom.phase === ph ? 'true' : 'false'}
                  aria-label={label}
                  title={t('home.pomodoro.switchPhaseTitle', { phase: label })}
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
              aria-label={ui.pomodoroSoundEnabled ? t('home.pomodoro.soundOnAria') : t('home.pomodoro.soundOffAria')}
              title={ui.pomodoroSoundEnabled ? t('home.pomodoro.soundOnTitle') : t('home.pomodoro.soundOffTitle')}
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
                label={ui.pomodoroSoundEnabled ? t('home.pomodoro.soundOnLabel') : t('home.pomodoro.soundOffLabel')}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={ui.floatingPomodoroOpen ? t('home.pomodoro.miniCloseAria') : t('home.pomodoro.miniOpenAria')}
              title={ui.floatingPomodoroOpen ? t('home.pomodoro.miniCloseTitle') : t('home.pomodoro.miniOpenTitle')}
              onClick={() => uiStore.setFloatingPomodoroOpen(!ui.floatingPomodoroOpen)}
              style={{
                padding: '3px 6px',
                fontSize: 11,
                color: ui.floatingPomodoroOpen ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pin" label={t('home.pomodoro.miniLabel')} size={12} />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('home.pomodoro.durationAria')}
              onClick={() => setEditingPomodoro((v) => !v)}
              title={t('home.pomodoro.durationTitle')}
              style={{ padding: '3px 6px', fontSize: 11 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sliders"
                label={editingPomodoro ? t('common.action.done') : t('home.pomodoro.durationLabel')}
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
            <span style={{ color: 'var(--rs-ink-3)' }}>{t('home.pomodoro.focusMinutesLabel')}</span>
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
            <span style={{ color: 'var(--rs-ink-3)' }}>{t('home.pomodoro.shortBreakMinutesLabel')}</span>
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
            <span style={{ color: 'var(--rs-ink-3)' }}>{t('home.pomodoro.longBreakMinutesLabel')}</span>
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
                    ? t('home.pomodoro.statusFocusing')
                    : t('home.pomodoro.statusFocusReady')
                  : pom.phase === 'shortBreak'
                    ? t('home.pomodoro.statusShortBreak')
                    : t('home.pomodoro.statusLongBreak')}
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
                    title={t('home.pomodoro.bindArchiveTitle')}
                    style={{ padding: '2px 6px', fontSize: 11, maxWidth: 195 }}
                  >
                    <option value="">{t('home.pomodoro.unboundArchive')}</option>
                    {recentBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {t('home.pomodoro.bookOption', { title: b.title.slice(0, 18) })}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>
                {t('home.pomodoro.backgroundHint')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={pom.running ? t('home.pomodoro.pauseAria') : t('home.pomodoro.startAria')}
              title={pom.running ? t('home.pomodoro.pauseAria') : t('home.pomodoro.startAria')}
              onClick={uiStore.togglePomodoroRunning}
              style={{ padding: '6px 13px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={pom.running ? 'pause' : 'play'}
                label={pom.running ? t('home.pomodoro.pauseLabel') : t('home.pomodoro.startLabel')}
                size={12}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('home.pomodoro.resetAria')}
              title={t('home.pomodoro.resetTitle')}
              onClick={uiStore.resetPomodoro}
              style={{ padding: '4px 10px', fontSize: 11, justifyContent: 'center' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('common.action.reset')} size={11} />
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
  const { t } = useI18n()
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
        uiStore.showToast(t('home.goals.uncheckedToast'))
      } else {
        await rsApi.recordActivity({
          checkedIn: true,
        })
        await onReloadOverview()
        uiStore.showToast(t('home.goals.checkedToast'))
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
        title={t('home.goals.title')}
        badge={t('home.goals.streakBadge', { days: overview?.streakDays ?? 0 })}
        actions={
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label={t('home.goals.editAria')}
            onClick={() => setEditingGoals((v) => !v)}
            title={t('home.goals.editTitle')}
            style={{ padding: '3px 6px', fontSize: 11 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="sliders"
              label={editingGoals ? t('common.action.done') : t('home.goals.editLabel')}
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
            <span style={{ color: 'var(--rs-ink-3)' }}>{t('home.goals.dailyMinutesInput')}</span>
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
            <span style={{ color: 'var(--rs-ink-3)' }}>{t('home.goals.dailyHighlightsInput')}</span>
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
              <span style={{ color: 'var(--rs-ink-2)' }}>{t('home.goals.todayMinutesLabel')}</span>
              <span className="rs-num" style={{ fontWeight: 600 }}>
                {t('home.goals.todayMinutesProgress', { current: todayMinutes, target: goals.dailyMinutesTarget, pct: minProgressPct })}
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
              <span style={{ color: 'var(--rs-ink-2)' }}>{t('home.goals.todayHighlightsLabel')}</span>
              <span className="rs-num" style={{ fontWeight: 600 }}>
                {t('home.goals.todayHighlightsProgress', { current: todayHighlights, target: goals.dailyHighlightsTarget, pct: hlProgressPct })}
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
              {isCheckedIn ? t('home.goals.checkedInHint') : t('home.goals.notCheckedInHint')}
            </span>
            <button
              type="button"
              className={isCheckedIn ? 'rs-btn rs-btn-pill' : 'rs-btn rs-btn-primary'}
              data-active={isCheckedIn ? 'true' : 'false'}
              disabled={checkingIn}
              aria-label={isCheckedIn ? t('home.goals.checkedInAria') : t('home.goals.checkInAria')}
              title={isCheckedIn ? t('home.goals.checkedInTitle') : t('home.goals.checkInTitle')}
              onClick={() => void handleToggleCheckIn()}
              style={{ padding: '4px 11px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="check"
                label={isCheckedIn ? t('home.goals.checkedInLabel') : t('home.goals.checkInLabel')}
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
  const { t, locale, formatDate } = useI18n()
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
      const bookKey = item.archiveId || item.noteName || '__unbound__'
      const cur = byBook.get(bookKey) ?? {
        key: bookKey,
        archiveId: item.archiveId,
        title: item.noteName || t('home.pomodoroBoard.freeReading'),
        focusSeconds: 0,
        count: 0,
      }
      cur.focusSeconds += item.focusSeconds
      cur.count += 1
      byBook.set(bookKey, cur)
    }

    const bookRanks = Array.from(byBook.values()).sort((a, b) => b.focusSeconds - a.focusSeconds)
    return { todayFocusSecs, todayCount, weekFocusSecs, rottenCount, bookRanks }
  }, [history, t])

  const handleExportMarkdown = () => {
    const dateOpts: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }
    const lines = [
      t('home.pomodoroBoard.exportHeading'),
      t('home.pomodoroBoard.exportTime', { time: formatDate(Date.now(), dateOpts) }),
      '',
      t('home.pomodoroBoard.exportTodayLine', {
        count: stats.todayCount,
        duration: formatDurationMinutes(stats.todayFocusSecs, locale),
      }),
      t('home.pomodoroBoard.exportWeekLine', { duration: formatDurationMinutes(stats.weekFocusSecs, locale) }),
      t('home.pomodoroBoard.exportRottenLine', { count: stats.rottenCount }),
      '',
      t('home.pomodoroBoard.exportLogHeading'),
      ...history.map((h) => {
        const dt = formatDate(h.endedAt, dateOpts)
        const status = h.rotten ? t('home.pomodoroBoard.exportStatusRotten') : t('home.pomodoroBoard.exportStatusDone')
        const book = h.noteName ? t('home.pomodoroBoard.exportBookSuffix', { title: h.noteName }) : ''
        return `- ${dt} ${status} ${formatDurationMinutes(h.focusSeconds, locale)}${book}`
      }),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pomodoro-records-${getLocalTodayIso()}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    uiStore.showToast(t('home.pomodoroBoard.exportToast'))
  }

  return (
    <section className="rs-card rs-section-card" style={{ padding: '14px 16px', height: '100%' }}>
      <RsCardHeader
        uiStore={uiStore}
        icon="data"
        watermark="data"
        title={t('home.pomodoroBoard.title')}
        actions={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['timeline', 'clock', t('home.pomodoroBoard.tabTimeline')],
                  ['books', 'archive', t('home.pomodoroBoard.tabBooks')],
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
                  aria-label={t('home.pomodoroBoard.exportAria')}
                  title={t('home.pomodoroBoard.exportTitle')}
                  onClick={handleExportMarkdown}
                  style={{ padding: '3px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label={t('common.action.export')} size={11.5} />
                </button>
                {overview?.isStandaloneMode !== false &&
                  (confirmClear ? (
                    <>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={t('home.pomodoroBoard.confirmClearAria')}
                        title={t('home.pomodoroBoard.confirmClearTitle')}
                        onClick={async () => {
                          const res = await rsApi.clearPomodoroHistory()
                          setLocalHistory(res.history)
                          setConfirmClear(false)
                          await onReloadOverview()
                          uiStore.showToast(t('home.pomodoroBoard.clearedToast'))
                        }}
                        style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-danger)' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('home.pomodoroBoard.confirmClearLabel')} size={11} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('home.pomodoroBoard.cancelClearAria')}
                        title={t('home.pomodoroBoard.cancelClearAria')}
                        onClick={() => setConfirmClear(false)}
                        style={{ padding: '2px 6px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('home.pomodoroBoard.clearAria')}
                      title={t('home.pomodoroBoard.clearTitle')}
                      onClick={() => setConfirmClear(true)}
                      style={{ padding: '3px 6px', fontSize: 11, color: 'var(--rs-ink-3)' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.clear')} size={11.5} />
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
          <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>{t('home.pomodoroBoard.statTodayLabel')}</div>
          <div className="rs-num" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
            {t('home.pomodoroBoard.statTodayValue', { count: stats.todayCount, minutes: Math.round(stats.todayFocusSecs / 60) })}
          </div>
        </div>
        <div style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--rs-surface-subtle)', border: '1px solid var(--rs-border)' }}>
          <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>{t('home.pomodoroBoard.statWeekLabel')}</div>
          <div className="rs-num" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
            {formatDurationMinutes(stats.weekFocusSecs, locale)}
          </div>
        </div>
        <div style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--rs-surface-subtle)', border: '1px solid var(--rs-border)' }}>
          <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>{t('home.pomodoroBoard.statRottenLabel')}</div>
          <div className="rs-num" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2, color: stats.rottenCount > 0 ? 'var(--rs-ink-2)' : 'var(--rs-ink-3)' }}>
            {t('home.pomodoroBoard.statRottenValue', { count: stats.rottenCount })}
          </div>
        </div>
      </div>

      {history.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '8px 0', lineHeight: 1.5 }}>
          {t('home.pomodoroBoard.empty')}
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
                    {formatDurationMinutes(item.focusSeconds, locale)}
                  </span>
                  {item.rotten && (
                    <span style={{ fontSize: 10, color: '#d97706', fontWeight: 600, flexShrink: 0 }}>{t('home.pomodoroBoard.rottenBadge')}</span>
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
                      {t('home.pomodoroBoard.bookTitleWrapped', { title: item.noteName })}
                    </span>
                  )}
                </div>
                {overview?.isStandaloneMode !== false && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('home.pomodoroBoard.deleteItemAria')}
                    title={t('home.pomodoroBoard.deleteItemTitle')}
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
                  {row.archiveId ? t('home.pomodoroBoard.bookTitleWrapped', { title: row.title }) : row.title}
                </span>
              </div>
              <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', flexShrink: 0 }}>
                {t('home.pomodoroBoard.bookRankValue', {
                  count: row.count,
                  duration: formatDurationMinutes(row.focusSeconds, locale),
                })}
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
  const { t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [marks, setMarks] = useState<LookupMarkRecord[]>([])
  const [flipped, setFlipped] = useState(false)
  const [grading, setGrading] = useState(false)
  const gradingRef = useRef(false)

  const load = useCallback(async () => {
    const res = await rsApi.listLookupMarks()
    setMarks(res.marks.filter((m) => m.inVocabBook !== false))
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
      setMarks(result.marks.filter((m) => m.inVocabBook !== false))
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
        title={t('home.flashcardMini.title')}
        badge={dueDeck.length > 0 ? t('home.flashcardMini.dueBadge', { count: dueDeck.length }) : undefined}
        actions={
          <button
            type="button"
            className="rs-btn rs-btn-ghost rs-action-link"
            aria-label={t('home.flashcardMini.openDeckAria')}
            title={t('home.flashcardMini.openDeckTitle')}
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
              label={t('home.flashcardMini.openDeckLabel')}
              size={12}
              iconPosition="right"
            />
          </button>
        }
      />

      <div className="rs-card-body">

      {!active ? (
        <div role="status" style={{ fontSize: 12, color: 'var(--rs-ink-3)', padding: '12px 0', lineHeight: 1.55 }}>
          {marks.length ? t('home.flashcardMini.allDoneToday') : t('home.flashcardMini.empty')}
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
                <button type="button" className="rs-btn rs-btn-ghost" aria-label={flipped ? t('home.flashcardMini.backToTerm') : t('home.flashcardMini.showAnswer')}
                  title={flipped ? t('home.flashcardMini.backToTerm') : t('home.flashcardMini.showAnswer')} aria-expanded={flipped} onClick={(event) => {
                    event.stopPropagation()
                    setFlipped((value) => !value)
                  }}>
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={flipped ? 'chevronUp' : 'chevronDown'} label={flipped ? t('home.flashcardMini.backToTerm') : t('home.flashcardMini.showAnswer')} />
                </button>
                <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('home.flashcardMini.speakAria', { term: active.term })}
                title={t('home.flashcardMini.speakTitle')}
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
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('home.flashcardMini.speakLabel')} size={11.5} />
                </button>
              </div>
            </div>
            {flipped ? (
              <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>{active.brief}</div>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--rs-accent)' }}>
                {t('home.flashcardMini.flipHint')}{active.sourceTitle ? t('home.flashcardMini.sourceSuffix', { title: active.sourceTitle }) : ''}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('home.flashcardMini.gradeLearningAria')}
              disabled={grading}
              title={t('home.flashcardMini.gradeLearningTitle')}
              onClick={() => void handleGrade('learning')}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '4px 6px' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="flame" label={t('home.flashcardMini.gradeLearningLabel')} size={11} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('home.flashcardMini.gradeReviewingAria')}
              disabled={grading}
              title={t('home.flashcardMini.gradeReviewingTitle')}
              onClick={() => void handleGrade('reviewing')}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '4px 6px' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label={t('home.flashcardMini.gradeReviewingLabel')} size={11} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('home.flashcardMini.gradeMasteredAria')}
              disabled={grading}
              title={t('home.flashcardMini.gradeMasteredTitle')}
              onClick={() => void handleGrade('mastered')}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '4px 6px' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('home.flashcardMini.gradeMasteredLabel')} size={11} />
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
  subViewSwitcher,
}: {
  uiStore: ReadingSpaceUiStore
  canDeleteInDsh: boolean
  focusMarkId?: string | null
  subViewSwitcher?: ReactNode
}) {
  const { t, locale } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [marks, setMarks] = useState<LookupMarkRecord[]>([])
  const [masteryFilter, setMasteryFilter] = useState<VocabMasteryLevel | 'all' | 'due'>('all')
  const [kindFilter, setKindFilter] = useState<'all' | FlashcardKind>('all')
  const [bookFilter, setBookFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [quizMode, setQuizMode] = useState(false)
  const [quizStyle, setQuizStyle] = useState<QuizPromptStyle>('term-to-def')
  const [shuffledIds, setShuffledIds] = useState<string[] | null>(null)
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizFlipped, setQuizFlipped] = useState(false)
  const [grading, setGrading] = useState(false)
  const gradingRef = useRef(false)
  const [undoState, setUndoState] = useState<{ message: string; records: LookupMarkRecord[] } | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const [cleanupMenuOpen, setCleanupMenuOpen] = useState(false)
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
    setMarks(res.marks.filter((m) => m.inVocabBook !== false))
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

  const bookOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>()
    for (const m of marks) {
      const key = m.filePath || 'QuickQuery'
      const label = m.sourceTitle || (key === 'QuickQuery' ? t('home.vocabDeck.customQuickQueryBook') : key)
      const prev = map.get(key)
      if (prev) prev.count += 1
      else map.set(key, { key, label, count: 1 })
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  }, [marks, t])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = marks.filter((m) => {
      const st = m.mastery ?? 'learning'
      const kd: FlashcardKind = m.cardKind === 'highlight' ? 'highlight' : 'vocab'
      if (bookFilter !== 'all' && (m.filePath || 'QuickQuery') !== bookFilter) return false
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
  }, [marks, bookFilter, masteryFilter, kindFilter, query, shuffledIds, now])

  const duplicateIdsInScope = useMemo(() => {
    const grouped = new Map<string, LookupMarkRecord[]>()
    for (const m of filtered) {
      const k = `${m.filePath || 'QuickQuery'}::${m.term.trim().replace(/\s+/g, ' ').toLowerCase()}`
      const arr = grouped.get(k)
      if (arr) arr.push(m)
      else grouped.set(k, [m])
    }
    const redundant: string[] = []
    const rankMastery = (lv?: VocabMasteryLevel) => (lv === 'mastered' ? 3 : lv === 'reviewing' ? 2 : 1)
    for (const group of grouped.values()) {
      if (group.length <= 1) continue
      const sorted = [...group].sort((a, b) => {
        const scoreA = (a.brief.trim().length > 2 ? 1 : 0) + (a.detailMd ? 1 : 0) + (a.sentence ? 1 : 0)
        const scoreB = (b.brief.trim().length > 2 ? 1 : 0) + (b.detailMd ? 1 : 0) + (b.sentence ? 1 : 0)
        if (scoreA !== scoreB) return scoreB - scoreA
        const mDiff = rankMastery(b.mastery) - rankMastery(a.mastery)
        if (mDiff !== 0) return mDiff
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      })
      for (const item of sorted.slice(1)) redundant.push(item.id)
    }
    return redundant
  }, [filtered])

  const masteredIdsInScope = useMemo(
    () => filtered.filter((m) => m.mastery === 'mastered').map((m) => m.id),
    [filtered],
  )

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    }
  }, [])

  const scheduleUndo = useCallback((message: string, records: LookupMarkRecord[]) => {
    if (!records.length) return
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    setUndoState({ message, records })
    undoTimerRef.current = window.setTimeout(() => {
      setUndoState(null)
      undoTimerRef.current = null
    }, 5000)
  }, [])

  const handleUndoDelete = useCallback(async () => {
    if (!undoState) return
    const pending = undoState
    setUndoState(null)
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    const res = await rsApi.restoreLookupMarks(pending.records)
    await loadMarks()
    if (res.restored > 0) {
      uiStore.showToast(
        res.restored === 1
          ? t('home.vocabDeck.restoredOneToast')
          : t('home.vocabDeck.restoredManyToast', { count: res.restored }),
      )
    }
  }, [undoState, loadMarks, uiStore, t])

  const handleDeleteMarks = useCallback(
    async (ids: string[], label: string, fromQuiz = false) => {
      if (!ids.length) return
      const currentFilteredCount = filtered.length
      const res = await rsApi.batchDeleteLookupMarks(ids)
      await loadMarks()
      if (fromQuiz) {
        setQuizFlipped(false)
        const nextRemaining = Math.max(0, currentFilteredCount - res.removed.length)
        if (nextRemaining === 0) {
          setQuizMode(false)
          setQuizIndex(0)
        } else {
          setQuizIndex((prev) => Math.min(prev, nextRemaining - 1))
        }
      }
      if (res.removed.length > 0) {
        scheduleUndo(label, res.removed)
      }
    },
    [filtered.length, loadMarks, scheduleUndo],
  )

  const activeQuizCard = filtered[quizIndex] ?? filtered[0] ?? null

  const speakCard = useCallback(
    (card: LookupMarkRecord) => {
      uiStore.playOneShotPreview({
        id: `quiz-speak:${card.id}`,
        title: t('home.vocabDeck.speakTrackTitle', { term: card.term }),
        text: card.term,
        ephemeral: true,
      })
    },
    [uiStore, t],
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
        setMarks(result.marks.filter((m) => m.inVocabBook !== false))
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
    uiStore.showToast(t('home.vocabDeck.shuffledToast'))
  }

  const handleCreateManualCard = async () => {
    if (!newTerm.trim() || !newBrief.trim()) return
    await rsApi.upsertLookupMark({
      filePath: 'QuickQuery',
      term: newTerm.trim(),
      brief: newBrief.trim(),
      sentence: newSentence.trim() || undefined,
      inVocabBook: true,
      mastery: 'learning',
    })
    setNewTerm('')
    setNewBrief('')
    setNewSentence('')
    setCreatingCard(false)
    await loadMarks()
    uiStore.showToast(t('home.vocabDeck.createdToast'))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Unified Borderless Page Header: Row 1 Search & Primary Actions, Row 2 Sub-View & Mastery Filters */}
      <div className="rs-page-header">
        <div className="rs-toolbar-row">
          <input
            type="search"
            className="rs-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('home.vocabDeck.searchPlaceholder')}
            style={{ flex: '1 1 200px', minWidth: 0, maxWidth: 320 }}
          />

          <select
            className="rs-input"
            aria-label={t('home.vocabDeck.bookFilterAria')}
            value={bookFilter}
            onChange={(e) => {
              setBookFilter(e.target.value)
              setQuizIndex(0)
              setQuizFlipped(false)
            }}
            style={{ maxWidth: 220 }}
          >
            <option value="all">{t('home.vocabDeck.allBooksOption', { count: marks.length })}</option>
            {bookOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label} ({opt.count})
              </option>
            ))}
          </select>

          {canDeleteInDsh && (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('home.vocabDeck.batchCleanupAria')}
                title={t('home.vocabDeck.batchCleanupTitle')}
                onClick={() => setCleanupMenuOpen((v) => !v)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('home.vocabDeck.batchCleanupLabel')} size={12.5} />
              </button>
              {cleanupMenuOpen && (
                <div
                  className="rs-card"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    minWidth: 220,
                    padding: 6,
                    zIndex: 40,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    boxShadow: 'var(--rs-shadow-card)',
                  }}
                >
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    disabled={duplicateIdsInScope.length === 0}
                    style={{ justifyContent: 'flex-start', fontSize: 12, padding: '6px 8px' }}
                    onClick={() => {
                      setCleanupMenuOpen(false)
                      if (!duplicateIdsInScope.length) return
                      if (window.confirm(t('home.vocabDeck.confirmCleanDupes', { count: duplicateIdsInScope.length }))) {
                        void handleDeleteMarks(
                          duplicateIdsInScope,
                          t('home.vocabDeck.cleanedDupesUndo', { count: duplicateIdsInScope.length }),
                        )
                      }
                    }}
                  >
                    {t('home.vocabDeck.cleanDupesOption', { count: duplicateIdsInScope.length })}
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    disabled={masteredIdsInScope.length === 0}
                    style={{ justifyContent: 'flex-start', fontSize: 12, padding: '6px 8px', color: 'var(--rs-danger, #dc2626)' }}
                    onClick={() => {
                      setCleanupMenuOpen(false)
                      if (!masteredIdsInScope.length) return
                      if (window.confirm(t('home.vocabDeck.confirmClearMastered', { count: masteredIdsInScope.length }))) {
                        void handleDeleteMarks(
                          masteredIdsInScope,
                          t('home.vocabDeck.clearedMasteredUndo', { count: masteredIdsInScope.length }),
                        )
                      }
                    }}
                  >
                    {t('home.vocabDeck.clearMasteredOption', { count: masteredIdsInScope.length })}
                  </button>
                </div>
              )}
            </div>
          )}

          {canDeleteInDsh && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={creatingCard ? t('home.vocabDeck.closeCreateAria') : t('home.vocabDeck.createAria')}
              title={t('home.vocabDeck.createTitle')}
              onClick={() => setCreatingCard((v) => !v)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={creatingCard ? 'close' : 'plus'}
                label={creatingCard ? t('home.vocabDeck.closeCreateLabel') : t('home.vocabDeck.createLabel')}
                size={12.5}
              />
            </button>
          )}

          {filtered.length > 1 && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('home.vocabDeck.shuffleAria')}
              title={t('home.vocabDeck.shuffleTitle')}
              onClick={handleShuffleDeck}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('home.vocabDeck.shuffleLabel')} size={12.5} />
            </button>
          )}

          <button
            type="button"
            className={quizMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            disabled={filtered.length === 0}
            aria-label={quizMode ? t('home.vocabDeck.backToListAria') : t('home.vocabDeck.startQuizAria')}
            title={quizMode ? t('home.vocabDeck.backToListTitle') : t('home.vocabDeck.startQuizTitle')}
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
              label={quizMode ? t('home.vocabDeck.backToListAria') : t('home.vocabDeck.startQuizAria')}
              size={13}
            />
          </button>
        </div>

        <div className="rs-toolbar-row">
          {subViewSwitcher}

          <div className="rs-segmented">
            {(
              [
                ['all', 'vocab', t('home.vocabDeck.filterAll', { count: counts.all })],
                ['due', 'bell', t('home.vocabDeck.filterDue', { count: counts.due })],
                ['learning', 'flame', t('home.vocabDeck.filterLearning', { count: counts.learning })],
                ['reviewing', 'clock', t('home.vocabDeck.filterReviewing', { count: counts.reviewing })],
                ['mastered', 'check', t('home.vocabDeck.filterMastered', { count: counts.mastered })],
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
                  ['all', 'layout', t('home.vocabDeck.kindAll')],
                  ['vocab', 'dictionary', t('home.vocabDeck.kindVocab')],
                  ['highlight', 'highlights', t('home.vocabDeck.kindHighlight', { count: counts.highlightCards })],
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
        </div>
      </div>

      {creatingCard && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{t('home.vocabDeck.createHeading')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            <input
              type="text"
              className="rs-input"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder={t('home.vocabDeck.frontPlaceholder')}
            />
            <input
              type="text"
              className="rs-input"
              value={newSentence}
              onChange={(e) => setNewSentence(e.target.value)}
              placeholder={t('home.vocabDeck.sentencePlaceholder')}
            />
          </div>
          <textarea
            rows={2}
            className="rs-input"
            value={newBrief}
            onChange={(e) => setNewBrief(e.target.value)}
            placeholder={t('home.vocabDeck.backPlaceholder')}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('home.vocabDeck.cancelCreateAria')}
              title={t('common.action.cancel')}
              onClick={() => setCreatingCard(false)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={!newTerm.trim() || !newBrief.trim()}
              aria-label={t('home.vocabDeck.saveCardAria')}
              title={t('home.vocabDeck.saveCardTitle')}
              onClick={() => void handleCreateManualCard()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('home.vocabDeck.saveCardLabel')} size={12} />
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rs-card" role="status" style={{ padding: 24, color: 'var(--rs-ink-3)', fontSize: 13, lineHeight: 1.6 }}>
          {masteryFilter === 'due' && marks.length > 0 && counts.due === 0
            ? t('home.flashcardMini.allDoneToday')
            : t('home.vocabDeck.emptyList')}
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
              {t('home.vocabDeck.quizProgress', { current: Math.min(quizIndex + 1, filtered.length), total: filtered.length })}
              {activeQuizCard.sourceTitle ? t('home.flashcardMini.sourceSuffix', { title: activeQuizCard.sourceTitle }) : ''}
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <div className="rs-segmented" style={{ padding: 2 }}>
                {(
                  [
                    ['term-to-def', 'vocab', t('home.vocabDeck.quizStyleTermToDef')],
                    ['cloze-to-term', 'puzzle', t('home.vocabDeck.quizStyleCloze')],
                    ['listen-to-term', 'volume', t('home.vocabDeck.quizStyleListen')],
                  ] as Array<[QuizPromptStyle, RsIconName, string]>
                ).map(([st, ic, lb]) => (
                  <button
                    key={st}
                    type="button"
                    className="rs-segmented-item"
                    data-active={quizStyle === st ? 'true' : 'false'}
                    aria-label={lb}
                    title={t('home.vocabDeck.switchQuizStyleTitle', { style: lb })}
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
                aria-label={t('home.vocabDeck.quizSpeakAria')}
                title={t('home.vocabDeck.quizSpeakTitle')}
                onClick={() => speakCard(activeQuizCard)}
                style={{ padding: '3px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('home.flashcardMini.speakLabel')} size={12} />
              </button>

              {canDeleteInDsh && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('home.vocabDeck.deleteCurrentAria', { term: activeQuizCard.term })}
                  title={t('home.vocabDeck.deleteCurrentTitle')}
                  onClick={() => void handleDeleteMarks([activeQuizCard.id], t('home.vocabDeck.deletedUndo', { term: activeQuizCard.term }), true)}
                  style={{ padding: '3px 8px', fontSize: 11.5, color: 'var(--rs-ink-3)' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.delete')} size={12} />
                </button>
              )}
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
                  {t('home.vocabDeck.clozeHintPrefix', { brief: activeQuizCard.brief })}
                </div>
                {activeQuizCard.sentence && (
                  <div className="rs-reading" style={{ fontSize: 15, fontWeight: 600, color: 'var(--rs-ink-1)', lineHeight: 1.7 }}>
                    “{quizFlipped ? activeQuizCard.sentence : maskClozeSentence(activeQuizCard.sentence, activeQuizCard.term, locale)}”
                  </div>
                )}
              </>
            )}

            {quizStyle === 'listen-to-term' && (
              <>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                  {quizFlipped ? activeQuizCard.term : t('home.vocabDeck.listenPrompt')}
                </div>
                {activeQuizCard.sentence && !quizFlipped && (
                  <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)' }}>
                    {t('home.vocabDeck.listenContextPrefix', {
                      masked: maskClozeSentence(activeQuizCard.sentence, activeQuizCard.term, locale),
                    })}
                  </div>
                )}
              </>
            )}

            {!quizFlipped && (
              <div style={{ fontSize: 11.5, color: 'var(--rs-accent)', marginTop: 4, fontWeight: 500 }}>
                {t('home.vocabDeck.flipToReveal')}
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
                  {t('home.vocabDeck.answerPrefix', { term: activeQuizCard.term })}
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
                aria-label={t('home.vocabDeck.prevCard')}
                title={t('home.vocabDeck.prevCardTitle')}
                onClick={() => {
                  setQuizFlipped(false)
                  setQuizIndex((i) => (i - 1 + filtered.length) % filtered.length)
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="chevronLeft" label={t('home.vocabDeck.prevCard')} size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('home.vocabDeck.nextCard')}
                title={t('home.vocabDeck.nextCardTitle')}
                onClick={() => {
                  setQuizFlipped(false)
                  setQuizIndex((i) => (i + 1) % filtered.length)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="chevronRight"
                  label={t('home.vocabDeck.nextCard')}
                  size={12}
                  iconPosition="right"
                />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('home.flashcardMini.gradeLearningAria')}
                disabled={grading}
                title={t('home.vocabDeck.quizLearningTitle')}
                onClick={() => void handleGradeCard(activeQuizCard.id, 'learning', true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="flame" label={t('home.vocabDeck.quizLearningLabel')} size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('home.flashcardMini.gradeReviewingAria')}
                disabled={grading}
                title={t('home.vocabDeck.quizReviewingTitle')}
                onClick={() => void handleGradeCard(activeQuizCard.id, 'reviewing', true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label={t('home.vocabDeck.quizReviewingLabel')} size={12} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={t('home.flashcardMini.gradeMasteredAria')}
                disabled={grading}
                title={t('home.vocabDeck.quizMasteredTitle')}
                onClick={() => void handleGradeCard(activeQuizCard.id, 'mastered', true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('home.vocabDeck.quizMasteredLabel')} size={12} />
              </button>
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', textAlign: 'center' }}>
            {t('home.vocabDeck.shortcutsPrefix')} <code>Space</code> {t('home.vocabDeck.shortcutFlip')} <code>1 / 2 / 3</code> {t('home.vocabDeck.shortcutGrade')} <code>R</code> {t('home.vocabDeck.shortcutSpeak')} <code>← / →</code> {t('home.vocabDeck.shortcutNav')}
          </div>
        </div>
      ) : (
        /* Vocabulary & Highlight Flashcard Grid List */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: 12 }}>
          {filtered.map((m) => {
            const mastery = m.mastery ?? 'learning'
            const isExpanded = expandedId === m.id
            const srsBadge = formatSrsNextReviewBadge(m, now, locale)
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
                        aria-label={t('home.flashcardMini.speakAria', { term: m.term })}
                        onClick={() =>
                          uiStore.playOneShotPreview({
                            id: `vocab-list:${m.id}`,
                            title: t('home.vocabDeck.listSpeakTrackTitle', { term: m.term }),
                            text: m.term,
                            ephemeral: true,
                          })
                        }
                        title={t('home.vocabDeck.listSpeakTitle')}
                        style={{ padding: '2px 6px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('home.flashcardMini.speakLabel')} size={12} />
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
                          {t('home.vocabDeck.highlightBadge')}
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
                        {m.reviewCount ? t('home.vocabDeck.reviewCountSuffix', { count: m.reviewCount }) : ''}
                      </span>
                    </div>
                  </div>

                  {m.sourceTitle && (
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                      {t('home.vocabDeck.sourceLine', { title: m.sourceTitle })}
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
                        aria-label={isExpanded ? t('home.vocabDeck.collapseDetail') : t('home.vocabDeck.expandDetail')}
                        title={isExpanded ? t('home.vocabDeck.collapseDetail') : t('home.vocabDeck.expandDetail')}
                        onClick={() => setExpandedId(isExpanded ? null : m.id)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={isExpanded ? 'chevronUp' : 'chevronDown'}
                          label={isExpanded ? t('home.vocabDeck.collapseDetail') : t('home.vocabDeck.expandDetail')}
                          size={11}
                        />
                      </button>
                    )}
                    {m.filePath && m.filePath !== 'QuickQuery' && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={t('home.vocabDeck.locateSource')}
                        title={t('home.vocabDeck.locateSourceTitle')}
                        onClick={() => uiStore.navigateToReader(m.archiveId || m.filePath, m.sentence || m.term)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('home.vocabDeck.locateSource')} size={11} />
                      </button>
                    )}
                  </div>

                  {canDeleteInDsh && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={mastery === 'mastered' ? t('home.vocabDeck.relearnLabel') : t('home.vocabDeck.markMasteredLabel')}
                        disabled={grading}
                        title={mastery === 'mastered' ? t('home.vocabDeck.relearnTitle') : t('home.vocabDeck.markMasteredTitle')}
                        onClick={() =>
                          void handleGradeCard(m.id, mastery === 'mastered' ? 'learning' : 'mastered')
                        }
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={mastery === 'mastered' ? 'undo' : 'check'}
                          label={mastery === 'mastered' ? t('home.vocabDeck.relearnLabel') : t('home.vocabDeck.markMasteredLabel')}
                          size={11}
                        />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('home.vocabDeck.deleteItemAria')}
                        onClick={() => void handleDeleteMarks([m.id], t('home.vocabDeck.deletedUndo', { term: m.term }))}
                        title={t('home.vocabDeck.deleteItemTitle')}
                        style={{ padding: '3px 6px', color: 'var(--rs-ink-3)', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.delete')} size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {undoState && (
        <div
          role="status"
          style={{
            position: 'sticky',
            bottom: 12,
            alignSelf: 'center',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '7px 10px 7px 14px',
            borderRadius: 999,
            background: 'rgba(18, 22, 30, 0.9)',
            color: '#fff',
            fontSize: 12,
            boxShadow: '0 6px 20px rgba(0,0,0,0.22)',
            zIndex: 50,
          }}
        >
          <span>{undoState.message}</span>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            style={{ padding: '3px 10px', fontSize: 11.5, borderRadius: 999 }}
            onClick={() => void handleUndoDelete()}
          >
            {t('home.vocabDeck.undo')}
          </button>
        </div>
      )}
    </div>
  )
}
