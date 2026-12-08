import type { ChatAction, ChatActionSubmission } from '../core/chat-actions.ts'
import { normalizeChatAliases, normalizeChatIntegration, normalizeChatPrompts } from '../core/chat-shortcuts.ts'
import { DEFAULT_NOTE_ORGANIZER_SETTINGS, normalizeNoteOrganizerSettings } from '../core/note-organizer.ts'
import {
  normalizeReadingStatusStyles,
  type AiPromptsConfig,
  type AnnotationStyle,
  type ArchiveCardStyle,
  type ArchiveItem,
  type ArchiveItemType,
  type ArchiveNoteMetrics,
  type ArchiveSortBy,
  type ArchiveViewMode,
  type BackupImportResult,
  type BackupRestoreMode,
  type BridgeRuntimeStatus,
  type ButtonDisplayMode,
  type ColorLabelsConfig,
  type DidaServerRegion,
  type DiscoveredVault,
  type DshConfiguredModelOption,
  type DshModelRoute,
  type EdgeCompanionStatus,
  type EpubBookSummary,
  type ExcerptAutoMindGroupMode,
  type ExcerptAutoMindWriteAction,
  type GlobalSearchResult,
  type HeatmapPaletteId,
  type HighlightAnchorMeta,
  type HighlightCardLayout,
  type HighlightColor,
  type HighlightFeatureFilter,
  type HighlightPaletteItem,
  type HighlightSortBy,
  type HighlightSourceKind,
  type HomeWidgetId,
  type HomeWidgetLayoutItem,
  type HomeWidgetSize,
  type IconStyle,
  type IntegrationsConfig,
  type LanguagePreference,
  type LookupMarkRecord,
  type LookupResult,
  type MindArrangeMode,
  type MindCardStyle,
  type MindConnectorMode,
  type MindGroupFrame,
  type MindMapDoc,
  type MindMapNode,
  type MindRelationship,
  type MiniDockChatCorner,
  type NoteOrganizeApplyRequest,
  type NoteOrganizeApplyResult,
  type NoteOrganizeBundle,
  type NoteOrganizerConfigPatch,
  type NoteOrganizerEnvStatus,
  type NoteOrganizerSettings,
  type OnlineDictionaryResult,
  type OnlineDictionarySourceId,
  type OptimizedHighlight,
  type PomodoroHistoryEntry,
  type QuickNoteRecord,
  type QuickQueryEngineMode,
  type QuickQueryTemplate,
  type ReadingActivityDay,
  type ReadingSpaceOverview,
  type ReadingSpaceStatusNotice,
  type ReadingSpacePluginConfig,
  type ReadingStatus,
  type ReadingStatusStylesConfig,
  type RsColorMode,
  type RsSkinId,
  type RsThemeId,
  type SortDirection,
  type SpaceId,
  type SynapseConvertBehavior,
  type SynapsePromptItem,
  type TodoPriorityLevel,
  type TodoRecurrenceRule,
  type ToolbarId,
  type TtsCloudPresetId,
  type TtsEngineConfig,
  type VisualChartDoc,
  type VisualChartKind,
  type VisualChartSourceKind,
  type VocabMasteryLevel,
  type WeReadAuthSessionInfo,
  type WeReadImportPreview,
  type WeReadImportResult,
  type WeReadQrLoginState,
  type WeReadRateGuardWarning,
  type WeReadRemoteBookItem,
  type WeReadRemoteBookPreview,
  type WeReadSyncJob,
  type WeReadSyncJobStatus,
  type WeReadSyncMode,
  type WeReadSyncOptions,
  type WeReadSyncStatus,
} from '../core/types.ts'
import { setRuntimeHighlightPalette } from './spaces/shared-styles.ts'
import { getResolvedLocale } from '../i18n/store.ts'
import { isRsErrorCode, RsApiError, tError } from '../i18n/errors.ts'
import { translate, translateDynamic, type LocaleId, type ResolvedLocaleId } from '../i18n/engine.ts'

export function getClientDefaultColorLabels(locale: ResolvedLocaleId = getResolvedLocale()): ColorLabelsConfig {
  return {
    yellow: translate(locale, 'workbench.highlightColors.yellow'),
    green: translate(locale, 'workbench.highlightColors.green'),
    purple: translate(locale, 'workbench.highlightColors.purple'),
    blue: translate(locale, 'workbench.highlightColors.blue'),
    red: translate(locale, 'workbench.highlightColors.red'),
  }
}

export const CLIENT_DEFAULT_COLOR_LABELS: ColorLabelsConfig = {
  get yellow() {
    return translate(getResolvedLocale(), 'workbench.highlightColors.yellow')
  },
  get green() {
    return translate(getResolvedLocale(), 'workbench.highlightColors.green')
  },
  get purple() {
    return translate(getResolvedLocale(), 'workbench.highlightColors.purple')
  },
  get blue() {
    return translate(getResolvedLocale(), 'workbench.highlightColors.blue')
  },
  get red() {
    return translate(getResolvedLocale(), 'workbench.highlightColors.red')
  },
}

export const CLIENT_DEFAULT_TTS_CONFIG: TtsEngineConfig = {
  provider: 'edge',
  edgeVoice: 'zh-CN-XiaoxiaoNeural',
  httpsPreset: 'azure',
  httpsEndpoint: '',
  httpsApiKey: '',
  httpsModel: 'azure-neural',
  httpsVoice: 'zh-CN-XiaoxiaoNeural',
}

export interface ClientTtsCloudPreset {
  id: TtsCloudPresetId
  label: string
  defaultEndpoint: string
  defaultModel: string
  defaultVoice: string
  recommendedVoices: Array<{ id: string; label: string }>
  hint: string
}

export function getClientTtsCloudPresets(locale: ResolvedLocaleId = getResolvedLocale()): ClientTtsCloudPreset[] {
  return [
    {
      id: 'azure',
      label: translate(locale, 'chat.defaults.ttsPresets.azureLabel'),
      defaultEndpoint: 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
      defaultModel: 'azure-neural',
      defaultVoice: 'zh-CN-XiaoxiaoNeural',
      recommendedVoices: [
        { id: 'zh-CN-XiaoxiaoNeural', label: translate(locale, 'chat.defaults.ttsPresets.azureXiaoxiao') },
        { id: 'zh-CN-YunxiNeural', label: translate(locale, 'chat.defaults.ttsPresets.azureYunxi') },
        { id: 'zh-CN-YunjianNeural', label: translate(locale, 'chat.defaults.ttsPresets.azureYunjian') },
        { id: 'zh-CN-XiaoyiNeural', label: translate(locale, 'chat.defaults.ttsPresets.azureXiaoyi') },
        { id: 'en-US-JennyNeural', label: translate(locale, 'chat.defaults.ttsPresets.azureJenny') },
        { id: 'en-US-AriaNeural', label: translate(locale, 'chat.defaults.ttsPresets.azureAria') },
      ],
      hint: translate(locale, 'chat.defaults.ttsPresets.azureHint'),
    },
    {
      id: 'openai',
      label: translate(locale, 'chat.defaults.ttsPresets.openaiLabel'),
      defaultEndpoint: 'https://api.openai.com/v1/audio/speech',
      defaultModel: 'gpt-4o-mini-tts',
      defaultVoice: 'nova',
      recommendedVoices: [
        { id: 'nova', label: translate(locale, 'chat.defaults.ttsPresets.openaiNova') },
        { id: 'alloy', label: translate(locale, 'chat.defaults.ttsPresets.openaiAlloy') },
        { id: 'shimmer', label: translate(locale, 'chat.defaults.ttsPresets.openaiShimmer') },
        { id: 'echo', label: translate(locale, 'chat.defaults.ttsPresets.openaiEcho') },
        { id: 'onyx', label: translate(locale, 'chat.defaults.ttsPresets.openaiOnyx') },
      ],
      hint: translate(locale, 'chat.defaults.ttsPresets.openaiHint'),
    },
    {
      id: 'dashscope',
      label: translate(locale, 'chat.defaults.ttsPresets.dashscopeLabel'),
      defaultEndpoint: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
      defaultModel: 'qwen-tts',
      defaultVoice: 'Cherry',
      recommendedVoices: [
        { id: 'Cherry', label: translate(locale, 'chat.defaults.ttsPresets.dashscopeCherry') },
        { id: 'Serena', label: translate(locale, 'chat.defaults.ttsPresets.dashscopeSerena') },
        { id: 'Ethan', label: translate(locale, 'chat.defaults.ttsPresets.dashscopeEthan') },
        { id: 'Chelsie', label: translate(locale, 'chat.defaults.ttsPresets.dashscopeChelsie') },
      ],
      hint: translate(locale, 'chat.defaults.ttsPresets.dashscopeHint'),
    },
    {
      id: 'siliconflow',
      label: translate(locale, 'chat.defaults.ttsPresets.siliconflowLabel'),
      defaultEndpoint: 'https://api.siliconflow.cn/v1/audio/speech',
      defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
      defaultVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
      recommendedVoices: [
        { id: 'FunAudioLLM/CosyVoice2-0.5B:anna', label: translate(locale, 'chat.defaults.ttsPresets.siliconflowAnna') },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:bella', label: translate(locale, 'chat.defaults.ttsPresets.siliconflowBella') },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:alex', label: translate(locale, 'chat.defaults.ttsPresets.siliconflowAlex') },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:claire', label: translate(locale, 'chat.defaults.ttsPresets.siliconflowClaire') },
      ],
      hint: translate(locale, 'chat.defaults.ttsPresets.siliconflowHint'),
    },
    {
      id: 'custom',
      label: translate(locale, 'chat.defaults.ttsPresets.customLabel'),
      defaultEndpoint: '',
      defaultModel: 'tts-1',
      defaultVoice: 'alloy',
      recommendedVoices: [],
      hint: translate(locale, 'chat.defaults.ttsPresets.customHint'),
    },
  ]
}

export const CLIENT_TTS_CLOUD_PRESETS: readonly ClientTtsCloudPreset[] = [
  {
    id: 'azure',
    get label() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.azureLabel')
    },
    defaultEndpoint: 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
    defaultModel: 'azure-neural',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
    get recommendedVoices() {
      const loc = getResolvedLocale()
      return [
        { id: 'zh-CN-XiaoxiaoNeural', label: translate(loc, 'chat.defaults.ttsPresets.azureXiaoxiao') },
        { id: 'zh-CN-YunxiNeural', label: translate(loc, 'chat.defaults.ttsPresets.azureYunxi') },
        { id: 'zh-CN-YunjianNeural', label: translate(loc, 'chat.defaults.ttsPresets.azureYunjian') },
        { id: 'zh-CN-XiaoyiNeural', label: translate(loc, 'chat.defaults.ttsPresets.azureXiaoyi') },
        { id: 'en-US-JennyNeural', label: translate(loc, 'chat.defaults.ttsPresets.azureJenny') },
        { id: 'en-US-AriaNeural', label: translate(loc, 'chat.defaults.ttsPresets.azureAria') },
      ]
    },
    get hint() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.azureHint')
    },
  },
  {
    id: 'openai',
    get label() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.openaiLabel')
    },
    defaultEndpoint: 'https://api.openai.com/v1/audio/speech',
    defaultModel: 'gpt-4o-mini-tts',
    defaultVoice: 'nova',
    get recommendedVoices() {
      const loc = getResolvedLocale()
      return [
        { id: 'nova', label: translate(loc, 'chat.defaults.ttsPresets.openaiNova') },
        { id: 'alloy', label: translate(loc, 'chat.defaults.ttsPresets.openaiAlloy') },
        { id: 'shimmer', label: translate(loc, 'chat.defaults.ttsPresets.openaiShimmer') },
        { id: 'echo', label: translate(loc, 'chat.defaults.ttsPresets.openaiEcho') },
        { id: 'onyx', label: translate(loc, 'chat.defaults.ttsPresets.openaiOnyx') },
      ]
    },
    get hint() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.openaiHint')
    },
  },
  {
    id: 'dashscope',
    get label() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.dashscopeLabel')
    },
    defaultEndpoint: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    defaultModel: 'qwen-tts',
    defaultVoice: 'Cherry',
    get recommendedVoices() {
      const loc = getResolvedLocale()
      return [
        { id: 'Cherry', label: translate(loc, 'chat.defaults.ttsPresets.dashscopeCherry') },
        { id: 'Serena', label: translate(loc, 'chat.defaults.ttsPresets.dashscopeSerena') },
        { id: 'Ethan', label: translate(loc, 'chat.defaults.ttsPresets.dashscopeEthan') },
        { id: 'Chelsie', label: translate(loc, 'chat.defaults.ttsPresets.dashscopeChelsie') },
      ]
    },
    get hint() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.dashscopeHint')
    },
  },
  {
    id: 'siliconflow',
    get label() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.siliconflowLabel')
    },
    defaultEndpoint: 'https://api.siliconflow.cn/v1/audio/speech',
    defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
    defaultVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    get recommendedVoices() {
      const loc = getResolvedLocale()
      return [
        { id: 'FunAudioLLM/CosyVoice2-0.5B:anna', label: translate(loc, 'chat.defaults.ttsPresets.siliconflowAnna') },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:bella', label: translate(loc, 'chat.defaults.ttsPresets.siliconflowBella') },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:alex', label: translate(loc, 'chat.defaults.ttsPresets.siliconflowAlex') },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:claire', label: translate(loc, 'chat.defaults.ttsPresets.siliconflowClaire') },
      ]
    },
    get hint() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.siliconflowHint')
    },
  },
  {
    id: 'custom',
    get label() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.customLabel')
    },
    defaultEndpoint: '',
    defaultModel: 'tts-1',
    defaultVoice: 'alloy',
    recommendedVoices: [],
    get hint() {
      return translate(getResolvedLocale(), 'chat.defaults.ttsPresets.customHint')
    },
  },
] as const

export function getClientDefaultTtsVoices(locale: ResolvedLocaleId = getResolvedLocale()): Array<{
  id: string
  name: string
  lang: 'zh' | 'en'
  gender: 'female' | 'male'
}> {
  return [
    { id: 'zh-CN-XiaoxiaoNeural', name: translate(locale, 'chat.defaults.ttsVoices.xiaoxiao'), lang: 'zh', gender: 'female' },
    { id: 'zh-CN-YunxiNeural', name: translate(locale, 'chat.defaults.ttsVoices.yunxi'), lang: 'zh', gender: 'male' },
    { id: 'zh-CN-YunjianNeural', name: translate(locale, 'chat.defaults.ttsVoices.yunjian'), lang: 'zh', gender: 'male' },
    { id: 'zh-CN-XiaoyiNeural', name: translate(locale, 'chat.defaults.ttsVoices.xiaoyi'), lang: 'zh', gender: 'female' },
    { id: 'en-US-JennyNeural', name: translate(locale, 'chat.defaults.ttsVoices.jenny'), lang: 'en', gender: 'female' },
    { id: 'en-US-GuyNeural', name: translate(locale, 'chat.defaults.ttsVoices.guy'), lang: 'en', gender: 'male' },
  ]
}

export const CLIENT_DEFAULT_TTS_VOICES: Array<{
  id: string
  name: string
  lang: 'zh' | 'en'
  gender: 'female' | 'male'
}> = [
  { id: 'zh-CN-XiaoxiaoNeural', get name() { return translate(getResolvedLocale(), 'chat.defaults.ttsVoices.xiaoxiao') }, lang: 'zh', gender: 'female' },
  { id: 'zh-CN-YunxiNeural', get name() { return translate(getResolvedLocale(), 'chat.defaults.ttsVoices.yunxi') }, lang: 'zh', gender: 'male' },
  { id: 'zh-CN-YunjianNeural', get name() { return translate(getResolvedLocale(), 'chat.defaults.ttsVoices.yunjian') }, lang: 'zh', gender: 'male' },
  { id: 'zh-CN-XiaoyiNeural', get name() { return translate(getResolvedLocale(), 'chat.defaults.ttsVoices.xiaoyi') }, lang: 'zh', gender: 'female' },
  { id: 'en-US-JennyNeural', get name() { return translate(getResolvedLocale(), 'chat.defaults.ttsVoices.jenny') }, lang: 'en', gender: 'female' },
  { id: 'en-US-GuyNeural', get name() { return translate(getResolvedLocale(), 'chat.defaults.ttsVoices.guy') }, lang: 'en', gender: 'male' },
]

export function getClientDefaultAiPrompts(locale: ResolvedLocaleId = getResolvedLocale()): AiPromptsConfig {
  return {
    mindMapAutoGenPrompt: translateDynamic(locale, 'chat.defaults.aiPrompts.mindMapAutoGenPrompt'),
    reviewQuizPrompt: translateDynamic(locale, 'chat.defaults.aiPrompts.reviewQuizPrompt'),
    mindMapCollabPrompt: translateDynamic(locale, 'chat.defaults.aiPrompts.mindMapCollabPrompt'),
    quoteFollowUpPrefix: translateDynamic(locale, 'chat.defaults.aiPrompts.quoteFollowUpPrefix'),
  }
}

export const CLIENT_DEFAULT_AI_PROMPTS: AiPromptsConfig = {
  get mindMapAutoGenPrompt() {
    return translateDynamic(getResolvedLocale(), 'chat.defaults.aiPrompts.mindMapAutoGenPrompt')
  },
  get reviewQuizPrompt() {
    return translateDynamic(getResolvedLocale(), 'chat.defaults.aiPrompts.reviewQuizPrompt')
  },
  get mindMapCollabPrompt() {
    return translateDynamic(getResolvedLocale(), 'chat.defaults.aiPrompts.mindMapCollabPrompt')
  },
  get quoteFollowUpPrefix() {
    return translateDynamic(getResolvedLocale(), 'chat.defaults.aiPrompts.quoteFollowUpPrefix')
  },
}

export const CLIENT_DEFAULT_NAV_TAB_ORDER: SpaceId[] = [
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

const CLIENT_VALID_SPACES = new Set<SpaceId>(CLIENT_DEFAULT_NAV_TAB_ORDER)

export function normalizeClientNavTabOrder(raw: unknown): SpaceId[] {
  const out: SpaceId[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === 'string' &&
        item !== 'settings' &&
        CLIENT_VALID_SPACES.has(item as SpaceId) &&
        !out.includes(item as SpaceId)
      ) {
        out.push(item as SpaceId)
      }
    }
  }
  for (const s of CLIENT_DEFAULT_NAV_TAB_ORDER) {
    if (s !== 'settings' && !out.includes(s)) out.push(s)
  }
  out.push('settings')
  return out
}

export function normalizeClientHiddenNavTabs(raw: unknown): SpaceId[] {
  if (!Array.isArray(raw)) return []
  return Array.from(
    new Set(
      raw.filter(
        (x): x is SpaceId =>
          typeof x === 'string' && x !== 'settings' && CLIENT_VALID_SPACES.has(x as SpaceId),
      ),
    ),
  )
}

export const CLIENT_DEFAULT_HOME_WIDGETS: HomeWidgetLayoutItem[] = [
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

const CLIENT_VALID_WIDGET_IDS = new Set<HomeWidgetId>(CLIENT_DEFAULT_HOME_WIDGETS.map((w) => w.id))

export function normalizeClientHomeWidgets(raw: unknown): HomeWidgetLayoutItem[] {
  const out: HomeWidgetLayoutItem[] = []
  const seen = new Set<HomeWidgetId>()
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const r = item as Partial<HomeWidgetLayoutItem>
      if (typeof r.id !== 'string' || !CLIENT_VALID_WIDGET_IDS.has(r.id as HomeWidgetId)) continue
      const id = r.id as HomeWidgetId
      if (seen.has(id)) continue
      seen.add(id)
      const def = CLIENT_DEFAULT_HOME_WIDGETS.find((d) => d.id === id)!
      const size: HomeWidgetSize = r.size === 'S' || r.size === 'M' || r.size === 'L' ? r.size : def.size
      out.push({
        id,
        visible: typeof r.visible === 'boolean' ? r.visible : def.visible,
        size,
      })
    }
  }
  for (const def of CLIENT_DEFAULT_HOME_WIDGETS) {
    if (!seen.has(def.id)) out.push({ ...def })
  }
  return out
}

export function getClientDefaultQuickTemplates(locale: ResolvedLocaleId = getResolvedLocale()): QuickQueryTemplate[] {
  return [
    {
      id: 'quick-explain',
      label: translate(locale, 'chat.defaults.quickTemplates.quickExplainLabel'),
      shortLabel: translate(locale, 'chat.defaults.quickTemplates.quickExplainShort'),
      icon: 'lightbulb',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: translateDynamic(locale, 'chat.defaults.quickTemplates.quickExplainPrompt'),
    },
    {
      id: 'quick-translate',
      label: translate(locale, 'chat.defaults.quickTemplates.quickTranslateLabel'),
      shortLabel: translate(locale, 'chat.defaults.quickTemplates.quickTranslateShort'),
      icon: 'translate',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: translateDynamic(locale, 'chat.defaults.quickTemplates.quickTranslatePrompt'),
    },
    {
      id: 'word-detail',
      label: translate(locale, 'chat.defaults.quickTemplates.wordDetailLabel'),
      shortLabel: translate(locale, 'chat.defaults.quickTemplates.wordDetailShort'),
      icon: 'dictionary',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: translateDynamic(locale, 'chat.defaults.quickTemplates.wordDetailPrompt'),
    },
    {
      id: 'syntax-tree',
      label: translate(locale, 'chat.defaults.quickTemplates.syntaxTreeLabel'),
      shortLabel: translate(locale, 'chat.defaults.quickTemplates.syntaxTreeShort'),
      icon: 'syntax',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      prompt: translateDynamic(locale, 'chat.defaults.quickTemplates.syntaxTreePrompt'),
    },
    {
      id: 'knowledge-link',
      label: translate(locale, 'chat.defaults.quickTemplates.knowledgeLinkLabel'),
      shortLabel: translate(locale, 'chat.defaults.quickTemplates.knowledgeLinkShort'),
      icon: 'puzzle',
      engine: 'dsh-agent',
      builtin: true,
      enabled: true,
      prompt: translateDynamic(locale, 'chat.defaults.quickTemplates.knowledgeLinkPrompt'),
    },
    {
      id: 'card-explain',
      label: translate(locale, 'chat.defaults.quickTemplates.cardExplainLabel'),
      shortLabel: translate(locale, 'chat.defaults.quickTemplates.cardExplainShort'),
      icon: 'messageSquare',
      engine: 'fast-llm',
      builtin: true,
      enabled: true,
      hiddenInCapsule: true,
      prompt: translateDynamic(locale, 'chat.defaults.quickTemplates.cardExplainPrompt'),
    },
  ]
}

export const CLIENT_DEFAULT_QUICK_TEMPLATES: QuickQueryTemplate[] = [
  {
    id: 'quick-explain',
    get label() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.quickExplainLabel') },
    get shortLabel() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.quickExplainShort') },
    icon: 'lightbulb',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    get prompt() { return translateDynamic(getResolvedLocale(), 'chat.defaults.quickTemplates.quickExplainPrompt') },
  },
  {
    id: 'quick-translate',
    get label() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.quickTranslateLabel') },
    get shortLabel() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.quickTranslateShort') },
    icon: 'translate',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    get prompt() { return translateDynamic(getResolvedLocale(), 'chat.defaults.quickTemplates.quickTranslatePrompt') },
  },
  {
    id: 'word-detail',
    get label() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.wordDetailLabel') },
    get shortLabel() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.wordDetailShort') },
    icon: 'dictionary',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    get prompt() { return translateDynamic(getResolvedLocale(), 'chat.defaults.quickTemplates.wordDetailPrompt') },
  },
  {
    id: 'syntax-tree',
    get label() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.syntaxTreeLabel') },
    get shortLabel() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.syntaxTreeShort') },
    icon: 'syntax',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    get prompt() { return translateDynamic(getResolvedLocale(), 'chat.defaults.quickTemplates.syntaxTreePrompt') },
  },
  {
    id: 'knowledge-link',
    get label() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.knowledgeLinkLabel') },
    get shortLabel() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.knowledgeLinkShort') },
    icon: 'puzzle',
    engine: 'dsh-agent',
    builtin: true,
    enabled: true,
    get prompt() { return translateDynamic(getResolvedLocale(), 'chat.defaults.quickTemplates.knowledgeLinkPrompt') },
  },
  {
    id: 'card-explain',
    get label() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.cardExplainLabel') },
    get shortLabel() { return translate(getResolvedLocale(), 'chat.defaults.quickTemplates.cardExplainShort') },
    icon: 'messageSquare',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    hiddenInCapsule: true,
    get prompt() { return translateDynamic(getResolvedLocale(), 'chat.defaults.quickTemplates.cardExplainPrompt') },
  },
]

function inferItemTypeFromPath(notePath?: string, fallback?: ArchiveItemType): ArchiveItemType {
  if (fallback === 'pdf' || fallback === 'epub' || fallback === 'markdown' || fallback === 'article' || fallback === 'book') {
    return fallback
  }
  const lower = String(notePath || '').toLowerCase()
  if (lower.endsWith('.pdf')) return 'pdf'
  if (lower.endsWith('.epub')) return 'epub'
  return 'markdown'
}

function normalizeRoute(v: unknown): DshModelRoute | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  const provider = typeof r.provider === 'string' ? r.provider.trim() : ''
  const model = typeof r.model === 'string' ? r.model.trim() : ''
  return provider && model ? { provider, model } : null
}

export function normalizePluginConfig(raw: Partial<ReadingSpacePluginConfig> | undefined | null): ReadingSpacePluginConfig {
  const r = (raw ?? {}) as Partial<ReadingSpacePluginConfig>
  const rawTts = (r.tts ?? {}) as Partial<TtsEngineConfig>
  const rawInt = (r.integrations ?? {}) as Partial<IntegrationsConfig>
  const rawPrompts = (r.aiPrompts ?? {}) as Partial<AiPromptsConfig>
  const rawColors = (r.colorLabels ?? {}) as Partial<ColorLabelsConfig>

  const normalizedLabels: ColorLabelsConfig = {
    yellow:
      typeof rawColors.yellow === 'string' && rawColors.yellow.trim()
        ? rawColors.yellow.trim()
        : CLIENT_DEFAULT_COLOR_LABELS.yellow,
    green:
      typeof rawColors.green === 'string' && rawColors.green.trim()
        ? rawColors.green.trim()
        : CLIENT_DEFAULT_COLOR_LABELS.green,
    purple:
      typeof rawColors.purple === 'string' && rawColors.purple.trim()
        ? rawColors.purple.trim()
        : CLIENT_DEFAULT_COLOR_LABELS.purple,
    blue:
      typeof rawColors.blue === 'string' && rawColors.blue.trim()
        ? rawColors.blue.trim()
        : CLIENT_DEFAULT_COLOR_LABELS.blue,
    red:
      typeof rawColors.red === 'string' && rawColors.red.trim()
        ? rawColors.red.trim()
        : CLIENT_DEFAULT_COLOR_LABELS.red,
  }
  const normalizedPalette = setRuntimeHighlightPalette(r.highlightPalette, normalizedLabels)
  const legacyExplainRoute = normalizeRoute(r.quickExplainModelOverride)
  const legacyTranslateRoute = normalizeRoute(r.quickTranslateModelOverride)

  const normalizedTemplates = (() => {
    const mapped =
      Array.isArray(r.quickTemplates) && r.quickTemplates.length > 0
        ? r.quickTemplates.map((t) => {
            const ownOverride = normalizeRoute(t.modelOverride)
            const migratedOverride =
              ownOverride ??
              (t.id === 'quick-explain'
                ? legacyExplainRoute
                : t.id === 'quick-translate'
                  ? legacyTranslateRoute
                  : null)
            const upgradedIcon =
              t.id === 'quick-translate' && (!t.icon || t.icon === 'globe')
                ? 'translate'
                : t.id === 'word-detail' && (!t.icon || t.icon === 'reader')
                  ? 'dictionary'
                  : t.icon
            return {
              ...t,
              icon: upgradedIcon,
              ...(t.hiddenInCapsule || t.id === 'card-explain' ? { hiddenInCapsule: true } : {}),
              shortLabel:
                t.id === 'quick-translate' && t.shortLabel === '翻译' // i18n-ignore: legacy config shortLabel migration
                  ? translate(getResolvedLocale(), 'chat.defaults.quickTemplates.quickTranslateShort')
                  : t.id === 'knowledge-link' && t.shortLabel === '关联(Agent)' // i18n-ignore: legacy config shortLabel migration
                    ? translate(getResolvedLocale(), 'chat.defaults.quickTemplates.knowledgeLinkShort')
                    : t.shortLabel,
              modelOverride: migratedOverride,
            }
          })
        : CLIENT_DEFAULT_QUICK_TEMPLATES.map((t) => ({ ...t }))
    for (const builtinTpl of CLIENT_DEFAULT_QUICK_TEMPLATES) {
      if (builtinTpl.id === 'card-explain' && !mapped.some((x) => x.id === 'card-explain')) {
        mapped.push({ ...builtinTpl, modelOverride: null })
      }
    }
    return mapped
  })()

  return {
    standaloneLibraryPath: typeof r.standaloneLibraryPath === 'string' ? r.standaloneLibraryPath : '',
    chatAliases: normalizeChatAliases(r.chatAliases),
    chatPrompts: normalizeChatPrompts(r.chatPrompts),
    chatIntegration: normalizeChatIntegration(r.chatIntegration),
    defaultPresentation: r.defaultPresentation === 'companion' ? 'companion' : 'workspace',
    language:
      r.language === 'zh-CN' || r.language === 'en' || r.language === 'ja' || r.language === 'auto'
        ? r.language
        : 'auto',
    uiSkin: r.uiSkin === 'nebula' || r.uiSkin === 'feather' ? r.uiSkin : 'classic',
    theme:
      r.theme === 'linear-slate' ||
      r.theme === 'warm-craft' ||
      r.theme === 'violet-ink' ||
      r.theme === 'emerald-mint' ||
      r.theme === 'yunmoor-blue' ||
      r.theme === 'amber-gilt'
        ? r.theme
        : 'editorial-ink',
    colorMode: r.colorMode === 'light' || r.colorMode === 'dark' ? r.colorMode : 'auto',
    heatmapPalette:
      r.heatmapPalette === 'ocean' ||
      r.heatmapPalette === 'amber' ||
      r.heatmapPalette === 'twilight' ||
      r.heatmapPalette === 'coral' ||
      r.heatmapPalette === 'theme'
        ? r.heatmapPalette
        : 'forest',
    iconStyle: r.iconStyle === 'emoji' ? 'emoji' : 'lucide',
    buttonDisplayMode:
      r.buttonDisplayMode === 'icon' || r.buttonDisplayMode === 'text' ? r.buttonDisplayMode : 'both',
    navTabOrder: normalizeClientNavTabOrder(r.navTabOrder),
    hiddenNavTabs: normalizeClientHiddenNavTabs(r.hiddenNavTabs),
    selectionToolbarRows: r.selectionToolbarRows === 1 || r.selectionToolbarRows === 2 || r.selectionToolbarRows === 3
      ? r.selectionToolbarRows : 'auto',
    toolbarHiddenItems:
      r.toolbarHiddenItems && typeof r.toolbarHiddenItems === 'object'
        ? (r.toolbarHiddenItems as Partial<Record<ToolbarId, string[]>>)
        : {},
    defaultMindCardStyle:
      r.defaultMindCardStyle === 'minimal-underline' ||
      r.defaultMindCardStyle === 'filled-pill' ||
      r.defaultMindCardStyle === 'crisp-outline' ||
      r.defaultMindCardStyle === 'compact'
        ? r.defaultMindCardStyle
        : 'classic',
    archiveViewMode: r.archiveViewMode === 'list' ? 'list' : 'card',
    archiveCardStyle: r.archiveCardStyle === 'classic' ? 'classic' : 'gallery',
    archiveSortBy:
      r.archiveSortBy === 'createdAt' ||
      r.archiveSortBy === 'progress' ||
      r.archiveSortBy === 'noteCount' ||
      r.archiveSortBy === 'readingTime' ||
      r.archiveSortBy === 'title'
        ? r.archiveSortBy
        : 'lastRead',
    archiveSortOrder: r.archiveSortOrder === 'asc' ? 'asc' : 'desc',
    highlightViewMode: r.highlightViewMode === 'list' ? 'list' : 'card',
    highlightCardLayout: r.highlightCardLayout === 'masonry' ? 'masonry' : 'grid',
    highlightSortBy:
      r.highlightSortBy === 'bookOrder' ||
      r.highlightSortBy === 'created' ||
      r.highlightSortBy === 'commentCount'
        ? r.highlightSortBy
        : 'updated',
    highlightSortOrder: r.highlightSortOrder === 'asc' ? 'asc' : 'desc',
    showCardTimestamp: Boolean(r.showCardTimestamp),
    showCardTags: Boolean(r.showCardTags),
    readingStatusStyles: normalizeReadingStatusStyles(r.readingStatusStyles),
    homeWidgets: normalizeClientHomeWidgets(r.homeWidgets),
    synapseConvertBehavior:
      r.synapseConvertBehavior === 'move' || r.synapseConvertBehavior === 'keep' ? r.synapseConvertBehavior : 'ask',
    miniDockChatCorner:
      r.miniDockChatCorner === 'top-right' ||
      r.miniDockChatCorner === 'bottom-left' ||
      r.miniDockChatCorner === 'top-left'
        ? r.miniDockChatCorner
        : 'bottom-right',
    persistentMiniDock: r.persistentMiniDock !== false,
    readerAutoMindStyle:
      r.readerAutoMindStyle === 'underline' || r.readerAutoMindStyle === 'wavy' ? r.readerAutoMindStyle : 'highlight',
    readerAutoMindColor:
      r.readerAutoMindColor === 'yellow' ||
      r.readerAutoMindColor === 'green' ||
      r.readerAutoMindColor === 'blue' ||
      r.readerAutoMindColor === 'purple' ||
      r.readerAutoMindColor === 'red' ||
      (typeof r.readerAutoMindColor === 'string' && /^c-#[0-9a-fA-F]{6}$/.test(r.readerAutoMindColor))
        ? r.readerAutoMindColor
        : 'yellow',
    readerAutoMindGroupMode:
      r.readerAutoMindGroupMode === 'toc-chapter' || r.readerAutoMindGroupMode === 'root'
        ? r.readerAutoMindGroupMode
        : 'selected-node',
    readerAutoMindWriteAction: r.readerAutoMindWriteAction === 'merge' ? 'merge' : 'child',
    pomodoroSoundEnabled: r.pomodoroSoundEnabled !== false,
    colorLabels: normalizedLabels,
    highlightPalette: normalizedPalette,
    ttsRate: typeof r.ttsRate === 'number' && Number.isFinite(r.ttsRate) ? r.ttsRate : 1.0,
    audioQueueAutoContinue: Boolean(r.audioQueueAutoContinue),
    tts: {
      provider:
        rawTts.provider === 'https' || rawTts.provider === 'browser' || rawTts.provider === 'edge'
          ? rawTts.provider
          : CLIENT_DEFAULT_TTS_CONFIG.provider,
      edgeVoice:
        typeof rawTts.edgeVoice === 'string' && rawTts.edgeVoice.trim()
          ? rawTts.edgeVoice
          : CLIENT_DEFAULT_TTS_CONFIG.edgeVoice,
      httpsPreset:
        rawTts.httpsPreset === 'azure' ||
        rawTts.httpsPreset === 'openai' ||
        rawTts.httpsPreset === 'dashscope' ||
        rawTts.httpsPreset === 'siliconflow' ||
        rawTts.httpsPreset === 'custom'
          ? rawTts.httpsPreset
          : 'azure',
      httpsEndpoint: typeof rawTts.httpsEndpoint === 'string' ? rawTts.httpsEndpoint : '',
      httpsApiKey: typeof rawTts.httpsApiKey === 'string' ? rawTts.httpsApiKey : '',
      httpsModel: typeof rawTts.httpsModel === 'string' && rawTts.httpsModel ? rawTts.httpsModel : 'azure-neural',
      httpsVoice:
        typeof rawTts.httpsVoice === 'string' && rawTts.httpsVoice ? rawTts.httpsVoice : 'zh-CN-XiaoxiaoNeural',
    },
    quickTemplates: normalizedTemplates,
    quickQueryUnifiedModel: Boolean(r.quickQueryUnifiedModel),
    quickExplainModelOverride: null,
    quickTranslateModelOverride: null,
    quickQueryModelOverride: normalizeRoute(r.quickQueryModelOverride),
    mindMapModelOverride: normalizeRoute(r.mindMapModelOverride),
    aiPrompts: {
      mindMapAutoGenPrompt:
        typeof rawPrompts.mindMapAutoGenPrompt === 'string' && rawPrompts.mindMapAutoGenPrompt.trim()
          ? rawPrompts.mindMapAutoGenPrompt
          : CLIENT_DEFAULT_AI_PROMPTS.mindMapAutoGenPrompt,
      reviewQuizPrompt:
        typeof rawPrompts.reviewQuizPrompt === 'string' && rawPrompts.reviewQuizPrompt.trim()
          ? rawPrompts.reviewQuizPrompt
          : CLIENT_DEFAULT_AI_PROMPTS.reviewQuizPrompt,
      mindMapCollabPrompt:
        typeof rawPrompts.mindMapCollabPrompt === 'string' && rawPrompts.mindMapCollabPrompt.trim()
          ? rawPrompts.mindMapCollabPrompt
          : CLIENT_DEFAULT_AI_PROMPTS.mindMapCollabPrompt,
      quoteFollowUpPrefix:
        typeof rawPrompts.quoteFollowUpPrefix === 'string'
          ? rawPrompts.quoteFollowUpPrefix
          : CLIENT_DEFAULT_AI_PROMPTS.quoteFollowUpPrefix ??
            translate(getResolvedLocale(), 'chat.defaults.aiPrompts.quoteFollowUpPrefix'),
    },
    noteOrganizer: normalizeNoteOrganizerSettings(r.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
    integrations: {
      obsidianEnabled: Boolean(rawInt.obsidianEnabled),
      obsidianMode: rawInt.obsidianMode === 'mount' ? 'mount' : 'sync',
      obsidianVaultPath: typeof rawInt.obsidianVaultPath === 'string' ? rawInt.obsidianVaultPath : '',
      webMnBridgeEnabled: Boolean(rawInt.webMnBridgeEnabled),
      bridgePort: typeof rawInt.bridgePort === 'number' ? rawInt.bridgePort : 27124,
      bridgeToken: typeof rawInt.bridgeToken === 'string' ? rawInt.bridgeToken : '',
      didaEnabled: Boolean(rawInt.didaEnabled),
      didaServer: rawInt.didaServer === 'ticktick' ? 'ticktick' : 'dida365',
      didaAccessToken: typeof rawInt.didaAccessToken === 'string' ? rawInt.didaAccessToken : '',
      didaProjectId: typeof rawInt.didaProjectId === 'string' ? rawInt.didaProjectId : '',
      didaAutoSync: Boolean(rawInt.didaAutoSync),
      didaSyncUpdates: rawInt.didaSyncUpdates !== false,
      didaSyncDelete: Boolean(rawInt.didaSyncDelete),
    },
  }
}

function findMindNodeByHighlightId(node: MindMapNode | undefined, hlId: string): string | undefined {
  if (!node) return undefined
  if (node.linkedHighlightId === hlId) return node.id
  for (const c of node.children ?? []) {
    const hit = findMindNodeByHighlightId(c, hlId)
    if (hit) return hit
  }
  return undefined
}

function findMindNodeInDocByHighlightId(doc: MindMapDoc | undefined, hlId: string): string | undefined {
  if (!doc) return undefined
  const inRoot = findMindNodeByHighlightId(doc.root, hlId)
  if (inRoot) return inRoot
  for (const ft of doc.floatingTopics ?? []) {
    const hit = findMindNodeByHighlightId(ft, hlId)
    if (hit) return hit
  }
  return undefined
}

export function resolvePluginSubUrl(subPath: string): string {
  const pageBase =
    typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://127.0.0.1:3080/'
  const url = new URL(pageBase)
  url.search = ''
  url.hash = ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return new URL(`readingspace/${subPath.replace(/^\/+/, '')}`, url.href).href
}

export function resolveHostApiUrl(method: string): string {
  return resolvePluginSubUrl(`api/${method.replace(/^\/+/, '')}`)
}

export function resolveRawFileUrl(target: string, relAsset?: string): string {
  const u = new URL(resolvePluginSubUrl('raw/file'))
  u.searchParams.set('target', target)
  if (relAsset) u.searchParams.set('asset', relAsset)
  return u.href
}

export function resolveArchiveCoverUrl(archiveId: string, cacheTag?: string | number): string {
  const u = new URL(resolvePluginSubUrl('raw/cover'))
  u.searchParams.set('archiveId', archiveId)
  if (cacheTag !== undefined) u.searchParams.set('v', String(cacheTag))
  return u.href
}

export function resolveBundledAssetUrl(relAsset: string): string {
  return resolvePluginSubUrl(`assets/${relAsset.replace(/^\/+/, '')}`)
}

export async function callReadingSpaceApi<T>(
  method: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(resolveHostApiUrl(method), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-RS-Locale': resolveApiLocale(),
    },
    body: JSON.stringify(payload),
    signal,
  })
  return readingSpaceApiValue<T>(res, method)
}

function resolveApiLocale(): LocaleId {
  const r = getResolvedLocale()
  return r === 'pseudo' ? 'en' : r
}

async function readingSpaceApiValue<T>(res: Response, method: string): Promise<T> {
  const json = (await res.json()) as {
    ok?: boolean
    value?: T
    error?: { code?: string; errorCode?: string; params?: Record<string, string | number>; message?: string }
  }
  if (!res.ok || !json.ok) {
    const rawCode = json?.error?.errorCode ?? json?.error?.code
    if (isRsErrorCode(rawCode)) {
      const localized = tError(getResolvedLocale(), {
        errorCode: rawCode,
        errorParams: json?.error?.params,
        message: json?.error?.message || `ReadingSpace API "${method}" failed (${res.status})`,
      })
      throw new RsApiError(rawCode, localized, json?.error?.params)
    }
    throw new Error(json?.error?.message || `ReadingSpace API "${method}" failed (${res.status})`)
  }
  return json.value as T
}

export async function uploadChatPdf(
  id: string,
  file: File,
  submission: Extract<ChatActionSubmission, { kind: 'import_pdf' }>,
): Promise<ChatAction> {
  const url = new URL(resolvePluginSubUrl('raw/chat-pdf'))
  url.searchParams.set('id', id)
  url.searchParams.set('name', file.name)
  url.searchParams.set('title', submission.title)
  for (const tag of submission.tags) url.searchParams.append('tag', tag)
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/pdf' },
    body: file,
  })
  return readingSpaceApiValue<ChatAction>(res, 'chat-pdf')
}

export interface StreamQuickQueryRequest {
  mode?: QuickQueryEngineMode
  templateId?: string
  customPrompt?: string
  followUpQuestion?: string
  previousAnswer?: string
  selectedText: string
  context?: string
  bookTitle?: string
  location?: string
  archiveId?: string
  modelOverride?: DshModelRoute | null
}

export async function streamReadingSpaceQuery(
  payload: StreamQuickQueryRequest,
  handlers: {
    onToolStep?: (step: { tool: string; status: 'running' | 'done'; summary: string }) => void
    onDelta: (delta: string) => void
    onDone?: (done: { fullText: string; engineMode: QuickQueryEngineMode; model: string }) => void
    onError?: (msg: string) => void
  },
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(resolvePluginSubUrl('stream/query'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  if (res.status === 404) {
    throw new Error(translate(getResolvedLocale(), 'chat.api.streamServiceNeedRestart'))
  }
  if (!res.ok || !res.body) {
    throw new Error(translate(getResolvedLocale(), 'chat.api.streamRequestFailed', { status: res.status }))
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let boundary = buffer.indexOf('\n\n')
    while (boundary >= 0) {
      const rawEvent = buffer.slice(0, boundary).trim()
      buffer = buffer.slice(boundary + 2)
      boundary = buffer.indexOf('\n\n')
      if (!rawEvent) continue

      let evName = 'message'
      const dataLines: string[] = []
      for (const line of rawEvent.split('\n')) {
        if (line.startsWith('event:')) evName = line.slice(6).trim()
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      if (dataLines.length === 0) continue
      try {
        const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>
        if (evName === 'tool_step') {
          handlers.onToolStep?.(parsed as { tool: string; status: 'running' | 'done'; summary: string })
        } else if (evName === 'delta' && typeof parsed.text === 'string') {
          handlers.onDelta(parsed.text)
        } else if (evName === 'done') {
          handlers.onDone?.(parsed as { fullText: string; engineMode: QuickQueryEngineMode; model: string })
        } else if (evName === 'error') {
          handlers.onError?.(String(parsed.message || translate(getResolvedLocale(), 'chat.api.queryError')))
        }
      } catch {
        // Ignore malformed frame
      }
    }
  }
}

export async function fetchSynthesizedTtsBlob(
  text: string,
  options?: {
    voice?: string
    rate?: number
    ttsConfig?: Partial<TtsEngineConfig>
  },
  signal?: AbortSignal,
): Promise<Blob> {
  const res = await fetch(resolvePluginSubUrl('raw/tts'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      text,
      voice: options?.voice,
      rate: options?.rate,
      ttsConfig: options?.ttsConfig,
    }),
    signal,
  })
  if (!res.ok) {
    let msg = `TTS status ${res.status}`
    try {
      const j = (await res.json()) as { error?: { message?: string } }
      if (j?.error?.message) msg = j.error.message
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  return res.blob()
}

export const rsApi = {
  chatShortcuts: async (signal?: AbortSignal) => {
    const value = await callReadingSpaceApi<{
      chatAliases?: unknown
      chatPrompts?: unknown
      chatIntegration?: unknown
      dismissedVisualWidgetIds?: unknown
    }>('config.chatShortcuts', {}, signal)
    return {
      chatAliases: normalizeChatAliases(value.chatAliases),
      chatPrompts: normalizeChatPrompts(value.chatPrompts),
      chatIntegration: normalizeChatIntegration(value.chatIntegration),
      dismissedVisualWidgetIds: Array.isArray(value.dismissedVisualWidgetIds)
        ? value.dismissedVisualWidgetIds.map(String)
        : [],
    }
  },
  overview: async (signal?: AbortSignal) => {
    const raw = await callReadingSpaceApi<{
      overview: ReadingSpaceOverview | null
      libraryError?: string
      config?: Partial<ReadingSpacePluginConfig>
      dshQueryReady?: boolean
      dshModels?: {
        defaultRoute: DshModelRoute | null
        models: DshConfiguredModelOption[]
      }
      ttsVoices?: Array<{ id: string; name: string; lang: 'zh' | 'en'; gender: 'female' | 'male'; natural?: boolean }>
      edgeCompanion?: EdgeCompanionStatus | null
      ttsCloudPresets?: ClientTtsCloudPreset[]
      defaultAiPrompts?: AiPromptsConfig
      defaultQuickTemplates?: QuickQueryTemplate[]
    }>('overview', {}, signal)
    return {
      overview: raw.overview,
      libraryError: raw.libraryError,
      config: normalizePluginConfig(raw.config),
      dshQueryReady: Boolean(raw.dshQueryReady),
      dshModels: {
        defaultRoute: raw.dshModels?.defaultRoute ?? null,
        models: Array.isArray(raw.dshModels?.models) ? raw.dshModels.models : [],
      },
      ttsVoices:
        Array.isArray(raw.ttsVoices) && raw.ttsVoices.length > 0
          ? raw.ttsVoices
          : CLIENT_DEFAULT_TTS_VOICES,
      edgeCompanion: raw.edgeCompanion ?? null,
      ttsCloudPresets:
        Array.isArray(raw.ttsCloudPresets) && raw.ttsCloudPresets.length > 0
          ? raw.ttsCloudPresets
          : CLIENT_TTS_CLOUD_PRESETS,
      defaultAiPrompts: raw.defaultAiPrompts ?? CLIENT_DEFAULT_AI_PROMPTS,
      defaultQuickTemplates: raw.defaultQuickTemplates ?? CLIENT_DEFAULT_QUICK_TEMPLATES,
    }
  },

  listArchives: async (params?: { status?: ReadingStatus | 'all'; itemType?: ArchiveItemType | 'all'; query?: string; includeNoteMetrics?: boolean }, signal?: AbortSignal) => {
    const res = await callReadingSpaceApi<{ archives?: ArchiveItem[]; noteMetrics?: Record<string, ArchiveNoteMetrics> }>('archives.list', params ?? {}, signal)
    const archives = (Array.isArray(res?.archives) ? res.archives : []).map((a) => ({
      ...a,
      itemType: inferItemTypeFromPath(a.notePath, a.itemType),
      tags: Array.isArray(a.tags) ? a.tags : [],
    }))
    return { archives, noteMetrics: res.noteMetrics ?? {} }
  },

  createArchive: (params: {
    id?: string
    title: string
    author?: string
    itemType?: ArchiveItemType
    content: string
    sourceUrl?: string
    summary?: string
    tags?: string[]
  }) => callReadingSpaceApi<{ archive: ArchiveItem }>('archives.create', params),

  importBinaryArchive: (params: {
    fileName: string
    base64Data: string
    title?: string
    author?: string
    tags?: string[]
  }) => callReadingSpaceApi<{ archive: ArchiveItem }>('archives.importBinary', params),

  importUrl: (url: string, title?: string, tags?: string[]) =>
    callReadingSpaceApi<{ archive: ArchiveItem }>('archives.importUrl', { url, title, tags }),

  saveArchiveCover: (archiveId: string, base64Data: string) =>
    callReadingSpaceApi<{ archive: ArchiveItem | null }>('archives.saveCover', { archiveId, base64Data }),

  deleteArchive: (archiveId: string) =>
    callReadingSpaceApi<{ deleted: boolean; removedId: string; overview: ReadingSpaceOverview }>('archives.delete', {
      archiveId,
    }),

  batchDeleteArchives: (ids: string[]) =>
    callReadingSpaceApi<{ removedCount: number; removedIds: string[]; overview: ReadingSpaceOverview }>(
      'archives.batchDelete',
      { ids },
    ),

  batchUpdateArchivesStatus: (ids: string[], readingStatus: ReadingStatus) =>
    callReadingSpaceApi<{ updatedCount: number; overview: ReadingSpaceOverview }>(
      'archives.batchUpdateStatus',
      { ids, readingStatus },
    ),

  updateArchiveTags: (ids: string[], patch: { add?: string[]; remove?: string[] }) =>
    callReadingSpaceApi<{ updatedCount: number }>('archives.updateTags', { ids, ...patch }),

  updateProgress: (
    archiveId: string,
    patch: {
      progress?: number
      readingStatus?: ReadingStatus
      addMinutes?: number
      lastLocation?: ArchiveItem['lastLocation']
      readingOpened?: boolean
      restoreRemoteStatus?: boolean
    },
  ) => callReadingSpaceApi<{ archive: ArchiveItem | null }>('archives.progress', { archiveId, ...patch }),

  readDocument: async (
    target: string,
    options?: { chapterIndex?: number; includeBinaryText?: boolean },
    signal?: AbortSignal,
  ) => {
    const raw = await callReadingSpaceApi<{
      archive?: ArchiveItem
      notePath: string
      title: string
      itemType?: ArchiveItemType
      content?: string
      fileSize?: number
      epubSummary?: EpubBookSummary
      updatedAt?: number
      highlights?: OptimizedHighlight[]
      lookupMarks?: LookupMarkRecord[]
      isEssenceDoc?: boolean
      sourceArchiveId?: string
      sourceArchiveTitle?: string
      sourceEssenceVisualChartId?: string
    }>('documents.read', { target, ...(options ?? {}) }, signal)

    const notePath = String(raw?.notePath || target)
    return {
      archive: raw?.archive,
      notePath,
      title: String(raw?.title || raw?.archive?.title || notePath.split('/').pop() || translate(getResolvedLocale(), 'chat.api.untitledDoc')),
      itemType: inferItemTypeFromPath(notePath, raw?.itemType ?? raw?.archive?.itemType),
      content: typeof raw?.content === 'string' ? raw.content : '',
      fileSize: typeof raw?.fileSize === 'number' ? raw.fileSize : 0,
      epubSummary: raw?.epubSummary,
      updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
      highlights: Array.isArray(raw?.highlights) ? raw.highlights : [],
      lookupMarks: Array.isArray(raw?.lookupMarks) ? raw.lookupMarks : [],
      isEssenceDoc: Boolean(raw?.isEssenceDoc),
      sourceArchiveId: raw?.sourceArchiveId,
      sourceArchiveTitle: raw?.sourceArchiveTitle,
      sourceEssenceVisualChartId: raw?.sourceEssenceVisualChartId,
    }
  },

  readEpubChapter: (archiveId: string, chapterIndex: number) =>
    callReadingSpaceApi<{
      chapterIndex: number
      chapterTitle: string
      chapterCount: number
      html: string
      plainText: string
    }>('epub.chapter', {
      archiveId,
      chapterIndex,
      rawAssetBaseUrl: resolvePluginSubUrl('raw/epub'),
    }),

  listLookupMarks: async (filePath?: string) => {
    try {
      const res = await callReadingSpaceApi<{ marks?: LookupMarkRecord[] }>('lookupMarks.list', { filePath })
      return { marks: Array.isArray(res?.marks) ? res.marks : [] }
    } catch {
      return { marks: [] }
    }
  },

  upsertLookupMark: (params: {
    id?: string
    filePath: string
    archiveId?: string
    sourceTitle?: string
    term: string
    brief: string
    detailMd?: string
    templateId?: string
    sentence?: string
    chapterIndex?: number
    pageNumber?: number
    inVocabBook?: boolean
    mastery?: VocabMasteryLevel
    attachFusionToHighlight?: boolean
  }) =>
    callReadingSpaceApi<{
      mark: LookupMarkRecord
      marks: LookupMarkRecord[]
      syncedComments?: Array<{ highlightId: string; commentId: string }>
    }>('lookupMarks.upsert', params),

  reviewLookupMark: (id: string, mastery: VocabMasteryLevel) =>
    callReadingSpaceApi<{ mark: LookupMarkRecord | null; marks: LookupMarkRecord[] }>('lookupMarks.review', {
      id,
      mastery,
    }),

  deleteLookupMark: (id: string, filePath?: string) =>
    callReadingSpaceApi<{ removed?: LookupMarkRecord[]; marks: LookupMarkRecord[] }>('lookupMarks.delete', { id, filePath }),

  batchDeleteLookupMarks: (ids: string[], filePath?: string) =>
    callReadingSpaceApi<{ removed: LookupMarkRecord[]; marks: LookupMarkRecord[] }>('lookupMarks.batchDelete', { ids, filePath }),

  restoreLookupMarks: (records: LookupMarkRecord[], filePath?: string) =>
    callReadingSpaceApi<{ restored: number; marks: LookupMarkRecord[] }>('lookupMarks.restore', { records, filePath }),

  enrollHighlightAsFlashcard: (highlightId: string) =>
    callReadingSpaceApi<{
      mark: LookupMarkRecord
      alreadyExists: boolean
      marks: LookupMarkRecord[]
      overview: ReadingSpaceOverview
    }>('lookupMarks.enrollHighlight', { highlightId }),

  listPomodoroHistory: async () => {
    const res = await callReadingSpaceApi<{ history?: PomodoroHistoryEntry[] }>('pomodoro.historyList')
    return { history: Array.isArray(res?.history) ? res.history : [] }
  },

  appendPomodoroHistory: (params: {
    focusSeconds: number
    endedAt?: number
    archiveId?: string
    notePath?: string
    noteName?: string
    rotten?: boolean
    phase?: 'focus' | 'shortBreak' | 'longBreak'
  }) =>
    callReadingSpaceApi<{
      entry: PomodoroHistoryEntry
      history: PomodoroHistoryEntry[]
      overview: ReadingSpaceOverview
    }>('pomodoro.historyAppend', params),

  deletePomodoroHistory: (id: string) =>
    callReadingSpaceApi<{ history: PomodoroHistoryEntry[]; overview: ReadingSpaceOverview }>('pomodoro.historyDelete', {
      id,
    }),

  clearPomodoroHistory: () =>
    callReadingSpaceApi<{ history: PomodoroHistoryEntry[]; overview: ReadingSpaceOverview }>('pomodoro.historyClear'),

  listHighlights: async (params?: {
    id?: string
    query?: string
    archiveId?: string
    filePath?: string
    style?: AnnotationStyle | 'all'
    color?: HighlightColor | 'all'
    sourceKind?: HighlightSourceKind | 'all'
    tag?: string
    feature?: HighlightFeatureFilter
    createdAfter?: number
    createdBefore?: number
    sortBy?: HighlightSortBy
    sortOrder?: SortDirection
    limit?: number
  }) => {
    const res = await callReadingSpaceApi<{ highlights?: OptimizedHighlight[] }>('highlights.list', params ?? {})
    return { highlights: Array.isArray(res?.highlights) ? res.highlights : [] }
  },

  deleteHighlight: (highlightId: string) =>
    callReadingSpaceApi<{ deleted: boolean; removedId: string; overview: ReadingSpaceOverview }>('highlights.delete', {
      highlightId,
    }),

  batchUpdateHighlights: (params: {
    ids: string[]
    addTags?: string[]
    removeTags?: string[]
    color?: HighlightColor
    style?: AnnotationStyle
    restoreWeReadStyle?: boolean
  }) =>
    callReadingSpaceApi<{
      updatedCount: number
      highlights: OptimizedHighlight[]
      overview: ReadingSpaceOverview
    }>('highlights.batchUpdate', params),

  batchDeleteHighlights: (ids: string[]) =>
    callReadingSpaceApi<{
      removedCount: number
      overview: ReadingSpaceOverview
    }>('highlights.batchDelete', { ids }),

  upsertHighlight: (params: {
    id?: string
    archiveId?: string
    filePath?: string
    sourceTitle?: string
    sourceUrl?: string
    cardTitle?: string
    parentCardId?: string
    content: string
    style?: AnnotationStyle
    color?: HighlightColor
    sourceKind?: HighlightSourceKind
    pageNumber?: number
    position?: number
    endPosition?: number
    meta?: HighlightAnchorMeta
    comment?: string
    commentImages?: string[]
    images?: string[]
    tags?: string[]
  }) => callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.upsert', params),

  uploadMediaAsset: (dataUrl: string, mimeType?: string) =>
    callReadingSpaceApi<{ assetPath: string; mimeType: string; byteLength: number }>('media.upload', {
      dataUrl,
      mimeType,
    }),

  updateHighlightImages: (highlightId: string, images: string[]) =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.updateImages', {
      highlightId,
      images,
    }),

  addComment: (
    highlightId: string,
    comment: string,
    type: 'ai' | 'manual' | 'fusion' = 'manual',
    images?: string[],
  ) =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.comment', {
      highlightId,
      comment,
      type,
      images,
    }),

  updateComment: (highlightId: string, commentId: string, comment: string, images?: string[]) =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.updateComment', {
      highlightId,
      commentId,
      comment,
      images,
    }),

  restoreOriginalComment: (highlightId: string, commentId: string) =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.restoreOriginalComment', {
      highlightId,
      commentId,
    }),

  deleteComment: (highlightId: string, commentId: string) =>
    callReadingSpaceApi<{ highlight: OptimizedHighlight }>('highlights.deleteComment', {
      highlightId,
      commentId,
    }),

  recordActivity: (delta: {
    readingMinutes?: number
    highlightsCreated?: number
    notesCreated?: number
    checkedIn?: boolean
    pomodorosCompleted?: number
  }) =>
    callReadingSpaceApi<{ day: ReadingActivityDay; overview: ReadingSpaceOverview }>('activity.record', delta),

  clearActivity: (options?: { includePomodoroHistory?: boolean }) =>
    callReadingSpaceApi<{ overview: ReadingSpaceOverview }>('activity.clear', options ?? {}),

  previewWeRead: (rawText: string, overrideTitle?: string, overrideAuthor?: string) =>
    callReadingSpaceApi<{ preview: WeReadImportPreview }>('archives.previewWeRead', {
      rawText,
      overrideTitle,
      overrideAuthor,
    }),

  importWeRead: (rawText: string, overrideTitle?: string, overrideAuthor?: string, tags?: string[]) =>
    callReadingSpaceApi<{ result: WeReadImportResult; overview: ReadingSpaceOverview }>('archives.importWeRead', {
      rawText,
      overrideTitle,
      overrideAuthor,
      tags,
    }),

  wereadSessionStatus: () =>
    callReadingSpaceApi<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }>('weread.sessionStatus'),

  wereadRecheckAuthorization: () =>
    callReadingSpaceApi<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }>('weread.recheckAuthorization'),

  wereadVerifySession: (forceResume = false) =>
    callReadingSpaceApi<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }>('weread.verifySession', {
      forceResume,
    }),

  wereadUpdateSettings: (patch: Partial<WeReadSyncOptions>) =>
    callReadingSpaceApi<{ sync: WeReadSyncStatus }>('weread.settings', patch),

  wereadStartQrLogin: () =>
    callReadingSpaceApi<{ qrState: WeReadQrLoginState }>('weread.startQrLogin'),

  wereadPollQrLogin: (uid: string) =>
    callReadingSpaceApi<{ qrState: WeReadQrLoginState }>('weread.pollQrLogin', { uid }),

  wereadSaveCookie: (cookie: string) =>
    callReadingSpaceApi<{ session: WeReadAuthSessionInfo }>('weread.saveCookie', { cookie }),

  wereadLogout: () =>
    callReadingSpaceApi<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }>('weread.logout'),

  wereadListNotebooks: (options?: { forceRefresh?: boolean; useCache?: boolean }) =>
    callReadingSpaceApi<{ books: WeReadRemoteBookItem[] }>('weread.notebooks', {
      forceRefresh: Boolean(options?.forceRefresh),
      useCache: options?.useCache ?? !options?.forceRefresh,
    }),

  wereadPreviewBook: (bookId: string, meta?: WeReadRemoteBookItem) =>
    callReadingSpaceApi<{ preview: WeReadRemoteBookPreview }>('weread.bookPreview', { bookId, meta }),

  wereadGetSyncJob: (signal?: AbortSignal) =>
    callReadingSpaceApi<WeReadSyncJobStatus>('weread.syncJob', {}, signal),

  nextStatusNotice: () => callReadingSpaceApi<{ notice?: ReadingSpaceStatusNotice }>('notices.next'),

  claimDueReadingReminder: () => callReadingSpaceApi<{ reminder?: QuickNoteRecord }>('notices.dueReminder'),

  wereadCancelSync: (jobId: string) =>
    callReadingSpaceApi<WeReadSyncJobStatus>('weread.cancelSync', { jobId }, AbortSignal.timeout(5_000)),

  wereadStartSync: (
    mode: WeReadSyncMode,
    tags: string[],
    bookIds?: string[],
    options?: {
      restoreDismissed?: boolean
      checkRateGuard?: boolean
      forceBypassGuard?: boolean
      targetBookCount?: number
      preview?: boolean
      resumeJobId?: string
    },
  ) =>
    callReadingSpaceApi<Partial<WeReadSyncJobStatus> & { guardWarning?: WeReadRateGuardWarning }>(
      'weread.startSync',
      {
        mode,
        tags,
        bookIds,
        confirmOverwrite: mode === 'full',
        restoreDismissed: Boolean(options?.restoreDismissed),
        checkRateGuard: Boolean(options?.checkRateGuard),
        forceBypassGuard: Boolean(options?.forceBypassGuard),
        targetBookCount: options?.targetBookCount,
        preview: options?.preview,
        resumeJobId: options?.resumeJobId,
      },
      AbortSignal.timeout(10_000),
    ),

  wereadResolveRemoteDeletes: (
    action: 'delete' | 'tag' | 'dismiss',
    options?: { archiveId?: string; forceDeleteProtected?: boolean },
  ) =>
    callReadingSpaceApi<{
      removedCount: number
      taggedCount: number
      sync: WeReadSyncStatus
      overview: ReadingSpaceOverview
    }>('weread.resolveRemoteDeletes', {
      action,
      archiveId: options?.archiveId,
      forceDeleteProtected: Boolean(options?.forceDeleteProtected),
    }),

  translateParagraphs: (paragraphs: string[], signal?: AbortSignal) =>
    callReadingSpaceApi<{ translations: string[]; model: string }>(
      'reader.translateParagraphs',
      { paragraphs },
      signal,
    ),

  listQuickNotes: async () => {
    const res = await callReadingSpaceApi<{
      quickNotes?: QuickNoteRecord[]
      synapsePrompts?: SynapsePromptItem[]
    }>('quicknotes.list')
    return {
      quickNotes: Array.isArray(res?.quickNotes) ? res.quickNotes : [],
      synapsePrompts: Array.isArray(res?.synapsePrompts) ? res.synapsePrompts : [],
    }
  },

  upsertQuickNote: (params: {
    clientNoteId?: string
    kind?: 'note' | 'todo'
    completed?: boolean
    linkedArchiveId?: string
    linkedHighlightId?: string
    dueAt?: number | null
    remindedAt?: number | null
    recurrence?: TodoRecurrenceRule
    priority?: TodoPriorityLevel
    externalTaskId?: string
    externalProjectId?: string
    externalTaskUrl?: string
    title?: string
    content: string
    tags?: string[]
    images?: string[]
  }) => callReadingSpaceApi<{ clientNoteId: string; notePath: string }>('quicknotes.upsert', params),

  toggleTodo: (clientNoteId: string, reminderDueAt?: number) =>
    callReadingSpaceApi<{ item: QuickNoteRecord | null }>('quicknotes.toggleTodo', { clientNoteId, reminderDueAt }),

  deleteQuickNote: (clientNoteId: string) =>
    callReadingSpaceApi<{
      deleted: boolean
      quickNotes: QuickNoteRecord[]
      overview: ReadingSpaceOverview
    }>('quicknotes.delete', { clientNoteId }),

  upsertSynapse: (params: {
    id?: string
    title?: string
    content: string
    sourceTitle?: string
    sourceRef?: string
    selected?: boolean
    pinned?: boolean
    completed?: boolean
    pinnedAt?: number
    completedAt?: number
    tags?: string[]
    images?: string[]
  }) => callReadingSpaceApi<{ item: SynapsePromptItem; synapsePrompts: SynapsePromptItem[] }>('synapse.upsert', params),

  reorderSynapse: (id: string, targetId: string) =>
    callReadingSpaceApi<{ synapsePrompts: SynapsePromptItem[] }>('synapse.reorder', { id, targetId }),

  sortSynapseByTime: (order: 'asc' | 'desc') =>
    callReadingSpaceApi<{ synapsePrompts: SynapsePromptItem[] }>('synapse.sortTime', { order }),

  mergeSynapse: (ids: string[]) =>
    callReadingSpaceApi<{ merged: SynapsePromptItem | null; synapsePrompts: SynapsePromptItem[] }>('synapse.merge', {
      ids,
    }),

  deleteSynapse: (id: string) =>
    callReadingSpaceApi<{ synapsePrompts: SynapsePromptItem[] }>('synapse.delete', { id }),

  batchDeleteSynapse: (ids?: string[]) =>
    callReadingSpaceApi<{ synapsePrompts: SynapsePromptItem[] }>('synapse.batchDelete', { ids }),

  convertSynapseToQuickNote: (ids: string[], kind: 'note' | 'todo', removeSource: boolean) =>
    callReadingSpaceApi<{
      createdNotes: QuickNoteRecord[]
      synapsePrompts: SynapsePromptItem[]
      quickNotes: QuickNoteRecord[]
      overview: ReadingSpaceOverview
    }>('synapse.convertToQuickNote', { ids, kind, removeSource }),

  sendQuickNoteToSynapse: (clientNoteId: string, removeQuickNote = false) =>
    callReadingSpaceApi<{
      item: SynapsePromptItem
      synapsePrompts: SynapsePromptItem[]
      quickNotes: QuickNoteRecord[]
      overview: ReadingSpaceOverview
    }>('quicknotes.sendToSynapse', { clientNoteId, removeQuickNote }),

  listMindMaps: async () => {
    const res = await callReadingSpaceApi<{ mindMaps?: MindMapDoc[] }>('mindmaps.list')
    return { mindMaps: Array.isArray(res?.mindMaps) ? res.mindMaps : [] }
  },

  saveMindMap: (params: {
    id?: string
    title: string
    description?: string
    linkedArchiveId?: string
    connectorMode?: MindConnectorMode
    arrangeMode?: MindArrangeMode
    cardStyle?: MindCardStyle
    groupFrames?: MindGroupFrame[]
    floatingTopics?: MindMapNode[]
    relationships?: MindRelationship[]
    root: MindMapNode
  }) => callReadingSpaceApi<{ mindMap: MindMapDoc; mermaid: string }>('mindmaps.save', params),

  autoGenerateMindMap: (params: {
    archiveId?: string
    title: string
    sourceText?: string
    chapterIndex?: number
    scopeMode?: 'full' | 'chapters' | 'highlights'
    chapterIndices?: number[]
    granularity?: 'concise' | 'detailed'
    autoGroupFrames?: boolean
    targetMindMapId?: string
    targetParentNodeId?: string
    scopeLabel?: string
    modelOverride?: DshModelRoute | null
  }) => callReadingSpaceApi<{ mindMap: MindMapDoc; mermaid: string }>('mindmaps.autoGenerate', params),

  attachHighlightToMindMap: async (highlightId: string, mindMapId?: string, parentNodeId?: string) => {
    const res = await callReadingSpaceApi<{
      mindMap: MindMapDoc
      highlight: OptimizedHighlight
      alreadyAttached?: boolean
      nodeId?: string
    }>('mindmaps.attachHighlight', {
      highlightId,
      mindMapId,
      parentNodeId,
    })
    const fallbackNodeId =
      res.nodeId ||
      findMindNodeInDocByHighlightId(res.mindMap, highlightId) ||
      res.mindMap?.root?.id ||
      'root'
    return {
      mindMap: res.mindMap,
      highlight: res.highlight,
      alreadyAttached: Boolean(res.alreadyAttached),
      nodeId: fallbackNodeId,
    }
  },

  autoAttachHighlightToMindMap: async (params: {
    highlightId: string
    mindMapId?: string
    newMindMapTitle?: string
    groupMode?: 'selected-node' | 'toc-chapter' | 'root'
    writeAction?: 'child' | 'merge'
    targetNodeId?: string
    sectionPath?: string[]
  }) => {
    const res = await callReadingSpaceApi<{
      mindMap: MindMapDoc
      highlight: OptimizedHighlight
      alreadyAttached?: boolean
      merged?: boolean
      nodeId: string
    }>('mindmaps.autoAttachHighlight', params)
    return {
      mindMap: res.mindMap,
      highlight: res.highlight,
      alreadyAttached: Boolean(res.alreadyAttached),
      merged: Boolean(res.merged),
      nodeId: res.nodeId || res.mindMap?.root?.id || 'root',
    }
  },

  lookupTerm: (term: string) => callReadingSpaceApi<LookupResult>('lookup.term', { term }),

  lookupOnlineDictionary: (term: string, source: OnlineDictionarySourceId, signal?: AbortSignal) =>
    callReadingSpaceApi<{ result: OnlineDictionaryResult }>('lookup.onlineDict', { term, source }, signal),

  deleteMindMap: (mindMapId: string) =>
    callReadingSpaceApi<{ deleted: boolean; removedId: string; mindMaps: MindMapDoc[]; overview: ReadingSpaceOverview }>(
      'mindmaps.delete',
      { mindMapId },
    ),

  attachItemToMindMapNode: (params: {
    mindMapId?: string
    newMapTitle?: string
    targetNodeId?: string
    mountAs?: 'child' | 'note' | 'replace'
    text?: string
    note?: string
    imageUrl?: string
    linkedHighlightId?: string
    linkedArchiveId?: string
    branches?: MindMapNode[]
    replacementRoot?: MindMapNode
  }) =>
    callReadingSpaceApi<{ mindMap: MindMapDoc; nodeId: string; previousDoc?: MindMapDoc }>(
      'mindmaps.attachNodeItem',
      params,
    ),

  batchDeleteMindMaps: (ids: string[]) =>
    callReadingSpaceApi<{ removedCount: number; mindMaps: MindMapDoc[]; overview: ReadingSpaceOverview }>(
      'mindmaps.batchDelete',
      { ids },
    ),

  listVisualCharts: async () => {
    const res = await callReadingSpaceApi<{
      visualCharts?: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
    }>('visualCharts.list')
    return {
      visualCharts: Array.isArray(res.visualCharts) ? res.visualCharts : [],
      dismissedVisualWidgetIds: Array.isArray(res.dismissedVisualWidgetIds) ? res.dismissedVisualWidgetIds : [],
    }
  },

  saveVisualChart: (params: {
    id?: string
    title: string
    summary?: string
    kind?: VisualChartKind
    widgetCode: string
    tags?: string[]
    starred?: boolean
    sourceKind?: VisualChartSourceKind
    sessionId?: string
    turn?: number
    linkedArchiveId?: string
    createdAt?: number
  }) =>
    callReadingSpaceApi<{
      chart: VisualChartDoc
      visualCharts: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
      overview: ReadingSpaceOverview
    }>('visualCharts.save', params),

  setVisualChartStarred: (
    chartId: string,
    starred: boolean,
    widget?: {
      title: string
      summary?: string
      kind?: VisualChartKind
      widgetCode: string
      tags?: string[]
      sessionId?: string
      turn?: number
      createdAt?: number
    },
  ) =>
    callReadingSpaceApi<{
      chart: VisualChartDoc | null
      visualCharts: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
      overview: ReadingSpaceOverview
    }>('visualCharts.setStarred', { chartId, starred, widget }),

  syncVisualChartHistoryBatch: (
    items: Array<{
      id: string
      title: string
      summary?: string
      kind?: VisualChartKind
      widgetCode: string
      sessionId?: string
      turn?: number
      createdAt?: number
    }>,
  ) =>
    callReadingSpaceApi<{
      syncedCount: number
      visualCharts: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
    }>('visualCharts.syncHistoryBatch', { items }),

  deleteVisualChart: (chartId: string) =>
    callReadingSpaceApi<{
      deleted: boolean
      removedId: string
      visualCharts: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
      overview: ReadingSpaceOverview
    }>('visualCharts.delete', { chartId }),

  batchDeleteVisualCharts: (ids: string[]) =>
    callReadingSpaceApi<{
      removedCount: number
      visualCharts: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
      overview: ReadingSpaceOverview
    }>('visualCharts.batchDelete', { ids }),

  clearUnstarredVisualCharts: () =>
    callReadingSpaceApi<{
      removedCount: number
      visualCharts: VisualChartDoc[]
      dismissedVisualWidgetIds?: string[]
      overview: ReadingSpaceOverview
    }>('visualCharts.clearUnstarred', {}),

  globalSearch: (query: string, signal?: AbortSignal) =>
    callReadingSpaceApi<GlobalSearchResult>('search.global', { query }, signal),

  exportBackup: () => callReadingSpaceApi<Record<string, unknown>>('data.exportBackup'),

  resolveFullBackupZipDownloadUrl: () => resolvePluginSubUrl('raw/backup-zip'),

  downloadFullLibraryZip: async (): Promise<Blob> => {
    const res = await fetch(resolvePluginSubUrl('raw/backup-zip'), { method: 'GET' })
    if (!res.ok) {
      let msg = translate(getResolvedLocale(), 'chat.api.backupZipDownloadFailed', { status: res.status })
      try {
        const errJson = (await res.json()) as { error?: { message?: string } }
        if (errJson?.error?.message) msg = errJson.error.message
      } catch {
        // ignore non-json body
      }
      throw new Error(msg)
    }
    return res.blob()
  },

  uploadBackupFile: async (file: File | Blob, mode: BackupRestoreMode = 'merge') => {
    const u = new URL(resolvePluginSubUrl('raw/backup-import'))
    u.searchParams.set('mode', mode)
    const res = await fetch(u.href, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
    })
    const json = (await res.json()) as {
      ok?: boolean
      value?: { result: BackupImportResult }
      error?: { message?: string }
    }
    if (!res.ok || !json.ok || !json.value) {
      throw new Error(json?.error?.message || translate(getResolvedLocale(), 'chat.api.backupRestoreFailed', { status: res.status }))
    }
    return json.value.result
  },

  uploadBackupZip: async (file: File | Blob, mode: BackupRestoreMode = 'merge') => {
    const u = new URL(resolvePluginSubUrl('raw/backup-import'))
    u.searchParams.set('mode', mode)
    const res = await fetch(u.href, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
    })
    const json = (await res.json()) as {
      ok?: boolean
      value?: { result: BackupImportResult; overview?: ReadingSpaceOverview }
      error?: { message?: string }
    }
    if (!res.ok || !json.ok || !json.value) {
      throw new Error(json?.error?.message || translate(getResolvedLocale(), 'chat.api.backupRestoreFailed', { status: res.status }))
    }
    return json.value
  },

  importBackupJson: (bundle: Record<string, unknown>, mode: BackupRestoreMode = 'merge') =>
    callReadingSpaceApi<{ result: BackupImportResult; overview: ReadingSpaceOverview }>('data.importBackup', {
      bundle,
      mode,
    }),

  updateConfig: async (patch: {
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
    archiveSortOrder?: 'asc' | 'desc'
    highlightSortBy?: HighlightSortBy
    highlightViewMode?: ArchiveViewMode
    highlightCardLayout?: HighlightCardLayout
    highlightSortOrder?: 'asc' | 'desc'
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
    colorLabels?: ColorLabelsConfig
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
  }) => {
    const raw = await callReadingSpaceApi<{
      config?: Partial<ReadingSpacePluginConfig>
      bridge: BridgeRuntimeStatus
      overview: ReadingSpaceOverview
    }>('config.update', patch)
    return {
      config: normalizePluginConfig(raw.config),
      bridge: raw.bridge,
      overview: raw.overview,
    }
  },

  scanObsidianVaults: () => callReadingSpaceApi<{ vaults: DiscoveredVault[] }>('integrations.scanObsidian'),

  syncObsidianVault: (obsidianVaultPath: string, direction: 'import' | 'export' | 'both') =>
    callReadingSpaceApi<{
      importedHighlights: number
      exportedHighlights: number
      overview: ReadingSpaceOverview
    }>('integrations.syncObsidian', { obsidianVaultPath, direction }),

  purgeObsidianImports: () =>
    callReadingSpaceApi<{
      removedHighlights: number
      removedShards: number
      overview: ReadingSpaceOverview
    }>('integrations.purgeObsidianImports'),

  didaListProjects: (params?: { didaServer?: DidaServerRegion; didaAccessToken?: string }) =>
    callReadingSpaceApi<{ projects: Array<{ id: string; name: string; color?: string }> }>(
      'integrations.didaListProjects',
      params ?? {},
    ),

  didaSyncTodo: (clientNoteId: string) =>
    callReadingSpaceApi<{
      externalTaskId: string
      externalProjectId?: string
      externalTaskUrl: string
      item: QuickNoteRecord | null
    }>('integrations.didaSyncTodo', { clientNoteId }),

  didaPullStatus: () =>
    callReadingSpaceApi<{
      syncedCount: number
      quickNotes: QuickNoteRecord[]
    }>('integrations.didaPullStatus'),

  getEdgeCompanionStatus: (ensure = false) =>
    callReadingSpaceApi<{ status: EdgeCompanionStatus | null }>('tts.edgeCompanionStatus', { ensure }),

  openEdgeCompanion: () =>
    callReadingSpaceApi<{
      opened: boolean
      companionUrl: string
      status: EdgeCompanionStatus
      message: string
    }>('tts.edgeCompanionOpen'),

  speakViaEdgeCompanion: (
    params: { text: string; voice?: string; rate?: number },
    signal?: AbortSignal,
  ) =>
    callReadingSpaceApi<{ spoken: boolean; status: EdgeCompanionStatus }>(
      'tts.edgeCompanionSpeak',
      params,
      signal,
    ),

  stopEdgeCompanion: () => callReadingSpaceApi<{ ok: boolean }>('tts.edgeCompanionStop'),

  getNoteOrganizerEnvStatus: () =>
    callReadingSpaceApi<{ envStatus: NoteOrganizerEnvStatus }>('noteOrganizer.envStatus'),

  getNoteOrganizeBundle: (params: {
    archiveId?: string
    highlightIds?: string[]
    modeId?: string
    runLocalOcr?: boolean
  }) => callReadingSpaceApi<{ bundle: NoteOrganizeBundle }>('noteOrganizer.bundle', params),

  applyNoteOrganization: (payload: NoteOrganizeApplyRequest) =>
    callReadingSpaceApi<{ result: NoteOrganizeApplyResult; overview: ReadingSpaceOverview }>(
      'noteOrganizer.apply',
      payload as unknown as Record<string, unknown>,
    ),

  deleteEssenceDoc: (archiveId: string) =>
    callReadingSpaceApi<{ deleted: boolean; overview: ReadingSpaceOverview }>('noteOrganizer.deleteEssenceDoc', {
      archiveId,
    }),

  applyNoteOrganizerConfigPatch: (patch: NoteOrganizerConfigPatch) =>
    callReadingSpaceApi<{
      config: ReadingSpacePluginConfig
      noteOrganizer: NoteOrganizerSettings
      diffItems: string[]
    }>('noteOrganizer.applyConfigPatch', { patch }),
}
