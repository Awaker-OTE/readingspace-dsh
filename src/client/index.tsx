import { useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { rsApi } from './api.ts'
import { ReadingSpaceWorkbench } from './ReadingSpaceWorkbench.tsx'
import { ReadingSpaceUiStore } from './state.ts'
import { ReadingSpaceToolCard } from './ToolCards.tsx'

export const inject = ['slots', 'sessions', 'locale']

const RS_SOURCE_NAME = 'readingspace'
const RS_REF_CACHE_KEY = 'dsh-readingspace:ref-payloads:v2'

interface ClientCordisContext {
  effect(fn: () => () => void, label?: string): void
  inject(deps: readonly string[], cb: (sub: ClientCordisContext) => void): void
  get(name: string): unknown
  slots: {
    inject(slotName: string, registerFn: () => () => void): () => void
    register(spec: Record<string, unknown>, component: unknown): () => void
  }
  sessions: {
    scope(sessionId: string): unknown
  }
  locale: {
    register(ns: string, langOrMap: unknown, maybeDict?: unknown): () => void
  }
}

function ReadingSpaceBookIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19v16H6.5a2.5 2.5 0 0 0 0 5H19" />
      <path d="M12 6l1 2.2L15.2 9l-2.2 1-1 2.2-1-2.2L8.8 9 11 8.2 12 6z" fill="currentColor" stroke="none" />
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

function insertIntoConversationDraft(
  ctx: ClientCordisContext,
  sessionId: string | undefined,
  item: { id: string; label: string; serializedBlock: string },
  uiStore: ReadingSpaceUiStore,
  plainDraftMode = false,
): void {
  saveRefPayload(item.id, item.label, item.serializedBlock)

  if (sessionId) {
    try {
      const actx = ctx.sessions.scope(sessionId)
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
  defaultMode,
  onCaptureSession,
}: {
  uiStore: ReadingSpaceUiStore
  sessionId?: string
  defaultMode: () => 'workspace' | 'companion'
  onCaptureSession: (id: string | undefined) => void
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  if (sessionId) onCaptureSession(sessionId)

  return (
    <button
      type="button"
      onClick={() => uiStore.toggleOpen(defaultMode())}
      title="打开 / 收起 ReadingSpace（支持全屏主工作台与伴读侧栏双模式）"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 28,
        padding: '0 10px',
        borderRadius: 999,
        border: state.open
          ? '1px solid rgba(99, 102, 241, 0.65)'
          : '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.25))',
        background: state.open
          ? 'linear-gradient(135deg, rgba(79,70,229,0.22), rgba(124,58,237,0.18))'
          : 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.08))',
        color: 'inherit',
        fontSize: 12,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      <ReadingSpaceBookIcon size={14} />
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

  const isFullWorkspace = state.presentation === 'workspace'

  return (
    <div
      style={
        isFullWorkspace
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
      defaultModePref = config.defaultPresentation
    })
    .catch(() => {
      /* ignore cold-boot timing */
    })

  // 1. Mount Dual-Mode ReadingSpace Shell Portal (Full-screen Workspace <-> Companion Sidebar)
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
  }, 'dsh-readingspace: dual-mode shell portal')

  // 2. Register Session Header Capsule (`conversation.session.header.utilities`)
  ctx.effect(
    () =>
      ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.utilities',
            id: 'dsh-readingspace:header-capsule',
            order: 12,
            registrant: 'dsh-readingspace',
            inject: (sessionId: unknown) => ({
              sessionId: typeof sessionId === 'string' ? sessionId : undefined,
            }),
          },
          (props: { sessionId?: string }) => (
            <HeaderToggleCapsule
              uiStore={uiStore}
              sessionId={props.sessionId}
              defaultMode={() => defaultModePref}
              onCaptureSession={(id) => {
                if (id) activeSessionId = id
              }}
            />
          ),
        ),
      ),
    'dsh-readingspace: session header toggle',
  )

  // 3. Companion Right-Sidebar Tab when `dsh-better-sidebar` is present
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
          id: 'readingspace',
          title: () => 'ReadingSpace',
          description: () => '伴读侧栏与 Synapse 速记板（支持一键展开九大空间全屏主工作台）',
          icon: (size = 16) => <ReadingSpaceBookIcon size={size} />,
          order: 45,
          single: true,
          component: ({ scope }) => {
            if (scope?.sessionId) activeSessionId = scope.sessionId
            return (
              <ReadingSpaceWorkbench
                uiStore={uiStore}
                surface="sidebar-tab"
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
      'dsh-readingspace: companion sidebar tab',
    )
  })

  // 4. Register `@` Inline Knowledge Reference Source across Books, Cards, Flash Notes & MindMaps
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
              `<readingspace-book id="${arc.id}" title="${arc.title}" path="${arc.notePath}">\n摘要：${arc.summary || ''}\n（如需阅读全文可调用 rs_read_document 工具读取 "${arc.id}"）\n</readingspace-book>`,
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
        return true
      },
      codec: {
        clipboardText: (ref: string) => readRefPayload(ref)?.label ?? `@[${ref}]`,
        serialize: async (ref: string) => readRefPayload(ref)?.text ?? `<readingspace-ref id="${ref}" />`,
      },
    }

    tctx.effect(() => inputTriggers.registerSource(source), 'dsh-readingspace: @ reference source')
  })

  // 5. Register Tool Call Views (`tool.call.toolview`) for all 7 `rs_*` tools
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
              registrant: 'dsh-readingspace',
            },
            (props: { toolName: string; block?: Record<string, unknown> }) => (
              <ReadingSpaceToolCard
                toolName={props.toolName || toolName}
                block={props.block}
                onOpenReader={(target) => uiStore.navigateToReader(target)}
                onOpenMindMap={(id) => uiStore.navigateToMindMap(id)}
              />
            ),
          ),
        ),
      `dsh-readingspace: toolview ${toolName}`,
    )
  }
}
