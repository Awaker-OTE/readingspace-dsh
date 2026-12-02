import type { ToolbarId } from './types.ts'

export interface RegisteredToolbarItem {
  key: string
  label: string
}

export interface RegisteredToolbarMeta {
  id: ToolbarId
  title: string
  surface: string
  heightPx: 28 | 30
  items: readonly RegisteredToolbarItem[]
}

/**
 * Canonical registry of customizable toolbars across ReadingSpace DSH.
 * Verified by unit tests against client `<ToolbarCustomizer />` / `isToolbarItemVisible(...)`
 * and the maintainer's toolbar index when present.
 */
export const TOOLBAR_REGISTRY: Record<ToolbarId, RegisteredToolbarMeta> = {
  'workbench-header': {
    id: 'workbench-header',
    title: '工作台全局顶栏',
    surface: 'ReadingSpaceWorkbench 顶部栏右侧',
    heightPx: 30,
    items: [
      { key: 'import', label: '导入文章 / 新建' },
      { key: 'search', label: '全域检索' },
      { key: 'theme', label: '外观主题切换' },
      { key: 'modeSwitch', label: '切换全屏工作台 / 伴读侧栏' },
    ],
  },
  'selection-toolbar': {
    id: 'selection-toolbar',
    title: '划词浮动工具栏（阅读器三引擎 & DSH 对话区共用）',
    surface: 'Markdown / EPUB / PDF 阅读器与 DSH 对话气泡选区浮层',
    heightPx: 28,
    items: [
      { key: 'palette', label: '颜色圆点栏' },
      { key: 'styles', label: '线型 (高亮/下划/波浪)' },
      { key: 'explain', label: '快解' },
      { key: 'translate', label: '快译' },
      { key: 'dictionary', label: '词典' },
      { key: 'syntax', label: '句法' },
      { key: 'clip', label: '剪藏' },
      { key: 'mind', label: '导图' },
      { key: 'transfer', label: '定点流转' },
      { key: 'synapse', label: '速记' },
      { key: 'speak', label: '朗读' },
      { key: 'quote', label: '引用' },
      { key: 'copy', label: '复制' },
    ],
  },
  'reader-toolbar': {
    id: 'reader-toolbar',
    title: '沉浸阅读主顶栏',
    surface: '沉浸阅读空间顶部无外框页面表头',
    heightPx: 30,
    items: [
      { key: 'toc', label: '目录开关' },
      { key: 'autoMind', label: '生成导图' },
      { key: 'autoExcerptMind', label: '划词入导图' },
      { key: 'typography', label: 'Aa 排版设置' },
      { key: 'bilingual', label: '双语对照翻译' },
      { key: 'listen', label: '朗读全文' },
      { key: 'notes', label: '批注侧栏开关' },
    ],
  },
  'reader-card-toolbar': {
    id: 'reader-card-toolbar',
    title: '沉浸阅读右侧页边批注面板工具栏',
    surface: '沉浸阅读右侧页边批注与查词侧栏表头',
    heightPx: 28,
    items: [
      { key: 'comment', label: '写批注' },
      { key: 'explain', label: 'AI 解释' },
      { key: 'restyle', label: '换色/线型' },
      { key: 'tag', label: '#标签' },
      { key: 'quote', label: '引用追问' },
      { key: 'synapse', label: '加入速记' },
      { key: 'mind', label: '加入导图' },
      { key: 'speak', label: '朗读' },
      { key: 'copy', label: '复制' },
    ],
  },
  'mindmap-toolbar': {
    id: 'mindmap-toolbar',
    title: '思维导图画布单行工具栏',
    surface: '思维导图主空间第二行及思维导图迷你浮窗顶栏',
    heightPx: 30,
    items: [
      { key: 'pointer', label: '平移 / 框选切换' },
      { key: 'floating', label: '自由主题 / 关联线 / 外框' },
      { key: 'inspector', label: '节点内容面板' },
      { key: 'canvasStyle', label: '画布样式面板' },
      { key: 'zoom', label: '缩放与居中' },
      { key: 'export', label: '导出菜单' },
    ],
  },
  'mind-node-toolbar': {
    id: 'mind-node-toolbar',
    title: '思维导图节点浮动工具栏',
    surface: '思维导图画布选中单节点时上方/下方双排浮动胶囊栏',
    heightPx: 28,
    items: [
      { key: 'explain', label: '快解' },
      { key: 'translate', label: '快译' },
      { key: 'dictionary', label: '词典' },
      { key: 'syntax', label: '句法' },
      { key: 'synapse', label: '加入速记' },
      { key: 'quote', label: '引用追问' },
      { key: 'speak', label: '朗读' },
      { key: 'addChild', label: '+子级节点' },
      { key: 'addSibling', label: '+同级节点' },
      { key: 'note', label: '编辑备注' },
      { key: 'image', label: '节点图片' },
      { key: 'nodeColor', label: '节点颜色' },
      { key: 'frame', label: '分组外框' },
      { key: 'transfer', label: '流转' },
      { key: 'copy', label: '复制节点' },
      { key: 'delete', label: '删除节点' },
    ],
  },
  'synapse-toolbar': {
    id: 'synapse-toolbar',
    title: '速记板工具栏',
    surface: '闪念速记右栏及速记板浮窗顶部工具条',
    heightPx: 28,
    items: [
      { key: 'multiSelect', label: '多选 / 合并按钮' },
      { key: 'sortTime', label: '时间排序切换' },
      { key: 'clearAll', label: '清空按钮' },
      { key: 'composeAll', label: '底部整板组装按钮' },
    ],
  },
}
