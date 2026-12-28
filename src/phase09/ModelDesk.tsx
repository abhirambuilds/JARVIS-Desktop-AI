import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import * as THREE from 'three'
import {
  BUILD_VOLUME_MM,
  createSampleParts,
  formatDimension,
  parseModelFile,
  type MeshUnit,
  type ParsedMesh,
} from './mesh.ts'
import {
  cancelPrint,
  createSimState,
  DEFAULT_PRINT_SETTINGS,
  estimatePrintJob,
  formatDuration,
  parseModelCommand,
  previewPrint,
  startSimulation,
  tickSimulation,
  type PrintSettings,
  type PrintSimState,
} from './simulator.ts'
import './model-desk.css'

export type ModelDeskProps = {
  command: { text: string; id: number } | null
  angle: number
  scale: number
  onClose: () => void
}

function sanitizeScale(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  return Math.min(4, Math.max(0.2, value))
}

function sanitizeAngle(value: number): number {
  return Number.isFinite(value) ? value : 0
}

export function ModelDesk({ command, angle, scale, onClose }: ModelDeskProps) {
  const initialSamples = useMemo(() => createSampleParts(), [])
  const [parts, setParts] = useState<ParsedMesh[]>(initialSamples)
  const [selectedId, setSelectedId] = useState<string>(initialSamples[0].id)
  const [unit, setUnit] = useState<MeshUnit>('mm')
  const [rotYOffset, setRotYOffset] = useState(0)
  const [pitchX, setPitchX] = useState(0)
  const [rollZ, setRollZ] = useState(0)
  const [wireframe, setWireframe] = useState(false)
  const [settings, setSettings] = useState<PrintSettings>(DEFAULT_PRINT_SETTINGS)
  const [sim, setSim] = useState<PrintSimState>(() => createSimState(1))
  const [error, setError] = useState('')
  const [webglError, setWebglError] = useState('')
  const [lastCommand, setLastCommand] = useState('')

  const activePart = useMemo(
    () => parts.find(p => p.id === selectedId) ?? parts[0],
    [parts, selectedId],
  )
  const safeScale = sanitizeScale(scale)
  const safeAngle = sanitizeAngle(angle)
  const yaw = safeAngle + rotYOffset
  const bounds = useMemo(() => {
    const {widthMm, heightMm, depthMm} = activePart.metrics
    const rotation = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitchX, yaw, rollZ, 'YXZ'))
    const box = new THREE.Box3(
      new THREE.Vector3(-widthMm / 2, 0, -depthMm / 2),
      new THREE.Vector3(widthMm / 2, heightMm, depthMm / 2),
    ).applyMatrix4(rotation)
    return {metrics: {...activePart.metrics, widthMm: box.max.x - box.min.x,
      heightMm: box.max.y - box.min.y, depthMm: box.max.z - box.min.z}, floorY: box.min.y}
  }, [activePart.metrics, yaw, pitchX, rollZ])
  const estimate = useMemo(
    () => estimatePrintJob(bounds.metrics, safeScale, settings),
    [bounds.metrics, safeScale, settings],
  )

  const vpRef = useRef<HTMLDivElement>(null)
  const simRef = useRef(sim)
  simRef.current = sim
  const partsRef = useRef(parts)
  partsRef.current = parts
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const estimateRef = useRef(estimate)
  estimateRef.current = estimate
  const lastCommandIdRef = useRef<number | null>(null)
  const orbitRef = useRef({ yaw: 0.62, pitch: 0.56, distance: 118, dragging: false, lastX: 0, lastY: 0 })
  const transformRef = useRef({ rotY: 0, pitchX: 0, rollZ: 0, scale: 1, wireframe: false, floorY: 0, heightMm: 1 })
  transformRef.current = {
    rotY: yaw,
    floorY: bounds.floorY,
    heightMm: bounds.metrics.heightMm,
    pitchX,
    rollZ,
    scale: safeScale,
    wireframe: wireframe || sim.status === 'preview',
  }

  // Keep idle sim layer count aligned with active part / scale / settings.
  useEffect(() => {
    setSim(createSimState(estimate.layerCount))
  }, [estimate, activePart.id])

  // Escape closes the desk cleanly.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Process incoming voice commands once per unique command.id.
  useEffect(() => {
    if (!command || command.id === lastCommandIdRef.current) return
    lastCommandIdRef.current = command.id
    const action = parseModelCommand(command.text)
    if (!action) return
    setError('')
    setLastCommand(command.text)
    switch (action.kind) {
      case 'sample':
        setSelectedId(initialSamples[0].id)
        setSim(createSimState(estimateRef.current.layerCount))
        break
      case 'next': {
        const list = partsRef.current
        const idx = list.findIndex(p => p.id === selectedRef.current)
        const next = list[(idx + 1) % list.length]
        setSelectedId(next.id)
        setSim(createSimState(estimatePrintJob(next.metrics, safeScale, settings).layerCount))
        break
      }
      case 'rotate':
        setRotYOffset(prev => prev + action.deltaRad)
        break
      case 'reset':
        setRotYOffset(0)
        setPitchX(0)
        setRollZ(0)
        orbitRef.current.yaw = 0.62
        orbitRef.current.pitch = 0.56
        orbitRef.current.distance = 118
        setWireframe(false)
        setSim(createSimState(estimateRef.current.layerCount))
        break
      case 'preview':
        setSim(previewPrint(estimateRef.current))
        break
      case 'start':
        setSim(startSimulation(estimateRef.current))
        break
      case 'cancel':
        setSim(prev => cancelPrint(prev))
        break
    }
  }, [command, initialSamples, safeScale, settings])

  // Advance simulated print progress strictly inside the local app loop.
  useEffect(() => {
    if (sim.status !== 'simulating') return
    let lastTs = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const dt = now - lastTs
      lastTs = now
      setSim(prev => tickSimulation(prev, dt, 9000))
    }, 65)
    return () => window.clearInterval(timer)
  }, [sim.status])

  // Three.js scene lifecycle with strict disposal of all GPU resources on unmount.
  const sceneBundleRef = useRef<{
    group: THREE.Group
    mesh: THREE.Mesh | null
    edges: THREE.LineSegments | null
    clipPlane: THREE.Plane
    scanRing: THREE.Mesh
  } | null>(null)

  useEffect(() => {
    const container = vpRef.current
    if (!container) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      setWebglError('WebGL unavailable. Dimensions and print simulation controls remain active.')
      return
    }
    renderer.localClippingEnabled = true
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 1600)

    const hemi = new THREE.HemisphereLight(0x88d8ff, 0x0a1c36, 1.15)
    const key = new THREE.DirectionalLight(0xd8f3ff, 1.8)
    key.position.set(120, 180, 110)
    const rim = new THREE.DirectionalLight(0x1f8fff, 1.05)
    rim.position.set(-140, 90, -110)
    scene.add(hemi, key, rim)

    // Simulated build plate (220 × 220 mm)
    const grid = new THREE.GridHelper(BUILD_VOLUME_MM.width, 22, 0x2ca8f0, 0x10355a)
    grid.position.y = 0
    scene.add(grid)

    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(BUILD_VOLUME_MM.width, 0.2, BUILD_VOLUME_MM.depth))
    const borderMat = new THREE.LineBasicMaterial({ color: 0x3dc4ff, transparent: true, opacity: 0.45 })
    const border = new THREE.LineSegments(borderGeo, borderMat)
    border.position.y = 0.1
    scene.add(border)

    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10000)

    // Glowing holographic slice ring used during simulated printing.
    const ringGeo = new THREE.RingGeometry(24, 28, 48)
    ringGeo.rotateX(-Math.PI / 2)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x52e6ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
    const scanRing = new THREE.Mesh(ringGeo, ringMat)
    scanRing.visible = false
    scene.add(scanRing)

    const group = new THREE.Group()
    scene.add(group)

    sceneBundleRef.current = {
      group,
      mesh: null,
      edges: null,
      clipPlane,
      scanRing,
    }

    const resize = () => {
      const w = Math.max(1, container.clientWidth)
      const h = Math.max(1, container.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)

    let raf = 0
    const render = () => {
      raf = requestAnimationFrame(render)
      const bundle = sceneBundleRef.current
      const t = transformRef.current
      const orb = orbitRef.current
      const s = simRef.current

      if (bundle) {
        bundle.group.rotation.order = 'YXZ'
        bundle.group.rotation.set(t.pitchX, t.rotY, t.rollZ)
        bundle.group.scale.setScalar(t.scale)
        bundle.group.position.y = -t.floorY * t.scale

        const activeHeight = Math.max(1, t.heightMm * t.scale)
        if (s.status === 'simulating' || (s.status === 'cancelled' && s.cancelledAtLayer !== null && s.progress > 0 && s.progress < 1)) {
          const cutY = Math.max(0.4, activeHeight * s.progress)
          bundle.clipPlane.constant = cutY
          bundle.scanRing.visible = s.status === 'simulating'
          bundle.scanRing.position.y = cutY
          const rScale = Math.max(0.7, Math.min(3.5, t.scale))
          bundle.scanRing.scale.setScalar(rScale)
        } else {
          bundle.clipPlane.constant = 10000
          bundle.scanRing.visible = false
        }

        if (bundle.mesh) {
          const mat = bundle.mesh.material as THREE.MeshStandardMaterial
          mat.wireframe = t.wireframe
        }
      }

      const cosP = Math.cos(orb.pitch)
      camera.position.set(
        Math.sin(orb.yaw) * cosP * orb.distance,
        Math.sin(orb.pitch) * orb.distance + 16,
        Math.cos(orb.yaw) * cosP * orb.distance,
      )
      camera.lookAt(0, 14, 0)
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      const bundle = sceneBundleRef.current
      if (bundle?.mesh) {
        bundle.mesh.geometry.dispose()
        ;(bundle.mesh.material as THREE.Material).dispose()
      }
      if (bundle?.edges) {
        bundle.edges.geometry.dispose()
        ;(bundle.edges.material as THREE.Material).dispose()
      }
      sceneBundleRef.current = null
      grid.geometry.dispose()
      if (Array.isArray(grid.material)) grid.material.forEach(m => m.dispose())
      else grid.material.dispose()
      borderGeo.dispose()
      borderMat.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  // Rebuild only the active part mesh when selected part changes, disposing the previous one.
  useEffect(() => {
    const bundle = sceneBundleRef.current
    if (!bundle) return
    if (bundle.mesh) {
      bundle.group.remove(bundle.mesh)
      bundle.mesh.geometry.dispose()
      ;(bundle.mesh.material as THREE.Material).dispose()
      bundle.mesh = null
    }
    if (bundle.edges) {
      bundle.group.remove(bundle.edges)
      bundle.edges.geometry.dispose()
      ;(bundle.edges.material as THREE.Material).dispose()
      bundle.edges = null
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(activePart.positions.slice(), 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(activePart.normals.slice(), 3))

    const material = new THREE.MeshStandardMaterial({
      color: 0x1ea8ec,
      metalness: 0.35,
      roughness: 0.32,
      emissive: 0x052c52,
      emissiveIntensity: 0.45,
      side: THREE.DoubleSide,
      clippingPlanes: [bundle.clipPlane],
      clipShadows: false,
      wireframe: transformRef.current.wireframe,
    })

    const mesh = new THREE.Mesh(geometry, material)
    const edgesGeo = new THREE.EdgesGeometry(geometry, 24)
    const edgesMat = new THREE.LineBasicMaterial({
      color: 0x7deaff,
      transparent: true,
      opacity: 0.35,
      clippingPlanes: [bundle.clipPlane],
    })
    const edges = new THREE.LineSegments(edgesGeo, edgesMat)

    bundle.group.add(mesh, edges)
    bundle.mesh = mesh
    bundle.edges = edges

    // Frame camera comfortably for imported parts of any size.
    const maxDim = Math.max(activePart.metrics.widthMm, activePart.metrics.depthMm, activePart.metrics.heightMm, 24)
    orbitRef.current.distance = Math.max(58, Math.min(480, maxDim * 2.55))
  }, [activePart])

  async function importFile(file: File | undefined) {
    if (!file) return
    setError('')
    try {
      const buffer = await file.arrayBuffer()
      const parsed = parseModelFile(file.name, buffer, `file-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`)
      if (!parsed.ok) {
        setError(parsed.error)
        return
      }
      setParts(prev => [...prev, parsed.mesh])
      setSelectedId(parsed.mesh.id)
      setRotYOffset(0)
      setPitchX(0)
      setRollZ(0)
      setSim(createSimState(estimatePrintJob(parsed.mesh.metrics, safeScale, settings).layerCount))
    } catch {
      setError('Could not read the selected local file.')
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    void importFile(file)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const file = event.dataTransfer.files?.[0]
    void importFile(file)
  }

  const badgeClass =
    sim.status === 'simulating' ? 'live'
      : sim.status === 'complete' || sim.status === 'preview' ? 'ok'
        : sim.status === 'cancelled' ? 'cancelled'
          : ''

  return (
    <section className="p9-desk" role="dialog" aria-label="3D model library and print simulator">
      <div
        ref={vpRef}
        className="p9-viewport"
        onDragOver={e => e.preventDefault()}
        onDrop={handleDrop}
        onPointerDown={e => {
          orbitRef.current.dragging = true
          orbitRef.current.lastX = e.clientX
          orbitRef.current.lastY = e.clientY
        }}
        onPointerMove={e => {
          if (!orbitRef.current.dragging) return
          const dx = e.clientX - orbitRef.current.lastX
          const dy = e.clientY - orbitRef.current.lastY
          orbitRef.current.lastX = e.clientX
          orbitRef.current.lastY = e.clientY
          orbitRef.current.yaw -= dx * 0.008
          orbitRef.current.pitch = Math.max(0.12, Math.min(1.42, orbitRef.current.pitch + dy * 0.008))
        }}
        onPointerUp={() => { orbitRef.current.dragging = false }}
        onPointerLeave={() => { orbitRef.current.dragging = false }}
        onWheel={e => {
          orbitRef.current.distance = Math.max(40, Math.min(540, orbitRef.current.distance + e.deltaY * 0.14))
        }}
      >
        {webglError && <div className="p9-fallback">{webglError}</div>}
        <div className="p9-vp-hud">
          <span className="p9-badge">SIMULATED ONLY · No printer</span>
          <span className={`p9-badge ${badgeClass}`}>{sim.status}</span>
        </div>
        <div className="p9-vp-foot">
          <span>
            {activePart.name} · {activePart.metrics.triangleCount.toLocaleString()} tris
          </span>
          <span>
            Plate {BUILD_VOLUME_MM.width}×{BUILD_VOLUME_MM.depth}×{BUILD_VOLUME_MM.height} mm · Scale {safeScale.toFixed(2)}×
          </span>
        </div>
      </div>

      <aside className="p9-side">
        <div className="p9-head">
          <div>
            <div className="p9-eyebrow">Phase 09 · Local 3D</div>
            <h2>Model Desk</h2>
          </div>
          <button className="p9-icon-btn" aria-label="Close model desk" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" />
            </svg>
          </button>
        </div>

        <div className="p9-card">
          <div className="p9-row p9-between">
            <span className="p9-eyebrow">Library ({parts.length})</span>
            <label className="p9-btn p9-btn-primary p9-file-label">
              Import STL/OBJ
              <input type="file" accept=".stl,.obj" onChange={handleFileInput} />
            </label>
          </div>
          <select
            className="p9-select"
            aria-label="Select 3D model"
            value={activePart.id}
            onChange={e => {
              const id = e.target.value
              setSelectedId(id)
              const next = parts.find(p => p.id === id) ?? parts[0]
              setSim(createSimState(estimatePrintJob(next.metrics, safeScale, settings).layerCount))
            }}
          >
            {parts.map(part => (
              <option key={part.id} value={part.id}>
                {part.name} ({part.source === 'sample' ? 'sample' : part.format})
              </option>
            ))}
          </select>
          {activePart.description && <p className="p9-note">{activePart.description}</p>}
        </div>

        <div className="p9-card">
          <div className="p9-row p9-between">
            <span className="p9-eyebrow">Oriented bounds</span>
            <div className="p9-row">
              {(['mm', 'cm', 'in'] as MeshUnit[]).map(u => (
                <button
                  key={u}
                  className="p9-btn"
                  aria-pressed={unit === u}
                  onClick={() => setUnit(u)}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="p9-dims">
            <div className="p9-dim-box">
              <span>Width (X)</span>
              <strong>{formatDimension(bounds.metrics.widthMm * safeScale, unit)}</strong>
            </div>
            <div className="p9-dim-box">
              <span>Depth (Z)</span>
              <strong>{formatDimension(bounds.metrics.depthMm * safeScale, unit)}</strong>
            </div>
            <div className="p9-dim-box">
              <span>Height (Y)</span>
              <strong>{formatDimension(bounds.metrics.heightMm * safeScale, unit)}</strong>
            </div>
          </div>
          <div className="p9-row p9-between p9-mono">
            <span>Volume {(activePart.metrics.volumeMm3 * safeScale ** 3 / 1000).toFixed(1)} cm³</span>
            <span>{estimate.fitsBuildVolume ? 'Fits plate' : 'Oversized'}</span>
          </div>
        </div>

        <div className="p9-card">
          <div className="p9-eyebrow">Orientation</div>
          <div className="p9-row">
            <button className="p9-btn" onClick={() => setRotYOffset(v => v - Math.PI / 4)}>Rotate left</button>
            <button className="p9-btn" onClick={() => setRotYOffset(v => v + Math.PI / 4)}>Rotate right</button>
            <button className="p9-btn" onClick={() => setPitchX(v => v + Math.PI / 2)}>Pitch 90°</button>
            <button className="p9-btn" onClick={() => setRollZ(v => v + Math.PI / 2)}>Roll 90°</button>
            <button className="p9-btn" aria-pressed={wireframe} onClick={() => setWireframe(v => !v)}>Wireframe</button>
            <button
              className="p9-btn"
              onClick={() => {
                setRotYOffset(0)
                setPitchX(0)
                setRollZ(0)
                orbitRef.current.yaw = 0.62
                orbitRef.current.pitch = 0.56
                setWireframe(false)
              }}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="p9-card">
          <div className="p9-row p9-between">
            <span className="p9-eyebrow">Print Simulator (Virtual)</span>
            <span className="p9-mono">{estimate.layerCount} layers</span>
          </div>
          <div className="p9-row p9-between p9-mono">
            <label>
              Layer{' '}
              <select
                aria-label="Layer height"
                className="p9-select"
                style={{ width: 'auto', minHeight: 24, display: 'inline-block' }}
                value={settings.layerHeightMm}
                onChange={e => setSettings(prev => ({ ...prev, layerHeightMm: Number(e.target.value) }))}
              >
                <option value={0.12}>0.12 mm</option>
                <option value={0.2}>0.20 mm</option>
                <option value={0.28}>0.28 mm</option>
              </select>
            </label>
            <label>
              Infill{' '}
              <select
                aria-label="Infill percent"
                className="p9-select"
                style={{ width: 'auto', minHeight: 24, display: 'inline-block' }}
                value={settings.infillPercent}
                onChange={e => setSettings(prev => ({ ...prev, infillPercent: Number(e.target.value) }))}
              >
                <option value={15}>15%</option>
                <option value={20}>20%</option>
                <option value={40}>40%</option>
                <option value={100}>100%</option>
              </select>
            </label>
          </div>
          <div className="p9-row p9-between p9-mono">
            <span>{estimate.estimatedGrams.toFixed(1)} g · {estimate.estimatedFilamentMeters.toFixed(1)} m est.</span>
            <span>{formatDuration(estimate.estimatedSeconds)} est.</span>
          </div>
          <div className="p9-bar" aria-label="Simulation progress">
            <i style={{ width: `${Math.round(sim.progress * 100)}%` }} />
          </div>
          <div className="p9-row">
            <button className="p9-btn" onClick={() => setSim(previewPrint(estimate))}>
              Preview print
            </button>
            <button
              className="p9-btn p9-btn-primary"
              disabled={!estimate.fitsBuildVolume || sim.status === 'simulating'}
              onClick={() => setSim(startSimulation(estimate))}
            >
              Start simulation
            </button>
            <button
              className="p9-btn p9-btn-danger"
              disabled={sim.status !== 'simulating' && sim.status !== 'preview'}
              onClick={() => setSim(prev => cancelPrint(prev))}
            >
              Cancel print
            </button>
          </div>
          <p className="p9-note" role="status">{sim.message}</p>
        </div>

        {error && <p className="p9-note error" role="alert">{error}</p>}
        {!error && lastCommand && <p className="p9-mono">Last voice cmd: “{lastCommand}”</p>}
      </aside>
    </section>
  )
}
