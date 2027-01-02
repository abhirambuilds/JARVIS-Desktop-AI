const assert=require('node:assert/strict')
const wait=ms=>new Promise(done=>setTimeout(done,ms))
module.exports=async function missionSmoke(win,app,root){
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

  const send=async text=>{
    await ui("window.sayForJarvis("+JSON.stringify(text)+")")
  }
  const type=async text=>{
    await ui("(()=>{const input=document.querySelector('#desktop-command');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"+JSON.stringify(text)+");input.dispatchEvent(new Event('input',{bubbles:true}));input.form.requestSubmit()})()")
    await wait(200)
  }
  win.webContents.setAudioMuted(true)

  const shot=async name=>{
    await wait(500)
    const image=await win.webContents.capturePage()
    await require('node:fs/promises').writeFile(require('node:path').join(root,'tmp',name+'.png'),image.resize({width:980}).toPNG())
  }
  try{
    await type('Convert 72 km/h to m/s')
    await until("document.body.innerText.includes('20 meters per second')")
    await type('Start a study session')
    await until("document.querySelectorAll('.mc-list div').length===3 && document.querySelector('.mc-metrics b')?.innerText.includes('%')")
    await type('Pause timer')
    await until("document.querySelector('.mc-clock label').innerText.toLowerCase().includes('paused')")
    await type('Complete next task')
    await until("document.querySelector('.mc-list [aria-pressed=true]')")
    await shot('mission')
    await type('Resume timer')
    await type('Cancel timer')
    await type('Start stopwatch')
    await until("document.querySelector('.mc-personal')?.innerText.includes('Pause watch')")
    await type('Lap')
    await until("document.querySelector('.mc-personal')?.innerText.includes('L1')")
    await type('Reset stopwatch')
    await type('Remind me to revise circuits in 2 seconds')
    await until("document.querySelector('.mc-personal')?.innerText.includes('revise circuits')")
    await until("document.querySelector('.mc-personal')?.innerText.includes('Due')")
    await type('Dismiss reminder')
    await until("!document.querySelector('.mc-personal')?.innerText.includes('revise circuits')")
    await type('Close mission control')
    await until("!document.querySelector('.mc')")
    await type('Capsule mode')
    await until("document.querySelector('.cap-form') && innerWidth<=580")
    await ui("document.querySelector('[title^=\"Toggle details\"]').click()")
    await until("document.querySelector('.cap-tabs') && innerHeight>=300")
    await shot('capsule')
    await ui("document.querySelector('[title^=\"Return to full\"]').click()")
    await until("innerWidth>580 && document.querySelector('#desktop-command')")
    console.log('Study plan, countdown, voice tasks, telemetry and capsule restore passed')
    win.fixtureImage=await ui("(()=>{const c=document.createElement('canvas');c.width=700;c.height=360;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,700,360);ctx.font='bold 50px Arial';ctx.fillStyle='#111';ctx.fillText('Settings',120,180);return c.toDataURL()})()")
    await type('Highlight Settings')
    await until("document.querySelector('.annot-ring')")
    await shot('highlight')
    await type('Clear highlights')
    await until("!document.querySelector('.annot-mask')")
    await ui("document.querySelector('.voice-primary').click()")
    await until("document.querySelector('.voice-status')?.innerText.includes('Standby')")
    await send('Jarvis, wake up.')
    await until("document.querySelector('.reveal.listening')")
    await send('Activate Halo Desk.')
    await until("document.querySelector('.halo')")
    await send('Activate cam.')
    await until("document.querySelector('.halo')?.dataset.camera==='Live'")
    const errors=[]
    for(const [name,key] of [['Radial menu','menu'],['Air canvas','ink'],['Air keyboard','keys'],['Air calculator','calc'],['Physics sandbox','physics'],['Air synth','synth'],['Media gestures','media'],['Air mouse','mouse'],['Presentation mode','slides'],['Gesture macros','macros'],['Window gestures','windows'],['Model gestures','model'],['Desk gestures','desk']]){
      await ui("window.lastFixture='' ")
      await send(name+'.')
      try{
        await until("document.querySelector('.air-interface')?.dataset.tool==="+JSON.stringify(key),18000)
        console.log(name, 'passed')
      }catch{
        const issue=name+' heard as '+await ui('window.lastFixture')
        console.log(issue)
        errors.push(issue)
      }
      if(['menu','ink','model','keys'].includes(key))await shot('air-'+key)
      await wait(880)
    }
    await send('Camera off.')
    await until("document.querySelector('.halo')?.dataset.camera==='Off'")
    assert.deepEqual(errors,[])
    console.log('Screen label and voice switching across camera tools passed')
    app.quit()
  }catch(error){await shot('mission-error');throw error}
}
