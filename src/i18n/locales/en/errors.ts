import type { ExactLocaleSchema } from '../../types.ts'
import type { errors as zhErrors } from '../zh-CN/errors.ts'

export const errors = {
  libraryUnavailable: 'Library unavailable',
  libraryNotInitialized: 'Library not initialized yet',
  backupRestoreFailed: 'Backup restore failed',
  importFailed: 'Import failed',
  wereadSyncFailed: 'WeRead sync failed',
  didaNetworkFailed: 'Dida365 network error',
  ttsUnavailable: 'Speech service unavailable',
  bridgePortOccupied: 'Local bridge port is occupied',
  noteOrganizerFailed: 'Note organizing failed',
  unknown: 'An unknown error occurred',
} as const satisfies ExactLocaleSchema<typeof zhErrors>
