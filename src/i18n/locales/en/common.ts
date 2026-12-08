import type { ExactLocaleSchema } from '../../types.ts'
import type { common as zhCommon } from '../zh-CN/common.ts'

export const common = {
  productName: 'ReadingSpace',
  productNameShort: 'ReadingSpace',
  brandMotto: 'Collect · Read · Think · Search · Note · Write · Map · Listen',

  action: {
    confirm: 'Confirm',
    cancel: 'Cancel',
    save: 'Save',
    saved: 'Saved',
    delete: 'Delete',
    copy: 'Copy',
    copied: 'Copied',
    edit: 'Edit',
    close: 'Close',
    search: 'Search',
    add: 'Add',
    reset: 'Reset',
    back: 'Back',
    done: 'Done',
    apply: 'Apply',
    remove: 'Remove',
    clear: 'Clear',
    retry: 'Retry',
    refresh: 'Refresh',
    open: 'Open',
    export: 'Export',
    import: 'Import',
    enable: 'Enable',
    disable: 'Disable',
  },

  status: {
    loading: 'Loading…',
    empty: 'Nothing here yet',
    success: 'Done',
    failed: 'Failed',
    saving: 'Saving…',
    error: 'Something went wrong',
  },

  language: {
    label: 'Language',
    labelShort: 'Lang',
    auto: 'Follow system',
    autoShort: 'Auto',
    zhCN: '中文',
    en: 'English',
    ja: '日本語',
  },

  platform: {
    unsupported: 'This feature is not supported on {platform}',
    macOnly: 'macOS only',
    winOnly: 'Windows only',
    desktopOnly: 'Desktop only — not supported on Web',
    webOnly: 'Web only — not supported on Desktop',
  },

  time: {
    today: 'Today',
    yesterday: 'Yesterday',
    minutesShort: '{n} min',
    hoursShort: '{n} h',
  },
} as const satisfies ExactLocaleSchema<typeof zhCommon>
