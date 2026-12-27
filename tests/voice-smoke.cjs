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
      const play = (buffer) => {
        const sound = context.createBufferSource()
        sound.buffer = buffer
        sound.connect(target)
        sound.start()
        return new Promise(resolve=>{sound.onended=resolve})
      }
      media.getUserMedia = config => {
        if (!config.audio || config.video) return realMedia(config)
        const stream = target.stream.clone()
        window.testInput = stream.getAudioTracks()[0]
        return Promise.resolve(stream)
      }
      window.sayForJarvis = async (text,voice) => {
        const response = await fetch('/voice/speak', {method:'POST', headers:{
          Authorization:'Bearer '+location.hash.slice(1), 'Content-Type':'application/json',
        }, body:JSON.stringify({text,voice:voice||'michael'})})
        if (!response.ok) throw Error('Fixture voice could not render')
        await play(await context.decodeAudioData(await response.arrayBuffer()))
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
    })()`)
    win.webContents.send('voice-shortcut')
    await stage('Microphone off')
    assert.equal(await ui("window.testInput===undefined"),true)
    await click('Preview')
    await stage('Speaking')
    await click('Stop reply')
    await stage('Microphone off')
    await ui("const select=document.querySelector('.voice-select select'); select.value='george'; select.dispatchEvent(new Event('change',{bubbles:true}))")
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
    await ui("window.sayForJarvis('Wake up Jarvis.','george')")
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
    await click('Mute mic')
    await stage('Microphone off')
    assert.equal(await ui("window.testInput.readyState"),'ended')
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
