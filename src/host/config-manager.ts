import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { normalizeChatAliases, normalizeChatIntegration, normalizeChatPrompts } from '../core/chat-shortcuts.ts'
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
  type MindCardStyle,
  type MiniDockChatCorner,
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

export const DEFAULT_QUICK_QUERY_TEMPLATES: QuickQueryTemplate[] = [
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
    icon: 'globe',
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
    icon: 'reader',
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
    prompt: `请先调用 rs_search_knowledge 工具检索我 ReadingSpace 知识库中与以下选段相关的历史高亮卡片、闪念速记或思维导图节点（必要时也可调用 rs_read_document 查看本书《{bookTitle}》上下文），然后给出：
1) **跨书/跨卡片呼应**：这段话与我过去积累的哪些观点形成印证、补充或张力冲突？
2) **延伸追问**：提出 1-2 个值得进一步探究或加入思维导图的核心问题。

【当前来源】《{bookTitle}》({location})
【选中原句】
{selectedText}
【上下文】
{context}`,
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

export const DEFAULT_AI_PROMPTS: AiPromptsConfig = {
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
    this.configFilePath =
      process.env.NODE_TEST_CONTEXT !== undefined &&
      !process.env.DSH_HOME?.trim() &&
      explicitLib !== '' &&
      explicitLib !== resolve(this.defaultSpacePath)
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

  getStandaloneLibraryError(): string | undefined {
    try {
      this.getStandaloneStore().getLibraryPath()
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
    if (!this.isStandaloneMode() || !this.getStandaloneLibraryError()) await this.activeStore.initialize()
    return this.getConfig()
  }

  async update(patch: {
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
            t.id === 'quick-translate' && rawShort === '翻译'
              ? '快译'
              : t.id === 'knowledge-link' && rawShort === '关联(Agent)'
                ? '关联'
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
            : cur.quoteFollowUpPrefix ?? '追问：',
      }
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
