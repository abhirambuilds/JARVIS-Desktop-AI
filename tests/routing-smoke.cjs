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
  await until("document.querySelector('.routing-response')?.innerText.length>10",70000)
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
  assert(!JSON.stringify(data).includes('Moon has phases'))
  await fs.writeFile(path.join(root,'tmp','routing-review.png'),(await win.webContents.capturePage()).toPNG())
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
  await ui("const mode=document.querySelector('#routing-mode');mode.value='public';mode.dispatchEvent(new Event('change',{bubbles:true}))")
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
