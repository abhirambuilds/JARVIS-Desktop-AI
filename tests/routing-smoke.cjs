const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms))

module.exports = async function routingSmoke(win, app, root) {
  const ui = js=>win.webContents.executeJavaScript(js,true)
  const until = async (expression, limit=20000)=>{
    const end=Date.now()+limit
    while(Date.now()<end) {
      if(await ui(expression)) return
      const error=await ui("document.querySelector('.routing-error')?.innerText")
      if(error) throw Error(error)
      await wait(150)
    }
    throw Error('Timed out: '+expression+'\n'+await ui('document.body.innerText'))
  }
  const click=label=>ui("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==="+JSON.stringify(label)+").click()")
  const type = (selector,text) => ui(`{
    const field=document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,${JSON.stringify(text)});
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }`)

  await until("document.querySelector('.reveal-controls')!==null")
  // A normal launch spends 11.8 seconds in the intro while Qwen preloads.
  await until("!document.querySelector('.reveal.opening')",25000)
  await click('Routing')
  await until("document.querySelector('.routing-engines')?.innerText.includes('Qwen3 ready')")
  await type('#routing-task','What time is it?')
  await click('Preview route')
  await until("document.querySelector('.routing-route')?.innerText.includes('Direct command')")
  await click('Run request')
  await until("document.querySelector('.routing-response')?.innerText.includes('It is')")
  await type('#routing-task','Explain in one short sentence why the Moon has phases.')
  await click('Preview route')
  await until("document.querySelector('.routing-route')?.innerText.includes('Local')")
  await click('Run request')
  await until("document.querySelector('.routing-partial p')?.innerText.length>0",70000)
  await until("document.querySelector('.routing-response:not(.routing-partial)')?.innerText.length>10",70000)
  const answer=await ui("document.querySelector('.routing-response').innerText")
  console.log('Live local answer:',answer)
  assert.match(answer,/moon/i)
  assert.match(answer,/sun|orbits|lit/i)
  await click('Export timings')
  await until("[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Saved')")
  const data=JSON.parse(await fs.readFile(path.join(root,'tmp','routing-smoke.json'),'utf-8'))
  assert.equal(data.phase,4)
  assert.equal(data.cloudCalls,0)
  assert(data.events.some(row=>row.route==='direct'&&row.ok))
  assert(data.events.some(row=>row.route==='local'&&row.ok))
  const first=data.events.find(row=>row.route==='local')
  assert(first.firstTextMs>0 && first.firstTextMs<first.ms)
  console.log('First text and completed response (ms):',first.firstTextMs,first.ms)
  assert(!JSON.stringify(data).includes('Moon has phases'))
  try {
    await fs.writeFile(path.join(root,'tmp','routing-review.png'),(await win.webContents.capturePage()).toPNG())
  } catch (error) {
    if (!error.message.includes('display surface not available')) throw error
    console.warn('Display unavailable for the optional routing screenshot.')
  }
  if (process.env.JARVIS_LIVE_GROQ === '1') {
    // Explicit opt-in. Only these two fixed public samples are approved for Groq.
    const choose = mode => ui(`{
      const field=document.querySelector('#routing-mode')
      field.value=${JSON.stringify(mode)}
      field.dispatchEvent(new Event('change',{bubbles:true}))
    }`)
    const approve = async text => {
      assert.equal(await ui("document.querySelector('.routing-share pre').textContent"),text)
      await ui("document.querySelector('.routing-share input').click()")
    }
    const publicPrompt = 'Give a two-step plan for teaching beginners why the Moon has phases. Keep each step under 20 words.'
    const excerpt = 'Suggest two simple materials for a classroom demonstration of Moon phases.'
    const localTask = 'My fictional class is called Bluebird. Include the class name and adapt the suggested Moon demonstration for a 10-minute lesson.'
    assert(await ui("document.querySelector('.routing-engines').innerText.includes('Groq configured')"))
    await choose('public')
    await type('#routing-task',publicPrompt)
    await approve(publicPrompt)
    await click('Compare models')
    await until("!document.querySelector('.routing-run').disabled",85000)
    const comparison=await ui("document.querySelector('.routing-answer').innerText")
    assert.equal(await ui("document.querySelectorAll('.routing-comparison .routing-response').length"),2,comparison)
    assert.match(comparison,/Cloud · Groq/)
    assert.match(comparison,/Local · Qwen3/)
    assert.equal(await ui("document.querySelector('.routing-share input').checked"),false)
    console.log('Live comparison:',comparison)
    await ui("document.querySelector('.routing-comparison').scrollIntoView({block:'center'})")
    await wait(300)
    await fs.writeFile(path.join(root,'tmp','live-comparison.png'),(await win.webContents.capturePage()).toPNG())
    await choose('mixed')
    await type('#routing-task',localTask)
    await type('#routing-excerpt',excerpt)
    await approve(excerpt)
    await click('Preview route')
    await until("document.querySelector('.routing-route')?.innerText.includes('Cloud + local')")
    await click('Run request')
    await until("!document.querySelector('.routing-run').disabled",85000)
    const mixed=await ui("document.querySelector('.routing-answer').innerText")
    console.log('Live mixed result:',mixed)
    assert.match(mixed,/Cloud \+ local/)
    assert.match(mixed,/Bluebird/i)
    await click('Export timings')
    await until("[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Saved')")
    const raw=await fs.readFile(path.join(root,'tmp','routing-smoke.json'),'utf-8')
    const report=JSON.parse(raw)
    assert.equal(report.cloudCalls,2)
    assert(report.cloudTokens>0)
    assert.deepEqual(report.events.map(event=>event.route),['mixed','local','cloud','local','direct'])
    assert(report.events.every(event=>event.ok))
    assert(!/Bluebird|Moon|gsk_/i.test(raw))
    console.log('Live Groq comparison, mixed task and redacted export passed.')
    app.quit()
    return
  }
  await ui(`{
    const field=document.querySelector('#routing-mode')
    field.value='study'
    field.dispatchEvent(new Event('change',{bubbles:true}))
  }`)
  await click('Try a circuits example')
  assert.equal(await ui("document.querySelector('.routing-share')===null"),true)
  await click('Ask tutor')
  await until("document.querySelector('.routing-response:not(.routing-partial)')?.innerText.length>10",70000)
  const explanation=await ui("document.querySelector('.routing-response').innerText")
  console.log('Local study answer:',explanation)
  assert.match(explanation,/constant|steady|unchanged|does not change/i)
  assert.match(explanation,/zero|0 A/i)
  assert.match(await ui("document.querySelector('.routing-usage').innerText"),/0 calls/)
  await ui(`{
    const field=document.querySelector('#routing-mode')
    field.value='public'
    field.dispatchEvent(new Event('change',{bubbles:true}))
  }`)
  assert.equal(await ui("document.querySelector('#routing-task').value.includes('capacitor')"),false)
  // Simulate only the provider-facing results for a UI consent and comparison test.
  await click('JARVIS')
  await until("document.querySelector('.reveal-controls')!==null")
  await ui(`{
    const original=window.fetch.bind(window)
    window.reviewCalls=[]
    window.fetch=async (url,init)=>{
      if (url==='/routing/status') {
        const usage=await (await original(url,init)).json()
        window.reviewUsage={...usage,cloudConfigured:true}
        return Response.json(window.reviewUsage)
      }
      if (url==='/routing/run') {
        const body=JSON.parse(init.body)
        window.reviewCalls.push(body)
        const route=body.cloud_consent?'cloud':'local'
        return Response.json({route,reason:'Simulated provider',ms:42,ok:true,usage:window.reviewUsage,
          result:{answer:route+' sample',steps:[]}})
      }
      return original(url,init)
    }
    true
  }`)
  await click('Routing')
  await until("document.querySelector('.routing-engines')?.innerText.includes('Groq configured')")
  await click('Load comparison example')
  assert.equal(await ui("document.querySelector('#routing-mode').value"),'public')
  assert.match(await ui("document.querySelector('.routing-share pre').textContent"),/Moon has phases/)
  assert.equal(await ui("document.querySelector('.routing-share input').checked"),false)
  assert.equal(await ui('window.reviewCalls.length'),0)
  await type('#routing-task','Public sample')
  await ui("document.querySelector('.routing-share input').click()")
  await type('#routing-task','Revised public prompt')
  assert.equal(await ui("document.querySelector('.routing-share input').checked"),false)
  await ui("document.querySelector('.routing-share input').click()")
  await click('Compare models')
  await until("document.querySelectorAll('.routing-comparison article').length===2")
  assert.deepEqual(await ui('window.reviewCalls.map(q=>[q.text,q.mode,q.cloud_consent])'),
    [['Revised public prompt','public',true],['Revised public prompt','local',false]])
  assert.equal(await ui("document.querySelector('.routing-share input').checked"),false)
  console.log('Simulated comparison passed: same prompt, one approval and reset on edit.')
  console.log('Routing smoke passed: live direct action, live Ollama answer, route preview and timing export.')
  app.quit()
}
