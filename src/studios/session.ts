export type Attendance = {attended:number; total:number; target:number}
export type Circuit = {rVal:number; cValUf:number}
export type DashboardData = {attendance?: Attendance; circuit?:Circuit}

export function validAttendance(a:Attendance){
  return Number.isSafeInteger(a.attended) && Number.isSafeInteger(a.total) &&
    a.attended>=0 && a.total>0 && a.attended<=a.total && a.target>=0 && a.target<=100
}

// Dates are local calendar days. Convert both dates to UTC day indices to
// avoid daylight saving offsets without moving the user's selected day.
export function daysTo(date:string, now: Date) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null
  const day=Date.parse(date+'T00:00:00Z')
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date)return null
  return (day-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000
}

export function readBuild(log:string) {
  const rows=log.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
  for(let i=rows.length-1;i>=0;i--){
    if(/^(?:build|run) (?:started|starting)\b/i.test(rows[i]))break
    const m=/^(?:process (?:finished with |exited with )?)?exit(?:ed)?(?: code)?[:= ]+(-?\d+)\.?$/i.exec(rows[i])
    if(m)return Number(m[1])
  }
  return null
}
