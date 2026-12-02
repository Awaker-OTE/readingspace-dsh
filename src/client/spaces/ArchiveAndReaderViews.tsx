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
  classifyArchiveSource,
  classifyClipTag,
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

function formatItemBadge(itemType: ArchiveItemType, sourceUrl?: string): string {
  if (sourceUrl?.startsWith('dsh://session/')) return 'DSH 对话'
  if (sourceUrl?.startsWith('weread://')) return '微信读书'
  if (itemType === 'pdf') return 'PDF'
  if (itemType === 'epub') return 'EPUB'
  if (itemType === 'article') return '网页精读'
  return 'MD'
}

const CLIP_TAGS = ['DSH对话', '网页精读', '微信公众号', '小红书'] as const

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
  const reportSyncConnectionError = useCallback((error: unknown) => {
    const outdated = error instanceof Error && /Unknown ReadingSpace API method: "weread\.(syncJob|startSync)"/.test(error.message)
    setSyncConnectionMessage(outdated
      ? 'DSH 宿主尚未加载新版微信读书同步服务。请重启 DSH 后再同步。'
      : '暂时无法读取同步状态，正在重新连接后台。')
  }, [])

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
          uiStore.showToast('微信读书扫码登录成功！正在加载您的云端书架')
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
  }, [qrState?.uid, qrState?.status, loadBookshelf, uiStore, updateLocalSyncStatus])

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
      uiStore.showToast('微信读书授权已保存')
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
      uiStore.showToast('微信读书连接已验证并续期就绪')
      await loadBookshelf(true)
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : '检测现有登录失败')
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
    uiStore.showToast('已退出微信读书登录并清除本地会话凭据（已同步书籍与卡片完整保留）')
  }

  const handleResolvePendingDeletes = async (action: 'delete' | 'tag' | 'dismiss') => {
    setResolvingDeletes(true)
    try {
      const res = await rsApi.wereadResolveRemoteDeletes(action)
      setSyncStatus(res.sync)
      if (action === 'delete') {
        uiStore.showToast(
          res.taggedCount > 0
            ? `已同步删除 ${res.removedCount} 条卡片，另 ${res.taggedCount} 条含本地加工的卡片已保留并标 #远端已删`
            : `已从本地同步删除 ${res.removedCount} 条远端已删卡片`,
        )
        await onImportedRef.current()
      } else if (action === 'tag') {
        uiStore.showToast(`已保留 ${res.taggedCount} 条卡片并打上 #远端已删 标签`)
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
        uiStore.showToast(error instanceof Error ? error.message : '启动微信读书同步失败')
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
      {syncStatus.pauseReason}{retryTime && ` 可在本地时间 ${retryTime} 后重新检测。`}
    </p>
  )

  const jobRunning = job?.state === 'running' || job?.state === 'stopping'
  const syncProgress = (
    <div className="rs-we-read-result" aria-label="微信读书同步状态">
      <div role="status">
        {jobRunning && job ? (
          <>
            <strong>{job.state === 'stopping' ? '正在停止' : job.mode === 'full' ? '覆盖重拉中' : '增量同步中'}</strong>
            {job.total === undefined ? <div>正在核对微信读书书架</div> : (
              <div>
                已处理 {job.processed} / {job.total} 本
                {job.total > 0 && <progress aria-label="微信读书同步进度" value={job.processed} max={job.total} style={{ width: '100%', display: 'block' }} />}
              </div>
            )}
            {job.currentTitle && <div>正在处理《{job.currentTitle}》</div>}
          </>
        ) : syncing ? <div>{launching ? '正在启动微信读书同步' : '微信读书后台操作进行中'}</div> : job ? (
          <>
            <strong>{job.state === 'completed' ? job.failures.length ? '部分同步完成' : '同步完成'
              : job.state === 'stopped' ? '已停止同步' : job.state === 'paused' ? '同步已暂停'
                : job.state === 'interrupted' ? '同步已中断' : '同步未完成'}</strong>
            <div>
              {job.state === 'interrupted' && !job.finishedAt ? '最后进度' : '最近一次同步'} {new Date(job.finishedAt ?? job.updatedAt).toLocaleString('zh-CN')}
              {' · '}{job.mode === 'full' ? '覆盖重拉' : '增量同步'}
            </div>
          </>
        ) : <strong>尚未同步</strong>}
        {job && job.total !== undefined && (
          <div>已完成 {job.updated} / {job.total} 本 · 新增摘录 {job.highlights} 条{job.skipped > 0 && ' · 跳过 ' + job.skipped + ' 本'}</div>
        )}
        {job && job.failures.length > 0 && (
          <details>
            <summary>{job.failures.length} 本失败</summary>
            <ul style={{ paddingInlineStart: 18 }}>
              {job.failures.map((failure) => <li key={failure.bookId}>《{failure.title}》 · {failure.message}</li>)}
            </ul>
          </details>
        )}
        {!syncing && job?.message && <div>{job.message}</div>}
        {syncConnectionMessage && <div>{syncConnectionMessage}</div>}
      </div>
      {job && jobRunning && (
        <button type="button" className="rs-btn rs-btn-secondary" aria-label="停止同步" title="停止当前同步批次"
          disabled={job.state === 'stopping'} onClick={async () => {
            setJobStatus({ busy: true, job: { ...job, state: 'stopping' } })
            try {
              setJobStatus(await rsApi.wereadCancelSync(job.id))
            } catch (error) {
              uiStore.showToast(error instanceof Error ? error.message : String(error))
            }
          }}>
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="stop" label="停止同步" />
        </button>
      )}
      {!syncing && job?.canResume && (
        <button type="button" className="rs-btn rs-btn-secondary" aria-label="继续同步剩余书目" title="继续同步剩余书目"
          disabled={!canStartSync} onClick={() => void startSync(job.mode, undefined, { resumeJobId: job.id })}>
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="play" label="继续同步剩余书目" />
        </button>
      )}
    </div>
  )

  if (!canWriteInDsh) {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '10px 0' }}>
        当前处于外部 Obsidian 库只读挂载模式；请先切回 DSH 独立空间后再使用微信读书扫码同步。
      </div>
    )
  }

  if (!session?.loggedIn) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pauseNote}
        {syncProgress}
        {syncStatus?.canRecheckAuthorization && (
          <button type="button" className="rs-btn rs-btn-secondary" style={{ alignSelf: 'flex-start' }}
            aria-label="检查现有微信读书登录" title="检查现有微信读书登录"
            disabled={checkingAuthorization || loadingQr || Boolean(retryTime)} onClick={() => void handleRecheckAuthorization()}>
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh"
              label={checkingAuthorization ? '正在检查…' : '检查现有登录'} />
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
              <img src={qrState.qrSvgDataUrl} alt="微信读书登录二维码" style={{ width: '100%', height: '100%', display: 'block' }} />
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
                  <span>二维码已过期</span>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label="刷新微信读书二维码"
                    title="刷新二维码"
                    onClick={() => void handleStartQr()}
                    style={{ fontSize: 11.5, padding: '4px 10px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label="刷新二维码" size={11.5} />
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
              点击右侧按钮获取实时扫码二维码
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: '1 1 240px', minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>使用手机微信扫码同步个人书架笔记</div>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>
              {qrState?.message ||
                '支持 Windows / macOS 桌面端与 Web 端统一扫码登录。仅读取您本人的微信读书划线、涂鸦模式手写图与个人想法并增量同步至 DSH 独立库，可随时一键退出清除会话。'}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={loadingQr}
                aria-label={qrState ? '刷新登录二维码' : '获取微信扫码二维码'}
                title="生成微信读书官方网页授权二维码"
                onClick={() => void handleStartQr()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="qrcode"
                  label={loadingQr ? '正在获取二维码…' : qrState ? '刷新二维码' : '获取微信扫码二维码'}
                  size={12.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="使用浏览器 Cookie 授权"
                title="备用方式：若企业网络限制二维码接口，可粘贴 weread.qq.com 登录 Cookie"
                onClick={() => setCookieFallbackOpen((v) => !v)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="link"
                  label={cookieFallbackOpen ? '收起 Cookie 授权' : 'Cookie 备用授权'}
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
              placeholder="粘贴浏览器已登录 weread.qq.com 的 Cookie（含 wr_vid=...; wr_skey=...）"
              style={{ flex: 1, minWidth: 240 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={!cookieInput.trim()}
              aria-label="验证并保存 Cookie"
              title="验证并保存微信读书登录态"
              onClick={() => void handleSaveManualCookie()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="验证登录" size={12} />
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
            {syncStatus?.pauseReason ? '微信读书连接暂停：' : '已连接微信读书：'}
            <strong>{session.userName || '已授权账号'}</strong>
            {session.vid ? `（VID ${session.vid} · ${books.length} 本书籍）` : `（${books.length} 本书籍）`}
          </span>
          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
            近 10 分钟手动请求 {syncStatus?.recentManualCount10m ?? 0} 次
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            disabled={checkingAuthorization || syncing || Boolean(retryTime)}
            aria-label="检测并续期微信读书连接"
            title="验证当前登录态并按需单飞刷新会话 Cookie"
            onClick={() => void handleRecheckAuthorization(Boolean(syncStatus?.pauseReason))}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="check"
              label={
                checkingAuthorization
                  ? '检测中…'
                  : syncStatus?.pauseReason
                    ? '立即尝试恢复同步'
                    : '检测续期'
              }
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            disabled={loadingBooks || syncing}
            aria-label="刷新云端书架"
            title="实时拉取最新微信读书笔记书架列表"
            onClick={() => void loadBookshelf(true)}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="refresh"
              label={loadingBooks ? '刷新中…' : '刷新书架'}
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label="跳转生态连接器设置"
            title="前往设置与连接的生态连接器管理微信读书账号与策略"
            onClick={() => uiStore.navigateToSettings('connectors', { focusSection: 'weread' })}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="settings"
              label="连接器设置"
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            disabled={syncing}
            aria-label="扫码换绑微信读书账号"
            title="展开二维码重新扫码或切换绑定其他微信读书账号"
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
              label={rebindQrOpen ? '收起换绑码' : '扫码换绑'}
              size={11.5}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            disabled={syncing}
            aria-label="退出微信读书登录"
            title="退出登录并清除本地保存的微信读书 Cookie（保留本地已同步书籍与卡片）"
            onClick={() => void handleLogout()}
            style={{ color: 'var(--rs-danger)' }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="logOut" label="退出账号" size={11.5} />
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
              alt="微信读书换绑二维码"
              style={{ width: 112, height: 112, borderRadius: 8, border: '1px solid var(--rs-border)', background: '#fff' }}
            />
          ) : (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)' }}>正在生成扫码二维码…</div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>手机微信扫码续期或换绑账号</div>
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
              {qrState?.message || '扫描左侧二维码并在手机微信确认，即可无缝更新本地登录凭据。'}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={loadingQr}
                aria-label="刷新二维码"
                title="重新生成登录二维码"
                onClick={() => void handleStartQr()}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label="刷新二维码" size={11.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="收起扫码换绑面板"
                title="收起面板"
                onClick={() => setRebindQrOpen(false)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
              </button>
            </div>
          </div>
        </div>
      )}

      {totalPendingDeletes > 0 && (
        <div
          role="region"
          aria-label="微信读书远端删除处理确认"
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
            检测到微信读书远端已删除 {totalPendingDeletes} 条划线/涂鸦（涉及
            {pendingDeleteGroups.slice(0, 2).map((g) => `《${g.bookTitle}》`).join('、')}
            {pendingDeleteGroups.length > 2 ? ` 等 ${pendingDeleteGroups.length} 本` : ''}
            ），请选择本地处理方式：
          </div>
          {totalProtectedPending > 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>
              注：其中 {totalProtectedPending} 条含有本地手写批注、自定义标签或导图关联，即使选择同步删除也会自动保护保留并标上 #远端已删。
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-danger-outline"
              disabled={resolvingDeletes}
              aria-label={`同步从本地删除 (${totalPendingDeletes})`}
              title="清理无本地二次加工的远端已删卡片"
              onClick={() => void handleResolvePendingDeletes('delete')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="trash"
                label={`同步从本地删除 (${totalPendingDeletes})`}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={resolvingDeletes}
              aria-label="保留并标 #远端已删"
              title="保留本地卡片并自动添加 #远端已删 标签"
              onClick={() => void handleResolvePendingDeletes('tag')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="tag"
                label="保留并标 #远端已删"
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              disabled={resolvingDeletes}
              aria-label="暂不处理"
              title="暂时收起本次询问提示"
              onClick={() => void handleResolvePendingDeletes('dismiss')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label="稍后处理" size={11.5} />
            </button>
          </div>
        </div>
      )}

      <details className="rs-we-read-result">
        <summary aria-label="同步策略与标签">
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="settings" label="同步策略与标签" />
        </summary>
      <div className="rs-controls-compact" style={{ display: 'grid', gap: 7, padding: 8, border: '1px solid var(--rs-border)', borderRadius: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            定时增量同步
            <select className="rs-input" value={syncStatus?.schedule ?? 'off'} disabled={!syncStatus || syncing}
              onChange={(event) => void saveSyncSettings({ schedule: event.target.value as WeReadSyncOptions['schedule'] })}>
              <option value="off">关闭</option>
              <option value="startup">启动时同步一次</option>
              <option value="6h">每 6 小时</option>
              <option value="12h">每 12 小时</option>
              <option value="daily">每天一次</option>
            </select>
            {syncStatus?.nextRunAt && <small>下次 {new Date(syncStatus.nextRunAt).toLocaleString('zh-CN')}</small>}
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            远端删除策略
            <select
              className="rs-input"
              aria-label="微信读书远端删除处理策略"
              value={syncStatus?.remoteDeletePolicy ?? 'ask'}
              disabled={!syncStatus || syncing}
              onChange={(event) =>
                void saveSyncSettings({ remoteDeletePolicy: event.target.value as WeReadRemoteDeletePolicy })
              }
            >
              <option value="ask">每次询问确认（默认）</option>
              <option value="tag">保留卡片并标 #远端已删</option>
              <option value="delete">自动同步删除（保护含本地加工卡片）</option>
            </select>
          </label>
        </div>
        <label>
          <input type="checkbox" checked={Boolean(syncStatus?.includeShelf)} disabled={!syncStatus || loadingBooks || syncing}
            onChange={(event) => void saveSyncSettings({ includeShelf: event.target.checked })} /> 包含书架中暂无划线的书籍
        </label>
        <label>
          <input type="checkbox" checked={Boolean(syncStatus?.includeDailyReading)} disabled={!syncStatus || syncing}
            onChange={(event) => void saveSyncSettings({ includeDailyReading: event.target.checked })} /> 将按日阅读时长计入热力图与每日目标
        </label>
        {syncStatus?.includeDailyReading && !syncStatus.dailyReadingAvailable && (
          <small>当前尚未取得按日数据。总时长仍显示在对应书籍卡片上。</small>
        )}
      </div>
      </details>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select className="rs-input" aria-label="微信读书书目类型" value={bookKind}
          onChange={(event) => setBookKind(event.target.value as typeof bookKind)}>
          <option value="all">全部书目</option>
          <option value="book">电子书</option>
          <option value="article">微信公众号</option>
        </select>
        <label><input type="checkbox" checked={onlyUpdates} onChange={(event) => setOnlyUpdates(event.target.checked)} /> 仅看有更新</label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="rs-input"
            value={bookFilter}
            onChange={(e) => setBookFilter(e.target.value)}
            placeholder="搜索微信读书书架书名或作者…"
            style={{ width: 220 }}
          />
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label="全选当前列表书籍"
            title="全选当前筛选出的书籍"
            disabled={syncing}
            onClick={() => setSelectedBookIds(filteredBooks.map((b) => b.bookId))}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="全选" size={11.5} />
          </button>
          {selectedBookIds.length > 0 && (
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="清空已选书籍"
              title="清空选择"
              disabled={syncing}
              onClick={() => setSelectedBookIds([])}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清空" size={11.5} />
            </button>
          )}
        </div>

        <div role="group" aria-label="微信读书同步操作" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginInlineStart: 'auto' }}>
          <button type="button" className="rs-btn rs-btn-primary" aria-label="增量同步"
            title={selectedBookIds.length ? `实时拉取并同步所选 ${selectedBookIds.length} 本书的新增与删改` : '同步整个微信读书书架的新增与变更'}
            disabled={!canStartSync} onClick={() => void startSync('incremental', selectedBookIds.length ? selectedBookIds : undefined)}>
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh"
              label={selectedBookIds.length ? `增量同步所选 (${selectedBookIds.length})` : '增量同步全部'} />
          </button>
          <button type="button" className="rs-btn rs-btn-secondary" aria-label="覆盖重拉"
            title={selectedBookIds.length ? `重新完整拉取所选 ${selectedBookIds.length} 本书` : '重新同步微信读书可访问的全部书籍'}
            disabled={!canStartSync}
            aria-expanded={pendingGuardConfirm?.mode === 'full'} onClick={() => {
              setRestoreDismissed(false)
              void startSync('full', selectedBookIds.length ? selectedBookIds : undefined, { preview: true })
            }}>
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download"
              label={selectedBookIds.length ? `覆盖重拉所选 (${selectedBookIds.length})` : '覆盖重拉全部'} />
          </button>
        </div>

      </div>

      {pauseNote}
      {pendingGuardConfirm && !jobStatus?.busy ? (
        <div className="rs-we-read-result" role="region" aria-label={pendingGuardConfirm.mode === 'full' ? '确认覆盖重拉' : '确认增量同步'}>
          {pendingGuardConfirm.mode === 'full' && (
            <>
              <p style={{ margin: '0 0 6px' }}>
                {pendingGuardConfirm.bookIds?.length ? '覆盖重拉所选 ' + pendingGuardConfirm.bookIds.length + ' 本书目。' : '覆盖重拉整个微信读书书架。'}
                本地手写正文与已修订批注会保留。
              </p>
              <label>
                <input type="checkbox" checked={restoreDismissed} onChange={(event) => setRestoreDismissed(event.target.checked)} />
                {' '}同时恢复本地曾手动删除的远端划线、涂鸦与想法
              </label>
            </>
          )}
          {pendingGuardConfirm.warning.triggered && <p role="status">{pendingGuardConfirm.warning.reason}</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            <button type="button" className="rs-btn rs-btn-primary"
              aria-label={pendingGuardConfirm.mode === 'full' ? '确认覆盖重拉' : '确认增量同步'}
              title={pendingGuardConfirm.mode === 'full' ? '确认覆盖重拉' : '确认增量同步'} disabled={!canStartSync}
              onClick={() => void startSync(pendingGuardConfirm.mode, pendingGuardConfirm.bookIds, {
                forceBypassGuard: true, restoreDismissed: pendingGuardConfirm.mode === 'full' && restoreDismissed,
              })}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check"
                label={pendingGuardConfirm.mode === 'full' ? '确认重拉' : '继续增量同步'} />
            </button>
            {pendingGuardConfirm.mode === 'full' && (
              <button type="button" className="rs-btn rs-btn-secondary" aria-label="改用增量同步" title="改用增量同步"
                onClick={() => { setPendingGuardConfirm(null); void startSync('incremental', pendingGuardConfirm.bookIds) }}>
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="refresh" label="改用增量同步" />
              </button>
            )}
            <button type="button" className="rs-btn rs-btn-secondary" aria-label="取消同步确认" title="取消同步确认"
              onClick={() => setPendingGuardConfirm(null)}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" />
            </button>
          </div>
        </div>
      ) : syncProgress}

      {loadingBooks ? (
        <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>正在加载微信读书笔记书架…</div>
      ) : filteredBooks.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'var(--rs-ink-3)', padding: '14px 0' }}>未找到匹配的微信读书笔记书目。</div>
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
                    aria-label={`选择《${b.title}》`}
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
                      {b.author ? `${b.author} · ` : ''}{b.kind === 'article' ? '公众号 · ' : ''}划线 {b.bookmarkCount} · 想法 {b.reviewCount}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--rs-accent)' }}>
                      {b.syncStatus === 'new' ? '新增' : b.syncStatus === 'current' ? '已最新' : '有更新'}
                      {b.progress !== undefined && ` · ${b.progress}%`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={`预览《${b.title}》笔记`}
                  disabled={syncing || previewingBookId !== null}
                  title="预览本书章节、划线与想法明细"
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
                    label={previewingBookId === b.bookId ? '读取…' : '预览'}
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
              预览《<strong>{bookPreview.title}</strong>》：共 {bookPreview.chapterCount} 章 · {bookPreview.bookmarkCount} 条划线
              {bookPreview.doodleCount ? ` · ${bookPreview.doodleCount} 幅涂鸦` : ''} · {bookPreview.reviewCount} 条想法
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭书籍预览"
              title="关闭预览"
              onClick={() => setBookPreview(null)}
              style={{ padding: '3px 5px', fontSize: 11 }}
            >
              <RsIcon name="close" mode={ui.iconStyle} size={12} />
            </button>
          </div>
          {bookPreview.entries.slice(0, 3).map((e, idx) => (
            <div key={idx} style={{ color: 'var(--rs-ink-2)', paddingLeft: 8, borderLeft: '2px solid var(--rs-accent)', lineHeight: 1.5 }}>
              {e.pencilImageUrl ? '[涂鸦笔记] ' : ''}
              {e.chapter ? `【${e.chapter}】` : ''}{e.quote.slice(0, 120)}{e.quote.length > 120 ? '…' : ''}
              {e.thought ? ` （想法：${e.thought.slice(0, 60)}）` : ''}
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

function formatStatusLabel(status: ReadingStatus): string {
  return status === 'finished' ? '已读完' : status === 'reading' ? '在读' : '待读'
}

function getArchiveProgress(arc: ArchiveItem): number {
  return arc.localStatusOverride ? arc.progress : (arc.wereadMeta?.progress ?? arc.progress)
}

function getRecentReadTs(arc: ArchiveItem): number {
  return Math.max(arc.lastReadAt ?? 0, arc.wereadMeta?.lastReadAt ?? 0)
}

function formatReadingDurationText(arc: ArchiveItem): string {
  const sec = arc.wereadMeta?.readingSeconds
  if (!sec || sec <= 0) return ''
  const hours = Math.floor(sec / 3600)
  const mins = Math.max(1, Math.floor((sec % 3600) / 60))
  return hours > 0 ? `${hours}小时${sec % 3600 >= 60 ? `${mins}分` : ''}` : `${mins}分钟`
}

function formatFreshnessBadge(archive: ArchiveItem): { label: string; tone: 'hot' | 'warm' | 'cool' } {
  const ts = getRecentReadTs(archive)
  const readingEvidence = archive.lastLocation || (archive.wereadMeta?.progress ?? 0) > 0 ||
    (archive.wereadMeta?.readingSeconds ?? 0) > 0 || archive.wereadMeta?.finishedAt
  if (!ts || !Number.isFinite(ts)) return { label: readingEvidence ? '阅读时间未知' : '未读', tone: 'cool' }
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  if (ts >= day.getTime()) return { label: '今日阅读', tone: 'hot' }
  day.setDate(day.getDate() - 2)
  if (ts >= day.getTime()) return { label: '近3天', tone: 'hot' }
  day.setDate(day.getDate() - 4)
  if (ts >= day.getTime()) return { label: '近7天', tone: 'warm' }
  return { label: new Date(ts).toLocaleDateString('zh-CN'), tone: 'cool' }
}

function isAutoGeneratedWeReadSummary(summary?: string): boolean {
  if (!summary) return true
  const s = summary.trim()
  return (
    s.startsWith('来源：微信读书') ||
    s.startsWith('微信读书同步') ||
    /^共\s*\d+\s*条划线/.test(s)
  )
}

export function ArchiveSpaceView({ overview, uiStore, onReloadOverview }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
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
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [shelf])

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
          cmp = a.title.localeCompare(b.title, 'zh-CN')
          break
        case 'lastRead':
        default:
          cmp = getRecentReadTs(a) - getRecentReadTs(b)
          break
      }
      if (cmp !== 0) return cmp * dir
      return a.title.localeCompare(b.title, 'zh-CN')
    })
  }, [filteredArchives, metricsByArchiveId, ui.archiveSortBy, ui.archiveSortOrder])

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
      uiStore.showToast(
        getArchiveSource(arc) === 'weread'
          ? `已将《${arc.title}》本地状态设为「${formatStatusLabel(nextStatus)}」（已开启本地保护，不受后续同步覆盖）`
          : `已将《${arc.title}》设为「${formatStatusLabel(nextStatus)}」`,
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
      uiStore.showToast(`已恢复《${arc.title}》为微信读书远端阅读状态与进度`)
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
      uiStore.showToast(updatedCount ? `已更新 ${updatedCount} 篇文献的标签` : '标签已保存')
    } catch (error) {
      uiStore.showToast(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const renderTagEditor = (ids: string[]) => (
    <form onSubmit={(event) => {
      event.preventDefault()
      void updateTags(ids, { add: parseArchiveTags(tagDraft) })
    }} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, flexBasis: '100%' }}>
      <input className="rs-input" aria-label="文献标签" placeholder="输入 #标签，以空格分隔"
        value={tagDraft} onChange={(event) => setTagDraft(event.target.value)} style={{ minWidth: 0, flex: 1 }} />
      <button type="submit" className="rs-btn rs-btn-primary" disabled={busy || !parseArchiveTags(tagDraft).length}
        aria-label="保存文献标签" title="保存文献标签">
        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="添加" />
      </button>
    </form>
  )

  const importTagInput = (
    <input className="rs-input" aria-label="导入标签" placeholder="可选 #标签，以空格分隔"
      value={importTags} onChange={(event) => setImportTags(event.target.value)} />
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
      uiStore.showToast('已从独立藏书文献移除')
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
      const label = status === 'finished' ? '已读' : status === 'reading' ? '在读' : '待读'
      uiStore.showToast(`已将 ${res.updatedCount} 篇文献批量设为「${label}」`)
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
      uiStore.showToast(`已从独立藏书文献批量移除 ${res.removedCount} 篇文献`)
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
      uiStore.showToast(`已抓取网页正文入库：《${archive.title}》`)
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
        `已导入微信读书《${result.archive.title}》：共 ${result.importedHighlights} 条划线${
          result.thoughtCount ? `、${result.thoughtCount} 条想法` : ''
        }`,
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
      uiStore.showToast(`已添加至书架：《${archive.title}》`)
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
        uiStore.showToast('检测到微信读书笔记格式，已自动解析预览')
        return
      }
      const { archive } = result
      if (!archive) return
      setImportTags('')
      setModalMode('none')
      uiStore.showToast(`已导入《${archive.title}》`)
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
        <div className="rs-archive-controls" aria-label="藏书文献主工具栏">
          <input
              type="search"
              className="rs-input"
              aria-label="搜索藏书文献"
              value={query}
              onChange={(e) => changeShelfFilter(() => setQuery(e.target.value))}
              placeholder="筛选书名、作者或标签…"
              style={{ width: 196 }}
            />
        <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
              <select
                className="rs-input"
                aria-label="藏书文献排序方式"
                value={ui.archiveSortBy}
                onChange={(e) => uiStore.setArchiveSortPrefs(e.target.value as ArchiveSortBy, ui.archiveSortOrder)}
              >
                <option value="lastRead">排序：最近阅读（保鲜度）</option>
                <option value="createdAt">排序：新入库时间</option>
                <option value="progress">排序：阅读进度</option>
                <option value="noteCount">排序：笔记与卡片数</option>
                <option value="readingTime">排序：累计阅读时长</option>
                <option value="title">排序：书名拼音</option>
              </select>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={ui.archiveSortOrder === 'asc' ? '当前升序，点击切为降序' : '当前降序，点击切为升序'}
                title={ui.archiveSortOrder === 'asc' ? '升序排列（点击切换降序）' : '降序排列（点击切换升序）'}
                onClick={() =>
                  uiStore.setArchiveSortPrefs(ui.archiveSortBy, ui.archiveSortOrder === 'asc' ? 'desc' : 'asc')
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={ui.archiveSortOrder === 'asc' ? 'arrowUp' : 'arrowDown'}
                  label={ui.archiveSortOrder === 'asc' ? '升序' : '降序'}
                  size={11.5}
                />
              </button>
            </div>

            <div className="rs-segmented" role="group" aria-label="藏书视图模式">
              {(
                [
                  ['card', 'layoutGrid', '卡片'],
                  ['list', 'toc', '列表'],
                ] as Array<[ArchiveViewMode, RsIconName, string]>
              ).map(([vMode, ic, lb]) => (
                <button
                  key={vMode}
                  type="button"
                  className="rs-segmented-item"
                  data-active={ui.archiveViewMode === vMode ? 'true' : 'false'}
                  aria-label={`${lb}视图`}
                  title={`切换为${lb}视图（自动同步设置）`}
                  onClick={() => uiStore.setArchiveViewMode(vMode)}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                </button>
              ))}
            </div>

            {ui.archiveViewMode === 'card' && (
              <div className="rs-segmented" role="group" aria-label="藏书卡片版式">
                {(
                  [
                    ['gallery', 'layout', '画廊'],
                    ['classic', 'gauge', '经典'],
                  ] as Array<[ArchiveCardStyle, RsIconName, string]>
                ).map(([cStyle, ic, lb]) => (
                  <button
                    key={cStyle}
                    type="button"
                    className="rs-segmented-item"
                    data-active={ui.archiveCardStyle === cStyle ? 'true' : 'false'}
                    aria-label={`${lb}卡片版式`}
                    title={cStyle === 'classic' ? '经典纵向进度柱卡片（致敬原版 Obsidian ReadingSpace）' : '现代左封右文画廊卡片'}
                    onClick={() => uiStore.setArchiveCardStyle(cStyle)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <details className="rs-advanced-filters">
            <summary className="rs-btn rs-btn-primary" aria-label="导入与新建" title="导入与新建文献">
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="导入与新建" />
            </summary>
            <div className="rs-archive-controls" style={{ marginTop: 6 }}>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="网址抓取精读"
            title="粘贴网页、微信公众号或小红书分享链接提取正文入库"
            onClick={() => setModalMode(modalMode === 'url' ? 'none' : 'url')}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="globe" label="网址抓取精读" size={13.5} />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="微信读书导入"
            onClick={() => setModalMode(modalMode === 'weread' ? 'none' : 'weread')}
            title="一键解析导入微信读书 App / 网页版复制的划线与个人想法笔记"
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="weread" label="微信读书导入" size={13.5} />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="新建书稿"
            title="新建 Markdown 阅读书稿或粘贴长文"
            onClick={() => setModalMode(modalMode === 'create' ? 'none' : 'create')}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="新建书稿" size={13.5} />
          </button>
          <button type="button" className="rs-btn rs-btn-secondary"
            aria-label="导入 PDF / EPUB / MD" title="导入本地 PDF / EPUB / Markdown / TXT 文件"
            onClick={() => setModalMode(modalMode === 'file' ? 'none' : 'file')}>
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="folder" label="导入 PDF / EPUB / MD" />
          </button>
            </div>
          </details>
          <button
            type="button"
            className={batchMode ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            aria-label={batchMode ? '退出批量管理' : '批量管理文献'}
            title="多选文献批量更改阅读状态或批量移除独立库文献"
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
              label={batchMode ? '退出批量' : '批量管理'}
              size={13.5}
            />
          </button>
        </div>
      )}
      <div className="rs-archive-controls" aria-label="藏书文献筛选">
          {activeSource !== 'mind' && (
            <div className="rs-segmented">
              {(
                [
                  ['all', 'archive', '全部'],
                  ['reading', resolveReadingStatusVisual('reading', ui.readingStatusStyles).icon, '在读'],
                  ['unread', resolveReadingStatusVisual('unread', ui.readingStatusStyles).icon, '待读'],
                  ['finished', resolveReadingStatusVisual('finished', ui.readingStatusStyles).icon, '已读'],
                ] as Array<[ReadingStatus | 'all', RsIconName, string]>
              ).map(([st, ic, label]) => (
                <button
                  key={st}
                  type="button"
                  className="rs-segmented-item"
                  data-active={statusFilter === st ? 'true' : 'false'}
                  aria-label={`阅读状态：${label}`}
                  title={`筛选状态：${label}`}
                  onClick={() => changeShelfFilter(() => setStatusFilter(st))}
                >
                  <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={ic} label={label} size={11.5} />
                </button>
              ))}
            </div>
          )}

          <div className="rs-segmented" role="group" aria-label="藏书文献分类" style={{ flexWrap: 'wrap' }}>
            {([
              ['all', 'archive', '藏书文献'],
              ['weread', 'weread', `微信读书 (${weReadCount})`],
              ['local', 'folder', '本地导入'],
              ['clip', 'clip', '剪藏文献'],
              ['mind', 'mind', `思维导图 (${mindMaps.length})`],
            ] as const).filter(([source]) => source !== 'weread' || weReadCount > 0).map(([source, icon, label]) => (
              <button key={source} type="button" className="rs-segmented-item"
                data-active={activeSource === source ? 'true' : 'false'} aria-pressed={activeSource === source}
                onClick={() => changeShelfFilter(() => {
                  setSourceFilter(source)
                  setSourceDetail('all')
                  setTagFilter('')
                  if (source === 'mind') {
                    setBatchMode(false)
                    setModalMode('none')
                  }
                })}>
                <RsBtnLabel mode={namedMode} iconStyle={ui.iconStyle} icon={icon} label={label} />
              </button>
            ))}
          </div>
        {activeSource !== 'mind' && (() => {
          const sourceDetailOptions: Array<[string, string]> =
            activeSource === 'weread'
              ? [['all', '全部'], ['book', '电子书'], ['article', '微信公众号']]
              : activeSource === 'local'
                ? [['all', '全格式'], ['pdf', 'PDF'], ['epub', 'EPUB'], ['markdown', 'Markdown']]
                : activeSource === 'clip'
                  ? [['all', '全部剪藏'], ...CLIP_TAGS.map((tag): [string, string] => [tag, tag])]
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
              label: featureFilter === 'doodle' ? '含涂鸦' : '已建导图',
              onClear: () => changeShelfFilter(() => setFeatureFilter('all')),
            })
          }
          if (categoryFilter !== 'all') {
            activeAdvChips.push({
              key: 'category',
              label: `分类：${categoryFilter}`,
              onClear: () => changeShelfFilter(() => setCategoryFilter('all')),
            })
          }
          return (
          <>
            <details className="rs-advanced-filters">
              <summary className="rs-btn rs-btn-secondary" aria-label="藏书高级筛选" title="来源、分类与特征筛选">
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="layout"
                  label={activeAdvChips.length > 0 ? `筛选（${activeAdvChips.length}）` : '筛选'} />
              </summary>
      {activeSource !== 'all' && (
        <div role="group" aria-label="文献格式与来源筛选" className="rs-controls-compact"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {sourceDetailOptions.map(([value, label]) => (
            <button key={value} type="button" className="rs-btn rs-btn-pill"
              data-active={sourceDetail === value} aria-pressed={sourceDetail === value} aria-label={label} title={label}
              onClick={() => changeShelfFilter(() => {
                setSourceDetail(value)
                setTagFilter('')
              })}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="fileText" label={label} />
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div role="group" aria-label="文献特征筛选" className="rs-controls-compact" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {(
            [
              ['all', 'layout', '全部特征'],
              ['doodle', 'crop', '含涂鸦'],
              ['mind', 'mind', '已建导图'],
            ] as Array<['all' | 'doodle' | 'mind', RsIconName, string]>
          ).map(([fKey, ic, lb]) => (
            <button
              key={fKey}
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={featureFilter === fKey ? 'true' : 'false'}
              aria-pressed={featureFilter === fKey}
              aria-label={`特征筛选：${lb}`}
              title={`特征筛选：${lb}`}
              onClick={() => changeShelfFilter(() => setFeatureFilter(fKey))}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={ic} label={lb} size={11.5} />
            </button>
          ))}

          {availableCategories.length > 0 && (
            <select
              className="rs-input"
              aria-label="按书籍分类筛选"
              value={categoryFilter}
              onChange={(e) => changeShelfFilter(() => setCategoryFilter(e.target.value))}
              style={{ fontSize: 11.5, padding: '4px 8px' }}
            >
              <option value="all">全部分类 ({availableCategories.length})</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  分类：{cat}
                </option>
              ))}
            </select>
          )}
        </div>

      </div>
            </details>
            {activeAdvChips.map((chip) => (
              <span key={chip.key} className="rs-tag-active">
                <span title={`当前筛选 ${chip.label}`}>{chip.label}</span>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label={`清除筛选 ${chip.label}`}
                  title={`清除筛选 ${chip.label}`}
                  onClick={chip.onClear}
                >
                  <RsIcon mode={ui.iconStyle} name="close" size={12} />
                </button>
              </span>
            ))}
            <TagFilterSection ui={ui} name="藏书标签筛选" tags={tags} activeTag={activeTag}
        onChange={(tag) => changeShelfFilter(() => setTagFilter(tag))} />
            <span style={{ whiteSpace: 'nowrap', fontSize: 11.5, color: 'var(--rs-ink-3)' }}>共 {archives.length} 篇文献</span>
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
          <label htmlFor="rs-archive-file">导入本地文献</label>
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
              已选 {selectedArchiveIds.length} / {archives.length} 篇文献
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="全选当前列表"
              title="全选当前筛选出的全部文献"
              onClick={() => setSelectedArchiveIds(archives.map((a) => a.id))}
              style={{ padding: '3px 8px', fontSize: 11.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="checkSquare" label="全选" size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label="反选当前列表"
              title="反选当前列表"
              onClick={() =>
                setSelectedArchiveIds((prev) =>
                  archives.filter((a) => !prev.includes(a.id)).map((a) => a.id),
                )
              }
              style={{ padding: '3px 8px', fontSize: 11.5 }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="swap" label="反选" size={11.5} />
            </button>
            {selectedArchiveIds.length > 0 && (
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label="清空选择"
                title="清空已选文献"
                onClick={() => {
                  setSelectedArchiveIds([])
                  setConfirmBatchDelete(false)
                }}
                style={{ padding: '3px 8px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="清空选择" size={11.5} />
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="rs-btn rs-btn-pill"
              aria-label="批量加标签" title="给所选文献批量加标签"
              disabled={!canDeleteInDsh || selectedArchiveIds.length === 0}
              onClick={() => {
                setTagDraft('')
                setTagEditor(tagEditor === '' ? null : '')
              }}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label="批量加标签" />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedArchiveIds.length === 0 || busy || !canDeleteInDsh}
              aria-label="批量设为在读"
              title={canDeleteInDsh ? '将所选文献标记为在读' : '当前挂载外部库，仅支持只读浏览'}
              onClick={() => void handleBatchUpdateStatus('reading')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label="设为在读" size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedArchiveIds.length === 0 || busy || !canDeleteInDsh}
              aria-label="批量设为待读"
              title={canDeleteInDsh ? '将所选文献标记为待读' : '当前挂载外部库，仅支持只读浏览'}
              onClick={() => void handleBatchUpdateStatus('unread')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="clock" label="设为待读" size={11.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={selectedArchiveIds.length === 0 || busy || !canDeleteInDsh}
              aria-label="批量设为已读"
              title={canDeleteInDsh ? '将所选文献标记为已读完' : '当前挂载外部库，仅支持只读浏览'}
              onClick={() => void handleBatchUpdateStatus('finished')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="设为已读" size={11.5} />
            </button>

            {canDeleteInDsh ? (
              confirmBatchDelete ? (
                <>
                  <button
                    type="button"
                    className="rs-btn rs-btn-danger-solid"
                    disabled={selectedArchiveIds.length === 0 || busy}
                    aria-label={`确认批量移除 ${selectedArchiveIds.length} 篇文献`}
                    title="确认仅从 DSH 独立库移除所选文献"
                    onClick={() => void handleBatchDeleteArchives()}
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="trash"
                      label={`确认移除 (${selectedArchiveIds.length})`}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="取消批量移除"
                    title="取消"
                    onClick={() => setConfirmBatchDelete(false)}
                    style={{ fontSize: 11.5, padding: '4px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11.5} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="rs-btn rs-btn-danger-outline"
                  disabled={selectedArchiveIds.length === 0 || busy}
                  aria-label="批量移除所选文献"
                  title="仅从 DSH 独立藏书文献移除所选条目（绝不影响任何外部 Obsidian 库）"
                  onClick={() => setConfirmBatchDelete(true)}
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="批量移除" size={11.5} />
                </button>
              )
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                外部 Obsidian 库挂载中（已禁用批量删除以保护原库文件）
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
                <span>网页 / 微信公众号 / 小红书抓取入库</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                可直接粘贴带文字的小红书分享口令、微信公众号文章链接或任意网页地址，自动清洗噪音并还原懒加载配图
              </div>
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭抓取面板"
              title="关闭"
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
              placeholder="粘贴公众号链接 / 小红书分享口令 / https:// 网页地址..."
              style={{ flex: 2, minWidth: 220 }}
            />
            <input
              type="text"
              className="rs-input"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              placeholder="可选：自定义标题"
              style={{ flex: 1, minWidth: 140 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={busy || !urlInput.trim()}
              aria-label="抓取并阅读"
              title="抓取网页正文并进入阅读器"
              onClick={() => void handleImportUrl()}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="download"
                label={busy ? '正在提取...' : '抓取并阅读'}
                size={13}
              />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              disabled={busy}
              aria-label="粘贴正文入库"
              title="若目标页面受平台登录或验证保护，可复制网页全文后一键粘贴入库"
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
                        ?.slice(0, 36) || '剪贴板网页剪藏'
                    setDocTitle(urlTitle.trim() || firstLine)
                    setDocContent(clip)
                    setModalMode('create')
                    uiStore.showToast('已读取剪贴板正文，确认标题后即可保存精读')
                    return
                  }
                } catch {
                  /* fallback to manual paste drawer */
                }
                if (urlTitle.trim()) setDocTitle(urlTitle.trim())
                setModalMode('create')
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label="粘贴正文入库" size={13} />
            </button>
          </div>
        </div>
      )}

      {/* WeChat Reading (微信读书 WeRead) QR Scan Sync + Paste/Upload Notes Importer Drawer (#9) */}
      {modalMode === 'weread' && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SpaceIcon uiStore={uiStore} name="vocab" size={14.5} />
                <span>微信读书（WeRead）书架扫码同步与笔记导入</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                既支持微信扫码直接拉取账号书架划线与想法，也支持粘贴剪贴板或上传导出文件（同一本书自动增量去重合并，保留本地批注）
              </div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <div className="rs-segmented" style={{ padding: 2 }}>
                {(
                  [
                    ['qr', 'qrcode', '扫码登录同步'],
                    ['paste', 'copy', '粘贴 / 上传文件'],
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
                aria-label="关闭微信读书导入面板"
                title="关闭"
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
              placeholder="可选：覆盖书名（留空将自动从首行提取）"
              style={{ flex: 2, minWidth: 180 }}
            />
            <input
              type="text"
              className="rs-input"
              value={wereadAuthor}
              onChange={(e) => setWereadAuthor(e.target.value)}
              placeholder="可选：作者名"
              style={{ flex: 1, minWidth: 130 }}
            />
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="读取剪贴板"
              title="从系统剪贴板读取复制的微信读书笔记"
              onClick={async () => {
                try {
                  const clip =
                    typeof navigator !== 'undefined' && navigator.clipboard?.readText
                      ? await navigator.clipboard.readText()
                      : ''
                  if (clip.trim()) {
                    setWereadRawText(clip)
                    uiStore.showToast('已从剪贴板读取笔记内容')
                  } else {
                    uiStore.showToast('剪贴板为空，请在下方文本框直接粘贴')
                  }
                } catch {
                  uiStore.showToast(`请在下方文本框按 ${primaryModifierLabel()} + V 粘贴微信读书笔记`)
                }
              }}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label="读取剪贴板" size={12.5} />
            </button>
            <label className="rs-btn rs-btn-secondary" title="上传微信读书导出的文本文件" style={{ cursor: 'pointer' }}>
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="upload" label="上传 .txt / .md / .json" size={12.5} />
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
            placeholder={`示例（直接粘贴微信读书复制的文本）：\n《深度工作》\n卡尔·纽波特\n12个笔记\n\n◆ 第一章 深度工作是有价值的\n\n◆ 2025/05/12 发表想法\n注意力就是认知时代的复利本金。\n原文：高质量工作产出 = 时间 × 专注度`}
            style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.55 }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>
              {wereadPreview && wereadPreview.highlightCount > 0 ? (
                <span>
                  已识别《<strong>{wereadPreview.bookTitle}</strong>》
                  {wereadPreview.author ? `（${wereadPreview.author}）` : ''} ·{' '}
                  <strong>{wereadPreview.chapterCount}</strong> 个章节 ·{' '}
                  <strong>{wereadPreview.highlightCount}</strong> 条划线
                  {wereadPreview.thoughtCount > 0 ? ` · 含 ${wereadPreview.thoughtCount} 条个人想法` : ''}
                </span>
              ) : wereadRawText.trim() ? (
                <span style={{ color: 'var(--rs-ink-3)' }}>正在识别笔记结构（支持 ◆ 标准格式、Markdown 引用块或 JSON）…</span>
              ) : (
                <span style={{ color: 'var(--rs-ink-3)' }}>等待粘贴或上传微信读书导出内容</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="取消导入"
                title="取消"
                onClick={() => setModalMode('none')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12.5} />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={busy || !wereadRawText.trim() || (wereadPreview !== null && wereadPreview.highlightCount === 0)}
                aria-label="一键导入藏书与摘录卡片"
                title="一键导入藏书文献与摘录卡片"
                onClick={() => void handleImportWeRead()}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="save"
                  label={busy ? '正在入库…' : '一键导入藏书与摘录卡片'}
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
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>新建阅读文稿 / 读书长文</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {importTagInput}
            <input
              type="text"
              className="rs-input"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="书名或文章标题..."
              style={{ flex: 2 }}
            />
            <input
              type="text"
              className="rs-input"
              value={docAuthor}
              onChange={(e) => setDocAuthor(e.target.value)}
              placeholder="可选：作者 / 来源"
              style={{ flex: 1 }}
            />
          </div>
          <textarea
            rows={6}
            className="rs-input"
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            placeholder="粘贴书籍章节、论文正文或 Markdown 笔记..."
            style={{ width: '100%', resize: 'vertical' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label="取消新建"
              title="取消"
              onClick={() => setModalMode('none')}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={12.5} />
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-primary"
              disabled={busy}
              aria-label="保存并进入阅读器"
              title="保存书稿并进入阅读器"
              onClick={() => void handleCreateDoc()}
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存并进入阅读器" size={12.5} />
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
            <div className="rs-popover-panel" role="region" aria-label={`切换《${arc.title}》阅读状态`} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ color: 'var(--rs-ink-1)', fontSize: 12 }}>阅读状态切换</strong>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="关闭阅读状态面板"
                  title="关闭"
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
                      aria-label={`设为${vis.fullLabel}`}
                      title={`将本地阅读状态设为「${vis.fullLabel}」`}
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
                    微信读书远端：<strong>{remoteSt ? formatStatusLabel(remoteSt) : '未标记'}</strong>
                    {remoteProg !== undefined ? `（进度 ${remoteProg}%）` : ''}
                    {arc.localStatusOverride ? ' · 当前已启用本地状态保护' : ''}
                  </span>
                  {arc.localStatusOverride && canDeleteInDsh && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      disabled={busy}
                      aria-label="恢复微信读书远端状态"
                      title="解除本地状态锁定，恢复跟随微信读书远端阅读状态与进度"
                      onClick={() => void handleRestoreWeReadStatus(arc)}
                      style={{ padding: '2px 8px', fontSize: 10.5 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复远端状态" size={10.5} />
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
          const fmtTs = (v?: number) => (v && v > 0 ? new Date(v).toLocaleString('zh-CN', { hour12: false }) : '—')
          const durText = formatReadingDurationText(arc) || '—'
          return (
            <div className="rs-popover-panel" role="region" aria-label={`《${arc.title}》文献档案详情`} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ color: 'var(--rs-ink-1)', fontSize: 12 }}>文献元数据与双轨状态档案</strong>
                <button
                  type="button"
                  className="rs-btn rs-btn-ghost"
                  aria-label="关闭文献详情面板"
                  title="关闭"
                  onClick={() => setInfoPopoverId(null)}
                  style={{ padding: '2px 4px' }}
                >
                  <RsIcon name="close" mode={ui.iconStyle} size={11.5} />
                </button>
              </div>
              <div className="rs-meta-kv-grid">
                <div><strong>文献格式：</strong>{formatItemBadge(arc.itemType, arc.sourceUrl)}{weRead?.category ? ` · ${weRead.category}` : ''}</div>
                <div><strong>本地路径：</strong><code>{arc.notePath}</code></div>
                <div><strong>本地状态：</strong>{formatStatusLabel(curStatus)}（{arc.progress}%）{arc.localStatusOverride ? ' · 已本地修订' : ''}</div>
                {weRead && (
                  <div>
                    <strong>远端状态：</strong>
                    {weRead.readingStatus ? formatStatusLabel(weRead.readingStatus) : '未标记'}
                    {weRead.progress !== undefined ? `（${weRead.progress}%）` : ''}
                  </div>
                )}
                <div><strong>笔记统计：</strong>卡片 {m.totalCards}（划线 {m.highlightCards} · 涂鸦 {m.doodleCards} · 批注 {m.commentCount}）</div>
                {weRead?.bookId ? <div><strong>远端书号：</strong><code>{weRead.bookId}</code></div> : null}
                <div><strong>累计时长：</strong>{durText}</div>
                <div><strong>入库时间：</strong>{fmtTs(arc.createdAt)}</div>
                <div><strong>最近阅读：</strong>{fmtTs(getRecentReadTs(arc))}</div>
                {weRead?.finishedAt ? <div><strong>读完时间：</strong>{fmtTs(weRead.finishedAt)}</div> : null}
                {weRead?.watermark ? <div><strong>同步水位：</strong><code>{weRead.watermark}</code></div> : null}
                <div><strong>关联导图：</strong>{linkedMindMap ? `《${linkedMindMap.title}》` : '暂未创建'}</div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px dashed var(--rs-border)' }}>
                {arc.localStatusOverride && weRead && canDeleteInDsh && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    disabled={busy}
                    aria-label="恢复远端状态"
                    title="恢复为微信读书远端阅读状态与进度"
                    onClick={() => void handleRestoreWeReadStatus(arc)}
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复远端状态" size={11} />
                  </button>
                )}
                {linkedMindMap && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    aria-label="打开关联思维导图"
                    title={`跳转思维导图《${linkedMindMap.title}》`}
                    onClick={() => uiStore.navigateToMindMap(linkedMindMap.id)}
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="打开导图" size={11} />
                  </button>
                )}
                {weRead?.readerUrl && (
                  <a
                    className="rs-btn rs-btn-pill"
                    href={weRead.readerUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="打开微信读书网页阅读器"
                    title="在浏览器打开微信读书官方网页阅读器"
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="微信读书阅读器" size={11} />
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
              aria-label={`阅读状态：${vis.label}（点击切换）`}
              title={
                hasLocalDiff
                  ? `本地状态「${vis.fullLabel}」（微信读书远端为「${formatStatusLabel(arc.wereadMeta!.readingStatus!)}」，点击查看或恢复）`
                  : `当前「${vis.fullLabel}」，点击快捷切换阅读状态`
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
              <table className="rs-archive-list-table" aria-label="藏书文献列表视图">
                <thead>
                  <tr>
                    {batchMode && <th style={{ width: 32 }} aria-label="选择列" />}
                    <th data-col="title" scope="col" aria-sort={columnSort('title')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="按书名排序"
                        title="点击按书名升序/降序排列"
                        onClick={() => handleToggleSortColumn('title')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('title')} label="文献书名" size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="status">状态</th>
                    <th data-col="progress" scope="col" aria-sort={columnSort('progress')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="按阅读进度排序"
                        title="点击按阅读进度排序"
                        onClick={() => handleToggleSortColumn('progress')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('progress')} label="进度" size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="notes" aria-sort={columnSort('noteCount')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="按笔记与卡片数排序"
                        title="点击按笔记与卡片数排序"
                        onClick={() => handleToggleSortColumn('noteCount')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('noteCount')} label="笔记统计" size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="freshness" aria-sort={columnSort('lastRead')}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="按最近阅读保鲜度排序"
                        title="点击按最近阅读时间排序"
                        onClick={() => handleToggleSortColumn('lastRead')}
                        style={{ padding: '2px 4px', fontSize: 11.5 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={sortIndicatorIcon('lastRead')} label="保鲜度" size={11.5} />
                      </button>
                    </th>
                    <th scope="col" data-col="actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {archives.map((arc, idx) => {
                    const isSelected = selectedArchiveIds.includes(arc.id)
                    const weRead = arc.wereadMeta
                    const isWeRead = getArchiveSource(arc) === 'weread'
                    const isWeReadArticle = weRead?.kind === 'article' || arc.sourceUrl?.includes('/MP_WXS_')
                    const subtitle = [...new Set([
                      isWeRead ? '微信读书' : formatItemBadge(arc.itemType, arc.sourceUrl),
                      isWeReadArticle ? '公众号' : undefined,
                      arc.author?.trim(), weRead?.category?.trim(),
                    ].filter(Boolean))].join(' · ')
                    const progress = getArchiveProgress(arc)
                    const m = metricsByArchiveId[arc.id] ?? EMPTY_ARCHIVE_METRICS
                    const linkedMindMap = mindMapByArchiveId.get(arc.id)
                    const freshness = formatFreshnessBadge(arc)
                    const hasOpenRowDrawer = statusPopoverId === arc.id || infoPopoverId === arc.id
                    return (
                      <Fragment key={arc.id}>
                        <tr className="rs-archive-list-row"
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
                                卡片 <strong>{m.totalCards}</strong>
                                {m.doodleCards > 0 ? ` · 涂鸦 ${m.doodleCards}` : ''}
                                {m.commentCount > 0 ? ` · 批注 ${m.commentCount}` : ''}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--rs-ink-3)' }}>暂无卡片</span>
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
                            {isWeRead && formatReadingDurationText(arc) && (
                              <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', marginLeft: 6 }}>
                                {formatReadingDurationText(arc)}
                              </span>
                            )}
                          </td>
                          <td data-col="actions" onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="rs-btn rs-btn-primary"
                                aria-label={`沉浸阅读 ${arc.title}`}
                                title={`打开《${arc.title}》沉浸阅读`}
                                onClick={() => uiStore.navigateToReader(arc.id)}
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label="阅读" size={11.5} />
                              </button>
                              <button
                                type="button"
                                className="rs-btn rs-btn-pill"
                                aria-label={`查看 ${arc.title} 的卡片`}
                                title="按原书章节位置查看本书卡片"
                                onClick={() => uiStore.navigateToBookHighlights(arc.id)}
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="highlights" label="卡片" size={11.5} />
                              </button>
                              {linkedMindMap && (
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-pill"
                                  aria-label={`打开《${arc.title}》思维导图`}
                                  title={`打开关联导图《${linkedMindMap.title}》`}
                                  onClick={() => uiStore.navigateToMindMap(linkedMindMap.id)}
                                  style={{ padding: '3px 8px', fontSize: 11.5 }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="导图" size={11.5} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                data-active={infoPopoverId === arc.id ? 'true' : 'false'}
                                aria-label={`查看《${arc.title}》详情`}
                                title="查看本地路径、双轨状态与完整时间统计"
                                onClick={() => {
                                  setInfoPopoverId((prev) => (prev === arc.id ? null : arc.id))
                                  setStatusPopoverId(null)
                                }}
                                style={{ padding: '3px 6px', fontSize: 11.5 }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="info" label="详情" size={11.5} />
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
              const authorLine = [...new Set([arc.author?.trim(), weRead?.category?.trim()].filter((value) => value && (!isWeReadArticle || value !== '公众号')))].join(' · ')
              const progress = getArchiveProgress(arc)
              const linkedMindMap = mindMapByArchiveId.get(arc.id)
              const m = metricsByArchiveId[arc.id] ?? EMPTY_ARCHIVE_METRICS
              const durText = formatReadingDurationText(arc)
              const freshness = formatFreshnessBadge(arc)
              const microStatsLine = [
                m.highlightCards > 0 ? `划线 ${m.highlightCards}` : '',
                m.doodleCards > 0 ? `涂鸦 ${m.doodleCards}` : '',
                m.commentCount > 0 ? `批注 ${m.commentCount}` : '',
                durText ? `时长 ${durText}` : '',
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
                              {isWeReadArticle ? '微信读书 · 公众号' : formatItemBadge(arc.itemType, arc.sourceUrl)}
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
                        <div className="rs-classic-thermo-col" title={`阅读进度 ${progress}%`}>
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
                              <span style={{ color: 'var(--rs-ink-3)' }}>摘录卡片</span>
                              <strong className="rs-num" style={{ color: 'var(--rs-ink-1)' }}>{m.totalCards} 张</strong>
                            </div>
                          )}
                          {m.doodleCards > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>涂鸦手写</span>
                              <strong className="rs-num" style={{ color: 'var(--rs-ink-1)' }}>{m.doodleCards} 幅</strong>
                            </div>
                          )}
                          {m.commentCount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>想法批注</span>
                              <strong className="rs-num" style={{ color: 'var(--rs-ink-1)' }}>{m.commentCount} 条</strong>
                            </div>
                          )}
                          {durText && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ color: 'var(--rs-ink-3)' }}>累计时长</span>
                              <span className="rs-num" style={{ color: 'var(--rs-ink-2)' }}>{durText || '—'}</span>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                            <span style={{ color: 'var(--rs-ink-3)' }}>最近活跃</span>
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
                              {isWeReadArticle ? '微信读书 · 公众号' : formatItemBadge(arc.itemType, arc.sourceUrl)}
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
                          {ui.showCardTimestamp && weRead?.finishedAt ? ` · 读完 ${new Date(weRead.finishedAt).toLocaleDateString('zh-CN')}` : ''}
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
                              ? '暂无进度数据'
                              : '进度待同步'
                            : `${progress}%`}
                        </span>
                      </div>
                    )}

                    {/* Optional Tag Editor Panel (opened from `更多 -> 标签`) or Corner Tag Chips */}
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
                            文献标签 ({cardTags.length})
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="收起文献标签编辑"
                            title="关闭"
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
                                  title={`筛选 #${tag}`}
                                  aria-label={`筛选 #${tag}`}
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
                                    aria-label={`移除标签 #${tag}`}
                                    title={`移除标签 #${tag}`}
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
                            title={`筛选 #${tag}`}
                            aria-label={`筛选 #${tag}`}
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

                    {/* Unified Card Footer: Left `沉浸阅读` + `本书卡片`, Bottom-Right `详情` + `更多` */}
                    <div role="group" aria-label="文献操作" className="rs-card-footer">
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={`沉浸阅读 ${arc.title}`}
                        title={`打开《${arc.title}》沉浸阅读`}
                        onClick={() => uiStore.navigateToReader(arc.id)}
                        style={{ color: 'var(--rs-ink-1)', fontWeight: 600 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="reader" label="沉浸阅读" size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label={`查看 ${arc.title} 的卡片`}
                        title="按原书章节位置查看本书摘录卡片"
                        onClick={() => uiStore.navigateToBookHighlights(arc.id)}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="highlights" label="本书卡片" size={11.5} />
                      </button>

                      <div className="rs-card-footer-right">
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          data-active={infoPopoverId === arc.id ? 'true' : 'false'}
                          aria-label={`查看《${arc.title}》详情`}
                          title="查看文献元数据与远端双轨状态"
                          onClick={(e) => {
                            e.stopPropagation()
                            setInfoPopoverId((prev) => (prev === arc.id ? null : arc.id))
                            setStatusPopoverId(null)
                          }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="info" label="详情" size={11.5} />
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
                          <summary className="rs-btn rs-btn-ghost" aria-label="更多文献操作" title="更多文献操作">
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label="更多" size={11.5} />
                          </summary>
                          <div className="rs-highlight-more-items" onClick={(e) => e.stopPropagation()}>
                            {linkedMindMap && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={`打开《${arc.title}》思维导图`}
                                title={`打开关联导图《${linkedMindMap.title}》`}
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  uiStore.navigateToMindMap(linkedMindMap.id)
                                }}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="本书导图" size={11.5} />
                              </button>
                            )}

                            {dshMatch && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label="跳转原对话"
                                title="跳回来源 DeepSeek 会话"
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
                                  label="原对话"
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
                                title="打开微信读书网页版原文"
                                aria-label="打开微信读书原文"
                                onClick={(e) => closeContainingDetails(e.currentTarget)}
                              >
                                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="微信读书原文" size={11.5} />
                              </a>
                            )}

                            {!batchMode && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={`将《${arc.title}》流转至思维导图或其他空间`}
                                title="将文献挂入指定思维导图节点，或转为阅读待办 / 速记板"
                                onClick={(e) => {
                                  closeContainingDetails(e.currentTarget)
                                  uiStore.openTransferModal(
                                    {
                                      title: `《${arc.title}》`,
                                      content: arc.summary
                                        ? `《${arc.title}》${arc.author ? ` · ${arc.author}` : ''}\n${arc.summary}`
                                        : `《${arc.title}》${arc.author ? `（${arc.author}）` : ''}`,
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
                                  label="定点入导图 / 流转"
                                  size={11.5}
                                />
                              </button>
                            )}

                            {!batchMode && (
                              <button
                                type="button"
                                className="rs-btn rs-btn-ghost"
                                aria-label={`编辑 ${arc.title} 的标签`}
                                title="查看或编辑文献标签"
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
                                  label={cardTags.length > 0 ? `标签 (${cardTags.length})` : '编辑标签'}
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
                                      aria-label="确认移除文献"
                                      title="确认从独立库移除"
                                      onClick={() => void handleDeleteArchive(arc.id)}
                                      style={{ flex: 1, padding: '3px 7px', fontSize: 11 }}
                                    >
                                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="确认移除" size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-pill"
                                      disabled={busy}
                                      aria-label="取消移除"
                                      title="取消"
                                      onClick={() => setConfirmDeleteId(null)}
                                      style={{ padding: '3px 7px', fontSize: 11 }}
                                    >
                                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-ghost"
                                    aria-label="移除此文献"
                                    title="从独立藏书文献移除"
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
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="移除" size={11.5} />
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
      uiStore.showToast(`已导出《${doc.title}》读书批注 Markdown`)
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
        uiStore.showToast('已生成 AI 批注并沉淀至当前卡片')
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
    uiStore.showToast('已添加批注')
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
    uiStore.showToast('已更新批注')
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
    uiStore.showToast('已删除单条批注')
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
      uiStore.showToast('已移除高亮批注')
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
            placeholder={tabMode === 'annotations' ? '筛选本篇划线、批注或 #标签…' : '筛选本篇查词与释义…'}
            style={{ flex: '1 1 130px', minWidth: 0 }}
          />
          {tabMode === 'annotations' && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={sortMode === 'position' ? '按原文位置排序' : '按最新修改排序'}
              onClick={() => setSortMode((s) => (s === 'position' ? 'recent' : 'position'))}
              title="切换按原文位置排序或按最新修改排序"
              style={{ flexShrink: 0 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="arrowUpDown"
                label={sortMode === 'position' ? '按位置' : '按最新'}
                size={11.5}
              />
            </button>
          )}
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            data-active={ui.readerPrefs.fusionCardEnabled ? 'true' : 'false'}
            aria-label="融合卡片开关"
            onClick={() => {
              const next = !ui.readerPrefs.fusionCardEnabled
              uiStore.setReaderPrefs({ fusionCardEnabled: next })
              uiStore.showToast(next ? '已开启融合卡片：AI 速查将自动挂载至对应批注卡' : '已关闭融合卡片自动挂载')
            }}
            title={
              ui.readerPrefs.fusionCardEnabled
                ? '融合卡片：已开启（在阅读器快解/快译时自动融合至同句高亮卡）'
                : '融合卡片：已关闭（点击开启）'
            }
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="融合" size={11.5} />
          </button>

          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label="导出本篇批注笔记"
            onClick={handleExportBookNotesMarkdown}
            title="导出本篇全部批注与查词为 Markdown 读书笔记"
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="download" label="导出" size={11.5} />
          </button>

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="reader-card-toolbar"
            title="批注卡按钮显隐"
            compact
            items={[
              { key: 'comment', label: '写批注' },
              { key: 'explain', label: 'AI 解释' },
              { key: 'restyle', label: '换色/线型' },
              { key: 'tag', label: '#标签' },
              { key: 'quote', label: '引用追问' },
              { key: 'synapse', label: '加入速记' },
              { key: 'mind', label: '加入导图' },
              { key: 'speak', label: '朗读' },
              { key: 'copy', label: '复制' },
            ]}
          />
        </div>

        <div className="rs-toolbar-row">
          <div className="rs-segmented">
            <button
              type="button"
              className="rs-segmented-item"
              data-active={tabMode === 'annotations' ? 'true' : 'false'}
              aria-label={`批注 (${doc.highlights.length})`}
              title={`本篇批注 (${doc.highlights.length})`}
              onClick={() => setTabMode('annotations')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="highlights"
                label={`批注 (${doc.highlights.length})`}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-segmented-item"
              data-active={tabMode === 'lookups' ? 'true' : 'false'}
              aria-label={`查词 (${doc.lookupMarks.length})`}
              title={`本篇查词与术语 (${doc.lookupMarks.length})`}
              onClick={() => setTabMode('lookups')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="dictionary"
                label={`查词 (${doc.lookupMarks.length})`}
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
                aria-label="全部颜色"
                title="显示全部颜色批注"
                onClick={() => setColorFilter('all')}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label="全部" size={11} />
              </button>
              {paletteItems.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="rs-btn rs-btn-pill"
                  data-active={colorFilter === p.id ? 'true' : 'false'}
                  aria-label={`${p.label}（点击筛选）`}
                  onClick={() => setColorFilter(colorFilter === p.id ? 'all' : p.id)}
                  title={`${p.label}（点击筛选）`}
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
                  {ui.buttonDisplayMode !== 'icon' && <span>{p.label}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TAB 1: Annotations List */}
      {tabMode === 'annotations' && (
        <>
          {filteredHighlights.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', lineHeight: 1.6, padding: '6px 2px' }}>
              {doc.highlights.length === 0
                ? '在左侧正文中划选任意语句，浮动工具栏会自动紧贴选区弹出，支持多色高亮、快解、快译、导图与朗读。'
                : '没有匹配当前筛选条件的批注卡片。'}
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
              (typeof h.meta?.chapterIndex === 'number' ? `第 ${h.meta.chapterIndex + 1} 章` : '') ||
              (h.pageNumber || h.meta?.pageStart ? `P.${h.pageNumber || h.meta?.pageStart}` : '')

            const isFocusedMargin = focusedMarginId === h.id
            return (
              <div
                key={h.id}
                data-rs-margin-highlight-id={h.id}
                style={{
                  padding: '10px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: isFocusedMargin ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                  borderLeft: `3px solid ${colorTok.hex}`,
                  background: isFocusedMargin ? 'var(--rs-surface)' : 'var(--rs-surface-subtle)',
                  boxShadow: isFocusedMargin ? '0 0 0 3px var(--rs-accent-soft)' : undefined,
                  transition: 'box-shadow 180ms ease, border-color 180ms ease, background-color 180ms ease',
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                {/* Clean Non-Redundant Card Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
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
                    aria-label={isCollapsed ? '展开批注详情' : '折叠收起详情'}
                    onClick={() => setCollapsedIds((prev) => ({ ...prev, [h.id]: !isCollapsed }))}
                    title={isCollapsed ? '展开批注详情' : '折叠收起详情'}
                    style={{ padding: '2px 4px', color: 'var(--rs-ink-3)', fontSize: 10.5 }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={isCollapsed ? 'chevronRight' : 'chevronDown'}
                      label={isCollapsed ? '展开' : '折叠'}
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
                          title: sideDoodle ? `《${doc.title}》涂鸦手写快照` : `《${doc.title}》区域框选`,
                          subtitle: h.meta?.chapterTitle,
                        })
                      }}
                      title="点击放大查看高清原图"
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
                        alt={sideDoodle ? '微信读书涂鸦书页快照' : 'PDF 区域框选'}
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
                  title="点击定位至正文原句并闪烁高亮"
                  style={{
                    lineHeight: 1.62,
                    cursor: 'pointer',
                    display: isCollapsed ? '-webkit-box' : 'block',
                    WebkitLineClamp: isCollapsed ? 2 : undefined,
                    WebkitBoxOrient: isCollapsed ? 'vertical' : undefined,
                    overflow: isCollapsed ? 'hidden' : 'visible',
                  }}
                >
                  <span style={annotationQuoteStyle(h.style, h.color)}>“{cleanQuote}”</span>
                </div>

                {!isCollapsed && (h.images ?? []).length > 0 && (
                  <MediaAttachmentStrip
                    images={h.images}
                    title={`《${doc.title}》摘录附图`}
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
                          {paletteItems.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              aria-label={p.label}
                              onClick={() => void handleRestyleHighlight(h, { color: p.id })}
                              title={p.label}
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
                              {ui.buttonDisplayMode !== 'icon' && <span>{p.label}</span>}
                            </button>
                          ))}
                        </div>
                        <div className="rs-segmented" style={{ padding: 2 }}>
                          {(
                            [
                              ['highlight', 'highlighter', '高亮'],
                              ['underline', 'underline', '下划'],
                              ['wavy', 'wavy', '波浪'],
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
                            c.type === 'ai' ? 'AI 解析' : c.type === 'fusion' ? '速查融合' : '批注'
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
                                      title="批注附图预览"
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
                                      label="附图"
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
                                        aria-label="取消编辑批注"
                                        title="取消"
                                        onClick={() => setEditingComment(null)}
                                        style={{ padding: '2px 7px', fontSize: 10.5 }}
                                      >
                                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={10.5} />
                                      </button>
                                      <button
                                        type="button"
                                        className="rs-btn rs-btn-primary"
                                        aria-label="保存批注"
                                        title="保存"
                                        onClick={() => void handleSaveEditedComment()}
                                        style={{ padding: '2px 8px', fontSize: 10.5 }}
                                      >
                                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存" size={10.5} />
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
                                          本地已修订
                                        </span>
                                      )}
                                    </span>
                                    {isStandaloneMode && (
                                      <div style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
                                        {c.localEdited && c.wereadOriginalContent && (
                                          <button
                                            type="button"
                                            className="rs-btn rs-btn-ghost"
                                            aria-label="对照微信读书原版想法"
                                            title="展开或收起微信读书原版想法对照"
                                            onClick={() =>
                                              setExpandedOrigCommentIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                                            }
                                            style={{ padding: '1px 4px', color: 'var(--rs-accent)', fontSize: 10 }}
                                          >
                                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="eye" label="原版对照" size={10} />
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className="rs-btn rs-btn-ghost"
                                          aria-label="编辑此条批注"
                                          onClick={() =>
                                            setEditingComment({
                                              hlId: h.id,
                                              cmtId: c.id,
                                              text: c.content,
                                              images: [...(c.images ?? [])],
                                            })
                                          }
                                          title="编辑此条批注"
                                          style={{ padding: '1px 4px', color: 'var(--rs-ink-3)', fontSize: 10 }}
                                        >
                                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label="编辑" size={10.5} />
                                        </button>
                                        <button
                                          type="button"
                                          className="rs-btn rs-btn-ghost"
                                          aria-label="删除此条批注"
                                          onClick={() => void handleDeleteComment(h.id, c.id)}
                                          title="删除此条批注"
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
                                      title={`《${doc.title}》批注附图`}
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
                                        <strong style={{ color: 'var(--rs-ink-2)' }}>微信读书原版想法：</strong>
                                        {c.wereadOriginalContent}
                                      </div>
                                      {isStandaloneMode && (
                                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                          <button
                                            type="button"
                                            className="rs-btn rs-btn-pill"
                                            aria-label="恢复微信读书原版想法"
                                            title="放弃本地修改，恢复为微信读书原版想法"
                                            onClick={async () => {
                                              await rsApi.restoreOriginalComment(h.id, c.id)
                                              setExpandedOrigCommentIds((prev) => ({ ...prev, [c.id]: false }))
                                              uiStore.showToast('已恢复微信读书原版想法')
                                              await onReloadDoc()
                                            }}
                                            style={{ padding: '2px 7px', fontSize: 10 }}
                                          >
                                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="恢复原版" size={10} />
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
                            正在流式生成批注解释…
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="停止生成解释"
                            title="停止"
                            onClick={() => {
                              explainAbortRef.current?.abort()
                              setExplainingId(null)
                            }}
                            style={{ padding: '1px 5px', fontSize: 10.5 }}
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="stop" label="停止" size={10.5} />
                          </button>
                        </div>
                        <div>{explainStreamMd || '正在结合上下文思考…'}</div>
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
                          placeholder={`写下你的批注思考（支持粘贴图片、#标签 自动归类，${primaryModifierLabel()} + Enter 保存）…`}
                          style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                          autoFocus
                        />
                        {newNoteImages.length > 0 && (
                          <MediaAttachmentStrip
                            images={newNoteImages}
                            title="待存批注附图"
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
                            label="附图"
                            onUploaded={(urls) => setNewNoteImages((prev) => [...prev, ...urls])}
                            onError={(msg) => uiStore.showToast(msg)}
                          />
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              aria-label="取消写批注"
                              title="取消"
                              onClick={() => {
                                setAddingNoteId(null)
                                setNewNoteDraft('')
                                setNewNoteImages([])
                              }}
                              style={{ padding: '2px 8px', fontSize: 11 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={11} />
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              disabled={!newNoteDraft.trim() && newNoteImages.length === 0}
                              aria-label="保存批注"
                              title="保存批注"
                              onClick={() => void handleAddManualComment(h.id)}
                              style={{ padding: '2px 9px', fontSize: 11 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="save" label="保存批注" size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Optional Corner Tag Chips or Expanded Tag Panel (Opened from `更多 -> 标签`) */}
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
                            卡片标签 ({tags.length})
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="收起标签管理"
                            title="关闭"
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
                                    aria-label={`移除标签 #${tag}`}
                                    title={`移除标签 #${tag}`}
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
                              placeholder="输入 #标签 回车…"
                              style={{ flex: 1, minWidth: 0, padding: '2px 6px', fontSize: 11 }}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              aria-label="确定添加标签"
                              title="确定"
                              onClick={() => void handleAddCardTags(h.id)}
                              style={{ padding: '2px 7px', fontSize: 10.5 }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="添加" size={10.5} />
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

                    {/* Unified Card Footer (Matches HighlightSpaceView: `批注` -> `引用` -> `加入速记` + `更多`) */}
                    <div className="rs-highlight-actions">
                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'comment') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label="写批注"
                          onClick={() => {
                            setAddingNoteId(addingNoteId === h.id ? null : h.id)
                            setNewNoteDraft('')
                            setNewNoteImages([])
                          }}
                          title="添加个人批注或图片"
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="pencil" label="批注" size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'quote') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label="引用至对话"
                          onClick={() => {
                            const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
                            const suffix = rawPrefix ? `\n\n${rawPrefix}` : ''
                            onInsertToComposer({
                              id: `hl:${h.id}`,
                              label: `摘录 · ${cleanQuote.slice(0, 12)}`,
                              serializedBlock: `<readingspace-card id="${h.id}" source="${doc.title}">\n“${cleanQuote}”\n</readingspace-card>${suffix}`,
                            })
                          }}
                          title="引用至对话输入框追问"
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="quote" label="引用" size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'synapse') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label="加入速记"
                          onClick={async () => {
                            await rsApi.upsertSynapse({
                              title: `摘自《${doc.title}》`,
                              content: `“${cleanQuote}”`,
                              sourceTitle: doc.title,
                              selected: true,
                            })
                            await onReloadOverview()
                            uiStore.revealSynapseSmart()
                            uiStore.showToast('已加入速记')
                          }}
                          title="加入速记"
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label="加入速记" size={11.5} />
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
                        <summary className="rs-btn rs-btn-ghost" aria-label="更多操作" title="更多操作">
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="listOrdered" label="更多" size={11.5} />
                        </summary>
                        <div className="rs-highlight-more-items">
                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'explain') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              disabled={explainingId === h.id}
                              aria-label="AI 批注解释"
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                void handleRunInlineAiExplain(h)
                              }}
                              title="AI 流式解释此句并自动保存为卡片批注"
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sparkles" label="AI 解释" size={11.5} />
                            </button>
                          )}

                          {isStandaloneMode && isToolbarItemVisible(ui, 'reader-card-toolbar', 'tag') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label={tags.length > 0 ? `管理标签 (${tags.length})` : '添加标签'}
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                setAddingTagCardId(addingTagCardId === h.id ? null : h.id)
                                setTagDraft('')
                              }}
                              title="查看或添加 #标签"
                            >
                              <RsBtnLabel
                                mode={ui.buttonDisplayMode}
                                iconStyle={ui.iconStyle}
                                icon="tag"
                                label={tags.length > 0 ? `标签 (${tags.length})` : '添加标签'}
                                size={11.5}
                              />
                            </button>
                          )}

                          {isStandaloneMode && isToolbarItemVisible(ui, 'reader-card-toolbar', 'restyle') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              data-active={restyleCardId === h.id ? 'true' : 'false'}
                              aria-label="修改颜色与线型"
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                setRestyleCardId(restyleCardId === h.id ? null : h.id)
                              }}
                              title="修改高亮颜色与线型"
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="palette" label="换色与线型" size={11.5} />
                            </button>
                          )}

                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'mind') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label="加入思维导图"
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap, alreadyAttached, nodeId }) => {
                                  uiStore.revealMindMapSmart(mindMap.id, nodeId)
                                  uiStore.showToast(
                                    alreadyAttached
                                      ? '导图已存在该摘录节点，已定位闪烁'
                                      : `已加入导图《${mindMap.title}》`,
                                  )
                                })
                              }}
                              title="加入本篇关联思维导图"
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="加入导图" size={11.5} />
                            </button>
                          )}

                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="定点加入导图指定节点"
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
                            title="展开导图节点树，定点挂载至指定节点下"
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="定点入导图" size={11.5} />
                          </button>

                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label="跨板块流转"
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
                            title="流转至导图节点、闪念待办、速记板或其他文献批注"
                          >
                            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="流转到空间" size={11.5} />
                          </button>

                          {isStandaloneMode && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label="为卡片添加图片"
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                setCardImgTargetHlId(h.id)
                                cardImgInputRef.current?.click()
                              }}
                              title="为当前摘录卡片上传附图"
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="crop" label="添加图片" size={11.5} />
                            </button>
                          )}

                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'speak') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label="朗读此摘录"
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                uiStore.playTrackNow({
                                  id: `hl-audio:${h.id}`,
                                  title: `批注朗读 · ${cleanQuote.slice(0, 14)}`,
                                  sourceTitle: doc.title,
                                  archiveId: doc.archive?.id,
                                  text: cleanQuote,
                                })
                              }}
                              title="朗读此摘录"
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="朗读" size={11.5} />
                            </button>
                          )}

                          {isToolbarItemVisible(ui, 'reader-card-toolbar', 'copy') && (
                            <button
                              type="button"
                              className="rs-btn rs-btn-ghost"
                              aria-label="复制摘录"
                              onClick={(e) => {
                                closeContainingDetails(e.currentTarget)
                                void navigator.clipboard?.writeText(cleanQuote)
                                uiStore.showToast('已复制摘录文本')
                              }}
                              title="复制摘录"
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="copy" label="复制" size={11.5} />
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
                                    aria-label="确认删除卡片"
                                    title="确认删除"
                                    onClick={() => void handleDeleteHighlight(h.id)}
                                    style={{ flex: 1, padding: '3px 7px', fontSize: 10.5 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="确认删除" size={10.5} />
                                  </button>
                                  <button
                                    type="button"
                                    className="rs-btn rs-btn-pill"
                                    aria-label="取消删除"
                                    title="取消"
                                    onClick={() => setConfirmDeleteId(null)}
                                    style={{ padding: '3px 6px', fontSize: 10.5 }}
                                  >
                                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="取消" size={10.5} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="rs-btn rs-btn-ghost"
                                  aria-label="删除此卡片"
                                  onClick={() => setConfirmDeleteId(h.id)}
                                  title="取消高亮并从独立空间删除此卡片"
                                  style={{
                                    width: '100%',
                                    justifyContent: 'flex-start',
                                    height: 26,
                                    padding: '0 8px',
                                    color: 'var(--rs-danger)',
                                    fontSize: 11.5,
                                  }}
                                >
                                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除" size={11.5} />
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
              在阅读正文中划选生词或术语并点击「快解 / 快译 / 词典」，将自动沉淀至本篇查词目录与全域生词本。
            </div>
          )}

          {filteredLookups.map((m) => {
            const mastery: VocabMasteryLevel = m.mastery ?? 'learning'
            return (
              <div
                key={m.id}
                style={{
                  padding: '9px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  borderLeft: '3px solid var(--rs-accent)',
                  background: 'var(--rs-surface-subtle)',
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span
                    onClick={() => uiStore.navigateToReader(doc.archive?.id || doc.notePath, m.term)}
                    style={{ fontWeight: 650, color: 'var(--rs-ink-1)', cursor: 'pointer', fontSize: 13 }}
                    title="点击定位至原文所在词句"
                  >
                    {m.term}
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label="切换掌握度"
                      onClick={async () => {
                        const next: VocabMasteryLevel =
                          mastery === 'learning' ? 'reviewing' : mastery === 'reviewing' ? 'mastered' : 'learning'
                        await rsApi.reviewLookupMark(m.id, next)
                        await onReloadDoc()
                      }}
                      style={{ padding: '1px 6px', fontSize: 10 }}
                      title="点击切换生词掌握度（同时同步至摘录卡片空间的生词闪卡本）"
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon={mastery === 'mastered' ? 'check' : mastery === 'reviewing' ? 'refresh' : 'clock'}
                        label={mastery === 'mastered' ? '已掌握' : mastery === 'reviewing' ? '巩固中' : '待强化'}
                        size={10}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label={`发音：${m.term}`}
                      onClick={() =>
                        uiStore.playOneShotPreview({
                          id: `vocab:${m.id}`,
                          title: `发音 · ${m.term}`,
                          text: m.term,
                          sentences: [m.term],
                        })
                      }
                      title="朗读发音（单次播放，不自动续播队列）"
                      style={{ padding: '2px 4px', fontSize: 10 }}
                    >
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="volume" label="发音" size={11} />
                    </button>
                    {isStandaloneMode && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        aria-label="删除查词记录"
                        onClick={async () => {
                          await rsApi.deleteLookupMark(m.id, doc.notePath)
                          await onReloadDoc()
                          uiStore.showToast('已移除查词记录')
                        }}
                        title="删除查词记录"
                        style={{ padding: '2px 4px', color: 'var(--rs-ink-3)', fontSize: 10 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="trash" label="删除" size={11} />
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>{m.brief}</div>
                {m.sentence && (
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.45 }}>
                    语境：“{cleanExcerptForDisplay(m.sentence)}”
                  </div>
                )}
              </div>
            )
          })}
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
            uiStore.showToast(`已添加 ${uploaded.length} 张附图`)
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
  } | null>(null)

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
        const autoTitle = doc.title || '阅读摘录导图'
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
    [doc, onReloadOverview, overview?.mindMaps, ui.activeMindSelection, ui.readerAutoMindTargetMapId, uiStore],
  )

  const handleToggleAutoMindMode = useCallback(async () => {
    if (ui.readerAutoMindEnabled) {
      uiStore.setReaderAutoMindEnabled(false)
      uiStore.showToast('已关闭连续划词自动入导图')
      return
    }
    const target = await ensureAutoMindTargetAndOpen()
    if (target) {
      uiStore.showToast(`已开启「划词入导图」并展开《${target.title}》悬浮面板`)
    }
  }, [ensureAutoMindTargetAndOpen, ui.readerAutoMindEnabled, uiStore])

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
            ? '已合并入导图选中卡片'
            : ui.readerAutoMindGroupMode === 'toc-chapter'
              ? '已按章节归入导图'
              : ui.readerAutoMindGroupMode === 'selected-node'
                ? '已加入导图选中分支'
                : '已加入导图根节点'
        uiStore.showToast(`${modeHint} · 《${attached.mindMap.title}》`)
        return attached.highlight
      } catch (err) {
        uiStore.showToast(`自动划词入导图失败：${err instanceof Error ? err.message : String(err)}`)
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
        scopeLabel: useScopedChapter ? liveAuxPlainText?.label : '整书全文',
        modelOverride: ui.mindMapModelOverride ?? null,
      })
      await onReloadOverview()
      uiStore.revealMindMapSmart(res.mindMap.id)
      uiStore.showToast(`已自动提炼结构导图：《${res.mindMap.title}》`)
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
      const rawPrefix = ui.aiPrompts?.quoteFollowUpPrefix ?? '追问：'
      const followSuffix = rawPrefix ? `\n\n${rawPrefix}` : ''
      onInsertToComposer({
        id: `sel:${Date.now()}`,
        label: `选段 · ${(doc?.title || '阅读').slice(0, 12)}`,
        serializedBlock: `<readingspace-excerpt book="${doc?.title || ''}">\n“${text}”\n</readingspace-excerpt>${followSuffix}`,
      })
    },
    [doc?.title, onInsertToComposer, ui.aiPrompts?.quoteFollowUpPrefix],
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
              aria-label="展开或收起章节目录"
              onClick={() => setShowToc((v) => !v)}
              title="展开或收起章节目录大纲"
            >
              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="toc" label="目录" size={13} />
            </button>
          )}

          <ArchivePickerPopover
            ui={ui}
            archives={archiveOptions}
            value={doc?.archive?.id || ''}
            onChange={(nextId) => nextId && uiStore.navigateToReader(nextId)}
            ariaLabel="切换阅读文献"
            placeholder="选择要精读的藏书文献…"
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
              {formatItemBadge(doc.itemType, doc.archive?.sourceUrl)}
            </span>
          )}

          {ui.pomodoro.running && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={`番茄时钟 ${pomMins}:${pomSecs}`}
              onClick={() => uiStore.togglePomodoroRunning()}
              title="番茄时钟计时中（点击可暂停）"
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
                  title="选择生成思维导图的范围：当前章节/视图或整书全文"
                >
                  <option value="auto">本章/当前页</option>
                  <option value="full">整书全文</option>
                </select>
              )}
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={generatingMindMap}
                aria-label="生成思维导图"
                onClick={() => void handleAutoGenerateMindMap()}
                title="使用所选 DSH 大模型一键提炼核心脉络并展开思维导图小浮窗"
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="wand"
                  label={generatingMindMap ? '正在生成…' : '生成导图'}
                  size={12.5}
                />
              </button>
            </div>
          )}

          {/* MarginNote-Style Continuous Selection -> Auto Highlight + MindMap Floating Panel (`划词入导图`) */}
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
                aria-label={ui.readerAutoMindEnabled ? '关闭划词入导图' : '划词入导图'}
                onClick={() => void handleToggleAutoMindMode()}
                title="开启后自动展开思维导图悬浮窗，划选文字松手即自动高亮并按规则挂载至导图卡片"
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
                  label={ui.readerAutoMindEnabled ? '连划入图中' : '划词入导图'}
                  size={12.5}
                />
              </button>

              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="划词入导图规则设置"
                aria-expanded={autoMindPanelOpen}
                onClick={() => setAutoMindPanelOpen((v) => !v)}
                title="设置连续划词入导图的目标导图、按选中卡片或目录章节归类、新增子卡片或合并入卡片、默认线型与颜色"
                style={{
                  borderColor: autoMindPanelOpen ? 'var(--rs-accent)' : undefined,
                  padding: '0 8px',
                }}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sliders" label="规则" size={11.5} />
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
                      连续划词自动入导图规则
                    </div>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="关闭划词入导图规则面板"
                      title="关闭面板"
                      onClick={() => setAutoMindPanelOpen(false)}
                      style={{ width: 24, height: 24, padding: 0, justifyContent: 'center' }}
                    >
                      <RsIcon name="close" mode={ui.iconStyle} size={13} />
                    </button>
                  </div>

                  {/* 1. Target MindMap Selector + Inline Create */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>目标思维导图</div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <select
                        className="rs-input"
                        aria-label="选择目标思维导图"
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
                          <option value="">自动创建《{doc.title.slice(0, 16)}》导图</option>
                        )}
                        {(overview?.mindMaps ?? []).map((m) => (
                          <option key={m.id} value={m.id}>
                            《{m.title}》
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        aria-label="新建思维导图"
                        title="为当前阅读新建一张专属思维导图并立即打开"
                        onClick={() => {
                          setCreatingAutoMindMap((v) => !v)
                          if (!newAutoMindTitle.trim()) {
                            setNewAutoMindTitle(`${doc.title} · 精读导图`)
                          }
                        }}
                        style={{ height: 28, padding: '0 8px', fontSize: 11.5, flexShrink: 0 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="新建" size={11.5} />
                      </button>
                    </div>

                    {creatingAutoMindMap && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
                        <input
                          type="text"
                          className="rs-input"
                          value={newAutoMindTitle}
                          onChange={(e) => setNewAutoMindTitle(e.target.value)}
                          placeholder="输入新导图名称…"
                          style={{ flex: 1, height: 28, fontSize: 12 }}
                        />
                        <button
                          type="button"
                          className="rs-btn rs-btn-primary"
                          aria-label="确认创建新导图"
                          title="创建并切换至此导图"
                          onClick={() => {
                            if (!newAutoMindTitle.trim()) return
                            void ensureAutoMindTargetAndOpen(newAutoMindTitle.trim()).then(() => {
                              setCreatingAutoMindMap(false)
                            })
                          }}
                          style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
                        >
                          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="check" label="创建" size={11.5} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 2. Grouping Mode (`selected-node` | `toc-chapter` | `root`) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>自动归组位置</div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'flex' }}>
                      {(
                        [
                          ['selected-node', 'mind', '跟随选中卡'],
                          ['toc-chapter', 'toc', '按目录章节'],
                          ['root', 'layout', '归入根节点'],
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
                        ? `当前选中卡片：${
                            ui.activeMindSelection &&
                            (!resolvedAutoMindMap || ui.activeMindSelection.mindMapId === resolvedAutoMindMap.id)
                              ? `「${ui.activeMindSelection.nodeText}」`
                              : '中心根节点（在导图浮窗点选任意卡片即切换目标）'
                          }`
                        : ui.readerAutoMindGroupMode === 'toc-chapter'
                          ? '自动识别选区所属目录/章节标题并在导图中分层创建章节节点'
                          : '所有新划选内容统一按阅读顺序挂载到导图根节点下'}
                    </div>
                  </div>

                  {/* 3. Node Write Action (`child` | `merge`) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>卡片添加方式</div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'flex' }}>
                      {(
                        [
                          ['child', 'plus', '新增子卡片'],
                          ['merge', 'gitMerge', '合并入卡片'],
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
                            title={
                              wAct === 'child'
                                ? '每次划词在目标节点下创建一张新的独立子卡片'
                                : '将新划选内容直接合并追加进目标卡片内部备注中'
                            }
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
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--rs-ink-2)' }}>自动标注线型与颜色</div>
                    <div className="rs-segmented" style={{ width: '100%', display: 'flex' }}>
                      {(
                        [
                          ['highlight', 'highlighter', '高亮'],
                          ['underline', 'underline', '下划线'],
                          ['wavy', 'wavy', '波浪线'],
                        ] as Array<[AnnotationStyle, RsIconName, string]>
                      ).map(([st, ic, lb]) => {
                        const active = ui.readerAutoMindStyle === st
                        return (
                          <button
                            key={st}
                            type="button"
                            className="rs-segmented-item"
                            data-active={active ? 'true' : 'false'}
                            aria-label={`默认线型：${lb}`}
                            title={`默认线型：${lb}`}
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
                        const swatchLabel = item.label || cTok.label
                        const showDot = ui.buttonDisplayMode !== 'text'
                        const showText = ui.buttonDisplayMode !== 'icon'
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-label={`默认颜色：${swatchLabel}`}
                            title={`默认颜色：${swatchLabel}`}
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
                            {showText && <span>{swatchLabel.slice(0, 4)}</span>}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* `[Aa 排版]` Deep Typography & Paging & Paper Tone Popover */}
          {doc?.itemType !== 'pdf' && isToolbarItemVisible(ui, 'reader-toolbar', 'typography') && (
            <div ref={aaPopoverRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label="Aa 阅读排版设置"
                onClick={() => setAaPanelOpen((v) => !v)}
                style={{
                  borderColor: aaPanelOpen ? 'var(--rs-accent)' : undefined,
                }}
                title="Aa 阅读排版定制：字号、行高、版心页宽、字体、护眼底色与双栏翻页"
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="type" label="排版" size={12.5} />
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
                    <span style={{ fontWeight: 650, color: 'var(--rs-ink-1)' }}>阅读器沉浸排版</span>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      aria-label="重置默认排版"
                      title="重置默认排版"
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
                      <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="undo" label="重置默认" size={11} />
                    </button>
                  </div>

                  {/* Font Size & Line Height */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>字号</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        aria-label="缩小字号"
                        title="缩小字号"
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
                        aria-label="放大字号"
                        title="放大字号"
                        onClick={() => uiStore.setReaderPrefs({ fontSize: Math.min(26, prefs.fontSize + 1) })}
                        style={{ padding: '3px 9px' }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label="A+" size={11.5} />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>行距</span>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      {(
                        [
                          [1.55, '紧凑'],
                          [1.85, '舒适'],
                          [2.15, '疏朗'],
                        ] as const
                      ).map(([lh, lb]) => (
                        <button
                          key={lh}
                          type="button"
                          className="rs-segmented-item"
                          data-active={Math.abs(prefs.lineHeight - lh) < 0.05 ? 'true' : 'false'}
                          aria-label={`行距：${lb}`}
                          title={`行距：${lb}`}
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
                    <span style={{ color: 'var(--rs-ink-2)' }}>页宽</span>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      {READER_PAGE_WIDTH_OPTIONS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          className="rs-segmented-item"
                          data-active={prefs.pageWidth === w.id ? 'true' : 'false'}
                          aria-label={`页宽：${w.label}`}
                          title={`页宽：${w.label}`}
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
                    <span style={{ color: 'var(--rs-ink-2)' }}>正文字体</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                      {READER_FONT_FAMILY_OPTIONS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className="rs-btn rs-btn-pill"
                          data-active={prefs.fontFamily === f.id ? 'true' : 'false'}
                          aria-label={`字体：${f.label}`}
                          title={`正文字体：${f.label}`}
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
                    <span style={{ color: 'var(--rs-ink-2)' }}>护眼纸张底色</span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                      {READER_PAPER_TONE_OPTIONS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          aria-label={`纸张底色：${t.label}`}
                          title={`纸张底色：${t.label}`}
                          onClick={() => uiStore.setReaderPrefs({ paperTone: t.id })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                            padding: '5px 7px',
                            borderRadius: 7,
                            border:
                              prefs.paperTone === t.id
                                ? '1.5px solid var(--rs-accent)'
                                : '1px solid var(--rs-border)',
                            background: prefs.paperTone === t.id ? 'var(--rs-accent-soft)' : 'transparent',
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
                                background: t.swatch,
                                border: '1px solid rgba(128,128,128,0.35)',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          {ui.buttonDisplayMode !== 'icon' && (
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {t.label}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Scroll vs Two-Column Paging */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>翻页模式</span>
                    <div className="rs-segmented" style={{ padding: 2 }}>
                      <button
                        type="button"
                        className="rs-segmented-item"
                        data-active={prefs.pagingMode === 'scroll' ? 'true' : 'false'}
                        aria-label="纵向滚动"
                        title="纵向滚动阅读"
                        onClick={() => uiStore.setReaderPrefs({ pagingMode: 'scroll' })}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowDown" label="纵向滚动" size={11} />
                      </button>
                      <button
                        type="button"
                        className="rs-segmented-item"
                        data-active={prefs.pagingMode === 'columns' ? 'true' : 'false'}
                        aria-label="双栏翻页"
                        title="双栏翻页阅读"
                        onClick={() => uiStore.setReaderPrefs({ pagingMode: 'columns' })}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="columns" label="双栏翻页" size={11} />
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
              aria-label="双语对照翻译"
              onClick={() => {
                const next = !bilingualActive
                setBilingualActive(next)
                if (!next) setBilingualStatus({ loading: false, translatedCount: 0 })
              }}
              title="开启或关闭当前章节段落内嵌双语对照翻译（不破坏原文划线定位）"
              style={{ padding: '5px 9px', fontSize: 12 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="bilingual"
                label={
                  bilingualActive
                    ? bilingualStatus.loading
                      ? '翻译中…'
                      : bilingualStatus.translatedCount > 0
                        ? `双语 (${bilingualStatus.translatedCount})`
                        : '双语对照'
                    : '双语对照'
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
              aria-label="朗读全文"
              onClick={() => void handlePlayFullBookAudio()}
              title="使用 Edge TTS 语音或 AI 语音接口朗读当前书籍或章节"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="volume"
                label={loadingTts ? '准备音频…' : '朗读全文'}
                size={12.5}
              />
            </button>
          )}

          {isToolbarItemVisible(ui, 'reader-toolbar', 'notes') && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              aria-label={showSideCards ? '收起批注侧栏' : '展开批注侧栏'}
              title={showSideCards ? '收起右侧批注与查词侧栏' : '展开右侧批注与查词侧栏'}
              onClick={() => setShowSideCards((v) => !v)}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="highlights"
                label={showSideCards ? '收起批注' : `批注 (${doc?.highlights.length ?? 0})`}
                size={12.5}
              />
            </button>
          )}

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="reader-toolbar"
            title="阅读工具栏显隐"
            compact
            items={[
              { key: 'toc', label: '目录开关' },
              { key: 'autoMind', label: '生成导图' },
              { key: 'autoExcerptMind', label: '划词入导图' },
              { key: 'typography', label: 'Aa 排版设置' },
              { key: 'bilingual', label: '双语对照翻译' },
              { key: 'listen', label: '朗读全文' },
              { key: 'notes', label: '批注侧栏开关' },
            ]}
          />
        </div>
        </div>
      </div>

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
        <div data-rs-reader-paper="true" style={{ display: 'flex', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
          {!doc ? (
            <div className="rs-card" style={{ flex: 1, color: 'var(--rs-ink-3)' }}>
              正在加载阅读正文...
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
              showToc={showToc}
              focusQuote={ui.readerFocusQuote}
              onReloadDoc={() => loadDoc(doc.archive?.id || doc.notePath)}
              onReloadOverview={onReloadOverview}
              onExtractedBookText={(txt) => setLiveAuxPlainText({ label: 'PDF 节选', text: txt })}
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
