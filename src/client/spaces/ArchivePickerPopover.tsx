import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type {
  ArchiveItem,
  ArchiveItemType,
  ReadingStatus,
  ReadingStatusStylesConfig,
} from '../../core/types.ts'
import { getResolvedLocale, toIntlLocale, translate, useI18n, type ResolvedLocaleId } from '../../i18n/index.ts'
import { RsBtnLabel, RsIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiState } from '../state.ts'
import { useResolvedColorScheme } from '../theme.tsx'
import { resolveReadingStatusVisual } from './shared-styles.ts'

// i18n-ignore: Canonical persisted clip source tag identifiers
export const CLIP_SOURCE_TAGS = ['网页精读', '微信公众号', '小红书', 'DSH对话'] as const
export type ClipSourceTag = (typeof CLIP_SOURCE_TAGS)[number]
export type ArchiveSourceBucket = 'weread' | 'local' | 'clip'

const [TAG_WEB_CLIP, TAG_WECHAT_OA, TAG_XHS, TAG_DSH_CHAT] = CLIP_SOURCE_TAGS

export function formatClipTagLabel(tag: string, locale: ResolvedLocaleId = getResolvedLocale()): string {
  if (tag === TAG_DSH_CHAT) return translate(locale, 'archive.source.dshChat')
  if (tag === TAG_WECHAT_OA) return translate(locale, 'archive.source.wechatOfficial')
  if (tag === TAG_XHS) return translate(locale, 'archive.source.xiaohongshu')
  if (tag === TAG_WEB_CLIP) return translate(locale, 'archive.source.webClip')
  return tag
}

export function classifyArchiveSource(archive: ArchiveItem): ArchiveSourceBucket {
  // i18n-ignore: Legacy persisted WeRead archive tag identifier
  if (archive.sourceUrl?.startsWith('weread://') || archive.tags.includes('微信读书')) return 'weread'
  if (
    archive.itemType === 'article' ||
    archive.sourceUrl?.startsWith('dsh://session/') ||
    archive.tags.some((tag) => tag.startsWith('DSH') && tag !== 'DSH')
  ) {
    return 'clip'
  }
  return 'local'
}

export function classifyClipTag(archive: ArchiveItem): ClipSourceTag {
  if (archive.sourceUrl?.startsWith('dsh://session/') || archive.tags.some((tag) => tag.startsWith('DSH'))) {
    return TAG_DSH_CHAT
  }
  if (archive.tags.includes(TAG_WECHAT_OA) || /^https?:\/\/mp\.weixin\.qq\.com\//.test(archive.sourceUrl ?? '')) {
    return TAG_WECHAT_OA
  }
  if (archive.tags.includes(TAG_XHS) || /^https?:\/\/([^/]+\.)?(xiaohongshu\.com|xhslink\.com)\//.test(archive.sourceUrl ?? '')) {
    return TAG_XHS
  }
  return TAG_WEB_CLIP
}

export function formatArchiveKindLabel(
  itemType: ArchiveItemType,
  sourceUrl?: string,
  locale: ResolvedLocaleId = getResolvedLocale(),
): string {
  if (sourceUrl?.startsWith('weread://')) return translate(locale, 'archive.source.weread')
  if (sourceUrl?.startsWith('dsh://session/')) return translate(locale, 'archive.source.dshClip')
  if (itemType === 'article') return translate(locale, 'archive.source.webClip')
  if (itemType === 'pdf') return 'PDF'
  if (itemType === 'epub') return 'EPUB'
  return 'Markdown'
}

function statusDotColor(status: ReadingStatus, styles?: ReadingStatusStylesConfig): string {
  return resolveReadingStatusVisual(status, styles).color
}

function statusLabel(status: ReadingStatus): string {
  return resolveReadingStatusVisual(status).label
}

export type ArchivePickerUiSnapshot = Pick<
  ReadingSpaceUiState,
  'buttonDisplayMode' | 'iconStyle' | 'colorMode' | 'theme' | 'uiSkin'
> & {
  readingStatusStyles?: ReadingStatusStylesConfig
}

export interface ArchivePickerPopoverProps {
  ui: ArchivePickerUiSnapshot
  archives: ReadonlyArray<ArchiveItem>
  value: string
  onChange: (archiveId: string) => void
  /** When true, adds an "All archives" option at the top (value = "") for filter toolbars */
  allowAll?: boolean
  allLabel?: string
  /** Optional per-archive card/highlight counts to display alongside progress */
  cardCounts?: Record<string, number>
  placeholder?: string
  ariaLabel?: string
  maxTriggerWidth?: number | string
  fullWidth?: boolean
}

export function ArchivePickerPopover({
  ui,
  archives,
  value,
  onChange,
  allowAll = false,
  allLabel,
  cardCounts,
  placeholder,
  ariaLabel,
  maxTriggerWidth = 260,
  fullWidth = false,
}: ArchivePickerPopoverProps) {
  const { locale, t } = useI18n()
  const resolvedAllLabel = allLabel ?? t('archive.picker.allArchives')
  const resolvedPlaceholder = placeholder ?? t('archive.picker.placeholder')
  const resolvedAriaLabel = ariaLabel ?? t('archive.picker.ariaLabel')
  const scheme = useResolvedColorScheme(ui.colorMode)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState({ left: 8, top: 48, width: 380 })
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    recent: true,
    weread: false,
    local: false,
    clip: false,
  })
  const [wereadSubFilter, setWereadSubFilter] = useState<string>('all')

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const selectedArchive = useMemo(
    () => (value ? archives.find((a) => a.id === value) ?? null : null),
    [archives, value],
  )

  // Auto-expand the folder that contains the currently selected archive when opening
  useEffect(() => {
    if (!open) return
    setQuery('')
    if (selectedArchive) {
      const bucket = classifyArchiveSource(selectedArchive)
      setExpandedFolders((prev) => ({
        ...prev,
        [bucket]: true,
      }))
    } else if (archives.length > 0 && archives.length <= 12) {
      setExpandedFolders({ recent: true, weread: true, local: true, clip: true })
    }
  }, [open, selectedArchive, archives.length])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const reposition = () => {
      const anchor = triggerRef.current?.getBoundingClientRect()
      if (!anchor) return
      const panelW = Math.min(410, Math.max(300, anchor.width, 376), window.innerWidth - 16)
      const left = Math.max(8, Math.min(anchor.left, window.innerWidth - panelW - 8))
      const spaceBelow = window.innerHeight - anchor.bottom - 12
      const top = spaceBelow < 240 && anchor.top > 280 ? Math.max(8, anchor.top - Math.min(420, anchor.top - 12)) : anchor.bottom + 6
      setPosition({ left, top, width: panelW })
    }
    reposition()
    requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true })
    })
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])

  const normalizedQuery = query.trim().replace(/^#+/, '').toLocaleLowerCase()

  const matchesQuery = (arc: ArchiveItem): boolean => {
    if (!normalizedQuery) return true
    const haystack = [
      arc.title,
      arc.author ?? '',
      arc.wereadMeta?.category ?? '',
      formatArchiveKindLabel(arc.itemType, arc.sourceUrl, locale),
      ...arc.tags,
    ]
      .join(' ')
      .toLocaleLowerCase()
    return haystack.includes(normalizedQuery)
  }

  const grouped = useMemo(() => {
    const filtered = archives.filter(matchesQuery)
    const recent = [...filtered]
      .filter((a) => (a.lastReadAt ?? 0) > 0 || a.readingStatus === 'reading' || a.progress > 0)
      .sort((a, b) => (b.lastReadAt ?? b.updatedAt) - (a.lastReadAt ?? a.updatedAt))
      .slice(0, 5)

    const weread: ArchiveItem[] = []
    const local: ArchiveItem[] = []
    const clip: ArchiveItem[] = []
    const wereadCategories = new Set<string>()
    let wereadBookCount = 0
    let wereadArticleCount = 0

    for (const arc of filtered) {
      const src = classifyArchiveSource(arc)
      if (src === 'weread') {
        weread.push(arc)
        if (arc.wereadMeta?.kind === 'article') wereadArticleCount += 1
        else wereadBookCount += 1
        const cat = arc.wereadMeta?.category?.trim()
        if (cat) wereadCategories.add(cat)
      } else if (src === 'clip') {
        clip.push(arc)
      } else {
        local.push(arc)
      }
    }

    return {
      totalMatched: filtered.length,
      recent,
      weread,
      local,
      clip,
      wereadBookCount,
      wereadArticleCount,
      wereadCategories: Array.from(wereadCategories).sort((a, b) => a.localeCompare(b, toIntlLocale(locale))),
    }
  }, [archives, normalizedQuery, locale])

  const toggleFolder = (key: string) => {
    setExpandedFolders((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSelect = (id: string) => {
    onChange(id)
    setOpen(false)
  }

  const renderArchiveRow = (arc: ArchiveItem, keyPrefix: string) => {
    const active = arc.id === value
    const cnt = cardCounts ? (cardCounts[arc.id] ?? 0) : null
    const kindText =
      arc.wereadMeta?.kind === 'article'
        ? t('archive.source.wechatShort')
        : arc.wereadMeta?.category
          ? arc.wereadMeta.category
          : formatArchiveKindLabel(arc.itemType, arc.sourceUrl, locale)

    return (
      <button
        key={`${keyPrefix}:${arc.id}`}
        type="button"
        role="option"
        aria-selected={active}
        title={t('archive.picker.rowTitle', {
          title: arc.title,
          authorPart: arc.author ? ` · ${arc.author}` : '',
          status: statusLabel(arc.readingStatus),
          progress: arc.progress,
        })}
        onClick={() => handleSelect(arc.id)}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '6px 9px',
          borderRadius: 7,
          border: active ? '1px solid var(--rs-accent-border, rgba(37,99,235,0.35))' : '1px solid transparent',
          background: active ? 'var(--rs-accent-soft, rgba(37,99,235,0.1))' : 'transparent',
          color: active ? 'var(--rs-accent, #2563EB)' : 'var(--rs-ink-1)',
          fontSize: 12,
          fontWeight: active ? 600 : 450,
          textAlign: 'left',
          cursor: 'pointer',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
          <span
            aria-hidden="true"
            title={statusLabel(arc.readingStatus)}
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: statusDotColor(arc.readingStatus, ui.readingStatusStyles),
              flexShrink: 0,
            }}
          />
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
              flex: 1,
            }}
          >
            {arc.title}
            {arc.author ? (
              <span style={{ color: 'var(--rs-ink-3)', fontWeight: 400, fontSize: 11 }}> · {arc.author}</span>
            ) : null}
          </span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
          <span
            style={{
              padding: '1px 5px',
              borderRadius: 4,
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
              maxWidth: 84,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {kindText}
          </span>
          {cnt !== null ? (
            <span className="rs-num">{t('archive.picker.cardCount', { count: cnt })}</span>
          ) : (
            <span className="rs-num" style={{ minWidth: 28, textAlign: 'right' }}>
              {arc.progress}%
            </span>
          )}
        </span>
      </button>
    )
  }

  const renderFolderSection = (
    folderKey: string,
    icon: RsIconName,
    title: string,
    items: ArchiveItem[],
    extraControls?: React.ReactNode,
  ) => {
    if (items.length === 0) return null
    const isExpanded = Boolean(normalizedQuery) || Boolean(expandedFolders[folderKey])

    return (
      <div
        key={folderKey}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          borderTop: '1px solid var(--rs-border)',
          paddingTop: 5,
        }}
      >
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-expanded={isExpanded}
          aria-label={
            isExpanded
              ? t('archive.picker.collapseFolderAria', { title, count: items.length })
              : t('archive.picker.expandFolderAria', { title, count: items.length })
          }
          title={
            isExpanded
              ? t('archive.picker.collapseFolderTitle', { title, count: items.length })
              : t('archive.picker.expandFolderTitle', { title, count: items.length })
          }
          onClick={() => toggleFolder(folderKey)}
          style={{
            width: '100%',
            justifyContent: 'space-between',
            height: 28,
            padding: '0 7px',
            fontSize: 11.5,
            fontWeight: 600,
            color: 'var(--rs-ink-2)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RsIcon name={isExpanded ? 'chevronDown' : 'chevronRight'} mode={ui.iconStyle} size={12} />
            <RsIcon name={icon} mode={ui.iconStyle} size={12.5} />
            <span>{title}</span>
          </span>
          <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
            {items.length}
          </span>
        </button>

        {isExpanded && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: 4 }}>
            {extraControls}
            {items.map((arc) => renderArchiveRow(arc, folderKey))}
          </div>
        )}
      </div>
    )
  }

  const filteredWereadItems = useMemo(() => {
    if (wereadSubFilter === 'all') return grouped.weread
    if (wereadSubFilter === '__book__') return grouped.weread.filter((a) => a.wereadMeta?.kind !== 'article')
    if (wereadSubFilter === '__article__') return grouped.weread.filter((a) => a.wereadMeta?.kind === 'article')
    return grouped.weread.filter((a) => a.wereadMeta?.category?.trim() === wereadSubFilter)
  }, [grouped.weread, wereadSubFilter])

  const triggerIcon: RsIconName = selectedArchive
    ? classifyArchiveSource(selectedArchive) === 'weread'
      ? 'weread'
      : classifyArchiveSource(selectedArchive) === 'clip'
        ? 'clip'
        : 'reader'
    : 'archive'

  const triggerText = selectedArchive
    ? selectedArchive.title
    : allowAll
      ? resolvedAllLabel
      : resolvedPlaceholder

  return (
    <div
      style={{
        position: 'relative',
        display: fullWidth ? 'flex' : 'inline-flex',
        minWidth: 0,
        maxWidth: fullWidth ? '100%' : maxTriggerWidth,
        width: fullWidth ? '100%' : undefined,
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="rs-btn rs-btn-secondary"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('archive.picker.triggerAria', { label: resolvedAriaLabel, text: triggerText })}
        title={t('archive.picker.triggerTitle', { text: selectedArchive ? selectedArchive.title : triggerText })}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: fullWidth ? '100%' : undefined,
          maxWidth: '100%',
          minWidth: fullWidth ? 0 : 140,
          justifyContent: 'space-between',
          gap: 6,
          padding: '0 9px',
          fontWeight: selectedArchive ? 600 : 500,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden' }}>
          {ui.buttonDisplayMode !== 'text' && <RsIcon name={triggerIcon} mode={ui.iconStyle} size={13} />}
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            {triggerText}
          </span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, color: 'var(--rs-ink-3)' }}>
          {selectedArchive && !cardCounts && (
            <span className="rs-num" style={{ fontSize: 11 }}>
              {selectedArchive.progress}%
            </span>
          )}
          <RsIcon name={open ? 'chevronUp' : 'chevronDown'} mode={ui.iconStyle} size={12} />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className="rs-root rs-mini-panel-card"
            data-rs-skin={ui.uiSkin}
            data-rs-theme={ui.theme}
            data-rs-scheme={scheme}
            data-rs-ignore-anchor="true"
            role="listbox"
            aria-label={resolvedAriaLabel}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: position.left,
              top: position.top,
              width: position.width,
              maxHeight: 'min(440px, calc(100dvh - 24px))',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 9,
              borderRadius: 11,
              background: 'var(--rs-surface, #FFFFFF)',
              border: '1px solid var(--rs-border-strong)',
              boxShadow: 'var(--rs-shadow-pop, 0 14px 34px rgba(15, 23, 42, 0.18))',
              zIndex: 2147483635,
              color: 'var(--rs-ink-1)',
              fontFamily: 'var(--rs-font-sans, system-ui, sans-serif)',
            }}
          >
            {/* Top Instant Search Box */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, position: 'relative' }}>
              <input
                ref={searchInputRef}
                type="search"
                className="rs-input"
                aria-label={t('archive.picker.searchAria')}
                placeholder={t('archive.picker.searchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{
                  flex: 1,
                  height: 30,
                  boxSizing: 'border-box',
                  padding: '0 26px 0 9px',
                  fontSize: 12,
                }}
              />
              {query && (
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('archive.picker.clearSearch')}
                  title={t('archive.picker.clearSearch')}
                  onClick={() => {
                    setQuery('')
                    searchInputRef.current?.focus()
                  }}
                  style={{
                    position: 'absolute',
                    right: 3,
                    width: 22,
                    height: 22,
                    padding: 0,
                  }}
                >
                  <RsIcon name="close" mode={ui.iconStyle} size={11} />
                </button>
              )}
            </div>

            {/* Scrollable Folder Tree */}
            <div
              className="rs-scroll"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                overflowY: 'auto',
                minHeight: 0,
                paddingRight: 2,
              }}
            >
              {allowAll && !normalizedQuery && (
                <button
                  type="button"
                  role="option"
                  aria-selected={value === ''}
                  title={resolvedAllLabel}
                  onClick={() => handleSelect('')}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 9px',
                    borderRadius: 7,
                    border: value === '' ? '1px solid var(--rs-accent-border)' : '1px solid transparent',
                    background: value === '' ? 'var(--rs-accent-soft)' : 'transparent',
                    color: value === '' ? 'var(--rs-accent)' : 'var(--rs-ink-1)',
                    fontSize: 12,
                    fontWeight: value === '' ? 600 : 500,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <RsIcon name="archive" mode={ui.iconStyle} size={12.5} />
                    <span>{resolvedAllLabel}</span>
                  </span>
                  <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                    {t('archive.picker.archiveCount', { count: archives.length })}
                  </span>
                </button>
              )}

              {grouped.totalMatched === 0 ? (
                <div style={{ padding: '14px 8px', textAlign: 'center', fontSize: 12, color: 'var(--rs-ink-3)' }}>
                  {t('archive.picker.emptyMatch')}
                </div>
              ) : (
                <>
                  {!normalizedQuery &&
                    grouped.recent.length > 0 &&
                    renderFolderSection('recent', 'clock', t('archive.picker.folderRecent'), grouped.recent)}

                  {renderFolderSection(
                    'weread',
                    'weread',
                    t('archive.source.weread'),
                    filteredWereadItems,
                    (grouped.wereadBookCount > 0 && grouped.wereadArticleCount > 0) ||
                      grouped.wereadCategories.length > 0 ? (
                      <div
                        className="rs-controls-compact"
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '2px 4px 4px' }}
                      >
                        {(
                          [
                            ['all', t('archive.picker.wereadSubAll', { count: grouped.weread.length })],
                            ...(grouped.wereadBookCount > 0 && grouped.wereadArticleCount > 0
                              ? ([
                                  ['__book__', t('archive.picker.wereadSubBook', { count: grouped.wereadBookCount })],
                                  ['__article__', t('archive.picker.wereadSubArticle', { count: grouped.wereadArticleCount })],
                                ] as Array<[string, string]>)
                              : []),
                            ...grouped.wereadCategories.map((cat): [string, string] => [cat, cat]),
                          ] as Array<[string, string]>
                        ).map(([subKey, subLabel]) => (
                          <button
                            key={subKey}
                            type="button"
                            className="rs-btn rs-btn-pill"
                            data-active={wereadSubFilter === subKey ? 'true' : 'false'}
                            aria-label={t('archive.picker.wereadSubFilterAria', { label: subLabel })}
                            title={t('archive.picker.wereadSubFilterTitle', { label: subLabel })}
                            onClick={() => setWereadSubFilter(subKey)}
                            style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode === 'icon' ? 'both' : ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="folder" label={subLabel} size={10} />
                          </button>
                        ))}
                      </div>
                    ) : null,
                  )}

                  {renderFolderSection('local', 'folder', t('archive.source.localImport'), grouped.local)}
                  {renderFolderSection('clip', 'clip', t('archive.source.clipArchive'), grouped.clip)}
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
