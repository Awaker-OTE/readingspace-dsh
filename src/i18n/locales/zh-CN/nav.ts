/**
 * zh-CN navigation & space names — authoritative copy source.
 * Aligned with `ReadingSpaceWorkbench.tsx` real space names.
 */
export const nav = {
  library: {
    label: '知识库',
    short: '知识库',
  },
  spaces: {
    home: '主页概览',
    homeShort: '主页',
    archive: '藏书文献',
    archiveShort: '藏书',
    reader: '沉浸阅读',
    readerShort: '阅读',
    highlights: '摘录卡片',
    highlightsShort: '卡片',
    synapse: '闪念速记',
    synapseShort: '闪记',
    mind: '思维导图',
    mindShort: '导图',
    charts: '可视画布',
    chartsShort: '画布',
    audio: '音频朗读',
    audioShort: '音频',
    data: '全域检索',
    dataShort: '检索',
    settings: '空间设置',
    settingsShort: '设置',
  },
  staging: {
    board: '速记板',
    boardShort: '速记',
    addToBoard: '加入速记',
    addToBoardShort: '速记',
  },
  companion: {
    sidebar: '伴读侧栏',
    sidebarShort: '侧栏',
  },
  quickHub: {
    label: 'RS 快捷台',
    short: '快捷台',
  },
} as const
