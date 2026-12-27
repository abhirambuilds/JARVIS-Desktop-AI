import {Canvas, useFrame, useThree} from '@react-three/fiber'
import {Component, useEffect, useMemo, useRef, type ReactNode, type RefObject} from 'react'
import {AdditiveBlending, Color, DataTexture, TextureLoader, Vector2, Vector4, type Group, type ShaderMaterial} from 'three'
import {coreFragment, coreVertex} from './core-shader'
import earthMapUrl from './assets/blue-marble.webp'
import nightMapUrl from './assets/black-marble.webp'

export type CoreInput = {
  openingAt: number | null
  level: number
  mode: number
  voiceWaves: {at: number; strength: number}[]
}
const colors = ['#65d9ff','#66ffd0','#9b9aff','#53caff','#ff8a63']

function Core({input,reduced,mode}:{input:RefObject<CoreInput>;reduced:boolean;mode:number}) {
  const {size,invalidate}=useThree()
  const orbit=useRef<Group>(null)
  const material=useRef<ShaderMaterial>(null)
  const placeholder=useMemo(()=>{
    const texture=new DataTexture(new Uint8Array([15,48,95,255]),1,1)
    texture.needsUpdate=true
    return texture
  },[])
  const dark=useMemo(()=>{
    const texture=new DataTexture(new Uint8Array([0,0,0,255]),1,1)
    texture.needsUpdate=true
    return texture
  },[])
  const initialUniforms=useMemo(()=>({
    resolution:{value:new Vector2()}, time:{value:0}, assembly:{value:1},
    signal:{value:0}, mode:{value:0}, bootTime:{value:12},
    voiceAge:{value:new Vector4(2,2,2,2)}, voiceStrength:{value:new Vector4()},
    accent:{value:new Color().setStyle(colors[0], 'srgb-linear')},
    earthMap:{value:placeholder},
    nightMap:{value:dark},
  }),[placeholder,dark])
  useEffect(()=>{
    let active=true
    const loader=new TextureLoader()
    const maps={earthMap:earthMapUrl,nightMap:nightMapUrl}
    const textures=Object.entries(maps).map(([uniform,url])=>loader.load(url,loaded=>{
      if(!active || !material.current) return
      material.current.uniforms[uniform].value=loaded
      invalidate()
    },undefined,error=>console.error('Earth image could not load',error)))
    return ()=>{
      active=false
      textures.forEach(texture=>texture.dispose())
      placeholder.dispose()
      dark.dispose()
    }
  },[invalidate,placeholder,dark])
  useEffect(()=>{if(reduced) invalidate()},[reduced,mode,invalidate])
  const points=useMemo(()=>{
    const positions=new Float32Array(3600*3)
    let seed=29641
    const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    for(let i=0;i<positions.length;i+=3) {
      const angle=next()*Math.PI*2
      const radius=.76+Math.floor(next()*4)*.052+(next()-.5)*.05
      positions[i]=Math.cos(angle)*radius
      positions[i+1]=Math.sin(angle)*radius
      positions[i+2]=(next()-.5)*.09
    }
    return positions
  },[])
  useFrame((_,delta)=>{
    if(!material.current) return
    const uniforms=material.current.uniforms
    const data=input.current
    const dt=Math.min(delta,.05)
    const elapsed=data.openingAt===null?12:(performance.now()-data.openingAt)/1000
    const progress=Math.min(1,elapsed/5.8)
    uniforms.resolution.value.set(size.width,size.height)
    uniforms.assembly.value=reduced?1:progress
    uniforms.signal.value=reduced?0:data.level
    uniforms.mode.value=data.mode
    uniforms.bootTime.value=reduced?12:elapsed
    const now=performance.now()
    for(let index=0; index<4; index++){
      const wave=data.voiceWaves[index]
      uniforms.voiceAge.value.setComponent(index,wave?(now-wave.at)/1000:2)
      uniforms.voiceStrength.value.setComponent(index,reduced?0:wave?.strength??0)
    }
    uniforms.accent.value.setStyle(colors[data.mode], 'srgb-linear')
    if(!reduced) uniforms.time.value+=dt*(data.mode===2?1.8:1)
    if(orbit.current) {
      orbit.current.rotation.set(.42,-.24,uniforms.time.value*.11)
      orbit.current.scale.setScalar(1.16+data.level*.1)
      orbit.current.visible=(elapsed>11.0||data.openingAt===null)&&!reduced
    }
  })
  return <>
    <mesh frustumCulled={false} renderOrder={0}>
      <planeGeometry args={[2,2]}/>
      <shaderMaterial ref={material} vertexShader={coreVertex} fragmentShader={coreFragment}
        uniforms={initialUniforms} transparent depthTest={false} depthWrite={false}/>
    </mesh>
    <group ref={orbit}>
      <points renderOrder={1}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[points,3]}/></bufferGeometry>
        <pointsMaterial color="#80bcff" size={.0048} transparent opacity={.45} depthTest={false}
          depthWrite={false} blending={AdditiveBlending}/>
      </points>
    </group>
  </>
}

class CoreBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<div className="core-fallback"/>:this.props.children}
}

export function ParticleField({input,reduced,mode}:{input:RefObject<CoreInput>;reduced:boolean;mode:number}) {
  return <CoreBoundary>
    <Canvas key={reduced?'still':'animated'} className="particles" orthographic
      camera={{position:[0,0,6],zoom:160}}
      dpr={.8} frameloop={reduced?'demand':'always'}
      gl={{antialias:false,alpha:true,powerPreference:'high-performance'}}
      fallback={<div className="core-fallback"/>}>
      <Core input={input} reduced={reduced} mode={mode}/>
    </Canvas>
  </CoreBoundary>
}
