import type {
  ReaderFontFamily,
  ReaderPageWidth,
  ReaderPaperTone,
  ReaderTypographyPrefs,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'

export const READER_PAPER_TONE_OPTIONS: Array<{
  id: ReaderPaperTone
  label: string
  swatch: string
  bg?: string
  fg?: string
  subFg?: string
}> = [
  { id: 'theme', label: '跟随主题', swatch: 'linear-gradient(135deg, #ffffff 50%, #27272a 50%)' },
  { id: 'pure', label: '纯白纸张', swatch: '#ffffff', bg: '#ffffff', fg: '#1c1917', subFg: '#57534e' },
  { id: 'sepia', label: '暖色羊皮纸', swatch: '#fbf5e6', bg: '#fbf5e6', fg: '#3b2f20', subFg: '#6d5c46' },
  { id: 'green', label: '护眼豆沙绿', swatch: '#e6f2e8', bg: '#e6f2e8', fg: '#1e3324', subFg: '#46634e' },
  { id: 'gray', label: '柔和雅灰', swatch: '#f1f3f5', bg: '#f1f3f5', fg: '#212529', subFg: '#495057' },
  { id: 'night', label: '墨水深色', swatch: '#1b1d21', bg: '#1b1d21', fg: '#e5e7eb', subFg: '#9ca3af' },
]

export const READER_FONT_FAMILY_OPTIONS: Array<{
  id: ReaderFontFamily
  label: string
  stack: string
}> = [
  { id: 'default', label: '系统默认', stack: 'var(--rs-font-reading, inherit)' },
  {
    id: 'serif',
    label: '书卷衬线',
    stack: '"Songti SC", "STSong", "Noto Serif CJK SC", Georgia, "Times New Roman", serif',
  },
  {
    id: 'kai',
    label: '清秀楷体',
    stack: '"LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", serif',
  },
  {
    id: 'sans',
    label: '现代黑体',
    stack: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  },
]

export const READER_PAGE_WIDTH_OPTIONS: Array<{
  id: ReaderPageWidth
  label: string
  maxWidth: string
}> = [
  { id: 'narrow', label: '窄版', maxWidth: '56ch' },
  { id: 'standard', label: '标准', maxWidth: '70ch' },
  { id: 'wide', label: '宽屏', maxWidth: '90ch' },
  { id: 'full', label: '满幅', maxWidth: '100%' },
]

export function resolveReaderSurfaceStyle(prefs: ReaderTypographyPrefs): {
  paperBg?: string
  paperFg: string
  paperSubFg: string
  fontFamily: string
  maxWidth: string
  fontSize: number
  lineHeight: number
} {
  const toneHit =
    prefs.paperTone === 'theme'
      ? undefined
      : READER_PAPER_TONE_OPTIONS.find((t) => t.id === prefs.paperTone)
  const fontStack =
    READER_FONT_FAMILY_OPTIONS.find((f) => f.id === prefs.fontFamily)?.stack ??
    'var(--rs-font-reading, inherit)'
  const maxWidth =
    READER_PAGE_WIDTH_OPTIONS.find((w) => w.id === prefs.pageWidth)?.maxWidth ?? '70ch'

  return {
    paperBg: toneHit?.bg,
    paperFg: toneHit?.fg ?? 'var(--rs-ink-1)',
    paperSubFg: toneHit?.subFg ?? 'var(--rs-ink-2)',
    fontFamily: fontStack,
    maxWidth,
    fontSize: prefs.fontSize,
    lineHeight: prefs.lineHeight,
  }
}

/**
 * Strip redundant leading/trailing quote marks already present in source excerpt
 * so wrapping with `“...”` never produces awkward double empty quotes like `制造了“”`.
 */
export function cleanExcerptForDisplay(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^[“"「『']+/, '')
    .replace(/[”"」』'“‘]+$/, '')
    .trim()
}

/**
 * Returns true ONLY if the user customized `cardTitle` to something distinct from
 * an automatic prefix truncation of `content`!
 */
export function hasDistinctCustomCardTitle(cardTitle: string | undefined, content: string): boolean {
  const t = String(cardTitle || '').trim()
  if (!t) return false
  const normTitle = t.replace(/\s+/g, ' ').replace(/…+|\.{3}$/g, '').trim()
  const normContent = String(content || '').replace(/\s+/g, ' ').trim()
  if (!normTitle) return false
  if (normContent.startsWith(normTitle)) return false
  return true
}

const bilingualTranslationCache = new Map<string, Record<string, string>>()

export function clearBilingualNodes(container: HTMLElement | null): void {
  if (!container) return
  container.querySelectorAll('.rs-bilingual-block').forEach((node) => node.remove())
}

function collectParagraphTargets(
  container: HTMLElement,
  maxBlocks = 18,
): Array<{ el: HTMLElement; key: string; text: string }> {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>('p, blockquote, li'))
  const out: Array<{ el: HTMLElement; key: string; text: string }> = []

  for (const el of candidates) {
    if (out.length >= maxBlocks) break
    if (el.closest('[data-rs-ignore-anchor="true"], pre, code, table')) continue
    if ((el.tagName === 'BLOCKQUOTE' || el.tagName === 'LI') && el.querySelector('p')) continue

    const clone = el.cloneNode(true) as HTMLElement
    clone.querySelectorAll('.rs-bilingual-block, [data-rs-ignore-anchor="true"]').forEach((n) => n.remove())
    const text = (clone.textContent || '').replace(/\s+/g, ' ').trim()
    if (text.length < 8) continue
    out.push({ el, key: text.slice(0, 120), text })
  }
  return out
}

function injectBilingualDomNodes(
  container: HTMLElement,
  targets: Array<{ el: HTMLElement; key: string; text: string }>,
  map: Record<string, string>,
): number {
  clearBilingualNodes(container)
  const doc = container.ownerDocument || document
  let count = 0

  for (const item of targets) {
    const trans = map[item.key]?.trim()
    if (!trans || !container.contains(item.el)) continue

    const block = doc.createElement('div')
    block.className = 'rs-bilingual-block'
    block.setAttribute('data-rs-ignore-anchor', 'true')
    block.style.cssText = [
      'margin: 5px 0 12px 0',
      'padding: 5px 10px',
      'border-left: 2px solid var(--rs-accent)',
      'background: var(--rs-accent-soft, rgba(59,130,246,0.08))',
      'border-radius: 0 6px 6px 0',
      'font-size: 0.91em',
      'line-height: 1.62',
      'opacity: 0.9',
      'user-select: text',
    ].join(';')
    block.textContent = trans

    if (item.el.tagName === 'LI') {
      item.el.appendChild(block)
    } else {
      item.el.insertAdjacentElement('afterend', block)
    }
    count++
  }
  return count
}

export function runBilingualParagraphTranslation(
  container: HTMLElement,
  scopeCacheKey: string,
  onStatus?: (state: { loading: boolean; translatedCount: number; error?: string }) => void,
): () => void {
  const targets = collectParagraphTargets(container, 18)
  if (targets.length === 0) {
    onStatus?.({ loading: false, translatedCount: 0 })
    return () => {}
  }

  const cached = bilingualTranslationCache.get(scopeCacheKey)
  if (cached && targets.every((t) => Boolean(cached[t.key]))) {
    const n = injectBilingualDomNodes(container, targets, cached)
    onStatus?.({ loading: false, translatedCount: n })
    return () => {}
  }

  const ctrl = new AbortController()
  onStatus?.({ loading: true, translatedCount: 0 })

  void rsApi
    .translateParagraphs(
      targets.map((t) => t.text),
      ctrl.signal,
    )
    .then((res) => {
      if (ctrl.signal.aborted) return
      const merged: Record<string, string> = { ...(cached ?? {}) }
      targets.forEach((t, idx) => {
        if (res.translations[idx]) merged[t.key] = res.translations[idx]
      })
      bilingualTranslationCache.set(scopeCacheKey, merged)
      const count = injectBilingualDomNodes(container, targets, merged)
      onStatus?.({ loading: false, translatedCount: count })
    })
    .catch((err) => {
      if (!ctrl.signal.aborted) {
        onStatus?.({
          loading: false,
          translatedCount: 0,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    })

  return () => {
    ctrl.abort()
  }
}
