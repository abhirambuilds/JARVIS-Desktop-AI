import {skills} from './mission'
import {useState,useEffect} from 'react'
import {X} from 'lucide-react'
import {deskCommands} from './desk-commands'
import type {VoiceController} from './voice'

const RESPONSIVE_STYLE = `
.guide-mask{overflow:auto;padding:16px}
.desk-guide{position:relative;max-height:calc(100vh - 32px);overflow-y:auto;overscroll-behavior:contain;width:min(940px,100%);box-sizing:border-box}
.reveal .desk-guide>button[data-gesture="dismiss"],.desk-guide>button[data-gesture="dismiss"]{position:absolute;top:22px;right:24px;left:auto;z-index:4}
.desk-guide .guide-tabs{display:flex;flex-wrap:wrap;gap:6px;position:sticky;top:0;z-index:2;padding:6px 0;background:linear-gradient(180deg,rgba(4,16,32,.97) 80%,rgba(4,16,32,0))}
.desk-guide .guide-group{margin-bottom:14px}
.desk-guide .guide-group h3{margin:10px 0 6px}
.desk-guide .guide-note{font-size:12px;line-height:1.45;opacity:.84;margin:4px 0 10px}
@media (max-width:760px){
  .guide-mask{padding:10px;align-items:flex-start}
  .desk-guide{padding:18px 16px;max-height:calc(100vh - 20px)}
  .desk-guide .guide-columns{grid-template-columns:1fr;gap:10px}
  .desk-guide .guide-tabs button{flex:1 1 calc(50% - 6px);min-height:36px}
  .desk-guide .app-list{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}
}
@media (max-height:680px){
  .desk-guide{padding:16px 18px;max-height:calc(100vh - 16px)}
  .desk-guide h2{margin-bottom:8px}
}
`

export function CommandGuide({voice,close,section}:{voice:VoiceController;close:()=>void;section:string}){
  const [tab,setTab]=useState(section)
  const [actions,setActions]=useState<string[]>([])
  const [search,setSearch]=useState('')
  const [apps,setApps]=useState<string[]>([])
  useEffect(()=>{setTab(section)},[section])
  useEffect(()=>{
    void voice.inputActions().then(setActions).catch(()=>setActions([]))
    void voice.targets().then(setApps).catch(()=>setApps(['List unavailable']))
  },[voice])
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close()}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[voice,close])
  const phrases=(list:string[])=>list.map(item=><span key={item}>{item}</span>)
  return <div className="guide-mask" onClick={close}>
    <style>{RESPONSIVE_STYLE}</style>
    <section className="desk-guide" role="dialog" aria-label="Available commands" onClick={e=>e.stopPropagation()}>
      <button data-gesture="dismiss" aria-label="Close commands" onClick={close}><X/></button>
      <small>JARVIS　/　VOICE REFERENCE</small>
      <h2>Available commands</h2>
      <div className="guide-tabs" role="tablist" aria-label="Command categories">
        {Object.entries({guide:'Everyday',apps:'Apps',keyboard:'Mouse & keys',tasks:'Tasks & Review',tools:'Halo & Tools'}).map(([id,label])=>
          <button key={id} role="tab" data-gesture={id} aria-selected={tab===id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}
      </div>

      {tab==='keyboard' && <div className="guide-group input-guide">
        <h3>Mouse &amp; keyboard · {actions.length} actions</h3>
        <p className="guide-note">Shortcuts use the focused app. For dictation, say “Write in Notepad, hello world” or focus Word and say “Type hello world”.</p>
        <input aria-label="Filter actions" placeholder="Filter by action, e.g. scroll, tab, select" value={search} onChange={e=>setSearch(e.target.value)}/>
        <div>{phrases(actions.filter(a=>a.includes(search.trim().toLowerCase())))}</div>
      </div>}
      {tab==='guide' && <div className="guide-columns"><div>
        <div className="guide-group">
          <h3>Phase 05 · Wake &amp; Conversation</h3>
          {phrases(['Jarvis, wake up','Friday, wake up','Jarvis, systems check','Friday, daily briefing','Jarvis, stop','Friday, stop','Go to sleep','Skip opening','Hello','Who are you?','What time is it?','What is today’s date?','Status','Help'])}
          <p className="guide-note">With Clap after name enabled, say either name and clap once.</p>
        </div>
        <div className="guide-group">
          <h3>Workspace, Screen &amp; Power</h3>
          {phrases([deskCommands.halo[0],deskCommands.normal[0],'Full screen','Exit full screen','Take a photo',deskCommands.hide[0],deskCommands.mute[0],'Jarvis, switch off'])}
        </div>
      </div><div>
        <div className="guide-group">
          <h3>Quick App Control &amp; Editing</h3>
          {phrases(['Open WhatsApp','Close WhatsApp','Open Calculator and Notepad','Scroll down / up / to top','Copy / Paste / Cut / Undo / Save','New tab / Close tab / Refresh','Type … (in Notepad)','Electric vehicles on Google'])}
        </div>
        <div className="guide-group">
          <h3>Navigate This Guide</h3>
          {phrases([deskCommands.guide[0],deskCommands.apps[0],deskCommands.tasks[0],deskCommands.tools[0],deskCommands.dismiss[0],'Make it shorter','Explain more simply','Repeat that'])}
          <p className="guide-note">Ask a question any time while listening. Say “Jarvis, stop” or “Friday, stop” to interrupt either voice.</p>
        </div>
      </div></div>}

      {tab==='apps' && <>
        <h3>Choose an action and a destination</h3>
        {phrases(['Open','Close','Switch to','Minimize','Maximize','Restore'])}
        <p className="guide-note">For example, “Close Calculator” or “Open Notepad and Paint”. For websites, select the matching tab first.</p>
        <div className="app-list">{phrases(apps.map(name=>'Open '+name))}</div>
      </>}

      {tab==='tasks' && <div className="guide-columns"><div>
        <div className="guide-group">
          <h3>Local tools · Mission Control</h3>
          {phrases(['Remind me to stretch in 20 minutes','List reminders','Cancel reminder two','Dismiss reminder','Start stopwatch','Lap','Pause stopwatch','Resume stopwatch','Read stopwatch','Reset stopwatch','List my tasks','Complete task two','Reopen task two','What time is it in London?'])}
          <p className="guide-note">Reminders last until the app closes. Keep it open to see alerts. Ask to list reminders to hear the labels.</p>
        </div>
        <div className="guide-group">
          <h3>Reading, studios, routines and games</h3>
          {phrases(['Open studios','Open lecture studio','Open research library','Open engineering lab','Open logic studio','Open windows tools','Open spatial studio','Open device hub','Open semester planner','Open portfolio studio','Open automation studio','Open showcase','Speak in Telugu','தமிழில் பேசு','ఇంగ్లీష్‌లో మాట్లాడు','Close studios','Open notes','Open messaging','Show routines','Pause routine','Resume routine','Clear history','Start an offline chess game against me','Knight from G1 to F3','Show legal moves','Play four in a row','Column four','Play tic tac toe','Top left','Pause game','Resume game','Close game room'])}
          <p className="guide-note">Select a routine in the library. Stop cancels queued steps. Games run offline.</p>
        </div>
        <div className="guide-group">
          <h3>Phase 06 · Dictate, Review &amp; Approve</h3>
          {phrases(['Ask ChatGPT to …','Ask Claude to …','Type this prompt …','Draft a new email','Draft a WhatsApp message','Yes, confirm','Cancel','No'])}
          <p className="guide-note">Spoken emails convert “at / at the rate”, “dot”, “underscore”, “dash”. Messages require manual sending. AI prompts replace your clipboard after review. Paste and submit in the chosen account.</p>
        </div>
        <div className="guide-group">
          <h3>Corrections (Invalidates Prior Review)</h3>
          {phrases(['Change the recipient','Change the subject','Change the message','Change the recipient to …','Change the subject to …','Change the message to …','Change the prompt to …','Replace it with …'])}
          <p className="guide-note">Saying a field name without a value clears the previous confirmation and asks for the new value before re-issuing review.</p>
        </div>
      </div><div>
        <div className="guide-group">
          <h3>Phase 10 · Live Screen Note, Annotation &amp; Search</h3>
          {phrases(['What is on my screen?','Explain my screen','Where is … on my screen?','Highlight …','Circle …','Point to …','Clear highlights','Search this on ChatGPT',deskCommands.screen[0],'Search Google for …','Search YouTube for …','Open study material','Close study material'])}
          <p className="guide-note">Highlight a label in the active window using Windows OCR or local vision. The ring is a visual guide. Privacy Shield checks window titles and app names.</p>
        </div>
        <div className="guide-group">
          <h3>Local unit conversions</h3>
          {phrases(['Convert 72 km/h to m/s','Convert 5 miles to kilometers','Convert 32 Fahrenheit to Celsius','Convert 2 kWh to joules','Convert 180 degrees to radians','Convert 5 volts to millivolts'])}
          <h3>Mission Control</h3>
          {phrases([...skills.map(item=>item[1]),'Set a timer for five minutes','Add task revise circuits'])}
          <p className="guide-note">Timers and tasks last for this desktop session. Keep JARVIS open. The timer speaks when listening and idle.</p>
        </div>
        <div className="guide-group">
          <h3>Floating Capsule, Guide Mode &amp; Companion</h3>
          {phrases(['Capsule mode','Exit capsule','Guide mode','Act mode','Show companion','Hide companion','Open notes','Open routines','Open messaging','Open game room','Start offline chess','What happened?','Step history'])}
          <p className="guide-note">“Open notes” launches the Phase 11–13 Reading Desk, Tutor &amp; Memory. “Open routines” browses 22 routines across 10 daily apps. “Open game room” plays offline Tic-Tac-Toe, Four-in-a-Row &amp; Chess (separate from “Open Chess.com”). “Open messaging” prepares visible-window drafts with single-use approval.</p>
        </div>
        <div className="guide-group">
          <h3>Media Controls</h3>
          {phrases(['Volume up','Volume down','Increase volume','Decrease volume','Toggle mute','Mute audio','Play pause','Next track','Previous track'])}
        </div>
      </div></div>}

      {tab==='tools' && <div className="guide-columns"><div>
        <div className="guide-group">
          <h3>Camera Power vs. Preview</h3>
          <p className="guide-note">With the camera live, hold 3 fingers for the Iron Man Radial Menu (point at a sector until its ring fills). Hold a fist to pause/resume. Uses One-Euro smoothing, 16 hand signs (incl. OK, Rock, Shaka, L-Frame, ring/pinky pinch), dynamic CW/CCW circles, double-pinch, and two-hand spread/clap/frame snip.</p>
          {phrases(['Gesture tools','Air canvas','Air keyboard','Media gestures','Presentation mode','Air mouse','Model gestures','Window gestures','Physics sandbox','Air calculator','Air synth','Gesture macros','Desk gestures','Undo stroke','Redo stroke','Clear drawing','Save drawing'])}
          {phrases([deskCommands.halo[0],deskCommands.camOn[0],deskCommands.camOff[0],deskCommands.noPreview[0],deskCommands.preview[0],deskCommands.retry[0],deskCommands.normal[0]])}
          <p className="guide-note"><strong>Camera off</strong> releases the webcam completely. <strong>Hide camera preview</strong> hides the video layer while keeping hand tracking running. <strong>Normal mode</strong> exits Halo Desk and releases the camera.</p>
        </div>
        <div className="guide-group">
          <h3>Phase 07 · Two-Hand Workspace (Snap &amp; Lock)</h3>
          {phrases([deskCommands.studyPanel[0],deskCommands.corePanel[0],deskCommands.snapLeft[0],deskCommands.center[0],deskCommands.snapRight[0],deskCommands.lock[0],deskCommands.unlock[0],deskCommands.calibrate[0],deskCommands.rightHand[0],deskCommands.leftHand[0],deskCommands.practice[0],deskCommands.pauseHands[0],deskCommands.resumeHands[0],deskCommands.resetLayout[0],deskCommands.clearPanels[0]])}
          <p className="guide-note">Live snap guides align panels at 23%, 50%, and 77% width plus the 44% midline. Dropped hands restore the previous placement.</p>
        </div>
      </div><div>
        <div className="guide-group">
          <h3>Phase 08 · Personal Gesture Training</h3>
          {phrases([deskCommands.trainer[0]])}
          <p className="guide-note">Consent-gated local feature vectors only (no video saved). Record Tools, Pause, and No action across 2+ sessions to evaluate against rules.</p>
        </div>
        <div className="guide-group">
          <h3>Phase 09 · Local 3D Model Simulator</h3>
          {phrases([deskCommands.modelPanel[0],deskCommands.samplePart[0],deskCommands.nextPart[0],deskCommands.previousPart[0],deskCommands.meshView[0],deskCommands.solidView[0],deskCommands.spinPart[0],deskCommands.stopSpin[0],deskCommands.tiltPart[0],deskCommands.rollPart[0],deskCommands.closerPart[0],deskCommands.fartherPart[0],deskCommands.fineLayers[0],deskCommands.normalLayers[0],deskCommands.draftLayers[0],deskCommands.lightFill[0],deskCommands.normalFill[0],deskCommands.strongFill[0],deskCommands.solidFill[0],deskCommands.turnLeft[0],deskCommands.turnRight[0],deskCommands.resetPart[0],deskCommands.printPreview[0],deskCommands.simulate[0],deskCommands.cancelPrint[0]])}
          <p className="guide-note">Virtual-only simulation for built-in samples or imported local .stl/.obj files. No hardware printer control.</p>
        </div>
        <div className="guide-group">
          <h3>Phase 10 · Screen Study</h3>
          {phrases([deskCommands.screen[0]])}
        </div>
      </div></div>}

      <p className="guide-tip">Say “Hide commands” or press Escape to return.</p>
    </section>
  </div>
}
