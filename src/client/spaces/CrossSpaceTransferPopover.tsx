import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import type {
  ArchiveItem,
  HighlightColor,
  MindMapDoc,
  MindMapNode,
  TodoPriorityLevel,
  VisualChartKind,
} from '../../core/types.ts'
import { extractStandaloneSvgFromWidget } from '../../core/visual-widget.ts'
import { getResolvedLocale, translate, useI18n } from '../../i18n/index.ts'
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

export function widgetCodeToSvgDataUrl(
  widgetCode?: string,
  title = translate(getResolvedLocale(), 'nav.spaces.charts'),
): string | undefined {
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
  const locale = getResolvedLocale()
  const unnamed = translate(locale, 'archive.transfer.unnamedNode')
  const floatingLabel = translate(locale, 'archive.transfer.floatingTopic')
  const out: FlatMindNodeOption[] = []
  const walk = (node: MindMapNode, depth: number, trail: string[], isFloating = false) => {
    const clean = (node.text || unnamed).replace(/\*\*([^*]+)\*\*/g, '$1').trim() || unnamed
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
    walk(ft, 0, [floatingLabel], true)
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
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [nodeQuery, setNodeQuery] = useState('')
  const isCreatingNew = selectedMapId === '__new__'
  const activeDoc = useMemo(
    () => maps.find((m) => m.id === selectedMapId) ?? null,
    [maps, selectedMapId],
  )
  const allNodes = useMemo(() => flattenMindMapNodes(activeDoc), [activeDoc, locale])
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
          aria-label={t('archive.transfer.selectMapAria')}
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
              {t('archive.common.bookQuote', { title: m.title })}
            </option>
          ))}
          {allowCreateNew && <option value="__new__">{t('archive.transfer.createNewMapOption')}</option>}
        </select>
      </div>

      {isCreatingNew ? (
        <input
          type="text"
          className="rs-input"
          value={newMapTitle}
          onChange={(e) => onChangeNewMapTitle(e.target.value)}
          placeholder={t('archive.transfer.newMapTitlePlaceholder')}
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
              placeholder={t('archive.transfer.searchNodePlaceholder')}
              style={{ width: '100%', paddingLeft: 28, fontSize: 12, height: 28 }}
            />
          </div>

          <div
            role="listbox"
            aria-label={t('archive.transfer.nodeTreeAria')}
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
                    <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', flexShrink: 0 }}>
                      {t('archive.transfer.rootNodeBadge')}
                    </span>
                  )}
                  {n.isFloating && (
                    <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', flexShrink: 0 }}>
                      {t('archive.transfer.floatingTopic')}
                    </span>
                  )}
                </button>
              )
            })}
            {filteredNodes.length === 0 && (
              <div style={{ padding: '10px 8px', fontSize: 12, color: 'var(--rs-ink-3)', textAlign: 'center' }}>
                {t('archive.transfer.noMatchingNode')}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

const DEST_TAB_META: ReadonlyArray<{
  id: TransferDestKind
  labelKey:
    | 'archive.transfer.destMind'
    | 'archive.transfer.destArchiveComment'
    | 'archive.transfer.destQuickNote'
    | 'nav.staging.board'
    | 'archive.transfer.destHighlight'
    | 'nav.spaces.charts'
  icon: RsIconName
}> = [
  { id: 'mind', labelKey: 'archive.transfer.destMind', icon: 'mind' },
  { id: 'archiveComment', labelKey: 'archive.transfer.destArchiveComment', icon: 'reader' },
  { id: 'quicknote', labelKey: 'archive.transfer.destQuickNote', icon: 'lightbulb' },
  { id: 'synapse', labelKey: 'nav.staging.board', icon: 'synapse' },
  { id: 'highlight', labelKey: 'archive.transfer.destHighlight', icon: 'highlights' },
  { id: 'chart', labelKey: 'nav.spaces.charts', icon: 'charts' },
]

export function CrossSpaceTransferModal({
  uiStore,
}: {
  uiStore: ReadingSpaceUiStore
}) {
  ensureRsThemeStyles()
  const { locale, t } = useI18n()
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
    setTitleDraft(payload.title || payload.content.slice(0, 32) || t('archive.transfer.defaultTitle'))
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
    setNewMapTitle(
      payload.sourceTitle
        ? t('archive.transfer.newMapFromSource', { source: payload.sourceTitle })
        : payload.title.slice(0, 28) || t('archive.transfer.defaultNewMapTitle'),
    )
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
  }, [req, ui.selectedMindMapId, ui.focusedMindNodeId, ui.readerTarget, t])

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
  }, [maps, ui.selectedMindMapId, ui.focusedMindNodeId, locale])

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
          newMapTitle:
            effectiveMapId === '__new__'
              ? newMapTitle.trim() || titleDraft.trim() || t('archive.transfer.defaultNewMapTitle')
              : undefined,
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
        uiStore.showToast(t('archive.transfer.mindAttachedToast', { title: res.mindMap.title }))
      } catch (err) {
        uiStore.showToast(err instanceof Error ? err.message : t('archive.transfer.mindAttachFailed'))
      } finally {
        setSubmitting(false)
      }
    },
    [req, submitting, attachedImages, selectedMapId, newMapTitle, titleDraft, selectedNodeId, mindMountAs, noteDraft, uiStore, t],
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
          uiStore.showToast(t('archive.transfer.selectArchiveRequired'))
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
        uiStore.showToast(t('archive.transfer.archiveCommentSavedToast', { title: arc.title }))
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
          tags:
            parsedTags.length > 0
              ? parsedTags
              : [qnKind === 'todo' ? t('archive.transfer.defaultTodoTag') : t('archive.transfer.defaultSparkTag')],
          images: persistedImages.length > 0 ? persistedImages : undefined,
        })
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.showToast(qnKind === 'todo' ? t('archive.transfer.savedTodoToast') : t('archive.transfer.savedSparkToast'))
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
        uiStore.showToast(t('reader.engine.addedToSynapseToast'))
        return
      }

      if (dest === 'highlight') {
        await rsApi.upsertHighlight({
          // i18n-ignore: Canonical standalone inbox markdown file path
          filePath: 'Library/Inbox/独立摘录卡片盒.md',
          sourceTitle: payload.sourceTitle || t('archive.transfer.defaultSourceTitle'),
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
        uiStore.showToast(t('archive.transfer.highlightCreatedToast'))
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
            code = `<div style="padding:12px;text-align:center"><img src="${imgSrc}" alt="${(titleDraft || t('archive.transfer.defaultChartAlt')).replace(/"/g, '&quot;')}" style="max-width:100%;height:auto;border-radius:8px" /></div>`
          }
        }
        if (!code) {
          code = `<div style="padding:16px;border-radius:10px;background:var(--color-background-secondary);border:1px solid var(--color-border-tertiary)"><h3 style="margin:0 0 8px;font-size:15px">${(titleDraft || t('archive.transfer.defaultChartCardTitle')).replace(/</g, '&lt;')}</h3><p style="margin:0;white-space:pre-wrap;font-size:13px">${(payload.content || '').slice(0, 600).replace(/</g, '&lt;')}</p></div>`
        }
        const saved = await rsApi.saveVisualChart({
          title: titleDraft.trim() || t('archive.transfer.defaultChartTitle'),
          summary: noteDraft.trim() || payload.content.slice(0, 120),
          kind: payload.widgetKind ?? 'summary',
          widgetCode: code,
          starred: true,
          sourceKind: 'manual_import',
          tags: parsedTags.length > 0 ? parsedTags : [t('archive.transfer.defaultChartTag')],
        })
        uiStore.syncVisualChartCatalogMeta(saved.visualCharts, saved.dismissedVisualWidgetIds)
        uiStore.closeTransferModal()
        uiStore.bumpRefresh()
        uiStore.showToast(t('archive.transfer.chartSavedToast'))
      }
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : t('archive.transfer.saveFailed'))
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
      aria-label={t('archive.transfer.dialogAria')}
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
            <span>{t('archive.transfer.dialogTitle')}</span>
          </div>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            aria-label={t('archive.transfer.closeAria')}
            title={t('archive.transfer.closeTitle')}
            onClick={() => uiStore.closeTransferModal()}
            style={{ padding: 4 }}
          >
            <RsIcon name="close" mode={ui.iconStyle} size={14} />
          </button>
        </div>

        {/* 6 Destination Tabs */}
        <div className="rs-segmented" role="tablist" aria-label={t('archive.transfer.destTabsAria')} style={{ flexWrap: 'wrap' }}>
          {DEST_TAB_META.map((tab) => {
            const tabLabel = t(tab.labelKey)
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={dest === tab.id}
                aria-label={tabLabel}
                title={t('archive.transfer.destTabTitle', { label: tabLabel })}
                className="rs-segmented-item"
                data-active={dest === tab.id ? 'true' : 'false'}
                onClick={() => setDest(tab.id)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={tab.icon} label={tabLabel} size={11.5} />
              </button>
            )
          })}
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
              <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.transfer.rememberedNodeLabel')}</span>
              <strong style={{ color: 'var(--rs-accent)' }}>
                {t('archive.transfer.rememberedNodeValue', {
                  mapTitle: rememberedQuickTarget.mapDoc.title,
                  nodeText: rememberedQuickTarget.nodeHit.text,
                })}
              </strong>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={submitting}
              aria-label={t('archive.transfer.rememberedQuickAria')}
              title={t('archive.transfer.rememberedQuickTitle')}
              onClick={() =>
                void executeMindTransfer(
                  rememberedQuickTarget.mapDoc.id,
                  rememberedQuickTarget.nodeHit.id,
                )
              }
              style={{ padding: '4px 10px', fontSize: 11.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="check"
                label={t('archive.transfer.rememberedQuickLabel')}
                size={11.5}
              />
            </button>
          </div>
        )}

        {/* Destination-Specific Controls */}
        {dest === 'mind' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                {t('archive.transfer.selectMindTargetHeading')}
              </span>
              <div className="rs-segmented">
                {(
                  [
                    ['child', 'plus', t('archive.transfer.mountAsChild')],
                    ['note', 'pencil', t('archive.transfer.mountAsNote')],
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
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
              {t('archive.transfer.selectArchiveHeading')}
            </span>
            <ArchivePickerPopover
              ui={ui}
              archives={archives}
              value={targetArchiveId}
              onChange={setTargetArchiveId}
              placeholder={t('archive.transfer.selectArchivePlaceholder')}
              ariaLabel={t('archive.transfer.selectArchiveAria')}
              fullWidth
            />
          </div>
        )}

        {dest === 'quicknote' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div className="rs-segmented">
              {(
                [
                  ['note', 'lightbulb', t('archive.transfer.kindSpark')],
                  ['todo', 'checkSquare', t('archive.transfer.kindTodo')],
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
                    ['none', t('archive.transfer.priorityNone')],
                    ['low', t('archive.transfer.priorityLow')],
                    ['medium', t('archive.transfer.priorityMedium')],
                    ['high', t('archive.transfer.priorityHigh')],
                  ] as Array<[TodoPriorityLevel, string]>
                ).map(([pKey, pLb]) => (
                  <button
                    key={pKey}
                    type="button"
                    className="rs-segmented-item"
                    data-active={todoPriority === pKey ? 'true' : 'false'}
                    aria-label={pLb}
                    title={t('archive.transfer.priorityTitle', { label: pLb })}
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
            <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>{t('archive.transfer.stagingPositionLabel')}</span>
            <div className="rs-segmented">
              {(
                [
                  [false, 'synapse', t('archive.transfer.stagingDefault')],
                  [true, 'pin', t('archive.transfer.stagingPinned')],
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
            <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>{t('archive.transfer.colorLabel')}</span>
            {(ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE).map((p) => {
              const selected = hlColor === p.id
              const tok = resolveColorToken(p.id, ui.colorLabels)
              const swatchLabel = resolveHighlightColorLabel(p.id, p.label || tok.label, locale)
              return (
                <button
                  key={p.id}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={selected ? 'true' : 'false'}
                  aria-label={swatchLabel}
                  title={swatchLabel}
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
                  {ui.buttonDisplayMode !== 'icon' && (
                    <span>{locale === 'zh-CN' ? swatchLabel.slice(0, 4) : swatchLabel}</span>
                  )}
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
            placeholder={t('archive.transfer.titlePlaceholder')}
            style={{ fontSize: 12.5, fontWeight: 600 }}
          />
          <textarea
            rows={2}
            className="rs-input"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder={t('archive.transfer.notePlaceholder')}
            style={{ fontSize: 12, resize: 'vertical' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            {dest !== 'mind' && (
              <input
                type="text"
                className="rs-input"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder={t('archive.transfer.tagsPlaceholder')}
                style={{ flex: '1 1 180px', fontSize: 11.5 }}
              />
            )}
            <MediaUploadButton
              buttonDisplayMode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              label={t('archive.transfer.addImageLabel')}
              onUploaded={(paths) => setAttachedImages((prev) => [...prev, ...paths])}
              onError={(msg) => uiStore.showToast(msg)}
            />
          </div>
          {attachedImages.length > 0 && (
            <MediaAttachmentStrip
              images={attachedImages}
              title={titleDraft || t('archive.transfer.attachedImageFallbackTitle')}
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
            aria-label={t('common.action.cancel')}
            title={t('common.action.cancel')}
            onClick={() => uiStore.closeTransferModal()}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12} />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={submitting}
            aria-label={t('archive.transfer.confirmAria')}
            title={t('archive.transfer.confirmTitle')}
            onClick={() => void handleConfirm()}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="check"
              label={submitting ? t('common.status.saving') : t('archive.transfer.confirmLabel')}
              size={12}
            />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
