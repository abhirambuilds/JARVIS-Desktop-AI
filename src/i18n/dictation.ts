// Prompt 219 — Isolated multilingual dictation buffer with spoken punctuation, paragraph breaks & clause replacement.
export class MultilingualDictation {
  private clauses: string[] = []
  private active = false

  start(): void {
    this.active = true
  }

  stop(): void {
    this.active = false
  }

  isActive(): boolean {
    return this.active
  }

  appendSpoken(raw: string): string {
    const t = raw.normalize('NFC').trim()
    if (!t) return this.text()
    const replaceMatch = /^(?:replace last phrase with|చివరి వాక్యాన్ని మార్చు|கடைசி வாக்கியத்தை மாற்று)\s+(.+)$/i.exec(t)
    if (replaceMatch) {
      if (this.clauses.length) this.clauses[this.clauses.length - 1] = this.applyPunctuation(replaceMatch[1])
      return this.text()
    }
    if (/^(?:new paragraph|కొత్త పేరా|புதிய பத்தி)$/i.test(t)) {
      this.clauses.push('\n\n')
      return this.text()
    }
    this.clauses.push(this.applyPunctuation(t))
    return this.text()
  }

  private applyPunctuation(segment: string): string {
    return segment
      .replace(/\s+(?:at the rate|at sign)\s+/gi, '@')
      .replace(/\s+dot\s+/gi, '.')
      .replace(/\s+underscore\s+/gi, '_')
      .replace(/\s+comma\b/gi, ',')
      .replace(/\s+full stop\b/gi, '.')
      .replace(/\s+question mark\b/gi, '?')
  }

  text(): string {
    let out = ''
    for (const c of this.clauses) {
      if (c === '\n\n') out = out.trimEnd() + '\n\n'
      else out += (out && !out.endsWith('\n\n') ? ' ' : '') + c
    }
    return out
  }

  clear(): void {
    this.clauses = []
  }
}
