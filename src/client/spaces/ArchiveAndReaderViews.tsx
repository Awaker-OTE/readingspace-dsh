import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type {
  AnnotationStyle,
  ArchiveItem,
  ArchiveItemType,
  EpubBookSummary,
  HighlightColor,
  LookupMarkRecord,
  OptimizedHighlight,
  ReadingStatus,
  VocabMasteryLevel,
  WeReadImportPreview,
} from '../../core/types.ts'
import { rsApi, streamReadingSpaceQuery } from '../api.ts'
import { RsBtnLabel, SpaceIcon } from '../icons.tsx'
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
import { isToolbarItemVisible, ToolbarCustomizer } from '../ToolbarCustomizer.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import {
  annotationQuoteStyle,
  DEFAULT_HIGHLIGHT_PALETTE,
  resolveColorToken,
  resolveStyleLabel,
  resolveSwatchDisplayColor,
} from './shared-styles.ts'

function formatItemBadge(itemType: ArchiveItemType, sourceUrl?: string): string {
  if (sourceUrl?.startsWith('dsh://session/')) return 'DSH 对话'
  if (sourceUrl?.startsWith('weread://')) return '微信读书'
  if (itemType === 'pdf') return 'PDF'
  if (itemType === 'epub') return 'EPUB'
  if (itemType === 'article') return '网页精读'
  return 'MD'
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

export function ArchiveSpaceView({ overview, uiStore, onReloadOverview }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const [archives, setArchives] = useState<ArchiveItem[]>([])
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all')
  const [typeFilter, setTypeFilter] = useState<ArchiveItemType | 'all'>('all')
  const [query, setQuery] = useState('')
  const [modalMode, setModalMode] = useState<'none' | 'url' | 'create' | 'weread'>('none')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const [urlInput, setUrlInput] = useState('')
  const [urlTitle, setUrlTitle] = useState('')
  const [docTitle, setDocTitle] = useState('')
  const [docAuthor, setDocAuthor] = useState('')
  const [docContent, setDocContent] = useState('')

  // WeChat Reading (微信读书 WeRead) Importer State
  const [wereadRawText, setWereadRawText] = useState('')
  const [wereadTitle, setWereadTitle] = useState('')
  const [wereadAuthor, setWereadAuthor] = useState('')
  const [wereadPreview, setWereadPreview] = useState<WeReadImportPreview | null>(null)

  const [busy, setBusy] = useState(false)
  const canDeleteInDsh = overview?.isStandaloneMode !== false

  useEffect(() => {
    if (ui.archiveQuickModal !== 'none') {
      setModalMode(ui.archiveQuickModal)
      uiStore.consumeArchiveQuickModal()
    }
  }, [ui.archiveQuickModal, uiStore])

  const loadShelf = useCallback(async () => {
    const res = await rsApi.listArchives({ status: statusFilter, itemType: typeFilter, query })
    setArchives(res.archives)
  }, [statusFilter, typeFilter, query])

  useEffect(() => {
    void loadShelf()
  }, [loadShelf, ui.refreshTick])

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
      uiStore.showToast('已从独立书架移除该文献')
      await loadShelf()
      await onReloadOverview()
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
      const { archive } = await rsApi.importUrl(urlInput.trim(), urlTitle.trim() || undefined)
      setModalMode('none')
      setUrlInput('')
      setUrlTitle('')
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
      )
      setModalMode('none')
      setWereadRawText('')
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
      })
      setModalMode('none')
      setDocTitle('')
      setDocAuthor('')
      setDocContent('')
      uiStore.showToast(`已添加至书架：《${archive.title}》`)
      await onReloadOverview()
      uiStore.navigateToReader(archive.id)
    } finally {
      setBusy(false)
    }
  }

  const handleLocalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const lower = file.name.toLowerCase()
    if (lower.endsWith('.pdf') || lower.endsWith('.epub')) {
      setBusy(true)
      const reader = new FileReader()
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || '')
          const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
          const { archive } = await rsApi.importBinaryArchive({
            fileName: file.name,
            base64Data,
            tags: ['本地导入', lower.endsWith('.pdf') ? 'PDF' : 'EPUB'],
          })
          uiStore.showToast(`已导入电子书：《${archive.title}》`)
          await onReloadOverview()
          await loadShelf()
          uiStore.navigateToReader(archive.id)
        } catch (err) {
          uiStore.showToast(err instanceof Error ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }
      reader.readAsDataURL(file)
      return
    }

    const reader = new FileReader()
    reader.onload = async () => {
      const text = String(reader.result || '')
      // Auto-detect if uploaded `.txt` / `.md` is a WeRead export (`◆` markers)
      if (text.includes('◆') && (text.includes('个笔记') || text.includes('发表想法'))) {
        setWereadRawText(text)
        setModalMode('weread')
        uiStore.showToast('检测到微信读书笔记格式，已自动解析预览')
        return
      }
      const cleanName = file.name.replace(/\.(md|txt|markdown|html)$/i, '')
      const { archive } = await rsApi.createArchive({
        title: cleanName,
        itemType: 'markdown',
        content: text,
        tags: ['本地导入'],
      })
      uiStore.showToast(`已导入本地文稿：《${archive.title}》`)
      await onReloadOverview()
      await loadShelf()
      uiStore.navigateToReader(archive.id)
    }
    reader.readAsText(file, 'utf-8')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Shelf Filter & Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="rs-segmented">
            {(
              [
                ['all', '全部'],
                ['reading', '在读'],
                ['unread', '待读'],
                ['finished', '已读'],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                className="rs-segmented-item"
                data-active={statusFilter === st ? 'true' : 'false'}
                onClick={() => setStatusFilter(st)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="rs-segmented">
            {(
              [
                ['all', '全格式'],
                ['markdown', 'MD'],
                ['epub', 'EPUB'],
                ['pdf', 'PDF'],
                ['article', '剪藏'],
              ] as Array<[ArchiveItemType | 'all', string]>
            ).map(([tp, label]) => (
              <button
                key={tp}
                type="button"
                className="rs-segmented-item"
                data-active={typeFilter === tp ? 'true' : 'false'}
                onClick={() => setTypeFilter(tp)}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="text"
            className="rs-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="筛选书名、作者或标签..."
            style={{ width: 195 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={modalMode === 'url' ? 'rs-btn rs-btn-secondary' : 'rs-btn rs-btn-primary'}
            onClick={() => setModalMode(modalMode === 'url' ? 'none' : 'url')}
          >
            <SpaceIcon uiStore={uiStore} name="globe" size={13.5} />
            <span>网址抓取精读</span>
          </button>
          <button
            type="button"
            className={modalMode === 'weread' ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-secondary'}
            onClick={() => setModalMode(modalMode === 'weread' ? 'none' : 'weread')}
            title="一键解析导入微信读书 App / 网页版复制的划线与个人想法笔记"
          >
            <SpaceIcon uiStore={uiStore} name="bookMarked" size={13.5} />
            <span>微信读书导入</span>
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            onClick={() => setModalMode(modalMode === 'create' ? 'none' : 'create')}
          >
            <SpaceIcon uiStore={uiStore} name="plus" size={13.5} />
            <span>新建书稿</span>
          </button>
          <label className="rs-btn rs-btn-secondary" style={{ opacity: busy ? 0.6 : 1 }}>
            <SpaceIcon uiStore={uiStore} name="folder" size={13.5} />
            <span>{busy ? '正在导入…' : '导入 PDF / EPUB / MD'}</span>
            <input
              type="file"
              accept=".md,.txt,.markdown,.html,.epub,.pdf"
              onChange={handleLocalFileUpload}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </div>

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
            <button type="button" className="rs-btn rs-btn-ghost" onClick={() => setModalMode('none')} style={{ padding: '4px 6px' }}>
              <SpaceIcon uiStore={uiStore} name="close" size={13} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
            <button type="button" className="rs-btn rs-btn-primary" disabled={busy || !urlInput.trim()} onClick={() => void handleImportUrl()}>
              {busy ? '正在提取...' : '抓取并阅读'}
            </button>
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              disabled={busy}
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
              粘贴正文入库
            </button>
          </div>
        </div>
      )}

      {/* WeChat Reading (微信读书 WeRead) Notes & Thoughts Importer Drawer */}
      {modalMode === 'weread' && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SpaceIcon uiStore={uiStore} name="bookMarked" size={14.5} />
                <span>微信读书（WeRead）划线与想法一键导入</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 2 }}>
                在手机微信读书或网页版（weread.qq.com）书籍笔记页点击「复制到剪贴板」，粘贴至下方即可自动按章节生成藏书与摘录卡片（重复导入自动增量去重）
              </div>
            </div>
            <button type="button" className="rs-btn rs-btn-ghost" onClick={() => setModalMode('none')} style={{ padding: '4px 6px' }}>
              <SpaceIcon uiStore={uiStore} name="close" size={13} />
            </button>
          </div>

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
                  uiStore.showToast('请在下方文本框按 ⌘V / Ctrl+V 粘贴微信读书笔记')
                }
              }}
            >
              <SpaceIcon uiStore={uiStore} name="copy" size={12.5} />
              <span>读取剪贴板</span>
            </button>
            <label className="rs-btn rs-btn-secondary">
              <SpaceIcon uiStore={uiStore} name="folder" size={12.5} />
              <span>上传 .txt / .md / .json</span>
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
              <button type="button" className="rs-btn rs-btn-secondary" onClick={() => setModalMode('none')}>
                取消
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={busy || !wereadRawText.trim() || (wereadPreview !== null && wereadPreview.highlightCount === 0)}
                onClick={() => void handleImportWeRead()}
              >
                {busy ? '正在入库…' : '一键导入书架与摘录卡片'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Book/Doc Drawer */}
      {modalMode === 'create' && (
        <div className="rs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>新建阅读文稿 / 读书长文</div>
          <div style={{ display: 'flex', gap: 8 }}>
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
            <button type="button" className="rs-btn rs-btn-secondary" onClick={() => setModalMode('none')}>
              取消
            </button>
            <button type="button" className="rs-btn rs-btn-primary" disabled={busy} onClick={() => void handleCreateDoc()}>
              保存并进入阅读器
            </button>
          </div>
        </div>
      )}

      {/* Refined Bookshelf Grid with Real EPUB & PDF Covers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
        {archives.map((arc, idx) => {
          const dshMatch = arc.sourceUrl?.match(/^dsh:\/\/session\/([^#]+)(?:#turn=(\d+))?/)
          return (
            <div
              key={arc.id}
              className="rs-card"
              style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}
            >
              <div style={{ display: 'flex', gap: 13 }}>
                <BookCoverThumb
                  title={arc.title}
                  archive={arc}
                  seedIndex={idx}
                  size="md"
                  onClick={() => uiStore.navigateToReader(arc.id)}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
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
                      {formatItemBadge(arc.itemType, arc.sourceUrl)}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                      {arc.readingStatus === 'finished' ? '已读完' : arc.readingStatus === 'reading' ? '在读' : '待读'}
                    </span>
                  </div>
                  <div
                    className="rs-display"
                    onClick={() => uiStore.navigateToReader(arc.id)}
                    style={{
                      fontWeight: 600,
                      fontSize: 14.5,
                      cursor: 'pointer',
                      lineHeight: 1.38,
                      marginBottom: 4,
                      color: 'var(--rs-ink-1)',
                    }}
                  >
                    {arc.title}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--rs-ink-2)',
                      lineHeight: 1.5,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {arc.summary}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <div
                    style={{
                      flex: 1,
                      height: 3,
                      borderRadius: 99,
                      background: 'var(--rs-surface-subtle)',
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ width: `${arc.progress}%`, height: '100%', background: 'var(--rs-accent)' }} />
                  </div>
                  <span className="rs-num" style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                    {arc.progress}%
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    onClick={() => uiStore.navigateToReader(arc.id)}
                  >
                    沉浸阅读
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => uiStore.navigateToBookHighlights(arc.id)}
                  >
                    本书卡片
                  </button>
                  {dshMatch && (
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() =>
                        uiStore.jumpToDshSession(
                          dshMatch[1],
                          dshMatch[2] ? Number(dshMatch[2]) : undefined,
                        )
                      }
                    >
                      <span>原对话</span>
                      <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={11} />
                    </button>
                  )}

                  {canDeleteInDsh &&
                    (confirmDeleteId === arc.id ? (
                      <div style={{ display: 'inline-flex', gap: 4, marginLeft: 'auto' }}>
                        <button
                          type="button"
                          className="rs-btn rs-btn-danger-solid"
                          disabled={busy}
                          onClick={() => void handleDeleteArchive(arc.id)}
                          style={{ padding: '4px 8px', fontSize: 11 }}
                        >
                          确认移除
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                          style={{ padding: '4px 7px', fontSize: 11 }}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        title="从独立书架移除此文献"
                        onClick={() => setConfirmDeleteId(arc.id)}
                        style={{ padding: '4px 6px', color: 'var(--rs-ink-3)', marginLeft: 'auto' }}
                      >
                        <SpaceIcon uiStore={uiStore} name="trash" size={12} />
                      </button>
                    ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>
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

  // Per-card inline editing states
  const [addingNoteId, setAddingNoteId] = useState<string | null>(null)
  const [newNoteDraft, setNewNoteDraft] = useState('')
  const [editingComment, setEditingComment] = useState<{ hlId: string; cmtId: string; text: string } | null>(null)
  const [restyleCardId, setRestyleCardId] = useState<string | null>(null)
  const [addingTagCardId, setAddingTagCardId] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  // Inline AI Explain streaming per card
  const [explainingId, setExplainingId] = useState<string | null>(null)
  const [explainStreamMd, setExplainStreamMd] = useState('')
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
      const chA = a.meta?.chapterIndex ?? a.pageNumber ?? a.meta?.pageStart ?? 0
      const chB = b.meta?.chapterIndex ?? b.pageNumber ?? b.meta?.pageStart ?? 0
      if (chA !== chB) return chA - chB
      const posA = a.position ?? a.meta?.startOffset ?? a.meta?.textPosition ?? Number.MAX_SAFE_INTEGER
      const posB = b.position ?? b.meta?.startOffset ?? b.meta?.textPosition ?? Number.MAX_SAFE_INTEGER
      if (posA !== posB) return posA - posB
      return (a.created || 0) - (b.created || 0)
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
    if (doc.highlights.length === 0 && doc.lookupMarks.length === 0) {
      uiStore.showToast('当前文献暂无可导出的批注或查词记录')
      return
    }
    const lines: string[] = [
      `# 《${doc.title}》读书批注与词汇笔记`,
      '',
      `> 导出时间：${new Date().toLocaleString()} · 批注 ${doc.highlights.length} 条 · 查词 ${doc.lookupMarks.length} 条`,
      '',
    ]
    if (doc.highlights.length > 0) {
      lines.push('## 一、精选划线与批注', '')
      filteredHighlights.forEach((h, idx) => {
        const cTok = resolveColorToken(h.color, ui.colorLabels)
        const loc = h.meta?.chapterTitle || (h.pageNumber ? `P.${h.pageNumber}` : '')
        lines.push(
          `### ${idx + 1}. ${cTok.label} · ${resolveStyleLabel(h.style)}${loc ? ` (${loc})` : ''}`,
          '',
          `> ${cleanExcerptForDisplay(h.content).replace(/\n/g, '\n> ')}`,
          '',
        )
        for (const c of h.comments ?? []) {
          const prefix = c.type === 'ai' ? 'AI 解析' : c.type === 'fusion' ? '速查融合' : '批注'
          lines.push(`- **${prefix}**：${c.content}`)
        }
        if ((h.comments ?? []).length > 0) lines.push('')
      })
    }
    if (doc.lookupMarks.length > 0) {
      lines.push('## 二、本篇查词与术语留痕', '')
      for (const m of doc.lookupMarks) {
        lines.push(`- **${m.term}**：${m.brief}${m.sentence ? `\n  - 语境：*${m.sentence}*` : ''}`)
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `读书笔记-${doc.title.slice(0, 24).replace(/[\\/:*?"<>|]/g, '_')}.md`
    a.click()
    URL.revokeObjectURL(url)
    uiStore.showToast(`已导出《${doc.title}》读书批注 Markdown`)
  }

  const handleRunInlineAiExplain = async (hl: OptimizedHighlight) => {
    explainAbortRef.current?.abort()
    const ctrl = new AbortController()
    explainAbortRef.current = ctrl
    setExplainingId(hl.id)
    setExplainStreamMd('')
    setCollapsedIds((prev) => ({ ...prev, [hl.id]: false }))

    try {
      let finalMd = ''
      await streamReadingSpaceQuery(
        {
          mode: 'fast-llm',
          templateId: 'quick-explain',
          selectedText: hl.content,
          context: hl.content,
          bookTitle: doc.title,
          location: hl.meta?.chapterTitle || (hl.pageNumber ? `P.${hl.pageNumber}` : undefined),
          archiveId: doc.archive?.id,
          modelOverride: ui.quickQueryModelOverride,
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
    if (!newNoteDraft.trim()) return
    await rsApi.addComment(hlId, newNoteDraft.trim(), 'manual')
    setAddingNoteId(null)
    setNewNoteDraft('')
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast('已添加批注')
  }

  const handleSaveEditedComment = async () => {
    if (!editingComment) return
    await rsApi.updateComment(editingComment.hlId, editingComment.cmtId, editingComment.text)
    setEditingComment(null)
    await onReloadDoc()
    await onReloadOverview()
    uiStore.showToast('已更新批注')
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
      className="rs-card rs-scroll"
      style={{
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '12px 12px',
      }}
    >
      {/* Obsidian-style Dual Mode Header (`批注` vs `查词`) + Fusion Toggle + Export + Customizer */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div className="rs-segmented" style={{ padding: 2 }}>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={tabMode === 'annotations' ? 'true' : 'false'}
            onClick={() => setTabMode('annotations')}
            style={{ padding: '3px 9px', fontSize: 11.5 }}
          >
            <SpaceIcon uiStore={uiStore} name="highlights" size={12} />
            <span>批注 ({doc.highlights.length})</span>
          </button>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={tabMode === 'lookups' ? 'true' : 'false'}
            onClick={() => setTabMode('lookups')}
            style={{ padding: '3px 9px', fontSize: 11.5 }}
          >
            <SpaceIcon uiStore={uiStore} name="bookMarked" size={12} />
            <span>查词 ({doc.lookupMarks.length})</span>
          </button>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            data-active={ui.readerPrefs.fusionCardEnabled ? 'true' : 'false'}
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
            style={{
              padding: '4px 6px',
              color: ui.readerPrefs.fusionCardEnabled ? 'var(--rs-accent)' : 'var(--rs-ink-3)',
            }}
          >
            <SpaceIcon uiStore={uiStore} name="gitMerge" size={13} />
          </button>

          <button
            type="button"
            className="rs-btn rs-btn-ghost"
            onClick={handleExportBookNotesMarkdown}
            title="导出本篇全部批注与查词为 Markdown 读书笔记"
            style={{ padding: '4px 6px' }}
          >
            <SpaceIcon uiStore={uiStore} name="download" size={13} />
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
              { key: 'synapse', label: '入速记板' },
              { key: 'mind', label: '入脑图' },
              { key: 'speak', label: '朗读' },
              { key: 'copy', label: '复制' },
            ]}
          />
        </div>
      </div>

      {/* Compact Search + Color Swatches + Sort Bar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <input
            type="text"
            className="rs-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tabMode === 'annotations' ? '筛选本篇划线、批注或 #标签…' : '筛选本篇查词与释义…'}
            style={{ flex: 1, minWidth: 0, padding: '4px 8px', fontSize: 11.5 }}
          />
          {tabMode === 'annotations' && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              onClick={() => setSortMode((s) => (s === 'position' ? 'recent' : 'position'))}
              title="切换按原文位置排序或按最新修改排序"
              style={{ padding: '4px 7px', fontSize: 11, flexShrink: 0 }}
            >
              <SpaceIcon uiStore={uiStore} name="arrowUpDown" size={11} />
              <span>{sortMode === 'position' ? '按位置' : '按最新'}</span>
            </button>
          )}
        </div>

        {tabMode === 'annotations' && doc.highlights.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={colorFilter === 'all' ? 'true' : 'false'}
              onClick={() => setColorFilter('all')}
              style={{ padding: '2px 7px', fontSize: 10.5 }}
            >
              全部
            </button>
            {paletteItems.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setColorFilter(colorFilter === p.id ? 'all' : p.id)}
                title={`${p.label}（点击筛选）`}
                style={{
                  width: 15,
                  height: 15,
                  borderRadius: '50%',
                  padding: 0,
                  border:
                    colorFilter === p.id
                      ? '2px solid var(--rs-ink-1)'
                      : '1px solid rgba(0,0,0,0.16)',
                  background: resolveSwatchDisplayColor(p.id, p.hex),
                  cursor: 'pointer',
                  transform: colorFilter === p.id ? 'scale(1.12)' : 'none',
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: Annotations List */}
      {tabMode === 'annotations' && (
        <>
          {filteredHighlights.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', lineHeight: 1.6, padding: '6px 2px' }}>
              {doc.highlights.length === 0
                ? '在左侧正文中划选任意语句，浮动工具栏会自动紧贴选区弹出，支持多色高亮、快解、快译、脑图与朗读。'
                : '没有匹配当前筛选条件的批注卡片。'}
            </div>
          )}

          {filteredHighlights.map((h) => {
            const colorTok = resolveColorToken(h.color, ui.colorLabels)
            const showCustomTitle = hasDistinctCustomCardTitle(h.cardTitle, h.content)
            const cleanQuote = cleanExcerptForDisplay(h.content)
            const isCollapsed = Boolean(collapsedIds[h.id])
            const locBadge =
              h.meta?.chapterTitle ||
              (typeof h.meta?.chapterIndex === 'number' ? `第 ${h.meta.chapterIndex + 1} 章` : '') ||
              (h.pageNumber || h.meta?.pageStart ? `P.${h.pageNumber || h.meta?.pageStart}` : '')

            return (
              <div
                key={h.id}
                style={{
                  padding: '10px 11px',
                  borderRadius: 'var(--rs-radius-ctrl)',
                  border: '1px solid var(--rs-border)',
                  borderLeft: `3px solid ${colorTok.hex}`,
                  background: 'var(--rs-surface-subtle)',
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
                    onClick={() => setCollapsedIds((prev) => ({ ...prev, [h.id]: !isCollapsed }))}
                    title={isCollapsed ? '展开批注详情' : '折叠收起详情'}
                    style={{ padding: '2px 4px', color: 'var(--rs-ink-3)' }}
                  >
                    <SpaceIcon uiStore={uiStore} name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={11.5} />
                  </button>
                </div>

                {showCustomTitle && (
                  <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--rs-ink-1)' }}>
                    {h.cardTitle}
                  </div>
                )}

                {h.meta?.cropImageDataUrl && !isCollapsed && (
                  <img
                    src={h.meta.cropImageDataUrl}
                    alt="PDF 区域框选"
                    style={{
                      width: '100%',
                      borderRadius: 6,
                      border: '1px solid var(--rs-border)',
                    }}
                  />
                )}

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
                              onClick={() => void handleRestyleHighlight(h, { color: p.id })}
                              title={p.label}
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: '50%',
                                padding: 0,
                                border:
                                  (h.color ?? 'yellow') === p.id
                                    ? '2px solid var(--rs-ink-1)'
                                    : '1px solid rgba(0,0,0,0.18)',
                                background: resolveSwatchDisplayColor(p.id, p.hex),
                                cursor: 'pointer',
                              }}
                            />
                          ))}
                        </div>
                        <div className="rs-segmented" style={{ padding: 2 }}>
                          {(
                            [
                              ['highlight', '高亮'],
                              ['underline', '下划'],
                              ['wavy', '波浪'],
                            ] as Array<[AnnotationStyle, string]>
                          ).map(([st, lb]) => (
                            <button
                              key={st}
                              type="button"
                              className="rs-segmented-item"
                              data-active={(h.style ?? 'highlight') === st ? 'true' : 'false'}
                              onClick={() => void handleRestyleHighlight(h, { style: st })}
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                            >
                              {lb}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* #Tags Strip */}
                    {((h.tags && h.tags.length > 0) || addingTagCardId === h.id) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        {(h.tags ?? []).map((rawT) => {
                          const t = rawT.replace(/^#+/, '').trim()
                          if (!t) return null
                          return (
                            <span
                              key={t}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: '1px 6px',
                                borderRadius: 99,
                                fontSize: 10.5,
                                background: 'var(--rs-accent-soft)',
                                color: 'var(--rs-accent)',
                              }}
                            >
                              <span>#{t}</span>
                              {isStandaloneMode && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await rsApi.batchUpdateHighlights({ ids: [h.id], removeTags: [t] })
                                    await onReloadDoc()
                                  }}
                                  style={{
                                    border: 'none',
                                    background: 'transparent',
                                    color: 'inherit',
                                    cursor: 'pointer',
                                    padding: 0,
                                    fontSize: 10,
                                    opacity: 0.75,
                                  }}
                                  title="移除此标签"
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          )
                        })}
                        {addingTagCardId === h.id && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                            <input
                              type="text"
                              className="rs-input"
                              value={tagDraft}
                              onChange={(e) => setTagDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleAddCardTags(h.id)
                                if (e.key === 'Escape') setAddingTagCardId(null)
                              }}
                              placeholder="输入标签回车…"
                              style={{ width: 96, padding: '2px 6px', fontSize: 11 }}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="rs-btn rs-btn-primary"
                              onClick={() => void handleAddCardTags(h.id)}
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                            >
                              确定
                            </button>
                          </div>
                        )}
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
                                    style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                                  />
                                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-pill"
                                      onClick={() => setEditingComment(null)}
                                      style={{ padding: '2px 7px', fontSize: 10.5 }}
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      className="rs-btn rs-btn-primary"
                                      onClick={() => void handleSaveEditedComment()}
                                      style={{ padding: '2px 8px', fontSize: 10.5 }}
                                    >
                                      保存
                                    </button>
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
                                        fontSize: 10,
                                        fontWeight: 600,
                                        color: c.type === 'manual' ? 'var(--rs-ink-2)' : 'var(--rs-accent)',
                                      }}
                                    >
                                      {badgeLabel}
                                    </span>
                                    {isStandaloneMode && (
                                      <div style={{ display: 'inline-flex', gap: 2 }}>
                                        <button
                                          type="button"
                                          className="rs-btn rs-btn-ghost"
                                          onClick={() =>
                                            setEditingComment({ hlId: h.id, cmtId: c.id, text: c.content })
                                          }
                                          title="编辑此条批注"
                                          style={{ padding: '1px 4px', color: 'var(--rs-ink-3)' }}
                                        >
                                          <SpaceIcon uiStore={uiStore} name="pencil" size={10.5} />
                                        </button>
                                        <button
                                          type="button"
                                          className="rs-btn rs-btn-ghost"
                                          onClick={() => void handleDeleteComment(h.id, c.id)}
                                          title="删除此条批注"
                                          style={{ padding: '1px 4px', color: 'var(--rs-ink-3)' }}
                                        >
                                          <SpaceIcon uiStore={uiStore} name="close" size={10.5} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  {renderInlineNoteTokens(c.content)}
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
                            正在流式生成 AI 解释…
                          </span>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            onClick={() => {
                              explainAbortRef.current?.abort()
                              setExplainingId(null)
                            }}
                            style={{ padding: '1px 5px', fontSize: 10.5 }}
                          >
                            停止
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
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault()
                              void handleAddManualComment(h.id)
                            }
                          }}
                          placeholder="写下你的批注思考（支持输入 #标签 自动归类，⌘+Enter 保存）…"
                          style={{ width: '100%', fontSize: 11.5, resize: 'vertical' }}
                          autoFocus
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5 }}>
                          <button
                            type="button"
                            className="rs-btn rs-btn-pill"
                            onClick={() => {
                              setAddingNoteId(null)
                              setNewNoteDraft('')
                            }}
                            style={{ padding: '2px 8px', fontSize: 11 }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="rs-btn rs-btn-primary"
                            disabled={!newNoteDraft.trim()}
                            onClick={() => void handleAddManualComment(h.id)}
                            style={{ padding: '2px 9px', fontSize: 11 }}
                          >
                            保存批注
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Rich Action Bar (Customizable via `reader-card-toolbar`) */}
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', paddingTop: 2 }}>
                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'comment') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          onClick={() => {
                            setAddingNoteId(addingNoteId === h.id ? null : h.id)
                            setNewNoteDraft('')
                          }}
                          title="添加个人批注"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                        >
                          <SpaceIcon uiStore={uiStore} name="messageSquare" size={11} />
                          <span>批注</span>
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'explain') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          disabled={explainingId === h.id}
                          onClick={() => void handleRunInlineAiExplain(h)}
                          title="AI 流式解释此句并自动保存为卡片批注"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                        >
                          <SpaceIcon uiStore={uiStore} name="lightbulb" size={11} />
                          <span>解释</span>
                        </button>
                      )}

                      {isStandaloneMode && isToolbarItemVisible(ui, 'reader-card-toolbar', 'restyle') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          data-active={restyleCardId === h.id ? 'true' : 'false'}
                          onClick={() => setRestyleCardId(restyleCardId === h.id ? null : h.id)}
                          title="修改高亮颜色与线型"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                        >
                          <SpaceIcon uiStore={uiStore} name="palette" size={11} />
                          <span>调色</span>
                        </button>
                      )}

                      {isStandaloneMode && isToolbarItemVisible(ui, 'reader-card-toolbar', 'tag') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          onClick={() => {
                            setAddingTagCardId(addingTagCardId === h.id ? null : h.id)
                            setTagDraft('')
                          }}
                          title="添加 #标签"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                        >
                          <SpaceIcon uiStore={uiStore} name="tag" size={11} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'quote') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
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
                          <SpaceIcon uiStore={uiStore} name="arrowUpRight" size={11} />
                          <span>引用</span>
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'synapse') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={async () => {
                            await rsApi.upsertSynapse({
                              title: `摘自《${doc.title}》`,
                              content: `“${cleanQuote}”`,
                              sourceTitle: doc.title,
                              selected: true,
                            })
                            await onReloadOverview()
                            uiStore.revealSynapseSmart()
                            uiStore.showToast('已加入速记板')
                          }}
                          title="加入速记板"
                        >
                          <SpaceIcon uiStore={uiStore} name="synapse" size={11} />
                          <span>速记</span>
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'mind') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-pill"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => {
                            void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap, alreadyAttached, nodeId }) => {
                              uiStore.revealMindMapSmart(mindMap.id, nodeId)
                              uiStore.showToast(
                                alreadyAttached
                                  ? `脑图已存在该摘录节点，已定位闪烁`
                                  : `已加入脑图《${mindMap.title}》`,
                              )
                            })
                          }}
                          title="加入思维导图"
                        >
                          <SpaceIcon uiStore={uiStore} name="mind" size={11} />
                          <span>脑图</span>
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'speak') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          style={{ padding: '2px 5px' }}
                          onClick={() =>
                            uiStore.playTrackNow({
                              id: `hl-audio:${h.id}`,
                              title: `批注朗读 · ${cleanQuote.slice(0, 14)}`,
                              sourceTitle: doc.title,
                              archiveId: doc.archive?.id,
                              text: cleanQuote,
                            })
                          }
                          title="朗读此摘录"
                        >
                          <SpaceIcon uiStore={uiStore} name="audio" size={11.5} />
                        </button>
                      )}

                      {isToolbarItemVisible(ui, 'reader-card-toolbar', 'copy') && (
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          style={{ padding: '2px 5px' }}
                          onClick={() => {
                            void navigator.clipboard?.writeText(cleanQuote)
                            uiStore.showToast('已复制摘录文本')
                          }}
                          title="复制摘录"
                        >
                          <SpaceIcon uiStore={uiStore} name="copy" size={11.5} />
                        </button>
                      )}

                      {isStandaloneMode &&
                        (confirmDeleteId === h.id ? (
                          <div style={{ display: 'inline-flex', gap: 3, marginLeft: 'auto' }}>
                            <button
                              type="button"
                              className="rs-btn rs-btn-danger-solid"
                              onClick={() => void handleDeleteHighlight(h.id)}
                              style={{ padding: '2px 7px', fontSize: 10.5 }}
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              className="rs-btn rs-btn-pill"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            onClick={() => setConfirmDeleteId(h.id)}
                            title="取消高亮并从独立空间删除此卡片"
                            style={{ padding: '2px 5px', color: 'var(--rs-ink-3)', marginLeft: 'auto' }}
                          >
                            <SpaceIcon uiStore={uiStore} name="trash" size={11.5} />
                          </button>
                        ))}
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
                      onClick={async () => {
                        const next: VocabMasteryLevel =
                          mastery === 'learning' ? 'reviewing' : mastery === 'reviewing' ? 'mastered' : 'learning'
                        await rsApi.reviewLookupMark(m.id, next)
                        await onReloadDoc()
                      }}
                      style={{ padding: '1px 6px', fontSize: 10 }}
                      title="点击切换生词掌握度（同时同步至摘录卡片空间的生词闪卡本）"
                    >
                      {mastery === 'mastered' ? '已掌握' : mastery === 'reviewing' ? '巩固中' : '待强化'}
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-ghost"
                      onClick={() =>
                        uiStore.playTrackNow({
                          id: `vocab:${m.id}`,
                          title: `发音 · ${m.term}`,
                          text: m.term,
                        })
                      }
                      title="朗读发音"
                      style={{ padding: '2px 4px' }}
                    >
                      <SpaceIcon uiStore={uiStore} name="audio" size={11} />
                    </button>
                    {isStandaloneMode && (
                      <button
                        type="button"
                        className="rs-btn rs-btn-ghost"
                        onClick={async () => {
                          await rsApi.deleteLookupMark(m.id, doc.notePath)
                          await onReloadDoc()
                          uiStore.showToast('已移除查词记录')
                        }}
                        title="删除查词记录"
                        style={{ padding: '2px 4px', color: 'var(--rs-ink-3)' }}
                      >
                        <SpaceIcon uiStore={uiStore} name="trash" size={11} />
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
  const [aaPanelOpen, setAaPanelOpen] = useState(false)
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

  const prefs = ui.readerPrefs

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
    setLiveAuxPlainText(null)
    void loadDoc()
  }, [loadDoc, ui.refreshTick])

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
      uiStore.showToast(`已自动提炼结构脑图：《${res.mindMap.title}》`)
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
      {/* Unified Multi-Format Reader Header Bar */}
      <div
        className="rs-card"
        style={{
          padding: '8px 13px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 9,
          position: 'relative',
          zIndex: 60,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
          {isToolbarItemVisible(ui, 'reader-toolbar', 'toc') && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={showToc ? 'true' : 'false'}
              onClick={() => setShowToc((v) => !v)}
              title="展开或收起章节目录大纲"
            >
              <SpaceIcon uiStore={uiStore} name="toc" size={13} />
              <span>目录</span>
            </button>
          )}

          <select
            className="rs-input"
            value={doc?.archive?.id || ''}
            onChange={(e) => e.target.value && uiStore.navigateToReader(e.target.value)}
            style={{ maxWidth: 250, minWidth: 120, fontWeight: 600, padding: '5px 9px' }}
          >
            {archiveOptions.map((a) => (
              <option key={a.id} value={a.id}>
                [{formatItemBadge(a.itemType, a.sourceUrl)}] {a.title} ({a.progress}%)
              </option>
            ))}
          </select>

          {doc && (
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 5,
                fontSize: 10.5,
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
              onClick={() => uiStore.togglePomodoroRunning()}
              title="番茄专注伴读计时中（点击可暂停）"
              style={{ padding: '3px 8px', fontSize: 11, color: 'var(--rs-accent)' }}
            >
              <SpaceIcon uiStore={uiStore} name="timer" size={11.5} />
              <span className="rs-num">
                {pomMins}:{pomSecs}
              </span>
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {doc && isToolbarItemVisible(ui, 'reader-toolbar', 'autoMind') && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {liveAuxPlainText && (
                <select
                  className="rs-input"
                  value={mindMapGenScope}
                  onChange={(e) => setMindMapGenScope(e.target.value as 'auto' | 'full')}
                  title="选择生成思维导图的范围：当前章节/视图或整书全文"
                  style={{ fontSize: 11.5, padding: '4px 7px' }}
                >
                  <option value="auto">本章/当前页</option>
                  <option value="full">整书全文</option>
                </select>
              )}
              <button
                type="button"
                className="rs-btn rs-btn-primary"
                disabled={generatingMindMap}
                onClick={() => void handleAutoGenerateMindMap()}
                title="使用所选 DSH 大模型一键提炼核心脉络并展开思维导图小浮窗"
                style={{ padding: '5px 10px', fontSize: 12 }}
              >
                <SpaceIcon uiStore={uiStore} name="sparkles" size={12.5} />
                <span>{generatingMindMap ? '正在生成…' : '生成脑图'}</span>
              </button>
            </div>
          )}

          {/* `[Aa 排版]` Deep Typography & Paging & Paper Tone Popover */}
          {doc?.itemType !== 'pdf' && isToolbarItemVisible(ui, 'reader-toolbar', 'typography') && (
            <div ref={aaPopoverRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                onClick={() => setAaPanelOpen((v) => !v)}
                style={{
                  padding: '5px 9px',
                  fontSize: 12,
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
                      重置默认
                    </button>
                  </div>

                  {/* Font Size & Line Height */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: 'var(--rs-ink-2)' }}>字号</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        onClick={() => uiStore.setReaderPrefs({ fontSize: Math.max(13, prefs.fontSize - 1) })}
                        style={{ padding: '3px 9px' }}
                      >
                        A-
                      </button>
                      <span className="rs-num" style={{ minWidth: 34, textAlign: 'center', fontWeight: 600 }}>
                        {prefs.fontSize}px
                      </span>
                      <button
                        type="button"
                        className="rs-btn rs-btn-secondary"
                        onClick={() => uiStore.setReaderPrefs({ fontSize: Math.min(26, prefs.fontSize + 1) })}
                        style={{ padding: '3px 9px' }}
                      >
                        A+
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
                          onClick={() => uiStore.setReaderPrefs({ lineHeight: lh })}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          {lb}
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
                          onClick={() => uiStore.setReaderPrefs({ pageWidth: w.id })}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                        >
                          {w.label}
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
                          onClick={() => uiStore.setReaderPrefs({ fontFamily: f.id })}
                          style={{ justifyContent: 'center', padding: '4px 8px', fontSize: 11.5 }}
                        >
                          {f.label}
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
                          onClick={() => uiStore.setReaderPrefs({ paperTone: t.id })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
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
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.label}
                          </span>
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
                        onClick={() => uiStore.setReaderPrefs({ pagingMode: 'scroll' })}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        纵向滚动
                      </button>
                      <button
                        type="button"
                        className="rs-segmented-item"
                        data-active={prefs.pagingMode === 'columns' ? 'true' : 'false'}
                        onClick={() => uiStore.setReaderPrefs({ pagingMode: 'columns' })}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                      >
                        双栏翻页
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
              onClick={() => {
                const next = !bilingualActive
                setBilingualActive(next)
                if (!next) setBilingualStatus({ loading: false, translatedCount: 0 })
              }}
              title="开启或关闭当前章节段落内嵌双语对照翻译（不破坏原文划线定位）"
              style={{ padding: '5px 9px', fontSize: 12 }}
            >
              <SpaceIcon uiStore={uiStore} name="languages" size={12.5} />
              <span>
                {bilingualActive
                  ? bilingualStatus.loading
                    ? '翻译中…'
                    : bilingualStatus.translatedCount > 0
                      ? `双语 (${bilingualStatus.translatedCount})`
                      : '双语对照'
                  : '双语对照'}
              </span>
            </button>
          )}

          {doc && isToolbarItemVisible(ui, 'reader-toolbar', 'listen') && (
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              disabled={loadingTts}
              onClick={() => void handlePlayFullBookAudio()}
              title="使用 Edge TTS 语音或 AI 语音接口朗读当前书籍或章节"
            >
              <SpaceIcon uiStore={uiStore} name="audio" size={12.5} />
              <span>{loadingTts ? '准备音频…' : '朗读全文'}</span>
            </button>
          )}

          {isToolbarItemVisible(ui, 'reader-toolbar', 'notes') && (
            <button
              type="button"
              className="rs-btn rs-btn-secondary"
              onClick={() => setShowSideCards((v) => !v)}
              style={{ padding: '5px 10px' }}
            >
              {showSideCards ? '收起批注' : `批注 (${doc?.highlights.length ?? 0})`}
            </button>
          )}

          <ToolbarCustomizer
            uiStore={uiStore}
            toolbarId="reader-toolbar"
            title="阅读工具栏显隐"
            compact
            items={[
              { key: 'toc', label: '目录开关' },
              { key: 'autoMind', label: '生成脑图' },
              { key: 'typography', label: 'Aa 排版设置' },
              { key: 'bilingual', label: '双语对照翻译' },
              { key: 'listen', label: '朗读全文' },
              { key: 'notes', label: '批注侧栏开关' },
            ]}
          />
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
        <div style={{ display: 'flex', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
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
            />
          )}
        </div>

        {showSideCards && doc && (
          <ReaderAnnotationSidebar
            doc={doc}
            isStandaloneMode={overview?.isStandaloneMode !== false}
            uiStore={uiStore}
            onReloadDoc={() => loadDoc(doc.archive?.id || doc.notePath)}
            onReloadOverview={onReloadOverview}
            onInsertToComposer={onInsertToComposer}
          />
        )}
      </div>
    </div>
  )
}
