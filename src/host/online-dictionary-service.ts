import type {
  OnlineDictionaryAudio,
  OnlineDictionaryResult,
  OnlineDictionarySense,
  OnlineDictionarySourceId,
} from '../core/types.ts'
import { translate, type LocaleId } from '../i18n/engine.ts'

const CACHE_TTL_MS = 10 * 60 * 1000
const MAX_CACHE_ENTRIES = 200
const dictCache = new Map<string, { ts: number; result: OnlineDictionaryResult }>()

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code)
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = parseInt(hex, 16)
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : ''
    })
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
}

function uniqStrings(items: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of items) {
    const clean = raw.trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

function splitPosAndMeaning(line: string): { pos?: string; meaning: string } {
  const s = line.trim()
  // i18n-ignore: youdao dictionary html pos parser
  const m = s.match(/^([a-zA-Z]{1,8}\.|网络|Web)\s*(.+)$/i)
  if (m) {
    return { pos: m[1], meaning: m[2].trim() }
  }
  return { meaning: s }
}

export function formatOnlineDictionaryMarkdown(
  res: {
    sourceName: string
    word: string
    ipas: string[]
    senses: OnlineDictionarySense[]
    inflections?: string[]
    phrases?: string[]
    examples?: string[]
  },
  locale: LocaleId = 'zh-CN',
): string {
  const lines: string[] = []
  const ipaPart = res.ipas.length > 0 ? `  ${res.ipas.join(' · ')}` : ''
  lines.push(`**${res.word}**${ipaPart}  *(${res.sourceName})*`)
  lines.push('')

  if (res.senses.length > 0) {
    const joiner = translate(locale, 'host.dictionary.meaningJoiner')
    for (const s of res.senses) {
      const prefix = s.pos ? `**${s.pos}** ` : ''
      lines.push(`- ${prefix}${s.meanings.join(joiner)}`)
    }
  }

  if (res.inflections && res.inflections.length > 0) {
    lines.push('')
    lines.push(translate(locale, 'host.dictionary.inflectionsLabel', { items: res.inflections.join(' / ') }))
  }

  if (res.phrases && res.phrases.length > 0) {
    lines.push('')
    lines.push(translate(locale, 'host.dictionary.phrasesHeading'))
    for (const p of res.phrases.slice(0, 6)) {
      lines.push(`- ${p}`)
    }
  }

  if (res.examples && res.examples.length > 0) {
    lines.push('')
    lines.push(translate(locale, 'host.dictionary.examplesHeading'))
    for (const ex of res.examples.slice(0, 4)) {
      lines.push(`- ${ex}`)
    }
  }

  return lines.join('\n').trim()
}

export function parseYoudaoJsonApi(
  json: Record<string, unknown>,
  fallbackQuery: string,
  locale: LocaleId = 'zh-CN',
): OnlineDictionaryResult | null {
  try {
    const ecWordList = ((json.ec as { word?: Array<Record<string, unknown>> } | undefined)?.word ?? [])
    const ecWord = ecWordList[0]
    const ceWordList = ((json.ce as { word?: Array<Record<string, unknown>> } | undefined)?.word ?? [])
    const ceWord = ceWordList[0]
    const fanyiTran = (json.fanyi as { tran?: string } | undefined)?.tran

    const returnPhrase =
      (ecWord?.['return-phrase'] as { l?: { i?: string } } | undefined)?.l?.i ||
      (json.input as string | undefined) ||
      fallbackQuery

    const ipas: string[] = []
    if (typeof ecWord?.ukphone === 'string' && ecWord.ukphone.trim()) {
      ipas.push(translate(locale, 'host.dictionary.ukIpa', { ipa: ecWord.ukphone.trim() }))
    }
    if (typeof ecWord?.usphone === 'string' && ecWord.usphone.trim()) {
      ipas.push(translate(locale, 'host.dictionary.usIpa', { ipa: ecWord.usphone.trim() }))
    }
    if (ipas.length === 0 && typeof ceWord?.phone === 'string' && ceWord.phone.trim()) {
      ipas.push(`[${ceWord.phone.trim()}]`)
    }

    const senses: OnlineDictionarySense[] = []
    const trs = Array.isArray(ecWord?.trs) ? (ecWord.trs as Array<Record<string, unknown>>) : []
    for (const item of trs) {
      const trArr = Array.isArray(item.tr) ? (item.tr as Array<Record<string, unknown>>) : []
      for (const tr of trArr) {
        const lObj = tr.l as { i?: unknown } | undefined
        const rawLine = Array.isArray(lObj?.i)
          ? lObj!.i.map((x) => (typeof x === 'string' ? x : '')).join(' ')
          : typeof lObj?.i === 'string'
            ? lObj.i
            : ''
        const clean = stripTags(rawLine)
        if (!clean) continue
        const { pos, meaning } = splitPosAndMeaning(clean)
        const hit = senses.find((s) => (s.pos || '') === (pos || ''))
        if (hit) hit.meanings.push(meaning)
        else senses.push({ ...(pos ? { pos } : {}), meanings: [meaning] })
      }
    }

    const ceTrs = Array.isArray(ceWord?.trs) ? (ceWord.trs as Array<Record<string, unknown>>) : []
    for (const item of ceTrs) {
      const trArr = Array.isArray(item.tr) ? (item.tr as Array<Record<string, unknown>>) : []
      for (const tr of trArr) {
        const lObj = tr.l as { i?: unknown } | undefined
        const parts = Array.isArray(lObj?.i)
          ? lObj!.i
              .map((seg) =>
                typeof seg === 'string'
                  ? seg
                  : seg && typeof seg === 'object' && typeof (seg as { '#text'?: string })['#text'] === 'string'
                    ? (seg as { '#text': string })['#text']
                    : '',
              )
              .join('')
          : typeof lObj?.i === 'string'
            ? lObj.i
            : ''
        const clean = stripTags(parts)
        if (clean) {
          senses.push({ pos: typeof tr.pos === 'string' ? tr.pos : undefined, meanings: [clean] })
        }
      }
    }

    if (senses.length === 0 && typeof fanyiTran === 'string' && fanyiTran.trim()) {
      senses.push({ meanings: [fanyiTran.trim()] })
    }

    const wfList = Array.isArray(ecWord?.wfs) ? (ecWord.wfs as Array<{ wf?: { name?: string; value?: string } }>) : []
    const inflections = uniqStrings(
      wfList
        .map((w) => (w.wf?.name && w.wf?.value ? `${w.wf.name}: ${w.wf.value}` : ''))
        .filter(Boolean),
    )

    const phrsList = ((json.phrs as { phrs?: Array<{ phr?: { headword?: { l?: { i?: string } }; trs?: Array<{ tr?: { l?: { i?: string } } }> } }> })?.phrs ?? [])
    const phrases = uniqStrings(
      phrsList
        .slice(0, 8)
        .map((p) => {
          const hw = p.phr?.headword?.l?.i || ''
          const tr = p.phr?.trs?.[0]?.tr?.l?.i || ''
          return hw ? `${stripTags(hw)}${tr ? ` — ${stripTags(tr)}` : ''}` : ''
        })
        .filter(Boolean),
    )

    const sentsList = ((json.blng_sents_part as { 'sentence-pair'?: Array<{ sentence?: string; 'sentence-translation'?: string }> })?.['sentence-pair'] ?? [])
    const examples = uniqStrings(
      sentsList
        .slice(0, 4)
        .map((sp) => {
          const en = stripTags(sp.sentence || '')
          const zh = stripTags(sp['sentence-translation'] || '')
          return en ? `${en}${zh ? `  ${zh}` : ''}` : ''
        })
        .filter(Boolean),
    )

    if (senses.length === 0 && phrases.length === 0 && examples.length === 0) {
      return null
    }

    const encoded = encodeURIComponent(returnPhrase.trim() || fallbackQuery.trim())
    const audio: OnlineDictionaryAudio[] = [
      { label: translate(locale, 'host.dictionary.ukAudio'), url: `https://dict.youdao.com/dictvoice?audio=${encoded}&type=1` },
      { label: translate(locale, 'host.dictionary.usAudio'), url: `https://dict.youdao.com/dictvoice?audio=${encoded}&type=2` },
    ]

    const sourceUrl = `https://dict.youdao.com/w/${encodeURIComponent(fallbackQuery.trim())}`
    const word = stripTags(returnPhrase) || fallbackQuery.trim()
    const sourceName = translate(locale, 'host.dictionary.youdaoName')
    const markdown = formatOnlineDictionaryMarkdown(
      {
        sourceName,
        word,
        ipas,
        senses,
        inflections,
        phrases,
        examples,
      },
      locale,
    )

    return {
      source: 'youdao',
      sourceName,
      query: fallbackQuery.trim(),
      word,
      found: true,
      ipas,
      audio,
      senses,
      ...(inflections.length > 0 ? { inflections } : {}),
      ...(phrases.length > 0 ? { phrases } : {}),
      ...(examples.length > 0 ? { examples } : {}),
      markdown,
      sourceUrl,
    }
  } catch {
    return null
  }
}

export function parseYoudaoHtml(
  html: string,
  fallbackQuery: string,
  locale: LocaleId = 'zh-CN',
): OnlineDictionaryResult | null {
  const sourceUrl = `https://dict.youdao.com/w/${encodeURIComponent(fallbackQuery.trim())}`
  const keywordMatch =
    html.match(/<span[^>]*class="[^"]*\bkeyword\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i) ??
    html.match(/<div[^>]*class="[^"]*\bword-head\b[^"]*"[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/i)
  const word = stripTags(keywordMatch?.[1] || '') || fallbackQuery.trim()

  const ipas: string[] = []
  const pronRe = /<span[^>]*class="[^"]*\bpronounce\b[^"]*"[^>]*>([\s\S]*?)<\/span>\s*(?:<\/span>)?/gi
  let pm: RegExpExecArray | null
  while ((pm = pronRe.exec(html)) !== null) {
    const cleaned = stripTags(pm[1])
    if (cleaned) ipas.push(cleaned)
  }
  if (ipas.length === 0) {
    const phRe = /<span[^>]*class="[^"]*\bphonetic\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi
    while ((pm = phRe.exec(html)) !== null) {
      const cleaned = stripTags(pm[1])
      if (cleaned) ipas.push(cleaned)
    }
  }

  const phrsBlockMatch =
    html.match(/<div[^>]*id="phrsListTab"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i) ??
    html.match(/<div[^>]*class="[^"]*\btrans-container\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
  const targetSection = phrsBlockMatch ? phrsBlockMatch[1] : html

  const senses: OnlineDictionarySense[] = []
  const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi
  let lm: RegExpExecArray | null
  const scopedHtml = phrsBlockMatch ? targetSection : ''
  if (scopedHtml) {
    while ((lm = liRe.exec(scopedHtml)) !== null) {
      const txt = stripTags(lm[1])
      // i18n-ignore: youdao html audio-control label filter
      if (!txt || /^(语速|发音)/.test(txt)) continue
      const { pos, meaning } = splitPosAndMeaning(txt)
      if (!meaning) continue
      const hit = senses.find((s) => (s.pos || '') === (pos || ''))
      if (hit) hit.meanings.push(meaning)
      else senses.push({ ...(pos ? { pos } : {}), meanings: [meaning] })
    }
  }

  // Modern Youdao SSR `<li class="word-exp">` structure
  if (senses.length === 0) {
    const expRe = /<li[^>]*class="[^"]*\bword-exp\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi
    while ((lm = expRe.exec(html)) !== null) {
      const txt = stripTags(lm[1])
      if (!txt) continue
      const { pos, meaning } = splitPosAndMeaning(txt)
      if (!meaning) continue
      const hit = senses.find((s) => (s.pos || '') === (pos || ''))
      if (hit) hit.meanings.push(meaning)
      else senses.push({ ...(pos ? { pos } : {}), meanings: [meaning] })
    }
  }

  const phraseMatches: string[] = []
  const wgRe = /<p[^>]*class="[^"]*\bwordGroup\b[^"]*"[^>]*>([\s\S]*?)<\/p>/gi
  while ((lm = wgRe.exec(html)) !== null) {
    const txt = stripTags(lm[1])
    if (txt) phraseMatches.push(txt)
  }
  const phrases = uniqStrings(phraseMatches).slice(0, 8)

  const uniqIpas = uniqStrings(ipas)
  if (senses.length === 0 && uniqIpas.length === 0 && phrases.length === 0) {
    return null
  }

  const encoded = encodeURIComponent(word)
  const audio: OnlineDictionaryAudio[] = [
    { label: translate(locale, 'host.dictionary.ukAudio'), url: `https://dict.youdao.com/dictvoice?audio=${encoded}&type=1` },
    { label: translate(locale, 'host.dictionary.usAudio'), url: `https://dict.youdao.com/dictvoice?audio=${encoded}&type=2` },
  ]
  const sourceName = translate(locale, 'host.dictionary.youdaoName')

  return {
    source: 'youdao',
    sourceName,
    query: fallbackQuery.trim(),
    word,
    found: true,
    ipas: uniqIpas,
    audio,
    senses,
    ...(phrases.length > 0 ? { phrases } : {}),
    markdown: formatOnlineDictionaryMarkdown(
      {
        sourceName,
        word,
        ipas: uniqIpas,
        senses,
        phrases,
      },
      locale,
    ),
    sourceUrl,
  }
}

export function parseBingHtml(
  html: string,
  fallbackQuery: string,
  locale: LocaleId = 'zh-CN',
): OnlineDictionaryResult | null {
  const sourceUrl = `https://cn.bing.com/dict/search?q=${encodeURIComponent(fallbackQuery.trim())}`

  // Extract headword from `#headword`
  const hwMatch =
    html.match(/<div[^>]*id="headword"[^>]*>([\s\S]*?)<\/div>/i) ??
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
  const word = stripTags(hwMatch?.[1] || '') || fallbackQuery.trim()

  // Extract IPAs (`.hd_prUS`, `.hd_pr`)
  const ipas: string[] = []
  const ipaRe = /<div[^>]*class="[^"]*\b(?:hd_prUS|hd_pr)\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi
  let m: RegExpExecArray | null
  while ((m = ipaRe.exec(html)) !== null) {
    const t = stripTags(m[1])
    if (t) ipas.push(t)
  }
  const spanIpaRe = /<span[^>]*class="[^"]*\b(?:hd_prUS|hd_pr|pron|phonetic)\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi
  while ((m = spanIpaRe.exec(html)) !== null) {
    const t = stripTags(m[1])
    if (t) ipas.push(t)
  }
  const uniqIpas = uniqStrings(ipas)

  // Extract audio links from Bing (`https://...mp3`) or fallback to dictvoice
  const audio: OnlineDictionaryAudio[] = []
  const audioRe = /https?:\/\/[^"'\s)]+\.mp3/gi
  const seenUrls = new Set<string>()
  while ((m = audioRe.exec(html)) !== null) {
    const u = m[0]
    if (seenUrls.has(u)) continue
    seenUrls.add(u)
    const label =
      audio.length === 0
        ? translate(locale, 'host.dictionary.usAudio')
        : audio.length === 1
          ? translate(locale, 'host.dictionary.ukAudio')
          : translate(locale, 'host.dictionary.audioN', { n: audio.length + 1 })
    audio.push({ label, url: u })
    if (audio.length >= 2) break
  }
  if (audio.length === 0 && word) {
    const enc = encodeURIComponent(word)
    audio.push(
      { label: translate(locale, 'host.dictionary.usAudio'), url: `https://dict.youdao.com/dictvoice?type=2&audio=${enc}` },
      { label: translate(locale, 'host.dictionary.ukAudio'), url: `https://dict.youdao.com/dictvoice?type=1&audio=${enc}` },
    )
  }

  // Extract `.qdef` ul > li (`<span class="pos">...</span><span class="def">...</span>`)
  const senses: OnlineDictionarySense[] = []
  const qdefIdx = html.search(/class="[^"]*\bqdef\b[^"]*"/i)
  const qdefSlice = qdefIdx >= 0 ? html.slice(qdefIdx, qdefIdx + 18_000) : html
  const ulMatch = qdefSlice.match(/<ul[^>]*>([\s\S]*?)<\/ul>/i)
  if (ulMatch) {
    const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi
    while ((m = liRe.exec(ulMatch[1])) !== null) {
      const liHtml = m[1]
      const posMatch = liHtml.match(/<span[^>]*class="[^"]*\bpos\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)
      const defMatch = liHtml.match(/<span[^>]*class="[^"]*\bdef\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)
      const pos = stripTags(posMatch?.[1] || '')
      const def = stripTags(defMatch?.[1] || liHtml)
      if (!def) continue
      senses.push({ ...(pos ? { pos } : {}), meanings: [def] })
    }
  }

  // Fallback Bing machine translation block (`<div class="smt_hw">...<div class="p1-11">...`)
  if (senses.length === 0) {
    const mtMatch = html.match(/<div[^>]*class="[^"]*\bp1-11\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    const mtText = stripTags(mtMatch?.[1] || '')
    if (mtText) {
      senses.push({ pos: translate(locale, 'host.dictionary.fallbackPos'), meanings: [mtText] })
    }
  }

  // Inflections (`.hd_if`)
  const inflectMatch = qdefSlice.match(/<div[^>]*class="[^"]*\bhd_if\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
  const inflectText = stripTags(inflectMatch?.[1] || '')
  const inflections = inflectText ? [inflectText] : []

  // Bilingual examples (`#sentenceSeg` `.sen_en` + `.sen_cn` pairs)
  const examples: string[] = []
  const sentPairRe =
    /<div[^>]*class="[^"]*\bsen_en\b[^"]*"[^>]*>([\s\S]*?)<\/div>[\s\S]{0,500}?<div[^>]*class="[^"]*\bsen_cn\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi
  while ((m = sentPairRe.exec(html)) !== null) {
    const en = stripTags(m[1] || '')
    const cn = stripTags(m[2] || '')
    if (en) {
      examples.push(`${en}${cn ? `  ${cn}` : ''}`)
    }
    if (examples.length >= 4) break
  }

  if (senses.length === 0 && uniqIpas.length === 0 && examples.length === 0) {
    return null
  }

  const sourceName = translate(locale, 'host.dictionary.bingName')

  return {
    source: 'bing',
    sourceName,
    query: fallbackQuery.trim(),
    word,
    found: true,
    ipas: uniqIpas,
    audio,
    senses,
    ...(inflections.length > 0 ? { inflections } : {}),
    ...(examples.length > 0 ? { examples } : {}),
    markdown: formatOnlineDictionaryMarkdown(
      {
        sourceName,
        word,
        ipas: uniqIpas,
        senses,
        inflections,
        examples,
      },
      locale,
    ),
    sourceUrl,
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 8500): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': BROWSER_UA,
        accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: ctrl.signal,
    })
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

export async function lookupOnlineDictionary(
  rawTerm: string,
  source: OnlineDictionarySourceId,
  locale: LocaleId = 'zh-CN',
): Promise<OnlineDictionaryResult> {
  const query = rawTerm.replace(/\s+/g, ' ').trim().slice(0, 120)
  const sourceName = translate(locale, source === 'bing' ? 'host.dictionary.bingName' : 'host.dictionary.youdaoName')
  const fallbackSourceUrl =
    source === 'bing'
      ? `https://cn.bing.com/dict/search?q=${encodeURIComponent(query)}`
      : `https://dict.youdao.com/w/${encodeURIComponent(query)}`

  if (!query) {
    return {
      source,
      sourceName,
      query: '',
      word: '',
      found: false,
      ipas: [],
      audio: [],
      senses: [],
      markdown: '',
      sourceUrl: fallbackSourceUrl,
      error: translate(locale, 'host.dictionary.enterTermError'),
    }
  }

  const cacheKey = `${locale}::${source}::${query.toLowerCase()}`
  const cached = dictCache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.result
  }

  try {
    let parsed: OnlineDictionaryResult | null = null

    if (source === 'youdao') {
      // Primary: Youdao structured JSON API (`jsonapi_s`), Secondary: `/w/<word>` HTML page
      try {
        const jsonUrl = `https://dict.youdao.com/jsonapi_s?doctype=json&jsonversion=4&q=${encodeURIComponent(query)}&le=en`
        const rawJson = await fetchTextWithTimeout(jsonUrl, 7000)
        const obj = JSON.parse(rawJson) as Record<string, unknown>
        parsed = parseYoudaoJsonApi(obj, query, locale)
      } catch {
        parsed = null
      }

      if (!parsed) {
        const html = await fetchTextWithTimeout(fallbackSourceUrl, 8000)
        parsed = parseYoudaoHtml(html, query, locale)
      }
    } else {
      const html = await fetchTextWithTimeout(fallbackSourceUrl, 8500)
      parsed = parseBingHtml(html, query, locale)
    }

    const finalRes: OnlineDictionaryResult =
      parsed ?? {
        source,
        sourceName,
        query,
        word: query,
        found: false,
        ipas: [],
        audio: [],
        senses: [],
        markdown: translate(locale, 'host.dictionary.notFoundMarkdown', { sourceName, query }),
        sourceUrl: fallbackSourceUrl,
        error: translate(locale, 'host.dictionary.notFoundError', { sourceName, query }),
      }

    if (dictCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = dictCache.keys().next().value
      if (oldest) dictCache.delete(oldest)
    }
    dictCache.set(cacheKey, { ts: Date.now(), result: finalRes })
    return finalRes
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err)
    const readableErr =
      rawMsg.includes('abort') || rawMsg.includes('AbortError')
        ? translate(locale, 'host.dictionary.timeoutError', { sourceName })
        : translate(locale, 'host.dictionary.networkError', { sourceName, detail: rawMsg })
    return {
      source,
      sourceName,
      query,
      word: query,
      found: false,
      ipas: [],
      audio: [],
      senses: [],
      markdown: '',
      sourceUrl: fallbackSourceUrl,
      error: readableErr,
    }
  }
}
