import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type {
  ArchiveItem,
  ArchiveItemType,
  EpubBookSummary,
  LookupMarkRecord,
  MindMapDoc,
  MiniDockPanelId,
  OptimizedHighlight,
  SpaceId,
  SynapsePromptItem,
} from '../core/types.ts'
import { rsApi } from './api.ts'
import { RsIcon, type RsIconName } from './icons.tsx'
import { MindMapCanvas } from './mind/MindMapCanvas.tsx'
import { EpubReaderEngine } from './reader/EpubReaderEngine.tsx'
import { MarkdownReaderEngine } from './reader/MarkdownReaderEngine.tsx'
import { PdfReaderEngine } from './reader/PdfReaderEngine.tsx'
import { QuickQueryPanelBody } from './reader/QuickQueryFloatingWindow.tsx'
import { SynapsePromptBoard } from './spaces/HighlightAndSynapseViews.tsx'
import type { ReadingSpaceUiStore } from './state.ts'

const MINI_PANEL_META: Record<
  MiniDockPanelId,
  {
    title: string
    shortTitle: string
    icon: RsIconName
    matchingSpace?: SpaceId
    defaultWidth: number
    defaultHeight: number
  }
> = {
  reader: {
    title: '原文对照阅读',
    shortTitle: '原文阅读',
    icon: 'reader',
    matchingSpace: 'reader',
    defaultWidth: 460,
    defaultHeight: 470,
  },
  mind: {
    title: '思维导图浮窗',
    shortTitle: '思维导图',
    icon: 'mind',
    matchingSpace: 'mind',
    defaultWidth: 470,
    defaultHeight: 420,
  },
  query: {
    title: 'AI 速查',
    shortTitle: 'AI 速查',
    icon: 'search',
    defaultWidth: 425,
    defaultHeight: 455,
  },
  synapse: {
    title: '速记板',
    shortTitle: '速记板',
    icon: 'synapse',
    matchingSpace: 'synapse',
    defaultWidth: 396,
    defaultHeight: 430,
  },
  audio: {
    title: '音频朗读',
    shortTitle: '音频',
    icon: 'audio',
    matchingSpace: 'audio',
    defaultWidth: 370,
    defaultHeight: 280,
  },
}

function MiniReaderBody({
  uiStore,
  onReloadOverview,
  onInsertToComposer,
}: {
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [doc, setDoc] = useState<{
    archive?: ArchiveItem
    notePath: string
    title: string
    itemType: ArchiveItemType
    content: string
    epubSummary?: EpubBookSummary
    highlights: OptimizedHighlight[]
    lookupMarks: LookupMarkRecord[]
  } | null>(null)

  const loadDoc = useCallback(async () => {
    const target = ui.readerTarget || 'arc-smart-reading'
    try {
      const res = await rsApi.readDocument(target)
      setDoc(res)
    } catch {
      /* ignore */
    }
  }, [ui.readerTarget])

  useEffect(() => {
    void loadDoc()
  }, [loadDoc, ui.refreshTick])

  if (!doc) {
    return <div style={{ padding: 14, fontSize: 12, color: 'var(--rs-ink-3)' }}>正在载入原文浮窗...</div>
  }

  const handleInsertExcerpt = onInsertToComposer
    ? (text: string) =>
        onInsertToComposer({
          id: `mini-sel:${Date.now()}`,
          label: `选段 · ${doc.title.slice(0, 12)}`,
          serializedBlock: `<readingspace-excerpt book="${doc.title}">\n“${text}”\n</readingspace-excerpt>`,
        })
    : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, padding: 8, gap: 6 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '2px 4px',
          fontSize: 11.5,
          color: 'var(--rs-ink-2)',
        }}
      >
        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          《{doc.title}》
        </span>
        <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', flexShrink: 0 }}>
          {String(doc.itemType || doc.archive?.itemType || 'markdown').toUpperCase()}
        </span>
      </div>

      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {doc.itemType === 'epub' && doc.archive ? (
          <EpubReaderEngine
            uiStore={uiStore}
            archive={doc.archive}
            notePath={doc.notePath}
            title={doc.title}
            epubSummary={doc.epubSummary}
            highlights={doc.highlights}
            lookupMarks={doc.lookupMarks}
            fontSize={14.5}
            showToc={false}
            focusQuote={ui.readerFocusQuote}
            activeSpokenSentence={ui.activeSpokenSentence}
            onReloadDoc={loadDoc}
            onReloadOverview={onReloadOverview}
            onInsertReference={handleInsertExcerpt}
          />
        ) : doc.itemType === 'pdf' && doc.archive ? (
          <PdfReaderEngine
            uiStore={uiStore}
            archive={doc.archive}
            notePath={doc.notePath}
            title={doc.title}
            highlights={doc.highlights}
            showToc={false}
            focusQuote={ui.readerFocusQuote}
            onReloadDoc={loadDoc}
            onReloadOverview={onReloadOverview}
            onInsertReference={handleInsertExcerpt}
          />
        ) : (
          <MarkdownReaderEngine
            uiStore={uiStore}
            archive={doc.archive}
            notePath={doc.notePath}
            title={doc.title}
            content={doc.content}
            highlights={doc.highlights}
            lookupMarks={doc.lookupMarks}
            fontSize={14.5}
            showToc={false}
            focusQuote={ui.readerFocusQuote}
            activeSpokenSentence={ui.activeSpokenSentence}
            onReloadDoc={loadDoc}
            onReloadOverview={onReloadOverview}
            onInsertReference={handleInsertExcerpt}
          />
        )}
      </div>
    </div>
  )
}

function MiniMindBody({
  uiStore,
  onReloadOverview,
}: {
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [maps, setMaps] = useState<MindMapDoc[]>([])
  const [activeMap, setActiveMap] = useState<MindMapDoc | null>(null)
  const [generating, setGenerating] = useState(false)

  const loadMaps = useCallback(async () => {
    const res = await rsApi.listMindMaps()
    setMaps(res.mindMaps)
    const target =
      res.mindMaps.find((m) => m.id === ui.selectedMindMapId) ?? res.mindMaps[0] ?? null
    setActiveMap(target)
  }, [ui.selectedMindMapId])

  useEffect(() => {
    void loadMaps()
  }, [loadMaps, ui.refreshTick])

  const handleAutoGenFromReader = async () => {
    if (!ui.readerTarget) return
    setGenerating(true)
    try {
      const docInfo = await rsApi.readDocument(ui.readerTarget)
      const res = await rsApi.autoGenerateMindMap({
        archiveId: docInfo.archive?.id || docInfo.notePath,
        title: docInfo.title,
        modelOverride: ui.mindMapModelOverride ?? null,
      })
      uiStore.selectMindMapInPlace(res.mindMap.id)
      await loadMaps()
      await onReloadOverview()
      uiStore.showToast(`已自动生成脑图：《${res.mindMap.title}》`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, padding: 8, gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <select
          className="rs-input"
          value={activeMap?.id || ''}
          onChange={(e) => uiStore.selectMindMapInPlace(e.target.value)}
          style={{ flex: 1, fontSize: 12, padding: '4px 8px', fontWeight: 600 }}
        >
          {maps.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>

        {ui.readerTarget && (
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            disabled={generating}
            onClick={() => void handleAutoGenFromReader()}
            title="根据当前阅读文章自动提炼结构导图"
            style={{ padding: '4px 8px', fontSize: 11 }}
          >
            <RsIcon name="sparkles" mode={ui.iconStyle} size={11.5} />
            <span>{generating ? '生成中…' : '自动生成'}</span>
          </button>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        {activeMap ? (
          <MindMapCanvas
            doc={activeMap}
            uiStore={uiStore}
            compact
            focusedNodeId={ui.focusedMindNodeId}
            onChangeDoc={async (next) => {
              const saved = await rsApi.saveMindMap(next)
              setActiveMap(saved.mindMap)
              await onReloadOverview()
            }}
          />
        ) : (
          <div style={{ padding: 14, color: 'var(--rs-ink-3)', fontSize: 12 }}>暂无思维导图</div>
        )}
      </div>
    </div>
  )
}

function MiniSynapseBody({
  uiStore,
  onReloadOverview,
  onInsertToComposer,
}: {
  uiStore: ReadingSpaceUiStore
  onReloadOverview: () => Promise<void>
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}) {
  return (
    <SynapsePromptBoard
      uiStore={uiStore}
      onReloadOverview={onReloadOverview}
      onInsertToComposer={onInsertToComposer}
      compact
    />
  )
}

function MiniAudioBody({ uiStore }: { uiStore: ReadingSpaceUiStore }) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const track = ui.audioQueue[ui.currentTrackIndex]
  const totalSentences = track?.sentences?.length ?? 0

  if (!track) {
    return (
      <div style={{ padding: 14, fontSize: 12, color: 'var(--rs-ink-3)' }}>
        点击阅读器「朗读全文」、划选点击朗读图标或对话底部「朗读本轮回答」即可开启神经网络语音播报。
      </div>
    )
  }

  const ttsCfg = ui.ttsConfig ?? {
    provider: 'edge',
    edgeVoice: 'zh-CN-XiaoxiaoNeural',
    httpsEndpoint: '',
    httpsApiKey: '',
    httpsModel: 'gpt-4o-mini-tts',
    httpsVoice: 'nova',
  }

  const voiceList =
    Array.isArray(ui.ttsVoices) && ui.ttsVoices.length > 0
      ? ui.ttsVoices
      : [
          { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 · 女声', lang: 'zh' as const, gender: 'female' as const },
          { id: 'zh-CN-YunxiNeural', name: '云希 · 男声', lang: 'zh' as const, gender: 'male' as const },
          { id: 'en-US-JennyNeural', name: 'Jenny · EN', lang: 'en' as const, gender: 'female' as const },
        ]

  const engineBadge = ui.ttsFallbackActive
    ? '系统语音降级'
    : ttsCfg.provider === 'edge'
      ? `Edge TTS 语音 · ${(ttsCfg.edgeVoice || 'Xiaoxiao').replace('Neural', '')}`
      : ttsCfg.provider === 'https'
        ? `云端语音 API · ${ttsCfg.httpsModel || 'TTS'} (${ttsCfg.httpsVoice || 'default'})`
        : '系统本地语音'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--rs-ink-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {track.title}
          </div>
          <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', marginTop: 2 }}>
            {engineBadge}
            {ui.audioQueue.length > 1 ? ` · 章节 ${ui.currentTrackIndex + 1}/${ui.audioQueue.length}` : ''}
            {ui.isLoadingAudio ? ' · 合成中…' : ''}
          </div>
        </div>

        {ttsCfg.provider === 'edge' && (
          <select
            className="rs-input"
            value={ttsCfg.edgeVoice}
            onChange={(e) => {
              const v = e.target.value
              void rsApi.updateConfig({ tts: { edgeVoice: v } }).then((res) => {
                uiStore.syncRuntimeConfig(res.config.tts, res.config.ttsRate, res.config.quickTemplates)
              })
            }}
            style={{ fontSize: 11, padding: '3px 6px', maxWidth: 116 }}
            title="快速切换播报音色"
          >
            {voiceList.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name.split('·')[0].trim()}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Sentence Scrubber */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="range"
          min={0}
          max={Math.max(0, totalSentences - 1)}
          value={ui.currentSentenceIndex}
          onChange={(e) => uiStore.seekToSentence(Number(e.target.value))}
          style={{ flex: 1, accentColor: 'var(--rs-accent)' }}
        />
        <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
          {ui.currentSentenceIndex + 1}/{Math.max(1, totalSentences)}
        </span>
      </div>

      {/* Live Spoken Lyric Line */}
      {ui.activeSpokenSentence && (
        <div
          className="rs-reading"
          style={{
            padding: '7px 9px',
            borderRadius: 7,
            background: 'var(--rs-accent-soft)',
            borderLeft: '2.5px solid var(--rs-accent)',
            fontSize: 12,
            lineHeight: 1.55,
            color: 'var(--rs-ink-1)',
            maxHeight: 68,
            overflowY: 'auto',
          }}
        >
          {ui.activeSpokenSentence}
        </div>
      )}

      {/* Playback Transport, Chapter Skip & Speed */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {ui.audioQueue.length > 1 && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={ui.currentTrackIndex <= 0}
              onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex - 1)}
              style={{ padding: '4px 6px', fontSize: 10.5 }}
              title="上一章 / 上一曲"
            >
              上章
            </button>
          )}
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            onClick={() => uiStore.stepSentence(-1)}
            style={{ padding: '4px 7px' }}
            title="上一句"
          >
            <RsIcon name="skipBack" mode={ui.iconStyle} size={12} />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            onClick={uiStore.togglePlayPause}
            style={{ padding: '5px 11px', fontSize: 11.5 }}
          >
            <RsIcon name={ui.isPlaying ? 'pause' : 'play'} mode={ui.iconStyle} size={12} />
            <span>{ui.isPlaying ? '暂停' : '播放'}</span>
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            onClick={() => uiStore.stepSentence(1)}
            style={{ padding: '4px 7px' }}
            title="下一句"
          >
            <RsIcon name="skipForward" mode={ui.iconStyle} size={12} />
          </button>
          {ui.audioQueue.length > 1 && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={ui.currentTrackIndex + 1 >= ui.audioQueue.length}
              onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex + 1)}
              style={{ padding: '4px 6px', fontSize: 10.5 }}
              title="下一章 / 下一曲"
            >
              下章
            </button>
          )}
        </div>

        <div className="rs-segmented" style={{ padding: 2 }}>
          {([0.75, 1.0, 1.25, 1.5, 2.0, 2.5] as const).map((r) => (
            <button
              key={r}
              type="button"
              className="rs-segmented-item rs-num"
              data-active={ui.speechRate === r ? 'true' : 'false'}
              onClick={() => uiStore.setSpeechRate(r)}
              style={{ padding: '2px 5px', fontSize: 10.5 }}
            >
              {r}x
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export interface FloatingMiniDockProps {
  uiStore: ReadingSpaceUiStore
  insideWorkbench: boolean
  onReloadOverview: () => Promise<void>
  onPromoteToFullWorkspace?: (space: SpaceId) => void
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}

export function FloatingMiniDock({
  uiStore,
  insideWorkbench,
  onReloadOverview,
  onPromoteToFullWorkspace,
  onInsertToComposer,
}: FloatingMiniDockProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [dragOffsets, setDragOffsets] = useState<Partial<Record<MiniDockPanelId, { x: number; y: number }>>>({})
  const [panelSizes, setPanelSizes] = useState<Partial<Record<MiniDockPanelId, { w: number; h: number }>>>({})
  const [chatSafeTop, setChatSafeTop] = useState<number>(62)
  const dragRef = useRef<{
    id: MiniDockPanelId
    startX: number
    startY: number
    origX: number
    origY: number
  } | null>(null)
  const resizeRef = useRef<{
    id: MiniDockPanelId
    startX: number
    startY: number
    origW: number
    origH: number
  } | null>(null)

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (resizeRef.current) {
        const { id, startX, startY, origW, origH } = resizeRef.current
        const nextW = Math.max(300, Math.min(860, origW + (e.clientX - startX)))
        const nextH = Math.max(210, Math.min(780, origH + (e.clientY - startY)))
        setPanelSizes((prev) => ({
          ...prev,
          [id]: { w: nextW, h: nextH },
        }))
        return
      }
      if (!dragRef.current) return
      const { id, startX, startY, origX, origY } = dragRef.current
      setDragOffsets((prev) => ({
        ...prev,
        [id]: { x: origX + (e.clientX - startX), y: origY + (e.clientY - startY) },
      }))
    }
    const onUp = () => {
      dragRef.current = null
      resizeRef.current = null
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      return () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
    }
    return undefined
  }, [])

  useEffect(() => {
    if (insideWorkbench || typeof document === 'undefined' || typeof window === 'undefined') return
    const measureHeaderBottom = () => {
      const hdrBtn = document.querySelector<HTMLElement>('[data-rs-session-header="true"]')
      if (!hdrBtn) return
      const hdrContainer = hdrBtn.closest('header') ?? hdrBtn.parentElement
      const rect = (hdrContainer ?? hdrBtn).getBoundingClientRect()
      if (rect.bottom > 24 && rect.bottom < 140) {
        setChatSafeTop(Math.max(58, Math.round(rect.bottom + 8)))
      }
    }
    measureHeaderBottom()
    window.addEventListener('resize', measureHeaderBottom, { passive: true })
    return () => window.removeEventListener('resize', measureHeaderBottom)
  }, [insideWorkbench, ui.miniPanels])

  const visibleIds = ui.miniDockOrder.filter((id) => {
    const slot = ui.miniPanels[id]
    if (!slot?.open) return false
    if (insideWorkbench && MINI_PANEL_META[id].matchingSpace === ui.activeSpace) {
      return false
    }
    return true
  })

  if (visibleIds.length === 0) return null

  const expandedIds = visibleIds.filter((id) => !ui.miniPanels[id].collapsed)
  const noDragRegionStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties

  return (
    <div
      data-rs-ignore-anchor="true"
      style={{
        position: insideWorkbench ? 'absolute' : 'fixed',
        top: insideWorkbench ? 54 : chatSafeTop,
        right: 16,
        left: 16,
        zIndex: insideWorkbench ? 85 : 10250,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 8,
      }}
    >
      {/* Top-Row Horizontal Capsule Bar (Explicit `no-drag` so Electron titlebar drag region never swallows clicks!) */}
      <div
        style={{
          ...noDragRegionStyle,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
          gap: 7,
          pointerEvents: 'auto',
        }}
      >
        {visibleIds.map((id) => {
          const slot = ui.miniPanels[id]
          const meta = MINI_PANEL_META[id]
          const badge =
            id === 'synapse' && ui.synapseStagingBadge > 0
              ? ui.synapseStagingBadge
              : id === 'audio' && ui.isPlaying
                ? '播报中'
                : null

          return (
            <div
              key={id}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => uiStore.toggleMiniPanelCollapsed(id)}
              style={{
                ...noDragRegionStyle,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                height: 32,
                padding: '0 6px 0 4px',
                borderRadius: 999,
                background: 'var(--rs-surface)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                border: slot.collapsed
                  ? '1px solid var(--rs-border-strong)'
                  : '1.5px solid var(--rs-accent)',
                boxShadow: 'var(--rs-shadow-card)',
                fontSize: 12,
                cursor: 'pointer',
                pointerEvents: 'auto',
              }}
            >
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  uiStore.toggleMiniPanelCollapsed(id)
                }}
                style={{
                  ...noDragRegionStyle,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: '100%',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--rs-ink-1)',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                  padding: '0 6px',
                  borderRadius: 999,
                  fontFamily: 'inherit',
                  pointerEvents: 'auto',
                }}
                title={slot.collapsed ? '点击展开小浮窗' : '点击折叠为顶排胶囊'}
              >
                <RsIcon name={meta.icon} mode={ui.iconStyle} size={13} />
                <span>{meta.shortTitle}</span>
                {badge !== null && (
                  <span
                    className="rs-num"
                    style={{
                      padding: '1px 6px',
                      borderRadius: 999,
                      fontSize: 10,
                      background: 'var(--rs-accent-soft)',
                      color: 'var(--rs-accent)',
                    }}
                  >
                    {badge}
                  </span>
                )}
                <RsIcon
                  name={slot.collapsed ? 'chevronDown' : 'minus'}
                  mode={ui.iconStyle}
                  size={11.5}
                  style={{ color: 'var(--rs-ink-3)' }}
                />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  uiStore.closeMiniPanel(id)
                }}
                title="关闭小浮窗"
                style={{ ...noDragRegionStyle, padding: '3px 5px', borderRadius: 999, cursor: 'pointer' }}
              >
                <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
              </button>
            </div>
          )
        })}
      </div>

      {/* Side-by-Side / Draggable & Resizable Expanded Mini-Window Cards */}
      {expandedIds.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'flex-end',
            flexWrap: 'wrap',
            gap: 12,
            maxWidth: '100%',
          }}
        >
          {expandedIds.map((id) => {
            const slot = ui.miniPanels[id]
            const meta = MINI_PANEL_META[id]
            const offset = dragOffsets[id] ?? { x: 0, y: 0 }
            const customSize = panelSizes[id]
            const effectiveW = customSize?.w ?? meta.defaultWidth
            const effectiveH = customSize?.h ?? meta.defaultHeight
            const canSwapRole = Boolean(meta.matchingSpace)

            return (
              <section
                key={id}
                style={{
                  ...noDragRegionStyle,
                  position: 'relative',
                  width: `min(${effectiveW}px, calc(100vw - 36px))`,
                  height: id === 'audio' && !customSize ? undefined : effectiveH,
                  maxHeight: 'calc(100vh - 120px)',
                  transform: `translate(${offset.x}px, ${offset.y}px)`,
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: 'var(--rs-radius-card, 12px)',
                  background: 'var(--rs-surface)',
                  border: '1px solid var(--rs-border-strong)',
                  boxShadow: 'var(--rs-shadow-pop, 0 18px 42px rgba(0,0,0,0.22))',
                  overflow: 'hidden',
                }}
              >
                <header
                  onMouseDown={(e) => {
                    if ((e.target as HTMLElement).closest('button, select, input')) return
                    dragRef.current = {
                      id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: offset.x,
                      origY: offset.y,
                    }
                  }}
                  style={{
                    height: 36,
                    padding: '0 10px',
                    borderBottom: '1px solid var(--rs-border)',
                    background: 'var(--rs-sidebar)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    cursor: 'grab',
                    userSelect: 'none',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12.5 }}>
                    <RsIcon name={meta.icon} mode={ui.iconStyle} size={13.5} />
                    <span>{meta.title}</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {canSwapRole && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        onClick={() => {
                          if (insideWorkbench) {
                            uiStore.swapMainWithMiniPanel(id)
                          } else if (meta.matchingSpace && onPromoteToFullWorkspace) {
                            uiStore.closeMiniPanel(id)
                            onPromoteToFullWorkspace(meta.matchingSpace)
                          }
                        }}
                        title={
                          insideWorkbench
                            ? '主辅界面互换：将此浮窗设为主视图，原主视图退为顶排小浮窗'
                            : '在全屏工作台中打开此视图'
                        }
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        <RsIcon name="swap" mode={ui.iconStyle} size={11.5} />
                        <span>设为主视图</span>
                      </button>
                    )}

                    {id === 'query' && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        data-active={slot.pinned ? 'true' : 'false'}
                        onClick={() => uiStore.toggleMiniPanelPinned('query')}
                        title={slot.pinned ? '已钉住：划选新词将自动刷新查询' : '钉住速查窗：实现点到哪查到哪'}
                        style={{
                          padding: '3px 6px',
                          color: slot.pinned ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
                        }}
                      >
                        <RsIcon name="pin" mode={ui.iconStyle} size={12} />
                      </button>
                    )}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => uiStore.toggleMiniPanelCollapsed(id)}
                      title="折叠回顶排胶囊"
                      style={{ padding: '3px 6px' }}
                    >
                      <RsIcon name="minus" mode={ui.iconStyle} size={12.5} />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => uiStore.closeMiniPanel(id)}
                      title="关闭小浮窗"
                      style={{ padding: '3px 6px' }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={12.5} />
                    </button>
                  </div>
                </header>

                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  {id === 'query' && (
                    <QuickQueryPanelBody
                      uiStore={uiStore}
                      onInsertToComposer={onInsertToComposer}
                      onSavedArtifact={() => void onReloadOverview()}
                    />
                  )}
                  {id === 'mind' && <MiniMindBody uiStore={uiStore} onReloadOverview={onReloadOverview} />}
                  {id === 'reader' && (
                    <MiniReaderBody
                      uiStore={uiStore}
                      onReloadOverview={onReloadOverview}
                      onInsertToComposer={onInsertToComposer}
                    />
                  )}
                  {id === 'synapse' && (
                    <MiniSynapseBody
                      uiStore={uiStore}
                      onReloadOverview={onReloadOverview}
                      onInsertToComposer={onInsertToComposer}
                    />
                  )}
                  {id === 'audio' && <MiniAudioBody uiStore={uiStore} />}
                </div>

                {/* Bottom-Right Corner Resize Grip */}
                <div
                  title="拖拽缩放浮窗大小"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    resizeRef.current = {
                      id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origW: effectiveW,
                      origH: effectiveH,
                    }
                  }}
                  style={{
                    position: 'absolute',
                    right: 0,
                    bottom: 0,
                    width: 15,
                    height: 15,
                    cursor: 'nwse-resize',
                    zIndex: 10,
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'flex-end',
                    padding: 3,
                    opacity: 0.45,
                  }}
                >
                  <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M9 1L1 9M9 5L5 9" />
                  </svg>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
