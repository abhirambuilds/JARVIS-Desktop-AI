const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

module.exports = async function voiceSmoke(win, app, root) {
  const ui = source => win.webContents.executeJavaScript(source, true)
  const shot = async file => fs.writeFile(path.join(root,'tmp',file+'.png'), (await win.webContents.capturePage()).toPNG())
  const until = async (expression, milliseconds = 13000) => {
    const end = Date.now() + milliseconds
    while (Date.now() < end) {
      const issue = await ui("document.querySelector('.voice-error')?.innerText")
      if (issue) throw Error(issue)
      if (await ui(expression)) return
      await wait(130)
    }
    throw Error('Last simulated transcript: ' + await ui('window.lastFixture') + ' Timed out: ' + expression + '\n' + await ui("document.querySelector('.voice-panel')?.innerText"))
  }
  const click = (label,scope='.voice-panel') => ui(
    "[...document.querySelectorAll(" + JSON.stringify(scope+' button') + ")].find(button=>button.innerText.trim()===" + JSON.stringify(label) + ").click()")
  const say = text => ui("window.sayForJarvis(" + JSON.stringify(text) + ")")
  const stage = label => until("document.querySelector('.voice-status')?.innerText.includes(" + JSON.stringify(label) + ")")

  try {
    await until("document.querySelector('.reveal')!==null")
    await require('./voice-input.cjs')(ui)
    win.webContents.send('voice-shortcut')
    await stage('Microphone off')
    assert.equal(await ui("window.testInput===undefined"),true)
    const active = () => ui("document.querySelector('.voice-agents [aria-pressed=true]').innerText")
    const reply = () => ui("document.querySelector('.voice-transcript[role=status]')?.innerText")
    assert.deepEqual(await ui("[...document.querySelectorAll('.voice-agents button')].map(b=>b.innerText)"),['JARVIS','FRIDAY'])
    assert.equal(await active(),'JARVIS')
    await until("document.querySelectorAll('.command-options button').length>=16")
    await ui("document.querySelector('.desktop-commands summary').click()")
    await click('Study material','.command-options')
    await ui("document.querySelector('.desktop-commands summary').click();document.querySelector('.desktop-commands input[type=checkbox]').click()")
    await click('Check')
    await until("document.querySelector('.voice-transcript[role=status]')?.innerText.includes('Preview only. Open Study material')")
    assert.equal(await ui("window.testInput===undefined"),true)
    await ui("document.querySelector('.desktop-commands input[type=checkbox]').click()")
    await click('Preview')
    await stage('Speaking')
    assert.match(await reply(), /JARVIS.*Jarvis online/s)
    await click('FRIDAY')
    await stage('Microphone off')
    assert.equal(await reply(), undefined)
    await click('Preview')
    await stage('Speaking')
    assert.match(await reply(), /FRIDAY.*Friday online/s)
    await click('Stop reply')
    await click('Enable mic')
    await stage('Standby')
    if(process.env.JARVIS_PAIRED_BENCH){
      const seed = Number(process.env.JARVIS_BENCH_SEED || 20270102)
      const repeats = Math.max(1, Number(process.env.JARVIS_BENCH_REPEATS || 1))
      const outPath = process.env.JARVIS_BENCH_OUT || path.join(root, 'tmp', 'upgrade100', 'paired-renderer-bench.json')
      const cases = [
        {id:'calc', kind:'preview', phrase:'Wake up {Agent}, open Calculator.', expect:/Preview only.*Calculator/is},
        {id:'clock', kind:'local', phrase:'Wake up {Agent}, what time is it?', expect:/It is \d/i},
        {id:'search', kind:'preview', phrase:'Wake up {Agent}, search Google for solar energy.', expect:/Preview only.*solar energy/is},
        {id:'stop', kind:'stop', phrase:'{Agent}, stop.', expect:/./},
      ]
      if(!cases.length) throw Error('Paired benchmark sample set is empty.')
      let rng = seed >>> 0
      const nextRand = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296)
      const trials = []
      for(let r=0; r<repeats; r++){
        for(const c of cases){
          for(const speaker of ['jarvis','friday']){
            for(const agent of ['jarvis','friday']){
              trials.push({rep:r, id:c.id, kind:c.kind, speaker, agent, expect:c.expect,
                phrase:c.phrase.replace('{Agent}', agent[0].toUpperCase()+agent.slice(1))})
            }
          }
        }
      }
      for(let i=trials.length-1; i>0; i--){
        const j = Math.floor(nextRand()*(i+1))
        const tmp = trials[i]; trials[i] = trials[j]; trials[j] = tmp
      }
      const rows = []
      const stats = vals => {
        if(!vals.length) return {count:0, medianMs:null, p95Ms:null}
        const s = [...vals].sort((a,b)=>a-b)
        const mid = Math.floor(s.length/2)
        return {count:s.length, medianMs:s.length%2?s[mid]:(s[mid-1]+s[mid])/2,
          p95Ms:s[Math.min(s.length-1, Math.ceil(s.length*0.95)-1)]}
      }
      for(const tr of trials){
        await click('Sleep')
        await stage('Standby')
        await ui(`window.lastSynthCache=''; window.lastSynthMs=0; window.fixtureDecoder=''; window.fixtureVadMs=0; window.fixtureDecodeMs=0; true`)
        let ok = false, wrongAction = false, audioMs = null, textMs = null, decoder = '', cache = '', heard = ''
        try {
          if(tr.kind === 'stop'){
            await click(tr.agent.toUpperCase())
            await stage('Standby')
            await click('Talk')
            await stage('Listening for a command')
            await ui("window.sayForJarvis('What can you do?','"+tr.speaker+"')")
            await stage('Speaking')
            const t0 = Date.now()
            await ui("window.sayForJarvis("+JSON.stringify(tr.phrase)+",'"+tr.speaker+"')")
            await stage('Listening for a command')
            audioMs = Date.now() - t0
            heard = await ui('window.lastFixture || ""')
            decoder = await ui('window.fixtureDecoder || ""')
            ok = true
          } else {
            await ui("window.sayForJarvis("+JSON.stringify(tr.phrase)+",'"+tr.speaker+"')")
            await stage('Speaking')
            heard = await ui('window.lastFixture || ""')
            decoder = await ui('window.fixtureDecoder || ""')
            cache = await ui('window.lastSynthCache || ""')
            const textStr = await ui("document.querySelector('.voice-status small')?.innerText || ''")
            const audioStr = await ui("document.querySelector('.voice-timing')?.innerText || ''")
            const tm = /(\d+)\s*ms/.exec(textStr); const am = /(\d+)\s*ms/.exec(audioStr)
            textMs = tm ? Number(tm[1]) : null
            audioMs = am ? Number(am[1]) : null
            const out = await reply() || ''
            ok = tr.expect.test(out) && (await active()).toLowerCase() === tr.agent
            wrongAction = !ok && Boolean(out)
            await click('Stop reply')
          }
        } catch (err) {
          ok = false
          console.log('Paired trial failed:', tr.id, tr.speaker, tr.agent, String(err).slice(0, 120))
        }
        rows.push({rep:tr.rep, id:tr.id, kind:tr.kind, speaker:tr.speaker, agent:tr.agent,
          ok, wrongAction, decoder, cache, textMs, audioMs,
          vadMs:await ui('window.fixtureVadMs || 0'), decodeMs:await ui('window.fixtureDecodeMs || 0')})
      }
      const summary = {
        seed, repeats, total:rows.length, passed:rows.filter(r=>r.ok).length,
        wrongActions:rows.filter(r=>r.wrongAction).length,
        byAgent:Object.fromEntries(['jarvis','friday'].map(agent=>{
          const sub = rows.filter(r=>r.agent===agent)
          return [agent, {
            total:sub.length, passed:sub.filter(r=>r.ok).length,
            audioOk:stats(sub.filter(r=>r.ok && r.kind!=='stop' && r.audioMs!=null).map(r=>r.audioMs)),
            stopWall:stats(sub.filter(r=>r.ok && r.kind==='stop' && r.audioMs!=null).map(r=>r.audioMs)),
            cacheHitAudio:stats(sub.filter(r=>r.ok && r.cache==='hit' && r.audioMs!=null).map(r=>r.audioMs)),
            cacheMissAudio:stats(sub.filter(r=>r.ok && r.cache==='miss' && r.audioMs!=null).map(r=>r.audioMs)),
          }]
        })),
        rows,
      }
      await fs.mkdir(path.dirname(outPath), {recursive:true})
      await fs.writeFile(outPath, JSON.stringify(summary, null, 2), 'utf8')
      console.log('PAIRED_RENDERER', JSON.stringify({...summary, rows:undefined}))
      app.quit()
      return
    }
    if(process.env.JARVIS_QUERY_ONLY){
      for(const phrase of ['Wake up Friday, search Google for solar energy.', 'Wake up Jarvis, search Google for solar energy.']){
        await say(phrase)
        await stage('Speaking')
        assert.match(await reply(), /Preview only.*solar energy/is)
        console.log(phrase,await ui("window.fixtureDecoder+' / '+document.querySelector('.voice-timing')?.innerText"))
        await click('Stop reply')
        await click('Sleep')
        await stage('Standby')
      }
      app.quit()
      return
    }
    if(process.env.JARVIS_DATE_ONLY){
      await click('Talk')
      for(const speaker of ['jarvis','friday']){
        await stage('Listening for a command')
        await ui("window.sayForJarvis(\"What is today's date?\",'"+speaker+"')")
        await stage('Speaking')
        console.log('Clock check',speaker,await ui("window.lastFixture"),await reply())
        const date=await ui("new Intl.DateTimeFormat('en-US',{dateStyle:'full'}).format(new Date())")
        assert.ok((await reply()).includes(date))
        await click('Stop reply')
      }
      app.quit()
      return
    }
    // An isolated clap and ordinary speech both stay in standby.
    await ui("document.querySelector('.voice-options > .voice-select input[type=checkbox]').click()")
    await ui('window.clapForJarvis()')
    await say('I am working on my desktop today.')
    await wait(1200)
    assert.match(await ui("document.querySelector('.voice-status').innerText"),/Standby/)
    await ui("window.sayForJarvis('Wake up Justin.','friday')")
    await wait(1100)
    assert.match(await ui("document.querySelector('.voice-status').innerText"),/Standby/)
    await ui("window.quietWake=window.sayForJarvis('Wake up Jarvis.','friday',.06); true")
    await until("Number(document.querySelector('.reveal').style.getPropertyValue('--mic-level')) > .075")
    await ui("window.quietWake")
    await stage('Listening for a command')
    assert.equal(await active(),'JARVIS')
    await ui('window.waveForJarvis()')
    await wait(800)
    assert.equal(await reply(),undefined)
    console.log('After test tone',await ui("document.querySelector('.voice-status').innerText"),await ui("window.lastFixture"))
    await until("document.querySelector('.voice-status').innerText.includes('Listening')",1600)
    assert.equal(await reply(),undefined)
    await say('What time is it?')
    await stage('Speaking')
    console.log('Local clock',await ui("document.querySelector('.voice-timing')?.innerText"))
    assert.match(await ui("document.querySelector('.voice-panel').innerText"),/It is \d/)
    await click('Stop reply')
    await stage('Listening for a command')
    await say('Go to sleep.')
    await stage('Standby')
    await say('Jarvis.')
    await wait(260)
    await ui('window.clapForJarvis()')
    await stage('Listening for a command')
    await say('What can you do?')
    await stage('Speaking')
    await say('Friday, stop.')
    await stage('Listening for a command')
    await say('Help.')
    await stage('Speaking')
    await say('Stop speaking.')
    await stage('Listening for a command')
    await click('Sleep')
    await say('Jarvis, open calculator.')
    await stage('Speaking')
    console.log('Calculator preview',await ui("document.querySelector('.voice-timing')?.innerText"))
    assert.match(await reply(), /JARVIS.*Preview only.*Calculator/s)
    await click('Stop reply')
    await click('Sleep')
    await say('Wake up Friday, search Google for solar energy.')
    await stage('Speaking')
    console.log('Search preview',await ui("document.querySelector('.voice-status small')?.innerText+' / '+document.querySelector('.voice-timing')?.innerText"))
    assert.match(await reply(), /FRIDAY.*Preview only.*solar energy/is)
    await click('Stop reply')
    await click('Sleep')
    await say('Wake up Friday, daily briefing.')
    await stage('Speaking')
    assert.equal(await active(),'FRIDAY')
    assert.match(await reply(), /FRIDAY.*Daily briefing.*Local time/s)
    await click('Stop reply')
    await say('Friday, go to sleep.')
    await stage('Standby')
    await say('Jarvis, systems check.')
    await stage('Speaking')
    assert.match(await reply(), /JARVIS.*Systems check complete/s)
    await click('Stop reply')
    await click('Sleep')
    await say('Friday.')
    await wait(260)
    await ui('window.clapForJarvis()')
    await stage('Listening for a command')
    assert.equal(await active(),'FRIDAY')
    await say('Help.')
    await stage('Speaking')
    await say('Jarvis, stop.')
    await stage('Listening for a command')
    await say("What is today's date?")
    await stage('Speaking')
    const today=await ui("new Intl.DateTimeFormat('en-US',{dateStyle:'full'}).format(new Date())")
    console.log('Date test',await ui("window.lastFixture"),await reply())
    assert.ok((await reply()).includes(today),await reply())
    await click('Stop reply')
    await say('Why does the moon have phases?')
    await until("document.querySelector('.voice-status')?.innerText.includes('Speaking')", 85000)
    console.log('Local answer',await ui("document.querySelector('.voice-status small')?.innerText+' / '+document.querySelector('.voice-timing')?.innerText"))
    assert.match(await reply(), /FRIDAY.*(moon|sun|illuminat)/is)
    await click('Stop reply')
    await stage('Listening for a command')
    // Let Chromium composite the GPU scene while checking the live visual.
    win.showInactive()
    await wait(450)
    await ui("window.waveCheck=window.waveForJarvis(); true")
    await until("Number(document.querySelector('.reveal').style.getPropertyValue('--mic-level'))>.30")
    await wait(370)
    await shot('voice-waves')
    await ui("window.waveCheck")
    await click('Mute mic')
    await stage('Microphone off')
    assert.equal(await ui("window.testInput.readyState"),'ended')
    assert.equal(await ui("document.querySelector('.reveal').style.getPropertyValue('--mic-level')"),'0')
    win.webContents.send('voice-shortcut')
    await stage('Microphone off')
    assert.equal(await ui("window.testInput.readyState"),'ended')
    await shot('voice-review')
    console.log('Voice smoke passed: study picker preview, spoken launch and search, both agents, wake phrases, clap gates, signature commands, named interruption, local answer, sleep, mute and shortcut.')
    app.quit()
  } catch (error) {
    await shot('voice-failure')
    throw error
  }
}
