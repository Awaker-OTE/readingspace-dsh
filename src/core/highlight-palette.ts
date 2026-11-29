import type { BuiltinHighlightColor, ColorLabelsConfig, HighlightColor, HighlightPaletteItem } from './types.ts'

export const DEFAULT_COLOR_LABELS: ColorLabelsConfig = {
  yellow: '核心命题',
  green: '关键论据',
  purple: '存疑思辨',
  blue: '概念方法',
  red: '重点警示',
}

const BUILTIN_HEX: Record<BuiltinHighlightColor, string> = {
  yellow: '#CA8A04',
  green: '#16A34A',
  purple: '#7C3AED',
  blue: '#2563EB',
  red: '#DC2626',
}

export const BUILTIN_HIGHLIGHT_COLORS = Object.keys(BUILTIN_HEX) as BuiltinHighlightColor[]

export function normalizeHighlightPalette(
  raw: unknown,
  labels: Partial<ColorLabelsConfig> = DEFAULT_COLOR_LABELS,
): HighlightPaletteItem[] {
  const palette = new Map<HighlightColor, HighlightPaletteItem>()
  const builtin = (id: BuiltinHighlightColor, label?: string): HighlightPaletteItem => ({
    id,
    hex: BUILTIN_HEX[id],
    label: label || labels[id] || DEFAULT_COLOR_LABELS[id],
    builtin: true,
  })
  let customCount = 0
  for (const value of Array.isArray(raw) ? raw : []) {
    if (!value || typeof value !== 'object') continue
    const { id, hex, label } = value as Partial<HighlightPaletteItem>
    const cleanLabel = typeof label === 'string' ? label.trim().slice(0, 14) : ''
    if (typeof id === 'string' && Object.hasOwn(BUILTIN_HEX, id)) {
      const color = id as BuiltinHighlightColor
      if (!palette.has(color)) palette.set(color, builtin(color, cleanLabel))
      continue
    }
    const customHex = typeof id === 'string' ? id.trim().toLowerCase().match(/^c-(#[0-9a-f]{6})$/)?.[1] : undefined
    const cleanHex = customHex ?? (typeof hex === 'string' ? hex.trim().toLowerCase() : '')
    if (!/^#[0-9a-f]{6}$/.test(cleanHex) || customCount >= 7) continue
    const color = `c-${cleanHex}` as HighlightColor
    if (palette.has(color)) continue
    palette.set(color, { id: color, hex: cleanHex, label: cleanLabel || '自定义标注', builtin: false })
    customCount++
  }
  for (const id of BUILTIN_HIGHLIGHT_COLORS) {
    if (!palette.has(id)) palette.set(id, builtin(id))
  }
  return [...palette.values()]
}

export const DEFAULT_HIGHLIGHT_PALETTE = normalizeHighlightPalette(undefined)
