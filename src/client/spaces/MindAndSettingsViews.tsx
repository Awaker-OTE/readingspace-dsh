import { canUseLocalEdgeCompanion } from '../state.ts'
import { moveListItem } from '../../core/list-order.ts'
import { ReorderArrows, ReorderHandle, useListReorder } from '../ListReorder.tsx'
import { SelectionToolbarRowsControl } from '../ToolbarCustomizer.tsx'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AboutAndContactSection } from './AboutAndContactSection.tsx'
import { ArchivePickerPopover } from './ArchivePickerPopover.tsx'
import { normalizeChatIntegration } from '../../core/chat-shortcuts.ts'
import { ChatAliasSettings, ChatIntegrationSettingsView, ChatPromptDirectorySettings } from './ChatShortcutSettings.tsx'
import type {
  AiPromptsConfig,
  ArchiveCardStyle,
  ArchiveItem,
  ArchiveSortBy,
  ArchiveViewMode,
  BackupRestoreMode,
  ButtonDisplayMode,
  DidaServerRegion,
  DiscoveredVault,
  DshModelRoute,
  EpubBookSummary,
  HighlightCardLayout,
  HighlightColor,
  HighlightPaletteItem,
  HighlightSortBy,
  IconStyle,
  MindCardStyle,
  MindMapDoc,
  MindMapNode,
  ObsidianIntegrationMode,
  QuickQueryEngineMode,
  QuickQueryTemplate,
  ReadingSpacePluginConfig,
  ReadingStatus,
  RsColorMode,
  RsSkinId,
  RsThemeId,
  SettingsTabId,
  SortDirection,
  TtsCloudPresetId,
  TtsProviderKind,
  WeReadAuthSessionInfo,
  WeReadQrLoginState,
  WeReadRemoteDeletePolicy,
  WeReadSyncOptions,
  WeReadSyncStatus,
} from '../../core/types.ts'
import { DEFAULT_READING_STATUS_STYLES, normalizeReadingStatusStyles } from '../../core/types.ts'
import {
  CLIENT_DEFAULT_AI_PROMPTS,
  CLIENT_DEFAULT_COLOR_LABELS,
  CLIENT_DEFAULT_NAV_TAB_ORDER,
  CLIENT_DEFAULT_QUICK_TEMPLATES,
  CLIENT_DEFAULT_TTS_VOICES,
  CLIENT_TTS_CLOUD_PRESETS,
  rsApi,
} from '../api.ts'
import { ICON_REGISTRY, RsBtnLabel, RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import { parseReplyToMindMapBranches } from '../chat-integration/DshChatIntegration.tsx'
import { MIND_CARD_STYLE_OPTIONS, MindMapCanvas } from '../mind/MindMapCanvas.tsx'
import { MindMapGalleryGrid } from '../mind/MindMapGalleryGrid.tsx'
import {
  RS_SKIN_DEFINITIONS,
  RS_THEME_DEFINITIONS,
  RsCardHeader,
  RsSkinMiniPreview,
  useResolvedColorScheme,
} from '../theme.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import {
  DEFAULT_HIGHLIGHT_PALETTE,
  PRESET_CUSTOM_PALETTE_SWATCHES,
  READING_STATUS_COLOR_SWATCHES,
  READING_STATUS_ICON_OPTIONS,
  resolveReadingStatusVisual,
  resolveSwatchDisplayColor,
  useWeReadRetryTime,
} from './shared-styles.ts'

function serializeRouteKey(r: DshModelRoute | null | undefined): string {
  return r?.provider && r?.model ? `${r.provider}::${r.model}` : ''
}

function parseRouteKey(key: string): DshModelRoute | null {
  if (!key || !key.includes('::')) return null
  const [provider, ...rest] = key.split('::')
  const model = rest.join('::')
  return provider && model ? { provider, model } : null
}

export function MindSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [maps, setMaps] = useState<MindMapDoc[]>([])
  const [activeMap, setActiveMap] = useState<MindMapDoc | null>(null)
  const [newMapTitle, setNewMapTitle] = useState('')
  const [mermaidPreview, setMermaidPreview] = useState<string | null>(null)
  const [sourceArchiveId, setSourceArchiveId] = useState<string>('')
  const [archives, setArchives] = useState<ArchiveItem[]>([])
  const [autoGenerating, setAutoGenerating] = useState(false)
  const [confirmDeleteMap, setConfirmDeleteMap] = useState(false)
  const [deletingMap, setDeletingMap] = useState(false)

  // Structured AI Extraction Panel State (#19)
  const [extractPanelOpen, setExtractPanelOpen] = useState(false)
  const [extractScopeMode, setExtractScopeMode] = useState<'full' | 'chapters' | 'highlights'>('full')
  const [epubChapters, setEpubChapters] = useState<EpubBookSummary['chapters']>([])
  const [selectedChapters, setSelectedChapters] = useState<number[]>([])
  const [extractGranularity, setExtractGranularity] = useState<'concise' | 'detailed'>('detailed')
  const [autoGroupFrames, setAutoGroupFrames] = useState(true)
  const [extractMountMode, setExtractMountMode] = useState<'new-map' | 'append-current'>('new-map')

  // AI Co-Reasoning Writeback Drawer State (#18)
  const [writebackOpen, setWritebackOpen] = useState(false)
  const [writebackDraft, setWritebackDraft] = useState('')
  const [writebackMode, setWritebackMode] = useState<'append' | 'replace'>('append')
  const [showGallery, setShowGallery] = useState(false)

  const canDeleteInDsh = overview?.isStandaloneMode !== false

  useEffect(() => {
    void rsApi.listArchives().then((r) => {
      setArchives(r.archives)
      if (!sourceArchiveId && r.archives[0]) setSourceArchiveId(r.archives[0].id)
    })
  }, [sourceArchiveId, ui.refreshTick])

  useEffect(() => {
    if (!extractPanelOpen || !sourceArchiveId) return
    const selectedArc = archives.find((a) => a.id === sourceArchiveId)
    if (selectedArc?.itemType === 'epub') {
      void rsApi.readDocument(sourceArchiveId).then((doc) => {
        const chs = doc.epubSummary?.chapters ?? []
        setEpubChapters(chs)
        setSelectedChapters(chs.slice(0, Math.min(3, chs.length)).map((c) => c.index))
      })
    } else {
      setEpubChapters([])
      setSelectedChapters([])
      if (extractScopeMode === 'chapters') setExtractScopeMode('full')
    }
  }, [extractPanelOpen, sourceArchiveId, archives])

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

  const handleCreateMindMap = async () => {
    if (!newMapTitle.trim()) return
    const res = await rsApi.saveMindMap({
      title: newMapTitle.trim(),
      connectorMode: 'rounded',
      arrangeMode: 'both',
      cardStyle: ui.defaultMindCardStyle || 'classic',
      root: { id: 'root', text: newMapTitle.trim(), children: [] },
    })
      setNewMapTitle('')
    setConfirmDeleteMap(false)
    setShowGallery(false)
    uiStore.selectMindMapInPlace(res.mindMap.id)
    await loadMaps()
    await onReloadOverview()
  }

  const handleDeleteActiveMindMap = async () => {
    if (!activeMap || deletingMap) return
    setDeletingMap(true)
    try {
      const removedTitle = activeMap.title
      const res = await rsApi.deleteMindMap(activeMap.id)
      setConfirmDeleteMap(false)
      setMermaidPreview(null)
      setMaps(res.mindMaps)
      const nextMap = res.mindMaps[0] ?? null
      setActiveMap(nextMap)
      uiStore.selectMindMapInPlace(nextMap?.id ?? '')
      await onReloadOverview()
      uiStore.showToast(`已从独立空间删除导图：《${removedTitle}》`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setDeletingMap(false)
    }
  }

  const handleAutoGenerateFromBook = async () => {
    const targetId = sourceArchiveId || overview?.recentArchives[0]?.id
    if (!targetId) {
      uiStore.showToast('请先在藏书文献导入一本书稿或文章')
      return
    }
    if (extractScopeMode === 'chapters' && selectedChapters.length === 0) {
      uiStore.showToast('请至少勾选一个要提炼的章节')
      return
    }
    const arc = archives.find((a) => a.id === targetId) ?? overview?.recentArchives.find((a) => a.id === targetId)
    setAutoGenerating(true)
    try {
      const res = await rsApi.autoGenerateMindMap({
        archiveId: targetId,
        title: arc?.title || '阅读结构导图',
        scopeMode: extractScopeMode,
        chapterIndices: extractScopeMode === 'chapters' ? selectedChapters : undefined,
        granularity: extractGranularity,
        autoGroupFrames,
        targetMindMapId: extractMountMode === 'append-current' && activeMap ? activeMap.id : undefined,
        targetParentNodeId:
          extractMountMode === 'append-current' && ui.focusedMindNodeId ? ui.focusedMindNodeId : undefined,
        modelOverride: ui.mindMapModelOverride ?? null,
      })
      setConfirmDeleteMap(false)
      setExtractPanelOpen(false)
      setShowGallery(false)
      uiStore.selectMindMapInPlace(res.mindMap.id)
      await loadMaps()
      await onReloadOverview()
      uiStore.showToast(
        extractMountMode === 'append-current' && activeMap
          ? `已将提炼分支并入导图《${res.mindMap.title}》`
          : `已生成结构导图：《${res.mindMap.title}》`,
      )
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setAutoGenerating(false)
    }
  }

  const serializeSubtreeMermaid = (subRoot: MindMapNode): string => {
    const lines = ['mindmap']
    const walk = (n: MindMapNode, depth: number) => {
      const pad = '  '.repeat(depth)
      const safe = n.text.replace(/[()[\]{}"`]/g, ' ').trim() || '节点'
      lines.push(depth === 1 ? `${pad}root((${safe}))` : `${pad}${safe}`)
      for (const c of n.children ?? []) walk(c, depth + 1)
    }
    walk(subRoot, 1)
    return lines.join('\n')
  }

  const handleApplyAiWriteback = async () => {
    if (!activeMap || !writebackDraft.trim()) return
    const branches = parseReplyToMindMapBranches(writebackDraft)
    if (branches.length === 0) {
      uiStore.showToast('未识别到有效的 Mermaid mindmap 或 Markdown 缩进列表结构')
      return
    }
    const nextRoot: MindMapNode =
      writebackMode === 'replace'
        ? { ...activeMap.root, children: branches }
        : { ...activeMap.root, children: [...activeMap.root.children, ...branches] }
    const saved = await rsApi.saveMindMap({
      ...activeMap,
      root: nextRoot,
    })
    setActiveMap(saved.mindMap)
    setMaps((prev) => prev.map((m) => (m.id === saved.mindMap.id ? saved.mindMap : m)))
    setWritebackDraft('')
    setWritebackOpen(false)
    await onReloadOverview()
    uiStore.showToast(`已将 ${branches.length} 个 AI 推演主分支写入《${saved.mindMap.title}》`)
  }

  const collabInstruction =
    ui.aiPrompts?.mindMapCollabPrompt?.trim() || CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* MindMap Selector, Clear AI Extraction Trigger & Bidirectional Collaboration Toolbar (#18, #19) */}
      <div className="rs-page-header">
        <div className="rs-toolbar-row" style={{ justifyContent: 'space-between' }}>
          <div className="rs-toolbar-row">
            <button
              type="button"
              className={showGallery ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-pill'}
              data-active={showGallery ? 'true' : 'false'}
              aria-label={showGallery ? '返回当前导图画布' : '预览与批量管理全部导图'}
              title={showGallery ? '返回导图编辑画布' : '预览全部思维导图缩略结构并支持批量管理'}
              onClick={() => setShowGallery((v) => !v)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="layoutGrid"
                label={showGallery ? '返回画布' : `全部导图 (${maps.length})`}
                size={12}
              />
            </button>

            <select
              className="rs-input"
              aria-label="切换当前思维导图"
              value={activeMap?.id || ''}
              onChange={(e) => {
                setConfirmDeleteMap(false)
                setShowGallery(false)
                uiStore.selectMindMapInPlace(e.target.value)
              }}
              style={{
                fontWeight: 600,
                maxWidth: 'min(230px, 44vw)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>

            <input
              type="text"
              className="rs-input"
              value={newMapTitle}
              onChange={(e) => setNewMapTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleCreateMindMap()}
              placeholder="新导图名称…"
              style={{ width: 136 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="新建思维导图"
              title="新建空白思维导图"
              onClick={() => void handleCreateMindMap()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="新建" size={12} />
            </button>

            {archives.length > 0 && (
              <button
                type="button"
                className={extractPanelOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-pill'}
                aria-label="AI 从文献提炼导图"
                title="选择书架文献、章节范围或高亮摘录，由 AI 自动提炼结构化思维导图与主题外框"
                onClick={() => {
                  setWritebackOpen(false)
                  setExtractPanelOpen((v) => !v)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="sparkles"
                  label={autoGenerating ? '提炼中…' : 'AI 从文献提炼导图'}
                  size={12}
                />
              </button>
            )}
          </div>

          {activeMap && (
            <div className="rs-toolbar-row">
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={mermaidPreview ? '隐藏 Mermaid 源码' : '查看 Mermaid 源码'}
              title={mermaidPreview ? '隐藏 Mermaid 源码预览' : '预览当前导图的 Mermaid 源码'}
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                setMermaidPreview(mermaidPreview ? null : res.mermaid)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="fileText"
                label={mermaidPreview ? '隐藏 Mermaid 源码' : 'Mermaid 源码'}
                size={12}
              />
            </button>

            <button
              type="button"
              className={writebackOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
              aria-label="AI 结构回写导图"
              title="将 AI 对话回复中的 Mermaid 或大纲列表一键合并回当前导图"
              onClick={() => {
                setExtractPanelOpen(false)
                setWritebackOpen((v) => !v)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="gitMerge"
                label="AI 结构回写"
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label="发给 AI 协同推演"
              title="将当前导图结构发送至对话框协同推演，AI 可直接生成三模式授权写回卡片供一键确认落盘"
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                onInsertToComposer({
                  id: `mind:${activeMap.id}`,
                  label: `导图 · ${activeMap.title.slice(0, 14)}`,
                  serializedBlock: `<readingspace-mindmap id="${activeMap.id}" title="${activeMap.title}">\n\`\`\`mermaid\n${res.mermaid}\n\`\`\`\n</readingspace-mindmap>\n${collabInstruction}\n（提示：请优先调用 rs_propose_mindmap 传入 targetMindMapId="${activeMap.id}" 生成三模式授权写回卡片，方便我选择「追加到指定节点 / 覆盖整张导图 / 另存为新导图」直接落盘，无需手工复制粘贴）`,
                })
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="arrowUpRight"
                label="发给 AI 协同推演"
                size={12}
              />
            </button>

            {confirmDeleteMap ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  disabled={deletingMap || !canDeleteInDsh}
                  aria-label="确认删除当前思维导图"
                  title="确认仅从 DSH 独立空间删除当前导图（关联卡片本体保留）"
                  onClick={() => void handleDeleteActiveMindMap()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={deletingMap ? '删除中…' : '确认删除'}
                    size={12}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={deletingMap}
                  aria-label="取消删除导图"
                  title="取消删除导图"
                  onClick={() => setConfirmDeleteMap(false)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="rs-btn rs-btn-danger-outline"
                disabled={!canDeleteInDsh}
                aria-label="删除导图"
                title={
                  canDeleteInDsh
                    ? `删除当前导图《${activeMap.title}》（仅移除导图文档，关联摘录卡片保留）`
                    : '当前挂载外部 Obsidian 库，为保护外部库数据安全已禁止删除导图'
                }
                onClick={() => setConfirmDeleteMap(true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除导图" size={12} />
              </button>
            )}
          </div>
        )}
        </div>
      </div>

      {/* Structured AI Document Extraction Drawer (#19) */}
      {extractPanelOpen && (
        <div
          className="rs-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
            border: '1.5px solid var(--rs-accent)',
            background: 'var(--rs-surface)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <SpaceIcon uiStore={uiStore} name="sparkles" size={14} />
                <span>从藏书文献或高亮摘录 AI 提炼思维导图</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                选择目标书籍与提炼范围，可自动为各章节主题生成外框分组（GroupFrame），也可挂载为当前导图的子分支
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭提炼面板"
              title="收起"
              onClick={() => setExtractPanelOpen(false)}
              style={{ padding: '3px 6px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12.5} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>1. 选择来源文献</span>
              <ArchivePickerPopover
                ui={ui}
                archives={archives}
                value={sourceArchiveId}
                onChange={setSourceArchiveId}
                ariaLabel="选择来源文献"
                placeholder="搜索或选择要提炼导图的文献…"
                fullWidth
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>2. 提炼内容范围</span>
              <div className="rs-segmented">
                {(
                  [
                    ['full', 'reader', '整书/全文'],
                    ...(epubChapters.length > 0 ? ([['chapters', 'toc', '自选章节']] as const) : []),
                    ['highlights', 'highlights', '仅高亮摘录'],
                  ] as const
                ).map(([m, ic, lb]) => (
                  <button
                    key={m}
                    type="button"
                    className="rs-segmented-item"
                    data-active={extractScopeMode === m ? 'true' : 'false'}
                    aria-label={lb}
                    title={lb}
                    onClick={() => setExtractScopeMode(m)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>3. 提炼颗粒度与模型</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="rs-input"
                  value={extractGranularity}
                  onChange={(e) => setExtractGranularity(e.target.value as 'concise' | 'detailed')}
                  style={{ width: 112 }}
                >
                  <option value="concise">精要骨架</option>
                  <option value="detailed">详尽论据</option>
                </select>
                <select
                  className="rs-input"
                  value={serializeRouteKey(ui.mindMapModelOverride)}
                  onChange={(e) => {
                    const route = parseRouteKey(e.target.value)
                    void rsApi.updateConfig({ mindMapModelOverride: route }).then((res) => {
                      uiStore.syncRuntimeConfig(res.config.tts, res.config.ttsRate, res.config.quickTemplates, null, {
                        mindMapModelOverride: res.config.mindMapModelOverride,
                      })
                    })
                  }}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <option value="">跟随 DSH 默认模型</option>
                  {ui.dshModels.map((m) => {
                    const k = `${m.provider}::${m.model}`
                    return (
                      <option key={k} value={k}>
                        {m.providerName} · {m.modelName}
                      </option>
                    )
                  })}
                </select>
              </div>
            </div>
          </div>

          {extractScopeMode === 'chapters' && epubChapters.length > 0 && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
                maxHeight: 132,
                overflowY: 'auto',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
              }}
            >
              {epubChapters.map((ch) => {
                const checked = selectedChapters.includes(ch.index)
                return (
                  <label
                    key={ch.index}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '3px 8px',
                      borderRadius: 999,
                      border: checked ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: checked ? 'var(--rs-accent-soft)' : 'var(--rs-surface)',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedChapters((prev) =>
                          prev.includes(ch.index) ? prev.filter((x) => x !== ch.index) : [...prev, ch.index],
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{ch.title || `第 ${ch.index + 1} 章`}</span>
                  </label>
                )
              })}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoGroupFrames}
                  onChange={(e) => setAutoGroupFrames(e.target.checked)}
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>为每个一级章节/主题自动添加彩色外框分组</span>
              </label>

              {activeMap && (
                <div className="rs-segmented" style={{ padding: 2 }}>
                  {(
                    [
                      ['new-map', 'plus', '生成为新导图'],
                      ['append-current', 'gitMerge', `并入《${activeMap.title.slice(0, 10)}》`],
                    ] as const
                  ).map(([md, ic, lb]) => (
                    <button
                      key={md}
                      type="button"
                      className="rs-segmented-item"
                      data-active={extractMountMode === md ? 'true' : 'false'}
                      aria-label={lb}
                      title={lb}
                      onClick={() => setExtractMountMode(md)}
                      style={{ fontSize: 11, padding: '2px 8px' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={autoGenerating}
              aria-label="立即提炼生成导图"
              title="开始调用 DSH 模型提炼思维导图"
              onClick={() => void handleAutoGenerateFromBook()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sparkles"
                label={autoGenerating ? '正在提炼结构…' : '立即开始提炼'}
                size={12.5}
              />
            </button>
          </div>
        </div>
      )}

      {/* AI Co-Reasoning Writeback Drawer (#18) */}
      {writebackOpen && activeMap && (
        <div
          className="rs-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            border: '1.5px solid var(--rs-accent)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>
              将 AI 协同推演结果回写至《{activeMap.title}》（支持粘贴 Mermaid mindmap 或 Markdown 缩进列表）
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭回写面板"
              title="收起"
              onClick={() => setWritebackOpen(false)}
              style={{ padding: '2px 6px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>
          <textarea
            rows={4}
            className="rs-input"
            value={writebackDraft}
            onChange={(e) => setWritebackDraft(e.target.value)}
            placeholder={`粘贴 AI 回复的 Mermaid mindmap 或层级列表，例如：\n- 核心反例与边界\n  - 适用前提条件\n  - 极端场景失效分析`}
            style={{ fontFamily: 'var(--rs-font-mono)', fontSize: 12 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['append', 'gitMerge', '追加为新分支（保留原节点）'],
                  ['replace', 'refresh', '替换当前整图分支'],
                ] as const
              ).map(([m, ic, lb]) => (
                <button
                  key={m}
                  type="button"
                  className="rs-segmented-item"
                  data-active={writebackMode === m ? 'true' : 'false'}
                  aria-label={lb}
                  title={lb}
                  onClick={() => setWritebackMode(m)}
                  style={{ fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={!writebackDraft.trim()}
              aria-label="确认应用到导图画布"
              title="解析并写入当前导图画布"
              onClick={() => void handleApplyAiWriteback()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="应用到导图画布" size={12} />
            </button>
          </div>
        </div>
      )}

      {mermaidPreview && (
        <pre
          className="rs-card"
          style={{ margin: 0, fontSize: 12, fontFamily: 'var(--rs-font-mono)', overflowX: 'auto' }}
        >
          {mermaidPreview}
        </pre>
      )}

      {showGallery ? (
        <MindMapGalleryGrid
          maps={maps}
          archives={archives}
          activeMapId={activeMap?.id}
          canDeleteInDsh={canDeleteInDsh}
          uiStore={uiStore}
          onSelectMindMap={(doc) => {
            setConfirmDeleteMap(false)
            uiStore.selectMindMapInPlace(doc.id)
            setShowGallery(false)
          }}
          onReload={async () => {
            await loadMaps()
            await onReloadOverview()
          }}
        />
      ) : activeMap ? (
        <MindMapCanvas
          doc={activeMap}
          uiStore={uiStore}
          focusedNodeId={ui.focusedMindNodeId}
          onInsertToComposer={onInsertToComposer}
          onCollaborateSubtree={(subNode) => {
            onInsertToComposer({
              id: `mind-sub:${activeMap.id}:${subNode.id}`,
              label: `导图分支 · ${subNode.text.slice(0, 12)}`,
              serializedBlock: `<readingspace-mindmap-subtree mapId="${activeMap.id}" nodeId="${subNode.id}" mapTitle="${activeMap.title}">\n\`\`\`mermaid\n${serializeSubtreeMermaid(subNode)}\n\`\`\`\n</readingspace-mindmap-subtree>\n请围绕《${activeMap.title}》中的「${subNode.text}」这一局部子分支帮我深入拆解下级论点、补充反例或完善结构。\n（提示：推演定稿后请优先调用 rs_propose_mindmap 传入 targetMindMapId="${activeMap.id}"、targetParentNodeId="${subNode.id}"、suggestedMode="append" 生成三模式授权写回卡片，方便我一键授权直接写回该导图分支，无需手工复制粘贴）`,
            })
          }}
          onChangeDoc={async (nextDoc) => {
            const saved = await rsApi.saveMindMap(nextDoc)
            setActiveMap(saved.mindMap)
            setMaps((prev) => prev.map((m) => (m.id === saved.mindMap.id ? saved.mindMap : m)))
            uiStore.notifyMindMapMutated(saved.mindMap.id)
            await onReloadOverview()
          }}
        />
      ) : (
        <div className="rs-card" style={{ color: 'var(--rs-ink-3)' }}>
          暂无思维导图，点击上方「新建」或「AI 从文献提炼导图」开启结构化梳理想法。
        </div>
      )}
    </div>
  )
}

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; label: string; icon: RsIconName }> = [
  { id: 'appearance', label: '外观与导航', icon: 'palette' },
  { id: 'reading', label: '阅读与卡片', icon: 'highlights' },
  { id: 'ai', label: 'AI 模型与提示词', icon: 'cpu' },
  { id: 'tts', label: 'Edge TTS 与语音', icon: 'audio' },
  { id: 'storage', label: '存储与备份', icon: 'folder' },
  { id: 'connectors', label: '生态连接器', icon: 'link' },
  { id: 'about', label: '关于与联系', icon: 'info' },
]

export function SettingsSpaceView({
  overview,
  config,
  onConfigSaved,
  uiStore,
  onReloadOverview,
}: SpaceCommonProps & {
  config: ReadingSpacePluginConfig | null
  onConfigSaved: (cfg: ReadingSpacePluginConfig) => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)
  const [activeTab, setActiveTab] = useState<SettingsTabId>('appearance')
  const [focusedSection, setFocusedSection] = useState<string | null>(null)
  const settingsRoot = useRef<HTMLDivElement>(null)
  const configLoaded = config !== null

  // Honor cross-space deep links (#33: jump directly to TTS cloud section or Connectors Dida card!)
  useEffect(() => {
    const tgt = ui.settingsTarget
    if (!tgt) return
    setActiveTab(tgt.tab)
    if (tgt.ttsSubTab) setTtsViewTab(tgt.ttsSubTab)
    if (tgt.focusSection) {
      setFocusedSection(tgt.focusSection)
      const timer = setTimeout(() => {
        const el = settingsRoot.current?.querySelector<HTMLElement>(`[data-rs-settings-section="${tgt.focusSection}"]`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 90)
      const clearTimer = setTimeout(() => setFocusedSection(null), 2600)
      return () => {
        clearTimeout(timer)
        clearTimeout(clearTimer)
      }
    }
    return undefined
  }, [ui.settingsTarget?.seq, configLoaded])

  const [standalonePath, setStandalonePath] = useState(config?.standaloneLibraryPath || '')
  const [paletteDraft, setPaletteDraft] = useState<HighlightPaletteItem[]>(
    config?.highlightPalette?.length
      ? config.highlightPalette
      : ui.highlightPalette?.length
        ? ui.highlightPalette
        : DEFAULT_HIGHLIGHT_PALETTE,
  )
  const [addingCustomColor, setAddingCustomColor] = useState(false)
  const [newColorHex, setNewColorHex] = useState('#0d9488')
  const [newColorLabel, setNewColorLabel] = useState('金句摘抄')
  const [discoveredVaults, setDiscoveredVaults] = useState<DiscoveredVault[]>([])
  const [obsPathInput, setObsPathInput] = useState(config?.integrations.obsidianVaultPath || '')
  const [syncing, setSyncing] = useState(false)
  const [confirmPurgeObsidian, setConfirmPurgeObsidian] = useState(false)
  const [purgingObsidian, setPurgingObsidian] = useState(false)

  // Opt-in Generic Dida365 / TickTick Connector State
  const [didaServerDraft, setDidaServerDraft] = useState<DidaServerRegion>(
    config?.integrations?.didaServer || 'dida365',
  )
  const [didaTokenDraft, setDidaTokenDraft] = useState(config?.integrations?.didaAccessToken || '')
  const [didaProjectIdDraft, setDidaProjectIdDraft] = useState(config?.integrations?.didaProjectId || '')
  const [didaProjects, setDidaProjects] = useState<Array<{ id: string; name: string }>>([])
  const [loadingDidaProjects, setLoadingDidaProjects] = useState(false)
  const [pullingDidaStatus, setPullingDidaStatus] = useState(false)

  // TTS Tab & Cloud AI Voice Form State
  const activeSavedTtsProvider: TtsProviderKind =
    config?.tts?.provider ?? ui.ttsConfig?.provider ?? 'edge'
  const [ttsViewTab, setTtsViewTab] = useState<TtsProviderKind>(activeSavedTtsProvider)
  const [httpsPreset, setHttpsPreset] = useState<TtsCloudPresetId>(config?.tts?.httpsPreset || 'azure')
  const [httpsEndpoint, setHttpsEndpoint] = useState(config?.tts?.httpsEndpoint || '')
  const [httpsApiKey, setHttpsApiKey] = useState(config?.tts?.httpsApiKey || '')
  const [httpsModel, setHttpsModel] = useState(config?.tts?.httpsModel || 'azure-neural')
  const [httpsVoice, setHttpsVoice] = useState(config?.tts?.httpsVoice || 'zh-CN-XiaoxiaoNeural')

  // Quick Query Template Inline Editor State
  const [editingTplId, setEditingTplId] = useState<string | null>(null)
  const [orderingTemplates, setOrderingTemplates] = useState(false)
  const [editTplLabel, setEditTplLabel] = useState('')
  const [editTplShortLabel, setEditTplShortLabel] = useState('')
  const [editTplEngine, setEditTplEngine] = useState<QuickQueryEngineMode>('fast-llm')
  const [editTplPrompt, setEditTplPrompt] = useState('')

  const [newTplLabel, setNewTplLabel] = useState('')
  const [newTplEngine, setNewTplEngine] = useState<QuickQueryEngineMode>('fast-llm')
  const [newTplPrompt, setNewTplPrompt] = useState('')

  // Global AI Prompts & Quote Follow-Up Prefix Draft State
  const [quotePrefixDraft, setQuotePrefixDraft] = useState(
    config?.aiPrompts?.quoteFollowUpPrefix ?? ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：',
  )
  const [mindAutoPrompt, setMindAutoPrompt] = useState(
    config?.aiPrompts?.mindMapAutoGenPrompt || CLIENT_DEFAULT_AI_PROMPTS.mindMapAutoGenPrompt,
  )
  const [reviewQuizPrompt, setReviewQuizPrompt] = useState(
    config?.aiPrompts?.reviewQuizPrompt || CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt,
  )
  const [mindCollabPrompt, setMindCollabPrompt] = useState(
    config?.aiPrompts?.mindMapCollabPrompt || CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt,
  )

  // Storage Backup Export & Restore State
  const [exportingZip, setExportingZip] = useState(false)
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge')
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null)
  const [importingBackup, setImportingBackup] = useState(false)
  const [confirmReplaceReady, setConfirmReplaceReady] = useState(false)

  const importedObsidianCount = overview?.importedObsidianHighlights ?? 0
  const isStandalone = overview?.isStandaloneMode !== false

  useEffect(() => {
    if (config) {
      setStandalonePath(config.standaloneLibraryPath || '')
      if (config.highlightPalette?.length) {
        setPaletteDraft(config.highlightPalette)
      }
      setObsPathInput(config.integrations?.obsidianVaultPath || '')
      setDidaServerDraft(config.integrations?.didaServer || 'dida365')
      setDidaTokenDraft(config.integrations?.didaAccessToken || '')
      setDidaProjectIdDraft(config.integrations?.didaProjectId || '')
      setTtsViewTab(config.tts?.provider || 'edge')
      setHttpsPreset(config.tts?.httpsPreset || 'azure')
      setHttpsEndpoint(config.tts?.httpsEndpoint || '')
      setHttpsApiKey(config.tts?.httpsApiKey || '')
      setHttpsModel(config.tts?.httpsModel || 'azure-neural')
      setHttpsVoice(config.tts?.httpsVoice || 'zh-CN-XiaoxiaoNeural')
      if (config.aiPrompts) {
        setQuotePrefixDraft(config.aiPrompts.quoteFollowUpPrefix ?? '追问：')
        setMindAutoPrompt(config.aiPrompts.mindMapAutoGenPrompt)
        setReviewQuizPrompt(config.aiPrompts.reviewQuizPrompt)
        setMindCollabPrompt(config.aiPrompts.mindMapCollabPrompt)
      }
    }
  }, [config])

  // Lightly poll Edge TTS service status while user is viewing the TTS tab
  useEffect(() => {
    if (activeTab !== 'tts' || ttsViewTab !== 'edge') return undefined
    void uiStore.refreshEdgeCompanionStatus(true)
    const timer = setInterval(() => {
      void uiStore.refreshEdgeCompanionStatus(false)
    }, 2500)
    return () => clearInterval(timer)
  }, [activeTab, ttsViewTab, uiStore])

  const canConnectEdge = canUseLocalEdgeCompanion()
  const namedMode = ui.buttonDisplayMode === 'text' ? 'text' : 'both'

  const hasNativeEdgeInCurrentWindow = (() => {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
      return (window.speechSynthesis.getVoices?.() ?? []).some((v) =>
        /online\s*\(natural\)/i.test(`${v.name} ${v.voiceURI}`),
      )
    } catch {
      return false
    }
  })()

  const patchConfig = async (patch: Parameters<typeof rsApi.updateConfig>[0], toast?: string) => {
    const res = await rsApi.updateConfig(patch)
    onConfigSaved(res.config)
    if (patch.chatIntegration) uiStore.setChatIntegration(normalizeChatIntegration(res.config.chatIntegration))
    if (patch.chatPrompts) uiStore.bumpRefresh()
    uiStore.setButtonDisplayMode(res.config.buttonDisplayMode)
    uiStore.setSelectionToolbarRows(res.config.selectionToolbarRows)
    uiStore.setColorLabels(res.config.colorLabels)
    if (res.config.highlightPalette?.length) {
      uiStore.setHighlightPalette(res.config.highlightPalette)
    }
    uiStore.syncRuntimeConfig(
      res.config.tts,
      res.config.ttsRate,
      res.config.quickTemplates,
      null,
      {
        quickQueryUnifiedModel: Boolean(res.config.quickQueryUnifiedModel),
        quickQueryModelOverride: res.config.quickQueryModelOverride,
        mindMapModelOverride: res.config.mindMapModelOverride,
        aiPrompts: res.config.aiPrompts,
        audioQueueAutoContinue: Boolean(res.config.audioQueueAutoContinue),
        didaEnabled: Boolean(res.config.integrations?.didaEnabled),
        didaAutoSync: Boolean(res.config.integrations?.didaAutoSync),
        didaSyncUpdates: res.config.integrations?.didaSyncUpdates !== false,
        didaSyncDelete: Boolean(res.config.integrations?.didaSyncDelete),
        navTabOrder: res.config.navTabOrder,
        hiddenNavTabs: res.config.hiddenNavTabs,
        toolbarHiddenItems: res.config.toolbarHiddenItems,
        defaultMindCardStyle: res.config.defaultMindCardStyle,
        uiSkin: res.config.uiSkin,
        heatmapPalette: res.config.heatmapPalette,
      },
    )
    if (toast) uiStore.showToast(toast)
    await onReloadOverview()
  }

  const handleSelectSkin = (uiSkin: RsSkinId, skinName: string) => {
    const nextTheme = uiStore.setUiSkin(uiSkin, true)
    const matchedThemeMeta = RS_THEME_DEFINITIONS.find((t) => t.id === nextTheme)
    void patchConfig(
      { uiSkin, theme: nextTheme },
      `界面皮肤已切换为「${skinName}」（搭配 ${matchedThemeMeta?.name || nextTheme} 色盘，可在下方自由混搭任意色盘）`,
    )
  }

  const handleSelectTheme = (theme: RsThemeId, name: string) => {
    uiStore.setTheme(theme)
    void patchConfig({ theme }, `主题色盘已切换为「${name}」`)
  }

  const handleSelectColorMode = (colorMode: RsColorMode, label: string) => {
    uiStore.setColorMode(colorMode)
    void patchConfig({ colorMode }, `明暗模式已设为：${label}`)
  }

  const handleSelectCloudPreset = (presetId: TtsCloudPresetId) => {
    setHttpsPreset(presetId)
    const found = CLIENT_TTS_CLOUD_PRESETS.find((p) => p.id === presetId)
    if (found && presetId !== 'custom') {
      setHttpsEndpoint(found.defaultEndpoint)
      setHttpsModel(found.defaultModel)
      setHttpsVoice(found.defaultVoice)
    }
  }

  const effectiveTemplates: QuickQueryTemplate[] =
    Array.isArray(config?.quickTemplates) && config.quickTemplates.length > 0
      ? config.quickTemplates
      : Array.isArray(ui.quickTemplates) && ui.quickTemplates.length > 0
        ? ui.quickTemplates
        : CLIENT_DEFAULT_QUICK_TEMPLATES

  const getTemplateOrder = useListReorder(
    [effectiveTemplates.filter((item) => !item.hiddenInCapsule && item.id !== 'card-explain').map((item) => item.id)],
    async (from, to) => {
      const next = moveListItem(
        effectiveTemplates,
        effectiveTemplates.findIndex((item) => item.id === from),
        effectiveTemplates.findIndex((item) => item.id === to),
      )
      if (next === effectiveTemplates) return
      setOrderingTemplates(true)
      try {
        await patchConfig({ quickTemplates: next }, '已更新速查模板顺序')
      } catch (error) {
        uiStore.showToast(error instanceof Error ? error.message : String(error))
      } finally {
        setOrderingTemplates(false)
      }
    },
    orderingTemplates || editingTplId !== null,
  )
  const getPaletteOrder = useListReorder([paletteDraft.map((item) => item.id)], (from, to) => {
    setPaletteDraft((palette) => moveListItem(
      palette,
      palette.findIndex((item) => item.id === from),
      palette.findIndex((item) => item.id === to),
    ))
  })

  const startEditingTemplate = (tpl: QuickQueryTemplate) => {
    if (editingTplId === tpl.id) {
      setEditingTplId(null)
      return
    }
    setEditingTplId(tpl.id)
    setEditTplLabel(tpl.label)
    setEditTplShortLabel(tpl.shortLabel || tpl.label.slice(0, 4))
    setEditTplEngine(tpl.engine)
    setEditTplPrompt(tpl.prompt)
  }

  const handleSaveEditedTemplate = async () => {
    if (!editingTplId || !editTplLabel.trim() || !editTplPrompt.trim()) return
    const updatedList = effectiveTemplates.map((t) =>
      t.id === editingTplId
        ? {
            ...t,
            label: editTplLabel.trim(),
            shortLabel: editTplShortLabel.trim() || editTplLabel.trim().slice(0, 4),
            engine: editTplEngine,
            prompt: editTplPrompt,
          }
        : t,
    )
    setEditingTplId(null)
    await patchConfig({ quickTemplates: updatedList }, '已保存速查子功能提示词设置')
  }

  const handleTemplateInlineModelChange = async (tpl: QuickQueryTemplate, rawKey: string) => {
    const nextRoute = parseRouteKey(rawKey)
    const updatedList = effectiveTemplates.map((t) =>
      t.id === tpl.id ? { ...t, modelOverride: nextRoute } : t,
    )
    await patchConfig(
      { quickTemplates: updatedList },
      nextRoute
        ? `已将「${tpl.label}」独立模型设为 ${nextRoute.model}`
        : `「${tpl.label}」已恢复跟随 AI 速查总默认模型`,
    )
  }

  const handleAddPaletteColor = async () => {
    const cleanHex = newColorHex.trim().toLowerCase()
    if (!/^#[0-9a-f]{6}$/.test(cleanHex)) {
      uiStore.showToast('请选择有效的 6 位十六进制颜色')
      return
    }
    if (paletteDraft.length >= 12) {
      uiStore.showToast('色板最多支持 12 种高亮颜色')
      return
    }
    const id = `c-${cleanHex}` as HighlightColor
    if (paletteDraft.some((p) => p.id === id)) {
      uiStore.showToast('该颜色已在当前色板中')
      return
    }
    const nextPalette: HighlightPaletteItem[] = [
      ...paletteDraft,
      {
        id,
        label: newColorLabel.trim() || '自定义标注',
        hex: cleanHex,
        builtin: false,
      },
    ]
    setPaletteDraft(nextPalette)
    setAddingCustomColor(false)
    await patchConfig({ highlightPalette: nextPalette }, `已新增高亮颜色：「${newColorLabel.trim() || '自定义标注'}」`)
  }

  const handleRemovePaletteColor = async (id: HighlightColor) => {
    const nextPalette = paletteDraft.filter((p) => p.id !== id)
    setPaletteDraft(nextPalette)
    await patchConfig({ highlightPalette: nextPalette }, '已从工具栏移除该自定义色（历史已标注卡片仍保留原色显示）')
  }

  const handleCopyCompanionUrl = async () => {
    const st = (await uiStore.refreshEdgeCompanionStatus(true)) ?? ui.edgeCompanion
    if (!st?.companionUrl) {
      uiStore.showToast('获取 Edge TTS 服务地址失败')
      return
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(st.companionUrl)
      uiStore.showToast('已复制 Edge TTS 语音服务地址，请粘贴到 Microsoft Edge 浏览器打开并点击连接')
    }
  }

  const handleResetBuiltinTemplates = async () => {
    const customOnly = effectiveTemplates.filter((t) => !t.builtin)
    const restored = [
      ...CLIENT_DEFAULT_QUICK_TEMPLATES.map((t) => ({ ...t })),
      ...customOnly,
    ]
    setEditingTplId(null)
    await patchConfig({ quickTemplates: restored }, '已恢复全部内置速查模板默认设置')
  }

  const handleAddCustomTemplate = async () => {
    if (!newTplLabel.trim() || !newTplPrompt.trim()) return
    const added: QuickQueryTemplate = {
      id: `tpl-custom-${Date.now().toString(36)}`,
      label: newTplLabel.trim(),
      shortLabel: newTplLabel.trim().slice(0, 6),
      icon: 'sparkles',
      engine: newTplEngine,
      builtin: false,
      enabled: true,
      prompt: newTplPrompt.trim(),
    }
    await patchConfig({ quickTemplates: [...effectiveTemplates, added] }, `已新增速查微模板：「${added.label}」`)
    setNewTplLabel('')
    setNewTplPrompt('')
  }

  const handleToggleTemplate = async (id: string) => {
    const list = effectiveTemplates.map((t) =>
      t.id === id ? { ...t, enabled: !t.enabled } : t,
    )
    await patchConfig({ quickTemplates: list })
  }

  const handleDeleteTemplate = async (id: string) => {
    const list = effectiveTemplates.filter((t) => t.id !== id)
    if (editingTplId === id) setEditingTplId(null)
    await patchConfig({ quickTemplates: list }, '已删除自定义微模板')
  }

  const handleSaveGlobalAiPrompts = async () => {
    const nextPrompts: AiPromptsConfig = {
      mindMapAutoGenPrompt: mindAutoPrompt.trim() || CLIENT_DEFAULT_AI_PROMPTS.mindMapAutoGenPrompt,
      reviewQuizPrompt: reviewQuizPrompt.trim() || CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt,
      mindMapCollabPrompt: mindCollabPrompt.trim() || CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt,
      quoteFollowUpPrefix: quotePrefixDraft,
    }
    await patchConfig({ aiPrompts: nextPrompts }, '已保存引用引导语与全局提示词设置')
  }

  const handleResetGlobalAiPrompts = async () => {
    setQuotePrefixDraft('追问：')
    setMindAutoPrompt(CLIENT_DEFAULT_AI_PROMPTS.mindMapAutoGenPrompt)
    setReviewQuizPrompt(CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt)
    setMindCollabPrompt(CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt)
    await patchConfig({ aiPrompts: { ...CLIENT_DEFAULT_AI_PROMPTS } }, '已恢复默认引用引导语与提示词')
  }

  const handleToggleObsidian = async (enabled: boolean) => {
    setConfirmPurgeObsidian(false)
    const disableToast =
      importedObsidianCount > 0
        ? `已关闭外部 Obsidian 连接；下方可按需删除此前已导入 DSH 的 ${importedObsidianCount} 条内容`
        : '已关闭外部 Obsidian 连接，恢复纯独立模式'
    await patchConfig(
      { integrations: { obsidianEnabled: enabled } },
      enabled ? '已开启 Obsidian 连接器配置' : disableToast,
    )
    if (enabled) {
      const scanned = await rsApi.scanObsidianVaults()
      setDiscoveredVaults(scanned.vaults)
    } else {
      setDiscoveredVaults([])
    }
  }

  const handlePurgeObsidianImports = async () => {
    setPurgingObsidian(true)
    try {
      const res = await rsApi.purgeObsidianImports()
      setConfirmPurgeObsidian(false)
      uiStore.bumpRefresh()
      await onReloadOverview()
      uiStore.showToast(
        res.removedHighlights > 0
          ? `已从 DSH 独立空间删除 ${res.removedHighlights} 条 Obsidian 导入内容（原 Obsidian 库不受影响）`
          : '当前 DSH 独立空间内没有待清理的 Obsidian 导入内容',
      )
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setPurgingObsidian(false)
    }
  }

  const handleScanVaults = async () => {
    const scanned = await rsApi.scanObsidianVaults()
    setDiscoveredVaults(scanned.vaults)
    uiStore.showToast(`扫描完成，发现 ${scanned.vaults.length} 个本地库`)
  }

  const handleRunModeBSync = async (direction: 'import' | 'export' | 'both') => {
    if (!obsPathInput.trim()) {
      uiStore.showToast('请先选择或输入目标 Obsidian 库路径')
      return
    }
    setSyncing(true)
    try {
      await patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } })
      const res = await rsApi.syncObsidianVault(obsPathInput.trim(), direction)
      uiStore.showToast(`同步完成：导入 ${res.importedHighlights} 张卡片 · 导出 ${res.exportedHighlights} 张卡片`)
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncing(false)
    }
  }

  const handleFetchDidaProjects = async () => {
    if (!didaTokenDraft.trim()) {
      uiStore.showToast('请先填写你的滴答清单 / TickTick OpenAPI Access Token')
      return
    }
    setLoadingDidaProjects(true)
    try {
      const res = await rsApi.didaListProjects({
        didaServer: didaServerDraft,
        didaAccessToken: didaTokenDraft.trim(),
      })
      setDidaProjects(res.projects)
      uiStore.showToast(`成功读取 ${res.projects.length} 个清单项目`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingDidaProjects(false)
    }
  }

  const handleDownloadFullBackup = async () => {
    const bundle = await rsApi.exportBackup()
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `readingspace-snapshot-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast('已导出全量 JSON 数据快照（无条数截断）')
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
      uiStore.showToast('已导出完整知识库备份包 (.zip，含全部 PDF / EPUB / Markdown 原件与封面)')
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
      const res = lower.endsWith('.zip')
        ? await rsApi.uploadBackupZip(pendingRestoreFile, restoreMode)
        : await rsApi.importBackupJson(
            JSON.parse(await pendingRestoreFile.text()) as Record<string, unknown>,
            restoreMode,
          )
      setPendingRestoreFile(null)
      setConfirmReplaceReady(false)
      uiStore.bumpRefresh()
      await onReloadOverview()
      uiStore.showToast(
        `备份恢复完成（${res.result.mode === 'replace' ? '覆盖恢复' : '合并导入'}）：文献 ${res.result.counts.archives} 篇（原件 ${res.result.restoredFiles} 个）· 卡片 ${res.result.counts.highlights} 张 · 导图 ${res.result.counts.mindMaps} 张`,
      )
    } catch (err) {
      uiStore.showToast(`导入备份失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setImportingBackup(false)
    }
  }

  const integrations = config?.integrations
  const voiceList =
    Array.isArray(ui.ttsVoices) && ui.ttsVoices.length > 0
      ? ui.ttsVoices
      : CLIENT_DEFAULT_TTS_VOICES
  const activePresetMeta =
    CLIENT_TTS_CLOUD_PRESETS.find((p) => p.id === httpsPreset) ?? CLIENT_TTS_CLOUD_PRESETS[0]
  const unifiedQuickModel = Boolean(config?.quickQueryUnifiedModel ?? ui.quickQueryUnifiedModel)
  const autoContinueQueue = Boolean(config?.audioQueueAutoContinue ?? ui.audioQueueAutoContinue)
  const defaultModelHint = ui.dshDefaultRoute
    ? `跟随 DSH 当前默认模型 (${ui.dshDefaultRoute.provider}/${ui.dshDefaultRoute.model})`
    : '跟随 DSH 当前默认模型'

  return (
    <div ref={settingsRoot} style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 900 }}>
      {/* Obsidian-Inspired 7-Tab Horizontal Settings Header (Zero Endless Vertical Scrolling!) */}
      <div className="rs-settings-tabs" role="tablist" aria-label="ReadingSpace 设置分类">
        {SETTINGS_TABS.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={tab.label}
              title={tab.label}
              className="rs-settings-tab"
              data-active={active ? 'true' : 'false'}
              onClick={() => setActiveTab(tab.id)}
            >
              <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={tab.icon} label={tab.label} size={13.5} />
            </button>
          )
        })}
      </div>

      {/* ── Tab 1: 外观与导航 (`appearance`) ── */}
      {activeTab === 'appearance' && (
        <section className="rs-card rs-section-card" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          {config && <ChatAliasSettings config={config} uiStore={uiStore} save={patchConfig} />}
          <RsCardHeader
            uiStore={uiStore}
            icon="palette"
            watermark="palette"
            title="界面皮肤、主题色盘与导航定制"
            actions={
              <div className="rs-segmented">
                {(
                  [
                    ['auto', 'monitor', '跟随宿主'],
                    ['light', 'sun', '始终浅色'],
                    ['dark', 'moon', '始终深色'],
                  ] as const
                ).map(([m, ic, label]) => (
                  <button
                    key={m}
                    type="button"
                    className="rs-segmented-item"
                    data-active={ui.colorMode === m ? 'true' : 'false'}
                    aria-label={label}
                    title={`明暗模式：${label}`}
                    onClick={() => handleSelectColorMode(m, label)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={12} />
                  </button>
                ))}
              </div>
            }
          />

          <div className="rs-card-body" style={{ gap: 15 }}>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: -4 }}>
            采用「整体 UI 皮肤架构 × 通用主题色盘」双层自由解耦设计：切换皮肤将重塑全局导航、卡片构造、统计舱与交互形态，所有色盘跨皮肤互通
          </div>

          {/* Layer 1: 3 Distinct Structural UI Skins (#34 Plan A) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 650 }}>1. 界面皮肤（3 套独立整体 UI 设计）</span>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                当前皮肤：{RS_SKIN_DEFINITIONS.find((s) => s.id === ui.uiSkin)?.name || '书斋原典'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {RS_SKIN_DEFINITIONS.map((sk) => {
                const active = ui.uiSkin === sk.id
                const activePaletteMeta =
                  RS_THEME_DEFINITIONS.find((t) => t.id === (active ? ui.theme : sk.defaultTheme)) ??
                  RS_THEME_DEFINITIONS[0]
                return (
                  <button
                    key={sk.id}
                    type="button"
                    data-testid={`settings-skin-card-${sk.id}`}
                    aria-label={`选择界面皮肤：${sk.name}`}
                    title={`${sk.name} · ${sk.tagline}`}
                    onClick={() => handleSelectSkin(sk.id, sk.name)}
                    style={{
                      padding: 12,
                      borderRadius: 'var(--rs-radius-card)',
                      border: active ? '2px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: active ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                      color: 'var(--rs-ink-1)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 9,
                    }}
                  >
                    {ui.buttonDisplayMode !== 'text' && (
                      <RsSkinMiniPreview
                        skinId={sk.id}
                        palette={activePaletteMeta}
                        isDark={resolvedScheme === 'dark'}
                      />
                    )}
                    {ui.buttonDisplayMode !== 'icon' && (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 650, fontSize: 13.5 }}>
                            {sk.name}
                            <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--rs-ink-3)', marginLeft: 6 }}>
                              {sk.enName}
                            </span>
                          </span>
                          {active && ui.buttonDisplayMode !== 'text' && (
                            <SpaceIcon uiStore={uiStore} name="check" size={13.5} style={{ color: 'var(--rs-accent)' }} />
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', marginTop: 3, lineHeight: 1.45 }}>
                          {sk.tagline}
                        </div>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Layer 2: 7 Cross-Skin Universal Color Palettes (#34 Plan A) */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 650 }}>2. 主题色盘（7 款配色 · 任意皮肤可自由混搭）</span>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                当前色盘：{RS_THEME_DEFINITIONS.find((t) => t.id === ui.theme)?.name || '纸墨编年'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 9 }}>
              {RS_THEME_DEFINITIONS.map((t) => {
                const active = ui.theme === t.id
                const isDark = resolvedScheme === 'dark'
                const miniCanvas = isDark ? t.preview.darkCanvas : t.preview.canvas
                const miniSurface = isDark ? '#222126' : t.preview.surface
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`settings-theme-card-${t.id}`}
                    aria-label={`选择主题色盘：${t.name}`}
                    title={`${t.name} · ${t.tagline}`}
                    onClick={() => handleSelectTheme(t.id, t.name)}
                    style={{
                      padding: 10,
                      borderRadius: 'var(--rs-radius-card)',
                      border: active ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: active ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                      color: 'var(--rs-ink-1)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    {ui.buttonDisplayMode !== 'text' && (
                      <div
                        style={{
                          height: 44,
                          borderRadius: 7,
                          background: miniCanvas,
                          border: '1px solid rgba(128,128,128,0.18)',
                          padding: 7,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div
                            style={{
                              width: 40,
                              height: 9,
                              borderRadius: 3,
                              background: miniSurface,
                              border: '1px solid rgba(128,128,128,0.16)',
                            }}
                          />
                          <div style={{ width: 22, height: 9, borderRadius: 3, background: t.preview.primary }} />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <span style={{ width: 13, height: 5, borderRadius: 2, background: t.preview.accent }} />
                            <span style={{ width: 9, height: 5, borderRadius: 2, background: t.preview.accent, opacity: 0.55 }} />
                            <span style={{ width: 7, height: 5, borderRadius: 2, background: t.preview.accent, opacity: 0.28 }} />
                          </div>
                          {active && ui.buttonDisplayMode === 'icon' && (
                            <SpaceIcon uiStore={uiStore} name="check" size={12} style={{ color: 'var(--rs-accent)' }} />
                          )}
                        </div>
                      </div>
                    )}

                    {ui.buttonDisplayMode !== 'icon' && (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600, fontSize: 12.5 }}>{t.name}</span>
                          {active && ui.buttonDisplayMode !== 'text' && (
                            <SpaceIcon uiStore={uiStore} name="check" size={12.5} style={{ color: 'var(--rs-accent)' }} />
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', marginTop: 2, lineHeight: 1.4 }}>{t.tagline}</div>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>界面图标风格</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>全局统一使用 Lucide 线性图标或 Emoji 图标（零混用）</div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['lucide', 'Lucide 线性图标'],
                  ['emoji', 'Emoji 表情图标'],
                ] as Array<[IconStyle, string]>
              ).map(([styleKey, label]) => {
                const active = (config?.iconStyle ?? ui.iconStyle) === styleKey
                return (
                  <button
                    key={styleKey}
                    type="button"
                    className="rs-segmented-item"
                    data-active={active ? 'true' : 'false'}
                    aria-label={label}
                    title={`切换为 ${label}`}
                    onClick={() => {
                      uiStore.setIconStyle(styleKey)
                      void patchConfig({ iconStyle: styleKey }, `图标风格已切换为：${label}`)
                    }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={styleKey} icon="highlights" label={label} size={13} />
                  </button>
                )
              })}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>操作按钮显示模式</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                普通操作按钮跟随此设置。导航、菜单及选项会保留名称，便于辨认。
              </div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['both', 'layout', '图标 + 文字'],
                  ['icon', 'eye', '仅显示图标'],
                  ['text', 'type', '仅显示文字'],
                ] as Array<[ButtonDisplayMode, RsIconName, string]>
              ).map(([m, ic, label]) => {
                const active = (config?.buttonDisplayMode ?? ui.buttonDisplayMode) === m
                return (
                  <button
                    key={m}
                    type="button"
                    className="rs-segmented-item"
                    data-active={active ? 'true' : 'false'}
                    aria-label={label}
                    title={`切换操作按钮显示模式为：${label}`}
                    onClick={() => {
                      uiStore.setButtonDisplayMode(m)
                      void patchConfig({ buttonDisplayMode: m }, `按钮显示模式已切换为：${label}`)
                    }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={12} />
                  </button>
                )
              })}
            </div>
          </div>

          <div data-rs-settings-section="selection-toolbar" style={{ paddingTop: 12, borderTop: '1px solid var(--rs-border)' }}>
            <SelectionToolbarRowsControl uiStore={uiStore} />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>默认展开形态</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>点击对话顶栏 ReadingSpace 入口时的默认打开模式</div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['workspace', 'fullscreen', '全屏主工作台'],
                  ['companion', 'sidebar', '轻量伴读侧栏'],
                ] as const
              ).map(([mode, iconName, label]) => (
                <button
                  key={mode}
                  type="button"
                  className="rs-segmented-item"
                  data-active={config?.defaultPresentation === mode ? 'true' : 'false'}
                  aria-label={label}
                  title={`默认打开形态：${label}`}
                  onClick={() => void patchConfig({ defaultPresentation: mode }, `默认形态已设为：${label}`)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={iconName} label={label} size={12.5} />
                </button>
              ))}
            </div>
          </div>

          <div
            data-rs-settings-section="minidock-corner"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>对话页「停靠角」常驻入口与默认方位</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                关闭全部小浮窗后仍在对话角落保留「停靠角」胶囊，点击可随时唤起速记板、可视画布、快捷工具等 7 大模块或切换四角方位
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="rs-segmented">
                {(
                  [
                    [true, 'pin', '常驻保留'],
                    [false, 'eyeOff', '无浮窗时隐藏'],
                  ] as const
                ).map(([persistVal, ic, lb]) => {
                  const active = (config?.persistentMiniDock ?? ui.persistentMiniDock) !== false === persistVal
                  return (
                    <button
                      key={String(persistVal)}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={lb}
                      title={lb}
                      onClick={() => {
                        uiStore.setPersistentMiniDock(persistVal, false)
                        void patchConfig(
                          { persistentMiniDock: persistVal },
                          persistVal ? '已开启对话页停靠角常驻入口' : '已设为无打开浮窗时自动隐藏停靠角',
                        )
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                    </button>
                  )
                })}
              </div>

              <div className="rs-segmented">
                {(
                  [
                    ['bottom-right', '右下角'],
                    ['top-right', '右上角'],
                    ['bottom-left', '左下角'],
                    ['top-left', '左上角'],
                  ] as Array<[import('../../core/types.ts').MiniDockChatCorner, string]>
                ).map(([cornerKey, lb]) => {
                  const active = (config?.miniDockChatCorner ?? ui.miniDockChatCorner) === cornerKey
                  return (
                    <button
                      key={cornerKey}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={`停靠方位：${lb}`}
                      title={`设置迷你浮窗默认停靠于${lb}`}
                      onClick={() => {
                        uiStore.setMiniDockChatCorner(cornerKey, false)
                        void patchConfig({ miniDockChatCorner: cornerKey }, `迷你浮窗停靠位置已设为：${lb}`)
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layout" label={lb} size={12} />
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>藏书文献默认视图与卡片版式</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                与「藏书文献」工具栏实时双向同步，支持高密度列表视图及致敬原版 Obsidian 的纵向进度柱经典卡片
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="rs-segmented">
                {(
                  [
                    ['card', 'layoutGrid', '卡片视图'],
                    ['list', 'toc', '列表视图'],
                  ] as Array<[ArchiveViewMode, RsIconName, string]>
                ).map(([vMode, ic, lb]) => {
                  const active = (config?.archiveViewMode ?? ui.archiveViewMode) === vMode
                  return (
                    <button
                      key={vMode}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={lb}
                      title={`切换藏书文献默认视图为：${lb}`}
                      onClick={() => {
                        uiStore.setArchiveViewMode(vMode, false)
                        void patchConfig({ archiveViewMode: vMode }, `藏书文献视图已切换为：${lb}`)
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                    </button>
                  )
                })}
              </div>

              <div className="rs-segmented">
                {(
                  [
                    ['gallery', 'layout', '现代画廊卡'],
                    ['classic', 'gauge', '经典进度柱卡'],
                  ] as Array<[ArchiveCardStyle, RsIconName, string]>
                ).map(([cStyle, ic, lb]) => {
                  const active = (config?.archiveCardStyle ?? ui.archiveCardStyle) === cStyle
                  return (
                    <button
                      key={cStyle}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={lb}
                      title={`切换卡片视图版式为：${lb}`}
                      onClick={() => {
                        uiStore.setArchiveCardStyle(cStyle, false)
                        void patchConfig({ archiveCardStyle: cStyle }, `藏书卡片版式已切换为：${lb}`)
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div
            data-rs-settings-section="reading-status-styles"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>阅读状态标签配色与图标定制</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  自定义藏书文献右上角「在读 / 待读 / 已读」胶囊颜色与图标（自动兼容 Lucide 线性与 Emoji 图标风格）
                </div>
              </div>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="恢复默认状态样式"
                title="恢复在读（蓝）、待读（橙）、已读（绿）默认颜色与图标"
                onClick={() => {
                  uiStore.setReadingStatusStyles(DEFAULT_READING_STATUS_STYLES, false)
                  void patchConfig(
                    { readingStatusStyles: DEFAULT_READING_STATUS_STYLES },
                    '已恢复阅读状态默认配色与图标',
                  )
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复默认状态样式" size={11.5} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(265px, 100%), 1fr))', gap: 8 }}>
              {(['reading', 'unread', 'finished'] as Array<ReadingStatus>).map((stKey) => {
                const curMap = normalizeReadingStatusStyles(config?.readingStatusStyles ?? ui.readingStatusStyles)
                const vis = resolveReadingStatusVisual(stKey, curMap)
                const applyStatusPatch = (nextColor: string, nextIcon: RsIconName) => {
                  const nextMap = {
                    ...curMap,
                    [stKey]: { color: nextColor.toUpperCase(), icon: nextIcon },
                  }
                  uiStore.setReadingStatusStyles(nextMap, false)
                  void patchConfig({ readingStatusStyles: nextMap })
                }
                return (
                  <div
                    key={stKey}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '2px 9px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          background: vis.softBg,
                          border: `1px solid ${vis.borderColor}`,
                          color: vis.color,
                        }}
                      >
                        <RsIcon name={vis.icon} mode={ui.iconStyle} size={11.5} />
                        <span>{vis.label}</span>
                      </span>

                      <label
                        title={`自由选取「${vis.label}」颜色`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--rs-ink-3)', cursor: 'pointer' }}
                      >
                        <input
                          type="color"
                          aria-label={`${vis.label}状态颜色`}
                          value={vis.color}
                          onChange={(e) => applyStatusPatch(e.target.value, vis.icon)}
                          style={{ width: 22, height: 22, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
                        />
                        <code>{vis.color}</code>
                      </label>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      {READING_STATUS_COLOR_SWATCHES.map((hex) => {
                        const activeHex = vis.color.toUpperCase() === hex.toUpperCase()
                        return (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`将${vis.label}设为 ${hex}`}
                            title={hex}
                            onClick={() => applyStatusPatch(hex, vis.icon)}
                            style={{
                              width: 15,
                              height: 15,
                              padding: 0,
                              borderRadius: '50%',
                              border: activeHex ? '2px solid var(--rs-ink-1)' : '1px solid rgba(0,0,0,0.16)',
                              background: hex,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          />
                        )
                      })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                      {READING_STATUS_ICON_OPTIONS.map((opt) => {
                        const activeIcon = vis.icon === opt.icon
                        return (
                          <button
                            key={opt.icon}
                            type="button"
                            className="rs-btn rs-btn-pill"
                            data-active={activeIcon ? 'true' : 'false'}
                            aria-label={`将${vis.label}图标设为${opt.label}`}
                            title={`${opt.label}图标`}
                            onClick={() => applyStatusPatch(vis.color, opt.icon)}
                            style={{ height: 23, padding: '0 6px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon={opt.icon}
                              label={opt.label}
                              size={11}
                            />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>导航栏与各处工具栏显隐恢复</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                各处工具栏末端均带有独立「显示/隐藏按钮」图标，顶部 Tab 支持直接拖动调序；也可在此一键恢复默认布局
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="恢复全部导航与工具栏默认显示"
              title="恢复全部导航 Tab 顺序与各处工具栏默认显示"
              onClick={() => {
                uiStore.setNavTabsConfig(CLIENT_DEFAULT_NAV_TAB_ORDER, [])
                void patchConfig(
                  {
                    navTabOrder: CLIENT_DEFAULT_NAV_TAB_ORDER,
                    hiddenNavTabs: [],
                    toolbarHiddenItems: {},
                  },
                  '已恢复全部导航 Tab 与各处工具栏默认显示',
                )
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="undo"
                label="恢复全部导航与工具栏默认显示"
                size={12}
              />
            </button>
          </div>
          </div>
        </section>
      )}

      {/* ── Tab 2: 阅读与卡片 (`reading`) ── */}
      {activeTab === 'reading' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Extensible Highlight Palette */}
          <div data-rs-settings-section="highlight-palette" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 600 }}>
                  可扩展高亮色板与语义标签（当前 {paletteDraft.length} / 12 色）
                </div>
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  拖动把手或使用上移、下移调整颜色顺序，保存后应用到划词工具栏。
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {paletteDraft.length < 12 && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={addingCustomColor ? 'true' : 'false'}
                    aria-label={addingCustomColor ? '收起取色板' : '新增颜色'}
                    title={addingCustomColor ? '收起自定义取色板' : '新增自定义高亮颜色'}
                    onClick={() => setAddingCustomColor((v) => !v)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="plus"
                      label={addingCustomColor ? '收起取色板' : '新增颜色'}
                      size={11.5}
                    />
                  </button>
                )}
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label="恢复默认色板"
                  title="恢复默认五色色板与名称"
                  onClick={() => {
                    const resetPalette = DEFAULT_HIGHLIGHT_PALETTE.map((p) => ({ ...p }))
                    setPaletteDraft(resetPalette)
                    setAddingCustomColor(false)
                    void patchConfig(
                      {
                        colorLabels: { ...CLIENT_DEFAULT_COLOR_LABELS },
                        highlightPalette: resetPalette,
                      },
                      '已恢复默认五色色板与名称',
                    )
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复默认" size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label="保存色板"
                  title="保存高亮色板顺序与语义名称"
                  onClick={() => void patchConfig({ highlightPalette: paletteDraft }, '已保存高亮色板与语义名称')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存色板" size={12} />
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(246px, 100%), 1fr))', gap: 8 }}>
              {paletteDraft.map((item) => {
                const row = getPaletteOrder(item.id)
                const reorderProps = { row, label: item.label, mode: ui.buttonDisplayMode, iconStyle: ui.iconStyle }
                return (
                  <div
                    key={item.id}
                    {...row.target}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '5px 8px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    <ReorderHandle {...reorderProps} />
                    <span
                      title={item.builtin ? '内置主题色' : item.hex}
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: '50%',
                        background: resolveSwatchDisplayColor(item.id, item.hex),
                        boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.14)',
                        flexShrink: 0,
                      }}
                    />
                    <input
                      type="text"
                      className="rs-input"
                      value={item.label}
                      onChange={(e) => {
                        const val = e.target.value
                        setPaletteDraft((prev) =>
                          prev.map((p) => p.id === item.id ? { ...p, label: val } : p),
                        )
                      }}
                      maxLength={14}
                      style={{ flex: 1, minWidth: 0, padding: '3px 6px', fontSize: 12 }}
                    />
                    <ReorderArrows {...reorderProps} />
                    {!item.builtin && (
                      <button
                        type="button"
                        aria-label={`移除自定义色 ${item.label}`}
                        title="移除此自定义颜色（已标注卡片仍保留原色）"
                        onClick={() => void handleRemovePaletteColor(item.id)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--rs-ink-3)',
                          cursor: 'pointer',
                          padding: '0 3px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          fontSize: 11,
                        }}
                      >
                        <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            {addingCustomColor && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px dashed var(--rs-accent)',
                  background: 'var(--rs-surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', fontWeight: 600 }}>精选学术色卡：</span>
                  {PRESET_CUSTOM_PALETTE_SWATCHES.map((sw) => {
                    const exists = paletteDraft.some((p) => p.id === `c-${sw.hex.toLowerCase()}`)
                    const selected = newColorHex.toLowerCase() === sw.hex.toLowerCase()
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        disabled={exists}
                        aria-label={`精选学术色：${sw.suggestedLabel}`}
                        title={sw.suggestedLabel}
                        onClick={() => {
                          setNewColorHex(sw.hex)
                          setNewColorLabel(sw.suggestedLabel)
                        }}
                        className="rs-btn rs-btn-pill"
                        data-active={selected ? 'true' : 'false'}
                        style={{ padding: '3px 8px', fontSize: 11, opacity: exists ? 0.42 : 1 }}
                      >
                        <span style={{ width: 9, height: 9, borderRadius: '50%', background: sw.hex, flexShrink: 0 }} />
                        {ui.buttonDisplayMode !== 'icon' && <span>{sw.suggestedLabel}</span>}
                      </button>
                    )
                  })}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>自由选色：</span>
                    <input
                      type="color"
                      value={newColorHex}
                      onChange={(e) => setNewColorHex(e.target.value)}
                      style={{ width: 28, height: 26, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                    <code style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>{newColorHex.toUpperCase()}</code>
                  </label>

                  <input
                    type="text"
                    className="rs-input"
                    value={newColorLabel}
                    onChange={(e) => setNewColorLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAddPaletteColor()
                    }}
                    placeholder="输入该颜色的语义名称（如：金句摘抄）"
                    maxLength={14}
                    style={{ flex: 1, minWidth: 160, fontSize: 12 }}
                  />

                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label="添加到色板"
                    title="添加该自定义颜色到色板"
                    onClick={() => void handleAddPaletteColor()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="添加到色板" size={12} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Default MindMap Card Style Selector */}
          <div
            style={{
              paddingTop: 14,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>思维导图默认节点卡片样式</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                新建导图及未单独指定样式的导图默认使用此节点样式（也可在每张导图的工具栏单独切换）
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 8 }}>
              {MIND_CARD_STYLE_OPTIONS.map((opt) => {
                const currentStyle: MindCardStyle =
                  config?.defaultMindCardStyle ?? ui.defaultMindCardStyle ?? 'classic'
                const active = currentStyle === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={`默认导图卡片样式：${opt.label}`}
                    title={`${opt.label} · ${opt.desc}`}
                    onClick={() => {
                      uiStore.setDefaultMindCardStyle(opt.id, false)
                      void patchConfig({ defaultMindCardStyle: opt.id }, `默认导图卡片样式已设为：${opt.label}`)
                    }}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      border: active ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: active ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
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
                      <span style={{ fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="mind" label={opt.label} size={13} />
                      </span>
                      {active && ui.buttonDisplayMode !== 'text' && (
                        <SpaceIcon uiStore={uiStore} name="check" size={12} style={{ color: 'var(--rs-accent)' }} />
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>{opt.desc}</div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Synapse -> QuickNote/Todo Conversion Preference (#22) */}
          <div
            style={{
              paddingTop: 14,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>速记板转为「闪念 / 阅读待办」时的默认处理</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                当在弹窗勾选「以后不再提醒」后会自动记录于此，您也可随时在此改回弹窗询问或切换默认行为
              </div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['ask', 'helpCircle', '每次弹窗询问'],
                  ['move', 'archiveRestore', '转存并移除原速记'],
                  ['keep', 'copy', '转存并保留原速记'],
                ] as const
              ).map(([modeKey, ic, lb]) => {
                const curBehavior = config?.synapseConvertBehavior ?? ui.synapseConvertBehavior ?? 'ask'
                const active = curBehavior === modeKey
                return (
                  <button
                    key={modeKey}
                    type="button"
                    className="rs-segmented-item"
                    data-active={active ? 'true' : 'false'}
                    aria-label={lb}
                    title={lb}
                    onClick={() => {
                      uiStore.setSynapseConvertBehavior(modeKey, false)
                      void patchConfig(
                        { synapseConvertBehavior: modeKey },
                        `已将速记板转存行为设为：${lb}`,
                      )
                    }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                  </button>
                )
              })}
            </div>
          </div>

          {/* Archive & Highlight Default Sort Preferences + Card Timestamp Switch (Batch 2 Module F) */}
          <div
            data-rs-settings-section="sort-and-timestamp"
            style={{
              paddingTop: 14,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>藏书文献与摘录卡片默认排序及时间显示</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                在各空间工具栏修改排序时会自动同步保存至此；在「摘录卡片」选中单本书籍时将智能切换为按「原书章节位置（升序）」排列，切回全库后恢复下方默认排序
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 10 }}>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-surface-subtle)',
                  border: '1px solid var(--rs-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600 }}>藏书文献默认排序</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select
                    className="rs-input"
                    aria-label="藏书文献默认排序维度"
                    value={config?.archiveSortBy ?? ui.archiveSortBy}
                    onChange={(e) => {
                      const nextBy = e.target.value as ArchiveSortBy
                      const curOrder: SortDirection = config?.archiveSortOrder ?? ui.archiveSortOrder
                      uiStore.setArchiveSortPrefs(nextBy, curOrder, false)
                      void patchConfig({ archiveSortBy: nextBy }, '已更新藏书文献默认排序')
                    }}
                    style={{ flex: 1, minWidth: 0, fontSize: 12 }}
                  >
                    <option value="lastRead">最近阅读（保鲜度）</option>
                    <option value="createdAt">新入库时间</option>
                    <option value="progress">阅读进度</option>
                    <option value="noteCount">笔记与卡片数</option>
                    <option value="readingTime">累计阅读时长</option>
                    <option value="title">书名排序</option>
                  </select>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="切换藏书文献默认升序或降序"
                    title="切换默认正逆序"
                    onClick={() => {
                      const curBy: ArchiveSortBy = config?.archiveSortBy ?? ui.archiveSortBy
                      const curOrder: SortDirection = config?.archiveSortOrder ?? ui.archiveSortOrder
                      const nextOrder: SortDirection = curOrder === 'asc' ? 'desc' : 'asc'
                      uiStore.setArchiveSortPrefs(curBy, nextOrder, false)
                      void patchConfig(
                        { archiveSortOrder: nextOrder },
                        `藏书默认排序方向已设为：${nextOrder === 'asc' ? '升序' : '降序'}`,
                      )
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={(config?.archiveSortOrder ?? ui.archiveSortOrder) === 'asc' ? 'arrowUp' : 'arrowDown'}
                      label={(config?.archiveSortOrder ?? ui.archiveSortOrder) === 'asc' ? '升序' : '降序'}
                      size={11.5}
                    />
                  </button>
                </div>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-surface-subtle)',
                  border: '1px solid var(--rs-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>摘录默认视图与卡片布局</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      {(
                        [
                          ['card', 'layout', '卡片'],
                          ['list', 'listOrdered', '列表'],
                        ] as Array<[ArchiveViewMode, RsIconName, string]>
                      ).map(([vMode, ic, lb]) => {
                        const curMode = config?.highlightViewMode ?? ui.highlightViewMode
                        const active = curMode === vMode
                        return (
                          <button
                            key={vMode}
                            type="button"
                            className="rs-segmented-item"
                            data-active={active ? 'true' : 'false'}
                            aria-label={`摘录视图：${lb}`}
                            title={`摘录默认视图：${lb}`}
                            onClick={() => {
                              uiStore.setHighlightViewMode(vMode, false)
                              void patchConfig({ highlightViewMode: vMode }, `摘录默认视图已设为：${lb}`)
                            }}
                            style={{ padding: '2px 8px', fontSize: 11.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                          </button>
                        )
                      })}
                    </div>

                    {(config?.highlightViewMode ?? ui.highlightViewMode) === 'card' && (
                      <div className="rs-segmented" style={{ padding: 2 }}>
                        {(
                          [
                            ['grid', 'layoutGrid', '网格'],
                            ['masonry', 'columns', '瀑布流'],
                          ] as Array<[HighlightCardLayout, RsIconName, string]>
                        ).map(([layKey, ic, lb]) => {
                          const curLay = config?.highlightCardLayout ?? ui.highlightCardLayout
                          const active = curLay === layKey
                          return (
                            <button
                              key={layKey}
                              type="button"
                              className="rs-segmented-item"
                              data-active={active ? 'true' : 'false'}
                              aria-label={`摘录卡片布局：${lb}`}
                              title={`摘录卡片布局：${lb}`}
                              onClick={() => {
                                uiStore.setHighlightCardLayout(layKey, false)
                                void patchConfig({ highlightCardLayout: layKey }, `摘录卡片布局已设为：${lb}`)
                              }}
                              style={{ padding: '2px 8px', fontSize: 11.5 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 600 }}>摘录卡片全库默认排序</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select
                    className="rs-input"
                    aria-label="摘录卡片全库默认排序维度"
                    value={config?.highlightSortBy ?? ui.highlightSortBy}
                    onChange={(e) => {
                      const nextBy = e.target.value as HighlightSortBy
                      const curOrder: SortDirection = config?.highlightSortOrder ?? ui.highlightSortOrder
                      uiStore.setHighlightSortPrefs(nextBy, curOrder, false)
                      void patchConfig({ highlightSortBy: nextBy }, '已更新摘录卡片全库默认排序')
                    }}
                    style={{ flex: 1, minWidth: 0, fontSize: 12 }}
                  >
                    <option value="updated">最近更新</option>
                    <option value="created">划线与涂鸦时间</option>
                    <option value="bookOrder">原书章节位置</option>
                    <option value="commentCount">批注数量</option>
                  </select>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="切换摘录卡片默认升序或降序"
                    title="切换默认正逆序"
                    onClick={() => {
                      const curBy: HighlightSortBy = config?.highlightSortBy ?? ui.highlightSortBy
                      const curOrder: SortDirection = config?.highlightSortOrder ?? ui.highlightSortOrder
                      const nextOrder: SortDirection = curOrder === 'asc' ? 'desc' : 'asc'
                      uiStore.setHighlightSortPrefs(curBy, nextOrder, false)
                      void patchConfig(
                        { highlightSortOrder: nextOrder },
                        `摘录默认排序方向已设为：${nextOrder === 'asc' ? '升序' : '降序'}`,
                      )
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={(config?.highlightSortOrder ?? ui.highlightSortOrder) === 'asc' ? 'arrowUp' : 'arrowDown'}
                      label={(config?.highlightSortOrder ?? ui.highlightSortOrder) === 'asc' ? '升序' : '降序'}
                      size={11.5}
                    />
                  </button>
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '9px 12px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>显示卡片时间戳（默认关闭）</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  开启后在藏书卡与摘录卡片角落展示柔和时间戳（微信读书卡片优先展示远端划线/涂鸦时间）
                </div>
              </div>
              <div className="rs-segmented">
                {(
                  [
                    [false, 'eyeOff', '隐藏时间（清爽）'],
                    [true, 'clock', '显示时间'],
                  ] as const
                ).map(([showTs, ic, lb]) => {
                  const curShow = Boolean(config?.showCardTimestamp ?? ui.showCardTimestamp)
                  const active = curShow === showTs
                  return (
                    <button
                      key={String(showTs)}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={lb}
                      title={lb}
                      onClick={() => {
                        uiStore.setShowCardTimestamp(showTs, false)
                        void patchConfig(
                          { showCardTimestamp: showTs },
                          showTs ? '已开启卡片时间戳显示' : '已隐藏卡片时间戳',
                        )
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                    </button>
                  )
                })}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '9px 12px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>卡片角落显示已有标签（默认收纳至更多）</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  默认将卡片标签管理收纳至底部「更多 → 标签」，使版面聚焦标注类型、高亮内容与批注；开启后同时在卡片底部角落轻量显示已有 #标签
                </div>
              </div>
              <div className="rs-segmented">
                {(
                  [
                    [false, 'eyeOff', '收纳至更多（清爽）'],
                    [true, 'tag', '角落显示标签'],
                  ] as const
                ).map(([showTags, ic, lb]) => {
                  const curShow = Boolean(config?.showCardTags ?? ui.showCardTags)
                  const active = curShow === showTags
                  return (
                    <button
                      key={String(showTags)}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={lb}
                      title={lb}
                      onClick={() => {
                        uiStore.setShowCardTags(showTags, false)
                        void patchConfig(
                          { showCardTags: showTags },
                          showTags ? '已开启卡片角落 #标签 轻量显示' : '已将卡片标签收纳至「更多 → 标签」',
                        )
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Tab 3: AI 模型与提示词 (`ai`) ── */}
      {activeTab === 'ai' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          {config && <ChatIntegrationSettingsView config={config} uiStore={uiStore} save={patchConfig} />}
          {config && <ChatPromptDirectorySettings config={config} uiStore={uiStore} save={patchConfig} />}
          <div data-rs-settings-section="ai-models">
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="cpu" size={15.5} />
              <span>AI 模型分配（总—分两级）与提示词中心</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              支持一键「统一使用 AI 速查模型」，也可按需为划词「快解」、页边批注卡「解释」、「快译」等子功能独立指定模型与提示词
            </div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>「AI 速查」总默认模型（统管全部速查子功能）</span>
                <select
                  className="rs-input"
                  value={serializeRouteKey(config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)}
                  onChange={(e) => {
                    const route = parseRouteKey(e.target.value)
                    void patchConfig({ quickQueryModelOverride: route }, '已更新「AI 速查」总默认模型')
                  }}
                >
                  <option value="">{defaultModelHint}</option>
                  {ui.dshModels.map((m) => {
                    const k = `${m.provider}::${m.model}`
                    return (
                      <option key={k} value={k}>
                        {m.providerName} · {m.modelName}
                      </option>
                    )
                  })}
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>「思维导图」自动生成导图默认模型</span>
                <select
                  className="rs-input"
                  value={serializeRouteKey(config?.mindMapModelOverride ?? ui.mindMapModelOverride)}
                  onChange={(e) => {
                    const route = parseRouteKey(e.target.value)
                    void patchConfig({ mindMapModelOverride: route }, '已更新「自动生成导图」默认模型')
                  }}
                >
                  <option value="">{defaultModelHint}</option>
                  {ui.dshModels.map((m) => {
                    const k = `${m.provider}::${m.model}`
                    return (
                      <option key={k} value={k}>
                        {m.providerName} · {m.modelName}
                      </option>
                    )
                  })}
                </select>
              </div>
            </div>

            <div
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--rs-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: '1 1 260px' }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>统一使用 AI 速查模型</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  开启后隐藏各子功能专属模型选择框，所有 AI 速查与批注解释统一使用上方「AI 速查总默认模型」（已配置的子功能专属模型会安全保留，关闭开关即可恢复）
                </div>
              </div>
              <div className="rs-segmented" role="group" aria-label="AI 速查模型分配">
                {([
                  [true, 'layout', '统一使用总默认模型'],
                  [false, 'sliders', '按子功能独立分配'],
                ] as const).map(([unified, icon, label]) => (
                  <button
                    key={label}
                    type="button"
                    className="rs-segmented-item"
                    data-active={unifiedQuickModel === unified ? 'true' : 'false'}
                    aria-pressed={unifiedQuickModel === unified}
                    onClick={() => {
                      if (unifiedQuickModel !== unified) {
                        void patchConfig({ quickQueryUnifiedModel: unified }, 'AI 速查模型分配已更新')
                      }
                    }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon={icon} label={label} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Quote Follow-Up Default Prefix Setting */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div style={{ flex: '1 1 220px' }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>点击「引用」默认追问引导语</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                划选对话或文章点击「引用」填入输入框时附带的默认引导文字（默认：<code>追问：</code>，留空则仅插入引用块）
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="text"
                className="rs-input"
                value={quotePrefixDraft}
                onChange={(e) => setQuotePrefixDraft(e.target.value)}
                placeholder="例如：追问：（留空则不加引导语）"
                style={{ width: 190 }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label="保存引导语"
                title="保存默认追问引导语"
                onClick={() => void handleSaveGlobalAiPrompts()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存" size={12} />
              </button>
            </div>
          </div>

          {/* Sub-Feature Templates */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  AI 速查与批注子功能提示词（划词「快解」与页边批注卡「批注解释」各自独立）
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  支持变量 <code>{'{selectedText}'}</code>、<code>{'{context}'}</code>、<code>{'{bookTitle}'}</code>、<code>{'{location}'}</code>
                </div>
              </div>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="恢复默认速查子功能"
                title="恢复全部内置速查与批注解释模板默认设置"
                onClick={() => void handleResetBuiltinTemplates()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="undo"
                  label="恢复默认速查子功能"
                  size={11.5}
                />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {effectiveTemplates.map((tpl) => {
                const isEditing = editingTplId === tpl.id
                const row = getTemplateOrder(tpl.id)
                const reorderProps = { row, label: tpl.label, mode: ui.buttonDisplayMode, iconStyle: ui.iconStyle }
                const isCardExplain = tpl.id === 'card-explain' || Boolean(tpl.hiddenInCapsule)
                const masterFallbackLabel = (config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)?.model
                  ? `跟随速查总默认 (${(config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)!.model})`
                  : `跟随速查总默认 (${ui.dshDefaultRoute?.model || 'DSH 当前模型'})`
                return (
                  <div
                    key={tpl.id}
                    {...row.target}
                    style={{
                      padding: '9px 12px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      border: isEditing ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: 'var(--rs-surface-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, gap: 7, flex: '1 1 180px' }}>
                        {!isCardExplain && <ReorderHandle {...reorderProps} />}
                        <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', minWidth: 0, flexWrap: 'wrap' }}>
                          <input
                            type="checkbox"
                            checked={tpl.enabled !== false}
                            onChange={() => void handleToggleTemplate(tpl.id)}
                            style={{ accentColor: 'var(--rs-accent)' }}
                          />
                          {tpl.icon && tpl.icon in ICON_REGISTRY ? (
                            <SpaceIcon uiStore={uiStore} name={tpl.icon as RsIconName} size={13} />
                          ) : null}
                          <span style={{ fontWeight: 600 }}>{tpl.label}</span>
                          {tpl.shortLabel && !isCardExplain && (
                            <span style={{ fontSize: 11, color: 'var(--rs-ink-2)' }}>({tpl.shortLabel})</span>
                          )}
                          <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
                            [{tpl.engine === 'dsh-agent' ? '全库关联' : '极速直查'}]
                          </span>
                          {isCardExplain && (
                            <span
                              style={{
                                fontSize: 10.5,
                                padding: '1px 7px',
                                borderRadius: 99,
                                background: 'var(--rs-accent-soft)',
                                color: 'var(--rs-accent)',
                                fontWeight: 600,
                              }}
                            >
                              阅读器页边批注卡「解释」专属（不在划词胶囊栏展示）
                            </span>
                          )}
                        </label>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {!isCardExplain && <ReorderArrows {...reorderProps} />}
                        {unifiedQuickModel ? (
                          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>统一跟随总默认模型</span>
                        ) : (
                          <select
                            className="rs-input"
                            value={serializeRouteKey(tpl.modelOverride)}
                            onChange={(e) => void handleTemplateInlineModelChange(tpl, e.target.value)}
                            style={{ maxWidth: 215, fontSize: 11.5, padding: '3px 8px' }}
                          >
                            <option value="">{masterFallbackLabel}</option>
                            {ui.dshModels.map((m) => {
                              const k = `${m.provider}::${m.model}`
                              return (
                                <option key={k} value={k}>
                                  专属 · {m.providerName} / {m.modelName}
                                </option>
                              )
                            })}
                          </select>
                        )}

                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={isEditing ? '收起提示词编辑' : '编辑提示词'}
                          title={isEditing ? '收起提示词编辑面板' : `编辑「${tpl.label}」提示词`}
                          onClick={() => startEditingTemplate(tpl)}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="pencil"
                            label={isEditing ? '收起' : '编辑提示词'}
                            size={11}
                          />
                        </button>
                        {!tpl.builtin && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="删除自定义模板"
                            title="删除该自定义微模板"
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                            style={{ padding: '3px 7px', color: 'var(--rs-danger)' }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除" size={11} />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing && (
                      <div
                        style={{
                          paddingTop: 8,
                          borderTop: '1px solid var(--rs-border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            className="rs-input"
                            value={editTplLabel}
                            onChange={(e) => setEditTplLabel(e.target.value)}
                            placeholder="子功能名称"
                            style={{ flex: 1, minWidth: 130 }}
                          />
                          <input
                            type="text"
                            className="rs-input"
                            value={editTplShortLabel}
                            onChange={(e) => setEditTplShortLabel(e.target.value)}
                            placeholder="胶囊短名"
                            style={{ width: 105 }}
                          />
                          <select
                            className="rs-input"
                            value={editTplEngine}
                            onChange={(e) => setEditTplEngine(e.target.value as QuickQueryEngineMode)}
                          >
                            <option value="fast-llm">极速直查 (Fast LLM)</option>
                            <option value="dsh-agent">全库知识关联 (Agent)</option>
                          </select>
                        </div>
                        <textarea
                          rows={5}
                          className="rs-input"
                          value={editTplPrompt}
                          onChange={(e) => setEditTplPrompt(e.target.value)}
                          style={{ width: '100%', resize: 'vertical', fontFamily: 'var(--rs-font-mono)', fontSize: 12, lineHeight: 1.55 }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button
                            type="button"
                            className="rs-btn rs-btn-secondary"
                            aria-label="取消编辑模板"
                            title="取消编辑"
                            onClick={() => setEditingTplId(null)}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
                          </button>
                          <button
                            type="button"
                            className="rs-btn rs-btn-primary"
                            aria-label="保存提示词设置"
                            title="保存提示词设置"
                            onClick={() => void handleSaveEditedTemplate()}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="save"
                              label="保存提示词设置"
                              size={12}
                            />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div
              style={{
                padding: 11,
                borderRadius: 'var(--rs-radius-ctrl)',
                border: '1px dashed var(--rs-border-strong)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="rs-input"
                  value={newTplLabel}
                  onChange={(e) => setNewTplLabel(e.target.value)}
                  placeholder="新增自定义微模板名称（如：苏格拉底反问 / 公式推导）..."
                  style={{ flex: 1, minWidth: 200 }}
                />
                <select
                  className="rs-input"
                  value={newTplEngine}
                  onChange={(e) => setNewTplEngine(e.target.value as QuickQueryEngineMode)}
                >
                  <option value="fast-llm">极速直查 (Fast LLM)</option>
                  <option value="dsh-agent">全库知识关联 (Agent)</option>
                </select>
              </div>
              <textarea
                rows={2}
                className="rs-input"
                value={newTplPrompt}
                onChange={(e) => setNewTplPrompt(e.target.value)}
                placeholder="输入提示词模板，例如：请指出下述论断的隐含前提与潜在反例：\n{selectedText}"
                style={{ width: '100%', resize: 'vertical' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  disabled={!newTplLabel.trim() || !newTplPrompt.trim()}
                  aria-label="添加到速查胶囊栏"
                  title="新增自定义微模板到速查胶囊栏"
                  onClick={() => void handleAddCustomTemplate()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="plus"
                    label="添加到速查胶囊栏"
                    size={12}
                  />
                </button>
              </div>
            </div>
          </div>

          <div
            style={{
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>思维导图与伴读预置提示词设置</div>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="恢复默认提示词"
                title="恢复全局伴读与导图默认提示词"
                onClick={() => void handleResetGlobalAiPrompts()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复默认提示词" size={11.5} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                思维导图 · 自动生成导图提示词
              </span>
              <textarea
                rows={4}
                className="rs-input"
                value={mindAutoPrompt}
                onChange={(e) => setMindAutoPrompt(e.target.value)}
                style={{ width: '100%', resize: 'vertical', fontFamily: 'var(--rs-font-mono)', fontSize: 12, lineHeight: 1.55 }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                思维导图 ·「发给 AI 协同推演」引导词
              </span>
              <textarea
                rows={2}
                className="rs-input"
                value={mindCollabPrompt}
                onChange={(e) => setMindCollabPrompt(e.target.value)}
                style={{ width: '100%', resize: 'vertical', fontSize: 12, lineHeight: 1.5 }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label="保存全局提示词设置"
                title="保存全局提示词设置"
                onClick={() => void handleSaveGlobalAiPrompts()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="save"
                  label="保存全局提示词设置"
                  size={12}
                />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ── Tab 4: Edge TTS 与语音 (`tts`) ── */}
      {activeTab === 'tts' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SpaceIcon uiStore={uiStore} name="audio" size={15.5} />
                <span>Edge TTS 语音与云端语音 API 设置</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                当前生效引擎：
                <strong style={{ color: 'var(--rs-accent)', marginLeft: 4 }}>
                  {activeSavedTtsProvider === 'edge'
                    ? 'Edge TTS 语音（免密钥 · 晓晓/云希在线音色）'
                    : activeSavedTtsProvider === 'https'
                      ? `云端语音 API (${config?.tts?.httpsModel || 'Azure / AI TTS'})`
                      : '系统本地离线语音'}
                </strong>
              </div>
            </div>

            <div className="rs-segmented">
              {(
                [
                  ['edge', 'volume', 'Edge TTS 语音'],
                  ['https', 'cloud', '云端语音 API'],
                  ['browser', 'monitor', '系统本地语音'],
                ] as Array<[TtsProviderKind, RsIconName, string]>
              ).map(([p, ic, label]) => (
                <button
                  key={p}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ttsViewTab === p ? 'true' : 'false'}
                  aria-label={label}
                  title={`切换语音通道：${label}`}
                  onClick={() => {
                    setTtsViewTab(p)
                    if (p === 'edge' || p === 'browser' || httpsEndpoint.trim() !== '') {
                      void patchConfig({ tts: { provider: p } }, `音频朗读已切换为：${label}`)
                    }
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={12} />
                </button>
              ))}
            </div>
          </div>

          {ttsViewTab === 'edge' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'rgba(217, 119, 6, 0.09)',
                  border: '1px solid rgba(217, 119, 6, 0.3)',
                  fontSize: 12,
                  color: 'var(--rs-ink-2)',
                  lineHeight: 1.55,
                }}
              >
                <strong>重要使用提醒：</strong>启用 Edge TTS 神经语音期间，请尽量<strong>不要关闭 Microsoft Edge 浏览器及语音服务标签页</strong>（将其最小化放在后台即可）。若关闭浏览器或标签页导致服务断开，系统会自动弹窗提醒并可在工作台顶栏一键重新连接。
              </div>

              <div
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-surface-subtle)',
                  border:
                    ui.edgeCompanion?.activated || hasNativeEdgeInCurrentWindow
                      ? '1px solid var(--rs-accent)'
                      : '1px solid var(--rs-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 }}>
                    {hasNativeEdgeInCurrentWindow ? (
                      <>
                        <span className="rs-status-dot" data-tone="online" />
                        <span style={{ color: 'var(--rs-accent)' }}>
                          当前运行于 Microsoft Edge 浏览器 · 已直连微软 Online (Natural) 语音
                        </span>
                      </>
                    ) : ui.edgeCompanion?.activated ? (
                      <>
                        <span className="rs-status-dot" data-tone="online" />
                        <span style={{ color: 'var(--rs-accent)' }}>
                          Edge TTS 语音服务已连接就绪 · 晓晓 / 云希原版语音在线
                        </span>
                      </>
                    ) : (ui.edgeCompanion?.connectedClients ?? 0) > 0 ? (
                      <>
                        <span className="rs-status-dot" data-tone="warn" />
                        <span style={{ color: '#D97706' }}>
                          Edge 浏览器服务页已打开 · 请切换到 Edge 标签页点击一次「启用语音服务」
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="rs-status-dot" data-tone="muted" />
                        <span>本机 Microsoft Edge 语音伴随页尚未连接</span>
                      </>
                    )}
                  </div>

                  {!hasNativeEdgeInCurrentWindow && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        disabled={!canConnectEdge}
                        aria-label={ui.edgeCompanion?.activated ? '重新打开 Edge TTS 服务页' : '在 Edge 中启用语音服务'}
                        title="在 Microsoft Edge 浏览器打开或重连本地语音服务页"
                        onClick={() => void uiStore.openEdgeCompanionInBrowser()}
                        style={{ fontSize: 12, padding: '5px 11px' }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="arrowUpRight"
                          label={ui.edgeCompanion?.activated ? '重新打开 Edge TTS 服务页' : '在 Edge 中启用语音服务'}
                          size={12}
                        />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label="复制服务地址"
                        disabled={!canConnectEdge}
                        onClick={() => void handleCopyCompanionUrl()}
                        title="复制本机安全回环地址，手动粘贴到 Microsoft Edge 打开"
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="copy"
                          label="复制服务地址"
                          size={11.5}
                        />
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', lineHeight: 1.55 }}>
                  {canConnectEdge
                    ? '伴随页适用于 Windows / macOS 桌面端和本机 Web，请使用同一台电脑的 Microsoft Edge。也可切换至'
                    : '当前 Web 端无法打开本机 Edge 伴随页。可以使用系统本地语音，或切换至'}
                  <button
                    type="button"
                    aria-label="切换至云端语音 API"
                    title="切换至云端语音 API 配置"
                    onClick={() => {
                      setTtsViewTab('https')
                      handleSelectCloudPreset('azure')
                    }}
                    style={{
                      border: 'none',
                      background: 'none',
                      color: 'var(--rs-accent)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '0 3px',
                      fontSize: 11.5,
                      textDecoration: 'underline',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      verticalAlign: 'middle',
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="cloud"
                      label="云端语音 API（Azure / 百炼 / 硅基流动）"
                      size={11.5}
                    />
                  </button>
                  免开浏览器直接发声。
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, color: 'var(--rs-ink-2)' }}>首选普通话 / 英文音色：</span>
                <select
                  className="rs-input"
                  value={config?.tts?.edgeVoice ?? ui.ttsConfig?.edgeVoice ?? 'zh-CN-XiaoxiaoNeural'}
                  onChange={(e) => void patchConfig({ tts: { provider: 'edge', edgeVoice: e.target.value } }, '已更新首选 Edge TTS 音色')}
                >
                  {voiceList.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label="单次试听音色"
                  title="单次试听当前音色（播完即停，不会污染或续播待播队列）"
                  onClick={() =>
                    uiStore.playOneShotPreview({
                      id: `edge-tts-preview-${Date.now()}`,
                      title: 'Edge TTS 音色试听',
                      text: '你好，欢迎来到 ReadingSpace 深度阅读空间，现在播放的是 Edge TTS 语音。',
                      ephemeral: true,
                      ttsConfigOverride: {
                        provider: 'edge',
                        edgeVoice: config?.tts?.edgeVoice ?? ui.ttsConfig?.edgeVoice ?? 'zh-CN-XiaoxiaoNeural',
                      },
                    })
                  }
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="试听音色" size={12} />
                </button>
              </div>
            </div>
          )}

          {ttsViewTab === 'https' && (
            <div
              data-rs-settings-section="tts-https"
              style={{
                padding: 13,
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-surface-subtle)',
                border: focusedSection === 'tts-https' ? '2px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                boxShadow: focusedSection === 'tts-https' ? '0 0 0 4px var(--rs-accent-soft)' : undefined,
                display: 'flex',
                flexDirection: 'column',
                gap: 11,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>选择云端语音预设：</span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {CLIENT_TTS_CLOUD_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={httpsPreset === preset.id ? 'true' : 'false'}
                      aria-label={preset.label}
                      title={preset.label}
                      onClick={() => handleSelectCloudPreset(preset.id)}
                    >
                      <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="cloud" label={preset.label} size={11.5} />
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{activePresetMeta.hint}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
                    {httpsPreset === 'azure' ? 'Azure 区域终结点或区域名 (如 eastasia)' : 'API 接口地址 (Endpoint)'}
                  </span>
                  <input
                    type="text"
                    className="rs-input"
                    value={httpsEndpoint}
                    onChange={(e) => setHttpsEndpoint(e.target.value)}
                    placeholder={
                      httpsPreset === 'azure'
                        ? 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1'
                        : 'https://api.openai.com/v1/audio/speech'
                    }
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
                    {httpsPreset === 'azure' ? 'Azure Speech Key' : 'API Key (Bearer Token)'}
                  </span>
                  <input
                    type="password"
                    className="rs-input"
                    value={httpsApiKey}
                    onChange={(e) => setHttpsApiKey(e.target.value)}
                    placeholder={httpsPreset === 'azure' ? '填入 Azure 语音资源密钥...' : 'sk-...'}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>语音模型标识 (Model)</span>
                  <input
                    type="text"
                    className="rs-input"
                    value={httpsModel}
                    onChange={(e) => setHttpsModel(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>发音人 / 音色 ID (Voice)</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {activePresetMeta.recommendedVoices.length > 0 && (
                      <select
                        className="rs-input"
                        value={
                          activePresetMeta.recommendedVoices.some((v) => v.id === httpsVoice)
                            ? httpsVoice
                            : ''
                        }
                        onChange={(e) => e.target.value && setHttpsVoice(e.target.value)}
                        style={{ maxWidth: 145, fontSize: 12 }}
                      >
                        <option value="">推荐音色…</option>
                        {activePresetMeta.recommendedVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      className="rs-input"
                      value={httpsVoice}
                      onChange={(e) => setHttpsVoice(e.target.value)}
                      style={{ flex: 1, minWidth: 90 }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label="单次试听验证"
                  title="单次试听云端语音配置（播完即停，不会自动续播队列）"
                  onClick={() =>
                    uiStore.playOneShotPreview({
                      id: `https-tts-preview-${Date.now()}`,
                      title: '云端语音试听测试',
                      text: '你好，当前正在测试云端语音合成接口，音色自然清晰。',
                      ephemeral: true,
                      ttsConfigOverride: {
                        provider: 'https',
                        httpsPreset,
                        httpsEndpoint: httpsEndpoint.trim(),
                        httpsApiKey: httpsApiKey.trim(),
                        httpsModel: httpsModel.trim(),
                        httpsVoice: httpsVoice.trim(),
                      },
                    })
                  }
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="试听验证" size={12} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={!httpsEndpoint.trim()}
                  aria-label="保存并启用语音配置"
                  title="保存并启用云端语音配置"
                  onClick={() =>
                    void patchConfig(
                      {
                        tts: {
                          provider: 'https',
                          httpsPreset,
                          httpsEndpoint: httpsEndpoint.trim(),
                          httpsApiKey: httpsApiKey.trim(),
                          httpsModel: httpsModel.trim() || 'azure-neural',
                          httpsVoice: httpsVoice.trim() || 'zh-CN-XiaoxiaoNeural',
                        },
                      },
                      '已保存并启用云端语音配置',
                    )
                  }
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="save"
                    label="保存并启用语音配置"
                    size={12}
                  />
                </button>
              </div>
            </div>
          )}

          {ttsViewTab === 'browser' && (
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-2)', lineHeight: 1.6, padding: '6px 2px' }}>
              已启用系统本地离线语音（macOS Siri / Tingting 或 Windows 本地语音包），无需联网即可流畅朗读。
            </div>
          )}

          <div
            style={{
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: '1 1 260px' }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>队列连续播放</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                默认关闭：单章或单篇文献朗读结束后自动停止。开启后将按待播队列自动连播下一章/下一篇（音色试听与查词发音始终单次停止，绝不续播队列）
              </div>
            </div>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: 12.5,
                color: autoContinueQueue ? 'var(--rs-accent)' : 'var(--rs-ink-2)',
              }}
            >
              <input
                type="checkbox"
                checked={autoContinueQueue}
                onChange={(e) => {
                  const checked = e.target.checked
                  uiStore.setAudioQueueAutoContinueLocal(checked)
                  void patchConfig(
                    { audioQueueAutoContinue: checked },
                    checked ? '已开启队列连续播放' : '已关闭队列连续播放（单篇播完即停）',
                  )
                }}
                style={{ accentColor: 'var(--rs-accent)' }}
              />
              <span>{autoContinueQueue ? '已开启连续播放' : '已关闭（单篇播完即停）'}</span>
            </label>
          </div>
        </section>
      )}

      {/* ── Tab 5: 存储与备份 (`storage`) ── */}
      {activeTab === 'storage' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="folder" size={15.5} />
              <span>独立空间本地存储目录与完整知识库备份</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              默认统一存放于 <code>~/.dsh/readingspace</code>，所有书籍、PDF/EPUB/Markdown 原件、摘录卡片与导图均保存在本地
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="rs-input"
              value={standalonePath}
              onChange={(e) => setStandalonePath(e.target.value)}
              style={{ flex: '1 1 260px', minWidth: 0 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label="保存存储目录"
              title="保存独立空间本地存储目录"
              onClick={() => void patchConfig({ standaloneLibraryPath: standalonePath }, '已更新独立空间存储目录')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存目录" size={12} />
            </button>
          </div>

          <div
            style={{
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div style={{ flex: '1 1 260px' }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>导出知识库备份（可选包含全部书籍原件或仅轻量快照）</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                完整包（<code>.zip</code>）包含全部已导入 PDF / EPUB / Markdown 书籍原件、封面与全量数据；轻量快照（<code>.json</code>）包含无上限的全量卡片、导图、待办、查词与书目元数据
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={exportingZip}
                aria-label="导出完整知识库备份包 (.zip)"
                title="包含全部 PDF / EPUB / Markdown 书籍原件、封面与全量元数据"
                onClick={() => void handleDownloadFullZipBackup()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="download"
                  label={exportingZip ? '正在打包…' : '导出完整知识库 (.zip 含书籍原件)'}
                  size={12.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="导出轻量数据快照 (.json)"
                title="仅导出全量 JSON 数据快照（无 2,000 条截断上限，不含二进制书籍原件）"
                onClick={() => void handleDownloadFullBackup()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="fileText"
                  label="导出轻量快照 (.json)"
                  size={12.5}
                />
              </button>
            </div>
          </div>

          <div
            style={{
              paddingTop: 12,
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <SpaceIcon uiStore={uiStore} name="archiveRestore" size={14} />
                <span>导入全库备份（支持 .zip 完整知识库或 .json 数据快照）</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {isStandalone
                  ? '导入 .zip 完整备份包时，会将包内所有 PDF / EPUB / Markdown 书籍原件与封面一并恢复进藏书文献书架；支持「合并导入」与二次确认「全量覆盖恢复」。'
                  : '当前处于外部 Obsidian 库挂载模式，为严格保护外部库数据安全，已禁用全库备份覆盖与导入；请先切回 DSH 独立空间。'}
              </div>
            </div>

            {isStandalone && (
              <div
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-surface-subtle)',
                  border: '1px solid var(--rs-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label className="rs-btn rs-btn-secondary" style={{ cursor: 'pointer' }}>
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="upload"
                      label={pendingRestoreFile ? pendingRestoreFile.name : '选择 .zip 或 .json 备份文件'}
                      size={12}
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
                      title="合并导入：保留现有内容并按 ID 合并恢复书籍原件、卡片与导图"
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
                      aria-label="全量覆盖恢复"
                      title="全量覆盖恢复：仅清空 DSH 独立空间现有数据并完整还原备份包（绝不触碰含 .obsidian 的外部库）"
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

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {pendingRestoreFile && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="取消所选备份"
                      title="清除已选备份文件"
                      onClick={() => {
                        setPendingRestoreFile(null)
                        setConfirmReplaceReady(false)
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清除选择" size={11.5} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={
                      restoreMode === 'replace' && confirmReplaceReady
                        ? 'rs-btn rs-btn-danger-solid'
                        : 'rs-btn rs-btn-primary'
                    }
                    disabled={!pendingRestoreFile || importingBackup}
                    aria-label="执行备份导入"
                    title="执行备份恢复"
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
            )}
          </div>
        </section>
      )}

      {/* ── Tab 6: 生态连接器 (`connectors`) ── */}
      {activeTab === 'connectors' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>可选外部生态连接器与账号会话管理</div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              按需管理微信读书在线同步、滴答清单 / TickTick、Obsidian 知识库或浏览器剪藏插件；未开启时保持 100% 本地独立零外部依赖
            </div>
          </div>

          {/* Connector 0: WeRead Online Account, Cookie Lifecycle & Sync Policy */}
          <WeReadConnectorSettingsCard
            uiStore={uiStore}
            isStandalone={isStandalone}
            focused={focusedSection === 'weread'}
            onReloadOverview={onReloadOverview}
          />

          {/* Connector A: Dida365 / TickTick Full-Lifecycle Two-Way Sync */}
          <div
            data-rs-settings-section="dida"
            className="rs-connector-card"
            style={{
              padding: 13,
              borderRadius: 'var(--rs-radius-ctrl)',
              border: focusedSection === 'dida' ? '2px solid var(--rs-accent)' : '1px solid var(--rs-border)',
              boxShadow: focusedSection === 'dida' ? '0 0 0 4px var(--rs-accent-soft)' : undefined,
              background: 'var(--rs-surface-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>连接滴答清单 / TickTick 官方待办同步</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  支持新建待办自动同步、内容/优先级/提醒修改同步、完成勾选双向同步
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={integrations?.didaEnabled === true}
                  onChange={(e) =>
                    void patchConfig(
                      { integrations: { didaEnabled: e.target.checked } },
                      e.target.checked ? '已开启滴答清单 / TickTick 连接器配置' : '已关闭滴答清单 / TickTick 连接器',
                    )
                  }
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>{integrations?.didaEnabled ? '已开启' : '未开启'}</span>
              </label>
            </div>

            {integrations?.didaEnabled && (
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: '1px solid var(--rs-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div className="rs-segmented">
                    {(
                      [
                        ['dida365', '滴答清单国内版 (dida365.com)'],
                        ['ticktick', 'TickTick 国际版 (ticktick.com)'],
                      ] as Array<[DidaServerRegion, string]>
                    ).map(([srv, label]) => (
                      <button
                        key={srv}
                        type="button"
                        className="rs-segmented-item"
                        data-active={didaServerDraft === srv ? 'true' : 'false'}
                        aria-label={label}
                        title={label}
                        onClick={() => setDidaServerDraft(srv)}
                      >
                        <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="globe" label={label} size={11.5} />
                      </button>
                    ))}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                    在官方开发者中心（developer.dida365.com 或 developer.ticktick.com）获取个人 Access Token
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="password"
                    className="rs-input"
                    value={didaTokenDraft}
                    onChange={(e) => setDidaTokenDraft(e.target.value)}
                    placeholder="填入你的官方 OpenAPI Access Token..."
                    style={{ flex: 1, minWidth: 220 }}
                  />
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    disabled={loadingDidaProjects}
                    aria-label="拉取我的清单列表"
                    title="拉取滴答清单项目列表"
                    onClick={() => void handleFetchDidaProjects()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="refresh"
                      label={loadingDidaProjects ? '读取中…' : '拉取我的清单列表'}
                      size={12}
                    />
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flex: 1 }}>
                    <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>默认同步目标清单：</span>
                    <select
                      className="rs-input"
                      value={didaProjectIdDraft}
                      onChange={(e) => setDidaProjectIdDraft(e.target.value)}
                      style={{ minWidth: 180 }}
                    >
                      <option value="">默认收集箱 (Inbox)</option>
                      {didaProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      {didaProjectIdDraft && !didaProjects.some((p) => p.id === didaProjectIdDraft) && (
                        <option value={didaProjectIdDraft}>已保存清单 ({didaProjectIdDraft})</option>
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label="保存滴答连接配置"
                    title="保存滴答清单 / TickTick 连接配置"
                    onClick={() =>
                      void patchConfig(
                        {
                          integrations: {
                            didaEnabled: true,
                            didaServer: didaServerDraft,
                            didaAccessToken: didaTokenDraft.trim(),
                            didaProjectId: didaProjectIdDraft.trim(),
                          },
                        },
                        '已保存滴答清单 / TickTick 连接设置',
                      )
                    }
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="save"
                      label="保存滴答连接配置"
                      size={12}
                    />
                  </button>
                </div>

                {/* Automatic Lifecycle Sync Switches */}
                <div
                  style={{
                    padding: '9px 11px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    background: 'var(--rs-surface)',
                    border: '1px solid var(--rs-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 7,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                      自动同步策略设置
                    </span>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      disabled={pullingDidaStatus}
                      aria-label="立即拉取滴答完成状态"
                      title="立即拉取滴答清单中的任务完成状态"
                      onClick={async () => {
                        setPullingDidaStatus(true)
                        try {
                          const res = await rsApi.didaPullStatus()
                          uiStore.bumpRefresh()
                          uiStore.showToast(
                            res.syncedCount > 0
                              ? `已从滴答同步更新 ${res.syncedCount} 条待办完成状态`
                              : '本地待办状态已与滴答保持最新',
                          )
                        } catch (err) {
                          uiStore.showToast(err instanceof Error ? err.message : String(err))
                        } finally {
                          setPullingDidaStatus(false)
                        }
                      }}
                      style={{ padding: '2px 8px', fontSize: 11 }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="refresh"
                        label={pullingDidaStatus ? '对账中…' : '立即拉取滴答完成状态'}
                        size={11}
                      />
                    </button>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(integrations?.didaAutoSync)}
                      onChange={(e) =>
                        void patchConfig(
                          { integrations: { didaAutoSync: e.target.checked } },
                          e.target.checked ? '已开启新建待办自动同步滴答' : '已关闭新建自动同步（保留手动按钮）',
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>新建阅读待办时自动同步到滴答清单（无需逐条手动点同步）</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={integrations?.didaSyncUpdates !== false}
                      onChange={(e) =>
                        void patchConfig(
                          { integrations: { didaSyncUpdates: e.target.checked } },
                          e.target.checked ? '已开启修改与完成状态自动同步' : '已关闭修改与完成状态自动同步',
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>修改待办内容/时间或勾选完成时，自动同步更新滴答清单并双向对账</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(integrations?.didaSyncDelete)}
                      onChange={(e) =>
                        void patchConfig(
                          { integrations: { didaSyncDelete: e.target.checked } },
                          e.target.checked ? '已开启删除待办同步移除滴答任务' : '已设为仅删除本地待办（保留滴答任务）',
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>删除本地阅读待办时，同步删除滴答清单中的对应任务</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Connector B: Obsidian */}
          <div
            data-rs-settings-section="obsidian"
            style={{
              padding: 13,
              borderRadius: 'var(--rs-radius-ctrl)',
              border: '1px solid var(--rs-border)',
              background: 'var(--rs-surface-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>连接 Obsidian 知识库</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  支持「方式 A：直接挂载共用」与「方式 B：保持独立库 + 按需导入/导出同步」
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={integrations?.obsidianEnabled === true}
                  onChange={(e) => void handleToggleObsidian(e.target.checked)}
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>{integrations?.obsidianEnabled ? '已开启' : '未开启'}</span>
              </label>
            </div>

            {integrations?.obsidianEnabled && (
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: '1px solid var(--rs-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['mount', 'folder', '方式 A：直接挂载模式（直接读写所选 Obsidian 库）'],
                      ['sync', 'swap', '方式 B：独立库 + 同步模式（保持 DSH 自有库，按需导入/导出）'],
                    ] as Array<[ObsidianIntegrationMode, RsIconName, string]>
                  ).map(([m, ic, desc]) => (
                    <button
                      key={m}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={integrations.obsidianMode === m ? 'true' : 'false'}
                      aria-label={desc}
                      title={desc}
                      onClick={() =>
                        void patchConfig(
                          { integrations: { obsidianMode: m } },
                          `已切换为${m === 'mount' ? '直接挂载模式' : '独立库同步模式'}`,
                        )
                      }
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={desc} size={11.5} />
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="rs-input"
                    value={obsPathInput}
                    onChange={(e) => setObsPathInput(e.target.value)}
                    placeholder="输入 Obsidian Vault 绝对路径，或点击右侧扫描本机库..."
                    style={{ flex: 1, minWidth: 220 }}
                  />
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label="查找本机库"
                    title="自动扫描本机已安装的 Obsidian 库（覆盖 Windows 与 macOS）"
                    onClick={() => void handleScanVaults()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="search" label="查找本机库" size={12} />
                  </button>
                  {integrations.obsidianMode === 'mount' && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      aria-label="确认挂载"
                      title="确认挂载所选 Obsidian 库"
                      onClick={() =>
                        void patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } }, '已挂载所选 Obsidian 库')
                      }
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认挂载" size={12} />
                    </button>
                  )}
                </div>

                {discoveredVaults.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {discoveredVaults.map((v) => (
                      <button
                        key={v.path}
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={`选择 Obsidian 库 ${v.name}`}
                        title={v.path}
                        onClick={() => setObsPathInput(v.path)}
                      >
                        <RsBtnLabel
                          mode={namedMode}
                          iconStyle={ui.iconStyle}
                          icon={v.hasReadingSpaceData ? 'check' : 'folder'}
                          label={`选择：${v.name}`}
                          size={11.5}
                        />
                      </button>
                    ))}
                  </div>
                )}

                {integrations.obsidianMode === 'sync' && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      disabled={syncing}
                      aria-label="从该库增量导入卡片至 DSH"
                      title="从所选 Obsidian 库增量导入卡片至 DSH 独立空间"
                      onClick={() => void handleRunModeBSync('import')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowDownLeft"
                        label="从该库增量导入卡片至 DSH"
                        size={12.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-secondary"
                      disabled={syncing}
                      aria-label="将 DSH 卡片导出至该库"
                      title="将 DSH 独立空间卡片导出至所选 Obsidian 库"
                      onClick={() => void handleRunModeBSync('export')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowUpRight"
                        label="将 DSH 卡片导出至该库"
                        size={12.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-secondary"
                      disabled={syncing}
                      aria-label="双向合并同步"
                      title="执行双向合并同步"
                      onClick={() => void handleRunModeBSync('both')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="swap"
                        label="双向合并同步"
                        size={12.5}
                      />
                    </button>
                  </div>
                )}
              </div>
            )}

            {(importedObsidianCount > 0 || (integrations?.obsidianEnabled && integrations.obsidianMode === 'sync')) && (
              <div
                data-testid="settings-obsidian-import-cleanup-bar"
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border:
                    importedObsidianCount > 0
                      ? '1px solid var(--rs-danger-border)'
                      : '1px solid var(--rs-border)',
                  background: importedObsidianCount > 0 ? 'var(--rs-danger-soft)' : 'var(--rs-surface)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                    {importedObsidianCount > 0
                      ? `DSH 独立空间内已导入 ${importedObsidianCount} 条 Obsidian 内容`
                      : 'DSH 独立空间内暂无已导入的 Obsidian 内容'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', marginTop: 2 }}>
                    仅删除导入至 DSH 本地的副本数据，绝不会删除或修改原 Obsidian ReadingSpace 库中的任何内容。
                  </div>
                </div>

                {importedObsidianCount > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {confirmPurgeObsidian ? (
                      <>
                        <button
                          type="button"
                          data-testid="settings-confirm-purge-obsidian-imports"
                          className="rs-btn rs-btn-danger-solid"
                          disabled={purgingObsidian}
                          aria-label={`确认仅从 DSH 删除 (${importedObsidianCount} 条)`}
                          title="确认仅从 DSH 独立空间移除导入副本"
                          onClick={() => void handlePurgeObsidianImports()}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="check"
                            label={purgingObsidian ? '正在移除...' : `确认仅从 DSH 删除 (${importedObsidianCount} 条)`}
                            size={12.5}
                          />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-secondary"
                          disabled={purgingObsidian}
                          aria-label="取消移除"
                          title="取消移除"
                          onClick={() => setConfirmPurgeObsidian(false)}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="settings-purge-obsidian-imports"
                        className="rs-btn rs-btn-danger-outline"
                        aria-label={`删除已导入 DSH 的内容 (${importedObsidianCount})`}
                        title="仅从 DSH 本地独立空间删除已导入的 Obsidian 内容"
                        onClick={() => setConfirmPurgeObsidian(true)}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="trash"
                          label={`删除已导入 DSH 的内容 (${importedObsidianCount})`}
                          size={12.5}
                        />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Connector C: Web Extension & MarginNote Local Bridge */}
          <div
            data-rs-settings-section="web-mn"
            style={{
              padding: 13,
              borderRadius: 'var(--rs-radius-ctrl)',
              border: '1px solid var(--rs-border)',
              background: 'var(--rs-surface-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>接收 ReadingSpace Web 浏览器扩展 / MarginNote 4 推送</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  开启后将在本机 127.0.0.1:{integrations?.bridgePort ?? 27124} 启动本地接收服务
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={integrations?.webMnBridgeEnabled === true}
                  onChange={(e) =>
                    void patchConfig(
                      { integrations: { webMnBridgeEnabled: e.target.checked } },
                      e.target.checked ? '已启动本地接收服务' : '已关闭本地接收服务',
                    )
                  }
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>{integrations?.webMnBridgeEnabled ? '已开启' : '未开启'}</span>
              </label>
            </div>

            {integrations?.webMnBridgeEnabled && (
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--rs-border)',
                  fontSize: 12,
                  fontFamily: 'var(--rs-font-mono)',
                  color: 'var(--rs-ink-2)',
                  lineHeight: 1.75,
                }}
              >
                <div>Endpoint: http://127.0.0.1:{integrations.bridgePort}/api/v1</div>
                <div>Token: {integrations.bridgeToken}</div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── Tab 7: 关于与联系 (`about`) ── */}
      {activeTab === 'about' && <AboutAndContactSection uiStore={uiStore} />}
    </div>
  )
}

function WeReadConnectorSettingsCard({
  uiStore,
  isStandalone,
  focused,
  onReloadOverview,
}: {
  uiStore: SpaceCommonProps['uiStore']
  isStandalone: boolean
  focused: boolean
  onReloadOverview: () => Promise<void>
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [session, setSession] = useState<WeReadAuthSessionInfo | null>(null)
  const [syncStatus, setSyncStatus] = useState<WeReadSyncStatus | null>(null)
  const retryTime = useWeReadRetryTime(syncStatus?.retryAfterAt)
  const [loadingStatus, setLoadingStatus] = useState(true)
  const [checkingConn, setCheckingConn] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [qrState, setQrState] = useState<WeReadQrLoginState | null>(null)
  const [loadingQr, setLoadingQr] = useState(false)
  const [cookieOpen, setCookieOpen] = useState(false)
  const [cookieDraft, setCookieDraft] = useState('')
  const [savingCookie, setSavingCookie] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [resolvingDeletes, setResolvingDeletes] = useState(false)

  const refreshState = useCallback(async () => {
    try {
      const res = await rsApi.wereadSessionStatus()
      setSession(res.session)
      setSyncStatus(res.sync)
    } catch {
      // Ignore transient load error
    } finally {
      setLoadingStatus(false)
    }
  }, [])

  useEffect(() => {
    void refreshState()
  }, [refreshState, ui.refreshTick])

  useEffect(() => {
    if (!qrOpen || !qrState?.uid) return
    if (qrState.status !== 'waiting' && qrState.status !== 'scanned') return
    let cancelled = false
    let inFlight = false
    const timer = setInterval(async () => {
      if (cancelled || inFlight) return
      inFlight = true
      try {
        const res = await rsApi.wereadPollQrLogin(qrState.uid)
        if (cancelled) return
        setQrState(res.qrState)
        if (res.qrState.status === 'confirmed' && res.qrState.session?.loggedIn) {
          setSession(res.qrState.session)
          setQrOpen(false)
          setQrState(null)
          uiStore.showToast('微信读书扫码绑定成功')
          await refreshState()
        }
      } catch (err) {
        if (!cancelled) {
          setQrState(null)
          uiStore.showToast(err instanceof Error ? err.message : String(err))
        }
      } finally {
        inFlight = false
      }
    }, 2400)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [qrOpen, qrState?.uid, qrState?.status, refreshState, uiStore])

  const handleStartQr = async () => {
    setQrOpen(true)
    setCookieOpen(false)
    setLoadingQr(true)
    try {
      const res = await rsApi.wereadStartQrLogin()
      setQrState(res.qrState)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
      setCookieOpen(true)
    } finally {
      setLoadingQr(false)
    }
  }

  const handleSaveCookie = async () => {
    if (!cookieDraft.trim()) return
    setSavingCookie(true)
    try {
      const res = await rsApi.wereadSaveCookie(cookieDraft.trim())
      setSession(res.session)
      setCookieDraft('')
      setCookieOpen(false)
      setQrOpen(false)
      setQrState(null)
      await refreshState()
      uiStore.showToast('微信读书登录 Cookie 已保存并生效')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingCookie(false)
    }
  }

  const handleVerifySession = async () => {
    if (retryTime) return
    setCheckingConn(true)
    try {
      const res = await rsApi.wereadVerifySession(Boolean(syncStatus?.pauseReason))
      setSession(res.session)
      setSyncStatus(res.sync)
      uiStore.showToast('微信读书连接验证通过，会话已单飞续期就绪')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
      await refreshState()
    } finally {
      setCheckingConn(false)
    }
  }

  const handleConfirmLogout = async () => {
    try {
      const res = await rsApi.wereadLogout()
      setSession(res.session)
      setSyncStatus(res.sync)
      setConfirmLogout(false)
      setQrOpen(false)
      setQrState(null)
      uiStore.showToast('已退出微信读书账号并彻底清除本地 Cookie（本地已入库书籍与卡片完整保留）')
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handlePatchSyncOptions = async (patch: Partial<WeReadSyncOptions>, toast?: string) => {
    try {
      const res = await rsApi.wereadUpdateSettings(patch)
      setSyncStatus(res.sync)
      if (patch.includeDailyReading !== undefined) uiStore.bumpRefresh()
      if (toast) uiStore.showToast(toast)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleResolveDeletes = async (action: 'delete' | 'tag') => {
    setResolvingDeletes(true)
    try {
      const res = await rsApi.wereadResolveRemoteDeletes(action)
      setSyncStatus(res.sync)
      await onReloadOverview()
      uiStore.showToast(
        action === 'delete'
          ? `已同步清理 ${res.removedCount} 条远端已删卡片${res.taggedCount ? `（另保护保留 ${res.taggedCount} 条标 #远端已删）` : ''}`
          : `已保留 ${res.taggedCount} 条卡片并打上 #远端已删 标签`,
      )
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setResolvingDeletes(false)
    }
  }

  const pendingDeletes = syncStatus?.pendingRemoteDeletes ?? []
  const pendingCount = pendingDeletes.reduce((s, g) => s + g.highlightIds.length, 0)
  const loggedIn = Boolean(session?.loggedIn)
  const dotTone = !loggedIn ? 'muted' : syncStatus?.pauseReason ? 'warn' : 'online'

  return (
    <div
      data-rs-settings-section="weread"
      className="rs-connector-card"
      style={{
        padding: 13,
        borderRadius: 'var(--rs-radius-ctrl)',
        border: focused ? '2px solid var(--rs-accent)' : '1px solid var(--rs-border)',
        boxShadow: focused ? '0 0 0 4px var(--rs-accent-soft)' : undefined,
        background: 'var(--rs-surface-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13.5 }}>
            <SpaceIcon uiStore={uiStore} name="weread" size={15} />
            <span>连接微信读书（账号免扫码续期 · 同步策略 · 防风控软护栏）</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 3, lineHeight: 1.5 }}>
            同步划线、想法与涂鸦书页。账号登录凭据保存在本机 DSH 独立库。
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          <span className="rs-status-dot" data-tone={dotTone} />
          <span style={{ fontSize: 12, fontWeight: 600, color: loggedIn ? 'var(--rs-ink-1)' : 'var(--rs-ink-3)' }}>
            {loadingStatus
              ? '读取状态…'
              : !loggedIn
                ? '未绑定账号'
                : syncStatus?.pauseReason
                  ? `${session?.userName || '已绑定'}（已暂停）`
                  : `${session?.userName || '已绑定'}${session?.vid ? ` · VID ${session.vid}` : ''}`}
          </span>
        </div>
      </div>

      {!isStandalone ? (
        <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>
          当前处于外部 Obsidian 库只读挂载模式；请先切回 DSH 独立空间后再管理微信读书账号与同步。
        </div>
      ) : (
        <>
          {/* Account Action Bar */}
          <div
            style={{
              padding: '9px 11px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface)',
              border: '1px solid var(--rs-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
              {loggedIn ? (
                <>
                  <span>
                    会话更新时间：{session?.updatedAt ? new Date(session.updatedAt).toLocaleString('zh-CN') : '刚刚'}
                    {syncStatus?.lastSyncedAt ? ` · 最近入库 ${new Date(syncStatus.lastSyncedAt).toLocaleString('zh-CN')}` : ''}
                  </span>
                  <span style={{ color: 'var(--rs-ink-3)' }}>
                    近 10 分钟手动同步 {syncStatus?.recentManualCount10m ?? 0} 次。批量同步按书目间隔请求。
                  </span>
                </>
              ) : (
                <span>尚未保存微信读书登录会话，可直接在下方扫码绑定或粘贴浏览器 Cookie 登录</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {loggedIn && (
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  disabled={checkingConn || Boolean(retryTime)}
                  aria-label="检测并续期微信读书连接"
                  title="主动校验微信读书连接并刷新会话 Cookie"
                  onClick={() => void handleVerifySession()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={checkingConn ? '检测中…' : syncStatus?.pauseReason ? '立即尝试恢复同步' : '检测并续期连接'}
                    size={11.5}
                  />
                </button>
              )}
              <button
                type="button"
                className={loggedIn ? 'rs-btn rs-btn-pill' : 'rs-btn rs-btn-primary'}
                disabled={loadingQr}
                aria-label={loggedIn ? '扫码换绑账号' : '扫码绑定账号'}
                title={loggedIn ? '使用手机微信重新扫码或更换微信读书账号' : '获取微信读书扫码登录二维码'}
                onClick={() => {
                  if (qrOpen) {
                    setQrOpen(false)
                  } else {
                    void handleStartQr()
                  }
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="qrcode"
                  label={qrOpen ? '收起二维码' : loggedIn ? '扫码换绑' : '扫码绑定账号'}
                  size={11.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="Cookie 粘贴授权"
                title="手动粘贴浏览器 weread.qq.com 登录 Cookie"
                onClick={() => {
                  setCookieOpen((v) => !v)
                  setQrOpen(false)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="link"
                  label={cookieOpen ? '收起 Cookie' : 'Cookie 粘贴'}
                  size={11.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label="打开微信读书书架同步面板"
                title="跳转至藏书文献打开微信读书书架同步面板"
                onClick={() => uiStore.openArchiveImportModal('weread', { tab: 'qr' })}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="arrowUpRight"
                  label="打开书架同步面板"
                  size={11.5}
                />
              </button>
              {loggedIn && !confirmLogout && (
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  aria-label="退出账号并清除本地 Cookie"
                  title="退出当前账号并彻底删除本地保存的微信读书 Cookie"
                  onClick={() => setConfirmLogout(true)}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="logOut"
                    label="退出并清除 Cookie"
                    size={11.5}
                  />
                </button>
              )}
            </div>
          </div>

          {syncStatus?.pauseReason && (
            <div role="status" style={{ fontSize: 12, color: 'var(--rs-danger)', lineHeight: 1.5 }}>
              {syncStatus.pauseReason}{retryTime && ` 可在本地时间 ${retryTime} 后重新检测。`}
            </div>
          )}

          {confirmLogout && (
            <div
              style={{
                padding: '9px 11px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-danger-soft)',
                border: '1px solid var(--rs-danger-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: 12,
              }}
            >
              <span>确认退出并彻底删除本地微信读书 Cookie？已同步入库的书籍、摘录卡片与涂鸦图片将完整保留。</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  aria-label="确认退出并清除 Cookie"
                  title="确认清除本地微信读书 Cookie"
                  onClick={() => void handleConfirmLogout()}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认退出并清除" size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label="取消退出"
                  title="取消"
                  onClick={() => setConfirmLogout(false)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                </button>
              </div>
            </div>
          )}

          {qrOpen && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
                padding: '10px 12px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-surface)',
                border: '1px solid var(--rs-border)',
              }}
            >
              {qrState?.qrSvgDataUrl ? (
                <img
                  src={qrState.qrSvgDataUrl}
                  alt="微信读书登录二维码"
                  style={{ width: 124, height: 124, borderRadius: 8, border: '1px solid var(--rs-border)', background: '#fff' }}
                />
              ) : (
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>正在生成登录二维码…</div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>使用手机微信扫码授权登录微信读书</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
                  {qrState?.message || '扫码并在手机点击确认后，将自动保存长效续期凭据。'}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    disabled={loadingQr}
                    aria-label="刷新二维码"
                    title="刷新二维码"
                    onClick={() => void handleStartQr()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label="刷新二维码" size={11.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label="取消扫码"
                    title="收起二维码"
                    onClick={() => setQrOpen(false)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {cookieOpen && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="password"
                className="rs-input"
                value={cookieDraft}
                onChange={(e) => setCookieDraft(e.target.value)}
                placeholder="粘贴浏览器已登录 weread.qq.com 的 Cookie（含 wr_vid=...; wr_skey=...）"
                style={{ flex: 1, minWidth: 220 }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={!cookieDraft.trim() || savingCookie}
                aria-label="验证并保存微信读书 Cookie"
                title="验证并保存微信读书登录 Cookie"
                onClick={() => void handleSaveCookie()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="验证并保存" size={12} />
              </button>
            </div>
          )}

          {pendingCount > 0 && (
            <div
              style={{
                padding: '9px 11px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.36)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: 12,
              }}
            >
              <span>当前有 {pendingCount} 条微信读书远端已删除笔记等待确认处理：</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  disabled={resolvingDeletes}
                  aria-label={`同步从本地删除 (${pendingCount})`}
                  title="同步从本地删除（自动保护含本地加工卡片）"
                  onClick={() => void handleResolveDeletes('delete')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={`同步删除 (${pendingCount})`} size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={resolvingDeletes}
                  aria-label="保留并标 #远端已删"
                  title="保留本地卡片并打 #远端已删 标签"
                  onClick={() => void handleResolveDeletes('tag')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label="保留并标 #远端已删" size={11.5} />
                </button>
              </div>
            </div>
          )}

          {/* Unified Sync Policy & Schedule Controls */}
          <div
            style={{
              padding: '9px 11px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface)',
              border: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: 12,
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--rs-ink-1)' }}>同步策略与远端删除默认规则（与书架导入面板实时互通）</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>定时自动同步：</span>
                <select
                  className="rs-input"
                  value={syncStatus?.schedule ?? 'off'}
                  disabled={!syncStatus}
                  onChange={(e) =>
                    void handlePatchSyncOptions(
                      { schedule: e.target.value as WeReadSyncOptions['schedule'] },
                      '已更新微信读书定时同步周期',
                    )
                  }
                >
                  <option value="off">关闭</option>
                  <option value="startup">启动时同步一次</option>
                  <option value="6h">每 6 小时</option>
                  <option value="12h">每 12 小时</option>
                  <option value="daily">每天一次</option>
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>远端删除默认策略：</span>
                <select
                  className="rs-input"
                  value={syncStatus?.remoteDeletePolicy ?? 'ask'}
                  disabled={!syncStatus}
                  onChange={(e) =>
                    void handlePatchSyncOptions(
                      { remoteDeletePolicy: e.target.value as WeReadRemoteDeletePolicy },
                      '已更新微信读书远端删除默认策略',
                    )
                  }
                >
                  <option value="ask">每次询问确认（默认）</option>
                  <option value="tag">保留卡片并标 #远端已删</option>
                  <option value="delete">自动同步删除（保护含本地加工卡片）</option>
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(syncStatus?.includeShelf)}
                disabled={!syncStatus}
                onChange={(e) =>
                  void handlePatchSyncOptions({ includeShelf: e.target.checked }, '已更新微信读书书架包含范围')
                }
                style={{ accentColor: 'var(--rs-accent)' }}
              />
              <span>包含微信读书书架中暂无划线的在读/待读书籍</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(syncStatus?.includeDailyReading)}
                disabled={!syncStatus}
                onChange={(e) =>
                  void handlePatchSyncOptions({ includeDailyReading: e.target.checked }, '已更新按日阅读时长计入设置')
                }
                style={{ accentColor: 'var(--rs-accent)' }}
              />
              <span>将微信读书按日阅读时长计入概览热力图与每日阅读目标</span>
            </label>
          </div>
        </>
      )}
    </div>
  )
}
