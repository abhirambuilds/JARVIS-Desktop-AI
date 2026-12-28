// Cinema-grade procedural Web Audio sci-fi foley & UI sound effects engine.
// Layered sub-bass impacts, filtered noise whooshes, detuned crystalline chimes,
// optical lock clicks, and soft dynamic compression — zero external downloads.

export type SfxKind =
  | 'wake'
  | 'listen'
  | 'command'
  | 'error'
  | 'interrupt'
  | 'haloEnter'
  | 'haloExit'
  | 'camOn'
  | 'camOff'
  | 'hover'
  | 'pinch'
  | 'launch'
  | 'boot'
  | 'deploy'

class SoundEffects {
  enabled = true
  private ctx: AudioContext | null = null
  private bus: AudioNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private lastHover = 0

  private ensure(): {ctx: AudioContext; out: AudioNode} | null {
    if (!this.enabled) return null
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const ctx = new AudioContext()
        const comp = ctx.createDynamicsCompressor()
        comp.threshold.value = -16
        comp.knee.value = 18
        comp.ratio.value = 6
        comp.attack.value = 0.004
        comp.release.value = 0.14
        const master = ctx.createGain()
        master.gain.value = 0.85
        comp.connect(master).connect(ctx.destination)
        this.ctx = ctx
        this.bus = comp
        // Shared 1.2s white noise buffer for airy whooshes & mechanical clicks.
        const len = Math.floor(ctx.sampleRate * 1.2)
        const buf = ctx.createBuffer(1, len, ctx.sampleRate)
        const data = buf.getChannelData(0)
        let seed = 918273
        for (let i = 0; i < len; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          data[i] = (seed / 4294967296) * 2 - 1
        }
        this.noiseBuffer = buf
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {})
      }
      return {ctx: this.ctx, out: this.bus!}
    } catch {
      return null
    }
  }

  private tone(
    ctx: AudioContext,
    out: AudioNode,
    type: OscillatorType,
    startHz: number,
    endHz: number,
    offset: number,
    duration: number,
    peakGain: number,
    detune = 0,
  ) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime + offset
    osc.type = type
    osc.detune.value = detune
    osc.frequency.setValueAtTime(Math.max(30, startHz), t)
    if (endHz !== startHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endHz), t + duration)
    }
    const attack = Math.min(0.018, duration * 0.25)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(peakGain, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain).connect(out)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }

  private whoosh(
    ctx: AudioContext,
    out: AudioNode,
    fromHz: number,
    toHz: number,
    offset: number,
    duration: number,
    peakGain: number,
    q = 2.6,
  ) {
    if (!this.noiseBuffer) return
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = q
    const t = ctx.currentTime + offset
    filter.frequency.setValueAtTime(Math.max(80, fromHz), t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, toHz), t + duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(peakGain, t + duration * 0.28)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    src.connect(filter).connect(gain).connect(out)
    src.start(t)
    src.stop(t + Math.min(duration + 0.03, 1.15))
  }

  play(kind: SfxKind) {
    const now = performance.now()
    if (kind === 'hover') {
      if (now - this.lastHover < 170) return
      this.lastHover = now
    }
    const node = this.ensure()
    if (!node) return
    const {ctx, out} = node
    switch (kind) {
      case 'wake':
        // Deep arc-reactor rise + crystalline shimmer fifth chord.
        this.tone(ctx, out, 'sine', 64, 128, 0, 0.34, 0.055)
        this.tone(ctx, out, 'triangle', 196, 392, 0.01, 0.28, 0.032)
        this.tone(ctx, out, 'sine', 587, 880, 0.07, 0.28, 0.026, -4)
        this.tone(ctx, out, 'sine', 587, 880, 0.07, 0.28, 0.022, 6)
        this.whoosh(ctx, out, 380, 2600, 0, 0.24, 0.026, 2.2)
        break
      case 'listen':
        // Crisp glassy dual-harmonic sonar chime.
        this.tone(ctx, out, 'sine', 740, 1108, 0, 0.09, 0.026)
        this.tone(ctx, out, 'triangle', 1480, 1480, 0.04, 0.12, 0.016)
        this.whoosh(ctx, out, 900, 2800, 0, 0.09, 0.014, 4.0)
        break
      case 'command':
        // Tactile futuristic double-confirm pulse.
        this.tone(ctx, out, 'triangle', 520, 680, 0, 0.065, 0.024)
        this.tone(ctx, out, 'sine', 880, 1175, 0.055, 0.12, 0.026)
        this.tone(ctx, out, 'sine', 1760, 1760, 0.055, 0.10, 0.010)
        break
      case 'launch':
        // Warp-engage whoosh + ascending harmonic lock.
        this.tone(ctx, out, 'sine', 96, 192, 0, 0.24, 0.044)
        this.whoosh(ctx, out, 280, 4200, 0, 0.26, 0.032, 1.9)
        this.tone(ctx, out, 'triangle', 392, 784, 0.04, 0.18, 0.028)
        this.tone(ctx, out, 'sine', 1046, 1568, 0.12, 0.20, 0.022)
        break
      case 'error':
        // Low muted cinema warning drop.
        this.tone(ctx, out, 'sawtooth', 190, 95, 0, 0.16, 0.016)
        this.tone(ctx, out, 'sine', 130, 72, 0.06, 0.22, 0.034)
        this.whoosh(ctx, out, 900, 220, 0, 0.20, 0.022, 2.0)
        break
      case 'interrupt':
        // Magnetic de-energize snap.
        this.whoosh(ctx, out, 3200, 320, 0, 0.14, 0.032, 3.0)
        this.tone(ctx, out, 'triangle', 680, 140, 0, 0.12, 0.026)
        break
      case 'haloEnter':
        // Signature deep Entity singularity drop + cobalt harmonic swell + radar ping.
        this.tone(ctx, out, 'sine', 118, 42, 0, 0.72, 0.078)
        this.tone(ctx, out, 'triangle', 146.8, 220, 0.05, 0.58, 0.024, -6)
        this.tone(ctx, out, 'sine', 293.6, 440, 0.08, 0.56, 0.022, 5)
        this.whoosh(ctx, out, 160, 2400, 0, 0.52, 0.030, 1.8)
        this.tone(ctx, out, 'sine', 1175, 1175, 0.30, 0.42, 0.018)
        break
      case 'haloExit':
        // Smooth optical retract power-down.
        this.whoosh(ctx, out, 2200, 180, 0, 0.36, 0.026, 2.2)
        this.tone(ctx, out, 'sine', 440, 96, 0, 0.34, 0.032)
        this.tone(ctx, out, 'sine', 112, 48, 0.06, 0.38, 0.044)
        break
      case 'camOn':
        // Mechanical iris aperture chirp + optical focus lock.
        this.whoosh(ctx, out, 1800, 4600, 0, 0.055, 0.026, 5.5)
        this.tone(ctx, out, 'triangle', 620, 1240, 0.04, 0.08, 0.020)
        this.tone(ctx, out, 'sine', 1480, 1480, 0.10, 0.14, 0.022)
        break
      case 'camOff':
        this.whoosh(ctx, out, 3800, 620, 0, 0.11, 0.020, 4.2)
        this.tone(ctx, out, 'sine', 780, 240, 0.02, 0.13, 0.022)
        break
      case 'hover':
        // Ultra-delicate holographic glass micro-tick.
        this.tone(ctx, out, 'sine', 1240, 1480, 0, 0.036, 0.011)
        break
      case 'pinch':
        // Tactile holo-lock click.
        this.whoosh(ctx, out, 2200, 5200, 0, 0.035, 0.018, 6.0)
        this.tone(ctx, out, 'triangle', 920, 1380, 0, 0.072, 0.024)
        this.tone(ctx, out, 'sine', 1840, 1840, 0.02, 0.06, 0.012)
        break
      case 'boot':
        // Subtle opening chapter lock resonance.
        this.tone(ctx, out, 'sine', 82, 164, 0, 0.24, 0.034)
        this.tone(ctx, out, 'sine', 659, 987, 0.04, 0.18, 0.015)
        this.whoosh(ctx, out, 420, 1900, 0, 0.16, 0.014, 3.5)
        break
      case 'deploy':
        // Workspace glass unfold shimmer.
        this.whoosh(ctx, out, 240, 3200, 0, 0.42, 0.026, 2.0)
        this.tone(ctx, out, 'sine', 330, 660, 0.02, 0.36, 0.022, -5)
        this.tone(ctx, out, 'sine', 494, 988, 0.08, 0.38, 0.020, 5)
        this.tone(ctx, out, 'triangle', 1318, 1318, 0.22, 0.32, 0.013)
        break
    }
  }

  dispose() {
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {})
    }
    this.ctx = null
    this.bus = null
    this.noiseBuffer = null
  }
}

export const sfx = new SoundEffects()
