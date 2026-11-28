import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type {
  LookupMarkRecord,
  ReadingSpaceOverview,
  VocabMasteryLevel,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { RsIcon, SpaceIcon } from '../icons.tsx'
import type { PomodoroPhase, ReadingSpaceUiStore } from '../state.ts'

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

/**
 * ⑤ Home Space Companion Widgets:
 * 1) Persistent Pomodoro Focus Timer (runs seamlessly across spaces)
 * 2) Daily Reading Goals & 1-Click Habit Check-in Card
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
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [editingPomodoro, setEditingPomodoro] = useState(false)
  const [editingGoals, setEditingGoals] = useState(false)
  const [checkingIn, setCheckingIn] = useState(false)

  const pom = ui.pomodoro
  const goals = ui.readingGoals

  const todayIso = getLocalTodayIso()
  const todayRec = useMemo(
    () => (overview?.activityDays ?? []).find((d) => d.date === todayIso),
    [overview?.activityDays, todayIso],
  )

  const todayMinutes = todayRec?.readingMinutes ?? 0
  const todayHighlights = todayRec?.highlightsCreated ?? 0
  const todayPomodoros = Math.max(pom.completedToday, todayRec?.pomodorosCompleted ?? 0)
  const isGoalReached =
    todayMinutes >= goals.dailyMinutesTarget && todayHighlights >= goals.dailyHighlightsTarget
  const isCheckedIn = Boolean(todayRec?.checkedIn) || isGoalReached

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

  const minProgressPct = Math.min(100, Math.round((todayMinutes / Math.max(1, goals.dailyMinutesTarget)) * 100))
  const hlProgressPct = Math.min(
    100,
    Math.round((todayHighlights / Math.max(1, goals.dailyHighlightsTarget)) * 100),
  )

  const handleManualCheckIn = async () => {
    if (checkingIn) return
    setCheckingIn(true)
    try {
      await rsApi.recordActivity({
        checkedIn: true,
        readingMinutes: todayMinutes === 0 ? 5 : 0,
      })
      await onReloadOverview()
      uiStore.showToast('已完成今日阅读打卡，继续保持阅读律动')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setCheckingIn(false)
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
      {/* Widget 1: Pomodoro Reading Focus Timer */}
      <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 11, padding: '14px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 600, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <SpaceIcon uiStore={uiStore} name="timer" size={14.5} />
            <span>番茄专注伴读</span>
            {todayPomodoros > 0 && (
              <span
                className="rs-num"
                style={{
                  fontSize: 10.5,
                  padding: '1px 7px',
                  borderRadius: 999,
                  background: 'var(--rs-accent-soft)',
                  color: 'var(--rs-accent)',
                }}
              >
                今日 {todayPomodoros} 轮
              </span>
            )}
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['focus', '专注'],
                  ['shortBreak', '小憩'],
                  ['longBreak', '长休'],
                ] as Array<[PomodoroPhase, string]>
              ).map(([ph, label]) => (
                <button
                  key={ph}
                  type="button"
                  className="rs-segmented-item"
                  data-active={pom.phase === ph ? 'true' : 'false'}
                  onClick={() => uiStore.switchPomodoroPhase(ph)}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={() => setEditingPomodoro((v) => !v)}
              title="自定义专注与休息分钟数"
              style={{ padding: '3px 5px' }}
            >
              <RsIcon name="sliders" mode={ui.iconStyle} size={12.5} />
            </button>
          </div>
        </div>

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
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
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

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--rs-ink-1)' }}>
                  {pom.phase === 'focus'
                    ? pom.running
                      ? '沉浸阅读专注中…'
                      : '准备开启沉浸阅读'
                    : pom.phase === 'shortBreak'
                      ? '远眺小憩放松双眼'
                      : '深度长休恢复精力'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', lineHeight: 1.45 }}>
                  切换到阅读器或对话页时倒计时持续后台运行，完成后自动计入阅读时长
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                onClick={uiStore.togglePomodoroRunning}
                style={{ padding: '6px 13px', fontSize: 12 }}
              >
                <RsIcon name={pom.running ? 'pause' : 'play'} mode={ui.iconStyle} size={12} />
                <span>{pom.running ? '暂停' : '开始'}</span>
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={uiStore.resetPomodoro}
                style={{ padding: '4px 10px', fontSize: 11, justifyContent: 'center' }}
              >
                <RsIcon name="undo" mode={ui.iconStyle} size={11} />
                <span>重置</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Widget 2: Daily Reading Goals & Habit Check-in */}
      <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 11, padding: '14px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 600, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <SpaceIcon uiStore={uiStore} name="target" size={14.5} />
            <span>今日阅读目标与打卡</span>
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
              累计活跃 {overview?.streakDays ?? 0} 天
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={() => setEditingGoals((v) => !v)}
              title="调整每日阅读时长与摘录卡片目标"
              style={{ padding: '3px 5px' }}
            >
              <RsIcon name="sliders" mode={ui.iconStyle} size={12.5} />
            </button>
          </div>
        </div>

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
                {isCheckedIn ? '今日阅读习惯已点亮' : '完成一次阅读或点击右侧即可打卡'}
              </span>
              <button
                type="button"
                className={isCheckedIn ? 'rs-btn rs-btn-pill' : 'rs-btn rs-btn-primary'}
                disabled={isCheckedIn || checkingIn}
                onClick={() => void handleManualCheckIn()}
                style={{ padding: '4px 11px', fontSize: 11.5 }}
              >
                <RsIcon name="check" mode={ui.iconStyle} size={11.5} />
                <span>{isCheckedIn ? '今日已打卡' : '今日阅读打卡'}</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * ④ Vocabulary & Terminology Flashcard Deck (`生词与术语本`):
 * Aggregates all `LookupMarkRecord` items across books & DSH conversations,
 * supporting Mastery Filtering + Interactive Front/Back Flashcard Self-Quiz!
 */
export function VocabularyFlashcardDeck({
  uiStore,
  canDeleteInDsh,
}: {
  uiStore: ReadingSpaceUiStore
  canDeleteInDsh: boolean
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [marks, setMarks] = useState<LookupMarkRecord[]>([])
  const [masteryFilter, setMasteryFilter] = useState<VocabMasteryLevel | 'all'>('all')
  const [query, setQuery] = useState('')
  const [quizMode, setQuizMode] = useState(false)
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizFlipped, setQuizFlipped] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const loadMarks = useCallback(async () => {
    const res = await rsApi.listLookupMarks()
    setMarks(res.marks)
  }, [])

  useEffect(() => {
    void loadMarks()
  }, [loadMarks, ui.refreshTick])

  const counts = useMemo(() => {
    let learning = 0
    let reviewing = 0
    let mastered = 0
    for (const m of marks) {
      const st = m.mastery ?? 'learning'
      if (st === 'mastered') mastered++
      else if (st === 'reviewing') reviewing++
      else learning++
    }
    return { all: marks.length, learning, reviewing, mastered }
  }, [marks])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return marks.filter((m) => {
      const st = m.mastery ?? 'learning'
      if (masteryFilter !== 'all' && st !== masteryFilter) return false
      if (q) {
        const hay = `${m.term}\n${m.brief}\n${m.detailMd ?? ''}\n${m.sentence ?? ''}\n${m.sourceTitle ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [marks, masteryFilter, query])

  const activeQuizCard = filtered[quizIndex] ?? filtered[0] ?? null

  const handleGradeCard = async (id: string, nextMastery: VocabMasteryLevel, advanceQuiz = false) => {
    await rsApi.reviewLookupMark(id, nextMastery)
    await loadMarks()
    if (advanceQuiz) {
      setQuizFlipped(false)
      setQuizIndex((idx) => (filtered.length <= 1 ? 0 : (idx + 1) % filtered.length))
    }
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
                ['all', `全部 (${counts.all})`],
                ['learning', `待强化 (${counts.learning})`],
                ['reviewing', `巩固中 (${counts.reviewing})`],
                ['mastered', `已掌握 (${counts.mastered})`],
              ] as Array<[VocabMasteryLevel | 'all', string]>
            ).map(([lv, label]) => (
              <button
                key={lv}
                type="button"
                className="rs-segmented-item"
                data-active={masteryFilter === lv ? 'true' : 'false'}
                onClick={() => {
                  setMasteryFilter(lv)
                  setQuizIndex(0)
                  setQuizFlipped(false)
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="text"
            className="rs-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索生词、专业术语、原句或书名..."
            style={{ width: 220 }}
          />
        </div>

        <button
          type="button"
          className={quizMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
          disabled={filtered.length === 0}
          onClick={() => {
            setQuizMode((v) => !v)
            setQuizIndex(0)
            setQuizFlipped(false)
          }}
        >
          <SpaceIcon uiStore={uiStore} name="dice" size={13} />
          <span>{quizMode ? '返回词表视图' : '开启闪卡自测'}</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rs-card" style={{ padding: 24, color: 'var(--rs-ink-3)', fontSize: 13 }}>
          暂无匹配的生词或术语记录。在阅读器或对话中划选词汇，点击浮动工具栏的「快解 / 快译」即可自动沉淀于此。
        </div>
      ) : quizMode && activeQuizCard ? (
        /* Interactive Front/Back Flashcard Self-Test Stage */
        <div
          className="rs-card"
          style={{
            maxWidth: 640,
            width: '100%',
            margin: '8px auto',
            padding: '26px 28px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            boxShadow: 'var(--rs-shadow-card)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--rs-ink-3)' }}>
            <span>
              闪卡自测 · 第 {Math.min(quizIndex + 1, filtered.length)} / {filtered.length} 张
              {activeQuizCard.sourceTitle ? ` · 出自《${activeQuizCard.sourceTitle}》` : ''}
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              onClick={() =>
                uiStore.playTrackNow({
                  id: `quiz-speak:${activeQuizCard.id}`,
                  title: `词条发音 · ${activeQuizCard.term}`,
                  text: activeQuizCard.term,
                })
              }
              style={{ padding: '3px 9px', fontSize: 11.5 }}
            >
              <RsIcon name="audio" mode={ui.iconStyle} size={12} />
              <span>发音朗读</span>
            </button>
          </div>

          <div
            onClick={() => setQuizFlipped((v) => !v)}
            style={{
              padding: '22px 20px',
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
            <div className="rs-display" style={{ fontSize: 24, fontWeight: 700, color: 'var(--rs-ink-1)' }}>
              {activeQuizCard.term}
            </div>
            {activeQuizCard.sentence && (
              <div className="rs-reading" style={{ fontSize: 13.5, color: 'var(--rs-ink-2)', lineHeight: 1.65 }}>
                “{activeQuizCard.sentence}”
              </div>
            )}
            {!quizFlipped && (
              <div style={{ fontSize: 11.5, color: 'var(--rs-accent)', marginTop: 6, fontWeight: 500 }}>
                点击卡片翻转查看 AI 释义与解析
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
              dangerouslySetInnerHTML={{
                __html: vocabMd.render(activeQuizCard.detailMd || activeQuizCard.brief),
              }}
            />
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                onClick={() => {
                  setQuizFlipped(false)
                  setQuizIndex((i) => (i - 1 + filtered.length) % filtered.length)
                }}
              >
                上一张
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                onClick={() => {
                  setQuizFlipped(false)
                  setQuizIndex((i) => (i + 1) % filtered.length)
                }}
              >
                下一张
              </button>
            </div>

            <div style={{ display: 'flex', gap: 7 }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => void handleGradeCard(activeQuizCard.id, 'learning', true)}
              >
                还需强化
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => void handleGradeCard(activeQuizCard.id, 'reviewing', true)}
              >
                巩固中
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                onClick={() => void handleGradeCard(activeQuizCard.id, 'mastered', true)}
              >
                <RsIcon name="check" mode={ui.iconStyle} size={12} />
                <span>已掌握</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Vocabulary Grid List */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
          {filtered.map((m) => {
            const mastery = m.mastery ?? 'learning'
            const isExpanded = expandedId === m.id
            return (
              <div
                key={m.id}
                className="rs-card"
                style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <span
                        className="rs-display"
                        style={{ fontWeight: 700, fontSize: 16, color: 'var(--rs-ink-1)' }}
                      >
                        {m.term}
                      </span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        onClick={() =>
                          uiStore.playTrackNow({
                            id: `vocab-list:${m.id}`,
                            title: `发音 · ${m.term}`,
                            text: m.term,
                          })
                        }
                        title="朗读词条"
                        style={{ padding: '2px 5px' }}
                      >
                        <RsIcon name="audio" mode={ui.iconStyle} size={12.5} />
                      </button>
                    </div>

                    <span
                      style={{
                        fontSize: 10.5,
                        padding: '2px 7px',
                        borderRadius: 999,
                        fontWeight: 600,
                        background:
                          mastery === 'mastered'
                            ? 'rgba(16, 185, 129, 0.14)'
                            : mastery === 'reviewing'
                              ? 'var(--rs-accent-soft)'
                              : 'var(--rs-surface-subtle)',
                        color:
                          mastery === 'mastered'
                            ? '#059669'
                            : mastery === 'reviewing'
                              ? 'var(--rs-accent)'
                              : 'var(--rs-ink-2)',
                        flexShrink: 0,
                      }}
                    >
                      {mastery === 'mastered' ? '已掌握' : mastery === 'reviewing' ? '巩固中' : '待强化'}
                      {m.reviewCount ? ` · ${m.reviewCount}次` : ''}
                    </span>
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
                        onClick={() => setExpandedId(isExpanded ? null : m.id)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        {isExpanded ? '收起详解' : '展开详解'}
                      </button>
                    )}
                    {m.filePath && m.filePath !== 'QuickQuery' && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        onClick={() => uiStore.navigateToReader(m.archiveId || m.filePath, m.term)}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        定位原文
                      </button>
                    )}
                  </div>

                  {canDeleteInDsh && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        onClick={() =>
                          void handleGradeCard(m.id, mastery === 'mastered' ? 'learning' : 'mastered')
                        }
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        {mastery === 'mastered' ? '重回学习' : '标为已掌握'}
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        onClick={async () => {
                          await rsApi.deleteLookupMark(m.id)
                          await loadMarks()
                        }}
                        title="删除此词条"
                        style={{ padding: '3px 5px', color: 'var(--rs-ink-3)' }}
                      >
                        <RsIcon name="trash" mode={ui.iconStyle} size={12} />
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
