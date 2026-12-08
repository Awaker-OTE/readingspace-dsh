import { readFile, stat } from 'node:fs/promises'
import { posix } from 'node:path'
import { unzipSync } from 'fflate'
import { XMLParser } from 'fast-xml-parser'
import type { EpubBookSummary, EpubTocItem } from './types.ts'
import { translate, type LocaleId } from '../i18n/engine.ts'

interface CachedEpubArchive {
  mtimeMs: number
  files: Record<string, Uint8Array>
  opfDir: string
  metadata: {
    title?: string
    creator?: string
    language?: string
    publisher?: string
    description?: string
  }
  manifest: Map<string, { href: string; fullPath: string; mediaType: string; properties?: string }>
  spine: Array<{ index: number; id: string; href: string; fullPath: string; title: string; fallbackTitle?: boolean }>
  toc: EpubTocItem[]
  coverZipPath?: string
}

const epubCache = new Map<string, CachedEpubArchive>()

const MIME_FALLBACK: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  xhtml: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return []
  return Array.isArray(val) ? val : [val]
}

function readXmlText(node: unknown): string {
  if (typeof node === 'string') return node.trim()
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) {
    for (const item of node) {
      const s = readXmlText(item)
      if (s) return s
    }
    return ''
  }
  if (node && typeof node === 'object') {
    const rec = node as Record<string, unknown>
    if (typeof rec['#text'] === 'string') return rec['#text'].trim()
  }
  return ''
}

function normalizeZipKey(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '')
}

function resolveRelativeZipPath(baseDir: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split('#')[0] || '').replace(/\\/g, '/')
  if (!cleanHref) return baseDir
  if (cleanHref.startsWith('/')) return cleanHref.replace(/^\/+/, '')
  return posix.normalize(baseDir ? `${baseDir}/${cleanHref}` : cleanHref).replace(/^\/+/, '')
}

function findZipEntry(files: Record<string, Uint8Array>, targetPath: string): Uint8Array | undefined {
  const norm = normalizeZipKey(targetPath)
  if (files[norm]) return files[norm]
  const lower = norm.toLowerCase()
  for (const [k, v] of Object.entries(files)) {
    if (normalizeZipKey(k).toLowerCase() === lower) return v
  }
  return undefined
}

function stripHtmlTagsToText(html: string): string {
  return html
    .replace(/<(script|style|head)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(p|div|h1|h2|h3|h4|h5|h6|li|blockquote|br|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractFirstHeading(html: string): string | undefined {
  const m = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i)
  if (!m) return undefined
  const cleaned = stripHtmlTagsToText(m[1]).replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned.slice(0, 80) : undefined
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
})

async function loadParsedEpub(absEpubPath: string, locale: LocaleId = 'zh-CN'): Promise<CachedEpubArchive> {
  const cacheKey = `${absEpubPath}::${locale}`
  const st = await stat(absEpubPath)
  const hit = epubCache.get(cacheKey)
  if (hit && hit.mtimeMs === st.mtimeMs) return hit

  const rawBuf = await readFile(absEpubPath)
  const files = unzipSync(new Uint8Array(rawBuf))
  const decoder = new TextDecoder('utf-8')

  const containerBytes = findZipEntry(files, 'META-INF/container.xml')
  if (!containerBytes) {
    throw new Error(translate(locale, 'host.epub.invalidMissingContainer'))
  }
  const containerXml = xmlParser.parse(decoder.decode(containerBytes)) as {
    container?: { rootfiles?: { rootfile?: unknown } }
  }
  const rootfiles = asArray(containerXml?.container?.rootfiles?.rootfile) as Array<Record<string, string>>
  const opfFullPath = normalizeZipKey(rootfiles[0]?.['@_full-path'] || '')
  if (!opfFullPath) {
    throw new Error(translate(locale, 'host.epub.invalidMissingOpfPath'))
  }

  const opfBytes = findZipEntry(files, opfFullPath)
  if (!opfBytes) {
    throw new Error(translate(locale, 'host.epub.invalidMissingOpfFile', { path: opfFullPath }))
  }

  const opfDir = posix.dirname(opfFullPath) === '.' ? '' : posix.dirname(opfFullPath)
  const opfDoc = xmlParser.parse(decoder.decode(opfBytes)) as {
    package?: {
      metadata?: Record<string, unknown>
      manifest?: { item?: unknown }
      spine?: { '@_toc'?: string; itemref?: unknown }
    }
  }
  const pkg = opfDoc?.package ?? {}
  const md = pkg.metadata ?? {}

  const metadata = {
    title: readXmlText(md.title) || undefined,
    creator: readXmlText(md.creator) || undefined,
    language: readXmlText(md.language) || undefined,
    publisher: readXmlText(md.publisher) || undefined,
    description: readXmlText(md.description) || undefined,
  }

  const manifest = new Map<string, { href: string; fullPath: string; mediaType: string; properties?: string }>()
  let navFullPath = ''
  let ncxFullPath = ''
  let coverZipPath = ''

  for (const rawItem of asArray(pkg.manifest?.item) as Array<Record<string, string>>) {
    const id = String(rawItem?.['@_id'] || '').trim()
    const href = String(rawItem?.['@_href'] || '').trim()
    const mediaType = String(rawItem?.['@_media-type'] || '').trim()
    const props = String(rawItem?.['@_properties'] || '')
    if (!id || !href) continue
    const fullPath = resolveRelativeZipPath(opfDir, href)
    manifest.set(id, { href, fullPath, mediaType, properties: props })
    const propList = props.split(/\s+/)
    if (propList.includes('nav')) navFullPath = fullPath
    if (propList.includes('cover-image') && mediaType.startsWith('image/')) {
      coverZipPath = fullPath
    }
    if (mediaType.includes('dtbncx') || href.toLowerCase().endsWith('.ncx')) ncxFullPath = fullPath
  }

  // Fallback 1: `<meta name="cover" content="cover-item-id" />` in OPF metadata
  if (!coverZipPath) {
    for (const metaNode of asArray((md as Record<string, unknown>).meta) as Array<Record<string, string>>) {
      const mName = String(metaNode?.['@_name'] || '').toLowerCase()
      const mContent = String(metaNode?.['@_content'] || '').trim()
      if (mName === 'cover' && mContent) {
        const byId = manifest.get(mContent)
        if (byId && (byId.mediaType.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg)$/i.test(byId.fullPath))) {
          coverZipPath = byId.fullPath
          break
        }
        const resolved = resolveRelativeZipPath(opfDir, mContent)
        if (/\.(jpe?g|png|webp|gif|svg)$/i.test(resolved) && findZipEntry(files, resolved)) {
          coverZipPath = resolved
          break
        }
      }
    }
  }

  // Fallback 2: manifest image item with `cover` in id or filename
  if (!coverZipPath) {
    for (const [id, item] of manifest.entries()) {
      const isImg = item.mediaType.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg)$/i.test(item.fullPath)
      if (isImg && (/cover/i.test(id) || /cover/i.test(posix.basename(item.fullPath)))) {
        coverZipPath = item.fullPath
        break
      }
    }
  }

  const spineTocId = pkg.spine?.['@_toc']
  if (!ncxFullPath && spineTocId && manifest.has(spineTocId)) {
    ncxFullPath = manifest.get(spineTocId)!.fullPath
  }

  const spine: Array<{ index: number; id: string; href: string; fullPath: string; title: string; fallbackTitle?: boolean }> = []
  const pathToChapterIdx = new Map<string, number>()

  for (const ref of asArray(pkg.spine?.itemref) as Array<Record<string, string>>) {
    const idref = String(ref?.['@_idref'] || '').trim()
    if (!idref || ref?.['@_linear'] === 'no') continue
    const mItem = manifest.get(idref)
    if (!mItem) continue
    const idx = spine.length
    const chBytes = findZipEntry(files, mItem.fullPath)
    const chHtml = chBytes ? decoder.decode(chBytes) : ''
    const extractedHeading = extractFirstHeading(chHtml)
    const inferredTitle = extractedHeading || translate(locale, 'host.epub.chapterFallback', { n: idx + 1 })
    spine.push({
      index: idx,
      id: idref,
      href: mItem.href,
      fullPath: mItem.fullPath,
      title: inferredTitle,
      fallbackTitle: !extractedHeading,
    })
    pathToChapterIdx.set(mItem.fullPath.toLowerCase(), idx)
  }

  // Parse TOC (NCX or EPUB3 Nav) and map to spine chapterIndex
  let toc: EpubTocItem[] = []
  if (ncxFullPath) {
    const ncxBytes = findZipEntry(files, ncxFullPath)
    if (ncxBytes) {
      const ncxDir = posix.dirname(ncxFullPath) === '.' ? '' : posix.dirname(ncxFullPath)
      const ncxDoc = xmlParser.parse(decoder.decode(ncxBytes)) as {
        ncx?: { navMap?: { navPoint?: unknown } }
      }
      const parseNavPoints = (pts: unknown): EpubTocItem[] =>
        asArray(pts).map((pt, i) => {
          const rec = pt as Record<string, unknown>
          const label =
            readXmlText((rec.navLabel as Record<string, unknown> | undefined)?.text) ||
            translate(locale, 'host.epub.sectionFallback', { n: i + 1 })
          const src = String((rec.content as Record<string, unknown> | undefined)?.['@_src'] || '')
          const fullTarget = resolveRelativeZipPath(ncxDir, src)
          const chIdx = pathToChapterIdx.get(fullTarget.toLowerCase()) ?? 0
          if (spine[chIdx] && label) {
            spine[chIdx].title = label
            spine[chIdx].fallbackTitle = false
          }
          const children = rec.navPoint ? parseNavPoints(rec.navPoint) : undefined
          return {
            id: String(rec['@_id'] || `toc-${chIdx}-${i}`),
            label,
            href: src,
            chapterIndex: chIdx,
            ...(children && children.length > 0 ? { children } : {}),
          }
        })
      toc = parseNavPoints(ncxDoc?.ncx?.navMap?.navPoint)
    }
  }

  if (toc.length === 0 && navFullPath) {
    const navBytes = findZipEntry(files, navFullPath)
    if (navBytes) {
      const navDir = posix.dirname(navFullPath) === '.' ? '' : posix.dirname(navFullPath)
      const navHtml = decoder.decode(navBytes)
      const linkRe = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
      let m: RegExpExecArray | null
      let idxCounter = 0
      while ((m = linkRe.exec(navHtml)) !== null) {
        const href = m[1]
        const label = stripHtmlTagsToText(m[2]).replace(/\s+/g, ' ').trim()
        if (!label) continue
        const fullTarget = resolveRelativeZipPath(navDir, href)
        const chIdx = pathToChapterIdx.get(fullTarget.toLowerCase()) ?? 0
        if (spine[chIdx] && spine[chIdx].fallbackTitle) {
          spine[chIdx].title = label
          spine[chIdx].fallbackTitle = false
        }
        toc.push({
          id: `nav-${idxCounter++}`,
          label,
          href,
          chapterIndex: chIdx,
        })
      }
    }
  }

  if (toc.length === 0) {
    toc = spine.map((s) => ({
      id: `spine-${s.index}`,
      label: s.title,
      href: s.href,
      chapterIndex: s.index,
    }))
  }

  // Fallback 3: inspect first spine chapter (often `cover.xhtml` / `titlepage.xhtml`) for an embedded `<img src>` or SVG `<image href>`
  if (!coverZipPath && spine.length > 0) {
    for (const candidateSpine of spine.slice(0, 2)) {
      const chBytes = findZipEntry(files, candidateSpine.fullPath)
      if (!chBytes) continue
      const chHtml = decoder.decode(chBytes)
      const chDir = posix.dirname(candidateSpine.fullPath) === '.' ? '' : posix.dirname(candidateSpine.fullPath)
      const imgMatch =
        chHtml.match(/<img[^>]+src=["']([^"']+)["']/i) ??
        chHtml.match(/<image[^>]+(?:xlink:href|href)=["']([^"']+)["']/i)
      if (imgMatch?.[1]) {
        const candidateImg = resolveRelativeZipPath(chDir, imgMatch[1])
        if (/\.(jpe?g|png|webp|gif|svg)$/i.test(candidateImg) && findZipEntry(files, candidateImg)) {
          coverZipPath = candidateImg
          break
        }
      }
    }
  }

  const parsed: CachedEpubArchive = {
    mtimeMs: st.mtimeMs,
    files,
    opfDir,
    metadata,
    manifest,
    spine,
    toc,
    coverZipPath: coverZipPath || undefined,
  }
  if (epubCache.size >= 12) {
    const oldestKey = epubCache.keys().next().value
    if (oldestKey) epubCache.delete(oldestKey)
  }
  epubCache.set(cacheKey, parsed)
  return parsed
}

export async function inspectEpubBook(
  archiveId: string,
  absEpubPath: string,
  locale: LocaleId = 'zh-CN',
): Promise<EpubBookSummary> {
  const parsed = await loadParsedEpub(absEpubPath, locale)
  return {
    archiveId,
    title: parsed.metadata.title || translate(locale, 'host.epub.untitledBook'),
    creator: parsed.metadata.creator,
    language: parsed.metadata.language,
    publisher: parsed.metadata.publisher,
    chapterCount: parsed.spine.length,
    chapters: parsed.spine.map((s) => ({
      index: s.index,
      id: s.id,
      href: s.href,
      title: s.title,
    })),
    toc: parsed.toc,
  }
}

/**
 * Returns sanitized, self-contained HTML for one EPUB spine chapter, rewriting relative
 * asset URLs (`src`, `href`, `xlink:href`) to point cleanly to `/readingspace/raw/epub/<archiveId>/<zipPath>`.
 */
export async function readEpubChapterHtml(
  archiveId: string,
  absEpubPath: string,
  chapterIndex: number,
  rawAssetBaseUrl: string,
  locale: LocaleId = 'zh-CN',
): Promise<{
  chapterIndex: number
  chapterTitle: string
  chapterCount: number
  html: string
  plainText: string
}> {
  const parsed = await loadParsedEpub(absEpubPath, locale)
  const clamped = Math.max(0, Math.min(parsed.spine.length - 1, Math.trunc(chapterIndex)))
  const spineItem = parsed.spine[clamped]
  if (!spineItem) {
    return {
      chapterIndex: 0,
      chapterTitle: translate(locale, 'host.epub.emptyChapter'),
      chapterCount: 0,
      html: `<p>${translate(locale, 'host.epub.noChaptersHtml')}</p>`,
      plainText: '',
    }
  }

  const bytes = findZipEntry(parsed.files, spineItem.fullPath)
  const rawHtml = bytes ? new TextDecoder('utf-8').decode(bytes) : ''
  const chapterDir = posix.dirname(spineItem.fullPath) === '.' ? '' : posix.dirname(spineItem.fullPath)

  const rewriteAttrUrl = (rawUrl: string): string => {
    const trimmed = rawUrl.trim()
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('#')
    ) {
      return trimmed
    }
    const [pathPart, hashPart] = trimmed.split('#')
    const resolvedZipPath = resolveRelativeZipPath(chapterDir, pathPart)
    // Check if link points to another spine chapter
    const targetSpine = parsed.spine.find((s) => s.fullPath.toLowerCase() === resolvedZipPath.toLowerCase())
    if (targetSpine) {
      return `#rs-epub-chapter-${targetSpine.index}${hashPart ? `:${hashPart}` : ''}`
    }
    // Inline chapter images (< 6MB) as base64 data URIs so covers & illustrations render instantaneously even under `dsh-app://`!
    const assetBytes = findZipEntry(parsed.files, resolvedZipPath)
    if (assetBytes && assetBytes.byteLength > 0 && assetBytes.byteLength <= 6 * 1024 * 1024) {
      const ext = posix.extname(resolvedZipPath).replace(/^\./, '').toLowerCase()
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
        const mime = MIME_FALLBACK[ext] || 'image/jpeg'
        return `data:${mime};base64,${Buffer.from(assetBytes).toString('base64')}`
      }
    }
    const encodedSegments = resolvedZipPath.split('/').map(encodeURIComponent).join('/')
    return `${rawAssetBaseUrl.replace(/\/+$/, '')}/${encodeURIComponent(archiveId)}/${encodedSegments}`
  }

  // Strip executable scripts and global stylesheets (so EPUB `body {}` rules never pollute the host workbench!)
  const bodyInner = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? rawHtml

  const rewrittenBody = bodyInner
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/\b(src|href|xlink:href)\s*=\s*(["'])([^"']+)\2/gi, (_full, attr: string, quote: string, val: string) => {
      return `${attr}=${quote}${rewriteAttrUrl(val)}${quote}`
    })

  const finalHtml = [
    `<div class="rs-epub-chapter-root" data-chapter-index="${clamped}">`,
    rewrittenBody,
    '</div>',
  ].join('\n')

  return {
    chapterIndex: clamped,
    chapterTitle: spineItem.title,
    chapterCount: parsed.spine.length,
    html: finalHtml,
    plainText: stripHtmlTagsToText(bodyInner),
  }
}

export async function readEpubAssetBytes(
  absEpubPath: string,
  zipRelPath: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const parsed = await loadParsedEpub(absEpubPath)
  const bytes = findZipEntry(parsed.files, zipRelPath)
  if (!bytes) return null
  const ext = posix.extname(zipRelPath).replace(/^\./, '').toLowerCase()
  let contentType = MIME_FALLBACK[ext] || 'application/octet-stream'
  for (const item of parsed.manifest.values()) {
    if (item.fullPath.toLowerCase() === normalizeZipKey(zipRelPath).toLowerCase() && item.mediaType) {
      contentType = item.mediaType
      break
    }
  }
  return { bytes, contentType }
}

export async function extractEpubCoverImage(
  absEpubPath: string,
): Promise<{ bytes: Uint8Array; ext: string; contentType: string } | null> {
  const parsed = await loadParsedEpub(absEpubPath)
  if (!parsed.coverZipPath) return null
  const found = await readEpubAssetBytes(absEpubPath, parsed.coverZipPath)
  if (!found || found.bytes.byteLength < 64) return null
  const rawExt = posix.extname(parsed.coverZipPath).replace(/^\./, '').toLowerCase()
  const ext = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(rawExt)
    ? rawExt === 'jpeg'
      ? 'jpg'
      : rawExt
    : found.contentType.includes('png')
      ? 'png'
      : found.contentType.includes('webp')
        ? 'webp'
        : 'jpg'
  return {
    bytes: found.bytes,
    ext,
    contentType: found.contentType.startsWith('image/') ? found.contentType : MIME_FALLBACK[ext] || 'image/jpeg',
  }
}

export async function extractEpubPlainText(
  absEpubPath: string,
  chapterIndex?: number,
  maxChars = 120_000,
  locale: LocaleId = 'zh-CN',
): Promise<{ title: string; author?: string; text: string; chapterCount: number }> {
  const parsed = await loadParsedEpub(absEpubPath, locale)
  const decoder = new TextDecoder('utf-8')
  const targets =
    typeof chapterIndex === 'number'
      ? parsed.spine.filter((s) => s.index === chapterIndex)
      : parsed.spine

  const chunks: string[] = []
  let total = 0
  for (const s of targets) {
    const bytes = findZipEntry(parsed.files, s.fullPath)
    if (!bytes) continue
    const plain = stripHtmlTagsToText(decoder.decode(bytes))
    if (!plain) continue
    const block = `## ${s.title}\n\n${plain}`
    chunks.push(block)
    total += block.length
    if (total >= maxChars) break
  }

  return {
    title: parsed.metadata.title || 'EPUB',
    author: parsed.metadata.creator,
    text: chunks.join('\n\n').slice(0, maxChars),
    chapterCount: parsed.spine.length,
  }
}
