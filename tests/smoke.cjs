const fs = require('node:fs/promises')
const path = require('node:path')
const assert = require('node:assert/strict')
const wait = ms=> new Promise(resolve=>setTimeout(resolve,ms))
module.exports=async function(win,app,root) {
  const ui=js=>win.webContents.executeJavaScript(js,true)
  const shot=async file=>fs.writeFile(path.join(root,'tmp',file+'.png'),(await win.webContents.capturePage()).toPNG())
  const until=async (expression,limit=20)=>{
    for(let n=0;n<limit*2;n++) {
      const error=await ui("document.querySelector('[role=alert]')?.innerText")
      if(error) throw Error(error)
      if(await ui(expression)) return
      await wait(500)
    }
    throw Error('Timeout: '+expression)
  }
  try {
    await wait(11000)
    await shot('reveal')
    const timing=await ui("document.querySelector('.reveal-timing')?.innerText")
    assert.match(timing,/frames ≤ 33 ms/)
    console.log(timing)
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText==='Fullscreen').click()")
    await wait(700)
    assert.equal(win.isFullScreen(),true)
    for (const state of ['Listening','Thinking','Speaking','Error','Standby']) {
      await ui(`[...document.querySelectorAll('.mode-buttons button')].find(b=>b.innerText===${JSON.stringify(state)}).click()`)
      assert.equal(await ui("document.querySelector('.reveal-caption h1').innerText"),state)
    }
    await ui("document.querySelector('.play-sample').click()")
    await wait(400)
    assert.equal(await ui("document.querySelector('.reveal-caption h1').innerText"),'Speaking')
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText.includes('Compact overlay')).click()")
    await wait(500)
    assert.equal(await ui("document.querySelector('.reveal').classList.contains('compact')"),true)
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText.includes('Restore window')).click()")
    await wait(700)
    assert.equal(win.isFullScreen(),true)
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText==='Exit fullscreen').click()")
    await wait(700)
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText.includes('Reduced motion')).click()")
    assert.equal(await ui("document.querySelector('.reveal').classList.contains('reduced')"),true)
    if (process.env.JARVIS_REVEAL_ONLY) {
      await win.reload()
      await wait(2500)
      assert.equal(await ui("document.querySelector('.reveal').classList.contains('reduced')"),true)
      assert.equal(await ui("document.querySelector('.skip')===null"),true)
      await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText.includes('Reduced motion')).click()")
      console.log('Reveal checks passed')
      app.quit()
      return
    }
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText.includes('Reduced motion')).click()")
    await ui("[...document.querySelectorAll('.reveal-controls button')].find(b=>b.innerText.includes('Performance lab')).click()")
    await wait(2000)
    console.log(await ui("document.visibilityState"))
    await shot('lab')
    console.log(await ui('document.body.innerText'))
    await until("document.querySelector('#start')?.disabled===false")
    await ui("document.querySelector('#mic').click()")
    await until("document.querySelector('#mic').innerText.includes('detected')")
    await ui("document.querySelector('#start').click()")
    await wait(1300)
    await ui("document.querySelector('#start').click()")
    await until("document.querySelector('#start').innerText.includes('Start')")
    await ui("document.querySelectorAll('.segment button')[1].click(); const select=document.querySelector('select'); select.value='quick';select.dispatchEvent(new Event('change',{bubbles:true}))")
    await wait(300)
    await ui("document.querySelector('#start').click()")
    await until("document.querySelector('video.shown')!==null")
    await shot('load')
    await until("document.querySelector('#save').disabled===false",200)
    assert(await ui("document.querySelector('video').srcObject===null"))
    await ui("document.querySelector('#save').click()")
    await until("document.querySelector('#save').innerText.includes('saved')")
    const report=JSON.parse(await fs.readFile(path.join(root,'tmp','smoke.json'),'utf8'))
    console.log(await ui('document.body.innerText'))
    assert.equal(report.results.length,report.machine.vulkan?3:2)
    for (const row of report.results) { assert.equal(row.status,'Quick');assert.equal(row.preset,'Light') }
    await ui("document.querySelectorAll('.segment button')[0].click(); window.scrollTo(0,document.body.scrollHeight)")
    await wait(800)
    await shot('results')
    console.log('Smoke passed')
    app.quit()
  } catch(e){
    await shot('failure')
    console.log(await ui('document.body.innerText'))
    throw e
  }
}


