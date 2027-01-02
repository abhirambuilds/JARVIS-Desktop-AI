// Return only a stable prefix of the cumulative stream, retaining whitespace
// so the next delta starts exactly where this clip ended.
// Avoid splitting inside abbreviations, decimals, equations, or code markers.

const ABBREV_END = /(?:^|\s)(?:dr|mr|mrs|ms|prof|st|jr|sr|vs|etc|fig|eq|approx|no|vol|e\.g|i\.e)\.$/i

export function isSpeakableStreamText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  // Never speak raw JSON, tool call envelopes, or unclosed code blocks.
  if (/^[\[{]/.test(trimmed) || trimmed.includes('```') || /"(?:tool|function|arguments)"\s*:/.test(trimmed)) {
    return false
  }
  return true
}

export function speechPrefix(text: string, first: boolean): string {
  if (!isSpeakableStreamText(text)) return ''
  const max = first ? 54 : 96
  const punct = /[.!?;:,]\s+/g
  let match: RegExpExecArray | null
  while ((match = punct.exec(text)) !== null) {
    const end = match.index + match[0].length
    if (end < 10) continue
    if (end > max) break
    const candidate = text.slice(0, match.index + 1).trimEnd()
    // Skip splits on common abbreviations ("Dr. Smith", "e.g. ohms") and trailing decimals/operators.
    if (ABBREV_END.test(candidate)) continue
    if (/\d\.$/.test(candidate) && /^\s*\d/.test(text.slice(match.index + 1))) continue
    return text.slice(0, end)
  }
  const words = first
    ? text.match(/^(?:\s*\S+\s+){4,7}(?=\S)/)?.[0]
    : text.match(/^(?:\s*\S+\s+){9,13}(?=\S)/)?.[0]
  if (!words) return ''
  // Avoid cutting right after or immediately before a dangling operator or incomplete decimal.
  const after = text.slice(words.length)
  if (/(?:[=+\-*/^<>]|(?:\d+\.))\s*$/.test(words) || /^[=+\-*/^<>](?:\s|$)/.test(after)) return ''
  return words.replace(
    /(?:a|an|the|to|of|in|on|at|for|and|or|but|with|is|are|was|were|that)\s+$/i,
    (tail, index) => (index > 0 && /\s/.test(words[index - 1]) ? '' : tail),
  )
}

export function splitSpeechSegments(text: string, maxLen = 118): string[] {
  const out: string[] = []
  let rem = text.trim()
  while (rem.length > maxLen) {
    let cut = -1
    const scan = /[.!?;:]\s+/g
    let m: RegExpExecArray | null
    while ((m = scan.exec(rem)) !== null) {
      if (m.index + 1 > maxLen - 6) break
      const prefix = rem.slice(0, m.index + 1)
      if (m.index > 34 && !ABBREV_END.test(prefix)) cut = m.index + 1
    }
    if (cut < 0) {
      const space = rem.lastIndexOf(' ', maxLen - 6)
      cut = space > 34 ? space : maxLen - 6
    }
    const piece = rem.slice(0, cut).trim()
    if (piece) out.push(piece)
    rem = rem.slice(cut).trimStart()
  }
  if (rem) out.push(rem)
  return out
}
