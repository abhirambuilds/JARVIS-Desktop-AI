import { BUILD_VOLUME_MM, type MeshMetrics } from './mesh.ts'

export type PrintStatus = 'idle' | 'preview' | 'simulating' | 'cancelled' | 'complete'

export type PrintSettings = {
  layerHeightMm: number
  infillPercent: number
}

export type PrintEstimate = {
  layerHeightMm: number
  infillPercent: number
  layerCount: number
  estimatedVolumeCm3: number
  estimatedGrams: number
  estimatedFilamentMeters: number
  estimatedSeconds: number
  fitsBuildVolume: boolean
}

export type PrintSimState = {
  status: PrintStatus
  progress: number
  currentLayer: number
  totalLayers: number
  cancelledAtLayer: number | null
  message: string
  /** Hard-coded safety invariants: Phase 09 never controls real hardware. */
  isSimulated: true
  printerConnected: false
}

export type ModelCommandAction =
  | { kind: 'sample' }
  | { kind: 'next' }
  | { kind: 'previous' }
  | { kind: 'view'; setting: 'wireframe'|'spin'; enabled:boolean }
  | { kind: 'tilt'|'roll' }
  | { kind: 'zoom'; factor:number }
  | { kind: 'settings'; patch: Partial<PrintSettings> }
  | { kind: 'rotate'; deltaRad: number }
  | { kind: 'reset' }
  | { kind: 'preview' }
  | { kind: 'start' }
  | { kind: 'cancel' }

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  layerHeightMm: 0.2,
  infillPercent: 20,
}

const PLA_DENSITY_G_PER_CM3 = 1.24
const FILAMENT_175_AREA_MM2 = Math.PI * (1.75 / 2) ** 2

export function parseModelCommand(text: string): ModelCommandAction | null {
  const clean = text
    .toLowerCase()
    .replace(/^(?:please\s+|just\s+)/, '')
    .replace(/[.,!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (clean === 'sample part') return { kind: 'sample' }
  if (clean === 'previous part') return {kind:'previous'}
  if (clean === 'show wireframe' || clean === 'solid model') return {kind:'view',setting:'wireframe',enabled:clean==='show wireframe'}
  if (clean === 'start turntable' || clean === 'pause turntable') return {kind:'view',setting:'spin',enabled:clean==='start turntable'}
  if (clean === 'tilt model') return {kind:'tilt'}
  if (clean === 'roll model') return {kind:'roll'}
  if (clean === 'zoom into model' || clean === 'zoom out of model') return {kind:'zoom',factor:clean==='zoom into model'?.8:1.25}
  const layer:Record<string,number>={'fine layers':.12,'standard layers':.2,'draft layers':.28}
  const fill:Record<string,number>={'light infill':15,'standard infill':20,'strong infill':40,'solid infill':100}
  if (Object.hasOwn(layer,clean))return {kind:'settings',patch:{layerHeightMm:layer[clean]}}
  if (Object.hasOwn(fill,clean))return {kind:'settings',patch:{infillPercent:fill[clean]}}
  if (clean === 'next part') return { kind: 'next' }
  if (clean === 'rotate left') return { kind: 'rotate', deltaRad: -Math.PI / 4 }
  if (clean === 'rotate right') return { kind: 'rotate', deltaRad: Math.PI / 4 }
  if (clean === 'reset model') return { kind: 'reset' }
  if (clean === 'preview print') return { kind: 'preview' }
  if (clean === 'start simulation') return { kind: 'start' }
  if (clean === 'cancel print') return { kind: 'cancel' }
  return null
}

export function estimatePrintJob(
  metrics: MeshMetrics,
  scale = 1,
  settings: PrintSettings = DEFAULT_PRINT_SETTINGS,
): PrintEstimate {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1
  const layerHeightMm = Math.max(0.08, Math.min(0.4, settings.layerHeightMm || 0.2))
  const infillPercent = Math.max(0, Math.min(100, settings.infillPercent ?? 20))

  const width = metrics.widthMm * safeScale
  const depth = metrics.depthMm * safeScale
  const height = metrics.heightMm * safeScale

  const layerCount = Math.max(1, Math.ceil(height / layerHeightMm))
  const scaledVolMm3 = metrics.volumeMm3 * safeScale ** 3
  // Approximate shell + infill material usage clearly marked as an estimate.
  const shellVolMm3 = metrics.surfaceAreaMm2 * safeScale ** 2 * 0.8
  const fillFraction = 0.15 + (infillPercent / 100) * 0.85
  const effectiveVolMm3 = scaledVolMm3 > 0
    ? Math.min(scaledVolMm3 * fillFraction + shellVolMm3 * 0.18, scaledVolMm3 * 1.15)
    : shellVolMm3 * 0.6

  const estimatedVolumeCm3 = Math.max(0.05, effectiveVolMm3 / 1000)
  const estimatedGrams = estimatedVolumeCm3 * PLA_DENSITY_G_PER_CM3
  const estimatedFilamentMeters = (effectiveVolMm3 / FILAMENT_175_AREA_MM2) / 1000
  const estimatedSeconds = Math.max(120, Math.round(layerCount * 14 + estimatedVolumeCm3 * 55))

  const fitsBuildVolume =
    width <= BUILD_VOLUME_MM.width &&
    depth <= BUILD_VOLUME_MM.depth &&
    height <= BUILD_VOLUME_MM.height

  return {
    layerHeightMm,
    infillPercent,
    layerCount,
    estimatedVolumeCm3,
    estimatedGrams,
    estimatedFilamentMeters,
    estimatedSeconds,
    fitsBuildVolume,
  }
}

export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  if (hrs > 0) return `${hrs}h ${mins}m`
  return `${Math.max(1, mins)}m`
}

export function createSimState(totalLayers = 1): PrintSimState {
  return {
    status: 'idle',
    progress: 0,
    currentLayer: 0,
    totalLayers: Math.max(1, totalLayers),
    cancelledAtLayer: null,
    message: 'Simulated preview ready. No physical printer connected.',
    isSimulated: true,
    printerConnected: false,
  }
}

export function previewPrint(estimate: PrintEstimate): PrintSimState {
  if (!estimate.fitsBuildVolume) {
    return {
      status: 'cancelled',
      progress: 0,
      currentLayer: 0,
      totalLayers: estimate.layerCount,
      cancelledAtLayer: 0,
      message: `Part exceeds ${BUILD_VOLUME_MM.width}×${BUILD_VOLUME_MM.depth}×${BUILD_VOLUME_MM.height} mm simulated build plate.`,
      isSimulated: true,
      printerConnected: false,
    }
  }
  return {
    status: 'preview',
    progress: 1,
    currentLayer: estimate.layerCount,
    totalLayers: estimate.layerCount,
    cancelledAtLayer: null,
    message: `Preview ready (SIMULATED): ${estimate.layerCount} layers · ${formatDuration(estimate.estimatedSeconds)} est.`,
    isSimulated: true,
    printerConnected: false,
  }
}

export function startSimulation(estimate: PrintEstimate): PrintSimState {
  if (!estimate.fitsBuildVolume) {
    return {
      status: 'cancelled',
      progress: 0,
      currentLayer: 0,
      totalLayers: estimate.layerCount,
      cancelledAtLayer: 0,
      message: `Cannot start simulation: exceeds ${BUILD_VOLUME_MM.width}×${BUILD_VOLUME_MM.depth}×${BUILD_VOLUME_MM.height} mm build volume.`,
      isSimulated: true,
      printerConnected: false,
    }
  }
  return {
    status: 'simulating',
    progress: 0,
    currentLayer: 0,
    totalLayers: estimate.layerCount,
    cancelledAtLayer: null,
    message: 'Running local print simulation (no hardware connected).',
    isSimulated: true,
    printerConnected: false,
  }
}

/** Advance simulation by deltaMs over a 9-second visual playback cycle. */
export function tickSimulation(state: PrintSimState, deltaMs: number, playbackMs = 9000): PrintSimState {
  if (state.status !== 'simulating' || !Number.isFinite(deltaMs) || deltaMs <= 0) {
    return state
  }
  const nextProgress = Math.min(1, state.progress + deltaMs / Math.max(500, playbackMs))
  const nextLayer = Math.max(1, Math.round(nextProgress * state.totalLayers))
  if (nextProgress >= 1) {
    return {
      ...state,
      status: 'complete',
      progress: 1,
      currentLayer: state.totalLayers,
      message: 'Simulation complete (virtual only · no physical print started).',
    }
  }
  return {
    ...state,
    progress: nextProgress,
    currentLayer: nextLayer,
    message: `Simulating layer ${nextLayer} of ${state.totalLayers} (virtual only).`,
  }
}

export function cancelPrint(state: PrintSimState): PrintSimState {
  if (state.status === 'idle') {
    return {
      ...state,
      status: 'cancelled',
      progress: 0,
      currentLayer: 0,
      cancelledAtLayer: 0,
      message: 'Print simulation cancelled.',
    }
  }
  return {
    ...state,
    status: 'cancelled',
    cancelledAtLayer: state.currentLayer,
    message: `Simulation cancelled at layer ${state.currentLayer} of ${state.totalLayers}.`,
  }
}
