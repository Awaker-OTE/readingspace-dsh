export type MiniPanelResizeEdge = 'left' | 'right' | 'bottom-left' | 'bottom-right'

export interface MiniPanelLayout {
  x: number
  y: number
  width?: number
  height?: number
  slotHeight?: number
}

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>

export function resizeMiniPanel(
  rect: Edges,
  bounds: Edges,
  edge: MiniPanelResizeEdge,
  dx: number,
  dy: number,
) {
  const fromLeft = edge === 'left' || edge === 'bottom-left'
  const fromBottom = edge === 'bottom-left' || edge === 'bottom-right'
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  const maxWidth = Math.max(1, Math.min(860, fromLeft ? rect.right - bounds.left : bounds.right - rect.left))
  const maxHeight = Math.max(1, Math.min(780, bounds.bottom - rect.top))
  const nextWidth = Math.max(Math.min(300, maxWidth), Math.min(maxWidth, width + (fromLeft ? -dx : dx)))
  const nextHeight = fromBottom
    ? Math.max(Math.min(210, maxHeight), Math.min(maxHeight, height + dy))
    : height
  return { dx: fromLeft ? width - nextWidth : 0, width: nextWidth, height: nextHeight }
}
