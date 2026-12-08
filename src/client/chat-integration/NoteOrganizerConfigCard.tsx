import { useMemo, useState, useSyncExternalStore } from 'react'
import {
  getLocalizedEssenceLayouts,
  getLocalizedModePreset,
  getLocalizedSymbolRule,
} from '../../core/note-organizer.ts'
import type { NoteOrganizerConfigProposal } from '../../core/types.ts'
import { useI18n } from '../../i18n/store.ts'
import { rsApi } from '../api.ts'
import { RsBtnLabel, RsIcon } from '../icons.tsx'
import type { ReadingSpaceUiStore } from '../state.ts'
import { useResolvedColorScheme } from '../theme.tsx'

export interface NoteOrganizerConfigCardProps {
  uiStore: ReadingSpaceUiStore
  proposal: NoteOrganizerConfigProposal
}

export function NoteOrganizerConfigCard({ uiStore, proposal }: NoteOrganizerConfigCardProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, uiStore.getSnapshot)
  const scheme = useResolvedColorScheme(ui.colorMode)
  const { locale, t } = useI18n()
  const [expanded, setExpanded] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [appliedDiffs, setAppliedDiffs] = useState<string[] | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  const nextSettings = proposal.nextSettings
  const enabledSymbols = useMemo(
    () =>
      nextSettings.symbols
        .filter((s) => s.enabled !== false)
        .map((s) => getLocalizedSymbolRule(s, locale)),
    [nextSettings.symbols, locale],
  )
  const nextMode = useMemo(() => {
    const raw = nextSettings.modes.find((m) => m.id === nextSettings.defaultModeId) ?? nextSettings.modes[0]
    return raw ? getLocalizedModePreset(raw, locale) : undefined
  }, [nextSettings.modes, nextSettings.defaultModeId, locale])
  const nextLayout = useMemo(() => {
    const layouts = getLocalizedEssenceLayouts(locale)
    return layouts.find((l) => l.id === nextSettings.defaultVisualLayout) ?? layouts[0]
  }, [nextSettings.defaultVisualLayout, locale])

  const handleApply = async () => {
    setSubmitting(true)
    setErrorMsg('')
    try {
      const res = await rsApi.applyNoteOrganizerConfigPatch(proposal.patch)
      if (res.noteOrganizer) {
        uiStore.setNoteOrganizer(res.noteOrganizer)
      }
      setAppliedDiffs(res.diffItems?.length ? res.diffItems : proposal.diffItems)
      uiStore.showToast(t('organizer.configCard.toastSaved'))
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
      aria-label={t('organizer.configCard.sectionAria', { title: proposal.title })}
      data-rs-skin={ui.uiSkin}
      data-rs-theme={ui.theme}
      data-rs-scheme={scheme}
      data-rs-note-organizer-config-card={proposal.id}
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
          <RsIcon name="sliders" mode={ui.iconStyle} size={15} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 650, fontSize: 13.5, color: 'var(--rs-ink-1)' }}>{proposal.title}</div>
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)', marginTop: 1 }}>{proposal.summary}</div>
          </div>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn-ghost"
          aria-label={expanded ? t('organizer.configCard.collapseAria') : t('organizer.configCard.expandAria')}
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
        <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {proposal.reasoning && (
            <div style={{ fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.55 }}>{proposal.reasoning}</div>
          )}

          {/* Planned Diff Summary */}
          <div
            style={{
              padding: '9px 11px',
              borderRadius: 'var(--rs-radius-ctrl)',
              background: 'var(--rs-surface-subtle)',
              border: '1px solid var(--rs-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
              {t('organizer.configCard.diffHeading', { count: proposal.diffItems.length })}
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--rs-ink-2)', lineHeight: 1.6 }}>
              {proposal.diffItems.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Compact Result Snapshot */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
              {t('organizer.configCard.snapshotSummary', {
                mode: nextMode?.title ?? t('organizer.modes.symbolStructured.title'),
                layout: nextLayout.shortLabel,
                count: enabledSymbols.length,
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {enabledSymbols.slice(0, 16).map((sym) => (
                <span
                  key={sym.id}
                  title={t('organizer.configCard.symbolTooltip', { label: sym.label, action: sym.actionPrompt })}
                  style={{
                    fontSize: 11,
                    padding: '2px 7px',
                    borderRadius: 999,
                    border: '1px solid var(--rs-border)',
                    background: 'var(--rs-surface)',
                    color: 'var(--rs-ink-2)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <strong style={{ color: 'var(--rs-ink-1)' }}>{sym.symbol}</strong>
                  <span>{sym.label}</span>
                </span>
              ))}
            </div>
          </div>

          {!appliedDiffs ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--rs-border)',
              }}
            >
              {errorMsg && (
                <div role="alert" style={{ fontSize: 12, color: 'var(--rs-danger, #dc2626)' }}>
                  {errorMsg}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--rs-ink-3)' }}>
                  {t('organizer.configCard.footerHint')}
                </span>
                <button
                  type="button"
                  className="rs-btn rs-btn-primary"
                  disabled={submitting}
                  aria-label={t('organizer.configCard.confirmAria')}
                  title={t('organizer.configCard.confirmTitle')}
                  onClick={() => void handleApply()}
                >
                  <RsBtnLabel
                    mode={ui.buttonDisplayMode}
                    iconStyle={ui.iconStyle}
                    icon="check"
                    label={submitting ? t('organizer.common.saving') : t('organizer.configCard.confirmLabel')}
                    size={12}
                  />
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                padding: '9px 11px',
                borderRadius: 'var(--rs-radius-ctrl)',
                background: 'rgba(16,185,129,0.09)',
                border: '1px solid rgba(16,185,129,0.28)',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--rs-ink-1)' }}>
                {t('organizer.configCard.appliedSummary', { count: enabledSymbols.length })}
              </span>
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                aria-label={t('organizer.configCard.openSettingsAria')}
                title={t('organizer.configCard.openSettingsTitle')}
                onClick={() =>
                  uiStore.navigateToSettings('ai', {
                    focusSection: 'note-organizer',
                  })
                }
              >
                <RsBtnLabel
                  mode={ui.buttonDisplayMode}
                  iconStyle={ui.iconStyle}
                  icon="settings"
                  label={t('organizer.configCard.openSettingsLabel')}
                  size={11.5}
                />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
