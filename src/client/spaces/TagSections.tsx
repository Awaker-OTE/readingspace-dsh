import { useEffect, useId, useState, type ReactNode } from 'react'
import type { ButtonDisplayMode, IconStyle } from '../../core/types.ts'
import { useI18n } from '../../i18n/index.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'

type TagAppearance = { buttonDisplayMode: ButtonDisplayMode; iconStyle: IconStyle }

export function TagDisclosure({ ui, count, label, actions, editing, compact = true, onCollapse, children }: {
  ui: TagAppearance
  count: number
  label?: string
  actions?: ReactNode
  editing?: boolean
  compact?: boolean
  onCollapse?: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const listId = useId()

  useEffect(() => {
    if (editing) setExpanded(true)
  }, [editing])

  if (count === 0 && !actions) return null

  const resolvedLabel = label ?? t('highlights.tags.defaultLabel')
  const toggleLabel = expanded
    ? t('highlights.tags.collapseLabel', { label: resolvedLabel })
    : t('highlights.tags.expandCountLabel', { label: resolvedLabel, count })
  const accessibleLabel = expanded
    ? toggleLabel
    : t('highlights.tags.expandAria', { label: resolvedLabel, count })
  return (
    <div className={compact ? 'rs-tag-disclosure rs-controls-compact' : 'rs-tag-disclosure'}>
      <div className="rs-tag-actions">
        {count > 0 && (
          <button type="button" className="rs-btn rs-btn-secondary" aria-expanded={expanded}
            aria-controls={listId} aria-label={accessibleLabel} title={accessibleLabel}
            onClick={() => {
              if (expanded) onCollapse?.()
              setExpanded(!expanded)
            }}>
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle}
              icon={expanded ? 'chevronUp' : 'chevronDown'} label={toggleLabel} />
          </button>
        )}
        {actions}
      </div>
      {count > 0 && <div className="rs-tag-panel" id={listId} hidden={!expanded}>{expanded && children}</div>}
    </div>
  )
}

export function TagFilterSection({ ui, name, tags, activeTag, onChange }: {
  ui: TagAppearance
  name: string
  tags: ReadonlyArray<{ tag: string; count: number }>
  activeTag: string
  onChange: (tag: string) => void
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const search = query.trim().replace(/^#+/, '').toLocaleLowerCase()
  const matchingTags = search ? tags.filter(({ tag }) => tag.toLocaleLowerCase().includes(search)) : tags

  if (!tags.length && !activeTag) return null

  return (
    <div role="group" aria-label={name}>
      <TagDisclosure ui={ui} count={tags.length} compact={false} onCollapse={() => setQuery('')} actions={activeTag && (
        <span className="rs-tag-active">
          <span title={t('highlights.tags.activeTagTitle', { tag: activeTag })}>#{activeTag}</span>
          <button type="button" className="rs-btn rs-btn-ghost" aria-label={t('highlights.tags.clearTagAria', { tag: activeTag })}
            title={t('highlights.tags.clearTagAria', { tag: activeTag })} onClick={() => onChange('')}>
            <RsIcon mode={ui.iconStyle} name="close" size={12} />
          </button>
        </span>
      )}>
        <input type="search" className="rs-input rs-tag-search" aria-label={t('highlights.tags.searchPlaceholder')} placeholder={t('highlights.tags.searchPlaceholder')}
          value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="rs-tag-list rs-tag-scroll rs-scroll">
          {matchingTags.map(({ tag, count }) => (
            <button key={tag} type="button" className="rs-btn rs-btn-pill" data-active={activeTag === tag}
              aria-pressed={activeTag === tag} aria-label={t('highlights.tags.filterTagAria', { tag, count })} title={`#${tag} (${count})`}
              onClick={() => onChange(activeTag === tag ? '' : tag)}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag} (${count})`} />
            </button>
          ))}
          {!matchingTags.length && <span role="status">{t('highlights.tags.noMatchingTags')}</span>}
        </div>
      </TagDisclosure>
    </div>
  )
}
