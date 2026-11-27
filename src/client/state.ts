/**
 * Lightweight reactive UI store for ReadingSpace DSH client surfaces
 * (header capsule badge, floating/docked workbench drawer, and tab sync).
 */

export type WorkbenchTabId = 'highlights' | 'quicknotes' | 'reader' | 'hub'

export interface ReadingSpaceUiState {
  drawerOpen: boolean
  wideMode: boolean
  activeTab: WorkbenchTabId
  selectedNotePath: string | null
  totalHighlightsBadge: number
  refreshTick: number
  toastMessage: string | null
}

export class ReadingSpaceUiStore {
  private state: ReadingSpaceUiState = {
    drawerOpen: false,
    wideMode: false,
    activeTab: 'highlights',
    selectedNotePath: null,
    totalHighlightsBadge: 0,
    refreshTick: 0,
    toastMessage: null,
  }
  private toastTimer: ReturnType<typeof setTimeout> | null = null
  private readonly listeners = new Set<() => void>()

  getSnapshot = (): ReadingSpaceUiState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(patch: Partial<ReadingSpaceUiState>): void {
    this.state = { ...this.state, ...patch }
    for (const fn of this.listeners) {
      try { fn() } catch { /* ignore */ }
    }
  }

  toggleDrawer = (): void => {
    this.emit({ drawerOpen: !this.state.drawerOpen })
  }

  openDrawer = (tab?: WorkbenchTabId): void => {
    this.emit({
      drawerOpen: true,
      ...(tab ? { activeTab: tab } : {}),
    })
  }

  closeDrawer = (): void => {
    this.emit({ drawerOpen: false })
  }

  toggleWideMode = (): void => {
    this.emit({ wideMode: !this.state.wideMode })
  }

  setActiveTab = (tab: WorkbenchTabId): void => {
    this.emit({ activeTab: tab })
  }

  openNoteInReader = (notePath: string): void => {
    this.emit({
      drawerOpen: true,
      activeTab: 'reader',
      selectedNotePath: notePath,
    })
  }

  setBadgeCount = (count: number): void => {
    if (this.state.totalHighlightsBadge !== count) {
      this.emit({ totalHighlightsBadge: count })
    }
  }

  bumpRefresh = (): void => {
    this.emit({ refreshTick: this.state.refreshTick + 1 })
  }

  showToast = (msg: string): void => {
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.emit({ toastMessage: msg })
    this.toastTimer = setTimeout(() => {
      this.emit({ toastMessage: null })
    }, 2800)
  }
}
