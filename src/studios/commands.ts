// Restrict interception to commands consumed by a visible studio. Never match
// a keyword embedded inside a draft, negation or unrelated desktop request.
export function studioRequest(tab:string, text:string):string|null {
  const value = text.trim().replace(/^please\s+/i,'').replace(/[.,!?]+$/,'').trim()
  if(!value || /\b(?:don't|do not|never|cancel|instead|not now)\b/i.test(value))return null
  switch(tab){
    case 'lectures':
      if(/^search lecture(?:s)?(?: for)? (.+)$/i.test(value))return value.replace(/^search lectures?(?: for)? /i,'search lecture for ')
      if(/^mark (?:a )?doubt$/i.test(value))return 'mark this as a doubt'
      if(/^export lecture notebook$/i.test(value))return 'export notebook'
      if(/^pause to explain\b/i.test(value))return value.replace(/^pause to/i,'pause and')
      if(/^(?:where did (?:the )?(?:professor|lecturer) (?:explain|say|mention) .+|mark this as (?:a )?doubt(?: and keep playing)?|pause and explain(?: .*)?|generate chapters|break .+ into (?:topics|chapters)|(?:show )?bilingual (?:captions|subtitles)|(?:enable )?smart (?:playback )?speed|skip long silences.*|normal speed|(?:show )?(?:questions from the audience|student questions|speaker lanes)|export notebook|make a handout(?: from this lecture)?)$/i.test(value))return value
      break
    case 'research':
      if(/^(?:inspect|check) citations?$/i.test(value))return 'citation inspector'
      if(/^(?:(?:use|switch to|format(?: these references)? in) (?:the )?)?(?:apa|ieee)(?: style)?$/i.test(value) ||
         /^(?:export (?:defense|evidence) pack|(?:show|find|check) (?:research )?(?:gaps|disagreements)|citation inspector)$/i.test(value))return value
      break
    case 'englab':
      if(/^cutoff(?: frequency)?$/i.test(value))return 'bode'
      if(/^(?:connect (?:a )?[\d.]+ .+ resistors? in (?:series|parallel)|double the capacitor(?: and show me what changes)?|(?:show |plot |read )?(?:the )?(?:bode(?: diagram)?|alias(?: frequency)?|oscilloscope|damping|overshoot|slope))$/i.test(value))return value
      break
    case 'proactive':
      if(/^(?:(?:make|show|build|create)(?: me)? (?:a |my |the )?)?(?:custom )?(?:dashboard|widgets?|layout)\b/i.test(value) &&
        /\b(?:next lab|build|exam|countdown|circuit|attendance|inbox)\b/i.test(value))return value
  }
  return null
}
