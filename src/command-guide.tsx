import {useState,useEffect} from 'react'
import {X} from 'lucide-react'
import {deskCommands,transforms} from './desk-commands'
import type {VoiceController} from './voice'

export function CommandGuide({voice,close}:{voice:VoiceController;close:()=>void}){
  const [apps,setApps]=useState<string[]>([])
  useEffect(()=>{
    void voice.targets().then(setApps).catch(()=>setApps(['List unavailable']))
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close()}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[voice])
  const phrases=(list:string[])=>list.map(item=><span key={item}>{item}</span>)
  return <div className="guide-mask" onClick={close}>
    <section className="desk-guide" role="dialog" aria-label="Available commands" onClick={e=>e.stopPropagation()}>
      <button data-gesture="dismiss" aria-label="Close commands" onClick={close}><X/></button>
      <small>JARVIS　/　VOICE REFERENCE</small>
      <h2>Available commands</h2>
      <p>Start Hands-Free.cmd or enable the mic. Say “Jarvis, wake up” or “Friday, wake up”, then speak naturally.</p>
      <div className="guide-columns"><div>
        <h3>Conversation</h3>
        {phrases(['Jarvis, systems check','Friday, daily briefing','Jarvis, stop','Friday, stop','Go to sleep','Hello','Who are you?','Time','Date','Status','Help','Ask a local question'])}
        <p>Optional wake gesture — enable Clap after name, say the name and clap once.</p>
        <h3>Workspace</h3>
        {phrases([deskCommands.halo[0],deskCommands.normal[0],deskCommands.guide[0],deskCommands.dismiss[0],deskCommands.hide[0],deskCommands.mute[0]])}
        <h3>Halo Desk · camera on</h3>
        {phrases(transforms.map(key=>deskCommands[key][0]))}
        <p>Pinch to drag. Two pinches resize and rotate. Point and pinch a control to select it.</p>
      </div><div>
        <h3>Open or switch to</h3>
        {phrases(apps.map(name=>'Open '+name))}
        <p>“Switch to Calculator” focuses an existing window when supported. Study material opens a file picker.</p>
        <h3>Web search</h3>
        {phrases(['Search Google for …','Open Google and search for …'])}
        <p>Search terms go to Google. Say “Hide commands” to return.</p>
      </div></div>
    </section>
  </div>
}
