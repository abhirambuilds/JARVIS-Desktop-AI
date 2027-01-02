import type {Attendance,Circuit} from './session'
import {lazy, Suspense, useEffect, useState} from 'react'
import {X} from 'lucide-react'
import './studios.css'
import './lectures/lecture-studio.css'

export type StudioId =
  | 'lectures'
  | 'research'
  | 'englab'
  | 'logic'
  | 'tools'
  | 'spatial'
  | 'devices'
  | 'semester'
  | 'portfolio'
  | 'proactive'
  | 'showcase'

const LectureStudio = lazy(() => import('./lectures/LectureStudio').then(m => ({default: m.LectureStudio})))
const ResearchStudio = lazy(() => import('./research/ResearchStudio').then(m => ({default: m.ResearchStudio})))
const EngLabStudio = lazy(() => import('./englab/EngLabStudio').then(m => ({default: m.EngLabStudio})))
const LogicStudio = lazy(() => import('./logic/LogicStudio').then(m => ({default: m.LogicStudio})))
const DailyToolsStudio = lazy(() => import('./tools/DailyToolsStudio').then(m => ({default: m.DailyToolsStudio})))
const SpatialStudio = lazy(() => import('./spatial/SpatialStudio').then(m => ({default: m.SpatialStudio})))
const DevicesStudio = lazy(() => import('./devices/DevicesStudio').then(m => ({default: m.DevicesStudio})))
const SemesterStudio = lazy(() => import('./semester/SemesterStudio').then(m => ({default: m.SemesterStudio})))
const PortfolioStudio = lazy(() => import('./portfolio/PortfolioStudio').then(m => ({default: m.PortfolioStudio})))
const ProactiveStudio = lazy(() => import('./proactive/ProactiveStudio').then(m => ({default: m.ProactiveStudio})))
const ShowcaseStudio = lazy(() => import('./showcase/ShowcaseStudio').then(m => ({default: m.ShowcaseStudio})))

// Only implemented studios are listed here — zero placeholder/dummy tabs.
export const AVAILABLE_STUDIOS: Array<{id: StudioId; label: string}> = [
  {id: 'lectures', label: 'Lectures'},
  {id: 'research', label: 'Research'},
  {id: 'englab', label: 'Eng Lab'},
  {id: 'logic', label: 'Logic'},
  {id: 'tools', label: 'Tools'},
  {id: 'spatial', label: 'Spatial'},
  {id: 'devices', label: 'Devices'},
  {id: 'semester', label: 'Semester'},
  {id: 'portfolio', label: 'Portfolio'},
  {id: 'proactive', label: 'Automation'},
  {id: 'showcase', label: 'Showcase'},
]

export function StudiosHub({
  initialTab,
  voiceText: request,
  onNotice,
  onTabChange,
  onClose,
}: {
  initialTab?: StudioId
  voiceText?: {text: string; id: number; target: StudioId} | null
  onNotice?: (msg: string) => void
  onTabChange?: (tab: StudioId) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<StudioId>(initialTab && AVAILABLE_STUDIOS.some(s => s.id === initialTab) ? initialTab : AVAILABLE_STUDIOS[0].id)
  useEffect(() => {
    if (initialTab && AVAILABLE_STUDIOS.some(s => s.id === initialTab)) setTab(initialTab)
  }, [initialTab])
  const [attendance,setAttendance]=useState<Attendance>()
  const [circuit,setCircuit]=useState<Circuit>()
  const [visited, setVisited] = useState<StudioId[]>([])
  useEffect(() => {setVisited(prev => prev.includes(tab) ? prev : [...prev, tab])}, [tab])
  const voiceText=request?.target===tab ? request : null
  const pickTab = (id: StudioId) => { setTab(id); onTabChange?.(id) }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return <div className="studios-mask" onClick={onClose}>
    <section className="studios-shell" role="dialog" aria-label="JARVIS Studios" onClick={e => e.stopPropagation()}>
      <div className="studios-head">
        <h2>JARVIS Studios</h2>
        <small className="lec-note">Session only · Closing clears your workspace</small>
        <button aria-label="Close studios" onClick={onClose}><X size={15}/> Close</button>
      </div>
      <div className="studios-tabs" role="tablist" aria-label="Studio modules">
        {AVAILABLE_STUDIOS.map(s => (
          <button key={s.id} role="tab" aria-pressed={tab === s.id} aria-selected={tab === s.id} onClick={() => pickTab(s.id)}>{s.label}</button>
        ))}
      </div>
      <div className="studios-body">
        {AVAILABLE_STUDIOS.map(({id}) => (tab===id || visited.includes(id)) &&
          <div key={id} hidden={tab!==id}>
            <Suspense fallback={<p>Loading studio…</p>}>
              {id==='lectures' && <LectureStudio visible={tab===id} voiceText={tab===id?voiceText:null} onNotice={onNotice}/>}
              {id==='research' && <ResearchStudio voiceText={tab===id?voiceText:null} onNotice={onNotice}/>}
              {id==='englab' && <EngLabStudio onCircuit={setCircuit} voiceText={tab===id?voiceText:null} onNotice={onNotice}/>}
              {id==='logic' && <LogicStudio/>}
              {id==='tools' && <DailyToolsStudio/>}
              {id==='spatial' && <SpatialStudio/>}
              {id==='devices' && <DevicesStudio/>}
              {id==='semester' && <SemesterStudio onAttendance={setAttendance}/>}
              {id==='portfolio' && <PortfolioStudio/>}
              {id==='proactive' && <ProactiveStudio data={{attendance,circuit}} voiceText={tab===id?voiceText:null} onNotice={onNotice}/>}
              {id==='showcase' && <ShowcaseStudio/>}
            </Suspense>
          </div>)}
      </div>
    </section>
  </div>
}
