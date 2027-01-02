// Batch 7 (161–170) — Optional Phone & Smart-Room Integration engine.
// All device operations stay strictly allowlisted & clearly labeled simulated when no provider is connected.

/** Prompt 163 — Non-sensitive reading-position QR payload (rejects creds, wrong version, oversized). */
export function encodeReadingQrPayload(rec: { docId: string; page: number; ratio: number }): { ok: boolean; payload?: string; error?: string } {
  if (!rec.docId || /(?:password|token|key|secret)/i.test(rec.docId)) return { ok: false, error: 'Sensitive identifier rejected.' }
  const payload = JSON.stringify({ v: 1, docId: rec.docId.slice(0, 64), page: Math.max(1, Math.floor(rec.page)), ratio: Math.min(1, Math.max(0, Number(rec.ratio.toFixed(3)))) })
  if (payload.length > 256) return { ok: false, error: 'QR payload exceeds limit.' }
  return { ok: true, payload }
}

export function decodeReadingQrPayload(raw: string, expectedDocId?: string): { ok: boolean; data?: { docId: string; page: number; ratio: number }; error?: string } {
  try {
    const obj = JSON.parse(raw)
    if (obj?.v !== 1 || typeof obj.docId !== 'string' || typeof obj.page !== 'number') return { ok: false, error: 'Unsupported QR version.' }
    if (expectedDocId && obj.docId !== expectedDocId) return { ok: false, error: 'Document mismatch.' }
    return { ok: true, data: { docId: obj.docId, page: obj.page, ratio: obj.ratio ?? 0 } }
  } catch { return { ok: false, error: 'Malformed QR payload.' } }
}

/** Prompt 164 — Scoped presentation remote gate (no generic keyboard injection). */
const ALLOWED_REMOTE = new Set(['next', 'previous', 'blank', 'end'])
export function acceptRemoteCommand(paired: boolean, revoked: boolean, sessionId: string, event: { sessionId: string; cmd: string }): { accepted: boolean; reason: string } {
  if (!paired) return { accepted: false, reason: 'unpaired' }
  if (revoked) return { accepted: false, reason: 'revoked' }
  if (event.sessionId !== sessionId) return { accepted: false, reason: 'stale-session' }
  if (!ALLOWED_REMOTE.has(event.cmd)) return { accepted: false, reason: 'disallowed-command' }
  return { accepted: true, reason: 'ok' }
}

/** Prompt 165 — Cross-device short copy pickup with sensitive block & expiry. */
export function prepareCopyPickup(text: string, ttlSec = 120, now = Date.now()): { ok: boolean; expiresAt?: number; error?: string } {
  if (!text.trim()) return { ok: false, error: 'Nothing selected.' }
  if (/(?:sk-|gsk_|password|private key)/i.test(text)) return { ok: false, error: 'Sensitive text cannot be encoded for transfer.' }
  return { ok: true, expiresAt: now + ttlSec * 1000 }
}

/** Prompt 168 — Lights-only scene validator (rejects locks, cameras, alarms, appliances). */
export function validateLightScene(entities: Array<{ id: string; domain: string }>): { ok: boolean; blocked: string[] } {
  const blocked = entities.filter(e => e.domain !== 'light').map(e => e.id)
  return { ok: blocked.length === 0, blocked }
}

/** Prompt 169 — Energy calculation handling meter resets (100 W × 2 h = 0.2 kWh). */
export function computeEnergyKwh(samples: Array<{ tHours: number; powerW: number }>): { kWh: number; intervals: number } {
  let kWh = 0
  let intervals = 0
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].tHours - samples[i - 1].tHours
    if (dt <= 0) continue // skip meter/clock reset backwards jump
    const avgW = (samples[i].powerW + samples[i - 1].powerW) / 2
    if (avgW >= 0) { kWh += (avgW * dt) / 1000; intervals++ }
  }
  return { kWh: Number(kWh.toFixed(6)), intervals }
}

/** Prompt 170 — Hysteresis + cooldown + quiet-hours ambient noise notifier (no raw audio). */
export class NoiseAlertGate {
  private lastAlertAt = -Infinity
  private active = false
  evaluate(db: number, nowSec: number, opts: { highDb: number; lowDb: number; cooldownSec: number; quietHours: boolean }): boolean {
    if (opts.quietHours) return false
    if (this.active && db <= opts.lowDb) { this.active = false; return false }
    if (!this.active && db >= opts.highDb && nowSec - this.lastAlertAt >= opts.cooldownSec) {
      this.active = true
      this.lastAlertAt = nowSec
      return true
    }
    return false
  }
}
