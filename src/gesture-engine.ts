import {clamp,distance,type Point} from './hand-control.ts'

export const tools=[
  'desk','menu','ink','keys','media','slides','mouse','model',
  'windows','physics','calc','synth','macros',
] as const
export type Tool=typeof tools[number]

export type Sign=
  |'point'|'palm'|'two'|'three'|'four'|'fist'
  |'pinch'|'middle'|'ring'|'pinky'
  |'up'|'down'|'ok'|'rock'|'shaka'|'gun'|'rest'

export type Frame=Point & {sign:Sign}
export type GestureEvent=
  |'menu'|'pause'|'left'|'right'|'up'|'down'
  |'two'|'four'|'palm'|'middle'|'ring'|'pinky'
  |'ok'|'rock'|'shaka'|'gun'
  |'cw'|'ccw'|'doublePinch'
  |'tap'|'press'|'release'|'lost'

export type BimanualEvent='spread'|'clap'|'frame'
export type BimanualState={
  event?:BimanualEvent
  distance:number
  angle:number
  scaleRatio:number
  angleDelta:number
  frameRect?:{x:number;y:number;w:number;h:number}
}

export type Motion={
  point:Point
  rawVelocity:Point
  sign:Sign
  event?:GestureEvent
  progress:number
  drag:boolean
  trail:Point[]
}

/**
 * One Euro Filter (Casiez et al., ACM CHI 2012):
 * Speed-adaptive low-pass filter eliminating micro-jitter when holding still
 * while staying razor-responsive during fast sweeps.
 */
export class OneEuroFilter {
  private xPrev:number|null=null
  private dxPrev=0
  private tPrev:number|null=null
  private readonly minCutoff:number
  private readonly beta:number
  private readonly dCutoff:number
  constructor(minCutoff=1.35,beta=2.2,dCutoff=1.0){
    this.minCutoff=minCutoff
    this.beta=beta
    this.dCutoff=dCutoff
  }
  reset(){this.xPrev=null;this.dxPrev=0;this.tPrev=null}
  private alpha(cutoff:number,dt:number){
    const tau=1/(2*Math.PI*Math.max(0.01,cutoff))
    return 1/(1+tau/Math.max(0.001,dt))
  }
  filter(x:number,nowMs:number):number{
    if(this.xPrev===null||this.tPrev===null||nowMs<=this.tPrev||nowMs-this.tPrev>350){
      this.xPrev=x;this.dxPrev=0;this.tPrev=nowMs
      return x
    }
    const dt=Math.max(0.001,(nowMs-this.tPrev)/1000)
    const dx=(x-this.xPrev)/dt
    const aD=this.alpha(this.dCutoff,dt)
    const edx=aD*dx+(1-aD)*this.dxPrev
    const cutoff=this.minCutoff+this.beta*Math.abs(edx)
    const a=this.alpha(cutoff,dt)
    const smoothed=a*x+(1-a)*this.xPrev
    this.xPrev=smoothed;this.dxPrev=edx;this.tPrev=nowMs
    return smoothed
  }
}

export class OneEuroFilter2D {
  private fx:OneEuroFilter
  private fy:OneEuroFilter
  constructor(minCutoff=1.35,beta=2.2,dCutoff=1.0){
    this.fx=new OneEuroFilter(minCutoff,beta,dCutoff)
    this.fy=new OneEuroFilter(minCutoff,beta,dCutoff)
  }
  reset(){this.fx.reset();this.fy.reset()}
  filter(p:Point,nowMs:number):Point{
    return {x:this.fx.filter(p.x,nowMs),y:this.fy.filter(p.y,nowMs)}
  }
}

/**
 * Work in projected pixels so finger proportions stay invariant across camera aspect ratios.
 * Recognizes 16 distinct static hand signs (+ 'rest').
 */
export function classify(h:Point[],last:Sign='rest'):Sign {
  if(h.length!==21||h.some(p=>!Number.isFinite(p.x+p.y)))return 'rest'
  const width=distance(h[5],h[17])
  const length=distance(h[0],h[9])
  if(width<12||length<14)return 'rest'

  const [i,m,r,p]=[8,12,16,20].map(t=>
    distance(h[0],h[t])>1.14*distance(h[0],h[t-2]) &&
    distance(h[t],h[t-3])>.58*length
  )
  const thumbOut=distance(h[4],h[5])>.62*length && distance(h[4],h[17])>width*1.05
  const thumbIdx=distance(h[4],h[8])/width
  const thumbMid=distance(h[4],h[12])/width
  const thumbRing=distance(h[4],h[16])/width
  const thumbPinky=distance(h[4],h[20])/width

  // OK sign: thumb + index tip circle while middle, ring, pinky stay extended.
  if(thumbIdx<(last==='ok'?.48:.33) && m && r && p) return 'ok'
  // Precision pinches (with hysteresis).
  if(thumbIdx<(last==='pinch'?.52:.31) && (i||m||distance(h[8],h[5])>.45*length) && !(m&&r&&p)) return 'pinch'
  if(i&&!m&&thumbMid<(last==='middle'?.42:.26)) return 'middle'
  if(i&&m&&!r&&thumbRing<(last==='ring'?.42:.26)) return 'ring'
  if(i&&m&&r&&!p&&thumbPinky<(last==='pinky'?.42:.26)) return 'pinky'

  // Shaka (call-me): thumb + pinky extended, middle three curled.
  if(thumbOut && !i && !m && !r && p) return 'shaka'
  // Rock / horns: index + pinky extended, middle + ring curled.
  if(i && !m && !r && p) return 'rock'
  // Finger gun / L-shape: thumb + index extended perpendicular, rest curled.
  if(thumbOut && i && !m && !r && !p) return 'gun'

  // Count poses.
  if(i&&m&&r&&p) return thumbOut?'palm':'four'
  if(i&&m&&r&&!p) return 'three'
  if(i&&m&&!r&&!p) return 'two'
  if(i&&!m&&!r&&!p) return 'point'

  // Thumbs up / down vs closed fist.
  if(!i&&!m&&!r&&!p){
    const dy=(h[4].y-h[5].y)/length
    if(distance(h[4],h[5])>.65*length && Math.abs(h[4].x-h[2].x)<width*.78){
      if(dy<-.56) return 'up'
      if(dy>.68 && h[4].y>h[2].y+.38*length) return 'down'
    }
    if([8,12,16,20].every(t=>distance(h[t],h[0])<length*1.36)) return 'fist'
  }
  return 'rest'
}

/**
 * Dynamic circle / circular-arc motion detector inspired by kinivi's point-history classifier.
 * Computes centroid, mean radius, circularity, and signed winding angle over a sliding trail.
 */
export function detectCircle(trail:Point[]):'cw'|'ccw'|null {
  if(trail.length<14) return null
  let cx=0,cy=0
  for(const p of trail){cx+=p.x;cy+=p.y}
  cx/=trail.length;cy/=trail.length
  const radii=trail.map(p=>Math.hypot(p.x-cx,p.y-cy))
  const meanR=radii.reduce((a,b)=>a+b,0)/radii.length
  if(meanR<0.045||meanR>0.32) return null
  const variance=radii.reduce((a,r)=>a+(r-meanR)**2,0)/radii.length
  const stdRatio=Math.sqrt(variance)/meanR
  if(stdRatio>0.36) return null

  let winding=0
  for(let i=1;i<trail.length;i++){
    const a1=Math.atan2(trail[i-1].y-cy,trail[i-1].x-cx)
    const a2=Math.atan2(trail[i].y-cy,trail[i].x-cx)
    let diff=a2-a1
    while(diff>Math.PI) diff-=Math.PI*2
    while(diff<-Math.PI) diff+=Math.PI*2
    winding+=diff
  }
  if(winding>Math.PI*1.65) return 'cw'
  if(winding<-Math.PI*1.65) return 'ccw'
  return null
}

// All durations are real milliseconds. A held sign fires once until released.
// Pinches entering the frame are inert until an open pointing pose has been seen.
export class MotionGate {
  private at=0
  private since=0
  private start:Point={x:0,y:0}
  private last?:Point
  private smoother=new OneEuroFilter2D(1.35,2.2,1.0)
  private history:Point[]=[]
  private fired=false
  private ready=false
  private drag=false
  private cooldown=0
  private lastTapAt=-Infinity
  private circleCooldown=0
  sign:Sign='rest'

  reset(){
    this.sign='rest';this.last=undefined;this.ready=false;this.fired=this.drag=false
    this.at=this.since=this.cooldown=this.circleCooldown=0
    this.lastTapAt=-Infinity
    this.history=[]
    this.smoother.reset()
  }

  sample(frame:Frame,now:number,tool:Tool):Motion{
    if(this.last&&(now-this.at>280||now<this.at||distance(this.last,frame)>.46)){
      const was=this.drag
      this.reset()
      if(was)return {point:frame,rawVelocity:{x:0,y:0},sign:'rest',event:'lost',progress:0,drag:false,trail:[]}
    }
    const prev=this.last
    const dt=prev?Math.max(0.008,(now-this.at)/1000):0.016
    const point=this.smoother.filter({x:frame.x,y:frame.y},now)
    const rawVelocity=prev?{x:(point.x-prev.x)/dt,y:(point.y-prev.y)/dt}:{x:0,y:0}
    this.at=now
    this.last=point

    let event:GestureEvent|undefined,progress=0
    const sign=frame.sign
    if(sign!==this.sign){
      if(this.sign==='pinch'&&this.ready){
        if(this.drag)event='release'
        else if(now-this.since>=65 && now-this.since<480 && distance(this.start,point)<.09){
          if(now-this.lastTapAt<=460){
            event='doublePinch'
            this.lastTapAt=-Infinity
          }else{
            event='tap'
            this.lastTapAt=now
          }
        }
        this.ready=false
      }
      this.drag=false;this.sign=sign;this.since=now;this.start=point;this.fired=false
      if(sign!=='point') this.history=[]
    }

    const elapsed=now-this.since
    const dx=point.x-this.start.x,dy=point.y-this.start.y
    if((sign==='point'||sign==='palm'||sign==='four')&&elapsed>=100) this.ready=true
    if(sign==='fist'||sign==='three'||sign==='middle'||sign==='ring'||sign==='pinky') this.ready=false

    // Maintain sliding point trail for circle CW/CCW jog-wheel gesture when pointing.
    if(sign==='point' && ['media','slides','model','ink','physics','macros','mouse'].includes(tool)){
      const tail=this.history.at(-1)
      if(!tail || Math.hypot(point.x-tail.x,point.y-tail.y)>.014){
        this.history.push(point)
        if(this.history.length>26) this.history.shift()
      }
      if(now>=this.circleCooldown && this.history.length>=14){
        const circ=detectCircle(this.history)
        if(circ){
          event=circ
          this.history=[]
          this.circleCooldown=now+900
        }
      }
    }

    // Palm swipes (left / right / up / down).
    if(sign==='palm' && ['media','slides','model','mouse','windows','macros'].includes(tool) && !this.fired){
      if(elapsed>680){this.since=now;this.start=point}
      else if(elapsed>=90 && Math.abs(dx)>.18 && Math.abs(dx)>Math.abs(dy)*1.55 && now>=this.cooldown){
        event=dx<0?'left':'right';this.fired=true;this.cooldown=now+520
      } else if(tool==='windows' && elapsed>=95 && Math.abs(dy)>.19 && Math.abs(dy)>Math.abs(dx)*1.55 && now>=this.cooldown){
        event=dy<0?'up':'down';this.fired=true;this.cooldown=now+580
      }
    }

    // Pinch drag hold.
    if(sign==='pinch'&&this.ready&&(tool==='mouse'||tool==='slides'||tool==='physics')&&!this.drag&&elapsed>=280){
      event='press';this.drag=true
    }

    // Held-sign actions (single fire with cooldown & drift guard).
    const hold:Partial<Record<Sign,number>>={three:800,fist:980,palm:1200}
    if(tool==='media'||tool==='model'||tool==='slides') Object.assign(hold,{two:620,up:420,down:420})
    if(tool==='mouse') hold.middle=480
    if(tool==='windows') Object.assign(hold,{two:550,four:550,up:420,down:420,shaka:520,rock:520})
    if(tool==='physics') Object.assign(hold,{two:480,shaka:520,rock:520})
    if(tool==='macros') Object.assign(hold,{up:420,down:420,ok:480,rock:480,shaka:480,gun:480,four:520,two:520})
    if(tool==='ink') Object.assign(hold,{ok:520,shaka:520})

    const duration=hold[sign]
    if(duration&&!event&&!this.fired&&now>=this.cooldown){
      if(Math.hypot(dx,dy)>.11){this.since=now;this.start=point}
      else {
        progress=clamp(elapsed/duration,0,1)
        if(progress===1){
          event=sign==='three'?'menu':sign==='fist'?'pause':sign as GestureEvent
          this.fired=true
          this.cooldown=now+350
        }
      }
    }
    return {sign,point,rawVelocity,event,progress,drag:this.drag,trail:this.history}
  }
}

/**
 * Bimanual (Two-Hand) spatial gesture detector for Apple-Vision / Iron-Man control:
 * - Two-hand pinch/L-shape frame crop box for OS screenshot
 * - Two-hand spread apart (open palms) -> Task View
 * - Two-hand clap/converge (open palms) -> Show Desktop
 * - Continuous distance ratio & angle delta for 3D CAD / Synth
 */
export class BimanualGate {
  private prevDist=0
  private frameStart:number|null=null
  private frameHeld=false
  private prevAngle=0
  private baseDist=0
  private cooldown=0
  private seenAt=0

  reset(){
    this.frameStart=null;this.frameHeld=false
    this.prevDist=0;this.prevAngle=0;this.baseDist=0;this.seenAt=0
  }

  sample(h1:Point[],s1:Sign,h2:Point[],s2:Sign,w:number,h:number,now:number):BimanualState {
    if(now-this.seenAt>350) this.reset()
    this.seenAt=now
    const p1={x:h1[9].x/w,y:h1[9].y/h}
    const p2={x:h2[9].x/w,y:h2[9].y/h}
    const dist=Math.hypot(p2.x-p1.x,p2.y-p1.y)
    const angle=Math.atan2(p2.y-p1.y,p2.x-p1.x)
    const scaleRatio=this.prevDist>0.04?clamp(dist/this.prevDist,0.65,1.55):1
    let angleDelta=this.prevDist>0.04?angle-this.prevAngle:0
    while(angleDelta>Math.PI) angleDelta-=Math.PI*2
    while(angleDelta<-Math.PI) angleDelta+=Math.PI*2

    let event:BimanualEvent|undefined
    let frameRect:{x:number;y:number;w:number;h:number}|undefined

    // Two-hand frame gesture (gun/L-shape on both hands) creates a live capture box.
    if((s1==='gun'||s1==='pinch') && (s2==='gun'||s2==='pinch')){
      const c1={x:h1[8].x/w,y:h1[8].y/h}, c2={x:h2[8].x/w,y:h2[8].y/h}
      const x=Math.min(c1.x,c2.x), y=Math.min(c1.y,c2.y)
      const bw=Math.abs(c2.x-c1.x), bh=Math.abs(c2.y-c1.y)
      if(bw>0.12 && bh>0.10){
        frameRect={x,y,w:bw,h:bh}
      }
    }
    if(frameRect&&s1==='gun'&&s2==='gun'){
      this.frameStart??=now
      if(!this.frameHeld&&now-this.frameStart>=550&&now>=this.cooldown){
        event='frame'
        this.frameHeld=true
        this.cooldown=now+1500
      }
    }else{
      this.frameStart=null
      this.frameHeld=false
    }

    // Open-palm spread apart (Task View) or converge clap (Show Desktop).
    if(s1==='palm' && s2==='palm'){
      if(!this.baseDist) this.baseDist=dist
      else if(now>=this.cooldown){
        if(dist-this.baseDist>0.24){
          event='spread'
          this.cooldown=now+1200
          this.baseDist=dist
        } else if(this.baseDist-dist>0.24 && dist<0.22){
          event='clap'
          this.cooldown=now+1200
          this.baseDist=dist
        }
      }
    } else {
      this.baseDist=0
    }

    this.prevDist=dist
    this.prevAngle=angle
    return {event,distance:dist,angle,scaleRatio,angleDelta,frameRect}
  }
}

export class Dwell {
  private key=''
  private start=0
  private used=false
  reset(){this.key='';this.used=false;this.start=0}
  update(key:string,now:number,delay=680){
    if(!key){this.reset();return {progress:0,fire:false}}
    if(key!==this.key){this.key=key;this.start=now;this.used=false}
    const progress=clamp((now-this.start)/delay,0,1)
    const fire=progress===1&&!this.used
    if(fire)this.used=true
    return {progress,fire}
  }
}
