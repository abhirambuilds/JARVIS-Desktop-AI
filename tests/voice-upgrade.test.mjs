import test from 'node:test'
import assert from 'node:assert/strict'
import {address,VoiceGate} from '../src/voice-gate.ts'
import {VoicePlayout} from '../src/voice-playout.ts'
import {personalCommand,PersonalTools,worldTime} from '../src/personal-tools.ts'
import {missionCommand} from '../src/mission.ts'

test('named utilities work directly from standby without broadening casual mentions',()=>{
  for(const phrase of ['remind me in two minutes to stretch','resume stopwatch','lap','reopen task two','response times']){
    for(const speaker of ['jarvis','friday']){
      assert.deepEqual(address(speaker+', '+phrase),{speaker,command:phrase})
    }
  }
  assert.equal(address('Friday was a nice day'),null)
})

test('provisional labels cannot fire before the endpoint or survive a resumed word or reset',async()=>{
  const starts=[],clips=[]
  let t=0
  const gate=new VoiceGate(clip=>clips.push(clip),()=>{},async(_,interrupt,signal)=>{
    starts.push({signal,t})
    return 'open calculator'
  })
  const feed=(count,voiced)=>{
    for(let i=0;i<count;i++){
      const samples=Float32Array.from({length:320},(_,j)=>voiced?.04*Math.sin(j*.13):0)
      gate.push(samples,t+=20)
    }
  }
  feed(14,true); feed(6,false)
  assert.equal(starts.length,1)
  assert.equal(clips.length,0)
  feed(10,true)
  assert.equal(starts[0].signal.aborted,true)
  feed(21,false)
  assert.equal(clips.length,1)
  assert.equal(await clips[0].candidate.text,'open calculator')
  assert.ok(starts[1].t<clips[0].endedAt+260)
  feed(16,true);feed(6,false);gate.reset()
  assert.equal(starts.at(-1).signal.aborted,true)
  feed(30,false);assert.equal(clips.length,1)
})

test('playout queues adjacent clips on one clock, cancels all and ignores late decode',async t=>{
  const nodes=[]
  class Output {
    currentTime=2
    async decodeAudioData(){return {duration:1.25,sampleRate:16000,getChannelData:()=>new Float32Array(20000)}}
    createBufferSource(){
      const node={connect(){},start(at){this.startAt=at},stop(){this.stopped=true},disconnect(){}}
      nodes.push(node)
      return node
    }
    close(){}
  }
  globalThis.AudioContext=Output
  globalThis.requestAnimationFrame=()=>1
  globalThis.cancelAnimationFrame=()=>{}
  t.after(()=>{delete globalThis.AudioContext;delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const playback=new VoicePlayout()
  const signal=new AbortController()
  const play=()=>playback.enqueue(new Blob(['fixture']),signal.signal,()=>{},()=>{},()=>assert.fail('stale end'))
  await play();await play()
  assert.deepEqual(nodes.map(n=>n.startAt),[2,3.25])
  const pending=play()
  playback.stop()
  await pending
  assert.equal(nodes.length,2)
  assert.ok(nodes.every(n=>n.stopped&&!n.onended))
  assert.equal(playback.size,0)
})

test('reminders keep commands inert, isolate IDs and preserve the active focus timer',()=>{
  const p=new PersonalTools()
  const run=(q,t=0)=>p.run(missionCommand(q).action,t)
  assert.equal(run('Remind me to close Calculator in two minutes'),'Reminder set.')
  assert.equal(run('Remind me in 30 seconds to take a break'),'Reminder set.')
  assert.equal(p.due(29999).length,0)
  assert.equal(p.due(30000)[0].id,2)
  assert.match(run('cancel reminder'),/number/)
  run('dismiss reminder',30000)
  assert.equal(p.reminders[0].title,'close Calculator')
  run('cancel reminder one')
  assert.equal(p.reminders.length,0)
  assert.match(run('Remind me to study in 99 hours'),/24 hours/)
  assert.equal(missionCommand('start a timer for 20 minutes').kind,'timer')
  assert.equal(personalCommand('tell me about stopwatches'),null)
  assert.deepEqual(personalCommand('complete task two'),{kind:'completeTask',index:2})
})

test('stopwatch accounts for paused time and world clocks use the chosen timezone',()=>{
  const p=new PersonalTools()
  const run=(q,t)=>p.run(personalCommand(q),t)
  run('start a stopwatch',0)
  run('lap',1450)
  run('pause stopwatch',3000)
  run('resume stopwatch',8000)
  assert.equal(p.time(8400),3400)
  assert.deepEqual(p.laps,[1450])
  run('reset stopwatch',9100)
  assert.equal(p.time(9300),0)
  assert.match(worldTime('hyderabad',new Date('2026-01-01T00:00:00Z')),/5:30/)
  assert.equal(personalCommand('time in unknown'),null)
})
