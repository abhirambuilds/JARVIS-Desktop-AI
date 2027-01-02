import {personalCommand,type PersonalAction} from './personal-tools.ts'
export const skills = [
  ['show','Open Mission Control',/^(?:open |show |launch )?mission control$/],
  ['close','Close Mission Control',/^(?:close|hide|dismiss) mission control$/],
  ['health','System vitals',/^(?:check |show |read |what is (?:my |the )?)?(?:system vitals|battery level|battery status|cpu usage|memory usage|system health)$/],
  ['study','Start a study session',/^(?:start|begin) (?:a )?(?:study|focus) session$/],
  ['break','Start a short break',/^(?:start|take) (?:a )?(?:short )?break$/],
  ['pause','Pause timer',/^pause (?:the |my )?(?:focus )?timer$/],
  ['resume','Resume timer',/^resume (?:the |my )?(?:focus )?timer$/],
  ['cancel','Cancel timer',/^(?:stop|cancel|clear) (?:the |my )?(?:focus )?timer$/],
  ['remaining','How much time is left',/^(?:how much time (?:is )?left|timer status|time remaining)$/],
  ['next','Complete next task',/^(?:complete (?:the )?next task|mark (?:the )?(?:next )?task (?:done|complete))$/],
  ['stats','Response times',/^(?:show |check )?(?:response times|voice latency)$/],
] as const
export type Mission = {kind:typeof skills[number][0]} | {kind:'timer';ms:number} | {kind:'add';title:string} | {kind:'personal';action:PersonalAction}

export function missionCommand(raw:string):Mission|null {
  const text=raw.trim().replace(/[.!?]+$/,'').replace(/^please\s+/i,'').replace(/\s+/g,' ')
  for(const [kind,,pattern] of skills)if(pattern.test(text.toLowerCase()))return {kind}
  const action=personalCommand(text)
  if(action)return {kind:'personal',action}
  const task=/^add (?:a )?(?:focus )?task (.+)$/i.exec(text)
  if(task&&task[1].length<=120)return {kind:'add',title:task[1]}
  const timer=/^(?:set|start) (?:a |the )?(?:focus )?(?:timer (?:for )?)?(\d+|one|two|three|four|five|ten|fifteen|twenty five|thirty|forty five|sixty)[ -](seconds?|minutes?|hours?)(?: (?:focus )?timer)?$/i.exec(text)
  if(!timer)return null
  const numbers:Record<string,number>={one:1,two:2,three:3,four:4,five:5,ten:10,fifteen:15,'twenty five':25,thirty:30,'forty five':45,sixty:60}
  const ms=(Number(timer[1])||numbers[timer[1].toLowerCase()])*({s:1000,m:60000,h:3600000} as Record<string,number>)[timer[2][0].toLowerCase()]
  return ms>0&&ms<=86400000?{kind:'timer',ms}:null
}

export function duration(ms:number){
  const s=Math.ceil(Math.max(0,ms)/1000)
  return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export function spokenTime(ms:number){
  const s=Math.ceil(Math.max(0,ms)/1000),m=Math.floor(s/60)
  return [m?m+(m===1?' minute':' minutes'):'',s%60?s%60+(s%60===1?' second':' seconds'):''].filter(Boolean).join(' ')||'zero seconds'
}
export class FocusClock {
  end=0
  held=0
  total=0
  left(now:number){return this.end?Math.max(0,this.end-now):this.held}
  run(action:Mission,now:number){
    const remaining=this.left(now)
    if(action.kind==='cancel'){this.end=this.held=this.total=0;return 'Timer cleared.'}
    if(action.kind==='remaining')return remaining?spokenTime(remaining)+' remaining.':'No active timer.'
    if(action.kind==='pause'){
      if(!this.end||!remaining)return 'No running timer.'
      this.held=remaining;this.end=0
      return 'Timer paused.'
    }
    if(action.kind==='resume'){
      if(!this.held)return 'No paused timer.'
      this.end=now+this.held;this.held=0
      return 'Timer resumed.'
    }
    if(remaining)return 'Cancel the current timer first.'
    const ms=action.kind==='timer'?action.ms:action.kind==='study'?1500000:action.kind==='break'?300000:0
    if(!ms)return ''
    this.held=0;this.end=now+ms;this.total=ms
    return spokenTime(ms)+' started.'
  }
  expire(now:number){
    if(!this.end||now<this.end)return false
    this.end=0
    return true
  }
}
export function percentile(values:number[],q:number){
  if(!values.length)return '—'
  const sorted=[...values].sort((a,b)=>a-b)
  const mid=Math.floor(sorted.length/2)
  const v=q===.5&&sorted.length%2===0?(sorted[mid-1]+sorted[mid])/2:sorted[Math.max(0,Math.min(sorted.length-1,Math.ceil(q*sorted.length)-1))]
  return (v/1000).toFixed(2)+' s'
}
