import {useEffect,useRef,useState} from 'react'
import {MessageSquareShare,RefreshCw,ScanLine,Send,X} from 'lucide-react'
import type {VoiceController} from './voice'
import './live-study-note.css'

type Turn = {role:'user'|'assistant'; content:string}

export function LiveStudyNote({
  image,
  initialQuestion,
  share,
  voice,
  close,
}:{
  image:string
  initialQuestion:string
  share:boolean
  voice:VoiceController
  close:()=>void
}){
  const [shot,setShot]=useState(image)
  const [question,setQuestion]=useState('')
  const [activeQ,setActiveQ]=useState(initialQuestion)
  const [answer,setAnswer]=useState('')

  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const abortRef=useRef<AbortController|null>(null)
  const historyRef=useRef<Turn[]>([])
  const shotRef=useRef(image)
  const lastAnswerRef=useRef('')

  shotRef.current=shot
  lastAnswerRef.current=answer

  async function askScreen(q:string, png=shotRef.current, speak=true, review=false){
    const trimmed=q.trim()
    if(!trimmed||!png)return
    abortRef.current?.abort()
    const controller=new AbortController()
    abortRef.current=controller
    setActiveQ(trimmed)
    setAnswer('')
    setError('')
    setBusy(true)
    const stream=speak?voice.createSpeechStream():null
    let finalText=''
    try{
      const res=await fetch('/study/ask',{
        method:'POST',
        signal:controller.signal,
        headers:{Authorization:'Bearer '+location.hash.slice(1),'Content-Type':'application/json'},
        body:JSON.stringify({image:png,question:trimmed,history:historyRef.current.slice(-4)}),
      })
      if(!res.ok||!res.body){
        const info=await res.json().catch(()=>null)
        throw Error(info?.detail||'Local vision could not analyze this screen.')
      }
      const reader=res.body.getReader()
      const decoder=new TextDecoder()
      let buffer=''
      while(true){
        const {value,done}=await reader.read()
        if(controller.signal.aborted)return
        buffer+=decoder.decode(value,{stream:!done})
        const lines=buffer.split('\n')
        buffer=lines.pop()??''
        for(const line of lines){
          if(!line.trim())continue
          const evt=JSON.parse(line) as {partial?:string;final?:string;error?:string}
          if(evt.error)throw Error(evt.error)
          if(evt.partial){
            setAnswer(evt.partial)
            stream?.(evt.partial,false)
          }
          if(evt.final){
            finalText=evt.final
            setAnswer(finalText)
          }
        }
        if(done)break
      }
      if(!finalText && !controller.signal.aborted)throw Error('The local model returned no answer.')
      if(!controller.signal.aborted && finalText){
        historyRef.current=[...historyRef.current.slice(-2),{role:'user',content:trimmed},{role:'assistant',content:finalText}]
        if(review){
          const prepared=await voice.requestDraftReview('ChatGPT','Explain the following problem step by step. '+finalText.slice(0,700))
          if(!prepared)voice.speakPublic('I could not prepare the review. Nothing was shared.')
        }else stream?.(finalText,true)
      }
    }catch(err){
      if(!controller.signal.aborted){
        const msg=err instanceof Error?err.message:'Could not read this screen.'
        setError(msg)
        if(speak)voice.speakPublic(msg)
      }
    }finally{
      if(abortRef.current===controller){
        abortRef.current=null
        setBusy(false)
      }
    }
  }

  async function recapture(){
    try{
      const next=await window.jarvis.screenCapture({unfocused:true})
      setShot(next)
      shotRef.current=next
      historyRef.current=[]
      await askScreen('Briefly describe and answer the main question or topic visible on this screen.',next,true)
    }catch{
      const msg='Could not capture the current screen.'
      setError(msg)
      voice.speakPublic(msg)
    }
  }

  async function shareToChatGPT(){
    const contextSnippet=lastAnswerRef.current
      ? `About my screen (${activeQ}): ${lastAnswerRef.current.slice(0,550)}`
      : activeQ || 'Explain this topic clearly'
    const ok=await voice.requestDraftReview('ChatGPT',contextSnippet)
    if(!ok){
      const msg='Could not open ChatGPT review card.'
      setError(msg)
      voice.speakPublic(msg)
    }
  }

  useEffect(()=>{
    void window.jarvis.setStudyOverlay(true)
    voice.cancelStudy=()=>{abortRef.current?.abort();setBusy(false)}
    void askScreen(initialQuestion,image,true,share)
    return ()=>{
      abortRef.current?.abort()
      voice.cancelStudy=null
      voice.endStudy()
      void window.jarvis.setStudyOverlay(false)
    }
  },[])

  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!voice.status.pendingApproval){abortRef.current?.abort();close()}
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[close])

  useEffect(()=>{
    voice.studyNoteInput=(words,raw)=>{
      if(/^(?:close|hide|dismiss)(?: the)? (?:screen )?(?:note|answer|study note|study)$/.test(words)){
        abortRef.current?.abort()
        close()
        return true
      }
      if(/^(?:search|ask|open)(?: this| that| it)? (?:on|in|with) chat ?g ?p ?t$/.test(words)){
        void shareToChatGPT()
        return true
      }
      if(/^(?:recapture|refresh screen|capture again|update screen)$/.test(words)){
        void recapture()
        return true
      }
      if(/^(?:repeat that|read it back|say that again)$/.test(words) && lastAnswerRef.current){
        voice.speakPublic(lastAnswerRef.current)
        return true
      }
      if(/^(?:what|why|how|who|where|when|explain|solve|derive|hint|give me a hint|check my answer|similar problem|make it simpler|simpler|make it shorter|shorter|tell me|can you|is this|is it|does|do|which|give|show|compare|simplify|repeat)\b/.test(words)
        && !/^(?:what time|what is today|what s today|what day|show commands|show app|show task|show halo|open |close |minimize |maximize |restore |scroll )/.test(words)){
        void askScreen(raw,shotRef.current,true)
        return true
      }
      return false
    }
    return ()=>{voice.studyNoteInput=null}
  })

  return <aside className="live-study-note" role="region" aria-label="Live screen answer">
    <div className="lsn-head">
      <ScanLine size={15}/>
      <strong>Live Screen Note</strong>
      <small>LOCAL · qwen3-vl:2b</small>
      {busy && <button title="Stop" aria-label="Stop screen answer" onClick={()=>{voice.cancelStudy?.();voice.endStudy()}}>■</button>}
      <button title="Capture current screen again" aria-label="Refresh screen" disabled={busy} onClick={()=>void recapture()}>
        <RefreshCw size={13}/>
      </button>
      <button title="Close screen note" aria-label="Close screen note" onClick={()=>{abortRef.current?.abort();close()}}>
        <X size={14}/>
      </button>
    </div>
    <p className="lsn-q">{activeQ}</p>
    <div className="lsn-body" aria-live="polite">
      {error?<span className="lsn-error">{error}</span>:(answer||(busy?'Analyzing your current screen…':''))}
    </div>
    <form className="lsn-form" onSubmit={e=>{
      e.preventDefault()
      if(!question.trim()||busy)return
      const q=question
      setQuestion('')
      void askScreen(q,shotRef.current,true)
    }}>
      <input
        value={question}
        onChange={e=>setQuestion(e.target.value)}
        placeholder="Ask about this window…"
        aria-label="Follow-up question about this screen"
        disabled={busy}
      />
      <button type="submit" disabled={busy||!question.trim()} aria-label="Send follow-up"><Send size={13}/></button>
    </form>
    <div className="lsn-foot">
      <button className="lsn-share" disabled={busy} onClick={()=>void shareToChatGPT()}>
        <MessageSquareShare size={13}/> Search on ChatGPT
      </button>
      <span>Ask a follow-up or “Close note”</span>
    </div>
  </aside>
}
