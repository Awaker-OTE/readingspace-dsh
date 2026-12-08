import type React from 'react'
import { useEffect, useState } from 'react'
import type {
  AnnotationStyle,
  BuiltinHighlightColor,
  ColorLabelsConfig,
  HighlightColor,
  HighlightPaletteItem,
  ReadingStatus,
  ReadingStatusStylesConfig,
} from '../../core/types.ts'
import { DEFAULT_READING_STATUS_STYLES, normalizeReadingStatusStyles } from '../../core/types.ts'
import type { RsIconName } from '../icons.tsx'

import {
  BUILTIN_HIGHLIGHT_COLORS,
  DEFAULT_COLOR_LABELS,
  DEFAULT_HIGHLIGHT_PALETTE,
  normalizeHighlightPalette,
  resolveHighlightColorLabel,
} from '../../core/highlight-palette.ts'
import { getResolvedLocale, toIntlLocale, translate, useI18n } from '../../i18n/index.ts'

export { BUILTIN_HIGHLIGHT_COLORS, DEFAULT_COLOR_LABELS, DEFAULT_HIGHLIGHT_PALETTE }

/** Leave the upstream retry deadline visible until the connection can be checked again. */
export function useWeReadRetryTime(retryAfterAt?: number): string {
  const { locale } = useI18n()
  const [, refresh] = useState(0)
  useEffect(() => {
    if (!retryAfterAt || !Number.isFinite(retryAfterAt) || retryAfterAt <= Date.now()) return
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = retryAfterAt - Date.now()
      if (remaining <= 0) refresh((n) => n + 1)
      else timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [retryAfterAt])
  return retryAfterAt && retryAfterAt > Date.now() && Number.isFinite(retryAfterAt)
    ? new Date(retryAfterAt).toLocaleString(toIntlLocale(locale), { hour12: false })
    : ''
}

export const PRESET_CUSTOM_PALETTE_SWATCHES: ReadonlyArray<{ hex: string; suggestedLabel: string }> = [
  { hex: '#0d9488', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.quote') } },
  { hex: '#ea580c', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.action') } },
  { hex: '#db2777', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.counterexample') } },
  { hex: '#4f46e5', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.definition') } },
  { hex: '#65a30d', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.data') } },
  { hex: '#0284c7', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.context') } },
  { hex: '#c026d3', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.crossLink') } },
  { hex: '#64748b', get suggestedLabel() { return translate(getResolvedLocale(), 'archive.styles.presetSwatches.reference') } },
]

export const COLOR_TOKENS: Record<
  BuiltinHighlightColor,
  { label: string; hex: string; softBg: string }
> = {
  yellow: { label: DEFAULT_COLOR_LABELS.yellow, hex: 'var(--rs-hl-yellow)', softBg: 'var(--rs-hl-yellow-bg)' },
  green: { label: DEFAULT_COLOR_LABELS.green, hex: 'var(--rs-hl-green)', softBg: 'var(--rs-hl-green-bg)' },
  purple: { label: DEFAULT_COLOR_LABELS.purple, hex: 'var(--rs-hl-purple)', softBg: 'var(--rs-hl-purple-bg)' },
  blue: { label: DEFAULT_COLOR_LABELS.blue, hex: 'var(--rs-hl-blue)', softBg: 'var(--rs-hl-blue-bg)' },
  red: { label: DEFAULT_COLOR_LABELS.red, hex: 'var(--rs-hl-red)', softBg: 'var(--rs-hl-red-bg)' },
}

let runtimePalette: HighlightPaletteItem[] = DEFAULT_HIGHLIGHT_PALETTE.map((p) => ({ ...p }))

export function hexToRgba(hex: string, alpha = 0.21): string {
  const clean = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(clean)) {
    return `rgba(202, 138, 4, ${alpha})`
  }
  const r =
    clean.length === 3 ? parseInt(clean[0] + clean[0], 16) : parseInt(clean.slice(0, 2), 16)
  const g =
    clean.length === 3 ? parseInt(clean[1] + clean[1], 16) : parseInt(clean.slice(2, 4), 16)
  const b =
    clean.length === 3 ? parseInt(clean[2] + clean[2], 16) : parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function setRuntimeColorLabels(labels?: Partial<ColorLabelsConfig> | null): void {
  const src = labels ?? {}
  for (const key of BUILTIN_HIGHLIGHT_COLORS) {
    const val = typeof src[key] === 'string' && src[key]!.trim() ? src[key]!.trim() : DEFAULT_COLOR_LABELS[key]
    COLOR_TOKENS[key].label = val
  }
  runtimePalette = runtimePalette.map((item) =>
    item.id in COLOR_TOKENS
      ? { ...item, label: COLOR_TOKENS[item.id as BuiltinHighlightColor].label }
      : item,
  )
}

export function setRuntimeHighlightPalette(
  palette?: HighlightPaletteItem[] | null,
  fallbackLabels?: Partial<ColorLabelsConfig> | null,
): HighlightPaletteItem[] {
  if (fallbackLabels) {
    setRuntimeColorLabels(fallbackLabels)
  }
  const labels: Partial<ColorLabelsConfig> = {}
  for (const id of BUILTIN_HIGHLIGHT_COLORS) labels[id] = COLOR_TOKENS[id].label
  runtimePalette = normalizeHighlightPalette(palette, labels)
  for (const item of runtimePalette) {
    if (Object.hasOwn(COLOR_TOKENS, item.id)) COLOR_TOKENS[item.id as BuiltinHighlightColor].label = item.label
  }
  return runtimePalette.map((item) => ({ ...item }))
}

export function getRuntimeHighlightPalette(): HighlightPaletteItem[] {
  return runtimePalette.map((p) => ({ ...p }))
}

export const STYLE_LABELS: Record<AnnotationStyle, string> = {
  get highlight() {
    return translate(getResolvedLocale(), 'reader.style.highlight')
  },
  get underline() {
    return translate(getResolvedLocale(), 'reader.style.underline')
  },
  get wavy() {
    return translate(getResolvedLocale(), 'reader.style.wavy')
  },
}

export function resolveStyleLabel(style?: string | null): string {
  if (style === 'underline' || style === 'wavy' || style === 'highlight') {
    return STYLE_LABELS[style]
  }
  return STYLE_LABELS.highlight
}

/**
 * Guaranteed non-null color token resolver — safely handles:
 * 1) Built-in 5 semantic colors (`yellow`, `green`, `purple`, `blue`, `red`)
 * 2) Active & deleted custom palette colors (`c-#rrggbb` — preserves original hex even after palette deletion!)
 * 3) Legacy Obsidian pastel hex strings (`#fffb8f`, `#ccfdc4`, `#f3aebe`)
 */
export function resolveColorToken(
  rawColor?: string | null,
  customLabels?: Partial<ColorLabelsConfig> | null,
): { label: string; hex: string; softBg: string } {
  const locale = getResolvedLocale()
  if (rawColor && rawColor in COLOR_TOKENS) {
    const key = rawColor as BuiltinHighlightColor
    const base = COLOR_TOKENS[key]
    const overrideLabel = customLabels?.[key]?.trim()
    return { ...base, label: resolveHighlightColorLabel(key, overrideLabel || base.label, locale) }
  }

  if (typeof rawColor === 'string') {
    const s = rawColor.trim().toLowerCase()
    const customMatch = s.match(/^c-(#[0-9a-f]{6})$/)
    if (customMatch) {
      const hex = customMatch[1]
      const inPalette = runtimePalette.find((p) => p.id === s)
      return {
        label: resolveHighlightColorLabel(s as HighlightColor, inPalette?.label, locale),
        hex,
        softBg: hexToRgba(hex, 0.21),
      }
    }

    let canonical: BuiltinHighlightColor = 'yellow'
    const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
    if (m) {
      const hex = m[1]
      const r = hex.length === 3 ? parseInt(hex[0] + hex[0], 16) : parseInt(hex.slice(0, 2), 16)
      const g = hex.length === 3 ? parseInt(hex[1] + hex[1], 16) : parseInt(hex.slice(2, 4), 16)
      const b = hex.length === 3 ? parseInt(hex[2] + hex[2], 16) : parseInt(hex.slice(4, 6), 16)
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const delta = max - min
      if (delta >= 12) {
        let hue = 0
        if (max === r) hue = ((g - b) / delta) % 6
        else if (max === g) hue = (b - r) / delta + 2
        else hue = (r - g) / delta + 4
        hue = Math.round(hue * 60)
        if (hue < 0) hue += 360
        if (hue >= 35 && hue < 78) canonical = 'yellow'
        else if (hue >= 78 && hue < 168) canonical = 'green'
        else if (hue >= 168 && hue < 250) canonical = 'blue'
        else if (hue >= 250 && hue < 315) canonical = 'purple'
        else canonical = 'red'
      }
    }
    const base = COLOR_TOKENS[canonical]
    const overrideLabel = customLabels?.[canonical]?.trim()
    return { ...base, label: resolveHighlightColorLabel(canonical, overrideLabel || base.label, locale) }
  }

  const base = COLOR_TOKENS.yellow
  const overrideLabel = customLabels?.yellow?.trim()
  return { ...base, label: resolveHighlightColorLabel('yellow', overrideLabel || base.label, locale) }
}

export function resolveSwatchDisplayColor(colorId: HighlightColor | string, fallbackHex?: string): string {
  if (colorId in COLOR_TOKENS) {
    return COLOR_TOKENS[colorId as BuiltinHighlightColor].hex
  }
  if (typeof colorId === 'string' && colorId.startsWith('c-#')) {
    return colorId.slice(2)
  }
  return fallbackHex || 'var(--rs-hl-yellow)'
}

export function annotationQuoteStyle(
  style: AnnotationStyle | string = 'highlight',
  color: HighlightColor | string = 'yellow',
): React.CSSProperties {
  const token = resolveColorToken(color)
  if (style === 'underline') {
    return {
      textDecorationLine: 'underline',
      textDecorationStyle: 'solid',
      textDecorationColor: token.hex,
      textDecorationThickness: '1.75px',
      textUnderlineOffset: '4px',
    }
  }
  if (style === 'wavy') {
    return {
      textDecorationLine: 'underline',
      textDecorationStyle: 'wavy',
      textDecorationColor: token.hex,
      textUnderlineOffset: '4px',
    }
  }
  return {
    background: token.softBg,
    borderRadius: 4,
    padding: '1px 5px',
  }
}

export const uiCard: React.CSSProperties = {
  padding: '15px 17px',
  borderRadius: 'var(--rs-radius-card, 10px)',
  border: '1px solid var(--rs-border, rgba(28, 25, 23, 0.085))',
  background: 'var(--rs-surface, #ffffff)',
  boxShadow: 'var(--rs-shadow-card, none)',
}

export const uiInput: React.CSSProperties = {
  padding: '7px 11px',
  borderRadius: 'var(--rs-radius-ctrl, 7px)',
  border: '1px solid var(--rs-border-strong, rgba(28, 25, 23, 0.16))',
  background: 'var(--rs-input-bg, #ffffff)',
  color: 'var(--rs-ink-1, inherit)',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
}

export const uiPrimaryBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '7px 13px',
  borderRadius: 'var(--rs-radius-ctrl, 7px)',
  border: '1px solid transparent',
  background: 'var(--rs-primary-bg, #1C1917)',
  color: 'var(--rs-primary-fg, #FAF9F6)',
  fontWeight: 600,
  fontSize: 12.5,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

export const uiGhostBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '6px 11px',
  borderRadius: 'var(--rs-radius-ctrl, 7px)',
  border: '1px solid var(--rs-border-strong, rgba(28, 25, 23, 0.15))',
  background: 'var(--rs-surface, transparent)',
  color: 'var(--rs-ink-1, inherit)',
  fontSize: 12,
  fontWeight: 500,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

export const uiPillBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '4px 10px',
  borderRadius: 'var(--rs-radius-ctrl, 7px)',
  border: '1px solid var(--rs-border, rgba(28, 25, 23, 0.09))',
  background: 'var(--rs-surface-subtle, rgba(28, 25, 23, 0.04))',
  color: 'var(--rs-ink-2, inherit)',
  fontSize: 11.5,
  fontWeight: 500,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

export function primaryModifierLabel(): '⌘' | 'Ctrl' {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
    ? '⌘'
    : 'Ctrl'
}

export const READING_STATUS_ICON_OPTIONS: ReadonlyArray<{ icon: RsIconName; label: string }> = [
  { icon: 'reader', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.reader') } },
  { icon: 'clock', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.clock') } },
  { icon: 'check', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.check') } },
  { icon: 'bookMarked', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.bookMarked') } },
  { icon: 'star', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.star') } },
  { icon: 'flame', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.flame') } },
  { icon: 'target', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.target') } },
  { icon: 'lightbulb', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.lightbulb') } },
  { icon: 'sparkles', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.sparkles') } },
  { icon: 'heart', get label() { return translate(getResolvedLocale(), 'archive.styles.statusIcons.heart') } },
]

export const READING_STATUS_COLOR_SWATCHES: ReadonlyArray<string> = [
  '#2563EB',
  '#0284C7',
  '#4F46E5',
  '#7C3AED',
  '#D97706',
  '#EA580C',
  '#DC2626',
  '#DB2777',
  '#059669',
  '#0D9488',
  '#65A30D',
  '#475569',
]

export function resolveReadingStatusVisual(
  status: ReadingStatus,
  custom?: Partial<ReadingStatusStylesConfig> | null,
): {
  status: ReadingStatus
  label: string
  fullLabel: string
  color: string
  softBg: string
  borderColor: string
  icon: RsIconName
} {
  const normalized = normalizeReadingStatusStyles(custom)
  const entry = normalized[status] ?? DEFAULT_READING_STATUS_STYLES[status]
  const fallbackIcon: RsIconName =
    status === 'finished' ? 'check' : status === 'reading' ? 'reader' : 'clock'
  const validOptionIcons = new Set<string>(READING_STATUS_ICON_OPTIONS.map((o) => o.icon))
  const icon: RsIconName = validOptionIcons.has(entry.icon) ? (entry.icon as RsIconName) : fallbackIcon
  const color = entry.color
  const locale = getResolvedLocale()
  return {
    status,
    label:
      status === 'finished'
        ? translate(locale, 'archive.styles.readingStatus.finished')
        : status === 'reading'
          ? translate(locale, 'archive.styles.readingStatus.reading')
          : translate(locale, 'archive.styles.readingStatus.unread'),
    fullLabel:
      status === 'finished'
        ? translate(locale, 'archive.styles.readingStatus.finishedFull')
        : status === 'reading'
          ? translate(locale, 'archive.styles.readingStatus.reading')
          : translate(locale, 'archive.styles.readingStatus.unread'),
    color,
    softBg: hexToRgba(color, 0.13),
    borderColor: hexToRgba(color, 0.34),
    icon,
  }
}

export function closeContainingDetails(el: EventTarget | null): void {
  if (el && el instanceof HTMLElement) {
    el.closest('details')?.removeAttribute('open')
  }
}
