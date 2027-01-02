const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const wait = ms => new Promise(resolve=>setTimeout(resolve, ms))

module.exports = async function studySmoke(win, app, root) {
  const ui = expression => win.webContents.executeJavaScript(expression, true)
  const shot = async name => fs.writeFile(path.join(root,'tmp',name+'.png'),(await win.webContents.capturePage()).toPNG())
  async function until(expression, timeout=16000) {
    const end=Date.now()+timeout
    while (Date.now()<end) {
      if (await ui('Boolean('+expression+')'))return
      await wait(100)
    }
    throw Error(expression+' timed out. '+await ui("document.querySelector('.study-foot')?.innerText"))
  }
  function syntheticImage(){
    const canvas=document.createElement('canvas')
    canvas.width=960
    canvas.height=460
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,960,460)
    ctx.fillStyle='black'
    ctx.font='28px Arial'
    ctx.fillText('Calculate the current in branch A',50,56)
    ctx.fillText('Study voltage across the resistor',50,140)
    ctx.lineWidth=5
    ctx.strokeRect(90,252,200,76)
    ctx.strokeRect(580,252,200,76)
    ctx.beginPath()
    ctx.moveTo(290,290)
    ctx.lineTo(580,290)
    ctx.lineTo(558,273)
    ctx.moveTo(580,290)
    ctx.lineTo(558,307)
    ctx.stroke()
    ctx.fillText('INPUT',140,300)
    ctx.fillText('OUTPUT',620,300)
    return canvas.toDataURL()
  }
  const image=await ui('('+syntheticImage.toString()+')()')
  const textField="document.querySelector('.study-grid textarea')"
  async function load(){
    win.webContents.send('study-selection',{image})
    await until("document.querySelector('.study-pick img')?.naturalWidth===960")
  }
  async function drag(x,y,endX,endY){
    const rect=await ui("document.querySelector('.study-pick img').getBoundingClientRect().toJSON()")
    const input=(type,x,y)=>win.webContents.sendInputEvent({type,x:Math.round(rect.x+x*rect.width/960),
      y:Math.round(rect.y+y*rect.height/460),button:'left',clickCount:1})
    input('mouseDown',x,y)
    await wait(90)
    input('mouseMove',endX,endY)
    await wait(100)
    input('mouseUp',endX,endY)
    await until("document.querySelector('.study-crop') && !"+textField+".disabled")
  }
  try {
    await until("document.querySelector('.reveal')")
    win.webContents.send('study-selection',{text:'R = 150 O',context:'Thevenin equivalent'})
    await until("document.querySelector('.study-warnings')")
    assert.equal(await ui("document.querySelector('.study-confirm input').disabled"),true)
    await ui("document.querySelector('.study-warnings input').click()")
    await ui("document.querySelector('.study-confirm input').click()")
    assert.equal(await ui("document.querySelector('.ask-selection').disabled"),false)
    await ui("document.querySelector('.study-foot button').click()")
    assert.equal(await ui(textField+'.value'),'')
    await load()
    await drag(150,130,150,130)
    assert.match(await ui(textField+'.value'),/voltage across the resistor/i)
    await load()
    await ui("(()=>{const input=document.querySelector('.study-pick input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'branch');input.dispatchEvent(new Event('input',{bubbles:true}))})()")
    await ui("document.querySelector('.study-pick form').requestSubmit()")
    await until("document.querySelector('.study-crop') && !"+textField+".disabled")
    assert.match(await ui(textField+'.value'),/current in branch/i)
    console.log('Symbol check, reset, single click and keyword targeting passed')
    if(process.env.JARVIS_TEST_VISION){
      await load()
      await drag(40,202,850,395)
      await ui("[...document.querySelectorAll('button')].find(b=>b.innerText==='Describe diagram').click()")
      await until("document.querySelector('.study-suggestion')",95000)
      const description=await ui("document.querySelector('.study-suggestion p').innerText")
      console.log('Local diagram reading',description)
      assert.match(description,/input/i)
      assert.match(description,/output/i)
      assert.equal(await ui("document.querySelector('.ask-selection').disabled"),true)
      await shot('study-vision')
      await ui("document.querySelector('[aria-label=\"Close screen study\"]').click()")
      await require('./voice-input.cjs')(ui)
      win.webContents.send('voice-shortcut')
      await until("document.querySelector('.voice-primary')")
      await ui("document.querySelector('.voice-primary').click()")
      await until("document.querySelector('.voice-status')?.innerText.includes('Standby')")
      win.fixtureImage=image
      const type=async text=>ui("(()=>{const input=document.querySelector('#desktop-command');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"+JSON.stringify(text)+");input.dispatchEvent(new Event('input',{bubbles:true}));input.form.requestSubmit()})()")
      const before=win.getBounds()
      await type('What are the labels in the two boxes on my screen?')
      const ready="document.querySelector('.lsn-body')?.innerText.trim().length>0 && document.querySelector('.lsn-form input')?.disabled===false"
      await until(ready,95000)
      const answer=await ui("document.querySelector('.lsn-body').innerText")
      console.log('Live note',answer)
      assert.match(answer,/input/i)
      assert.match(answer,/output/i)
      console.log('Floating note bounds',win.getBounds(),win.isAlwaysOnTop())
      // Windows rounds logical dimensions outwards on fractional DPI displays.
      assert.ok(Math.abs(win.getBounds().width-490)<=2 && win.isAlwaysOnTop())
      await shot('study-live')
      await until("document.querySelector('.reveal.listening')",30000)
      await ui("window.sayForJarvis('Repeat that.')")
      await until("document.querySelector('.reveal.speaking')")
      await ui("window.sayForJarvis('Jarvis, stop.')")
      await until("document.querySelector('.reveal.listening')")
      console.log('Spoken repeat and interruption in live note passed')
      await ui("(()=>{const input=document.querySelector('.lsn-form input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Which label is on the left?');input.dispatchEvent(new Event('input',{bubbles:true}));input.form.requestSubmit()})()")
      await until("document.querySelector('.lsn-q')?.innerText.includes('left') && "+ready,95000)
      assert.match(await ui("document.querySelector('.lsn-body').innerText"),/input/i)
      await ui("document.querySelector('.lsn-share').click()")
      await until("document.querySelector('.approval-card')")
      assert.match(await ui("document.querySelector('.approval-card').innerText"),/ChatGPT/i)
      await ui("document.querySelector('.approval-cancel').click()")
      await until("!document.querySelector('.approval-card')")
      await ui("document.querySelector('.lsn-head button:last-child').click()")
      await until("!document.querySelector('.live-study-note') && document.querySelector('.reveal.listening')")
      await wait(350)
      assert.ok(Math.abs(win.getBounds().width-before.width)<=2)
      console.log('Live note, follow-up, review, cancel, restore and listening passed')
    }
    app.quit()
  } catch(error){
    await shot('study-failure').catch(()=>{})
    throw error
  }
}
