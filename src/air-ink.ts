import type {Point} from './hand-control.ts'

export type Brush='pen'|'glow'|'laser'|'erase'|'line'|'arrow'|'box'|'circle'|'triangle'
export type Stroke={brush:Brush; size:number; color:string; points:Point[]; createdAt?:number; symmetry?:number}

/**
 * Dollar-inspired geometric auto-shape recognizer:
 * Converts rough freehand strokes into crisp lines, circles/ellipses, rectangles, or triangles.
 */
export function recognizeShape(points:Point[]):{brush:Brush;points:Point[]}|null {
  if(points.length<5) return null
  const first=points[0], last=points.at(-1)!
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,pathLen=0
  for(let i=0;i<points.length;i++){
    const p=points[i]
    if(p.x<minX)minX=p.x; if(p.y<minY)minY=p.y
    if(p.x>maxX)maxX=p.x; if(p.y>maxY)maxY=p.y
    if(i>0) pathLen+=Math.hypot(p.x-points[i-1].x,p.y-points[i-1].y)
  }
  const w=maxX-minX, h=maxY-minY
  const diag=Math.hypot(w,h)
  if(diag<0.04 || pathLen<0.04) return null

  // Straight line check: path length closely matches endpoint chord.
  const endDist=Math.hypot(last.x-first.x,last.y-first.y)
  if(endDist/pathLen>0.89){
    return {brush:'line',points:[first,last]}
  }

  // Closed loop check (start close to end).
  if(endDist/diag<0.38 && w>0.03 && h>0.03){
    const cx=(minX+maxX)/2, cy=(minY+maxY)/2
    const rx=w/2, ry=h/2
    let errSum=0
    for(const p of points){
      const d=Math.hypot((p.x-cx)/Math.max(rx,1e-4),(p.y-cy)/Math.max(ry,1e-4))
      errSum+=Math.abs(d-1)
    }
    const meanErr=errSum/points.length
    if(meanErr<0.21){
      return {brush:'circle',points:[{x:minX,y:minY},{x:maxX,y:maxY}]}
    }
    const step=Math.max(1,Math.floor(points.length/16))
    let corners=0
    for(let i=step;i<points.length-step;i+=step){
      const v1x=points[i].x-points[i-step].x, v1y=points[i].y-points[i-step].y
      const v2x=points[i+step].x-points[i].x, v2y=points[i+step].y-points[i].y
      const l1=Math.hypot(v1x,v1y), l2=Math.hypot(v2x,v2y)
      if(l1>0.008 && l2>0.008){
        const cos=(v1x*v2x+v1y*v2y)/(l1*l2)
        if(cos<0.52) corners++
      }
    }
    if(corners>=2 && corners<=3){
      return {brush:'triangle',points:[{x:minX,y:minY},{x:maxX,y:maxY}]}
    }
    return {brush:'box',points:[{x:minX,y:minY},{x:maxX,y:maxY}]}
  }
  return null
}

// Store normalized paths, not screenshots or frames. A clear is reversible.
export class Sketch {
  private strokes:Stroke[]=[]
  private future:Stroke[]=[]
  private live?:Stroke
  private points=0
  brush:Brush='pen'
  color='#59f2ff'
  size=5
  autoShape=false
  symmetry=1
  get count(){return this.strokes.length}
  get active(){return !!this.live}
  get canRedo(){return !!this.future.length}
  get full(){return this.points>=45000||this.strokes.length>=600}
  get hasLaser(){return this.strokes.some(s=>s.brush==='laser') || this.live?.brush==='laser'}

  add(point:Point,erase=false){
    if(this.full)return
    if(!this.live){
      this.live={
        points:[],
        size:this.size,
        color:this.color,
        brush:erase?'erase':this.brush,
        createdAt:performance.now(),
        symmetry:this.symmetry,
      }
    }
    const list=this.live.points
    const prev=list.at(-1)
    if(prev && Math.hypot(point.x-prev.x,point.y-prev.y)<.002)return
    if(list.length>=2 && !['erase','pen','glow','laser'].includes(this.live.brush)) list.pop()
    if(this.points+list.length<45000) list.push({...point})
  }

  end(cancel=false){
    if(this.live?.points.length && !cancel){
      let finalized=this.live
      if(this.autoShape && (finalized.brush==='pen'||finalized.brush==='glow')){
        const snap=recognizeShape(finalized.points)
        if(snap) finalized={...finalized,brush:snap.brush,points:snap.points}
      }
      finalized={...finalized,createdAt:performance.now()}
      this.points+=finalized.points.length
      this.strokes.push(finalized)
      this.future=[]
    }
    this.live=undefined
  }

  pruneLaser(now=performance.now(),ttlMs=2600){
    const before=this.strokes.length
    this.strokes=this.strokes.filter(s=>s.brush!=='laser' || !s.createdAt || now-s.createdAt<ttlMs)
    if(this.strokes.length!==before){
      this.points=this.strokes.reduce((n,s)=>n+s.points.length,0)
      return true
    }
    return false
  }

  undo(){
    this.end()
    const item=this.strokes.pop()
    if(item){this.future.push(item);this.points-=item.points.length}
  }
  redo(){
    const item=this.future.pop()
    if(item){this.strokes.push(item);this.points+=item.points.length}
  }
  clear(){
    this.end()
    if(!this.strokes.length)return
    this.future=[]
    this.strokes.push({brush:'erase',size:0,points:[],color:''})
    // Retain one canvas before a clear for undo without accumulating hidden pages.
    if(this.full){
      let cut=this.strokes.length-2
      while(cut>=0&&this.strokes[cut].points.length)cut--
      this.strokes=cut>=0?this.strokes.slice(cut+1):[]
      if(this.strokes.length>=600)this.strokes=[]
    }
    this.points=this.strokes.reduce((n,s)=>n+s.points.length,0)
  }

  private drawPrimitive(ctx:CanvasRenderingContext2D,stroke:Stroke,w:number,h:number,alpha=1){
    const {points,brush,color,size}=stroke
    const x=points[0].x*w,y=points[0].y*h,last=points.at(-1)!
    const dx=last.x*w-x,dy=last.y*h-y
    ctx.save()
    ctx.globalAlpha=alpha
    ctx.globalCompositeOperation=brush==='erase'?'destination-out':'source-over'
    ctx.strokeStyle=brush==='laser'?'#ff4f7a':color
    ctx.lineWidth=brush==='erase'?Math.max(32,size*4):brush==='laser'?Math.max(4,size):size
    if(brush==='glow'||brush==='laser'){
      ctx.shadowColor=brush==='laser'?'#ff2d60':color
      ctx.shadowBlur=brush==='laser'?18:16
    }
    ctx.beginPath()
    if(brush==='box'){
      ctx.rect(x,y,dx,dy)
    }else if(brush==='circle'){
      ctx.ellipse(x+dx/2,y+dy/2,Math.abs(dx/2),Math.abs(dy/2),0,0,Math.PI*2)
    }else if(brush==='triangle'){
      ctx.moveTo(x+dx/2,y)
      ctx.lineTo(x+dx,y+dy)
      ctx.lineTo(x,y+dy)
      ctx.closePath()
    }else if(brush==='arrow'){
      ctx.moveTo(x,y)
      ctx.lineTo(last.x*w,last.y*h)
      const ang=Math.atan2(dy,dx)
      const head=Math.max(14,size*3.2)
      ctx.moveTo(last.x*w,last.y*h)
      ctx.lineTo(last.x*w-head*Math.cos(ang-0.45),last.y*h-head*Math.sin(ang-0.45))
      ctx.moveTo(last.x*w,last.y*h)
      ctx.lineTo(last.x*w-head*Math.cos(ang+0.45),last.y*h-head*Math.sin(ang+0.45))
    }else{
      ctx.moveTo(x,y)
      if(points.length===1) ctx.lineTo(x+.1,y)
      else for(const p of points.slice(1)) ctx.lineTo(p.x*w,p.y*h)
    }
    ctx.stroke()
    ctx.restore()
  }

  paint(canvas:HTMLCanvasElement,now=performance.now()){
    const ctx=canvas.getContext('2d')
    if(!ctx)return
    const w=canvas.width,h=canvas.height
    ctx.clearRect(0,0,w,h)
    ctx.lineJoin=ctx.lineCap='round'
    for(const stroke of this.live?[...this.strokes,this.live]:this.strokes){
      if(!stroke.points.length){ctx.clearRect(0,0,w,h);continue}
      const sym=stroke.symmetry??1
      let alpha=1
      if(stroke.brush==='laser' && stroke.createdAt && stroke!==this.live){
        alpha=Math.max(0,1-(now-stroke.createdAt)/2600)
        if(alpha<=0.02) continue
      }
      if(sym<=1 || stroke.brush==='erase'){
        this.drawPrimitive(ctx,stroke,w,h,alpha)
      }else{
        for(let i=0;i<sym;i++){
          ctx.save()
          ctx.translate(w/2,h/2)
          ctx.rotate((Math.PI*2*i)/sym)
          ctx.translate(-w/2,-h/2)
          this.drawPrimitive(ctx,stroke,w,h,alpha)
          ctx.restore()
        }
      }
    }
    ctx.globalCompositeOperation='source-over'
  }
}
