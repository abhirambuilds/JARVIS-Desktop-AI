// Prompt 243 — Grapheme-safe provisional vs stable live transcript refinement (no split Indic vowel marks!).
export interface TranscriptState {
  seq: number
  stable: string
  provisional: string
}

function splitClusters(s: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), x => x.segment)
  }
  return Array.from(s)
}

export function applyTranscriptRevision(
  prev: TranscriptState,
  incoming: { seq: number; text: string; final: boolean },
): TranscriptState {
  // Reject stale out-of-order revisions so text never jumps backward or duplicates.
  if (incoming.seq < prev.seq) return prev
  const normalized = incoming.text.normalize('NFC')
  if (incoming.final) {
    return { seq: incoming.seq, stable: normalized, provisional: '' }
  }
  const prevAll = splitClusters(prev.stable + prev.provisional)
  const nextAll = splitClusters(normalized)
  let lcp = 0
  while (lcp < prevAll.length && lcp < nextAll.length && prevAll[lcp] === nextAll[lcp]) lcp++
  const keepStable = Math.min(splitClusters(prev.stable).length, lcp)
  return {
    seq: incoming.seq,
    stable: nextAll.slice(0, keepStable).join(''),
    provisional: nextAll.slice(keepStable).join(''),
  }
}
