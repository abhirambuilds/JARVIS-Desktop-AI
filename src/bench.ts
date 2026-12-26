import {createSample, summarize} from './metrics'
import type {Engine, ModelSample, Preset, Result, Sample, SystemSample, Warmup} from './metrics'
import {createScene} from './scene'

type Machine = {cpu:string; threads:number; ramGiB:number; gpu:string; ollama:string; quant:string;
  vulkan:boolean; error:string|null; speech:boolean; os:string}
export type View = {
  machine?:Machine; system?:SystemSample; model?:ModelSample; speech?:number; err:string;
  fps:number; history:number[]; preset:Preset; quick:boolean; index:number; remaining:number;
  status:string; busy:boolean; camera:boolean; mic:string; level:number; results:Result[]; online:boolean
}
export const initial:View={err:'',fps:0,history:[],preset:'High',quick:false,index:-1,remaining:0,
  status:'Connecting',busy:false,camera:false,mic:'Check mic',level:0,results:[],online:false}
export const stages=(v:View)=>[
  {name:'Scene only',engine:'Scene' as Engine,seconds:v.quick?5:30},
  {name:'Combined load',engine:'CPU' as Engine,seconds:v.quick?15:300},
  ...v.machine?.vulkan?[{name:'Vulkan comparison',engine:'Vulkan' as Engine,seconds:v.quick?15:30}]:[]
]
export const clock=(s:number)=>[Math.floor(s/60),Math.ceil(s)%60].map(x=>String(x).padStart(2,'0')).join(':')

export class Bench {
  view={...initial}
  private ws!:WebSocket
  private sample?:Sample
  private prev=0
  private span=0
  private stream?:MediaStream
  private generation=0
  private cameraStart=0
  private lastCameraTime=0
  private lastMotion=0
  private wait?: (data:Warmup)=>void
  private gpu=''
  private ticker=0
  private history:number[]=[]
  private timeout=0
  private failed=false
  private onChange:(v:View)=>void
  private video:HTMLVideoElement
  private visibility=()=>{
    if(document.hidden && this.view.busy) this.stop('Window minimized. Keep JARVIS visible during testing.')
  }
  private unload=()=>this.release()
  constructor(canvas:HTMLCanvasElement,video:HTMLVideoElement,onChange:(v:View)=>void) {
    this.onChange=onChange
    this.video=video
    let scene
    try { scene=createScene(canvas) }
    catch(e){ this.patch({err:String(e),status:'Rendering unavailable'}); return }
    this.gpu=scene.gpu
    const tick=(ms:number)=>{
      scene.draw(ms,this.view.preset)
      this.frame(ms)
      if(!this.failed) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    canvas.addEventListener('webglcontextlost',()=>this.disconnect('Graphics context lost. Restart JARVIS.'))
    document.addEventListener('visibilitychange',this.visibility)
    this.ws=new WebSocket('ws://'+location.host+'/metrics?key='+location.hash.slice(1))
    this.ws.onmessage=e=>this.message(JSON.parse(e.data))
    this.ws.onclose=()=>this.disconnect('Local service disconnected. Restart JARVIS.')
    window.jarvis.onMinimize(()=>this.stop('Window minimized. Keep JARVIS visible during testing.'))
    window.addEventListener('beforeunload',this.unload)
  }
  dispose(){
    this.failed=true
    this.release()
    document.removeEventListener('visibilitychange',this.visibility)
    window.removeEventListener('beforeunload',this.unload)
    this.ws.onclose=null
    this.ws.close()
  }
  patch(next:Partial<View>) {
    this.view={...this.view,...next}
    this.onChange(this.view)
  }
  private disconnect(message:string){
    this.failed=true
    this.release()
    this.sample=undefined
    this.generation++
    clearTimeout(this.timeout)
    this.patch({err:message,busy:false,online:false,status:'Unavailable'})
  }
  private message(data:any) {
    switch(data.type){
      case 'hello':
        this.patch({machine:{...data,gpu:this.gpu},status:'Ready',online:true,
          err:data.error || (!data.speech?'Missing speech files. Run Setup.cmd.':'')})
        break
      case 'system':
        this.sample?.system.push(data)
        this.patch({system:data})
        break
      case 'ready':
        this.wait?.(data)
        this.wait=undefined
        break
      case 'idle':
        clearTimeout(this.timeout)
        if(this.view.status==='Stopping') {
          this.patch({busy:false,status:this.view.err?'Check setup':'Stopped',index:-1})
        } else if(this.view.busy) this.next()
        break
      case 'model':
        if(this.sample) {this.sample.model.push(data);this.patch({model:data})}
        break
      case 'speech':
        if(this.sample) {this.sample.speech.push(data.ms);this.patch({speech:data.ms})}
        break
      case 'error':
        this.stop(data.message)
    }
  }
  private frame(ms:number) {
    const dt=ms-this.prev
    this.prev=ms
    if(dt<=0) return
    this.history.push(dt)
    if(this.history.length>120) this.history.shift()
    const s=this.sample
    if(s) {
      s.frames.push(dt)
      this.span+=dt
      if(s.engine!=='Scene'){
        if(this.video.currentTime!==this.lastCameraTime){
          this.lastMotion=ms
          this.lastCameraTime=this.video.currentTime
        } else if(ms-this.lastMotion>2500) {
          this.stop('The camera preview froze. Check the webcam and try again.')
          return
        }
      }
      if(this.span>=s.seconds*1000) {
        this.sample=undefined
        if(s.engine!=='Scene') s.cameraFrames=this.video.getVideoPlaybackQuality().totalVideoFrames-this.cameraStart
        const result=summarize(s)
        this.patch({results:[...this.view.results,result],remaining:0,status:'Finishing'})
        if(result.status==='Incomplete') this.stop('Missing measurements. Check the camera and local models.')
        else if(s.engine==='Scene') this.next()
        else {
          if(this.view.index===stages(this.view).length-1) this.release()
          this.ws.send('stop')
        }
      }
    }
    if(ms-this.ticker>=250){
      this.ticker=ms
      const recent=this.history.slice(-30)
      this.patch({fps:Math.round(1000*recent.length/recent.reduce((a,b)=>a+b,0)),history:[...this.history],
        ...(this.sample?{remaining:Math.max(0,Math.ceil(this.sample.seconds-this.span/1000))}:{})})
    }
  }
  start() {
    if(this.view.busy || !this.view.online || this.view.mic==='Listening') return
    this.generation++
    this.patch({busy:true,err:'',index:-1,speech:undefined,model:undefined})
    this.next()
  }
  private async next(){
    const index=this.view.index+1
    const stage=stages(this.view)[index]
    if(!stage){
      this.release()
      this.patch({busy:false,status:'Complete',index:-1})
      return
    }
    const id=this.generation
    this.patch({index,remaining:stage.seconds,status:'Warming up',model:undefined,speech:undefined})
    const begin=(warmup:Warmup|null)=>{
      if(id!==this.generation) return
      clearTimeout(this.timeout)
      this.cameraStart=this.video.getVideoPlaybackQuality().totalVideoFrames
      this.lastMotion=performance.now()
      this.span=0
      this.sample={...createSample(stage.engine,stage.seconds,this.view.preset,this.view.quick),warmup}
      if(warmup) this.ws.send('run')
      this.patch({status:'Measuring'})
    }
    if(stage.engine==='Scene') {
      this.timeout=window.setTimeout(()=>begin(null),1000)
      return
    }
    this.timeout=window.setTimeout(()=>this.stop('Setup timed out. Check camera access and Ollama.'),165000)
    if(!this.stream) {
      this.patch({status:'Opening camera'})
      try {
        const stream=await navigator.mediaDevices.getUserMedia({video:{width:640,height:360,
          frameRate:{ideal:this.view.preset==='Light'?15:30}},audio:false})
        if(id!==this.generation){stream.getTracks().forEach(t=>t.stop());return}
        this.stream=stream
        stream.getVideoTracks()[0].onended=()=>this.stop('Camera disconnected.')
        this.video.srcObject=stream
        await this.video.play()
        if(id!==this.generation) return
        this.patch({camera:true})
      } catch{
        if(id===this.generation) this.stop('Camera unavailable. Check Windows permissions and close other camera apps.')
        return
      }
    }
    this.patch({status:'Warming up'})
    this.wait=begin
    this.ws.send(stage.engine)
  }
  private release(){
    this.stream?.getTracks().forEach(track=>track.stop())
    this.stream=undefined
    this.video.srcObject=null
    this.patch({camera:false})
  }
  stop(err=''){
    if(!this.view.busy || this.view.status==='Stopping') return
    this.generation++
    clearTimeout(this.timeout)
    this.wait=undefined
    this.sample=undefined
    this.release()
    this.patch({err,status:'Stopping'})
    this.ws.send('stop')
    this.timeout=window.setTimeout(()=>this.disconnect('Service timeout. Restart JARVIS.'),25000)
  }
  async mic(){
    if(this.view.busy || this.view.mic==='Listening') return
    this.patch({mic:'Listening'})
    let stream:MediaStream|undefined, audio:AudioContext|undefined
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
      audio=new AudioContext()
      await audio.resume()
      const meter=audio.createAnalyser()
      audio.createMediaStreamSource(stream).connect(meter)
      const samples=new Float32Array(1024)
      let peak=0
      for(let i=0;i<60;i++){
        meter.getFloatTimeDomainData(samples)
        const level=Math.max(...samples.map(Math.abs))
        peak=Math.max(peak,level)
        this.patch({level:Math.min(100,level*420)})
        await new Promise(resolve=>setTimeout(resolve,65))
      }
      this.patch({mic:peak>.008?'Mic detected':'No signal'})
    } catch {this.patch({mic:'Mic blocked'})}
    finally {
      stream?.getTracks().forEach(track=>track.stop())
      await audio?.close()
      this.patch({level:0})
    }
  }
}
