module.exports = async function simulateInput(ui) {
    await ui(`(async()=>{
      const fetchLocal = window.fetch.bind(window)
      window.fetch = async (url, init) => {
        const response = await fetchLocal(url, init)
        if (String(url).startsWith('/voice/recognize')) {
          const result = await response.clone().json()
          window.lastFixture = result.text
          window.fixtureDecoder = response.headers.get('x-jarvis-decoder') || result.decoder || 'standard'
          window.fixtureVadMs = Number(response.headers.get('x-jarvis-vad-ms') || 0)
          window.fixtureDecodeMs = Number(response.headers.get('x-jarvis-decode-ms') || 0)
        }
        if (String(url).startsWith('/voice/speak')) {
          window.lastSynthCache = response.headers.get('x-jarvis-cache') || 'miss'
          window.lastSynthMs = Number(response.headers.get('x-jarvis-synth-ms') || 0)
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
}
