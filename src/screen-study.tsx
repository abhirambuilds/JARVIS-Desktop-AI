import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {ScanLine,ShieldCheck,X} from 'lucide-react'
import {deskAction} from './desk-commands'
import {cropBounds,studyPrompt,toPixels} from './crop'
import {routingApi,type RouteResult} from './routing'
import type {VoiceController} from './voice'
import './screen-study.css'

export type Selection={text?:string;control?:string;image?:string}
export function ScreenStudy({initial,close,voice}:{initial:Selection;close:()=>void;voice:VoiceController}){
  const [frame,setFrame]=useState(initial.image??'')
  const [crop,setCrop]=useState('')
  const [text,setText]=useState(initial.text??'')
  const [context,setContext]=useState('')
  const [question,setQuestion]=useState('Explain the selected problem step by step.')
  const [checked,check]=useState(false)
  const [answer,setAnswer]=useState('')
  const [busy,wait]=useState('')
  const [notice,setNotice]=useState(initial.text?'Check the selected text before asking.':'')
  const source=useRef<HTMLImageElement>(null)
  const start=useRef<{x:number;y:number}|null>(null)
  const [area,box]=useState<ReturnType<typeof cropBounds>>(null)
  const request=useRef<AbortController|null>(null)
  const version=useRef(0)
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopImmediatePropagation();close()}}
    window.addEventListener('keydown',escape,true)
    return ()=>{version.current++;request.current?.abort();window.removeEventListener('keydown',escape,true)}
  },[])
  function reset(){
    request.current?.abort();version.current++;box(null);start.current=null
    setQuestion('');setNotice('');setFrame('');setCrop('');setText('');setAnswer('');setContext('');check(false);wait('')
  }
  async function capture(){
    reset()
    const v=version.current
    wait('Capturing the display under your pointer…')
    try{
      const image=await window.jarvis.screenCapture()
      if(v===version.current)setFrame(image)
    }catch{if(v===version.current)setNotice('Could not capture this display. Paste text or use Ctrl + Shift + U in the source app.')}
    finally{if(v===version.current)wait('')}
  }
  function point(e:PointerEvent){
    const im=source.current!
    return toPixels({x:e.clientX,y:e.clientY},im.getBoundingClientRect(),im.naturalWidth,im.naturalHeight)
  }
  async function finish(e:PointerEvent){
    const im=source.current
    if(!im||!start.current)return
    const pick=cropBounds(start.current,point(e),im.naturalWidth,im.naturalHeight)
    start.current=null;box(null)
    if(!pick){setNotice('Draw a larger rectangle around the question.');return}
    const {x,y,w,h}=pick
    const scale=Math.min(2,3200/Math.max(w,h))
    const canvas=document.createElement('canvas')
    canvas.width=w*scale;canvas.height=h*scale
    canvas.getContext('2d')!.drawImage(im,x,y,w,h,0,0,canvas.width,canvas.height)
    const data=canvas.toDataURL()
    setFrame('');setCrop(data);wait('Reading the crop on this PC…')
    const v=++version.current
    try{
      const result=await window.jarvis.readCrop(data)
      if(v!==version.current)return
      setText(result.text.length>1100?'':result.text)
      setNotice(result.text.length>1100?'Too much text. Use a smaller area.':result.text.trim()?
        'Check signs, subscripts and exponents against the crop. Describe any diagram in Context.':
        'No readable text. Describe the diagram or enter the equation.')
    }catch{if(v===version.current)setNotice('OCR unavailable. Type or paste the selection.')}
    finally{if(v===version.current)wait('')}
  }
  async function ask(q=question){
    if(busy||!q.trim())return
    if(!checked||!text.trim()){setNotice('Verify the selection and all symbols before asking.');return}
    const controller=new AbortController()
    request.current=controller
    wait('Asking the local tutor…');setAnswer('');setNotice('')
    try{
      const result=await routingApi<RouteResult>('run',{mode:'study',offline:true,cloud_consent:false,
        public_excerpt:'',text:studyPrompt(text,context,q)},controller.signal,setAnswer)
      if(!controller.signal.aborted)setAnswer(result.result?[result.result.answer,...result.result.steps].join('\n'):result.reason)
    }catch{if(!controller.signal.aborted)setNotice('Local tutor unavailable. Check Ollama.')}
    finally{if(!controller.signal.aborted)wait('')}
  }
  useEffect(()=>{
    voice.studyInput=(words,raw)=>{
      if(/^(close study|close screen study|exit study|cancel)$/.test(words)){close();return true}
      if(/^(?:what|why|how|explain|solve|which|is this|can you explain)\b/.test(words)){
        setQuestion(raw)
        void ask(raw)
        return true
      }
      if(words==='clear selection'){reset();return true}
      const action=deskAction(words)
      if(action==='mute'||action==='camOff'||/^(go to sleep|sleep|standby|stand by)$/.test(words))return false
      setNotice('Ask about the selection, or say “Close study” for desktop commands.')
      return true
    }
    return ()=>{voice.studyInput=null}
  })
  const image=source.current
  return <div className="screen-study" role="dialog" aria-label="Study screen">
    <section>
      <div className="study-head"><ScanLine/><h2>Study screen</h2><small><ShieldCheck/> LOCAL ONLY</small><button onClick={close} aria-label="Close screen study"><X/></button></div>
      {frame?<div className="study-pick">
        <p>Drag around one problem. Only this crop goes to Windows OCR.</p>
        <div>
          <img ref={source} src={frame} draggable={false} alt="Display snapshot" onPointerDown={e=>{
            e.currentTarget.setPointerCapture(e.pointerId);start.current=point(e)
          }} onPointerMove={e=>{if(start.current)box(cropBounds(start.current,point(e),e.currentTarget.naturalWidth,e.currentTarget.naturalHeight))}}
          onPointerCancel={()=>{start.current=null;box(null)}} onPointerUp={finish}/>
          {area&&image&&<i style={{left:area.x/image.naturalWidth*100+'%',top:area.y/image.naturalHeight*100+'%',
            width:area.w/image.naturalWidth*100+'%',height:area.h/image.naturalHeight*100+'%'}}/>}
        </div>
      </div>:<div className="study-grid">
        <div>
          <h3>01　Select the source</h3>
          <p>Highlight text in another app and press <kbd>Ctrl + Shift + U</kbd>, or paste it below. For images, take a one-time snapshot of the monitor under the pointer.</p>
          <button onClick={capture} disabled={Boolean(busy)}><ScanLine/>Box a problem</button>
          {crop&&<img className="study-crop" src={crop} alt="Exact selected crop"/>}
          <label>{initial.control&&!crop?'Selection · '+initial.control:'Selected text'}
            <textarea maxLength={1100} value={text} disabled={!!busy} placeholder="Paste a sentence or equation" onChange={e=>{setText(e.target.value);check(false);setAnswer('')}}/></label>
          <label>Context or diagram description<textarea maxLength={360} value={context} disabled={!!busy} onChange={e=>{setContext(e.target.value);check(false);setAnswer('')}}/></label>
          <label className="study-confirm"><input type="checkbox" disabled={!!busy||!text.trim()||text.length>1100} checked={checked} onChange={e=>check(e.target.checked)}/>I verified the text and symbols</label>
        </div>
        <div>
          <h3>02　Ask about this selection</h3>
          <textarea aria-label="Study question" maxLength={300} disabled={!!busy} value={question} onChange={e=>setQuestion(e.target.value)}/>
          <button className="ask-selection" disabled={!checked||!!busy||!question.trim()} onClick={()=>void ask()}>Ask local tutor</button>
          <p>With the mic listening, try “Why is this term zero?” The tutor sees only the text above.</p>
          <article aria-live="polite">{answer}</article>
        </div>
      </div>}
      <div className="study-foot"><span>{busy||notice}</span><button onClick={reset}>Clear selection</button></div>
    </section>
  </div>
}
