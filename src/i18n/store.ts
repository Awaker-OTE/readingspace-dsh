/**
 * Client-side reactive locale store (zero runtime deps besides React's `useSyncExternalStore`).
 *
 * Resolution order: config `language` preference → DSH host locale → `navigator.language` → `en`.
 * `state.ts` pushes the persisted config preference in after `overview` loads; subscribed
 * components re-render instantaneously on language change with zero workbench reload.
 */
import { useMemo, useSyncExternalStore } from 'react'
import {
  formatDate,
  formatNumber,
  resolveLocaleId,
  translate,
  translateShort,
  type MessageKey,
  type ResolvedLocaleId,
  type TranslateArgsFor,
} from './engine.ts'
import { tError, type StructuredRsError } from './errors.ts'
import type { ZhCN } from './locales/zh-CN/index.ts'
import type { InterpolationParams, LanguagePreference } from './types.ts'

const PREFERENCE_STORAGE_KEY = 'dsh-readingspace:language:v1'
const PSEUDO_STORAGE_KEY = 'dsh-readingspace:pseudo-locale:v1'

function readCachedPreference(): LanguagePreference {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(PREFERENCE_STORAGE_KEY)
      if (v === 'zh-CN' || v === 'en' || v === 'ja' || v === 'auto') return v
    }
  } catch {
    /* ignore */
  }
  return 'auto'
}

function detectPseudo(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(PSEUDO_STORAGE_KEY) === 'true') {
      return true
    }
  } catch {
    /* ignore */
  }
  try {
    if (typeof URLSearchParams !== 'undefined' && typeof location !== 'undefined') {
      return new URLSearchParams(location.search).get('rs-pseudo') === '1'
    }
  } catch {
    /* ignore */
  }
  return false
}

class I18nStore {
  private preference: LanguagePreference = readCachedPreference()
  private hostLocale: string | undefined
  private locale: ResolvedLocaleId = this.resolve()
  private readonly listeners = new Set<() => void>()

  private resolve(): ResolvedLocaleId {
    return resolveLocaleId({
      preference: this.preference,
      hostLocale: this.hostLocale,
      navigatorLang: typeof navigator !== 'undefined' ? navigator.language : undefined,
      pseudo: detectPseudo(),
    })
  }

  getSnapshot = (): ResolvedLocaleId => this.locale

  getResolvedLocale = (): ResolvedLocaleId => this.locale

  getPreference = (): LanguagePreference => this.preference

  getHostLocale = (): string | undefined => this.hostLocale

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(next: ResolvedLocaleId): void {
    if (next === this.locale) return
    this.locale = next
    for (const fn of this.listeners) {
      try {
        fn()
      } catch {
        /* ignore */
      }
    }
  }

  /** Persists the user preference and re-resolves immediately (zero full-workbench refresh). */
  setPreference = (preference: LanguagePreference): ResolvedLocaleId => {
    this.preference = preference
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(PREFERENCE_STORAGE_KEY, preference)
    } catch {
      /* ignore */
    }
    const next = this.resolve()
    this.emit(next)
    return next
  }

  /** Injects the DSH host locale (wired defensively from `@deepseek-ai/dsh-client-locale`). */
  setHostLocale = (hostLocale: string | undefined): ResolvedLocaleId => {
    const clean = typeof hostLocale === 'string' && hostLocale.trim() ? hostLocale.trim() : undefined
    if (clean === this.hostLocale) return this.locale
    this.hostLocale = clean
    const next = this.resolve()
    this.emit(next)
    return next
  }
}

/** Module-level singleton shared by `api.ts` (`X-RS-Locale` header) and React components. */
export const i18nStore = new I18nStore()

/** Returns the currently resolved locale without a React subscription. */
export function getResolvedLocale(): ResolvedLocaleId {
  return i18nStore.getSnapshot()
}

/** React hook: re-renders the subscribing component when the resolved locale changes. */
export function useResolvedLocale(): ResolvedLocaleId {
  return useSyncExternalStore(i18nStore.subscribe, i18nStore.getSnapshot, i18nStore.getSnapshot)
}

/** Ergonomic React hook providing `locale`, `t`, `tShort`, `tError`, `formatNumber`, `formatDate`. */
export function useI18n() {
  const locale = useResolvedLocale()
  return useMemo(() => {
    const t = <K extends MessageKey>(key: K, ...args: TranslateArgsFor<ZhCN, K>): string =>
      translate(locale, key, ...args)
    const tShort = <K extends MessageKey>(key: K, ...args: TranslateArgsFor<ZhCN, K>): string =>
      translateShort(locale, key, ...args)
    const fmtError = (err: StructuredRsError | Error | unknown, params?: InterpolationParams): string =>
      tError(locale, err, params)
    const fmtNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
      formatNumber(locale, value, options)
    const fmtDate = (value: Date | number | string, options?: Intl.DateTimeFormatOptions): string =>
      formatDate(locale, value, options)
    return {
      locale,
      preference: i18nStore.getPreference(),
      t,
      tShort,
      tError: fmtError,
      formatNumber: fmtNumber,
      formatDate: fmtDate,
    }
  }, [locale])
}
