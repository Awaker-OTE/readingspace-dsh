import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type {
  ReadingSpaceOverview,
  ReadingSpacePluginConfig,
  SpaceId,
} from '../core/types.ts'
import { rsApi } from './api.ts'
import { ArchiveSpaceView, ReaderSpaceView } from './spaces/ArchiveAndReaderViews.tsx'
import { HighlightSpaceView, SynapseSpaceView } from './spaces/HighlightAndSynapseViews.tsx'
import { AudioSpaceView, DataSpaceView, HomeSpaceView } from './spaces/HomeAndDataViews.tsx'
import { MindSpaceView, SettingsSpaceView } from './spaces/MindAndSettingsViews.tsx'
import { uiGhostBtn, uiPillBtn } from './spaces/shared-styles.ts'
import type { ReadingSpaceUiStore } from './state.ts'

export interface WorkbenchShellProps {
  uiStore: ReadingSpaceUiStore
  surface: 'overlay' | 'sidebar-tab'
  onInsertReference: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}

const DOCK_ITEMS: Array<{ id: SpaceId; icon: string; label: string; shortLabel: string }> = [
  { id: 'home', icon: '🏠', label: '主页空间', shortLabel: '主页' },
  { id: 'archive', icon: '📚', label: '藏书空间', shortLabel: '藏书' },
  { id: 'reader', icon: '📖', label: '沉浸阅读', shortLabel: '阅读' },
  { id: 'highlights', icon: '✨', label: '高亮卡片', shortLabel: '卡片' },
  { id: 'synapse', icon: '⚡', label: '闪念·速记', shortLabel: '速记' },
  { id: 'mind', icon: '🧠', label: '脑图空间', shortLabel: '脑图' },
  { id: 'audio', icon: '🎧', label: '智能音频', shortLabel: '听书' },
  { id: 'data', icon: '📊', label: '数据中心', shortLabel: '数据' },
  { id: 'settings', icon: '⚙️', label: '空间设置', shortLabel: '设置' },
]

export function ReadingSpaceWorkbench({ uiStore, surface, onInsertReference }: WorkbenchShellProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const [overview, setOverview] = useState<ReadingSpaceOverview | null>(null)
  const [config, setConfig] = useState<ReadingSpacePluginConfig | null>(null)

  const reloadOverview = useCallback(async () => {
    try {
      const res = await rsApi.overview()
      setOverview(res.overview)
      setConfig(res.config)
      uiStore.setBadges(res.overview.totalHighlights, res.overview.totalSynapseItems)
    } catch (err) {
      console.warn('[dsh-readingspace] overview load error:', err)
    }
  }, [uiStore])

  useEffect(() => {
    void reloadOverview()
  }, [reloadOverview, ui.refreshTick])

  const isFullWorkspace = surface === 'overlay' && ui.presentation === 'workspace'

  /**
   * When user clicks "@ 引用对话" or "组装填入输入框" while in Full-screen Workspace mode,
   * automatically transition to Companion Sidebar mode so the DSH chat composer on the left
   * becomes immediately visible for inspection and submission!
   */
  const handleInsertAndRevealChat = (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => {
    onInsertReference(item, plainDraftMode)
    if (isFullWorkspace) {
      uiStore.setPresentation('companion')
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

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        background: 'var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #16161b))',
        color: 'var(--dsw-alias-text-primary, inherit)',
        fontFamily: 'inherit',
        fontSize: 13,
        overflow: 'hidden',
      }}
    >
      {/* Unified Header Chrome */}
      <div
        style={{
          height: 46,
          padding: '0 14px',
          borderBottom: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.18))',
          background: 'linear-gradient(90deg, rgba(79,70,229,0.10), rgba(139,92,246,0.05))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 7,
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 11,
              flexShrink: 0,
            }}
          >
            RS
          </span>
          <span style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap' }}>ReadingSpace</span>
          <span
            style={{
              fontSize: 11,
              padding: '2px 7px',
              borderRadius: 999,
              background: overview?.isStandaloneMode !== false ? 'rgba(16,185,129,0.14)' : 'rgba(99,102,241,0.16)',
              color: overview?.isStandaloneMode !== false ? '#10b981' : '#818cf8',
              whiteSpace: 'nowrap',
            }}
          >
            {overview?.isStandaloneMode !== false ? '独立空间' : '挂载库'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {surface === 'sidebar-tab' ? (
            <button
              type="button"
              onClick={() => uiStore.openSpace(ui.activeSpace, 'workspace')}
              style={uiPillBtn}
            >
              ⛶ 展开全屏主工作台
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={uiStore.togglePresentation}
                title="在「全屏主工作台」与「右侧伴读侧栏」之间无缝切换"
                style={uiPillBtn}
              >
                {isFullWorkspace ? '◫ 切为伴读侧栏（边读边聊）' : '⛶ 展开全屏工作台'}
              </button>
              <button type="button" onClick={uiStore.close} style={uiGhostBtn} title="关闭面板">
                ✕
              </button>
            </>
          )}
        </div>
      </div>

      {/* Compact Top Navigation Bar when in Companion Sidebar mode */}
      {!isFullWorkspace && (
        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: '6px 10px',
            overflowX: 'auto',
            borderBottom: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.15))',
            flexShrink: 0,
          }}
        >
          {DOCK_ITEMS.map((item) => {
            const active = ui.activeSpace === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => uiStore.setActiveSpace(item.id)}
                style={{
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                  background: active ? 'rgba(99,102,241,0.18)' : 'transparent',
                  color: active ? '#818cf8' : 'inherit',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.icon} {item.shortLabel}
              </button>
            )
          })}
        </div>
      )}

      {/* Toast Notification Strip */}
      {ui.toastMessage && (
        <div
          style={{
            margin: '8px 14px 0',
            padding: '6px 12px',
            borderRadius: 8,
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#10b981',
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          ✓ {ui.toastMessage}
        </div>
      )}

      {/* Workspace Body: Left ReadingSpace Dock (in Full-screen mode) + Active Space Stage */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {isFullWorkspace && (
          <div
            style={{
              width: 168,
              padding: '12px 10px',
              borderRight: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.16))',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              flexShrink: 0,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {DOCK_ITEMS.slice(0, 8).map((item) => {
                const active = ui.activeSpace === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => uiStore.setActiveSpace(item.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '8px 11px',
                      borderRadius: 9,
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 13,
                      fontWeight: active ? 700 : 500,
                      background: active ? 'linear-gradient(90deg, rgba(79,70,229,0.22), rgba(124,58,237,0.12))' : 'transparent',
                      color: active ? '#818cf8' : 'inherit',
                    }}
                  >
                    <span style={{ fontSize: 15 }}>{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>

            <div style={{ paddingTop: 8, borderTop: '1px solid rgba(128,128,145,0.14)' }}>
              <button
                type="button"
                onClick={() => uiStore.setActiveSpace('settings')}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '8px 11px',
                  borderRadius: 9,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: ui.activeSpace === 'settings' ? 700 : 500,
                  background: ui.activeSpace === 'settings' ? 'rgba(99,102,241,0.18)' : 'transparent',
                  color: ui.activeSpace === 'settings' ? '#818cf8' : 'inherit',
                }}
              >
                <span>⚙️</span>
                <span>设置与连接</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Space Scrollable Stage */}
        <div style={{ flex: 1, overflowY: 'auto', padding: isFullWorkspace ? '18px 24px' : '12px 14px' }}>
          {renderActiveSpace()}
        </div>
      </div>

      {/* Persistent Bottom Mini Audio Bar (Shown whenever audio queue is active) */}
      {activeAudio && (
        <div
          style={{
            padding: '7px 14px',
            borderTop: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.2))',
            background: 'linear-gradient(90deg, rgba(79,70,229,0.15), rgba(14,165,233,0.10))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span>🎧</span>
            <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeAudio.title}
            </span>
            <span style={{ opacity: 0.7 }}>({ui.speechRate}x)</span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={uiStore.togglePlayPause} style={uiPillBtn}>
              {ui.isPlaying ? '⏸ 暂停' : '▶ 继续'}
            </button>
            <button type="button" onClick={uiStore.clearAudioQueue} style={uiGhostBtn}>
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
