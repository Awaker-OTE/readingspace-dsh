import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { MindMapDoc, MindMapNode } from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import { flattenMindMapNodes, MindMapNodeTreePicker } from '../spaces/CrossSpaceTransferPopover.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'

export type MindMapWritebackMode = 'append' | 'replace' | 'create_new'

export interface MindMapWritebackProposal {
  id: string
  title: string
  targetMindMapId?: string
  targetNodeId?: string
  linkedArchiveId?: string
  defaultMode?: MindMapWritebackMode
  root: MindMapNode
  seq?: number
  createdAt?: number
}

function countMindMapNodes(node: MindMapNode): number {
  let count = 1
  for (const child of node.children ?? []) {
    count += countMindMapNodes(child)
  }
  return count
}

interface WritebackBodyProps {
  uiStore: ReadingSpaceUiStore
  proposal: MindMapWritebackProposal
  onCloseModal?: () => void
}

function MindMapWritebackBody({ uiStore, proposal, onCloseModal }: WritebackBodyProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [mindMaps, setMindMaps] = useState<MindMapDoc[]>([])
  const [loadingMaps, setLoadingMaps] = useState(true)
  const [mode, setMode] = useState<MindMapWritebackMode>(() => proposal.defaultMode ?? 'append')
  const [selectedMapId, setSelectedMapId] = useState<string>(() => proposal.targetMindMapId || ui.selectedMindMapId || '')
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    () => proposal.targetNodeId || ui.focusedMindNodeId || 'root',
  )
  const [newMapTitle, setNewMapTitle] = useState<string>(() => proposal.title || proposal.root.text || 'AI 协同推演导图')
  const [expandPreview, setExpandPreview] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [appliedResult, setAppliedResult] = useState<{
    mode: MindMapWritebackMode
    mindMapId: string
    mindMapTitle: string
    mountedNodeId?: string
    undoSnapshot?: MindMapDoc
    restored?: boolean
  } | null>(null)

  const reloadMaps = useCallback(async () => {
    setLoadingMaps(true)
    try {
      const res = await rsApi.listMindMaps()
      setMindMaps(res.mindMaps)
      if (res.mindMaps.length === 0) {
        setMode('create_new')
        return
      }
      const preferredMap =
        (proposal.targetMindMapId && res.mindMaps.find((m) => m.id === proposal.targetMindMapId)) ||
        (ui.selectedMindMapId && res.mindMaps.find((m) => m.id === ui.selectedMindMapId)) ||
        res.mindMaps[0]
      if (preferredMap) {
        setSelectedMapId(preferredMap.id)
        const preferredNode =
          proposal.targetNodeId ||
          (ui.selectedMindMapId === preferredMap.id && ui.focusedMindNodeId ? ui.focusedMindNodeId : '') ||
          preferredMap.root.id
        setSelectedNodeId(preferredNode)
      }
    } catch {
      /* ignore */
    } finally {
      setLoadingMaps(false)
    }
  }, [proposal.targetMindMapId, proposal.targetNodeId, ui.focusedMindNodeId, ui.selectedMindMapId])

  useEffect(() => {
    void reloadMaps()
  }, [reloadMaps, ui.mindMapSyncSeq])

  const branchesToAppend = useMemo<MindMapNode[]>(() => {
    if (Array.isArray(proposal.root.children) && proposal.root.children.length > 0) {
      return proposal.root.children
    }
    return [proposal.root]
  }, [proposal.root])

  const totalNodes = useMemo(() => countMindMapNodes(proposal.root), [proposal.root])
  const selectedMap = mindMaps.find((m) => m.id === selectedMapId) ?? mindMaps[0]

  const handleConfirmWriteback = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      if (mode === 'create_new' || mindMaps.length === 0) {
        const cleanTitle = newMapTitle.trim() || proposal.title || 'AI 协同推演导图'
        const saved = await rsApi.saveMindMap({
          title: cleanTitle,
          linkedArchiveId: proposal.linkedArchiveId,
          root: {
            ...proposal.root,
            id: proposal.root.id || 'root',
            text: proposal.root.text || cleanTitle,
          },
        })
        uiStore.notifyMindMapMutated(saved.mindMap.id, saved.mindMap.root.id)
        uiStore.bumpRefresh()
        setAppliedResult({
          mode: 'create_new',
          mindMapId: saved.mindMap.id,
          mindMapTitle: saved.mindMap.title,
          mountedNodeId: saved.mindMap.root.id,
        })
        uiStore.revealMindMapSmart(saved.mindMap.id)
        uiStore.showToast(`已新建思维导图《${saved.mindMap.title}》`)
        return
      }

      if (!selectedMap) {
        uiStore.showToast('请先选择目标思维导图')
        return
      }

      if (mode === 'replace') {
        const res = await rsApi.attachItemToMindMapNode({
          mindMapId: selectedMap.id,
          mountAs: 'replace',
          text: proposal.root.text || selectedMap.root.text || selectedMap.title,
          replacementRoot: {
            ...proposal.root,
            id: selectedMap.root.id || 'root',
            text: proposal.root.text || selectedMap.root.text,
          },
        })
        uiStore.notifyMindMapMutated(res.mindMap.id, res.nodeId)
        uiStore.bumpRefresh()
        setAppliedResult({
          mode: 'replace',
          mindMapId: res.mindMap.id,
          mindMapTitle: res.mindMap.title,
          mountedNodeId: res.nodeId,
          undoSnapshot: res.previousDoc,
        })
        uiStore.revealMindMapSmart(res.mindMap.id, res.nodeId)
        uiStore.showToast(`已覆盖更新导图《${res.mindMap.title}》（支持在卡片上随时撤回恢复）`)
        return
      }

      // Default: append to target node
      const targetParentId = selectedNodeId || selectedMap.root.id
      const parentLabel =
        flattenMindMapNodes(selectedMap).find((n) => n.id === targetParentId)?.text ||
        selectedMap.root.text
      const res = await rsApi.attachItemToMindMapNode({
        mindMapId: selectedMap.id,
        targetNodeId: targetParentId,
        mountAs: 'child',
        text: proposal.title || proposal.root.text,
        branches: branchesToAppend,
      })
      uiStore.notifyMindMapMutated(res.mindMap.id, res.nodeId)
      uiStore.bumpRefresh()
      setAppliedResult({
        mode: 'append',
        mindMapId: res.mindMap.id,
        mindMapTitle: res.mindMap.title,
        mountedNodeId: res.nodeId,
        undoSnapshot: res.previousDoc,
      })
      uiStore.revealMindMapSmart(res.mindMap.id, res.nodeId)
      uiStore.showToast(`已将 ${branchesToAppend.length} 个推演分支挂载至《${res.mindMap.title}》→「${parentLabel}」`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleUndoWriteback = async () => {
    if (!appliedResult?.undoSnapshot || submitting) return
    setSubmitting(true)
    try {
      const restored = await rsApi.saveMindMap(appliedResult.undoSnapshot)
      uiStore.notifyMindMapMutated(restored.mindMap.id)
      uiStore.bumpRefresh()
      setAppliedResult((prev) => (prev ? { ...prev, restored: true } : null))
      uiStore.revealMindMapSmart(restored.mindMap.id)
      uiStore.showToast(`已撤回本次写回，无损恢复原导图《${restored.mindMap.title}》`)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const visibleBranches = expandPreview ? branchesToAppend : branchesToAppend.slice(0, 6)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Structure Preview Box */}
      <div
        style={{
          padding: '9px 11px',
          borderRadius: 8,
          background: 'var(--rs-surface-subtle)',
          border: '1px solid var(--rs-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-1)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RsIcon name="mind" mode={ui.iconStyle} size={13} />
            <span>中心主题：{proposal.root.text || proposal.title}</span>
          </span>
          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
            共 {branchesToAppend.length} 个主分支 · {totalNodes} 个节点
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {visibleBranches.map((b, idx) => (
            <span
              key={b.id || idx}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 8px',
                borderRadius: 6,
                background: 'var(--rs-surface)',
                border: '1px solid var(--rs-border)',
                fontSize: 11.5,
                color: 'var(--rs-ink-2)',
              }}
            >
              <strong style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}>{b.text}</strong>
              {b.children?.length > 0 && (
                <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>+{b.children.length}</span>
              )}
            </span>
          ))}
          {branchesToAppend.length > 6 && (
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={expandPreview ? '收起分支预览' : '展开全部分支预览'}
              title={expandPreview ? '收起预览' : '查看全部分支'}
              onClick={() => setExpandPreview((v) => !v)}
              style={{ padding: '2px 6px', fontSize: 11, color: 'var(--rs-accent)' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={expandPreview ? 'chevronUp' : 'chevronDown'}
                label={expandPreview ? '收起' : `展开其余 ${branchesToAppend.length - 6} 支`}
                size={11}
              />
            </button>
          )}
        </div>
      </div>

      {/* Three-Mode Segmented Authorization Selector */}
      <div className="rs-segmented" role="tablist" aria-label="思维导图写回模式" style={{ flexWrap: 'wrap' }}>
        {(
          [
            ['append', 'gitMerge', '追加到指定节点'],
            ['replace', 'refresh', '覆盖整张导图'],
            ['create_new', 'plus', '另存为新导图'],
          ] as const
        ).map(([mKey, ic, lb]) => (
          <button
            key={mKey}
            type="button"
            role="tab"
            aria-selected={mode === mKey}
            className="rs-segmented-item"
            data-active={mode === mKey ? 'true' : 'false'}
            aria-label={lb}
            title={lb}
            disabled={mKey !== 'create_new' && !loadingMaps && mindMaps.length === 0}
            onClick={() => setMode(mKey)}
            style={{ flex: '1 1 auto', justifyContent: 'center', padding: '4px 10px', fontSize: 12 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
          </button>
        ))}
      </div>

      {/* Mode Specific Configuration */}
      {mode === 'append' && mindMaps.length > 0 && (
        <MindMapNodeTreePicker
          uiStore={uiStore}
          maps={mindMaps}
          selectedMapId={selectedMap?.id || ''}
          onSelectMapId={(mapId: string) => {
            setSelectedMapId(mapId)
            const nextDoc = mindMaps.find((m) => m.id === mapId)
            setSelectedNodeId(nextDoc?.root.id || 'root')
          }}
          selectedNodeId={selectedNodeId}
          onSelectNodeId={setSelectedNodeId}
          newMapTitle={newMapTitle}
          onChangeNewMapTitle={setNewMapTitle}
          allowCreateNew={false}
        />
      )}

      {mode === 'replace' && mindMaps.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(245, 158, 11, 0.08)',
            border: '1px solid rgba(245, 158, 11, 0.32)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-1)' }}>选择要覆盖的导图：</span>
            <select
              className="rs-input"
              aria-label="选择要覆盖的目标导图"
              value={selectedMap?.id || ''}
              onChange={(e) => setSelectedMapId(e.target.value)}
              style={{ flex: 1, minWidth: 180, fontSize: 12, padding: '4px 8px' }}
            >
              {mindMaps.map((m) => (
                <option key={m.id} value={m.id}>
                  《{m.title}》
                </option>
              ))}
            </select>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
            安全保障：覆盖前会自动保存原导图完整快照，写回后可随时点击「撤回本次覆盖」一键无损恢复。
          </div>
        </div>
      )}

      {(mode === 'create_new' || mindMaps.length === 0) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)', flexShrink: 0 }}>新导图名称：</span>
          <input
            type="text"
            className="rs-input"
            value={newMapTitle}
            onChange={(e) => setNewMapTitle(e.target.value)}
            placeholder="输入新思维导图标题…"
            style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '5px 9px' }}
          />
        </div>
      )}

      {/* Applied Banner + One-Click Undo Button */}
      {appliedResult && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '7px 10px',
            borderRadius: 8,
            background: appliedResult.restored ? 'var(--rs-surface-subtle)' : 'var(--rs-accent-soft)',
            border: '1px solid var(--rs-accent)',
            fontSize: 11.5,
          }}
        >
          <span style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}>
            {appliedResult.restored
              ? `已撤回写回并恢复原导图《${appliedResult.mindMapTitle}》`
              : `已写回导图《${appliedResult.mindMapTitle}》`}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="打开导图查看"
              title="在思维导图浮窗或主空间定位查看"
              onClick={() => uiStore.revealMindMapSmart(appliedResult.mindMapId, appliedResult.mountedNodeId)}
              style={{ padding: '2px 8px', fontSize: 11 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="打开导图" size={11} />
            </button>
            {appliedResult.undoSnapshot && !appliedResult.restored && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={submitting}
                aria-label={appliedResult.mode === 'replace' ? '撤回本次覆盖' : '撤回本次写回'}
                title="一键无损恢复写回前的原思维导图"
                onClick={() => void handleUndoWriteback()}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="undo"
                  label={appliedResult.mode === 'replace' ? '撤回本次覆盖' : '撤回写回'}
                  size={11}
                />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8 }}>
        {onCloseModal && (
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label="关闭窗口"
            title="关闭"
            onClick={onCloseModal}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
          </button>
        )}
        <button
          type="button"
          className="rs-btn rs-btn-primary"
          disabled={submitting}
          aria-label={
            mode === 'replace'
              ? '确认授权覆盖导图'
              : mode === 'create_new'
                ? '确认另存为新导图'
                : '确认授权追加到节点'
          }
          title="确认授权直接写回思维导图，无需手工复制粘贴"
          onClick={() => void handleConfirmWriteback()}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="check"
            label={
              submitting
                ? '写回中…'
                : mode === 'replace'
                  ? '确认授权覆盖'
                  : mode === 'create_new'
                    ? '授权另存新导图'
                    : '确认授权写回'
            }
            size={12}
          />
        </button>
      </div>
    </div>
  )
}

export function MindMapWritebackAuthCard({
  uiStore,
  proposal,
}: {
  uiStore: ReadingSpaceUiStore
  proposal: MindMapWritebackProposal
}) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const [collapsed, setCollapsed] = useState(false)

  return (
    <section
      className="rs-root rs-card"
      aria-label={`思维导图授权写回：${proposal.title}`}
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={scheme}
      data-rs-mindmap-writeback-card={proposal.id}
      data-rs-ignore-anchor="true"
      style={{
        margin: '10px 0',
        padding: '11px 13px',
        borderRadius: 'var(--rs-radius-card, 12px)',
        border: '1px solid var(--rs-border-strong)',
        background: 'var(--rs-surface)',
        boxShadow: 'var(--rs-shadow-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span style={{ color: 'var(--rs-accent)', display: 'inline-flex' }}>
            <RsIcon name="mind" mode={ui.iconStyle} size={15} />
          </span>
          <strong style={{ fontSize: 13, color: 'var(--rs-ink-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            思维导图授权写回 · {proposal.title}
          </strong>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-label={collapsed ? '展开写回面板' : '收起写回面板'}
          title={collapsed ? '展开' : '收起'}
          onClick={() => setCollapsed((v) => !v)}
          style={{ padding: '2px 7px', fontSize: 11.5 }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon={collapsed ? 'chevronDown' : 'chevronUp'}
            label={collapsed ? '展开' : '收起'}
            size={11.5}
          />
        </button>
      </div>

      {!collapsed && <MindMapWritebackBody uiStore={uiStore} proposal={proposal} />}
    </section>
  )
}

export function MindMapWritebackModal({
  uiStore,
  proposal,
  onClose,
}: {
  uiStore: ReadingSpaceUiStore
  proposal: MindMapWritebackProposal | null
  onClose: () => void
}) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)

  useEffect(() => {
    if (!proposal || typeof window === 'undefined') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [proposal, onClose])

  if (!proposal || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="rs-root"
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={scheme}
      data-rs-ignore-anchor="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10760,
        background: 'rgba(15, 23, 42, 0.48)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="rs-card"
        role="dialog"
        aria-modal="true"
        aria-label="思维导图三模式授权写回"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(620px, 95vw)',
          maxHeight: '88vh',
          overflowY: 'auto',
          padding: '14px 16px',
          background: 'var(--rs-surface)',
          border: '1px solid var(--rs-border-strong)',
          borderRadius: 'var(--rs-radius-card, 12px)',
          boxShadow: 'var(--rs-shadow-pop)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 650, fontSize: 14.5 }}>
            <RsIcon name="mind" mode={ui.iconStyle} size={15.5} />
            <span>思维导图三模式授权写回</span>
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label="关闭写回弹窗"
            title="关闭"
            onClick={onClose}
            style={{ padding: '4px 6px' }}
          >
            <RsIcon name="close" mode={ui.iconStyle} size={14} />
          </button>
        </div>

        <MindMapWritebackBody uiStore={uiStore} proposal={proposal} onCloseModal={onClose} />
      </div>
    </div>,
    document.body,
  )
}
