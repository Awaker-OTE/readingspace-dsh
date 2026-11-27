import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type {
  AnnotationStyle,
  ArchiveItem,
  HighlightColor,
  LookupResult,
  OptimizedHighlight,
  ReadingStatus,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { SpaceIcon } from '../icons.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import {
  annotationQuoteStyle,
  COLOR_TOKENS,
  STYLE_LABELS,
  uiCard,
  uiGhostBtn,
  uiInput,
  uiPillBtn,
  uiPrimaryBtn,
} from './shared-styles.ts'

export function ArchiveSpaceView({ uiStore, onReloadOverview }: SpaceCommonProps) {
  const [archives, setArchives] = useState<ArchiveItem[]>([])
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const [modalMode, setModalMode] = useState<'none' | 'url' | 'create'>('none')

  const [urlInput, setUrlInput] = useState('')
  const [urlTitle, setUrlTitle] = useState('')
  const [docTitle, setDocTitle] = useState('')
  const [docAuthor, setDocAuthor] = useState('')
  const [docContent, setDocContent] = useState('')
  const [busy, setBusy] = useState(false)

  const loadShelf = useCallback(async () => {
    const res = await rsApi.listArchives({ status: statusFilter, query })
    setArchives(res.archives)
  }, [statusFilter, query])

  useEffect(() => {
    void loadShelf()
  }, [loadShelf])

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

  const handleCreateDoc = async () => {
    if (!docTitle.trim() || !docContent.trim()) return
    setBusy(true)
    try {
      const { archive } = await rsApi.createArchive({
        title: docTitle.trim(),
        author: docAuthor.trim() || undefined,
        itemType: 'book',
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
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      const text = String(reader.result || '')
      const cleanName = file.name.replace(/\.(md|txt|markdown|html)$/i, '')
      const { archive } = await rsApi.createArchive({
        title: cleanName,
        itemType: 'book',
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {(
            [
              ['all', '全部藏书'],
              ['reading', '正在阅读'],
              ['unread', '待读清单'],
              ['finished', '已读完'],
            ] as const
          ).map(([st, label]) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              style={{
                ...uiPillBtn,
                background: statusFilter === st ? 'rgba(99,102,241,0.22)' : 'transparent',
                fontWeight: statusFilter === st ? 600 : 400,
              }}
            >
              {label}
            </button>
          ))}
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="筛选书名、作者或标签..."
            style={{ ...uiInput, width: 200 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setModalMode(modalMode === 'url' ? 'none' : 'url')} style={uiPrimaryBtn}>
            <SpaceIcon uiStore={uiStore} name="globe" size={14} />
            <span>网址抓取精读</span>
          </button>
          <button type="button" onClick={() => setModalMode(modalMode === 'create' ? 'none' : 'create')} style={uiGhostBtn}>
            + 新建阅读书稿
          </button>
          <label style={uiGhostBtn}>
            <SpaceIcon uiStore={uiStore} name="folder" size={14} />
            <span>导入本地文稿</span>
            <input type="file" accept=".md,.txt,.markdown,.html" onChange={handleLocalFileUpload} style={{ display: 'none' }} />
          </label>
        </div>
      </div>

      {/* URL Importer Form */}
      {modalMode === 'url' && (
        <div style={uiCard}>
          <div style={{ fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            <SpaceIcon uiStore={uiStore} name="globe" size={15} />
            <span>内置网页正文提取入库（无需浏览器插件，自动清洗广告噪音）</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="输入 https:// 文章或文档链接..."
              style={{ ...uiInput, flex: 2, minWidth: 240 }}
            />
            <input
              type="text"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              placeholder="可选：自定义标题"
              style={{ ...uiInput, flex: 1, minWidth: 150 }}
            />
            <button type="button" disabled={busy} onClick={() => void handleImportUrl()} style={uiPrimaryBtn}>
              {busy ? '正在抓取解析...' : '抓取并开始精读'}
            </button>
          </div>
        </div>
      )}

      {/* Create Book/Doc Form */}
      {modalMode === 'create' && (
        <div style={uiCard}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>+ 新建阅读文稿 / 读书长文</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="书名或文章标题..."
              style={{ ...uiInput, flex: 2 }}
            />
            <input
              type="text"
              value={docAuthor}
              onChange={(e) => setDocAuthor(e.target.value)}
              placeholder="可选：作者 / 来源"
              style={{ ...uiInput, flex: 1 }}
            />
          </div>
          <textarea
            rows={6}
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            placeholder="粘贴书籍章节、论文正文或 Markdown 笔记..."
            style={{ ...uiInput, width: '100%', resize: 'vertical', marginBottom: 8 }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" onClick={() => setModalMode('none')} style={uiGhostBtn}>取消</button>
            <button type="button" disabled={busy} onClick={() => void handleCreateDoc()} style={uiPrimaryBtn}>保存并打开阅读器</button>
          </div>
        </div>
      )}

      {/* Bookshelf Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 14 }}>
        {archives.map((arc) => (
          <div key={arc.id} style={{ ...uiCard, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', gap: 12 }}>
              <div
                onClick={() => uiStore.navigateToReader(arc.id)}
                style={{
                  width: 52,
                  height: 68,
                  borderRadius: 8,
                  background: arc.coverColor,
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 18,
                  cursor: 'pointer',
                  flexShrink: 0,
                  boxShadow: '0 6px 14px rgba(0,0,0,0.2)',
                }}
              >
                {arc.title.slice(0, 1)}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  onClick={() => uiStore.navigateToReader(arc.id)}
                  style={{ fontWeight: 700, fontSize: 14, cursor: 'pointer', lineHeight: 1.35, marginBottom: 4 }}
                >
                  {arc.title}
                </div>
                <div style={{ fontSize: 11, opacity: 0.65, marginBottom: 6 }}>
                  {arc.author || '本地藏书'} · {arc.readingStatus === 'finished' ? '已读完' : arc.readingStatus === 'reading' ? '在读' : '未读'}
                </div>
                <div style={{ fontSize: 12, opacity: 0.8, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {arc.summary}
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ flex: 1, height: 5, borderRadius: 99, background: 'rgba(128,128,145,0.2)', overflow: 'hidden' }}>
                  <div style={{ width: `${arc.progress}%`, height: '100%', background: '#6366f1' }} />
                </div>
                <span style={{ fontSize: 11, opacity: 0.75 }}>{arc.progress}%</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => uiStore.navigateToReader(arc.id)} style={uiPrimaryBtn}>
                  沉浸阅读
                </button>
                <button type="button" onClick={() => uiStore.navigateToBookHighlights(arc.id)} style={uiPillBtn}>
                  本书卡片
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Built-in Immersive Reader Space with Floating Selection Toolbar:
 * - Three-state annotations (Highlight / Underline / Wavy + 4 semantic colors)
 * - Smart Lookup dictionary popover
 * - Quick Explain AI companion prompt
 * - + Synapse Staging Board
 * - Read Aloud (Smart Audio)
 * - Side-by-side Margin Card Column!
 */
export function ReaderSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const [doc, setDoc] = useState<{
    archive?: ArchiveItem
    notePath: string
    title: string
    content: string
    highlights: OptimizedHighlight[]
  } | null>(null)
  const [fontSize, setFontSize] = useState(15)
  const [showSideCards, setShowSideCards] = useState(true)

  // Text selection toolbar state
  const [selectedText, setSelectedText] = useState('')
  const [pickedColor, setPickedColor] = useState<HighlightColor>('yellow')
  const [lookupData, setLookupData] = useState<LookupResult | null>(null)

  const loadDoc = useCallback(async (target: string) => {
    try {
      const res = await rsApi.readDocument(target)
      setDoc(res)
    } catch {
      // Fallback to first archive if target absent
      const first = overview?.recentArchives[0]
      if (first && first.id !== target) {
        const res = await rsApi.readDocument(first.id)
        setDoc(res)
      }
    }
  }, [overview])

  useEffect(() => {
    const target = ui.readerTarget || overview?.recentArchives[0]?.id
    if (target) void loadDoc(target)
  }, [ui.readerTarget, overview, loadDoc])

  const captureSelection = () => {
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : ''
    if (sel.length >= 2) {
      setSelectedText(sel)
    }
  }

  const handleSaveSelectionCard = async (style: AnnotationStyle) => {
    if (!selectedText || !doc) return
    await rsApi.upsertHighlight({
      archiveId: doc.archive?.id,
      filePath: doc.notePath,
      sourceTitle: doc.title,
      cardTitle: selectedText.slice(0, 26),
      content: selectedText,
      style,
      color: pickedColor,
      tags: [COLOR_TOKENS[pickedColor].label],
    })
    uiStore.showToast(`已创建${STYLE_LABELS[style]}卡片（${COLOR_TOKENS[pickedColor].label}）`)
    setSelectedText('')
    await loadDoc(doc.archive?.id || doc.notePath)
    await onReloadOverview()
  }

  const handleLookupSelection = async () => {
    if (!selectedText) return
    const res = await rsApi.lookupTerm(selectedText.slice(0, 48))
    setLookupData(res)
  }

  const handleAddSelectionToSynapse = async () => {
    if (!selectedText || !doc) return
    await rsApi.upsertSynapse({
      title: `摘自《${doc.title}》`,
      content: `“${selectedText}”`,
      sourceTitle: doc.title,
      selected: true,
    })
    uiStore.showToast('已加入 Synapse 速记板组装台')
    setSelectedText('')
    await onReloadOverview()
  }

  const handleProgressChange = async (nextProgress: number) => {
    if (!doc?.archive) return
    await rsApi.updateProgress(doc.archive.id, { progress: nextProgress, addMinutes: 3 })
    await loadDoc(doc.archive.id)
    await onReloadOverview()
  }

  // Render paragraphs with live inline highlight / underline / wavy decorations!
  const renderDecoratedParagraph = (para: string, idx: number) => {
    const trimmed = para.trim()
    if (!trimmed) return null
    if (trimmed.startsWith('# ')) {
      return <h2 key={idx} style={{ fontSize: fontSize + 6, margin: '16px 0 8px' }}>{trimmed.slice(2)}</h2>
    }
    if (trimmed.startsWith('## ')) {
      return <h3 key={idx} style={{ fontSize: fontSize + 3, margin: '14px 0 6px', color: '#818cf8' }}>{trimmed.slice(3)}</h3>
    }
    if (trimmed.startsWith('> ')) {
      return (
        <blockquote
          key={idx}
          style={{
            margin: '8px 0',
            padding: '8px 12px',
            borderLeft: '3px solid #6366f1',
            background: 'rgba(99,102,241,0.07)',
            borderRadius: '0 8px 8px 0',
          }}
        >
          {trimmed.replace(/^>\s?/gm, '')}
        </blockquote>
      )
    }

    const matchedCard = doc?.highlights.find((h) => h.content.length >= 6 && trimmed.includes(h.content.slice(0, 20)))
    const isFocused = ui.readerFocusQuote && trimmed.includes(ui.readerFocusQuote.slice(0, 18))

    return (
      <p
        key={idx}
        style={{
          margin: '10px 0',
          lineHeight: 1.82,
          fontSize,
          ...(isFocused ? { outline: '2px solid #f59e0b', borderRadius: 6, padding: '4px 6px' } : {}),
        }}
      >
        {matchedCard ? (
          <span style={annotationQuoteStyle(matchedCard.style, matchedCard.color)}>{trimmed}</span>
        ) : (
          trimmed
        )}
      </p>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      {/* Reader Top Bar */}
      <div style={{ ...uiCard, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <SpaceIcon uiStore={uiStore} name="reader" size={16} />
          <select
            value={doc?.archive?.id || ''}
            onChange={(e) => e.target.value && uiStore.navigateToReader(e.target.value)}
            style={{ ...uiInput, maxWidth: 260, fontWeight: 600 }}
          >
            {(overview?.recentArchives ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.progress}%)
              </option>
            ))}
          </select>
          {doc?.archive && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <span style={{ opacity: 0.7 }}>进度</span>
              <input
                type="range"
                min={0}
                max={100}
                value={doc.archive.progress}
                onChange={(e) => void handleProgressChange(Number(e.target.value))}
                style={{ width: 80 }}
              />
              <span>{doc.archive.progress}%</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setFontSize((s) => Math.max(13, s - 1))} style={uiGhostBtn}>A-</button>
          <button type="button" onClick={() => setFontSize((s) => Math.min(22, s + 1))} style={uiGhostBtn}>A+</button>
          {doc && (
            <button
              type="button"
              onClick={() =>
                uiStore.playTrackNow({
                  id: `doc:${doc.notePath}`,
                  title: doc.title,
                  text: doc.content,
                })
              }
              style={uiPillBtn}
            >
              <SpaceIcon uiStore={uiStore} name="audio" size={13} />
              <span>朗读全文</span>
            </button>
          )}
          <button type="button" onClick={() => setShowSideCards((v) => !v)} style={uiGhostBtn}>
            {showSideCards ? '隐藏旁批栏' : `旁批卡片 (${doc?.highlights.length ?? 0})`}
          </button>
        </div>
      </div>

      {/* Interactive Selection Action Strip (Appears as soon as reader selects text!) */}
      {selectedText && (
        <div
          style={{
            ...uiCard,
            padding: '10px 14px',
            border: '1px solid rgba(99, 102, 241, 0.55)',
            background: 'linear-gradient(90deg, rgba(79,70,229,0.16), rgba(139,92,246,0.12))',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: 12, opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              已选中：“{selectedText}”
            </div>
            <button type="button" onClick={() => { setSelectedText(''); setLookupData(null) }} style={uiGhostBtn}>✕</button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {/* Color Dots */}
            {(['yellow', 'green', 'purple', 'blue'] as const).map((c) => (
              <span
                key={c}
                onClick={() => setPickedColor(c)}
                title={COLOR_TOKENS[c].label}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  background: COLOR_TOKENS[c].hex,
                  cursor: 'pointer',
                  outline: pickedColor === c ? '2px solid #fff' : 'none',
                }}
              />
            ))}
            <button type="button" onClick={() => void handleSaveSelectionCard('highlight')} style={uiPrimaryBtn}>
              <SpaceIcon uiStore={uiStore} name="highlighter" size={13} />
              <span>高亮卡</span>
            </button>
            <button type="button" onClick={() => void handleSaveSelectionCard('underline')} style={uiPillBtn}>
              <SpaceIcon uiStore={uiStore} name="underline" size={13} />
              <span>下划线</span>
            </button>
            <button type="button" onClick={() => void handleSaveSelectionCard('wavy')} style={uiPillBtn}>
              <SpaceIcon uiStore={uiStore} name="wavy" size={13} />
              <span>波浪存疑</span>
            </button>
            <button type="button" onClick={() => void handleLookupSelection()} style={uiPillBtn}>
              <SpaceIcon uiStore={uiStore} name="search" size={13} />
              <span>查词释义</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onInsertToComposer({
                  id: `sel:${Date.now()}`,
                  label: `精读选段 · ${doc?.title.slice(0, 12) || ''}`,
                  serializedBlock: `<readingspace-excerpt book="${doc?.title || ''}">\n“${selectedText}”\n</readingspace-excerpt>\n请结合上下文深入解析这段话的核心逻辑、隐含假设以及与我知识库其他观点的关联。`,
                })
              }
              style={uiPillBtn}
            >
              ✦ AI 深度助读
            </button>
            <button type="button" onClick={() => void handleAddSelectionToSynapse()} style={uiPillBtn}>
              + 加入速记板
            </button>
            <button
              type="button"
              onClick={() =>
                uiStore.playTrackNow({
                  id: `sel:${Date.now()}`,
                  title: `选段朗读 · ${selectedText.slice(0, 16)}`,
                  text: selectedText,
                })
              }
              style={uiPillBtn}
            >
              <SpaceIcon uiStore={uiStore} name="audio" size={13} />
              <span>朗读选段</span>
            </button>
          </div>

          {lookupData && (
            <div style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(0,0,0,0.22)', fontSize: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <SpaceIcon uiStore={uiStore} name="search" size={13} />
                <span>词典与语境快查：{lookupData.term} {lookupData.phonetic || ''}</span>
              </div>
              {lookupData.definitions.map((d, i) => (
                <div key={i} style={{ marginBottom: 2 }}>• {d}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split Reader + Margin Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: showSideCards ? 'minmax(0, 2fr) minmax(250px, 1fr)' : '1fr', gap: 14, flex: 1, minHeight: 360 }}>
        <div
          onMouseUp={captureSelection}
          style={{
            ...uiCard,
            padding: '20px 26px',
            overflowY: 'auto',
          }}
        >
          <div style={{ fontSize: 11, opacity: 0.62, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <SpaceIcon uiStore={uiStore} name="lightbulb" size={13} />
            <span>提示：用鼠标在正文中划选任意句子，即可呼出「高亮 / 下划线 / 波浪线 / 查词 / AI 助读 / 速记板 / 朗读」工具条</span>
          </div>
          {doc ? (
            doc.content.split(/\n{2,}/).map((para, idx) => renderDecoratedParagraph(para, idx))
          ) : (
            <div style={{ opacity: 0.6 }}>正在加载阅读正文...</div>
          )}
        </div>

        {showSideCards && (
          <div style={{ ...uiCard, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <SpaceIcon uiStore={uiStore} name="highlights" size={14} />
              <span>本篇旁批卡片 ({doc?.highlights.length ?? 0})</span>
            </div>
            {(doc?.highlights ?? []).map((h) => (
              <div
                key={h.id}
                style={{
                  padding: '9px 10px',
                  borderRadius: 8,
                  borderLeft: `3px solid ${COLOR_TOKENS[h.color ?? 'yellow'].hex}`,
                  background: 'rgba(128,128,145,0.07)',
                  fontSize: 12,
                }}
              >
                {h.cardTitle && <div style={{ fontWeight: 600, marginBottom: 4 }}>{h.cardTitle}</div>}
                <div style={{ lineHeight: 1.5, marginBottom: 6 }}>
                  <span style={annotationQuoteStyle(h.style, h.color)}>“{h.content}”</span>
                </div>
                {h.comments?.map((c) => (
                  <div key={c.id} style={{ fontSize: 11, opacity: 0.85, marginBottom: 4 }}>
                    {c.type === 'ai' ? '✦ ' : '✎ '}{c.content}
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap }) => {
                        uiStore.showToast(`已挂载至脑图《${mindMap.title}》`)
                        uiStore.navigateToMindMap(mindMap.id)
                      })
                    }}
                    style={uiPillBtn}
                  >
                    <SpaceIcon uiStore={uiStore} name="mind" size={12} />
                    <span>挂入脑图</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInsertToComposer({
                        id: `hl:${h.id}`,
                        label: `卡片 · ${(h.cardTitle || h.content).slice(0, 14)}`,
                        serializedBlock: `<readingspace-card book="${doc?.title || ''}">\n“${h.content}”\n</readingspace-card>`,
                      })
                    }
                    style={uiPillBtn}
                  >
                    @ 引用
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
