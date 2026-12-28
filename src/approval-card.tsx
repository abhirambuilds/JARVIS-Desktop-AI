import {useEffect, useState} from 'react'
import {Check, ShieldAlert, X} from 'lucide-react'
import type {PendingApproval} from './approval'
import './approval.css'

type Props = {
  approval: PendingApproval | null
  onConfirm: () => void
  onCancel: () => void
}

export function ApprovalCard({approval, onConfirm, onCancel}: Props) {
  const [remaining, setRemaining] = useState(0)

  useEffect(() => {
    if (!approval) return
    const update = () => {
      const seconds=Math.max(0,Math.ceil((approval.expiresAt-Date.now())/1000))
      setRemaining(seconds)
      if(!seconds)onCancel()
    }
    update()
    const id = window.setInterval(update, 500)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [approval, onCancel])

  if (!approval) return null
  const details = Object.entries(approval.parameters).filter(([, value]) => value)

  return (
    <aside
      className={`approval-card risk-${approval.risk}`}
      role="alertdialog"
      aria-live="polite"
      aria-label="Action confirmation required"
    >
      <div className="approval-head">
        <span className="approval-badge">
          <ShieldAlert aria-hidden="true" />
          {approval.risk === 'sensitive' ? 'Sensitive action' : 'Review required'}
        </span>
        <span className="approval-timer" aria-label={`${remaining} seconds remaining`}>
          {remaining}s
        </span>
      </div>
      <div className="approval-body">
        <strong>{approval.target}</strong>
        <p>{approval.summary}</p>
        {details.length > 0 && (
          <dl>
            {details.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="approval-foot">
        <small>Waiting for confirmation · Say “Yes, confirm” or “Cancel”</small>
        <div className="approval-actions">
          <button type="button" className="approval-cancel" onClick={onCancel} aria-label="Cancel action">
            <X aria-hidden="true" /> Cancel
          </button>
          <button type="button" className="approval-confirm" onClick={onConfirm} aria-label="Confirm action">
            <Check aria-hidden="true" /> Confirm
          </button>
        </div>
      </div>
    </aside>
  )
}
