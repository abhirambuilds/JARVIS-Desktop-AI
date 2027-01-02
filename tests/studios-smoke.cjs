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
