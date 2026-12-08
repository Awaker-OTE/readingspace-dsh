import {
  ArchiveRestore,
  ArrowDown,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookA,
  BookCopy,
  BookMarked,
  BookmarkPlus,
  BookOpen,
  BookOpenText,
  Brain,
  Calendar,
  ChartPie,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Cloud,
  Columns2,
  Copy,
  Cpu,
  Crop,
  Dices,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  FolderOpen,
  Gauge,
  GitMerge,
  Globe,
  GraduationCap,
  Group,
  GripVertical,
  Hand,
  Headphones,
  Heart,
  HelpCircle,
  Highlighter,
  House,
  Inbox,
  Info,
  Languages,
  LayoutGrid,
  LayoutTemplate,
  Library,
  Lightbulb,
  Link2,
  ListOrdered,
  ListTree,
  LogOut,
  Mail,
  Maximize2,
  MessageSquare,
  Minus,
  Monitor,
  Moon,
  Palette,
  PanelRight,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Puzzle,
  QrCode,
  Quote,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  SquareDashedMousePointer,
  Star,
  Sun,
  Tag,
  Target,
  Timer,
  Trash2,
  Type,
  Underline,
  Upload,
  Volume2,
  WandSparkles,
  Waves,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  createLucideIcon,
  type LucideIcon,
} from 'lucide-react'
import type React from 'react'
import { useSyncExternalStore } from 'react'
import type { ButtonDisplayMode, IconStyle, SpaceId } from '../core/types.ts'
import type { ReadingSpaceUiStore } from './state.ts'
import { translateDynamic, translateShort, useResolvedLocale, type MessageKey } from '../i18n/index.ts'

export type RsIconName =
  | SpaceId
  | 'search'
  | 'globe'
  | 'translate'
  | 'bilingual'
  | 'dictionary'
  | 'vocab'
  | 'clip'
  | 'quote'
  | 'volume'
  | 'save'
  | 'refresh'
  | 'upload'
  | 'archiveRestore'
  | 'stop'
  | 'arrowUp'
  | 'arrowDown'
  | 'wand'
  | 'folder'
  | 'highlighter'
  | 'highlighterSlash'
  | 'dictBookDelete'
  | 'underline'
  | 'wavy'
  | 'lightbulb'
  | 'link'
  | 'puzzle'
  | 'flame'
  | 'dice'
  | 'download'
  | 'play'
  | 'pause'
  | 'fullscreen'
  | 'sidebar'
  | 'pencil'
  | 'trash'
  | 'check'
  | 'close'
  | 'smile'
  | 'palette'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'plus'
  | 'arrowUpRight'
  | 'arrowDownLeft'
  | 'swap'
  | 'pin'
  | 'minus'
  | 'copy'
  | 'crop'
  | 'toc'
  | 'chevronDown'
  | 'chevronLeft'
  | 'chevronRight'
  | 'skipBack'
  | 'skipForward'
  | 'undo'
  | 'redo'
  | 'zoomIn'
  | 'zoomOut'
  | 'sparkles'
  | 'inbox'
  | 'fileText'
  | 'clock'
  | 'cloud'
  | 'gauge'
  | 'hand'
  | 'boxSelect'
  | 'cpu'
  | 'bell'
  | 'calendar'
  | 'gitMerge'
  | 'listOrdered'
  | 'star'
  | 'helpCircle'
  | 'arrowUpDown'
  | 'grip'
  | 'sliders'
  | 'tag'
  | 'checkSquare'
  | 'layout'
  | 'eye'
  | 'eyeOff'
  | 'chevronUp'
  | 'languages'
  | 'type'
  | 'columns'
  | 'timer'
  | 'target'
  | 'bookMarked'
  | 'messageSquare'
  | 'info'
  | 'mail'
  | 'qrcode'
  | 'layoutGrid'
  | 'logOut'
  | 'syntax'
  | 'groupFrame'
  | 'widgetSmall'
  | 'widgetMedium'
  | 'widgetLarge'
  | 'youdao'
  | 'bing'
  | 'weread'
  | 'heart'

const WidgetSmall = createLucideIcon('WidgetSmall', [['rect', { x: '9', y: '5', width: '6', height: '14', rx: '1', key: 'size' }]])
const WidgetMedium = createLucideIcon('WidgetMedium', [['rect', { x: '6', y: '5', width: '12', height: '14', rx: '1', key: 'size' }]])
const WidgetLarge = createLucideIcon('WidgetLarge', [['rect', { x: '2', y: '5', width: '20', height: '14', rx: '1', key: 'size' }]])
const HighlighterSlash = createLucideIcon('HighlighterSlash', [
  ['path', { d: 'm9 11-6 6v3h9l3-3', key: 'tip' }],
  ['path', { d: 'm12.8 7.2 2.6-2.6a1.6 1.6 0 0 1 2.2 0l3.8 3.8a1.6 1.6 0 0 1 0 2.2l-2.6 2.6', key: 'body' }],
  ['path', { d: 'm2 2 20 20', key: 'slash' }],
])
const DictBookDelete = createLucideIcon('DictBookDelete', [
  ['path', { d: 'M12.5 3H6.5A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21H18a1 1 0 0 0 1-1v-7.5', key: 'book' }],
  ['path', { d: 'M6.5 17H19', key: 'base' }],
  ['path', { d: 'm8.5 13.5 2-5 2 5', key: 'a-legs' }],
  ['path', { d: 'M9.2 12h2.6', key: 'a-bar' }],
  ['path', { d: 'm15.5 3.5 5 5', stroke: 'var(--rs-danger, #ef4444)', strokeWidth: '2.2', key: 'x1' }],
  ['path', { d: 'm20.5 3.5-5 5', stroke: 'var(--rs-danger, #ef4444)', strokeWidth: '2.2', key: 'x2' }],
])

export const ICON_REGISTRY: Record<RsIconName, { lucide: LucideIcon; emoji: string; asset?: string }> = {
  // 9 Core Spaces
  home: { lucide: House, emoji: '🏠' },
  archive: { lucide: Library, emoji: '📚' },
  reader: { lucide: BookOpen, emoji: '📖' },
  highlights: { lucide: Sparkles, emoji: '✨' },
  synapse: { lucide: Zap, emoji: '⚡' },
  mind: { lucide: Brain, emoji: '🧠' },
  charts: { lucide: ChartPie, emoji: '📈' },
  audio: { lucide: Headphones, emoji: '🎧' },
  data: { lucide: BarChart3, emoji: '📊' },
  settings: { lucide: Settings, emoji: '⚙️' },

  // Deduplicated Semantic Icons (Aligned with Obsidian ReadingSpace Icon Legend)
  search: { lucide: Search, emoji: '🔍' },
  globe: { lucide: Globe, emoji: '🌐' },
  translate: { lucide: Languages, emoji: '🈯' },
  bilingual: { lucide: BookCopy, emoji: '📖' },
  dictionary: { lucide: BookA, emoji: '📕' },
  vocab: { lucide: GraduationCap, emoji: '🎓' },
  clip: { lucide: BookmarkPlus, emoji: '📥' },
  quote: { lucide: Quote, emoji: '❝' },
  volume: { lucide: Volume2, emoji: '🔊' },
  save: { lucide: Save, emoji: '💾' },
  refresh: { lucide: RefreshCw, emoji: '🔄' },
  upload: { lucide: Upload, emoji: '⬆️' },
  archiveRestore: { lucide: ArchiveRestore, emoji: '📦' },
  stop: { lucide: Square, emoji: '⏹' },
  arrowUp: { lucide: ArrowUp, emoji: '↑' },
  arrowDown: { lucide: ArrowDown, emoji: '↓' },
  wand: { lucide: WandSparkles, emoji: '🪄' },

  // Action & Section Icons
  folder: { lucide: FolderOpen, emoji: '📂' },
  highlighter: { lucide: Highlighter, emoji: '🖍' },
  highlighterSlash: { lucide: HighlighterSlash, emoji: '🖍✕' },
  dictBookDelete: { lucide: DictBookDelete, emoji: '📕✕' },
  underline: { lucide: Underline, emoji: 'U' },
  wavy: { lucide: Waves, emoji: '〰' },
  lightbulb: { lucide: Lightbulb, emoji: '💡' },
  link: { lucide: Link2, emoji: '🔗' },
  puzzle: { lucide: Puzzle, emoji: '🧩' },
  flame: { lucide: Flame, emoji: '🔥' },
  dice: { lucide: Dices, emoji: '🎲' },
  download: { lucide: Download, emoji: '⬇️' },
  play: { lucide: Play, emoji: '▶' },
  pause: { lucide: Pause, emoji: '⏸' },
  fullscreen: { lucide: Maximize2, emoji: '⛶' },
  sidebar: { lucide: PanelRight, emoji: '◫' },
  pencil: { lucide: Pencil, emoji: '✏️' },
  trash: { lucide: Trash2, emoji: '🗑️' },
  check: { lucide: Check, emoji: '✓' },
  close: { lucide: X, emoji: '✕' },
  smile: { lucide: Smile, emoji: '😊' },
  palette: { lucide: Palette, emoji: '🎨' },
  sun: { lucide: Sun, emoji: '☀️' },
  moon: { lucide: Moon, emoji: '🌙' },
  monitor: { lucide: Monitor, emoji: '💻' },
  plus: { lucide: Plus, emoji: '➕' },
  arrowUpRight: { lucide: ArrowUpRight, emoji: '↗' },
  arrowDownLeft: { lucide: ArrowDownLeft, emoji: '↙' },
  swap: { lucide: ArrowLeftRight, emoji: '⇄' },
  pin: { lucide: Pin, emoji: '📌' },
  minus: { lucide: Minus, emoji: '─' },
  copy: { lucide: Copy, emoji: '📋' },
  crop: { lucide: Crop, emoji: '✂️' },
  toc: { lucide: ListTree, emoji: '☰' },
  chevronDown: { lucide: ChevronDown, emoji: '▾' },
  chevronLeft: { lucide: ChevronLeft, emoji: '‹' },
  chevronRight: { lucide: ChevronRight, emoji: '›' },
  skipBack: { lucide: SkipBack, emoji: '⏮' },
  skipForward: { lucide: SkipForward, emoji: '⏭' },
  undo: { lucide: RotateCcw, emoji: '↶' },
  redo: { lucide: RotateCw, emoji: '↷' },
  zoomIn: { lucide: ZoomIn, emoji: '⊕' },
  zoomOut: { lucide: ZoomOut, emoji: '⊖' },
  sparkles: { lucide: WandSparkles, emoji: '🪄' },
  inbox: { lucide: Inbox, emoji: '📥' },
  fileText: { lucide: FileText, emoji: '📄' },
  clock: { lucide: Clock, emoji: '⏳' },
  cloud: { lucide: Cloud, emoji: '☁️' },
  gauge: { lucide: Gauge, emoji: '⏩' },
  hand: { lucide: Hand, emoji: '✋' },
  boxSelect: { lucide: SquareDashedMousePointer, emoji: '⬚' },
  cpu: { lucide: Cpu, emoji: '🤖' },
  bell: { lucide: Bell, emoji: '🔔' },
  calendar: { lucide: Calendar, emoji: '📅' },
  gitMerge: { lucide: GitMerge, emoji: '⑂' },
  listOrdered: { lucide: ListOrdered, emoji: '≣' },
  star: { lucide: Star, emoji: '★' },
  helpCircle: { lucide: HelpCircle, emoji: '❓' },
  arrowUpDown: { lucide: ArrowUpDown, emoji: '⇅' },
  grip: { lucide: GripVertical, emoji: '⋮⋮' },
  sliders: { lucide: SlidersHorizontal, emoji: '⚙' },
  tag: { lucide: Tag, emoji: '🏷️' },
  checkSquare: { lucide: CheckSquare, emoji: '☑️' },
  layout: { lucide: LayoutTemplate, emoji: '▤' },
  eye: { lucide: Eye, emoji: '👁' },
  eyeOff: { lucide: EyeOff, emoji: '🙈' },
  chevronUp: { lucide: ChevronUp, emoji: '▴' },
  languages: { lucide: Languages, emoji: '🌐' },
  type: { lucide: Type, emoji: 'Aa' },
  columns: { lucide: Columns2, emoji: '▥' },
  timer: { lucide: Timer, emoji: '⏱' },
  target: { lucide: Target, emoji: '🎯' },
  bookMarked: { lucide: BookMarked, emoji: '🔖' },
  messageSquare: { lucide: MessageSquare, emoji: '💬' },
  info: { lucide: Info, emoji: 'ℹ️' },
  mail: { lucide: Mail, emoji: '✉️' },
  qrcode: { lucide: QrCode, emoji: '📱' },
  layoutGrid: { lucide: LayoutGrid, emoji: '⊞' },
  logOut: { lucide: LogOut, emoji: '🚪' },
  syntax: { lucide: BookOpenText, emoji: '📝' },
  groupFrame: { lucide: Group, emoji: '▣' },
  widgetSmall: { lucide: WidgetSmall, emoji: '▯' },
  widgetMedium: { lucide: WidgetMedium, emoji: '□' },
  widgetLarge: { lucide: WidgetLarge, emoji: '▭' },
  youdao: { lucide: BookA, emoji: '有', asset: 'youdao.png' }, // i18n-ignore: brand glyph fallback
  bing: { lucide: BookA, emoji: 'b', asset: 'bing.png' },
  weread: { lucide: BookOpen, emoji: '微', asset: 'weread.png' }, // i18n-ignore: brand glyph fallback
  heart: { lucide: Heart, emoji: '❤️' },
}

export interface RsIconProps {
  name: RsIconName
  mode?: IconStyle
  size?: number
  strokeWidth?: number
  style?: React.CSSProperties
}

export function RsIcon({
  name,
  mode = 'lucide',
  size = 15,
  strokeWidth = 1.75,
  style,
}: RsIconProps) {
  const entry = ICON_REGISTRY[name] ?? ICON_REGISTRY.highlights

  if (mode === 'emoji' && !entry.asset) {
    return (
      <span
        aria-hidden="true"
        data-rs-icon=""
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: Math.max(12, Math.round(size * 0.92)),
          lineHeight: 1,
          flexShrink: 0,
          ...style,
        }}
      >
        {entry.emoji}
      </span>
    )
  }

  const LucideComp = entry.lucide
  return (
    <span
      aria-hidden="true"
      data-rs-icon=""
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1,
        flexShrink: 0,
        verticalAlign: '-0.12em',
        ...style,
      }}
    >
      {entry.asset
        ? <img src={`/readingspace/assets/providers/${entry.asset}`} width={size} height={size} alt="" />
        : <LucideComp size={size} strokeWidth={strokeWidth} />}
    </span>
  )
}

export function SpaceIcon({
  uiStore,
  name,
  size = 15,
  strokeWidth = 1.75,
  style,
}: Omit<RsIconProps, 'mode'> & { uiStore: ReadingSpaceUiStore }) {
  const iconStyle = useSyncExternalStore(
    uiStore.subscribe,
    () => uiStore.getSnapshot().iconStyle,
    () => uiStore.getSnapshot().iconStyle,
  )
  return (
    <RsIcon
      name={name}
      mode={iconStyle}
      size={size}
      strokeWidth={strokeWidth}
      style={style}
    />
  )
}

/**
 * Renders button icon + text according to the user's global `buttonDisplayMode`:
 * - `'both'`: Icon + Label
 * - `'icon'`: Icon only (falls back to label if no icon supplied)
 * - `'text'`: Label only (falls back to icon if no label supplied)
 *
 * `compactLabel` (the `*Short` dictionary slot) is used in `both` / `text` mode for
 * narrow toolbars; `icon` mode keeps the full `label` for callers to bind to
 * `aria-label` / `title` (never empty accessibility text).
 */
export function RsBtnLabel({
  mode = 'both',
  iconStyle = 'lucide',
  icon,
  label,
  compactLabel,
  size = 12,
  iconPosition = 'left',
}: {
  mode?: ButtonDisplayMode
  iconStyle?: IconStyle
  icon?: RsIconName
  label?: string
  compactLabel?: string
  size?: number
  iconPosition?: 'left' | 'right'
}) {
  const text = compactLabel && compactLabel.length > 0 ? compactLabel : label
  const showIcon = Boolean(icon) && (mode !== 'text' || !text)
  const showLabel = Boolean(text) && (mode !== 'icon' || !icon)

  if (iconPosition === 'right') {
    return (
      <>
        {showLabel && <span>{text}</span>}
        {showIcon && icon && <RsIcon name={icon} mode={iconStyle} size={size} />}
      </>
    )
  }
  return (
    <>
      {showIcon && icon && <RsIcon name={icon} mode={iconStyle} size={size} />}
      {showLabel && <span>{text}</span>}
    </>
  )
}

/**
 * Store-connected three-state button content helper (`both` / `icon` / `text`).
 *
 * Pass either a plain `label` string, or a `labelKey` (semantic dot-path) to auto-resolve
 * the trilingual full label and its `*Short` compact form via the i18n engine. Set `compact`
 * to render the short form in `both` / `text` mode (narrow toolbars / mini dock capsules).
 */
export function SpaceBtnLabel({
  uiStore,
  icon,
  label,
  labelKey,
  compact = false,
  size = 12,
  iconPosition = 'left',
}: {
  uiStore: ReadingSpaceUiStore
  icon?: RsIconName
  label?: string
  labelKey?: MessageKey
  compact?: boolean
  size?: number
  iconPosition?: 'left' | 'right'
}) {
  const iconStyle = useSyncExternalStore(
    uiStore.subscribe,
    () => uiStore.getSnapshot().iconStyle,
    () => uiStore.getSnapshot().iconStyle,
  )
  const mode = useSyncExternalStore(
    uiStore.subscribe,
    () => uiStore.getSnapshot().buttonDisplayMode,
    () => uiStore.getSnapshot().buttonDisplayMode,
  )
  const locale = useResolvedLocale()
  const fullLabel = labelKey ? translateDynamic(locale, labelKey) : label
  const shortLabel = labelKey ? translateShort(locale, labelKey as never) : undefined
  return (
    <RsBtnLabel
      mode={mode}
      iconStyle={iconStyle}
      icon={icon}
      label={fullLabel}
      compactLabel={compact ? shortLabel : undefined}
      size={size}
      iconPosition={iconPosition}
    />
  )
}
