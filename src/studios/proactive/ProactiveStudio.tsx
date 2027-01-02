import {useEffect, useMemo, useState} from 'react'
import {applyDictionary, classifyBuildStatus, detectNoticeChange, parseDashboardRequest, swapDashboardWidgets, type WidgetId} from './engine'

const LABELS: Record<WidgetId, string> = {
  'next-lab': 'Next Lab (Week B · 14:00)',
  'current-build': 'Current Build (100% · exit 0 · OK)',
  'exam-countdown': 'Exam Countdown (14 days)',
  'circuit-plot': 'RC Circuit Plot (τ = 0.1 s)',
  'attendance': 'Attendance (7/10 · need 5)',
  'inbox': 'Notification Inbox (quiet window ready)',
}

export function ProactiveStudio({voiceText, onNotice}: {voiceText?: {text: string; id: number} | null; onNotice?: (msg: string) => void}) {
  const [dictSample, setDictSample] = useState('Studying vlsi design flow today.')
  const [layoutReq, setLayoutReq] = useState('Make me a dashboard with my next lab, current build, exam countdown and circuit plot.')
  const [widgets, setWidgets] = useState<WidgetId[]>(() => parseDashboardRequest('next lab, current build, exam countdown, circuit plot'))
  const dictOut = useMemo(() => applyDictionary(dictSample, [{spoken: 'vlsi', written: 'VLSI'}]), [dictSample])
  const changed = detectNoticeChange('Exam starts 10 May · 42 views', 'Exam starts 10 May · 99 views')
  const buildStatus = classifyBuildStatus(null, 100, false)

  useEffect(() => {
    if (!voiceText?.text) return
    const next = parseDashboardRequest(voiceText.text)
    if (next.length && /dashboard|widget|layout|show me my/i.test(voiceText.text)) {
      setLayoutReq(voiceText.text)
      setWidgets(next)
      onNotice?.(`Built custom dashboard with ${next.length} widget(s).`)
    }
  }, [voiceText?.id])

  return <div className="lec-studio" data-studio="proactive">
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Dictionary, Notice Diff &amp; Build Monitor</h3>
        <input type="text" style={{width:'100%'}} value={dictSample} onChange={e => setDictSample(e.target.value)}/>
        <p className="lec-note">Dictation result: {dictOut}</p>
        <p className="lec-note">Cosmetic view-counter diff ignored? {String(!changed)}</p>
        <p className="lec-note">Build at 100% with no exit code → status={buildStatus}</p>
      </div>
      <div className="lec-card">
        <h3>Spoken Custom Dashboard Builder</h3>
        <div className="lec-bar">
          <input type="text" value={layoutReq} onChange={e => setLayoutReq(e.target.value)}/>
          <button onClick={() => setWidgets(parseDashboardRequest(layoutReq))}>Build</button>
          <button onClick={() => setWidgets(w => swapDashboardWidgets(w, 0, 1))}>Swap 1↔2</button>
        </div>
        <div className="lec-chips">{widgets.map(w => <div key={w} className="lec-card" style={{padding:'6px 10px'}}>{LABELS[w]}</div>)}</div>
      </div>
    </div>
  </div>
}
