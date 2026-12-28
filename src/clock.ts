// The Windows clock, including its local time zone, is authoritative.
export function clockReply(words:string, now=new Date()) {
  const question=words.replace(/^(?:(?:could|can|would) you )?(?:please )?(?:tell me |give me )?(?:please )?/,'')
    .replace(/(?: right now| please| now)+$/,'')
    .replace(/^(?:what s|whats) /,'what is ')
    .replace(/\bto day\b/g,'today')
    .replace(/\b(today|tomorrow|yesterday) (?:is|s) (date|day|time)\b/g,'$1 $2')
    .replace(/\b(today|tomorrow|yesterday) ?s\b/g,'$1')
    .replace(/\b(?:weekday|day of (?:the )?week)\b/g,'day')
    .replace(/^what was /,'what is ')
    .replace(/^what will the (date|day|month|year) be /,'$1 ')
    .replace(/^what will (tomorrow|yesterday|next month|next year) be /,'$1 ')
    .replace(/^(?:what is |what |show me )?(?:the |our )?(?:current )?(?:local )?/,'')
    .replace(/^(?:for|about) /,'')
  const time=new Intl.DateTimeFormat('en-US',{timeStyle:'short'}).format(now)
  const date=(day:Date)=>new Intl.DateTimeFormat('en-US',{dateStyle:'full'}).format(day)
  const month=(day:Date)=>day.toLocaleString('en-US',{month:'long'})
  if (/^(?:time|time is it|time is it now|time (?:is it )?here)$/.test(question)) return 'It is '+time+'.'
  if (/^(?:date and time|time and date|today date and time)(?: today)?$/.test(question)) return 'Today is '+date(now)+'. It is '+time+'.'
  if (/^(?:day|date)(?: is (?:it|today)| today| is it today| do we have today)?$|^today(?: date| day)?(?: today)?$/.test(question))
    return 'Today is '+date(now)+'.'
  if (/^(?:this )?(?:month|year)(?: is it| are we in)?$/.test(question))
    return 'It is '+(question.includes('year')?now.getFullYear():month(now))+'.'
  if (/^(?:this )?month and year(?: is it| are we in)?$/.test(question))
    return 'It is '+month(now)+' '+now.getFullYear()+'.'
  if (/^(?:next|last) month$/.test(question)) {
    const next=question.startsWith('next')
    const other=new Date(now.getFullYear(),now.getMonth()+(next?1:-1),1,12,0,0)
    return (next?'Next month is ':'Last month was ')+month(other)+' '+other.getFullYear()+'.'
  }
  if (/^(?:next|last) year$/.test(question)) {
    const next=question.startsWith('next')
    return (next?'Next year is ':'Last year was ')+(now.getFullYear()+(next?1:-1))+'.'
  }
  if (/^(?:(?:day|date) (?:was |is |will it be )?(?:the )?)?(?:the )?(?:day after tomorrow|day before yesterday)$/.test(question)) {
    const future=question.includes('tomorrow')
    const other=new Date(now)
    other.setDate(now.getDate()+(future?2:-2))
    return (future?'The day after tomorrow is ':'The day before yesterday was ')+date(other)+'.'
  }
  if (/^(?:(?:day|date) (?:was |is |will it be |for )?)?(?:tomorrow|yesterday)(?: date| day)?$/.test(question)){
    const future=question.includes('tomorrow')
    const other=new Date(now)
    other.setDate(now.getDate()+(future?1:-1))
    return (future?'Tomorrow is ':'Yesterday was ')+date(other)+'.'
  }
  return null
}
