/**
 * Unified ReadingSpace UI Store (v0.3.1 Flagship):
 * - Zero Dual-Window Overlap
 * - Top-Row Horizontal Collapsible Mini-Windows (`FloatingMiniDock` + symmetric Role Swap)
 * - DSH Configured AI Model Pool & Prompt Configuration State
 * - Verified Edge Neural Speech + Multi-Cloud AI TTS + Honest Local Fallback Indicator
 */
import {
  DEFAULT_READING_STATUS_STYLES,
  normalizeReadingStatusStyles,
  type AiPromptsConfig,
  type AnnotationStyle,
  type ArchiveCardStyle,
  type ArchiveSortBy,
  type ArchiveViewMode,
  type BuiltinHighlightColor,
  type ButtonDisplayMode,
  type SelectionToolbarRows,
  type ColorLabelsConfig,
  type DshConfiguredModelOption,
  type DshModelRoute,
  type EdgeCompanionStatus,
  type ExcerptAutoMindGroupMode,
  type ExcerptAutoMindWriteAction,
  type HeatmapPaletteId,
  type HighlightAnchorMeta,
  type HighlightCardLayout,
  type HighlightColor,
  type HighlightPaletteItem,
  type HighlightSortBy,
  type HomeWidgetLayoutItem,
  type IconStyle,
  type LanguagePreference,
  type LookupMarkRecord,
  type MindCardStyle,
  type MiniDockChatCorner,
  type MiniDockPanelId,
  type NoteOrganizerEnvStatus,
  type NoteOrganizerSettings,
  type QuickNoteRecord,
  type QuickQueryEngineMode,
  type QuickQueryTemplate,
  type ReaderFontFamily,
  type ReaderPageWidth,
  type ReaderPagingMode,
  type ReaderPaperTone,
  type ReaderTypographyPrefs,
  type ReadingGoalsConfig,
  type ReadingStatusStylesConfig,
  type RsColorMode,
  type RsSkinId,
  type RsThemeId,
  type SettingsTabId,
  type SortDirection,
  type SpaceId,
  type SynapseConvertBehavior,
  type ToolbarId,
  type TtsEngineConfig,
  type TtsProviderKind,
  type VisualChartDoc,
  type VisualChartSubTab,
} from '../core/types.ts'
import { moveListItem } from '../core/list-order.ts'
import { DEFAULT_NOTE_ORGANIZER_SETTINGS, normalizeNoteOrganizerSettings } from '../core/note-organizer.ts'
import { normalizeChatIntegration, type ChatIntegrationSettings } from '../core/chat-shortcuts.ts'
import type { VisualReplyTurnPayload } from '../core/visual-widget.ts'
import type { MiniPanelLayout } from './mini-panel-geometry.ts'
import type {
  CrossSpaceTransferPayload,
  TransferDestKind,
} from './spaces/CrossSpaceTransferPopover.tsx'
import type { MindMapWritebackProposal } from './chat-integration/MindMapWritebackCard.tsx'
import {
  CLIENT_DEFAULT_AI_PROMPTS,
  CLIENT_DEFAULT_COLOR_LABELS,
  CLIENT_DEFAULT_HOME_WIDGETS,
  CLIENT_DEFAULT_NAV_TAB_ORDER,
  CLIENT_DEFAULT_QUICK_TEMPLATES,
  CLIENT_DEFAULT_TTS_CONFIG,
  CLIENT_DEFAULT_TTS_VOICES,
  fetchSynthesizedTtsBlob,
  normalizeClientHiddenNavTabs,
  normalizeClientHomeWidgets,
  normalizeClientNavTabOrder,
  rsApi,
} from './api.ts'
import {
  DEFAULT_HIGHLIGHT_PALETTE,
  setRuntimeColorLabels,
  setRuntimeHighlightPalette,
} from './spaces/shared-styles.ts'
import { getResolvedLocale, i18nStore, translate } from '../i18n/index.ts'

export type PresentationMode = 'workspace' | 'companion'

const ICON_STYLE_STORAGE_KEY = 'dsh-readingspace:icon-style:v1'
const BTN_DISPLAY_STORAGE_KEY = 'dsh-readingspace:btn-display:v1'
const COLOR_LABELS_STORAGE_KEY = 'dsh-readingspace:color-labels:v1'
const PALETTE_STORAGE_KEY = 'dsh-readingspace:highlight-palette:v1'
const SKIN_STORAGE_KEY = 'dsh-readingspace:ui-skin:v1'
const THEME_STORAGE_KEY = 'dsh-readingspace:theme:v1'
const COLOR_MODE_STORAGE_KEY = 'dsh-readingspace:color-mode:v1'
const HEATMAP_PALETTE_STORAGE_KEY = 'dsh-readingspace:heatmap-palette:v1'
const NAV_ORDER_STORAGE_KEY = 'dsh-readingspace:nav-order:v1'
const NAV_HIDDEN_STORAGE_KEY = 'dsh-readingspace:nav-hidden:v1'
const TOOLBAR_HIDDEN_STORAGE_KEY = 'dsh-readingspace:toolbar-hidden:v1'
const MIND_CARD_STYLE_STORAGE_KEY = 'dsh-readingspace:mind-card-style:v1'
const ARCHIVE_VIEW_MODE_STORAGE_KEY = 'dsh-readingspace:archive-view-mode:v1'
const ARCHIVE_CARD_STYLE_STORAGE_KEY = 'dsh-readingspace:archive-card-style:v1'
const ARCHIVE_SORT_BY_STORAGE_KEY = 'dsh-readingspace:archive-sort-by:v1'
const ARCHIVE_SORT_ORDER_STORAGE_KEY = 'dsh-readingspace:archive-sort-order:v1'
const HIGHLIGHT_SORT_BY_STORAGE_KEY = 'dsh-readingspace:highlight-sort-by:v1'
const HIGHLIGHT_SORT_ORDER_STORAGE_KEY = 'dsh-readingspace:highlight-sort-order:v1'
const SHOW_CARD_TS_STORAGE_KEY = 'dsh-readingspace:show-card-ts:v1'
const SHOW_CARD_TAGS_STORAGE_KEY = 'dsh-readingspace:show-card-tags:v1'
const HIGHLIGHT_CARD_LAYOUT_STORAGE_KEY = 'dsh-readingspace:highlight-card-layout:v1'
const READING_STATUS_STYLES_STORAGE_KEY = 'dsh-readingspace:reading-status-styles:v1'
const HOME_WIDGETS_STORAGE_KEY = 'dsh-readingspace:home-widgets:v1'
const SYNAPSE_CONVERT_STORAGE_KEY = 'dsh-readingspace:synapse-convert:v1'
const MINIDOCK_CORNER_STORAGE_KEY = 'dsh-readingspace:minidock-corner:v1'
const MINIDOCK_PERSIST_STORAGE_KEY = 'dsh-readingspace:minidock-persistent:v1'
const MINIPANEL_POS_STORAGE_KEY = 'dsh-readingspace:minipanel-pos:v1'
const POMODORO_SOUND_STORAGE_KEY = 'dsh-readingspace:pomodoro-sound:v1'
const READER_PREFS_STORAGE_KEY = 'dsh-readingspace:reader-prefs:v1'
const READING_GOALS_STORAGE_KEY = 'dsh-readingspace:reading-goals:v1'
const POMODORO_TODAY_STORAGE_KEY = 'dsh-readingspace:pomodoro-today:v1'

export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak'

export function canUseLocalEdgeCompanion(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  if (/Android|iPhone|iPad/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel') return false
  return /Electron\//i.test(navigator.userAgent) || ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
}

export interface PomodoroRuntimeState {
  phase: PomodoroPhase
  secondsLeft: number
  totalSeconds: number
  running: boolean
  completedToday: number
  boundArchiveId?: string | null
  boundArchiveTitle?: string | null
}

export const DEFAULT_READER_TYPOGRAPHY_PREFS: ReaderTypographyPrefs = {
  fontSize: 16,
  lineHeight: 1.85,
  pageWidth: 'standard',
  fontFamily: 'default',
  paperTone: 'theme',
  pagingMode: 'scroll',
  fusionCardEnabled: true,
  autoUnderlineOnLookup: true,
  autoAddLookupToVocabBook: false,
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
          autoUnderlineOnLookup: p.autoUnderlineOnLookup !== false,
          autoAddLookupToVocabBook: p.autoAddLookupToVocabBook === true,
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

function readCachedHomeWidgets(): HomeWidgetLayoutItem[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(HOME_WIDGETS_STORAGE_KEY)
      if (raw) return normalizeClientHomeWidgets(JSON.parse(raw))
    }
  } catch {
    /* ignore */
  }
  return CLIENT_DEFAULT_HOME_WIDGETS.map((w) => ({ ...w }))
}

function readCachedSynapseConvert(): SynapseConvertBehavior {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(SYNAPSE_CONVERT_STORAGE_KEY)
      if (v === 'move' || v === 'keep' || v === 'ask') return v
    }
  } catch {
    /* ignore */
  }
  return 'ask'
}

function readCachedMiniDockCorner(): MiniDockChatCorner {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(MINIDOCK_CORNER_STORAGE_KEY)
      if (v === 'bottom-right' || v === 'top-right' || v === 'bottom-left' || v === 'top-left') return v
    }
  } catch {
    /* ignore */
  }
  return 'bottom-right'
}

function readCachedPersistentMiniDock(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(MINIDOCK_PERSIST_STORAGE_KEY)
      if (v === 'false') return false
      if (v === 'true') return true
    }
  } catch {
    /* ignore */
  }
  return true
}

function readCachedMiniPanelPositions(): Partial<Record<MiniDockPanelId, MiniPanelLayout>> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MINIPANEL_POS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') return parsed as Partial<Record<MiniDockPanelId, MiniPanelLayout>>
      }
    }
  } catch {
    /* ignore */
  }
  return {}
}

function readCachedPomodoroSound(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(POMODORO_SOUND_STORAGE_KEY)
      if (v === 'false') return false
      if (v === 'true') return true
    }
  } catch {
    /* ignore */
  }
  return true
}

function playGentlePomodoroChime(): void {
  try {
    if (typeof window === 'undefined') return
    const Ctx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const notes = [523.25, 659.25, 783.99]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const start = ctx.currentTime + i * 0.14
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.48)
    })
    setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 1200)
  } catch {
    /* ignore */
  }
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

function readCachedSkin(): RsSkinId {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(SKIN_STORAGE_KEY)
      if (v === 'classic' || v === 'nebula' || v === 'feather') return v
    }
  } catch {
    /* ignore */
  }
  return 'classic'
}

function readCachedTheme(): RsThemeId {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(THEME_STORAGE_KEY)
      if (
        v === 'editorial-ink' ||
        v === 'linear-slate' ||
        v === 'warm-craft' ||
        v === 'violet-ink' ||
        v === 'emerald-mint' ||
        v === 'yunmoor-blue' ||
        v === 'amber-gilt'
      ) {
        return v
      }
    }
  } catch {
    /* ignore */
  }
  return 'editorial-ink'
}

function readCachedHeatmapPalette(): HeatmapPaletteId {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(HEATMAP_PALETTE_STORAGE_KEY)
      if (
        v === 'forest' ||
        v === 'ocean' ||
        v === 'amber' ||
        v === 'twilight' ||
        v === 'coral' ||
        v === 'theme'
      ) {
        return v
      }
    }
  } catch {
    /* ignore */
  }
  return 'forest'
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
  /** True for one-shot voice previews or word pronunciations: never enters queue and never auto-continues queue */
  ephemeral?: boolean
  /** Optional direct pronunciation MP3 URL (e.g. Youdao dictvoice); falls back to TTS if blocked/unavailable */
  directAudioUrl?: string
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
  existingLookupMarkId?: string
}

export interface LookupUndoBannerState {
  label: string
  records: LookupMarkRecord[]
  filePath?: string
}

export function splitTextIntoReadableSentences(rawText: string): string[] {
  const cleaned = rawText
    .replace(/```[\s\S]*?```/g, translate(getResolvedLocale(), 'about.runtime.codeBlockSkipped'))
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

export interface SettingsDeepLinkTarget {
  tab: SettingsTabId
  ttsSubTab?: TtsProviderKind
  focusSection?:
    | 'weread'
    | 'dida'
    | 'obsidian'
    | 'tts-https'
    | 'web-mn'
    | 'chat-integration'
    | 'chat-prompts'
    | 'note-organizer'
    | 'ai-models'
    | 'selection-toolbar'
    | 'highlight-palette'
  seq: number
}

export interface HighlightsDeepLinkTarget {
  subView?: 'cards' | 'vocab'
  tagFilter?: string
  focusHighlightId?: string
  archiveId?: string | null
  seq: number
}

export interface SynapseDeepLinkTarget {
  kind?: 'note' | 'todo'
  focusNoteId?: string
  seq: number
}

export interface ChartsDeepLinkTarget {
  subTab?: VisualChartSubTab
  openImporter?: boolean
  focusChartId?: string
  tagFilter?: string
  seq: number
}

export interface SessionVisualWidgetItem extends VisualReplyTurnPayload {
  sessionId: string
  turn: number
}

export interface ReadingSpaceUiState {
  presentation: PresentationMode
  uiSkin: RsSkinId
  theme: RsThemeId
  colorMode: RsColorMode
  heatmapPalette: HeatmapPaletteId
  iconStyle: IconStyle
  buttonDisplayMode: ButtonDisplayMode
  language: LanguagePreference
  chatIntegration: ChatIntegrationSettings | null
  selectionToolbarRows: SelectionToolbarRows
  navTabOrder: SpaceId[]
  hiddenNavTabs: SpaceId[]
  toolbarHiddenItems: Partial<Record<ToolbarId, string[]>>
  defaultMindCardStyle: MindCardStyle
  archiveViewMode: ArchiveViewMode
  archiveCardStyle: ArchiveCardStyle
  archiveSortBy: ArchiveSortBy
  archiveSortOrder: SortDirection
  highlightSortBy: HighlightSortBy
  highlightViewMode: ArchiveViewMode
  highlightCardLayout: HighlightCardLayout
  highlightSortOrder: SortDirection
  showCardTimestamp: boolean
  showCardTags: boolean
  readingStatusStyles: ReadingStatusStylesConfig
  homeWidgets: HomeWidgetLayoutItem[]
  synapseConvertBehavior: SynapseConvertBehavior
  miniDockChatCorner: MiniDockChatCorner
  persistentMiniDock: boolean
  miniPanelPositions: Partial<Record<MiniDockPanelId, MiniPanelLayout>>
  pomodoroSoundEnabled: boolean
  floatingPomodoroOpen: boolean
  colorLabels: ColorLabelsConfig
  highlightPalette: HighlightPaletteItem[]
  activeSpace: SpaceId

  readerTarget: string | null
  readerFocusQuote: string | null
  readerPageTarget: { archiveId: string; pageNumber: number } | null
  readerPrefs: ReaderTypographyPrefs

  readingGoals: ReadingGoalsConfig
  pomodoro: PomodoroRuntimeState

  selectedMindMapId: string | null
  focusedMindNodeId: string | null
  mindMapSyncSeq: number
  activeMindSelection: { mindMapId: string; nodeId: string; nodeText: string } | null

  readerAutoMindEnabled: boolean
  readerAutoMindTargetMapId: string | null
  readerAutoMindStyle: AnnotationStyle
  readerAutoMindColor: HighlightColor
  readerAutoMindGroupMode: ExcerptAutoMindGroupMode
  readerAutoMindWriteAction: ExcerptAutoMindWriteAction

  highlightArchiveFilter: string | null
  archiveQuickModal: 'none' | 'url' | 'create' | 'weread'
  archiveWeReadImport: { tab: 'qr' | 'paste'; text?: string } | null
  archiveBatchRequested: boolean
  backupRestoreRequested: boolean
  settingsTarget: SettingsDeepLinkTarget | null
  highlightsTarget: HighlightsDeepLinkTarget | null
  synapseTarget: SynapseDeepLinkTarget | null
  chartsTarget: ChartsDeepLinkTarget | null

  activeChatSessionId: string | null
  sessionVisualWidgets: Record<string, SessionVisualWidgetItem[]>
  dismissedVisualWidgetIds: string[]
  starredVisualWidgetIds: string[]
  quickHubOpen: boolean
  quickHubPinned: boolean
  quickHubTab: 'tools' | 'synapse' | 'charts'
  quickHubFocusChartId: string | null

  miniPanels: Record<MiniDockPanelId, MiniPanelSlotState>
  miniDockOrder: MiniDockPanelId[]

  quickQuery: QuickQueryLaunchContext | null
  activeQueryLookupMark: LookupMarkRecord | null
  lookupUndoBanner: LookupUndoBannerState | null
  quickTemplates: QuickQueryTemplate[]

  // DSH Configured AI Models & Global Prompts (4 Independent Routes + Unified Toggle)
  dshModels: DshConfiguredModelOption[]
  dshDefaultRoute: DshModelRoute | null
  quickQueryUnifiedModel: boolean
  quickExplainModelOverride: DshModelRoute | null
  quickTranslateModelOverride: DshModelRoute | null
  quickQueryModelOverride: DshModelRoute | null
  mindMapModelOverride: DshModelRoute | null
  aiPrompts: AiPromptsConfig
  noteOrganizer: NoteOrganizerSettings
  noteOrganizerEnv: NoteOrganizerEnvStatus | null

  // Generic Todo Reminders & Opt-in Connector Status
  didaEnabled: boolean
  didaAutoSync: boolean
  didaSyncUpdates: boolean
  didaSyncDelete: boolean
  dueReminderTodo: QuickNoteRecord | null
  statusNotice: import('../core/types.ts').ReadingSpaceStatusNotice | null

  multiTurnClipSessionId: string | null
  transferModal: {
    payload: CrossSpaceTransferPayload
    initialDest?: TransferDestKind
  } | null
  mindMapWritebackModal: MindMapWritebackProposal | null

  totalHighlightsBadge: number
  synapseStagingBadge: number
  refreshTick: number
  toastMessage: string | null

  // Global Neural & Cloud Audio Player State + Microsoft Edge Voice Companion Status
  ttsConfig: TtsEngineConfig
  ttsVoices: Array<{ id: string; name: string; lang: 'zh' | 'en' | 'ja'; gender: 'female' | 'male'; natural?: boolean }>
  edgeCompanion: EdgeCompanionStatus | null
  edgeDisconnectedNotice: boolean
  audioQueueAutoContinue: boolean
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
  charts: { open: false, collapsed: false, pinned: false },
  tools: { open: false, collapsed: false, pinned: false },
  audio: { open: false, collapsed: false, pinned: false },
}

export class ReadingSpaceUiStore {
  private state: ReadingSpaceUiState = {
    presentation: 'workspace',
    uiSkin: readCachedSkin(),
    theme: readCachedTheme(),
    colorMode: readCachedColorMode(),
    heatmapPalette: readCachedHeatmapPalette(),
    iconStyle: readCachedIconStyle(),
    buttonDisplayMode: readCachedButtonDisplayMode(),
    language: i18nStore.getPreference(),
    chatIntegration: null,
    selectionToolbarRows: 'auto',
    navTabOrder: readCachedNavOrder(),
    hiddenNavTabs: readCachedHiddenNavTabs(),
    toolbarHiddenItems: readCachedToolbarHidden(),
    defaultMindCardStyle: readCachedMindCardStyle(),
    archiveViewMode: ((): ArchiveViewMode => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(ARCHIVE_VIEW_MODE_STORAGE_KEY) === 'list'
          ? 'list'
          : 'card'
      } catch {
        return 'card'
      }
    })(),
    archiveCardStyle: ((): ArchiveCardStyle => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(ARCHIVE_CARD_STYLE_STORAGE_KEY) === 'classic'
          ? 'classic'
          : 'gallery'
      } catch {
        return 'gallery'
      }
    })(),
    archiveSortBy: ((): ArchiveSortBy => {
      try {
        const v = typeof localStorage !== 'undefined' ? localStorage.getItem(ARCHIVE_SORT_BY_STORAGE_KEY) : null
        return v === 'createdAt' || v === 'progress' || v === 'noteCount' || v === 'readingTime' || v === 'title'
          ? v
          : 'lastRead'
      } catch {
        return 'lastRead'
      }
    })(),
    archiveSortOrder: ((): SortDirection => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(ARCHIVE_SORT_ORDER_STORAGE_KEY) === 'asc'
          ? 'asc'
          : 'desc'
      } catch {
        return 'desc'
      }
    })(),
    highlightViewMode: 'card',
    highlightSortBy: ((): HighlightSortBy => {
      try {
        const v = typeof localStorage !== 'undefined' ? localStorage.getItem(HIGHLIGHT_SORT_BY_STORAGE_KEY) : null
        return v === 'bookOrder' || v === 'created' || v === 'commentCount' ? v : 'updated'
      } catch {
        return 'updated'
      }
    })(),
    highlightSortOrder: ((): SortDirection => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(HIGHLIGHT_SORT_ORDER_STORAGE_KEY) === 'asc'
          ? 'asc'
          : 'desc'
      } catch {
        return 'desc'
      }
    })(),
    showCardTimestamp: ((): boolean => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(SHOW_CARD_TS_STORAGE_KEY) === 'true'
      } catch {
        return false
      }
    })(),
    highlightCardLayout: ((): HighlightCardLayout => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(HIGHLIGHT_CARD_LAYOUT_STORAGE_KEY) === 'masonry'
          ? 'masonry'
          : 'grid'
      } catch {
        return 'grid'
      }
    })(),
    showCardTags: ((): boolean => {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(SHOW_CARD_TAGS_STORAGE_KEY) === 'true'
      } catch {
        return false
      }
    })(),
    readingStatusStyles: ((): ReadingStatusStylesConfig => {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(READING_STATUS_STYLES_STORAGE_KEY)
          if (raw) return normalizeReadingStatusStyles(JSON.parse(raw))
        }
      } catch {
        /* ignore */
      }
      return { ...DEFAULT_READING_STATUS_STYLES }
    })(),
    homeWidgets: readCachedHomeWidgets(),
    synapseConvertBehavior: readCachedSynapseConvert(),
    miniDockChatCorner: readCachedMiniDockCorner(),
    persistentMiniDock: readCachedPersistentMiniDock(),
    miniPanelPositions: readCachedMiniPanelPositions(),
    pomodoroSoundEnabled: readCachedPomodoroSound(),
    floatingPomodoroOpen: false,
    colorLabels: readCachedColorLabels(),
    highlightPalette: readCachedHighlightPalette(readCachedColorLabels()),
    activeSpace: 'home',
    readerTarget: 'arc-smart-reading',
    readerFocusQuote: null,
    readerPageTarget: null,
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
    mindMapSyncSeq: 0,
    activeMindSelection: null,
    readerAutoMindEnabled: false,
    readerAutoMindTargetMapId: null,
    readerAutoMindStyle: 'highlight',
    readerAutoMindColor: 'yellow',
    readerAutoMindGroupMode: 'selected-node',
    readerAutoMindWriteAction: 'child',
    highlightArchiveFilter: null,
    archiveQuickModal: 'none',
    archiveWeReadImport: null,
    archiveBatchRequested: false,
    backupRestoreRequested: false,
    settingsTarget: null,
    highlightsTarget: null,
    synapseTarget: null,
    chartsTarget: null,
    activeChatSessionId: null,
    sessionVisualWidgets: {},
    dismissedVisualWidgetIds: [],
    starredVisualWidgetIds: [],
    quickHubOpen: false,
    quickHubPinned: false,
    quickHubTab: 'tools',
    quickHubFocusChartId: null,
    miniPanels: structuredClone(DEFAULT_MINI_PANELS),
    miniDockOrder: ['tools', 'synapse', 'charts', 'reader', 'mind', 'query', 'audio'],
    quickQuery: null,
    quickTemplates: CLIENT_DEFAULT_QUICK_TEMPLATES.map((t) => ({ ...t })),
    dshModels: [],
    dshDefaultRoute: null,
    quickQueryUnifiedModel: false,
    quickExplainModelOverride: null,
    quickTranslateModelOverride: null,
    quickQueryModelOverride: null,
    mindMapModelOverride: null,
    aiPrompts: { ...CLIENT_DEFAULT_AI_PROMPTS },
    noteOrganizer: normalizeNoteOrganizerSettings(undefined, DEFAULT_NOTE_ORGANIZER_SETTINGS),
    noteOrganizerEnv: null,
    didaEnabled: false,
    didaAutoSync: false,
    didaSyncUpdates: true,
    didaSyncDelete: false,
    dueReminderTodo: null,
    statusNotice: null,
    multiTurnClipSessionId: null,
    transferModal: null,
    mindMapWritebackModal: null,
    totalHighlightsBadge: 0,
    synapseStagingBadge: 0,
    refreshTick: 0,
    toastMessage: null,
    activeQueryLookupMark: null,
    lookupUndoBanner: null,
    ttsConfig: { ...CLIENT_DEFAULT_TTS_CONFIG },
    ttsVoices: CLIENT_DEFAULT_TTS_VOICES.map((v) => ({ ...v })),
    edgeCompanion: null,
    edgeDisconnectedNotice: false,
    audioQueueAutoContinue: false,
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
  private lookupUndoTimer: ReturnType<typeof setTimeout> | null = null
  private pomodoroInterval: ReturnType<typeof setInterval> | null = null
  private readonly listeners = new Set<() => void>()

  private htmlAudio: HTMLAudioElement | null = null
  private audioAbort: AbortController | null = null
  private playbackToken = 0
  private selectionRowsSave = Promise.resolve()
  private hadActiveEdgeCompanion = false
  private readonly prefetchedBlobs = new Map<string, Promise<string>>()
  private onJumpToDshSessionHandler: ((sessionId: string, turn?: number) => void) | null = null
  private onOpenVisualChartsSidebarHandler: ((opts?: { focusChartId?: string; subTab?: VisualChartSubTab }) => void) | null = null
  private readonly seenVisualWidgetIds = new Map<string, Set<string>>()
  private readonly syncedHistoryWidgetKeys = new Set<string>()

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
      this.showToast(translate(getResolvedLocale(), 'about.runtime.switchSessionToast', { id: sessionId.slice(0, 8) }))
    }
  }

  registerOpenVisualChartsSidebarHandler(fn: (opts?: { focusChartId?: string; subTab?: VisualChartSubTab }) => void): void {
    this.onOpenVisualChartsSidebarHandler = fn
  }

  openVisualChartsSidebar = (opts?: { focusChartId?: string; subTab?: VisualChartSubTab }): void => {
    const seq = (this.state.chartsTarget?.seq ?? 0) + 1
    this.emit({
      chartsTarget: {
        subTab: opts?.subTab ?? 'session',
        focusChartId: opts?.focusChartId,
        seq,
      },
    })
    if (this.onOpenVisualChartsSidebarHandler) {
      this.onOpenVisualChartsSidebarHandler(opts)
    }
  }

  isVisualWidgetDismissed = (rawId: string): boolean => {
    const clean = rawId.trim()
    if (!clean) return false
    const stripped = clean.startsWith('vchart-') ? clean.slice('vchart-'.length) : clean
    const list = this.state.dismissedVisualWidgetIds
    return list.includes(clean) || list.includes(stripped) || list.includes(`vchart-${stripped}`)
  }

  isVisualWidgetStarred = (rawId: string): boolean => {
    const clean = rawId.trim()
    if (!clean) return false
    const stripped = clean.startsWith('vchart-') ? clean.slice('vchart-'.length) : clean
    const list = this.state.starredVisualWidgetIds
    return list.includes(clean) || list.includes(stripped) || list.includes(`vchart-${stripped}`)
  }

  syncVisualChartCatalogMeta = (
    charts: readonly VisualChartDoc[],
    dismissedIds?: readonly string[],
  ): void => {
    const starredSet = new Set<string>()
    for (const c of charts) {
      if (c.starred !== false) {
        starredSet.add(c.id)
        if (c.id.startsWith('vchart-')) starredSet.add(c.id.slice('vchart-'.length))
      }
    }
    const nextStarred = Array.from(starredSet)
    const patch: Partial<ReadingSpaceUiState> = { starredVisualWidgetIds: nextStarred }
    if (dismissedIds) {
      this.applyDismissedIdsIntoPatch(dismissedIds, patch)
    }
    this.emit(patch)
  }

  private applyDismissedIdsIntoPatch(
    ids: readonly string[],
    patch: Partial<ReadingSpaceUiState>,
  ): void {
    const set = new Set(this.state.dismissedVisualWidgetIds)
    for (const raw of ids) {
      const clean = String(raw ?? '').trim()
      if (!clean) continue
      const stripped = clean.startsWith('vchart-') ? clean.slice('vchart-'.length) : clean
      set.add(clean)
      set.add(stripped)
      set.add(`vchart-${stripped}`)
    }
    const nextDismissed = Array.from(set)
    patch.dismissedVisualWidgetIds = nextDismissed
    const nextMap: Record<string, SessionVisualWidgetItem[]> = {}
    let pruned = false
    for (const [sid, list] of Object.entries(this.state.sessionVisualWidgets)) {
      const kept = list.filter((w) => !set.has(w.id) && !set.has(`vchart-${w.id}`))
      if (kept.length !== list.length) pruned = true
      nextMap[sid] = kept
    }
    if (pruned) patch.sessionVisualWidgets = nextMap
  }

  setDismissedVisualWidgetIds = (ids: readonly string[]): void => {
    const patch: Partial<ReadingSpaceUiState> = {}
    this.applyDismissedIdsIntoPatch(ids, patch)
    this.emit(patch)
  }

  dismissVisualWidgets = async (idOrIds: string | readonly string[]): Promise<boolean> => {
    const targets = (Array.isArray(idOrIds) ? idOrIds : [idOrIds])
      .map((x) => String(x ?? '').trim())
      .filter(Boolean)
    if (targets.length === 0) return false
    try {
      const res =
        targets.length === 1
          ? await rsApi.deleteVisualChart(targets[0])
          : await rsApi.batchDeleteVisualCharts(targets)
      this.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds ?? targets)
      this.bumpRefresh()
      this.showToast(translate(getResolvedLocale(), 'about.runtime.chartDeleted'))
      return true
    } catch (error) {
      this.showToast(
        error instanceof Error ? error.message : translate(getResolvedLocale(), 'about.runtime.chartDeleteFailed'),
      )
      return false
    }
  }

  setActiveChatSessionId = (sessionId: string | undefined): void => {
    const next = sessionId?.trim() || null
    if (this.state.activeChatSessionId !== next) {
      this.emit({ activeChatSessionId: next })
    }
  }

  setQuickHubOpen = (open: boolean): void => {
    if (this.state.quickHubOpen !== open) {
      this.emit({ quickHubOpen: open })
    }
  }

  setQuickHubPinned = (pinned: boolean): void => {
    if (this.state.quickHubPinned !== pinned) {
      this.emit({ quickHubPinned: pinned })
    }
  }

  setQuickHubTab = (tab: 'tools' | 'synapse' | 'charts', focusChartId?: string | null): void => {
    this.emit({
      quickHubTab: tab,
      ...(focusChartId !== undefined ? { quickHubFocusChartId: focusChartId } : {}),
    })
  }

  dockQuickHubTabToCorner = (tab: 'tools' | 'synapse' | 'charts' = this.state.quickHubTab): void => {
    const panelId: MiniDockPanelId =
      tab === 'synapse' ? 'synapse' : tab === 'charts' ? 'charts' : 'tools'
    const cur = this.state.miniPanels[panelId]
    this.emit({
      quickHubOpen: false,
      miniPanels: {
        ...this.state.miniPanels,
        [panelId]: { ...cur, open: true, collapsed: false },
      },
    })
  }

  openQuickHubForChart = (focusChartId?: string): void => {
    this.emit({
      quickHubOpen: true,
      quickHubTab: 'charts',
      quickHubFocusChartId: focusChartId ?? null,
    })
  }

  syncTurnVisualWidgets = (
    sessionId: string,
    turn: number,
    widgets: readonly VisualReplyTurnPayload[],
    options?: { allowAutoReveal?: boolean },
  ): void => {
    if (!sessionId) return
    const prevList = this.state.sessionVisualWidgets[sessionId] ?? []
    const otherTurns = prevList.filter((item) => item.turn !== turn && !this.isVisualWidgetDismissed(item.id))
    const nextForTurn: SessionVisualWidgetItem[] = widgets
      .filter((w) => !this.isVisualWidgetDismissed(w.id))
      .map((w) => ({
        ...w,
        sessionId,
        turn,
      }))
    const merged = [...otherTurns, ...nextForTurn].sort((a, b) => a.turn - b.turn || a.seq - b.seq)

    // Module H1: Idempotent background backfill of session widgets into standalone history (`starred: false`)
    if (
      typeof window !== 'undefined' &&
      nextForTurn.length > 0 &&
      normalizeChatIntegration(this.state.chatIntegration).visualAutoSaveHistory !== false
    ) {
      const unsynced = nextForTurn.filter((item) => {
        const key = `${sessionId}:${item.turn}:${item.id}`
        if (this.syncedHistoryWidgetKeys.has(key)) return false
        this.syncedHistoryWidgetKeys.add(key)
        return true
      })
      if (unsynced.length > 0) {
        void rsApi
          .syncVisualChartHistoryBatch(
            unsynced.map((u) => ({
              id: u.id,
              title: u.title,
              summary: u.summary,
              kind: u.kind,
              widgetCode: u.widgetCode,
              sessionId: u.sessionId,
              turn: u.turn,
              createdAt: u.createdAt,
            })),
          )
          .then((res) => {
            this.syncVisualChartCatalogMeta(res.visualCharts, res.dismissedVisualWidgetIds)
            if (res.syncedCount > 0) this.bumpRefresh()
          })
          .catch(() => {
            for (const item of unsynced) this.syncedHistoryWidgetKeys.delete(`${sessionId}:${item.turn}:${item.id}`)
          })
      }
    }

    const sameLength = merged.length === prevList.length
    const unchanged =
      sameLength &&
      merged.every(
        (item, idx) =>
          item.id === prevList[idx]?.id &&
          item.seq === prevList[idx]?.seq &&
          item.widgetCode === prevList[idx]?.widgetCode,
      )

    let seen = this.seenVisualWidgetIds.get(sessionId)
    if (!seen) {
      seen = new Set<string>()
      this.seenVisualWidgetIds.set(sessionId, seen)
    }
    let newestLiveWidget: SessionVisualWidgetItem | undefined
    const now = Date.now()
    for (const item of nextForTurn) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        if (options?.allowAutoReveal !== false && now - item.createdAt < 45_000) {
          newestLiveWidget = item
        }
      }
    }

    const patch: Partial<ReadingSpaceUiState> = {}
    if (!unchanged) {
      patch.sessionVisualWidgets = {
        ...this.state.sessionVisualWidgets,
        [sessionId]: merged,
      }
    }
    if (this.state.activeChatSessionId === null) {
      patch.activeChatSessionId = sessionId
    }

    if (newestLiveWidget && (this.state.activeChatSessionId ?? sessionId) === sessionId) {
      const ci = normalizeChatIntegration(this.state.chatIntegration)
      if (ci.visualReplyPlacement === 'sidebar_tab' && ci.visualAutoOpenSidebar) {
        if (Object.keys(patch).length > 0) this.emit(patch)
        this.openVisualChartsSidebar({ focusChartId: newestLiveWidget.id, subTab: 'session' })
        return
      }
      if (ci.visualReplyPlacement === 'quick_hub' && ci.visualAutoOpenQuickHub) {
        patch.quickHubOpen = true
        patch.quickHubTab = 'charts'
        patch.quickHubFocusChartId = newestLiveWidget.id
      }
    }

    if (Object.keys(patch).length > 0) {
      this.emit(patch)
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

  setUiSkin = (skin: RsSkinId, autoMatchTheme = false): RsThemeId => {
    const valid: RsSkinId = skin === 'nebula' || skin === 'feather' ? skin : 'classic'
    const recommendedTheme: RsThemeId =
      valid === 'nebula' ? 'emerald-mint' : valid === 'feather' ? 'yunmoor-blue' : 'editorial-ink'
    const nextTheme = autoMatchTheme ? recommendedTheme : this.state.theme
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SKIN_STORAGE_KEY, valid)
        if (autoMatchTheme) localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
      }
    } catch {
      /* ignore */
    }
    if (this.state.uiSkin !== valid || this.state.theme !== nextTheme) {
      this.emit({ uiSkin: valid, theme: nextTheme })
    }
    return nextTheme
  }

  setTheme = (theme: RsThemeId): void => {
    const valid: RsThemeId =
      theme === 'linear-slate' ||
      theme === 'warm-craft' ||
      theme === 'violet-ink' ||
      theme === 'emerald-mint' ||
      theme === 'yunmoor-blue' ||
      theme === 'amber-gilt'
        ? theme
        : 'editorial-ink'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.theme !== valid) this.emit({ theme: valid })
  }

  setHeatmapPalette = (palette: HeatmapPaletteId, persist = true): void => {
    const valid: HeatmapPaletteId =
      palette === 'ocean' ||
      palette === 'amber' ||
      palette === 'twilight' ||
      palette === 'coral' ||
      palette === 'theme'
        ? palette
        : 'forest'
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HEATMAP_PALETTE_STORAGE_KEY, valid)
      }
    } catch {
      /* ignore */
    }
    if (this.state.heatmapPalette !== valid) this.emit({ heatmapPalette: valid })
    if (persist) {
      void rsApi.updateConfig({ heatmapPalette: valid }).catch(() => {})
    }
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

  setChatIntegration = (chatIntegration: ChatIntegrationSettings): void => {
    this.emit({ chatIntegration })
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

  setLanguage = (language: LanguagePreference, persist = true): void => {
    const valid: LanguagePreference =
      language === 'zh-CN' || language === 'en' || language === 'ja' ? language : 'auto'
    i18nStore.setPreference(valid)
    if (this.state.language !== valid) this.emit({ language: valid })
    if (persist) {
      void rsApi.updateConfig({ language: valid }).catch(() => {})
    }
  }

  setSelectionToolbarRows = (selectionToolbarRows: SelectionToolbarRows = 'auto'): void => {
    if (this.state.selectionToolbarRows !== selectionToolbarRows) this.emit({ selectionToolbarRows })
  }

  saveSelectionToolbarRows = (rows: SelectionToolbarRows): void => {
    this.selectionRowsSave = this.selectionRowsSave.then(async () => {
      const { config } = await rsApi.updateConfig({ selectionToolbarRows: rows })
      this.setSelectionToolbarRows(config.selectionToolbarRows)
    }).catch((error: unknown) => {
      this.showToast(
        error instanceof Error ? error.message : translate(getResolvedLocale(), 'about.runtime.selectionRowsSaveFailed'),
      )
    })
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

  resetAllToolbars = (): void => {
    const empty: Partial<Record<ToolbarId, string[]>> = {}
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TOOLBAR_HIDDEN_STORAGE_KEY, JSON.stringify(empty))
      }
    } catch {
      /* ignore */
    }
    this.emit({ toolbarHiddenItems: empty, selectionToolbarRows: 'auto' })
    void rsApi.updateConfig({ toolbarHiddenItems: empty, selectionToolbarRows: 'auto' }).catch(() => {})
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

  setHomeWidgets = (widgets: HomeWidgetLayoutItem[], persist = true): void => {
    const normalized = normalizeClientHomeWidgets(widgets)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HOME_WIDGETS_STORAGE_KEY, JSON.stringify(normalized))
      }
    } catch {
      /* ignore */
    }
    this.emit({ homeWidgets: normalized })
    if (persist) {
      void rsApi.updateConfig({ homeWidgets: normalized }).catch(() => {})
    }
  }

  setSynapseConvertBehavior = (behavior: SynapseConvertBehavior, persist = true): void => {
    const valid: SynapseConvertBehavior = behavior === 'move' || behavior === 'keep' ? behavior : 'ask'
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SYNAPSE_CONVERT_STORAGE_KEY, valid)
      }
    } catch {
      /* ignore */
    }
    this.emit({ synapseConvertBehavior: valid })
    if (persist) {
      void rsApi.updateConfig({ synapseConvertBehavior: valid }).catch(() => {})
    }
  }

  setMiniDockChatCorner = (corner: MiniDockChatCorner, persist = true): void => {
    const valid: MiniDockChatCorner =
      corner === 'top-right' || corner === 'bottom-left' || corner === 'top-left' ? corner : 'bottom-right'
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MINIDOCK_CORNER_STORAGE_KEY, valid)
      }
    } catch {
      /* ignore */
    }
    this.emit({ miniDockChatCorner: valid })
    if (persist) {
      void rsApi.updateConfig({ miniDockChatCorner: valid }).catch(() => {})
    }
  }

  setPersistentMiniDock = (enabled: boolean, persist = true): void => {
    const valid = Boolean(enabled)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MINIDOCK_PERSIST_STORAGE_KEY, String(valid))
      }
    } catch {
      /* ignore */
    }
    this.emit({ persistentMiniDock: valid })
    if (persist) {
      void rsApi.updateConfig({ persistentMiniDock: valid }).catch(() => {})
    }
  }

  setReaderAutoMindEnabled = (enabled: boolean, targetMapId?: string | null): void => {
    this.emit({
      readerAutoMindEnabled: Boolean(enabled),
      ...(targetMapId !== undefined ? { readerAutoMindTargetMapId: targetMapId } : {}),
    })
  }

  setReaderAutoMindTargetMapId = (targetMapId: string | null): void => {
    this.emit({ readerAutoMindTargetMapId: targetMapId })
  }

  setReaderAutoMindPrefs = (
    patch: {
      style?: AnnotationStyle
      color?: HighlightColor
      groupMode?: ExcerptAutoMindGroupMode
      writeAction?: ExcerptAutoMindWriteAction
    },
    persist = true,
  ): void => {
    const next: Partial<ReadingSpaceUiState> = {}
    const cfgPatch: {
      readerAutoMindStyle?: AnnotationStyle
      readerAutoMindColor?: HighlightColor
      readerAutoMindGroupMode?: ExcerptAutoMindGroupMode
      readerAutoMindWriteAction?: ExcerptAutoMindWriteAction
    } = {}
    if (patch.style) {
      next.readerAutoMindStyle = patch.style
      cfgPatch.readerAutoMindStyle = patch.style
    }
    if (patch.color) {
      next.readerAutoMindColor = patch.color
      cfgPatch.readerAutoMindColor = patch.color
    }
    if (patch.groupMode) {
      next.readerAutoMindGroupMode = patch.groupMode
      cfgPatch.readerAutoMindGroupMode = patch.groupMode
    }
    if (patch.writeAction) {
      next.readerAutoMindWriteAction = patch.writeAction
      cfgPatch.readerAutoMindWriteAction = patch.writeAction
    }
    if (Object.keys(next).length > 0) {
      this.emit(next)
      if (persist) {
        void rsApi.updateConfig(cfgPatch).catch(() => {})
      }
    }
  }

  setActiveMindSelection = (sel: { mindMapId: string; nodeId: string; nodeText: string } | null): void => {
    const cur = this.state.activeMindSelection
    if (
      cur?.mindMapId === sel?.mindMapId &&
      cur?.nodeId === sel?.nodeId &&
      cur?.nodeText === sel?.nodeText
    ) {
      return
    }
    this.emit({ activeMindSelection: sel })
  }

  setMiniPanelPosition = (id: MiniDockPanelId, pos: MiniPanelLayout | null): void => {
    const next = { ...(this.state.miniPanelPositions ?? {}) }
    if (pos) next[id] = { ...next[id], ...pos }
    else delete next[id]
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MINIPANEL_POS_STORAGE_KEY, JSON.stringify(next))
      }
    } catch {
      /* ignore */
    }
    this.emit({ miniPanelPositions: next })
  }

  setPomodoroSoundEnabled = (enabled: boolean, persist = true): void => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(POMODORO_SOUND_STORAGE_KEY, String(Boolean(enabled)))
      }
    } catch {
      /* ignore */
    }
    this.emit({ pomodoroSoundEnabled: Boolean(enabled) })
    if (persist) {
      void rsApi.updateConfig({ pomodoroSoundEnabled: Boolean(enabled) }).catch(() => {})
    }
  }

  setFloatingPomodoroOpen = (open: boolean): void => {
    this.emit({ floatingPomodoroOpen: Boolean(open) })
  }

  bindPomodoroArchive = (archiveId: string | null, title?: string | null): void => {
    this.emit({
      pomodoro: {
        ...this.state.pomodoro,
        boundArchiveId: archiveId || null,
        boundArchiveTitle: title || null,
      },
    })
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
    const wasActivated = this.hadActiveEdgeCompanion || Boolean(this.state.edgeCompanion?.activated)
    if (status?.activated) {
      this.hadActiveEdgeCompanion = true
      this.emit({
        edgeCompanion: status,
        edgeDisconnectedNotice: false,
        ...(status.voices?.length ? { ttsVoices: status.voices } : {}),
      })
      return
    }
    if (wasActivated && status && !status.activated && (this.state.ttsConfig?.provider ?? 'edge') === 'edge') {
      this.hadActiveEdgeCompanion = false
      this.emit({
        edgeCompanion: status,
        edgeDisconnectedNotice: true,
      })
      this.showToast(translate(getResolvedLocale(), 'about.runtime.edgeDisconnectedToast'))
      return
    }
    this.emit({
      edgeCompanion: status,
      ...(status?.voices?.length ? { ttsVoices: status.voices } : {}),
    })
  }

  dismissEdgeDisconnectedNotice = (): void => {
    if (this.state.edgeDisconnectedNotice) {
      this.emit({ edgeDisconnectedNotice: false })
    }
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
    if (!canUseLocalEdgeCompanion()) {
      this.showToast(translate(getResolvedLocale(), 'about.runtime.webEdgeUnsupportedToast'))
      return null
    }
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
  setStatusNotice = (notice: ReadingSpaceUiState['statusNotice']): void => {
    this.emit({ statusNotice: notice })
  }

  syncRuntimeConfig = (
    tts?: Partial<TtsEngineConfig> | null,
    ttsRate?: number | null,
    quickTemplates?: QuickQueryTemplate[] | null,
    ttsVoices?: Array<{ id: string; name: string; lang: 'zh' | 'en' | 'ja'; gender: 'female' | 'male' }> | null,
    extras?: {
      dshModels?: DshConfiguredModelOption[]
      dshDefaultRoute?: DshModelRoute | null
      quickQueryUnifiedModel?: boolean
      quickExplainModelOverride?: DshModelRoute | null
      quickTranslateModelOverride?: DshModelRoute | null
      quickQueryModelOverride?: DshModelRoute | null
      mindMapModelOverride?: DshModelRoute | null
      aiPrompts?: Partial<AiPromptsConfig> | null
      noteOrganizer?: Partial<NoteOrganizerSettings> | null
      audioQueueAutoContinue?: boolean
      didaEnabled?: boolean
      didaAutoSync?: boolean
      didaSyncUpdates?: boolean
      didaSyncDelete?: boolean
      navTabOrder?: SpaceId[]
      hiddenNavTabs?: SpaceId[]
      toolbarHiddenItems?: Partial<Record<ToolbarId, string[]>>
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
      readingStatusStyles?: ReadingStatusStylesConfig
      homeWidgets?: HomeWidgetLayoutItem[]
      synapseConvertBehavior?: SynapseConvertBehavior
      miniDockChatCorner?: MiniDockChatCorner
      persistentMiniDock?: boolean
      readerAutoMindStyle?: AnnotationStyle
      readerAutoMindColor?: HighlightColor
      readerAutoMindGroupMode?: ExcerptAutoMindGroupMode
      readerAutoMindWriteAction?: ExcerptAutoMindWriteAction
      pomodoroSoundEnabled?: boolean
      uiSkin?: RsSkinId
      heatmapPalette?: HeatmapPaletteId
      language?: LanguagePreference
    },
  ): void => {
    if (extras?.language) {
      i18nStore.setPreference(extras.language)
    }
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
      ...(extras?.quickQueryUnifiedModel !== undefined
        ? { quickQueryUnifiedModel: Boolean(extras.quickQueryUnifiedModel) }
        : {}),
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
      ...(extras?.noteOrganizer
        ? { noteOrganizer: normalizeNoteOrganizerSettings(extras.noteOrganizer, this.state.noteOrganizer) }
        : {}),
      ...(extras?.audioQueueAutoContinue !== undefined
        ? { audioQueueAutoContinue: Boolean(extras.audioQueueAutoContinue) }
        : {}),
      ...(extras?.didaEnabled !== undefined ? { didaEnabled: extras.didaEnabled } : {}),
      ...(extras?.didaAutoSync !== undefined ? { didaAutoSync: extras.didaAutoSync } : {}),
      ...(extras?.didaSyncUpdates !== undefined ? { didaSyncUpdates: extras.didaSyncUpdates } : {}),
      ...(extras?.didaSyncDelete !== undefined ? { didaSyncDelete: extras.didaSyncDelete } : {}),
      ...(extras?.navTabOrder ? { navTabOrder: normalizeClientNavTabOrder(extras.navTabOrder) } : {}),
      ...(extras?.hiddenNavTabs ? { hiddenNavTabs: normalizeClientHiddenNavTabs(extras.hiddenNavTabs) } : {}),
      ...(extras?.toolbarHiddenItems ? { toolbarHiddenItems: extras.toolbarHiddenItems } : {}),
      ...(extras?.defaultMindCardStyle ? { defaultMindCardStyle: extras.defaultMindCardStyle } : {}),
      ...(extras?.archiveViewMode ? { archiveViewMode: extras.archiveViewMode } : {}),
      ...(extras?.archiveCardStyle ? { archiveCardStyle: extras.archiveCardStyle } : {}),
      ...(extras?.archiveSortBy ? { archiveSortBy: extras.archiveSortBy } : {}),
      ...(extras?.archiveSortOrder ? { archiveSortOrder: extras.archiveSortOrder } : {}),
      ...(extras?.highlightSortBy ? { highlightSortBy: extras.highlightSortBy } : {}),
      ...(extras?.highlightViewMode ? { highlightViewMode: extras.highlightViewMode } : {}),
      ...(extras?.highlightCardLayout ? { highlightCardLayout: extras.highlightCardLayout } : {}),
      ...(extras?.highlightSortOrder ? { highlightSortOrder: extras.highlightSortOrder } : {}),
      ...(extras?.showCardTimestamp !== undefined ? { showCardTimestamp: Boolean(extras.showCardTimestamp) } : {}),
      ...(extras?.showCardTags !== undefined ? { showCardTags: Boolean(extras.showCardTags) } : {}),
      ...(extras?.readingStatusStyles ? { readingStatusStyles: normalizeReadingStatusStyles(extras.readingStatusStyles) } : {}),
      ...(extras?.homeWidgets ? { homeWidgets: normalizeClientHomeWidgets(extras.homeWidgets) } : {}),
      ...(extras?.synapseConvertBehavior ? { synapseConvertBehavior: extras.synapseConvertBehavior } : {}),
      ...(extras?.miniDockChatCorner ? { miniDockChatCorner: extras.miniDockChatCorner } : {}),
      ...(extras?.persistentMiniDock !== undefined
        ? { persistentMiniDock: Boolean(extras.persistentMiniDock) }
        : {}),
      ...(extras?.readerAutoMindStyle ? { readerAutoMindStyle: extras.readerAutoMindStyle } : {}),
      ...(extras?.readerAutoMindColor ? { readerAutoMindColor: extras.readerAutoMindColor } : {}),
      ...(extras?.readerAutoMindGroupMode ? { readerAutoMindGroupMode: extras.readerAutoMindGroupMode } : {}),
      ...(extras?.readerAutoMindWriteAction ? { readerAutoMindWriteAction: extras.readerAutoMindWriteAction } : {}),
      ...(extras?.pomodoroSoundEnabled !== undefined
        ? { pomodoroSoundEnabled: Boolean(extras.pomodoroSoundEnabled) }
        : {}),
      ...(extras?.uiSkin ? { uiSkin: extras.uiSkin } : {}),
      ...(extras?.heatmapPalette ? { heatmapPalette: extras.heatmapPalette } : {}),
      ...(extras?.language ? { language: extras.language } : {}),
    })
  }

  setArchiveViewMode = (mode: ArchiveViewMode, persist = true): void => {
    const valid: ArchiveViewMode = mode === 'list' ? 'list' : 'card'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ARCHIVE_VIEW_MODE_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.archiveViewMode !== valid) this.emit({ archiveViewMode: valid })
    if (persist) void rsApi.updateConfig({ archiveViewMode: valid }).catch(() => {})
  }

  setHighlightViewMode = (mode: ArchiveViewMode, persist = true): void => {
    if (this.state.highlightViewMode !== mode) this.emit({ highlightViewMode: mode })
    if (persist) {
      void rsApi
        .updateConfig({ highlightViewMode: mode })
        .catch(() => this.showToast(translate(getResolvedLocale(), 'about.runtime.highlightViewSaveFailed')))
    }
  }

  setArchiveCardStyle = (style: ArchiveCardStyle, persist = true): void => {
    const valid: ArchiveCardStyle = style === 'classic' ? 'classic' : 'gallery'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ARCHIVE_CARD_STYLE_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.archiveCardStyle !== valid) this.emit({ archiveCardStyle: valid })
    if (persist) void rsApi.updateConfig({ archiveCardStyle: valid }).catch(() => {})
  }

  setArchiveSortPrefs = (sortBy: ArchiveSortBy, sortOrder: SortDirection, persist = true): void => {
    const validOrder: SortDirection = sortOrder === 'asc' ? 'asc' : 'desc'
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ARCHIVE_SORT_BY_STORAGE_KEY, sortBy)
        localStorage.setItem(ARCHIVE_SORT_ORDER_STORAGE_KEY, validOrder)
      }
    } catch {
      /* ignore */
    }
    if (this.state.archiveSortBy !== sortBy || this.state.archiveSortOrder !== validOrder) {
      this.emit({ archiveSortBy: sortBy, archiveSortOrder: validOrder })
    }
    if (persist) {
      void rsApi.updateConfig({ archiveSortBy: sortBy, archiveSortOrder: validOrder }).catch(() => {})
    }
  }

  setHighlightSortPrefs = (sortBy: HighlightSortBy, sortOrder: SortDirection, persist = true): void => {
    const validOrder: SortDirection = sortOrder === 'asc' ? 'asc' : 'desc'
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HIGHLIGHT_SORT_BY_STORAGE_KEY, sortBy)
        localStorage.setItem(HIGHLIGHT_SORT_ORDER_STORAGE_KEY, validOrder)
      }
    } catch {
      /* ignore */
    }
    if (this.state.highlightSortBy !== sortBy || this.state.highlightSortOrder !== validOrder) {
      this.emit({ highlightSortBy: sortBy, highlightSortOrder: validOrder })
    }
    if (persist) {
      void rsApi.updateConfig({ highlightSortBy: sortBy, highlightSortOrder: validOrder }).catch(() => {})
    }
  }

  setShowCardTimestamp = (show: boolean, persist = true): void => {
    const valid = Boolean(show)
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SHOW_CARD_TS_STORAGE_KEY, String(valid))
    } catch {
      /* ignore */
    }
    if (this.state.showCardTimestamp !== valid) this.emit({ showCardTimestamp: valid })
    if (persist) void rsApi.updateConfig({ showCardTimestamp: valid }).catch(() => {})
  }

  setHighlightCardLayout = (layout: HighlightCardLayout, persist = true): void => {
    const valid: HighlightCardLayout = layout === 'masonry' ? 'masonry' : 'grid'
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(HIGHLIGHT_CARD_LAYOUT_STORAGE_KEY, valid)
    } catch {
      /* ignore */
    }
    if (this.state.highlightCardLayout !== valid) this.emit({ highlightCardLayout: valid })
    if (persist) void rsApi.updateConfig({ highlightCardLayout: valid }).catch(() => {})
  }

  setShowCardTags = (show: boolean, persist = true): void => {
    const valid = Boolean(show)
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SHOW_CARD_TAGS_STORAGE_KEY, String(valid))
    } catch {
      /* ignore */
    }
    if (this.state.showCardTags !== valid) this.emit({ showCardTags: valid })
    if (persist) void rsApi.updateConfig({ showCardTags: valid }).catch(() => {})
  }

  setReadingStatusStyles = (styles: Partial<ReadingStatusStylesConfig>, persist = true): void => {
    const merged = normalizeReadingStatusStyles({
      ...this.state.readingStatusStyles,
      ...styles,
    })
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(READING_STATUS_STYLES_STORAGE_KEY, JSON.stringify(merged))
      }
    } catch {
      /* ignore */
    }
    this.emit({ readingStatusStyles: merged })
    if (persist) void rsApi.updateConfig({ readingStatusStyles: merged }).catch(() => {})
  }

  setQuickQueryUnifiedModelLocal = (enabled: boolean): void => {
    this.emit({ quickQueryUnifiedModel: Boolean(enabled) })
  }

  setAudioQueueAutoContinueLocal = (enabled: boolean): void => {
    this.emit({ audioQueueAutoContinue: Boolean(enabled) })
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

  openArchiveImportModal = (modal: 'url' | 'create' | 'weread' = 'url', weRead?: ReadingSpaceUiState['archiveWeReadImport']): void => {
    this.emit({
      activeSpace: 'archive',
      archiveQuickModal: modal,
      archiveWeReadImport: modal === 'weread' ? weRead ?? null : null,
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
      this.emit({ archiveQuickModal: 'none', archiveWeReadImport: null })
    }
  }

  openArchiveBatch = (): void => this.emit({ activeSpace: 'archive', archiveBatchRequested: true })
  consumeArchiveBatch = (): void => this.emit({ archiveBatchRequested: false })

  openBackupRestore = (): void => this.emit({ activeSpace: 'data', backupRestoreRequested: true })
  consumeBackupRestore = (): void => this.emit({ backupRestoreRequested: false })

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
      readerPageTarget: null,
    })
  }

  navigateToEssenceDoc = (archiveId: string, focusQuote?: string): void => {
    const clean = archiveId.trim()
    if (!clean) return
    this.navigateToReader(`essence:${clean}`, focusQuote)
  }

  setNoteOrganizer = (settings: NoteOrganizerSettings): void => {
    this.emit({ noteOrganizer: normalizeNoteOrganizerSettings(settings, this.state.noteOrganizer) })
  }

  setNoteOrganizerEnv = (env: NoteOrganizerEnvStatus | null): void => {
    this.emit({ noteOrganizerEnv: env })
  }

  navigateToBookHighlights = (archiveId: string | null): void => {
    const seq = (this.state.highlightsTarget?.seq ?? 0) + 1
    this.emit({
      activeSpace: 'highlights',
      highlightArchiveFilter: archiveId,
      highlightsTarget: { subView: 'cards', archiveId, tagFilter: '', seq },
    })
  }

  navigateToHighlights = (opts: {
    subView?: 'cards' | 'vocab'
    tagFilter?: string
    focusHighlightId?: string
    archiveId?: string | null
  }): void => {
    const seq = (this.state.highlightsTarget?.seq ?? 0) + 1
    this.emit({
      activeSpace: 'highlights',
      ...(opts.archiveId !== undefined ? { highlightArchiveFilter: opts.archiveId } : {}),
      highlightsTarget: { ...opts, seq },
    })
  }

  navigateToSettings = (
    tab: SettingsTabId,
    opts?: Pick<SettingsDeepLinkTarget, 'ttsSubTab' | 'focusSection'>,
  ): void => {
    const seq = (this.state.settingsTarget?.seq ?? 0) + 1
    this.emit({
      activeSpace: 'settings',
      settingsTarget: { tab, ...opts, seq },
    })
  }

  navigateToQuickNote = (focusNoteId: string, kind?: 'note' | 'todo'): void => {
    const seq = (this.state.synapseTarget?.seq ?? 0) + 1
    this.emit({
      activeSpace: 'synapse',
      synapseTarget: { focusNoteId, kind, seq },
    })
  }

  navigateToMindMap = (mindMapId: string, focusNodeId?: string): void => {
    this.emit({
      activeSpace: 'mind',
      selectedMindMapId: mindMapId,
      focusedMindNodeId: focusNodeId ?? null,
      mindMapSyncSeq: this.state.mindMapSyncSeq + 1,
    })
  }

  navigateToVisualCharts = (opts?: {
    subTab?: VisualChartSubTab
    openImporter?: boolean
    focusChartId?: string
    tagFilter?: string
  }): void => {
    const seq = (this.state.chartsTarget?.seq ?? 0) + 1
    this.emit({
      activeSpace: 'charts',
      chartsTarget: {
        subTab: opts?.subTab,
        openImporter: opts?.openImporter,
        focusChartId: opts?.focusChartId,
        tagFilter: opts?.tagFilter,
        seq,
      },
    })
  }

  selectMindMapInPlace = (mindMapId: string, focusNodeId?: string): void => {
    this.emit({
      selectedMindMapId: mindMapId,
      focusedMindNodeId: focusNodeId ?? null,
      mindMapSyncSeq: this.state.mindMapSyncSeq + 1,
    })
  }

  notifyMindMapMutated = (mindMapId?: string, focusNodeId?: string): void => {
    this.emit({
      ...(mindMapId ? { selectedMindMapId: mindMapId } : {}),
      ...(focusNodeId !== undefined ? { focusedMindNodeId: focusNodeId } : {}),
      mindMapSyncSeq: this.state.mindMapSyncSeq + 1,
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
      mindMapSyncSeq: this.state.mindMapSyncSeq + 1,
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

  openReaderInMiniPanel = (target: string, focusQuote?: string, options?: { pageNumber?: number; fromChat?: boolean }): void => {
    if (target.startsWith('dsh-session://')) {
      const sid = target.slice('dsh-session://'.length).split('#')[0]
      this.jumpToDshSession(sid)
      return
    }
    const pageNumber = options?.pageNumber
    const readerPageTarget = typeof pageNumber === 'number' && Number.isSafeInteger(pageNumber) && pageNumber > 0
      ? { archiveId: target, pageNumber }
      : null
    if (this.state.activeSpace === 'reader' && !options?.fromChat) {
      this.emit({ readerTarget: target, readerFocusQuote: focusQuote ?? null, readerPageTarget })
      return
    }
    this.emit({
      readerTarget: target,
      readerFocusQuote: focusQuote ?? null,
      readerPageTarget,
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
            : targetMiniId === 'charts'
              ? 'charts'
              : targetMiniId === 'audio'
                ? 'audio'
                : prevMain

    if (nextMainSpace === prevMain) return

    const nextMiniPanels = { ...this.state.miniPanels }
    nextMiniPanels[targetMiniId] = { ...nextMiniPanels[targetMiniId], open: false }

    if (
      prevMain === 'reader' ||
      prevMain === 'mind' ||
      prevMain === 'synapse' ||
      prevMain === 'charts' ||
      prevMain === 'audio'
    ) {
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

  openTransferModal = (
    payload: CrossSpaceTransferPayload,
    initialDest: TransferDestKind = 'mind',
  ): void => {
    this.emit({ transferModal: { payload, initialDest } })
  }

  closeTransferModal = (): void => {
    if (this.state.transferModal) {
      this.emit({ transferModal: null })
    }
  }

  openMindMapWritebackModal = (proposal: MindMapWritebackProposal): void => {
    this.emit({ mindMapWritebackModal: proposal })
  }

  closeMindMapWritebackModal = (): void => {
    if (this.state.mindMapWritebackModal) {
      this.emit({ mindMapWritebackModal: null })
    }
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

  setActiveQueryLookupMark = (mark: LookupMarkRecord | null): void => {
    const prev = this.state.activeQueryLookupMark
    if (
      prev?.id === mark?.id &&
      prev?.inVocabBook === mark?.inVocabBook &&
      prev?.updatedAt === mark?.updatedAt
    ) {
      return
    }
    this.emit({ activeQueryLookupMark: mark })
  }

  showLookupUndoBanner = (label: string, records: LookupMarkRecord[], filePath?: string): void => {
    if (!records.length) return
    if (this.lookupUndoTimer) clearTimeout(this.lookupUndoTimer)
    this.emit({ lookupUndoBanner: { label, records, filePath } })
    this.lookupUndoTimer = setTimeout(() => {
      this.lookupUndoTimer = null
      this.emit({ lookupUndoBanner: null })
    }, 5000)
  }

  dismissLookupUndoBanner = (): void => {
    if (this.lookupUndoTimer) clearTimeout(this.lookupUndoTimer)
    this.lookupUndoTimer = null
    if (this.state.lookupUndoBanner) {
      this.emit({ lookupUndoBanner: null })
    }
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
        if (this.state.pomodoroSoundEnabled) {
          playGentlePomodoroChime()
        }
        this.emit({
          pomodoro: {
            ...p,
            phase: nextPhase,
            secondsLeft: breakMins * 60,
            totalSeconds: breakMins * 60,
            running: false,
            completedToday: nextCount,
          },
        })
        void Promise.all([
          rsApi.recordActivity({
            readingMinutes: goals.focusMinutes,
            pomodorosCompleted: 1,
            checkedIn: true,
          }),
          rsApi.appendPomodoroHistory({
            focusSeconds: goals.focusMinutes * 60,
            archiveId: p.boundArchiveId || undefined,
            noteName: p.boundArchiveTitle || undefined,
            rotten: false,
            phase: 'focus',
          }),
        ])
          .then(() => this.bumpRefresh())
          .catch(() => {})
        this.showToast(
          translate(getResolvedLocale(), 'about.runtime.pomodoroFocusDone', { minutes: goals.focusMinutes }),
        )
      } else {
        if (this.state.pomodoroSoundEnabled) {
          playGentlePomodoroChime()
        }
        this.emit({
          pomodoro: {
            ...p,
            phase: 'focus',
            secondsLeft: goals.focusMinutes * 60,
            totalSeconds: goals.focusMinutes * 60,
            running: false,
          },
        })
        this.showToast(translate(getResolvedLocale(), 'about.runtime.pomodoroBreakDone'))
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
    const cur = this.state.pomodoro
    const elapsed = Math.max(0, cur.totalSeconds - cur.secondsLeft)
    if (cur.phase === 'focus' && elapsed >= 60) {
      void rsApi
        .appendPomodoroHistory({
          focusSeconds: elapsed,
          archiveId: cur.boundArchiveId || undefined,
          noteName: cur.boundArchiveTitle || undefined,
          rotten: true,
          phase: 'focus',
        })
        .then(() => this.bumpRefresh())
        .catch(() => {})
    }
    this.switchPomodoroPhase(cur.phase)
  }

  // ── Dual-Channel Neural Speech & Cloud AI TTS Player (`Edge TTS` + `HTTPS` + Honest Fallback) ──

  /**
   * One-shot short audio playback for Settings voice preview & Dictionary/Vocab word pronunciation:
   * - NEVER modifies `audioQueue`
   * - NEVER opens the mini audio dock
   * - Stops immediately after finishing the preview/word, NEVER auto-continuing any queued chapters!
   */
  playOneShotPreview = (rawTrack: AudioTrack): void => {
    const sentences = rawTrack.sentences?.length
      ? rawTrack.sentences
      : splitTextIntoReadableSentences(rawTrack.text)
    if (sentences.length === 0 && !rawTrack.directAudioUrl) {
      this.showToast(translate(getResolvedLocale(), 'about.runtime.noSampleAudioText'))
      return
    }
    const oneShotTrack: AudioTrack = {
      ...rawTrack,
      sentences: sentences.length > 0 ? sentences : [rawTrack.text.trim() || rawTrack.title],
      ephemeral: true,
    }

    if (oneShotTrack.directAudioUrl && typeof Audio !== 'undefined') {
      this.stopActiveAudioOutput()
      const token = ++this.playbackToken
      this.emit({
        isPlaying: true,
        isLoadingAudio: false,
        activeSpokenSentence: oneShotTrack.sentences?.[0] ?? oneShotTrack.text,
      })
      try {
        const audio = new Audio(oneShotTrack.directAudioUrl)
        this.htmlAudio = audio
        audio.onended = () => {
          if (token === this.playbackToken) {
            this.emit({ isPlaying: false, isLoadingAudio: false, activeSpokenSentence: null })
          }
        }
        audio.onerror = () => {
          if (token === this.playbackToken) {
            void this.playSentenceAt({ ...oneShotTrack, directAudioUrl: undefined }, 0)
          }
        }
        void audio.play().catch(() => {
          if (token === this.playbackToken) {
            void this.playSentenceAt({ ...oneShotTrack, directAudioUrl: undefined }, 0)
          }
        })
        return
      } catch {
        // fall through to TTS synthesis
      }
    }

    this.emit({
      isPlaying: true,
      ttsFallbackActive: false,
      activeSpokenSentence: oneShotTrack.sentences?.[0] ?? null,
    })
    void this.playSentenceAt(oneShotTrack, 0)
  }

  playTrackNow = (rawTrack: AudioTrack, revealMini = true): void => {
    if (rawTrack.ephemeral) {
      this.playOneShotPreview(rawTrack)
      return
    }
    const sentences = rawTrack.sentences?.length
      ? rawTrack.sentences
      : splitTextIntoReadableSentences(rawTrack.text)
    if (sentences.length === 0) {
      this.showToast(translate(getResolvedLocale(), 'about.runtime.noReadableSentences'))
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
      revealMini && this.state.activeSpace !== 'audio' && this.state.activeSpace !== 'settings'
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
      this.showToast(translate(getResolvedLocale(), 'about.runtime.alreadyInAudioQueue', { title: track.title }))
      return
    }
    this.emit({ audioQueue: [...this.state.audioQueue, track] })
    this.showToast(translate(getResolvedLocale(), 'about.runtime.addedToAudioQueue', { title: track.title }))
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

  reorderAudioQueue = (fromId: string, toId: string): void => {
    const { audioQueue, currentTrackIndex } = this.state
    const from = audioQueue.findIndex((track) => track.id === fromId)
    const to = audioQueue.findIndex((track) => track.id === toId)
    const next = moveListItem(audioQueue, from, to)
    if (next === audioQueue) return
    const currentTrack = audioQueue[currentTrackIndex]
    this.emit({
      audioQueue: next,
      currentTrackIndex: currentTrack ? next.indexOf(currentTrack) : 0,
    })
  }

  removeAudioTrack = (id: string): void => {
    const { audioQueue, currentTrackIndex } = this.state
    const index = audioQueue.findIndex((track) => track.id === id)
    if (index < 0) return
    const nextQueue = audioQueue.filter((track) => track.id !== id)
    if (index !== currentTrackIndex) {
      this.emit({ audioQueue: nextQueue, currentTrackIndex: currentTrackIndex - Number(index < currentTrackIndex) })
      return
    }
    this.stopActiveAudioOutput()
    this.emit({
      audioQueue: nextQueue,
      currentTrackIndex: Math.max(0, Math.min(index, nextQueue.length - 1)),
      currentSentenceIndex: 0,
      isPlaying: false,
      isLoadingAudio: false,
      ttsFallbackActive: false,
      activeSpokenSentence: null,
    })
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
      if (!track.ephemeral && this.state.audioQueueAutoContinue) {
        const nextTrackIdx = this.state.currentTrackIndex + 1
        if (nextTrackIdx < this.state.audioQueue.length) {
          this.selectQueueIndex(nextTrackIdx)
          return
        }
      }
      this.emit({ isPlaying: false, isLoadingAudio: false, activeSpokenSentence: null })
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
          this.notifyAndPlayFallback(
            track,
            sentences,
            index,
            token,
            translate(getResolvedLocale(), 'about.runtime.audioDecodeError'),
            effectiveCfg.edgeVoice,
          )
        }
      }
      await audio.play()
    } catch (err) {
      if (ctrl.signal.aborted || token !== this.playbackToken || !this.state.isPlaying) return
      const errMsg = err instanceof Error ? err.message : String(err)
      if (track.ttsConfigOverride) {
        this.emit({ isPlaying: false, isLoadingAudio: false })
        this.showToast(translate(getResolvedLocale(), 'about.runtime.cloudTtsFailed', { reason: errMsg }))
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
      this.showToast(
        translate(getResolvedLocale(), 'about.runtime.cloudTtsFallback', { reason: reason.slice(0, 28) }),
      )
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
    const kanaCount = (sentence.match(/[\u3040-\u30FF]/g) || []).length
    const cjkCount = (sentence.match(/[\u4e00-\u9fa5]/g) || []).length
    const latinWords = (sentence.match(/[A-Za-z]{2,}/g) || []).length
    const isJa = kanaCount > 0
    const isZh = !isJa && cjkCount > 0 && !(cjkCount <= 2 && latinWords >= 6)
    const utter = new SpeechSynthesisUtterance(sentence)
    utter.rate = Math.min(2.0, this.state.speechRate)
    utter.lang = isJa ? 'ja-JP' : isZh ? 'zh-CN' : 'en-US'
    try {
      const voices = window.speechSynthesis.getVoices?.() ?? []
      const langPrefix = isJa ? 'ja' : isZh ? 'zh' : 'en'
      const candidates = voices.filter((v) => v.lang?.toLowerCase().startsWith(langPrefix))
      const shortPreferred = (preferredEdgeVoice || '')
        .replace(/^zh-CN-|^en-US-|^ja-JP-|Neural$/gi, '')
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
