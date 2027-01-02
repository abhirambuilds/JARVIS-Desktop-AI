const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

module.exports = async function studiosSmoke(win, app, root) {
  const ui = expression => win.webContents.executeJavaScript(expression, true)
  const shot = async name => fs.writeFile(path.join(root, 'tmp', name + '.png'), (await win.webContents.capturePage()).toPNG())
  async function until(expression, timeout = 15000) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (await ui('Boolean(' + expression + ')')) return
      await wait(100)
    }
    throw Error(expression + ' timed out.')
  }
  const errors = []
  win.webContents.on('console-message', details => {
    if (details.level >= 3 || /uncaught|chunkloaderror|typeerror|referenceerror/i.test(details.message || '')) {
      errors.push(details.message)
    }
  })
  win.webContents.on('render-process-gone', (_e, details) => errors.push('render-process-gone: ' + details.reason))

  try {
    await until("document.querySelector('.studios-toggle')")
    if (await ui("Boolean(document.querySelector('.skip'))")) {
      await ui("document.querySelector('.skip').click()")
      await until("!document.querySelector('.skip')")
    }
    await ui("document.querySelector('.studios-toggle').click()")
    await until("document.querySelector('.studios-shell')")

    const expected = ['lectures', 'research', 'englab', 'logic', 'tools', 'spatial', 'devices', 'semester', 'portfolio', 'proactive', 'showcase']
    const tabCount = await ui("document.querySelectorAll('.studios-tabs button').length")
    assert.equal(tabCount, expected.length, `Expected ${expected.length} studios tabs, got ${tabCount}`)

    for (let i = 0; i < expected.length; i++) {
      await ui(`document.querySelectorAll('.studios-tabs button')[${i}].click()`)
      await until(`Boolean(document.querySelector('[data-studio="${expected[i]}"]'))`)
      await wait(150)
    }

    // Verify 1366x768 layout (Proactive / Automation tab) and 1920x1080 layout (Semester tab)
    win.setContentSize(1366, 768)
    await wait(300)
    await shot('studios-1366')
    const bounds1366 = await ui(`(()=>{const s=document.querySelector('.studios-shell').getBoundingClientRect();const tabs=[...document.querySelectorAll('.studios-tabs button')].map(b=>b.getBoundingClientRect());return {sw:s.width,sh:s.height,vw:innerWidth,vh:innerHeight,overflowX:s.right>innerWidth+2||s.left<-2,tabsOverflow:tabs.some(r=>r.right>s.right+2)}})()`)
    console.log('STUDIOS_1366=' + JSON.stringify(bounds1366))
    assert.equal(bounds1366.overflowX, false, 'Studios shell clipped horizontally at 1366x768')

    await ui("document.querySelectorAll('.studios-tabs button')[7].click()") // Semester
    await until("Boolean(document.querySelector('[data-studio=\"semester\"]'))")
    win.setContentSize(1920, 1080)
    await wait(300)
    await shot('studios-1920')
    const semesterText = await ui("document.querySelector('[data-studio=\"semester\"]').innerText")
    assert.match(semesterText, /Need 5 more attended class/, '7/10@80% must display exact 5 classes needed in live UI')

    // Test actual tool behavior and state across tab switches, not just tab presence.
    const selectTab=async i=>{
      await ui(`document.querySelectorAll('.studios-tabs button')[${i}].click()`)
      await until(`document.querySelector('[data-studio="${expected[i]}"]')?.getClientRects().length`)
    }
    const change=async (selector,value)=>ui(`(()=>{
      const el=document.querySelector(${JSON.stringify(selector)})
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)})
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
    })()`)
    await change('[data-studio="semester"] input[type=number]','6')
    await until("document.querySelector('[data-studio=semester]').innerText.includes('Need 10 more')")
    await selectTab(2)
    const circuit='[aria-label="Spoken circuit description"]'
    await change(circuit,'Connect a 9 volt source to three 1 kiloohm resistors in series')
    await until("document.querySelector('[data-probe]')?.textContent.includes('R2: 3 V')")
    await change(circuit,'Connect a 9 volt source to two 1 kiloohm resistors in parallel')
    await until("document.querySelector('[data-probe]')?.textContent.includes('R2: 9 V')")
    assert.equal(await ui("new Set([...document.querySelectorAll('[data-studio=englab] polyline')].map(p=>p.getAttribute('points'))).size"),2)
    await ui("[...document.querySelectorAll('[data-studio=englab] button')].find(b=>b.textContent==='Double C').click()")
    await selectTab(9)
    await until("document.querySelector('[data-widget=attendance]')?.textContent.includes('6/10')")
    await until("document.querySelector('[data-widget=circuit-plot]')?.textContent.includes('0.2 s')")
    const log='[aria-label="Build log excerpt"]'
    await change(log,'100%')
    await until("document.querySelector('[data-widget=current-build]').textContent.includes('Unknown')")
    await change(log,'100%\nexit code 1')
    await until("document.querySelector('[data-widget=current-build]').textContent.includes('failed')")
    await shot('review-dashboard')
    await selectTab(2)
    assert.match(await ui("document.querySelector('[data-probe]').textContent"),/R2: 9 V/)
    await selectTab(4)
    const folder=async (id,files)=>{
      await ui(`(()=>{
        const input=document.querySelector('[aria-label="Folder ${id}"]')
        if(!input.webkitdirectory) throw Error('Folder selection not enabled')
        const dt=new DataTransfer()
        for(const [name,value] of Object.entries(${JSON.stringify(files)}))dt.items.add(new File([value],name))
        input.files=dt.files
        input.dispatchEvent(new Event('change',{bubbles:true}))
      })()`)
      await until(`document.querySelector('[data-file-tools] [role=status]').textContent.includes('Folder ${id} scanned')`)
    }
    await folder('A',{'x.txt':'aa','y.txt':'ab','z.txt':'aa','old.txt':'cc'})
    await until("document.querySelector('[data-file-tools]').innerText.includes('2 redundant bytes')")
    await folder('B',{'x.txt':'aa','y.txt':'bc','z.txt':'aa','new.txt':'cc'})
    const changes=await ui("document.querySelector('[data-folder-result]').innerText")
    assert.match(changes,/modified .1. · y.txt/)
    assert.match(changes,/old.txt → new.txt/)
    console.log('FOLDER_SCAN_OK')
    await selectTab(1)
    await change('[aria-label="Paste bibliography"]','@article{ab1, title={Isolated Paper}, author={A. Author}, journal={Test}, year={2025}}')
    await ui("[...document.querySelectorAll('[data-studio=research] button')].find(b=>b.textContent.includes('Dedupe')).click()")
    await until("document.querySelector('[data-studio=research] ol')?.innerText.includes('Isolated Paper')")
    assert.equal(await ui("document.querySelectorAll('[data-studio=research] ol li').length"),1)
    assert.equal(await ui("document.querySelector('[aria-label=\"Report draft\"]').value"),'')
    await selectTab(0)
    const fileInput=(index,body)=>ui(`(()=>{
      const dt=new DataTransfer()
      dt.items.add(${body})
      const input=document.querySelectorAll('[data-studio=lectures] input[type=file]')[${index}]
      input.files=dt.files; input.dispatchEvent(new Event('change',{bubbles:true}))
    })()`)
    await fileInput(0,`(()=>{
      const bytes=new ArrayBuffer(44+160000), d=new DataView(bytes)
      const label=(i,s)=>[...s].forEach((c,n)=>d.setUint8(i+n,c.charCodeAt(0)))
      label(0,'RIFF');label(8,'WAVEfmt ');label(36,'data')
      for(const [k,v] of [[4,160036],[16,16],[24,8000],[28,16000],[40,160000]])d.setUint32(k,v,true)
      for(const [k,v] of [[20,1],[22,1],[32,2],[34,16]])d.setUint16(k,v,true)
      return new File([bytes],'lecture.wav',{type:'audio/wav'})
    })()`)
    await until("document.querySelector('.lec-video')?.duration===10")
    await until("document.querySelector('[data-studio=lectures] input[type=range]').max==='10'")
    assert.equal(await ui("document.querySelectorAll('.lec-cue').length"),0)
    const captions='WEBVTT\n\n00:00.000 --> 00:04.000\nA capacitor stores energy in an electric field.\n\n00:07.000 --> 00:09.000\nFuture topic: induction.\n'
    await fileInput(1,`new File([${JSON.stringify(captions)}],'lesson.vtt',{type:'text/vtt'})`)
    await until("document.querySelectorAll('.lec-cue').length===2")
    assert.doesNotMatch(await ui("document.querySelector('[data-studio=lectures]').innerText"),/Rotor Slip|Copper Loss/i)
    await ui("[...document.querySelectorAll('[data-studio=lectures] button')].find(b=>b.textContent==='Smart speed').click()")
    await until("document.querySelector('.lec-video').playbackRate===1.25")
    await ui("[...document.querySelectorAll('[data-studio=lectures] button')].find(b=>b.textContent.includes('Pause & explain')).click()")
    await until("document.querySelector('[data-studio=lectures] [role=status]').innerText.includes('Local explanation')",85000)
    const answer=await ui("document.querySelector('[data-tutor-answer]')?.textContent")
    assert.match(answer,/energy|field|capacitor/i)
    assert.doesNotMatch(answer,/induction|rotor/i)
    console.log('LOCAL_LECTURE_OK',answer.slice(0,120))
    await shot('review-lecture')
    await ui("document.querySelectorAll('.lec-cue')[1].click()")
    await until("!document.querySelector('[data-tutor-answer]')")
    console.log('STUDIO_WORKFLOWS_OK session, probes, dashboard, local media, playback, tutor')
    // Escape closes StudiosHub
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
    await until("!document.querySelector('.studios-shell')")

    // Test voice command guide lists all studios
    await ui("document.querySelector('.guide-toggle').click()")
    await until("document.querySelector('.desk-guide')")
    await ui("document.querySelector('[data-gesture=\"tasks\"]').click()")
    await until("document.querySelector('.desk-guide').innerText.includes('Open semester planner')")
    await ui("document.querySelector('[data-gesture=\"dismiss\"]').click()")
    await until("!document.querySelector('.desk-guide')")

    assert.equal(errors.length, 0, 'Console/runtime errors: ' + errors.join(' | '))
    console.log('STUDIOS_SMOKE_OK tabs=' + tabCount + ' errors=0')
    app.quit()
  } catch (err) {
    await shot('studios-failure').catch(() => {})
    throw err
  }
}
