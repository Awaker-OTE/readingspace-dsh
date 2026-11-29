import { useRef, useState, type DragEventHandler } from 'react'
import type { ButtonDisplayMode, IconStyle } from '../core/types.ts'
import { RsBtnLabel } from './icons.tsx'

interface ReorderRow {
  handle: { draggable: boolean; onDragStart: DragEventHandler; onDragEnd: DragEventHandler }
  target: {
    'data-rs-drop-position'?: 'before' | 'after'
    onDragOver: DragEventHandler
    onDragLeave: DragEventHandler
    onDrop: DragEventHandler
  }
  up?: () => void
  down?: () => void
}

export function useListReorder<Id extends string>(
  groups: readonly (readonly Id[])[],
  onMove: (from: Id, to: Id) => void,
  disabled = false,
): (id: Id) => ReorderRow {
  const source = useRef<Id | null>(null)
  const [target, setTarget] = useState<Id | null>(null)

  const finish = () => {
    source.current = null
    setTarget(null)
  }

  return (id) => {
    const group = groups.find((ids) => ids.includes(id)) ?? []
    const index = group.indexOf(id)
    const previous = group[index - 1]
    const next = group[index + 1]
    const sourceIndex = source.current === null ? -1 : group.indexOf(source.current)
    const canDrop = !disabled && index >= 0 && sourceIndex >= 0 && sourceIndex !== index

    return {
      handle: {
        draggable: !disabled && group.length > 1,
        onDragStart: (event) => {
          if (disabled || group.length < 2) {
            event.preventDefault()
            return
          }
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', id)
          source.current = id
        },
        onDragEnd: finish,
      },
      target: {
        'data-rs-drop-position': canDrop && target === id ? (sourceIndex > index ? 'before' : 'after') : undefined,
        onDragOver: (event) => {
          if (disabled || source.current === null || source.current === id || !group.includes(source.current)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          setTarget(id)
        },
        onDragLeave: (event) => {
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
          setTarget((current) => current === id ? null : current)
        },
        onDrop: (event) => {
          const from = source.current
          if (disabled || from === null || from === id || !group.includes(from)) return
          event.preventDefault()
          finish()
          onMove(from, id)
        },
      },
      up: !disabled && previous !== undefined ? () => onMove(id, previous) : undefined,
      down: !disabled && index >= 0 && next !== undefined ? () => onMove(id, next) : undefined,
    }
  }
}

interface ReorderControlProps {
  row: ReorderRow
  label: string
  mode: ButtonDisplayMode
  iconStyle: IconStyle
}

export function ReorderHandle({ row, label, mode, iconStyle }: ReorderControlProps) {
  return (
    <span
      {...row.handle}
      className="rs-reorder-handle"
      aria-hidden="true"
      title={row.handle.draggable ? `拖动「${label}」排序` : undefined}
    >
      <RsBtnLabel mode={mode} iconStyle={iconStyle} icon="grip" label="拖动" />
    </span>
  )
}

export function ReorderArrows({ row, label, mode, iconStyle }: ReorderControlProps) {
  return (
    <span className="rs-reorder-arrows">
      <button type="button" className="rs-btn rs-btn-ghost" disabled={!row.up}
        aria-label={`上移 ${label}`} title={`上移「${label}」`} onClick={row.up}>
        <RsBtnLabel mode={mode} iconStyle={iconStyle} icon="arrowUp" label="上移" />
      </button>
      <button type="button" className="rs-btn rs-btn-ghost" disabled={!row.down}
        aria-label={`下移 ${label}`} title={`下移「${label}」`} onClick={row.down}>
        <RsBtnLabel mode={mode} iconStyle={iconStyle} icon="arrowDown" label="下移" />
      </button>
    </span>
  )
}
