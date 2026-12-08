import { useState } from 'react'
import { useI18n } from '../../i18n/store.ts'
import { RsBtnLabel, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from '../state.ts'
import { getChatOperationGroups, searchChatOperations, type ChatOperationEntry } from './chat-operation-catalog.ts'

export type ButtonStyle = Pick<ReadingSpaceUiState, 'buttonDisplayMode' | 'iconStyle'>

export function ActionButton({ ui, label, icon, onClick, disabled, pressed, expanded, controls, submit = false }: {
  ui: ButtonStyle
  label: string
  icon: RsIconName
  onClick?: () => void
  disabled?: boolean
  pressed?: boolean
  expanded?: boolean
  controls?: string
  submit?: boolean
}) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      className={`rs-btn ${submit || pressed ? 'rs-btn-primary' : 'rs-btn-secondary'}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
      disabled={disabled}
    >
      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={icon} label={label} />
    </button>
  )
}

export function ChatOperationCatalog({ ui, onChoose }: {
  ui: ButtonStyle
  onChoose: (entry: ChatOperationEntry) => void
}) {
  const { locale, t } = useI18n()
  const allGroups = getChatOperationGroups(locale)
  const [query, setQuery] = useState('')
  const [groupKey, setGroupKey] = useState(allGroups[0].key)
  const filtered = query.trim()
  const groups = filtered ? searchChatOperations(query, locale) : allGroups.filter(({ key }) => key === groupKey)
  return (
    <section className="rs-chat-lookup" aria-label={t('chat.catalog.ui.allFeaturesAria')}>
      <input
        type="search"
        className="rs-input"
        aria-label={t('chat.catalog.ui.searchAria')}
        placeholder={t('chat.catalog.ui.searchPlaceholder')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {!filtered && (
        <div className="rs-chat-catalog-groups" role="group" aria-label={t('chat.catalog.ui.groupsAria')}>
          {allGroups.map(({ key, label, icon }) => (
            <ActionButton ui={ui} key={key} label={label} icon={icon} pressed={key === groupKey} onClick={() => setGroupKey(key)} />
          ))}
        </div>
      )}
      <div className="rs-chat-lookup-list rs-chat-catalog-results">
        {!groups.length && <span role="status">{t('chat.catalog.ui.noMatch')}</span>}
        {groups.map(({ key, label, entries }) => (
          <section className="rs-chat-lookup" key={key} aria-label={label}>
            {filtered && <h4>{label}</h4>}
            <div className="rs-chat-catalog-groups">
              {entries.map((entry) => (
                <ActionButton key={entry.id} ui={ui} label={entry.label} icon={entry.icon} onClick={() => onChoose(entry)} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  )
}

export function openChatOperationLink(
  link: NonNullable<ChatOperationEntry['link']>,
  uiStore: ReadingSpaceUiStore,
  sessionId: string,
  openWorkspace: () => void,
): void {
  switch (link.kind) {
    case 'mini':
      uiStore.openMiniPanel(link.panel)
      return
    case 'multi-turn':
      uiStore.openMultiTurnClipDrawer(sessionId)
      return
    case 'visual-sidebar':
      uiStore.openVisualChartsSidebar({ subTab: 'session' })
      return
    case 'visual-charts':
      uiStore.navigateToVisualCharts({ subTab: link.subTab, openImporter: link.openImporter })
      break
    case 'settings':
      uiStore.navigateToSettings(link.tab, { focusSection: link.focus })
      break
    case 'weread':
      uiStore.openArchiveImportModal('weread', { tab: link.tab })
      break
    case 'highlights':
      uiStore.navigateToHighlights({ subView: link.tab, archiveId: null, tagFilter: '' })
      break
    case 'archive':
      uiStore.openSpace('archive', 'workspace')
      break
    case 'archive-batch':
      uiStore.openArchiveBatch()
      break
    case 'backup-restore':
      uiStore.openBackupRestore()
      break
  }
  openWorkspace()
}
