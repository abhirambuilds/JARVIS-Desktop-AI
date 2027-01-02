import {useEffect, useState} from 'react'
import {ArrowUpRight, Mic, MicOff, Moon, Radio, Volume2, X} from 'lucide-react'
import {OrbitalLogo} from './motion/OrbitalLogo'
import {agents} from './voice-gate'
import type {VoiceController, VoiceStatus} from './voice'

const labels = {
  off: 'Microphone off',
  starting: 'Starting offline recognition',
  standby: 'Standby',
  listening: 'Listening for a command',
  processing: 'Processing on this device',
  speaking: 'Speaking',
}

export function VoicePanel({voice,status,close}:{voice:VoiceController;status:VoiceStatus;close:()=>void}) {
  const agent = agents[status.speaker]
  const [command,setCommand]=useState('')
  const [targets,setTargets]=useState<string[]>([])
  const busy = status.stage==='starting' || status.stage==='processing'
  useEffect(()=>{
    let active=true
    voice.targets().then(names=>{if (active) setTargets(names)}).catch(()=>{})
    return ()=>{active=false}
  },[voice])
  const enabled = status.mic || status.stage === 'starting'
  const interruptible = status.stage === 'speaking' || status.stage === 'processing'
  return <section className="voice-panel" aria-label="Voice assistant">
    <div className="voice-heading">
      <OrbitalLogo speaker={status.speaker} size={34} state={status.error?'error':busy?'thinking':status.stage==='listening'||status.stage==='speaking'?status.stage:'idle'}/>
      <div><h2>Local voice</h2><p>Ctrl + Shift + J</p></div>
      <button aria-label="Close voice panel" onClick={close}><X/></button>
    </div>
    <div className="voice-agents" role="group" aria-label="Voice agent">
      {(['jarvis','friday'] as const).map(id=><button key={id} disabled={status.stage==='starting'}
        aria-pressed={status.speaker===id} onClick={()=>voice.setSpeaker(id)}>{id.toUpperCase()}</button>)}
    </div>
    <div className="voice-status" aria-live="polite">
      <span className={status.mic ? 'voice-lamp live' : 'voice-lamp'}/>
      {status.pendingApproval ? 'Waiting for approval' : status.interrupted ? 'Interrupted' : labels[status.stage]}
      {status.mic && <small>{status.latency ? 'Text '+status.latency+' ms' : 'Mic on'}</small>}
    </div>
    {status.audioLatency && <small className="voice-timing">Speech began in {status.audioLatency} ms</small>}
    {status.mic && <div className="mic-feedback">
      <div className="mic-level" aria-hidden="true"><i/></div>
      <small>{status.inputDetected?'Microphone signal detected':'Waiting for microphone signal'}</small>
    </div>}
    {['off','standby'].includes(status.stage) && <p className="voice-hint">
      {enabled?'Say':'Enable the mic and say'} “Wake up {agent.name}” or “{agent.name}, open Calculator.”
    </p>}
    {status.stage==='standby' && status.wakeStatus && <p className="voice-hint" role="status">{status.wakeStatus}</p>}
    {status.stage==='listening' && <p className="voice-hint">Ask a local question or say “{agent.command}.”</p>}
    {status.heard && <p className="voice-transcript"><b>You</b> {status.heard}</p>}
    {status.reply && <p className="voice-transcript" role="status"><b>{status.speaker.toUpperCase()}</b> {status.reply}</p>}
    {status.error && <p className="voice-error" role="status">{status.error}</p>}
    <div className="voice-controls">
      <button className="voice-primary" onClick={()=>enabled?voice.mute():void voice.enable()}>
        {enabled?<MicOff/>:<Mic/>}{enabled?'Mute mic':'Enable mic'}
      </button>
      {interruptible ? <button onClick={()=>status.pendingApproval?voice.cancelPending():status.mic?voice.listen():voice.sleep()}>Stop reply</button> :
        <button disabled={!status.mic || status.stage==='starting'} onClick={()=>voice.listen()}><Radio/>Talk</button>}
      <button disabled={!status.mic || status.stage==='starting'} onClick={()=>voice.sleep()}><Moon/>Sleep</button>
    </div>
    <div className="voice-options">
      <form className="desktop-commands" onSubmit={event=>{
        event.preventDefault()
        if (!busy && command.trim()) void voice.runCommand(command)
      }}>
        <label htmlFor="desktop-command">Desktop command</label>
        <div className="command-row">
          <input id="desktop-command" autoComplete="off" placeholder="Open study material" maxLength={400}
            value={command} onChange={event=>setCommand(event.target.value)}/>
          <button type="submit" disabled={busy || !command.trim()}>{status.previewActions?'Check':'Run'}<ArrowUpRight/></button>
        </div>
        <label><input type="checkbox" checked={status.previewActions} disabled={busy}
          onChange={event=>voice.setPreviewActions(event.target.checked)}/> Preview only · voice &amp; text</label>
        <details>
          <summary>Apps &amp; search examples</summary>
          <p>Pick an example to fill the box. Google searches send the query to Google when run.</p>
          <div className="command-options">
            <button type="button" onClick={()=>setCommand('Search Google for Kirchhoff’s laws')}>Google search</button>
            {targets.map(name=><button type="button" key={name} onClick={()=>setCommand('Open '+name)}>{name}</button>)}
          </div>
        </details>
      </form>
      {status.inputs.length>0 && <label className="voice-select voice-input">
        <span>Input</span>
        <select aria-label="Microphone input" value={status.selectedInput} onChange={event=>voice.selectInput(event.target.value)}>
          <option value="">System default</option>
          {status.inputs.map(input=><option key={input.id} value={input.id}>{input.label}</option>)}
        </select>
      </label>}
      {status.mic && <small className="voice-device" title={status.deviceName}>{status.deviceName}</small>}
      <div className="voice-select">
        <label><input type="checkbox" checked={status.clap} onChange={event=>voice.setClap(event.target.checked)}/> Clap after name</label>
        <label><input type="checkbox" checked={status.sfxEnabled} onChange={event=>voice.setSfx(event.target.checked)}/> SFX</label>
        <button disabled={status.stage==='starting'} onClick={()=>void voice.preview()}><Volume2/>Preview</button>
      </div>
    </div>
  </section>
}
