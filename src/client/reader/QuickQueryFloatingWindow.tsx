import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type {
  DshModelRoute,
  OnlineDictionaryResult,
  OnlineDictionarySourceId,
  QuickQueryEngineMode,
  QuickQueryTemplate,
} from '../../core/types.ts'
import { CLIENT_DEFAULT_QUICK_TEMPLATES, rsApi, streamReadingSpaceQuery } from '../api.ts'
import { ICON_REGISTRY, RsBtnLabel, RsIcon, type RsIconName } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'

const mdRenderer = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
})

const DICT_SOURCE_STORAGE_KEY = 'dsh-readingspace:dict-source:v1'
type DictTabMode = 'youdao' | 'bing' | 'ai'

function readPreferredDictSource(): DictTabMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(DICT_SOURCE_STORAGE_KEY)
      if (v === 'youdao' || v === 'bing' || v === 'ai') return v
    }
  } catch {
    /* ignore */
  }
  return 'youdao'
}

function formatOnlineDictMarkdown(res: OnlineDictionaryResult): string {
  if (res.markdown && res.markdown.trim()) return res.markdown
  const lines: string[] = [`### ${res.word}`]
  if (res.ipas.length > 0) lines.push(res.ipas.join('  ·  '))

  if (res.senses.length > 0) {
    lines.push('\n**释义**')
    for (const s of res.senses) {
      lines.push(`- ${s.pos ? `**${s.pos}** ` : ''}${s.meanings.join('；')}`)
    }
  }
  if (res.inflections && res.inflections.length > 0) {
    lines.push(`\n**词形变化**：${res.inflections.join(' · ')}`)
  }
  if (res.phrases && res.phrases.length > 0) {
    lines.push('\n**常用短语**')
    for (const p of res.phrases.slice(0, 6)) {
      lines.push(`- ${p}`)
    }
  }
  if (res.examples && res.examples.length > 0) {
    lines.push('\n**双语例句**')
    for (const ex of res.examples.slice(0, 4)) {
      lines.push(`- ${ex}`)
    }
  }
  return lines.join('\n')
}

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

  const allTemplates = useMemo(() => {
    const list = Array.isArray(ui.quickTemplates) ? ui.quickTemplates : []
    const active = list.filter((t) => t && t.enabled !== false)
    return active.length > 0 ? active : CLIENT_DEFAULT_QUICK_TEMPLATES
  }, [ui.quickTemplates])

  const capsuleTemplates = useMemo(
    () => allTemplates.filter((t) => !t.hiddenInCapsule),
    [allTemplates],
  )

  const [selectedTplId, setSelectedTplId] = useState<string>('quick-explain')
  const [engineMode, setEngineMode] = useState<QuickQueryEngineMode>('fast-llm')
  const [dictSource, setDictSource] = useState<DictTabMode>(readPreferredDictSource)
  const [dictResult, setDictResult] = useState<OnlineDictionaryResult | null>(null)
  const [dictLoading, setDictLoading] = useState(false)
  const [dictError, setDictError] = useState<string | null>(null)

  const [answerMd, setAnswerMd] = useState('')
  const [modelLabel, setModelLabel] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [toolSteps, setToolSteps] = useState<Array<{ tool: string; status: string; summary: string }>>([])
  const [followUp, setFollowUp] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const lastLaunchSeqRef = useRef<number>(-1)

  const selectedTpl = useMemo(
    () => allTemplates.find((t) => t.id === selectedTplId) ?? capsuleTemplates[0] ?? allTemplates[0],
    [allTemplates, capsuleTemplates, selectedTplId],
  )

  const ownModelOverride: DshModelRoute | null =
    selectedTpl?.modelOverride?.provider && selectedTpl?.modelOverride?.model
      ? selectedTpl.modelOverride
      : null

  const resolveEffectiveOverrideForTpl = useCallback(
    (tplId: string): DshModelRoute | null => {
      if (ui.quickQueryUnifiedModel) {
        return ui.quickQueryModelOverride
      }
      const tpl = allTemplates.find((t) => t.id === tplId)
      if (tpl?.modelOverride?.provider && tpl?.modelOverride?.model) {
        return tpl.modelOverride
      }
      return ui.quickQueryModelOverride
    },
    [allTemplates, ui.quickQueryModelOverride, ui.quickQueryUnifiedModel],
  )

  const activeModelOverride = resolveEffectiveOverrideForTpl(selectedTplId)

  const sedimentLookupIfEligible = useCallback(
    (fullText: string, tplId: string) => {
      if (!queryCtx?.selectedText || !queryCtx.filePath) return
      const full = fullText.trim()
      const sel = queryCtx.selectedText.trim()
      if (
        full &&
        (ui.readerPrefs?.fusionCardEnabled !== false || tplId === 'word-detail') &&
        sel.length >= 1 &&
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
            templateId: tplId,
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
    [queryCtx, ui.readerPrefs?.fusionCardEnabled, uiStore, onSavedArtifact],
  )

  const runOnlineDictQuery = useCallback(
    async (source: OnlineDictionarySourceId) => {
      if (!queryCtx?.selectedText) return
      abortRef.current?.abort()
      const ctrl = new AbortController()
      abortRef.current = ctrl

      setStreaming(false)
      setErrorText(null)
      setToolSteps([])
      setDictLoading(true)
      setDictError(null)
      setDictResult(null)
      setAnswerMd('')
      setModelLabel('')

      try {
        const { result } = await rsApi.lookupOnlineDictionary(queryCtx.selectedText, source, ctrl.signal)
        if (ctrl.signal.aborted) return
        setDictResult(result)
        if (result.found) {
          const md = formatOnlineDictMarkdown(result)
          setAnswerMd(md)
          setModelLabel(result.sourceName || (source === 'youdao' ? '有道词典' : 'Bing 词典'))
          sedimentLookupIfEligible(md, 'word-detail')
        } else {
          setDictError(result.markdown || `未在${source === 'youdao' ? '有道词典' : 'Bing 词典'}中查到该词条`)
        }
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setDictError(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setDictLoading(false)
        }
      }
    },
    [queryCtx, sedimentLookupIfEligible],
  )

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

      setDictLoading(false)
      setDictResult(null)
      setDictError(null)
      setStreaming(true)
      setErrorText(null)
      setToolSteps([])
      if (!opts.followUpQuestion) {
        setAnswerMd('')
      } else {
        setAnswerMd((prev) => `${prev}\n\n---\n**追问：${opts.followUpQuestion}**\n\n`)
      }

      const routeToUse = ui.quickQueryUnifiedModel
        ? ui.quickQueryModelOverride
        : opts.explicitModelOverride !== undefined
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
              if (!opts.followUpQuestion && done.fullText) {
                sedimentLookupIfEligible(done.fullText, opts.tplId)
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
    [
      queryCtx,
      activeModelOverride,
      ui.quickQueryUnifiedModel,
      ui.quickQueryModelOverride,
      resolveEffectiveOverrideForTpl,
      sedimentLookupIfEligible,
    ],
  )

  useEffect(() => {
    if (!queryCtx || queryCtx.requestSeq === lastLaunchSeqRef.current) return
    lastLaunchSeqRef.current = queryCtx.requestSeq

    const defaultTpl =
      queryCtx.templateId ||
      (queryCtx.selectedText.trim().split(/\s+/).length <= 3 && queryCtx.selectedText.length <= 24
        ? 'word-detail'
        : 'quick-explain')
    const matchedTpl =
      allTemplates.find((t) => t.id === defaultTpl) ?? capsuleTemplates[0] ?? allTemplates[0]
    const nextTplId = matchedTpl?.id || 'quick-explain'
    const nextMode = queryCtx.preferredEngine || matchedTpl?.engine || 'fast-llm'

    setSelectedTplId(nextTplId)
    setEngineMode(nextMode)

    if (nextTplId === 'word-detail' && dictSource !== 'ai') {
      void runOnlineDictQuery(dictSource)
    } else {
      void runStreamQuery({ tplId: nextTplId, mode: nextMode })
    }
  }, [queryCtx, allTemplates, capsuleTemplates, dictSource, runOnlineDictQuery, runStreamQuery])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  if (!queryCtx) {
    return (
      <div style={{ padding: 16, fontSize: 12.5, color: 'var(--rs-ink-3)' }}>
        在阅读器（Markdown / EPUB / PDF）或 DeepSeek 对话气泡中划选任意词汇或句子，点击「快解」「快译」或「词典」即可在此开启即时查词与流式伴读。
      </div>
    )
  }

  const isOnlineDictActive = selectedTplId === 'word-detail' && dictSource !== 'ai'

  const handleSelectTemplate = (tpl: QuickQueryTemplate) => {
    setSelectedTplId(tpl.id)
    setEngineMode(tpl.engine)
    if (tpl.id === 'word-detail' && dictSource !== 'ai') {
      void runOnlineDictQuery(dictSource)
    } else {
      void runStreamQuery({ tplId: tpl.id, mode: tpl.engine })
    }
  }

  const handleSelectDictSource = (nextSource: DictTabMode) => {
    setDictSource(nextSource)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DICT_SOURCE_STORAGE_KEY, nextSource)
      }
    } catch {
      /* ignore */
    }
    if (nextSource === 'ai') {
      void runStreamQuery({ tplId: 'word-detail', mode: engineMode })
    } else {
      void runOnlineDictQuery(nextSource)
    }
  }

  const handleSwitchEngine = (nextMode: QuickQueryEngineMode) => {
    setEngineMode(nextMode)
    if (selectedTplId === 'word-detail' && dictSource !== 'ai') {
      setDictSource('ai')
    }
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
    if (isOnlineDictActive) {
      setDictSource('ai')
    }
    void runStreamQuery({
      tplId: selectedTplId,
      mode: engineMode,
      followUpQuestion: q,
      previousAnswer: answerMd,
    })
  }

  const handlePlayWordPronunciation = (label: string, audioUrl?: string) => {
    const word = (dictResult?.word || queryCtx.selectedText).trim()
    if (!word) return
    uiStore.playOneShotPreview({
      id: `dict-pron:${label}:${word}`,
      title: `${label} · ${word}`,
      text: word,
      sentences: [word],
      directAudioUrl: audioUrl,
      ephemeral: true,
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
      tags: [isOnlineDictActive ? '词典释义' : 'AI速查'],
    })
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast('已高亮原文并保存释义批注卡')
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

  const handleClipToArchive = async () => {
    const bodyParts = [`## 原文片段\n\n> ${queryCtx.selectedText.replace(/\n/g, '\n> ')}`]
    if (queryCtx.context && queryCtx.context !== queryCtx.selectedText) {
      bodyParts.push(`### 所在语境\n\n${queryCtx.context}`)
    }
    if (answerMd.trim()) {
      bodyParts.push(`### ${isOnlineDictActive ? '词典释义' : 'AI 速查解析'}\n\n${answerMd.trim()}`)
    }
    const { archive } = await rsApi.createArchive({
      title: `速查剪藏 · ${queryCtx.selectedText.replace(/\s+/g, ' ').trim().slice(0, 26)}`,
      author: queryCtx.bookTitle || 'ReadingSpace QuickQuery',
      itemType: 'article',
      sourceUrl: queryCtx.sourceUrl,
      content: bodyParts.join('\n\n---\n\n'),
      tags: ['速查剪藏'],
    })
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast(`已剪藏入库：《${archive.title}》`)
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
    uiStore.showToast('已加入速记')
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
    const selMind = ui.activeMindSelection
    const attached = await rsApi.attachHighlightToMindMap(
      highlight.id,
      selMind?.mindMapId,
      selMind?.nodeId,
    )
    uiStore.bumpRefresh()
    uiStore.revealMindMapSmart(attached.mindMap.id, attached.nodeId)
    uiStore.notifyMindMapMutated(attached.mindMap.id, attached.nodeId)
    uiStore.showToast(
      attached.alreadyAttached
        ? `导图已存在该节点，已为你定位闪烁`
        : `已加入导图《${attached.mindMap.title}》`,
    )
  }

  const renderedHtml = useMemo(() => mdRenderer.render(answerMd || ''), [answerMd])

  const masterRoute = ui.quickQueryModelOverride ?? ui.dshDefaultRoute
  const defaultModelDisplay = masterRoute
    ? `跟随速查总默认 (${masterRoute.model})`
    : '跟随速查总默认'

  const modelSelectorHint = `为当前子功能「${selectedTpl?.label || '速查'}」单独指定模型（留空则跟随 AI 速查总默认模型）`

  return (
    <div className="rs-scroll" style={{
      display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px',
      minHeight: 0, minWidth: 0, flex: 1, overflowY: 'auto', overflowWrap: 'anywhere',
    }}>
      {/* Selected Excerpt Context Strip + Engine Switcher */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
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
            flex: '1 1 120px',
            minWidth: 0,
          }}
        >
          “{queryCtx.selectedText}”
        </div>

        {!isOnlineDictActive && (
          <div className="rs-segmented" style={{ padding: 2, flexShrink: 0 }}>
            <button
              type="button"
              className="rs-segmented-item"
              data-active={engineMode === 'fast-llm' ? 'true' : 'false'}
              onClick={() => handleSwitchEngine('fast-llm')}
              style={{ padding: '2px 7px', fontSize: 11 }}
              aria-label="极速直查"
              title="极速直查：直连所选 AI 模型流式秒回"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="synapse"
                label="极速直查"
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-segmented-item"
              data-active={engineMode === 'dsh-agent' ? 'true' : 'false'}
              onClick={() => handleSwitchEngine('dsh-agent')}
              style={{ padding: '2px 7px', fontSize: 11 }}
              aria-label="全库关联"
              title="全库关联：自动检索全库相关卡片、笔记与导图交叉印证"
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="puzzle"
                label="全库关联"
                size={11.5}
              />
            </button>
          </div>
        )}
      </div>

      {/* Micro-Template Capsule Bar + Per-Action DSH Configured Model Selector */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', minWidth: 0, flex: '1 1 175px' }}>
          {capsuleTemplates.map((tpl) => {
            const labelText = tpl.shortLabel || tpl.label
            const iconKey: RsIconName =
              tpl.icon && tpl.icon in ICON_REGISTRY ? (tpl.icon as RsIconName) : 'sparkles'
            return (
              <button
                key={tpl.id}
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={selectedTplId === tpl.id ? 'true' : 'false'}
                onClick={() => handleSelectTemplate(tpl)}
                aria-label={tpl.label}
                title={tpl.label}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={iconKey}
                  label={labelText}
                  size={11.5}
                />
              </button>
            )
          })}
        </div>

        {!ui.quickQueryUnifiedModel && !isOnlineDictActive && (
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
        )}
      </div>

      {/* Dictionary Source Switcher (Youdao / Bing / AI) when inside `word-detail` */}
      {selectedTplId === 'word-detail' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            flexWrap: 'wrap',
            padding: '4px 8px',
            borderRadius: 7,
            background: 'var(--rs-surface-subtle)',
            border: '1px solid var(--rs-border)',
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', fontWeight: 600 }}>词典来源</span>
          <div className="rs-segmented" style={{ padding: 2, flexWrap: 'wrap', maxWidth: '100%' }}>
            {(
              [
                ['youdao', 'youdao', '有道词典', '有道权威词典：音标、真人发音、词性与双语例句'],
                ['bing', 'bing', 'Bing 词典', '微软必应词典：英美音标、词形变化与网络释义'],
                ['ai', 'sparkles', 'AI 词典', 'DSH 大模型语境词典：词源拆解、近义辨析与上下文义项定位'],
              ] as const
            ).map(([src, ic, lbl, tip]) => (
              <button
                key={src}
                type="button"
                className="rs-segmented-item"
                data-active={dictSource === src ? 'true' : 'false'}
                onClick={() => handleSelectDictSource(src)}
                aria-label={lbl}
                title={tip}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                <RsBtnLabel
                  mode="both"
                  iconStyle={ui.iconStyle}
                  icon={ic}
                  label={lbl}
                  size={11}
                />
              </button>
            ))}
          </div>
        </div>
      )}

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

      {/* Online Dictionary Structured Card OR Streaming Markdown Response Canvas */}
      <div
        className="rs-scroll"
        style={{
          flex: 1,
          minHeight: 96,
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
        {isOnlineDictActive ? (
          dictLoading ? (
            <div style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>
              正在查询{dictSource === 'youdao' ? '有道词典' : 'Bing 词典'}…
            </div>
          ) : dictResult?.found ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--rs-ink-1)' }}>{dictResult.word}</span>
                  {dictResult.ipas.length > 0 && (
                    <span style={{ fontSize: 11.5, color: 'var(--rs-ink-2)' }}>{dictResult.ipas.join('  ·  ')}</span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {(dictResult.audio.length > 0
                    ? dictResult.audio
                    : [{ label: '发音', url: '' }]
                  ).map((aud, aIdx) => (
                    <button
                      key={`${aud.label}-${aIdx}`}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => handlePlayWordPronunciation(aud.label, aud.url || undefined)}
                      aria-label={`播放${aud.label}`}
                      title={`试听${aud.label}（单次播放，不自动续播队列）`}
                      style={{ padding: '2px 8px', fontSize: 11 }}
                    >
                      <RsBtnLabel
                        mode="both"
                        iconStyle={ui.iconStyle}
                        icon="volume"
                        label={aud.label}
                        size={11}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {dictResult.senses.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {dictResult.senses.map((s, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontSize: 12.5 }}>
                      {s.pos && (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: 'var(--rs-accent-soft)',
                            color: 'var(--rs-accent)',
                            flexShrink: 0,
                          }}
                        >
                          {s.pos}
                        </span>
                      )}
                      <span style={{ color: 'var(--rs-ink-1)' }}>{s.meanings.join('；')}</span>
                    </div>
                  ))}
                </div>
              )}

              {dictResult.inflections && dictResult.inflections.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', padding: '5px 8px', borderRadius: 6, background: 'var(--rs-surface-subtle)' }}>
                  <strong>词形：</strong>
                  {dictResult.inflections.join('  ·  ')}
                </div>
              )}

              {dictResult.phrases && dictResult.phrases.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-3)' }}>常用短语</div>
                  {dictResult.phrases.slice(0, 5).map((p, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--rs-ink-1)' }}>
                      {p}
                    </div>
                  ))}
                </div>
              )}

              {dictResult.examples && dictResult.examples.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-3)' }}>双语例句</div>
                  {dictResult.examples.slice(0, 4).map((ex, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: 11.5,
                        paddingLeft: 8,
                        borderLeft: '2px solid var(--rs-border-strong)',
                        color: 'var(--rs-ink-2)',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {ex}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontSize: 10.5, color: 'var(--rs-ink-3)', textAlign: 'right' }}>
                来源 · {dictResult.sourceName || (dictSource === 'youdao' ? '有道词典' : '微软必应词典')}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ color: 'var(--rs-ink-2)', fontSize: 12 }}>
                {dictError || '未在当前在线词典查到精确词条（可能为复合短语、专有名词或长句）。'}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {dictSource === 'youdao' ? (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => handleSelectDictSource('bing')}
                    title="改用微软必应词典查询"
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="bing" label="试一下 Bing 词典" size={11.5} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => handleSelectDictSource('youdao')}
                    title="改用有道词典查询"
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="youdao" label="试一下有道词典" size={11.5} />
                  </button>
                )}
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  onClick={() => handleSelectDictSource('ai')}
                  title="切换至 AI 语境词典结合上下文深度解析"
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                >
                  <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="sparkles" label="切换 AI 词典解析" size={11.5} />
                </button>
              </div>
            </div>
          )
        ) : errorText ? (
          <div style={{ color: 'var(--rs-danger)', fontSize: 12 }}>{errorText}</div>
        ) : answerMd ? (
          <div className="rs-md-prose" dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        ) : streaming ? (
          <div style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>AI 正在流式解析语境...</div>
        ) : null}
        {!isOnlineDictActive && modelLabel && !streaming && (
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
          placeholder="基于当前词句继续追问 AI（回车发送）..."
          style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '5px 9px' }}
        />
        {streaming ? (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label="停止生成"
            title="停止当前流式生成"
            onClick={() => {
              abortRef.current?.abort()
              setStreaming(false)
            }}
            style={{ padding: '5px 9px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="stop" label="停止" size={11.5} />
          </button>
        ) : (
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={!followUp.trim()}
            aria-label="发送追问"
            title="基于当前语境继续追问"
            onClick={handleSendFollowUp}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label="追问" size={11.5} />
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
          aria-label="存为批注卡"
          title="将原句高亮并将当前词典/AI 解析存为卡片批注"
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
          aria-label="存入生词与术语本"
          title="存入生词与术语闪卡本（阅读器内同步生成虚线释义浮标与融合批注）"
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="vocab"
            label="存生词本"
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          onClick={() => void handleClipToArchive()}
          aria-label="剪藏入库"
          title="将原文片段与当前解析存为独立剪藏文献"
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="clip"
            label="剪藏入库"
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleAttachMindMap()}
          aria-label="加入思维导图"
          title="加入思维导图"
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label="导图" size={11.5} />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() =>
            uiStore.openTransferModal(
              {
                title: queryCtx.selectedText.slice(0, 36),
                content: queryCtx.selectedText,
                note: answerMd.trim().slice(0, 800),
                sourceTitle: queryCtx.bookTitle || 'AI 速查',
                archiveId: queryCtx.archiveId,
              },
              'mind',
            )
          }
          aria-label="定点流转至导图或空间"
          title="将原句与当前词典/AI 解析定点挂入指定思维导图节点、文献批注或闪念待办"
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label="流转" size={11.5} />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleSaveToSynapse()}
          aria-label="加入速记"
          title="加入速记"
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label="加入速记" size={11.5} />
        </button>

        {onInsertToComposer && (
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label="在主对话中展开讨论"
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
