// Phase 14 — Compact Gmail / WhatsApp conversation review overlay (manual-send safe, redacted status).
import { useState } from 'react'
import { Mail, MessageCircle, ShieldCheck, Square, X } from 'lucide-react'
import './messaging-panel.css'

export function MessagingPanel({
  initialService, onPrepareReview,
  onClose,
}: {
  initialService:'Gmail'|'WhatsApp'
  onPrepareReview: (service: 'Gmail' | 'WhatsApp', to: string, subject: string, body: string, copies: {cc?:string,bcc?:string}) => Promise<boolean>
  onClose: () => void
}) {
  const [service, setService] = useState<'Gmail' | 'WhatsApp'>(initialService)
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [cc,setCc] = useState('')
  const [bcc,setBcc] = useState('')
  const [busy,setBusy] = useState(false)
  const [note,setNote] = useState('Review opens a browser draft. Check your account and send manually. Draft details may appear in browser history.')

  function clearDraft(){
    setTo(''); setSubject(''); setBody(''); setCc(''); setBcc('')
    setNote('Draft discarded.')
  }
  function switchService(next:typeof service){
    if(next===service)return
    if((to||subject||body||cc||bcc)&&!window.confirm('Discard the current draft and switch service?'))return
    clearDraft();setService(next);setNote('Check your signed-in account before sending manually.')
  }
  async function submit() {
    if(busy)return
    const address = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
    const target = service==='Gmail'?to.trim():to.trim().replace(/^\+/,'').replace(/[ ()-]/g,'')
    if(service==='Gmail' ? (!subject.trim() || !address.test(target) || [cc,bcc].some(v=>v.trim()&&!address.test(v.trim()))) : !/^[1-9]\d{7,14}$/.test(target)){
      setNote(service==='Gmail'?'Enter one email per address field and a subject.':'Include country code and 8 to 15 digits.');return
    }
    if(!body.trim()||body.length>800||subject.length>400){setNote('Enter a message up to 800 characters and a subject up to 400.');return}
    setBusy(true)
    try {
      if(await onPrepareReview(service,target,subject,body,{cc:cc.trim()||undefined,bcc:bcc.trim()||undefined})) onClose()
      else setNote('Review unavailable. Finish other approvals, exit preview and retry. Your draft is still here.')
    } finally {setBusy(false)}
  }

  return <div className="msg-mask" role="dialog" aria-label="Gmail and WhatsApp draft composer">
    <div className="msg-shell">
      <header className="msg-head">
        {service === 'Gmail' ? <Mail size={16} /> : <MessageCircle size={16} />}
        <strong>{service} Conversation (Visible Window)</strong>
        <button aria-label="Close messaging panel" disabled={busy} onClick={onClose}><X size={14} /></button>
      </header>
      <fieldset disabled={busy} className="msg-body" style={{border:0,maxHeight:"70vh",overflow:"auto"}}>
        <div className="msg-row">
          <button aria-pressed={service === 'Gmail'} onClick={() => switchService('Gmail')}>Gmail</button>
          <button aria-pressed={service === 'WhatsApp'} onClick={() => switchService('WhatsApp')}>WhatsApp</button>
          <span className="msg-badge"><ShieldCheck size={12} /> Single-use review</span>
        </div>
        <input value={to} onChange={e => setTo(e.target.value)} placeholder={service === 'Gmail' ? 'To (email)' : 'Phone with country code'} />
        {service === 'Gmail' && <><input value={cc} onChange={e=>setCc(e.target.value)} placeholder="Cc (optional)" />
          <input value={bcc} onChange={e=>setBcc(e.target.value)} placeholder="Bcc (optional)" /></>}
        {service === 'Gmail' && <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" />}
        <textarea value={body} onChange={e => setBody(e.target.value)} placeholder="Message (dictated verbatim)…" />
        <div className="msg-row">
          <button className="msg-primary" onClick={submit}>Review & Prepare</button>
          <button onClick={clearDraft}><Square size={11} /> Discard</button>
        </div>
        <small role="status">{body.length}/800 · {note}</small>
      </fieldset>
    </div>
  </div>
}
