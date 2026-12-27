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
    throw Error('Timed out: ' + expression + '\n' + await ui("document.querySelector('.voice-panel')?.innerText"))
  }
  const click = (label,scope='.voice-panel') => ui(
    "[...document.querySelectorAll(" + JSON.stringify(scope+' button') + ")].find(button=>button.innerText.trim()===" + JSON.stringify(label) + ").click()")
  const say = text => ui("window.sayForJarvis(" + JSON.stringify(text) + ")")
  const stage = label => until("document.querySelector('.voice-status')?.innerText.includes(" + JSON.stringify(label) + ")")

  try {
    await until("document.querySelector('.reveal')!==null")
    await ui(`(async()=>{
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
        }, body:JSON.stringify({text,voice:voice||'michael'})})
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
    assert.equal(await ui("document.querySelector('.voice-select select').value"),'command')
    await click('Preview')
    await stage('Speaking')
    await click('Stop reply')
    await stage('Microphone off')
    await ui("const select=document.querySelector('[aria-label=\"English voice\"]'); select.value='command_uk'; select.dispatchEvent(new Event('change',{bubbles:true}))")
    await click('Preview')
    await stage('Speaking')
    await click('Stop reply')
    await click('Enable mic')
    await stage('Standby')
    // An isolated clap and ordinary speech both stay in standby.
    await ui("document.querySelector('.voice-options input').click()")
    await ui('window.clapForJarvis()')
    await say('I am working on my desktop today.')
    await wait(1200)
    assert.match(await ui("document.querySelector('.voice-status').innerText"),/Standby/)
    await ui("window.sayForJarvis('Wake up Justin.','george')")
    await wait(1100)
    assert.match(await ui("document.querySelector('.voice-status').innerText"),/Standby/)
    await ui("window.quietWake=window.sayForJarvis('Wake up Jarvis.','george',.06); true")
    await until("Number(document.querySelector('.reveal').style.getPropertyValue('--mic-level')) > .075")
    await ui("window.quietWake")
    await stage('Listening for a command')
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
    console.log('Voice smoke passed: both previews, wake phrase, clap gate, spoken command, interruption, sleep, mute and shortcut.')
    app.quit()
  } catch (error) {
    await shot('voice-failure')
    throw error
  }
}
