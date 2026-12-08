import MarkdownIt from 'markdown-it'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { getLocalizedModePreset } from '../../core/note-organizer.ts'
import type { NoteOrganizeApplyResult, NoteOrganizeProposal } from '../../core/types.ts'
import { useI18n } from '../../i18n/store.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import { VisualWidgetSandbox } from '../spaces/VisualChartsView.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { ensureRsThemeStyles, useResolvedColorScheme } from '../theme.tsx'

const md = new MarkdownIt({ html: false, breaks: true, linkify: true })

export interface NoteOrganizeAuthCardProps {
  uiStore: ReadingSpaceUiStore
  proposal: NoteOrganizeProposal
}

export function NoteOrganizeAuthCard({ uiStore, proposal }: NoteOrganizeAuthCardProps) {
  ensureRsThemeStyles()
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const { locale, t } = useI18n()

  const displayModeTitle = useMemo(() => {
    const localized = getLocalizedModePreset(
      {
        id: proposal.modeId,
        title: proposal.modeTitle,
        shortLabel: proposal.modeTitle,
        description: '',
        skillTemplate: '',
      },
      locale,
    )
    return localized.title
  }, [proposal.modeId, proposal.modeTitle, locale])

  const hasVisual = Boolean(proposal.visualEssence?.widgetCode?.trim())
  const hasDoc = Boolean(proposal.markdownDoc?.content?.trim())
  const hasClean = proposal.cleanCandidates.length > 0
  const hasEnrich = proposal.enrichCandidates.length > 0
  const hasTodos = proposal.todoCandidates.length > 0
  const hasMindMap = Boolean(proposal.mindMap?.rootJson?.trim())

  const defaultTab: 'visual' | 'doc' | 'cards' | 'actions' = hasVisual
    ? 'visual'
    : hasDoc
      ? 'doc'
      : hasClean || hasEnrich
        ? 'cards'
        : 'actions'
  const [activeTab, setActiveTab] = useState<'visual' | 'doc' | 'cards' | 'actions'>(defaultTab)
  const [expanded, setExpanded] = useState(true)

  const [saveVisual, setSaveVisual] = useState(() => hasVisual && proposal.defaultTargets.includes('visual-essence'))
  const [saveDoc, setSaveDoc] = useState(() => hasDoc && proposal.defaultTargets.includes('markdown-doc'))
  const [selectedCleanIds, setSelectedCleanIds] = useState<string[]>(() =>
    proposal.defaultTargets.includes('card-enrich') ? proposal.cleanCandidates.map((c) => c.highlightId) : [],
  )
  const [selectedEnrichIds, setSelectedEnrichIds] = useState<string[]>(() =>
    proposal.enrichCandidates.map((e) => e.highlightId),
  )
  const [saveTodos, setSaveTodos] = useState(() => hasTodos && proposal.defaultTargets.includes('quicknote-todo'))
  const [saveMindMap, setSaveMindMap] = useState(() => hasMindMap && proposal.defaultTargets.includes('mindmap'))

  const [submitting, setSubmitting] = useState(false)
  const [applied, setApplied] = useState<NoteOrganizeApplyResult | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const docPreviewHtml = useMemo(() => {
    if (!proposal.markdownDoc?.content) return ''
    return md.render(proposal.markdownDoc.content)
  }, [proposal.markdownDoc?.content])

  const anythingSelected =
    (hasVisual && saveVisual) ||
    (hasDoc && saveDoc) ||
    selectedCleanIds.length > 0 ||
    selectedEnrichIds.length > 0 ||
    (hasTodos && saveTodos) ||
    (hasMindMap && saveMindMap)

  const handleApply = async () => {
    if (submitting || !anythingSelected) return
    setSubmitting(true)
    setErrorMsg(null)
    try {
      const enrichPatches = proposal.enrichCandidates.filter((e) => selectedEnrichIds.includes(e.highlightId))
      const res = await rsApi.applyNoteOrganization({
        archiveId: proposal.archiveId,
        modeId: proposal.modeId,
        ...(hasVisual && saveVisual && proposal.visualEssence
          ? {
              visualEssence: {
                title: proposal.visualEssence.title,
                summary: proposal.visualEssence.summary,
                widgetCode: proposal.visualEssence.widgetCode,
                tags: proposal.visualEssence.tags,
                layoutId: proposal.visualLayoutId,
              },
            }
          : {}),
        ...(hasDoc && saveDoc && proposal.markdownDoc
          ? {
              markdownDoc: {
                title: proposal.markdownDoc.title,
                content: proposal.markdownDoc.content,
                tags: proposal.markdownDoc.tags,
              },
            }
          : {}),
        ...(selectedCleanIds.length > 0
          ? {
              confirmCleanHighlights: true,
              cleanHighlightIds: selectedCleanIds,
            }
          : {}),
        ...(enrichPatches.length > 0
          ? {
              enrichHighlights: enrichPatches.map((e) => ({
                highlightId: e.highlightId,
                appendComment: e.appendComment,
                addTags: e.addTags,
              })),
            }
          : {}),
        ...(hasTodos && saveTodos ? { todos: proposal.todoCandidates } : {}),
        ...(hasMindMap && saveMindMap && proposal.mindMap
          ? {
              mindMap: {
                title: proposal.mindMap.title,
                description: proposal.mindMap.description,
                rootJson: proposal.mindMap.rootJson,
              },
            }
          : {}),
      })
      setApplied(res.result)
      uiStore.bumpRefresh()
      uiStore.showToast(t('organizer.authCard.toastSaved'))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setErrorMsg(msg)
      uiStore.showToast(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      className="rs-root rs-card"
      aria-label={t('organizer.authCard.sectionAria', { title: proposal.title })}
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={scheme}
      data-rs-note-organize-card={proposal.id}
      data-rs-ignore-anchor="true"
      style={{
        margin: '10px 0',
        padding: 0,
        overflow: 'hidden',
        border: '1.5px solid var(--rs-accent, #2563eb)',
        borderRadius: 'var(--rs-radius-card, 12px)',
        background: 'var(--rs-surface, #ffffff)',
        boxShadow: 'var(--rs-shadow-card)',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          padding: '10px 14px',
          background: 'var(--rs-surface-subtle)',
          borderBottom: expanded ? '1px solid var(--rs-border)' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 200px' }}>
          <RsIcon name="wand" mode={ui.iconStyle} size={15} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 650, fontSize: 13.5, color: 'var(--rs-ink-1)' }}>
              {proposal.title}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 1 }}>
              {displayModeTitle} · {proposal.summary}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-label={expanded ? t('organizer.authCard.collapseAria') : t('organizer.authCard.expandAria')}
          title={expanded ? t('organizer.common.collapse') : t('organizer.common.expand')}
          onClick={() => setExpanded((v) => !v)}
          style={{ padding: '3px 8px', fontSize: 11.5 }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon={expanded ? 'chevronUp' : 'chevronDown'}
            label={expanded ? t('organizer.common.collapse') : t('organizer.common.expand')}
            size={11.5}
          />
        </button>
      </div>

      {expanded && (
        <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Split Preview Tabs */}
          <div className="rs-segmented" role="tablist" aria-label={t('organizer.authCard.tabsAria')}>
            {hasVisual && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'visual'}
                className="rs-segmented-item"
                data-active={activeTab === 'visual' ? 'true' : 'false'}
                onClick={() => setActiveTab('visual')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="charts"
                  label={t('organizer.authCard.tabVisual')}
                  size={11.5}
                />
              </button>
            )}
            {hasDoc && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'doc'}
                className="rs-segmented-item"
                data-active={activeTab === 'doc' ? 'true' : 'false'}
                onClick={() => setActiveTab('doc')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="fileText"
                  label={t('organizer.authCard.tabDoc')}
                  size={11.5}
                />
              </button>
            )}
            {(hasClean || hasEnrich) && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'cards'}
                className="rs-segmented-item"
                data-active={activeTab === 'cards' ? 'true' : 'false'}
                onClick={() => setActiveTab('cards')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="highlights"
                  label={t('organizer.authCard.tabCards', {
                    count: proposal.cleanCandidates.length + proposal.enrichCandidates.length,
                  })}
                  size={11.5}
                />
              </button>
            )}
            {(hasTodos || hasMindMap) && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'actions'}
                className="rs-segmented-item"
                data-active={activeTab === 'actions' ? 'true' : 'false'}
                onClick={() => setActiveTab('actions')}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="checkSquare"
                  label={t('organizer.authCard.tabActions', {
                    count: proposal.todoCandidates.length + (hasMindMap ? 1 : 0),
                  })}
                  size={11.5}
                />
              </button>
            )}
          </div>

          {/* Preview Stage */}
          {activeTab === 'visual' && hasVisual && proposal.visualEssence && (
            <div
              style={{
                borderRadius: 'var(--rs-radius-ctrl)',
                border: '1px solid var(--rs-border)',
                padding: 10,
                background: 'var(--rs-surface-subtle)',
              }}
            >
              <VisualWidgetSandbox
                widgetCode={proposal.visualEssence.widgetCode}
                scheme={scheme}
                maxHeight={560}
                initialHeight={460}
              />
            </div>
          )}

          {activeTab === 'doc' && hasDoc && (
            <div
              className="rs-markdown-preview"
              style={{
                maxHeight: 340,
                overflowY: 'auto',
                padding: '10px 14px',
                borderRadius: 'var(--rs-radius-ctrl)',
                border: '1px solid var(--rs-border)',
                background: 'var(--rs-surface-subtle)',
                fontSize: 12.5,
                lineHeight: 1.65,
              }}
              dangerouslySetInnerHTML={{ __html: docPreviewHtml }}
            />
          )}

          {activeTab === 'cards' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 300, overflowY: 'auto' }}>
              {hasClean && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-danger, #dc2626)' }}>
                    {t('organizer.authCard.cleanSectionHeading', {
                      selected: selectedCleanIds.length,
                      total: proposal.cleanCandidates.length,
                    })}
                  </div>
                  {proposal.cleanCandidates.map((item) => {
                    const checked = selectedCleanIds.includes(item.highlightId)
                    return (
                      <label
                        key={item.highlightId}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '6px 9px',
                          borderRadius: 'var(--rs-radius-ctrl)',
                          background: 'var(--rs-surface-subtle)',
                          border: '1px solid var(--rs-border)',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={Boolean(applied)}
                          onChange={(e) =>
                            setSelectedCleanIds((prev) =>
                              e.target.checked
                                ? [...prev, item.highlightId]
                                : prev.filter((id) => id !== item.highlightId),
                            )
                          }
                          style={{ marginTop: 2, accentColor: 'var(--rs-danger, #dc2626)' }}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>{item.reason}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{item.preview}</div>
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}

              {hasEnrich && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>
                    {t('organizer.authCard.enrichSectionHeading', {
                      selected: selectedEnrichIds.length,
                      total: proposal.enrichCandidates.length,
                    })}
                  </div>
                  {proposal.enrichCandidates.map((item) => {
                    const checked = selectedEnrichIds.includes(item.highlightId)
                    return (
                      <label
                        key={item.highlightId}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '6px 9px',
                          borderRadius: 'var(--rs-radius-ctrl)',
                          background: 'var(--rs-surface-subtle)',
                          border: '1px solid var(--rs-border)',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={Boolean(applied)}
                          onChange={(e) =>
                            setSelectedEnrichIds((prev) =>
                              e.target.checked
                                ? [...prev, item.highlightId]
                                : prev.filter((id) => id !== item.highlightId),
                            )
                          }
                          style={{ marginTop: 2, accentColor: 'var(--rs-accent)' }}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {item.preview || item.highlightId}
                            {item.addTags?.length ? ` · ${item.addTags.map((tg) => `#${tg}`).join(' ')}` : ''}
                          </div>
                          {item.appendComment && (
                            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', marginTop: 2 }}>
                              {t('organizer.authCard.enrichCommentPrefix', { comment: item.appendComment })}
                            </div>
                          )}
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'actions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hasTodos && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>
                    {t('organizer.authCard.todosSectionHeading', { count: proposal.todoCandidates.length })}
                  </div>
                  {proposal.todoCandidates.map((todo, i) => (
                    <div
                      key={`${todo.title}-${i}`}
                      style={{
                        padding: '6px 9px',
                        borderRadius: 'var(--rs-radius-ctrl)',
                        background: 'var(--rs-surface-subtle)',
                        border: '1px solid var(--rs-border)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>{todo.title}</div>
                      {todo.content && todo.content !== todo.title && (
                        <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>{todo.content}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {hasMindMap && proposal.mindMap && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    background: 'var(--rs-surface-subtle)',
                    border: '1px solid var(--rs-border)',
                    fontSize: 12,
                  }}
                >
                  {t('organizer.authCard.syncMindMapPrefix')}
                  <strong>{t('organizer.common.bookTitle', { title: proposal.mindMap.title })}</strong>
                </div>
              )}
            </div>
          )}

          {/* Save Target Checkboxes & Action Footer */}
          {!applied ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--rs-border)',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12 }}>
                {hasVisual && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveVisual}
                      onChange={(e) => setSaveVisual(e.target.checked)}
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('organizer.authCard.targetVisual')}</span>
                  </label>
                )}
                {hasDoc && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveDoc}
                      onChange={(e) => setSaveDoc(e.target.checked)}
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>
                      {proposal.archiveId
                        ? t('organizer.authCard.targetDocAttached')
                        : t('organizer.authCard.targetDocStandalone')}
                    </span>
                  </label>
                )}
                {hasTodos && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveTodos}
                      onChange={(e) => setSaveTodos(e.target.checked)}
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('organizer.authCard.targetTodos', { count: proposal.todoCandidates.length })}</span>
                  </label>
                )}
                {hasMindMap && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveMindMap}
                      onChange={(e) => setSaveMindMap(e.target.checked)}
                      style={{ accentColor: 'var(--rs-accent)' }}
                    />
                    <span>{t('organizer.authCard.targetMindMap')}</span>
                  </label>
                )}
              </div>

              {errorMsg && (
                <div role="alert" style={{ fontSize: 12, color: 'var(--rs-danger, #dc2626)' }}>
                  {errorMsg}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {t('organizer.authCard.footerSummary', {
                    clean: selectedCleanIds.length,
                    enrich: selectedEnrichIds.length,
                  })}
                </span>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={submitting || !anythingSelected}
                  aria-label={t('organizer.authCard.confirmAria')}
                  title={t('organizer.authCard.confirmTitle')}
                  onClick={() => void handleApply()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={submitting ? t('organizer.common.saving') : t('organizer.authCard.confirmLabel')}
                    size={12}
                  />
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'rgba(16,185,129,0.09)',
                border: '1px solid rgba(16,185,129,0.28)',
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                {t('organizer.authCard.appliedHeading')}
                {applied.cleanedHighlightIds.length > 0
                  ? t('organizer.authCard.appliedCleaned', { count: applied.cleanedHighlightIds.length })
                  : ''}
                {applied.enrichedHighlightIds.length > 0
                  ? t('organizer.authCard.appliedEnriched', { count: applied.enrichedHighlightIds.length })
                  : ''}
                {applied.createdTodoIds.length > 0
                  ? t('organizer.authCard.appliedTodos', { count: applied.createdTodoIds.length })
                  : ''}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {applied.visualChart && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={t('organizer.authCard.openVisualAria')}
                    title={t('organizer.authCard.openVisualTitle')}
                    onClick={() =>
                      uiStore.openVisualChartsSidebar({
                        focusChartId: applied.visualChart!.id,
                        subTab: 'saved',
                      })
                    }
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="charts"
                      label={t('organizer.authCard.openVisualLabel')}
                      size={11.5}
                    />
                  </button>
                )}
                {applied.essenceDoc && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label={t('organizer.authCard.openDocAria')}
                    title={t('organizer.authCard.openDocTitle')}
                    onClick={() => {
                      const target = applied.essenceDoc!.archiveId
                        ? `essence:${applied.essenceDoc!.archiveId}`
                        : applied.essenceDoc!.standaloneArchiveId
                      if (target) {
                        uiStore.openReaderInMiniPanel(target, undefined, { fromChat: true })
                      }
                    }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="fileText"
                      label={t('organizer.authCard.openDocLabel')}
                      size={11.5}
                    />
                  </button>
                )}
                {applied.mindMap && (
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label={t('organizer.authCard.openMindMapAria')}
                    title={t('organizer.authCard.openMindMapTitle')}
                    onClick={() => uiStore.revealMindMapSmart(applied.mindMap!.id)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="mind"
                      label={t('organizer.authCard.openMindMapLabel')}
                      size={11.5}
                    />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
