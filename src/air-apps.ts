// Pure local engines for Halo Mode's advanced camera tools:
// predictive Air Keyboard dictionary, safe deterministic Air Calculator,
// 2D orbital Physics Sandbox, Gesture Macro Deck, and Air Synth musical scales.

import type {Sign} from './gesture-engine.ts'

// ── 1. Predictive Air Keyboard (local zero-cloud vocabulary) ──────────────────
const WORD_LIST = [
  'the','and','that','have','for','not','with','you','this','but','from','they','will','would',
  'hello','thanks','thank','please','sorry','great','ready','working','check','today','tomorrow',
  'meeting','project','assignment','submit','report','voltage','current','resistance','power',
  'circuit','energy','signal','frequency','matrix','vector','integral','theorem','equation',
  'python','script','function','class','return','import','async','await','error','debug','fixed',
  'jarvis','friday','calculator','notepad','chrome','youtube','whatsapp','gmail','vscode','github',
  'explain','simplify','summary','example','question','answer','search','open','close','create',
  'update','review','confirm','cancel','send','draft','message','email','notes','study','model',
  'print','layer','scale','rotate','screen','camera','voice','gesture','keyboard','mouse','window',
  'physics','design','system','status','online','local','build','test','passed','completed',
]

export function suggestWords(buffer:string,limit=4):string[] {
  const match=/([a-zA-Z]{2,})$/.exec(buffer)
  if(!match) return ['hello','thanks','meeting','please'].slice(0,limit)
  const prefix=match[1].toLowerCase()
  return WORD_LIST.filter(w=>w.startsWith(prefix) && w!==prefix).slice(0,limit)
}

export function applySuggestion(buffer:string,word:string):string {
  return buffer.replace(/[a-zA-Z]{2,}$/,word+' ')
}

export const QUICK_SNIPPETS = [
  {label:'Hi',text:'Hello, '},
  {label:'Thx',text:'Thanks! '},
  {label:'Ohm',text:'V = I * R'},
  {label:'Sync',text:'Checking this now. '},
]

// ── 2. Safe deterministic Air Calculator (recursive descent, zero eval) ──────
export function evalCalc(raw:string):string {
  const expr=raw.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/\s+/g,'')
  if(!expr || expr.length>64 || !/^[\d.+\-*/^()%√]+$/.test(expr)) return 'Error'
  let pos=0
  const peek=()=>expr[pos]
  const consume=()=>expr[pos++]

  function parseExpr():number {
    let left=parseTerm()
    while(peek()==='+'||peek()==='-'){
      const op=consume()
      const right=parseTerm()
      left=op==='+'?left+right:left-right
    }
    return left
  }
  function parseTerm():number {
    let left=parsePow()
    while(peek()==='*'||peek()==='/'||peek()==='%'){
      const op=consume()
      const right=parsePow()
      if(op==='*') left*=right
      else if(op==='/') left=right===0?NaN:left/right
      else left=right===0?NaN:left%right
    }
    return left
  }
  function parsePow():number {
    let base=parseUnary()
    if(peek()==='^'){
      consume()
      const exp=parsePow()
      if(Math.abs(exp)>40) return NaN
      base=Math.pow(base,exp)
    }
    return base
  }
  function parseUnary():number {
    if(peek()==='-'){consume();return -parseUnary()}
    if(peek()==='+'){consume();return parseUnary()}
    if(peek()==='√'){consume();const v=parseUnary();return v<0?NaN:Math.sqrt(v)}
    return parseAtom()
  }
  function parseAtom():number {
    if(peek()==='('){
      consume()
      const v=parseExpr()
      if(peek()!==')') throw Error('Unbalanced')
      consume()
      return v
    }
    const start=pos
    while(/[\d.]/.test(peek()??'')) consume()
    if(pos===start) throw Error('Expected number')
    const n=Number(expr.slice(start,pos))
    if(!Number.isFinite(n)) throw Error('Invalid number')
    return n
  }
  try{
    const val=parseExpr()
    if(pos!==expr.length || !Number.isFinite(val)) return 'Error'
    if(Math.abs(val)<1e-12) return '0'
    if(Math.abs(val-Math.round(val))<1e-10) return String(Math.round(val))
    return Number(val.toPrecision(10)).toString()
  }catch{
    return 'Error'
  }
}

// ── 3. Interactive 2D Orbital Physics Sandbox (inspired by Jarvis1.0) ────────
export type Orb={x:number;y:number;vx:number;vy:number;r:number;hue:number;grabbed?:boolean}

export class PhysicsWorld {
  orbs:Orb[]=[]
  gravity=0.18
  zeroG=false
  shockwave=0
  vortexDir=0
  private grabIdx=-1

  constructor(count=22){this.seed(count)}

  seed(count=22){
    this.orbs=Array.from({length:count},(_,i)=>({
      x:0.2+((i*0.37)%0.6),
      y:0.2+((i*0.23)%0.5),
      vx:(((i*7)%11)-5)*0.0012,
      vy:(((i*13)%9)-4)*0.001,
      r:0.014+((i%4)*0.005),
      hue:i%3===0?42:192+(i%5)*6,
    }))
    this.grabIdx=-1
  }

  burst(x:number,y:number,n=6){
    for(let i=0;i<n && this.orbs.length<55;i++){
      const a=(Math.PI*2*i)/n
      this.orbs.push({x,y,vx:Math.cos(a)*0.012,vy:Math.sin(a)*0.012,r:0.014+(i%3)*0.004,hue:i%2===0?190:40})
    }
  }

  blast(x:number,y:number){
    this.shockwave=1
    for(const o of this.orbs){
      const dx=o.x-x,dy=o.y-y,d=Math.max(0.04,Math.hypot(dx,dy))
      const force=0.022/d
      o.vx+=(dx/d)*force*0.08
      o.vy+=(dy/d)*force*0.08
    }
  }

  step(cursor:{x:number;y:number}|null,sign:Sign,velocity:{x:number;y:number},dt=0.016){
    const s=Math.min(0.05,Math.max(0.004,dt))*60
    this.shockwave=Math.max(0,this.shockwave-0.06*s)
    this.vortexDir*=Math.pow(0.96,s)

    if(cursor && sign==='pinch'){
      if(this.grabIdx<0){
        let best=-1,bestD=0.09
        for(let i=0;i<this.orbs.length;i++){
          const d=Math.hypot(this.orbs[i].x-cursor.x,this.orbs[i].y-cursor.y)
          if(d<bestD){bestD=d;best=i}
        }
        this.grabIdx=best
      }
      if(this.grabIdx>=0){
        const orb=this.orbs[this.grabIdx]
        orb.grabbed=true
        orb.x=cursor.x; orb.y=cursor.y
        orb.vx=velocity.x*0.022
        orb.vy=velocity.y*0.022
      }
    }else if(this.grabIdx>=0){
      this.orbs[this.grabIdx].grabbed=false
      this.grabIdx=-1
    }

    for(const o of this.orbs){
      if(o.grabbed) continue
      if(!this.zeroG) o.vy+=this.gravity*0.0018*s

      if(cursor){
        const dx=cursor.x-o.x, dy=cursor.y-o.y
        const d2=Math.max(0.0025,dx*dx+dy*dy)
        const d=Math.sqrt(d2)
        if(sign==='point'){
          // Gentle magnetic attraction toward index finger.
          const pull=0.00018/d2
          o.vx+=(dx/d)*Math.min(0.0025,pull)*s
          o.vy+=(dy/d)*Math.min(0.0025,pull)*s
        }else if(sign==='fist'){
          // Strong black-hole gravity well.
          const pull=0.00055/d2
          o.vx+=(dx/d)*Math.min(0.006,pull)*s
          o.vy+=(dy/d)*Math.min(0.006,pull)*s
        }else if(sign==='palm'){
          // Repulsion field pushing orbs away.
          const push=0.00035/d2
          o.vx-=(dx/d)*Math.min(0.0045,push)*s
          o.vy-=(dy/d)*Math.min(0.0045,push)*s
        }
      }

      if(Math.abs(this.vortexDir)>0.02){
        const cx=0.5,cy=0.5,dx=o.x-cx,dy=o.y-cy
        const d=Math.max(0.05,Math.hypot(dx,dy))
        o.vx+=(-dy/d)*0.0012*this.vortexDir*s
        o.vy+=(dx/d)*0.0012*this.vortexDir*s
      }

      o.vx*=Math.pow(0.992,s)
      o.vy*=Math.pow(0.992,s)
      o.x+=o.vx*s
      o.y+=o.vy*s

      if(o.x<o.r){o.x=o.r;o.vx=Math.abs(o.vx)*0.82}
      if(o.x>1-o.r){o.x=1-o.r;o.vx=-Math.abs(o.vx)*0.82}
      if(o.y<o.r){o.y=o.r;o.vy=Math.abs(o.vy)*0.82}
      if(o.y>1-o.r){o.y=1-o.r;o.vy=-Math.abs(o.vy)*0.82}
    }
  }
}

// ── 4. Gesture Macro Deck (safe allowlisted OS shortcuts) ────────────────────
export type MacroBinding={gesture:string;label:string;action:string}
export const DEFAULT_MACROS:MacroBinding[]=[
  {gesture:'ok',label:'OK sign',action:'copy'},
  {gesture:'rock',label:'Rock horns',action:'paste'},
  {gesture:'shaka',label:'Shaka',action:'screenshot'},
  {gesture:'gun',label:'Finger gun',action:'task view'},
  {gesture:'four',label:'4 fingers',action:'new tab'},
  {gesture:'two',label:'Peace (V)',action:'play pause'},
  {gesture:'up',label:'Thumb up',action:'volume up'},
  {gesture:'down',label:'Thumb down',action:'volume down'},
  {gesture:'cw',label:'Circle CW',action:'redo'},
  {gesture:'ccw',label:'Circle CCW',action:'undo'},
  {gesture:'doublePinch',label:'Double pinch',action:'toggle mute'},
]

// ── 5. Air Synth pentatonic musical scale (sci-fi ambient harmony) ───────────
const SCALE_HZ=[196.0,220.0,261.63,293.66,329.63,392.0,440.0,523.25,587.33,659.25,783.99,880.0]
const SCALE_NAMES=['G3','A3','C4','D4','E4','G4','A4','C5','D5','E5','G5','A5']

export function noteForHand(xNorm:number,yNorm:number){
  const idx=Math.min(SCALE_HZ.length-1,Math.max(0,Math.floor((1-Math.min(1,Math.max(0,yNorm)))*SCALE_HZ.length)))
  const cutoff=Math.round(350+Math.min(1,Math.max(0,xNorm))*3400)
  return {freq:SCALE_HZ[idx],name:SCALE_NAMES[idx],cutoff,index:idx}
}
