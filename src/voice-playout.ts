// Schedule each decoded chunk on one output clock. Keep the capture graph separate.
export class VoicePlayout {
  private context?: AudioContext
  private next = 0
  private active = new Set<AudioBufferSourceNode>()
  private revision = 0
  private animation = 0

  get size(){ return this.active.size }

  async enqueue(blob:Blob, signal:AbortSignal, onStart:()=>void, onLevel:(level:number)=>void, onDone:()=>void,
                onTiming?:(ev:{decodedAt:number;scheduledAt:number})=>void){
    const revision=this.revision
    const context=this.context??=new AudioContext({latencyHint:'interactive'})
    if(context.state==='suspended')await context.resume()
    if(signal.aborted || revision!==this.revision)return
    const audio=await context.decodeAudioData(await blob.arrayBuffer())
    const decodedAt=performance.now()
    if(signal.aborted || revision!==this.revision)return
    const source=context.createBufferSource()
    source.buffer=audio
    source.connect(context.destination)
    const start=Math.max(context.currentTime,this.next)
    this.next=start+audio.duration
    const scheduledAt=performance.now()+Math.max(0,(start-context.currentTime)*1000)
    onTiming?.({decodedAt,scheduledAt})
    const data=audio.getChannelData(0)
    let started=false
    const update=()=>{
      if(signal.aborted || !this.active.has(source))return
      const elapsed=context.currentTime-start
      if(elapsed>=0){
        if(!started){started=true;onStart()}
        const index=Math.floor(elapsed*audio.sampleRate)
        let sum=0
        const end=Math.min(data.length,index+Math.ceil(audio.sampleRate*.02))
        for(let i=index;i<end;i+=4)sum+=data[i]*data[i]
        onLevel(Math.min(1,4*Math.sqrt(sum*4/Math.max(1,end-index))))
      }
      if(elapsed<audio.duration)this.animation=requestAnimationFrame(update)
    }
    source.onended=()=>{
      source.disconnect()
      if(!this.active.delete(source)||signal.aborted)return
      if(!this.active.size)onLevel(0)
      onDone()
    }
    this.active.add(source)
    source.start(start)
    update()
  }

  stop(){
    this.revision++
    cancelAnimationFrame(this.animation)
    for(const source of this.active){
      source.onended=null
      try{source.stop()}catch{}
      source.disconnect()
    }
    this.next=0
    this.active.clear()
  }

  dispose(){
    this.stop()
    void this.context?.close()
    this.context=undefined
  }
}
