import MarkdownIt from 'markdown-it'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type {
  DshModelRoute,
  LookupMarkRecord,
  OnlineDictionaryResult,
  OnlineDictionarySourceId,
  QuickQueryEngineMode,
  QuickQueryTemplate,
} from '../../core/types.ts'
import {
  getResolvedLocale,
  LOCALE_IDS,
  translate,
  useI18n,
  type ResolvedLocaleId,
} from '../../i18n/index.ts'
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

const BUILTIN_TEMPLATE_I18N_MAP = {
  'quick-explain': {
    full: 'reader.quickQuery.builtinTemplates.quickExplain',
    short: 'reader.quickQuery.builtinTemplates.quickExplainShort',
  },
  'quick-translate': {
    full: 'reader.quickQuery.builtinTemplates.quickTranslate',
    short: 'reader.quickQuery.builtinTemplates.quickTranslateShort',
  },
  'word-detail': {
    full: 'reader.quickQuery.builtinTemplates.wordDetail',
    short: 'reader.quickQuery.builtinTemplates.wordDetailShort',
  },
  'syntax-tree': {
    full: 'reader.quickQuery.builtinTemplates.syntaxTree',
    short: 'reader.quickQuery.builtinTemplates.syntaxTreeShort',
  },
  'knowledge-link': {
    full: 'reader.quickQuery.builtinTemplates.knowledgeLink',
    short: 'reader.quickQuery.builtinTemplates.knowledgeLinkShort',
  },
  'card-explain': {
    full: 'reader.quickQuery.builtinTemplates.cardExplain',
    short: 'reader.quickQuery.builtinTemplates.cardExplainShort',
  },
} as const

type BuiltinTemplateKey = keyof typeof BUILTIN_TEMPLATE_I18N_MAP

function resolveQuickTemplateLabels(
  tpl: QuickQueryTemplate | undefined,
  locale: ResolvedLocaleId,
): { full: string; short: string } {
  if (!tpl) {
    const fallback = translate(locale, 'reader.quickQuery.quickQueryFallbackName')
    return { full: fallback, short: fallback }
  }
  const entry = Object.hasOwn(BUILTIN_TEMPLATE_I18N_MAP, tpl.id)
    ? BUILTIN_TEMPLATE_I18N_MAP[tpl.id as BuiltinTemplateKey]
    : undefined
  if (!entry) {
    const full = tpl.label || translate(locale, 'reader.quickQuery.quickQueryFallbackName')
    return { full, short: tpl.shortLabel || full }
  }
  const defaultFulls = new Set<string>(LOCALE_IDS.map((l) => translate(l, entry.full)))
  const defaultShorts = new Set<string>(LOCALE_IDS.map((l) => translate(l, entry.short)))
  const rawFull = (tpl.label || '').trim()
  const rawShort = (tpl.shortLabel || '').trim()
  const full = !rawFull || defaultFulls.has(rawFull) ? translate(locale, entry.full) : rawFull
  const short =
    !rawShort || defaultShorts.has(rawShort) || defaultFulls.has(rawShort)
      ? translate(locale, entry.short)
      : rawShort
  return { full, short }
}

function formatOnlineDictMarkdown(res: OnlineDictionaryResult, locale: ResolvedLocaleId = getResolvedLocale()): string {
  if (res.markdown && res.markdown.trim()) return res.markdown
  const lines: string[] = [`### ${res.word}`]
  if (res.ipas.length > 0) lines.push(res.ipas.join('  ·  '))

  const sep = translate(locale, 'reader.quickQuery.dictMdMeaningSep')
  if (res.senses.length > 0) {
    lines.push(`\n${translate(locale, 'reader.quickQuery.dictMdSenses')}`)
    for (const s of res.senses) {
      lines.push(`- ${s.pos ? `**${s.pos}** ` : ''}${s.meanings.join(sep)}`)
    }
  }
  if (res.inflections && res.inflections.length > 0) {
    lines.push(`\n${translate(locale, 'reader.quickQuery.dictMdInflections', { items: res.inflections.join(' · ') })}`)
  }
  if (res.phrases && res.phrases.length > 0) {
    lines.push(`\n${translate(locale, 'reader.quickQuery.dictMdPhrases')}`)
    for (const p of res.phrases.slice(0, 6)) {
      lines.push(`- ${p}`)
    }
  }
  if (res.examples && res.examples.length > 0) {
    lines.push(`\n${translate(locale, 'reader.quickQuery.dictMdExamples')}`)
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
  const { locale, t } = useI18n()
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
  const [syncedComments, setSyncedComments] = useState<Array<{ highlightId: string; commentId: string }>>([])
  const [activeLookupMark, setActiveLookupMark] = useState<LookupMarkRecord | null>(null)
  const activeLookupMarkRef = useRef<LookupMarkRecord | null>(null)
  activeLookupMarkRef.current = activeLookupMark
  const abortRef = useRef<AbortController | null>(null)
  const lastLaunchSeqRef = useRef<number>(-1)

  const syncActiveLookupMark = useCallback(
    (mark: LookupMarkRecord | null) => {
      setActiveLookupMark(mark)
      uiStore.setActiveQueryLookupMark(mark)
    },
    [uiStore],
  )

  useEffect(() => {
    return () => {
      uiStore.setActiveQueryLookupMark(null)
    }
  }, [uiStore])

  // Keep `activeLookupMark` synced with backend lookup list (handles deletes/undos/toggles from reader toolbar or sidebar)
  useEffect(() => {
    if (!queryCtx?.selectedText) {
      syncActiveLookupMark(null)
      return
    }
    let cancelled = false
    const normTerm = queryCtx.selectedText.trim().replace(/\s+/g, ' ').toLowerCase()
    const targetFilePath = queryCtx.filePath || 'QuickQuery'
    void rsApi
      .listLookupMarks(queryCtx.filePath)
      .then((res) => {
        if (cancelled) return
        const found =
          (queryCtx.existingLookupMarkId
            ? res.marks.find((m) => m.id === queryCtx.existingLookupMarkId)
            : undefined) ??
          res.marks.find(
            (m) =>
              m.filePath === targetFilePath &&
              m.term.trim().replace(/\s+/g, ' ').toLowerCase() === normTerm,
          ) ??
          null
        syncActiveLookupMark(found)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [
    queryCtx?.existingLookupMarkId,
    queryCtx?.filePath,
    queryCtx?.selectedText,
    ui.refreshTick,
    syncActiveLookupMark,
  ])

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
    (
      fullText: string,
      tplId: string,
      options?: { forceAttach?: boolean; forceInVocabBook?: boolean },
    ) => {
      if (!queryCtx?.selectedText || !queryCtx.filePath) return
      const full = fullText.trim()
      const sel = queryCtx.selectedText.trim()
      const shouldAttach = options?.forceAttach ?? (ui.readerPrefs?.fusionCardEnabled !== false)
      const autoUnderline = ui.readerPrefs?.autoUnderlineOnLookup !== false
      const autoAddVocab = ui.readerPrefs?.autoAddLookupToVocabBook === true
      const existing = activeLookupMarkRef.current
      const shouldPersist =
        Boolean(options?.forceInVocabBook) ||
        autoAddVocab ||
        shouldAttach ||
        autoUnderline
      if (
        full &&
        shouldPersist &&
        sel.length >= 1 &&
        sel.length <= 120
      ) {
        const cleanBrief = full
          .replace(/[#>*_`~-]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 150)
        // Only enroll into Vocab Book when user opted in or explicitly promoted; keep existing enrolled entries enrolled.
        const nextInVocabBook =
          options?.forceInVocabBook !== undefined
            ? options.forceInVocabBook
            : autoAddVocab
              ? true
              : existing
                ? existing.inVocabBook !== false
                : false
        void rsApi
          .upsertLookupMark({
            id: existing?.id,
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
            inVocabBook: nextInVocabBook,
            attachFusionToHighlight: shouldAttach,
          })
          .then((res) => {
            if (res?.mark) {
              syncActiveLookupMark(res.mark)
            }
            if (Array.isArray(res?.syncedComments) && res.syncedComments.length > 0) {
              setSyncedComments((prev) => [...prev, ...res.syncedComments!])
            }
            uiStore.bumpRefresh()
            onSavedArtifact?.()
          })
          .catch(() => {})
      }
    },
    [
      queryCtx,
      ui.readerPrefs?.fusionCardEnabled,
      ui.readerPrefs?.autoUnderlineOnLookup,
      ui.readerPrefs?.autoAddLookupToVocabBook,
      syncActiveLookupMark,
      uiStore,
      onSavedArtifact,
    ],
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
          const curLocale = getResolvedLocale()
          const md = formatOnlineDictMarkdown(result, curLocale)
          setAnswerMd(md)
          setModelLabel(
            result.sourceName ||
              translate(curLocale, source === 'youdao' ? 'reader.quickQuery.dictYoudao' : 'reader.quickQuery.dictBing'),
          )
          sedimentLookupIfEligible(md, 'word-detail')
        } else {
          const curLocale = getResolvedLocale()
          const srcName = translate(
            curLocale,
            source === 'youdao' ? 'reader.quickQuery.dictYoudao' : 'reader.quickQuery.dictBing',
          )
          setDictError(result.markdown || translate(curLocale, 'reader.quickQuery.dictNotFoundInSource', { source: srcName }))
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
        const divider = translate(getResolvedLocale(), 'reader.quickQuery.followUpDivider', {
          question: opts.followUpQuestion,
        })
        setAnswerMd((prev) => `${prev}\n\n${divider}\n\n`)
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
    setSyncedComments([])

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

    // When clicking an existing dashed lookup mark in the reader, immediately display saved definition first
    if (queryCtx.existingLookupMarkId) {
      let cancelled = false
      void rsApi
        .listLookupMarks(queryCtx.filePath)
        .then((res) => {
          if (cancelled) return
          const existing = res.marks.find((m) => m.id === queryCtx.existingLookupMarkId) ?? null
          if (existing) {
            syncActiveLookupMark(existing)
            const savedBody = (existing.detailMd || existing.brief || '').trim()
            if (savedBody) {
              abortRef.current?.abort()
              setStreaming(false)
              setDictLoading(false)
              setDictResult(null)
              setDictError(null)
              setErrorText(null)
              setToolSteps([])
              setAnswerMd(savedBody)
              setModelLabel(translate(getResolvedLocale(), 'reader.quickQuery.savedDefinitionLabel'))
              return
            }
          }
          if (nextTplId === 'word-detail' && dictSource !== 'ai') {
            void runOnlineDictQuery(dictSource)
          } else {
            void runStreamQuery({ tplId: nextTplId, mode: nextMode })
          }
        })
        .catch(() => {
          if (cancelled) return
          if (nextTplId === 'word-detail' && dictSource !== 'ai') {
            void runOnlineDictQuery(dictSource)
          } else {
            void runStreamQuery({ tplId: nextTplId, mode: nextMode })
          }
        })
      return () => {
        cancelled = true
      }
    }

    if (nextTplId === 'word-detail' && dictSource !== 'ai') {
      void runOnlineDictQuery(dictSource)
    } else {
      void runStreamQuery({ tplId: nextTplId, mode: nextMode })
    }
  }, [queryCtx, allTemplates, capsuleTemplates, dictSource, runOnlineDictQuery, runStreamQuery, syncActiveLookupMark])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  if (!queryCtx) {
    return (
      <div style={{ padding: 16, fontSize: 12.5, color: 'var(--rs-ink-3)' }}>
        {t('reader.quickQuery.emptyHint')}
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
      sourceTitle: queryCtx.bookTitle || t('reader.quickQuery.aiExcerptFallbackTitle'),
      sourceUrl: queryCtx.sourceUrl,
      sourceKind: queryCtx.sourceKind || 'native',
      cardTitle: queryCtx.selectedText.slice(0, 28),
      content: queryCtx.selectedText,
      color: 'blue',
      style: 'highlight',
      meta: queryCtx.meta,
      comment: answerMd.trim().slice(0, 1200),
      tags: [isOnlineDictActive ? t('reader.quickQuery.dictTag') : t('reader.quickQuery.aiQueryTag')],
    })
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast(t('reader.quickQuery.savedHighlightCardToast'))
  }

  const isInVocabBook = Boolean(activeLookupMark && activeLookupMark.inVocabBook !== false)

  const handleToggleVocabBook = async () => {
    if (isInVocabBook && activeLookupMark) {
      const res = await rsApi.upsertLookupMark({
        id: activeLookupMark.id,
        filePath: activeLookupMark.filePath,
        archiveId: activeLookupMark.archiveId,
        sourceTitle: activeLookupMark.sourceTitle,
        term: activeLookupMark.term,
        brief: activeLookupMark.brief,
        detailMd: activeLookupMark.detailMd,
        templateId: activeLookupMark.templateId,
        sentence: activeLookupMark.sentence,
        chapterIndex: activeLookupMark.chapterIndex,
        pageNumber: activeLookupMark.pageNumber,
        inVocabBook: false,
      })
      if (res?.mark) syncActiveLookupMark(res.mark)
      uiStore.bumpRefresh()
      onSavedArtifact?.()
      uiStore.showToast(t('reader.quickQuery.removedVocabToast'))
      return
    }

    if (!answerMd.trim()) return
    const cleanBrief = answerMd
      .replace(/[#>*_`~-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150)
    const res = await rsApi.upsertLookupMark({
      id: activeLookupMark?.id,
      filePath: queryCtx.filePath || 'QuickQuery',
      archiveId: queryCtx.archiveId,
      sourceTitle: queryCtx.bookTitle || t('reader.quickQuery.aiQueryFallbackTitle'),
      term: queryCtx.selectedText.slice(0, 64),
      brief: cleanBrief,
      detailMd: answerMd.trim().slice(0, 2400),
      templateId: selectedTplId,
      sentence: queryCtx.context?.slice(0, 220),
      chapterIndex: queryCtx.meta?.chapterIndex,
      pageNumber: queryCtx.meta?.pageStart,
      inVocabBook: true,
      attachFusionToHighlight: ui.readerPrefs?.fusionCardEnabled !== false,
    })
    if (res?.mark) syncActiveLookupMark(res.mark)
    if (Array.isArray(res?.syncedComments) && res.syncedComments.length > 0) {
      setSyncedComments((prev) => [...prev, ...res.syncedComments!])
    }
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    const termSnippet = queryCtx.selectedText.slice(0, 18)
    uiStore.showToast(
      res?.syncedComments?.length
        ? t('reader.quickQuery.addedVocabSyncedToast', { term: termSnippet })
        : t('reader.quickQuery.addedVocabToast', { term: termSnippet }),
    )
  }

  const handleClipToArchive = async () => {
    const bodyParts = [
      t('reader.quickQuery.clipOriginalSection', { quote: queryCtx.selectedText.replace(/\n/g, '\n> ') }),
    ]
    if (queryCtx.context && queryCtx.context !== queryCtx.selectedText) {
      bodyParts.push(t('reader.quickQuery.clipContextSection', { context: queryCtx.context }))
    }
    if (answerMd.trim()) {
      const heading = isOnlineDictActive
        ? t('reader.quickQuery.dictResultHeading')
        : t('reader.quickQuery.aiResultHeading')
      bodyParts.push(`### ${heading}\n\n${answerMd.trim()}`)
    }
    const { archive } = await rsApi.createArchive({
      title: t('reader.quickQuery.clipTitle', {
        snippet: queryCtx.selectedText.replace(/\s+/g, ' ').trim().slice(0, 26),
      }),
      author: queryCtx.bookTitle || 'ReadingSpace QuickQuery',
      itemType: 'article',
      sourceUrl: queryCtx.sourceUrl,
      content: bodyParts.join('\n\n---\n\n'),
      tags: [t('reader.quickQuery.clipTag')],
    })
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast(t('reader.engine.clippedToast', { title: archive.title }))
  }

  const handleSaveToSynapse = async () => {
    await rsApi.upsertSynapse({
      title: t('reader.quickQuery.synapseTitle', { snippet: queryCtx.selectedText.slice(0, 20) }),
      content: t('reader.quickQuery.synapseContent', {
        text: queryCtx.selectedText,
        analysis: answerMd.trim().slice(0, 600),
      }),
      sourceTitle: queryCtx.bookTitle,
      selected: true,
    })
    uiStore.bumpRefresh()
    uiStore.revealSynapseSmart()
    uiStore.showToast(t('reader.engine.addedToSynapseToast'))
  }

  const handleAttachMindMap = async () => {
    const { highlight } = await rsApi.upsertHighlight({
      archiveId: queryCtx.archiveId,
      filePath: queryCtx.filePath || 'QuickQuery',
      sourceTitle: queryCtx.bookTitle || t('reader.quickQuery.aiQueryFallbackTitle'),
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
        ? t('reader.quickQuery.mindAlreadyExistsToast')
        : t('reader.engine.mindAddedToast', { title: attached.mindMap.title }),
    )
  }

  const autoSyncEnabled = ui.readerPrefs?.fusionCardEnabled !== false
  const autoAddVocabEnabled = ui.readerPrefs?.autoAddLookupToVocabBook === true
  const hasDocContext = Boolean(queryCtx.filePath)

  const handleToggleAutoSync = () => {
    const next = !autoSyncEnabled
    uiStore.setReaderPrefs({ fusionCardEnabled: next })
    if (next && hasDocContext && answerMd.trim()) {
      sedimentLookupIfEligible(answerMd, selectedTplId, { forceAttach: true })
    }
    uiStore.showToast(
      next
        ? t('reader.quickQuery.autoSyncOnToast')
        : t('reader.quickQuery.autoSyncOffToast'),
    )
  }

  const handleToggleAutoAddVocab = () => {
    const next = !autoAddVocabEnabled
    uiStore.setReaderPrefs({ autoAddLookupToVocabBook: next })
    if (next && answerMd.trim() && !isInVocabBook) {
      if (hasDocContext) {
        sedimentLookupIfEligible(answerMd, selectedTplId, { forceInVocabBook: true })
      } else {
        void handleToggleVocabBook()
      }
      uiStore.showToast(t('reader.quickQuery.autoVocabOnWithCurrentToast'))
      return
    }
    uiStore.showToast(
      next
        ? t('reader.quickQuery.autoVocabOnToast')
        : t('reader.quickQuery.autoVocabOffToast'),
    )
  }

  const handleUndoAutoSync = async () => {
    if (syncedComments.length === 0) return
    const items = [...syncedComments]
    setSyncedComments([])
    for (const item of items) {
      try {
        await rsApi.deleteComment(item.highlightId, item.commentId)
      } catch {
        // Ignore already-deleted comments
      }
    }
    uiStore.bumpRefresh()
    onSavedArtifact?.()
    uiStore.showToast(t('reader.quickQuery.undoAutoSyncToast'))
  }

  const renderedHtml = useMemo(() => mdRenderer.render(answerMd || ''), [answerMd])

  const masterRoute = ui.quickQueryModelOverride ?? ui.dshDefaultRoute
  const defaultModelDisplay = masterRoute
    ? t('reader.quickQuery.modelDefaultWithName', { model: masterRoute.model })
    : t('reader.quickQuery.modelDefault')

  const selectedTplDisplay = resolveQuickTemplateLabels(selectedTpl, locale)
  const modelSelectorHint = t('reader.quickQuery.modelSelectorHint', {
    label: selectedTplDisplay.full,
  })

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
          {t('reader.engine.synapseQuoteBody', { text: queryCtx.selectedText })}
        </div>

        {!isOnlineDictActive && (
          <div className="rs-segmented" style={{ padding: 2, flexShrink: 0 }}>
            <button
              type="button"
              className="rs-segmented-item"
              data-active={engineMode === 'fast-llm' ? 'true' : 'false'}
              onClick={() => handleSwitchEngine('fast-llm')}
              style={{ padding: '2px 7px', fontSize: 11 }}
              aria-label={t('reader.quickQuery.engineFastLabel')}
              title={t('reader.quickQuery.engineFastTitle')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="synapse"
                label={t('reader.quickQuery.engineFastLabel')}
                size={11.5}
              />
            </button>
            <button
              type="button"
              className="rs-segmented-item"
              data-active={engineMode === 'dsh-agent' ? 'true' : 'false'}
              onClick={() => handleSwitchEngine('dsh-agent')}
              style={{ padding: '2px 7px', fontSize: 11 }}
              aria-label={t('reader.quickQuery.engineAgentLabel')}
              title={t('reader.quickQuery.engineAgentTitle')}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="puzzle"
                label={t('reader.quickQuery.engineAgentLabel')}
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
            const tplLabels = resolveQuickTemplateLabels(tpl, locale)
            const iconKey: RsIconName =
              tpl.icon && tpl.icon in ICON_REGISTRY ? (tpl.icon as RsIconName) : 'sparkles'
            return (
              <button
                key={tpl.id}
                type="button"
                className="rs-btn rs-btn-pill"
                data-active={selectedTplId === tpl.id ? 'true' : 'false'}
                onClick={() => handleSelectTemplate(tpl)}
                aria-label={tplLabels.full}
                title={tplLabels.full}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={iconKey}
                  label={tplLabels.short}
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
          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)', fontWeight: 600 }}>
            {t('reader.quickQuery.dictSourceLabel')}
          </span>
          <div className="rs-segmented" style={{ padding: 2, flexWrap: 'wrap', maxWidth: '100%' }}>
            {(
              [
                ['youdao', 'youdao', t('reader.quickQuery.dictYoudao'), t('reader.quickQuery.dictYoudaoTip')],
                ['bing', 'bing', t('reader.quickQuery.dictBing'), t('reader.quickQuery.dictBingTip')],
                ['ai', 'sparkles', t('reader.quickQuery.dictAi'), t('reader.quickQuery.dictAiTip')],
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

      {/* Auto-Sync-to-Highlight-Card Toggle & Undo Strip (in-context for Dictionary & AI modes) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            data-active={autoSyncEnabled ? 'true' : 'false'}
            aria-label={t('reader.quickQuery.autoSyncAria')}
            onClick={handleToggleAutoSync}
            title={
              hasDocContext
                ? autoSyncEnabled
                  ? t('reader.quickQuery.autoSyncOnTitle')
                  : t('reader.quickQuery.autoSyncOffTitle')
                : t('reader.quickQuery.autoSyncNoDocTitle')
            }
            style={{ padding: '2px 8px', fontSize: 11 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="refresh"
              label={t('reader.quickQuery.autoSyncLabel')}
              size={11}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            data-active={autoAddVocabEnabled ? 'true' : 'false'}
            aria-label={t('reader.quickQuery.autoVocabAria')}
            onClick={handleToggleAutoAddVocab}
            title={
              autoAddVocabEnabled
                ? t('reader.quickQuery.autoVocabOnTitle')
                : t('reader.quickQuery.autoVocabOffTitle')
            }
            style={{ padding: '2px 8px', fontSize: 11 }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="vocab"
              label={t('reader.quickQuery.autoVocabLabel')}
              size={11}
            />
          </button>
          {!hasDocContext && (
            <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
              {t('reader.quickQuery.autoSyncDocOnlyHint')}
            </span>
          )}
        </div>

        {syncedComments.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 10.5,
                fontWeight: 500,
                color: 'var(--rs-success, var(--rs-accent))',
              }}
            >
              <RsIcon name="check" mode={ui.iconStyle} size={10.5} />
              <span>{t('reader.quickQuery.syncedBadge')}</span>
            </span>
            <button
              type="button"
              className="rs-btn rs-btn-pill"
              aria-label={t('reader.quickQuery.undoAutoSyncAria')}
              title={t('reader.quickQuery.undoAutoSyncTitle')}
              onClick={() => void handleUndoAutoSync()}
              style={{ padding: '1px 7px', fontSize: 10.5 }}
            >
              <RsBtnLabel
                mode={ui.buttonDisplayMode}
                iconStyle={ui.iconStyle}
                icon="undo"
                label={t('reader.quickQuery.undoLabel')}
                size={10.5}
              />
            </button>
          </div>
        )}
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
              {t('reader.quickQuery.dictQuerying', {
                source: dictSource === 'youdao' ? t('reader.quickQuery.dictYoudao') : t('reader.quickQuery.dictBing'),
              })}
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
                    : [{ label: t('reader.quickQuery.pronunciationDefault'), url: '' }]
                  ).map((aud, aIdx) => (
                    <button
                      key={`${aud.label}-${aIdx}`}
                      type="button"
                      className="rs-btn rs-btn-pill"
                      onClick={() => handlePlayWordPronunciation(aud.label, aud.url || undefined)}
                      aria-label={t('reader.quickQuery.playPronunciationAria', { label: aud.label })}
                      title={t('reader.quickQuery.playPronunciationTitle', { label: aud.label })}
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
                      <span style={{ color: 'var(--rs-ink-1)' }}>
                        {s.meanings.join(t('reader.quickQuery.dictMdMeaningSep'))}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {dictResult.inflections && dictResult.inflections.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', padding: '5px 8px', borderRadius: 6, background: 'var(--rs-surface-subtle)' }}>
                  <strong>{t('reader.quickQuery.inflectionsLabel')}</strong>
                  {dictResult.inflections.join('  ·  ')}
                </div>
              )}

              {dictResult.phrases && dictResult.phrases.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-3)' }}>
                    {t('reader.quickQuery.phrasesHeading')}
                  </div>
                  {dictResult.phrases.slice(0, 5).map((p, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--rs-ink-1)' }}>
                      {p}
                    </div>
                  ))}
                </div>
              )}

              {dictResult.examples && dictResult.examples.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rs-ink-3)' }}>
                    {t('reader.quickQuery.examplesHeading')}
                  </div>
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
                {t('reader.quickQuery.sourceAttribution', {
                  source:
                    dictResult.sourceName ||
                    (dictSource === 'youdao'
                      ? t('reader.quickQuery.dictYoudao')
                      : t('reader.quickQuery.dictBingFull')),
                })}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ color: 'var(--rs-ink-2)', fontSize: 12 }}>
                {dictError || t('reader.quickQuery.dictNoExactMatch')}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {dictSource === 'youdao' ? (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => handleSelectDictSource('bing')}
                    title={t('reader.quickQuery.tryBingTitle')}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="bing"
                      label={t('reader.quickQuery.tryBingLabel')}
                      size={11.5}
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rs-btn rs-btn-pill"
                    onClick={() => handleSelectDictSource('youdao')}
                    title={t('reader.quickQuery.tryYoudaoTitle')}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="youdao"
                      label={t('reader.quickQuery.tryYoudaoLabel')}
                      size={11.5}
                    />
                  </button>
                )}
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  onClick={() => handleSelectDictSource('ai')}
                  title={t('reader.quickQuery.switchAiDictTitle')}
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="sparkles"
                    label={t('reader.quickQuery.switchAiDictLabel')}
                    size={11.5}
                  />
                </button>
              </div>
            </div>
          )
        ) : errorText ? (
          <div style={{ color: 'var(--rs-danger)', fontSize: 12 }}>{errorText}</div>
        ) : answerMd ? (
          <div className="rs-md-prose" dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        ) : streaming ? (
          <div style={{ color: 'var(--rs-ink-3)', fontSize: 12 }}>
            {t('reader.quickQuery.streamingPlaceholder')}
          </div>
        ) : null}
        {!isOnlineDictActive && modelLabel && !streaming && (
          <div style={{ marginTop: 8, fontSize: 10.5, color: 'var(--rs-ink-3)', textAlign: 'right' }}>
            {t('reader.quickQuery.dshModelAttribution', { model: modelLabel })}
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
          placeholder={t('reader.quickQuery.followUpPlaceholder')}
          style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '5px 9px' }}
        />
        {streaming ? (
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={t('reader.quickQuery.stopAria')}
            title={t('reader.quickQuery.stopTitle')}
            onClick={() => {
              abortRef.current?.abort()
              setStreaming(false)
            }}
            style={{ padding: '5px 9px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="stop" label={t('reader.quickQuery.stopLabel')} size={11.5} />
          </button>
        ) : (
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            disabled={!followUp.trim()}
            aria-label={t('reader.quickQuery.sendFollowUpAria')}
            title={t('reader.quickQuery.sendFollowUpTitle')}
            onClick={handleSendFollowUp}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
          >
            <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="arrowUpRight" label={t('reader.quickQuery.sendFollowUpLabel')} size={11.5} />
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
          aria-label={t('reader.quickQuery.saveCardLabel')}
          title={t('reader.quickQuery.saveCardTitle')}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="highlighter"
            label={t('reader.quickQuery.saveCardLabel')}
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          data-active={isInVocabBook ? 'true' : 'false'}
          disabled={!answerMd.trim() && !isInVocabBook}
          onClick={() => void handleToggleVocabBook()}
          aria-label={isInVocabBook ? t('reader.quickQuery.removeVocabAria') : t('reader.quickQuery.addVocabLabel')}
          title={
            isInVocabBook
              ? t('reader.quickQuery.removeVocabTitle')
              : t('reader.quickQuery.addVocabTitle')
          }
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon={isInVocabBook ? 'check' : 'vocab'}
            label={isInVocabBook ? t('reader.quickQuery.inVocabLabel') : t('reader.quickQuery.addVocabLabel')}
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          onClick={() => void handleClipToArchive()}
          aria-label={t('reader.quickQuery.clipToLibraryLabel')}
          title={t('reader.quickQuery.clipToLibraryTitle')}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="clip"
            label={t('reader.quickQuery.clipToLibraryLabel')}
            size={11.5}
          />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleAttachMindMap()}
          aria-label={t('reader.quickQuery.addToMindAria')}
          title={t('reader.quickQuery.addToMindAria')}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="mind" label={t('reader.quickQuery.addToMindShort')} size={11.5} />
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
                sourceTitle: queryCtx.bookTitle || t('reader.quickQuery.aiQueryFallbackTitle'),
                archiveId: queryCtx.archiveId,
              },
              'mind',
            )
          }
          aria-label={t('reader.quickQuery.transferAria')}
          title={t('reader.quickQuery.transferTitle')}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="gitMerge" label={t('reader.quickQuery.transferShort')} size={11.5} />
        </button>

        <button
          type="button"
          className="rs-btn rs-btn-pill"
          disabled={!answerMd.trim()}
          onClick={() => void handleSaveToSynapse()}
          aria-label={t('nav.staging.addToBoard')}
          title={t('nav.staging.addToBoard')}
        >
          <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="synapse" label={t('nav.staging.addToBoard')} size={11.5} />
        </button>

        {onInsertToComposer && (
          <button
            type="button"
            className="rs-btn rs-btn-pill"
            aria-label={t('reader.quickQuery.expandInChatAria')}
            title={t('reader.quickQuery.expandInChatTitle')}
            onClick={() =>
              onInsertToComposer({
                id: `qq:${Date.now()}`,
                label: t('reader.quickQuery.expandInChatChipLabel', { snippet: queryCtx.selectedText.slice(0, 12) }),
                serializedBlock: t('reader.quickQuery.expandInChatBlock', {
                  book: queryCtx.bookTitle || '',
                  selected: queryCtx.selectedText,
                  summary: answerMd.trim().slice(0, 500),
                }),
              })
            }
            style={{ marginLeft: 'auto' }}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="arrowUpRight"
              label={t('reader.quickQuery.expandInChatLabel')}
              size={11.5}
              iconPosition="right"
            />
          </button>
        )}
      </div>
    </div>
  )
}
