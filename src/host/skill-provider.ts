import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill'
import type { ReadingSpaceConfigManager } from './config-manager.ts'
import { createNoteOrganizerSkillProvider } from './note-organizer-service.ts'

const COMPANION_PROVIDER_NAME = 'readingspace'
const ORGANIZER_PROVIDER_NAME = 'readingspace-note-organizer'
const SKILL_BODY_URL = new URL('../assets/readingspace-companion.md', import.meta.url)
const ORGANIZER_LOCATOR_URL = new URL('../assets/readingspace-note-organizer.virtual.md', import.meta.url)
const RESOURCE_BASE = {
  kind: 'directory' as const,
  path: fileURLToPath(new URL('../assets/', import.meta.url)),
}

const COMPANION_CANDIDATE = {
  name: 'readingspace-companion',
  description:
    'ReadingSpace operating help and AI reading companion. Use for questions about using or troubleshooting the plugin, or when working with book highlights, PDF excerpts, web clips, and reading notes.',
  invocation: {
    modelInvocable: true,
    userInvocable: true,
  },
  provider: COMPANION_PROVIDER_NAME,
  source: 'bundled' as const,
  resourceBase: RESOURCE_BASE,
  rank: BUNDLED_SKILL_RANK,
  locator: SKILL_BODY_URL,
}

export interface SkillsHostContext {
  skills: {
    registerProvider(factory: () => unknown): () => void
  }
}

export function registerReadingSpaceSkill(
  ctx: SkillsHostContext,
  configMgr?: ReadingSpaceConfigManager,
): () => void {
  const companionProvider = {
    name: COMPANION_PROVIDER_NAME,
    list: () => Promise.resolve([COMPANION_CANDIDATE]),
    async get() {
      return {
        name: COMPANION_CANDIDATE.name,
        description: COMPANION_CANDIDATE.description,
        invocation: COMPANION_CANDIDATE.invocation,
        provider: COMPANION_CANDIDATE.provider,
        source: COMPANION_CANDIDATE.source,
        resourceBase: RESOURCE_BASE,
        content: await readFile(SKILL_BODY_URL, 'utf8'),
      }
    },
  }

  const organizerProvider = createNoteOrganizerSkillProvider(configMgr, {
    providerName: ORGANIZER_PROVIDER_NAME,
    resourceBase: RESOURCE_BASE,
    locator: ORGANIZER_LOCATOR_URL,
    rank: BUNDLED_SKILL_RANK,
  })

  const disposeCompanion = ctx.skills.registerProvider(() => companionProvider)
  const disposeOrganizer = ctx.skills.registerProvider(() => organizerProvider)
  return () => {
    try {
      disposeOrganizer()
    } catch {
      /* ignore */
    }
    try {
      disposeCompanion()
    } catch {
      /* ignore */
    }
  }
}
