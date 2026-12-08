import { useId, useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  DEFAULT_CHAT_ALIASES,
  isChatPromptPreset,
  MAX_CHAT_ALIASES,
  MAX_CHAT_PROMPT_TEXT,
  MAX_CHAT_PROMPT_TITLE,
  MAX_CUSTOM_CHAT_PROMPTS,
  normalizeChatAlias,
  normalizeChatAliases,
  normalizeChatIntegration,
  normalizeChatPrompts,
  restoreChatPromptDefaults,
  type ChatPromptEntry,
  type ChatIntegrationSettings,
  type VisualReplyMode,
  type VisualReplyPlacement,
} from '../../core/chat-shortcuts.ts'
import type { ReadingSpacePluginConfig } from '../../core/types.ts'
import { useI18n } from '../../i18n/index.ts'
import { RsBtnLabel, RsIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiState, ReadingSpaceUiStore } from '../state.ts'
import { copyTextToClipboard } from './AboutAndContactSection.tsx'

type ShortcutFields = Pick<ReadingSpacePluginConfig, 'chatAliases' | 'chatPrompts' | 'chatIntegration'>
type ButtonStyle = Pick<ReadingSpaceUiState, 'buttonDisplayMode' | 'iconStyle'>

interface SettingsProps {
  config: ShortcutFields
  uiStore: ReadingSpaceUiStore
  save: (patch: ShortcutFields, notice: string) => Promise<void>
}

const actionsStyle = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 } as const
const fieldStyle = { boxSizing: 'border-box', width: '100%', minWidth: 0 } as const

const INTEGRATION_SWITCHES = [
  ['aliasesEnabled', 'settings.chat.switchAliasesLabel', 'settings.chat.switchAliasesDesc'],
  ['slashCommandEnabled', 'settings.chat.switchSlashLabel', 'settings.chat.switchSlashDesc'],
  ['panelsEnabled', 'settings.chat.switchPanelsLabel', 'settings.chat.switchPanelsDesc'],
  ['toolsEnabled', 'settings.chat.switchToolsLabel', 'settings.chat.switchToolsDesc'],
] as const

const VISUAL_MODE_OPTIONS = [
  {
    value: 'off' as VisualReplyMode,
    labelKey: 'settings.chat.visualModeOffLabel',
    icon: 'eyeOff' as RsIconName,
    hintKey: 'settings.chat.visualModeOffHint',
    tokenNoticeKey: 'settings.chat.visualModeOffTokenNotice',
  },
  {
    value: 'on_demand' as VisualReplyMode,
    labelKey: 'settings.chat.visualModeOnDemandLabel',
    icon: 'sparkles' as RsIconName,
    hintKey: 'settings.chat.visualModeOnDemandHint',
    tokenNoticeKey: 'settings.chat.visualModeOnDemandTokenNotice',
  },
  {
    value: 'always' as VisualReplyMode,
    labelKey: 'settings.chat.visualModeAlwaysLabel',
    icon: 'charts' as RsIconName,
    hintKey: 'settings.chat.visualModeAlwaysHint',
    tokenNoticeKey: 'settings.chat.visualModeAlwaysTokenNotice',
  },
] as const

const VISUAL_PLACEMENT_OPTIONS = [
  { value: 'turn_tail' as VisualReplyPlacement, labelKey: 'settings.chat.visualPlacementTurnTail', icon: 'messageSquare' as RsIconName },
  { value: 'rs_panel' as VisualReplyPlacement, labelKey: 'settings.chat.visualPlacementRsPanel', icon: 'layout' as RsIconName },
  { value: 'sidebar_tab' as VisualReplyPlacement, labelKey: 'settings.chat.visualPlacementSidebarTab', icon: 'sidebar' as RsIconName },
  { value: 'quick_hub' as VisualReplyPlacement, labelKey: 'settings.chat.visualPlacementQuickHub', icon: 'synapse' as RsIconName },
] as const

const VISUAL_SWITCHES = [
  ['visualAutoSaveHistory', 'settings.chat.visualSwitchAutoSaveLabel', 'settings.chat.visualSwitchAutoSaveDesc'],
  ['visualAutoOpenSidebar', 'settings.chat.visualSwitchAutoSidebarLabel', 'settings.chat.visualSwitchAutoSidebarDesc'],
  ['visualAutoOpenQuickHub', 'settings.chat.visualSwitchAutoQuickHubLabel', 'settings.chat.visualSwitchAutoQuickHubDesc'],
  ['visualShowHistory', 'settings.chat.visualSwitchShowHistoryLabel', 'settings.chat.visualSwitchShowHistoryDesc'],
] as const

export function ChatIntegrationSettingsView({ config, uiStore, save }: SettingsProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const { t } = useI18n()
  const current = ui.chatIntegration
  const settings = current ?? normalizeChatIntegration(config.chatIntegration)
  const descriptionId = useId()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function updatePatch(patch: Partial<ChatIntegrationSettings>) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await save({ chatIntegration: patch }, t('settings.chat.integrationSavedToast'))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.chat.integrationSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const activeModeMeta =
    VISUAL_MODE_OPTIONS.find((m) => m.value === settings.visualReplyMode) ?? VISUAL_MODE_OPTIONS[1]
  const activeModeHint = t(activeModeMeta.hintKey)
  const isHighTokenMode = settings.visualReplyMode === 'always'

  return (
    <section
      className="rs-card rs-chat-integration-settings"
      data-rs-settings-section="chat-integration"
      aria-label={t('settings.chat.integrationHeading')}
      aria-busy={saving}
    >
      <h3>{t('settings.chat.integrationHeading')}</h3>
      {INTEGRATION_SWITCHES.map(([key, labelKey, descKey]) => {
        const label = t(labelKey)
        const description = t(descKey)
        return (
          <label className="rs-chat-integration-switch" key={key}>
            <span><strong>{label}</strong><span id={`${descriptionId}-${key}`}>{description}</span></span>
            <input
              type="checkbox"
              role="switch"
              aria-label={label}
              aria-describedby={`${descriptionId}-${key}`}
              checked={settings[key]}
              disabled={saving}
              onChange={(event) => void updatePatch({ [key]: event.target.checked })}
            />
          </label>
        )
      })}

      <div
        style={{
          marginTop: 10,
          paddingTop: 12,
          borderTop: '1px solid var(--rs-border)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 13.5 }}>{t('settings.chat.visualHeading')}</strong>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>{activeModeHint}</div>
          </div>
          <div className="rs-segmented" role="radiogroup" aria-label={t('settings.chat.visualModeGroupAria')}>
            {VISUAL_MODE_OPTIONS.map((opt) => {
              const optLabel = t(opt.labelKey)
              const optHint = t(opt.hintKey)
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.visualReplyMode === opt.value}
                  aria-label={t('settings.chat.visualModeOptionAria', { label: optLabel })}
                  title={optHint}
                  disabled={saving}
                  className="rs-segmented-item"
                  data-active={settings.visualReplyMode === opt.value}
                  onClick={() => void updatePatch({ visualReplyMode: opt.value })}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={opt.icon} label={optLabel} size={12} />
                </button>
              )
            })}
          </div>
        </div>

        <div
          role="note"
          aria-label={t('settings.chat.visualTokenNoticeAria')}
          data-rs-visual-token-notice={settings.visualReplyMode}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 7,
            padding: '8px 10px',
            borderRadius: 'var(--rs-radius-ctrl, 8px)',
            fontSize: 12,
            lineHeight: 1.55,
            background: isHighTokenMode ? 'rgba(245, 158, 11, 0.10)' : 'var(--rs-surface-subtle)',
            border: isHighTokenMode
              ? '1px solid rgba(245, 158, 11, 0.34)'
              : '1px solid var(--rs-border)',
            color: 'var(--rs-ink-2)',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              marginTop: 2,
              flexShrink: 0,
              color: isHighTokenMode ? '#d97706' : 'var(--rs-accent, #2563eb)',
            }}
          >
            <RsIcon name="info" mode={ui.iconStyle} size={13.5} />
          </span>
          <span>{t(activeModeMeta.tokenNoticeKey)}</span>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('settings.chat.visualPlacementHeading')}</span>
          <div style={actionsStyle} role="radiogroup" aria-label={t('settings.chat.visualPlacementGroupAria')}>
            {VISUAL_PLACEMENT_OPTIONS.map((opt) => {
              const active = settings.visualReplyPlacement === opt.value
              const optLabel = t(opt.labelKey)
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={t('settings.chat.visualPlacementOptionAria', { label: optLabel })}
                  title={t('settings.chat.visualPlacementOptionTitle', { label: optLabel })}
                  disabled={saving}
                  className={`rs-btn ${active ? 'rs-btn-primary' : 'rs-btn-secondary'}`}
                  onClick={() => void updatePatch({ visualReplyPlacement: opt.value })}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={opt.icon} label={optLabel} size={12} />
                </button>
              )
            })}
          </div>
        </div>

        {VISUAL_SWITCHES.map(([key, labelKey, descKey]) => {
          const label = t(labelKey)
          const description = t(descKey)
          return (
            <label className="rs-chat-integration-switch" key={key}>
              <span><strong>{label}</strong><span id={`${descriptionId}-${key}`}>{description}</span></span>
              <input
                type="checkbox"
                role="switch"
                aria-label={label}
                aria-describedby={`${descriptionId}-${key}`}
                checked={settings[key]}
                disabled={saving}
                onChange={(event) => void updatePatch({ [key]: event.target.checked })}
              />
            </label>
          )
        })}

        <div style={actionsStyle}>
          <SettingButton
            ui={ui}
            label={t('settings.chat.openVisualSidebarBtn')}
            icon="sidebar"
            onClick={() => uiStore.openVisualChartsSidebar({ subTab: 'session' })}
          />
          <SettingButton
            ui={ui}
            label={t('settings.chat.viewAllHistoryChartsBtn')}
            icon="clock"
            onClick={() => uiStore.navigateToVisualCharts({ subTab: 'history' })}
          />
          <SettingButton
            ui={ui}
            label={t('settings.chat.manageSavedChartsBtn')}
            icon="charts"
            onClick={() => uiStore.navigateToVisualCharts({ subTab: 'saved' })}
          />
        </div>
      </div>

      {error && <div role="alert" style={{ color: 'var(--rs-danger)' }}>{error}</div>}
    </section>
  )
}

function SettingButton({ ui, label, icon, onClick, disabled, submit, name }: {
  ui: ButtonStyle
  label: string
  icon: RsIconName
  onClick?: () => void
  disabled?: boolean
  submit?: boolean
  name?: string
}) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      className={`rs-btn ${submit ? 'rs-btn-primary' : 'rs-btn-secondary'}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={name ?? label}
      title={name ?? label}
    >
      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={icon} label={label} />
    </button>
  )
}

export function ChatAliasSettings({ config, uiStore, save }: SettingsProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const { t } = useI18n()
  const [draft, setDraft] = useState(() => normalizeChatAliases(config.chatAliases).join('\n'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const entries = draft.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const invalid = entries.find((entry) => !normalizeChatAlias(entry))
  const validation = invalid
    ? t('settings.chat.aliasInvalidMsg')
    : entries.length > MAX_CHAT_ALIASES ? t('settings.chat.aliasMaxMsg', { max: MAX_CHAT_ALIASES }) : ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (validation || saving) return
    const chatAliases = normalizeChatAliases(entries)
    setSaving(true)
    setError('')
    try {
      await save({ chatAliases }, t('settings.chat.aliasSavedToast'))
      setDraft(chatAliases.join('\n'))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.chat.aliasSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="rs-card" aria-label={t('settings.chat.aliasSectionAria')} onSubmit={(event) => void submit(event)} style={{ display: 'grid', gap: 8 }}>
      <h3 style={{ fontSize: 14, margin: 0 }}>{t('settings.chat.aliasHeading')}</h3>
      <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>{t('settings.chat.aliasHint')}</div>
      <textarea
        className="rs-input"
        aria-label={t('settings.chat.aliasHeading')}
        value={draft}
        rows={3}
        maxLength={1600}
        disabled={saving}
        placeholder="rs"
        style={{ ...fieldStyle, resize: 'vertical' }}
        onChange={(event) => setDraft(event.target.value)}
      />
      {(validation || error) && <div role="alert" style={{ color: 'var(--rs-danger)' }}>{validation || error}</div>}
      <div style={actionsStyle}>
        <SettingButton ui={ui} label={t('settings.chat.aliasSaveBtn')} icon="save" submit disabled={Boolean(validation) || saving} />
        <SettingButton ui={ui} label={t('settings.chat.aliasResetBtn')} icon="refresh" disabled={saving} onClick={() => setDraft(DEFAULT_CHAT_ALIASES.join('\n'))} />
      </div>
    </form>
  )
}

export function ChatPromptDirectorySettings({ config, uiStore, save }: SettingsProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const { t } = useI18n()
  const [entries, setEntries] = useState(() => normalizeChatPrompts(config.chatPrompts))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const valid = entries.every(({ title, text }) => title.trim() && text.trim())
  const canAdd = entries.filter(({ id }) => !isChatPromptPreset(id)).length < MAX_CUSTOM_CHAT_PROMPTS

  function edit(id: string, patch: Partial<Pick<ChatPromptEntry, 'title' | 'text' | 'enabled'>>) {
    setEntries((current) => current.map((entry) => entry.id === id ? { ...entry, ...patch } : entry))
  }

  function add() {
    setEntries((current) => {
      const ids = new Set(current.map(({ id }) => id))
      let index = 1
      while (ids.has(`custom-${index}`)) index++
      return [...current, { id: `custom-${index}`, title: '', text: '', enabled: true }]
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || saving) return
    const chatPrompts = normalizeChatPrompts(entries)
    setSaving(true)
    setError('')
    try {
      await save({ chatPrompts }, t('settings.chat.promptsSavedToast'))
      setEntries(chatPrompts)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.chat.promptsSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  async function copy(text: string) {
    try {
      await copyTextToClipboard(text)
      uiStore.showToast(t('settings.chat.promptsCopiedToast'))
    } catch {
      uiStore.showToast(t('settings.chat.promptsClipboardDeniedToast'))
    }
  }

  return (
    <form className="rs-card" data-rs-settings-section="chat-prompts" aria-label={t('settings.chat.promptsSectionAria')} onSubmit={(event) => void submit(event)} style={{ display: 'grid', gap: 10 }}>
      <h3 style={{ fontSize: 14, margin: 0 }}>{t('settings.chat.promptsHeading')}</h3>
      <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>{t('settings.chat.promptsHint')}</div>
      <div style={actionsStyle}>
        <SettingButton ui={ui} label={t('settings.chat.promptsAddBtn')} icon="plus" disabled={saving || !canAdd} onClick={add} />
        <SettingButton ui={ui} label={t('settings.chat.promptsResetBtn')} icon="refresh" disabled={saving} onClick={() => setEntries(restoreChatPromptDefaults)} />
        <SettingButton ui={ui} label={t('settings.chat.promptsSaveBtn')} icon="save" disabled={saving || !valid} submit />
      </div>
      {error && <div role="alert" style={{ color: 'var(--rs-danger)' }}>{error}</div>}
      {entries.length === 0 && <div style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>{t('settings.chat.promptsEmptyHint')}</div>}
      {entries.map(({ id, title, text, enabled }) => {
        const name = title.trim() || t('settings.chat.promptsUntitled')
        return (
          <div
            key={id}
            data-rs-prompt-entry={id}
            style={{ display: 'grid', minWidth: 0, gap: 6, padding: 10, borderRadius: 'var(--rs-radius-ctrl)', background: 'var(--rs-surface-subtle)' }}
          >
            <div style={actionsStyle}>
              <input
                className="rs-input"
                aria-label={t('settings.chat.promptsTitleAria')}
                placeholder={t('settings.chat.promptsTitlePlaceholder')}
                maxLength={MAX_CHAT_PROMPT_TITLE}
                required
                value={title}
                disabled={saving}
                onChange={(event) => edit(id, { title: event.target.value })}
                style={{ flex: '1 1 180px', minWidth: 0 }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  aria-label={t('settings.chat.promptsEnableAria', { name })}
                  checked={enabled}
                  disabled={saving}
                  onChange={(event) => edit(id, { enabled: event.target.checked })}
                />
                {t('common.action.enable')}
              </label>
              <SettingButton ui={ui} label={t('common.action.copy')} name={t('settings.chat.promptsCopyAria', { name })} icon="copy" disabled={!text.trim()} onClick={() => void copy(text)} />
              <SettingButton
                ui={ui}
                label={t('common.action.delete')}
                name={t('settings.chat.promptsDeleteAria', { name })}
                icon="trash"
                disabled={saving}
                onClick={() => setEntries((current) => current.filter((entry) => entry.id !== id))}
              />
            </div>
            <textarea
              className="rs-input"
              aria-label={t('settings.chat.promptsBodyAria')}
              placeholder={t('settings.chat.promptsBodyPlaceholder')}
              rows={2}
              maxLength={MAX_CHAT_PROMPT_TEXT}
              required
              value={text}
              disabled={saving}
              onChange={(event) => edit(id, { text: event.target.value })}
              style={{ ...fieldStyle, resize: 'vertical' }}
            />
          </div>
        )
      })}
    </form>
  )
}
