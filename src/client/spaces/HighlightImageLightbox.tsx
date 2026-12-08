import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ButtonDisplayMode, IconStyle, OptimizedHighlight } from '../../core/types.ts'
import { getResolvedLocale, translate, useI18n } from '../../i18n/index.ts'
import { resolveRawFileUrl, rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import { primaryModifierLabel } from './shared-styles.ts'

export interface HighlightImagePreviewData {
  src: string
  title: string
  subtitle?: string
  onJumpReader?: () => void
}

export function resolveStoredMediaSrc(ref?: string | null): string {
  const clean = (ref || '').trim()
  if (!clean) return ''
  if (
    clean.startsWith('data:') ||
    clean.startsWith('blob:') ||
    clean.startsWith('http://') ||
    clean.startsWith('https://')
  ) {
    return clean
  }
  return resolveRawFileUrl(clean)
}

export function resolveHighlightImageSrc(h: Pick<OptimizedHighlight, 'meta'>): string | undefined {
  if (h.meta?.imageAssetPath) {
    return resolveRawFileUrl(h.meta.imageAssetPath)
  }
  if (h.meta?.cropImageDataUrl) {
    return h.meta.cropImageDataUrl
  }
  return undefined
}

export async function compressImageFileToDataUrl(file: File, maxEdge = 1440): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error(translate(getResolvedLocale(), 'highlights.lightbox.readFailed')))
    reader.readAsDataURL(file)
  })
  if (file.type === 'image/svg+xml' || typeof Image === 'undefined' || typeof document === 'undefined') {
    return rawUrl
  }
  return new Promise<string>((resolve) => {
    const img = new Image()
    img.onload = () => {
      const w = img.naturalWidth || img.width
      const h = img.naturalHeight || img.height
      if (!w || !h || (w <= maxEdge && h <= maxEdge && rawUrl.length < 420_000)) {
        resolve(rawUrl)
        return
      }
      const scale = Math.min(1, maxEdge / Math.max(w, h))
      const cw = Math.max(1, Math.round(w * scale))
      const ch = Math.max(1, Math.round(h * scale))
      const canvas = document.createElement('canvas')
      canvas.width = cw
      canvas.height = ch
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(rawUrl)
        return
      }
      ctx.drawImage(img, 0, 0, cw, ch)
      const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      resolve(canvas.toDataURL(mime, 0.86))
    }
    img.onerror = () => resolve(rawUrl)
    img.src = rawUrl
  })
}

export async function uploadClientImageFile(file: File, maxEdge = 1440): Promise<string> {
  const dataUrl = await compressImageFileToDataUrl(file, maxEdge)
  try {
    const res = await rsApi.uploadMediaAsset(dataUrl, file.type || undefined)
    if (res?.assetPath) return res.assetPath
  } catch {
    // Fallback to inline DataURL when offline or read-only vault
  }
  return dataUrl
}

export function extractClipboardImageFiles(e: React.ClipboardEvent): File[] {
  const items = e.clipboardData?.items
  if (!items) return []
  const files: File[] = []
  for (const item of Array.from(items)) {
    if (item.type.startsWith('image/')) {
      const f = item.getAsFile()
      if (f) files.push(f)
    }
  }
  return files
}

export function isWeReadDoodleHighlight(h: Pick<OptimizedHighlight, 'sourceKind' | 'meta'>): boolean {
  return Boolean(h.meta?.imageAssetPath || h.meta?.wereadDoodleUrl)
}

export function HighlightImageLightbox({
  preview,
  onClose,
  buttonDisplayMode,
  iconStyle,
}: {
  preview: HighlightImagePreviewData | null
  onClose: () => void
  buttonDisplayMode: ButtonDisplayMode
  iconStyle: IconStyle
}) {
  const { t } = useI18n()
  useEffect(() => {
    if (!preview) return undefined
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [preview, onClose])

  if (!preview || typeof document === 'undefined') return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={preview.title || t('highlights.lightbox.defaultDialogAria')}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10850,
        background: 'rgba(15, 23, 42, 0.78)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px 24px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 'min(1180px, 94vw)',
          maxHeight: '90vh',
          width: 'fit-content',
          background: 'var(--rs-surface)',
          border: '1px solid var(--rs-border-strong)',
          borderRadius: 12,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.42)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 14px',
            borderBottom: '1px solid var(--rs-border)',
            background: 'var(--rs-surface-subtle)',
          }}
        >
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--rs-ink-1)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {preview.title}
            </div>
            {preview.subtitle && (
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--rs-ink-3)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {preview.subtitle}
              </div>
            )}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {preview.onJumpReader && (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('highlights.lightbox.locateReaderAria')}
                title={t('highlights.lightbox.locateReaderTitle')}
                onClick={() => {
                  const fn = preview.onJumpReader
                  onClose()
                  fn?.()
                }}
                style={{ padding: '4px 10px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={buttonDisplayMode} iconStyle={iconStyle} icon="reader" label={t('highlights.lightbox.locateReaderLabel')} size={12} />
              </button>
            )}
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label={t('highlights.lightbox.closePreviewAria')}
              title={t('highlights.lightbox.closePreviewTitle')}
              onClick={onClose}
              style={{ padding: '5px 6px' }}
            >
              <RsIcon name="close" mode={iconStyle} size={14} />
            </button>
          </div>
        </div>

        <div
          style={{
            padding: 12,
            overflow: 'auto',
            background: '#f8f6f1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <img
            src={preview.src}
            alt={preview.title}
            style={{
              display: 'block',
              maxWidth: 'min(1140px, 90vw)',
              maxHeight: 'calc(86vh - 64px)',
              width: 'auto',
              height: 'auto',
              objectFit: 'contain',
              borderRadius: 6,
            }}
          />
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function MediaAttachmentStrip({
  images,
  title,
  subtitle,
  editable = false,
  thumbHeight = 68,
  buttonDisplayMode,
  iconStyle,
  onRemoveAt,
}: {
  images?: readonly string[]
  title: string
  subtitle?: string
  editable?: boolean
  thumbHeight?: number
  buttonDisplayMode: ButtonDisplayMode
  iconStyle: IconStyle
  onRemoveAt?: (index: number) => void
}) {
  const { t } = useI18n()
  const [preview, setPreview] = useState<HighlightImagePreviewData | null>(null)
  if (!images || images.length === 0) return null

  return (
    <>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          alignItems: 'center',
        }}
      >
        {images.map((rawRef, idx) => {
          const src = resolveStoredMediaSrc(rawRef)
          if (!src) return null
          return (
            <div
              key={`${rawRef.slice(0, 48)}-${idx}`}
              style={{
                position: 'relative',
                display: 'inline-flex',
                borderRadius: 8,
                overflow: 'hidden',
                border: '1px solid var(--rs-border)',
                background: 'var(--rs-surface-subtle)',
              }}
            >
              <button
                type="button"
                aria-label={t('highlights.lightbox.viewAttachmentAria', { index: idx + 1 })}
                title={t('highlights.lightbox.clickToZoomTitle')}
                onClick={(e) => {
                  e.stopPropagation()
                  const countText = t('highlights.lightbox.imageCountIndex', { current: idx + 1, total: images.length })
                  setPreview({
                    src,
                    title,
                    subtitle: images.length > 1 ? `${subtitle ? `${subtitle} · ` : ''}${countText}` : subtitle,
                  })
                }}
                style={{
                  padding: 0,
                  margin: 0,
                  border: 'none',
                  background: 'transparent',
                  cursor: 'zoom-in',
                  display: 'block',
                }}
              >
                <img
                  src={src}
                  alt={t('highlights.lightbox.attachmentAlt', { title, index: idx + 1 })}
                  loading="lazy"
                  style={{
                    display: 'block',
                    height: thumbHeight,
                    maxWidth: 168,
                    width: 'auto',
                    objectFit: 'cover',
                  }}
                />
              </button>
              {editable && onRemoveAt && (
                <button
                  type="button"
                  aria-label={t('highlights.lightbox.removeAttachmentAria', { index: idx + 1 })}
                  title={t('highlights.lightbox.removeAttachmentTitle')}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemoveAt(idx)
                  }}
                  style={{
                    position: 'absolute',
                    top: 3,
                    right: 3,
                    width: 18,
                    height: 18,
                    padding: 0,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(15, 23, 42, 0.72)',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <RsIcon name="close" mode={iconStyle} size={10.5} />
                </button>
              )}
            </div>
          )
        })}
      </div>

      <HighlightImageLightbox
        preview={preview}
        onClose={() => setPreview(null)}
        buttonDisplayMode={buttonDisplayMode}
        iconStyle={iconStyle}
      />
    </>
  )
}

export function MediaUploadButton({
  buttonDisplayMode,
  iconStyle,
  label,
  compact = false,
  onUploaded,
  onError,
}: {
  buttonDisplayMode: ButtonDisplayMode
  iconStyle: IconStyle
  label?: string
  compact?: boolean
  onUploaded: (assetPaths: string[]) => void
  onError?: (msg: string) => void
}) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)
  const resolvedLabel = label ?? t('highlights.lightbox.imageDefaultLabel')

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length === 0) return
          setUploading(true)
          void Promise.all(files.map((f) => uploadClientImageFile(f)))
            .then((paths) => {
              onUploaded(paths.filter(Boolean))
            })
            .catch((err) => {
              onError?.(err instanceof Error ? err.message : t('highlights.lightbox.uploadFailed'))
            })
            .finally(() => {
              setUploading(false)
            })
        }}
      />
      <button
        type="button"
        className="rs-btn rs-btn-ghost"
        disabled={uploading}
        aria-label={t('highlights.lightbox.addImageAria')}
        title={t('highlights.lightbox.uploadTitle', { mod: primaryModifierLabel() })}
        onClick={(e) => {
          e.stopPropagation()
          inputRef.current?.click()
        }}
        style={compact ? { height: 25, padding: '0 7px', fontSize: 11.5 } : { padding: '4px 8px', fontSize: 11.5 }}
      >
        <RsBtnLabel
          mode={buttonDisplayMode}
          iconStyle={iconStyle}
          icon="crop"
          label={uploading ? t('highlights.lightbox.uploadingLabel') : resolvedLabel}
          size={11.5}
        />
      </button>
    </>
  )
}
