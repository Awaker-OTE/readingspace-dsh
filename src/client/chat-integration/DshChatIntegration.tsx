import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type {
  AnnotationStyle,
  HighlightAnchorMeta,
  HighlightColor,
  MindMapNode,
  OptimizedHighlight,
} from '../../core/types.ts'
import { useI18n } from '../../i18n/store.ts'
import { rsApi } from '../api.ts'
import { FloatingMiniDock, FloatingPomodoroMiniWindow, ReadingSpaceNoticeBanner } from '../FloatingMiniDock.tsx'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import { SelectionToolbar, type RectLike } from '../reader/SelectionToolbar.tsx'
import { CrossSpaceTransferModal } from '../spaces/CrossSpaceTransferPopover.tsx'
import { uploadClientImageFile } from '../spaces/HighlightImageLightbox.tsx'
import {
  hexToRgba,
  resolveColorToken,
  resolveStyleLabel,
} from '../spaces/shared-styles.ts'
import type { ReadingSpaceUiStore } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'
import { MindMapWritebackModal } from './MindMapWritebackCard.tsx'

import {
  extractTurnsFromChatSnapshot,
  parseReplyToMindMapBranches,
  type ExtractedChatTurn,
} from './chat-snapshot-parser.ts'

export { extractTurnsFromChatSnapshot, parseReplyToMindMapBranches, type ExtractedChatTurn }

const CHAT_COLOR_HEX: Record<string, { bg: string; line: string }> = {
  yellow: { bg: 'rgba(234, 179, 8, 0.24)', line: '#D97706' },
  green: { bg: 'rgba(34, 197, 94, 0.21)', line: '#16A34A' },
  purple: { bg: 'rgba(139, 92, 246, 0.21)', line: '#7C3AED' },
  blue: { bg: 'rgba(59, 130, 246, 0.21)', line: '#2563EB' },
  red: { bg: 'rgba(239, 68, 68, 0.19)', line: '#DC2626' },
}

interface PaintedChatEntry {
  hl: OptimizedHighlight
  ranges: Range[]
  style: AnnotationStyle
  bg: string
  line: string
}

let activeChatPaintedRanges: PaintedChatEntry[] = []
const chatPaintListeners = new Set<() => void>()

function notifyChatPaintChanged(): void {
  for (const fn of chatPaintListeners) {
    try {
      fn()
    } catch {
      /* ignore */
    }
  }
}

function resolveChatColorTokens(rawColor: string | undefined): { bg: string; line: string } {
  const c = String(rawColor || 'yellow').toLowerCase()
  if (CHAT_COLOR_HEX[c]) return CHAT_COLOR_HEX[c]
  const m = c.match(/^c-(#[0-9a-f]{6})$/)
  if (m) {
    return { bg: hexToRgba(m[1], 0.22), line: m[1] }
  }
  return CHAT_COLOR_HEX.yellow
}

function buildNormalizedStreamMap(textNodes: Text[]): {
  norm: string
  map: Array<{ node: Text; offset: number }>
} {
  let norm = ''
  const map: Array<{ node: Text; offset: number }> = []
  let prevWasSpace = false
  for (const tn of textNodes) {
    const val = tn.nodeValue || ''
    for (let i = 0; i < val.length; i++) {
      const ch = val[i]
      if (/\s/.test(ch)) {
        if (!prevWasSpace && norm.length > 0) {
          norm += ' '
          map.push({ node: tn, offset: i })
          prevWasSpace = true
        }
      } else {
        norm += ch
        map.push({ node: tn, offset: i })
        prevWasSpace = false
      }
    }
  }
  return { norm, map }
}

function sliceCrossNodeRanges(
  textNodes: Text[],
  startNode: Text,
  startOffset: number,
  endNode: Text,
  endOffsetInclusive: number,
): Range[] {
  const out: Range[] = []
  const sIdx = textNodes.indexOf(startNode)
  const eIdx = textNodes.indexOf(endNode)
  if (sIdx < 0 || eIdx < 0 || sIdx > eIdx) return out

  for (let i = sIdx; i <= eIdx; i++) {
    const tn = textNodes[i]
    const len = (tn.nodeValue || '').length
    if (len === 0) continue
    const rStart = i === sIdx ? startOffset : 0
    const rEnd = i === eIdx ? Math.min(len, endOffsetInclusive + 1) : len
    if (rEnd <= rStart) continue
    try {
      const r = document.createRange()
      r.setStart(tn, rStart)
      r.setEnd(tn, rEnd)
      out.push(r)
    } catch {
      /* ignore detached range */
    }
  }
  return out
}

function buildWavyPath(x1: number, x2: number, y: number): string {
  const step = 4.2
  const amp = 1.65
  let d = `M ${x1.toFixed(1)} ${y.toFixed(1)}`
  let curX = x1
  let dir = 1
  while (curX < x2 - 0.5) {
    const nextX = Math.min(x2, curX + step)
    const midX = (curX + nextX) / 2
    const ctrlY = y + dir * amp * 1.65
    d += ` Q ${midX.toFixed(1)} ${ctrlY.toFixed(1)} ${nextX.toFixed(1)} ${y.toFixed(1)}`
    curX = nextX
    dir = -dir
  }
  return d
}

export function resolveChatSnapshotFromCordis(
  ctx: { get: (name: string) => unknown },
  sessionId?: string,
): unknown {
  if (!sessionId) return null
  try {
    const sessions = ctx.get('sessions') as
      | {
          binding?: (id: string) => unknown
          scope?: (id: string) => { get?: (k: string) => unknown }
        }
      | undefined

    // 1. DSH 0.2.2+ canonical UI conversation binding (`sessions.binding(id)` -> `uiConversation.binding(b).target('chat').getSnapshot()`)
    if (typeof sessions?.binding === 'function') {
      const binding = sessions.binding(sessionId)
      if (binding) {
        const uiConv = ctx.get('uiConversation') as
          | {
              binding?: (b: unknown) => {
                target?: (t: string) => { getSnapshot?: () => unknown; state?: { getSnapshot?: () => unknown } }
                chat?: { getSnapshot?: () => unknown }
              }
            }
          | undefined
        const convBound = uiConv?.binding?.(binding)
        const targetChat = convBound?.target?.('chat')
        const snapFromUiConv =
          targetChat?.getSnapshot?.() ??
          targetChat?.state?.getSnapshot?.() ??
          convBound?.chat?.getSnapshot?.()
        if (snapFromUiConv) return snapFromUiConv

        const uiSess = ctx.get('uiSession') as
          | {
              binding?: (b: unknown) => {
                chat?: { getSnapshot?: () => unknown; state?: { getSnapshot?: () => unknown } }
              }
            }
          | undefined
        const sessChat = uiSess?.binding?.(binding)?.chat
        const snapFromUiSess = sessChat?.getSnapshot?.() ?? sessChat?.state?.getSnapshot?.()
        if (snapFromUiSess) return snapFromUiSess
      }
    }

    // 2. Legacy Cordis scope fallback (`sessions.scope(id)`)
    const sScope = sessions?.scope?.(sessionId)
    const chatState =
      (sScope?.get?.('chat') as { state?: { getSnapshot?: () => unknown }; getSnapshot?: () => unknown } | undefined) ??
      ((ctx.get('conversation') as { chat?: { for?: (s: unknown) => { state?: { getSnapshot?: () => unknown } } } })
        ?.chat?.for?.(sScope))
    return chatState?.state?.getSnapshot?.() ?? (chatState as { getSnapshot?: () => unknown })?.getSnapshot?.() ?? null
  } catch {
    return null
  }
}

/**
 * Cross-TextNode Chat Highlight Engine:
 * Matches selections even when spanning `<code>`, `<strong>`, `<em>`, `<a>`, or list items,
 * and feeds a non-invasive fixed SVG geometry overlay for crisp highlights, underlines, and wavy lines!
 */
const CHAT_SCROLL_SELECTOR = '[data-conversation-scroll]'
const CHAT_EXCLUDED_SELECTOR = '.rs-root, [data-rs-ignore-anchor="true"], textarea, input, [contenteditable]:not([contenteditable="false"]), [data-composer], nav, header, aside'

function getChatBody(element: Element | null): Element | null {
  if (!element || element.closest(CHAT_EXCLUDED_SELECTOR)) return null
  return element.closest(CHAT_SCROLL_SELECTOR)
    ?? (!document.querySelector(CHAT_SCROLL_SELECTOR)
      ? element.closest('main, [class*="chat"], [class*="message"], [class*="markdown"], article')
      : null)
}

async function persistDomImageElement(imgEl: HTMLImageElement): Promise<string | null> {
  const src = (imgEl.currentSrc || imgEl.src || '').trim()
  if (!src) return null
  if (src.startsWith('.reading-space/')) return src
  if (src.includes('/readingspace/api/media?path=')) {
    try {
      const u = new URL(src, window.location.origin)
      const rel = u.searchParams.get('path')
      if (rel) return rel
    } catch {
      /* ignore */
    }
  }
  if (src.startsWith('data:image/')) {
    const res = await rsApi.uploadMediaAsset(src)
    return res.assetPath
  }
  if (imgEl.complete && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
    try {
      const maxDim = 1600
      let w = imgEl.naturalWidth
      let h = imgEl.naturalHeight
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h)
        w = Math.max(1, Math.round(w * ratio))
        h = Math.max(1, Math.round(h * ratio))
      }
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(imgEl, 0, 0, w, h)
        const dataUrl = canvas.toDataURL('image/png')
        const res = await rsApi.uploadMediaAsset(dataUrl, 'image/png')
        return res.assetPath
      }
    } catch {
      /* tainted canvas fallback below */
    }
  }
  try {
    const resp = await fetch(src)
    if (resp.ok) {
      const blob = await resp.blob()
      if (blob.type.startsWith('image/')) {
        const file = new File([blob], 'chat-image.png', { type: blob.type })
        return await uploadClientImageFile(file)
      }
    }
  } catch {
    /* ignore */
  }
  return /^https?:\/\//i.test(src) ? src : null
}

export function paintDshSessionCustomHighlights(highlights: OptimizedHighlight[]): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  // Clean up any legacy CSS.highlights entries so there is zero double-painting
  const cssObj = (window as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS
  if (cssObj?.highlights) {
    for (const k of Array.from(cssObj.highlights.keys())) {
      if (k.startsWith('rs-chat-')) cssObj.highlights.delete(k)
    }
  }

  const active = highlights.filter((h) => !h.deleted && h.content.trim().length >= 2)
  const paintedList: PaintedChatEntry[] = []

  if (active.length > 0) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!getChatBody(node.parentElement) || node.parentElement?.closest('script, style, button')) {
          return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      },
    })

    const textNodes: Text[] = []
    let cur = walker.nextNode()
    while (cur) {
      if ((cur.nodeValue || '').length > 0) textNodes.push(cur as Text)
      cur = walker.nextNode()
    }

    if (textNodes.length > 0) {
      const { norm, map } = buildNormalizedStreamMap(textNodes)
      for (const hl of active) {
        const normTarget = hl.content.replace(/\s+/g, ' ').trim()
        if (normTarget.length < 2) continue
        const hitIdx = norm.indexOf(normTarget)
        if (hitIdx < 0) continue
        const startAnchor = map[hitIdx]
        const endAnchor = map[hitIdx + normTarget.length - 1]
        if (!startAnchor || !endAnchor) continue

        const subRanges = sliceCrossNodeRanges(
          textNodes,
          startAnchor.node,
          startAnchor.offset,
          endAnchor.node,
          endAnchor.offset,
        )
        if (subRanges.length === 0) continue

        const styleKey: AnnotationStyle =
          hl.style === 'underline' || hl.style === 'wavy' ? hl.style : 'highlight'
        const tok = resolveChatColorTokens(hl.color)
        paintedList.push({
          hl,
          ranges: subRanges,
          style: styleKey,
          bg: tok.bg,
          line: tok.line,
        })
      }
    }
  }

  activeChatPaintedRanges = paintedList
  notifyChatPaintChanged()
}

function ChatHighlightSvgOverlay({ hidden }: { hidden: boolean }) {
  const [, setTick] = useState(0)

  useEffect(() => {
    let rafId = 0
    const schedule = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        setTick((t) => (t + 1) % 1000000)
      })
    }
    chatPaintListeners.add(schedule)
    window.addEventListener('resize', schedule, { passive: true })
    document.addEventListener('scroll', schedule, { capture: true, passive: true })
    return () => {
      chatPaintListeners.delete(schedule)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('scroll', schedule, true)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [])

  if (hidden || activeChatPaintedRanges.length === 0 || typeof window === 'undefined') return null
  const vw = window.innerWidth
  const vh = window.innerHeight

  const shapes: Array<{
    key: string
    style: AnnotationStyle
    bg: string
    line: string
    left: number
    top: number
    width: number
    height: number
  }> = []

  for (const entry of activeChatPaintedRanges) {
    const rawRects: DOMRect[] = []
    for (const r of entry.ranges) {
      try {
        for (const cr of Array.from(r.getClientRects())) {
          if (cr.width >= 1 && cr.height >= 4 && cr.bottom > 42 && cr.top < vh - 8 && cr.right > 0 && cr.left < vw) {
            rawRects.push(cr)
          }
        }
      } catch {
        /* ignore detached */
      }
    }
    // Merge adjacent inline fragments on the same visual line (`<code>` + text) so underlines & wavy paths stay continuous!
    rawRects.sort((a, b) => (Math.abs(a.top - b.top) > 5 ? a.top - b.top : a.left - b.left))
    const merged: Array<{ left: number; top: number; right: number; bottom: number }> = []
    for (const cr of rawRects) {
      const prev = merged[merged.length - 1]
      if (prev && Math.abs(cr.top - prev.top) <= 6 && cr.left <= prev.right + 6) {
        prev.left = Math.min(prev.left, cr.left)
        prev.top = Math.min(prev.top, cr.top)
        prev.right = Math.max(prev.right, cr.right)
        prev.bottom = Math.max(prev.bottom, cr.bottom)
      } else {
        merged.push({ left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom })
      }
    }
    merged.forEach((m, idx) => {
      shapes.push({
        key: `${entry.hl.id}:${idx}`,
        style: entry.style,
        bg: entry.bg,
        line: entry.line,
        left: m.left,
        top: m.top,
        width: Math.max(2, m.right - m.left),
        height: Math.max(6, m.bottom - m.top),
      })
    })
  }

  if (shapes.length === 0) return null

  return (
    <svg
      data-rs-ignore-anchor="true"
      aria-hidden="true"
      width={vw}
      height={vh}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 40,
      }}
    >
      {shapes.map((s) => {
        if (s.style === 'highlight') {
          return (
            <rect
              key={s.key}
              x={s.left - 1}
              y={s.top}
              width={s.width + 2}
              height={s.height}
              rx={3}
              fill={s.bg}
            />
          )
        }
        if (s.style === 'underline') {
          const y = s.top + s.height - 1
          return (
            <line
              key={s.key}
              x1={s.left}
              y1={y}
              x2={s.left + s.width}
              y2={y}
              stroke={s.line}
              strokeWidth={1.9}
              strokeLinecap="round"
            />
          )
        }
        const y = s.top + s.height - 0.5
        return (
          <path
            key={s.key}
            d={buildWavyPath(s.left, s.left + s.width, y)}
            fill="none"
            stroke={s.line}
            strokeWidth={1.65}
            strokeLinecap="round"
          />
        )
      })}
    </svg>
  )
}

/**
 * Assistant Turn Action Button injected into `conversation.chat.assistant-actions`.
 * Uses a `.rs-root` themed Portal popover so light/dark contrast & `ui.iconStyle` (`Lucide` vs `Emoji`)
 * match the main ReadingSpace workbench 100%, and strips injected UI nodes when extracting turn text!
 */
export function DshAssistantTurnClipButton({
  uiStore,
  inline = false,
  sessionId,
  messageId,
  turnNumber,
  getSnapshot,
  onOpenReaderWorkspace,
}: {
  uiStore: ReadingSpaceUiStore
  inline?: boolean
  sessionId?: string
  messageId?: string
  turnNumber?: number
  getSnapshot: () => unknown
  onOpenReaderWorkspace: () => void
}) {
  ensureRsThemeStyles()
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)

  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 })
  const [inlineBusy, setInlineBusy] = useState(false)
  const runningInline = useRef(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    if (!menuOpen || !wrapRef.current || typeof window === 'undefined') return
    const btnRect = wrapRef.current.getBoundingClientRect()
    const popW = popoverRef.current?.offsetWidth || 156
    const popH = popoverRef.current?.offsetHeight || 228
    const left = Math.max(10, Math.min(window.innerWidth - popW - 10, Math.round(btnRect.left)))
    const top =
      btnRect.top - popH - 8 >= 10
        ? Math.round(btnRect.top - popH - 8)
        : Math.max(10, Math.min(Math.round(btnRect.bottom + 8), window.innerHeight - popH - 10))
    setMenuPos({ left, top })
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return
      }
      setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const resolveDomTurnNumber = (): number | undefined => {
    if (typeof turnNumber === 'number' && Number.isFinite(turnNumber) && turnNumber > 0) {
      return turnNumber
    }
    const tailEl = wrapRef.current?.closest('[data-turn-tail]')
    const attr = tailEl?.getAttribute('data-turn-tail')
    if (attr) {
      const parsed = Number(attr)
      if (Number.isFinite(parsed) && parsed > 0) return parsed
    }
    return undefined
  }

  const resolveCurrentTurn = (): ExtractedChatTurn | null => {
    const turns = extractTurnsFromChatSnapshot(getSnapshot(), locale)
    if (turns.length === 0) return null
    const domTurn = resolveDomTurnNumber()
    if (typeof domTurn === 'number') {
      const byTurn = turns.find((t) => t.turnNumber === domTurn)
      if (byTurn) return byTurn
    }
    if (inline) return null
    if (messageId) {
      const hit = turns.find((t) => t.finalMessageId === messageId)
      if (hit) return hit
    }
    return turns[turns.length - 1]
  }

  /**
   * Clean DOM fallback extractor:
   * DSH's `TurnTailNodeView` renders inside a standalone `<div data-turn-tail="N">` footer row
   * whose only text is the timestamp (e.g. `11:20`). When inside `[data-turn-tail]`, walk preceding
   * sibling nodes in the virtualized chat list to collect the actual assistant answer prose,
   * and ALWAYS strip `[data-turn-tail]`, buttons, and bare clock timestamps!
   */
  const fallbackExtractDomTurnText = (): string => {
    if (!wrapRef.current) return ''
    const stripNoise = (root: HTMLElement): string => {
      const clone = root.cloneNode(true) as HTMLElement
      clone
        .querySelectorAll(
          '[data-turn-tail], .rs-root, [data-rs-ignore-anchor="true"], button, nav, footer, svg, script, style',
        )
        .forEach((el) => el.remove())
      return (clone.textContent || '')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(line))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    }

    const turnTailEl = wrapRef.current.closest('[data-turn-tail]') as HTMLElement | null
    if (turnTailEl) {
      // Walk up until we find the list item wrapper around this turn-tail row, then inspect preceding siblings
      let itemRow: HTMLElement | null = turnTailEl
      while (itemRow?.parentElement && itemRow.parentElement.children.length <= 1) {
        itemRow = itemRow.parentElement
      }
      const chunks: string[] = []
      let prev = itemRow?.previousElementSibling as HTMLElement | null
      let guard = 0
      while (prev && guard < 10) {
        guard++
        if (prev.querySelector('[data-turn-tail]')) break
        const cls = `${prev.className || ''} ${prev.getAttribute('data-role') || ''}`.toLowerCase()
        if (cls.includes('user')) break
        const prose = prev.querySelector('[class*="markdown"], article, [data-message-id]') as HTMLElement | null
        const text = stripNoise(prose ?? prev)
        if (text) chunks.unshift(text)
        if (prose && text.length >= 12) break
        prev = prev.previousElementSibling as HTMLElement | null
      }
      if (chunks.length > 0) return chunks.join('\n\n').trim()
      return ''
    }

    const article =
      wrapRef.current.closest('[data-message-id], article, [class*="message"]') ??
      wrapRef.current.parentElement?.parentElement
    if (!article) return ''
    return stripNoise(article as HTMLElement)
  }

  const handleClipTurn = async (includeQuestion: boolean) => {
    const domFallback = fallbackExtractDomTurnText()
    setMenuOpen(false)
    const turn = resolveCurrentTurn()
    const bodyMd = turn
      ? includeQuestion && turn.userText
        ? t('chat.integration.clipQuestionHeading', { question: turn.userText, answer: turn.assistantText })
        : turn.assistantText
      : domFallback

    if (!bodyMd.trim()) {
      uiStore.showToast(t('chat.integration.noTurnText'))
      return
    }

    const firstMeaningfulLine =
      (turn?.userText || bodyMd)
        .split('\n')
        .map((l) => l.replace(/[#>*_`~-]+/g, '').trim())
        .find((l) => l.length >= 2) || t('chat.integration.defaultClipName')
    const rawTitle = firstMeaningfulLine.slice(0, 32)
    const turnTag = turn?.turnNumber ?? 1
    const sourceUrl = sessionId ? `dsh://session/${sessionId}#turn=${turnTag}` : undefined

    const { archive } = await rsApi.createArchive({
      title: t('chat.integration.clipArchiveTitle', { title: rawTitle }),
      author: 'DeepSeek Conversation',
      itemType: 'article',
      sourceUrl,
      content: bodyMd,
      tags: [t('chat.panels.reply.tagDshChat'), t('chat.integration.tagDshClip')],
    })
    uiStore.bumpRefresh()
    uiStore.showToast(t('chat.integration.toastClipped', { title: archive.title }))
  }

  const handlePushTurnToSynapse = async () => {
    const domFallback = fallbackExtractDomTurnText()
    setMenuOpen(false)
    const turn = resolveCurrentTurn()
    const text = (turn?.assistantText || domFallback).trim()
    if (!text) return
    await rsApi.upsertSynapse({
      title: t('chat.integration.synapseExcerptTitle', { title: (turn?.userText || text).slice(0, 18) }),
      content: text.slice(0, 1200),
      sourceTitle: t('chat.integration.sourceDshChat'),
      selected: true,
    })
    uiStore.bumpRefresh()
    uiStore.revealSynapseSmart()
    uiStore.showToast(t('chat.panels.result.addedToStaging'))
  }

  const handleSpeakTurn = () => {
    const domFallback = fallbackExtractDomTurnText()
    setMenuOpen(false)
    const turn = resolveCurrentTurn()
    const text = (turn?.assistantText || domFallback).trim()
    if (!text) {
      uiStore.showToast(t('chat.integration.noSpeakText'))
      return
    }
    uiStore.playTrackNow({
      id: `dsh-turn:${sessionId || 'cur'}:${messageId || turn?.finalMessageId || turn?.turnNumber || Date.now()}`,
      title: t('chat.integration.speakTurnTitle', { title: (turn?.userText || text).slice(0, 18) }),
      sourceTitle: t('chat.integration.sourceDshChat'),
      text,
    })
  }

  const handleAutoGenerateTurnMindMap = async () => {
    const domFallback = fallbackExtractDomTurnText()
    setMenuOpen(false)
    const turn = resolveCurrentTurn()
    const bodyText = (
      turn
        ? turn.userText
          ? t('chat.integration.mindMapSourceQA', { question: turn.userText, answer: turn.assistantText })
          : turn.assistantText
        : domFallback
    ).trim()
    if (!bodyText) {
      uiStore.showToast(t('chat.integration.noMindMapText'))
      return
    }
    const shortTitle =
      (turn?.userText || bodyText)
        .split('\n')
        .map((l) => l.replace(/[#>*_`~-]+/g, '').trim())
        .find((l) => l.length >= 2)
        ?.slice(0, 22) || t('chat.integration.defaultMindMapShortTitle')
    uiStore.showToast(t('chat.integration.toastGeneratingMindMap'))
    try {
      const res = await rsApi.autoGenerateMindMap({
        sourceText: bodyText,
        scopeLabel: t('chat.integration.mindMapScope'),
        title: t('chat.integration.mindMapDocTitle', { title: shortTitle }),
        modelOverride: ui.mindMapModelOverride ?? null,
      })
      uiStore.bumpRefresh()
      uiStore.revealMindMapSmart(res.mindMap.id)
      if (inline && uiStore.getSnapshot().activeSpace === 'mind') uiStore.openMiniPanel('mind')
      uiStore.showToast(t('chat.integration.toastMindMapGenerated', { title: res.mindMap.title }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const collectDomTurnImageElements = (): HTMLImageElement[] => {
    if (!wrapRef.current) return []
    const imgs: HTMLImageElement[] = []
    const collectFrom = (container: Element) => {
      container.querySelectorAll('img').forEach((img) => {
        if (img.closest('.rs-root, [data-rs-ignore-anchor="true"], button, header, footer')) return
        const w = img.naturalWidth || img.width
        const h = img.naturalHeight || img.height
        if (w >= 64 && h >= 48 && !imgs.includes(img)) {
          imgs.push(img)
        }
      })
    }

    const turnTailEl = wrapRef.current.closest('[data-turn-tail]') as HTMLElement | null
    if (turnTailEl) {
      let itemRow: HTMLElement | null = turnTailEl
      while (itemRow?.parentElement && itemRow.parentElement.children.length <= 1) {
        itemRow = itemRow.parentElement
      }
      let prev = itemRow?.previousElementSibling as HTMLElement | null
      let guard = 0
      while (prev && guard < 10) {
        guard++
        if (prev.querySelector('[data-turn-tail]')) break
        const cls = `${prev.className || ''} ${prev.getAttribute('data-role') || ''}`.toLowerCase()
        if (cls.includes('user')) break
        collectFrom(prev)
        prev = prev.previousElementSibling as HTMLElement | null
      }
      return imgs
    }

    const article =
      wrapRef.current.closest('[data-message-id], article, [class*="message"]') ??
      wrapRef.current.parentElement?.parentElement
    if (article) collectFrom(article)
    return imgs
  }

  const handleApplyReplyToActiveMindMap = () => {
    const domFallback = fallbackExtractDomTurnText()
    setMenuOpen(false)
    const turn = resolveCurrentTurn()
    const replyText = (turn?.assistantText || domFallback).trim()
    if (!replyText) {
      uiStore.showToast(t('chat.integration.noParsableReply'))
      return
    }
    const branches = parseReplyToMindMapBranches(replyText)
    if (branches.length === 0) {
      uiStore.showToast(t('chat.integration.noMermaidOrOutline'))
      return
    }
    const shortTitle =
      (turn?.userText || replyText)
        .split('\n')
        .map((l) => l.replace(/[#>*_`~-]+/g, '').trim())
        .find((l) => l.length >= 2)
        ?.slice(0, 26) || t('chat.integration.defaultWritebackTitle')

    uiStore.openMindMapWritebackModal({
      id: `turn-wb-${Date.now()}`,
      title: shortTitle,
      targetMindMapId: ui.selectedMindMapId ?? undefined,
      targetNodeId: ui.focusedMindNodeId ?? undefined,
      defaultMode: 'append',
      root: {
        id: 'root',
        text: shortTitle,
        children: branches,
      },
      createdAt: Date.now(),
    })
  }

  const handleTransferTurnMediaAndText = async () => {
    const domFallback = fallbackExtractDomTurnText()
    const domImgs = collectDomTurnImageElements()
    setMenuOpen(false)
    const turn = resolveCurrentTurn()
    const replyText = (turn?.assistantText || domFallback).trim()
    const resolvedTurnNum = turn?.turnNumber ?? resolveDomTurnNumber()

    const matchingVisual = sessionId
      ? (ui.sessionVisualWidgets[sessionId] ?? []).find((w) =>
          resolvedTurnNum ? w.turn === resolvedTurnNum : true,
        )
      : undefined

    const storedImgs: string[] = []
    for (const imgEl of domImgs.slice(0, 6)) {
      const saved = await persistDomImageElement(imgEl)
      if (saved) storedImgs.push(saved)
    }

    if (!replyText && storedImgs.length === 0 && !matchingVisual) {
      uiStore.showToast(t('chat.integration.noTransferableContent'))
      return
    }

    const shortTitle =
      matchingVisual?.title ||
      (turn?.userText || replyText)
        .split('\n')
        .map((l) => l.replace(/[#>*_`~-]+/g, '').trim())
        .find((l) => l.length >= 2)
        ?.slice(0, 32) ||
      t('chat.integration.defaultTransferTitle')

    uiStore.openTransferModal(
      {
        title: shortTitle,
        content: replyText ? replyText.slice(0, 1200) : shortTitle,
        sourceTitle: resolvedTurnNum
          ? t('chat.integration.sourceDshChatTurn', { turn: resolvedTurnNum })
          : t('chat.integration.sourceDshChatPlain'),
        images: storedImgs.length > 0 ? storedImgs : undefined,
        widgetCode: matchingVisual?.widgetCode,
        widgetKind: matchingVisual?.kind,
        tags: [t('chat.panels.reply.tagDshChat')],
      },
      'mind',
    )
  }

  if (inline) {
    if (!resolveCurrentTurn()?.assistantText.trim()) return null
    const run = async (operation: () => void | Promise<void>) => {
      if (runningInline.current) return
      runningInline.current = true
      setInlineBusy(true)
      try {
        await operation()
      } catch (error) {
        uiStore.showToast(error instanceof Error ? error.message : String(error))
      } finally {
        runningInline.current = false
        setInlineBusy(false)
      }
    }
    return (
      <div className="rs-chat-prompt-choices" aria-label={t('chat.integration.inlineActionsAria')} aria-busy={inlineBusy}>
        {([
          ['clip-answer', t('chat.integration.actionClipAnswerOnly'), 'clip', () => handleClipTurn(false)],
          ['add-staging', t('nav.staging.addToBoard'), 'synapse', handlePushTurnToSynapse],
          ['gen-mind', t('chat.turnActions.generateMindMap'), 'mind', handleAutoGenerateTurnMindMap],
          ['speak-answer', t('chat.integration.actionSpeakAnswer'), 'volume', handleSpeakTurn],
        ] as const).map(([key, label, icon, operation]) => (
          <button key={key} type="button" className="rs-btn rs-btn-secondary" aria-label={label} title={label}
            disabled={inlineBusy} onClick={() => void run(operation)}>
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={icon} label={label} />
          </button>
        ))}
      </div>
    )
  }

  return (
    <div
      ref={wrapRef}
      data-rs-ignore-anchor="true"
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
    >
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-label={t('chat.integration.turnMenuAria')}
        title={t('chat.integration.turnMenuTitle')}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          height: 26,
          padding: '0 6px',
          borderRadius: 6,
          border: 'none',
          background: menuOpen ? 'rgba(128,128,145,0.16)' : 'transparent',
          color: 'inherit',
          opacity: menuOpen ? 1 : 0.75,
          cursor: 'pointer',
          fontSize: 11.5,
        }}
      >
        <RsBtnLabel
          mode={ui.buttonDisplayMode}
          iconStyle={ui.iconStyle}
          icon="reader"
          label="RS"
          size={14}
        />
      </button>

      {menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            className="rs-root rs-mini-panel-card"
            data-rs-skin={ui.uiSkin}
            data-rs-theme={ui.theme}
            data-rs-scheme={resolvedScheme}
            data-rs-ignore-anchor="true"
            style={{
              position: 'fixed',
              left: menuPos.left,
              top: menuPos.top,
              minWidth: 148,
              maxHeight: 'calc(100dvh - 20px)',
              overflowY: 'auto',
              padding: 5,
              borderRadius: 'var(--rs-radius-card, 10px)',
              background: 'var(--rs-surface, #FFFFFF)',
              color: 'var(--rs-ink-1, #1C1917)',
              border: '1px solid var(--rs-border-strong)',
              boxShadow: 'var(--rs-shadow-pop, 0 14px 36px rgba(0,0,0,0.22))',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              zIndex: 10350,
              fontSize: 12.5,
            }}
          >
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.integration.actionClipQA')}
              title={t('chat.integration.actionClipQATitle')}
              onClick={() => void handleClipTurn(true)}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="clip" label={t('chat.integration.actionClipQA')} size={13.5} />
            </button>
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.integration.actionClipAnswerOnly')}
              title={t('chat.integration.actionClipAnswerOnlyTitle')}
              onClick={() => void handleClipTurn(false)}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="fileText" label={t('chat.integration.actionClipAnswerOnly')} size={13.5} />
            </button>
            {sessionId && (
              <button
                type="button"
                className="rs-nav-item"
                aria-label={t('chat.integration.actionChatExport')}
                title={t('chat.integration.actionChatExportTitle')}
                onClick={() => {
                  setMenuOpen(false)
                  uiStore.openMultiTurnClipDrawer(sessionId)
                }}
                style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
              >
                <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="archive" label={t('chat.integration.actionChatExport')} size={13.5} />
              </button>
            )}
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.turnActions.generateMindMap')}
              title={t('chat.integration.actionGenMindTitle')}
              onClick={() => void handleAutoGenerateTurnMindMap()}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="mind" label={t('chat.turnActions.generateMindMap')} size={13.5} />
            </button>
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.integration.actionMindWriteback')}
              title={t('chat.integration.actionMindWritebackTitle')}
              onClick={() => handleApplyReplyToActiveMindMap()}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="gitMerge" label={t('chat.integration.actionMindWriteback')} size={13.5} />
            </button>
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.integration.actionTransferMedia')}
              title={t('chat.integration.actionTransferMediaTitle')}
              onClick={() => void handleTransferTurnMediaAndText()}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="crop" label={t('chat.integration.actionTransferMedia')} size={13.5} />
            </button>
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('nav.staging.addToBoard')}
              title={t('chat.integration.actionAddStagingTitle')}
              onClick={() => void handlePushTurnToSynapse()}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="synapse" label={t('nav.staging.addToBoard')} size={13.5} />
            </button>
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.integration.actionSpeakAnswer')}
              title={t('chat.integration.actionSpeakAnswerTitle')}
              onClick={handleSpeakTurn}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="volume" label={t('chat.integration.actionSpeakAnswer')} size={13.5} />
            </button>
            <div style={{ height: 1, background: 'var(--rs-border)', margin: '3px 4px' }} />
            <button
              type="button"
              className="rs-nav-item"
              aria-label={t('chat.integration.actionOpenSpace')}
              title={t('chat.integration.actionOpenSpaceTitle')}
              onClick={() => {
                setMenuOpen(false)
                onOpenReaderWorkspace()
              }}
              style={{ justifyContent: 'flex-start', padding: '6px 10px', fontSize: 12.5 }}
            >
              <RsBtnLabel mode="both" iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('chat.integration.actionOpenSpace')} size={13.5} />
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}

/**
 * Multi-Turn Selective Conversation Clipper Drawer (`MultiTurnClipModal`).
 */
function MultiTurnClipModal({
  uiStore,
  sessionId,
  getSnapshot,
  onOpenReader,
}: {
  uiStore: ReadingSpaceUiStore
  sessionId: string
  getSnapshot: (sid: string) => unknown
  onOpenReader: (archiveId: string) => void
}) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const turns = extractTurnsFromChatSnapshot(getSnapshot(sessionId), locale)
  const [selectedTurns, setSelectedTurns] = useState<number[]>(() => turns.map((turn) => turn.turnNumber))
  const [includeReasoning, setIncludeReasoning] = useState(false)
  const [includeTools, setIncludeTools] = useState(false)
  const titleTouchedRef = useRef(false)
  const [customTitle, setCustomTitle] = useState(
    () => t('chat.integration.multiTitlePrefix', { title: (turns[0]?.userText || t('chat.integration.multiDefaultSeed')).slice(0, 22) }),
  )
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (turns.length > 0 && selectedTurns.length === 0) {
      setSelectedTurns(turns.map((turn) => turn.turnNumber))
      if (turns[0]?.userText && !titleTouchedRef.current) {
        setCustomTitle(t('chat.integration.multiTitlePrefix', { title: turns[0].userText.slice(0, 22) }))
      }
    }
  }, [turns.length, sessionId])

  const toggleTurn = (num: number) => {
    setSelectedTurns((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num].sort((a, b) => a - b),
    )
  }

  const handleSaveBundle = async () => {
    const chosen = turns.filter((turn) => selectedTurns.includes(turn.turnNumber))
    if (chosen.length === 0) return
    setSaving(true)
    try {
      const sections = chosen.map((turn) => {
        const parts = [
          t('chat.integration.multiTurnQuestion', {
            turn: turn.turnNumber,
            question: turn.userText || t('chat.integration.multiEmpty'),
          }),
        ]
        if (includeReasoning && turn.reasoningText) {
          parts.push(`> **${t('chat.integration.multiReasoningHeading')}**\n> ${turn.reasoningText.replace(/\n/g, '\n> ')}`)
        }
        if (includeTools && turn.toolSummaryText) {
          parts.push(`> **${t('chat.integration.multiToolsHeading')}**\n> ${turn.toolSummaryText.replace(/\n/g, '\n> ')}`)
        }
        parts.push(
          t('chat.integration.multiAnswerHeading', {
            answer: turn.assistantText || t('chat.integration.multiEmpty'),
          }),
        )
        return parts.join('\n\n')
      })

      const { archive } = await rsApi.createArchive({
        title: customTitle.trim() || t('chat.integration.multiFallbackArchiveTitle'),
        author: 'DeepSeek Session',
        itemType: 'book',
        sourceUrl: `dsh://session/${sessionId}#turn=${chosen[0].turnNumber}`,
        content: sections.join('\n\n---\n\n'),
        tags: [t('chat.panels.reply.tagDshChat'), t('chat.integration.tagDshMultiClip')],
      })
      uiStore.closeMultiTurnClipDrawer()
      uiStore.bumpRefresh()
      uiStore.showToast(t('chat.integration.toastMultiSaved', { count: chosen.length, title: archive.title }))
      onOpenReader(archive.id)
    } finally {
      setSaving(false)
    }
  }

  const handleSpeakSelectedTurns = () => {
    const chosen = turns.filter((turn) => selectedTurns.includes(turn.turnNumber))
    if (chosen.length === 0) return
    const combinedText = chosen
      .map((turn) =>
        t('chat.integration.multiSpeakTurn', {
          turn: turn.turnNumber,
          question: turn.userText,
          answer: turn.assistantText,
        }),
      )
      .join('\n\n')
    uiStore.closeMultiTurnClipDrawer()
    uiStore.playTrackNow({
      id: `dsh-multi:${sessionId}:${Date.now()}`,
      title: t('chat.integration.multiSpeakTrackTitle', {
        title: customTitle.trim() || t('chat.integration.multiSpeakFallbackTitle'),
        count: chosen.length,
      }),
      sourceTitle: t('chat.integration.multiSpeakSourceTitle'),
      text: combinedText,
    })
  }

  return (
    <div
      data-rs-ignore-anchor="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10300,
        background: 'rgba(0,0,0,0.44)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={() => uiStore.closeMultiTurnClipDrawer()}
    >
      <div
        className="rs-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(580px, 94vw)',
          maxHeight: '82vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxShadow: 'var(--rs-shadow-pop)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 650, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <RsIcon name="archive" mode={ui.iconStyle} size={15.5} />
            <span>{t('chat.integration.actionChatExport')}</span>
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label={t('chat.writeback.closeWindowAria')}
            title={t('chat.writeback.closeWindowAria')}
            onClick={() => uiStore.closeMultiTurnClipDrawer()}
            style={{ padding: '4px 7px' }}
          >
            <RsIcon name="close" mode={ui.iconStyle} size={14} />
          </button>
        </div>

        <input
          type="text"
          className="rs-input"
          value={customTitle}
          onChange={(e) => {
            titleTouchedRef.current = true
            setCustomTitle(e.target.value)
          }}
          placeholder={t('chat.integration.multiTitlePlaceholder')}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--rs-ink-2)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeReasoning}
              onChange={(e) => setIncludeReasoning(e.target.checked)}
              style={{ accentColor: 'var(--rs-accent)' }}
            />
            <span>{t('chat.integration.multiIncludeReasoning')}</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--rs-ink-2)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeTools}
              onChange={(e) => setIncludeTools(e.target.checked)}
              style={{ accentColor: 'var(--rs-accent)' }}
            />
            <span>{t('chat.integration.multiIncludeTools')}</span>
          </label>
        </div>

        <div
          className="rs-scroll"
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
            maxHeight: 340,
          }}
        >
          {turns.map((turn) => {
            const checked = selectedTurns.includes(turn.turnNumber)
            return (
              <label
                key={turn.turnNumber}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '9px 11px',
                  borderRadius: 8,
                  border: checked ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                  background: checked ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTurn(turn.turnNumber)}
                  style={{ marginTop: 3, accentColor: 'var(--rs-accent)' }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, color: 'var(--rs-ink-1)', marginBottom: 3 }}>
                    {t('chat.integration.multiTurnRowTitle', {
                      turn: turn.turnNumber,
                      question: turn.userText.slice(0, 64) || t('chat.integration.multiNoQuestion'),
                    })}
                  </div>
                  <div
                    style={{
                      color: 'var(--rs-ink-2)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {turn.assistantText.slice(0, 96)}
                  </div>
                </div>
              </label>
            )
          })}
          {turns.length === 0 && (
            <div style={{ color: 'var(--rs-ink-3)', fontSize: 12.5, padding: 14 }}>
              {t('chat.integration.multiNoTurns')}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            disabled={selectedTurns.length === 0}
            aria-label={t('chat.integration.multiSpeakSelectedAria', { count: selectedTurns.length })}
            title={t('chat.integration.multiSpeakSelectedLabel', { count: selectedTurns.length })}
            onClick={handleSpeakSelectedTurns}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="volume"
              label={t('chat.integration.multiSpeakSelectedLabel', { count: selectedTurns.length })}
              size={12.5}
            />
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('common.action.cancel')}
              title={t('common.action.cancel')}
              onClick={() => uiStore.closeMultiTurnClipDrawer()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={saving || selectedTurns.length === 0}
              aria-label={saving ? t('chat.integration.multiPackingAria') : t('chat.integration.multiSaveSelectedAria', { count: selectedTurns.length })}
              title={saving ? t('chat.integration.multiPackingLabel') : t('chat.integration.multiSaveSelectedLabel', { count: selectedTurns.length })}
              onClick={() => void handleSaveBundle()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="save"
                label={saving ? t('chat.integration.multiPackingLabel') : t('chat.integration.multiSaveSelectedLabel', { count: selectedTurns.length })}
                size={12.5}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Global Companion Floating Host mounted once on `document.body`:
 * - Paints Three-State `CSS.highlights` on the active DSH chat session
 * - Supports clicking existing chat highlights to edit/recolor/restyle/comment/delete in-place!
 * - Shows `SelectionToolbar` in DSH Chat with automatic collision avoidance against DSH's native bar!
 * - Renders `FloatingMiniDock` & out-of-flow Toast when ReadingSpace Workbench is not mounted on screen!
 */
export function GlobalChatCompanionHost({
  uiStore,
  getActiveSessionId,
  isWorkbenchMountedOnScreen,
  getChatSnapshot,
  onPromoteToFullWorkspace,
  onInsertReference,
}: {
  uiStore: ReadingSpaceUiStore
  getActiveSessionId: () => string | undefined
  isWorkbenchMountedOnScreen: () => boolean
  getChatSnapshot: (sessionId: string) => unknown
  onPromoteToFullWorkspace: (space: 'reader' | 'mind' | 'synapse' | 'audio' | 'home') => void
  onInsertReference: (item: { id: string; label: string; serializedBlock: string }, plain?: boolean) => void
}) {
  ensureRsThemeStyles()
  const { t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const resolvedScheme = useResolvedColorScheme(ui.colorMode)

  const [chatSelection, setChatSelection] = useState<{
    mode: 'create' | 'edit'
    rect: RectLike
    selectedText: string
    context: string
    sessionId: string
    meta: HighlightAnchorMeta
    existingHighlight?: OptimizedHighlight
  } | null>(null)

  const [, setLayoutVisibilityTick] = useState(0)

  const refreshChatHighlights = useCallback(async () => {
    const sid = getActiveSessionId()
    if (!sid) return
    try {
      const res = await rsApi.listHighlights({ filePath: `dsh-session://${sid}`, limit: 120 })
      paintDshSessionCustomHighlights(res.highlights)
    } catch {
      /* ignore */
    }
  }, [getActiveSessionId])

  useEffect(() => {
    void refreshChatHighlights()
  }, [refreshChatHighlights, ui.refreshTick])

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | null = null
    const bump = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        setLayoutVisibilityTick((t) => (t + 1) % 100000)
        void refreshChatHighlights()
      }, 60)
    }
    const mo = new MutationObserver(bump)
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'data-state'],
    })
    window.addEventListener('resize', bump)
    return () => {
      if (timer) clearTimeout(timer)
      mo.disconnect()
      window.removeEventListener('resize', bump)
    }
  }, [refreshChatHighlights])

  useEffect(() => {
    if (typeof document === 'undefined') return
    let pendingSelection: ReturnType<typeof setTimeout> | undefined
    const inToolbar = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest('[data-rs-selection-toolbar]'))
    const dismiss = () => {
      clearTimeout(pendingSelection)
      setChatSelection(null)
    }
    const outside = (event: PointerEvent) => { if (!inToolbar(event.target)) dismiss() }
    const onFocus = (event: FocusEvent) => {
      if (!inToolbar(event.target) && event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) dismiss()
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss() }
    const onScroll = (event: Event) => {
      if (inToolbar(event.target) || inToolbar(document.activeElement)) return
      setChatSelection((previous) => (previous ? null : previous))
    }
    const onSelection = () => {
      if (!inToolbar(document.activeElement) && window.getSelection()?.isCollapsed) {
        setChatSelection((previous) => previous?.mode === 'create' ? null : previous)
      }
    }
    const onMouseUp = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null
      if (!target || target.closest(CHAT_EXCLUDED_SELECTOR)) {
        return
      }
      const clickX = ev.clientX
      const clickY = ev.clientY

      clearTimeout(pendingSelection)
      pendingSelection = setTimeout(() => {
        const sel = window.getSelection()
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          // Check if user clicked an existing painted chat highlight inside DSH Chat!
          const inChatClick = getChatBody(target)
          if (inChatClick && activeChatPaintedRanges.length > 0) {
            for (const entry of activeChatPaintedRanges) {
              const rects = entry.ranges.flatMap((r) => Array.from(r.getClientRects()))
              const hitRect = rects.find(
                (r) =>
                  clickX >= r.left - 3 &&
                  clickX <= r.right + 3 &&
                  clickY >= r.top - 3 &&
                  clickY <= r.bottom + 4,
              )
              if (hitRect) {
                const sid = getActiveSessionId() || 'current'
                setChatSelection({
                  mode: 'edit',
                  rect: hitRect,
                  selectedText: entry.hl.content,
                  context: entry.hl.content,
                  sessionId: sid,
                  meta: entry.hl.meta ?? { type: 'dsh-chat', exact: entry.hl.content, sessionId: sid },
                  existingHighlight: entry.hl,
                })
                return
              }
            }
          }
          setChatSelection(null)
          return
        }
        const range = sel.getRangeAt(0)
        const anc = range.commonAncestorContainer
        const ancEl = anc.nodeType === Node.ELEMENT_NODE ? anc as Element : anc.parentElement
        if (!ancEl || !getChatBody(ancEl)
          || !getChatBody(range.startContainer.parentElement)
          || !getChatBody(range.endContainer.parentElement)) {
          setChatSelection(null)
          return
        }

        const text = range.toString().trim()
        if (text.length < 2) {
          setChatSelection(null)
          return
        }
        const sid = getActiveSessionId() || 'current'
        const blockContext = (ancEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 360)
        const meta: HighlightAnchorMeta = {
          type: 'dsh-chat',
          exact: text,
          sessionId: sid,
        }
        setChatSelection({
          mode: 'create',
          rect: range.getBoundingClientRect(),
          selectedText: text,
          context: blockContext,
          sessionId: sid,
          meta,
        })
        uiStore.notifySelectionChangedForPinnedQuery({
          selectedText: text,
          context: blockContext,
          bookTitle: t('chat.integration.sourceDshChat'),
          filePath: `dsh-session://${sid}`,
          sourceUrl: `dsh://session/${sid}`,
          sourceKind: 'dsh',
          meta,
        })
      }, 24)
    }

    document.addEventListener('mouseup', onMouseUp)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('keydown', onKey)
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    document.addEventListener('selectionchange', onSelection)
    return () => {
      clearTimeout(pendingSelection)
      document.removeEventListener('mouseup', onMouseUp)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('selectionchange', onSelection)
    }
  }, [getActiveSessionId, uiStore, t])

  const reloadOverviewNoop = async () => {
    uiStore.bumpRefresh()
  }

  const workbenchMounted = isWorkbenchMountedOnScreen()
  const chatSessionId = getActiveSessionId()
  useEffect(() => { setChatSelection(null) }, [chatSessionId, workbenchMounted])

  // Hover floating action for inline images inside DSH Chat bubbles
  const [hoveredChatImg, setHoveredChatImg] = useState<{
    el: HTMLImageElement
    left: number
    top: number
  } | null>(null)

  useEffect(() => {
    if (workbenchMounted || typeof document === 'undefined' || typeof window === 'undefined') {
      setHoveredChatImg(null)
      return
    }
    let hideTimer = 0
    const onMove = (e: MouseEvent) => {
      const target = e.target as Element | null
      if (!target) return
      if (target.closest('[data-rs-chat-img-action="true"]')) {
        window.clearTimeout(hideTimer)
        return
      }
      const img = target.closest('img') as HTMLImageElement | null
      if (img && getChatBody(img) && !img.closest('button, header, footer, .rs-root')) {
        const rect = img.getBoundingClientRect()
        if (rect.width >= 88 && rect.height >= 64 && rect.top >= 36 && rect.bottom <= window.innerHeight - 10) {
          window.clearTimeout(hideTimer)
          const left = Math.max(8, Math.min(window.innerWidth - 110, Math.round(rect.right - 92)))
          const top = Math.max(40, Math.round(rect.top + 8))
          setHoveredChatImg((prev) =>
            prev?.el === img && prev.left === left && prev.top === top ? prev : { el: img, left, top },
          )
          return
        }
      }
      window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => setHoveredChatImg(null), 180)
    }
    const onScroll = () => setHoveredChatImg(null)
    document.addEventListener('mousemove', onMove, { passive: true })
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      window.clearTimeout(hideTimer)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [workbenchMounted])

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="rs-root"
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={resolvedScheme}
      style={{ background: 'transparent' }}
    >
      {/* Crisp Cross-Node SVG Highlight / Underline / Wavy Overlay for DSH Chat */}
      <ChatHighlightSvgOverlay hidden={workbenchMounted} />

      {/* Floating Selection Toolbar for DSH Chat Bubbles — Create & Edit Modes + Dodges Native Selection Bar! */}
      {chatSelection && !workbenchMounted && (
        <SelectionToolbar
          uiStore={uiStore}
          mode={chatSelection.mode}
          existingHighlight={chatSelection.existingHighlight}
          preferPlacement="below"
          avoidNativeSelectionBar
          anchorRect={chatSelection.rect}
          selectedText={chatSelection.selectedText}
          onClose={() => setChatSelection(null)}
          onCreateHighlight={async (color: HighlightColor, style: AnnotationStyle) => {
            const token = resolveColorToken(color)
            await rsApi.upsertHighlight({
              filePath: `dsh-session://${chatSelection.sessionId}`,
              sourceTitle: t('chat.integration.sourceDshExcerpt'),
              sourceUrl: `dsh://session/${chatSelection.sessionId}`,
              sourceKind: 'dsh',
              cardTitle: chatSelection.selectedText.slice(0, 28),
              content: chatSelection.selectedText,
              color,
              style,
              meta: chatSelection.meta,
              tags: [t('chat.panels.reply.tagDshChat'), token.label],
            })
            window.getSelection()?.removeAllRanges()
            setChatSelection(null)
            uiStore.bumpRefresh()
            await refreshChatHighlights()
            uiStore.showToast(t('chat.integration.toastHighlightCreated', { style: resolveStyleLabel(style) }))
          }}
          onUpdateHighlight={async (hl, patch) => {
            if (patch.comment) {
              await rsApi.addComment(hl.id, patch.comment, 'manual')
            }
            if (patch.color || patch.style) {
              await rsApi.upsertHighlight({
                id: hl.id,
                filePath: hl.filePath,
                sourceTitle: hl.sourceTitle,
                sourceUrl: hl.sourceUrl,
                sourceKind: hl.sourceKind,
                cardTitle: hl.cardTitle,
                content: hl.content,
                color: patch.color ?? hl.color,
                style: patch.style ?? hl.style,
                meta: hl.meta,
                tags: hl.tags,
              })
            }
            setChatSelection(null)
            uiStore.bumpRefresh()
            await refreshChatHighlights()
            uiStore.showToast(t('chat.integration.toastHighlightUpdated'))
          }}
          onDeleteHighlight={async (hl) => {
            await rsApi.deleteHighlight(hl.id)
            setChatSelection(null)
            uiStore.bumpRefresh()
            await refreshChatHighlights()
            uiStore.showToast(t('chat.integration.toastHighlightDeleted'))
          }}
          onQuickQuery={(preset) => {
            uiStore.openQuickQuery({
              selectedText: chatSelection.selectedText,
              context: chatSelection.context,
              bookTitle: t('chat.integration.sourceDshChat'),
              filePath: `dsh-session://${chatSelection.sessionId}`,
              sourceUrl: `dsh://session/${chatSelection.sessionId}`,
              sourceKind: 'dsh',
              meta: chatSelection.meta,
              templateId: preset?.templateId,
              preferredEngine: preset?.engine,
            })
            setChatSelection(null)
          }}
          onAttachMindMap={async () => {
            const created = await rsApi.upsertHighlight({
              filePath: `dsh-session://${chatSelection.sessionId}`,
              sourceTitle: t('chat.integration.sourceDshExcerpt'),
              sourceUrl: `dsh://session/${chatSelection.sessionId}`,
              sourceKind: 'dsh',
              cardTitle: chatSelection.selectedText.slice(0, 28),
              content: chatSelection.selectedText,
              color: 'yellow',
              style: 'highlight',
              meta: chatSelection.meta,
            })
            const selMind = ui.activeMindSelection
            const attached = await rsApi.attachHighlightToMindMap(
              created.highlight.id,
              selMind?.mindMapId,
              selMind?.nodeId,
            )
            window.getSelection()?.removeAllRanges()
            setChatSelection(null)
            uiStore.bumpRefresh()
            uiStore.revealMindMapSmart(attached.mindMap.id, attached.nodeId)
            uiStore.notifyMindMapMutated(attached.mindMap.id, attached.nodeId)
            uiStore.showToast(
              attached.alreadyAttached
                ? t('chat.integration.toastMindAlreadyAttached')
                : t('chat.integration.toastMindAttached', { title: attached.mindMap.title }),
            )
          }}
          onClipSelection={async (text) => {
            const firstLine =
              text
                .split('\n')
                .map((l) => l.replace(/[#>*_`~-]+/g, '').trim())
                .find((l) => l.length >= 2) || t('chat.integration.defaultSelectionTitle')
            const { archive } = await rsApi.createArchive({
              title: t('chat.integration.clipArchiveTitle', { title: firstLine.slice(0, 28) }),
              author: 'DeepSeek Conversation',
              itemType: 'article',
              sourceUrl: `dsh://session/${chatSelection.sessionId}`,
              content: text,
              tags: [t('chat.panels.reply.tagDshChat'), t('chat.integration.tagDshSelectionClip')],
            })
            window.getSelection()?.removeAllRanges()
            setChatSelection(null)
            uiStore.bumpRefresh()
            uiStore.showToast(t('chat.integration.toastClipped', { title: archive.title }))
          }}
          onAddToSynapse={async (text) => {
            const cleanText = text
              .replace(/<\/?readingspace-(?:card|note|notes-bundle|synapse-bundle|mindmap(?:-subtree)?)\b[^>]*>/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim()
            await rsApi.upsertSynapse({
              title: t('chat.integration.synapseExcerptTitle', { title: (cleanText || text).slice(0, 18) }),
              content: t('chat.integration.synapseQuoteWrap', { text: cleanText || text }),
              sourceTitle: t('chat.integration.sourceDshChat'),
              selected: true,
            })
            window.getSelection()?.removeAllRanges()
            setChatSelection(null)
            uiStore.bumpRefresh()
            uiStore.revealSynapseSmart()
            uiStore.showToast(t('chat.panels.result.addedToStaging'))
          }}
          onSpeakText={(text) => {
            uiStore.playTrackNow({
              id: `chat-sel:${Date.now()}`,
              title: t('chat.integration.speakSelectionTitle', { title: text.slice(0, 16) }),
              sourceTitle: t('chat.integration.sourceDshChat'),
              text,
            })
            setChatSelection(null)
          }}
          onInsertReference={(text) => {
            const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('chat.defaults.aiPrompts.quoteFollowUpPrefix')
            const suffix = rawPrefix ? `\n\n${rawPrefix}` : '\n\n'
            onInsertReference(
              {
                id: `chat-quote:${Date.now()}`,
                label: t('chat.integration.quoteFollowUpLabel', { title: text.slice(0, 12) }),
                serializedBlock: `> ${text.replace(/\n/g, '\n> ')}${suffix}`,
              },
              true,
            )
            setChatSelection(null)
          }}
        />
      )}

      {/* Standalone Draggable Floating Pomodoro Mini Clock (#13 Item 2) */}
      <FloatingPomodoroMiniWindow uiStore={uiStore} />
      <ReadingSpaceNoticeBanner uiStore={uiStore} openWorkspace={() => {
        if (!workbenchMounted) onPromoteToFullWorkspace('home')
      }} />

      {/* Collapsible Mini-Dock when chatting in DSH without ReadingSpace Workbench open */}
      {!workbenchMounted && (
        <FloatingMiniDock
          uiStore={uiStore}
          insideWorkbench={false}
          onReloadOverview={reloadOverviewNoop}
          onPromoteToFullWorkspace={(sp) => onPromoteToFullWorkspace(sp as 'reader' | 'mind' | 'synapse' | 'audio' | 'home')}
          onInsertToComposer={onInsertReference}
        />
      )}

      {/* Out-of-flow Bottom-Right Floating Toast when acting inside DSH Chat */}
      {!workbenchMounted && ui.toastMessage && (
        <div
          className="rs-toast-floating"
          data-rs-ignore-anchor="true"
          onClick={() => uiStore.dismissToast()}
          style={{
            position: 'fixed',
            right: 20,
            bottom: 22,
            zIndex: 10500,
            maxWidth: 'min(420px, calc(100vw - 36px))',
            padding: '9px 14px',
            borderRadius: 'var(--rs-radius-card, 10px)',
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
          <span style={{ lineHeight: 1.45 }}>{ui.toastMessage}</span>
        </div>
      )}

      {/* Interactive Reading Todo Due-Reminder Toast (Works across Chat, Companion & Fullscreen!) */}
      {ui.dueReminderTodo && (
        <div
          data-rs-ignore-anchor="true"
          style={{
            position: 'fixed',
            right: 20,
            bottom: 68,
            zIndex: 10600,
            width: 'min(360px, calc(100vw - 36px))',
            padding: '13px 15px',
            borderRadius: 'var(--rs-radius-card, 12px)',
            background: 'var(--rs-surface)',
            border: '1.5px solid var(--rs-accent)',
            boxShadow: 'var(--rs-shadow-pop, 0 18px 42px rgba(0,0,0,0.24))',
            color: 'var(--rs-ink-1)',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 650, fontSize: 13 }}>
              <span style={{ color: 'var(--rs-accent)', display: 'inline-flex' }}>
                <RsIcon name="bell" mode={ui.iconStyle} size={14} />
              </span>
              <span>{t('chat.integration.dueReminderTitle')}</span>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('chat.integration.closeDueReminderAria')}
              title={t('chat.integration.closeDueReminderTitle')}
              onClick={() => uiStore.setDueReminderTodo(null)}
              style={{ padding: '2px 5px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{ui.dueReminderTodo.title}</div>
          {ui.dueReminderTodo.content && ui.dueReminderTodo.content !== ui.dueReminderTodo.title && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
              {ui.dueReminderTodo.content.slice(0, 110)}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={t('chat.integration.completeTodoAria')}
              title={t('chat.integration.completeTodoTitle')}
              style={{ padding: '5px 10px', fontSize: 11.5 }}
              onClick={async () => {
                const target = ui.dueReminderTodo
                uiStore.setDueReminderTodo(null)
                if (!target) return
                await rsApi.toggleTodo(target.clientNoteId, target.dueAt)
                uiStore.bumpRefresh()
                uiStore.showToast(t('chat.integration.toastTodoCompleted'))
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('common.action.done')} size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('chat.integration.snoozeAria')}
              title={t('chat.integration.snoozeTitle')}
              style={{ padding: '5px 9px', fontSize: 11.5 }}
              onClick={async () => {
                const target = ui.dueReminderTodo
                uiStore.setDueReminderTodo(null)
                if (!target) return
                const snoozeUntil = Date.now() + 15 * 60 * 1000
                await rsApi.upsertQuickNote({
                  clientNoteId: target.clientNoteId,
                  kind: 'todo',
                  completed: false,
                  linkedArchiveId: target.linkedArchiveId,
                  linkedHighlightId: target.linkedHighlightId,
                  dueAt: snoozeUntil,
                  remindedAt: null,
                  recurrence: target.recurrence,
                  priority: target.priority,
                  externalTaskId: target.externalTaskId,
                  externalTaskUrl: target.externalTaskUrl,
                  title: target.title,
                  content: target.content,
                  tags: target.tags,
                })
                uiStore.bumpRefresh()
                uiStore.showToast(t('chat.integration.toastSnoozed'))
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label={t('chat.integration.snoozeLabel')} size={11.5} />
            </button>
            {ui.dueReminderTodo.linkedArchiveId && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={t('chat.integration.goReadAria')}
                title={t('chat.integration.goReadTitle')}
                style={{ padding: '5px 9px', fontSize: 11.5 }}
                onClick={() => {
                  const arcId = ui.dueReminderTodo?.linkedArchiveId
                  uiStore.setDueReminderTodo(null)
                  if (arcId) {
                    uiStore.navigateToReader(arcId)
                    onPromoteToFullWorkspace('reader')
                  }
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('chat.integration.goReadLabel')} size={11.5} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-Turn Conversation Clipper Modal */}
      {ui.multiTurnClipSessionId && (
        <MultiTurnClipModal
          uiStore={uiStore}
          sessionId={ui.multiTurnClipSessionId}
          getSnapshot={getChatSnapshot}
          onOpenReader={(archiveId) => {
            uiStore.navigateToReader(archiveId)
            onPromoteToFullWorkspace('reader')
          }}
        />
      )}

      {/* Hover Quick-Transfer Pill on Inline Chat Images */}
      {hoveredChatImg && !workbenchMounted && (
        <button
          type="button"
          data-rs-chat-img-action="true"
          data-rs-ignore-anchor="true"
          className="rs-btn rs-btn-secondary"
          aria-label={t('chat.integration.transferImgAria')}
          title={t('chat.integration.transferImgTitle')}
          onClick={async () => {
            const targetImg = hoveredChatImg.el
            setHoveredChatImg(null)
            const stored = await persistDomImageElement(targetImg)
            if (!stored) {
              uiStore.showToast(t('chat.integration.toastImgExtractFailed'))
              return
            }
            const altLabel = (targetImg.alt || '').trim() || t('chat.integration.defaultChatImgAlt')
            uiStore.openTransferModal(
              {
                title: altLabel.slice(0, 36),
                content: altLabel,
                sourceTitle: t('chat.integration.sourceDshImg'),
                images: [stored],
                tags: [t('chat.panels.reply.tagDshChat'), t('chat.integration.tagChatImg')],
              },
              'mind',
            )
          }}
          style={{
            position: 'fixed',
            left: hoveredChatImg.left,
            top: hoveredChatImg.top,
            zIndex: 10320,
            padding: '4px 9px',
            fontSize: 11.5,
            background: 'var(--rs-surface)',
            border: '1px solid var(--rs-border-strong)',
            boxShadow: 'var(--rs-shadow-pop)',
          }}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('chat.integration.transferImgLabel')} size={11.5} />
        </button>
      )}

      {!workbenchMounted && <CrossSpaceTransferModal uiStore={uiStore} />}
      <MindMapWritebackModal
        uiStore={uiStore}
        proposal={ui.mindMapWritebackModal}
        onClose={() => uiStore.closeMindMapWritebackModal()}
      />
    </div>,
    document.body,
  )
}
