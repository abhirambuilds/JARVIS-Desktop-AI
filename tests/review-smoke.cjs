const assert=require('node:assert/strict')
const wait=ms=>new Promise(done=>setTimeout(done,ms))
module.exports=async function reviewSmoke(win,app){
  const ui=expr=>win.webContents.executeJavaScript(expr,true)
  async function until(expr,timeout=23000){
    const limit=Date.now()+timeout
    while(Date.now()<limit){
      if(await ui('Boolean('+expr+')'))return
      await wait(100)
    }
    throw Error(expr+' timed out, transcript '+await ui("window.lastFixture+' '+document.body.innerText.slice(-480)"))
  }
  await until("document.querySelector('.reveal')")
  await require('./voice-input.cjs')(ui)
  win.webContents.send('voice-shortcut')
  await until("document.querySelector('.voice-primary')")
  const card="document.querySelector('.approval-card')"
  const send=async text=>{
    await ui("window.sayForJarvis("+JSON.stringify(text)+")")
  }
  const type=async text=>{
    await ui("(()=>{const input=document.querySelector('#desktop-command');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"+JSON.stringify(text)+");input.dispatchEvent(new Event('input',{bubbles:true}));input.form.requestSubmit()})()")
    await wait(200)
  }
  win.webContents.setAudioMuted(true)
  await ui("document.querySelector('.lang-toggle').click()")
  await until("document.querySelector('[data-probe-state=checked]')")
  for(const [i,lang] of [[1,'te-IN'],[2,'ta-IN'],[0,'en-IN']]){
    await ui("document.querySelectorAll('.lang-preview-cards button')["+i+"].click()")
    await until("document.documentElement.lang==="+JSON.stringify(lang))
  }
  await ui("document.querySelector('.lang-head button').click()")
  await until("!document.querySelector('.lang-mask')")
  console.log('Installed language check and three interface languages passed')
  await type('Full screen')
  await wait(350)
  assert.ok(win.isFullScreen())
  await type('Remove full screen')
  await wait(350)
  assert.ok(!win.isFullScreen())
  await type('Show keyboard commands')
  await until("document.querySelectorAll('.input-guide span').length>=200")
  await type('Hide commands')
  const transcript="document.querySelector('.voice-transcript[role=status]')?.innerText"
  for (const [phrase,pattern] of [
    ['జార్విస్, కాలిక్యులేటర్ తెరువు',/Open Calculator/i],
    ['கால்குலேட்டரைத் திற',/Open Calculator/i],
    ['Open Calculator வேண்டாம்',/No action taken/i],
    ['Open Calculator వద్దు',/No action taken/i],
    ['Now, Open Calculator and Notepad.',/Calculator.*Notepad/s],
    ['Close YouTube, Friday.',/Close YouTube/i],
    ['electrical vehicles on Google',/Google for .electrical vehicles./i],
    ['Search this on YouTube',/YouTube for .electrical vehicles./i],
    ['Open Notepad',/Open Notepad/i],
    ['Minimize it',/Minimize Notepad/i],
    ['Bring it back',/Restore Notepad/i],
    ['Type this in Notepad, Hello there!',/Hello there!/],
    ['Write in Notepad',/What should I type/i],
    ['Open Calculator',/Type .Open Calculator. into/i],
    ['Close it',/Close Notepad/i],
  ]){
    await type(phrase)
    assert.match(await ui(transcript),pattern,phrase)
  }
  console.log('Telugu and Tamil command previews and mixed refusals passed')
  await type('Take a photo of me')
  await until(transcript+"?.includes('Photo saved')")
  await until("document.querySelector('.voice-status').innerText.includes('Microphone off')")
  console.log('Fullscreen, input guide, compound opening, closing, search context, editor and fake camera passed')
  await type('Draft a new email.')
  await type('student@example.org')
  await type('Circuits')
  await type('Lab report')
  await until(card)
  await type('"Yes, confirm"')
  await until("document.body.innerText.includes('did not catch that confirmation')")
  assert(await ui('Boolean('+card+')'))
  assert(!(await ui("document.body.innerText.includes('Simulated handoff')")))
  await type('Read it back')
  assert.equal(await ui(card+"?.innerText.includes('student@example.org')"),true)
  await type('change the recipient to incomplete')
  await until('!'+card)
  await type('yes')
  assert(!(await ui("document.body.innerText.includes('Simulated handoff')")))
  await ui("document.querySelector('.voice-primary').click()")
  await until("document.querySelector('.voice-status')?.innerText.includes('Standby')")
  await send('Jarvis, wake up.')
  const listening="document.querySelector('.reveal.listening') || document.querySelector('.halo.listening') || document.querySelector('.halo-listening')"
  await until(listening)
  await send('Ask Claude to explain circuits.')
  await until(card)
  await until(listening)
  await send('Change the prompt to explain gravity.')
  await until(card+"?.innerText.toLowerCase().includes('gravity')")
  await until(listening)
  await send('Yes, confirm.')
  await until("document.body.innerText.includes('Simulated handoff')")
  await until(listening)
  await send('Yes.')
  await until("document.body.innerText.includes('Nothing is waiting')")
  await until(listening)
  await send('Activate Halo Desk.')
  await until("document.querySelector('.halo')")
  await send('Ask Claude to explain gravity.')
  await until(card)
  await until(listening)
  await send('Cancel.')
  await until('!'+card)
  await until("document.body.innerText.includes('Cancelled')")
  console.log('Draft invalidation, spoken correction, one-shot mock handoff, duplicate rejection and Halo cancellation passed')
  app.quit()
}
