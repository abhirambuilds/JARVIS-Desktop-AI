// Prompt 245 & 246 — Clause-aware streaming reveal & honest phrase-level caption highlight.
export function revealStreamSlice(fullText: string, elapsedMs: number, complete: boolean, instantIfReady: boolean): string {
  if (complete || instantIfReady) return fullText
  // Never add artificial typewriter delay to short/ready answers.
  if (fullText.length <= 28) return fullText
  const approxChars = Math.max(28, Math.floor(elapsedMs * 0.14))
  if (approxChars >= fullText.length) return fullText
  // Snap backward to a whitespace boundary so words and equations stay intact.
  let cut = approxChars
  while (cut > 20 && !/\s/.test(fullText[cut])) cut--
  return fullText.slice(0, cut).trimEnd()
}

export interface CaptionPhrase {
  text: string
  startMs: number
  endMs: number
  verifiedWordTiming: boolean
}

export function buildPhraseCaptions(text: string, totalMs: number, speed = 1): CaptionPhrase[] {
  const parts = text.split(/(?<=[.!?।,;])\s+/).map(s => s.trim()).filter(Boolean)
  if (!parts.length) return []
  const effTotal = Math.max(200, totalMs / Math.max(0.5, speed))
  const totalLen = parts.reduce((s, p) => s + p.length, 0) || 1
  let cursor = 0
  return parts.map(p => {
    const dur = Math.round((p.length / totalLen) * effTotal)
    const entry: CaptionPhrase = { text: p, startMs: cursor, endMs: cursor + dur, verifiedWordTiming: false }
    cursor += dur
    return entry
  })
}
