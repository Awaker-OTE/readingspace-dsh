/**
 * zh-CN common messages — authoritative copy source.
 * Keys are semantic English dot-paths; `*Short` suffixes are compact toolbar labels.
 */
export const common = {
  productName: 'ReadingSpace 智能阅读空间',
  productNameShort: 'ReadingSpace',
  brandMotto: '藏·读·思·查·记·写·图·听',

  action: {
    confirm: '确认',
    cancel: '取消',
    save: '保存',
    saved: '已保存',
    delete: '删除',
    copy: '复制',
    copied: '已复制',
    edit: '编辑',
    close: '关闭',
    search: '搜索',
    add: '添加',
    reset: '重置',
    back: '返回',
    done: '完成',
    apply: '应用',
    remove: '移除',
    clear: '清空',
    retry: '重试',
    refresh: '刷新',
    open: '打开',
    export: '导出',
    import: '导入',
    enable: '启用',
    disable: '禁用',
  },

  status: {
    loading: '加载中…',
    empty: '暂无内容',
    success: '操作成功',
    failed: '操作失败',
    saving: '保存中…',
    error: '出错了',
  },

  language: {
    label: '语言',
    labelShort: '语言',
    auto: '跟随系统',
    autoShort: '跟随',
    zhCN: '中文',
    en: 'English',
    ja: '日本語',
  },

  platform: {
    unsupported: '当前系统（{platform}）不支持该功能',
    macOnly: '仅适用 macOS',
    winOnly: '仅适用 Windows',
    desktopOnly: '仅适用桌面端，Web 端不支持',
    webOnly: '仅适用 Web 端，桌面端不支持',
  },

  time: {
    today: '今天',
    yesterday: '昨天',
    minutesShort: '{n} 分钟',
    hoursShort: '{n} 小时',
  },
} as const
