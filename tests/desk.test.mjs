import test from 'node:test'
import assert from 'node:assert/strict'
import {deskAction,deskCommands} from '../src/desk-commands.ts'
import {Grip,homePose,project,fingertip} from '../src/hand-control.ts'

test('desk vocabulary is unambiguous and strict',()=>{
  for(const [key,phrases] of Object.entries(deskCommands))
    for(const phrase of phrases)assert.equal(deskAction(phrase.toLowerCase()),key)
  assert.equal(deskAction('just activate holo desk'),'halo')
  assert.equal(deskAction('do not activate halo desk'),undefined)
})
test('camera mapping, pinch hysteresis, drag, two-hand scaling and release',()=>{
  assert.deepEqual(project({x:.25,y:.5},800,600,1600,900),{x:400+400*(600/900),y:300})
  const hand=Array.from({length:21},(_,x)=>({x,y:0}))
  hand[4].x=3
  assert.equal(fingertip(hand,false).pinched,false)
  assert.equal(fingertip(hand,true).pinched,true)
  const g=new Grip(),p=homePose()
  const hold=(...xs)=>g.update(p,xs.map(x=>({x,y:100,pinched:true})),1000,600)
  hold(120);hold(220)
  assert.equal(p.x,.6)
  hold(300,500);hold(200,520)
  assert.equal(p.size,1.6)
  hold();hold(100)
  assert.equal(p.x,.6)
})

import {TaskFlow} from '../src/tasks.ts'

test('guide tolerates common speech variants without interpreting unrelated phrases',()=>{
  for(const text of ['show command','show comments','show me all the commands','show voice commands','display commands','show me the commands']){
    assert.equal(deskAction(text),'guide',text)
  }
  assert.equal(deskAction('never show commands'),undefined)
})

test('a task is shared only on one explicit confirmation',()=>{
  const tasks=new TaskFlow()
  tasks.opened('ChatGPT')
  assert.match(tasks.turn('type this prompt build a clock',false).message,/build a clock/)
  assert.equal(tasks.turn('Yes, confirm.',false).task.content,'build a clock')
  assert.equal(tasks.turn('yes',false).task,undefined)
  tasks.turn('Ask Claude to write tests',false)
  tasks.turn('cancel',false)
  assert.equal(tasks.turn('yes',false).task,undefined)
  tasks.turn('Ask ChatGPT to write tests',true)
  assert.equal(tasks.turn('confirm',false).task,undefined)
})

test('email draft asks for each field and uses the corrected version',()=>{
  const tasks=new TaskFlow()
  for(const text of ['draft an email','sam at example dot com','Exam','See you Monday','change the message to See you Friday']){
    assert.equal(tasks.turn(text,false).task,undefined)
  }
  assert.deepEqual(tasks.turn('yes',false).task,{service:'Gmail',recipient:'sam@example.com',subject:'Exam',content:'See you Friday'})
})
