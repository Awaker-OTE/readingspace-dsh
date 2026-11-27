import type React from 'react'
import type { AnnotationStyle, HighlightColor } from '../../core/types.ts'

export const COLOR_TOKENS: Record<
  HighlightColor,
  { label: string; hex: string; softBg: string }
> = {
  yellow: { label: '核心命题', hex: '#eab308', softBg: 'rgba(234, 179, 8, 0.18)' },
  green: { label: '关键论据', hex: '#10b981', softBg: 'rgba(16, 185, 129, 0.16)' },
  purple: { label: '存疑思辨', hex: '#8b5cf6', softBg: 'rgba(139, 92, 246, 0.18)' },
  blue: { label: '概念方法', hex: '#3b82f6', softBg: 'rgba(59, 130, 246, 0.16)' },
  red: { label: '重点警示', hex: '#ef4444', softBg: 'rgba(239, 68, 68, 0.16)' },
}

export const STYLE_LABELS: Record<AnnotationStyle, string> = {
  highlight: '高亮',
  underline: '下划线',
  wavy: '波浪线',
}

export function annotationQuoteStyle(
  style: AnnotationStyle = 'highlight',
  color: HighlightColor = 'yellow',
): React.CSSProperties {
  const token = COLOR_TOKENS[color] ?? COLOR_TOKENS.yellow
  if (style === 'underline') {
    return {
      textDecorationLine: 'underline',
      textDecorationStyle: 'solid',
      textDecorationColor: token.hex,
      textDecorationThickness: '2px',
      textUnderlineOffset: '4px',
    }
  }
  if (style === 'wavy') {
    return {
      textDecorationLine: 'underline',
      textDecorationStyle: 'wavy',
      textDecorationColor: token.hex,
      textUnderlineOffset: '4px',
    }
  }
  return {
    background: token.softBg,
    borderRadius: 4,
    padding: '1px 4px',
  }
}

export const uiCard: React.CSSProperties = {
  padding: '14px 16px',
  borderRadius: 12,
  border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.18))',
  background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,145,0.06))',
}

export const uiInput: React.CSSProperties = {
  padding: '7px 11px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.26))',
  background: 'var(--dsw-alias-bg-base, rgba(0,0,0,0.12))',
  color: 'inherit',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
}

export const uiPrimaryBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '6px 13px',
  borderRadius: 8,
  border: 'none',
  background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
  color: '#fff',
  fontWeight: 600,
  fontSize: 12,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

export const uiGhostBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '5px 11px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,145,0.26))',
  background: 'transparent',
  color: 'inherit',
  fontSize: 12,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

export const uiPillBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '3px 9px',
  borderRadius: 6,
  border: '1px solid rgba(99, 102, 241, 0.30)',
  background: 'rgba(99, 102, 241, 0.09)',
  color: 'inherit',
  fontSize: 11,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}
