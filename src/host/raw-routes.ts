import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readEpubAssetBytes } from '../core/epub-service.ts'
import { resolveRequestLocale, translate, type LocaleId } from '../i18n/engine.ts'
import { readJsonBody, writeJson } from './bridge-server.ts'
import type { ReadingSpaceChatActions } from './chat-actions.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'
import type { DshNativeQueryRuntime } from './dsh-query-service.ts'
import { synthesizeTtsAudioBuffer } from './tts-service.ts'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
// In bundled `lib/index.js`, `../assets` is `<pkgRoot>/assets`; in dev `src/host/raw-routes.ts`, `../../assets` is `<pkgRoot>/assets`.
const ASSETS_CANDIDATE_DIRS = [
  resolve(MODULE_DIR, '../assets'),
  resolve(MODULE_DIR, '../../assets'),
]

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
}

/**
 * Stream a local file with full HTTP `Range: bytes=start-end` (`206 Partial Content`) support
 * so large 100MB+ academic PDFs open instantaneously in `pdfjs-dist` without full-file buffering.
 */
async function streamLocalFileWithRange(
  absPath: string,
  req: IncomingMessage,
  res: ServerResponse,
  overrideMime?: string,
): Promise<void> {
  if (!existsSync(absPath)) {
    writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'File not found' } })
    return
  }
  const info = await stat(absPath)
  const total = info.size
  const contentType = overrideMime || MIME_BY_EXT[extname(absPath).toLowerCase()] || 'application/octet-stream'
  const rangeHeader = req.headers.range

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.slice(6).split('-')
    let start = startStr ? parseInt(startStr, 10) : 0
    let end = endStr ? parseInt(endStr, 10) : total - 1
    if (Number.isNaN(start)) start = 0
    if (Number.isNaN(end) || end >= total) end = total - 1
    if (start < 0 || start > end || start >= total) {
      res.writeHead(416, { 'content-range': `bytes */${total}` })
      res.end()
      return
    }
    const chunkLen = end - start + 1
    res.writeHead(206, {
      'content-type': contentType,
      'accept-ranges': 'bytes',
      'content-range': `bytes ${start}-${end}/${total}`,
      'content-length': String(chunkLen),
      'cache-control': 'private, max-age=60',
    })
    createReadStream(absPath, { start, end }).pipe(res)
    return
  }

  res.writeHead(200, {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'content-length': String(total),
    'cache-control': 'private, max-age=60',
  })
  createReadStream(absPath).pipe(res)
}

export async function handleBundledAssetRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    writeJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'GET required' } })
    return
  }
  const url = new URL(req.url ?? '/', 'http://dsh.internal')
  const rel = decodeURIComponent(url.pathname.slice('/readingspace/assets/'.length)).replace(/^\/+/, '')
  if (!rel || rel.includes('..')) {
    writeJson(res, 400, { ok: false, error: { code: 'BAD_PATH', message: 'Invalid asset path' } })
    return
  }
  // Resolve from `<pkgRoot>/assets` whether running bundled (`lib/index.js`) or unbundled (`src/host/raw-routes.ts`)
  const resolvedTarget =
    ASSETS_CANDIDATE_DIRS.map((dir) => resolve(dir, rel)).find((p) => existsSync(p)) ??
    resolve(ASSETS_CANDIDATE_DIRS[0], rel)
  await streamLocalFileWithRange(resolvedTarget, req, res)
}

export async function handleRawContentRoute(
  configMgr: ReadingSpaceConfigManager,
  req: IncomingMessage,
  res: ServerResponse,
  chatActions: ReadingSpaceChatActions,
  locale?: LocaleId,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://dsh.internal')
  const sub = url.pathname.slice('/readingspace/raw/'.length)
  const store = configMgr.getStore()
  const reqLocale = locale ?? resolveRequestLocale(req.headers, configMgr.getConfig().language)

  try {
    if (sub === 'chat-pdf' && req.method === 'POST') {
      const abort = new AbortController()
      res.once('close', () => { if (!res.writableEnded) abort.abort() })
      const length = req.headers['content-length']
      const action = await chatActions.apply(url.searchParams.get('id'), {
        kind: 'import_pdf',
        title: url.searchParams.get('title'),
        tags: url.searchParams.getAll('tag'),
      }, abort.signal, {
        name: url.searchParams.get('name') ?? '',
        bytes: length === undefined ? undefined : Number(length),
        data: req.iterator({ destroyOnReturn: false }),
      }, reqLocale).finally(() => req.resume())
      writeJson(res, 200, { ok: true, value: action })
      return
    }

    // 1. `GET /readingspace/raw/file?target=<archiveIdOrRelPath>&asset=<optionalRelativeImage>`
    if (sub === 'file' && (req.method === 'GET' || req.method === 'HEAD')) {
      const target = url.searchParams.get('target')?.trim() || ''
      const relAsset = url.searchParams.get('asset')?.trim() || ''
      if (!target) {
        writeJson(res, 400, { ok: false, error: { code: 'MISSING_TARGET', message: 'target query required' } })
        return
      }
      const { relPath, absPath } = await store.resolveArchiveFile(target)
      const finalAbs = relAsset ? await store.resolveRelativeAssetPath(relPath, relAsset) : absPath
      await streamLocalFileWithRange(finalAbs, req, res)
      return
    }

    // 2. `GET /readingspace/raw/epub/<archiveId>/<zipInternalPath...>`
    if (sub.startsWith('epub/') && req.method === 'GET') {
      const rest = sub.slice('epub/'.length)
      const slashIdx = rest.indexOf('/')
      if (slashIdx <= 0) {
        writeJson(res, 400, { ok: false, error: { code: 'BAD_EPUB_ASSET', message: 'Missing epub asset path' } })
        return
      }
      const archiveId = decodeURIComponent(rest.slice(0, slashIdx))
      const zipRelPath = rest
        .slice(slashIdx + 1)
        .split('/')
        .map(decodeURIComponent)
        .join('/')
      const { absPath } = await store.resolveArchiveFile(archiveId)
      const found = await readEpubAssetBytes(absPath, zipRelPath)
      if (!found) {
        writeJson(res, 404, { ok: false, error: { code: 'ASSET_NOT_FOUND', message: zipRelPath } })
        return
      }
      res.writeHead(200, {
        'content-type': found.contentType,
        'content-length': String(found.bytes.byteLength),
        'cache-control': 'private, max-age=300',
      })
      res.end(Buffer.from(found.bytes))
      return
    }

    // 2b. `GET /readingspace/raw/cover?archiveId=<id>` -> streams cached real book cover image
    if (sub === 'cover' && (req.method === 'GET' || req.method === 'HEAD')) {
      const archiveId = url.searchParams.get('archiveId')?.trim() || ''
      if (!archiveId) {
        writeJson(res, 400, { ok: false, error: { code: 'MISSING_ARCHIVE_ID', message: 'archiveId required' } })
        return
      }
      const coverAbs = await store.ensureArchiveCoverFile(archiveId)
      if (!coverAbs) {
        writeJson(res, 404, { ok: false, error: { code: 'NO_COVER', message: 'No embedded cover image' } })
        return
      }
      await streamLocalFileWithRange(coverAbs, req, res)
      return
    }

    // 3. `POST /readingspace/raw/tts` -> returns raw audio bytes for seamless HTMLAudioElement playback
    if (sub === 'tts' && req.method === 'POST') {
      const body = await readJsonBody(req)
      const text = String(body.text ?? '').trim()
      const voice = typeof body.voice === 'string' ? body.voice : undefined
      const rate = typeof body.rate === 'number' ? body.rate : undefined
      const baseTtsCfg = configMgr.getConfig().tts
      const overrideCfg =
        body.ttsConfig && typeof body.ttsConfig === 'object'
          ? { ...baseTtsCfg, ...(body.ttsConfig as Record<string, unknown>) }
          : baseTtsCfg
      const cacheDir = configMgr.getStandaloneStore().getAudioCacheDir()
      const result = await synthesizeTtsAudioBuffer({
        text,
        ttsConfig: overrideCfg,
        cacheDir,
        voiceOverride: voice,
        rate,
        locale: reqLocale,
      })
      res.writeHead(200, {
        'content-type': result.contentType,
        'content-length': String(result.audioBuffer.byteLength),
        'x-rs-tts-provider': result.providerUsed,
        'x-rs-tts-cached': result.cached ? '1' : '0',
      })
      res.end(result.audioBuffer)
      return
    }

    // 4. `GET /readingspace/raw/backup-zip` -> downloads self-contained `.zip` archive with all PDF/EPUB/Markdown books + data
    if (sub === 'backup-zip' && req.method === 'GET') {
      const { zipBytes } = await store.exportFullLibraryArchiveZip()
      const dateTag = new Date().toISOString().slice(0, 10)
      const buf = Buffer.from(zipBytes)
      res.writeHead(200, {
        'content-type': 'application/zip',
        'content-length': String(buf.byteLength),
        'content-disposition': `attachment; filename="readingspace-full-library-${dateTag}.zip"`,
        'cache-control': 'no-store',
      })
      res.end(buf)
      return
    }

    // 5. `POST /readingspace/raw/backup-import?mode=merge|replace` -> binary upload of `.zip` or `.json` backup
    if (sub === 'backup-import' && req.method === 'POST') {
      if (!configMgr.isStandaloneMode()) {
        writeJson(res, 403, {
          ok: false,
          error: {
            code: 'OBSIDIAN_MOUNT_PROTECTED',
            errorCode: 'backup_restore_failed',
            message: translate(reqLocale, 'host.rawRoutes.obsidianMountBackupForbidden'),
          },
        })
        return
      }
      const mode = url.searchParams.get('mode') === 'replace' ? 'replace' : 'merge'
      const maxUpload = 512 * 1024 * 1024
      const chunks: Buffer[] = []
      let total = 0
      for await (const chunk of req) {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        total += b.length
        if (total > maxUpload) {
          writeJson(res, 413, {
            ok: false,
            error: {
              code: 'TOO_LARGE',
              errorCode: 'backup_restore_failed',
              message: translate(reqLocale, 'host.rawRoutes.backupTooLarge'),
            },
          })
          return
        }
        chunks.push(b)
      }
      const rawBuf = Buffer.concat(chunks)
      if (rawBuf.byteLength === 0) {
        writeJson(res, 400, {
          ok: false,
          error: {
            code: 'EMPTY_FILE',
            errorCode: 'backup_restore_failed',
            message: translate(reqLocale, 'host.rawRoutes.backupEmptyFile'),
          },
        })
        return
      }
      const isZip =
        rawBuf.byteLength >= 4 &&
        rawBuf[0] === 0x50 &&
        rawBuf[1] === 0x4b &&
        (rawBuf[2] === 0x03 || rawBuf[2] === 0x05)
      const result = isZip
        ? await store.importFullLibraryArchiveZip(new Uint8Array(rawBuf), { mode, locale: reqLocale })
        : await store.importBackupBundle(JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>, {
            mode,
            locale: reqLocale,
          })
      writeJson(res, 200, { ok: true, value: { result } })
      return
    }

    writeJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `Unknown raw route: ${sub}` } })
  } catch (error) {
    if (res.destroyed) return
    const err = error as { statusCode?: number; errorCode?: string; errorParams?: Record<string, string | number>; message?: string }
    writeJson(res, err.statusCode ?? 500, {
      ok: false,
      error: {
        code: 'RAW_ROUTE_ERROR',
        ...(err.errorCode ? { errorCode: err.errorCode } : {}),
        ...(err.errorParams ? { errorParams: err.errorParams } : {}),
        message: err.message ?? String(error),
      },
    })
  }
}

export async function handleStreamQueryRoute(
  configMgr: ReadingSpaceConfigManager,
  queryRuntime: DshNativeQueryRuntime,
  req: IncomingMessage,
  res: ServerResponse,
  locale?: LocaleId,
): Promise<void> {
  if (req.method !== 'POST') {
    writeJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'POST required' } })
    return
  }
  const abortCtrl = new AbortController()
  req.on('close', () => abortCtrl.abort())
  const reqLocale = locale ?? resolveRequestLocale(req.headers, configMgr.getConfig().language)
  try {
    const body = await readJsonBody(req)
    await queryRuntime.handleQuickQuerySse(configMgr, body as Record<string, string>, res, abortCtrl.signal, reqLocale)
  } catch (error) {
    if (!res.headersSent) {
      writeJson(res, 500, {
        ok: false,
        error: { code: 'STREAM_ERROR', message: error instanceof Error ? error.message : String(error) },
      })
    }
  }
}
