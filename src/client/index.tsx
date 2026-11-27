import { useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { rsApi } from './api.ts'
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

/** Monochrome stroke icon matching DSH left-sidebar `sidebar.panellist` style. */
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

/** Vibrant badge icon matching DSH right-sidebar Start Guide (`🧭 开始`) cards. */
function ReadingSpaceGuideIcon({ size = 18 }: { size?: number }) {
  const s = typeof size === 'number' ? size : 18
  return (
    <svg width={s} height={s} viewBox="0 0 64 64" fill="none">
      <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#rs-guide-g)" />
      <defs>
        <linearGradient id="rs-guide-g" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <path d="M18 21.5C18 19.567 19.567 18 21.5 18H30C31.657 18 33 19.343 33 21V45C33 43.343 31.657 42 30 42H21.5C19.567 42 18 40.433 18 38.5V21.5Z" fill="white" fillOpacity="0.95" />
      <path d="M46 21.5C46 19.567 44.433 18 42.5 18H34C32.343 18 31 19.343 31 21V45C31 43.343 32.343 42 34 42H42.5C44.433 42 46 40.433 46 38.5V21.5Z" fill="white" fillOpacity="0.78" />
      <path d="M47 13L48.6 17.4L53 19L48.6 20.6L47 25L45.4 20.6L41 19L45.4 17.4L47 13Z" fill="#FDE047" />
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

function HeaderToggleCapsule({
  uiStore,
  sessionId,
  onOpenPreferred,
  onCaptureSession,
}: {
  uiStore: ReadingSpaceUiStore
  sessionId?: string
  onOpenPreferred: () => void
  onCaptureSession: (id: string | undefined) => void
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  if (sessionId) onCaptureSession(sessionId)

  return (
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
            background: 'rgba(99, 102, 241, 0.22)',
            color: '#818cf8',
          }}
        >
          {state.totalHighlightsBadge}
        </span>
      )}
    </button>
  )
}

function OverlayShellHost({
  uiStore,
  getActiveSessionId,
  ctx,
}: {
  uiStore: ReadingSpaceUiStore
  getActiveSessionId: () => string | undefined
  ctx: ClientCordisContext
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  if (!state.open) return null
  const isFull = state.presentation === 'workspace'

  return (
    <div
      style={
        isFull
          ? {
              position: 'fixed',
              inset: '12px 14px 12px 14px',
              zIndex: 9600,
              borderRadius: 14,
              overflow: 'hidden',
              border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.3))',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.48)',
              display: 'flex',
              flexDirection: 'column',
            }
          : {
              position: 'fixed',
              top: 46,
              right: 10,
              bottom: 10,
              width: 'min(450px, 90vw)',
              zIndex: 9500,
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.28))',
              boxShadow: '0 16px 42px rgba(0, 0, 0, 0.36)',
              display: 'flex',
              flexDirection: 'column',
            }
      }
    >
      <ReadingSpaceWorkbench
        uiStore={uiStore}
        surface="overlay"
        onInsertReference={(item, plainDraftMode) =>
          insertIntoConversationDraft(ctx, getActiveSessionId(), item, uiStore, plainDraftMode)
        }
      />
    </div>
  )
}

export function apply(ctx: ClientCordisContext): void {
  const uiStore = new ReadingSpaceUiStore()
  let activeSessionId: string | undefined
  let defaultModePref: 'workspace' | 'companion' = 'workspace'

  rsApi
    .overview()
    .then(({ overview, config }) => {
      uiStore.setBadges(overview.totalHighlights, overview.totalSynapseItems)
      uiStore.setIconStyle(config.iconStyle)
      defaultModePref = config.defaultPresentation
    })
    .catch(() => {
      /* ignore cold-boot timing */
    })

  /** Programmatically open the native Full-Screen Main Panel (`sidebar.panellist` -> `main`). */
  const openNativeMainWorkspace = (): boolean => {
    try {
      const layout = ctx.get('layout') as { selectPanel?: (id: string | null) => void } | undefined
      if (typeof layout?.selectPanel === 'function') {
        uiStore.close()
        layout.selectPanel(RS_PANEL_ID)
        return true
      }
    } catch {
      /* ignore */
    }
    uiStore.openSpace(uiStore.getSnapshot().activeSpace, 'workspace')
    return false
  }

  /** Programmatically exit Main Panel back to the active chat and open the Right Companion Sidebar! */
  const switchToNativeCompanionSidebar = (): void => {
    try {
      const layout = ctx.get('layout') as { selectPanel?: (id: string | null) => void } | undefined
      layout?.selectPanel?.(null)
    } catch {
      /* ignore */
    }
    try {
      const sr = ctx.get('sidebarRight') as { openTab?: (kind: string) => void } | undefined
      if (typeof sr?.openTab === 'function') {
        uiStore.close()
        sr.openTab(RS_TAB_KIND)
        return
      }
    } catch {
      /* ignore */
    }
    uiStore.openSpace(uiStore.getSnapshot().activeSpace, 'companion')
  }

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

  // ── 2. Native Right Sidebar Start Guide (`🧭 开始`) & Companion Tab (`sidebarRightTabs`) ──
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
                description: () => '「藏·读·思·查·记·写·图·听」伴读侧栏与 Synapse 速记板',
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
          try { d() } catch { /* ignore */ }
        }
        return
      }
      return () => {
        for (const d of disposers) {
          try { d() } catch { /* ignore */ }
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
              onCaptureSession={(id) => {
                if (id) activeSessionId = id
              }}
            />
          ),
        ),
      ),
    'dsh-readingspace: session header toggle',
  )

  // ── 4. Fallback Overlay Portal & Optional `dsh-better-sidebar` Compatibility ──
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const hostEl = document.createElement('div')
    hostEl.id = 'dsh-readingspace-shell-root'
    document.body.appendChild(hostEl)
    const root: Root = createRoot(hostEl)
    root.render(
      <OverlayShellHost
        uiStore={uiStore}
        getActiveSessionId={() => activeSessionId}
        ctx={ctx}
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
  }, 'dsh-readingspace: fallback overlay portal')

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
          description: () => '「藏·读·思·查·记·写·图·听」伴读侧栏与 Synapse 速记板',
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

  // ── 5. `@` Inline Knowledge Reference Source (`ctx.inputTriggers`) ──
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

  // ── 6. Tool Call Views (`tool.call.toolview`) ──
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
                  uiStore.navigateToReader(target)
                  switchToNativeCompanionSidebar()
                }}
                onOpenMindMap={(id) => {
                  uiStore.navigateToMindMap(id)
                  openNativeMainWorkspace()
                }}
              />
            ),
          ),
        ),
      `dsh-readingspace: toolview ${toolName}`,
    )
  }
}
