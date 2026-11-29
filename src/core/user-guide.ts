export function readGuideSections(markdown: string) {
  const headings = [...markdown.matchAll(/^(#{1,3}) ([^\r\n]+)\r?$/gm)]
  return headings.flatMap((heading, index) => {
    if (heading[1] !== '###') return []
    const title = heading[2].trim()
    const start = heading.index + heading[0].length
    const body = markdown.slice(start, headings[index + 1]?.index).trim()
    const keywords = /^\[rs-help-keywords\]: # "([^"\r\n]+)"\r?\n/.exec(body)
    return [{
      title,
      keywords: keywords?.[1].split(' | ') ?? [],
      markdown: keywords ? body.slice(keywords[0].length).trimStart() : body,
    }]
  })
}

function normalizeSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function findGuideSections(sections: ReturnType<typeof readGuideSections>, question: string) {
  const query = normalizeSearch(question.slice(0, 240))
  if (query.length < 2) return []

  return sections
    .map((section) => {
      const terms = [section.title, ...section.keywords].map(normalizeSearch)
      const scores = terms.filter((term) => term.length >= 2).map((term) => {
        if (term === query) return 100
        if (query.includes(term)) return 2 * term.length
        return term.includes(query) ? query.length : 0
      })
      return { section, score: Math.max(0, ...scores) }
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ section }) => section)
}
