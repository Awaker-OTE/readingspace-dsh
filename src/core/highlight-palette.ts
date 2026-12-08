import { LOCALE_IDS, translate, type ResolvedLocaleId } from '../i18n/engine.ts'
import { zhCN } from '../i18n/locales/zh-CN/index.ts'
import type { BuiltinHighlightColor, ColorLabelsConfig, HighlightColor, HighlightPaletteItem } from './types.ts'

export function getDefaultColorLabels(locale: ResolvedLocaleId = 'zh-CN'): ColorLabelsConfig {
  return {
    yellow: translate(locale, 'workbench.highlightColors.yellow'),
    green: translate(locale, 'workbench.highlightColors.green'),
    purple: translate(locale, 'workbench.highlightColors.purple'),
    blue: translate(locale, 'workbench.highlightColors.blue'),
    red: translate(locale, 'workbench.highlightColors.red'),
  }
}

export const DEFAULT_COLOR_LABELS: ColorLabelsConfig = {
  yellow: zhCN.workbench.highlightColors.yellow,
  green: zhCN.workbench.highlightColors.green,
  purple: zhCN.workbench.highlightColors.purple,
  blue: zhCN.workbench.highlightColors.blue,
  red: zhCN.workbench.highlightColors.red,
}

const BUILTIN_HEX: Record<BuiltinHighlightColor, string> = {
  yellow: '#CA8A04',
  green: '#16A34A',
  purple: '#7C3AED',
  blue: '#2563EB',
  red: '#DC2626',
}

export const BUILTIN_HIGHLIGHT_COLORS = Object.keys(BUILTIN_HEX) as BuiltinHighlightColor[]

const BUILTIN_DEFAULT_LABEL_SETS: Record<BuiltinHighlightColor, ReadonlySet<string>> = {
  yellow: new Set(LOCALE_IDS.map((l) => translate(l, 'workbench.highlightColors.yellow'))),
  green: new Set(LOCALE_IDS.map((l) => translate(l, 'workbench.highlightColors.green'))),
  purple: new Set(LOCALE_IDS.map((l) => translate(l, 'workbench.highlightColors.purple'))),
  blue: new Set(LOCALE_IDS.map((l) => translate(l, 'workbench.highlightColors.blue'))),
  red: new Set(LOCALE_IDS.map((l) => translate(l, 'workbench.highlightColors.red'))),
}

const CUSTOM_DEFAULT_LABEL_SET = new Set(
  LOCALE_IDS.map((l) => translate(l, 'workbench.highlightColors.customDefault')),
)

/**
 * Resolves a highlight color's display name for the active locale without locking
 * legacy persisted default Chinese labels when switching to English or Japanese.
 * User-customized names are preserved verbatim.
 */
export function resolveHighlightColorLabel(
  id: HighlightColor,
  storedLabel: string | undefined,
  locale: ResolvedLocaleId,
): string {
  const clean = typeof storedLabel === 'string' ? storedLabel.trim() : ''
  if (Object.hasOwn(BUILTIN_HEX, id)) {
    const builtinId = id as BuiltinHighlightColor
    if (!clean || BUILTIN_DEFAULT_LABEL_SETS[builtinId].has(clean)) {
      return getDefaultColorLabels(locale)[builtinId]
    }
    return clean
  }
  if (!clean || CUSTOM_DEFAULT_LABEL_SET.has(clean)) {
    return translate(locale, 'workbench.highlightColors.customDefault')
  }
  return clean
}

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
    palette.set(color, {
      id: color,
      hex: cleanHex,
      label: cleanLabel || zhCN.workbench.highlightColors.customDefault,
      builtin: false,
    })
    customCount++
  }
  for (const id of BUILTIN_HIGHLIGHT_COLORS) {
    if (!palette.has(id)) palette.set(id, builtin(id))
  }
  return [...palette.values()]
}

export const DEFAULT_HIGHLIGHT_PALETTE = normalizeHighlightPalette(undefined)
