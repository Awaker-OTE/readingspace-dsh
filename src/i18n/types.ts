/**
 * ReadingSpace DSH — Zero-dependency i18n type kernel (shared by Host & Client).
 *
 * Design principles:
 * 1. `zh-CN` is the single authoritative copy source; dictionary KEYS are always
 *    semantic English dot-paths (never Chinese), e.g. `reader.toolbar.bilingual`.
 * 2. `en` / `ja` modules must be 1:1 structurally identical to `zh-CN` — enforced
 *    at compile time via `satisfies ExactLocaleSchema<typeof zhModule>` AND at runtime
 *    by `src/core/i18n-gate.test.ts` (exact placeholder-set parity & leak checks).
 * 3. Call sites get compile-time placeholder checking via `ParamsForKey<T, K>`:
 *    if a message contains `{count}`, calling `t('...', ...)` without `{ count }` fails `tsc`.
 * 4. Compact ("short") strings for narrow toolbars are expressed as a sibling key
 *    with the `Short` suffix (e.g. `nav.spaces.archive` + `nav.spaces.archiveShort`);
 *    `tShort()` resolves the short form and falls back to the full form automatically.
 */

/** The three product languages (`pseudo` is dev-only, see `ResolvedLocaleId`). */
export type LocaleId = 'zh-CN' | 'en' | 'ja'

/** User-facing language preference stored in `ReadingSpacePluginConfig.language`. */
export type LanguagePreference = 'auto' | LocaleId

/** Locale actually rendered at runtime — includes the dev-only `pseudo` l10n QA mode. */
export type ResolvedLocaleId = LocaleId | 'pseudo'

/**
 * Extracts the union of `{placeholder}` names from a literal string at the type level.
 * Example: `ExtractPlaceholders<'Total {count} of {title}'>` => `'count' | 'title'`.
 */
export type ExtractPlaceholders<S extends string> =
  S extends `${string}{${infer Key}}${infer Rest}` ? Key | ExtractPlaceholders<Rest> : never

/** A leaf message is always a `string` (interpolation-safe). */
export type MessageLeaf = string

/** A locale module / dictionary node: either a leaf string or a nested record of the same. */
export type MessageTree = { readonly [key: string]: MessageLeaf | MessageTree }

/**
 * Recursively requires the target language object to have the EXACT same key set as
 * `Base`, with leaves widened to `string` and nested objects recurred.
 * Missing keys, extra keys, and non-string leaves all fail to compile.
 */
export type ExactLocaleSchema<Base> = {
  readonly [K in keyof Base]: Base[K] extends string
    ? string
    : Base[K] extends Record<string, unknown>
      ? ExactLocaleSchema<Base[K]>
      : never
}

type JoinPath<A extends string, B extends string> = A extends '' ? B : `${A}.${B}`

/** Flattens a message tree into the union of all leaf dot-path keys. */
export type LeafKeys<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? JoinPath<Prefix, K>
    : T[K] extends Record<string, unknown>
      ? LeafKeys<T[K], JoinPath<Prefix, K>>
      : never
}[keyof T & string]

/** Resolves the literal string value at a dot-path key `K` inside tree `T`. */
export type MessageValueAt<T, K extends string> =
  K extends `${infer Head}.${infer Tail}`
    ? Head extends keyof T
      ? MessageValueAt<T[Head], Tail>
      : never
    : K extends keyof T
      ? T[K] extends string
        ? T[K]
        : never
      : never

/** Placeholder parameters passed to `t()` / `translate()`. */
export type InterpolationParams = Record<string, string | number>

/**
 * Compile-time parameter tuple required for key `K` in tree `T`:
 * - Keys with `{a}` and `{b}` require `[params: { a: string | number; b: string | number }]`.
 * - Keys with no placeholders accept `[]` (or an optional `params?: InterpolationParams`).
 */
export type TranslateArgsFor<T, K extends string> =
  [ExtractPlaceholders<MessageValueAt<T, K>>] extends [never]
    ? [params?: InterpolationParams]
    : [params: Record<ExtractPlaceholders<MessageValueAt<T, K>>, string | number>]

/** A semantic English dot-path key resolved against a concrete dictionary tree. */
export type MessageKeyOf<T> = LeafKeys<T>

/** A `label` / `short` pair used by three-state compact buttons. */
export interface LabelPair {
  /** Full label (used in `both` / `text` wide layouts and `aria-label`). */
  label: string
  /** Compact label (used in `both` / `text` narrow layouts when available). */
  short: string
}
