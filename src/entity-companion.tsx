import {useState} from 'react'
import type {VoiceStatus} from './voice'

/**
 * Interactive floating desktop companion ("Entity Orb", inspired by Open Skydive's Skywing).
 * Reacts live to JARVIS/FRIDAY state and gracefully dodges the cursor when hovered.
 */
export function EntityCompanion({status,onClick}:{status:VoiceStatus;onClick:()=>void}){
  const [corner,setCorner]=useState<'br'|'bl'|'tr'|'tl'>('br')
  function dodge(){
    const order:('br'|'bl'|'tr'|'tl')[]=['br','bl','tl','tr']
    setCorner(prev=>order[(order.indexOf(prev)+1)%order.length])
  }
  const pos={
    br:{right:22,bottom:84},
    bl:{left:22,bottom:84},
    tr:{right:22,top:72},
    tl:{left:22,top:72},
  }[corner]
  const tone=status.pendingApproval?'#ffd066'
    :status.interrupted?'#ff6d88'
    :status.stage==='speaking'?'#58ffe2'
    :status.stage==='processing'?'#b29cff'
    :status.stage==='listening'?'#4fe4ff'
    :'#2a7ca8'

  return <button
    className="entity-companion"
    onPointerEnter={dodge}
    onClick={onClick}
    title={`Entity companion · ${status.speaker.toUpperCase()} (${status.stage}) — click to open Capsule`}
    aria-label="Entity companion orb"
    style={{
      position:'fixed',
      ...pos,
      zIndex:62,
      width:52,
      height:52,
      borderRadius:'999px',
      border:`1.5px solid ${tone}`,
      background:`radial-gradient(circle at 38% 36%, #eaffff 0%, ${tone} 28%, rgba(4,16,32,0.92) 72%)`,
      boxShadow:`0 0 24px ${tone}88, inset 0 0 12px ${tone}`,
      transition:'all 0.32s cubic-bezier(0.22, 1, 0.36, 1)',
      cursor:'pointer',
      padding:0,
    }}
  />
}
