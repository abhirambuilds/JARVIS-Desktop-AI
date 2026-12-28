import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import {ScanLine,ShieldCheck,X} from 'lucide-react'
import {lineAtPoint,locateLine} from './study-target'
import {studyWarnings} from './study-checks'
import {deskAction} from './desk-commands'
import {cropBounds,studyPrompt,toPixels} from './crop'
import {routingApi,type RouteResult} from './routing'
import type {VoiceController} from './voice'
import './screen-study.css'

export type Selection={text?:string;context?:string;control?:string;image?:string}

function drawRegion(im:HTMLImageElement,region:{x:number;y:number;w:number;h:number},scale:number){
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(region.w*scale)
  canvas.height=Math.ceil(region.h*scale)
  canvas.getContext('2d')!.drawImage(im,region.x,region.y,region.w,region.h,0,0,canvas.width,canvas.height)
  return canvas
}
export function ScreenStudy({initial,close,voice}:{initial:Selection;close:()=>void;voice:VoiceController}){
  const [frame,setFrame]=useState(initial.image??'')
  const [crop,setCrop]=useState('')
  const [text,setText]=useState(initial.text??'')
  const [context,setContext]=useState(initial.context??'')
  const [query,setQuery]=useState('')
  const [description,setDescription]=useState('')
  const warnings=useMemo(()=>text.trim()||crop?studyWarnings(text,context):[],[text,context,crop])
  const [reviewedWarnings,reviewWarnings]=useState(false)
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
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!voice.status.pendingApproval){e.stopImmediatePropagation();voice.endStudy();close()}}
    window.addEventListener('keydown',escape,true)
    return ()=>{version.current++;request.current?.abort();window.removeEventListener('keydown',escape,true)}
  },[])
  function reset(){
    request.current?.abort();version.current++;box(null);start.current=null
    setQuestion('Explain the selected problem step by step.');setQuery('');setDescription('');reviewWarnings(false);setNotice('');setFrame('');setCrop('');setText('');setAnswer('');setContext('');check(false);wait('')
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
  async function locate(hint:string|{x:number;y:number}){
    const im=source.current
    if(!im||busy)return
    const w=im.naturalWidth,h=im.naturalHeight
    const scale=Math.min(1,2400/Math.max(w,h))
    const canvas=drawRegion(im,{x:0,y:0,w,h},scale)
    const {width,height}=canvas
    const point=typeof hint==='string'?hint:{x:hint.x*width/w,y:hint.y*height/h}
    const v=++version.current
    wait('Locating the line on this device…')
    try{
      let pick=typeof point==='string'?null:lineAtPoint(
        canvas.getContext('2d')!.getImageData(0,0,width,height).data,width,height,point)
      if(!pick){
        const result=await window.jarvis.readCrop(canvas.toDataURL())
        if(v!==version.current)return
        const target=locateLine(result.lines,point,width,height)
        if(!target.pick){setNotice(target.reason);return}
        pick=target.pick
      }
      await readBox(im,{x:pick.x*w/width,y:pick.y*h/height,w:pick.w*w/width,h:pick.h*h/height})
    }catch{if(v===version.current)setNotice('Could not locate a line. Drag a box around it.')}
    finally{if(v===version.current)wait('')}
  }
  async function finish(e:PointerEvent){
    const im=source.current
    if(!im||!start.current)return
    const from=start.current,to=point(e)
    const pick=cropBounds(from,to,im.naturalWidth,im.naturalHeight)
    start.current=null;box(null)
    if(busy)return
    if(Math.hypot(from.x-to.x,from.y-to.y)<9){await locate(to);return}
    if(!pick){setNotice('Draw a larger rectangle around the question.');return}
    await readBox(im,pick)
  }
  async function readBox(im:HTMLImageElement,pick:{x:number;y:number;w:number;h:number}){
    const scale=Math.min(2,2800/Math.max(pick.w,pick.h))
    const data=drawRegion(im,pick,scale).toDataURL()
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
  async function describeDiagram(){
    if(!crop||busy)return
    const controller=new AbortController()
    request.current=controller
    const {signal}=controller
    wait('Reading the selected diagram locally…')
    setNotice('');check(false);setAnswer('');setDescription('')
    try{
      const im=new Image()
      im.src=crop
      await im.decode()
      const w=im.naturalWidth,h=im.naturalHeight
      const canvas=drawRegion(im,{x:0,y:0,w,h},Math.min(1,1200/Math.max(w,h)))
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve))
      if(!blob)throw Error()
      const response=await fetch('/study/diagram',{method:'POST',body:blob,signal,
        headers:{Authorization:'Bearer '+location.hash.slice(1)}})
      const result=await response.json()
      if(signal.aborted)return
      if(!response.ok){setNotice(result.detail);return}
      setDescription(result.description)
      setNotice('Check the suggestion against the image before using it.')
    }catch{if(!signal.aborted)setNotice('Local vision failed. Enter the diagram details in Context.')}
    finally{if(!signal.aborted)wait('')}
  }
  function editEvidence(){
    check(false);reviewWarnings(false);setAnswer('')
  }
  async function ask(q=question, speak=false){
    if(busy||!q.trim())return
    if(!checked||!text.trim()){
      const msg='Verify the selection and all symbols before asking.'
      setNotice(msg)
      if(speak)voice.speakPublic(msg)
      return
    }
    const controller=new AbortController()
    request.current=controller
    wait('Asking the local tutor…');setAnswer('');setNotice('')
    const stream=speak?voice.createSpeechStream():null
    try{
      const result=await routingApi<RouteResult>('run',{mode:'study',offline:true,cloud_consent:false,
        public_excerpt:'',text:studyPrompt(text,context,q)},controller.signal,partial=>{
        setAnswer(partial)
        stream?.(partial,false)
      })
      if(!controller.signal.aborted){
        const finalText=result.result?[result.result.answer,...result.result.steps].join('\n'):result.reason
        setAnswer(finalText)
        stream?.(finalText,true)
      }
    }catch{
      if(!controller.signal.aborted){
        const msg='Local tutor unavailable. Check Ollama.'
        setNotice(msg)
        if(speak)voice.speakPublic(msg)
      }
    }
    finally{if(!controller.signal.aborted)wait('')}
  }
  async function shareStudyToChatGPT(){
    const payload=text.trim()||context.trim()||question.trim()
    if(!payload){
      const msg='Select or enter a problem first before sharing with ChatGPT.'
      setNotice(msg)
      voice.speakPublic(msg)
      return
    }
    const ok=await voice.requestDraftReview('ChatGPT',`Explain this clearly:\n${payload.slice(0,700)}`)
    if(!ok){
      const msg='Could not open the ChatGPT confirmation card.'
      setNotice(msg)
      voice.speakPublic(msg)
    }
  }
  useEffect(()=>{
    voice.cancelStudy=()=>{request.current?.abort();wait('')}
    voice.studyInput=(words,raw)=>{
      if(/\b(?:my|current|active) (?:screen|window)\b/.test(words))return false
      if(/^(close study|close screen study|exit study|cancel)$/.test(words)){voice.endStudy();close();return true}
      if(/^(?:search|ask|open)(?: this| that| it)? (?:on|in|with) chat ?g ?p ?t$/.test(words)){
        void shareStudyToChatGPT()
        return true
      }
      if(frame && /^find (.+)/.test(words)){
        void locate(words.slice(5))
        voice.speakPublic('Searching the snapshot for '+words.slice(5)+'.')
        return true
      }
      if(/^(?:box a problem|capture screen|capture again)$/.test(words)&&!busy){
        void capture()
        voice.speakPublic('Capturing the screen.')
        return true
      }
      if(words==='describe diagram'){
        void describeDiagram()
        voice.speakPublic('Reading the diagram locally.')
        return true
      }
      if(/^(?:what|why|how|explain|solve|which|is this|can you explain)\b/.test(words)){
        setQuestion(raw)
        void ask(raw,true)
        return true
      }
      if(words==='clear selection'){
        reset()
        voice.speakPublic('Selection cleared.')
        return true
      }
      const action=deskAction(words)
      if(action==='mute'||action==='camOff'||/^(go to sleep|sleep|standby|stand by)$/.test(words))return false
      const msg='Ask about the selection, say search this on ChatGPT, or say close study.'
      setNotice(msg)
      voice.speakPublic(msg)
      return true
    }
    return ()=>{voice.studyInput=null;voice.cancelStudy=null}
  })
  const image=source.current
  return <div className="screen-study" role="dialog" aria-label="Study screen">
    <section>
      <div className="study-head"><ScanLine/><h2>Study screen</h2><small><ShieldCheck/> LOCAL ONLY</small><button onClick={()=>{voice.endStudy();close()}} aria-label="Close screen study"><X/></button></div>
      {frame?<div className="study-pick">
        <p>Click a line, drag a box, or find words using Windows OCR on this snapshot.</p>
        <form onSubmit={e=>{e.preventDefault();if(query.trim())void locate(query)}}>
          <input value={query} placeholder="Words from the target line" aria-label="Find a line on screen" disabled={!!busy} onChange={e=>setQuery(e.target.value)}/>
          <button disabled={!!busy||!query.trim()}>Find line</button>
        </form>
        <div>
          <img ref={source} src={frame} draggable={false} alt="Display snapshot" onPointerDown={e=>{
            if(busy)return
            e.currentTarget.setPointerCapture(e.pointerId);start.current=point(e)
          }} onPointerMove={e=>{if(start.current)box(cropBounds(start.current,point(e),e.currentTarget.naturalWidth,e.currentTarget.naturalHeight))}}
          onPointerCancel={()=>{start.current=null;box(null)}} onPointerUp={finish}/>
          {area&&image&&<i style={{left:area.x/image.naturalWidth*100+'%',top:area.y/image.naturalHeight*100+'%',
            width:area.w/image.naturalWidth*100+'%',height:area.h/image.naturalHeight*100+'%'}}/>}
        </div>
      </div>:<div className="study-grid">
        <div>
          <h3>01　Select the source</h3>
          <p>Highlight a line in another app and press <kbd>Ctrl + Shift + U</kbd> for text and nearby context. Or capture one screen and select a line or diagram.</p>
          <button onClick={capture} disabled={Boolean(busy)}><ScanLine/>Box a problem</button>
          {crop&&<>
            <img className="study-crop" src={crop} alt="Exact selected crop"/>
            <button disabled={!!busy} onClick={()=>void describeDiagram()}>Describe diagram</button>
          </>}
          {description&&<aside className="study-suggestion">
            <strong>Suggested description · verify first</strong>
            <p>{description}</p>
            <button disabled={!!busy} onClick={()=>{
              if(!text.trim())setText('Explain the diagram described in Context.')
              setContext(description.slice(0,360));setDescription('');editEvidence()
              setNotice(description.length>360?'Description shortened. Check for missing details.':'Check the labels and connections.')
            }}>{context?'Replace context':'Use description'}</button>
          </aside>}
          <label>{initial.control&&!crop?'Selection · '+initial.control:'Selected text'}
            <textarea maxLength={1100} value={text} disabled={!!busy} placeholder="Paste a sentence or equation" onChange={e=>{setText(e.target.value);editEvidence()}}/></label>
          <label>Context or diagram description<textarea maxLength={360} value={context} disabled={!!busy} onChange={e=>{setContext(e.target.value);editEvidence()}}/></label>
          {warnings.length>0&&<aside className="study-warnings">
            {warnings.map(line=><p key={line}>{line}</p>)}
            <label><input type="checkbox" disabled={!!busy} checked={reviewedWarnings} onChange={e=>{reviewWarnings(e.target.checked);check(false)}}/>I checked these details</label>
          </aside>}
          <label className="study-confirm"><input type="checkbox" disabled={!!busy||!text.trim()||text.length>1100||(warnings.length>0&&!reviewedWarnings)} checked={checked} onChange={e=>check(e.target.checked)}/>I verified the text and symbols</label>
        </div>
        <div>
          <h3>02　Ask about this selection</h3>
          <textarea aria-label="Study question" maxLength={300} disabled={!!busy} value={question} onChange={e=>setQuestion(e.target.value)}/>
          <button className="ask-selection" disabled={!checked||!!busy||!question.trim()} onClick={()=>void ask(question,true)}>Ask local tutor</button>
          <button disabled={!!busy||(!text.trim()&&!context.trim())} onClick={()=>void shareStudyToChatGPT()}>Search on ChatGPT</button>
          <p>Try “Why is this term zero?” The local tutor uses the verified text and context.</p>
          <article aria-live="polite">{answer}</article>
        </div>
      </div>}
      <div className="study-foot"><span>{busy||notice}</span><button onClick={reset}>Clear selection</button></div>
    </section>
  </div>
}
