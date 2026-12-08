import { LOCALE_IDS, translate, type ResolvedLocaleId } from '../i18n/engine.ts'

export interface ChatPromptEntry {
  id: string
  title: string
  text: string
  enabled: boolean
}

export type VisualReplyMode = 'off' | 'on_demand' | 'always'
export type VisualReplyPlacement = 'turn_tail' | 'rs_panel' | 'sidebar_tab' | 'quick_hub'

export function buildReadingSpaceIntentPrompt(
  toolsEnabled: boolean,
  panelsEnabled: boolean,
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  if (!toolsEnabled) return ''
  return [
    translate(locale, 'chat.shortcuts.intentScope'),
    translate(locale, 'chat.shortcuts.intentHelp'),
    panelsEnabled
      ? translate(locale, 'chat.shortcuts.intentPanelsOn')
      : translate(locale, 'chat.shortcuts.intentPanelsOff'),
    translate(locale, 'chat.shortcuts.intentNoHallucinate'),
    translate(locale, 'chat.shortcuts.intentResolveContext'),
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
  if (
    name === 'rs_prepare_action' ||
    name === 'rs_propose_mindmap' ||
    name === 'rs_propose_note_organization' ||
    name === 'rs_propose_note_organizer_config'
  ) {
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

export function getChatOperationMenuPrompt(locale: ResolvedLocaleId = 'zh-CN'): string {
  return translate(locale, 'chat.shortcuts.operationMenuPrompt')
}

export const CHAT_OPERATION_MENU_PROMPT = getChatOperationMenuPrompt('zh-CN')

function normalizeMenuPrompt(text: string): string {
  return text.normalize('NFKC').replace(/[。.!！]$/u, '').toLowerCase()
}

export function isChatOperationMenuRequest(text: string): boolean {
  const lastParagraph = text.trim().split(/\r?\n[ \t]*\r?\n/u).at(-1)?.trim()
  if (!lastParagraph) return false
  const normalized = normalizeMenuPrompt(lastParagraph)
  return LOCALE_IDS.some((loc) => normalized === normalizeMenuPrompt(getChatOperationMenuPrompt(loc)))
}

export function getChatMenuTurn(source: { kind?: unknown; readingSpaceMenuTurn?: unknown } | undefined): number | undefined {
  const turn = source?.readingSpaceMenuTurn
  return source?.kind === CHAT_SHORTCUT_SOURCE && typeof turn === 'number' && Number.isSafeInteger(turn) && turn >= 0 ? turn : undefined
}

export function getLocalizedChatPrompts(locale: ResolvedLocaleId = 'zh-CN'): ChatPromptEntry[] {
  return [
    {
      id: 'import-pdf',
      title: translate(locale, 'chat.shortcuts.prompts.importPdfTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.importPdfText'),
      enabled: true,
    },
    {
      id: 'recent-excerpts',
      title: translate(locale, 'chat.shortcuts.prompts.recentExcerptsTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.recentExcerptsText'),
      enabled: true,
    },
    {
      id: 'reading-reminder',
      title: translate(locale, 'chat.shortcuts.prompts.readingReminderTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.readingReminderText'),
      enabled: true,
    },
    {
      id: 'guide',
      title: translate(locale, 'chat.shortcuts.prompts.guideTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.guideText'),
      enabled: true,
    },
    {
      id: 'reading-review-summary',
      title: translate(locale, 'chat.shortcuts.prompts.readingReviewSummaryTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.readingReviewSummaryText'),
      enabled: true,
    },
    {
      id: 'search-library',
      title: translate(locale, 'chat.shortcuts.prompts.searchLibraryTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.searchLibraryText'),
      enabled: false,
    },
    {
      id: 'feedback',
      title: translate(locale, 'chat.shortcuts.prompts.feedbackTitle'),
      text: translate(locale, 'chat.shortcuts.prompts.feedbackText'),
      enabled: false,
    },
  ]
}

// These start from the examples in the bundled guide's prompt directory (zh-CN authoritative defaults).
export const DEFAULT_CHAT_PROMPTS: readonly ChatPromptEntry[] = getLocalizedChatPrompts('zh-CN')

const CHAT_PROMPT_PRESET_IDS = new Set(DEFAULT_CHAT_PROMPTS.map(({ id }) => id))
const PANEL_PROMPT_IDS = new Set(['import-pdf', 'recent-excerpts', 'reading-reminder'])

export function isPanelPrompt(prompt: ChatPromptEntry): boolean {
  if (!PANEL_PROMPT_IDS.has(prompt.id)) return false
  return LOCALE_IDS.some((loc) =>
    getLocalizedChatPrompts(loc).some(({ id, text }) => prompt.id === id && prompt.text === text),
  )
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

export function restoreChatPromptDefaults(
  entries: readonly ChatPromptEntry[],
  locale: ResolvedLocaleId = 'zh-CN',
): ChatPromptEntry[] {
  return [...getLocalizedChatPrompts(locale), ...entries.filter(({ id }) => !isChatPromptPreset(id))]
}

export function matchChatAlias(text: string, aliases: readonly string[]): string | undefined {
  const input = text.trim()
  const token = /^[^\s:：]+/u.exec(input)?.[0]
  if (!token) return undefined
  const alias = normalizeChatAlias(token)
  if (!alias || !aliases.includes(alias)) return undefined
  return input.slice(token.length).replace(/^[\s:：]+/u, '')
}
