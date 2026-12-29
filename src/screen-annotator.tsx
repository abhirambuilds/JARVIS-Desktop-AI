import {useEffect} from 'react'
import {Crosshair,X} from 'lucide-react'
import './screen-annotator.css'

export type ScreenAnnotation={
  found:boolean
  label:string
  x:number
  y:number
  w:number
  h:number
  hint:string
  image:string
}

export function ScreenAnnotator({
  annotation,
  onClose,
}:{
  annotation:ScreenAnnotation
  onClose:()=>void
}){
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()}
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[onClose])

  const cx=(annotation.x+annotation.w/2)*100
  const cy=(annotation.y+annotation.h/2)*100

  return <div className="annot-mask" role="dialog" aria-label="Screen annotation guide">
    <div className="annot-frame">
      <img src={annotation.image} alt="Annotated screen snapshot" draggable={false}/>
      {annotation.found&&<>
        <div
          className="annot-ring"
          style={{
            left:`${annotation.x*100}%`,
            top:`${annotation.y*100}%`,
            width:`${annotation.w*100}%`,
            height:`${annotation.h*100}%`,
          }}
        >
          <span className="annot-badge"><Crosshair size={12}/> {annotation.label}</span>
        </div>
        <svg className="annot-arrow" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <marker id="annotHead" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#68f5ff"/>
            </marker>
          </defs>
          <line
            x1={cx>50?cx-14:cx+14}
            y1={cy>50?cy-14:cy+14}
            x2={cx}
            y2={cy}
            stroke="#68f5ff"
            strokeWidth="0.65"
            strokeDasharray="1.8 1.2"
            markerEnd="url(#annotHead)"
          />
        </svg>
      </>}
    </div>
    <div className="annot-bar">
      <Crosshair size={14}/>
      <strong>{annotation.found?'Guide highlight':'Not clearly visible'}</strong>
      <span>{annotation.hint}</span>
      <small>Read-only · No auto-click</small>
      <button onClick={onClose} aria-label="Clear highlight"><X size={14}/> Dismiss</button>
    </div>
  </div>
}
