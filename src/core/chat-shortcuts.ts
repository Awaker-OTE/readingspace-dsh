export interface ChatPromptEntry {
  id: string
  title: string
  text: string
  enabled: boolean
}

export type VisualReplyMode = 'off' | 'on_demand' | 'always'
export type VisualReplyPlacement = 'turn_tail' | 'rs_panel' | 'sidebar_tab' | 'quick_hub'

export function buildReadingSpaceIntentPrompt(toolsEnabled: boolean, panelsEnabled: boolean): string {
  if (!toolsEnabled) return ''
  return [
    '仅在用户确实询问或操作 ReadingSpace 时使用其工具。闲聊与通用编程问题照常回答。',
    '询问怎么做、功能在哪或如何排查时，用 rs_help 给出步骤与手册原图。',
    panelsEnabled
      ? '明确要求导入 PDF、选择摘录或设置阅读提醒时，用 rs_prepare_action 打开对应面板；协同推演思维导图并需用户确认写回方式时，用 rs_propose_mindmap 生成三模式授权写回卡片。由用户核对并提交。'
      : '回答内操作面板已关闭。需要提交表单时，请指引用户前往工作台。',
    '缺少文件、书名或时间时，让用户在面板选择或简短追问。禁止编造路径、书目和时间。',
    '遇到「这本」「刚才那几条」先核实对话中的文献和摘录。想以后看只是意向，先提供待读或阅读提醒选择。明确要求从已选摘录生成导图时，使用摘录面板或已有导图工具，并保留摘录出处。',
  ].join('\n')
}

export interface ChatIntegrationSettings {
  aliasesEnabled: boolean
  slashCommandEnabled: boolean
  panelsEnabled: boolean
  toolsEnabled: boolean
  visualReplyMode: VisualReplyMode
  visualReplyPlacement: VisualReplyPlacement
  visualAutoOpenSidebar: boolean
  visualAutoOpenQuickHub: boolean
  visualShowHistory: boolean
  visualAutoSaveHistory: boolean
}

const VALID_VISUAL_MODES: readonly VisualReplyMode[] = ['off', 'on_demand', 'always']
const VALID_VISUAL_PLACEMENTS: readonly VisualReplyPlacement[] = ['turn_tail', 'rs_panel', 'sidebar_tab', 'quick_hub']
const BOOLEAN_INTEGRATION_KEYS = [
  'aliasesEnabled',
  'slashCommandEnabled',
  'panelsEnabled',
  'toolsEnabled',
  'visualAutoOpenSidebar',
  'visualAutoOpenQuickHub',
  'visualShowHistory',
  'visualAutoSaveHistory',
] as const

export const DEFAULT_CHAT_INTEGRATION: ChatIntegrationSettings = {
  aliasesEnabled: true,
  slashCommandEnabled: true,
  panelsEnabled: true,
  toolsEnabled: true,
  visualReplyMode: 'on_demand',
  visualReplyPlacement: 'turn_tail',
  visualAutoOpenSidebar: true,
  visualAutoOpenQuickHub: true,
  visualShowHistory: true,
  visualAutoSaveHistory: true,
}

export function normalizeChatIntegration(value: unknown, current = DEFAULT_CHAT_INTEGRATION): ChatIntegrationSettings {
  const settings: ChatIntegrationSettings = { ...DEFAULT_CHAT_INTEGRATION, ...current }
  if (!value || typeof value !== 'object') return settings
  const input = value as Record<string, unknown>
  for (const key of BOOLEAN_INTEGRATION_KEYS) {
    const enabled = input[key]
    if (typeof enabled === 'boolean') settings[key] = enabled
  }
  if (typeof input.visualReplyMode === 'string' && (VALID_VISUAL_MODES as readonly string[]).includes(input.visualReplyMode)) {
    settings.visualReplyMode = input.visualReplyMode as VisualReplyMode
  }
  if (
    typeof input.visualReplyPlacement === 'string' &&
    (VALID_VISUAL_PLACEMENTS as readonly string[]).includes(input.visualReplyPlacement)
  ) {
    settings.visualReplyPlacement = input.visualReplyPlacement as VisualReplyPlacement
  }
  return settings
}

export function isReadingSpaceToolEnabled(name: string, settings: ChatIntegrationSettings): boolean {
  if (name === 'rs_show_widget') return settings.visualReplyMode !== 'off'
  if (name === 'rs_prepare_action' || name === 'rs_propose_mindmap') {
    return settings.toolsEnabled && settings.panelsEnabled
  }
  return settings.toolsEnabled
}

export const DEFAULT_CHAT_ALIASES = ['rs', '#rs'] as const
export const MAX_CHAT_ALIASES = 24
export const MAX_CUSTOM_CHAT_PROMPTS = 40
export const MAX_CHAT_PROMPT_TITLE = 64
export const MAX_CHAT_PROMPT_TEXT = 4000
export const CHAT_SHORTCUT_SOURCE = 'readingspace-chat-shortcut'
export const CHAT_OPERATION_MENU_PROMPT = '打开 ReadingSpace 操作清单'

export function isChatOperationMenuRequest(text: string): boolean {
  const lastParagraph = text.trim().split(/\r?\n[ \t]*\r?\n/u).at(-1)?.trim()
  return lastParagraph?.normalize('NFKC').replace(/[。.!！]$/u, '').toLowerCase() === CHAT_OPERATION_MENU_PROMPT.toLowerCase()
}

export function getChatMenuTurn(source: { kind?: unknown; readingSpaceMenuTurn?: unknown } | undefined): number | undefined {
  const turn = source?.readingSpaceMenuTurn
  return source?.kind === CHAT_SHORTCUT_SOURCE && typeof turn === 'number' && Number.isSafeInteger(turn) && turn >= 0 ? turn : undefined
}

// These start from the examples in the bundled guide's 对话提示词目录.
export const DEFAULT_CHAT_PROMPTS: readonly ChatPromptEntry[] = [
  {
    id: 'import-pdf',
    title: '导入 PDF',
    text: '请在回答末尾打开 ReadingSpace 的 PDF 导入面板，我来选择 PDF、确认书名和标签再导入。',
    enabled: true,
  },
  {
    id: 'recent-excerpts',
    title: '最近摘录',
    text: '请打开 ReadingSpace 最近一批摘录的勾选面板，显示原句和出处，我来选哪些加入速记。',
    enabled: true,
  },
  {
    id: 'reading-reminder',
    title: '阅读提醒',
    text: '请打开 ReadingSpace 阅读提醒面板。15 分钟后提醒我读《填入书名》第二章，有多册就让我在面板选。',
    enabled: true,
  },
  {
    id: 'guide',
    title: '查手册',
    text: 'ReadingSpace 怎么导入本地 PDF？请给步骤和原图。',
    enabled: true,
  },
  {
    id: 'reading-review-summary',
    title: '待阅读与复习汇总',
    text: '请用 ReadingSpace 查看待读文献和到期闪卡，汇总待处理数量。先列最多三本待读文献，有到期闪卡时指引我打开「摘录卡片 → 生词与术语本」。',
    enabled: true,
  },
  {
    id: 'search-library',
    title: '查藏书文献',
    text: '请在 ReadingSpace 查找标题含「填入关键词」的文献，列出标题和阅读状态。',
    enabled: false,
  },
  {
    id: 'feedback',
    title: '整理反馈',
    text: '请把我刚才描述的 ReadingSpace 问题整理成复现记录，包含操作路径、实际结果和预期结果。',
    enabled: false,
  },
]

const CHAT_PROMPT_PRESET_IDS = new Set(DEFAULT_CHAT_PROMPTS.map(({ id }) => id))

export function isPanelPrompt(prompt: ChatPromptEntry): boolean {
  return ['import-pdf', 'recent-excerpts', 'reading-reminder'].includes(prompt.id) &&
    DEFAULT_CHAT_PROMPTS.some(({ id, text }) => prompt.id === id && prompt.text === text)
}

export function isChatPromptPreset(id: string): boolean {
  return CHAT_PROMPT_PRESET_IDS.has(id)
}

export function normalizeChatAlias(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const alias = value.normalize('NFKC').trim().toLowerCase()
  return /^#?[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]{0,23}$/u.test(alias) ? alias : null
}

export function normalizeChatAliases(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_CHAT_ALIASES]
  const aliases = new Set<string>()
  for (const entry of value) {
    const alias = normalizeChatAlias(entry)
    if (alias) aliases.add(alias)
    if (aliases.size >= MAX_CHAT_ALIASES) break
  }
  return [...aliases]
}

export function normalizeChatPrompts(value: unknown): ChatPromptEntry[] {
  if (!Array.isArray(value)) return DEFAULT_CHAT_PROMPTS.map((entry) => ({ ...entry }))
  const entries = new Map<string, ChatPromptEntry>()
  let customCount = 0
  for (const entry of value) {
    if (!entry || typeof entry.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(entry.id)) continue
    if (typeof entry.title !== 'string' || typeof entry.text !== 'string' || entries.has(entry.id)) continue
    const title = entry.title.trim().slice(0, MAX_CHAT_PROMPT_TITLE)
    const text = entry.text.trim().slice(0, MAX_CHAT_PROMPT_TEXT)
    if (!title || !text) continue
    if (!isChatPromptPreset(entry.id)) {
      if (customCount >= MAX_CUSTOM_CHAT_PROMPTS) continue
      customCount++
    }
    entries.set(entry.id, { id: entry.id, title, text, enabled: entry.enabled === true })
  }
  return [...entries.values()]
}

export function restoreChatPromptDefaults(entries: readonly ChatPromptEntry[]): ChatPromptEntry[] {
  return [...DEFAULT_CHAT_PROMPTS.map((entry) => ({ ...entry })), ...entries.filter(({ id }) => !isChatPromptPreset(id))]
}

export function matchChatAlias(text: string, aliases: readonly string[]): string | undefined {
  const input = text.trim()
  const token = /^[^\s:：]+/u.exec(input)?.[0]
  if (!token) return undefined
  const alias = normalizeChatAlias(token)
  if (!alias || !aliases.includes(alias)) return undefined
  return input.slice(token.length).replace(/^[\s:：]+/u, '')
}
