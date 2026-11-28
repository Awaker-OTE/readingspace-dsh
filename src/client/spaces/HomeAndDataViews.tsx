import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type {
  ArchiveItem,
  GlobalSearchResult,
  ReadingActivityDay,
  ReadingSpaceOverview,
  TtsProviderKind,
} from '../../core/types.ts'
import { CLIENT_DEFAULT_AI_PROMPTS, CLIENT_DEFAULT_TTS_CONFIG, CLIENT_DEFAULT_TTS_VOICES, rsApi } from '../api.ts'
import { SpaceIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { BookCoverThumb } from '../theme.tsx'
import { annotationQuoteStyle, COLOR_TOKENS, resolveColorToken, resolveStyleLabel } from './shared-styles.ts'
import { HomeFocusAndGoalsRow } from './VocabDeckAndHomeWidgets.tsx'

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
      const score = minutes + highlights * 6 + notes * 5
      const level: 0 | 1 | 2 | 3 | 4 = isFuture
        ? 0
        : score === 0
          ? 0
          : score < 15
            ? 1
            : score < 32
              ? 2
              : score < 55
                ? 3
                : 4
      col.push({ date: iso, level, minutes, highlights, notes, isFuture })
    }
    if (col.length === 7 && weeks.length * 7 < totalDays) {
      weeks.push(col)
    }
  }
  return weeks
}

export function HomeSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [quickText, setQuickText] = useState('')
  const [isTodo, setIsTodo] = useState(false)

  const handleQuickCapture = async () => {
    if (!quickText.trim()) return
    await rsApi.upsertQuickNote({
      kind: isTodo ? 'todo' : 'note',
      title: quickText.trim().slice(0, 28),
      content: quickText.trim(),
      tags: [isTodo ? '待办' : '闪念'],
    })
    setQuickText('')
    uiStore.showToast(isTodo ? '已添加阅读待办' : '已存入闪念速记')
    await onReloadOverview()
  }

  const statCards: Array<{
    label: string
    value: string | number
    sub: string
    space: 'archive' | 'highlights' | 'synapse' | 'mind'
    icon: RsIconName
  }> = [
    {
      label: '藏书与文献',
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

  const review = overview?.reviewHighlight
  const heatmapWeeks = useMemo(
    () => buildHeatmapWeeks(overview?.activityDays ?? [], 15),
    [overview?.activityDays],
  )
  const quizInstruction =
    ui.aiPrompts?.reviewQuizPrompt?.trim() || CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 12 }}>
        {statCards.map((c) => (
          <div
            key={c.label}
            className="rs-card rs-card-interactive"
            onClick={() => uiStore.setActiveSpace(c.space)}
            style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--rs-ink-2)', fontWeight: 500 }}>{c.label}</span>
              <span style={{ color: 'var(--rs-ink-3)', display: 'inline-flex' }}>
                <SpaceIcon uiStore={uiStore} name={c.icon} size={14} />
              </span>
            </div>
            <div
              className="rs-num"
              style={{
                fontSize: 26,
                fontWeight: 650,
                lineHeight: 1.15,
                color: 'var(--rs-ink-1)',
              }}
            >
              {c.value}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{c.sub}</div>
          </div>
        ))}
      </div>

      <HomeFocusAndGoalsRow
        overview={overview}
        uiStore={uiStore}
        onReloadOverview={onReloadOverview}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: 'var(--rs-ink-2)', display: 'inline-flex' }}>
                  <SpaceIcon uiStore={uiStore} name="reader" size={14.5} />
                </span>
                <span>最近在读</span>
              </span>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                onClick={() => uiStore.setActiveSpace('archive')}
                style={{ padding: '4px 8px', fontSize: 12 }}
              >
                <span>全部藏书</span>
                <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={12.5} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                    transition: 'border-color 140ms ease, background-color 140ms ease',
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
          </section>

          <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: 'var(--rs-ink-2)', display: 'inline-flex' }}>
                  <SpaceIcon uiStore={uiStore} name="synapse" size={14.5} />
                </span>
                <span>闪念速记</span>
              </span>
              <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>⌘ + Enter 速存</span>
            </div>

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
                  onClick={() => setIsTodo((v) => !v)}
                >
                  <SpaceIcon uiStore={uiStore} name="check" size={11.5} />
                  <span>{isTodo ? '阅读待办' : '设为待办'}</span>
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={!quickText.trim()}
                  onClick={() => void handleQuickCapture()}
                >
                  存入空间
                </button>
              </div>
            </div>
          </section>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: 'var(--rs-ink-2)', display: 'inline-flex' }}>
                  <SpaceIcon uiStore={uiStore} name="dice" size={14.5} />
                </span>
                <span>每日漫步 · 卡片重温</span>
              </span>
              {review && (
                <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                  {resolveStyleLabel(review.style)}
                </span>
              )}
            </div>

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

                {review.comments?.[0] && (
                  <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55, paddingLeft: 2 }}>
                    批注：{review.comments[0].content}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => uiStore.navigateToReader(review.archiveId || review.filePath, review.content)}
                  >
                    定位原文阅读
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() =>
                      onInsertToComposer({
                        id: `hl:${review.id}`,
                        label: `复习卡 · ${(review.cardTitle || review.content).slice(0, 14)}`,
                        serializedBlock: `<readingspace-card title="${review.cardTitle || ''}" source="${review.sourceTitle || review.filePath}">\n“${review.content}”\n</readingspace-card>\n${quizInstruction}`,
                      })
                    }
                  >
                    让 AI 考考我
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>
                在阅读器中划下第一条句子后，这里将每日随机唤醒旧知。
              </div>
            )}
          </section>

          <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: 'var(--rs-ink-2)', display: 'inline-flex' }}>
                  <SpaceIcon uiStore={uiStore} name="flame" size={14.5} />
                </span>
                <span>阅读与思考律动</span>
              </span>
              <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                过去 15 周 · 活跃 {overview?.streakDays ?? 0} 天
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 4,
                justifyContent: 'space-between',
                overflowX: 'auto',
                paddingBottom: 2,
              }}
            >
              {heatmapWeeks.map((week, wIdx) => (
                <div key={wIdx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {week.map((cell) => (
                    <div
                      key={cell.date}
                      title={
                        cell.isFuture
                          ? cell.date
                          : `${cell.date} · 阅读 ${cell.minutes} 分钟 · 摘录 ${cell.highlights} 条 · 速记 ${cell.notes} 条`
                      }
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 3,
                        background: `var(--rs-heat-${cell.level})`,
                        opacity: cell.isFuture ? 0.28 : 1,
                        transition: 'background-color 150ms ease',
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 11,
                color: 'var(--rs-ink-3)',
              }}
            >
              <span>综合统计阅读时长、摘录卡片与闪念速记</span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>少</span>
                {([0, 1, 2, 3, 4] as const).map((lv) => (
                  <span
                    key={lv}
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 2,
                      background: `var(--rs-heat-${lv})`,
                    }}
                  />
                ))}
                <span>多</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export function AudioSpaceView({ overview, uiStore, onReloadOverview }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [allArchives, setAllArchives] = useState<ArchiveItem[]>([])
  const [loadingArcId, setLoadingArcId] = useState<string | null>(null)

  useEffect(() => {
    void rsApi.listArchives().then((r) => setAllArchives(r.archives)).catch(() => {})
  }, [ui.refreshTick])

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
    })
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
        uiStore.playTrackNow({
          id: `arc:${arc.id}:ch:0`,
          title: `${doc.title} · ${doc.epubSummary.chapters[0]?.title || '第 1 章'}`,
          archiveId: arc.id,
          text: ch0.content || doc.content,
        })
        // Enqueue subsequent chapters asynchronously so Prev/Next Chapter works seamlessly
        void (async () => {
          const maxCh = Math.min(doc.epubSummary!.chapters.length, 24)
          for (let ci = 1; ci < maxCh; ci++) {
            try {
              const chDoc = await rsApi.readDocument(arc.id, { chapterIndex: ci, includeBinaryText: true })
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
      })
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingArcId(null)
    }
  }

  const handleSwitchProvider = async (provider: TtsProviderKind) => {
    if (provider === 'https' && !ttsCfg.httpsEndpoint.trim()) {
      uiStore.setActiveSpace('settings')
      uiStore.showToast('请先在设置面板填写 AI 语音 API 配置（支持 OpenAI / 阿里云百炼 / 硅基流动预设）')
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
      <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <SpaceIcon uiStore={uiStore} name="audio" size={16} />
              <span>音频朗读</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3 }}>
              支持全书点播（PDF / EPUB 分章连播 / Markdown）、对话回答朗读与摘录连播，内置 Edge TTS 语音、微软 Azure 官方语音与多云 AI 语音 API
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="rs-segmented">
              {(
                [
                  ['edge', 'Edge TTS 语音'],
                  ['https', 'AI 语音 API'],
                  ['browser', '系统本地语音'],
                ] as Array<[TtsProviderKind, string]>
              ).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ttsCfg.provider === p ? 'true' : 'false'}
                  onClick={() => void handleSwitchProvider(p)}
                >
                  {label}
                </button>
              ))}
            </div>

            {ttsCfg.provider === 'edge' && (
              <>
                <select
                  className="rs-input"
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
                    onClick={() => void uiStore.openEdgeCompanionInBrowser()}
                    title="打开本机 Microsoft Edge 浏览器语音服务页，连接晓晓 / 云希等 Edge TTS 语音"
                  >
                    <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={11.5} />
                    <span>连接 Edge TTS 语音</span>
                  </button>
                )}
              </>
            )}

            {ttsCfg.provider === 'https' && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => uiStore.setActiveSpace('settings')}
                title="前往设置面板调整 AI 语音模型与发音人"
              >
                <span>{ttsCfg.httpsModel || 'AI TTS'} · {ttsCfg.httpsVoice || 'default'}</span>
              </button>
            )}

            <button type="button" className="rs-btn rs-btn-primary" onClick={handleListenAllHighlights}>
              <SpaceIcon uiStore={uiStore} name="play" size={12.5} />
              <span>连播摘录卡片</span>
            </button>
          </div>
        </div>

        {/* Transport & Progress Bar */}
        <div
          style={{
            padding: '16px 18px',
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
                  width: 44,
                  height: 44,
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
                    : '从下方书架选择任意 PDF / EPUB / Markdown 文献或对话剪藏一键开听'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              {ui.audioQueue.length > 1 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={ui.currentTrackIndex <= 0}
                  onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex - 1)}
                  title="上一章 / 上一曲"
                >
                  上一章
                </button>
              )}

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={!current}
                onClick={() => uiStore.stepSentence(-1)}
                title="上一句"
                style={{ padding: '6px 9px' }}
              >
                <SpaceIcon uiStore={uiStore} name="skipBack" size={13} />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-primary"
                onClick={uiStore.togglePlayPause}
                disabled={!current}
                style={{ padding: '7px 15px' }}
              >
                <SpaceIcon uiStore={uiStore} name={ui.isPlaying ? 'pause' : 'play'} size={13} />
                <span>{ui.isPlaying ? '暂停' : '播放'}</span>
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={!current}
                onClick={() => uiStore.stepSentence(1)}
                title="下一句"
                style={{ padding: '6px 9px' }}
              >
                <SpaceIcon uiStore={uiStore} name="skipForward" size={13} />
              </button>

              {ui.audioQueue.length > 1 && (
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={ui.currentTrackIndex + 1 >= ui.audioQueue.length}
                  onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex + 1)}
                  title="下一章 / 下一曲"
                >
                  下一章
                </button>
              )}

              <div className="rs-segmented">
                {([0.75, 1.0, 1.25, 1.5, 2.0, 2.5] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="rs-segmented-item rs-num"
                    data-active={ui.speechRate === r ? 'true' : 'false'}
                    onClick={() => uiStore.setSpeechRate(r)}
                    style={{ padding: '4px 7px', fontSize: 11.5 }}
                  >
                    {r}x
                  </button>
                ))}
              </div>

              {ui.audioQueue.length > 0 && (
                <button type="button" className="rs-btn rs-btn-ghost" onClick={uiStore.clearAudioQueue}>
                  清空队列
                </button>
              )}
            </div>
          </div>

          {current && sentences.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                #{ui.currentSentenceIndex + 1}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0, sentences.length - 1)}
                value={ui.currentSentenceIndex}
                onChange={(e) => uiStore.seekToSentence(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--rs-accent)' }}
              />
              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                共 {sentences.length} 句
              </span>
            </div>
          )}

          {/* Active Playlist Queue Strip */}
          {ui.audioQueue.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4 }}>
              <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>待播队列：</span>
              {ui.audioQueue.slice(0, 10).map((trk, qIdx) => (
                <button
                  key={trk.id}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={qIdx === ui.currentTrackIndex ? 'true' : 'false'}
                  onClick={() => uiStore.selectQueueIndex(qIdx)}
                  style={{ fontSize: 11, padding: '2px 8px', maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {qIdx + 1}. {trk.title}
                </button>
              ))}
              {ui.audioQueue.length > 10 && (
                <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>…共 {ui.audioQueue.length} 章/曲</span>
              )}
            </div>
          )}
        </div>

        {/* Live Click-to-Seek & Auto-Scrolling Lyric Transcript */}
        {current && sentences.length > 0 && (
          <div
            className="rs-scroll"
            style={{
              maxHeight: 220,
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
              const active = idx === ui.currentSentenceIndex
              return (
                <div
                  key={idx}
                  ref={active ? activeLyricRef : undefined}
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
      <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
          <SpaceIcon uiStore={uiStore} name="archive" size={14.5} />
          <span>从书架点播全文（支持 PDF / EPUB / Markdown / 对话剪藏）</span>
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
                  onClick={() => void handlePlayArchive(arc)}
                >
                  <SpaceIcon uiStore={uiStore} name="play" size={12} />
                  <span>{loadingArcId === arc.id ? '提取中…' : '立即朗读'}</span>
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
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
                  + 队列
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function DataSpaceView({ overview, uiStore }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GlobalSearchResult | null>(null)
  const [searching, setSearching] = useState(false)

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

  const handleDownloadBackup = async () => {
    const bundle = await rsApi.exportBackup()
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `readingspace-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast('已导出完整知识空间备份包')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <SpaceIcon uiStore={uiStore} name="data" size={16} />
              <span>全域检索与数据备份</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              一次搜索同时穿透藏书正文、摘录卡片、闪念速记与思维导图节点
            </div>
          </div>
          <button type="button" className="rs-btn rs-btn-secondary" onClick={() => void handleDownloadBackup()}>
            <SpaceIcon uiStore={uiStore} name="download" size={13.5} />
            <span>导出全库 JSON 备份</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="rs-input"
            value={query}
            onChange={(e) => void handleSearch(e.target.value)}
            placeholder="输入关键词跨空间检索（书名、摘录、速记或脑图）..."
            style={{ flex: '1 1 200px', minWidth: 0 }}
          />
          <button type="button" className="rs-btn rs-btn-primary" onClick={() => void handleSearch(query)}>
            {searching ? '检索中...' : '全域搜索'}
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
            检索命中：藏书 {results.archives.length} · 卡片 {results.highlights.length} · 闪念 {results.quickNotes.length} · 脑图节点 {results.mindMaps.length}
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
                  <span>脑图《{m.docTitle}》：</span>
                </span>
                <span>{m.nodeText}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
