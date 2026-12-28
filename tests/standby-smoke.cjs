const assert=require('node:assert/strict')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
module.exports=async function standbySmoke(win,app){
  const ui=src=>win.webContents.executeJavaScript(src,true)
  const until=async expression=>{
    const end=Date.now()+20000
    do{
      if(await ui(expression))return
      await wait(100)
    }while(Date.now()<end)
    throw Error('Timed out: '+expression)
  }
  win.webContents.setAudioMuted(true)
  if(process.argv.includes('--hands-free')){
    await until("document.querySelector('.reveal.opening audio')?.currentTime>0.05")
    await until("document.querySelector('.voice-status')?.innerText.includes('Listening')")
    assert.equal(win.isVisible(),true)
    assert.equal(win.isMinimized(),false)
    await ui("document.querySelector('.voice-primary').click()")
    await until("document.querySelector('.voice-status')?.innerText.includes('Microphone off')")
    console.log('Visible hands-free cold start passed.')
    app.quit()
    return
  }
  assert.equal(win.isVisible(),false)
  await until("document.querySelector('[data-standby]')?.dataset.standby==='standby'")
  assert.equal(await ui("window.jarvis.standby"),true)
  assert.equal(await ui("document.querySelector('video')===null"),true)
  await ui("window.jarvis.setVisible(true)")
  win.webContents.send('desk-state','mute')
  await until("document.querySelector('.voice-status')?.innerText.includes('Microphone off')")
  assert.equal(win.isVisible(),true)
  console.log('Cold standby, tray creation, reveal and mute passed.')
  app.quit()
}
