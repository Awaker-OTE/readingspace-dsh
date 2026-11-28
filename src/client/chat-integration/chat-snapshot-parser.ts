export interface ExtractedChatTurn {
  turnNumber: number
  userText: string
  assistantText: string
  reasoningText: string
  toolSummaryText: string
  finalMessageId?: string
}

export function extractTurnsFromChatSnapshot(snapshot: unknown): ExtractedChatTurn[] {
  const nodesMap = (snapshot as { nodes?: Map<string, Record<string, unknown>> })?.nodes
  if (!nodesMap || typeof nodesMap.values !== 'function') return []

  const turnsByNum = new Map<number, ExtractedChatTurn>()
  const ensureTurn = (num: number): ExtractedChatTurn => {
    let t = turnsByNum.get(num)
    if (!t) {
      t = { turnNumber: num, userText: '', assistantText: '', reasoningText: '', toolSummaryText: '' }
      turnsByNum.set(num, t)
    }
    return t
  }

  for (const rawNode of nodesMap.values()) {
    const kind = String(rawNode.kind || '')
    const data = (rawNode.data || {}) as Record<string, unknown>
    const turnNum = typeof data.turn === 'number' ? data.turn : 1

    if (kind === 'user') {
      const entry = ensureTurn(turnNum)
      const text =
        typeof data.content === 'string'
          ? data.content
          : typeof data.text === 'string'
            ? data.text
            : Array.isArray(data.blocks)
              ? (data.blocks as Array<{ text?: string }>).map((b) => b.text || '').join('\n')
              : ''
      if (text.trim()) {
        entry.userText = entry.userText ? `${entry.userText}\n${text.trim()}` : text.trim()
      }
    } else if (kind === 'assistant-step') {
      const entry = ensureTurn(turnNum)
      const blocks = Array.isArray(data.blocks)
        ? (data.blocks as Array<{ kind?: string; name?: string; toolName?: string; text?: string; content?: string }>)
        : []
      for (const blk of blocks) {
        const bKind = String(blk.kind || '')
        const bText = (blk.text || blk.content || '').trim()
        if (bKind.includes('tool')) {
          const toolName = blk.toolName || blk.name || 'tool'
          const summaryLine = `- 调用工具 \`${toolName}\`${bText ? `：${bText.slice(0, 140)}` : ''}`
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
      if (typeof data.messageId === 'string') {
        entry.finalMessageId = data.messageId
      }
    } else if (kind.includes('tool')) {
      const entry = ensureTurn(turnNum)
      const tName = String(data.toolName || data.name || kind)
      const line = `- 工具执行 \`${tName}\``
      entry.toolSummaryText = entry.toolSummaryText ? `${entry.toolSummaryText}\n${line}` : line
    } else if (kind === 'turn-tail') {
      const entry = ensureTurn(turnNum)
      const closing = data.closing as { finalNode?: { messageId?: string } } | undefined
      if (closing?.finalNode?.messageId) {
        entry.finalMessageId = closing.finalNode.messageId
      }
    }
  }

  return Array.from(turnsByNum.values())
    .filter((t) => t.userText || t.assistantText)
    .sort((a, b) => a.turnNumber - b.turnNumber)
}
