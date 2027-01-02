// Batch 1 (101–110) — Searchable Lecture Classroom engine.
// Pure local TypeScript module: zero network calls, zero script execution, strict HTML escaping.

export interface TranscriptCue {
  id: string
  start: number // seconds
  end: number   // seconds
  text: string
  speaker?: string
  uncertain?: boolean
}

export interface LectureRecord {
  id: string
  title: string
  duration: number
  cues: TranscriptCue[]
  secondaryCues?: TranscriptCue[]
  secondaryLang?: string
  slides?: SlideFrame[]
}

export interface SlideChange {
  id: string
  index: number
  time: number
  label: string
  signature: string
  isRepeat: boolean
  firstAppearanceId?: string
}

export interface SlideFrame {
  time: number
  label: string
  pixels: Uint8Array | number[] // grayscale luminance samples (width * height)
  width: number
  height: number
}

export interface Chapter {
  id: string
  start: number
  end: number
  title: string
  edited?: boolean
  preview: string
}

export interface DoubtBookmark {
  id: string
  lectureId: string
  time: number
  question: string
  context: string
  slideRef: string
  status: 'open' | 'resolved'
  createdAt: number
}

export interface SpeedSegment {
  start: number
  end: number
  speed: number
  reason: 'speech' | 'formula' | 'silence' | 'board'
}

export interface QaPair {
  questionCueId: string
  answerCueId: string
  start: number
  question: string
  answer: string
  uncertain: boolean
}

export interface NormalizedRect {
  x: number
  y: number
  w: number
  h: number
}

const FORMULA_RE = /(?:[=∫∑√∂∆Ωμ±×÷^]|d[a-zA-Z]\/d[a-zA-Z]|\b(?:sin|cos|tan|log|lim|flux|slip|torque|omega|voltage|current|equation|derive|formula)\b)/i

export function formatTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? Math.floor(sec) : 0)
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  const s = safe % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function parseTimestamp(raw: string): number | null {
  const m = /^(?:(\d+):)?(\d{2}):(\d{2})[,.](\d{3})$/.exec(raw.trim())
  if (!m) return null
  const h = m[1] ? Number(m[1]) : 0
  const min = Number(m[2])
  const s = Number(m[3])
  const ms = Number(m[4])
  if (min > 59 || s > 59) return null
  return h * 3600 + min * 60 + s + ms / 1000
}

/** Prompt 101 — Parse SRT or WebVTT subtitles safely, skipping malformed blocks. */
export function parseSrtOrVtt(raw: string): { cues: TranscriptCue[]; skipped: number } {
  const normalized = raw.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '')
  const body = normalized.replace(/^WEBVTT[^\n]*\n+/i, '')
  const blocks = body.split(/\n{2,}/)
  const cues: TranscriptCue[] = []
  let skipped = 0
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean)
    if (!lines.length) continue
    if (/^NOTE\b/i.test(lines[0])) continue
    let timeIdx = lines.findIndex(l => l.includes('-->'))
    if (timeIdx < 0) { skipped++; continue }
    const parts = lines[timeIdx].split('-->')
    if (parts.length !== 2) { skipped++; continue }
    const start = parseTimestamp(parts[0].trim())
    const end = parseTimestamp(parts[1].trim().split(/\s+/)[0])
    if (start === null || end === null || end <= start) { skipped++; continue }
    const text = lines.slice(timeIdx + 1).join(' ').replace(/<[^>]{0,80}>/g, '').trim()
    if (!text) { skipped++; continue }
    // Optional speaker prefix like "[Speaker A] ..." or "Speaker 1: ..."
    const spk = /^(?:\[([^\]]{1,30})\]\s*|(Speaker\s+\w+):\s*)(.+)$/i.exec(text)
    cues.push({
      id: `cue-${cues.length + 1}`,
      start,
      end,
      text: spk ? spk[3].trim() : text,
      ...(spk ? { speaker: (spk[1] || spk[2]).trim() } : {}),
    })
  }
  cues.sort((a, b) => a.start - b.start || a.end - b.end)
  return { cues, skipped }
}

/** Prompt 101 — Find active cue index at monotonic playback time. */
export function activeSegmentAt(cues: TranscriptCue[], timeSec: number): number {
  if (!cues.length || !Number.isFinite(timeSec)) return -1
  let lo = 0, hi = cues.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const c = cues[mid]
    if (timeSec < c.start) hi = mid - 1
    else if (timeSec > c.end) lo = mid + 1
    else return mid
  }
  return -1
}

export interface SearchHit {
  lectureId: string
  lectureTitle: string
  cueId: string
  start: number
  end: number
  playFrom: number
  excerpt: string
}

/** Prompt 102 — Cross-recording transcript search (never fabricates absent matches). */
export function searchLectures(lectures: LectureRecord[], query: string): SearchHit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const hits: SearchHit[] = []
  for (const lec of lectures) {
    for (const cue of lec.cues) {
      if (cue.text.toLowerCase().includes(needle)) {
        hits.push({
          lectureId: lec.id,
          lectureTitle: lec.title,
          cueId: cue.id,
          start: cue.start,
          end: cue.end,
          playFrom: Math.max(0, cue.start - 10),
          excerpt: cue.text.slice(0, 180),
        })
      }
    }
  }
  return hits
}

function frameDiffAndSig(a: SlideFrame, b: SlideFrame, mask?: NormalizedRect): { diff: number; sig: string } {
  const w = Math.min(a.width, b.width)
  const h = Math.min(a.height, b.height)
  let sum = 0
  let count = 0
  const bins: number[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask) {
        const nx = (x + 0.5) / w
        const ny = (y + 0.5) / h
        if (nx >= mask.x && nx <= mask.x + mask.w && ny >= mask.y && ny <= mask.y + mask.h) continue
      }
      const idx = y * a.width + x
      const vb = b.pixels[y * b.width + x] ?? 0
      sum += Math.abs((a.pixels[idx] ?? 0) - vb)
      count++
      if (bins.length < 16 && ((y * w + x) % Math.max(1, Math.floor((w * h) / 16)) === 0)) {
        bins.push(Math.round(vb / 16))
      }
    }
  }
  return { diff: count ? sum / count : 0, sig: bins.map(v => v.toString(16)).join('') }
}

/** Prompt 103 — Detect stable slide changes while masking webcam overlay & ignoring cursor jitter/fades. */
export function detectSlideChanges(
  frames: SlideFrame[],
  options: { mask?: NormalizedRect; changeThreshold?: number; stableThreshold?: number; minStableFrames?: number } = {},
): { unique: SlideChange[]; repeats: SlideChange[] } {
  const changeThreshold = options.changeThreshold ?? 14
  const stableThreshold = options.stableThreshold ?? 4.5
  const minStableFrames = options.minStableFrames ?? 2
  const unique: SlideChange[] = []
  const repeats: SlideChange[] = []
  if (!frames.length) return { unique, repeats }

  const seenSig = new Map<string, SlideChange>()
  const firstSig = frameDiffAndSig(frames[0], frames[0], options.mask).sig
  const firstEntry: SlideChange = {
    id: 'slide-1',
    index: 1,
    time: frames[0].time,
    label: frames[0].label,
    signature: firstSig,
    isRepeat: false,
  }
  unique.push(firstEntry)
  seenSig.set(firstSig, firstEntry)

  let lastCommitted = frames[0]
  let stableCount = 0
  let candidate: SlideFrame | null = null

  for (let i = 1; i < frames.length; i++) {
    const cur = frames[i]
    const prev = frames[i - 1]
    const fromCommitted = frameDiffAndSig(lastCommitted, cur, options.mask)
    const fromPrev = frameDiffAndSig(prev, cur, options.mask)
    if (fromCommitted.diff >= changeThreshold) {
      if (candidate && fromPrev.diff <= stableThreshold) {
        stableCount++
      } else {
        // First frame showing a new layout (or mid-fade step): start tracking stability from here.
        candidate = cur
        stableCount = 1
      }
      if (stableCount >= minStableFrames) {
        const sig = fromCommitted.sig
        const existing = seenSig.get(sig)
        if (existing) {
          repeats.push({
            id: `repeat-${repeats.length + 1}`,
            index: existing.index,
            time: candidate.time,
            label: candidate.label,
            signature: sig,
            isRepeat: true,
            firstAppearanceId: existing.id,
          })
        } else {
          const next: SlideChange = {
            id: `slide-${unique.length + 1}`,
            index: unique.length + 1,
            time: candidate.time,
            label: candidate.label,
            signature: sig,
            isRepeat: false,
          }
          unique.push(next)
          seenSig.set(sig, next)
        }
        lastCommitted = candidate
        candidate = null
        stableCount = 0
      }
    } else {
      candidate = null
      stableCount = 0
    }
  }
  return { unique, repeats }
}

/** Prompt 104 — Fuse pauses, slide changes and cues into non-overlapping editable chapters. */
export function generateChapters(
  duration: number,
  cues: TranscriptCue[],
  slides: SlideChange[] = [],
  existing: Chapter[] = [],
  minGapSec = 6,
): Chapter[] {
  const safeDur = Math.max(duration, cues.at(-1)?.end ?? 0, 1)
  const starts = new Set<number>([0])
  for (const s of slides) {
    if (s.time > 2 && s.time < safeDur - 2) starts.add(Math.floor(s.time))
  }
  for (let i = 1; i < cues.length; i++) {
    if (cues[i].start - cues[i - 1].end >= minGapSec && cues[i].start < safeDur - 2) {
      starts.add(Math.floor(cues[i].start))
    }
  }
  const ordered = [...starts].sort((a, b) => a - b)
  const editedMap = new Map<number, string>()
  for (const ch of existing) {
    if (ch.edited) editedMap.set(Math.floor(ch.start), ch.title)
  }
  return ordered.map((start, idx) => {
    const end = idx + 1 < ordered.length ? ordered[idx + 1] : safeDur
    const firstCue = cues.find(c => c.start >= start && c.start < end) ?? cues[0]
    const slide = slides.find(s => Math.abs(s.time - start) <= 2)
    const editedTitle = editedMap.get(start)
    const autoTitle = slide?.label || (firstCue ? firstCue.text.slice(0, 42) : `Part ${idx + 1}`)
    return {
      id: `ch-${idx + 1}`,
      start,
      end,
      title: editedTitle ?? autoTitle,
      edited: Boolean(editedTitle),
      preview: firstCue?.text.slice(0, 110) ?? '',
    }
  })
}

export function splitChapter(chapters: Chapter[], id: string, atSec: number): Chapter[] {
  const idx = chapters.findIndex(c => c.id === id)
  if (idx < 0) return chapters
  const target = chapters[idx]
  if (atSec <= target.start + 1 || atSec >= target.end - 1) return chapters
  const left: Chapter = { ...target, end: atSec }
  const right: Chapter = {
    id: `${target.id}-b`,
    start: atSec,
    end: target.end,
    title: `${target.title} (part 2)`,
    edited: true,
    preview: target.preview,
  }
  return [...chapters.slice(0, idx), left, right, ...chapters.slice(idx + 1)]
}

export function mergeChapters(chapters: Chapter[], firstId: string): Chapter[] {
  const idx = chapters.findIndex(c => c.id === firstId)
  if (idx < 0 || idx + 1 >= chapters.length) return chapters
  const merged: Chapter = {
    ...chapters[idx],
    end: chapters[idx + 1].end,
    edited: true,
  }
  return [...chapters.slice(0, idx), merged, ...chapters.slice(idx + 2)]
}

/** Prompt 105 — Doubt bookmarks (records nothing until explicit add). */
export class DoubtStore {
  items: DoubtBookmark[] = []
  private seq = 0

  add(lectureId: string, time: number, question: string, cues: TranscriptCue[], slideRef = 'Slide 1', now = Date.now()): DoubtBookmark {
    const context = cues
      .filter(c => c.end >= Math.max(0, time - 10) && c.start <= time)
      .map(c => c.text)
      .join(' ')
      .slice(0, 400)
    const entry: DoubtBookmark = {
      id: `doubt-${++this.seq}`,
      lectureId,
      time: Math.max(0, time),
      question: question.trim() || 'Clarify this step',
      context,
      slideRef,
      status: 'open',
      createdAt: now,
    }
    this.items = [entry, ...this.items]
    return entry
  }

  setStatus(id: string, status: 'open' | 'resolved'): void {
    this.items = this.items.map(d => (d.id === id ? { ...d, status } : d))
  }

  toJSON(): string {
    return JSON.stringify(this.items)
  }

  static fromJSON(raw: string): DoubtStore {
    const store = new DoubtStore()
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        store.items = parsed.filter(d => d && typeof d.id === 'string' && typeof d.time === 'number' && (d.status === 'open' || d.status === 'resolved'))
        store.seq = store.items.length
      }
    } catch { /* ignore corrupt store */ }
    return store
  }
}

/** Prompt 106 — Strictly bound tutor context to cues <= frozenAt (never leaks later slides/derivations). */
export function buildBoundedTutorContext(cues: TranscriptCue[], frozenAt: number, slideLabel: string, windowSec = 45): {
  excerpt: string
  citations: string[]
  resumeAt: number
} {
  const from = Math.max(0, frozenAt - windowSec)
  const visible = cues.filter(c => c.start >= from && c.start <= frozenAt)
  const citations = visible.map(c => `[${formatTime(c.start)}–${formatTime(Math.min(c.end, frozenAt))}]`)
  const excerpt = visible.map(c => `[${formatTime(c.start)}] ${c.text}`).join('\n')
  return {
    excerpt: `Slide: ${slideLabel}\n${excerpt}`.trim(),
    citations,
    resumeAt: Math.max(0, frozenAt),
  }
}

/** Prompt 107 — Bilingual caption pairing with equation/glossary lock & honest missing-model flag. */
export interface BilingualRow {
  start: number
  end: number
  primary: string
  secondary: string
  missingSecondary: boolean
  glossaryHits: string[]
}

export function pairBilingualCaptions(
  primary: TranscriptCue[],
  secondary: TranscriptCue[],
  glossary: Record<string, string> = {},
  options: { secondaryInstalled?: boolean } = {},
): { rows: BilingualRow[]; modelStatus: 'paired-track' | 'missing-model' | 'ready' } {
  const keys = Object.keys(glossary).filter(Boolean)
  const rows = primary.map(cue => {
    const match = secondary.find(s => Math.min(s.end, cue.end) - Math.max(s.start, cue.start) > 0.25)
    const hits = keys.filter(k => cue.text.toLowerCase().includes(k.toLowerCase()))
    return {
      start: cue.start,
      end: cue.end,
      primary: cue.text,
      secondary: match ? match.text : '',
      missingSecondary: !match,
      glossaryHits: hits,
    }
  })
  if (!secondary.length && !options.secondaryInstalled) {
    return { rows, modelStatus: 'missing-model' }
  }
  return { rows, modelStatus: secondary.length ? 'paired-track' : 'ready' }
}

/** Prompt 108 — Smart playback speed map (never skips silent slide changes / board derivations). */
export function buildSmartSpeedMap(
  duration: number,
  cues: TranscriptCue[],
  slides: SlideChange[] = [],
  options: { speechSpeed?: number; formulaSpeed?: number; silenceSpeed?: number; minSilenceSec?: number } = {},
): { segments: SpeedSegment[]; savedSec: number } {
  const speechSpeed = Math.min(2.25, Math.max(0.75, options.speechSpeed ?? 1.25))
  const formulaSpeed = Math.min(1.1, Math.max(0.65, options.formulaSpeed ?? 0.85))
  const silenceSpeed = Math.min(3.0, Math.max(1.0, options.silenceSpeed ?? 2.2))
  const minSilenceSec = options.minSilenceSec ?? 2.0

  const segments: SpeedSegment[] = []
  let cursor = 0
  for (const cue of cues) {
    if (cue.start - cursor >= minSilenceSec) {
      const hasBoardChange = slides.some(s => s.time >= cursor && s.time <= cue.start)
      segments.push({
        start: cursor,
        end: cue.start,
        speed: hasBoardChange ? 1.0 : silenceSpeed,
        reason: hasBoardChange ? 'board' : 'silence',
      })
    } else if (cue.start > cursor) {
      segments.push({ start: cursor, end: cue.start, speed: 1.0, reason: 'speech' })
    }
    const isFormula = FORMULA_RE.test(cue.text)
    segments.push({
      start: cue.start,
      end: Math.max(cue.start + 0.1, cue.end),
      speed: isFormula ? formulaSpeed : speechSpeed,
      reason: isFormula ? 'formula' : 'speech',
    })
    cursor = Math.max(cursor, cue.end)
  }
  if (duration > cursor) {
    const hasBoardChange = slides.some(s => s.time >= cursor && s.time <= duration)
    segments.push({ start: cursor, end: duration, speed: hasBoardChange ? 1.0 : silenceSpeed, reason: hasBoardChange ? 'board' : 'silence' })
  }
  const effective = segments.reduce((acc, s) => acc + (s.end - s.start) / s.speed, 0)
  return { segments, savedSec: Math.max(0, Number((duration - effective).toFixed(2))) }
}

/** Prompt 109 — Anonymous speaker lanes, manual merge/role mapping & Q&A pair grouping. */
export function buildSpeakerQa(
  cues: TranscriptCue[],
  roles: Record<string, 'lecturer' | 'student' | 'unknown'> = {},
): { lanes: string[]; pairs: QaPair[] } {
  const marked = cues.map((cue, i) => {
    const prev = i > 0 ? cues[i - 1] : null
    const overlap = prev !== null && cue.start < prev.end - 0.15
    return { ...cue, speaker: overlap ? undefined : (cue.speaker || 'Speaker A'), uncertain: overlap }
  })
  const laneSet = new Set<string>()
  for (const c of marked) if (c.speaker) laneSet.add(c.speaker)
  const pairs: QaPair[] = []
  for (let i = 0; i < marked.length; i++) {
    const c = marked[i]
    const role = c.speaker ? (roles[c.speaker] ?? 'unknown') : 'unknown'
    if ((role === 'student' || c.text.trim().endsWith('?')) && i + 1 < marked.length) {
      const ans = marked[i + 1]
      pairs.push({
        questionCueId: c.id,
        answerCueId: ans.id,
        start: c.start,
        question: c.text,
        answer: ans.text,
        uncertain: Boolean(c.uncertain || ans.uncertain || role === 'unknown'),
      })
    }
  }
  return { lanes: [...laneSet].sort(), pairs }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Prompt 110 — Printable A4 offline HTML notebook (strict escaping, zero scripts, optional private notes). */
export function exportLectureNotebookHtml(options: {
  title: string
  chapters: Chapter[]
  slides: SlideChange[]
  doubts: DoubtBookmark[]
  privateNotes?: string
  includePrivateNotes?: boolean
  textOnly?: boolean
  recordingMissing?: boolean
}): string {
  const notice = options.recordingMissing
    ? '<p class="warn">Recording file unavailable — showing saved transcript/chapter notes only.</p>'
    : ''
  const chapterHtml = options.chapters
    .map(c => `<section class="card"><h3>${escapeHtml(formatTime(c.start))}–${escapeHtml(formatTime(c.end))} · ${escapeHtml(c.title)}</h3><p>${escapeHtml(c.preview)}</p></section>`)
    .join('\n')
  const slideHtml = options.textOnly
    ? ''
    : `<h2>Slides</h2><ul>${options.slides.map(s => `<li><strong>${escapeHtml(formatTime(s.time))}</strong> — ${escapeHtml(s.label)}</li>`).join('')}</ul>`
  const doubtHtml = options.doubts
    .map(d => `<li><strong>[${escapeHtml(d.status.toUpperCase())}] ${escapeHtml(formatTime(d.time))}</strong> (${escapeHtml(d.slideRef)}): ${escapeHtml(d.question)}</li>`)
    .join('')
  const notesHtml = options.includePrivateNotes && options.privateNotes?.trim()
    ? `<h2>Personal notes</h2><p>${escapeHtml(options.privateNotes.trim())}</p>`
    : ''
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(options.title)}</title>
<style>@page{size:A4;margin:16mm}body{font-family:system-ui,sans-serif;color:#111;line-height:1.45}.card{border:1px solid #cbd5e1;border-radius:6px;padding:10px;margin:8px 0;break-inside:avoid}.warn{color:#9a3412;background:#ffedd5;padding:8px;border-radius:6px}</style>
</head><body><h1>${escapeHtml(options.title)}</h1>${notice}<h2>Chapters</h2>${chapterHtml}${slideHtml}<h2>Doubts</h2><ul>${doubtHtml || '<li>None recorded.</li>'}</ul>${notesHtml}</body></html>`
}

/** Built-in deterministic 10-minute synthetic Machines lecture fixture for offline verification & demo. */
export function createSampleLecture(): LectureRecord {
  const cues: TranscriptCue[] = [
    { id: 'cue-1', start: 0, end: 22, speaker: 'Speaker A', text: 'Welcome to Electrical Machines lecture four on three-phase induction motors.' },
    { id: 'cue-2', start: 30, end: 58, speaker: 'Speaker A', text: 'A rotating magnetic field moves at synchronous speed Ns = 120 f / P.' },
    { id: 'cue-3', start: 120, end: 155, speaker: 'Speaker A', text: 'Rotor slip is defined as s = (Ns - Nr) / Ns and controls induced rotor voltage.' },
    { id: 'cue-4', start: 210, end: 240, speaker: 'Speaker B', text: 'Does higher slip always mean higher starting torque?' },
    { id: 'cue-5', start: 242, end: 280, speaker: 'Speaker A', text: 'Good question. Up to maximum torque slip s_max = R2 / X2, torque rises with slip.' },
    { id: 'cue-6', start: 360, end: 400, speaker: 'Speaker A', text: 'Let us derive rotor copper loss: P_cu = s * P_ag across the air gap.' },
    { id: 'cue-7', start: 480, end: 515, speaker: 'Speaker A', text: 'Summary: slip links rotor frequency f2 = s * f to mechanical speed and losses.' },
    { id: 'cue-8', start: 560, end: 595, speaker: 'Speaker A', text: 'Next class we will review the circle diagram and locked-rotor test.' },
  ]
  const secondaryCues: TranscriptCue[] = [
    { id: 'te-1', start: 0, end: 22, text: 'మూడు-ఫేజ్ ఇండక్షన్ మోటార్లపై ఎలక్ట్రికల్ మెషీన్స్ నాలుగవ లెక్చర్‌కు స్వాగతం.' },
    { id: 'te-2', start: 30, end: 58, text: 'తిరిగే అయస్కాంత క్షేత్రం సమకాలీన వేగం Ns = 120 f / P వద్ద కదులుతుంది.' },
    { id: 'te-3', start: 120, end: 155, text: 'రోటర్ స్లిప్ s = (Ns - Nr) / Ns గా నిర్వచించబడుతుంది.' },
  ]
  return { id: 'machines-l4', title: 'Electrical Machines · Lecture 4 (Synthetic Sample)', duration: 600, cues, secondaryCues, secondaryLang: 'Telugu' }
}

/** Voice command router shared by JARVIS & FRIDAY when Lecture Studio is active. */
export function parseLectureVoice(text: string): { kind: string; value?: string } | null {
  const clean = text.toLowerCase().replace(/[.,!?]+$/g, '').trim()
  const search = /(?:where did (?:the )?(?:professor|lecturer) (?:explain|say|mention)|search (?:lecture )?for) (.+)/.exec(clean)
  if (search) return { kind: 'search', value: search[1].trim() }
  if (/mark this as (?:a )?doubt/.test(clean)) return { kind: 'doubt' }
  if (/pause and explain/.test(clean)) return { kind: 'tutor' }
  if (/show every slide|slide contact sheet/.test(clean)) return { kind: 'slides' }
  if (/break .* into (?:topics|chapters)|generate chapters/.test(clean)) return { kind: 'chapters' }
  if (/english and telugu|bilingual (?:subtitles|captions)/.test(clean)) return { kind: 'bilingual' }
  if (/skip long silences|smart (?:playback )?speed/.test(clean)) return { kind: 'smartSpeed' }
  if (/normal speed/.test(clean)) return { kind: 'normalSpeed' }
  if (/questions from the audience|student questions|speaker lanes/.test(clean)) return { kind: 'speakers' }
  if (/make a handout|printable .* notebook|export notebook/.test(clean)) return { kind: 'export' }
  return null
}
