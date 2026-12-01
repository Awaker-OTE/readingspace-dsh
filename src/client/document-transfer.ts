import type { ColorLabelsConfig } from '../core/types.ts'
import { rsApi } from './api.ts'
import { cleanExcerptForDisplay } from './reader/reader-typography.ts'
import { resolveColorToken, resolveStyleLabel } from './spaces/shared-styles.ts'

export function parseArchiveTags(value: string): string[] {
  return [...new Set(value.split(/[\s,，、]+/u).map((part) => part.replace(/^#+/, '')).filter(Boolean))]
}

export async function importLocalArchive(file: File, tags: string[], title?: string) {
  const ext = file.name.toLowerCase().split('.').at(-1)
  if (ext === 'pdf' || ext === 'epub') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(reader.error ?? new Error('无法读取所选文件'))
      reader.readAsDataURL(file)
    })
    return rsApi.importBinaryArchive({ fileName: file.name, base64Data: dataUrl.slice(dataUrl.indexOf(',') + 1), title, tags: ['本地导入', ext.toUpperCase(), ...tags] })
  }
  const content = await file.text()
  if (content.includes('◆') && (content.includes('个笔记') || content.includes('发表想法'))) return { weReadText: content }
  return rsApi.createArchive({
    title: title || file.name.replace(/\.(md|txt|markdown|html?)$/i, ''),
    itemType: 'markdown',
    content,
    tags: ['本地导入', ...tags],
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
  if (!doc.highlights.length && !doc.lookupMarks.length) throw new Error('当前文献暂无可导出的批注或查词记录')
  const lines = [
    `# 《${doc.title}》读书批注与词汇笔记`,
    '',
    `> 导出时间：${new Date().toLocaleString()} · 批注 ${doc.highlights.length} 条 · 查词 ${doc.lookupMarks.length} 条`,
    '',
  ]
  if (doc.highlights.length) {
    lines.push('## 一、精选划线与批注', '')
    highlights.forEach((highlight, index) => {
      const color = resolveColorToken(highlight.color, colorLabels)
      const page = highlight.pageNumber ?? highlight.meta?.pageStart
      const location = highlight.meta?.chapterTitle || (page ? `P.${page}` : '')
      const doodleBadge = highlight.meta?.imageAssetPath || highlight.meta?.wereadDoodleUrl ? ' · 涂鸦笔记' : ''
      lines.push(
        `### ${index + 1}. ${color.label} · ${resolveStyleLabel(highlight.style)}${doodleBadge}${location ? ` (${location})` : ''}`,
        '',
        ...(highlight.meta?.imageAssetPath ? [`![涂鸦笔记](${highlight.meta.imageAssetPath})`, ''] : []),
        `> ${cleanExcerptForDisplay(highlight.content).replace(/\n/g, '\n> ')}`,
        '',
      )
      for (const comment of highlight.comments ?? []) {
        const label = comment.type === 'ai' ? 'AI 解析' : comment.type === 'fusion' ? '速查融合' : '批注'
        lines.push(`- **${label}**：${comment.content}`)
      }
      if (highlight.comments?.length) lines.push('')
    })
  }
  if (doc.lookupMarks.length) {
    lines.push('## 二、本篇查词与术语留痕', '')
    for (const mark of doc.lookupMarks) {
      lines.push(`- **${mark.term}**：${mark.brief}${mark.sentence ? `\n  - 语境：*${mark.sentence}*` : ''}`)
    }
  }
  const filename = `读书笔记-${doc.title.slice(0, 24).replace(/[\\/:*?"<>|]/g, '_')}.md`
  downloadReadingSpaceFile(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }), filename)
  return filename
}
