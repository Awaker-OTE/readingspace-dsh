import type { ExactLocaleSchema } from '../../types.ts'
import type { nav as zhNav } from '../zh-CN/nav.ts'

export const nav = {
  library: {
    label: 'Knowledge Base',
    short: 'Library',
  },
  spaces: {
    home: 'Overview',
    homeShort: 'Home',
    archive: 'Library',
    archiveShort: 'Books',
    reader: 'Immersive Reader',
    readerShort: 'Reader',
    highlights: 'Highlight Cards',
    highlightsShort: 'Cards',
    synapse: 'Sparks & Staging',
    synapseShort: 'Sparks',
    mind: 'Mind Map',
    mindShort: 'Map',
    charts: 'Visual Canvas',
    chartsShort: 'Canvas',
    audio: 'Audio Reader',
    audioShort: 'Audio',
    data: 'Global Search',
    dataShort: 'Search',
    settings: 'Settings',
    settingsShort: 'Settings',
  },
  staging: {
    board: 'Staging Board',
    boardShort: 'Stage',
    addToBoard: 'Add to Staging',
    addToBoardShort: 'Stage',
  },
  companion: {
    sidebar: 'Companion Sidebar',
    sidebarShort: 'Sidebar',
  },
  quickHub: {
    label: 'RS Quick Hub',
    short: 'Hub',
  },
} as const satisfies ExactLocaleSchema<typeof zhNav>
