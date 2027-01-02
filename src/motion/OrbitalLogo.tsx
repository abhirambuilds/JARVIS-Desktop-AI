import {useId} from 'react'
// Prompt 233 & 239 — Animated orbital J logo built from public/identity/jarvis.svg + accessible agent badge.
import type { Speaker } from '../voice-gate'
import './motion.css'

export function OrbitalLogo({
  size = 44,
  reduced = false,
  speaker = 'jarvis',
  state = 'idle',
}: {
  size?: number
  reduced?: boolean
  speaker?: Speaker
  state?: 'idle' | 'listening' | 'thinking' | 'speaking' | 'error'
}) {
  const uid=useId()
  const cls = `orb-j orb-${speaker} orb-state-${state}${reduced ? ' orb-reduced' : ''}`
  return <span className={cls} role="img" aria-label={speaker === 'friday' ? 'FRIDAY orbital mark' : 'JARVIS orbital mark'}>
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        <linearGradient id={uid+"-rim"} x1="0" y1="0" x2=".68" y2="1">
          <stop stopColor={speaker === 'friday' ? '#9cffde' : '#84fcff'}/>
          <stop offset="1" stopColor={speaker === 'friday' ? '#1f8f9e' : '#3473cf'}/>
        </linearGradient>
        <linearGradient id={uid+"-arm"} x1=".63" y1="0" x2=".3" y2="1">
          <stop stopColor="#cbffff"/>
          <stop offset=".6" stopColor={speaker === 'friday' ? '#3be6b8' : '#00ccea'}/>
          <stop offset="1" stopColor={speaker === 'friday' ? '#1c78a8' : '#3973ff'}/>
        </linearGradient>
      </defs>
      <rect x="9" y="9" width="494" height="494" rx="116" fill="#05142e" stroke={"url(#"+uid+"-rim)"} strokeWidth="8"/>
      <path className="orb-arc-1" d="M79 263C67 130 214 34 337 96C209 54 102 141 94 250Z" fill={"url(#"+uid+"-arm)"}/>
      <path className="orb-arc-2" d="M432 236C449 373 307 479 175 415C303 457 411 370 417 249Z" fill={"url(#"+uid+"-arm)"}/>
      <circle className="orb-sat" cx="387" cy="138" r="14" fill="#c9ffff"/>
      <path d="M379 165L312 310Q279 381 211 381C156 381 119 353 113 303L176 281Q170 319 214 319Q239 319 255 286L291 209Z" fill={"url(#"+uid+"-arm)"}/>
      <path d="M194 165H379L291 226H148Z" fill="#e8ffff"/>
    </svg>
  </span>
}
