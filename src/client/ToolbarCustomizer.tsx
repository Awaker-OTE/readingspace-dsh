import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { ToolbarId } from '../core/types.ts'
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

const ROW_OPTIONS = [
  ['auto', '自动（推荐）'],
  [1, '1 行'],
  [2, '2 行'],
  [3, '3 行'],
] as const

export function SelectionToolbarRowsControl({ uiStore, compact }: { uiStore: ReadingSpaceUiStore; compact?: boolean }) {
  const getRows = () => uiStore.getSnapshot().selectionToolbarRows
  const rows = useSyncExternalStore(uiStore.subscribe, getRows, getRows)
  const label = compact ? '排列行数' : '划词工具栏排列行数'
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontWeight: 600 }}>
      <span>{label}</span>
      <select className="rs-input" aria-label={label} value={rows}
        style={compact ? { padding: '4px 6px', fontSize: 11.5 } : undefined}
        onChange={(event) => {
          const option = ROW_OPTIONS.find(([value]) => String(value) === event.target.value)
          if (option) uiStore.saveSelectionToolbarRows(option[0])
        }}>
        {ROW_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  )
}

export function ToolbarCustomizer({
  uiStore,
  toolbarId,
  items,
  title = '显示 / 隐藏工具按钮',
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
        top: Math.max(8, below + menu.offsetHeight <= window.innerHeight - 8
          ? below : anchor.top - menu.offsetHeight - 6),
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
        aria-label={title}
        title={
          hiddenCount > 0
            ? `${title}（已隐藏 ${hiddenCount} 项，点击可恢复）`
            : `${title}（点击自定义当前工具栏）`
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
          label={hasLayout ? '设置' : '显隐'}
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

      {open && createPortal(
        <div
          ref={menuRef}
          className="rs-root rs-mini-panel-card"
          data-rs-skin={ui.uiSkin}
          data-rs-theme={ui.theme}
          data-rs-scheme={scheme}
          data-rs-ignore-anchor="true"
          role={hasLayout ? 'region' : undefined}
          aria-label={hasLayout ? '划词工具栏设置面板' : undefined}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            ...position,
            boxSizing: 'border-box',
            width: 'min(206px, calc(100vw - 16px))',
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
              <div style={{ marginTop: 4, color: 'var(--rs-ink-3)' }}>宽度不足时自动增加行数。</div>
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
            <span>{hasLayout ? '按钮显隐' : title}</span>
            {hiddenCount > 0 && (
              <button
                type="button"
                aria-label="恢复全部显示"
                title="显示当前工具栏全部按钮"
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
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="eye" label="全显" size={11} />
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
