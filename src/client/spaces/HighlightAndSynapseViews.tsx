import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type {
  AnnotationStyle,
  HighlightColor,
  OptimizedHighlight,
  QuickNoteRecord,
  SynapsePromptItem,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { SpaceIcon, type RsIconName } from '../icons.tsx'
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

export function HighlightSpaceView({ overview, uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const [highlights, setHighlights] = useState<OptimizedHighlight[]>([])
  const [query, setQuery] = useState('')
  const [styleFilter, setStyleFilter] = useState<AnnotationStyle | 'all'>('all')
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all')
  const [commentingId, setCommentingId] = useState<string | null>(null)
  const [commentDraft, setCommentDraft] = useState('')

  const loadCards = useCallback(async () => {
    const res = await rsApi.listHighlights({
      query,
      archiveId: ui.highlightArchiveFilter ?? undefined,
      style: styleFilter,
      color: colorFilter,
      limit: 150,
    })
    setHighlights(res.highlights)
  }, [query, ui.highlightArchiveFilter, styleFilter, colorFilter])

  useEffect(() => {
    void loadCards()
  }, [loadCards, ui.refreshTick])

  const handleSaveComment = async (id: string) => {
    if (!commentDraft.trim()) return
    await rsApi.addComment(id, commentDraft.trim(), 'manual')
    setCommentingId(null)
    setCommentDraft('')
    uiStore.showToast('已保存卡片批注')
    await loadCards()
    await onReloadOverview()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Pure Reading-Dimension Filter Bar (No external app clutter!) */}
      <div style={{ ...uiCard, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索卡片标题、摘录原句、标签或批注思考..."
            style={{ ...uiInput, flex: 1, minWidth: 220 }}
          />
          <select
            value={ui.highlightArchiveFilter ?? ''}
            onChange={(e) => uiStore.navigateToBookHighlights(e.target.value || null)}
            style={uiInput}
          >
            <option value="">全部书籍与文章</option>
            {(overview?.recentArchives ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                《{a.title}》
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['all', null, '全部标注样式'],
                ['highlight', 'highlighter', '高亮'],
                ['underline', 'underline', '下划线'],
                ['wavy', 'wavy', '波浪存疑'],
              ] as Array<[AnnotationStyle | 'all', RsIconName | null, string]>
            ).map(([st, ic, label]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStyleFilter(st)}
                style={{
                  ...uiPillBtn,
                  background: styleFilter === st ? 'rgba(99,102,241,0.22)' : 'transparent',
                }}
              >
                {ic && <SpaceIcon uiStore={uiStore} name={ic} size={12} />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, opacity: 0.68 }}>语义色彩：</span>
            <button
              type="button"
              onClick={() => setColorFilter('all')}
              style={{ ...uiPillBtn, background: colorFilter === 'all' ? 'rgba(99,102,241,0.22)' : 'transparent' }}
            >
              全部
            </button>
            {(['yellow', 'green', 'purple', 'blue'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColorFilter(c)}
                style={{
                  ...uiPillBtn,
                  borderColor: COLOR_TOKENS[c].hex,
                  background: colorFilter === c ? COLOR_TOKENS[c].softBg : 'transparent',
                }}
              >
                {COLOR_TOKENS[c].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 12 }}>
        {highlights.map((h) => {
          const cToken = COLOR_TOKENS[h.color ?? 'yellow'] ?? COLOR_TOKENS.yellow
          return (
            <div
              key={h.id}
              style={{
                ...uiCard,
                borderLeft: `4px solid ${cToken.hex}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, marginBottom: 6 }}>
                  <span style={{ padding: '1px 7px', borderRadius: 4, background: cToken.softBg, color: cToken.hex, fontWeight: 600 }}>
                    {STYLE_LABELS[h.style ?? 'highlight']} · {cToken.label}
                  </span>
                  <span
                    onClick={() => uiStore.navigateToReader(h.archiveId || h.filePath, h.content)}
                    style={{ opacity: 0.72, cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    《{(h.sourceTitle || h.filePath).split('/').pop()}》
                  </span>
                </div>

                {h.cardTitle && <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{h.cardTitle}</div>}

                <div style={{ lineHeight: 1.68, fontSize: 13, marginBottom: 8 }}>
                  <span style={annotationQuoteStyle(h.style, h.color)}>“{h.content}”</span>
                </div>

                {h.comments && h.comments.length > 0 && (
                  <div style={{ padding: '7px 9px', borderRadius: 7, background: 'rgba(128,128,145,0.09)', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                    {h.comments.map((c) => (
                      <div key={c.id}>
                        <strong style={{ color: c.type === 'ai' ? '#818cf8' : '#10b981' }}>
                          {c.type === 'ai' ? '✦ AI 批注：' : '✎ 批注：'}
                        </strong>
                        {c.content}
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
                      onKeyDown={(e) => e.key === 'Enter' && void handleSaveComment(h.id)}
                      placeholder="输入你的思考批注..."
                      style={{ ...uiInput, flex: 1 }}
                    />
                    <button type="button" onClick={() => void handleSaveComment(h.id)} style={uiPrimaryBtn}>保存</button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() =>
                    onInsertToComposer({
                      id: `hl:${h.id}`,
                      label: `摘录卡 · ${(h.cardTitle || h.content).slice(0, 14)}`,
                      serializedBlock: `<readingspace-card id="${h.id}" title="${h.cardTitle || ''}" source="${h.sourceTitle || h.filePath}">\n“${h.content}”\n</readingspace-card>`,
                    })
                  }
                  style={uiPillBtn}
                >
                  @ 引用对话
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void rsApi.upsertSynapse({
                      title: h.cardTitle || `卡片：${h.content.slice(0, 18)}`,
                      content: `“${h.content}”`,
                      sourceTitle: h.sourceTitle,
                      selected: true,
                    }).then(() => {
                      uiStore.showToast('已加入 Synapse 速记板')
                      void onReloadOverview()
                    })
                  }}
                  style={uiPillBtn}
                >
                  + 速记板
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void rsApi.attachHighlightToMindMap(h.id).then(({ mindMap }) => {
                      uiStore.showToast(`已挂载到脑图《${mindMap.title}》`)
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
                  onClick={() => {
                    setCommentingId(commentingId === h.id ? null : h.id)
                    setCommentDraft('')
                  }}
                  style={uiPillBtn}
                >
                  <SpaceIcon uiStore={uiStore} name="pencil" size={12} />
                  <span>批注</span>
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Dual-Column Synapse Space:
 * Left: Flash Notes & Actionable Reading Tasks
 * Right: Synapse Staging Board (Collect -> Reorder -> Compose into DSH Input without auto-sending!)
 */
export function SynapseSpaceView({ uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const [quickNotes, setQuickNotes] = useState<QuickNoteRecord[]>([])
  const [staging, setStaging] = useState<SynapsePromptItem[]>([])
  const [noteTitle, setNoteTitle] = useState('')
  const [noteBody, setNoteBody] = useState('')
  const [kind, setKind] = useState<'note' | 'todo'>('note')
  const [stagingInput, setStagingInput] = useState('')
  const [customInstruction, setCustomInstruction] = useState('')

  const reload = useCallback(async () => {
    const res = await rsApi.listQuickNotes()
    setQuickNotes(res.quickNotes)
    setStaging(res.synapsePrompts)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const handleCreateQuick = async () => {
    if (!noteBody.trim()) return
    await rsApi.upsertQuickNote({
      kind,
      title: noteTitle.trim() || noteBody.trim().slice(0, 26),
      content: noteBody.trim(),
      tags: [kind === 'todo' ? '待办' : '闪念'],
    })
    setNoteTitle('')
    setNoteBody('')
    uiStore.showToast('已保存至思跃闪念空间')
    await reload()
    await onReloadOverview()
  }

  const handleAddStaging = async () => {
    if (!stagingInput.trim()) return
    const res = await rsApi.upsertSynapse({
      content: stagingInput.trim(),
      selected: true,
    })
    setStaging(res.synapsePrompts)
    setStagingInput('')
    await onReloadOverview()
  }

  const handleComposeToDshInput = () => {
    const activeItems = staging.filter((s) => s.selected !== false)
    if (activeItems.length === 0 && !customInstruction.trim()) {
      uiStore.showToast('请至少保留一条速记板内容')
      return
    }
    const assembled = [
      '<readingspace-synapse-bundle>',
      ...activeItems.map((item, idx) => `[片段 ${idx + 1}] ${item.title}\n${item.content}`),
      '</readingspace-synapse-bundle>',
      ...(customInstruction.trim() ? ['', customInstruction.trim()] : []),
    ].join('\n\n')

    onInsertToComposer(
      {
        id: `synapse-bundle:${Date.now()}`,
        label: `Synapse 组装 (${activeItems.length} 项)`,
        serializedBlock: assembled,
      },
      true,
    )
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
      {/* Left Column: Flash Notes & Reading Todos */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={uiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <SpaceIcon uiStore={uiStore} name="synapse" size={15} />
              <span>思跃闪念 · 阅读待办</span>
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => setKind('note')}
                style={{ ...uiPillBtn, background: kind === 'note' ? 'rgba(99,102,241,0.22)' : 'transparent' }}
              >
                灵感闪念
              </button>
              <button
                type="button"
                onClick={() => setKind('todo')}
                style={{ ...uiPillBtn, background: kind === 'todo' ? 'rgba(16,185,129,0.22)' : 'transparent' }}
              >
                阅读待办
              </button>
            </div>
          </div>
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="简短标题（可选）..."
            style={{ ...uiInput, width: '100%', marginBottom: 6 }}
          />
          <textarea
            rows={3}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="记录一闪而过的读书念头、写作提纲或待查问题..."
            style={{ ...uiInput, width: '100%', resize: 'vertical', marginBottom: 8 }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => void handleCreateQuick()} style={uiPrimaryBtn}>
              保存{kind === 'todo' ? '待办' : '闪念'}
            </button>
          </div>
        </div>

        {quickNotes.map((qn) => (
          <div
            key={qn.clientNoteId}
            style={{
              ...uiCard,
              borderLeft: `3.5px solid ${qn.kind === 'todo' ? (qn.completed ? '#6b7280' : '#10b981') : '#6366f1'}`,
              opacity: qn.completed ? 0.68 : 1,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              {qn.kind === 'todo' && (
                <input
                  type="checkbox"
                  checked={qn.completed}
                  onChange={() => void rsApi.toggleTodo(qn.clientNoteId).then(() => { void reload(); void onReloadOverview() })}
                />
              )}
              <span style={{ fontWeight: 700, textDecoration: qn.completed ? 'line-through' : 'none' }}>
                {qn.title}
              </span>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.55, marginBottom: 8, whiteSpace: 'pre-wrap' }}>{qn.content}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => {
                  void rsApi.upsertSynapse({ title: qn.title, content: qn.content, selected: true }).then((r) => {
                    setStaging(r.synapsePrompts)
                    uiStore.showToast('已推入右侧 Synapse 速记板')
                  })
                }}
                style={uiPillBtn}
              >
                → 推入速记板
              </button>
              <button
                type="button"
                onClick={() =>
                  onInsertToComposer({
                    id: `qn:${qn.clientNoteId}`,
                    label: `闪念 · ${qn.title.slice(0, 14)}`,
                    serializedBlock: `<readingspace-note title="${qn.title}">\n${qn.content}\n</readingspace-note>`,
                  })
                }
                style={uiPillBtn}
              >
                @ 引用对话
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Right Column: Synapse Staging Board */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            ...uiCard,
            border: '1px solid rgba(139, 92, 246, 0.35)',
            background: 'linear-gradient(145deg, rgba(139,92,246,0.09), rgba(59,130,246,0.05))',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 7 }}>
            <SpaceIcon uiStore={uiStore} name="puzzle" size={16} />
            <span>Synapse 速记板（提示词拼装工作台）</span>
          </div>
          <div style={{ fontSize: 12, opacity: 0.76, marginBottom: 10 }}>
            先从不同书籍与卡片中收集片段、自由调整上下文顺序，最后一键填入 DSH 输入框（遵循安全边界：只填入草稿，由你确认后手动发送）。
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <input
              type="text"
              value={stagingInput}
              onChange={(e) => setStagingInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleAddStaging()}
              placeholder="新增一段上下文素材或追问要点..."
              style={{ ...uiInput, flex: 1 }}
            />
            <button type="button" onClick={() => void handleAddStaging()} style={uiGhostBtn}>+ 添加片段</button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            {staging.map((item, idx) => (
              <div
                key={item.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--dsw-alias-bg-base, rgba(0,0,0,0.16))',
                  border: '1px solid rgba(128,128,145,0.2)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontWeight: 600, fontSize: 12 }}>
                    #{idx + 1} · {item.title}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => void rsApi.reorderSynapse(item.id, 'up').then((r) => setStaging(r.synapsePrompts))}
                      style={uiPillBtn}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => void rsApi.reorderSynapse(item.id, 'down').then((r) => setStaging(r.synapsePrompts))}
                      style={uiPillBtn}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => void rsApi.deleteSynapse(item.id).then((r) => { setStaging(r.synapsePrompts); void onReloadOverview() })}
                      style={uiPillBtn}
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: 12, opacity: 0.88, whiteSpace: 'pre-wrap' }}>{item.content}</div>
              </div>
            ))}
          </div>

          <textarea
            rows={2}
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="可选：补充本轮希望 DeepSeek 完成的分析指令（如：对比以上两段观点的异同并列出大纲）..."
            style={{ ...uiInput, width: '100%', resize: 'vertical', marginBottom: 10 }}
          />

          <button type="button" onClick={handleComposeToDshInput} style={{ ...uiPrimaryBtn, width: '100%', padding: '8px 14px' }}>
            ↗ 组装并填入 DSH 对话输入框（不自动发送）
          </button>
        </div>
      </div>
    </div>
  )
}
