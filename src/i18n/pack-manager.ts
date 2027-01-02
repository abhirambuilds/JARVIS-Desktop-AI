// Prompt 213 — Consent-gated local language pack manager (SHA-256 check, disk check, cancel/rollback).
import type { LocaleId } from './contract.ts'

export type PackState = 'not-installed' | 'downloading' | 'verifying' | 'installed' | 'corrupted' | 'cancelled' | 'error'

export interface LanguagePackSpec {
  id: string
  locale: LocaleId
  role: 'asr' | 'tts' | 'ocr'
  provider: string
  version: string
  license: string
  sizeMb: number
  expectedSha256: string
  memoryBudgetMb: number
}

export class LanguagePackManager {
  private states = new Map<string, { state: PackState; installedSha256?: string; error?: string }>()
  private specs: LanguagePackSpec[]

  constructor(specs: LanguagePackSpec[]) {
    this.specs = specs
    for (const s of specs) this.states.set(s.id, { state: 'not-installed' })
  }

  getState(id: string) {
    return this.states.get(id) ?? { state: 'not-installed' as PackState }
  }

  install(
    id: string,
    opts: { consented: boolean; freeDiskMb: number; memoryFreeMb: number; actualSha256?: string; cancelled?: boolean },
  ): { ok: boolean; state: PackState; error?: string } {
    const spec = this.specs.find(s => s.id === id)
    if (!spec) return { ok: false, state: 'error', error: 'Unknown language pack.' }
    if (!opts.consented) return { ok: false, state: 'not-installed', error: 'Explicit user consent is required before downloading.' }
    if (opts.cancelled) {
      this.states.set(id, { state: 'cancelled' })
      return { ok: false, state: 'cancelled', error: 'Download cancelled. Existing packs unchanged.' }
    }
    if (opts.freeDiskMb < spec.sizeMb * 1.25) {
      this.states.set(id, { state: 'error', error: `Insufficient disk space (need ${(spec.sizeMb * 1.25).toFixed(0)} MB free).` })
      return { ok: false, state: 'error', error: this.states.get(id)!.error }
    }
    if (opts.memoryFreeMb < spec.memoryBudgetMb) {
      this.states.set(id, { state: 'error', error: `Insufficient RAM budget (need ${spec.memoryBudgetMb} MB free).` })
      return { ok: false, state: 'error', error: this.states.get(id)!.error }
    }
    if (!opts.actualSha256 || opts.actualSha256.toLowerCase() !== spec.expectedSha256.toLowerCase()) {
      this.states.set(id, { state: 'corrupted', error: 'SHA-256 verification failed. Rolled back safely.' })
      return { ok: false, state: 'corrupted', error: this.states.get(id)!.error }
    }
    this.states.set(id, { state: 'installed', installedSha256: opts.actualSha256 })
    return { ok: true, state: 'installed' }
  }

  remove(id: string): boolean {
    if (!this.states.has(id)) return false
    this.states.set(id, { state: 'not-installed' })
    return true
  }
}
