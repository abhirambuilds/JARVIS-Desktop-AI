import {validAttendance,type Attendance} from '../session'
import {useEffect,useMemo, useState} from 'react'
import {analyzeTaskDependencies, classesNeededForTarget, computeWeightedGrade, extractSyllabusDeadlines, findCommonSlot, totalMergedMinutes, weekRotation} from './engine'

export function SemesterStudio({onAttendance}:{onAttendance:(a:Attendance)=>void}) {
  const [attended, setAttended] = useState(7)
  const [total, setTotal] = useState(10)
  const [target, setTarget] = useState(80)
  const [examScore, setExamScore] = useState(85)
  const [syllabus, setSyllabus] = useState('Lab Report 1: 03/04/2027\nMidterm Exam: 2027-03-18')
  const valid=validAttendance({attended,total,target})
  useEffect(()=>onAttendance({attended,total,target}),[attended,total,target,onAttendance])
  const att = useMemo(() => classesNeededForTarget(attended, total, target), [attended, total, target])
  const grade = useMemo(() => computeWeightedGrade([{score: 88, weight: 0.3}, {score: examScore, weight: 0.7, hypothetical: true}]), [examScore])
  const deadlines = useMemo(() => extractSyllabusDeadlines(syllabus), [syllabus])
  const deps = analyzeTaskDependencies([{id:'PCB',deps:[],done:true},{id:'Firmware',deps:['PCB'],done:false},{id:'Demo',deps:['Firmware'],done:false}])
  const slot = findCommonSlot([[[540,600]],[[570,630]]], 540, 720, 40)
  const week = weekRotation(new Date(2027, 0, 4), new Date())
  const merged = totalMergedMinutes([[60,120],[90,150],[200,260]])

  return <div className="lec-studio" data-studio="semester">
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Example week {week} · Attendance &amp; Grade Simulator</h3>
        <div className="lec-bar">
          <label className="lec-note">Attended <input type="number" value={attended} onChange={e => setAttended(Math.max(0, Number(e.target.value)))} style={{width:52}}/></label>
          <label className="lec-note">Total <input type="number" value={total} onChange={e => setTotal(Math.max(0, Number(e.target.value)))} style={{width:52}}/></label>
          <label className="lec-note">Target% <input type="number" value={target} onChange={e => setTarget(Number(e.target.value))} style={{width:56}}/></label>
        </div>
        {!valid ? <p role="alert">Enter whole class counts, attended ≤ total, a positive total and a target from 0 to 100%.</p> :
        <p className="lec-note">{att.currentPct}% · {att.impossible ? 'Impossible' : `Need ${att.needed} more attended class(es).`}</p>}
        <label className="lec-note">Hypothetical Exam Score: {examScore} <input type="range" min={0} max={100} value={examScore} onChange={e => setExamScore(Number(e.target.value))}/></label>
        <p className="lec-note">Assuming 88% coursework at 30% weight · Projected average: {grade.weightedAvg}%</p>
      </div>
      <div className="lec-card">
        <h3>Syllabus deadlines</h3>
        <textarea rows={2} style={{width:'100%', background:'#071327', color:'#eaf4ff'}} value={syllabus} onChange={e => setSyllabus(e.target.value)}/>
        <p className="lec-note">{deadlines.map(d => `${d.title}=${d.rawDate}${d.ambiguous?' (AMBIGUOUS DD/MM)':''}`).join(' · ')}</p>
        <p className="lec-note">Example only · Blocked tasks: {deps.blocked.join(', ')} (cycle={String(deps.hasCycle)})</p>
        <p className="lec-note">Example only · Common 40m slot: {slot ? `${Math.floor(slot[0]/60)}:${String(slot[0]%60).padStart(2,'0')}–${Math.floor(slot[1]/60)}:${String(slot[1]%60).padStart(2,'0')}` : 'none'}</p>
        <p className="lec-note">Example only · Merged planned time: {merged} min</p>
      </div>
    </div>
  </div>
}
