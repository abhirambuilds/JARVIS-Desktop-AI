// Prompt 264 — Verified equation step player with safe static fallback when term matching is uncertain.
export interface AlgebraStep {
  latexOrText: string
  unit?: string
  note: string
  verified: boolean
}

export interface StepMatch {
  fromStep: number
  toStep: number
  sharedTerms: string[]
  animated: boolean
  reason: string
}

const TERM_RE = /[A-Za-z][A-Za-z0-9_]*|\d+(?:\.\d+)?(?:\s*[μµmkKMG]?[ΩFAVHzWJs])?/g

export function matchEquationSteps(steps: AlgebraStep[]): StepMatch[] {
  const out: StepMatch[] = []
  for (let i = 0; i < steps.length - 1; i++) {
    const a = steps[i]
    const b = steps[i + 1]
    if (!a.verified || !b.verified) {
      out.push({ fromStep: i, toStep: i + 1, sharedTerms: [], animated: false, reason: 'unverified-step-static-fallback' })
      continue
    }
    const ta = new Set(a.latexOrText.match(TERM_RE) ?? [])
    const tb = new Set(b.latexOrText.match(TERM_RE) ?? [])
    const shared = [...ta].filter(x => tb.has(x))
    out.push({
      fromStep: i,
      toStep: i + 1,
      sharedTerms: shared,
      animated: shared.length > 0,
      reason: shared.length > 0 ? 'matched-terms' : 'no-shared-terms-static-fallback',
    })
  }
  return out
}
