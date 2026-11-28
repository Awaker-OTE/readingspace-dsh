/**
 * Unified ReadingSpace UI Store (v0.3.1 Flagship):
 * - Zero Dual-Window Overlap
 * - Top-Row Horizontal Collapsible Mini-Windows (`FloatingMiniDock` + symmetric Role Swap)
 * - DSH Configured AI Model Pool & Prompt Configuration State
 * - Verified Edge Neural Speech + Multi-Cloud AI TTS + Honest Local Fallback Indicator
 */
import type {
  AiPromptsConfig,
  BuiltinHighlightColor,
  ButtonDisplayMode,
  ColorLabelsConfig,
  DshConfiguredModelOption,
  DshModelRoute,
  EdgeCompanionStatus,
  HighlightAnchorMeta,
  HighlightPaletteItem,
  IconStyle,
  MindCardStyle,
  MiniDockPanelId,
  QuickNoteRecord,
  QuickQueryEngineMode,
  QuickQueryTemplate,
  ReaderFontFamily,
  ReaderPageWidth,
  ReaderPagingMode,
  ReaderPaperTone,
  ReaderTypographyPrefs,
  ReadingGoalsConfig,
  RsColorMode,
  RsThemeId,
  SpaceId,
  ToolbarId,
  TtsEngineConfig,
} from '../core/types.ts'
import {
  CLIENT_DEFAULT_AI_PROMPTS,
  CLIENT_DEFAULT_COLOR_LABELS,
  CLIENT_DEFAULT_NAV_TAB_ORDER,
  CLIENT_DEFAULT_QUICK_TEMPLATES,
  CLIENT_DEFAULT_TTS_CONFIG,
  CLIENT_DEFAULT_TTS_VOICES,
  fetchSynthesizedTtsBlob,
  normalizeClientHiddenNavTabs,
  normalizeClientNavTabOrder,
  rsApi,
} from './api.ts'
import {
  DEFAULT_HIGHLIGHT_PALETTE,
  setRuntimeColorLabels,
  setRuntimeHighlightPalette,
} from './spaces/shared-styles.ts'

export type PresentationMode = 'workspace' | 'companion'

const ICON_STYLE_STORAGE_KEY = 'dsh-readingspace:icon-style:v1'
const BTN_DISPLAY_STORAGE_KEY = 'dsh-readingspace:btn-display:v1'
const COLOR_LABELS_STORAGE_KEY = 'dsh-readingspace:color-labels:v1'
const PALETTE_STORAGE_KEY = 'dsh-readingspace:highlight-palette:v1'
const THEME_STORAGE_KEY = 'dsh-readingspace:theme:v1'
const COLOR_MODE_STORAGE_KEY = 'dsh-readingspace:color-mode:v1'
const NAV_ORDER_STORAGE_KEY = 'dsh-readingspace:nav-order:v1'
const NAV_HIDDEN_STORAGE_KEY = 'dsh-readingspace:nav-hidden:v1'
const TOOLBAR_HIDDEN_STORAGE_KEY = 'dsh-readingspace:toolbar-hidden:v1'
const MIND_CARD_STYLE_STORAGE_KEY = 'dsh-readingspace:mind-card-style:v1'
const READER_PREFS_STORAGE_KEY = 'dsh-readingspace:reader-prefs:v1'
const READING_GOALS_STORAGE_KEY = 'dsh-readingspace:reading-goals:v1'
const POMODORO_TODAY_STORAGE_KEY = 'dsh-readingspace:pomodoro-today:v1'

export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak'

export interface PomodoroRuntimeState {
  phase: PomodoroPhase
  secondsLeft: number
  totalSeconds: number
  running: boolean
  completedToday: number
}

export const DEFAULT_READER_TYPOGRAPHY_PREFS: ReaderTypographyPrefs = {
  fontSize: 16,
  lineHeight: 1.85,
  pageWidth: 'standard',
  fontFamily: 'default',
  paperTone: 'theme',
  pagingMode: 'scroll',
  fusionCardEnabled: true,
}

export const DEFAULT_READING_GOALS: ReadingGoalsConfig = {
  dailyMinutesTarget: 30,
  dailyHighlightsTarget: 3,
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
}

function getLocalTodayKey(): string {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function readCachedReaderPrefs(): ReaderTypographyPrefs {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(READER_PREFS_STORAGE_KEY)
      if (raw) {
        const p = JSON.parse(raw) as Partial<ReaderTypographyPrefs>
        const fontSize =
          typeof p.fontSize === 'number' && p.fontSize >= 12 && p.fontSize <= 28 ? p.fontSize : 16
        const lineHeight =
          typeof p.lineHeight === 'number' && p.lineHeight >= 1.3 && p.lineHeight <= 2.4
            ? p.lineHeight
            : 1.85
        const pageWidth: ReaderPageWidth =
          p.pageWidth === 'narrow' || p.pageWidth === 'wide' || p.pageWidth === 'full'
            ? p.pageWidth
            : 'standard'
        const fontFamily: ReaderFontFamily =
          p.fontFamily === 'serif' || p.fontFamily === 'kai' || p.fontFamily === 'sans'
            ? p.fontFamily
            : 'default'
        const paperTone: ReaderPaperTone =
          p.paperTone === 'pure' ||
          p.paperTone === 'sepia' ||
          p.paperTone === 'green' ||
          p.paperTone === 'gray' ||
          p.paperTone === 'night'
            ? p.paperTone
            : 'theme'
        const pagingMode: ReaderPagingMode = p.pagingMode === 'columns' ? 'columns' : 'scroll'
        return {
          fontSize,
          lineHeight,
          pageWidth,
          fontFamily,
          paperTone,
          pagingMode,
          fusionCardEnabled: p.fusionCardEnabled !== false,
        }
      }
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_READER_TYPOGRAPHY_PREFS }
}

function readCachedReadingGoals(): ReadingGoalsConfig {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(READING_GOALS_STORAGE_KEY)
      if (raw) {
        const p = JSON.parse(raw) as Partial<ReadingGoalsConfig>
        return {
          dailyMinutesTarget: Math.max(5, Math.min(360, Number(p.dailyMinutesTarget) || 30)),
          dailyHighlightsTarget: Math.max(1, Math.min(50, Number(p.dailyHighlightsTarget) || 3)),
          focusMinutes: Math.max(5, Math.min(120, Number(p.focusMinutes) || 25)),
          shortBreakMinutes: Math.max(1, Math.min(45, Number(p.shortBreakMinutes) || 5)),
          longBreakMinutes: Math.max(5, Math.min(60, Number(p.longBreakMinutes) || 15)),
        }
      }
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_READING_GOALS }
}

function readCachedCompletedPomodorosToday(): number {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(POMODORO_TODAY_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as { date?: string; count?: number }
        if (parsed.date === getLocalTodayKey() && typeof parsed.count === 'number') {
          return Math.max(0, parsed.count)
        }
      }
    }
  } catch {
    /* ignore */
  }
  return 0
}

function readCachedNavOrder(): SpaceId[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(NAV_ORDER_STORAGE_KEY)
      if (raw) return normalizeClientNavTabOrder(JSON.parse(raw))
    }
  } catch {
    /* ignore */
  }
  return [...CLIENT_DEFAULT_NAV_TAB_ORDER]
}

function readCachedHiddenNavTabs(): SpaceId[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(NAV_HIDDEN_STORAGE_KEY)
      if (raw) return normalizeClientHiddenNavTabs(JSON.parse(raw))
    }
  } catch {
    /* ignore */
  }
  return []
}

function readCachedToolbarHidden(): Partial<Record<ToolbarId, string[]>> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TOOLBAR_HIDDEN_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') return parsed as Partial<Record<ToolbarId, string[]>>
      }
    }
  } catch {
    /* ignore */
  }
  return {}
}

function readCachedMindCardStyle(): MindCardStyle {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(MIND_CARD_STYLE_STORAGE_KEY)
      if (
        v === 'classic' ||
        v === 'minimal-underline' ||
        v === 'filled-pill' ||
        v === 'crisp-outline' ||
        v === 'compact'
      ) {
        return v
      }
    }
  } catch {
    /* ignore */
  }
  return 'classic'
}

function readCachedIconStyle(): IconStyle {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(ICON_STYLE_STORAGE_KEY)
      if (v === 'emoji' || v === 'lucide') return v
    }
  } catch {
    /* ignore */
  }
  return 'lucide'
}

function readCachedButtonDisplayMode(): ButtonDisplayMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(BTN_DISPLAY_STORAGE_KEY)
      if (v === 'both' || v === 'icon' || v === 'text') return v
    }
  } catch {
    /* ignore */
  }
  return 'both'
}

function readCachedColorLabels(): ColorLabelsConfig {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(COLOR_LABELS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ColorLabelsConfig>
        const merged: ColorLabelsConfig = {
          yellow: parsed.yellow?.trim() || CLIENT_DEFAULT_COLOR_LABELS.yellow,
          green: parsed.green?.trim() || CLIENT_DEFAULT_COLOR_LABELS.green,
          purple: parsed.purple?.trim() || CLIENT_DEFAULT_COLOR_LABELS.purple,
          blue: parsed.blue?.trim() || CLIENT_DEFAULT_COLOR_LABELS.blue,
          red: parsed.red?.trim() || CLIENT_DEFAULT_COLOR_LABELS.red,
        }
        setRuntimeColorLabels(merged)
        return merged
      }
    }
  } catch {
    /* ignore */
  }
  setRuntimeColorLabels(CLIENT_DEFAULT_COLOR_LABELS)
  return { ...CLIENT_DEFAULT_COLOR_LABELS }
}

function readCachedHighlightPalette(fallbackLabels: ColorLabelsConfig): HighlightPaletteItem[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PALETTE_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as HighlightPaletteItem[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          return setRuntimeHighlightPalette(parsed, fallbackLabels)
        }
      }
    }
  } catch {
    /* ignore */
  }
  return setRuntimeHighlightPalette(DEFAULT_HIGHLIGHT_PALETTE, fallbackLabels)
}

function readCachedTheme(): RsThemeId {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(THEME_STORAGE_KEY)
      if (v === 'editorial-ink' || v === 'linear-slate' || v === 'warm-craft' || v === 'violet-ink') {
        return v
      }
    }
  } catch {
    /* ignore */
  }
  return 'editorial-ink'
}

function readCachedColorMode(): RsColorMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(COLOR_MODE_STORAGE_KEY)
      if (v === 'auto' || v === 'light' || v === 'dark') return v
    }
  } catch {
    /* ignore */
  }
  return 'auto'
}

export interface AudioTrack {
  id: string
  title: string
  sourceTitle?: string
  archiveId?: string
  text: string
  sentences?: string[]
  /** Optional transient TTS config override for instant voice preview in Settings before Save */
  ttsConfigOverride?: Partial<TtsEngineConfig>
}

export interface MiniPanelSlotState {
  open: boolean
  collapsed: boolean
  pinned: boolean
}

export interface QuickQueryLaunchContext {
  requestSeq: number
  selectedText: string
  context?: string
  bookTitle?: string
  location?: string
  archiveId?: string
  filePath?: string
  sourceUrl?: string
  sourceKind?: 'native' | 'dsh'
  meta?: HighlightAnchorMeta
  templateId?: string
  preferredEngine?: QuickQueryEngineMode
}

export function splitTextIntoReadableSentences(rawText: string): string[] {
  const cleaned = rawText
    .replace(/```[\s\S]*?```/g, ' （代码片段已略过） ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!cleaned) return []
  const rawParts = cleaned.split(/(?<=[。！？；.!?;])\s*/)
  const sentences: string[] = []
  let acc = ''
  for (const part of rawParts) {
    const p = part.trim()
    if (!p) continue
    if ((acc + ' ' + p).trim().length <= 160) {
      acc = acc ? `${acc} ${p}` : p
    } else {
      if (acc) sentences.push(acc)
      if (p.length > 220) {
        for (let i = 0; i < p.length; i += 180) {
          sentences.push(p.slice(i, i + 180))
        }
        acc = ''
      } else {
        acc = p
      }
    }
  }
  if (acc) sentences.push(acc)
  return sentences
}

export interface ReadingSpaceUiState {
  presentation: PresentationMode
  theme: RsThemeId
  colorMode: RsColorMode
  iconStyle: IconStyle
  buttonDisplayMode: ButtonDisplayMode
  navTabOrder: SpaceId[]
  hiddenNavTabs: SpaceId[]
  toolbarHiddenItems: Partial<Record<ToolbarId, string[]>>
  defaultMindCardStyle: MindCardStyle
  colorLabels: ColorLabelsConfig
  highlightPalette: HighlightPaletteItem[]
  activeSpace: SpaceId

  readerTarget: string | null
  readerFocusQuote: string | null
  readerPrefs: ReaderTypographyPrefs

  readingGoals: ReadingGoalsConfig
  pomodoro: PomodoroRuntimeState

  selectedMindMapId: string | null
  focusedMindNodeId: string | null

  highlightArchiveFilter: string | null
  archiveQuickModal: 'none' | 'url' | 'create' | 'weread'

  miniPanels: Record<MiniDockPanelId, MiniPanelSlotState>
  miniDockOrder: MiniDockPanelId[]

  quickQuery: QuickQueryLaunchContext | null
  quickTemplates: QuickQueryTemplate[]

  // DSH Configured AI Models & Global Prompts (4 Independent Routes)
  dshModels: DshConfiguredModelOption[]
  dshDefaultRoute: DshModelRoute | null
  quickExplainModelOverride: DshModelRoute | null
  quickTranslateModelOverride: DshModelRoute | null
  quickQueryModelOverride: DshModelRoute | null
  mindMapModelOverride: DshModelRoute | null
  aiPrompts: AiPromptsConfig

  // Generic Todo Reminders & Opt-in Connector Status
  didaEnabled: boolean
  didaAutoSync: boolean
  didaSyncUpdates: boolean
  didaSyncDelete: boolean
  dueReminderTodo: QuickNoteRecord | null

  multiTurnClipSessionId: string | null

  totalHighlightsBadge: number
  synapseStagingBadge: number
  refreshTick: number
  toastMessage: string | null

  // Global Neural & Cloud Audio Player State + Microsoft Edge Voice Companion Status
  ttsConfig: TtsEngineConfig
  ttsVoices: Array<{ id: string; name: string; lang: 'zh' | 'en'; gender: 'female' | 'male'; natural?: boolean }>
  edgeCompanion: EdgeCompanionStatus | null
  audioQueue: AudioTrack[]
  currentTrackIndex: number
  isPlaying: boolean
  isLoadingAudio: boolean
  /** True when online TTS routed to high-quality browser/system speechSynthesis */
  ttsFallbackActive: boolean
  speechRate: number
  currentSentenceIndex: number
  activeSpokenSentence: string | null
}

const DEFAULT_MINI_PANELS: Record<MiniDockPanelId, MiniPanelSlotState> = {
  query: { open: false, collapsed: false, pinned: false },
  mind: { open: false, collapsed: false, pinned: false },
  reader: { open: false, collapsed: false, pinned: false },
  synapse: { open: false, collapsed: false, pinned: false },
  audio: { open: false, collapsed: false, pinned: false },
}

export class ReadingSpaceUiStore {
  private state: ReadingSpaceUiState = {
    presentation: 'workspace',
    theme: readCachedTheme(),
    colorMode: readCachedColorMode(),
    iconStyle: readCachedIconStyle(),
    buttonDisplayMode: readCachedButtonDisplayMode(),
    navTabOrder: readCachedNavOrder(),
    hiddenNavTabs: readCachedHiddenNavTabs(),
    toolbarHiddenItems: readCachedToolbarHidden(),
    defaultMindCardStyle: readCachedMindCardStyle(),
    colorLabels: readCachedColorLabels(),
    highlightPalette: readCachedHighlightPalette(readCachedColorLabels()),
    activeSpace: 'home',
    readerTarget: 'arc-smart-reading',
    readerFocusQuote: null,
    readerPrefs: readCachedReaderPrefs(),
    readingGoals: readCachedReadingGoals(),
    pomodoro: (() => {
      const goals = readCachedReadingGoals()
      const secs = goals.focusMinutes * 60
      return {
        phase: 'focus' as PomodoroPhase,
        secondsLeft: secs,
        totalSeconds: secs,
        running: false,
        completedToday: readCachedCompletedPomodorosToday(),
      }
    })(),
    selectedMindMapId: null,
    focusedMindNodeId: null,
    highlightArchiveFilter: null,
    archiveQuickModal: 'none',
    miniPanels: structuredClone(DEFAULT_MINI_PANELS),
    miniDockOrder: ['reader', 'mind', 'query', 'synapse', 'audio'],
    quickQuery: null,
    quickTemplates: CLIENT_DEFAULT_QUICK_TEMPLATES.map((t) => ({ ...t })),
    dshModels: [],
    dshDefaultRoute: null,
    quickExplainModelOverride: null,
    quickTranslateModelOverride: null,
    quickQueryModelOverride: null,
    mindMapModelOverride: null,
    aiPrompts: { ...CLIENT_DEFAULT_AI_PROMPTS },
    didaEnabled: false,
    didaAutoSync: false,
    didaSyncUpdates: true,
    didaSyncDelete: false,
    dueReminderTodo: null,
    multiTurnClipSessionId: null,
    totalHighlightsBadge: 0,
    synapseStagingBadge: 0,
    refreshTick: 0,
    toastMessage: null,
    ttsConfig: { ...CLIENT_DEFAULT_TTS_CONFIG },
    ttsVoices: CLIENT_DEFAULT_TTS_VOICES.map((v) => ({ ...v })),
    edgeCompanion: null,
    audioQueue: [],
    currentTrackIndex: 0,
    isPlaying: false,
    isLoadingAudio: false,
    ttsFallbackActive: false,
    speechRate: 1.0,
    currentSentenceIndex: 0,
    activeSpokenSentence: null,
  }

  private toastTimer: ReturnType<typeof setTimeout> | null = null
  private pomodoroInterval: ReturnType<typeof setInterval> | null = null
  private readonly listeners = new Set<() => void>()

  private htmlAudio: HTMLAudioElement | null = null
  private audioAbort: AbortController | null = null
  private playbackToken = 0
  private readonly prefetchedBlobs = new Map<string, Promise<string>>()
  private onJumpToDshSessionHandler: ((sessionId: string, turn?: number) => void) | null = null

  getSnapshot = (): ReadingSpaceUiState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(patch: Partial<ReadingSpaceUiState>): void {
    this.state = { ...this.state, ...patch }
    for (const fn of this.listeners) {
      try {
        fn()
      } catch {
        /* ignore */
      }
    }
  }

  registerJumpToDshSessionHandler(fn: (sessionId: string, turn?: number) => void): void {
    this.onJumpToDshSessionHandler = fn
  }

  jumpToDshSession = (sessionId: string, turn?: number): void => {
    if (this.onJumpToDshSessionHandler) {
      this.onJumpToDshSessionHandler(sessionId, turn)
    } else {
      this.showToast(`请切回左侧会话列表查看会话 ${sessionId.slice(0, 8)}`)
    }
  }

  setActiveSpace = (activeSpace: SpaceId): void => {
    this.emit({ activeSpace })
  }

  openSpace = (space: SpaceId, mode?: PresentationMode): void => {
    this.emit({
      activeSpace: space,
      ...(mode ? { presentation: mode } : {}),
    })
  }

  setPresentation = (presentation: PresentationMode): void => {
    this.emit({ presentation })
  }

  togglePresentation = (): void => {
    this.emit({
      presentation: this.state.presentation === 'workspace' ? 'companion' : 'workspace',
    })
  }

  setTheme = (theme: RsThemeId): void => {
    const valid: RsThemeId =
      theme === 'linear-slate' || theme === 'warm-craft' || theme === 'violet-ink'
        ? theme
        : 'editorial-ink'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.theme !== valid) this.emit({ theme: valid })
  }

  setColorMode = (colorMode: RsColorMode): void => {
    const valid: RsColorMode = colorMode === 'light' || colorMode === 'dark' ? colorMode : 'auto'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(COLOR_MODE_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.colorMode !== valid) this.emit({ colorMode: valid })
  }

  setIconStyle = (iconStyle: IconStyle): void => {
    const normalized: IconStyle = iconStyle === 'emoji' ? 'emoji' : 'lucide'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ICON_STYLE_STORAGE_KEY, normalized)
    } catch {
      /* ignore */
    }
    if (this.state.iconStyle !== normalized) this.emit({ iconStyle: normalized })
  }

  setButtonDisplayMode = (mode: ButtonDisplayMode): void => {
    const valid: ButtonDisplayMode = mode === 'icon' || mode === 'text' ? mode : 'both'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(BTN_DISPLAY_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.buttonDisplayMode !== valid) this.emit({ buttonDisplayMode: valid })
  }

  setNavTabsConfig = (
    navTabOrder: SpaceId[],
    hiddenNavTabs: SpaceId[],
    persist = true,
  ): void => {
    const normalizedOrder = normalizeClientNavTabOrder(navTabOrder)
    const normalizedHidden = normalizeClientHiddenNavTabs(hiddenNavTabs)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(NAV_ORDER_STORAGE_KEY, JSON.stringify(normalizedOrder))
        localStorage.setItem(NAV_HIDDEN_STORAGE_KEY, JSON.stringify(normalizedHidden))
      }
    } catch {
      /* ignore */
    }
    const nextActive = normalizedHidden.includes(this.state.activeSpace)
      ? normalizedOrder.find((s) => !normalizedHidden.includes(s)) ?? 'settings'
      : this.state.activeSpace
    this.emit({
      navTabOrder: normalizedOrder,
      hiddenNavTabs: normalizedHidden,
      activeSpace: nextActive,
    })
    if (persist) {
      void rsApi.updateConfig({
        navTabOrder: normalizedOrder,
        hiddenNavTabs: normalizedHidden,
      }).catch(() => {})
    }
  }

  toggleToolbarItem = (toolbarId: ToolbarId, itemKey: string): void => {
    const curMap = { ...(this.state.toolbarHiddenItems ?? {}) }
    const curList = Array.isArray(curMap[toolbarId]) ? [...curMap[toolbarId]] : []
    const idx = curList.indexOf(itemKey)
    if (idx >= 0) curList.splice(idx, 1)
    else curList.push(itemKey)
    if (curList.length > 0) curMap[toolbarId] = curList
    else delete curMap[toolbarId]
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TOOLBAR_HIDDEN_STORAGE_KEY, JSON.stringify(curMap))
      }
    } catch {
      /* ignore */
    }
    this.emit({ toolbarHiddenItems: curMap })
    void rsApi.updateConfig({ toolbarHiddenItems: curMap }).catch(() => {})
  }

  resetToolbarItems = (toolbarId: ToolbarId): void => {
    const curMap = { ...(this.state.toolbarHiddenItems ?? {}) }
    if (!curMap[toolbarId]) return
    delete curMap[toolbarId]
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TOOLBAR_HIDDEN_STORAGE_KEY, JSON.stringify(curMap))
      }
    } catch {
      /* ignore */
    }
    this.emit({ toolbarHiddenItems: curMap })
    void rsApi.updateConfig({ toolbarHiddenItems: curMap }).catch(() => {})
  }

  setDefaultMindCardStyle = (style: MindCardStyle, persist = true): void => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MIND_CARD_STYLE_STORAGE_KEY, style)
      }
    } catch {
      /* ignore */
    }
    this.emit({ defaultMindCardStyle: style })
    if (persist) {
      void rsApi.updateConfig({ defaultMindCardStyle: style }).catch(() => {})
    }
  }

  setDidaQuickFlags = (patch: {
    didaAutoSync?: boolean
    didaSyncUpdates?: boolean
    didaSyncDelete?: boolean
  }): void => {
    this.emit({
      ...(patch.didaAutoSync !== undefined ? { didaAutoSync: patch.didaAutoSync } : {}),
      ...(patch.didaSyncUpdates !== undefined ? { didaSyncUpdates: patch.didaSyncUpdates } : {}),
      ...(patch.didaSyncDelete !== undefined ? { didaSyncDelete: patch.didaSyncDelete } : {}),
    })
    void rsApi.updateConfig({ integrations: patch as never }).catch(() => {})
  }

  setColorLabels = (labels: ColorLabelsConfig): void => {
    const merged: ColorLabelsConfig = {
      yellow: labels?.yellow?.trim() || CLIENT_DEFAULT_COLOR_LABELS.yellow,
      green: labels?.green?.trim() || CLIENT_DEFAULT_COLOR_LABELS.green,
      purple: labels?.purple?.trim() || CLIENT_DEFAULT_COLOR_LABELS.purple,
      blue: labels?.blue?.trim() || CLIENT_DEFAULT_COLOR_LABELS.blue,
      red: labels?.red?.trim() || CLIENT_DEFAULT_COLOR_LABELS.red,
    }
    setRuntimeColorLabels(merged)
    const syncedPalette = setRuntimeHighlightPalette(
      this.state.highlightPalette.map((item) =>
        item.id in merged ? { ...item, label: merged[item.id as BuiltinHighlightColor] } : item,
      ),
      merged,
    )
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(COLOR_LABELS_STORAGE_KEY, JSON.stringify(merged))
        localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(syncedPalette))
      }
    } catch {
      /* ignore */
    }
    this.emit({ colorLabels: merged, highlightPalette: syncedPalette })
  }

  setHighlightPalette = (palette?: HighlightPaletteItem[] | null): void => {
    if (!Array.isArray(palette) || palette.length === 0) return
    const normalized = setRuntimeHighlightPalette(palette, this.state.colorLabels)
    const nextLabels: ColorLabelsConfig = { ...this.state.colorLabels }
    for (const item of normalized) {
      if (item.id in nextLabels) {
        nextLabels[item.id as BuiltinHighlightColor] = item.label
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(normalized))
        localStorage.setItem(COLOR_LABELS_STORAGE_KEY, JSON.stringify(nextLabels))
      }
    } catch {
      /* ignore */
    }
    this.emit({ highlightPalette: normalized, colorLabels: nextLabels })
  }

  setEdgeCompanionStatus = (status: EdgeCompanionStatus | null): void => {
    this.emit({
      edgeCompanion: status,
      ...(status?.voices?.length ? { ttsVoices: status.voices } : {}),
    })
  }

  refreshEdgeCompanionStatus = async (ensure = false): Promise<EdgeCompanionStatus | null> => {
    try {
      const res = await rsApi.getEdgeCompanionStatus(ensure)
      this.setEdgeCompanionStatus(res.status)
      return res.status
    } catch {
      return null
    }
  }

  openEdgeCompanionInBrowser = async (): Promise<EdgeCompanionStatus | null> => {
    try {
      const res = await rsApi.openEdgeCompanion()
      this.setEdgeCompanionStatus(res.status)
      this.showToast(res.message)
      return res.status
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : String(err))
      return null
    }
  }

  setDueReminderTodo = (todo: QuickNoteRecord | null): void => {
    this.emit({ dueReminderTodo: todo })
  }

  syncRuntimeConfig = (
    tts?: Partial<TtsEngineConfig> | null,
    ttsRate?: number | null,
    quickTemplates?: QuickQueryTemplate[] | null,
    ttsVoices?: Array<{ id: string; name: string; lang: 'zh' | 'en'; gender: 'female' | 'male' }> | null,
    extras?: {
      dshModels?: DshConfiguredModelOption[]
      dshDefaultRoute?: DshModelRoute | null
      quickExplainModelOverride?: DshModelRoute | null
      quickTranslateModelOverride?: DshModelRoute | null
      quickQueryModelOverride?: DshModelRoute | null
      mindMapModelOverride?: DshModelRoute | null
      aiPrompts?: Partial<AiPromptsConfig> | null
      didaEnabled?: boolean
      didaAutoSync?: boolean
      didaSyncUpdates?: boolean
      didaSyncDelete?: boolean
      navTabOrder?: SpaceId[]
      hiddenNavTabs?: SpaceId[]
      toolbarHiddenItems?: Partial<Record<ToolbarId, string[]>>
      defaultMindCardStyle?: MindCardStyle
    },
  ): void => {
    const mergedTts: TtsEngineConfig = {
      ...(this.state.ttsConfig ?? CLIENT_DEFAULT_TTS_CONFIG),
      ...(tts && typeof tts === 'object' ? tts : {}),
    }
    if (mergedTts.provider !== 'edge' && mergedTts.provider !== 'https' && mergedTts.provider !== 'browser') {
      mergedTts.provider = 'edge'
    }
    this.emit({
      ttsConfig: mergedTts,
      speechRate:
        typeof ttsRate === 'number' && Number.isFinite(ttsRate) ? ttsRate : this.state.speechRate ?? 1.0,
      quickTemplates:
        Array.isArray(quickTemplates) && quickTemplates.length > 0
          ? quickTemplates
          : this.state.quickTemplates?.length
            ? this.state.quickTemplates
            : CLIENT_DEFAULT_QUICK_TEMPLATES.map((t) => ({ ...t })),
      ...(Array.isArray(ttsVoices) && ttsVoices.length > 0 ? { ttsVoices } : {}),
      ...(extras?.dshModels ? { dshModels: extras.dshModels } : {}),
      ...(extras?.dshDefaultRoute !== undefined ? { dshDefaultRoute: extras.dshDefaultRoute } : {}),
      ...(extras?.quickExplainModelOverride !== undefined
        ? { quickExplainModelOverride: extras.quickExplainModelOverride }
        : {}),
      ...(extras?.quickTranslateModelOverride !== undefined
        ? { quickTranslateModelOverride: extras.quickTranslateModelOverride }
        : {}),
      ...(extras?.quickQueryModelOverride !== undefined
        ? { quickQueryModelOverride: extras.quickQueryModelOverride }
        : {}),
      ...(extras?.mindMapModelOverride !== undefined
        ? { mindMapModelOverride: extras.mindMapModelOverride }
        : {}),
      ...(extras?.aiPrompts
        ? { aiPrompts: { ...this.state.aiPrompts, ...extras.aiPrompts } }
        : {}),
      ...(extras?.didaEnabled !== undefined ? { didaEnabled: extras.didaEnabled } : {}),
      ...(extras?.didaAutoSync !== undefined ? { didaAutoSync: extras.didaAutoSync } : {}),
      ...(extras?.didaSyncUpdates !== undefined ? { didaSyncUpdates: extras.didaSyncUpdates } : {}),
      ...(extras?.didaSyncDelete !== undefined ? { didaSyncDelete: extras.didaSyncDelete } : {}),
      ...(extras?.navTabOrder ? { navTabOrder: normalizeClientNavTabOrder(extras.navTabOrder) } : {}),
      ...(extras?.hiddenNavTabs ? { hiddenNavTabs: normalizeClientHiddenNavTabs(extras.hiddenNavTabs) } : {}),
      ...(extras?.toolbarHiddenItems ? { toolbarHiddenItems: extras.toolbarHiddenItems } : {}),
      ...(extras?.defaultMindCardStyle ? { defaultMindCardStyle: extras.defaultMindCardStyle } : {}),
    })
  }

  setQuickQueryModelOverrideLocal = (route: DshModelRoute | null): void => {
    this.emit({ quickQueryModelOverride: route })
  }

  /**
   * Single-source-of-truth per-sub-feature model override updater:
   * Mutates `quickTemplates[tplId].modelOverride` in place and returns the updated array
   * so Settings rows and the Reader's Quick Query Floating Window stay 100% identical!
   */
  updateTemplateModelOverrideLocal = (
    templateId: string,
    route: DshModelRoute | null,
  ): QuickQueryTemplate[] => {
    const base =
      Array.isArray(this.state.quickTemplates) && this.state.quickTemplates.length > 0
        ? this.state.quickTemplates
        : CLIENT_DEFAULT_QUICK_TEMPLATES
    const next = base.map((t) => (t.id === templateId ? { ...t, modelOverride: route } : t))
    this.emit({ quickTemplates: next })
    return next
  }

  openArchiveImportModal = (modal: 'url' | 'create' | 'weread' = 'url'): void => {
    this.emit({
      activeSpace: 'archive',
      archiveQuickModal: modal,
    })
  }

  setReaderPrefs = (patch: Partial<ReaderTypographyPrefs>): void => {
    const next: ReaderTypographyPrefs = {
      ...this.state.readerPrefs,
      ...patch,
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(READER_PREFS_STORAGE_KEY, JSON.stringify(next))
      }
    } catch {
      /* ignore */
    }
    this.emit({ readerPrefs: next })
  }

  setReadingGoals = (patch: Partial<ReadingGoalsConfig>): void => {
    const next: ReadingGoalsConfig = {
      ...this.state.readingGoals,
      ...patch,
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(READING_GOALS_STORAGE_KEY, JSON.stringify(next))
      }
    } catch {
      /* ignore */
    }
    const curPom = this.state.pomodoro
    const shouldSyncIdleClock = !curPom.running
    const phaseMins =
      curPom.phase === 'focus'
        ? next.focusMinutes
        : curPom.phase === 'shortBreak'
          ? next.shortBreakMinutes
          : next.longBreakMinutes
    this.emit({
      readingGoals: next,
      ...(shouldSyncIdleClock
        ? { pomodoro: { ...curPom, secondsLeft: phaseMins * 60, totalSeconds: phaseMins * 60 } }
        : {}),
    })
  }

  consumeArchiveQuickModal = (): void => {
    if (this.state.archiveQuickModal !== 'none') {
      this.emit({ archiveQuickModal: 'none' })
    }
  }

  navigateToReader = (target: string, focusQuote?: string): void => {
    if (target.startsWith('dsh-session://')) {
      const sid = target.slice('dsh-session://'.length).split('#')[0]
      this.jumpToDshSession(sid)
      return
    }
    this.emit({
      activeSpace: 'reader',
      readerTarget: target,
      readerFocusQuote: focusQuote ?? null,
    })
  }

  navigateToBookHighlights = (archiveId: string | null): void => {
    this.emit({
      activeSpace: 'highlights',
      highlightArchiveFilter: archiveId,
    })
  }

  navigateToMindMap = (mindMapId: string, focusNodeId?: string): void => {
    this.emit({
      activeSpace: 'mind',
      selectedMindMapId: mindMapId,
      focusedMindNodeId: focusNodeId ?? null,
    })
  }

  selectMindMapInPlace = (mindMapId: string, focusNodeId?: string): void => {
    this.emit({
      selectedMindMapId: mindMapId,
      focusedMindNodeId: focusNodeId ?? null,
    })
  }

  // ── Top-Row Horizontal Collapsible Mini-Windows (`FloatingMiniDock`) & Symmetric Role Swap ──

  openMiniPanel = (id: MiniDockPanelId, expand = true): void => {
    const cur = this.state.miniPanels[id]
    this.emit({
      miniPanels: {
        ...this.state.miniPanels,
        [id]: {
          ...cur,
          open: true,
          collapsed: expand ? false : cur.collapsed,
        },
      },
    })
  }

  toggleMiniPanelCollapsed = (id: MiniDockPanelId): void => {
    const cur = this.state.miniPanels[id]
    this.emit({
      miniPanels: {
        ...this.state.miniPanels,
        [id]: { ...cur, open: true, collapsed: !cur.collapsed },
      },
    })
  }

  toggleMiniPanelPinned = (id: MiniDockPanelId): void => {
    const cur = this.state.miniPanels[id]
    this.emit({
      miniPanels: {
        ...this.state.miniPanels,
        [id]: { ...cur, pinned: !cur.pinned },
      },
    })
  }

  closeMiniPanel = (id: MiniDockPanelId): void => {
    const cur = this.state.miniPanels[id]
    this.emit({
      miniPanels: {
        ...this.state.miniPanels,
        [id]: { ...cur, open: false, collapsed: false },
      },
    })
  }

  revealMindMapSmart = (mindMapId: string, focusedNodeId?: string): void => {
    const onMindSpace = this.state.activeSpace === 'mind'
    this.emit({
      selectedMindMapId: mindMapId,
      focusedMindNodeId: focusedNodeId ?? null,
      ...(onMindSpace
        ? {}
        : {
            miniPanels: {
              ...this.state.miniPanels,
              mind: { ...this.state.miniPanels.mind, open: true, collapsed: false },
            },
          }),
    })
  }

  openReaderInMiniPanel = (target: string, focusQuote?: string): void => {
    if (target.startsWith('dsh-session://')) {
      const sid = target.slice('dsh-session://'.length).split('#')[0]
      this.jumpToDshSession(sid)
      return
    }
    if (this.state.activeSpace === 'reader') {
      this.emit({ readerTarget: target, readerFocusQuote: focusQuote ?? null })
      return
    }
    this.emit({
      readerTarget: target,
      readerFocusQuote: focusQuote ?? null,
      miniPanels: {
        ...this.state.miniPanels,
        reader: { ...this.state.miniPanels.reader, open: true, collapsed: false },
      },
    })
  }

  revealSynapseSmart = (): void => {
    if (this.state.activeSpace === 'synapse') return
    this.openMiniPanel('synapse', true)
  }

  swapMainWithMiniPanel = (targetMiniId: MiniDockPanelId): void => {
    const prevMain = this.state.activeSpace
    const nextMainSpace: SpaceId =
      targetMiniId === 'mind'
        ? 'mind'
        : targetMiniId === 'reader'
          ? 'reader'
          : targetMiniId === 'synapse'
            ? 'synapse'
            : targetMiniId === 'audio'
              ? 'audio'
              : prevMain

    if (nextMainSpace === prevMain) return

    const nextMiniPanels = { ...this.state.miniPanels }
    nextMiniPanels[targetMiniId] = { ...nextMiniPanels[targetMiniId], open: false }

    if (prevMain === 'reader' || prevMain === 'mind' || prevMain === 'synapse' || prevMain === 'audio') {
      nextMiniPanels[prevMain] = { ...nextMiniPanels[prevMain], open: true, collapsed: false }
    }

    this.emit({
      activeSpace: nextMainSpace,
      miniPanels: nextMiniPanels,
    })
  }

  openQuickQuery = (ctx: Omit<QuickQueryLaunchContext, 'requestSeq'>): void => {
    const seq = (this.state.quickQuery?.requestSeq ?? 0) + 1
    this.emit({
      quickQuery: { ...ctx, requestSeq: seq },
      miniPanels: {
        ...this.state.miniPanels,
        query: { ...this.state.miniPanels.query, open: true, collapsed: false },
      },
    })
  }

  notifySelectionChangedForPinnedQuery = (ctx: Omit<QuickQueryLaunchContext, 'requestSeq'>): void => {
    if (this.state.miniPanels.query.open && this.state.miniPanels.query.pinned && !this.state.miniPanels.query.collapsed) {
      this.openQuickQuery(ctx)
    }
  }

  openMultiTurnClipDrawer = (sessionId: string): void => {
    this.emit({ multiTurnClipSessionId: sessionId })
  }

  closeMultiTurnClipDrawer = (): void => {
    this.emit({ multiTurnClipSessionId: null })
  }

  setBadges = (highlights: number, synapseStaging: number): void => {
    if (
      this.state.totalHighlightsBadge !== highlights ||
      this.state.synapseStagingBadge !== synapseStaging
    ) {
      this.emit({
        totalHighlightsBadge: highlights,
        synapseStagingBadge: synapseStaging,
      })
    }
  }

  bumpRefresh = (): void => {
    this.emit({ refreshTick: this.state.refreshTick + 1 })
  }

  showToast = (msg: string): void => {
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.emit({ toastMessage: msg })
    this.toastTimer = setTimeout(() => {
      this.emit({ toastMessage: null })
    }, 3200)
  }

  dismissToast = (): void => {
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = null
    this.emit({ toastMessage: null })
  }

  // ── Pomodoro Focus Timer (Runs persistently across Home, Reader, and Chat!) ──

  private clearPomodoroTimer(): void {
    if (this.pomodoroInterval) {
      clearInterval(this.pomodoroInterval)
      this.pomodoroInterval = null
    }
  }

  togglePomodoroRunning = (): void => {
    const cur = this.state.pomodoro
    if (cur.running) {
      this.clearPomodoroTimer()
      this.emit({ pomodoro: { ...cur, running: false } })
      return
    }
    this.clearPomodoroTimer()
    this.emit({ pomodoro: { ...cur, running: true } })
    this.pomodoroInterval = setInterval(() => {
      const p = this.state.pomodoro
      if (!p.running) {
        this.clearPomodoroTimer()
        return
      }
      if (p.secondsLeft > 1) {
        this.emit({ pomodoro: { ...p, secondsLeft: p.secondsLeft - 1 } })
        return
      }
      // Phase finished!
      this.clearPomodoroTimer()
      const goals = this.state.readingGoals
      if (p.phase === 'focus') {
        const nextCount = p.completedToday + 1
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(
              POMODORO_TODAY_STORAGE_KEY,
              JSON.stringify({ date: getLocalTodayKey(), count: nextCount }),
            )
          }
        } catch {
          /* ignore */
        }
        const nextPhase: PomodoroPhase = nextCount % 4 === 0 ? 'longBreak' : 'shortBreak'
        const breakMins = nextPhase === 'longBreak' ? goals.longBreakMinutes : goals.shortBreakMinutes
        this.emit({
          pomodoro: {
            phase: nextPhase,
            secondsLeft: breakMins * 60,
            totalSeconds: breakMins * 60,
            running: false,
            completedToday: nextCount,
          },
        })
        void rsApi
          .recordActivity({
            readingMinutes: goals.focusMinutes,
            pomodorosCompleted: 1,
            checkedIn: true,
          })
          .then(() => this.bumpRefresh())
          .catch(() => {})
        this.showToast(`已完成 1 个番茄专注（+${goals.focusMinutes} 分钟）！休息一下吧`)
      } else {
        this.emit({
          pomodoro: {
            ...p,
            phase: 'focus',
            secondsLeft: goals.focusMinutes * 60,
            totalSeconds: goals.focusMinutes * 60,
            running: false,
          },
        })
        this.showToast('休息结束，随时开启下一轮专注阅读')
      }
    }, 1000)
  }

  switchPomodoroPhase = (phase: PomodoroPhase): void => {
    this.clearPomodoroTimer()
    const g = this.state.readingGoals
    const mins =
      phase === 'focus'
        ? g.focusMinutes
        : phase === 'shortBreak'
          ? g.shortBreakMinutes
          : g.longBreakMinutes
    this.emit({
      pomodoro: {
        ...this.state.pomodoro,
        phase,
        secondsLeft: mins * 60,
        totalSeconds: mins * 60,
        running: false,
      },
    })
  }

  resetPomodoro = (): void => {
    this.switchPomodoroPhase(this.state.pomodoro.phase)
  }

  // ── Dual-Channel Neural Speech & Cloud AI TTS Player (`Edge TTS` + `HTTPS` + Honest Fallback) ──

  playTrackNow = (rawTrack: AudioTrack): void => {
    const sentences = rawTrack.sentences?.length
      ? rawTrack.sentences
      : splitTextIntoReadableSentences(rawTrack.text)
    if (sentences.length === 0) {
      this.showToast('当前内容暂无可朗读的正文语句')
      return
    }
    const track: AudioTrack = { ...rawTrack, sentences }
    const existingIdx = this.state.audioQueue.findIndex((t) => t.id === track.id)
    let nextQueue = [...this.state.audioQueue]
    let nextIdx = existingIdx
    if (existingIdx < 0) {
      nextQueue = [track, ...nextQueue]
      nextIdx = 0
    } else {
      nextQueue[existingIdx] = track
    }

    const shouldRevealMiniAudio =
      this.state.activeSpace !== 'audio' && this.state.activeSpace !== 'settings'
    this.emit({
      audioQueue: nextQueue,
      currentTrackIndex: nextIdx,
      currentSentenceIndex: 0,
      isPlaying: true,
      ttsFallbackActive: false,
      activeSpokenSentence: sentences[0] ?? null,
      ...(shouldRevealMiniAudio
        ? {
            miniPanels: {
              ...this.state.miniPanels,
              audio: { ...this.state.miniPanels.audio, open: true },
            },
          }
        : {}),
    })
    void this.playSentenceAt(nextQueue[nextIdx], 0)
  }

  enqueueTrack = (rawTrack: AudioTrack): void => {
    const sentences = rawTrack.sentences?.length
      ? rawTrack.sentences
      : splitTextIntoReadableSentences(rawTrack.text)
    if (sentences.length === 0) return
    const track: AudioTrack = { ...rawTrack, sentences }
    if (this.state.audioQueue.some((t) => t.id === track.id)) {
      this.showToast(`已在朗读队列中：${track.title}`)
      return
    }
    this.emit({ audioQueue: [...this.state.audioQueue, track] })
    this.showToast(`已加入朗读队列：《${track.title}》`)
  }

  togglePlayPause = (): void => {
    const current = this.state.audioQueue[this.state.currentTrackIndex]
    if (!current) return
    if (this.state.isPlaying) {
      this.stopActiveAudioOutput()
      this.emit({ isPlaying: false, isLoadingAudio: false })
    } else {
      this.emit({ isPlaying: true })
      void this.playSentenceAt(current, this.state.currentSentenceIndex)
    }
  }

  seekToSentence = (sentenceIndex: number): void => {
    const current = this.state.audioQueue[this.state.currentTrackIndex]
    if (!current?.sentences?.length) return
    const clamped = Math.max(0, Math.min(current.sentences.length - 1, sentenceIndex))
    this.emit({ currentSentenceIndex: clamped, isPlaying: true })
    void this.playSentenceAt(current, clamped)
  }

  stepSentence = (delta: -1 | 1): void => {
    const current = this.state.audioQueue[this.state.currentTrackIndex]
    if (!current?.sentences?.length) return
    const next = this.state.currentSentenceIndex + delta
    if (next < 0) {
      if (this.state.currentTrackIndex > 0) this.selectQueueIndex(this.state.currentTrackIndex - 1)
      else this.seekToSentence(0)
      return
    }
    if (next >= current.sentences.length) {
      if (this.state.currentTrackIndex + 1 < this.state.audioQueue.length) {
        this.selectQueueIndex(this.state.currentTrackIndex + 1)
      } else {
        this.stopActiveAudioOutput()
        this.emit({ isPlaying: false, isLoadingAudio: false, activeSpokenSentence: null })
      }
      return
    }
    this.seekToSentence(next)
  }

  setSpeechRate = (rate: number): void => {
    const clamped = Math.max(0.75, Math.min(2.5, Number(rate.toFixed(2))))
    this.emit({ speechRate: clamped })
    if (this.htmlAudio) {
      this.htmlAudio.playbackRate = clamped
    } else if (
      this.state.isPlaying &&
      ((this.state.ttsConfig?.provider ?? 'edge') === 'browser' ||
        (this.state.ttsConfig?.provider ?? 'edge') === 'edge')
    ) {
      const current = this.state.audioQueue[this.state.currentTrackIndex]
      if (current) void this.playSentenceAt(current, this.state.currentSentenceIndex)
    }
  }

  selectQueueIndex = (idx: number): void => {
    const track = this.state.audioQueue[idx]
    if (!track) return
    this.emit({ currentTrackIndex: idx, currentSentenceIndex: 0, isPlaying: true })
    void this.playSentenceAt(track, 0)
  }

  clearAudioQueue = (): void => {
    this.stopActiveAudioOutput()
    this.emit({
      audioQueue: [],
      currentTrackIndex: 0,
      currentSentenceIndex: 0,
      isPlaying: false,
      isLoadingAudio: false,
      ttsFallbackActive: false,
      activeSpokenSentence: null,
    })
  }

  private stopActiveAudioOutput(): void {
    this.playbackToken++
    if (this.audioAbort) {
      this.audioAbort.abort()
      this.audioAbort = null
    }
    if (this.state.edgeCompanion?.activated) {
      void rsApi.stopEdgeCompanion().catch(() => {})
    }
    if (this.htmlAudio) {
      try {
        this.htmlAudio.pause()
        this.htmlAudio.src = ''
      } catch {
        /* ignore */
      }
      this.htmlAudio = null
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    } catch {
      /* ignore */
    }
  }

  private getOrFetchSentenceObjectUrl(
    sentence: string,
    cfgOverride?: Partial<TtsEngineConfig>,
    signal?: AbortSignal,
  ): Promise<string> {
    const cfg: TtsEngineConfig = {
      ...(this.state.ttsConfig ?? CLIENT_DEFAULT_TTS_CONFIG),
      ...(cfgOverride ?? {}),
    }
    const key = `${cfg.provider}|${cfg.edgeVoice}|${cfg.httpsEndpoint}|${cfg.httpsModel}|${cfg.httpsVoice}|${sentence}`
    if (!cfgOverride) {
      const existing = this.prefetchedBlobs.get(key)
      if (existing) return existing
    }

    const p = fetchSynthesizedTtsBlob(
      sentence,
      {
        voice: cfg.provider === 'https' ? cfg.httpsVoice : cfg.edgeVoice,
        rate: this.state.speechRate,
        ttsConfig: cfgOverride ? cfg : undefined,
      },
      signal,
    )
      .then((blob) => URL.createObjectURL(blob))
      .catch((err) => {
        this.prefetchedBlobs.delete(key)
        throw err
      })

    if (!cfgOverride) {
      if (this.prefetchedBlobs.size > 40) {
        const oldestKey = this.prefetchedBlobs.keys().next().value
        if (oldestKey) {
          void this.prefetchedBlobs.get(oldestKey)?.then((u) => URL.revokeObjectURL(u)).catch(() => {})
          this.prefetchedBlobs.delete(oldestKey)
        }
      }
      this.prefetchedBlobs.set(key, p)
    }
    return p
  }

  private async playSentenceAt(track: AudioTrack, index: number): Promise<void> {
    this.stopActiveAudioOutput()
    const token = ++this.playbackToken
    const sentences = track.sentences ?? splitTextIntoReadableSentences(track.text)

    if (index >= sentences.length) {
      const nextTrackIdx = this.state.currentTrackIndex + 1
      if (nextTrackIdx < this.state.audioQueue.length) {
        this.selectQueueIndex(nextTrackIdx)
      } else {
        this.emit({ isPlaying: false, isLoadingAudio: false, activeSpokenSentence: null })
      }
      return
    }

    const sentence = sentences[index]
    const effectiveCfg: TtsEngineConfig = {
      ...(this.state.ttsConfig ?? CLIENT_DEFAULT_TTS_CONFIG),
      ...(track.ttsConfigOverride ?? {}),
    }

    this.emit({
      currentSentenceIndex: index,
      activeSpokenSentence: sentence,
      isPlaying: true,
    })

    if (effectiveCfg.provider === 'browser') {
      this.emit({ ttsFallbackActive: false, isLoadingAudio: false })
      this.playViaBrowserSpeechFallback(track, sentences, index, token)
      return
    }

    // Track 1: Microsoft Edge Natural Neural Voices (Direct Web Speech OR 1-Click Local Edge Companion Bridge — Zero 403!)
    if (effectiveCfg.provider === 'edge') {
      // 1a. Running directly inside Microsoft Edge (`dsh web` opened in Edge): call native `Online (Natural)` directly
      if (this.hasNativeEdgeOnlineNaturalVoice()) {
        this.emit({ isLoadingAudio: false, ttsFallbackActive: false })
        this.playViaBrowserSpeechFallback(track, sentences, index, token, effectiveCfg.edgeVoice)
        return
      }

      // 1b. Running inside Desktop App (`DeepSeek Harness.app`): stream to local Microsoft Edge Voice Companion tab
      const ctrl = new AbortController()
      this.audioAbort = ctrl
      this.emit({ isLoadingAudio: false })
      try {
        const compRes = await rsApi.speakViaEdgeCompanion(
          {
            text: sentence,
            voice: effectiveCfg.edgeVoice,
            rate: this.state.speechRate,
          },
          ctrl.signal,
        )
        if (compRes.status) {
          this.setEdgeCompanionStatus(compRes.status)
        }
        if (token !== this.playbackToken || !this.state.isPlaying) return
        this.emit({ ttsFallbackActive: false })
        if (compRes.spoken) {
          void this.playSentenceAt(track, index + 1)
        }
        return
      } catch (err) {
        if (ctrl.signal.aborted || token !== this.playbackToken || !this.state.isPlaying) return
        // Companion tab not yet opened or user hasn't clicked the 1-time Activate button in Edge yet:
        if (track.ttsConfigOverride) {
          // User explicitly clicked "试听音色" in Settings -> open Edge Companion tab automatically + preview cleanly!
          void this.openEdgeCompanionInBrowser()
          this.emit({ isLoadingAudio: false, ttsFallbackActive: true })
          this.playViaBrowserSpeechFallback(track, sentences, index, token, effectiveCfg.edgeVoice)
          return
        }
        this.emit({ isLoadingAudio: false, ttsFallbackActive: true })
        this.playViaBrowserSpeechFallback(track, sentences, index, token, effectiveCfg.edgeVoice)
        return
      }
    }

    // Track 2: Official Cloud Neural Voice APIs (`https`: Microsoft Azure Speech / DashScope / SiliconFlow / OpenAI / Local)
    const ctrl = new AbortController()
    this.audioAbort = ctrl
    this.emit({ isLoadingAudio: true })

    if (!track.ttsConfigOverride) {
      for (let ahead = 1; ahead <= 2; ahead++) {
        if (index + ahead < sentences.length) {
          void this.getOrFetchSentenceObjectUrl(sentences[index + ahead]).catch(() => {})
        }
      }
    }

    try {
      const objUrl = await this.getOrFetchSentenceObjectUrl(sentence, track.ttsConfigOverride, ctrl.signal)
      if (token !== this.playbackToken || !this.state.isPlaying) return

      const audio = new Audio(objUrl)
      audio.playbackRate = this.state.speechRate
      this.htmlAudio = audio
      this.emit({ isLoadingAudio: false, ttsFallbackActive: false })

      audio.onended = () => {
        if (token === this.playbackToken && this.state.isPlaying) {
          void this.playSentenceAt(track, index + 1)
        }
      }
      audio.onerror = () => {
        if (token === this.playbackToken && this.state.isPlaying) {
          this.notifyAndPlayFallback(track, sentences, index, token, '音频流解码异常', effectiveCfg.edgeVoice)
        }
      }
      await audio.play()
    } catch (err) {
      if (ctrl.signal.aborted || token !== this.playbackToken || !this.state.isPlaying) return
      const errMsg = err instanceof Error ? err.message : String(err)
      if (track.ttsConfigOverride) {
        this.emit({ isPlaying: false, isLoadingAudio: false })
        this.showToast(`云端语音连接失败：${errMsg}`)
        return
      }
      this.notifyAndPlayFallback(track, sentences, index, token, errMsg, effectiveCfg.edgeVoice)
    }
  }

  private hasNativeEdgeOnlineNaturalVoice(): boolean {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
      const voices = window.speechSynthesis.getVoices?.() ?? []
      return voices.some((v) => /online\s*\(natural\)/i.test(`${v.name} ${v.voiceURI}`))
    } catch {
      return false
    }
  }

  private notifyAndPlayFallback(
    track: AudioTrack,
    sentences: string[],
    index: number,
    token: number,
    reason: string,
    preferredEdgeVoice?: string,
  ): void {
    const wasAlreadyFallback = this.state.ttsFallbackActive
    this.emit({ isLoadingAudio: false, ttsFallbackActive: true })
    if (!wasAlreadyFallback) {
      this.showToast(`云端语音暂不可用（${reason.slice(0, 28)}），已无缝切换系统自然语音`)
    }
    this.playViaBrowserSpeechFallback(track, sentences, index, token, preferredEdgeVoice)
  }

  private playViaBrowserSpeechFallback(
    track: AudioTrack,
    sentences: string[],
    index: number,
    token: number,
    preferredEdgeVoice?: string,
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.emit({ isPlaying: false, isLoadingAudio: false })
      return
    }
    const sentence = sentences[index]
    const cjkCount = (sentence.match(/[\u4e00-\u9fa5]/g) || []).length
    const latinWords = (sentence.match(/[A-Za-z]{2,}/g) || []).length
    const isZh = cjkCount > 0 && !(cjkCount <= 2 && latinWords >= 6)
    const utter = new SpeechSynthesisUtterance(sentence)
    utter.rate = Math.min(2.0, this.state.speechRate)
    utter.lang = isZh ? 'zh-CN' : 'en-US'
    try {
      const voices = window.speechSynthesis.getVoices?.() ?? []
      const langPrefix = isZh ? 'zh' : 'en'
      const candidates = voices.filter((v) => v.lang?.toLowerCase().startsWith(langPrefix))
      const shortPreferred = (preferredEdgeVoice || '')
        .replace(/^zh-CN-|^en-US-|Neural$/gi, '')
        .toLowerCase()
      if (candidates.length > 0) {
        const scoreVoice = (v: SpeechSynthesisVoice): number => {
          const n = `${v.name} ${v.voiceURI}`.toLowerCase()
          let s = 0
          // Ported from `readingspace-web/src/shared/edge-tts-settings.ts`:
          // Prioritize Microsoft Edge Online (Natural) neural voices first, then Siri / Premium / Enhanced!
          if (/online\s*\(natural\)/.test(n)) s += 120
          if (shortPreferred && n.includes(shortPreferred)) s += 55
          if (n.includes('xiaoxiao') || n.includes('yunxi') || n.includes('jenny') || n.includes('aria')) s += 45
          if (v.lang?.toLowerCase() === (isZh ? 'zh-cn' : 'en-us')) s += 20
          if (n.includes('premium') || n.includes('neural') || n.includes('natural')) s += 55
          if (n.includes('siri') || n.includes('enhanced')) s += 40
          if (n.includes('tingting') || n.includes('ting-ting') || n.includes('samantha') || n.includes('ava')) s += 15
          return s
        }
        candidates.sort((a, b) => scoreVoice(b) - scoreVoice(a))
        utter.voice = candidates[0]
      }
    } catch {
      /* ignore voice selection errors */
    }
    utter.onend = () => {
      if (token === this.playbackToken && this.state.isPlaying) {
        void this.playSentenceAt(track, index + 1)
      }
    }
    utter.onerror = () => {
      if (token === this.playbackToken) {
        this.emit({ isPlaying: false })
      }
    }
    window.speechSynthesis.speak(utter)
  }
}
