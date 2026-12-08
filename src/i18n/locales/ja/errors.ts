import type { ExactLocaleSchema } from '../../types.ts'
import type { errors as zhErrors } from '../zh-CN/errors.ts'

export const errors = {
  libraryUnavailable: 'ライブラリを利用できません',
  libraryNotInitialized: 'ライブラリがまだ初期化されていません',
  backupRestoreFailed: 'バックアップ復元に失敗しました',
  importFailed: 'インポートに失敗しました',
  wereadSyncFailed: 'WeRead 同期に失敗しました',
  didaNetworkFailed: 'Dida365 ネットワークエラー',
  ttsUnavailable: '音声サービスを利用できません',
  bridgePortOccupied: 'ローカルブリッジのポートが使用中です',
  noteOrganizerFailed: 'ノート整理に失敗しました',
  unknown: '不明なエラーが発生しました',
} as const satisfies ExactLocaleSchema<typeof zhErrors>
