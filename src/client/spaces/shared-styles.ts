import type React from 'react'
import type {
  AnnotationStyle,
  BuiltinHighlightColor,
  ColorLabelsConfig,
  HighlightColor,
  HighlightPaletteItem,
} from '../../core/types.ts'

export const BUILTIN_HIGHLIGHT_COLORS: readonly BuiltinHighlightColor[] = [
  'yellow',
  'green',
  'purple',
  'blue',
  'red',
]

export const DEFAULT_COLOR_LABELS: ColorLabelsConfig = {
  yellow: '核心命题',
  green: '关键论据',
  purple: '存疑思辨',
  blue: '概念方法',
  red: '重点警示',
}

export const BUILTIN_FALLBACK_HEX: Record<BuiltinHighlightColor, string> = {
  yellow: '#CA8A04',
  green: '#16A34A',
  purple: '#7C3AED',
  blue: '#2563EB',
  red: '#DC2626',
}

export const DEFAULT_HIGHLIGHT_PALETTE: HighlightPaletteItem[] = [
  { id: 'yellow', label: DEFAULT_COLOR_LABELS.yellow, hex: BUILTIN_FALLBACK_HEX.yellow, builtin: true },
  { id: 'green', label: DEFAULT_COLOR_LABELS.green, hex: BUILTIN_FALLBACK_HEX.green, builtin: true },
  { id: 'purple', label: DEFAULT_COLOR_LABELS.purple, hex: BUILTIN_FALLBACK_HEX.purple, builtin: true },
  { id: 'blue', label: DEFAULT_COLOR_LABELS.blue, hex: BUILTIN_FALLBACK_HEX.blue, builtin: true },
  { id: 'red', label: DEFAULT_COLOR_LABELS.red, hex: BUILTIN_FALLBACK_HEX.red, builtin: true },
]

export const PRESET_CUSTOM_PALETTE_SWATCHES: ReadonlyArray<{ hex: string; suggestedLabel: string }> = [
  { hex: '#0d9488', suggestedLabel: '金句摘抄' },
  { hex: '#ea580c', suggestedLabel: '行动启发' },
  { hex: '#db2777', suggestedLabel: '反驳案例' },
  { hex: '#4f46e5', suggestedLabel: '学术定义' },
  { hex: '#65a30d', suggestedLabel: '实证数据' },
  { hex: '#0284c7', suggestedLabel: '背景脉络' },
  { hex: '#c026d3', suggestedLabel: '跨界联想' },
  { hex: '#64748b', suggestedLabel: '待查文献' },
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
  if (!Array.isArray(palette) || palette.length === 0) {
    runtimePalette = BUILTIN_HIGHLIGHT_COLORS.map((id) => ({
      id,
      label: COLOR_TOKENS[id].label,
      hex: BUILTIN_FALLBACK_HEX[id],
      builtin: true,
    }))
    return runtimePalette.map((p) => ({ ...p }))
  }

  const next: HighlightPaletteItem[] = []
  for (const id of BUILTIN_HIGHLIGHT_COLORS) {
    const found = palette.find((p) => p?.id === id)
    const label = found?.label?.trim() || COLOR_TOKENS[id].label || DEFAULT_COLOR_LABELS[id]
    COLOR_TOKENS[id].label = label
    next.push({
      id,
      label,
      hex: BUILTIN_FALLBACK_HEX[id],
      builtin: true,
    })
  }
  for (const item of palette) {
    if (!item || typeof item.id !== 'string' || item.id in COLOR_TOKENS) continue
    const m = item.id.trim().toLowerCase().match(/^c-(#[0-9a-f]{6})$/)
    const hexFromField =
      typeof item.hex === 'string' && /^#[0-9a-f]{6}$/i.test(item.hex.trim())
        ? item.hex.trim().toLowerCase()
        : null
    const cleanHex = m ? m[1] : hexFromField
    if (!cleanHex) continue
    const id = `c-${cleanHex}` as HighlightColor
    if (next.some((x) => x.id === id)) continue
    next.push({
      id,
      label: item.label?.trim() || '自定义标注',
      hex: cleanHex,
      builtin: false,
    })
    if (next.length >= 12) break
  }
  runtimePalette = next
  return runtimePalette.map((p) => ({ ...p }))
}

export function getRuntimeHighlightPalette(): HighlightPaletteItem[] {
  return runtimePalette.map((p) => ({ ...p }))
}

export const STYLE_LABELS: Record<AnnotationStyle, string> = {
  highlight: '高亮',
  underline: '下划线',
  wavy: '波浪线',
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
  if (rawColor && rawColor in COLOR_TOKENS) {
    const key = rawColor as BuiltinHighlightColor
    const base = COLOR_TOKENS[key]
    const overrideLabel = customLabels?.[key]?.trim()
    return overrideLabel ? { ...base, label: overrideLabel } : base
  }

  if (typeof rawColor === 'string') {
    const s = rawColor.trim().toLowerCase()
    const customMatch = s.match(/^c-(#[0-9a-f]{6})$/)
    if (customMatch) {
      const hex = customMatch[1]
      const inPalette = runtimePalette.find((p) => p.id === s)
      return {
        label: inPalette?.label || '自定义标注',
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
    return overrideLabel ? { ...base, label: overrideLabel } : base
  }

  const base = COLOR_TOKENS.yellow
  const overrideLabel = customLabels?.yellow?.trim()
  return overrideLabel ? { ...base, label: overrideLabel } : base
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
