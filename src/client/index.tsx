import { useEffect, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { rsApi } from './api.ts'
import {
  DshAssistantTurnClipButton,
  GlobalChatCompanionHost,
  resolveChatSnapshotFromCordis,
} from './chat-integration/DshChatIntegration.tsx'
import { RsIcon } from './icons.tsx'
import { ReadingSpaceWorkbench } from './ReadingSpaceWorkbench.tsx'
import { ReadingSpaceUiStore } from './state.ts'
import { ReadingSpaceToolCard } from './ToolCards.tsx'

/**
 * Minimal top-level hard dependency (`['slots']` ONLY!) so the client fiber
 * activates immediately on every DSH build without waiting on optional services.
 */
export const name = 'dsh-readingspace'
export const inject = ['slots']

const RS_PANEL_ID = 'dsh-readingspace'
const RS_TAB_KIND = 'readingspace'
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
    <svg width={s} height={s} viewBox="0 0 64 64" fill="none">
      <rect x="4" y="4" width="56" height="56" rx="14" fill="#1E1C22" />
      <path
        d="M18 21.5C18 19.567 19.567 18 21.5 18H30C31.657 18 33 19.343 33 21V45C33 43.343 31.657 42 30 42H21.5C19.567 42 18 40.433 18 38.5V21.5Z"
        fill="#FAF9F6"
      />
      <path
        d="M46 21.5C46 19.567 44.433 18 42.5 18H34C32.343 18 31 19.343 31 21V45C31 43.343 32.343 42 34 42H42.5C44.433 42 46 40.433 46 38.5V21.5Z"
        fill="#FAF9F6"
        fillOpacity="0.72"
      />
      <circle cx="46" cy="18" r="4" fill="#52B788" />
    </svg>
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
            uiStore.showToast(`已插入引用芯片「${item.label}」（请确认后手动发送）`)
            return
          }
        }

        if (typeof input.setDraft === 'function' && (snap.occurrences ?? []).length === 0) {
          const sep = snap.draft.trim() === '' ? '' : '\n\n'
          input.setDraft(`${snap.draft}${sep}${item.serializedBlock}`)
          uiStore.showToast(`已填入当前对话输入框（未自动发送）`)
          return
        }
      }
    } catch (err) {
      console.warn('[dsh-readingspace] draft insert fallback:', err)
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(item.serializedBlock)
    uiStore.showToast(`已复制「${item.label}」，可直接粘贴至输入框`)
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
}: {
  uiStore: ReadingSpaceUiStore
  sessionId?: string
  onOpenPreferred: () => void
  onToggleSynapseQuick: () => void
  onCaptureSession: (id: string | undefined) => void
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  useEffect(() => {
    if (sessionId) onCaptureSession(sessionId)
  }, [sessionId, onCaptureSession])

  const synapseActive = state.miniPanels.synapse.open && !state.miniPanels.synapse.collapsed

  return (
    <div data-rs-session-header="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        onClick={onToggleSynapseQuick}
        title="速记板：若右侧伴读侧栏已打开则切至侧栏速记板，否则在对话窗口弹出/收起速记板浮窗"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          height: 28,
          padding: '0 10px',
          borderRadius: 999,
          border: synapseActive
            ? '1px solid rgba(59, 130, 246, 0.45)'
            : '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.25))',
          background: synapseActive
            ? 'rgba(59, 130, 246, 0.12)'
            : 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.08))',
          color: 'inherit',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <RsIcon name="synapse" mode={state.iconStyle} size={13} />
        <span>速记板</span>
        {state.synapseStagingBadge > 0 && (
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
      </button>

      <button
        type="button"
        onClick={onOpenPreferred}
        title="打开 ReadingSpace 阅读空间"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          height: 28,
          padding: '0 10px',
          borderRadius: 999,
          border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.25))',
          background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.08))',
          color: 'inherit',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <ReadingSpaceNavIcon size={14} />
        <span>ReadingSpace</span>
        {state.totalHighlightsBadge > 0 && (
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

  rsApi
    .overview()
    .then(({ overview, config, ttsVoices, dshModels }) => {
      uiStore.setBadges(overview.totalHighlights, overview.totalSynapseItems)
      uiStore.setIconStyle(config.iconStyle)
      uiStore.setButtonDisplayMode(config.buttonDisplayMode)
      uiStore.setColorLabels(config.colorLabels)
      if (config.theme) uiStore.setTheme(config.theme)
      if (config.colorMode) uiStore.setColorMode(config.colorMode)
      uiStore.syncRuntimeConfig(config.tts, config.ttsRate, config.quickTemplates, ttsVoices, {
        dshModels: dshModels.models,
        dshDefaultRoute: dshModels.defaultRoute,
        quickExplainModelOverride: config.quickExplainModelOverride ?? null,
        quickTranslateModelOverride: config.quickTranslateModelOverride ?? null,
        quickQueryModelOverride: config.quickQueryModelOverride ?? null,
        mindMapModelOverride: config.mindMapModelOverride ?? null,
        aiPrompts: config.aiPrompts,
        didaEnabled: Boolean(config.integrations?.didaEnabled),
        didaAutoSync: Boolean(config.integrations?.didaAutoSync),
        didaSyncUpdates: config.integrations?.didaSyncUpdates !== false,
        didaSyncDelete: Boolean(config.integrations?.didaSyncDelete),
        navTabOrder: config.navTabOrder,
        hiddenNavTabs: config.hiddenNavTabs,
        toolbarHiddenItems: config.toolbarHiddenItems,
        defaultMindCardStyle: config.defaultMindCardStyle,
      })
      defaultModePref = config.defaultPresentation
    })
    .catch(() => {
      /* ignore cold-boot timing */
    })

  // Background 25s Reading Todo Due-Checker (100% local & generic for all users)
  ctx.effect(() => {
    let cancelled = false
    const checkDueTodos = async () => {
      if (cancelled) return
      try {
        const { quickNotes } = await rsApi.listQuickNotes()
        const now = Date.now()
        const dueHit = quickNotes.find(
          (qn) =>
            qn.kind === 'todo' &&
            !qn.completed &&
            typeof qn.dueAt === 'number' &&
            qn.dueAt <= now &&
            (!qn.remindedAt || qn.remindedAt < qn.dueAt),
        )
        if (dueHit && !cancelled) {
          await rsApi.upsertQuickNote({
            clientNoteId: dueHit.clientNoteId,
            kind: 'todo',
            completed: false,
            linkedArchiveId: dueHit.linkedArchiveId,
            linkedHighlightId: dueHit.linkedHighlightId,
            dueAt: dueHit.dueAt,
            remindedAt: now,
            recurrence: dueHit.recurrence,
            priority: dueHit.priority,
            externalTaskId: dueHit.externalTaskId,
            externalTaskUrl: dueHit.externalTaskUrl,
            title: dueHit.title,
            content: dueHit.content,
            tags: dueHit.tags,
          })
          uiStore.setDueReminderTodo(dueHit)
          try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification(`阅读待办提醒：${dueHit.title}`, {
                body: dueHit.content.slice(0, 100),
              })
            }
          } catch {
            /* ignore OS notification restrictions */
          }
        }
      } catch {
        /* ignore background polling errors */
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
  uiStore.registerJumpToDshSessionHandler((targetSessionId) => {
    exitMainPanelBackToChat()
    try {
      const sessions = ctx.get('sessions') as
        | { select?: (id: string) => void; open?: (id: string) => void }
        | undefined
      if (typeof sessions?.select === 'function') {
        sessions.select(targetSessionId)
        activeSessionId = targetSessionId
        return
      }
      if (typeof sessions?.open === 'function') {
        sessions.open(targetSessionId)
        activeSessionId = targetSessionId
        return
      }
    } catch {
      /* ignore */
    }
    uiStore.showToast(`已切回对话视图（目标会话：${targetSessionId.slice(0, 8)}）`)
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
                title: () => 'ReadingSpace 阅读空间',
                description: () => '「藏·读·思·查·记·写·图·朗」多格式阅读、XMind 导图与 AI 速查',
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
                if (id) activeSessionId = id
              }}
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
            inject: (sessionId: unknown) => ({
              sessionId: typeof sessionId === 'string' ? sessionId : undefined,
            }),
          },
          (props: { sessionId?: string; messageId?: string; owner?: { messageId?: string } }) => {
            const sid = props.sessionId || activeSessionId
            const mid = props.messageId || props.owner?.messageId
            return (
              <DshAssistantTurnClipButton
                uiStore={uiStore}
                sessionId={sid}
                messageId={mid}
                getSnapshot={() => resolveChatSnapshotFromCordis(ctx, sid)}
                onOpenReaderWorkspace={() => {
                  uiStore.setActiveSpace('archive')
                  openNativeMainWorkspace()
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
          description: () => '「藏·读·思·查·记·写·图·听」多格式阅读与快查伴读侧栏',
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
          const rows: Array<Record<string, unknown>> = []

          for (const arc of data.archives.slice(0, 3)) {
            const refId = `arc:${arc.id}`
            saveRefPayload(
              refId,
              `藏书 · ${arc.title.slice(0, 16)}`,
              `<readingspace-book id="${arc.id}" title="${arc.title}" path="${arc.notePath}">\n摘要：${arc.summary || ''}\n</readingspace-book>`,
            )
            rows.push({
              name: `《${arc.title}》`,
              description: `藏书 (${arc.progress}%) · ${arc.author || '本地空间'}`,
              icon: 'folder',
              section: 'ReadingSpace 知识空间',
              value: JSON.stringify({ refId, label: `藏书 · ${arc.title.slice(0, 14)}` }),
            })
          }

          for (const h of data.highlights.slice(0, 5)) {
            const refId = `hl:${h.id}`
            const title = h.cardTitle || (h.sourceTitle || h.filePath).split('/').pop() || '摘录卡'
            saveRefPayload(
              refId,
              `卡片 · ${title.slice(0, 16)}`,
              `<readingspace-card id="${h.id}" title="${h.cardTitle || ''}" source="${h.sourceTitle || h.filePath}">\n原文：“${h.content}”\n</readingspace-card>`,
            )
            rows.push({
              name: h.cardTitle ? `${h.cardTitle} — ${h.content.slice(0, 28)}…` : h.content.slice(0, 44),
              description: `摘录卡片 · ${h.sourceTitle || h.filePath}`,
              icon: 'file',
              section: 'ReadingSpace 知识空间',
              value: JSON.stringify({ refId, label: `卡片 · ${title.slice(0, 14)}` }),
            })
          }

          for (const m of data.mindMaps.slice(0, 2)) {
            const refId = `mind:${m.docId}:${m.nodeId}`
            saveRefPayload(
              refId,
              `脑图 · ${m.nodeText.slice(0, 14)}`,
              `<readingspace-mindnode mindmap="${m.docTitle}">${m.nodeText}</readingspace-mindnode>`,
            )
            rows.push({
              name: m.nodeText,
              description: `脑图《${m.docTitle}》节点`,
              icon: 'session',
              section: 'ReadingSpace 知识空间',
              value: JSON.stringify({ refId, label: `脑图 · ${m.nodeText.slice(0, 14)}` }),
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
                  uiStore.openReaderInMiniPanel(target)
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
