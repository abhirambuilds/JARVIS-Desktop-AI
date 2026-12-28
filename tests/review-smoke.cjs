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
  await type('Draft an email')
  await type('student@example.org')
  await type('Circuits')
  await type('Lab report')
  await until(card)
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
