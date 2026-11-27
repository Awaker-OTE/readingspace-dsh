import { useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { rsApi } from './api.ts'
import { ReadingSpaceWorkbench } from './ReadingSpaceWorkbench.tsx'
import { ReadingSpaceUiStore } from './state.ts'
import { ReadingSpaceToolCard } from './ToolCards.tsx'

export const inject = ['slots', 'sessions', 'locale']

const RS_SOURCE_NAME = 'readingspace'
const RS_REF_CACHE_KEY = 'dsh-readingspace:ref-payloads'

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
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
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
    if (keys.length > 120) {
      for (const oldKey of keys.slice(0, keys.length - 120)) {
        delete map[oldKey]
      }
    }
    localStorage.setItem(RS_REF_CACHE_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}

function readRefPayload(refId: string): { label: string; text: string } | undefined {
  try {
    const raw = localStorage.getItem(RS_REF_CACHE_KEY)
    if (!raw) return undefined
    const map = JSON.parse(raw) as Record<string, { label: string; text: string }>
    return map[refId]
  } catch {
    return undefined
  }
}

/**
 * Insert a ReadingSpace highlight/note into the active DSH conversation composer
 * as a native reference chip (with graceful fallback to plain draft append or clipboard).
 */
function insertIntoConversationDraft(
  ctx: ClientCordisContext,
  sessionId: string | undefined,
  item: { id: string; label: string; serializedBlock: string },
  uiStore: ReadingSpaceUiStore,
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
                    phase?: string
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

        // Try native chip insertion when draft carries no complex offset shifts, or use setDraft fallback
        if (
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
            uiStore.showToast(`已将「${item.label}」作为引用芯片插入当前对话`)
            return
          }
        }

        if (typeof input.setDraft === 'function' && (snap.occurrences ?? []).length === 0) {
          const sep = snap.draft.trim() === '' ? '' : '\n\n'
          input.setDraft(`${snap.draft}${sep}${item.serializedBlock}`)
          uiStore.showToast(`已将「${item.label}」注入当前对话输入框`)
          return
        }
      }
    } catch (err) {
      console.warn('[dsh-readingspace] conversation draft insert fallback:', err)
    }
  }

  // Universal fallback: copy to clipboard
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(item.serializedBlock)
    uiStore.showToast(`已复制「${item.label}」结构化上下文，可直接粘贴到输入框`)
  }
}

function HeaderToggleCapsule({
  uiStore,
  sessionId,
  onCaptureSession,
}: {
  uiStore: ReadingSpaceUiStore
  sessionId?: string
  onCaptureSession: (id: string | undefined) => void
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  if (sessionId) onCaptureSession(sessionId)

  return (
    <button
      type="button"
      onClick={uiStore.toggleDrawer}
      title="打开 / 收起 ReadingSpace 阅读与高亮空间"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 28,
        padding: '0 10px',
        borderRadius: 999,
        border: state.drawerOpen
          ? '1px solid rgba(99, 102, 241, 0.65)'
          : '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.25))',
        background: state.drawerOpen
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

function DockedDrawerHost({
  uiStore,
  getActiveSessionId,
  ctx,
}: {
  uiStore: ReadingSpaceUiStore
  getActiveSessionId: () => string | undefined
  ctx: ClientCordisContext
}) {
  const state = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  if (!state.drawerOpen) return null

  return (
    <div
      style={{
        position: 'fixed',
        top: 46,
        right: 10,
        bottom: 10,
        width: state.wideMode ? 'min(740px, 92vw)' : 'min(440px, 90vw)',
        zIndex: 9500,
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.28))',
        boxShadow: '0 16px 42px rgba(0, 0, 0, 0.36)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <ReadingSpaceWorkbench
        uiStore={uiStore}
        mode="drawer"
        sessionId={getActiveSessionId()}
        onInsertReference={(item) =>
          insertIntoConversationDraft(ctx, getActiveSessionId(), item, uiStore)
        }
      />
    </div>
  )
}

export function apply(ctx: ClientCordisContext): void {
  const uiStore = new ReadingSpaceUiStore()
  let activeSessionId: string | undefined

  // Warm initial badge count quietly
  rsApi
    .overview()
    .then((ov) => uiStore.setBadgeCount(ov.totalHighlights))
    .catch(() => {
      /* ignore cold-boot timing */
    })

  // 1. Mount floating/docked ReadingSpace Workbench portal cleanly with fiber disposal
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const hostEl = document.createElement('div')
    hostEl.id = 'dsh-readingspace-workbench-root'
    document.body.appendChild(hostEl)
    const root: Root = createRoot(hostEl)
    root.render(
      <DockedDrawerHost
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
  }, 'dsh-readingspace: workbench portal')

  // 2. Register Session Header Utility Capsule (`conversation.session.header.utilities`)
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
              onCaptureSession={(id) => {
                if (id) activeSessionId = id
              }}
            />
          ),
        ),
      ),
    'dsh-readingspace: session header toggle',
  )

  // 3. Auto-integrate with `dsh-better-sidebar` / Native Right Sidebar when installed!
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
          description: () => '跨端高亮空间、MarginNote 摘录卡、思跃闪念与读书笔记阅读',
          icon: (size = 16) => <ReadingSpaceBookIcon size={size} />,
          order: 45,
          single: true,
          component: ({ scope }) => {
            if (scope?.sessionId) activeSessionId = scope.sessionId
            return (
              <ReadingSpaceWorkbench
                uiStore={uiStore}
                mode="sidebar-tab"
                sessionId={scope?.sessionId}
                onInsertReference={(item) =>
                  insertIntoConversationDraft(ctx, scope?.sessionId ?? activeSessionId, item, uiStore)
                }
              />
            )
          },
        }),
      'dsh-readingspace: better-sidebar tab',
    )
  })

  // 4. Register `@` Inline Reference Source (`ctx.inputTriggers`)
  ctx.inject(['inputTriggers'], (tctx) => {
    const inputTriggers = tctx.get('inputTriggers') as
      | {
          registerSource(source: Record<string, unknown>): () => void
        }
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
          const data = await rsApi.searchReferences(cleanQuery, req.signal)
          if (req.signal.aborted) return []
          const rows: Array<Record<string, unknown>> = []

          for (const h of data.highlights.slice(0, 6)) {
            const refId = `hl:${h.id}`
            const titleLabel = (h.sourceTitle || h.filePath).split('/').pop() || '书摘'
            const serialized = [
              `<readingspace-highlight id="${h.id}" source="${h.sourceKind || 'obsidian'}" path="${h.filePath}">`,
              `来源：${h.sourceTitle || h.filePath}${h.pageNumber ? ` (P.${h.pageNumber})` : ''}`,
              `原文摘录：“${h.content}”`,
              ...(h.comments?.length
                ? [`既有批注：${h.comments.map((c) => c.content).join(' | ')}`]
                : []),
              `</readingspace-highlight>`,
            ].join('\n')
            saveRefPayload(refId, `摘录 · ${titleLabel}`, serialized)

            rows.push({
              name: h.content.slice(0, 46) + (h.content.length > 46 ? '…' : ''),
              description: `${h.sourceKind === 'marginnote' ? 'MN' : h.sourceKind === 'web' ? 'Web' : '书摘'} · ${titleLabel}`,
              icon: 'file',
              section: 'ReadingSpace 知识库',
              value: JSON.stringify({
                refId,
                label: `摘录 · ${titleLabel.slice(0, 16)}`,
                notePath: h.filePath,
              }),
            })
          }

          for (const qn of data.quickNotes.slice(0, 3)) {
            const refId = `qn:${qn.clientNoteId}`
            const serialized = `<readingspace-quicknote title="${qn.title}" path="${qn.notePath}">\n${qn.content}\n</readingspace-quicknote>`
            saveRefPayload(refId, `闪念 · ${qn.title}`, serialized)
            rows.push({
              name: qn.title,
              description: `思跃闪念 · ${qn.content.slice(0, 34)}`,
              icon: 'file',
              section: 'ReadingSpace 知识库',
              value: JSON.stringify({
                refId,
                label: `闪念 · ${qn.title.slice(0, 16)}`,
                notePath: qn.notePath,
              }),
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
        uiStore.openDrawer('highlights')
        if (reference.ref.startsWith('qn:')) uiStore.setActiveTab('quicknotes')
        return true
      },
      codec: {
        clipboardText: (ref: string) => readRefPayload(ref)?.label ?? `@[${ref}]`,
        serialize: async (ref: string) => {
          const cached = readRefPayload(ref)
          if (cached) return cached.text
          return `<readingspace-ref id="${ref}" />`
        },
      },
    }

    tctx.effect(() => inputTriggers.registerSource(source), 'dsh-readingspace: @ reference source')
  })

  // 5. Register Custom Tool Call Cards (`tool.call.toolview`) for `rs_*` tools
  const rsToolNames = [
    'rs_overview',
    'rs_search_highlights',
    'rs_read_note',
    'rs_save_insight',
    'rs_import_marginnote',
  ]
  for (const toolName of rsToolNames) {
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
                onOpenNote={(notePath) => uiStore.openNoteInReader(notePath)}
              />
            ),
          ),
        ),
      `dsh-readingspace: toolview ${toolName}`,
    )
  }
}
