import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type {
  AiPromptsConfig,
  ArchiveItem,
  ButtonDisplayMode,
  DidaServerRegion,
  DiscoveredVault,
  DshModelRoute,
  HighlightColor,
  HighlightPaletteItem,
  IconStyle,
  MindCardStyle,
  MindMapDoc,
  ObsidianIntegrationMode,
  QuickQueryEngineMode,
  QuickQueryTemplate,
  ReadingSpacePluginConfig,
  RsColorMode,
  RsThemeId,
  TtsCloudPresetId,
  TtsProviderKind,
} from '../../core/types.ts'
import {
  CLIENT_DEFAULT_AI_PROMPTS,
  CLIENT_DEFAULT_COLOR_LABELS,
  CLIENT_DEFAULT_NAV_TAB_ORDER,
  CLIENT_DEFAULT_QUICK_TEMPLATES,
  CLIENT_DEFAULT_TTS_VOICES,
  CLIENT_TTS_CLOUD_PRESETS,
  rsApi,
} from '../api.ts'
import { RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import { MIND_CARD_STYLE_OPTIONS, MindMapCanvas } from '../mind/MindMapCanvas.tsx'
import { RS_THEME_DEFINITIONS, useResolvedColorScheme } from '../theme.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import {
  DEFAULT_HIGHLIGHT_PALETTE,
  PRESET_CUSTOM_PALETTE_SWATCHES,
  resolveSwatchDisplayColor,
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

  useEffect(() => {
    void rsApi.listArchives().then((r) => {
      setArchives(r.archives)
      if (!sourceArchiveId && r.archives[0]) setSourceArchiveId(r.archives[0].id)
    })
  }, [sourceArchiveId, ui.refreshTick])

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
    uiStore.selectMindMapInPlace(res.mindMap.id)
    await loadMaps()
    await onReloadOverview()
  }

  const handleAutoGenerateFromBook = async () => {
    const targetId = sourceArchiveId || overview?.recentArchives[0]?.id
    if (!targetId) {
      uiStore.showToast('请先在书架导入一本书稿或文章')
      return
    }
    const arc = archives.find((a) => a.id === targetId) ?? overview?.recentArchives.find((a) => a.id === targetId)
    setAutoGenerating(true)
    try {
      const res = await rsApi.autoGenerateMindMap({
        archiveId: targetId,
        title: arc?.title || '阅读结构导图',
        modelOverride: ui.mindMapModelOverride ?? null,
      })
      uiStore.selectMindMapInPlace(res.mindMap.id)
      await loadMaps()
      await onReloadOverview()
      uiStore.showToast(`已生成结构脑图：《${res.mindMap.title}》`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setAutoGenerating(false)
    }
  }

  const collabInstruction =
    ui.aiPrompts?.mindMapCollabPrompt?.trim() || CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      {/* MindMap Selector, Auto-Generate, Model Picker & Collaboration Toolbar */}
      <div
        className="rs-card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <SpaceIcon uiStore={uiStore} name="mind" size={15} />
            <span>思维导图：</span>
          </span>
          <select
            className="rs-input"
            value={activeMap?.id || ''}
            onChange={(e) => uiStore.selectMindMapInPlace(e.target.value)}
            style={{ fontWeight: 600 }}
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
            placeholder="新导图名称..."
            style={{ width: 138 }}
          />
          <button type="button" className="rs-btn rs-btn-secondary" onClick={() => void handleCreateMindMap()}>
            + 新建
          </button>

          {archives.length > 0 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <select
                className="rs-input"
                value={sourceArchiveId}
                onChange={(e) => setSourceArchiveId(e.target.value)}
                style={{ maxWidth: 165, fontSize: 12 }}
              >
                {archives.map((a) => (
                  <option key={a.id} value={a.id}>
                    从《{a.title.slice(0, 14)}》提炼
                  </option>
                ))}
              </select>

              {ui.dshModels.length > 0 && (
                <select
                  className="rs-input"
                  value={serializeRouteKey(ui.mindMapModelOverride)}
                  onChange={(e) => {
                    const route = parseRouteKey(e.target.value)
                    void rsApi.updateConfig({ mindMapModelOverride: route }).then((res) => {
                      uiStore.syncRuntimeConfig(
                        res.config.tts,
                        res.config.ttsRate,
                        res.config.quickTemplates,
                        null,
                        { mindMapModelOverride: res.config.mindMapModelOverride },
                      )
                    })
                  }}
                  title="选择自动生成脑图使用的 DSH 模型"
                  style={{ maxWidth: 158, fontSize: 11.5 }}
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
              )}

              <button
                type="button"
                className="rs-btn rs-btn-pill"
                disabled={autoGenerating}
                onClick={() => void handleAutoGenerateFromBook()}
              >
                <SpaceIcon uiStore={uiStore} name="sparkles" size={12} />
                <span>{autoGenerating ? '提炼中…' : '自动生成脑图'}</span>
              </button>
            </div>
          )}
        </div>

        {activeMap && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                setMermaidPreview(mermaidPreview ? null : res.mermaid)
              }}
            >
              {mermaidPreview ? '隐藏 Mermaid 源码' : 'Mermaid 源码'}
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                onInsertToComposer({
                  id: `mind:${activeMap.id}`,
                  label: `脑图 · ${activeMap.title.slice(0, 14)}`,
                  serializedBlock: `<readingspace-mindmap title="${activeMap.title}">\n\`\`\`mermaid\n${res.mermaid}\n\`\`\`\n</readingspace-mindmap>\n${collabInstruction}`,
                })
              }}
            >
              发给 AI 协同推演
            </button>
          </div>
        )}
      </div>

      {mermaidPreview && (
        <pre
          className="rs-card"
          style={{ margin: 0, fontSize: 12, fontFamily: 'var(--rs-font-mono)', overflowX: 'auto' }}
        >
          {mermaidPreview}
        </pre>
      )}

      {activeMap ? (
        <MindMapCanvas
          doc={activeMap}
          uiStore={uiStore}
          focusedNodeId={ui.focusedMindNodeId}
          onChangeDoc={async (nextDoc) => {
            const saved = await rsApi.saveMindMap(nextDoc)
            setActiveMap(saved.mindMap)
            setMaps((prev) => prev.map((m) => (m.id === saved.mindMap.id ? saved.mindMap : m)))
            await onReloadOverview()
          }}
        />
      ) : (
        <div className="rs-card" style={{ color: 'var(--rs-ink-3)' }}>
          暂无思维导图，点击上方「+ 新建」或「自动生成脑图」开启结构化梳理想法。
        </div>
      )}
    </div>
  )
}

type SettingsTabId = 'appearance' | 'reading' | 'ai' | 'tts' | 'storage' | 'connectors'

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; label: string; icon: RsIconName }> = [
  { id: 'appearance', label: '外观与导航', icon: 'palette' },
  { id: 'reading', label: '阅读与卡片', icon: 'highlights' },
  { id: 'ai', label: 'AI 模型与提示词', icon: 'cpu' },
  { id: 'tts', label: 'Edge TTS 与语音', icon: 'audio' },
  { id: 'storage', label: '存储与备份', icon: 'folder' },
  { id: 'connectors', label: '生态连接器', icon: 'link' },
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

  const importedObsidianCount = overview?.importedObsidianHighlights ?? 0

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
    uiStore.setButtonDisplayMode(res.config.buttonDisplayMode)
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
        quickQueryModelOverride: res.config.quickQueryModelOverride,
        mindMapModelOverride: res.config.mindMapModelOverride,
        aiPrompts: res.config.aiPrompts,
        didaEnabled: Boolean(res.config.integrations?.didaEnabled),
        didaAutoSync: Boolean(res.config.integrations?.didaAutoSync),
        didaSyncUpdates: res.config.integrations?.didaSyncUpdates !== false,
        didaSyncDelete: Boolean(res.config.integrations?.didaSyncDelete),
        navTabOrder: res.config.navTabOrder,
        hiddenNavTabs: res.config.hiddenNavTabs,
        toolbarHiddenItems: res.config.toolbarHiddenItems,
        defaultMindCardStyle: res.config.defaultMindCardStyle,
      },
    )
    if (toast) uiStore.showToast(toast)
    await onReloadOverview()
  }

  const handleSelectTheme = (theme: RsThemeId, name: string) => {
    uiStore.setTheme(theme)
    void patchConfig({ theme }, `外观主题已切换为「${name}」`)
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
    a.download = `readingspace-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast('已导出完整知识空间备份包')
  }

  const integrations = config?.integrations
  const voiceList =
    Array.isArray(ui.ttsVoices) && ui.ttsVoices.length > 0
      ? ui.ttsVoices
      : CLIENT_DEFAULT_TTS_VOICES
  const activePresetMeta =
    CLIENT_TTS_CLOUD_PRESETS.find((p) => p.id === httpsPreset) ?? CLIENT_TTS_CLOUD_PRESETS[0]
  const knownIcons = new Set(['lightbulb', 'globe', 'reader', 'mind', 'puzzle', 'sparkles', 'search', 'synapse'])
  const defaultModelHint = ui.dshDefaultRoute
    ? `跟随 DSH 当前默认模型 (${ui.dshDefaultRoute.provider}/${ui.dshDefaultRoute.model})`
    : '跟随 DSH 当前默认模型'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 900 }}>
      {/* Obsidian-Inspired 6-Tab Horizontal Settings Header (Zero Endless Vertical Scrolling!) */}
      <div className="rs-settings-tabs" role="tablist" aria-label="ReadingSpace 设置分类">
        {SETTINGS_TABS.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className="rs-settings-tab"
              data-active={active ? 'true' : 'false'}
              onClick={() => setActiveTab(tab.id)}
            >
              <SpaceIcon uiStore={uiStore} name={tab.icon} size={13.5} />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* ── Tab 1: 外观与导航 (`appearance`) ── */}
      {activeTab === 'appearance' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SpaceIcon uiStore={uiStore} name="palette" size={15.5} />
                <span>外观主题、图标按钮与导航定制</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                切换主题、图标风格或按钮显示模式，将实时应用到全部空间、划词浮动工具栏与对话摘录
              </div>
            </div>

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
                  onClick={() => handleSelectColorMode(m, label)}
                >
                  <SpaceIcon uiStore={uiStore} name={ic} size={12} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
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
                  onClick={() => handleSelectTheme(t.id, t.name)}
                  style={{
                    padding: 11,
                    borderRadius: 'var(--rs-radius-card)',
                    border: active ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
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
                  <div
                    style={{
                      height: 54,
                      borderRadius: 7,
                      background: miniCanvas,
                      border: '1px solid rgba(128,128,128,0.18)',
                      padding: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div
                        style={{
                          width: 44,
                          height: 10,
                          borderRadius: 3,
                          background: miniSurface,
                          border: '1px solid rgba(128,128,128,0.16)',
                        }}
                      />
                      <div style={{ width: 24, height: 10, borderRadius: 3, background: t.preview.primary }} />
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <span style={{ width: 14, height: 6, borderRadius: 2, background: t.preview.accent }} />
                      <span style={{ width: 10, height: 6, borderRadius: 2, background: t.preview.accent, opacity: 0.55 }} />
                      <span style={{ width: 8, height: 6, borderRadius: 2, background: t.preview.accent, opacity: 0.28 }} />
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{t.name}</span>
                      {active && <SpaceIcon uiStore={uiStore} name="check" size={13} style={{ color: 'var(--rs-accent)' }} />}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', marginTop: 2, lineHeight: 1.4 }}>{t.tagline}</div>
                  </div>
                </button>
              )
            })}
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
                    onClick={() => {
                      uiStore.setIconStyle(styleKey)
                      void patchConfig({ iconStyle: styleKey }, `图标风格已切换为：${label}`)
                    }}
                  >
                    <RsIcon name="highlights" mode={styleKey} size={13} />
                    <span>{label}</span>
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
                控制划词工具栏、摘录卡片与工作台功能按钮显示「图标 + 文字」、「仅图标」或「仅文字」
              </div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['both', '图标 + 文字'],
                  ['icon', '仅显示图标'],
                  ['text', '仅显示文字'],
                ] as Array<[ButtonDisplayMode, string]>
              ).map(([m, label]) => {
                const active = (config?.buttonDisplayMode ?? ui.buttonDisplayMode) === m
                return (
                  <button
                    key={m}
                    type="button"
                    className="rs-segmented-item"
                    data-active={active ? 'true' : 'false'}
                    onClick={() => {
                      uiStore.setButtonDisplayMode(m)
                      void patchConfig({ buttonDisplayMode: m }, `按钮显示模式已切换为：${label}`)
                    }}
                  >
                    <span>{label}</span>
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
                  onClick={() => void patchConfig({ defaultPresentation: mode }, `默认形态已设为：${label}`)}
                >
                  <SpaceIcon uiStore={uiStore} name={iconName} size={12.5} />
                  <span>{label}</span>
                </button>
              ))}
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
              恢复全部导航与工具栏默认显示
            </button>
          </div>
        </section>
      )}

      {/* ── Tab 2: 阅读与卡片 (`reading`) ── */}
      {activeTab === 'reading' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Extensible Highlight Palette */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 600 }}>
                  可扩展高亮色板与语义标签（当前 {paletteDraft.length} / 12 色）
                </div>
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  基础 5 色与扩展色均可自定义阅读含义（如「金句摘抄」「反驳案例」），支持新增最多 12 种颜色
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {paletteDraft.length < 12 && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={addingCustomColor ? 'true' : 'false'}
                    onClick={() => setAddingCustomColor((v) => !v)}
                  >
                    <SpaceIcon uiStore={uiStore} name="plus" size={11.5} />
                    <span>{addingCustomColor ? '收起取色板' : '新增颜色'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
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
                  恢复默认
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  onClick={() => void patchConfig({ highlightPalette: paletteDraft }, '已保存高亮色板与语义名称')}
                >
                  保存色板名称
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(156px, 1fr))', gap: 8 }}>
              {paletteDraft.map((item, idx) => (
                <div
                  key={item.id}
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
                        prev.map((p, i) => (i === idx ? { ...p, label: val } : p)),
                      )
                    }}
                    maxLength={14}
                    style={{ flex: 1, minWidth: 0, padding: '3px 6px', fontSize: 12 }}
                  />
                  {!item.builtin && (
                    <button
                      type="button"
                      title="移除此自定义颜色（已标注卡片仍保留原色）"
                      onClick={() => void handleRemovePaletteColor(item.id)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--rs-ink-3)',
                        cursor: 'pointer',
                        padding: '0 3px',
                        fontSize: 13,
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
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
                        onClick={() => {
                          setNewColorHex(sw.hex)
                          setNewColorLabel(sw.suggestedLabel)
                        }}
                        className="rs-btn rs-btn-pill"
                        data-active={selected ? 'true' : 'false'}
                        style={{ padding: '3px 8px', fontSize: 11, opacity: exists ? 0.42 : 1 }}
                      >
                        <span style={{ width: 9, height: 9, borderRadius: '50%', background: sw.hex }} />
                        <span>{sw.suggestedLabel}</span>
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

                  <button type="button" className="rs-btn rs-btn-primary" onClick={() => void handleAddPaletteColor()}>
                    + 添加到色板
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>{opt.label}</span>
                      {active && <SpaceIcon uiStore={uiStore} name="check" size={12} style={{ color: 'var(--rs-accent)' }} />}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>{opt.desc}</div>
                  </button>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* ── Tab 3: AI 模型与提示词 (`ai`) ── */}
      {activeTab === 'ai' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="cpu" size={15.5} />
              <span>AI 模型分配（总—分两级）与提示词中心</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              上方设置「AI 速查总默认模型」与「自动生成脑图默认模型」；下方每个速查子功能均可单独覆盖模型
            </div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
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
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>「思维导图」自动生成脑图默认模型</span>
              <select
                className="rs-input"
                value={serializeRouteKey(config?.mindMapModelOverride ?? ui.mindMapModelOverride)}
                onChange={(e) => {
                  const route = parseRouteKey(e.target.value)
                  void patchConfig({ mindMapModelOverride: route }, '已更新「自动生成脑图」默认模型')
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
                onClick={() => void handleSaveGlobalAiPrompts()}
              >
                保存
              </button>
            </div>
          </div>

          {/* Sub-Feature Templates */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>AI 速查子功能独立模型与提示词（快解 / 快译 / 词典 / 句法 / 关联）</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  支持变量 <code>{'{selectedText}'}</code>、<code>{'{context}'}</code>、<code>{'{bookTitle}'}</code>、<code>{'{location}'}</code>
                </div>
              </div>
              <button type="button" className="rs-btn rs-btn-pill" onClick={() => void handleResetBuiltinTemplates()}>
                <SpaceIcon uiStore={uiStore} name="undo" size={11.5} />
                <span>恢复默认速查子功能</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {effectiveTemplates.map((tpl) => {
                const isEditing = editingTplId === tpl.id
                const masterFallbackLabel = (config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)?.model
                  ? `跟随速查总默认 (${(config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)!.model})`
                  : `跟随速查总默认 (${ui.dshDefaultRoute?.model || 'DSH 当前模型'})`
                return (
                  <div
                    key={tpl.id}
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
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', minWidth: 180, flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={tpl.enabled !== false}
                          onChange={() => void handleToggleTemplate(tpl.id)}
                          style={{ accentColor: 'var(--rs-accent)' }}
                        />
                        {tpl.icon &&
                          (knownIcons.has(tpl.icon) ? (
                            <SpaceIcon uiStore={uiStore} name={tpl.icon as RsIconName} size={13} />
                          ) : null)}
                        <span style={{ fontWeight: 600 }}>{tpl.label}</span>
                        {tpl.shortLabel && (
                          <span style={{ fontSize: 11, color: 'var(--rs-ink-2)' }}>({tpl.shortLabel})</span>
                        )}
                        <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
                          [{tpl.engine === 'dsh-agent' ? '全库关联' : '极速直查'}]
                        </span>
                      </label>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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

                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          onClick={() => startEditingTemplate(tpl)}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <SpaceIcon uiStore={uiStore} name="pencil" size={11} />
                          <span>{isEditing ? '收起' : '编辑提示词'}</span>
                        </button>
                        {!tpl.builtin && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                            style={{ padding: '3px 7px', color: 'var(--rs-danger)' }}
                          >
                            删除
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
                          <button type="button" className="rs-btn rs-btn-secondary" onClick={() => setEditingTplId(null)}>
                            取消
                          </button>
                          <button type="button" className="rs-btn rs-btn-primary" onClick={() => void handleSaveEditedTemplate()}>
                            保存提示词设置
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
                  onClick={() => void handleAddCustomTemplate()}
                >
                  + 添加到速查胶囊栏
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
              <button type="button" className="rs-btn rs-btn-pill" onClick={() => void handleResetGlobalAiPrompts()}>
                <SpaceIcon uiStore={uiStore} name="undo" size={11.5} />
                <span>恢复默认提示词</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                思维导图 · 自动生成脑图提示词
              </span>
              <textarea
                rows={4}
                className="rs-input"
                value={mindAutoPrompt}
                onChange={(e) => setMindAutoPrompt(e.target.value)}
                style={{ width: '100%', resize: 'vertical', fontFamily: 'var(--rs-font-mono)', fontSize: 12, lineHeight: 1.55 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                  主页每日漫步 ·「让 AI 考考我」引导词
                </span>
                <textarea
                  rows={2}
                  className="rs-input"
                  value={reviewQuizPrompt}
                  onChange={(e) => setReviewQuizPrompt(e.target.value)}
                  style={{ width: '100%', resize: 'vertical', fontSize: 12, lineHeight: 1.5 }}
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
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="rs-btn rs-btn-primary" onClick={() => void handleSaveGlobalAiPrompts()}>
                保存全局提示词设置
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
                  ['edge', 'Edge TTS 语音'],
                  ['https', '云端语音 API'],
                  ['browser', '系统本地语音'],
                ] as Array<[TtsProviderKind, string]>
              ).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ttsViewTab === p ? 'true' : 'false'}
                  onClick={() => {
                    setTtsViewTab(p)
                    if (p === 'edge' || p === 'browser' || httpsEndpoint.trim() !== '') {
                      void patchConfig({ tts: { provider: p } }, `音频朗读已切换为：${label}`)
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {ttsViewTab === 'edge' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                        <span>连接本机 Microsoft Edge 浏览器启用 Edge TTS 语音（免密钥 · 零 403）</span>
                      </>
                    )}
                  </div>

                  {!hasNativeEdgeInCurrentWindow && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        onClick={() => void uiStore.openEdgeCompanionInBrowser()}
                        style={{ fontSize: 12, padding: '5px 11px' }}
                      >
                        <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={12} />
                        <span>
                          {ui.edgeCompanion?.activated ? '重新打开 Edge TTS 服务页' : '在 Edge 中启用语音服务'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        onClick={() => void handleCopyCompanionUrl()}
                        title="复制本机安全回环地址，手动粘贴到 Microsoft Edge 打开"
                      >
                        <SpaceIcon uiStore={uiStore} name="copy" size={11.5} />
                        <span>复制服务地址</span>
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', lineHeight: 1.55 }}>
                  说明：通过本机 <code>127.0.0.1</code> 对接电脑上的 Microsoft Edge 浏览器内置语音引擎（打开页面点击一次启用并保持标签页在后台即可），免费播放正版普通话 <strong>晓晓 / 云希</strong> 等 Edge TTS 语音，歌词与进度条逐句同步；也可随时切换至
                  <button
                    type="button"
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
                    }}
                  >
                    云端语音 API（Azure / 百炼 / 硅基流动）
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
                  onClick={() =>
                    uiStore.playTrackNow({
                      id: `edge-tts-preview-${Date.now()}`,
                      title: 'Edge TTS 音色试听',
                      text: '你好，欢迎来到 ReadingSpace 深度阅读空间，现在播放的是 Edge TTS 语音。',
                      ttsConfigOverride: {
                        provider: 'edge',
                        edgeVoice: config?.tts?.edgeVoice ?? ui.ttsConfig?.edgeVoice ?? 'zh-CN-XiaoxiaoNeural',
                      },
                    })
                  }
                >
                  <SpaceIcon uiStore={uiStore} name="play" size={12} />
                  <span>试听音色</span>
                </button>
              </div>
            </div>
          )}

          {ttsViewTab === 'https' && (
            <div
              style={{
                padding: 13,
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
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
                      onClick={() => handleSelectCloudPreset(preset.id)}
                    >
                      {preset.label}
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
                  onClick={() =>
                    uiStore.playTrackNow({
                      id: `https-tts-preview-${Date.now()}`,
                      title: '云端语音试听测试',
                      text: '你好，当前正在测试云端语音合成接口，音色自然清晰。',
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
                  <SpaceIcon uiStore={uiStore} name="play" size={12} />
                  <span>试听验证</span>
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={!httpsEndpoint.trim()}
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
                  保存并启用语音配置
                </button>
              </div>
            </div>
          )}

          {ttsViewTab === 'browser' && (
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-2)', lineHeight: 1.6, padding: '6px 2px' }}>
              已启用系统本地离线语音（macOS Siri / Tingting 或 Windows 本地语音包），无需联网即可流畅朗读。
            </div>
          )}
        </section>
      )}

      {/* ── Tab 5: 存储与备份 (`storage`) ── */}
      {activeTab === 'storage' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="folder" size={15.5} />
              <span>独立空间本地存储目录与备份</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              默认统一存放于 <code>~/.dsh/readingspace</code>，所有书籍、PDF/EPUB 原件、摘录卡片与导图均保存在本地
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
              onClick={() => void patchConfig({ standaloneLibraryPath: standalonePath }, '已更新独立空间存储目录')}
            >
              保存目录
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
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>一键导出全库 JSON 快照备份</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                包含藏书元数据、全部摘录卡片（含标签与批注）、闪念待办、速记板与思维导图
              </div>
            </div>
            <button type="button" className="rs-btn rs-btn-secondary" onClick={() => void handleDownloadFullBackup()}>
              <SpaceIcon uiStore={uiStore} name="download" size={13} />
              <span>导出全库 JSON 备份</span>
            </button>
          </div>
        </section>
      )}

      {/* ── Tab 6: 生态连接器 (`connectors`) ── */}
      {activeTab === 'connectors' && (
        <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>可选外部生态连接器（默认全部关闭）</div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              按需连接你的滴答清单 / TickTick、Obsidian 知识库或浏览器剪藏插件；未开启时保持 100% 独立零外部依赖
            </div>
          </div>

          {/* Connector A: Dida365 / TickTick Full-Lifecycle Two-Way Sync */}
          <div
            style={{
              padding: 13,
              borderRadius: 'var(--rs-radius-ctrl)',
              border: '1px solid var(--rs-border)',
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
                        onClick={() => setDidaServerDraft(srv)}
                      >
                        {label}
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
                    onClick={() => void handleFetchDidaProjects()}
                  >
                    {loadingDidaProjects ? '读取中…' : '拉取我的清单列表'}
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
                    保存滴答连接配置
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
                      {pullingDidaStatus ? '对账中…' : '立即拉取滴答完成状态'}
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
                      ['mount', '方式 A：直接挂载模式（直接读写所选 Obsidian 库）'],
                      ['sync', '方式 B：独立库 + 同步模式（保持 DSH 自有库，按需导入/导出）'],
                    ] as Array<[ObsidianIntegrationMode, string]>
                  ).map(([m, desc]) => (
                    <button
                      key={m}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={integrations.obsidianMode === m ? 'true' : 'false'}
                      onClick={() =>
                        void patchConfig(
                          { integrations: { obsidianMode: m } },
                          `已切换为${m === 'mount' ? '直接挂载模式' : '独立库同步模式'}`,
                        )
                      }
                    >
                      {desc}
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
                  <button type="button" className="rs-btn rs-btn-secondary" onClick={() => void handleScanVaults()}>
                    查找本机库
                  </button>
                  {integrations.obsidianMode === 'mount' && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      onClick={() =>
                        void patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } }, '已挂载所选 Obsidian 库')
                      }
                    >
                      确认挂载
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
                        onClick={() => setObsPathInput(v.path)}
                      >
                        <span>选择：{v.name}</span>
                        {v.hasReadingSpaceData && <SpaceIcon uiStore={uiStore} name="check" size={11.5} />}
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
                      onClick={() => void handleRunModeBSync('import')}
                    >
                      <SpaceIcon uiStore={uiStore} name="arrowDownLeft" size={12.5} />
                      <span>从该库增量导入卡片至 DSH</span>
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-secondary"
                      disabled={syncing}
                      onClick={() => void handleRunModeBSync('export')}
                    >
                      <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={12.5} />
                      <span>将 DSH 卡片导出至该库</span>
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-secondary"
                      disabled={syncing}
                      onClick={() => void handleRunModeBSync('both')}
                    >
                      <SpaceIcon uiStore={uiStore} name="swap" size={12.5} />
                      <span>双向合并同步</span>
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
                          onClick={() => void handlePurgeObsidianImports()}
                        >
                          <SpaceIcon uiStore={uiStore} name="trash" size={12.5} />
                          <span>{purgingObsidian ? '正在移除...' : `确认仅从 DSH 删除 (${importedObsidianCount} 条)`}</span>
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-secondary"
                          disabled={purgingObsidian}
                          onClick={() => setConfirmPurgeObsidian(false)}
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="settings-purge-obsidian-imports"
                        className="rs-btn rs-btn-danger-outline"
                        onClick={() => setConfirmPurgeObsidian(true)}
                      >
                        <SpaceIcon uiStore={uiStore} name="trash" size={12.5} />
                        <span>删除已导入 DSH 的内容 ({importedObsidianCount})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Connector C: Web Extension & MarginNote Local Bridge */}
          <div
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
    </div>
  )
}
