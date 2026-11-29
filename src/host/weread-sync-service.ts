import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type {
  WeReadArchiveMetadata,
  WeReadAuthSessionInfo,
  WeReadQrLoginState,
  WeReadRemoteBookItem,
  WeReadRemoteBookPreview,
  WeReadImportResult,
  WeReadSyncBatchResult,
  WeReadSyncJob,
  WeReadSyncJobStatus,
  WeReadSyncMode,
  WeReadSyncOptions,
  WeReadSyncStatus,
} from '../core/types.ts'
import type { ReadingSpaceVaultStore } from '../core/vault-store.ts'

const WEREAD_AUTH_REL = '.reading-space/metadata/weread-auth.json'
const WEREAD_SYNC_REL = '.reading-space/metadata/weread-sync.json'
const WEREAD_JOB_REL = '.reading-space/metadata/weread-job.json'
const MIN_SYNC_GAP = 30 * 60_000
const LOGIN_EXPIRED = '微信读书登录已过期，自动同步已暂停，请重新扫码授权。'
const LOGIN_MISSING = '微信读书登录已失效，请重新扫码授权。'
const SYNC_HOURS = { '6h': 6, '12h': 12, daily: 24 } as const
const DEFAULT_SYNC: WeReadSyncOptions = { schedule: 'off', includeShelf: false, includeDailyReading: false }

type JsonObject = Record<string, unknown>
type RenewalBudget = { used: boolean }
type WeReadSyncState = WeReadSyncStatus & { readingSecondsByDay?: Record<string, number> }
type WeReadJobRecord = WeReadSyncJob & { ownerPid: number }

class WeReadPauseError extends Error {}

function obj(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {}
}

function rows(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter((row) => row && typeof row === 'object').map(obj) : []
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function number(value: unknown): number | undefined {
  const result = typeof value === 'number' || str(value) ? Number(value) : NaN
  return Number.isFinite(result) ? result : undefined
}

function timestamp(value: unknown): number | undefined {
  const n = number(value)
  if (n !== undefined) {
    const ms = n >= 1e12 ? n : n * 1_000
    return ms > 0 && ms < 8.64e15 ? ms : undefined
  }
  const parsed = Date.parse(str(value) ?? '')
  return Number.isFinite(parsed) ? parsed : undefined
}

function percent(value: unknown): number | undefined {
  const n = number(value)
  return n === undefined ? undefined : Math.max(0, Math.min(100, Math.round(n)))
}

function needsBookProgress(bookId: string, metadata?: WeReadArchiveMetadata): boolean {
  return !bookId.startsWith('MP_WXS_') && !metadata?.progressCheckedAt
    && (metadata?.progress === undefined || metadata.readingSeconds === undefined)
}

function needsAccountAvatar(bookId: string, metadata?: WeReadArchiveMetadata): boolean {
  return bookId.startsWith('MP_WXS_') && !metadata?.avatarCheckedAt
}

function hasEmptySyncedNotes(metadata?: WeReadArchiveMetadata): boolean {
  if (metadata?.bookmarkCount !== 0 || metadata.thoughtCount !== 0 || !metadata.watermark) return false
  try {
    const [, count] = JSON.parse(metadata.watermark) as unknown[]
    return count === 0
  } catch {
    return false
  }
}

function readBookMetrics(progress: JsonObject, fallback?: Partial<WeReadRemoteBookItem>): Partial<WeReadArchiveMetadata> {
  const lastReadAt = timestamp(progress.readingBookDate ?? progress.lastReadTime ?? progress.updateTime) ?? fallback?.readUpdateTime
  const finishedAt = timestamp(progress.finishedDate ?? progress.finishTime)
  const status = number(progress.markedStatus)
  const readingSeconds = number(progress.readingTime ?? progress.readTime) ?? fallback?.readingSeconds
  const raw = percent(progress.readingProgress ?? progress.progress) ?? percent(fallback?.progress)
  const finished = status === 4 || raw === 100 || finishedAt !== undefined || fallback?.finishReading === true
  const percentRead = finished ? 100 : raw
  const readingStatus = finished ? 'finished'
    : (raw ?? 0) > 0 || (readingSeconds ?? 0) > 0 || status === 2 ? 'reading'
      : raw === 0 ? 'unread' : undefined
  return {
    ...(percentRead !== undefined ? { progress: percentRead } : {}),
    ...(readingStatus ? { readingStatus } : {}),
    ...(readingSeconds !== undefined && readingSeconds >= 0 ? { readingSeconds } : {}),
    ...(lastReadAt ? { lastReadAt } : {}),
    ...(finishedAt ? { finishedAt } : {}),
  }
}

function syncWatermark(book: Partial<WeReadRemoteBookItem>): string | undefined {
  if (book.readUpdateTime === undefined && book.progress === undefined && book.noteCount !== 0) return undefined
  return JSON.stringify([book.readUpdateTime, book.noteCount, book.progress, book.finishReading])
}

function nextSyncTime(schedule: WeReadSyncOptions['schedule'], now: number): number | undefined {
  if (schedule === 'off' || schedule === 'startup') return undefined
  const jitter = (5 + Math.random() * 10) * 60_000 * (Math.random() < 0.5 ? -1 : 1)
  return now + SYNC_HOURS[schedule] * 3_600_000 + jitter
}

function isSyncOwnerAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function checkAccess(status: number, body: JsonObject, retryAfter: string | null): void {
  const message = String(body.errmsg ?? body.errMsg ?? body.message ?? '')
  if (status === 403 || status === 429 || retryAfter || /风控|频繁|rate limit|too many|captcha/i.test(message)) {
    throw new WeReadPauseError(`微信读书限制了请求（HTTP ${status}），自动同步已暂停，请重新扫码或稍后再试。`)
  }
}

function parseBookRow(row: JsonObject): WeReadRemoteBookItem | undefined {
  const book = obj(row.bookInfo ?? row.book ?? row)
  const id = row.bookId ?? book.bookId
  const bookId = typeof id === 'number' ? String(id) : str(id)
  if (!bookId) return undefined
  const kind = bookId.startsWith('MP_WXS_') ? 'article' : 'book'
  const article = findArticle(row.refMpInfos ?? book.refMpInfos, bookId)
  const title = str(article.title ?? article.articleTitle ?? book.title)
  if (!title) return undefined
  const bookmarkCount = Math.max(0, number(row.bookmarkCount ?? row.noteCount) ?? 0)
  const reviewCount = Math.max(0, number(row.reviewCount) ?? 0)
  const progress = obj(row.readingProgress ?? row.bookProgress ?? book.readingProgress)
  const finished = row.finishReading ?? book.finishReading
  return {
    bookId, kind, title,
    author: str(article.author ?? article.mpName ?? book.author),
    cover: str(article.cover ?? article.avatar ?? book.cover),
    category: str(book.categoryTitle ?? book.category ?? rows(book.categories)[0]?.title),
    noteCount: bookmarkCount + reviewCount,
    reviewCount,
    bookmarkCount,
    readUpdateTime: timestamp(row.sort ?? row.updateTime ?? row.lastReadingTime ?? progress.updateTime),
    progress: percent(progress.readingProgress ?? progress.progress ?? row.readingProgress ?? book.readingProgress),
    readingSeconds: number(progress.readingTime ?? progress.readTime ?? row.readingTime),
    finishReading: finished === 1 || finished === true || number(progress.markedStatus ?? row.markedStatus) === 4,
  }
}

function findArticle(value: unknown, bookId: string): JsonObject {
  if (Array.isArray(value)) {
    const entries = rows(value)
    return entries.find((row) => row.bookId === bookId || row.id === bookId) ?? (entries.length === 1 ? entries[0] : {})
  }
  const map = obj(value)
  return obj(map[bookId] ?? (map.title || map.articleTitle ? map : undefined))
}

function readDaySeconds(value: unknown): Record<string, number> {
  const datedRows = Array.isArray(value)
    ? rows(value).map((row) => [String(row.date ?? row.day ?? ''), row.readingTime ?? row.readTime ?? row.seconds] as const)
    : Object.entries(obj(value))
  const values: Record<string, number> = {}
  for (const [date, seconds] of datedRows) {
    const n = number(seconds)
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && n !== undefined && n >= 0 && n <= 86_400) values[date] = n
  }
  return values
}

const WEREAD_WEB_ORIGIN = 'https://weread.qq.com'
const WEREAD_API_ORIGIN = 'https://i.weread.qq.com'

const DEFAULT_WEREAD_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'

interface PersistedWeReadAuth {
  cookies: Record<string, string>
  vid?: string
  userName?: string
  avatar?: string
  updatedAt: number
}

// ── Self-Contained ISO/IEC 18004 QR Code (Byte Mode, ECC-L, Version 1..6) SVG Encoder ──

const QR_VERSION_L_SPECS: ReadonlyArray<{
  version: number
  size: number
  totalDataCodewords: number
  ecCodewordsPerBlock: number
  numBlocks: number
  alignmentCenters: number[]
}> = [
  { version: 1, size: 21, totalDataCodewords: 19, ecCodewordsPerBlock: 7, numBlocks: 1, alignmentCenters: [] },
  { version: 2, size: 25, totalDataCodewords: 34, ecCodewordsPerBlock: 10, numBlocks: 1, alignmentCenters: [6, 18] },
  { version: 3, size: 29, totalDataCodewords: 55, ecCodewordsPerBlock: 15, numBlocks: 1, alignmentCenters: [6, 22] },
  { version: 4, size: 33, totalDataCodewords: 80, ecCodewordsPerBlock: 20, numBlocks: 1, alignmentCenters: [6, 26] },
  { version: 5, size: 37, totalDataCodewords: 108, ecCodewordsPerBlock: 26, numBlocks: 1, alignmentCenters: [6, 30] },
  { version: 6, size: 41, totalDataCodewords: 136, ecCodewordsPerBlock: 18, numBlocks: 2, alignmentCenters: [6, 34] },
]

function gfMul(a: number, b: number): number {
  let p = 0
  let x = a & 0xff
  let y = b & 0xff
  for (let i = 0; i < 8; i++) {
    if (y & 1) p ^= x
    const hi = x & 0x80
    x = (x << 1) & 0xff
    if (hi) x ^= 0x1d
    y >>= 1
  }
  return p
}

function buildRsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  let root = 1
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1)
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], root)
    }
    poly = next
    root = gfMul(root, 2)
  }
  return poly
}

function computeRsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = buildRsGeneratorPoly(ecLen)
  const rem = new Uint8Array(ecLen)
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0]
    rem.copyWithin(0, 1)
    rem[ecLen - 1] = 0
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor)
      }
    }
  }
  return rem
}

function computeQrFormatBits(eccBits: number, maskPattern: number): number {
  const data = ((eccBits & 0x3) << 3) | (maskPattern & 0x7)
  let rem = data << 10
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >> bit) & 1) {
      rem ^= 0x537 << (bit - 10)
    }
  }
  return (((data << 10) | rem) ^ 0x5412) & 0x7fff
}

export function encodeQrSvgDataUrl(text: string): string {
  const bytes = Buffer.from(text, 'utf8')
  const spec = QR_VERSION_L_SPECS.find((s) => bytes.length + 2 <= s.totalDataCodewords)
  if (!spec) {
    throw new Error(`QR payload too long (${bytes.length} bytes)`)
  }

  // 1. Build bit stream: Mode 0100 (Byte) + 8-bit length + bytes + terminator + pad 0xEC/0x11
  const bits: number[] = []
  const pushBits = (val: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((val >> i) & 1)
    }
  }
  pushBits(0b0100, 4)
  pushBits(bytes.length, 8)
  for (const b of bytes) pushBits(b, 8)

  const maxDataBits = spec.totalDataCodewords * 8
  const termLen = Math.min(4, maxDataBits - bits.length)
  for (let i = 0; i < termLen; i++) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const dataCodewords = new Uint8Array(spec.totalDataCodewords)
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b]
    dataCodewords[i] = byte
  }
  const padBytes = [0xec, 0x11]
  for (let i = bits.length / 8, p = 0; i < spec.totalDataCodewords; i++, p++) {
    dataCodewords[i] = padBytes[p % 2]
  }

  // 2. Split blocks, compute Reed-Solomon EC, and interleave if numBlocks > 1
  const blockDataLen = Math.floor(spec.totalDataCodewords / spec.numBlocks)
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  for (let b = 0; b < spec.numBlocks; b++) {
    const slice = dataCodewords.slice(b * blockDataLen, (b + 1) * blockDataLen)
    dataBlocks.push(slice)
    ecBlocks.push(computeRsRemainder(slice, spec.ecCodewordsPerBlock))
  }

  const finalCodewords: number[] = []
  for (let i = 0; i < blockDataLen; i++) {
    for (let b = 0; b < spec.numBlocks; b++) finalCodewords.push(dataBlocks[b][i])
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i++) {
    for (let b = 0; b < spec.numBlocks; b++) finalCodewords.push(ecBlocks[b][i])
  }

  const allBits: number[] = []
  for (const cw of finalCodewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1)
  }
  const remainderBits = spec.version >= 2 ? 7 : 0
  for (let i = 0; i < remainderBits; i++) allBits.push(0)

  // 3. Allocate matrix & reserve function patterns
  const N = spec.size
  const modules: boolean[][] = Array.from({ length: N }, () => Array<boolean>(N).fill(false))
  const isFunc: boolean[][] = Array.from({ length: N }, () => Array<boolean>(N).fill(false))

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= N || c < 0 || c >= N) return
    modules[r][c] = dark
    isFunc[r][c] = true
  }

  const placeFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr
        const c = leftC + dc
        if (r < 0 || r >= N || c < 0 || c >= N) continue
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
        setFunc(r, c, inOuter && (onRing || inCore))
      }
    }
  }

  placeFinder(0, 0)
  placeFinder(0, N - 7)
  placeFinder(N - 7, 0)

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    setFunc(6, i, i % 2 === 0)
    setFunc(i, 6, i % 2 === 0)
  }

  // Alignment patterns
  const centers = spec.alignmentCenters
  for (const cr of centers) {
    for (const cc of centers) {
      if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= N - 8) || (cr >= N - 8 && cc <= 8)) continue
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          setFunc(cr + dr, cc + dc, dark)
        }
      }
    }
  }

  // Reserve Format Info slots + Dark Module
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false)
    if (!isFunc[i][8]) setFunc(i, 8, false)
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunc[8][N - 1 - i]) setFunc(8, N - 1 - i, false)
    if (!isFunc[N - 1 - i][8]) setFunc(N - 1 - i, 8, false)
  }
  setFunc(N - 8, 8, true)

  // 4. Zigzag data module placement + Mask 0 (`(r + c) % 2 === 0`)
  let bitIdx = 0
  let upward = true
  for (let rightCol = N - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5
    for (let step = 0; step < N; step++) {
      const r = upward ? N - 1 - step : step
      for (let dc = 0; dc <= 1; dc++) {
        const c = rightCol - dc
        if (isFunc[r][c]) continue
        const bit = bitIdx < allBits.length ? allBits[bitIdx++] === 1 : false
        const mask = (r + c) % 2 === 0
        modules[r][c] = bit !== mask
      }
    }
    upward = !upward
  }

  // 5. Write Format Information (ECC Level L = 0b01, Mask = 0)
  const fmt = computeQrFormatBits(0b01, 0)
  const getFmtBit = (i: number) => ((fmt >> i) & 1) === 1

  // Copy 1: Top-left (MSB b14..b0)
  const tlCoords: Array<[number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ]
  for (let idx = 0; idx < 15; idx++) {
    const [r, c] = tlCoords[idx]
    modules[r][c] = getFmtBit(14 - idx)
  }

  // Copy 2: Bottom-left vertical (b14..b8) + Top-right horizontal (b7..b0)
  for (let idx = 0; idx < 7; idx++) {
    modules[N - 1 - idx][8] = getFmtBit(14 - idx)
  }
  for (let idx = 0; idx < 8; idx++) {
    modules[8][N - 8 + idx] = getFmtBit(7 - idx)
  }

  // 6. Render compact crisp SVG with 4-module quiet zone
  const margin = 4
  const viewSize = N + margin * 2
  const paths: string[] = []
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (modules[r][c]) {
        paths.push(`M${c + margin},${r + margin}h1v1h-1z`)
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges"><rect width="${viewSize}" height="${viewSize}" fill="#ffffff"/><path d="${paths.join('')}" fill="#111827"/></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

function parseSetCookieHeaders(res: Response): Record<string, string> {
  const out: Record<string, string> = {}
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie
  const rawList =
    typeof getSetCookie === 'function'
      ? getSetCookie.call(res.headers)
      : (res.headers.get('set-cookie') || '').split(/,(?=\s*[A-Za-z0-9_-]+=)/)

  for (const raw of rawList) {
    const firstPair = String(raw || '').split(';')[0]?.trim()
    if (!firstPair) continue
    const eqIdx = firstPair.indexOf('=')
    if (eqIdx <= 0) continue
    const k = firstPair.slice(0, eqIdx).trim()
    const v = firstPair.slice(eqIdx + 1).trim()
    if (k && v) out[k] = v
  }
  return out
}

export function parseRawCookieString(rawCookie: string): Record<string, string> {
  const out: Record<string, string> = {}
  const clean = rawCookie.replace(/^cookie:\s*/i, '').trim()
  for (const part of clean.split(';')) {
    const p = part.trim()
    if (!p) continue
    const eq = p.indexOf('=')
    if (eq <= 0) continue
    const k = p.slice(0, eq).trim()
    const v = p.slice(eq + 1).trim()
    if (k && v) out[k] = v
  }
  return out
}

function serializeCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([k, v]) => k && v)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
}

export class WeReadSyncService {
  private syncStateWrite = Promise.resolve()
  private pendingSessions = new Map<
    string,
    {
      uid: string
      qrUrl: string
      qrSvgDataUrl: string
      createdAt: number
      webCookies: Record<string, string>
    }
  >()

  private resolveAuthFilePath(standaloneLibraryPath: string): string {
    return join(standaloneLibraryPath, WEREAD_AUTH_REL)
  }

  private async loadAuth(standaloneLibraryPath: string): Promise<PersistedWeReadAuth | null> {
    const file = this.resolveAuthFilePath(standaloneLibraryPath)
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as PersistedWeReadAuth
      return parsed?.cookies?.wr_vid && parsed.cookies.wr_skey ? parsed : null
    } catch {
      return null
    }
  }

  private async saveAuth(standaloneLibraryPath: string, auth: PersistedWeReadAuth): Promise<void> {
    if (existsSync(join(standaloneLibraryPath, '.obsidian'))) {
      throw new Error('外部 Obsidian 库保护模式：微信读书授权仅保存在 DSH 独立空间内')
    }
    const file = this.resolveAuthFilePath(standaloneLibraryPath)
    await mkdir(dirname(file), { recursive: true })
    const tmp = `${file}.tmp.${randomUUID()}`
    await writeFile(tmp, JSON.stringify(auth, null, 2), { encoding: 'utf8', mode: 0o600 })
    await rename(tmp, file)
    await chmod(file, 0o600).catch(() => {})
  }

  async getSessionStatus(standaloneLibraryPath: string): Promise<WeReadAuthSessionInfo> {
    const auth = await this.loadAuth(standaloneLibraryPath)
    if (!auth || (!auth.cookies.wr_skey || !auth.cookies.wr_vid)) {
      return { loggedIn: false }
    }
    return {
      loggedIn: true,
      vid: auth.vid || auth.cookies.wr_vid,
      userName: auth.userName || decodeURIComponent(auth.cookies.wr_name || '') || '微信读书用户',
      avatar: auth.avatar || decodeURIComponent(auth.cookies.wr_avatar || '') || undefined,
      updatedAt: auth.updatedAt,
    }
  }

  async logout(standaloneLibraryPath: string): Promise<{ loggedOut: true }> {
    this.pendingSessions.clear()
    if (!existsSync(join(standaloneLibraryPath, '.obsidian'))) {
      const file = this.resolveAuthFilePath(standaloneLibraryPath)
      if (existsSync(file)) {
        await rm(file, { force: true })
      }
    }
    return { loggedOut: true }
  }

  async saveManualCookie(
    standaloneLibraryPath: string,
    rawCookie: string,
  ): Promise<WeReadAuthSessionInfo> {
    const cookies = parseRawCookieString(rawCookie)
    if (!cookies.wr_skey || !cookies.wr_vid) {
      throw new Error('未在输入中检测到有效的微信读书登录凭据（需包含 wr_vid 与 wr_skey）')
    }
    const auth: PersistedWeReadAuth = {
      cookies,
      vid: cookies.wr_vid,
      userName: decodeURIComponent(cookies.wr_name || '') || '微信读书用户',
      avatar: decodeURIComponent(cookies.wr_avatar || '') || undefined,
      updatedAt: Date.now(),
    }
    await this.saveAuth(standaloneLibraryPath, auth)
    await this.clearSyncPause(standaloneLibraryPath)
    return this.getSessionStatus(standaloneLibraryPath)
  }

  async startQrLogin(): Promise<WeReadQrLoginState> {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 12_000)
    try {
      let webCookies: Record<string, string> = {}
      try {
        const homeRes = await fetch(WEREAD_WEB_ORIGIN, {
          headers: { 'user-agent': DEFAULT_WEREAD_UA },
          signal: ctrl.signal,
        })
        webCookies = parseSetCookieHeaders(homeRes)
      } catch {
        // Ignore initial warm-up failure
      }

      const uidRes = await fetch(`${WEREAD_WEB_ORIGIN}/web/login/getuid`, {
        method: 'POST',
        headers: {
          'user-agent': DEFAULT_WEREAD_UA,
          'content-type': 'application/json;charset=UTF-8',
          origin: WEREAD_WEB_ORIGIN,
          referer: `${WEREAD_WEB_ORIGIN}/`,
          ...(Object.keys(webCookies).length > 0 ? { cookie: serializeCookieHeader(webCookies) } : {}),
        },
        body: JSON.stringify({}),
        signal: ctrl.signal,
      })
      webCookies = { ...webCookies, ...parseSetCookieHeaders(uidRes) }
      if (!uidRes.ok) {
        throw new Error(`获取微信读书登录码失败 (HTTP ${uidRes.status})`)
      }
      const data = (await uidRes.json()) as { uid?: string }
      const uid = String(data?.uid || '').trim()
      if (!uid) {
        throw new Error('微信读书未返回有效的扫码会话 UID，可使用下方浏览器 Cookie 授权方式登录')
      }

      const qrUrl = `${WEREAD_WEB_ORIGIN}/web/confirm?pf=2&uid=${encodeURIComponent(uid)}`
      const qrSvgDataUrl = encodeQrSvgDataUrl(qrUrl)

      // Prune expired pending sessions
      const now = Date.now()
      for (const [k, s] of this.pendingSessions.entries()) {
        if (now - s.createdAt > 5 * 60_000) this.pendingSessions.delete(k)
      }
      this.pendingSessions.set(uid, {
        uid,
        qrUrl,
        qrSvgDataUrl,
        createdAt: now,
        webCookies,
      })

      return {
        uid,
        qrUrl,
        qrSvgDataUrl,
        status: 'waiting',
        message: '请使用手机微信扫描二维码，并在手机上点击确认登录微信读书',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  async pollQrLogin(
    standaloneLibraryPath: string,
    uid: string,
  ): Promise<WeReadQrLoginState> {
    const cleanUid = uid.trim()
    const pending = this.pendingSessions.get(cleanUid)
    const qrUrl = pending?.qrUrl || `${WEREAD_WEB_ORIGIN}/web/confirm?pf=2&uid=${encodeURIComponent(cleanUid)}`
    const qrSvgDataUrl = pending?.qrSvgDataUrl || encodeQrSvgDataUrl(qrUrl)

    if (!pending || Date.now() - pending.createdAt > 3 * 60_000) {
      this.pendingSessions.delete(cleanUid)
      return {
        uid: cleanUid,
        qrUrl,
        qrSvgDataUrl,
        status: 'expired',
        message: '二维码已过期，请点击「刷新二维码」重新生成',
      }
    }

    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 8_000)
    try {
      const infoRes = await fetch(`${WEREAD_WEB_ORIGIN}/web/login/getinfo`, {
        method: 'POST',
        headers: {
          'user-agent': DEFAULT_WEREAD_UA,
          'content-type': 'application/json;charset=UTF-8',
          origin: WEREAD_WEB_ORIGIN,
          referer: `${WEREAD_WEB_ORIGIN}/`,
          ...(pending?.webCookies && Object.keys(pending.webCookies).length > 0
            ? { cookie: serializeCookieHeader(pending.webCookies) }
            : {}),
        },
        body: JSON.stringify({ uid: cleanUid }),
        signal: ctrl.signal,
      })
      const extraCookies = parseSetCookieHeaders(infoRes)
      if (pending) {
        pending.webCookies = { ...pending.webCookies, ...extraCookies }
      }

      const info = obj(await infoRes.json().catch(() => null))
      checkAccess(infoRes.status, info, infoRes.headers.get('retry-after'))
      if (!infoRes.ok) return { uid: cleanUid, qrUrl, qrSvgDataUrl, status: 'error', message: `扫码验证失败（HTTP ${infoRes.status}），请稍后重新生成二维码` }
      const redirectUri = String(info.redirect_uri || '')
      const code = String(info.code || '')
      const vid = info.vid !== undefined ? String(info.vid) : ''
      const skey = typeof info.skey === 'string' ? info.skey : typeof info.accessToken === 'string' ? info.accessToken : ''
      const rt = typeof info.rt === 'string' ? info.rt : typeof info.refreshToken === 'string' ? info.refreshToken : ''

      if (info.errcode === -2010 || info.expired === true || info.status === 4) {
        this.pendingSessions.delete(cleanUid)
        return {
          uid: cleanUid,
          qrUrl,
          qrSvgDataUrl,
          status: 'expired',
          message: '二维码已过期，请点击刷新重新扫码',
        }
      }

      // Confirm flow A: `code` or `vid + skey` returned or `weblogin` exchange required
      let mergedCookies: Record<string, string> = {
        ...(pending?.webCookies ?? {}),
        ...extraCookies,
      }

      if (code || redirectUri || (vid && skey)) {
        if (code || (info.pf !== undefined && !skey)) {
          try {
            const loginRes = await fetch(`${WEREAD_WEB_ORIGIN}/web/login/weblogin`, {
              method: 'POST',
              headers: {
                'user-agent': DEFAULT_WEREAD_UA,
                'content-type': 'application/json;charset=UTF-8',
                origin: WEREAD_WEB_ORIGIN,
                referer: `${WEREAD_WEB_ORIGIN}/`,
                cookie: serializeCookieHeader(mergedCookies),
              },
              body: JSON.stringify({
                uid: cleanUid,
                code: code || undefined,
                pf: info.pf ?? 2,
                redirect_uri: redirectUri || undefined,
              }),
              signal: ctrl.signal,
            })
            mergedCookies = { ...mergedCookies, ...parseSetCookieHeaders(loginRes) }
            const loginJson = obj(await loginRes.json().catch(() => ({})))
            checkAccess(loginRes.status, loginJson, loginRes.headers.get('retry-after'))
            if (loginJson.vid) mergedCookies.wr_vid = String(loginJson.vid)
            if (typeof loginJson.accessToken === 'string' && loginJson.accessToken) {
              mergedCookies.wr_skey = loginJson.accessToken
            }
            if (typeof loginJson.refreshToken === 'string' && loginJson.refreshToken) {
              mergedCookies.wr_rt = loginJson.refreshToken
            }
          } catch (error) {
            if (error instanceof WeReadPauseError) throw error
          }
        }

        if (vid) mergedCookies.wr_vid = vid
        if (skey) mergedCookies.wr_skey = skey
        if (rt) mergedCookies.wr_rt = rt
        if (typeof info.name === 'string' && info.name) mergedCookies.wr_name = info.name
        if (typeof info.avatar === 'string' && info.avatar) mergedCookies.wr_avatar = info.avatar

        if (mergedCookies.wr_vid && mergedCookies.wr_skey) {
          this.pendingSessions.delete(cleanUid)
          await this.saveAuth(standaloneLibraryPath, {
            cookies: mergedCookies,
            vid: mergedCookies.wr_vid,
            userName:
              (typeof info.name === 'string' && info.name) ||
              decodeURIComponent(mergedCookies.wr_name || '') ||
              `微信读书用户 (${mergedCookies.wr_vid})`,
            avatar:
              (typeof info.avatar === 'string' && info.avatar) ||
              decodeURIComponent(mergedCookies.wr_avatar || '') ||
              undefined,
            updatedAt: Date.now(),
          })
          await this.clearSyncPause(standaloneLibraryPath)
          const session = await this.getSessionStatus(standaloneLibraryPath)
          return {
            uid: cleanUid,
            qrUrl,
            qrSvgDataUrl,
            status: 'confirmed',
            message: '微信读书扫码授权成功！正在加载您的笔记书架…',
            session,
          }
        }
      }

      if (info.scanStatus === 1 || info.status === 1 || info.scanned === true) {
        return {
          uid: cleanUid,
          qrUrl,
          qrSvgDataUrl,
          status: 'scanned',
          message: '已扫码，请在手机微信上点击「确认登录」',
        }
      }

      return {
        uid: cleanUid,
        qrUrl,
        qrSvgDataUrl,
        status: 'waiting',
        message: '等待手机微信扫码确认…',
      }
    } catch (err) {
      if (err instanceof WeReadPauseError) {
        this.pendingSessions.delete(cleanUid)
        return { uid: cleanUid, qrUrl, qrSvgDataUrl, status: 'error', message: err.message }
      }
      return {
        uid: cleanUid,
        qrUrl,
        qrSvgDataUrl,
        status: 'waiting',
        message: err instanceof Error ? `正在等待扫码 (${err.message.slice(0, 24)})` : '等待扫码…',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private async renewSession(libraryPath: string, auth: PersistedWeReadAuth): Promise<boolean> {
    const response = await fetch(`${WEREAD_WEB_ORIGIN}/web/login/renewal`, {
      method: 'POST',
      headers: {
        'user-agent': DEFAULT_WEREAD_UA,
        'content-type': 'application/json;charset=UTF-8',
        origin: WEREAD_WEB_ORIGIN,
        referer: `${WEREAD_WEB_ORIGIN}/`,
        cookie: serializeCookieHeader(auth.cookies),
      },
      body: JSON.stringify({ rq: '%2Fweb%2Fbook%2Fread' }),
      signal: AbortSignal.timeout(12_000),
      redirect: 'error',
    })
    const data = obj(await response.json().catch(() => ({})))
    checkAccess(response.status, data, response.headers.get('retry-after'))
    if (!response.ok) return false
    const cookies = { ...auth.cookies, ...parseSetCookieHeaders(response) }
    if (typeof data.accessToken === 'string' && data.accessToken) cookies.wr_skey = data.accessToken
    const currentAuth = await this.loadAuth(libraryPath)
    if (!currentAuth) return false
    if (currentAuth.cookies.wr_skey !== auth.cookies.wr_skey) return true
    if (!cookies.wr_skey || cookies.wr_skey === auth.cookies.wr_skey) return false
    await this.saveAuth(libraryPath, { ...auth, cookies, updatedAt: Date.now() })
    return true
  }

  private async requestWeReadJson(
    libraryPath: string,
    url: string,
    options: { body?: unknown; optional?: boolean; budget?: RenewalBudget } = {},
  ): Promise<JsonObject> {
    const auth = await this.loadAuth(libraryPath)
    if (!auth) throw new WeReadPauseError(LOGIN_MISSING)

    const route = new URL(url).pathname
    const response = await fetch(url, {
      method: options.body === undefined ? 'GET' : 'POST',
      headers: {
        'user-agent': DEFAULT_WEREAD_UA,
        accept: 'application/json, text/plain, */*',
        origin: WEREAD_WEB_ORIGIN,
        referer: `${WEREAD_WEB_ORIGIN}/`,
        cookie: serializeCookieHeader(auth.cookies),
        ...(options.body !== undefined ? { 'content-type': 'application/json;charset=UTF-8' } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(14_000),
      redirect: 'error',
    }).catch((error: unknown) => {
      const reason = error instanceof Error && error.name === 'TimeoutError' ? '请求超时' : '网络请求失败'
      throw new Error(`微信读书 ${route} ${reason}`)
    })
    const raw = await response.json().catch(() => undefined)
    const json = obj(raw)
    try {
      checkAccess(response.status, json, response.headers.get('retry-after'))
    } catch (error) {
      if (error instanceof WeReadPauseError) await this.pause(libraryPath, error.message)
      throw error
    }
    const code = number(json.errcode ?? json.errCode)
    if (code === -2012 || response.status === 401) {
      const budget = options.budget ?? { used: false }
      if (!budget.used) {
        budget.used = true
        try {
          if (await this.renewSession(libraryPath, auth)) return this.requestWeReadJson(libraryPath, url, { ...options, budget })
        } catch (error) {
          if (error instanceof WeReadPauseError) await this.pause(libraryPath, error.message)
          throw error
        }
      }
      await this.pause(libraryPath, LOGIN_EXPIRED)
      throw new WeReadPauseError(LOGIN_EXPIRED)
    }
    if (options.optional && (response.status === 404 || response.status === 405)) return {}
    if (!response.ok || (code !== undefined && code !== 0) || !raw || typeof raw !== 'object') {
      throw new Error(`微信读书 ${route} 接口暂不可用（${code || response.status}）`)
    }
    return json
  }

  async fetchNotebooks(
    store: ReadingSpaceVaultStore,
    options: { full?: boolean; budget?: RenewalBudget } = {},
  ): Promise<WeReadRemoteBookItem[]> {
    const path = store.getLibraryPath()
    const budget = options.budget ?? { used: false }
    const settings = await this.readSyncState(path)
    if (settings.pauseReason) throw new WeReadPauseError(settings.pauseReason)
    const json = await this.requestWeReadJson(path, `${WEREAD_API_ORIGIN}/user/notebooks`, { budget })
    if (!Array.isArray(json.books)) throw new Error('微信读书未返回完整的笔记书架')
    const books = new Map<string, WeReadRemoteBookItem>()
    for (const row of rows(json.books)) {
      const book = parseBookRow({ ...row, refMpInfos: row.refMpInfos ?? json.refMpInfos })
      if (book) books.set(book.bookId, book)
    }
    if (options.full || settings.includeShelf) {
      const auth = await this.loadAuth(path)
      const vid = auth?.vid ?? auth?.cookies.wr_vid ?? ''
      const shelf = await this.requestWeReadJson(path, `${WEREAD_WEB_ORIGIN}/web/shelf/sync?userVid=${encodeURIComponent(vid)}`, { optional: !options.full, budget })
      if (options.full && !Array.isArray(shelf.books)) throw new Error('微信读书未返回完整的个人书架')
      const progressById = new Map(rows(shelf.bookProgress).map((progress) => [String(progress.bookId), progress]))
      for (const row of [...rows(shelf.books), ...rows(shelf.updated)]) {
        const id = row.bookId ?? obj(row.bookInfo ?? row.book).bookId
        const book = parseBookRow({ ...row, bookProgress: progressById.get(String(id)), refMpInfos: row.refMpInfos ?? shelf.refMpInfos })
        if (!book) continue
        const notebook = books.get(book.bookId)
        if (notebook) {
          notebook.progress ??= book.progress
          notebook.readingSeconds ??= book.readingSeconds
          notebook.finishReading ||= book.finishReading
          notebook.category ??= book.category
          if (book.readUpdateTime && book.readUpdateTime > (notebook.readUpdateTime ?? 0)) notebook.readUpdateTime = book.readUpdateTime
        } else {
          books.set(book.bookId, book)
        }
      }
    }
    const existing = new Map((await store.listArchives()).filter((a) => a.sourceUrl?.startsWith('weread://book-id/'))
      .map((a) => [a.sourceUrl, a]))
    for (const book of books.values()) {
      const archive = existing.get(`weread://book-id/${encodeURIComponent(book.bookId)}`)
      const watermark = syncWatermark(book)
      book.syncStatus = !archive ? 'new'
        : watermark !== undefined && archive.wereadMeta?.watermark === watermark
          && !needsBookProgress(book.bookId, archive.wereadMeta)
          && !needsAccountAvatar(book.bookId, archive.wereadMeta) ? 'current' : 'updated'
    }
    return [...books.values()].sort((a, b) => (b.readUpdateTime ?? 0) - (a.readUpdateTime ?? 0))
  }

  private async fetchBookProgress(libraryPath: string, bookId: string, budget: RenewalBudget): Promise<JsonObject> {
    const response = await this.requestWeReadJson(
      libraryPath,
      `${WEREAD_WEB_ORIGIN}/web/book/getProgress?bookId=${encodeURIComponent(bookId)}`,
      { optional: true, budget },
    )
    return { ...response, ...obj(response.book) }
  }

  private async fetchAccountAvatar(libraryPath: string, bookId: string, budget: RenewalBudget): Promise<string | null> {
    const response = await this.requestWeReadJson(
      libraryPath, `${WEREAD_WEB_ORIGIN}/web/mp/cover?bookId=${encodeURIComponent(bookId)}`,
      { optional: true, budget },
    )
    return str(obj(response.coverBoxInfo ?? obj(response.data).coverBoxInfo).mp_avatar) ?? null
  }

  private async fetchBookReviews(libraryPath: string, encodedBookId: string, budget: RenewalBudget, full: boolean): Promise<JsonObject> {
    const url = `${WEREAD_API_ORIGIN}/review/list?bookId=${encodedBookId}&listType=11&mine=1&synckey=0`
    const first = await this.requestWeReadJson(libraryPath, url, { optional: !full, budget })
    if (!full) return first

    const reviews: JsonObject[] = []
    const reviewIds = new Set<string>()
    const cursors = new Set<number>()
    let page = first
    for (;;) {
      const raw = page.reviews ?? page.updated
      if (!Array.isArray(raw)) throw new Error('微信读书未返回完整的想法列表，已保留本地记录')
      const pageRows = rows(raw)
      for (const review of pageRows) {
        const id = String(review.reviewId ?? obj(review.review).reviewId ?? '')
        if (id && reviewIds.has(id)) continue
        if (id) reviewIds.add(id)
        reviews.push(review)
      }
      if (!(page.hasMore === true || number(page.hasMore) === 1)) {
        if ((number(first.totalCount) ?? 0) > reviews.length) {
          throw new Error('微信读书想法数量不完整，已保留本地记录')
        }
        return { reviews }
      }
      const last = pageRows.at(-1)
      const cursor = number(page.maxIdx ?? last?.reviewIdx ?? obj(last?.review).reviewIdx)
      if (cursor === undefined || cursors.has(cursor) || cursors.size >= 30) {
        throw new Error('微信读书想法分页未读完，已保留本地记录')
      }
      cursors.add(cursor)
      await wait(1200)
      page = await this.requestWeReadJson(libraryPath, `${url}&maxIdx=${cursor}&count=20`, { budget })
    }
  }

  async fetchBookPreview(
    libraryPath: string,
    bookId: string,
    fallbackMeta?: Partial<WeReadRemoteBookItem>,
    budget: RenewalBudget = { used: false },
    full = false,
  ): Promise<WeReadRemoteBookPreview> {
    const cleanId = bookId.trim()
    if (!/^[\w-]{1,128}$/.test(cleanId)) throw new Error('微信读书书籍编号无效')
    const state = await this.readSyncState(libraryPath)
    if (state.pauseReason) throw new WeReadPauseError(state.pauseReason)
    const encoded = encodeURIComponent(cleanId)
    const kind = cleanId.startsWith('MP_WXS_') ? 'article' : 'book'
    // The book-information route returns a session error for some official-account IDs.
    // Their article metadata comes from the notebook and bookmark responses.
    const info = kind === 'book' ? await this.requestWeReadJson(
      libraryPath, `${WEREAD_WEB_ORIGIN}/web/book/readInfo?bookId=${encoded}`, { optional: true, budget },
    ) : {}
    const hasNotes = full || fallbackMeta?.noteCount !== 0
    const bmJson = hasNotes ? await this.requestWeReadJson(
      libraryPath, `${WEREAD_API_ORIGIN}/book/bookmarklist?bookId=${encoded}`, { budget },
    ) : {}
    if (full && (!Array.isArray(bmJson.updated ?? bmJson.bookmarks) || bmJson.hasMore === true || number(bmJson.hasMore) === 1)) {
      throw new Error('微信读书未返回完整的划线列表，已保留本地记录')
    }
    const rvJson = hasNotes ? await this.fetchBookReviews(libraryPath, encoded, budget, full) : {}
    const chJson = kind === 'book' && rows(bmJson.updated).length > 0 && !rows(bmJson.chapters).length
      ? await this.requestWeReadJson(libraryPath, `${WEREAD_API_ORIGIN}/book/chapterInfos`, {
        budget, optional: true, body: { bookIds: [cleanId], synckeys: [0], teenmode: 0 },
      })
      : {}
    const bookMeta = { ...obj(info.bookInfo ?? info.book), ...obj(bmJson.book) }
    const liveProgress = kind === 'book' ? await this.fetchBookProgress(libraryPath, cleanId, budget) : {}
    const progressInfo: JsonObject = {
      ...info,
      ...obj(info.readInfo ?? info.bookReadInfo ?? info.readingStat),
      ...obj(info.bookProgress ?? info.readProgress),
      ...liveProgress,
      ...(liveProgress.progress !== undefined ? { readingProgress: liveProgress.progress } : {}),
    }
    const article = findArticle(bmJson.refMpInfos ?? info.refMpInfos ?? bookMeta.refMpInfos, cleanId)
    const title = str(article.title ?? article.articleTitle ?? bookMeta.title) ?? fallbackMeta?.title ?? '微信读书书籍'
    const author = str(article.author ?? article.mpName ?? bookMeta.author) ?? fallbackMeta?.author
    const cover = str(article.cover ?? article.avatar ?? bookMeta.cover) ?? fallbackMeta?.cover
    const category = str(bookMeta.categoryTitle ?? bookMeta.category ?? rows(bookMeta.categories)[0]?.title)
      ?? fallbackMeta?.category
    const readerId = str(bookMeta.encodeId ?? info.encodeId)
    const articleUrl = str(article.url ?? article.articleUrl)
    const readerUrl = articleUrl && /^https:\/\/mp\.weixin\.qq\.com\//i.test(articleUrl)
      ? articleUrl
      : readerId && /^[\w-]+$/.test(readerId) ? `${WEREAD_WEB_ORIGIN}/web/reader/${readerId}` : undefined
    const metadata: WeReadArchiveMetadata = {
      bookId: cleanId, kind,
      ...(category ? { category } : {}),
      ...readBookMetrics(progressInfo, fallbackMeta),
      ...(kind === 'book' ? { progressCheckedAt: Date.now() } : {}),
      ...(readerUrl ? { readerUrl } : {}),
      ...(fallbackMeta ? { watermark: syncWatermark(fallbackMeta) } : {}),
    }
    const byDay = readDaySeconds(progressInfo.readingSecondsByDay ?? progressInfo.dailyReading ?? progressInfo.dailyReadTime)

    // Build chapterUid -> title lookup map
    const chapterMap = new Map<number, string>()
    if (Array.isArray(bmJson.chapters)) {
      for (const c of bmJson.chapters) {
        if (c && typeof c === 'object') {
          const co = c as Record<string, unknown>
          const uid = Number(co.chapterUid)
          const cTitle = String(co.title || '').trim()
          if (Number.isFinite(uid) && cTitle) chapterMap.set(uid, cTitle)
        }
      }
    }
    if (Array.isArray(chJson.data) && chJson.data[0] && typeof chJson.data[0] === 'object') {
      const updated = (chJson.data[0] as { updated?: unknown[] }).updated
      if (Array.isArray(updated)) {
        for (const c of updated) {
          if (c && typeof c === 'object') {
            const co = c as Record<string, unknown>
            const uid = Number(co.chapterUid)
            const cTitle = String(co.title || '').trim()
            if (Number.isFinite(uid) && cTitle && !chapterMap.has(uid)) {
              chapterMap.set(uid, cTitle)
            }
          }
        }
      }
    }

    const entries: WeReadRemoteBookPreview['entries'] = []
    const rawBookmarks = rows(bmJson.updated ?? bmJson.bookmarks)
    for (const raw of rawBookmarks) {
      if (!raw || typeof raw !== 'object') continue
      const b = raw as Record<string, unknown>
      const quote = String(b.markText || '').trim()
      if (!quote) continue
      const chapterUid = typeof b.chapterUid === 'number' ? b.chapterUid : undefined
      const chapter =
        (chapterUid !== undefined ? chapterMap.get(chapterUid) : undefined) ||
        (typeof b.chapterName === 'string' ? b.chapterName.trim() : '') ||
        undefined
      const created = timestamp(b.createTime)
      // WeRead's web reader defines colorStyle 1–5 as red, purple, blue, green, yellow.
      const color = (['red', 'purple', 'blue', 'green', 'yellow'] as const)[(number(b.colorStyle) ?? 0) - 1]
      const style = (['underline', 'highlight', 'wavy'] as const)[number(b.style) ?? -1]
      entries.push({
        bookmarkId: b.bookmarkId === undefined ? undefined : String(b.bookmarkId),
        quote,
        chapter,
        chapterUid,
        timestamp: created ? new Date(created).toISOString().slice(0, 10) : undefined,
        color,
        style,
      })
    }

    const rawReviews = rows(rvJson.reviews ?? rvJson.updated)
    const bookReviews: NonNullable<WeReadRemoteBookPreview['bookReviews']> = []
    const rating = number(progressInfo.star ?? progressInfo.stars ?? progressInfo.rating)
    if (rating && rating <= 5) bookReviews.push({ text: '', stars: rating })
    let reviewCount = 0
    for (const raw of rawReviews) {
      if (!raw || typeof raw !== 'object') continue
      const outer = raw as Record<string, unknown>
      const r = (outer.review && typeof outer.review === 'object' ? outer.review : outer) as Record<string, unknown>
      const abstractText = String(r.abstract || '').trim()
      const thought = String(r.content || '').trim()
      const stars = number(r.star ?? r.stars ?? r.rating ?? r.score)
      if (r.isBookReview === true || (number(r.newRatingLevel) ?? 0) > 0 || number(r.type ?? outer.type) === 4 ||
        (!abstractText && !number(r.chapterUid) && stars !== undefined && stars > 0)) {
        if (thought || stars) bookReviews.push({ text: thought, stars: stars && stars <= 5 ? stars : undefined })
        continue
      }
      if (!abstractText && !thought) continue
      reviewCount++
      const reviewId = String(r.reviewId || outer.reviewId || '').trim() || undefined
      const chapterUid = typeof r.chapterUid === 'number' ? r.chapterUid : undefined
      const chapter =
        (chapterUid !== undefined ? chapterMap.get(chapterUid) : undefined) ||
        (typeof r.chapterTitle === 'string' ? r.chapterTitle.trim() : '') ||
        undefined
      const created = timestamp(r.createTime)
      const createTime = created ? new Date(created).toISOString().slice(0, 10) : undefined

      // Attach thought onto matching bookmark if abstract matches, otherwise add standalone review entry
      const matchedBm = abstractText
        ? entries.find((e) => e.quote === abstractText && (!chapterUid || e.chapterUid === chapterUid))
        : undefined
      if (matchedBm && thought) {
        matchedBm.thought = matchedBm.thought ? `${matchedBm.thought}\n${thought}` : thought
        matchedBm.reviewId = reviewId
      } else {
        entries.push({
          reviewId,
          quote: abstractText || thought,
          ...(abstractText && thought ? { thought } : !abstractText && thought ? { thought } : {}),
          chapter,
          chapterUid,
          timestamp: createTime,
        })
      }
    }

    const chapters = new Set(entries.map((e) => e.chapter).filter(Boolean))
    return {
      bookId: cleanId,
      title,
      author,
      cover,
      chapterCount: Math.max(entries.length > 0 ? 1 : 0, chapters.size, chapterMap.size),
      bookmarkCount: rawBookmarks.length,
      reviewCount,
      metadata,
      bookReviews,
      readingSecondsByDay: byDay,
      entries,
    }
  }

  private async readSyncState(path: string): Promise<WeReadSyncState> {
    try {
      return { ...DEFAULT_SYNC, ...JSON.parse(await readFile(join(path, WEREAD_SYNC_REL), 'utf8')) }
    } catch {
      return { ...DEFAULT_SYNC }
    }
  }

  private updateSyncState(path: string, update: (state: WeReadSyncState) => WeReadSyncState): Promise<WeReadSyncState> {
    const pending = this.syncStateWrite.then(async () => {
      if (existsSync(join(path, '.obsidian'))) throw new Error('微信读书同步只能写入 DSH 独立空间')
      const state = update(await this.readSyncState(path))
      const file = join(path, WEREAD_SYNC_REL)
      await mkdir(dirname(file), { recursive: true })
      const temporary = `${file}.${randomUUID()}.tmp`
      await writeFile(temporary, JSON.stringify(state, null, 2), { mode: 0o600 })
      await rename(temporary, file)
      return state
    })
    this.syncStateWrite = pending.then(() => undefined, () => undefined)
    return pending
  }

  private async clearSyncPause(path: string): Promise<void> {
    await this.updateSyncState(path, (state) => ({
      ...state,
      pauseReason: undefined,
      nextRunAt: nextSyncTime(state.schedule, Date.now()),
    }))
  }

  async getSyncStatus(path: string): Promise<WeReadSyncStatus> {
    const { readingSecondsByDay, ...state } = await this.readSyncState(path)
    return {
      ...state,
      canRecheckAuthorization: state.pauseReason === LOGIN_EXPIRED && Boolean(await this.loadAuth(path)),
      dailyReadingAvailable: Boolean(readingSecondsByDay && Object.keys(readingSecondsByDay).length),
    }
  }

  async recheckAuthorization(path: string): Promise<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }> {
    return this.withSyncLease(path, async () => {
      const state = await this.getSyncStatus(path)
      if (!state.canRecheckAuthorization) throw new Error(state.pauseReason ?? '当前无需检查微信读书登录')
      const catalog = await this.requestWeReadJson(path, `${WEREAD_API_ORIGIN}/user/notebooks`, { budget: { used: true } })
      if (!Array.isArray(catalog.books)) throw new Error('微信读书书架未返回可验证的登录结果')
      await this.clearSyncPause(path)
      return { session: await this.getSessionStatus(path), sync: await this.getSyncStatus(path) }
    })
  }

  async settings(path: string, patch: Partial<WeReadSyncOptions>): Promise<WeReadSyncStatus> {
    await this.updateSyncState(path, (state) => ({
      ...state,
      ...patch,
      nextRunAt: patch.schedule !== undefined && patch.schedule !== state.schedule
        ? nextSyncTime(patch.schedule, Date.now()) : state.nextRunAt,
    }))
    return this.getSyncStatus(path)
  }

  async readingActivity(path: string): Promise<Record<string, number>> {
    const state = await this.readSyncState(path)
    return state.includeDailyReading ? state.readingSecondsByDay ?? {} : {}
  }

  private async withSyncLease<T>(path: string, run: () => Promise<T>, jobId?: string): Promise<T> {
    if (existsSync(join(path, '.obsidian'))) throw new Error('微信读书同步只能写入 DSH 独立空间')
    const file = join(path, `${WEREAD_SYNC_REL}.lock`)
    await mkdir(dirname(file), { recursive: true })
    let lease
    try {
      lease = await open(file, 'wx', 0o600)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const info = await stat(file).catch(() => null)
      const owner = Number((await readFile(file, 'utf8').catch(() => '')).split('\n')[0])
      let ownerGone = false
      if (owner > 0 && info && Date.now() - info.mtimeMs > MIN_SYNC_GAP) {
        try { process.kill(owner, 0) } catch (probeError) {
          ownerGone = (probeError as NodeJS.ErrnoException).code === 'ESRCH'
        }
      }
      if (!ownerGone) throw new Error('微信读书正在同步，请稍候')
      const latest = await stat(file).catch(() => null)
      if (!info || !latest || info.ino !== latest.ino) throw new Error('微信读书正在同步，请稍候')
      await rm(file, { force: true })
      lease = await open(file, 'wx', 0o600)
    }
    try {
      await lease.writeFile(jobId ? `${process.pid}\n${jobId}` : String(process.pid))
      return await run()
    } finally {
      await lease.close()
      await rm(file, { force: true })
    }
  }

  async getSyncJob(path: string): Promise<WeReadSyncJobStatus> {
    const [record, lease] = await Promise.all([
      readFile(join(path, WEREAD_JOB_REL), 'utf8').then((json) => JSON.parse(json) as WeReadJobRecord).catch(() => undefined),
      readFile(join(path, `${WEREAD_SYNC_REL}.lock`), 'utf8').catch(() => undefined),
    ])
    const [owner, jobId] = lease?.split('\n') ?? []
    const pid = Number(owner)
    const busy = lease !== undefined && (!lease.trim() || isSyncOwnerAlive(pid))
    if (!record) return { busy }
    const { ownerPid, ...job } = record
    if (job.state === 'running' && (!busy || pid !== ownerPid || jobId !== job.id)) {
      return { busy, job: { ...job, state: 'interrupted', currentTitle: undefined, message: '宿主已结束此批同步，已入库的书籍可继续使用。' } }
    }
    return { busy: busy || job.state === 'running', job }
  }

  startSync(
    store: ReadingSpaceVaultStore,
    options: { mode: WeReadSyncMode; bookIds?: string[]; tags?: string[] },
  ): Promise<WeReadSyncJob> {
    const path = store.getLibraryPath()
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      void this.withSyncLease(path, async () => {
        const settings = await this.readSyncState(path)
        if (settings.pauseReason) throw new WeReadPauseError(settings.pauseReason)
        if (!(await this.loadAuth(path))) throw new WeReadPauseError(LOGIN_MISSING)

        const now = Date.now()
        let job: WeReadSyncJob = {
          id, mode: options.mode, state: 'running',
          processed: 0, updated: 0, skipped: 0, highlights: 0, failures: [], updatedBooks: [],
          startedAt: now, updatedAt: now,
        }
        const report = async (patch: Partial<WeReadSyncJob>) => {
          job = { ...job, ...patch, updatedAt: Date.now() }
          const file = join(path, WEREAD_JOB_REL)
          const temporary = `${file}.${randomUUID()}.tmp`
          await writeFile(temporary, JSON.stringify({ ...job, ownerPid: process.pid }), { mode: 0o600 })
          await rename(temporary, file)
        }
        await report({})
        resolve(job)

        try {
          await this.updateSyncState(path, (state) => ({ ...state, lastAttemptAt: now }))
          const full = options.mode === 'full'
          const budget = { used: false }
          const catalog = await this.fetchNotebooks(store, { full, budget })
          const selection = options.bookIds ? new Set(options.bookIds) : undefined
          const selected = selection && !full ? catalog.filter((book) => selection.has(book.bookId)) : catalog
          const changed = full ? selected : selected.filter((book) => book.syncStatus !== 'current')
          await report({ total: changed.length, skipped: (selection?.size ?? selected.length) - changed.length })
          const result = await this.runSync(store, changed, options.tags ?? [], budget, {
            full,
            report,
          })
          await report({
            state: result.pausedReason ? 'paused' : result.failures.length > 0 && result.totalBooks === 0 ? 'failed' : 'completed',
            message: result.pausedReason,
            currentTitle: undefined,
          })
        } catch (error) {
          await report({
            state: error instanceof WeReadPauseError ? 'paused' : 'failed',
            message: error instanceof Error ? error.message : '微信读书同步未完成',
            currentTitle: undefined,
          })
        }
      }, id).catch(reject)
    })
  }

  async syncSelectedBooks(
    store: ReadingSpaceVaultStore,
    books: Array<Partial<WeReadRemoteBookItem> & Pick<WeReadRemoteBookItem, 'bookId'>>,
    tags: string[] = [],
  ): Promise<WeReadSyncBatchResult> {
    const path = store.getLibraryPath()
    return this.withSyncLease(path, async () => {
      const state = await this.readSyncState(path)
      if (state.pauseReason) throw new WeReadPauseError(state.pauseReason)
      return this.runSync(store, books, tags, { used: false })
    })
  }

  private async runSync(
    store: ReadingSpaceVaultStore,
    books: Array<Partial<WeReadRemoteBookItem> & Pick<WeReadRemoteBookItem, 'bookId'>>,
    tags: string[],
    budget: RenewalBudget,
    options: { full?: boolean; signal?: AbortSignal; report?: (patch: Partial<WeReadSyncJob>) => Promise<void> } = {},
  ): Promise<WeReadSyncBatchResult> {
    const { signal, full, report } = options
    const path = store.getLibraryPath()
    const results: WeReadImportResult[] = []
    const failures: WeReadSyncBatchResult['failures'] = []
    let pausedReason: string | undefined
    const daySeconds: Record<string, number> = {}
    const byId = [...new Map(books.map((book) => [book.bookId, book])).values()]
    const existing = new Map((await store.listArchives()).map((archive) => [archive.sourceUrl, archive]))
    if (byId.length && !report) await this.updateSyncState(path, (state) => ({ ...state, lastAttemptAt: Date.now() }))
    let previousRemoteFinishedAt = 0
    try {
      for (const book of byId) {
        signal?.throwIfAborted()
        if (signal && (await this.readSyncState(path)).schedule === 'off') break

        const archive = existing.get(`weread://book-id/${encodeURIComponent(book.bookId)}`)
        const watermark = syncWatermark(book)
        const stable = archive && watermark !== undefined && archive.wereadMeta?.watermark === watermark
        const avatarNeeded = needsAccountAvatar(book.bookId, archive?.wereadMeta)
          || Boolean(full && book.bookId.startsWith('MP_WXS_') && !archive?.wereadMeta?.avatarCached)
        const emptyNotes = Boolean(full && book.noteCount === 0 && hasEmptySyncedNotes(archive?.wereadMeta))
        const unexpectedEmptyNotes = book.noteCount === 0 && Boolean(
          archive?.wereadMeta?.bookmarkCount || archive?.wereadMeta?.thoughtCount,
        )
        const progressOnly = !full && stable && needsBookProgress(book.bookId, archive.wereadMeta)
        const avatarOnly = !full && avatarNeeded && (stable || unexpectedEmptyNotes)
        const metadataOnly = Boolean(archive && (emptyNotes || progressOnly || avatarOnly))
        const useProgress = metadataOnly && !book.bookId.startsWith('MP_WXS_') && (emptyNotes || progressOnly)
        const progressFromShelf = book.progress !== undefined && book.readingSeconds !== undefined
        const usesNetwork = !metadataOnly || avatarNeeded || (useProgress && !progressFromShelf)
        if (usesNetwork && previousRemoteFinishedAt) {
          const interval = 1200 + Math.floor(Math.random() * 1301)
          const remaining = previousRemoteFinishedAt + interval - Date.now()
          if (remaining > 0) await wait(remaining, undefined, { signal })
        }
        await report?.({ currentTitle: book.title })
        try {
          if (archive && metadataOnly) {
            const metrics = useProgress && !progressFromShelf ? await this.fetchBookProgress(path, book.bookId, budget) : {}
            const avatar = avatarNeeded ? await this.fetchAccountAvatar(path, book.bookId, budget) : undefined
            signal?.throwIfAborted()
            let updated = archive
            if (emptyNotes || useProgress || tags.length > 0) {
              updated = await store.refreshWeReadArchiveProgress(archive.id, book.bookId, {
                ...readBookMetrics(metrics, book),
                ...(book.category ? { category: book.category } : {}),
                ...(watermark !== undefined ? { watermark } : {}),
                ...(useProgress ? { progressCheckedAt: Date.now() } : {}),
              }, tags, { title: book.title ?? archive.title, author: book.author })
            }
            if (avatar !== undefined) updated = await store.refreshWeReadAccountAvatar(updated, book.bookId, avatar)
            results.push({ archive: updated, importedHighlights: 0, thoughtCount: 0, chapterCount: updated.wereadMeta?.chapterCount ?? 0 })
          } else {
            const fallback = !full && unexpectedEmptyNotes ? { ...book, noteCount: undefined } : book
            const preview = await this.fetchBookPreview(path, book.bookId, fallback, budget, full)
            if (!full && unexpectedEmptyNotes && preview.entries.length === 0 && !preview.bookReviews?.length) {
              throw new Error('微信读书未返回已有划线和想法，已保留本地文稿。可用全量覆盖重新核对。')
            }
            if (preview.metadata && watermark !== undefined) preview.metadata.watermark = watermark
            const avatar = avatarNeeded ? await this.fetchAccountAvatar(path, book.bookId, budget).catch((error: unknown) => {
              if (error instanceof WeReadPauseError) throw error
              return undefined
            }) : undefined
            signal?.throwIfAborted()
            const imported = await store.importWeReadOnlineBook(preview, tags, full)
            if (avatar !== undefined) {
              try {
                imported.archive = await store.refreshWeReadAccountAvatar(imported.archive, book.bookId, avatar)
              } catch {
                // The next incremental sync can retry a temporary avatar download failure.
              }
            }
            results.push(imported)
            for (const [date, seconds] of Object.entries(preview.readingSecondsByDay ?? {})) {
              daySeconds[date] = Math.max(daySeconds[date] ?? 0, seconds)
            }
          }
        } catch (error) {
          signal?.throwIfAborted()
          if (error instanceof WeReadPauseError) {
            await this.pause(path, error.message)
            if (!results.length) throw error
            pausedReason = error.message
            break
          }
          failures.push({
            bookId: book.bookId,
            title: book.title || '微信读书书目',
            message: error instanceof Error ? error.message : '同步失败',
          })
        } finally {
          if (usesNetwork) previousRemoteFinishedAt = Date.now()
        }
        await report?.({
          currentTitle: undefined,
          processed: results.length + failures.length,
          updated: results.length,
          highlights: results.reduce((sum, result) => sum + result.importedHighlights, 0),
          failures,
          updatedBooks: results.flatMap(({ archive }) => archive.wereadMeta
            ? [{ bookId: archive.wereadMeta.bookId, progress: archive.wereadMeta.progress }] : []),
        })
      }
    } finally {
      if (results.length) {
        await this.updateSyncState(path, (state) => ({
          ...state,
          lastSyncedAt: Date.now(),
          readingSecondsByDay: Object.fromEntries(
            Object.entries({ ...state.readingSecondsByDay, ...daySeconds }).sort(([a], [b]) => a.localeCompare(b)).slice(-120),
          ),
        }))
      }
    }
    return {
      results,
      failures,
      pausedReason,
      totalBooks: results.length,
      totalHighlights: results.reduce((sum, result) => sum + result.importedHighlights, 0),
      totalThoughts: results.reduce((sum, result) => sum + result.thoughtCount, 0),
    }
  }

  private async pause(path: string, message: string): Promise<void> {
    await this.updateSyncState(path, (state) => ({ ...state, pauseReason: message, nextRunAt: undefined }))
  }

  startAutoSync(getStore: () => ReadingSpaceVaultStore | null): () => void {
    const controller = new AbortController()
    let running = false
    const tick = async (atStartup: boolean) => {
      if (running || controller.signal.aborted) return
      const store = getStore()
      if (!store) return
      const path = store.getLibraryPath()
      running = true
      try {
        const state = await this.readSyncState(path)
        const now = Date.now()
        if (state.schedule === 'off' || state.pauseReason ||
          now - (state.lastAttemptAt ?? 0) < MIN_SYNC_GAP || !(await this.loadAuth(path))) return
        if (state.schedule === 'startup' ? !atStartup : now < (state.nextRunAt ?? 0)) return
        await this.withSyncLease(path, async () => {
          const latest = await this.readSyncState(path)
          if (latest.schedule === 'off' || latest.pauseReason || now - (latest.lastAttemptAt ?? 0) < MIN_SYNC_GAP ||
            (latest.schedule === 'startup' ? !atStartup : now < (latest.nextRunAt ?? 0))) return
          await this.updateSyncState(path, (current) => ({
            ...current, lastAttemptAt: now, nextRunAt: nextSyncTime(current.schedule, now),
          }))
          const budget = { used: false }
          try {
            controller.signal.throwIfAborted()
            const books = await this.fetchNotebooks(store, { budget })
            await this.runSync(store, books.filter((book) => book.syncStatus !== 'current').slice(0, 10), [], budget, { signal: controller.signal })
          } catch (error) {
            if (error instanceof WeReadPauseError) await this.pause(path, error.message)
          }
        })
      } catch {
        // A parallel Desktop/Web host can hold the lease. The next tick checks the persisted schedule.
      } finally {
        running = false
      }
    }
    void tick(true)
    const timer = setInterval(() => void tick(false), 60_000)
    timer.unref()
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }
}
