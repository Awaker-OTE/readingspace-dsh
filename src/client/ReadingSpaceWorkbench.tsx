import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import type {
  ReadingSpaceOverview,
  ReadingSpacePluginConfig,
  RsColorMode,
  RsThemeId,
  SpaceId,
} from '../core/types.ts'
import { CLIENT_DEFAULT_NAV_TAB_ORDER, rsApi } from './api.ts'
import { FloatingMiniDock } from './FloatingMiniDock.tsx'
import { RsBtnLabel, RsIcon } from './icons.tsx'
import { ArchiveSpaceView, ReaderSpaceView } from './spaces/ArchiveAndReaderViews.tsx'
import { HighlightSpaceView, SynapseSpaceView } from './spaces/HighlightAndSynapseViews.tsx'
import { AudioSpaceView, DataSpaceView, HomeSpaceView } from './spaces/HomeAndDataViews.tsx'
import { MindSpaceView, SettingsSpaceView } from './spaces/MindAndSettingsViews.tsx'
import type { ReadingSpaceUiStore } from './state.ts'
import { ensureRsThemeStyles, RS_THEME_DEFINITIONS, useResolvedColorScheme } from './theme.tsx'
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
          <div style={{ fontWeight: 600, fontSize: 14 }}>当前视图渲染遇到异常</div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-2, #57534E)', fontFamily: 'var(--rs-font-mono, monospace)' }}>
            {this.state.error}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              onClick={() => {
                this.setState({ error: null })
                this.props.onResetHome()
              }}
            >
              重试并返回主页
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

export const SPACE_NAV_META: Record<SpaceId, { id: SpaceId; label: string; shortLabel: string }> = {
  home: { id: 'home', label: '主页概览', shortLabel: '主页' },
  archive: { id: 'archive', label: '藏书书架', shortLabel: '藏书' },
  reader: { id: 'reader', label: '沉浸阅读', shortLabel: '阅读' },
  highlights: { id: 'highlights', label: '摘录卡片', shortLabel: '卡片' },
  synapse: { id: 'synapse', label: '闪念速记', shortLabel: '速记' },
  mind: { id: 'mind', label: '思维导图', shortLabel: '脑图' },
  audio: { id: 'audio', label: '音频朗读', shortLabel: '音频' },
  data: { id: 'data', label: '全域检索', shortLabel: '检索' },
  settings: { id: 'settings', label: '空间设置', shortLabel: '设置' },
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
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)
  const [overview, setOverview] = useState<ReadingSpaceOverview | null>(null)
  const [config, setConfig] = useState<ReadingSpacePluginConfig | null>(null)
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const [navMenuOpen, setNavMenuOpen] = useState(false)
  const [draggingNavId, setDraggingNavId] = useState<SpaceId | null>(null)
  const [dragOverNavId, setDragOverNavId] = useState<SpaceId | null>(null)

  const rootRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  const themePopoverRef = useRef<HTMLDivElement | null>(null)
  const navMenuRef = useRef<HTMLDivElement | null>(null)

  const isFullWorkspace = surface === 'main-page'
  const [wbWidth, setWbWidth] = useState<number>(() => (isFullWorkspace ? 1080 : 390))
  const [trafficLightPadLeft, setTrafficLightPadLeft] = useState<number>(0)

  const reloadOverview = useCallback(async () => {
    try {
      const res = await rsApi.overview()
      setOverview(res.overview)
      setConfig(res.config)
      uiStore.setBadges(res.overview.totalHighlights, res.overview.totalSynapseItems)
      uiStore.setIconStyle(res.config.iconStyle)
      uiStore.setButtonDisplayMode(res.config.buttonDisplayMode)
      uiStore.setColorLabels(res.config.colorLabels)
      if (res.config.highlightPalette) {
        uiStore.setHighlightPalette(res.config.highlightPalette)
      }
      uiStore.setEdgeCompanionStatus(res.edgeCompanion)
      if (res.config.theme) uiStore.setTheme(res.config.theme)
      if (res.config.colorMode) uiStore.setColorMode(res.config.colorMode)
      uiStore.syncRuntimeConfig(
        res.config.tts,
        res.config.ttsRate,
        res.config.quickTemplates,
        res.ttsVoices,
        {
          dshModels: res.dshModels.models,
          dshDefaultRoute: res.dshModels.defaultRoute,
          quickExplainModelOverride: res.config.quickExplainModelOverride,
          quickTranslateModelOverride: res.config.quickTranslateModelOverride,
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
      if (navMenuOpen && navMenuRef.current && !navMenuRef.current.contains(e.target as Node)) {
        setNavMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [themeMenuOpen, navMenuOpen])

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

  const orderedSpaceIds: SpaceId[] =
    Array.isArray(ui.navTabOrder) && ui.navTabOrder.length > 0
      ? ui.navTabOrder
      : CLIENT_DEFAULT_NAV_TAB_ORDER
  const hiddenSpaceSet = new Set<SpaceId>((ui.hiddenNavTabs ?? []).filter((s) => s !== 'settings'))
  const visibleSpaces = orderedSpaceIds
    .filter((id) => !hiddenSpaceSet.has(id) || id === ui.activeSpace)
    .map((id) => SPACE_NAV_META[id])

  const handleDropNavItem = (targetId: SpaceId) => {
    const srcId = draggingNavId
    setDraggingNavId(null)
    setDragOverNavId(null)
    if (!srcId || srcId === targetId) return
    const nextOrder = [...orderedSpaceIds]
    const fromIdx = nextOrder.indexOf(srcId)
    const toIdx = nextOrder.indexOf(targetId)
    if (fromIdx < 0 || toIdx < 0) return
    nextOrder.splice(fromIdx, 1)
    nextOrder.splice(toIdx, 0, srcId)
    uiStore.setNavTabsConfig(nextOrder, Array.from(hiddenSpaceSet))
  }

  const handleMoveNavOffset = (spaceId: SpaceId, delta: -1 | 1) => {
    const nextOrder = [...orderedSpaceIds]
    const idx = nextOrder.indexOf(spaceId)
    const targetIdx = idx + delta
    if (idx < 0 || targetIdx < 0 || targetIdx >= nextOrder.length) return
    const [moved] = nextOrder.splice(idx, 1)
    nextOrder.splice(targetIdx, 0, moved)
    uiStore.setNavTabsConfig(nextOrder, Array.from(hiddenSpaceSet))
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
  const showBottomAudioBar = Boolean(activeAudio && ui.activeSpace !== 'audio' && !ui.miniPanels.audio.open)
  const activeThemeMeta =
    RS_THEME_DEFINITIONS.find((t) => t.id === ui.theme) ?? RS_THEME_DEFINITIONS[0]

  // Responsive width breakpoints so narrow sidebars NEVER overlap title & action buttons
  const isCompactHeader = wbWidth < 520
  const isUltraCompactHeader = wbWidth < 375
  const effectiveBtnMode = isUltraCompactHeader ? 'icon' : isCompactHeader ? 'both' : ui.buttonDisplayMode

  const headerToolbarItems = [
    { key: 'import', label: '导入文章 / 新建' },
    { key: 'search', label: '全域检索' },
    { key: 'theme', label: '外观主题切换' },
    { key: 'modeSwitch', label: isFullWorkspace ? '切换伴读侧栏' : '切换全屏工作台' },
  ]

  const renderNavCustomizerPopover = (align: 'left' | 'right' = 'right') => (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        top: 'calc(100% + 6px)',
        ...(align === 'right' ? { right: 0 } : { left: 0 }),
        width: 236,
        padding: 10,
        borderRadius: 'var(--rs-radius-card)',
        background: 'var(--rs-surface)',
        border: '1px solid var(--rs-border-strong)',
        boxShadow: 'var(--rs-shadow-pop)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        zIndex: 200,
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
        <span>导航 Tab 排序与显隐</span>
        <button
          type="button"
          onClick={() => uiStore.setNavTabsConfig(CLIENT_DEFAULT_NAV_TAB_ORDER, [])}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--rs-accent)',
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer',
            padding: 0,
          }}
        >
          重置
        </button>
      </div>
      <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
        可直接拖拽顶栏 Tab 调整顺序，也可在此勾选显示或隐藏
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 280, overflowY: 'auto' }}>
        {orderedSpaceIds.map((sid, idx) => {
          const meta = SPACE_NAV_META[sid]
          const visible = !hiddenSpaceSet.has(sid)
          const locked = sid === 'settings'
          return (
            <div
              key={sid}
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

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  disabled={idx === 0}
                  onClick={() => handleMoveNavOffset(sid, -1)}
                  title="前移"
                  style={{ padding: '2px 4px', fontSize: 10.5 }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  disabled={idx === orderedSpaceIds.length - 1}
                  onClick={() => handleMoveNavOffset(sid, 1)}
                  title="后移"
                  style={{ padding: '2px 4px', fontSize: 10.5 }}
                >
                  ↓
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )

  return (
    <div
      ref={rootRef}
      className="rs-root"
      data-rs-workbench="true"
      data-rs-surface={surface}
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
      {/* Unified Responsive Header Bar (Traffic-Light Safe & Zero Narrow-Sidebar Overlap) */}
      <header
        ref={headerRef}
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
            overflow: 'hidden',
            flex: '1 1 auto',
          }}
        >
          <span
            onClick={() => uiStore.setActiveSpace('home')}
            title="返回 ReadingSpace 主页"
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
              <span>{overview?.isStandaloneMode !== false ? '独立空间' : overview?.libraryName || '挂载库'}</span>
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {isToolbarItemVisible(ui, 'workbench-header', 'import') && (
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              onClick={() => uiStore.openArchiveImportModal('url')}
              title="抓取文章链接或导入 PDF / EPUB / Markdown"
              style={{ padding: isCompactHeader ? '5px 8px' : '6px 10px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={effectiveBtnMode}
                iconStyle={ui.iconStyle}
                icon="plus"
                label={isFullWorkspace && !isCompactHeader ? '导入文章 / 新建' : '导入'}
                size={13}
              />
            </button>
          )}

          {isToolbarItemVisible(ui, 'workbench-header', 'search') && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              onClick={() => uiStore.setActiveSpace('data')}
              title="全域跨空间检索"
              style={{ padding: isCompactHeader ? '5px 8px' : '6px 10px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={isFullWorkspace && !isCompactHeader ? ui.buttonDisplayMode : 'icon'}
                iconStyle={ui.iconStyle}
                icon="search"
                label="全域检索"
                size={13}
              />
            </button>
          )}

          {/* Compact Palette Quick Switcher */}
          {isToolbarItemVisible(ui, 'workbench-header', 'theme') && (
            <div ref={themePopoverRef} style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="workbench-theme-switcher-button"
                aria-label="切换外观主题"
                title={`外观主题：${activeThemeMeta.name}`}
                className="rs-btn rs-btn-secondary"
                onClick={() => setThemeMenuOpen((v) => !v)}
                style={{
                  padding: isCompactHeader ? '5px 8px' : '6px 9px',
                  fontSize: 12,
                  borderColor: themeMenuOpen ? 'var(--rs-accent)' : undefined,
                }}
              >
                <RsIcon name="palette" mode={ui.iconStyle} size={13.5} />
                {isFullWorkspace && !isCompactHeader && (
                  <span style={{ color: 'var(--rs-ink-2)', fontSize: 11.5 }}>{activeThemeMeta.name}</span>
                )}
              </button>

              {themeMenuOpen && (
                <div
                  data-testid="workbench-theme-popover"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 7px)',
                    right: 0,
                    width: 276,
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>选择主题风格</span>
                    <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>{activeThemeMeta.enName}</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {RS_THEME_DEFINITIONS.map((t) => {
                      const selected = ui.theme === t.id
                      const swatchBg = resolvedScheme === 'dark' ? t.preview.darkCanvas : t.preview.canvas
                      return (
                        <button
                          key={t.id}
                          type="button"
                          data-testid={`theme-option-${t.id}`}
                          onClick={() => void handleSelectTheme(t.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 9,
                            padding: '7px 9px',
                            borderRadius: 'var(--rs-radius-ctrl)',
                            border: selected ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                            background: selected ? 'var(--rs-accent-soft)' : 'transparent',
                            color: 'var(--rs-ink-1)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontFamily: 'inherit',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                            <span
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 6,
                                background: swatchBg,
                                border: '1px solid rgba(128,128,128,0.25)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 2,
                                flexShrink: 0,
                              }}
                            >
                              <span style={{ width: 7, height: 7, borderRadius: '50%', background: t.preview.primary }} />
                              <span style={{ width: 7, height: 7, borderRadius: '50%', background: t.preview.accent }} />
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12.5, fontWeight: selected ? 600 : 500 }}>{t.name}</div>
                              <div
                                style={{
                                  fontSize: 10.5,
                                  color: 'var(--rs-ink-3)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {t.tagline}
                              </div>
                            </div>
                          </div>
                          {selected && (
                            <RsIcon name="check" mode={ui.iconStyle} size={13} style={{ color: 'var(--rs-accent)' }} />
                          )}
                        </button>
                      )
                    })}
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
                    <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>明暗模式</span>
                    <div className="rs-segmented">
                      {(
                        [
                          ['auto', 'monitor', '自动'],
                          ['light', 'sun', '浅色'],
                          ['dark', 'moon', '深色'],
                        ] as const
                      ).map(([m, ic, label]) => (
                        <button
                          key={m}
                          type="button"
                          className="rs-segmented-item"
                          data-active={ui.colorMode === m ? 'true' : 'false'}
                          onClick={() => void handleSelectColorMode(m)}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                        >
                          <RsIcon name={ic} mode={ui.iconStyle} size={11.5} />
                          <span>{label}</span>
                        </button>
                      ))}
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
                title="切换全屏主工作台"
                style={{ padding: isCompactHeader ? '5px 8px' : '6px 9px', fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={wbWidth < 430 ? 'icon' : ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="fullscreen"
                  label={wbWidth < 490 ? '全屏' : '全屏工作台'}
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
                title="切换右侧伴读侧栏"
                style={{ padding: isCompactHeader ? '5px 8px' : '6px 9px', fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={effectiveBtnMode}
                  iconStyle={ui.iconStyle}
                  icon="sidebar"
                  label="伴读侧栏"
                  size={13}
                />
              </button>
            )}

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="workbench-header"
            title="顶栏按钮显隐"
            items={headerToolbarItems}
            compact
          />
        </div>
      </header>

      {/* Top-Row Horizontal Collapsible Floating Mini-Windows (`FloatingMiniDock`) */}
      <FloatingMiniDock
        uiStore={uiStore}
        insideWorkbench
        onReloadOverview={reloadOverview}
        onInsertToComposer={handleInsertAndRevealChat}
      />

      {/* Draggable & Customizable Top Space Tab Bar (Both in Right-Sidebar & Narrow Fullscreen) */}
      {(!isFullWorkspace || wbWidth < 720) && (
        <div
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
              const isDropTarget = dragOverNavId === item.id && draggingNavId !== item.id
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
                  onClick={() => uiStore.setActiveSpace(item.id)}
                  title={`${item.label}（可按住拖动调整顺序）`}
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
                  <RsIcon name={item.id} mode={ui.iconStyle} size={13} />
                  <span>{item.shortLabel}</span>
                </button>
              )
            })}
          </nav>

          <div ref={!isFullWorkspace || wbWidth < 720 ? navMenuRef : undefined} style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={() => setNavMenuOpen((v) => !v)}
              title="拖动排序或勾选显示 / 隐藏顶部导航 Tab"
              style={{
                padding: '4px 6px',
                color: navMenuOpen || hiddenSpaceSet.size > 0 ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
              }}
            >
              <RsIcon name="sliders" mode={ui.iconStyle} size={12.5} />
            </button>
            {navMenuOpen && renderNavCustomizerPopover('right')}
          </div>
        </div>
      )}

      {/* Main Workspace Body */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {isFullWorkspace && wbWidth >= 720 && (
          <aside
            className="rs-scroll"
            style={{
              width: 188,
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
                ref={navMenuRef}
              >
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: 'var(--rs-ink-3)',
                    letterSpacing: '0.04em',
                  }}
                >
                  空间导航 (可拖动)
                </span>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  onClick={() => setNavMenuOpen((v) => !v)}
                  title="显示 / 隐藏或调整空间顺序"
                  style={{
                    padding: '2px 5px',
                    color: navMenuOpen || hiddenSpaceSet.size > 0 ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
                  }}
                >
                  <RsIcon name="sliders" mode={ui.iconStyle} size={11.5} />
                </button>
                {navMenuOpen && renderNavCustomizerPopover('left')}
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
                      title="按住可拖动调整导航顺序"
                      style={{
                        border: isDropTarget ? '1.5px dashed var(--rs-accent)' : undefined,
                        cursor: draggingNavId === item.id ? 'grabbing' : 'pointer',
                        opacity: draggingNavId === item.id ? 0.55 : 1,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                        <RsIcon name={item.id} mode={ui.iconStyle} size={15} />
                        <span>{item.label}</span>
                      </span>
                      {badge !== null && (
                        <span
                          className="rs-num"
                          style={{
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
                onClick={() => uiStore.setActiveSpace('settings')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <RsIcon name="settings" mode={ui.iconStyle} size={15} />
                  <span>设置与连接</span>
                </span>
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
          title="点击关闭提示"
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
              <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>· 系统语音降级</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="rs-btn rs-btn-pill" onClick={uiStore.togglePlayPause}>
              <RsIcon name={ui.isPlaying ? 'pause' : 'play'} mode={ui.iconStyle} size={12} />
              <span>{ui.isPlaying ? '暂停' : '继续'}</span>
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={uiStore.clearAudioQueue}
              style={{ padding: '4px 6px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
