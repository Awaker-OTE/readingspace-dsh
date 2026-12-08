import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, mkdir, open, readFile, readdir, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type {
  WeReadArchiveMetadata,
  WeReadAuthSessionInfo,
  WeReadPendingRemoteDeleteGroup,
  WeReadQrLoginState,
  WeReadRateGuardWarning,
  WeReadRemoteBookItem,
  WeReadRemoteBookPreview,
  WeReadRemoteDeletePolicy,
  WeReadImportResult,
  WeReadSyncBatchResult,
  WeReadSyncJob,
  WeReadSyncJobStatus,
  WeReadSyncMode,
  WeReadSyncOptions,
  WeReadSyncStatus,
} from '../core/types.ts'
import { ReadingSpaceVaultStore } from '../core/vault-store.ts'
import { inferChapterOrderFromTitle, parseWeReadRangeOffsets } from '../core/book-order.ts'
import { LOCALES, LOCALE_IDS, translate, type LocaleId } from '../i18n/engine.ts'

const WEREAD_AUTH_REL = '.reading-space/metadata/weread-auth.json'
const WEREAD_SYNC_REL = '.reading-space/metadata/weread-sync.json'
const WEREAD_JOB_REL = '.reading-space/metadata/weread-job.json'
const MIN_SYNC_GAP = 30 * 60_000
const NOTEBOOKS_CACHE_TTL_MS = 60_000
const MANUAL_GUARD_WINDOW_MS = 10 * 60_000
const MANUAL_RAPID_GAP_MS = 45_000
const MANUAL_MAX_BURST_10M = 4
const FULL_SYNC_LARGE_BOOK_THRESHOLD = 20
const FULL_SYNC_COOLDOWN_MS = 24 * 3_600_000
const LOGIN_EXPIRED_SET = new Set<string>(LOCALE_IDS.map((loc) => LOCALES[loc].host.weread.loginExpired))
function isLoginExpiredPauseReason(reason?: string): boolean {
  return Boolean(reason && LOGIN_EXPIRED_SET.has(reason))
}
const loginExpiredMsg = (locale: LocaleId = 'zh-CN'): string => translate(locale, 'host.weread.loginExpired')
const loginMissingMsg = (locale: LocaleId = 'zh-CN'): string => translate(locale, 'host.weread.loginMissing')
const SYNC_HOURS = { '6h': 6, '12h': 12, daily: 24 } as const
const DEFAULT_SYNC: WeReadSyncOptions = {
  schedule: 'off',
  includeShelf: false,
  includeDailyReading: false,
  remoteDeletePolicy: 'ask',
}

type JsonObject = Record<string, unknown>
type RenewalBudget = { used: boolean; accountVid?: string; signal?: AbortSignal; checkStop?: () => void }
type WeReadSyncState = WeReadSyncStatus & {
  accountVid?: string
  bindingId?: string
  readingSecondsByDay?: Record<string, number>
  recentManualTimestamps?: number[]
}
type WeReadJobPlan = {
  accountVid?: string
  bindingId?: string
  selection?: string[]
  books?: WeReadRemoteBookItem[]
  tags: string[]
  restoreDismissed?: boolean
  remoteDeletePolicy: WeReadRemoteDeletePolicy
  scheduled?: boolean
}
type WeReadJobRecord = WeReadSyncJob & { ownerPid: number; plan?: WeReadJobPlan }

class WeReadPauseError extends Error {
  retryAfterAt?: number
  readonly errorCode = 'weread_sync_failed' as const
}
export class WeReadLeaseBusy extends Error {
  readonly errorCode = 'weread_sync_failed' as const
  constructor(locale: LocaleId = 'zh-CN') {
    super(translate(locale, 'host.weread.leaseBusy'))
  }
}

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

function needsDoodleBackfill(book: Partial<WeReadRemoteBookItem>, metadata?: WeReadArchiveMetadata): boolean {
  const hasRemoteReviews =
    (book.reviewCount ?? 0) > 0 ||
    (book.bookmarkCount !== undefined ? (book.noteCount ?? 0) > book.bookmarkCount : (book.noteCount ?? 0) > 0)
  return hasRemoteReviews && !metadata?.doodleChecked
}

function hasEmptySyncedNotes(metadata?: WeReadArchiveMetadata): boolean {
  if (metadata?.bookmarkCount !== 0 || metadata.thoughtCount !== 0 || metadata.doodleCount || !metadata.watermark) return false
  try {
    const [, count] = JSON.parse(metadata.watermark) as unknown[]
    return count === 0
  } catch {
    return false
  }
}

function readBookMetrics(progress: JsonObject, fallback?: Partial<WeReadRemoteBookItem>): Partial<WeReadArchiveMetadata> {
  const lastReadAt = timestamp(progress.readingBookDate ?? progress.lastReadTime ?? progress.lastReadingTime) ?? fallback?.lastReadAt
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
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

async function readSyncLease(file: string): Promise<{ busy: boolean; pid?: number; jobId?: string; exists?: boolean }> {
  const content = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (content === undefined) return { busy: false }
  const [owner, jobId] = content.split('\n')
  const pid = Number(owner)
  if (Number.isSafeInteger(pid) && pid > 0) return { busy: isSyncOwnerAlive(pid), pid, jobId, exists: true }
  // Legacy versions briefly created an empty lease before writing their PID.
  const info = await stat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (!info) return { busy: false }
  const initializing = !content.trim() && Date.now() - info.mtimeMs < 5_000
  return { busy: initializing || Boolean(content.trim()), exists: true }
}

async function writeJobRecord(file: string, data: WeReadJobRecord): Promise<void> {
  const temporary = file + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temporary, JSON.stringify(data), { mode: 0o600 })
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true }).catch(() => {})
  }
}

function checkAccess(status: number, body: JsonObject, retryAfter: string | null, locale: LocaleId = 'zh-CN'): void {
  const message = String(body.errmsg ?? body.errMsg ?? body.message ?? '')
  // i18n-ignore: weread platform anti-abuse response parser
  if (status === 403 || status === 429 || retryAfter || /风控|频繁|rate limit|too many|captcha/i.test(message)) {
    const now = Date.now()
    const value = retryAfter?.trim() ?? ''
    const until = /^\d+$/.test(value) ? now + Number(value) * 1000
      : /^[a-z]{3}/i.test(value) ? Date.parse(value) : NaN
    const error = new WeReadPauseError(translate(locale, 'host.weread.rateLimited', { status }))
    error.retryAfterAt = Number.isNaN(until) ? now + MIN_SYNC_GAP : Math.max(now, Math.min(until, 8.64e15))
    throw error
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
    lastReadAt: timestamp(progress.readingBookDate ?? progress.lastReadTime ?? progress.lastReadingTime ?? row.lastReadingTime),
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
  ownershipRecorded?: boolean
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
  private renewalInFlight = new Map<string, Promise<boolean>>()
  private notebooksCache = new Map<
    string,
    { at: number; includeShelf: boolean; accountVid: string; rawBooks: WeReadRemoteBookItem[] }
  >()
  private pendingSessions = new Map<
    string,
    {
      uid: string
      libraryPath: string
      bindingId?: string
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

  private async saveAuth(standaloneLibraryPath: string, auth: PersistedWeReadAuth, locale: LocaleId = 'zh-CN'): Promise<void> {
    if (existsSync(join(standaloneLibraryPath, '.obsidian'))) {
      throw new Error(translate(locale, 'host.weread.obsidianAuthGuard'))
    }
    const file = this.resolveAuthFilePath(standaloneLibraryPath)
    await mkdir(dirname(file), { recursive: true })
    const tmp = `${file}.tmp.${randomUUID()}`
    await writeFile(tmp, JSON.stringify(auth, null, 2), { encoding: 'utf8', mode: 0o600 })
    await rename(tmp, file)
    await chmod(file, 0o600).catch(() => {})
  }

  private async withAuthLease<T>(path: string, operation: () => Promise<T>, locale: LocaleId = 'zh-CN'): Promise<T> {
    const deadline = Date.now() + 15_000
    for (;;) {
      try {
        return await this.withSyncLease(path, operation, undefined, WEREAD_AUTH_REL, locale)
      } catch (error) {
        if (!(error instanceof WeReadLeaseBusy) || Date.now() >= deadline) throw error
        await wait(40)
      }
    }
  }

  private async boundAccount(store: ReadingSpaceVaultStore, locale: LocaleId = 'zh-CN'): Promise<string> {
    const path = store.getLibraryPath(locale)
    const auth = await this.loadAuth(path)
    if (!auth) throw new WeReadPauseError(loginMissingMsg(locale))
    if (auth.ownershipRecorded) return auth.cookies.wr_vid
    return this.withAuthLease(path, async () => {
      const current = await this.loadAuth(path)
      if (!current) throw new WeReadPauseError(loginMissingMsg(locale))
      if (!current.ownershipRecorded) {
        await store.claimLegacyWeReadArchives(current.cookies.wr_vid, locale)
        await this.saveAuth(path, { ...current, ownershipRecorded: true }, locale)
      }
      return current.cookies.wr_vid
    }, locale)
  }

  private async changeBinding(
    path: string,
    next: PersistedWeReadAuth | null,
    qrUid?: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<void> {
    await this.withSyncLease(path, () => this.withAuthLease(path, async () => {
      const pendingQr = qrUid ? this.pendingSessions.get(qrUid) : undefined
      if (qrUid && (!pendingQr || pendingQr.bindingId !== (await this.readSyncState(path)).bindingId)) {
        throw new Error(translate(locale, 'host.weread.qrSessionInvalid'))
      }
      const old = await this.loadAuth(path)
      if (old && !old.ownershipRecorded) await new ReadingSpaceVaultStore(path).claimLegacyWeReadArchives(old.cookies.wr_vid, locale)
      // Clear account-specific state before the credential change. A failed write cannot expose another account's pending deletes.
      await this.updateSyncState(path, (state) => {
        const switching = !next || old?.cookies.wr_vid !== next.cookies.wr_vid
        const cooling = (state.retryAfterAt ?? 0) > Date.now()
        return {
          ...state, accountVid: next?.cookies.wr_vid, bindingId: randomUUID(),
          ...(switching ? { pendingRemoteDeletes: undefined, readingSecondsByDay: undefined, lastSyncedAt: undefined } : {}),
          pauseReason: cooling ? state.pauseReason : undefined, retryAfterAt: cooling ? state.retryAfterAt : undefined,
          nextRunAt: next && !cooling ? nextSyncTime(state.schedule, Date.now()) : undefined,
        }
      }, locale)
      if (next) await this.saveAuth(path, { ...next, ownershipRecorded: true }, locale)
      else await rm(this.resolveAuthFilePath(path), { force: true })
      this.notebooksCache.delete(path)
      for (const [id, pending] of this.pendingSessions) {
        if (pending.libraryPath === path) this.pendingSessions.delete(id)
      }
    }, locale), undefined, WEREAD_SYNC_REL, locale)
  }

  async getSessionStatus(standaloneLibraryPath: string, locale: LocaleId = 'zh-CN'): Promise<WeReadAuthSessionInfo> {
    const auth = await this.loadAuth(standaloneLibraryPath)
    if (!auth || (!auth.cookies.wr_skey || !auth.cookies.wr_vid)) {
      return { loggedIn: false }
    }
    return {
      loggedIn: true,
      vid: auth.vid || auth.cookies.wr_vid,
      userName: auth.userName || decodeURIComponent(auth.cookies.wr_name || '') || translate(locale, 'host.weread.defaultUserName'),
      avatar: auth.avatar || decodeURIComponent(auth.cookies.wr_avatar || '') || undefined,
      updatedAt: auth.updatedAt,
    }
  }

  async logout(standaloneLibraryPath: string, locale: LocaleId = 'zh-CN'): Promise<{ loggedOut: true }> {
    await this.changeBinding(standaloneLibraryPath, null, undefined, locale)
    return { loggedOut: true }
  }

  async saveManualCookie(
    standaloneLibraryPath: string,
    rawCookie: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<WeReadAuthSessionInfo> {
    const cookies = parseRawCookieString(rawCookie)
    if (!cookies.wr_skey || !cookies.wr_vid) {
      throw new Error(translate(locale, 'host.weread.invalidManualCookie'))
    }
    const auth: PersistedWeReadAuth = {
      cookies,
      vid: cookies.wr_vid,
      userName: decodeURIComponent(cookies.wr_name || '') || translate(locale, 'host.weread.defaultUserName'),
      avatar: decodeURIComponent(cookies.wr_avatar || '') || undefined,
      updatedAt: Date.now(),
    }
    await this.changeBinding(standaloneLibraryPath, auth, undefined, locale)
    return this.getSessionStatus(standaloneLibraryPath, locale)
  }

  async startQrLogin(standaloneLibraryPath: string, locale: LocaleId = 'zh-CN'): Promise<WeReadQrLoginState> {
    const state = await this.readSyncState(standaloneLibraryPath)
    if ((state.retryAfterAt ?? 0) > Date.now()) throw new WeReadPauseError(state.pauseReason)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 12_000)
    try {
      let webCookies: Record<string, string> = {}
      try {
        const homeRes = await fetch(WEREAD_WEB_ORIGIN, {
          headers: { 'user-agent': DEFAULT_WEREAD_UA },
          signal: ctrl.signal,
        })
        checkAccess(homeRes.status, {}, homeRes.headers.get('retry-after'), locale)
        webCookies = parseSetCookieHeaders(homeRes)
      } catch (error) {
        if (error instanceof WeReadPauseError) throw error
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
      const data = obj(await uidRes.json().catch(() => ({})))
      checkAccess(uidRes.status, data, uidRes.headers.get('retry-after'), locale)
      if (!uidRes.ok) {
        throw new Error(translate(locale, 'host.weread.qrFetchFailedHttp', { status: uidRes.status }))
      }
      const uid = String(data?.uid || '').trim()
      if (!uid) {
        throw new Error(translate(locale, 'host.weread.qrNoUid'))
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
        libraryPath: standaloneLibraryPath,
        bindingId: state.bindingId,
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
        message: translate(locale, 'host.weread.qrWaitingScan'),
      }
    } catch (error) {
      if (error instanceof WeReadPauseError) await this.pause(standaloneLibraryPath, error, locale)
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  async pollQrLogin(
    standaloneLibraryPath: string,
    uid: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<WeReadQrLoginState> {
    const cleanUid = uid.trim()
    const pending = this.pendingSessions.get(cleanUid)
    const qrUrl = pending?.qrUrl || `${WEREAD_WEB_ORIGIN}/web/confirm?pf=2&uid=${encodeURIComponent(cleanUid)}`
    const qrSvgDataUrl = pending?.qrSvgDataUrl || encodeQrSvgDataUrl(qrUrl)

    if (!pending || pending.libraryPath !== standaloneLibraryPath || Date.now() - pending.createdAt > 3 * 60_000) {
      if (pending?.libraryPath === standaloneLibraryPath) this.pendingSessions.delete(cleanUid)
      return {
        uid: cleanUid,
        qrUrl,
        qrSvgDataUrl,
        status: 'expired',
        message: translate(locale, 'host.weread.qrExpiredRefresh'),
      }
    }

    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 8_000)
    try {
      const state = await this.readSyncState(standaloneLibraryPath)
      if ((state.retryAfterAt ?? 0) > Date.now()) throw new WeReadPauseError(state.pauseReason)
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
      checkAccess(infoRes.status, info, infoRes.headers.get('retry-after'), locale)
      if (!infoRes.ok) {
        return {
          uid: cleanUid,
          qrUrl,
          qrSvgDataUrl,
          status: 'error',
          message: translate(locale, 'host.weread.qrVerifyFailedHttp', { status: infoRes.status }),
        }
      }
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
          message: translate(locale, 'host.weread.qrExpiredRescan'),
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
            checkAccess(loginRes.status, loginJson, loginRes.headers.get('retry-after'), locale)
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
          await this.changeBinding(standaloneLibraryPath, {
            cookies: mergedCookies,
            vid: mergedCookies.wr_vid,
            userName:
              (typeof info.name === 'string' && info.name) ||
              decodeURIComponent(mergedCookies.wr_name || '') ||
              translate(locale, 'host.weread.defaultUserNameWithVid', { vid: mergedCookies.wr_vid }),
            avatar:
              (typeof info.avatar === 'string' && info.avatar) ||
              decodeURIComponent(mergedCookies.wr_avatar || '') ||
              undefined,
            updatedAt: Date.now(),
          }, cleanUid, locale)
          const session = await this.getSessionStatus(standaloneLibraryPath, locale)
          return {
            uid: cleanUid,
            qrUrl,
            qrSvgDataUrl,
            status: 'confirmed',
            message: translate(locale, 'host.weread.qrConfirmed'),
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
          message: translate(locale, 'host.weread.qrScanned'),
        }
      }

      return {
        uid: cleanUid,
        qrUrl,
        qrSvgDataUrl,
        status: 'waiting',
        message: translate(locale, 'host.weread.qrWaitingConfirm'),
      }
    } catch (err) {
      if (err instanceof WeReadPauseError) {
        this.pendingSessions.delete(cleanUid)
        await this.pause(standaloneLibraryPath, err, locale)
        return { uid: cleanUid, qrUrl, qrSvgDataUrl, status: 'error', message: err.message }
      }
      return {
        uid: cleanUid,
        qrUrl,
        qrSvgDataUrl,
        status: 'waiting',
        message:
          err instanceof Error
            ? translate(locale, 'host.weread.qrWaitingWithError', { detail: err.message.slice(0, 24) })
            : translate(locale, 'host.weread.qrWaitingFallback'),
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private async renewSession(
    libraryPath: string,
    staleAuth: PersistedWeReadAuth,
    budget?: RenewalBudget,
    locale: LocaleId = 'zh-CN',
  ): Promise<boolean> {
    const existingFlight = this.renewalInFlight.get(libraryPath)
    if (existingFlight) {
      return existingFlight
    }

    const task = this.withAuthLease(libraryPath, async (): Promise<boolean> => {
      const latestOnDisk = await this.loadAuth(libraryPath)
      if (!latestOnDisk || latestOnDisk.cookies.wr_vid !== staleAuth.cookies.wr_vid) return false
      // Another concurrent caller already rotated `wr_skey` while we waited
      if (latestOnDisk.cookies.wr_skey && latestOnDisk.cookies.wr_skey !== staleAuth.cookies.wr_skey) {
        return true
      }

      const mergedCookies: Record<string, string> = { ...latestOnDisk.cookies }

      budget?.checkStop?.()
      const timeout = AbortSignal.timeout(12_000)
      const response = await fetch(`${WEREAD_WEB_ORIGIN}/web/login/renewal`, {
        method: 'POST',
        headers: {
          'user-agent': DEFAULT_WEREAD_UA,
          'content-type': 'application/json;charset=UTF-8',
          origin: WEREAD_WEB_ORIGIN,
          referer: `${WEREAD_WEB_ORIGIN}/`,
          cookie: serializeCookieHeader(mergedCookies),
        },
        body: JSON.stringify({ rq: '%2Fweb%2Fbook%2Fread' }),
        signal: budget?.signal ? AbortSignal.any([timeout, budget.signal]) : timeout,
        redirect: 'error',
      })
      const data = obj(await response.json().catch(() => ({})))
      checkAccess(response.status, data, response.headers.get('retry-after'), locale)
      if (!response.ok) return false

      const nextCookies: Record<string, string> = {
        ...mergedCookies,
        ...parseSetCookieHeaders(response),
      }
      if (typeof data.accessToken === 'string' && data.accessToken) {
        nextCookies.wr_skey = data.accessToken
      }
      if (typeof data.refreshToken === 'string' && data.refreshToken) {
        nextCookies.wr_rt = data.refreshToken
      }
      if (data.vid !== undefined && String(data.vid).trim()) {
        nextCookies.wr_vid = String(data.vid).trim()
      }
      if (nextCookies.wr_vid !== staleAuth.cookies.wr_vid) return false

      const recheckDisk = await this.loadAuth(libraryPath)
      if (!recheckDisk) return false
      if (recheckDisk.cookies.wr_skey !== latestOnDisk.cookies.wr_skey) return true

      const skeyRotated = Boolean(nextCookies.wr_skey && nextCookies.wr_skey !== latestOnDisk.cookies.wr_skey)
      const explicitSucc = number(data.succ) === 1 || typeof data.accessToken === 'string'
      if (!nextCookies.wr_skey || (!skeyRotated && !explicitSucc)) return false

      await this.saveAuth(libraryPath, {
        ...recheckDisk,
        vid: nextCookies.wr_vid || recheckDisk.vid,
        cookies: nextCookies,
        updatedAt: Date.now(),
      }, locale)
      return true
    }, locale)

    this.renewalInFlight.set(libraryPath, task)
    try {
      return await task
    } finally {
      if (this.renewalInFlight.get(libraryPath) === task) {
        this.renewalInFlight.delete(libraryPath)
      }
    }
  }

  private async requestWeReadJson(
    libraryPath: string,
    url: string,
    options: { body?: unknown; optional?: boolean; budget?: RenewalBudget; locale?: LocaleId } = {},
  ): Promise<JsonObject> {
    const locale: LocaleId = options.locale ?? 'zh-CN'
    const auth = await this.loadAuth(libraryPath)
    if (!auth) throw new WeReadPauseError(loginMissingMsg(locale))
    if (options.budget) {
      options.budget.accountVid ??= auth.cookies.wr_vid
      if (options.budget.accountVid !== auth.cookies.wr_vid) {
        throw new Error(translate(locale, 'host.weread.accountChanged'))
      }
    }
    const state = await this.readSyncState(libraryPath)
    if ((state.retryAfterAt ?? 0) > Date.now()) throw new WeReadPauseError(state.pauseReason)

    const route = new URL(url).pathname
    options.budget?.checkStop?.()
    const timeout = AbortSignal.timeout(14_000)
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
      signal: options.budget?.signal ? AbortSignal.any([timeout, options.budget.signal]) : timeout,
      redirect: 'error',
    }).catch((error: unknown) => {
      options.budget?.signal?.throwIfAborted()
      const reason =
        error instanceof Error && error.name === 'TimeoutError'
          ? translate(locale, 'host.weread.reasonTimeout')
          : translate(locale, 'host.weread.reasonNetwork')
      throw new Error(translate(locale, 'host.weread.routeRequestError', { route, reason }))
    })
    const raw = await response.json().catch(() => undefined)
    const json = obj(raw)
    if ((await this.loadAuth(libraryPath))?.cookies.wr_vid !== auth.cookies.wr_vid) {
      throw new Error(translate(locale, 'host.weread.accountChanged'))
    }
    try {
      checkAccess(response.status, json, response.headers.get('retry-after'), locale)
    } catch (error) {
      if (error instanceof WeReadPauseError) await this.pause(libraryPath, error, locale)
      throw error
    }
    const code = number(json.errcode ?? json.errCode)
    if (code === -2012 || response.status === 401) {
      const budget = options.budget ?? { used: false }
      if (!budget.used) {
        budget.used = true
        try {
          if (await this.renewSession(libraryPath, auth, budget, locale)) {
            return this.requestWeReadJson(libraryPath, url, { ...options, budget, locale })
          }
        } catch (error) {
          if (error instanceof WeReadPauseError) await this.pause(libraryPath, error, locale)
          throw error
        }
      }
      const expired = loginExpiredMsg(locale)
      await this.pause(libraryPath, expired, locale)
      throw new WeReadPauseError(expired)
    }
    if (options.optional && (response.status === 404 || response.status === 405)) return {}
    if (!response.ok || (code !== undefined && code !== 0) || !raw || typeof raw !== 'object') {
      throw new Error(translate(locale, 'host.weread.routeUnavailable', { route, code: code || response.status }))
    }
    return json
  }

  async fetchNotebooks(
    store: ReadingSpaceVaultStore,
    options: { full?: boolean; forceRefresh?: boolean; useCache?: boolean; budget?: RenewalBudget; locale?: LocaleId } = {},
  ): Promise<WeReadRemoteBookItem[]> {
    const locale: LocaleId = options.locale ?? 'zh-CN'
    const path = store.getLibraryPath(locale)
    const budget = options.budget ?? { used: false }
    const settings = await this.readSyncState(path)
    if (settings.pauseReason) throw new WeReadPauseError(settings.pauseReason)
    const accountVid = await this.boundAccount(store, locale)
    budget.accountVid ??= accountVid

    const includeShelf = Boolean(options.full || settings.includeShelf)
    const cached = this.notebooksCache.get(path)
    let books: Map<string, WeReadRemoteBookItem>

    if (
      options.useCache &&
      !options.full &&
      !options.forceRefresh &&
      cached &&
      cached.accountVid === accountVid &&
      cached.includeShelf === includeShelf &&
      Date.now() - cached.at < NOTEBOOKS_CACHE_TTL_MS
    ) {
      books = new Map(cached.rawBooks.map((b) => [b.bookId, { ...b }]))
    } else {
      const json = await this.requestWeReadJson(path, `${WEREAD_API_ORIGIN}/user/notebooks`, { budget, locale })
      if (!Array.isArray(json.books)) throw new Error(translate(locale, 'host.weread.incompleteNotebooks'))
      books = new Map<string, WeReadRemoteBookItem>()
      for (const row of rows(json.books)) {
        const book = parseBookRow({ ...row, refMpInfos: row.refMpInfos ?? json.refMpInfos })
        if (book) books.set(book.bookId, book)
      }
      if (includeShelf) {
        const auth = await this.loadAuth(path)
        const vid = auth?.vid ?? auth?.cookies.wr_vid ?? ''
        const shelf = await this.requestWeReadJson(
          path,
          `${WEREAD_WEB_ORIGIN}/web/shelf/sync?userVid=${encodeURIComponent(vid)}`,
          { optional: !options.full, budget, locale },
        )
        if (options.full && !Array.isArray(shelf.books)) throw new Error(translate(locale, 'host.weread.incompleteShelf'))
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
            notebook.lastReadAt = Math.max(notebook.lastReadAt ?? 0, book.lastReadAt ?? 0) || undefined
            if (book.readUpdateTime && book.readUpdateTime > (notebook.readUpdateTime ?? 0)) notebook.readUpdateTime = book.readUpdateTime
          } else {
            books.set(book.bookId, book)
          }
        }
      }
      this.notebooksCache.set(path, {
        at: Date.now(),
        includeShelf,
        accountVid,
        rawBooks: [...books.values()].map((b) => ({ ...b })),
      })
    }

    const existing = new Map((await store.listArchives()).filter((a) => a.wereadMeta?.accountVid === accountVid)
      .map((a) => [a.sourceUrl, a]))
    for (const book of books.values()) {
      const archive = existing.get(`weread://book-id/${encodeURIComponent(book.bookId)}`)
      const watermark = syncWatermark(book)
      book.syncStatus = !archive ? 'new'
        : watermark !== undefined && archive.wereadMeta?.watermark === watermark
          && !needsBookProgress(book.bookId, archive.wereadMeta)
          && !needsAccountAvatar(book.bookId, archive.wereadMeta)
          && !needsDoodleBackfill(book, archive.wereadMeta) ? 'current' : 'updated'
    }
    return [...books.values()].sort((a, b) => (b.readUpdateTime ?? 0) - (a.readUpdateTime ?? 0))
  }

  private async fetchBookProgress(libraryPath: string, bookId: string, budget: RenewalBudget, locale: LocaleId = 'zh-CN'): Promise<JsonObject> {
    const response = await this.requestWeReadJson(
      libraryPath,
      `${WEREAD_WEB_ORIGIN}/web/book/getProgress?bookId=${encodeURIComponent(bookId)}`,
      { optional: true, budget, locale },
    )
    return { ...response, ...obj(response.book) }
  }

  private async fetchAccountAvatar(libraryPath: string, bookId: string, budget: RenewalBudget, locale: LocaleId = 'zh-CN'): Promise<string | null> {
    const response = await this.requestWeReadJson(
      libraryPath, `${WEREAD_WEB_ORIGIN}/web/mp/cover?bookId=${encodeURIComponent(bookId)}`,
      { optional: true, budget, locale },
    )
    return str(obj(response.coverBoxInfo ?? obj(response.data).coverBoxInfo).mp_avatar) ?? null
  }

  private async fetchBookReviews(libraryPath: string, encodedBookId: string, budget: RenewalBudget, locale: LocaleId = 'zh-CN'): Promise<JsonObject[]> {
    const url = `${WEREAD_API_ORIGIN}/review/list?bookId=${encodedBookId}&listType=11&mine=1&synckey=0`
    const first = await this.requestWeReadJson(libraryPath, url, { budget, locale })

    const reviews: JsonObject[] = []
    const reviewIds = new Set<string>()
    const cursors = new Set<number>()
    let page = first
    for (;;) {
      const raw = page.reviews ?? page.updated
      if (!Array.isArray(raw)) throw new Error(translate(locale, 'host.weread.incompleteReviewsList'))
      const pageRows = rows(raw)
      if (pageRows.length !== raw.length || pageRows.some((row) => !Object.keys(row).length)) {
        throw new Error(translate(locale, 'host.weread.incompleteReviewRow'))
      }
      for (const review of pageRows) {
        const id = String(review.reviewId ?? obj(review.review).reviewId ?? '')
        if (id && reviewIds.has(id)) continue
        if (id) reviewIds.add(id)
        reviews.push(review)
      }
      if (!(page.hasMore === true || number(page.hasMore) === 1)) {
        if ((number(first.totalCount) ?? 0) > reviews.length) {
          throw new Error(translate(locale, 'host.weread.incompleteReviewCount'))
        }
        return reviews
      }
      const last = pageRows.at(-1)
      const cursor = number(page.maxIdx ?? last?.reviewIdx ?? obj(last?.review).reviewIdx)
      if (cursor === undefined || cursors.has(cursor) || cursors.size >= 30) {
        throw new Error(translate(locale, 'host.weread.incompleteReviewPagination'))
      }
      cursors.add(cursor)
      await wait(1200, undefined, { signal: budget.signal })
      page = await this.requestWeReadJson(libraryPath, `${url}&maxIdx=${cursor}&count=20`, { budget, locale })
    }
  }

  async fetchBookPreview(
    libraryPath: string,
    bookId: string,
    fallbackMeta?: Partial<WeReadRemoteBookItem>,
    budget: RenewalBudget = { used: false },
    full = false,
    locale: LocaleId = 'zh-CN',
  ): Promise<WeReadRemoteBookPreview> {
    const cleanId = bookId.trim()
    if (!/^[\w-]{1,128}$/.test(cleanId)) throw new Error(translate(locale, 'host.weread.invalidBookId'))
    const state = await this.readSyncState(libraryPath)
    if (state.pauseReason) throw new WeReadPauseError(state.pauseReason)
    const encoded = encodeURIComponent(cleanId)
    const kind = cleanId.startsWith('MP_WXS_') ? 'article' : 'book'
    // The book-information route returns a session error for some official-account IDs.
    // Their article metadata comes from the notebook and bookmark responses.
    const info = kind === 'book' ? await this.requestWeReadJson(
      libraryPath, `${WEREAD_WEB_ORIGIN}/web/book/readInfo?bookId=${encoded}`, { optional: true, budget, locale },
    ) : {}
    const hasNotes = full || fallbackMeta?.noteCount !== 0
    const bmJson = hasNotes ? await this.requestWeReadJson(
      libraryPath, `${WEREAD_API_ORIGIN}/book/bookmarklist?bookId=${encoded}`, { budget, locale },
    ) : {}
    const bookmarkList = bmJson.updated ?? bmJson.bookmarks
    const rawBookmarks = rows(bookmarkList)
    if (hasNotes && (!Array.isArray(bookmarkList) || rawBookmarks.length !== bookmarkList.length ||
      bmJson.hasMore === true || number(bmJson.hasMore) === 1 ||
      (number(bmJson.totalCount) ?? 0) > rawBookmarks.length ||
      rawBookmarks.some((bookmark) => !str(bookmark.markText)))) {
      throw new Error(translate(locale, 'host.weread.incompleteBookmarks'))
    }
    const rawReviews = hasNotes ? await this.fetchBookReviews(libraryPath, encoded, budget, locale) : []
    if (hasNotes && (fallbackMeta?.noteCount ?? 0) > 0 && !rawBookmarks.length && !rawReviews.length) {
      throw new Error(translate(locale, 'host.weread.emptyBookDetail'))
    }
    const chJson: JsonObject = kind === 'book' && (rawBookmarks.length > 0 || rawReviews.length > 0)
      ? await this.requestWeReadJson(libraryPath, `${WEREAD_API_ORIGIN}/book/chapterInfos`, {
        budget, optional: true, locale, body: { bookIds: [cleanId], synckeys: [0], teenmode: 0 },
      }).catch((error: unknown) => {
        if (error instanceof WeReadPauseError) throw error
        return {}
      })
      : {}
    const bookMeta = { ...obj(info.bookInfo ?? info.book), ...obj(bmJson.book) }
    const liveProgress = kind === 'book' ? await this.fetchBookProgress(libraryPath, cleanId, budget, locale) : {}
    const progressInfo: JsonObject = {
      ...info,
      ...obj(info.readInfo ?? info.bookReadInfo ?? info.readingStat),
      ...obj(info.bookProgress ?? info.readProgress),
      ...liveProgress,
      ...(liveProgress.progress !== undefined ? { readingProgress: liveProgress.progress } : {}),
    }
    const article = findArticle(bmJson.refMpInfos ?? info.refMpInfos ?? bookMeta.refMpInfos, cleanId)
    const title = str(article.title ?? article.articleTitle ?? bookMeta.title) ?? fallbackMeta?.title ?? translate(locale, 'host.weread.defaultBookTitle')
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
      bookId: cleanId, kind, accountVid: budget.accountVid,
      ...(category ? { category } : {}),
      ...readBookMetrics(progressInfo, fallbackMeta),
      ...(kind === 'book' ? { progressCheckedAt: Date.now() } : {}),
      ...(readerUrl ? { readerUrl } : {}),
      ...(fallbackMeta ? { watermark: syncWatermark(fallbackMeta) } : {}),
    }
    const byDay = readDaySeconds(progressInfo.readingSecondsByDay ?? progressInfo.dailyReading ?? progressInfo.dailyReadTime)

    // Build chapterUid -> { title, canonical book order (1-based) } lookup maps.
    // Prefer `/book/chapterInfos` full table of contents order first so chapters strictly follow front-to-back book order
    // and never fall back to non-monotonic random `chapterUid` hashes.
    const chapterMap = new Map<number, string>()
    const chapterIdxMap = new Map<number, number>()
    if (Array.isArray(chJson.data) && chJson.data[0] && typeof chJson.data[0] === 'object') {
      const updated = (chJson.data[0] as { updated?: unknown[] }).updated
      if (Array.isArray(updated)) {
        for (let idx = 0; idx < updated.length; idx++) {
          const c = updated[idx]
          if (c && typeof c === 'object') {
            const co = c as Record<string, unknown>
            const uid = Number(co.chapterUid)
            const cTitle = String(co.title || '').trim()
            if (Number.isFinite(uid)) {
              if (cTitle) chapterMap.set(uid, cTitle)
              chapterIdxMap.set(uid, idx + 1)
            }
          }
        }
      }
    }
    if (Array.isArray(bmJson.chapters)) {
      for (let idx = 0; idx < bmJson.chapters.length; idx++) {
        const c = bmJson.chapters[idx]
        if (c && typeof c === 'object') {
          const co = c as Record<string, unknown>
          const uid = Number(co.chapterUid)
          const cIdx = number(co.chapterIdx)
          const cTitle = String(co.title || '').trim()
          if (Number.isFinite(uid)) {
            if (cTitle && !chapterMap.has(uid)) chapterMap.set(uid, cTitle)
            if (!chapterIdxMap.has(uid)) {
              chapterIdxMap.set(
                uid,
                cIdx !== undefined && cIdx >= 0 && cIdx < 10_000 ? cIdx : idx + 1,
              )
            }
          }
        }
      }
    }

    const resolveCanonicalChapterIdx = (
      explicitIdx: number | undefined,
      chapterUid: number | undefined,
      chapterTitle: string | undefined,
    ): number | undefined => {
      if (chapterUid !== undefined && chapterIdxMap.has(chapterUid)) return chapterIdxMap.get(chapterUid)
      if (explicitIdx !== undefined && explicitIdx >= 0 && explicitIdx < 10_000) return explicitIdx
      return inferChapterOrderFromTitle(chapterTitle)
    }

    const entries: WeReadRemoteBookPreview['entries'] = []
    for (const raw of rawBookmarks) {
      if (!raw || typeof raw !== 'object') continue
      const b = raw as Record<string, unknown>
      const quote = String(b.markText || '').trim()
      if (!quote) continue
      const chapterUid = number(b.chapterUid)
      const chapter =
        (chapterUid !== undefined ? chapterMap.get(chapterUid) : undefined) ||
        (typeof b.chapterName === 'string' ? b.chapterName.trim() : '') ||
        undefined
      const chapterIdx = resolveCanonicalChapterIdx(number(b.chapterIdx), chapterUid, chapter)
      const wereadRange = str(b.range)
      const created = timestamp(b.createTime)
      // WeRead's web reader defines colorStyle 1–5 as red, purple, blue, green, yellow.
      const color = (['red', 'purple', 'blue', 'green', 'yellow'] as const)[(number(b.colorStyle) ?? 0) - 1]
      const style = (['underline', 'highlight', 'wavy'] as const)[number(b.style) ?? -1]
      entries.push({
        bookmarkId: b.bookmarkId === undefined ? undefined : String(b.bookmarkId),
        quote,
        chapter,
        chapterUid,
        ...(chapterIdx !== undefined ? { chapterIdx } : {}),
        ...(wereadRange ? { wereadRange } : {}),
        ...(created ? { remoteCreatedAt: created } : {}),
        remoteUpdatedAt: timestamp(b.updateTime ?? b.userEditTime) ?? created,
        timestamp: created ? new Date(created).toISOString().slice(0, 10) : undefined,
        color,
        style,
      })
    }

    const cleanWeReadText = (value: unknown): string => String(value ?? '').replace(/\uFFFC/g, '').trim()
    const bookReviews: NonNullable<WeReadRemoteBookPreview['bookReviews']> = []
    const rating = number(progressInfo.star ?? progressInfo.stars ?? progressInfo.rating)
    if (rating && rating <= 5) bookReviews.push({ text: '', stars: rating })
    let reviewCount = 0
    let doodleCount = 0
    for (const raw of rawReviews) {
      if (!raw || typeof raw !== 'object') continue
      const outer = raw as Record<string, unknown>
      const r = (outer.review && typeof outer.review === 'object' ? outer.review : outer) as Record<string, unknown>
      const pencil = obj(r.pencilNote)
      const rawPencilUrl = str(pencil.imageUrl)
      const pencilImageUrl = rawPencilUrl && /^https?:\/\//i.test(rawPencilUrl)
        ? rawPencilUrl.replace(/^http:/i, 'https:')
        : undefined
      const pencilImageWidth = number(pencil.imageWidth)
      const pencilImageHeight = number(pencil.imageHeight)
      const abstractText = cleanWeReadText(r.abstract)
      const contextText =
        cleanWeReadText(r.contextAbstract) ||
        cleanWeReadText(pencil.contextAbstract) ||
        cleanWeReadText(pencil.abstract)
      const thought = cleanWeReadText(r.content)
      const stars = number(r.star ?? r.stars ?? r.rating ?? r.score)
      if (!pencilImageUrl && (r.isBookReview === true || (number(r.newRatingLevel) ?? 0) > 0 || number(r.type ?? outer.type) === 4 ||
        (!abstractText && !number(r.chapterUid) && stars !== undefined && stars > 0))) {
        if (thought || stars) bookReviews.push({ text: thought, stars: stars && stars <= 5 ? stars : undefined })
        continue
      }
      if (!abstractText && !thought && !pencilImageUrl) continue
      const reviewId = String(r.reviewId || outer.reviewId || '').trim() || undefined
      const chapterUid = number(r.chapterUid)
      const wereadRange = str(r.range ?? pencil.range)
      const chapter =
        (chapterUid !== undefined ? chapterMap.get(chapterUid) : undefined) ||
        (typeof r.chapterTitle === 'string' ? r.chapterTitle.trim() : '') ||
        (typeof r.chapterName === 'string' ? r.chapterName.trim() : '') ||
        undefined
      const chapterIdx = resolveCanonicalChapterIdx(number(r.chapterIdx), chapterUid, chapter)
      const rawCreateTs = timestamp(r.createTime ?? pencil.updateTime)
      const rawUpdateTs = timestamp(r.userEditTime ?? pencil.updateTime ?? r.createTime)
      const created = rawUpdateTs ?? rawCreateTs
      const createTime = created ? new Date(created).toISOString().slice(0, 10) : undefined

      if (pencilImageUrl) {
        doodleCount++
        if (thought) reviewCount++
        const fallbackQuote =
          abstractText ||
          contextText ||
          (chapter
            ? translate(locale, 'host.weread.doodleQuoteWithChapter', { chapter })
            : translate(locale, 'host.weread.doodleQuoteDefault'))
        entries.push({
          reviewId,
          quote: fallbackQuote,
          ...(thought ? { thought } : {}),
          chapter,
          chapterUid,
          ...(chapterIdx !== undefined ? { chapterIdx } : {}),
          ...(wereadRange ? { wereadRange } : {}),
          ...(rawCreateTs ? { remoteCreatedAt: rawCreateTs } : {}),
          ...(rawUpdateTs ? { remoteUpdatedAt: rawUpdateTs } : {}),
          timestamp: createTime,
          pencilImageUrl,
          ...(pencilImageWidth ? { pencilImageWidth } : {}),
          ...(pencilImageHeight ? { pencilImageHeight } : {}),
        })
        continue
      }

      reviewCount++
      // Match an unambiguous bookmark, and keep each remote review as a separate comment.
      const candidates = abstractText && thought && reviewId
        ? entries.filter((e) => e.bookmarkId && e.quote === abstractText &&
          (chapterUid === undefined || e.chapterUid === chapterUid) &&
          (!wereadRange || !e.wereadRange || e.wereadRange === wereadRange))
        : []
      const matchedBm = candidates.length === 1 ? candidates[0] : undefined
      if (matchedBm && reviewId) {
        ;(matchedBm.thoughts ??= []).push({ reviewId, content: thought, createdAt: rawCreateTs, updatedAt: rawUpdateTs })
        if (rawUpdateTs && (!matchedBm.remoteUpdatedAt || rawUpdateTs > matchedBm.remoteUpdatedAt)) {
          matchedBm.remoteUpdatedAt = rawUpdateTs
        }
      } else {
        entries.push({
          reviewId,
          quote: abstractText || thought,
          ...(abstractText && thought ? { thought } : !abstractText && thought ? { thought } : {}),
          chapter,
          chapterUid,
          ...(chapterIdx !== undefined ? { chapterIdx } : {}),
          ...(wereadRange ? { wereadRange } : {}),
          ...(rawCreateTs ? { remoteCreatedAt: rawCreateTs } : {}),
          ...(rawUpdateTs ? { remoteUpdatedAt: rawUpdateTs } : {}),
          timestamp: createTime,
        })
      }
    }

    // Sort merged bookmarks, thoughts, and Pencil/Doodle page snapshots strictly in canonical book reading order:
    // 1) Chapter table-of-contents order (`chapterIdx` ascending)
    // 2) In-chapter character offset (`wereadRange` start ascending) so text highlights & doodles interleave naturally
    // 3) Pure full-page doodles without character range fall back to ascending `remoteCreatedAt`
    const indexedEntries = entries.map((item, origIdx) => ({
      item,
      origIdx,
      chOrder: item.chapterIdx ?? inferChapterOrderFromTitle(item.chapter) ?? Number.MAX_SAFE_INTEGER,
      rangeStart: parseWeReadRangeOffsets(item.wereadRange)?.start,
    }))
    indexedEntries.sort((a, b) => {
      if (a.chOrder !== b.chOrder) return a.chOrder - b.chOrder
      if (a.item.chapter && b.item.chapter && a.item.chapter !== b.item.chapter) {
        return a.origIdx - b.origIdx
      }
      if (a.rangeStart !== undefined && b.rangeStart !== undefined && a.rangeStart !== b.rangeStart) {
        return a.rangeStart - b.rangeStart
      }
      if (a.rangeStart !== undefined && b.rangeStart === undefined) return -1
      if (a.rangeStart === undefined && b.rangeStart !== undefined) return 1
      const tsA = a.item.remoteCreatedAt ?? a.item.remoteUpdatedAt ?? Number.MAX_SAFE_INTEGER
      const tsB = b.item.remoteCreatedAt ?? b.item.remoteUpdatedAt ?? Number.MAX_SAFE_INTEGER
      if (tsA !== tsB) return tsA - tsB
      return a.origIdx - b.origIdx
    })
    const orderedEntries = indexedEntries.map((x) => x.item)

    const chapters = new Set(orderedEntries.map((e) => e.chapter).filter(Boolean))
    return {
      bookId: cleanId,
      title,
      author,
      cover,
      chapterCount: Math.max(orderedEntries.length > 0 ? 1 : 0, chapters.size, chapterMap.size),
      bookmarkCount: rawBookmarks.length,
      reviewCount,
      doodleCount,
      metadata,
      bookReviews,
      readingSecondsByDay: byDay,
      notesComplete: hasNotes,
      entries: orderedEntries,
    }
  }

  private async readSyncState(path: string): Promise<WeReadSyncState> {
    try {
      return { ...DEFAULT_SYNC, ...JSON.parse(await readFile(join(path, WEREAD_SYNC_REL), 'utf8')) }
    } catch {
      return { ...DEFAULT_SYNC }
    }
  }

  private updateSyncState(
    path: string,
    update: (state: WeReadSyncState) => WeReadSyncState,
    locale: LocaleId = 'zh-CN',
  ): Promise<WeReadSyncState> {
    const pending = this.syncStateWrite.then(async () => {
      if (existsSync(join(path, '.obsidian'))) {
        throw new Error(translate(locale, 'host.weread.standaloneOnlyError'))
      }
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

  private async clearSyncPause(path: string, locale: LocaleId = 'zh-CN'): Promise<void> {
    await this.updateSyncState(path, (state) => (state.retryAfterAt ?? 0) > Date.now() ? state : ({
      ...state,
      pauseReason: undefined,
      retryAfterAt: undefined,
      nextRunAt: nextSyncTime(state.schedule, Date.now()),
    }), locale)
  }

  async getSyncStatus(path: string): Promise<WeReadSyncStatus> {
    const { accountVid: _account, bindingId: _binding, readingSecondsByDay, recentManualTimestamps, ...state } = await this.readSyncState(path)
    const auth = await this.loadAuth(path)
    const now = Date.now()
    const recent10m = (recentManualTimestamps ?? []).filter((ts) => now - ts <= MANUAL_GUARD_WINDOW_MS)
    return {
      ...state,
      remoteDeletePolicy: state.remoteDeletePolicy ?? 'ask',
      hasSavedCredentials: Boolean(auth),
      canRecheckAuthorization: isLoginExpiredPauseReason(state.pauseReason) && Boolean(auth),
      dailyReadingAvailable: Boolean(readingSecondsByDay && Object.keys(readingSecondsByDay).length),
      recentManualCount10m: recent10m.length,
    }
  }

  async recheckAuthorization(
    path: string,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }> {
    return this.withSyncLease(path, async () => {
      const state = await this.getSyncStatus(path)
      if (!state.canRecheckAuthorization) {
        throw new Error(state.pauseReason ?? translate(locale, 'host.weread.noNeedRecheck'))
      }
      const catalog = await this.requestWeReadJson(path, `${WEREAD_API_ORIGIN}/user/notebooks`, { budget: { used: true }, locale })
      if (!Array.isArray(catalog.books)) throw new Error(translate(locale, 'host.weread.unverifiableLoginResult'))
      await this.clearSyncPause(path, locale)
      return { session: await this.getSessionStatus(path, locale), sync: await this.getSyncStatus(path) }
    }, undefined, WEREAD_SYNC_REL, locale)
  }

  /**
   * Proactive connection check & single-flight session renewal from Ecosystem Connector or Paused Banner.
   * Supports clearing transient rate-limit pause when `forceResume` is explicitly requested by the user.
   */
  async verifyAndRenewSession(
    path: string,
    options?: { forceResume?: boolean; locale?: LocaleId },
  ): Promise<{ session: WeReadAuthSessionInfo; sync: WeReadSyncStatus }> {
    const locale: LocaleId = options?.locale ?? 'zh-CN'
    return this.withSyncLease(path, async () => {
      const auth = await this.loadAuth(path)
      if (!auth) throw new Error(loginMissingMsg(locale))
      const currentSync = await this.readSyncState(path)
      if ((currentSync.retryAfterAt ?? 0) > Date.now()) throw new WeReadPauseError(currentSync.pauseReason)
      if (currentSync.pauseReason && !isLoginExpiredPauseReason(currentSync.pauseReason) && !options?.forceResume) {
        throw new Error(currentSync.pauseReason)
      }
      const catalog = await this.requestWeReadJson(path, `${WEREAD_API_ORIGIN}/user/notebooks`, {
        budget: { used: false },
        locale,
      })
      if (!Array.isArray(catalog.books)) throw new Error(translate(locale, 'host.weread.unverifiableLoginResult'))
      await this.clearSyncPause(path, locale)
      return { session: await this.getSessionStatus(path, locale), sync: await this.getSyncStatus(path) }
    }, undefined, WEREAD_SYNC_REL, locale)
  }

  async evaluateRateGuard(
    path: string,
    options: { mode: WeReadSyncMode; targetBookCount?: number; wholeShelf?: boolean; locale?: LocaleId },
  ): Promise<WeReadRateGuardWarning> {
    const locale: LocaleId = options.locale ?? 'zh-CN'
    const state = await this.readSyncState(path)
    const now = Date.now()
    const recent10m = (state.recentManualTimestamps ?? []).filter((ts) => now - ts <= MANUAL_GUARD_WINDOW_MS)
    const reasons: string[] = []

    if (state.lastManualSyncAt && now - state.lastManualSyncAt < MANUAL_RAPID_GAP_MS) {
      const secAgo = Math.max(1, Math.round((now - state.lastManualSyncAt) / 1000))
      reasons.push(translate(locale, 'host.weread.guardRapidGap', { seconds: secAgo }))
    }
    if (recent10m.length >= MANUAL_MAX_BURST_10M) {
      reasons.push(translate(locale, 'host.weread.guardRecentBurst', { count: recent10m.length }))
    }
    if (options.mode === 'full') {
      if ((options.targetBookCount ?? 0) >= FULL_SYNC_LARGE_BOOK_THRESHOLD) {
        reasons.push(translate(locale, 'host.weread.guardLargeFullSync', { count: options.targetBookCount ?? 0 }))
      }
      if (
        (options.wholeShelf ?? options.targetBookCount === undefined) &&
        state.lastFullSyncAt &&
        now - state.lastFullSyncAt < FULL_SYNC_COOLDOWN_MS
      ) {
        reasons.push(translate(locale, 'host.weread.guardFullSyncCooldown'))
      }
    }

    return {
      triggered: reasons.length > 0,
      reason:
        reasons.length > 0
          ? translate(locale, 'host.weread.guardWarningBody', {
              reasons: reasons.join(translate(locale, 'host.weread.guardWarningJoiner')),
            })
          : '',
      recentManualCount10m: recent10m.length,
      lastManualSyncAt: state.lastManualSyncAt,
      lastFullSyncAt: state.lastFullSyncAt,
      targetBookCount: options.targetBookCount,
    }
  }

  async recordManualRequestStamp(path: string, isFullAllShelf = false): Promise<void> {
    const now = Date.now()
    await this.updateSyncState(path, (state) => {
      const recent = (state.recentManualTimestamps ?? []).filter((ts) => now - ts <= MANUAL_GUARD_WINDOW_MS)
      recent.push(now)
      return {
        ...state,
        recentManualTimestamps: recent.slice(-24),
        lastManualSyncAt: now,
        ...(isFullAllShelf ? { lastFullSyncAt: now } : {}),
      }
    })
  }

  async resolvePendingRemoteDeletes(
    store: ReadingSpaceVaultStore,
    params: {
      action: 'delete' | 'tag' | 'dismiss'
      archiveId?: string
      forceDeleteProtected?: boolean
    },
  ): Promise<{ removedCount: number; taggedCount: number; sync: WeReadSyncStatus }> {
    const path = store.getLibraryPath()
    return this.withSyncLease(path, async () => {
      const state = await this.readSyncState(path)
      const groups = state.pendingRemoteDeletes ?? []
      const targetGroups = params.archiveId
        ? groups.filter((g) => g.archiveId === params.archiveId)
        : groups
      const remainingGroups = params.archiveId
        ? groups.filter((g) => g.archiveId !== params.archiveId)
        : []

      let removedCount = 0
      let taggedCount = 0
      if (params.action === 'delete' || params.action === 'tag') {
        const targetIds = Array.from(new Set(targetGroups.flatMap((g) => g.highlightIds)))
        if (targetIds.length > 0) {
          const res = await store.resolveWeReadRemoteDeletes(targetIds, params.action, {
            forceDeleteProtected: params.forceDeleteProtected,
          })
          removedCount = res.removedCount
          taggedCount = res.taggedCount
        }
      }

      await this.updateSyncState(path, (cur) => ({
        ...cur,
        pendingRemoteDeletes: remainingGroups.length > 0 ? remainingGroups : undefined,
      }))
      return { removedCount, taggedCount, sync: await this.getSyncStatus(path) }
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

  private async withSyncLease<T>(
    path: string,
    run: () => Promise<T>,
    jobId?: string,
    lockKey = WEREAD_SYNC_REL,
    locale: LocaleId = 'zh-CN',
  ): Promise<T> {
    if (existsSync(join(path, '.obsidian'))) {
      throw new Error(translate(locale, 'host.weread.standaloneOnlyError'))
    }
    const file = join(path, lockKey + '.lock')
    const claims = file + '.claims'
    if ((await readSyncLease(file)).busy) throw new WeReadLeaseBusy(locale)
    await mkdir(claims, { recursive: true, mode: 0o700 })
    const name = process.pid + '-' + randomUUID()
    const claim = join(claims, name)
    await mkdir(claim, { mode: 0o700 })
    try {
      // Publish before scanning. The later claimant must see an earlier, still-held claim.
      // Simultaneous claimants may both defer. Orphan cleanup addresses only immutable names.
      for (const entry of await readdir(claims)) {
        if (entry === name) continue
        const owner = /^(\d+)-[a-f0-9-]{36}$/.exec(entry)
        if (!owner || isSyncOwnerAlive(Number(owner[1]))) throw new WeReadLeaseBusy(locale)
        await rmdir(join(claims, entry)).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error
        })
      }
      const previous = await readSyncLease(file)
      if (previous.busy) throw new WeReadLeaseBusy(locale)
      if (previous.exists) await rm(file, { force: true })
      const lease = await open(file, 'wx', 0o600).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'EEXIST') throw new WeReadLeaseBusy(locale)
        throw error
      })
      try {
        await lease.writeFile([process.pid, jobId ?? '', name].join('\n'))
        return await run()
      } finally {
        await lease.close()
        await rm(file, { force: true })
      }
    } finally {
      await rmdir(claim)
    }
  }

  private readJob(path: string): Promise<WeReadJobRecord | undefined> {
    return readFile(join(path, WEREAD_JOB_REL), 'utf8')
      .then((json) => {
        const job = JSON.parse(json) as WeReadJobRecord
        return job && typeof job.id === 'string' && Array.isArray(job.failures) && Array.isArray(job.updatedBooks) ? job : undefined
      })
      .catch(() => undefined)
  }

  private stopFile(path: string, id: string): string {
    return join(path, WEREAD_JOB_REL + '.stop-' + id)
  }

  async getSyncJob(path: string, locale: LocaleId = 'zh-CN'): Promise<WeReadSyncJobStatus> {
    const [record, lease] = await Promise.all([this.readJob(path), readSyncLease(join(path, WEREAD_SYNC_REL + '.lock'))])
    if (!record) return { busy: lease.busy }
    const { ownerPid, plan, ...job } = record
    if (plan?.bindingId && plan.bindingId !== (await this.readSyncState(path)).bindingId && !lease.busy) return { busy: false }
    const active = job.state === 'running' || job.state === 'stopping'
    if (active && (!lease.busy || lease.pid !== ownerPid || lease.jobId !== job.id)) {
      return {
        busy: lease.busy,
        job: {
          ...job,
          canResume: !!plan,
          state: 'interrupted',
          currentTitle: undefined,
          message: translate(locale, 'host.weread.jobInterruptedMessage'),
        },
      }
    }
    if (active && /^[0-9a-f-]{36}$/i.test(job.id) && existsSync(this.stopFile(path, job.id))) {
      return { busy: true, job: { ...job, state: 'stopping' } }
    }
    return { busy: lease.busy, job }
  }

  async cancelSync(path: string, id: string, locale: LocaleId = 'zh-CN'): Promise<WeReadSyncJobStatus> {
    if (existsSync(join(path, '.obsidian'))) {
      throw new Error(translate(locale, 'host.weread.standaloneOnlyError'))
    }
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error(translate(locale, 'host.weread.invalidJobId'))
    const current = await this.getSyncJob(path, locale)
    if (current.job?.id !== id || !current.busy || current.job.state !== 'running') return current
    const stop = this.stopFile(path, id)
    await writeFile(stop, '', { flag: 'wx', mode: 0o600 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error
    })
    this.activeJobs.get(id)?.controller.abort('stopped')
    const latest = await this.getSyncJob(path, locale)
    if (latest.job?.id !== id || latest.job.state !== 'stopping') await rm(stop, { force: true })
    return latest
  }

  private readonly activeJobs = new Map<string, { controller: AbortController; work: Promise<void> }>()

  async shutdown(): Promise<void> {
    const jobs = [...this.activeJobs.values()]
    for (const job of jobs) job.controller.abort('interrupted')
    await Promise.allSettled(jobs.map(({ work }) => work))
  }

  startSync(
    store: ReadingSpaceVaultStore,
    options: {
      mode: WeReadSyncMode
      bookIds?: string[]
      tags?: string[]
      restoreDismissed?: boolean
      resumeJobId?: string
      scheduled?: { startup: boolean }
      recordManual?: boolean
      locale?: LocaleId
    },
  ): Promise<WeReadSyncJob> {
    const locale: LocaleId = options.locale ?? 'zh-CN'
    const path = store.getLibraryPath(locale)
    const id = randomUUID()
    const controller = new AbortController()
    const signal = controller.signal
    const stop = this.stopFile(path, id)
    const pollStop = () => { if (existsSync(stop)) controller.abort('stopped') }
    const checkStop = () => { pollStop(); signal.throwIfAborted() }

    return new Promise((resolve, reject) => {
      const work = this.withSyncLease(path, async () => {
        checkStop()
        const settings = await this.readSyncState(path)
        if (settings.pauseReason || (settings.retryAfterAt ?? 0) > Date.now()) {
          throw new WeReadPauseError(settings.pauseReason ?? translate(locale, 'host.weread.coolingDown'))
        }
        const auth = await this.loadAuth(path)
        if (!auth) throw new WeReadPauseError(loginMissingMsg(locale))
        const now = Date.now()
        if (options.scheduled && (settings.schedule === 'off' || now - (settings.lastAttemptAt ?? 0) < MIN_SYNC_GAP ||
          (settings.schedule === 'startup' ? !options.scheduled.startup : now < (settings.nextRunAt ?? 0)))) {
          throw new WeReadLeaseBusy(locale)
        }
        const previous = options.resumeJobId ? await this.readJob(path) : undefined
        const previousPlan = previous?.plan
        if (options.resumeJobId && (!previous || previous.id !== options.resumeJobId || !previousPlan ||
          previousPlan.accountVid !== auth.cookies.wr_vid || previousPlan.bindingId !== settings.bindingId ||
          (!previous.canResume && previous.state !== 'running' && previous.state !== 'stopping'))) {
          throw new Error(translate(locale, 'host.weread.cannotResumeJob'))
        }

        const mode = previous?.mode ?? options.mode
        const plan: WeReadJobPlan = previousPlan ?? {
          accountVid: auth.cookies.wr_vid,
          bindingId: settings.bindingId,
          selection: options.bookIds,
          tags: options.tags ?? [],
          restoreDismissed: options.restoreDismissed,
          remoteDeletePolicy: options.scheduled && settings.remoteDeletePolicy === 'ask' ? 'tag' : settings.remoteDeletePolicy ?? 'ask',
          scheduled: !!options.scheduled,
        }
        const already = previous?.updatedBooks ?? []
        let job: WeReadSyncJob = {
          id, mode, state: 'running',
          total: plan.books?.length, processed: already.length, updated: already.length, skipped: previous?.skipped ?? 0,
          highlights: previous?.highlights ?? 0, failures: [], updatedBooks: already,
          startedAt: now, updatedAt: now,
        }
        const report = async (patch: Partial<WeReadSyncJob>) => {
          const next = { ...job, ...patch, updatedAt: Date.now() }
          await writeJobRecord(join(path, WEREAD_JOB_REL), { ...next, ownerPid: process.pid, plan })
          job = next
        }
        const poll = setInterval(pollStop, 150)
        poll.unref()
        try {
          await report({})
          await this.updateSyncState(path, (state) => ({
            ...state, lastAttemptAt: now,
            ...(options.scheduled ? { nextRunAt: nextSyncTime(state.schedule, now) } : {}),
          }), locale)
          if (options.recordManual) await this.recordManualRequestStamp(path, mode === 'full' && !plan.selection?.length)
          resolve(job)
          const full = mode === 'full'
          const budget: RenewalBudget = { used: false, accountVid: plan.accountVid, signal, checkStop }
          if (!plan.books) {
            const selection = plan.selection?.length ? new Set(plan.selection) : undefined
            const catalog = await this.fetchNotebooks(store, { full: full && !selection, forceRefresh: !plan.scheduled, budget, locale })
            await this.addMissingNotebookBooks(store, catalog, budget.accountVid, selection)
            checkStop()
            const selected = selection ? catalog.filter((book) => selection.has(book.bookId)) : catalog
            let changed = full || selection ? selected : selected.filter((book) => book.syncStatus !== 'current')
            if (plan.scheduled) changed = changed.slice(0, 10)
            plan.books = [...new Map(changed.map((book) => [book.bookId, book])).values()]
            await report({ total: plan.books.length, skipped: (selection?.size ?? selected.length) - plan.books.length })
          }
          const completedBooks = new Set(already.map(({ bookId }) => bookId))
          const remaining = plan.books.filter(({ bookId }) => !completedBooks.has(bookId))
          const initialHighlights = job.highlights
          const result = await this.runSync(store, remaining, plan.tags, budget, {
            full,
            forceLiveFetch: !!plan.selection,
            restoreDismissed: plan.restoreDismissed,
            remoteDeletePolicy: plan.remoteDeletePolicy,
            autoScheduled: !!options.scheduled,
            signal,
            locale,
            report: (patch) => report(patch.updatedBooks ? {
              ...patch,
              updated: already.length + (patch.updated ?? 0),
              processed: already.length + (patch.processed ?? 0),
              highlights: initialHighlights + (patch.highlights ?? 0),
              updatedBooks: [...already, ...patch.updatedBooks],
            } : patch),
          })
          checkStop()
          await report({
            state: result.pausedReason ? 'paused' : result.failures.length > 0 && job.updated === 0 ? 'failed' : 'completed',
            canResume: job.updated < plan.books.length,
            message: result.pausedReason,
            currentTitle: undefined,
            finishedAt: Date.now(),
          })
        } catch (error) {
          const stopped = signal.aborted
          await report({
            state: stopped ? signal.reason === 'stopped' ? 'stopped' : 'interrupted'
              : error instanceof WeReadPauseError ? 'paused' : 'failed',
            canResume: !plan.books || job.updated < plan.books.length,
            message: stopped
              ? undefined
              : error instanceof Error
                ? error.message
                : translate(locale, 'host.weread.syncIncomplete'),
            currentTitle: undefined,
            finishedAt: Date.now(),
          })
          reject(error)
        } finally {
          clearInterval(poll)
          await rm(stop, { force: true }).catch(() => {})
        }
      }, id, WEREAD_SYNC_REL, locale).then(() => {}).catch(reject).finally(() => { this.activeJobs.delete(id) })
      this.activeJobs.set(id, { controller, work })
    })
  }

  private async addMissingNotebookBooks(
    store: ReadingSpaceVaultStore,
    catalog: WeReadRemoteBookItem[],
    account: string | undefined,
    selection?: ReadonlySet<string>,
  ): Promise<void> {
    if (!account) return
    const present = new Set(catalog.map((book) => book.bookId))
    for (const archive of await store.listArchives()) {
      const meta = archive.wereadMeta
      if (!meta || meta.accountVid !== account || !archive.sourceUrl?.startsWith('weread://book-id/')) continue
      if (present.has(meta.bookId) || (selection && !selection.has(meta.bookId))) continue
      const hadNotes = Boolean(meta.bookmarkCount || meta.doodleCount || meta.thoughtCount)
      if (!selection && !hadNotes) continue
      // A book can disappear from the notebook list when its last note is removed.
      // Verify both note lists before treating its entries as deleted.
      catalog.push({
        bookId: meta.bookId, title: archive.title, author: archive.author, kind: meta.kind,
        noteCount: 0, bookmarkCount: 0, reviewCount: 0, progress: meta.progress,
        readingSeconds: meta.readingSeconds, syncStatus: 'updated',
      })
      present.add(meta.bookId)
    }
  }

  async syncSelectedBooks(
    store: ReadingSpaceVaultStore,
    books: Array<Partial<WeReadRemoteBookItem> & Pick<WeReadRemoteBookItem, 'bookId'>>,
    tags: string[] = [],
    locale: LocaleId = 'zh-CN',
  ): Promise<WeReadSyncBatchResult> {
    const path = store.getLibraryPath(locale)
    return this.withSyncLease(path, async () => {
      const state = await this.readSyncState(path)
      if (state.pauseReason) throw new WeReadPauseError(state.pauseReason)
      return this.runSync(store, books, tags, { used: false }, {
        remoteDeletePolicy: state.remoteDeletePolicy ?? 'ask',
        locale,
      })
    }, undefined, WEREAD_SYNC_REL, locale)
  }

  private async runSync(
    store: ReadingSpaceVaultStore,
    books: Array<Partial<WeReadRemoteBookItem> & Pick<WeReadRemoteBookItem, 'bookId'>>,
    tags: string[],
    budget: RenewalBudget,
    options: {
      full?: boolean
      forceLiveFetch?: boolean
      restoreDismissed?: boolean
      autoScheduled?: boolean
      remoteDeletePolicy?: WeReadRemoteDeletePolicy
      signal?: AbortSignal
      locale?: LocaleId
      report?: (patch: Partial<WeReadSyncJob>) => Promise<void>
    } = {},
  ): Promise<WeReadSyncBatchResult> {
    const { signal, full, forceLiveFetch, restoreDismissed, autoScheduled, report } = options
    const locale: LocaleId = options.locale ?? 'zh-CN'
    const path = store.getLibraryPath(locale)
    const results: WeReadImportResult[] = []
    const failures: WeReadSyncBatchResult['failures'] = []
    const newlyDetectedDeletes: WeReadPendingRemoteDeleteGroup[] = []
    const comparedArchives = new Set<string>()
    let pausedReason: string | undefined
    const daySeconds: Record<string, number> = {}
    const byId = [...new Map(books.map((book) => [book.bookId, book])).values()]
    const accountVid = await this.boundAccount(store, locale)
    budget.accountVid ??= accountVid
    const existing = new Map((await store.listArchives()).filter((a) => a.wereadMeta?.accountVid === accountVid)
      .map((archive) => [archive.sourceUrl, archive]))
    if (byId.length && !report) await this.updateSyncState(path, (state) => ({ ...state, lastAttemptAt: Date.now() }), locale)
    let previousRemoteFinishedAt = 0
    for (const book of byId) {
      signal?.throwIfAborted()
      if (autoScheduled && (await this.readSyncState(path)).schedule === 'off') {
        pausedReason = translate(locale, 'host.weread.scheduledDisabled')
        break
      }

      const archive = existing.get(`weread://book-id/${encodeURIComponent(book.bookId)}`)
      const watermark = syncWatermark(book)
      const stable = !forceLiveFetch && archive && watermark !== undefined && archive.wereadMeta?.watermark === watermark
        && !needsDoodleBackfill(book, archive.wereadMeta)
      const avatarNeeded = needsAccountAvatar(book.bookId, archive?.wereadMeta)
        || Boolean(full && book.bookId.startsWith('MP_WXS_') && !archive?.wereadMeta?.avatarCached)
      const emptyNotes = Boolean(full && !forceLiveFetch && book.noteCount === 0 && hasEmptySyncedNotes(archive?.wereadMeta))
      const unexpectedEmptyNotes = book.noteCount === 0 && Boolean(
        archive?.wereadMeta?.bookmarkCount || archive?.wereadMeta?.thoughtCount || archive?.wereadMeta?.doodleCount,
      )
      const progressOnly = !full && !forceLiveFetch && stable && needsBookProgress(book.bookId, archive.wereadMeta)
      const avatarOnly = !full && !forceLiveFetch && avatarNeeded && (stable || unexpectedEmptyNotes)
      const metadataOnly = Boolean(archive && (emptyNotes || progressOnly || avatarOnly))
      const useProgress = metadataOnly && !book.bookId.startsWith('MP_WXS_') && (emptyNotes || progressOnly)
      const progressFromShelf = book.progress !== undefined && book.readingSeconds !== undefined
      const usesNetwork = !metadataOnly || avatarNeeded || (useProgress && !progressFromShelf)
      if (usesNetwork && previousRemoteFinishedAt) {
        const interval = byId.length > 5 ? 2500 : 1200
        const remaining = previousRemoteFinishedAt + interval - Date.now()
        if (remaining > 0) await wait(remaining, undefined, { signal })
      }
      const committed = results.length
      let incompleteDoodle = false
      await report?.({ currentTitle: book.title })
      try {
        if (archive && metadataOnly) {
          const metrics = useProgress && !progressFromShelf ? await this.fetchBookProgress(path, book.bookId, budget, locale) : {}
          const avatar = avatarNeeded ? await this.fetchAccountAvatar(path, book.bookId, budget, locale) : undefined
          signal?.throwIfAborted()
          let updated = archive
          if (emptyNotes || useProgress || tags.length > 0) {
            updated = await store.refreshWeReadArchiveProgress(archive.id, book.bookId, {
              ...readBookMetrics(metrics, book),
              ...(book.category ? { category: book.category } : {}),
              ...(watermark !== undefined ? { watermark } : {}),
              ...(useProgress ? { progressCheckedAt: Date.now() } : {}),
            }, tags, { title: book.title ?? archive.title, author: book.author, locale })
          }
          if (avatar !== undefined) updated = await store.refreshWeReadAccountAvatar(updated, book.bookId, avatar, signal, locale)
          results.push({ archive: updated, importedHighlights: 0, thoughtCount: 0, chapterCount: updated.wereadMeta?.chapterCount ?? 0 })
        } else {
          const requiresNotes = Boolean(full || forceLiveFetch || (archive && !hasEmptySyncedNotes(archive.wereadMeta)))
          const preview = await this.fetchBookPreview(path, book.bookId, book, budget, requiresNotes, locale)
          if (preview.metadata && watermark !== undefined) preview.metadata.watermark = watermark
          const avatar = avatarNeeded ? await this.fetchAccountAvatar(path, book.bookId, budget, locale).catch((error: unknown) => {
            if (error instanceof WeReadPauseError) throw error
            return undefined
          }) : undefined
          signal?.throwIfAborted()

          const configuredPolicy = options.remoteDeletePolicy ?? 'ask'
          const effectivePolicy: WeReadRemoteDeletePolicy = autoScheduled && configuredPolicy === 'ask'
            ? 'tag'
            : configuredPolicy

          const imported = await store.importWeReadOnlineBook(preview, tags, full, {
            restoreDismissed: Boolean(restoreDismissed),
            remoteDeletePolicy: effectivePolicy,
            signal,
            locale,
          })
          incompleteDoodle = imported.archive.wereadMeta?.doodleChecked === false &&
            preview.entries.some(({ pencilImageUrl }) => Boolean(pencilImageUrl))
          if (preview.notesComplete) comparedArchives.add(imported.archive.id)
          if (imported.remoteDeletedIds?.length) {
            newlyDetectedDeletes.push({
              archiveId: imported.archive.id,
              bookId: book.bookId,
              bookTitle: imported.archive.title,
              highlightIds: imported.remoteDeletedIds,
              protectedHighlightIds: imported.protectedRemoteDeletedIds ?? [],
              detectedAt: Date.now(),
            })
          }
          if (avatar !== undefined) {
            try {
              imported.archive = await store.refreshWeReadAccountAvatar(imported.archive, book.bookId, avatar, signal, locale)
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
          await this.pause(path, error, locale)
          if (!results.length) throw error
          pausedReason = error.message
          break
        }
        failures.push({
          bookId: book.bookId,
          title: book.title || translate(locale, 'host.weread.defaultBookTitleFailure'),
          message: error instanceof Error ? error.message : translate(locale, 'host.weread.syncFailedFallback'),
        })
      } finally {
        if (usesNetwork) previousRemoteFinishedAt = Date.now()
      }
      if (results.length > committed) {
        const result = results[results.length - 1]
        const detected = newlyDetectedDeletes.find(({ archiveId }) => archiveId === result.archive.id)
        await this.updateSyncState(path, (state) => {
          const byArchive = new Map((state.pendingRemoteDeletes ?? []).map((group) => [group.archiveId, group]))
          if (detected) byArchive.set(detected.archiveId, detected)
          else if (comparedArchives.has(result.archive.id)) byArchive.delete(result.archive.id)
          const pending = [...byArchive.values()]
          const days = { ...state.readingSecondsByDay }
          for (const [date, seconds] of Object.entries(daySeconds)) days[date] = Math.max(days[date] ?? 0, seconds)
          return {
            ...state, lastSyncedAt: Date.now(),
            pendingRemoteDeletes: pending.length ? pending : undefined,
            readingSecondsByDay: Object.fromEntries(Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).slice(-120)),
          }
        })
      }
      if (incompleteDoodle) signal?.throwIfAborted()
      await report?.({
        currentTitle: undefined,
        processed: results.length + failures.length,
        updated: results.length,
        highlights: results.reduce((sum, result) => sum + result.importedHighlights, 0),
        pendingRemoteDeleteCount: newlyDetectedDeletes.reduce((sum, g) => sum + g.highlightIds.length, 0) || undefined,
        taggedRemoteDeleted: results.reduce((sum, r) => sum + (r.taggedRemoteDeletedCount ?? 0), 0) || undefined,
        removedRemoteDeleted: results.reduce((sum, r) => sum + (r.removedRemoteDeletedCount ?? 0), 0) || undefined,
        failures,
        updatedBooks: results.flatMap(({ archive }) => archive.wereadMeta
          ? [{ bookId: archive.wereadMeta.bookId, progress: archive.wereadMeta.progress }] : []),
      })
    }
    return {
      results,
      failures,
      pausedReason,
      totalBooks: results.length,
      totalHighlights: results.reduce((sum, result) => sum + result.importedHighlights, 0),
      totalThoughts: results.reduce((sum, result) => sum + result.thoughtCount, 0),
      ...(newlyDetectedDeletes.length ? { pendingRemoteDeletes: newlyDetectedDeletes } : {}),
    }
  }

  private async pause(path: string, error: string | WeReadPauseError, locale: LocaleId = 'zh-CN'): Promise<void> {
    const retryAfterAt = typeof error === 'string' ? undefined : error.retryAfterAt
    await this.updateSyncState(path, (state) => {
      if ((state.retryAfterAt ?? 0) > Math.max(Date.now(), retryAfterAt ?? 0)) return state
      return { ...state, pauseReason: typeof error === 'string' ? error : error.message, retryAfterAt, nextRunAt: undefined }
    }, locale)
  }

  startAutoSync(getStore: () => ReadingSpaceVaultStore | null): () => void {
    let running = false
    let disposed = false
    const tick = async (atStartup: boolean) => {
      if (running || disposed) return
      running = true
      try {
        const store = getStore()
        if (!store) return
        const path = store.getLibraryPath()
        const state = await this.readSyncState(path)
        const now = Date.now()
        if (state.schedule === 'off' || state.pauseReason ||
          now - (state.lastAttemptAt ?? 0) < MIN_SYNC_GAP || !(await this.loadAuth(path))) return
        if (state.schedule === 'startup' ? !atStartup : now < (state.nextRunAt ?? 0)) return
        if (!disposed) await this.startSync(store, { mode: 'incremental', scheduled: { startup: atStartup } })
      } catch {
        // The next tick uses the persisted schedule and pause state.
      } finally {
        running = false
      }
    }
    void tick(true)
    const timer = setInterval(() => void tick(false), 60_000)
    timer.unref()
    return () => { disposed = true; clearInterval(timer) }
  }
}
