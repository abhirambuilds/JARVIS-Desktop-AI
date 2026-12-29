// Phase 11.08 voice navigation parser for the PDF & PPTX reading desk.

const WORD_NUMBERS: Record<string, number> = {
  one: 1, first: 1, two: 2, second: 2, three: 3, third: 3,
  four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6,
  seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9,
  ten: 10, tenth: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
}

export function parseNumber(raw: string): number | null {
  const s = raw.trim().toLowerCase()
  if (/^\d+$/.test(s)) return Number(s)
  if (s in WORD_NUMBERS) return WORD_NUMBERS[s]
  const parts = s.split(/[\s-]+/)
  if (parts.length === 2 && parts[0] === 'twenty' && parts[1] in WORD_NUMBERS) {
    return 20 + WORD_NUMBERS[parts[1]]
  }
  return null
}

export type ReaderCommand =
  | { kind: 'openNotes' }
  | { kind: 'closeNotes' }
  | { kind: 'goto'; page: number }
  | { kind: 'next' }
  | { kind: 'prev' }
  | { kind: 'find'; query: string }
  | { kind: 'occurrence'; index: number }
  | { kind: 'explain' }
  | { kind: 'readAloud' }
  | { kind: 'stop' }
  | { kind: 'repeat' }
  | { kind: 'zoomIn' }
  | { kind: 'zoomOut' }
  | { kind: 'zoomFit' }
  | { kind: 'prevSource' }
  | { kind: 'bookmark' }
  | { kind: 'undoSelect' }

export function parseReaderCommand(raw: string): ReaderCommand | null {
  const norm = raw.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!norm) return null
  if (/^(?:open|show) (?:notes|reader|reading desk|study notes|pdf reader)$/.test(norm)) return { kind: 'openNotes' }
  if (/^(?:close|hide|exit) (?:notes|reader|reading desk)$/.test(norm)) return { kind: 'closeNotes' }
  if (/^(?:next|forward) (?:page|slide)$/.test(norm)) return { kind: 'next' }
  if (/^(?:previous|prev|last|back) (?:page|slide)$/.test(norm)) return { kind: 'prev' }
  if (/^(?:previous source|back to previous|go back)$/.test(norm)) return { kind: 'prevSource' }
  if (/^explain (?:this|that|the selected) (?:line|equation|formula|slide|paragraph)$/.test(norm)) return { kind: 'explain' }
  if (/^read (?:it )?aloud|read this (?:page|slide|line)$/.test(norm)) return { kind: 'readAloud' }
  if (/^(?:stop|stop reading)$/.test(norm)) return { kind: 'stop' }
  if (/^(?:repeat|repeat that|say again)$/.test(norm)) return { kind: 'repeat' }
  if (/^zoom in$/.test(norm)) return { kind: 'zoomIn' }
  if (/^zoom out$/.test(norm)) return { kind: 'zoomOut' }
  if (/^(?:fit width|reset zoom|zoom fit)$/.test(norm)) return { kind: 'zoomFit' }
  if (/^(?:bookmark|bookmark this|add bookmark|save page)$/.test(norm)) return { kind: 'bookmark' }
  if (/^(?:undo selection|previous selection)$/.test(norm)) return { kind: 'undoSelect' }

  const goMatch = /^(?:go to |open |jump to )?(?:page|slide) ([a-z0-9 -]+)$/.exec(norm)
  if (goMatch) {
    const page = parseNumber(goMatch[1])
    if (page && page >= 1) return { kind: 'goto', page }
  }
  const occMatch = /^(?:the )?(\d+|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) (?:occurrence|match|one|result)$/.exec(norm)
  if (occMatch) {
    const idx = parseNumber(occMatch[1])
    if (idx && idx >= 1) return { kind: 'occurrence', index: idx }
  }
  const findMatch = /^(?:find|search for|locate) (.+)$/.exec(norm)
  if (findMatch && findMatch[1].trim()) return { kind: 'find', query: findMatch[1].trim() }
  return null
}

export interface SearchHit {
  page: number
  snippet: string
  index: number
}

/**
 * Find all occurrences of a query across document pages/slides.
 * Duplicate hits trigger explicit clarification ("Which occurrence?").
 */
export function findOccurrences(
  pages: { index: number; text: string }[],
  query: string,
): { hits: SearchHit[]; clarification: string } {
  const q = query.trim().toLowerCase()
  if (!q) return { hits: [], clarification: 'What word or equation should I search for?' }
  const hits: SearchHit[] = []
  for (const p of pages) {
    const low = p.text.toLowerCase()
    let from = 0
    while (hits.length < 25) {
      const pos = low.indexOf(q, from)
      if (pos < 0) break
      const start = Math.max(0, pos - 24)
      const end = Math.min(p.text.length, pos + q.length + 28)
      hits.push({
        page: p.index,
        snippet: p.text.slice(start, end).replace(/\s+/g, ' ').trim(),
        index: hits.length + 1,
      })
      from = pos + q.length
    }
  }
  if (hits.length === 0) return { hits, clarification: `No matches found for "${query}".` }
  if (hits.length === 1) return { hits, clarification: '' }
  const pagesSummary = hits.slice(0, 4).map(h => `#${h.index} (p.${h.page})`).join(', ')
  return {
    hits,
    clarification: `Found ${hits.length} occurrences of "${query}": ${pagesSummary}. Say which occurrence.`,
  }
}
