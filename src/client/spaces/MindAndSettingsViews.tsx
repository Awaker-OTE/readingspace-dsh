import { canUseLocalEdgeCompanion } from '../state.ts'
import { moveListItem } from '../../core/list-order.ts'
import { ReorderArrows, ReorderHandle, useListReorder } from '../ListReorder.tsx'
import { SelectionToolbarRowsControl, ToolbarVisibilityOverviewPanel } from '../ToolbarCustomizer.tsx'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AboutAndContactSection } from './AboutAndContactSection.tsx'
import { ArchivePickerPopover } from './ArchivePickerPopover.tsx'
import { normalizeChatIntegration } from '../../core/chat-shortcuts.ts'
import { ChatAliasSettings, ChatIntegrationSettingsView, ChatPromptDirectorySettings } from './ChatShortcutSettings.tsx'
import { NoteOrganizerSettingsSection } from './NoteOrganizerSettings.tsx'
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
  LanguagePreference,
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
import { getDefaultColorLabels, resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import {
  CLIENT_DEFAULT_AI_PROMPTS,
  CLIENT_DEFAULT_NAV_TAB_ORDER,
  CLIENT_DEFAULT_QUICK_TEMPLATES,
  CLIENT_DEFAULT_TTS_VOICES,
  CLIENT_TTS_CLOUD_PRESETS,
  rsApi,
} from '../api.ts'
import { ICON_REGISTRY, RsBtnLabel, RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import { i18nStore, LOCALE_IDS, translate, translateDynamic, useI18n, type MessageKey } from '../../i18n/index.ts'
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
  const { t } = useI18n()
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
      uiStore.showToast(t('settings.mindShell.deletedToast', { title: removedTitle }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setDeletingMap(false)
    }
  }

  const handleAutoGenerateFromBook = async () => {
    const targetId = sourceArchiveId || overview?.recentArchives[0]?.id
    if (!targetId) {
      uiStore.showToast(t('settings.mindShell.importFirstToast'))
      return
    }
    if (extractScopeMode === 'chapters' && selectedChapters.length === 0) {
      uiStore.showToast(t('settings.mindShell.selectChapterToast'))
      return
    }
    const arc = archives.find((a) => a.id === targetId) ?? overview?.recentArchives.find((a) => a.id === targetId)
    setAutoGenerating(true)
    try {
      const res = await rsApi.autoGenerateMindMap({
        archiveId: targetId,
        title: arc?.title || t('settings.mindShell.defaultMapTitle'),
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
          ? t('settings.mindShell.appendedMapToast', { title: res.mindMap.title })
          : t('settings.mindShell.generatedMapToast', { title: res.mindMap.title }),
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
      const safe = n.text.replace(/[()[\]{}"`]/g, ' ').trim() || t('settings.mindShell.fallbackNodeLabel')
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
      uiStore.showToast(t('settings.mindShell.writebackInvalidToast'))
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
    uiStore.showToast(
      t('settings.mindShell.writebackSuccessToast', { count: branches.length, title: saved.mindMap.title }),
    )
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
              aria-label={showGallery ? t('settings.mindShell.backCanvasAria') : t('settings.mindShell.galleryAria')}
              title={showGallery ? t('settings.mindShell.backCanvasTitle') : t('settings.mindShell.galleryTitle')}
              onClick={() => setShowGallery((v) => !v)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="layoutGrid"
                label={showGallery ? t('settings.mindShell.backCanvasLabel') : t('settings.mindShell.allMapsLabel', { count: maps.length })}
                size={12}
              />
            </button>

            <select
              className="rs-input"
              aria-label={t('settings.mindShell.selectMapAria')}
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
              placeholder={t('settings.mindShell.newMapPlaceholder')}
              style={{ width: 136 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('settings.mindShell.createMapAria')}
              title={t('settings.mindShell.createMapTitle')}
              onClick={() => void handleCreateMindMap()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('settings.mindShell.createMapLabel')} size={12} />
            </button>

            {archives.length > 0 && (
              <button
                type="button"
                className={extractPanelOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-pill'}
                aria-label={t('settings.mindShell.extractBtnAria')}
                title={t('settings.mindShell.extractBtnTitle')}
                onClick={() => {
                  setWritebackOpen(false)
                  setExtractPanelOpen((v) => !v)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="sparkles"
                  label={autoGenerating ? t('settings.mindShell.extractingLabel') : t('settings.mindShell.extractBtnLabel')}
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
              aria-label={mermaidPreview ? t('settings.mindShell.hideMermaidAria') : t('settings.mindShell.showMermaidAria')}
              title={mermaidPreview ? t('settings.mindShell.hideMermaidTitle') : t('settings.mindShell.showMermaidTitle')}
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                setMermaidPreview(mermaidPreview ? null : res.mermaid)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="fileText"
                label={mermaidPreview ? t('settings.mindShell.hideMermaidAria') : t('settings.mindShell.mermaidSourceLabel')}
                size={12}
              />
            </button>

            <button
              type="button"
              className={writebackOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
              aria-label={t('settings.mindShell.writebackAria')}
              title={t('settings.mindShell.writebackTitle')}
              onClick={() => {
                setExtractPanelOpen(false)
                setWritebackOpen((v) => !v)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="gitMerge"
                label={t('settings.mindShell.writebackLabel')}
                size={12}
              />
            </button>

            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('settings.mindShell.collabAria')}
              title={t('settings.mindShell.collabTitle')}
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                onInsertToComposer({
                  id: `mind:${activeMap.id}`,
                  label: t('settings.mindShell.collabChipLabel', { title: activeMap.title.slice(0, 14) }),
                  serializedBlock: `<readingspace-mindmap id="${activeMap.id}" title="${activeMap.title}">\n\`\`\`mermaid\n${res.mermaid}\n\`\`\`\n</readingspace-mindmap>\n${collabInstruction}\n${t('settings.mindShell.collabPromptNote', { id: activeMap.id })}`,
                })
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="arrowUpRight"
                label={t('settings.mindShell.collabLabel')}
                size={12}
              />
            </button>

            {confirmDeleteMap ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  disabled={deletingMap || !canDeleteInDsh}
                  aria-label={t('settings.mindShell.confirmDeleteAria')}
                  title={t('settings.mindShell.confirmDeleteTitle')}
                  onClick={() => void handleDeleteActiveMindMap()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={deletingMap ? t('settings.mindShell.deletingLabel') : t('settings.mindShell.confirmDeleteLabel')}
                    size={12}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  disabled={deletingMap}
                  aria-label={t('settings.mindShell.cancelDeleteAria')}
                  title={t('settings.mindShell.cancelDeleteAria')}
                  onClick={() => setConfirmDeleteMap(false)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="rs-btn rs-btn-danger-outline"
                disabled={!canDeleteInDsh}
                aria-label={t('settings.mindShell.deleteMapAria')}
                title={
                  canDeleteInDsh
                    ? t('settings.mindShell.deleteMapTitle', { title: activeMap.title })
                    : t('settings.mindShell.deleteMapExternalDisabledTitle')
                }
                onClick={() => setConfirmDeleteMap(true)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('settings.mindShell.deleteMapAria')} size={12} />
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
                <span>{t('settings.mindShell.extractPanelTitle')}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.mindShell.extractPanelHint')}
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('settings.mindShell.closeExtractPanelAria')}
              title={t('settings.ai.collapseLabel')}
              onClick={() => setExtractPanelOpen(false)}
              style={{ padding: '3px 6px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12.5} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('settings.mindShell.step1Label')}</span>
              <ArchivePickerPopover
                ui={ui}
                archives={archives}
                value={sourceArchiveId}
                onChange={setSourceArchiveId}
                ariaLabel={t('settings.mindShell.step1Aria')}
                placeholder={t('settings.mindShell.step1Placeholder')}
                fullWidth
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('settings.mindShell.step2Label')}</span>
              <div className="rs-segmented">
                {(
                  [
                    ['full', 'reader', t('settings.mindShell.scopeFull')],
                    ...(epubChapters.length > 0 ? ([['chapters', 'toc', t('settings.mindShell.scopeChapters')]] as const) : []),
                    ['highlights', 'highlights', t('settings.mindShell.scopeHighlights')],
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
              <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('settings.mindShell.step3Label')}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="rs-input"
                  value={extractGranularity}
                  onChange={(e) => setExtractGranularity(e.target.value as 'concise' | 'detailed')}
                  style={{ width: 112 }}
                >
                  <option value="concise">{t('settings.mindShell.granularityConcise')}</option>
                  <option value="detailed">{t('settings.mindShell.granularityDetailed')}</option>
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
                  <option value="">{t('settings.mindShell.followDshDefaultModel')}</option>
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
                    <span>{ch.title || t('settings.mindShell.chapterFallback', { n: ch.index + 1 })}</span>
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
                <span>{t('settings.mindShell.autoGroupFramesLabel')}</span>
              </label>

              {activeMap && (
                <div className="rs-segmented" style={{ padding: 2 }}>
                  {(
                    [
                      ['new-map', 'plus', t('settings.mindShell.mountNewMap')],
                      ['append-current', 'gitMerge', t('settings.mindShell.mountAppendCurrent', { title: activeMap.title.slice(0, 10) })],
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
              aria-label={t('settings.mindShell.startExtractAria')}
              title={t('settings.mindShell.startExtractTitle')}
              onClick={() => void handleAutoGenerateFromBook()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="sparkles"
                label={autoGenerating ? t('settings.mindShell.extractingStructLabel') : t('settings.mindShell.startExtractLabel')}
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
              {t('settings.mindShell.writebackPanelTitle', { title: activeMap.title })}
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('settings.mindShell.closeWritebackPanelAria')}
              title={t('settings.ai.collapseLabel')}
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
            placeholder={t('settings.mindShell.writebackPlaceholder')}
            style={{ fontFamily: 'var(--rs-font-mono)', fontSize: 12 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="rs-segmented" style={{ padding: 2 }}>
              {(
                [
                  ['append', 'gitMerge', t('settings.mindShell.writebackAppend')],
                  ['replace', 'refresh', t('settings.mindShell.writebackReplace')],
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
              aria-label={t('settings.mindShell.applyWritebackAria')}
              title={t('settings.mindShell.applyWritebackTitle')}
              onClick={() => void handleApplyAiWriteback()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('settings.mindShell.applyWritebackLabel')} size={12} />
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
              label: t('settings.mindShell.collabSubtreeChipLabel', { text: subNode.text.slice(0, 12) }),
              serializedBlock: `<readingspace-mindmap-subtree mapId="${activeMap.id}" nodeId="${subNode.id}" mapTitle="${activeMap.title}">\n\`\`\`mermaid\n${serializeSubtreeMermaid(subNode)}\n\`\`\`\n</readingspace-mindmap-subtree>\n${t('settings.mindShell.collabSubtreePrompt', { mapTitle: activeMap.title, nodeText: subNode.text, mapId: activeMap.id, nodeId: subNode.id })}`,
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
          {t('settings.mindShell.emptyMapsHint')}
        </div>
      )}
    </div>
  )
}

const SETTINGS_TABS = [
  { id: 'appearance' as SettingsTabId, labelKey: 'settings.tabs.appearance', icon: 'palette' as RsIconName },
  { id: 'reading' as SettingsTabId, labelKey: 'settings.tabs.reading', icon: 'highlights' as RsIconName },
  { id: 'ai' as SettingsTabId, labelKey: 'settings.tabs.ai', icon: 'cpu' as RsIconName },
  { id: 'tts' as SettingsTabId, labelKey: 'settings.tabs.tts', icon: 'audio' as RsIconName },
  { id: 'storage' as SettingsTabId, labelKey: 'settings.tabs.storage', icon: 'folder' as RsIconName },
  { id: 'connectors' as SettingsTabId, labelKey: 'settings.tabs.connectors', icon: 'link' as RsIconName },
  { id: 'about' as SettingsTabId, labelKey: 'settings.tabs.about', icon: 'info' as RsIconName },
] as const

const READING_STATUS_LABEL_KEYS: Record<ReadingStatus, MessageKey> = {
  reading: 'settings.appearance.readingStatusReading',
  unread: 'settings.appearance.readingStatusUnread',
  finished: 'settings.appearance.readingStatusFinished',
}

const STATUS_ICON_LABEL_KEYS: Partial<Record<RsIconName, MessageKey>> = {
  reader: 'settings.appearance.statusIcons.reader',
  clock: 'settings.appearance.statusIcons.clock',
  check: 'settings.appearance.statusIcons.check',
  bookMarked: 'settings.appearance.statusIcons.bookMarked',
  star: 'settings.appearance.statusIcons.star',
  flame: 'settings.appearance.statusIcons.flame',
  target: 'settings.appearance.statusIcons.target',
  lightbulb: 'settings.appearance.statusIcons.lightbulb',
  sparkles: 'settings.appearance.statusIcons.sparkles',
  heart: 'settings.appearance.statusIcons.heart',
}

const PRESET_SWATCH_LABEL_KEYS: Record<string, MessageKey> = {
  '#0d9488': 'settings.reading.presetSwatches.quote',
  '#ea580c': 'settings.reading.presetSwatches.action',
  '#db2777': 'settings.reading.presetSwatches.counter',
  '#4f46e5': 'settings.reading.presetSwatches.definition',
  '#65a30d': 'settings.reading.presetSwatches.evidence',
  '#0284c7': 'settings.reading.presetSwatches.context',
  '#c026d3': 'settings.reading.presetSwatches.crosslink',
  '#64748b': 'settings.reading.presetSwatches.reference',
}

const DEFAULT_QUOTE_SWATCH_LABELS = new Set(
  LOCALE_IDS.map((l) => translate(l, 'settings.reading.presetSwatches.quote')),
)

const MIND_CARD_STYLE_KEYS: Record<MindCardStyle, { labelKey: MessageKey; descKey: MessageKey }> = {
  classic: { labelKey: 'settings.reading.mindCardStyles.classicLabel', descKey: 'settings.reading.mindCardStyles.classicDesc' },
  'minimal-underline': {
    labelKey: 'settings.reading.mindCardStyles.minimalUnderlineLabel',
    descKey: 'settings.reading.mindCardStyles.minimalUnderlineDesc',
  },
  'filled-pill': {
    labelKey: 'settings.reading.mindCardStyles.filledPillLabel',
    descKey: 'settings.reading.mindCardStyles.filledPillDesc',
  },
  'crisp-outline': {
    labelKey: 'settings.reading.mindCardStyles.crispOutlineLabel',
    descKey: 'settings.reading.mindCardStyles.crispOutlineDesc',
  },
  compact: { labelKey: 'settings.reading.mindCardStyles.compactLabel', descKey: 'settings.reading.mindCardStyles.compactDesc' },
}

const TTS_CLOUD_PRESET_KEYS: Record<TtsCloudPresetId, { labelKey: MessageKey; hintKey: MessageKey }> = {
  azure: { labelKey: 'settings.tts.presets.azureLabel', hintKey: 'settings.tts.presets.azureHint' },
  openai: { labelKey: 'settings.tts.presets.openaiLabel', hintKey: 'settings.tts.presets.openaiHint' },
  dashscope: { labelKey: 'settings.tts.presets.dashscopeLabel', hintKey: 'settings.tts.presets.dashscopeHint' },
  siliconflow: { labelKey: 'settings.tts.presets.siliconflowLabel', hintKey: 'settings.tts.presets.siliconflowHint' },
  custom: { labelKey: 'settings.tts.presets.customLabel', hintKey: 'settings.tts.presets.customHint' },
}

export function SettingsSpaceView({
  overview,
  config,
  onConfigSaved,
  uiStore,
  onReloadOverview,
  onInsertToComposer,
}: SpaceCommonProps & {
  config: ReadingSpacePluginConfig | null
  onConfigSaved: (cfg: ReadingSpacePluginConfig) => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)
  const { t, locale } = useI18n()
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
  const [newColorLabel, setNewColorLabel] = useState(() => t('settings.reading.presetSwatches.quote'))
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
    config?.aiPrompts?.quoteFollowUpPrefix ?? ui.aiPrompts?.quoteFollowUpPrefix ?? t('settings.ai.defaultQuotePrefix'),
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
        setQuotePrefixDraft(config.aiPrompts.quoteFollowUpPrefix ?? t('settings.ai.defaultQuotePrefix'))
        setMindAutoPrompt(config.aiPrompts.mindMapAutoGenPrompt)
        setReviewQuizPrompt(config.aiPrompts.reviewQuizPrompt)
        setMindCollabPrompt(config.aiPrompts.mindMapCollabPrompt)
      }
    }
  }, [config, t])

  useEffect(() => {
    setNewColorLabel((prev) => (DEFAULT_QUOTE_SWATCH_LABELS.has(prev) ? t('settings.reading.presetSwatches.quote') : prev))
  }, [locale, t])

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
    const matchedThemeMeta = RS_THEME_DEFINITIONS.find((th) => th.id === nextTheme)
    void patchConfig(
      { uiSkin, theme: nextTheme },
      t('settings.appearance.skinSaved', { skin: skinName, theme: matchedThemeMeta?.name || nextTheme }),
    )
  }

  const handleSelectTheme = (theme: RsThemeId, name: string) => {
    uiStore.setTheme(theme)
    void patchConfig({ theme }, t('settings.appearance.themeSaved', { name }))
  }

  const handleSelectColorMode = (colorMode: RsColorMode, label: string) => {
    uiStore.setColorMode(colorMode)
    void patchConfig({ colorMode }, t('settings.appearance.colorModeSaved', { label }))
  }

  const handleSelectLanguage = (language: LanguagePreference) => {
    uiStore.setLanguage(language, false)
    const nextLocale = i18nStore.getResolvedLocale()
    const langNameKey: MessageKey =
      language === 'zh-CN'
        ? 'common.language.zhCN'
        : language === 'en'
          ? 'common.language.en'
          : language === 'ja'
            ? 'common.language.ja'
            : 'common.language.auto'
    const langLabel = translateDynamic(nextLocale, langNameKey)
    void patchConfig(
      { language },
      translate(nextLocale, 'settings.appearance.languageSaved', { lang: langLabel }),
    )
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
        await patchConfig({ quickTemplates: next }, t('settings.ai.templatesReorderedToast'))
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
    const updatedList = effectiveTemplates.map((item) =>
      item.id === editingTplId
        ? {
            ...item,
            label: editTplLabel.trim(),
            shortLabel: editTplShortLabel.trim() || editTplLabel.trim().slice(0, 4),
            engine: editTplEngine,
            prompt: editTplPrompt,
          }
        : item,
    )
    setEditingTplId(null)
    await patchConfig({ quickTemplates: updatedList }, t('settings.ai.templateSavedToast'))
  }

  const handleTemplateInlineModelChange = async (tpl: QuickQueryTemplate, rawKey: string) => {
    const nextRoute = parseRouteKey(rawKey)
    const updatedList = effectiveTemplates.map((item) =>
      item.id === tpl.id ? { ...item, modelOverride: nextRoute } : item,
    )
    await patchConfig(
      { quickTemplates: updatedList },
      nextRoute
        ? t('settings.ai.templateModelSetToast', { label: tpl.label, model: nextRoute.model })
        : t('settings.ai.templateModelResetToast', { label: tpl.label }),
    )
  }

  const handleAddPaletteColor = async () => {
    const cleanHex = newColorHex.trim().toLowerCase()
    if (!/^#[0-9a-f]{6}$/.test(cleanHex)) {
      uiStore.showToast(t('settings.reading.invalidHexToast'))
      return
    }
    if (paletteDraft.length >= 12) {
      uiStore.showToast(t('settings.reading.maxColorsToast'))
      return
    }
    const id = `c-${cleanHex}` as HighlightColor
    if (paletteDraft.some((p) => p.id === id)) {
      uiStore.showToast(t('settings.reading.colorExistsToast'))
      return
    }
    const resolvedLabel = newColorLabel.trim() || t('workbench.highlightColors.customDefault')
    const nextPalette: HighlightPaletteItem[] = [
      ...paletteDraft,
      {
        id,
        label: resolvedLabel,
        hex: cleanHex,
        builtin: false,
      },
    ]
    setPaletteDraft(nextPalette)
    setAddingCustomColor(false)
    await patchConfig({ highlightPalette: nextPalette }, t('settings.reading.colorAddedToast', { label: resolvedLabel }))
  }

  const handleRemovePaletteColor = async (id: HighlightColor) => {
    const nextPalette = paletteDraft.filter((p) => p.id !== id)
    setPaletteDraft(nextPalette)
    await patchConfig({ highlightPalette: nextPalette }, t('settings.reading.removeCustomColorToast'))
  }

  const handleCopyCompanionUrl = async () => {
    const st = (await uiStore.refreshEdgeCompanionStatus(true)) ?? ui.edgeCompanion
    if (!st?.companionUrl) {
      uiStore.showToast(t('settings.tts.copyServiceUrlFailedToast'))
      return
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(st.companionUrl)
      uiStore.showToast(t('settings.tts.copyServiceUrlSuccessToast'))
    }
  }

  const handleResetBuiltinTemplates = async () => {
    const customOnly = effectiveTemplates.filter((item) => !item.builtin)
    const restored = [
      ...CLIENT_DEFAULT_QUICK_TEMPLATES.map((item) => ({ ...item })),
      ...customOnly,
    ]
    setEditingTplId(null)
    await patchConfig({ quickTemplates: restored }, t('settings.ai.resetTemplatesToast'))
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
    await patchConfig({ quickTemplates: [...effectiveTemplates, added] }, t('settings.ai.templateAddedToast', { label: added.label }))
    setNewTplLabel('')
    setNewTplPrompt('')
  }

  const handleToggleTemplate = async (id: string) => {
    const list = effectiveTemplates.map((item) =>
      item.id === id ? { ...item, enabled: !item.enabled } : item,
    )
    await patchConfig({ quickTemplates: list })
  }

  const handleDeleteTemplate = async (id: string) => {
    const list = effectiveTemplates.filter((item) => item.id !== id)
    if (editingTplId === id) setEditingTplId(null)
    await patchConfig({ quickTemplates: list }, t('settings.ai.templateDeletedToast'))
  }

  const handleSaveGlobalAiPrompts = async () => {
    const nextPrompts: AiPromptsConfig = {
      mindMapAutoGenPrompt: mindAutoPrompt.trim() || CLIENT_DEFAULT_AI_PROMPTS.mindMapAutoGenPrompt,
      reviewQuizPrompt: reviewQuizPrompt.trim() || CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt,
      mindMapCollabPrompt: mindCollabPrompt.trim() || CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt,
      quoteFollowUpPrefix: quotePrefixDraft,
    }
    await patchConfig({ aiPrompts: nextPrompts }, t('settings.ai.globalPromptsSavedToast'))
  }

  const handleResetGlobalAiPrompts = async () => {
    const defaultPrefix = t('settings.ai.defaultQuotePrefix')
    setQuotePrefixDraft(defaultPrefix)
    setMindAutoPrompt(CLIENT_DEFAULT_AI_PROMPTS.mindMapAutoGenPrompt)
    setReviewQuizPrompt(CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt)
    setMindCollabPrompt(CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt)
    await patchConfig(
      { aiPrompts: { ...CLIENT_DEFAULT_AI_PROMPTS, quoteFollowUpPrefix: defaultPrefix } },
      t('settings.ai.resetGlobalPromptsToast'),
    )
  }

  const handleToggleObsidian = async (enabled: boolean) => {
    setConfirmPurgeObsidian(false)
    const disableToast =
      importedObsidianCount > 0
        ? t('settings.connectors.obsDisabledWithImportsToast', { count: importedObsidianCount })
        : t('settings.connectors.obsDisabledStandaloneToast')
    await patchConfig(
      { integrations: { obsidianEnabled: enabled } },
      enabled ? t('settings.connectors.obsEnabledToast') : disableToast,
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
          ? t('settings.connectors.obsPurgedToast', { count: res.removedHighlights })
          : t('settings.connectors.obsNothingToPurgeToast'),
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
    uiStore.showToast(t('settings.connectors.obsScanDoneToast', { count: scanned.vaults.length }))
  }

  const handleRunModeBSync = async (direction: 'import' | 'export' | 'both') => {
    if (!obsPathInput.trim()) {
      uiStore.showToast(t('settings.connectors.obsPathRequiredToast'))
      return
    }
    setSyncing(true)
    try {
      await patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } })
      const res = await rsApi.syncObsidianVault(obsPathInput.trim(), direction)
      uiStore.showToast(
        t('settings.connectors.obsSyncDoneToast', {
          imported: res.importedHighlights,
          exported: res.exportedHighlights,
        }),
      )
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncing(false)
    }
  }

  const handleFetchDidaProjects = async () => {
    if (!didaTokenDraft.trim()) {
      uiStore.showToast(t('settings.connectors.didaTokenRequiredToast'))
      return
    }
    setLoadingDidaProjects(true)
    try {
      const res = await rsApi.didaListProjects({
        didaServer: didaServerDraft,
        didaAccessToken: didaTokenDraft.trim(),
      })
      setDidaProjects(res.projects)
      uiStore.showToast(t('settings.connectors.didaProjectsLoadedToast', { count: res.projects.length }))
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
    uiStore.showToast(t('settings.storage.exportJsonToast'))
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
      uiStore.showToast(t('settings.storage.exportZipToast'))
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
        t('settings.storage.restoreDoneToast', {
          mode:
            res.result.mode === 'replace'
              ? t('settings.storage.restoreModeReplace')
              : t('settings.storage.restoreModeMerge'),
          archives: res.result.counts.archives,
          files: res.result.restoredFiles,
          highlights: res.result.counts.highlights,
          mindMaps: res.result.counts.mindMaps,
        }),
      )
    } catch (err) {
      uiStore.showToast(
        t('settings.storage.restoreFailedToast', {
          reason: err instanceof Error ? err.message : String(err),
        }),
      )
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
    ? t('settings.ai.defaultModelWithRoute', {
        route: `${ui.dshDefaultRoute.provider}/${ui.dshDefaultRoute.model}`,
      })
    : t('settings.ai.defaultModelSimple')

  return (
    <div ref={settingsRoot} style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 900 }}>
      {/* Obsidian-Inspired 7-Tab Horizontal Settings Header (Zero Endless Vertical Scrolling!) */}
      <div className="rs-settings-tabs" role="tablist" aria-label={t('settings.tabs.tablistAria')}>
        {SETTINGS_TABS.map((tab) => {
          const active = activeTab === tab.id
          const tabLabel = t(tab.labelKey)
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={tabLabel}
              title={tabLabel}
              className="rs-settings-tab"
              data-active={active ? 'true' : 'false'}
              onClick={() => setActiveTab(tab.id)}
            >
              <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={tab.icon} label={tabLabel} size={13.5} />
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
            title={t('settings.appearance.sectionTitle')}
            actions={
              <div className="rs-segmented">
                {(
                  [
                    ['auto', 'monitor', t('settings.appearance.colorModeAuto')],
                    ['light', 'sun', t('settings.appearance.colorModeAlwaysLight')],
                    ['dark', 'moon', t('settings.appearance.colorModeAlwaysDark')],
                  ] as const
                ).map(([m, ic, label]) => (
                  <button
                    key={m}
                    type="button"
                    className="rs-segmented-item"
                    data-active={ui.colorMode === m ? 'true' : 'false'}
                    aria-label={label}
                    title={t('settings.appearance.colorModeTitle', { label })}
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
            {t('settings.appearance.decoupledIntro')}
          </div>

          {/* Layer 1: 3 Distinct Structural UI Skins (#34 Plan A) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 650 }}>{t('settings.appearance.skinHeading')}</span>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.appearance.currentSkin', {
                  name: RS_SKIN_DEFINITIONS.find((s) => s.id === ui.uiSkin)?.name || RS_SKIN_DEFINITIONS[0].name,
                })}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {RS_SKIN_DEFINITIONS.map((sk) => {
                const active = ui.uiSkin === sk.id
                const activePaletteMeta =
                  RS_THEME_DEFINITIONS.find((th) => th.id === (active ? ui.theme : sk.defaultTheme)) ??
                  RS_THEME_DEFINITIONS[0]
                return (
                  <button
                    key={sk.id}
                    type="button"
                    data-testid={`settings-skin-card-${sk.id}`}
                    aria-label={t('settings.appearance.selectSkinAria', { name: sk.name })}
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
              <span style={{ fontSize: 13, fontWeight: 650 }}>{t('settings.appearance.themeHeading')}</span>
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.appearance.currentTheme', {
                  name: RS_THEME_DEFINITIONS.find((th) => th.id === ui.theme)?.name || RS_THEME_DEFINITIONS[0].name,
                })}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 9 }}>
              {RS_THEME_DEFINITIONS.map((th) => {
                const active = ui.theme === th.id
                const isDark = resolvedScheme === 'dark'
                const miniCanvas = isDark ? th.preview.darkCanvas : th.preview.canvas
                const miniSurface = isDark ? '#222126' : th.preview.surface
                return (
                  <button
                    key={th.id}
                    type="button"
                    data-testid={`settings-theme-card-${th.id}`}
                    aria-label={t('settings.appearance.selectThemeAria', { name: th.name })}
                    title={`${th.name} · ${th.tagline}`}
                    onClick={() => handleSelectTheme(th.id, th.name)}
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
                          <div style={{ width: 22, height: 9, borderRadius: 3, background: th.preview.primary }} />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <span style={{ width: 13, height: 5, borderRadius: 2, background: th.preview.accent }} />
                            <span style={{ width: 9, height: 5, borderRadius: 2, background: th.preview.accent, opacity: 0.55 }} />
                            <span style={{ width: 7, height: 5, borderRadius: 2, background: th.preview.accent, opacity: 0.28 }} />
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
                          <span style={{ fontWeight: 600, fontSize: 12.5 }}>{th.name}</span>
                          {active && ui.buttonDisplayMode !== 'text' && (
                            <SpaceIcon uiStore={uiStore} name="check" size={12.5} style={{ color: 'var(--rs-accent)' }} />
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', marginTop: 2, lineHeight: 1.4 }}>{th.tagline}</div>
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
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.language')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('settings.appearance.languageHint')}</div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['auto', 'common.language.auto'],
                  ['zh-CN', 'common.language.zhCN'],
                  ['en', 'common.language.en'],
                  ['ja', 'common.language.ja'],
                ] as Array<[LanguagePreference, MessageKey]>
              ).map(([lang, key]) => {
                const active = (config?.language ?? ui.language) === lang
                return (
                  <button
                    key={lang}
                    type="button"
                    className="rs-segmented-item"
                    data-active={active ? 'true' : 'false'}
                    aria-label={translateDynamic(i18nStore.getResolvedLocale(), key)}
                    title={t('settings.appearance.languageOptionTitle', {
                      label: t('settings.appearance.language'),
                      value: translateDynamic(i18nStore.getResolvedLocale(), key),
                    })}
                    onClick={() => handleSelectLanguage(lang)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="languages"
                      label={translateDynamic(i18nStore.getResolvedLocale(), key)}
                      size={12}
                    />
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.iconStyleHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('settings.appearance.iconStyleHint')}</div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['lucide', t('settings.appearance.iconStyleLucideFull')],
                  ['emoji', t('settings.appearance.iconStyleEmojiFull')],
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
                    title={t('settings.appearance.iconStyleSwitchTitle', { label })}
                    onClick={() => {
                      uiStore.setIconStyle(styleKey)
                      void patchConfig({ iconStyle: styleKey }, t('settings.appearance.iconStyleSaved', { label }))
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.buttonDisplayHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.appearance.buttonDisplayHint')}
              </div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['both', 'layout', t('settings.appearance.buttonDisplayBoth')],
                  ['icon', 'eye', t('settings.appearance.buttonDisplayIconFull')],
                  ['text', 'type', t('settings.appearance.buttonDisplayTextFull')],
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
                    title={t('settings.appearance.buttonDisplaySwitchTitle', { label })}
                    onClick={() => {
                      uiStore.setButtonDisplayMode(m)
                      void patchConfig({ buttonDisplayMode: m }, t('settings.appearance.buttonDisplaySaved', { label }))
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

          <ToolbarVisibilityOverviewPanel uiStore={uiStore} />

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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.presentationHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{t('settings.appearance.presentationHint')}</div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['workspace', 'fullscreen', t('settings.appearance.presentationWorkspace')],
                  ['companion', 'sidebar', t('settings.appearance.presentationCompanion')],
                ] as const
              ).map(([mode, iconName, label]) => (
                <button
                  key={mode}
                  type="button"
                  className="rs-segmented-item"
                  data-active={config?.defaultPresentation === mode ? 'true' : 'false'}
                  aria-label={label}
                  title={t('settings.appearance.presentationTitle', { label })}
                  onClick={() => void patchConfig({ defaultPresentation: mode }, t('settings.appearance.presentationSaved', { label }))}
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.miniDockHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.appearance.miniDockHint')}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="rs-segmented">
                {(
                  [
                    [true, 'pin', t('settings.appearance.miniDockPersistOn')],
                    [false, 'eyeOff', t('settings.appearance.miniDockPersistOff')],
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
                          persistVal ? t('settings.appearance.miniDockPersistOnToast') : t('settings.appearance.miniDockPersistOffToast'),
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
                    ['bottom-right', t('settings.appearance.cornerBottomRight')],
                    ['top-right', t('settings.appearance.cornerTopRight')],
                    ['bottom-left', t('settings.appearance.cornerBottomLeft')],
                    ['top-left', t('settings.appearance.cornerTopLeft')],
                  ] as Array<[import('../../core/types.ts').MiniDockChatCorner, string]>
                ).map(([cornerKey, lb]) => {
                  const active = (config?.miniDockChatCorner ?? ui.miniDockChatCorner) === cornerKey
                  return (
                    <button
                      key={cornerKey}
                      type="button"
                      className="rs-segmented-item"
                      data-active={active ? 'true' : 'false'}
                      aria-label={t('settings.appearance.cornerAria', { corner: lb })}
                      title={t('settings.appearance.cornerTitle', { corner: lb })}
                      onClick={() => {
                        uiStore.setMiniDockChatCorner(cornerKey, false)
                        void patchConfig({ miniDockChatCorner: cornerKey }, t('settings.appearance.cornerSaved', { corner: lb }))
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.archiveViewHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.appearance.archiveViewHint')}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="rs-segmented">
                {(
                  [
                    ['card', 'layoutGrid', t('settings.appearance.archiveViewCard')],
                    ['list', 'toc', t('settings.appearance.archiveViewList')],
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
                      title={t('settings.appearance.archiveViewTitle', { label: lb })}
                      onClick={() => {
                        uiStore.setArchiveViewMode(vMode, false)
                        void patchConfig({ archiveViewMode: vMode }, t('settings.appearance.archiveViewSaved', { label: lb }))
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
                    ['gallery', 'layout', t('settings.appearance.archiveCardGallery')],
                    ['classic', 'gauge', t('settings.appearance.archiveCardClassic')],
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
                      title={t('settings.appearance.archiveCardTitle', { label: lb })}
                      onClick={() => {
                        uiStore.setArchiveCardStyle(cStyle, false)
                        void patchConfig({ archiveCardStyle: cStyle }, t('settings.appearance.archiveCardSaved', { label: lb }))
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
                <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.readingStatusHeading')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {t('settings.appearance.readingStatusHint')}
                </div>
              </div>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('settings.appearance.readingStatusResetAria')}
                title={t('settings.appearance.readingStatusResetTitle')}
                onClick={() => {
                  uiStore.setReadingStatusStyles(DEFAULT_READING_STATUS_STYLES, false)
                  void patchConfig(
                    { readingStatusStyles: DEFAULT_READING_STATUS_STYLES },
                    t('settings.appearance.readingStatusResetToast'),
                  )
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('settings.appearance.readingStatusResetLabel')} size={11.5} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(265px, 100%), 1fr))', gap: 8 }}>
              {(['reading', 'unread', 'finished'] as Array<ReadingStatus>).map((stKey) => {
                const curMap = normalizeReadingStatusStyles(config?.readingStatusStyles ?? ui.readingStatusStyles)
                const vis = resolveReadingStatusVisual(stKey, curMap)
                const statusLabel = translateDynamic(locale, READING_STATUS_LABEL_KEYS[stKey])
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
                        <span>{statusLabel}</span>
                      </span>

                      <label
                        title={t('settings.appearance.readingStatusColorPickerTitle', { label: statusLabel })}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--rs-ink-3)', cursor: 'pointer' }}
                      >
                        <input
                          type="color"
                          aria-label={t('settings.appearance.readingStatusColorAria', { label: statusLabel })}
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
                            aria-label={t('settings.appearance.readingStatusSetColorAria', { label: statusLabel, hex })}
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
                        const iconKey = STATUS_ICON_LABEL_KEYS[opt.icon]
                        const iconLabel = iconKey ? translateDynamic(locale, iconKey) : opt.label
                        return (
                          <button
                            key={opt.icon}
                            type="button"
                            className="rs-btn rs-btn-pill"
                            data-active={activeIcon ? 'true' : 'false'}
                            aria-label={t('settings.appearance.readingStatusSetIconAria', { status: statusLabel, icon: iconLabel })}
                            title={t('settings.appearance.readingStatusIconTitle', { icon: iconLabel })}
                            onClick={() => applyStatusPatch(vis.color, opt.icon)}
                            style={{ height: 23, padding: '0 6px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon={opt.icon}
                              label={iconLabel}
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.appearance.navResetHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.appearance.navResetHint')}
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('settings.appearance.navResetAria')}
              title={t('settings.appearance.navResetTitle')}
              onClick={() => {
                uiStore.setNavTabsConfig(CLIENT_DEFAULT_NAV_TAB_ORDER, [])
                void patchConfig(
                  {
                    navTabOrder: CLIENT_DEFAULT_NAV_TAB_ORDER,
                    hiddenNavTabs: [],
                    toolbarHiddenItems: {},
                  },
                  t('settings.appearance.navResetToast'),
                )
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="undo"
                label={t('settings.appearance.navResetLabel')}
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
                  {t('settings.reading.paletteHeading', { count: paletteDraft.length })}
                </div>
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  {t('settings.reading.paletteHint')}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {paletteDraft.length < 12 && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={addingCustomColor ? 'true' : 'false'}
                    aria-label={addingCustomColor ? t('settings.reading.collapsePickerAria') : t('settings.reading.addColorAria')}
                    title={addingCustomColor ? t('settings.reading.collapsePickerTitle') : t('settings.reading.addColorTitle')}
                    onClick={() => setAddingCustomColor((v) => !v)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="plus"
                      label={addingCustomColor ? t('settings.reading.collapsePickerAria') : t('settings.reading.addColorAria')}
                      size={11.5}
                    />
                  </button>
                )}
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('settings.reading.resetPaletteAria')}
                  title={t('settings.reading.resetPaletteTitle')}
                  onClick={() => {
                    const defaultLabels = getDefaultColorLabels(locale)
                    const resetPalette = DEFAULT_HIGHLIGHT_PALETTE.map((p) => ({
                      ...p,
                      label: resolveHighlightColorLabel(p.id, p.label, locale),
                    }))
                    setPaletteDraft(resetPalette)
                    setAddingCustomColor(false)
                    void patchConfig(
                      {
                        colorLabels: defaultLabels,
                        highlightPalette: resetPalette,
                      },
                      t('settings.reading.resetPaletteToast'),
                    )
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('settings.reading.resetPaletteLabel')} size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label={t('settings.reading.savePaletteAria')}
                  title={t('settings.reading.savePaletteTitle')}
                  onClick={() => {
                    const normalizedToSave = paletteDraft.map((p) => ({
                      ...p,
                      label: p.label.trim() ? p.label : resolveHighlightColorLabel(p.id, p.label, locale),
                    }))
                    setPaletteDraft(normalizedToSave)
                    void patchConfig({ highlightPalette: normalizedToSave }, t('settings.reading.savePaletteToast'))
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('settings.reading.savePaletteLabel')} size={12} />
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(246px, 100%), 1fr))', gap: 8 }}>
              {paletteDraft.map((item) => {
                const row = getPaletteOrder(item.id)
                const resolvedLabel = resolveHighlightColorLabel(item.id, item.label, locale)
                const inputLabel = item.label === '' ? '' : resolvedLabel
                const reorderProps = { row, label: resolvedLabel, mode: ui.buttonDisplayMode, iconStyle: ui.iconStyle }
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
                      title={item.builtin ? t('settings.reading.builtinColorTitle') : item.hex}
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
                      value={inputLabel}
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
                        aria-label={t('settings.reading.removeCustomColorAria', { label: resolvedLabel })}
                        title={t('settings.reading.removeCustomColorTitle')}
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
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', fontWeight: 600 }}>{t('settings.reading.presetSwatchesLabel')}</span>
                  {PRESET_CUSTOM_PALETTE_SWATCHES.map((sw) => {
                    const exists = paletteDraft.some((p) => p.id === `c-${sw.hex.toLowerCase()}`)
                    const selected = newColorHex.toLowerCase() === sw.hex.toLowerCase()
                    const swatchKey = PRESET_SWATCH_LABEL_KEYS[sw.hex.toLowerCase()]
                    const swatchLabel = swatchKey ? translateDynamic(locale, swatchKey) : sw.suggestedLabel
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        disabled={exists}
                        aria-label={t('settings.reading.presetSwatchAria', { label: swatchLabel })}
                        title={swatchLabel}
                        onClick={() => {
                          setNewColorHex(sw.hex)
                          setNewColorLabel(swatchLabel)
                        }}
                        className="rs-btn rs-btn-pill"
                        data-active={selected ? 'true' : 'false'}
                        style={{ padding: '3px 8px', fontSize: 11, opacity: exists ? 0.42 : 1 }}
                      >
                        <span style={{ width: 9, height: 9, borderRadius: '50%', background: sw.hex, flexShrink: 0 }} />
                        {ui.buttonDisplayMode !== 'icon' && <span>{swatchLabel}</span>}
                      </button>
                    )
                  })}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('settings.reading.freeColorLabel')}</span>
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
                    placeholder={t('settings.reading.customColorPlaceholder')}
                    maxLength={14}
                    style={{ flex: 1, minWidth: 160, fontSize: 12 }}
                  />

                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={t('settings.reading.addToPaletteLabel')}
                    title={t('settings.reading.addToPaletteTitle')}
                    onClick={() => void handleAddPaletteColor()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('settings.reading.addToPaletteLabel')} size={12} />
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
              <div style={{ fontSize: 14, fontWeight: 600 }}>{t('settings.reading.mindCardHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.reading.mindCardHint')}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 8 }}>
              {MIND_CARD_STYLE_OPTIONS.map((opt) => {
                const currentStyle: MindCardStyle =
                  config?.defaultMindCardStyle ?? ui.defaultMindCardStyle ?? 'classic'
                const active = currentStyle === opt.id
                const styleKeys = MIND_CARD_STYLE_KEYS[opt.id]
                const styleLabel = styleKeys ? translateDynamic(locale, styleKeys.labelKey) : opt.label
                const styleDesc = styleKeys ? translateDynamic(locale, styleKeys.descKey) : opt.desc
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={t('settings.reading.mindCardAria', { label: styleLabel })}
                    title={`${styleLabel} · ${styleDesc}`}
                    onClick={() => {
                      uiStore.setDefaultMindCardStyle(opt.id, false)
                      void patchConfig({ defaultMindCardStyle: opt.id }, t('settings.reading.mindCardSaved', { label: styleLabel }))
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
                        <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="mind" label={styleLabel} size={13} />
                      </span>
                      {active && ui.buttonDisplayMode !== 'text' && (
                        <SpaceIcon uiStore={uiStore} name="check" size={12} style={{ color: 'var(--rs-accent)' }} />
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.4 }}>{styleDesc}</div>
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
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t('settings.reading.synapseConvertHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.reading.synapseConvertHint')}
              </div>
            </div>
            <div className="rs-segmented">
              {(
                [
                  ['ask', 'helpCircle', t('settings.reading.synapseConvertAsk')],
                  ['move', 'archiveRestore', t('settings.reading.synapseConvertMove')],
                  ['keep', 'copy', t('settings.reading.synapseConvertKeep')],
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
                        t('settings.reading.synapseConvertSaved', { label: lb }),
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
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t('settings.reading.sortSectionHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.reading.sortSectionHint')}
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
                <span style={{ fontSize: 12, fontWeight: 600 }}>{t('settings.reading.archiveSortLabel')}</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select
                    className="rs-input"
                    aria-label={t('settings.reading.archiveSortAria')}
                    value={config?.archiveSortBy ?? ui.archiveSortBy}
                    onChange={(e) => {
                      const nextBy = e.target.value as ArchiveSortBy
                      const curOrder: SortDirection = config?.archiveSortOrder ?? ui.archiveSortOrder
                      uiStore.setArchiveSortPrefs(nextBy, curOrder, false)
                      void patchConfig({ archiveSortBy: nextBy }, t('settings.reading.archiveSortSaved'))
                    }}
                    style={{ flex: 1, minWidth: 0, fontSize: 12 }}
                  >
                    <option value="lastRead">{t('settings.reading.archiveSortLastRead')}</option>
                    <option value="createdAt">{t('settings.reading.archiveSortCreatedAt')}</option>
                    <option value="progress">{t('settings.reading.archiveSortProgress')}</option>
                    <option value="noteCount">{t('settings.reading.archiveSortNoteCount')}</option>
                    <option value="readingTime">{t('settings.reading.archiveSortReadingTime')}</option>
                    <option value="title">{t('settings.reading.archiveSortTitle')}</option>
                  </select>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('settings.reading.archiveSortOrderAria')}
                    title={t('settings.reading.sortOrderToggleTitle')}
                    onClick={() => {
                      const curBy: ArchiveSortBy = config?.archiveSortBy ?? ui.archiveSortBy
                      const curOrder: SortDirection = config?.archiveSortOrder ?? ui.archiveSortOrder
                      const nextOrder: SortDirection = curOrder === 'asc' ? 'desc' : 'asc'
                      uiStore.setArchiveSortPrefs(curBy, nextOrder, false)
                      void patchConfig(
                        { archiveSortOrder: nextOrder },
                        t('settings.reading.archiveSortOrderSaved', {
                          dir: nextOrder === 'asc' ? t('settings.reading.sortAsc') : t('settings.reading.sortDesc'),
                        }),
                      )
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={(config?.archiveSortOrder ?? ui.archiveSortOrder) === 'asc' ? 'arrowUp' : 'arrowDown'}
                      label={(config?.archiveSortOrder ?? ui.archiveSortOrder) === 'asc' ? t('settings.reading.sortAsc') : t('settings.reading.sortDesc')}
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
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{t('settings.reading.highlightViewHeading')}</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      {(
                        [
                          ['card', 'layout', t('settings.reading.highlightViewCard')],
                          ['list', 'listOrdered', t('settings.reading.highlightViewList')],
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
                            aria-label={t('settings.reading.highlightViewAria', { label: lb })}
                            title={t('settings.reading.highlightViewTitle', { label: lb })}
                            onClick={() => {
                              uiStore.setHighlightViewMode(vMode, false)
                              void patchConfig({ highlightViewMode: vMode }, t('settings.reading.highlightViewSaved', { label: lb }))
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
                            ['grid', 'layoutGrid', t('settings.reading.highlightLayoutGrid')],
                            ['masonry', 'columns', t('settings.reading.highlightLayoutMasonry')],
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
                              aria-label={t('settings.reading.highlightLayoutAria', { label: lb })}
                              title={t('settings.reading.highlightLayoutTitle', { label: lb })}
                              onClick={() => {
                                uiStore.setHighlightCardLayout(layKey, false)
                                void patchConfig({ highlightCardLayout: layKey }, t('settings.reading.highlightLayoutSaved', { label: lb }))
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
                <span style={{ fontSize: 12, fontWeight: 600 }}>{t('settings.reading.highlightSortLabel')}</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select
                    className="rs-input"
                    aria-label={t('settings.reading.highlightSortAria')}
                    value={config?.highlightSortBy ?? ui.highlightSortBy}
                    onChange={(e) => {
                      const nextBy = e.target.value as HighlightSortBy
                      const curOrder: SortDirection = config?.highlightSortOrder ?? ui.highlightSortOrder
                      uiStore.setHighlightSortPrefs(nextBy, curOrder, false)
                      void patchConfig({ highlightSortBy: nextBy }, t('settings.reading.highlightSortSaved'))
                    }}
                    style={{ flex: 1, minWidth: 0, fontSize: 12 }}
                  >
                    <option value="updated">{t('settings.reading.highlightSortUpdated')}</option>
                    <option value="created">{t('settings.reading.highlightSortCreated')}</option>
                    <option value="bookOrder">{t('settings.reading.highlightSortBookOrder')}</option>
                    <option value="commentCount">{t('settings.reading.highlightSortCommentCount')}</option>
                  </select>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('settings.reading.highlightSortOrderAria')}
                    title={t('settings.reading.sortOrderToggleTitle')}
                    onClick={() => {
                      const curBy: HighlightSortBy = config?.highlightSortBy ?? ui.highlightSortBy
                      const curOrder: SortDirection = config?.highlightSortOrder ?? ui.highlightSortOrder
                      const nextOrder: SortDirection = curOrder === 'asc' ? 'desc' : 'asc'
                      uiStore.setHighlightSortPrefs(curBy, nextOrder, false)
                      void patchConfig(
                        { highlightSortOrder: nextOrder },
                        t('settings.reading.highlightSortOrderSaved', {
                          dir: nextOrder === 'asc' ? t('settings.reading.sortAsc') : t('settings.reading.sortDesc'),
                        }),
                      )
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={(config?.highlightSortOrder ?? ui.highlightSortOrder) === 'asc' ? 'arrowUp' : 'arrowDown'}
                      label={(config?.highlightSortOrder ?? ui.highlightSortOrder) === 'asc' ? t('settings.reading.sortAsc') : t('settings.reading.sortDesc')}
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
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('settings.reading.timestampHeading')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {t('settings.reading.timestampHint')}
                </div>
              </div>
              <div className="rs-segmented">
                {(
                  [
                    [false, 'eyeOff', t('settings.reading.timestampHide')],
                    [true, 'clock', t('settings.reading.timestampShow')],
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
                          showTs ? t('settings.reading.timestampShownToast') : t('settings.reading.timestampHiddenToast'),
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
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('settings.reading.cardTagsHeading')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {t('settings.reading.cardTagsHint')}
                </div>
              </div>
              <div className="rs-segmented">
                {(
                  [
                    [false, 'eyeOff', t('settings.reading.cardTagsCollapse')],
                    [true, 'tag', t('settings.reading.cardTagsShow')],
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
                          showTags ? t('settings.reading.cardTagsShownToast') : t('settings.reading.cardTagsCollapsedToast'),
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
          {config && (
            <NoteOrganizerSettingsSection
              config={config}
              uiStore={uiStore}
              save={patchConfig}
              onInsertToComposer={onInsertToComposer}
            />
          )}
          {config && <ChatPromptDirectorySettings config={config} uiStore={uiStore} save={patchConfig} />}
          <div data-rs-settings-section="ai-models">
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <SpaceIcon uiStore={uiStore} name="cpu" size={15.5} />
              <span>{t('settings.ai.sectionTitle')}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              {t('settings.ai.sectionHint')}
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
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('settings.ai.quickQueryModelLabel')}</span>
                <select
                  className="rs-input"
                  value={serializeRouteKey(config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)}
                  onChange={(e) => {
                    const route = parseRouteKey(e.target.value)
                    void patchConfig({ quickQueryModelOverride: route }, t('settings.ai.quickQueryModelSaved'))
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
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('settings.ai.mindMapModelLabel')}</span>
                <select
                  className="rs-input"
                  value={serializeRouteKey(config?.mindMapModelOverride ?? ui.mindMapModelOverride)}
                  onChange={(e) => {
                    const route = parseRouteKey(e.target.value)
                    void patchConfig({ mindMapModelOverride: route }, t('settings.ai.mindMapModelSaved'))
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
                <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.ai.unifiedModelHeading')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  {t('settings.ai.unifiedModelHint')}
                </div>
              </div>
              <div className="rs-segmented" role="group" aria-label={t('settings.ai.unifiedModelAria')}>
                {([
                  [true, 'layout', t('settings.ai.unifiedModelAll')],
                  [false, 'sliders', t('settings.ai.unifiedModelPerFeature')],
                ] as const).map(([unified, icon, label]) => (
                  <button
                    key={String(unified)}
                    type="button"
                    className="rs-segmented-item"
                    data-active={unifiedQuickModel === unified ? 'true' : 'false'}
                    aria-pressed={unifiedQuickModel === unified}
                    onClick={() => {
                      if (unifiedQuickModel !== unified) {
                        void patchConfig({ quickQueryUnifiedModel: unified }, t('settings.ai.unifiedModelSaved'))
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.ai.quotePrefixHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('settings.ai.quotePrefixHintBefore')}
                <code>{t('settings.ai.defaultQuotePrefix')}</code>
                {t('settings.ai.quotePrefixHintAfter')}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="text"
                className="rs-input"
                value={quotePrefixDraft}
                onChange={(e) => setQuotePrefixDraft(e.target.value)}
                placeholder={t('settings.ai.quotePrefixPlaceholder')}
                style={{ width: 190 }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={t('settings.ai.quotePrefixSaveAria')}
                title={t('settings.ai.quotePrefixSaveTitle')}
                onClick={() => void handleSaveGlobalAiPrompts()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={12} />
              </button>
            </div>
          </div>

          {/* Sub-Feature Templates */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {t('settings.ai.templatesHeading')}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {t('settings.ai.templatesVarPrefix')}
                  <code>{'{selectedText}'}</code>
                  {t('settings.ai.templatesVarSep')}
                  <code>{'{context}'}</code>
                  {t('settings.ai.templatesVarSep')}
                  <code>{'{bookTitle}'}</code>
                  {t('settings.ai.templatesVarSep')}
                  <code>{'{location}'}</code>
                </div>
              </div>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('settings.ai.resetTemplatesAria')}
                title={t('settings.ai.resetTemplatesTitle')}
                onClick={() => void handleResetBuiltinTemplates()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="undo"
                  label={t('settings.ai.resetTemplatesLabel')}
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
                const masterModelName =
                  (config?.quickQueryModelOverride ?? ui.quickQueryModelOverride)?.model ||
                  ui.dshDefaultRoute?.model ||
                  t('settings.ai.dshCurrentModel')
                const masterFallbackLabel = t('settings.ai.followMasterModel', { model: masterModelName })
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
                            [{tpl.engine === 'dsh-agent' ? t('settings.ai.engineAgentShort') : t('settings.ai.engineFastShort')}]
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
                              {t('settings.ai.cardExplainBadge')}
                            </span>
                          )}
                        </label>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {!isCardExplain && <ReorderArrows {...reorderProps} />}
                        {unifiedQuickModel ? (
                          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>{t('settings.ai.unifiedModelNote')}</span>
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
                                  {t('settings.ai.dedicatedModelOption', {
                                    provider: m.providerName,
                                    model: m.modelName,
                                  })}
                                </option>
                              )
                            })}
                          </select>
                        )}

                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          aria-label={isEditing ? t('settings.ai.collapsePromptAria') : t('settings.ai.editPromptAria')}
                          title={isEditing ? t('settings.ai.collapsePromptTitle') : t('settings.ai.editPromptTitle', { label: tpl.label })}
                          onClick={() => startEditingTemplate(tpl)}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="pencil"
                            label={isEditing ? t('settings.ai.collapseLabel') : t('settings.ai.editPromptLabel')}
                            size={11}
                          />
                        </button>
                        {!tpl.builtin && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('settings.ai.deleteCustomTplAria')}
                            title={t('settings.ai.deleteCustomTplTitle')}
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                            style={{ padding: '3px 7px', color: 'var(--rs-danger)' }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.delete')} size={11} />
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
                            placeholder={t('settings.ai.tplNamePlaceholder')}
                            style={{ flex: 1, minWidth: 130 }}
                          />
                          <input
                            type="text"
                            className="rs-input"
                            value={editTplShortLabel}
                            onChange={(e) => setEditTplShortLabel(e.target.value)}
                            placeholder={t('settings.ai.tplShortNamePlaceholder')}
                            style={{ width: 105 }}
                          />
                          <select
                            className="rs-input"
                            value={editTplEngine}
                            onChange={(e) => setEditTplEngine(e.target.value as QuickQueryEngineMode)}
                          >
                            <option value="fast-llm">{t('settings.ai.engineFastOption')}</option>
                            <option value="dsh-agent">{t('settings.ai.engineAgentOption')}</option>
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
                            aria-label={t('settings.ai.cancelEditTplAria')}
                            title={t('settings.ai.cancelEditTplTitle')}
                            onClick={() => setEditingTplId(null)}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
                          </button>
                          <button
                            type="button"
                            className="rs-btn rs-btn-primary"
                            aria-label={t('settings.ai.savePromptSettingsLabel')}
                            title={t('settings.ai.savePromptSettingsLabel')}
                            onClick={() => void handleSaveEditedTemplate()}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="save"
                              label={t('settings.ai.savePromptSettingsLabel')}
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
                  placeholder={t('settings.ai.newTplNamePlaceholder')}
                  style={{ flex: 1, minWidth: 200 }}
                />
                <select
                  className="rs-input"
                  value={newTplEngine}
                  onChange={(e) => setNewTplEngine(e.target.value as QuickQueryEngineMode)}
                >
                  <option value="fast-llm">{t('settings.ai.engineFastOption')}</option>
                  <option value="dsh-agent">{t('settings.ai.engineAgentOption')}</option>
                </select>
              </div>
              <textarea
                rows={2}
                className="rs-input"
                value={newTplPrompt}
                onChange={(e) => setNewTplPrompt(e.target.value)}
                placeholder={t('settings.ai.newTplPromptPlaceholder', { selectedText: '{selectedText}' })}
                style={{ width: '100%', resize: 'vertical' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  disabled={!newTplLabel.trim() || !newTplPrompt.trim()}
                  aria-label={t('settings.ai.addToCapsuleLabel')}
                  title={t('settings.ai.addToCapsuleTitle')}
                  onClick={() => void handleAddCustomTemplate()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="plus"
                    label={t('settings.ai.addToCapsuleLabel')}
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
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t('settings.ai.globalPromptsHeading')}</div>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('settings.ai.resetGlobalPromptsLabel')}
                title={t('settings.ai.resetGlobalPromptsTitle')}
                onClick={() => void handleResetGlobalAiPrompts()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('settings.ai.resetGlobalPromptsLabel')} size={11.5} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                {t('settings.ai.mindAutoPromptLabel')}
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
                {t('settings.ai.mindCollabPromptLabel')}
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
                aria-label={t('settings.ai.saveGlobalPromptsLabel')}
                title={t('settings.ai.saveGlobalPromptsLabel')}
                onClick={() => void handleSaveGlobalAiPrompts()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="save"
                  label={t('settings.ai.saveGlobalPromptsLabel')}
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
                <span>{t('settings.tts.sectionTitle')}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.tts.activeEngineLabel')}
                <strong style={{ color: 'var(--rs-accent)', marginLeft: 4 }}>
                  {activeSavedTtsProvider === 'edge'
                    ? t('settings.tts.engineEdgeDesc')
                    : activeSavedTtsProvider === 'https'
                      ? t('settings.tts.engineHttpsDesc', { model: config?.tts?.httpsModel || 'Azure / AI TTS' })
                      : t('settings.tts.engineBrowserDesc')}
                </strong>
              </div>
            </div>

            <div className="rs-segmented">
              {(
                [
                  ['edge', 'volume', t('settings.tts.tabEdge')],
                  ['https', 'cloud', t('settings.tts.tabHttps')],
                  ['browser', 'monitor', t('settings.tts.tabBrowser')],
                ] as Array<[TtsProviderKind, RsIconName, string]>
              ).map(([p, ic, label]) => (
                <button
                  key={p}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ttsViewTab === p ? 'true' : 'false'}
                  aria-label={label}
                  title={t('settings.tts.switchProviderTitle', { label })}
                  onClick={() => {
                    setTtsViewTab(p)
                    if (p === 'edge' || p === 'browser' || httpsEndpoint.trim() !== '') {
                      void patchConfig({ tts: { provider: p } }, t('settings.tts.switchProviderToast', { label }))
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
                <strong>{t('settings.tts.edgeNoticeStrong')}</strong>
                {t('settings.tts.edgeNoticePrefix')}
                <strong>{t('settings.tts.edgeNoticeBold')}</strong>
                {t('settings.tts.edgeNoticeSuffix')}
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
                          {t('settings.tts.edgeStatusNative')}
                        </span>
                      </>
                    ) : ui.edgeCompanion?.activated ? (
                      <>
                        <span className="rs-status-dot" data-tone="online" />
                        <span style={{ color: 'var(--rs-accent)' }}>
                          {t('settings.tts.edgeStatusReady')}
                        </span>
                      </>
                    ) : (ui.edgeCompanion?.connectedClients ?? 0) > 0 ? (
                      <>
                        <span className="rs-status-dot" data-tone="warn" />
                        <span style={{ color: '#D97706' }}>
                          {t('settings.tts.edgeStatusPending')}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="rs-status-dot" data-tone="muted" />
                        <span>{t('settings.tts.edgeStatusDisconnected')}</span>
                      </>
                    )}
                  </div>

                  {!hasNativeEdgeInCurrentWindow && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-primary"
                        disabled={!canConnectEdge}
                        aria-label={ui.edgeCompanion?.activated ? t('settings.tts.reopenEdgeLabel') : t('settings.tts.enableEdgeLabel')}
                        title={t('settings.tts.openEdgeTitle')}
                        onClick={() => void uiStore.openEdgeCompanionInBrowser()}
                        style={{ fontSize: 12, padding: '5px 11px' }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="arrowUpRight"
                          label={ui.edgeCompanion?.activated ? t('settings.tts.reopenEdgeLabel') : t('settings.tts.enableEdgeLabel')}
                          size={12}
                        />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={t('settings.tts.copyServiceUrlLabel')}
                        disabled={!canConnectEdge}
                        onClick={() => void handleCopyCompanionUrl()}
                        title={t('settings.tts.copyServiceUrlTitle')}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="copy"
                          label={t('settings.tts.copyServiceUrlLabel')}
                          size={11.5}
                        />
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', lineHeight: 1.55 }}>
                  {canConnectEdge
                    ? t('settings.tts.edgePlatformSupportedPrefix')
                    : t('settings.tts.edgePlatformUnsupportedPrefix')}
                  <button
                    type="button"
                    aria-label={t('settings.tts.switchToCloudAria')}
                    title={t('settings.tts.switchToCloudTitle')}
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
                      label={t('settings.tts.cloudApiShortBadge')}
                      size={11.5}
                    />
                  </button>
                  {t('settings.tts.edgePlatformSuffix')}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, color: 'var(--rs-ink-2)' }}>{t('settings.tts.preferredVoiceLabel')}</span>
                <select
                  className="rs-input"
                  value={config?.tts?.edgeVoice ?? ui.ttsConfig?.edgeVoice ?? 'zh-CN-XiaoxiaoNeural'}
                  onChange={(e) => void patchConfig({ tts: { provider: 'edge', edgeVoice: e.target.value } }, t('settings.tts.edgeVoiceSavedToast'))}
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
                  aria-label={t('settings.tts.previewVoiceAria')}
                  title={t('settings.tts.previewVoiceTitle')}
                  onClick={() =>
                    uiStore.playOneShotPreview({
                      id: `edge-tts-preview-${Date.now()}`,
                      title: t('settings.tts.edgePreviewTitle'),
                      text: t('settings.tts.edgePreviewSampleText'),
                      ephemeral: true,
                      ttsConfigOverride: {
                        provider: 'edge',
                        edgeVoice: config?.tts?.edgeVoice ?? ui.ttsConfig?.edgeVoice ?? 'zh-CN-XiaoxiaoNeural',
                      },
                    })
                  }
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('settings.tts.previewVoiceLabel')} size={12} />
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
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('settings.tts.selectCloudPresetLabel')}</span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {CLIENT_TTS_CLOUD_PRESETS.map((preset) => {
                    const presetKeys = TTS_CLOUD_PRESET_KEYS[preset.id]
                    const presetLabel = presetKeys ? translateDynamic(locale, presetKeys.labelKey) : preset.label
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={httpsPreset === preset.id ? 'true' : 'false'}
                        aria-label={presetLabel}
                        title={presetLabel}
                        onClick={() => handleSelectCloudPreset(preset.id)}
                      >
                        <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon="cloud" label={presetLabel} size={11.5} />
                      </button>
                    )
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {TTS_CLOUD_PRESET_KEYS[activePresetMeta.id]
                    ? translateDynamic(locale, TTS_CLOUD_PRESET_KEYS[activePresetMeta.id].hintKey)
                    : activePresetMeta.hint}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
                    {httpsPreset === 'azure' ? t('settings.tts.azureEndpointLabel') : t('settings.tts.genericEndpointLabel')}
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
                    placeholder={httpsPreset === 'azure' ? t('settings.tts.azureKeyPlaceholder') : 'sk-...'}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('settings.tts.voiceModelLabel')}</span>
                  <input
                    type="text"
                    className="rs-input"
                    value={httpsModel}
                    onChange={(e) => setHttpsModel(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('settings.tts.voiceIdLabel')}</span>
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
                        <option value="">{t('settings.tts.recommendedVoicesOption')}</option>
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
                  aria-label={t('settings.tts.verifyVoiceAria')}
                  title={t('settings.tts.verifyVoiceTitle')}
                  onClick={() =>
                    uiStore.playOneShotPreview({
                      id: `https-tts-preview-${Date.now()}`,
                      title: t('settings.tts.cloudPreviewTitle'),
                      text: t('settings.tts.cloudPreviewSampleText'),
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
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('settings.tts.verifyVoiceLabel')} size={12} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={!httpsEndpoint.trim()}
                  aria-label={t('settings.tts.saveCloudConfigLabel')}
                  title={t('settings.tts.saveCloudConfigTitle')}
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
                      t('settings.tts.saveCloudConfigToast'),
                    )
                  }
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="save"
                    label={t('settings.tts.saveCloudConfigLabel')}
                    size={12}
                  />
                </button>
              </div>
            </div>
          )}

          {ttsViewTab === 'browser' && (
            <div style={{ fontSize: 12.5, color: 'var(--rs-ink-2)', lineHeight: 1.6, padding: '6px 2px' }}>
              {t('settings.tts.browserVoiceDesc')}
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.tts.autoContinueHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.tts.autoContinueHint')}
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
                    checked ? t('settings.tts.autoContinueOnToast') : t('settings.tts.autoContinueOffToast'),
                  )
                }}
                style={{ accentColor: 'var(--rs-accent)' }}
              />
              <span>{autoContinueQueue ? t('settings.tts.autoContinueOnLabel') : t('settings.tts.autoContinueOffLabel')}</span>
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
              <span>{t('settings.storage.sectionTitle')}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              {t('settings.storage.sectionHintBefore')}
              <code>~/.dsh/readingspace</code>
              {t('settings.storage.sectionHintAfter')}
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
              aria-label={t('settings.storage.saveDirAria')}
              title={t('settings.storage.saveDirTitle')}
              onClick={() => void patchConfig({ standaloneLibraryPath: standalonePath }, t('settings.storage.saveDirToast'))}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('settings.storage.saveDirLabel')} size={12} />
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
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.storage.exportHeading')}</div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('settings.storage.exportHintBeforeZip')}
                <code>.zip</code>
                {t('settings.storage.exportHintBetween')}
                <code>.json</code>
                {t('settings.storage.exportHintAfterJson')}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={exportingZip}
                aria-label={t('settings.storage.exportZipAria')}
                title={t('settings.storage.exportZipTitle')}
                onClick={() => void handleDownloadFullZipBackup()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="download"
                  label={exportingZip ? t('settings.storage.exportZipPackaging') : t('settings.storage.exportZipLabel')}
                  size={12.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('settings.storage.exportJsonAria')}
                title={t('settings.storage.exportJsonTitle')}
                onClick={() => void handleDownloadFullBackup()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="fileText"
                  label={t('settings.storage.exportJsonLabel')}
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
                <span>{t('settings.storage.importHeading')}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {isStandalone
                  ? t('settings.storage.importHintStandalone')
                  : t('settings.storage.importHintExternal')}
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
                      label={pendingRestoreFile ? pendingRestoreFile.name : t('settings.storage.chooseBackupFile')}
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
                      aria-label={t('settings.storage.mergeModeAria')}
                      title={t('settings.storage.mergeModeTitle')}
                      onClick={() => {
                        setRestoreMode('merge')
                        setConfirmReplaceReady(false)
                      }}
                      style={{ padding: '3px 9px', fontSize: 11.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('settings.storage.mergeModeLabel')} size={11.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-segmented-item"
                      data-active={restoreMode === 'replace' ? 'true' : 'false'}
                      aria-label={t('settings.storage.replaceModeAria')}
                      title={t('settings.storage.replaceModeTitle')}
                      onClick={() => {
                        setRestoreMode('replace')
                        setConfirmReplaceReady(false)
                      }}
                      style={{ padding: '3px 9px', fontSize: 11.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('settings.storage.replaceModeLabel')} size={11.5} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {pendingRestoreFile && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('settings.storage.clearSelectionAria')}
                      title={t('settings.storage.clearSelectionTitle')}
                      onClick={() => {
                        setPendingRestoreFile(null)
                        setConfirmReplaceReady(false)
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('settings.storage.clearSelectionLabel')} size={11.5} />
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
                    aria-label={t('settings.storage.executeRestoreAria')}
                    title={t('settings.storage.executeRestoreTitle')}
                    onClick={() => void handleExecuteImportBackup()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="check"
                      label={
                        importingBackup
                          ? t('settings.storage.restoringLabel')
                          : restoreMode === 'replace' && confirmReplaceReady
                            ? t('settings.storage.confirmReplaceLabel')
                            : restoreMode === 'replace'
                              ? t('settings.storage.replaceNeedsConfirmLabel')
                              : t('settings.storage.startMergeLabel')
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
            <div style={{ fontWeight: 600, fontSize: 15 }}>{t('settings.connectors.sectionTitle')}</div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
              {t('settings.connectors.sectionHint')}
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
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t('settings.connectors.didaTitle')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  {t('settings.connectors.didaSubtitle')}
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={integrations?.didaEnabled === true}
                  onChange={(e) =>
                    void patchConfig(
                      { integrations: { didaEnabled: e.target.checked } },
                      e.target.checked ? t('settings.connectors.didaEnabledToast') : t('settings.connectors.didaDisabledToast'),
                    )
                  }
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>{integrations?.didaEnabled ? t('settings.connectors.enabled') : t('settings.connectors.disabled')}</span>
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
                        ['dida365', t('settings.connectors.didaServerCn')],
                        ['ticktick', t('settings.connectors.didaServerGlobal')],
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
                    {t('settings.connectors.didaTokenHelp')}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="password"
                    className="rs-input"
                    value={didaTokenDraft}
                    onChange={(e) => setDidaTokenDraft(e.target.value)}
                    placeholder={t('settings.connectors.didaTokenPlaceholder')}
                    style={{ flex: 1, minWidth: 220 }}
                  />
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    disabled={loadingDidaProjects}
                    aria-label={t('settings.connectors.didaFetchProjectsLabel')}
                    title={t('settings.connectors.didaFetchProjectsTitle')}
                    onClick={() => void handleFetchDidaProjects()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="refresh"
                      label={loadingDidaProjects ? t('settings.connectors.didaFetchingProjects') : t('settings.connectors.didaFetchProjectsLabel')}
                      size={12}
                    />
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flex: 1 }}>
                    <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>{t('settings.connectors.didaTargetListLabel')}</span>
                    <select
                      className="rs-input"
                      value={didaProjectIdDraft}
                      onChange={(e) => setDidaProjectIdDraft(e.target.value)}
                      style={{ minWidth: 180 }}
                    >
                      <option value="">{t('settings.connectors.didaDefaultInbox')}</option>
                      {didaProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      {didaProjectIdDraft && !didaProjects.some((p) => p.id === didaProjectIdDraft) && (
                        <option value={didaProjectIdDraft}>{t('settings.connectors.didaSavedListFallback', { id: didaProjectIdDraft })}</option>
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={t('settings.connectors.didaSaveLabel')}
                    title={t('settings.connectors.didaSaveTitle')}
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
                        t('settings.connectors.didaSaveToast'),
                      )
                    }
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="save"
                      label={t('settings.connectors.didaSaveLabel')}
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
                      {t('settings.connectors.didaPolicyHeading')}
                    </span>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      disabled={pullingDidaStatus}
                      aria-label={t('settings.connectors.didaPullStatusLabel')}
                      title={t('settings.connectors.didaPullStatusTitle')}
                      onClick={async () => {
                        setPullingDidaStatus(true)
                        try {
                          const res = await rsApi.didaPullStatus()
                          uiStore.bumpRefresh()
                          uiStore.showToast(
                            res.syncedCount > 0
                              ? t('settings.connectors.didaPulledToast', { count: res.syncedCount })
                              : t('settings.connectors.didaUpToDateToast'),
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
                        label={pullingDidaStatus ? t('settings.connectors.didaPullingStatus') : t('settings.connectors.didaPullStatusLabel')}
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
                          e.target.checked ? t('settings.connectors.didaAutoSyncOnToast') : t('settings.connectors.didaAutoSyncOffToast'),
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('settings.connectors.didaAutoSyncLabel')}</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={integrations?.didaSyncUpdates !== false}
                      onChange={(e) =>
                        void patchConfig(
                          { integrations: { didaSyncUpdates: e.target.checked } },
                          e.target.checked ? t('settings.connectors.didaSyncUpdatesOnToast') : t('settings.connectors.didaSyncUpdatesOffToast'),
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('settings.connectors.didaSyncUpdatesLabel')}</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(integrations?.didaSyncDelete)}
                      onChange={(e) =>
                        void patchConfig(
                          { integrations: { didaSyncDelete: e.target.checked } },
                          e.target.checked ? t('settings.connectors.didaSyncDeleteOnToast') : t('settings.connectors.didaSyncDeleteOffToast'),
                        )
                      }
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('settings.connectors.didaSyncDeleteLabel')}</span>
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
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t('settings.connectors.obsTitle')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  {t('settings.connectors.obsSubtitle')}
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={integrations?.obsidianEnabled === true}
                  onChange={(e) => void handleToggleObsidian(e.target.checked)}
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>{integrations?.obsidianEnabled ? t('settings.connectors.enabled') : t('settings.connectors.disabled')}</span>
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
                      ['mount', 'folder', t('settings.connectors.obsModeMount')],
                      ['sync', 'swap', t('settings.connectors.obsModeSync')],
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
                          m === 'mount' ? t('settings.connectors.obsModeSwitchedMount') : t('settings.connectors.obsModeSwitchedSync'),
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
                    placeholder={t('settings.connectors.obsPathPlaceholder')}
                    style={{ flex: 1, minWidth: 220 }}
                  />
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label={t('settings.connectors.obsScanLabel')}
                    title={t('settings.connectors.obsScanTitle')}
                    onClick={() => void handleScanVaults()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="search" label={t('settings.connectors.obsScanLabel')} size={12} />
                  </button>
                  {integrations.obsidianMode === 'mount' && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      aria-label={t('settings.connectors.obsConfirmMountLabel')}
                      title={t('settings.connectors.obsConfirmMountTitle')}
                      onClick={() =>
                        void patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } }, t('settings.connectors.obsMountedToast'))
                      }
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('settings.connectors.obsConfirmMountLabel')} size={12} />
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
                        aria-label={t('settings.connectors.obsPickVaultAria', { name: v.name })}
                        title={v.path}
                        onClick={() => setObsPathInput(v.path)}
                      >
                        <RsBtnLabel
                          mode={namedMode}
                          iconStyle={ui.iconStyle}
                          icon={v.hasReadingSpaceData ? 'check' : 'folder'}
                          label={t('settings.connectors.obsPickVaultLabel', { name: v.name })}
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
                      aria-label={t('settings.connectors.obsImportLabel')}
                      title={t('settings.connectors.obsImportTitle')}
                      onClick={() => void handleRunModeBSync('import')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowDownLeft"
                        label={t('settings.connectors.obsImportLabel')}
                        size={12.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-secondary"
                      disabled={syncing}
                      aria-label={t('settings.connectors.obsExportLabel')}
                      title={t('settings.connectors.obsExportTitle')}
                      onClick={() => void handleRunModeBSync('export')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="arrowUpRight"
                        label={t('settings.connectors.obsExportLabel')}
                        size={12.5}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-secondary"
                      disabled={syncing}
                      aria-label={t('settings.connectors.obsSyncBothLabel')}
                      title={t('settings.connectors.obsSyncBothTitle')}
                      onClick={() => void handleRunModeBSync('both')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="swap"
                        label={t('settings.connectors.obsSyncBothLabel')}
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
                      ? t('settings.connectors.obsImportedCountTitle', { count: importedObsidianCount })
                      : t('settings.connectors.obsImportedNoneTitle')}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', marginTop: 2 }}>
                    {t('settings.connectors.obsPurgeSafetyNote')}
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
                          aria-label={t('settings.connectors.obsPurgeConfirmAria', { count: importedObsidianCount })}
                          title={t('settings.connectors.obsPurgeConfirmTitle')}
                          onClick={() => void handlePurgeObsidianImports()}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="check"
                            label={purgingObsidian ? t('settings.connectors.obsPurgingLabel') : t('settings.connectors.obsPurgeConfirmAria', { count: importedObsidianCount })}
                            size={12.5}
                          />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-secondary"
                          disabled={purgingObsidian}
                          aria-label={t('settings.connectors.obsCancelPurgeAria')}
                          title={t('settings.connectors.obsCancelPurgeAria')}
                          onClick={() => setConfirmPurgeObsidian(false)}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="settings-purge-obsidian-imports"
                        className="rs-btn rs-btn-danger-outline"
                        aria-label={t('settings.connectors.obsPurgeBtnLabel', { count: importedObsidianCount })}
                        title={t('settings.connectors.obsPurgeBtnTitle')}
                        onClick={() => setConfirmPurgeObsidian(true)}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon="trash"
                          label={t('settings.connectors.obsPurgeBtnLabel', { count: importedObsidianCount })}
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
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t('settings.connectors.bridgeTitle')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                  {t('settings.connectors.bridgeSubtitle', { port: integrations?.bridgePort ?? 27124 })}
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={integrations?.webMnBridgeEnabled === true}
                  onChange={(e) =>
                    void patchConfig(
                      { integrations: { webMnBridgeEnabled: e.target.checked } },
                      e.target.checked ? t('settings.connectors.bridgeEnabledToast') : t('settings.connectors.bridgeDisabledToast'),
                    )
                  }
                  style={{ accentColor: 'var(--rs-accent)' }}
                />
                <span>{integrations?.webMnBridgeEnabled ? t('settings.connectors.enabled') : t('settings.connectors.disabled')}</span>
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
  const { t, formatDate } = useI18n()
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
          uiStore.showToast(t('settings.connectors.wereadQrBoundToast'))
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
  }, [qrOpen, qrState?.uid, qrState?.status, refreshState, uiStore, t])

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
      uiStore.showToast(t('settings.connectors.wereadCookieSavedToast'))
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
      uiStore.showToast(t('settings.connectors.wereadVerifiedToast'))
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
      uiStore.showToast(t('settings.connectors.wereadLogoutDoneToast'))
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
          ? res.taggedCount
            ? t('settings.connectors.wereadResolvedDeleteWithProtectedToast', {
                removed: res.removedCount,
                tagged: res.taggedCount,
              })
            : t('settings.connectors.wereadResolvedDeleteToast', { removed: res.removedCount })
          : t('settings.connectors.wereadResolvedTagToast', { tagged: res.taggedCount }),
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
  const boundName = session?.userName || t('settings.connectors.wereadStatusBoundFallback')
  const formatTs = (ts: number) =>
    formatDate(ts, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })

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
            <span>{t('settings.connectors.wereadTitle')}</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 3, lineHeight: 1.5 }}>
            {t('settings.connectors.wereadSubtitle')}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          <span className="rs-status-dot" data-tone={dotTone} />
          <span style={{ fontSize: 12, fontWeight: 600, color: loggedIn ? 'var(--rs-ink-1)' : 'var(--rs-ink-3)' }}>
            {loadingStatus
              ? t('settings.connectors.wereadStatusLoading')
              : !loggedIn
                ? t('settings.connectors.wereadStatusUnbound')
                : syncStatus?.pauseReason
                  ? t('settings.connectors.wereadStatusPaused', { name: boundName })
                  : `${boundName}${session?.vid ? ` · VID ${session.vid}` : ''}`}
          </span>
        </div>
      </div>

      {!isStandalone ? (
        <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>
          {t('settings.connectors.wereadExternalDisabled')}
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
                    {t('settings.connectors.wereadSessionUpdated', {
                      time: session?.updatedAt ? formatTs(session.updatedAt) : t('settings.connectors.wereadJustNow'),
                    })}
                    {syncStatus?.lastSyncedAt
                      ? t('settings.connectors.wereadLastSynced', { time: formatTs(syncStatus.lastSyncedAt) })
                      : ''}
                  </span>
                  <span style={{ color: 'var(--rs-ink-3)' }}>
                    {t('settings.connectors.wereadRecentManualSync', { count: syncStatus?.recentManualCount10m ?? 0 })}
                  </span>
                </>
              ) : (
                <span>{t('settings.connectors.wereadNoSessionHint')}</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {loggedIn && (
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  disabled={checkingConn || Boolean(retryTime)}
                  aria-label={t('settings.connectors.wereadVerifyAria')}
                  title={t('settings.connectors.wereadVerifyTitle')}
                  onClick={() => void handleVerifySession()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={
                      checkingConn
                        ? t('settings.connectors.wereadVerifying')
                        : syncStatus?.pauseReason
                          ? t('settings.connectors.wereadResumeSync')
                          : t('settings.connectors.wereadVerifyLabel')
                    }
                    size={11.5}
                  />
                </button>
              )}
              <button
                type="button"
                className={loggedIn ? 'rs-btn rs-btn-pill' : 'rs-btn rs-btn-primary'}
                disabled={loadingQr}
                aria-label={loggedIn ? t('settings.connectors.wereadRebindAria') : t('settings.connectors.wereadBindAria')}
                title={loggedIn ? t('settings.connectors.wereadRebindTitle') : t('settings.connectors.wereadBindTitle')}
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
                  label={
                    qrOpen
                      ? t('settings.connectors.wereadHideQr')
                      : loggedIn
                        ? t('settings.connectors.wereadRebindShort')
                        : t('settings.connectors.wereadBindAria')
                  }
                  size={11.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('settings.connectors.wereadCookieAria')}
                title={t('settings.connectors.wereadCookieTitle')}
                onClick={() => {
                  setCookieOpen((v) => !v)
                  setQrOpen(false)
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="link"
                  label={cookieOpen ? t('settings.connectors.wereadHideCookie') : t('settings.connectors.wereadCookieShort')}
                  size={11.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('settings.connectors.wereadOpenShelfAria')}
                title={t('settings.connectors.wereadOpenShelfTitle')}
                onClick={() => uiStore.openArchiveImportModal('weread', { tab: 'qr' })}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="arrowUpRight"
                  label={t('settings.connectors.wereadOpenShelfLabel')}
                  size={11.5}
                />
              </button>
              {loggedIn && !confirmLogout && (
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  aria-label={t('settings.connectors.wereadLogoutAria')}
                  title={t('settings.connectors.wereadLogoutTitle')}
                  onClick={() => setConfirmLogout(true)}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="logOut"
                    label={t('settings.connectors.wereadLogoutLabel')}
                    size={11.5}
                  />
                </button>
              )}
            </div>
          </div>

          {syncStatus?.pauseReason && (
            <div role="status" style={{ fontSize: 12, color: 'var(--rs-danger)', lineHeight: 1.5 }}>
              {syncStatus.pauseReason}{retryTime && t('settings.connectors.wereadRetryAfter', { time: retryTime })}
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
              <span>{t('settings.connectors.wereadLogoutConfirmMsg')}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-solid"
                  aria-label={t('settings.connectors.wereadLogoutConfirmAria')}
                  title={t('settings.connectors.wereadLogoutConfirmTitle')}
                  onClick={() => void handleConfirmLogout()}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('settings.connectors.wereadLogoutConfirmBtn')} size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('settings.connectors.wereadCancelLogoutAria')}
                  title={t('common.action.cancel')}
                  onClick={() => setConfirmLogout(false)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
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
                  alt={t('settings.connectors.wereadQrAlt')}
                  style={{ width: 124, height: 124, borderRadius: 8, border: '1px solid var(--rs-border)', background: '#fff' }}
                />
              ) : (
                <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>{t('settings.connectors.wereadQrLoading')}</div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('settings.connectors.wereadQrHeading')}</div>
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
                  {qrState?.message || t('settings.connectors.wereadQrDefaultMsg')}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    disabled={loadingQr}
                    aria-label={t('settings.connectors.wereadQrRefresh')}
                    title={t('settings.connectors.wereadQrRefresh')}
                    onClick={() => void handleStartQr()}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('settings.connectors.wereadQrRefresh')} size={11.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('settings.connectors.wereadQrCancelAria')}
                    title={t('settings.connectors.wereadHideQr')}
                    onClick={() => setQrOpen(false)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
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
                placeholder={t('settings.connectors.wereadCookiePlaceholder')}
                style={{ flex: 1, minWidth: 220 }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={!cookieDraft.trim() || savingCookie}
                aria-label={t('settings.connectors.wereadCookieSaveAria')}
                title={t('settings.connectors.wereadCookieSaveTitle')}
                onClick={() => void handleSaveCookie()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('settings.connectors.wereadCookieSaveLabel')} size={12} />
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
              <span>{t('settings.connectors.wereadPendingDeletesMsg', { count: pendingCount })}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  disabled={resolvingDeletes}
                  aria-label={t('settings.connectors.wereadSyncDeleteAria', { count: pendingCount })}
                  title={t('settings.connectors.wereadSyncDeleteTitle')}
                  onClick={() => void handleResolveDeletes('delete')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('settings.connectors.wereadSyncDeleteLabel', { count: pendingCount })} size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={resolvingDeletes}
                  aria-label={t('settings.connectors.wereadKeepTagLabel')}
                  title={t('settings.connectors.wereadKeepTagTitle')}
                  onClick={() => void handleResolveDeletes('tag')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={t('settings.connectors.wereadKeepTagLabel')} size={11.5} />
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
            <div style={{ fontWeight: 600, color: 'var(--rs-ink-1)' }}>{t('settings.connectors.wereadPolicyHeading')}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>{t('settings.connectors.wereadScheduleLabel')}</span>
                <select
                  className="rs-input"
                  value={syncStatus?.schedule ?? 'off'}
                  disabled={!syncStatus}
                  onChange={(e) =>
                    void handlePatchSyncOptions(
                      { schedule: e.target.value as WeReadSyncOptions['schedule'] },
                      t('settings.connectors.wereadScheduleUpdatedToast'),
                    )
                  }
                >
                  <option value="off">{t('settings.connectors.wereadScheduleOff')}</option>
                  <option value="startup">{t('settings.connectors.wereadScheduleStartup')}</option>
                  <option value="6h">{t('settings.connectors.wereadSchedule6h')}</option>
                  <option value="12h">{t('settings.connectors.wereadSchedule12h')}</option>
                  <option value="daily">{t('settings.connectors.wereadScheduleDaily')}</option>
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>{t('settings.connectors.wereadDeletePolicyLabel')}</span>
                <select
                  className="rs-input"
                  value={syncStatus?.remoteDeletePolicy ?? 'ask'}
                  disabled={!syncStatus}
                  onChange={(e) =>
                    void handlePatchSyncOptions(
                      { remoteDeletePolicy: e.target.value as WeReadRemoteDeletePolicy },
                      t('settings.connectors.wereadDeletePolicyUpdatedToast'),
                    )
                  }
                >
                  <option value="ask">{t('settings.connectors.wereadDeletePolicyAsk')}</option>
                  <option value="tag">{t('settings.connectors.wereadDeletePolicyTag')}</option>
                  <option value="delete">{t('settings.connectors.wereadDeletePolicyDelete')}</option>
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(syncStatus?.includeShelf)}
                disabled={!syncStatus}
                onChange={(e) =>
                  void handlePatchSyncOptions({ includeShelf: e.target.checked }, t('settings.connectors.wereadIncludeShelfToast'))
                }
                style={{ accentColor: 'var(--rs-accent)' }}
              />
              <span>{t('settings.connectors.wereadIncludeShelfLabel')}</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(syncStatus?.includeDailyReading)}
                disabled={!syncStatus}
                onChange={(e) =>
                  void handlePatchSyncOptions({ includeDailyReading: e.target.checked }, t('settings.connectors.wereadIncludeDailyToast'))
                }
                style={{ accentColor: 'var(--rs-accent)' }}
              />
              <span>{t('settings.connectors.wereadIncludeDailyLabel')}</span>
            </label>
          </div>
        </>
      )}
    </div>
  )
}
