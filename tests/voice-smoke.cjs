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
    await ui(`(async()=>{
      const fetchLocal = window.fetch.bind(window)
      window.fetch = async (url, init) => {
        const response = await fetchLocal(url, init)
        if (String(url).startsWith('/voice/recognize')) {
          window.lastFixture = (await response.clone().json()).text
        }
        return response
      }
      const media = navigator.mediaDevices
      const realMedia = media.getUserMedia.bind(media)
      const context = new AudioContext({sampleRate:16000})
      await context.resume()
      const target = context.createMediaStreamDestination()
      const play = (buffer,volume=1) => {
        const sound = context.createBufferSource()
        sound.buffer = buffer
        const gain=context.createGain()
        gain.gain.value=volume
        sound.connect(gain).connect(target)
        sound.start()
        return new Promise(resolve=>{sound.onended=resolve})
      }
      media.getUserMedia = config => {
        if (!config.audio || config.video) return realMedia(config)
        const stream = target.stream.clone()
        window.testInput = stream.getAudioTracks()[0]
        return Promise.resolve(stream)
      }
      window.sayForJarvis = async (text,voice,volume) => {
        const response = await fetch('/voice/speak', {method:'POST', headers:{
          Authorization:'Bearer '+location.hash.slice(1), 'Content-Type':'application/json',
        }, body:JSON.stringify({text,voice:voice||'jarvis'})})
        if (!response.ok) throw Error('Fixture voice could not render')
        await play(await context.decodeAudioData(await response.arrayBuffer()),volume)
      }
      window.clapForJarvis = async () => {
        const clip = context.createBuffer(1,960,16000)
        const data = clip.getChannelData(0)
        let seed=113
        for(let i=0;i<400;i++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0
          data[i]=(2*seed/4294967296-1)*.9*Math.exp(-i/74)
        }
        await play(clip)
      }
      window.waveForJarvis = async () => {
        const clip=context.createBuffer(1,22400,16000)
        const data=clip.getChannelData(0)
        for(let i=0;i<data.length;i++){
          const t=i/16000
          data[i]=.095*Math.sin(t*960)*(.7+.3*Math.sin(t*21))*Math.min(1,t*26,(1.4-t)*24)
        }
        await play(clip)
      }
    })()`)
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
    await say('What time is it?')
    await stage('Speaking')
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
    await say('Stop speaking.')
    await stage('Listening for a command')
    await click('Sleep')
    await say('Jarvis, open calculator.')
    await stage('Speaking')
    assert.match(await reply(), /JARVIS.*Preview only.*Calculator/s)
    await click('Stop reply')
    await click('Sleep')
    await say('Wake up Friday, search Google for solar energy.')
    await stage('Speaking')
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
    await say('Friday, stop.')
    await stage('Listening for a command')
    await say('Why does the moon have phases?')
    await until("document.querySelector('.voice-status')?.innerText.includes('Speaking')", 85000)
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
