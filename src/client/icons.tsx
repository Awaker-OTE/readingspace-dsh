import {
  BarChart3,
  BookOpen,
  Brain,
  Check,
  Dices,
  Download,
  Flame,
  FolderOpen,
  Globe,
  Headphones,
  Highlighter,
  House,
  Library,
  Lightbulb,
  Link2,
  Maximize2,
  PanelRight,
  Pause,
  Pencil,
  Play,
  Puzzle,
  Search,
  Settings,
  Smile,
  Sparkles,
  Underline,
  Waves,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type React from 'react'
import { useSyncExternalStore } from 'react'
import type { IconStyle, SpaceId } from '../core/types.ts'
import type { ReadingSpaceUiStore } from './state.ts'

export type RsIconName =
  | SpaceId
  | 'search'
  | 'globe'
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
  | 'check'
  | 'close'
  | 'smile'

const ICON_REGISTRY: Record<RsIconName, { lucide: LucideIcon; emoji: string }> = {
  // 9 Core Spaces
  home: { lucide: House, emoji: '🏠' },
  archive: { lucide: Library, emoji: '📚' },
  reader: { lucide: BookOpen, emoji: '📖' },
  highlights: { lucide: Sparkles, emoji: '✨' },
  synapse: { lucide: Zap, emoji: '⚡' },
  mind: { lucide: Brain, emoji: '🧠' },
  audio: { lucide: Headphones, emoji: '🎧' },
  data: { lucide: BarChart3, emoji: '📊' },
  settings: { lucide: Settings, emoji: '⚙️' },

  // Action & Section Icons
  search: { lucide: Search, emoji: '🔍' },
  globe: { lucide: Globe, emoji: '🌐' },
  folder: { lucide: FolderOpen, emoji: '📂' },
  highlighter: { lucide: Highlighter, emoji: '🖍' },
  underline: { lucide: Underline, emoji: 'U' },
  wavy: { lucide: Waves, emoji: '〰' },
  lightbulb: { lucide: Lightbulb, emoji: '💡' },
  link: { lucide: Link2, emoji: '🔗' },
  puzzle: { lucide: Puzzle, emoji: '🧩' },
  flame: { lucide: Flame, emoji: '🔥' },
  dice: { lucide: Dices, emoji: '🎲' },
  download: { lucide: Download, emoji: '⬇' },
  play: { lucide: Play, emoji: '▶' },
  pause: { lucide: Pause, emoji: '⏸' },
  fullscreen: { lucide: Maximize2, emoji: '⛶' },
  sidebar: { lucide: PanelRight, emoji: '◫' },
  pencil: { lucide: Pencil, emoji: '✎' },
  check: { lucide: Check, emoji: '✓' },
  close: { lucide: X, emoji: '✕' },
  smile: { lucide: Smile, emoji: '😊' },
}

export interface RsIconProps {
  name: RsIconName
  mode?: IconStyle
  size?: number
  strokeWidth?: number
  style?: React.CSSProperties
}

/**
 * Pure dual-mode icon renderer (`'lucide'` default, `'emoji'` optional).
 */
export function RsIcon({
  name,
  mode = 'lucide',
  size = 15,
  strokeWidth = 1.85,
  style,
}: RsIconProps) {
  const entry = ICON_REGISTRY[name] ?? ICON_REGISTRY.highlights

  if (mode === 'emoji') {
    return (
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: Math.max(12, Math.round(size * 0.95)),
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
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1,
        flexShrink: 0,
        verticalAlign: '-0.15em',
        ...style,
      }}
    >
      <LucideComp size={size} strokeWidth={strokeWidth} />
    </span>
  )
}

/**
 * Reactive icon bound directly to `uiStore.iconStyle` so switching between
 * Lucide and Emoji in Settings updates every view in 0ms without prop drilling.
 */
export function SpaceIcon({
  uiStore,
  name,
  size = 15,
  strokeWidth = 1.85,
  style,
}: Omit<RsIconProps, 'mode'> & { uiStore: ReadingSpaceUiStore }) {
  const iconStyle = useSyncExternalStore(
    uiStore.subscribe,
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
