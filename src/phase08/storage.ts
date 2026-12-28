import {
  isValidTrainedModel,
  type EvaluationSummary,
  type TrainedModel,
} from './classifier.ts'
import {
  FEATURE_SCHEMA_VERSION,
  isValidFeatureVector,
  type FeatureSample,
  type GestureLabel,
  type RecordingSession,
} from './features.ts'

export const STORAGE_KEY = 'jarvis.phase08.v1'
export const MAX_SAMPLES_PER_SESSION = 600
export const MAX_SESSIONS = 24

export type ConsentState = {
  granted: boolean
  grantedAtMs: number | null
  scope: 'local-features-only'
}

export type StoredPhase08State = {
  version: number
  consent: ConsentState
  sessions: RecordingSession[]
  model: TrainedModel | null
  evaluation: EvaluationSummary | null
  useLearned: boolean
}

export type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

let profileStorage:StorageLike|null=null
export function setProfileStorage(storage:StorageLike){profileStorage=storage}
function getDefaultStorage(): StorageLike | null {
  if(profileStorage)return profileStorage
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage
    }
  } catch {
    return null
  }
  return null
}

function isGestureLabel(value: unknown): value is GestureLabel {
  return value === 'tools' || value === 'pause' || value === 'no-action'
}

export function createEmptyState(): StoredPhase08State {
  return {
    version: FEATURE_SCHEMA_VERSION,
    consent: { granted: false, grantedAtMs: null, scope: 'local-features-only' },
    sessions: [],
    model: null,
    evaluation: null,
    useLearned: false,
  }
}

/** Whitelist-only sanitizer guaranteeing zero raw landmarks/frames/images enter storage. */
function sanitizeSample(raw: unknown, expectedSessionId: string): FeatureSample | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<FeatureSample>
  if (typeof s.id !== 'string' || !s.id) return null
  if (!isGestureLabel(s.label)) return null
  if (!isValidFeatureVector(s.features)) return null
  if (typeof s.timestampMs !== 'number' || !Number.isFinite(s.timestampMs)) return null
  return {
    id: s.id.slice(0, 64),
    sessionId: expectedSessionId,
    label: s.label,
    features: s.features.map(v => Math.round(v * 10000) / 10000),
    timestampMs: s.timestampMs,
  }
}

function sanitizeSession(raw: unknown): RecordingSession | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<RecordingSession>
  if (typeof s.id !== 'string' || !s.id) return null
  if (typeof s.name !== 'string') return null
  if (typeof s.createdAtMs !== 'number' || !Number.isFinite(s.createdAtMs)) return null
  const id = s.id.slice(0, 64)
  const samples = Array.isArray(s.samples)
    ? s.samples
        .map(item => sanitizeSample(item, id))
        .filter((item): item is FeatureSample => item !== null)
        .slice(0, MAX_SAMPLES_PER_SESSION)
    : []
  return {
    id,
    name: s.name.trim().slice(0, 48) || 'Session',
    condition: typeof s.condition === 'string' ? s.condition.trim().slice(0, 64) : '',
    createdAtMs: s.createdAtMs,
    durationMs: typeof s.durationMs === 'number' && Number.isFinite(s.durationMs) && s.durationMs >= 0
      ? s.durationMs
      : 0,
    samples,
  }
}

export function loadPhase08State(storage: StorageLike | null = getDefaultStorage()): StoredPhase08State {
  if (!storage) return createEmptyState()
  try {
    const text = storage.getItem(STORAGE_KEY)
    if (!text) return createEmptyState()
    const parsed = JSON.parse(text) as Partial<StoredPhase08State>
    if (!parsed || parsed.version !== FEATURE_SCHEMA_VERSION) return createEmptyState()
    const granted = Boolean(parsed.consent?.granted)
    if (!granted) return createEmptyState()
    const sessions = Array.isArray(parsed.sessions)
      ? parsed.sessions
          .map(sanitizeSession)
          .filter((item): item is RecordingSession => item !== null)
          .slice(0, MAX_SESSIONS)
      : []
    const model = isValidTrainedModel(parsed.model) ? parsed.model : null
    const evaluation = parsed.evaluation && typeof parsed.evaluation === 'object' ? parsed.evaluation : null
    const useLearned = Boolean(model && evaluation?.useLearned && parsed.useLearned)
    return {
      version: FEATURE_SCHEMA_VERSION,
      consent: {
        granted: true,
        grantedAtMs: typeof parsed.consent?.grantedAtMs === 'number' ? parsed.consent.grantedAtMs : null,
        scope: 'local-features-only',
      },
      sessions,
      model,
      evaluation,
      useLearned,
    }
  } catch {
    return createEmptyState()
  }
}

export function savePhase08State(
  state: StoredPhase08State,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false
  try {
    // Refuse to persist any feature data without explicit consent.
    if (!state.consent.granted) {
      storage.removeItem(STORAGE_KEY)
      return true
    }
    const cleanSessions = state.sessions
      .slice(0, MAX_SESSIONS)
      .map(sanitizeSession)
      .filter((s): s is RecordingSession => s !== null)
    const safePayload: StoredPhase08State = {
      version: FEATURE_SCHEMA_VERSION,
      consent: {
        granted: true,
        grantedAtMs: state.consent.grantedAtMs,
        scope: 'local-features-only',
      },
      sessions: cleanSessions,
      model: isValidTrainedModel(state.model) ? state.model : null,
      evaluation: state.evaluation,
      useLearned: Boolean(state.model && state.evaluation?.useLearned && state.useLearned),
    }
    storage.setItem(STORAGE_KEY, JSON.stringify(safePayload))
    return true
  } catch {
    return false
  }
}

export function grantConsent(state: StoredPhase08State, atMs = Date.now()): StoredPhase08State {
  return {
    ...state,
    consent: { granted: true, grantedAtMs: atMs, scope: 'local-features-only' },
  }
}

export function clearAllPhase08Data(storage: StorageLike | null = getDefaultStorage()): StoredPhase08State {
  try {
    storage?.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage removal errors in restricted environments.
  }
  return createEmptyState()
}

export function createSession(
  state: StoredPhase08State,
  name: string,
  condition: string,
  id: string,
  createdAtMs = Date.now(),
): { state: StoredPhase08State; session: RecordingSession } {
  if (!state.consent.granted) {
    throw new Error('Explicit consent is required before creating a recording session.')
  }
  if (state.sessions.length >= MAX_SESSIONS) {
    throw new Error(`Maximum of ${MAX_SESSIONS} sessions reached. Delete an older session first.`)
  }
  const session: RecordingSession = {
    id,
    name: name.trim().slice(0, 48) || `Session ${state.sessions.length + 1}`,
    condition: condition.trim().slice(0, 64),
    createdAtMs,
    durationMs: 0,
    samples: [],
  }
  return {
    state: { ...state, sessions: [...state.sessions, session] },
    session,
  }
}

export function appendFeatureSample(
  state: StoredPhase08State,
  sessionId: string,
  label: GestureLabel,
  features: number[],
  timestampMs: number,
  sampleId: string,
): StoredPhase08State {
  if (!state.consent.granted) {
    throw new Error('Explicit consent is required before storing hand features.')
  }
  if (!isGestureLabel(label) || !isValidFeatureVector(features) || !Number.isFinite(timestampMs)) {
    return state
  }
  const idx = state.sessions.findIndex(s => s.id === sessionId)
  if (idx < 0) return state
  const current = state.sessions[idx]
  if (current.samples.length >= MAX_SAMPLES_PER_SESSION) return state
  const nextSample: FeatureSample = {
    id: sampleId,
    sessionId,
    label,
    features: features.map(v => Math.round(v * 10000) / 10000),
    timestampMs,
  }
  const prevTs = current.samples.length > 0 ? current.samples[current.samples.length - 1].timestampMs : timestampMs
  const delta = timestampMs > prevTs ? timestampMs - prevTs : 0
  const updated: RecordingSession = {
    ...current,
    durationMs: current.durationMs + (delta <= 2000 ? delta : 0),
    samples: [...current.samples, nextSample],
  }
  const sessions = [...state.sessions]
  sessions[idx] = updated
  const usedInModel = state.model?.trainedSessionIds.includes(sessionId) ?? false
  const usedInEval =
    state.evaluation?.holdoutSessionId === sessionId ||
    (state.evaluation?.trainedSessionIds.includes(sessionId) ?? false)
  return {
    ...state,
    sessions,
    model: usedInModel ? null : state.model,
    evaluation: usedInEval || usedInModel ? null : state.evaluation,
    useLearned: usedInModel || usedInEval ? false : state.useLearned,
  }
}

export function deleteSession(state: StoredPhase08State, sessionId: string): StoredPhase08State {
  const sessions = state.sessions.filter(s => s.id !== sessionId)
  const usedInModel = state.model?.trainedSessionIds.includes(sessionId) ?? false
  const usedInEval =
    state.evaluation?.holdoutSessionId === sessionId ||
    (state.evaluation?.trainedSessionIds.includes(sessionId) ?? false)
  return {
    ...state,
    sessions,
    model: usedInModel ? null : state.model,
    evaluation: usedInEval || usedInModel ? null : state.evaluation,
    useLearned: usedInModel || usedInEval ? false : state.useLearned,
  }
}

export function deleteSample(
  state: StoredPhase08State,
  sessionId: string,
  sampleId: string,
): StoredPhase08State {
  const sessions = state.sessions.map(s =>
    s.id === sessionId ? { ...s, samples: s.samples.filter(item => item.id !== sampleId) } : s,
  )
  return {
    ...state,
    sessions,
    model: null,
    evaluation: null,
    useLearned: false,
  }
}
