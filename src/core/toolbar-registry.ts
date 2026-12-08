import { translateDynamic, type MessageKey, type ResolvedLocaleId } from '../i18n/engine.ts'
import type { ToolbarId } from './types.ts'

export interface RegisteredToolbarItem {
  key: string
  labelKey: MessageKey
  /** Localized label resolved in `zh-CN` by default; UI components use `getToolbarItemLabel(item, locale)`. */
  readonly label: string
}

export interface RegisteredToolbarMeta {
  id: ToolbarId
  titleKey: MessageKey
  surfaceKey: MessageKey
  readonly title: string
  readonly surface: string
  heightPx: 28 | 30
  items: readonly RegisteredToolbarItem[]
}

function tbItem(key: string, labelKey: MessageKey): RegisteredToolbarItem {
  return {
    key,
    labelKey,
    get label() {
      return translateDynamic('zh-CN', labelKey)
    },
  }
}

function tbMeta(
  id: ToolbarId,
  titleKey: MessageKey,
  surfaceKey: MessageKey,
  heightPx: 28 | 30,
  items: readonly RegisteredToolbarItem[],
): RegisteredToolbarMeta {
  return {
    id,
    titleKey,
    surfaceKey,
    get title() {
      return translateDynamic('zh-CN', titleKey)
    },
    get surface() {
      return translateDynamic('zh-CN', surfaceKey)
    },
    heightPx,
    items,
  }
}

export function getToolbarTitle(meta: RegisteredToolbarMeta, locale: ResolvedLocaleId): string {
  return translateDynamic(locale, meta.titleKey)
}

export function getToolbarSurface(meta: RegisteredToolbarMeta, locale: ResolvedLocaleId): string {
  return translateDynamic(locale, meta.surfaceKey)
}

export function getToolbarItemLabel(item: RegisteredToolbarItem, locale: ResolvedLocaleId): string {
  return translateDynamic(locale, item.labelKey)
}

/**
 * Canonical registry of customizable toolbars across ReadingSpace DSH.
 * Verified by unit tests against client `<ToolbarCustomizer />` / `isToolbarItemVisible(...)`
 * and the maintainer's toolbar index when present.
 */
export const TOOLBAR_REGISTRY: Record<ToolbarId, RegisteredToolbarMeta> = {
  'workbench-header': tbMeta(
    'workbench-header',
    'workbench.toolbars.registry.workbenchHeaderTitle',
    'workbench.toolbars.registry.workbenchHeaderSurface',
    30,
    [
      tbItem('import', 'workbench.toolbars.registry.workbenchHeaderImport'),
      tbItem('search', 'workbench.toolbars.registry.workbenchHeaderSearch'),
      tbItem('theme', 'workbench.toolbars.registry.workbenchHeaderTheme'),
      tbItem('modeSwitch', 'workbench.toolbars.registry.workbenchHeaderModeSwitch'),
    ],
  ),
  'selection-toolbar': tbMeta(
    'selection-toolbar',
    'workbench.toolbars.registry.selectionTitle',
    'workbench.toolbars.registry.selectionSurface',
    28,
    [
      tbItem('palette', 'workbench.toolbars.registry.selectionPalette'),
      tbItem('styles', 'workbench.toolbars.registry.selectionStyles'),
      tbItem('explain', 'workbench.toolbars.registry.selectionExplain'),
      tbItem('translate', 'workbench.toolbars.registry.selectionTranslate'),
      tbItem('dictionary', 'workbench.toolbars.registry.selectionDictionary'),
      tbItem('syntax', 'workbench.toolbars.registry.selectionSyntax'),
      tbItem('clip', 'workbench.toolbars.registry.selectionClip'),
      tbItem('mind', 'workbench.toolbars.registry.selectionMind'),
      tbItem('transfer', 'workbench.toolbars.registry.selectionTransfer'),
      tbItem('synapse', 'workbench.toolbars.registry.selectionSynapse'),
      tbItem('speak', 'workbench.toolbars.registry.selectionSpeak'),
      tbItem('quote', 'workbench.toolbars.registry.selectionQuote'),
      tbItem('copy', 'workbench.toolbars.registry.selectionCopy'),
    ],
  ),
  'reader-toolbar': tbMeta(
    'reader-toolbar',
    'workbench.toolbars.registry.readerTitle',
    'workbench.toolbars.registry.readerSurface',
    30,
    [
      tbItem('toc', 'workbench.toolbars.registry.readerToc'),
      tbItem('autoMind', 'workbench.toolbars.registry.readerAutoMind'),
      tbItem('autoExcerptMind', 'workbench.toolbars.registry.readerAutoExcerptMind'),
      tbItem('organize', 'workbench.toolbars.registry.readerOrganize'),
      tbItem('typography', 'workbench.toolbars.registry.readerTypography'),
      tbItem('bilingual', 'workbench.toolbars.registry.readerBilingual'),
      tbItem('listen', 'workbench.toolbars.registry.readerListen'),
      tbItem('notes', 'workbench.toolbars.registry.readerNotes'),
    ],
  ),
  'reader-card-toolbar': tbMeta(
    'reader-card-toolbar',
    'workbench.toolbars.registry.readerCardTitle',
    'workbench.toolbars.registry.readerCardSurface',
    28,
    [
      tbItem('comment', 'workbench.toolbars.registry.readerCardComment'),
      tbItem('explain', 'workbench.toolbars.registry.readerCardExplain'),
      tbItem('restyle', 'workbench.toolbars.registry.readerCardRestyle'),
      tbItem('tag', 'workbench.toolbars.registry.readerCardTag'),
      tbItem('quote', 'workbench.toolbars.registry.readerCardQuote'),
      tbItem('synapse', 'workbench.toolbars.registry.readerCardSynapse'),
      tbItem('mind', 'workbench.toolbars.registry.readerCardMind'),
      tbItem('speak', 'workbench.toolbars.registry.readerCardSpeak'),
      tbItem('copy', 'workbench.toolbars.registry.readerCardCopy'),
    ],
  ),
  'mindmap-toolbar': tbMeta(
    'mindmap-toolbar',
    'workbench.toolbars.registry.mindmapTitle',
    'workbench.toolbars.registry.mindmapSurface',
    30,
    [
      tbItem('pointer', 'workbench.toolbars.registry.mindmapPointer'),
      tbItem('floating', 'workbench.toolbars.registry.mindmapFloating'),
      tbItem('inspector', 'workbench.toolbars.registry.mindmapInspector'),
      tbItem('canvasStyle', 'workbench.toolbars.registry.mindmapCanvasStyle'),
      tbItem('zoom', 'workbench.toolbars.registry.mindmapZoom'),
      tbItem('export', 'workbench.toolbars.registry.mindmapExport'),
    ],
  ),
  'mind-node-toolbar': tbMeta(
    'mind-node-toolbar',
    'workbench.toolbars.registry.mindNodeTitle',
    'workbench.toolbars.registry.mindNodeSurface',
    28,
    [
      tbItem('explain', 'workbench.toolbars.registry.mindNodeExplain'),
      tbItem('translate', 'workbench.toolbars.registry.mindNodeTranslate'),
      tbItem('dictionary', 'workbench.toolbars.registry.mindNodeDictionary'),
      tbItem('syntax', 'workbench.toolbars.registry.mindNodeSyntax'),
      tbItem('synapse', 'workbench.toolbars.registry.mindNodeSynapse'),
      tbItem('quote', 'workbench.toolbars.registry.mindNodeQuote'),
      tbItem('speak', 'workbench.toolbars.registry.mindNodeSpeak'),
      tbItem('addChild', 'workbench.toolbars.registry.mindNodeAddChild'),
      tbItem('addSibling', 'workbench.toolbars.registry.mindNodeAddSibling'),
      tbItem('note', 'workbench.toolbars.registry.mindNodeNote'),
      tbItem('image', 'workbench.toolbars.registry.mindNodeImage'),
      tbItem('nodeColor', 'workbench.toolbars.registry.mindNodeColor'),
      tbItem('frame', 'workbench.toolbars.registry.mindNodeFrame'),
      tbItem('transfer', 'workbench.toolbars.registry.mindNodeTransfer'),
      tbItem('copy', 'workbench.toolbars.registry.mindNodeCopy'),
      tbItem('delete', 'workbench.toolbars.registry.mindNodeDelete'),
    ],
  ),
  'synapse-toolbar': tbMeta(
    'synapse-toolbar',
    'workbench.toolbars.registry.synapseTitle',
    'workbench.toolbars.registry.synapseSurface',
    28,
    [
      tbItem('multiSelect', 'workbench.toolbars.registry.synapseMultiSelect'),
      tbItem('sortTime', 'workbench.toolbars.registry.synapseSortTime'),
      tbItem('clearAll', 'workbench.toolbars.registry.synapseClearAll'),
      tbItem('composeAll', 'workbench.toolbars.registry.synapseComposeAll'),
    ],
  ),
}
