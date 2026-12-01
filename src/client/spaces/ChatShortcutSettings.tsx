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
  ['aliasesEnabled', '识别对话简写', '识别 RS、#rs 和自定义简写。'],
  ['slashCommandEnabled', '显示 /rs 指令', '在 DSH 原生命令菜单显示 ReadingSpace。'],
  ['panelsEnabled', '显示回答内操作面板', '显示当前和历史回答中的操作清单、表单和快捷操作。'],
  ['toolsEnabled', '允许 AI 调用 ReadingSpace 工具', '允许模型查询或处理 ReadingSpace 中的资料。'],
] as const

const VISUAL_MODE_OPTIONS: ReadonlyArray<{
  value: VisualReplyMode
  label: string
  icon: RsIconName
  hint: string
  tokenNotice: string
}> = [
  {
    value: 'off',
    label: '关闭',
    icon: 'eyeOff',
    hint: '停用可视化工具与系统指令，零额外 Token 开销。',
    tokenNotice: '已移除可视化指令与工具定义，额外 Token 消耗为 0。',
  },
  {
    value: 'on_demand',
    label: '按需生成',
    icon: 'sparkles',
    hint: '讲解概念、流程架构、对比分析或数据归纳时自动生成图表。',
    tokenNotice:
      'Token 用量参考：未画图的普通回答不产生额外输出（仅占约 950 输入 Tokens 且多命中前缀缓存）；触发绘图时，每张图表预计额外消耗约 600～2,500 输出 Tokens 并增加 1 次工具往返。',
  },
  {
    value: 'always',
    label: '每轮必带',
    icon: 'charts',
    hint: '每轮回答末尾均生成一张呼应正文的总结或结构图表。',
    tokenNotice:
      'Token 用量提醒：「每轮必带」会在每次回答末尾均调用工具绘图，每轮预计额外消耗约 600～2,500 输出 Tokens（开启思考模型时可能更高）并多 1 次请求往返；高频简短问答建议切回「按需生成」或按需关闭。',
  },
]

const VISUAL_PLACEMENT_OPTIONS: ReadonlyArray<{ value: VisualReplyPlacement; label: string; icon: RsIconName }> = [
  { value: 'turn_tail', label: '对话回答末端', icon: 'messageSquare' },
  { value: 'rs_panel', label: 'ReadingSpace 回答面板内', icon: 'layout' },
  { value: 'sidebar_tab', label: '右侧栏「可视画布」Tab', icon: 'sidebar' },
  { value: 'quick_hub', label: '顶栏「RS 快捷台」', icon: 'synapse' },
]

const VISUAL_SWITCHES = [
  ['visualAutoSaveHistory', '自动保存历史对话图表', '开启后，对话中生成的每张可视化卡片均自动归档至「全部历史」，重启或切换对话不丢失；关闭则仅保留手动收藏的图表。'],
  ['visualAutoOpenSidebar', '新图表生成时自动弹开右侧边栏', '当主展示位置选为右侧栏时，新产出图表自动展开右侧「可视画布」Tab。'],
  ['visualAutoOpenQuickHub', '新图表生成时自动打开 RS 快捷台', '当主展示位置选为快捷台时，新产出图表自动展开顶栏 RS 快捷台画布页。'],
  ['visualShowHistory', '显示对话内已生成图表', '暂停后续生成时仍保留历史已画出的图表；关闭此项则隐藏对话内图表。'],
] as const

export function ChatIntegrationSettingsView({ config, uiStore, save }: SettingsProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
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
      await save({ chatIntegration: patch }, '已保存 DSH 对话集成设置')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存对话集成设置失败')
    } finally {
      setSaving(false)
    }
  }

  const activeModeMeta =
    VISUAL_MODE_OPTIONS.find((m) => m.value === settings.visualReplyMode) ?? VISUAL_MODE_OPTIONS[1]
  const activeModeHint = activeModeMeta.hint
  const isHighTokenMode = settings.visualReplyMode === 'always'

  return (
    <section className="rs-card rs-chat-integration-settings" data-rs-settings-section="chat-integration" aria-label="DSH 对话集成" aria-busy={saving}>
      <h3>DSH 对话集成</h3>
      {INTEGRATION_SWITCHES.map(([key, label, description]) => (
        <label className="rs-chat-integration-switch" key={key}>
          <span><strong>{label}</strong><span id={`${descriptionId}-${key}`}>{description}</span></span>
          <input type="checkbox" role="switch" aria-label={label} aria-describedby={`${descriptionId}-${key}`}
            checked={settings[key]} disabled={saving} onChange={(event) => void updatePatch({ [key]: event.target.checked })} />
        </label>
      ))}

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
            <strong style={{ fontSize: 13.5 }}>可视化回复与图表</strong>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>{activeModeHint}</div>
          </div>
          <div className="rs-segmented" role="radiogroup" aria-label="可视化回复生成模式">
            {VISUAL_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={settings.visualReplyMode === opt.value}
                aria-label={`可视化回复生成：${opt.label}`}
                title={opt.hint}
                disabled={saving}
                className="rs-segmented-item"
                data-active={settings.visualReplyMode === opt.value}
                onClick={() => void updatePatch({ visualReplyMode: opt.value })}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={opt.icon} label={opt.label} size={12} />
              </button>
            ))}
          </div>
        </div>

        <div
          role="note"
          aria-label="可视化回复 Token 用量提示"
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
          <span>{activeModeMeta.tokenNotice}</span>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>主展示位置（即时切换）</span>
          <div style={actionsStyle} role="radiogroup" aria-label="可视化回复主展示位置">
            {VISUAL_PLACEMENT_OPTIONS.map((opt) => {
              const active = settings.visualReplyPlacement === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`主展示位置：${opt.label}`}
                  title={`将可视化回复展示在：${opt.label}`}
                  disabled={saving}
                  className={`rs-btn ${active ? 'rs-btn-primary' : 'rs-btn-secondary'}`}
                  onClick={() => void updatePatch({ visualReplyPlacement: opt.value })}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={opt.icon} label={opt.label} size={12} />
                </button>
              )
            })}
          </div>
        </div>

        {VISUAL_SWITCHES.map(([key, label, description]) => (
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
        ))}

        <div style={actionsStyle}>
          <SettingButton
            ui={ui}
            label="打开右侧「可视画布」Tab"
            icon="sidebar"
            onClick={() => uiStore.openVisualChartsSidebar({ subTab: 'session' })}
          />
          <SettingButton
            ui={ui}
            label="查看全部历史图表"
            icon="clock"
            onClick={() => uiStore.navigateToVisualCharts({ subTab: 'history' })}
          />
          <SettingButton
            ui={ui}
            label="管理收藏图表库"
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
