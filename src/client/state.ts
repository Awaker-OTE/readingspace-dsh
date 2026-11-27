/**
 * Unified ReadingSpace UI Store, Cross-Space Intent Bus (`SpaceIntentBus`),
 * and Global Smart Audio Queue Controller (`AudioPlayerState`).
 *
 * Every space (Home, Archive, Reader, Highlights, Synapse, Mind, Audio, Data, Settings)
 * communicates exclusively through typed intents here — zero ad-hoc glue code!
 */
import type { IconStyle, SpaceId } from '../core/types.ts'

export type PresentationMode = 'workspace' | 'companion'

const ICON_STYLE_STORAGE_KEY = 'dsh-readingspace:icon-style:v1'

function readCachedIconStyle(): IconStyle {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(ICON_STYLE_STORAGE_KEY)
      if (v === 'emoji' || v === 'lucide') return v
    }
  } catch {
    /* ignore */
  }
  return 'lucide'
}

export interface AudioTrack {
  id: string
  title: string
  sourceTitle?: string
  text: string
}

export interface ReadingSpaceUiState {
  open: boolean
  presentation: PresentationMode
  iconStyle: IconStyle
  activeSpace: SpaceId
  /** Active Reader target (archiveId or relative notePath) */
  readerTarget: string | null
  /** Optional highlight phrase to scroll/flash inside Reader */
  readerFocusQuote: string | null
  /** Active MindMap id in Mind Space */
  selectedMindMapId: string | null
  /** Optional filter archiveId in Highlight Space */
  highlightArchiveFilter: string | null
  /** Badge counts shown in header capsule & dock */
  totalHighlightsBadge: number
  synapseStagingBadge: number
  refreshTick: number
  toastMessage: string | null

  // ── Global Smart Audio State (「听」) ──
  audioQueue: AudioTrack[]
  currentTrackIndex: number
  isPlaying: boolean
  speechRate: number
  currentSentenceIndex: number
}

export class ReadingSpaceUiStore {
  private state: ReadingSpaceUiState = {
    open: false,
    presentation: 'workspace',
    iconStyle: readCachedIconStyle(),
    activeSpace: 'home',
    readerTarget: 'arc-smart-reading',
    readerFocusQuote: null,
    selectedMindMapId: null,
    highlightArchiveFilter: null,
    totalHighlightsBadge: 0,
    synapseStagingBadge: 0,
    refreshTick: 0,
    toastMessage: null,
    audioQueue: [],
    currentTrackIndex: 0,
    isPlaying: false,
    speechRate: 1.0,
    currentSentenceIndex: 0,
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

  // ── Shell & Dual-Mode Switching ──

  toggleOpen = (preferredMode?: PresentationMode): void => {
    if (this.state.open) {
      this.emit({ open: false })
    } else {
      this.emit({
        open: true,
        ...(preferredMode ? { presentation: preferredMode } : {}),
      })
    }
  }

  openSpace = (space: SpaceId, mode?: PresentationMode): void => {
    this.emit({
      open: true,
      activeSpace: space,
      ...(mode ? { presentation: mode } : {}),
    })
  }

  close = (): void => {
    this.emit({ open: false })
  }

  setPresentation = (presentation: PresentationMode): void => {
    this.emit({ open: true, presentation })
  }

  togglePresentation = (): void => {
    this.emit({
      open: true,
      presentation: this.state.presentation === 'workspace' ? 'companion' : 'workspace',
    })
  }

  setActiveSpace = (activeSpace: SpaceId): void => {
    this.emit({ activeSpace })
  }

  setIconStyle = (iconStyle: IconStyle): void => {
    const normalized: IconStyle = iconStyle === 'emoji' ? 'emoji' : 'lucide'
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ICON_STYLE_STORAGE_KEY, normalized)
      }
    } catch {
      /* ignore */
    }
    if (this.state.iconStyle !== normalized) {
      this.emit({ iconStyle: normalized })
    }
  }

  // ── Cross-Space Navigation Intents (Intent Bus) ──

  /** Jump from Home / Archive / Highlight / Mind node straight into Reader at exact quote! */
  navigateToReader = (target: string, focusQuote?: string): void => {
    this.emit({
      open: true,
      activeSpace: 'reader',
      readerTarget: target,
      readerFocusQuote: focusQuote ?? null,
    })
  }

  /** Jump to Highlight Space filtered to one book/article */
  navigateToBookHighlights = (archiveId: string | null): void => {
    this.emit({
      open: true,
      activeSpace: 'highlights',
      highlightArchiveFilter: archiveId,
    })
  }

  /** Jump to Mind Space focusing a specific MindMap */
  navigateToMindMap = (mindMapId: string): void => {
    this.emit({
      open: true,
      activeSpace: 'mind',
      selectedMindMapId: mindMapId,
    })
  }

  setBadges = (highlights: number, synapseStaging: number): void => {
    if (
      this.state.totalHighlightsBadge !== highlights ||
      this.state.synapseStagingBadge !== synapseStaging
    ) {
      this.emit({
        totalHighlightsBadge: highlights,
        synapseStagingBadge: synapseStaging,
      })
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

  // ── Smart Audio Engine (「听」 Built-in Speech Queue) ──

  playTrackNow = (track: AudioTrack): void => {
    const existingIdx = this.state.audioQueue.findIndex((t) => t.id === track.id)
    let nextQueue = [...this.state.audioQueue]
    let nextIdx = existingIdx
    if (existingIdx < 0) {
      nextQueue = [track, ...nextQueue]
      nextIdx = 0
    }
    this.emit({
      audioQueue: nextQueue,
      currentTrackIndex: nextIdx,
      currentSentenceIndex: 0,
      isPlaying: true,
    })
    this.startBrowserSpeech(nextQueue[nextIdx], 0, this.state.speechRate)
  }

  enqueueTrack = (track: AudioTrack): void => {
    if (this.state.audioQueue.some((t) => t.id === track.id)) {
      this.showToast(`已在听书队列中：${track.title}`)
      return
    }
    const nextQueue = [...this.state.audioQueue, track]
    this.emit({ audioQueue: nextQueue })
    this.showToast(`已加入听书队列：${track.title}`)
  }

  togglePlayPause = (): void => {
    const current = this.state.audioQueue[this.state.currentTrackIndex]
    if (!current) return
    if (this.state.isPlaying) {
      this.stopBrowserSpeech()
      this.emit({ isPlaying: false })
    } else {
      this.emit({ isPlaying: true })
      this.startBrowserSpeech(current, this.state.currentSentenceIndex, this.state.speechRate)
    }
  }

  setSpeechRate = (rate: number): void => {
    const clamped = Math.max(0.75, Math.min(2.0, Number(rate.toFixed(2))))
    this.emit({ speechRate: clamped })
    if (this.state.isPlaying) {
      const current = this.state.audioQueue[this.state.currentTrackIndex]
      if (current) {
        this.startBrowserSpeech(current, this.state.currentSentenceIndex, clamped)
      }
    }
  }

  selectQueueIndex = (idx: number): void => {
    const track = this.state.audioQueue[idx]
    if (!track) return
    this.emit({ currentTrackIndex: idx, currentSentenceIndex: 0, isPlaying: true })
    this.startBrowserSpeech(track, 0, this.state.speechRate)
  }

  clearAudioQueue = (): void => {
    this.stopBrowserSpeech()
    this.emit({ audioQueue: [], currentTrackIndex: 0, currentSentenceIndex: 0, isPlaying: false })
  }

  private stopBrowserSpeech(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    } catch {
      /* ignore */
    }
  }

  private startBrowserSpeech(track: AudioTrack, fromSentenceIdx: number, rate: number): void {
    this.stopBrowserSpeech()
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.showToast('当前运行环境暂不支持语音输出')
      this.emit({ isPlaying: false })
      return
    }

    const sentences = track.text
      .replace(/[#>*`[\]]/g, ' ')
      .split(/(?<=[。！？.!?\n])\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)

    if (sentences.length === 0) {
      this.emit({ isPlaying: false })
      return
    }

    const speakAt = (index: number) => {
      if (!this.state.isPlaying || index >= sentences.length) {
        // Advance to next track if available
        const nextTrackIdx = this.state.currentTrackIndex + 1
        if (this.state.isPlaying && nextTrackIdx < this.state.audioQueue.length) {
          this.selectQueueIndex(nextTrackIdx)
        } else {
          this.emit({ isPlaying: false, currentSentenceIndex: 0 })
        }
        return
      }
      this.emit({ currentSentenceIndex: index })
      const utter = new SpeechSynthesisUtterance(sentences[index])
      utter.rate = rate
      utter.lang = /[\u4e00-\u9fa5]/.test(sentences[index]) ? 'zh-CN' : 'en-US'
      utter.onend = () => {
        if (this.state.isPlaying) speakAt(index + 1)
      }
      utter.onerror = () => {
        this.emit({ isPlaying: false })
      }
      window.speechSynthesis.speak(utter)
    }

    speakAt(Math.min(fromSentenceIdx, sentences.length - 1))
  }
}
