import { useEffect, useState, type ReactNode } from 'react'
import type { ArchiveItem, HeatmapPaletteId, RsColorMode, RsSkinId, RsThemeId } from '../core/types.ts'
import { getResolvedLocale, translate, translateDynamic, type MessageKey } from '../i18n/index.ts'
import { resolveArchiveCoverUrl, resolveRawFileUrl, rsApi } from './api.ts'
import { RsIcon, SpaceIcon, type RsIconName } from './icons.tsx'
import { loadPdfJsRuntime } from './reader/PdfReaderEngine.tsx'
import type { ReadingSpaceUiStore } from './state.ts'

export interface RsSkinMeta {
  id: RsSkinId
  nameKey: MessageKey
  enNameKey: MessageKey
  taglineKey: MessageKey
  readonly name: string
  readonly enName: string
  readonly tagline: string
  defaultTheme: RsThemeId
}

function makeSkinMeta(
  id: RsSkinId,
  nameKey: MessageKey,
  enNameKey: MessageKey,
  taglineKey: MessageKey,
  defaultTheme: RsThemeId,
): RsSkinMeta {
  return {
    id,
    nameKey,
    enNameKey,
    taglineKey,
    get name() {
      return translateDynamic(getResolvedLocale(), nameKey)
    },
    get enName() {
      return translateDynamic(getResolvedLocale(), enNameKey)
    },
    get tagline() {
      return translateDynamic(getResolvedLocale(), taglineKey)
    },
    defaultTheme,
  }
}

export const RS_SKIN_DEFINITIONS: readonly RsSkinMeta[] = [
  makeSkinMeta(
    'classic',
    'workbench.skins.classicName',
    'workbench.skins.classicSub',
    'workbench.skins.classicTagline',
    'editorial-ink',
  ),
  makeSkinMeta(
    'nebula',
    'workbench.skins.nebulaName',
    'workbench.skins.nebulaSub',
    'workbench.skins.nebulaTagline',
    'emerald-mint',
  ),
  makeSkinMeta(
    'feather',
    'workbench.skins.featherName',
    'workbench.skins.featherSub',
    'workbench.skins.featherTagline',
    'yunmoor-blue',
  ),
] as const

export interface RsThemeMeta {
  id: RsThemeId
  nameKey: MessageKey
  taglineKey: MessageKey
  readonly name: string
  enName: string
  readonly tagline: string
  preview: {
    canvas: string
    surface: string
    primary: string
    accent: string
    darkCanvas: string
  }
}

function makeThemeMeta(
  id: RsThemeId,
  nameKey: MessageKey,
  enName: string,
  taglineKey: MessageKey,
  preview: RsThemeMeta['preview'],
): RsThemeMeta {
  return {
    id,
    nameKey,
    taglineKey,
    get name() {
      return translateDynamic(getResolvedLocale(), nameKey)
    },
    enName,
    get tagline() {
      return translateDynamic(getResolvedLocale(), taglineKey)
    },
    preview,
  }
}

export const RS_THEME_DEFINITIONS: readonly RsThemeMeta[] = [
  makeThemeMeta('editorial-ink', 'workbench.themes.editorialInkName', 'Editorial Ink', 'workbench.themes.editorialInkTagline', {
    canvas: '#F7F6F2',
    surface: '#FFFFFF',
    primary: '#1C1917',
    accent: '#2D6A4F',
    darkCanvas: '#141413',
  }),
  makeThemeMeta('linear-slate', 'workbench.themes.linearSlateName', 'Linear Slate', 'workbench.themes.linearSlateTagline', {
    canvas: '#FAFAFA',
    surface: '#FFFFFF',
    primary: '#18181B',
    accent: '#2563EB',
    darkCanvas: '#09090B',
  }),
  makeThemeMeta('warm-craft', 'workbench.themes.warmCraftName', 'Warm Craft', 'workbench.themes.warmCraftTagline', {
    canvas: '#F3F4F7',
    surface: '#FFFFFF',
    primary: '#0066CC',
    accent: '#0A84FF',
    darkCanvas: '#161618',
  }),
  makeThemeMeta('violet-ink', 'workbench.themes.violetInkName', 'Violet Ink', 'workbench.themes.violetInkTagline', {
    canvas: '#F7F6FA',
    surface: '#FFFFFF',
    primary: '#5B3FBF',
    accent: '#6D52CC',
    darkCanvas: '#131118',
  }),
  makeThemeMeta('emerald-mint', 'workbench.themes.emeraldMintName', 'Mint Emerald', 'workbench.themes.emeraldMintTagline', {
    canvas: '#FAFCFB',
    surface: '#FFFFFF',
    primary: '#2FB67E',
    accent: '#14B8A6',
    darkCanvas: '#16181A',
  }),
  makeThemeMeta('yunmoor-blue', 'workbench.themes.yunmoorBlueName', 'Yunmoor Ice', 'workbench.themes.yunmoorBlueTagline', {
    canvas: '#F6F9FE',
    surface: '#FFFFFF',
    primary: '#4361EE',
    accent: '#3B82F6',
    darkCanvas: '#101522',
  }),
  makeThemeMeta('amber-gilt', 'workbench.themes.amberGiltName', 'Amber Gilt', 'workbench.themes.amberGiltTagline', {
    canvas: '#FCF9F2',
    surface: '#FFFFFF',
    primary: '#B4691E',
    accent: '#D97706',
    darkCanvas: '#171410',
  }),
] as const

export interface HeatmapPaletteMeta {
  id: HeatmapPaletteId
  nameKey: MessageKey
  readonly name: string
  swatch: string
  light: readonly [string, string, string, string, string]
  dark: readonly [string, string, string, string, string]
}

function makeHeatmapMeta(
  id: HeatmapPaletteId,
  nameKey: MessageKey,
  swatch: string,
  light: readonly [string, string, string, string, string],
  dark: readonly [string, string, string, string, string],
): HeatmapPaletteMeta {
  return {
    id,
    nameKey,
    get name() {
      return translateDynamic(getResolvedLocale(), nameKey)
    },
    swatch,
    light,
    dark,
  }
}

export const HEATMAP_PALETTE_DEFINITIONS: readonly HeatmapPaletteMeta[] = [
  makeHeatmapMeta(
    'forest',
    'workbench.heatmaps.forest',
    '#2FB67E',
    ['#EBEDF0', '#C6EBD7', '#7ED6A8', '#38B87C', '#1D8356'],
    ['#22262A', '#153A2B', '#1E5E43', '#299466', '#4ADE80'],
  ),
  makeHeatmapMeta(
    'ocean',
    'workbench.heatmaps.ocean',
    '#2563EB',
    ['#ECEFF4', '#BFDBFE', '#7EB6FF', '#3B82F6', '#1D4ED8'],
    ['#22252D', '#172E54', '#1E468A', '#2563EB', '#60A5FA'],
  ),
  makeHeatmapMeta(
    'amber',
    'workbench.heatmaps.amber',
    '#D97706',
    ['#F1EDE6', '#FDE68A', '#FBBF24', '#EA580C', '#B45309'],
    ['#26221D', '#452C12', '#784416', '#C26A1B', '#FBBF24'],
  ),
  makeHeatmapMeta(
    'twilight',
    'workbench.heatmaps.twilight',
    '#7C3AED',
    ['#EEEBF5', '#DDD6FE', '#B794F4', '#8B5CF6', '#5B21B6'],
    ['#24202E', '#352759', '#52388F', '#7C5CE6', '#A78BFA'],
  ),
  makeHeatmapMeta(
    'coral',
    'workbench.heatmaps.coral',
    '#E11D48',
    ['#F2ECEE', '#FECDD3', '#FDA4AF', '#F43F5E', '#BE123C'],
    ['#282024', '#4C1D2B', '#7F233D', '#E11D48', '#FB7185'],
  ),
  makeHeatmapMeta(
    'theme',
    'workbench.heatmaps.theme',
    'var(--rs-accent)',
    ['var(--rs-heat-0)', 'var(--rs-heat-1)', 'var(--rs-heat-2)', 'var(--rs-heat-3)', 'var(--rs-heat-4)'],
    ['var(--rs-heat-0)', 'var(--rs-heat-1)', 'var(--rs-heat-2)', 'var(--rs-heat-3)', 'var(--rs-heat-4)'],
  ),
] as const

const LEGACY_STYLE_ELEMENT_IDS = ['rs-dsh-design-system-v2', 'rs-dsh-design-system-v3']
const STYLE_ELEMENT_ID = 'rs-dsh-design-system-v4'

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

/* ── 1. Editorial Ink ── */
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

/* ── 2. Linear Slate ── */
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

/* ── 3. Warm Craft ── */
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

/* ── 4. Violet Ink ── */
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

/* ── 5. Mint Emerald ── */
.rs-root[data-rs-theme="emerald-mint"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-sans);
  --rs-font-reading: var(--rs-font-sans);
  --rs-radius-card: 14px;
  --rs-radius-ctrl: 9px;
  --rs-radius-sm: 6px;
  --rs-letter-tight: -0.015em;

  --rs-canvas: #FAFCFB;
  --rs-sidebar: #F3F7F5;
  --rs-header-bg: rgba(250, 252, 251, 0.88);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #F1F6F4;
  --rs-surface-hover: #E6F0EC;
  --rs-input-bg: #FFFFFF;
  --rs-border: #E2ECE8;
  --rs-border-strong: #CBE0D8;
  --rs-ink-1: #111C18;
  --rs-ink-2: #4A5D55;
  --rs-ink-3: #82968E;
  --rs-primary-bg: #2FB67E;
  --rs-primary-hover: #259E6B;
  --rs-primary-fg: #FFFFFF;
  --rs-accent: #259E6B;
  --rs-accent-soft: rgba(47, 182, 126, 0.11);
  --rs-accent-border: rgba(47, 182, 126, 0.32);
  --rs-shadow-card: 0 1px 2px rgba(15, 23, 42, 0.025), 0 10px 28px rgba(15, 23, 42, 0.038);
  --rs-shadow-pop: 0 18px 42px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.04);
  --rs-dot-grid: rgba(47, 182, 126, 0.14);
  --rs-heat-0: #EBF2EF;
  --rs-heat-1: #C2EBD7;
  --rs-heat-2: #7ED6A8;
  --rs-heat-3: #38B87C;
  --rs-heat-4: #1E8758;
  --rs-cover-0: #1F6E58;
  --rs-cover-1: #236477;
  --rs-cover-2: #4D6B53;
  --rs-cover-3: #355269;
  --rs-cover-4: #5C5346;
}

.rs-root[data-rs-theme="emerald-mint"][data-rs-scheme="dark"] {
  --rs-canvas: #16181A;
  --rs-sidebar: #131517;
  --rs-header-bg: rgba(22, 24, 26, 0.88);
  --rs-surface: #1E2124;
  --rs-surface-subtle: #262A2E;
  --rs-surface-hover: #2E3438;
  --rs-input-bg: #181B1D;
  --rs-border: rgba(255, 255, 255, 0.085);
  --rs-border-strong: rgba(255, 255, 255, 0.15);
  --rs-ink-1: #F1F5F3;
  --rs-ink-2: #9CA9A3;
  --rs-ink-3: #6C7A74;
  --rs-primary-bg: #34C78A;
  --rs-primary-hover: #47D499;
  --rs-primary-fg: #0D1F17;
  --rs-accent: #34C78A;
  --rs-accent-soft: rgba(52, 199, 138, 0.14);
  --rs-accent-border: rgba(52, 199, 138, 0.32);
  --rs-shadow-card: 0 6px 22px rgba(0, 0, 0, 0.24);
  --rs-shadow-pop: 0 18px 44px rgba(0, 0, 0, 0.52);
  --rs-dot-grid: rgba(52, 199, 138, 0.12);
  --rs-heat-0: #262A2E;
  --rs-heat-1: #163D2E;
  --rs-heat-2: #1E6347;
  --rs-heat-3: #28996A;
  --rs-heat-4: #34C78A;
  --rs-cover-0: #247862;
  --rs-cover-1: #296E82;
  --rs-cover-2: #4E6E54;
  --rs-cover-3: #3C5C75;
  --rs-cover-4: #665B4D;
}

/* ── 6. Yunmoor Ice ── */
.rs-root[data-rs-theme="yunmoor-blue"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-sans);
  --rs-font-reading: var(--rs-font-sans);
  --rs-radius-card: 13px;
  --rs-radius-ctrl: 8px;
  --rs-radius-sm: 5px;
  --rs-letter-tight: -0.015em;

  --rs-canvas: #F6F9FE;
  --rs-sidebar: #EEF3FB;
  --rs-header-bg: rgba(246, 249, 254, 0.86);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #EFF4FC;
  --rs-surface-hover: #E4ECF9;
  --rs-input-bg: #FFFFFF;
  --rs-border: rgba(51, 78, 138, 0.10);
  --rs-border-strong: rgba(51, 78, 138, 0.18);
  --rs-ink-1: #111827;
  --rs-ink-2: #4B5874;
  --rs-ink-3: #8492AF;
  --rs-primary-bg: #111827;
  --rs-primary-hover: #1E293B;
  --rs-primary-fg: #F8FAFC;
  --rs-accent: #4361EE;
  --rs-accent-soft: rgba(67, 97, 238, 0.10);
  --rs-accent-border: rgba(67, 97, 238, 0.28);
  --rs-shadow-card: 0 2px 12px rgba(37, 62, 118, 0.045);
  --rs-shadow-pop: 0 18px 42px rgba(17, 24, 39, 0.13);
  --rs-dot-grid: rgba(67, 97, 238, 0.12);
  --rs-heat-0: #E8EEF8;
  --rs-heat-1: #C7D7FE;
  --rs-heat-2: #93B4FD;
  --rs-heat-3: #5B82F6;
  --rs-heat-4: #3653DC;
  --rs-cover-0: #2A3F7A;
  --rs-cover-1: #2C5E7A;
  --rs-cover-2: #48427A;
  --rs-cover-3: #334E68;
  --rs-cover-4: #525B70;
}

.rs-root[data-rs-theme="yunmoor-blue"][data-rs-scheme="dark"] {
  --rs-canvas: #0E121B;
  --rs-sidebar: #0B0E16;
  --rs-header-bg: rgba(14, 18, 27, 0.86);
  --rs-surface: #161C2A;
  --rs-surface-subtle: #1E2638;
  --rs-surface-hover: #273147;
  --rs-input-bg: #121723;
  --rs-border: rgba(178, 199, 255, 0.10);
  --rs-border-strong: rgba(178, 199, 255, 0.18);
  --rs-ink-1: #F1F5FF;
  --rs-ink-2: #9AA8C7;
  --rs-ink-3: #687696;
  --rs-primary-bg: #F1F5FF;
  --rs-primary-hover: #FFFFFF;
  --rs-primary-fg: #0E121B;
  --rs-accent: #7B9BFF;
  --rs-accent-soft: rgba(123, 155, 255, 0.15);
  --rs-accent-border: rgba(123, 155, 255, 0.30);
  --rs-shadow-card: 0 6px 20px rgba(0, 0, 0, 0.28);
  --rs-shadow-pop: 0 18px 44px rgba(0, 0, 0, 0.56);
  --rs-dot-grid: rgba(123, 155, 255, 0.11);
  --rs-heat-0: #1E2638;
  --rs-heat-1: #203463;
  --rs-heat-2: #2C4C94;
  --rs-heat-3: #4670D6;
  --rs-heat-4: #7B9BFF;
  --rs-cover-0: #334D94;
  --rs-cover-1: #2F6887;
  --rs-cover-2: #544D8F;
  --rs-cover-3: #3C5B78;
  --rs-cover-4: #5B657D;
}

/* ── 7. Amber Gilt ── */
.rs-root[data-rs-theme="amber-gilt"] {
  --rs-font-ui: var(--rs-font-sans);
  --rs-font-display: var(--rs-font-serif);
  --rs-font-reading: var(--rs-font-serif);
  --rs-radius-card: 12px;
  --rs-radius-ctrl: 8px;
  --rs-radius-sm: 5px;
  --rs-letter-tight: -0.01em;

  --rs-canvas: #FCF9F2;
  --rs-sidebar: #F6F0E4;
  --rs-header-bg: rgba(252, 249, 242, 0.88);
  --rs-surface: #FFFFFF;
  --rs-surface-subtle: #F8F2E7;
  --rs-surface-hover: #EFE6D5;
  --rs-input-bg: #FFFFFF;
  --rs-border: rgba(120, 82, 30, 0.11);
  --rs-border-strong: rgba(120, 82, 30, 0.20);
  --rs-ink-1: #241C11;
  --rs-ink-2: #695842;
  --rs-ink-3: #9C896E;
  --rs-primary-bg: #8C5319;
  --rs-primary-hover: #734212;
  --rs-primary-fg: #FFFDF9;
  --rs-accent: #B4691E;
  --rs-accent-soft: rgba(180, 105, 30, 0.11);
  --rs-accent-border: rgba(180, 105, 30, 0.28);
  --rs-shadow-card: 0 2px 10px rgba(120, 82, 30, 0.05);
  --rs-shadow-pop: 0 18px 40px rgba(68, 46, 16, 0.14);
  --rs-dot-grid: rgba(180, 105, 30, 0.13);
  --rs-heat-0: #F2EBD9;
  --rs-heat-1: #F7DDA4;
  --rs-heat-2: #EBB85B;
  --rs-heat-3: #CE8726;
  --rs-heat-4: #965714;
  --rs-cover-0: #7A4E25;
  --rs-cover-1: #5E503F;
  --rs-cover-2: #3F5E54;
  --rs-cover-3: #6B423E;
  --rs-cover-4: #4F5669;
}

.rs-root[data-rs-theme="amber-gilt"][data-rs-scheme="dark"] {
  --rs-canvas: #16130F;
  --rs-sidebar: #120F0C;
  --rs-header-bg: rgba(22, 19, 15, 0.88);
  --rs-surface: #211C16;
  --rs-surface-subtle: #2B241C;
  --rs-surface-hover: #362D23;
  --rs-input-bg: #1B1712;
  --rs-border: rgba(240, 207, 143, 0.10);
  --rs-border-strong: rgba(240, 207, 143, 0.19);
  --rs-ink-1: #F7EFE2;
  --rs-ink-2: #B8A78F;
  --rs-ink-3: #80715D;
  --rs-primary-bg: #E5B168;
  --rs-primary-hover: #F0C281;
  --rs-primary-fg: #1F170D;
  --rs-accent: #E8AE5C;
  --rs-accent-soft: rgba(232, 174, 92, 0.15);
  --rs-accent-border: rgba(232, 174, 92, 0.30);
  --rs-shadow-card: 0 6px 20px rgba(0, 0, 0, 0.30);
  --rs-shadow-pop: 0 18px 44px rgba(0, 0, 0, 0.54);
  --rs-dot-grid: rgba(232, 174, 92, 0.11);
  --rs-heat-0: #2B241C;
  --rs-heat-1: #4A371E;
  --rs-heat-2: #755324;
  --rs-heat-3: #B37D32;
  --rs-heat-4: #E8AE5C;
  --rs-cover-0: #87582C;
  --rs-cover-1: #695A47;
  --rs-cover-2: #46695E;
  --rs-cover-3: #784A46;
  --rs-cover-4: #586075;
}

/* ── Shared Surface, Typography & Interactive Classes ── */
.rs-card {
  background: var(--rs-surface);
  border: 1px solid var(--rs-border);
  border-radius: var(--rs-radius-card);
  box-shadow: var(--rs-shadow-card);
  padding: 15px 17px;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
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
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  height: var(--rs-button-height, 30px);
  max-width: 100%;
  padding: 0 12px;
  border-radius: var(--rs-radius-ctrl);
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 130ms ease, border-color 130ms ease, color 130ms ease, transform 100ms ease, opacity 120ms ease;
  user-select: none;
}
.rs-controls-compact { --rs-button-height: 26px; --rs-button-icon: 12px; }
.rs-btn > [data-rs-icon] { font-size: var(--rs-button-icon, 13px) !important; }
.rs-btn > [data-rs-icon] > :is(svg, img) {
  width: var(--rs-button-icon, 13px);
  height: var(--rs-button-icon, 13px);
}
.rs-chat-prompt-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-height: min(40vh, 260px);
  overflow: auto;
}
.rs-chat-prompt-choices > .rs-btn > span:not([data-rs-icon]) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rs-chat-operation-menu {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 14px 16px;
  margin: 12px 0 8px;
  overflow-wrap: anywhere;
}
.rs-chat-operation-menu :is(h3, h4) { margin: 0; font-size: 14px; }
.rs-chat-card-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.rs-chat-card-heading h3 { display: flex; align-items: center; gap: 6px; min-width: 0; }
.rs-chat-card-body:not([hidden]) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.rs-chat-catalog-footer, .rs-chat-catalog-groups { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.rs-chat-catalog-footer { justify-content: flex-end; }
.rs-chat-catalog-results { padding: 10px; background: var(--rs-surface-subtle); border-radius: var(--rs-radius-ctrl); }
.rs-chat-catalog-groups > .rs-btn > span:not([data-rs-icon]) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rs-chat-field { display: grid; min-width: 0; gap: 4px; }
.rs-chat-form-fields { border: 0; padding: 0; margin: 0; }
.rs-chat-field > .rs-input { box-sizing: border-box; min-width: 0; width: 100%; }
.rs-chat-search-hit { display: grid; gap: 6px; min-width: 0; padding: 8px 10px; background: var(--rs-surface-subtle); border-radius: var(--rs-radius-ctrl); }
.rs-chat-result-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.rs-chat-library-overview { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(120px, 100%), 1fr)); gap: 8px; margin: 0; }
.rs-chat-library-overview > div { padding: 8px 10px; background: var(--rs-surface-subtle); border-radius: var(--rs-radius-ctrl); }
.rs-chat-library-overview dd { margin: 0; font-weight: 600; }
.rs-chat-integration-settings { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.rs-chat-integration-settings h3 { margin: 0 0 4px; font-size: 14px; }
.rs-chat-integration-switch {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 8px 10px;
  border-radius: var(--rs-radius-ctrl);
  background: var(--rs-surface-subtle);
  cursor: pointer;
}
.rs-chat-integration-switch strong { font-size: 13px; }
.rs-chat-integration-switch > span > span { display: block; color: var(--rs-ink-3); font-size: 12px; }
.rs-chat-integration-switch input {
  appearance: none;
  display: grid;
  place-items: center start;
  box-sizing: border-box;
  width: 36px;
  height: 20px;
  margin: 0;
  padding: 2px;
  border: 1px solid var(--rs-border-strong);
  border-radius: 12px;
  background: var(--rs-surface);
  cursor: pointer;
}
.rs-chat-integration-switch input::before { content: ''; width: 14px; height: 14px; border-radius: 50%; background: var(--rs-ink-3); }
.rs-chat-integration-switch input:checked { background: var(--rs-accent); border-color: var(--rs-accent); }
.rs-chat-integration-switch input:checked::before { justify-self: end; background: var(--rs-surface); }
.rs-chat-integration-switch input:focus-visible { outline: 2px solid var(--rs-accent); outline-offset: 3px; }
.rs-chat-integration-switch input:disabled { opacity: .55; cursor: default; }
.rs-chat-operation-content { padding-top: 10px; border-top: 1px solid var(--rs-border); }
.rs-chat-lookup { display: grid; gap: 8px; min-width: 0; }
.rs-chat-lookup-search { display: flex; flex-wrap: wrap; gap: 8px; }
.rs-chat-lookup-search > input { flex: 1 1 170px; min-width: 0; }
.rs-chat-lookup-list { display: grid; gap: 6px; max-height: min(48vh, 360px); overflow: auto; }
.rs-chat-lookup-row, .rs-chat-guide-entry {
  padding: 8px 10px;
  min-width: 0;
  border-radius: var(--rs-radius-ctrl);
  background: var(--rs-surface-subtle);
}
.rs-chat-lookup-row { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; align-items: center; }
.rs-chat-result-meta { color: var(--rs-ink-3); font-size: 12px; }
.rs-chat-guide-entry img { max-width: 100%; height: auto; }
.rs-chat-guide-entry a { color: var(--rs-accent); }
.rs-archive-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.rs-archive-actions > .rs-btn { flex: 1 0 56px; padding-inline: 5px; }
.rs-archive-actions > .rs-btn-ghost { border-color: var(--rs-border); }
.rs-archive-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
  gap: 14px;
}
.rs-archive-classic-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(272px, 100%), 1fr));
  gap: 14px;
}
.rs-archive-card { min-width: 0; box-sizing: border-box; overflow-wrap: anywhere; position: relative; }
.rs-archive-card-caption {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.rs-archive-card-tags { display: grid; gap: 4px; margin-top: 7px; min-width: 0; }
.rs-classic-thermo-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  padding: 2px 4px;
  flex-shrink: 0;
}
.rs-classic-thermo-track {
  width: 12px;
  flex: 1;
  min-height: 78px;
  border-radius: 99px;
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border);
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: flex-end;
}
.rs-classic-thermo-fill {
  width: 100%;
  border-radius: 99px;
  background: linear-gradient(180deg, var(--rs-accent) 0%, color-mix(in srgb, var(--rs-accent) 72%, #10b981) 100%);
  transition: height 220ms ease;
}
.rs-archive-list-wrap {
  container-type: inline-size;
  width: 100%;
  min-width: 0;
  border: 1px solid var(--rs-border);
  border-radius: var(--rs-radius-card);
  background: var(--rs-surface);
}
.rs-archive-list-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 12.5px;
}
.rs-archive-list-table th {
  position: sticky;
  top: 0;
  z-index: 2;
  text-align: left;
  font-weight: 600;
  font-size: 11.5px;
  color: var(--rs-ink-3);
  background: var(--rs-surface-subtle);
  border-bottom: 1px solid var(--rs-border);
  padding: 8px 10px;
  white-space: nowrap;
}
.rs-archive-list-table td {
  padding: 7px 9px;
  border-bottom: 1px solid var(--rs-border);
  vertical-align: middle;
  overflow-wrap: anywhere;
}
.rs-archive-list-table th[data-col='status'] { width: 12%; }
.rs-archive-list-table th[data-col='progress'] { width: 12%; }
.rs-archive-list-table th[data-col='notes'] { width: 14%; }
.rs-archive-list-table th[data-col='freshness'] { width: 13%; }
.rs-archive-list-table th[data-col='actions'] { width: 20%; }
.rs-archive-list-table td[data-col='title'] { min-width: 0; }
.rs-archive-list-table tbody tr:last-child td {
  border-bottom: none;
}
.rs-archive-list-table tbody tr:hover {
  background: color-mix(in srgb, var(--rs-surface-subtle) 65%, transparent);
}
@container (max-width: 860px) {
  .rs-archive-list-table, .rs-archive-list-table tbody { display: block; }
  .rs-archive-list-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .rs-archive-list-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 6px;
    border-bottom: 1px solid var(--rs-border);
    padding: 6px 8px;
  }
  .rs-archive-list-row td { display: block; border: 0; padding: 3px 0; min-width: 0; }
  .rs-archive-list-row [data-col='select'] { grid-column: 1 / -1; }
  .rs-archive-list-row [data-col='title'] { grid-column: 1 / 4; }
  .rs-archive-list-row [data-col='status'] { justify-self: end; }
  .rs-archive-list-row [data-col='actions'] { justify-self: end; }
  .rs-archive-list-drawer, .rs-archive-list-drawer td { display: block; }
}
@container (max-width: 480px) {
  .rs-archive-list-row [data-col='actions'] { grid-column: 1 / -1; }
}
.rs-page-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--rs-border);
  min-width: 0;
}
.rs-subpanel-header {
  --rs-ctrl-h: 28px;
  --rs-button-height: 28px;
  --rs-button-icon: 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--rs-border);
  min-width: 0;
}
.rs-toolbar-compact {
  --rs-ctrl-h: 28px;
  --rs-button-height: 28px;
  --rs-button-icon: 12px;
}
.rs-toolbar-row,
.rs-archive-controls {
  --rs-button-height: var(--rs-ctrl-h, 30px);
  display: flex;
  align-items: center;
  gap: 6px 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.rs-toolbar-row :is(input.rs-input, select.rs-input),
.rs-archive-controls :is(input.rs-input, select.rs-input) {
  box-sizing: border-box;
  height: var(--rs-ctrl-h, 30px);
  padding: 0 10px;
  font-size: 12.5px;
  line-height: 1;
  max-width: 100%;
  min-width: 0;
}
.rs-toolbar-row select.rs-input,
.rs-archive-controls select.rs-input {
  padding-right: 24px;
}
.rs-toolbar-row .rs-segmented,
.rs-archive-controls .rs-segmented {
  box-sizing: border-box;
  min-height: var(--rs-ctrl-h, 30px);
  padding: 2px;
}
.rs-toolbar-row .rs-segmented-item,
.rs-archive-controls .rs-segmented-item {
  box-sizing: border-box;
  height: calc(var(--rs-ctrl-h, 30px) - 6px);
  padding: 0 9px;
  font-size: 12px;
  line-height: 1;
}
.rs-advanced-filters { max-width: 100%; }
.rs-advanced-filters[open] { width: 100%; }
.rs-advanced-filters[open] > :not(summary) {
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: var(--rs-radius-ctrl);
  background: var(--rs-surface);
  border: 1px solid var(--rs-border);
}
.rs-advanced-filters > summary, .rs-highlight-more > summary { list-style: none; cursor: pointer; }
.rs-advanced-filters > summary::-webkit-details-marker, .rs-highlight-more > summary::-webkit-details-marker { display: none; }
.rs-highlight-items {
  display: grid;
  align-items: start;
  grid-template-columns: repeat(auto-fill, minmax(min(310px, 100%), 1fr));
  gap: 12px;
}
.rs-highlight-items[data-view='list'] { grid-template-columns: minmax(0, 1fr); gap: 7px; }
.rs-highlight-items[data-view='masonry'] {
  display: block;
  column-width: 300px;
  column-gap: 12px;
}
.rs-highlight-items[data-view='masonry'] > .rs-highlight-item {
  break-inside: avoid;
  -webkit-column-break-inside: avoid;
  margin-bottom: 12px;
  width: 100%;
  box-sizing: border-box;
}
.rs-highlight-item { container-type: inline-size; min-width: 0; overflow-wrap: anywhere; position: relative; }
.rs-card:has(.rs-highlight-more[open]),
[data-rs-card-shell='true']:has(.rs-highlight-more[open]) {
  position: relative;
  z-index: 25;
}
.rs-highlight-item[data-view='list'] { border-inline-start-width: 3px; padding: 9px 11px; }
.rs-highlight-origin { flex: 1 0 100%; text-decoration: underline dotted; text-underline-offset: 3px; }
.rs-highlight-quote { margin-block: 3px 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.rs-highlight-quote[data-collapsed='true'] { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.rs-highlight-image {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  text-align: start;
}
.rs-highlight-image-label {
  position: absolute;
  inset-block-end: 3px;
  inset-inline-end: 3px;
  border-radius: 4px;
  background: var(--rs-surface);
  color: var(--rs-ink-2);
  padding: 2px 5px;
  font-size: 10px;
}
.rs-highlight-item[data-view='list'] .rs-highlight-image { width: 66px; }
.rs-highlight-item[data-view='list'] .rs-highlight-image img { height: 44px; }
.rs-highlight-item[data-view='list'] .rs-highlight-image-label { display: none; }
.rs-highlight-item[data-view='list'] .rs-highlight-quote[data-collapsed='true'] { -webkit-line-clamp: 2; }
.rs-highlight-actions,
.rs-card-footer {
  --rs-button-height: 25px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding-block-start: 6px;
  margin-block-start: auto;
  border-top: 1px solid var(--rs-border);
  min-width: 0;
  flex-wrap: wrap;
}
.rs-highlight-actions > .rs-btn-ghost,
.rs-highlight-direct-actions > .rs-btn-ghost,
.rs-card-footer > .rs-btn-ghost,
.rs-card-footer-right > .rs-btn-ghost,
.rs-highlight-more > summary.rs-btn-ghost {
  height: 25px;
  padding: 0 6px;
  font-size: 11.5px;
}
.rs-highlight-direct-actions { display: flex; align-items: center; min-width: 0; gap: 3px; }
.rs-card-footer-right {
  margin-inline-start: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}
.rs-highlight-more { margin-inline-start: auto; position: relative; }
.rs-card-footer-right > .rs-highlight-more { margin-inline-start: 0; }
.rs-highlight-more-items {
  display: grid;
  gap: 2px;
  position: absolute;
  z-index: 40;
  inset-inline-end: 0;
  inset-block-start: calc(100% + 4px);
  min-width: 136px;
  max-width: min(240px, 88vw);
  border: 1px solid var(--rs-border-strong);
  border-radius: 8px;
  padding: 5px;
  background: var(--rs-surface);
  box-shadow: var(--rs-shadow-pop);
}
.rs-highlight-more-items > .rs-btn,
.rs-highlight-more-items > a.rs-btn {
  width: 100%;
  box-sizing: border-box;
  justify-content: flex-start;
  border-color: transparent;
  background: transparent;
  color: var(--rs-ink-1);
  height: 26px;
  padding: 0 8px;
  font-size: 11.5px;
  font-weight: 500;
}
.rs-highlight-more-items > .rs-btn:hover:not(:disabled),
.rs-highlight-more-items > a.rs-btn:hover {
  background: var(--rs-surface-subtle);
}
.rs-hl-overflow-quote, .rs-hl-overflow-staging { display: none; }
@container (max-width: 310px) {
  .rs-hl-direct-staging { display: none; }
  .rs-hl-overflow-staging { display: inline-flex; }
}
@container (max-width: 220px) {
  .rs-highlight-direct-actions, .rs-hl-direct-quote { display: none; }
  .rs-hl-overflow-quote { display: inline-flex; }
}
.rs-popover-panel {
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: var(--rs-radius-ctrl);
  border: 1px solid var(--rs-border-strong);
  background: var(--rs-surface-subtle);
  font-size: 11.5px;
  color: var(--rs-ink-2);
  display: flex;
  flex-direction: column;
  gap: 7px;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
}
.rs-meta-kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(148px, 1fr));
  gap: 5px 12px;
  font-size: 11px;
  line-height: 1.48;
}
.rs-we-read-result {
  font-size: 12px;
  overflow-wrap: anywhere;
  padding: 8px;
  border: 1px solid var(--rs-border);
  border-radius: var(--rs-radius-ctrl);
}
.rs-status-notice {
  position: fixed;
  inset-inline-end: 12px;
  inset-block-start: 62px;
  z-index: 10300;
  max-width: min(390px, calc(100vw - 24px));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  padding: 7px 9px;
  font-size: 12px;
  overflow-wrap: anywhere;
  box-shadow: var(--rs-shadow-pop);
}
@media (max-height: 860px) {
  .rs-chat-dock-panels { min-height: 0; overflow-y: auto; pointer-events: auto; }
}
.rs-tag-disclosure, .rs-tag-panel { min-width: 0; }
.rs-tag-actions, .rs-tag-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  gap: 5px;
}
.rs-tag-panel { margin-top: 6px; }
.rs-tag-search { width: min(240px, 100%); box-sizing: border-box; margin-bottom: 6px; }
.rs-tag-scroll { max-height: 152px; overflow-y: auto; overflow-x: hidden; align-content: start; }
.rs-tag-chip { display: inline-flex; align-items: center; gap: 2px; min-width: 0; max-width: 100%; }
.rs-tag-list > .rs-btn, .rs-tag-chip > .rs-btn-pill { min-width: 0; max-width: 100%; }
.rs-tag-chip > .rs-btn-ghost { flex: none; padding-inline: 4px; }
.rs-tag-value {
  padding: 1px 6px;
  border-radius: var(--rs-radius-ctrl);
  background: var(--rs-accent-soft);
  color: var(--rs-accent);
}
.rs-tag-list .rs-btn > span:last-child:not([data-rs-icon]), .rs-tag-active > span, .rs-tag-chip-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rs-tag-active {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  padding-inline-start: 7px;
  border-radius: var(--rs-radius-ctrl);
  background: var(--rs-accent-soft);
  color: var(--rs-accent);
}
.rs-tag-active > .rs-btn { flex: none; padding-inline: 5px; }
.rs-mini-resize {
  appearance: none;
  position: absolute;
  z-index: 10;
  padding: 0;
  border: 0;
  color: var(--rs-ink-3);
  background: transparent;
  touch-action: none;
}
.rs-mini-resize:is([data-edge="left"], [data-edge="right"]) {
  top: 5px;
  bottom: 16px;
  width: 7px;
  cursor: ew-resize;
}
.rs-mini-resize:is([data-edge="left"], [data-edge="bottom-left"]) { left: 0; }
.rs-mini-resize:is([data-edge="right"], [data-edge="bottom-right"]) { right: 0; }
.rs-mini-resize:is([data-edge="bottom-left"], [data-edge="bottom-right"]) { bottom: 0; width: 16px; height: 16px; }
.rs-mini-resize[data-edge="bottom-left"] { cursor: nesw-resize; }
.rs-mini-resize[data-edge="bottom-right"] { cursor: nwse-resize; }
.rs-mini-resize:is([data-edge="bottom-left"], [data-edge="bottom-right"])::after {
  content: "";
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 10px;
  height: 10px;
  opacity: 0.5;
  background: linear-gradient(135deg, transparent 46%, currentColor 46% 54%, transparent 54% 64%, currentColor 64% 72%, transparent 72%);
}
.rs-mini-resize[data-edge="bottom-left"]::after { right: auto; left: 2px; transform: scaleX(-1); }
.rs-mini-resize:hover, .rs-mini-resize:focus-visible { background: var(--rs-accent-soft); }
.rs-mini-resize:focus-visible { outline: 2px solid var(--rs-accent); outline-offset: -2px; }
.rs-reorder-handle {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
  color: var(--rs-ink-3);
  font-size: 11px;
}
.rs-reorder-handle[draggable="true"] { cursor: grab; }
.rs-reorder-handle[draggable="false"] { opacity: 0.45; }
.rs-reorder-arrows { display: inline-flex; align-items: center; flex: none; }
.rs-reorder-arrows > .rs-btn { padding-inline: 4px; }
.rs-queue-track > span:last-child:not([data-rs-icon]) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
[data-rs-drop-position="before"] { box-shadow: 0 -2px var(--rs-accent); }
[data-rs-drop-position="after"] { box-shadow: 0 2px var(--rs-accent); }
.rs-btn > [data-rs-icon] + span,
.rs-btn > span:not([data-rs-icon]):not([aria-hidden="true"]) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rs-selection-layout { display: flex; align-items: flex-end; gap: 5px; min-width: 0; }
.rs-selection-tools { display: flex; flex: 1 1 auto; flex-direction: column; gap: 5px; min-width: 0; }
.rs-selection-row,
.rs-selection-tools[data-rows="3"] :is(.rs-selection-query, .rs-selection-actions) {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex-wrap: wrap;
}
.rs-selection-tools button { flex: none; max-width: 100%; }
.rs-selection-palette { max-width: 100%; box-sizing: border-box; flex-wrap: wrap; }
.rs-selection-row:empty,
.rs-selection-tools[data-rows="3"] :is(.rs-selection-query, .rs-selection-actions):empty { display: none; }
.rs-selection-tools[data-rows="1"] { flex-direction: row; flex-wrap: wrap; align-items: center; }
.rs-selection-tools[data-rows="1"] .rs-selection-row { display: contents; }
.rs-selection-query,
.rs-selection-actions { display: contents; }
.rs-selection-tools[data-rows="3"] .rs-selection-analysis { display: contents; }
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
  padding: 0 10px;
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
  flex-wrap: wrap;
  max-width: 100%;
  min-width: 0;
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
  min-width: 0;
  max-width: 100%;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
select.rs-input {
  text-overflow: ellipsis;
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
  justify-content: flex-start;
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
  flex-wrap: wrap;
  max-width: 100%;
  align-items: center;
  gap: 5px;
  padding: 4px;
  border-radius: calc(var(--rs-radius-card) + 1px);
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border);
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

/* Desktop Window Drag Region (macOS & Windows Electron Host; harmlessly ignored on Web) */
.rs-window-drag {
  -webkit-app-region: drag;
  app-region: drag;
}
.rs-window-no-drag,
.rs-window-drag button,
.rs-window-drag input,
.rs-window-drag select,
.rs-window-drag textarea,
.rs-window-drag a,
.rs-window-drag label,
.rs-window-drag [role="button"] {
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.rs-toast-floating,
.rs-floating-toast {
  animation: rs-toast-slide-in 180ms cubic-bezier(0.16, 1, 0.3, 1);
}

/* ── Shared Structural Primitives Across the 3 UI Skins (#34) ── */
.rs-section-card {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.rs-card-header {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.rs-card-header-title {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
  font-size: 13.5px;
  color: var(--rs-ink-1);
  min-width: 0;
}

.rs-card-header-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--rs-accent);
}

.rs-card-header-actions {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.rs-card-watermark {
  display: none;
}

.rs-card-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-height: 0;
  min-width: 0;
}

.rs-count-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 19px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  background: var(--rs-accent-soft);
  color: var(--rs-accent);
}

.rs-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(217, 119, 6, 0.12);
  border: 1px solid rgba(217, 119, 6, 0.28);
  color: #B45309;
}
.rs-root[data-rs-scheme="dark"] .rs-status-pill {
  color: #FBBF24;
}

.rs-stats-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 12px;
}

.rs-stat-icon-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--rs-ink-3);
  flex-shrink: 0;
}

.rs-kbd {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-family: var(--rs-font-mono);
  font-size: 10.5px;
  color: var(--rs-ink-3);
}

/* ============================================================================
   UI SKIN 2: Nebula Cabin (Luminous Mist & Floating Island Cabin)
   - Floating Island Sidebar + Luminous Active Guide Bar + Dyed Count Capsules
   - Two-Tier Mist-Gradient Card Header + Tilted Cropped Vector Watermark (-8deg)
   - Unified Elevated Stats Strip with Inset Breathing Vertical Dividers
   - 3-Tier Action Hierarchy (“View All ->” Light Link + 135deg Gradient CTA)
   ============================================================================ */
.rs-root[data-rs-skin="nebula"] {
  --rs-radius-card: 12px;
  --rs-radius-ctrl: 8px;
  --rs-radius-sm: 5px;
}

.rs-root[data-rs-skin="nebula"] .rs-workbench-header {
  border-bottom: 1px solid color-mix(in srgb, var(--rs-accent) 14%, var(--rs-border));
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--rs-accent) 6%, var(--rs-surface)) 0%,
    color-mix(in srgb, var(--rs-surface) 92%, transparent) 48%,
    var(--rs-header-bg) 100%
  ) !important;
}

.rs-root[data-rs-skin="nebula"] .rs-workbench-sidebar {
  margin: 10px 0 10px 10px;
  border: 1px solid var(--rs-border) !important;
  border-radius: 13px;
  background: var(--rs-surface) !important;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03), 0 10px 26px rgba(15, 23, 42, 0.035);
}

.rs-root[data-rs-skin="nebula"] .rs-nav-item {
  position: relative;
  border-radius: 8px;
  padding: 8px 11px;
}

.rs-root[data-rs-skin="nebula"] .rs-nav-item[data-active="true"] {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--rs-accent) 13%, var(--rs-surface)) 0%,
    color-mix(in srgb, var(--rs-accent) 4%, var(--rs-surface)) 100%
  );
  color: var(--rs-accent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rs-accent) 26%, transparent);
}

.rs-root[data-rs-skin="nebula"] .rs-nav-item[data-active="true"]::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 22%;
  bottom: 22%;
  width: 3px;
  border-radius: 999px;
  background: var(--rs-accent);
}

.rs-root[data-rs-skin="nebula"] .rs-nav-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--rs-accent-soft);
  color: var(--rs-accent) !important;
  font-weight: 650 !important;
}

.rs-root[data-rs-skin="nebula"] .rs-card {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.025), 0 10px 28px rgba(15, 23, 42, 0.04);
}
.rs-root[data-rs-skin="nebula"][data-rs-scheme="dark"] .rs-card {
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.rs-root[data-rs-skin="nebula"] .rs-card:not([data-rs-reader-paper="true"]):hover {
  border-color: color-mix(in srgb, var(--rs-accent) 36%, var(--rs-border));
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.04), 0 14px 34px rgba(15, 23, 42, 0.062);
}
.rs-root[data-rs-skin="nebula"] .rs-card-interactive:hover {
  transform: translateY(-2px);
}

/* Two-Tier Mist-Gradient Card Header + Cropped Vector Watermark */
.rs-root[data-rs-skin="nebula"] .rs-card.rs-section-card {
  padding: 0 !important;
  gap: 0 !important;
  overflow: hidden;
}

.rs-root[data-rs-skin="nebula"] .rs-card.rs-section-card > .rs-card-header {
  padding: 12px 17px;
  border-bottom: 1px solid color-mix(in srgb, var(--rs-accent) 15%, var(--rs-border));
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--rs-accent) 9%, var(--rs-surface)) 0%,
    color-mix(in srgb, var(--rs-accent) 3%, var(--rs-surface)) 54%,
    var(--rs-surface) 100%
  );
  overflow: hidden;
}

.rs-root[data-rs-skin="nebula"][data-rs-scheme="dark"] .rs-card.rs-section-card > .rs-card-header {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--rs-accent) 13%, var(--rs-surface)) 0%,
    color-mix(in srgb, var(--rs-accent) 4%, var(--rs-surface)) 56%,
    var(--rs-surface) 100%
  );
}

.rs-root[data-rs-skin="nebula"] .rs-card.rs-section-card > .rs-card-header .rs-card-watermark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  right: 112px;
  top: 58%;
  transform: translateY(-50%) rotate(-8deg);
  opacity: 0.068;
  color: var(--rs-accent);
  pointer-events: none;
  user-select: none;
  z-index: 0;
}
.rs-root[data-rs-skin="nebula"][data-rs-scheme="dark"] .rs-card.rs-section-card > .rs-card-header .rs-card-watermark {
  opacity: 0.095;
}

.rs-root[data-rs-skin="nebula"] .rs-card.rs-section-card > .rs-card-body {
  padding: 14px 17px 16px;
}

/* Connector Aurora Mist Surface */
.rs-root[data-rs-skin="nebula"] .rs-connector-card {
  position: relative;
  isolation: isolate;
  background:
    radial-gradient(ellipse at 100% 0%, color-mix(in srgb, var(--rs-accent) 14%, transparent), transparent 60%),
    linear-gradient(155deg, color-mix(in srgb, var(--rs-accent) 4%, var(--rs-surface)), var(--rs-surface) 72%) !important;
}

/* Unified Elevated Stats Strip with Inset Breathing Dividers */
.rs-root[data-rs-skin="nebula"] .rs-stats-strip {
  gap: 0;
  padding: 6px;
  background: var(--rs-surface);
  border: 1px solid var(--rs-border);
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.025), 0 10px 28px rgba(15, 23, 42, 0.04);
  overflow: hidden;
}

.rs-root[data-rs-skin="nebula"] .rs-stats-strip > .rs-stat-cell {
  position: relative;
  border: none !important;
  box-shadow: none !important;
  background: transparent !important;
  border-radius: 9px !important;
  padding: 11px 15px !important;
  transform: none !important;
}

.rs-root[data-rs-skin="nebula"] .rs-stats-strip > .rs-stat-cell:not(:last-child)::after {
  content: '';
  position: absolute;
  right: 0;
  top: 20%;
  bottom: 20%;
  width: 1px;
  background: var(--rs-border);
  pointer-events: none;
}

.rs-root[data-rs-skin="nebula"] .rs-stats-strip > .rs-stat-cell:hover {
  background: color-mix(in srgb, var(--rs-accent) 7%, transparent) !important;
}

.rs-root[data-rs-skin="nebula"] .rs-stat-icon-box {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--rs-accent) 11%, transparent);
  border: 1px solid color-mix(in srgb, var(--rs-accent) 20%, transparent);
  color: var(--rs-accent);
  transition: transform 150ms ease;
}
.rs-root[data-rs-skin="nebula"] .rs-stat-cell:hover .rs-stat-icon-box {
  transform: scale(1.07);
}

/* 3-Tier Action Hierarchy: Light Accent Link + 135deg Soft-Gradient Primary Button */
.rs-root[data-rs-skin="nebula"] .rs-action-link {
  background: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
  color: var(--rs-accent) !important;
  font-weight: 600 !important;
  padding-inline: 4px !important;
}
.rs-root[data-rs-skin="nebula"] .rs-action-link:hover:not(:disabled) {
  background: color-mix(in srgb, var(--rs-accent) 9%, transparent) !important;
  transform: translateX(1px);
}

.rs-root[data-rs-skin="nebula"] .rs-btn-primary {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--rs-accent) 86%, #ffffff) 0%,
    var(--rs-accent) 100%
  );
  color: #FFFFFF;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--rs-accent) 28%, transparent);
}
.rs-root[data-rs-skin="nebula"] .rs-btn-primary:hover:not(:disabled) {
  filter: brightness(1.05);
}

.rs-root[data-rs-skin="nebula"] .rs-mini-panel-header {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--rs-accent) 10%, var(--rs-surface)) 0%,
    var(--rs-surface) 100%
  ) !important;
}

/* ============================================================================
   UI SKIN 3: Feather Stage (Crystal Vibrancy & Inset Grouped Desk)
   - Frosted Acrylic Topbar + Floating Nav Island (Restrained Concentric Corners)
   - High-Contrast Circular Inverted Emblem (.mark) + Spring Motion
   - Inset Hairline Grouped Rows (Zero Nested Box Clutter & Zero Pill Overflow)
   - Recessed Segmented Track + Crisp Obsidian Primary Buttons + Keycaps
   ============================================================================ */
.rs-root[data-rs-skin="feather"] {
  --rs-radius-card: 11px;
  --rs-radius-ctrl: 7px;
  --rs-radius-sm: 5px;
}

.rs-root[data-rs-skin="feather"] .rs-input,
.rs-root[data-rs-skin="feather"] textarea.rs-input,
.rs-root[data-rs-skin="feather"] select.rs-input {
  border-radius: 7px;
}

.rs-root[data-rs-skin="feather"] .rs-workbench-header {
  background: color-mix(in srgb, var(--rs-surface) 74%, transparent) !important;
  backdrop-filter: blur(22px) saturate(180%) !important;
  -webkit-backdrop-filter: blur(22px) saturate(180%) !important;
  box-shadow: inset 0 -1px 0 var(--rs-border), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  border-bottom: none !important;
}
.rs-root[data-rs-skin="feather"][data-rs-scheme="dark"] .rs-workbench-header {
  box-shadow: inset 0 -1px 0 var(--rs-border), inset 0 1px 0 rgba(255, 255, 255, 0.07);
}

/* Floating Acrylic Nav Bar in Compact / Companion Mode (Restrained 10px radius, zero edge clipping) */
.rs-root[data-rs-skin="feather"] .rs-compact-nav-wrap {
  margin: 6px 10px 2px;
  padding: 4px 8px !important;
  border-radius: 10px;
  border: 1px solid var(--rs-border-strong) !important;
  background: color-mix(in srgb, var(--rs-surface) 80%, transparent) !important;
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.5);
}
.rs-root[data-rs-skin="feather"][data-rs-scheme="dark"] .rs-compact-nav-wrap {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.rs-root[data-rs-skin="feather"] .rs-workbench-sidebar {
  background: color-mix(in srgb, var(--rs-sidebar) 82%, transparent) !important;
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
}

.rs-root[data-rs-skin="feather"] .rs-nav-item {
  border-radius: 8px;
  padding: 6px 9px;
  transition: all 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.rs-root[data-rs-skin="feather"] .rs-nav-icon-slot {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border);
  color: var(--rs-ink-2);
}

.rs-root[data-rs-skin="feather"] .rs-nav-item[data-active="true"] .rs-nav-icon-slot {
  background: var(--rs-ink-1);
  border-color: var(--rs-ink-1);
  color: var(--rs-surface);
}

.rs-root[data-rs-skin="feather"] .rs-nav-badge {
  font-family: var(--rs-font-mono);
  font-size: 10.5px !important;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border);
}

/* Signature Circular High-Contrast Inverted Emblem (.mark) */
.rs-root[data-rs-skin="feather"] .rs-card-header-mark {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--rs-ink-1);
  color: var(--rs-surface);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

/* Crisp Double-Hairline Bento Card + Spring Physics */
.rs-root[data-rs-skin="feather"] .rs-card {
  border-radius: 11px;
  border: 1px solid var(--rs-border-strong);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.65), 0 2px 6px rgba(0, 0, 0, 0.025);
  transition: transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1), border-color 150ms ease, box-shadow 200ms ease;
}
.rs-root[data-rs-skin="feather"][data-rs-scheme="dark"] .rs-card {
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 6px 18px rgba(0, 0, 0, 0.32);
}

/* Inset Hairline Grouped List */
.rs-root[data-rs-skin="feather"] .rs-inset-list {
  gap: 0 !important;
  border-radius: 9px;
  border: 1px solid var(--rs-border);
  background: var(--rs-surface-subtle);
  overflow: hidden;
}

.rs-root[data-rs-skin="feather"] .rs-inset-list > * {
  border: none !important;
  border-radius: 0 !important;
  background: transparent !important;
  margin: 0 !important;
}

.rs-root[data-rs-skin="feather"] .rs-inset-list > *:not(:last-child) {
  border-bottom: 1px solid var(--rs-border) !important;
}

.rs-root[data-rs-skin="feather"] .rs-inset-list > *:hover {
  background: var(--rs-surface-hover) !important;
}

/* Recessed Segmented Track & Concentric Active Slider (Safe for both single-line & wrapped multi-line bars) */
.rs-root[data-rs-skin="feather"] .rs-segmented,
.rs-root[data-rs-skin="feather"] .rs-settings-tabs {
  border-radius: 9px;
  padding: 3px;
  background: color-mix(in srgb, var(--rs-ink-1) 6%, var(--rs-surface-subtle));
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.06);
}

.rs-root[data-rs-skin="feather"] .rs-segmented-item,
.rs-root[data-rs-skin="feather"] .rs-settings-tab {
  border-radius: 6px;
}

.rs-root[data-rs-skin="feather"] .rs-segmented-item[data-active="true"],
.rs-root[data-rs-skin="feather"] .rs-settings-tab[data-active="true"] {
  background: var(--rs-surface);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.10), 0 0 0 1px var(--rs-border);
}

.rs-root[data-rs-skin="feather"] .rs-btn-primary {
  background: var(--rs-ink-1);
  color: var(--rs-surface);
  border-radius: 7px;
  letter-spacing: -0.01em;
}
.rs-root[data-rs-skin="feather"] .rs-btn-primary:hover:not(:disabled) {
  opacity: 0.88;
  background: var(--rs-ink-1);
}

.rs-root[data-rs-skin="feather"] .rs-kbd {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--rs-surface-subtle);
  border: 1px solid var(--rs-border-strong);
  box-shadow: 0 1px 0 var(--rs-border-strong);
  color: var(--rs-ink-2);
}

/* Compact Telemetry Strip */
.rs-root[data-rs-skin="feather"] .rs-stats-strip {
  gap: 8px;
}
.rs-root[data-rs-skin="feather"] .rs-stats-strip > .rs-stat-cell {
  padding: 11px 14px !important;
  border-radius: 10px !important;
  background: linear-gradient(180deg, var(--rs-surface) 0%, var(--rs-surface-subtle) 100%);
}
.rs-root[data-rs-skin="feather"] .rs-stats-strip .rs-num {
  font-family: var(--rs-font-mono);
  letter-spacing: -0.04em;
}

.rs-root[data-rs-skin="feather"] .rs-mini-panel-card {
  background: color-mix(in srgb, var(--rs-surface) 84%, transparent) !important;
  backdrop-filter: blur(24px) saturate(180%);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
}

/* Reader Central Paper Protection Zone (#34): keep book pages pure & static across all skins */
.rs-root [data-rs-reader-paper="true"] .rs-card:hover {
  transform: none !important;
}
`

let cardMoreGlobalBound = false

export function ensureRsThemeStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (!cardMoreGlobalBound) {
    cardMoreGlobalBound = true
    document.addEventListener(
      'pointerdown',
      (e) => {
        const target = e.target as Node | null
        const openDetails = document.querySelectorAll<HTMLDetailsElement>('details.rs-highlight-more[open]')
        for (const el of openDetails) {
          if (!target || !el.contains(target)) {
            el.open = false
          }
        }
      },
      true,
    )
  }
  for (const oldId of LEGACY_STYLE_ELEMENT_IDS) {
    const legacy = document.getElementById(oldId)
    if (legacy) legacy.remove()
  }
  const existing = document.getElementById(STYLE_ELEMENT_ID)
  if (existing) {
    if (existing.textContent !== DESIGN_SYSTEM_CSS) {
      existing.textContent = DESIGN_SYSTEM_CSS
    }
    return
  }
  const styleEl = document.createElement('style')
  styleEl.id = STYLE_ELEMENT_ID
  styleEl.setAttribute('data-plugin', 'dsh-readingspace')
  styleEl.setAttribute('data-plugin-css', 'dsh-readingspace/theme.css')
  styleEl.textContent = DESIGN_SYSTEM_CSS
  document.head.appendChild(styleEl)
}

/**
 * Skin-adaptive Section Card Header (#34):
 * - `classic`: Clean flat title row
 * - `nebula`: Mist-gradient strip + `-8deg` tilted cropped vector watermark + semantic pill
 * - `feather`: High-contrast circular inverted `.mark` emblem + crisp compact alignment
 */
export function RsCardHeader({
  uiStore,
  icon,
  title,
  badge,
  statusPill,
  watermark,
  actions,
}: {
  uiStore: ReadingSpaceUiStore
  icon: RsIconName
  title: ReactNode
  badge?: ReactNode
  statusPill?: ReactNode
  watermark?: RsIconName
  actions?: ReactNode
}) {
  const wmIcon = watermark ?? icon
  return (
    <div className="rs-card-header">
      <div className="rs-card-header-title">
        <span className="rs-card-header-mark">
          <SpaceIcon uiStore={uiStore} name={icon} size={14} />
        </span>
        <span>{title}</span>
        {badge !== undefined && badge !== null && (
          <span className="rs-count-pill rs-num">{badge}</span>
        )}
        {statusPill}
      </div>
      <span className="rs-card-watermark" aria-hidden="true">
        <RsIcon name={wmIcon} mode="lucide" size={44} strokeWidth={1.5} />
      </span>
      {actions && <div className="rs-card-header-actions">{actions}</div>}
    </div>
  )
}

/**
 * Miniature Structural Skeleton Preview for the 3 Distinct UI Skins in Settings (#34)
 */
export function RsSkinMiniPreview({
  skinId,
  palette,
  isDark,
}: {
  skinId: RsSkinId
  palette: RsThemeMeta
  isDark: boolean
}) {
  const canvas = isDark ? palette.preview.darkCanvas : palette.preview.canvas
  const surface = isDark ? '#202329' : palette.preview.surface
  const line = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)'
  const accent = palette.preview.accent
  const primary = isDark ? '#F1F5F9' : palette.preview.primary

  if (skinId === 'nebula') {
    return (
      <div
        style={{
          height: 66,
          borderRadius: 9,
          background: canvas,
          border: `1px solid ${line}`,
          padding: 6,
          display: 'flex',
          gap: 6,
          overflow: 'hidden',
        }}
      >
        {/* Floating Island Sidebar */}
        <div
          style={{
            width: 24,
            borderRadius: 6,
            background: surface,
            border: `1px solid ${line}`,
            padding: 3,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          <span style={{ height: 5, borderRadius: 3, background: accent, opacity: 0.85 }} />
          <span style={{ height: 4, borderRadius: 2, background: line }} />
          <span style={{ height: 4, borderRadius: 2, background: line }} />
        </div>
        {/* Right Body: Mist Header + Watermark Ring + Breathing Stats */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
          <div
            style={{
              flex: 1,
              borderRadius: 7,
              background: surface,
              border: `1px solid ${line}`,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                height: 16,
                padding: '0 6px',
                background: `linear-gradient(90deg, ${accent}26 0%, transparent 100%)`,
                borderBottom: `1px solid ${accent}30`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                position: 'relative',
              }}
            >
              <span style={{ width: 24, height: 5, borderRadius: 99, background: accent }} />
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  border: `2px solid ${accent}`,
                  opacity: 0.22,
                  transform: 'translateY(2px) rotate(-10deg)',
                }}
              />
            </div>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4, padding: '0 6px' }}>
              <span style={{ flex: 1, height: 6, borderRadius: 3, background: line }} />
              <span style={{ width: 1, height: 10, background: line }} />
              <span style={{ flex: 1, height: 6, borderRadius: 3, background: line }} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (skinId === 'feather') {
    return (
      <div
        style={{
          height: 66,
          borderRadius: 9,
          background: canvas,
          border: `1px solid ${line}`,
          padding: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          overflow: 'hidden',
        }}
      >
        {/* Centered Floating Acrylic Bar */}
        <div
          style={{
            alignSelf: 'center',
            width: '76%',
            height: 12,
            borderRadius: 5,
            background: surface,
            border: `1px solid ${line}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 4px',
          }}
        >
          <span style={{ width: 16, height: 6, borderRadius: 3, background: primary }} />
          <span style={{ width: 12, height: 5, borderRadius: 3, background: line }} />
          <span style={{ width: 12, height: 5, borderRadius: 3, background: line }} />
        </div>
        {/* Inset Hairline Grouped List with Circular Inverted Emblem */}
        <div
          style={{
            flex: 1,
            borderRadius: 7,
            background: surface,
            border: `1px solid ${line}`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-evenly',
            padding: '0 6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: primary }} />
              <span style={{ width: 28, height: 4, borderRadius: 2, background: line }} />
            </span>
            <span style={{ width: 14, height: 6, borderRadius: 999, background: accent }} />
          </div>
          <div style={{ height: 1, background: line, marginLeft: 12 }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: accent, opacity: 0.7 }} />
              <span style={{ width: 22, height: 4, borderRadius: 2, background: line }} />
            </span>
            <span style={{ width: 14, height: 6, borderRadius: 999, background: line }} />
          </div>
        </div>
      </div>
    )
  }

  // Default: `classic` Editorial Skin
  return (
    <div
      style={{
        height: 66,
        borderRadius: 9,
        background: canvas,
        border: `1px solid ${line}`,
        display: 'flex',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: 24,
          background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.035)',
          borderRight: `1px solid ${line}`,
          padding: 4,
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
        }}
      >
        <span style={{ height: 5, borderRadius: 2, background: surface, border: `1px solid ${line}` }} />
        <span style={{ height: 4, borderRadius: 2, background: line }} />
        <span style={{ height: 4, borderRadius: 2, background: line }} />
      </div>
      <div style={{ flex: 1, padding: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div
          style={{
            flex: 1,
            borderRadius: 5,
            background: surface,
            border: `1px solid ${line}`,
            padding: '4px 6px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ width: 28, height: 5, borderRadius: 2, background: line }} />
            <span style={{ width: 16, height: 6, borderRadius: 3, background: primary }} />
          </div>
          <div style={{ display: 'flex', gap: 3 }}>
            <span style={{ width: 12, height: 4, borderRadius: 1.5, background: accent }} />
            <span style={{ width: 10, height: 4, borderRadius: 1.5, background: accent, opacity: 0.5 }} />
          </div>
        </div>
      </div>
    </div>
  )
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
  size?: 'sm' | 'md' | 'shelf'
  onClick?: () => void
}) {
  const hash = Array.from(title || 'R').reduce((acc, ch) => acc + ch.charCodeAt(0), seedIndex)
  const slot = Math.abs(hash) % 5
  const dims = {
    sm: { width: 38, height: 52, fontSize: 13 },
    md: { width: 52, height: 70, fontSize: 16 },
    shelf: { width: 76, height: 104, fontSize: 22 },
  }[size]
  const isAccount = archive?.wereadMeta?.kind === 'article' || archive?.sourceUrl?.startsWith('weread://book-id/MP_WXS_')
  const storedCover = archive?.coverImage && (!isAccount || archive.wereadMeta?.avatarCached)
  const avatarRevision = isAccount ? archive?.updatedAt : undefined
  const fallbackInitial = translate(getResolvedLocale(), 'workbench.bookFallbackInitial')
  const initial = (title || fallbackInitial).replace(/^[《「【\s]+/, '').slice(0, 1) || fallbackInitial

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
  }, [archive?.id, archive?.itemType, archive?.coverImage, avatarRevision, storedCover])

  const coverSrc =
    !imgFailed && archive
      ? pdfGeneratedUrl ||
        (storedCover || archive.itemType === 'epub'
          ? resolveArchiveCoverUrl(archive.id, archive.updatedAt)
          : null)
      : null

  return (
    <div
      onClick={onClick}
      data-rs-account-avatar={isAccount ? 'true' : undefined}
      style={{
        boxSizing: 'border-box',
        width: dims.width,
        height: isAccount ? dims.width : dims.height,
        borderRadius: isAccount ? 6 : '3px 6px 6px 3px',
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
        boxShadow: isAccount ? '0 2px 5px rgba(0,0,0,0.12)'
          : 'inset 3px 0 0 rgba(255,255,255,0.14), inset 4px 0 3px rgba(0,0,0,0.22), 0 2px 5px rgba(0,0,0,0.12)',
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
          {!isAccount && <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              boxShadow: 'inset 3px 0 0 rgba(255,255,255,0.18), inset 5px 0 4px rgba(0,0,0,0.20)',
            }}
          />}
        </>
      ) : (
        <span>{initial}</span>
      )}
    </div>
  )
}
