import {clamp,distance,type Finger,type Point,type Pose} from './hand-control.ts'

export type Panel = 'entity'|'study'|'model'
export type Placement = Pose & {locked:boolean}
export type Side = 'left'|'right'
export const initialPanels=():Record<Panel,Placement>=>({
  entity:{x:.5,y:.48,size:.52,angle:0,locked:false},
  study:{x:.22,y:.43,size:1,angle:0,locked:false},
  model:{x:.74,y:.43,size:1,angle:0,locked:false}
})
export function aim(p:Point,side:Side,reach:number,w:number,h:number){
  const origin=side==='right'?.58:.42
  return {x:clamp((origin+(p.x/w-origin)*reach)*w,0,w),y:clamp(h/2+(p.y-h/2)*reach,0,h)}
}
const center=(a:Point,b?:Point)=>b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a
const tilt=(a:Point,b:Point)=>Math.atan2(b.y-a.y,b.x-a.x)
export function snap(p:Placement,x?:number){
  if(p.locked)return
  if(x!==undefined)p.x=x
  else for(const lane of [.23,.5,.77])if(Math.abs(lane-p.x)<.045)p.x=lane
  if(Math.abs(p.y-.44)<.045)p.y=.44
}

// A grasp is a transaction. Only a visible release commits the new layout.
export class PanelGrab{
  active?:Panel
  private original?:Placement
  private base?:Placement
  private start:Point[]=[]
  private lastAt=0
  private armed=false
  private participants=0
  private lastAngle=0
  private rotation=0

  cancel(panels:Record<Panel,Placement>){
    if(this.active && this.original)Object.assign(panels[this.active],this.original)
    this.active=undefined
    this.start=[]
    this.armed=false
    this.participants=0
  }

  update(panels:Record<Panel,Placement>, target:Panel|null, hands:Finger[], w:number,h:number,now:number){
    if(!hands.length || (this.active && (hands.length<this.participants || now-this.lastAt>280))){
      this.cancel(panels)
      return
    }
    this.lastAt=now
    const points=hands.filter(p=>p.pinched)
    if(!points.length){
      if(this.active) snap(panels[this.active])
      this.active=undefined
      this.start=[]
      this.armed=true
      this.participants=0
      return
    }
    if(!this.active){
      if(!this.armed)return
      this.armed=false
      if(!target || panels[target].locked || !hands[0].pinched)return
      this.active=target
      this.original={...panels[target]}
    }
    const p=panels[this.active]
    if(p.locked){this.cancel(panels);return}
    if(!this.base || this.start.length!==points.length){
      this.start=points
      this.base={...p}
      this.participants=hands.length
      this.lastAngle=points.length===2?tilt(points[0],points[1]):0
      this.rotation=0
      return
    }
    const a=center(this.start[0],this.start[1]), b=center(points[0],points[1])
    if(points.length===2){
      const initial=distance(this.start[0],this.start[1])
      const span=distance(points[0],points[1])
      if(initial<32 || span<26){this.cancel(panels);return}
      const angle=tilt(points[0],points[1])
      const delta=angle-this.lastAngle
      // The axis is undirected. Swapping the two tracked hands must not rotate the panel by π.
      this.rotation+=Math.atan2(Math.sin(2*delta),Math.cos(2*delta))/2
      this.lastAngle=angle
      p.angle=this.base.angle+this.rotation
      p.size=clamp(this.base.size*span/initial,this.active==='entity'?.28:.72,this.active==='study'?1.38:1.9)
    }
    const pad=this.active==='entity'?.1:this.active==='study'?.16*p.size:.19
    p.x=clamp(this.base.x+(b.x-a.x)/w,pad,1-pad)
    p.y=clamp(this.base.y+(b.y-a.y)/h,.25,.62)
  }
}
