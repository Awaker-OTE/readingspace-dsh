import { useState, useSyncExternalStore } from 'react'
import type { GlobalSearchResult, ReadingSpaceOverview } from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { SpaceIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import {
  annotationQuoteStyle,
  COLOR_TOKENS,
  STYLE_LABELS,
  uiCard,
  uiGhostBtn,
  uiInput,
  uiPillBtn,
  uiPrimaryBtn,
} from './shared-styles.ts'

export interface SpaceCommonProps {
  overview: ReadingSpaceOverview | null
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
  onInsertToComposer: (item: { id: string; label: string; serializedBlock: string }, plainDraftMode?: boolean) => void
}

export function HomeSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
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
    uiStore.showToast(isTodo ? '已添加阅读待办' : '已捕捉思跃闪念')
    await onReloadOverview()
  }

  const statCards = [
    { label: '藏书与文献', value: overview?.totalArchives ?? 0, sub: `在读 ${overview?.readingArchives ?? 0} · 已完 ${overview?.finishedArchives ?? 0}`, space: 'archive' as const, accent: '#6366f1' },
    { label: '三态摘录卡片', value: overview?.totalHighlights ?? 0, sub: `高亮 ${overview?.byStyle.highlight ?? 0} · 下划线 ${overview?.byStyle.underline ?? 0} · 波浪 ${overview?.byStyle.wavy ?? 0}`, space: 'highlights' as const, accent: '#eab308' },
    { label: '思跃闪念·待办', value: overview?.totalQuickNotes ?? 0, sub: `待完成任务 ${overview?.pendingTodos ?? 0} · 速记板 ${overview?.totalSynapseItems ?? 0}`, space: 'synapse' as const, accent: '#10b981' },
    { label: '脑图与活跃天数', value: `${overview?.totalMindMaps ?? 0} / ${overview?.streakDays ?? 0}天`, sub: '点击进入脑图可视化画布', space: 'mind' as const, accent: '#8b5cf6' },
  ]

  const review = overview?.reviewHighlight

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Welcome Banner */}
      <div
        style={{
          ...uiCard,
          background: 'linear-gradient(120deg, rgba(79,70,229,0.14), rgba(139,92,246,0.08))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>
            {overview?.libraryName || 'ReadingSpace 个人空间'}
          </div>
          <div style={{ fontSize: 12, opacity: 0.78 }}>
            「藏 － 读 － 思 － 查 － 记 － 写 － 图 － 听」 · 心无旁骛的智能阅读与知识创造工作台
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => uiStore.setActiveSpace('archive')} style={uiPrimaryBtn}>
            + 导入文章 / 新建书稿
          </button>
          <button type="button" onClick={() => uiStore.setActiveSpace('data')} style={uiGhostBtn}>
            <SpaceIcon uiStore={uiStore} name="search" size={14} />
            <span>全域检索</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Widgets */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 12 }}>
        {statCards.map((c) => (
          <div
            key={c.label}
            onClick={() => uiStore.setActiveSpace(c.space)}
            style={{
              ...uiCard,
              cursor: 'pointer',
              borderTop: `3px solid ${c.accent}`,
            }}
          >
            <div style={{ fontSize: 12, opacity: 0.72, marginBottom: 4 }}>{c.label}</div>
            <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>{c.value}</div>
            <div style={{ fontSize: 11, opacity: 0.65 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Two-column Dashboard Body */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        {/* Left: Continue Reading + Quick Capture */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={uiCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <SpaceIcon uiStore={uiStore} name="reader" size={15} />
                <span>最近在读 · 一键续读</span>
              </span>
              <span
                onClick={() => uiStore.setActiveSpace('archive')}
                style={{ fontSize: 12, color: '#818cf8', cursor: 'pointer' }}
              >
                全部藏书 →
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(overview?.recentArchives ?? []).slice(0, 3).map((arc) => (
                <div
                  key={arc.id}
                  onClick={() => uiStore.navigateToReader(arc.id)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--dsw-alias-bg-base, rgba(0,0,0,0.1))',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 46,
                      borderRadius: 6,
                      background: arc.coverColor,
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 13,
                      flexShrink: 0,
                    }}
                  >
                    {arc.title.slice(0, 1)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {arc.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ flex: 1, height: 5, borderRadius: 99, background: 'rgba(128,128,145,0.2)', overflow: 'hidden' }}>
                        <div style={{ width: `${arc.progress}%`, height: '100%', background: '#6366f1' }} />
                      </div>
                      <span style={{ fontSize: 11, opacity: 0.7 }}>{arc.progress}%</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={uiCard}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <SpaceIcon uiStore={uiStore} name="synapse" size={15} />
              <span>思跃速记（低摩擦捕捉灵感与待办）</span>
            </div>
            <textarea
              rows={2}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="此刻读到了什么值得追问的想法？直接记下..."
              style={{ ...uiInput, width: '100%', resize: 'vertical', marginBottom: 8 }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={isTodo} onChange={(e) => setIsTodo(e.target.checked)} />
                <span>设为可执行阅读待办</span>
              </label>
              <button type="button" onClick={() => void handleQuickCapture()} style={uiPrimaryBtn}>
                存入空间
              </button>
            </div>
          </div>
        </div>

        {/* Right: Daily Spaced Review + Reading Activity Heatmap */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={uiCard}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <SpaceIcon uiStore={uiStore} name="dice" size={15} />
              <span>每日漫步 · 卡片重温</span>
            </div>
            {review ? (
              <div>
                <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 6 }}>
                  出自《{review.sourceTitle || review.filePath}》 · {STYLE_LABELS[review.style ?? 'highlight']}
                </div>
                <div style={{ lineHeight: 1.65, fontSize: 13, marginBottom: 10 }}>
                  <span style={annotationQuoteStyle(review.style, review.color)}>“{review.content}”</span>
                </div>
                {review.comments?.[0] && (
                  <div style={{ fontSize: 12, opacity: 0.82, padding: '6px 10px', borderRadius: 7, background: 'rgba(128,128,145,0.1)', marginBottom: 10 }}>
                    ✎ {review.comments[0].content}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => uiStore.navigateToReader(review.archiveId || review.filePath, review.content)}
                    style={uiPillBtn}
                  >
                    定位原文阅读
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInsertToComposer({
                        id: `hl:${review.id}`,
                        label: `复习卡 · ${(review.cardTitle || review.content).slice(0, 14)}`,
                        serializedBlock: `<readingspace-card title="${review.cardTitle || ''}" source="${review.sourceTitle || review.filePath}">\n“${review.content}”\n</readingspace-card>\n请围绕这张旧摘录卡片向我提出 2 个苏格拉底式思考问题，检验我是否真正内化。`,
                      })
                    }
                    style={uiPillBtn}
                  >
                    ✦ 让 AI 考考我
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, opacity: 0.65 }}>去阅读器里划下第一条重点卡片吧！</div>
            )}
          </div>

          <div style={uiCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <SpaceIcon uiStore={uiStore} name="flame" size={15} />
                <span>阅读与思考热力轨迹</span>
              </span>
              <span style={{ fontSize: 11, opacity: 0.65 }}>最近 14 天</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
              {(overview?.activityDays ?? []).slice(-14).map((d) => {
                const intensity =
                  d.readingMinutes === 0
                    ? 'rgba(128,128,145,0.12)'
                    : d.readingMinutes < 20
                      ? 'rgba(99,102,241,0.32)'
                      : d.readingMinutes < 40
                        ? 'rgba(99,102,241,0.62)'
                        : '#6366f1'
                return (
                  <div
                    key={d.date}
                    title={`${d.date}：阅读 ${d.readingMinutes} 分钟 · 新增卡片 ${d.highlightsCreated}`}
                    style={{
                      height: 28,
                      borderRadius: 6,
                      background: intensity,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10,
                      opacity: 0.92,
                    }}
                  >
                    {d.date.slice(8)}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AudioSpaceView({ overview, uiStore }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const current = ui.audioQueue[ui.currentTrackIndex]

  const handleListenAllHighlights = () => {
    const list = overview?.recentHighlights ?? []
    if (list.length === 0) {
      uiStore.showToast('当前暂无可朗读的摘录卡片')
      return
    }
    const combined = list
      .map((h, i) => `第 ${i + 1} 张卡片，${h.cardTitle || ''}。${h.content}。${h.comments?.[0]?.content || ''}`)
      .join('\n')
    uiStore.playTrackNow({
      id: 'highlights-digest',
      title: `精选摘录卡片合集连播 (${list.length} 张)`,
      sourceTitle: overview?.libraryName,
      text: combined,
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={uiCard}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="audio" size={16} />
              <span>智能音频与听书中心（Smart Audio）</span>
            </div>
            <div style={{ fontSize: 12, opacity: 0.72 }}>本机语音流式合成与多倍速队列播放，切换其他空间或对话时后台持续播报</div>
          </div>
          <button type="button" onClick={handleListenAllHighlights} style={uiPrimaryBtn}>
            <SpaceIcon uiStore={uiStore} name="play" size={13} />
            <span>一键连播近期精选摘录卡</span>
          </button>
        </div>

        <div
          style={{
            padding: '14px 16px',
            borderRadius: 10,
            background: 'linear-gradient(135deg, rgba(79,70,229,0.16), rgba(14,165,233,0.10))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {current ? current.title : '暂未播放曲目（可从下方书架点播或在阅读器划词朗读）'}
            </div>
            <div style={{ fontSize: 12, opacity: 0.72, marginTop: 2 }}>
              {current ? `状态：${ui.isPlaying ? '正在朗读中...' : '已暂停'} · 第 ${ui.currentSentenceIndex + 1} 句` : '就绪'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" onClick={uiStore.togglePlayPause} disabled={!current} style={uiPrimaryBtn}>
              <SpaceIcon uiStore={uiStore} name={ui.isPlaying ? 'pause' : 'play'} size={13} />
              <span>{ui.isPlaying ? '暂停' : '播放'}</span>
            </button>
            {([0.75, 1.0, 1.25, 1.5, 2.0] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => uiStore.setSpeechRate(r)}
                style={{
                  ...uiPillBtn,
                  background: ui.speechRate === r ? 'rgba(99,102,241,0.28)' : 'transparent',
                }}
              >
                {r}x
              </button>
            ))}
            {ui.audioQueue.length > 0 && (
              <button type="button" onClick={uiStore.clearAudioQueue} style={uiGhostBtn}>
                清空队列
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Start from Shelf */}
      <div style={uiCard}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
          <SpaceIcon uiStore={uiStore} name="archive" size={15} />
          <span>从书架点播全文朗读</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(overview?.recentArchives ?? []).map((arc) => (
            <div
              key={arc.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(128,128,145,0.06)',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{arc.title}</div>
                <div style={{ fontSize: 11, opacity: 0.65 }}>{arc.summary}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void rsApi.readDocument(arc.id).then((doc) => {
                    uiStore.playTrackNow({
                      id: `arc:${arc.id}`,
                      title: doc.title,
                      text: doc.content,
                    })
                  })
                }}
                style={uiPillBtn}
              >
                <SpaceIcon uiStore={uiStore} name="play" size={12} />
                <span>立即听书</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function DataSpaceView({ overview, uiStore }: SpaceCommonProps) {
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={uiCard}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="data" size={16} />
              <span>数据中心与全域检索引擎（Super & Data Space）</span>
            </div>
            <div style={{ fontSize: 12, opacity: 0.72 }}>一次检索同时穿透书架全文、三态摘录卡片、思跃闪念与思维导图节点</div>
          </div>
          <button type="button" onClick={() => void handleDownloadBackup()} style={uiGhostBtn}>
            <SpaceIcon uiStore={uiStore} name="download" size={14} />
            <span>导出全库 JSON 备份</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            value={query}
            onChange={(e) => void handleSearch(e.target.value)}
            placeholder="输入关键词跨全空间检索（例如：速记板、认知幻觉、复利）..."
            style={{ ...uiInput, flex: 1 }}
          />
          <button type="button" onClick={() => void handleSearch(query)} style={uiPrimaryBtn}>
            {searching ? '检索中...' : '全域搜索'}
          </button>
        </div>
      </div>

      {/* Style Distribution */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        {(
          [
            ['highlight', '高亮卡片 (核心命题)', overview?.byStyle.highlight ?? 0, COLOR_TOKENS.yellow.hex],
            ['underline', '下划线卡片 (关键论据)', overview?.byStyle.underline ?? 0, COLOR_TOKENS.green.hex],
            ['wavy', '波浪线卡片 (存疑思辨)', overview?.byStyle.wavy ?? 0, COLOR_TOKENS.purple.hex],
          ] as const
        ).map(([k, label, count, hex]) => (
          <div key={k} style={{ ...uiCard, borderLeft: `4px solid ${hex}` }}>
            <div style={{ fontSize: 12, opacity: 0.75 }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{count}</div>
          </div>
        ))}
      </div>

      {results && (
        <div style={uiCard}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>
            检索结果（藏书 {results.archives.length} · 卡片 {results.highlights.length} · 闪念 {results.quickNotes.length} · 脑图节点 {results.mindMaps.length}）
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {results.archives.map((a) => (
              <div
                key={a.id}
                onClick={() => uiStore.navigateToReader(a.id)}
                style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(99,102,241,0.08)', cursor: 'pointer' }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <SpaceIcon uiStore={uiStore} name="archive" size={14} />
                  <span>藏书：《{a.title}》</span>
                </span>{' '}
                — <span style={{ fontSize: 12, opacity: 0.8 }}>{a.summary}</span>
              </div>
            ))}
            {results.highlights.map((h) => (
              <div
                key={h.id}
                onClick={() => uiStore.navigateToReader(h.archiveId || h.filePath, h.content)}
                style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(234,179,8,0.08)', cursor: 'pointer' }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <SpaceIcon uiStore={uiStore} name="highlights" size={14} />
                  <span>卡片 ({h.cardTitle || h.sourceTitle})：</span>
                </span>
                “{h.content}”
              </div>
            ))}
            {results.mindMaps.map((m) => (
              <div
                key={`${m.docId}:${m.nodeId}`}
                onClick={() => uiStore.navigateToMindMap(m.docId)}
                style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(139,92,246,0.1)', cursor: 'pointer' }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <SpaceIcon uiStore={uiStore} name="mind" size={14} />
                  <span>脑图《{m.docTitle}》节点：</span>
                </span>
                {m.nodeText}
              </div>
            ))}
            {results.quickNotes.map((q) => (
              <div
                key={q.clientNoteId}
                onClick={() => uiStore.setActiveSpace('synapse')}
                style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(16,185,129,0.08)', cursor: 'pointer' }}
              >
                <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <SpaceIcon uiStore={uiStore} name="synapse" size={14} />
                  <span>{q.kind === 'todo' ? '待办' : '闪念'}：{q.title}</span>
                </span>{' '}
                — {q.content}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
