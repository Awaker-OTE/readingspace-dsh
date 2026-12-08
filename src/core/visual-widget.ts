import type { VisualChartKind } from './types.ts'
import type { VisualReplyMode } from './chat-shortcuts.ts'

export const MAX_VISUAL_WIDGET_BYTES = 160_000
export const MAX_VISUAL_WIDGET_TITLE = 80
export const MAX_VISUAL_WIDGET_SUMMARY = 280

export function visualWidgetContentPolicy(nonce?: string): string {
  return `default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}`
}

export const VISUAL_CHART_KINDS: readonly VisualChartKind[] = [
  'diagram',
  'comparison',
  'process',
  'chart',
  'summary',
  'interactive',
  'essence',
]

export interface VisualReplyTurnPayload {
  id: string
  title: string
  summary?: string
  kind: VisualChartKind
  widgetCode: string
  seq: number
  createdAt: number
}

export function normalizeVisualChartKind(raw: unknown): VisualChartKind {
  if (typeof raw === 'string' && (VISUAL_CHART_KINDS as readonly string[]).includes(raw)) {
    return raw as VisualChartKind
  }
  return 'diagram'
}

const FORBIDDEN_TAG_BLOCKS = /<\s*(script|iframe|object|embed|applet|frame|frameset|portal|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi
const FORBIDDEN_VOID_OR_UNCLOSED_TAGS = /<\s*\/?\s*(script|iframe|object|embed|applet|frame|frameset|portal|meta|base|link|form)\b[^>]*>/gi
const EVENT_HANDLER_ATTR_DOUBLE = /\s+on[a-z0-9_-]+\s*=\s*"[^"]*"/gi
const EVENT_HANDLER_ATTR_SINGLE = /\s+on[a-z0-9_-]+\s*=\s*'[^']*'/gi
const EVENT_HANDLER_ATTR_UNQUOTED = /\s+on[a-z0-9_-]+\s*=\s*[^\s>"']+/gi
const DANGEROUS_URI_ATTR = /\s+(href|xlink:href|src|action|formaction|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi

function isSafeWidgetUri(attrName: string, rawValue: string): boolean {
  const trimmed = rawValue.replace(/[\u0000-\u0020]+/g, '').trim()
  if (!trimmed) return true
  if (trimmed.startsWith('#')) return true
  const lower = trimmed.toLowerCase()
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:')
  ) {
    return false
  }
  if (lower.startsWith('data:')) {
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)
  }
  if (attrName.toLowerCase() === 'href') {
    return lower.startsWith('https://') || lower.startsWith('http://')
  }
  // Disallow external network subresource fetches on src / xlink:href / poster / data
  return false
}

function sanitizeStyleCss(css: string): string {
  return css
    .replace(/@import\b[^;{}]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/-moz-binding\s*:[^;{}]*/gi, '')
    .replace(/behavior\s*:[^;{}]*/gi, '')
    .replace(/url\s*\(\s*(?:["']?\s*(?!#)[^)"'\s]+)\s*["']?\s*\)/gi, 'none')
}

/**
 * Normalize SVG and HTML/CSS before storage. The browser previews enforce a sandbox and CSP.
 * Removes common active markup while preserving:
 * - Inline SVG (`<svg viewBox="...">`, shapes, gradients, `<defs>`, `<marker>`, `<text>`)
 * - Semantic HTML cards, comparison grids, `<details>/<summary>` accordions
 * - Pure CSS `<input type="radio|checkbox">` + `<label>` multi-tab interactive layouts
 * - Host/ReadingSpace light & dark CSS custom properties (`--color-*`, `--rs-*`, `--dsw-*`)
 */
export function sanitizeVisualWidgetHtml(raw: string): string {
  const bounded = String(raw ?? '').slice(0, MAX_VISUAL_WIDGET_BYTES)
  if (!bounded.trim()) return ''

  let cleaned = bounded
    .replace(/\u0000/g, '')
    .replace(FORBIDDEN_TAG_BLOCKS, '')
    .replace(FORBIDDEN_VOID_OR_UNCLOSED_TAGS, '')
    .replace(EVENT_HANDLER_ATTR_DOUBLE, '')
    .replace(EVENT_HANDLER_ATTR_SINGLE, '')
    .replace(EVENT_HANDLER_ATTR_UNQUOTED, '')
    .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+)/gi, '')

  cleaned = cleaned.replace(DANGEROUS_URI_ATTR, (full, attrName: string, dq?: string, sq?: string, uq?: string) => {
    const val = dq ?? sq ?? uq ?? ''
    if (!isSafeWidgetUri(attrName, val)) return ''
    if (attrName.toLowerCase() === 'href' && /^https?:\/\//i.test(val.trim())) {
      const escaped = val.trim().replace(/"/g, '&quot;')
      return ` href="${escaped}" target="_blank" rel="noopener noreferrer"`
    }
    return full
  })

  // Restrict <input> strictly to radio/checkbox so pure-CSS tabs & toggles work without text/password/file inputs
  cleaned = cleaned.replace(/<\s*input\b([^>]*)>/gi, (_full, attrs: string) => {
    const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i.exec(attrs)
    const inputType = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').toLowerCase()
    if (inputType !== 'radio' && inputType !== 'checkbox') return ''
    return `<input${attrs}>`
  })

  cleaned = cleaned.replace(/<\s*style\b([^>]*)>([\s\S]*?)<\s*\/\s*style\s*>/gi, (_full, attrs: string, css: string) => {
    return `<style${attrs}>${sanitizeStyleCss(css)}</style>`
  })

  cleaned = cleaned.replace(/\s+style\s*=\s*"([^"]*)"/gi, (_full, css: string) => {
    return ` style="${sanitizeStyleCss(css)}"`
  })
  cleaned = cleaned.replace(/\s+style\s*=\s*'([^']*)'/gi, (_full, css: string) => {
    return ` style='${sanitizeStyleCss(css)}'`
  })

  return cleaned.trim()
}

export function extractStandaloneSvgFromWidget(widgetCode: string, title = 'ReadingSpace Visual Chart'): string {
  const sanitized = sanitizeVisualWidgetHtml(widgetCode)
  const svgMatch = /^<svg\b[\s\S]*<\/svg>$/i.exec(sanitized)
  if (svgMatch) {
    let svg = svgMatch[0]
    if (!/\bxmlns=/.test(svg)) {
      svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
    }
    const start = svg.match(/^<svg\b[^>]*>/i)?.[0] ?? ''
    const box = start.match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1].trim().split(/[\s,]+/).map(Number)
    const dimensions = (name: string) => Number(start.match(new RegExp(`\\b${name}\\s*=\\s*["']([0-9.]+)(?:px)?["']`, 'i'))?.[1])
    const width = (box?.length === 4 ? box[2] : dimensions('width')) || 800
    const height = (box?.length === 4 ? box[3] : dimensions('height')) || 450
    const safeWidth = Number.isFinite(width) && width > 0 ? width : 800
    const safeHeight = Number.isFinite(height) && height > 0 ? height : 450
    // Load the supplied SVG in SVG image mode, including when the exported file is opened directly.
    const data = encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(svg)))
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeWidth}" height="${safeHeight}" viewBox="0 0 ${safeWidth} ${safeHeight}"><image width="${safeWidth}" height="${safeHeight}" href="data:image/svg+xml,${data}"/></svg>`
  }
  const escapedTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  const content = [
    '<!doctype html>',
    '<html lang="zh-CN"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${visualWidgetContentPolicy()}">`,
    `<title>${escapedTitle}</title>`,
    '<style>',
    ':root{--font-sans:-apple-system,"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;--font-mono:"SF Mono",Consolas,monospace;--color-background-primary:#ffffff;--color-background-secondary:#f7f7f5;--color-text-primary:#1c1917;--color-text-secondary:#57534e;--color-text-tertiary:#78716c;--color-text-info:#2563eb;--color-border-tertiary:rgba(120,113,108,0.24);}@media(prefers-color-scheme:dark){:root{--color-background-primary:#18181b;--color-background-secondary:#232329;--color-text-primary:#f4f4f5;--color-text-secondary:#a1a1aa;--color-text-tertiary:#71717a;--color-text-info:#60a5fa;--color-border-tertiary:rgba(255,255,255,0.16);}}body{margin:24px;font-family:var(--font-sans);background:var(--color-background-primary);color:var(--color-text-primary);}',
    '</style></head><body>',
    sanitized,
    '</body></html>',
  ].join('\n')
  const srcDoc = content.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapedTitle}</title></head><body style="margin:0"><iframe title="${escapedTitle}" sandbox srcdoc="${srcDoc}" style="display:block;width:100%;height:100vh;border:0"></iframe></body></html>`
}

export function isValidVisualReplyPayload(value: unknown): value is VisualReplyTurnPayload {
  if (!value || typeof value !== 'object') return false
  const rec = value as Record<string, unknown>
  return (
    typeof rec.id === 'string' &&
    rec.id.length > 0 &&
    typeof rec.title === 'string' &&
    rec.title.length > 0 &&
    typeof rec.widgetCode === 'string' &&
    rec.widgetCode.length > 0 &&
    typeof rec.seq === 'number' &&
    Number.isFinite(rec.seq)
  )
}

export function buildVisualReplySystemPrompt(mode: VisualReplyMode): string {
  if (mode === 'off') return ''

  const triggerPolicy =
    mode === 'always'
      ? [
          '# Trigger Policy (Mandatory Every Turn)',
          '- You MUST call `rs_show_widget` once at the end of EVERY response to provide a concise visual summary, structure diagram, decision matrix, or checklist card matching your prose answer.',
          '- Even for short replies, questions, or status checks, synthesize the key takeaway or options into a clean visual card.',
          '- Write your complete text response normally, and call `rs_show_widget` once. Do NOT paste raw SVG/HTML code into the prose message, and do NOT write duplicate section headers in prose (the host renders the unified visual card header automatically).',
        ].join('\n')
      : [
          '# Trigger Policy (Smart On-Demand)',
          '- Proactively call `rs_show_widget` whenever a visual genuinely aids understanding more than text alone:',
          '  1. Explaining concepts, architectures, workflows, state transitions, or cause-and-effect chains;',
          '  2. Comparing options, pros/cons, before/after changes, or structured checklists/conditions;',
          '  3. Presenting quantitative breakdowns, timelines, metrics, or reading synthesis;',
          '  4. Whenever the user explicitly asks to visualize, diagram, chart, or illustrate.',
          '- Skip calling `rs_show_widget` for trivial one-line acknowledgments, pure greetings, or simple yes/no answers.',
          '- Do NOT paste raw SVG/HTML widget markup into your prose message; call `rs_show_widget` once so the host renders the interactive card cleanly.',
        ].join('\n')

  return [
    '<readingspace_visual_reply>',
    'You have single-step inline visual rendering via `rs_show_widget` (no separate guideline lookup tool call needed).',
    triggerPolicy,
    '',
    '# Visual Design & Technical Rules (Strict)',
    '- Output pure inline `<svg viewBox="0 0 680 H" width="100%" ...>` diagrams OR clean semantic HTML/CSS cards (`<div>`, CSS Grid/Flex, `<details>`, or pure-CSS `<input type="radio">` tabs). NO `<script>`, NO external URLs/CDNs.',
    '- Theme adaptation (Light & Dark mode): NEVER hardcode white `#fff` backgrounds with dark text or vice versa without theme variables. Always use host CSS variables so cards adapt seamlessly to both light and dark themes:',
    '  - Surfaces: `var(--color-background-primary)` (card), `var(--color-background-secondary)` (subtle panel/chip)',
    '  - Text: `var(--color-text-primary)` (title/body), `var(--color-text-secondary)` (caption/label), `var(--color-text-info)` (accent)',
    '  - Borders: `var(--color-border-tertiary)` (`1px solid`), `var(--color-border-secondary)` (stronger divider)',
    '  - Semantic accents (readable in both schemes): Blue `#3b82f6` / `rgba(59,130,246,0.14)`, Emerald `#10b981` / `rgba(16,185,129,0.14)`, Amber `#f59e0b` / `rgba(245,158,11,0.14)`, Violet `#8b5cf6` / `rgba(139,92,246,0.14)`, Rose `#f43f5e` / `rgba(244,63,94,0.14)`.',
    '  - Typography: `font-family: var(--font-sans)` (`-apple-system, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`).',
    '- Anti-overlap & centering geometry for SVG:',
    '  - Fixed coordinate width `680`, compact height `H` (`180`..`480`) matching actual content (`viewBox="0 0 680 H"`).',
    '  - Different rows MUST NOT share overlapping `y` ranges (`next_y >= prev_y + prev_height + 14`).',
    '  - For `n` horizontal boxes, verify `n * boxWidth + (n - 1) * gap <= 640` with `>= 20px` outer margin so text never clips at the right edge.',
    '  - Center text inside shapes using `text-anchor="middle" dominant-baseline="central"` at the exact box midpoint `(x + w/2, y + h/2)`.',
    '</readingspace_visual_reply>',
  ].join('\n')
}
