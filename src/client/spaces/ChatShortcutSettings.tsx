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
} from '../../core/chat-shortcuts.ts'
import type { ReadingSpacePluginConfig } from '../../core/types.ts'
import { RsBtnLabel, type RsIconName } from '../icons.tsx'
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
  ['aliasesEnabled', '识别对话简写', '识别 RS、#rs 和自定义简写。'],
  ['slashCommandEnabled', '显示 /rs 指令', '在 DSH 原生命令菜单显示 ReadingSpace。'],
  ['panelsEnabled', '显示回答内操作面板', '显示当前和历史回答中的操作清单、表单和快捷操作。'],
  ['toolsEnabled', '允许 AI 调用 ReadingSpace 工具', '允许模型查询或处理 ReadingSpace 中的资料。'],
] as const

export function ChatIntegrationSettingsView({ config, uiStore, save }: SettingsProps) {
  const current = useSyncExternalStore(uiStore.subscribe, () => uiStore.getSnapshot().chatIntegration, () => uiStore.getSnapshot().chatIntegration)
  const settings = current ?? normalizeChatIntegration(config.chatIntegration)
  const descriptionId = useId()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function change(key: keyof ChatIntegrationSettings, enabled: boolean) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await save({ chatIntegration: { [key]: enabled } }, '已保存 DSH 对话集成设置')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存对话集成设置失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rs-card rs-chat-integration-settings" data-rs-settings-section="chat-integration" aria-label="DSH 对话集成" aria-busy={saving}>
      <h3>DSH 对话集成</h3>
      {INTEGRATION_SWITCHES.map(([key, label, description]) => (
        <label className="rs-chat-integration-switch" key={key}>
          <span><strong>{label}</strong><span id={`${descriptionId}-${key}`}>{description}</span></span>
          <input type="checkbox" role="switch" aria-label={label} aria-describedby={`${descriptionId}-${key}`}
            checked={settings[key]} disabled={saving} onChange={(event) => void change(key, event.target.checked)} />
        </label>
      ))}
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
  const [draft, setDraft] = useState(() => normalizeChatAliases(config.chatAliases).join('\n'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const entries = draft.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const invalid = entries.find((entry) => !normalizeChatAlias(entry))
  const validation = invalid
    ? '每个简写可用汉字、字母、数字、下划线或连字符，开头可加 #。'
    : entries.length > MAX_CHAT_ALIASES ? `最多可保存 ${MAX_CHAT_ALIASES} 个简写。` : ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (validation || saving) return
    const chatAliases = normalizeChatAliases(entries)
    setSaving(true)
    setError('')
    try {
      await save({ chatAliases }, '已保存对话简写')
      setDraft(chatAliases.join('\n'))
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存对话简写失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="rs-card" aria-label="对话简写设置" onSubmit={(event) => void submit(event)} style={{ display: 'grid', gap: 8 }}>
      <h3 style={{ fontSize: 14, margin: 0 }}>对话简写</h3>
      <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>一行一个，大小写通用。可单独发送简写，也可以追加请求，例如「#rs 导入 PDF」。</div>
      <textarea
        className="rs-input"
        aria-label="对话简写"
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
        <SettingButton ui={ui} label="保存对话简写" icon="save" submit disabled={Boolean(validation) || saving} />
        <SettingButton ui={ui} label="恢复默认简写" icon="refresh" disabled={saving} onClick={() => setDraft(DEFAULT_CHAT_ALIASES.join('\n'))} />
      </div>
    </form>
  )
}

export function ChatPromptDirectorySettings({ config, uiStore, save }: SettingsProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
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
      await save({ chatPrompts }, '已保存对话提示词目录')
      setEntries(chatPrompts)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存提示词失败')
    } finally {
      setSaving(false)
    }
  }

  async function copy(text: string) {
    try {
      await copyTextToClipboard(text)
      uiStore.showToast('已复制提示词')
    } catch {
      uiStore.showToast('无法访问剪贴板，请选中正文复制')
    }
  }

  return (
    <form className="rs-card" data-rs-settings-section="chat-prompts" aria-label="对话提示词目录设置" onSubmit={(event) => void submit(event)} style={{ display: 'grid', gap: 10 }}>
      <h3 style={{ fontSize: 14, margin: 0 }}>对话提示词目录</h3>
      <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>启用的条目保存后会出现在 /rs 和回答里的「提示词」中。</div>
      <div style={actionsStyle}>
        <SettingButton ui={ui} label="新增提示词" icon="plus" disabled={saving || !canAdd} onClick={add} />
        <SettingButton ui={ui} label="恢复默认提示词" icon="refresh" disabled={saving} onClick={() => setEntries(restoreChatPromptDefaults)} />
        <SettingButton ui={ui} label="保存对话提示词" icon="save" disabled={saving || !valid} submit />
      </div>
      {error && <div role="alert" style={{ color: 'var(--rs-danger)' }}>{error}</div>}
      {entries.length === 0 && <div style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>暂无提示词，可以新增或恢复默认。</div>}
      {entries.map(({ id, title, text, enabled }) => {
        const name = title.trim() || '新提示词'
        return (
          <div
            key={id}
            data-rs-prompt-entry={id}
            style={{ display: 'grid', minWidth: 0, gap: 6, padding: 10, borderRadius: 'var(--rs-radius-ctrl)', background: 'var(--rs-surface-subtle)' }}
          >
            <div style={actionsStyle}>
              <input
                className="rs-input"
                aria-label="提示词标题"
                placeholder="标题"
                maxLength={MAX_CHAT_PROMPT_TITLE}
                required
                value={title}
                disabled={saving}
                onChange={(event) => edit(id, { title: event.target.value })}
                style={{ flex: '1 1 180px', minWidth: 0 }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" aria-label={`启用${name}`} checked={enabled} disabled={saving}
                  onChange={(event) => edit(id, { enabled: event.target.checked })} />启用
              </label>
              <SettingButton ui={ui} label="复制" name={`复制${name}`} icon="copy" disabled={!text.trim()} onClick={() => void copy(text)} />
              <SettingButton ui={ui} label="删除" name={`删除${name}`} icon="trash" disabled={saving}
                onClick={() => setEntries((current) => current.filter((entry) => entry.id !== id))} />
            </div>
            <textarea
              className="rs-input"
              aria-label="提示词正文"
              placeholder="填到对话里的提示词"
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
