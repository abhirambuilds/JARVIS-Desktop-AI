import {verifyProblem} from './quantity-tutor'
import {checkLearnerAnswer} from './engineering-math'
import {useEffect,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import {
  ArrowLeft,BookOpen,Bookmark,ChevronLeft,ChevronRight,FileUp,
  Maximize2,RotateCw,ScanLine,Search,X,ZoomIn,ZoomOut,
} from 'lucide-react'
import {DocumentSessionManager,type DocSelection} from './doc-session'
import {findOccurrences,parseReaderCommand,type SearchHit} from './doc-voice'
import {studyWarnings} from './study-checks'
import {routingApi,type RouteResult} from './routing'
import {PdfViewer} from './pdf-viewer'
import {TutorPanel} from './tutor-panel'
import {MemoryPanel} from './memory-panel'
import {buildTutorPrompt,type TutorMode} from './tutor-model'
import type {VoiceController} from './voice'
import './study-reader.css'

type SlideData={
  index:number
  slideId:string
  heading:string
  hidden:boolean
  text:string
  blocks:{kind:string;text:string;bounds:{x:number;y:number;w:number;h:number}}[]
  tables:{rows:string[][];bounds:{x:number;y:number;w:number;h:number}}[]
  images:{name:string;bounds:{x:number;y:number;w:number;h:number};dataUrl:string}[]
  notes:string
  unsupported:string[]
}

type ParsedDoc={
  grantId:string
  sourceId:string
  name:string
  format:'pdf'|'pptx'|'ppt'
  revision:number
  sha256:string
  pageCount?:number
  slideCount?:number
  pages?:{index:number;text:string;imageOnly?:boolean}[]
  slides?:SlideData[]
  warnings?:string[]
  conversionMessage?:string
}

function authHeaders(json=false){
  return {
    Authorization:'Bearer '+location.hash.slice(1),
    ...(json?{'Content-Type':'application/json'}:{}),
  }
}

export function StudyReader({
  voice,
  close,
  initialGrant,
}:{
  voice:VoiceController
  close:()=>void
  initialGrant?:string
}){
  const manager=useRef(new DocumentSessionManager()).current
  const [docs,setDocs]=useState<ParsedDoc[]>([])
  const [activeGrant,setActiveGrant]=useState<string>('')
  const [pdfBytes,setPdfBytes]=useState<Uint8Array|null>(null)
  const [page,setPage]=useState(1)
  const [pageCount,setPageCount]=useState(0)
  const [zoom,setZoom]=useState(1)
  const [fitWidth,setFitWidth]=useState(true)
  const [rotation,setRotation]=useState<0|90|180|270>(0)
  const [divider,setDivider]=useState(60)
  const [searchQuery,setSearchQuery]=useState('')
  const [hits,setHits]=useState<SearchHit[]>([])
  const [sel,setSel]=useState<DocSelection|null>(null)
  const [editedText,setEditedText]=useState('')
  const [question,setQuestion]=useState('Explain this selection clearly step by step.')
  const [answer,setAnswer]=useState('')
  const [busy,setBusy]=useState('')
  const [notice,setNotice]=useState('')
  const [ocrRunning,setOcrRunning]=useState(false)
  const [bookmarksVersion,bumpBookmarks]=useState(0)
  const [memoryOpen,setMemoryOpen]=useState(false)
  const [pageLines,setPageLines]=useState<string[]>([])
  const pdfCanvasRef=useRef<HTMLCanvasElement|null>(null)
  const abortRef=useRef<AbortController|null>(null)
  const ocrAbortRef=useRef<AbortController|null>(null)
  const draggingRef=useRef(false)
  const containerRef=useRef<HTMLDivElement>(null)

  const activeDoc=docs.find(d=>d.grantId===activeGrant)??null
  const activeSlide=activeDoc?.format==='pptx'?activeDoc.slides?.find(s=>s.index===page)??null:null
  const activePdfMeta=activeDoc?.format==='pdf'?activeDoc.pages?.find(p=>p.index===page)??null:null
  const [confirmed,setConfirmed]=useState('')
  const warnings=useMemo(()=>editedText.trim()?studyWarnings(editedText,activeSlide?.notes??''):[],[editedText,activeSlide?.notes])
  const sessionRecord=manager.active()

  const grants=useRef(new Set<string>()).current
  const serial=useRef(0)
  const closed=useRef(false)
  function release(id:string){
    grants.delete(id)
    void fetch('/docs/'+encodeURIComponent(id)+'/release',{method:'POST',headers:authHeaders()}).catch(()=>{})
  }
  function invalidate(){
    abortRef.current?.abort();ocrAbortRef.current?.abort()
    setConfirmed("");setAnswer('');setBusy('');setOcrRunning(false);setPageLines([])
    pdfCanvasRef.current=null
  }
  async function loadGrant(grantId:string){
    if(closed.current){release(grantId);return}
    grants.add(grantId)
    const id=++serial.current
    invalidate()

    setBusy('Loading document…');setNotice('');setAnswer('')
    try{
      const res=await fetch(`/docs/${encodeURIComponent(grantId)}/parsed`,{method:'POST',headers:authHeaders()})
      const parsed=await res.json() as ParsedDoc
      if(!res.ok) throw Error((parsed as unknown as {detail?:string}).detail||'Could not open document.')
      if(id!==serial.current)return
      if(parsed.format==='pdf'){
        const binRes=await fetch(`/docs/${encodeURIComponent(grantId)}/bytes`,{method:'POST',headers:authHeaders()})
        if(!binRes.ok) throw Error('Could not read PDF bytes.')
        const buf=new Uint8Array(await binRes.arrayBuffer())
        if(id!==serial.current)return
        setPdfBytes(buf)
      }else setPdfBytes(null)

      const old=manager.list().find(d=>d.sourceId===parsed.sourceId)
      if(old&&old.grantId!==grantId)release(old.grantId)
      setDocs(prev=>[...prev.filter(d=>d.sourceId!==parsed.sourceId),parsed])
      setQuestion('');setSearchQuery('')
      setActiveGrant(grantId)
      const count=parsed.pageCount??parsed.slideCount??0
      const rec=manager.open({
        sourceId:parsed.sourceId,
        grantId:parsed.grantId,
        name:parsed.name,
        format:parsed.format,
        pageCount:count,
        revision:parsed.revision,
        sha256:parsed.sha256,
      })
      setPage(rec.page)
      setPageCount(count)
      setZoom(rec.zoom)
      setRotation(rec.rotation)
      setSel(rec.selection)
      setEditedText(rec.selection?.text??'')
      setHits([])
      if(parsed.warnings?.length) setNotice(parsed.warnings[0])
      else if(parsed.conversionMessage) setNotice(parsed.conversionMessage)
    }catch(err){
      if(id===serial.current)setNotice(err instanceof Error?err.message:'Document load failed.')
    }finally{
      if(id===serial.current)setBusy('')
    }
  }

  async function pickAndOpen(){
    setNotice('')
    try{
      const info=await window.jarvis.pickDocument()
      if(!info)return
      await loadGrant(info.grantId)
    }catch(err){
      setNotice(err instanceof Error?err.message:'Could not open selected file.')
    }
  }

  useEffect(()=>{
    closed.current=false
    if(initialGrant) void loadGrant(initialGrant)
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!voice.status.pendingApproval){
        e.stopImmediatePropagation()
        cleanup();close()
      }
    }
    window.addEventListener('keydown',onKey,true)
    return ()=>{window.removeEventListener('keydown',onKey,true);closed.current=true;serial.current++;cleanup();grants.forEach(release)}
  },[])

  function cleanup(){
    abortRef.current?.abort()
    ocrAbortRef.current?.abort()
    setOcrRunning(false)
  }

  function gotoPage(next:number){
    const rec=manager.setPage(next)
    if(rec&&rec.page!==page){
      invalidate();setPage(rec.page);setSel(null);setEditedText('');setQuestion('');setNotice('')
    }
  }

  function applySelection(text:string,bounds?:DocSelection['bounds'],contextBefore='',contextAfter='',figureCaption?:string){
    const s=manager.select({text,contextBefore,contextAfter,figureCaption,page:manager.active()?.page??page,bounds})
    if(s){abortRef.current?.abort();setBusy("");setAnswer("");setSel(s);setEditedText(s.text)}
  }

  function runSearch(q=searchQuery){
    if(!activeDoc)return
    const list=activeDoc.format==='pdf'
      ?(activeDoc.pages??[]).map(p=>({index:p.index,text:p.text}))
      :(activeDoc.slides??[]).map(s=>({index:s.index,text:`${s.heading}\n${s.text}\n${s.notes}`}))
    const res=findOccurrences(list,q)
    setHits(res.hits)
    if(res.hits.length===1){
      gotoPage(res.hits[0].page)
      applySelection(res.hits[0].snippet)
      setNotice(`Found on page/slide ${res.hits[0].page}.`)
    }else setNotice(res.clarification)
    return res
  }

  async function runOcrOnCurrentPage(){
    if(!activeDoc||ocrRunning)return
    ocrAbortRef.current?.abort()
    const ctrl=new AbortController()
    ocrAbortRef.current=ctrl
    setOcrRunning(true)
    setNotice('Running local OCR / diagram check…')
    try{
      if(activeDoc.format==='pdf'&&pdfCanvasRef.current){
        const dataUrl=pdfCanvasRef.current.toDataURL('image/png')
        const result=await window.jarvis.readCrop(dataUrl)
        if(ctrl.signal.aborted)return
        const ocrText=result.text.trim()
        if(ocrText){
          applySelection(ocrText,{x:0,y:0,w:1,h:1},'','','OCR capture of page '+page)
          setNotice('Verify μ, Ω, minus signs, subscripts and exponents before asking.')
        }else setNotice('No readable text detected on this page.')
      }else if(activeSlide?.images.length && activeSlide.images[0].dataUrl){
        const blob=await (await fetch(activeSlide.images[0].dataUrl)).blob()
        const res=await fetch('/study/diagram',{method:'POST',body:blob,signal:ctrl.signal,headers:authHeaders()})
        const data=await res.json()
        if(ctrl.signal.aborted)return
        if(!res.ok) throw Error(data.detail||'Vision unavailable.')
        applySelection(activeSlide.heading,activeSlide.images[0].bounds,'','',data.description)
        setNotice('Diagram description ready — verify labels against the slide.')
      }else setNotice('Nothing image-only to OCR on this page/slide.')
    }catch(err){
      if(!ctrl.signal.aborted) setNotice(err instanceof Error?err.message:'OCR failed.')
    }finally{
      if(ocrAbortRef.current===ctrl) setOcrRunning(false)
    }
  }

  async function askTutor(q=question,speak=false,mode:TutorMode='explain',attempt=''){
    const evidence=editedText.trim()||activeSlide?.text||activePdfMeta?.text||''
    if(!evidence){
      const msg='Select a line, equation, or slide first.'
      setNotice(msg)
      if(speak) voice.speakPublic(msg)
      return
    }
    if(warnings.length&&confirmed!==editedText){
      const msg='Check the selected symbols, then say confirm symbols or use the review button.'
      setNotice(msg)
      if(speak)voice.speakPublic(msg)
      return
    }
    if(['solve','hint','check'].includes(mode)){
      const checked=verifyProblem(evidence)
      if(checked){
        abortRef.current?.abort()
        const expected=[checked.value,checked.unit].filter(v=>v!==undefined&&v!=='').join(' ')
        const result=checked.missing?'Please provide the missing quantity in '+checked.missing+'.':
          mode==='hint'?'Identify the quantities in this relation.':
          mode==='check'?(attempt.trim()?checkLearnerAnswer(attempt,expected).reason:'Try the problem first and enter your answer.'):
          'Using the given values in SI units gives '+expected+'.'
        const answer=[manager.breadcrumb(),checked.formula,result,'Local formula check · Verify the physical assumptions.'].filter(Boolean).join('\n')
        setAnswer(answer);setBusy('');setNotice('')
        if(speak)voice.speakPublic(result+' '+checked.formula)
        return
      }
    }
    abortRef.current?.abort()
    const ctrl=new AbortController()
    abortRef.current=ctrl
    setBusy('Asking local tutor…');setAnswer('')
    const stream=speak?voice.createSpeechStream():null
    const prompt=buildTutorPrompt({
      evidence:evidence.slice(0,900),
      sourceId:activeDoc?.sourceId||'',
      breadcrumb:manager.breadcrumb(),
      course:'',
      topic:'',
      mode,
      learnerAttempt:attempt.slice(0,150),
      question:q.slice(0,220),
      assumptions:[
        sel?.contextBefore?`Previous: ${sel.contextBefore}`:'',
        sel?.contextAfter?`Next: ${sel.contextAfter}`:'',
        activeSlide?.notes?`Speaker notes: ${activeSlide.notes.slice(0,300)}`:'',
        sel?.figureCaption?`Figure: ${sel.figureCaption}`:'',
      ].filter(Boolean).map(v=>v.slice(0,90)),
      verifiedSymbols:confirmed===editedText&&!!editedText,
    })
    try{
      const result=await routingApi<RouteResult>(
        'run',
        {mode:'study',offline:true,cloud_consent:false,public_excerpt:'',text:prompt},
        ctrl.signal,
        partial=>{setAnswer(partial);stream?.(partial,false)},
      )
      if(!ctrl.signal.aborted){
        const finalText=result.result?[result.result.answer,...result.result.steps].join('\n'):result.reason
        setAnswer(finalText)
        stream?.(finalText,true)
      }
    }catch{
      if(!ctrl.signal.aborted) setNotice('Local tutor unavailable. Check Ollama.')
    }finally{
      if(abortRef.current===ctrl){abortRef.current=null;setBusy('')}
    }
  }

  // Voice navigation (Phase 11.08) with duplicate-occurrence disambiguation.
  useEffect(()=>{
    voice.studyInput=(_words,raw)=>{
      if(_words==='confirm symbols'&&warnings.length){setConfirmed(editedText);setNotice('Symbols reviewed.');return true}
      if(/^(?:solve|derive|hint|give me a hint|solve this|derive this|solve step by step)$/.test(_words)){
        void askTutor('',true,_words.includes('hint')?'hint':_words.startsWith('derive')?'derive':'solve')
        return true
      }
      const cmd=parseReaderCommand(raw)
      if(!cmd)return false
      if(cmd.kind==='closeNotes'){cleanup();close();return true}
      if(cmd.kind==='openNotes'){void pickAndOpen();return true}
      if(cmd.kind==='next'){gotoPage(page+1);voice.speakPublic(`${activeDoc?.format==='pdf'?'Page':'Slide'} ${Math.min(pageCount,page+1)}.`);return true}
      if(cmd.kind==='prev'){gotoPage(page-1);voice.speakPublic(`${activeDoc?.format==='pdf'?'Page':'Slide'} ${Math.max(1,page-1)}.`);return true}
      if(cmd.kind==='goto'){gotoPage(cmd.page);voice.speakPublic(`${activeDoc?.format==='pdf'?'Page':'Slide'} ${Math.min(pageCount,cmd.page)}.`);return true}
      if(cmd.kind==='find'){
        setSearchQuery(cmd.query)
        const res=runSearch(cmd.query)
        if(res?.clarification) voice.speakPublic(res.clarification)
        return true
      }
      if(cmd.kind==='occurrence'){
        const hit=hits[cmd.index-1]
        if(hit){
          gotoPage(hit.page);applySelection(hit.snippet)
          voice.speakPublic(`Jumping to occurrence ${cmd.index} on page ${hit.page}.`)
        }else voice.speakPublic(`Occurrence ${cmd.index} is not in the current results.`)
        return true
      }
      if(cmd.kind==='explain'){void askTutor('Explain this selected line clearly.',true);return true}
      if(cmd.kind==='readAloud'){
        const txt=editedText.trim()||activeSlide?.text||activePdfMeta?.text||''
        voice.speakPublic(txt?txt.slice(0,400):'Nothing readable on this page.')
        return true
      }
      if(cmd.kind==='stop'){abortRef.current?.abort();voice.listen();return true}
      if(cmd.kind==='repeat'){if(answer)voice.speakPublic(answer.slice(0,400));return true}
      if(cmd.kind==='zoomIn'){setFitWidth(false);setZoom(z=>manager.setZoom(z+0.2));return true}
      if(cmd.kind==='zoomOut'){setFitWidth(false);setZoom(z=>manager.setZoom(z-0.2));return true}
      if(cmd.kind==='zoomFit'){setFitWidth(true);setZoom(manager.setZoom(1));return true}
      if(cmd.kind==='prevSource'){
        const prev=manager.goBack()
        if(prev){void loadGrant(prev.grantId);voice.speakPublic(`Returned to ${prev.name}.`)}
        else voice.speakPublic('No previous source.')
        return true
      }
      if(cmd.kind==='bookmark'){manager.addBookmark();bumpBookmarks(v=>v+1);voice.speakPublic('Bookmarked.');return true}
      if(cmd.kind==='undoSelect'){
        const prev=manager.undoSelection()
        setSel(prev);setEditedText(prev?.text??'')
        voice.speakPublic('Previous selection restored.')
        return true
      }
      return false
    }
    return ()=>{voice.studyInput=null}
  })

  function onDividerMove(e:ReactPointerEvent<HTMLDivElement>){
    if(!draggingRef.current||!containerRef.current)return
    const rect=containerRef.current.getBoundingClientRect()
    const pct=((e.clientX-rect.left)/Math.max(1,rect.width))*100
    setDivider(Math.max(35,Math.min(78,pct)))
  }

  return <div className="sr-mask" role="dialog" aria-label="PDF and PowerPoint reading desk">
    <div className="sr-shell" ref={containerRef} onPointerMove={onDividerMove} onPointerUp={()=>{draggingRef.current=false}}>
      <header className="sr-top">
        <BookOpen size={17}/>
        <strong>Reading Desk</strong>
        <span className="sr-crumb">{manager.breadcrumb()||'No document open'}</span>
        <div className="sr-top-actions">
          <button onClick={()=>setMemoryOpen(true)}>Memory</button>
          <button onClick={()=>void pickAndOpen()}><FileUp size={14}/> Open PDF / PPTX</button>
          {docs.length>1&&<select aria-label="Switch open document" value={activeGrant} onChange={e=>void loadGrant(e.target.value)}>
            {docs.map(d=><option key={d.grantId} value={d.grantId}>{d.name} [{d.sourceId.slice(4,10)}]</option>)}
          </select>}
          <button title="Previous source" onClick={()=>{const p=manager.goBack();if(p)void loadGrant(p.grantId)}}><ArrowLeft size={14}/></button>
          <button title="Close Reading Desk" aria-label="Close Reading Desk" onClick={()=>{cleanup();close()}}><X size={15}/></button>
        </div>
      </header>

      {activeDoc&&<div className="sr-toolbar">
        <button onClick={()=>gotoPage(page-1)} disabled={page<=1} aria-label="Previous"><ChevronLeft size={14}/></button>
        <span className="sr-page">{activeDoc.format==='pdf'?'Page':'Slide'} <b>{page}</b> / {Math.max(1,pageCount)}</span>
        <button onClick={()=>gotoPage(page+1)} disabled={page>=pageCount} aria-label="Next"><ChevronRight size={14}/></button>
        <button title="Zoom out" onClick={()=>{setFitWidth(false);setZoom(z=>manager.setZoom(z-0.2))}}><ZoomOut size={14}/></button>
        <button title="Fit width" onClick={()=>{setFitWidth(true);setZoom(manager.setZoom(1))}}><Maximize2 size={13}/></button>
        <button title="Zoom in" onClick={()=>{setFitWidth(false);setZoom(z=>manager.setZoom(z+0.2))}}><ZoomIn size={14}/></button>
        <button title="Rotate 90°" onClick={()=>setRotation(manager.rotate())}><RotateCw size={13}/></button>
        <button title="Bookmark page" onClick={()=>{manager.addBookmark();bumpBookmarks(v=>v+1);setNotice('Bookmarked.')}}><Bookmark size={13}/></button>
        <button title="OCR / Read diagram" onClick={()=>void runOcrOnCurrentPage()} disabled={ocrRunning}><ScanLine size={13}/> OCR</button>
        <form className="sr-search" onSubmit={e=>{e.preventDefault();runSearch()}}>
          <Search size={13}/>
          <input value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} placeholder="Find in document…"/>
        </form>
      </div>}

      <div className="sr-split" style={{gridTemplateColumns:`${divider}% 6px 1fr`}}>
        <main className="sr-doc">
          {!activeDoc&&<div className="sr-empty">
            <BookOpen size={42}/>
            <h3>Open a local PDF or PowerPoint deck</h3>
            <p>Files stay strictly on this device with opaque read-only grants. Macros are never executed.</p>
            <button className="sr-primary" onClick={()=>void pickAndOpen()}><FileUp size={15}/> Choose PDF / PPTX / PPT</button>
          </div>}

          {activeDoc?.format==='pdf'&&pdfBytes&&<PdfViewer key={activeGrant}
            data={pdfBytes}
            page={page}
            zoom={zoom}
            rotation={rotation}
            fitWidth={fitWidth}
            onPageCount={setPageCount}
            onPageChange={gotoPage}
            onSelectText={(txt,bounds)=>{
              const idx=pageLines.findIndex(l=>l.includes(txt.slice(0,18)))
              applySelection(txt,bounds,idx>0?pageLines[idx-1]:'',idx>=0&&idx<pageLines.length-1?pageLines[idx+1]:'')
            }}
            onPageText={(_t,lines)=>setPageLines(lines)}
            onCanvasReady={c=>{pdfCanvasRef.current=c}}
          />}

          {activeDoc?.format==='pptx'&&activeSlide&&<div className="sr-slide-wrap">
            <div className="sr-slide-thumbs">
              {(activeDoc.slides??[]).map(s=><button key={s.slideId} className={s.index===page?'is-active':''} onClick={()=>gotoPage(s.index)}>
                <span>{s.index}{s.hidden?' · hidden':''}</span>
                <small>{s.heading.slice(0,22)}</small>
              </button>)}
            </div>
            <div className="sr-slide-view" style={{transform:`scale(${zoom}) rotate(${rotation}deg)`}}>
              <h2>{activeSlide.heading}{activeSlide.hidden&&<em> (Hidden slide)</em>}</h2>
              {activeSlide.blocks.map((b,i)=><button
                key={i}
                className="sr-block"
                onClick={()=>applySelection(
                  b.text,b.bounds,
                  activeSlide.blocks[i-1]?.text??'',
                  activeSlide.blocks[i+1]?.text??'',
                  activeSlide.images[0]?.name,
                )}
              >{b.text}</button>)}
              {activeSlide.tables.map((t,ti)=><table key={ti} className="sr-table">
                <tbody>{t.rows.map((r,ri)=><tr key={ri}>{r.map((c,ci)=><td key={ci}>{c}</td>)}</tr>)}</tbody>
              </table>)}
              {activeSlide.images.map((im,ii)=>im.dataUrl?<figure key={ii} className="sr-fig">
                <img src={im.dataUrl} alt={im.name}/>
                <figcaption>{im.name}</figcaption>
              </figure>:null)}
              {activeSlide.notes&&<aside className="sr-notes"><strong>Speaker notes</strong><p>{activeSlide.notes}</p></aside>}
              {activeSlide.unsupported.length>0&&<div className="sr-warn">{activeSlide.unsupported.join(' · ')}</div>}
            </div>
          </div>}

          {activeDoc?.format==='ppt'&&<div className="sr-empty">
            <h3>Legacy .ppt requires safe PDF/PPTX export</h3>
            <p>{activeDoc.conversionMessage||activeDoc.warnings?.[0]}</p>
          </div>}
        </main>

        <div
          className="sr-divider"
          role="separator"
          aria-orientation="vertical"
          tabIndex={0}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);draggingRef.current=true}}
          onKeyDown={e=>{
            if(e.key==='ArrowLeft') setDivider(v=>Math.max(35,v-3))
            if(e.key==='ArrowRight') setDivider(v=>Math.min(78,v+3))
          }}
        />

        <TutorPanel
          editedText={editedText}
          onChangeEvidence={setEditedText}
          breadcrumb={manager.breadcrumb()}
          warnings={warnings}
          hits={hits}
          onSelectHit={h=>{gotoPage(h.page);applySelection(h.snippet)}}
          onUndo={()=>{const p=manager.undoSelection();setSel(p);setEditedText(p?.text??'')}}
          question={question}
          onChangeQuestion={setQuestion}
          answer={answer}
          busy={busy}
          onAsk={(q,mode,attempt,speak)=>{void askTutor(q,speak,mode,attempt)}}
          onReadAloud={text=>voice.speakPublic(text)}
          onStartFocus={()=>{void voice.runCommand('Start a study session')}}
          bookmarks={bookmarksVersion>=0?(sessionRecord?.bookmarks??[]):[]}
          onJumpBookmark={gotoPage}
        />
      </div>

      <footer className="sr-foot">
        {warnings.length>0&&confirmed!==editedText&&<button onClick={()=>setConfirmed(editedText)}>Confirm symbols</button>}
        <span>{busy||notice||(activePdfMeta?.imageOnly?'This page appears image-only — click OCR to read locally.':'Local only · Macros disabled · Read-only grants')}</span>
      </footer>
    </div>
    {memoryOpen&&<MemoryPanel
      activeDoc={activeDoc?{
        sourceId:activeDoc.sourceId,
        name:activeDoc.name,
        pages:activeDoc.format==='pdf'
          ?(activeDoc.pages??[]).map(p=>({index:p.index,text:p.text}))
          :(activeDoc.slides??[]).map(s=>({index:s.index,text:`${s.heading}\n${s.text}\n${s.notes}`})),
      }:null}
      onJump={async (source,target,text)=>{
        const doc=docs.find(d=>d.sourceId===source)
        if(!doc)return false
        if(activeGrant!==doc.grantId)await loadGrant(doc.grantId)
        if(manager.active()?.sourceId!==source)return false
        const rec=manager.setPage(target)
        if(!rec||rec.page!==target)return false
        invalidate();setPage(target);setQuestion('');applySelection(text)
        return true
      }}
      onClose={()=>setMemoryOpen(false)}
    />}
  </div>
}
