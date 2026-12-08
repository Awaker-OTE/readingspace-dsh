/**
 * zh-CN structured error messages — authoritative copy source.
 * Keyed by `RsErrorCode` via `ERROR_CODE_KEYS` in `src/i18n/errors.ts`.
 */
export const errors = {
  libraryUnavailable: '知识库不可用',
  libraryNotInitialized: '知识库尚未初始化',
  backupRestoreFailed: '备份恢复失败',
  importFailed: '导入失败',
  wereadSyncFailed: '微信读书同步失败',
  didaNetworkFailed: '滴答清单网络异常',
  ttsUnavailable: '语音服务不可用',
  bridgePortOccupied: '本地桥接端口被占用',
  noteOrganizerFailed: '笔记整理失败',
  unknown: '发生未知错误',
} as const
