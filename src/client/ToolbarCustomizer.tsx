import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ToolbarId } from '../core/types.ts'
import { RsIcon } from './icons.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from './state.ts'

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
  items: ToolbarCustomizableItem[]
  title?: string
  align?: 'left' | 'right'
  compact?: boolean
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const hiddenList = ui.toolbarHiddenItems?.[toolbarId] ?? []
  const hiddenCount = items.filter((item) => hiddenList.includes(item.key)).length

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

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
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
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
          width: compact ? 24 : 26,
          height: compact ? 24 : 26,
          padding: 0,
          borderRadius: 6,
          border: open ? '1px solid var(--rs-accent, #2563EB)' : '1px solid transparent',
          background: open ? 'var(--rs-accent-soft, rgba(37,99,235,0.1))' : 'transparent',
          color: open ? 'var(--rs-accent, #2563EB)' : 'var(--rs-ink-3, #71717A)',
          cursor: 'pointer',
          transition: 'all 120ms ease',
        }}
      >
        <RsIcon name="sliders" mode={ui.iconStyle} size={compact ? 11.5 : 12.5} />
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

      {open && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(align === 'right' ? { right: 0 } : { left: 0 }),
            minWidth: 184,
            maxWidth: 230,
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
            <span>{title}</span>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => uiStore.resetToolbarItems(toolbarId)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--rs-accent, #2563EB)',
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '1px 4px',
                }}
              >
                全显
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
        </div>
      )}
    </div>
  )
}
