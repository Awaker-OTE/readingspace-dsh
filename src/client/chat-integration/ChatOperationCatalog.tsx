import { useState } from 'react'
import { RsBtnLabel, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from '../state.ts'
import { CHAT_OPERATION_GROUPS, searchChatOperations, type ChatOperationEntry } from './chat-operation-catalog.ts'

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
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState(CHAT_OPERATION_GROUPS[0].label)
  const filtered = query.trim()
  const groups = filtered ? searchChatOperations(query) : CHAT_OPERATION_GROUPS.filter(({ label }) => label === group)
  return (
    <section className="rs-chat-lookup" aria-label="ReadingSpace 全部功能">
      <input type="search" className="rs-input" aria-label="搜索 ReadingSpace 功能" placeholder="搜索全部功能" value={query}
        onChange={(event) => setQuery(event.target.value)} />
      {!filtered && (
        <div className="rs-chat-catalog-groups" role="group" aria-label="功能分类">
          {CHAT_OPERATION_GROUPS.map(({ label, icon }) => (
            <ActionButton ui={ui} key={label} label={label} icon={icon} pressed={label === group} onClick={() => setGroup(label)} />
          ))}
        </div>
      )}
      <div className="rs-chat-lookup-list rs-chat-catalog-results">
        {!groups.length && <span role="status">没有匹配的功能。</span>}
        {groups.map(({ label, entries }) => (
          <section className="rs-chat-lookup" key={label} aria-label={label}>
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
