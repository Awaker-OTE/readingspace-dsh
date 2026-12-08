import type {
  ArchiveItem,
  MindMapDoc,
  QuickNotePayload,
  SynapsePromptItem,
} from './types.ts'
import { LOCALES, type LocaleId } from '../i18n/engine.ts'

/**
 * Pure, standalone-native trilingual showcase seed for ReadingSpace on DeepSeek Harness.
 * Zero external software branding — demonstrates the full closed loop across zh-CN, en, and ja.
 */

export interface SeedArchiveEntry {
  meta: Omit<ArchiveItem, 'createdAt' | 'updatedAt'>
  markdownBody: string
}

export interface SeedHighlightEntry {
  id: string
  archiveId: string
  filePath: string
  sourceTitle: string
  cardTitle: string
  parentCardId?: string
  content: string
  style: 'highlight' | 'underline' | 'wavy'
  color: 'yellow' | 'green' | 'purple' | 'blue' | 'red'
  tags: string[]
  linkedMindMapIds: string[]
  comment: string
}

export interface SeedLibraryBundle {
  archives: SeedArchiveEntry[]
  highlights: SeedHighlightEntry[]
  mindMap: MindMapDoc
  quickNotes: QuickNotePayload[]
  synapseStaging: Array<Omit<SynapsePromptItem, 'createdAt' | 'updatedAt'>>
}

export function buildSeedLibrary(locale: LocaleId = 'zh-CN'): SeedLibraryBundle {
  const s = LOCALES[locale].host.seed
  const now = Date.now()

  const archives: SeedArchiveEntry[] = [
    {
      meta: {
        id: 'arc-smart-reading',
        title: s.book1Title,
        author: s.book1Author,
        itemType: 'book',
        readingStatus: 'reading',
        progress: 68,
        notePath: s.book1NotePath,
        coverColor: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
        summary: s.book1Summary,
        tags: [s.book1Tag1, s.book1Tag2, s.book1Tag3],
      },
      markdownBody: s.book1Body,
    },
    {
      meta: {
        id: 'arc-agent-memory',
        title: s.book2Title,
        author: s.book2Author,
        itemType: 'article',
        readingStatus: 'unread',
        progress: 25,
        notePath: s.book2NotePath,
        sourceUrl: 'https://deepseek-harness.github.io/deepseek-harness/',
        coverColor: 'linear-gradient(135deg, #0284c7, #2563eb)',
        summary: s.book2Summary,
        tags: [s.book2Tag1, s.book2Tag2, s.book2Tag3],
      },
      markdownBody: s.book2Body,
    },
  ]

  const highlights: SeedHighlightEntry[] = [
    {
      id: 'hl-seed-1',
      archiveId: 'arc-smart-reading',
      filePath: archives[0].meta.notePath,
      sourceTitle: archives[0].meta.title,
      cardTitle: s.hl1CardTitle,
      content: s.hl1Content,
      style: 'highlight',
      color: 'yellow',
      tags: [s.hl1Tag1, s.hl1Tag2],
      linkedMindMapIds: ['mind-seed-reading-loop'],
      comment: s.hl1Comment,
    },
    {
      id: 'hl-seed-2',
      archiveId: 'arc-smart-reading',
      filePath: archives[0].meta.notePath,
      sourceTitle: archives[0].meta.title,
      cardTitle: s.hl2CardTitle,
      parentCardId: 'hl-seed-1',
      content: s.hl2Content,
      style: 'underline',
      color: 'green',
      tags: [s.hl2Tag1, s.hl2Tag2],
      linkedMindMapIds: ['mind-seed-reading-loop'],
      comment: s.hl2Comment,
    },
    {
      id: 'hl-seed-3',
      archiveId: 'arc-smart-reading',
      filePath: archives[0].meta.notePath,
      sourceTitle: archives[0].meta.title,
      cardTitle: s.hl3CardTitle,
      content: s.hl3Content,
      style: 'wavy',
      color: 'purple',
      tags: [s.hl3Tag1, s.hl3Tag2],
      linkedMindMapIds: ['mind-seed-reading-loop'],
      comment: s.hl3Comment,
    },
    {
      id: 'hl-seed-4',
      archiveId: 'arc-agent-memory',
      filePath: archives[1].meta.notePath,
      sourceTitle: archives[1].meta.title,
      cardTitle: s.hl4CardTitle,
      content: s.hl4Content,
      style: 'highlight',
      color: 'blue',
      tags: [s.hl4Tag1, s.hl4Tag2],
      linkedMindMapIds: ['mind-seed-reading-loop'],
      comment: s.hl4Comment,
    },
  ]

  const mindMap: MindMapDoc = {
    id: 'mind-seed-reading-loop',
    title: s.mindTitle,
    description: s.mindDescription,
    linkedArchiveId: 'arc-smart-reading',
    createdAt: now - 7200_000,
    updatedAt: now - 1800_000,
    root: {
      id: 'node-root',
      text: s.mindRootText,
      color: '#6366f1',
      children: [
        {
          id: 'node-capture',
          text: s.mindNodeCapture,
          color: '#f59e0b',
          linkedHighlightId: 'hl-seed-1',
          linkedArchiveId: 'arc-smart-reading',
          children: [
            {
              id: 'node-capture-1',
              text: s.mindNodeCapture1,
              children: [],
            },
            {
              id: 'node-capture-2',
              text: s.mindNodeCapture2,
              children: [],
            },
          ],
        },
        {
          id: 'node-think',
          text: s.mindNodeThink,
          color: '#8b5cf6',
          linkedHighlightId: 'hl-seed-3',
          linkedArchiveId: 'arc-smart-reading',
          children: [
            {
              id: 'node-think-1',
              text: s.mindNodeThink1,
              linkedHighlightId: 'hl-seed-2',
              children: [],
            },
          ],
        },
        {
          id: 'node-output',
          text: s.mindNodeOutput,
          color: '#10b981',
          linkedHighlightId: 'hl-seed-4',
          linkedArchiveId: 'arc-agent-memory',
          children: [],
        },
      ],
    },
  }

  const quickNotes: QuickNotePayload[] = [
    {
      clientNoteId: 'qn-seed-1',
      kind: 'note',
      completed: false,
      linkedArchiveId: 'arc-smart-reading',
      title: s.qn1Title,
      content: s.qn1Content,
      tags: [s.qn1Tag1, s.qn1Tag2],
    },
    {
      clientNoteId: 'qn-seed-2',
      kind: 'todo',
      completed: false,
      linkedArchiveId: 'arc-smart-reading',
      title: s.qn2Title,
      content: s.qn2Content,
      tags: [s.qn2Tag1, s.qn2Tag2],
    },
  ]

  const synapseStaging: Array<Omit<SynapsePromptItem, 'createdAt' | 'updatedAt'>> = [
    {
      id: 'syn-seed-1',
      title: s.syn1Title,
      content: s.syn1Content,
      sourceTitle: s.syn1SourceTitle,
      tags: [s.syn1Tag1],
      selected: true,
    },
    {
      id: 'syn-seed-2',
      title: s.syn2Title,
      content: s.syn2Content,
      tags: [s.syn2Tag1],
      selected: true,
    },
  ]

  return { archives, highlights, mindMap, quickNotes, synapseStaging }
}

const DEFAULT_SEED_LIBRARY = buildSeedLibrary('zh-CN')

export const SEED_ARCHIVES = DEFAULT_SEED_LIBRARY.archives
export const SEED_HIGHLIGHTS = DEFAULT_SEED_LIBRARY.highlights
export const SEED_MINDMAP: MindMapDoc = DEFAULT_SEED_LIBRARY.mindMap
export const SEED_QUICKNOTES: QuickNotePayload[] = DEFAULT_SEED_LIBRARY.quickNotes
export const SEED_SYNAPSE_STAGING = DEFAULT_SEED_LIBRARY.synapseStaging
