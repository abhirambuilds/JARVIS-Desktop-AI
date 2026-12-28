export type Point={x:number;y:number}
export type Finger=Point & {pinched:boolean}
export type Pose=Point & {size:number;angle:number}
export const homePose=():Pose=>({x:.5,y:.46,size:1,angle:0})
export const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)

// Mirror and crop landmarks exactly like the object-fit:cover selfie preview.
export function project(p:Point,w:number,h:number,videoWidth:number,videoHeight:number) {
  const scale=Math.max(w/videoWidth,h/videoHeight)
  return {x:w/2+(.5-p.x)*videoWidth*scale,y:h/2+(p.y-.5)*videoHeight*scale}
}
export function fingertip(hand:Point[],held:boolean):Finger {
  const span=distance(hand[5],hand[17])
  return {...hand[8],pinched:span>0 && distance(hand[4],hand[8])<span*(held?.55:.36)}
}

export class Grip {
  private initial?:{points:Point[];base:Pose}
  update(pose:Pose,hands:Finger[],w:number,h:number) {
    const points=hands.filter(p=>p.pinched).sort((a,b)=>a.x-b.x)
    if(!points.length){this.initial=undefined;return}
    if(!this.initial || this.initial.points.length!==points.length){
      this.initial={points,base:{...pose}}
      return
    }
    const {points:start,base}=this.initial
    if(points.length===1){
      pose.x=clamp(base.x+(points[0].x-start[0].x)/w,.1,.9)
      pose.y=clamp(base.y+(points[0].y-start[0].y)/h,.18,.76)
    } else {
      const tilt=(p:Point[])=>Math.atan2(p[1].y-p[0].y,p[1].x-p[0].x)
      pose.angle=base.angle+tilt(points)-tilt(start)
      pose.size=clamp(base.size*distance(points[0],points[1])/Math.max(distance(start[0],start[1]),40),.45,1.85)
    }
  }
}
