import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { getChatOperationMenuPrompt, isPanelPrompt, normalizeChatIntegration } from '../core/chat-shortcuts.ts'
import type { ArchiveItem } from '../core/types.ts'
import { rsApi } from './api.ts'
import { ReadingSpaceTurnActions, readingSpaceTurnActionDefinition } from './chat-integration/ReadingSpaceTurnActions.tsx'
import {
  DshAssistantTurnClipButton,
  GlobalChatCompanionHost,
  resolveChatSnapshotFromCordis,
} from './chat-integration/DshChatIntegration.tsx'
import { RsBtnLabel, RsIcon } from './icons.tsx'
import { QuickChartsPanelBody, QuickToolsPanelBody } from './FloatingMiniDock.tsx'
import { SynapsePromptBoard } from './spaces/HighlightAndSynapseViews.tsx'
import { VisualChartSpaceView } from './spaces/VisualChartsView.tsx'
import { ReadingSpaceWorkbench } from './ReadingSpaceWorkbench.tsx'
import { ReadingSpaceUiStore } from './state.ts'
import { translate } from '../i18n/engine.ts'
import { getResolvedLocale, i18nStore, useI18n } from '../i18n/store.ts'
import { ReadingSpaceToolCard } from './ToolCards.tsx'
import { ensureRsThemeStyles, useResolvedColorScheme } from './theme.tsx'

/**
 * Minimal top-level hard dependency (`['slots']` ONLY!) so the client fiber
 * activates immediately on every DSH build without waiting on optional services.
 */
export const name = 'dsh-readingspace'
export const inject = ['slots']

const RS_PANEL_ID = 'dsh-readingspace'
const RS_TAB_KIND = 'readingspace'
const RS_VISUAL_TAB_ID = 'dsh-readingspace:visual-charts'
const RS_VISUAL_TAB_KIND = 'readingspace-visual-charts'
const RS_SOURCE_NAME = 'readingspace'
const RS_REF_CACHE_KEY = 'dsh-readingspace:ref-payloads:v2'

interface ClientCordisContext {
  effect(fn: () => () => void, label?: string): void
  inject(deps: readonly string[], cb: (sub: ClientCordisContext) => (() => void) | void): { dispose?: () => void } | void
  get(name: string): unknown
  slots: {
    inject(slotName: string, registerFn: () => () => void): () => void
    register(spec: Record<string, unknown>, component: unknown): () => void
  }
  sidebarRightTabs?: {
    register(def: Record<string, unknown>): () => void
  }
}

function ReadingSpaceNavIcon({ size = 18 }: { size?: number }) {
  const s = typeof size === 'number' ? size : 18
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19v16H6.5a2.5 2.5 0 0 0 0 5H19" />
      <path d="M12.5 6.2l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9.9-2z" fill="currentColor" stroke="none" />
    </svg>
  )
}

function ReadingSpaceGuideIcon({ size = 18 }: { size?: number }) {
  const s = typeof size === 'number' ? size : 18
  return (
    <svg width={s} height={s} aria-hidden="true" viewBox="0 0 64 64" fill="none">
      <rect x="4" y="4" width="56" height="56" rx="15" fill="#1C1917"/>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M21.5 17.5H34.0C39.4 17.5 42.8 20.6 42.8 25.9C42.8 29.8 40.5 32.6 36.9 33.7L43.2 46.5H37.0L31.5 34.5H27.1V46.5H21.5V17.5ZM27.1 22.3V29.5H33.4C35.8 29.5 37.2 28.2 37.2 25.9C37.2 23.6 35.8 22.3 33.4 22.3H27.1Z"
        fill="#FAF9F6"
      />
    </svg>
  )
}

function VisualChartsGuideIcon({ size = 18 }: { size?: number }) {
  const s = typeof size === 'number' ? size : 18
  return (
    <svg
      width={s}
      height={s}
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M8 16V11" />
      <path d="M12 16V8" />
      <path d="M16 16V13" />
    </svg>
  )
}

function VisualChartsTabTitle() {
  const { t } = useI18n()
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <VisualChartsGuideIcon size={14} />
      <span>{t('nav.spaces.charts')}</span>
    </span>
  )
}

function saveRefPayload(refId: string, label: string, serialized: string): void {
  try {
    const raw = localStorage.getItem(RS_REF_CACHE_KEY)
    const map = raw ? (JSON.parse(raw) as Record<string, { label: string; text: string }>) : {}
    map[refId] = { label, text: serialized }
    const keys = Object.keys(map)
    if (keys.length > 150) {
      for (const k of keys.slice(0, keys.length - 150)) delete map[k]
    }
    localStorage.setItem(RS_REF_CACHE_KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

function readRefPayload(refId: string): { label: string; text: string } | undefined {
  try {
    const raw = localStorage.getItem(RS_REF_CACHE_KEY)
    if (!raw) return undefined
    return (JSON.parse(raw) as Record<string, { label: string; text: string }>)[refId]
  } catch {
    return undefined
  }
}

function resolveActiveSessionId(ctx: ClientCordisContext, fallback?: string): string | undefined {
  if (fallback) return fallback
  try {
    const sr = ctx.get('sidebarRight') as { mounted?: { getSnapshot?: () => string | undefined } } | undefined
    const mounted = sr?.mounted?.getSnapshot?.()
    if (typeof mounted === 'string' && mounted !== '') return mounted
  } catch {
    /* ignore */
  }
  return undefined
}

function fillChatPrompt(ctx: ClientCordisContext, sessionId: string, text: string, uiStore: ReadingSpaceUiStore): boolean {
  try {
    const sessions = ctx.get('sessions') as { binding?(id: string): { ctx: unknown } | undefined } | undefined
    const conversation = ctx.get('conversation') as {
      input?: {
        for(scope: unknown): { focus?(): void }
        requestDraftInitialization?(binding: unknown, options: { prompt: string; whenDraftExists: 'append' }): string
      }
    } | undefined
    const binding = sessions?.binding?.(sessionId)
    const input = conversation?.input
    if (binding && input?.requestDraftInitialization?.(binding, { prompt: text, whenDraftExists: 'append' }) === 'applied') {
      input.for(binding.ctx).focus?.()
      uiStore.showToast(translate(getResolvedLocale(), 'chat.client.toastPromptFilled'))
      return true
    }
  } catch {
    // The session can close while a menu is open.
  }
  uiStore.showToast(translate(getResolvedLocale(), 'chat.client.toastPromptFillFailed'))
  return false
}

function archiveReference(archive: ArchiveItem) {
  const loc = getResolvedLocale()
  return {
    id: `arc:${archive.id}`,
    label: translate(loc, 'chat.client.refBookLabel', { title: archive.title.slice(0, 16) }),
    serializedBlock: translate(loc, 'chat.client.refBookBlock', {
      id: archive.id,
      title: archive.title,
      path: archive.notePath,
      summary: archive.summary || '',
    }),
  }
}

function insertIntoConversationDraft(
  ctx: ClientCordisContext,
  explicitSessionId: string | undefined,
  item: { id: string; label: string; serializedBlock: string },
  uiStore: ReadingSpaceUiStore,
  plainDraftMode = false,
): void {
  saveRefPayload(item.id, item.label, item.serializedBlock)
  const sessionId = resolveActiveSessionId(ctx, explicitSessionId)

  if (sessionId) {
    try {
      const sessionsSvc = ctx.get('sessions') as { scope?: (id: string) => unknown } | undefined
      const actx = sessionsSvc?.scope?.(sessionId)
      const conversation = ctx.get('conversation') as
        | {
            input?: {
              for(scope: unknown): {
                state: {
                  getSnapshot(): {
                    draft: string
                    draftRev?: number
                    occurrences?: Array<{ start: number; length: number }>
                  }
                }
                setDraft?: (next: string) => void
                insertReference?: (
                  chip: {
                    source: string
                    ref: string
                    label: string
                    appearance?: 'file' | 'folder' | 'session'
                    clipboardText: string
                  },
                  span: { draftRev: number; start: number; end: number },
                ) => boolean
              }
            }
          }
        | undefined

      if (actx && conversation?.input) {
        const input = conversation.input.for(actx)
        const snap = input.state.getSnapshot()

        if (
          !plainDraftMode &&
          typeof input.insertReference === 'function' &&
          typeof snap.draftRev === 'number' &&
          (snap.occurrences ?? []).length === 0 &&
          snap.draft.trim() === ''
        ) {
          const ok = input.insertReference(
            {
              source: RS_SOURCE_NAME,
              ref: item.id,
              label: item.label,
              appearance: 'file',
              clipboardText: `@[${item.label}]`,
            },
            { draftRev: snap.draftRev, start: 0, end: 0 },
          )
          if (ok) {
            uiStore.showToast(translate(getResolvedLocale(), 'chat.client.toastRefChipInserted', { label: item.label }))
            return
          }
        }

        if (typeof input.setDraft === 'function' && (snap.occurrences ?? []).length === 0) {
          const sep = snap.draft.trim() === '' ? '' : '\n\n'
          input.setDraft(`${snap.draft}${sep}${item.serializedBlock}`)
          uiStore.showToast(translate(getResolvedLocale(), 'chat.client.toastDraftInserted'))
          return
        }
      }
    } catch (err) {
      console.warn('[dsh-readingspace] draft insert fallback:', err)
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(item.serializedBlock)
    uiStore.showToast(translate(getResolvedLocale(), 'chat.client.toastRefCopied', { label: item.label }))
  }
}

function isElementTrulyVisibleInViewport(el: HTMLElement | null): boolean {
  if (!el || typeof window === 'undefined' || typeof document === 'undefined') return false
  const rect = el.getBoundingClientRect()
  if (rect.width < 48 || rect.height < 48) return false
  if (rect.right <= 12 || rect.left >= window.innerWidth - 12) return false
  if (rect.bottom <= 12 || rect.top >= window.innerHeight - 12) return false
  let cur: HTMLElement | null = el
  while (cur && cur !== document.body) {
    const st = window.getComputedStyle(cur)
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) {
      return false
    }
    cur = cur.parentElement
  }
  return true
}

function findVisibleWorkbenchElement(surface?: 'main-page' | 'right-sidebar'): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const selector = surface
    ? `[data-rs-workbench="true"][data-rs-surface="${surface}"]`
    : '[data-rs-workbench="true"]'
  const nodes = document.querySelectorAll<HTMLElement>(selector)
  for (const node of nodes) {
    if (isElementTrulyVisibleInViewport(node)) return node
  }
  return null
}

function HeaderToggleCapsule({
  uiStore,
  sessionId,
  onOpenPreferred,
  onToggleSynapseQuick,
  onCaptureSession,
  onInsertToComposer,
}: {
  uiStore: ReadingSpaceUiStore
  sessionId?: string
  onOpenPreferred: () => void
  onToggleSynapseQuick: () => void
  onCaptureSession: (id: string | undefined) => void
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}) {
  const { t } = useI18n()
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  ensureRsThemeStyles()
  const scheme = useResolvedColorScheme(state.colorMode)
  const hubWrapRef = useRef<HTMLDivElement | null>(null)

  const hubOpen = state.quickHubOpen
  const hubPinned = state.quickHubPinned
  const hubTab = state.quickHubTab
  const sid = sessionId || state.activeChatSessionId || undefined
  const sessionCharts =
    sid && state.sessionVisualWidgets[sid]
      ? [...state.sessionVisualWidgets[sid]]
          .filter((c) => !uiStore.isVisualWidgetDismissed(c.id))
          .reverse()
      : []

  useEffect(() => {
    if (sessionId) onCaptureSession(sessionId)
  }, [sessionId, onCaptureSession])

  useEffect(() => {
    if (!hubOpen || typeof document === 'undefined') return
    const onPointerDown = (e: MouseEvent) => {
      if (hubPinned) return
      if (hubWrapRef.current && !hubWrapRef.current.contains(e.target as Node)) {
        uiStore.setQuickHubOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') uiStore.setQuickHubOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [hubOpen, hubPinned, uiStore])

  const pom = state.pomodoro
  const pomMm = String(Math.floor(Math.max(0, pom.secondsLeft) / 60)).padStart(2, '0')
  const pomSs = String(Math.max(0, pom.secondsLeft) % 60).padStart(2, '0')
  const synapseActive = state.miniPanels.synapse.open && !state.miniPanels.synapse.collapsed
  const hubHighlighted = hubOpen || pom.running || synapseActive || state.isPlaying || sessionCharts.length > 0

  return (
    <div data-rs-session-header="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {/* Unified `RS Quick Hub` (#13 Item 2 + #14) */}
      <div ref={hubWrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          onClick={() => uiStore.setQuickHubOpen(!hubOpen)}
          aria-label={t('nav.quickHub.label')}
          title={t('chat.client.quickHubTitle')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            height: 28,
            padding: state.buttonDisplayMode === 'icon' ? '0 8px' : '0 10px',
            borderRadius: 999,
            border: hubHighlighted
              ? '1px solid rgba(59, 130, 246, 0.45)'
              : '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.25))',
            background: hubHighlighted
              ? 'rgba(59, 130, 246, 0.12)'
              : 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.08))',
            color: 'inherit',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <RsBtnLabel
            mode={state.buttonDisplayMode}
            iconStyle={state.iconStyle}
            icon={pom.running ? 'timer' : 'synapse'}
            label={t('nav.quickHub.label')}
            size={13}
          />
          {pom.running && state.buttonDisplayMode !== 'icon' && (
            <span
              style={{
                padding: '0 6px',
                borderRadius: 999,
                fontSize: 10.5,
                fontVariantNumeric: 'tabular-nums',
                background: 'rgba(16, 185, 129, 0.18)',
                color: '#10b981',
                fontWeight: 700,
              }}
            >
              {pomMm}:{pomSs}
            </span>
          )}
          {!pom.running && state.synapseStagingBadge > 0 && state.buttonDisplayMode !== 'icon' && (
            <span
              style={{
                padding: '0 5px',
                borderRadius: 999,
                fontSize: 10,
                fontVariantNumeric: 'tabular-nums',
                background: 'rgba(59, 130, 246, 0.18)',
                opacity: 0.92,
              }}
            >
              {state.synapseStagingBadge}
            </span>
          )}
          {state.isPlaying && (
            <span
              title={t('chat.client.audioPlayingTitle')}
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#10b981',
                flexShrink: 0,
              }}
            />
          )}
        </button>

        {hubOpen && (
          <div
            className="rs-root rs-controls-compact rs-mini-panel-card"
            data-rs-skin={state.uiSkin}
            data-rs-theme={state.theme}
            data-rs-scheme={scheme}
            role="region"
            aria-label={t('chat.client.quickHubPanelAria')}
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              right: 0,
              boxSizing: 'border-box',
              width:
                hubTab === 'charts'
                  ? 'min(540px, calc(100vw - 24px))'
                  : hubTab === 'synapse'
                    ? 'min(420px, calc(100vw - 24px))'
                    : 'min(372px, calc(100vw - 24px))',
              maxHeight: 'calc(100dvh - 75px)',
              overflowY: 'auto',
              padding: 12,
              borderRadius: 14,
              background: 'var(--rs-surface)',
              color: 'var(--rs-ink-1)',
              border: '1px solid var(--rs-border-strong)',
              boxShadow: 'var(--rs-shadow-pop)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              zIndex: 10300,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
              <div className="rs-segmented" role="tablist" aria-label={t('chat.client.quickHubTabsAria')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={hubTab === 'tools'}
                  aria-label={t('chat.client.quickToolsLabel')}
                  title={t('chat.client.quickToolsTitle')}
                  className="rs-segmented-item"
                  data-active={hubTab === 'tools'}
                  onClick={() => uiStore.setQuickHubTab('tools')}
                >
                  <RsBtnLabel
                    mode={state.buttonDisplayMode}
                    iconStyle={state.iconStyle}
                    icon="timer"
                    label={t('chat.client.quickToolsLabel')}
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={hubTab === 'synapse'}
                  aria-label={t('nav.staging.board')}
                  title={t('chat.client.stagingTabTitle')}
                  className="rs-segmented-item"
                  data-active={hubTab === 'synapse'}
                  onClick={() => uiStore.setQuickHubTab('synapse')}
                >
                  <RsBtnLabel
                    mode={state.buttonDisplayMode}
                    iconStyle={state.iconStyle}
                    icon="synapse"
                    label={`${t('nav.staging.board')}${state.synapseStagingBadge > 0 ? ` (${state.synapseStagingBadge})` : ''}`}
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={hubTab === 'charts'}
                  aria-label={t('nav.spaces.charts')}
                  title={t('chat.client.chartsTabTitle')}
                  className="rs-segmented-item"
                  data-active={hubTab === 'charts'}
                  onClick={() => uiStore.setQuickHubTab('charts')}
                >
                  <RsBtnLabel
                    mode={state.buttonDisplayMode}
                    iconStyle={state.iconStyle}
                    icon="charts"
                    label={`${t('nav.spaces.charts')}${sessionCharts.length > 0 ? ` (${sessionCharts.length})` : ''}`}
                    size={11.5}
                  />
                </button>
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 'auto' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('chat.client.dockToCornerAria')}
                  title={t('chat.client.dockToCornerTitle')}
                  onClick={() => uiStore.dockQuickHubTabToCorner(hubTab)}
                  style={{ padding: '3px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={state.buttonDisplayMode}
                    iconStyle={state.iconStyle}
                    icon="arrowDownLeft"
                    label={t('chat.client.dockLabel')}
                    size={11}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-pressed={hubPinned}
                  aria-label={hubPinned ? t('chat.client.unpinHubAria') : t('chat.client.pinHubAria')}
                  title={hubPinned ? t('chat.client.unpinHubTitle') : t('chat.client.pinHubTitle')}
                  onClick={() => uiStore.setQuickHubPinned(!hubPinned)}
                  style={{ padding: '3px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={state.buttonDisplayMode}
                    iconStyle={state.iconStyle}
                    icon="pin"
                    label={hubPinned ? t('chat.client.pinnedLabel') : t('chat.client.pinLabel')}
                    size={11}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('chat.client.closeHubAria')}
                  title={t('chat.client.closeHubAria')}
                  onClick={() => uiStore.setQuickHubOpen(false)}
                  style={{ padding: 4 }}
                >
                  <RsIcon name="close" mode={state.iconStyle} size={13} />
                </button>
              </div>
            </div>

            {hubTab === 'charts' ? (
              <QuickChartsPanelBody
                uiStore={uiStore}
                sessionId={sid}
                surface="quick_hub"
                onRequestCloseHub={() => {
                  if (!hubPinned) uiStore.setQuickHubOpen(false)
                }}
              />
            ) : hubTab === 'synapse' ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: 260,
                  maxHeight: 'min(440px, calc(100dvh - 150px))',
                }}
              >
                <SynapsePromptBoard
                  compact
                  uiStore={uiStore}
                  onInsertToComposer={onInsertToComposer}
                  onReloadOverview={async () => {
                    try {
                      const ov = await rsApi.overview()
                      uiStore.setBadges(ov.overview?.totalHighlights ?? 0, ov.overview?.totalSynapseItems ?? 0)
                    } catch {
                      /* ignore */
                    }
                  }}
                />
              </div>
            ) : (
              <QuickToolsPanelBody
                uiStore={uiStore}
                surface="quick_hub"
                onSwitchToSynapseTab={() => uiStore.setQuickHubTab('synapse')}
                onPopOutSynapse={() => {
                  uiStore.setQuickHubOpen(false)
                  onToggleSynapseQuick()
                }}
              />
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenPreferred}
        aria-label={t('chat.integration.actionOpenSpaceTitle')}
        title={t('chat.integration.actionOpenSpaceTitle')}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          height: 28,
          padding: state.buttonDisplayMode === 'icon' ? '0 8px' : '0 10px',
          borderRadius: 999,
          border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.25))',
          background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.08))',
          color: 'inherit',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        {state.buttonDisplayMode !== 'text' && <ReadingSpaceNavIcon size={14} />}
        {state.buttonDisplayMode !== 'icon' && <span>ReadingSpace</span>}
        {state.totalHighlightsBadge > 0 && state.buttonDisplayMode !== 'icon' && (
          <span
            style={{
              padding: '0 5px',
              borderRadius: 999,
              fontSize: 10,
              fontVariantNumeric: 'tabular-nums',
              background: 'rgba(128, 128, 145, 0.14)',
              opacity: 0.85,
            }}
          >
            {state.totalHighlightsBadge}
          </span>
        )}
      </button>
    </div>
  )
}

export function apply(ctx: ClientCordisContext): void {
  const uiStore = new ReadingSpaceUiStore()
  let activeSessionId: string | undefined
  let defaultModePref: 'workspace' | 'companion' = 'workspace'

  // Sync DSH host locale defensively (`@deepseek-ai/dsh-client-locale` + `<html lang>` fallback)
  try {
    const htmlLang = typeof document !== 'undefined' ? document.documentElement?.lang : ''
    if (htmlLang) i18nStore.setHostLocale(htmlLang)
  } catch {
    /* ignore */
  }
  ctx.inject(['locale'], (lctx) => {
    const svc = lctx.get('locale') as
      | {
          locale?: string | { getSnapshot?(): string; subscribe?(fn: () => void): () => void }
          current?: string | { getSnapshot?(): string; subscribe?(fn: () => void): () => void }
          getSnapshot?(): unknown
          state?: { getSnapshot?(): unknown; subscribe?(fn: () => void): () => void }
          subscribe?(fn: () => void): () => void
          on?(event: string, fn: (...args: unknown[]) => void): () => void
        }
      | undefined
    const extractLocale = (raw: unknown): string | undefined => {
      if (typeof raw === 'string' && raw.trim()) return raw.trim()
      if (raw && typeof raw === 'object') {
        const obj = raw as Record<string, unknown>
        if (typeof obj.getSnapshot === 'function') return extractLocale((obj.getSnapshot as () => unknown)())
        for (const k of ['locale', 'language', 'lang', 'current', 'code']) {
          if (typeof obj[k] === 'string' && (obj[k] as string).trim()) return (obj[k] as string).trim()
        }
      }
      return undefined
    }
    const readHostLocale = (): string | undefined => {
      try {
        return (
          extractLocale(svc?.getSnapshot?.()) ??
          extractLocale(svc?.state?.getSnapshot?.()) ??
          extractLocale(svc?.locale) ??
          extractLocale(svc?.current) ??
          (typeof document !== 'undefined' ? document.documentElement?.lang || undefined : undefined)
        )
      } catch {
        return undefined
      }
    }
    const pushHostLocale = () => {
      const next = readHostLocale()
      if (next) i18nStore.setHostLocale(next)
    }
    pushHostLocale()
    lctx.effect(() => {
      const unsubs: Array<() => void> = []
      const addSub = (fn: unknown) => {
        if (typeof fn === 'function') unsubs.push(fn as () => void)
      }
      try {
        if (typeof svc?.subscribe === 'function') addSub(svc.subscribe(pushHostLocale))
        if (typeof svc?.state?.subscribe === 'function') addSub(svc.state.subscribe(pushHostLocale))
        if (svc?.locale && typeof svc.locale === 'object' && typeof svc.locale.subscribe === 'function') {
          addSub(svc.locale.subscribe(pushHostLocale))
        }
        if (svc?.current && typeof svc.current === 'object' && typeof svc.current.subscribe === 'function') {
          addSub(svc.current.subscribe(pushHostLocale))
        }
        if (typeof svc?.on === 'function') {
          addSub(svc.on('change', pushHostLocale))
          addSub(svc.on('locale', pushHostLocale))
        }
      } catch {
        /* ignore host shape mismatch */
      }
      let mo: MutationObserver | undefined
      if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
        mo = new MutationObserver(() => {
          const lang = document.documentElement.lang
          if (lang) i18nStore.setHostLocale(lang)
        })
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
      }
      return () => {
        mo?.disconnect()
        for (const u of unsubs) {
          try {
            u()
          } catch {
            /* ignore */
          }
        }
      }
    }, 'dsh-readingspace: host locale sync')
  })

  void rsApi.chatShortcuts().then(({ chatIntegration, dismissedVisualWidgetIds }) => {
    if (!uiStore.getSnapshot().chatIntegration) uiStore.setChatIntegration(chatIntegration)
    if (dismissedVisualWidgetIds.length > 0) uiStore.setDismissedVisualWidgetIds(dismissedVisualWidgetIds)
  }).catch(() => {})
  void rsApi.listVisualCharts().then(({ visualCharts, dismissedVisualWidgetIds }) => {
    uiStore.syncVisualChartCatalogMeta(visualCharts, dismissedVisualWidgetIds)
  }).catch(() => {})

  rsApi
    .overview()
    .then(({ overview, config, ttsVoices, edgeCompanion, dshModels }) => {
      if (!uiStore.getSnapshot().chatIntegration) uiStore.setChatIntegration(normalizeChatIntegration(config.chatIntegration))
      uiStore.setBadges(overview?.totalHighlights ?? 0, overview?.totalSynapseItems ?? 0)
      uiStore.setHighlightViewMode(config.highlightViewMode ?? 'card', false)
      uiStore.setHighlightCardLayout(config.highlightCardLayout ?? 'grid', false)
      uiStore.setShowCardTags(Boolean(config.showCardTags), false)
      if (config.readingStatusStyles) uiStore.setReadingStatusStyles(config.readingStatusStyles, false)
      uiStore.setIconStyle(config.iconStyle)
      uiStore.setButtonDisplayMode(config.buttonDisplayMode)
      uiStore.setSelectionToolbarRows(config.selectionToolbarRows)
      uiStore.setColorLabels(config.colorLabels)
      if (edgeCompanion) uiStore.setEdgeCompanionStatus(edgeCompanion)
      if (config.theme) uiStore.setTheme(config.theme)
      if (config.colorMode) uiStore.setColorMode(config.colorMode)
      uiStore.syncRuntimeConfig(config.tts, config.ttsRate, config.quickTemplates, ttsVoices, {
        dshModels: dshModels.models,
        dshDefaultRoute: dshModels.defaultRoute,
        quickQueryUnifiedModel: Boolean(config.quickQueryUnifiedModel),
        quickExplainModelOverride: config.quickExplainModelOverride ?? null,
        quickTranslateModelOverride: config.quickTranslateModelOverride ?? null,
        quickQueryModelOverride: config.quickQueryModelOverride ?? null,
        mindMapModelOverride: config.mindMapModelOverride ?? null,
        aiPrompts: config.aiPrompts,
        noteOrganizer: config.noteOrganizer,
        audioQueueAutoContinue: Boolean(config.audioQueueAutoContinue),
        didaEnabled: Boolean(config.integrations?.didaEnabled),
        didaAutoSync: Boolean(config.integrations?.didaAutoSync),
        didaSyncUpdates: config.integrations?.didaSyncUpdates !== false,
        didaSyncDelete: Boolean(config.integrations?.didaSyncDelete),
        navTabOrder: config.navTabOrder,
        hiddenNavTabs: config.hiddenNavTabs,
        toolbarHiddenItems: config.toolbarHiddenItems,
        defaultMindCardStyle: config.defaultMindCardStyle,
        homeWidgets: config.homeWidgets,
        synapseConvertBehavior: config.synapseConvertBehavior,
        miniDockChatCorner: config.miniDockChatCorner,
        persistentMiniDock: config.persistentMiniDock,
        readerAutoMindStyle: config.readerAutoMindStyle,
        readerAutoMindColor: config.readerAutoMindColor,
        readerAutoMindGroupMode: config.readerAutoMindGroupMode,
        readerAutoMindWriteAction: config.readerAutoMindWriteAction,
        pomodoroSoundEnabled: config.pomodoroSoundEnabled,
        language: config.language,
      })
      defaultModePref = config.defaultPresentation
    })
    .catch(() => {
      /* ignore cold-boot timing */
    })

  // Background Edge TTS Companion Liveness Monitor (prompts user to reconnect if Edge tab/browser is closed)
  ctx.effect(() => {
    const timer = setInterval(() => {
      const snap = uiStore.getSnapshot()
      if ((snap.ttsConfig?.provider ?? 'edge') === 'edge' && snap.edgeCompanion?.activated) {
        void uiStore.refreshEdgeCompanionStatus(false)
      }
    }, 15000)
    return () => clearInterval(timer)
  }, 'dsh-readingspace: edge companion disconnect monitor')

  // Background 25s Reading Todo Due-Checker (100% local & generic for all users)
  ctx.effect(() => {
    let cancelled = false
    let checking = false
    const checkDueTodos = async () => {
      if (cancelled || checking || document.visibilityState === 'hidden') return
      checking = true
      try {
        const snap = uiStore.getSnapshot()
        await Promise.allSettled([
          snap.statusNotice ? undefined : rsApi.nextStatusNotice().then(({ notice }) => {
            if (!cancelled && notice) uiStore.setStatusNotice(notice)
          }),
          snap.dueReminderTodo ? undefined : rsApi.claimDueReadingReminder().then(({ reminder }) => {
            if (cancelled || !reminder) return
            uiStore.setDueReminderTodo(reminder)
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification(
                translate(getResolvedLocale(), 'chat.client.dueReminderNotifTitle', { title: reminder.title }),
                { body: reminder.content.slice(0, 100) },
              )
            }
          }),
        ])
      } finally {
        checking = false
      }
    }
    const bootTimer = setTimeout(() => void checkDueTodos(), 4500)
    const interval = setInterval(() => void checkDueTodos(), 25000)
    return () => {
      cancelled = true
      clearTimeout(bootTimer)
      clearInterval(interval)
    }
  }, 'dsh-readingspace: due todo reminder checker')

  ctx.inject(['commandUi', 'conversation', 'sessions'], (commandCtx) => {
    const commandUi = commandCtx.get('commandUi') as { register(spec: Record<string, unknown>): () => void; dismiss?(name: string): void }
    const sessions = commandCtx.get('sessions') as { subagentAddress?(id: string): unknown }
    function CommandIcon({ size = 16 }: { size?: number }) {
      const { iconStyle } = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
      return <RsIcon name="reader" mode={iconStyle} size={size} />
    }
    commandCtx.effect(() => commandUi.register({
      name: 'rs',
      label: () => 'ReadingSpace',
      description: () => translate(getResolvedLocale(), 'chat.client.slashDescription'),
      icon: CommandIcon,
      available: ({ sessionId }: { sessionId: string }) =>
        uiStore.getSnapshot().chatIntegration?.slashCommandEnabled === true && !sessions.subagentAddress?.(sessionId),
      ui: {
        kind: 'popupSelect',
        searchLabels: () => {
          const loc = getResolvedLocale()
          return {
            placeholder: translate(loc, 'chat.client.slashPlaceholder'),
            empty: translate(loc, 'chat.client.slashEmpty'),
            noResults: translate(loc, 'chat.client.slashNoResults'),
          }
        },
        options: async (_session: { sessionId: string }, signal: AbortSignal) => {
          const loc = getResolvedLocale()
          const openMenu = {
            id: 'operation-menu',
            label: translate(loc, 'chat.client.openOperationMenu'),
            detail: getChatOperationMenuPrompt(loc),
          }
          const { chatPrompts, chatIntegration } = await rsApi.chatShortcuts(signal)
          if (!chatIntegration.slashCommandEnabled) return []
          const prompts = chatPrompts.filter((prompt) => prompt.enabled && (chatIntegration.panelsEnabled || !isPanelPrompt(prompt)))
          return [...(chatIntegration.panelsEnabled ? [openMenu] : []), ...prompts.map(({ id, title, text }) => ({ id: `prompt:${id}`, label: title, detail: text }))]
        },
        onSelect: ({ id, detail }: { id: string; detail?: string }, { sessionId }: { sessionId: string }) => {
          // The host consumes the revision-guarded slash token after onSelect returns.
          if (detail) setTimeout(() => {
            const settings = uiStore.getSnapshot().chatIntegration
            if (settings?.slashCommandEnabled && (id !== 'operation-menu' || settings.panelsEnabled)) {
              fillChatPrompt(commandCtx, sessionId, detail, uiStore)
            }
          }, 0)
        },
      },
    }), 'dsh-readingspace: /rs command')
    commandCtx.effect(() => {
      let previous = uiStore.getSnapshot().chatIntegration
      return uiStore.subscribe(() => {
        const settings = uiStore.getSnapshot().chatIntegration
        if (settings?.slashCommandEnabled !== previous?.slashCommandEnabled || settings?.panelsEnabled !== previous?.panelsEnabled) {
          commandUi.dismiss?.('rs')
        }
        previous = settings
      })
    }, 'dsh-readingspace: refresh open command menu')
  })

  ctx.inject(['uiConversation'], (conversationCtx) => {
    const uiConversation = conversationCtx.get('uiConversation') as {
      events?: { register(definition: typeof readingSpaceTurnActionDefinition): () => void }
    } | undefined
    const events = uiConversation?.events
    if (!events) return
    conversationCtx.effect(() => events.register(readingSpaceTurnActionDefinition), 'dsh-readingspace: turn action results')
    conversationCtx.effect(() => conversationCtx.slots.inject('conversation.chat.turnTail', () =>
      conversationCtx.slots.register({
        name: 'conversation.chat.turnTail',
        id: 'dsh-readingspace:turn-actions',
        order: 25,
        registrant: RS_PANEL_ID,
        inject: (sessionId: string) => ({
          sessionId,
          fillPrompt: (text: string) => fillChatPrompt(conversationCtx, sessionId, text, uiStore),
          insertArchive: (archive: ArchiveItem) => insertIntoConversationDraft(conversationCtx, sessionId, archiveReference(archive), uiStore),
          getChatSnapshot: () => resolveChatSnapshotFromCordis(ctx, sessionId),
          replyActions: (turnNumber: number) => (
            <DshAssistantTurnClipButton
              inline
              uiStore={uiStore}
              sessionId={sessionId}
              turnNumber={turnNumber}
              getSnapshot={() => resolveChatSnapshotFromCordis(ctx, sessionId)}
              onOpenReaderWorkspace={openNativeMainWorkspace}
            />
          ),
        }),
      }, (props: Parameters<typeof ReadingSpaceTurnActions>[0]) => (
        <ReadingSpaceTurnActions
          {...props}
          uiStore={uiStore}
          openWorkspace={openNativeMainWorkspace}
          openReminder={(id) => {
            uiStore.navigateToQuickNote(id, 'todo')
            openNativeMainWorkspace()
          }}
        />
      )),
    ), 'dsh-readingspace: turn action panels')
  })

  /** Programmatically open the native Full-Screen Main Panel (`sidebar.panellist` -> `main`). */
  const openNativeMainWorkspace = (): boolean => {
    try {
      const layout = ctx.get('layout') as { selectPanel?: (id: string | null) => void } | undefined
      if (typeof layout?.selectPanel === 'function') {
        layout.selectPanel(RS_PANEL_ID)
        return true
      }
    } catch {
      /* ignore */
    }
    return false
  }

  /** Exit Full-Screen Main Panel back to the active DeepSeek Chat view (Zero extra sidebar/popup!). */
  const exitMainPanelBackToChat = (): void => {
    try {
      const layout = ctx.get('layout') as { selectPanel?: (id: string | null) => void } | undefined
      layout?.selectPanel?.(null)
    } catch {
      /* ignore */
    }
  }

  /** Programmatically exit Main Panel and open the Right Companion Sidebar (`sidebarRight`). */
  const switchToNativeCompanionSidebar = (): void => {
    exitMainPanelBackToChat()
    try {
      const sr = ctx.get('sidebarRight') as { openTab?: (kind: string) => void } | undefined
      if (typeof sr?.openTab === 'function') {
        sr.openTab(RS_TAB_KIND)
      }
    } catch {
      /* ignore */
    }
  }

  // Register bidirectional jump-back handler (`dsh://session/<sessionId>#turn=<n>`)
  let cancelTurnJump: (() => void) | undefined
  uiStore.registerJumpToDshSessionHandler((targetSessionId, turn) => {
    cancelTurnJump?.()
    try {
      const workspace = ctx.get('uiWorkspace') as { openSession?: (id: string) => void } | undefined
      const sessions = ctx.get('sessions') as
        | {
            select?: (id: string) => void
            open?: (id: string) => void
            binding?: (id: string) => { session?: {
              loadThrough?: (seq: number) => Promise<void>
              projections?: { faceOf(key: string): { getSnapshot(): unknown } }
            } } | undefined
          }
        | undefined
      const binding = sessions?.binding?.(targetSessionId)
      if (workspace?.openSession) workspace.openSession(targetSessionId)
      else if (sessions?.select || sessions?.open) {
        exitMainPanelBackToChat()
        if (sessions.select) sessions.select(targetSessionId)
        else sessions.open?.(targetSessionId)
      } else {
        throw new Error(translate(getResolvedLocale(), 'chat.client.errNoSessionJump'))
      }
      if (turn === undefined || !Number.isSafeInteger(turn) || typeof document === 'undefined') return

      const session = binding?.session
      const outline = session?.projections?.faceOf('turnOutline')?.getSnapshot()
      const anchor = Array.isArray(outline) ? outline.find((entry) => entry?.turn === turn)?.seq : undefined
      if (Number.isSafeInteger(anchor)) void session?.loadThrough?.(anchor).catch(() => {})

      const selector = `[data-conversation-session="${CSS.escape(targetSessionId)}"] [data-chat-turn="${turn}"]`
      const land = (): boolean => {
        const node = Array.from(document.querySelectorAll<HTMLElement>(selector)).find((element) => element.getClientRects().length > 0)
        if (!node) return false
        node.scrollIntoView({ block: 'center' })
        node.animate([{ outline: '2px solid #6683bf', outlineOffset: '4px' }, { outline: '2px solid transparent' }], { duration: 1400 })
        return true
      }
      if (land()) return
      const observer = new MutationObserver(() => { if (land()) cancelTurnJump?.() })
      const timeout = window.setTimeout(() => {
        cancelTurnJump?.()
        uiStore.showToast(translate(getResolvedLocale(), 'chat.client.toastTurnJumpTimeout', { turn }))
      }, 8000)
      cancelTurnJump = () => {
        observer.disconnect()
        window.clearTimeout(timeout)
        cancelTurnJump = undefined
      }
      observer.observe(document.body, { childList: true, subtree: true })
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : translate(getResolvedLocale(), 'chat.client.toastJumpFailed'))
    }
  })

  uiStore.registerOpenVisualChartsSidebarHandler((opts) => {
    exitMainPanelBackToChat()
    try {
      const sr = ctx.get('sidebarRight') as
        | { openTab?: (kind: string, options?: Record<string, unknown>) => void }
        | undefined
      if (typeof sr?.openTab === 'function') {
        sr.openTab(
          RS_VISUAL_TAB_KIND,
          opts?.focusChartId ? { params: { focusChartId: opts.focusChartId } } : undefined,
        )
        return
      }
    } catch {
      /* fallback to workspace if right sidebar controller unavailable */
    }
    uiStore.navigateToVisualCharts({ subTab: opts?.subTab ?? 'session', focusChartId: opts?.focusChartId })
    openNativeMainWorkspace()
  })

  // ── 1. Left Main Navigation Bar (`sidebar.panellist` + `main` Full-screen Workspace!) ──
  ctx.effect(
    () =>
      ctx.slots.inject('main', () =>
        ctx.slots.register(
          {
            name: 'main',
            key: RS_PANEL_ID,
          },
          () => (
            <ReadingSpaceWorkbench
              uiStore={uiStore}
              surface="main-page"
              onSwitchToCompanionSidebar={switchToNativeCompanionSidebar}
              onExitMainToChat={exitMainPanelBackToChat}
              onInsertReference={(item, plainDraftMode) =>
                insertIntoConversationDraft(ctx, activeSessionId, item, uiStore, plainDraftMode)
              }
            />
          ),
        ),
      ),
    'dsh-readingspace: main full-screen workspace slot',
  )

  ctx.effect(
    () =>
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          {
            name: 'sidebar.panellist',
            id: RS_PANEL_ID,
            order: 24,
            label: () => 'ReadingSpace',
          },
          (props: { size?: number }) => (
            <ReadingSpaceNavIcon size={typeof props?.size === 'number' ? props.size : 18} />
          ),
        ),
      ),
    'dsh-readingspace: left sidebar panellist item',
  )

  // ── 2. Native Right Sidebar Start Guide & Companion Tab (`sidebarRightTabs`) ──
  ctx.effect(() => {
    const sub = ctx.inject(['sidebarRightTabs'], (sctx) => {
      const disposers: Array<() => void> = []
      const push = (d: unknown) => {
        if (typeof d === 'function') disposers.push(d as () => void)
      }
      try {
        const tabs = sctx.sidebarRightTabs ?? (sctx.get('sidebarRightTabs') as ClientCordisContext['sidebarRightTabs'])
        if (!tabs || typeof tabs.register !== 'function') return

        push(
          tabs.register({
            id: RS_PANEL_ID,
            kind: RS_TAB_KIND,
            title: () => 'ReadingSpace',
            keepMounted: true,
            guide: [
              {
                id: RS_PANEL_ID,
                order: 24,
                title: () => translate(getResolvedLocale(), 'chat.client.guideTitle'),
                description: () => translate(getResolvedLocale(), 'chat.client.guideDesc'),
                icon: ReadingSpaceGuideIcon,
              },
            ],
          }),
        )

        push(
          sctx.slots.inject('sidebar.right.pane.tab', () =>
            sctx.slots.register(
              {
                name: 'sidebar.right.pane.tab',
                key: RS_PANEL_ID,
              },
              () => (
                <ReadingSpaceWorkbench
                  uiStore={uiStore}
                  surface="right-sidebar"
                  onSwitchToMainPage={() => {
                    openNativeMainWorkspace()
                  }}
                  onInsertReference={(item, plainDraftMode) =>
                    insertIntoConversationDraft(ctx, activeSessionId, item, uiStore, plainDraftMode)
                  }
                />
              ),
            ),
          ),
        )

        push(
          sctx.slots.inject('sidebar.right.pane.tab.title', () =>
            sctx.slots.register(
              {
                name: 'sidebar.right.pane.tab.title',
                key: RS_PANEL_ID,
              },
              () => (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ReadingSpaceGuideIcon size={14} />
                  <span>ReadingSpace</span>
                </span>
              ),
            ),
          ),
        )

        // Independent Right-Sidebar Tab: Visual Canvas (Covers Visual Replies & Saved Chart Library)
        push(
          tabs.register({
            id: RS_VISUAL_TAB_ID,
            kind: RS_VISUAL_TAB_KIND,
            title: () => translate(getResolvedLocale(), 'nav.spaces.charts'),
            keepMounted: true,
            guide: [
              {
                id: RS_VISUAL_TAB_ID,
                order: 25,
                title: () => translate(getResolvedLocale(), 'nav.spaces.charts'),
                description: () => translate(getResolvedLocale(), 'chat.client.visualGuideDesc'),
                icon: VisualChartsGuideIcon,
              },
            ],
          }),
        )

        push(
          sctx.slots.inject('sidebar.right.pane.tab', () =>
            sctx.slots.register(
              {
                name: 'sidebar.right.pane.tab',
                key: RS_VISUAL_TAB_ID,
              },
              () => (
                <VisualChartSpaceView
                  uiStore={uiStore}
                  standaloneSidebarTab
                  onOpenSettingsInWorkspace={() => {
                    if (defaultModePref === 'companion') {
                      switchToNativeCompanionSidebar()
                    } else {
                      openNativeMainWorkspace()
                    }
                  }}
                />
              ),
            ),
          ),
        )

        push(
          sctx.slots.inject('sidebar.right.pane.tab.title', () =>
            sctx.slots.register(
              {
                name: 'sidebar.right.pane.tab.title',
                key: RS_VISUAL_TAB_ID,
              },
              () => <VisualChartsTabTitle />,
            ),
          ),
        )
      } catch (err) {
        console.error('[dsh-readingspace] sidebarRightTabs registration error:', err)
        for (const d of disposers) {
          try {
            d()
          } catch {
            /* ignore */
          }
        }
        return
      }
      return () => {
        for (const d of disposers) {
          try {
            d()
          } catch {
            /* ignore */
          }
        }
      }
    })
    return () => {
      sub?.dispose?.()
    }
  }, 'dsh-readingspace: native right sidebar guide & tab')

  // ── 3. Session Header Quick Capsule (`conversation.session.header.utilities`) ──
  ctx.effect(
    () =>
      ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.utilities',
            id: 'dsh-readingspace:header-capsule',
            order: 12,
            registrant: RS_PANEL_ID,
            inject: (sessionId: unknown) => ({
              sessionId: typeof sessionId === 'string' ? sessionId : undefined,
            }),
          },
          (props: { sessionId?: string }) => (
            <HeaderToggleCapsule
              uiStore={uiStore}
              sessionId={props.sessionId}
              onOpenPreferred={() => {
                if (defaultModePref === 'companion') {
                  switchToNativeCompanionSidebar()
                } else {
                  openNativeMainWorkspace()
                }
              }}
              onToggleSynapseQuick={() => {
                if (typeof document !== 'undefined') {
                  const rightSidebarEl = findVisibleWorkbenchElement('right-sidebar')
                  if (rightSidebarEl) {
                    uiStore.setActiveSpace('synapse')
                    return
                  }
                  const mainPageEl = findVisibleWorkbenchElement('main-page')
                  if (mainPageEl) {
                    uiStore.revealSynapseSmart()
                    return
                  }
                }
                const snap = uiStore.getSnapshot()
                if (snap.miniPanels.synapse.open && !snap.miniPanels.synapse.collapsed) {
                  uiStore.closeMiniPanel('synapse')
                } else {
                  uiStore.openMiniPanel('synapse', true)
                }
              }}
              onCaptureSession={(id) => {
                if (id) {
                  activeSessionId = id
                  uiStore.setActiveChatSessionId(id)
                }
              }}
              onInsertToComposer={(item, plainDraftMode) =>
                insertIntoConversationDraft(
                  ctx,
                  props.sessionId || activeSessionId,
                  item,
                  uiStore,
                  plainDraftMode,
                )
              }
            />
          ),
        ),
      ),
    'dsh-readingspace: session header toggle',
  )

  // ── 4. Assistant Turn Footer Clipper & Audio Button (`conversation.chat.assistant-actions`) ──
  ctx.effect(
    () =>
      ctx.slots.inject('conversation.chat.assistant-actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.chat.assistant-actions',
            id: 'dsh-readingspace:turn-clipper',
            order: 18,
            registrant: RS_PANEL_ID,
            inject: (sessionId: unknown, owner?: unknown) => {
              const ownerRec = owner && typeof owner === 'object' ? (owner as Record<string, unknown>) : undefined
              return {
                sessionId:
                  typeof sessionId === 'string'
                    ? sessionId
                    : typeof ownerRec?.sessionId === 'string'
                      ? ownerRec.sessionId
                      : undefined,
                messageId: typeof ownerRec?.messageId === 'string' ? ownerRec.messageId : undefined,
                turnNumber: typeof ownerRec?.turn === 'number' ? ownerRec.turn : undefined,
              }
            },
          },
          (props: { sessionId?: string; messageId?: string; turnNumber?: number; owner?: { messageId?: string; turn?: number } }) => {
            const sid = props.sessionId || activeSessionId
            const mid = props.messageId || props.owner?.messageId
            const tnum = props.turnNumber ?? props.owner?.turn
            return (
              <DshAssistantTurnClipButton
                uiStore={uiStore}
                sessionId={sid}
                messageId={mid}
                turnNumber={tnum}
                getSnapshot={() => resolveChatSnapshotFromCordis(ctx, sid)}
                onOpenReaderWorkspace={() => {
                  if (defaultModePref === 'companion') {
                    switchToNativeCompanionSidebar()
                  } else {
                    openNativeMainWorkspace()
                  }
                }}
              />
            )
          },
        ),
      ),
    'dsh-readingspace: assistant turn clipper & audio action',
  )

  // ── 5. Global Chat Companion Host (Chat Selection Toolbar + CSS.highlights + Standalone Mini-Dock) ──
  // NOTE: `OverlayShellHost` has been permanently removed so dual-window overlaps can NEVER happen!
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const hostEl = document.createElement('div')
    hostEl.id = 'dsh-readingspace-companion-root'
    document.body.appendChild(hostEl)
    const root: Root = createRoot(hostEl)
    root.render(
      <GlobalChatCompanionHost
        uiStore={uiStore}
        getActiveSessionId={() => activeSessionId}
        isWorkbenchMountedOnScreen={() => Boolean(findVisibleWorkbenchElement())}
        getChatSnapshot={(sid) => resolveChatSnapshotFromCordis(ctx, sid)}
        onPromoteToFullWorkspace={(sp) => {
          uiStore.setActiveSpace(sp)
          openNativeMainWorkspace()
        }}
        onInsertReference={(item, plain) =>
          insertIntoConversationDraft(ctx, activeSessionId, item, uiStore, plain)
        }
      />,
    )
    return () => {
      try {
        root.unmount()
      } catch {
        /* ignore */
      }
      hostEl.remove()
    }
  }, 'dsh-readingspace: global chat companion host')

  // Optional `dsh-better-sidebar` compatibility
  ctx.inject(['betterSidebar'], (bctx) => {
    const betterSidebar = bctx.get('betterSidebar') as
      | {
          registerTab(descriptor: {
            id: string
            title: () => string
            description: () => string
            icon: (size?: number) => unknown
            order: number
            single: boolean
            component: (props: { scope?: { sessionId?: string } }) => unknown
          }): () => void
        }
      | undefined
    if (!betterSidebar?.registerTab) return

    bctx.effect(
      () =>
        betterSidebar.registerTab({
          id: RS_TAB_KIND,
          title: () => 'ReadingSpace',
          description: () => translate(getResolvedLocale(), 'chat.client.betterSidebarDesc'),
          icon: (size = 16) => <ReadingSpaceNavIcon size={size} />,
          order: 45,
          single: true,
          component: ({ scope }) => {
            if (scope?.sessionId) activeSessionId = scope.sessionId
            return (
              <ReadingSpaceWorkbench
                uiStore={uiStore}
                surface="right-sidebar"
                onSwitchToMainPage={() => {
                  openNativeMainWorkspace()
                }}
                onInsertReference={(item, plainDraftMode) =>
                  insertIntoConversationDraft(
                    ctx,
                    scope?.sessionId ?? activeSessionId,
                    item,
                    uiStore,
                    plainDraftMode,
                  )
                }
              />
            )
          },
        }),
      'dsh-readingspace: better-sidebar tab',
    )

    bctx.effect(
      () =>
        betterSidebar.registerTab({
          id: RS_VISUAL_TAB_KIND,
          title: () => translate(getResolvedLocale(), 'nav.spaces.charts'),
          description: () => translate(getResolvedLocale(), 'chat.client.visualGuideDesc'),
          icon: (size = 16) => <VisualChartsGuideIcon size={size} />,
          order: 46,
          single: true,
          component: ({ scope }) => {
            if (scope?.sessionId) {
              activeSessionId = scope.sessionId
              uiStore.setActiveChatSessionId(scope.sessionId)
            }
            return (
              <VisualChartSpaceView
                uiStore={uiStore}
                standaloneSidebarTab
                onOpenSettingsInWorkspace={() => {
                  openNativeMainWorkspace()
                }}
              />
            )
          },
        }),
      'dsh-readingspace: better-sidebar visual charts tab',
    )
  })

  // ── 6. `@` Inline Knowledge Reference Source (`ctx.inputTriggers`) ──
  ctx.inject(['inputTriggers'], (tctx) => {
    const inputTriggers = tctx.get('inputTriggers') as
      | { registerSource(source: Record<string, unknown>): () => void }
      | undefined
    if (!inputTriggers?.registerSource) return

    const source = {
      trigger: '@',
      name: RS_SOURCE_NAME,
      order: 15,
      showGroupTitle: false,
      async candidates(
        session: { sessionId: string },
        req: { query: string; quoted?: boolean; signal: AbortSignal },
      ) {
        activeSessionId = session.sessionId
        if (req.quoted) return []
        const cleanQuery = req.query.replace(/^rs:?/i, '').trim()
        try {
          const data = await rsApi.globalSearch(cleanQuery, req.signal)
          if (req.signal.aborted) return []
          const loc = getResolvedLocale()
          const sectionTitle = translate(loc, 'chat.client.refSection')
          const rows: Array<Record<string, unknown>> = []

          for (const arc of data.archives.slice(0, 3)) {
            const ref = archiveReference(arc)
            saveRefPayload(ref.id, ref.label, ref.serializedBlock)
            rows.push({
              name: translate(loc, 'chat.toolCards.bookWrap', { title: arc.title }),
              description: translate(loc, 'chat.client.refBookDesc', {
                progress: arc.progress,
                author: arc.author || translate(loc, 'chat.client.refLocalSpace'),
              }),
              icon: 'folder',
              section: sectionTitle,
              value: JSON.stringify({
                refId: ref.id,
                label: translate(loc, 'chat.client.refBookLabel', { title: arc.title.slice(0, 14) }),
              }),
            })
          }

          for (const h of data.highlights.slice(0, 5)) {
            const refId = `hl:${h.id}`
            const title =
              h.cardTitle ||
              (h.sourceTitle || h.filePath).split('/').pop() ||
              translate(loc, 'chat.client.refCardFallbackTitle')
            saveRefPayload(
              refId,
              translate(loc, 'chat.client.refCardLabel', { title: title.slice(0, 16) }),
              translate(loc, 'chat.client.refCardBlock', {
                id: h.id,
                title: h.cardTitle || '',
                source: h.sourceTitle || h.filePath,
                content: h.content,
              }),
            )
            rows.push({
              name: h.cardTitle ? `${h.cardTitle} — ${h.content.slice(0, 28)}…` : h.content.slice(0, 44),
              description: translate(loc, 'chat.client.refCardDesc', { source: h.sourceTitle || h.filePath }),
              icon: 'file',
              section: sectionTitle,
              value: JSON.stringify({
                refId,
                label: translate(loc, 'chat.client.refCardLabel', { title: title.slice(0, 14) }),
              }),
            })
          }

          for (const m of data.mindMaps.slice(0, 2)) {
            const refId = `mind:${m.docId}:${m.nodeId}`
            const mindLabel = translate(loc, 'chat.client.refMindLabel', { title: m.nodeText.slice(0, 14) })
            saveRefPayload(
              refId,
              mindLabel,
              `<readingspace-mindnode mindmap="${m.docTitle}">${m.nodeText}</readingspace-mindnode>`,
            )
            rows.push({
              name: m.nodeText,
              description: translate(loc, 'chat.client.refMindDesc', { title: m.docTitle }),
              icon: 'session',
              section: sectionTitle,
              value: JSON.stringify({ refId, label: mindLabel }),
            })
          }

          for (const ch of (data.visualCharts ?? []).slice(0, 2)) {
            const refId = `chart:${ch.id}`
            const chartLabel = translate(loc, 'chat.client.refChartLabel', { title: ch.title.slice(0, 14) })
            saveRefPayload(
              refId,
              chartLabel,
              `<readingspace-chart id="${ch.id}" title="${ch.title}">${ch.summary || ch.title}</readingspace-chart>`,
            )
            rows.push({
              name: ch.title,
              description: ch.summary
                ? translate(loc, 'chat.client.refChartDescWithSummary', { summary: ch.summary.slice(0, 28) })
                : translate(loc, 'chat.client.refChartDesc'),
              icon: 'file',
              section: sectionTitle,
              value: JSON.stringify({ refId, label: chartLabel }),
            })
          }

          return rows
        } catch {
          return []
        }
      },
      onPick(pick: { candidate: { value?: string } }) {
        if (!pick.candidate.value) return undefined
        try {
          const parsed = JSON.parse(pick.candidate.value) as { refId: string; label: string }
          return {
            insert: {
              source: RS_SOURCE_NAME,
              ref: parsed.refId,
              label: parsed.label,
              appearance: 'file',
              clipboardText: `@[${parsed.label}]`,
            },
          }
        } catch {
          return undefined
        }
      },
      openReference(_session: { sessionId: string }, reference: { ref: string }) {
        if (reference.ref.startsWith('arc:')) {
          uiStore.navigateToReader(reference.ref.slice(4))
        } else if (reference.ref.startsWith('mind:')) {
          uiStore.navigateToMindMap(reference.ref.split(':')[1] || '')
        } else if (reference.ref.startsWith('chart:')) {
          uiStore.navigateToVisualCharts({ subTab: 'saved', focusChartId: reference.ref.slice(6) })
        } else {
          uiStore.openSpace('highlights')
        }
        openNativeMainWorkspace()
        return true
      },
      codec: {
        clipboardText: (ref: string) => readRefPayload(ref)?.label ?? `@[${ref}]`,
        serialize: async (ref: string) => readRefPayload(ref)?.text ?? `<readingspace-ref id="${ref}" />`,
      },
    }

    tctx.effect(() => inputTriggers.registerSource(source), 'dsh-readingspace: @ reference source')
  })

  // ── 7. Tool Call Views (`tool.call.toolview`) ──
  const toolNames = [
    'rs_overview',
    'rs_list_library',
    'rs_import_url',
    'rs_read_document',
    'rs_search_knowledge',
    'rs_save_card_or_note',
    'rs_upsert_mindmap',
    'rs_show_widget',
    'rs_propose_mindmap',
    'rs_get_note_organize_bundle',
    'rs_propose_note_organization',
    'rs_apply_note_organization',
    'rs_propose_note_organizer_config',
    'rs_update_note_organizer_config',
  ]
  for (const toolName of toolNames) {
    ctx.effect(
      () =>
        ctx.slots.inject('tool.call.toolview', () =>
          ctx.slots.register(
            {
              name: 'tool.call.toolview',
              key: toolName,
              registrant: RS_PANEL_ID,
            },
            (props: { toolName: string; block?: Record<string, unknown> }) => (
              <ReadingSpaceToolCard
                toolName={props.toolName || toolName}
                block={props.block}
                uiStore={uiStore}
                onOpenReader={(target) => {
                  uiStore.openReaderInMiniPanel(target, undefined, { fromChat: true })
                }}
                onOpenMindMap={(id) => {
                  uiStore.revealMindMapSmart(id)
                }}
              />
            ),
          ),
        ),
      `dsh-readingspace: toolview ${toolName}`,
    )
  }
}
