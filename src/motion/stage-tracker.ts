// Prompt 244 — Observable per-turn processing stages (zero invented internal thoughts).
export type TurnStageId =
  | 'recognizing'
  | 'understanding'
  | 'looking-at-screen'
  | 'retrieving'
  | 'composing'
  | 'speaking'
  | 'waiting-approval'
  | 'interrupted'
  | 'failed'

export interface TurnStageEvent {
  stage: TurnStageId
  atMs: number
  detail?: string
}

export class TurnStageTracker {
  private events: TurnStageEvent[] = []
  private terminal = false

  reset(): void {
    this.events = []
    this.terminal = false
  }

  enter(stage: TurnStageId, atMs: number, detail?: string): boolean {
    if (this.terminal) return false
    this.events.push({ stage, atMs, detail })
    if (stage === 'interrupted' || stage === 'failed') this.terminal = true
    return true
  }

  collapseOnInterrupt(atMs: number): { collapsed: boolean; resumeContentAllowed: boolean; resumeActionAllowed: boolean } {
    const wasActive = this.events.length > 0 && !this.terminal
    if (!this.terminal) {
      this.events.push({ stage: 'interrupted', atMs })
      this.terminal = true
    }
    return {
      collapsed: wasActive,
      resumeContentAllowed: this.events.some(e => e.stage === 'speaking' || e.stage === 'composing'),
      resumeActionAllowed: false, // Never resume cancelled external actions!
    }
  }

  timeline(): TurnStageEvent[] {
    return [...this.events]
  }
}
