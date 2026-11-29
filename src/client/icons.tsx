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
  languages: { lucide: Languages, emoji: '译' },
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
  youdao: { lucide: BookA, emoji: '有', asset: 'youdao.png' },
  bing: { lucide: BookA, emoji: 'b', asset: 'bing.png' },
  weread: { lucide: BookOpen, emoji: '微', asset: 'weread.png' },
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
 */
export function RsBtnLabel({
  mode = 'both',
  iconStyle = 'lucide',
  icon,
  label,
  size = 12,
  iconPosition = 'left',
}: {
  mode?: ButtonDisplayMode
  iconStyle?: IconStyle
  icon?: RsIconName
  label?: string
  size?: number
  iconPosition?: 'left' | 'right'
}) {
  const showIcon = Boolean(icon) && (mode !== 'text' || !label)
  const showLabel = Boolean(label) && (mode !== 'icon' || !icon)

  if (iconPosition === 'right') {
    return (
      <>
        {showLabel && <span>{label}</span>}
        {showIcon && icon && <RsIcon name={icon} mode={iconStyle} size={size} />}
      </>
    )
  }
  return (
    <>
      {showIcon && icon && <RsIcon name={icon} mode={iconStyle} size={size} />}
      {showLabel && <span>{label}</span>}
    </>
  )
}

/**
 * Store-connected three-state button content helper (`both` / `icon` / `text`).
 */
export function SpaceBtnLabel({
  uiStore,
  icon,
  label,
  size = 12,
  iconPosition = 'left',
}: {
  uiStore: ReadingSpaceUiStore
  icon?: RsIconName
  label?: string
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
  return (
    <RsBtnLabel
      mode={mode}
      iconStyle={iconStyle}
      icon={icon}
      label={label}
      size={size}
      iconPosition={iconPosition}
    />
  )
}
