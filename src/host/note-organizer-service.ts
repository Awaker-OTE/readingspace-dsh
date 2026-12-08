import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { compareHighlightBookOrder } from '../core/book-order.ts'
import {
  analyzeHighlightsForOrganize,
  DEFAULT_NOTE_ORGANIZER_SETTINGS,
  formatLocalizedEnvStatus,
  getLocalizedJudgmentRules,
  getLocalizedModePreset,
  getLocalizedSymbolRule,
  isDoodleHighlightTag,
  normalizeNoteOrganizerSettings,
  renderNoteOrganizerSkill,
  type NoteOrganizeApplyRequest,
  type NoteOrganizeApplyResult,
  type NoteOrganizeBundle,
  type NoteOrganizeHighlightItem,
  type NoteOrganizerEnvStatus,
} from '../core/note-organizer.ts'
import { normalizeLocaleId, translate, type ResolvedLocaleId } from '../i18n/engine.ts'
import type { ReadingSpaceConfigManager } from './config-manager.ts'
import type { MindMapNode, OptimizedHighlight, ReadingSpacePluginConfig } from '../core/types.ts'
import type { ReadingSpaceVaultStore } from '../core/vault-store.ts'
import { parseMindMapJsonResilient } from './dsh-query-service.ts'

const execFileAsync = promisify(execFile)

interface CachedEnvProbe {
  platform: NoteOrganizerEnvStatus['platform']
  tesseractAvailable: boolean
  tesseractVersion?: string
  hasChiSim: boolean
  hasEng: boolean
  ocrReady: boolean
  scanToolAvailable: boolean
  scanToolCommand?: string
  checkedAt: number
}

let cachedEnvProbe: CachedEnvProbe | null = null
const ocrTextCache = new Map<string, string>()

function resolveNormalizedPlatform(raw: NodeJS.Platform = process.platform): NoteOrganizerEnvStatus['platform'] {
  if (raw === 'darwin' || raw === 'win32' || raw === 'linux') return raw
  return 'other'
}

function buildEnvStatusFromProbe(probe: CachedEnvProbe, locale: ResolvedLocaleId): NoteOrganizerEnvStatus {
  return formatLocalizedEnvStatus(
    {
      platform: probe.platform,
      platformLabel: '',
      tesseractAvailable: probe.tesseractAvailable,
      ...(probe.tesseractVersion ? { tesseractVersion: probe.tesseractVersion } : {}),
      hasChiSim: probe.hasChiSim,
      hasEng: probe.hasEng,
      ocrReady: probe.ocrReady,
      ocrMessage: '',
      installPrompt: '',
      scanToolAvailable: probe.scanToolAvailable,
      ...(probe.scanToolCommand ? { scanToolCommand: probe.scanToolCommand } : {}),
    },
    locale,
  )
}

export async function detectNoteOrganizerEnvironment(options?: {
  forceRefresh?: boolean
  tesseractBin?: string
  scanToolBin?: string
  locale?: ResolvedLocaleId
}): Promise<NoteOrganizerEnvStatus> {
  const locale: ResolvedLocaleId = options?.locale ?? 'zh-CN'
  const now = Date.now()
  if (
    !options?.forceRefresh &&
    !options?.tesseractBin &&
    !options?.scanToolBin &&
    cachedEnvProbe &&
    now - cachedEnvProbe.checkedAt < 60_000
  ) {
    return buildEnvStatusFromProbe(cachedEnvProbe, locale)
  }

  const platform = resolveNormalizedPlatform()
  const bin = options?.tesseractBin || 'tesseract'

  let tesseractAvailable = false
  let tesseractVersion: string | undefined
  let hasChiSim = false
  let hasEng = false

  try {
    const { stdout, stderr } = await execFileAsync(bin, ['--version'], {
      timeout: 2500,
      windowsHide: true,
    })
    const firstLine = `${stdout}\n${stderr}`.trim().split(/\r?\n/)[0]?.trim() || ''
    if (firstLine) {
      tesseractAvailable = true
      tesseractVersion = firstLine.slice(0, 80)
    }
  } catch {
    tesseractAvailable = false
  }

  if (tesseractAvailable) {
    try {
      const { stdout, stderr } = await execFileAsync(bin, ['--list-langs'], {
        timeout: 2500,
        windowsHide: true,
      })
      const langs = new Set(
        `${stdout}\n${stderr}`
          .split(/\r?\n/)
          .map((line) => line.trim().toLowerCase())
          .filter(Boolean),
      )
      hasChiSim = langs.has('chi_sim') || langs.has('chi_sim_vert')
      hasEng = langs.has('eng')
    } catch {
      // Keep default false if list-langs fails
    }
  }

  // Cross-platform optional local pure-pixel book-page dewarping CLI detection
  let scanToolAvailable = false
  let scanToolCommand: string | undefined
  const explicitScanBin = options?.scanToolBin?.trim()
  const envScanScript = !explicitScanBin ? process.env.READINGSPACE_SCAN_SCRIPT?.trim() : undefined

  if (envScanScript && existsSync(envScanScript)) {
    scanToolAvailable = true
    scanToolCommand = envScanScript
  } else {
    const lookupBin = explicitScanBin || 'scan-book-page'
    if (existsSync(lookupBin)) {
      scanToolAvailable = true
      scanToolCommand = lookupBin
    } else {
      const locator = platform === 'win32' ? 'where' : 'which'
      try {
        const { stdout } = await execFileAsync(locator, [lookupBin], {
          timeout: 2000,
          windowsHide: true,
        })
        const firstHit = stdout.trim().split(/\r?\n/)[0]?.trim()
        if (firstHit) {
          scanToolAvailable = true
          scanToolCommand = lookupBin
        }
      } catch {
        scanToolAvailable = false
      }
    }
  }

  const probe: CachedEnvProbe = {
    platform,
    tesseractAvailable,
    ...(tesseractVersion ? { tesseractVersion } : {}),
    hasChiSim,
    hasEng,
    ocrReady: tesseractAvailable && hasChiSim,
    scanToolAvailable,
    ...(scanToolCommand ? { scanToolCommand } : {}),
    checkedAt: now,
  }

  if (!options?.tesseractBin && !options?.scanToolBin) {
    cachedEnvProbe = probe
  }
  return buildEnvStatusFromProbe(probe, locale)
}

export async function runLocalOcrOnImage(
  absImagePath: string,
  options?: { langs?: string; signal?: AbortSignal; tesseractBin?: string },
): Promise<string | undefined> {
  if (!absImagePath || !existsSync(absImagePath)) return undefined
  const langs = options?.langs || 'chi_sim+eng'
  const cacheKey = `${absImagePath}::${langs}`
  const hit = ocrTextCache.get(cacheKey)
  if (hit !== undefined) return hit

  try {
    const { stdout } = await execFileAsync(
      options?.tesseractBin || 'tesseract',
      [absImagePath, 'stdout', '-l', langs, '--psm', '6'],
      {
        timeout: 8000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        signal: options?.signal,
      },
    )
    const cleaned = String(stdout || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 4000)
    if (ocrTextCache.size > 200) {
      const oldestKey = ocrTextCache.keys().next().value
      if (oldestKey) ocrTextCache.delete(oldestKey)
    }
    ocrTextCache.set(cacheKey, cleaned)
    return cleaned
  } catch {
    return undefined
  }
}

export async function buildNoteOrganizeBundle(
  store: ReadingSpaceVaultStore,
  config: ReadingSpacePluginConfig,
  params: {
    archiveId?: string
    bookQuery?: string
    highlightIds?: string[]
    modeId?: string
    runLocalOcr?: boolean
    locale?: ResolvedLocaleId
  },
  signal?: AbortSignal,
): Promise<NoteOrganizeBundle> {
  const locale: ResolvedLocaleId = params.locale ?? normalizeLocaleId(config.language) ?? 'zh-CN'
  const settings = normalizeNoteOrganizerSettings(config.noteOrganizer, DEFAULT_NOTE_ORGANIZER_SETTINGS)
  const rawMode =
    (params.modeId ? settings.modes.find((m) => m.id === params.modeId) : undefined) ??
    settings.modes.find((m) => m.id === settings.defaultModeId) ??
    settings.modes[0]
  const mode = getLocalizedModePreset(rawMode, locale)

  const allArchives = await store.listArchives()
  const requestedArchiveId = params.archiveId?.trim()
  let targetArchive = requestedArchiveId
    ? allArchives.find((a) => a.id === requestedArchiveId)
    : undefined
  if (!targetArchive && params.bookQuery?.trim()) {
    const q = params.bookQuery.trim().toLowerCase()
    targetArchive = allArchives.find(
      (a) => a.title.toLowerCase() === q || a.title.toLowerCase().includes(q),
    )
  }

  let rawHighlights: OptimizedHighlight[] = []
  let scope: 'archive' | 'selection' = 'archive'

  if (Array.isArray(params.highlightIds) && params.highlightIds.length > 0) {
    scope = 'selection'
    const idSet = new Set(params.highlightIds.map((id) => String(id).trim()).filter(Boolean))
    const all = await store.getAllHighlights({ limit: 5000 })
    rawHighlights = all.filter((h) => idSet.has(h.id))
    if (!targetArchive && rawHighlights.length > 0) {
      const firstArcId = rawHighlights[0].archiveId
      if (firstArcId && rawHighlights.every((h) => h.archiveId === firstArcId)) {
        targetArchive = allArchives.find((a) => a.id === firstArcId)
      }
    }
  } else if (targetArchive) {
    scope = 'archive'
    const all = await store.getAllHighlights({ limit: 5000 })
    rawHighlights = all.filter(
      (h) => h.archiveId === targetArchive!.id || h.filePath === targetArchive!.notePath,
    )
  } else {
    throw new Error(translate(locale, 'organizer.service.missingTargetError'))
  }

  // Sort highlights strictly by original book chapter/position order
  const sortedHighlights = [...rawHighlights].sort((a, b) => compareHighlightBookOrder(a, b))
  const { noiseCandidates, doodleCandidates } = analyzeHighlightsForOrganize(sortedHighlights, locale)
  const envStatus = await detectNoteOrganizerEnvironment({ locale })

  const libraryRoot = store.getLibraryPath()
  const doodleById = new Map(doodleCandidates.map((d) => [d.highlightId, d]))

  // Populate safe absolute paths for doodle snapshots
  for (const d of doodleCandidates) {
    const cleanRel = d.imageAssetPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (!cleanRel || cleanRel.includes('..')) continue
    const candidateAbs = join(libraryRoot, cleanRel)
    if (existsSync(candidateAbs)) {
      d.absImagePath = candidateAbs
    }
  }

  // Optional local OCR pre-extraction (capped at 12 images to keep turns responsive)
  const shouldOcr = params.runLocalOcr !== false && envStatus.tesseractAvailable && doodleCandidates.length > 0
  let ocrExtractedCount = 0
  let unparsedImageCount = 0

  if (doodleCandidates.length > 0) {
    if (!shouldOcr) {
      for (const d of doodleCandidates) {
        d.ocrStatus = envStatus.tesseractAvailable ? 'skipped' : 'unavailable'
        if (d.absImagePath) unparsedImageCount++
      }
    } else {
      const langs = envStatus.hasChiSim ? (envStatus.hasEng ? 'chi_sim+eng' : 'chi_sim') : 'eng'
      const prioritized = [
        ...doodleCandidates.filter((d) => d.needsRightPageCompletion && d.absImagePath),
        ...doodleCandidates.filter((d) => !d.needsRightPageCompletion && d.absImagePath),
      ]
      const toRun = prioritized.slice(0, 12)
      const ranSet = new Set(toRun.map((d) => d.highlightId))

      // Run with bounded concurrency of 2
      for (let i = 0; i < toRun.length; i += 2) {
        signal?.throwIfAborted()
        const chunk = toRun.slice(i, i + 2)
        await Promise.all(
          chunk.map(async (d) => {
            const text = await runLocalOcrOnImage(d.absImagePath!, { langs, signal })
            if (text && text.trim()) {
              d.ocrText = text
              d.ocrStatus = 'ok'
              ocrExtractedCount++
            } else {
              d.ocrStatus = 'empty'
              unparsedImageCount++
            }
          }),
        )
      }
      for (const d of doodleCandidates) {
        if (!ranSet.has(d.highlightId)) {
          d.ocrStatus = 'skipped'
          if (d.absImagePath) unparsedImageCount++
        }
      }
    }
  }

  const items: NoteOrganizeHighlightItem[] = sortedHighlights.map((hl) => {
    const doodle = doodleById.get(hl.id)
    const isDoodle = Boolean(doodle || hl.meta?.imageAssetPath || hl.meta?.cropImageDataUrl || isDoodleHighlightTag(hl.tags))
    return {
      id: hl.id,
      ...(hl.meta?.chapterTitle ? { chapter: hl.meta.chapterTitle } : {}),
      ...(typeof hl.pageNumber === 'number' ? { pageNumber: hl.pageNumber } : {}),
      content: hl.content,
      ...(hl.cardTitle ? { cardTitle: hl.cardTitle } : {}),
      style: hl.style ?? 'highlight',
      color: hl.color ?? 'yellow',
      tags: hl.tags ?? [],
      comments: (hl.comments ?? []).map((c) => ({
        id: c.id,
        type: c.type,
        content: c.content,
      })),
      isDoodle,
      ...(doodle?.imageAssetPath ? { imageAssetPath: doodle.imageAssetPath } : {}),
      ...(doodle?.absImagePath ? { absImagePath: doodle.absImagePath } : {}),
      ...(doodle?.ocrText ? { ocrText: doodle.ocrText } : {}),
      ...(hl.sourceKind ? { sourceKind: hl.sourceKind } : {}),
      created: hl.created,
    }
  })

  const totalComments = sortedHighlights.reduce((sum, h) => sum + (h.comments?.length ?? 0), 0)
  const channel: NoteOrganizeBundle['channel'] =
    doodleCandidates.length === 0
      ? 'text-only'
      : envStatus.tesseractAvailable
        ? 'vision-or-ocr'
        : 'vision-or-text-fallback'

  return {
    scope,
    ...(targetArchive
      ? {
          archive: {
            id: targetArchive.id,
            title: targetArchive.title,
            ...(targetArchive.author ? { author: targetArchive.author } : {}),
            itemType: targetArchive.itemType,
            notePath: targetArchive.notePath,
            progress: targetArchive.progress,
            readingStatus: targetArchive.readingStatus,
            ...(targetArchive.essenceDocPath ? { essenceDocPath: targetArchive.essenceDocPath } : {}),
            ...(targetArchive.essenceUpdatedAt ? { essenceUpdatedAt: targetArchive.essenceUpdatedAt } : {}),
            ...(targetArchive.essenceVisualChartId ? { essenceVisualChartId: targetArchive.essenceVisualChartId } : {}),
          },
        }
      : {}),
    mode,
    defaultVisualLayout: settings.defaultVisualLayout,
    saveBehavior: settings.saveBehavior,
    defaultTargets: settings.defaultTargets,
    enabledSymbols: settings.symbols.filter((s) => s.enabled !== false).map((s) => getLocalizedSymbolRule(s, locale)),
    judgmentRules: getLocalizedJudgmentRules(settings.judgmentRules, locale),
    envStatus,
    channel,
    stats: {
      totalCards: sortedHighlights.length,
      doodleCards: doodleCandidates.length,
      commentCount: totalComments,
      noiseCandidateCount: noiseCandidates.length,
      doodleNeedsCompletionCount: doodleCandidates.filter((d) => d.needsRightPageCompletion).length,
      ocrExtractedCount,
      unparsedImageCount,
    },
    noiseCandidates,
    doodleCandidates,
    highlights: items,
  }
}

export async function applyNoteOrganization(
  store: ReadingSpaceVaultStore,
  req: NoteOrganizeApplyRequest,
  locale: ResolvedLocaleId = 'zh-CN',
): Promise<NoteOrganizeApplyResult> {
  const result: NoteOrganizeApplyResult = {
    cleanedHighlightIds: [],
    enrichedHighlightIds: [],
    createdTodoIds: [],
    skippedReasons: [],
  }

  const allArchives = await store.listArchives()
  const archive = req.archiveId?.trim()
    ? allArchives.find((a) => a.id === req.archiveId!.trim())
    : undefined

  if (archive) {
    result.archiveId = archive.id
    result.archiveTitle = archive.title
  }

  const aiOrganizeTag = translate(locale, 'organizer.tags.aiOrganizeTag')

  // 1. Save Visual Essence Board (`kind: 'essence'`) into Visual Canvas
  let savedVisualChartId: string | undefined
  if (req.visualEssence?.widgetCode?.trim()) {
    const safeArc = (archive?.id || 'selection').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'selection'
    const chartId = `vchart-essence-${safeArc}-${Date.now().toString(36)}`
    const baseTags = Array.isArray(req.visualEssence.tags) ? req.visualEssence.tags : []
    const tags = Array.from(
      new Set([aiOrganizeTag, ...(req.visualEssence.layoutId ? [req.visualEssence.layoutId] : []), ...baseTags]),
    )
    const chart = await store.saveVisualChart({
      id: chartId,
      title:
        req.visualEssence.title?.trim() ||
        (archive
          ? translate(locale, 'organizer.service.defaultVisualTitleWithBook', { title: archive.title })
          : translate(locale, 'organizer.service.defaultVisualTitle')),
      summary: req.visualEssence.summary,
      kind: 'essence',
      widgetCode: req.visualEssence.widgetCode,
      tags,
      starred: true,
      sourceKind: 'chat_reply',
      ...(archive ? { linkedArchiveId: archive.id } : {}),
    })
    savedVisualChartId = chart.id
    result.visualChart = { id: chart.id, title: chart.title }
    if (archive) {
      await store.linkArchiveEssenceVisualChart(archive.id, chart.id)
    }
  }

  // 2. Save Structured Markdown Organized Document (Attached to Archive or Standalone if cross-book)
  if (req.markdownDoc?.content?.trim()) {
    if (archive) {
      const saved = await store.saveArchiveEssenceNote(archive.id, req.markdownDoc.content, {
        ...(savedVisualChartId ? { visualChartId: savedVisualChartId } : {}),
      })
      result.essenceDoc = {
        archiveId: archive.id,
        essenceDocPath: saved.essenceDocPath,
        title:
          req.markdownDoc.title?.trim() ||
          translate(locale, 'organizer.service.defaultDocTitleWithBook', { title: archive.title }),
        updatedAt: saved.updatedAt,
      }
    } else {
      const docTitle = req.markdownDoc.title?.trim() || translate(locale, 'organizer.service.defaultSelectionDocTitle')
      const created = await store.createOrUpdateArchiveDocument({
        title: docTitle,
        author: translate(locale, 'organizer.service.defaultDocAuthor'),
        itemType: 'markdown',
        content: req.markdownDoc.content,
        tags: Array.from(new Set([aiOrganizeTag, ...(req.markdownDoc.tags ?? [])])),
      })
      result.essenceDoc = {
        standaloneArchiveId: created.id,
        title: created.title,
        updatedAt: created.updatedAt,
      }
    }
  }

  // 3. Clean Confirmed Noise Highlight Cards (Strict Explicit Confirmation + Obsidian Guard)
  const cleanIds = Array.from(
    new Set((req.cleanHighlightIds ?? []).map((id) => String(id || '').trim()).filter(Boolean)),
  )
  if (cleanIds.length > 0) {
    if (!req.confirmCleanHighlights) {
      result.skippedReasons.push(
        translate(locale, 'organizer.service.skippedUnconfirmedClean', { count: cleanIds.length }),
      )
    } else {
      const cleaned: string[] = []
      for (const id of cleanIds) {
        const del = await store.deleteHighlight(id, {
          forbidExternalObsidianVault: true,
          recordWeReadTombstone: true,
        })
        if (del.deleted) cleaned.push(id)
      }
      result.cleanedHighlightIds = cleaned
    }
  }

  // 4. Enrich Highlight Cards (Append Doodle Transcriptions / Clean Tags / Optional Card Title)
  if (Array.isArray(req.enrichHighlights) && req.enrichHighlights.length > 0) {
    const allHighlights = await store.getAllHighlights({ limit: 5000 })
    const hlMap = new Map(allHighlights.map((h) => [h.id, h]))
    for (const patch of req.enrichHighlights) {
      const id = String(patch?.highlightId || '').trim()
      if (!id) continue
      const existing = hlMap.get(id)
      if (!existing) continue
      let mutated = false

      if (typeof patch.appendComment === 'string' && patch.appendComment.trim()) {
        const cleanComment = patch.appendComment.trim()
        const alreadyPresent = (existing.comments ?? []).some(
          (c) => c.content.trim() === cleanComment,
        )
        if (!alreadyPresent) {
          await store.addHighlightComment(id, cleanComment, 'ai')
          mutated = true
        }
      }

      const addTags = Array.isArray(patch.addTags)
        ? patch.addTags.map((t) => String(t || '').replace(/^#+/, '').trim()).filter(Boolean)
        : []
      if (addTags.length > 0) {
        await store.batchUpdateHighlights([id], { addTags })
        mutated = true
      }

      if (typeof patch.cardTitle === 'string' && patch.cardTitle.trim() && patch.cardTitle.trim() !== existing.cardTitle) {
        await store.upsertHighlight(
          {
            ...existing,
            cardTitle: patch.cardTitle.trim().slice(0, 80),
          },
          { preserveExistingComments: true, recordActivity: false },
        )
        mutated = true
      }

      if (mutated) {
        result.enrichedHighlightIds.push(id)
      }
    }
  }

  // 5. Convert □ Action Items to Reading Todos in Synapse/QuickNote
  if (Array.isArray(req.todos) && req.todos.length > 0) {
    const existingNotes = await store.listQuickNotes()
    const existingTodoTitles = new Set(
      existingNotes
        .filter((n) => n.kind === 'todo' && (!archive || n.linkedArchiveId === archive.id))
        .map((n) => n.title.trim().toLowerCase()),
    )
    const todoActionTag = translate(locale, 'organizer.tags.todoActionTag')
    for (const item of req.todos) {
      const title = String(item?.title || '').trim().slice(0, 120)
      const content = String(item?.content || title).trim()
      if (!title) continue
      if (existingTodoTitles.has(title.toLowerCase())) continue
      existingTodoTitles.add(title.toLowerCase())
      const savedTodo = await store.upsertQuickNote({
        clientNoteId: `qn-org-${randomUUID().slice(0, 10)}`,
        kind: 'todo',
        title,
        content,
        priority: item.priority ?? 'medium',
        tags: Array.from(new Set([todoActionTag, ...(item.tags ?? [])])).slice(0, 8),
        ...(archive ? { linkedArchiveId: archive.id } : {}),
      })
      result.createdTodoIds.push(savedTodo.clientNoteId)
    }
  }

  // 6. Optional Book MindMap Sync
  if (req.mindMap?.rootJson?.trim()) {
    const rawRoot = parseMindMapJsonResilient<MindMapNode>(
      req.mindMap.rootJson,
      translate(locale, 'organizer.service.mindMapJsonLabel'),
    )
    if (rawRoot && typeof rawRoot === 'object' && typeof rawRoot.text === 'string') {
      rawRoot.id ||= 'root'
      rawRoot.children = Array.isArray(rawRoot.children) ? rawRoot.children : []
      const savedMap = await store.saveMindMap({
        id: req.mindMap.id,
        title:
          req.mindMap.title?.trim() ||
          (archive
            ? translate(locale, 'organizer.service.defaultMindMapTitleWithBook', { title: archive.title })
            : rawRoot.text),
        description: req.mindMap.description,
        linkedArchiveId: archive?.id,
        root: rawRoot,
      })
      result.mindMap = { id: savedMap.id, title: savedMap.title }
    }
  }

  return result
}

/**
 * Pure dynamic skill provider factory for `readingspace-note-organizer` (decoupled from `@deepseek-ai/dsh-skill`
 * so both host `skill-provider.ts` and standalone unit tests exercise the exact same implementation).
 */
export function createNoteOrganizerSkillProvider(
  configMgr: ReadingSpaceConfigManager | undefined,
  options: {
    providerName: string
    resourceBase: { kind: 'directory'; path: string }
    locator: URL
    rank: number
  },
) {
  const resolveLocale = (): ResolvedLocaleId =>
    normalizeLocaleId(configMgr?.getConfig().language) ?? 'zh-CN'

  const buildCandidate = () => {
    const locale = resolveLocale()
    const settings = normalizeNoteOrganizerSettings(
      configMgr?.getConfig().noteOrganizer,
      DEFAULT_NOTE_ORGANIZER_SETTINGS,
    )
    const enabledCount = settings.symbols.filter((s) => s.enabled !== false).length
    const rawDefaultMode = settings.modes.find((m) => m.id === settings.defaultModeId) ?? settings.modes[0]
    const defaultModeTitle = rawDefaultMode
      ? getLocalizedModePreset(rawDefaultMode, locale).title
      : translate(locale, 'organizer.modes.symbolStructured.title')
    return {
      name: 'readingspace-note-organizer',
      description: `ReadingSpace AI note organizer (${enabledCount} active symbols, default mode: ${defaultModeTitle}). Use when cleaning duplicate/test highlights, transcribing WeRead doodles/PDF crops, producing Visual Note Boards + attached Markdown organized notes, or guiding the user to customize annotation symbols and organizing modes.`,
      invocation: {
        modelInvocable: true,
        userInvocable: true,
      },
      provider: options.providerName,
      source: 'bundled' as const,
      resourceBase: options.resourceBase,
      rank: options.rank,
      locator: options.locator,
    }
  }

  return {
    name: options.providerName,
    list: () => Promise.resolve([buildCandidate()]),
    async get() {
      const locale = resolveLocale()
      const candidate = buildCandidate()
      const settings = configMgr?.getConfig().noteOrganizer ?? DEFAULT_NOTE_ORGANIZER_SETTINGS
      return {
        name: candidate.name,
        description: candidate.description,
        invocation: candidate.invocation,
        provider: candidate.provider,
        source: candidate.source,
        resourceBase: options.resourceBase,
        content: renderNoteOrganizerSkill(settings, { locale }),
      }
    },
  }
}
