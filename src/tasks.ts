export type Handoff = {
  service:'ChatGPT'|'Claude'|'Gmail'|'WhatsApp'
  content:string
  recipient?:string
  subject?:string
}

type Turn = {message:string; task?:Handoff; review?:Handoff}
const assistant = /^(?:ask|tell|send (?:a )?prompt to) (chat ?g ?p ?t|claude)(?: to)?\b[ ,:.-]*(.*)$/i

export class TaskFlow {
  private draft?:Handoff
  private expires=0
  private previous=''
  private preview=false

  reset(){
    this.draft=undefined
    this.previous=''
    this.expires=0
  }

  opened(target:string){
    this.previous=target
    this.expires=Date.now()+60000
  }

  turn(input:string,preview:boolean):Turn|undefined {
    if(Date.now()>this.expires || this.preview!==preview)this.reset()
    this.preview=preview
    const text=input.trim()
    const key=text.toLowerCase().replace(/[.,!?]/g,'').replace(/\s+/g,' ')
    if(/^(?:cancel(?: it)?|never ?mind|discard|no|stop|don'?t do it|do not do it|abort|forget it)$/.test(key)){
      this.reset()
      return {message:'Cancelled.'}
    }
    if(/^(?:yes(?: (?:confirm|please|go ahead|do it|proceed))?|confirm(?: it)?|go ahead|proceed|do it|approved?)$/.test(key)){
      const task=this.draft
      this.reset()
      if(!task?.content || preview)return {message:'Nothing is waiting for confirmation.'}
      return {message:'Opening '+task.service+'.',task}
    }
    const ask=assistant.exec(text)
    const dictate=/^(?:type(?: this)?(?: prompt)?|say this|send this prompt)\b[ ,:.-]*(.*)$/i.exec(text)
    if(ask || dictate){
      const target=ask ? (/claude/i.test(ask[1])?'Claude':'ChatGPT') : this.previous
      if(!['Claude','ChatGPT','ChatGPT web'].includes(target)){
        this.reset()
        return {message:'Say “Ask ChatGPT” or “Ask Claude” followed by your prompt.'}
      }
      this.draft={service:target==='Claude'?'Claude':'ChatGPT',content:ask?.[2]??dictate?.[1]??''}
    } else if(/^(?:draft|write|compose|send)(?: an?| the)? (?:email|e mail|mail|gmail)(?: to .+)?$/.test(key)){
      this.draft={service:'Gmail',content:''}
    } else if(/^(?:draft|write|compose|send)(?: a)? (?:whats ?app message|message on whats ?app)(?: to .+)?$/.test(key)){
      this.draft={service:'WhatsApp',content:''}
    } else if(this.draft){
      const draft=this.draft
      if(/^(open|close|switch|launch|search|show|minimize|maximize|restore)\b/i.test(text)){
        this.reset()
        return
      }
      if(draft.content){
        const correction=/^(?:(?:sorry|no|actually)[, ]+)?(?:change|update|replace) (?:the )?(recipient|subject|message|body|prompt) (?:to|with)\s+(.+)$/i.exec(text)
        const alt=/^replace (?:it|that) with\s+(.+)$/i.exec(text)
        if(!correction && !alt){
          this.reset()
          return {message:'Request cancelled. Start a new draft when ready.'}
        }
        const field=correction ? correction[1].toLowerCase() : 'message'
        const value=(correction ? correction[2] : alt![1]).trim()
        if(field==='recipient'){
          if(draft.service==='Gmail'){
            const address=value.toLowerCase().replace(/[.!?]$/,'').replace(/\s+at\s+/,'@').replace(/\s+dot\s+/g,'.').replace(/\s/g,'')
            if(!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(address))return {message:'Please repeat the full email address.'}
            draft.recipient=address
          } else if(draft.service==='WhatsApp'){
            const number=value.replace(/[\s+().-]/g,'')
            if(!/^[1-9]\d{7,14}$/.test(number))return {message:'Give the phone number with its country code.'}
            draft.recipient=number
          } else return {message:'This draft does not have a recipient field.'}
        } else if(field==='subject'){
          if(draft.service!=='Gmail')return {message:'This draft does not have a subject field.'}
          draft.subject=value
        } else {
          draft.content=value
        }
      }else if(draft.service==='Gmail' && !draft.recipient){
        const address=text.toLowerCase().replace(/[.!?]$/,'').replace(/\s+at\s+/,'@').replace(/\s+dot\s+/g,'.').replace(/\s/g,'')
        if(!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(address))return {message:'Please repeat the full email address.'}
        draft.recipient=address
      }else if(draft.service==='WhatsApp' && !draft.recipient){
        const number=text.replace(/[\s+().-]/g,'')
        if(!/^[1-9]\d{7,14}$/.test(number))return {message:'Give the phone number with its country code.'}
        draft.recipient=number
      }else if(draft.service==='Gmail' && !draft.subject){
        draft.subject=text
      }else draft.content=text
    }else return

    const draft=this.draft
    this.expires=Date.now()+60000
    if(draft.service==='Gmail' && !draft.recipient)return {message:'What email address should I use?'}
    if(draft.service==='WhatsApp' && !draft.recipient)return {message:'What phone number, including country code?'}
    if(draft.service==='Gmail' && !draft.subject)return {message:'What is the subject?'}
    if(!draft.content)return {message:draft.recipient?'What should the message say?':'What should I ask?'}
    const summary=[draft.service,draft.recipient,draft.subject,draft.content].filter(Boolean).join(' · ')
    if(preview){
      this.reset()
      return {message:'Preview only. '+summary}
    }
    const verb=draft.recipient?'Open this draft':'Share this prompt'
    return {review:{...draft},message:summary+'. '+verb+'? Say yes, confirm or cancel.'}
  }
}
