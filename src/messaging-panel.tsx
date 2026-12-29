// Phase 14 — Compact Gmail / WhatsApp conversation review overlay (manual-send safe, redacted status).
import { useState } from 'react'
import { Mail, MessageCircle, ShieldCheck, Square, X } from 'lucide-react'
import './messaging-panel.css'

export function MessagingPanel({
  onPrepareReview,
  onClose,
}: {
  onPrepareReview: (service: 'Gmail' | 'WhatsApp', to: string, subject: string, body: string) => void
  onClose: () => void
}) {
  const [service, setService] = useState<'Gmail' | 'WhatsApp'>('Gmail')
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [note, setNote] = useState('No Gmail API key used — sending completes inside the visible window after approval.')

  function submit() {
    if (!to.trim() || !body.trim() || (service === 'Gmail' && !subject.trim())) {
      setNote('Enter recipient, message' + (service === 'Gmail' ? ', and subject.' : '.'))
      return
    }
    onPrepareReview(service, to.trim(), subject.trim(), body)
    setNote(`Prepared ${service} review card — say "yes confirm" or click Confirm.`)
  }

  return <div className="msg-mask" role="dialog" aria-label="Gmail and WhatsApp draft composer">
    <div className="msg-shell">
      <header className="msg-head">
        {service === 'Gmail' ? <Mail size={16} /> : <MessageCircle size={16} />}
        <strong>{service} Conversation (Visible Window)</strong>
        <button aria-label="Close messaging panel" onClick={onClose}><X size={14} /></button>
      </header>
      <div className="msg-body">
        <div className="msg-row">
          <button aria-pressed={service === 'Gmail'} onClick={() => setService('Gmail')}>Gmail</button>
          <button aria-pressed={service === 'WhatsApp'} onClick={() => setService('WhatsApp')}>WhatsApp</button>
          <span className="msg-badge"><ShieldCheck size={12} /> Single-use review</span>
        </div>
        <input value={to} onChange={e => setTo(e.target.value)} placeholder={service === 'Gmail' ? 'To (email or local contact)' : 'Chat / phone with country code'} />
        {service === 'Gmail' && <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" />}
        <textarea value={body} onChange={e => setBody(e.target.value)} placeholder="Message (dictated verbatim)…" />
        <div className="msg-row">
          <button className="msg-primary" onClick={submit}>Review & Prepare</button>
          <button onClick={() => { setTo(''); setSubject(''); setBody(''); setNote('Draft discarded.') }}><Square size={11} /> Discard</button>
        </div>
        <small>{note}</small>
      </div>
    </div>
  </div>
}
