import {Canvas, useFrame} from '@react-three/fiber'
import {useMemo, useRef} from 'react'
import * as THREE from 'three'

function Particles({reduced}:{reduced:boolean}) {
  const group=useRef<THREE.Group>(null)
  const layers=useMemo(()=>[0,1,2].map(layer=>{
    const count=layer===0?700:500
    const points=new Float32Array(count*3)
    let seed=173+layer*173
    const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
    for(let i=0;i<count;i++){
      const angle=random()*Math.PI*2
      const radius=1.35+layer*.2+(random()-.5)*.13
      points[i*3]=Math.cos(angle)*radius
      points[i*3+1]=Math.sin(angle)*radius
      points[i*3+2]=(random()-.5)*.18
    }
    return points
  }),[])
  useFrame((_,delta)=>{
    if(group.current && !reduced) group.current.rotation.z+=Math.min(delta,.05)*.045
  })
  return <group ref={group} rotation={[.18,.12,-.3]}>{layers.map((positions,i)=>
    <points key={i} rotation={[i*.12, i*.14, i*.9]}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions,3]}/></bufferGeometry>
      <pointsMaterial color={i===2?'#ffb97b':'#72efff'} size={i===0?.008:.006}
        transparent opacity={i===0?.8:.55} depthWrite={false} blending={THREE.AdditiveBlending}/>
    </points>)}</group>
}

export function ParticleField({reduced}:{reduced:boolean}) {
  return <Canvas className="particles" orthographic camera={{position:[0,0,5],zoom:125}}
    dpr={1} frameloop={reduced?'demand':'always'} gl={{antialias:false,alpha:true,powerPreference:'high-performance'}}>
    <Particles reduced={reduced}/>
  </Canvas>
}
