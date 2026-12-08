import { useEffect, useState, useSyncExternalStore } from 'react'
import { useI18n } from '../../i18n/index.ts'
import { RsBtnLabel, RsIcon, SpaceIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'

const PLUGIN_VERSION = '0.6.0'
const OFFICIAL_SITE_URL = 'https://readingspace.pages.dev'
const GITHUB_REPO_URL = 'https://github.com/Awaker-OTE/readingspace-dsh'
const GITHUB_ISSUES_URL = 'https://github.com/Awaker-OTE/readingspace-dsh/issues'
const CHROME_STORE_URL =
  'https://chromewebstore.google.com/search/ReadingSpace%20Web?hl=zh-CN&utm_source=ext_sidebar'

const SUPPORT_QQ_NUMBER = '1799366953'
const XHS_ACCOUNT_ID = '94380623912'
const SOCIAL_ACCOUNT_NAME = '觉醒修炼' // i18n-ignore: official social account handle
const CONTACT_EMAIL = 'awakerote@gmail.com'
/** Optional sponsorship configuration: fill URL or QR asset path to enable automatically. */
const SPONSOR_AFDIAN_URL = ''
const SPONSOR_QR_IMAGE_URL = ''

const ASSET_LOGO_URL = '/readingspace/assets/about/reading-space-logo.svg'
const ASSET_QQ_QR_URL = '/readingspace/assets/about/qq-contact.jpg'
const ASSET_XHS_QR_URL = '/readingspace/assets/about/xhs-qrcode.png'
const ASSET_XHS_LOGO_URL = '/readingspace/assets/about/logo-xiaohongshu.svg'
const ASSET_BILIBILI_LOGO_URL = '/readingspace/assets/about/logo-bilibili.svg'

interface PlatformItem {
  key: string
  name: string
  badge?: string
  current?: boolean
  desc: string
  href?: string
  linkLabel?: string
}

interface QrPreviewModalState {
  title: string
  subtitle: string
  imageUrl: string
  copyValue: string
  copyLabel: string
}

export async function copyTextToClipboard(value: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  if (typeof document === 'undefined') {
    throw new Error('Clipboard unavailable')
  }
  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const ok = document.execCommand('copy')
  textarea.remove()
  if (!ok) throw new Error('Copy command failed')
}

export function AboutAndContactSection({ uiStore }: { uiStore: ReadingSpaceUiStore }) {
  const { t } = useI18n()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [previewQr, setPreviewQr] = useState<QrPreviewModalState | null>(null)

  const platforms: readonly PlatformItem[] = [
    {
      key: 'dsh',
      name: 'DeepSeek Harness (DSH)',
      badge: t('about.brand.currentBadge'),
      current: true,
      desc: t('about.brand.dshDesc'),
      href: GITHUB_REPO_URL,
      linkLabel: t('about.brand.dshLinkLabel'),
    },
    {
      key: 'obsidian',
      name: 'Obsidian',
      desc: t('about.brand.obsidianDesc'),
      href: `${OFFICIAL_SITE_URL}/obsidian/`,
      linkLabel: t('about.brand.obsidianLinkLabel'),
    },
    {
      key: 'web',
      name: t('about.brand.webExtName'),
      desc: t('about.brand.webExtDesc'),
      href: CHROME_STORE_URL,
      linkLabel: 'Chrome Web Store',
    },
    {
      key: 'mn',
      name: 'MarginNote 4',
      desc: t('about.brand.mnDesc'),
      href: `${OFFICIAL_SITE_URL}/mn/`,
      linkLabel: t('about.brand.mnLinkLabel'),
    },
  ]

  useEffect(() => {
    if (!previewQr || typeof window === 'undefined') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewQr(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewQr])

  const handleCopy = async (key: string, value: string, successLabel: string) => {
    try {
      await copyTextToClipboard(value)
      setCopiedKey(key)
      uiStore.showToast(t('about.contact.copyToast', { label: successLabel, value }))
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 1800)
    } catch {
      uiStore.showToast(t('about.contact.copyFailedToast', { value }))
    }
  }

  return (
    <div data-testid="settings-about-contact-section" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* 1. Brand Hero & Four-Platform Ecosystem Matrix */}
      <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 11,
                border: '1px solid var(--rs-border)',
                background: 'var(--rs-surface-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                overflow: 'hidden',
                padding: 5,
              }}
            >
              <img
                src={ASSET_LOGO_URL}
                alt={t('about.brand.logoAlt')}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 16.5, fontWeight: 700, color: 'var(--rs-ink-1)', letterSpacing: '-0.01em' }}>
                  ReadingSpace
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'var(--rs-accent-soft)',
                    color: 'var(--rs-accent)',
                    border: '1px solid var(--rs-border)',
                  }}
                >
                  for DeepSeek Harness · v{PLUGIN_VERSION}
                </span>
                <span
                  title={t('about.brand.licenseTooltip')}
                  style={{
                    fontSize: 11,
                    color: 'var(--rs-ink-3)',
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'var(--rs-surface-subtle)',
                    border: '1px solid var(--rs-border)',
                  }}
                >
                  Source-Available
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3 }}>
                {t('about.brand.subtitle')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <a
              href={OFFICIAL_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn"
              aria-label={t('about.brand.officialSiteLabel')}
              title={t('about.brand.officialSiteTitle')}
              style={{ textDecoration: 'none' }}
              data-testid="about-link-official-site"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="globe"
                label={t('about.brand.officialSiteLabel')}
                size={13}
              />
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn"
              aria-label={t('about.brand.githubRepoAria')}
              title={t('about.brand.githubRepoTitle')}
              style={{ textDecoration: 'none' }}
              data-testid="about-link-github-repo"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label={t('about.brand.githubRepoShort')}
                size={13}
              />
            </a>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn rs-btn-primary"
              aria-label={t('about.brand.issuesLabel')}
              title={t('about.brand.issuesTitle')}
              style={{ textDecoration: 'none' }}
              data-testid="about-link-github-issues"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="messageSquare"
                label={t('about.brand.issuesLabel')}
                size={13}
              />
            </a>
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--rs-ink-2)', lineHeight: 1.65 }}>
          {t('about.brand.introPrefix')}
          <strong style={{ color: 'var(--rs-ink-1)' }}>DeepSeek Harness (DSH)</strong>,{' '}
          <strong style={{ color: 'var(--rs-ink-1)' }}>Obsidian</strong>,{' '}
          <strong style={{ color: 'var(--rs-ink-1)' }}>{t('about.brand.platformWebName')}</strong>
          {t('about.brand.introAnd')}
          <strong style={{ color: 'var(--rs-ink-1)' }}>MarginNote 4</strong>
          {t('about.brand.introSuffix')}
        </div>

        {/* 4-Platform Ecosystem Grid */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--rs-ink-1)' }}>
            {t('about.brand.matrixTitle')}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 10,
            }}
          >
            {platforms.map((platform) => (
              <div
                key={platform.key}
                data-testid={`about-platform-card-${platform.key}`}
                style={{
                  padding: '11px 13px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: platform.current ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                  background: platform.current ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 7,
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--rs-ink-1)' }}>{platform.name}</span>
                    {platform.badge && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          padding: '1px 7px',
                          borderRadius: 999,
                          background: 'var(--rs-accent)',
                          color: '#fff',
                          flexShrink: 0,
                        }}
                      >
                        {platform.badge}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>{platform.desc}</div>
                </div>

                {platform.href && (
                  <a
                    href={platform.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={platform.linkLabel || platform.href}
                    title={platform.linkLabel || platform.href}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--rs-accent)',
                      textDecoration: 'none',
                      alignSelf: 'flex-start',
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="arrowUpRight"
                      label={platform.linkLabel || platform.href}
                      iconPosition="right"
                      size={11.5}
                    />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Interoperability Status Banner */}
        <div
          style={{
            padding: '10px 13px',
            borderRadius: 'var(--rs-radius-ctrl)',
            borderLeft: '3px solid var(--rs-accent)',
            borderTop: '1px solid var(--rs-border)',
            borderRight: '1px solid var(--rs-border)',
            borderBottom: '1px solid var(--rs-border)',
            background: 'var(--rs-surface-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--rs-ink-1)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <SpaceIcon uiStore={uiStore} name="link" size={13} />
            <span>{t('about.brand.interopTitle')}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>
            {t('about.brand.interopDesc')}
          </div>
        </div>
      </section>

      {/* 2. Contact & Social QR Cards (QQ Support + Xiaohongshu & Bilibili) */}
      <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <SpaceIcon uiStore={uiStore} name="info" size={15.5} />
            <span>{t('about.contact.sectionTitle')}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
            {t('about.contact.sectionHint')}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 12,
          }}
        >
          {/* Card A: QQ Support & Feedback */}
          <div
            data-testid="about-qq-support-card"
            style={{
              padding: 14,
              borderRadius: 'var(--rs-radius-card)',
              border: '1px solid var(--rs-border)',
              background: 'var(--rs-surface-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              aria-label={t('about.contact.qqQrAria')}
              onClick={() =>
                setPreviewQr({
                  title: t('about.contact.qqQrModalTitle'),
                  subtitle: t('about.contact.qqQrModalSubtitle', { qq: SUPPORT_QQ_NUMBER }),
                  imageUrl: ASSET_QQ_QR_URL,
                  copyValue: SUPPORT_QQ_NUMBER,
                  copyLabel: t('about.contact.qqCopyLabel'),
                })
              }
              title={t('about.contact.qqQrTitle')}
              style={{
                position: 'relative',
                width: 128,
                height: 128,
                padding: 0,
                borderRadius: 10,
                border: '1px solid var(--rs-border)',
                background: '#ffffff',
                overflow: 'hidden',
                cursor: 'zoom-in',
                flexShrink: 0,
              }}
            >
              <img
                src={ASSET_QQ_QR_URL}
                alt={t('about.contact.qqQrAlt')}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center 53%',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  right: 5,
                  bottom: 5,
                  padding: '2px 6px',
                  borderRadius: 6,
                  background: 'rgba(15, 23, 42, 0.72)',
                  color: '#ffffff',
                  fontSize: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="zoomIn"
                  label={t('about.contact.zoomShort')}
                  size={10.5}
                />
              </span>
            </button>

            <div style={{ flex: '1 1 160px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--rs-ink-1)' }}>
                {t('about.contact.qqCardTitle')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
                {t('about.contact.qqCardDesc')}
              </div>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  fontFamily: 'var(--rs-font-mono)',
                  color: 'var(--rs-ink-1)',
                  userSelect: 'text',
                }}
              >
                QQ: {SUPPORT_QQ_NUMBER}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 2 }}>
                <button
                  type="button"
                  data-testid="about-copy-qq-btn"
                  className="rs-btn rs-btn-primary"
                  aria-label={t('about.contact.qqCopyLabel')}
                  title={t('about.contact.qqCopyTitle')}
                  onClick={() => void handleCopy('qq', SUPPORT_QQ_NUMBER, t('about.contact.qqCopiedToast'))}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={copiedKey === 'qq' ? 'check' : 'copy'}
                    label={copiedKey === 'qq' ? t('about.contact.qqCopiedLabel') : t('about.contact.qqCopyLabel')}
                    size={12.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn"
                  aria-label={t('about.contact.qqPreviewAria')}
                  title={t('about.contact.qqPreviewTitle')}
                  onClick={() =>
                    setPreviewQr({
                      title: t('about.contact.qqQrModalTitle'),
                      subtitle: t('about.contact.qqQrModalSubtitle', { qq: SUPPORT_QQ_NUMBER }),
                      imageUrl: ASSET_QQ_QR_URL,
                      copyValue: SUPPORT_QQ_NUMBER,
                      copyLabel: t('about.contact.qqCopyLabel'),
                    })
                  }
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="zoomIn"
                    label={t('about.contact.qqPreviewLabel')}
                    size={12.5}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Card B: Xiaohongshu & Bilibili */}
          <div
            data-testid="about-social-xhs-bilibili-card"
            style={{
              padding: 14,
              borderRadius: 'var(--rs-radius-card)',
              border: '1px solid var(--rs-border)',
              background: 'var(--rs-surface-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              aria-label={t('about.contact.xhsQrAria')}
              onClick={() =>
                setPreviewQr({
                  title: t('about.contact.xhsQrModalTitle', { name: SOCIAL_ACCOUNT_NAME }),
                  subtitle: t('about.contact.xhsQrModalSubtitle', {
                    id: XHS_ACCOUNT_ID,
                    name: SOCIAL_ACCOUNT_NAME,
                  }),
                  imageUrl: ASSET_XHS_QR_URL,
                  copyValue: XHS_ACCOUNT_ID,
                  copyLabel: t('about.contact.xhsCopyLabel'),
                })
              }
              title={t('about.contact.xhsQrTitle')}
              style={{
                position: 'relative',
                width: 128,
                height: 128,
                padding: 6,
                borderRadius: 10,
                border: '1px solid var(--rs-border)',
                background: '#ffffff',
                overflow: 'hidden',
                cursor: 'zoom-in',
                flexShrink: 0,
              }}
            >
              <img
                src={ASSET_XHS_QR_URL}
                alt={t('about.contact.xhsQrAlt')}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  right: 5,
                  bottom: 5,
                  padding: '2px 6px',
                  borderRadius: 6,
                  background: 'rgba(15, 23, 42, 0.72)',
                  color: '#ffffff',
                  fontSize: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="zoomIn"
                  label={t('about.contact.zoomShort')}
                  size={10.5}
                />
              </span>
            </button>

            <div style={{ flex: '1 1 160px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '3px 8px',
                    borderRadius: 8,
                    background: 'var(--rs-surface)',
                    border: '1px solid var(--rs-border)',
                  }}
                >
                  <img
                    src={ASSET_XHS_LOGO_URL}
                    alt={t('about.contact.socialPlatformXhs')}
                    style={{ width: 18, height: 18, objectFit: 'contain', display: 'block' }}
                  />
                  <img
                    src={ASSET_BILIBILI_LOGO_URL}
                    alt="Bilibili"
                    style={{ width: 18, height: 18, objectFit: 'contain', display: 'block' }}
                  />
                </span>
                <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--rs-ink-1)' }}>{SOCIAL_ACCOUNT_NAME}</span>
              </div>

              <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
                {t('about.contact.xhsCardDesc')}
              </div>

              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  fontFamily: 'var(--rs-font-mono)',
                  color: 'var(--rs-ink-1)',
                  userSelect: 'text',
                }}
              >
                {t('about.contact.xhsIdLabel', { id: XHS_ACCOUNT_ID })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 2 }}>
                <button
                  type="button"
                  data-testid="about-copy-xhs-btn"
                  className="rs-btn rs-btn-primary"
                  aria-label={t('about.contact.xhsCopyLabel')}
                  title={t('about.contact.xhsCopyTitle')}
                  onClick={() => void handleCopy('xhs', XHS_ACCOUNT_ID, t('about.contact.xhsCopiedToast'))}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={copiedKey === 'xhs' ? 'check' : 'copy'}
                    label={copiedKey === 'xhs' ? t('about.contact.xhsCopiedLabel') : t('about.contact.xhsCopyLabel')}
                    size={12.5}
                  />
                </button>
                <button
                  type="button"
                  data-testid="about-copy-account-name-btn"
                  className="rs-btn"
                  aria-label={t('about.contact.accountCopyLabel')}
                  onClick={() => void handleCopy('account', SOCIAL_ACCOUNT_NAME, t('about.contact.accountCopiedToast'))}
                  title={t('about.contact.accountCopyTitle', { name: SOCIAL_ACCOUNT_NAME })}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={copiedKey === 'account' ? 'check' : 'copy'}
                    label={
                      copiedKey === 'account'
                        ? t('about.contact.accountCopiedLabel')
                        : t('about.contact.accountCopyLabel')
                    }
                    size={12.5}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Official Support Email Strip */}
        <div
          data-testid="about-email-contact-bar"
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--rs-radius-ctrl)',
            border: '1px solid var(--rs-border)',
            background: 'var(--rs-surface-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: 'var(--rs-accent-soft)',
                color: 'var(--rs-accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <SpaceIcon uiStore={uiStore} name="mail" size={15.5} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                {t('about.contact.emailHeading')} ·{' '}
                <span style={{ fontFamily: 'var(--rs-font-mono)', userSelect: 'text' }}>{CONTACT_EMAIL}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 1 }}>
                {t('about.contact.emailDesc')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="about-copy-email-btn"
              className="rs-btn"
              aria-label={t('about.contact.emailCopyAria')}
              title={t('about.contact.emailCopyTitle')}
              onClick={() => void handleCopy('email', CONTACT_EMAIL, t('about.contact.emailCopiedToast'))}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={copiedKey === 'email' ? 'check' : 'copy'}
                label={copiedKey === 'email' ? t('about.contact.emailCopiedLabel') : t('about.contact.emailCopyLabel')}
                size={12.5}
              />
            </button>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="rs-btn"
              aria-label={t('about.contact.emailSendLabel')}
              title={t('about.contact.emailSendTitle', { email: CONTACT_EMAIL })}
              style={{ textDecoration: 'none' }}
              data-testid="about-mailto-btn"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="mail"
                label={t('about.contact.emailSendLabel')}
                size={12.5}
              />
            </a>
          </div>
        </div>

        {/* Support Author Strip (Afdian & Reward Placeholder) */}
        <div
          data-testid="about-sponsor-support-bar"
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--rs-radius-ctrl)',
            border: '1px solid var(--rs-border)',
            background: 'var(--rs-surface-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 240px' }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: 'var(--rs-accent-soft)',
                color: 'var(--rs-accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <SpaceIcon uiStore={uiStore} name="heart" size={15.5} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                  {t('about.contact.sponsorTitle')}
                </span>
                {!SPONSOR_AFDIAN_URL.trim() && !SPONSOR_QR_IMAGE_URL.trim() && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: '1px 7px',
                      borderRadius: 999,
                      background: 'var(--rs-surface)',
                      color: 'var(--rs-ink-3)',
                      border: '1px solid var(--rs-border)',
                    }}
                  >
                    {t('about.contact.sponsorComingSoon')}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 1, lineHeight: 1.45 }}>
                {SPONSOR_AFDIAN_URL.trim() || SPONSOR_QR_IMAGE_URL.trim()
                  ? t('about.contact.sponsorActiveDesc')
                  : t('about.contact.sponsorPendingDesc')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {SPONSOR_AFDIAN_URL.trim() ? (
              <a
                href={SPONSOR_AFDIAN_URL.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="rs-btn rs-btn-primary"
                aria-label={t('about.contact.sponsorAfdianAria')}
                title={t('about.contact.sponsorAfdianTitle')}
                style={{ textDecoration: 'none' }}
                data-testid="about-sponsor-afdian-link"
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="heart"
                  label={t('about.contact.sponsorAfdianLabel')}
                  size={12.5}
                />
              </a>
            ) : (
              <button
                type="button"
                className="rs-btn"
                data-testid="about-sponsor-afdian-placeholder-btn"
                aria-label={t('about.contact.sponsorPendingAria')}
                title={t('about.contact.sponsorPendingTitle')}
                onClick={() => uiStore.showToast(t('about.contact.sponsorPendingToast'))}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="heart"
                  label={t('about.contact.sponsorPendingLabel')}
                  size={12.5}
                />
              </button>
            )}

            {SPONSOR_QR_IMAGE_URL.trim() && (
              <button
                type="button"
                className="rs-btn"
                data-testid="about-sponsor-qr-btn"
                aria-label={t('about.contact.sponsorQrAria')}
                title={t('about.contact.sponsorQrTitle')}
                onClick={() =>
                  setPreviewQr({
                    title: t('about.contact.sponsorQrModalTitle'),
                    subtitle: t('about.contact.sponsorQrModalSubtitle'),
                    imageUrl: SPONSOR_QR_IMAGE_URL.trim(),
                    copyValue: CONTACT_EMAIL,
                    copyLabel: t('about.contact.emailCopyFullLabel'),
                  })
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="qrcode"
                  label={t('about.contact.sponsorQrLabel')}
                  size={12.5}
                />
              </button>
            )}

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn"
              aria-label={t('about.contact.sponsorStarAria')}
              title={t('about.contact.sponsorStarTitle')}
              style={{ textDecoration: 'none' }}
              data-testid="about-sponsor-star-btn"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label={t('about.contact.sponsorStarLabel')}
                size={12.5}
              />
            </a>
          </div>
        </div>
      </section>

      {/* High-Resolution QR Lightbox Preview Modal */}
      {previewQr && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewQr.title}
          onClick={() => setPreviewQr(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.62)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(380px, 92vw)',
              maxHeight: '88vh',
              borderRadius: 16,
              border: '1px solid var(--rs-border)',
              background: 'var(--rs-surface, #ffffff)',
              color: 'var(--rs-ink-1)',
              boxShadow: '0 22px 50px rgba(0, 0, 0, 0.32)',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 700, minWidth: 0 }}>{previewQr.title}</div>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                onClick={() => setPreviewQr(null)}
                aria-label={t('about.contact.qrCloseAria')}
                title={t('about.contact.qrCloseAria')}
                style={{ padding: '4px 6px' }}
              >
                <RsIcon name="close" mode={ui.iconStyle} size={13.5} />
              </button>
            </div>

            <div
              style={{
                width: '100%',
                maxHeight: '62vh',
                borderRadius: 12,
                background: '#ffffff',
                border: '1px solid var(--rs-border)',
                padding: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <img
                src={previewQr.imageUrl}
                alt={previewQr.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '58vh',
                  objectFit: 'contain',
                  display: 'block',
                  borderRadius: 8,
                }}
              />
            </div>

            <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', textAlign: 'center', lineHeight: 1.5 }}>
              {previewQr.subtitle}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                aria-label={previewQr.copyLabel}
                title={previewQr.copyLabel}
                onClick={() => void handleCopy('modal', previewQr.copyValue, t('about.contact.copiedClipboard'))}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={copiedKey === 'modal' ? 'check' : 'copy'}
                  label={copiedKey === 'modal' ? t('common.action.copied') : previewQr.copyLabel}
                  size={12.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn"
                aria-label={t('about.contact.modalCloseAria')}
                title={t('about.contact.modalCloseAria')}
                onClick={() => setPreviewQr(null)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="close"
                  label={t('common.action.close')}
                  size={12.5}
                />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
