/**
 * Multi-Platform Web Article Extractor for ReadingSpace DSH:
 * - Extracts real HTTP(S) URLs directly from pasted share texts (Xiaohongshu share tokens, WeChat shares, etc.)
 * - Specialized adapters for WeChat Official Accounts (`mp.weixin.qq.com` `#js_content` + `data-src` lazy images)
 * - Specialized adapters for Xiaohongshu (`xiaohongshu.com` / `xhslink.com` redirects + `__INITIAL_STATE__` & OG meta)
 * - High-signal generic article extractor (balanced DOM container extraction, JSON-LD `articleBody`, code blocks, tables, images)
 * - Strict compliance: NEVER bypasses login walls or CAPTCHAs; surfaces actionable clipboard-paste guidance when gated.
 */

import { translate, type LocaleId } from '../i18n/engine.ts'

export interface ExtractedWebArticle {
  finalUrl: string
  title: string
  author?: string
  coverImageUrl?: string
  platformTag: string
  extraTags: string[]
  markdown: string
}

const DESKTOP_BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'

/**
 * Extracts the first valid HTTP(S) URL from either a bare URL or a multi-line social share text
 * (e.g. `79 某某发布了一篇小红书笔记，快来看吧！ http://xhslink.com/a/xyz123 复制本条信息...`).
 */
export function extractFirstHttpUrl(rawInput: string, locale: LocaleId = 'zh-CN'): string {
  const trimmed = String(rawInput || '').trim()
  if (!trimmed) {
    throw new Error(translate(locale, 'host.webExtractor.enterUrlOrShareText'))
  }
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>，。！？；：）】》、]+/i)
  const candidate = (urlMatch ? urlMatch[0] : trimmed).replace(/[.,;!?)'"\]】）]+$/, '')
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error(translate(locale, 'host.webExtractor.invalidHttpUrl'))
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(translate(locale, 'host.webExtractor.onlyHttpSupported'))
  }
  return parsed.href
}

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : _
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : _
    })
}

function readMetaContent(html: string, attrValue: string): string | undefined {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    'i',
  )
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    'i',
  )
  const hit = html.match(re1)?.[1] ?? html.match(re2)?.[1]
  return hit ? decodeHtmlEntities(hit.trim()) : undefined
}

function readAllMetaContents(html: string, attrValue: string): string[] {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const out: string[] = []
  const re = new RegExp(
    `<meta[^>]+(?:(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']|content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'])[^>]*>`,
    'gi',
  )
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    const val = decodeHtmlEntities((m[1] || m[2] || '').trim())
    if (val && !out.includes(val)) out.push(val)
  }
  return out
}

/**
 * Balanced HTML element inner-HTML extractor by `id="..."` or `class="..."` token,
 * so nested `<div>` / `<section>` tags inside `#js_content` or `.article-content` NEVER truncate early!
 */
export function extractBalancedContainerHtml(
  html: string,
  matcher: { id?: string; classToken?: string; tagName?: string },
): string | null {
  let openRe: RegExp
  if (matcher.id) {
    const esc = matcher.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    openRe = new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid=["']${esc}["'][^>]*>`, 'i')
  } else if (matcher.classToken) {
    const esc = matcher.classToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    openRe = new RegExp(
      `<([a-z0-9]+)\\b[^>]*\\bclass=["'][^"']*\\b${esc}\\b[^"']*["'][^>]*>`,
      'i',
    )
  } else if (matcher.tagName) {
    openRe = new RegExp(`<(${matcher.tagName})\\b[^>]*>`, 'i')
  } else {
    return null
  }

  const startMatch = openRe.exec(html)
  if (!startMatch) return null

  const tag = startMatch[1].toLowerCase()
  const contentStart = startMatch.index + startMatch[0].length
  const tokenRe = new RegExp(`<(\\/?)${tag}\\b[^>]*>`, 'gi')
  tokenRe.lastIndex = contentStart

  let depth = 1
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(html)) !== null) {
    const fullTag = m[0]
    const isClosing = m[1] === '/'
    const isSelfClosing = /\/>$/.test(fullTag)
    if (isClosing) {
      depth--
      if (depth === 0) {
        return html.slice(contentStart, m.index)
      }
    } else if (!isSelfClosing) {
      depth++
    }
  }
  return html.slice(contentStart)
}

function resolveUrlMaybeRelative(rawSrc: string, baseUrl: string): string {
  const s = rawSrc.trim()
  if (!s || s.startsWith('data:')) return ''
  if (s.startsWith('//')) return `https:${s}`
  try {
    return new URL(s, baseUrl).href
  } catch {
    return s
  }
}

export function convertRichHtmlToMarkdown(rawFragment: string, baseUrl: string): string {
  let work = rawFragment
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|iframe|canvas|form|button|nav|footer)[^>]*>[\s\S]*?<\/\1>/gi, '')

  // 1. Preserve fenced code blocks (`<pre>...<code>...</code></pre>`)
  const codePlaceholders: string[] = []
  work = work.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner: string) => {
    const langMatch = inner.match(/class=["'][^"']*language-([a-z0-9_+-]+)/i)
    const lang = langMatch ? langMatch[1] : ''
    const codeText = decodeHtmlEntities(
      inner
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\r\n/g, '\n')
        .trim(),
    )
    const idx = codePlaceholders.length
    codePlaceholders.push(`\n\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`)
    return `@@RS_CODE_BLOCK_${idx}@@`
  })

  // 2. Convert images (supports WeChat `data-src`, lazy-load `data-original`, `data-actualsrc`, standard `src`)
  work = work.replace(/<img\b[^>]*>/gi, (imgTag) => {
    const src =
      imgTag.match(/\bdata-src=["']([^"']+)["']/i)?.[1] ||
      imgTag.match(/\bdata-original=["']([^"']+)["']/i)?.[1] ||
      imgTag.match(/\bdata-actualsrc=["']([^"']+)["']/i)?.[1] ||
      imgTag.match(/\bdata-lazy-src=["']([^"']+)["']/i)?.[1] ||
      imgTag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
      ''
    const resolved = resolveUrlMaybeRelative(decodeHtmlEntities(src), baseUrl)
    if (!resolved || resolved.includes('1x1') || resolved.startsWith('javascript:')) return ''
    const alt = decodeHtmlEntities(imgTag.match(/\balt=["']([^"']*)["']/i)?.[1] || '').trim()
    return `\n\n![${alt.replace(/[\[\]]/g, '')}](${resolved})\n\n`
  })

  // 3. Inline formatting & links
  work = work
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, t) => {
      const clean = decodeHtmlEntities(String(t).replace(/<[^>]+>/g, '').trim())
      return clean ? `\`${clean}\`` : ''
    })
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, t) => {
      const clean = String(t).replace(/<[^>]+>/g, '').trim()
      return clean ? `**${clean}**` : ''
    })
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const cleanLabel = decodeHtmlEntities(String(label).replace(/<[^>]+>/g, '').trim())
      const resolvedHref = resolveUrlMaybeRelative(decodeHtmlEntities(href), baseUrl)
      if (!cleanLabel) return ''
      if (!resolvedHref || resolvedHref.startsWith('javascript:')) return cleanLabel
      return `[${cleanLabel}](${resolvedHref})`
    })

  // 4. Headings, lists, blockquotes, tables, paragraphs
  work = work
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n')
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n')
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, q) => {
      const clean = decodeHtmlEntities(String(q).replace(/<[^>]+>/g, '').trim())
      return clean
        ? `\n\n${clean
            .split('\n')
            .map((l) => `> ${l.trim()}`)
            .join('\n')}\n\n`
        : ''
    })
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, li) => {
      const clean = String(li).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      return clean ? `\n- ${clean}` : ''
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|tr|figure|table|ul|ol)>/gi, '\n\n')
    .replace(/<td[^>]*>([\s\S]*?)<\/td>/gi, ' $1 |')
    .replace(/<th[^>]*>([\s\S]*?)<\/th>/gi, ' **$1** |')
    .replace(/<[^>]+>/g, '')

  work = decodeHtmlEntities(work)

  // Restore code blocks
  codePlaceholders.forEach((block, idx) => {
    work = work.replace(`@@RS_CODE_BLOCK_${idx}@@`, block)
  })

  return work
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Dedicated WeChat Official Account (`mp.weixin.qq.com`) parser.
 */
export function parseWeChatArticleHtml(
  html: string,
  finalUrl: string,
  locale: LocaleId = 'zh-CN',
): ExtractedWebArticle | null {
  const ogTitle =
    readMetaContent(html, 'og:title') ||
    readMetaContent(html, 'twitter:title') ||
    html.match(/var\s+msg_title\s*=\s*["']([^"']+)["']/i)?.[1]
  const author =
    extractBalancedContainerHtml(html, { id: 'js_name' })?.replace(/<[^>]+>/g, '').trim() ||
    readMetaContent(html, 'og:article:author') ||
    readMetaContent(html, 'author') ||
    html.match(/var\s+nickname\s*=\s*htmlDecode\(["']([^"']+)["']\)/i)?.[1]
  const coverImageUrl =
    readMetaContent(html, 'og:image') ||
    html.match(/var\s+msg_cdn_url\s*=\s*["']([^"']+)["']/i)?.[1]

  const jsContentHtml =
    extractBalancedContainerHtml(html, { id: 'js_content' }) ||
    extractBalancedContainerHtml(html, { classToken: 'rich_media_content' })

  if (!jsContentHtml) {
    // i18n-ignore: wechat anti-bot html parser
    if (/环境异常|完成验证后即可继续访问|secitptpage/i.test(html)) {
      throw new Error(translate(locale, 'host.webExtractor.wechatVerificationBlocked'))
    }
    return null
  }

  const md = convertRichHtmlToMarkdown(jsContentHtml, finalUrl)
  if (!md || md.length < 10) return null

  return {
    finalUrl,
    title: decodeHtmlEntities(ogTitle || translate(locale, 'host.webExtractor.wechatDefaultTitle')).trim(),
    author: author ? decodeHtmlEntities(author).trim() : translate(locale, 'host.webExtractor.wechatDefaultAuthor'),
    coverImageUrl: coverImageUrl ? decodeHtmlEntities(coverImageUrl) : undefined,
    platformTag: translate(locale, 'host.webExtractor.platformWechat'),
    extraTags: [translate(locale, 'host.webExtractor.tagWechatOfficial')],
    markdown: md,
  }
}

function tryExtractBalancedJsObject(source: string, marker: string): string | null {
  const idx = source.indexOf(marker)
  if (idx < 0) return null
  const braceStart = source.indexOf('{', idx + marker.length)
  if (braceStart < 0) return null
  let depth = 0
  let inStr: '"' | "'" | null = null
  let escaped = false

  for (let i = braceStart; i < source.length; i++) {
    const ch = source[i]
    if (inStr) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === inStr) {
        inStr = null
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      inStr = ch
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        return source.slice(braceStart, i + 1)
      }
    }
  }
  return null
}

/**
 * Dedicated Xiaohongshu (`xiaohongshu.com` / `xhslink.com`) note parser.
 */
export function parseXiaohongshuHtml(
  html: string,
  finalUrl: string,
  locale: LocaleId = 'zh-CN',
): ExtractedWebArticle | null {
  const ogTitle = (readMetaContent(html, 'og:title') || '')
    // i18n-ignore: xiaohongshu html title suffix parser
    .replace(/\s*-\s*小红书\s*$/i, '')
    .trim()
  const ogDesc = readMetaContent(html, 'description') || readMetaContent(html, 'og:description') || ''
  const ogImages = readAllMetaContents(html, 'og:image')

  let stateTitle = ''
  let stateDesc = ''
  let stateAuthor = ''
  const stateTags: string[] = []
  const stateImages: string[] = []

  const rawStateJson = tryExtractBalancedJsObject(html, 'window.__INITIAL_STATE__')
  if (rawStateJson) {
    try {
      const sanitized = rawStateJson.replace(/:\s*undefined\b/g, ':null')
      const parsed = JSON.parse(sanitized) as Record<string, unknown>
      const noteRoot = (parsed.note as Record<string, unknown> | undefined) ?? {}
      const detailMap = (noteRoot.noteDetailMap as Record<string, Record<string, unknown>> | undefined) ?? {}
      const firstEntry = Object.values(detailMap)[0]
      const noteObj =
        (firstEntry?.note as Record<string, unknown> | undefined) ??
        (noteRoot.note as Record<string, unknown> | undefined)

      if (noteObj) {
        if (typeof noteObj.title === 'string') stateTitle = noteObj.title.trim()
        if (typeof noteObj.desc === 'string') stateDesc = noteObj.desc.trim()
        const userObj = noteObj.user as Record<string, unknown> | undefined
        if (typeof userObj?.nickname === 'string') stateAuthor = userObj.nickname.trim()

        if (Array.isArray(noteObj.tagList)) {
          for (const tg of noteObj.tagList) {
            const name = typeof (tg as { name?: unknown })?.name === 'string' ? (tg as { name: string }).name.trim() : ''
            if (name && !stateTags.includes(name)) stateTags.push(name)
          }
        }
        if (Array.isArray(noteObj.imageList)) {
          for (const img of noteObj.imageList) {
            const r = img as Record<string, unknown>
            const u =
              (typeof r.urlDefault === 'string' && r.urlDefault) ||
              (typeof r.urlPre === 'string' && r.urlPre) ||
              (typeof r.url === 'string' && r.url) ||
              ''
            if (u) {
              const httpsUrl = u.replace(/^http:\/\//i, 'https://')
              if (!stateImages.includes(httpsUrl)) stateImages.push(httpsUrl)
            }
          }
        }
      }
    } catch {
      // Fallback to OG meta tags if SSR JSON differs
    }
  }

  // Fallback HTML container extraction if rendered in SSR DOM
  const domDesc =
    extractBalancedContainerHtml(html, { id: 'detail-desc' }) ||
    extractBalancedContainerHtml(html, { classToken: 'note-content' })
  const domMd = domDesc ? convertRichHtmlToMarkdown(domDesc, finalUrl) : ''

  const finalTitle = stateTitle || ogTitle || (stateDesc || ogDesc).split('\n')[0]?.slice(0, 34) || ''
  const bodyText = stateDesc || domMd || ogDesc
  const images = stateImages.length > 0 ? stateImages : ogImages.map((u) => u.replace(/^http:\/\//i, 'https://'))

  // Clean inline `[话题]#` markers from Xiaohongshu `desc`
  const cleanedBody = bodyText
    // i18n-ignore: xiaohongshu topic tag marker parser
    .replace(/#([^#\s[\]]+)\[话题\]#/g, '#$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  if (!cleanedBody && images.length === 0) {
    // i18n-ignore: xiaohongshu anti-bot html parser
    if (/安全限制|登录|验证码|captcha/i.test(html) || !finalTitle || finalTitle === '小红书') {
      throw new Error(translate(locale, 'host.webExtractor.xhsVerificationBlocked'))
    }
    return null
  }

  const mdParts: string[] = []
  if (cleanedBody) {
    mdParts.push(cleanedBody)
  }
  if (images.length > 0) {
    mdParts.push(translate(locale, 'host.webExtractor.xhsImagesHeading'))
    images.forEach((imgUrl, idx) => {
      mdParts.push(`![${translate(locale, 'host.webExtractor.xhsImageAlt', { n: idx + 1 })}](${imgUrl})`)
    })
  }

  return {
    finalUrl,
    title: finalTitle || translate(locale, 'host.webExtractor.xhsDefaultTitle'),
    author: stateAuthor || translate(locale, 'host.webExtractor.xhsDefaultAuthor'),
    coverImageUrl: images[0],
    platformTag: translate(locale, 'host.webExtractor.platformXiaohongshu'),
    extraTags: stateTags.slice(0, 6),
    markdown: mdParts.join('\n\n'),
  }
}

/**
 * Generic high-signal web article parser (porting `readingspace-web` candidate container priorities + JSON-LD).
 */
export function parseGenericWebHtml(
  html: string,
  finalUrl: string,
  locale: LocaleId = 'zh-CN',
): ExtractedWebArticle {
  const titleFromOg = readMetaContent(html, 'og:title') || readMetaContent(html, 'twitter:title')
  const titleFromTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const rawTitle = decodeHtmlEntities((titleFromOg || titleFromTag || '').replace(/\s+/g, ' ').trim())
  const author =
    readMetaContent(html, 'author') ||
    readMetaContent(html, 'article:author') ||
    readMetaContent(html, 'og:site_name')
  const coverImageUrl = readMetaContent(html, 'og:image')

  // 1. Check JSON-LD `articleBody` if present
  let jsonLdBody = ''
  let jsonLdTitle = ''
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let lm: RegExpExecArray | null
  while ((lm = ldRe.exec(html)) !== null) {
    try {
      const data = JSON.parse(lm[1].trim())
      const items = Array.isArray(data) ? data : [data]
      for (const item of items) {
        if (item && typeof item === 'object') {
          if (typeof item.articleBody === 'string' && item.articleBody.length > jsonLdBody.length) {
            jsonLdBody = item.articleBody.trim()
          }
          if (!jsonLdTitle && typeof item.headline === 'string') {
            jsonLdTitle = item.headline.trim()
          }
        }
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  }

  // 2. Try high-confidence readable article containers in priority order
  const containerCandidates: Array<{ id?: string; classToken?: string; tagName?: string }> = [
    { id: 'js_content' },
    { classToken: 'Post-RichTextContainer' }, // Zhihu专栏
    { classToken: 'RichContent-inner' }, // Zhihu回答
    { classToken: 'markdown-body' }, // GitHub / Juejin / Docs
    { classToken: 'article-content' },
    { classToken: 'article-body' },
    { classToken: 'post-content' },
    { classToken: 'entry-content' },
    { classToken: 'prose' },
    { classToken: 'rich-text' },
    { id: 'article' },
    { id: 'content' },
    { tagName: 'article' },
    { tagName: 'main' },
    { tagName: 'body' },
  ]

  let bestMd = ''
  for (const cand of containerCandidates) {
    const inner = extractBalancedContainerHtml(html, cand)
    if (!inner) continue
    const converted = convertRichHtmlToMarkdown(inner, finalUrl)
    if (converted.length >= 160) {
      bestMd = converted
      break
    }
    if (converted.length > bestMd.length) {
      bestMd = converted
    }
  }

  if (bestMd.length < 80 && jsonLdBody.length > bestMd.length) {
    bestMd = jsonLdBody
  }
  if (!bestMd) {
    bestMd = readMetaContent(html, 'description') || readMetaContent(html, 'og:description') || ''
  }

  return {
    finalUrl,
    title: rawTitle || jsonLdTitle || new URL(finalUrl).hostname,
    author: author || new URL(finalUrl).hostname,
    coverImageUrl,
    platformTag: translate(locale, 'host.webExtractor.platformWeb'),
    extraTags: [],
    markdown: bestMd,
  }
}

export function extractArticleFromHtml(
  html: string,
  finalUrl: string,
  locale: LocaleId = 'zh-CN',
): ExtractedWebArticle {
  const host = new URL(finalUrl).hostname.toLowerCase()
  if (host === 'mp.weixin.qq.com' || host.endsWith('.weixin.qq.com')) {
    const wx = parseWeChatArticleHtml(html, finalUrl, locale)
    if (wx) return wx
  }
  if (host.includes('xiaohongshu.com') || host.includes('xhslink.com')) {
    const xhs = parseXiaohongshuHtml(html, finalUrl, locale)
    if (xhs) return xhs
  }
  return parseGenericWebHtml(html, finalUrl, locale)
}

export async function fetchAndExtractWebArticle(
  rawUrlOrShareText: string,
  customTitle?: string,
  locale: LocaleId = 'zh-CN',
): Promise<ExtractedWebArticle> {
  const initialUrl = extractFirstHttpUrl(rawUrlOrShareText, locale)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 18_000)

  try {
    const res = await fetch(initialUrl, {
      redirect: 'follow',
      headers: {
        'user-agent': DESKTOP_BROWSER_UA,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.7',
        'accept-language': 'zh-CN,zh;q=0.95,en;q=0.85',
        'cache-control': 'no-cache',
      },
      signal: controller.signal,
    })

    if (!res.ok) {
      throw new Error(translate(locale, 'host.webExtractor.fetchFailedHttp', { status: res.status }))
    }

    const finalUrl = res.url || initialUrl
    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    const rawText = await res.text()

    if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
      const parsed = new URL(finalUrl)
      return {
        finalUrl,
        title: customTitle?.trim() || parsed.pathname.split('/').pop() || parsed.hostname,
        author: parsed.hostname,
        platformTag: translate(locale, 'host.webExtractor.platformWeb'),
        extraTags: [],
        markdown: rawText.trim(),
      }
    }

    const extracted = extractArticleFromHtml(rawText, finalUrl, locale)
    if (customTitle?.trim()) {
      extracted.title = customTitle.trim()
    }
    return extracted
  } finally {
    clearTimeout(timer)
  }
}
