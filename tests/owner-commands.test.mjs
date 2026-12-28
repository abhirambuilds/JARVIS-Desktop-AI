import test from 'node:test'
import assert from 'node:assert/strict'
import {TaskFlow} from '../src/tasks.ts'
import {deskAction} from '../src/desk-commands.ts'
import {speechPrefix} from '../src/speech-chunks.ts'
import {parseModelCommand} from '../src/phase09/simulator.ts'
import {stopCommand} from '../src/voice-gate.ts'

test('editor typing passes through, AI prompts still require a review',()=>{
  const f=new TaskFlow()
  f.opened('Notepad')
  assert.equal(f.turn('Type this A+B = 42.',false),undefined)
  f.opened('ChatGPT')
  assert.equal(f.turn('type this in Notepad, Hello',false),undefined)
  assert.equal(f.turn('type this prompt explain voltage',false).review.content,'explain voltage')
})
test('inline spoken recipient, subject and message are reviewed once',()=>{
  const f=new TaskFlow()
  assert.match(f.turn('draft a new email to ana dot lee at the rate example dot org',false).message,/subject/i)
  f.turn('Subject is lab results',false)
  const review=f.turn('Message is please review the data',false).review
  assert.deepEqual(review,{service:'Gmail',recipient:'ana.lee@example.org',subject:'lab results',content:'please review the data'})
  assert.ok(f.turn('yes confirm',false).task)
  assert.equal(f.turn('yes confirm',false).task,undefined)
})
test('unpunctuated replies emit multiple stable prefixes before the final event',()=>{
  const text=Array.from({length:47},(_,i)=>'word'+i).join(' ')
  let consumed='',count=0
  for(let i=1;i<=text.length;i++){
    const prefix=speechPrefix(text.slice(consumed.length,i),!consumed)
    if(prefix){count++;consumed+=prefix}
    assert.ok(text.startsWith(consumed))
  }
  assert.ok(count>=4)
  assert.ok(text.slice(consumed.length).split(' ').length<=10)
})
test('both agents support interruption and model inspection by voice',()=>{
  for(const speaker of ['jarvis','friday']){
    for(const phrase of ['Jarvis, stop!', 'stop, Friday.', 'Friday stop talking','stop speaking']){
      assert.ok(stopCommand(phrase,speaker),phrase)
    }
    assert.equal(stopCommand('stop turntable',speaker),false)
  }
  for(const phrase of ['show wireframe','previous part','zoom into model','start turntable','solid infill','fine layers']){
    assert.ok(deskAction(phrase),phrase)
    assert.ok(parseModelCommand(phrase),phrase)
  }
  assert.equal(deskAction('show keyboard commands'),'keyboard')
})
