type XY = {x:number;y:number}
export type OrbitDelta = {yaw:number;pitch:number;roll:number;zoom:number;panX:number;panY:number}
export type OrbitPort = {current:((d:OrbitDelta)=>void)|null}
type Grip = XY & {span:number;angle:number;time:number;pair:boolean}

// Use frame-to-frame deltas so releasing the model leaves the camera in place.
// An axis has no preferred end. Reordering the two hands must not flip the view.
export class OrbitGesture {
  private last:Grip|null=null
  reset(){ this.last=null }
  sample(points:XY[],width:number,height:number,time:number):OrbitDelta|null {
    const [a,b]=points
    const size=Math.min(width,height)
    if(!a||points.length>2||!(size>0)||points.some(p=>!Number.isFinite(p.x+p.y))){
      this.reset()
      return null
    }
    const span=b?Math.hypot(b.x-a.x,b.y-a.y)/size:0
    if(b&&span<.12){this.reset();return null}
    const next={x:(a.x+(b?.x??a.x))/(2*size),y:(a.y+(b?.y??a.y))/(2*size),
      span,angle:b?Math.atan2(b.y-a.y,b.x-a.x):0,pair:!!b,time}
    const old=this.last
    this.last=next
    if(!old||old.pair!==next.pair||time-old.time>200||time<=old.time)return null
    const x=next.x-old.x,y=next.y-old.y
    const turn=(next.angle-old.angle)*2
    const roll=Math.atan2(Math.sin(turn),Math.cos(turn))/2
    const zoom=b?old.span/span:1
    if(Math.hypot(x,y)>.18||Math.abs(roll)>.48||zoom<.7||zoom>1.45)return null
    return {yaw:b?0:-x*4,pitch:b?0:y*3,roll,zoom,panX:b?-x:0,panY:b?y:0}
  }
}
