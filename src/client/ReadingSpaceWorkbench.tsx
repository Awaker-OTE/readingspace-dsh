import {
  Component,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { moveListItem } from '../core/list-order.ts'
import type {
  LanguagePreference,
  ReadingSpaceOverview,
  ReadingSpacePluginConfig,
  RsColorMode,
  RsSkinId,
  RsThemeId,
  SpaceId,
} from '../core/types.ts'
import { getResolvedLocale, i18nStore, translate, translateDynamic, useI18n, type MessageKey } from '../i18n/index.ts'
import { CLIENT_DEFAULT_NAV_TAB_ORDER, rsApi } from './api.ts'
import { FloatingMiniDock, WorkbenchMiniDockTray } from './FloatingMiniDock.tsx'
import { RsBtnLabel, RsIcon, SpaceBtnLabel } from './icons.tsx'
import { ReorderArrows, ReorderHandle, useListReorder } from './ListReorder.tsx'
import { ArchiveSpaceView, ReaderSpaceView } from './spaces/ArchiveAndReaderViews.tsx'
import { HighlightSpaceView, SynapseSpaceView } from './spaces/HighlightAndSynapseViews.tsx'
import { AudioSpaceView, DataSpaceView, HomeSpaceView } from './spaces/HomeAndDataViews.tsx'
import { MindSpaceView, SettingsSpaceView } from './spaces/MindAndSettingsViews.tsx'
import { CrossSpaceTransferModal } from './spaces/CrossSpaceTransferPopover.tsx'
import { VisualChartSpaceView } from './spaces/VisualChartsView.tsx'
import { canUseLocalEdgeCompanion, type ReadingSpaceUiStore } from './state.ts'
import { ensureRsThemeStyles, RS_SKIN_DEFINITIONS, RS_THEME_DEFINITIONS, useResolvedColorScheme } from './theme.tsx'
import { isToolbarItemVisible, ToolbarCustomizer } from './ToolbarCustomizer.tsx'

class WorkbenchSpaceErrorBoundary extends Component<
  { activeSpace: SpaceId; onResetHome: () => void; children: ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null }

  static getDerivedStateFromError(err: unknown): { error: string } {
    return { error: err instanceof Error ? err.message : String(err) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[dsh-readingspace] space render error:', error, info.componentStack)
  }

  componentDidUpdate(prevProps: { activeSpace: SpaceId }): void {
    if (prevProps.activeSpace !== this.props.activeSpace && this.state.error !== null) {
      this.setState({ error: null })
    }
  }

  render(): ReactNode {
    if (this.state.error !== null) {
      const locale = getResolvedLocale()
      const retryLabel = translate(locale, 'workbench.shell.errorBoundaryRetry')
      return (
        <div
          className="rs-card"
          style={{
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            border: '1px solid var(--rs-danger-border, rgba(220,38,38,0.28))',
            background: 'var(--rs-surface, #ffffff)',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 14 }}>
            {translate(locale, 'workbench.shell.errorBoundaryTitle')}
          </div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-2, #57534E)', fontFamily: 'var(--rs-font-mono, monospace)' }}>
            {this.state.error}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={retryLabel}
              title={retryLabel}
              onClick={() => {
                this.setState({ error: null })
                this.props.onResetHome()
              }}
            >
              <RsBtnLabel icon="refresh" label={retryLabel} size={13} />
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export interface WorkbenchShellProps {
  uiStore: ReadingSpaceUiStore
  surface: 'main-page' | 'right-sidebar'
  onSwitchToMainPage?: () => void
  onSwitchToCompanionSidebar?: () => void
  onExitMainToChat?: () => void
  onInsertReference: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}

function makeSpaceNavMeta(id: SpaceId, labelKey: MessageKey, shortKey: MessageKey) {
  return {
    id,
    labelKey,
    shortKey,
    get label() {
      return translateDynamic(getResolvedLocale(), labelKey)
    },
    get shortLabel() {
      return translateDynamic(getResolvedLocale(), shortKey)
    },
  }
}

export const SPACE_NAV_META: Record<
  SpaceId,
  { id: SpaceId; labelKey: MessageKey; shortKey: MessageKey; readonly label: string; readonly shortLabel: string }
> = {
  home: makeSpaceNavMeta('home', 'nav.spaces.home', 'nav.spaces.homeShort'),
  archive: makeSpaceNavMeta('archive', 'nav.spaces.archive', 'nav.spaces.archiveShort'),
  reader: makeSpaceNavMeta('reader', 'nav.spaces.reader', 'nav.spaces.readerShort'),
  highlights: makeSpaceNavMeta('highlights', 'nav.spaces.highlights', 'nav.spaces.highlightsShort'),
  synapse: makeSpaceNavMeta('synapse', 'nav.spaces.synapse', 'nav.spaces.synapseShort'),
  mind: makeSpaceNavMeta('mind', 'nav.spaces.mind', 'nav.spaces.mindShort'),
  charts: makeSpaceNavMeta('charts', 'nav.spaces.charts', 'nav.spaces.chartsShort'),
  audio: makeSpaceNavMeta('audio', 'nav.spaces.audio', 'nav.spaces.audioShort'),
  data: makeSpaceNavMeta('data', 'nav.spaces.data', 'nav.spaces.dataShort'),
  settings: makeSpaceNavMeta('settings', 'nav.spaces.settings', 'nav.spaces.settingsShort'),
}

export function ReadingSpaceWorkbench({
  uiStore,
  surface,
  onSwitchToMainPage,
  onSwitchToCompanionSidebar,
  onExitMainToChat,
  onInsertReference,
}: WorkbenchShellProps) {
  ensureRsThemeStyles()
  const { t, locale } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)
  const [overview, setOverview] = useState<ReadingSpaceOverview | null>(null)
  const [config, setConfig] = useState<ReadingSpacePluginConfig | null>(null)
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const [navMenuOpen, setNavMenuOpen] = useState(false)
  const [navMenuPosition, setNavMenuPosition] = useState({ left: 0, top: 0 })
  const [draggingNavId, setDraggingNavId] = useState<SpaceId | null>(null)
  const [dragOverNavId, setDragOverNavId] = useState<SpaceId | null>(null)

  const rootRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  const themePopoverRef = useRef<HTMLDivElement | null>(null)
  const navTriggerRef = useRef<HTMLButtonElement | null>(null)
  const navMenuRef = useRef<HTMLDivElement | null>(null)

  const isFullWorkspace = surface === 'main-page'
  const [wbWidth, setWbWidth] = useState<number>(() => (isFullWorkspace ? 1080 : 390))
  const [trafficLightPadLeft, setTrafficLightPadLeft] = useState<number>(0)
  const compactNav = !isFullWorkspace || wbWidth < 720

  const reloadOverview = useCallback(async () => {
    try {
      const res = await rsApi.overview()
      setOverview(res.overview)
      setConfig(res.config)
      uiStore.setBadges(res.overview?.totalHighlights ?? 0, res.overview?.totalSynapseItems ?? 0)
      if (res.libraryError && uiStore.getSnapshot().settingsTarget?.tab !== 'storage') {
        uiStore.showToast(res.libraryError)
        uiStore.navigateToSettings('storage')
      }
      uiStore.setIconStyle(res.config.iconStyle)
      uiStore.setButtonDisplayMode(res.config.buttonDisplayMode)
      uiStore.setSelectionToolbarRows(res.config.selectionToolbarRows)
      uiStore.setColorLabels(res.config.colorLabels)
      if (res.config.highlightPalette) {
        uiStore.setHighlightPalette(res.config.highlightPalette)
      }
      uiStore.setEdgeCompanionStatus(res.edgeCompanion)
      if (res.config.uiSkin) uiStore.setUiSkin(res.config.uiSkin, false)
      if (res.config.theme) uiStore.setTheme(res.config.theme)
      if (res.config.colorMode) uiStore.setColorMode(res.config.colorMode)
      if (res.config.heatmapPalette) uiStore.setHeatmapPalette(res.config.heatmapPalette, false)
      uiStore.syncRuntimeConfig(
        res.config.tts,
        res.config.ttsRate,
        res.config.quickTemplates,
        res.ttsVoices,
        {
          dshModels: res.dshModels.models,
          dshDefaultRoute: res.dshModels.defaultRoute,
          quickQueryUnifiedModel: Boolean(res.config.quickQueryUnifiedModel),
          quickExplainModelOverride: res.config.quickExplainModelOverride,
          quickTranslateModelOverride: res.config.quickTranslateModelOverride,
          quickQueryModelOverride: res.config.quickQueryModelOverride,
          mindMapModelOverride: res.config.mindMapModelOverride,
          aiPrompts: res.config.aiPrompts,
          noteOrganizer: res.config.noteOrganizer,
          audioQueueAutoContinue: Boolean(res.config.audioQueueAutoContinue),
          didaEnabled: Boolean(res.config.integrations?.didaEnabled),
          didaAutoSync: Boolean(res.config.integrations?.didaAutoSync),
          didaSyncUpdates: res.config.integrations?.didaSyncUpdates !== false,
          didaSyncDelete: Boolean(res.config.integrations?.didaSyncDelete),
          navTabOrder: res.config.navTabOrder,
          hiddenNavTabs: res.config.hiddenNavTabs,
          toolbarHiddenItems: res.config.toolbarHiddenItems,
          defaultMindCardStyle: res.config.defaultMindCardStyle,
          archiveViewMode: res.config.archiveViewMode,
          archiveCardStyle: res.config.archiveCardStyle,
          archiveSortBy: res.config.archiveSortBy,
          archiveSortOrder: res.config.archiveSortOrder,
          highlightSortBy: res.config.highlightSortBy,
          highlightViewMode: res.config.highlightViewMode,
          highlightCardLayout: res.config.highlightCardLayout,
          highlightSortOrder: res.config.highlightSortOrder,
          showCardTimestamp: res.config.showCardTimestamp,
          showCardTags: res.config.showCardTags,
          readingStatusStyles: res.config.readingStatusStyles,
          homeWidgets: res.config.homeWidgets,
          synapseConvertBehavior: res.config.synapseConvertBehavior,
          miniDockChatCorner: res.config.miniDockChatCorner,
          persistentMiniDock: res.config.persistentMiniDock,
          readerAutoMindStyle: res.config.readerAutoMindStyle,
          readerAutoMindColor: res.config.readerAutoMindColor,
          readerAutoMindGroupMode: res.config.readerAutoMindGroupMode,
          readerAutoMindWriteAction: res.config.readerAutoMindWriteAction,
          pomodoroSoundEnabled: res.config.pomodoroSoundEnabled,
          uiSkin: res.config.uiSkin,
          heatmapPalette: res.config.heatmapPalette,
          language: res.config.language,
        },
      )
    } catch (err) {
      console.warn('[dsh-readingspace] overview load error:', err)
    }
  }, [uiStore])

  useEffect(() => {
    void reloadOverview()
  }, [reloadOverview, ui.refreshTick])

  // Measure actual workbench pixel width + macOS window traffic-light inset collision
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof window === 'undefined') return
    const measure = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0) setWbWidth(Math.round(r.width))
      const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent)
      if (isMac && r.left < 76 && r.top < 42) {
        setTrafficLightPadLeft(Math.max(0, 78 - Math.round(r.left)))
      } else {
        setTrafficLightPadLeft(0)
      }
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [isFullWorkspace])

  useEffect(() => {
    if ((!themeMenuOpen && !navMenuOpen) || typeof document === 'undefined') return
    const onPointerDown = (e: MouseEvent) => {
      if (themeMenuOpen && themePopoverRef.current && !themePopoverRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false)
      }
      if (navMenuOpen && !navMenuRef.current?.contains(e.target as Node) && !navTriggerRef.current?.contains(e.target as Node)) {
        setNavMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [themeMenuOpen, navMenuOpen])

  useLayoutEffect(() => {
    if (!navMenuOpen) return
    const reposition = () => {
      const anchor = navTriggerRef.current?.getBoundingClientRect()
      const panel = navMenuRef.current
      if (!anchor || !panel) return
      const left = compactNav ? anchor.right - panel.offsetWidth : anchor.left
      const below = anchor.bottom + 6
      const top = below + panel.offsetHeight <= window.innerHeight - 8
        ? below
        : anchor.top - panel.offsetHeight - 6
      setNavMenuPosition({
        left: Math.max(8, Math.min(left, window.innerWidth - panel.offsetWidth - 8)),
        top: Math.max(8, Math.min(top, window.innerHeight - panel.offsetHeight - 8)),
      })
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setNavMenuOpen(false)
      navTriggerRef.current?.focus()
    }
    reposition()
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [navMenuOpen, compactNav, wbWidth])

  const handleSelectSkin = async (uiSkin: RsSkinId) => {
    const nextTheme = uiStore.setUiSkin(uiSkin, true)
    try {
      const res = await rsApi.updateConfig({ uiSkin, theme: nextTheme })
      setConfig(res.config)
    } catch {
      /* cached locally */
    }
  }

  const handleSelectTheme = async (theme: RsThemeId) => {
    uiStore.setTheme(theme)
    try {
      const res = await rsApi.updateConfig({ theme })
      setConfig(res.config)
    } catch {
      /* cached locally */
    }
  }

  const handleSelectColorMode = async (colorMode: RsColorMode) => {
    uiStore.setColorMode(colorMode)
    try {
      const res = await rsApi.updateConfig({ colorMode })
      setConfig(res.config)
    } catch {
      /* ignore */
    }
  }

  const handleSelectLanguage = async (language: LanguagePreference) => {
    uiStore.setLanguage(language, false)
    const nextLocale = i18nStore.getResolvedLocale()
    const langKey: MessageKey =
      language === 'zh-CN'
        ? 'common.language.zhCN'
        : language === 'en'
          ? 'common.language.en'
          : language === 'ja'
            ? 'common.language.ja'
            : 'common.language.auto'
    uiStore.showToast(
      translate(nextLocale, 'settings.appearance.languageSaved', {
        lang: translateDynamic(nextLocale, langKey),
      }),
    )
    try {
      const res = await rsApi.updateConfig({ language })
      setConfig(res.config)
    } catch {
      /* cached locally */
    }
  }

  const rawSpaceIds: SpaceId[] =
    Array.isArray(ui.navTabOrder) && ui.navTabOrder.length > 0
      ? ui.navTabOrder
      : CLIENT_DEFAULT_NAV_TAB_ORDER
  const orderedSpaceIds: SpaceId[] = [
    ...rawSpaceIds.filter((id) => id !== 'settings'),
    'settings',
  ]
  const hiddenSpaceSet = new Set<SpaceId>((ui.hiddenNavTabs ?? []).filter((s) => s !== 'settings'))
  const visibleSpaces = orderedSpaceIds
    .filter((id) => !hiddenSpaceSet.has(id) || id === ui.activeSpace)
    .map((id) => SPACE_NAV_META[id])

  const moveNavItem = (from: SpaceId, to: SpaceId) => {
    if (from === 'settings' || to === 'settings' || from === to) return
    const movableIds = orderedSpaceIds.filter((id) => id !== 'settings')
    const nextMovable = moveListItem(movableIds, movableIds.indexOf(from), movableIds.indexOf(to))
    if (nextMovable !== movableIds) {
      uiStore.setNavTabsConfig([...nextMovable, 'settings'], Array.from(hiddenSpaceSet))
    }
  }
  const navDialogIds: SpaceId[] = orderedSpaceIds.filter((id) => id !== 'settings')
  const navDialogOrder = useListReorder([navDialogIds], moveNavItem)

  const handleDropNavItem = (targetId: SpaceId) => {
    const srcId = draggingNavId
    setDraggingNavId(null)
    setDragOverNavId(null)
    if (srcId) moveNavItem(srcId, targetId)
  }

  const handleToggleNavHidden = (spaceId: SpaceId) => {
    if (spaceId === 'settings') return
    const nextHidden = new Set(hiddenSpaceSet)
    if (nextHidden.has(spaceId)) nextHidden.delete(spaceId)
    else nextHidden.add(spaceId)
    uiStore.setNavTabsConfig(orderedSpaceIds, Array.from(nextHidden))
  }

  const handleInsertAndRevealChat = (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => {
    onInsertReference(item, plainDraftMode)
    if (surface === 'main-page') {
      if (onExitMainToChat) onExitMainToChat()
      else if (onSwitchToCompanionSidebar) onSwitchToCompanionSidebar()
    }
  }

  const commonProps = {
    overview,
    uiStore,
    onReloadOverview: reloadOverview,
    onInsertToComposer: handleInsertAndRevealChat,
  }

  const renderActiveSpace = () => {
    switch (ui.activeSpace) {
      case 'home':
        return <HomeSpaceView {...commonProps} />
      case 'archive':
        return <ArchiveSpaceView {...commonProps} />
      case 'reader':
        return <ReaderSpaceView {...commonProps} />
      case 'highlights':
        return <HighlightSpaceView {...commonProps} />
      case 'synapse':
        return <SynapseSpaceView {...commonProps} />
      case 'mind':
        return <MindSpaceView {...commonProps} />
      case 'charts':
        return <VisualChartSpaceView uiStore={uiStore} overview={overview} onReloadOverview={reloadOverview} />
      case 'audio':
        return <AudioSpaceView {...commonProps} />
      case 'data':
        return <DataSpaceView {...commonProps} />
      case 'settings':
        return (
          <SettingsSpaceView
            {...commonProps}
            config={config}
            onConfigSaved={(next) => setConfig(next)}
          />
        )
      default:
        return <HomeSpaceView {...commonProps} />
    }
  }

  const activeAudio = ui.audioQueue[ui.currentTrackIndex]
  const homeHasPlayer = ui.activeSpace === 'home' && ui.homeWidgets.some((widget) => widget.id === 'mini-audio' && widget.visible)
  const showBottomAudioBar = Boolean(activeAudio && ui.activeSpace !== 'audio' && !ui.miniPanels.audio.open && !homeHasPlayer)
  const activeSkinMeta =
    RS_SKIN_DEFINITIONS.find((s) => s.id === ui.uiSkin) ?? RS_SKIN_DEFINITIONS[0]
  const activeThemeMeta =
    RS_THEME_DEFINITIONS.find((t) => t.id === ui.theme) ?? RS_THEME_DEFINITIONS[0]

  // Responsive width breakpoints for compact labels while 100% honoring `ui.buttonDisplayMode`
  const isCompactHeader = wbWidth < 520
  const isUltraCompactHeader = wbWidth < 375
  const btnMode = ui.buttonDisplayMode
  const namedMode = btnMode === 'text' ? 'text' : 'both'

  const headerToolbarItems = [
    { key: 'import', label: t('workbench.toolbars.registry.workbenchHeaderImport') },
    { key: 'search', label: t('workbench.toolbars.registry.workbenchHeaderSearch') },
    { key: 'theme', label: t('workbench.toolbars.registry.workbenchHeaderTheme') },
    {
      key: 'modeSwitch',
      label: isFullWorkspace ? t('workbench.shell.switchToCompanion') : t('workbench.shell.switchToWorkspace'),
    },
  ]

  const navCustomizerPopover = navMenuOpen && createPortal(
    <div
      ref={navMenuRef}
      className="rs-root rs-controls-compact"
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={resolvedScheme}
      data-rs-ignore-anchor="true"
      role="region"
      aria-label={t('workbench.shell.navMenuTitle')}
      style={{
        position: 'fixed',
        ...navMenuPosition,
        boxSizing: 'border-box',
        width: 'min(296px, calc(100vw - 16px))',
        maxHeight: 'calc(100dvh - 16px)',
        overflowY: 'auto',
        color: 'var(--rs-ink-1)',
        padding: 10,
        borderRadius: 'var(--rs-radius-card)',
        background: 'var(--rs-surface)',
        border: '1px solid var(--rs-border-strong)',
        boxShadow: 'var(--rs-shadow-pop)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        zIndex: 10300,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingBottom: 6,
          borderBottom: '1px solid var(--rs-border)',
          fontSize: 11.5,
          fontWeight: 600,
        }}
      >
        <span>{t('workbench.shell.navMenuTitle')}</span>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-label={t('workbench.shell.navResetAria')}
          title={t('workbench.shell.navResetTitle')}
          onClick={() => uiStore.setNavTabsConfig(CLIENT_DEFAULT_NAV_TAB_ORDER, [])}
          style={{
            color: 'var(--rs-accent)',
            fontSize: 11,
            fontWeight: 600,
            padding: '2px 5px',
          }}
        >
          <RsBtnLabel mode={btnMode} iconStyle={ui.iconStyle} icon="undo" label={t('common.action.reset')} size={11} />
        </button>
      </div>
      <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
        {t('workbench.shell.navMenuHint')}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 280, overflowY: 'auto' }}>
        {([...navDialogIds, 'settings' as const]).map((sid) => {
          const meta = SPACE_NAV_META[sid]
          const visible = !hiddenSpaceSet.has(sid)
          const locked = sid === 'settings'
          const row = navDialogOrder(sid)
          const canReorder = !locked
          const reorderProps = { row, label: meta.shortLabel, mode: btnMode, iconStyle: ui.iconStyle }
          return (
            <div
              key={sid}
              {...(canReorder ? row.target : {})}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '4px 6px',
                borderRadius: 6,
                background: visible ? 'transparent' : 'var(--rs-surface-subtle)',
                fontSize: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                {canReorder && <ReorderHandle {...reorderProps} />}
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    cursor: locked ? 'default' : 'pointer',
                    color: visible ? 'var(--rs-ink-1)' : 'var(--rs-ink-3)',
                    minWidth: 0,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={locked}
                    onChange={() => handleToggleNavHidden(sid)}
                    style={{ margin: 0, accentColor: 'var(--rs-accent)' }}
                  />
                  <RsIcon name={sid} mode={ui.iconStyle} size={12.5} />
                  <span style={{ whiteSpace: 'nowrap' }}>{meta.shortLabel}</span>
                </label>
              </div>
              {canReorder ? (
                <ReorderArrows {...reorderProps} />
              ) : (
                <span style={{ color: 'var(--rs-ink-3)' }}>
                  {compactNav ? t('workbench.shell.navLockedEnd') : t('workbench.shell.navLockedBottom')}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>,
    document.body,
  )

  return (
    <div
      ref={rootRef}
      className="rs-root"
      data-rs-workbench="true"
      data-rs-surface={surface}
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={resolvedScheme}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 auto',
        width: '100%',
        height: '100%',
        minWidth: 0,
        minHeight: 0,
        background: 'var(--rs-canvas, #F7F6F2)',
        color: 'var(--rs-ink-1, #1C1917)',
        fontSize: 13,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Unified Responsive Header Bar (Desktop Window Drag Enabled + Zero Narrow-Sidebar Overlap) */}
      <header
        ref={headerRef}
        className="rs-window-drag rs-workbench-header"
        style={{
          minHeight: 46,
          padding: `4px 12px 4px ${14 + trafficLightPadLeft}px`,
          borderBottom: '1px solid var(--rs-border)',
          background: 'var(--rs-header-bg)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexShrink: 0,
          position: 'relative',
          zIndex: 90,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            minWidth: 0,
            flex: '1 1 auto',
          }}
        >
          <span
            className="rs-window-no-drag"
            onClick={() => uiStore.setActiveSpace('home')}
            title={t('workbench.shell.backHomeTitle')}
            style={{
              width: 22,
              height: 22,
              borderRadius: 6,
              background: 'var(--rs-primary-bg)',
              color: 'var(--rs-primary-fg)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'var(--rs-font-display)',
              fontWeight: 700,
              fontSize: 12,
              flexShrink: 0,
              cursor: 'pointer',
            }}
          >
            R
          </span>
          {!isUltraCompactHeader && (
            <span
              className="rs-window-no-drag"
              onClick={() => uiStore.setActiveSpace('home')}
              style={{
                fontWeight: 600,
                fontSize: 13.5,
                letterSpacing: '-0.01em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                cursor: 'pointer',
              }}
            >
              ReadingSpace
            </span>
          )}
          {!isCompactHeader && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11.5,
                color: 'var(--rs-ink-3)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--rs-accent)',
                  opacity: 0.85,
                  flexShrink: 0,
                }}
              />
              <span>
                {overview?.isStandaloneMode !== false
                  ? t('workbench.shell.standaloneBadge')
                  : overview?.libraryName || t('workbench.shell.mountedBadgeFallback')}
              </span>
            </span>
          )}
          <WorkbenchMiniDockTray uiStore={uiStore} compact={isCompactHeader} />
        </div>

        <div className="rs-window-no-drag" style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {isToolbarItemVisible(ui, 'workbench-header', 'import') && (
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              onClick={() => uiStore.openArchiveImportModal('url')}
              aria-label={t('workbench.shell.importAria')}
              title={t('workbench.shell.importTitle')}
              style={{ padding: isCompactHeader ? '5px 7px' : '6px 10px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={btnMode}
                iconStyle={ui.iconStyle}
                icon="plus"
                label={isFullWorkspace && !isCompactHeader ? t('workbench.shell.importFull') : t('workbench.shell.importShort')}
                size={13}
              />
            </button>
          )}

          {isToolbarItemVisible(ui, 'workbench-header', 'search') && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              onClick={() => uiStore.setActiveSpace('data')}
              aria-label={t('workbench.shell.globalSearchAria')}
              title={t('workbench.shell.globalSearchAria')}
              style={{ padding: isCompactHeader ? '5px 7px' : '6px 10px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={btnMode}
                iconStyle={ui.iconStyle}
                icon="search"
                label={isFullWorkspace && !isCompactHeader ? t('nav.spaces.data') : t('nav.spaces.dataShort')}
                size={13}
              />
            </button>
          )}

          {/* Embedded Mini-Window Tray (#16: zero overlap with space navigation bar!) */}
          {/* Compact Palette Quick Switcher */}
          {isToolbarItemVisible(ui, 'workbench-header', 'theme') && (
            <div ref={themePopoverRef} style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="workbench-theme-switcher-button"
                aria-label={t('workbench.shell.skinThemeAria')}
                title={t('workbench.shell.skinThemeTitle', { skin: activeSkinMeta.name, theme: activeThemeMeta.name })}
                className="rs-btn rs-btn-secondary"
                onClick={() => setThemeMenuOpen((v) => !v)}
                style={{
                  padding: isCompactHeader ? '5px 7px' : '6px 9px',
                  fontSize: 12,
                  borderColor: themeMenuOpen ? 'var(--rs-accent)' : undefined,
                }}
              >
                <RsBtnLabel
                  mode={btnMode}
                  iconStyle={ui.iconStyle}
                  icon="palette"
                  label={
                    isFullWorkspace && !isCompactHeader
                      ? `${activeSkinMeta.name} · ${activeThemeMeta.name}`
                      : t('workbench.shell.skinShort')
                  }
                  size={13.5}
                />
              </button>

              {themeMenuOpen && (
                <div
                  data-testid="workbench-theme-popover"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 7px)',
                    right: 0,
                    width: 'min(336px, calc(100vw - 16px))',
                    padding: 12,
                    borderRadius: 'var(--rs-radius-card)',
                    background: 'var(--rs-surface)',
                    border: '1px solid var(--rs-border-strong)',
                    boxShadow: 'var(--rs-shadow-pop)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    zIndex: 120,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 650 }}>{t('workbench.shell.skinMenuHeading')}</span>
                      <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>{activeSkinMeta.name}</span>
                    </div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                      {RS_SKIN_DEFINITIONS.map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          className="rs-segmented-item"
                          data-active={ui.uiSkin === sk.id ? 'true' : 'false'}
                          aria-label={t('workbench.shell.switchSkinAria', { name: sk.name })}
                          title={`${sk.name} · ${sk.tagline}`}
                          onClick={() => void handleSelectSkin(sk.id)}
                          style={{ justifyContent: 'center', padding: '4px 4px', fontSize: 11.5, whiteSpace: 'nowrap', minWidth: 0 }}
                        >
                          <span>{sk.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingTop: 6, borderTop: '1px solid var(--rs-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 650 }}>{t('workbench.shell.themeMenuHeading')}</span>
                      <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>{activeThemeMeta.name}</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                      {RS_THEME_DEFINITIONS.map((themeItem) => {
                        const selected = ui.theme === themeItem.id
                        const swatchBg = resolvedScheme === 'dark' ? themeItem.preview.darkCanvas : themeItem.preview.canvas
                        return (
                          <button
                            key={themeItem.id}
                            type="button"
                            data-testid={`theme-option-${themeItem.id}`}
                            aria-label={t('workbench.shell.switchThemeAria', { name: themeItem.name })}
                            title={`${themeItem.name} · ${themeItem.tagline}`}
                            onClick={() => void handleSelectTheme(themeItem.id)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              padding: '5px 8px',
                              borderRadius: 'var(--rs-radius-ctrl)',
                              border: selected ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                              background: selected ? 'var(--rs-accent-soft)' : 'transparent',
                              color: 'var(--rs-ink-1)',
                              cursor: 'pointer',
                              textAlign: 'left',
                              fontFamily: 'inherit',
                              minWidth: 0,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              <span
                                style={{
                                  width: 18,
                                  height: 18,
                                  borderRadius: 5,
                                  background: swatchBg,
                                  border: '1px solid rgba(128,128,128,0.25)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 1.5,
                                  flexShrink: 0,
                                }}
                              >
                                <span style={{ width: 5, height: 5, borderRadius: '50%', background: themeItem.preview.primary }} />
                                <span style={{ width: 5, height: 5, borderRadius: '50%', background: themeItem.preview.accent }} />
                              </span>
                              <span style={{ fontSize: 11.5, fontWeight: selected ? 600 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {themeItem.name}
                              </span>
                            </div>
                            {selected && (
                              <RsIcon name="check" mode={ui.iconStyle} size={11.5} style={{ color: 'var(--rs-accent)' }} />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div
                    style={{
                      paddingTop: 8,
                      borderTop: '1px solid var(--rs-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                    }}
                  >
                    <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('workbench.shell.colorModeLabel')}</span>
                    <div className="rs-segmented">
                      {(
                        [
                          ['auto', 'monitor', t('workbench.shell.colorModeAutoShort')],
                          ['light', 'sun', t('workbench.shell.colorModeLightShort')],
                          ['dark', 'moon', t('workbench.shell.colorModeDarkShort')],
                        ] as const
                      ).map(([m, ic, label]) => (
                        <button
                          key={m}
                          type="button"
                          className="rs-segmented-item"
                          data-active={ui.colorMode === m ? 'true' : 'false'}
                          aria-label={t('workbench.shell.colorModeAria', { label })}
                          title={t('workbench.shell.colorModeAria', { label })}
                          onClick={() => void handleSelectColorMode(m)}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    data-testid="workbench-popover-language-section"
                    style={{
                      paddingTop: 8,
                      borderTop: '1px solid var(--rs-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
                        {t('settings.appearance.language')}
                      </span>
                      <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
                        {translateDynamic(
                          locale,
                          ui.language === 'zh-CN'
                            ? 'common.language.zhCN'
                            : ui.language === 'en'
                              ? 'common.language.en'
                              : ui.language === 'ja'
                                ? 'common.language.ja'
                                : 'common.language.auto',
                        )}
                      </span>
                    </div>
                    <div
                      className="rs-segmented"
                      style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}
                    >
                      {(
                        [
                          ['auto', 'monitor', 'common.language.autoShort', 'common.language.auto'],
                          ['zh-CN', 'languages', 'common.language.zhCN', 'common.language.zhCN'],
                          ['en', 'languages', 'common.language.en', 'common.language.en'],
                          ['ja', 'languages', 'common.language.ja', 'common.language.ja'],
                        ] as const
                      ).map(([lang, ic, shortKey, fullKey]) => {
                        const active = ui.language === lang
                        const shortLabel = translateDynamic(locale, shortKey)
                        const fullLabel = translateDynamic(locale, fullKey)
                        const optionTitle = t('settings.appearance.languageOptionTitle', {
                          label: t('settings.appearance.language'),
                          value: fullLabel,
                        })
                        return (
                          <button
                            key={lang}
                            type="button"
                            data-testid={`language-option-${lang}`}
                            className="rs-segmented-item"
                            data-active={active ? 'true' : 'false'}
                            aria-label={optionTitle}
                            title={optionTitle}
                            onClick={() => void handleSelectLanguage(lang)}
                            style={{
                              justifyContent: 'center',
                              padding: '3px 4px',
                              fontSize: 11,
                              whiteSpace: 'nowrap',
                              minWidth: 0,
                            }}
                          >
                            <RsBtnLabel
                              mode={namedMode}
                              iconStyle={ui.iconStyle}
                              icon={ic}
                              label={shortLabel}
                              size={11}
                            />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {isToolbarItemVisible(ui, 'workbench-header', 'modeSwitch') &&
            surface === 'right-sidebar' &&
            onSwitchToMainPage && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                onClick={onSwitchToMainPage}
                aria-label={t('workbench.shell.workspaceSwitchAria')}
                title={t('workbench.shell.workspaceSwitchAria')}
                style={{ padding: isCompactHeader ? '5px 7px' : '6px 9px', fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={btnMode}
                  iconStyle={ui.iconStyle}
                  icon="fullscreen"
                  label={wbWidth < 490 ? t('workbench.shell.workspaceShort') : t('workbench.shell.workspaceFull')}
                  size={13}
                />
              </button>
            )}

          {isToolbarItemVisible(ui, 'workbench-header', 'modeSwitch') &&
            surface === 'main-page' &&
            onSwitchToCompanionSidebar && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                onClick={onSwitchToCompanionSidebar}
                aria-label={t('workbench.shell.companionSwitchAria')}
                title={t('workbench.shell.companionSwitchAria')}
                style={{ padding: isCompactHeader ? '5px 7px' : '6px 9px', fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={btnMode}
                  iconStyle={ui.iconStyle}
                  icon="sidebar"
                  label={isCompactHeader ? t('nav.companion.sidebarShort') : t('nav.companion.sidebar')}
                  size={13}
                />
              </button>
            )}

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="workbench-header"
            title={t('workbench.shell.headerToolbarCustomizeTitle')}
            items={headerToolbarItems}
            compact
          />
        </div>
      </header>

      {/* Edge Neural Speech Disconnect Reconnect Banner */}
      {ui.edgeDisconnectedNotice && (ui.ttsConfig?.provider ?? 'edge') === 'edge' && (
        <div
          className="rs-window-no-drag"
          style={{
            padding: '7px 14px',
            background: 'rgba(217, 119, 6, 0.12)',
            borderBottom: '1px solid rgba(217, 119, 6, 0.32)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--rs-ink-1)' }}>
            <RsIcon name="bell" mode={ui.iconStyle} size={13.5} style={{ color: '#D97706' }} />
            <span>
              <strong>{t('workbench.shell.edgeDisconnectedBold')}</strong>
              {t('workbench.shell.edgeDisconnectedRest')}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('workbench.shell.edgeReconnectAria')}
              disabled={!canUseLocalEdgeCompanion()}
              title={t('workbench.shell.edgeReconnectTitle')}
              onClick={() => void uiStore.openEdgeCompanionInBrowser()}
              style={{ padding: '4px 9px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={btnMode}
                iconStyle={ui.iconStyle}
                icon="refresh"
                label={t('workbench.shell.edgeReconnectLabel')}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('workbench.shell.edgeDismissAria')}
              title={t('workbench.shell.edgeDismissTitle')}
              onClick={() => uiStore.dismissEdgeDisconnectedNotice()}
              style={{ padding: '3px 6px', fontSize: 11.5 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12.5} />
            </button>
          </div>
        </div>
      )}

      {/* Top-Row Horizontal Collapsible Floating Mini-Windows (`FloatingMiniDock`) */}
      <FloatingMiniDock
        uiStore={uiStore}
        insideWorkbench
        onReloadOverview={reloadOverview}
        onInsertToComposer={handleInsertAndRevealChat}
      />

      {/* Draggable & Customizable Top Space Tab Bar (Both in Right-Sidebar & Narrow Fullscreen) */}
      {compactNav && (
        <div
          className="rs-compact-nav-wrap"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: '5px 10px',
            borderBottom: '1px solid var(--rs-border)',
            background: 'var(--rs-sidebar)',
            flexShrink: 0,
            position: 'relative',
            zIndex: 80,
          }}
        >
          <nav
            className="rs-no-scrollbar"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              overflowX: 'auto',
              flex: 1,
              minWidth: 0,
            }}
          >
            {visibleSpaces.map((item) => {
              const active = ui.activeSpace === item.id
              const isLockedEnd = item.id === 'settings'
              const isDropTarget = !isLockedEnd && dragOverNavId === item.id && draggingNavId !== item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  draggable={!isLockedEnd}
                  onDragStart={(e) => {
                    if (isLockedEnd) {
                      e.preventDefault()
                      return
                    }
                    setDraggingNavId(item.id)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', item.id)
                  }}
                  onDragOver={(e) => {
                    if (isLockedEnd) return
                    e.preventDefault()
                    if (dragOverNavId !== item.id) setDragOverNavId(item.id)
                  }}
                  onDragEnd={() => {
                    setDraggingNavId(null)
                    setDragOverNavId(null)
                  }}
                  onDrop={(e) => {
                    if (isLockedEnd) return
                    e.preventDefault()
                    handleDropNavItem(item.id)
                  }}
                  onClick={() => uiStore.setActiveSpace(item.id)}
                  aria-label={item.label}
                  title={
                    isLockedEnd
                      ? t('workbench.shell.navItemLockedTitle', { label: item.label })
                      : t('workbench.shell.navItemDragTitle', { label: item.label })
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 9px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    border: isDropTarget
                      ? '1.5px dashed var(--rs-accent)'
                      : active
                        ? '1px solid var(--rs-border)'
                        : '1px solid transparent',
                    cursor: draggingNavId === item.id ? 'grabbing' : 'pointer',
                    fontFamily: 'inherit',
                    fontSize: 12,
                    fontWeight: active ? 600 : 500,
                    background: active ? 'var(--rs-surface)' : 'transparent',
                    color: active ? 'var(--rs-ink-1)' : 'var(--rs-ink-2)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.04)' : 'none',
                    whiteSpace: 'nowrap',
                    opacity: draggingNavId === item.id ? 0.55 : 1,
                  }}
                >
                  <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={item.id} label={item.shortLabel} size={13} />
                </button>
              )
            })}
          </nav>

          <div style={{ flexShrink: 0 }}>
            <button
              ref={navTriggerRef}
              aria-expanded={navMenuOpen}
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={() => setNavMenuOpen((v) => !v)}
              aria-label={t('workbench.shell.navCustomizeAria')}
              title={t('workbench.shell.navCustomizeTitle')}
              style={{
                padding: '4px 6px',
                fontSize: 11,
                color: navMenuOpen || hiddenSpaceSet.size > 0 ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
              }}
            >
              <RsBtnLabel
                mode={btnMode}
                iconStyle={ui.iconStyle}
                icon="sliders"
                label={t('workbench.shell.navCustomizeShort')}
                size={12.5}
              />
            </button>
          </div>
        </div>
      )}

      {navCustomizerPopover}

      {/* Main Workspace Body */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {!compactNav && (
          <aside
            className="rs-scroll rs-workbench-sidebar"
            style={{
              width: 204,
              padding: '12px 10px',
              borderRight: '1px solid var(--rs-border)',
              background: 'var(--rs-sidebar)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              flexShrink: 0,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 8px 6px',
                  position: 'relative',
                }}
              >
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: 'var(--rs-ink-3)',
                    letterSpacing: '0.04em',
                  }}
                >
                  {t('workbench.shell.sidebarNavHeading')}
                </span>
                <button
                  ref={navTriggerRef}
                  aria-expanded={navMenuOpen}
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() => setNavMenuOpen((v) => !v)}
                  aria-label={t('workbench.shell.sidebarCustomizeAria')}
                  title={t('workbench.shell.sidebarCustomizeTitle')}
                  style={{
                    padding: '2px 5px',
                    fontSize: 10.5,
                    color: navMenuOpen || hiddenSpaceSet.size > 0 ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
                  }}
                >
                  <RsBtnLabel
                    mode={btnMode}
                    iconStyle={ui.iconStyle}
                    icon="sliders"
                    label={t('workbench.shell.sidebarCustomizeShort')}
                    size={11.5}
                  />
                </button>
              </div>

              {visibleSpaces
                .filter((item) => item.id !== 'settings')
                .map((item) => {
                  const active = ui.activeSpace === item.id
                  const isDropTarget = dragOverNavId === item.id && draggingNavId !== item.id
                  const badge =
                    item.id === 'highlights' && (overview?.totalHighlights ?? 0) > 0
                      ? overview?.totalHighlights
                      : item.id === 'archive' && (overview?.totalArchives ?? 0) > 0
                        ? overview?.totalArchives
                        : item.id === 'charts' && (overview?.totalVisualCharts ?? 0) > 0
                          ? overview?.totalVisualCharts
                          : null
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        setDraggingNavId(item.id)
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', item.id)
                      }}
                      onDragOver={(e) => {
                        e.preventDefault()
                        if (dragOverNavId !== item.id) setDragOverNavId(item.id)
                      }}
                      onDragEnd={() => {
                        setDraggingNavId(null)
                        setDragOverNavId(null)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        handleDropNavItem(item.id)
                      }}
                      className="rs-nav-item"
                      data-active={active ? 'true' : 'false'}
                      onClick={() => uiStore.setActiveSpace(item.id)}
                      aria-label={item.label}
                      title={t('workbench.shell.navItemSidebarDragTitle', { label: item.label })}
                      style={{
                        border: isDropTarget ? '1.5px dashed var(--rs-accent)' : undefined,
                        cursor: draggingNavId === item.id ? 'grabbing' : 'pointer',
                        opacity: draggingNavId === item.id ? 0.55 : 1,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                        {namedMode !== 'text' && (
                          <span className="rs-nav-icon-slot">
                            <RsIcon name={item.id} mode={ui.iconStyle} size={14.5} />
                          </span>
                        )}
                        <span>{item.label}</span>
                      </span>
                      {badge !== null && (
                        <span
                          className="rs-num rs-nav-badge"
                          style={{
                            marginLeft: 'auto',
                            fontSize: 11,
                            color: active ? 'var(--rs-ink-2)' : 'var(--rs-ink-3)',
                            fontWeight: 500,
                          }}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  )
                })}
            </div>

            <div style={{ paddingTop: 10, borderTop: '1px solid var(--rs-border)' }}>
              <button
                type="button"
                className="rs-nav-item"
                data-active={ui.activeSpace === 'settings' ? 'true' : 'false'}
                aria-label={t('workbench.shell.settingsAndConnectors')}
                title={t('workbench.shell.settingsAndConnectors')}
                onClick={() => uiStore.setActiveSpace('settings')}
              >
                {namedMode !== 'text' && (
                  <span className="rs-nav-icon-slot">
                    <RsIcon name="settings" mode={ui.iconStyle} size={14.5} />
                  </span>
                )}
                <span>{t('workbench.shell.settingsAndConnectors')}</span>
              </button>
            </div>
          </aside>
        )}

        <main
          className="rs-scroll"
          style={{
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            overflowY: 'auto',
            padding: isFullWorkspace && wbWidth >= 720 ? '18px 24px 26px' : '12px 12px 22px',
          }}
        >
          <div
            style={{
              maxWidth: ui.activeSpace === 'mind' || ui.activeSpace === 'reader' ? 1240 : 1120,
              margin: '0 auto',
              height: ui.activeSpace === 'reader' || ui.activeSpace === 'mind' ? '100%' : undefined,
            }}
          >
            <WorkbenchSpaceErrorBoundary
              activeSpace={ui.activeSpace}
              onResetHome={() => uiStore.setActiveSpace('home')}
            >
              {renderActiveSpace()}
            </WorkbenchSpaceErrorBoundary>
          </div>
        </main>
      </div>

      {/* Out-of-Flow Right-Bottom Slide-In Toast */}
      {ui.toastMessage && (
        <div
          className="rs-toast-floating"
          data-rs-ignore-anchor="true"
          onClick={() => uiStore.dismissToast()}
          title={t('workbench.shell.toastDismissTitle')}
          style={{
            position: 'fixed',
            right: 22,
            bottom: showBottomAudioBar ? 56 : 22,
            zIndex: 10500,
            maxWidth: 'min(420px, calc(100vw - 40px))',
            padding: '9px 14px',
            borderRadius: 'var(--rs-radius-card)',
            background: 'var(--rs-surface)',
            border: '1px solid var(--rs-border-strong)',
            boxShadow: 'var(--rs-shadow-pop)',
            color: 'var(--rs-ink-1)',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
          }}
        >
          <span style={{ color: 'var(--rs-accent)', display: 'inline-flex', flexShrink: 0 }}>
            <RsIcon name="check" mode={ui.iconStyle} size={14} />
          </span>
          <span style={{ lineHeight: 1.45, flex: 1 }}>{ui.toastMessage}</span>
          <span style={{ color: 'var(--rs-ink-3)', display: 'inline-flex', flexShrink: 0 }}>
            <RsIcon name="close" mode={ui.iconStyle} size={12} />
          </span>
        </div>
      )}

      {/* Persistent Bottom Audio Strip */}
      {showBottomAudioBar && activeAudio && (
        <div
          style={{
            padding: '8px 16px',
            borderTop: '1px solid var(--rs-border)',
            background: 'var(--rs-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          <div
            onClick={() => uiStore.openMiniPanel('audio', true)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, cursor: 'pointer' }}
          >
            <span style={{ color: 'var(--rs-accent)', display: 'inline-flex' }}>
              <RsIcon name="audio" mode={ui.iconStyle} size={14} />
            </span>
            <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeAudio.title}
            </span>
            <span className="rs-num" style={{ color: 'var(--rs-ink-3)', fontSize: 11 }}>
              {ui.speechRate}x
            </span>
            {ui.ttsFallbackActive && (
              <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>{t('workbench.shell.audioSystemFallback')}</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={ui.isPlaying ? t('workbench.shell.audioPauseAria') : t('workbench.shell.audioResumeAria')}
              title={ui.isPlaying ? t('workbench.shell.audioPauseAria') : t('workbench.shell.audioResumeAria')}
              onClick={uiStore.togglePlayPause}
            >
              <RsBtnLabel
                mode={btnMode}
                iconStyle={ui.iconStyle}
                icon={ui.isPlaying ? 'pause' : 'play'}
                label={ui.isPlaying ? t('workbench.shell.audioPauseShort') : t('workbench.shell.audioResumeShort')}
                size={12}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('workbench.shell.audioStopAria')}
              title={t('workbench.shell.audioStopAria')}
              onClick={uiStore.clearAudioQueue}
              style={{ padding: '4px 6px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={13} />
            </button>
          </div>
        </div>
      )}
      <CrossSpaceTransferModal uiStore={uiStore} />
    </div>
  )
}
