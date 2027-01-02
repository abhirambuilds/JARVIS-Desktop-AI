// Prompt 267 — Cross-app choreography state requiring observed postconditions before animating completion.
export type ChoreoStepState = 'pending' | 'active' | 'launch-requested' | 'observed-ok' | 'failed' | 'blocked' | 'paused'

export interface ChoreoStep {
  id: string
  targetWindow: string
  label: string
  state: ChoreoStepState
}

export class ActionChoreographer {
  steps: ChoreoStep[] = []

  load(steps: Array<{ id: string; targetWindow: string; label: string }>): void {
    this.steps = steps.map(s => ({ ...s, state: 'pending' }))
  }

  requestLaunch(id: string): void {
    const s = this.steps.find(x => x.id === id)
    if (s) s.state = 'launch-requested' // Launch request alone NEVER marks observed-ok!
  }

  confirmObserved(id: string, matchedPostcondition: boolean): void {
    const s = this.steps.find(x => x.id === id)
    if (s) s.state = matchedPostcondition ? 'observed-ok' : 'failed'
  }

  pauseAt(id: string, reason: 'paused' | 'blocked' = 'paused'): void {
    const s = this.steps.find(x => x.id === id)
    if (s) s.state = reason
  }

  isWorkflowComplete(): boolean {
    return this.steps.length > 0 && this.steps.every(s => s.state === 'observed-ok')
  }
}
