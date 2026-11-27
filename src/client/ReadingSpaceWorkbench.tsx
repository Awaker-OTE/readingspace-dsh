import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type {
  BridgeRuntimeStatus,
  DiscoveredVault,
  HighlightSourceKind,
  OptimizedHighlight,
  QuickNoteRecord,
  ReadingSpaceOverview,
  ReadingSpacePluginConfig,
  SynapsePromptItem,
  VaultNoteSummary,
} from '../core/types.ts'
import { rsApi } from './api.ts'
import type { ReadingSpaceUiStore, WorkbenchTabId } from './state.ts'

export interface WorkbenchProps {
  uiStore: ReadingSpaceUiStore
  mode: 'drawer' | 'sidebar-tab'
  sessionId?: string
  onInsertReference: (item: {
    id: string
    label: string
    serializedBlock: string
  }) => void
}

const SOURCE_META: Record<HighlightSourceKind, { label: string; color: string; bg: string }> = {
  obsidian: { label: 'Obsidian', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.14)' },
  web: { label: 'Web 剪藏', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.14)' },
  marginnote: { label: 'MarginNote', color: '#d97706', bg: 'rgba(217, 119, 6, 0.15)' },
  dsh: { label: 'DSH 洞见', color: '#059669', bg: 'rgba(5, 150, 105, 0.14)' },
}

export function ReadingSpaceWorkbench({ uiStore, mode, onInsertReference }: WorkbenchProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const [overview, setOverview] = useState<ReadingSpaceOverview | null>(null)
  const [highlights, setHighlights] = useState<OptimizedHighlight[]>([])
  const [quickNotes, setQuickNotes] = useState<QuickNoteRecord[]>([])
  const [synapsePrompts, setSynapsePrompts] = useState<SynapsePromptItem[]>([])
  const [notes, setNotes] = useState<VaultNoteSummary[]>([])
  const [vaults, setVaults] = useState<DiscoveredVault[]>([])
  const [config, setConfig] = useState<ReadingSpacePluginConfig | null>(null)
  const [bridge, setBridge] = useState<BridgeRuntimeStatus | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<HighlightSourceKind | 'all'>('all')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Reader state
  const [openedNote, setOpenedNote] = useState<{
    notePath: string
    title: string
    content: string
    highlights: OptimizedHighlight[]
  } | null>(null)

  // Quick capture inputs
  const [newQuickTitle, setNewQuickTitle] = useState('')
  const [newQuickContent, setNewQuickContent] = useState('')
  const [newHighlightQuote, setNewHighlightQuote] = useState('')
  const [newHighlightComment, setNewHighlightComment] = useState('')
  const [showNewHighlightForm, setShowNewHighlightForm] = useState(false)
  const [commentingId, setCommentingId] = useState<string | null>(null)
  const [commentDraft, setCommentDraft] = useState('')

  // Config draft
  const [customVaultInput, setCustomVaultInput] = useState('')

  const reloadAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [ov, hl, qn, nl, vd] = await Promise.all([
        rsApi.overview(),
        rsApi.listHighlights({ query: searchQuery, sourceKind: sourceFilter, limit: 100 }),
        rsApi.listQuickNotes(),
        rsApi.listNotes(60),
        rsApi.discoverVaults(),
      ])
      setOverview(ov)
      setHighlights(hl.highlights)
      setQuickNotes(qn.quickNotes)
      setSynapsePrompts(qn.synapsePrompts)
      setNotes(nl.notes)
      setVaults(vd.vaults)
      setConfig(vd.currentConfig)
      setBridge(vd.bridge)
      setCustomVaultInput(vd.currentConfig.vaultPath)
      uiStore.setBadgeCount(ov.totalHighlights)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [searchQuery, sourceFilter, uiStore])

  useEffect(() => {
    void reloadAll()
  }, [reloadAll, ui.refreshTick])

  useEffect(() => {
    if (ui.selectedNotePath) {
      rsApi
        .readNote(ui.selectedNotePath)
        .then((res) => setOpenedNote(res))
        .catch((err) => setError(err instanceof Error ? err.message : String(err)))
    }
  }, [ui.selectedNotePath])

  const handleQuoteHighlight = (h: OptimizedHighlight, askExplain = false) => {
    const commentsBlock =
      h.comments && h.comments.length > 0
        ? `\n既有批注：\n${h.comments.map((c) => `- [${c.type}] ${c.content}`).join('\n')}`
        : ''
    const pageInfo = h.pageNumber ? ` (P.${h.pageNumber})` : ''
    const serializedBlock = [
      `<readingspace-highlight id="${h.id}" source="${h.sourceKind || 'obsidian'}" path="${h.filePath}">`,
      `来源：${h.sourceTitle || h.filePath}${pageInfo}`,
      `原文摘录：“${h.content}”${commentsBlock}`,
      `</readingspace-highlight>`,
      ...(askExplain ? ['\n请结合以上摘录的核心论点进行深度解析，并指出可延伸思考的方向。'] : []),
    ].join('\n')

    const shortLabel = `摘录 · ${(h.sourceTitle || h.filePath).split('/').pop()?.slice(0, 16) || '卡片'}`
    onInsertReference({
      id: `hl:${h.id}`,
      label: shortLabel,
      serializedBlock,
    })
  }

  const handleQuoteQuickNote = (qn: QuickNoteRecord) => {
    const serializedBlock = [
      `<readingspace-quicknote id="${qn.clientNoteId}" path="${qn.notePath}">`,
      `标题：${qn.title}`,
      `内容：${qn.content}`,
      `</readingspace-quicknote>`,
    ].join('\n')
    onInsertReference({
      id: `qn:${qn.clientNoteId}`,
      label: `闪念 · ${qn.title.slice(0, 16)}`,
      serializedBlock,
    })
  }

  const handleCreateQuickNote = async () => {
    if (!newQuickContent.trim()) return
    try {
      await rsApi.createQuickNote({
        title: newQuickTitle.trim() || undefined,
        content: newQuickContent.trim(),
        tags: ['闪念', 'dsh'],
      })
      setNewQuickTitle('')
      setNewQuickContent('')
      uiStore.showToast('已保存闪念笔记至 ReadingSpace/Inbox')
      await reloadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCreateHighlight = async () => {
    if (!newHighlightQuote.trim()) return
    try {
      await rsApi.createHighlight({
        content: newHighlightQuote.trim(),
        comment: newHighlightComment.trim() || undefined,
        sourceTitle: 'DSH 阅读空间手动摘录',
        tags: ['dsh', '手动摘录'],
      })
      setNewHighlightQuote('')
      setNewHighlightComment('')
      setShowNewHighlightForm(false)
      uiStore.showToast('已新增高亮卡片')
      await reloadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSaveComment = async (highlightId: string) => {
    if (!commentDraft.trim()) return
    try {
      await rsApi.addComment(highlightId, commentDraft.trim(), 'manual')
      setCommentingId(null)
      setCommentDraft('')
      uiStore.showToast('已追加批注')
      await reloadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSwitchVault = async (targetPath: string) => {
    if (!targetPath.trim()) return
    try {
      await rsApi.updateConfig({ vaultPath: targetPath.trim() })
      setOpenedNote(null)
      uiStore.showToast(`已切换知识库：${targetPath.split('/').pop()}`)
      await reloadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSimulateBridge = async (kind: 'web' | 'marginnote') => {
    try {
      await rsApi.simulateBridge(kind)
      uiStore.showToast(
        kind === 'marginnote'
          ? '已模拟导入一条 MarginNote v1 摘录卡！'
          : '已模拟同步一条 ReadingSpace Web 网页划线！',
      )
      uiStore.setActiveTab('highlights')
      await reloadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const tabs: Array<{ id: WorkbenchTabId; label: string; count?: number }> = [
    { id: 'highlights', label: '高亮空间', count: overview?.totalHighlights },
    { id: 'quicknotes', label: '思跃闪念', count: overview?.totalQuickNotes },
    { id: 'reader', label: '笔记阅读', count: overview?.totalMarkdownNotes },
    { id: 'hub', label: '多端中枢' },
  ]

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        background: 'var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #18181c))',
        color: 'var(--dsw-alias-text-primary, inherit)',
        fontFamily: 'inherit',
        fontSize: 13,
        overflow: 'hidden',
      }}
    >
      {/* Top Brand & Vault Bar */}
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.2))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          background: 'linear-gradient(90deg, rgba(59,130,246,0.09), rgba(139,92,246,0.06))',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 7,
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 12,
              flexShrink: 0,
            }}
          >
            RS
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              ReadingSpace · {overview?.vaultName || '加载中'}
            </div>
            <div style={{ fontSize: 11, opacity: 0.68, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background:
                    bridge?.standaloneState === 'listening'
                      ? '#10b981'
                      : bridge?.standaloneState === 'obsidian-occupied'
                        ? '#3b82f6'
                        : '#f59e0b',
                }}
              />
              <span>
                {bridge?.standaloneState === 'listening'
                  ? `Bridge :${bridge.standalonePort} 守护中`
                  : bridge?.standaloneState === 'obsidian-occupied'
                    ? '与 Obsidian 共享协同中'
                    : 'DSH 内置路由就绪'}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => void reloadAll()}
            title="刷新知识库"
            style={iconBtnStyle}
          >
            ↻
          </button>
          {mode === 'drawer' && (
            <>
              <button
                type="button"
                onClick={uiStore.toggleWideMode}
                title={ui.wideMode ? '切换标准宽度' : '切换宽屏阅读'}
                style={iconBtnStyle}
              >
                {ui.wideMode ? '⇥' : '⇤'}
              </button>
              <button
                type="button"
                onClick={uiStore.closeDrawer}
                title="收起面板"
                style={iconBtnStyle}
              >
                ✕
              </button>
            </>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 4,
          padding: '6px 10px',
          borderBottom: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.16))',
          flexShrink: 0,
        }}
      >
        {tabs.map((tab) => {
          const active = ui.activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => uiStore.setActiveTab(tab.id)}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: 7,
                border: 'none',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: active ? 600 : 500,
                background: active ? 'rgba(99, 102, 241, 0.16)' : 'transparent',
                color: active ? '#818cf8' : 'inherit',
                opacity: active ? 1 : 0.78,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              }}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span style={{ fontSize: 10, opacity: 0.8, padding: '0 5px', borderRadius: 10, background: 'rgba(128,128,145,0.16)' }}>
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Toast / Error Banner */}
      {ui.toastMessage && (
        <div
          style={{
            margin: '8px 12px 0',
            padding: '6px 10px',
            borderRadius: 7,
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#10b981',
            fontSize: 12,
          }}
        >
          ✓ {ui.toastMessage}
        </div>
      )}
      {error && (
        <div
          style={{
            margin: '8px 12px 0',
            padding: '6px 10px',
            borderRadius: 7,
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#f87171',
            fontSize: 12,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{error}</span>
          <span style={{ cursor: 'pointer' }} onClick={() => setError(null)}>✕</span>
        </div>
      )}

      {/* Main Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* TAB 1: HIGHLIGHT SPACE */}
        {ui.activeTab === 'highlights' && (
          <>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索书摘、MarginNote 卡片、标签或批注...（聊天框也可敲 @ 引用）"
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => setShowNewHighlightForm((v) => !v)}
                style={primaryBtnStyle}
              >
                + 摘录
              </button>
            </div>

            {/* Source Filter Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(
                [
                  ['all', `全部 (${overview?.totalHighlights ?? 0})`],
                  ['obsidian', `Obsidian (${overview?.bySource?.obsidian ?? 0})`],
                  ['web', `Web 剪藏 (${overview?.bySource?.web ?? 0})`],
                  ['marginnote', `MarginNote (${overview?.bySource?.marginnote ?? 0})`],
                  ['dsh', `DSH (${overview?.bySource?.dsh ?? 0})`],
                ] as const
              ).map(([key, label]) => {
                const selected = sourceFilter === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSourceFilter(key)}
                    style={{
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11,
                      cursor: 'pointer',
                      border: selected ? '1px solid rgba(99,102,241,0.6)' : '1px solid rgba(128,128,145,0.22)',
                      background: selected ? 'rgba(99,102,241,0.16)' : 'transparent',
                      color: 'inherit',
                    }}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            {showNewHighlightForm && (
              <div style={cardStyle}>
                <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 12 }}>新建高亮摘录卡片</div>
                <textarea
                  rows={3}
                  value={newHighlightQuote}
                  onChange={(e) => setNewHighlightQuote(e.target.value)}
                  placeholder="粘贴或输入核心原文句子..."
                  style={{ ...inputStyle, width: '100%', resize: 'vertical', marginBottom: 6 }}
                />
                <input
                  type="text"
                  value={newHighlightComment}
                  onChange={(e) => setNewHighlightComment(e.target.value)}
                  placeholder="可选：写下你的初步想法或批注"
                  style={{ ...inputStyle, width: '100%', marginBottom: 8 }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button type="button" onClick={() => setShowNewHighlightForm(false)} style={ghostBtnStyle}>取消</button>
                  <button type="button" onClick={() => void handleCreateHighlight()} style={primaryBtnStyle}>保存卡片</button>
                </div>
              </div>
            )}

            {loading && highlights.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', opacity: 0.6 }}>正在加载高亮空间...</div>
            ) : highlights.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', opacity: 0.65 }}>
                暂无匹配的高亮卡片。可在「多端中枢」切换本地 Obsidian Vault 或模拟导入数据。
              </div>
            ) : (
              highlights.map((h) => {
                const sk = h.sourceKind || 'obsidian'
                const badge = SOURCE_META[sk] || SOURCE_META.obsidian
                return (
                  <div
                    key={h.id}
                    style={{
                      ...cardStyle,
                      borderLeft: `3.5px solid ${badge.color}`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 600,
                            color: badge.color,
                            background: badge.bg,
                            flexShrink: 0,
                          }}
                        >
                          {badge.label}
                        </span>
                        <span
                          onClick={() => !h.filePath.startsWith('marginnote:') && uiStore.openNoteInReader(h.filePath)}
                          style={{
                            fontSize: 11,
                            opacity: 0.75,
                            cursor: h.filePath.startsWith('marginnote:') ? 'default' : 'pointer',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={h.filePath}
                        >
                          {h.sourceTitle || h.filePath}
                          {h.pageNumber ? ` · P.${h.pageNumber}` : ''}
                        </span>
                      </div>
                    </div>

                    <div style={{ lineHeight: 1.6, fontSize: 13, marginBottom: 8, whiteSpace: 'pre-wrap' }}>
                      “{h.content}”
                    </div>

                    {h.tags && h.tags.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                        {h.tags.map((tag) => (
                          <span
                            key={tag}
                            style={{
                              fontSize: 10,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: 'rgba(128,128,145,0.14)',
                              opacity: 0.85,
                            }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {h.comments && h.comments.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: 'rgba(128,128,145,0.08)',
                          marginBottom: 8,
                          fontSize: 12,
                        }}
                      >
                        {h.comments.map((c) => (
                          <div key={c.id} style={{ lineHeight: 1.45 }}>
                            <span style={{ fontWeight: 600, color: c.type === 'ai' ? '#818cf8' : '#10b981', marginRight: 6 }}>
                              {c.type === 'ai' ? '✦ AI 助读' : '✎ 批注'}
                            </span>
                            <span>{c.content}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {commentingId === h.id && (
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <input
                          type="text"
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          placeholder="输入批注内容，回车保存..."
                          onKeyDown={(e) => e.key === 'Enter' && void handleSaveComment(h.id)}
                          style={{ ...inputStyle, flex: 1 }}
                        />
                        <button type="button" onClick={() => void handleSaveComment(h.id)} style={primaryBtnStyle}>
                          保存
                        </button>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleQuoteHighlight(h, false)}
                        style={actionPillStyle}
                      >
                        @ 引用到对话
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuoteHighlight(h, true)}
                        style={actionPillStyle}
                      >
                        ✦ 让 AI 精读解析
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCommentingId(commentingId === h.id ? null : h.id)
                          setCommentDraft('')
                        }}
                        style={actionPillStyle}
                      >
                        ✎ 批注
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </>
        )}

        {/* TAB 2: QUICKNOTES & SYNAPSE */}
        {ui.activeTab === 'quicknotes' && (
          <>
            <div style={cardStyle}>
              <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>⚡ 快速捕捉思跃闪念（同步落盘至 `ReadingSpace/Inbox`）</div>
              <input
                type="text"
                value={newQuickTitle}
                onChange={(e) => setNewQuickTitle(e.target.value)}
                placeholder="可选标题..."
                style={{ ...inputStyle, width: '100%', marginBottom: 6 }}
              />
              <textarea
                rows={3}
                value={newQuickContent}
                onChange={(e) => setNewQuickContent(e.target.value)}
                placeholder="随时记下阅读灵感、问题或跨书联想..."
                style={{ ...inputStyle, width: '100%', resize: 'vertical', marginBottom: 8 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => void handleCreateQuickNote()} style={primaryBtnStyle}>
                  保存闪念笔记
                </button>
              </div>
            </div>

            {synapsePrompts.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.7 }}>浏览器 Synapse 提示词缓冲区</div>
                {synapsePrompts.map((sp) => (
                  <div key={sp.id} style={{ ...cardStyle, borderLeft: '3px solid #ec4899' }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{sp.title}</div>
                    <div style={{ fontSize: 12, opacity: 0.9, marginBottom: 6, whiteSpace: 'pre-wrap' }}>{sp.content}</div>
                    <button
                      type="button"
                      onClick={() =>
                        onInsertReference({
                          id: `syn:${sp.id}`,
                          label: `Synapse · ${sp.title.slice(0, 14)}`,
                          serializedBlock: `<readingspace-synapse title="${sp.title}">\n${sp.content}\n</readingspace-synapse>`,
                        })
                      }
                      style={actionPillStyle}
                    >
                      @ 注入当前对话
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.7 }}>已归档闪念 ({quickNotes.length})</div>
            {quickNotes.map((qn) => (
              <div key={qn.clientNoteId} style={{ ...cardStyle, borderLeft: '3px solid #10b981' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>{qn.title}</span>
                  <span style={{ fontSize: 10, opacity: 0.6 }}>{qn.notePath}</span>
                </div>
                <div style={{ lineHeight: 1.55, marginBottom: 8, whiteSpace: 'pre-wrap' }}>{qn.content}</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => handleQuoteQuickNote(qn)} style={actionPillStyle}>
                    @ 引用到对话
                  </button>
                  <button type="button" onClick={() => uiStore.openNoteInReader(qn.notePath)} style={actionPillStyle}>
                    打开 Markdown
                  </button>
                </div>
              </div>
            ))}
          </>
        )}

        {/* TAB 3: MARKDOWN READER PREVIEW */}
        {ui.activeTab === 'reader' && (
          <>
            {openedNote ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <button type="button" onClick={() => setOpenedNote(null)} style={ghostBtnStyle}>
                    ← 返回笔记列表
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onInsertReference({
                        id: `note:${openedNote.notePath}`,
                        label: `笔记 · ${openedNote.title.slice(0, 16)}`,
                        serializedBlock: `<readingspace-note path="${openedNote.notePath}">\n${openedNote.content}\n</readingspace-note>`,
                      })
                    }
                    style={primaryBtnStyle}
                  >
                    @ 整篇引用至对话
                  </button>
                </div>
                <div style={cardStyle}>
                  <div style={{ fontSize: 11, opacity: 0.65, marginBottom: 6 }}>{openedNote.notePath}</div>
                  <pre
                    style={{
                      margin: 0,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'inherit',
                      lineHeight: 1.65,
                      fontSize: 13,
                    }}
                  >
                    {openedNote.content}
                  </pre>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11, opacity: 0.7 }}>点击任意 Markdown 读书笔记、Web 剪藏或 MarginNote 导出文档进行对照阅读：</div>
                {notes.map((n) => (
                  <div
                    key={n.notePath}
                    onClick={() => void rsApi.readNote(n.notePath).then(setOpenedNote)}
                    style={{
                      ...cardStyle,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, marginBottom: 2 }}>{n.title}</div>
                      <div style={{ fontSize: 11, opacity: 0.65 }}>{n.notePath}</div>
                    </div>
                    {n.highlightCount > 0 && (
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(99,102,241,0.14)',
                          color: '#818cf8',
                          fontSize: 11,
                          flexShrink: 0,
                        }}
                      >
                        {n.highlightCount} 条高亮
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 4: MULTI-EDITION HUB & VAULT SWITCHER */}
        {ui.activeTab === 'hub' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Discovered Vaults */}
            <div style={cardStyle}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>1. 知识库目录绑定（与 Obsidian 100% 文件同构）</div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>
                已自动扫描本机安装的 Obsidian Vault。既可使用默认独立库，也可一键切换到现有 Obsidian Vault 实现零迁移共享：
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                {vaults.map((v) => {
                  const isCurrent = config?.vaultPath === v.path
                  return (
                    <div
                      key={v.path}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: isCurrent ? '1px solid #6366f1' : '1px solid rgba(128,128,145,0.2)',
                        background: isCurrent ? 'rgba(99,102,241,0.10)' : 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 12 }}>
                          {v.name}{' '}
                          {v.hasReadingSpaceData && (
                            <span style={{ color: '#10b981', fontSize: 10 }}>[含 ReadingSpace 数据]</span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, opacity: 0.65, wordBreak: 'break-all' }}>{v.path}</div>
                      </div>
                      <button
                        type="button"
                        disabled={isCurrent}
                        onClick={() => void handleSwitchVault(v.path)}
                        style={isCurrent ? ghostBtnStyle : primaryBtnStyle}
                      >
                        {isCurrent ? '当前使用' : '切换至此库'}
                      </button>
                    </div>
                  )
                })}
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  value={customVaultInput}
                  onChange={(e) => setCustomVaultInput(e.target.value)}
                  placeholder="或输入任意本地文件夹绝对路径..."
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button type="button" onClick={() => void handleSwitchVault(customVaultInput)} style={ghostBtnStyle}>
                  应用路径
                </button>
              </div>
            </div>

            {/* Multi-Edition Bridge Status */}
            <div style={cardStyle}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>2. ReadingSpace Web & MarginNote 跨端接入网关</div>
              <div style={{ fontSize: 12, lineHeight: 1.6, opacity: 0.88, marginBottom: 8 }}>
                <div>• 状态：{bridge?.standaloneMessage}</div>
                <div>• 独立桥接地址：`http://127.0.0.1:{config?.bridgePort ?? 27124}/api/v1`</div>
                <div>• 配对 Token：`{config?.bridgeToken || '(未设置)'}`</div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => void handleSimulateBridge('web')}
                  style={actionPillStyle}
                >
                  ⚡ 模拟 Web 浏览器划线同步
                </button>
                <button
                  type="button"
                  onClick={() => void handleSimulateBridge('marginnote')}
                  style={actionPillStyle}
                >
                  ⚡ 模拟 MarginNote 摘录包导入
                </button>
              </div>
            </div>

            {/* Agent Capabilities Summary */}
            <div style={cardStyle}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>3. 已注入 DeepSeek Harness 的原生能力</div>
              <div style={{ fontSize: 12, lineHeight: 1.65, opacity: 0.85 }}>
                <div>• **行内引用**：在对话输入框输入 `@` 即可搜索并插入书摘、MN 卡片或闪念</div>
                <div>• **Agent 工具**：`rs_overview`、`rs_search_highlights`、`rs_read_note`、`rs_save_insight`、`rs_import_marginnote`</div>
                <div>• **内置助读技能**：输入 `/readingspace-companion` 或直接让 AI 检索阅读笔记</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const iconBtnStyle: React.CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 6,
  border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.22))',
  background: 'transparent',
  color: 'inherit',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 13,
}

const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 7,
  border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.28))',
  background: 'var(--dsw-alias-bg-base, rgba(0,0,0,0.12))',
  color: 'inherit',
  fontSize: 12,
  outline: 'none',
  boxSizing: 'border-box',
}

const cardStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 9,
  border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.18))',
  background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.06))',
}

const primaryBtnStyle: React.CSSProperties = {
  padding: '5px 11px',
  borderRadius: 7,
  border: 'none',
  background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
  color: '#fff',
  fontWeight: 600,
  fontSize: 12,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

const ghostBtnStyle: React.CSSProperties = {
  padding: '5px 10px',
  borderRadius: 7,
  border: '1px solid rgba(128,128,145,0.28)',
  background: 'transparent',
  color: 'inherit',
  fontSize: 12,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

const actionPillStyle: React.CSSProperties = {
  padding: '3px 9px',
  borderRadius: 6,
  border: '1px solid rgba(99,102,241,0.32)',
  background: 'rgba(99,102,241,0.09)',
  color: 'inherit',
  fontSize: 11,
  cursor: 'pointer',
}
