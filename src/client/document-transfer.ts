import type { ColorLabelsConfig } from '../core/types.ts'
import { formatDate, getResolvedLocale, translate } from '../i18n/index.ts'
import { rsApi } from './api.ts'
import { cleanExcerptForDisplay } from './reader/reader-typography.ts'
import { resolveColorToken, resolveStyleLabel } from './spaces/shared-styles.ts'

export function parseArchiveTags(value: string): string[] {
  return [...new Set(value.split(/[\s,，、]+/u).map((part) => part.replace(/^#+/, '')).filter(Boolean))]
}

export async function importLocalArchive(file: File, tags: string[], title?: string) {
  const locale = getResolvedLocale()
  const localImportTag = translate(locale, 'archive.source.localImport')
  const ext = file.name.toLowerCase().split('.').at(-1)
  if (ext === 'pdf' || ext === 'epub') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(reader.error ?? new Error(translate(locale, 'archive.exportNotes.readFileFailed')))
      reader.readAsDataURL(file)
    })
    return rsApi.importBinaryArchive({
      fileName: file.name,
      base64Data: dataUrl.slice(dataUrl.indexOf(',') + 1),
      title,
      tags: [localImportTag, ext.toUpperCase(), ...tags],
    })
  }
  const content = await file.text()
  // i18n-ignore: WeRead official Chinese export format signature markers
  if (content.includes('◆') && (content.includes('个笔记') || content.includes('发表想法'))) return { weReadText: content }
  return rsApi.createArchive({
    title: title || file.name.replace(/\.(md|txt|markdown|html?)$/i, ''),
    itemType: 'markdown',
    content,
    tags: [localImportTag, ...tags],
  })
}

export function downloadReadingSpaceFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function downloadBookNotes(
  doc: Pick<Awaited<ReturnType<typeof rsApi.readDocument>>, 'title' | 'highlights' | 'lookupMarks'>,
  colorLabels: ColorLabelsConfig,
  highlights = doc.highlights,
): string {
  const locale = getResolvedLocale()
  if (!doc.highlights.length && !doc.lookupMarks.length) {
    throw new Error(translate(locale, 'archive.exportNotes.emptyError'))
  }
  const exportedTime = formatDate(locale, new Date(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const lines = [
    translate(locale, 'archive.exportNotes.heading', { title: doc.title }),
    '',
    translate(locale, 'archive.exportNotes.metaLine', {
      time: exportedTime,
      highlights: doc.highlights.length,
      lookups: doc.lookupMarks.length,
    }),
    '',
  ]
  if (doc.highlights.length) {
    lines.push(translate(locale, 'archive.exportNotes.highlightsHeading'), '')
    highlights.forEach((highlight, index) => {
      const color = resolveColorToken(highlight.color, colorLabels)
      const page = highlight.pageNumber ?? highlight.meta?.pageStart
      const location = highlight.meta?.chapterTitle || (page ? `P.${page}` : '')
      const doodleBadge =
        highlight.meta?.imageAssetPath || highlight.meta?.wereadDoodleUrl
          ? translate(locale, 'archive.exportNotes.doodleBadge')
          : ''
      lines.push(
        `### ${index + 1}. ${color.label} · ${resolveStyleLabel(highlight.style)}${doodleBadge}${location ? ` (${location})` : ''}`,
        '',
        ...(highlight.meta?.imageAssetPath
          ? [`![${translate(locale, 'archive.exportNotes.doodleAlt')}](${highlight.meta.imageAssetPath})`, '']
          : []),
        `> ${cleanExcerptForDisplay(highlight.content).replace(/\n/g, '\n> ')}`,
        '',
      )
      for (const comment of highlight.comments ?? []) {
        const label =
          comment.type === 'ai'
            ? translate(locale, 'archive.comments.typeAi')
            : comment.type === 'fusion'
              ? translate(locale, 'archive.comments.typeFusion')
              : translate(locale, 'archive.comments.typeManual')
        lines.push(translate(locale, 'archive.exportNotes.commentLine', { label, content: comment.content }))
      }
      if (highlight.comments?.length) lines.push('')
    })
  }
  if (doc.lookupMarks.length) {
    lines.push(translate(locale, 'archive.exportNotes.lookupsHeading'), '')
    for (const mark of doc.lookupMarks) {
      const ctx = mark.sentence
        ? translate(locale, 'archive.exportNotes.lookupContextLine', { sentence: mark.sentence })
        : ''
      lines.push(`${translate(locale, 'archive.exportNotes.lookupLine', { term: mark.term, brief: mark.brief })}${ctx}`)
    }
  }
  const filename = `${translate(locale, 'archive.exportNotes.filePrefix')}-${doc.title.slice(0, 24).replace(/[\\/:*?"<>|]/g, '_')}.md`
  downloadReadingSpaceFile(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }), filename)
  return filename
}
