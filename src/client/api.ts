import type { ChatAction, ChatActionSubmission } from '../core/chat-actions.ts'
import { normalizeChatAliases, normalizeChatIntegration, normalizeChatPrompts } from '../core/chat-shortcuts.ts'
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

export const CLIENT_DEFAULT_COLOR_LABELS: ColorLabelsConfig = {
  yellow: '核心命题',
  green: '关键论据',
  purple: '存疑思辨',
  blue: '概念方法',
  red: '重点警示',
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

export const CLIENT_TTS_CLOUD_PRESETS: readonly ClientTtsCloudPreset[] = [
  {
    id: 'azure',
    label: '微软 Azure 官方神经语音 (晓晓/云希 Edge 原版)',
    defaultEndpoint: 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
    defaultModel: 'azure-neural',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
    recommendedVoices: [
      { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓 · 微软官方温暖女声 (Edge 同款)' },
      { id: 'zh-CN-YunxiNeural', label: '云希 · 微软官方清朗男声 (Edge 同款)' },
      { id: 'zh-CN-YunjianNeural', label: '云健 · 浑厚纪录片男声' },
      { id: 'zh-CN-XiaoyiNeural', label: '晓伊 · 轻快知性女声' },
      { id: 'en-US-JennyNeural', label: 'Jenny · 美式自然女声' },
      { id: 'en-US-AriaNeural', label: 'Aria · 美式叙事女声' },
    ],
    hint: '填入微软 Azure Speech 订阅密钥（含每月免费神经语音额度），获得 100% 稳定无 403 限制的原版 Edge 晓晓/云希语音',
  },
  {
    id: 'openai',
    label: 'OpenAI 兼容接口 (/v1/audio/speech)',
    defaultEndpoint: 'https://api.openai.com/v1/audio/speech',
    defaultModel: 'gpt-4o-mini-tts',
    defaultVoice: 'nova',
    recommendedVoices: [
      { id: 'nova', label: 'Nova · 清亮自然女声' },
      { id: 'alloy', label: 'Alloy · 均衡中性声线' },
      { id: 'shimmer', label: 'Shimmer · 温润柔和女声' },
      { id: 'echo', label: 'Echo · 沉稳男声' },
      { id: 'onyx', label: 'Onyx · 浑厚播音男声' },
    ],
    hint: '支持 OpenAI 官方及所有兼容 /v1/audio/speech 协议的 AI 语音网关或本地推理服务',
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 Qwen-TTS / CosyVoice',
    defaultEndpoint: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    defaultModel: 'qwen-tts',
    defaultVoice: 'Cherry',
    recommendedVoices: [
      { id: 'Cherry', label: 'Cherry · 甜美自然中英双语' },
      { id: 'Serena', label: 'Serena · 知性温柔女声' },
      { id: 'Ethan', label: 'Ethan · 阳光清爽男声' },
      { id: 'Chelsie', label: 'Chelsie · 灵动叙事女声' },
    ],
    hint: '填入阿里云百炼 DashScope API Key (sk-...)，支持 qwen-tts / qwen3-tts-flash 等模型',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow (CosyVoice2)',
    defaultEndpoint: 'https://api.siliconflow.cn/v1/audio/speech',
    defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
    defaultVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    recommendedVoices: [
      { id: 'FunAudioLLM/CosyVoice2-0.5B:anna', label: 'Anna · 沉稳自然女声' },
      { id: 'FunAudioLLM/CosyVoice2-0.5B:bella', label: 'Bella · 温柔灵动女声' },
      { id: 'FunAudioLLM/CosyVoice2-0.5B:alex', label: 'Alex · 清晰磁性男声' },
      { id: 'FunAudioLLM/CosyVoice2-0.5B:claire', label: 'Claire · 舒缓知性女声' },
    ],
    hint: '填入 SiliconFlow API Key，走标准 /v1/audio/speech 音频流',
  },
  {
    id: 'custom',
    label: '自定义 HTTPS / 本地语音网关',
    defaultEndpoint: '',
    defaultModel: 'tts-1',
    defaultVoice: 'alloy',
    recommendedVoices: [],
    hint: '自由配置任意返回 MP3/WAV 二进制流或含 audio_url / base64 JSON 的 HTTP(S) 接口',
  },
] as const

export const CLIENT_DEFAULT_TTS_VOICES: Array<{
  id: string
  name: string
  lang: 'zh' | 'en'
  gender: 'female' | 'male'
}> = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 · 温暖自然女声 (推荐)', lang: 'zh', gender: 'female' },
  { id: 'zh-CN-YunxiNeural', name: '云希 · 清朗沉稳男声', lang: 'zh', gender: 'male' },
  { id: 'zh-CN-YunjianNeural', name: '云健 · 浑厚播音男声', lang: 'zh', gender: 'male' },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊 · 轻快知性女声', lang: 'zh', gender: 'female' },
  { id: 'en-US-JennyNeural', name: 'Jenny · 美式自然女声', lang: 'en', gender: 'female' },
  { id: 'en-US-GuyNeural', name: 'Guy · 美式磁性男声', lang: 'en', gender: 'male' },
]

export const CLIENT_DEFAULT_AI_PROMPTS: AiPromptsConfig = {
  mindMapAutoGenPrompt: `请根据以下《{bookTitle}》{scopeLabel}的内容，生成一个覆盖全面、层级清晰、紧扣原文逻辑结构的中文思维导图。

生成规则：
1) 顺序与原文章节/段落逻辑一致，包含 5 至 9 个一级分支，每个一级分支包含 2 至 5 个二级子节点（必要时可含第三层）。
2) 每个节点的 text 凝练有力（不超过 18 字），note 提供一句高信息密度补充说明或核心证据（不超过 48 字）。
3) 只输出合法 JSON 对象本身，不要输出多余说明文字。

【原文内容】：
{sourceText}`,
  reviewQuizPrompt:
    '请围绕这张旧摘录卡片向我提出 2 个苏格拉底式思考问题，检验我是否真正内化。',
  mindMapCollabPrompt:
    '请审阅我的这张知识导图，指出逻辑盲点或可以用 rs_upsert_mindmap 帮我扩充深化分支。',
  quoteFollowUpPrefix: '追问：',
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

export const CLIENT_DEFAULT_QUICK_TEMPLATES: QuickQueryTemplate[] = [
  {
    id: 'quick-explain',
    label: '快速解释',
    shortLabel: '快解',
    icon: 'lightbulb',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    prompt: `你是一名严谨的中文写作与知识讲解助手。请对【选中文字】做“10 秒快速解释”，输出言简意赅、信息密度高，不要空话。

工作规则：
1) 先判断【选中文字】更像“术语/概念”还是“句子/观点”：若为术语以名词解释为主；若为句子以核心主张与逻辑为主。
2) 严格遵循以下四行 Markdown 列表（缺项写“无”）：
- **总结**：<不超过 30 字的一句话点破>
- **解释**：<2-3 句，给出在当前语境中的直观含义与作用>
- **要点**：<2-3 条关键递进或隐含前提>
- **例子**：<1 个贴合上下文的具象类比或示例>

【书名/来源】{bookTitle} ({location})
【选中文字】
{selectedText}

【邻近上下文】
{context}`,
  },
  {
    id: 'quick-translate',
    label: '快捷翻译',
    shortLabel: '快译',
    icon: 'translate',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    prompt: `你是一个专业的学术与出版级双语翻译助手。请按规则翻译【选中文字】：
1) 英文默认译为地道流畅的中文；中文默认译为自然精准的英文。
2) 若输入是单个英文单词、复合词或短语：仅输出音标 + 1-3 条最贴合当前上下文的中文释义（按常用度排序）。
3) 若输入来自 PDF/EPUB 出现断行连字符或疑似粘连词（如 Massmarket），先自动还原（mass market）再给出准确译文。
4) 直接输出译文结果，不要复述原文，不要输出多余寒暄。

【邻近语境参考】{context}
【选中文字】
{selectedText}`,
  },
  {
    id: 'word-detail',
    label: '单词详解',
    shortLabel: '词典',
    icon: 'dictionary',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    prompt: `请作为深度英汉词典助手，结合上下文解析词汇/短语「{selectedText}」（若为中文概念则给出英文对译术语与学术溯源）：
- **核心释义**：标注词性，按常用度分组列出义项（高亮本句命中的义项）
- **词源与构词**：50 字内说明词根词缀或演变脉络
- **高频搭配**：列出 3-4 个典型短语搭配及简译
- **近反义辨析**：列出 2-3 个近义词并一句话点出微妙差异

【所在原句/上下文】{context}`,
  },
  {
    id: 'syntax-tree',
    label: '句法拆解',
    shortLabel: '句法',
    icon: 'syntax',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    prompt: `请对下面的长难句进行精炼中文直译与句法成分拆解，并使用纵向对齐的 ASCII 树形图呈现主干与修饰链：
1) 先给出一句地道流畅的参考译文。
2) 用代码块输出 ASCII 句法树（使用 ├─、└─、│ 标注【主/谓/宾/定语从句/状语/插入语】及修饰指向）。
3) 提炼 1-2 个值得积累的句式或固定搭配。

【目标句子】
{selectedText}`,
  },
  {
    id: 'knowledge-link',
    label: '全库关联',
    shortLabel: '关联',
    icon: 'puzzle',
    engine: 'dsh-agent',
    builtin: true,
    enabled: true,
    prompt: `请围绕选段“{selectedText}”，结合我知识库中的相关摘录卡片与闪念速记进行交叉印证、对比与批判性延伸。`,
  },
  {
    id: 'card-explain',
    label: '批注解释',
    shortLabel: '批注解释',
    icon: 'messageSquare',
    engine: 'fast-llm',
    builtin: true,
    enabled: true,
    hiddenInCapsule: true,
    prompt: `你是一名深度阅读批注导师。请针对下面这张阅读器页边批注卡的原句给出精炼、有洞察力的解读（用于直接保存为卡片 AI 批注）：
- **核心论点**：用一句话提炼该标注句的关键命题或隐含前提
- **深度阐释**：结合书籍语境补充机制解释、反例边界或实践启示（2-3 句，直接输出干货）

【所属文献】《{bookTitle}》({location})
【标注原句】
{selectedText}`,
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
                t.id === 'quick-translate' && t.shortLabel === '翻译'
                  ? '快译'
                  : t.id === 'knowledge-link' && t.shortLabel === '关联(Agent)'
                    ? '关联'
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
          : CLIENT_DEFAULT_AI_PROMPTS.quoteFollowUpPrefix ?? '追问：',
    },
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
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  return readingSpaceApiValue<T>(res, method)
}

async function readingSpaceApiValue<T>(res: Response, method: string): Promise<T> {
  const json = (await res.json()) as {
    ok?: boolean
    value?: T
    error?: { code?: string; message?: string }
  }
  if (!res.ok || !json.ok) {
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
    throw new Error('新版流式查询服务已安装就绪，请重启一次 DeepSeek Harness 以激活后端路由')
  }
  if (!res.ok || !res.body) {
    throw new Error(`流式查询请求失败 (HTTP ${res.status})`)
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
          handlers.onError?.(String(parsed.message || '查询异常'))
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
    }>('documents.read', { target, ...(options ?? {}) }, signal)

    const notePath = String(raw?.notePath || target)
    return {
      archive: raw?.archive,
      notePath,
      title: String(raw?.title || raw?.archive?.title || notePath.split('/').pop() || '未命名文献'),
      itemType: inferItemTypeFromPath(notePath, raw?.itemType ?? raw?.archive?.itemType),
      content: typeof raw?.content === 'string' ? raw.content : '',
      fileSize: typeof raw?.fileSize === 'number' ? raw.fileSize : 0,
      epubSummary: raw?.epubSummary,
      updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
      highlights: Array.isArray(raw?.highlights) ? raw.highlights : [],
      lookupMarks: Array.isArray(raw?.lookupMarks) ? raw.lookupMarks : [],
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
    mastery?: VocabMasteryLevel
    attachFusionToHighlight?: boolean
  }) => callReadingSpaceApi<{ mark: LookupMarkRecord; marks: LookupMarkRecord[] }>('lookupMarks.upsert', params),

  reviewLookupMark: (id: string, mastery: VocabMasteryLevel) =>
    callReadingSpaceApi<{ mark: LookupMarkRecord | null; marks: LookupMarkRecord[] }>('lookupMarks.review', {
      id,
      mastery,
    }),

  deleteLookupMark: (id: string, filePath?: string) =>
    callReadingSpaceApi<{ marks: LookupMarkRecord[] }>('lookupMarks.delete', { id, filePath }),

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
      let msg = `完整知识库打包下载失败 (HTTP ${res.status})`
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
      throw new Error(json?.error?.message || `备份恢复请求失败 (HTTP ${res.status})`)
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
      throw new Error(json?.error?.message || `备份恢复请求失败 (HTTP ${res.status})`)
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
}
