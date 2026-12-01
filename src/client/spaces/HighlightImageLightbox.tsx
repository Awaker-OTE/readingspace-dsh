import { useEffect } from 'react'
import type { ButtonDisplayMode, IconStyle, OptimizedHighlight } from '../../core/types.ts'
import { resolveRawFileUrl } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'

export interface HighlightImagePreviewData {
  src: string
  title: string
  subtitle?: string
  onJumpReader?: () => void
}

export function resolveHighlightImageSrc(h: Pick<OptimizedHighlight, 'meta'>): string | undefined {
  if (h.meta?.imageAssetPath) {
    return resolveRawFileUrl(h.meta.imageAssetPath)
  }
  return h.meta?.cropImageDataUrl || undefined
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

  if (!preview) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={preview.title || '涂鸦与摘录原图预览'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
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
                aria-label="定位阅读器原文"
                title="在阅读器中打开并定位至该页原文"
                onClick={() => {
                  const fn = preview.onJumpReader
                  onClose()
                  fn?.()
                }}
                style={{ padding: '4px 10px', fontSize: 11.5 }}
              >
                <RsBtnLabel mode={buttonDisplayMode} iconStyle={iconStyle} icon="reader" label="定位原文" size={12} />
              </button>
            )}
            <button
              type="button"
              className="rs-btn rs-btn-ghost"
              aria-label="关闭原图预览"
              title="关闭原图预览 (Esc)"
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
    </div>
  )
}
