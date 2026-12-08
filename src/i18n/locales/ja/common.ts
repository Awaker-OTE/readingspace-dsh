import type { ExactLocaleSchema } from '../../types.ts'
import type { common as zhCommon } from '../zh-CN/common.ts'

export const common = {
  productName: 'ReadingSpace インテリジェント読書空間',
  productNameShort: 'ReadingSpace',
  brandMotto: '蔵・読・思・探・記・書・図・聴',

  action: {
    confirm: '確定',
    cancel: 'キャンセル',
    save: '保存',
    saved: '保存しました',
    delete: '削除',
    copy: 'コピー',
    copied: 'コピーしました',
    edit: '編集',
    close: '閉じる',
    search: '検索',
    add: '追加',
    reset: 'リセット',
    back: '戻る',
    done: '完了',
    apply: '適用',
    remove: '削除',
    clear: 'クリア',
    retry: '再試行',
    refresh: '更新',
    open: '開く',
    export: '書き出し',
    import: '取り込み',
    enable: '有効化',
    disable: '無効化',
  },

  status: {
    loading: '読み込み中…',
    empty: 'まだ何もありません',
    success: '完了しました',
    failed: '失敗しました',
    saving: '保存中…',
    error: 'エラーが発生しました',
  },

  language: {
    label: '言語',
    labelShort: '言語',
    auto: 'システムに従う',
    autoShort: '自動',
    zhCN: '中文',
    en: 'English',
    ja: '日本語',
  },

  platform: {
    unsupported: 'この機能は{platform}ではサポートされていません',
    macOnly: 'macOS のみ',
    winOnly: 'Windows のみ',
    desktopOnly: 'デスクトップ版のみ（Web では非対応）',
    webOnly: 'Web 版のみ（デスクトップでは非対応）',
  },

  time: {
    today: '今日',
    yesterday: '昨日',
    minutesShort: '{n} 分',
    hoursShort: '{n} 時間',
  },
} as const satisfies ExactLocaleSchema<typeof zhCommon>
