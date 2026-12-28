import {Canvas, useFrame, useThree} from '@react-three/fiber'
import {Component, useMemo, useRef, type ReactNode, type RefObject} from 'react'
import {AdditiveBlending, Color, Vector2, Vector4, type Points, type ShaderMaterial} from 'three'
import {entityFragment, entityVertex} from './entity-shader'

export type EntityInput = {
  voiceLevel: number
  micLevel: number
  mode: number // 0 standby, 1 listening, 2 thinking, 3 speaking, 4 error/interrupted
  tiltX: number
  tiltY: number
  pulses: {at: number; strength: number}[]
}

function EntityMesh({input, reduced, camMode}: {input: RefObject<EntityInput>; reduced: boolean; camMode: boolean}) {
  const {size} = useThree()
  const material = useRef<ShaderMaterial>(null)
  const dust = useRef<Points>(null)

  const uniforms = useMemo(() => ({
    resolution: {value: new Vector2(1280, 720)},
    time: {value: 0},
    voiceLevel: {value: 0},
    micLevel: {value: 0},
    mode: {value: 0},
    pulseAge: {value: new Vector4(2, 2, 2, 2)},
    pulseStrength: {value: new Vector4(0, 0, 0, 0)},
    tilt: {value: new Vector2(0, 0)},
    seed: {value: 7.3},
  }), [])

  // 3D volumetric star/data dust shell orbiting behind and around The Entity.
  const cloud = useMemo(() => {
    const count = 2400
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    let s = 48271
    const next = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
    const c1 = new Color('#0e98e8')
    const c2 = new Color('#0e40c8')
    for (let i = 0; i < count; i++) {
      const band = next()
      const radius = band < 0.65 ? 0.55 + next() * 0.55 : 0.95 + next() * 1.15
      const theta = next() * Math.PI * 2
      const phi = (next() - 0.5) * 0.85
      positions[i * 3] = Math.cos(theta) * Math.cos(phi) * radius
      positions[i * 3 + 1] = Math.sin(theta) * Math.cos(phi) * radius * 0.92
      positions[i * 3 + 2] = (Math.sin(phi) * 0.45 + (next() - 0.5) * 0.25)
      const tint = c1.clone().lerp(c2, next())
      colors[i * 3] = tint.r
      colors[i * 3 + 1] = tint.g
      colors[i * 3 + 2] = tint.b
    }
    return {positions, colors}
  }, [])

  useFrame((_, delta) => {
    if (!material.current) return
    const u = material.current.uniforms
    const data = input.current
    const dt = Math.min(delta, 0.05)
    u.resolution.value.set(size.width, size.height)
    const targetVoice = reduced ? 0 : data.voiceLevel
    const targetMic = reduced ? 0 : data.micLevel
    // Smooth attack, lively release for realistic vocal vibration feel.
    u.voiceLevel.value += (targetVoice - u.voiceLevel.value) * (targetVoice > u.voiceLevel.value ? 0.45 : 0.16)
    u.micLevel.value += (targetMic - u.micLevel.value) * (targetMic > u.micLevel.value ? 0.42 : 0.18)
    u.mode.value = data.mode
    u.tilt.value.x += (data.tiltX - u.tilt.value.x) * 0.08
    u.tilt.value.y += (data.tiltY - u.tilt.value.y) * 0.08
    if (!reduced) {
      u.time.value += dt * (data.mode === 2 ? 1.55 : data.mode === 3 ? 1.25 : 1.0)
    }
    const now = performance.now()
    for (let i = 0; i < 4; i++) {
      const pulse = data.pulses[i]
      u.pulseAge.value.setComponent(i, pulse ? (now - pulse.at) / 1000 : 2)
      u.pulseStrength.value.setComponent(i, reduced ? 0 : pulse?.strength ?? 0)
    }
    if (dust.current) {
      dust.current.visible = !reduced && !camMode
      if (!reduced) {
        dust.current.rotation.z = u.time.value * 0.06
        dust.current.rotation.x = 0.24 + data.tiltY * 0.18
        dust.current.rotation.y = -0.18 + data.tiltX * 0.22
        const s = 1.0 + u.voiceLevel.value * 0.22 + u.micLevel.value * 0.08
        dust.current.scale.setScalar(s)
      }
    }
  })

  return (
    <>
      <mesh frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          ref={material}
          vertexShader={entityVertex}
          fragmentShader={entityFragment}
          uniforms={uniforms}
          transparent
          depthTest={false}
          depthWrite={false}
        />
      </mesh>
      <points ref={dust} renderOrder={0} visible={!camMode}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[cloud.positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[cloud.colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          vertexColors
          size={0.011}
          transparent
          opacity={0.32}
          depthTest={false}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
    </>
  )
}

class EntityBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = {failed: false}
  static getDerivedStateFromError() { return {failed: true} }
  render() {
    return this.state.failed
      ? <div className="entity-fallback" aria-hidden="true" />
      : this.props.children
  }
}

export function EntityCore({input, reduced, camMode = false}: {input: RefObject<EntityInput>; reduced: boolean; camMode?: boolean}) {
  return (
    <EntityBoundary>
      <Canvas
        key={reduced ? 'entity-still' : 'entity-live'}
        className="entity-canvas"
        orthographic
        camera={{position: [0, 0, 5], zoom: 170}}
        dpr={Math.min(window.devicePixelRatio || 1, 1.25)}
        frameloop={reduced ? 'demand' : 'always'}
        gl={{antialias: true, alpha: true, powerPreference: 'high-performance'}}
        fallback={<div className="entity-fallback" aria-hidden="true" />}
      >
        <EntityMesh input={input} reduced={reduced} camMode={camMode} />
      </Canvas>
    </EntityBoundary>
  )
}
