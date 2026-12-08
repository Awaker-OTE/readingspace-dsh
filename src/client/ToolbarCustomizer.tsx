import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import {
  getToolbarItemLabel,
  getToolbarSurface,
  getToolbarTitle,
  TOOLBAR_REGISTRY,
} from '../core/toolbar-registry.ts'
import type { SelectionToolbarRows, ToolbarId } from '../core/types.ts'
import { useI18n } from '../i18n/index.ts'
import { RsBtnLabel, RsIcon } from './icons.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from './state.ts'
import { useResolvedColorScheme } from './theme.tsx'

export interface ToolbarCustomizableItem {
  key: string
  label: string
}

export function isToolbarItemVisible(
  ui: Pick<ReadingSpaceUiState, 'toolbarHiddenItems'>,
  toolbarId: ToolbarId,
  itemKey: string,
): boolean {
  const hidden = ui.toolbarHiddenItems?.[toolbarId]
  return !Array.isArray(hidden) || !hidden.includes(itemKey)
}

const ROW_VALUES: readonly SelectionToolbarRows[] = ['auto', 1, 2, 3] as const

export function SelectionToolbarRowsControl({ uiStore, compact }: { uiStore: ReadingSpaceUiStore; compact?: boolean }) {
  const { t } = useI18n()
  const getRows = () => uiStore.getSnapshot().selectionToolbarRows
  const rows = useSyncExternalStore(uiStore.subscribe, getRows, getRows)
  const label = compact ? t('workbench.toolbars.rowsLabelCompact') : t('workbench.toolbars.rowsLabelFull')
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontWeight: 600 }}>
      <span>{label}</span>
      <select
        className="rs-input"
        aria-label={label}
        value={rows}
        style={compact ? { padding: '4px 6px', fontSize: 11.5 } : undefined}
        onChange={(event) => {
          const matched = ROW_VALUES.find((value) => String(value) === event.target.value)
          if (matched !== undefined) uiStore.saveSelectionToolbarRows(matched)
        }}
      >
        {ROW_VALUES.map((value) => (
          <option key={value} value={value}>
            {value === 'auto' ? t('workbench.toolbars.rowsAuto') : t('workbench.toolbars.rowsN', { n: value })}
          </option>
        ))}
      </select>
    </label>
  )
}

export function ToolbarCustomizer({
  uiStore,
  toolbarId,
  items,
  title,
  align = 'right',
  compact = false,
}: {
  uiStore: ReadingSpaceUiStore
  toolbarId: ToolbarId
  items: readonly ToolbarCustomizableItem[]
  title?: string
  align?: 'left' | 'right'
  compact?: boolean
}) {
  const { t } = useI18n()
  const resolvedTitle = title ?? t('workbench.toolbars.customizeTitle')
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0 })
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const hasLayout = toolbarId === 'selection-toolbar'

  const hiddenList = ui.toolbarHiddenItems?.[toolbarId] ?? []
  const hiddenCount = items.filter((item) => hiddenList.includes(item.key)).length

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (hasLayout) {
        e.stopPropagation()
        triggerRef.current?.focus()
      }
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, hasLayout])

  useLayoutEffect(() => {
    if (!open) return
    const reposition = () => {
      const anchor = rootRef.current?.getBoundingClientRect()
      const menu = menuRef.current
      if (!anchor || !menu) return
      const left = align === 'right' ? anchor.right - menu.offsetWidth : anchor.left
      const below = anchor.bottom + 6
      setPosition({
        left: Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8)),
        top: Math.max(
          8,
          below + menu.offsetHeight <= window.innerHeight - 8 ? below : anchor.top - menu.offsetHeight - 6,
        ),
      })
    }
    const observer = new ResizeObserver(reposition)
    if (menuRef.current) observer.observe(menuRef.current)
    reposition()
    if (hasLayout) menuRef.current?.querySelector('select')?.focus({ preventScroll: true })
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open, align, hasLayout])

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="rs-btn rs-btn-ghost"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        aria-label={resolvedTitle}
        title={
          hiddenCount > 0
            ? t('workbench.toolbars.customizeHiddenHint', { title: resolvedTitle, count: hiddenCount })
            : t('workbench.toolbars.customizeDefaultHint', { title: resolvedTitle })
        }
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          minWidth: compact ? 24 : 26,
          padding: ui.buttonDisplayMode === 'icon' ? 0 : '0 6px',
          borderRadius: 6,
          border: open ? '1px solid var(--rs-accent, #2563EB)' : '1px solid transparent',
          background: open ? 'var(--rs-accent-soft, rgba(37,99,235,0.1))' : 'transparent',
          color: open ? 'var(--rs-accent, #2563EB)' : 'var(--rs-ink-3, #71717A)',
          cursor: 'pointer',
          fontSize: 11,
          fontWeight: 500,
          transition: 'all 120ms ease',
        }}
      >
        <RsBtnLabel
          mode={ui.buttonDisplayMode}
          iconStyle={ui.iconStyle}
          icon="sliders"
          label={hasLayout ? t('workbench.toolbars.triggerSettings') : t('workbench.toolbars.triggerVisibility')}
          size={compact ? 11.5 : 12.5}
        />
        {hiddenCount > 0 && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 2,
              right: 2,
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: 'var(--rs-accent, #2563EB)',
            }}
          />
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="rs-root rs-mini-panel-card"
            data-rs-skin={ui.uiSkin}
            data-rs-theme={ui.theme}
            data-rs-scheme={scheme}
            data-rs-ignore-anchor="true"
            role={hasLayout ? 'region' : undefined}
            aria-label={hasLayout ? t('workbench.toolbars.selectionSettingsAria') : undefined}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              ...position,
              boxSizing: 'border-box',
              width: 'min(220px, calc(100vw - 16px))',
              maxHeight: 'calc(100dvh - 16px)',
              overflowY: 'auto',
              padding: '8px',
              borderRadius: 10,
              background: 'var(--rs-surface, #FFFFFF)',
              border: '1px solid var(--rs-border-strong, rgba(24,24,27,0.16))',
              boxShadow: '0 14px 34px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.06)',
              zIndex: 2147483640,
              color: 'var(--rs-ink-1, #18181B)',
              fontFamily: 'var(--rs-font-sans, system-ui, sans-serif)',
            }}
          >
            {hasLayout && (
              <div style={{ padding: '3px 6px 8px', marginBottom: 5, borderBottom: '1px solid var(--rs-border)', fontSize: 11.5 }}>
                <SelectionToolbarRowsControl uiStore={uiStore} compact />
                <div style={{ marginTop: 4, color: 'var(--rs-ink-3)' }}>{t('workbench.toolbars.rowsAutoWrapHint')}</div>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '2px 6px 6px',
                borderBottom: '1px solid var(--rs-border, rgba(24,24,27,0.08))',
                marginBottom: 4,
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--rs-ink-2, #52525B)',
              }}
            >
              <span>{hasLayout ? t('workbench.toolbars.buttonVisibilityHeading') : resolvedTitle}</span>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  aria-label={t('workbench.toolbars.showAllAria')}
                  title={t('workbench.toolbars.showAllTitle')}
                  onClick={() => uiStore.resetToolbarItems(toolbarId)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--rs-accent, #2563EB)',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '1px 4px',
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="eye"
                    label={t('workbench.toolbars.showAllShort')}
                    size={11}
                  />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 260, overflowY: 'auto' }}>
              {items.map((item) => {
                const visible = !hiddenList.includes(item.key)
                return (
                  <label
                    key={item.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '5px 7px',
                      borderRadius: 6,
                      fontSize: 12,
                      cursor: 'pointer',
                      color: visible ? 'var(--rs-ink-1, #18181B)' : 'var(--rs-ink-3, #71717A)',
                      background: visible ? 'transparent' : 'var(--rs-surface-subtle, rgba(0,0,0,0.03))',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <input
                        type="checkbox"
                        checked={visible}
                        onChange={() => uiStore.toggleToolbarItem(toolbarId, item.key)}
                        style={{ margin: 0, cursor: 'pointer', accentColor: 'var(--rs-accent, #2563EB)' }}
                      />
                      <span>{item.label}</span>
                    </span>
                    <RsIcon
                      name={visible ? 'eye' : 'eyeOff'}
                      mode={ui.iconStyle}
                      size={11.5}
                      style={{ opacity: visible ? 0.65 : 0.45 }}
                    />
                  </label>
                )
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export function ToolbarVisibilityOverviewPanel({ uiStore }: { uiStore: ReadingSpaceUiStore }) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [expanded, setExpanded] = useState<Partial<Record<ToolbarId, boolean>>>({})
  const metas = Object.values(TOOLBAR_REGISTRY)
  const totalHidden = metas.reduce((sum, meta) => {
    const hidden = ui.toolbarHiddenItems?.[meta.id] ?? []
    return sum + meta.items.filter((item) => hidden.includes(item.key)).length
  }, 0)
  const hasAnyCustomization = totalHidden > 0 || ui.selectionToolbarRows !== 'auto'

  return (
    <div
      data-rs-settings-section="toolbar-visibility-overview"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        paddingTop: 12,
        borderTop: '1px solid var(--rs-border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t('workbench.toolbars.overviewTitle')}</div>
          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
            {t('workbench.toolbars.overviewSubtitle', { count: metas.length })}
          </div>
        </div>
        {hasAnyCustomization && (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={t('workbench.toolbars.resetAllAria')}
            title={t('workbench.toolbars.resetAllTitle')}
            onClick={() => {
              uiStore.resetAllToolbars()
              uiStore.showToast(t('workbench.toolbars.resetAllToast'))
            }}
            style={{ padding: '4px 10px', fontSize: 11.5 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="undo"
              label={t('workbench.toolbars.resetAllLabel')}
              size={11.5}
            />
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {metas.map((meta) => {
          const hiddenList = ui.toolbarHiddenItems?.[meta.id] ?? []
          const hiddenCount = meta.items.filter((item) => hiddenList.includes(item.key)).length
          const isOpen = Boolean(expanded[meta.id])
          const isSelection = meta.id === 'selection-toolbar'
          const metaTitle = getToolbarTitle(meta, locale)
          const metaSurface = getToolbarSurface(meta, locale)
          const rowBadge =
            isSelection && ui.selectionToolbarRows !== 'auto'
              ? t('workbench.toolbars.rowBadge', { rows: ui.selectionToolbarRows })
              : ''
          const statusText =
            hiddenCount > 0
              ? t('workbench.toolbars.statusHiddenCount', { count: hiddenCount, rowBadge })
              : t('workbench.toolbars.statusAllVisible', { rowBadge })

          return (
            <div
              key={meta.id}
              style={{
                borderRadius: 9,
                border: '1px solid var(--rs-border)',
                background: 'var(--rs-surface-subtle)',
                overflow: 'hidden',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '7px 10px' }}>
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [meta.id]: !prev[meta.id] }))}
                  aria-expanded={isOpen}
                  aria-label={t('workbench.toolbars.toggleToolbarAria', { title: metaTitle })}
                  title={t('workbench.toolbars.toggleToolbarTitle', { title: metaTitle })}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    border: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                    padding: 0,
                    textAlign: 'left',
                    fontFamily: 'inherit',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--rs-ink-1)' }}>{metaTitle}</span>
                    <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {metaSurface}
                    </span>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: hiddenCount > 0 ? 600 : 400,
                        color: hiddenCount > 0 ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
                        background: hiddenCount > 0 ? 'var(--rs-accent-soft)' : 'var(--rs-surface)',
                        padding: '2px 8px',
                        borderRadius: 999,
                      }}
                    >
                      {statusText}
                    </span>
                    <RsIcon name={isOpen ? 'chevronUp' : 'chevronDown'} mode={ui.iconStyle} size={12} />
                  </div>
                </button>

                {hiddenCount > 0 && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('workbench.toolbars.resetToolbarAria', { title: metaTitle })}
                    title={t('workbench.toolbars.resetToolbarTitle', { title: metaTitle })}
                    onClick={() => uiStore.resetToolbarItems(meta.id)}
                    style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-accent)', flexShrink: 0 }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="eye"
                      label={t('workbench.toolbars.showAllShort')}
                      size={11}
                    />
                  </button>
                )}
              </div>

              {isOpen && (
                <div
                  style={{
                    padding: '9px 10px 10px',
                    borderTop: '1px solid var(--rs-border)',
                    background: 'var(--rs-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {isSelection && (
                    <div style={{ paddingBottom: 6, borderBottom: '1px solid var(--rs-border)' }}>
                      <SelectionToolbarRowsControl uiStore={uiStore} compact />
                    </div>
                  )}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(156px, 1fr))',
                      gap: 5,
                    }}
                  >
                    {meta.items.map((item) => {
                      const visible = !hiddenList.includes(item.key)
                      return (
                        <label
                          key={item.key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            padding: '5px 8px',
                            borderRadius: 7,
                            border: '1px solid var(--rs-border)',
                            background: visible ? 'var(--rs-surface)' : 'var(--rs-surface-subtle)',
                            color: visible ? 'var(--rs-ink-1)' : 'var(--rs-ink-3)',
                            fontSize: 11.5,
                            cursor: 'pointer',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={visible}
                              onChange={() => uiStore.toggleToolbarItem(meta.id, item.key)}
                              style={{ margin: 0, cursor: 'pointer', accentColor: 'var(--rs-accent)' }}
                            />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {getToolbarItemLabel(item, locale)}
                            </span>
                          </span>
                          <RsIcon
                            name={visible ? 'eye' : 'eyeOff'}
                            mode={ui.iconStyle}
                            size={11}
                            style={{ opacity: visible ? 0.65 : 0.45 }}
                          />
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
