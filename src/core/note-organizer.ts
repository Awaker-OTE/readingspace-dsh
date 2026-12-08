/**
 * ReadingSpace DSH — Annotation Symbol Library & Dual-Form Essence Note Organizer Core Model.
 *
 * Shared zero-Node-dependency module used by both Host (`skill-provider`, `config-manager`,
 * `note-organizer-service`, `tools`) and Client (`NoteOrganizerSettings`, `ArchiveAndReaderViews`,
 * `HighlightAndSynapseViews`, `NoteOrganizeAuthCard`).
 */
import { LOCALE_IDS, LOCALES, pseudoLocalize, translate, type LocaleId, type ResolvedLocaleId } from '../i18n/engine.ts'
import type { AnnotationStyle, HighlightColor, OptimizedHighlight } from './types.ts'

export type SymbolMarkCategory = 'margin' | 'inline'

export interface AnnotationSymbolRule {
  id: string
  /** Display symbol or mark name, e.g. "Highlight", "★", "?" */
  symbol: string
  category: SymbolMarkCategory
  /** Short semantic name, e.g. "Core Points", "Open Question" */
  label: string
  /** Scope rule describing what range this mark applies to */
  scopeRule: string
  /** Default AI disposition instruction when organizing notes */
  actionPrompt: string
  /** Optional linked digital annotation style */
  linkedStyle?: AnnotationStyle
  /** Optional linked digital highlight color */
  linkedColor?: HighlightColor
  enabled: boolean
  builtin?: boolean
}

export type NoteOrganizeOutputTarget =
  | 'visual-essence'
  | 'markdown-doc'
  | 'card-enrich'
  | 'quicknote-todo'
  | 'mindmap'

export type EssenceVisualLayoutId =
  | 'bento-poster'
  | 'mental-model-atlas'
  | 'swiss-cornell'
  | 'timeline-recall'

export type NoteOrganizeSaveBehavior = 'ask-every-time' | 'use-default-targets'

export interface NoteOrganizeModePreset {
  id: string
  title: string
  shortLabel: string
  description: string
  builtin?: boolean
  /** Supports {{symbol_table}}, {{judgment_rules}}, {{output_preference}}, {{visual_layout_guide}}, {{scope_summary}} */
  skillTemplate: string
}

export type AnnotationSymbolPresetId = 'ebook-minimal' | 'paper-general' | 'academic-6'

export interface NoteOrganizerSettings {
  symbols: AnnotationSymbolRule[]
  judgmentRules: string
  modes: NoteOrganizeModePreset[]
  defaultModeId: string
  defaultVisualLayout: EssenceVisualLayoutId
  saveBehavior: NoteOrganizeSaveBehavior
  defaultTargets: NoteOrganizeOutputTarget[]
  activePresetId?: AnnotationSymbolPresetId | 'custom'
}

export interface NoteOrganizerConfigPatch {
  presetId?: AnnotationSymbolPresetId
  symbols?: AnnotationSymbolRule[]
  upsertSymbols?: Array<Partial<AnnotationSymbolRule> & { symbol: string; label: string }>
  removeSymbolIds?: string[]
  judgmentRules?: string
  defaultModeId?: string
  defaultVisualLayout?: EssenceVisualLayoutId
  saveBehavior?: NoteOrganizeSaveBehavior
  defaultTargets?: NoteOrganizeOutputTarget[]
  upsertModes?: Array<Partial<NoteOrganizeModePreset> & { id?: string; title: string; skillTemplate: string }>
}

export interface NoteOrganizerConfigProposal {
  id: string
  title: string
  summary: string
  reasoning?: string
  patch: NoteOrganizerConfigPatch
  nextSettings: NoteOrganizerSettings
  diffItems: string[]
  seq?: number
  createdAt: number
}

export interface NoteOrganizerEnvStatus {
  platform: 'darwin' | 'win32' | 'linux' | 'other'
  platformLabel: string
  tesseractAvailable: boolean
  tesseractVersion?: string
  hasChiSim: boolean
  hasEng: boolean
  ocrReady: boolean
  ocrMessage: string
  installPrompt: string
  /** Optional cross-platform local pure-pixel book-page dewarping CLI detection (e.g. `scan-book-page` or `READINGSPACE_SCAN_SCRIPT`) */
  scanToolAvailable?: boolean
  scanToolCommand?: string
  scanToolMessage?: string
}

export type NoteOrganizeNoiseReason =
  | 'test-card'
  | 'duplicate-review'
  | 'duplicate-doodle'
  | 'short-fragment'

export interface NoteOrganizeNoiseCandidate {
  highlightId: string
  reason: NoteOrganizeNoiseReason
  reasonLabel: string
  preview: string
  chapter?: string
  duplicateOfId?: string
}

export interface NoteOrganizeDoodleCandidate {
  highlightId: string
  chapter?: string
  anchorText: string
  imageAssetPath: string
  absImagePath?: string
  needsRightPageCompletion: boolean
  ocrText?: string
  ocrStatus: 'ok' | 'unavailable' | 'skipped' | 'empty'
}

export interface NoteOrganizeHighlightItem {
  id: string
  chapter?: string
  pageNumber?: number
  content: string
  cardTitle?: string
  style: AnnotationStyle
  color: HighlightColor
  tags: string[]
  comments: Array<{ id: string; type: 'ai' | 'manual' | 'fusion'; content: string }>
  isDoodle: boolean
  imageAssetPath?: string
  absImagePath?: string
  ocrText?: string
  sourceKind?: string
  created: number
}

export interface NoteOrganizeBundle {
  scope: 'archive' | 'selection'
  archive?: {
    id: string
    title: string
    author?: string
    itemType: string
    notePath: string
    progress: number
    readingStatus: string
    essenceDocPath?: string
    essenceUpdatedAt?: number
    essenceVisualChartId?: string
  }
  mode: NoteOrganizeModePreset
  defaultVisualLayout: EssenceVisualLayoutId
  saveBehavior: NoteOrganizeSaveBehavior
  defaultTargets: NoteOrganizeOutputTarget[]
  enabledSymbols: AnnotationSymbolRule[]
  judgmentRules: string
  envStatus: NoteOrganizerEnvStatus
  channel: 'vision-or-ocr' | 'text-only' | 'vision-or-text-fallback'
  stats: {
    totalCards: number
    doodleCards: number
    commentCount: number
    noiseCandidateCount: number
    doodleNeedsCompletionCount: number
    ocrExtractedCount: number
    unparsedImageCount: number
  }
  noiseCandidates: NoteOrganizeNoiseCandidate[]
  doodleCandidates: NoteOrganizeDoodleCandidate[]
  highlights: NoteOrganizeHighlightItem[]
}

export interface NoteOrganizeEnrichPatch {
  highlightId: string
  appendComment?: string
  addTags?: string[]
  cardTitle?: string
}

export interface NoteOrganizeTodoItem {
  title: string
  content: string
  tags?: string[]
  priority?: 'high' | 'medium' | 'low' | 'none'
}

export interface NoteOrganizeApplyRequest {
  archiveId?: string
  modeId?: string
  /** Optional visual essence board saved to Visual Canvas (`kind: 'essence'`) */
  visualEssence?: {
    title: string
    summary?: string
    widgetCode: string
    tags?: string[]
    layoutId?: EssenceVisualLayoutId
  }
  /** Optional Markdown structured essence note mounted under `.reading-space/essence-notes/{archiveId}.md` */
  markdownDoc?: {
    title?: string
    content: string
    tags?: string[]
  }
  /** Explicit user confirmation required before deleting noise highlight cards */
  confirmCleanHighlights?: boolean
  cleanHighlightIds?: string[]
  /** Append doodle transcriptions / cleaned tags back onto existing highlight cards */
  enrichHighlights?: NoteOrganizeEnrichPatch[]
  /** Actionable items from □ marks converted to reading todos */
  todos?: NoteOrganizeTodoItem[]
  /** Optional book MindMap created or updated alongside essence notes */
  mindMap?: {
    id?: string
    title: string
    description?: string
    rootJson: string
  }
}

export interface NoteOrganizeApplyResult {
  archiveId?: string
  archiveTitle?: string
  visualChart?: {
    id: string
    title: string
  }
  essenceDoc?: {
    archiveId?: string
    essenceDocPath?: string
    standaloneArchiveId?: string
    title: string
    updatedAt: number
  }
  cleanedHighlightIds: string[]
  enrichedHighlightIds: string[]
  createdTodoIds: string[]
  mindMap?: {
    id: string
    title: string
  }
  skippedReasons: string[]
}

export interface NoteOrganizeProposal {
  id: string
  title: string
  archiveId?: string
  archiveTitle?: string
  modeId: string
  modeTitle: string
  summary: string
  visualLayoutId?: EssenceVisualLayoutId
  visualEssence?: {
    title: string
    summary?: string
    widgetCode: string
    tags?: string[]
  }
  markdownDoc?: {
    title: string
    content: string
    tags?: string[]
  }
  cleanCandidates: Array<{
    highlightId: string
    reason: string
    preview: string
  }>
  enrichCandidates: Array<{
    highlightId: string
    preview?: string
    appendComment?: string
    addTags?: string[]
  }>
  todoCandidates: NoteOrganizeTodoItem[]
  mindMap?: {
    title: string
    description?: string
    rootJson: string
  }
  defaultTargets: NoteOrganizeOutputTarget[]
  seq?: number
  createdAt: number
}

type OrganizerDict = (typeof LOCALES)[LocaleId]['organizer']
type BuiltinSymbolDictKey = keyof OrganizerDict['symbols']
type BuiltinPresetDictKey = keyof OrganizerDict['presets']
type BuiltinModeDictKey = keyof OrganizerDict['modes']
type ScopeRulePresetKey = keyof OrganizerDict['scopeRulePresets']

function resolveBaseLocale(locale: ResolvedLocaleId): LocaleId {
  return locale === 'pseudo' ? 'en' : locale
}

function getOrganizerDict(locale: ResolvedLocaleId): OrganizerDict {
  return LOCALES[resolveBaseLocale(locale)].organizer
}

function localizeRawText(locale: ResolvedLocaleId, value: string): string {
  return locale === 'pseudo' ? pseudoLocalize(value) : value
}

const TEMPLATE_VARIABLE_SPECS: ReadonlyArray<{
  token: string
  dictKey: keyof OrganizerDict['templateVariables']
}> = [
  { token: '{{symbol_table}}', dictKey: 'symbolTable' },
  { token: '{{judgment_rules}}', dictKey: 'judgmentRules' },
  { token: '{{output_preference}}', dictKey: 'outputPreference' },
  { token: '{{visual_layout_guide}}', dictKey: 'visualLayoutGuide' },
  { token: '{{scope_summary}}', dictKey: 'scopeSummary' },
]

export function getLocalizedTemplateVariables(locale: ResolvedLocaleId = 'zh-CN'): ReadonlyArray<{
  token: string
  label: string
  description: string
}> {
  const dict = getOrganizerDict(locale).templateVariables
  return TEMPLATE_VARIABLE_SPECS.map(({ token, dictKey }) => ({
    token,
    label: localizeRawText(locale, dict[dictKey].label),
    description: localizeRawText(locale, dict[dictKey].description),
  }))
}

export const NOTE_ORGANIZE_TEMPLATE_VARIABLES: ReadonlyArray<{
  token: string
  label: string
  description: string
}> = getLocalizedTemplateVariables('zh-CN')

const OUTPUT_TARGET_SPECS: ReadonlyArray<{
  id: NoteOrganizeOutputTarget
  dictKey: keyof OrganizerDict['outputTargets']
}> = [
  { id: 'visual-essence', dictKey: 'visualEssence' },
  { id: 'markdown-doc', dictKey: 'markdownDoc' },
  { id: 'card-enrich', dictKey: 'cardEnrich' },
  { id: 'quicknote-todo', dictKey: 'quicknoteTodo' },
  { id: 'mindmap', dictKey: 'mindmap' },
]

export function getLocalizedOutputTargets(locale: ResolvedLocaleId = 'zh-CN'): ReadonlyArray<{
  id: NoteOrganizeOutputTarget
  label: string
  shortLabel: string
  description: string
}> {
  const dict = getOrganizerDict(locale).outputTargets
  return OUTPUT_TARGET_SPECS.map(({ id, dictKey }) => ({
    id,
    label: localizeRawText(locale, dict[dictKey].label),
    shortLabel: localizeRawText(locale, dict[dictKey].shortLabel),
    description: localizeRawText(locale, dict[dictKey].description),
  }))
}

export const NOTE_ORGANIZE_OUTPUT_TARGETS: ReadonlyArray<{
  id: NoteOrganizeOutputTarget
  label: string
  shortLabel: string
  description: string
}> = getLocalizedOutputTargets('zh-CN')

const VISUAL_LAYOUT_SPECS: ReadonlyArray<{
  id: EssenceVisualLayoutId
  dictKey: keyof OrganizerDict['visualLayouts']
}> = [
  { id: 'bento-poster', dictKey: 'bentoPoster' },
  { id: 'mental-model-atlas', dictKey: 'mentalModelAtlas' },
  { id: 'swiss-cornell', dictKey: 'swissCornell' },
  { id: 'timeline-recall', dictKey: 'timelineRecall' },
]

export function getLocalizedEssenceLayouts(locale: ResolvedLocaleId = 'zh-CN'): ReadonlyArray<{
  id: EssenceVisualLayoutId
  label: string
  shortLabel: string
  description: string
  promptSpec: string
}> {
  const dict = getOrganizerDict(locale).visualLayouts
  return VISUAL_LAYOUT_SPECS.map(({ id, dictKey }) => ({
    id,
    label: localizeRawText(locale, dict[dictKey].label),
    shortLabel: localizeRawText(locale, dict[dictKey].shortLabel),
    description: localizeRawText(locale, dict[dictKey].description),
    promptSpec: localizeRawText(locale, dict[dictKey].promptSpec),
  }))
}

export const ESSENCE_VISUAL_LAYOUTS: ReadonlyArray<{
  id: EssenceVisualLayoutId
  label: string
  shortLabel: string
  description: string
  promptSpec: string
}> = getLocalizedEssenceLayouts('zh-CN')

const SCOPE_RULE_PRESET_KEYS: readonly ScopeRulePresetKey[] = [
  'sentence',
  'paragraph',
  'autoPosition',
  'circled',
  'locationOnly',
]

export function getLocalizedScopeRulePresets(locale: ResolvedLocaleId = 'zh-CN'): ReadonlyArray<{
  label: string
  value: string
}> {
  const dict = getOrganizerDict(locale).scopeRulePresets
  return SCOPE_RULE_PRESET_KEYS.map((key) => ({
    label: localizeRawText(locale, dict[key].label),
    value: localizeRawText(locale, dict[key].value),
  }))
}

export const SYMBOL_SCOPE_RULE_PRESETS: ReadonlyArray<{ label: string; value: string }> =
  getLocalizedScopeRulePresets('zh-CN')

export function getLocalizedScopeRuleValue(scopeRule: string, locale: ResolvedLocaleId = 'zh-CN'): string {
  const trimmed = scopeRule.trim()
  if (!trimmed) return localizeRawText(locale, getOrganizerDict(locale).defaults.fallbackScopeRule)
  for (const key of SCOPE_RULE_PRESET_KEYS) {
    if (LOCALE_IDS.some((loc) => LOCALES[loc].organizer.scopeRulePresets[key].value.trim() === trimmed)) {
      return localizeRawText(locale, getOrganizerDict(locale).scopeRulePresets[key].value)
    }
  }
  if (LOCALE_IDS.some((loc) => LOCALES[loc].organizer.defaults.fallbackScopeRule.trim() === trimmed)) {
    return localizeRawText(locale, getOrganizerDict(locale).defaults.fallbackScopeRule)
  }
  return scopeRule
}

const VALID_OUTPUT_TARGETS = new Set<NoteOrganizeOutputTarget>(NOTE_ORGANIZE_OUTPUT_TARGETS.map((t) => t.id))
const VALID_VISUAL_LAYOUTS = new Set<EssenceVisualLayoutId>(ESSENCE_VISUAL_LAYOUTS.map((l) => l.id))

interface BuiltinSymbolSpec {
  id: string
  dictKey: BuiltinSymbolDictKey
  fixedSymbol?: string
  category: SymbolMarkCategory
  linkedStyle?: AnnotationStyle
  linkedColor?: HighlightColor
}

const EBOOK_MINIMAL_SYMBOL_SPECS: readonly BuiltinSymbolSpec[] = [
  { id: 'sym-ebook-core', dictKey: 'ebookCore', category: 'inline', linkedStyle: 'highlight', linkedColor: 'yellow' },
  { id: 'sym-ebook-evidence', dictKey: 'ebookEvidence', category: 'inline', linkedStyle: 'underline', linkedColor: 'green' },
  { id: 'sym-ebook-question', dictKey: 'ebookQuestion', category: 'inline', linkedStyle: 'wavy', linkedColor: 'purple' },
  { id: 'sym-ebook-thought', dictKey: 'ebookThought', category: 'margin', linkedStyle: 'highlight', linkedColor: 'blue' },
]

const PAPER_GENERAL_SYMBOL_SPECS: readonly BuiltinSymbolSpec[] = [
  { id: 'sym-paper-star', dictKey: 'paperStar', fixedSymbol: '★', category: 'margin', linkedStyle: 'highlight', linkedColor: 'yellow' },
  { id: 'sym-paper-question', dictKey: 'paperQuestion', fixedSymbol: '?', category: 'margin', linkedStyle: 'wavy', linkedColor: 'purple' },
  { id: 'sym-paper-alert', dictKey: 'paperAlert', fixedSymbol: '!', category: 'margin', linkedStyle: 'highlight', linkedColor: 'red' },
  { id: 'sym-paper-term', dictKey: 'paperTerm', fixedSymbol: '○', category: 'inline', linkedStyle: 'highlight', linkedColor: 'blue' },
  { id: 'sym-paper-todo', dictKey: 'paperTodo', fixedSymbol: '□', category: 'margin' },
  { id: 'sym-paper-quote', dictKey: 'paperQuote', fixedSymbol: '—', category: 'inline', linkedStyle: 'underline', linkedColor: 'green' },
]

const ACADEMIC_SYMBOL_SPECS: readonly BuiltinSymbolSpec[] = [
  { id: 'sym-acad-rq', dictKey: 'acadRq', fixedSymbol: 'RQ', category: 'margin', linkedStyle: 'highlight', linkedColor: 'purple' },
  { id: 'sym-acad-method', dictKey: 'acadMethod', fixedSymbol: 'M', category: 'margin', linkedStyle: 'highlight', linkedColor: 'blue' },
  { id: 'sym-acad-finding', dictKey: 'acadFinding', fixedSymbol: 'R', category: 'margin', linkedStyle: 'highlight', linkedColor: 'yellow' },
  { id: 'sym-acad-limit', dictKey: 'acadLimit', fixedSymbol: 'L', category: 'inline', linkedStyle: 'wavy', linkedColor: 'red' },
  { id: 'sym-acad-cite', dictKey: 'acadCite', fixedSymbol: 'C', category: 'inline', linkedStyle: 'underline', linkedColor: 'green' },
  { id: 'sym-acad-action', dictKey: 'acadAction', fixedSymbol: 'F', category: 'margin' },
]

const ALL_BUILTIN_SYMBOL_SPECS: readonly BuiltinSymbolSpec[] = [
  ...EBOOK_MINIMAL_SYMBOL_SPECS,
  ...PAPER_GENERAL_SYMBOL_SPECS,
  ...ACADEMIC_SYMBOL_SPECS,
]

const BUILTIN_SYMBOL_SPEC_BY_ID = new Map<string, BuiltinSymbolSpec>(
  ALL_BUILTIN_SYMBOL_SPECS.map((spec) => [spec.id, spec]),
)

function buildSymbolFromSpec(spec: BuiltinSymbolSpec, locale: ResolvedLocaleId): AnnotationSymbolRule {
  const entry = getOrganizerDict(locale).symbols[spec.dictKey] as {
    symbol?: string
    label: string
    scopeRule: string
    actionPrompt: string
  }
  const symbolText = spec.fixedSymbol ?? localizeRawText(locale, entry.symbol ?? '')
  return {
    id: spec.id,
    symbol: symbolText,
    category: spec.category,
    label: localizeRawText(locale, entry.label),
    scopeRule: localizeRawText(locale, entry.scopeRule),
    actionPrompt: localizeRawText(locale, entry.actionPrompt),
    ...(spec.linkedStyle ? { linkedStyle: spec.linkedStyle } : {}),
    ...(spec.linkedColor ? { linkedColor: spec.linkedColor } : {}),
    enabled: true,
    builtin: true,
  }
}

export function getLocalizedSymbolRule(
  rule: AnnotationSymbolRule,
  locale: ResolvedLocaleId = 'zh-CN',
): AnnotationSymbolRule {
  const spec = BUILTIN_SYMBOL_SPEC_BY_ID.get(rule.id)
  if (!spec) {
    const localizedScope = getLocalizedScopeRuleValue(rule.scopeRule, locale)
    return localizedScope === rule.scopeRule ? rule : { ...rule, scopeRule: localizedScope }
  }

  const target = buildSymbolFromSpec(spec, locale)
  const trimEq = (a: string, b: string) => a.trim() === b.trim()

  const matchesBuiltinSymbol =
    !spec.fixedSymbol &&
    LOCALE_IDS.some((loc) => {
      const entry = LOCALES[loc].organizer.symbols[spec.dictKey] as { symbol?: string }
      return typeof entry.symbol === 'string' && trimEq(rule.symbol, entry.symbol)
    })
  const matchesBuiltinLabel = LOCALE_IDS.some((loc) =>
    trimEq(rule.label, LOCALES[loc].organizer.symbols[spec.dictKey].label),
  )
  const matchesBuiltinScope = LOCALE_IDS.some((loc) =>
    trimEq(rule.scopeRule, LOCALES[loc].organizer.symbols[spec.dictKey].scopeRule),
  )
  const matchesBuiltinAction = LOCALE_IDS.some((loc) =>
    trimEq(rule.actionPrompt, LOCALES[loc].organizer.symbols[spec.dictKey].actionPrompt),
  )

  return {
    ...rule,
    symbol: matchesBuiltinSymbol ? target.symbol : rule.symbol,
    label: matchesBuiltinLabel ? target.label : rule.label,
    scopeRule: matchesBuiltinScope ? target.scopeRule : getLocalizedScopeRuleValue(rule.scopeRule, locale),
    actionPrompt: matchesBuiltinAction ? target.actionPrompt : rule.actionPrompt,
  }
}

export const EBOOK_MINIMAL_SYMBOLS: readonly AnnotationSymbolRule[] = EBOOK_MINIMAL_SYMBOL_SPECS.map((s) =>
  buildSymbolFromSpec(s, 'zh-CN'),
)

export const PAPER_GENERAL_SYMBOLS: readonly AnnotationSymbolRule[] = PAPER_GENERAL_SYMBOL_SPECS.map((s) =>
  buildSymbolFromSpec(s, 'zh-CN'),
)

export const ACADEMIC_READING_SYMBOLS: readonly AnnotationSymbolRule[] = ACADEMIC_SYMBOL_SPECS.map((s) =>
  buildSymbolFromSpec(s, 'zh-CN'),
)

/**
 * Default bundled example symbol rules (4 generic e-book marks mapped to ReadingSpace native styles).
 * Users can pick any built-in example preset, edit freely, or ask AI to customize their own system locally.
 */
export const DEFAULT_ANNOTATION_SYMBOLS: readonly AnnotationSymbolRule[] = EBOOK_MINIMAL_SYMBOLS

export const DEFAULT_JUDGMENT_RULES: string = LOCALES['zh-CN'].organizer.presets.ebookMinimal.judgmentRules

const SYMBOL_PRESET_SPECS: ReadonlyArray<{
  id: AnnotationSymbolPresetId
  dictKey: BuiltinPresetDictKey
  symbolSpecs: readonly BuiltinSymbolSpec[]
}> = [
  { id: 'ebook-minimal', dictKey: 'ebookMinimal', symbolSpecs: EBOOK_MINIMAL_SYMBOL_SPECS },
  { id: 'paper-general', dictKey: 'paperGeneral', symbolSpecs: PAPER_GENERAL_SYMBOL_SPECS },
  { id: 'academic-6', dictKey: 'academic6', symbolSpecs: ACADEMIC_SYMBOL_SPECS },
]

export function getLocalizedSymbolPresets(locale: ResolvedLocaleId = 'zh-CN'): ReadonlyArray<{
  id: AnnotationSymbolPresetId
  title: string
  badge: string
  description: string
  symbols: readonly AnnotationSymbolRule[]
  judgmentRules: string
}> {
  const dict = getOrganizerDict(locale).presets
  return SYMBOL_PRESET_SPECS.map(({ id, dictKey, symbolSpecs }) => ({
    id,
    title: localizeRawText(locale, dict[dictKey].title),
    badge: localizeRawText(locale, dict[dictKey].badge),
    description: localizeRawText(locale, dict[dictKey].description),
    symbols: symbolSpecs.map((spec) => buildSymbolFromSpec(spec, locale)),
    judgmentRules: localizeRawText(locale, dict[dictKey].judgmentRules),
  }))
}

export const ANNOTATION_SYMBOL_PRESETS: ReadonlyArray<{
  id: AnnotationSymbolPresetId
  title: string
  badge: string
  description: string
  symbols: readonly AnnotationSymbolRule[]
  judgmentRules: string
}> = getLocalizedSymbolPresets('zh-CN')

export function getAnnotationSymbolPreset(
  presetId: AnnotationSymbolPresetId | string,
  locale: ResolvedLocaleId = 'zh-CN',
) {
  const presets = locale === 'zh-CN' ? ANNOTATION_SYMBOL_PRESETS : getLocalizedSymbolPresets(locale)
  return presets.find((p) => p.id === presetId) ?? presets[0]
}

export function getLocalizedJudgmentRules(
  judgmentRules: string,
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  const trimmed = judgmentRules.trim()
  for (const { dictKey } of SYMBOL_PRESET_SPECS) {
    if (LOCALE_IDS.some((loc) => LOCALES[loc].organizer.presets[dictKey].judgmentRules.trim() === trimmed)) {
      return localizeRawText(locale, getOrganizerDict(locale).presets[dictKey].judgmentRules)
    }
  }
  return judgmentRules
}

const BUILTIN_MODE_SPECS: ReadonlyArray<{
  id: string
  dictKey: BuiltinModeDictKey
}> = [
  { id: 'symbol-structured', dictKey: 'symbolStructured' },
  { id: 'clean-and-enrich', dictKey: 'cleanAndEnrich' },
  { id: 'insight-synthesis', dictKey: 'insightSynthesis' },
  { id: 'one-page-brief', dictKey: 'onePageBrief' },
  { id: 'paper-photo-scan', dictKey: 'paperPhotoScan' },
]

const BUILTIN_MODE_SPEC_BY_ID = new Map(BUILTIN_MODE_SPECS.map((spec) => [spec.id, spec]))

function buildBuiltinMode(dictKey: BuiltinModeDictKey, id: string, locale: ResolvedLocaleId): NoteOrganizeModePreset {
  const entry = getOrganizerDict(locale).modes[dictKey]
  return {
    id,
    title: localizeRawText(locale, entry.title),
    shortLabel: localizeRawText(locale, entry.shortLabel),
    description: localizeRawText(locale, entry.description),
    builtin: true,
    skillTemplate: localizeRawText(locale, entry.skillTemplate),
  }
}

export function getLocalizedBuiltinModes(locale: ResolvedLocaleId = 'zh-CN'): readonly NoteOrganizeModePreset[] {
  return BUILTIN_MODE_SPECS.map(({ id, dictKey }) => buildBuiltinMode(dictKey, id, locale))
}

export function getLocalizedModePreset(
  mode: NoteOrganizeModePreset,
  locale: ResolvedLocaleId = 'zh-CN',
): NoteOrganizeModePreset {
  const spec = BUILTIN_MODE_SPEC_BY_ID.get(mode.id)
  if (!spec) return mode
  const target = buildBuiltinMode(spec.dictKey, spec.id, locale)
  const trimEq = (a: string, b: string) => a.trim() === b.trim()

  const matchesTitle = LOCALE_IDS.some((loc) => trimEq(mode.title, LOCALES[loc].organizer.modes[spec.dictKey].title))
  const matchesShort = LOCALE_IDS.some((loc) =>
    trimEq(mode.shortLabel, LOCALES[loc].organizer.modes[spec.dictKey].shortLabel),
  )
  const matchesDesc = LOCALE_IDS.some((loc) =>
    trimEq(mode.description, LOCALES[loc].organizer.modes[spec.dictKey].description),
  )
  const matchesTpl = LOCALE_IDS.some((loc) =>
    trimEq(mode.skillTemplate, LOCALES[loc].organizer.modes[spec.dictKey].skillTemplate),
  )

  return {
    ...mode,
    title: matchesTitle ? target.title : mode.title,
    shortLabel: matchesShort ? target.shortLabel : mode.shortLabel,
    description: matchesDesc ? target.description : mode.description,
    skillTemplate: matchesTpl ? target.skillTemplate : mode.skillTemplate,
  }
}

export function getDefaultCustomModeTemplate(locale: ResolvedLocaleId = 'zh-CN'): string {
  return localizeRawText(locale, getOrganizerDict(locale).settings.newModeDefaultTemplate)
}

export const DEFAULT_NOTE_ORGANIZE_MODES: readonly NoteOrganizeModePreset[] = getLocalizedBuiltinModes('zh-CN')

export const DEFAULT_NOTE_ORGANIZER_SETTINGS: NoteOrganizerSettings = {
  symbols: DEFAULT_ANNOTATION_SYMBOLS.map((s) => ({ ...s })),
  judgmentRules: DEFAULT_JUDGMENT_RULES,
  modes: DEFAULT_NOTE_ORGANIZE_MODES.map((m) => ({ ...m })),
  defaultModeId: 'symbol-structured',
  defaultVisualLayout: 'bento-poster',
  saveBehavior: 'ask-every-time',
  defaultTargets: ['visual-essence', 'markdown-doc'],
  activePresetId: 'ebook-minimal',
}

function normalizeSymbolStyle(v: unknown): AnnotationStyle | undefined {
  return v === 'highlight' || v === 'underline' || v === 'wavy' ? v : undefined
}

function normalizeSymbolColor(v: unknown): HighlightColor | undefined {
  if (
    v === 'yellow' ||
    v === 'green' ||
    v === 'blue' ||
    v === 'purple' ||
    v === 'red' ||
    (typeof v === 'string' && /^c-#[0-9a-fA-F]{6}$/.test(v))
  ) {
    return v as HighlightColor
  }
  return undefined
}

export function normalizeAnnotationSymbolRule(
  raw: unknown,
  fallbackIndex = 0,
  locale: ResolvedLocaleId = 'zh-CN',
): AnnotationSymbolRule | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<AnnotationSymbolRule>
  const symbol = typeof r.symbol === 'string' ? r.symbol.trim().slice(0, 32) : ''
  const label = typeof r.label === 'string' ? r.label.trim().slice(0, 32) : ''
  if (!symbol || !label) return null
  const rawId = typeof r.id === 'string' ? r.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : ''
  const id = rawId || `sym-custom-${fallbackIndex + 1}`
  const category: SymbolMarkCategory = r.category === 'inline' ? 'inline' : 'margin'
  const fallbackScope = translate(locale, 'organizer.defaults.fallbackScopeRule')
  const fallbackAction = translate(locale, 'organizer.defaults.fallbackActionPrompt', { label })
  const scopeRule = typeof r.scopeRule === 'string' ? r.scopeRule.trim().slice(0, 240) : fallbackScope
  const actionPrompt = typeof r.actionPrompt === 'string' ? r.actionPrompt.trim().slice(0, 320) : fallbackAction
  const linkedStyle = normalizeSymbolStyle(r.linkedStyle)
  const linkedColor = normalizeSymbolColor(r.linkedColor)
  return {
    id,
    symbol,
    category,
    label,
    scopeRule: scopeRule || fallbackScope,
    actionPrompt: actionPrompt || fallbackAction,
    ...(linkedStyle ? { linkedStyle } : {}),
    ...(linkedColor ? { linkedColor } : {}),
    enabled: r.enabled !== false,
    ...(r.builtin ? { builtin: true } : {}),
  }
}

export function normalizeNoteOrganizeModePreset(raw: unknown, fallbackIndex = 0): NoteOrganizeModePreset | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<NoteOrganizeModePreset>
  const title = typeof r.title === 'string' ? r.title.trim().slice(0, 48) : ''
  const skillTemplate = typeof r.skillTemplate === 'string' ? r.skillTemplate.trim() : ''
  if (!title || !skillTemplate) return null
  const rawId = typeof r.id === 'string' ? r.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : ''
  const id = rawId || `mode-custom-${fallbackIndex + 1}`
  const shortLabel = (typeof r.shortLabel === 'string' && r.shortLabel.trim() ? r.shortLabel.trim() : title).slice(0, 14)
  const description = typeof r.description === 'string' ? r.description.trim().slice(0, 220) : ''
  return {
    id,
    title,
    shortLabel,
    description,
    ...(r.builtin ? { builtin: true } : {}),
    skillTemplate: skillTemplate.slice(0, 24_000),
  }
}

export function normalizeNoteOrganizerSettings(
  raw: Partial<NoteOrganizerSettings> | undefined | null,
  base: NoteOrganizerSettings = DEFAULT_NOTE_ORGANIZER_SETTINGS,
): NoteOrganizerSettings {
  const src = raw && typeof raw === 'object' ? raw : {}

  let symbols: AnnotationSymbolRule[]
  if (Array.isArray(src.symbols)) {
    const seen = new Set<string>()
    const next: AnnotationSymbolRule[] = []
    src.symbols.forEach((item, idx) => {
      const norm = normalizeAnnotationSymbolRule(item, idx)
      if (!norm || seen.has(norm.id)) return
      seen.add(norm.id)
      next.push(norm)
    })
    symbols = next.length > 0 ? next : DEFAULT_ANNOTATION_SYMBOLS.map((s) => ({ ...s }))
  } else {
    symbols = base.symbols.map((s) => ({ ...s }))
  }

  let modes: NoteOrganizeModePreset[]
  if (Array.isArray(src.modes)) {
    const seen = new Set<string>()
    const next: NoteOrganizeModePreset[] = []
    src.modes.forEach((item, idx) => {
      const norm = normalizeNoteOrganizeModePreset(item, idx)
      if (!norm || seen.has(norm.id)) return
      seen.add(norm.id)
      next.push(norm)
    })
    // Ensure newly added built-in modes (e.g. paper-photo-scan) are seamlessly merged into upgraded configs
    for (const builtinMode of DEFAULT_NOTE_ORGANIZE_MODES) {
      if (!seen.has(builtinMode.id)) {
        seen.add(builtinMode.id)
        next.push({ ...builtinMode })
      }
    }
    modes = next.length > 0 ? next : DEFAULT_NOTE_ORGANIZE_MODES.map((m) => ({ ...m }))
  } else {
    modes = base.modes.map((m) => ({ ...m }))
  }

  const candidateDefaultMode =
    typeof src.defaultModeId === 'string' && src.defaultModeId.trim() ? src.defaultModeId.trim() : base.defaultModeId
  const defaultModeId = modes.some((m) => m.id === candidateDefaultMode)
    ? candidateDefaultMode
    : modes[0]?.id ?? 'symbol-structured'

  const defaultVisualLayout: EssenceVisualLayoutId =
    typeof src.defaultVisualLayout === 'string' && VALID_VISUAL_LAYOUTS.has(src.defaultVisualLayout as EssenceVisualLayoutId)
      ? (src.defaultVisualLayout as EssenceVisualLayoutId)
      : VALID_VISUAL_LAYOUTS.has(base.defaultVisualLayout)
        ? base.defaultVisualLayout
        : 'bento-poster'

  const saveBehavior: NoteOrganizeSaveBehavior =
    src.saveBehavior === 'use-default-targets' || src.saveBehavior === 'ask-every-time'
      ? src.saveBehavior
      : base.saveBehavior

  let defaultTargets: NoteOrganizeOutputTarget[]
  if (Array.isArray(src.defaultTargets)) {
    defaultTargets = Array.from(
      new Set(
        src.defaultTargets.filter(
          (x): x is NoteOrganizeOutputTarget => typeof x === 'string' && VALID_OUTPUT_TARGETS.has(x as NoteOrganizeOutputTarget),
        ),
      ),
    )
    if (defaultTargets.length === 0) {
      defaultTargets = ['visual-essence', 'markdown-doc']
    }
  } else {
    defaultTargets = [...base.defaultTargets]
  }

  const judgmentRules =
    typeof src.judgmentRules === 'string' && src.judgmentRules.trim()
      ? src.judgmentRules.trim().slice(0, 4000)
      : base.judgmentRules

  const validPresets = new Set(['ebook-minimal', 'paper-general', 'academic-6', 'custom'])
  const activePresetId =
    typeof src.activePresetId === 'string' && validPresets.has(src.activePresetId)
      ? (src.activePresetId as NoteOrganizerSettings['activePresetId'])
      : typeof src.activePresetId === 'string' && src.activePresetId.trim()
        ? 'custom'
        : base.activePresetId ?? 'ebook-minimal'

  return {
    symbols,
    judgmentRules,
    modes,
    defaultModeId,
    defaultVisualLayout,
    saveBehavior,
    defaultTargets,
    activePresetId,
  }
}

export function isBuiltinModeCustomized(mode: NoteOrganizeModePreset): boolean {
  const spec = BUILTIN_MODE_SPEC_BY_ID.get(mode.id)
  if (!spec) return false
  const trimEq = (a: string, b: string) => a.trim() === b.trim()
  const titleDefault = LOCALE_IDS.some((loc) => trimEq(mode.title, LOCALES[loc].organizer.modes[spec.dictKey].title))
  const shortDefault = LOCALE_IDS.some((loc) =>
    trimEq(mode.shortLabel, LOCALES[loc].organizer.modes[spec.dictKey].shortLabel),
  )
  const descDefault = LOCALE_IDS.some((loc) =>
    trimEq(mode.description, LOCALES[loc].organizer.modes[spec.dictKey].description),
  )
  const tplDefault = LOCALE_IDS.some((loc) =>
    trimEq(mode.skillTemplate, LOCALES[loc].organizer.modes[spec.dictKey].skillTemplate),
  )
  return !(titleDefault && shortDefault && descDefault && tplDefault)
}

export function restoreDefaultSymbols(
  currentSymbols?: readonly AnnotationSymbolRule[],
  keepCustom = false,
  locale: ResolvedLocaleId = 'zh-CN',
): AnnotationSymbolRule[] {
  const defaults = EBOOK_MINIMAL_SYMBOL_SPECS.map((spec) => buildSymbolFromSpec(spec, locale))
  if (!keepCustom || !currentSymbols) return defaults
  const builtinIds = new Set(defaults.map((s) => s.id))
  const customs = currentSymbols.filter((s) => !s.builtin && !builtinIds.has(s.id)).map((s) => ({ ...s }))
  return [...defaults, ...customs]
}

export function restoreBuiltinModeTemplate(
  currentModes: readonly NoteOrganizeModePreset[],
  modeId: string,
  locale: ResolvedLocaleId = 'zh-CN',
): NoteOrganizeModePreset[] {
  const spec = BUILTIN_MODE_SPEC_BY_ID.get(modeId)
  if (!spec) return currentModes.map((m) => ({ ...m }))
  const builtin = buildBuiltinMode(spec.dictKey, spec.id, locale)
  const exists = currentModes.some((m) => m.id === modeId)
  if (!exists) return [...currentModes.map((m) => ({ ...m })), { ...builtin }]
  return currentModes.map((m) => (m.id === modeId ? { ...builtin } : { ...m }))
}

export function restoreAllNoteOrganizerDefaults(
  current?: NoteOrganizerSettings,
  keepCustomModes = true,
  locale: ResolvedLocaleId = 'zh-CN',
): NoteOrganizerSettings {
  const builtinModes = getLocalizedBuiltinModes(locale)
  const builtinIds = new Set(builtinModes.map((m) => m.id))
  const customModes =
    keepCustomModes && current
      ? current.modes.filter((m) => !m.builtin && !builtinIds.has(m.id)).map((m) => ({ ...m }))
      : []
  return {
    symbols: EBOOK_MINIMAL_SYMBOL_SPECS.map((spec) => buildSymbolFromSpec(spec, locale)),
    judgmentRules: localizeRawText(locale, getOrganizerDict(locale).presets.ebookMinimal.judgmentRules),
    modes: [...builtinModes.map((m) => ({ ...m })), ...customModes],
    defaultModeId: 'symbol-structured',
    defaultVisualLayout: 'bento-poster',
    saveBehavior: 'ask-every-time',
    defaultTargets: ['visual-essence', 'markdown-doc'],
    activePresetId: 'ebook-minimal',
  }
}

/**
 * Pure patch merger shared by both `rs_propose_note_organizer_config`,
 * `rs_update_note_organizer_config`, and Panel RPC `noteOrganizer.applyConfigPatch`.
 */
export function applyNoteOrganizerConfigPatch(
  currentRaw: Partial<NoteOrganizerSettings> | undefined | null,
  patch: NoteOrganizerConfigPatch,
  locale: ResolvedLocaleId = 'zh-CN',
): {
  nextSettings: NoteOrganizerSettings
  diffItems: string[]
} {
  const current = normalizeNoteOrganizerSettings(currentRaw)
  let symbols = current.symbols.map((s) => ({ ...s }))
  let judgmentRules = current.judgmentRules
  let modes = current.modes.map((m) => ({ ...m }))
  let defaultModeId = current.defaultModeId
  let defaultVisualLayout = current.defaultVisualLayout
  let saveBehavior = current.saveBehavior
  let defaultTargets = [...current.defaultTargets]
  let activePresetId: NoteOrganizerSettings['activePresetId'] = current.activePresetId ?? 'custom'
  const diffItems: string[] = []
  const listSep = translate(locale, 'organizer.common.listSep')

  if (patch.presetId) {
    const preset = getAnnotationSymbolPreset(patch.presetId, locale)
    symbols = preset.symbols.map((s) => ({ ...s }))
    judgmentRules = preset.judgmentRules
    activePresetId = preset.id
    diffItems.push(translate(locale, 'organizer.patchDiff.switchPreset', { title: preset.title }))
  }

  if (Array.isArray(patch.symbols) && patch.symbols.length > 0) {
    const normalized = patch.symbols
      .map((item, idx) => normalizeAnnotationSymbolRule(item, idx, locale))
      .filter((x): x is AnnotationSymbolRule => Boolean(x))
    if (normalized.length > 0) {
      symbols = normalized
      activePresetId = 'custom'
      diffItems.push(translate(locale, 'organizer.patchDiff.replaceSymbols', { count: normalized.length }))
    }
  }

  if (Array.isArray(patch.removeSymbolIds) && patch.removeSymbolIds.length > 0) {
    const toRemove = new Set(patch.removeSymbolIds.map((id) => String(id).trim()).filter(Boolean))
    const removedLabels = symbols
      .filter((s) => toRemove.has(s.id))
      .map((s) => {
        const loc = getLocalizedSymbolRule(s, locale)
        return `${loc.symbol} ${loc.label}`
      })
    if (removedLabels.length > 0) {
      symbols = symbols.filter((s) => !toRemove.has(s.id))
      activePresetId = 'custom'
      diffItems.push(translate(locale, 'organizer.patchDiff.removeSymbols', { labels: removedLabels.join(listSep) }))
    }
  }

  if (Array.isArray(patch.upsertSymbols) && patch.upsertSymbols.length > 0) {
    for (const rawRule of patch.upsertSymbols) {
      const idxById = rawRule.id ? symbols.findIndex((s) => s.id === rawRule.id) : -1
      const idxBySymbol =
        idxById >= 0
          ? idxById
          : symbols.findIndex(
              (s) =>
                s.symbol.trim().toLowerCase() === rawRule.symbol.trim().toLowerCase() ||
                s.label.trim() === rawRule.label.trim(),
            )
      const baseExisting = idxBySymbol >= 0 ? symbols[idxBySymbol] : undefined
      const norm = normalizeAnnotationSymbolRule(
        {
          ...(baseExisting ?? {}),
          ...rawRule,
          id: rawRule.id?.trim() || baseExisting?.id || `sym-ai-${Date.now().toString(36)}-${symbols.length + 1}`,
        },
        symbols.length,
        locale,
      )
      if (!norm) continue
      activePresetId = 'custom'
      if (idxBySymbol >= 0) {
        symbols[idxBySymbol] = norm
        diffItems.push(
          translate(locale, 'organizer.patchDiff.updateSymbol', {
            symbol: norm.symbol,
            label: norm.label,
            action: norm.actionPrompt.slice(0, 36),
          }),
        )
      } else {
        symbols.push(norm)
        diffItems.push(
          translate(locale, 'organizer.patchDiff.addSymbol', {
            symbol: norm.symbol,
            label: norm.label,
            action: norm.actionPrompt.slice(0, 36),
          }),
        )
      }
    }
  }

  if (typeof patch.judgmentRules === 'string' && patch.judgmentRules.trim()) {
    judgmentRules = patch.judgmentRules.trim().slice(0, 4000)
    diffItems.push(translate(locale, 'organizer.patchDiff.updateJudgmentRules'))
  }

  if (Array.isArray(patch.upsertModes) && patch.upsertModes.length > 0) {
    for (const rawMode of patch.upsertModes) {
      const idx = rawMode.id ? modes.findIndex((m) => m.id === rawMode.id) : -1
      const existing = idx >= 0 ? modes[idx] : undefined
      const norm = normalizeNoteOrganizeModePreset(
        {
          ...(existing ?? {}),
          ...rawMode,
          id: rawMode.id?.trim() || existing?.id || `mode-ai-${Date.now().toString(36)}-${modes.length + 1}`,
        },
        modes.length,
      )
      if (!norm) continue
      if (idx >= 0) {
        modes[idx] = norm
        diffItems.push(translate(locale, 'organizer.patchDiff.updateMode', { title: norm.title }))
      } else {
        modes.push(norm)
        diffItems.push(translate(locale, 'organizer.patchDiff.addMode', { title: norm.title }))
      }
    }
  }

  if (patch.defaultModeId && modes.some((m) => m.id === patch.defaultModeId) && patch.defaultModeId !== defaultModeId) {
    defaultModeId = patch.defaultModeId
    const foundMode = modes.find((m) => m.id === defaultModeId)
    const mTitle = foundMode ? getLocalizedModePreset(foundMode, locale).title : defaultModeId
    diffItems.push(translate(locale, 'organizer.patchDiff.setDefaultMode', { title: mTitle }))
  }

  if (
    patch.defaultVisualLayout &&
    VALID_VISUAL_LAYOUTS.has(patch.defaultVisualLayout) &&
    patch.defaultVisualLayout !== defaultVisualLayout
  ) {
    defaultVisualLayout = patch.defaultVisualLayout
    const layouts = getLocalizedEssenceLayouts(locale)
    const lTitle = layouts.find((l) => l.id === defaultVisualLayout)?.label ?? defaultVisualLayout
    diffItems.push(translate(locale, 'organizer.patchDiff.setDefaultVisualLayout', { label: lTitle }))
  }

  if (
    (patch.saveBehavior === 'ask-every-time' || patch.saveBehavior === 'use-default-targets') &&
    patch.saveBehavior !== saveBehavior
  ) {
    saveBehavior = patch.saveBehavior
    diffItems.push(
      saveBehavior === 'ask-every-time'
        ? translate(locale, 'organizer.patchDiff.setSaveBehaviorAsk')
        : translate(locale, 'organizer.patchDiff.setSaveBehaviorDefault'),
    )
  }

  if (Array.isArray(patch.defaultTargets) && patch.defaultTargets.length > 0) {
    const filtered = Array.from(new Set(patch.defaultTargets.filter((t) => VALID_OUTPUT_TARGETS.has(t))))
    if (filtered.length > 0) {
      defaultTargets = filtered
      const targets = getLocalizedOutputTargets(locale)
      const labels = filtered.map((id) => targets.find((t) => t.id === id)?.shortLabel ?? id)
      diffItems.push(translate(locale, 'organizer.patchDiff.setDefaultTargets', { labels: labels.join(listSep) }))
    }
  }

  const nextSettings = normalizeNoteOrganizerSettings({
    symbols,
    judgmentRules,
    modes,
    defaultModeId,
    defaultVisualLayout,
    saveBehavior,
    defaultTargets,
    activePresetId,
  })
  return {
    nextSettings,
    diffItems: diffItems.length > 0 ? diffItems : [translate(locale, 'organizer.patchDiff.keepCurrent')],
  }
}

export function buildAiCustomizeNoteOrganizerPrompt(
  rawSettings: Partial<NoteOrganizerSettings> | undefined | null,
  intent: 'onboard' | 'optimize' = 'onboard',
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  const settings = normalizeNoteOrganizerSettings(rawSettings)
  const enabled = settings.symbols.filter((s) => s.enabled).map((s) => getLocalizedSymbolRule(s, locale))
  const rawMode = settings.modes.find((m) => m.id === settings.defaultModeId) ?? settings.modes[0]
  const currentMode = rawMode ? getLocalizedModePreset(rawMode, locale) : undefined
  const layouts = getLocalizedEssenceLayouts(locale)
  const currentLayout = layouts.find((l) => l.id === settings.defaultVisualLayout) ?? layouts[0]
  const listSep = translate(locale, 'organizer.common.listSep')
  const symbolBrief = enabled
    .slice(0, 14)
    .map((s) => `${s.symbol}(${s.label})`)
    .join(listSep)

  if (intent === 'optimize') {
    return translate(locale, 'organizer.aiCustomizePrompt.optimize', {
      count: enabled.length,
      symbols: symbolBrief || translate(locale, 'organizer.common.none'),
      modeTitle: currentMode?.title ?? translate(locale, 'organizer.modes.symbolStructured.title'),
      layoutLabel: currentLayout.label,
    })
  }

  return translate(locale, 'organizer.aiCustomizePrompt.onboard')
}

export function renderSymbolTableMarkdown(
  symbols: readonly AnnotationSymbolRule[],
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  const enabled = symbols.filter((s) => s.enabled !== false).map((s) => getLocalizedSymbolRule(s, locale))
  if (enabled.length === 0) {
    return translate(locale, 'organizer.skill.emptySymbolTable')
  }
  const rows = enabled.map((s, idx) => {
    const cat =
      s.category === 'inline'
        ? translate(locale, 'organizer.common.categoryInline')
        : translate(locale, 'organizer.common.categoryMargin')
    const digitalParts: string[] = []
    if (s.linkedStyle) {
      digitalParts.push(
        s.linkedStyle === 'wavy'
          ? translate(locale, 'organizer.common.styleWavy')
          : s.linkedStyle === 'underline'
            ? translate(locale, 'organizer.common.styleUnderline')
            : translate(locale, 'organizer.common.styleHighlight'),
      )
    }
    if (s.linkedColor) {
      digitalParts.push(s.linkedColor)
    }
    const digital = digitalParts.length > 0 ? digitalParts.join(' / ') : '—'
    const esc = (v: string) => v.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
    return `| ${idx + 1} | \`${esc(s.symbol)}\` | ${cat} | ${esc(s.label)} | ${esc(s.scopeRule)} | ${esc(s.actionPrompt)} | ${esc(digital)} |`
  })
  return [
    translate(locale, 'organizer.skill.tableHeader'),
    '| :---: | :--- | :---: | :--- | :--- | :--- | :--- |',
    ...rows,
  ].join('\n')
}

export function renderOutputPreferenceText(
  settings: NoteOrganizerSettings,
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  const targets = getLocalizedOutputTargets(locale)
  const listSep = translate(locale, 'organizer.common.listSep')
  const targetNames = settings.defaultTargets
    .map((id) => targets.find((t) => t.id === id)?.label ?? id)
    .join(listSep)
  if (settings.saveBehavior === 'use-default-targets') {
    return translate(locale, 'organizer.skill.outputPrefUseDefault', { targets: targetNames })
  }
  return translate(locale, 'organizer.skill.outputPrefAskEveryTime', { targets: targetNames })
}

export function renderVisualLayoutGuide(
  layoutId: EssenceVisualLayoutId,
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  const layouts = getLocalizedEssenceLayouts(locale)
  const found = layouts.find((l) => l.id === layoutId) ?? layouts[0]
  return translate(locale, 'organizer.skill.visualLayoutGuide', {
    label: found.label,
    id: found.id,
    spec: found.promptSpec,
  })
}

export function renderNoteOrganizerSkill(
  rawSettings?: Partial<NoteOrganizerSettings> | null,
  options?: {
    modeId?: string
    scopeSummary?: string
    locale?: ResolvedLocaleId
  },
): string {
  const locale: ResolvedLocaleId = options?.locale ?? 'zh-CN'
  const settings = normalizeNoteOrganizerSettings(rawSettings)
  const rawActiveMode =
    (options?.modeId ? settings.modes.find((m) => m.id === options.modeId) : undefined) ??
    settings.modes.find((m) => m.id === settings.defaultModeId) ??
    settings.modes[0] ??
    DEFAULT_NOTE_ORGANIZE_MODES[0]
  const activeMode = getLocalizedModePreset(rawActiveMode, locale)

  const symbolTable = renderSymbolTableMarkdown(settings.symbols, locale)
  const localizedJudgmentRules = getLocalizedJudgmentRules(settings.judgmentRules, locale)
  const outputPref = renderOutputPreferenceText(settings, locale)
  const visualGuide = renderVisualLayoutGuide(settings.defaultVisualLayout, locale)
  const scopeSummary =
    options?.scopeSummary?.trim() || translate(locale, 'organizer.skill.defaultScopeSummary')

  const interpolate = (tpl: string) =>
    tpl
      .replaceAll('{{symbol_table}}', symbolTable)
      .replaceAll('{{judgment_rules}}', localizedJudgmentRules)
      .replaceAll('{{output_preference}}', outputPref)
      .replaceAll('{{visual_layout_guide}}', visualGuide)
      .replaceAll('{{scope_summary}}', scopeSummary)

  const otherModes = settings.modes
    .filter((m) => m.id !== activeMode.id)
    .map((m) => getLocalizedModePreset(m, locale))
  const otherModeIndex =
    otherModes.length > 0
      ? [
          '',
          '---',
          '',
          translate(locale, 'organizer.skill.otherModesHeading'),
          ...otherModes.map(
            (m) =>
              `${translate(locale, 'organizer.skill.otherModeItemHeading', { id: m.id, title: m.title })}\n${m.description ? `> ${m.description}\n\n` : ''}${interpolate(m.skillTemplate)}`,
          ),
        ].join('\n')
      : ''

  return [
    translate(locale, 'organizer.skill.title'),
    '',
    translate(locale, 'organizer.skill.subtitle'),
    '',
    translate(locale, 'organizer.skill.constraintsHeading'),
    translate(locale, 'organizer.skill.constraintDualInput'),
    translate(locale, 'organizer.skill.constraintMultimodal'),
    translate(locale, 'organizer.skill.constraintSafety'),
    translate(locale, 'organizer.skill.constraintCustomize'),
    '',
    '---',
    '',
    translate(locale, 'organizer.skill.currentModeHeading', { id: activeMode.id, title: activeMode.title }),
    '',
    interpolate(activeMode.skillTemplate),
    otherModeIndex,
  ].join('\n')
}

/**
 * Zero-URL cross-platform AI self-guided installation prompt for local OCR (Tesseract + chi_sim/eng).
 */
export function buildOcrInstallPrompt(
  platform: 'darwin' | 'win32' | 'linux' | 'other',
  locale: ResolvedLocaleId = 'zh-CN',
): string {
  if (platform === 'win32') {
    return translate(locale, 'organizer.ocrInstallPrompt.win32')
  }
  if (platform === 'linux') {
    return translate(locale, 'organizer.ocrInstallPrompt.linux')
  }
  return translate(locale, 'organizer.ocrInstallPrompt.darwin')
}

export function formatLocalizedEnvStatus(
  env: NoteOrganizerEnvStatus,
  locale: ResolvedLocaleId = 'zh-CN',
): NoteOrganizerEnvStatus {
  const platformLabel =
    env.platform === 'darwin'
      ? 'macOS'
      : env.platform === 'win32'
        ? 'Windows'
        : env.platform === 'linux'
          ? 'Linux'
          : translate(locale, 'organizer.env.currentSystem')

  const scanToolMessage = env.scanToolAvailable
    ? translate(locale, 'organizer.env.scanToolReady', { command: env.scanToolCommand ?? 'scan-book-page' })
    : translate(locale, 'organizer.env.scanToolMissing')

  const ocrMessage = !env.tesseractAvailable
    ? translate(locale, 'organizer.env.ocrMissing')
    : !env.hasChiSim
      ? translate(locale, 'organizer.env.ocrMissingChiSim', {
          version: env.tesseractVersion ?? translate(locale, 'organizer.env.availableFallback'),
        })
      : env.hasEng
        ? translate(locale, 'organizer.env.ocrReadyWithEng', { version: env.tesseractVersion ?? 'tesseract' })
        : translate(locale, 'organizer.env.ocrReadyChiOnly', { version: env.tesseractVersion ?? 'tesseract' })

  return {
    ...env,
    platformLabel,
    ocrMessage,
    installPrompt: buildOcrInstallPrompt(env.platform, locale),
    scanToolMessage,
  }
}

export function buildNoteOrganizeChatPrompt(
  params: {
    scope: 'archive' | 'selection'
    archiveId?: string
    archiveTitle?: string
    highlightIds?: string[]
    mode: NoteOrganizeModePreset
    visualLayoutId: EssenceVisualLayoutId
    doodleCount?: number
    ocrReady?: boolean
    locale?: ResolvedLocaleId
  },
  localeOverride?: ResolvedLocaleId,
): string {
  const locale: ResolvedLocaleId = params.locale ?? localeOverride ?? 'zh-CN'
  const mode = getLocalizedModePreset(params.mode, locale)
  const layouts = getLocalizedEssenceLayouts(locale)
  const layout = layouts.find((l) => l.id === params.visualLayoutId) ?? layouts[0]
  const lines: string[] = []
  if (params.scope === 'archive' && params.archiveId) {
    lines.push(
      translate(locale, 'organizer.chatPrompt.scopeArchive', {
        modeTitle: mode.title,
        modeId: mode.id,
        archiveTitle: params.archiveTitle || params.archiveId,
        archiveId: params.archiveId,
      }),
    )
  } else {
    const ids = (params.highlightIds ?? []).slice(0, 60)
    lines.push(
      translate(locale, 'organizer.chatPrompt.scopeSelection', {
        modeTitle: mode.title,
        modeId: mode.id,
        count: ids.length,
        ids: ids.map((id) => `\`${id}\``).join(', '),
      }),
    )
  }
  lines.push(
    translate(locale, 'organizer.chatPrompt.step1', {
      layoutLabel: layout.label,
      layoutId: layout.id,
    }),
  )
  if ((params.doodleCount ?? 0) > 0) {
    lines.push(
      params.ocrReady
        ? translate(locale, 'organizer.chatPrompt.step2OcrReady', { count: params.doodleCount! })
        : translate(locale, 'organizer.chatPrompt.step2OcrMissing', { count: params.doodleCount! }),
    )
  }
  lines.push(translate(locale, 'organizer.chatPrompt.step3'))
  return lines.join('\n')
}

export const buildNoteOrganizePrompt = buildNoteOrganizeChatPrompt

const DOODLE_TAG_SET = new Set<string>(LOCALE_IDS.map((loc) => LOCALES[loc].organizer.tags.doodleTag))

export function isDoodleHighlightTag(tags?: readonly string[]): boolean {
  return Boolean(tags?.some((t) => DOODLE_TAG_SET.has(t)))
}

const ILLUSTRATION_ANCHOR_RE = new RegExp(
  `^\\[?(?:${LOCALE_IDS.map((loc) =>
    LOCALES[loc].organizer.tags.illustrationAnchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  ).join('|')})\\]?$`,
  'i',
)

function normalizeForNoiseCheck(text: string): string {
  return String(text || '')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .toLowerCase()
}

function isPureTestText(text: string): boolean {
  const clean = String(text || '')
    .replace(/[#【】[\]()（）\s。，,.!！?？:：\-_]+/g, '')
    .toLowerCase()
  if (!clean) return false
  return /^(测试|test|testing|demo|试试|测试一下|测试笔记|手写测试|涂鸦测试|テスト|ためし|試し)+$/i.test(clean)
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0
  const grams = new Map<string, number>()
  for (let i = 0; i < a.length - 1; i++) {
    const g = a.slice(i, i + 2)
    grams.set(g, (grams.get(g) ?? 0) + 1)
  }
  let overlap = 0
  for (let i = 0; i < b.length - 1; i++) {
    const g = b.slice(i, i + 2)
    const count = grams.get(g) ?? 0
    if (count > 0) {
      overlap++
      grams.set(g, count - 1)
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1))
}

/**
 * Pure heuristic pre-screener that identifies likely noise cards (test cards, `rv-` duplicates,
 * repeated cross-page doodles, tiny accidental fragments) and doodles needing right-page OCR/Vision.
 * Never mutates data; results are presented to AI & user for confirmation.
 */
export function analyzeHighlightsForOrganize(
  highlights: readonly OptimizedHighlight[],
  locale: ResolvedLocaleId = 'zh-CN',
): {
  noiseCandidates: NoteOrganizeNoiseCandidate[]
  doodleCandidates: NoteOrganizeDoodleCandidate[]
} {
  const noiseCandidates: NoteOrganizeNoiseCandidate[] = []
  const flaggedNoise = new Set<string>()
  const doodleCandidates: NoteOrganizeDoodleCandidate[] = []
  const doodlePlaceholder = translate(locale, 'organizer.noise.doodlePlaceholder')

  const addNoise = (
    hl: OptimizedHighlight,
    reason: NoteOrganizeNoiseReason,
    reasonLabel: string,
    duplicateOfId?: string,
  ) => {
    if (flaggedNoise.has(hl.id)) return
    flaggedNoise.add(hl.id)
    noiseCandidates.push({
      highlightId: hl.id,
      reason,
      reasonLabel,
      preview: (hl.content || hl.cardTitle || doodlePlaceholder).replace(/\s+/g, ' ').slice(0, 72),
      chapter: hl.meta?.chapterTitle,
      ...(duplicateOfId ? { duplicateOfId } : {}),
    })
  }

  // Pass 1: Detect pure test cards & collect doodle candidates
  for (const hl of highlights) {
    const commentsText = (hl.comments ?? []).map((c) => c.content).join(' ').trim()
    const isDoodle = Boolean(hl.meta?.imageAssetPath || hl.meta?.cropImageDataUrl || isDoodleHighlightTag(hl.tags))
    const rawContent = (hl.content || '').trim()

    if (isDoodle && hl.meta?.imageAssetPath) {
      const cleanAnchor = rawContent.replace(ILLUSTRATION_ANCHOR_RE, '').trim()
      const needsRightPageCompletion = cleanAnchor.length < 28 && commentsText.length < 16
      doodleCandidates.push({
        highlightId: hl.id,
        chapter: hl.meta?.chapterTitle,
        anchorText: rawContent || doodlePlaceholder,
        imageAssetPath: hl.meta.imageAssetPath,
        needsRightPageCompletion,
        ocrStatus: 'skipped',
      })
    }

    if (
      isPureTestText(rawContent) ||
      (commentsText && isPureTestText(commentsText) && (!rawContent || rawContent.length < 24 || isDoodle))
    ) {
      addNoise(hl, 'test-card', translate(locale, 'organizer.noise.testCard'))
      continue
    }

    // Tiny accidental highlight fragment without comments or images
    const plainLen = normalizeForNoiseCheck(rawContent).length
    if (!isDoodle && !commentsText && (hl.images?.length ?? 0) === 0 && plainLen > 0 && plainLen <= 4) {
      addNoise(hl, 'short-fragment', translate(locale, 'organizer.noise.shortFragment'))
    }
  }

  // Pass 2: Detect `rv-` dual-entry duplicates (same text/range as a regular highlight)
  const regularByKey = new Map<string, OptimizedHighlight>()
  for (const hl of highlights) {
    if (flaggedNoise.has(hl.id)) continue
    const isReviewId = /(^|:)rv[-_]/i.test(hl.id)
    if (isReviewId) continue
    const norm = normalizeForNoiseCheck(hl.content)
    const key = `${hl.meta?.chapterTitle ?? ''}::${hl.meta?.wereadRange ?? norm.slice(0, 40)}`
    if (norm.length >= 6 && !regularByKey.has(key)) {
      regularByKey.set(key, hl)
    }
  }
  for (const hl of highlights) {
    if (flaggedNoise.has(hl.id)) continue
    const isReviewId = /(^|:)rv[-_]/i.test(hl.id)
    if (!isReviewId) continue
    const norm = normalizeForNoiseCheck(hl.content)
    const key = `${hl.meta?.chapterTitle ?? ''}::${hl.meta?.wereadRange ?? norm.slice(0, 40)}`
    const pair = regularByKey.get(key)
    if (pair && pair.id !== hl.id) {
      const hasExtraComment = (hl.comments ?? []).some(
        (c) => !(pair.comments ?? []).some((pc) => normalizeForNoiseCheck(pc.content) === normalizeForNoiseCheck(c.content)),
      )
      if (!hasExtraComment) {
        addNoise(hl, 'duplicate-review', translate(locale, 'organizer.noise.duplicateReview'), pair.id)
      }
    }
  }

  // Pass 3: Detect overlapping duplicate doodle snapshots in the same chapter
  const doodlesByChapter = new Map<string, OptimizedHighlight[]>()
  for (const hl of highlights) {
    if (flaggedNoise.has(hl.id)) continue
    if (!hl.meta?.imageAssetPath) continue
    const chKey = hl.meta?.chapterTitle || '__root__'
    const list = doodlesByChapter.get(chKey) ?? []
    list.push(hl)
    doodlesByChapter.set(chKey, list)
  }
  for (const group of doodlesByChapter.values()) {
    if (group.length < 2) continue
    const sorted = [...group].sort((a, b) => (a.updated || a.created || 0) - (b.updated || b.created || 0))
    for (let i = 0; i < sorted.length; i++) {
      const older = sorted[i]
      const olderNorm = normalizeForNoiseCheck(older.content)
      if (olderNorm.length < 8) continue
      for (let j = i + 1; j < sorted.length; j++) {
        const newer = sorted[j]
        const newerNorm = normalizeForNoiseCheck(newer.content)
        if (newerNorm.length < 8) continue
        const sameRange = older.meta?.wereadRange && older.meta.wereadRange === newer.meta?.wereadRange
        if (sameRange || diceSimilarity(olderNorm, newerNorm) >= 0.82) {
          addNoise(older, 'duplicate-doodle', translate(locale, 'organizer.noise.duplicateDoodle'), newer.id)
          break
        }
      }
    }
  }

  return { noiseCandidates, doodleCandidates }
}
