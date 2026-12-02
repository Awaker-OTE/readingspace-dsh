import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type {
  ArchiveItem,
  ArchiveItemType,
  EpubBookSummary,
  HighlightAnchorMeta,
  LookupMarkRecord,
  MindMapDoc,
  MiniDockChatCorner,
  MiniDockPanelId,
  OptimizedHighlight,
  SpaceId,
  SynapsePromptItem,
} from '../core/types.ts'
import { rsApi } from './api.ts'
import { RsBtnLabel, RsIcon, type RsIconName } from './icons.tsx'
import { resizeMiniPanel, type MiniPanelLayout, type MiniPanelResizeEdge } from './mini-panel-geometry.ts'
import { MindMapCanvas, serializeMindSubtreeMermaid } from './mind/MindMapCanvas.tsx'
import { EpubReaderEngine } from './reader/EpubReaderEngine.tsx'
import { MarkdownReaderEngine } from './reader/MarkdownReaderEngine.tsx'
import { PdfReaderEngine } from './reader/PdfReaderEngine.tsx'
import { QuickQueryPanelBody } from './reader/QuickQueryFloatingWindow.tsx'
import {
  DEFAULT_TODO_REMINDER,
  SynapsePromptBoard,
  TodoReminderFields,
} from './spaces/HighlightAndSynapseViews.tsx'
import { VisualReplyCard } from './spaces/VisualChartsView.tsx'
import type { ReadingSpaceUiStore } from './state.ts'

const MINI_PANEL_EDGES = [
  ['left', '左侧'],
  ['right', '右侧'],
  ['bottom-left', '左下角'],
  ['bottom-right', '右下角'],
] as const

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
  charts: {
    title: '可视画布浮窗',
    shortTitle: '可视画布',
    icon: 'charts',
    matchingSpace: 'charts',
    defaultWidth: 500,
    defaultHeight: 450,
  },
  tools: {
    title: '快捷工具浮窗',
    shortTitle: '快捷工具',
    icon: 'timer',
    defaultWidth: 372,
    defaultHeight: 340,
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

  const handleMiniAutoCapture = async (input: {
    selectedText: string
    position?: number
    endPosition?: number
    pageNumber?: number
    meta?: HighlightAnchorMeta
    sectionPath?: string[]
  }): Promise<OptimizedHighlight | null> => {
    try {
      const created = await rsApi.upsertHighlight({
        archiveId: doc.archive?.id,
        filePath: doc.notePath,
        sourceTitle: doc.title,
        content: input.selectedText,
        color: ui.readerAutoMindColor,
        style: ui.readerAutoMindStyle,
        position: input.position,
        endPosition: input.endPosition,
        pageNumber: input.pageNumber,
        meta: input.meta,
      })
      const preferredMapId = ui.readerAutoMindTargetMapId || ui.selectedMindMapId || undefined
      const activeSel = ui.activeMindSelection
      const targetNodeId =
        activeSel && (!preferredMapId || activeSel.mindMapId === preferredMapId)
          ? activeSel.nodeId
          : undefined
      const attached = await rsApi.autoAttachHighlightToMindMap({
        highlightId: created.highlight.id,
        mindMapId: preferredMapId,
        groupMode: ui.readerAutoMindGroupMode,
        writeAction: ui.readerAutoMindWriteAction,
        targetNodeId,
        sectionPath: input.sectionPath,
      })
      await loadDoc()
      await onReloadOverview()
      uiStore.notifyMindMapMutated(attached.mindMap.id, attached.nodeId)
      if (ui.activeSpace !== 'mind') {
        uiStore.revealMindMapSmart(attached.mindMap.id, attached.nodeId)
      }
      uiStore.showToast(`已自动划线并同步至《${attached.mindMap.title}》`)
      return attached.highlight
    } catch {
      return null
    }
  }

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
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className={ui.readerAutoMindEnabled ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-pill'}
            aria-pressed={ui.readerAutoMindEnabled}
            aria-label={ui.readerAutoMindEnabled ? '关闭划词入导图' : '划词入导图'}
            title="开启后在原文浮窗中划选松手即自动高亮并同步写入思维导图"
            onClick={() => uiStore.setReaderAutoMindEnabled(!ui.readerAutoMindEnabled)}
            style={{ padding: '2px 7px', fontSize: 10.5 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="mind"
              label={ui.readerAutoMindEnabled ? '连划中' : '划词入图'}
              size={11}
            />
          </button>
          <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
            {String(doc.itemType || doc.archive?.itemType || 'markdown').toUpperCase()}
          </span>
        </div>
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
            onAutoCaptureSelection={handleMiniAutoCapture}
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
            onAutoCaptureSelection={handleMiniAutoCapture}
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
            onAutoCaptureSelection={handleMiniAutoCapture}
          />
        )}
      </div>
    </div>
  )
}

function MiniMindBody({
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
  }, [loadMaps, ui.refreshTick, ui.mindMapSyncSeq])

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
      uiStore.showToast(`已自动生成导图：《${res.mindMap.title}》`)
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
            aria-label="自动生成导图"
            title="根据当前阅读文章自动提炼结构导图"
            style={{ padding: '4px 8px', fontSize: 11 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="wand"
              label={generating ? '生成中…' : '自动生成'}
              size={11.5}
            />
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
            onInsertToComposer={onInsertToComposer}
            onCollaborateSubtree={
              onInsertToComposer
                ? (subNode) => {
                    onInsertToComposer({
                      id: `mind-sub:${activeMap.id}:${subNode.id}`,
                      label: `导图分支 · ${subNode.text.slice(0, 12)}`,
                      serializedBlock: `<readingspace-mindmap-subtree mapId="${activeMap.id}" nodeId="${subNode.id}" mapTitle="${activeMap.title}">\n\`\`\`mermaid\n${serializeMindSubtreeMermaid(subNode)}\n\`\`\`\n</readingspace-mindmap-subtree>\n请围绕《${activeMap.title}》中的「${subNode.text}」这一局部子分支帮我深入拆解下级论点、补充反例或完善结构。\n（提示：推演定稿后请优先调用 rs_propose_mindmap 传入 targetMindMapId="${activeMap.id}"、targetParentNodeId="${subNode.id}"、suggestedMode="append" 生成三模式授权写回卡片，方便我一键授权直接写回该导图分支，无需手工复制粘贴）`,
                    })
                  }
                : undefined
            }
            onChangeDoc={async (next) => {
              const saved = await rsApi.saveMindMap(next)
              setActiveMap(saved.mindMap)
              uiStore.notifyMindMapMutated(saved.mindMap.id)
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

export function QuickToolsPanelBody({
  uiStore,
  surface,
  onSwitchToSynapseTab,
  onPopOutSynapse,
}: {
  uiStore: ReadingSpaceUiStore
  surface: 'quick_hub' | 'mini_dock'
  onSwitchToSynapseTab?: () => void
  onPopOutSynapse?: () => void
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [reminder, setReminder] = useState(DEFAULT_TODO_REMINDER)
  const [quickKind, setQuickKind] = useState<'note' | 'todo'>('note')
  const [quickInput, setQuickInput] = useState('')
  const [savingQuick, setSavingQuick] = useState(false)

  const pom = state.pomodoro
  const pomMm = String(Math.floor(Math.max(0, pom.secondsLeft) / 60)).padStart(2, '0')
  const pomSs = String(Math.max(0, pom.secondsLeft) % 60).padStart(2, '0')

  const handleQuickSave = async () => {
    if (!quickInput.trim() || savingQuick) return
    setSavingQuick(true)
    try {
      await rsApi.upsertQuickNote({
        kind: quickKind,
        title: quickInput.trim().slice(0, 28),
        content: quickInput.trim(),
        tags: [quickKind === 'todo' ? '待办' : '闪念'],
        ...(quickKind === 'todo' ? reminder : {}),
      })
      setQuickInput('')
      setReminder(DEFAULT_TODO_REMINDER)
      uiStore.bumpRefresh()
      uiStore.showToast(quickKind === 'todo' ? '已创建阅读待办' : '已存入灵感闪念')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingQuick(false)
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: surface === 'mini_dock' ? 10 : 0,
        overflowY: surface === 'mini_dock' ? 'auto' : undefined,
      }}
    >
      {/* 1. Pomodoro Focus Timer */}
      <div style={{ display: 'grid', gap: 7, padding: 8, borderRadius: 10, background: 'var(--rs-surface-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div className="rs-segmented" role="group" aria-label="番茄时钟阶段">
            {(
              [
                ['focus', 'target', '专注'],
                ['shortBreak', 'clock', '小憩'],
                ['longBreak', 'moon', '长休'],
              ] as const
            ).map(([phase, icon, label]) => (
              <button
                key={phase}
                type="button"
                className="rs-segmented-item"
                data-active={pom.phase === phase}
                aria-pressed={pom.phase === phase}
                aria-label={label}
                title={label}
                onClick={() => uiStore.switchPomodoroPhase(phase)}
              >
                <RsBtnLabel mode={state.buttonDisplayMode} iconStyle={state.iconStyle} icon={icon} label={label} />
              </button>
            ))}
          </div>
          <span className="rs-num" style={{ fontSize: 23, fontWeight: 700 }}>
            {pomMm}:{pomSs}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            onClick={uiStore.togglePomodoroRunning}
            aria-label={pom.running ? '暂停番茄时钟' : '开始番茄时钟'}
            title={pom.running ? '暂停番茄时钟' : '开始番茄时钟'}
          >
            <RsBtnLabel
              mode={state.buttonDisplayMode}
              iconStyle={state.iconStyle}
              icon={pom.running ? 'pause' : 'play'}
              label={pom.running ? '暂停' : pom.phase === 'focus' ? '开始专注' : '开始休息'}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            onClick={uiStore.resetPomodoro}
            aria-label="重置番茄时钟"
            title="重置番茄时钟"
          >
            <RsBtnLabel mode={state.buttonDisplayMode} iconStyle={state.iconStyle} icon="undo" label="重置" />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label={state.floatingPomodoroOpen ? '收起悬浮小钟' : '悬浮小钟'}
            title={state.floatingPomodoroOpen ? '收起悬浮小钟' : '打开独立悬浮番茄小钟'}
            aria-pressed={state.floatingPomodoroOpen}
            style={{ marginLeft: 'auto' }}
            onClick={() => {
              uiStore.setFloatingPomodoroOpen(!state.floatingPomodoroOpen)
              if (surface === 'quick_hub') uiStore.setQuickHubOpen(false)
            }}
          >
            <RsBtnLabel
              mode={state.buttonDisplayMode}
              iconStyle={state.iconStyle}
              icon="pin"
              label={state.floatingPomodoroOpen ? '收起小钟' : '悬浮小钟'}
            />
          </button>
        </div>
      </div>

      {/* 2. Instant QuickNote / Todo Capture */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, opacity: 0.85 }}>快速记录</span>
          <div style={{ display: 'inline-flex', gap: 4 }}>
            {(
              [
                ['note', 'lightbulb', '灵感闪念'],
                ['todo', 'checkSquare', '阅读待办'],
              ] as const
            ).map(([k, ic, lb]) => (
              <button
                key={k}
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={quickKind === k ? 'true' : 'false'}
                aria-label={lb}
                title={lb}
                onClick={() => setQuickKind(k)}
                style={{ padding: '2px 8px', fontSize: 10.5 }}
              >
                <RsBtnLabel mode={state.buttonDisplayMode} iconStyle={state.iconStyle} icon={ic} label={lb} size={10.5} />
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          <input
            type="text"
            className="rs-input"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleQuickSave()}
            placeholder={quickKind === 'todo' ? '输入待办事项，回车即存…' : '输入灵感闪念，回车即存…'}
            style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '5px 8px' }}
          />
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={!quickInput.trim() || savingQuick}
            aria-label="保存记录"
            title="保存记录"
            onClick={() => void handleQuickSave()}
            style={{ padding: '5px 9px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={state.buttonDisplayMode} iconStyle={state.iconStyle} icon="save" label="保存" size={11} />
          </button>
        </div>
        {quickKind === 'todo' && (
          <TodoReminderFields uiStore={uiStore} value={reminder} onChange={setReminder} />
        )}
      </div>

      {/* 3. Quick Launchers: Staging Board & Audio Control */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 4, borderTop: '1px solid var(--rs-border)' }}>
        {surface === 'quick_hub' && onSwitchToSynapseTab ? (
          <>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="查看速记板页签"
              title="在快捷台内直接切换到速记板页签"
              onClick={onSwitchToSynapseTab}
              style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={state.buttonDisplayMode}
                iconStyle={state.iconStyle}
                icon="synapse"
                label={`速记板${state.synapseStagingBadge > 0 ? ` (${state.synapseStagingBadge})` : ''}`}
                size={12}
              />
            </button>
            {onPopOutSynapse && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="在停靠角打开速记板"
                title="在屏幕停靠角打开独立速记板浮窗"
                onClick={onPopOutSynapse}
                style={{ fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={state.buttonDisplayMode}
                  iconStyle={state.iconStyle}
                  icon="arrowDownLeft"
                  label="弹出浮窗"
                  size={11.5}
                />
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="打开速记板浮窗"
            title="在停靠角展开速记板浮窗"
            onClick={() => uiStore.openMiniPanel('synapse', true)}
            style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
          >
            <RsBtnLabel
              mode={state.buttonDisplayMode}
              iconStyle={state.iconStyle}
              icon="synapse"
              label={`打开速记板${state.synapseStagingBadge > 0 ? ` (${state.synapseStagingBadge})` : ''}`}
              size={12}
            />
          </button>
        )}

        {state.audioQueue.length > 0 && (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={state.isPlaying ? '暂停朗读' : '继续朗读'}
            title="控制当前语音朗读"
            onClick={uiStore.togglePlayPause}
            style={{ fontSize: 11.5 }}
          >
            <RsBtnLabel
              mode={state.buttonDisplayMode}
              iconStyle={state.iconStyle}
              icon={state.isPlaying ? 'pause' : 'play'}
              label={state.isPlaying ? '暂停朗读' : '继续朗读'}
              size={12}
            />
          </button>
        )}
      </div>
    </div>
  )
}

export function QuickChartsPanelBody({
  uiStore,
  sessionId,
  surface,
  onRequestCloseHub,
}: {
  uiStore: ReadingSpaceUiStore
  sessionId?: string
  surface: 'quick_hub' | 'mini_dock'
  onRequestCloseHub?: () => void
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [chartCursor, setChartCursor] = useState(0)
  const sid = sessionId || state.activeChatSessionId || undefined
  const sessionCharts =
    sid && state.sessionVisualWidgets[sid]
      ? [...state.sessionVisualWidgets[sid]]
          .filter((c) => !uiStore.isVisualWidgetDismissed(c.id))
          .reverse()
      : []

  useEffect(() => {
    if (state.quickHubFocusChartId && sessionCharts.length > 0) {
      const idx = sessionCharts.findIndex((c) => c.id === state.quickHubFocusChartId)
      setChartCursor(idx >= 0 ? idx : 0)
    } else if (chartCursor >= sessionCharts.length && sessionCharts.length > 0) {
      setChartCursor(0)
    }
  }, [state.quickHubFocusChartId, sessionCharts.length, chartCursor])

  const currentChart = sessionCharts[chartCursor] ?? sessionCharts[0]

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: surface === 'mini_dock' ? 10 : 0,
        flex: surface === 'mini_dock' ? 1 : undefined,
        minHeight: 0,
        overflowY: surface === 'mini_dock' ? 'auto' : undefined,
      }}
    >
      {sessionCharts.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            disabled={chartCursor <= 0}
            aria-label="上一张图表"
            title="查看更新的一张图表"
            onClick={() => setChartCursor((c) => Math.max(0, c - 1))}
          >
            <RsBtnLabel mode={state.buttonDisplayMode} iconStyle={state.iconStyle} icon="chevronLeft" label="上一张" size={11.5} />
          </button>
          <span className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
            第 {chartCursor + 1} / {sessionCharts.length} 张
          </span>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            disabled={chartCursor >= sessionCharts.length - 1}
            aria-label="下一张图表"
            title="查看更早的一张图表"
            onClick={() => setChartCursor((c) => Math.min(sessionCharts.length - 1, c + 1))}
          >
            <RsBtnLabel mode={state.buttonDisplayMode} iconStyle={state.iconStyle} icon="chevronRight" label="下一张" size={11.5} />
          </button>
        </div>
      )}

      {currentChart ? (
        <VisualReplyCard
          key={currentChart.id}
          uiStore={uiStore}
          widget={currentChart}
          surface="quick_hub"
          onDeleteSaved={(targetId) => void uiStore.dismissVisualWidgets(targetId)}
        />
      ) : (
        <div
          style={{
            padding: '18px 12px',
            borderRadius: 10,
            background: 'var(--rs-surface-subtle)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <RsIcon name="charts" mode={state.iconStyle} size={22} />
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>本会话暂无可视画布内容</div>
          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
            在对话中触发可视化回复后，最新图表可在此处或停靠角即时查看。
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="打开可视画布侧栏"
            title="打开右侧栏「可视画布」Tab 查看收藏图表库与设置"
            onClick={() => {
              onRequestCloseHub?.()
              uiStore.openVisualChartsSidebar({ subTab: 'saved' })
            }}
          >
            <RsBtnLabel
              mode={state.buttonDisplayMode}
              iconStyle={state.iconStyle}
              icon="sidebar"
              label="打开图表库与设置"
              size={11.5}
            />
          </button>
        </div>
      )}
    </div>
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
              aria-label="上一章"
              title="上一章 / 上一曲"
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="chevronLeft" label="上章" size={11} />
            </button>
          )}
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            onClick={() => uiStore.stepSentence(-1)}
            style={{ padding: '4px 7px', fontSize: 11 }}
            aria-label="上一句"
            title="上一句"
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="skipBack" label="上句" size={12} />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            onClick={uiStore.togglePlayPause}
            aria-label={ui.isPlaying ? '暂停' : '播放'}
            title={ui.isPlaying ? '暂停' : '播放'}
            style={{ padding: '5px 11px', fontSize: 11.5 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon={ui.isPlaying ? 'pause' : 'play'}
              label={ui.isPlaying ? '暂停' : '播放'}
              size={12}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            onClick={() => uiStore.stepSentence(1)}
            style={{ padding: '4px 7px', fontSize: 11 }}
            aria-label="下一句"
            title="下一句"
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="skipForward" label="下句" size={12} />
          </button>
          {ui.audioQueue.length > 1 && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={ui.currentTrackIndex + 1 >= ui.audioQueue.length}
              onClick={() => uiStore.selectQueueIndex(ui.currentTrackIndex + 1)}
              style={{ padding: '4px 6px', fontSize: 10.5 }}
              aria-label="下一章"
              title="下一章 / 下一曲"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="chevronRight"
                label="下章"
                size={11}
                iconPosition="right"
              />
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
              aria-label={`倍速 ${r}x`}
              title={`切换朗读倍速为 ${r}x`}
              onClick={() => uiStore.setSpeechRate(r)}
              style={{ padding: '2px 5px', fontSize: 10.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gauge" label={`${r}x`} size={10} />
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

export function ReadingSpaceNoticeBanner({ uiStore, openWorkspace }: { uiStore: ReadingSpaceUiStore; openWorkspace: () => void }) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const notice = ui.statusNotice
  if (!notice) return null
  const label = notice.kind === 'flashcards' ? '开始复习' : notice.kind === 'weread' ? '查看并恢复' : '查看藏书'
  return (
    <aside className="rs-card rs-status-notice" aria-label="ReadingSpace 状态提示">
      <span role="status">{notice.message}</span>
      <button type="button" className="rs-btn rs-btn-secondary" aria-label={label} title={label} onClick={() => {
        uiStore.setStatusNotice(null)
        openWorkspace()
        if (notice.kind === 'flashcards') uiStore.navigateToHighlights({ subView: 'vocab' })
        else if (notice.kind === 'weread') uiStore.openArchiveImportModal('weread', { tab: 'qr' })
        else uiStore.openSpace('archive', 'workspace')
      }}>
        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle}
          icon={notice.kind === 'flashcards' ? 'vocab' : notice.kind === 'weread' ? 'refresh' : 'archive'} label={label} />
      </button>
      <button type="button" className="rs-btn rs-btn-ghost" aria-label="关闭提示" title="关闭提示" onClick={() => uiStore.setStatusNotice(null)}>
        <RsIcon name="close" mode={ui.iconStyle} size={14} />
      </button>
    </aside>
  )
}

/**
 * Embedded Topbar Tray for `ReadingSpaceWorkbench` (#16):
 * Absorbs open mini-window capsules cleanly into the workbench topbar so they NEVER collide with or cover the space navigation bar!
 */
export function WorkbenchMiniDockTray({
  uiStore,
  compact,
}: {
  uiStore: ReadingSpaceUiStore
  compact?: boolean
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [trayMenuOpen, setTrayMenuOpen] = useState(false)
  const trayRef = useRef<HTMLDivElement | null>(null)

  const visibleIds = ui.miniDockOrder.filter((id) => {
    const slot = ui.miniPanels[id]
    if (!slot?.open) return false
    if (MINI_PANEL_META[id].matchingSpace === ui.activeSpace) return false
    return true
  })

  useEffect(() => {
    if (!trayMenuOpen || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      if (trayRef.current && !trayRef.current.contains(e.target as Node)) {
        setTrayMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [trayMenuOpen])

  if (visibleIds.length === 0) return null

  const collapseIntoDropdown = Boolean(compact) || visibleIds.length > 2
  const trayStyle = {
    flexShrink: 0,
    marginLeft: 2,
    paddingLeft: 7,
    borderLeft: '1px solid var(--rs-border-strong)',
  }

  if (collapseIntoDropdown) {
    return (
      <div ref={trayRef} className="rs-window-no-drag" style={{ ...trayStyle, position: 'relative' }}>
        <button
          type="button"
          className="rs-btn rs-btn-secondary"
          aria-label={`迷你浮窗托盘 (${visibleIds.length})`}
          title="展开或管理已开启的迷你浮窗"
          onClick={() => setTrayMenuOpen((v) => !v)}
          style={{ padding: compact ? '5px 7px' : '6px 9px', fontSize: 12 }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="layout"
            label={`浮窗 (${visibleIds.length})`}
            size={13}
          />
        </button>

        {trayMenuOpen && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 7,
              width: 'min(215px, calc(100vw - 24px))',
              padding: 8,
              borderRadius: 'var(--rs-radius-card)',
              background: 'var(--rs-surface)',
              border: '1px solid var(--rs-border-strong)',
              boxShadow: 'var(--rs-shadow-pop)',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              zIndex: 130,
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', padding: '2px 4px', fontWeight: 600 }}>
              运行中的迷你浮窗
            </div>
            {visibleIds.map((id) => {
              const slot = ui.miniPanels[id]
              const meta = MINI_PANEL_META[id]
              return (
                <div
                  key={id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 7px',
                    borderRadius: 7,
                    background: slot.collapsed ? 'var(--rs-surface-subtle)' : 'var(--rs-accent-soft)',
                  }}
                >
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={slot.collapsed ? `展开${meta.shortTitle}` : `折叠${meta.shortTitle}`}
                    title={slot.collapsed ? '点击展开浮窗' : '点击折叠收起'}
                    onClick={() => uiStore.toggleMiniPanelCollapsed(id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--rs-ink-1)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon={meta.icon} label={meta.shortTitle} size={12.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={`关闭${meta.shortTitle}`}
                    title="关闭此浮窗"
                    onClick={() => uiStore.closeMiniPanel(id)}
                    style={{ padding: '2px 5px', fontSize: 11 }}
                  >
                    <RsIcon name="close" mode={ui.iconStyle} size={11} />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="rs-window-no-drag" style={{ ...trayStyle, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      {visibleIds.map((id) => {
        const slot = ui.miniPanels[id]
        const meta = MINI_PANEL_META[id]
        return (
          <div
            key={id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={slot.collapsed ? `展开${meta.shortTitle}浮窗` : `折叠${meta.shortTitle}浮窗`}
              title={slot.collapsed ? `展开「${meta.shortTitle}」浮窗` : `折叠「${meta.shortTitle}」到顶栏托盘`}
              onClick={() => uiStore.toggleMiniPanelCollapsed(id)}
              style={{ paddingInline: 8, borderColor: slot.collapsed ? undefined : 'var(--rs-accent)' }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={meta.icon} label={meta.shortTitle} size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={`关闭${meta.shortTitle}浮窗`}
              title="关闭此浮窗"
              onClick={() => uiStore.closeMiniPanel(id)}
              style={{ paddingInline: 4 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={11} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Standalone Draggable Mini Pomodoro Clock (`#13` Item 2):
 * Can be pinned onto the screen from either Home or the DSH Chat `RS 快捷台` popover!
 */
export function FloatingPomodoroMiniWindow({ uiStore }: { uiStore: ReadingSpaceUiStore }) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; bounds: DOMRect } | null>(null)

  useEffect(() => {
    if (!ui.floatingPomodoroOpen || typeof window === 'undefined') return
    const onMove = (e: MouseEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const dx = Math.max(4 - drag.bounds.left, Math.min(window.innerWidth - 4 - drag.bounds.right, e.clientX - drag.startX))
      const dy = Math.max(4 - drag.bounds.top, Math.min(window.innerHeight - 4 - drag.bounds.bottom, e.clientY - drag.startY))
      setPos({
        x: drag.origX + dx,
        y: drag.origY + dy,
      })
    }
    const onUp = () => {
      dragRef.current = null
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [ui.floatingPomodoroOpen])

  if (!ui.floatingPomodoroOpen) return null

  const pom = ui.pomodoro
  const mm = String(Math.floor(Math.max(0, pom.secondsLeft) / 60)).padStart(2, '0')
  const ss = String(Math.max(0, pom.secondsLeft) % 60).padStart(2, '0')
  const phaseLabel = pom.phase === 'focus' ? '专注' : pom.phase === 'shortBreak' ? '小憩' : '长休'

  return (
    <div
      data-rs-floating-pomodoro="true"
      data-rs-ignore-anchor="true"
      onMouseDown={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
        dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, bounds: e.currentTarget.getBoundingClientRect() }
      }}
      style={{
        position: 'fixed',
        right: 22,
        bottom: 72,
        transform: `translate(${pos.x}px, ${pos.y}px)`,
        zIndex: 10320,
        padding: '10px 13px',
        borderRadius: 14,
        background: 'var(--rs-surface, #1c1b20)',
        color: 'var(--rs-ink-1, #f5f5f4)',
        border: '1.5px solid var(--rs-accent, #2563eb)',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.24)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        cursor: 'grab',
        userSelect: 'none',
        WebkitAppRegion: 'no-drag',
      } as React.CSSProperties}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3, #9ca3af)', fontWeight: 600 }}>
          番茄时钟 · {phaseLabel}
        </span>
        <span className="rs-num" style={{ fontSize: 19, fontWeight: 700, letterSpacing: '0.02em' }}>
          {mm}:{ss}
        </span>
      </div>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        <button
          type="button"
          className="rs-btn rs-btn-primary"
          aria-label={pom.running ? '暂停番茄时钟' : '开始番茄时钟'}
          title={pom.running ? '暂停番茄时钟' : '开始番茄时钟'}
          onClick={uiStore.togglePomodoroRunning}
          style={{ padding: '4px 9px', fontSize: 11.5 }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon={pom.running ? 'pause' : 'play'}
            label={pom.running ? '暂停' : '开始'}
            size={11.5}
          />
        </button>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-label="重置番茄时钟"
          title="重置当前阶段倒计时"
          onClick={uiStore.resetPomodoro}
          style={{ padding: '4px 6px', fontSize: 11 }}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="重置" size={11.5} />
        </button>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-label="关闭悬浮番茄小钟"
          title="收起悬浮小钟（后台继续计时）"
          onClick={() => uiStore.setFloatingPomodoroOpen(false)}
          style={{ padding: '4px 6px', fontSize: 11 }}
        >
          <RsIcon name="close" mode={ui.iconStyle} size={12} />
        </button>
      </div>
    </div>
  )
}

export function FloatingMiniDock({
  uiStore,
  insideWorkbench,
  onReloadOverview,
  onPromoteToFullWorkspace,
  onInsertToComposer,
}: FloatingMiniDockProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [draft, setDraft] = useState<{ id: MiniDockPanelId; layout: MiniPanelLayout } | null>(null)
  const [chatSafeTop, setChatSafeTop] = useState<number>(62)
  const [dockMenuOpen, setDockMenuOpen] = useState(false)
  const dockMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!dockMenuOpen || typeof document === 'undefined') return
    const onPointerDown = (e: PointerEvent) => {
      if (dockMenuRef.current && !dockMenuRef.current.contains(e.target as Node)) {
        setDockMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDockMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [dockMenuOpen])
  const dragRef = useRef<{
    id: MiniDockPanelId
    startX: number
    startY: number
    origX: number
    origY: number
    next?: MiniPanelLayout
  } | null>(null)
  const resizeRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    resize: (dx: number, dy: number) => MiniPanelLayout
    next?: MiniPanelLayout
  } | null>(null)

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return
      const { id, startX, startY, origX, origY } = dragRef.current
      const nextPos = { x: origX + (e.clientX - startX), y: origY + (e.clientY - startY) }
      dragRef.current.next = nextPos
      setDraft({ id, layout: { ...uiStore.getSnapshot().miniPanelPositions[id], ...nextPos } })
    }
    const onUp = () => {
      if (dragRef.current?.next) uiStore.setMiniPanelPosition(dragRef.current.id, dragRef.current.next)
      if (dragRef.current) setDraft(null)
      dragRef.current = null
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
  }, [uiStore])

  const createResize = (handle: HTMLElement, edge: MiniPanelResizeEdge, layout: MiniPanelLayout) => {
    const frame = handle.parentElement!
    const rect = frame.getBoundingClientRect()
    const clip = insideWorkbench ? frame.closest('[data-rs-workbench]')?.getBoundingClientRect() : undefined
    const bounds = {
      left: Math.max(0, clip?.left ?? 0) + 4,
      right: Math.min(window.innerWidth, clip?.right ?? window.innerWidth) - 4,
      top: Math.max(0, clip?.top ?? 0),
      bottom: Math.min(window.innerHeight, clip?.bottom ?? window.innerHeight) - 4,
    }
    const slotHeight = layout.slotHeight ?? frame.parentElement?.getBoundingClientRect().height ?? rect.height
    return (dx: number, dy: number): MiniPanelLayout => {
      const next = resizeMiniPanel(rect, bounds, edge, dx, dy)
      return { x: layout.x + next.dx, y: layout.y, width: next.width, height: next.height, slotHeight }
    }
  }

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

  const showPersistentChatCorner = !insideWorkbench && ui.persistentMiniDock !== false
  if (visibleIds.length === 0 && !showPersistentChatCorner) return null

  const expandedIds = visibleIds.filter((id) => !ui.miniPanels[id].collapsed)
  // Inside workbench, collapsed capsules live inside `WorkbenchMiniDockTray` in the topbar, so if nothing is expanded we render nothing here!
  if (insideWorkbench && expandedIds.length === 0) return null

  const noDragRegionStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties
  const chatCorner: MiniDockChatCorner = ui.miniDockChatCorner ?? 'bottom-right'
  const isBottomCorner = !insideWorkbench && (chatCorner === 'bottom-right' || chatCorner === 'bottom-left')
  const isLeftCorner = !insideWorkbench && (chatCorner === 'bottom-left' || chatCorner === 'top-left')
  const bottomClearance = ui.floatingPomodoroOpen && !isLeftCorner ? 144 : 18

  const activeSessionChartsCount =
    ui.activeChatSessionId && ui.sessionVisualWidgets[ui.activeChatSessionId]
      ? ui.sessionVisualWidgets[ui.activeChatSessionId].filter((c) => !uiStore.isVisualWidgetDismissed(c.id)).length
      : 0
  const pomMm = String(Math.floor(Math.max(0, ui.pomodoro.secondsLeft) / 60)).padStart(2, '0')
  const pomSs = String(Math.max(0, ui.pomodoro.secondsLeft) % 60).padStart(2, '0')

  const selectCorner = (next: MiniDockChatCorner) => {
    uiStore.setMiniDockChatCorner(next, true)
    const labelMap: Record<MiniDockChatCorner, string> = {
      'bottom-right': '右下角',
      'top-right': '右上角',
      'bottom-left': '左下角',
      'top-left': '左上角',
    }
    uiStore.showToast(`迷你浮窗停靠位置已切换至：${labelMap[next]}`)
  }

  return (
    <div
      data-rs-ignore-anchor="true"
      style={{
        position: insideWorkbench ? 'absolute' : 'fixed',
        maxHeight: insideWorkbench ? undefined : 'calc(100dvh - ' + (chatSafeTop + bottomClearance) + 'px)',
        top: insideWorkbench ? 56 : isBottomCorner ? undefined : chatSafeTop,
        bottom: isBottomCorner ? bottomClearance : undefined,
        right: isLeftCorner ? undefined : 16,
        left: isLeftCorner ? 16 : insideWorkbench ? 16 : undefined,
        zIndex: insideWorkbench ? 85 : 10250,
        pointerEvents: 'none',
        maxWidth: 'calc(100vw - 32px)',
        display: 'flex',
        flexDirection: isBottomCorner ? 'column-reverse' : 'column',
        alignItems: isLeftCorner ? 'flex-start' : 'flex-end',
        gap: 8,
      }}
    >
      {/* Dock Capsules ONLY on standalone DSH Chat page (insideWorkbench uses topbar `WorkbenchMiniDockTray`!) */}
      {!insideWorkbench && (
        <div
          style={{
            ...noDragRegionStyle,
            display: 'flex',
            alignItems: 'center',
            justifyContent: isLeftCorner ? 'flex-start' : 'flex-end',
            flexWrap: 'wrap',
            gap: 6,
            pointerEvents: 'auto',
          }}
        >
          <div ref={dockMenuRef} style={{ position: 'relative', display: 'inline-flex' }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={dockMenuOpen ? 'true' : 'false'}
              aria-expanded={dockMenuOpen}
              aria-label="打开停靠角菜单"
              title="停靠角：随时唤起速记板、可视画布、快捷工具等模块或切换停靠方位"
              onClick={() => setDockMenuOpen((v) => !v)}
              style={{
                ...noDragRegionStyle,
                height: 30,
                padding: '0 9px',
                background: 'var(--rs-surface)',
                border: dockMenuOpen ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border-strong)',
                boxShadow: 'var(--rs-shadow-card)',
                fontSize: 11.5,
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layout" label="停靠角" size={12} />
              {visibleIds.length === 0 && (ui.synapseStagingBadge > 0 || activeSessionChartsCount > 0) && ui.buttonDisplayMode !== 'icon' && (
                <span
                  className="rs-num"
                  style={{
                    padding: '0 5px',
                    borderRadius: 999,
                    fontSize: 10,
                    background: 'var(--rs-accent-soft)',
                    color: 'var(--rs-accent)',
                  }}
                >
                  {ui.synapseStagingBadge + activeSessionChartsCount}
                </span>
              )}
            </button>

            {dockMenuOpen && (
              <div
                role="menu"
                aria-label="停靠角模块与方位菜单"
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  ...(isBottomCorner ? { bottom: 'calc(100% + 8px)' } : { top: 'calc(100% + 8px)' }),
                  ...(isLeftCorner ? { left: 0 } : { right: 0 }),
                  width: 248,
                  padding: 10,
                  borderRadius: 12,
                  background: 'var(--rs-surface)',
                  border: '1px solid var(--rs-border-strong)',
                  boxShadow: 'var(--rs-shadow-pop)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  zIndex: 40,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-3)', paddingInline: 4 }}>
                  停靠模块（点击展开或收起）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {(['tools', 'synapse', 'charts', 'mind', 'reader', 'query', 'audio'] as MiniDockPanelId[]).map(
                    (pid) => {
                      const pMeta = MINI_PANEL_META[pid]
                      const pSlot = ui.miniPanels[pid]
                      const isOpen = Boolean(pSlot?.open)
                      const isExpanded = isOpen && !pSlot.collapsed
                      const itemBadge =
                        pid === 'synapse' && ui.synapseStagingBadge > 0
                          ? String(ui.synapseStagingBadge)
                          : pid === 'charts' && activeSessionChartsCount > 0
                            ? String(activeSessionChartsCount)
                            : pid === 'tools' && ui.pomodoro.running
                              ? `${pomMm}:${pomSs}`
                              : pid === 'audio' && ui.isPlaying
                                ? '播报'
                                : null
                      return (
                        <div
                          key={pid}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <button
                            type="button"
                            className="rs-nav-item"
                            aria-label={`${isExpanded ? '折叠' : '打开'}${pMeta.shortTitle}`}
                            title={isExpanded ? `折叠「${pMeta.shortTitle}」` : `在停靠角展开「${pMeta.shortTitle}」`}
                            onClick={() => {
                              if (isExpanded) {
                                uiStore.toggleMiniPanelCollapsed(pid)
                              } else {
                                uiStore.openMiniPanel(pid, true)
                                setDockMenuOpen(false)
                              }
                            }}
                            style={{
                              flex: 1,
                              justifyContent: 'space-between',
                              padding: '5px 8px',
                              fontSize: 12,
                              borderRadius: 8,
                              background: isExpanded ? 'var(--rs-accent-soft)' : 'transparent',
                              color: isExpanded ? 'var(--rs-accent)' : 'var(--rs-ink-1)',
                              fontWeight: isOpen ? 600 : 500,
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <RsIcon name={pMeta.icon} mode={ui.iconStyle} size={13} />
                              <span>{pMeta.shortTitle}</span>
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              {itemBadge && (
                                <span
                                  className="rs-num"
                                  style={{
                                    padding: '0 5px',
                                    borderRadius: 999,
                                    fontSize: 10,
                                    background: 'var(--rs-surface-subtle)',
                                    color: 'var(--rs-ink-2)',
                                  }}
                                >
                                  {itemBadge}
                                </span>
                              )}
                              {isOpen && (
                                <span style={{ fontSize: 10.5, color: isExpanded ? 'var(--rs-accent)' : 'var(--rs-ink-3)' }}>
                                  {isExpanded ? '展开中' : '胶囊'}
                                </span>
                              )}
                            </span>
                          </button>
                          {isOpen && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={`关闭${pMeta.shortTitle}`}
                              title={`关闭${pMeta.shortTitle}浮窗`}
                              onClick={() => uiStore.closeMiniPanel(pid)}
                              style={{ padding: '4px 5px' }}
                            >
                              <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
                            </button>
                          )}
                        </div>
                      )
                    },
                  )}
                </div>

                <div style={{ borderTop: '1px solid var(--rs-border)', paddingTop: 7, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-3)', paddingInline: 4 }}>
                    停靠方位
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    {(
                      [
                        ['bottom-right', '右下角'],
                        ['top-right', '右上角'],
                        ['bottom-left', '左下角'],
                        ['top-left', '左上角'],
                      ] as Array<[MiniDockChatCorner, string]>
                    ).map(([cKey, cLabel]) => {
                      const active = chatCorner === cKey
                      return (
                        <button
                          key={cKey}
                          type="button"
                          className="rs-btn rs-btn-pill"
                          data-active={active ? 'true' : 'false'}
                          aria-label={`停靠至${cLabel}`}
                          title={`将停靠角移至屏幕${cLabel}`}
                          onClick={() => {
                            selectCorner(cKey)
                            setDockMenuOpen(false)
                          }}
                          style={{ justifyContent: 'center', padding: '4px 6px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layout" label={cLabel} size={11} />
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {visibleIds.map((id) => {
            const slot = ui.miniPanels[id]
            const meta = MINI_PANEL_META[id]
            const badge =
              id === 'synapse' && ui.synapseStagingBadge > 0
                ? ui.synapseStagingBadge
                : id === 'charts' && activeSessionChartsCount > 0
                  ? activeSessionChartsCount
                  : id === 'tools' && ui.pomodoro.running
                    ? `${pomMm}:${pomSs}`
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
                  aria-label={meta.shortTitle}
                  title={slot.collapsed ? `展开「${meta.shortTitle}」小浮窗` : `折叠「${meta.shortTitle}」为胶囊`}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={meta.icon}
                    label={meta.shortTitle}
                    size={13}
                  />
                  {badge !== null && ui.buttonDisplayMode !== 'icon' && (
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
                    name={slot.collapsed ? 'chevronUp' : 'minus'}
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
                  aria-label={`关闭${meta.shortTitle}小浮窗`}
                  title="关闭小浮窗"
                  style={{ ...noDragRegionStyle, padding: '3px 5px', borderRadius: 999, cursor: 'pointer', fontSize: 11 }}
                >
                  <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Side-by-Side / Draggable & Resizable Expanded Mini-Window Cards */}
      {expandedIds.length > 0 && (
        <div
          className={insideWorkbench ? undefined : 'rs-chat-dock-panels'}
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
            const layout = (draft?.id === id ? draft.layout : ui.miniPanelPositions[id]) ?? { x: 0, y: 0 }
            const canSwapRole = Boolean(meta.matchingSpace)

            return (
              <div key={id} style={{
                flex: 'none',
                width: `min(${layout.width ?? meta.defaultWidth}px, 100%)`,
                height: layout.slotHeight,
                maxWidth: '100%',
                position: 'relative',
                zIndex: draft?.id === id ? 20 : undefined,
              }}>
              <section
                className="rs-mini-panel-card"
                data-rs-mini-panel={id}
                aria-label={meta.title}
                style={{
                  ...noDragRegionStyle,
                  position: 'relative',
                  boxSizing: 'border-box',
                  width: '100%',
                  height: layout.height ?? (id === 'audio' || id === 'tools' ? undefined : meta.defaultHeight),
                  maxHeight: 'calc(100vh - 120px)',
                  transform: `translate(${layout.x}px, ${layout.y}px)`,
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
                  className="rs-mini-panel-header"
                  onMouseDown={(e) => {
                    if (e.button !== 0 || (e.target as HTMLElement).closest('button, select, input')) return
                    dragRef.current = {
                      id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: layout.x,
                      origY: layout.y,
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontWeight: 600, fontSize: 12.5 }}>
                    <RsIcon name={meta.icon} mode={ui.iconStyle} size={13.5} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.title}</span>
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
                        aria-label="设为主视图"
                        title={
                          insideWorkbench
                            ? '主辅界面互换：将此浮窗设为主视图，原主视图退为顶排小浮窗'
                            : '在全屏工作台中打开此视图'
                        }
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="swap"
                          label="设为主视图"
                          size={11.5}
                        />
                      </button>
                    )}

                    {id === 'query' && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        data-active={slot.pinned ? 'true' : 'false'}
                        onClick={() => uiStore.toggleMiniPanelPinned('query')}
                        aria-label={slot.pinned ? '取消钉住速查窗' : '钉住速查窗'}
                        title={slot.pinned ? '已钉住：划选新词将自动刷新查询' : '钉住速查窗：实现点到哪查到哪'}
                        style={{
                          padding: '3px 6px',
                          fontSize: 11,
                          color: slot.pinned ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
                        }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="pin"
                          label={slot.pinned ? '已钉住' : '钉住'}
                          size={12}
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => uiStore.toggleMiniPanelCollapsed(id)}
                      aria-label="折叠浮窗"
                      title="折叠回顶排胶囊"
                      style={{ padding: '3px 6px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="minus" label="折叠" size={12.5} />
                    </button>

                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() => uiStore.closeMiniPanel(id)}
                      aria-label="关闭小浮窗"
                      title="关闭小浮窗"
                      style={{ padding: '3px 6px', fontSize: 11 }}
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
                  {id === 'mind' && (
                    <MiniMindBody
                      uiStore={uiStore}
                      onReloadOverview={onReloadOverview}
                      onInsertToComposer={onInsertToComposer}
                    />
                  )}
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
                  {id === 'charts' && (
                    <QuickChartsPanelBody
                      uiStore={uiStore}
                      surface="mini_dock"
                    />
                  )}
                  {id === 'tools' && (
                    <QuickToolsPanelBody
                      uiStore={uiStore}
                      surface="mini_dock"
                    />
                  )}
                  {id === 'audio' && <MiniAudioBody uiStore={uiStore} />}
                </div>

                {MINI_PANEL_EDGES.map(([edge, description]) => (
                  <button key={edge} type="button" className="rs-mini-resize"
                    data-edge={edge}
                    aria-label={`从${description}调整${meta.title}大小`}
                    title={`拖动${description}调整大小，也可用方向键`}
                    onPointerDown={(event) => {
                      if (event.button !== 0 || resizeRef.current) return
                      event.stopPropagation()
                      event.currentTarget.setPointerCapture(event.pointerId)
                      resizeRef.current = {
                        pointerId: event.pointerId,
                        startX: event.clientX,
                        startY: event.clientY,
                        resize: createResize(event.currentTarget, edge, layout),
                      }
                    }}
                    onPointerMove={(event) => {
                      const gesture = resizeRef.current
                      if (!gesture || gesture.pointerId !== event.pointerId) return
                      gesture.next = gesture.resize(event.clientX - gesture.startX, event.clientY - gesture.startY)
                      setDraft({ id, layout: gesture.next })
                    }}
                    onPointerUp={(event) => {
                      const gesture = resizeRef.current
                      if (!gesture || gesture.pointerId !== event.pointerId) return
                      if (gesture.next) uiStore.setMiniPanelPosition(id, gesture.next)
                      resizeRef.current = null
                      setDraft(null)
                    }}
                    onLostPointerCapture={(event) => {
                      if (resizeRef.current?.pointerId !== event.pointerId) return
                      resizeRef.current = null
                      setDraft(null)
                    }}
                    onKeyDown={(event) => {
                      const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
                      const dy = edge.startsWith('bottom-')
                        ? event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0
                        : 0
                      if (!dx && !dy) return
                      event.preventDefault()
                      event.stopPropagation()
                      uiStore.setMiniPanelPosition(id, createResize(event.currentTarget, edge, layout)(dx, dy))
                    }}
                  />
                ))}
              </section>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
