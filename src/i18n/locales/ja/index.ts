import type { ExactLocaleSchema } from '../../types.ts'
import type { ZhCN } from '../zh-CN/index.ts'
import { about } from './about.ts'
import { archive } from './archive.ts'
import { chat } from './chat.ts'
import { common } from './common.ts'
import { errors } from './errors.ts'
import { highlights } from './highlights.ts'
import { home } from './home.ts'
import { host } from './host.ts'
import { mind } from './mind.ts'
import { nav } from './nav.ts'
import { organizer } from './organizer.ts'
import { reader } from './reader.ts'
import { settings } from './settings.ts'
import { workbench } from './workbench.ts'

/** Japanese dictionary — structurally locked 1:1 to `zh-CN` module by module. */
export const ja = {
  about,
  archive,
  chat,
  common,
  errors,
  highlights,
  home,
  host,
  mind,
  nav,
  organizer,
  reader,
  settings,
  workbench,
} as const satisfies ExactLocaleSchema<ZhCN>
