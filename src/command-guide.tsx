import {useState,useEffect} from 'react'
import {X} from 'lucide-react'
import {deskCommands} from './desk-commands'
import type {VoiceController} from './voice'

export function CommandGuide({voice,close,section}:{voice:VoiceController;close:()=>void;section:string}){
  const [tab,setTab]=useState(section)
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
      <div className="guide-tabs">{Object.entries({guide:'Everyday',apps:'Apps',tasks:'Tasks',tools:'Halo Desk'}).map(([id,label])=>
        <button key={id} data-gesture={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>
      {tab==='guide' && <div className="guide-columns"><div>
        <h3>Conversation</h3>
        {phrases(['Jarvis, wake up','Friday, wake up','Jarvis, systems check','Friday, daily briefing','Jarvis, stop','Friday, stop','Go to sleep','Hello','Who are you?','What time is it?', "What is today’s date?" ,'Status','Help'])}
        <p>With Clap after name enabled, say either name and clap once.</p>
        <h3>Workspace</h3>
        {phrases(['Activate Halo Desk','Normal mode','Background mode','Mute microphone','Jarvis, switch off'])}
      </div><div>
        <h3>App control</h3>
        {phrases(['Open WhatsApp','Close WhatsApp','Open Calculator and Notepad','Switch to Calculator','Minimize Calculator','Restore Calculator'])}
        <h3>Find a command</h3>
        {phrases(['Show commands','Show app commands','Show task commands','Show halo commands','Hide commands'])}
        <p>Ask a question at any time while listening. Say “Jarvis, stop” to interrupt either voice.</p>
      </div></div>}
      {tab==='apps' && <>
        <h3>Choose an action and a destination</h3>
        {phrases(['Open','Close','Switch to','Minimize','Maximize','Restore'])}
        <p>For example, “Close Calculator” or “Open Notepad and Paint”. For websites, select the matching tab first.</p>
        <div className="app-list">{phrases(apps.map(name=>'Open '+name))}</div>
      </>}
      {tab==='tasks' && <div className="guide-columns"><div>
        <h3>Dictate a task</h3>
        {phrases(['Ask ChatGPT to …','Ask Claude to …','Type this prompt …','Draft an email','Draft a WhatsApp message','Change the message to …','Yes, confirm','Cancel'])}
        <p>Review the request before sharing. Your browser opens the prompt or draft after confirmation. Send messages in the destination app.</p>
      </div><div>
        <h3>Search and study</h3>
        {phrases(['Study screen','Search Google for …','Search YouTube for …','Open study material','Close study material'])}
        <h3>Media</h3>
        {phrases(['Volume up','Volume down','Increase volume','Decrease volume','Toggle mute','Mute audio','Play pause','Next track','Previous track'])}
      </div></div>}
      {tab==='tools' && <>
        <h3>Entity Halo Mode (Hands-Free)</h3>
        {phrases([deskCommands.halo[0],deskCommands.camOn[0],deskCommands.noPreview[0],deskCommands.preview[0],deskCommands.retry[0],deskCommands.camOff[0],deskCommands.normal[0]])}
        {phrases(['Calibrate reach','Use left hand','Show study panel','Select entity','Snap left','Snap right','Lock panel','Unlock panel','Pause gestures','Resume gestures','Reset layout','Close panels','Train gestures','Open model library','Study screen'])}
        <p>Halo mode opens the live Entity AI core with the camera off so you stay fully hands-free by voice. Say “Activate cam” inside Halo mode to turn on the mirrored AR camera and local finger control.</p>
        <p>With the camera on, pinch quick-dock orbs to open apps, pinch empty space to drag The Entity, pinch with both hands to scale and rotate it, or hold an open palm to pause speech. Say “Camera off” to release the camera while keeping Halo mode active, or “Normal mode” to return to desktop mode.</p>
      </>}
      <p className="guide-tip">Say “Hide commands” to return.</p>
    </section>
  </div>
}
