const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

module.exports = async function readerSmoke(win, app, root) {
  const ui = expression => win.webContents.executeJavaScript(expression, true)
  const shot = async name => fs.writeFile(path.join(root, 'tmp', name + '.png'), (await win.webContents.capturePage()).toPNG())
  async function until(expression, timeout = 15000) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (await ui('Boolean(' + expression + ')')) return
      await wait(100)
    }
    throw Error(expression + ' timed out. '+await ui("document.querySelector('.sr-foot')?.innerText+' '+document.querySelector('.pdfv-err')?.innerText"))
  }
  try {
    await until("document.querySelector('.reader-toggle')")
    // Finish opening first so we inspect the real workspace + Reading Desk transition
    if (await ui("Boolean(document.querySelector('.skip'))")) {
      await ui("document.querySelector('.skip').click()")
      await until("!document.querySelector('.skip')")
    }
    // Open Reading Desk from Normal mode header button
    await ui("document.querySelector('.reader-toggle').click()")
    await until("document.querySelector('.sr-shell')")
    await ui("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    await wait(500)
    const layout = await ui("(()=>{const el=document.querySelector('.sr-shell');const r=el.getBoundingClientRect();const mid=document.elementFromPoint(Math.round(window.innerWidth/2),Math.round(window.innerHeight/2));return {w:r.width,h:r.height,vw:window.innerWidth,vh:window.innerHeight,hitInside:el.contains(mid),hasOpen:Boolean([...el.querySelectorAll('button')].find(b=>/open pdf/i.test(b.innerText))),hasClose:Boolean(el.querySelector('[aria-label=\"Close Reading Desk\"]')),hasTutorTabs:Boolean(el.querySelector('.tp-tabs'))}})()")
    assert.ok(layout.w > 300 && layout.h > 250 && layout.w <= layout.vw + 2 && layout.h <= layout.vh + 2, JSON.stringify(layout))
    assert.equal(layout.hitInside, true, 'Center of viewport must hit Reading Desk: ' + JSON.stringify(layout))
    assert.equal(layout.hasOpen, true)
    assert.equal(layout.hasClose, true)
    assert.equal(layout.hasTutorTabs, true)
    const python=path.join(process.env.LOCALAPPDATA,'Jarvis/phase01/venv/Scripts/python.exe')
    await require('node:util').promisify(require('node:child_process').execFile)(python,['tests/reader_fixture.py'],{cwd:root,windowsHide:true})
    const pick=async name=>{
      win.readerFixture=path.join(root,'tmp','reader-audit.'+name)
      await ui("[...document.querySelectorAll('.sr-top-actions button')].find(b=>/open pdf/i.test(b.innerText)).click()")
    }
    await pick('pdf')
    await until("document.querySelector('.pdfv-stage canvas')?.width!==300 && document.querySelector('.pdfv-stage canvas') && document.querySelector('.sr-page b')")
    await ui("document.querySelector('[aria-label=Next]').click()")
    await until("document.querySelector('.sr-page b').innerText==='2'")
    await pick('pptx')
    await until("document.querySelectorAll('.sr-slide-thumbs button').length===2")
    await ui("document.querySelector('.sr-slide-view button').click()")
    await until("document.querySelector('textarea[aria-label]').value.length>0")
    await ui("document.querySelector('[aria-label=Next]').click()")
    await until("!document.querySelector('textarea[aria-label]').value")
    await shot('reader-smoke')

    // Escape closes Reading Desk
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
    await until("!document.querySelector('.sr-shell')")

    // Open Reading Desk from Capsule Notes entry point
    await ui("document.querySelector('.capsule-toggle').click()")
    await until("document.querySelector('.cap-shell')")
    await ui("document.querySelector('.cap-bar button[title^=\"Toggle details\"]').click()")
    await until("[...document.querySelectorAll('.cap-tabs button')].find(b=>b.innerText.includes('Notes'))")
    await ui("[...document.querySelectorAll('.cap-tabs button')].find(b=>b.innerText.includes('Notes')).click()")
    await until("document.querySelector('.sr-shell')")
    await ui("document.querySelector('[aria-label=\"Close Reading Desk\"]').click()")
    await until("!document.querySelector('.sr-shell')")

    // Closing Reading Desk opened from Capsule returns cleanly to Normal mode
    await until("document.querySelector('.routines-toggle')")

    await ui("document.querySelector('.routines-toggle').click()")
    await until("document.querySelector('.rt-shell')")
    assert.ok((await ui("document.querySelectorAll('.rt-item').length")) >= 22)
    await ui("[...document.querySelectorAll('.rt-actions button')].find(b=>b.innerText==='Dry run').click()")
    await until("document.querySelector('.rt-foot')")
    await ui("document.querySelector('[aria-label=\"Close routines\"]').click()")
    await until("!document.querySelector('.rt-shell')")

    await ui("document.querySelector('.messaging-toggle').click()")
    await until("document.querySelector('.msg-shell')")
    await ui("document.querySelector('.msg-primary').click()")
    await until("document.querySelector('.msg-body [role=status]').innerText.includes('email')")
    await ui("[...document.querySelectorAll('.msg-row button')].find(b=>b.innerText==='WhatsApp').click()")
    await ui("document.querySelector('.msg-primary').click()")
    await until("document.querySelector('.msg-body [role=status]').innerText.includes('country code')")
    await ui("document.querySelector('[aria-label=\"Close messaging panel\"]').click()")
    await until("!document.querySelector('.msg-shell')")

    await ui("localStorage.removeItem('jarvis-p17-chess-save')")
    await ui("document.querySelector('.games-toggle').click()")
    await until("document.querySelector('.gr-chess')")
    await ui("(()=>{const inp=document.querySelector('.gr-side input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(inp,'knight from G1 to F3');inp.dispatchEvent(new Event('input',{bubbles:true}));inp.form.requestSubmit()})()")
    await until("document.querySelector('.gr-moves').innerText.includes('g1')")
    await wait(300)
    await shot('games-smoke')
    await ui("document.querySelector('[aria-label=\"Close Game Room\"]').click()")
    await until("!document.querySelector('.gr-shell')")

    await ui("document.querySelector('.reader-toggle').click()")
    await until("document.querySelector('.sr-shell')")
    await ui("[...document.querySelectorAll('.sr-top-actions button')].find(b=>b.innerText==='Memory').click()")
    await until("document.querySelector('.mem-shell')")
    await until("!document.querySelector('.mem-card h4').innerText.includes('/0 MB')")
    const privateState=await ui("document.querySelector('.mem-head [aria-pressed]').getAttribute('aria-pressed')")
    await ui("document.querySelector('.mem-head [aria-pressed]').click()")
    await until("document.querySelector('.mem-head [aria-pressed]').getAttribute('aria-pressed')!=="+JSON.stringify(privateState))
    await ui("document.querySelector('.mem-head [aria-pressed]').click()")
    await until("document.querySelector('.mem-head [aria-pressed]').getAttribute('aria-pressed')==="+JSON.stringify(privateState))
    await ui("document.querySelector('[aria-label=\"Close memory panel\"]').click()")
    await until("!document.querySelector('.mem-shell')")
    await ui("document.querySelector('[aria-label=\"Close Reading Desk\"]').click()")
    await until("!document.querySelector('.sr-shell')")

    console.log('Phase 11-20 full UI smoke passed (Notes, Memory, Routines, Draft, Games + Chess move, Capsule)')
    app.quit()
  } catch (error) {
    await shot('reader-failure').catch(() => {})
    throw error
  }
}
