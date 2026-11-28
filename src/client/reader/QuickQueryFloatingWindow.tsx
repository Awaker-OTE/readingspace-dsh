import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { DshModelRoute, QuickQueryEngineMode, QuickQueryTemplate } from '../../core/types.ts'
import { CLIENT_DEFAULT_QUICK_TEMPLATES, rsApi, streamReadingSpaceQuery } from '../api.ts'
import { RsBtnLabel, RsIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'

const mdRenderer = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
})

const KNOWN_TEMPLATE_ICONS = new Set<string>([
  'lightbulb',
  'globe',
  'reader',
  'mind',
  'puzzle',
  'sparkles',
  'search',
  'synapse',
])

function encodeModelKey(route: DshModelRoute | null | undefined): string {
  return route?.provider && route?.model ? `${route.provider}::${route.model}` : ''
}

function decodeModelKey(raw: string): DshModelRoute | null {
  const idx = raw.indexOf('::')
  if (idx <= 0) return null
  const provider = raw.slice(0, idx).trim()
  const model = raw.slice(idx + 2).trim()
  return provider && model ? { provider, model } : null
}

export interface QuickQueryPanelBodyProps {
  uiStore: ReadingSpaceUiStore
  onInsertToComposer?: (
    item: { id: string; label: string; serializedBlock: string },
    plainDraftMode?: boolean,
  ) => void
  onSavedArtifact?: () => void
}

export function QuickQueryPanelBody({
  uiStore,
  onInsertToComposer,
  onSavedArtifact,
}: QuickQueryPanelBodyProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const queryCtx = ui.quickQuery

  const templates = useMemo(() => {
    const list = Array.isArray(ui.quickTemplates) ? ui.quickTemplates : []
    const active = list.filter((t) => t && t.enabled !== false)
    return active.length > 0 ? active : CLIENT_DEFAULT_QUICK_TEMPLATES
  }, [ui.quickTemplates])

  const [selectedTplId, setSelectedTplId] = useState<string>('quick-explain')
  const [engineMode, setEngineMode] = useState<QuickQueryEngineMode>('fast-llm')
  const [answerMd, setAnswerMd] = useState('')
  const [modelLabel, setModelLabel] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [toolSteps, setToolSteps] = useState<Array<{ tool: string; status: string; summary: string }>>([])
  const [followUp, setFollowUp] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const lastLaunchSeqRef = useRef<number>(-1)

  const selectedTpl = useMemo(
    () => templates.find((t) => t.id === selectedTplId) ?? templates[0],
    [templates, selectedTplId],
  )

  // Clean Master-Detail ("总—分") Resolution:
  // `ownModelOverride` is strictly this sub-feature's own `modelOverride` (`null` means follow Master Default).
  const ownModelOverride: DshModelRoute | null =
    selectedTpl?.modelOverride?.provider && selectedTpl?.modelOverride?.model
      ? selectedTpl.modelOverride
      : null

  const resolveEffectiveOverrideForTpl = useCallback(
    (tplId: string): DshModelRoute | null => {
      const tpl = templates.find((t) => t.id === tplId)
      if (tpl?.modelOverride?.provider && tpl?.modelOverride?.model) {
        return tpl.modelOverride
      }
      return ui.quickQueryModelOverride
    },
    [templates, ui.quickQueryModelOverride],
  )

  const activeModelOverride = resolveEffectiveOverrideForTpl(selectedTplId)

  const runStreamQuery = useCallback(
    async (opts: {
      tplId: string
      mode: QuickQueryEngineMode
      followUpQuestion?: string
      previousAnswer?: string
      explicitModelOverride?: DshModelRoute | null
    }) => {
      if (!queryCtx?.selectedText) return
      abortRef.current?.abort()
      const ctrl = new AbortController()
      abortRef.current = ctrl

      setStreaming(true)
      setErrorText(null)
      setToolSteps([])
      if (!opts.followUpQuestion) {
        setAnswerMd('')
      } else {
        setAnswerMd((prev) => `${prev}\n\n---\n**追问：${opts.followUpQuestion}**\n\n`)
      }

      const routeToUse =
        opts.explicitModelOverride !== undefined
          ? opts.explicitModelOverride
          : resolveEffectiveOverrideForTpl(opts.tplId)

      try {
        await streamReadingSpaceQuery(
          {
            mode: opts.mode,
            templateId: opts.tplId,
            followUpQuestion: opts.followUpQuestion,
            previousAnswer: opts.previousAnswer,
            selectedText: queryCtx.selectedText,
            context: queryCtx.context,
            bookTitle: queryCtx.bookTitle,
            location: queryCtx.location,
            archiveId: queryCtx.archiveId,
            modelOverride: routeToUse,
          },
          {
            onToolStep: (step) => {
              setToolSteps((prev) => {
                const idx = prev.findIndex((p) => p.tool === step.tool)
                if (idx >= 0) {
                  const copy = [...prev]
                  copy[idx] = step
                  return copy
                }
                return [...prev, step]
              })
            },
            onDelta: (delta) => {
              setAnswerMd((prev) => prev + delta)
            },
            onDone: (done) => {
              setModelLabel(done.model || '')
              // Auto-sediment vocabulary lookup & Obsidian-style Fusion Card when enabled
              const full = (done.fullText || '').trim()
              const sel = queryCtx.selectedText.trim()
              if (
                !opts.followUpQuestion &&
                full &&
                queryCtx.filePath &&
                (ui.readerPrefs?.fusionCardEnabled !== false || opts.tplId === 'word-detail') &&
                sel.length >= 2 &&
                sel.length <= 120
              ) {
                const cleanBrief = full
                  .replace(/[#>*_`~-]/g, '')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 150)
                void rsApi
                  .upsertLookupMark({
                    filePath: queryCtx.filePath,
                    archiveId: queryCtx.archiveId,
                    sourceTitle: queryCtx.bookTitle,
                    term: sel.slice(0, 64),
                    brief: cleanBrief,
                    detailMd: full.slice(0, 2400),
                    templateId: opts.tplId,
                    sentence: queryCtx.context?.slice(0, 220),
                    chapterIndex: queryCtx.meta?.chapterIndex,
                    pageNumber: queryCtx.meta?.pageStart,
                    attachFusionToHighlight: ui.readerPrefs?.fusionCardEnabled !== false,
                  })
                  .then(() => {
                    uiStore.bumpRefresh()
                    onSavedArtifact?.()
                  })
                  .catch(() => {})
              }
            },
            onError: (msg) => {
              setErrorText(msg)
            },
          },
          ctrl.signal,
        )
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setErrorText(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setStreaming(false)
        }
      }
    },
    [queryCtx, activeModelOverride],
  )

  useEffect(() => {
    if (!queryCtx || queryCtx.requestSeq === lastLaunchSeqRef.current) return
    lastLaunchSeqRef.current = queryCtx.requestSeq

    const defaultTpl =
      queryCtx.templateId ||
      (queryCtx.selectedText.trim().split(/\s+/).length <= 3 && queryCtx.selectedText.length <= 24
        ? 'word-detail'
        : 'quick-explain')
    const matchedTpl = templates.find((t) => t.id === defaultTpl) ?? templates[0]
    const nextMode = queryCtx.preferredEngine || matchedTpl?.engine || 'fast-llm'

    setSelectedTplId(matchedTpl?.id || 'quick-explain')
    setEngineMode(nextMode)
    void runStreamQuery({ tplId: matchedTpl?.id || 'quick-explain', mode: nextMode })
  }, [queryCtx, templates, runStreamQuery])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  if (!queryCtx) {
    return (
      <div style={{ padding: 16, fontSize: 12.5, color: 'var(--rs-ink-3)' }}>
        在阅读器（Markdown / EPUB / PDF）或 DeepSeek 对话气泡中划选任意词汇或句子，点击「快解」或「快译」即可在此开启流式伴读。
      </div>
    )
  }

  const handleSelectTemplate = (tpl: QuickQueryTemplate) => {
    setSelectedTplId(tpl.id)
    setEngineMode(tpl.engine)
    void runStreamQuery({ tplId: tpl.id, mode: tpl.engine })
  }

  const handleSwitchEngine = (nextMode: QuickQueryEngineMode) => {
    setEngineMode(nextMode)
    void runStreamQuery({ tplId: selectedTplId, mode: nextMode })
  }

  const handleChangeModelSelect = (rawVal: string) => {
    const nextRoute = decodeModelKey(rawVal)
    const nextTemplates = uiStore.updateTemplateModelOverrideLocal(selectedTplId, nextRoute)
    void rsApi.updateConfig({ quickTemplates: nextTemplates }).catch(() => {})
    void runStreamQuery({
      tplId: selectedTplId,
      mode: engineMode,
      explicitModelOverride: nextRoute ?? ui.quickQueryModelOverride,
    })
  }

  const handleSendFollowUp = () => {
    const q = followUp.trim()
    if (!q || streaming) return
    setFollowUp('')
    void runStreamQuery({
      tplId: selectedTplId,
      mode: engineMode,
      followUpQuestion: q,
      previousAnswer: answerMd,
    })
  }

  const handleSaveAsAiHighlightCard = async () => {
    if (!answerMd.trim()) return
    await rsApi.upsertHighlight({
      archiveId: queryCtx.archiveId,
      filePath: queryCtx.filePath || 'QuickQuery',
      sourceTitle: queryCtx.bookTitle || 'AI 速查摘录',
      sourceUrl: queryCtx.sourceUrl,
      sourceKind: queryCtx.sourceKind || 'native',
      cardTitle: queryCtx.selectedText.slice(0, 28),
      content: queryCtx.selectedText,
      color: 'blue',
      style: 'highlight',
      meta: queryCtx.meta,
      comment: answerMd.trim().slice(0, 1200),
      tags: ['AI速查'],
    })
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast('已高亮原文并保存 AI 释义批注卡')
  }

  const handleSaveAsLookupMark = async () => {
    if (!answerMd.trim()) return
    const cleanBrief = answerMd
      .replace(/[#>*_`~-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150)
    await rsApi.upsertLookupMark({
      filePath: queryCtx.filePath || 'QuickQuery',
      archiveId: queryCtx.archiveId,
      sourceTitle: queryCtx.bookTitle || 'AI 速查',
      term: queryCtx.selectedText.slice(0, 64),
      brief: cleanBrief,
      detailMd: answerMd.trim().slice(0, 2400),
      templateId: selectedTplId,
      sentence: queryCtx.context?.slice(0, 220),
      chapterIndex: queryCtx.meta?.chapterIndex,
      pageNumber: queryCtx.meta?.pageStart,
      attachFusionToHighlight: ui.readerPrefs?.fusionCardEnabled !== false,
    })
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast(`已存入生词与术语本：「${queryCtx.selectedText.slice(0, 18)}」`)
  }

  const handleSaveToSynapse = async () => {
    await rsApi.upsertSynapse({
      title: `速查 · ${queryCtx.selectedText.slice(0, 20)}`,
      content: `原文：“${queryCtx.selectedText}”\n解析：${answerMd.trim().slice(0, 600)}`,
      sourceTitle: queryCtx.bookTitle,
      selected: true,
    })
    uiStore.bumpRefresh()
    uiStore.revealSynapseSmart()
    uiStore.showToast('已加入速记板')
  }

  const handleAttachMindMap = async () => {
    const { highlight } = await rsApi.upsertHighlight({
      archiveId: queryCtx.archiveId,
      filePath: queryCtx.filePath || 'QuickQuery',
      sourceTitle: queryCtx.bookTitle || 'AI 速查',
      sourceKind: queryCtx.sourceKind || 'native',
      cardTitle: queryCtx.selectedText.slice(0, 28),
      content: queryCtx.selectedText,
      color: 'purple',
      style: 'highlight',
      meta: queryCtx.meta,
      comment: answerMd.trim().slice(0, 600),
    })
    const attached = await rsApi.attachHighlightToMindMap(highlight.id)
    uiStore.bumpRefresh()
    uiStore.revealMindMapSmart(attached.mindMap.id, attached.nodeId)
    uiStore.showToast(
      attached.alreadyAttached
        ? `脑图已存在该节点，已为你定位闪烁`
        : `已加入脑图《${attached.mindMap.title}》`,
    )
  }

  const renderedHtml = useMemo(() => mdRenderer.render(answerMd || ''), [answerMd])

  const masterRoute = ui.quickQueryModelOverride ?? ui.dshDefaultRoute
  const defaultModelDisplay = masterRoute
    ? `跟随速查总默认 (${masterRoute.model})`
    : '跟随速查总默认'

  const modelSelectorHint = `为当前子功能「${selectedTpl?.label || '速查'}」单独指定模型（留空则跟随 AI 速查总默认模型）`

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', minHeight: 0, flex: 1 }}>
      {/* Selected Excerpt Context Strip + Engine Switcher */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '6px 9px',
          borderRadius: 7,
          background: 'var(--rs-surface-subtle)',
          border: '1px solid var(--rs-border)',
        }}
      >
        <div
          className="rs-reading"
          title={queryCtx.selectedText}
          style={{
            fontSize: 12,
            color: 'var(--rs-ink-1)',
            fontWeight: 500,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1,
          }}
        >
          “{queryCtx.selectedText}”
        </div>

        <div className="rs-segmented" style={{ padding: 2, flexShrink: 0 }}>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={engineMode === 'fast-llm' ? 'true' : 'false'}
            onClick={() => handleSwitchEngine('fast-llm')}
            style={{ padding: '2px 7px', fontSize: 11 }}
            title="直连所选 AI 模型流式秒回"
          >
            <RsIcon name="synapse" mode={ui.iconStyle} size={11.5} />
            <span>极速直查</span>
          </button>
          <button
            type="button"
            className="rs-segmented-item"
            data-active={engineMode === 'dsh-agent' ? 'true' : 'false'}
            onClick={() => handleSwitchEngine('dsh-agent')}
            style={{ padding: '2px 7px', fontSize: 11 }}
            title="自动检索全库相关卡片、笔记与导图交叉印证"
          >
            <RsIcon name="mind" mode={ui.iconStyle} size={11.5} />
            <span>全库关联</span>
          </button>
        </div>
      </div>

      {/* Micro-Template Capsule Bar + Per-Action DSH Configured Model Selector */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexShrink: 0 }}>
        <div className="rs-scroll" style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 2, flex: 1 }}>
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="rs-btn rs-btn-pill"
              data-active={selectedTplId === tpl.id ? 'true' : 'false'}
              onClick={() => handleSelectTemplate(tpl)}
              style={{ padding: '4px 9px', fontSize: 11.5 }}
            >
              {tpl.icon &&
                (KNOWN_TEMPLATE_ICONS.has(tpl.icon) ? (
                  <RsIcon name={tpl.icon as RsIconName} mode={ui.iconStyle} size={11.5} />
                ) : (
                  <RsIcon name="sparkles" mode={ui.iconStyle} size={11.5} />
                ))}
              <span>{tpl.shortLabel || tpl.label}</span>
            </button>
          ))}
        </div>

        <select
          className="rs-input"
          value={encodeModelKey(ownModelOverride)}
          onChange={(e) => handleChangeModelSelect(e.target.value)}
          title={modelSelectorHint}
          style={{
            maxWidth: 162,
            fontSize: 11,
            padding: '3px 7px',
            flexShrink: 0,
          }}
        >
          <option value="">{defaultModelDisplay}</option>
          {ui.dshModels.map((m) => {
            const val = `${m.provider}::${m.model}`
            return (
              <option key={val} value={val}>
                {m.providerName} · {m.modelName}
              </option>
            )
          })}
        </select>
      </div>

      {/* Agent Knowledge Retrieval Step Chips */}
      {toolSteps.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {toolSteps.map((s) => (
            <span
              key={s.tool}
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 99,
                background: 'var(--rs-accent-soft)',
                color: 'var(--rs-accent)',
                border: '1px solid var(--rs-accent-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <RsIcon name={s.status === 'running' ? 'clock' : 'check'} mode={ui.iconStyle} size={11} />
              <span>{s.summary}</span>
            </span>
          ))}
        </div>
      )}

      {/* Streaming Markdown Response Canvas */}
      <div
        className="rs-scroll"
        style={{
          flex: 1,
          minHeight: 130,
          maxHeight: 280,
          overflowY: 'auto',
          padding: '9px 11px',
          borderRadius: 8,
          border: '1px solid var(--rs-border)',
          background: 'var(--rs-surface)',
          fontSize: 12.5,
          lineHeight: 1.66,
          color: 'var(--rs-ink-1)',
        }}
      >
        {errorText ? (
          <div style={{ color: 'var(--rs-danger)', fontSize: 12 }}>{errorText}</div>
        ) : answerMd ? (
          <div className="rs-md-prose" dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        ) : streaming ? (
          <div style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>AI 正在流式解析语境...</div>
        ) : null}
        {modelLabel && !streaming && (
          <div style={{ marginTop: 8, fontSize: 10.5, color: 'var(--rs-ink-3)', textAlign: 'right' }}>
            DSH 模型 · {modelLabel}
          </div>
        )}
      </div>

      {/* Inline Follow-up Input */}
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="rs-input"
          value={followUp}
          onChange={(e) => setFollowUp(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSendFollowUp()
          }}
          placeholder="基于当前语境继续追问（回车发送）..."
          style={{ flex: 1, fontSize: 12, padding: '5px 9px' }}
        />
        {streaming ? (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            onClick={() => {
              abortRef.current?.abort()
              setStreaming(false)
            }}
            style={{ padding: '5px 9px', fontSize: 11.5 }}
          >
            停止
          </button>
        ) : (
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={!followUp.trim()}
            onClick={handleSendFollowUp}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
          >
            追问
          </button>
        )}
      </div>

      {/* 1-Click Knowledge Sedimentation Footer */}
      <div
        style={{
          display: 'flex',
          gap: 5,
          flexWrap: 'wrap',
          paddingTop: 6,
          borderTop: '1px solid var(--rs-border)',
        }}
      >
        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleSaveAsAiHighlightCard()}
          title="将原句高亮并将 AI 解析存为卡片批注"
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="highlighter"
            label="存为批注卡"
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleSaveAsLookupMark()}
          title="存入生词与术语闪卡本（阅读器内同步生成虚线释义浮标与融合批注）"
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="bookMarked"
            label="存生词本"
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleAttachMindMap()}
          title="加入思维导图"
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="脑图" size={11.5} />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleSaveToSynapse()}
          title="加入速记板"
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label="速记板" size={11.5} />
        </button>

        {onInsertToComposer && (
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            title="作为上下文填入主对话深入展开"
            onClick={() =>
              onInsertToComposer({
                id: `qq:${Date.now()}`,
                label: `速查延伸 · ${queryCtx.selectedText.slice(0, 12)}`,
                serializedBlock: `<readingspace-lookup book="${queryCtx.bookTitle || ''}">\n原句：“${queryCtx.selectedText}”\n速查摘要：${answerMd.trim().slice(0, 500)}\n</readingspace-lookup>\n请在此基础上进一步深入展开讨论：`,
              })
            }
            style={{ marginLeft: 'auto' }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="arrowUpRight"
              label="主对话展开"
              size={11.5}
              iconPosition="right"
            />
          </button>
        )}
      </div>
    </div>
  )
}
