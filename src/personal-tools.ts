// Session-only utilities. Labels are data, never executable commands.
export type PersonalAction =
  | {kind:'remind'; ms:number; title:string}
  | {kind:'reminders'|'cancelReminder'|'dismissReminder'; index?:number}
  | {kind:'stopwatch'; verb:'start'|'pause'|'resume'|'reset'|'lap'|'read'}
  | {kind:'worldClock'; city:string}
  | {kind:'tasksList'|'taskCount'}
  | {kind:'completeTask'|'reopenTask';index:number}

const small=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen']
function number(words:string){
  const s=words.toLowerCase().trim()
  if(/^\d{1,5}$/.test(s))return Number(s)
  if(s==='a'||s==='an')return 1
  if(small.includes(s))return small.indexOf(s)
  const [a,b,extra]=s.split(/[- ]/)
  const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'].indexOf(a)
  if(tens<2||extra||b&&(small.indexOf(b)<1||small.indexOf(b)>9))return 0
  return tens*10+(b?small.indexOf(b):0)
}

export function personalCommand(text:string):PersonalAction|null {
  const q=text.trim().replace(/[.!?]+$/,'').replace(/^please\s+/i,'').replace(/\s+/g,' ')
  const match=/^remind me to (.+) in ([\w-]+(?: \w+)?) (seconds?|minutes?|hours?)$/i.exec(q)
  const before=/^remind me in ([\w-]+(?: \w+)?) (seconds?|minutes?|hours?) to (.+)$/i.exec(q)
  if(match||before){
    const [,label,n,units]=match??['',before![3],before![1],before![2]]
    const ms=number(n)*({s:1000,m:60000,h:3600000} as Record<string,number>)[units[0].toLowerCase()]
    return {kind:'remind',title:label,ms}
  }
  if(/^(?:list|show|read)(?: my)? reminders$/i.test(q))return {kind:'reminders'}
  const cancel=/^(cancel|remove|dismiss) (?:my |the )?reminder(?: (?:number )?(\w+))?$/i.exec(q)
  if(cancel)return {kind:cancel[1].toLowerCase()==='dismiss'?'dismissReminder':'cancelReminder',index:cancel[2]?number(cancel[2]):undefined}
  const watch=/^(start|pause|stop|resume|reset|read|lap|check) (?:the |my |a )?stop ?watch$/i.exec(q)
  if(watch){
    const verb=watch[1].toLowerCase()
    return {kind:'stopwatch',verb:(verb==='stop'?'pause':verb==='check'?'read':verb) as Extract<PersonalAction,{kind:'stopwatch'}>['verb']}
  }
  if(/^lap(?: time)?$/i.test(q))return {kind:'stopwatch',verb:'lap'}
  if(/^stop ?watch(?: status| time)?$/i.test(q))return {kind:'stopwatch',verb:'read'}
  const place=/^(?:what time is it|what(?:'s| is) the time|time) in ([a-z ]+)$/i.exec(q)
  if(place&&Object.hasOwn(zones,place[1].toLowerCase()))return {kind:'worldClock',city:place[1].toLowerCase()}
  if(/^(?:list|read)(?: my)? (?:pending )?tasks$/i.test(q))return {kind:'tasksList'}
  if(/^how many tasks (?:are left|remain|are pending)$/i.test(q))return {kind:'taskCount'}
  const task=/^(complete|reopen|finish) task (?:number )?(\w+)$/i.exec(q)
  return task?{kind:task[1].toLowerCase()==='reopen'?'reopenTask':'completeTask',index:number(task[2])}:null
}

const zones:Record<string,string>={
  india:'Asia/Kolkata',hyderabad:'Asia/Kolkata',bangalore:'Asia/Kolkata',delhi:'Asia/Kolkata',
  mumbai:'Asia/Kolkata',kolkata:'Asia/Kolkata',chennai:'Asia/Kolkata',
  'new york':'America/New_York',boston:'America/New_York',chicago:'America/Chicago',
  seattle:'America/Los_Angeles','san francisco':'America/Los_Angeles','los angeles':'America/Los_Angeles',
  london:'Europe/London',paris:'Europe/Paris',berlin:'Europe/Berlin',dubai:'Asia/Dubai',
  singapore:'Asia/Singapore',tokyo:'Asia/Tokyo',sydney:'Australia/Sydney',toronto:'America/Toronto',utc:'UTC'
}
export function worldTime(city:string,now:Date){
  return 'In '+city+', it is '+new Intl.DateTimeFormat('en-US',{timeZone:zones[city],weekday:'long',hour:'numeric',minute:'2-digit'}).format(now)+'.'
}
export function elapsed(ms:number){
  const seconds=Math.floor(ms/1000)
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}

export class PersonalTools {
  reminders:Array<{id:number;title:string;due:number;announced:boolean}>=[]
  laps:number[]=[]
  private seq=0
  private since:number|null=null
  private held=0
  get running(){return this.since!==null}
  time(now:number){return this.held+(this.since===null?0:Math.max(0,now-this.since))}
  due(now:number){return this.reminders.filter(r=>r.due<=now)}
  run(action:PersonalAction,now:number){
    switch(action.kind){
      case 'worldClock':return worldTime(action.city,new Date(now))
      case 'stopwatch':{
        const ms=this.time(now)
        switch(action.verb){
          case 'start':
          case 'resume':
            if(this.running)return 'The stopwatch is already running.'
            this.since=now
            return this.held?'Stopwatch resumed.':'Stopwatch started.'
          case 'pause':
            if(!this.running)return 'The stopwatch is not running.'
            this.held=ms;this.since=null
            return 'Stopwatch paused.'
          case 'reset':
            this.since=null;this.held=0;this.laps=[]
            return 'Stopwatch reset.'
          case 'lap':
            if(!this.running)return 'Start the stopwatch first.'
            if(this.laps.length>=20)return 'Twenty laps recorded. Reset to begin again.'
            this.laps.push(ms)
            return 'Lap '+this.laps.length+' at '+(ms/1000).toFixed(1)+' seconds.'
          case 'read':return 'Elapsed time is '+(ms/1000).toFixed(1)+' seconds.'
        }
        break
      }
      case 'remind':
        if(!Number.isFinite(action.ms)||action.ms<1000||action.ms>86400000||action.title.length>140)
          return 'Use a short reminder between one second and 24 hours.'
        if(this.reminders.length>=12)return 'Remove a reminder first.'
        this.reminders.push({id:++this.seq,title:action.title,due:now+action.ms,announced:false})
        return 'Reminder set.'
      case 'reminders':
        return this.reminders.map(r=>r.id+'. '+r.title+(r.due<=now?' is due.':' in '+Math.ceil((r.due-now)/1000)+' seconds.')).join(' ')||'No reminders.'
      case 'cancelReminder':
      case 'dismissReminder':{
        const list=action.kind==='dismissReminder'?this.due(now):this.reminders
        if(!list.length)return 'No matching reminder.'
        if(action.index===undefined&&list.length!==1)return 'Say the reminder number.'
        const item=action.index===undefined?list[0]:list.find(r=>r.id===action.index)
        if(!item)return 'No matching reminder.'
        this.reminders=this.reminders.filter(r=>r!==item)
        return 'Reminder cancelled.'
      }
    }
    return 'Use the task list in Mission Control.'
  }
}
