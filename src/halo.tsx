import {useEffect, useRef, useState, type RefObject} from 'react'
import {
  Camera,
  CameraOff,
  Calculator,
  Chrome,
  Code2,
  List,
  Mail,
  MessageCircle,
  Mic,
  RefreshCw,
  BookOpen,
  Youtube,
  Hand,
} from 'lucide-react'
import {EntityCore, type EntityInput} from './entity-core'
import {clamp, distance, fingertip, homePose, project, type Finger, type Point, type Pose} from './hand-control'
import type {DeskAction} from './desk-commands'
import type {VoiceStatus} from './voice'
import {sfx} from './sfx'
import './halo.css'
import {usePanels} from './panels'

type Props = {
  action: {key: DeskAction; seq?: number} | null
  camActive: boolean
  status: VoiceStatus
  entityInput: RefObject<EntityInput>
  reduced: boolean
  dispatch: (key: DeskAction) => void
  launchApp: (target: string) => void
  stopSpeech: () => void
  enable: () => void
}

type DockItem = {
  id: string
  label: string
  Icon: typeof Calculator
  kind: 'app' | 'desk'
  value: string
}

const HAND_CONNECTIONS: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]

function isOpenPalm(hand: Point[]) {
  if (hand.length < 21) return false
  const palm = distance(hand[0], hand[9])
  if (palm < 0.03) return false
  const extended = (tip: number, pip: number) => distance(hand[tip], hand[0]) > distance(hand[pip], hand[0]) * 1.18
  return extended(8, 6) && extended(12, 10) && extended(16, 14) && extended(20, 18) && distance(hand[4], hand[5]) > palm * 0.42
}

// Halo Mode: full hands-free AI experience powered by The Entity volumetric iris.
// Camera and local MediaPipe hand tracking stay completely OFF until "Activate cam" is spoken or triggered.
export function HaloDesk({action, camActive, status, entityInput, reduced, dispatch, launchApp, stopSpeech, enable}: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const orbRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [attempt, retry] = useState(0)
  const [preview, setPreview] = useState(true)
  const [camera, setCamera] = useState('Off')
  const [handState, setHandState] = useState<'off' | 'loading' | 'ready' | 'unavailable'>('off')
  const [handCount, setHandCount] = useState(0)
  const [hoverOrb, setHoverOrb] = useState<string | null>(null)
  const [controls, show] = useState(false)
  const [replyVisible, setReplyVisible] = useState(false)
  const poseRef = useRef<Pose>(homePose())
  const {current:workspace,panels}=usePanels(action,camActive,p=>{poseRef.current=p;applyPose()},dispatch,handState)
  const timer = useRef(0)
  const replyTimer = useRef(0)
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const statusRef = useRef(status)
  statusRef.current = status
  const dispatchRef = useRef(dispatch)
  dispatchRef.current = dispatch
  const launchRef = useRef(launchApp)
  launchRef.current = launchApp
  const stopSpeechRef = useRef(stopSpeech)
  stopSpeechRef.current = stopSpeech

  const dockItems: DockItem[] = [
    {id: 'Calculator', label: 'Calc', Icon: Calculator, kind: 'app', value: 'Calculator'},
    {id: 'WhatsApp', label: 'WhatsApp', Icon: MessageCircle, kind: 'app', value: 'WhatsApp'},
    {id: 'Chrome', label: 'Chrome', Icon: Chrome, kind: 'app', value: 'Chrome'},
    {id: 'YouTube', label: 'YouTube', Icon: Youtube, kind: 'app', value: 'YouTube'},
    {id: 'VS Code', label: 'Code', Icon: Code2, kind: 'app', value: 'VS Code'},
    {id: 'Gmail', label: 'Gmail', Icon: Mail, kind: 'app', value: 'Gmail'},
    {id: 'Study material', label: 'Study', Icon: BookOpen, kind: 'app', value: 'study material'},
    {id: 'cam', label: camActive ? 'Cam off' : 'Activate cam', Icon: camActive ? CameraOff : Camera, kind: 'desk', value: camActive ? 'camOff' : 'camOn'},
    {id: 'guide', label: 'Commands', Icon: List, kind: 'desk', value: 'guide'},
  ]
  const dockRef = useRef(dockItems)
  dockRef.current = dockItems

  function reveal() {
    show(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => show(false), 3000)
  }

  function applyPose() {
    const el = stageRef.current
    if (!el) return
    const p = poseRef.current
    const dx = (p.x - 0.5) * 100
    const dy = (p.y - 0.46) * 100
    el.style.setProperty('--tx', `${dx.toFixed(2)}vw`)
    el.style.setProperty('--ty', `${dy.toFixed(2)}vh`)
    el.style.setProperty('--scale', p.size.toFixed(3))
    el.style.setProperty('--rot', `${(p.angle * 57.2958).toFixed(2)}deg`)
  }

  useEffect(() => () => {
    clearTimeout(timer.current)
    clearTimeout(replyTimer.current)
  }, [])

  useEffect(() => {
    clearTimeout(replyTimer.current)
    if (!status.error && !status.reply) {
      setReplyVisible(false)
      return
    }
    setReplyVisible(true)
    if (!status.error && status.stage !== 'speaking' && status.stage !== 'processing') {
      replyTimer.current = window.setTimeout(() => setReplyVisible(false), 5000)
    }
  }, [status.reply, status.error, status.stage])

  useEffect(() => {
    if (action?.key === 'noPreview') setPreview(false)
    if (action?.key === 'preview') setPreview(true)
    if (action?.key === 'retry' && camActive) retry(n => n + 1)
  }, [action, camActive])

  // Subtle pointer parallax on The Entity when camera isn't actively driving it.
  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    reveal()
    const w = window.innerWidth || 1
    const h = window.innerHeight || 1
    entityInput.current.tiltX = ((e.clientX / w) - 0.5) * 0.9
    entityInput.current.tiltY = ((e.clientY / h) - 0.5) * 0.7
  }

  // Smoothly return Entity pose to center when camera turns off; shrink unobtrusively when camera turns on.
  useEffect(() => {
    if (!camActive) {
      poseRef.current = homePose()
      applyPose()
      setCamera('Off')
      setPreview(true)
      setHandState('off')
      setHandCount(0)
      setHoverOrb(null)
    } else {
      poseRef.current = {x: 0.5, y: 0.48, size: 0.52, angle: 0}
      applyPose()
    }
  }, [camActive])

  // Opt-in camera + lazy local MediaPipe HandLandmarker lifecycle.
  useEffect(() => {
    if (!camActive) return
    const feed = video.current!
    const canvas = overlay.current!
    const ctx = canvas.getContext('2d')
    let stopped = false
    let stream: MediaStream | undefined
    let raf = 0
    let lastVideoTime = -1
    let lastDetectAt = 0
    let landmarker:import('@mediapipe/tasks-vision').HandLandmarker|null=null
    let fired=false
    let prevHeld: boolean[] = []
    let activeOrb: string | null = null
    let orbEnteredAt = 0
    let orbPinched = false
    let lastTriggerAt = 0
    let lastHoverId: string | null = null
    let palmStartedAt = 0
    let lastPalmStopAt = 0
    let reportedCount = -1

    function clearOverlay() {
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
    }

    function release() {
      cancelAnimationFrame(raf)
      workspace.current.cancel()
      clearOverlay()
      stream?.getTracks().forEach(track => {
        track.onended = null
        track.stop()
      })
      feed.srcObject = null
      try { landmarker?.close() } catch {}
      landmarker = null
    }

    function triggerItem(item: DockItem) {
      const now = performance.now()
      if (fired || now - lastTriggerAt < 750 || statusRef.current.pendingApproval) return
      fired=true
      lastTriggerAt = now
      sfx.play('pinch')
      entityInput.current.pulses.unshift({at: now, strength: 1.0})
      if (entityInput.current.pulses.length > 4) entityInput.current.pulses.pop()
      if (item.kind === 'app') launchRef.current(item.value)
      else dispatchRef.current(item.value as DeskAction)
    }

    async function loadHands() {
      setHandState('loading')
      try {
        const {FilesetResolver, HandLandmarker} = await import('@mediapipe/tasks-vision')
        if (stopped) return
        const vision = await FilesetResolver.forVisionTasks('/local-media/hands')
        if (stopped) return
        const options = {
          baseOptions: {modelAssetPath: '/local-media/hands/hand_landmarker.task', delegate: 'GPU' as const},
          runningMode: 'VIDEO' as const,
          numHands: 2,
        }
        try {
          landmarker = await HandLandmarker.createFromOptions(vision, options)
        } catch {
          if (stopped) return
          landmarker = await HandLandmarker.createFromOptions(vision, {
            ...options,
            baseOptions: {...options.baseOptions, delegate: 'CPU'},
          })
        }
        if (stopped) {
          landmarker?.close()
          landmarker = null
          return
        }
        setHandState('ready')
      } catch {
        if (!stopped) setHandState('unavailable')
      }
    }

    function drawHand(landmarks: Point[], w: number, h: number, vw: number, vh: number, tip: Finger, dwellRatio: number) {
      if (!ctx) return
      ctx.save()
      ctx.strokeStyle = tip.pinched ? 'rgba(130, 255, 240, 0.85)' : 'rgba(40, 210, 255, 0.50)'
      ctx.lineWidth = tip.pinched ? 2.2 : 1.35
      ctx.beginPath()
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = project(landmarks[a], w, h, vw, vh)
        const pb = project(landmarks[b], w, h, vw, vh)
        ctx.moveTo(pa.x, pa.y)
        ctx.lineTo(pb.x, pb.y)
      }
      ctx.stroke()

      const pt = workspace.current.map({...project(tip,w,h,vw,vh),pinched:tip.pinched},w,h)
      // Glowing cyan fingertip reticle
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, tip.pinched ? 12 : 16, 0, Math.PI * 2)
      ctx.strokeStyle = tip.pinched ? '#9effec' : '#35dcff'
      ctx.lineWidth = tip.pinched ? 2.5 : 1.8
      ctx.stroke()

      if (dwellRatio > 0.02) {
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, 22, -Math.PI / 2, -Math.PI / 2 + dwellRatio * Math.PI * 2)
        ctx.strokeStyle = '#b4fff4'
        ctx.lineWidth = 3.2
        ctx.stroke()
      }

      ctx.beginPath()
      ctx.arc(pt.x, pt.y, tip.pinched ? 4.5 : 3.2, 0, Math.PI * 2)
      ctx.fillStyle = tip.pinched ? '#ffffff' : '#6aeaff'
      ctx.fill()
      ctx.restore()
    }

    function loop() {
      if (stopped) return
      const frameNow = performance.now()
      if (landmarker && feed.readyState >= 2 && feed.videoWidth > 0 && feed.currentTime !== lastVideoTime && frameNow - lastDetectAt >= 33) {
        lastVideoTime = feed.currentTime
        lastDetectAt = frameNow
        const rect = canvas.getBoundingClientRect()
        const w = Math.max(1, Math.round(rect.width))
        const h = Math.max(1, Math.round(rect.height))
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        clearOverlay()
        let hands: {x:number;y:number;z:number}[][] = []
        try {
          const result=landmarker.detectForVideo(feed, performance.now())
          hands=result.landmarks
          if(hands.length===2 && result.handedness[1]?.[0]?.categoryName.toLowerCase()===workspace.current.side)
            hands.reverse()
        } catch {
          hands = []
        }
        const blocked=Boolean(statusRef.current.pendingApproval || rootRef.current?.parentElement?.querySelector('.guide-mask,.screen-study,.live-study-note'))
        if(!blocked)workspace.current.sample(hands,frameNow)
        else {hands=[];workspace.current.cancel()}
        if (hands.length !== reportedCount) {
          reportedCount = hands.length
          setHandCount(hands.length)
        }
        if (hands.length > 0) {
          reveal()
          const fingers: Finger[] = hands.map((hand, idx) => fingertip(hand, prevHeld[idx] ?? false))
          prevHeld = fingers.map(f => f.pinched)
          const vw = feed.videoWidth
          const vh = feed.videoHeight

          // Subtle Entity eye-follow toward primary hand.
          const mapped=fingers.map(f=>workspace.current.map({...project(f,w,h,vw,vh),pinched:f.pinched},w,h))
          const primary=mapped[0]
          entityInput.current.tiltX = clamp(((primary.x / w) - 0.5) * 1.15, -0.7, 0.7)
          entityInput.current.tiltY = clamp(((primary.y / h) - 0.5) * 0.9, -0.5, 0.5)

          // Check dock orb hit-test against primary fingertip.
          let hit: DockItem | null = null
          for (const item of dockRef.current) {
            const btn = orbRefs.current[item.id]
            if (!btn || getComputedStyle(btn.parentElement!).pointerEvents==='none') continue
            const r = btn.getBoundingClientRect()
            const pad = 14
            if (primary.x >= r.left - pad && primary.x <= r.right + pad &&
                primary.y >= r.top - pad && primary.y <= r.bottom + pad) {
              hit = item
              break
            }
          }

          const busy=workspace.current.frame(mapped,w,h,frameNow,Boolean(hit))
          if(busy)hit=null
          let dwellRatio = 0
          if (hit) {
            if (lastHoverId !== hit.id) {
              fired=false
              lastHoverId = hit.id
              activeOrb = hit.id
              orbEnteredAt = performance.now()
              orbPinched = fingers[0].pinched
              setHoverOrb(hit.id)
              sfx.play('hover')
            } else {
              const elapsed = performance.now() - orbEnteredAt
              if (fingers[0].pinched && !orbPinched) {
                orbPinched = true
                triggerItem(hit)
                dwellRatio = 1
              } else if (!fingers[0].pinched) {
                orbPinched = false
                dwellRatio = clamp(elapsed / 950, 0, 1)
                if (elapsed >= 950) {
                  orbEnteredAt = performance.now() + 900
                  triggerItem(hit)
                }
              }
            }
          } else {
            if (lastHoverId !== null) {
              lastHoverId = null
              activeOrb = null
              setHoverOrb(null)
            }
          }

          // Open-palm hold (~1.2s) pauses/interrupts speaking hands-free.
          if (!busy && hands.some(isOpenPalm) && !hit && !fingers.some(f => f.pinched)) {
            const now = performance.now()
            if (!palmStartedAt) palmStartedAt = now
            if (now - palmStartedAt > 1200 && now - lastPalmStopAt > 2000 &&
                (statusRef.current.stage === 'speaking' || statusRef.current.stage === 'processing')) {
              lastPalmStopAt = now
              palmStartedAt = 0
              stopSpeechRef.current()
            }
          } else {
            palmStartedAt = 0
          }

          if (!reducedRef.current || hands.length) {
            hands.forEach((hand, i) => {
              drawHand(hand, w, h, vw, vh, fingers[i], i === 0 && activeOrb ? dwellRatio : 0)
            })
          }
        } else {
          prevHeld = []
          palmStartedAt = 0
          if (lastHoverId !== null) {
            lastHoverId = null
            activeOrb = null
            setHoverOrb(null)
          }
          workspace.current.frame([],w,h,frameNow,false)
        }
      } else if(frameNow-lastDetectAt>280){
        workspace.current.cancel('tracking paused')
      }
      raf = requestAnimationFrame(loop)
    }

    async function start() {
      setCamera('Starting camera')
      try {
        const input = await navigator.mediaDevices.getUserMedia({
          video: {width: {ideal: 1280}, height: {ideal: 720}, facingMode: 'user'},
          audio: false,
        })
        if (stopped) {
          input.getTracks().forEach(track => track.stop())
          return
        }
        stream = input
        feed.srcObject = input
        input.getVideoTracks()[0].onended = () => {
          release()
          setCamera('Camera disconnected')
          setHandState('off')
          setHandCount(0)
        }
        await feed.play()
        if (!stopped && input.active) {
          setCamera('Live')
          void loadHands()
          raf = requestAnimationFrame(loop)
        }
      } catch (e) {
        if (stopped) return
        release()
        const name = e instanceof DOMException ? e.name : ''
        setCamera(
          name === 'NotAllowedError' ? 'Camera permission denied' :
          name === 'NotFoundError' ? 'No camera detected' :
          name === 'NotReadableError' || name === 'TrackStartError' ? 'Camera is in use by another app' :
          'Camera unavailable',
        )
      }
    }

    void start()
    return () => {
      stopped = true
      release()
    }
  }, [camActive, attempt])

  const live = camera === 'Live'
  const issue = camActive && camera !== 'Starting camera' && camera !== 'Off' && !live
  const micOff = !status.mic && status.stage !== 'starting'
  const speaking = status.stage === 'speaking'
  const listening = status.stage === 'listening'
  const processing = status.stage === 'processing'

  return (
    <div
      ref={rootRef}
      className={'halo' + (live ? ' halo-cam-live' : ' halo-entity-only') + (speaking ? ' halo-speaking' : '') + (listening ? ' halo-listening' : '') + (processing ? ' halo-thinking' : '')}
      data-camera={camera}
      data-entity="live"
      data-hands={handState}
      onPointerMove={handlePointerMove}
      data-controls={controls || issue || micOff || !preview || handCount > 0}
    >
      {panels}
      {/* Mirrored AR camera feed only mounts actively when the user says "Activate cam" */}
      <video
        ref={video}
        muted
        playsInline
        aria-label="Mirrored camera"
        style={{display: camActive ? 'block' : 'none', visibility: camActive && preview ? 'visible' : 'hidden'}}
      />
      <div className="halo-vignette" aria-hidden="true" />
      <div className="halo-grid-floor" aria-hidden="true" />

      {/* Centerpiece volumetric AI iris — The Entity */}
      <div ref={stageRef} className="entity-stage" aria-hidden="true">
        <div className="entity-halo-ring" />
        <div className="entity-halo-ring ring-outer" />
        <EntityCore input={entityInput} reduced={reduced} camMode={camActive && live} />
      </div>

      {/* Hand skeleton & glowing fingertip cursor overlay */}
      <canvas ref={overlay} className="hand-overlay" aria-hidden="true" style={{display: camActive ? 'block' : 'none'}} />

      {/* Unobtrusive status note only when camera fails or preview is intentionally hidden */}
      {camActive && (!preview || issue) && (
        <div className="camera-note" role="status">
          <strong>{live ? 'Camera on · Preview hidden' : camera}</strong>
          {issue && <p>Say “Retry camera” or “Camera off”.</p>}
          {!preview && live && <p>Say “Show preview” or “Camera off”.</p>}
        </div>
      )}

      {/* Corner telemetry HUD */}
      <div className="halo-hud-left" aria-hidden="true">
        <span><b>ENTITY</b> // {status.speaker.toUpperCase()}</span>
        <span>MODE · {camActive ? (live ? 'AR CAM LIVE' : camera.toUpperCase()) : 'VOICE ONLY'}</span>
        {camActive && <span><Hand size={12} /> {handState === 'ready' ? `${handCount} HAND${handCount === 1 ? '' : 'S'}` : handState === 'loading' ? 'INIT TRACKER' : 'VOICE FALLBACK'}</span>}
      </div>

      <div className="camera-tools" onFocus={reveal}>
        <b>HALO MODE</b>
        <span className="halo-stage-pill">{status.speaker.toUpperCase()} · {status.pendingApproval ? 'approval' : status.interrupted ? 'interrupted' : status.stage}</span>
        {issue && <button onClick={() => retry(n => n + 1)}><RefreshCw />Retry camera</button>}
        {micOff && <button onClick={enable}><Mic />Enable mic</button>}
        <button onClick={() => dispatch(camActive ? 'camOff' : 'camOn')}>
          {camActive ? <CameraOff /> : <Camera />}
          {camActive ? 'Camera off' : 'Activate cam'}
        </button>
        <button onClick={() => dispatch('guide')}><List />Commands</button>
        <button onClick={() => dispatch('normal')}>Normal mode</button>
      </div>

      {/* Futuristic floating quick-dock orbs (voice + pointer + finger pinch) */}
      <nav className="halo-dock" aria-label="Quick hands-free actions" onFocus={reveal}>
        {dockItems.map(item => (
          <button
            key={item.id}
            ref={el => { orbRefs.current[item.id] = el }}
            data-orb={item.id}
            className={'halo-orb' + (hoverOrb === item.id ? ' orb-hover' : '') + (item.id === 'cam' && camActive ? ' orb-active' : '')}
            onClick={() => {
              if (status.pendingApproval) return
              sfx.play('pinch')
              if (item.kind === 'app') launchApp(item.value)
              else dispatch(item.value as DeskAction)
            }}
            aria-label={item.label}
          >
            <item.Icon size={17} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Spoken waveform indicator & live transcript/reply bar */}
      <div className="halo-bottom">
        <div className="halo-voice-eq" aria-hidden="true">
          {Array.from({length: 19}, (_, i) => (
            <i key={i} style={{'--bar-i': Math.abs(9 - i)} as React.CSSProperties} />
          ))}
        </div>
        {replyVisible && (status.error || status.reply) && (
          <div className={'camera-reply' + (status.error ? ' reply-error' : '')} role="status">
            {status.error || status.reply}
          </div>
        )}
        {!replyVisible && (
          <div className="halo-hint" aria-hidden="true">
            {camActive
              ? 'Pinch an orb to open · Pinch space to move Entity · Two hands scale · “Camera off”'
              : 'Hands-free active · Say “Activate cam” for finger control · “Open WhatsApp” · “Normal mode”'}
          </div>
        )}
      </div>
    </div>
  )
}
