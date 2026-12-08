import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {
  AnnotationStyle,
  ArchiveCardStyle,
  ArchiveItem,
  ArchiveItemType,
  ArchiveNoteMetrics,
  ArchiveSortBy,
  ArchiveViewMode,
  EpubBookSummary,
  ExcerptAutoMindGroupMode,
  ExcerptAutoMindWriteAction,
  HighlightAnchorMeta,
  HighlightColor,
  LookupMarkRecord,
  MindMapDoc,
  OptimizedHighlight,
  ReadingStatus,
  SortDirection,
  VocabMasteryLevel,
  WeReadAuthSessionInfo,
  WeReadImportPreview,
  WeReadQrLoginState,
  WeReadRateGuardWarning,
  WeReadRemoteBookItem,
  WeReadRemoteBookPreview,
  WeReadRemoteDeletePolicy,
  WeReadSyncJobStatus,
  WeReadSyncMode,
  WeReadSyncOptions,
  WeReadSyncStatus,
} from '../../core/types.ts'
import { compareHighlightBookOrder } from '../../core/book-order.ts'
import { resolveHighlightColorLabel } from '../../core/highlight-palette.ts'
import {
  buildNoteOrganizeChatPrompt,
  DEFAULT_NOTE_ORGANIZER_SETTINGS,
  normalizeNoteOrganizerSettings,
} from '../../core/note-organizer.ts'
import { getToolbarItemLabel, TOOLBAR_REGISTRY } from '../../core/toolbar-registry.ts'
import {
  formatDate,
  getResolvedLocale,
  toIntlLocale,
  translate,
  useI18n,
  type ResolvedLocaleId,
} from '../../i18n/index.ts'
import { rsApi, streamReadingSpaceQuery } from '../api.ts'
import { downloadBookNotes, importLocalArchive, parseArchiveTags } from '../document-transfer.ts'
import { RsBtnLabel, RsIcon, SpaceIcon, type RsIconName } from '../icons.tsx'
import { MindMapGalleryGrid } from '../mind/MindMapGalleryGrid.tsx'
import { EpubReaderEngine } from '../reader/EpubReaderEngine.tsx'
import { MarkdownReaderEngine } from '../reader/MarkdownReaderEngine.tsx'
import { PdfReaderEngine } from '../reader/PdfReaderEngine.tsx'
import {
  cleanExcerptForDisplay,
  hasDistinctCustomCardTitle,
  READER_FONT_FAMILY_OPTIONS,
  READER_PAGE_WIDTH_OPTIONS,
  READER_PAPER_TONE_OPTIONS,
} from '../reader/reader-typography.ts'
import { BookCoverThumb } from '../theme.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import { TagFilterSection } from './TagSections.tsx'
import {
  ArchivePickerPopover,
  CLIP_SOURCE_TAGS,
  classifyArchiveSource,
  classifyClipTag,
  formatClipTagLabel,
} from './ArchivePickerPopover.tsx'
import {
  extractClipboardImageFiles,
  HighlightImageLightbox,
  isWeReadDoodleHighlight,
  MediaAttachmentStrip,
  MediaUploadButton,
  resolveHighlightImageSrc,
  uploadClientImageFile,
  type HighlightImagePreviewData,
} from './HighlightImageLightbox.tsx'
import {
  annotationQuoteStyle,
  closeContainingDetails,
  DEFAULT_HIGHLIGHT_PALETTE,
  primaryModifierLabel,
  resolveColorToken,
  resolveReadingStatusVisual,
  resolveStyleLabel,
  resolveSwatchDisplayColor,
  useWeReadRetryTime,
} from './shared-styles.ts'

function formatItemBadge(
  itemType: ArchiveItemType,
  sourceUrl?: string,
  locale: ResolvedLocaleId = getResolvedLocale(),
): string {
  if (sourceUrl?.startsWith('dsh://session/')) return translate(locale, 'archive.source.dshChat')
  if (sourceUrl?.startsWith('weread://')) return translate(locale, 'archive.source.weread')
  if (itemType === 'pdf') return 'PDF'
  if (itemType === 'epub') return 'EPUB'
  if (itemType === 'article') return translate(locale, 'archive.source.webClip')
  return 'MD'
}

const CLIP_TAGS = [
  CLIP_SOURCE_TAGS[3],
  CLIP_SOURCE_TAGS[0],
  CLIP_SOURCE_TAGS[1],
  CLIP_SOURCE_TAGS[2],
] as const

const getArchiveSource = classifyArchiveSource
const getClipTag = classifyClipTag

/**
 * WeRead QR Scan Login & Online Bookshelf Incremental Sync Panel (#9):
 * Cross-platform (`Windows` / `macOS` & `Desktop` / `Web`) via Host proxy + manual Cookie fallback!
 */
function WeReadOnlineSyncPanel({
  uiStore,
  canWriteInDsh,
  tags,
  onImported,
}: {
  uiStore: ReadingSpaceUiStore
  canWriteInDsh: boolean
  tags: string[]
  onImported: (firstArchiveId?: string) => Promise<void>
}) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [session, setSession] = useState<WeReadAuthSessionInfo | null>(null)
  const [qrState, setQrState] = useState<WeReadQrLoginState | null>(null)
  const [loadingQr, setLoadingQr] = useState(false)
  const [checkingAuthorization, setCheckingAuthorization] = useState(false)
  const [books, setBooks] = useState<WeReadRemoteBookItem[]>([])
  const [loadingBooks, setLoadingBooks] = useState(false)
  const [bookFilter, setBookFilter] = useState('')
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([])
  const [previewingBookId, setPreviewingBookId] = useState<string | null>(null)
  const [bookPreview, setBookPreview] = useState<WeReadRemoteBookPreview | null>(null)
  const [syncStatus, setSyncStatus] = useState<WeReadSyncStatus | null>(null)
  const retryTime = useWeReadRetryTime(syncStatus?.retryAfterAt)
  const [onlyUpdates, setOnlyUpdates] = useState(false)
  const [bookKind, setBookKind] = useState<'all' | 'book' | 'article'>('all')
  const [launching, setLaunching] = useState(false)
  const [jobStatus, setJobStatus] = useState<WeReadSyncJobStatus | null>(null)
  const [syncConnectionMessage, setSyncConnectionMessage] = useState('')
  const [restoreDismissed, setRestoreDismissed] = useState(false)
  const [pendingGuardConfirm, setPendingGuardConfirm] = useState<{
    mode: WeReadSyncMode
    bookIds?: string[]
    warning: WeReadRateGuardWarning
  } | null>(null)
  const [resolvingDeletes, setResolvingDeletes] = useState(false)
  const [rebindQrOpen, setRebindQrOpen] = useState(false)
  const activeJobId = useRef<string | null>(null)
  const bookshelfLoaded = useRef(false)
  const onImportedRef = useRef(onImported)
  useEffect(() => { onImportedRef.current = onImported }, [onImported])

  const job = jobStatus?.job
  const syncing = launching || Boolean(jobStatus?.busy)
  const canStartSync = Boolean(jobStatus) && !syncConnectionMessage && !loadingBooks && !syncing && !syncStatus?.pauseReason
  const reportSyncConnectionError = useCallback(
    (error: unknown) => {
      const outdated =
        error instanceof Error && /Unknown ReadingSpace API method: "weread\.(syncJob|startSync)"/.test(error.message)
      setSyncConnectionMessage(
        outdated ? t('archive.weread.hostOutdatedError') : t('archive.weread.connectionRetryError'),
      )
    },
    [t],
  )

  const [cookieFallbackOpen, setCookieFallbackOpen] = useState(false)
  const [cookieInput, setCookieInput] = useState('')

  const updateLocalSyncStatus = useCallback(async () => {
    const { session: nextSession, sync } = await rsApi.wereadSessionStatus()
    setSyncStatus(sync)
    setSession(nextSession)
    return { session: nextSession, sync }
  }, [])

  const loadBookshelf = useCallback(async (forceRefresh = false) => {
    setLoadingBooks(true)
    try {
      const res = await rsApi.wereadListNotebooks({ forceRefresh })
      setBooks(res.books)
      bookshelfLoaded.current = true
      setSelectedBookIds((selected) => selected.filter((id) => res.books.some((book) => book.bookId === id)))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      uiStore.showToast(msg)
      await updateLocalSyncStatus().catch(() => null)
    } finally {
      setLoadingBooks(false)
    }
  }, [uiStore, updateLocalSyncStatus])

  useEffect(() => {
    if (!canWriteInDsh) return
    const watch = new AbortController()
    let checkingJob = false
    let wasBusy = false
    let observedIdle = false
    let lastTerminalId: string | undefined

    const commitJob = async (status: WeReadSyncJobStatus) => {
      if (watch.signal.aborted) return
      setJobStatus(status)
      setSyncConnectionMessage('')
      const current = status.job
      if (current?.state === 'running' || current?.state === 'stopping') activeJobId.current = current.id
      if (status.busy) {
        wasBusy = true
        return
      }
      const terminal = current && current.state !== 'running' && current.state !== 'stopping'
      const reachedTerminal = terminal && (activeJobId.current === current.id || (observedIdle && lastTerminalId !== current.id))
      observedIdle = true
      lastTerminalId = terminal ? current.id : undefined
      if (reachedTerminal) {
        activeJobId.current = null
        const updated = new Map(current.updatedBooks.map((book) => [book.bookId, book]))
        setBooks((list) => list.map((book) => {
          const synced = updated.get(book.bookId)
          return synced ? { ...book, progress: synced.progress ?? book.progress, syncStatus: 'current' } : book
        }))
        setSelectedBookIds((ids) => ids.filter((id) => !updated.has(id)))
        if (current.updated > 0) await onImportedRef.current()
      } else if (wasBusy) {
        await onImportedRef.current()
      }
      if (wasBusy || reachedTerminal) {
        wasBusy = false
        const { session: nextSession, sync } = await updateLocalSyncStatus()
        if (watch.signal.aborted) return
        if (nextSession.loggedIn && !sync.pauseReason && !bookshelfLoaded.current) await loadBookshelf(false)
      }
    }

    const readJob = () => rsApi.wereadGetSyncJob(AbortSignal.any([watch.signal, AbortSignal.timeout(5_000)]))
    void Promise.all([updateLocalSyncStatus(), readJob().catch((error) => {
      if (!watch.signal.aborted) reportSyncConnectionError(error)
      return null
    })]).then(async ([account, status]) => {
      if (watch.signal.aborted) return
      if (status) await commitJob(status)
      if (account.session.loggedIn && !account.sync.pauseReason && !status?.busy) await loadBookshelf(false)
    }).catch((error: Error) => {
      if (!watch.signal.aborted) uiStore.showToast(error.message)
    })

    const timer = setInterval(() => {
      if (checkingJob) return
      checkingJob = true
      void readJob().then(commitJob).catch((error) => {
        if (!watch.signal.aborted) reportSyncConnectionError(error)
      }).finally(() => { checkingJob = false })
    }, 2_000)
    return () => {
      watch.abort()
      clearInterval(timer)
    }
  }, [canWriteInDsh, loadBookshelf, reportSyncConnectionError, uiStore, updateLocalSyncStatus])

  const saveSyncSettings = async (patch: Partial<WeReadSyncOptions>) => {
    try {
      const { sync } = await rsApi.wereadUpdateSettings(patch)
      setSyncStatus(sync)
      if (patch.includeShelf !== undefined && session?.loggedIn) await loadBookshelf()
      if (patch.includeDailyReading !== undefined) uiStore.bumpRefresh()
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    }
  }

  // Poll QR scan state every 2.4s ONLY while QR is actively waiting/scanned
  useEffect(() => {
    if (!qrState?.uid) return
    if (qrState.status !== 'waiting' && qrState.status !== 'scanned') return
    let cancelled = false
    let inFlight = false
    const timer = setInterval(async () => {
      if (cancelled || inFlight) return
      inFlight = true
      try {
        const res = await rsApi.wereadPollQrLogin(qrState.uid)
        if (cancelled) return
        setQrState(res.qrState)
        if (res.qrState.status === 'confirmed' && res.qrState.session?.loggedIn) {
          setSession(res.qrState.session)
          setQrState(null)
          setRebindQrOpen(false)
          uiStore.showToast(t('archive.weread.qrLoginSuccessToast'))
          void updateLocalSyncStatus().catch(() => {})
          void loadBookshelf(true)
        }
      } catch (error) {
        if (!cancelled) {
          setQrState(null)
          uiStore.showToast(error instanceof Error ? error.message : String(error))
        }
      } finally {
        inFlight = false
      }
    }, 2400)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [qrState?.uid, qrState?.status, loadBookshelf, uiStore, updateLocalSyncStatus, t])

  const handleStartQr = async () => {
    setLoadingQr(true)
    try {
      const res = await rsApi.wereadStartQrLogin()
      setQrState(res.qrState)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
      setCookieFallbackOpen(true)
    } finally {
      setLoadingQr(false)
    }
  }

  const handleSaveManualCookie = async () => {
    if (!cookieInput.trim()) return
    try {
      const res = await rsApi.wereadSaveCookie(cookieInput.trim())
      setSession(res.session)
      setCookieInput('')
      setCookieFallbackOpen(false)
      setQrState(null)
      setRebindQrOpen(false)
      await updateLocalSyncStatus()
      uiStore.showToast(t('archive.weread.cookieSavedToast'))
      void loadBookshelf(true)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRecheckAuthorization = async (forceResume = false) => {
    if (retryTime) return
    setCheckingAuthorization(true)
    try {
      const { session: nextSession, sync } = await rsApi.wereadVerifySession(forceResume)
      setSyncStatus(sync)
      setSession(nextSession)
      uiStore.showToast(t('archive.weread.verifiedToast'))
      await loadBookshelf(true)
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : t('archive.weread.recheckFailed'))
      await updateLocalSyncStatus().catch(() => {})
    } finally {
      setCheckingAuthorization(false)
    }
  }

  const handleLogout = async () => {
    const res = await rsApi.wereadLogout()
    setSession(res.session)
    setSyncStatus(res.sync)
    setBooks([])
    setSelectedBookIds([])
    setBookPreview(null)
    setPendingGuardConfirm(null)
    bookshelfLoaded.current = false
    uiStore.showToast(t('archive.weread.logoutToast'))
  }

  const handleResolvePendingDeletes = async (action: 'delete' | 'tag' | 'dismiss') => {
    setResolvingDeletes(true)
    try {
      const res = await rsApi.wereadResolveRemoteDeletes(action)
      setSyncStatus(res.sync)
      if (action === 'delete') {
        uiStore.showToast(
          res.taggedCount > 0
            ? t('archive.weread.resolvedDeleteWithProtectedToast', {
                removed: res.removedCount,
                tagged: res.taggedCount,
              })
            : t('archive.weread.resolvedDeleteToast', { removed: res.removedCount }),
        )
        await onImportedRef.current()
      } else if (action === 'tag') {
        uiStore.showToast(t('archive.weread.resolvedTagToast', { tagged: res.taggedCount }))
        await onImportedRef.current()
      }
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setResolvingDeletes(false)
    }
  }

  const startSync = async (
    mode: WeReadSyncMode,
    bookIds?: string[],
    opts?: { forceBypassGuard?: boolean; restoreDismissed?: boolean; preview?: boolean; resumeJobId?: string },
  ) => {
    if (!canStartSync) return
    const effectiveRestore = opts?.restoreDismissed ?? (mode === 'full' ? restoreDismissed : false)
    const targetBookCount = bookIds?.length ?? (books.length || undefined)
    setLaunching(true)
    try {
      const res = await rsApi.wereadStartSync(mode, tags, bookIds, {
        restoreDismissed: effectiveRestore,
        checkRateGuard: true,
        forceBypassGuard: Boolean(opts?.forceBypassGuard),
        targetBookCount, preview: opts?.preview, resumeJobId: opts?.resumeJobId,
      })
      if (res.guardWarning && (opts?.preview || res.guardWarning.triggered)) {
        setPendingGuardConfirm({
          mode,
          bookIds,
          warning: res.guardWarning,
        })
        return
      }
      setPendingGuardConfirm(null)
      if (res.busy !== undefined) {
        if (res.job?.state === 'running' || res.job?.state === 'stopping') activeJobId.current = res.job.id
        setJobStatus({ busy: res.busy, job: res.job })
        setSyncConnectionMessage('')
        setRestoreDismissed(false)
        void updateLocalSyncStatus().catch(() => {})
      }
    } catch (error) {
      const latest = await rsApi.wereadGetSyncJob(AbortSignal.timeout(5_000)).catch(() => null)
      if (latest) {
        setJobStatus(latest)
        if (latest.job?.state === 'running' || latest.job?.state === 'stopping') activeJobId.current = latest.job.id
      }
      if (error instanceof Error && error.message.includes('Unknown ReadingSpace API method')) {
        reportSyncConnectionError(error)
      } else {
        uiStore.showToast(error instanceof Error ? error.message : t('archive.weread.startSyncFailed'))
      }
    } finally {
      setLaunching(false)
    }
  }

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase()
    return books.filter((book) => (bookKind === 'all' || book.kind === bookKind) &&
      (!onlyUpdates || book.syncStatus !== 'current') &&
      (!q || `${book.title} ${book.author ?? ''} ${book.category ?? ''}`.toLowerCase().includes(q)))
  }, [books, bookFilter, bookKind, onlyUpdates])
  const pauseNote = syncStatus?.pauseReason && (
    <p role="status" style={{ color: 'var(--rs-danger)', margin: 0 }}>
      {syncStatus.pauseReason}{retryTime && t('archive.weread.retryAfterNote', { time: retryTime })}
    </p>
  )

  const jobRunning = job?.state === 'running' || job?.state === 'stopping'
  const syncProgress = (
    <div className="rs-we-read-result" aria-label={t('archive.weread.syncStatusAria')}>
      <div role="status">
        {jobRunning && job ? (
          <>
            <strong>
              {job.state === 'stopping'
                ? t('archive.weread.stateStopping')
                : job.mode === 'full'
                  ? t('archive.weread.stateFullRunning')
                  : t('archive.weread.stateIncrementalRunning')}
            </strong>
            {job.total === undefined ? (
              <div>{t('archive.weread.checkingBookshelf')}</div>
            ) : (
              <div>
                {t('archive.weread.processedBooks', { processed: job.processed, total: job.total })}
                {job.total > 0 && (
                  <progress
                    aria-label={t('archive.weread.progressAria')}
                    value={job.processed}
                    max={job.total}
                    style={{ width: '100%', display: 'block' }}
                  />
                )}
              </div>
            )}
            {job.currentTitle && <div>{t('archive.weread.processingBook', { title: job.currentTitle })}</div>}
          </>
        ) : syncing ? (
          <div>{launching ? t('archive.weread.launchingSync') : t('archive.weread.backgroundBusy')}</div>
        ) : job ? (
          <>
            <strong>
              {job.state === 'completed'
                ? job.failures.length
                  ? t('archive.weread.statePartialCompleted')
                  : t('archive.weread.stateCompleted')
                : job.state === 'stopped'
                  ? t('archive.weread.stateStopped')
                  : job.state === 'paused'
                    ? t('archive.weread.statePaused')
                    : job.state === 'interrupted'
                      ? t('archive.weread.stateInterrupted')
                      : t('archive.weread.stateIncomplete')}
            </strong>
            <div>
              {job.state === 'interrupted' && !job.finishedAt
                ? t('archive.weread.lastProgressPrefix')
                : t('archive.weread.lastSyncPrefix')}{' '}
              {formatDate(locale, job.finishedAt ?? job.updatedAt, {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              })}
              {' · '}
              {job.mode === 'full' ? t('archive.weread.modeFull') : t('archive.weread.modeIncremental')}
            </div>
          </>
        ) : (
          <strong>{t('archive.weread.notSyncedYet')}</strong>
        )}
        {job && job.total !== undefined && (
          <div>
            {t('archive.weread.jobSummary', { updated: job.updated, total: job.total, highlights: job.highlights })}
            {job.skipped > 0 && t('archive.weread.jobSummarySkipped', { skipped: job.skipped })}
          </div>
        )}
        {job && job.failures.length > 0 && (
          <details>
            <summary>{t('archive.weread.failedBooksCount', { count: job.failures.length })}</summary>
            <ul style={{ paddingInlineStart: 18 }}>
              {job.failures.map((failure) => (
                <li key={failure.bookId}>
                  {t('archive.common.bookQuote', { title: failure.title })} · {failure.message}
                </li>
              ))}
            </ul>
          </details>
        )}
        {!syncing && job?.message && <div>{job.message}</div>}
        {syncConnectionMessage && <div>{syncConnectionMessage}</div>}
      </div>
      {job && jobRunning && (
        <button
          type="button"
          className="rs-btn rs-btn-secondary"
          aria-label={t('archive.weread.stopSyncAria')}
          title={t('archive.weread.stopSyncTitle')}
          disabled={job.state === 'stopping'}
          onClick={async () => {
            setJobStatus({ busy: true, job: { ...job, state: 'stopping' } })
            try {
              setJobStatus(await rsApi.wereadCancelSync(job.id))
            } catch (error) {
              uiStore.showToast(error instanceof Error ? error.message : String(error))
            }
          }}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="stop" label={t('archive.weread.stopSyncLabel')} />
        </button>
      )}
      {!syncing && job?.canResume && (
        <button
          type="button"
          className="rs-btn rs-btn-secondary"
          aria-label={t('archive.weread.resumeSyncLabel')}
          title={t('archive.weread.resumeSyncLabel')}
          disabled={!canStartSync}
          onClick={() => void startSync(job.mode, undefined, { resumeJobId: job.id })}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="play" label={t('archive.weread.resumeSyncLabel')} />
        </button>
      )}
    </div>
  )

  if (!canWriteInDsh) {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '10px 0' }}>
        {t('archive.weread.externalVaultDisabled')}
      </div>
    )
  }

  if (!session?.loggedIn) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pauseNote}
        {syncProgress}
        {syncStatus?.canRecheckAuthorization && (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            style={{ alignSelf: 'flex-start' }}
            aria-label={t('archive.weread.checkExistingLoginAria')}
            title={t('archive.weread.checkExistingLoginAria')}
            disabled={checkingAuthorization || loadingQr || Boolean(retryTime)}
            onClick={() => void handleRecheckAuthorization()}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="refresh"
              label={checkingAuthorization ? t('archive.weread.checkingExistingLogin') : t('archive.weread.checkExistingLoginLabel')}
            />
          </button>
        )}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            flexWrap: 'wrap',
            padding: '14px 16px',
            borderRadius: 10,
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
          }}
        >
          {qrState?.qrSvgDataUrl ? (
            <div style={{ position: 'relative', width: 152, height: 152, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--rs-border)', background: '#fff', flexShrink: 0 }}>
              <img src={qrState.qrSvgDataUrl} alt={t('archive.weread.qrAlt')} style={{ width: '100%', height: '100%', display: 'block' }} />
              {qrState.status === 'expired' && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.76)',
                    color: '#fff',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    fontSize: 12,
                  }}
                >
                  <span>{t('archive.weread.qrExpired')}</span>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={t('archive.weread.refreshQrAria')}
                    title={t('archive.weread.refreshQrLabel')}
                    onClick={() => void handleStartQr()}
                    style={{ fontSize: 11.5, padding: '4px 10px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('archive.weread.refreshQrLabel')} size={11.5} />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              style={{
                width: 152,
                height: 152,
                borderRadius: 10,
                border: '1.5px dashed var(--rs-border-strong)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                textAlign: 'center',
                color: 'var(--rs-ink-3)',
                fontSize: 12,
                flexShrink: 0,
              }}
            >
              {t('archive.weread.qrPlaceholder')}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: '1 1 240px', minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{t('archive.weread.qrHeading')}</div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>
              {qrState?.message || t('archive.weread.qrDefaultDesc')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={loadingQr}
                aria-label={qrState ? t('archive.weread.refreshLoginQrAria') : t('archive.weread.fetchQrLabel')}
                title={t('archive.weread.fetchQrTitle')}
                onClick={() => void handleStartQr()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="qrcode"
                  label={
                    loadingQr
                      ? t('archive.weread.fetchingQr')
                      : qrState
                        ? t('archive.weread.refreshQrLabel')
                        : t('archive.weread.fetchQrLabel')
                  }
                  size={12.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.weread.cookieFallbackAria')}
                title={t('archive.weread.cookieFallbackTitle')}
                onClick={() => setCookieFallbackOpen((v) => !v)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="link"
                  label={cookieFallbackOpen ? t('archive.weread.hideCookieFallback') : t('archive.weread.showCookieFallback')}
                  size={12}
                />
              </button>
            </div>
          </div>
        </div>

        {cookieFallbackOpen && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="password"
              className="rs-input"
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              placeholder={t('archive.weread.cookieInputPlaceholder')}
              style={{ flex: 1, minWidth: 240 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={!cookieInput.trim()}
              aria-label={t('archive.weread.verifyCookieAria')}
              title={t('archive.weread.verifyCookieTitle')}
              onClick={() => void handleSaveManualCookie()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('archive.weread.verifyCookieLabel')} size={12} />
            </button>
          </div>
        )}
      </div>
    )
  }

  const pendingDeleteGroups = syncStatus?.pendingRemoteDeletes ?? []
  const totalPendingDeletes = pendingDeleteGroups.reduce((sum, g) => sum + g.highlightIds.length, 0)
  const totalProtectedPending = pendingDeleteGroups.reduce((sum, g) => sum + g.protectedHighlightIds.length, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          padding: '8px 12px',
          borderRadius: 8,
          background: 'var(--rs-surface-subtle)',
          border: '1px solid var(--rs-border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: syncStatus?.pauseReason ? '#f59e0b' : '#10b981',
              flexShrink: 0,
            }}
          />
          <span>
            {syncStatus?.pauseReason ? t('archive.weread.connectedPausedPrefix') : t('archive.weread.connectedPrefix')}
            <strong>{session.userName || t('archive.weread.authorizedAccountFallback')}</strong>
            {session.vid
              ? t('archive.weread.vidAndBooksCount', { vid: session.vid, count: books.length })
              : t('archive.weread.booksCountParens', { count: books.length })}
          </span>
          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
            {t('archive.weread.recentManualCount', { count: syncStatus?.recentManualCount10m ?? 0 })}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            disabled={checkingAuthorization || syncing || Boolean(retryTime)}
            aria-label={t('archive.weread.verifyRenewAria')}
            title={t('archive.weread.verifyRenewTitle')}
            onClick={() => void handleRecheckAuthorization(Boolean(syncStatus?.pauseReason))}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="check"
              label={
                checkingAuthorization
                  ? t('archive.weread.verifying')
                  : syncStatus?.pauseReason
                    ? t('archive.weread.resumeSyncNow')
                    : t('archive.weread.verifyRenewLabel')
              }
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            disabled={loadingBooks || syncing}
            aria-label={t('archive.weread.refreshShelfAria')}
            title={t('archive.weread.refreshShelfTitle')}
            onClick={() => void loadBookshelf(true)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="refresh"
              label={loadingBooks ? t('archive.weread.refreshing') : t('archive.weread.refreshShelfLabel')}
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label={t('archive.weread.connectorSettingsAria')}
            title={t('archive.weread.connectorSettingsTitle')}
            onClick={() => uiStore.navigateToSettings('connectors', { focusSection: 'weread' })}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="settings"
              label={t('archive.weread.connectorSettingsLabel')}
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            disabled={syncing}
            aria-label={t('archive.weread.rebindQrAria')}
            title={t('archive.weread.rebindQrTitle')}
            onClick={() => {
              const next = !rebindQrOpen
              setRebindQrOpen(next)
              if (next && !qrState) void handleStartQr()
            }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="qrcode"
              label={rebindQrOpen ? t('archive.weread.hideRebindQr') : t('archive.weread.rebindQrLabel')}
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            disabled={syncing}
            aria-label={t('archive.weread.logoutAria')}
            title={t('archive.weread.logoutTitle')}
            onClick={() => void handleLogout()}
            style={{ color: 'var(--rs-danger)' }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="logOut" label={t('archive.weread.logoutLabel')} size={11.5} />
          </button>
        </div>
      </div>


      {rebindQrOpen && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            flexWrap: 'wrap',
            padding: '10px 12px',
            borderRadius: 8,
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
          }}
        >
          {qrState?.qrSvgDataUrl ? (
            <img
              src={qrState.qrSvgDataUrl}
              alt={t('archive.weread.rebindQrAlt')}
              style={{ width: 112, height: 112, borderRadius: 8, border: '1px solid var(--rs-border)', background: '#fff' }}
            />
          ) : (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>{t('archive.weread.generatingQr')}</div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('archive.weread.rebindQrHeading')}</div>
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
              {qrState?.message || t('archive.weread.rebindQrDefaultDesc')}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={loadingQr}
                aria-label={t('archive.weread.refreshQrLabel')}
                title={t('archive.weread.regenerateQrTitle')}
                onClick={() => void handleStartQr()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('archive.weread.refreshQrLabel')} size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('archive.weread.hideRebindPanelAria')}
                title={t('archive.weread.hidePanelTitle')}
                onClick={() => setRebindQrOpen(false)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
              </button>
            </div>
          </div>
        </div>
      )}

      {totalPendingDeletes > 0 && (
        <div
          role="region"
          aria-label={t('archive.weread.pendingDeletesAria')}
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.38)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 12,
          }}
        >
          <div style={{ fontWeight: 600, color: 'var(--rs-ink-1)', lineHeight: 1.5 }}>
            {t('archive.weread.pendingDeletesHeading', {
              count: totalPendingDeletes,
              books: pendingDeleteGroups
                .slice(0, 2)
                .map((g) => t('archive.common.bookQuote', { title: g.bookTitle }))
                .join(t('archive.common.listSeparator')),
              more:
                pendingDeleteGroups.length > 2
                  ? t('archive.weread.pendingDeletesMoreBooks', { count: pendingDeleteGroups.length })
                  : '',
            })}
          </div>
          {totalProtectedPending > 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
              {t('archive.weread.pendingDeletesProtectedNote', { count: totalProtectedPending })}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-danger-outline"
              disabled={resolvingDeletes}
              aria-label={t('archive.weread.syncDeleteLabel', { count: totalPendingDeletes })}
              title={t('archive.weread.syncDeleteTitle')}
              onClick={() => void handleResolvePendingDeletes('delete')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="trash"
                label={t('archive.weread.syncDeleteLabel', { count: totalPendingDeletes })}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={resolvingDeletes}
              aria-label={t('archive.weread.keepAndTagLabel')}
              title={t('archive.weread.keepAndTagTitle')}
              onClick={() => void handleResolvePendingDeletes('tag')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="tag"
                label={t('archive.weread.keepAndTagLabel')}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              disabled={resolvingDeletes}
              aria-label={t('archive.weread.deferDeleteAria')}
              title={t('archive.weread.deferDeleteTitle')}
              onClick={() => void handleResolvePendingDeletes('dismiss')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label={t('archive.weread.deferDeleteLabel')} size={11.5} />
            </button>
          </div>
        </div>
      )}

      <details className="rs-we-read-result">
        <summary aria-label={t('archive.weread.policySummary')}>
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="settings" label={t('archive.weread.policySummary')} />
        </summary>
        <div className="rs-controls-compact" style={{ display: 'grid', gap: 7, padding: 8, border: '1px solid var(--rs-border)', borderRadius: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              {t('archive.weread.scheduleLabel')}
              <select
                className="rs-input"
                value={syncStatus?.schedule ?? 'off'}
                disabled={!syncStatus || syncing}
                onChange={(event) => void saveSyncSettings({ schedule: event.target.value as WeReadSyncOptions['schedule'] })}
              >
                <option value="off">{t('archive.weread.scheduleOff')}</option>
                <option value="startup">{t('archive.weread.scheduleStartup')}</option>
                <option value="6h">{t('archive.weread.schedule6h')}</option>
                <option value="12h">{t('archive.weread.schedule12h')}</option>
                <option value="daily">{t('archive.weread.scheduleDaily')}</option>
              </select>
              {syncStatus?.nextRunAt && (
                <small>
                  {t('archive.weread.nextRunAt', {
                    time: formatDate(locale, syncStatus.nextRunAt, {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    }),
                  })}
                </small>
              )}
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              {t('archive.weread.remoteDeletePolicyLabel')}
              <select
                className="rs-input"
                aria-label={t('archive.weread.remoteDeletePolicyAria')}
                value={syncStatus?.remoteDeletePolicy ?? 'ask'}
                disabled={!syncStatus || syncing}
                onChange={(event) =>
                  void saveSyncSettings({ remoteDeletePolicy: event.target.value as WeReadRemoteDeletePolicy })
                }
              >
                <option value="ask">{t('archive.weread.deletePolicyAsk')}</option>
                <option value="tag">{t('archive.weread.deletePolicyTag')}</option>
                <option value="delete">{t('archive.weread.deletePolicyDelete')}</option>
              </select>
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={Boolean(syncStatus?.includeShelf)}
              disabled={!syncStatus || loadingBooks || syncing}
              onChange={(event) => void saveSyncSettings({ includeShelf: event.target.checked })}
            />{' '}
            {t('archive.weread.includeShelfLabel')}
          </label>
          <label>
            <input
              type="checkbox"
              checked={Boolean(syncStatus?.includeDailyReading)}
              disabled={!syncStatus || syncing}
              onChange={(event) => void saveSyncSettings({ includeDailyReading: event.target.checked })}
            />{' '}
            {t('archive.weread.includeDailyLabel')}
          </label>
          {syncStatus?.includeDailyReading && !syncStatus.dailyReadingAvailable && (
            <small>{t('archive.weread.dailyReadingUnavailable')}</small>
          )}
        </div>
      </details>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select
          className="rs-input"
          aria-label={t('archive.weread.bookKindAria')}
          value={bookKind}
          onChange={(event) => setBookKind(event.target.value as typeof bookKind)}
        >
          <option value="all">{t('archive.weread.bookKindAll')}</option>
          <option value="book">{t('archive.weread.bookKindBook')}</option>
          <option value="article">{t('archive.source.wechatOfficial')}</option>
        </select>
        <label>
          <input type="checkbox" checked={onlyUpdates} onChange={(event) => setOnlyUpdates(event.target.checked)} />{' '}
          {t('archive.weread.onlyUpdatesLabel')}
        </label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="rs-input"
            value={bookFilter}
            onChange={(e) => setBookFilter(e.target.value)}
            placeholder={t('archive.weread.filterBooksPlaceholder')}
            style={{ width: 220 }}
          />
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label={t('archive.weread.selectAllBooksAria')}
            title={t('archive.weread.selectAllBooksTitle')}
            disabled={syncing}
            onClick={() => setSelectedBookIds(filteredBooks.map((b) => b.bookId))}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('archive.common.selectAll')} size={11.5} />
          </button>
          {selectedBookIds.length > 0 && (
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('archive.weread.clearSelectedBooksAria')}
              title={t('archive.common.clearSelection')}
              disabled={syncing}
              onClick={() => setSelectedBookIds([])}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.clear')} size={11.5} />
            </button>
          )}
        </div>

        <div role="group" aria-label={t('archive.weread.syncActionsAria')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginInlineStart: 'auto' }}>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            aria-label={t('archive.weread.modeIncremental')}
            title={
              selectedBookIds.length
                ? t('archive.weread.incrementalSyncSelectedTitle', { count: selectedBookIds.length })
                : t('archive.weread.incrementalSyncAllTitle')
            }
            disabled={!canStartSync}
            onClick={() => void startSync('incremental', selectedBookIds.length ? selectedBookIds : undefined)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="refresh"
              label={
                selectedBookIds.length
                  ? t('archive.weread.incrementalSyncSelectedLabel', { count: selectedBookIds.length })
                  : t('archive.weread.incrementalSyncAllLabel')
              }
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={t('archive.weread.modeFull')}
            title={
              selectedBookIds.length
                ? t('archive.weread.fullSyncSelectedTitle', { count: selectedBookIds.length })
                : t('archive.weread.fullSyncAllTitle')
            }
            disabled={!canStartSync}
            aria-expanded={pendingGuardConfirm?.mode === 'full'}
            onClick={() => {
              setRestoreDismissed(false)
              void startSync('full', selectedBookIds.length ? selectedBookIds : undefined, { preview: true })
            }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="download"
              label={
                selectedBookIds.length
                  ? t('archive.weread.fullSyncSelectedLabel', { count: selectedBookIds.length })
                  : t('archive.weread.fullSyncAllLabel')
              }
            />
          </button>
        </div>

      </div>

      {pauseNote}
      {pendingGuardConfirm && !jobStatus?.busy ? (
        <div
          className="rs-we-read-result"
          role="region"
          aria-label={
            pendingGuardConfirm.mode === 'full'
              ? t('archive.weread.confirmFullSyncAria')
              : t('archive.weread.confirmIncrementalSyncAria')
          }
        >
          {pendingGuardConfirm.mode === 'full' && (
            <>
              <p style={{ margin: '0 0 6px' }}>
                {pendingGuardConfirm.bookIds?.length
                  ? t('archive.weread.confirmFullSyncSelectedDesc', { count: pendingGuardConfirm.bookIds.length })
                  : t('archive.weread.confirmFullSyncAllDesc')}
              </p>
              <label>
                <input type="checkbox" checked={restoreDismissed} onChange={(event) => setRestoreDismissed(event.target.checked)} />
                {' '}{t('archive.weread.restoreDismissedLabel')}
              </label>
            </>
          )}
          {pendingGuardConfirm.warning.triggered && <p role="status">{pendingGuardConfirm.warning.reason}</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              aria-label={
                pendingGuardConfirm.mode === 'full'
                  ? t('archive.weread.confirmFullSyncAria')
                  : t('archive.weread.confirmIncrementalSyncAria')
              }
              title={
                pendingGuardConfirm.mode === 'full'
                  ? t('archive.weread.confirmFullSyncAria')
                  : t('archive.weread.confirmIncrementalSyncAria')
              }
              disabled={!canStartSync}
              onClick={() =>
                void startSync(pendingGuardConfirm.mode, pendingGuardConfirm.bookIds, {
                  forceBypassGuard: true,
                  restoreDismissed: pendingGuardConfirm.mode === 'full' && restoreDismissed,
                })
              }
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="check"
                label={
                  pendingGuardConfirm.mode === 'full'
                    ? t('archive.weread.confirmFullSyncBtn')
                    : t('archive.weread.continueIncrementalBtn')
                }
              />
            </button>
            {pendingGuardConfirm.mode === 'full' && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.weread.switchToIncrementalBtn')}
                title={t('archive.weread.switchToIncrementalBtn')}
                onClick={() => {
                  setPendingGuardConfirm(null)
                  void startSync('incremental', pendingGuardConfirm.bookIds)
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label={t('archive.weread.switchToIncrementalBtn')} />
              </button>
            )}
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('archive.weread.cancelSyncConfirmAria')}
              title={t('archive.weread.cancelSyncConfirmAria')}
              onClick={() => setPendingGuardConfirm(null)}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} />
            </button>
          </div>
        </div>
      ) : syncProgress}

      {loadingBooks ? (
        <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>
          {t('archive.weread.loadingBookshelf')}
        </div>
      ) : filteredBooks.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>
          {t('archive.weread.noMatchingBooks')}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(245px, 1fr))',
            gap: 8,
            maxHeight: 240,
            overflowY: 'auto',
            padding: 2,
          }}
        >
          {filteredBooks.map((b) => {
            const checked = selectedBookIds.includes(b.bookId)
            return (
              <div
                key={b.bookId}
                onClick={syncing ? undefined : () =>
                  setSelectedBookIds((prev) =>
                    prev.includes(b.bookId) ? prev.filter((id) => id !== b.bookId) : [...prev, b.bookId],
                  )
                }
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: checked ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                  background: checked ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                  <input
                    type="checkbox"
                    aria-label={t('archive.weread.selectBookAria', { title: b.title })}
                    checked={checked}
                    disabled={syncing}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setSelectedBookIds((previous) => event.target.checked
                      ? [...previous, b.bookId]
                      : previous.filter((id) => id !== b.bookId))}
                    style={{ accentColor: 'var(--rs-accent)', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {b.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                      {t('archive.weread.bookStatsLine', {
                        authorPart: b.author ? `${b.author} · ` : '',
                        articlePart: b.kind === 'article' ? `${t('archive.source.wechatShort')} · ` : '',
                        bookmarks: b.bookmarkCount,
                        reviews: b.reviewCount,
                      })}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-accent)' }}>
                      {b.syncStatus === 'new'
                        ? t('archive.weread.syncStateNew')
                        : b.syncStatus === 'current'
                          ? t('archive.weread.syncStateCurrent')
                          : t('archive.weread.syncStateUpdated')}
                      {b.progress !== undefined && ` · ${b.progress}%`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('archive.weread.previewBookAria', { title: b.title })}
                  disabled={syncing || previewingBookId !== null}
                  title={t('archive.weread.previewBookTitle')}
                  onClick={async (e) => {
                    e.stopPropagation()
                    setPreviewingBookId(b.bookId)
                    try {
                      const res = await rsApi.wereadPreviewBook(b.bookId, b)
                      setBookPreview(res.preview)
                    } catch (err) {
                      uiStore.showToast(err instanceof Error ? err.message : String(err))
                    } finally {
                      setPreviewingBookId(null)
                    }
                  }}
                  style={{ padding: '2px 6px', fontSize: 11 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="eye"
                    label={previewingBookId === b.bookId ? t('archive.weread.previewLoading') : t('archive.weread.previewLabel')}
                    size={11}
                  />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {bookPreview && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border-strong)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>
              {t('archive.weread.previewSummary', {
                title: bookPreview.title,
                chapters: bookPreview.chapterCount,
                bookmarks: bookPreview.bookmarkCount,
                doodlePart: bookPreview.doodleCount
                  ? t('archive.weread.previewDoodlePart', { count: bookPreview.doodleCount })
                  : '',
                reviews: bookPreview.reviewCount,
              })}
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('archive.weread.closePreviewAria')}
              title={t('archive.weread.closePreviewTitle')}
              onClick={() => setBookPreview(null)}
              style={{ padding: '3px 5px', fontSize: 11 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>
          {bookPreview.entries.slice(0, 3).map((e, idx) => (
            <div key={idx} style={{ color: 'var(--rs-ink-2)', paddingLeft: 8, borderLeft: '2px solid var(--rs-accent)', lineHeight: 1.5 }}>
              {e.pencilImageUrl ? t('archive.weread.previewDoodlePrefix') : ''}
              {e.chapter ? t('archive.weread.previewChapterBracket', { chapter: e.chapter }) : ''}
              {e.quote.slice(0, 120)}
              {e.quote.length > 120 ? '…' : ''}
              {e.thought ? t('archive.weread.previewThoughtSuffix', { thought: e.thought.slice(0, 60) }) : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function renderInlineNoteTokens(raw: string): ReactNode {
  const lines = raw.split('\n')
  return lines.map((line, lIdx) => {
    const cleanedLine = line.replace(/^\s*[-*]\s+/, '• ')
    const tokens = cleanedLine.split(/(\*\*[^*]+\*\*|`[^`]+`|#[\p{L}\p{N}_/-]{1,24})/gu)
    return (
      <div key={lIdx} style={{ lineHeight: 1.55 }}>
        {tokens.map((tok, tIdx) => {
          if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
            return (
              <strong key={tIdx} style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}>
                {tok.slice(2, -2)}
              </strong>
            )
          }
          if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
            return (
              <code
                key={tIdx}
                style={{
                  padding: '0 4px',
                  borderRadius: 4,
                  background: 'var(--rs-surface)',
                  fontFamily: 'var(--rs-font-mono)',
                  fontSize: '0.91em',
                }}
              >
                {tok.slice(1, -1)}
              </code>
            )
          }
          if (tok.startsWith('#') && tok.length > 1) {
            return (
              <span key={tIdx} style={{ color: 'var(--rs-accent)', fontWeight: 500 }}>
                {tok}
              </span>
            )
          }
          return <span key={tIdx}>{tok}</span>
        })}
      </div>
    )
  })
}

const EMPTY_ARCHIVE_METRICS: ArchiveNoteMetrics = {
  totalCards: 0,
  highlightCards: 0,
  doodleCards: 0,
  commentCount: 0,
  latestCardAt: 0,
}

function getEffectiveArchiveStatus(arc: ArchiveItem): ReadingStatus {
  if (arc.localStatusOverride) return arc.readingStatus
  return arc.readingStatus || arc.wereadMeta?.readingStatus || 'unread'
}

function formatStatusLabel(status: ReadingStatus, locale: ResolvedLocaleId = getResolvedLocale()): string {
  return status === 'finished'
    ? translate(locale, 'archive.styles.readingStatus.finishedFull')
    : status === 'reading'
      ? translate(locale, 'archive.styles.readingStatus.reading')
      : translate(locale, 'archive.styles.readingStatus.unread')
}

function getArchiveProgress(arc: ArchiveItem): number {
  return arc.localStatusOverride ? arc.progress : (arc.wereadMeta?.progress ?? arc.progress)
}

function getRecentReadTs(arc: ArchiveItem): number {
  return Math.max(arc.lastReadAt ?? 0, arc.wereadMeta?.lastReadAt ?? 0)
}

function formatReadingDurationText(arc: ArchiveItem, locale: ResolvedLocaleId = getResolvedLocale()): string {
  const sec = arc.wereadMeta?.readingSeconds
  if (!sec || sec <= 0) return ''
  const hours = Math.floor(sec / 3600)
  const mins = Math.max(1, Math.floor((sec % 3600) / 60))
  if (hours > 0) {
    return sec % 3600 >= 60
      ? translate(locale, 'archive.shelf.durationHoursMins', { hours, mins })
      : translate(locale, 'archive.shelf.durationHoursOnly', { hours })
  }
  return translate(locale, 'archive.shelf.durationMinsOnly', { mins })
}

function formatFreshnessBadge(
  archive: ArchiveItem,
  locale: ResolvedLocaleId = getResolvedLocale(),
): { label: string; tone: 'hot' | 'warm' | 'cool' } {
  const ts = getRecentReadTs(archive)
  const readingEvidence = archive.lastLocation || (archive.wereadMeta?.progress ?? 0) > 0 ||
    (archive.wereadMeta?.readingSeconds ?? 0) > 0 || archive.wereadMeta?.finishedAt
  if (!ts || !Number.isFinite(ts)) {
    return {
      label: readingEvidence
        ? translate(locale, 'archive.shelf.freshnessUnknown')
        : translate(locale, 'archive.shelf.freshnessUnread'),
      tone: 'cool',
    }
  }
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  if (ts >= day.getTime()) return { label: translate(locale, 'archive.shelf.freshnessToday'), tone: 'hot' }
  day.setDate(day.getDate() - 2)
  if (ts >= day.getTime()) return { label: translate(locale, 'archive.shelf.freshness3d'), tone: 'hot' }
  day.setDate(day.getDate() - 4)
  if (ts >= day.getTime()) return { label: translate(locale, 'archive.shelf.freshness7d'), tone: 'warm' }
  return { label: formatDate(locale, ts), tone: 'cool' }
}

function isAutoGeneratedWeReadSummary(summary?: string): boolean {
  if (!summary) return true
  const s = summary.trim()
  return (
    // i18n-ignore: Legacy auto-generated WeRead summary prefix check
    s.startsWith('来源：微信读书') ||
    // i18n-ignore: Legacy auto-generated WeRead summary prefix check
    s.startsWith('微信读书同步') ||
    // i18n-ignore: Legacy auto-generated WeRead summary prefix check
    /^共\s*\d+\s*条划线/.test(s)
  )
}

export function ArchiveSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const noteOrganizerCfg = useMemo(
    () => normalizeNoteOrganizerSettings(ui.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
    [ui.noteOrganizer],
  )
  const handleTriggerOrganizeBook = useCallback(
    (arc: ArchiveItem, modeId?: string, doodleCount = 0) => {
      const mode =
        (modeId ? noteOrganizerCfg.modes.find((m) => m.id === modeId) : undefined) ??
        noteOrganizerCfg.modes.find((m) => m.id === noteOrganizerCfg.defaultModeId) ??
        noteOrganizerCfg.modes[0]
      const prompt = buildNoteOrganizeChatPrompt({
        scope: 'archive',
        archiveId: arc.id,
        archiveTitle: arc.title,
        mode,
        visualLayoutId: noteOrganizerCfg.defaultVisualLayout,
        doodleCount,
        ocrReady: Boolean(ui.noteOrganizerEnv?.ocrReady),
      })
      onInsertToComposer(
        {
          id: `organize:${arc.id}:${mode.id}`,
          label: t('archive.shelf.organizeChipLabel', { title: arc.title }),
          serializedBlock: prompt,
        },
        true,
      )
      if (doodleCount > 0 && !ui.noteOrganizerEnv?.ocrReady) {
        uiStore.showToast(
          t('archive.shelf.organizeDoodleNoOcrToast', { title: arc.title, count: doodleCount }),
        )
      }
    },
    [noteOrganizerCfg, onInsertToComposer, ui.noteOrganizerEnv?.ocrReady, uiStore, t],
  )
  const [shelf, setShelf] = useState<ArchiveItem[]>([])
  const [mindMaps, setMindMaps] = useState<MindMapDoc[]>([])
  const [metricsByArchiveId, setMetricsByArchiveId] = useState<Record<string, ArchiveNoteMetrics>>({})
  const [sourceFilter, setSourceFilter] = useState<'all' | 'weread' | 'local' | 'clip' | 'mind'>('all')
  const [sourceDetail, setSourceDetail] = useState('all')
  const [featureFilter, setFeatureFilter] = useState<'all' | 'doodle' | 'mind'>('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState('')
  const [importTags, setImportTags] = useState('')
  const [tagEditor, setTagEditor] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const [modalMode, setModalMode] = useState<'none' | 'url' | 'create' | 'weread' | 'file'>('none')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [statusPopoverId, setStatusPopoverId] = useState<string | null>(null)
  const [infoPopoverId, setInfoPopoverId] = useState<string | null>(null)

  // Batch Management State for Archive Space (#25)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedArchiveIds, setSelectedArchiveIds] = useState<string[]>([])
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)

  const [urlInput, setUrlInput] = useState('')
  const [urlTitle, setUrlTitle] = useState('')
  const [docTitle, setDocTitle] = useState('')
  const [docAuthor, setDocAuthor] = useState('')
  const [docContent, setDocContent] = useState('')

  // WeChat Reading (微信读书 WeRead) Importer State
  const [wereadImportTab, setWereadImportTab] = useState<'qr' | 'paste'>('qr')
  const [wereadRawText, setWereadRawText] = useState('')
  const [wereadTitle, setWereadTitle] = useState('')
  const [wereadAuthor, setWereadAuthor] = useState('')
  const [wereadPreview, setWereadPreview] = useState<WeReadImportPreview | null>(null)

  const [busy, setBusy] = useState(false)
  const canDeleteInDsh = overview?.isStandaloneMode !== false

  useEffect(() => {
    if (ui.archiveQuickModal !== 'none') {
      setModalMode(ui.archiveQuickModal)
      if (ui.archiveWeReadImport) {
        setWereadImportTab(ui.archiveWeReadImport.tab)
        if (ui.archiveWeReadImport.text !== undefined) {
          setWereadRawText(ui.archiveWeReadImport.text)
          setWereadPreview(null)
        }
      }
      uiStore.consumeArchiveQuickModal()
    }
  }, [ui.archiveQuickModal, ui.archiveWeReadImport, uiStore])

  useEffect(() => {
    if (!ui.archiveBatchRequested) return
    setBatchMode(true)
    uiStore.consumeArchiveBatch()
  }, [ui.archiveBatchRequested, uiStore])

  const namedMode = ui.buttonDisplayMode === 'text' ? 'text' : 'both'
  const weReadCount = shelf.filter((archive) => getArchiveSource(archive) === 'weread').length
  const activeSource = sourceFilter === 'weread' && !weReadCount ? 'all' : sourceFilter
  const mindMapByArchiveId = useMemo(() => {
    const map = new Map<string, MindMapDoc>()
    for (const doc of mindMaps) {
      if (doc.linkedArchiveId && !map.has(doc.linkedArchiveId)) {
        map.set(doc.linkedArchiveId, doc)
      }
    }
    return map
  }, [mindMaps])

  const availableCategories = useMemo(() => {
    const set = new Set<string>()
    for (const arc of shelf) {
      const cat = arc.wereadMeta?.category?.trim()
      if (cat) set.add(cat)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, toIntlLocale(locale)))
  }, [shelf, locale])

  const search = query.trim().toLocaleLowerCase().replace(/^#/, '')
  const candidates = shelf.filter((archive) => {
    if (activeSource === 'mind') return false
    const source = getArchiveSource(archive)
    if (activeSource !== 'all' && source !== activeSource) return false
    const effStatus = getEffectiveArchiveStatus(archive)
    if (statusFilter !== 'all' && statusFilter !== effStatus) return false
    if (categoryFilter !== 'all' && archive.wereadMeta?.category !== categoryFilter) return false
    if (featureFilter === 'doodle') {
      const m = metricsByArchiveId[archive.id] ?? EMPTY_ARCHIVE_METRICS
      if (m.doodleCards <= 0) return false
    } else if (featureFilter === 'mind') {
      if (!mindMapByArchiveId.has(archive.id)) return false
    }
    if (search && ![archive.title, archive.author, archive.summary, archive.wereadMeta?.category, ...archive.tags].join(' ').toLocaleLowerCase().includes(search)) return false
    if (sourceDetail === 'all' || activeSource === 'all') return true
    if (activeSource === 'weread') {
      const kind = archive.wereadMeta?.kind ?? (archive.sourceUrl?.includes('/MP_WXS_') ? 'article' : 'book')
      return kind === sourceDetail
    }
    if (activeSource === 'local') return archive.itemType === sourceDetail
    return getClipTag(archive) === sourceDetail
  })
  const tagCounts = new Map<string, number>()
  for (const archive of candidates) {
    for (const tag of archive.tags) {
      if (activeSource === 'clip' && CLIP_TAGS.some((name) => name === tag)) continue
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }
  const activeTag = tagCounts.has(tagFilter) ? tagFilter : ''
  const filteredArchives = activeTag ? candidates.filter((archive) => archive.tags.includes(activeTag)) : candidates

  const archives = useMemo(() => {
    const dir = ui.archiveSortOrder === 'asc' ? 1 : -1
    return [...filteredArchives].sort((a, b) => {
      let cmp = 0
      switch (ui.archiveSortBy) {
        case 'createdAt':
          cmp = (a.createdAt || 0) - (b.createdAt || 0)
          break
        case 'progress':
          cmp = getArchiveProgress(a) - getArchiveProgress(b)
          break
        case 'noteCount': {
          const ma = metricsByArchiveId[a.id] ?? EMPTY_ARCHIVE_METRICS
          const mb = metricsByArchiveId[b.id] ?? EMPTY_ARCHIVE_METRICS
          cmp = ma.totalCards + ma.commentCount - (mb.totalCards + mb.commentCount)
          break
        }
        case 'readingTime': {
          const sa = a.wereadMeta?.readingSeconds ?? 0
          const sb = b.wereadMeta?.readingSeconds ?? 0
          cmp = sa - sb
          break
        }
        case 'title':
          cmp = a.title.localeCompare(b.title, toIntlLocale(locale))
          break
        case 'lastRead':
        default:
          cmp = getRecentReadTs(a) - getRecentReadTs(b)
          break
      }
      if (cmp !== 0) return cmp * dir
      return a.title.localeCompare(b.title, toIntlLocale(locale))
    })
  }, [filteredArchives, metricsByArchiveId, ui.archiveSortBy, ui.archiveSortOrder, locale])

  const tags = [...tagCounts].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))

  const loadShelf = useCallback(async () => {
    const [res, mmRes] = await Promise.all([
      rsApi.listArchives({ includeNoteMetrics: true }),
      rsApi.listMindMaps().catch(() => ({ mindMaps: [] as MindMapDoc[] })),
    ])
    setShelf(res.archives)
    setMindMaps(mmRes.mindMaps)
    setMetricsByArchiveId(res.noteMetrics)
  }, [])

  const handleQuickChangeArchiveStatus = async (arc: ArchiveItem, nextStatus: ReadingStatus) => {
    if (!canDeleteInDsh || busy) return
    setBusy(true)
    try {
      await rsApi.updateProgress(arc.id, { readingStatus: nextStatus })
      setStatusPopoverId(null)
      await loadShelf()
      await onReloadOverview()
      const statusText = formatStatusLabel(nextStatus, locale)
      uiStore.showToast(
        getArchiveSource(arc) === 'weread'
          ? t('archive.shelf.statusUpdatedProtectedToast', { title: arc.title, status: statusText })
          : t('archive.shelf.statusUpdatedToast', { title: arc.title, status: statusText }),
      )
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const handleRestoreWeReadStatus = async (arc: ArchiveItem) => {
    if (!canDeleteInDsh || busy) return
    setBusy(true)
    try {
      await rsApi.updateProgress(arc.id, { restoreRemoteStatus: true })
      setStatusPopoverId(null)
      await loadShelf()
      await onReloadOverview()
      uiStore.showToast(t('archive.shelf.statusRestoredToast', { title: arc.title }))
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const handleToggleSortColumn = (col: ArchiveSortBy) => {
    if (ui.archiveSortBy === col) {
      uiStore.setArchiveSortPrefs(col, ui.archiveSortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      const defaultDir: SortDirection = col === 'title' ? 'asc' : 'desc'
      uiStore.setArchiveSortPrefs(col, defaultDir)
    }
  }

  const changeShelfFilter = (apply: () => void) => {
    apply()
    setSelectedArchiveIds([])
    setConfirmBatchDelete(false)
    setConfirmDeleteId(null)
  }

  const updateTags = async (ids: string[], patch: { add?: string[]; remove?: string[] }) => {
    if (!ids.length || busy) return
    setBusy(true)
    try {
      const { updatedCount } = await rsApi.updateArchiveTags(ids, patch)
      setTagDraft('')
      await loadShelf()
      uiStore.showToast(
        updatedCount
          ? t('archive.shelf.tagsUpdatedToast', { count: updatedCount })
          : t('archive.shelf.tagsSavedToast'),
      )
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const renderTagEditor = (ids: string[]) => (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void updateTags(ids, { add: parseArchiveTags(tagDraft) })
      }}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, flexBasis: '100%' }}
    >
      <input
        className="rs-input"
        aria-label={t('archive.shelf.tagInputAria')}
        placeholder={t('archive.shelf.tagInputPlaceholder')}
        value={tagDraft}
        onChange={(event) => setTagDraft(event.target.value)}
        style={{ minWidth: 0, flex: 1 }}
      />
      <button
        type="submit"
        className="rs-btn rs-btn-primary"
        disabled={busy || !parseArchiveTags(tagDraft).length}
        aria-label={t('archive.shelf.saveTagAria')}
        title={t('archive.shelf.saveTagAria')}
      >
        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('common.action.add')} />
      </button>
    </form>
  )

  const importTagInput = (
    <input
      className="rs-input"
      aria-label={t('archive.shelf.importTagInputAria')}
      placeholder={t('archive.shelf.importTagInputPlaceholder')}
      value={importTags}
      onChange={(event) => setImportTags(event.target.value)}
    />
  )
  useEffect(() => {
    void loadShelf().catch((error: Error) => uiStore.showToast(error.message))
  }, [loadShelf, ui.refreshTick, uiStore])

  useEffect(() => {
    if (modalMode !== 'weread' || !wereadRawText.trim()) {
      setWereadPreview(null)
      return
    }
    const t = setTimeout(() => {
      void rsApi
        .previewWeRead(wereadRawText, wereadTitle.trim() || undefined, wereadAuthor.trim() || undefined)
        .then((r) => setWereadPreview(r.preview))
        .catch(() => setWereadPreview(null))
    }, 220)
    return () => clearTimeout(t)
  }, [modalMode, wereadRawText, wereadTitle, wereadAuthor])

  const handleDeleteArchive = async (arcId: string) => {
    setBusy(true)
    try {
      await rsApi.deleteArchive(arcId)
      setConfirmDeleteId(null)
      setSelectedArchiveIds((prev) => prev.filter((id) => id !== arcId))
      uiStore.showToast(t('archive.shelf.deletedToast'))
      await loadShelf()
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleBatchUpdateStatus = async (status: ReadingStatus) => {
    if (selectedArchiveIds.length === 0) return
    setBusy(true)
    try {
      const res = await rsApi.batchUpdateArchivesStatus(selectedArchiveIds, status)
      await loadShelf()
      await onReloadOverview()
      const label =
        status === 'finished'
          ? t('archive.styles.readingStatus.finished')
          : status === 'reading'
            ? t('archive.styles.readingStatus.reading')
            : t('archive.styles.readingStatus.unread')
      uiStore.showToast(t('archive.shelf.batchStatusUpdatedToast', { count: res.updatedCount, status: label }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleBatchDeleteArchives = async () => {
    if (selectedArchiveIds.length === 0) return
    setBusy(true)
    try {
      const res = await rsApi.batchDeleteArchives(selectedArchiveIds)
      setSelectedArchiveIds([])
      setConfirmBatchDelete(false)
      await loadShelf()
      await onReloadOverview()
      uiStore.showToast(t('archive.shelf.batchDeletedToast', { count: res.removedCount }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleImportUrl = async () => {
    if (!urlInput.trim()) return
    setBusy(true)
    try {
      const { archive } = await rsApi.importUrl(urlInput.trim(), urlTitle.trim() || undefined, parseArchiveTags(importTags))
      setModalMode('none')
      setUrlInput('')
      setUrlTitle('')
      setImportTags('')
      uiStore.showToast(t('archive.shelf.urlImportedToast', { title: archive.title }))
      await onReloadOverview()
      uiStore.navigateToReader(archive.id)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleImportWeRead = async () => {
    if (!wereadRawText.trim()) return
    setBusy(true)
    try {
      const { result } = await rsApi.importWeRead(
        wereadRawText,
        wereadTitle.trim() || undefined,
        wereadAuthor.trim() || undefined,
        parseArchiveTags(importTags),
      )
      setModalMode('none')
      setWereadRawText('')
      setImportTags('')
      setWereadTitle('')
      setWereadAuthor('')
      setWereadPreview(null)
      uiStore.showToast(
        t('archive.shelf.wereadImportedToast', {
          title: result.archive.title,
          highlights: result.importedHighlights,
          thoughtPart: result.thoughtCount
            ? t('archive.shelf.wereadImportedThoughtPart', { count: result.thoughtCount })
            : '',
        }),
      )
      await onReloadOverview()
      await loadShelf()
      uiStore.navigateToReader(result.archive.id)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleWeReadFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const txt = String(reader.result || '')
      setWereadRawText(txt)
    }
    reader.readAsText(file, 'utf-8')
  }

  const handleCreateDoc = async () => {
    if (!docTitle.trim() || !docContent.trim()) return
    setBusy(true)
    try {
      const { archive } = await rsApi.createArchive({
        title: docTitle.trim(),
        author: docAuthor.trim() || undefined,
        itemType: 'markdown',
        content: docContent.trim(),
        tags: parseArchiveTags(importTags),
      })
      setModalMode('none')
      setDocTitle('')
      setDocAuthor('')
      setDocContent('')
      setImportTags('')
      uiStore.showToast(t('archive.shelf.createdDocToast', { title: archive.title }))
      await onReloadOverview()
      uiStore.navigateToReader(archive.id)
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const handleLocalFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setBusy(true)
    try {
      const result = await importLocalArchive(file, parseArchiveTags(importTags))
      if ('weReadText' in result) {
        setWereadRawText(result.weReadText)
        setWereadImportTab('paste')
        setModalMode('weread')
        uiStore.showToast(t('archive.shelf.wereadFormatDetectedToast'))
        return
      }
      const { archive } = result
      if (!archive) return
      setImportTags('')
      setModalMode('none')
      uiStore.showToast(t('archive.shelf.fileImportedToast', { title: archive.title }))
      await onReloadOverview()
      await loadShelf()
      uiStore.navigateToReader(archive.id)
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rs-archive-space" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="rs-page-header">
      {activeSource !== 'mind' && (
        <div className="rs-archive-controls" aria-label={t('archive.shelf.mainToolbarAria')}>
          <input
            type="search"
            className="rs-input"
            aria-label={t('archive.shelf.searchAria')}
            value={query}
            onChange={(e) => changeShelfFilter(() => setQuery(e.target.value))}
            placeholder={t('archive.shelf.searchPlaceholder')}
            style={{ width: 196 }}
          />
          <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
              <select
                className="rs-input"
                aria-label={t('archive.shelf.sortAria')}
                value={ui.archiveSortBy}
                onChange={(e) => uiStore.setArchiveSortPrefs(e.target.value as ArchiveSortBy, ui.archiveSortOrder)}
              >
                <option value="lastRead">{t('archive.shelf.sortLastRead')}</option>
                <option value="createdAt">{t('archive.shelf.sortCreatedAt')}</option>
                <option value="progress">{t('archive.shelf.sortProgress')}</option>
                <option value="noteCount">{t('archive.shelf.sortNoteCount')}</option>
                <option value="readingTime">{t('archive.shelf.sortReadingTime')}</option>
                <option value="title">{t('archive.shelf.sortTitle')}</option>
              </select>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={
                  ui.archiveSortOrder === 'asc'
                    ? t('archive.shelf.sortOrderAscAria')
                    : t('archive.shelf.sortOrderDescAria')
                }
                title={
                  ui.archiveSortOrder === 'asc'
                    ? t('archive.shelf.sortOrderAscTitle')
                    : t('archive.shelf.sortOrderDescTitle')
                }
                onClick={() =>
                  uiStore.setArchiveSortPrefs(ui.archiveSortBy, ui.archiveSortOrder === 'asc' ? 'desc' : 'asc')
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={ui.archiveSortOrder === 'asc' ? 'arrowUp' : 'arrowDown'}
                  label={ui.archiveSortOrder === 'asc' ? t('archive.shelf.sortAsc') : t('archive.shelf.sortDesc')}
                  size={11.5}
                />
              </button>
            </div>

            <div className="rs-segmented" role="group" aria-label={t('archive.shelf.viewModeAria')}>
              {(
                [
                  ['card', 'layoutGrid', t('archive.shelf.viewCard')],
                  ['list', 'toc', t('archive.shelf.viewList')],
                ] as Array<[ArchiveViewMode, RsIconName, string]>
              ).map(([vMode, ic, lb]) => (
                <button
                  key={vMode}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ui.archiveViewMode === vMode ? 'true' : 'false'}
                  aria-label={t('archive.shelf.viewModeOptionAria', { label: lb })}
                  title={t('archive.shelf.viewModeOptionTitle', { label: lb })}
                  onClick={() => uiStore.setArchiveViewMode(vMode)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}
            </div>

            {ui.archiveViewMode === 'card' && (
              <div className="rs-segmented" role="group" aria-label={t('archive.shelf.cardStyleAria')}>
                {(
                  [
                    ['gallery', 'layout', t('archive.shelf.cardStyleGallery')],
                    ['classic', 'gauge', t('archive.shelf.cardStyleClassic')],
                  ] as Array<[ArchiveCardStyle, RsIconName, string]>
                ).map(([cStyle, ic, lb]) => (
                  <button
                    key={cStyle}
                    type="button"
                    className="rs-segmented-item"
                    data-active={ui.archiveCardStyle === cStyle ? 'true' : 'false'}
                    aria-label={t('archive.shelf.cardStyleOptionAria', { label: lb })}
                    title={
                      cStyle === 'classic'
                        ? t('archive.shelf.cardStyleClassicTitle')
                        : t('archive.shelf.cardStyleGalleryTitle')
                    }
                    onClick={() => uiStore.setArchiveCardStyle(cStyle)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <details className="rs-advanced-filters">
            <summary
              className="rs-btn rs-btn-primary"
              aria-label={t('archive.shelf.importAndNew')}
              title={t('archive.shelf.importAndNewTitle')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('archive.shelf.importAndNew')} />
            </summary>
            <div className="rs-archive-controls" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.shelf.importUrlLabel')}
                title={t('archive.shelf.importUrlTitle')}
                onClick={() => setModalMode(modalMode === 'url' ? 'none' : 'url')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="globe" label={t('archive.shelf.importUrlLabel')} size={13.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.shelf.importWeReadLabel')}
                onClick={() => setModalMode(modalMode === 'weread' ? 'none' : 'weread')}
                title={t('archive.shelf.importWeReadTitle')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="weread" label={t('archive.shelf.importWeReadLabel')} size={13.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.shelf.createDocLabel')}
                title={t('archive.shelf.createDocTitle')}
                onClick={() => setModalMode(modalMode === 'create' ? 'none' : 'create')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('archive.shelf.createDocLabel')} size={13.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.shelf.importFileLabel')}
                title={t('archive.shelf.importFileTitle')}
                onClick={() => setModalMode(modalMode === 'file' ? 'none' : 'file')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="folder" label={t('archive.shelf.importFileLabel')} />
              </button>
            </div>
          </details>
          <button
            type="button"
            className={batchMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            aria-label={batchMode ? t('archive.shelf.exitBatchAria') : t('archive.shelf.enterBatchAria')}
            title={t('archive.shelf.batchToggleTitle')}
            onClick={() => {
              setBatchMode((v) => !v)
              setSelectedArchiveIds([])
              setConfirmBatchDelete(false)
            }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="checkSquare"
              label={batchMode ? t('archive.shelf.exitBatchLabel') : t('archive.shelf.enterBatchLabel')}
              size={13.5}
            />
          </button>
        </div>
      )}
      <div className="rs-archive-controls" aria-label={t('archive.shelf.filterBarAria')}>
        {activeSource !== 'mind' && (
          <div className="rs-segmented">
            {(
              [
                ['all', 'archive', t('archive.common.all')],
                ['reading', resolveReadingStatusVisual('reading', ui.readingStatusStyles).icon, t('archive.styles.readingStatus.reading')],
                ['unread', resolveReadingStatusVisual('unread', ui.readingStatusStyles).icon, t('archive.styles.readingStatus.unread')],
                ['finished', resolveReadingStatusVisual('finished', ui.readingStatusStyles).icon, t('archive.styles.readingStatus.finished')],
              ] as Array<[ReadingStatus | 'all', RsIconName, string]>
            ).map(([st, ic, label]) => (
              <button
                key={st}
                type="button"
                className="rs-segmented-item"
                data-active={statusFilter === st ? 'true' : 'false'}
                aria-label={t('archive.shelf.statusFilterAria', { label })}
                title={t('archive.shelf.statusFilterTitle', { label })}
                onClick={() => changeShelfFilter(() => setStatusFilter(st))}
              >
                <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
              </button>
            ))}
          </div>
        )}

        <div className="rs-segmented" role="group" aria-label={t('archive.shelf.sourceGroupAria')} style={{ flexWrap: 'wrap' }}>
          {([
            ['all', 'archive', t('nav.spaces.archive')],
            ['weread', 'weread', t('archive.shelf.sourceWeReadCount', { count: weReadCount })],
            ['local', 'folder', t('archive.source.localImport')],
            ['clip', 'clip', t('archive.source.clipArchive')],
            ['mind', 'mind', t('archive.shelf.sourceMindCount', { count: mindMaps.length })],
          ] as const).filter(([source]) => source !== 'weread' || weReadCount > 0).map(([source, icon, label]) => (
            <button
              key={source}
              type="button"
              className="rs-segmented-item"
              data-active={activeSource === source ? 'true' : 'false'}
              aria-pressed={activeSource === source}
              onClick={() =>
                changeShelfFilter(() => {
                  setSourceFilter(source)
                  setSourceDetail('all')
                  setTagFilter('')
                  if (source === 'mind') {
                    setBatchMode(false)
                    setModalMode('none')
                  }
                })
              }
            >
              <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={icon} label={label} />
            </button>
          ))}
        </div>
        {activeSource !== 'mind' && (() => {
          const sourceDetailOptions: Array<[string, string]> =
            activeSource === 'weread'
              ? [
                  ['all', t('archive.common.all')],
                  ['book', t('archive.weread.bookKindBook')],
                  ['article', t('archive.source.wechatOfficial')],
                ]
              : activeSource === 'local'
                ? [
                    ['all', t('archive.shelf.detailAllFormats')],
                    ['pdf', 'PDF'],
                    ['epub', 'EPUB'],
                    ['markdown', 'Markdown'],
                  ]
                : activeSource === 'clip'
                  ? [
                      ['all', t('archive.shelf.detailAllClips')],
                      ...CLIP_TAGS.map((tag): [string, string] => [tag, formatClipTagLabel(tag, locale)]),
                    ]
                  : []
          const activeAdvChips: Array<{ key: string; label: string; onClear: () => void }> = []
          if (activeSource !== 'all' && sourceDetail !== 'all') {
            const detailLabel = sourceDetailOptions.find(([v]) => v === sourceDetail)?.[1] || sourceDetail
            activeAdvChips.push({
              key: 'sourceDetail',
              label: detailLabel,
              onClear: () => changeShelfFilter(() => setSourceDetail('all')),
            })
          }
          if (featureFilter !== 'all') {
            activeAdvChips.push({
              key: 'feature',
              label: featureFilter === 'doodle' ? t('archive.shelf.featureDoodle') : t('archive.shelf.featureMind'),
              onClear: () => changeShelfFilter(() => setFeatureFilter('all')),
            })
          }
          if (categoryFilter !== 'all') {
            activeAdvChips.push({
              key: 'category',
              label: t('archive.shelf.categoryChip', { category: categoryFilter }),
              onClear: () => changeShelfFilter(() => setCategoryFilter('all')),
            })
          }
          return (
            <>
              <details className="rs-advanced-filters">
                <summary
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('archive.shelf.advancedFilterAria')}
                  title={t('archive.shelf.advancedFilterTitle')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="layout"
                    label={
                      activeAdvChips.length > 0
                        ? t('archive.shelf.advancedFilterActive', { count: activeAdvChips.length })
                        : t('archive.shelf.advancedFilterLabel')
                    }
                  />
                </summary>
                {activeSource !== 'all' && (
                  <div
                    role="group"
                    aria-label={t('archive.shelf.detailGroupAria')}
                    className="rs-controls-compact"
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}
                  >
                    {sourceDetailOptions.map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={sourceDetail === value}
                        aria-pressed={sourceDetail === value}
                        aria-label={label}
                        title={label}
                        onClick={() =>
                          changeShelfFilter(() => {
                            setSourceDetail(value)
                            setTagFilter('')
                          })
                        }
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label={label} />
                      </button>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div
                    role="group"
                    aria-label={t('archive.shelf.featureGroupAria')}
                    className="rs-controls-compact"
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}
                  >
                    {(
                      [
                        ['all', 'layout', t('archive.shelf.featureAll')],
                        ['doodle', 'crop', t('archive.shelf.featureDoodle')],
                        ['mind', 'mind', t('archive.shelf.featureMind')],
                      ] as Array<['all' | 'doodle' | 'mind', RsIconName, string]>
                    ).map(([fKey, ic, lb]) => (
                      <button
                        key={fKey}
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={featureFilter === fKey ? 'true' : 'false'}
                        aria-pressed={featureFilter === fKey}
                        aria-label={t('archive.shelf.featureOptionAria', { label: lb })}
                        title={t('archive.shelf.featureOptionAria', { label: lb })}
                        onClick={() => changeShelfFilter(() => setFeatureFilter(fKey))}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                      </button>
                    ))}

                    {availableCategories.length > 0 && (
                      <select
                        className="rs-input"
                        aria-label={t('archive.shelf.categorySelectAria')}
                        value={categoryFilter}
                        onChange={(e) => changeShelfFilter(() => setCategoryFilter(e.target.value))}
                        style={{ fontSize: 11.5, padding: '4px 8px' }}
                      >
                        <option value="all">{t('archive.shelf.allCategoriesOption', { count: availableCategories.length })}</option>
                        {availableCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {t('archive.shelf.categoryChip', { category: cat })}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </details>
              {activeAdvChips.map((chip) => (
                <span key={chip.key} className="rs-tag-active">
                  <span title={t('archive.shelf.currentFilterTitle', { label: chip.label })}>{chip.label}</span>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('archive.shelf.clearFilterChip', { label: chip.label })}
                    title={t('archive.shelf.clearFilterChip', { label: chip.label })}
                    onClick={chip.onClear}
                  >
                    <RsIcon mode={ui.iconStyle} name="close" size={12} />
                  </button>
                </span>
              ))}
              <TagFilterSection
                ui={ui}
                name={t('archive.shelf.tagFilterSectionName')}
                tags={tags}
                activeTag={activeTag}
                onChange={(tag) => changeShelfFilter(() => setTagFilter(tag))}
              />
              <span style={{ whiteSpace: 'nowrap', fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('archive.shelf.totalArchivesCount', { count: archives.length })}
              </span>
            </>
          )
        })()}
      </div>
      </div>
      {activeSource === 'mind' ? (
        <MindMapGalleryGrid
          maps={mindMaps}
          archives={shelf}
          uiStore={uiStore}
          canDeleteInDsh={canDeleteInDsh}
          onSelectMindMap={(doc) => uiStore.navigateToMindMap(doc.id)}
          onReload={async () => {
            await loadShelf()
            await onReloadOverview()
          }}
          onCreateNewRequest={() => uiStore.setActiveSpace('mind')}
        />
      ) : (
        <>
      {modalMode === 'file' && (
        <div className="rs-card" style={{ display: 'grid', gap: 8 }}>
          <label htmlFor="rs-archive-file">{t('archive.shelf.importLocalFileLabel')}</label>
          {importTagInput}
          <input id="rs-archive-file" type="file" disabled={busy}
            accept=".md,.txt,.markdown,.html,.epub,.pdf" onChange={handleLocalFileUpload} />
        </div>
      )}

      {/* Multi-Select Batch Archive Management Console (#25) */}
      {batchMode && (
        <div
          className="rs-card"
          style={{
            padding: '11px 14px',
            border: '1.5px solid var(--rs-accent)',
            background: 'var(--rs-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 650, fontSize: 12.5, color: 'var(--rs-accent)' }}>
              {t('archive.shelf.batchSelectedCount', { selected: selectedArchiveIds.length, total: archives.length })}
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('archive.shelf.selectAllListAria')}
              title={t('archive.shelf.selectAllListTitle')}
              onClick={() => setSelectedArchiveIds(archives.map((a) => a.id))}
              style={{ padding: '3px 8px', fontSize: 11.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label={t('archive.common.selectAll')} size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('archive.common.invertSelection')}
              title={t('archive.common.invertSelection')}
              onClick={() =>
                setSelectedArchiveIds((prev) =>
                  archives.filter((a) => !prev.includes(a.id)).map((a) => a.id),
                )
              }
              style={{ padding: '3px 8px', fontSize: 11.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="swap" label={t('archive.common.invertSelection')} size={11.5} />
            </button>
            {selectedArchiveIds.length > 0 && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('archive.common.clearSelection')}
                title={t('archive.shelf.clearSelectedArchivesTitle')}
                onClick={() => {
                  setSelectedArchiveIds([])
                  setConfirmBatchDelete(false)
                }}
                style={{ padding: '3px 8px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('archive.common.clearSelection')} size={11.5} />
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('archive.shelf.batchAddTagLabel')}
              title={t('archive.shelf.batchAddTagTitle')}
              disabled={!canDeleteInDsh || selectedArchiveIds.length === 0}
              onClick={() => {
                setTagDraft('')
                setTagEditor(tagEditor === '' ? null : '')
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={t('archive.shelf.batchAddTagLabel')} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedArchiveIds.length === 0 || busy || !canDeleteInDsh}
              aria-label={t('archive.shelf.batchSetReadingAria')}
              title={canDeleteInDsh ? t('archive.shelf.batchSetReadingTitle') : t('archive.shelf.externalReadOnlyTitle')}
              onClick={() => void handleBatchUpdateStatus('reading')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('archive.shelf.batchSetReadingLabel')} size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedArchiveIds.length === 0 || busy || !canDeleteInDsh}
              aria-label={t('archive.shelf.batchSetUnreadAria')}
              title={canDeleteInDsh ? t('archive.shelf.batchSetUnreadTitle') : t('archive.shelf.externalReadOnlyTitle')}
              onClick={() => void handleBatchUpdateStatus('unread')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label={t('archive.shelf.batchSetUnreadLabel')} size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedArchiveIds.length === 0 || busy || !canDeleteInDsh}
              aria-label={t('archive.shelf.batchSetFinishedAria')}
              title={canDeleteInDsh ? t('archive.shelf.batchSetFinishedTitle') : t('archive.shelf.externalReadOnlyTitle')}
              onClick={() => void handleBatchUpdateStatus('finished')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('archive.shelf.batchSetFinishedLabel')} size={11.5} />
            </button>

            {canDeleteInDsh ? (
              confirmBatchDelete ? (
                <>
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-solid"
                    disabled={selectedArchiveIds.length === 0 || busy}
                    aria-label={t('archive.shelf.confirmBatchDeleteAria', { count: selectedArchiveIds.length })}
                    title={t('archive.shelf.confirmBatchDeleteTitle')}
                    onClick={() => void handleBatchDeleteArchives()}
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="trash"
                      label={t('archive.shelf.confirmBatchDeleteLabel', { count: selectedArchiveIds.length })}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('archive.shelf.cancelBatchDeleteAria')}
                    title={t('common.action.cancel')}
                    onClick={() => setConfirmBatchDelete(false)}
                    style={{ fontSize: 11.5, padding: '4px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11.5} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  disabled={selectedArchiveIds.length === 0 || busy}
                  aria-label={t('archive.shelf.batchDeleteAria')}
                  title={t('archive.shelf.batchDeleteTitle')}
                  onClick={() => setConfirmBatchDelete(true)}
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('archive.shelf.batchDeleteLabel')} size={11.5} />
                </button>
              )
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                {t('archive.shelf.externalVaultNoBatchDelete')}
              </span>
            )}
          </div>
          {tagEditor === '' && selectedArchiveIds.length > 0 && renderTagEditor(selectedArchiveIds)}
        </div>
      )}

      {/* URL / WeChat / Xiaohongshu Share-Text Importer Drawer */}
      {modalMode === 'url' && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SpaceIcon uiStore={uiStore} name="globe" size={14.5} />
                <span>{t('archive.shelf.urlDrawerTitle')}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('archive.shelf.urlDrawerDesc')}
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('archive.shelf.closeUrlDrawerAria')}
              title={t('common.action.close')}
              onClick={() => setModalMode('none')}
              style={{ padding: '4px 6px' }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={14} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {importTagInput}
            <input
              type="text"
              className="rs-input"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleImportUrl()
              }}
              placeholder={t('archive.shelf.urlInputPlaceholder')}
              style={{ flex: 2, minWidth: 220 }}
            />
            <input
              type="text"
              className="rs-input"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              placeholder={t('archive.shelf.urlTitlePlaceholder')}
              style={{ flex: 1, minWidth: 140 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={busy || !urlInput.trim()}
              aria-label={t('archive.shelf.fetchAndReadLabel')}
              title={t('archive.shelf.fetchAndReadTitle')}
              onClick={() => void handleImportUrl()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="download"
                label={busy ? t('archive.shelf.fetchingUrl') : t('archive.shelf.fetchAndReadLabel')}
                size={13}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              disabled={busy}
              aria-label={t('archive.shelf.pasteBodyLabel')}
              title={t('archive.shelf.pasteBodyTitle')}
              onClick={async () => {
                try {
                  const clip =
                    typeof navigator !== 'undefined' && navigator.clipboard?.readText
                      ? (await navigator.clipboard.readText()).trim()
                      : ''
                  if (clip) {
                    const firstLine =
                      clip
                        .split('\n')
                        .map((l) => l.replace(/^#+\s*/, '').trim())
                        .find((l) => l.length >= 2)
                        ?.slice(0, 36) || t('archive.shelf.clipboardFallbackTitle')
                    setDocTitle(urlTitle.trim() || firstLine)
                    setDocContent(clip)
                    setModalMode('create')
                    uiStore.showToast(t('archive.shelf.clipboardBodyLoadedToast'))
                    return
                  }
                } catch {
                  /* fallback to manual paste drawer */
                }
                if (urlTitle.trim()) setDocTitle(urlTitle.trim())
                setModalMode('create')
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('archive.shelf.pasteBodyLabel')} size={13} />
            </button>
          </div>
        </div>
      )}

      {/* WeChat Reading (WeRead) QR Scan Sync + Paste/Upload Notes Importer Drawer (#9) */}
      {modalMode === 'weread' && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SpaceIcon uiStore={uiStore} name="vocab" size={14.5} />
                <span>{t('archive.shelf.wereadDrawerTitle')}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                {t('archive.shelf.wereadDrawerDesc')}
              </div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <div className="rs-segmented" style={{ padding: 2 }}>
                {(
                  [
                    ['qr', 'qrcode', t('archive.shelf.wereadTabQr')],
                    ['paste', 'copy', t('archive.shelf.wereadTabPaste')],
                  ] as const
                ).map(([tabKey, ic, lb]) => (
                  <button
                    key={tabKey}
                    type="button"
                    className="rs-segmented-item"
                    data-active={wereadImportTab === tabKey ? 'true' : 'false'}
                    aria-label={lb}
                    title={lb}
                    onClick={() => setWereadImportTab(tabKey)}
                    style={{ fontSize: 11.5, padding: '3px 9px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={12} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('archive.shelf.closeWeReadDrawerAria')}
                title={t('common.action.close')}
                onClick={() => setModalMode('none')}
                style={{ padding: '4px 6px' }}
              >
                <RsIcon name="close" mode={ui.iconStyle} size={14} />
              </button>
            </div>
          </div>

          {importTagInput}
          {wereadImportTab === 'qr' ? (
            <WeReadOnlineSyncPanel
              uiStore={uiStore}
              canWriteInDsh={canDeleteInDsh}
              tags={parseArchiveTags(importTags)}
              onImported={async (firstArcId) => {
                await onReloadOverview()
                await loadShelf()
                if (firstArcId) {
                  setModalMode('none')
                  uiStore.navigateToReader(firstArcId)
                }
              }}
            />
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="rs-input"
                  value={wereadTitle}
                  onChange={(e) => setWereadTitle(e.target.value)}
                  placeholder={t('archive.shelf.wereadOverrideTitlePlaceholder')}
                  style={{ flex: 2, minWidth: 180 }}
                />
                <input
                  type="text"
                  className="rs-input"
                  value={wereadAuthor}
                  onChange={(e) => setWereadAuthor(e.target.value)}
                  placeholder={t('archive.shelf.wereadAuthorPlaceholder')}
                  style={{ flex: 1, minWidth: 130 }}
                />
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('archive.shelf.readClipboardLabel')}
                  title={t('archive.shelf.readClipboardTitle')}
                  onClick={async () => {
                    try {
                      const clip =
                        typeof navigator !== 'undefined' && navigator.clipboard?.readText
                          ? await navigator.clipboard.readText()
                          : ''
                      if (clip.trim()) {
                        setWereadRawText(clip)
                        uiStore.showToast(t('archive.shelf.clipboardReadSuccessToast'))
                      } else {
                        uiStore.showToast(t('archive.shelf.clipboardEmptyToast'))
                      }
                    } catch {
                      uiStore.showToast(t('archive.shelf.clipboardManualPasteToast', { mod: primaryModifierLabel() }))
                    }
                  }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('archive.shelf.readClipboardLabel')} size={12.5} />
                </button>
                <label className="rs-btn rs-btn-secondary" title={t('archive.shelf.uploadWeReadFileTitle')} style={{ cursor: 'pointer' }}>
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label={t('archive.shelf.uploadWeReadFileLabel')} size={12.5} />
                  <input
                    type="file"
                    accept=".txt,.md,.markdown,.json"
                    onChange={handleWeReadFileUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              <textarea
                rows={6}
                className="rs-input"
                value={wereadRawText}
                onChange={(e) => setWereadRawText(e.target.value)}
                placeholder={t('archive.shelf.wereadPastePlaceholder')}
                style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.55 }}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>
                  {wereadPreview && wereadPreview.highlightCount > 0 ? (
                    <span>
                      {t('archive.shelf.wereadDetectedPreview', {
                        title: wereadPreview.bookTitle,
                        authorPart: wereadPreview.author
                          ? t('archive.shelf.wereadDetectedAuthorPart', { author: wereadPreview.author })
                          : '',
                        chapters: wereadPreview.chapterCount,
                        highlights: wereadPreview.highlightCount,
                        thoughtPart:
                          wereadPreview.thoughtCount > 0
                            ? t('archive.shelf.wereadDetectedThoughtPart', { count: wereadPreview.thoughtCount })
                            : '',
                      })}
                    </span>
                  ) : wereadRawText.trim() ? (
                    <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.wereadParsingHint')}</span>
                  ) : (
                    <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.wereadWaitingHint')}</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label={t('archive.shelf.cancelImportAria')}
                    title={t('common.action.cancel')}
                    onClick={() => setModalMode('none')}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12.5} />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    disabled={busy || !wereadRawText.trim() || (wereadPreview !== null && wereadPreview.highlightCount === 0)}
                    aria-label={t('archive.shelf.importWeReadBtnAria')}
                    title={t('archive.shelf.importWeReadBtnTitle')}
                    onClick={() => void handleImportWeRead()}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="save"
                      label={busy ? t('archive.shelf.importingLabel') : t('archive.shelf.importWeReadBtnAria')}
                      size={12.5}
                    />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Create Book/Doc Drawer */}
      {modalMode === 'create' && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t('archive.shelf.createDrawerTitle')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {importTagInput}
            <input
              type="text"
              className="rs-input"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder={t('archive.shelf.createTitlePlaceholder')}
              style={{ flex: 2 }}
            />
            <input
              type="text"
              className="rs-input"
              value={docAuthor}
              onChange={(e) => setDocAuthor(e.target.value)}
              placeholder={t('archive.shelf.createAuthorPlaceholder')}
              style={{ flex: 1 }}
            />
          </div>
          <textarea
            rows={6}
            className="rs-input"
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            placeholder={t('archive.shelf.createContentPlaceholder')}
            style={{ width: '100%', resize: 'vertical' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={t('archive.shelf.cancelCreateAria')}
              title={t('common.action.cancel')}
              onClick={() => setModalMode('none')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={12.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={busy}
              aria-label={t('archive.shelf.saveAndReadLabel')}
              title={t('archive.shelf.saveAndReadTitle')}
              onClick={() => void handleCreateDoc()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('archive.shelf.saveAndReadLabel')} size={12.5} />
            </button>
          </div>
        </div>
      )}

      {/* Dual Shelf View: Card View (`gallery` | `classic`) & High-Density List View (`list`) */}
      {(() => {
        const renderStatusPopover = (arc: ArchiveItem) => {
          if (statusPopoverId !== arc.id) return null
          const curStatus = getEffectiveArchiveStatus(arc)
          const remoteSt = arc.wereadMeta?.readingStatus
          const remoteProg = arc.wereadMeta?.progress
          return (
            <div
              className="rs-popover-panel"
              role="region"
              aria-label={t('archive.shelf.statusPopoverAria', { title: arc.title })}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ color: 'var(--rs-ink-1)', fontSize: 12 }}>{t('archive.shelf.statusPopoverTitle')}</strong>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('archive.shelf.closeStatusPopoverAria')}
                  title={t('common.action.close')}
                  onClick={() => setStatusPopoverId(null)}
                  style={{ padding: '2px 4px' }}
                >
                  <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
                </button>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['unread', 'reading', 'finished'] as const).map((stKey) => {
                  const vis = resolveReadingStatusVisual(stKey, ui.readingStatusStyles)
                  const active = curStatus === stKey
                  return (
                    <button
                      key={stKey}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={active ? 'true' : 'false'}
                      disabled={!canDeleteInDsh || busy}
                      aria-label={t('archive.shelf.setStatusAria', { label: vis.fullLabel })}
                      title={t('archive.shelf.setStatusTitle', { label: vis.fullLabel })}
                      onClick={() => void handleQuickChangeArchiveStatus(arc, stKey)}
                      style={
                        active
                          ? {
                              background: vis.softBg,
                              borderColor: vis.borderColor,
                              color: vis.color,
                              fontWeight: 600,
                            }
                          : undefined
                      }
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={vis.icon} label={vis.fullLabel} size={11.5} />
                    </button>
                  )
                })}
              </div>
              {arc.wereadMeta && (
                <div
                  style={{
                    paddingTop: 6,
                    borderTop: '1px dashed var(--rs-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 6,
                    fontSize: 11,
                  }}
                >
                  <span>
                    {t('archive.shelf.wereadRemoteStatusLabel')}
                    <strong>{remoteSt ? formatStatusLabel(remoteSt, locale) : t('archive.shelf.unmarkedStatus')}</strong>
                    {remoteProg !== undefined ? t('archive.shelf.remoteProgressParens', { progress: remoteProg }) : ''}
                    {arc.localStatusOverride ? t('archive.shelf.localProtectedSuffix') : ''}
                  </span>
                  {arc.localStatusOverride && canDeleteInDsh && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      disabled={busy}
                      aria-label={t('archive.shelf.restoreRemoteStatusAria')}
                      title={t('archive.shelf.restoreRemoteStatusTitle')}
                      onClick={() => void handleRestoreWeReadStatus(arc)}
                      style={{ padding: '2px 8px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('archive.shelf.restoreRemoteStatusLabel')} size={10.5} />
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        }

        const renderArchiveInfoPopover = (arc: ArchiveItem, m: ArchiveNoteMetrics, linkedMindMap?: MindMapDoc) => {
          if (infoPopoverId !== arc.id) return null
          const curStatus = getEffectiveArchiveStatus(arc)
          const weRead = arc.wereadMeta
          const fmtTs = (v?: number) =>
            v && v > 0
              ? formatDate(locale, v, {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                })
              : '—'
          const durText = formatReadingDurationText(arc, locale) || '—'
          return (
            <div
              className="rs-popover-panel"
              role="region"
              aria-label={t('archive.shelf.infoPopoverAria', { title: arc.title })}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ color: 'var(--rs-ink-1)', fontSize: 12 }}>{t('archive.shelf.infoPopoverTitle')}</strong>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={t('archive.shelf.closeInfoPopoverAria')}
                  title={t('common.action.close')}
                  onClick={() => setInfoPopoverId(null)}
                  style={{ padding: '2px 4px' }}
                >
                  <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
                </button>
              </div>
              <div className="rs-meta-kv-grid">
                <div>
                  <strong>{t('archive.shelf.metaFormat')}</strong>
                  {formatItemBadge(arc.itemType, arc.sourceUrl, locale)}
                  {weRead?.category ? ` · ${weRead.category}` : ''}
                </div>
                <div><strong>{t('archive.shelf.metaLocalPath')}</strong><code>{arc.notePath}</code></div>
                <div>
                  <strong>{t('archive.shelf.metaLocalStatus')}</strong>
                  {formatStatusLabel(curStatus, locale)} ({arc.progress}%)
                  {arc.localStatusOverride ? t('archive.shelf.metaLocalOverridden') : ''}
                </div>
                {weRead && (
                  <div>
                    <strong>{t('archive.shelf.metaRemoteStatus')}</strong>
                    {weRead.readingStatus ? formatStatusLabel(weRead.readingStatus, locale) : t('archive.shelf.unmarkedStatus')}
                    {weRead.progress !== undefined ? ` (${weRead.progress}%)` : ''}
                  </div>
                )}
                <div>
                  <strong>{t('archive.shelf.metaNoteStats')}</strong>
                  {t('archive.shelf.metaNoteStatsValue', {
                    total: m.totalCards,
                    highlights: m.highlightCards,
                    doodles: m.doodleCards,
                    comments: m.commentCount,
                  })}
                </div>
                {weRead?.bookId ? <div><strong>{t('archive.shelf.metaRemoteBookId')}</strong><code>{weRead.bookId}</code></div> : null}
                <div><strong>{t('archive.shelf.metaDuration')}</strong>{durText}</div>
                <div><strong>{t('archive.shelf.metaCreatedAt')}</strong>{fmtTs(arc.createdAt)}</div>
                <div><strong>{t('archive.shelf.metaLastRead')}</strong>{fmtTs(getRecentReadTs(arc))}</div>
                {weRead?.finishedAt ? <div><strong>{t('archive.shelf.metaFinishedAt')}</strong>{fmtTs(weRead.finishedAt)}</div> : null}
                {weRead?.watermark ? <div><strong>{t('archive.shelf.metaWatermark')}</strong><code>{weRead.watermark}</code></div> : null}
                <div>
                  <strong>{t('archive.shelf.metaLinkedMap')}</strong>
                  {linkedMindMap ? t('archive.common.bookQuote', { title: linkedMindMap.title }) : t('archive.shelf.metaNotCreated')}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px dashed var(--rs-border)' }}>
                {arc.localStatusOverride && weRead && canDeleteInDsh && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    disabled={busy}
                    aria-label={t('archive.shelf.restoreRemoteStatusLabel')}
                    title={t('archive.shelf.restoreRemoteShortTitle')}
                    onClick={() => void handleRestoreWeReadStatus(arc)}
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('archive.shelf.restoreRemoteStatusLabel')} size={11} />
                  </button>
                )}
                {linkedMindMap && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label={t('archive.shelf.openLinkedMapAria')}
                    title={t('archive.shelf.openLinkedMapTitle', { title: linkedMindMap.title })}
                    onClick={() => uiStore.navigateToMindMap(linkedMindMap.id)}
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('archive.shelf.openMapLabel')} size={11} />
                  </button>
                )}
                {weRead?.readerUrl && (
                  <a
                    className="rs-btn rs-btn-pill"
                    href={weRead.readerUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t('archive.shelf.openWeReadWebAria')}
                    title={t('archive.shelf.openWeReadWebTitle')}
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('archive.shelf.openWeReadWebLabel')} size={11} />
                  </a>
                )}
              </div>
            </div>
          )
        }

        const renderStatusPillButton = (arc: ArchiveItem) => {
          const status = getEffectiveArchiveStatus(arc)
          const vis = resolveReadingStatusVisual(status, ui.readingStatusStyles)
          const hasLocalDiff = Boolean(
            arc.localStatusOverride && arc.wereadMeta?.readingStatus && arc.wereadMeta.readingStatus !== status,
          )
          return (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={statusPopoverId === arc.id ? 'true' : 'false'}
              aria-label={t('archive.shelf.statusPillAria', { label: vis.label })}
              title={
                hasLocalDiff
                  ? t('archive.shelf.statusPillLocalDiffTitle', {
                      local: vis.fullLabel,
                      remote: formatStatusLabel(arc.wereadMeta!.readingStatus!, locale),
                    })
                  : t('archive.shelf.statusPillDefaultTitle', { label: vis.fullLabel })
              }
              onClick={(e) => {
                e.stopPropagation()
                setStatusPopoverId((prev) => (prev === arc.id ? null : arc.id))
                setInfoPopoverId(null)
              }}
              style={{
                padding: '1px 8px',
                height: 22,
                borderRadius: 999,
                fontSize: 10.5,
                fontWeight: 600,
                background: vis.softBg,
                borderColor: vis.borderColor,
                color: vis.color,
                flexShrink: 0,
              }}
            >
              {hasLocalDiff && (
                <span
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: '50%',
                    background: vis.color,
                    flexShrink: 0,
                  }}
                />
              )}
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={vis.icon}
                label={vis.label}
                size={10.5}
              />
            </button>
          )
        }

        if (ui.archiveViewMode === 'list') {
          const sortIndicatorIcon = (col: ArchiveSortBy): RsIconName =>
            ui.archiveSortBy !== col ? 'arrowUpDown' : ui.archiveSortOrder === 'asc' ? 'arrowUp' : 'arrowDown'
          const columnSort = (col: ArchiveSortBy) =>
            ui.archiveSortBy === col ? (ui.archiveSortOrder === 'asc' ? 'ascending' : 'descending') : undefined
          return (
            <div className="rs-archive-list-wrap">
              <table className="rs-archive-list-table" aria-label={t('archive.shelf.listTableAria')}>
                <thead>
                  <tr>
                    {batchMode && <th style={{ width: 32 }} aria-label={t('archive.shelf.colSelectAria')} />}
                    <th data-col="title" scope="col" aria-sort={columnSort('title')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.sortByTitleAria')}
                        title={t('archive.shelf.sortByTitleTitle')}
                        onClick={() => handleToggleSortColumn('title')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('title')} label={t('archive.shelf.colTitle')} size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="status">{t('archive.shelf.colStatus')}</th>
                    <th data-col="progress" scope="col" aria-sort={columnSort('progress')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.sortByProgressAria')}
                        title={t('archive.shelf.sortByProgressTitle')}
                        onClick={() => handleToggleSortColumn('progress')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('progress')} label={t('archive.shelf.colProgress')} size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="notes" aria-sort={columnSort('noteCount')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.sortByNotesAria')}
                        title={t('archive.shelf.sortByNotesTitle')}
                        onClick={() => handleToggleSortColumn('noteCount')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('noteCount')} label={t('archive.shelf.colNotes')} size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="freshness" aria-sort={columnSort('lastRead')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.sortByFreshnessAria')}
                        title={t('archive.shelf.sortByFreshnessTitle')}
                        onClick={() => handleToggleSortColumn('lastRead')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('lastRead')} label={t('archive.shelf.colFreshness')} size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="actions">{t('archive.shelf.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {archives.map((arc, idx) => {
                    const isSelected = selectedArchiveIds.includes(arc.id)
                    const weRead = arc.wereadMeta
                    const isWeRead = getArchiveSource(arc) === 'weread'
                    const isWeReadArticle = weRead?.kind === 'article' || arc.sourceUrl?.includes('/MP_WXS_')
                    const subtitle = [...new Set([
                      isWeRead ? t('archive.source.weread') : formatItemBadge(arc.itemType, arc.sourceUrl, locale),
                      isWeReadArticle ? t('archive.source.wechatShort') : undefined,
                      arc.author?.trim(), weRead?.category?.trim(),
                    ].filter(Boolean))].join(' · ')
                    const progress = getArchiveProgress(arc)
                    const m = metricsByArchiveId[arc.id] ?? EMPTY_ARCHIVE_METRICS
                    const linkedMindMap = mindMapByArchiveId.get(arc.id)
                    const freshness = formatFreshnessBadge(arc, locale)
                    const hasOpenRowDrawer = statusPopoverId === arc.id || infoPopoverId === arc.id
                    const durListText = isWeRead ? formatReadingDurationText(arc, locale) : ''
                    return (
                      <Fragment key={arc.id}>
                        <tr
                          className="rs-archive-list-row"
                          onClick={
                            batchMode
                              ? () =>
                                  setSelectedArchiveIds((prev) =>
                                    prev.includes(arc.id) ? prev.filter((id) => id !== arc.id) : [...prev, arc.id],
                                  )
                              : undefined
                          }
                          style={{
                            background: isSelected ? 'var(--rs-accent-soft)' : undefined,
                            cursor: batchMode ? 'pointer' : 'default',
                          }}
                        >
                          {batchMode && (
                            <td>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                style={{ margin: 0, accentColor: 'var(--rs-accent)', pointerEvents: 'none' }}
                              />
                            </td>
                          )}
                          <td data-col="title">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                              <BookCoverThumb
                                title={arc.title}
                                archive={arc}
                                seedIndex={idx}
                                size="sm"
                                onClick={batchMode ? undefined : () => uiStore.navigateToReader(arc.id)}
                              />
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                  onClick={batchMode ? undefined : () => uiStore.navigateToReader(arc.id)}
                                  title={arc.title}
                                  style={{
                                    fontWeight: 600,
                                    fontSize: 13,
                                    color: 'var(--rs-ink-1)',
                                    cursor: 'pointer',
                                    overflowWrap: 'anywhere',
                                  }}
                                >
                                  {arc.title}
                                </div>
                                <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                                  {subtitle}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td data-col="status" onClick={(e) => e.stopPropagation()}>{renderStatusPillButton(arc)}</td>
                          <td data-col="progress">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <div style={{ width: 44, maxWidth: '55%', height: 4, borderRadius: 99, background: 'var(--rs-surface-subtle)', overflow: 'hidden', flexShrink: 0 }}>
                                <div style={{ width: `${progress}%`, height: '100%', background: 'var(--rs-accent)' }} />
                              </div>
                              <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-2)' }}>{progress}%</span>
                            </div>
                          </td>
                          <td data-col="notes" style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
                            {m.totalCards > 0 ? (
                              <span>
                                {t('archive.shelf.listNotesCardsPrefix')}
                                <strong>{m.totalCards}</strong>
                                {m.doodleCards > 0 ? t('archive.shelf.listNotesDoodleSuffix', { count: m.doodleCards }) : ''}
                                {m.commentCount > 0 ? t('archive.shelf.listNotesCommentSuffix', { count: m.commentCount }) : ''}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.noCardsYet')}</span>
                            )}
                          </td>
                          <td data-col="freshness">
                            <span
                              style={{
                                padding: '2px 7px',
                                borderRadius: 99,
                                fontSize: 10.5,
                                fontWeight: 500,
                                background:
                                  freshness.tone === 'hot'
                                    ? 'var(--rs-accent-soft)'
                                    : freshness.tone === 'warm'
                                      ? 'rgba(245, 158, 11, 0.12)'
                                      : 'var(--rs-surface-subtle)',
                                color:
                                  freshness.tone === 'hot'
                                    ? 'var(--rs-accent)'
                                    : freshness.tone === 'warm'
                                      ? '#d97706'
                                      : 'var(--rs-ink-3)',
                              }}
                            >
                              {freshness.label}
                            </span>
                            {durListText && (
                              <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', marginLeft: 6 }}>
                                {durListText}
                              </span>
                            )}
                          </td>
                          <td data-col="actions" onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="rs-btn rs-btn-primary"
                                aria-label={t('archive.shelf.actionReadAria', { title: arc.title })}
                                title={t('archive.shelf.actionReadTitle', { title: arc.title })}
                                onClick={() => uiStore.navigateToReader(arc.id)}
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('nav.spaces.readerShort')} size={11.5} />
                              </button>
                              <button
                                type="button"
                                className="rs-btn rs-btn-pill"
                                aria-label={t('archive.shelf.actionCardsAria', { title: arc.title })}
                                title={t('archive.shelf.actionCardsListTitle')}
                                onClick={() => uiStore.navigateToBookHighlights(arc.id)}
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="highlights" label={t('nav.spaces.highlightsShort')} size={11.5} />
                              </button>
                              <button
                                type="button"
                                className="rs-btn rs-btn-pill"
                                aria-label={t('archive.shelf.actionOrganizeAria', { title: arc.title })}
                                title={t('archive.shelf.actionOrganizeListTitle', { title: arc.title })}
                                onClick={() => handleTriggerOrganizeBook(arc, undefined, m?.doodleCards ?? 0)}
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="wand" label={t('archive.shelf.actionOrganizeLabel')} size={11.5} />
                              </button>
                              {arc.essenceDocPath && (
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  aria-label={t('archive.shelf.actionEssenceDocAria', { title: arc.title })}
                                  title={t('archive.shelf.actionEssenceDocTitle')}
                                  onClick={() => uiStore.navigateToEssenceDoc(arc.id)}
                                  style={{ padding: '3px 8px', fontSize: 11.5, color: 'var(--rs-accent)' }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label={t('archive.shelf.actionEssenceDocShort')} size={11.5} />
                                </button>
                              )}
                              {arc.essenceVisualChartId && (
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  aria-label={t('archive.shelf.actionEssenceBoardAria', { title: arc.title })}
                                  title={t('archive.shelf.actionEssenceBoardTitle')}
                                  onClick={() =>
                                    uiStore.navigateToVisualCharts({
                                      subTab: 'saved',
                                      focusChartId: arc.essenceVisualChartId,
                                    })
                                  }
                                  style={{ padding: '3px 8px', fontSize: 11.5, color: 'var(--rs-accent)' }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="charts" label={t('archive.shelf.actionEssenceBoardShort')} size={11.5} />
                                </button>
                              )}
                              {linkedMindMap && (
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  aria-label={t('archive.shelf.actionOpenMapAria', { title: arc.title })}
                                  title={t('archive.shelf.actionOpenMapTitle', { title: linkedMindMap.title })}
                                  onClick={() => uiStore.navigateToMindMap(linkedMindMap.id)}
                                  style={{ padding: '3px 8px', fontSize: 11.5 }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('nav.spaces.mindShort')} size={11.5} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                data-active={infoPopoverId === arc.id ? 'true' : 'false'}
                                aria-label={t('archive.shelf.actionDetailsAria', { title: arc.title })}
                                title={t('archive.shelf.actionDetailsListTitle')}
                                onClick={() => {
                                  setInfoPopoverId((prev) => (prev === arc.id ? null : arc.id))
                                  setStatusPopoverId(null)
                                }}
                                style={{ padding: '3px 6px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="info" label={t('archive.common.details')} size={11.5} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {hasOpenRowDrawer && (
                          <tr className="rs-archive-list-drawer">
                            <td colSpan={batchMode ? 7 : 6} style={{ paddingTop: 0, background: 'var(--rs-surface)' }}>
                              {renderStatusPopover(arc)}
                              {renderArchiveInfoPopover(arc, m, linkedMindMap)}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        }

        const isClassicCard = ui.archiveCardStyle === 'classic'
        return (
          <div className={isClassicCard ? 'rs-archive-classic-grid' : 'rs-archive-card-grid'}>
            {archives.map((arc, idx) => {
              const dshMatch = arc.sourceUrl?.match(/^dsh:\/\/session\/([^#]+)(?:#turn=(\d+))?/)
              const isSelected = selectedArchiveIds.includes(arc.id)
              const weRead = arc.wereadMeta
              const isWeRead = getArchiveSource(arc) === 'weread'
              const isWeReadArticle = weRead?.kind === 'article' || arc.sourceUrl?.includes('/MP_WXS_')
              const authorTag = arc.author?.trim().replace(/^#+/, '').trim()
              const cardTags = arc.tags.filter((tag) => !isWeRead || tag !== authorTag || tagEditor === arc.id)
              const authorLine = [...new Set(
                [arc.author?.trim(), weRead?.category?.trim()].filter(
                  // i18n-ignore: Deduplicate legacy WeRead category label
                  (value) => value && (!isWeReadArticle || value !== '公众号'),
                ),
              )].join(' · ')
              const progress = getArchiveProgress(arc)
              const linkedMindMap = mindMapByArchiveId.get(arc.id)
              const m = metricsByArchiveId[arc.id] ?? EMPTY_ARCHIVE_METRICS
              const durText = formatReadingDurationText(arc, locale)
              const freshness = formatFreshnessBadge(arc, locale)
              const microStatsLine = [
                m.highlightCards > 0 ? t('archive.shelf.statHighlight', { count: m.highlightCards }) : '',
                m.doodleCards > 0 ? t('archive.shelf.statDoodle', { count: m.doodleCards }) : '',
                m.commentCount > 0 ? t('archive.shelf.statComment', { count: m.commentCount }) : '',
                durText ? t('archive.shelf.statDuration', { duration: durText }) : '',
              ]
                .filter(Boolean)
                .join(' · ')

              return (
                <div
                  key={arc.id}
                  className="rs-card rs-archive-card"
                  onClick={
                    batchMode
                      ? () =>
                          setSelectedArchiveIds((prev) =>
                            prev.includes(arc.id) ? prev.filter((id) => id !== arc.id) : [...prev, arc.id],
                          )
                      : undefined
                  }
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 11,
                    border: isSelected ? '1.5px solid var(--rs-accent)' : undefined,
                    cursor: batchMode ? 'pointer' : 'default',
                  }}
                >
                  {isClassicCard ? (
                    /* Classic Progress-Pillar Card (Top-Right Colored Status, Clean Body) */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                            {batchMode && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                style={{ margin: 0, accentColor: 'var(--rs-accent)', pointerEvents: 'none' }}
                              />
                            )}
                            <span
                              style={{
                                padding: '1px 6px',
                                borderRadius: 4,
                                fontSize: 10,
                                fontWeight: 600,
                                background: 'var(--rs-accent-soft)',
                                color: 'var(--rs-accent)',
                              }}
                            >
                              {isWeReadArticle ? t('archive.source.wereadArticleBadge') : formatItemBadge(arc.itemType, arc.sourceUrl, locale)}
                            </span>
                          </div>
                          <div
                            className="rs-display rs-archive-card-caption"
                            title={arc.title}
                            onClick={batchMode ? undefined : () => uiStore.navigateToReader(arc.id)}
                            style={{ fontWeight: 650, fontSize: 14.5, cursor: 'pointer', lineHeight: 1.36, color: 'var(--rs-ink-1)' }}
                          >
                            {arc.title}
                          </div>
                          {authorLine && (
                            <div className="rs-archive-card-caption" style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                              {authorLine}
                            </div>
                          )}
                        </div>
                        {renderStatusPillButton(arc)}
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'stretch',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 'var(--rs-radius-ctrl)',
                          background: 'var(--rs-surface-subtle)',
                          border: '1px solid var(--rs-border)',
                        }}
                      >
                        <BookCoverThumb
                          title={arc.title}
                          archive={arc}
                          seedIndex={idx}
                          size="shelf"
                          onClick={batchMode ? undefined : () => uiStore.navigateToReader(arc.id)}
                        />
                        <div className="rs-classic-thermo-col" title={t('archive.shelf.classicProgressTitle', { progress })}>
                          <span className="rs-num" style={{ fontSize: 10.5, fontWeight: 650, color: 'var(--rs-accent)' }}>
                            {progress}%
                          </span>
                          <div className="rs-classic-thermo-track">
                            <div className="rs-classic-thermo-fill" style={{ height: `${progress}%` }} />
                          </div>
                        </div>
                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4, fontSize: 11.5 }}>
                          {m.totalCards > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.classicCardsLabel')}</span>
                              <strong className="rs-num" style={{ color: 'var(--rs-ink-1)' }}>
                                {t('archive.shelf.classicCardsUnit', { count: m.totalCards })}
                              </strong>
                            </div>
                          )}
                          {m.doodleCards > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.classicDoodlesLabel')}</span>
                              <strong className="rs-num" style={{ color: 'var(--rs-ink-1)' }}>
                                {t('archive.shelf.classicDoodlesUnit', { count: m.doodleCards })}
                              </strong>
                            </div>
                          )}
                          {m.commentCount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.classicCommentsLabel')}</span>
                              <strong className="rs-num" style={{ color: 'var(--rs-ink-1)' }}>
                                {t('archive.shelf.classicCommentsUnit', { count: m.commentCount })}
                              </strong>
                            </div>
                          )}
                          {durText && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.classicDurationLabel')}</span>
                              <span className="rs-num" style={{ color: 'var(--rs-ink-2)' }}>{durText || '—'}</span>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                            <span style={{ color: 'var(--rs-ink-3)' }}>{t('archive.shelf.classicFreshnessLabel')}</span>
                            <span style={{ color: freshness.tone === 'hot' ? 'var(--rs-accent)' : 'var(--rs-ink-2)', fontWeight: 500 }}>
                              {freshness.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Modern Gallery Card (`gallery`, Top-Right Colored Status, Bottom-Right Info + More) */
                    <div style={{ display: 'flex', gap: 13 }}>
                      <BookCoverThumb
                        title={arc.title}
                        archive={arc}
                        seedIndex={idx}
                        size="shelf"
                        onClick={batchMode ? undefined : () => uiStore.navigateToReader(arc.id)}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 5 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', minWidth: 0 }}>
                            {batchMode && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                style={{ margin: 0, accentColor: 'var(--rs-accent)', pointerEvents: 'none' }}
                              />
                            )}
                            <span
                              style={{
                                padding: '1px 6px',
                                borderRadius: 4,
                                fontSize: 10,
                                fontWeight: 600,
                                background: 'var(--rs-accent-soft)',
                                color: 'var(--rs-accent)',
                                flexShrink: 0,
                              }}
                            >
                              {isWeReadArticle ? t('archive.source.wereadArticleBadge') : formatItemBadge(arc.itemType, arc.sourceUrl, locale)}
                            </span>
                          </div>
                          {renderStatusPillButton(arc)}
                        </div>

                        <div
                          className="rs-display rs-archive-card-caption"
                          title={arc.title}
                          onClick={batchMode ? undefined : () => uiStore.navigateToReader(arc.id)}
                          style={{
                            fontWeight: 600,
                            fontSize: 14.5,
                            cursor: 'pointer',
                            lineHeight: 1.38,
                            marginBottom: 3,
                            color: 'var(--rs-ink-1)',
                          }}
                        >
                          {arc.title}
                        </div>
                        {authorLine && (
                          <div className="rs-archive-card-caption" title={authorLine} style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginBottom: 4 }}>
                            {authorLine}
                          </div>
                        )}
                        {!isAutoGeneratedWeReadSummary(arc.summary) && (
                          <div
                            style={{
                              fontSize: 12,
                              color: 'var(--rs-ink-2)',
                              lineHeight: 1.48,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              marginBottom: 4,
                            }}
                          >
                            {arc.summary}
                          </div>
                        )}
                        {microStatsLine && (
                          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', marginTop: 2 }}>
                            {microStatsLine}
                          </div>
                        )}
                        <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', marginTop: 3 }}>
                          {freshness.label}
                          {ui.showCardTimestamp && weRead?.finishedAt
                            ? t('archive.shelf.finishedDateSuffix', { date: formatDate(locale, weRead.finishedAt) })
                            : ''}
                        </div>
                      </div>
                    </div>
                  )}

                  {renderStatusPopover(arc)}
                  {renderArchiveInfoPopover(arc, m, linkedMindMap)}

                  <div onClick={(e) => (batchMode ? e.stopPropagation() : undefined)}>
                    {!isClassicCard && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 2.5,
                            borderRadius: 99,
                            background: 'var(--rs-surface-subtle)',
                            overflow: 'hidden',
                          }}
                        >
                          <div style={{ width: `${progress}%`, height: '100%', background: 'var(--rs-accent)' }} />
                        </div>
                        <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                          {isWeRead && weRead?.progress === undefined && !arc.localStatusOverride
                            ? isWeReadArticle || weRead?.progressCheckedAt
                              ? t('archive.shelf.noProgressData')
                              : t('archive.shelf.progressPendingSync')
                            : `${progress}%`}
                        </span>
                      </div>
                    )}

                    {/* Optional Tag Editor Panel or Corner Tag Chips */}
                    {tagEditor === arc.id ? (
                      <div
                        onClick={(event) => event.stopPropagation()}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          padding: '7px 9px',
                          marginBottom: 8,
                          borderRadius: 'var(--rs-radius-ctrl)',
                          background: 'var(--rs-surface-subtle)',
                          border: '1px solid var(--rs-border)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                            {t('archive.shelf.archiveTagsCount', { count: cardTags.length })}
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.shelf.closeTagEditorAria')}
                            title={t('common.action.close')}
                            onClick={() => setTagEditor(null)}
                            style={{ padding: '2px 4px' }}
                          >
                            <RsIcon name="close" mode={ui.iconStyle} size={11} />
                          </button>
                        </div>
                        {cardTags.length > 0 && (
                          <div className="rs-tag-list">
                            {cardTags.map((tag) => (
                              <span key={tag} className="rs-tag-chip">
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  title={t('archive.shelf.filterTagTitle', { tag })}
                                  aria-label={t('archive.shelf.filterTagTitle', { tag })}
                                  onClick={() =>
                                    changeShelfFilter(() => {
                                      if (activeSource === 'clip' && CLIP_TAGS.some((name) => name === tag)) {
                                        setSourceDetail(sourceDetail === tag ? 'all' : tag)
                                        setTagFilter('')
                                      } else {
                                        setTagFilter(activeTag === tag ? '' : tag)
                                      }
                                    })
                                  }
                                  style={{ paddingInline: 6 }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag}`} size={10.5} />
                                </button>
                                {canDeleteInDsh && (
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-ghost"
                                    disabled={busy}
                                    aria-label={t('archive.shelf.removeTagAria', { tag })}
                                    title={t('archive.shelf.removeTagAria', { tag })}
                                    onClick={() => void updateTags([arc.id], { remove: [tag] })}
                                    style={{ paddingInline: 4 }}
                                  >
                                    <RsIcon name="close" mode={ui.iconStyle} size={11} />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        {canDeleteInDsh && renderTagEditor([arc.id])}
                      </div>
                    ) : ui.showCardTags && cardTags.length > 0 ? (
                      <div className="rs-tag-list" onClick={(event) => event.stopPropagation()} style={{ marginBottom: 6 }}>
                        {cardTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            className="rs-btn rs-btn-pill"
                            title={t('archive.shelf.filterTagTitle', { tag })}
                            aria-label={t('archive.shelf.filterTagTitle', { tag })}
                            onClick={() =>
                              changeShelfFilter(() => {
                                if (activeSource === 'clip' && CLIP_TAGS.some((name) => name === tag)) {
                                  setSourceDetail(sourceDetail === tag ? 'all' : tag)
                                  setTagFilter('')
                                } else {
                                  setTagFilter(activeTag === tag ? '' : tag)
                                }
                              })
                            }
                            style={{ height: 21, padding: '0 7px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={`#${tag}`} size={10} />
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {/* Dual-Form Attached Essence Quick Links (visible when generated for this book) */}
                    {(arc.essenceDocPath || arc.essenceVisualChartId) && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 5,
                          padding: '5px 8px',
                          borderRadius: 'var(--rs-radius-ctrl)',
                          background: 'var(--rs-accent-soft)',
                          border: '1px solid var(--rs-border)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {arc.essenceDocPath && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.shelf.actionEssenceDocOpenAria', { title: arc.title })}
                            title={t('archive.shelf.actionEssenceDocOpenTitle')}
                            onClick={() => uiStore.navigateToEssenceDoc(arc.id)}
                            style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-accent)', fontWeight: 600 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label={t('archive.shelf.actionEssenceDocLabel')} size={11} />
                          </button>
                        )}
                        {arc.essenceVisualChartId && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.shelf.actionEssenceBoardOpenAria', { title: arc.title })}
                            title={t('archive.shelf.actionEssenceBoardOpenTitle')}
                            onClick={() =>
                              uiStore.navigateToVisualCharts({
                                subTab: 'saved',
                                focusChartId: arc.essenceVisualChartId,
                              })
                            }
                            style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rs-accent)', fontWeight: 600 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="charts" label={t('archive.shelf.actionEssenceBoardLabel')} size={11} />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Unified Card Footer */}
                    <div role="group" aria-label={t('archive.shelf.cardActionsAria')} className="rs-card-footer">
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.actionReadAria', { title: arc.title })}
                        title={t('archive.shelf.actionReadTitle', { title: arc.title })}
                        onClick={() => uiStore.navigateToReader(arc.id)}
                        style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('nav.spaces.reader')} size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.actionCardsAria', { title: arc.title })}
                        title={t('archive.shelf.actionCardsCardTitle')}
                        onClick={() => uiStore.navigateToBookHighlights(arc.id)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="highlights" label={t('archive.shelf.actionBookCardsLabel')} size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.shelf.actionOrganizeAria', { title: arc.title })}
                        title={
                          arc.essenceDocPath || arc.essenceVisualChartId
                            ? t('archive.shelf.actionOrganizeReTitle')
                            : t('archive.shelf.actionOrganizeFirstTitle')
                        }
                        onClick={(e) => {
                          e.stopPropagation()
                          handleTriggerOrganizeBook(arc, undefined, m?.doodleCards ?? 0)
                        }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="wand" label={t('archive.shelf.actionOrganizeLabel')} size={11.5} />
                      </button>

                      <div className="rs-card-footer-right">
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          data-active={infoPopoverId === arc.id ? 'true' : 'false'}
                          aria-label={t('archive.shelf.actionDetailsAria', { title: arc.title })}
                          title={t('archive.shelf.actionDetailsCardTitle')}
                          onClick={(e) => {
                            e.stopPropagation()
                            setInfoPopoverId((prev) => (prev === arc.id ? null : arc.id))
                            setStatusPopoverId(null)
                          }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="info" label={t('archive.common.details')} size={11.5} />
                        </button>

                        <details
                          className="rs-highlight-more"
                          onKeyDown={(event) => {
                            if (event.key === 'Escape' && event.currentTarget.open) {
                              event.currentTarget.open = false
                              event.currentTarget.querySelector('summary')?.focus()
                            }
                          }}
                        >
                          <summary
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.shelf.moreActionsAria')}
                            title={t('archive.shelf.moreActionsAria')}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label={t('archive.common.more')} size={11.5} />
                          </summary>
                          <div className="rs-highlight-more-items" onClick={(e) => e.stopPropagation()}>
                            {noteOrganizerCfg.modes.map((mode) => (
                              <button
                                key={mode.id}
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('archive.shelf.organizeWithModeAria', { mode: mode.shortLabel, title: arc.title })}
                                title={mode.description || mode.title}
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  handleTriggerOrganizeBook(arc, mode.id, m?.doodleCards ?? 0)
                                }}
                              >
                                <RsBtnLabel
                                  mode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  icon="wand"
                                  label={t('archive.shelf.organizeWithModeLabel', { mode: mode.shortLabel })}
                                  size={11.5}
                                />
                              </button>
                            ))}

                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={t('archive.shelf.symbolSettingsAria')}
                              title={t('archive.shelf.symbolSettingsTitle')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                uiStore.navigateToSettings('ai', { focusSection: 'note-organizer' })
                              }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sliders" label={t('archive.shelf.symbolSettingsLabel')} size={11.5} />
                            </button>

                            {linkedMindMap && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('archive.shelf.actionOpenMapAria', { title: arc.title })}
                                title={t('archive.shelf.actionOpenMapTitle', { title: linkedMindMap.title })}
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  uiStore.navigateToMindMap(linkedMindMap.id)
                                }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('archive.shelf.actionBookMapLabel')} size={11.5} />
                              </button>
                            )}

                            {dshMatch && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('archive.shelf.jumpSourceChatAria')}
                                title={t('archive.shelf.jumpSourceChatTitle')}
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  uiStore.jumpToDshSession(
                                    dshMatch[1],
                                    dshMatch[2] ? Number(dshMatch[2]) : undefined,
                                  )
                                }}
                              >
                                <RsBtnLabel
                                  mode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  icon="arrowUpRight"
                                  label={t('archive.shelf.jumpSourceChatLabel')}
                                  size={11.5}
                                />
                              </button>
                            )}

                            {weRead?.readerUrl && !batchMode && (
                              <a
                                className="rs-btn rs-btn-ghost"
                                href={weRead.readerUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={t('archive.shelf.openWeReadOriginTitle')}
                                aria-label={t('archive.shelf.openWeReadOriginAria')}
                                onClick={(e) => closeContainingDetails(e.currentTarget)}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('archive.shelf.openWeReadOriginLabel')} size={11.5} />
                              </a>
                            )}

                            {!batchMode && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('archive.shelf.transferBookAria', { title: arc.title })}
                                title={t('archive.shelf.transferBookTitle')}
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  const quotedTitle = t('archive.common.bookQuote', { title: arc.title })
                                  uiStore.openTransferModal(
                                    {
                                      title: quotedTitle,
                                      content: arc.summary
                                        ? `${quotedTitle}${arc.author ? ` · ${arc.author}` : ''}\n${arc.summary}`
                                        : `${quotedTitle}${arc.author ? ` (${arc.author})` : ''}`,
                                      sourceTitle: arc.title,
                                      archiveId: arc.id,
                                      tags: arc.tags,
                                    },
                                    'mind',
                                  )
                                }}
                              >
                                <RsBtnLabel
                                  mode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  icon="gitMerge"
                                  label={t('archive.shelf.transferBookLabel')}
                                  size={11.5}
                                />
                              </button>
                            )}

                            {!batchMode && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={t('archive.shelf.editTagsAria', { title: arc.title })}
                                title={t('archive.shelf.editTagsTitle')}
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  setTagDraft('')
                                  setTagEditor(tagEditor === arc.id ? null : arc.id)
                                }}
                              >
                                <RsBtnLabel
                                  mode={ui.buttonDisplayMode}
                                  iconStyle={ui.iconStyle}
                                  icon="tag"
                                  label={
                                    cardTags.length > 0
                                      ? t('archive.shelf.tagsWithCount', { count: cardTags.length })
                                      : t('archive.shelf.editTagsLabel')
                                  }
                                  size={11.5}
                                />
                              </button>
                            )}

                            {canDeleteInDsh && (
                              <div
                                style={{
                                  paddingTop: 4,
                                  marginTop: 2,
                                  borderTop: '1px solid var(--rs-border)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                {confirmDeleteId === arc.id ? (
                                  <>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-danger-solid"
                                      disabled={busy}
                                      aria-label={t('archive.shelf.confirmRemoveAria')}
                                      title={t('archive.shelf.confirmRemoveTitle')}
                                      onClick={() => void handleDeleteArchive(arc.id)}
                                      style={{ flex: 1, padding: '3px 7px', fontSize: 11 }}
                                    >
                                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('archive.shelf.confirmRemoveLabel')} size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-pill"
                                      disabled={busy}
                                      aria-label={t('archive.shelf.cancelRemoveAria')}
                                      title={t('common.action.cancel')}
                                      onClick={() => setConfirmDeleteId(null)}
                                      style={{ padding: '3px 7px', fontSize: 11 }}
                                    >
                                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-ghost"
                                    aria-label={t('archive.shelf.removeArchiveAria')}
                                    title={t('archive.shelf.removeArchiveTitle')}
                                    onClick={() => setConfirmDeleteId(arc.id)}
                                    style={{
                                      width: '100%',
                                      justifyContent: 'flex-start',
                                      height: 26,
                                      padding: '0 8px',
                                      color: 'var(--rs-danger)',
                                      fontSize: 11.5,
                                    }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.remove')} size={11.5} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </details>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )
      })()}
        </>
      )}
    </div>
  )
}

/**
 * Obsidian-Parity Reader Margin Annotation & Lookup Sidebar (`HighlightSpaceView` companion):
 * - `[批注 (N) | 查词 (M)]` dual-tab toggle + Fusion Card switch + 1-click Markdown notes export
 * - Search & color swatch filter & document-order / latest-time sort
 * - Zero redundant auto-title truncation & zero awkward double empty quotes (`制造了“”`)
 * - Full per-card actions: multi-comment add/edit/delete, inline AI explain streaming, color/style restyle, `#tag` edit, Synapse, Quote, MindMap, Speak, Copy, Delete!
 */
function ReaderAnnotationSidebar({
  doc,
  isStandaloneMode,
  uiStore,
  focusHighlightTarget,
  onReloadDoc,
  onReloadOverview,
  onInsertToComposer,
}: {
  doc: {
    archive?: ArchiveItem
    notePath: string
    title: string
    highlights: OptimizedHighlight[]
    lookupMarks: LookupMarkRecord[]
  }
  isStandaloneMode: boolean
  uiStore: SpaceCommonProps['uiStore']
  focusHighlightTarget?: { id: string; seq: number } | null
  onReloadDoc: () => Promise<void>
  onReloadOverview: () => Promise<void>
  onInsertToComposer: SpaceCommonProps['onInsertToComposer']
}) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [tabMode, setTabMode] = useState<'annotations' | 'lookups'>('annotations')
  const [searchQuery, setSearchQuery] = useState('')
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all')
  const [sortMode, setSortMode] = useState<'position' | 'recent'>('position')
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({})
  const [focusedMarginId, setFocusedMarginId] = useState<string | null>(null)
  const sidebarRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!focusHighlightTarget?.id) return
    const targetId = focusHighlightTarget.id
    setTabMode('annotations')
    setCollapsedIds((prev) => (prev[targetId] ? { ...prev, [targetId]: false } : prev))
    const targetHl = doc.highlights.find((h) => h.id === targetId)
    if (targetHl && colorFilter !== 'all' && (targetHl.color ?? 'yellow') !== colorFilter) {
      setColorFilter('all')
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const hay = targetHl
        ? [targetHl.cardTitle || '', targetHl.content, ...(targetHl.tags ?? []), ...(targetHl.comments ?? []).map((c) => c.content)]
            .join('\n')
            .toLowerCase()
        : ''
      if (!hay.includes(q)) setSearchQuery('')
    }
    setFocusedMarginId(targetId)
    const scrollTimer = setTimeout(() => {
      const cardEl = sidebarRef.current?.querySelector<HTMLElement>(
        `[data-rs-margin-highlight-id="${CSS.escape(targetId)}"]`,
      )
      cardEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 35)
    const clearTimer = setTimeout(() => {
      setFocusedMarginId((cur) => (cur === targetId ? null : cur))
    }, 2400)
    return () => {
      clearTimeout(scrollTimer)
      clearTimeout(clearTimer)
    }
  }, [focusHighlightTarget?.seq, focusHighlightTarget?.id])

  // Per-card inline editing states
  const [addingNoteId, setAddingNoteId] = useState<string | null>(null)
  const [newNoteDraft, setNewNoteDraft] = useState('')
  const [newNoteImages, setNewNoteImages] = useState<string[]>([])
  const [editingComment, setEditingComment] = useState<{
    hlId: string
    cmtId: string
    text: string
    images: string[]
  } | null>(null)
  const [uploadingImageBusy, setUploadingImageBusy] = useState(false)
  const cardImgInputRef = useRef<HTMLInputElement | null>(null)
  const [cardImgTargetHlId, setCardImgTargetHlId] = useState<string | null>(null)
  const [expandedOrigCommentIds, setExpandedOrigCommentIds] = useState<Record<string, boolean>>({})
  const [restyleCardId, setRestyleCardId] = useState<string | null>(null)
  const [addingTagCardId, setAddingTagCardId] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [sidebarBatchMode, setSidebarBatchMode] = useState(false)
  const [selectedSidebarHlIds, setSelectedSidebarHlIds] = useState<string[]>([])
  const [selectedSidebarLookupIds, setSelectedSidebarLookupIds] = useState<string[]>([])
  const [confirmSidebarBatchDelete, setConfirmSidebarBatchDelete] = useState(false)
  const [sidebarBatchBusy, setSidebarBatchBusy] = useState(false)
  const [undoLookupRecords, setUndoLookupRecords] = useState<{ label: string; records: LookupMarkRecord[] } | null>(null)
  const undoLookupTimerRef = useRef<number | null>(null)

  // Inline AI Explain streaming per card
  const [explainingId, setExplainingId] = useState<string | null>(null)
  const [explainStreamMd, setExplainStreamMd] = useState('')
  const [sidebarImagePreview, setSidebarImagePreview] = useState<HighlightImagePreviewData | null>(null)
  const explainAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      explainAbortRef.current?.abort()
    }
  }, [])

  const paletteItems = ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE

  const filteredHighlights = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = doc.highlights.filter((h) => {
      if (colorFilter !== 'all' && (h.color ?? 'yellow') !== colorFilter) return false
      if (q) {
        const hay = [
          h.cardTitle || '',
          h.content,
          ...(h.tags ?? []),
          ...(h.comments ?? []).map((c) => c.content),
        ]
          .join('\n')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortMode === 'recent') {
        return (b.updated || b.created || 0) - (a.updated || a.created || 0)
      }
      return compareHighlightBookOrder(a, b)
    })
  }, [doc.highlights, searchQuery, colorFilter, sortMode])

  const filteredLookups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return doc.lookupMarks
    return doc.lookupMarks.filter((m) =>
      `${m.term}\n${m.brief}\n${m.sentence || ''}`.toLowerCase().includes(q),
    )
  }, [doc.lookupMarks, searchQuery])

  const handleExportBookNotesMarkdown = () => {
    try {
      downloadBookNotes(doc, ui.colorLabels, filteredHighlights)
      uiStore.showToast(t('archive.exportNotes.exportedToast', { title: doc.title }))
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    }
  }

  const handleRunInlineAiExplain = async (hl: OptimizedHighlight) => {
    explainAbortRef.current?.abort()
    const ctrl = new AbortController()
    explainAbortRef.current = ctrl
    setExplainingId(hl.id)
    setExplainStreamMd('')
    setCollapsedIds((prev) => ({ ...prev, [hl.id]: false }))

    const cardExplainTpl = ui.quickTemplates?.find((t) => t.id === 'card-explain')
    const routeToUse = ui.quickQueryUnifiedModel
      ? ui.quickQueryModelOverride
      : cardExplainTpl?.modelOverride?.provider && cardExplainTpl?.modelOverride?.model
        ? cardExplainTpl.modelOverride
        : ui.quickQueryModelOverride

    try {
      let finalMd = ''
      await streamReadingSpaceQuery(
        {
          mode: 'fast-llm',
          templateId: 'card-explain',
          selectedText: hl.content,
          context: hl.content,
          bookTitle: doc.title,
          location: hl.meta?.chapterTitle || (hl.pageNumber ? `P.${hl.pageNumber}` : undefined),
          archiveId: doc.archive?.id,
          modelOverride: routeToUse,
        },
        {
          onDelta: (delta) => {
            finalMd += delta
            setExplainStreamMd((prev) => prev + delta)
          },
          onDone: (done) => {
            finalMd = done.fullText || finalMd
          },
        },
        ctrl.signal,
      )
      if (!ctrl.signal.aborted && finalMd.trim()) {
        await rsApi.addComment(hl.id, finalMd.trim().slice(0, 1400), 'ai')
        await onReloadDoc()
        await onReloadOverview()
        uiStore.showToast(t('archive.sidebar.aiCommentSavedToast'))
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        uiStore.showToast(err instanceof Error ? err.message : String(err))
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setExplainingId(null)
        setExplainStreamMd('')
      }
    }
  }

  const handleAddManualComment = async (hlId: string) => {
    if (!newNoteDraft.trim() && newNoteImages.length === 0) return
    await rsApi.addComment(hlId, newNoteDraft.trim(), 'manual', newNoteImages)
    setAddingNoteId(null)
    setNewNoteDraft('')
    setNewNoteImages([])
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast(t('archive.sidebar.commentAddedToast'))
  }

  const handleSaveEditedComment = async () => {
    if (!editingComment) return
    await rsApi.updateComment(
      editingComment.hlId,
      editingComment.cmtId,
      editingComment.text,
      editingComment.images,
    )
    setEditingComment(null)
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast(t('archive.sidebar.commentUpdatedToast'))
  }

  const handlePasteImagesToList = async (
    files: File[],
    appendFn: (urls: string[]) => void,
  ) => {
    if (files.length === 0) return
    setUploadingImageBusy(true)
    try {
      const uploaded: string[] = []
      for (const f of files) {
        uploaded.push(await uploadClientImageFile(f))
      }
      appendFn(uploaded)
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setUploadingImageBusy(false)
    }
  }

  const handleDeleteComment = async (hlId: string, cmtId: string) => {
    await rsApi.deleteComment(hlId, cmtId)
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast(t('archive.sidebar.commentDeletedToast'))
  }

  const handleRestyleHighlight = async (
    hl: OptimizedHighlight,
    patch: { color?: HighlightColor; style?: AnnotationStyle },
  ) => {
    await rsApi.upsertHighlight({
      id: hl.id,
      archiveId: hl.archiveId ?? doc.archive?.id,
      filePath: hl.filePath || doc.notePath,
      sourceTitle: hl.sourceTitle || doc.title,
      cardTitle: hl.cardTitle,
      content: hl.content,
      color: patch.color ?? hl.color,
      style: patch.style ?? hl.style,
      position: hl.position,
      endPosition: hl.endPosition,
      pageNumber: hl.pageNumber,
      meta: hl.meta,
      tags: hl.tags,
    })
    await onReloadDoc()
    await onReloadOverview()
  }

  const handleAddCardTags = async (hlId: string) => {
    const tags = tagDraft
      .split(/[\s,，;；]+/)
      .map((t) => t.replace(/^#+/, '').trim())
      .filter(Boolean)
    setAddingTagCardId(null)
    setTagDraft('')
    if (tags.length === 0) return
    await rsApi.batchUpdateHighlights({ ids: [hlId], addTags: tags })
    await onReloadDoc()
  }

  const handleDeleteHighlight = async (hlId: string) => {
    try {
      await rsApi.deleteHighlight(hlId)
      setConfirmDeleteId(null)
      await onReloadDoc()
      await onReloadOverview()
      uiStore.showToast(t('archive.sidebar.highlightDeletedToast'))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <aside
      ref={sidebarRef}
      className="rs-card rs-scroll"
      style={{
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '12px 12px',
      }}
    >
      {/* Unified Sub-Panel Header: Row 1 Search/Sort/Actions, Row 2 Mode Segmented & Color Filters */}
      <div className="rs-subpanel-header rs-toolbar-compact">
        <div className="rs-toolbar-row">
          <input
            type="search"
            className="rs-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              tabMode === 'annotations'
                ? t('archive.sidebar.searchAnnotationsPlaceholder')
                : t('archive.sidebar.searchLookupsPlaceholder')
            }
            style={{ flex: '1 1 130px', minWidth: 0 }}
          />
          {tabMode === 'annotations' && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={sortMode === 'position' ? t('archive.sidebar.sortPositionAria') : t('archive.sidebar.sortRecentAria')}
              onClick={() => setSortMode((s) => (s === 'position' ? 'recent' : 'position'))}
              title={t('archive.sidebar.sortToggleTitle')}
              style={{ flexShrink: 0 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="arrowUpDown"
                label={sortMode === 'position' ? t('archive.sidebar.sortPositionLabel') : t('archive.sidebar.sortRecentLabel')}
                size={11.5}
              />
            </button>
          )}
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label={t('archive.sidebar.exportAria')}
            onClick={handleExportBookNotesMarkdown}
            title={t('archive.sidebar.exportTitle')}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label={t('common.action.export')} size={11.5} />
          </button>

          <button
            type="button"
            className="rs-btn rs-btn-pill"
            data-active={sidebarBatchMode ? 'true' : 'false'}
            aria-label={sidebarBatchMode ? t('archive.shelf.exitBatchAria') : t('archive.sidebar.batchAria')}
            onClick={() => {
              setSidebarBatchMode((v) => !v)
              setSelectedSidebarHlIds([])
              setSelectedSidebarLookupIds([])
              setConfirmSidebarBatchDelete(false)
            }}
            title={t('archive.sidebar.batchTitle')}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="check"
              label={sidebarBatchMode ? t('archive.shelf.exitBatchLabel') : t('archive.shelf.enterBatchLabel')}
              size={11.5}
            />
          </button>

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="reader-card-toolbar"
            title={t('archive.sidebar.cardToolbarCustomizeTitle')}
            compact
            items={TOOLBAR_REGISTRY['reader-card-toolbar'].items.map((item) => ({
              key: item.key,
              label: getToolbarItemLabel(item, locale),
            }))}
          />
        </div>

        <div className="rs-toolbar-row">
          <div className="rs-segmented">
            <button
              type="button"
              className="rs-segmented-item"
              data-active={tabMode === 'annotations' ? 'true' : 'false'}
              aria-label={t('archive.sidebar.tabAnnotationsLabel', { count: doc.highlights.length })}
              title={t('archive.sidebar.tabAnnotationsTitle', { count: doc.highlights.length })}
              onClick={() => {
                setTabMode('annotations')
                setSelectedSidebarLookupIds([])
                setConfirmSidebarBatchDelete(false)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="highlights"
                label={t('archive.sidebar.tabAnnotationsLabel', { count: doc.highlights.length })}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-segmented-item"
              data-active={tabMode === 'lookups' ? 'true' : 'false'}
              aria-label={t('archive.sidebar.tabLookupsLabel', { count: doc.lookupMarks.length })}
              title={t('archive.sidebar.tabLookupsTitle', { count: doc.lookupMarks.length })}
              onClick={() => {
                setTabMode('lookups')
                setSelectedSidebarHlIds([])
                setConfirmSidebarBatchDelete(false)
              }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="dictionary"
                label={t('archive.sidebar.tabLookupsLabel', { count: doc.lookupMarks.length })}
                size={11.5}
              />
            </button>
          </div>

          {tabMode === 'annotations' && doc.highlights.length > 0 && (
            <div className="rs-controls-compact" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={colorFilter === 'all' ? 'true' : 'false'}
                aria-label={t('archive.sidebar.allColorsAria')}
                title={t('archive.sidebar.allColorsTitle')}
                onClick={() => setColorFilter('all')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label={t('archive.common.all')} size={11} />
              </button>
              {paletteItems.map((p) => {
                const swatchLabel = resolveHighlightColorLabel(p.id, p.label, locale)
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="rs-btn rs-btn-pill"
                    data-active={colorFilter === p.id ? 'true' : 'false'}
                    aria-label={t('archive.sidebar.colorFilterAria', { label: swatchLabel })}
                    onClick={() => setColorFilter(colorFilter === p.id ? 'all' : p.id)}
                    title={t('archive.sidebar.colorFilterAria', { label: swatchLabel })}
                    style={
                      ui.buttonDisplayMode === 'icon'
                        ? {
                            width: 24,
                            padding: 0,
                            justifyContent: 'center',
                          }
                        : undefined
                    }
                  >
                    {ui.buttonDisplayMode !== 'text' && (
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: resolveSwatchDisplayColor(p.id, p.hex),
                          flexShrink: 0,
                        }}
                      />
                    )}
                    {ui.buttonDisplayMode !== 'icon' && <span>{swatchLabel}</span>}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Batch Management Action Bar for Annotations & Lookups */}
        {sidebarBatchMode && (() => {
          const isHlTab = tabMode === 'annotations'
          const totalIds = isHlTab ? filteredHighlights.map((h) => h.id) : filteredLookups.map((m) => m.id)
          const selectedIds = isHlTab ? selectedSidebarHlIds : selectedSidebarLookupIds
          const setSelectedIds = isHlTab ? setSelectedSidebarHlIds : setSelectedSidebarLookupIds
          const allSelected = totalIds.length > 0 && selectedIds.length >= totalIds.length
          return (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '7px 8px',
                borderRadius: 8,
                background: 'var(--rs-surface-subtle)',
                border: '1px solid var(--rs-border)',
                marginTop: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  onClick={() => {
                    setConfirmSidebarBatchDelete(false)
                    setSelectedIds(allSelected ? [] : totalIds)
                  }}
                >
                  {allSelected
                    ? t('archive.common.deselectAll')
                    : t('archive.common.selectAllWithCount', { count: totalIds.length })}
                </button>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                  {t('archive.sidebar.selectedCount', { count: selectedIds.length })}
                </span>
              </div>

              {selectedIds.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                  {isHlTab ? (
                    <>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        disabled={sidebarBatchBusy}
                        onClick={() => {
                          const picked = filteredHighlights.filter((h) => selectedIds.includes(h.id))
                          const md = picked.map((h) => `> ${cleanExcerptForDisplay(h.content)}`).join('\n\n')
                          void navigator.clipboard?.writeText(md)
                          uiStore.showToast(t('archive.sidebar.copiedHighlightsToast', { count: picked.length }))
                        }}
                        style={{ padding: '2px 7px', fontSize: 11 }}
                      >
                        {t('archive.sidebar.copyExcerptsLabel')}
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        disabled={sidebarBatchBusy}
                        onClick={async () => {
                          setSidebarBatchBusy(true)
                          try {
                            let attached = 0
                            for (const id of selectedIds) {
                              await rsApi.attachHighlightToMindMap(id)
                              attached += 1
                            }
                            uiStore.showToast(t('archive.sidebar.attachedToMindToast', { count: attached }))
                          } finally {
                            setSidebarBatchBusy(false)
                          }
                        }}
                        style={{ padding: '2px 7px', fontSize: 11 }}
                      >
                        {t('archive.sidebar.addToMindLabel')}
                      </button>
                      {isStandaloneMode && (
                        confirmSidebarBatchDelete ? (
                          <>
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              disabled={sidebarBatchBusy}
                              onClick={async () => {
                                setSidebarBatchBusy(true)
                                try {
                                  const res = await rsApi.batchDeleteHighlights(selectedIds)
                                  setSelectedSidebarHlIds([])
                                  setConfirmSidebarBatchDelete(false)
                                  await onReloadDoc()
                                  await onReloadOverview()
                                  uiStore.showToast(
                                    t('archive.sidebar.batchDeletedHighlightsToast', {
                                      count: res.removedCount ?? selectedIds.length,
                                    }),
                                  )
                                } finally {
                                  setSidebarBatchBusy(false)
                                }
                              }}
                              style={{ padding: '2px 8px', fontSize: 11, background: 'var(--rs-danger)', borderColor: 'var(--rs-danger)' }}
                            >
                              {t('archive.sidebar.confirmDeleteCount', { count: selectedIds.length })}
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              onClick={() => setConfirmSidebarBatchDelete(false)}
                              style={{ padding: '2px 7px', fontSize: 11 }}
                            >
                              {t('common.action.cancel')}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="rs-btn rs-btn-secondary"
                            disabled={sidebarBatchBusy}
                            onClick={() => setConfirmSidebarBatchDelete(true)}
                            style={{ padding: '2px 8px', fontSize: 11, color: 'var(--rs-danger)' }}
                          >
                            {t('archive.sidebar.batchDeleteCount', { count: selectedIds.length })}
                          </button>
                        )
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        disabled={sidebarBatchBusy}
                        onClick={() => {
                          const picked = filteredLookups.filter((m) => selectedIds.includes(m.id))
                          const text = picked.map((m) => `${m.term}  ${m.brief}`).join('\n')
                          void navigator.clipboard?.writeText(text)
                          uiStore.showToast(t('archive.sidebar.copiedLookupsToast', { count: picked.length }))
                        }}
                        style={{ padding: '2px 7px', fontSize: 11 }}
                      >
                        {t('archive.sidebar.copyVocabLabel')}
                      </button>
                      {isStandaloneMode && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          disabled={sidebarBatchBusy}
                          onClick={async () => {
                            setSidebarBatchBusy(true)
                            try {
                              const pickedRecords = filteredLookups.filter((m) => selectedIds.includes(m.id))
                              const res = await rsApi.batchDeleteLookupMarks(selectedIds, doc.notePath)
                              const removed = res.removed?.length ? res.removed : pickedRecords
                              setSelectedSidebarLookupIds([])
                              await onReloadDoc()
                              uiStore.showLookupUndoBanner(
                                t('archive.sidebar.batchDeletedLookupsBanner', { count: removed.length }),
                                removed,
                                doc.notePath,
                              )
                              uiStore.bumpRefresh()
                            } finally {
                              setSidebarBatchBusy(false)
                            }
                          }}
                          style={{ padding: '2px 8px', fontSize: 11, background: 'var(--rs-danger)', borderColor: 'var(--rs-danger)' }}
                        >
                          {t('archive.sidebar.batchDeleteCount', { count: selectedIds.length })}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })()}
      </div>

      {/* TAB 1: Annotations List */}
      {tabMode === 'annotations' && (
        <>
          {filteredHighlights.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', lineHeight: 1.6, padding: '6px 2px' }}>
              {doc.highlights.length === 0
                ? t('archive.sidebar.emptyAnnotationsGuide')
                : t('archive.sidebar.emptyAnnotationsFiltered')}
            </div>
          )}

          {filteredHighlights.map((h) => {
            const colorTok = resolveColorToken(h.color, ui.colorLabels)
            const showCustomTitle = hasDistinctCustomCardTitle(h.cardTitle, h.content)
            const cleanQuote = cleanExcerptForDisplay(h.content)
            const isCollapsed = Boolean(collapsedIds[h.id])
            const tags = [...new Set((h.tags ?? []).map((tag) => tag.replace(/^#+/, '').trim()).filter(Boolean))]
            const locBadge =
              h.meta?.chapterTitle ||
              (typeof h.meta?.chapterIndex === 'number'
                ? t('archive.sidebar.chapterNumber', { n: h.meta.chapterIndex + 1 })
                : '') ||
              (h.pageNumber || h.meta?.pageStart ? `P.${h.pageNumber || h.meta?.pageStart}` : '')

            const isFocusedMargin = focusedMarginId === h.id
            const isBatchSelected = sidebarBatchMode && selectedSidebarHlIds.includes(h.id)
            return (
              <div
                key={h.id}
                data-rs-margin-highlight-id={h.id}
                onClick={
                  sidebarBatchMode
                    ? () => {
                        setSelectedSidebarHlIds((prev) =>
                          prev.includes(h.id) ? prev.filter((id) => id !== h.id) : [...prev, h.id],
                        )
                      }
                    : undefined
                }
                style={{
                  padding: '10px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: isBatchSelected || isFocusedMargin ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                  borderLeft: `3px solid ${colorTok.hex}`,
                  background: isBatchSelected ? 'var(--rs-accent-soft, rgba(59,130,246,0.08))' : isFocusedMargin ? 'var(--rs-surface)' : 'var(--rs-surface-subtle)',
                  boxShadow: isFocusedMargin ? '0 0 0 3px var(--rs-accent-soft)' : undefined,
                  transition: 'box-shadow 180ms ease, border-color 180ms ease, background-color 180ms ease',
                  cursor: sidebarBatchMode ? 'pointer' : undefined,
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                {/* Clean Non-Redundant Card Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    {sidebarBatchMode && (
                      <input
                        type="checkbox"
                        checked={isBatchSelected}
                        onChange={() => {}}
                        aria-label={t('archive.sidebar.selectHighlightAria', { snippet: cleanQuote.slice(0, 12) })}
                        style={{ margin: 0, cursor: 'pointer', flexShrink: 0 }}
                      />
                    )}
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: colorTok.hex,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontWeight: 600, color: 'var(--rs-ink-2)', fontSize: 11, whiteSpace: 'nowrap' }}>
                      {colorTok.label} · {resolveStyleLabel(h.style)}
                    </span>
                    {locBadge && (
                      <span
                        style={{
                          fontSize: 10.5,
                          color: 'var(--rs-ink-3)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        · {locBadge}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={isCollapsed ? t('archive.sidebar.expandDetailAria') : t('archive.sidebar.collapseDetailAria')}
                    onClick={() => setCollapsedIds((prev) => ({ ...prev, [h.id]: !isCollapsed }))}
                    title={isCollapsed ? t('archive.sidebar.expandDetailAria') : t('archive.sidebar.collapseDetailAria')}
                    style={{ padding: '2px 4px', color: 'var(--rs-ink-3)', fontSize: 10.5 }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={isCollapsed ? 'chevronRight' : 'chevronDown'}
                      label={isCollapsed ? t('archive.common.expand') : t('archive.common.collapse')}
                      size={11.5}
                    />
                  </button>
                </div>

                {showCustomTitle && (
                  <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--rs-ink-1)' }}>
                    {h.cardTitle}
                  </div>
                )}

                {(() => {
                  const sideImgSrc = resolveHighlightImageSrc(h)
                  if (!sideImgSrc || isCollapsed) return null
                  const sideDoodle = isWeReadDoodleHighlight(h)
                  return (
                    <div
                      onClick={(e) => {
                        e.stopPropagation()
                        setSidebarImagePreview({
                          src: sideImgSrc,
                          title: sideDoodle
                            ? t('archive.sidebar.doodlePreviewTitle', { title: doc.title })
                            : t('archive.sidebar.cropPreviewTitle', { title: doc.title }),
                          subtitle: h.meta?.chapterTitle,
                        })
                      }}
                      title={t('archive.sidebar.zoomImageTitle')}
                      style={{
                        borderRadius: 6,
                        border: '1px solid var(--rs-border)',
                        background: '#f8f6f1',
                        overflow: 'hidden',
                        cursor: 'zoom-in',
                      }}
                    >
                      <img
                        src={sideImgSrc}
                        alt={sideDoodle ? t('archive.sidebar.doodleImgAlt') : t('archive.sidebar.cropImgAlt')}
                        loading="lazy"
                        style={{
                          width: '100%',
                          maxHeight: 196,
                          objectFit: 'contain',
                          display: 'block',
                        }}
                      />
                    </div>
                  )
                })()}

                {/* Excerpt Body (Click to jump & flash in Reader!) */}
                <div
                  className="rs-reading"
                  onClick={() => uiStore.navigateToReader(doc.archive?.id || doc.notePath || '', h.content)}
                  title={t('archive.sidebar.jumpQuoteTitle')}
                  style={{
                    lineHeight: 1.62,
                    cursor: 'pointer',
                    display: isCollapsed ? '-webkit-box' : 'block',
                    WebkitLineClamp: isCollapsed ? 2 : undefined,
                    WebkitBoxOrient: isCollapsed ? 'vertical' : undefined,
                    overflow: isCollapsed ? 'hidden' : 'visible',
                  }}
                >
                  <span style={annotationQuoteStyle(h.style, h.color)}>
                    {t('archive.common.quoteWrap', { text: cleanQuote })}
                  </span>
                </div>

                {!isCollapsed && (h.images ?? []).length > 0 && (
                  <MediaAttachmentStrip
                    images={h.images}
                    title={t('archive.sidebar.highlightImagesTitle', { title: doc.title })}
                    subtitle={h.meta?.chapterTitle}
                    editable={isStandaloneMode}
                    buttonDisplayMode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    onRemoveAt={
                      isStandaloneMode
                        ? async (idx: number) => {
                            const nextImgs = (h.images ?? []).filter((_, i) => i !== idx)
                            await rsApi.updateHighlightImages(h.id, nextImgs)
                            await onReloadDoc()
                            await onReloadOverview()
                          }
                        : undefined
                    }
                  />
                )}

                {!isCollapsed && (
                  <>
                    {/* Inline Restyle Swatch Strip */}
                    {restyleCardId === h.id && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 6,
                          padding: '6px 8px',
                          borderRadius: 7,
                          background: 'var(--rs-surface)',
                          border: '1px solid var(--rs-border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          {paletteItems.map((p) => {
                            const swatchLabel = resolveHighlightColorLabel(p.id, p.label, locale)
                            return (
                              <button
                                key={p.id}
                                type="button"
                                aria-label={swatchLabel}
                                onClick={() => void handleRestyleHighlight(h, { color: p.id })}
                                title={swatchLabel}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  width: ui.buttonDisplayMode === 'icon' ? 16 : undefined,
                                  height: ui.buttonDisplayMode === 'icon' ? 16 : 21,
                                  borderRadius: 999,
                                  padding: ui.buttonDisplayMode === 'icon' ? 0 : '0 6px',
                                  border:
                                    (h.color ?? 'yellow') === p.id
                                      ? '2px solid var(--rs-ink-1)'
                                      : '1px solid rgba(0,0,0,0.18)',
                                  background:
                                    ui.buttonDisplayMode === 'icon'
                                      ? resolveSwatchDisplayColor(p.id, p.hex)
                                      : 'var(--rs-surface-subtle)',
                                  fontSize: 10.5,
                                  cursor: 'pointer',
                                }}
                              >
                                {ui.buttonDisplayMode === 'both' && (
                                  <span
                                    style={{
                                      width: 9,
                                      height: 9,
                                      borderRadius: '50%',
                                      background: resolveSwatchDisplayColor(p.id, p.hex),
                                    }}
                                  />
                                )}
                                {ui.buttonDisplayMode !== 'icon' && <span>{swatchLabel}</span>}
                              </button>
                            )
                          })}
                        </div>
                        <div className="rs-segmented" style={{ padding: 2 }}>
                          {(
                            [
                              ['highlight', 'highlighter', t('reader.style.highlightShort')],
                              ['underline', 'underline', t('reader.style.underlineShort')],
                              ['wavy', 'wavy', t('reader.style.wavyShort')],
                            ] as const
                          ).map(([st, ic, lb]) => (
                            <button
                              key={st}
                              type="button"
                              className="rs-segmented-item"
                              data-active={(h.style ?? 'highlight') === st ? 'true' : 'false'}
                              aria-label={lb}
                              title={lb}
                              onClick={() => void handleRestyleHighlight(h, { style: st })}
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={10.5} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Multi-Comment & AI / Fusion Notes List (Edit & Delete per entry!) */}
                    {(h.comments ?? []).length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {(h.comments ?? []).map((c) => {
                          const isEditingThis =
                            editingComment?.hlId === h.id && editingComment?.cmtId === c.id
                          const badgeLabel =
                            c.type === 'ai'
                              ? t('archive.comments.typeAi')
                              : c.type === 'fusion'
                                ? t('archive.comments.typeFusion')
                                : t('archive.comments.typeManual')
                          return (
                            <div
                              key={c.id}
                              style={{
                                padding: '6px 8px',
                                borderRadius: 6,
                                background: 'var(--rs-surface)',
                                border: '1px solid var(--rs-border)',
                                fontSize: 11.5,
                                color: 'var(--rs-ink-2)',
                              }}
                            >
                              {isEditingThis ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                                  <textarea
                                    rows={2}
                                    className="rs-input"
                                    value={editingComment.text}
                                    onChange={(e) =>
                                      setEditingComment({ ...editingComment, text: e.target.value })
                                    }
                                    onPaste={(e) => {
                                      const files = extractClipboardImageFiles(e)
                                      if (files.length > 0) {
                                        e.preventDefault()
                                        void handlePasteImagesToList(files, (urls) =>
                                          setEditingComment((prev) =>
                                            prev ? { ...prev, images: [...prev.images, ...urls] } : prev,
                                          ),
                                        )
                                      }
                                    }}
                                    style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                                  />
                                  {editingComment.images.length > 0 && (
                                    <MediaAttachmentStrip
                                      images={editingComment.images}
                                      title={t('archive.sidebar.commentImagesPreviewTitle')}
                                      editable
                                      buttonDisplayMode={ui.buttonDisplayMode}
                                      iconStyle={ui.iconStyle}
                                      onRemoveAt={(idx: number) =>
                                        setEditingComment((prev) =>
                                          prev
                                            ? { ...prev, images: prev.images.filter((_, i) => i !== idx) }
                                            : prev,
                                        )
                                      }
                                    />
                                  )}
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                    <MediaUploadButton
                                      compact
                                      buttonDisplayMode={ui.buttonDisplayMode}
                                      iconStyle={ui.iconStyle}
                                      label={t('archive.sidebar.attachImageShort')}
                                      onUploaded={(urls) =>
                                        setEditingComment((prev) =>
                                          prev ? { ...prev, images: [...prev.images, ...urls] } : prev,
                                        )
                                      }
                                      onError={(msg) => uiStore.showToast(msg)}
                                    />
                                    <div style={{ display: 'inline-flex', gap: 4 }}>
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-pill"
                                        aria-label={t('archive.sidebar.cancelEditCommentAria')}
                                        title={t('common.action.cancel')}
                                        onClick={() => setEditingComment(null)}
                                        style={{ padding: '2px 7px', fontSize: 10.5 }}
                                      >
                                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={10.5} />
                                      </button>
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-primary"
                                        aria-label={t('archive.sidebar.saveCommentAria')}
                                        title={t('common.action.save')}
                                        onClick={() => void handleSaveEditedComment()}
                                        style={{ padding: '2px 8px', fontSize: 10.5 }}
                                      >
                                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('common.action.save')} size={10.5} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      marginBottom: 3,
                                    }}
                                  >
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        fontSize: 10,
                                        fontWeight: 600,
                                        color: c.type === 'manual' ? 'var(--rs-ink-2)' : 'var(--rs-accent)',
                                      }}
                                    >
                                      <span>{badgeLabel}</span>
                                      {c.localEdited && (
                                        <span
                                          style={{
                                            padding: '0 5px',
                                            borderRadius: 4,
                                            background: 'var(--rs-accent-soft)',
                                            color: 'var(--rs-accent)',
                                            fontSize: 9.5,
                                          }}
                                        >
                                          {t('archive.sidebar.localEditedBadge')}
                                        </span>
                                      )}
                                    </span>
                                    {isStandaloneMode && (
                                      <div style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
                                        {c.localEdited && c.wereadOriginalContent && (
                                          <button
                                            type="button"
                                            className="rs-btn rs-btn-ghost"
                                            aria-label={t('archive.sidebar.compareOriginalAria')}
                                            title={t('archive.sidebar.compareOriginalTitle')}
                                            onClick={() =>
                                              setExpandedOrigCommentIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                                            }
                                            style={{ padding: '1px 4px', color: 'var(--rs-accent)', fontSize: 10 }}
                                          >
                                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="eye" label={t('archive.sidebar.compareOriginalLabel')} size={10} />
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className="rs-btn rs-btn-ghost"
                                          aria-label={t('archive.sidebar.editCommentAria')}
                                          onClick={() =>
                                            setEditingComment({
                                              hlId: h.id,
                                              cmtId: c.id,
                                              text: c.content,
                                              images: [...(c.images ?? [])],
                                            })
                                          }
                                          title={t('archive.sidebar.editCommentAria')}
                                          style={{ padding: '1px 4px', color: 'var(--rs-ink-3)', fontSize: 10 }}
                                        >
                                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label={t('common.action.edit')} size={10.5} />
                                        </button>
                                        <button
                                          type="button"
                                          className="rs-btn rs-btn-ghost"
                                          aria-label={t('archive.sidebar.deleteCommentAria')}
                                          onClick={() => void handleDeleteComment(h.id, c.id)}
                                          title={t('archive.sidebar.deleteCommentAria')}
                                          style={{ padding: '1px 4px', color: 'var(--rs-ink-3)', fontSize: 10 }}
                                        >
                                          <RsIcon name="close" mode={ui.iconStyle} size={11} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  {c.content ? renderInlineNoteTokens(c.content) : null}
                                  {(c.images ?? []).length > 0 && (
                                    <MediaAttachmentStrip
                                      images={c.images}
                                      title={t('archive.sidebar.commentImagesTitle', { title: doc.title })}
                                      subtitle={badgeLabel}
                                      buttonDisplayMode={ui.buttonDisplayMode}
                                      iconStyle={ui.iconStyle}
                                    />
                                  )}
                                  {c.localEdited && c.wereadOriginalContent && expandedOrigCommentIds[c.id] && (
                                    <div
                                      style={{
                                        marginTop: 6,
                                        padding: '6px 8px',
                                        borderRadius: 5,
                                        background: 'var(--rs-surface-subtle)',
                                        border: '1px dashed var(--rs-border-strong)',
                                        fontSize: 11,
                                        color: 'var(--rs-ink-3)',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 5,
                                      }}
                                    >
                                      <div>
                                        <strong style={{ color: 'var(--rs-ink-2)' }}>{t('archive.sidebar.originalThoughtLabel')}</strong>
                                        {c.wereadOriginalContent}
                                      </div>
                                      {isStandaloneMode && (
                                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                          <button
                                            type="button"
                                            className="rs-btn rs-btn-pill"
                                            aria-label={t('archive.sidebar.restoreOriginalAria')}
                                            title={t('archive.sidebar.restoreOriginalTitle')}
                                            onClick={async () => {
                                              await rsApi.restoreOriginalComment(h.id, c.id)
                                              setExpandedOrigCommentIds((prev) => ({ ...prev, [c.id]: false }))
                                              uiStore.showToast(t('archive.sidebar.restoreOriginalToast'))
                                              await onReloadDoc()
                                            }}
                                            style={{ padding: '2px 7px', fontSize: 10 }}
                                          >
                                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('archive.sidebar.restoreOriginalLabel')} size={10} />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Live Streaming AI Explain Preview Box */}
                    {explainingId === h.id && (
                      <div
                        style={{
                          padding: '7px 9px',
                          borderRadius: 6,
                          background: 'var(--rs-surface)',
                          borderLeft: '2.5px solid var(--rs-accent)',
                          fontSize: 11.5,
                          lineHeight: 1.55,
                          color: 'var(--rs-ink-2)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--rs-accent)' }}>
                            {t('archive.sidebar.aiExplainStreaming')}
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.sidebar.stopExplainAria')}
                            title={t('archive.common.stop')}
                            onClick={() => {
                              explainAbortRef.current?.abort()
                              setExplainingId(null)
                            }}
                            style={{ padding: '1px 5px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="stop" label={t('archive.common.stop')} size={10.5} />
                          </button>
                        </div>
                        <div>{explainStreamMd || t('archive.sidebar.aiExplainThinking')}</div>
                      </div>
                    )}

                    {/* Inline New Manual Comment Composer */}
                    {addingNoteId === h.id && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <textarea
                          rows={2}
                          className="rs-input"
                          value={newNoteDraft}
                          onChange={(e) => setNewNoteDraft(e.target.value)}
                          onPaste={(e) => {
                            const files = extractClipboardImageFiles(e)
                            if (files.length > 0) {
                              e.preventDefault()
                              void handlePasteImagesToList(files, (urls) =>
                                setNewNoteImages((prev) => [...prev, ...urls]),
                              )
                            }
                          }}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault()
                              void handleAddManualComment(h.id)
                            }
                          }}
                          placeholder={t('archive.sidebar.newNotePlaceholder', { mod: primaryModifierLabel() })}
                          style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                          autoFocus
                        />
                        {newNoteImages.length > 0 && (
                          <MediaAttachmentStrip
                            images={newNoteImages}
                            title={t('archive.sidebar.pendingNoteImagesTitle')}
                            editable
                            buttonDisplayMode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            onRemoveAt={(idx: number) =>
                              setNewNoteImages((prev) => prev.filter((_, i) => i !== idx))
                            }
                          />
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 5 }}>
                          <MediaUploadButton
                            compact
                            buttonDisplayMode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            label={t('archive.sidebar.attachImageShort')}
                            onUploaded={(urls) => setNewNoteImages((prev) => [...prev, ...urls])}
                            onError={(msg) => uiStore.showToast(msg)}
                          />
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              aria-label={t('archive.sidebar.cancelAddNoteAria')}
                              title={t('common.action.cancel')}
                              onClick={() => {
                                setAddingNoteId(null)
                                setNewNoteDraft('')
                                setNewNoteImages([])
                              }}
                              style={{ padding: '2px 8px', fontSize: 11 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={11} />
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              disabled={!newNoteDraft.trim() && newNoteImages.length === 0}
                              aria-label={t('archive.sidebar.saveCommentAria')}
                              title={t('archive.sidebar.saveCommentAria')}
                              onClick={() => void handleAddManualComment(h.id)}
                              style={{ padding: '2px 9px', fontSize: 11 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label={t('archive.sidebar.saveNoteLabel')} size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Optional Corner Tag Chips or Expanded Tag Panel */}
                    {addingTagCardId === h.id ? (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: 'var(--rs-surface)',
                          border: '1px solid var(--rs-border)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>
                            {t('archive.sidebar.cardTagsHeading', { count: tags.length })}
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.sidebar.closeCardTagsAria')}
                            title={t('common.action.close')}
                            onClick={() => setAddingTagCardId(null)}
                            style={{ padding: '1px 4px' }}
                          >
                            <RsIcon name="close" mode={ui.iconStyle} size={10.5} />
                          </button>
                        </div>
                        {tags.length > 0 && (
                          <div className="rs-tag-list">
                            {tags.map((tag) => (
                              <span key={tag} className="rs-tag-chip rs-tag-value">
                                <span className="rs-tag-chip-text" title={`#${tag}`}>#{tag}</span>
                                {isStandaloneMode && (
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-ghost"
                                    aria-label={t('archive.shelf.removeTagAria', { tag })}
                                    title={t('archive.shelf.removeTagAria', { tag })}
                                    onClick={async () => {
                                      await rsApi.batchUpdateHighlights({ ids: [h.id], removeTags: [tag] })
                                      await onReloadDoc()
                                    }}
                                  >
                                    <RsIcon name="close" mode={ui.iconStyle} size={10} />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        {isStandaloneMode && (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <input
                              type="text"
                              className="rs-input"
                              value={tagDraft}
                              onChange={(e) => setTagDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleAddCardTags(h.id)
                                if (e.key === 'Escape') setAddingTagCardId(null)
                              }}
                              placeholder={t('archive.sidebar.addTagPlaceholder')}
                              style={{ flex: 1, minWidth: 0, padding: '2px 6px', fontSize: 11 }}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              aria-label={t('archive.sidebar.confirmAddTagAria')}
                              title={t('common.action.confirm')}
                              onClick={() => void handleAddCardTags(h.id)}
                              style={{ padding: '2px 7px', fontSize: 10.5 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('common.action.add')} size={10.5} />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : ui.showCardTags && tags.length > 0 ? (
                      <div className="rs-tag-list">
                        {tags.map((tag) => (
                          <span key={tag} className="rs-tag-chip rs-tag-value" style={{ fontSize: 10 }}>
                            <span className="rs-tag-chip-text" title={`#${tag}`}>#{tag}</span>
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {/* Unified Card Footer */}
                    <div className="rs-highlight-actions">
                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'comment') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('archive.sidebar.writeNoteAria')}
                          onClick={() => {
                            setAddingNoteId(addingNoteId === h.id ? null : h.id)
                            setNewNoteDraft('')
                            setNewNoteImages([])
                          }}
                          title={t('archive.sidebar.writeNoteTitle')}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label={t('archive.comments.typeManual')} size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'quote') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('archive.sidebar.quoteActionAria')}
                          onClick={() => {
                            const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('archive.sidebar.quoteFollowUpFallback')
                            const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                            onInsertToComposer({
                              id: `hl:${h.id}`,
                              label: t('archive.sidebar.quoteChipLabel', { snippet: cleanQuote.slice(0, 12) }),
                              serializedBlock: `<readingspace-card id="${h.id}" source="${doc.title}">\n${t('archive.common.quoteWrap', { text: cleanQuote })}\n</readingspace-card>${suffix}`,
                            })
                          }}
                          title={t('archive.sidebar.quoteActionTitle')}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="quote" label={t('archive.sidebar.quoteActionLabel')} size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'synapse') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('nav.staging.addToBoard')}
                          onClick={async () => {
                            await rsApi.upsertSynapse({
                              title: t('reader.engine.synapseFromTitle', { title: doc.title }),
                              content: t('reader.engine.synapseQuoteBody', { text: cleanQuote }),
                              sourceTitle: doc.title,
                              selected: true,
                            })
                            await onReloadOverview()
                            uiStore.revealSynapseSmart()
                            uiStore.showToast(t('reader.engine.addedToSynapseToast'))
                          }}
                          title={t('nav.staging.addToBoard')}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label={t('nav.staging.addToBoard')} size={11.5} />
                        </button>
                      )}

                      <details
                        className="rs-highlight-more"
                        onKeyDown={(event) => {
                          if (event.key === 'Escape' && event.currentTarget.open) {
                            event.currentTarget.open = false
                            event.currentTarget.querySelector('summary')?.focus()
                          }
                        }}
                      >
                        <summary
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('archive.sidebar.moreActionsAria')}
                          title={t('archive.sidebar.moreActionsAria')}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label={t('archive.common.more')} size={11.5} />
                        </summary>
                        <div className="rs-highlight-more-items">
                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'explain') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              disabled={explainingId === h.id}
                              aria-label={t('archive.sidebar.aiExplainAria')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                void handleRunInlineAiExplain(h)
                              }}
                              title={t('archive.sidebar.aiExplainTitle')}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sparkles" label={t('archive.sidebar.aiExplainLabel')} size={11.5} />
                            </button>
                          )}

                          {isStandaloneMode && isToolbarItemVisible(ui, 'reader-card-toolbar', 'tag') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={
                                tags.length > 0
                                  ? t('archive.sidebar.manageTagsAria', { count: tags.length })
                                  : t('archive.sidebar.addTagLabel')
                              }
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                setAddingTagCardId(addingTagCardId === h.id ? null : h.id)
                                setTagDraft('')
                              }}
                              title={t('archive.sidebar.tagActionTitle')}
                            >
                              <RsBtnLabel
                                mode={ui.buttonDisplayMode}
                                iconStyle={ui.iconStyle}
                                icon="tag"
                                label={
                                  tags.length > 0
                                    ? t('archive.shelf.tagsWithCount', { count: tags.length })
                                    : t('archive.sidebar.addTagLabel')
                                }
                                size={11.5}
                              />
                            </button>
                          )}

                          {isStandaloneMode && isToolbarItemVisible(ui, 'reader-card-toolbar', 'restyle') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              data-active={restyleCardId === h.id ? 'true' : 'false'}
                              aria-label={t('archive.sidebar.restyleAria')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                setRestyleCardId(restyleCardId === h.id ? null : h.id)
                              }}
                              title={t('archive.sidebar.restyleTitle')}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label={t('archive.sidebar.restyleLabel')} size={11.5} />
                            </button>
                          )}

                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'mind') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={t('archive.sidebar.attachMindAria')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap, alreadyAttached, nodeId }) => {
                                  uiStore.revealMindMapSmart(mindMap.id, nodeId)
                                  uiStore.showToast(
                                    alreadyAttached
                                      ? t('archive.sidebar.attachMindAlreadyToast')
                                      : t('archive.sidebar.attachMindAddedToast', { title: mindMap.title }),
                                  )
                                })
                              }}
                              title={t('archive.sidebar.attachMindTitle')}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('archive.sidebar.addToMindLabel')} size={11.5} />
                            </button>
                          )}

                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.sidebar.pinToMindAria')}
                            onClick={(e) => {
                              closeContainingDetails(e.currentTarget)
                              uiStore.openTransferModal(
                                {
                                  title: h.cardTitle || cleanQuote.slice(0, 48),
                                  content: cleanQuote,
                                  note: (h.comments ?? []).map((c) => c.content).filter(Boolean).join('\n'),
                                  sourceTitle: doc.title,
                                  archiveId: doc.archive?.id,
                                  highlightId: h.id,
                                  images: [
                                    ...(h.images ?? []),
                                    ...(h.comments ?? []).flatMap((c) => c.images ?? []),
                                  ],
                                  tags: h.tags,
                                },
                                'mind',
                              )
                            }}
                            title={t('archive.sidebar.pinToMindTitle')}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('archive.sidebar.pinToMindLabel')} size={11.5} />
                          </button>

                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('archive.sidebar.transferCardAria')}
                            onClick={(e) => {
                              closeContainingDetails(e.currentTarget)
                              uiStore.openTransferModal(
                                {
                                  title: h.cardTitle || cleanQuote.slice(0, 48),
                                  content: cleanQuote,
                                  note: (h.comments ?? []).map((c) => c.content).filter(Boolean).join('\n'),
                                  sourceTitle: doc.title,
                                  archiveId: doc.archive?.id,
                                  highlightId: h.id,
                                  images: [
                                    ...(h.images ?? []),
                                    ...(h.comments ?? []).flatMap((c) => c.images ?? []),
                                  ],
                                  tags: h.tags,
                                },
                                'quicknote',
                              )
                            }}
                            title={t('archive.sidebar.transferCardTitle')}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('archive.sidebar.transferCardLabel')} size={11.5} />
                          </button>

                          {isStandaloneMode && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={t('archive.sidebar.addCardImageAria')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                setCardImgTargetHlId(h.id)
                                cardImgInputRef.current?.click()
                              }}
                              title={t('archive.sidebar.addCardImageTitle')}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="crop" label={t('archive.sidebar.addCardImageLabel')} size={11.5} />
                            </button>
                          )}

                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'speak') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={t('archive.sidebar.speakExcerptAria')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                uiStore.playTrackNow({
                                  id: `hl-audio:${h.id}`,
                                  title: t('archive.sidebar.speakTrackTitle', { snippet: cleanQuote.slice(0, 14) }),
                                  sourceTitle: doc.title,
                                  archiveId: doc.archive?.id,
                                  text: cleanQuote,
                                })
                              }}
                              title={t('archive.sidebar.speakExcerptAria')}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('archive.sidebar.speakLabel')} size={11.5} />
                            </button>
                          )}

                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'copy') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={t('archive.sidebar.copyExcerptAria')}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                void navigator.clipboard?.writeText(cleanQuote)
                                uiStore.showToast(t('archive.sidebar.copiedExcerptToast'))
                              }}
                              title={t('archive.sidebar.copyExcerptAria')}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label={t('common.action.copy')} size={11.5} />
                            </button>
                          )}

                          {isStandaloneMode && (
                            <div
                              style={{
                                paddingTop: 4,
                                marginTop: 2,
                                borderTop: '1px solid var(--rs-border)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              {confirmDeleteId === h.id ? (
                                <>
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-danger-solid"
                                    aria-label={t('archive.sidebar.confirmDeleteCardAria')}
                                    title={t('archive.sidebar.confirmDeleteCardTitle')}
                                    onClick={() => void handleDeleteHighlight(h.id)}
                                    style={{ flex: 1, padding: '3px 7px', fontSize: 10.5 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('archive.sidebar.confirmDeleteCardTitle')} size={10.5} />
                                  </button>
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-pill"
                                    aria-label={t('archive.sidebar.cancelDeleteCardAria')}
                                    title={t('common.action.cancel')}
                                    onClick={() => setConfirmDeleteId(null)}
                                    style={{ padding: '3px 6px', fontSize: 10.5 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label={t('common.action.cancel')} size={10.5} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-ghost"
                                  aria-label={t('archive.sidebar.deleteCardAria')}
                                  onClick={() => setConfirmDeleteId(h.id)}
                                  title={t('archive.sidebar.deleteCardTitle')}
                                  style={{
                                    width: '100%',
                                    justifyContent: 'flex-start',
                                    height: 26,
                                    padding: '0 8px',
                                    color: 'var(--rs-danger)',
                                    fontSize: 11.5,
                                  }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.delete')} size={11.5} />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </details>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </>
      )}

      {/* TAB 2: In-Book Vocabulary & Lookup Marks (`space-highlight-mode-toggle` parity) */}
      {tabMode === 'lookups' && (
        <>
          {filteredLookups.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', lineHeight: 1.6, padding: '6px 2px' }}>
              {t('archive.sidebar.emptyLookupsGuide')}
            </div>
          )}

          {filteredLookups.map((m) => {
            const mastery: VocabMasteryLevel = m.mastery ?? 'learning'
            const isLookupSelected = sidebarBatchMode && selectedSidebarLookupIds.includes(m.id)
            return (
              <div
                key={m.id}
                onClick={
                  sidebarBatchMode
                    ? () => {
                        setSelectedSidebarLookupIds((prev) =>
                          prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                        )
                      }
                    : undefined
                }
                style={{
                  padding: '9px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: isLookupSelected ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                  borderLeft: '3px solid var(--rs-accent)',
                  background: isLookupSelected ? 'var(--rs-accent-soft, rgba(59,130,246,0.08))' : 'var(--rs-surface-subtle)',
                  cursor: sidebarBatchMode ? 'pointer' : undefined,
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    {sidebarBatchMode && (
                      <input
                        type="checkbox"
                        checked={isLookupSelected}
                        onChange={() => {}}
                        aria-label={t('archive.sidebar.selectLookupAria', { term: m.term })}
                        style={{ margin: 0, cursor: 'pointer', flexShrink: 0 }}
                      />
                    )}
                    <span
                      onClick={(e) => {
                        if (sidebarBatchMode) return
                        e.stopPropagation()
                        uiStore.navigateToReader(doc.archive?.id || doc.notePath, m.term)
                      }}
                      style={{ fontWeight: 650, color: 'var(--rs-ink-1)', cursor: 'pointer', fontSize: 13 }}
                      title={t('archive.sidebar.jumpTermTitle')}
                    >
                      {m.term}
                    </span>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      data-active={m.inVocabBook !== false ? 'true' : 'false'}
                      aria-label={m.inVocabBook !== false ? t('archive.sidebar.inVocabAria') : t('archive.sidebar.addToVocabAria')}
                      onClick={async (e) => {
                        e.stopPropagation()
                        const nextInVocab = m.inVocabBook === false
                        await rsApi.upsertLookupMark({
                          id: m.id,
                          filePath: m.filePath,
                          archiveId: m.archiveId,
                          sourceTitle: m.sourceTitle,
                          term: m.term,
                          brief: m.brief,
                          detailMd: m.detailMd,
                          templateId: m.templateId,
                          sentence: m.sentence,
                          chapterIndex: m.chapterIndex,
                          pageNumber: m.pageNumber,
                          inVocabBook: nextInVocab,
                        })
                        await onReloadDoc()
                        uiStore.bumpRefresh()
                        uiStore.showToast(
                          nextInVocab
                            ? t('archive.sidebar.addedToVocabToast', { term: m.term })
                            : t('archive.sidebar.removedFromVocabToast'),
                        )
                      }}
                      style={{
                        padding: '1px 6px',
                        fontSize: 10,
                        opacity: m.inVocabBook !== false ? 1 : 0.72,
                      }}
                      title={m.inVocabBook !== false ? t('archive.sidebar.inVocabTitle') : t('archive.sidebar.notInVocabTitle')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon={m.inVocabBook !== false ? 'check' : 'vocab'}
                        label={m.inVocabBook !== false ? t('archive.sidebar.inVocabShort') : t('archive.sidebar.addToVocabShort')}
                        size={10}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('archive.sidebar.masteryAria')}
                      onClick={async () => {
                        const next: VocabMasteryLevel =
                          mastery === 'learning' ? 'reviewing' : mastery === 'reviewing' ? 'mastered' : 'learning'
                        await rsApi.reviewLookupMark(m.id, next)
                        await onReloadDoc()
                      }}
                      style={{ padding: '1px 6px', fontSize: 10 }}
                      title={t('archive.sidebar.masteryTitle')}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon={mastery === 'mastered' ? 'check' : mastery === 'reviewing' ? 'refresh' : 'clock'}
                        label={
                          mastery === 'mastered'
                            ? t('archive.sidebar.masteryMastered')
                            : mastery === 'reviewing'
                              ? t('archive.sidebar.masteryReviewing')
                              : t('archive.sidebar.masteryLearning')
                        }
                        size={10}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('archive.sidebar.pronounceAria', { term: m.term })}
                      onClick={() =>
                        uiStore.playOneShotPreview({
                          id: `vocab:${m.id}`,
                          title: t('archive.sidebar.pronounceTrackTitle', { term: m.term }),
                          text: m.term,
                          sentences: [m.term],
                        })
                      }
                      title={t('archive.sidebar.pronounceTitle')}
                      style={{ padding: '2px 4px', fontSize: 10 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label={t('archive.sidebar.pronounceLabel')} size={11} />
                    </button>
                    {isStandaloneMode && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={t('archive.sidebar.deleteLookupAria')}
                        onClick={async () => {
                          const res = await rsApi.deleteLookupMark(m.id, doc.notePath)
                          await onReloadDoc()
                          const removed = res.removed?.length ? res.removed : [m]
                          uiStore.showLookupUndoBanner(
                            t('archive.sidebar.deletedLookupBanner', { term: m.term }),
                            removed,
                            doc.notePath,
                          )
                          uiStore.bumpRefresh()
                        }}
                        title={t('archive.sidebar.deleteLookupTitle')}
                        style={{ padding: '2px 4px', color: 'var(--rs-ink-3)', fontSize: 10 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label={t('common.action.delete')} size={11} />
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>{m.brief}</div>
                {m.sentence && (
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.45 }}>
                    {t('archive.sidebar.lookupContext', { sentence: cleanExcerptForDisplay(m.sentence) })}
                  </div>
                )}
              </div>
            )
          })}
          {undoLookupRecords && (
            <div
              role="status"
              style={{
                position: 'sticky',
                bottom: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 8,
                background: 'rgba(18, 22, 30, 0.9)',
                color: '#fff',
                fontSize: 11.5,
                boxShadow: '0 4px 14px rgba(0,0,0,0.2)',
              }}
            >
              <span>{undoLookupRecords.label}</span>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                style={{ padding: '2px 9px', fontSize: 11, borderRadius: 999 }}
                onClick={async () => {
                  const pending = undoLookupRecords
                  setUndoLookupRecords(null)
                  if (undoLookupTimerRef.current !== null) {
                    window.clearTimeout(undoLookupTimerRef.current)
                    undoLookupTimerRef.current = null
                  }
                  await rsApi.restoreLookupMarks(pending.records, doc.notePath)
                  await onReloadDoc()
                  uiStore.showToast(t('archive.sidebar.restoredLookupsToast'))
                }}
              >
                {t('archive.common.undo')}
              </button>
            </div>
          )}
        </>
      )}
      <input
        ref={cardImgInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          const targetId = cardImgTargetHlId
          if (!targetId || files.length === 0) return
          const targetHl = doc.highlights.find((x) => x.id === targetId)
          if (!targetHl) return
          setUploadingImageBusy(true)
          try {
            const uploaded: string[] = []
            for (const f of files) {
              uploaded.push(await uploadClientImageFile(f))
            }
            await rsApi.updateHighlightImages(targetId, [...(targetHl.images ?? []), ...uploaded])
            await onReloadDoc()
            await onReloadOverview()
            uiStore.showToast(t('archive.sidebar.addedImagesToast', { count: uploaded.length }))
          } catch (err) {
            uiStore.showToast(err instanceof Error ? err.message : String(err))
          } finally {
            setUploadingImageBusy(false)
            setCardImgTargetHlId(null)
          }
        }}
      />
      <HighlightImageLightbox
        preview={sidebarImagePreview}
        onClose={() => setSidebarImagePreview(null)}
        buttonDisplayMode={ui.buttonDisplayMode}
        iconStyle={ui.iconStyle}
      />
    </aside>
  )
}

export function ReaderSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const { locale, t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [allArchives, setAllArchives] = useState<ArchiveItem[]>([])
  const [doc, setDoc] = useState<{
    archive?: ArchiveItem
    notePath: string
    title: string
    itemType: ArchiveItemType
    content: string
    epubSummary?: EpubBookSummary
    highlights: OptimizedHighlight[]
    lookupMarks: LookupMarkRecord[]
    isEssenceDoc?: boolean
    sourceArchiveId?: string
    sourceArchiveTitle?: string
    sourceEssenceVisualChartId?: string
  } | null>(null)
  const [organizePanelOpen, setOrganizePanelOpen] = useState(false)
  const organizePopoverRef = useRef<HTMLDivElement | null>(null)
  const readerNoteOrganizerCfg = useMemo(
    () => normalizeNoteOrganizerSettings(ui.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
    [ui.noteOrganizer],
  )
  useEffect(() => {
    if (!organizePanelOpen || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      if (organizePopoverRef.current && !organizePopoverRef.current.contains(e.target as Node)) {
        setOrganizePanelOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [organizePanelOpen])
  const handleReaderOrganizeNotes = useCallback(
    (modeId?: string) => {
      const targetArchiveId = doc?.sourceArchiveId || doc?.archive?.id
      const targetTitle = doc?.sourceArchiveTitle || doc?.archive?.title || doc?.title || t('archive.reader.currentDocFallback')
      if (!targetArchiveId) {
        uiStore.showToast(t('archive.reader.organizeUnlinkedToast'))
        return
      }
      const mode =
        (modeId ? readerNoteOrganizerCfg.modes.find((m) => m.id === modeId) : undefined) ??
        readerNoteOrganizerCfg.modes.find((m) => m.id === readerNoteOrganizerCfg.defaultModeId) ??
        readerNoteOrganizerCfg.modes[0]
      const doodleCount = (doc?.highlights ?? []).filter((h) => isWeReadDoodleHighlight(h)).length
      const prompt = buildNoteOrganizeChatPrompt({
        scope: 'archive',
        archiveId: targetArchiveId,
        archiveTitle: targetTitle,
        mode,
        visualLayoutId: readerNoteOrganizerCfg.defaultVisualLayout,
        doodleCount,
        ocrReady: Boolean(ui.noteOrganizerEnv?.ocrReady),
      })
      setOrganizePanelOpen(false)
      onInsertToComposer(
        {
          id: `reader-organize:${targetArchiveId}:${mode.id}`,
          label: t('archive.shelf.organizeChipLabel', { title: targetTitle }),
          serializedBlock: prompt,
        },
        true,
      )
    },
    [doc, onInsertToComposer, readerNoteOrganizerCfg, ui.noteOrganizerEnv?.ocrReady, uiStore, t],
  )

  const [showToc, setShowToc] = useState(false)
  const [showSideCards, setShowSideCards] = useState(true)
  const [marginFocusTarget, setMarginFocusTarget] = useState<{ id: string; seq: number } | null>(null)
  const handleSelectExistingHighlight = useCallback(
    (hl: OptimizedHighlight, forceExpandSidebar = false) => {
      if (forceExpandSidebar && !showSideCards) {
        setShowSideCards(true)
      }
      if (showSideCards || forceExpandSidebar) {
        setMarginFocusTarget((prev) => ({ id: hl.id, seq: (prev?.seq ?? 0) + 1 }))
      }
    },
    [showSideCards],
  )
  const [aaPanelOpen, setAaPanelOpen] = useState(false)
  const [autoMindPanelOpen, setAutoMindPanelOpen] = useState(false)
  const [creatingAutoMindMap, setCreatingAutoMindMap] = useState(false)
  const [newAutoMindTitle, setNewAutoMindTitle] = useState('')
  const [bilingualActive, setBilingualActive] = useState(false)
  const [bilingualStatus, setBilingualStatus] = useState<{ loading: boolean; translatedCount: number }>({
    loading: false,
    translatedCount: 0,
  })
  const [generatingMindMap, setGeneratingMindMap] = useState(false)
  const [mindMapGenScope, setMindMapGenScope] = useState<'auto' | 'full'>('auto')
  const [loadingTts, setLoadingTts] = useState(false)
  const [liveAuxPlainText, setLiveAuxPlainText] = useState<{ label: string; text: string } | null>(null)
  const aaPopoverRef = useRef<HTMLDivElement | null>(null)
  const autoMindPopoverRef = useRef<HTMLDivElement | null>(null)

  const prefs = ui.readerPrefs

  const loadDoc = useCallback(
    async (target?: string) => {
      const resolvedTarget = target || ui.readerTarget || overview?.recentArchives[0]?.id
      if (!resolvedTarget) return
      try {
        const res = await rsApi.readDocument(resolvedTarget)
        setDoc(res)
      } catch {
        const first = overview?.recentArchives[0]
        if (first && first.id !== resolvedTarget) {
          const res = await rsApi.readDocument(first.id)
          setDoc(res)
        }
      }
    },
    [ui.readerTarget, overview],
  )

  useEffect(() => {
    if (!autoMindPanelOpen || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      if (autoMindPopoverRef.current && !autoMindPopoverRef.current.contains(e.target as Node)) {
        setAutoMindPanelOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [autoMindPanelOpen])

  const resolvedAutoMindMap = useMemo(() => {
    const maps = overview?.mindMaps ?? []
    if (ui.readerAutoMindTargetMapId) {
      const explicit = maps.find((m) => m.id === ui.readerAutoMindTargetMapId)
      if (explicit) return explicit
    }
    if (doc?.archive?.id) {
      const bound = maps.find((m) => m.linkedArchiveId === doc.archive!.id)
      if (bound) return bound
    }
    return maps[0] ?? null
  }, [overview?.mindMaps, ui.readerAutoMindTargetMapId, doc?.archive?.id])

  const ensureAutoMindTargetAndOpen = useCallback(
    async (customTitle?: string): Promise<MindMapDoc | null> => {
      if (!doc) return null
      if (customTitle?.trim()) {
        const cleanTitle = customTitle.trim()
        const saved = await rsApi.saveMindMap({
          title: cleanTitle,
          linkedArchiveId: doc.archive?.id,
          connectorMode: 'rounded',
          arrangeMode: 'both',
          root: { id: 'root', text: cleanTitle, children: [] },
        })
        await onReloadOverview()
        uiStore.setReaderAutoMindEnabled(true, saved.mindMap.id)
        uiStore.setActiveMindSelection({
          mindMapId: saved.mindMap.id,
          nodeId: saved.mindMap.root.id,
          nodeText: saved.mindMap.root.text,
        })
        uiStore.revealMindMapSmart(saved.mindMap.id, saved.mindMap.root.id)
        return saved.mindMap
      }
      const maps = overview?.mindMaps ?? []
      let target = ui.readerAutoMindTargetMapId
        ? maps.find((m) => m.id === ui.readerAutoMindTargetMapId)
        : undefined
      if (!target && doc.archive?.id) {
        target = maps.find((m) => m.linkedArchiveId === doc.archive!.id)
      }
      if (!target) {
        const autoTitle = doc.title || t('archive.reader.autoMindDefaultTitle')
        const saved = await rsApi.saveMindMap({
          title: autoTitle,
          linkedArchiveId: doc.archive?.id,
          connectorMode: 'rounded',
          arrangeMode: 'both',
          root: { id: 'root', text: autoTitle, children: [] },
        })
        await onReloadOverview()
        target = saved.mindMap
      }
      uiStore.setReaderAutoMindEnabled(true, target.id)
      if (ui.activeMindSelection?.mindMapId !== target.id) {
        uiStore.setActiveMindSelection({
          mindMapId: target.id,
          nodeId: target.root.id,
          nodeText: target.root.text,
        })
      }
      uiStore.revealMindMapSmart(target.id, ui.activeMindSelection?.mindMapId === target.id ? ui.activeMindSelection.nodeId : target.root.id)
      return target
    },
    [doc, onReloadOverview, overview?.mindMaps, ui.activeMindSelection, ui.readerAutoMindTargetMapId, uiStore, t],
  )

  const handleToggleAutoMindMode = useCallback(async () => {
    if (ui.readerAutoMindEnabled) {
      uiStore.setReaderAutoMindEnabled(false)
      uiStore.showToast(t('archive.reader.autoMindDisabledToast'))
      return
    }
    const target = await ensureAutoMindTargetAndOpen()
    if (target) {
      uiStore.showToast(t('archive.reader.autoMindEnabledToast', { title: target.title }))
    }
  }, [ensureAutoMindTargetAndOpen, ui.readerAutoMindEnabled, uiStore, t])

  const handleAutoCaptureSelection = useCallback(
    async (input: {
      selectedText: string
      position?: number
      endPosition?: number
      pageNumber?: number
      meta?: HighlightAnchorMeta
      sectionPath?: string[]
    }): Promise<OptimizedHighlight | null> => {
      if (!doc) return null
      try {
        const created = await rsApi.upsertHighlight({
          archiveId: doc.archive?.id,
          filePath: doc.notePath,
          sourceTitle: doc.title,
          content: input.selectedText,
          color: ui.readerAutoMindColor,
          style: ui.readerAutoMindStyle,
          position: input.position,
          endPosition: input.endPosition,
          pageNumber: input.pageNumber,
          meta: input.meta,
        })
        const preferredMapId = ui.readerAutoMindTargetMapId || resolvedAutoMindMap?.id
        const activeSel = ui.activeMindSelection
        const targetNodeId =
          activeSel && (!preferredMapId || activeSel.mindMapId === preferredMapId)
            ? activeSel.nodeId
            : undefined

        const attached = await rsApi.autoAttachHighlightToMindMap({
          highlightId: created.highlight.id,
          mindMapId: preferredMapId || undefined,
          groupMode: ui.readerAutoMindGroupMode,
          writeAction: ui.readerAutoMindWriteAction,
          targetNodeId,
          sectionPath: input.sectionPath,
        })
        if (!ui.readerAutoMindTargetMapId) {
          uiStore.setReaderAutoMindTargetMapId(attached.mindMap.id)
        }
        await loadDoc(doc.archive?.id || doc.notePath)
        await onReloadOverview()
        uiStore.revealMindMapSmart(attached.mindMap.id, attached.nodeId)
        uiStore.notifyMindMapMutated(attached.mindMap.id, attached.nodeId)
        const modeHint =
          attached.merged
            ? t('archive.reader.autoMindMergedHint')
            : ui.readerAutoMindGroupMode === 'toc-chapter'
              ? t('archive.reader.autoMindChapterHint')
              : ui.readerAutoMindGroupMode === 'selected-node'
                ? t('archive.reader.autoMindSelectedHint')
                : t('archive.reader.autoMindRootHint')
        uiStore.showToast(t('archive.reader.autoMindCapturedToast', { hint: modeHint, title: attached.mindMap.title }))
        return attached.highlight
      } catch (err) {
        uiStore.showToast(
          t('archive.reader.autoMindFailedToast', { error: err instanceof Error ? err.message : String(err) }),
        )
        return null
      }
    },
    [
      doc,
      loadDoc,
      onReloadOverview,
      resolvedAutoMindMap?.id,
      ui.activeMindSelection,
      ui.readerAutoMindColor,
      ui.readerAutoMindGroupMode,
      ui.readerAutoMindStyle,
      ui.readerAutoMindTargetMapId,
      ui.readerAutoMindWriteAction,
      uiStore,
      t,
    ],
  )

  useEffect(() => {
    if (!aaPanelOpen || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      if (aaPopoverRef.current && !aaPopoverRef.current.contains(e.target as Node)) {
        setAaPanelOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [aaPanelOpen])

  useEffect(() => {
    void rsApi.listArchives().then((r) => setAllArchives(r.archives)).catch(() => {})
  }, [ui.refreshTick])

  useEffect(() => {
    setLiveAuxPlainText(null)
    void loadDoc()
  }, [loadDoc, ui.refreshTick])

  const openedArchiveId = doc?.archive?.id
  useEffect(() => {
    if (openedArchiveId) void rsApi.updateProgress(openedArchiveId, { readingOpened: true }).catch(() => {})
  }, [openedArchiveId])

  const handleAutoGenerateMindMap = async () => {
    if (!doc || generatingMindMap) return
    setGeneratingMindMap(true)
    try {
      const useScopedChapter =
        mindMapGenScope === 'auto' && Boolean(liveAuxPlainText?.text && liveAuxPlainText.text.trim().length > 20)
      const res = await rsApi.autoGenerateMindMap({
        archiveId: doc.archive?.id || doc.notePath,
        title: useScopedChapter && liveAuxPlainText?.label ? `${doc.title} · ${liveAuxPlainText.label}` : doc.title,
        sourceText: useScopedChapter ? liveAuxPlainText?.text : undefined,
        scopeLabel: useScopedChapter ? liveAuxPlainText?.label : t('archive.reader.fullBookScope'),
        modelOverride: ui.mindMapModelOverride ?? null,
      })
      await onReloadOverview()
      uiStore.revealMindMapSmart(res.mindMap.id)
      uiStore.showToast(t('archive.reader.autoMindGeneratedToast', { title: res.mindMap.title }))
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setGeneratingMindMap(false)
    }
  }

  const handlePlayFullBookAudio = async () => {
    if (!doc || loadingTts) return
    if (doc.itemType === 'markdown' || doc.itemType === 'article' || doc.itemType === 'book') {
      uiStore.playTrackNow({
        id: `doc:${doc.notePath}`,
        title: doc.title,
        archiveId: doc.archive?.id,
        text: doc.content,
      })
      return
    }
    if (liveAuxPlainText?.text && liveAuxPlainText.text.trim().length > 40) {
      uiStore.playTrackNow({
        id: `doc:${doc.notePath}:${liveAuxPlainText.label}`,
        title: `${doc.title} · ${liveAuxPlainText.label}`,
        archiveId: doc.archive?.id,
        text: liveAuxPlainText.text,
      })
      return
    }
    setLoadingTts(true)
    try {
      const full = await rsApi.readDocument(doc.archive?.id || doc.notePath, { includeBinaryText: true })
      uiStore.playTrackNow({
        id: `doc:${doc.notePath}`,
        title: doc.title,
        archiveId: doc.archive?.id,
        text: full.content,
      })
    } finally {
      setLoadingTts(false)
    }
  }

  const handleInsertExcerptToChat = useCallback(
    (text: string) => {
      const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? t('archive.sidebar.quoteFollowUpFallback')
      const followSuffix = rawPrefix ? `\n\n${rawPrefix}` : ''
      onInsertToComposer({
        id: `sel:${Date.now()}`,
        label: t('archive.reader.excerptChipLabel', {
          title: (doc?.title || t('nav.spaces.readerShort')).slice(0, 12),
        }),
        serializedBlock: `<readingspace-excerpt book="${doc?.title || ''}">\n${t('archive.common.quoteWrap', { text })}\n</readingspace-excerpt>${followSuffix}`,
      })
    },
    [doc?.title, onInsertToComposer, ui.aiPrompts?.quoteFollowUpPrefix, t],
  )

  const archiveOptions = allArchives.length > 0 ? allArchives : (overview?.recentArchives ?? [])
  const pomMins = String(Math.floor(ui.pomodoro.secondsLeft / 60)).padStart(2, '0')
  const pomSecs = String(ui.pomodoro.secondsLeft % 60).padStart(2, '0')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      {/* Unified Multi-Format Reader Header Bar (Borderless Page Header + Search/Folder Archive Picker) */}
      <div
        className="rs-page-header"
        style={{
          position: 'relative',
          zIndex: 60,
        }}
      >
        <div className="rs-toolbar-row" style={{ justifyContent: 'space-between' }}>
        <div className="rs-toolbar-row">
          {isToolbarItemVisible(ui, 'reader-toolbar', 'toc') && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={showToc ? 'true' : 'false'}
              data-rs-keep-selection-toolbar="true"
              aria-label={t('archive.reader.tocAria')}
              onClick={() => setShowToc((v) => !v)}
              title={t('archive.reader.tocTitle')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="toc" label={t('archive.reader.tocLabel')} size={13} />
            </button>
          )}

          <ArchivePickerPopover
            ui={ui}
            archives={archiveOptions}
            value={doc?.archive?.id || ''}
            onChange={(nextId) => nextId && uiStore.navigateToReader(nextId)}
            ariaLabel={t('archive.reader.switchDocAria')}
            placeholder={t('archive.reader.switchDocPlaceholder')}
            maxTriggerWidth={270}
          />

          {doc && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 24,
                padding: '0 8px',
                borderRadius: 5,
                fontSize: 11,
                fontWeight: 600,
                background: 'var(--rs-accent-soft)',
                color: 'var(--rs-accent)',
              }}
            >
              {formatItemBadge(doc.itemType, doc.archive?.sourceUrl, locale)}
            </span>
          )}

          {ui.pomodoro.running && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('archive.reader.pomodoroAria', { mins: pomMins, secs: pomSecs })}
              onClick={() => uiStore.togglePomodoroRunning()}
              title={t('archive.reader.pomodoroTitle')}
              style={{ color: 'var(--rs-accent)' }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="timer"
                label={`${pomMins}:${pomSecs}`}
                size={11.5}
              />
            </button>
          )}
        </div>

        <div className="rs-toolbar-row">
          {doc && isToolbarItemVisible(ui, 'reader-toolbar', 'autoMind') && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {liveAuxPlainText && (
                <select
                  className="rs-input"
                  value={mindMapGenScope}
                  onChange={(e) => setMindMapGenScope(e.target.value as 'auto' | 'full')}
                  title={t('archive.reader.mindScopeTitle')}
                >
                  <option value="auto">{t('archive.reader.mindScopeAuto')}</option>
                  <option value="full">{t('archive.reader.fullBookScope')}</option>
                </select>
              )}
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={generatingMindMap}
                aria-label={t('archive.reader.generateMindAria')}
                onClick={() => void handleAutoGenerateMindMap()}
                title={t('archive.reader.generateMindTitle')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="wand"
                  label={generatingMindMap ? t('archive.reader.generatingMind') : t('archive.reader.generateMindLabel')}
                  size={12.5}
                />
              </button>
            </div>
          )}

          {/* MarginNote-Style Continuous Selection -> Auto Highlight + MindMap Floating Panel */}
          {doc && isToolbarItemVisible(ui, 'reader-toolbar', 'autoExcerptMind') && (
            <div
              ref={autoMindPopoverRef}
              data-rs-reader-auto-mind="true"
              style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <button
                type="button"
                className={ui.readerAutoMindEnabled ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
                data-active={ui.readerAutoMindEnabled ? 'true' : 'false'}
                aria-pressed={ui.readerAutoMindEnabled}
                aria-label={ui.readerAutoMindEnabled ? t('archive.reader.autoMindDisableAria') : t('archive.reader.autoMindEnableAria')}
                onClick={() => void handleToggleAutoMindMode()}
                title={t('archive.reader.autoMindToggleTitle')}
                style={
                  ui.readerAutoMindEnabled
                    ? {
                        background: 'var(--rs-accent)',
                        borderColor: 'var(--rs-accent)',
                        color: '#fff',
                      }
                    : undefined
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="mind"
                  label={ui.readerAutoMindEnabled ? t('archive.reader.autoMindActiveLabel') : t('archive.reader.autoMindEnableAria')}
                  size={12.5}
                />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.reader.autoMindRulesAria')}
                aria-expanded={autoMindPanelOpen}
                onClick={() => setAutoMindPanelOpen((v) => !v)}
                title={t('archive.reader.autoMindRulesTitle')}
                style={{
                  borderColor: autoMindPanelOpen ? 'var(--rs-accent)' : undefined,
                  padding: '0 8px',
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sliders" label={t('archive.reader.autoMindRulesLabel')} size={11.5} />
              </button>

              {autoMindPanelOpen && (
                <div
                  data-rs-auto-mind-popover="true"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    zIndex: 420,
                    width: 336,
                    maxWidth: 'calc(100vw - 32px)',
                    padding: '12px 13px',
                    borderRadius: 12,
                    background: 'var(--rs-surface)',
                    border: '1px solid var(--rs-border-strong)',
                    boxShadow: 'var(--rs-shadow-pop, 0 14px 34px rgba(0,0,0,0.16))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--rs-ink-1)' }}>
                      {t('archive.reader.autoMindRulesHeading')}
                    </div>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('archive.reader.closeAutoMindRulesAria')}
                      title={t('common.action.close')}
                      onClick={() => setAutoMindPanelOpen(false)}
                      style={{ width: 24, height: 24, padding: 0, justifyContent: 'center' }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={13} />
                    </button>
                  </div>

                  {/* 1. Target MindMap Selector + Inline Create */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('archive.reader.targetMindHeading')}</div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <select
                        className="rs-input"
                        aria-label={t('archive.transfer.selectMapAria')}
                        value={resolvedAutoMindMap?.id ?? ''}
                        onChange={(e) => {
                          const nextId = e.target.value || null
                          uiStore.setReaderAutoMindTargetMapId(nextId)
                          if (nextId && ui.readerAutoMindEnabled) {
                            uiStore.revealMindMapSmart(nextId)
                          }
                        }}
                        style={{ flex: 1, minWidth: 0, height: 28, fontSize: 12 }}
                      >
                        {(overview?.mindMaps ?? []).length === 0 && (
                          <option value="">{t('archive.reader.autoCreateMapOption', { title: doc.title.slice(0, 16) })}</option>
                        )}
                        {(overview?.mindMaps ?? []).map((m) => (
                          <option key={m.id} value={m.id}>
                            {t('archive.common.bookQuote', { title: m.title })}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        aria-label={t('archive.reader.createNewMapAria')}
                        title={t('archive.reader.createNewMapTitle')}
                        onClick={() => {
                          setCreatingAutoMindMap((v) => !v)
                          if (!newAutoMindTitle.trim()) {
                            setNewAutoMindTitle(t('archive.reader.newAutoMindDefaultTitle', { title: doc.title }))
                          }
                        }}
                        style={{ height: 28, padding: '0 8px', fontSize: 11.5, flexShrink: 0 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={t('archive.common.new')} size={11.5} />
                      </button>
                    </div>

                    {creatingAutoMindMap && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
                        <input
                          type="text"
                          className="rs-input"
                          value={newAutoMindTitle}
                          onChange={(e) => setNewAutoMindTitle(e.target.value)}
                          placeholder={t('archive.reader.newAutoMindPlaceholder')}
                          style={{ flex: 1, height: 28, fontSize: 12 }}
                        />
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          aria-label={t('archive.reader.confirmCreateMapAria')}
                          title={t('archive.reader.confirmCreateMapTitle')}
                          onClick={() => {
                            if (!newAutoMindTitle.trim()) return
                            void ensureAutoMindTargetAndOpen(newAutoMindTitle.trim()).then(() => {
                              setCreatingAutoMindMap(false)
                            })
                          }}
                          style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label={t('archive.common.create')} size={11.5} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 2. Grouping Mode (`selected-node` | `toc-chapter` | `root`) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('archive.reader.groupModeHeading')}</div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'flex' }}>
                      {(
                        [
                          ['selected-node', 'mind', t('archive.reader.groupSelectedNode')],
                          ['toc-chapter', 'toc', t('archive.reader.groupTocChapter')],
                          ['root', 'layout', t('archive.reader.groupRoot')],
                        ] as Array<[ExcerptAutoMindGroupMode, RsIconName, string]>
                      ).map(([gMode, ic, lb]) => {
                        const active = ui.readerAutoMindGroupMode === gMode
                        return (
                          <button
                            key={gMode}
                            type="button"
                            className="rs-segmented-item"
                            data-active={active ? 'true' : 'false'}
                            aria-label={lb}
                            title={lb}
                            onClick={() => uiStore.setReaderAutoMindPrefs({ groupMode: gMode })}
                            style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                          </button>
                        )
                      })}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--rs-ink-3)',
                        background: 'var(--rs-surface-subtle)',
                        padding: '5px 8px',
                        borderRadius: 6,
                        lineHeight: 1.45,
                      }}
                    >
                      {ui.readerAutoMindGroupMode === 'selected-node'
                        ? t('archive.reader.groupSelectedHint', {
                            node:
                              ui.activeMindSelection &&
                              (!resolvedAutoMindMap || ui.activeMindSelection.mindMapId === resolvedAutoMindMap.id)
                                ? t('archive.reader.groupSelectedNodeQuoted', { node: ui.activeMindSelection.nodeText })
                                : t('archive.reader.groupSelectedFallback'),
                          })
                        : ui.readerAutoMindGroupMode === 'toc-chapter'
                          ? t('archive.reader.groupTocHint')
                          : t('archive.reader.groupRootHint')}
                    </div>
                  </div>

                  {/* 3. Node Write Action (`child` | `merge`) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('archive.reader.writeActionHeading')}</div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'flex' }}>
                      {(
                        [
                          ['child', 'plus', t('archive.reader.writeChild')],
                          ['merge', 'gitMerge', t('archive.reader.writeMerge')],
                        ] as Array<[ExcerptAutoMindWriteAction, RsIconName, string]>
                      ).map(([wAct, ic, lb]) => {
                        const active = ui.readerAutoMindWriteAction === wAct
                        return (
                          <button
                            key={wAct}
                            type="button"
                            className="rs-segmented-item"
                            data-active={active ? 'true' : 'false'}
                            aria-label={lb}
                            title={wAct === 'child' ? t('archive.reader.writeChildTitle') : t('archive.reader.writeMergeTitle')}
                            onClick={() => uiStore.setReaderAutoMindPrefs({ writeAction: wAct })}
                            style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* 4. Default Annotation Style & Highlight Color */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('archive.reader.styleAndColorHeading')}</div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'flex' }}>
                      {(
                        [
                          ['highlight', 'highlighter', t('reader.style.highlight')],
                          ['underline', 'underline', t('reader.style.underline')],
                          ['wavy', 'wavy', t('reader.style.wavy')],
                        ] as Array<[AnnotationStyle, RsIconName, string]>
                      ).map(([st, ic, lb]) => {
                        const active = ui.readerAutoMindStyle === st
                        return (
                          <button
                            key={st}
                            type="button"
                            className="rs-segmented-item"
                            data-active={active ? 'true' : 'false'}
                            aria-label={t('archive.reader.defaultStyleAria', { label: lb })}
                            title={t('archive.reader.defaultStyleAria', { label: lb })}
                            onClick={() => uiStore.setReaderAutoMindPrefs({ style: st })}
                            style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                          </button>
                        )
                      })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
                      {(ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE).map((item) => {
                        const c = item.id
                        const selected = ui.readerAutoMindColor === c
                        const cTok = resolveColorToken(c, ui.colorLabels)
                        const swatchLabel = resolveHighlightColorLabel(c, item.label || cTok.label, locale)
                        const showDot = ui.buttonDisplayMode !== 'text'
                        const showText = ui.buttonDisplayMode !== 'icon'
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-label={t('archive.reader.defaultColorAria', { label: swatchLabel })}
                            title={t('archive.reader.defaultColorAria', { label: swatchLabel })}
                            onClick={() => uiStore.setReaderAutoMindPrefs({ color: c })}
                            style={
                              ui.buttonDisplayMode === 'icon'
                                ? {
                                    width: 18,
                                    height: 18,
                                    padding: 0,
                                    borderRadius: '50%',
                                    border: 'none',
                                    background: resolveSwatchDisplayColor(c, item.hex),
                                    cursor: 'pointer',
                                    boxShadow: selected
                                      ? '0 0 0 2px var(--rs-surface), 0 0 0 3.5px var(--rs-ink-1)'
                                      : 'inset 0 0 0 1px rgba(0,0,0,0.14)',
                                  }
                                : {
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '2px 7px',
                                    borderRadius: 999,
                                    border: selected ? '1px solid var(--rs-ink-1)' : '1px solid var(--rs-border)',
                                    background: selected ? 'var(--rs-surface-hover)' : 'var(--rs-surface-subtle)',
                                    color: 'var(--rs-ink-1)',
                                    fontSize: 11,
                                    fontWeight: selected ? 600 : 500,
                                    cursor: 'pointer',
                                  }
                            }
                          >
                            {showDot && (
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 9,
                                  height: 9,
                                  borderRadius: '50%',
                                  background: resolveSwatchDisplayColor(c, item.hex),
                                  display: 'inline-block',
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            {showText && <span>{locale === 'zh-CN' ? swatchLabel.slice(0, 4) : swatchLabel}</span>}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Lookup Underline & Vocab Book Behavior Toggles */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingTop: 8,
                      borderTop: '1px solid var(--rs-border)',
                    }}
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('archive.reader.lookupAndVocabHeading')}</span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('archive.reader.autoUnderlineLabel')}</span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={prefs.autoUnderlineOnLookup !== false ? 'true' : 'false'}
                        aria-label={t('archive.reader.autoUnderlineLabel')}
                        title={t('archive.reader.autoUnderlineTitle')}
                        onClick={() =>
                          uiStore.setReaderPrefs({
                            autoUnderlineOnLookup: prefs.autoUnderlineOnLookup === false,
                          })
                        }
                        style={{ padding: '2px 9px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={prefs.autoUnderlineOnLookup !== false ? 'check' : 'close'}
                          label={prefs.autoUnderlineOnLookup !== false ? t('archive.common.enabled') : t('archive.common.disabled')}
                          size={10.5}
                        />
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('archive.reader.autoVocabLabel')}</span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={prefs.autoAddLookupToVocabBook === true ? 'true' : 'false'}
                        aria-label={t('archive.reader.autoVocabAria')}
                        title={t('archive.reader.autoVocabTitle')}
                        onClick={() => {
                          const next = !prefs.autoAddLookupToVocabBook
                          uiStore.setReaderPrefs({ autoAddLookupToVocabBook: next })
                          uiStore.showToast(
                            next ? t('archive.reader.autoVocabEnabledToast') : t('archive.reader.autoVocabDisabledToast'),
                          )
                        }}
                        style={{ padding: '2px 9px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={prefs.autoAddLookupToVocabBook === true ? 'check' : 'vocab'}
                          label={prefs.autoAddLookupToVocabBook === true ? t('archive.common.enabled') : t('archive.common.disabled')}
                          size={10.5}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Dual-Form Essence Note Organizer Popover */}
          {doc && isToolbarItemVisible(ui, 'reader-toolbar', 'organize') && (
            <div ref={organizePopoverRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.reader.organizeLabel')}
                title={t('archive.reader.organizeTitle')}
                onClick={() => setOrganizePanelOpen((v) => !v)}
                style={{
                  borderColor: organizePanelOpen ? 'var(--rs-accent)' : undefined,
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="wand" label={t('archive.reader.organizeLabel')} size={12.5} />
              </button>
              {organizePanelOpen && (
                <div
                  className="rs-popover-panel"
                  role="dialog"
                  aria-label={t('archive.reader.organizeMenuAria')}
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 6px)',
                    width: 280,
                    padding: 10,
                    zIndex: 120,
                    background: 'var(--rs-surface)',
                    border: '1px solid var(--rs-border-strong, var(--rs-border))',
                    boxShadow: 'var(--rs-shadow-pop, 0 10px 28px rgba(0, 0, 0, 0.16))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('archive.reader.organizeMenuHeading')}</span>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('archive.reader.closeOrganizeMenuAria')}
                      title={t('common.action.close')}
                      onClick={() => setOrganizePanelOpen(false)}
                      style={{ padding: 3 }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={12.5} />
                    </button>
                  </div>

                  {((!doc.isEssenceDoc && doc.archive?.essenceDocPath) ||
                    doc.archive?.essenceVisualChartId ||
                    doc.sourceEssenceVisualChartId) && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 5,
                        paddingBottom: 6,
                        borderBottom: '1px solid var(--rs-border)',
                      }}
                    >
                      {!doc.isEssenceDoc && doc.archive?.essenceDocPath && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          aria-label={t('archive.reader.readEssenceDocAria')}
                          title={t('archive.reader.readEssenceDocTitle')}
                          onClick={() => {
                            setOrganizePanelOpen(false)
                            uiStore.navigateToEssenceDoc(doc.archive!.id)
                          }}
                          style={{ fontSize: 11.5 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label={t('archive.shelf.actionEssenceDocLabel')} size={11.5} />
                        </button>
                      )}
                      {(doc.sourceEssenceVisualChartId || doc.archive?.essenceVisualChartId) && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-secondary"
                          aria-label={t('archive.reader.viewEssenceBoardAria')}
                          title={t('archive.reader.viewEssenceBoardTitle')}
                          onClick={() => {
                            const chartId = doc.sourceEssenceVisualChartId || doc.archive?.essenceVisualChartId
                            setOrganizePanelOpen(false)
                            if (chartId) {
                              uiStore.navigateToVisualCharts({ subTab: 'saved', focusChartId: chartId })
                            }
                          }}
                          style={{ fontSize: 11.5 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="charts" label={t('archive.shelf.actionEssenceBoardLabel')} size={11.5} />
                        </button>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {readerNoteOrganizerCfg.modes.map((mode) => {
                      const isDef = mode.id === readerNoteOrganizerCfg.defaultModeId
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          className={isDef ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-ghost'}
                          aria-label={t('archive.reader.organizeModeAria', { title: mode.title })}
                          title={mode.description || mode.title}
                          onClick={() => handleReaderOrganizeNotes(mode.id)}
                          style={{ justifyContent: 'flex-start', fontSize: 12 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="wand"
                            label={
                              isDef
                                ? t('archive.reader.organizeModeDefaultLabel', { label: mode.shortLabel })
                                : mode.shortLabel
                            }
                            size={11.5}
                          />
                        </button>
                      )
                    })}
                  </div>

                  <div style={{ paddingTop: 6, borderTop: '1px solid var(--rs-border)', display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('archive.reader.organizeSettingsAria')}
                      title={t('archive.reader.organizeSettingsTitle')}
                      onClick={() => {
                        setOrganizePanelOpen(false)
                        uiStore.navigateToSettings('ai', { focusSection: 'note-organizer' })
                      }}
                      style={{ fontSize: 11.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sliders" label={t('archive.shelf.symbolSettingsLabel')} size={11.5} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Deep Typography & Paging & Paper Tone Popover */}
          {doc?.itemType !== 'pdf' && isToolbarItemVisible(ui, 'reader-toolbar', 'typography') && (
            <div ref={aaPopoverRef} data-rs-keep-selection-toolbar="true" style={{ position: 'relative' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.reader.typographyAria')}
                onClick={() => setAaPanelOpen((v) => !v)}
                style={{
                  borderColor: aaPanelOpen ? 'var(--rs-accent)' : undefined,
                }}
                title={t('archive.reader.typographyTitle')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="type" label={t('archive.reader.typographyLabel')} size={12.5} />
              </button>

              {aaPanelOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 7px)',
                    right: 0,
                    width: 296,
                    padding: 13,
                    borderRadius: 'var(--rs-radius-card)',
                    background: 'var(--rs-surface)',
                    border: '1px solid var(--rs-border-strong)',
                    boxShadow: 'var(--rs-shadow-pop)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 11,
                    zIndex: 180,
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 650, color: 'var(--rs-ink-1)' }}>{t('archive.reader.typographyHeading')}</span>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={t('archive.reader.resetTypographyAria')}
                      title={t('archive.reader.resetTypographyAria')}
                      onClick={() =>
                        uiStore.setReaderPrefs({
                          fontSize: 16,
                          lineHeight: 1.85,
                          pageWidth: 'standard',
                          fontFamily: 'default',
                          paperTone: 'theme',
                          pagingMode: 'scroll',
                        })
                      }
                      style={{ padding: '2px 6px', fontSize: 11 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label={t('archive.reader.resetTypographyLabel')} size={11} />
                    </button>
                  </div>

                  {/* Font Size & Line Height */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.reader.fontSizeLabel')}</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        aria-label={t('archive.reader.decreaseFontAria')}
                        title={t('archive.reader.decreaseFontAria')}
                        onClick={() => uiStore.setReaderPrefs({ fontSize: Math.max(13, prefs.fontSize - 1) })}
                        style={{ padding: '3px 9px' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="minus" label="A-" size={11.5} />
                      </button>
                      <span className="rs-num" style={{ minWidth: 34, textAlign: 'center', fontWeight: 600 }}>
                        {prefs.fontSize}px
                      </span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        aria-label={t('archive.reader.increaseFontAria')}
                        title={t('archive.reader.increaseFontAria')}
                        onClick={() => uiStore.setReaderPrefs({ fontSize: Math.min(26, prefs.fontSize + 1) })}
                        style={{ padding: '3px 9px' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="A+" size={11.5} />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.reader.lineHeightLabel')}</span>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      {(
                        [
                          [1.55, t('archive.reader.lineHeightCompact')],
                          [1.85, t('archive.reader.lineHeightComfort')],
                          [2.15, t('archive.reader.lineHeightLoose')],
                        ] as const
                      ).map(([lh, lb]) => (
                        <button
                          key={lh}
                          type="button"
                          className="rs-segmented-item"
                          data-active={Math.abs(prefs.lineHeight - lh) < 0.05 ? 'true' : 'false'}
                          aria-label={t('archive.reader.lineHeightOptionAria', { label: lb })}
                          title={t('archive.reader.lineHeightOptionAria', { label: lb })}
                          onClick={() => uiStore.setReaderPrefs({ lineHeight: lh })}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="sliders" label={lb} size={10.5} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Page Width */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.reader.pageWidthLabel')}</span>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      {READER_PAGE_WIDTH_OPTIONS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          className="rs-segmented-item"
                          data-active={prefs.pageWidth === w.id ? 'true' : 'false'}
                          aria-label={t('archive.reader.pageWidthOptionAria', { label: w.label })}
                          title={t('archive.reader.pageWidthOptionAria', { label: w.label })}
                          onClick={() => uiStore.setReaderPrefs({ pageWidth: w.id })}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="columns" label={w.label} size={10.5} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Family */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.reader.fontFamilyLabel')}</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                      {READER_FONT_FAMILY_OPTIONS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className="rs-btn rs-btn-pill"
                          data-active={prefs.fontFamily === f.id ? 'true' : 'false'}
                          aria-label={t('archive.reader.fontFamilyOptionAria', { label: f.label })}
                          title={t('archive.reader.fontFamilyOptionTitle', { label: f.label })}
                          onClick={() => uiStore.setReaderPrefs({ fontFamily: f.id })}
                          style={{ justifyContent: 'center', padding: '4px 8px', fontSize: 11.5 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode === 'text' ? 'text' : 'both'} iconStyle={ui.iconStyle} icon="type" label={f.label} size={11} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Paper Tone */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.reader.paperToneLabel')}</span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                      {READER_PAPER_TONE_OPTIONS.map((tone) => (
                        <button
                          key={tone.id}
                          type="button"
                          aria-label={t('archive.reader.paperToneOptionAria', { label: tone.label })}
                          title={t('archive.reader.paperToneOptionAria', { label: tone.label })}
                          onClick={() => uiStore.setReaderPrefs({ paperTone: tone.id })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                            padding: '5px 7px',
                            borderRadius: 7,
                            border:
                              prefs.paperTone === tone.id
                                ? '1.5px solid var(--rs-accent)'
                                : '1px solid var(--rs-border)',
                            background: prefs.paperTone === tone.id ? 'var(--rs-accent-soft)' : 'transparent',
                            color: 'var(--rs-ink-1)',
                            fontSize: 11,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          {ui.buttonDisplayMode !== 'text' && (
                            <span
                              style={{
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                background: tone.swatch,
                                border: '1px solid rgba(128,128,128,0.35)',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          {ui.buttonDisplayMode !== 'icon' && (
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {tone.label}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Scroll vs Two-Column Paging */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>{t('archive.reader.pagingModeLabel')}</span>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      <button
                        type="button"
                        className="rs-segmented-item"
                        data-active={prefs.pagingMode === 'scroll' ? 'true' : 'false'}
                        aria-label={t('archive.reader.pagingScroll')}
                        title={t('archive.reader.pagingScrollTitle')}
                        onClick={() => uiStore.setReaderPrefs({ pagingMode: 'scroll' })}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowDown" label={t('archive.reader.pagingScroll')} size={11} />
                      </button>
                      <button
                        type="button"
                        className="rs-segmented-item"
                        data-active={prefs.pagingMode === 'columns' ? 'true' : 'false'}
                        aria-label={t('archive.reader.pagingColumns')}
                        title={t('archive.reader.pagingColumnsTitle')}
                        onClick={() => uiStore.setReaderPrefs({ pagingMode: 'columns' })}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="columns" label={t('archive.reader.pagingColumns')} size={11} />
                      </button>
                    </div>
                  </div>

                  {/* Lookup Underline & Vocab Book Behavior Toggles */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingTop: 8,
                      borderTop: '1px solid var(--rs-border)',
                    }}
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>{t('archive.reader.lookupAndVocabHeading')}</span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('archive.reader.autoUnderlineLabel')}</span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={prefs.autoUnderlineOnLookup !== false ? 'true' : 'false'}
                        aria-label={t('archive.reader.autoUnderlineLabel')}
                        title={t('archive.reader.autoUnderlineTitle')}
                        onClick={() =>
                          uiStore.setReaderPrefs({
                            autoUnderlineOnLookup: prefs.autoUnderlineOnLookup === false,
                          })
                        }
                        style={{ padding: '2px 9px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={prefs.autoUnderlineOnLookup !== false ? 'check' : 'close'}
                          label={prefs.autoUnderlineOnLookup !== false ? t('archive.common.enabled') : t('archive.common.disabled')}
                          size={10.5}
                        />
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{t('archive.reader.autoVocabLabel')}</span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-pill"
                        data-active={prefs.autoAddLookupToVocabBook === true ? 'true' : 'false'}
                        aria-label={t('archive.reader.autoVocabAria')}
                        title={t('archive.reader.autoVocabTitle')}
                        onClick={() => {
                          const next = !prefs.autoAddLookupToVocabBook
                          uiStore.setReaderPrefs({ autoAddLookupToVocabBook: next })
                          uiStore.showToast(
                            next ? t('archive.reader.autoVocabEnabledToast') : t('archive.reader.autoVocabDisabledToast'),
                          )
                        }}
                        style={{ padding: '2px 9px', fontSize: 11 }}
                      >
                        <RsBtnLabel
                          mode={ui.buttonDisplayMode}
                          iconStyle={ui.iconStyle}
                          icon={prefs.autoAddLookupToVocabBook === true ? 'check' : 'vocab'}
                          label={prefs.autoAddLookupToVocabBook === true ? t('archive.common.enabled') : t('archive.common.disabled')}
                          size={10.5}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Paragraph-by-Paragraph Inline Bilingual Translation Toggle */}
          {doc && doc.itemType !== 'pdf' && isToolbarItemVisible(ui, 'reader-toolbar', 'bilingual') && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={bilingualActive ? 'true' : 'false'}
              aria-label={t('archive.reader.bilingualAria')}
              onClick={() => {
                const next = !bilingualActive
                setBilingualActive(next)
                if (!next) setBilingualStatus({ loading: false, translatedCount: 0 })
              }}
              title={t('archive.reader.bilingualTitle')}
              style={{ padding: '5px 9px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="bilingual"
                label={
                  bilingualActive
                    ? bilingualStatus.loading
                      ? t('archive.reader.bilingualTranslating')
                      : bilingualStatus.translatedCount > 0
                        ? t('archive.reader.bilingualCountLabel', { count: bilingualStatus.translatedCount })
                        : t('archive.reader.bilingualLabel')
                    : t('archive.reader.bilingualLabel')
                }
                size={12.5}
              />
            </button>
          )}

          {doc && isToolbarItemVisible(ui, 'reader-toolbar', 'listen') && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={loadingTts}
              aria-label={t('archive.reader.listenAria')}
              onClick={() => void handlePlayFullBookAudio()}
              title={t('archive.reader.listenTitle')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="volume"
                label={loadingTts ? t('archive.reader.listenPreparing') : t('archive.reader.listenAria')}
                size={12.5}
              />
            </button>
          )}

          {isToolbarItemVisible(ui, 'reader-toolbar', 'notes') && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              data-rs-keep-selection-toolbar="true"
              aria-label={showSideCards ? t('archive.reader.hideNotesAria') : t('archive.reader.showNotesAria')}
              title={showSideCards ? t('archive.reader.hideNotesTitle') : t('archive.reader.showNotesTitle')}
              onClick={() => setShowSideCards((v) => !v)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="highlights"
                label={
                  showSideCards
                    ? t('archive.reader.hideNotesLabel')
                    : t('archive.reader.showNotesCountLabel', { count: doc?.highlights.length ?? 0 })
                }
                size={12.5}
              />
            </button>
          )}

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="reader-toolbar"
            title={t('archive.reader.readerToolbarCustomizeTitle')}
            compact
            items={TOOLBAR_REGISTRY['reader-toolbar'].items.map((item) => ({
              key: item.key,
              label: getToolbarItemLabel(item, locale),
            }))}
          />
        </div>
        </div>
      </div>

      {/* Attached Essence Note Banner (Bidirectional Deep Links back to Source Book & Visual Canvas) */}
      {doc?.isEssenceDoc && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 'var(--rs-radius-ctrl)',
            background: 'var(--rs-accent-soft)',
            border: '1px solid var(--rs-border)',
            fontSize: 12.5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <SpaceIcon uiStore={uiStore} name="fileText" size={14} />
            <span style={{ fontWeight: 600 }}>
              {t('archive.reader.essenceBannerPrefix')}
              {doc.sourceArchiveTitle ? t('archive.reader.essenceBannerSource', { title: doc.sourceArchiveTitle }) : ''}
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
              {t('archive.reader.essenceBannerHint')}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {doc.sourceArchiveId && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('archive.reader.backToSourceBookAria')}
                title={t('archive.reader.backToSourceBookTitle')}
                onClick={() => uiStore.navigateToReader(doc.sourceArchiveId!)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label={t('archive.reader.backToSourceBookLabel')} size={11.5} />
              </button>
            )}
            {doc.sourceEssenceVisualChartId && (
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={t('archive.reader.switchToBoardAria')}
                title={t('archive.reader.switchToBoardTitle')}
                onClick={() =>
                  uiStore.navigateToVisualCharts({
                    subTab: 'saved',
                    focusChartId: doc.sourceEssenceVisualChartId,
                  })
                }
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="charts" label={t('archive.shelf.actionEssenceBoardLabel')} size={11.5} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-Format Immersive Engine + Obsidian-Parity Margin Notes & Lookups Column */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: showSideCards ? 'minmax(0, 2.45fr) minmax(268px, 1fr)' : '1fr',
          gap: 14,
          flex: 1,
          minHeight: 420,
        }}
      >
        <div
          data-rs-reader-paper="true"
          style={{ display: 'flex', minWidth: 0, minHeight: 0, overflow: 'hidden', position: 'relative' }}
        >
          {!doc ? (
            <div className="rs-card" style={{ flex: 1, color: 'var(--rs-ink-3)' }}>
              {t('archive.reader.loadingContent')}
            </div>
          ) : doc.itemType === 'epub' && doc.archive ? (
            <EpubReaderEngine
              uiStore={uiStore}
              archive={doc.archive}
              notePath={doc.notePath}
              title={doc.title}
              epubSummary={doc.epubSummary}
              highlights={doc.highlights}
              lookupMarks={doc.lookupMarks}
              fontSize={prefs.fontSize}
              typography={prefs}
              bilingualActive={bilingualActive}
              onBilingualStatus={(st) => {
                setBilingualStatus({ loading: st.loading, translatedCount: st.translatedCount })
                if (st.error) uiStore.showToast(st.error)
              }}
              showToc={showToc}
              focusQuote={ui.readerFocusQuote}
              activeSpokenSentence={ui.activeSpokenSentence}
              onReloadDoc={() => loadDoc(doc.archive?.id || doc.notePath)}
              onReloadOverview={onReloadOverview}
              onChapterPlainTextLoaded={(chTitle, txt) => setLiveAuxPlainText({ label: chTitle, text: txt })}
              onInsertReference={handleInsertExcerptToChat}
              onSelectExistingHighlight={handleSelectExistingHighlight}
              onAutoCaptureSelection={handleAutoCaptureSelection}
            />
          ) : doc.itemType === 'pdf' && doc.archive ? (
            <PdfReaderEngine
              uiStore={uiStore}
              archive={doc.archive}
              notePath={doc.notePath}
              title={doc.title}
              highlights={doc.highlights}
              lookupMarks={doc.lookupMarks}
              showToc={showToc}
              focusQuote={ui.readerFocusQuote}
              onReloadDoc={() => loadDoc(doc.archive?.id || doc.notePath)}
              onReloadOverview={onReloadOverview}
              onExtractedBookText={(txt) => setLiveAuxPlainText({ label: t('archive.reader.pdfExcerptLabel'), text: txt })}
              onInsertReference={handleInsertExcerptToChat}
              onSelectExistingHighlight={handleSelectExistingHighlight}
              onAutoCaptureSelection={handleAutoCaptureSelection}
            />
          ) : (
            <MarkdownReaderEngine
              uiStore={uiStore}
              archive={doc.archive}
              notePath={doc.notePath}
              title={doc.title}
              content={doc.content}
              highlights={doc.highlights}
              lookupMarks={doc.lookupMarks}
              fontSize={prefs.fontSize}
              typography={prefs}
              bilingualActive={bilingualActive}
              onBilingualStatus={(st) => {
                setBilingualStatus({ loading: st.loading, translatedCount: st.translatedCount })
                if (st.error) uiStore.showToast(st.error)
              }}
              showToc={showToc}
              focusQuote={ui.readerFocusQuote}
              activeSpokenSentence={ui.activeSpokenSentence}
              onReloadDoc={() => loadDoc(doc.archive?.id || doc.notePath)}
              onReloadOverview={onReloadOverview}
              onInsertReference={handleInsertExcerptToChat}
              onSelectExistingHighlight={handleSelectExistingHighlight}
              onAutoCaptureSelection={handleAutoCaptureSelection}
            />
          )}

          {ui.lookupUndoBanner && (
            <div
              role="status"
              data-rs-keep-selection-toolbar="true"
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 16,
                transform: 'translateX(-50%)',
                zIndex: 160,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '7px 12px',
                borderRadius: 999,
                background: 'rgba(18, 22, 30, 0.92)',
                color: '#fff',
                fontSize: 12,
                boxShadow: '0 8px 24px rgba(0,0,0,0.26)',
                backdropFilter: 'blur(10px)',
                maxWidth: 'calc(100% - 28px)',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {ui.lookupUndoBanner.label}
              </span>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={t('archive.reader.undoDeleteLookupAria')}
                title={t('archive.reader.undoDeleteLookupTitle')}
                style={{ padding: '2px 10px', fontSize: 11.5, borderRadius: 999, flexShrink: 0 }}
                onClick={async () => {
                  const pending = ui.lookupUndoBanner
                  if (!pending) return
                  uiStore.dismissLookupUndoBanner()
                  await rsApi.restoreLookupMarks(pending.records, pending.filePath || doc?.notePath)
                  if (doc) await loadDoc(doc.archive?.id || doc.notePath)
                  uiStore.bumpRefresh()
                  await onReloadOverview()
                  uiStore.showToast(t('archive.sidebar.restoredLookupsToast'))
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="undo"
                  label={t('archive.common.undo')}
                  size={11}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={t('archive.reader.dismissUndoAria')}
                title={t('common.action.close')}
                onClick={() => uiStore.dismissLookupUndoBanner()}
                style={{ padding: 2, color: 'rgba(255,255,255,0.75)' }}
              >
                <RsIcon name="close" mode={ui.iconStyle} size={12} />
              </button>
            </div>
          )}
        </div>

        {showSideCards && doc && (
          <ReaderAnnotationSidebar
            doc={doc}
            isStandaloneMode={overview?.isStandaloneMode !== false}
            uiStore={uiStore}
            focusHighlightTarget={marginFocusTarget}
            onReloadDoc={() => loadDoc(doc.archive?.id || doc.notePath)}
            onReloadOverview={onReloadOverview}
            onInsertToComposer={onInsertToComposer}
          />
        )}
      </div>
    </div>
  )
}
