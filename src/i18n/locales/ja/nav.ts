import type { ExactLocaleSchema } from '../../types.ts'
import type { nav as zhNav } from '../zh-CN/nav.ts'

export const nav = {
  library: {
    label: 'ナレッジベース',
    short: 'ライブラリ',
  },
  spaces: {
    home: 'ホーム概要',
    homeShort: 'ホーム',
    archive: '蔵書・文献',
    archiveShort: '蔵書',
    reader: '集中リーダー',
    readerShort: '読む',
    highlights: 'ハイライトカード',
    highlightsShort: 'カード',
    synapse: 'ひらめき・メモ',
    synapseShort: '閃記',
    mind: 'マインドマップ',
    mindShort: 'マップ',
    charts: 'ビジュアルキャンバス',
    chartsShort: 'キャンバス',
    audio: '音声朗読',
    audioShort: '音声',
    data: '全域検索',
    dataShort: '検索',
    settings: '設定',
    settingsShort: '設定',
  },
  staging: {
    board: 'ステージングボード',
    boardShort: '仮置き',
    addToBoard: 'ステージングへ追加',
    addToBoardShort: '仮置き',
  },
  companion: {
    sidebar: '伴走サイドバー',
    sidebarShort: 'サイドバー',
  },
  quickHub: {
    label: 'RS クイックハブ',
    short: 'ハブ',
  },
} as const satisfies ExactLocaleSchema<typeof zhNav>
