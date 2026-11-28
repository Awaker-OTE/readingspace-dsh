import { useEffect, useState } from 'react'
import type { ArchiveItem, RsColorMode, RsThemeId } from '../core/types.ts'
import { resolveArchiveCoverUrl, resolveRawFileUrl, rsApi } from './api.ts'
import { loadPdfJsRuntime } from './reader/PdfReaderEngine.tsx'

export interface RsThemeMeta {
  id: RsThemeId
  name: string
  enName: string
  tagline: string
  preview: {
    canvas: string
    surface: string
    primary: string
    accent: string
    darkCanvas: string
  }
}

export const RS_THEME_DEFINITIONS: readonly RsThemeMeta[] = [
  {
    id: 'editorial-ink',
    name: '纸墨编年',
    enName: 'Editorial Ink',
    tagline: '暖纸底与浓墨黑 · 书名引文衬线混排',
    preview: {
      canvas: '#F7F6F2',
      surface: '#FFFFFF',
      primary: '#1C1917',
      accent: '#2D6A4F',
      darkCanvas: '#141413',
    },
  },
  {
    id: 'linear-slate',
    name: '极简控台',
    enName: 'Linear Slate',
    tagline: '纯粹中性锌灰 · 零阴影发丝线与精密数字',
    preview: {
      canvas: '#FAFAFA',
      surface: '#FFFFFF',
      primary: '#18181B',
      accent: '#2563EB',
      darkCanvas: '#09090B',
    },
  },
  {
    id: 'warm-craft',
    name: '温润书房',
    enName: 'Warm Craft',
    tagline: '原生柔雾灰 · 圆润浮雕白卡与晴空蓝',
    preview: {
      canvas: '#F3F4F7',
      surface: '#FFFFFF',
      primary: '#0066CC',
      accent: '#0A84FF',
      darkCanvas: '#161618',
    },
  },
  {
    id: 'violet-ink',
    name: '堇紫墨韵',
    enName: 'Violet Ink',
    tagline: '官网同源低饱和学院深紫 · 雅致静谧',
    preview: {
      canvas: '#F7F6FA',
      surface: '#FFFFFF',
      primary: '#5B3FBF',
      accent: '#6D52CC',
      darkCanvas: '#131118',
    },
  },
] as const

const STYLE_ELEMENT_ID = 'rs-dsh-design-system-v2'

const DESIGN_SYSTEM_CSS = `
/* ── ReadingSpace DSH Multi-Theme Design System ── */
.rs-root {
  --rs-font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "MiSans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --rs-font-serif: "Iowan Old Style", "Charter", "Baskerville", "Georgia", "Songti SC", "STSong", "Noto Serif SC", serif;
  --rs-font-mono: "SF Mono", "JetBrains Mono", Menlo, Monaco, Consolas, monospace;

  /* Default semantic annotation tones (soft highlighter ink, never neon!) */
  --rs-hl-yellow: #C98A09;
  --rs-hl-yellow-bg: rgba(234, 179, 8, 0.16);
  --rs-hl-green: #218358;
  --rs-hl-green-bg: rgba(34, 197, 94, 0.13);
  --rs-hl-purple: #6E56CF;
  --rs-hl-purple-bg: rgba(139, 92, 246, 0.13);
  --rs-hl-blue: #2563EB;
  --rs-hl-blue-bg: rgba(59, 130, 246, 0.13);
  --rs-hl-red: #DC2626;
  --rs-hl-red-bg: rgba(239, 68, 68, 0.12);

  --rs-danger: #DC2626;
  --rs-danger-soft: rgba(220, 38, 38, 0.08);
  --rs-danger-border: rgba(220, 38, 38, 0.26);
  --rs-success: #1F7A54;
  --rs-success-soft: rgba(31, 122, 84, 0.10);

  font-family: var(--rs-font-ui, var(--rs-font-sans));
  color: var(--rs-ink-1);
  background: var(--rs-canvas);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  box-sizing: border-box;
}

.rs-root *, .rs-root *::before, .rs-root *::after {
  box-sizing: border-box;
}

.rs-root[data-rs-scheme="dark"] {
  --rs-hl-yellow: #EAB308;
  --rs-hl-yellow-bg: rgba(234, 179, 8, 0.18);
  --rs-hl-green: #4ADE80;
  --rs-hl-green-bg: rgba(74, 222, 128, 0.14);
  --rs-hl-purple: #A78BFA;
  --rs-hl-purple-bg: rgba(167, 139, 250, 0.16);
  --rs-hl-blue: #60A5FA;
  --rs-hl-blue-bg: rgba(96, 165, 250, 0.15);
  --rs-hl-red: #F87171;
  --rs-hl-red-bg: rgba(248, 113, 113, 0.15);
  --rs-danger: #F87171;
  --rs-danger-soft: rgba(248, 113, 113, 0.12);
  --rs-danger-border: rgba(248, 113, 113, 0.30);
  --rs-success: #4ADE80;
  --rs-success-soft: rgba(74, 222, 128, 0.14);
}

/* ── 1. Editorial Ink (纸墨编年) ── */
.rs-root[data-rs-theme="editorial-ink"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-serif);
  --rs-font-reading: var(--rs-font-serif);
  --rs-radius-card: 10px;
  --rs-radius-ctrl: 7px;
  --rs-radius-sm: 5px;
  --rs-letter-tight: -0.01em;

  --rs-canvas: #F7F6F2;
  --rs-sidebar: #F1EFE9;
  --rs-header-bg: rgba(247, 246, 242, 0.88);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #F2F0EA;
  --rs-surface-hover: #ECE9E1;
  --rs-input-bg: #FFFFFF;
  --rs-border: rgba(28, 25, 23, 0.085);
  --rs-border-strong: rgba(28, 25, 23, 0.16);
  --rs-ink-1: #1C1917;
  --rs-ink-2: #57534E;
  --rs-ink-3: #8A847C;
  --rs-primary-bg: #1C1917;
  --rs-primary-hover: #322E2A;
  --rs-primary-fg: #FAF9F6;
  --rs-accent: #2D6A4F;
  --rs-accent-soft: rgba(45, 106, 79, 0.10);
  --rs-accent-border: rgba(45, 106, 79, 0.25);
  --rs-shadow-card: 0 1px 2px rgba(28, 25, 23, 0.04);
  --rs-shadow-pop: 0 14px 36px rgba(28, 25, 23, 0.12), 0 2px 6px rgba(28, 25, 23, 0.05);
  --rs-dot-grid: rgba(28, 25, 23, 0.11);
  --rs-heat-0: #EAE7DF;
  --rs-heat-1: #C6DCD0;
  --rs-heat-2: #8AC0A4;
  --rs-heat-3: #4E9371;
  --rs-heat-4: #2D6A4F;
  --rs-cover-0: #2F3E46;
  --rs-cover-1: #4A5D4E;
  --rs-cover-2: #6B4F3B;
  --rs-cover-3: #3D405B;
  --rs-cover-4: #5C4B51;
}

.rs-root[data-rs-theme="editorial-ink"][data-rs-scheme="dark"] {
  --rs-canvas: #141413;
  --rs-sidebar: #10100F;
  --rs-header-bg: rgba(20, 20, 19, 0.88);
  --rs-surface: #1C1B19;
  --rs-surface-subtle: #252320;
  --rs-surface-hover: #2E2C28;
  --rs-input-bg: #171614;
  --rs-border: rgba(245, 242, 235, 0.085);
  --rs-border-strong: rgba(245, 242, 235, 0.16);
  --rs-ink-1: #EDEBE6;
  --rs-ink-2: #A39E95;
  --rs-ink-3: #706B63;
  --rs-primary-bg: #EDEBE6;
  --rs-primary-hover: #FFFFFF;
  --rs-primary-fg: #141413;
  --rs-accent: #52B788;
  --rs-accent-soft: rgba(82, 183, 136, 0.14);
  --rs-accent-border: rgba(82, 183, 136, 0.28);
  --rs-shadow-card: none;
  --rs-shadow-pop: 0 18px 42px rgba(0, 0, 0, 0.48);
  --rs-dot-grid: rgba(245, 242, 235, 0.09);
  --rs-heat-0: #242320;
  --rs-heat-1: #1E382C;
  --rs-heat-2: #285440;
  --rs-heat-3: #3B7D5E;
  --rs-heat-4: #52B788;
  --rs-cover-0: #354750;
  --rs-cover-1: #415847;
  --rs-cover-2: #664C39;
  --rs-cover-3: #3E4361;
  --rs-cover-4: #5B4850;
}

/* ── 2. Linear Slate (极简控台) ── */
.rs-root[data-rs-theme="linear-slate"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-sans);
  --rs-font-reading: var(--rs-font-sans);
  --rs-radius-card: 8px;
  --rs-radius-ctrl: 6px;
  --rs-radius-sm: 4px;
  --rs-letter-tight: -0.02em;

  --rs-canvas: #FAFAFA;
  --rs-sidebar: #F4F4F5;
  --rs-header-bg: rgba(250, 250, 250, 0.90);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #F4F4F5;
  --rs-surface-hover: #ECECEF;
  --rs-input-bg: #FFFFFF;
  --rs-border: #E4E4E7;
  --rs-border-strong: #D4D4D8;
  --rs-ink-1: #09090B;
  --rs-ink-2: #52525B;
  --rs-ink-3: #A1A1AA;
  --rs-primary-bg: #18181B;
  --rs-primary-hover: #27272A;
  --rs-primary-fg: #FAFAFA;
  --rs-accent: #2563EB;
  --rs-accent-soft: rgba(37, 99, 235, 0.08);
  --rs-accent-border: rgba(37, 99, 235, 0.22);
  --rs-shadow-card: none;
  --rs-shadow-pop: 0 12px 32px rgba(9, 9, 11, 0.10);
  --rs-dot-grid: rgba(24, 24, 27, 0.10);
  --rs-heat-0: #F0F0F2;
  --rs-heat-1: #CBD5E1;
  --rs-heat-2: #94A3B8;
  --rs-heat-3: #475569;
  --rs-heat-4: #0F172A;
  --rs-cover-0: #18181B;
  --rs-cover-1: #27272A;
  --rs-cover-2: #334155;
  --rs-cover-3: #1E293B;
  --rs-cover-4: #3F3F46;
}

.rs-root[data-rs-theme="linear-slate"][data-rs-scheme="dark"] {
  --rs-canvas: #09090B;
  --rs-sidebar: #0C0C0F;
  --rs-header-bg: rgba(9, 9, 11, 0.90);
  --rs-surface: #121215;
  --rs-surface-subtle: #1A1A1F;
  --rs-surface-hover: #232329;
  --rs-input-bg: #0E0E11;
  --rs-border: rgba(255, 255, 255, 0.08);
  --rs-border-strong: rgba(255, 255, 255, 0.15);
  --rs-ink-1: #FAFAFA;
  --rs-ink-2: #A1A1AA;
  --rs-ink-3: #71717A;
  --rs-primary-bg: #FAFAFA;
  --rs-primary-hover: #E4E4E7;
  --rs-primary-fg: #09090B;
  --rs-accent: #60A5FA;
  --rs-accent-soft: rgba(96, 165, 250, 0.13);
  --rs-accent-border: rgba(96, 165, 250, 0.26);
  --rs-shadow-card: none;
  --rs-shadow-pop: 0 16px 40px rgba(0, 0, 0, 0.55);
  --rs-dot-grid: rgba(255, 255, 255, 0.08);
  --rs-heat-0: #1A1A1F;
  --rs-heat-1: #27272A;
  --rs-heat-2: #52525B;
  --rs-heat-3: #A1A1AA;
  --rs-heat-4: #FAFAFA;
  --rs-cover-0: #27272A;
  --rs-cover-1: #334155;
  --rs-cover-2: #1E293B;
  --rs-cover-3: #3F3F46;
  --rs-cover-4: #1F2937;
}

/* ── 3. Warm Craft (温润书房) ── */
.rs-root[data-rs-theme="warm-craft"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-sans);
  --rs-font-reading: var(--rs-font-sans);
  --rs-radius-card: 14px;
  --rs-radius-ctrl: 9px;
  --rs-radius-sm: 6px;
  --rs-letter-tight: -0.01em;

  --rs-canvas: #F3F4F7;
  --rs-sidebar: #EBEDF2;
  --rs-header-bg: rgba(243, 244, 247, 0.84);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #F1F3F8;
  --rs-surface-hover: #E7EBF2;
  --rs-input-bg: #FFFFFF;
  --rs-border: rgba(15, 23, 42, 0.065);
  --rs-border-strong: rgba(15, 23, 42, 0.13);
  --rs-ink-1: #1D1D1F;
  --rs-ink-2: #666870;
  --rs-ink-3: #94969E;
  --rs-primary-bg: #0066CC;
  --rs-primary-hover: #0055B3;
  --rs-primary-fg: #FFFFFF;
  --rs-accent: #0066CC;
  --rs-accent-soft: rgba(0, 102, 204, 0.09);
  --rs-accent-border: rgba(0, 102, 204, 0.22);
  --rs-shadow-card: 0 2px 10px rgba(15, 23, 42, 0.035), 0 1px 2px rgba(15, 23, 42, 0.02);
  --rs-shadow-pop: 0 16px 40px rgba(15, 23, 42, 0.13);
  --rs-dot-grid: rgba(15, 23, 42, 0.09);
  --rs-heat-0: #E6E9F0;
  --rs-heat-1: #BFDBFE;
  --rs-heat-2: #7EB6FF;
  --rs-heat-3: #3083EE;
  --rs-heat-4: #0066CC;
  --rs-cover-0: #2B4C7E;
  --rs-cover-1: #3D6B5E;
  --rs-cover-2: #7A5C43;
  --rs-cover-3: #4E5D6C;
  --rs-cover-4: #6C4F70;
}

.rs-root[data-rs-theme="warm-craft"][data-rs-scheme="dark"] {
  --rs-canvas: #161618;
  --rs-sidebar: #121214;
  --rs-header-bg: rgba(22, 22, 24, 0.85);
  --rs-surface: #212124;
  --rs-surface-subtle: #2A2A2E;
  --rs-surface-hover: #333338;
  --rs-input-bg: #1B1B1E;
  --rs-border: rgba(255, 255, 255, 0.08);
  --rs-border-strong: rgba(255, 255, 255, 0.15);
  --rs-ink-1: #F5F5F7;
  --rs-ink-2: #A1A1A6;
  --rs-ink-3: #6E6E73;
  --rs-primary-bg: #0A84FF;
  --rs-primary-hover: #3399FF;
  --rs-primary-fg: #FFFFFF;
  --rs-accent: #0A84FF;
  --rs-accent-soft: rgba(10, 132, 255, 0.15);
  --rs-accent-border: rgba(10, 132, 255, 0.30);
  --rs-shadow-card: 0 2px 10px rgba(0, 0, 0, 0.22);
  --rs-shadow-pop: 0 18px 44px rgba(0, 0, 0, 0.50);
  --rs-dot-grid: rgba(255, 255, 255, 0.08);
  --rs-heat-0: #2A2A2E;
  --rs-heat-1: #1E3A5F;
  --rs-heat-2: #1D4ED8;
  --rs-heat-3: #3B82F6;
  --rs-heat-4: #60A5FA;
  --rs-cover-0: #335890;
  --rs-cover-1: #3E6C60;
  --rs-cover-2: #7C5E46;
  --rs-cover-3: #4E5E6E;
  --rs-cover-4: #6D5072;
}

/* ── 4. Violet Ink (堇紫墨韵 · ReadingSpace 品牌官网同源) ── */
.rs-root[data-rs-theme="violet-ink"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-sans);
  --rs-font-reading: var(--rs-font-serif);
  --rs-radius-card: 11px;
  --rs-radius-ctrl: 8px;
  --rs-radius-sm: 5px;
  --rs-letter-tight: -0.015em;

  --rs-canvas: #F7F6FA;
  --rs-sidebar: #F0EEF6;
  --rs-header-bg: rgba(247, 246, 250, 0.88);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #F2F0F8;
  --rs-surface-hover: #EAE6F3;
  --rs-input-bg: #FFFFFF;
  --rs-border: rgba(38, 30, 52, 0.08);
  --rs-border-strong: rgba(38, 30, 52, 0.15);
  --rs-ink-1: #1E1C22;
  --rs-ink-2: #6B6575;
  --rs-ink-3: #948E9F;
  --rs-primary-bg: #5B3FBF;
  --rs-primary-hover: #4A31A3;
  --rs-primary-fg: #FFFFFF;
  --rs-accent: #5B3FBF;
  --rs-accent-soft: rgba(91, 63, 191, 0.09);
  --rs-accent-border: rgba(91, 63, 191, 0.24);
  --rs-shadow-card: 0 2px 8px rgba(38, 30, 52, 0.035);
  --rs-shadow-pop: 0 16px 40px rgba(38, 30, 52, 0.14);
  --rs-dot-grid: rgba(38, 30, 52, 0.10);
  --rs-heat-0: #EAE7F2;
  --rs-heat-1: #D4CCF0;
  --rs-heat-2: #AC9BE5;
  --rs-heat-3: #7E65D4;
  --rs-heat-4: #5B3FBF;
  --rs-cover-0: #3B276F;
  --rs-cover-1: #24458D;
  --rs-cover-2: #2D5A4C;
  --rs-cover-3: #6E473B;
  --rs-cover-4: #433857;
}

.rs-root[data-rs-theme="violet-ink"][data-rs-scheme="dark"] {
  --rs-canvas: #131118;
  --rs-sidebar: #0F0D14;
  --rs-header-bg: rgba(19, 17, 24, 0.88);
  --rs-surface: #1B1822;
  --rs-surface-subtle: #24202E;
  --rs-surface-hover: #2E293B;
  --rs-input-bg: #16131C;
  --rs-border: rgba(235, 230, 248, 0.085);
  --rs-border-strong: rgba(235, 230, 248, 0.16);
  --rs-ink-1: #F2EFF8;
  --rs-ink-2: #A39CB0;
  --rs-ink-3: #6E677B;
  --rs-primary-bg: #785CE0;
  --rs-primary-hover: #8B71EB;
  --rs-primary-fg: #FFFFFF;
  --rs-accent: #9D86EE;
  --rs-accent-soft: rgba(157, 134, 238, 0.14);
  --rs-accent-border: rgba(157, 134, 238, 0.28);
  --rs-shadow-card: none;
  --rs-shadow-pop: 0 18px 44px rgba(0, 0, 0, 0.52);
  --rs-dot-grid: rgba(235, 230, 248, 0.09);
  --rs-heat-0: #24202E;
  --rs-heat-1: #342A54;
  --rs-heat-2: #4D3B82;
  --rs-heat-3: #6D53B8;
  --rs-heat-4: #967EEB;
  --rs-cover-0: #4A3388;
  --rs-cover-1: #2F53A3;
  --rs-cover-2: #346858;
  --rs-cover-3: #784F42;
  --rs-cover-4: #514469;
}

/* ── Shared Surface, Typography & Interactive Classes ── */
.rs-card {
  background: var(--rs-surface);
  border: 1px solid var(--rs-border);
  border-radius: var(--rs-radius-card);
  box-shadow: var(--rs-shadow-card);
  padding: 15px 17px;
  transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease, transform 150ms ease;
}

.rs-card-interactive {
  cursor: pointer;
}
.rs-card-interactive:hover {
  border-color: var(--rs-border-strong);
}

.rs-display {
  font-family: var(--rs-font-display);
  letter-spacing: var(--rs-letter-tight);
}

.rs-reading {
  font-family: var(--rs-font-reading);
}

.rs-num {
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
}

/* Buttons */
.rs-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  padding: 7px 12px;
  border-radius: var(--rs-radius-ctrl);
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 130ms ease, border-color 130ms ease, color 130ms ease, transform 100ms ease, opacity 120ms ease;
  user-select: none;
}
.rs-btn:active:not(:disabled) {
  transform: scale(0.985);
}
.rs-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.rs-btn-primary {
  background: var(--rs-primary-bg);
  color: var(--rs-primary-fg);
  border: 1px solid transparent;
  font-weight: 600;
}
.rs-btn-primary:hover:not(:disabled) {
  background: var(--rs-primary-hover);
}

.rs-btn-secondary {
  background: var(--rs-surface);
  color: var(--rs-ink-1);
  border: 1px solid var(--rs-border-strong);
}
.rs-btn-secondary:hover:not(:disabled) {
  background: var(--rs-surface-subtle);
}

.rs-btn-ghost {
  background: transparent;
  color: var(--rs-ink-2);
  border: 1px solid transparent;
}
.rs-btn-ghost:hover:not(:disabled) {
  background: var(--rs-surface-subtle);
  color: var(--rs-ink-1);
}

.rs-btn-pill {
  font-size: 11.5px;
  padding: 5px 10px;
  border-radius: var(--rs-radius-ctrl);
  background: var(--rs-surface-subtle);
  color: var(--rs-ink-2);
  border: 1px solid var(--rs-border);
}
.rs-btn-pill:hover:not(:disabled) {
  background: var(--rs-surface-hover);
  color: var(--rs-ink-1);
  border-color: var(--rs-border-strong);
}
.rs-btn-pill[data-active="true"] {
  background: var(--rs-accent-soft);
  color: var(--rs-accent);
  border-color: var(--rs-accent-border);
  font-weight: 600;
}

.rs-btn-danger-outline {
  background: var(--rs-danger-soft);
  color: var(--rs-danger);
  border: 1px solid var(--rs-danger-border);
  font-weight: 600;
}
.rs-btn-danger-outline:hover:not(:disabled) {
  opacity: 0.9;
}

.rs-btn-danger-solid {
  background: #DC2626;
  color: #FFFFFF;
  border: 1px solid #DC2626;
  font-weight: 600;
}

/* Segmented Control */
.rs-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: calc(var(--rs-radius-ctrl) + 2px);
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border);
}
.rs-segmented-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: var(--rs-radius-ctrl);
  border: none;
  background: transparent;
  color: var(--rs-ink-2);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 130ms ease, color 130ms ease, box-shadow 130ms ease;
}
.rs-segmented-item:hover {
  color: var(--rs-ink-1);
}
.rs-segmented-item[data-active="true"] {
  background: var(--rs-surface);
  color: var(--rs-ink-1);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

/* Inputs & Borderless Composer */
.rs-input {
  padding: 7px 11px;
  border-radius: var(--rs-radius-ctrl);
  border: 1px solid var(--rs-border-strong);
  background: var(--rs-input-bg);
  color: var(--rs-ink-1);
  font-family: inherit;
  font-size: 13px;
  outline: none;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.rs-input::placeholder {
  color: var(--rs-ink-3);
}
.rs-input:focus {
  border-color: var(--rs-accent);
  box-shadow: 0 0 0 3px var(--rs-accent-soft);
}

.rs-composer {
  background: var(--rs-surface);
  border: 1px solid var(--rs-border-strong);
  border-radius: var(--rs-radius-card);
  padding: 10px 12px;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
.rs-composer:focus-within {
  border-color: var(--rs-accent);
  box-shadow: 0 0 0 3px var(--rs-accent-soft);
}
.rs-composer-textarea {
  width: 100%;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--rs-ink-1);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  padding: 0;
  margin: 0;
}
.rs-composer-textarea::placeholder {
  color: var(--rs-ink-3);
}

/* Navigation items */
.rs-nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 9px;
  padding: 7px 10px;
  border-radius: var(--rs-radius-ctrl);
  border: none;
  background: transparent;
  color: var(--rs-ink-2);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background-color 120ms ease, color 120ms ease;
}
.rs-nav-item:hover {
  background: var(--rs-surface-hover);
  color: var(--rs-ink-1);
}
.rs-nav-item[data-active="true"] {
  background: var(--rs-surface);
  color: var(--rs-ink-1);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 0 0 1px var(--rs-border);
}

/* MindMap subtle dot grid */
.rs-dot-canvas {
  background-color: var(--rs-surface);
  background-image: radial-gradient(var(--rs-dot-grid) 1px, transparent 1px);
  background-size: 18px 18px;
}

/* Scrollbar refinement */
.rs-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.rs-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.rs-scroll::-webkit-scrollbar-thumb {
  background: var(--rs-border-strong);
  border-radius: 999px;
}

.rs-no-scrollbar {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.rs-no-scrollbar::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

/* Obsidian-style Settings Horizontal Tab Bar */
.rs-settings-tabs {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px;
  border-radius: calc(var(--rs-radius-card) + 1px);
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border);
  overflow-x: auto;
  scrollbar-width: none;
}
.rs-settings-tabs::-webkit-scrollbar {
  display: none;
}
.rs-settings-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: var(--rs-radius-ctrl);
  border: 1px solid transparent;
  background: transparent;
  color: var(--rs-ink-2);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 130ms ease;
}
.rs-settings-tab:hover {
  color: var(--rs-ink-1);
  background: var(--rs-surface-hover);
}
.rs-settings-tab[data-active="true"] {
  background: var(--rs-surface);
  color: var(--rs-ink-1);
  border-color: var(--rs-border-strong);
  font-weight: 650;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}

/* Pure CSS status indicator dot (replaces hardcoded emoji dots) */
.rs-status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex-shrink: 0;
}
.rs-status-dot[data-tone="online"] {
  background: #16A34A;
  box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.18);
}
.rs-status-dot[data-tone="warn"] {
  background: #D97706;
  box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.18);
}
.rs-status-dot[data-tone="muted"] {
  background: var(--rs-ink-3);
}

@keyframes rs-toast-slide-in {
  0% {
    opacity: 0;
    transform: translate3d(18px, 6px, 0) scale(0.98);
  }
  100% {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}

.rs-toast-floating,
.rs-floating-toast {
  animation: rs-toast-slide-in 180ms cubic-bezier(0.16, 1, 0.3, 1);
}
`

export function ensureRsThemeStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ELEMENT_ID)) return
  const styleEl = document.createElement('style')
  styleEl.id = STYLE_ELEMENT_ID
  styleEl.setAttribute('data-plugin', 'dsh-readingspace')
  styleEl.setAttribute('data-plugin-css', 'dsh-readingspace/theme.css')
  styleEl.textContent = DESIGN_SYSTEM_CSS
  document.head.appendChild(styleEl)
}

// Inject synchronously when the client factory materializes so frame-0 paint has full CSS variables.
ensureRsThemeStyles()

function detectHostDarkScheme(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false
  const root = document.documentElement
  const body = document.body
  for (const el of [root, body]) {
    if (!el) continue
    if (el.classList.contains('dark') || el.classList.contains('theme-dark')) return true
    if (el.classList.contains('light') || el.classList.contains('theme-light')) return false
    const dt = (el.getAttribute('data-theme') || el.getAttribute('data-color-mode') || '').toLowerCase()
    if (dt.includes('dark')) return true
    if (dt.includes('light')) return false
  }
  try {
    const bg = window.getComputedStyle(body || root).backgroundColor
    const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)
    if (m) {
      const r = Number(m[1])
      const g = Number(m[2])
      const b = Number(m[3])
      // Ignore pure transparent `rgba(0, 0, 0, 0)`
      if (!(r === 0 && g === 0 && b === 0 && bg.includes('0)'))) {
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        return lum < 128
      }
    }
  } catch {
    /* ignore */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function useResolvedColorScheme(colorMode: RsColorMode): 'light' | 'dark' {
  const [hostDark, setHostDark] = useState<boolean>(() => detectHostDarkScheme())

  useEffect(() => {
    ensureRsThemeStyles()
    if (colorMode !== 'auto' || typeof window === 'undefined' || typeof document === 'undefined') {
      return
    }
    const update = () => setHostDark(detectHostDarkScheme())
    update()

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    mq?.addEventListener?.('change', update)

    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'],
    })
    if (document.body) {
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'],
      })
    }

    return () => {
      mq?.removeEventListener?.('change', update)
      observer.disconnect()
    }
  }, [colorMode])

  if (colorMode === 'light') return 'light'
  if (colorMode === 'dark') return 'dark'
  return hostDark ? 'dark' : 'light'
}

const inFlightPdfCoverExtractions = new Map<string, Promise<string | null>>()
const extractedPdfCoverMemCache = new Map<string, string>()

async function extractAndCachePdfCoverOnce(archiveId: string): Promise<string | null> {
  if (extractedPdfCoverMemCache.has(archiveId)) {
    return extractedPdfCoverMemCache.get(archiveId) || null
  }
  const existing = inFlightPdfCoverExtractions.get(archiveId)
  if (existing) return existing

  const task = (async () => {
    try {
      const pdfjs = await loadPdfJsRuntime()
      const fileUrl = resolveRawFileUrl(archiveId)
      const res = await fetch(fileUrl)
      if (!res.ok) return null
      const buf = await res.arrayBuffer()
      const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise
      const page1 = await doc.getPage(1)
      const baseVp = page1.getViewport({ scale: 1 })
      const targetWidth = 240
      const scale = Math.max(0.25, Math.min(1.2, targetWidth / Math.max(1, baseVp.width)))
      const vp = page1.getViewport({ scale })

      const canvas = document.createElement('canvas')
      canvas.width = Math.round(vp.width)
      canvas.height = Math.round(vp.height)
      const ctx2d = canvas.getContext('2d')
      if (!ctx2d) return null
      ctx2d.fillStyle = '#FFFFFF'
      ctx2d.fillRect(0, 0, canvas.width, canvas.height)
      await page1.render({ canvasContext: ctx2d, viewport: vp }).promise
      const dataUrl = canvas.toDataURL('image/jpeg', 0.84)
      extractedPdfCoverMemCache.set(archiveId, dataUrl)
      await rsApi.saveArchiveCover(archiveId, dataUrl).catch(() => {})
      return dataUrl
    } catch {
      return null
    } finally {
      inFlightPdfCoverExtractions.delete(archiveId)
    }
  })()

  inFlightPdfCoverExtractions.set(archiveId, task)
  return task
}

/**
 * Refined 3:4 book cover miniature:
 * - Displays real extracted book cover for EPUB & PDF when available!
 * - Automatically extracts & caches Page 1 thumbnail for PDFs without cached cover!
 * - Gracefully falls back to active theme's typographic cover (`--rs-cover-0..4`).
 */
export function BookCoverThumb({
  title,
  archive,
  seedIndex = 0,
  size = 'sm',
  onClick,
}: {
  title: string
  archive?: ArchiveItem
  seedIndex?: number
  size?: 'sm' | 'md'
  onClick?: () => void
}) {
  const hash = Array.from(title || 'R').reduce((acc, ch) => acc + ch.charCodeAt(0), seedIndex)
  const slot = Math.abs(hash) % 5
  const dims = size === 'md' ? { width: 52, height: 70, fontSize: 16 } : { width: 38, height: 52, fontSize: 13 }
  const initial = (title || '书').replace(/^[《「【\s]+/, '').slice(0, 1) || '书'

  const [imgFailed, setImgFailed] = useState(false)
  const [pdfGeneratedUrl, setPdfGeneratedUrl] = useState<string | null>(() =>
    archive?.id ? extractedPdfCoverMemCache.get(archive.id) ?? null : null,
  )

  useEffect(() => {
    setImgFailed(false)
    if (!archive) {
      setPdfGeneratedUrl(null)
      return
    }
    if (extractedPdfCoverMemCache.has(archive.id)) {
      setPdfGeneratedUrl(extractedPdfCoverMemCache.get(archive.id) || null)
      return
    }
    if (archive.itemType === 'pdf' && !archive.coverImage) {
      let cancelled = false
      void extractAndCachePdfCoverOnce(archive.id).then((url) => {
        if (!cancelled && url) setPdfGeneratedUrl(url)
      })
      return () => {
        cancelled = true
      }
    }
    return undefined
  }, [archive?.id, archive?.itemType, archive?.coverImage])

  const coverSrc =
    !imgFailed && archive
      ? pdfGeneratedUrl ||
        (archive.coverImage || archive.itemType === 'epub'
          ? resolveArchiveCoverUrl(archive.id, archive.updatedAt)
          : null)
      : null

  return (
    <div
      onClick={onClick}
      style={{
        width: dims.width,
        height: dims.height,
        borderRadius: '3px 6px 6px 3px',
        background: `var(--rs-cover-${slot})`,
        color: 'rgba(255, 255, 255, 0.92)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'var(--rs-font-display)',
        fontWeight: 600,
        fontSize: dims.fontSize,
        flexShrink: 0,
        cursor: onClick ? 'pointer' : 'default',
        position: 'relative',
        overflow: 'hidden',
        boxShadow:
          'inset 3px 0 0 rgba(255,255,255,0.14), inset 4px 0 3px rgba(0,0,0,0.22), 0 2px 5px rgba(0,0,0,0.12)',
        border: '1px solid rgba(0,0,0,0.14)',
        userSelect: 'none',
      }}
    >
      {coverSrc ? (
        <>
          <img
            src={coverSrc}
            alt={title}
            onError={() => setImgFailed(true)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              boxShadow: 'inset 3px 0 0 rgba(255,255,255,0.18), inset 5px 0 4px rgba(0,0,0,0.20)',
            }}
          />
        </>
      ) : (
        <span>{initial}</span>
      )}
    </div>
  )
}
