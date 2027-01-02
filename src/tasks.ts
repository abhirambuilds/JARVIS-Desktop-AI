export type Handoff = {
  service:'ChatGPT'|'Claude'|'Gmail'|'WhatsApp'
  content:string
  recipient?:string
  subject?:string
}

type Field = 'recipient'|'subject'|'message'|'prompt'
type Turn = {message:string; task?:Handoff; review?:Handoff}

const assistant = /^(?:ask|tell|send (?:a )?prompt to) (chat ?g ?p ?t|claude)(?: to)?\b[ ,:.-]*(.*)$/is
const CORRECTION_WITH_VALUE = /^(?:(?:sorry|no|actually)[, ]+)?(?:change|update|replace) (?:the )?(recipient|subject|message|body|prompt) (?:to|with)\s+(.+)$/i
const CORRECTION_BARE = /^(?:(?:sorry|no|actually)[, ]+)?(?:change|update|replace) (?:the )?(recipient|subject|message|body|prompt)(?:\s+(?:to|with))?\s*$/i
const REPLACE_IT_WITH = /^replace (?:it|that) with\s+(.+)$/i
const CONFIRM_RE = /^(?:(?:uh|um|okay|ok|well) )?(?:yes(?: (?:please(?: confirm)?|confirmed?|confirm(?: it)?|go ahead|do it|proceed))?|yeah(?: confirm(?: it)?)?|yep(?: confirm(?: it)?)?|sure(?: confirm(?: it)?)?|ok(?:ay)? confirm(?: it)?|confirm(?: yes| it|ed)?|go ahead|proceed|do it|approved?)$/
const CANCEL_RE = /^(?:cancel(?: it)?|never ?mind|discard|no|stop|don'?t do it|do not do it|abort|forget it)$/
const CONTEXT_SWITCH_RE = /^(open|close|switch|launch|search|show|minimize|maximize|restore)\b/i

function parseEmail(raw:string):string|undefined {
  let s = raw.toLowerCase().trim()
  s = s.replace(/^(?:(?:send (?:it )?to|recipient(?: is)?|email(?: address)?(?: is)?|address(?: is)?|to)[: ,-]+)+/i, '')
  s = s.replace(/[.!?]+$/g, '')
    .replace(/\bg\s+mail\b/g, 'gmail')
    .replace(/\bhot\s+mail\b/g, 'hotmail')
    .replace(/\bout\s+look\b/g, 'outlook')
    .replace(/\byah\s+oo\b/g, 'yahoo')
    .replace(/\s*\bat\s+the\s+rate(?:\s+of)?\s*/g, '@')
    .replace(/\s*\bat\s+sign\s*/g, '@')
    .replace(/\s+at\s+/g, '@')
    .replace(/\s*\bdot\s+co\s+dot\s+in\b/g, '.co.in')
    .replace(/\s*\bdot\s+com\b/g, '.com')
    .replace(/\s*\bdot\s+in\b/g, '.in')
    .replace(/\s*\bdot\s+edu\b/g, '.edu')
    .replace(/\s*\bdot\s+org\b/g, '.org')
    .replace(/\s*\bdot\s+net\b/g, '.net')
    .replace(/\s*\bdot\s+/g, '.')
    .replace(/\s*\bunderscore\b\s*/g, '_')
    .replace(/\s*\b(?:dash|hyphen)\b\s*/g, '-')
    .replace(/\s*\bplus\b\s*/g, '+')
    .replace(/\s*@\s*/g, '@')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s+/g, '')
  // Guard against common missing-dot speech recognition like "gmailcom" / "gmailin".
  s = s.replace(/@(gmail|yahoo|outlook|hotmail)(com|in|org|net)$/, '@$1.$2')
  return /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? s : undefined
}

function parsePhone(raw:string):string|undefined {
  const number=raw.replace(/[\s+().-]/g,'')
  return /^[1-9]\d{7,14}$/.test(number)?number:undefined
}

function normalizeField(raw:string):Field {
  const lower=raw.toLowerCase()
  if(lower==='recipient')return 'recipient'
  if(lower==='subject')return 'subject'
  if(lower==='prompt')return 'prompt'
  return 'message'
}

export class TaskFlow {
  private draft?:Handoff
  private expires=0
  private previous=''
  private preview=false
  private pendingField?:Field
  private reviewValid=false

  reset(){
    this.draft=undefined
    this.previous=''
    this.expires=0
    this.pendingField=undefined
    this.reviewValid=false
  }

  collectingDraft(){
    return !!this.draft && Date.now()<=this.expires
  }

  editorActive(){
    return !this.draft && this.previous.toLowerCase()==='notepad' && Date.now()<=this.expires
  }

  opened(target:string){
    this.previous=target
    this.expires=Date.now()+60000
  }

  private followUpPrompt(draft:Handoff,field:Field):string {
    if(field==='recipient'){
      if(draft.service==='Gmail')return 'What email address should I use?'
      if(draft.service==='WhatsApp')return 'What phone number, including country code?'
      return 'This draft does not have a recipient field. Say cancel or change the prompt.'
    }
    if(field==='subject'){
      if(draft.service==='Gmail')return 'What is the subject?'
      return 'This draft does not have a subject field. Say cancel or change the message.'
    }
    return draft.recipient?'What should the message say?':'What should I ask?'
  }

  private applyField(draft:Handoff,field:Field,value:string):string|undefined {
    const cleaned=value.trim()
    if(field==='recipient'){
      if(draft.service==='Gmail'){
        const address=parseEmail(cleaned)
        if(!address){
          this.pendingField='recipient'
          this.reviewValid=false
          return 'Please repeat the full email address.'
        }
        draft.recipient=address
        return
      }
      if(draft.service==='WhatsApp'){
        const number=parsePhone(cleaned)
        if(!number){
          this.pendingField='recipient'
          this.reviewValid=false
          return 'Give the phone number with its country code.'
        }
        draft.recipient=number
        return
      }
      this.pendingField=undefined
      this.reviewValid=false
      return 'This draft does not have a recipient field. Say cancel or change the prompt.'
    }
    if(field==='subject'){
      if(draft.service!=='Gmail'){
        this.pendingField=undefined
        this.reviewValid=false
        return 'This draft does not have a subject field. Say cancel or change the message.'
      }
      if(!cleaned){
        this.pendingField='subject'
        this.reviewValid=false
        return 'What is the subject?'
      }
      draft.subject=cleaned
      return
    }
    if(!cleaned){
      this.pendingField=field
      this.reviewValid=false
      return draft.recipient?'What should the message say?':'What should I ask?'
    }
    draft.content=cleaned
    return
  }

  private finish(draft:Handoff,preview:boolean):Turn {
    this.expires=Date.now()+60000
    if(draft.service==='Gmail' && !draft.recipient){
      this.reviewValid=false
      return {message:'What email address should I use?'}
    }
    if(draft.service==='WhatsApp' && !draft.recipient){
      this.reviewValid=false
      return {message:'What phone number, including country code?'}
    }
    if(draft.service==='Gmail' && !draft.subject){
      this.reviewValid=false
      return {message:'What is the subject?'}
    }
    if(!draft.content){
      this.reviewValid=false
      return {message:draft.recipient?'What should the message say?':'What should I ask?'}
    }
    const summary=[draft.service,draft.recipient,draft.subject,draft.content].filter(Boolean).join(' · ')
    if(preview){
      this.reset()
      return {message:'Preview only. '+summary}
    }
    this.pendingField=undefined
    this.reviewValid=true
    const verb=draft.recipient?'Open this draft':'Copy this prompt to your clipboard and open the site for manual paste'
    return {review:{...draft},message:summary+'. '+verb+'? Say yes, confirm or cancel.'}
  }

  turn(input:string,preview:boolean):Turn|undefined {
    if(Date.now()>this.expires || this.preview!==preview)this.reset()
    this.preview=preview
    const text=input.trim()
    const key=text.toLowerCase().replace(/[.,!?]/g,'').replace(/\s+/g,' ')
    if(CANCEL_RE.test(key)){
      this.reset()
      return {message:'Cancelled.'}
    }
    if(CONFIRM_RE.test(key)){
      if(this.draft && this.pendingField){
        this.expires=Date.now()+60000
        return {message:'Previous confirmation cleared. '+this.followUpPrompt(this.draft,this.pendingField)}
      }
      if(!this.reviewValid || !this.draft?.content || preview){
        this.reset()
        return {message:'Nothing is waiting for confirmation.'}
      }
      const task=this.draft
      this.reset()
      return {message:'Opening '+task.service+'.',task}
    }
    const ask=assistant.exec(text)
    const dictate=/^(?:type(?: this)?(?: prompt)?|say this|send this prompt)\b[ ,:.-]*(.*)$/is.exec(text)
    // Ordinary typing belongs to the focused editor. Only an explicit prompt
    // or an active AI destination should start an AI handoff.
    if (dictate && !ask && !this.draft && /^type\b/i.test(text)
      && !/^type(?: this)? prompt\b/i.test(text)
      && (!['Claude','ChatGPT','ChatGPT web'].includes(this.previous) || /\b(?:in|into|on) notepad\b/i.test(text))) return
    if(ask || (dictate && !this.draft)){
      const target=ask ? (/claude/i.test(ask[1])?'Claude':'ChatGPT') : this.previous
      if(!['Claude','ChatGPT','ChatGPT web'].includes(target)){
        this.reset()
        return {message:'Say “Ask ChatGPT” or “Ask Claude” followed by your prompt.'}
      }
      this.pendingField=undefined
      this.reviewValid=false
      this.draft={service:target==='Claude'?'Claude':'ChatGPT',content:ask?.[2]??dictate?.[1]??''}
    } else if(/^(?:(?:draft|write|compose|send|start|create|make)(?: an?| the)?(?: new| fresh| quick)?|(?:new|fresh)) (?:email|e mail|mail|gmail)(?: to .+)?$/.test(key)){
      this.pendingField=undefined
      this.reviewValid=false
      const inline=text.match(/\b(?:email|e mail|mail|gmail)\s+to\s+(.+)$/i)
      this.draft={service:'Gmail',content:'',...(inline?{recipient:parseEmail(inline[1])}:{})}
    } else if(/^(?:(?:draft|write|compose|send|start|create|make)(?: a| the)?(?: new| fresh| quick)?|(?:new|fresh)) (?:whats ?app message|message on whats ?app)(?: to .+)?$/.test(key)){
      this.pendingField=undefined
      this.reviewValid=false
      const inlineWa=text.match(/\b(?:whats ?app message|message on whats ?app)\s+to\s+(.+)$/i)
      const phone=inlineWa?parsePhone(inlineWa[1]):undefined
      this.draft={service:'WhatsApp',content:'',...(phone?{recipient:phone}:{})}
    } else if(this.draft){
      const draft=this.draft
      if(CONTEXT_SWITCH_RE.test(text)){
        this.reset()
        return
      }
      const bare=CORRECTION_BARE.exec(key)
      const correction=CORRECTION_WITH_VALUE.exec(text)
      const alt=REPLACE_IT_WITH.exec(text)

      if(bare && draft.content){
        const field=normalizeField(bare[1])
        this.reviewValid=false
        this.expires=Date.now()+60000
        if((field==='recipient' && draft.service!=='Gmail' && draft.service!=='WhatsApp')
          || (field==='subject' && draft.service!=='Gmail')){
          this.pendingField=undefined
          return {message:this.followUpPrompt(draft,field)}
        }
        this.pendingField=field
        return {message:this.followUpPrompt(draft,field)}
      }

      if(correction || alt){
        const field=correction?normalizeField(correction[1]):'message'
        const value=(correction?correction[2]:alt![1]).trim()
        const err=this.applyField(draft,field,value)
        this.expires=Date.now()+60000
        if(err)return {message:err}
        this.pendingField=undefined
        return this.finish(draft,preview)
      }

      if(this.pendingField){
        const err=this.applyField(draft,this.pendingField,text)
        this.expires=Date.now()+60000
        if(err)return {message:err}
        this.pendingField=undefined
        return this.finish(draft,preview)
      }

      if(draft.content){
        this.reset()
        return {message:'Request cancelled. Start a new draft when ready.'}
      }

      if(draft.service==='Gmail' && !draft.recipient){
        const address=parseEmail(text)
        if(!address)return {message:'Please repeat the full email address.'}
        draft.recipient=address
      }else if(draft.service==='WhatsApp' && !draft.recipient){
        const number=parsePhone(text)
        if(!number)return {message:'Give the phone number with its country code.'}
        draft.recipient=number
      }else if(draft.service==='Gmail' && !draft.subject){
        draft.subject=text.replace(/^(?:the )?subject(?: is|:)\s*/i,'').trim()
      }else draft.content=text.replace(/^(?:the )?(?:body|message)(?: is|:)\s*/i,'').trim()
    }else return

    return this.finish(this.draft,preview)
  }
}
