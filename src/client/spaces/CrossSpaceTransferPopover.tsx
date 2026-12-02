import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type {
  ArchiveItem,
  HighlightColor,
  MindMapDoc,
  MindMapNode,
  TodoPriorityLevel,
  VisualChartKind,
} from '../../core/types.ts'
import { extractStandaloneSvgFromWidget } from '../../core/visual-widget.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'
import { ArchivePickerPopover } from './ArchivePickerPopover.tsx'
import { MediaAttachmentStrip, MediaUploadButton } from './HighlightImageLightbox.tsx'
import {
  DEFAULT_HIGHLIGHT_PALETTE,
  resolveColorToken,
  resolveSwatchDisplayColor,
} from './shared-styles.ts'

export type TransferDestKind =
  | 'mind'
  | 'archiveComment'
  | 'quicknote'
  | 'synapse'
  | 'highlight'
  | 'chart'

export interface CrossSpaceTransferPayload {
  title: string
  content: string
  quote?: string
  note?: string
  images?: string[]
  archiveId?: string
  highlightId?: string
  sourceTitle?: string
  sourceUrl?: string
  tags?: string[]
  widgetCode?: string
  widgetKind?: VisualChartKind
  branches?: MindMapNode[]
}

export function widgetCodeToSvgDataUrl(widgetCode?: string, title = '可视画布'): string | undefined {
  if (!widgetCode?.trim()) return undefined
  const extracted = extractStandaloneSvgFromWidget(widgetCode, title).trim()
  if (!extracted.toLowerCase().startsWith('<svg')) return undefined
  return `data:image/svg+xml;utf8,${encodeURIComponent(extracted)}`
}

export interface FlatMindNodeOption {
  id: string
  text: string
  depth: number
  pathText: string
  isFloating?: boolean
}

export function flattenMindMapNodes(doc: MindMapDoc | null | undefined): FlatMindNodeOption[] {
  if (!doc?.root) return []
  const out: FlatMindNodeOption[] = []
  const walk = (node: MindMapNode, depth: number, trail: string[], isFloating = false) => {
    const clean = (node.text || '未命名节点').replace(/\*\*([^*]+)\*\*/g, '$1').trim() || '未命名节点'
    const nextTrail = [...trail, clean]
    out.push({
      id: node.id,
      text: clean,
      depth,
      pathText: nextTrail.join(' / '),
      isFloating,
    })
    for (const c of node.children ?? []) {
      walk(c, depth + 1, nextTrail, isFloating)
    }
  }
  walk(doc.root, 0, [], false)
  for (const ft of doc.floatingTopics ?? []) {
    walk(ft, 0, ['自由主题'], true)
  }
  return out
}

export function MindMapNodeTreePicker({
  uiStore,
  maps,
  selectedMapId,
  onSelectMapId,
  selectedNodeId,
  onSelectNodeId,
  newMapTitle,
  onChangeNewMapTitle,
  allowCreateNew = true,
  maxTreeHeight = 196,
}: {
  uiStore: ReadingSpaceUiStore
  maps: ReadonlyArray<MindMapDoc>
  selectedMapId: string
  onSelectMapId: (id: string) => void
  selectedNodeId: string
  onSelectNodeId: (nodeId: string) => void
  newMapTitle: string
  onChangeNewMapTitle: (val: string) => void
  allowCreateNew?: boolean
  maxTreeHeight?: number
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [nodeQuery, setNodeQuery] = useState('')
  const isCreatingNew = selectedMapId === '__new__'
  const activeDoc = useMemo(
    () => maps.find((m) => m.id === selectedMapId) ?? null,
    [maps, selectedMapId],
  )
  const allNodes = useMemo(() => flattenMindMapNodes(activeDoc), [activeDoc])
  const filteredNodes = useMemo(() => {
    const q = nodeQuery.trim().toLowerCase()
    if (!q) return allNodes
    return allNodes.filter(
      (n) => n.text.toLowerCase().includes(q) || n.pathText.toLowerCase().includes(q),
    )
  }, [allNodes, nodeQuery])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          className="rs-input"
          aria-label="选择目标思维导图"
          value={selectedMapId}
          onChange={(e) => {
            const nextId = e.target.value
            onSelectMapId(nextId)
            const hit = maps.find((m) => m.id === nextId)
            if (hit) onSelectNodeId(hit.root.id)
          }}
          style={{ flex: '1 1 200px', fontSize: 12.5, fontWeight: 600 }}
        >
          {maps.map((m) => (
            <option key={m.id} value={m.id}>
              《{m.title}》
            </option>
          ))}
          {allowCreateNew && <option value="__new__">+ 新建思维导图…</option>}
        </select>
      </div>

      {isCreatingNew ? (
        <input
          type="text"
          className="rs-input"
          value={newMapTitle}
          onChange={(e) => onChangeNewMapTitle(e.target.value)}
          placeholder="输入新思维导图标题…"
          style={{ fontSize: 12.5 }}
        />
      ) : activeDoc ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: 8,
            borderRadius: 9,
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
          }}
        >
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <RsIcon
              name="search"
              mode={ui.iconStyle}
              size={12.5}
              style={{ position: 'absolute', left: 9, color: 'var(--rs-ink-3)', pointerEvents: 'none' }}
            />
            <input
              type="search"
              className="rs-input"
              value={nodeQuery}
              onChange={(e) => setNodeQuery(e.target.value)}
              placeholder="搜索导图内具体节点名称或路径…"
              style={{ width: '100%', paddingLeft: 28, fontSize: 12, height: 28 }}
            />
          </div>

          <div
            role="listbox"
            aria-label="思维导图节点树"
            style={{
              maxHeight: maxTreeHeight,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {filteredNodes.map((n) => {
              const selected = n.id === selectedNodeId
              return (
                <button
                  key={n.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  title={n.pathText}
                  onClick={() => onSelectNodeId(n.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    width: '100%',
                    textAlign: 'left',
                    padding: `5px 8px 5px ${8 + Math.min(5, n.depth) * 14}px`,
                    borderRadius: 6,
                    border: selected ? '1px solid var(--rs-accent)' : '1px solid transparent',
                    background: selected ? 'var(--rs-accent-soft)' : 'transparent',
                    color: selected ? 'var(--rs-accent)' : 'var(--rs-ink-1)',
                    fontWeight: selected || n.depth === 0 ? 600 : 450,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <RsIcon
                      name={n.depth === 0 ? 'mind' : 'chevronRight'}
                      mode={ui.iconStyle}
                      size={11.5}
                      style={{ flexShrink: 0, opacity: 0.78 }}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.text}
                    </span>
                  </span>
                  {n.depth === 0 && !n.isFloating && (
                    <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', flexShrink: 0 }}>根节点</span>
                  )}
                  {n.isFloating && (
                    <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', flexShrink: 0 }}>自由主题</span>
                  )}
                </button>
              )
            })}
            {filteredNodes.length === 0 && (
              <div style={{ padding: '10px 8px', fontSize: 12, color: 'var(--rs-ink-3)', textAlign: 'center' }}>
                未找到匹配的导图节点
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

const DEST_TABS: ReadonlyArray<{ id: TransferDestKind; label: string; icon: RsIconName }> = [
  { id: 'mind', label: '导图节点', icon: 'mind' },
  { id: 'archiveComment', label: '文献批注', icon: 'reader' },
  { id: 'quicknote', label: '闪念待办', icon: 'lightbulb' },
  { id: 'synapse', label: '速记板', icon: 'synapse' },
  { id: 'highlight', label: '独立卡片', icon: 'highlights' },
  { id: 'chart', label: '可视画布', icon: 'charts' },
]

export function CrossSpaceTransferModal({
  uiStore,
}: {
  uiStore: ReadingSpaceUiStore
}) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const req = ui.transferModal

  const [dest, setDest] = useState<TransferDestKind>('mind')
  const [maps, setMaps] = useState<MindMapDoc[]>([])
  const [archives, setArchives] = useState<ArchiveItem[]>([])
  const [selectedMapId, setSelectedMapId] = useState<string>('')
  const [selectedNodeId, setSelectedNodeId] = useState<string>('root')
  const [mindMountAs, setMindMountAs] = useState<'child' | 'note'>('child')
  const [newMapTitle, setNewMapTitle] = useState<string>('')

  const [targetArchiveId, setTargetArchiveId] = useState<string>('')
  const [noteDraft, setNoteDraft] = useState<string>('')
  const [titleDraft, setTitleDraft] = useState<string>('')
  const [attachedImages, setAttachedImages] = useState<string[]>([])
  const [qnKind, setQnKind] = useState<'note' | 'todo'>('note')
  const [todoPriority, setTodoPriority] = useState<TodoPriorityLevel>('none')
  const [synapsePinned, setSynapsePinned] = useState<boolean>(false)
  const [hlColor, setHlColor] = useState<HighlightColor>('yellow')
  const [tagInput, setTagInput] = useState<string>('')
  const [submitting, setSubmitting] = useState<boolean>(false)

  useEffect(() => {
    if (!req) return
    const { payload, initialDest } = req
    setDest(initialDest ?? 'mind')
    setTitleDraft(payload.title || payload.content.slice(0, 32) || '跨空间流转条目')
    setNoteDraft(payload.note || '')
    const autoChartImg =
      (!payload.images || payload.images.length === 0) && payload.widgetCode
        ? widgetCodeToSvgDataUrl(payload.widgetCode, payload.title)
        : undefined
    setAttachedImages(
      payload.images && payload.images.length > 0
        ? [...payload.images]
        : autoChartImg
          ? [autoChartImg]
          : [],
    )
    setNewMapTitle(payload.sourceTitle ? `${payload.sourceTitle} 导图` : payload.title.slice(0, 28) || '新建思维导图')
    setTagInput((payload.tags ?? []).join(', '))

    void Promise.all([rsApi.listMindMaps(), rsApi.listArchives()]).then(([mRes, aRes]) => {
      setMaps(mRes.mindMaps)
      setArchives(aRes.archives)

      const rememberedMap =
        mRes.mindMaps.find((m) => m.id === ui.selectedMindMapId) ??
        (payload.archiveId ? mRes.mindMaps.find((m) => m.linkedArchiveId === payload.archiveId) : undefined) ??
        mRes.mindMaps[0]
      if (rememberedMap) {
        setSelectedMapId(rememberedMap.id)
        const flat = flattenMindMapNodes(rememberedMap)
        const rememberedNode =
          ui.focusedMindNodeId && flat.some((n) => n.id === ui.focusedMindNodeId)
            ? ui.focusedMindNodeId
            : rememberedMap.root.id
        setSelectedNodeId(rememberedNode)
      } else {
        setSelectedMapId('__new__')
        setSelectedNodeId('root')
      }

      const defaultArc =
        (payload.archiveId && aRes.archives.find((a) => a.id === payload.archiveId)?.id) ||
        (ui.readerTarget && aRes.archives.find((a) => a.id === ui.readerTarget || a.notePath === ui.readerTarget)?.id) ||
        aRes.archives[0]?.id ||
        ''
      setTargetArchiveId(defaultArc)
    })
  }, [req, ui.selectedMindMapId, ui.focusedMindNodeId, ui.readerTarget])

  useEffect(() => {
    if (!req) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') uiStore.closeTransferModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [req, uiStore])

  const rememberedQuickTarget = useMemo(() => {
    if (maps.length === 0) return null
    const mapDoc = maps.find((m) => m.id === ui.selectedMindMapId) ?? maps[0]
    if (!mapDoc) return null
    const flat = flattenMindMapNodes(mapDoc)
    const nodeHit =
      (ui.focusedMindNodeId ? flat.find((n) => n.id === ui.focusedMindNodeId) : undefined) ?? flat[0]
    if (!nodeHit) return null
    return { mapDoc, nodeHit }
  }, [maps, ui.selectedMindMapId, ui.focusedMindNodeId])

  const executeMindTransfer = useCallback(
    async (overrideMapId?: string, overrideNodeId?: string) => {
      if (!req || submitting) return
      setSubmitting(true)
      try {
        const { payload } = req
        let finalImg = attachedImages[0]
        if (finalImg && finalImg.startsWith('data:')) {
          try {
            const uploaded = await rsApi.uploadMediaAsset(finalImg)
            if (uploaded.assetPath) finalImg = uploaded.assetPath
          } catch {
            /* keep dataUrl */
          }
        }
        const effectiveMapId = overrideMapId ?? selectedMapId
        const res = await rsApi.attachItemToMindMapNode({
          mindMapId: effectiveMapId === '__new__' ? undefined : effectiveMapId,
          newMapTitle: effectiveMapId === '__new__' ? newMapTitle.trim() || titleDraft.trim() || '新建思维导图' : undefined,
          targetNodeId: overrideNodeId ?? selectedNodeId,
          mountAs: mindMountAs,
          text: titleDraft.trim() || payload.content.slice(0, 38),
          note: noteDraft.trim() || (payload.content !== titleDraft.trim() ? payload.content.slice(0, 260) : undefined),
          imageUrl: finalImg,
          linkedHighlightId: payload.highlightId,
          linkedArchiveId: payload.archiveId,
          branches: mindMountAs === 'child' ? payload.branches : undefined,
        })
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.revealMindMapSmart(res.mindMap.id, res.nodeId)
        uiStore.showToast(`已定点挂入思维导图《${res.mindMap.title}》`)
      } catch (err) {
        uiStore.showToast(err instanceof Error ? err.message : '挂入导图失败')
      } finally {
        setSubmitting(false)
      }
    },
    [req, submitting, attachedImages, selectedMapId, newMapTitle, titleDraft, selectedNodeId, mindMountAs, noteDraft, uiStore],
  )

  const handleConfirm = async () => {
    if (!req || submitting) return
    if (dest === 'mind') {
      await executeMindTransfer()
      return
    }
    setSubmitting(true)
    try {
      const { payload } = req
      const parsedTags = tagInput
        .split(/[,，\s#]+/)
        .map((t) => t.trim())
        .filter(Boolean)

      const persistedImages: string[] = []
      for (const img of attachedImages) {
        if (img.startsWith('data:')) {
          try {
            const up = await rsApi.uploadMediaAsset(img)
            persistedImages.push(up.assetPath || img)
          } catch {
            persistedImages.push(img)
          }
        } else {
          persistedImages.push(img)
        }
      }

      if (dest === 'archiveComment') {
        const arc = archives.find((a) => a.id === targetArchiveId)
        if (!arc) {
          uiStore.showToast('请先选择要挂接批注的目标文献')
          setSubmitting(false)
          return
        }
        await rsApi.upsertHighlight({
          archiveId: arc.id,
          filePath: arc.notePath,
          sourceTitle: arc.title,
          cardTitle: titleDraft.trim() || undefined,
          content: payload.quote || payload.content || titleDraft.trim(),
          color: hlColor,
          tags: parsedTags,
          images: persistedImages.length > 0 ? persistedImages : undefined,
          comment: noteDraft.trim() || undefined,
        })
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.showToast(`已挂接为《${arc.title}》的文献批注卡`)
        return
      }

      if (dest === 'quicknote') {
        await rsApi.upsertQuickNote({
          kind: qnKind,
          priority: qnKind === 'todo' ? todoPriority : 'none',
          linkedArchiveId: payload.archiveId,
          linkedHighlightId: payload.highlightId,
          title: titleDraft.trim() || payload.content.slice(0, 28),
          content: [payload.content, noteDraft.trim()].filter(Boolean).join('\n\n'),
          tags: parsedTags.length > 0 ? parsedTags : [qnKind === 'todo' ? '待办' : '闪念'],
          images: persistedImages.length > 0 ? persistedImages : undefined,
        })
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.showToast(qnKind === 'todo' ? '已流转为阅读待办' : '已流转为灵感闪念')
        return
      }

      if (dest === 'synapse') {
        const res = await rsApi.upsertSynapse({
          title: titleDraft.trim() || payload.content.slice(0, 28),
          content: [payload.content, noteDraft.trim()].filter(Boolean).join('\n\n'),
          sourceTitle: payload.sourceTitle,
          sourceRef: payload.sourceUrl,
          pinned: synapsePinned,
          selected: true,
          tags: parsedTags,
          images: persistedImages.length > 0 ? persistedImages : undefined,
        })
        uiStore.closeTransferModal()
        uiStore.setBadges(ui.totalHighlightsBadge, res.synapsePrompts.length)
        uiStore.bumpRefresh()
        uiStore.revealSynapseSmart()
        uiStore.showToast('已加入速记')
        return
      }

      if (dest === 'highlight') {
        await rsApi.upsertHighlight({
          filePath: 'Library/Inbox/独立摘录卡片盒.md',
          sourceTitle: payload.sourceTitle || '跨空间沉淀',
          sourceUrl: payload.sourceUrl,
          cardTitle: titleDraft.trim() || undefined,
          content: payload.content || titleDraft.trim(),
          color: hlColor,
          tags: parsedTags,
          images: persistedImages.length > 0 ? persistedImages : undefined,
          comment: noteDraft.trim() || undefined,
        })
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.showToast('已创建独立摘录卡片')
        return
      }

      if (dest === 'chart') {
        let code = payload.widgetCode?.trim() || ''
        if (!code && attachedImages[0]) {
          const imgSrc = attachedImages[0]
          if (imgSrc.startsWith('data:image/svg+xml')) {
            const idx = imgSrc.indexOf(',')
            code = idx >= 0 ? decodeURIComponent(imgSrc.slice(idx + 1)) : ''
          } else if (imgSrc.startsWith('data:image/')) {
            code = `<div style="padding:12px;text-align:center"><img src="${imgSrc}" alt="${(titleDraft || '图解').replace(/"/g, '&quot;')}" style="max-width:100%;height:auto;border-radius:8px" /></div>`
          }
        }
        if (!code) {
          code = `<div style="padding:16px;border-radius:10px;background:var(--color-background-secondary);border:1px solid var(--color-border-tertiary)"><h3 style="margin:0 0 8px;font-size:15px">${(titleDraft || '要点卡片').replace(/</g, '&lt;')}</h3><p style="margin:0;white-space:pre-wrap;font-size:13px">${(payload.content || '').slice(0, 600).replace(/</g, '&lt;')}</p></div>`
        }
        const saved = await rsApi.saveVisualChart({
          title: titleDraft.trim() || '跨空间收藏图解',
          summary: noteDraft.trim() || payload.content.slice(0, 120),
          kind: payload.widgetKind ?? 'summary',
          widgetCode: code,
          starred: true,
          sourceKind: 'manual_import',
          tags: parsedTags.length > 0 ? parsedTags : ['跨空间流转'],
        })
        uiStore.syncVisualChartCatalogMeta(saved.visualCharts, saved.dismissedVisualWidgetIds)
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.showToast('已存入可视画布收藏图表库')
      }
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : '流转保存失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (!req || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="rs-root"
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={scheme}
      data-rs-ignore-anchor="true"
      role="dialog"
      aria-modal="true"
      aria-label="跨板块定点流转与加入导图节点"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={() => uiStore.closeTransferModal()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10820,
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
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(540px, calc(100vw - 24px))',
          maxHeight: 'min(86dvh, 720px)',
          overflowY: 'auto',
          padding: 14,
          borderRadius: 14,
          background: 'var(--rs-surface)',
          color: 'var(--rs-ink-1)',
          border: '1px solid var(--rs-border-strong)',
          boxShadow: 'var(--rs-shadow-pop)',
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 650, fontSize: 14 }}>
            <RsIcon name="gitMerge" mode={ui.iconStyle} size={15} />
            <span>定点流转 / 加入到目标板块</span>
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label="关闭流转窗口"
            title="关闭 (Esc)"
            onClick={() => uiStore.closeTransferModal()}
            style={{ padding: 4 }}
          >
            <RsIcon name="close" mode={ui.iconStyle} size={14} />
          </button>
        </div>

        {/* 6 Destination Tabs */}
        <div className="rs-segmented" role="tablist" aria-label="目标板块选择" style={{ flexWrap: 'wrap' }}>
          {DEST_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={dest === t.id}
              aria-label={t.label}
              title={`投递至：${t.label}`}
              className="rs-segmented-item"
              data-active={dest === t.id ? 'true' : 'false'}
              onClick={() => setDest(t.id)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={t.icon} label={t.label} size={11.5} />
            </button>
          ))}
        </div>

        {/* Smart Memory 1-Click Bar for MindMap Node */}
        {dest === 'mind' && rememberedQuickTarget && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '7px 10px',
              borderRadius: 9,
              background: 'var(--rs-accent-soft)',
              border: '1px solid var(--rs-accent)',
            }}
          >
            <div style={{ fontSize: 11.5, minWidth: 0, flex: '1 1 200px' }}>
              <span style={{ color: 'var(--rs-ink-2)' }}>智能记忆节点：</span>
              <strong style={{ color: 'var(--rs-accent)' }}>
                《{rememberedQuickTarget.mapDoc.title}》 → {rememberedQuickTarget.nodeHit.text}
              </strong>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={submitting}
              aria-label="一键直投记忆节点"
              title="无需展开选择，直接挂入最近操作的导图与节点"
              onClick={() =>
                void executeMindTransfer(
                  rememberedQuickTarget.mapDoc.id,
                  rememberedQuickTarget.nodeHit.id,
                )
              }
              style={{ padding: '4px 10px', fontSize: 11.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="一键直投此节点" size={11.5} />
            </button>
          </div>
        )}

        {/* Destination-Specific Controls */}
        {dest === 'mind' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>选择目标导图与具体节点</span>
              <div className="rs-segmented">
                {(
                  [
                    ['child', 'plus', '作为子节点挂入'],
                    ['note', 'pencil', '并入节点备注/附图'],
                  ] as const
                ).map(([mKey, ic, lb]) => (
                  <button
                    key={mKey}
                    type="button"
                    className="rs-segmented-item"
                    data-active={mindMountAs === mKey ? 'true' : 'false'}
                    aria-label={lb}
                    title={lb}
                    onClick={() => setMindMountAs(mKey)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11} />
                  </button>
                ))}
              </div>
            </div>
            <MindMapNodeTreePicker
              uiStore={uiStore}
              maps={maps}
              selectedMapId={selectedMapId}
              onSelectMapId={setSelectedMapId}
              selectedNodeId={selectedNodeId}
              onSelectNodeId={setSelectedNodeId}
              newMapTitle={newMapTitle}
              onChangeNewMapTitle={setNewMapTitle}
            />
          </>
        )}

        {dest === 'archiveComment' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>选择要挂接批注的目标文献</span>
            <ArchivePickerPopover
              ui={ui}
              archives={archives}
              value={targetArchiveId}
              onChange={setTargetArchiveId}
              placeholder="搜索并选择目标文献…"
              ariaLabel="选择挂接批注的目标文献"
              fullWidth
            />
          </div>
        )}

        {dest === 'quicknote' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div className="rs-segmented">
              {(
                [
                  ['note', 'lightbulb', '灵感闪念'],
                  ['todo', 'checkSquare', '阅读待办'],
                ] as const
              ).map(([k, ic, lb]) => (
                <button
                  key={k}
                  type="button"
                  className="rs-segmented-item"
                  data-active={qnKind === k ? 'true' : 'false'}
                  aria-label={lb}
                  title={lb}
                  onClick={() => setQnKind(k)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}
            </div>
            {qnKind === 'todo' && (
              <div className="rs-segmented">
                {(
                  [
                    ['none', '无优'],
                    ['low', '低优'],
                    ['medium', '中优'],
                    ['high', '高优'],
                  ] as Array<[TodoPriorityLevel, string]>
                ).map(([pKey, pLb]) => (
                  <button
                    key={pKey}
                    type="button"
                    className="rs-segmented-item"
                    data-active={todoPriority === pKey ? 'true' : 'false'}
                    aria-label={pLb}
                    title={`待办优先级：${pLb}`}
                    onClick={() => setTodoPriority(pKey)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="flame" label={pLb} size={11} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {dest === 'synapse' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>写入位置：</span>
            <div className="rs-segmented">
              {(
                [
                  [false, 'synapse', '默认排入速记板'],
                  [true, 'pin', '置顶到速记板最前'],
                ] as const
              ).map(([pinVal, ic, lb]) => (
                <button
                  key={String(pinVal)}
                  type="button"
                  className="rs-segmented-item"
                  data-active={synapsePinned === pinVal ? 'true' : 'false'}
                  aria-label={lb}
                  title={lb}
                  onClick={() => setSynapsePinned(pinVal)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}
            </div>
          </div>
        )}

        {(dest === 'highlight' || dest === 'archiveComment') && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>标注颜色：</span>
            {(ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE).map((p) => {
              const selected = hlColor === p.id
              const tok = resolveColorToken(p.id, ui.colorLabels)
              return (
                <button
                  key={p.id}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={selected ? 'true' : 'false'}
                  aria-label={p.label || tok.label}
                  title={p.label || tok.label}
                  onClick={() => setHlColor(p.id)}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                >
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: resolveSwatchDisplayColor(p.id, p.hex),
                      display: 'inline-block',
                    }}
                  />
                  {ui.buttonDisplayMode !== 'icon' && <span>{(p.label || tok.label).slice(0, 4)}</span>}
                </button>
              )
            })}
          </div>
        )}

        {/* Shared Payload Title, Note & Images */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <input
            type="text"
            className="rs-input"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder="标题或节点文本…"
            style={{ fontSize: 12.5, fontWeight: 600 }}
          />
          <textarea
            rows={2}
            className="rs-input"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="补充个人批注、思考备注（可选，支持直接粘贴截图）…"
            style={{ fontSize: 12, resize: 'vertical' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            {dest !== 'mind' && (
              <input
                type="text"
                className="rs-input"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="#标签（逗号或空格分隔，可选）"
                style={{ flex: '1 1 180px', fontSize: 11.5 }}
              />
            )}
            <MediaUploadButton
              buttonDisplayMode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              label="添加附图"
              onUploaded={(paths) => setAttachedImages((prev) => [...prev, ...paths])}
              onError={(msg) => uiStore.showToast(msg)}
            />
          </div>
          {attachedImages.length > 0 && (
            <MediaAttachmentStrip
              images={attachedImages}
              title={titleDraft || '流转附图'}
              editable
              thumbHeight={62}
              buttonDisplayMode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              onRemoveAt={(idx) => setAttachedImages((prev) => prev.filter((_, i) => i !== idx))}
            />
          )}
        </div>

        {/* Footer Confirm / Cancel */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4, borderTop: '1px solid var(--rs-border)' }}>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="取消"
            title="取消"
            onClick={() => uiStore.closeTransferModal()}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12} />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={submitting}
            aria-label="确认定点投递"
            title="确认投递至所选目标点位"
            onClick={() => void handleConfirm()}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="check"
              label={submitting ? '保存中…' : '确认投递'}
              size={12}
            />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
