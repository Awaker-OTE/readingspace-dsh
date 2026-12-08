import type { MindMapNode } from '../../core/types.ts'
import { translate, type ResolvedLocaleId } from '../../i18n/engine.ts'
import { getResolvedLocale } from '../../i18n/store.ts'

export interface ExtractedChatTurn {
  turnNumber: number
  userText: string
  assistantText: string
  reasoningText: string
  toolSummaryText: string
  finalMessageId?: string
}

function extractTextFromContentArray(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const seg of content) {
    if (typeof seg === 'string') {
      if (seg.trim()) parts.push(seg.trim())
      continue
    }
    if (!seg || typeof seg !== 'object') continue
    const rec = seg as Record<string, unknown>
    const kind = String(rec.type || rec.kind || '')
    if (kind === 'image' || kind === 'tool_result') continue
    const txt =
      typeof rec.text === 'string'
        ? rec.text
        : typeof rec.content === 'string'
          ? rec.content
          : ''
    if (txt.trim()) parts.push(txt.trim())
  }
  return parts.join('\n').trim()
}

function resolveNodeTurnNumber(rawNode: Record<string, unknown>, data: Record<string, unknown>): number | null {
  const loc = rawNode.location as
    | { kind?: string; turn?: number | { turn?: number } }
    | undefined
  if (loc) {
    if (typeof loc.turn === 'number' && Number.isFinite(loc.turn)) {
      return loc.turn
    }
    if (loc.turn && typeof loc.turn === 'object' && typeof loc.turn.turn === 'number') {
      return loc.turn.turn
    }
  }
  if (typeof data.turn === 'number' && Number.isFinite(data.turn)) {
    return data.turn
  }
  return null
}

function collectOrderedSnapshotNodes(snapshot: unknown): Array<Record<string, unknown>> {
  if (!snapshot || typeof snapshot !== 'object') return []
  const snap = snapshot as {
    order?: readonly string[]
    nodes?: {
      get?: (key: string) => Record<string, unknown> | undefined
      values?: () => Iterable<Record<string, unknown>>
    }
  }
  const nodesObj = snap.nodes
  if (!nodesObj) return []

  if (Array.isArray(snap.order) && snap.order.length > 0 && typeof nodesObj.get === 'function') {
    const ordered: Array<Record<string, unknown>> = []
    const seen = new Set<string>()
    for (const k of snap.order) {
      if (seen.has(k)) continue
      seen.add(k)
      const n = nodesObj.get(k)
      if (n && typeof n === 'object') ordered.push(n)
    }
    // Also include any hidden/non-ordered nodes from `values()` if present
    if (typeof nodesObj.values === 'function') {
      for (const n of nodesObj.values()) {
        if (!n || typeof n !== 'object') continue
        const key = typeof (n as { key?: string }).key === 'string' ? (n as { key: string }).key : ''
        if (key && seen.has(key)) continue
        ordered.push(n)
      }
    }
    return ordered
  }

  if (typeof nodesObj.values === 'function') {
    return Array.from(nodesObj.values()).filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
  }
  return []
}

export function extractTurnsFromChatSnapshot(snapshot: unknown, locale?: ResolvedLocaleId): ExtractedChatTurn[] {
  const loc = locale ?? getResolvedLocale()
  const nodeList = collectOrderedSnapshotNodes(snapshot)
  if (nodeList.length === 0) return []

  const turnsByNum = new Map<number, ExtractedChatTurn>()
  const ensureTurn = (num: number): ExtractedChatTurn => {
    let t = turnsByNum.get(num)
    if (!t) {
      t = { turnNumber: num, userText: '', assistantText: '', reasoningText: '', toolSummaryText: '' }
      turnsByNum.set(num, t)
    }
    return t
  }

  let fallbackTurnSeq = 1
  const closingBlocksByTurn = new Map<number, string>()

  for (const rawNode of nodeList) {
    const kind = String(rawNode.kind || '')
    const data = (rawNode.data || {}) as Record<string, unknown>
    const resolvedTurn = resolveNodeTurnNumber(rawNode, data)
    const turnNum = resolvedTurn ?? fallbackTurnSeq
    if (resolvedTurn !== null && resolvedTurn >= fallbackTurnSeq) {
      fallbackTurnSeq = resolvedTurn
    }

    if (kind === 'user' || kind === 'steering') {
      const entry = ensureTurn(turnNum)
      const text =
        extractTextFromContentArray(data.content) ||
        (typeof data.text === 'string' ? data.text.trim() : '') ||
        extractTextFromContentArray(data.blocks)
      if (text) {
        entry.userText = entry.userText ? `${entry.userText}\n${text}` : text
      }
    } else if (kind === 'assistant-step' || kind === 'assistant') {
      const entry = ensureTurn(turnNum)
      const blocks = Array.isArray(data.blocks)
        ? (data.blocks as Array<{
            kind?: string
            type?: string
            name?: string
            toolName?: string
            text?: string
            content?: string
          }>)
        : []
      for (const blk of blocks) {
        const bKind = String(blk.kind || blk.type || '')
        const bText = (blk.text || blk.content || '').trim()
        if (bKind.includes('tool')) {
          const toolName = blk.toolName || blk.name || 'tool'
          const summaryLine = bText
            ? translate(loc, 'chat.snapshot.toolCallWithDetail', { toolName, detail: bText.slice(0, 140) })
            : translate(loc, 'chat.snapshot.toolCall', { toolName })
          entry.toolSummaryText = entry.toolSummaryText ? `${entry.toolSummaryText}\n${summaryLine}` : summaryLine
          continue
        }
        if (!bText) continue
        if (bKind === 'reasoning' || bKind === 'thinking') {
          entry.reasoningText = entry.reasoningText ? `${entry.reasoningText}\n\n${bText}` : bText
        } else if (!bKind || bKind === 'text' || bKind === 'markdown') {
          entry.assistantText = entry.assistantText ? `${entry.assistantText}\n\n${bText}` : bText
        }
      }
      if (!blocks.length) {
        const directText =
          typeof data.text === 'string'
            ? data.text.trim()
            : extractTextFromContentArray(data.content)
        if (directText) {
          entry.assistantText = entry.assistantText ? `${entry.assistantText}\n\n${directText}` : directText
        }
      }
      if (typeof data.messageId === 'string') {
        entry.finalMessageId = data.messageId
      }
    } else if (kind.includes('tool')) {
      const entry = ensureTurn(turnNum)
      const tName = String(data.toolName || data.name || kind)
      const line = translate(loc, 'chat.snapshot.toolExec', { toolName: tName })
      entry.toolSummaryText = entry.toolSummaryText ? `${entry.toolSummaryText}\n${line}` : line
    } else if (kind === 'turn-tail') {
      const entry = ensureTurn(turnNum)
      const closing = data.closing as
        | {
            finalNode?: { messageId?: string }
            blocks?: Array<{ kind?: string; type?: string; text?: string; content?: string }>
          }
        | null
        | undefined
      if (closing?.finalNode?.messageId) {
        entry.finalMessageId = closing.finalNode.messageId
      }
      if (Array.isArray(closing?.blocks)) {
        const closingReply = closing.blocks
          .filter((b) => {
            const bk = String(b.kind || b.type || '')
            return !bk || bk === 'text' || bk === 'markdown'
          })
          .map((b) => (b.text || b.content || '').trim())
          .filter(Boolean)
          .join('\n\n')
        if (closingReply) {
          closingBlocksByTurn.set(turnNum, closingReply)
        }
      }
    }
  }

  for (const [tNum, closingText] of closingBlocksByTurn.entries()) {
    const entry = turnsByNum.get(tNum)
    if (entry && !entry.assistantText.trim()) {
      entry.assistantText = closingText
    }
  }

  return Array.from(turnsByNum.values())
    .filter((t) => t.userText || t.assistantText)
    .sort((a, b) => a.turnNumber - b.turnNumber)
}

/**
 * Parses Mermaid `mindmap` blocks or Markdown indented bullet outlines from an AI reply into `MindMapNode[]` (#18).
 */
export function parseReplyToMindMapBranches(rawText: string): MindMapNode[] {
  const mermaidMatch = rawText.match(/```mermaid\s*([\s\S]*?)```/i)
  const candidate = mermaidMatch ? mermaidMatch[1] : rawText
  const rawLines = candidate.split('\n')

  const isMermaidMindmap = /^\s*mindmap\b/m.test(candidate)
  const items: Array<{ indent: number; text: string }> = []

  for (const rawLine of rawLines) {
    if (!rawLine.trim()) continue
    if (/^\s*mindmap\s*$/i.test(rawLine)) continue
    if (/^\s*```/.test(rawLine)) continue

    if (isMermaidMindmap) {
      const leading = (rawLine.match(/^(\s*)/)?.[1] ?? '').replace(/\t/g, '  ').length
      let label = rawLine.trim()
      const rootWrap =
        label.match(/^root\(\((.+)\)\)$/i) || label.match(/^root\[(.+)\]$/i) || label.match(/^root\((.+)\)$/i)
      if (rootWrap) {
        continue
      }
      label = label
        .replace(/^\(\((.+)\)\)$/, '$1')
        .replace(/^\[(.+)\]$/, '$1')
        .replace(/^\((.+)\)$/, '$1')
        .replace(/^[*-]\s+/, '')
        .trim()
      if (label) items.push({ indent: leading, text: label.slice(0, 56) })
    } else {
      const bulletMatch = rawLine.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/)
      const headingMatch = !bulletMatch ? rawLine.match(/^(#{2,4})\s+(.+)$/) : null
      if (bulletMatch) {
        const leading = bulletMatch[1].replace(/\t/g, '  ').length
        const clean = bulletMatch[2].replace(/\*\*([^*]+)\*\*/g, '$1').trim()
        if (clean) items.push({ indent: leading + 4, text: clean.slice(0, 56) })
      } else if (headingMatch) {
        const level = headingMatch[1].length - 2
        const clean = headingMatch[2].replace(/\*\*([^*]+)\*\*/g, '$1').trim()
        if (clean) items.push({ indent: level * 2, text: clean.slice(0, 56) })
      }
    }
  }

  if (items.length === 0) return []

  const PALETTE = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2']
  const rootStack: Array<{ indent: number; node: MindMapNode }> = []
  const topBranches: MindMapNode[] = []
  let seq = 0

  for (const it of items) {
    while (rootStack.length > 0 && rootStack[rootStack.length - 1].indent >= it.indent) {
      rootStack.pop()
    }
    const color =
      rootStack.length === 0
        ? PALETTE[topBranches.length % PALETTE.length]
        : rootStack[0].node.color || PALETTE[0]
    const node: MindMapNode = {
      id: `ai-n-${Date.now().toString(36)}-${++seq}`,
      text: it.text,
      color,
      children: [],
    }
    if (rootStack.length === 0) {
      topBranches.push(node)
    } else {
      rootStack[rootStack.length - 1].node.children.push(node)
    }
    rootStack.push({ indent: it.indent, node })
  }

  return topBranches
}
