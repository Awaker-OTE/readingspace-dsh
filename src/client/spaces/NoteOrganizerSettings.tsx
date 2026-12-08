import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  buildAiCustomizeNoteOrganizerPrompt,
  DEFAULT_NOTE_ORGANIZER_SETTINGS,
  formatLocalizedEnvStatus,
  getAnnotationSymbolPreset,
  getDefaultCustomModeTemplate,
  getLocalizedEssenceLayouts,
  getLocalizedJudgmentRules,
  getLocalizedModePreset,
  getLocalizedOutputTargets,
  getLocalizedScopeRulePresets,
  getLocalizedSymbolPresets,
  getLocalizedSymbolRule,
  getLocalizedTemplateVariables,
  isBuiltinModeCustomized,
  normalizeNoteOrganizerSettings,
  renderNoteOrganizerSkill,
  restoreAllNoteOrganizerDefaults,
  restoreBuiltinModeTemplate,
  restoreDefaultSymbols,
} from '../../core/note-organizer.ts'
import type {
  AnnotationStyle,
  AnnotationSymbolPresetId,
  AnnotationSymbolRule,
  EssenceVisualLayoutId,
  HighlightColor,
  NoteOrganizeModePreset,
  NoteOrganizeOutputTarget,
  NoteOrganizerEnvStatus,
  NoteOrganizerSettings,
  ReadingSpacePluginConfig,
  SymbolMarkCategory,
} from '../../core/types.ts'
import { useI18n } from '../../i18n/store.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, SpaceIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { DEFAULT_HIGHLIGHT_PALETTE } from './shared-styles.ts'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'

export interface NoteOrganizerSettingsSectionProps {
  config: ReadingSpacePluginConfig
  uiStore: ReadingSpaceUiStore
  save: (patch: Parameters<typeof rsApi.updateConfig>[0], toastText?: string) => Promise<void>
  onInsertToComposer?: SpaceCommonProps['onInsertToComposer']
  /** Optional initial expansion state (used by tests or guide captures; defaults to progressive collapsed state). */
  defaultExpandedPanels?: {
    symbols?: boolean
    modes?: boolean
    env?: boolean
    editingSymbolId?: string
  }
}

const FIELD_LABEL_STYLE = {
  fontSize: 11,
  fontWeight: 600,
  color: 'var(--rs-ink-2)',
  marginBottom: 3,
  display: 'block',
} as const

export function NoteOrganizerSettingsSection({
  config,
  uiStore,
  save,
  onInsertToComposer,
  defaultExpandedPanels,
}: NoteOrganizerSettingsSectionProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const { locale, t } = useI18n()

  const settings = useMemo(
    () => normalizeNoteOrganizerSettings(config.noteOrganizer ?? ui.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS),
    [config.noteOrganizer, ui.noteOrganizer],
  )

  const localizedPresets = useMemo(() => getLocalizedSymbolPresets(locale), [locale])
  const localizedLayouts = useMemo(() => getLocalizedEssenceLayouts(locale), [locale])
  const localizedTargets = useMemo(() => getLocalizedOutputTargets(locale), [locale])
  const localizedTemplateVars = useMemo(() => getLocalizedTemplateVariables(locale), [locale])
  const localizedScopePresets = useMemo(() => getLocalizedScopeRulePresets(locale), [locale])
  const localizedSymbols = useMemo(
    () => settings.symbols.map((s) => getLocalizedSymbolRule(s, locale)),
    [settings.symbols, locale],
  )
  const localizedModes = useMemo(
    () => settings.modes.map((m) => getLocalizedModePreset(m, locale)),
    [settings.modes, locale],
  )

  // Progressive disclosure panels (all collapsed by default for a clean, low-friction main view)
  const [symbolsPanelOpen, setSymbolsPanelOpen] = useState(Boolean(defaultExpandedPanels?.symbols))
  const [modesPanelOpen, setModesPanelOpen] = useState(Boolean(defaultExpandedPanels?.modes))
  const [envPanelOpen, setEnvPanelOpen] = useState(Boolean(defaultExpandedPanels?.env))

  const [envStatus, setEnvStatus] = useState<NoteOrganizerEnvStatus | null>(ui.noteOrganizerEnv)
  const [checkingEnv, setCheckingEnv] = useState(false)
  const [showInstallPromptPreview, setShowInstallPromptPreview] = useState(false)

  const localizedEnvStatus = useMemo(
    () => (envStatus ? formatLocalizedEnvStatus(envStatus, locale) : null),
    [envStatus, locale],
  )

  // Layer 1: Symbol Library state
  const [symbolFilter, setSymbolFilter] = useState<'all' | SymbolMarkCategory>('all')
  const [editingSymbolId, setEditingSymbolId] = useState<string | null>(defaultExpandedPanels?.editingSymbolId ?? null)
  const [symbolDraft, setSymbolDraft] = useState<AnnotationSymbolRule | null>(() => {
    if (!defaultExpandedPanels?.editingSymbolId) return null
    const found = settings.symbols.find((s) => s.id === defaultExpandedPanels.editingSymbolId)
    return found ? { ...getLocalizedSymbolRule(found, locale) } : null
  })
  const [addingSymbol, setAddingSymbol] = useState(false)
  const [newSymbolDraft, setNewSymbolDraft] = useState<Omit<AnnotationSymbolRule, 'id'>>(() => ({
    symbol: '',
    category: 'margin',
    label: '',
    scopeRule: localizedScopePresets[0].value,
    actionPrompt: '',
    enabled: true,
  }))
  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesDraft, setRulesDraft] = useState(() => getLocalizedJudgmentRules(settings.judgmentRules, locale))

  // Layer 2: Organize Modes & Editable Skill state
  const [editingModeId, setEditingModeId] = useState<string | null>(null)
  const [modeDraft, setModeDraft] = useState<NoteOrganizeModePreset | null>(null)
  const [addingMode, setAddingMode] = useState(false)
  const [newModeDraft, setNewModeDraft] = useState<Omit<NoteOrganizeModePreset, 'id'>>(() => ({
    title: '',
    shortLabel: '',
    description: '',
    skillTemplate: getDefaultCustomModeTemplate(locale),
  }))
  const [skillPreviewOpen, setSkillPreviewOpen] = useState(false)
  const modeTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setRulesDraft(getLocalizedJudgmentRules(settings.judgmentRules, locale))
  }, [settings.judgmentRules, locale])

  useEffect(() => {
    if (!addingSymbol) {
      setNewSymbolDraft((d) => ({ ...d, scopeRule: localizedScopePresets[0].value }))
    }
  }, [addingSymbol, localizedScopePresets])

  useEffect(() => {
    if (!addingMode) {
      setNewModeDraft((d) => ({ ...d, skillTemplate: getDefaultCustomModeTemplate(locale) }))
    }
  }, [addingMode, locale])

  const loadEnvStatus = useCallback(
    async (forceRefresh = false) => {
      setCheckingEnv(true)
      try {
        const res = await rsApi.getNoteOrganizerEnvStatus()
        setEnvStatus(res.envStatus)
        uiStore.setNoteOrganizerEnv(res.envStatus)
        if (forceRefresh) {
          uiStore.showToast(
            res.envStatus.ocrReady
              ? t('organizer.settings.toastEnvReady')
              : t('organizer.settings.toastEnvChecked'),
          )
        }
      } catch (err) {
        if (forceRefresh) {
          uiStore.showToast(err instanceof Error ? err.message : t('organizer.settings.toastEnvFailed'))
        }
      } finally {
        setCheckingEnv(false)
      }
    },
    [uiStore, t],
  )

  useEffect(() => {
    if (!envStatus) {
      void loadEnvStatus(false)
    }
  }, [envStatus, loadEnvStatus])

  const persistOrganizer = async (next: NoteOrganizerSettings, toastText: string) => {
    const normalized = normalizeNoteOrganizerSettings(next, DEFAULT_NOTE_ORGANIZER_SETTINGS)
    uiStore.setNoteOrganizer(normalized)
    await save({ noteOrganizer: normalized }, toastText)
  }

  const handleLaunchAiCustomize = (intent: 'onboard' | 'optimize') => {
    const prompt = buildAiCustomizeNoteOrganizerPrompt(settings, intent, locale)
    if (onInsertToComposer) {
      onInsertToComposer(
        {
          id: `note-organizer-ai-${intent}`,
          label:
            intent === 'onboard'
              ? t('organizer.settings.composerOnboardLabel')
              : t('organizer.settings.composerOptimizeLabel'),
          serializedBlock: prompt,
        },
        true,
      )
      uiStore.showToast(
        intent === 'onboard'
          ? t('organizer.settings.toastOnboardInserted')
          : t('organizer.settings.toastOptimizeInserted'),
      )
      return
    }
    void navigator.clipboard?.writeText(prompt)
    uiStore.showToast(t('organizer.settings.toastCustomizeCopied'))
  }

  const handleSelectSymbolPreset = (presetId: AnnotationSymbolPresetId) => {
    const preset = getAnnotationSymbolPreset(presetId, locale)
    setEditingSymbolId(null)
    setSymbolDraft(null)
    setAddingSymbol(false)
    setRulesDraft(preset.judgmentRules)
    void persistOrganizer(
      {
        ...settings,
        symbols: preset.symbols.map((s) => ({ ...s })),
        judgmentRules: preset.judgmentRules,
        activePresetId: preset.id,
      },
      t('organizer.settings.toastPresetApplied', { title: preset.title }),
    )
  }

  const handleCopyInstallPrompt = async () => {
    const text = localizedEnvStatus?.installPrompt || ''
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      uiStore.showToast(t('organizer.settings.toastInstallPromptCopied'))
    } catch {
      setShowInstallPromptPreview(true)
      uiStore.showToast(t('organizer.settings.toastInstallPromptExpanded'))
    }
  }

  const toggleDefaultTarget = (target: NoteOrganizeOutputTarget) => {
    const exists = settings.defaultTargets.includes(target)
    const nextTargets = exists
      ? settings.defaultTargets.filter((item) => item !== target)
      : [...settings.defaultTargets, target]
    if (nextTargets.length === 0) {
      uiStore.showToast(t('organizer.settings.toastKeepOneTarget'))
      return
    }
    void persistOrganizer({ ...settings, defaultTargets: nextTargets }, t('organizer.settings.toastTargetsUpdated'))
  }

  const moveSymbol = (id: string, delta: -1 | 1) => {
    const idx = settings.symbols.findIndex((s) => s.id === id)
    if (idx < 0) return
    const nextIdx = idx + delta
    if (nextIdx < 0 || nextIdx >= settings.symbols.length) return
    const next = [...settings.symbols]
    const [item] = next.splice(idx, 1)
    next.splice(nextIdx, 0, item)
    void persistOrganizer({ ...settings, symbols: next, activePresetId: 'custom' }, t('organizer.settings.toastSymbolReordered'))
  }

  const handleSaveEditedSymbol = () => {
    if (!symbolDraft) return
    if (!symbolDraft.symbol.trim() || !symbolDraft.label.trim()) {
      uiStore.showToast(t('organizer.settings.toastSymbolEditRequired'))
      return
    }
    const trimmedLabel = symbolDraft.label.trim()
    const next = settings.symbols.map((s) =>
      s.id === symbolDraft.id
        ? {
            ...symbolDraft,
            symbol: symbolDraft.symbol.trim(),
            label: trimmedLabel,
            scopeRule: symbolDraft.scopeRule.trim() || localizedScopePresets[0].value,
            actionPrompt:
              symbolDraft.actionPrompt.trim() ||
              t('organizer.defaults.fallbackActionPrompt', { label: trimmedLabel }),
          }
        : s,
    )
    setEditingSymbolId(null)
    setSymbolDraft(null)
    void persistOrganizer(
      { ...settings, symbols: next, activePresetId: 'custom' },
      t('organizer.settings.toastSymbolSaved', { label: trimmedLabel }),
    )
  }

  const handleCreateSymbol = () => {
    const sym = newSymbolDraft.symbol.trim()
    const lbl = newSymbolDraft.label.trim()
    if (!sym || !lbl) {
      uiStore.showToast(t('organizer.settings.toastSymbolRequired'))
      return
    }
    const created: AnnotationSymbolRule = {
      id: `sym-custom-${Date.now().toString(36)}`,
      symbol: sym,
      category: newSymbolDraft.category,
      label: lbl,
      scopeRule: newSymbolDraft.scopeRule.trim() || localizedScopePresets[0].value,
      actionPrompt:
        newSymbolDraft.actionPrompt.trim() || t('organizer.defaults.fallbackActionPrompt', { label: lbl }),
      ...(newSymbolDraft.linkedStyle ? { linkedStyle: newSymbolDraft.linkedStyle } : {}),
      ...(newSymbolDraft.linkedColor ? { linkedColor: newSymbolDraft.linkedColor } : {}),
      enabled: true,
      builtin: false,
    }
    setAddingSymbol(false)
    setNewSymbolDraft({
      symbol: '',
      category: 'margin',
      label: '',
      scopeRule: localizedScopePresets[0].value,
      actionPrompt: '',
      enabled: true,
    })
    void persistOrganizer(
      { ...settings, symbols: [...settings.symbols, created], activePresetId: 'custom' },
      t('organizer.settings.toastSymbolCreated', { label: lbl }),
    )
  }

  const handleSaveEditedMode = () => {
    if (!modeDraft) return
    if (!modeDraft.title.trim() || !modeDraft.skillTemplate.trim()) {
      uiStore.showToast(t('organizer.settings.toastModeEditRequired'))
      return
    }
    const trimmedTitle = modeDraft.title.trim()
    const nextModes = settings.modes.map((m) =>
      m.id === modeDraft.id
        ? {
            ...modeDraft,
            title: trimmedTitle,
            shortLabel: (modeDraft.shortLabel.trim() || trimmedTitle).slice(0, 14),
            description: modeDraft.description.trim(),
            skillTemplate: modeDraft.skillTemplate.trim(),
          }
        : m,
    )
    setEditingModeId(null)
    setModeDraft(null)
    void persistOrganizer(
      { ...settings, modes: nextModes },
      t('organizer.settings.toastModeSaved', { title: trimmedTitle }),
    )
  }

  const handleCreateMode = () => {
    const title = newModeDraft.title.trim()
    const tpl = newModeDraft.skillTemplate.trim()
    if (!title || !tpl) {
      uiStore.showToast(t('organizer.settings.toastModeRequired'))
      return
    }
    const created: NoteOrganizeModePreset = {
      id: `mode-custom-${Date.now().toString(36)}`,
      title,
      shortLabel: (newModeDraft.shortLabel.trim() || title).slice(0, 14),
      description: newModeDraft.description.trim(),
      skillTemplate: tpl,
      builtin: false,
    }
    setAddingMode(false)
    setNewModeDraft({
      title: '',
      shortLabel: '',
      description: '',
      skillTemplate: getDefaultCustomModeTemplate(locale),
    })
    void persistOrganizer(
      { ...settings, modes: [...settings.modes, created] },
      t('organizer.settings.toastModeCreated', { title }),
    )
  }

  const insertVariableIntoModeEditor = (token: string) => {
    const el = modeTextareaRef.current
    if (modeDraft) {
      if (el) {
        const start = el.selectionStart ?? modeDraft.skillTemplate.length
        const end = el.selectionEnd ?? start
        const nextText =
          modeDraft.skillTemplate.slice(0, start) + token + modeDraft.skillTemplate.slice(end)
        setModeDraft({ ...modeDraft, skillTemplate: nextText })
        requestAnimationFrame(() => {
          el.focus()
          el.setSelectionRange(start + token.length, start + token.length)
        })
        return
      }
      setModeDraft({ ...modeDraft, skillTemplate: `${modeDraft.skillTemplate}\n${token}` })
    }
  }

  const visibleSymbols = useMemo(
    () =>
      symbolFilter === 'all'
        ? localizedSymbols
        : localizedSymbols.filter((s) => s.category === symbolFilter),
    [localizedSymbols, symbolFilter],
  )

  const marginCount = settings.symbols.filter((s) => s.category === 'margin').length
  const inlineCount = settings.symbols.filter((s) => s.category === 'inline').length
  const enabledSymbolCount = settings.symbols.filter((s) => s.enabled !== false).length
  const currentMode = localizedModes.find((m) => m.id === settings.defaultModeId) ?? localizedModes[0]
  const compiledSkillPreview = useMemo(
    () => (skillPreviewOpen ? renderNoteOrganizerSkill(settings, { locale }) : ''),
    [skillPreviewOpen, settings, locale],
  )
  const paletteChoices = ui.highlightPalette?.length ? ui.highlightPalette : DEFAULT_HIGHLIGHT_PALETTE
  const defaultJudgmentRules = useMemo(
    () => getAnnotationSymbolPreset('ebook-minimal', locale).judgmentRules,
    [locale],
  )

  return (
    <div
      data-rs-settings-section="note-organizer"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 14,
        borderRadius: 'var(--rs-radius-card)',
        background: 'var(--rs-surface-subtle)',
        border: '1px solid var(--rs-border)',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ flex: '1 1 260px' }}>
          <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <SpaceIcon uiStore={uiStore} name="wand" size={15.5} />
            <span>{t('organizer.settings.title')}</span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 500,
                padding: '1px 7px',
                borderRadius: 999,
                background: 'var(--rs-accent-soft)',
                color: 'var(--rs-accent)',
              }}
            >
              {t('organizer.settings.statusBadge', {
                count: enabledSymbolCount,
                mode: currentMode?.shortLabel ?? t('organizer.modes.symbolStructured.shortLabel'),
              })}
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--rs-ink-3)', marginTop: 3, lineHeight: 1.5 }}>
            {t('organizer.settings.subtitle')}
          </div>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn-pill"
          aria-label={t('organizer.settings.restoreAllAria')}
          title={t('organizer.settings.restoreAllTitle')}
          onClick={() => {
            const restored = restoreAllNoteOrganizerDefaults(settings, true, locale)
            setEditingSymbolId(null)
            setSymbolDraft(null)
            setEditingModeId(null)
            setModeDraft(null)
            void persistOrganizer(restored, t('organizer.settings.toastRestoredAll'))
          }}
          style={{ fontSize: 12 }}
        >
          <RsBtnLabel
            mode={ui.buttonDisplayMode}
            iconStyle={ui.iconStyle}
            icon="undo"
            label={t('organizer.common.restoreDefault')}
            size={12}
          />
        </button>
      </div>

      {/* Card 1: AI-Guided Customization Banner */}
      <div
        style={{
          padding: '11px 13px',
          borderRadius: 'var(--rs-radius-ctrl)',
          background: 'var(--rs-accent-soft)',
          border: '1px solid var(--rs-accent)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ flex: '1 1 260px' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--rs-ink-1)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <SpaceIcon uiStore={uiStore} name="sparkles" size={14} />
            <span>{t('organizer.settings.bannerTitle')}</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--rs-ink-2)', marginTop: 2, lineHeight: 1.45 }}>
            {t('organizer.settings.bannerDesc')}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rs-btn rs-btn-primary"
            aria-label={t('organizer.settings.aiOnboardAria')}
            title={t('organizer.settings.aiOnboardTitle')}
            onClick={() => handleLaunchAiCustomize('onboard')}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="sparkles"
              label={t('organizer.settings.aiOnboardLabel')}
              size={12}
            />
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-secondary"
            aria-label={t('organizer.settings.aiOptimizeAria')}
            title={t('organizer.settings.aiOptimizeTitle')}
            onClick={() => handleLaunchAiCustomize('optimize')}
          >
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon="sliders"
              label={t('organizer.settings.aiOptimizeLabel')}
              size={12}
            />
          </button>
        </div>
      </div>

      {/* Card 2: Quick Start Presets + Core Preferences (Always visible, clean & compact) */}
      <div
        style={{
          padding: 12,
          borderRadius: 'var(--rs-radius-ctrl)',
          background: 'var(--rs-surface)',
          border: '1px solid var(--rs-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {/* 2.1 One-click Reading Habit Preset Pack */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t('organizer.settings.step1Title')}</span>
            {settings.activePresetId === 'custom' && (
              <span style={{ fontSize: 11, color: 'var(--rs-accent)', fontWeight: 500 }}>
                {t('organizer.settings.customSystemBadge')}
              </span>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
            {localizedPresets.map((preset) => {
              const active = settings.activePresetId === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={t('organizer.settings.applyPresetAria', { title: preset.title })}
                  title={preset.description}
                  onClick={() => handleSelectSymbolPreset(preset.id)}
                  style={{
                    textAlign: 'left',
                    padding: '9px 11px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    border: active ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                    background: active ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    color: 'var(--rs-ink-1)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon={active ? 'check' : 'tag'}
                        label={preset.title}
                        size={11.5}
                      />
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'var(--rs-surface)',
                        border: '1px solid var(--rs-border)',
                        color: 'var(--rs-ink-3)',
                        flexShrink: 0,
                      }}
                    >
                      {preset.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.45 }}>{preset.description}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* 2.2 Default Organize Mode */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('organizer.settings.step2Title')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {localizedModes.map((mode) => {
              const active = settings.defaultModeId === mode.id
              return (
                <button
                  key={mode.id}
                  type="button"
                  className={active ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-pill'}
                  aria-pressed={active}
                  aria-label={t('organizer.settings.setDefaultModeAria', { title: mode.title })}
                  title={mode.description || mode.title}
                  onClick={() => {
                    if (!active) {
                      void persistOrganizer(
                        { ...settings, defaultModeId: mode.id },
                        t('organizer.settings.toastDefaultModeSwitched', { title: mode.title }),
                      )
                    }
                  }}
                  style={{ fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={active ? 'check' : 'wand'}
                    label={mode.title}
                    size={11.5}
                  />
                </button>
              )
            })}
          </div>
        </div>

        {/* 2.3 Visual Board Layout (4 Clean Professional Layouts) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('organizer.settings.step3Title')}</div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 8,
            }}
          >
            {localizedLayouts.map((layout) => {
              const active = settings.defaultVisualLayout === layout.id
              return (
                <button
                  key={layout.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={t('organizer.settings.selectLayoutAria', { label: layout.label })}
                  title={layout.description}
                  onClick={() => {
                    if (!active) {
                      void persistOrganizer(
                        { ...settings, defaultVisualLayout: layout.id as EssenceVisualLayoutId },
                        t('organizer.settings.toastLayoutSwitched', { label: layout.shortLabel }),
                      )
                    }
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '9px 11px',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    border: active ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                    background: active ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    color: 'var(--rs-ink-1)',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={active ? 'check' : 'layout'}
                      label={layout.label}
                      size={11.5}
                    />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--rs-ink-3)', lineHeight: 1.45 }}>{layout.description}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* 2.4 Save Confirmation Strategy & Default Targets */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            paddingTop: 8,
            borderTop: '1px solid var(--rs-border)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t('organizer.settings.step4Title')}</div>
              <div style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                {t('organizer.settings.step4Desc')}
              </div>
            </div>
            <div className="rs-segmented" role="group" aria-label={t('organizer.settings.saveBehaviorGroupAria')}>
              {(
                [
                  ['ask-every-time', 'helpCircle', t('organizer.settings.saveBehaviorAsk')],
                  ['use-default-targets', 'checkSquare', t('organizer.settings.saveBehaviorDefault')],
                ] as const
              ).map(([behavior, icon, label]) => {
                const active = settings.saveBehavior === behavior
                return (
                  <button
                    key={behavior}
                    type="button"
                    className="rs-segmented-item"
                    data-active={active ? 'true' : 'false'}
                    aria-pressed={active}
                    aria-label={label}
                    title={label}
                    onClick={() => {
                      if (!active) {
                        void persistOrganizer(
                          { ...settings, saveBehavior: behavior },
                          t('organizer.settings.toastSaveBehaviorSwitched', { label }),
                        )
                      }
                    }}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon={icon} label={label} size={11.5} />
                  </button>
                )
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {localizedTargets.map((target) => {
              const checked = settings.defaultTargets.includes(target.id)
              return (
                <button
                  key={target.id}
                  type="button"
                  className={checked ? 'rs-btn rs-btn-primary' : 'rs-btn rs-btn-pill'}
                  aria-pressed={checked}
                  aria-label={target.label}
                  title={target.description}
                  onClick={() => toggleDefaultTarget(target.id)}
                  style={{ fontSize: 11.5 }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon={checked ? 'check' : 'plus'}
                    label={target.label}
                    size={11.5}
                  />
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Collapsible Advanced Drawer 1: Custom Annotation Symbol Rules */}
      <div
        style={{
          borderRadius: 'var(--rs-radius-ctrl)',
          background: 'var(--rs-surface)',
          border: '1px solid var(--rs-border)',
          overflow: 'hidden',
        }}
      >
        <button
          type="button"
          aria-expanded={symbolsPanelOpen}
          aria-label={
            symbolsPanelOpen
              ? t('organizer.settings.symbolsDrawerCollapseAria')
              : t('organizer.settings.symbolsDrawerExpandAria')
          }
          onClick={() => setSymbolsPanelOpen((v) => !v)}
          style={{
            width: '100%',
            padding: '10px 12px',
            border: 'none',
            background: 'transparent',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
            color: 'var(--rs-ink-1)',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{t('organizer.settings.symbolsDrawerTitle')}</span>
            <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
              {t('organizer.settings.symbolsDrawerStats', {
                enabled: enabledSymbolCount,
                total: settings.symbols.length,
                margin: marginCount,
                inline: inlineCount,
              })}
            </span>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, fontSize: 12, color: 'var(--rs-ink-2)' }}>
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon={symbolsPanelOpen ? 'chevronUp' : 'chevronDown'}
              label={symbolsPanelOpen ? t('organizer.common.collapse') : t('organizer.settings.expandEdit')}
              size={11.5}
            />
          </span>
        </button>

        {symbolsPanelOpen && (
          <div
            style={{
              padding: '0 12px 12px',
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              paddingTop: 10,
            }}
          >
            {/* Filter & Action Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="rs-segmented" role="group" aria-label={t('organizer.settings.symbolFilterGroupAria')}>
                {(
                  [
                    ['all', t('organizer.settings.filterAll', { count: settings.symbols.length })],
                    ['margin', t('organizer.settings.filterMargin', { count: marginCount })],
                    ['inline', t('organizer.settings.filterInline', { count: inlineCount })],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    className="rs-segmented-item"
                    data-active={symbolFilter === cat ? 'true' : 'false'}
                    aria-pressed={symbolFilter === cat}
                    onClick={() => setSymbolFilter(cat)}
                  >
                    <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="tag" label={label} size={11} />
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="rs-btn rs-btn-secondary"
                  aria-label={t('organizer.settings.addSymbolAria')}
                  title={t('organizer.settings.addSymbolTitle')}
                  onClick={() => setAddingSymbol((v) => !v)}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="plus"
                    label={t('organizer.settings.addSymbolLabel')}
                    size={11.5}
                  />
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn-pill"
                  aria-label={t('organizer.settings.restoreSymbolsAria')}
                  title={t('organizer.settings.restoreSymbolsTitle')}
                  onClick={() => {
                    setEditingSymbolId(null)
                    setSymbolDraft(null)
                    void persistOrganizer(
                      {
                        ...settings,
                        symbols: restoreDefaultSymbols(settings.symbols, true, locale),
                        judgmentRules: defaultJudgmentRules,
                        activePresetId: 'ebook-minimal',
                      },
                      t('organizer.settings.toastSymbolsRestored'),
                    )
                  }}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="undo"
                    label={t('organizer.settings.restoreSymbolsLabel')}
                    size={11.5}
                  />
                </button>
              </div>
            </div>

            {/* Add New Symbol Form (with explicit field labels) */}
            {addingSymbol && (
              <div
                style={{
                  padding: 10,
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-surface-subtle)',
                  border: '1px solid var(--rs-accent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>{t('organizer.settings.addSymbolHeading')}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldSymbolHint')}</span>
                    <input
                      type="text"
                      className="rs-input"
                      style={{ width: '100%' }}
                      placeholder={t('organizer.settings.fieldSymbolPlaceholder')}
                      value={newSymbolDraft.symbol}
                      onChange={(e) => setNewSymbolDraft((d) => ({ ...d, symbol: e.target.value }))}
                    />
                  </label>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldLabel')}</span>
                    <input
                      type="text"
                      className="rs-input"
                      style={{ width: '100%' }}
                      placeholder={t('organizer.settings.fieldLabelPlaceholder')}
                      value={newSymbolDraft.label}
                      onChange={(e) => setNewSymbolDraft((d) => ({ ...d, label: e.target.value }))}
                    />
                  </label>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldCategory')}</span>
                    <select
                      className="rs-input"
                      style={{ width: '100%' }}
                      value={newSymbolDraft.category}
                      onChange={(e) =>
                        setNewSymbolDraft((d) => ({ ...d, category: e.target.value as SymbolMarkCategory }))
                      }
                    >
                      <option value="margin">{t('organizer.settings.optionMarginFull')}</option>
                      <option value="inline">{t('organizer.settings.optionInlineFull')}</option>
                    </select>
                  </label>
                </div>
                <label>
                  <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldActionPromptCore')}</span>
                  <input
                    type="text"
                    className="rs-input"
                    style={{ width: '100%' }}
                    placeholder={t('organizer.settings.fieldActionPromptPlaceholder')}
                    value={newSymbolDraft.actionPrompt}
                    onChange={(e) => setNewSymbolDraft((d) => ({ ...d, actionPrompt: e.target.value }))}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldScopeQuickSelect')}</span>
                    <select
                      className="rs-input"
                      style={{ width: '100%' }}
                      value={
                        localizedScopePresets.some((p) => p.value === newSymbolDraft.scopeRule)
                          ? newSymbolDraft.scopeRule
                          : '__custom__'
                      }
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          setNewSymbolDraft((d) => ({ ...d, scopeRule: e.target.value }))
                        }
                      }}
                    >
                      {localizedScopePresets.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                      <option value="__custom__">{t('organizer.settings.optionCustomRule')}</option>
                    </select>
                  </label>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldScopeExtra')}</span>
                    <input
                      type="text"
                      className="rs-input"
                      style={{ width: '100%' }}
                      value={newSymbolDraft.scopeRule}
                      onChange={(e) => setNewSymbolDraft((d) => ({ ...d, scopeRule: e.target.value }))}
                    />
                  </label>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('organizer.settings.cancelAddSymbolAria')}
                    title={t('organizer.common.cancel')}
                    onClick={() => setAddingSymbol(false)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="close"
                      label={t('organizer.common.cancel')}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={t('organizer.settings.confirmAddSymbolAria')}
                    title={t('organizer.settings.confirmAddSymbolTitle')}
                    onClick={handleCreateSymbol}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="save"
                      label={t('organizer.settings.confirmAddSymbolLabel')}
                      size={11.5}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* Symbol Rows */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 380, overflowY: 'auto', paddingRight: 2 }}>
              {visibleSymbols.map((sym) => {
                const isEditing = editingSymbolId === sym.id && symbolDraft?.id === sym.id
                return (
                  <div
                    key={sym.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      border: isEditing ? '1px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: sym.enabled ? 'var(--rs-surface-subtle)' : 'transparent',
                      opacity: sym.enabled ? 1 : 0.62,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 220px', minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={sym.enabled !== false}
                          aria-label={t('organizer.settings.enableSymbolAria', { label: sym.label })}
                          onChange={() => {
                            const next = settings.symbols.map((s) =>
                              s.id === sym.id ? { ...s, enabled: !s.enabled } : s,
                            )
                            void persistOrganizer(
                              { ...settings, symbols: next, activePresetId: 'custom' },
                              sym.enabled
                                ? t('organizer.settings.toastSymbolDisabled', { label: sym.label })
                                : t('organizer.settings.toastSymbolEnabled', { label: sym.label }),
                            )
                          }}
                          style={{ accentColor: 'var(--rs-accent)' }}
                        />
                        <code
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: 6,
                            background: 'var(--rs-surface)',
                            border: '1px solid var(--rs-border)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {sym.symbol}
                        </code>
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: sym.category === 'inline' ? 'rgba(139,92,246,0.12)' : 'rgba(59,130,246,0.12)',
                            color: sym.category === 'inline' ? '#7c3aed' : 'var(--rs-accent)',
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {sym.category === 'inline'
                            ? t('organizer.common.categoryInline')
                            : t('organizer.common.categoryMargin')}
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 600 }}>{sym.label}</span>
                        {!sym.builtin && (
                          <span style={{ fontSize: 10, color: 'var(--rs-ink-3)' }}>
                            {t('organizer.settings.customBadge')}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('organizer.settings.moveUpAria', { label: sym.label })}
                          title={t('organizer.settings.moveUpLabel')}
                          onClick={() => moveSymbol(sym.id, -1)}
                          style={{ padding: '2px 6px', fontSize: 11 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="arrowUp"
                            label={t('organizer.settings.moveUpLabel')}
                            size={11}
                          />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('organizer.settings.moveDownAria', { label: sym.label })}
                          title={t('organizer.settings.moveDownLabel')}
                          onClick={() => moveSymbol(sym.id, 1)}
                          style={{ padding: '2px 6px', fontSize: 11 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="arrowDown"
                            label={t('organizer.settings.moveDownLabel')}
                            size={11}
                          />
                        </button>
                        <button
                          type="button"
                          className="rs-btn rs-btn-ghost"
                          aria-label={t('organizer.settings.editSymbolAria', { label: sym.label })}
                          title={t('organizer.settings.editSymbolTitle')}
                          onClick={() => {
                            if (isEditing) {
                              setEditingSymbolId(null)
                              setSymbolDraft(null)
                            } else {
                              setEditingSymbolId(sym.id)
                              setSymbolDraft({ ...sym })
                            }
                          }}
                          style={{ padding: '2px 7px', fontSize: 11.5 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="pencil"
                            label={isEditing ? t('organizer.common.collapse') : t('organizer.settings.editLabel')}
                            size={11}
                          />
                        </button>
                        {!sym.builtin && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('organizer.settings.deleteSymbolAria', { label: sym.label })}
                            title={t('organizer.settings.deleteSymbolTitle')}
                            onClick={() => {
                              const next = settings.symbols.filter((s) => s.id !== sym.id)
                              void persistOrganizer(
                                { ...settings, symbols: next, activePresetId: 'custom' },
                                t('organizer.settings.toastSymbolDeleted', { label: sym.label }),
                              )
                            }}
                            style={{ padding: '2px 6px', color: 'var(--rs-danger, #dc2626)' }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="trash"
                              label={t('organizer.common.delete')}
                              size={11}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {!isEditing && (
                      <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', paddingLeft: 24, lineHeight: 1.45 }}>
                        <span>{t('organizer.settings.aiActionLine', { action: sym.actionPrompt })}</span>
                      </div>
                    )}

                    {/* Expanded Edit Form — Every field clearly labeled */}
                    {isEditing && symbolDraft && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          paddingTop: 8,
                          borderTop: '1px dashed var(--rs-border)',
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldSymbolForm')}</span>
                            <input
                              type="text"
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={symbolDraft.symbol}
                              onChange={(e) => setSymbolDraft({ ...symbolDraft, symbol: e.target.value })}
                              placeholder={t('organizer.settings.fieldSymbolFormPlaceholder')}
                            />
                          </label>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldLabel')}</span>
                            <input
                              type="text"
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={symbolDraft.label}
                              onChange={(e) => setSymbolDraft({ ...symbolDraft, label: e.target.value })}
                              placeholder={t('organizer.settings.fieldLabelEditPlaceholder')}
                            />
                          </label>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldCategory')}</span>
                            <select
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={symbolDraft.category}
                              onChange={(e) =>
                                setSymbolDraft({ ...symbolDraft, category: e.target.value as SymbolMarkCategory })
                              }
                            >
                              <option value="margin">{t('organizer.settings.optionMarginShort')}</option>
                              <option value="inline">{t('organizer.settings.optionInlineShort')}</option>
                            </select>
                          </label>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldLinkedStyle')}</span>
                            <select
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={symbolDraft.linkedStyle ?? ''}
                              onChange={(e) =>
                                setSymbolDraft({
                                  ...symbolDraft,
                                  linkedStyle: (e.target.value || undefined) as AnnotationStyle | undefined,
                                })
                              }
                            >
                              <option value="">{t('organizer.settings.optionUnlinked')}</option>
                              <option value="highlight">{t('organizer.common.styleHighlight')}</option>
                              <option value="underline">{t('organizer.common.styleUnderline')}</option>
                              <option value="wavy">{t('organizer.common.styleWavy')}</option>
                            </select>
                          </label>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldLinkedColor')}</span>
                            <select
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={symbolDraft.linkedColor ?? ''}
                              onChange={(e) =>
                                setSymbolDraft({
                                  ...symbolDraft,
                                  linkedColor: (e.target.value || undefined) as HighlightColor | undefined,
                                })
                              }
                            >
                              <option value="">{t('organizer.settings.optionUnlinked')}</option>
                              {paletteChoices.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <label>
                          <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldActionPromptEdit')}</span>
                          <input
                            type="text"
                            className="rs-input"
                            style={{ width: '100%' }}
                            value={symbolDraft.actionPrompt}
                            onChange={(e) => setSymbolDraft({ ...symbolDraft, actionPrompt: e.target.value })}
                            placeholder={t('organizer.settings.fieldActionPromptEditPlaceholder')}
                          />
                        </label>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldScopeQuickEdit')}</span>
                            <select
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={
                                localizedScopePresets.some((p) => p.value === symbolDraft.scopeRule)
                                  ? symbolDraft.scopeRule
                                  : '__custom__'
                              }
                              onChange={(e) => {
                                if (e.target.value !== '__custom__') {
                                  setSymbolDraft({ ...symbolDraft, scopeRule: e.target.value })
                                }
                              }}
                            >
                              {localizedScopePresets.map((p) => (
                                <option key={p.value} value={p.value}>
                                  {p.label}
                                </option>
                              ))}
                              <option value="__custom__">{t('organizer.settings.optionCustomRule')}</option>
                            </select>
                          </label>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldScopeDetail')}</span>
                            <input
                              type="text"
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={symbolDraft.scopeRule}
                              onChange={(e) => setSymbolDraft({ ...symbolDraft, scopeRule: e.target.value })}
                              placeholder={t('organizer.settings.fieldScopeDetailPlaceholder')}
                            />
                          </label>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('organizer.settings.cancelEditSymbolAria')}
                            title={t('organizer.common.cancel')}
                            onClick={() => {
                              setEditingSymbolId(null)
                              setSymbolDraft(null)
                            }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="close"
                              label={t('organizer.common.cancel')}
                              size={11}
                            />
                          </button>
                          <button
                            type="button"
                            className="rs-btn rs-btn-primary"
                            aria-label={t('organizer.settings.saveSymbolAria')}
                            title={t('organizer.settings.saveSymbolTitle')}
                            onClick={handleSaveEditedSymbol}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="save"
                              label={t('organizer.settings.saveSymbolLabel')}
                              size={11}
                            />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Collapsible Universal Judgment Rules */}
            <div style={{ paddingTop: 4, borderTop: '1px dashed var(--rs-border)' }}>
              <button
                type="button"
                className="rs-btn rs-btn-ghost"
                aria-label={rulesOpen ? t('organizer.settings.rulesCollapseAria') : t('organizer.settings.rulesExpandAria')}
                title={t('organizer.settings.rulesButtonTitle')}
                onClick={() => setRulesOpen((v) => !v)}
                style={{ fontSize: 12 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={rulesOpen ? 'chevronUp' : 'chevronDown'}
                  label={rulesOpen ? t('organizer.settings.rulesCollapseLabel') : t('organizer.settings.rulesExpandLabel')}
                  size={11.5}
                />
              </button>
              {rulesOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                  <textarea
                    className="rs-input"
                    rows={4}
                    aria-label={t('organizer.settings.rulesTextareaAria')}
                    value={rulesDraft}
                    onChange={(e) => setRulesDraft(e.target.value)}
                    style={{ fontFamily: 'var(--rs-font-mono)', fontSize: 12, lineHeight: 1.55 }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button
                      type="button"
                      className="rs-btn rs-btn-pill"
                      aria-label={t('organizer.settings.restoreRulesAria')}
                      title={t('organizer.settings.restoreRulesAria')}
                      onClick={() => {
                        setRulesDraft(defaultJudgmentRules)
                        void persistOrganizer(
                          { ...settings, judgmentRules: defaultJudgmentRules },
                          t('organizer.settings.toastRulesRestored'),
                        )
                      }}
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="undo"
                        label={t('organizer.common.restoreDefault')}
                        size={11}
                      />
                    </button>
                    <button
                      type="button"
                      className="rs-btn rs-btn-primary"
                      aria-label={t('organizer.settings.saveRulesAria')}
                      title={t('organizer.settings.saveRulesAria')}
                      onClick={() =>
                        void persistOrganizer(
                          { ...settings, judgmentRules: rulesDraft.trim() || defaultJudgmentRules },
                          t('organizer.settings.toastRulesSaved'),
                        )
                      }
                    >
                      <RsBtnLabel
                        mode={ui.buttonDisplayMode}
                        iconStyle={ui.iconStyle}
                        icon="save"
                        label={t('organizer.settings.saveRulesLabel')}
                        size={11}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Advanced Drawer 2: Organize Modes & Editable Skill Templates */}
      <div
        style={{
          borderRadius: 'var(--rs-radius-ctrl)',
          background: 'var(--rs-surface)',
          border: '1px solid var(--rs-border)',
          overflow: 'hidden',
        }}
      >
        <button
          type="button"
          aria-expanded={modesPanelOpen}
          aria-label={
            modesPanelOpen
              ? t('organizer.settings.modesDrawerCollapseAria')
              : t('organizer.settings.modesDrawerExpandAria')
          }
          onClick={() => setModesPanelOpen((v) => !v)}
          style={{
            width: '100%',
            padding: '10px 12px',
            border: 'none',
            background: 'transparent',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
            color: 'var(--rs-ink-1)',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{t('organizer.settings.modesDrawerTitle')}</span>
            <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
              {t('organizer.settings.modesDrawerStats', { count: settings.modes.length })}
            </span>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, fontSize: 12, color: 'var(--rs-ink-2)' }}>
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon={modesPanelOpen ? 'chevronUp' : 'chevronDown'}
              label={modesPanelOpen ? t('organizer.common.collapse') : t('organizer.settings.expandEdit')}
              size={11.5}
            />
          </span>
        </button>

        {modesPanelOpen && (
          <div
            style={{
              padding: '10px 12px 12px',
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('organizer.settings.addModeAria')}
                title={t('organizer.settings.addModeTitle')}
                onClick={() => setAddingMode((v) => !v)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="plus"
                  label={t('organizer.settings.addModeLabel')}
                  size={11.5}
                />
              </button>
              <button
                type="button"
                className="rs-btn rs-btn-pill"
                aria-label={
                  skillPreviewOpen
                    ? t('organizer.settings.skillPreviewCloseAria')
                    : t('organizer.settings.skillPreviewOpenAria')
                }
                title={t('organizer.settings.skillPreviewTitle')}
                onClick={() => setSkillPreviewOpen((v) => !v)}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon={skillPreviewOpen ? 'eyeOff' : 'eye'}
                  label={
                    skillPreviewOpen
                      ? t('organizer.settings.skillPreviewCloseLabel')
                      : t('organizer.settings.skillPreviewOpenLabel')
                  }
                  size={11.5}
                />
              </button>
            </div>

            {addingMode && (
              <div
                style={{
                  padding: 10,
                  borderRadius: 'var(--rs-radius-ctrl)',
                  background: 'var(--rs-surface-subtle)',
                  border: '1px solid var(--rs-accent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>{t('organizer.settings.addModeHeading')}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeTitle')}</span>
                    <input
                      type="text"
                      className="rs-input"
                      style={{ width: '100%' }}
                      placeholder={t('organizer.settings.fieldModeTitlePlaceholder')}
                      value={newModeDraft.title}
                      onChange={(e) => setNewModeDraft((d) => ({ ...d, title: e.target.value }))}
                    />
                  </label>
                  <label>
                    <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeShortLabelHint')}</span>
                    <input
                      type="text"
                      className="rs-input"
                      style={{ width: '100%' }}
                      placeholder={t('organizer.settings.fieldModeShortLabelPlaceholder')}
                      value={newModeDraft.shortLabel}
                      onChange={(e) => setNewModeDraft((d) => ({ ...d, shortLabel: e.target.value }))}
                    />
                  </label>
                </div>
                <label>
                  <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeDesc')}</span>
                  <input
                    type="text"
                    className="rs-input"
                    style={{ width: '100%' }}
                    placeholder={t('organizer.settings.fieldModeDescPlaceholder')}
                    value={newModeDraft.description}
                    onChange={(e) => setNewModeDraft((d) => ({ ...d, description: e.target.value }))}
                  />
                </label>
                <label>
                  <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeTemplateAdd')}</span>
                  <textarea
                    className="rs-input"
                    rows={6}
                    style={{ width: '100%', fontFamily: 'var(--rs-font-mono)', fontSize: 12, lineHeight: 1.55 }}
                    value={newModeDraft.skillTemplate}
                    onChange={(e) => setNewModeDraft((d) => ({ ...d, skillTemplate: e.target.value }))}
                  />
                </label>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={t('organizer.settings.cancelAddModeAria')}
                    onClick={() => setAddingMode(false)}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="close"
                      label={t('organizer.common.cancel')}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-primary"
                    aria-label={t('organizer.settings.saveNewModeAria')}
                    onClick={handleCreateMode}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="save"
                      label={t('organizer.settings.saveNewModeLabel')}
                      size={11.5}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* Mode Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {localizedModes.map((mode) => {
                const isDefault = settings.defaultModeId === mode.id
                const isEditing = editingModeId === mode.id && modeDraft?.id === mode.id
                const customized = isBuiltinModeCustomized(mode)
                return (
                  <div
                    key={mode.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      border: isDefault ? '1.5px solid var(--rs-accent)' : '1px solid var(--rs-border)',
                      background: isDefault ? 'var(--rs-accent-soft)' : 'var(--rs-surface-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: '1 1 220px', minWidth: 0 }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{mode.title}</span>
                        {isDefault && (
                          <span
                            style={{
                              fontSize: 10.5,
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: 'var(--rs-accent)',
                              color: '#fff',
                              fontWeight: 600,
                            }}
                          >
                            {t('organizer.settings.defaultBadge')}
                          </span>
                        )}
                        {customized && (
                          <span
                            style={{
                              fontSize: 10.5,
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: 'rgba(245,158,11,0.16)',
                              color: '#b45309',
                              fontWeight: 600,
                            }}
                          >
                            {t('organizer.settings.customizedBadge')}
                          </span>
                        )}
                        {!mode.builtin && (
                          <span style={{ fontSize: 10.5, color: 'var(--rs-ink-3)' }}>
                            {t('organizer.settings.customModeBadge')}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        {!isDefault && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-pill"
                            aria-label={t('organizer.settings.setModeDefaultAria', { title: mode.title })}
                            title={t('organizer.settings.setModeDefaultTitle')}
                            onClick={() =>
                              void persistOrganizer(
                                { ...settings, defaultModeId: mode.id },
                                t('organizer.settings.toastModeDefaultSet', { title: mode.title }),
                              )
                            }
                            style={{ fontSize: 11 }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="check"
                              label={t('organizer.settings.setModeDefaultLabel')}
                              size={11}
                            />
                          </button>
                        )}
                        <button
                          type="button"
                          className="rs-btn rs-btn-secondary"
                          aria-label={t('organizer.settings.editModeAria', { title: mode.title })}
                          title={t('organizer.settings.editModeTitle')}
                          onClick={() => {
                            if (isEditing) {
                              setEditingModeId(null)
                              setModeDraft(null)
                            } else {
                              setEditingModeId(mode.id)
                              setModeDraft({ ...mode })
                            }
                          }}
                          style={{ fontSize: 11.5 }}
                        >
                          <RsBtnLabel
                            mode={ui.buttonDisplayMode}
                            iconStyle={ui.iconStyle}
                            icon="pencil"
                            label={
                              isEditing
                                ? t('organizer.settings.collapseModeEditor')
                                : t('organizer.settings.editModeLabel')
                            }
                            size={11.5}
                          />
                        </button>
                        {mode.builtin && customized && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('organizer.settings.restoreModeAria', { title: mode.title })}
                            title={t('organizer.settings.restoreModeTitle')}
                            onClick={() => {
                              const nextModes = restoreBuiltinModeTemplate(settings.modes, mode.id, locale)
                              if (modeDraft?.id === mode.id) {
                                const restored = nextModes.find((m) => m.id === mode.id)
                                if (restored) setModeDraft({ ...restored })
                              }
                              void persistOrganizer(
                                { ...settings, modes: nextModes },
                                t('organizer.settings.toastModeRestored', { title: mode.title }),
                              )
                            }}
                            style={{ fontSize: 11 }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="undo"
                              label={t('organizer.common.restoreDefault')}
                              size={11}
                            />
                          </button>
                        )}
                        {!mode.builtin && (
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('organizer.settings.deleteModeAria', { title: mode.title })}
                            title={t('organizer.settings.deleteModeTitle')}
                            onClick={() => {
                              const nextModes = settings.modes.filter((m) => m.id !== mode.id)
                              const nextDefault =
                                settings.defaultModeId === mode.id
                                  ? nextModes[0]?.id ?? 'symbol-structured'
                                  : settings.defaultModeId
                              if (editingModeId === mode.id) {
                                setEditingModeId(null)
                                setModeDraft(null)
                              }
                              void persistOrganizer(
                                { ...settings, modes: nextModes, defaultModeId: nextDefault },
                                t('organizer.settings.toastModeDeleted', { title: mode.title }),
                              )
                            }}
                            style={{ fontSize: 11, color: 'var(--rs-danger, #dc2626)' }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="trash"
                              label={t('organizer.common.delete')}
                              size={11}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {mode.description && (
                      <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', lineHeight: 1.45 }}>{mode.description}</div>
                    )}

                    {isEditing && modeDraft && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          paddingTop: 8,
                          borderTop: '1px dashed var(--rs-border)',
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeTitle')}</span>
                            <input
                              type="text"
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={modeDraft.title}
                              onChange={(e) => setModeDraft({ ...modeDraft, title: e.target.value })}
                            />
                          </label>
                          <label>
                            <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeShortLabel')}</span>
                            <input
                              type="text"
                              className="rs-input"
                              style={{ width: '100%' }}
                              value={modeDraft.shortLabel}
                              onChange={(e) => setModeDraft({ ...modeDraft, shortLabel: e.target.value })}
                            />
                          </label>
                        </div>
                        <label>
                          <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeDesc')}</span>
                          <input
                            type="text"
                            className="rs-input"
                            style={{ width: '100%' }}
                            value={modeDraft.description}
                            onChange={(e) => setModeDraft({ ...modeDraft, description: e.target.value })}
                          />
                        </label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
                          <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
                            {t('organizer.settings.insertVariablePrompt')}
                          </span>
                          {localizedTemplateVars.map((v) => (
                            <button
                              key={v.token}
                              type="button"
                              className="rs-btn rs-btn-pill"
                              aria-label={t('organizer.settings.insertVariableAria', { label: v.label })}
                              title={`${v.token} — ${v.description}`}
                              onClick={() => insertVariableIntoModeEditor(v.token)}
                              style={{ padding: '2px 7px', fontSize: 11, fontFamily: 'var(--rs-font-mono)' }}
                            >
                              <RsBtnLabel mode={ui.buttonDisplayMode} iconStyle={ui.iconStyle} icon="plus" label={v.label} size={10.5} />
                            </button>
                          ))}
                        </div>
                        <label>
                          <span style={FIELD_LABEL_STYLE}>{t('organizer.settings.fieldModeTemplateEdit')}</span>
                          <textarea
                            ref={modeTextareaRef}
                            className="rs-input"
                            rows={10}
                            value={modeDraft.skillTemplate}
                            onChange={(e) => setModeDraft({ ...modeDraft, skillTemplate: e.target.value })}
                            style={{ width: '100%', fontFamily: 'var(--rs-font-mono)', fontSize: 12, lineHeight: 1.55 }}
                          />
                        </label>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button
                            type="button"
                            className="rs-btn rs-btn-ghost"
                            aria-label={t('organizer.settings.cancelEditModeAria')}
                            onClick={() => {
                              setEditingModeId(null)
                              setModeDraft(null)
                            }}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="close"
                              label={t('organizer.common.cancel')}
                              size={11.5}
                            />
                          </button>
                          <button
                            type="button"
                            className="rs-btn rs-btn-primary"
                            aria-label={t('organizer.settings.saveModeAria')}
                            onClick={handleSaveEditedMode}
                          >
                            <RsBtnLabel
                              mode={ui.buttonDisplayMode}
                              iconStyle={ui.iconStyle}
                              icon="save"
                              label={t('organizer.settings.saveModeLabel')}
                              size={11.5}
                            />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {skillPreviewOpen && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  paddingTop: 8,
                  borderTop: '1px solid var(--rs-border)',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>
                  {t('organizer.settings.skillPreviewPrefix')}
                  <code>readingspace-note-organizer</code>
                  {t('organizer.settings.skillPreviewSuffix')}
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: 10,
                    maxHeight: 280,
                    overflow: 'auto',
                    borderRadius: 'var(--rs-radius-ctrl)',
                    background: 'var(--rs-surface-subtle)',
                    border: '1px solid var(--rs-border)',
                    fontSize: 11.5,
                    fontFamily: 'var(--rs-font-mono)',
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    userSelect: 'text',
                  }}
                >
                  {compiledSkillPreview}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Advanced Drawer 3: Cross-Platform Vision / Local OCR Self-Check */}
      <div
        style={{
          borderRadius: 'var(--rs-radius-ctrl)',
          background: 'var(--rs-surface)',
          border: '1px solid var(--rs-border)',
          overflow: 'hidden',
        }}
      >
        <button
          type="button"
          aria-expanded={envPanelOpen}
          aria-label={
            envPanelOpen
              ? t('organizer.settings.envDrawerCollapseAria')
              : t('organizer.settings.envDrawerExpandAria')
          }
          onClick={() => setEnvPanelOpen((v) => !v)}
          style={{
            width: '100%',
            padding: '10px 12px',
            border: 'none',
            background: 'transparent',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
            color: 'var(--rs-ink-1)',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: localizedEnvStatus?.ocrReady ? '#10b981' : '#f59e0b',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 600 }}>{t('organizer.settings.envDrawerTitle')}</span>
            <span style={{ fontSize: 11, color: 'var(--rs-ink-3)' }}>
              {localizedEnvStatus
                ? localizedEnvStatus.ocrReady
                  ? t('organizer.settings.envSummaryReady', { platform: localizedEnvStatus.platformLabel })
                  : t('organizer.settings.envSummaryFallback', { platform: localizedEnvStatus.platformLabel })
                : t('organizer.settings.envDetecting')}
            </span>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, fontSize: 12, color: 'var(--rs-ink-2)' }}>
            <RsBtnLabel
              mode={ui.buttonDisplayMode}
              iconStyle={ui.iconStyle}
              icon={envPanelOpen ? 'chevronUp' : 'chevronDown'}
              label={envPanelOpen ? t('organizer.common.collapse') : t('organizer.settings.viewDetails')}
              size={11.5}
            />
          </span>
        </button>

        {envPanelOpen && (
          <div
            style={{
              padding: '10px 12px 12px',
              borderTop: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--rs-ink-2)' }}>
                {t('organizer.settings.envPlatformLine', {
                  platform: localizedEnvStatus?.platformLabel ?? t('organizer.settings.detectingShort'),
                })}
              </span>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                disabled={checkingEnv}
                aria-label={t('organizer.settings.recheckEnvAria')}
                title={t('organizer.settings.recheckEnvTitle')}
                onClick={() => void loadEnvStatus(true)}
                style={{ fontSize: 11.5 }}
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="refresh"
                  label={checkingEnv ? t('organizer.settings.recheckingLabel') : t('organizer.settings.recheckLabel')}
                  size={11.5}
                />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--rs-ink-2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  aria-hidden="true"
                  style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', flexShrink: 0 }}
                />
                <span>
                  <strong>{t('organizer.settings.channelVisionTitle')}</strong>
                  {t('organizer.settings.channelVisionDesc')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: localizedEnvStatus?.ocrReady ? '#10b981' : '#f59e0b',
                    flexShrink: 0,
                  }}
                />
                <span>
                  <strong>{t('organizer.settings.channelOcrTitle')}</strong>
                  {t('organizer.settings.channelOcrPrefix')}
                  {localizedEnvStatus ? localizedEnvStatus.ocrMessage : t('organizer.settings.channelOcrDetecting')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  aria-hidden="true"
                  style={{ width: 8, height: 8, borderRadius: '50%', background: '#3b82f6', flexShrink: 0 }}
                />
                <span>
                  <strong>{t('organizer.settings.channelFallbackTitle')}</strong>
                  {t('organizer.settings.channelFallbackDesc')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: localizedEnvStatus?.scanToolAvailable ? '#10b981' : '#94a3b8',
                    flexShrink: 0,
                  }}
                />
                <span>
                  <strong>{t('organizer.settings.channelScanTitle')}</strong>
                  {t('organizer.settings.channelScanPrefix')}
                  {localizedEnvStatus?.scanToolMessage ?? t('organizer.settings.channelScanDetecting')}
                </span>
              </div>
            </div>

            {localizedEnvStatus && !localizedEnvStatus.ocrReady && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  paddingTop: 6,
                  borderTop: '1px dashed var(--rs-border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="rs-btn rs-btn-secondary"
                    aria-label={t('organizer.settings.copyInstallPromptAria')}
                    title={t('organizer.settings.copyInstallPromptTitle')}
                    onClick={() => void handleCopyInstallPrompt()}
                    style={{ fontSize: 11.5 }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon="copy"
                      label={t('organizer.settings.copyInstallPromptLabel')}
                      size={11.5}
                    />
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn-ghost"
                    aria-label={
                      showInstallPromptPreview
                        ? t('organizer.settings.hideInstallPromptAria')
                        : t('organizer.settings.previewInstallPromptAria')
                    }
                    title={t('organizer.settings.toggleInstallPromptTitle')}
                    onClick={() => setShowInstallPromptPreview((v) => !v)}
                    style={{ fontSize: 11.5 }}
                  >
                    <RsBtnLabel
                      mode={ui.buttonDisplayMode}
                      iconStyle={ui.iconStyle}
                      icon={showInstallPromptPreview ? 'chevronUp' : 'chevronDown'}
                      label={
                        showInstallPromptPreview
                          ? t('organizer.settings.hideInstallPromptLabel')
                          : t('organizer.settings.viewInstallPromptLabel')
                      }
                      size={11.5}
                    />
                  </button>
                </div>
                {showInstallPromptPreview && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--rs-radius-ctrl)',
                      background: 'var(--rs-surface-subtle)',
                      border: '1px dashed var(--rs-border)',
                      fontSize: 11.5,
                      color: 'var(--rs-ink-2)',
                      lineHeight: 1.55,
                      userSelect: 'text',
                    }}
                  >
                    {localizedEnvStatus.installPrompt}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
