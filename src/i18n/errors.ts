import { translateDynamic, type MessageKey, type ResolvedLocaleId } from './engine.ts'
import type { InterpolationParams } from './types.ts'

/**
 * Structured host error codes. Host services return `{ errorCode, errorParams, message }`
 * where `message` is an English developer-readable log; the client maps `errorCode` to the
 * user's current language via `tError()`.
 */
export const RS_ERROR_CODES = [
  'library_unavailable',
  'library_not_initialized',
  'backup_restore_failed',
  'import_failed',
  'weread_sync_failed',
  'dida_network_failed',
  'tts_unavailable',
  'bridge_port_occupied',
  'note_organizer_failed',
  'unknown',
] as const

export type RsErrorCode = (typeof RS_ERROR_CODES)[number]

export interface StructuredRsError {
  errorCode: RsErrorCode
  errorParams?: Record<string, string | number>
  /** English developer-readable log line (never shown directly to end users when errorCode is known). */
  message: string
}

/** Error subclass thrown by `api.ts` when Host returns a structured error payload. */
export class RsApiError extends Error implements StructuredRsError {
  readonly errorCode: RsErrorCode
  readonly errorParams?: Record<string, string | number>

  constructor(code: RsErrorCode, message: string, params?: Record<string, string | number>) {
    super(message)
    this.name = 'RsApiError'
    this.errorCode = code
    this.errorParams = params
  }
}

const VALID_ERROR_CODES = new Set<string>(RS_ERROR_CODES)

export function isRsErrorCode(v: unknown): v is RsErrorCode {
  return typeof v === 'string' && VALID_ERROR_CODES.has(v)
}

/** Maps a structured error to the user-visible localized message for the given locale. */
export function tError(
  locale: ResolvedLocaleId,
  err: StructuredRsError | Error | unknown,
  params?: InterpolationParams,
): string {
  if (isStructuredRsError(err)) {
    const key = ERROR_CODE_KEYS[err.errorCode] ?? 'errors.unknown'
    return translateDynamic(locale, key, { ...(err.errorParams ?? {}), ...(params ?? {}) })
  }
  const msg = err instanceof Error ? err.message : String(err)
  return msg || translateDynamic(locale, 'errors.unknown')
}

function isStructuredRsError(v: unknown): v is StructuredRsError {
  return (
    !!v &&
    typeof v === 'object' &&
    'errorCode' in v &&
    isRsErrorCode((v as StructuredRsError).errorCode)
  )
}

/** Locale error dictionary key (resolved via the trilingual `errors` dictionary module). */
export const ERROR_CODE_KEYS = {
  library_unavailable: 'errors.libraryUnavailable',
  library_not_initialized: 'errors.libraryNotInitialized',
  backup_restore_failed: 'errors.backupRestoreFailed',
  import_failed: 'errors.importFailed',
  weread_sync_failed: 'errors.wereadSyncFailed',
  dida_network_failed: 'errors.didaNetworkFailed',
  tts_unavailable: 'errors.ttsUnavailable',
  bridge_port_occupied: 'errors.bridgePortOccupied',
  note_organizer_failed: 'errors.noteOrganizerFailed',
  unknown: 'errors.unknown',
} as const satisfies Record<RsErrorCode, MessageKey>
