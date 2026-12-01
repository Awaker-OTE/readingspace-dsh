import { useEffect, useState, useSyncExternalStore } from 'react'
import { RsBtnLabel, RsIcon, SpaceIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'

const PLUGIN_VERSION = '0.5.0'
const OFFICIAL_SITE_URL = 'https://readingspace.pages.dev'
const GITHUB_REPO_URL = 'https://github.com/Awaker-OTE/readingspace-dsh'
const GITHUB_ISSUES_URL = 'https://github.com/Awaker-OTE/readingspace-dsh/issues'
const CHROME_STORE_URL =
  'https://chromewebstore.google.com/search/ReadingSpace%20Web?hl=zh-CN&utm_source=ext_sidebar'

const SUPPORT_QQ_NUMBER = '1799366953'
const XHS_ACCOUNT_ID = '94380623912'
const SOCIAL_ACCOUNT_NAME = '觉醒修炼'
const CONTACT_EMAIL = 'awakerote@gmail.com'
/** 支持作者占位配置：注册爱发电或准备赞赏码后填入对应 URL / 资源路径即可自动启用 */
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

const READINGSPACE_PLATFORMS: readonly PlatformItem[] = [
  {
    key: 'dsh',
    name: 'DeepSeek Harness (DSH)',
    badge: '当前端',
    current: true,
    desc: 'AI 对话伴读、可视化回复图表、独立藏书文献库（PDF / EPUB / MD / 网页剪藏）、智能摘录卡片、速记板、思维导图、Edge/云端语音与本地多端接收中枢',
    href: GITHUB_REPO_URL,
    linkLabel: 'GitHub 源码仓库',
  },
  {
    key: 'obsidian',
    name: 'Obsidian',
    desc: '知识库沉淀中枢、智能阅读、双向链接组织、深度回顾与本地连接服务',
    href: `${OFFICIAL_SITE_URL}/obsidian/`,
    linkLabel: '了解 Obsidian 版',
  },
  {
    key: 'web',
    name: 'Web 浏览器扩展',
    desc: '网页划词、批注、剪藏、AI 页面摘录与跨端知识同步',
    href: CHROME_STORE_URL,
    linkLabel: 'Chrome Web Store',
  },
  {
    key: 'mn',
    name: 'MarginNote 4',
    desc: '深度文献精读、摘录卡片回写、选区工具栏、桥接朗读与跨端输出',
    href: `${OFFICIAL_SITE_URL}/mn/`,
    linkLabel: '了解 MarginNote 版',
  },
]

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
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [previewQr, setPreviewQr] = useState<QrPreviewModalState | null>(null)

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
      uiStore.showToast(`${successLabel}：${value}`)
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 1800)
    } catch {
      uiStore.showToast(`复制失败，请手动复制：${value}`)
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
                alt="ReadingSpace 正式 Logo"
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
                  title="源码公开可审阅 · 个人与非商业研究免费使用 · 未经书面许可禁止商用与二次分发"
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
                阅读，尽在空间 · Every Read Has Its Space · 作者 AwakerOTE
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <a
              href={OFFICIAL_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn"
              aria-label="ReadingSpace 官网"
              title="访问 ReadingSpace 官方网站"
              style={{ textDecoration: 'none' }}
              data-testid="about-link-official-site"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="globe"
                label="ReadingSpace 官网"
                size={13}
              />
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn"
              aria-label="GitHub 源码仓库"
              title="访问 GitHub 源码仓库"
              style={{ textDecoration: 'none' }}
              data-testid="about-link-github-repo"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label="GitHub 仓库"
                size={13}
              />
            </a>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn rs-btn-primary"
              aria-label="问题反馈 (Issues)"
              title="前往 GitHub Issues 提交问题或建议"
              style={{ textDecoration: 'none' }}
              data-testid="about-link-github-issues"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="messageSquare"
                label="问题反馈 (Issues)"
                size={13}
              />
            </a>
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--rs-ink-2)', lineHeight: 1.65 }}>
          ReadingSpace 是围绕深度阅读、摘录批注、思考连接与知识沉淀打造的四端协同插件家族，支持{' '}
          <strong style={{ color: 'var(--rs-ink-1)' }}>DeepSeek Harness (DSH)</strong>、
          <strong style={{ color: 'var(--rs-ink-1)' }}>Obsidian</strong>、
          <strong style={{ color: 'var(--rs-ink-1)' }}>Web 浏览器</strong> 与{' '}
          <strong style={{ color: 'var(--rs-ink-1)' }}>MarginNote 4</strong> 四个平台。四端配合后，多格式精读、划词批注、网页剪藏、导图推演、语音伴读与 AI 深度研讨可以自然汇入同一套知识工作流。
        </div>

        {/* 4-Platform Ecosystem Grid */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--rs-ink-1)' }}>四端知识工作流矩阵</div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 10,
            }}
          >
            {READINGSPACE_PLATFORMS.map((platform) => (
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
            <span>四端互通进展</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>
            Web 浏览器扩展与 Obsidian 已实现同步互通；MarginNote 与 Obsidian 同步持续推进中；DSH 版既可作为零依赖独立书库使用，也已支持扫描导入本地 Obsidian 知识库、开启本地桥接服务接收 Web 扩展 / MarginNote 4 推送，以及双向联动滴答清单。
          </div>
        </div>
      </section>

      {/* 2. Contact & Social QR Cards (QQ Support + Xiaohongshu & Bilibili) */}
      <section className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <SpaceIcon uiStore={uiStore} name="info" size={15.5} />
            <span>联系作者、反馈支持与社媒账号</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 2 }}>
            点击任意二维码可弹出高清大图扫码；四个平台共用以下官方反馈与社交媒体渠道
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
              aria-label="放大查看完整 QQ 联系二维码名片"
              onClick={() =>
                setPreviewQr({
                  title: '反馈与支持 · Awaker QQ 联系二维码',
                  subtitle: `QQ: ${SUPPORT_QQ_NUMBER}（问题反馈、功能建议与合作交流）`,
                  imageUrl: ASSET_QQ_QR_URL,
                  copyValue: SUPPORT_QQ_NUMBER,
                  copyLabel: '复制 QQ 号',
                })
              }
              title="点击放大查看完整 QQ 联系二维码名片"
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
                alt="Awaker QQ 联系二维码"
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
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomIn" label="放大" size={10.5} />
              </span>
            </button>

            <div style={{ flex: '1 1 160px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--rs-ink-1)' }}>反馈与支持</div>
              <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.5 }}>
                用于问题反馈、功能建议与合作交流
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
                  aria-label="复制 QQ 号"
                  title="复制 QQ 号到剪贴板"
                  onClick={() => void handleCopy('qq', SUPPORT_QQ_NUMBER, 'QQ 号已复制')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={copiedKey === 'qq' ? 'check' : 'copy'}
                    label={copiedKey === 'qq' ? '已复制 QQ 号' : '复制 QQ 号'}
                    size={12.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn"
                  aria-label="预览 QQ 名片二维码"
                  title="放大预览 QQ 名片二维码"
                  onClick={() =>
                    setPreviewQr({
                      title: '反馈与支持 · Awaker QQ 联系二维码',
                      subtitle: `QQ: ${SUPPORT_QQ_NUMBER}（问题反馈、功能建议与合作交流）`,
                      imageUrl: ASSET_QQ_QR_URL,
                      copyValue: SUPPORT_QQ_NUMBER,
                      copyLabel: '复制 QQ 号',
                    })
                  }
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="zoomIn"
                    label="预览名片"
                    size={12.5}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Card B: Xiaohongshu & Bilibili (`觉醒修炼`) */}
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
              aria-label="放大查看小红书二维码"
              onClick={() =>
                setPreviewQr({
                  title: `小红书二维码 · ${SOCIAL_ACCOUNT_NAME}`,
                  subtitle: `小红书号: ${XHS_ACCOUNT_ID} · Bilibili 同名账号「${SOCIAL_ACCOUNT_NAME}」`,
                  imageUrl: ASSET_XHS_QR_URL,
                  copyValue: XHS_ACCOUNT_ID,
                  copyLabel: '复制小红书号',
                })
              }
              title="点击放大查看小红书二维码"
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
                alt="小红书二维码"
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
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="zoomIn" label="放大" size={10.5} />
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
                    alt="小红书"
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
                小红书与 Bilibili 同名更新：多端工作流演示、版本动态与深度阅读技巧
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
                小红书号: {XHS_ACCOUNT_ID}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 2 }}>
                <button
                  type="button"
                  data-testid="about-copy-xhs-btn"
                  className="rs-btn rs-btn-primary"
                  aria-label="复制小红书号"
                  title="复制小红书号到剪贴板"
                  onClick={() => void handleCopy('xhs', XHS_ACCOUNT_ID, '小红书号已复制')}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={copiedKey === 'xhs' ? 'check' : 'copy'}
                    label={copiedKey === 'xhs' ? '已复制小红书号' : '复制小红书号'}
                    size={12.5}
                  />
                </button>
                <button
                  type="button"
                  data-testid="about-copy-account-name-btn"
                  className="rs-btn"
                  aria-label="复制账号名"
                  onClick={() => void handleCopy('account', SOCIAL_ACCOUNT_NAME, '账号名已复制')}
                  title="复制账号名「觉醒修炼」以便在 Bilibili 或小红书搜索"
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={copiedKey === 'account' ? 'check' : 'copy'}
                    label={copiedKey === 'account' ? '已复制账号名' : '复制账号名'}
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
                正式联系邮箱 ·{' '}
                <span style={{ fontFamily: 'var(--rs-font-mono)', userSelect: 'text' }}>{CONTACT_EMAIL}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 1 }}>
                安装配置、使用交流、跨端授权咨询与隐私相关问题欢迎发送邮件联系
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="about-copy-email-btn"
              className="rs-btn"
              aria-label="复制邮箱地址"
              title="复制联系邮箱地址"
              onClick={() => void handleCopy('email', CONTACT_EMAIL, '联系邮箱已复制')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon={copiedKey === 'email' ? 'check' : 'copy'}
                label={copiedKey === 'email' ? '已复制邮箱' : '复制邮箱'}
                size={12.5}
              />
            </button>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="rs-btn"
              aria-label="发送邮件"
              title={`使用默认邮件客户端写信至 ${CONTACT_EMAIL}`}
              style={{ textDecoration: 'none' }}
              data-testid="about-mailto-btn"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="mail"
                label="发送邮件"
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
                  支持作者 · 爱发电与打赏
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
                    即将开放
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 1, lineHeight: 1.45 }}>
                {SPONSOR_AFDIAN_URL.trim() || SPONSOR_QR_IMAGE_URL.trim()
                  ? '个人与非商业研究免费使用；如果 ReadingSpace 对你有帮助，欢迎通过爱发电或赞赏支持持续迭代'
                  : '个人与非商业研究免费使用；爱发电赞助通道筹备中，当前欢迎先点亮 GitHub Star 鼓励持续迭代'}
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
                aria-label="前往爱发电支持作者"
                title="前往爱发电主页支持 ReadingSpace 持续开发"
                style={{ textDecoration: 'none' }}
                data-testid="about-sponsor-afdian-link"
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="heart"
                  label="爱发电支持"
                  size={12.5}
                />
              </a>
            ) : (
              <button
                type="button"
                className="rs-btn"
                data-testid="about-sponsor-afdian-placeholder-btn"
                aria-label="爱发电支持（筹备中，即将开放）"
                title="爱发电赞助主页筹备中，开放后可直接跳转支持"
                onClick={() =>
                  uiStore.showToast('爱发电赞助主页筹备中，即将开放；当前欢迎先点亮 GitHub Star 支持作者')
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="heart"
                  label="爱发电（筹备中）"
                  size={12.5}
                />
              </button>
            )}

            {SPONSOR_QR_IMAGE_URL.trim() && (
              <button
                type="button"
                className="rs-btn"
                data-testid="about-sponsor-qr-btn"
                aria-label="查看打赏二维码"
                title="放大预览微信/支付宝赞赏码"
                onClick={() =>
                  setPreviewQr({
                    title: '支持作者 · 赞赏二维码',
                    subtitle: '感谢对 ReadingSpace 独立开发与长期维护的支持',
                    imageUrl: SPONSOR_QR_IMAGE_URL.trim(),
                    copyValue: CONTACT_EMAIL,
                    copyLabel: '复制联系邮箱',
                  })
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="qrcode"
                  label="打赏赞赏码"
                  size={12.5}
                />
              </button>
            )}

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-btn"
              aria-label="前往 GitHub 点亮 Star 支持作者"
              title="前往 GitHub 源码仓库点亮 Star 支持作者"
              style={{ textDecoration: 'none' }}
              data-testid="about-sponsor-star-btn"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="star"
                label="点亮 Star"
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
                aria-label="关闭二维码预览"
                title="关闭二维码预览"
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
                onClick={() => void handleCopy('modal', previewQr.copyValue, '已复制到剪贴板')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={copiedKey === 'modal' ? 'check' : 'copy'}
                  label={copiedKey === 'modal' ? '已复制' : previewQr.copyLabel}
                  size={12.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn"
                aria-label="关闭弹窗"
                title="关闭弹窗"
                onClick={() => setPreviewQr(null)}
              >
                <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="close" label="关闭" size={12.5} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
