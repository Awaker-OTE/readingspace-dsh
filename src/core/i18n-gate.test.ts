/**
 * ReadingSpace DSH — i18n zero-drift gate (Layers 1 + 2 + 3 + kernel behavior tests).
 *
 * 1. TS AST hardcoded-Han scan (ignores comments by construction, covers `src/index.ts`
 *    + `src/{client,core,host}/**`) with an anti-slack RATCHET baseline:
 *    - any file NOT registered in `i18n-baseline.json` must contain ZERO Han hardcodes;
 *    - a registered file's hardcode count may only DECREASE (never increase);
 *    - a registered file that reaches 0 must be removed from the baseline (anti-slack);
 *    - `// i18n-ignore: <reason>` on the same/previous line exempts a single string.
 * 2. Dictionary quality: non-empty, no Han/kana leakage in `en`, no Simplified-Chinese-only
 *    characters or copy-paste Chinese in `ja`, and exact placeholder-set parity across
 *    `zh-CN` ↔ `en` ↔ `ja`.
 * 3. `locale/{zh,en,ja}.json` metadata structure parity.
 * 4. i18n kernel unit tests (priority resolution, fallback chain, short labels,
 *    pseudo-l10n, `tError`, `resolveRequestLocale`, `Intl` formatters).
 *
 * Tighten / regenerate baseline after migrating files:
 *   TIGHTEN_I18N_BASELINE=1 node --experimental-strip-types --test src/core/i18n-gate.test.ts
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { relative, resolve, join } from 'node:path'
import ts from 'typescript'
import {
  createTranslator,
  formatDate,
  formatNumber,
  normalizeLocaleId,
  pseudoLocalize,
  resolveLocaleId,
  resolveRequestLocale,
  translate,
  translateShort,
} from '../i18n/engine.ts'
import { RsApiError, tError } from '../i18n/errors.ts'
import { resolveHighlightColorLabel } from './highlight-palette.ts'
import { buildSeedLibrary } from './seed.ts'
import { BUILTIN_EDGE_VOICES, inferEdgeVoiceForSentence } from '../host/tts-service.ts'
import { findGuideSections, readGuideSections } from './user-guide.ts'
import { en } from '../i18n/locales/en/index.ts'
import { ja } from '../i18n/locales/ja/index.ts'
import { zhCN } from '../i18n/locales/zh-CN/index.ts'

const SRC_ROOT = resolve(import.meta.dirname, '..')
const REPO_ROOT = resolve(import.meta.dirname, '../..')
const BASELINE_PATH = resolve(import.meta.dirname, '../i18n/i18n-baseline.json')

const HAN_RE = /[\p{Script=Han}]/u
const KANA_RE = /[\p{Script=Hiragana}\p{Script=Katakana}]/u
const PLACEHOLDER_RE = /\{([A-Za-z0-9_]+)\}/g

/**
 * High-frequency Simplified-Chinese-only characters that do not exist in standard Japanese
 * Shinjitai UI copy (exempting language self-name keys like `common.language.zhCN`).
 * Catches accidental copy-paste of short 2–5 char Chinese UI labels into `ja`.
 */
const SIMPLIFIED_ONLY_HAN_RE =
  /[书读图记设语隐导页签库录检听简栏词译删编辑锁链键钮窗显览开关选项统单换确认败错载]/

const SCAN_DIRS = ['client', 'core', 'host'] as const
const ROOT_SCAN_FILES = ['index.ts'] as const
const SKIP_REL = (rel: string): boolean =>
  rel.endsWith('.test.ts') || rel.endsWith('.test.tsx') || rel.startsWith('i18n/')

async function collectSourceFiles(): Promise<string[]> {
  const out: string[] = []
  for (const rootFile of ROOT_SCAN_FILES) {
    const abs = join(SRC_ROOT, rootFile)
    if (existsSync(abs)) out.push(abs)
  }
  for (const dir of SCAN_DIRS) {
    await walk(join(SRC_ROOT, dir), dir, out)
  }
  return out
}

async function walk(absDir: string, _relDir: string, out: string[]): Promise<void> {
  const entries = await readdir(absDir, { withFileTypes: true })
  for (const ent of entries) {
    const abs = join(absDir, ent.name)
    const rel = relative(SRC_ROOT, abs).replace(/\\/g, '/')
    if (ent.isDirectory()) {
      await walk(abs, rel, out)
    } else if (/\.(ts|tsx)$/.test(ent.name) && !SKIP_REL(rel)) {
      out.push(abs)
    }
  }
}

interface HanOccurrence {
  line: number
  text: string
}

/** Returns all non-exempt hardcoded-Han string nodes in a TS/TSX file. */
function findHanHardcodes(absPath: string, source: string): HanOccurrence[] {
  const isTsx = absPath.endsWith('.tsx')
  const sf = ts.createSourceFile(
    absPath,
    source,
    ts.ScriptTarget.Latest,
    true,
    isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const lines = source.split('\n')
  const occurrences: HanOccurrence[] = []

  const push = (node: ts.Node, text: string): void => {
    if (!HAN_RE.test(text)) return
    const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line
    occurrences.push({ line: pos, text: text.trim().slice(0, 40) })
  }

  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      push(node, node.text)
    } else if (ts.isTemplateExpression(node)) {
      push(node, node.head.text)
      for (const span of node.templateSpans) push(node, span.literal.text)
    } else if (ts.isJsxText(node)) {
      push(node, node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)

  return occurrences.filter((o) => {
    const lineText = lines[o.line] ?? ''
    const prevText = o.line > 0 ? (lines[o.line - 1] ?? '') : ''
    return !/i18n-ignore:/.test(lineText) && !/i18n-ignore:/.test(prevText)
  })
}

interface Baseline {
  version: number
  generatedAt: string
  files: Record<string, number>
}

async function scanHanCounts(): Promise<Record<string, number>> {
  const files = await collectSourceFiles()
  const counts: Record<string, number> = {}
  for (const abs of files) {
    const rel = relative(SRC_ROOT, abs).replace(/\\/g, '/')
    const source = await readFile(abs, 'utf8')
    const count = findHanHardcodes(abs, source).length
    if (count > 0) counts[rel] = count
  }
  const sorted: Record<string, number> = {}
  for (const k of Object.keys(counts).sort()) sorted[k] = counts[k]
  return sorted
}

test('i18n-gate: hardcoded-Han ratchet baseline + anti-slack check (Layers 2 + 3)', async () => {
  const counts = await scanHanCounts()

  if (process.env.GENERATE_I18N_BASELINE === '1' || process.env.TIGHTEN_I18N_BASELINE === '1') {
    const prevRaw = await readFile(BASELINE_PATH, 'utf8').catch(() => '')
    if (process.env.TIGHTEN_I18N_BASELINE === '1' && prevRaw.trim()) {
      const prev = JSON.parse(prevRaw) as Baseline
      for (const [file, count] of Object.entries(counts)) {
        const old = prev.files[file]
        if (old !== undefined && count > old) {
          assert.fail(`Cannot tighten baseline while ${file} regressed (${count} > ${old})`)
        }
      }
    }
    const baseline: Baseline = {
      version: 1,
      generatedAt: new Date().toISOString(),
      files: counts,
    }
    await writeFile(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n', 'utf8')
    return
  }

  if (!existsSync(BASELINE_PATH)) {
    // Once M5 removes i18n-baseline.json, zero hardcoded Han is enforced globally.
    const violations = Object.entries(counts).map(([file, count]) => `[Hardcoded Han] ${file}: ${count}`)
    assert.deepEqual(violations, [], `Hardcoded-Han violations:\n${violations.join('\n')}`)
    return
  }

  const raw = await readFile(BASELINE_PATH, 'utf8')
  const baseline = JSON.parse(raw) as Baseline
  const violations: string[] = []

  for (const [file, count] of Object.entries(counts)) {
    const registered = baseline.files[file]
    if (registered === undefined) {
      violations.push(`[New unregistered file] ${file}: ${count} hardcoded Han`)
    } else if (count > registered) {
      violations.push(`[Regression] ${file}: ${count} > baseline ${registered}`)
    }
  }

  // Anti-slack: once a registered file hits 0 hardcoded Han, remove it from baseline so it stays permanently locked!
  for (const [file, registered] of Object.entries(baseline.files)) {
    if (registered > 0 && !(file in counts)) {
      violations.push(
        `[Stale zeroed baseline] ${file} now has 0 hardcoded Han — remove it via TIGHTEN_I18N_BASELINE=1 to lock permanently`,
      )
    }
  }

  assert.deepEqual(violations, [], `Hardcoded-Han ratchet violations:\n${violations.join('\n')}`)
})

test('i18n-gate: dictionary quality, Simplified-Han leak & placeholder parity (Layers 1 + 2)', async () => {
  interface Leaf {
    key: string
    value: string
  }
  const flatten = (obj: unknown, prefix: string, out: Leaf[]): void => {
    if (!obj || typeof obj !== 'object') return
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const key = prefix ? `${prefix}.${k}` : k
      if (typeof v === 'string') out.push({ key, value: v })
      else flatten(v, key, out)
    }
  }
  const zhLeaves: Leaf[] = []
  const enLeaves: Leaf[] = []
  const jaLeaves: Leaf[] = []
  flatten(zhCN, '', zhLeaves)
  flatten(en, '', enLeaves)
  flatten(ja, '', jaLeaves)

  const byKey = (list: Leaf[]): Map<string, string> => new Map(list.map((l) => [l.key, l.value]))
  const zhMap = byKey(zhLeaves)
  const enMap = byKey(enLeaves)
  const jaMap = byKey(jaLeaves)

  const placeholders = (s: string): string[] => {
    const out: string[] = []
    for (const m of s.matchAll(PLACEHOLDER_RE)) out.push(m[1])
    return out.sort()
  }

  const violations: string[] = []

  for (const { key, value } of zhLeaves) {
    if (!value.trim()) violations.push(`[zh-CN empty] ${key}`)
    const enVal = enMap.get(key)
    const jaVal = jaMap.get(key)

    if (enVal === undefined) violations.push(`[en missing key] ${key}`)
    if (jaVal === undefined) violations.push(`[ja missing key] ${key}`)

    if (enVal !== undefined) {
      const a = placeholders(value)
      const b = placeholders(enVal)
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        violations.push(`[en placeholder mismatch] ${key}: zh{${a}} vs en{${b}}`)
      }
    }
    if (jaVal !== undefined) {
      const a = placeholders(value)
      const b = placeholders(jaVal)
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        violations.push(`[ja placeholder mismatch] ${key}: zh{${a}} vs ja{${b}}`)
      }
    }
  }

  // Extra keys check (bi-directional)
  for (const { key } of enLeaves) {
    if (!zhMap.has(key)) violations.push(`[en extra orphan key] ${key}`)
  }
  for (const { key } of jaLeaves) {
    if (!zhMap.has(key)) violations.push(`[ja extra orphan key] ${key}`)
  }

  const ALLOW_CJK_IN_EN = new Set(['common.language.zhCN', 'common.language.ja'])
  const ALLOW_SIMPLIFIED_IN_JA = new Set(['common.language.zhCN'])

  for (const { key, value } of enLeaves) {
    if (!value.trim()) violations.push(`[en empty] ${key}`)
    if ((HAN_RE.test(value) || KANA_RE.test(value)) && !ALLOW_CJK_IN_EN.has(key)) {
      violations.push(`[en CJK leak] ${key}: ${value.slice(0, 40)}`)
    }
  }

  for (const { key, value } of jaLeaves) {
    if (!value.trim()) violations.push(`[ja empty] ${key}`)
    if (!ALLOW_SIMPLIFIED_IN_JA.has(key) && SIMPLIFIED_ONLY_HAN_RE.test(value)) {
      violations.push(`[ja Simplified-Chinese char leak] ${key}: ${value.slice(0, 40)}`)
    }
    const zhVal = zhMap.get(key)
    const stripped = value.replace(PLACEHOLDER_RE, '').replace(/[\s·・:：()（）\-_/]/g, '')
    if (zhVal !== undefined && HAN_RE.test(stripped) && stripped.length >= 6 && value === zhVal && !KANA_RE.test(value)) {
      violations.push(`[ja untranslated copy] ${key}: ${value.slice(0, 40)}`)
    }
  }

  assert.deepEqual(violations, [], `Dictionary quality violations:\n${violations.join('\n')}`)
})

test('i18n-gate: locale/{zh,en,ja}.json metadata parity (Layer 2.3)', async () => {
  const read = async (p: string): Promise<Record<string, unknown>> =>
    JSON.parse(await readFile(join(REPO_ROOT, 'locale', p), 'utf8'))
  const zh = await read('zh.json')
  const enMeta = await read('en.json')
  const jaMeta = await read('ja.json')

  const metaKeys = (obj: Record<string, unknown>): string[] =>
    obj.meta && typeof obj.meta === 'object' ? Object.keys(obj.meta as object).sort() : []

  const keys = metaKeys(zh)
  assert.deepEqual(keys, ['description', 'detail', 'title'])
  assert.deepEqual(metaKeys(enMeta), keys, 'en.json meta keys drift')
  assert.deepEqual(metaKeys(jaMeta), keys, 'ja.json meta keys drift')

  for (const [label, obj] of [['zh', zh], ['en', enMeta], ['ja', jaMeta]] as const) {
    const meta = obj.meta as Record<string, string>
    assert.ok(meta.title.trim(), `${label}.json meta.title empty`)
    assert.ok(meta.description.trim(), `${label}.json meta.description empty`)
    assert.ok(meta.detail.trim(), `${label}.json meta.detail empty`)
  }
})

test('i18n-kernel: locale resolution, interpolation, short forms, pseudo-l10n, errors & Intl formatters', () => {
  assert.equal(normalizeLocaleId('zh-Hans'), 'zh-CN')
  assert.equal(normalizeLocaleId('ja_JP'), 'ja')
  assert.equal(normalizeLocaleId('en-GB'), 'en')
  assert.equal(normalizeLocaleId('auto'), null)

  // Priority: explicit pref > hostLocale > navigatorLang > 'en'
  assert.equal(resolveLocaleId({ preference: 'ja', hostLocale: 'zh-CN', navigatorLang: 'en-US' }), 'ja')
  assert.equal(resolveLocaleId({ preference: 'auto', hostLocale: 'zh-CN', navigatorLang: 'en-US' }), 'zh-CN')
  assert.equal(resolveLocaleId({ preference: 'auto', hostLocale: undefined, navigatorLang: 'ja-JP' }), 'ja')
  assert.equal(resolveLocaleId({ preference: 'auto', hostLocale: 'fr-FR', navigatorLang: 'de-DE' }), 'en')
  assert.equal(resolveLocaleId({ preference: 'zh-CN', pseudo: true }), 'pseudo')

  // Host request header resolution
  assert.equal(resolveRequestLocale({ 'x-rs-locale': 'ja' }, 'auto'), 'ja')
  assert.equal(resolveRequestLocale({ 'x-rs-locale': 'ja' }, 'zh-CN'), 'zh-CN')
  assert.equal(resolveRequestLocale({ 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' }, 'auto'), 'zh-CN')
  assert.equal(resolveRequestLocale({}, 'auto'), 'en')

  // Translation & short sibling lookup
  assert.equal(translate('zh-CN', 'nav.spaces.archive'), '藏书文献')
  assert.equal(translateShort('zh-CN', 'nav.spaces.archive'), '藏书')
  assert.equal(translate('en', 'nav.spaces.archive'), 'Library')
  assert.equal(translateShort('en', 'nav.spaces.archive'), 'Books')
  assert.equal(translate('ja', 'nav.spaces.charts'), 'ビジュアルキャンバス')
  assert.equal(translateShort('ja', 'nav.spaces.charts'), 'キャンバス')
  assert.equal(translate('en', 'common.time.minutesShort', { n: 15 }), '15 min')

  // Pseudo-l10n wraps and stretches
  const pseudo = translate('pseudo', 'settings.title')
  assert.ok(pseudo.startsWith('[!! ') && pseudo.endsWith(' — — !!]'))
  assert.ok(pseudoLocalize('Save').includes('ş'))

  // Structured error mapping
  const apiErr = new RsApiError('weread_sync_failed', 'raw host log')
  assert.equal(tError('en', apiErr), 'WeRead sync failed')
  assert.equal(tError('ja', apiErr), 'WeRead 同期に失敗しました')
  assert.equal(tError('zh-CN', apiErr), '微信读书同步失败')

  // Translator closure + Intl formatters
  const tr = createTranslator('en')
  assert.equal(tr.t('common.action.save'), 'Save')
  assert.equal(formatNumber('en', 1234), '1,234')
  assert.ok(formatDate('ja', new Date('2026-12-04T00:00:00Z'), { year: 'numeric' }).includes('2026'))

  // Legacy default highlight color labels dynamically localize, while custom labels stay verbatim
  assert.equal(resolveHighlightColorLabel('yellow', '核心命题', 'en'), 'Core Thesis')
  assert.equal(resolveHighlightColorLabel('yellow', '核心命题', 'ja'), '重要論点')
  assert.equal(resolveHighlightColorLabel('yellow', 'My Custom Tag', 'ja'), 'My Custom Tag')

  // Trilingual seed library generation
  const seedEn = buildSeedLibrary('en')
  const seedJa = buildSeedLibrary('ja')
  assert.ok(seedEn.archives.length >= 2 && !HAN_RE.test(seedEn.archives[0].meta.title))
  assert.ok(seedJa.archives.length >= 2 && KANA_RE.test(seedJa.archives[0].meta.title))

  // Japanese Edge TTS voice catalog & auto-routing
  assert.ok(BUILTIN_EDGE_VOICES.some((v) => v.id === 'ja-JP-NanamiNeural' && v.lang === 'ja'))
  assert.ok(BUILTIN_EDGE_VOICES.some((v) => v.id === 'ja-JP-KeitaNeural' && v.lang === 'ja'))
  const jaRoute = inferEdgeVoiceForSentence('これは日本語のテスト文章です。', 'zh-CN-XiaoxiaoNeural')
  assert.equal(jaRoute.lang, 'ja-JP')
  assert.equal(jaRoute.voice, 'ja-JP-NanamiNeural')
})

test('i18n-gate: trilingual user guides (zh-CN / en / ja) parity, 2x image width & rs_help lookup', async () => {
  const guideDir = join(REPO_ROOT, 'assets', 'user-guide')
  const [zhRaw, enRaw, jaRaw] = await Promise.all([
    readFile(join(guideDir, 'guide.zh-CN.md'), 'utf8'),
    readFile(join(guideDir, 'guide.en.md'), 'utf8'),
    readFile(join(guideDir, 'guide.ja.md'), 'utf8'),
  ])
  const zhSections = readGuideSections(zhRaw)
  const enSections = readGuideSections(enRaw)
  const jaSections = readGuideSections(jaRaw)

  assert.ok(zhSections.length >= 94, `Expected >= 94 guide sections, got ${zhSections.length}`)
  assert.equal(enSections.length, zhSections.length, 'guide.en.md H3 section count drift vs guide.zh-CN.md')
  assert.equal(jaSections.length, zhSections.length, 'guide.ja.md H3 section count drift vs guide.zh-CN.md')

  const extractImages = (md: string): string[] =>
    [...md.matchAll(/\]\((images\/[a-z\d-]+\.png)\)/g)].map((m) => m[1])
  const zhImages = extractImages(zhRaw)
  assert.deepEqual(extractImages(enRaw), zhImages, 'guide.en.md image sequence drift vs guide.zh-CN.md')
  assert.deepEqual(extractImages(jaRaw), zhImages, 'guide.ja.md image sequence drift vs guide.zh-CN.md')

  // Verify newly captured language screenshots exist and satisfy >= 1600px 2x width gate
  for (const imgName of ['appearance.png', 'appearance-language.png', 'workbench-language-popover.png']) {
    const png = await readFile(join(guideDir, 'images', imgName))
    assert.ok(png.readUInt32BE(16) >= 1600, `${imgName} width must be >= 1600px`)
  }

  // Verify trilingual guide search hits the language switching section across all 3 languages
  assert.ok(findGuideSections(zhSections, '界面语言').length > 0, 'zh-CN guide should match 界面语言')
  assert.ok(findGuideSections(enSections, 'Language').length > 0, 'en guide should match Language')
  assert.ok(findGuideSections(jaSections, '表示言語').length > 0, 'ja guide should match 表示言語')
})
