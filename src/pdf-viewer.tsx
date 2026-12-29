import {useEffect,useRef,useState} from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import type {PDFDocumentProxy} from 'pdfjs-dist'
import type {SelectionBounds} from './doc-session'

// Packaged local worker (zero CDN calls at runtime).
pdfjsLib.GlobalWorkerOptions.workerSrc = '/local-media/pdf/pdf.worker.min.mjs'

export function PdfViewer({
  data,
  page,
  zoom,
  rotation,
  fitWidth,
  onPageCount,
  onPageChange,
  onSelectText,
  onPageText,
  onCanvasReady,
}:{
  data:Uint8Array
  page:number
  zoom:number
  rotation:0|90|180|270
  fitWidth:boolean
  onPageCount:(n:number)=>void
  onPageChange:(p:number)=>void
  onSelectText:(text:string,bounds?:SelectionBounds)=>void
  onPageText:(text:string,lines:string[])=>void
  onCanvasReady:(canvas:HTMLCanvasElement|null)=>void
}){
  const [doc,setDoc]=useState<PDFDocumentProxy|null>(null)
  const [err,setErr]=useState('')
  const [thumbRange,setThumbRange]=useState({start:1,end:12})
  const [thumbs,setThumbs]=useState<Record<number,string>>({})
  const wrapRef=useRef<HTMLDivElement>(null)
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const textLayerRef=useRef<HTMLDivElement>(null)
  const pageCount=doc?.numPages??0

  useEffect(()=>{
    let cancelled=false
    let loaded:PDFDocumentProxy|null=null
    setErr('');setThumbs({})
    const task=pdfjsLib.getDocument({data:data.slice(),useSystemFonts:true})
    task.promise.then(pdf=>{
      if(cancelled){return}
      loaded=pdf
      setDoc(pdf)
      onPageCount(pdf.numPages)
    }).catch(()=>{
      if(!cancelled) setErr('Could not render PDF locally (it may be corrupt or encrypted).')
    })
    return ()=>{
      cancelled=true
      onCanvasReady(null)
      void task.destroy().catch(()=>{})
      if(loaded) void loaded.cleanup?.().catch(()=>{})
    }
  },[data])

  useEffect(()=>{
    if(!doc||!canvasRef.current||!wrapRef.current)return
    let cancelled=false
    let renderTask:{cancel:()=>void;promise:Promise<void>}|null=null
    const targetPage=Math.max(1,Math.min(doc.numPages,page))

    doc.getPage(targetPage).then(async pdfPage=>{
      if(cancelled)return
      const base=pdfPage.getViewport({scale:1,rotation})
      const availW=Math.max(260,(wrapRef.current?.clientWidth??640)-36)
      const scale=fitWidth?(availW/base.width)*zoom:zoom*1.25
      const dpr=Math.min(window.devicePixelRatio||1,2)
      const limit=3400/(Math.max(base.width,base.height)*dpr)
      const vp=pdfPage.getViewport({scale:Math.min(limit,scale),rotation})
      const canvas=canvasRef.current!
      canvas.width=Math.max(1,Math.floor(vp.width*dpr))
      canvas.height=Math.max(1,Math.floor(vp.height*dpr))
      canvas.style.width=`${Math.floor(vp.width)}px`
      canvas.style.height=`${Math.floor(vp.height)}px`
      const ctx=canvas.getContext('2d')!
      ctx.setTransform(dpr,0,0,dpr,0,0)

      renderTask=pdfPage.render({canvasContext:ctx,canvas,viewport:vp})
      await renderTask.promise
      if(cancelled)return
      onCanvasReady(canvas)

      // Build selectable transparent text layer mapped accurately across zoom & DPI.
      const textContent=await pdfPage.getTextContent()
      if(cancelled||!textLayerRef.current)return
      const layer=textLayerRef.current
      layer.innerHTML=''
      layer.style.width=`${Math.floor(vp.width)}px`
      layer.style.height=`${Math.floor(vp.height)}px`
      const lines:string[]=[]
      for(const item of textContent.items){
        if(!('str' in item)||!item.str)continue
        lines.push(item.str)
        const tx=pdfjsLib.Util.transform(vp.transform,item.transform)
        const span=document.createElement('span')
        span.textContent=item.str
        const fontH=Math.max(8,Math.hypot(tx[2],tx[3]))
        span.style.left=`${tx[4]}px`
        span.style.top=`${tx[5]-fontH}px`
        span.style.fontSize=`${fontH}px`
        span.style.width=`${Math.max(4,item.width*scale)}px`
        layer.appendChild(span)
      }
      onPageText(lines.join(' '),lines)
    }).catch(()=>{
      if(!cancelled) setErr('Page render failed.')
    })

    return ()=>{
      cancelled=true
      try{renderTask?.cancel()}catch{}
    }
  },[doc,page,zoom,rotation,fitWidth])

  // Virtualized thumbnail rendering: only rasterize thumbnails inside the visible strip.
  useEffect(()=>{
    if(!doc)return
    let cancelled=false
    const lo=Math.max(1,thumbRange.start)
    const hi=Math.min(doc.numPages,thumbRange.end)
    for(let p=lo;p<=hi;p++){
      if(thumbs[p])continue
      void doc.getPage(p).then(async pdfPage=>{
        if(cancelled)return
        const vp=pdfPage.getViewport({scale:0.16})
        const c=document.createElement('canvas')
        c.width=Math.max(1,Math.floor(vp.width))
        c.height=Math.max(1,Math.floor(vp.height))
        const ctx=c.getContext('2d')!
        await pdfPage.render({canvasContext:ctx,canvas:c,viewport:vp}).promise
        if(!cancelled) setThumbs(prev=>prev[p]?prev:{...prev,[p]:c.toDataURL('image/png')})
      }).catch(()=>{})
    }
    return ()=>{cancelled=true}
  },[doc,thumbRange])

  function handleSelection(){
    const sel=window.getSelection()
    const layer=textLayerRef.current
    if(!sel||sel.isCollapsed||!layer)return
    const text=sel.toString().trim()
    if(!text)return
    const range=sel.getRangeAt(0)
    if(!layer.contains(range.commonAncestorContainer))return
    const r=range.getBoundingClientRect()
    const lr=layer.getBoundingClientRect()
    if(lr.width>0&&lr.height>0){
      onSelectText(text,{
        x:Math.max(0,Math.min(1,(r.left-lr.left)/lr.width)),
        y:Math.max(0,Math.min(1,(r.top-lr.top)/lr.height)),
        w:Math.max(0.01,Math.min(1,r.width/lr.width)),
        h:Math.max(0.01,Math.min(1,r.height/lr.height)),
      })
    }else onSelectText(text)
  }

  return <div className="pdfv-root">
    <div
      className="pdfv-thumbs"
      aria-label="Page thumbnails"
      onScroll={e=>{
        const top=e.currentTarget.scrollTop
        const start=Math.max(1,Math.floor(top/84))
        setThumbRange({start,end:start+14})
      }}
    >
      {Array.from({length:pageCount},(_,i)=>i+1).map(n=><button
        key={n}
        className={'pdfv-thumb'+(n===page?' is-active':'')}
        onClick={()=>onPageChange(n)}
        aria-label={`Go to page ${n}`}
      >
        {thumbs[n]?<img src={thumbs[n]} alt={`Page ${n}`}/>:<span>{n}</span>}
        <small>{n}</small>
      </button>)}
    </div>
    <div className="pdfv-stage" ref={wrapRef} onMouseUp={handleSelection}>
      {err?<div className="pdfv-err">{err}</div>:<div className="pdfv-page-wrap">
        <canvas ref={canvasRef}/>
        <div ref={textLayerRef} className="pdfv-text-layer"/>
      </div>}
    </div>
  </div>
}
