import { en } from './locales/en/index.ts'
import { ja } from './locales/ja/index.ts'
import { zhCN, type ZhCN } from './locales/zh-CN/index.ts'
import type {
  InterpolationParams,
  LocaleId,
  ResolvedLocaleId,
  TranslateArgsFor,
} from './types.ts'

export type {
  ExactLocaleSchema,
  ExtractPlaceholders,
  InterpolationParams,
  LabelPair,
  LanguagePreference,
  LeafKeys,
  LocaleId,
  MessageKeyOf,
  MessageLeaf,
  MessageTree,
  MessageValueAt,
  ResolvedLocaleId,
  TranslateArgsFor,
} from './types.ts'

/** The full trilingual catalog keyed by resolved locale id (dev `pseudo` excluded). */
export const LOCALES = { 'zh-CN': zhCN, en, ja } as const
export type LocaleCatalog = typeof LOCALES

/** All leaf dot-path message keys derived from the `zh-CN` authoritative tree. */
export type MessageKey = import('./types.ts').LeafKeys<ZhCN>

export const LOCALE_IDS: readonly LocaleId[] = ['zh-CN', 'en', 'ja'] as const

/** `true` for the three real locales (excludes dev-only `pseudo`). */
export function isLocaleId(v: unknown): v is LocaleId {
  return v === 'zh-CN' || v === 'en' || v === 'ja'
}

/** Whitespace-tolerant locale normalization; returns `null` for anything invalid (including `'auto'`). */
export function normalizeLocaleId(raw: unknown): LocaleId | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim().toLowerCase().replace(/_/g, '-')
  if (!v || v === 'auto') return null
  if (v === 'zh' || v === 'zh-cn' || v === 'zh-hans' || v === 'zh-sg' || v === 'zh-tw' || v === 'zh-hk' || v === 'zhcn') {
    return 'zh-CN'
  }
  if (v === 'ja' || v === 'ja-jp' || v === 'jp') return 'ja'
  if (v === 'en' || v === 'en-us' || v === 'en-gb' || v === 'en-au' || v === 'en-ca') return 'en'
  return null
}

/** Maps a BCP-47 `navigator.language` / host locale string to one of the three locales. */
export function normalizeNavigatorLanguage(raw?: string): LocaleId | null {
  if (!raw) return null
  const lower = raw.trim().toLowerCase().replace(/_/g, '-')
  if (lower.startsWith('zh')) return 'zh-CN'
  if (lower.startsWith('ja')) return 'ja'
  if (lower.startsWith('en')) return 'en'
  return null
}

/**
 * Resolves the runtime locale using the documented priority order:
 * `config.language` (non-`auto`) → DSH host locale → `navigator.language` → `en` fallback.
 * A dev-only `pseudo` flag overrides output for l10n QA (see `pseudoLocalize`).
 */
export function resolveLocaleId(opts: {
  preference?: unknown
  hostLocale?: unknown
  navigatorLang?: string
  pseudo?: boolean
}): ResolvedLocaleId {
  if (opts.pseudo) return 'pseudo'
  const fromPref = normalizeLocaleId(opts.preference)
  if (fromPref) return fromPref
  const fromHost = typeof opts.hostLocale === 'string' ? normalizeNavigatorLanguage(opts.hostLocale) : null
  if (fromHost) return fromHost
  const fromNav = normalizeNavigatorLanguage(opts.navigatorLang)
  if (fromNav) return fromNav
  return 'en'
}

/**
 * Host-side helper: resolves effective locale from saved config + incoming HTTP headers
 * (`X-RS-Locale` / `Accept-Language`). Pure Node-safe (no browser globals).
 */
export function resolveRequestLocale(
  headers?: Record<string, string | string[] | undefined> | null,
  configLanguage?: unknown,
): LocaleId {
  const fromConfig = normalizeLocaleId(configLanguage)
  if (fromConfig) return fromConfig
  if (headers) {
    const pick = (name: string): string | undefined => {
      const v = headers[name] ?? headers[name.toLowerCase()]
      return Array.isArray(v) ? v[0] : v
    }
    const rsLocale = normalizeLocaleId(pick('x-rs-locale')) ?? normalizeNavigatorLanguage(pick('x-rs-locale'))
    if (rsLocale) return rsLocale
    const acceptLang = pick('accept-language')?.split(',')[0]?.split(';')[0]
    const fromAccept = normalizeNavigatorLanguage(acceptLang)
    if (fromAccept) return fromAccept
  }
  return 'en'
}

/** Replaces every `{name}` placeholder with `params[name]` (missing params stay literal). */
export function interpolate(template: string, params?: InterpolationParams): string {
  if (!params) return template
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  )
}

/** Walks a dot-path (`a.b.c`) through a nested dictionary and returns the leaf string. */
function lookupLeaf(tree: unknown, key: string): string | undefined {
  const parts = key.split('.')
  let node: unknown = tree
  for (const part of parts) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return typeof node === 'string' ? node : undefined
}

/**
 * Resolves the message string for a dot-path key in the given locale.
 * Fallback chain: `locale` → `en` (for non-en/zh locales) → `zh-CN` → `key`.
 * In `pseudo` mode the `en` string is pseudo-localized to expose hardcoded text.
 */
export function translate<K extends MessageKey>(
  locale: ResolvedLocaleId,
  key: K,
  ...args: TranslateArgsFor<ZhCN, K>
): string {
  const params = args[0] as InterpolationParams | undefined
  return translateDynamic(locale, key, params)
}

/** Dynamic-key translation helper (when key is computed at runtime, e.g. error maps). */
export function translateDynamic(
  locale: ResolvedLocaleId,
  key: MessageKey,
  params?: InterpolationParams,
): string {
  const primaryTree = locale === 'pseudo' ? en : LOCALES[locale]
  const raw =
    lookupLeaf(primaryTree, key) ??
    (locale === 'ja' ? lookupLeaf(en, key) : undefined) ??
    lookupLeaf(zhCN, key) ??
    key
  const out = interpolate(raw, params)
  return locale === 'pseudo' ? pseudoLocalize(out) : out
}

/**
 * Resolves the compact (`*Short` sibling key) form of a message, falling back to the
 * full form when the short key is absent. Used by three-state narrow buttons.
 */
export function translateShort<K extends MessageKey>(
  locale: ResolvedLocaleId,
  key: K,
  ...args: TranslateArgsFor<ZhCN, K>
): string {
  const params = args[0] as InterpolationParams | undefined
  const shortKey = `${key}Short`
  const primaryTree = locale === 'pseudo' ? en : LOCALES[locale]
  const short =
    lookupLeaf(primaryTree, shortKey) ??
    (locale === 'ja' ? lookupLeaf(en, shortKey) : undefined)
  if (short !== undefined) {
    const out = interpolate(short, params)
    return locale === 'pseudo' ? pseudoLocalize(out) : out
  }
  return translateDynamic(locale, key, params)
}

/** Maps a resolved locale id to a standard BCP-47 tag for `Intl.*` APIs. */
export function toIntlLocale(locale: ResolvedLocaleId): string {
  if (locale === 'zh-CN') return 'zh-CN'
  if (locale === 'ja') return 'ja-JP'
  return 'en-US'
}

/** Locale-aware number formatter using native `Intl.NumberFormat`. */
export function formatNumber(
  locale: ResolvedLocaleId,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  try {
    return new Intl.NumberFormat(toIntlLocale(locale), options).format(value)
  } catch {
    return String(value)
  }
}

/** Locale-aware date/time formatter using native `Intl.DateTimeFormat`. */
export function formatDate(
  locale: ResolvedLocaleId,
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  try {
    return new Intl.DateTimeFormat(toIntlLocale(locale), options).format(d)
  } catch {
    return d.toISOString()
  }
}

/** Dev-only pseudo-localization: wraps text with brackets + diacritics + ~35% stretch. */
export function pseudoLocalize(text: string): string {
  const table: Record<string, string> = {
    a: 'ä', b: 'ƀ', c: 'ć', d: 'đ', e: 'ē', f: 'ƒ', g: 'ĝ', h: 'ħ', i: 'ī', j: 'ĵ',
    k: 'ķ', l: 'ļ', m: 'ɱ', n: 'ń', o: 'ö', p: 'þ', q: 'ɋ', r: 'ŕ', s: 'ş', t: 'ţ',
    u: 'ū', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ŷ', z: 'ź',
  }
  let out = ''
  for (const ch of text) {
    const lower = ch.toLowerCase()
    out += table[lower] ?? ch
  }
  return `[!! ${out} — — !!]`
}

/** Convenience translator closure bound to a fixed resolved locale. */
export function createTranslator(locale: ResolvedLocaleId) {
  const t = <K extends MessageKey>(key: K, ...args: TranslateArgsFor<ZhCN, K>): string =>
    translate(locale, key, ...args)
  const tShort = <K extends MessageKey>(key: K, ...args: TranslateArgsFor<ZhCN, K>): string =>
    translateShort(locale, key, ...args)
  const fmtNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
    formatNumber(locale, value, options)
  const fmtDate = (value: Date | number | string, options?: Intl.DateTimeFormatOptions): string =>
    formatDate(locale, value, options)
  return { locale, t, tShort, formatNumber: fmtNumber, formatDate: fmtDate }
}
