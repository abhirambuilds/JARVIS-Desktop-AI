// Prompt 218 — Personal vocabulary aliases for campus speech (zero permission escalation).
import type { LocaleId } from './contract.ts'

export interface VocabAlias {
  spoken: string
  canonical: string
  category: 'contact' | 'course' | 'term' | 'app'
  locale: LocaleId
}

export class PersonalVocabulary {
  private items: VocabAlias[] = []

  add(alias: VocabAlias): { ok: boolean; conflict?: VocabAlias } {
    const key = alias.spoken.normalize('NFC').toLowerCase().trim()
    if (!key || !alias.canonical.trim()) return { ok: false }
    const existing = this.items.find(i => i.spoken.toLowerCase() === key && i.locale === alias.locale && i.category !== alias.category)
    if (existing) return { ok: false, conflict: existing }
    this.items = this.items.filter(i => !(i.spoken.toLowerCase() === key && i.locale === alias.locale))
    this.items.push({ ...alias, spoken: key, canonical: alias.canonical.trim() })
    return { ok: true }
  }

  resolve(text: string, locale?: LocaleId): { matches: VocabAlias[]; ambiguous: boolean } {
    const low = text.normalize('NFC').toLowerCase().trim()
    const matches = this.items.filter(i => (!locale || i.locale === locale) && low.includes(i.spoken))
    const uniqueTargets = new Set(matches.map(m => `${m.category}:${m.canonical}`))
    return { matches, ambiguous: uniqueTargets.size > 1 }
  }

  forgetAll(): void {
    this.items = []
  }

  list(): VocabAlias[] {
    return [...this.items]
  }
}
