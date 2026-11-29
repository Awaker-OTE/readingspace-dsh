import { useMemo, useState, useSyncExternalStore } from 'react'
import type { ArchiveItem, MindMapDoc, MindMapNode } from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, SpaceIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'

const MINI_BRANCH_COLORS = ['#2563EB', '#10B981', '#D97706', '#8B5CF6', '#EC4899', '#06B6D4']

function countMindNodes(node: MindMapNode | undefined | null): number {
  if (!node) return 0
  let total = 1
  for (const child of node.children ?? []) {
    total += countMindNodes(child)
  }
  return total
}

function collectMindText(doc: MindMapDoc): string {
  const parts: string[] = [doc.title, doc.description || '']
  const walk = (n: MindMapNode) => {
    if (n.text) parts.push(n.text)
    if (n.note) parts.push(n.note)
    for (const c of n.children ?? []) walk(c)
  }
  if (doc.root) walk(doc.root)
  for (const ft of doc.floatingTopics ?? []) walk(ft)
  return parts.join(' ').toLowerCase()
}

function serializeMindMapMarkdownOutline(doc: MindMapDoc, archiveTitle?: string): string {
  const lines: string[] = [
    `# ${doc.title}`,
    ...(archiveTitle ? [`> 关联文献：《${archiveTitle}》`] : []),
    '',
  ]
  const walk = (n: MindMapNode, depth: number) => {
    const clean = (n.text || '未命名节点').replace(/\s+/g, ' ').trim()
    if (depth === 0) {
      lines.push(`## 中心主题：${clean}`, '')
    } else {
      const indent = '  '.repeat(Math.max(0, depth - 1))
      lines.push(`${indent}- ${clean}`)
      if (n.note?.trim()) {
        lines.push(`${indent}  - 备注：${n.note.trim().replace(/\n+/g, ' ')}`)
      }
    }
    for (const c of n.children ?? []) walk(c, depth + 1)
  }
  walk(doc.root, 0)
  return lines.join('\n')
}

function serializeMindMapMermaidSource(doc: MindMapDoc): string {
  const lines = ['mindmap']
  const walk = (n: MindMapNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const safe = (n.text || '节点').replace(/[()[\]{}"`]/g, ' ').replace(/\s+/g, ' ').trim() || '节点'
    lines.push(depth === 1 ? `${pad}root((${safe}))` : `${pad}${safe}`)
    for (const c of n.children ?? []) walk(c, depth + 1)
  }
  walk(doc.root, 1)
  return lines.join('\n')
}

/**
 * Miniature SVG Structural Skeleton Preview for a MindMapDoc (#32)
 */
export function MindMapMiniPreviewSvg({ doc }: { doc: MindMapDoc }) {
  const children = doc.root?.children ?? []
  const arrange = doc.arrangeMode ?? 'both'
  const leftBranches: Array<{ node: MindMapNode; color: string }> = []
  const rightBranches: Array<{ node: MindMapNode; color: string }> = []

  children.slice(0, 8).forEach((ch, idx) => {
    const color = ch.color || MINI_BRANCH_COLORS[idx % MINI_BRANCH_COLORS.length]
    if (arrange === 'right') {
      rightBranches.push({ node: ch, color })
    } else if (arrange === 'left') {
      leftBranches.push({ node: ch, color })
    } else if (ch.dir === 'left') {
      leftBranches.push({ node: ch, color })
    } else if (ch.dir === 'right') {
      rightBranches.push({ node: ch, color })
    } else if (idx % 2 === 0) {
      rightBranches.push({ node: ch, color })
    } else {
      leftBranches.push({ node: ch, color })
    }
  })

  const cx = arrange === 'right' ? 68 : arrange === 'left' ? 192 : 130
  const cy = 54

  const renderSide = (items: Array<{ node: MindMapNode; color: string }>, dir: -1 | 1) => {
    const count = items.length
    if (count === 0) return null
    const spanY = Math.min(76, Math.max(24, (count - 1) * 22))
    const startY = cy - spanY / 2
    const stepY = count > 1 ? spanY / (count - 1) : 0

    return items.map((item, idx) => {
      const by = count === 1 ? cy : startY + idx * stepY
      const bx = cx + dir * 56
      const leafX = bx + dir * 32
      const subCount = Math.min(3, item.node.children?.length ?? 0)
      const c1x = cx + dir * 26
      const pathD = `M ${cx + dir * 22} ${cy} C ${c1x} ${cy}, ${c1x} ${by}, ${bx - dir * 16} ${by}`

      return (
        <g key={item.node.id || idx}>
          <path d={pathD} fill="none" stroke={item.color} strokeWidth="1.6" strokeOpacity="0.72" />
          <rect
            x={dir > 0 ? bx - 16 : bx - 18}
            y={by - 5.5}
            width="34"
            height="11"
            rx="4"
            fill="var(--rs-surface)"
            stroke={item.color}
            strokeWidth="1.35"
          />
          {Array.from({ length: subCount }).map((_, sIdx) => {
            const sy = by + (sIdx - (subCount - 1) / 2) * 7
            return (
              <g key={sIdx}>
                <line
                  x1={dir > 0 ? bx + 18 : bx - 18}
                  y1={by}
                  x2={leafX}
                  y2={sy}
                  stroke={item.color}
                  strokeWidth="1.1"
                  strokeOpacity="0.52"
                />
                <rect
                  x={dir > 0 ? leafX : leafX - 16}
                  y={sy - 2}
                  width="16"
                  height="4"
                  rx="2"
                  fill={item.color}
                  fillOpacity="0.45"
                />
              </g>
            )
          })}
        </g>
      )
    })
  }

  return (
    <div
      className="rs-dot-canvas"
      style={{
        height: 108,
        borderRadius: 9,
        border: '1px solid var(--rs-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <svg viewBox="0 0 260 108" width="100%" height="100%" aria-hidden="true">
        {renderSide(leftBranches, -1)}
        {renderSide(rightBranches, 1)}
        <rect
          x={cx - 24}
          y={cy - 10}
          width="48"
          height="20"
          rx="6"
          fill="var(--rs-primary-bg)"
        />
        <line
          x1={cx - 13}
          y1={cy}
          x2={cx + 13}
          y2={cy}
          stroke="var(--rs-primary-fg)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      {(doc.groupFrames?.length ?? 0) > 0 && (
        <span
          style={{
            position: 'absolute',
            top: 6,
            right: 7,
            fontSize: 9.5,
            padding: '1px 5px',
            borderRadius: 999,
            background: 'var(--rs-surface)',
            border: '1px solid var(--rs-border)',
            color: 'var(--rs-ink-3)',
          }}
        >
          外框 {doc.groupFrames!.length}
        </span>
      )}
    </div>
  )
}

/**
 * Shared Visual MindMap Preview & Batch Management Grid (#32 Plan C: Dual-Entry in Archive Tab & Mind Space)
 */
export function MindMapGalleryGrid({
  maps,
  archives,
  activeMapId,
  canDeleteInDsh,
  uiStore,
  onSelectMindMap,
  onCreateNewRequest,
  onReload,
}: {
  maps: MindMapDoc[]
  archives: ArchiveItem[]
  activeMapId?: string | null
  canDeleteInDsh: boolean
  uiStore: ReadingSpaceUiStore
  onSelectMindMap: (doc: MindMapDoc) => void
  onCreateNewRequest?: () => void
  onReload: () => Promise<void>
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [query, setQuery] = useState('')
  const [archiveFilter, setArchiveFilter] = useState<string>('all')
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const [confirmSingleDeleteId, setConfirmSingleDeleteId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const archiveById = useMemo(() => {
    const map = new Map<string, ArchiveItem>()
    for (const a of archives) map.set(a.id, a)
    return map
  }, [archives])

  const linkedArchivesInUse = useMemo(() => {
    const ids = new Set<string>()
    for (const m of maps) {
      if (m.linkedArchiveId && archiveById.has(m.linkedArchiveId)) ids.add(m.linkedArchiveId)
    }
    return Array.from(ids).map((id) => archiveById.get(id)!)
  }, [maps, archiveById])

  const filteredMaps = useMemo(() => {
    const q = query.trim().toLowerCase()
    return maps.filter((m) => {
      if (archiveFilter === '__unlinked__' && m.linkedArchiveId) return false
      if (archiveFilter !== 'all' && archiveFilter !== '__unlinked__' && m.linkedArchiveId !== archiveFilter) {
        return false
      }
      if (q && !collectMindText(m).includes(q)) return false
      return true
    })
  }, [maps, query, archiveFilter])

  const handleBatchExport = (format: 'markdown' | 'mermaid') => {
    const chosen = maps.filter((m) => selectedIds.includes(m.id))
    if (chosen.length === 0) return
    const content =
      format === 'markdown'
        ? chosen
            .map((m) =>
              serializeMindMapMarkdownOutline(
                m,
                m.linkedArchiveId ? archiveById.get(m.linkedArchiveId)?.title : undefined,
              ),
            )
            .join('\n\n---\n\n')
        : chosen
            .map((m) => `%% 导图：${m.title}\n\`\`\`mermaid\n${serializeMindMapMermaidSource(m)}\n\`\`\``)
            .join('\n\n')

    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `思维导图批量导出-${format === 'mermaid' ? 'mermaid' : '大纲'}-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(
      `已导出 ${chosen.length} 张思维导图的 ${format === 'mermaid' ? 'Mermaid 源码' : 'Markdown 大纲'}`,
    )
  }

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0 || busy || !canDeleteInDsh) return
    setBusy(true)
    try {
      const res = await rsApi.batchDeleteMindMaps(selectedIds)
      setSelectedIds([])
      setConfirmBatchDelete(false)
      await onReload()
      uiStore.showToast(`已从独立空间批量删除 ${res.removedCount} 张思维导图`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleSingleDelete = async (doc: MindMapDoc) => {
    if (busy || !canDeleteInDsh) return
    setBusy(true)
    try {
      await rsApi.deleteMindMap(doc.id)
      setConfirmSingleDeleteId(null)
      setSelectedIds((prev) => prev.filter((id) => id !== doc.id))
      await onReload()
      uiStore.showToast(`已从独立空间删除导图：《${doc.title}》`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Filter & Batch Management Bar */}
      <div
        className="rs-card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: '1 1 280px' }}>
          <input
            type="search"
            className="rs-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索导图标题、分支节点或备注关键词..."
            style={{ flex: '1 1 200px', minWidth: 0 }}
          />
          <select
            className="rs-input"
            aria-label="按关联文献筛选思维导图"
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value)}
            style={{ maxWidth: 220 }}
          >
            <option value="all">全部思维导图 ({maps.length})</option>
            <option value="__unlinked__">未关联文献的自由导图</option>
            {linkedArchivesInUse.map((a) => (
              <option key={a.id} value={a.id}>
                关联：《{a.title}》
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          {onCreateNewRequest && (
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label="前往新建或提炼导图"
              title="前往导图画布新建或从文献 AI 提炼导图"
              onClick={onCreateNewRequest}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="新建 / 提炼导图" size={12.5} />
            </button>
          )}
          <button
            type="button"
            className={batchMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            aria-label={batchMode ? '退出导图批量管理' : '批量管理思维导图'}
            title="多选思维导图进行批量导出或批量删除"
            onClick={() => {
              setBatchMode((v) => !v)
              setSelectedIds([])
              setConfirmBatchDelete(false)
            }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="checkSquare"
              label={batchMode ? '退出批量' : '批量管理'}
              size={12.5}
            />
          </button>
        </div>
      </div>

      {/* Active Multi-Select Batch Console */}
      {batchMode && (
        <div
          className="rs-card"
          style={{
            padding: '10px 14px',
            border: '1.5px solid var(--rs-accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 650, fontSize: 12.5, color: 'var(--rs-accent)' }}>
              已选 {selectedIds.length} / {filteredMaps.length} 张导图
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="全选当前导图"
              title="全选当前筛选出的全部导图"
              onClick={() => setSelectedIds(filteredMaps.map((m) => m.id))}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="全选" size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="反选当前导图"
              title="反选当前列表"
              onClick={() =>
                setSelectedIds((prev) => filteredMaps.filter((m) => !prev.includes(m.id)).map((m) => m.id))
              }
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="swap" label="反选" size={11.5} />
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="清空选择"
                title="清空已选导图"
                onClick={() => {
                  setSelectedIds([])
                  setConfirmBatchDelete(false)
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清空选择" size={11.5} />
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedIds.length === 0}
              aria-label="批量导出 Markdown 大纲"
              title="将所选导图批量导出为 Markdown 层级大纲"
              onClick={() => handleBatchExport('markdown')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label="导出大纲 (.md)" size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedIds.length === 0}
              aria-label="批量导出 Mermaid 源码"
              title="将所选导图批量导出为 Mermaid mindmap 源码"
              onClick={() => handleBatchExport('mermaid')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label="导出 Mermaid" size={11.5} />
            </button>

            {canDeleteInDsh ? (
              confirmBatchDelete ? (
                <>
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-solid"
                    disabled={selectedIds.length === 0 || busy}
                    aria-label={`确认批量删除 ${selectedIds.length} 张导图`}
                    title="确认仅从 DSH 独立空间删除所选导图（关联文献与摘录卡片保留）"
                    onClick={() => void handleBatchDelete()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="trash"
                      label={busy ? '删除中…' : `确认删除 (${selectedIds.length})`}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="取消批量删除"
                    title="取消"
                    onClick={() => setConfirmBatchDelete(false)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  disabled={selectedIds.length === 0 || busy}
                  aria-label="批量删除所选导图"
                  title="仅从 DSH 独立空间删除所选导图"
                  onClick={() => setConfirmBatchDelete(true)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="批量删除" size={11.5} />
                </button>
              )
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>外部 Obsidian 库挂载中（只读保护）</span>
            )}
          </div>
        </div>
      )}

      {filteredMaps.length === 0 ? (
        <div className="rs-card" style={{ color: 'var(--rs-ink-3)', fontSize: 12.5, padding: '20px 18px' }}>
          {maps.length === 0
            ? '当前暂无思维导图。可在思维导图空间新建空白导图，或选择任一藏书文献一键 AI 提炼结构导图。'
            : '未找到符合筛选条件的思维导图。'}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(276px, 100%), 1fr))',
            gap: 14,
          }}
        >
          {filteredMaps.map((m) => {
            const isSelected = selectedIds.includes(m.id)
            const isActive = activeMapId === m.id
            const linkedArc = m.linkedArchiveId ? archiveById.get(m.linkedArchiveId) : undefined
            const mainBranches = m.root?.children?.length ?? 0
            const totalNodes =
              countMindNodes(m.root) +
              (m.floatingTopics ?? []).reduce((sum, ft) => sum + countMindNodes(ft), 0)

            return (
              <article
                key={m.id}
                className="rs-card rs-card-interactive"
                onClick={() => {
                  if (batchMode) {
                    setSelectedIds((prev) =>
                      prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                    )
                  } else {
                    onSelectMindMap(m)
                  }
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                  border:
                    isSelected || isActive ? '1.5px solid var(--rs-accent)' : undefined,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <MindMapMiniPreviewSvg doc={m} />

                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                      {batchMode && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          style={{ margin: 0, accentColor: 'var(--rs-accent)', pointerEvents: 'none', flexShrink: 0 }}
                        />
                      )}
                      <div
                        className="rs-display"
                        title={m.title}
                        style={{
                          fontWeight: 650,
                          fontSize: 14,
                          color: 'var(--rs-ink-1)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {m.title}
                      </div>
                    </div>
                    {isActive && !batchMode && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 650,
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: 'var(--rs-accent-soft)',
                          color: 'var(--rs-accent)',
                          flexShrink: 0,
                        }}
                      >
                        当前画布
                      </span>
                    )}
                  </div>

                  <div className="rs-num" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <span>{mainBranches} 主支 · {totalNodes} 节点</span>
                    <span>·</span>
                    <span>{new Date(m.updatedAt).toLocaleDateString('zh-CN')}</span>
                  </div>

                  {linkedArc && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        aria-label={`打开关联文献 ${linkedArc.title}`}
                        title={`定位阅读关联文献：《${linkedArc.title}》`}
                        onClick={() => uiStore.navigateToReader(linkedArc.id)}
                        style={{ maxWidth: '100%', padding: '2px 8px', fontSize: 11 }}
                      >
                        <SpaceIcon uiStore={uiStore} name="reader" size={11} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          《{linkedArc.title}》
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className="rs-controls-compact"
                  onClick={(e) => e.stopPropagation()}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingTop: 4 }}
                >
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={`打开导图 ${m.title}`}
                    title={`在思维导图画布中打开《${m.title}》`}
                    onClick={() => onSelectMindMap(m)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="打开导图" size={12} />
                  </button>

                  {canDeleteInDsh &&
                    (confirmSingleDeleteId === m.id ? (
                      <span style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="rs-btn rs-btn-danger-solid"
                          disabled={busy}
                          aria-label="确认删除导图"
                          title="确认从独立空间删除此导图"
                          onClick={() => void handleSingleDelete(m)}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="确认" size={11} />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          disabled={busy}
                          aria-label="取消删除导图"
                          title="取消"
                          onClick={() => setConfirmSingleDeleteId(null)}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={`删除导图 ${m.title}`}
                        title="仅从独立空间移除此思维导图"
                        onClick={() => setConfirmSingleDeleteId(m.id)}
                        style={{ color: 'var(--rs-ink-3)' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除" size={11.5} />
                      </button>
                    ))}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
