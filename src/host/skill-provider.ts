import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill'

const PROVIDER_NAME = 'readingspace'
const SKILL_BODY_URL = new URL('../assets/readingspace-companion.md', import.meta.url)
const RESOURCE_BASE = {
  kind: 'directory' as const,
  path: fileURLToPath(new URL('../assets/', import.meta.url)),
}

const CANDIDATE = {
  name: 'readingspace-companion',
  description:
    'ReadingSpace operating help and AI reading companion. Use for questions about using or troubleshooting the plugin, or when working with book highlights, PDF excerpts, web clips, and reading notes.',
  invocation: {
    modelInvocable: true,
    userInvocable: true,
  },
  provider: PROVIDER_NAME,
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

export function registerReadingSpaceSkill(ctx: SkillsHostContext): () => void {
  const provider = {
    name: PROVIDER_NAME,
    list: () => Promise.resolve([CANDIDATE]),
    async get() {
      return {
        name: CANDIDATE.name,
        description: CANDIDATE.description,
        invocation: CANDIDATE.invocation,
        provider: CANDIDATE.provider,
        source: CANDIDATE.source,
        resourceBase: RESOURCE_BASE,
        content: await readFile(SKILL_BODY_URL, 'utf8'),
      }
    },
  }
  return ctx.skills.registerProvider(() => provider)
}
