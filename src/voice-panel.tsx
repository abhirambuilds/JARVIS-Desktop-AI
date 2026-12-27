import {AudioLines, Mic, MicOff, Moon, Radio, Volume2, X} from 'lucide-react'
import type {Speaker, VoiceController, VoiceStatus} from './voice'

const labels = {
  off: 'Microphone off',
  starting: 'Starting offline recognition',
  standby: 'Standby',
  listening: 'Listening for a command',
  processing: 'Processing on this device',
  speaking: 'Speaking',
}

export function VoicePanel({voice,status,close}:{voice:VoiceController;status:VoiceStatus;close:()=>void}) {
  const enabled = status.mic || status.stage === 'starting'
  const interruptible = status.stage === 'speaking' || status.stage === 'processing'
  return <section className="voice-panel" aria-label="Voice assistant">
    <div className="voice-heading">
      <div className="panel-icon"><AudioLines/></div>
      <div><h2>Local voice</h2><p>Ctrl + Shift + J</p></div>
      <button aria-label="Close voice panel" onClick={close}><X/></button>
    </div>
    <div className="voice-status" aria-live="polite">
      <span className={status.mic ? 'voice-lamp live' : 'voice-lamp'}/>
      {labels[status.stage]}
      {status.mic && <small>Mic on</small>}
    </div>
    {status.stage==='standby' && <p className="voice-hint">Say “Wake up Jarvis.”{status.clap && ' Or say “Jarvis” and clap once.'}</p>}
    {status.stage==='listening' && <p className="voice-hint">Ask for the time, date or system status.</p>}
    {status.heard && <p className="voice-transcript"><b>You</b> {status.heard}</p>}
    {status.reply && <p className="voice-transcript" role="status"><b>JARVIS</b> {status.reply}</p>}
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
      <label><input type="checkbox" checked={status.clap} onChange={event=>voice.setClap(event.target.checked)}/> Clap after “Jarvis”</label>
      <div className="voice-select">
        <select aria-label="English voice" value={status.speaker} onChange={event=>voice.setSpeaker(event.target.value as Speaker)}>
          <option value="michael">Michael · US</option>
          <option value="george">George · UK</option>
        </select>
        <button disabled={status.stage==='starting'} onClick={()=>void voice.preview()}><Volume2/>Preview</button>
      </div>
    </div>
  </section>
}
