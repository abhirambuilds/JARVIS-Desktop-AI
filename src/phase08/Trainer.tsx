import { useEffect, useRef, useState } from 'react'
import {
  classifyRulesFromFeatures,
  DEFAULT_MIN_CONFIDENCE,
  DEFAULT_MIN_MARGIN,
  GestureGate,
  predictSoftmax,
  trainAndEvaluate,
  type Prediction,
} from './classifier.ts'
import {
  countByLabel,
  extractFeatures,
  GESTURE_LABELS,
  pickPrimaryHand,
  type GestureAction,
  type GestureLabel,
  type Landmark,
} from './features.ts'
import {
  appendFeatureSample,
  createEmptyState,
  createSession,
  deleteSession,
  grantConsent,
  loadPhase08State,
  MAX_SAMPLES_PER_SESSION,
  savePhase08State,
  type StoredPhase08State,
} from './storage.ts'
import './trainer.css'

export type TrainerProps = {
  subscribe: (fn: (hands: Landmark[][], now: number) => void) => () => void
  onGesture: (action: GestureAction) => void
  onClose: () => void
}

type RecStatus = 'idle' | 'capturing' | 'no-hand' | 'stalled' | 'full'

type LiveReadout = {
  hasHand: boolean
  label: GestureLabel
  confidence: number
  rejected: boolean
  holdProgress: number
  predictionLatencyMs: number
  timeToTriggerMs: number | null
  lastEmitted: GestureAction | null
  recStatus: RecStatus
}

const SAMPLE_INTERVAL_MS = 95
const STALL_TIMEOUT_MS = 1200
const HOLD_MS = 420
const MIN_FRAMES = 3
const COOLDOWN_MS = 1200

const LABEL_TITLES: Record<GestureLabel, string> = {
  tools: 'Tools',
  pause: 'Pause',
  'no-action': 'No action',
}

function makeId(prefix: string): string {
  const rand = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')
  return `${prefix}-${Date.now().toString(36)}-${rand}`
}

function pct(value: number, support?: number): string {
  if (support === 0) return '—'
  return `${(value * 100).toFixed(0)}%`
}

function msFmt(value: number): string {
  return value < 0.1 ? '<0.1 ms' : `${value.toFixed(2)} ms`
}

function sumCounts(sessions: StoredPhase08State['sessions']): Record<GestureLabel, number> {
  const total: Record<GestureLabel, number> = { tools: 0, pause: 0, 'no-action': 0 }
  for (const s of sessions) {
    const c = countByLabel(s.samples)
    total.tools += c.tools
    total.pause += c.pause
    total['no-action'] += c['no-action']
  }
  return total
}

const INITIAL_LIVE: LiveReadout = {
  hasHand: false,
  label: 'no-action',
  confidence: 0,
  rejected: false,
  holdProgress: 0,
  predictionLatencyMs: 0,
  timeToTriggerMs: null,
  lastEmitted: null,
  recStatus: 'idle',
}

export function Trainer({ subscribe, onGesture, onClose }: TrainerProps) {
  const [store, setStore] = useState<StoredPhase08State>(() => loadPhase08State())
  const [activeSessionId, setActiveSessionId] = useState<string>(() => store.sessions[0]?.id ?? '')
  const [holdoutId, setHoldoutId] = useState<string>(() => store.sessions.at(-1)?.id ?? '')
  const [newName, setNewName] = useState('')
  const [newCondition, setNewCondition] = useState('')
  const [label, setLabel] = useState<GestureLabel>('tools')
  const [recording, setRecording] = useState(false)
  const [liveTriggers, setLiveTriggers] = useState(true)
  const [saveFailed, setSaveFailed] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [live, setLive] = useState<LiveReadout>(INITIAL_LIVE)

  const storeRef = useRef(store)
  storeRef.current = store
  const sessionRef = useRef(activeSessionId)
  sessionRef.current = activeSessionId
  const labelRef = useRef(label)
  labelRef.current = label
  const recordingRef = useRef(recording)
  recordingRef.current = recording
  const liveTriggersRef = useRef(liveTriggers)
  liveTriggersRef.current = liveTriggers
  const onGestureRef = useRef(onGesture)
  onGestureRef.current = onGesture

  const gateRef = useRef(new GestureGate({ holdMs: HOLD_MS, minFrames: MIN_FRAMES, cooldownMs: COOLDOWN_MS }))
  const lastSampleTsRef = useRef(-Infinity)
  const lastSampleWallRef = useRef(0)
  const holdStartedAtRef = useRef<number | null>(null)
  const lastTriggerMsRef = useRef<number | null>(null)
  const lastUiUpdateRef = useRef(0)
  const lastEmittedRef = useRef<GestureAction | null>(null)

  function commit(next: StoredPhase08State, okMessage?: string): boolean {
    storeRef.current = next
    setStore(next)
    const saved = savePhase08State(next)
    setSaveFailed(!saved)
    if (!saved) {
      setError('Storage write failed — changes exist in memory only and will not persist after closing.')
      return false
    }
    if (okMessage) setMessage(okMessage)
    return true
  }

  // Keep valid selection whenever sessions are added or deleted.
  useEffect(() => {
    if (store.sessions.length === 0) {
      if (activeSessionId) setActiveSessionId('')
      if (holdoutId) setHoldoutId('')
      return
    }
    if (!store.sessions.some(s => s.id === activeSessionId)) {
      setActiveSessionId(store.sessions[0].id)
    }
    if (!store.sessions.some(s => s.id === holdoutId)) {
      setHoldoutId(store.sessions[store.sessions.length - 1].id)
    }
  }, [store.sessions, activeSessionId, holdoutId])

  // Escape closes panel safely.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Detect stalled recording even if the host stops invoking subscribe().
  useEffect(() => {
    if (!recording) {
      setLive(prev => (prev.recStatus === 'idle' ? prev : { ...prev, recStatus: 'idle' }))
      return
    }
    const timer = window.setInterval(() => {
      const target = storeRef.current.sessions.find(s => s.id === sessionRef.current)
      if (target && target.samples.length >= MAX_SAMPLES_PER_SESSION) {
        setLive(prev => (prev.recStatus === 'full' ? prev : { ...prev, recStatus: 'full' }))
        return
      }
      const wallElapsed = Date.now() - lastSampleWallRef.current
      if (lastSampleWallRef.current > 0 && wallElapsed > STALL_TIMEOUT_MS) {
        setLive(prev => {
          const nextStatus: RecStatus = prev.hasHand ? 'stalled' : 'no-hand'
          return prev.recStatus === nextStatus ? prev : { ...prev, recStatus: nextStatus }
        })
      }
    }, 450)
    return () => window.clearInterval(timer)
  }, [recording])

  // Consume raw landmarks supplied by the host shell; never acquire a camera here.
  useEffect(() => {
    const gate = gateRef.current
    gate.reset()
    holdStartedAtRef.current = null
    const unsubscribe = subscribe((hands, now) => {
      const current = storeRef.current
      if (!current.consent.granted) return

      const t0 = performance.now()
      const hand = pickPrimaryHand(hands)
      const features = hand ? extractFeatures(hand) : null

      if (!features) {
        gate.step(null, now)
        holdStartedAtRef.current = null
        if (now - lastUiUpdateRef.current >= 110) {
          lastUiUpdateRef.current = now
          setLive(prev => ({
            ...prev,
            hasHand: false,
            label: 'no-action',
            confidence: 0,
            rejected: false,
            holdProgress: 0,
            recStatus: recordingRef.current ? 'no-hand' : 'idle',
          }))
        }
        return
      }

      let recStatus: RecStatus = recordingRef.current ? 'capturing' : 'idle'
      // Store ONLY consented 30-dim geometry features when actively recording.
      if (recordingRef.current && sessionRef.current) {
        const targetSession = current.sessions.find(s => s.id === sessionRef.current)
        if (!targetSession) {
          recStatus = 'stalled'
        } else if (targetSession.samples.length >= MAX_SAMPLES_PER_SESSION) {
          recStatus = 'full'
        } else {
          const prevTs = lastSampleTsRef.current
          const monotonicOk = prevTs === -Infinity || now >= prevTs
          if (!monotonicOk) {
            recStatus = 'stalled'
          } else if (prevTs === -Infinity || now - prevTs >= SAMPLE_INTERVAL_MS) {
            lastSampleTsRef.current = now
            lastSampleWallRef.current = Date.now()
            const updated = appendFeatureSample(
              current,
              targetSession.id,
              labelRef.current,
              features,
              now,
              makeId('s'),
            )
            storeRef.current = updated
            setStore(updated)
            recStatus = 'capturing'
          } else if (Date.now() - lastSampleWallRef.current > STALL_TIMEOUT_MS) {
            recStatus = 'stalled'
          }
        }
      }

      const useLearned = Boolean(current.useLearned && current.model && current.evaluation?.useLearned)
      const pred: Prediction = useLearned && current.model
        ? predictSoftmax(current.model, features, DEFAULT_MIN_CONFIDENCE, DEFAULT_MIN_MARGIN)
        : classifyRulesFromFeatures(features)

      const step = gate.step(pred, now)
      const predictionLatencyMs = Math.max(0, performance.now() - t0)

      if (step.candidate && !step.coolingDown && holdStartedAtRef.current === null) {
        holdStartedAtRef.current = now
      } else if (!step.candidate) {
        holdStartedAtRef.current = null
      }

      if (step.emit && liveTriggersRef.current && !recordingRef.current) {
        lastTriggerMsRef.current = holdStartedAtRef.current !== null ? Math.max(0, now - holdStartedAtRef.current) : HOLD_MS
        holdStartedAtRef.current = null
        lastEmittedRef.current = step.emit
        onGestureRef.current(step.emit)
      }

      if (now - lastUiUpdateRef.current >= 90 || step.emit) {
        lastUiUpdateRef.current = now
        setLive({
          hasHand: true,
          label: pred.label,
          confidence: pred.confidence,
          rejected: pred.rejected,
          holdProgress: step.holdProgress,
          predictionLatencyMs,
          timeToTriggerMs: lastTriggerMsRef.current,
          lastEmitted: lastEmittedRef.current,
          recStatus,
        })
      }
    })
    return () => {
      unsubscribe()
      gate.reset()
      holdStartedAtRef.current = null
      if (storeRef.current.consent.granted) savePhase08State(storeRef.current)
    }
  }, [subscribe])

  function handleGrantConsent() {
    setError('')
    const next = grantConsent(storeRef.current)
    commit(next, 'Consent saved locally. Record at least 2 sessions across lighting or seating changes.')
  }

  function handleCreateSession() {
    setError('')
    if (!storeRef.current.consent.granted) {
      setError('Grant consent before creating a session.')
      return
    }
    try {
      const { state: next, session } = createSession(
        storeRef.current,
        newName || `Session ${storeRef.current.sessions.length + 1}`,
        newCondition,
        makeId('sess'),
      )
      setActiveSessionId(session.id)
      setHoldoutId(session.id)
      setNewName('')
      setNewCondition('')
      commit(next, `Created “${session.name}”.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create session.')
    }
  }

  function handleToggleRecording() {
    setError('')
    if (recording) {
      setRecording(false)
      gateRef.current.reset()
      holdStartedAtRef.current = null
      const saved = savePhase08State(storeRef.current)
      setSaveFailed(!saved)
      setLive(prev => ({ ...prev, recStatus: 'idle' }))
      if (!saved) {
        setError('Storage write failed — recorded samples exist in memory only and may be lost on close.')
        return
      }
      setMessage('Recording saved locally as anonymous feature vectors.')
      return
    }
    if (!storeRef.current.consent.granted) {
      setError('Consent is required before collecting landmarks.')
      return
    }
    if (!activeSessionId || !storeRef.current.sessions.some(s => s.id === activeSessionId)) {
      try {
        const { state: next, session } = createSession(
          storeRef.current,
          newName || `Session ${storeRef.current.sessions.length + 1}`,
          newCondition,
          makeId('sess'),
        )
        setActiveSessionId(session.id)
        setHoldoutId(session.id)
        setNewName('')
        setNewCondition('')
        commit(next)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not start session.')
        return
      }
    }
    lastSampleTsRef.current = -Infinity
    lastSampleWallRef.current = Date.now()
    gateRef.current.reset()
    holdStartedAtRef.current = null
    setRecording(true)
    setLive(prev => ({ ...prev, recStatus: prev.hasHand ? 'capturing' : 'no-hand' }))
    setMessage(`Recording “${LABEL_TITLES[label]}” samples… Live triggers paused while recording.`)
  }

  function handleDeleteSession(id: string) {
    setError('')
    if (recording && activeSessionId === id) setRecording(false)
    const next = deleteSession(storeRef.current, id)
    commit(next, 'Session deleted.')
  }

  function handleDeleteAll() {
    setRecording(false)
    gateRef.current.reset()
    holdStartedAtRef.current = null
    lastTriggerMsRef.current = null
    lastSampleTsRef.current = -Infinity
    lastSampleWallRef.current = 0
    lastEmittedRef.current = null
    const cleared = createEmptyState()
    const saved = savePhase08State(cleared)
    setSaveFailed(!saved)
    if (!saved) {
      setError('Could not remove the persisted gesture profile from storage.')
      return
    }
    storeRef.current = cleared
    setStore(cleared)
    setActiveSessionId('')
    setHoldoutId('')
    setLive(INITIAL_LIVE)
    setError('')
    setMessage('All local gesture features and consent removed.')
  }

  function handleEvaluate() {
    setError('')
    if (recording) {
      setRecording(false)
      const saved = savePhase08State(storeRef.current)
      setSaveFailed(!saved)
    }
    const targetHoldout = holdoutId || storeRef.current.sessions.at(-1)?.id || ''
    const result = trainAndEvaluate(storeRef.current.sessions, targetHoldout)
    if (!result.ok) {
      setError(result.reason)
      return
    }
    const next: StoredPhase08State = {
      ...storeRef.current,
      model: result.model,
      evaluation: result.evaluation,
      useLearned: result.evaluation.useLearned,
    }
    commit(next, result.evaluation.decisionReason)
  }

  const activeModel = store.useLearned && store.model && store.evaluation?.useLearned ? 'learned' : 'rules'
  const evalData = store.evaluation
  const selectedSession = store.sessions.find(s => s.id === activeSessionId) ?? null
  const activeCounts = selectedSession ? countByLabel(selectedSession.samples) : { tools: 0, pause: 0, 'no-action': 0 }
  const holdoutSession = store.sessions.find(s => s.id === holdoutId) ?? null
  const holdoutCounts = holdoutSession ? countByLabel(holdoutSession.samples) : { tools: 0, pause: 0, 'no-action': 0 }
  const trainSessions = store.sessions.filter(s => s.id !== holdoutId)
  const trainCounts = sumCounts(trainSessions)
  const missingTrainLabels = GESTURE_LABELS.filter(k => trainCounts[k] === 0)
  let guidance = ''
  if (store.sessions.length === 0) {
    guidance = 'Create Session 1 and capture Tools, Pause, and No action samples.'
  } else if (store.sessions.length < 2) {
    guidance = 'Add a 2nd session under different lighting or seating for held-out evaluation.'
  } else if (missingTrainLabels.length > 0) {
    guidance = `Training sessions need at least 1 sample of: ${missingTrainLabels.map(k => LABEL_TITLES[k]).join(', ')}.`
  } else if (!holdoutSession || holdoutSession.samples.length === 0) {
    guidance = 'Selected holdout session has 0 samples — record into it or pick another session.'
  } else {
    guidance = `Ready to train (${trainSessions.length} session${trainSessions.length === 1 ? '' : 's'}) and evaluate on “${holdoutSession.name}”.`
  }

  const recStatusText =
    live.recStatus === 'full'
      ? 'Full (600/600)'
      : live.recStatus === 'stalled'
        ? 'Stalled · No samples'
        : live.recStatus === 'no-hand'
          ? 'Paused · No hand'
          : live.recStatus === 'capturing'
            ? 'Recording ~10 Hz'
            : live.hasHand
              ? 'Hand tracked'
              : 'No hand'
  const dotClass =
    live.recStatus === 'capturing'
      ? 'rec'
      : live.recStatus === 'stalled' || live.recStatus === 'full' || live.recStatus === 'no-hand'
        ? 'warn'
        : live.hasHand
          ? 'live'
          : ''

  return (
    <aside className="p8-trainer" role="dialog" aria-label="Personal gesture trainer">
      <div className="p8-head">
        <div>
          <div className="p8-eyebrow">Phase 08 · Halo Desk</div>
          <h2>Gesture Trainer</h2>
        </div>
        <button className="p8-icon-btn" aria-label="Close gesture trainer" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" />
          </svg>
        </button>
      </div>

      {!store.consent.granted ? (
        <div className="p8-card p8-consent">
          <span className="p8-badge warn">Consent required</span>
          <p>
            Allow local collection of anonymous geometric hand-feature vectors on this device?
            No video, images, or absolute coordinates are stored. Delete any session or wipe all
            data at any time.
          </p>
          <p className="p8-note">
            Landmark collection stays disabled until you agree. You can still close and keep voice
            controls active.
          </p>
          <div className="p8-row">
            <button className="p8-btn p8-btn-primary" onClick={handleGrantConsent}>
              Allow local features
            </button>
            <button className="p8-btn" onClick={onClose}>
              Decline &amp; close
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="p8-card">
            <div className="p8-row p8-between">
              <div className="p8-row">
                <span className={`p8-badge ${activeModel === 'learned' ? 'learned' : ''}`}>
                  Active: {activeModel === 'learned' ? 'Learned' : 'Rules'}
                </span>
                {saveFailed && <span className="p8-badge warn">Memory only</span>}
              </div>
              <span className="p8-row p8-mono">
                <i className={`p8-dot ${dotClass}`} />
                {recStatusText}
              </span>
            </div>
            <div className="p8-row p8-between p8-mono">
              <span>
                {LABEL_TITLES[live.label]}
                {live.rejected ? ' (rejected)' : ''}
              </span>
              <span>{pct(live.confidence)}</span>
            </div>
            <div className="p8-meter" aria-label="Gesture hold progress">
              <i style={{ width: `${Math.round(live.holdProgress * 100)}%` }} />
            </div>
            <div className="p8-metrics-pair p8-mono">
              <span>Prediction: <strong>{msFmt(live.predictionLatencyMs)}</strong>/frame</span>
              <span>Time to trigger: <strong>{live.timeToTriggerMs !== null ? `${Math.round(live.timeToTriggerMs)} ms` : `≥${HOLD_MS} ms`}</strong></span>
            </div>
            <div className="p8-row p8-between">
              <label className="p8-check">
                <input
                  type="checkbox"
                  checked={liveTriggers}
                  disabled={recording}
                  onChange={e => setLiveTriggers(e.target.checked)}
                />
                Live triggers
              </label>
              <span className="p8-mono">
                Last: {live.lastEmitted ? LABEL_TITLES[live.lastEmitted] : '—'}
              </span>
            </div>
          </div>

          <div className="p8-card">
            <div className="p8-row p8-between">
              <span className="p8-eyebrow">Record Samples</span>
              {selectedSession && (
                <span className="p8-mono">
                  {selectedSession.samples.length}/{MAX_SAMPLES_PER_SESSION}
                </span>
              )}
            </div>
            <div className="p8-seg" role="group" aria-label="Gesture label">
              {GESTURE_LABELS.map(item => (
                <button
                  key={item}
                  className="p8-btn"
                  aria-pressed={label === item}
                  onClick={() => setLabel(item)}
                >
                  {LABEL_TITLES[item]} · {activeCounts[item]}
                </button>
              ))}
            </div>
            <div className="p8-row">
              <div className="p8-field">
                <label htmlFor="p8-sess-name">Session</label>
                <input
                  id="p8-sess-name"
                  className="p8-input"
                  maxLength={48}
                  placeholder="Morning desk"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                />
              </div>
              <div className="p8-field">
                <label htmlFor="p8-sess-cond">Lighting / Seat</label>
                <input
                  id="p8-sess-cond"
                  className="p8-input"
                  maxLength={64}
                  placeholder="Window light"
                  value={newCondition}
                  onChange={e => setNewCondition(e.target.value)}
                />
              </div>
            </div>
            <div className="p8-row">
              <button className="p8-btn" onClick={handleCreateSession}>
                New session
              </button>
              <button
                className={`p8-btn ${recording ? 'p8-btn-record' : 'p8-btn-primary'}`}
                onClick={handleToggleRecording}
              >
                {recording ? 'Stop recording' : `Record ${LABEL_TITLES[label]}`}
              </button>
            </div>
          </div>

          <div className="p8-card">
            <div className="p8-row p8-between">
              <span className="p8-eyebrow">Sessions ({store.sessions.length})</span>
              <span className="p8-mono">T / P / N</span>
            </div>
            {store.sessions.length === 0 ? (
              <p className="p8-note">
                No sessions yet. Record at least 2 separate sessions across lighting or seating
                changes to run held-out evaluation.
              </p>
            ) : (
              <div className="p8-sessions">
                {store.sessions.map(session => {
                  const counts = countByLabel(session.samples)
                  return (
                    <div
                      key={session.id}
                      className={`p8-session-item ${session.id === activeSessionId ? 'selected' : ''}`}
                    >
                      <div
                        className="p8-session-meta"
                        role="button"
                        tabIndex={0}
                        onClick={() => setActiveSessionId(session.id)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setActiveSessionId(session.id)
                          }
                        }}
                      >
                        <strong>{session.name}</strong>
                        <small>
                          {counts.tools}/{counts.pause}/{counts['no-action']}
                          {session.condition ? ` · ${session.condition}` : ''}
                        </small>
                      </div>
                      <button
                        className="p8-btn p8-btn-danger"
                        aria-label={`Delete ${session.name}`}
                        onClick={() => handleDeleteSession(session.id)}
                      >
                        Delete
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="p8-card">
            <div className="p8-eyebrow">Held-Out Evaluation</div>
            <div className="p8-split-counts p8-mono">
              <span>Train (T/P/N): <strong>{trainCounts.tools}/{trainCounts.pause}/{trainCounts['no-action']}</strong></span>
              <span>Holdout (T/P/N): <strong>{holdoutCounts.tools}/{holdoutCounts.pause}/{holdoutCounts['no-action']}</strong></span>
            </div>
            <p className="p8-note">{guidance}</p>
            <div className="p8-row">
              <div className="p8-field">
                <label htmlFor="p8-holdout">Holdout session</label>
                <select
                  id="p8-holdout"
                  className="p8-select"
                  value={holdoutId}
                  onChange={e => setHoldoutId(e.target.value)}
                  disabled={store.sessions.length < 2}
                >
                  {store.sessions.length === 0 && <option value="">None</option>}
                  {store.sessions.map(session => (
                    <option key={session.id} value={session.id}>
                      {session.name} ({session.samples.length})
                    </option>
                  ))}
                </select>
              </div>
              <button
                className="p8-btn p8-btn-primary"
                style={{ alignSelf: 'flex-end' }}
                disabled={store.sessions.length < 2}
                onClick={handleEvaluate}
              >
                Train &amp; evaluate
              </button>
            </div>

            {evalData && (
              <>
                <table className="p8-table" aria-label="Model comparison">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th>Rules</th>
                      <th>Learned</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Overall</td>
                      <td>{pct(evalData.rules.overallAccuracy)}</td>
                      <td>{pct(evalData.learned.overallAccuracy)}</td>
                    </tr>
                    <tr>
                      <td>Tools</td>
                      <td>{pct(evalData.rules.perClass.tools.accuracy, evalData.rules.perClass.tools.support)}</td>
                      <td>{pct(evalData.learned.perClass.tools.accuracy, evalData.learned.perClass.tools.support)}</td>
                    </tr>
                    <tr>
                      <td>Pause</td>
                      <td>{pct(evalData.rules.perClass.pause.accuracy, evalData.rules.perClass.pause.support)}</td>
                      <td>{pct(evalData.learned.perClass.pause.accuracy, evalData.learned.perClass.pause.support)}</td>
                    </tr>
                    <tr>
                      <td>No action</td>
                      <td>{pct(evalData.rules.perClass['no-action'].accuracy, evalData.rules.perClass['no-action'].support)}</td>
                      <td>{pct(evalData.learned.perClass['no-action'].accuracy, evalData.learned.perClass['no-action'].support)}</td>
                    </tr>
                    <tr>
                      <td>False/min</td>
                      <td>{evalData.rules.noActionSamples > 0 ? evalData.rules.falseTriggersPerMinute.toFixed(1) : '—'}</td>
                      <td>{evalData.learned.noActionSamples > 0 ? evalData.learned.falseTriggersPerMinute.toFixed(1) : '—'}</td>
                    </tr>
                    <tr>
                      <td>Pred avg</td>
                      <td>{msFmt(evalData.rules.avgLatencyMs)}</td>
                      <td>{msFmt(evalData.learned.avgLatencyMs)}</td>
                    </tr>
                    <tr>
                      <td>Pred p95</td>
                      <td>{msFmt(evalData.rules.p95LatencyMs)}</td>
                      <td>{msFmt(evalData.learned.p95LatencyMs)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="p8-note">
                  Pred avg/p95 measures single-frame classification only. Live time to trigger also waits for the {HOLD_MS} ms debounce hold ({MIN_FRAMES}+ frames, {COOLDOWN_MS} ms cooldown).
                </p>
                <table className="p8-table" aria-label="Learned confusion matrix">
                  <thead>
                    <tr>
                      <th>Actual \ Pred</th>
                      <th>T</th>
                      <th>P</th>
                      <th>N</th>
                    </tr>
                  </thead>
                  <tbody>
                    {GESTURE_LABELS.map(actual => (
                      <tr key={actual}>
                        <td>{LABEL_TITLES[actual]}</td>
                        <td>{evalData.learned.perClass[actual].predictedAs.tools}</td>
                        <td>{evalData.learned.perClass[actual].predictedAs.pause}</td>
                        <td>{evalData.learned.perClass[actual].predictedAs['no-action']}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="p8-note">
                  Holdout: {evalData.holdoutSessionName} ({evalData.rules.totalSamples} samples) ·{' '}
                  {evalData.decisionReason}
                </p>
              </>
            )}
          </div>

          <div className="p8-foot">
            <button className="p8-btn p8-btn-danger" onClick={handleDeleteAll}>
              Delete all data
            </button>
            <span className="p8-mono">Features only · local</span>
          </div>
        </>
      )}

      {error && (
        <p className="p8-note error" role="alert">
          {error}
        </p>
      )}
      {!error && message && (
        <p className="p8-note" role="status">
          {message}
        </p>
      )}
    </aside>
  )
}
