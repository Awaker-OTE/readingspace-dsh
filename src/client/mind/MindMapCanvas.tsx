import { primaryModifierLabel } from '../spaces/shared-styles.ts'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type {
  MindArrangeMode,
  MindBranchDir,
  MindCardStyle,
  MindConnectorMode,
  MindGroupFrame,
  MindMapDoc,
  MindMapNode,
  MindRelationship,
} from '../../core/types.ts'
import { getToolbarItemLabel, TOOLBAR_REGISTRY } from '../../core/toolbar-registry.ts'
import { getResolvedLocale, translate, useI18n } from '../../i18n/index.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import { resolveStoredMediaSrc, uploadClientImageFile } from '../spaces/HighlightImageLightbox.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'

const MIND_CARD_STYLE_KEYS = [
  { id: 'classic', labelKey: 'mind.cardStyles.classicLabel', descKey: 'mind.cardStyles.classicDesc' },
  {
    id: 'minimal-underline',
    labelKey: 'mind.cardStyles.minimalUnderlineLabel',
    descKey: 'mind.cardStyles.minimalUnderlineDesc',
  },
  { id: 'filled-pill', labelKey: 'mind.cardStyles.filledPillLabel', descKey: 'mind.cardStyles.filledPillDesc' },
  { id: 'crisp-outline', labelKey: 'mind.cardStyles.crispOutlineLabel', descKey: 'mind.cardStyles.crispOutlineDesc' },
  { id: 'compact', labelKey: 'mind.cardStyles.compactLabel', descKey: 'mind.cardStyles.compactDesc' },
] as const

export const MIND_CARD_STYLE_OPTIONS: ReadonlyArray<{
  id: MindCardStyle
  readonly label: string
  readonly desc: string
}> = MIND_CARD_STYLE_KEYS.map(({ id, labelKey, descKey }) => ({
  id,
  get label() {
    return translate(getResolvedLocale(), labelKey)
  },
  get desc() {
    return translate(getResolvedLocale(), descKey)
  },
}))

const RAINBOW_BRANCH_PALETTE = [
  '#2563EB', // Sapphire Blue
  '#059669', // Emerald Green
  '#D97706', // Amber Gold
  '#7C3AED', // Royal Violet
  '#DB2777', // Rose Magenta
  '#0891B2', // Cyan Teal
  '#EA580C', // Warm Tangerine
  '#4F46E5', // Indigo
]

const MARKER_DEFS: ReadonlyArray<{
  id: string
  label: string
  bg: string
  fg: string
}> = [
  { id: 'P1', label: 'P1', bg: '#DC2626', fg: '#FFFFFF' },
  { id: 'P2', label: 'P2', bg: '#D97706', fg: '#FFFFFF' },
  { id: 'P3', label: 'P3', bg: '#2563EB', fg: '#FFFFFF' },
  { id: 'star', label: '★', bg: '#EAB308', fg: '#FFFFFF' },
  { id: 'question', label: '?', bg: '#7C3AED', fg: '#FFFFFF' },
  { id: 'done', label: '✓', bg: '#059669', fg: '#FFFFFF' },
]

function cleanNodeTitleText(raw?: string | null): string {
  const s = (raw || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
  return s || translate(getResolvedLocale(), 'mind.canvas.untitledNode')
}

/**
 * Prevents legacy highlight-attached nodes from duplicating the title inside the note field!
 * Real user notes (like `"111"`) are preserved intact.
 */
function sanitizeNodeNote(node: MindMapNode): string {
  const rawNote = (node.note || '').trim()
  if (!rawNote) return ''
  const cleanTitle = cleanNodeTitleText(node.text).replace(/…$/, '').trim()
  const cleanNoteComparable = rawNote
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .trim()
  if (cleanNoteComparable === cleanTitle) return ''
  if (
    node.linkedHighlightId &&
    cleanTitle.length >= 8 &&
    cleanNoteComparable.startsWith(cleanTitle.slice(0, Math.min(16, cleanTitle.length)))
  ) {
    return ''
  }
  return rawNote
}

interface NodeMetric {
  w: number
  h: number
  titleLines: string[]
  noteLines: string[]
  markers: Array<{ id: string; label: string; bg: string; fg: string }>
  hasExcerptBadge: boolean
  hasImage: boolean
}

interface LayoutNodeBox {
  id: string
  node: MindMapNode
  depth: number
  dir: MindBranchDir
  isFloatingRoot?: boolean
  branchColor: string
  x: number
  y: number
  w: number
  h: number
  parentId: string | null
  hiddenDescendantCount: number
  metric: NodeMetric
}

interface LayoutEdge {
  id: string
  from: LayoutNodeBox
  to: LayoutNodeBox
  color: string
  depth: number
}

function countAllDescendants(node: MindMapNode): number {
  let total = node.children.length
  for (const c of node.children) total += countAllDescendants(c)
  return total
}

function measureCharWidthFactor(ch: string): number {
  const code = ch.charCodeAt(0)
  if (code > 255) return 1.04
  if (ch >= 'A' && ch <= 'Z') return 0.68
  if (ch === ' ') return 0.34
  return 0.58
}

function measureTextPx(text: string, fontSize: number): number {
  let units = 0
  for (const ch of text) {
    units += measureCharWidthFactor(ch)
  }
  return units * fontSize
}

function wrapTextToLines(rawText: string, maxPxWidth: number, fontSize: number, maxLines: number): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim()
  if (!cleaned) return []

  const paragraphs = cleaned.split('\n')
  const lines: string[] = []

  for (const para of paragraphs) {
    const p = para.trim()
    if (!p) continue
    let cur = ''
    let curPx = 0
    for (const ch of p) {
      const chPx = measureCharWidthFactor(ch) * fontSize
      if (curPx + chPx > maxPxWidth && cur.length > 0) {
        lines.push(cur)
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`
          return lines
        }
        cur = ch
        curPx = chPx
      } else {
        cur += ch
        curPx += chPx
      }
    }
    if (cur) {
      lines.push(cur)
      if (lines.length >= maxLines && para !== paragraphs[paragraphs.length - 1]) {
        lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`
        return lines
      }
      if (lines.length >= maxLines) return lines
    }
  }
  return lines
}

function estimateNodeSize(node: MindMapNode, depth: number, cardStyle: MindCardStyle = 'classic'): NodeMetric {
  const isCompactStyle = cardStyle === 'compact'
  const titleFont = depth === 0 ? (isCompactStyle ? 13.8 : 14.5) : depth === 1 ? (isCompactStyle ? 12.4 : 13.2) : isCompactStyle ? 11.8 : 12.4
  const maxTitleWrapPx = depth === 0 ? 236 : 244
  const displayTitle = cleanNodeTitleText(node.text)
  const titleLines = wrapTextToLines(displayTitle, maxTitleWrapPx, titleFont, 3)
  if (titleLines.length === 0) titleLines.push(translate(getResolvedLocale(), 'mind.canvas.untitledNode'))

  const cleanNote = sanitizeNodeNote(node)
  const noteFont = isCompactStyle ? 10.6 : 11.2
  const noteLines = cleanNote ? wrapTextToLines(cleanNote, 238, noteFont, 3) : []

  const markers = (node.markers ?? [])
    .map((m) => MARKER_DEFS.find((d) => d.id === m))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
  const markerStripPx = markers.length > 0 ? markers.length * 22 + 6 : 0

  const hasExcerptBadge = Boolean(node.linkedHighlightId || node.linkedArchiveId)
  const hasImage = Boolean(node.imageUrl)
  const badgeReservePx = hasExcerptBadge ? 22 : 0

  const firstLineTitlePx = measureTextPx(titleLines[0] || '', titleFont) + markerStripPx + badgeReservePx
  const restLinesMaxPx = titleLines
    .slice(1)
    .reduce((m, ln) => Math.max(m, measureTextPx(ln, titleFont)), 0)
  const titleMaxPx = Math.max(48, firstLineTitlePx, restLinesMaxPx)
  const noteMaxPx = noteLines.reduce((m, ln) => Math.max(m, measureTextPx(ln, noteFont)), 0)
  const badgeMinInnerPx = hasExcerptBadge ? 64 : 0
  const imageMinInnerPx = hasImage ? 152 : 0

  const padX = depth === 0 ? (isCompactStyle ? 18 : 22) : cardStyle === 'filled-pill' ? 18 : isCompactStyle ? 11 : 15
  const innerRequiredW = Math.max(titleMaxPx, noteMaxPx, badgeMinInnerPx, imageMinInnerPx)
  const w = Math.max(depth === 0 ? 132 : isCompactStyle ? 98 : 114, Math.min(324, Math.ceil(innerRequiredW + padX * 2)))

  const titleLineH = depth === 0 ? (isCompactStyle ? 19 : 21) : isCompactStyle ? 16.5 : 18.5
  const topBottomPad = depth === 0 ? (isCompactStyle ? 16 : 20) : isCompactStyle ? 10 : 15
  const noteBlockH = noteLines.length > 0 ? 9 + noteLines.length * (isCompactStyle ? 14 : 15.5) : 0
  const imageBlockH = hasImage ? (isCompactStyle ? 84 : 100) : 0
  const badgeBlockH = 0
  const h = Math.max(
    depth === 0 ? (isCompactStyle ? 38 : 44) : isCompactStyle ? 30 : 36,
    Math.ceil(topBottomPad + titleLines.length * titleLineH + noteBlockH + imageBlockH + badgeBlockH),
  )

  return { w, h, titleLines, noteLines, markers, hasExcerptBadge, hasImage }
}

function computeMindMapLayout(
  doc: MindMapDoc,
  cardStyle: MindCardStyle = 'classic',
): {
  boxes: LayoutNodeBox[]
  byId: Map<string, LayoutNodeBox>
  edges: LayoutEdge[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
} {
  const arrange: MindArrangeMode = doc.arrangeMode || 'both'
  const boxes: LayoutNodeBox[] = []
  const byId = new Map<string, LayoutNodeBox>()
  const edges: LayoutEdge[] = []

  // Generous horizontal corridor so connectors NEVER cross through wide node text!
  const isCompactStyle = cardStyle === 'compact'
  const H_GAP_ROOT = isCompactStyle ? 64 : 78
  const H_GAP_SUB = isCompactStyle ? 50 : 64
  const V_GAP = isCompactStyle ? 11 : 18

  const measureSubtreeHeight = (node: MindMapNode, depth: number): number => {
    const { h } = estimateNodeSize(node, depth, cardStyle)
    if (node.collapsed || node.children.length === 0) return h
    let sum = 0
    node.children.forEach((child, idx) => {
      if (idx > 0) sum += V_GAP
      sum += measureSubtreeHeight(child, depth + 1)
    })
    return Math.max(h, sum)
  }

  const placeSubtree = (
    node: MindMapNode,
    parentBox: LayoutNodeBox,
    depth: number,
    dir: MindBranchDir,
    branchColor: string,
    topY: number,
    subH: number,
  ) => {
    const metric = estimateNodeSize(node, depth, cardStyle)
    const gap = depth === 1 ? H_GAP_ROOT : H_GAP_SUB
    const baseX = dir === 'right' ? parentBox.x + parentBox.w + gap : parentBox.x - gap - metric.w
    const baseY = topY + (subH - metric.h) / 2

    const box: LayoutNodeBox = {
      id: node.id,
      node,
      depth,
      dir,
      branchColor: node.color || branchColor,
      x: baseX + (node.offsetX || 0),
      y: baseY + (node.offsetY || 0),
      w: metric.w,
      h: metric.h,
      parentId: parentBox.id,
      hiddenDescendantCount: node.collapsed ? countAllDescendants(node) : 0,
      metric,
    }
    boxes.push(box)
    byId.set(box.id, box)
    edges.push({
      id: `${parentBox.id}->${box.id}`,
      from: parentBox,
      to: box,
      color: box.branchColor,
      depth,
    })

    if (!node.collapsed && node.children.length > 0) {
      const childHeights = node.children.map((c) => measureSubtreeHeight(c, depth + 1))
      const totalChildrenH =
        childHeights.reduce((a, b) => a + b, 0) + Math.max(0, node.children.length - 1) * V_GAP
      let cursorY = box.y + box.h / 2 - totalChildrenH / 2
      node.children.forEach((c, i) => {
        const ch = childHeights[i]
        placeSubtree(c, box, depth + 1, dir, box.branchColor, cursorY, ch)
        cursorY += ch + V_GAP
      })
    }
  }

  const rootMetric = estimateNodeSize(doc.root, 0)
  const rootBox: LayoutNodeBox = {
    id: doc.root.id,
    node: doc.root,
    depth: 0,
    dir: 'right',
    branchColor: '#1C1917',
    x: -rootMetric.w / 2,
    y: -rootMetric.h / 2,
    w: rootMetric.w,
    h: rootMetric.h,
    parentId: null,
    hiddenDescendantCount: doc.root.collapsed ? countAllDescendants(doc.root) : 0,
    metric: rootMetric,
  }
  boxes.push(rootBox)
  byId.set(rootBox.id, rootBox)

  if (!doc.root.collapsed && doc.root.children.length > 0) {
    const rightChildren: Array<{ child: MindMapNode; color: string; subH: number }> = []
    const leftChildren: Array<{ child: MindMapNode; color: string; subH: number }> = []
    let rightTotalH = 0
    let leftTotalH = 0

    doc.root.children.forEach((child, idx) => {
      const color = child.color || RAINBOW_BRANCH_PALETTE[idx % RAINBOW_BRANCH_PALETTE.length]
      const subH = measureSubtreeHeight(child, 1)
      let dir: MindBranchDir = 'right'
      if (arrange === 'left') dir = 'left'
      else if (arrange === 'right') dir = 'right'
      else if (child.dir === 'left' || child.dir === 'right') dir = child.dir
      else dir = rightTotalH <= leftTotalH ? 'right' : 'left'

      if (dir === 'right') {
        rightChildren.push({ child, color, subH })
        rightTotalH += subH + V_GAP
      } else {
        leftChildren.push({ child, color, subH })
        leftTotalH += subH + V_GAP
      }
    })

    if (rightChildren.length > 0) {
      const totalH =
        rightChildren.reduce((s, item) => s + item.subH, 0) + (rightChildren.length - 1) * V_GAP
      let cursorY = -totalH / 2
      for (const item of rightChildren) {
        placeSubtree(item.child, rootBox, 1, 'right', item.color, cursorY, item.subH)
        cursorY += item.subH + V_GAP
      }
    }

    if (leftChildren.length > 0) {
      const totalH =
        leftChildren.reduce((s, item) => s + item.subH, 0) + (leftChildren.length - 1) * V_GAP
      let cursorY = -totalH / 2
      for (const item of leftChildren) {
        placeSubtree(item.child, rootBox, 1, 'left', item.color, cursorY, item.subH)
        cursorY += item.subH + V_GAP
      }
    }
  }

  // XMind-Style Detached Floating Topics (`doc.floatingTopics`)
  ;(doc.floatingTopics ?? []).forEach((ft, fIdx) => {
    const metric = estimateNodeSize(ft, 1)
    const fx = typeof ft.freeX === 'number' ? ft.freeX : 260 + fIdx * 40
    const fy = typeof ft.freeY === 'number' ? ft.freeY : -190 - fIdx * 70
    const ftColor = ft.color || RAINBOW_BRANCH_PALETTE[(fIdx + 5) % RAINBOW_BRANCH_PALETTE.length]
    const ftBox: LayoutNodeBox = {
      id: ft.id,
      node: ft,
      depth: 1,
      dir: 'right',
      isFloatingRoot: true,
      branchColor: ftColor,
      x: fx,
      y: fy,
      w: metric.w,
      h: metric.h,
      parentId: null,
      hiddenDescendantCount: ft.collapsed ? countAllDescendants(ft) : 0,
      metric,
    }
    boxes.push(ftBox)
    byId.set(ftBox.id, ftBox)

    if (!ft.collapsed && ft.children.length > 0) {
      const childHeights = ft.children.map((c) => measureSubtreeHeight(c, 2))
      const totalChildrenH =
        childHeights.reduce((a, b) => a + b, 0) + Math.max(0, ft.children.length - 1) * V_GAP
      let cursorY = ftBox.y + ftBox.h / 2 - totalChildrenH / 2
      ft.children.forEach((c, i) => {
        placeSubtree(c, ftBox, 2, 'right', ftColor, cursorY, childHeights[i])
        cursorY += childHeights[i] + V_GAP
      })
    }
  })

  let minX = -200
  let minY = -140
  let maxX = 200
  let maxY = 140
  if (boxes.length > 0) {
    minX = Math.min(...boxes.map((b) => b.x)) - 64
    minY = Math.min(...boxes.map((b) => b.y)) - 64
    maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 64
    maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 64
  }

  return { boxes, byId, edges, bounds: { minX, minY, maxX, maxY } }
}

/**
 * Clean corridor connector routing: strictly exits parent's branch-facing outer edge
 * and enters child's inner edge through the whitespace gap midpoint so lines NEVER cut across cards!
 */
function buildConnectorPath(edge: LayoutEdge, mode: MindConnectorMode): string {
  const { from, to } = edge
  const goingRight = to.dir === 'right'
  const sx = goingRight ? from.x + from.w : from.x
  const sy = from.y + from.h / 2
  const tx = goingRight ? to.x : to.x + to.w
  const ty = to.y + to.h / 2

  if (Math.abs(ty - sy) < 1.5) {
    return `M ${sx} ${sy} L ${tx} ${ty}`
  }

  const rawSpan = tx - sx
  if (mode === 'smooth') {
    const dx = goingRight ? Math.max(24, rawSpan * 0.5) : Math.min(-24, rawSpan * 0.5)
    return `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`
  }

  const midX = goingRight
    ? Math.max(sx + 16, sx + rawSpan * 0.5)
    : Math.min(sx - 16, sx + rawSpan * 0.5)

  if (mode === 'elbow') {
    return `M ${sx} ${sy} H ${midX} V ${ty} H ${tx}`
  }

  const r = Math.min(12, Math.abs(ty - sy) / 2, Math.max(4, Math.abs(tx - sx) / 4))
  const dirX = goingRight ? 1 : -1
  const dirY = ty > sy ? 1 : -1
  return [
    `M ${sx} ${sy}`,
    `H ${midX - dirX * r}`,
    `Q ${midX} ${sy} ${midX} ${sy + dirY * r}`,
    `V ${ty - dirY * r}`,
    `Q ${midX} ${ty} ${midX + dirX * r} ${ty}`,
    `H ${tx}`,
  ].join(' ')
}

function buildRelationshipBezier(
  from: LayoutNodeBox,
  to: LayoutNodeBox,
): { path: string; midX: number; midY: number } {
  const sx = from.x + from.w / 2
  const sy = from.y + from.h / 2
  const tx = to.x + to.w / 2
  const ty = to.y + to.h / 2
  const dx = tx - sx
  const dy = ty - sy
  const dist = Math.max(60, Math.hypot(dx, dy))
  const curveOffset = Math.min(90, dist * 0.28)
  const nx = -dy / dist
  const ny = dx / dist
  const cx = (sx + tx) / 2 + nx * curveOffset
  const cy = (sy + ty) / 2 + ny * curveOffset
  const midX = 0.25 * sx + 0.5 * cx + 0.25 * tx
  const midY = 0.25 * sy + 0.5 * cy + 0.25 * ty
  return {
    path: `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`,
    midX,
    midY,
  }
}

interface LocatedNodeRef {
  node: MindMapNode
  parent: MindMapNode | null
  index: number
  inFloatingIndex: number // -1 if inside doc.root, >=0 if inside doc.floatingTopics[i]
}

function findNodeAnywhere(doc: MindMapDoc, id: string): LocatedNodeRef | null {
  const searchTree = (
    cur: MindMapNode,
    parent: MindMapNode | null,
    idx: number,
    floatingIdx: number,
  ): LocatedNodeRef | null => {
    if (cur.id === id) return { node: cur, parent, index: idx, inFloatingIndex: floatingIdx }
    for (let i = 0; i < cur.children.length; i++) {
      const hit = searchTree(cur.children[i], cur, i, floatingIdx)
      if (hit) return hit
    }
    return null
  }
  const inRoot = searchTree(doc.root, null, -1, -1)
  if (inRoot) return inRoot
  const floats = doc.floatingTopics ?? []
  for (let fi = 0; fi < floats.length; fi++) {
    const hit = searchTree(floats[fi], null, fi, fi)
    if (hit) return hit
  }
  return null
}

function detachNodeFromDoc(doc: MindMapDoc, id: string): MindMapNode | null {
  const loc = findNodeAnywhere(doc, id)
  if (!loc || id === doc.root.id) return null
  if (loc.parent) {
    const [removed] = loc.parent.children.splice(loc.index, 1)
    delete removed.freeX
    delete removed.freeY
    return removed ?? null
  }
  if (loc.inFloatingIndex >= 0 && doc.floatingTopics) {
    const [removed] = doc.floatingTopics.splice(loc.inFloatingIndex, 1)
    return removed ?? null
  }
  return null
}

function isDescendantOrSelf(candidateRoot: MindMapNode, targetId: string): boolean {
  if (candidateRoot.id === targetId) return true
  return candidateRoot.children.some((c) => isDescendantOrSelf(c, targetId))
}

function serializeMindMapToMarkdown(doc: MindMapDoc): string {
  const loc = getResolvedLocale()
  const lines: string[] = [`# ${cleanNodeTitleText(doc.root.text)}`, '']
  const rootNote = sanitizeNodeNote(doc.root)
  if (rootNote) {
    lines.push(`> ${rootNote.replace(/\n/g, '\n> ')}`, '')
  }
  const walk = (n: MindMapNode, depth: number) => {
    const indent = '  '.repeat(Math.max(0, depth - 1))
    const mk = n.markers?.length ? `[${n.markers.join(',')}] ` : ''
    lines.push(`${indent}- ${mk}${cleanNodeTitleText(n.text)}`)
    const nt = sanitizeNodeNote(n)
    if (nt) {
      lines.push(`${indent}  ${translate(loc, 'mind.canvas.markdownNoteLine', { note: nt.replace(/\n/g, ' ') })}`)
    }
    for (const c of n.children) walk(c, depth + 1)
  }
  for (const c of doc.root.children) walk(c, 1)

  if ((doc.floatingTopics ?? []).length > 0) {
    lines.push('', translate(loc, 'mind.canvas.markdownFloatingHeading'), '')
    for (const ft of doc.floatingTopics ?? []) walk(ft, 1)
  }
  return lines.join('\n')
}

export function serializeMindSubtreeMermaid(subRoot: MindMapNode): string {
  const fallback = translate(getResolvedLocale(), 'mind.canvas.fallbackNode')
  const lines = ['mindmap']
  const walk = (n: MindMapNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const safe = n.text.replace(/[()[\]{}"`]/g, ' ').trim() || fallback
    lines.push(depth === 1 ? `${pad}root((${safe}))` : `${pad}${safe}`)
    for (const c of n.children ?? []) walk(c, depth + 1)
  }
  walk(subRoot, 1)
  return lines.join('\n')
}

export interface MindMapCanvasProps {
  doc: MindMapDoc
  uiStore: ReadingSpaceUiStore
  compact?: boolean
  focusedNodeId?: string | null
  onChangeDoc: (nextDoc: MindMapDoc) => Promise<void> | void
  onCollaborateSubtree?: (subtreeNode: MindMapNode) => void
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
}

export function MindMapCanvas({
  doc,
  uiStore,
  compact = false,
  focusedNodeId,
  onChangeDoc,
  onCollaborateSubtree,
  onInsertToComposer,
}: MindMapCanvasProps) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const [viewMode, setViewMode] = useState<'canvas' | 'outline'>('canvas')
  const [selectedIds, setSelectedIds] = useState<string[]>([doc.root.id])
  const selectedId = selectedIds[0] ?? doc.root.id
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const [pointerMode, setPointerMode] = useState<'pan' | 'select'>('pan')
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [styleMenuOpen, setStyleMenuOpen] = useState(false)
  const styleMenuRef = useRef<HTMLDivElement | null>(null)
  const exportMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!styleMenuOpen && !exportMenuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (styleMenuOpen && !styleMenuRef.current?.contains(target)) setStyleMenuOpen(false)
      if (exportMenuOpen && !exportMenuRef.current?.contains(target)) setExportMenuOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStyleMenuOpen(false)
        setExportMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [styleMenuOpen, exportMenuOpen])

  // Cross-branch Relationship Linking Mode
  const [linkingFromId, setLinkingFromId] = useState<string | null>(null)
  const [editingRelId, setEditingRelId] = useState<string | null>(null)
  const [editRelLabel, setEditRelLabel] = useState('')

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editNote, setEditNote] = useState('')
  const [nodeToolbarOpen, setNodeToolbarOpen] = useState(false)
  const [nodeColorPickerOpen, setNodeColorPickerOpen] = useState(false)
  const [previewNodeImage, setPreviewNodeImage] = useState<{
    nodeId: string
    url: string
    title: string
  } | null>(null)
  const nodeImageInputRef = useRef<HTMLInputElement | null>(null)
  const imageTargetNodeIdRef = useRef<string | null>(null)
  const justDraggedRef = useRef(false)

  const undoStackRef = useRef<MindMapDoc[]>([])
  const redoStackRef = useRef<MindMapDoc[]>([])

  const [zoom, setZoom] = useState(compact ? 0.85 : 1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 260, y: 180 })
  const zoomPanRef = useRef({ zoom: compact ? 0.85 : 1, pan: { x: 260, y: 180 } })
  zoomPanRef.current = { zoom, pan }

  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null)
  const spaceHeldRef = useRef(false)

  const marqueeRef = useRef<{
    startX: number
    startY: number
    curX: number
    curY: number
    additive: boolean
    baseSelection: string[]
  } | null>(null)
  const [marqueeRect, setMarqueeRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null)

  const pendingNodeDragRef = useRef<{
    sourceId: string
    isRoot: boolean
    startClientX: number
    startClientY: number
  } | null>(null)

  const [dragState, setDragState] = useState<{
    sourceId: string
    pointerX: number
    pointerY: number
    dropTargetId: string | null
    dropRelation: 'child' | 'above' | 'below' | 'merge' | 'detach'
  } | null>(null)

  const cardStyle: MindCardStyle = doc.cardStyle || ui.defaultMindCardStyle || 'classic'
  const layout = useMemo(() => computeMindMapLayout(doc, cardStyle), [doc, cardStyle])
  const connectorMode: MindConnectorMode = doc.connectorMode || 'rounded'
  const arrangeMode: MindArrangeMode = doc.arrangeMode || 'both'

  const fitView = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const cw = el.clientWidth || 640
    const ch = el.clientHeight || 380
    const bw = Math.max(220, layout.bounds.maxX - layout.bounds.minX)
    const bh = Math.max(160, layout.bounds.maxY - layout.bounds.minY)
    const scale = Math.max(0.38, Math.min(1.18, Math.min((cw - 48) / bw, (ch - 48) / bh)))
    const centerX = (layout.bounds.minX + layout.bounds.maxX) / 2
    const centerY = (layout.bounds.minY + layout.bounds.maxY) / 2
    setZoom(Number(scale.toFixed(2)))
    setPan({
      x: Math.round(cw / 2 - centerX * scale),
      y: Math.round(ch / 2 - centerY * scale),
    })
  }, [layout.bounds])

  const prevDocIdRef = useRef<string>('')
  useEffect(() => {
    if (prevDocIdRef.current !== doc.id) {
      prevDocIdRef.current = doc.id
      setSelectedIds([doc.root.id])
      uiStore.setActiveMindSelection({
        mindMapId: doc.id,
        nodeId: doc.root.id,
        nodeText: cleanNodeTitleText(doc.root.text) || t('mind.canvas.centerTopic'),
      })
      setLinkingFromId(null)
      undoStackRef.current = []
      redoStackRef.current = []
      requestAnimationFrame(() => fitView())
    }
  }, [doc.id, doc.root.id, doc.root.text, fitView, uiStore, t])

  const selectUserNode = useCallback(
    (nodeId: string) => {
      setSelectedIds([nodeId])
      const found = findNodeAnywhere(doc, nodeId)
      if (found) {
        uiStore.setActiveMindSelection({
          mindMapId: doc.id,
          nodeId,
          nodeText: cleanNodeTitleText(found.node.text) || t('mind.canvas.mindNodeFallback'),
        })
      }
    },
    [doc, uiStore, t],
  )

  useEffect(() => {
    if (!focusedNodeId) return
    const box = layout.byId.get(focusedNodeId)
    const el = containerRef.current
    if (box && el) {
      const keepParentSelected =
        ui.readerAutoMindEnabled &&
        ui.readerAutoMindGroupMode === 'selected-node' &&
        ui.readerAutoMindWriteAction === 'child'
      if (!keepParentSelected) {
        setSelectedIds([focusedNodeId])
      }
      const cw = el.clientWidth || 600
      const ch = el.clientHeight || 360
      setPan({
        x: Math.round(cw / 2 - (box.x + box.w / 2) * zoom),
        y: Math.round(ch / 2 - (box.y + box.h / 2) * zoom),
      })
    }
  }, [
    focusedNodeId,
    layout.byId,
    zoom,
    ui.readerAutoMindEnabled,
    ui.readerAutoMindGroupMode,
    ui.readerAutoMindWriteAction,
  ])

  useEffect(() => {
    const el = containerRef.current
    if (!el || viewMode !== 'canvas') return
    const onWheelNative = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-rs-canvas-overlay="true"]')) {
        return
      }
      e.preventDefault()
      e.stopPropagation()

      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const { zoom: curZoom, pan: curPan } = zoomPanRef.current

      const factor = e.deltaY < 0 ? 1.09 : 0.915
      const nextZoom = Math.max(0.28, Math.min(2.6, Number((curZoom * factor).toFixed(3))))
      if (nextZoom === curZoom) return

      const worldX = (mx - curPan.x) / curZoom
      const worldY = (my - curPan.y) / curZoom
      setZoom(nextZoom)
      setPan({
        x: Math.round(mx - worldX * nextZoom),
        y: Math.round(my - worldY * nextZoom),
      })
    }

    el.addEventListener('wheel', onWheelNative, { passive: false })
    return () => el.removeEventListener('wheel', onWheelNative)
  }, [viewMode])

  const commitDocMutation = useCallback(
    (mutator: (draft: MindMapDoc) => void) => {
      const prevSnapshot = structuredClone(doc)
      const next = structuredClone(doc)
      mutator(next)
      next.title = cleanNodeTitleText(next.root.text) || next.title
      undoStackRef.current = [...undoStackRef.current.slice(-39), prevSnapshot]
      redoStackRef.current = []
      void onChangeDoc(next)
    },
    [doc, onChangeDoc],
  )

  const handleUndo = useCallback(() => {
    const last = undoStackRef.current.pop()
    if (!last) return
    redoStackRef.current.push(structuredClone(doc))
    void onChangeDoc(last)
  }, [doc, onChangeDoc])

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop()
    if (!next) return
    undoStackRef.current.push(structuredClone(doc))
    void onChangeDoc(next)
  }, [doc, onChangeDoc])

  const startInlineEdit = useCallback(
    (nodeId: string) => {
      const found = findNodeAnywhere(doc, nodeId)
      if (!found) return
      setSelectedIds([nodeId])
      setEditingId(nodeId)
      setEditText(cleanNodeTitleText(found.node.text))
      // Sanitize duplicate legacy excerpt note so opening editor NEVER repeats the title in note box!
      setEditNote(sanitizeNodeNote(found.node))
    },
    [doc],
  )

  const saveInlineEdit = useCallback(() => {
    if (!editingId) return
    const trimmed = cleanNodeTitleText(editText)
    const noteTrimmed = editNote.trim()
    const targetId = editingId
    setEditingId(null)
    commitDocMutation((draft) => {
      const found = findNodeAnywhere(draft, targetId)
      if (found) {
        found.node.text = trimmed
        found.node.note = noteTrimmed && noteTrimmed !== trimmed ? noteTrimmed : undefined
      }
    })
  }, [editingId, editText, editNote, commitDocMutation])

  const handleToggleMarker = (nodeId: string, markerId: string) => {
    commitDocMutation((draft) => {
      const found = findNodeAnywhere(draft, nodeId)
      if (!found) return
      const cur = new Set(found.node.markers ?? [])
      if (cur.has(markerId)) cur.delete(markerId)
      else {
        if (markerId.startsWith('P')) {
          cur.delete('P1')
          cur.delete('P2')
          cur.delete('P3')
        }
        cur.add(markerId)
      }
      found.node.markers = Array.from(cur)
    })
  }

  const handleAddChild = useCallback(
    (parentId = selectedId) => {
      const newId = `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
      const defaultTitle = t('mind.canvas.newBranchTopic')
      commitDocMutation((draft) => {
        const found = findNodeAnywhere(draft, parentId) ?? { node: draft.root }
        found.node.collapsed = false
        found.node.children.push({
          id: newId,
          text: defaultTitle,
          children: [],
        })
      })
      setSelectedIds([newId])
      if (viewMode === 'canvas') {
        setEditingId(newId)
        setEditText(defaultTitle)
        setEditNote('')
      }
    },
    [selectedId, commitDocMutation, viewMode, t],
  )

  const handleAddSibling = useCallback(() => {
    const loc = findNodeAnywhere(doc, selectedId)
    if (!loc || selectedId === doc.root.id || !loc.parent) {
      handleAddChild(selectedId)
      return
    }
    const newId = `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
    const defaultTitle = t('mind.canvas.siblingTopic')
    commitDocMutation((draft) => {
      const found = findNodeAnywhere(draft, selectedId)
      if (found?.parent) {
        found.parent.children.splice(found.index + 1, 0, {
          id: newId,
          text: defaultTitle,
          children: [],
        })
      }
    })
    setSelectedIds([newId])
    if (viewMode === 'canvas') {
      setEditingId(newId)
      setEditText(defaultTitle)
      setEditNote('')
    }
  }, [selectedId, doc, handleAddChild, commitDocMutation, viewMode, t])

  const handleAddFloatingTopic = useCallback(
    (worldX?: number, worldY?: number) => {
      const newId = `ft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
      const fx = typeof worldX === 'number' ? Math.round(worldX) : Math.round(layout.bounds.maxX - 30)
      const fy = typeof worldY === 'number' ? Math.round(worldY) : Math.round(layout.bounds.minY + 40)
      const defaultTitle = t('mind.canvas.floatingTopic')
      commitDocMutation((draft) => {
        draft.floatingTopics = draft.floatingTopics ?? []
        draft.floatingTopics.push({
          id: newId,
          text: defaultTitle,
          freeX: fx,
          freeY: fy,
          children: [],
        })
      })
      setSelectedIds([newId])
      setEditingId(newId)
      setEditText(defaultTitle)
      setEditNote('')
    },
    [layout.bounds, commitDocMutation, t],
  )

  const handleDeleteSelected = useCallback(() => {
    const deletableIds = selectedIds.filter((id) => id !== doc.root.id)
    if (deletableIds.length === 0) return
    const toRemove = new Set(deletableIds)
    commitDocMutation((draft) => {
      const prune = (node: MindMapNode) => {
        node.children = node.children.filter((c) => !toRemove.has(c.id))
        for (const c of node.children) prune(c)
      }
      prune(draft.root)
      if (draft.floatingTopics) {
        draft.floatingTopics = draft.floatingTopics.filter((ft) => !toRemove.has(ft.id))
        for (const ft of draft.floatingTopics) prune(ft)
      }
      if (draft.relationships) {
        draft.relationships = draft.relationships.filter(
          (r) => !toRemove.has(r.fromId) && !toRemove.has(r.toId),
        )
      }
      if (draft.groupFrames) {
        draft.groupFrames = draft.groupFrames
          .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !toRemove.has(id)) }))
          .filter((g) => g.nodeIds.length > 0)
      }
    })
    setSelectedIds([doc.root.id])
  }, [selectedIds, doc.root.id, commitDocMutation])

  const handleToggleCollapse = (nodeId: string) => {
    commitDocMutation((draft) => {
      const found = findNodeAnywhere(draft, nodeId)
      if (found && found.node.children.length > 0) {
        found.node.collapsed = !found.node.collapsed
      }
    })
  }

  const handleToggleGroupFrameOnSelection = () => {
    let targetNodeIds: string[] = []
    let frameTitle = t('mind.canvas.groupSummary')

    if (selectedIds.length > 1) {
      targetNodeIds = [...selectedIds]
      const firstNode = findNodeAnywhere(doc, selectedIds[0])?.node
      frameTitle = t('mind.canvas.groupFrameName', { name: cleanNodeTitleText(firstNode?.text).slice(0, 10) })
    } else {
      const found = findNodeAnywhere(doc, selectedId)
      if (!found) return
      const collectIds = (n: MindMapNode): string[] => [n.id, ...n.children.flatMap(collectIds)]
      targetNodeIds = collectIds(found.node)
      frameTitle = t('mind.canvas.groupFrameName', { name: cleanNodeTitleText(found.node.text).slice(0, 12) })
    }

    commitDocMutation((draft) => {
      const existing = draft.groupFrames ?? []
      const matchIdx = existing.findIndex(
        (g) => g.nodeIds.length === targetNodeIds.length && targetNodeIds.every((id) => g.nodeIds.includes(id)),
      )
      if (matchIdx >= 0) {
        existing.splice(matchIdx, 1)
      } else {
        existing.push({
          id: `gf-${Date.now().toString(36)}`,
          title: frameTitle,
          nodeIds: targetNodeIds,
        })
      }
      draft.groupFrames = existing
    })
  }

  const handlePushSelectedToSynapse = async () => {
    const chosenNodes = selectedIds
      .map((id) => findNodeAnywhere(doc, id)?.node)
      .filter((n): n is MindMapNode => Boolean(n))
    if (chosenNodes.length === 0) return
    const content = chosenNodes
      .map((n) => {
        const nt = sanitizeNodeNote(n)
        return nt ? `- **${cleanNodeTitleText(n.text)}**: ${nt}` : `- ${cleanNodeTitleText(n.text)}`
      })
      .join('\n')
    await rsApi.upsertSynapse({
      title: t('mind.canvas.synapseBatchTitle', { count: chosenNodes.length, title: doc.title.slice(0, 14) }),
      content,
      sourceTitle: doc.title,
      selected: true,
    })
    uiStore.bumpRefresh()
    uiStore.revealSynapseSmart()
    uiStore.showToast(t('mind.canvas.synapsePushToast', { count: chosenNodes.length }))
  }

  // ── Export Suite (2x PNG, Vector SVG, Markdown Outline, Mermaid) ──
  const buildStandaloneExportSvgString = (): { svgText: string; width: number; height: number } | null => {
    if (!svgRef.current) return null
    const pad = 42
    const vbX = Math.floor(layout.bounds.minX - pad)
    const vbY = Math.floor(layout.bounds.minY - pad)
    const width = Math.max(360, Math.ceil(layout.bounds.maxX - layout.bounds.minX + pad * 2))
    const height = Math.max(240, Math.ceil(layout.bounds.maxY - layout.bounds.minY + pad * 2))

    const innerGroup = svgRef.current.querySelector('g[data-rs-mind-world="true"]')
    if (!innerGroup) return null

    const clonedGroup = innerGroup.cloneNode(true) as SVGGElement
    clonedGroup.setAttribute('transform', 'translate(0, 0) scale(1)')

    // Resolve CSS custom variables so exported SVG/PNG renders crisp colors anywhere
    const computedStyle = containerRef.current ? window.getComputedStyle(containerRef.current) : null
    const primaryBg = computedStyle?.getPropertyValue('--rs-primary-bg').trim() || '#1C1917'
    const primaryFg = computedStyle?.getPropertyValue('--rs-primary-fg').trim() || '#FAF9F6'
    const surfaceBg = computedStyle?.getPropertyValue('--rs-surface').trim() || '#FFFFFF'
    const canvasBg = computedStyle?.getPropertyValue('--rs-canvas').trim() || '#F7F6F2'
    const ink1 = computedStyle?.getPropertyValue('--rs-ink-1').trim() || '#1C1917'
    const ink2 = computedStyle?.getPropertyValue('--rs-ink-2').trim() || '#57534E'

    let rawHtml = clonedGroup.outerHTML
    rawHtml = rawHtml
      .replace(/var\(--rs-primary-bg[^)]*\)/g, primaryBg)
      .replace(/var\(--rs-primary-fg[^)]*\)/g, primaryFg)
      .replace(/var\(--rs-surface[^)]*\)/g, surfaceBg)
      .replace(/var\(--rs-ink-1[^)]*\)/g, ink1)
      .replace(/var\(--rs-ink-2[^)]*\)/g, ink2)
      .replace(/var\(--rs-border-strong[^)]*\)/g, 'rgba(128,128,128,0.25)')
      .replace(/var\(--rs-accent[^)]*\)/g, '#2563EB')

    const svgText = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vbX} ${vbY} ${width} ${height}">`,
      `<rect x="${vbX}" y="${vbY}" width="${width}" height="${height}" fill="${canvasBg}" />`,
      rawHtml,
      `</svg>`,
    ].join('')

    return { svgText, width, height }
  }

  const handleExportSvg = () => {
    setExportMenuOpen(false)
    const built = buildStandaloneExportSvgString()
    if (!built) return
    const blob = new Blob([built.svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${doc.title.replace(/[\\/:*?"<>|]/g, '_')}.svg`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(t('mind.canvas.exportSvgToast'))
  }

  const handleExportPng2x = () => {
    setExportMenuOpen(false)
    const built = buildStandaloneExportSvgString()
    if (!built) return
    const img = new Image()
    const svgBlob = new Blob([built.svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = built.width * 2
      canvas.height = built.height * 2
      const ctx2d = canvas.getContext('2d')
      if (ctx2d) {
        ctx2d.scale(2, 2)
        ctx2d.drawImage(img, 0, 0, built.width, built.height)
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pngUrl = URL.createObjectURL(pngBlob)
            const a = document.createElement('a')
            a.href = pngUrl
            a.download = `${doc.title.replace(/[\\/:*?"<>|]/g, '_')}@2x.png`
            a.click()
            URL.revokeObjectURL(pngUrl)
            uiStore.showToast(t('mind.canvas.exportPngToast'))
          }
        }, 'image/png')
      }
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      uiStore.showToast(t('mind.canvas.exportPngFailToast'))
    }
    img.src = url
  }

  const handleExportMarkdown = () => {
    setExportMenuOpen(false)
    const md = serializeMindMapToMarkdown(doc)
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${doc.title.replace(/[\\/:*?"<>|]/g, '_')}${t('mind.canvas.markdownFilenameSuffix')}`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(t('mind.canvas.exportMdToast'))
  }

  const handleCopyMermaid = async () => {
    setExportMenuOpen(false)
    const saved = await rsApi.saveMindMap(doc)
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(saved.mermaid)
      uiStore.showToast(t('mind.canvas.copyMermaidToast'))
    }
  }

  const jumpToNodeExcerpt = (node: MindMapNode) => {
    void (async () => {
      let targetArchive = node.linkedArchiveId || doc.linkedArchiveId || ''
      let exactQuote = sanitizeNodeNote(node) || cleanNodeTitleText(node.text)
      let pageNumber: number | undefined
      if (node.linkedHighlightId) {
        try {
          const hlRes = await rsApi.listHighlights({ id: node.linkedHighlightId, limit: 1 })
          const matched = hlRes.highlights[0]
          if (matched) {
            targetArchive = matched.archiveId || matched.filePath || targetArchive
            exactQuote = matched.content || exactQuote
            pageNumber = matched.pageNumber
          }
        } catch {
          /* fallback */
        }
      }
      const isRealArchive = Boolean(
        // i18n-ignore: canonical standalone highlight inbox path
        targetArchive && targetArchive !== 'Library/Inbox/独立摘录卡片盒.md',
      )
      if (isRealArchive) {
        uiStore.openReaderInMiniPanel(targetArchive, exactQuote, {
          ...(pageNumber ? { pageNumber } : {}),
        })
      } else {
        uiStore.navigateToHighlights({
          subView: 'cards',
          focusHighlightId: node.linkedHighlightId,
          archiveId: null,
        })
      }
    })()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingId || editingRelId) return
    if ((e.target as HTMLElement | null)?.closest('input, textarea')) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) handleRedo()
      else handleUndo()
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      setSelectedIds(layout.boxes.map((b) => b.id))
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      handleAddChild()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      handleAddSibling()
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault()
      handleDeleteSelected()
    } else if (e.key === 'F2') {
      e.preventDefault()
      startInlineEdit(selectedId)
    } else if (e.key === ' ') {
      e.preventDefault()
      spaceHeldRef.current = true
    } else if (e.key === 'Escape') {
      setSelectedIds([selectedId])
      setLinkingFromId(null)
      setInspectorOpen(false)
      setExportMenuOpen(false)
      setNodeToolbarOpen(false)
      setPreviewNodeImage(null)
    }
  }

  const handleAttachNodeImage = useCallback(
    async (nodeId: string, file: File) => {
      try {
        const storedRef = await uploadClientImageFile(file, 1280)
        commitDocMutation((draft) => {
          const found = findNodeAnywhere(draft, nodeId)
          if (found) found.node.imageUrl = storedRef
        })
        uiStore.showToast(t('mind.canvas.nodeImgAddedToast'))
      } catch (err) {
        uiStore.showToast(err instanceof Error ? err.message : t('mind.canvas.nodeImgAddFailToast'))
      }
    },
    [commitDocMutation, uiStore, t],
  )

  const handleCanvasPaste = useCallback(
    (e: React.ClipboardEvent<HTMLElement>) => {
      const items = e.clipboardData?.items
      if (items) {
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile()
            if (file) {
              e.preventDefault()
              void handleAttachNodeImage(selectedId, file)
              return
            }
          }
        }
      }
      const fallbackFiles = Array.from(e.clipboardData?.files ?? []).filter((f) =>
        f.type.startsWith('image/'),
      )
      if (fallbackFiles[0]) {
        e.preventDefault()
        void handleAttachNodeImage(selectedId, fallbackFiles[0])
      }
    },
    [selectedId, handleAttachNodeImage],
  )

  const handleKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ') {
      spaceHeldRef.current = false
    }
  }

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-rs-canvas-overlay="true"]')) return
    if (editingId) saveInlineEdit()
    if (editingRelId) setEditingRelId(null)
    if (exportMenuOpen) setExportMenuOpen(false)
    if (nodeToolbarOpen) setNodeToolbarOpen(false)
    if (e.button !== 0) return

    containerRef.current?.focus()
    const wantMarquee =
      !spaceHeldRef.current &&
      (pointerMode === 'select' || e.shiftKey || e.metaKey || e.ctrlKey)

    if (wantMarquee && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      marqueeRef.current = {
        startX: sx,
        startY: sy,
        curX: sx,
        curY: sy,
        additive: e.shiftKey,
        baseSelection: e.shiftKey ? [...selectedIds] : [],
      }
      setMarqueeRect({ left: sx, top: sy, width: 0, height: 0 })
      return
    }

    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    }
  }

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-rs-canvas-overlay="true"], g[data-rs-node-box="true"]')) return
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const worldX = (e.clientX - rect.left - pan.x) / zoom
    const worldY = (e.clientY - rect.top - pan.y) / zoom
    handleAddFloatingTopic(worldX - 60, worldY - 20)
  }

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (marqueeRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        const cx = e.clientX - rect.left
        const cy = e.clientY - rect.top
        marqueeRef.current.curX = cx
        marqueeRef.current.curY = cy

        const left = Math.min(marqueeRef.current.startX, cx)
        const top = Math.min(marqueeRef.current.startY, cy)
        const width = Math.abs(cx - marqueeRef.current.startX)
        const height = Math.abs(cy - marqueeRef.current.startY)
        setMarqueeRect({ left, top, width, height })

        const worldMinX = (left - pan.x) / zoom
        const worldMinY = (top - pan.y) / zoom
        const worldMaxX = (left + width - pan.x) / zoom
        const worldMaxY = (top + height - pan.y) / zoom

        const hitIds = layout.boxes
          .filter(
            (b) =>
              b.x + b.w >= worldMinX &&
              b.x <= worldMaxX &&
              b.y + b.h >= worldMinY &&
              b.y <= worldMaxY,
          )
          .map((b) => b.id)

        const merged = Array.from(new Set([...marqueeRef.current.baseSelection, ...hitIds]))
        setSelectedIds(merged.length > 0 ? merged : [doc.root.id])
        return
      }

      if (panDragRef.current) {
        const dx = e.clientX - panDragRef.current.startX
        const dy = e.clientY - panDragRef.current.startY
        if (Math.hypot(dx, dy) >= 3) panDragRef.current.moved = true
        setPan({
          x: panDragRef.current.origX + dx,
          y: panDragRef.current.origY + dy,
        })
        return
      }

      if (pendingNodeDragRef.current && !dragState && containerRef.current) {
        const dx = e.clientX - pendingNodeDragRef.current.startClientX
        const dy = e.clientY - pendingNodeDragRef.current.startClientY
        if (!pendingNodeDragRef.current.isRoot && Math.hypot(dx, dy) >= 5) {
          justDraggedRef.current = true
          setNodeToolbarOpen(false)
          const rect = containerRef.current.getBoundingClientRect()
          setDragState({
            sourceId: pendingNodeDragRef.current.sourceId,
            pointerX: (e.clientX - rect.left - pan.x) / zoom,
            pointerY: (e.clientY - rect.top - pan.y) / zoom,
            dropTargetId: null,
            dropRelation: 'detach',
          })
        }
      }

      if (dragState && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        const worldX = (e.clientX - rect.left - pan.x) / zoom
        const worldY = (e.clientY - rect.top - pan.y) / zoom
        let hitBox: LayoutNodeBox | null = null
        let relation: 'child' | 'above' | 'below' | 'merge' | 'detach' = 'detach'
        let minEdgeDist = Infinity

        for (const b of layout.boxes) {
          if (b.id === dragState.sourceId) continue
          const dx = worldX < b.x ? b.x - worldX : worldX > b.x + b.w ? worldX - (b.x + b.w) : 0
          const dy = worldY < b.y ? b.y - worldY : worldY > b.y + b.h ? worldY - (b.y + b.h) : 0
          const dist = Math.hypot(dx, dy)
          if (dist < minEdgeDist) minEdgeDist = dist

          if (
            worldX >= b.x - 10 &&
            worldX <= b.x + b.w + 10 &&
            worldY >= b.y - 12 &&
            worldY <= b.y + b.h + 12
          ) {
            hitBox = b
            const relX = (worldX - b.x) / Math.max(1, b.w)
            const relY = (worldY - b.y) / Math.max(1, b.h)
            if (e.altKey || (relX >= 0.3 && relX <= 0.7 && relY >= 0.28 && relY <= 0.72)) {
              relation = 'merge'
            } else if (b.depth === 0 || b.isFloatingRoot) {
              relation = 'child'
            } else if (relY < 0.24) {
              relation = 'above'
            } else if (relY > 0.76) {
              relation = 'below'
            } else {
              relation = 'child'
            }
            break
          }
        }

        if (!hitBox) {
          relation = minEdgeDist >= 48 ? 'detach' : 'child'
        }

        setDragState((prev) =>
          prev
            ? {
                ...prev,
                pointerX: worldX,
                pointerY: worldY,
                dropTargetId: hitBox?.id ?? null,
                dropRelation: relation,
              }
            : null,
        )
      }
    }

    const onUp = () => {
      if (marqueeRef.current) {
        marqueeRef.current = null
        setMarqueeRect(null)
      }
      if (panDragRef.current) {
        if (!panDragRef.current.moved && selectedIds.length > 1) {
          setSelectedIds([selectedId])
        }
        panDragRef.current = null
      }
      pendingNodeDragRef.current = null
      if (justDraggedRef.current) {
        setTimeout(() => {
          justDraggedRef.current = false
        }, 40)
      }

      if (dragState) {
        const { sourceId, dropTargetId, dropRelation, pointerX, pointerY } = dragState
        setDragState(null)

        // 1. Detach to empty canvas as Free-Floating Topic (or reposition existing floating root)
        if (!dropTargetId && dropRelation === 'detach') {
          commitDocMutation((draft) => {
            const loc = findNodeAnywhere(draft, sourceId)
            if (!loc || sourceId === draft.root.id) return
            if (!loc.parent && loc.inFloatingIndex >= 0) {
              loc.node.freeX = Math.round(pointerX - 60)
              loc.node.freeY = Math.round(pointerY - 20)
              return
            }
            const detached = detachNodeFromDoc(draft, sourceId)
            if (!detached) return
            detached.freeX = Math.round(pointerX - 60)
            detached.freeY = Math.round(pointerY - 20)
            draft.floatingTopics = draft.floatingTopics ?? []
            draft.floatingTopics.push(detached)
          })
          uiStore.showToast(t('mind.canvas.detachedToast'))
          return
        }

        // 2. Drop onto another node: Merge / Reparent / Reorder
        if (dropTargetId && dropTargetId !== sourceId) {
          const srcFound = findNodeAnywhere(doc, sourceId)
          if (srcFound && !isDescendantOrSelf(srcFound.node, dropTargetId)) {
            commitDocMutation((draft) => {
              const moved = detachNodeFromDoc(draft, sourceId)
              if (!moved) return
              const dest = findNodeAnywhere(draft, dropTargetId)
              if (!dest) return

              if (dropRelation === 'merge') {
                const srcTitle = cleanNodeTitleText(moved.text)
                const srcNote = sanitizeNodeNote(moved)
                const destNote = sanitizeNodeNote(dest.node)
                const mergedNoteParts = [
                  ...(destNote ? [destNote] : []),
                  ...(srcTitle && srcTitle !== cleanNodeTitleText(dest.node.text) ? [`• ${srcTitle}`] : []),
                  ...(srcNote ? [srcNote] : []),
                ]
                dest.node.note = mergedNoteParts.join('\n') || undefined
                dest.node.children.push(...moved.children)
                if (!dest.node.linkedHighlightId && moved.linkedHighlightId) {
                  dest.node.linkedHighlightId = moved.linkedHighlightId
                }
                if (!dest.node.linkedArchiveId && moved.linkedArchiveId) {
                  dest.node.linkedArchiveId = moved.linkedArchiveId
                }
                if (moved.markers?.length) {
                  dest.node.markers = Array.from(new Set([...(dest.node.markers ?? []), ...moved.markers]))
                }
                setSelectedIds([dest.node.id])
                return
              }

              if (dropRelation === 'child' || !dest.parent) {
                dest.node.collapsed = false
                dest.node.children.push(moved)
              } else {
                const insertAt = dropRelation === 'above' ? dest.index : dest.index + 1
                dest.parent.children.splice(insertAt, 0, moved)
              }
            })
            if (dropRelation === 'merge') {
              uiStore.showToast(t('mind.canvas.mergedToast'))
            }
          }
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      return () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
    }
    return undefined
  }, [dragState, pan.x, pan.y, zoom, layout.boxes, doc, commitDocMutation, selectedIds.length, selectedId, uiStore, t])

  const editingBox = editingId ? layout.byId.get(editingId) : null
  const primarySelectedNode = useMemo(
    () => findNodeAnywhere(doc, selectedId)?.node ?? doc.root,
    [doc, selectedId],
  )
  const primaryCleanNote = useMemo(() => sanitizeNodeNote(primarySelectedNode), [primarySelectedNode])

  const renderedFrames = useMemo(() => {
    return (doc.groupFrames ?? [])
      .map((gf: MindGroupFrame) => {
        const matched = gf.nodeIds.map((id) => layout.byId.get(id)).filter((b): b is LayoutNodeBox => Boolean(b))
        if (matched.length === 0) return null
        const pad = gf.padding ?? 14
        const x = Math.min(...matched.map((b) => b.x)) - pad
        const y = Math.min(...matched.map((b) => b.y)) - (gf.title ? pad + 12 : pad)
        const maxX = Math.max(...matched.map((b) => b.x + b.w)) + pad
        const maxY = Math.max(...matched.map((b) => b.y + b.h)) + pad
        return {
          ...gf,
          x,
          y,
          w: maxX - x,
          h: maxY - y,
          stroke: gf.color || matched[0].branchColor,
        }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
  }, [doc.groupFrames, layout.byId])

  const renderedRelationships = useMemo(() => {
    return (doc.relationships ?? [])
      .map((rel: MindRelationship) => {
        const from = layout.byId.get(rel.fromId)
        const to = layout.byId.get(rel.toId)
        if (!from || !to) return null
        return {
          ...rel,
          ...buildRelationshipBezier(from, to),
          stroke: rel.color || '#D97706',
        }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
  }, [doc.relationships, layout.byId])

  const deletableSelectionCount = selectedIds.filter((id) => id !== doc.root.id).length

  const renderOutlineNode = (node: MindMapNode, depth: number, isFloating = false) => {
    const isSel = selectedSet.has(node.id)
    const cleanNote = sanitizeNodeNote(node)
    return (
      <div
        key={node.id}
        style={{
          marginLeft: depth === 0 ? 0 : 20,
          borderLeft: depth > 0 ? '1.5px solid var(--rs-border-strong)' : 'none',
          paddingLeft: depth > 0 ? 12 : 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          marginTop: 4,
        }}
      >
        <div
          onClick={() => selectUserNode(node.id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '5px 9px',
            borderRadius: 7,
            background: isSel ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
            border: isSel ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
          }}
        >
          {node.children.length > 0 && (
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={node.collapsed ? t('mind.canvas.outlineExpandAria') : t('mind.canvas.outlineCollapseAria')}
              title={
                node.collapsed
                  ? t('mind.canvas.outlineExpandTitle', { count: node.children.length })
                  : t('mind.canvas.outlineCollapseAria')
              }
              onClick={(e) => {
                e.stopPropagation()
                handleToggleCollapse(node.id)
              }}
              style={{ padding: '1px 5px', fontSize: 11 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={node.collapsed ? 'chevronRight' : 'chevronDown'}
                label={
                  node.collapsed
                    ? t('mind.canvas.outlineExpandLabel', { count: node.children.length })
                    : t('mind.canvas.outlineCollapseLabel')
                }
                size={11}
              />
            </button>
          )}
          {isFloating && (
            <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: 'var(--rs-accent-soft)', color: 'var(--rs-accent)' }}>
              {t('mind.canvas.floatingTopic')}
            </span>
          )}
          {(node.markers ?? []).map((mk) => {
            const def = MARKER_DEFS.find((d) => d.id === mk)
            if (!def) return null
            return (
              <span
                key={mk}
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '1px 5px',
                  borderRadius: 4,
                  background: def.bg,
                  color: def.fg,
                }}
              >
                {def.label}
              </span>
            )
          })}
          <input
            type="text"
            className="rs-input"
            value={cleanNodeTitleText(node.text)}
            onChange={(e) => {
              const v = e.target.value
              commitDocMutation((draft) => {
                const f = findNodeAnywhere(draft, node.id)
                if (f) f.node.text = v
              })
            }}
            style={{
              flex: 1,
              fontWeight: depth === 0 ? 700 : depth === 1 ? 600 : 500,
              fontSize: depth === 0 ? 14 : 12.5,
              border: 'none',
              background: 'transparent',
              padding: '2px 4px',
            }}
          />
          {(node.linkedHighlightId || node.linkedArchiveId) && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('mind.canvas.outlineJumpSourceAria')}
              title={t('mind.canvas.outlineJumpSourceAria')}
              onClick={(e) => {
                e.stopPropagation()
                jumpToNodeExcerpt(node)
              }}
              style={{ padding: '2px 7px', fontSize: 10.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="link" label={t('mind.canvas.outlineJumpSourceShort')} size={10.5} />
            </button>
          )}
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            onClick={(e) => {
              e.stopPropagation()
              handleAddChild(node.id)
            }}
            aria-label={t('mind.canvas.outlineAddChildAria')}
            title={t('mind.canvas.outlineAddChildTitle')}
            style={{ padding: '2px 6px', fontSize: 11 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('mind.canvas.outlineAddChildShort')} size={11} />
          </button>
        </div>
        {cleanNote && (
          <div style={{ marginLeft: 12, fontSize: 11.5, color: 'var(--rs-ink-2)', padding: '2px 6px' }}>
            {t('mind.canvas.outlineNotePrefix', { note: cleanNote })}
          </div>
        )}
        {!node.collapsed && node.children.map((c) => renderOutlineNode(c, depth + 1, false))}
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 6 : 10,
        height: '100%',
        minHeight: compact ? 270 : 480,
      }}
    >
      {/* Single-Row Clean Canvas & Outline Control Strip (Canvas Styles Consolidated into Popover) */}
      <div className={compact ? 'rs-subpanel-header rs-toolbar-compact' : 'rs-page-header'} style={{ paddingInline: compact ? 8 : 0, paddingTop: compact ? 4 : 0 }}>
        <div className="rs-toolbar-row" style={{ justifyContent: 'space-between' }}>
          <div className="rs-toolbar-row">
            {/* Canvas vs Outline Switch */}
            <div className="rs-segmented">
              <button
                type="button"
                className="rs-segmented-item"
                data-active={viewMode === 'canvas' ? 'true' : 'false'}
                aria-label={t('mind.canvas.viewCanvasAria')}
                title={t('mind.canvas.viewCanvasTitle')}
                onClick={() => setViewMode('canvas')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('mind.canvas.viewCanvasShort')} size={11.5} />
              </button>
              <button
                type="button"
                className="rs-segmented-item"
                data-active={viewMode === 'outline' ? 'true' : 'false'}
                aria-label={t('mind.canvas.viewOutlineAria')}
                title={t('mind.canvas.viewOutlineTitle')}
                onClick={() => setViewMode('outline')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label={t('mind.canvas.viewOutlineShort')} size={11.5} />
              </button>
            </div>

            {viewMode === 'canvas' && isToolbarItemVisible(ui, 'mindmap-toolbar', 'pointer') && (
              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={pointerMode === 'pan' ? 'true' : 'false'}
                  onClick={() => setPointerMode('pan')}
                  aria-label={t('mind.canvas.panModeAria')}
                  title={t('mind.canvas.panModeTitle', { mod: primaryModifierLabel() })}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="hand" label={t('mind.canvas.panModeShort')} size={11.5} />
                </button>
                <button
                  type="button"
                  className="rs-segmented-item"
                  data-active={pointerMode === 'select' ? 'true' : 'false'}
                  onClick={() => setPointerMode('select')}
                  aria-label={t('mind.canvas.selectModeAria')}
                  title={t('mind.canvas.selectModeTitle')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="boxSelect" label={t('mind.canvas.selectModeShort')} size={11.5} />
                </button>
              </div>
            )}

            <button
              type="button"
              className="rs-btn rs-btn-primary"
              onClick={() => handleAddChild()}
              aria-label={t('mind.canvas.addChildAria')}
              title={t('mind.canvas.addChildTitle')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('mind.canvas.addChildShort')} size={12} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              onClick={handleAddSibling}
              aria-label={t('mind.canvas.addSiblingAria')}
              title={t('mind.canvas.addSiblingTitle')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('mind.canvas.addSiblingShort')} size={11.5} />
            </button>

            {!compact && viewMode === 'canvas' && isToolbarItemVisible(ui, 'mindmap-toolbar', 'floating') && (
              <>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  onClick={() => handleAddFloatingTopic()}
                  aria-label={t('mind.canvas.addFloatingAria')}
                  title={t('mind.canvas.addFloatingTitle')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('mind.canvas.addFloatingShort')} size={11.5} />
                </button>

                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={linkingFromId ? 'true' : 'false'}
                  aria-label={t('mind.canvas.linkRelAria')}
                  onClick={() => {
                    if (linkingFromId) {
                      setLinkingFromId(null)
                    } else {
                      setLinkingFromId(selectedId)
                      uiStore.showToast(t('mind.canvas.linkRelToast'))
                    }
                  }}
                  title={t('mind.canvas.linkRelTitle')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="arrowUpRight"
                    label={linkingFromId ? t('mind.canvas.linkRelPicking') : t('mind.canvas.linkRelShort')}
                    size={11.5}
                  />
                </button>

                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('mind.canvas.groupFrameAria')}
                  onClick={handleToggleGroupFrameOnSelection}
                  title={t('mind.canvas.groupFrameTitle')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="groupFrame" label={t('mind.canvas.groupFrameShort')} size={11.5} />
                </button>
              </>
            )}

            {isToolbarItemVisible(ui, 'mindmap-toolbar', 'inspector') && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={inspectorOpen || Boolean(primaryCleanNote) ? 'true' : 'false'}
                aria-label={t('mind.canvas.inspectorAria')}
                onClick={() => setInspectorOpen((v) => !v)}
                title={t('mind.canvas.inspectorTitle')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label={t('mind.canvas.inspectorShort')} size={11.5} />
              </button>
            )}

            {viewMode === 'canvas' && isToolbarItemVisible(ui, 'mindmap-toolbar', 'canvasStyle') && (
              <div ref={styleMenuRef} style={{ position: 'relative', display: 'inline-flex' }}>
                <button
                  type="button"
                  className={styleMenuOpen ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
                  aria-expanded={styleMenuOpen}
                  aria-label={t('mind.canvas.canvasStyleAria')}
                  title={t('mind.canvas.canvasStyleTitle')}
                  onClick={() => {
                    setExportMenuOpen(false)
                    setStyleMenuOpen((v) => !v)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label={t('mind.canvas.canvasStyleShort')} size={11.5} />
                </button>

                {styleMenuOpen && (
                  <div
                    data-rs-canvas-overlay="true"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      width: 268,
                      maxWidth: 'calc(100vw - 24px)',
                      padding: 11,
                      borderRadius: 10,
                      background: 'var(--rs-surface)',
                      border: '1px solid var(--rs-border-strong)',
                      boxShadow: 'var(--rs-shadow-pop)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      zIndex: 65,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('mind.canvas.cardStyleHeading')}</span>
                      <div className="rs-controls-compact" style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {MIND_CARD_STYLE_KEYS.map((opt) => {
                          const optLabel = t(opt.labelKey)
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              className="rs-btn rs-btn-pill"
                              data-active={cardStyle === opt.id ? 'true' : 'false'}
                              aria-label={t('mind.canvas.cardStyleAria', { label: optLabel })}
                              title={optLabel}
                              onClick={() => {
                                commitDocMutation((d) => {
                                  d.cardStyle = opt.id
                                })
                              }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode === 'icon' ? 'both' : ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layout" label={optLabel} size={11} />
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, borderTop: '1px solid var(--rs-border)', paddingTop: 8 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('mind.canvas.arrangeHeading')}</span>
                      <div className="rs-segmented" style={{ width: '100%' }}>
                        {(
                          [
                            ['both', 'columns', t('mind.canvas.arrangeBoth')],
                            ['right', 'chevronRight', t('mind.canvas.arrangeRight')],
                            ['left', 'chevronLeft', t('mind.canvas.arrangeLeft')],
                          ] as const
                        ).map(([m, ic, label]) => (
                          <button
                            key={m}
                            type="button"
                            className="rs-segmented-item"
                            data-active={arrangeMode === m ? 'true' : 'false'}
                            aria-label={label}
                            title={t('mind.canvas.arrangeTitle', { label })}
                            onClick={() => commitDocMutation((d) => (d.arrangeMode = m))}
                            style={{ flex: 1, justifyContent: 'center' }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, borderTop: '1px solid var(--rs-border)', paddingTop: 8 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('mind.canvas.connectorHeading')}</span>
                      <div className="rs-segmented" style={{ width: '100%' }}>
                        {(
                          [
                            ['rounded', 'mind', t('mind.canvas.connectorRounded')],
                            ['smooth', 'wavy', t('mind.canvas.connectorSmooth')],
                            ['elbow', 'underline', t('mind.canvas.connectorElbow')],
                          ] as const
                        ).map(([c, ic, label]) => (
                          <button
                            key={c}
                            type="button"
                            className="rs-segmented-item"
                            data-active={connectorMode === c ? 'true' : 'false'}
                            aria-label={label}
                            title={t('mind.canvas.connectorTitle', { label })}
                            onClick={() => commitDocMutation((d) => (d.connectorMode = c))}
                            style={{ flex: 1, justifyContent: 'center' }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedIds.length > 1 && (
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                onClick={() => void handlePushSelectedToSynapse()}
                aria-label={t('mind.canvas.selectedPushSynapseAria', { count: selectedIds.length })}
                title={t('mind.canvas.selectedPushSynapseTitle')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="synapse"
                  label={t('mind.canvas.selectedPushSynapseLabel', { count: selectedIds.length })}
                  size={11.5}
                />
              </button>
            )}

            {deletableSelectionCount > 0 && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                onClick={handleDeleteSelected}
                aria-label={t('mind.canvas.deleteSelectedAria', { count: deletableSelectionCount })}
                title={t('mind.canvas.deleteSelectedTitle', { count: deletableSelectionCount })}
                style={{ color: 'var(--rs-danger)' }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('mind.canvas.deleteSelectedShort')} size={12} />
              </button>
            )}
          </div>

          <div className="rs-toolbar-row" style={{ gap: 4, position: 'relative' }}>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={handleUndo}
              disabled={undoStackRef.current.length === 0}
              aria-label={t('mind.canvas.undoAria')}
              title={t('mind.canvas.undoTitle', { mod: primaryModifierLabel() })}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('mind.canvas.undoShort')} size={12.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              onClick={handleRedo}
              disabled={redoStackRef.current.length === 0}
              aria-label={t('mind.canvas.redoAria')}
              title={t('mind.canvas.redoTitle', { mod: primaryModifierLabel() })}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="redo" label={t('mind.canvas.redoShort')} size={12.5} />
            </button>

            {viewMode === 'canvas' && isToolbarItemVisible(ui, 'mindmap-toolbar', 'zoom') && (
              <>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('mind.canvas.zoomOutAria')}
                  title={t('mind.canvas.zoomOutAria')}
                  onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.15).toFixed(2))))}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomOut" label={t('mind.canvas.zoomOutShort')} size={12.5} />
                </button>
                <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-2)', minWidth: 36, textAlign: 'center' }}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('mind.canvas.zoomInAria')}
                  title={t('mind.canvas.zoomInAria')}
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomIn" label={t('mind.canvas.zoomInShort')} size={12.5} />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  onClick={fitView}
                  aria-label={t('mind.canvas.fitViewAria')}
                  title={t('mind.canvas.fitViewTitle')}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fullscreen" label={t('mind.canvas.fitViewShort')} size={11.5} />
                </button>
              </>
            )}

            {!compact && isToolbarItemVisible(ui, 'mindmap-toolbar', 'export') && (
              <div ref={exportMenuRef} style={{ position: 'relative', display: 'inline-flex' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('mind.canvas.exportAria')}
                  title={t('mind.canvas.exportTitle')}
                  onClick={() => {
                    setStyleMenuOpen(false)
                    setExportMenuOpen((v) => !v)
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label={t('mind.canvas.exportShort')} size={11.5} />
                </button>
                {exportMenuOpen && (
                  <div
                    data-rs-canvas-overlay="true"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      right: 0,
                      minWidth: ui.buttonDisplayMode === 'icon' ? 56 : 178,
                      padding: 5,
                      borderRadius: 9,
                      background: 'var(--rs-surface)',
                      border: '1px solid var(--rs-border-strong)',
                      boxShadow: 'var(--rs-shadow-pop)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      zIndex: 50,
                    }}
                  >
                    <button
                      type="button"
                      className="rs-nav-item"
                      aria-label={t('mind.canvas.exportPngAria')}
                      title={t('mind.canvas.exportPngLabel')}
                      onClick={handleExportPng2x}
                      style={{ justifyContent: 'flex-start', padding: '6px 9px', fontSize: 12 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="download" label={t('mind.canvas.exportPngLabel')} size={12} />
                    </button>
                    <button
                      type="button"
                      className="rs-nav-item"
                      aria-label={t('mind.canvas.exportSvgAria')}
                      title={t('mind.canvas.exportSvgLabel')}
                      onClick={handleExportSvg}
                      style={{ justifyContent: 'flex-start', padding: '6px 9px', fontSize: 12 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="download" label={t('mind.canvas.exportSvgLabel')} size={12} />
                    </button>
                    <button
                      type="button"
                      className="rs-nav-item"
                      aria-label={t('mind.canvas.exportMdAria')}
                      title={t('mind.canvas.exportMdTitle')}
                      onClick={handleExportMarkdown}
                      style={{ justifyContent: 'flex-start', padding: '6px 9px', fontSize: 12 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="fileText" label={t('mind.canvas.exportMdLabel')} size={12} />
                    </button>
                    <button
                      type="button"
                      className="rs-nav-item"
                      aria-label={t('mind.canvas.copyMermaidLabel')}
                      title={t('mind.canvas.copyMermaidLabel')}
                      onClick={() => void handleCopyMermaid()}
                      style={{ justifyContent: 'flex-start', padding: '6px 9px', fontSize: 12 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="copy" label={t('mind.canvas.copyMermaidLabel')} size={12} />
                    </button>
                  </div>
                )}
              </div>
            )}

            <ToolbarCustomizer
              uiStore={uiStore}
              toolbarId="mindmap-toolbar"
              title={t('mind.canvas.toolbarCustomizeTitle')}
              compact
              items={TOOLBAR_REGISTRY['mindmap-toolbar'].items.map((item) => ({
                key: item.key,
                label: getToolbarItemLabel(item, locale),
              }))}
            />
          </div>
        </div>
      </div>

      {/* Mode C: Structured Indented Outline View */}
      {viewMode === 'outline' ? (
        <div
          className="rs-card rs-scroll"
          tabIndex={0}
          onPaste={handleCanvasPaste}
          style={{
            flex: 1,
            minHeight: compact ? 230 : 420,
            overflowY: 'auto',
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {renderOutlineNode(doc.root, 0, false)}
          {(doc.floatingTopics ?? []).length > 0 && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--rs-border-strong)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-3)', marginBottom: 6 }}>
                {t('mind.canvas.outlineFloatingHeader', { count: (doc.floatingTopics ?? []).length })}
              </div>
              {(doc.floatingTopics ?? []).map((ft) => renderOutlineNode(ft, 0, true))}
            </div>
          )}
        </div>
      ) : (
        /* Interactive Infinite SVG Canvas */
        <div
          ref={containerRef}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onPaste={handleCanvasPaste}
          onBlur={() => {
            spaceHeldRef.current = false
          }}
          onMouseDown={handleCanvasMouseDown}
          onDoubleClick={handleCanvasDoubleClick}
          className="rs-dot-canvas"
          style={{
            position: 'relative',
            flex: 1,
            minHeight: compact ? 230 : 420,
            borderRadius: 'var(--rs-radius-card)',
            border: '1px solid var(--rs-border)',
            overflow: 'hidden',
            outline: 'none',
            cursor: linkingFromId
              ? 'crosshair'
              : marqueeRect || pointerMode === 'select'
                ? 'crosshair'
                : panDragRef.current
                  ? 'grabbing'
                  : 'grab',
            userSelect: 'none',
          }}
        >
          <svg ref={svgRef} width="100%" height="100%" style={{ display: 'block', width: '100%', height: '100%' }}>
            <defs>
              <marker
                id="rs-rel-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#D97706" />
              </marker>
            </defs>

            <g data-rs-mind-world="true" transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* 1. Group Frames */}
              {renderedFrames.map((gf) => (
                <g key={gf.id}>
                  <rect
                    x={gf.x}
                    y={gf.y}
                    width={gf.w}
                    height={gf.h}
                    rx={12}
                    fill={`${gf.stroke}10`}
                    stroke={gf.stroke}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                  />
                  {gf.title && (
                    <text x={gf.x + 10} y={gf.y + 15} fontSize={11} fontWeight={600} fill={gf.stroke}>
                      {gf.title}
                    </text>
                  )}
                </g>
              ))}

              {/* 2. Branch Connectors */}
              {layout.edges.map((edge) => (
                <path
                  key={edge.id}
                  d={buildConnectorPath(edge, connectorMode)}
                  fill="none"
                  stroke={edge.color}
                  strokeWidth={edge.depth === 1 ? 2.35 : 1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.86}
                />
              ))}

              {/* 2.5 Cross-Branch Dashed Relationship Arrows */}
              {renderedRelationships.map((rel) => (
                <g
                  key={rel.id}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setEditingRelId(rel.id)
                    setEditRelLabel(rel.label || t('mind.canvas.relDefaultLabel'))
                  }}
                >
                  <path
                    d={rel.path}
                    fill="none"
                    stroke={rel.stroke}
                    strokeWidth={1.85}
                    strokeDasharray="6 4"
                    markerEnd="url(#rs-rel-arrow)"
                  />
                  <rect
                    x={rel.midX - 28}
                    y={rel.midY - 9}
                    width={56}
                    height={18}
                    rx={9}
                    fill="var(--rs-surface, #FFFFFF)"
                    stroke={rel.stroke}
                    strokeWidth={1}
                  />
                  <text
                    x={rel.midX}
                    y={rel.midY + 3.5}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill={rel.stroke}
                  >
                    {(rel.label || t('mind.canvas.relDefaultLabel')).slice(0, 8)}
                  </text>
                </g>
              ))}

              {/* 3. MindMap & Floating Topic Nodes */}
              {layout.boxes.map((box) => {
                const isRoot = box.depth === 0
                const isSelected = selectedSet.has(box.id)
                const isDropTarget = dragState?.dropTargetId === box.id
                const isMergeTarget = isDropTarget && dragState?.dropRelation === 'merge'
                const isFlashFocused = focusedNodeId === box.id
                const { titleLines, noteLines, markers, hasExcerptBadge } = box.metric
                const hasChildren = box.node.children.length > 0

                const collapseCircleX = box.dir === 'left' && !isRoot ? box.x - 10 : box.x + box.w + 10
                const collapseCircleY = box.y + box.h / 2

                const titleLineStep = isRoot ? 20.5 : 18.5
                const titleStartY = box.y + (isRoot ? 24 : 20)
                const noteDividerY = titleStartY + (titleLines.length - 1) * titleLineStep + 8
                const noteStartY = noteDividerY + 13

                const badgeSize = 18
                const badgeX = box.x + box.w - badgeSize - 6
                const badgeY = box.y + 6
                const markerOffsetPx = markers.length > 0 ? markers.length * 22 + 4 : 0

                return (
                  <g
                    key={box.id}
                    data-rs-node-box="true"
                    onMouseDown={(e) => {
                      e.stopPropagation()
                      containerRef.current?.focus()

                      if (linkingFromId) {
                        if (linkingFromId !== box.id) {
                          const fromId = linkingFromId
                          setLinkingFromId(null)
                          commitDocMutation((draft) => {
                            draft.relationships = draft.relationships ?? []
                            draft.relationships.push({
                              id: `rel-${Date.now().toString(36)}`,
                              fromId,
                              toId: box.id,
                              label: t('mind.canvas.relDefaultLabel'),
                            })
                          })
                          uiStore.showToast(t('mind.canvas.relCreatedToast'))
                        } else {
                          setLinkingFromId(null)
                        }
                        return
                      }

                      if (e.shiftKey || e.metaKey || e.ctrlKey) {
                        setSelectedIds((prev) =>
                          prev.includes(box.id)
                            ? prev.length > 1
                              ? prev.filter((id) => id !== box.id)
                              : prev
                            : [...prev, box.id],
                        )
                      } else if (!selectedSet.has(box.id)) {
                        selectUserNode(box.id)
                      } else if (selectedIds.length > 1 && e.detail === 1) {
                        selectUserNode(box.id)
                      }

                      if (e.button === 0) {
                        pendingNodeDragRef.current = {
                          sourceId: box.id,
                          isRoot,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                        }
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (justDraggedRef.current || linkingFromId) return
                      if (e.shiftKey || e.metaKey || e.ctrlKey) {
                        setNodeToolbarOpen(false)
                        return
                      }
                      selectUserNode(box.id)
                      setNodeToolbarOpen(true)
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      pendingNodeDragRef.current = null
                      setNodeToolbarOpen(false)
                      startInlineEdit(box.id)
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Selection / Merge / Drop Halo */}
                    {(isSelected || isDropTarget || isFlashFocused) && (
                      <rect
                        x={box.x - 3.5}
                        y={box.y - 3.5}
                        width={box.w + 7}
                        height={box.h + 7}
                        rx={isRoot ? 13 : 10}
                        fill={
                          isMergeTarget
                            ? 'rgba(217, 119, 6, 0.14)'
                            : isSelected && !isRoot
                              ? `${box.branchColor}0D`
                              : 'none'
                        }
                        stroke={
                          isMergeTarget
                            ? '#D97706'
                            : isDropTarget
                              ? '#2563EB'
                              : isRoot
                                ? 'var(--rs-accent)'
                                : box.branchColor
                        }
                        strokeWidth={isDropTarget ? 2.6 : 2}
                        strokeDasharray={isDropTarget ? '4 2' : undefined}
                        opacity={0.85}
                      />
                    )}

                    {isMergeTarget && (() => {
                      const mergeLabel = t('mind.canvas.mergeDropHint')
                      const pillW = Math.max(96, Math.ceil(measureTextPx(mergeLabel, 9.5) + 18))
                      return (
                        <g style={{ pointerEvents: 'none' }}>
                          <rect
                            x={box.x + box.w / 2 - pillW / 2}
                            y={box.y - 22}
                            width={pillW}
                            height={17}
                            rx={8.5}
                            fill="#D97706"
                          />
                          <text
                            x={box.x + box.w / 2}
                            y={box.y - 10.5}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={700}
                            fill="#FFFFFF"
                          >
                            {mergeLabel}
                          </text>
                        </g>
                      )
                    })()}

                    {isDropTarget && dragState?.dropRelation === 'above' && (
                      <line
                        x1={box.x}
                        y1={box.y - 6}
                        x2={box.x + box.w}
                        y2={box.y - 6}
                        stroke="#2563EB"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    )}
                    {isDropTarget && dragState?.dropRelation === 'below' && (
                      <line
                        x1={box.x}
                        y1={box.y + box.h + 6}
                        x2={box.x + box.w}
                        y2={box.y + box.h + 6}
                        stroke="#2563EB"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    )}

                    {/* Node Card Body (5 Selectable Card Styles) */}
                    {!isRoot && cardStyle === 'minimal-underline' ? (
                      <>
                        <rect
                          x={box.x}
                          y={box.y}
                          width={box.w}
                          height={box.h}
                          rx={6}
                          fill={isSelected ? `${box.branchColor}12` : 'transparent'}
                          stroke="none"
                        />
                        <line
                          x1={box.x}
                          y1={box.y + box.h - 1.5}
                          x2={box.x + box.w}
                          y2={box.y + box.h - 1.5}
                          stroke={box.branchColor}
                          strokeWidth={box.depth === 1 ? 2.6 : 1.9}
                          strokeLinecap="round"
                        />
                      </>
                    ) : (
                      <>
                        <rect
                          x={box.x}
                          y={box.y}
                          width={box.w}
                          height={box.h}
                          rx={
                            isRoot
                              ? cardStyle === 'filled-pill'
                                ? 18
                                : cardStyle === 'crisp-outline'
                                  ? 5
                                  : 11
                              : cardStyle === 'filled-pill'
                                ? Math.min(18, box.h / 2)
                                : cardStyle === 'crisp-outline'
                                  ? 4
                                  : cardStyle === 'compact'
                                    ? 6
                                    : 8
                          }
                          fill={
                            isRoot
                              ? 'var(--rs-primary-bg, #1C1917)'
                              : cardStyle === 'filled-pill'
                                ? `${box.branchColor}${box.depth === 1 ? '22' : '14'}`
                                : cardStyle === 'crisp-outline'
                                  ? 'var(--rs-surface, #FFFFFF)'
                                  : box.isFloatingRoot
                                    ? `${box.branchColor}18`
                                    : box.depth === 1
                                      ? `${box.branchColor}14`
                                      : 'var(--rs-surface, #FFFFFF)'
                          }
                          stroke={
                            isRoot
                              ? 'var(--rs-primary-bg, #1C1917)'
                              : cardStyle === 'crisp-outline'
                                ? box.branchColor
                                : isSelected
                                  ? box.branchColor
                                  : `${box.branchColor}66`
                          }
                          strokeWidth={
                            isRoot
                              ? 1.5
                              : cardStyle === 'crisp-outline'
                                ? isSelected
                                  ? 2.2
                                  : 1.6
                                : isSelected
                                  ? 2
                                  : 1.25
                          }
                          strokeDasharray={box.isFloatingRoot ? '5 2.5' : undefined}
                        />
                        {!isRoot && (cardStyle === 'classic' || cardStyle === 'compact') && (
                          <rect
                            x={box.dir === 'left' ? box.x + box.w - 4 : box.x}
                            y={box.y + 5}
                            width={3.5}
                            height={Math.max(10, box.h - 10)}
                            rx={2}
                            fill={box.branchColor}
                          />
                        )}
                      </>
                    )}

                    {/* XMind Priority & Status Marker Pills */}
                    {markers.map((mk, mIdx) => {
                      const mx = (isRoot ? box.x + 12 : box.x + 12) + mIdx * 21
                      const my = titleStartY - 12
                      return (
                        <g key={mk.id} style={{ pointerEvents: 'none' }}>
                          <rect x={mx} y={my} width={18} height={15} rx={4} fill={mk.bg} />
                          <text
                            x={mx + 9}
                            y={my + 11}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={700}
                            fill={mk.fg}
                          >
                            {mk.label}
                          </text>
                        </g>
                      )
                    })}

                    {/* Multi-line Node Title */}
                    {titleLines.map((ln, idx) => (
                      <text
                        key={`t-${idx}`}
                        x={
                          isRoot && markers.length === 0
                            ? box.x + box.w / 2
                            : box.x + 13 + (idx === 0 ? markerOffsetPx : 0)
                        }
                        y={titleStartY + idx * titleLineStep}
                        textAnchor={isRoot && markers.length === 0 ? 'middle' : 'start'}
                        fontSize={isRoot ? 14.5 : box.depth === 1 ? 13 : 12.2}
                        fontWeight={isRoot ? 700 : box.depth === 1 ? 600 : 500}
                        fill={isRoot ? 'var(--rs-primary-fg, #FAF9F6)' : 'var(--rs-ink-1, #1C1917)'}
                        style={{ pointerEvents: 'none' }}
                      >
                        {ln}
                      </text>
                    ))}

                    {/* Clean Multi-line Node Body Note (Never repeats title!) */}
                    {noteLines.length > 0 && (
                      <g style={{ pointerEvents: 'none' }}>
                        <line
                          x1={box.x + 12}
                          y1={noteDividerY}
                          x2={box.x + box.w - 12}
                          y2={noteDividerY}
                          stroke={isRoot ? 'rgba(255,255,255,0.22)' : 'var(--rs-border-strong, rgba(128,128,128,0.2))'}
                          strokeWidth={1}
                        />
                        {noteLines.map((nln, nIdx) => (
                          <text
                            key={`n-${nIdx}`}
                            x={isRoot ? box.x + box.w / 2 : box.x + 13}
                            y={noteStartY + nIdx * 15}
                            textAnchor={isRoot ? 'middle' : 'start'}
                            fontSize={11}
                            fontWeight={400}
                            fill={isRoot ? 'rgba(250,249,246,0.82)' : 'var(--rs-ink-2, #57534E)'}
                          >
                            {nln}
                          </text>
                        ))}
                      </g>
                    )}

                    {/* Node Attached Image Thumbnail */}
                    {box.node.imageUrl && (() => {
                      const imgW = Math.max(96, box.w - 24)
                      const imgH = cardStyle === 'compact' ? 74 : 90
                      const imgX = box.x + 12
                      const imgY =
                        noteLines.length > 0
                          ? noteStartY + (noteLines.length - 1) * 15 + 8
                          : titleStartY + (titleLines.length - 1) * titleLineStep + 9
                      const clipId = `rs-node-img-clip-${box.id}`
                      return (
                        <g
                          style={{ cursor: 'zoom-in' }}
                          onMouseDown={(e) => e.stopPropagation()}
                          onPointerDown={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation()
                            setPreviewNodeImage({
                              nodeId: box.id,
                              url: box.node.imageUrl!,
                              title: cleanNodeTitleText(box.node.text),
                            })
                          }}
                        >
                          <title>{t('mind.canvas.nodeImgTooltip')}</title>
                          <clipPath id={clipId}>
                            <rect x={imgX} y={imgY} width={imgW} height={imgH} rx={6} />
                          </clipPath>
                          <rect
                            x={imgX}
                            y={imgY}
                            width={imgW}
                            height={imgH}
                            rx={6}
                            fill="var(--rs-surface-subtle, rgba(128,128,128,0.12))"
                            stroke={isRoot ? 'rgba(255,255,255,0.25)' : 'var(--rs-border, rgba(128,128,128,0.22))'}
                            strokeWidth={1}
                          />
                          <image
                            href={resolveStoredMediaSrc(box.node.imageUrl)}
                            x={imgX}
                            y={imgY}
                            width={imgW}
                            height={imgH}
                            preserveAspectRatio="xMidYMid slice"
                            clipPath={`url(#${clipId})`}
                          />
                        </g>
                      )
                    })()}

                    {/* Bound Excerpt Pure-Icon Corner Badge (Three-state exemption: fixed icon-only) */}
                    {hasExcerptBadge && (
                      <g
                        role="button"
                        aria-label={t('mind.canvas.excerptBadgeAria')}
                        data-rs-excerpt-badge="true"
                        style={{ cursor: 'pointer' }}
                        onMouseDown={(e) => {
                          e.stopPropagation()
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          jumpToNodeExcerpt(box.node)
                        }}
                      >
                        <title>{t('mind.canvas.excerptBadgeTitle')}</title>
                        <rect
                          x={badgeX}
                          y={badgeY}
                          width={badgeSize}
                          height={badgeSize}
                          rx={5}
                          fill={isRoot ? 'rgba(255,255,255,0.2)' : `${box.branchColor}1E`}
                        />
                        <path
                          d={`M${badgeX + 6.5} ${badgeY + 11.5}L${badgeX + 12} ${badgeY + 6}M${badgeX + 8.3} ${badgeY + 6}H${badgeX + 12}V${badgeY + 9.7}M${badgeX + 7.2} ${badgeY + 6.5}H${badgeX + 5.8}C${badgeX + 5.1} ${badgeY + 6.5} ${badgeX + 4.6} ${badgeY + 7} ${badgeX + 4.6} ${badgeY + 7.7}V${badgeY + 12.2}C${badgeX + 4.6} ${badgeY + 12.9} ${badgeX + 5.1} ${badgeY + 13.4} ${badgeX + 5.8} ${badgeY + 13.4}H${badgeX + 10.3}C${badgeX + 11} ${badgeY + 13.4} ${badgeX + 11.5} ${badgeY + 12.9} ${badgeX + 11.5} ${badgeY + 12.2}V${badgeY + 10.8}`}
                          fill="none"
                          stroke={isRoot ? 'var(--rs-primary-fg, #FAF9F6)' : box.branchColor}
                          strokeWidth={1.35}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    )}

                    {/* Collapse / Expand Badge */}
                    {hasChildren && !isRoot && (
                      <g
                        onMouseDown={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleToggleCollapse(box.id)
                        }}
                      >
                        <circle
                          cx={collapseCircleX}
                          cy={collapseCircleY}
                          r={box.node.collapsed ? 9 : 7}
                          fill={box.node.collapsed ? box.branchColor : 'var(--rs-surface, #FFFFFF)'}
                          stroke={box.branchColor}
                          strokeWidth={1.5}
                        />
                        <text
                          x={collapseCircleX}
                          y={collapseCircleY + 3.5}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight={700}
                          fill={box.node.collapsed ? '#FFFFFF' : box.branchColor}
                        >
                          {box.node.collapsed ? box.hiddenDescendantCount : '−'}
                        </text>
                      </g>
                    )}
                  </g>
                )
              })}

              {/* Live Drag-to-Detach Ghost Preview */}
              {dragState && !dragState.dropTargetId && dragState.dropRelation === 'detach' && (() => {
                const detachLabel = t('mind.canvas.detachDropHint')
                const ghostW = Math.max(136, Math.ceil(measureTextPx(detachLabel, 10.5) + 22))
                return (
                  <g style={{ pointerEvents: 'none' }}>
                    <rect
                      x={dragState.pointerX - ghostW / 2}
                      y={dragState.pointerY - 18}
                      width={ghostW}
                      height={30}
                      rx={8}
                      fill="rgba(37, 99, 235, 0.14)"
                      stroke="#2563EB"
                      strokeWidth={1.6}
                      strokeDasharray="5 3"
                    />
                    <text
                      x={dragState.pointerX}
                      y={dragState.pointerY + 1}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={700}
                      fill="#2563EB"
                    >
                      {detachLabel}
                    </text>
                  </g>
                )
              })()}
            </g>
          </svg>

          {/* Hidden File Input for Node Image Upload */}
          <input
            ref={nodeImageInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              const targetId = imageTargetNodeIdRef.current || selectedId
              e.target.value = ''
              if (file && targetId) {
                void handleAttachNodeImage(targetId, file)
              }
            }}
          />

          {/* Marquee Rubberband */}
          {marqueeRect && (
            <div
              style={{
                position: 'absolute',
                left: marqueeRect.left,
                top: marqueeRect.top,
                width: marqueeRect.width,
                height: marqueeRect.height,
                border: '1.5px solid var(--rs-accent, #2563EB)',
                background: 'var(--rs-accent-soft, rgba(37, 99, 235, 0.12))',
                borderRadius: 4,
                pointerEvents: 'none',
                zIndex: 20,
              }}
            />
          )}

          {/* Dual-Row Floating Node Quick-Lookup & Action Toolbar (§4.3) */}
          {nodeToolbarOpen && selectedIds.length === 1 && !editingId && !dragState && (() => {
            const activeBox = layout.byId.get(selectedId)
            if (!activeBox) return null
            const cw = containerRef.current?.clientWidth || 640
            const ch = containerRef.current?.clientHeight || 400
            const nodeLeft = pan.x + activeBox.x * zoom
            const nodeTop = pan.y + activeBox.y * zoom
            const nodeWidth = activeBox.w * zoom
            const nodeBottom = nodeTop + activeBox.h * zoom
            const estBarW = compact ? 320 : 388
            const estBarH = 68
            const placeAbove = nodeTop >= estBarH + 14
            const rawLeft = Math.round(nodeLeft + nodeWidth / 2 - estBarW / 2)
            const clampedLeft = Math.max(8, Math.min(Math.max(8, cw - estBarW - 8), rawLeft))
            const clampedTop = placeAbove
              ? Math.max(8, Math.round(nodeTop - estBarH - 9))
              : Math.min(Math.max(8, ch - estBarH - 8), Math.round(nodeBottom + 9))

            const nodeTitle = cleanNodeTitleText(activeBox.node.text)
            const nodeNote = sanitizeNodeNote(activeBox.node)
            const nodeQueryText = nodeNote ? `${nodeTitle}\n${nodeNote}` : nodeTitle
            const launchNodeQuery = (templateId: string) => {
              uiStore.openQuickQuery({
                selectedText: nodeQueryText,
                context: doc.title,
                bookTitle: doc.title,
                archiveId: activeBox.node.linkedArchiveId || doc.linkedArchiveId,
                templateId,
                preferredEngine: 'fast-llm',
              })
            }

            return (
              <div
                data-rs-canvas-overlay="true"
                role="toolbar"
                aria-label={t('mind.canvas.nodeBarAria')}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  left: clampedLeft,
                  top: clampedTop,
                  maxWidth: 'calc(100% - 16px)',
                  zIndex: 26,
                  padding: '5px 8px',
                  borderRadius: 11,
                  background: 'var(--rs-surface)',
                  border: '1px solid var(--rs-border-strong)',
                  boxShadow: 'var(--rs-shadow-pop)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                {/* Row 1: AI Quick Lookup & Cross-Space Flow */}
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'explain') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      aria-label={t('mind.canvas.explainAria')}
                      title={t('mind.canvas.explainTitle')}
                      onClick={() => launchNodeQuery('quick-explain')}
                      style={{ padding: '3px 8px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="lightbulb" label={t('mind.canvas.explainShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'translate') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.translateAria')}
                      title={t('mind.canvas.translateTitle')}
                      onClick={() => launchNodeQuery('quick-translate')}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="translate" label={t('mind.canvas.translateShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'dictionary') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.dictAria')}
                      title={t('mind.canvas.dictTitle')}
                      onClick={() => launchNodeQuery('word-detail')}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="dictionary" label={t('mind.canvas.dictShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'syntax') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.syntaxAria')}
                      title={t('mind.canvas.syntaxTitle')}
                      onClick={() => launchNodeQuery('syntax-tree')}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="syntax" label={t('mind.canvas.syntaxShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'synapse') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.stageAria')}
                      title={t('mind.canvas.stageTitle')}
                      onClick={() => void handlePushSelectedToSynapse()}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label={t('mind.canvas.stageShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'quote') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.quoteAria')}
                      title={t('mind.canvas.quoteTitle')}
                      onClick={() => {
                        const prefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('mind.canvas.quoteFollowUpPrefix')
                        const block = t('mind.canvas.quoteBlock', {
                          quote: nodeQueryText.replace(/\n/g, '\n> '),
                          title: doc.title,
                          prefix,
                        })
                        if (onInsertToComposer) {
                          onInsertToComposer(
                            {
                              id: `mind-quote:${doc.id}:${activeBox.id}`,
                              label: t('mind.canvas.quoteComposerLabel', { title: nodeTitle.slice(0, 12) }),
                              serializedBlock: block,
                            },
                            true,
                          )
                          uiStore.showToast(t('mind.canvas.quoteInsertedToast'))
                        } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                          void navigator.clipboard.writeText(block)
                          uiStore.showToast(t('mind.canvas.quoteCopiedToast'))
                        }
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="quote" label={t('mind.canvas.quoteShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'speak') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.speakAria')}
                      title={t('mind.canvas.speakTitle')}
                      onClick={() =>
                        uiStore.playOneShotPreview({
                          id: `mind-node-tts:${activeBox.id}`,
                          title: nodeTitle,
                          sourceTitle: doc.title,
                          text: nodeQueryText,
                          ephemeral: true,
                        })
                      }
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('mind.canvas.speakShort')} size={11.5} />
                    </button>
                  )}
                </div>

                {/* Row 2: Node Structure, Note, Image & Customizer */}
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'addChild') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.addChildNodeAria')}
                      title={t('mind.canvas.addChildNodeTitle')}
                      onClick={() => {
                        setNodeToolbarOpen(false)
                        handleAddChild(activeBox.id)
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('mind.canvas.addChildNodeShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'addSibling') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.addSiblingNodeAria')}
                      title={t('mind.canvas.addSiblingNodeTitle')}
                      onClick={() => {
                        setNodeToolbarOpen(false)
                        handleAddSibling()
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('mind.canvas.addSiblingNodeShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'note') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.editNoteAria')}
                      title={t('mind.canvas.editNoteTitle')}
                      onClick={() => {
                        setNodeToolbarOpen(false)
                        startInlineEdit(activeBox.id)
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label={t('mind.canvas.editNoteShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'image') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={activeBox.node.imageUrl ? 'true' : 'false'}
                      aria-label={activeBox.node.imageUrl ? t('mind.canvas.replaceImageAria') : t('mind.canvas.uploadImageAria')}
                      title={t('mind.canvas.uploadImageTitle', { mod: primaryModifierLabel() })}
                      onClick={() => {
                        imageTargetNodeIdRef.current = activeBox.id
                        nodeImageInputRef.current?.click()
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="crop"
                        label={activeBox.node.imageUrl ? t('mind.canvas.replaceImageShort') : t('mind.canvas.uploadImageShort')}
                        size={11.5}
                      />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'nodeColor') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={nodeColorPickerOpen ? 'true' : 'false'}
                      aria-label={t('mind.canvas.nodeColorAria')}
                      title={t('mind.canvas.nodeColorTitle')}
                      onClick={() => setNodeColorPickerOpen((v) => !v)}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label={t('mind.canvas.nodeColorShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'frame') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.nodeFrameAria')}
                      title={t('mind.canvas.nodeFrameTitle')}
                      onClick={() => handleToggleGroupFrameOnSelection()}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="groupFrame" label={t('mind.canvas.nodeFrameShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'transfer') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.transferAria')}
                      title={t('mind.canvas.transferTitle')}
                      onClick={() => {
                        setNodeToolbarOpen(false)
                        uiStore.openTransferModal(
                          {
                            title: cleanNodeTitleText(activeBox.node.text),
                            content: nodeQueryText,
                            note: activeBox.node.note,
                            sourceTitle: doc.title,
                            archiveId: doc.linkedArchiveId,
                            highlightId: activeBox.node.linkedHighlightId,
                            images: activeBox.node.imageUrl ? [activeBox.node.imageUrl] : undefined,
                          },
                          'quicknote',
                        )
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('mind.canvas.transferShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'copy') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.copyNodeAria')}
                      title={t('mind.canvas.copyNodeTitle')}
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                          void navigator.clipboard.writeText(nodeQueryText)
                          uiStore.showToast(t('mind.canvas.copyNodeToast'))
                        }
                      }}
                      style={{ padding: '3px 7px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('mind.canvas.copyNodeShort')} size={11.5} />
                    </button>
                  )}
                  {isToolbarItemVisible(ui, 'mind-node-toolbar', 'delete') && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      disabled={activeBox.id === doc.root.id}
                      aria-label={t('mind.canvas.deleteNodeAria')}
                      title={activeBox.id === doc.root.id ? t('mind.canvas.deleteRootDisabledTitle') : t('mind.canvas.deleteNodeTitle')}
                      onClick={() => {
                        setNodeToolbarOpen(false)
                        handleDeleteSelected()
                      }}
                      style={{
                        padding: '3px 7px',
                        fontSize: 11,
                        color: activeBox.id === doc.root.id ? 'var(--rs-ink-3)' : 'var(--rs-danger)',
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('mind.canvas.deleteNodeShort')} size={11.5} />
                    </button>
                  )}

                  <ToolbarCustomizer
                    toolbarId="mind-node-toolbar"
                    title={t('mind.canvas.nodeToolbarCustomizeTitle')}
                    items={TOOLBAR_REGISTRY['mind-node-toolbar'].items.map((item) => ({
                      key: item.key,
                      label: getToolbarItemLabel(item, locale),
                    }))}
                    uiStore={uiStore}
                  />
                </div>

                {nodeColorPickerOpen && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      flexWrap: 'wrap',
                      paddingTop: 4,
                      borderTop: '1px solid var(--rs-border)',
                    }}
                  >
                    {(
                      [
                        ['#2563EB', t('mind.canvas.colorBlue')],
                        ['#16A34A', t('mind.canvas.colorGreen')],
                        ['#7C3AED', t('mind.canvas.colorPurple')],
                        ['#D97706', t('mind.canvas.colorAmber')],
                        ['#DC2626', t('mind.canvas.colorRed')],
                        ['#0D9488', t('mind.canvas.colorTeal')],
                      ] as const
                    ).map(([hex, cName]) => {
                      const active = activeBox.node.color?.toLowerCase() === hex.toLowerCase()
                      const showDot = ui.buttonDisplayMode !== 'text'
                      const showText = ui.buttonDisplayMode !== 'icon'
                      return (
                        <button
                          key={hex}
                          type="button"
                          aria-label={t('mind.canvas.nodeColorItemAria', { name: cName })}
                          title={t('mind.canvas.nodeColorItemTitle', { name: cName })}
                          onClick={() => {
                            commitDocMutation((draft) => {
                              const found = findNodeAnywhere(draft, activeBox.id)
                              if (found) found.node.color = hex
                            })
                            setNodeColorPickerOpen(false)
                          }}
                          style={
                            ui.buttonDisplayMode === 'icon'
                              ? {
                                  width: 17,
                                  height: 17,
                                  padding: 0,
                                  borderRadius: '50%',
                                  border: 'none',
                                  background: hex,
                                  cursor: 'pointer',
                                  boxShadow: active
                                    ? '0 0 0 2px var(--rs-surface), 0 0 0 3.5px var(--rs-ink-1)'
                                    : 'inset 0 0 0 1px rgba(0,0,0,0.14)',
                                }
                              : {
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '2px 7px',
                                  borderRadius: 999,
                                  border: active ? '1px solid var(--rs-ink-1)' : '1px solid var(--rs-border)',
                                  background: active ? 'var(--rs-surface-hover)' : 'var(--rs-surface-subtle)',
                                  color: 'var(--rs-ink-1)',
                                  fontSize: 10.5,
                                  cursor: 'pointer',
                                }
                          }
                        >
                          {showDot && (
                            <span
                              aria-hidden="true"
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: hex,
                                display: 'inline-block',
                              }}
                            />
                          )}
                          {showText && <span>{cName}</span>}
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('mind.canvas.resetColorAria')}
                      title={t('mind.canvas.resetColorTitle')}
                      onClick={() => {
                        commitDocMutation((draft) => {
                          const found = findNodeAnywhere(draft, activeBox.id)
                          if (found) delete found.node.color
                        })
                        setNodeColorPickerOpen(false)
                      }}
                      style={{ padding: '2px 6px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('mind.canvas.resetColorShort')} size={10.5} />
                    </button>
                  </div>
                )}
              </div>
            )
          })()}

          {/* Node Image Lightbox Preview & Remove Overlay */}
          {previewNodeImage && (
            <div
              data-rs-canvas-overlay="true"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setPreviewNodeImage(null)}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 34,
                background: 'rgba(15, 23, 42, 0.62)',
                backdropFilter: 'blur(3px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 16,
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  maxWidth: 'min(92%, 680px)',
                  maxHeight: '90%',
                  background: 'var(--rs-surface)',
                  border: '1px solid var(--rs-border-strong)',
                  borderRadius: 12,
                  boxShadow: 'var(--rs-shadow-pop)',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                    {previewNodeImage.title}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.replaceImageAria')}
                      title={t('mind.canvas.replaceImageFullTitle')}
                      onClick={() => {
                        imageTargetNodeIdRef.current = previewNodeImage.nodeId
                        setPreviewNodeImage(null)
                        nodeImageInputRef.current?.click()
                      }}
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label={t('mind.canvas.replaceImageFullLabel')} size={11.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('mind.canvas.removeImageAria')}
                      title={t('mind.canvas.removeImageTitle')}
                      onClick={() => {
                        const nid = previewNodeImage.nodeId
                        setPreviewNodeImage(null)
                        commitDocMutation((draft) => {
                          const found = findNodeAnywhere(draft, nid)
                          if (found) delete found.node.imageUrl
                        })
                        uiStore.showToast(t('mind.canvas.nodeImgRemovedToast'))
                      }}
                      style={{ padding: '3px 8px', fontSize: 11.5, color: 'var(--rs-danger)' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('mind.canvas.removeImageFullLabel')} size={11.5} />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('mind.canvas.closeImagePreviewAria')}
                      title={t('mind.canvas.closeImagePreviewAria')}
                      onClick={() => setPreviewNodeImage(null)}
                      style={{ padding: '3px 6px' }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={13} />
                    </button>
                  </div>
                </div>
                <img
                  src={resolveStoredMediaSrc(previewNodeImage.url)}
                  alt={previewNodeImage.title}
                  style={{
                    maxWidth: '100%',
                    maxHeight: compact ? 240 : 420,
                    objectFit: 'contain',
                    borderRadius: 8,
                    background: 'var(--rs-surface-subtle)',
                  }}
                />
              </div>
            </div>
          )}

          {/* Relationship Label Editor Popover */}
          {editingRelId && (
            <div
              data-rs-canvas-overlay="true"
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                top: 14,
                left: 14,
                zIndex: 30,
                padding: '9px 11px',
                borderRadius: 10,
                background: 'var(--rs-surface)',
                border: '1px solid var(--rs-border-strong)',
                boxShadow: 'var(--rs-shadow-pop)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <input
                type="text"
                className="rs-input"
                value={editRelLabel}
                onChange={(e) => setEditRelLabel(e.target.value)}
                placeholder={t('mind.canvas.relLabelPlaceholder')}
                style={{ width: 120, fontSize: 12, padding: '4px 8px' }}
              />
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={t('mind.canvas.saveRelLabelAria')}
                title={t('mind.canvas.saveRelLabelAria')}
                onClick={() => {
                  const targetRelId = editingRelId
                  setEditingRelId(null)
                  commitDocMutation((draft) => {
                    const hit = (draft.relationships ?? []).find((r) => r.id === targetRelId)
                    if (hit) hit.label = editRelLabel.trim() || t('mind.canvas.relDefaultLabel')
                  })
                }}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('mind.canvas.deleteRelAria')}
                title={t('mind.canvas.deleteRelTitle')}
                onClick={() => {
                  const targetRelId = editingRelId
                  setEditingRelId(null)
                  commitDocMutation((draft) => {
                    draft.relationships = (draft.relationships ?? []).filter((r) => r.id !== targetRelId)
                  })
                }}
                style={{ padding: '4px 7px', color: 'var(--rs-danger)', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('mind.canvas.deleteRelLabel')} size={11.5} />
              </button>
            </div>
          )}

          {/* Selected Node Content & Markers Inspector Card */}
          {(inspectorOpen || (!compact && Boolean(primaryCleanNote) && !editingId)) && (
            <div
              data-rs-canvas-overlay="true"
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                width: compact ? 236 : 278,
                maxHeight: 'calc(100% - 54px)',
                overflowY: 'auto',
                zIndex: 22,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--rs-surface)',
                border: '1px solid var(--rs-border-strong)',
                boxShadow: 'var(--rs-shadow-pop)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <RsIcon name="fileText" mode={ui.iconStyle} size={12.5} />
                  <span>{t('mind.canvas.inspectorHeading')}</span>
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {onCollaborateSubtree && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('mind.canvas.collabSubtreeAria')}
                      title={t('mind.canvas.collabSubtreeTitle')}
                      onClick={() => onCollaborateSubtree(primarySelectedNode)}
                      style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-accent)' }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sparkles" label={t('mind.canvas.collabSubtreeLabel')} size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('mind.canvas.editNodeAria')}
                    title={t('mind.canvas.editNodeAria')}
                    onClick={() => startInlineEdit(primarySelectedNode.id)}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label={t('common.action.edit')} size={11} />
                  </button>
                  {inspectorOpen && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('mind.canvas.closeInspectorAria')}
                      title={t('mind.canvas.closeInspectorAria')}
                      onClick={() => setInspectorOpen(false)}
                      style={{ padding: '2px 5px', fontSize: 11 }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--rs-ink-1)', lineHeight: 1.4 }}>
                {cleanNodeTitleText(primarySelectedNode.text)}
              </div>

              {/* Quick Marker Picker */}
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>{t('mind.canvas.markersPrefix')}</span>
                {MARKER_DEFS.map((mk) => {
                  const active = (primarySelectedNode.markers ?? []).includes(mk.id)
                  return (
                    <button
                      key={mk.id}
                      type="button"
                      aria-label={t('mind.canvas.markerAria', { label: mk.label })}
                      title={t('mind.canvas.markerTitle', { label: mk.label })}
                      onClick={() => handleToggleMarker(primarySelectedNode.id, mk.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: '1px 6px',
                        borderRadius: 4,
                        border: active ? `1.5px solid ${mk.bg}` : '1px solid var(--rs-border)',
                        background: active ? mk.bg : 'var(--rs-surface-subtle)',
                        color: active ? mk.fg : 'var(--rs-ink-2)',
                        fontSize: 10.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="tag" label={mk.label} size={10} />
                    </button>
                  )
                })}
              </div>

              <textarea
                rows={3}
                className="rs-input"
                value={primaryCleanNote}
                placeholder={t('mind.canvas.noteTextareaPlaceholder')}
                onChange={(e) => {
                  const val = e.target.value
                  commitDocMutation((draft) => {
                    const found = findNodeAnywhere(draft, primarySelectedNode.id)
                    if (found) {
                      found.node.note = val.trim() ? val : undefined
                    }
                  })
                }}
                style={{ width: '100%', fontSize: 12, lineHeight: 1.55, resize: 'vertical', padding: '6px 8px' }}
              />
            </div>
          )}

          {/* Inline Floating Node Editor (Double-Click) */}
          {editingBox && (
            <div
              data-rs-canvas-overlay="true"
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                left: Math.max(10, Math.min((containerRef.current?.clientWidth || 600) - 260, pan.x + editingBox.x * zoom)),
                top: Math.max(10, Math.min((containerRef.current?.clientHeight || 400) - 175, pan.y + editingBox.y * zoom)),
                minWidth: Math.max(240, editingBox.w * zoom),
                maxWidth: 330,
                zIndex: 28,
                padding: 9,
                borderRadius: 10,
                background: 'var(--rs-surface)',
                border: '1.5px solid var(--rs-accent)',
                boxShadow: 'var(--rs-shadow-pop)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <input
                type="text"
                className="rs-input"
                value={editText}
                autoFocus
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    saveInlineEdit()
                  } else if (e.key === 'Escape') {
                    setEditingId(null)
                  }
                }}
                placeholder={t('mind.canvas.editTitlePlaceholder')}
                style={{ fontSize: 12.5, fontWeight: 600, padding: '5px 8px' }}
              />
              <textarea
                rows={2}
                className="rs-input"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault()
                    saveInlineEdit()
                  } else if (e.key === 'Escape') {
                    setEditingId(null)
                  }
                }}
                placeholder={t('mind.canvas.editNotePlaceholder')}
                style={{ fontSize: 11.5, padding: '5px 8px', resize: 'vertical', lineHeight: 1.5 }}
              />

              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                {MARKER_DEFS.map((mk) => {
                  const active = (editingBox.node.markers ?? []).includes(mk.id)
                  return (
                    <button
                      key={mk.id}
                      type="button"
                      aria-label={t('mind.canvas.markerAria', { label: mk.label })}
                      title={t('mind.canvas.markerTitle', { label: mk.label })}
                      onClick={() => handleToggleMarker(editingBox.id, mk.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: '1px 5px',
                        borderRadius: 4,
                        border: active ? `1px solid ${mk.bg}` : '1px solid var(--rs-border)',
                        background: active ? mk.bg : 'var(--rs-surface-subtle)',
                        color: active ? mk.fg : 'var(--rs-ink-2)',
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="tag" label={mk.label} size={9.5} />
                    </button>
                  )
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {RAINBOW_BRANCH_PALETTE.slice(0, 6).map((hex) => (
                    <span
                      key={hex}
                      onClick={() => {
                        commitDocMutation((d) => {
                          const f = findNodeAnywhere(d, editingBox.id)
                          if (f) f.node.color = hex
                        })
                      }}
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: '50%',
                        background: hex,
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  aria-label={t('mind.canvas.finishEditAria')}
                  title={t('mind.canvas.finishEditTitle')}
                  onClick={saveInlineEdit}
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('common.action.done')} size={11} />
                </button>
              </div>
            </div>
          )}

          {!compact && (
            <div
              style={{
                position: 'absolute',
                right: 12,
                bottom: 10,
                padding: '4px 10px',
                borderRadius: 99,
                background: 'var(--rs-header-bg)',
                border: '1px solid var(--rs-border)',
                fontSize: 11,
                color: 'var(--rs-ink-3)',
                pointerEvents: 'none',
              }}
            >
              {t('mind.canvas.bottomHint')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
