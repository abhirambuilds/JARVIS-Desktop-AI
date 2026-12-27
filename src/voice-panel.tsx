import {AudioLines, Mic, MicOff, Moon, Radio, Volume2, X} from 'lucide-react'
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
  const enabled = status.mic || status.stage === 'starting'
  const interruptible = status.stage === 'speaking' || status.stage === 'processing'
  return <section className="voice-panel" aria-label="Voice assistant">
    <div className="voice-heading">
      <div className="panel-icon"><AudioLines/></div>
      <div><h2>Local voice</h2><p>Ctrl + Shift + J</p></div>
      <button aria-label="Close voice panel" onClick={close}><X/></button>
    </div>
    <div className="voice-agents" role="group" aria-label="Voice agent">
      {(['jarvis','friday'] as const).map(id=><button key={id} disabled={status.stage==='starting'}
        aria-pressed={status.speaker===id} onClick={()=>voice.setSpeaker(id)}>{id.toUpperCase()}</button>)}
    </div>
    <div className="voice-status" aria-live="polite">
      <span className={status.mic ? 'voice-lamp live' : 'voice-lamp'}/>
      {labels[status.stage]}
      {status.mic && <small>Mic on</small>}
    </div>
    {status.mic && <div className="mic-feedback">
      <div className="mic-level" aria-hidden="true"><i/></div>
      <small>{status.inputDetected?'Microphone signal detected':'Waiting for microphone signal'}</small>
    </div>}
    {['off','standby'].includes(status.stage) && <p className="voice-hint">Say “Wake up {agent.name}” or “{agent.name}, {agent.command.toLowerCase()}.”</p>}
    {status.stage==='standby' && status.wakeStatus && <p className="voice-hint" role="status">{status.wakeStatus}</p>}
    {status.stage==='listening' && <p className="voice-hint">Ask a local question or say “{agent.command}.”</p>}
    {status.heard && <p className="voice-transcript"><b>You</b> {status.heard}</p>}
    {status.reply && <p className="voice-transcript" role="status"><b>{status.speaker.toUpperCase()}</b> {status.reply}</p>}
    {status.error && <p className="voice-error" role="status">{status.error}</p>}
    <div className="voice-controls">
      <button className="voice-primary" onClick={()=>enabled?voice.mute():void voice.enable()}>
        {enabled?<MicOff/>:<Mic/>}{enabled?'Mute mic':'Enable mic'}
      </button>
      {interruptible ? <button onClick={()=>status.mic?voice.listen():voice.sleep()}>Stop reply</button> :
        <button disabled={!status.mic || status.stage==='starting'} onClick={()=>voice.listen()}><Radio/>Talk</button>}
      <button disabled={!status.mic || status.stage==='starting'} onClick={()=>voice.sleep()}><Moon/>Sleep</button>
    </div>
    <div className="voice-options">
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
        <button disabled={status.stage==='starting'} onClick={()=>void voice.preview()}><Volume2/>Preview</button>
      </div>
    </div>
  </section>
}
