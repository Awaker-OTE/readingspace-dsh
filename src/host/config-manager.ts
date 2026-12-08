import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { normalizeChatAliases, normalizeChatIntegration, normalizeChatPrompts } from '../core/chat-shortcuts.ts'
import { DEFAULT_NOTE_ORGANIZER_SETTINGS, normalizeNoteOrganizerSettings } from '../core/note-organizer.ts'
import {
  DEFAULT_READING_SPACE_BRIDGE_PORT,
  normalizeReadingStatusStyles,
  type AiPromptsConfig,
  type AnnotationStyle,
  type ArchiveCardStyle,
  type ArchiveSortBy,
  type ArchiveViewMode,
  type BuiltinHighlightColor,
  type ButtonDisplayMode,
  type ColorLabelsConfig,
  type DshModelRoute,
  type ExcerptAutoMindGroupMode,
  type ExcerptAutoMindWriteAction,
  type HeatmapPaletteId,
  type HighlightCardLayout,
  type HighlightColor,
  type HighlightPaletteItem,
  type HighlightSortBy,
  type HomeWidgetId,
  type HomeWidgetLayoutItem,
  type HomeWidgetSize,
  type IconStyle,
  type IntegrationsConfig,
  type LanguagePreference,
  type MindCardStyle,
  type MiniDockChatCorner,
  type NoteOrganizerSettings,
  type QuickQueryTemplate,
  type ReadingSpacePluginConfig,
  type ReadingStatusStylesConfig,
  type RsColorMode,
  type RsSkinId,
  type RsThemeId,
  type SortDirection,
  type SpaceId,
  type SynapseConvertBehavior,
  type ToolbarId,
  type TtsCloudPresetId,
  type TtsEngineConfig,
} from '../core/types.ts'
import { DEFAULT_COLOR_LABELS, normalizeHighlightPalette } from '../core/highlight-palette.ts'
import { atomicWriteUtf8, ReadingSpaceVaultStore } from '../core/vault-store.ts'
import { LOCALES, normalizeLocaleId, translate, type LocaleId } from '../i18n/engine.ts'

export { DEFAULT_COLOR_LABELS, normalizeHighlightPalette }

const VALID_SKINS = new Set<RsSkinId>(['classic', 'nebula', 'feather'])
const VALID_THEMES = new Set<RsThemeId>([
  'editorial-ink',
  'linear-slate',
  'warm-craft',
  'violet-ink',
  'emerald-mint',
  'yunmoor-blue',
  'amber-gilt',
])
const VALID_HEATMAP_PALETTES = new Set<HeatmapPaletteId>([
  'forest',
  'ocean',
  'amber',
  'twilight',
  'coral',
  'theme',
])
const VALID_COLOR_MODES = new Set<RsColorMode>(['auto', 'light', 'dark'])
const VALID_LANGUAGES = new Set<LanguagePreference>(['auto', 'zh-CN', 'en', 'ja'])
const VALID_BUTTON_MODES = new Set<ButtonDisplayMode>(['both', 'icon', 'text'])
const VALID_ARCHIVE_VIEW_MODES = new Set<ArchiveViewMode>(['card', 'list'])
const VALID_ARCHIVE_CARD_STYLES = new Set<ArchiveCardStyle>(['gallery', 'classic'])
const VALID_ARCHIVE_SORT_BY = new Set<ArchiveSortBy>([
  'lastRead',
  'createdAt',
  'progress',
  'noteCount',
  'readingTime',
  'title',
])
const VALID_HIGHLIGHT_SORT_BY = new Set<HighlightSortBy>(['bookOrder', 'updated', 'created', 'commentCount'])
const VALID_SORT_DIRECTIONS = new Set<SortDirection>(['asc', 'desc'])
const VALID_TTS_PRESETS = new Set<TtsCloudPresetId>(['azure', 'openai', 'dashscope', 'siliconflow', 'custom'])

export const DEFAULT_NAV_TAB_ORDER: SpaceId[] = [
  'home',
  'archive',
  'reader',
  'highlights',
  'synapse',
  'mind',
  'charts',
  'audio',
  'data',
  'settings',
]
const VALID_SPACES = new Set<SpaceId>(DEFAULT_NAV_TAB_ORDER)
const VALID_MIND_CARD_STYLES = new Set<MindCardStyle>([
  'classic',
  'minimal-underline',
  'filled-pill',
  'crisp-outline',
  'compact',
])
const VALID_TOOLBAR_IDS = new Set<ToolbarId>([
  'workbench-header',
  'selection-toolbar',
  'reader-toolbar',
  'reader-card-toolbar',
  'mindmap-toolbar',
  'synapse-toolbar',
])

export function normalizeNavTabOrder(raw: unknown): SpaceId[] {
  const out: SpaceId[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === 'string' &&
        item !== 'settings' &&
        VALID_SPACES.has(item as SpaceId) &&
        !out.includes(item as SpaceId)
      ) {
        out.push(item as SpaceId)
      }
    }
  }
  for (const s of DEFAULT_NAV_TAB_ORDER) {
    if (s !== 'settings' && !out.includes(s)) out.push(s)
  }
  out.push('settings')
  return out
}

export function normalizeHiddenNavTabs(raw: unknown): SpaceId[] {
  if (!Array.isArray(raw)) return []
  const out: SpaceId[] = []
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      item !== 'settings' &&
      VALID_SPACES.has(item as SpaceId) &&
      !out.includes(item as SpaceId)
    ) {
      out.push(item as SpaceId)
    }
  }
  return out
}

export function normalizeToolbarHiddenItems(raw: unknown): Partial<Record<ToolbarId, string[]>> {
  if (!raw || typeof raw !== 'object') return {}
  const src = raw as Record<string, unknown>
  const out: Partial<Record<ToolbarId, string[]>> = {}
  for (const [k, v] of Object.entries(src)) {
    if (!VALID_TOOLBAR_IDS.has(k as ToolbarId) || !Array.isArray(v)) continue
    const items = Array.from(
      new Set(v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())),
    )
    if (items.length > 0) {
      out[k as ToolbarId] = items
    }
  }
  return out
}

export function normalizeMindCardStyle(raw: unknown): MindCardStyle {
  return typeof raw === 'string' && VALID_MIND_CARD_STYLES.has(raw as MindCardStyle)
    ? (raw as MindCardStyle)
    : 'classic'
}

export const DEFAULT_HOME_WIDGETS: HomeWidgetLayoutItem[] = [
  { id: 'stats-overview', visible: true, size: 'L' },
  { id: 'pomodoro-clock', visible: true, size: 'M' },
  { id: 'daily-goals', visible: true, size: 'M' },
  { id: 'pomodoro-board', visible: true, size: 'M' },
  { id: 'vocab-flashcard', visible: true, size: 'M' },
  { id: 'recent-reading', visible: true, size: 'M' },
  { id: 'daily-review', visible: true, size: 'M' },
  { id: 'quick-capture', visible: true, size: 'M' },
  { id: 'mini-audio', visible: true, size: 'M' },
  { id: 'synapse-preview', visible: false, size: 'M' },
  { id: 'mind-tags', visible: false, size: 'M' },
  { id: 'activity-heatmap', visible: true, size: 'L' },
]

const VALID_HOME_WIDGET_IDS = new Set<HomeWidgetId>(DEFAULT_HOME_WIDGETS.map((w) => w.id))
const VALID_HOME_WIDGET_SIZES = new Set<HomeWidgetSize>(['S', 'M', 'L'])

export function normalizeHomeWidgets(raw: unknown): HomeWidgetLayoutItem[] {
  const out: HomeWidgetLayoutItem[] = []
  const seen = new Set<HomeWidgetId>()
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const r = item as Partial<HomeWidgetLayoutItem>
      if (typeof r.id !== 'string' || !VALID_HOME_WIDGET_IDS.has(r.id as HomeWidgetId)) continue
      const id = r.id as HomeWidgetId
      if (seen.has(id)) continue
      seen.add(id)
      const def = DEFAULT_HOME_WIDGETS.find((d) => d.id === id)!
      const size: HomeWidgetSize =
        typeof r.size === 'string' && VALID_HOME_WIDGET_SIZES.has(r.size as HomeWidgetSize)
          ? (r.size as HomeWidgetSize)
          : def.size
      out.push({
        id,
        visible: typeof r.visible === 'boolean' ? r.visible : def.visible,
        size,
      })
    }
  }
  for (const def of DEFAULT_HOME_WIDGETS) {
    if (!seen.has(def.id)) {
      out.push({ ...def })
    }
  }
  return out
}

export function normalizeSynapseConvertBehavior(raw: unknown): SynapseConvertBehavior {
  return raw === 'move' || raw === 'keep' || raw === 'ask' ? raw : 'ask'
}

export function normalizeMiniDockChatCorner(raw: unknown): MiniDockChatCorner {
  return raw === 'top-right' || raw === 'bottom-left' || raw === 'top-left' || raw === 'bottom-right'
    ? raw
    : 'bottom-right'
}

export function normalizeAutoMindStyle(raw: unknown): AnnotationStyle {
  return raw === 'underline' || raw === 'wavy' || raw === 'highlight' ? raw : 'highlight'
}

export function normalizeAutoMindColor(raw: unknown): HighlightColor {
  if (
    raw === 'yellow' ||
    raw === 'green' ||
    raw === 'blue' ||
    raw === 'purple' ||
    raw === 'red' ||
    (typeof raw === 'string' && /^c-#[0-9a-fA-F]{6}$/.test(raw))
  ) {
    return raw as HighlightColor
  }
  return 'yellow'
}

export function normalizeAutoMindGroupMode(raw: unknown): ExcerptAutoMindGroupMode {
  return raw === 'toc-chapter' || raw === 'root' || raw === 'selected-node' ? raw : 'selected-node'
}

export function normalizeAutoMindWriteAction(raw: unknown): ExcerptAutoMindWriteAction {
  return raw === 'merge' || raw === 'child' ? raw : 'child'
}

/**
 * Built-in Prompt Micro-Templates ported from Obsidian ReadingSpace (`smart-insight` & `aiDictionarySettings`),
 * ready to run out-of-the-box on DeepSeek Harness (`fast-llm` or `dsh-agent`).
 */
function normalizeSelectionToolbarRows(value: unknown): ReadingSpacePluginConfig['selectionToolbarRows'] {
  return value === 1 || value === 2 || value === 3 ? value : 'auto'
}

export function getLocalizedDefaultQuickTemplates(locale: LocaleId = 'zh-CN'): QuickQueryTemplate[] {
  const q = LOCALES[locale].host.config.quickTemplates
  return [
    {
      id: 'quick-explain',
      label: q.quickExplainLabel,
      shortLabel: q.quickExplainShort,
      icon: 'lightbulb',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: q.quickExplainPrompt,
    },
    {
      id: 'quick-translate',
      label: q.quickTranslateLabel,
      shortLabel: q.quickTranslateShort,
      icon: 'globe',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: q.quickTranslatePrompt,
    },
    {
      id: 'word-detail',
      label: q.wordDetailLabel,
      shortLabel: q.wordDetailShort,
      icon: 'reader',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: q.wordDetailPrompt,
    },
    {
      id: 'syntax-tree',
      label: q.syntaxTreeLabel,
      shortLabel: q.syntaxTreeShort,
      icon: 'syntax',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: q.syntaxTreePrompt,
    },
    {
      id: 'knowledge-link',
      label: q.knowledgeLinkLabel,
      shortLabel: q.knowledgeLinkShort,
      icon: 'puzzle',
      engine: 'dsh-agent',
      builtin: true,
      enabled: true,
      prompt: q.knowledgeLinkPrompt,
    },
    {
      id: 'card-explain',
      label: q.cardExplainLabel,
      shortLabel: q.cardExplainShort,
      icon: 'messageSquare',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      hiddenInCapsule: true,
      prompt: q.cardExplainPrompt,
    },
  ]
}

export function getLocalizedDefaultPrompts(locale: LocaleId = 'zh-CN'): AiPromptsConfig {
  const p = LOCALES[locale].host.config.aiPrompts
  return {
    mindMapAutoGenPrompt: p.mindMapAutoGenPrompt,
    reviewQuizPrompt: p.reviewQuizPrompt,
    mindMapCollabPrompt: p.mindMapCollabPrompt,
    quoteFollowUpPrefix: p.quoteFollowUpPrefix,
  }
}

export const DEFAULT_QUICK_QUERY_TEMPLATES: QuickQueryTemplate[] = getLocalizedDefaultQuickTemplates('zh-CN')

export const DEFAULT_AI_PROMPTS: AiPromptsConfig = getLocalizedDefaultPrompts('zh-CN')

export const DEFAULT_TTS_CONFIG: TtsEngineConfig = {
  provider: 'edge',
  edgeVoice: 'zh-CN-XiaoxiaoNeural',
  httpsPreset: 'azure',
  httpsEndpoint: 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
  httpsApiKey: '',
  httpsModel: 'azure-neural-24khz',
  httpsVoice: 'zh-CN-XiaoxiaoNeural',
}

export function normalizeRsSkin(v: unknown): RsSkinId {
  return typeof v === 'string' && VALID_SKINS.has(v as RsSkinId) ? (v as RsSkinId) : 'classic'
}

export function normalizeRsTheme(v: unknown): RsThemeId {
  return typeof v === 'string' && VALID_THEMES.has(v as RsThemeId) ? (v as RsThemeId) : 'editorial-ink'
}

export function normalizeHeatmapPalette(v: unknown): HeatmapPaletteId {
  return typeof v === 'string' && VALID_HEATMAP_PALETTES.has(v as HeatmapPaletteId)
    ? (v as HeatmapPaletteId)
    : 'forest'
}

export function normalizeRsColorMode(v: unknown): RsColorMode {
  return typeof v === 'string' && VALID_COLOR_MODES.has(v as RsColorMode) ? (v as RsColorMode) : 'auto'
}

export function normalizeButtonDisplayMode(v: unknown): ButtonDisplayMode {
  return typeof v === 'string' && VALID_BUTTON_MODES.has(v as ButtonDisplayMode)
    ? (v as ButtonDisplayMode)
    : 'both'
}

export function normalizeLanguage(v: unknown): LanguagePreference {
  return typeof v === 'string' && VALID_LANGUAGES.has(v as LanguagePreference)
    ? (v as LanguagePreference)
    : 'auto'
}

export function normalizeColorLabels(v: unknown, base: ColorLabelsConfig = DEFAULT_COLOR_LABELS): ColorLabelsConfig {
  const out: ColorLabelsConfig = { ...base }
  if (!v || typeof v !== 'object') return out
  const src = v as Record<string, unknown>
  for (const c of ['yellow', 'green', 'purple', 'blue', 'red'] as BuiltinHighlightColor[]) {
    if (typeof src[c] === 'string' && src[c].trim()) {
      out[c] = src[c].trim().slice(0, 14)
    }
  }
  return out
}

function normalizeModelRoute(v: unknown): DshModelRoute | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  const provider = typeof r.provider === 'string' ? r.provider.trim() : ''
  const model = typeof r.model === 'string' ? r.model.trim() : ''
  return provider && model ? { provider, model } : null
}

export function resolveDshHomeDir(): string {
  const envHome = process.env.DSH_HOME?.trim()
  return envHome ? resolve(envHome) : join(homedir(), '.dsh')
}

export function getDefaultStandaloneSpacePath(): string {
  return join(resolveDshHomeDir(), 'readingspace')
}

export function getLegacyStandaloneSpacePath(): string {
  return join(resolveDshHomeDir(), 'readingspace-space')
}

export function getPluginConfigV2Path(): string {
  return join(resolveDshHomeDir(), 'readingspace', 'config-v2.json')
}

export class ReadingSpaceConfigManager {
  private configWrites = Promise.resolve()
  private config: ReadingSpacePluginConfig
  private activeStore: ReadingSpaceVaultStore
  private readonly configFilePath: string
  private readonly defaultSpacePath: string
  private existingLibraryOnly = false

  constructor(overrides?: Partial<ReadingSpacePluginConfig>) {
    this.defaultSpacePath = getDefaultStandaloneSpacePath()
    const explicitLib = overrides?.standaloneLibraryPath?.trim()
      ? resolve(overrides.standaloneLibraryPath.trim())
      : ''
    const resolvedTmpRoot = resolve(tmpdir())
    const isExplicitTempLib =
      explicitLib !== '' &&
      (explicitLib === resolvedTmpRoot || explicitLib.startsWith(`${resolvedTmpRoot}/`) || explicitLib.startsWith(`${resolvedTmpRoot}\\`))
    this.configFilePath =
      ((process.env.NODE_TEST_CONTEXT !== undefined || isExplicitTempLib) &&
        !process.env.DSH_HOME?.trim() &&
        explicitLib !== '' &&
        explicitLib !== resolve(this.defaultSpacePath))
        ? join(explicitLib, '.reading-space', 'test-config-v2.json')
        : getPluginConfigV2Path()

    const defaultIntegrations: IntegrationsConfig = {
      obsidianEnabled: false,
      obsidianMode: 'sync',
      obsidianVaultPath: '',
      webMnBridgeEnabled: false,
      bridgePort: DEFAULT_READING_SPACE_BRIDGE_PORT,
      bridgeToken: `rs-${randomBytes(10).toString('hex')}`,
      didaEnabled: false,
      didaServer: 'dida365',
      didaAccessToken: '',
      didaProjectId: '',
      didaAutoSync: false,
      didaSyncUpdates: true,
      didaSyncDelete: false,
      ...(overrides?.integrations ?? {}),
    }

    this.config = {
      chatAliases: normalizeChatAliases(overrides?.chatAliases),
      chatPrompts: normalizeChatPrompts(overrides?.chatPrompts),
      chatIntegration: normalizeChatIntegration(overrides?.chatIntegration),
      standaloneLibraryPath: overrides?.standaloneLibraryPath?.trim()
        ? resolve(overrides.standaloneLibraryPath.trim())
        : this.defaultSpacePath,
      defaultPresentation: overrides?.defaultPresentation ?? 'workspace',
      language: normalizeLanguage(overrides?.language),
      uiSkin: normalizeRsSkin(overrides?.uiSkin),
      theme: normalizeRsTheme(overrides?.theme),
      colorMode: normalizeRsColorMode(overrides?.colorMode),
      heatmapPalette: normalizeHeatmapPalette(overrides?.heatmapPalette),
      iconStyle: overrides?.iconStyle === 'emoji' ? 'emoji' : 'lucide',
      buttonDisplayMode: normalizeButtonDisplayMode(overrides?.buttonDisplayMode),
      navTabOrder: normalizeNavTabOrder(overrides?.navTabOrder),
      hiddenNavTabs: normalizeHiddenNavTabs(overrides?.hiddenNavTabs),
      toolbarHiddenItems: normalizeToolbarHiddenItems(overrides?.toolbarHiddenItems),
      selectionToolbarRows: normalizeSelectionToolbarRows(overrides?.selectionToolbarRows),
      defaultMindCardStyle: normalizeMindCardStyle(overrides?.defaultMindCardStyle),
      archiveViewMode:
        overrides?.archiveViewMode && VALID_ARCHIVE_VIEW_MODES.has(overrides.archiveViewMode)
          ? overrides.archiveViewMode
          : 'card',
      archiveCardStyle:
        overrides?.archiveCardStyle && VALID_ARCHIVE_CARD_STYLES.has(overrides.archiveCardStyle)
          ? overrides.archiveCardStyle
          : 'gallery',
      archiveSortBy:
        overrides?.archiveSortBy && VALID_ARCHIVE_SORT_BY.has(overrides.archiveSortBy)
          ? overrides.archiveSortBy
          : 'lastRead',
      archiveSortOrder:
        overrides?.archiveSortOrder && VALID_SORT_DIRECTIONS.has(overrides.archiveSortOrder)
          ? overrides.archiveSortOrder
          : 'desc',
      highlightViewMode: overrides?.highlightViewMode === 'list' ? 'list' : 'card',
      highlightCardLayout: overrides?.highlightCardLayout === 'masonry' ? 'masonry' : 'grid',
      highlightSortBy:
        overrides?.highlightSortBy && VALID_HIGHLIGHT_SORT_BY.has(overrides.highlightSortBy)
          ? overrides.highlightSortBy
          : 'updated',
      highlightSortOrder:
        overrides?.highlightSortOrder && VALID_SORT_DIRECTIONS.has(overrides.highlightSortOrder)
          ? overrides.highlightSortOrder
          : 'desc',
      showCardTimestamp: Boolean(overrides?.showCardTimestamp),
      showCardTags: Boolean(overrides?.showCardTags),
      readingStatusStyles: normalizeReadingStatusStyles(overrides?.readingStatusStyles),
      homeWidgets: normalizeHomeWidgets(overrides?.homeWidgets),
      synapseConvertBehavior: normalizeSynapseConvertBehavior(overrides?.synapseConvertBehavior),
      miniDockChatCorner: normalizeMiniDockChatCorner(overrides?.miniDockChatCorner),
      persistentMiniDock: overrides?.persistentMiniDock !== false,
      readerAutoMindStyle: normalizeAutoMindStyle(overrides?.readerAutoMindStyle),
      readerAutoMindColor: normalizeAutoMindColor(overrides?.readerAutoMindColor),
      readerAutoMindGroupMode: normalizeAutoMindGroupMode(overrides?.readerAutoMindGroupMode),
      readerAutoMindWriteAction: normalizeAutoMindWriteAction(overrides?.readerAutoMindWriteAction),
      pomodoroSoundEnabled: overrides?.pomodoroSoundEnabled !== false,
      colorLabels: normalizeColorLabels(overrides?.colorLabels),
      highlightPalette: normalizeHighlightPalette(
        overrides?.highlightPalette,
        normalizeColorLabels(overrides?.colorLabels),
      ),
      ttsRate: overrides?.ttsRate ?? 1.0,
      audioQueueAutoContinue: Boolean(overrides?.audioQueueAutoContinue),
      tts: { ...DEFAULT_TTS_CONFIG, ...(overrides?.tts ?? {}) },
      quickTemplates:
        Array.isArray(overrides?.quickTemplates) && overrides.quickTemplates.length > 0
          ? overrides.quickTemplates.map((t) => ({ ...t }))
          : DEFAULT_QUICK_QUERY_TEMPLATES.map((t) => ({ ...t })),
      quickQueryUnifiedModel: Boolean(overrides?.quickQueryUnifiedModel),
      quickExplainModelOverride: normalizeModelRoute(overrides?.quickExplainModelOverride),
      quickTranslateModelOverride: normalizeModelRoute(overrides?.quickTranslateModelOverride),
      quickQueryModelOverride: normalizeModelRoute(overrides?.quickQueryModelOverride),
      mindMapModelOverride: normalizeModelRoute(overrides?.mindMapModelOverride),
      aiPrompts: { ...DEFAULT_AI_PROMPTS, ...(overrides?.aiPrompts ?? {}) },
      noteOrganizer: normalizeNoteOrganizerSettings(overrides?.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
      integrations: defaultIntegrations,
    }
    this.activeStore = this.buildActiveStore()
  }

  private buildActiveStore(): ReadingSpaceVaultStore {
    const { integrations, standaloneLibraryPath } = this.config
    if (
      integrations.obsidianEnabled &&
      integrations.obsidianMode === 'mount' &&
      integrations.obsidianVaultPath.trim() !== ''
    ) {
      return new ReadingSpaceVaultStore(resolve(integrations.obsidianVaultPath.trim()), {
        allowStandaloneSeed: false,
      })
    }
    const absStandalone = resolve(standaloneLibraryPath)
    const isDefaultSpace =
      absStandalone === resolve(this.defaultSpacePath) ||
      absStandalone === resolve(getLegacyStandaloneSpacePath())
    return new ReadingSpaceVaultStore(absStandalone, {
      allowStandaloneSeed: isDefaultSpace,
      requireExistingRoot: !isDefaultSpace && this.existingLibraryOnly,
    })
  }

  isStandaloneMode(): boolean {
    const { integrations } = this.config
    return !(
      integrations.obsidianEnabled &&
      integrations.obsidianMode === 'mount' &&
      integrations.obsidianVaultPath.trim() !== ''
    )
  }

  getConfig(): ReadingSpacePluginConfig {
    return {
      ...this.config,
      language: normalizeLanguage(this.config.language),
      chatAliases: normalizeChatAliases(this.config.chatAliases),
      chatPrompts: normalizeChatPrompts(this.config.chatPrompts),
      chatIntegration: this.getChatIntegration(),
      navTabOrder: normalizeNavTabOrder(this.config.navTabOrder),
      hiddenNavTabs: normalizeHiddenNavTabs(this.config.hiddenNavTabs),
      toolbarHiddenItems: normalizeToolbarHiddenItems(this.config.toolbarHiddenItems),
      defaultMindCardStyle: normalizeMindCardStyle(this.config.defaultMindCardStyle),
      archiveViewMode:
        this.config.archiveViewMode && VALID_ARCHIVE_VIEW_MODES.has(this.config.archiveViewMode)
          ? this.config.archiveViewMode
          : 'card',
      archiveCardStyle:
        this.config.archiveCardStyle && VALID_ARCHIVE_CARD_STYLES.has(this.config.archiveCardStyle)
          ? this.config.archiveCardStyle
          : 'gallery',
      archiveSortBy:
        this.config.archiveSortBy && VALID_ARCHIVE_SORT_BY.has(this.config.archiveSortBy)
          ? this.config.archiveSortBy
          : 'lastRead',
      archiveSortOrder:
        this.config.archiveSortOrder && VALID_SORT_DIRECTIONS.has(this.config.archiveSortOrder)
          ? this.config.archiveSortOrder
          : 'desc',
      highlightViewMode: this.config.highlightViewMode === 'list' ? 'list' : 'card',
      highlightCardLayout: this.config.highlightCardLayout === 'masonry' ? 'masonry' : 'grid',
      highlightSortBy:
        this.config.highlightSortBy && VALID_HIGHLIGHT_SORT_BY.has(this.config.highlightSortBy)
          ? this.config.highlightSortBy
          : 'updated',
      highlightSortOrder:
        this.config.highlightSortOrder && VALID_SORT_DIRECTIONS.has(this.config.highlightSortOrder)
          ? this.config.highlightSortOrder
          : 'desc',
      showCardTimestamp: Boolean(this.config.showCardTimestamp),
      showCardTags: Boolean(this.config.showCardTags),
      readingStatusStyles: normalizeReadingStatusStyles(this.config.readingStatusStyles),
      homeWidgets: normalizeHomeWidgets(this.config.homeWidgets),
      synapseConvertBehavior: normalizeSynapseConvertBehavior(this.config.synapseConvertBehavior),
      miniDockChatCorner: normalizeMiniDockChatCorner(this.config.miniDockChatCorner),
      persistentMiniDock: this.config.persistentMiniDock !== false,
      readerAutoMindStyle: normalizeAutoMindStyle(this.config.readerAutoMindStyle),
      readerAutoMindColor: normalizeAutoMindColor(this.config.readerAutoMindColor),
      readerAutoMindGroupMode: normalizeAutoMindGroupMode(this.config.readerAutoMindGroupMode),
      readerAutoMindWriteAction: normalizeAutoMindWriteAction(this.config.readerAutoMindWriteAction),
      pomodoroSoundEnabled: this.config.pomodoroSoundEnabled !== false,
      colorLabels: { ...this.config.colorLabels },
      highlightPalette: (
        this.config.highlightPalette ?? normalizeHighlightPalette(undefined, this.config.colorLabels)
      ).map((p) => ({ ...p })),
      tts: { ...this.config.tts },
      audioQueueAutoContinue: Boolean(this.config.audioQueueAutoContinue),
      quickTemplates: this.config.quickTemplates.map((t) => ({
        ...t,
        icon: t.id === 'syntax-tree' && t.icon === 'mind' ? 'syntax' : t.icon,
        modelOverride: t.modelOverride ? { ...t.modelOverride } : null,
      })),
      quickQueryUnifiedModel: Boolean(this.config.quickQueryUnifiedModel),
      quickExplainModelOverride: this.config.quickExplainModelOverride
        ? { ...this.config.quickExplainModelOverride }
        : null,
      quickTranslateModelOverride: this.config.quickTranslateModelOverride
        ? { ...this.config.quickTranslateModelOverride }
        : null,
      quickQueryModelOverride: this.config.quickQueryModelOverride
        ? { ...this.config.quickQueryModelOverride }
        : null,
      mindMapModelOverride: this.config.mindMapModelOverride
        ? { ...this.config.mindMapModelOverride }
        : null,
      aiPrompts: { ...this.config.aiPrompts },
      noteOrganizer: normalizeNoteOrganizerSettings(this.config.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
      integrations: { ...this.config.integrations },
    }
  }

  getChatIntegration() {
    return normalizeChatIntegration(this.config.chatIntegration)
  }

  getStore(): ReadingSpaceVaultStore {
    return this.activeStore
  }

  getStandaloneStore(): ReadingSpaceVaultStore {
    if (this.isStandaloneMode()) {
      return this.activeStore
    }
    const absStandalone = resolve(this.config.standaloneLibraryPath)
    return new ReadingSpaceVaultStore(absStandalone, { allowStandaloneSeed: false, requireExistingRoot: this.existingLibraryOnly })
  }

  getStandaloneLibraryError(locale: LocaleId = 'zh-CN'): string | undefined {
    try {
      this.getStandaloneStore().getLibraryPath(locale)
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    return undefined
  }

  /**
   * Automatically and losslessly migrates legacy `~/.dsh/readingspace-space` into clean `~/.dsh/readingspace`
   * if the user had not customized a non-default library directory.
   */
  private async migrateLegacyStandaloneDirIfNeeded(): Promise<boolean> {
    const legacyDir = resolve(getLegacyStandaloneSpacePath())
    const cleanDir = resolve(this.defaultSpacePath)
    const configuredDir = resolve(this.config.standaloneLibraryPath)

    if (configuredDir !== legacyDir && configuredDir !== cleanDir) {
      return false
    }

    let migrated = false
    if (existsSync(legacyDir)) {
      const cleanHasLibrary =
        existsSync(join(cleanDir, '.reading-space')) || existsSync(join(cleanDir, 'Library'))
      if (!cleanHasLibrary) {
        await mkdir(cleanDir, { recursive: true })
        const entries = await readdir(legacyDir)
        for (const name of entries) {
          const src = join(legacyDir, name)
          const dst = join(cleanDir, name)
          if (existsSync(dst)) continue
          try {
            await rename(src, dst)
          } catch {
            await cp(src, dst, { recursive: true })
            await rm(src, { recursive: true, force: true })
          }
        }
        const remaining = await readdir(legacyDir).catch(() => ['keep'])
        if (remaining.length === 0) {
          await rm(legacyDir, { recursive: true, force: true }).catch(() => {})
        }
        migrated = true
      }
    }

    if (configuredDir === legacyDir && (!existsSync(legacyDir) || migrated)) {
      this.config.standaloneLibraryPath = cleanDir
      return true
    }
    return migrated
  }

  async load(): Promise<ReadingSpacePluginConfig> {
    if (existsSync(this.configFilePath)) {
      try {
        const saved = JSON.parse(await readFile(this.configFilePath, 'utf8')) as Partial<ReadingSpacePluginConfig>
        this.applyPatchInMemory(saved)
        this.existingLibraryOnly = Boolean(saved.standaloneLibraryPath?.trim())
      } catch {
        // Keep clean defaults on malformed JSON
      }
    }

    const migrated = await this.migrateLegacyStandaloneDirIfNeeded()
    if (!existsSync(this.configFilePath) || migrated) {
      await this.persist()
    }

    this.activeStore = this.buildActiveStore()
    const seedLocale = normalizeLocaleId(this.config.language) ?? 'zh-CN'
    if (!this.isStandaloneMode() || !this.getStandaloneLibraryError(seedLocale)) {
      await this.activeStore.initialize(seedLocale)
    }
    return this.getConfig()
  }

  async update(patch: {
    chatAliases?: ReadingSpacePluginConfig['chatAliases']
    chatPrompts?: ReadingSpacePluginConfig['chatPrompts']
    chatIntegration?: ReadingSpacePluginConfig['chatIntegration']
    standaloneLibraryPath?: string
    defaultPresentation?: 'workspace' | 'companion'
    language?: LanguagePreference
    uiSkin?: RsSkinId
    theme?: RsThemeId
    colorMode?: RsColorMode
    heatmapPalette?: HeatmapPaletteId
    iconStyle?: IconStyle
    buttonDisplayMode?: ButtonDisplayMode
    navTabOrder?: SpaceId[]
    hiddenNavTabs?: SpaceId[]
    toolbarHiddenItems?: Partial<Record<ToolbarId, string[]>>
    selectionToolbarRows?: ReadingSpacePluginConfig['selectionToolbarRows']
    defaultMindCardStyle?: MindCardStyle
    archiveViewMode?: ArchiveViewMode
    archiveCardStyle?: ArchiveCardStyle
    archiveSortBy?: ArchiveSortBy
    archiveSortOrder?: SortDirection
    highlightSortBy?: HighlightSortBy
    highlightViewMode?: ArchiveViewMode
    highlightCardLayout?: HighlightCardLayout
    highlightSortOrder?: SortDirection
    showCardTimestamp?: boolean
    showCardTags?: boolean
    readingStatusStyles?: Partial<ReadingStatusStylesConfig>
    homeWidgets?: HomeWidgetLayoutItem[]
    synapseConvertBehavior?: SynapseConvertBehavior
    miniDockChatCorner?: MiniDockChatCorner
    persistentMiniDock?: boolean
    readerAutoMindStyle?: AnnotationStyle
    readerAutoMindColor?: HighlightColor
    readerAutoMindGroupMode?: ExcerptAutoMindGroupMode
    readerAutoMindWriteAction?: ExcerptAutoMindWriteAction
    pomodoroSoundEnabled?: boolean
    colorLabels?: Partial<ColorLabelsConfig>
    highlightPalette?: HighlightPaletteItem[]
    ttsRate?: number
    audioQueueAutoContinue?: boolean
    tts?: Partial<TtsEngineConfig>
    quickTemplates?: QuickQueryTemplate[]
    quickQueryUnifiedModel?: boolean
    quickExplainModelOverride?: DshModelRoute | null
    quickTranslateModelOverride?: DshModelRoute | null
    quickQueryModelOverride?: DshModelRoute | null
    mindMapModelOverride?: DshModelRoute | null
    aiPrompts?: Partial<AiPromptsConfig>
    noteOrganizer?: Partial<NoteOrganizerSettings>
    integrations?: Partial<IntegrationsConfig>
  }): Promise<ReadingSpacePluginConfig> {
    const previousChatIntegration = this.config.chatIntegration
    const previousPath = this.config.standaloneLibraryPath
    const previousStore = this.activeStore
    const previousProtection = this.existingLibraryOnly
    const selectingLibrary = !!patch.standaloneLibraryPath?.trim()
    this.applyPatchInMemory(patch as Partial<ReadingSpacePluginConfig>)
    const appliedChatIntegration = this.config.chatIntegration
    try {
      if (selectingLibrary) this.existingLibraryOnly = false
      this.activeStore = this.buildActiveStore()
      await this.activeStore.initialize()
      if (selectingLibrary) {
        this.existingLibraryOnly = true
        this.activeStore = this.buildActiveStore()
      }
      await this.persist()
    } catch (error) {
      if (this.config.chatIntegration === appliedChatIntegration) this.config.chatIntegration = previousChatIntegration
      if (selectingLibrary) {
        this.config.standaloneLibraryPath = previousPath
        this.activeStore = previousStore
        this.existingLibraryOnly = previousProtection
      }
      throw error
    }
    return this.getConfig()
  }

  private applyPatchInMemory(patch: Partial<ReadingSpacePluginConfig>): void {
    if (Array.isArray(patch.chatAliases)) this.config.chatAliases = normalizeChatAliases(patch.chatAliases)
    if (Array.isArray(patch.chatPrompts)) this.config.chatPrompts = normalizeChatPrompts(patch.chatPrompts)
    if (patch.chatIntegration !== undefined) this.config.chatIntegration = normalizeChatIntegration(patch.chatIntegration, this.getChatIntegration())
    if (typeof patch.standaloneLibraryPath === 'string' && patch.standaloneLibraryPath.trim() !== '') {
      this.config.standaloneLibraryPath = resolve(patch.standaloneLibraryPath.trim())
    }
    if (patch.defaultPresentation === 'workspace' || patch.defaultPresentation === 'companion') {
      this.config.defaultPresentation = patch.defaultPresentation
    }
    if (patch.language !== undefined && VALID_LANGUAGES.has(patch.language)) {
      this.config.language = patch.language
    }
    if (patch.uiSkin !== undefined && VALID_SKINS.has(patch.uiSkin)) {
      this.config.uiSkin = patch.uiSkin
    }
    if (patch.theme !== undefined && VALID_THEMES.has(patch.theme)) {
      this.config.theme = patch.theme
    }
    if (patch.colorMode !== undefined && VALID_COLOR_MODES.has(patch.colorMode)) {
      this.config.colorMode = patch.colorMode
    }
    if (patch.heatmapPalette !== undefined && VALID_HEATMAP_PALETTES.has(patch.heatmapPalette)) {
      this.config.heatmapPalette = patch.heatmapPalette
    }
    if (patch.iconStyle === 'lucide' || patch.iconStyle === 'emoji') {
      this.config.iconStyle = patch.iconStyle
    }
    if (patch.buttonDisplayMode !== undefined && VALID_BUTTON_MODES.has(patch.buttonDisplayMode)) {
      this.config.buttonDisplayMode = patch.buttonDisplayMode
    }
    if (patch.navTabOrder !== undefined) {
      this.config.navTabOrder = normalizeNavTabOrder(patch.navTabOrder)
    }
    if (patch.hiddenNavTabs !== undefined) {
      this.config.hiddenNavTabs = normalizeHiddenNavTabs(patch.hiddenNavTabs)
    }
    if (patch.selectionToolbarRows !== undefined) {
      this.config.selectionToolbarRows = normalizeSelectionToolbarRows(patch.selectionToolbarRows)
    }
    if (patch.toolbarHiddenItems !== undefined) {
      this.config.toolbarHiddenItems = normalizeToolbarHiddenItems(patch.toolbarHiddenItems)
    }
    if (patch.defaultMindCardStyle !== undefined) {
      this.config.defaultMindCardStyle = normalizeMindCardStyle(patch.defaultMindCardStyle)
    }
    if (patch.archiveViewMode !== undefined && VALID_ARCHIVE_VIEW_MODES.has(patch.archiveViewMode)) {
      this.config.archiveViewMode = patch.archiveViewMode
    }
    if (patch.archiveCardStyle !== undefined && VALID_ARCHIVE_CARD_STYLES.has(patch.archiveCardStyle)) {
      this.config.archiveCardStyle = patch.archiveCardStyle
    }
    if (patch.archiveSortBy !== undefined && VALID_ARCHIVE_SORT_BY.has(patch.archiveSortBy)) {
      this.config.archiveSortBy = patch.archiveSortBy
    }
    if (patch.archiveSortOrder !== undefined && VALID_SORT_DIRECTIONS.has(patch.archiveSortOrder)) {
      this.config.archiveSortOrder = patch.archiveSortOrder
    }
    if (patch.highlightSortBy !== undefined && VALID_HIGHLIGHT_SORT_BY.has(patch.highlightSortBy)) {
      this.config.highlightSortBy = patch.highlightSortBy
    }
    if (patch.highlightViewMode === 'card' || patch.highlightViewMode === 'list') {
      this.config.highlightViewMode = patch.highlightViewMode
    }
    if (patch.highlightCardLayout === 'grid' || patch.highlightCardLayout === 'masonry') {
      this.config.highlightCardLayout = patch.highlightCardLayout
    }
    if (patch.highlightSortOrder !== undefined && VALID_SORT_DIRECTIONS.has(patch.highlightSortOrder)) {
      this.config.highlightSortOrder = patch.highlightSortOrder
    }
    if (typeof patch.showCardTimestamp === 'boolean') {
      this.config.showCardTimestamp = patch.showCardTimestamp
    }
    if (typeof patch.showCardTags === 'boolean') {
      this.config.showCardTags = patch.showCardTags
    }
    if (patch.readingStatusStyles !== undefined) {
      this.config.readingStatusStyles = normalizeReadingStatusStyles({
        ...normalizeReadingStatusStyles(this.config.readingStatusStyles),
        ...patch.readingStatusStyles,
      })
    }
    if (patch.homeWidgets !== undefined) {
      this.config.homeWidgets = normalizeHomeWidgets(patch.homeWidgets)
    }
    if (patch.synapseConvertBehavior !== undefined) {
      this.config.synapseConvertBehavior = normalizeSynapseConvertBehavior(patch.synapseConvertBehavior)
    }
    if (patch.miniDockChatCorner !== undefined) {
      this.config.miniDockChatCorner = normalizeMiniDockChatCorner(patch.miniDockChatCorner)
    }
    if (typeof patch.persistentMiniDock === 'boolean') {
      this.config.persistentMiniDock = patch.persistentMiniDock
    }
    if (patch.readerAutoMindStyle !== undefined) {
      this.config.readerAutoMindStyle = normalizeAutoMindStyle(patch.readerAutoMindStyle)
    }
    if (patch.readerAutoMindColor !== undefined) {
      this.config.readerAutoMindColor = normalizeAutoMindColor(patch.readerAutoMindColor)
    }
    if (patch.readerAutoMindGroupMode !== undefined) {
      this.config.readerAutoMindGroupMode = normalizeAutoMindGroupMode(patch.readerAutoMindGroupMode)
    }
    if (patch.readerAutoMindWriteAction !== undefined) {
      this.config.readerAutoMindWriteAction = normalizeAutoMindWriteAction(patch.readerAutoMindWriteAction)
    }
    if (typeof patch.pomodoroSoundEnabled === 'boolean') {
      this.config.pomodoroSoundEnabled = patch.pomodoroSoundEnabled
    }
    if (patch.colorLabels && typeof patch.colorLabels === 'object') {
      this.config.colorLabels = normalizeColorLabels(patch.colorLabels, this.config.colorLabels)
      this.config.highlightPalette = normalizeHighlightPalette(
        this.config.highlightPalette?.map((item) =>
          item.id in this.config.colorLabels
            ? { ...item, label: this.config.colorLabels[item.id as BuiltinHighlightColor] }
            : item,
        ),
        this.config.colorLabels,
      )
    }
    if (Array.isArray(patch.highlightPalette)) {
      const normalizedPalette = normalizeHighlightPalette(patch.highlightPalette, this.config.colorLabels)
      this.config.highlightPalette = normalizedPalette
      const syncedLabels = { ...this.config.colorLabels }
      for (const item of normalizedPalette) {
        if (item.id in syncedLabels) {
          syncedLabels[item.id as BuiltinHighlightColor] = item.label
        }
      }
      this.config.colorLabels = syncedLabels
    }
    if (typeof patch.ttsRate === 'number' && Number.isFinite(patch.ttsRate)) {
      this.config.ttsRate = Math.max(0.5, Math.min(2.5, patch.ttsRate))
    }
    if (typeof patch.audioQueueAutoContinue === 'boolean') {
      this.config.audioQueueAutoContinue = patch.audioQueueAutoContinue
    }
    if (typeof patch.quickQueryUnifiedModel === 'boolean') {
      this.config.quickQueryUnifiedModel = patch.quickQueryUnifiedModel
    }
    if (patch.tts && typeof patch.tts === 'object') {
      const cur = this.config.tts
      const inc = patch.tts
      this.config.tts = {
        provider:
          inc.provider === 'edge' || inc.provider === 'https' || inc.provider === 'browser'
            ? inc.provider
            : cur.provider,
        edgeVoice: typeof inc.edgeVoice === 'string' && inc.edgeVoice.trim() ? inc.edgeVoice.trim() : cur.edgeVoice,
        httpsPreset:
          inc.httpsPreset && VALID_TTS_PRESETS.has(inc.httpsPreset)
            ? inc.httpsPreset
            : cur.httpsPreset || 'azure',
        httpsEndpoint: typeof inc.httpsEndpoint === 'string' ? inc.httpsEndpoint.trim() : cur.httpsEndpoint,
        httpsApiKey: typeof inc.httpsApiKey === 'string' ? inc.httpsApiKey.trim() : cur.httpsApiKey,
        httpsModel: typeof inc.httpsModel === 'string' && inc.httpsModel.trim() ? inc.httpsModel.trim() : cur.httpsModel,
        httpsVoice: typeof inc.httpsVoice === 'string' && inc.httpsVoice.trim() ? inc.httpsVoice.trim() : cur.httpsVoice,
      }
    }
    if (Array.isArray(patch.quickTemplates) && patch.quickTemplates.length > 0) {
      const normalizedList: QuickQueryTemplate[] = patch.quickTemplates
        .filter((t) => t && typeof t.id === 'string' && typeof t.label === 'string' && typeof t.prompt === 'string')
        .map((t): QuickQueryTemplate => {
          const rawShort = t.shortLabel?.trim() || t.label.trim().slice(0, 4)
          const normalizedShort =
            // i18n-ignore: legacy config short-label migration
            t.id === 'quick-translate' && rawShort === '翻译'
              ? translate('zh-CN', 'host.config.quickTemplates.quickTranslateShort')
              : // i18n-ignore: legacy config short-label migration
                t.id === 'knowledge-link' && rawShort === '关联(Agent)'
                ? translate('zh-CN', 'host.config.quickTemplates.knowledgeLinkShort')
                : rawShort
          return {
            id: t.id.trim(),
            label: t.label.trim(),
            shortLabel: normalizedShort,
            icon: t.icon || 'sparkles',
            engine: t.engine === 'dsh-agent' ? 'dsh-agent' : 'fast-llm',
            builtin: Boolean(t.builtin),
            enabled: t.enabled !== false,
            ...(t.hiddenInCapsule || t.id === 'card-explain' ? { hiddenInCapsule: true } : {}),
            modelOverride: normalizeModelRoute(t.modelOverride),
            prompt: t.prompt,
          }
        })
      // Ensure newly added built-in `card-explain` template is present for upgraded configs
      for (const builtinTpl of DEFAULT_QUICK_QUERY_TEMPLATES) {
        if (builtinTpl.id === 'card-explain' && !normalizedList.some((x) => x.id === builtinTpl.id)) {
          normalizedList.push({ ...builtinTpl, modelOverride: null })
        }
      }
      this.config.quickTemplates = normalizedList
    }
    // Losslessly migrate legacy top-level `quickExplainModelOverride` / `quickTranslateModelOverride`
    // directly onto the `quick-explain` and `quick-translate` template rows (Master-Detail consolidation)!
    if (patch.quickExplainModelOverride !== undefined) {
      const route = normalizeModelRoute(patch.quickExplainModelOverride)
      this.config.quickTemplates = this.config.quickTemplates.map((t) =>
        t.id === 'quick-explain' ? { ...t, modelOverride: route } : t,
      )
      this.config.quickExplainModelOverride = null
    }
    if (patch.quickTranslateModelOverride !== undefined) {
      const route = normalizeModelRoute(patch.quickTranslateModelOverride)
      this.config.quickTemplates = this.config.quickTemplates.map((t) =>
        t.id === 'quick-translate' ? { ...t, modelOverride: route } : t,
      )
      this.config.quickTranslateModelOverride = null
    }
    if (patch.quickQueryModelOverride !== undefined) {
      this.config.quickQueryModelOverride = normalizeModelRoute(patch.quickQueryModelOverride)
    }
    if (patch.mindMapModelOverride !== undefined) {
      this.config.mindMapModelOverride = normalizeModelRoute(patch.mindMapModelOverride)
    }
    if (patch.aiPrompts && typeof patch.aiPrompts === 'object') {
      const inc = patch.aiPrompts as Partial<AiPromptsConfig>
      const cur = this.config.aiPrompts
      this.config.aiPrompts = {
        mindMapAutoGenPrompt:
          typeof inc.mindMapAutoGenPrompt === 'string' && inc.mindMapAutoGenPrompt.trim()
            ? inc.mindMapAutoGenPrompt
            : cur.mindMapAutoGenPrompt,
        reviewQuizPrompt:
          typeof inc.reviewQuizPrompt === 'string' && inc.reviewQuizPrompt.trim()
            ? inc.reviewQuizPrompt
            : cur.reviewQuizPrompt,
        mindMapCollabPrompt:
          typeof inc.mindMapCollabPrompt === 'string' && inc.mindMapCollabPrompt.trim()
            ? inc.mindMapCollabPrompt
            : cur.mindMapCollabPrompt,
        quoteFollowUpPrefix:
          typeof inc.quoteFollowUpPrefix === 'string'
            ? inc.quoteFollowUpPrefix.slice(0, 80)
            : cur.quoteFollowUpPrefix ?? LOCALES['zh-CN'].host.config.aiPrompts.quoteFollowUpPrefix,
      }
    }
    if (patch.noteOrganizer && typeof patch.noteOrganizer === 'object') {
      this.config.noteOrganizer = normalizeNoteOrganizerSettings(
        patch.noteOrganizer,
        normalizeNoteOrganizerSettings(this.config.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
      )
    }
    if (patch.integrations && typeof patch.integrations === 'object') {
      const inc = patch.integrations
      const cur = this.config.integrations
      this.config.integrations = {
        obsidianEnabled: typeof inc.obsidianEnabled === 'boolean' ? inc.obsidianEnabled : cur.obsidianEnabled,
        obsidianMode: inc.obsidianMode === 'mount' || inc.obsidianMode === 'sync' ? inc.obsidianMode : cur.obsidianMode,
        obsidianVaultPath:
          typeof inc.obsidianVaultPath === 'string' ? inc.obsidianVaultPath.trim() : cur.obsidianVaultPath,
        webMnBridgeEnabled:
          typeof inc.webMnBridgeEnabled === 'boolean' ? inc.webMnBridgeEnabled : cur.webMnBridgeEnabled,
        bridgePort:
          typeof inc.bridgePort === 'number' && Number.isFinite(inc.bridgePort)
            ? Math.max(1024, Math.min(65535, Math.trunc(inc.bridgePort)))
            : cur.bridgePort,
        bridgeToken:
          typeof inc.bridgeToken === 'string' && inc.bridgeToken.trim() !== ''
            ? inc.bridgeToken.trim()
            : cur.bridgeToken,
        didaEnabled: typeof inc.didaEnabled === 'boolean' ? inc.didaEnabled : Boolean(cur.didaEnabled),
        didaServer:
          inc.didaServer === 'ticktick' || inc.didaServer === 'dida365'
            ? inc.didaServer
            : cur.didaServer || 'dida365',
        didaAccessToken:
          typeof inc.didaAccessToken === 'string' ? inc.didaAccessToken.trim() : cur.didaAccessToken || '',
        didaProjectId:
          typeof inc.didaProjectId === 'string' ? inc.didaProjectId.trim() : cur.didaProjectId || '',
        didaAutoSync: typeof inc.didaAutoSync === 'boolean' ? inc.didaAutoSync : Boolean(cur.didaAutoSync),
        didaSyncUpdates:
          typeof inc.didaSyncUpdates === 'boolean'
            ? inc.didaSyncUpdates
            : cur.didaSyncUpdates !== undefined
              ? Boolean(cur.didaSyncUpdates)
              : true,
        didaSyncDelete:
          typeof inc.didaSyncDelete === 'boolean' ? inc.didaSyncDelete : Boolean(cur.didaSyncDelete),
      }
    }
  }

  private persist(): Promise<void> {
    const pending = this.configWrites.then(() => atomicWriteUtf8(this.configFilePath, JSON.stringify(this.config, null, 2)))
    this.configWrites = pending.then(() => {}, () => {})
    return pending
  }
}
