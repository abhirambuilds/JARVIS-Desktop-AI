const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const launch=promisify(execFile)
module.exports=async function haloSmoke(win,app,root){
  const ui=src=>win.webContents.executeJavaScript(src,true)
  const shot=async name=>fs.writeFile(path.join(root,'tmp',name+'.png'),(await win.webContents.capturePage()).toPNG())
  const until=async src=>{
    const end=Date.now()+22000
    do{
      if(await ui('Boolean('+src+')'))return
      await wait(80)
    }while(Date.now()<end)
    throw Error('Timed out: '+src+' | '+await ui("window.lastFixture+' '+document.body.innerText.slice(0,800)"))
  }
  const say=async text=>{await ui('window.sayForJarvis('+JSON.stringify(text)+')')}
  try{
    win.webContents.setAudioMuted(true)
    await until("document.querySelector('.reveal')")
    await require('./voice-input.cjs')(ui)
    // Exercise the same second-instance path as Start Hands-Free.cmd.
    await launch(process.execPath, ['.', '--smoke', '--standby'], {
      cwd:root, timeout:10000, windowsHide:true,
    })
    await until("document.querySelector('[data-standby=standby]')")
    assert.equal(win.isVisible(),false)
    await say('Jarvis, wake up.')
    await until("document.querySelector('.voice-status')?.innerText.includes('Listening')")
    assert.equal(win.isVisible(),true)
    await say('Activate Halo Desk.')
    await until("document.querySelector('.halo-track')?.innerText.toLowerCase().includes('tracking ready')")
    await ui('window.cameraTrack=document.querySelector(".halo video").srcObject.getVideoTracks()[0];true')
    await wait(850)
    assert.equal(await ui("getComputedStyle(document.querySelector('.halo video')).display"),'block')
    assert.equal(await ui("document.querySelector('.halo').getBoundingClientRect().left"),0)
    await shot('halo')
    await say('Next model.')
    await until("document.querySelector('.halo-model h2')?.innerText==='Flux knot'")
    await say('Zoom in.')
    await until("document.querySelector('.halo-model')?.innerText.includes('120%')")
    await say('Show commands.')
    await until("document.querySelector('.desk-guide')?.innerText.includes('Open WhatsApp')")
    await wait(350)
    await shot('guide')
    await say('Show app commands.')
    await until("document.querySelector('.app-list')?.innerText.includes('Open Calculator')")
    await say('Hide commands.')
    await until("!document.querySelector('.desk-guide')")
    await say('Normal mode.')
    await until("document.querySelector('.voice-status') && cameraTrack.readyState==='ended'")
    // Measure the real acknowledgement without launching an external app.
    await ui(`(()=>{
      const local=window.fetch
      window.fetch=async (url,init)=>{
        const response=await local(url,init)
        if(url!=='/voice/command')return response
        const result=await response.clone().json()
        if(result.message!=='Preview only. Open WhatsApp.')return response
        return Response.json({kind:'launch',message:'Opening WhatsApp.'})
      }
    })()`)
    await say('Open WhatsApp.')
    await until("document.querySelector('.voice-transcript[role=status]')?.innerText.includes('WhatsApp')")
    console.log('End of speech to simulated WhatsApp launch',await ui("document.querySelector('.voice-status small').innerText"))
    await until("document.querySelector('.voice-status').innerText.includes('Speaking')")
    console.log('WhatsApp audio',await ui("document.querySelector('.voice-timing')?.innerText"))
    await say('Friday, stop.')
    await until("document.querySelector('.voice-status').innerText.includes('Listening')")
    console.log('End of stop command to interruption',await ui("document.querySelector('.voice-status small').innerText"))
    // Hold an actual spoken question at the model request boundary.
    await ui(`(()=>{
      const local=window.fetch
      window.fetch=(url,init)=>{
        if(url!=='/routing/run')return local(url,init)
        window.waitingForModel=true
        return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>{
          window.cancelledModel=true
          reject(init.signal.reason)
        }))
      }
    })()`)
    await say('Why does the moon have phases?')
    await until('window.waitingForModel')
    await say('Jarvis, stop.')
    await until("window.cancelledModel && document.querySelector('.voice-status').innerText.includes('Listening')")
    await say('Background mode.')
    await until("document.querySelector('[data-standby=standby]')")
    assert.equal(win.isVisible(),false)
    await launch(process.execPath, ['.', '--smoke', '--hands-free'], {cwd:root, timeout:10000, windowsHide:true})
    await until("document.querySelector('.voice-status')?.innerText.includes('Listening')")
    assert.equal(win.isVisible(),true)
    await say('Show commands.')
    await until("document.querySelector('.desk-guide')!==null")
    console.log('Halo Desk smoke passed')
    app.quit()
  }catch(e){await shot('halo-failure');throw e}
}
