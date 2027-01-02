// Batch 6 (151–160) — Spatial Creation Studio engine.
// Flowchart recognition, static SVG export (no scripts/remote refs), analytic gradient,
// exploded assembly transforms, deterministic walkthrough replay & audience view separation.

export interface DiagramNode { id: string; label: string; x: number; y: number; inferred?: boolean }
export interface DiagramEdge { from: string; to: string; label?: string; inferred?: boolean }

/** Prompt 151 — Recognize box/arrow rough stroke clusters into editable flowchart nodes w/ undo. */
export function convertSketchesToFlowchart(
  boxes: Array<{ x: number; y: number; w: number; h: number; label?: string }>,
  links: Array<{ fromIdx: number; toIdx: number }>,
): { nodes: DiagramNode[]; edges: DiagramEdge[]; rawBackup: typeof boxes } {
  const nodes = boxes.map((b, i) => ({
    id: `n${i + 1}`,
    label: b.label?.trim() || `Step ${i + 1}`,
    x: Math.round(b.x + b.w / 2),
    y: Math.round(b.y + b.h / 2),
  }))
  const edges = links
    .filter(l => nodes[l.fromIdx] && nodes[l.toIdx])
    .map(l => ({ from: nodes[l.fromIdx].id, to: nodes[l.toIdx].id }))
  return { nodes, edges, rawBackup: boxes.map(b => ({ ...b })) }
}

/** Prompt 152 — Real 6-node JARVIS voice architecture diagram + safe static SVG export. */
export function jarvisArchitectureDiagram(): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  const nodes: DiagramNode[] = [
    { id: 'mic', label: 'Microphone (16 kHz)', x: 60, y: 60 },
    { id: 'gate', label: 'VoiceGate (Silero)', x: 220, y: 60 },
    { id: 'asr', label: 'Parakeet / Whisper', x: 390, y: 60 },
    { id: 'intent', label: 'Intent & Approval', x: 560, y: 60 },
    { id: 'llm', label: 'Local Qwen3 4B', x: 390, y: 150, inferred: true },
    { id: 'tts', label: 'Kokoro ONNX Playout', x: 560, y: 150 },
  ]
  const edges: DiagramEdge[] = [
    { from: 'mic', to: 'gate' },
    { from: 'gate', to: 'asr' },
    { from: 'asr', to: 'intent' },
    { from: 'intent', to: 'llm', inferred: true },
    { from: 'llm', to: 'tts' },
  ]
  return { nodes, edges }
}

function escSvg(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function exportStaticSvg(nodes: DiagramNode[], edges: DiagramEdge[]): string {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const lines = edges.map(e => {
    const a = byId.get(e.from), b = byId.get(e.to)
    if (!a || !b) return ''
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#63d8ff" stroke-width="2"${e.inferred ? ' stroke-dasharray="5 4"' : ''}/>`
  }).join('')
  const boxes = nodes.map(n =>
    `<g><rect x="${n.x - 68}" y="${n.y - 20}" width="136" height="40" rx="6" fill="#0b223d" stroke="#63f0ff"/><text x="${n.x}" y="${n.y + 4}" text-anchor="middle" fill="#eaf4ff" font-family="sans-serif" font-size="11">${escSvg(n.label)}</text></g>`
  ).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 210">${lines}${boxes}</svg>`
}

/** Prompt 153 — Concept constellation edge filtering with evidence vs suggestion tags. */
export interface ConceptEdge { from: string; to: string; evidence?: string; suggested?: boolean }
export function neighborsOf(edges: ConceptEdge[], concept: string): ConceptEdge[] {
  return edges.filter(e => e.from === concept || e.to === concept)
}

/** Prompt 154 — Seeded deterministic particle step (freezes cleanly on tracking loss). */
export function stepParticles(
  particles: Array<{ x: number; y: number }>,
  attractor: { x: number; y: number } | null,
  trackingOk: boolean,
  strength = 0.08,
): Array<{ x: number; y: number }> {
  if (!trackingOk || !attractor) return particles.map(p => ({ ...p }))
  return particles.map(p => ({
    x: Number((p.x + (attractor.x - p.x) * strength).toFixed(4)),
    y: Number((p.y + (attractor.y - p.y) * strength).toFixed(4)),
  }))
}

/** Prompt 155 — Analytic gradient explorer for safe allowlisted scalar surfaces. */
export function evalSurfaceGradient(
  surface: 'paraboloid' | 'saddle' | 'gaussian',
  x: number,
  y: number,
): { f: number; gx: number; gy: number } {
  if (surface === 'paraboloid') return { f: x * x + y * y, gx: 2 * x, gy: 2 * y } // (1,2) -> (2,4)
  if (surface === 'saddle') return { f: x * x - y * y, gx: 2 * x, gy: -2 * y }
  const f = Math.exp(-(x * x + y * y))
  return { f, gx: -2 * x * f, gy: -2 * y * f }
}

/** Prompt 156 — Exploded assembly transforms (zero drift on reassembly, fused-mesh check). */
export function explodeAssembly(
  parts: Array<{ name: string; origin: [number, number, number] }>,
  amount: number,
): { supported: boolean; reason?: string; positions: Array<{ name: string; pos: [number, number, number] }> } {
  if (parts.length < 2) return { supported: false, reason: 'Single fused mesh cannot explode.', positions: parts.map(p => ({ name: p.name, pos: [...p.origin] as [number, number, number] })) }
  const cx = parts.reduce((s, p) => s + p.origin[0], 0) / parts.length
  const cy = parts.reduce((s, p) => s + p.origin[1], 0) / parts.length
  const cz = parts.reduce((s, p) => s + p.origin[2], 0) / parts.length
  const positions = parts.map(p => ({
    name: p.name,
    pos: [
      p.origin[0] + (p.origin[0] - cx) * amount,
      p.origin[1] + (p.origin[1] - cy) * amount,
      p.origin[2] + (p.origin[2] - cz) * amount,
    ] as [number, number, number],
  }))
  return { supported: true, positions }
}

/** Prompt 157/158 — Deterministic walkthrough event replay (visual only, never triggers OS actions). */
export interface WalkthroughEvent { t: number; kind: 'stroke' | 'link' | 'note'; payload: string }
export function replayWalkthroughAt(events: WalkthroughEvent[], atSec: number): WalkthroughEvent[] {
  return [...events].filter(e => e.t <= atSec).sort((a, b) => a.t - b.t)
}

/** Prompt 159 — Audience display payload strips private presenter notes, camera & chat. */
export function buildAudiencePayload(state: {
  boardObjects: string[]
  slideTitle: string
  blanked: boolean
  presenterNotes: string
  cameraActive: boolean
  privateChat: string[]
}): { slideTitle: string; boardObjects: string[]; blanked: boolean } {
  return {
    slideTitle: state.blanked ? '' : state.slideTitle,
    boardObjects: state.blanked ? [] : [...state.boardObjects],
    blanked: state.blanked,
  }
}

/** Prompt 160 — Storyboard tour skipping missing assets gracefully. */
export function runStoryboardTour(
  stops: Array<{ id: string; title: string; assetAvailable: boolean }>,
): { playable: string[]; skipped: string[] } {
  return {
    playable: stops.filter(s => s.assetAvailable).map(s => s.id),
    skipped: stops.filter(s => !s.assetAvailable).map(s => s.id),
  }
}
