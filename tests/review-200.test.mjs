import test from 'node:test'
import assert from 'node:assert/strict'
import {studioRequest} from '../src/studios/commands.ts'
import {readBuild,daysTo,validAttendance} from '../src/studios/session.ts'
import {scheduleJobs} from '../src/studios/logic/engine.ts'
import {dedupeEvents} from '../src/studios/semester/engine.ts'
import {activeSegmentAt} from '../src/studios/lectures/engine.ts'
import {secondOrderStep} from '../src/studios/englab/engine.ts'
import {parseDashboardRequest,detectNoticeChange} from '../src/studios/proactive/engine.ts'

test('studios only intercept direct, supported requests',()=>{
  assert.equal(studioRequest('lectures','Explain more simply'),null)
  assert.equal(studioRequest('research','Do not export evidence pack'),null)
  assert.equal(studioRequest('lectures','Please mark a doubt!'),'mark this as a doubt')
  assert.equal(studioRequest('englab','write a note about damping'),null)
})
test('build completion requires evidence for the current run',()=>{
  assert.equal(readBuild('100%'),null)
  assert.equal(readBuild('exit 0\nBuild started\nReview 99%'),null)
  assert.equal(readBuild('100%\r\nexit code 1'),1)
  assert.equal(readBuild('Process finished with exit code 0'),0)
})
test('real dates only, recurring event slots survive deduplication',()=>{
  assert.equal(daysTo('2026-02-29',new Date()),null)
  assert.equal(daysTo('2027-01-01',new Date(2026,11,31,23)),1)
  const e={uid:'course',start:'2026-01-01',title:'Lab'}
  assert.equal(dedupeEvents([e,e,{...e,start:'2026-01-08'}]).length,2)
  assert.equal(validAttendance({attended:11,total:10,target:75}),false)
})
test('copied notices keep time edits and dashboard verbs do not add widgets',()=>{
  assert.equal(detectNoticeChange('Exam 09:30','Exam 10:30'),true)
  assert.equal(detectNoticeChange('Exam 11 views','Exam 15 views'),false)
  assert.deepEqual(parseDashboardRequest('build me a dashboard for attendance'),['attendance'])
})
test('transcript boundaries select the next cue',()=>{
  const cues=[{start:0,end:3},{start:3,end:6}]
  assert.equal(activeSegmentAt(cues,3),1)
  assert.equal(activeSegmentAt(cues,6),-1)
})
test('round robin obeys arrivals during a slice and rejects nonterminating inputs',()=>{
  const a={id:'a',arrival:0,burst:4}
  assert.equal(scheduleJobs([a,a],'rr').ok,false)
  assert.equal(scheduleJobs([a],'rr',1e-13).ok,false)
  assert.equal(scheduleJobs([{...a,arrival:NaN}],'sjf').ok,false)
  assert.equal(scheduleJobs([{...a,arrival:1e10}],'rr').order[0].start,1e10)
  const jobs=[{id:'c',arrival:2,burst:1},{id:'b',arrival:1,burst:1},a]
  assert.deepEqual(scheduleJobs(jobs,'rr',2).order.map(x=>x.id),['a','b','c','a'])
})
test('2% settling time accounts for the slow pole and final overshoot',()=>{
  assert.ok(Math.abs(secondOrderStep(1,1).settlingSec-5.834)<.001)
  assert.ok(Math.abs(secondOrderStep(.5,1).settlingSec-8.076)<.001)
  assert.ok(secondOrderStep(2,1).settlingSec>14)
  assert.throws(()=>secondOrderStep(1,0),RangeError)
})

import {scanFolder,peekText} from '../src/studios/tools/files.ts'
import {sanitizeTabCollection} from '../src/studios/tools/engine.ts'

test('read-only scan strips root, checks content, respects exclusions and abort',async()=>{
  const make=(name,body)=>Object.defineProperty(new File([body],name),'webkitRelativePath',{value:'root/'+name})
  const fixtures=[make('a','aa'),make('b','ab'),make('folder/c','aa'),make('.git/x','aa')]
  const ctl=new AbortController()
  const result=await scanFolder(fixtures,['.git'],ctl.signal)
  assert.equal(result.savings,2)
  assert.deepEqual(result.duplicates,[['a','folder/c']])
  assert.equal(result.skipped,0)
  assert.equal(result.entries.length,3)
  const running=scanFolder(fixtures,[],ctl.signal)
  ctl.abort()
  await assert.rejects(running,{name:'AbortError'})
  await assert.rejects(peekText(make('bin','\x00')))
  assert.equal(await peekText(make('a','<img>')),'<img>')
})
test('URL collection strips basic credentials and token parameters',()=>{
  assert.deepEqual(sanitizeTabCollection(['https://a:b@example.org/path?token=ex#secret']).tabs,['https://example.org/path'])
})

import {classifyTrilingualApproval as decision} from '../src/i18n/trilingual-approval.ts'
test('mixed refusals, quotes and correction phrases never grant approval',()=>{
  for(const value of ['Yes వద్దు','Yes வேண்டாம்','"yes confirm"','Yes మార్చు','Yes, இன்னும்','Yes, but wait']){
    assert.notEqual(decision(value),'confirm')
  }
  for(const value of ['Yep, confirm it','Yes, confirm.', 'అవును', 'ஆம்'])assert.equal(decision(value),'confirm')
})

import {deskAction} from '../src/desk-commands.ts'
test('live Halo resolves exact label echoes without replaying unrelated commands',()=>{
  assert.equal(deskAction('Air canvas, Air canvas,',true),'gestureInk')
  assert.equal(deskAction('Air canvas, Air canvas,'),undefined)
  assert.equal(deskAction('Air canvas, Air keyboard',true),undefined)
  assert.equal(deskAction('Clear ink clear ink',true),undefined)
})

import {localizedDesktopCommand, mixedRefusal} from '../src/i18n/multilingual-commands.ts'
test('native desktop commands consume a whole request only',()=>{
  for (const input of ['కాలిక్యులేటర్ తెరువు','கால்குலேட்டரைத் திற','calculator open cheyyi','calculator open pannu']){
    assert.equal(localizedDesktopCommand(input),'open Calculator')
  }
  for (const input of ['Explain calculator open cheyyi','கால்குலேட்டரைத் திறக்காதே','కాలిక్యులేటర్ తెరువు వద్దు','calculator and gmail open pannu']){
    assert.equal(localizedDesktopCommand(input),null)
  }
  assert.ok(mixedRefusal('Open calculator வேண்டாம்'))
  assert.ok(mixedRefusal('Open calculator వద్దు'))
  assert.equal(localizedDesktopCommand('கட்டளைகளைக் காட்டு'),'show commands')
  assert.equal(localizedDesktopCommand('కమాండ్లు చూపించు'),'show commands')
  assert.equal(localizedDesktopCommand('கீழே ஸ்க்ரோல் செய்'),'scroll down')
})

test('both recognizer spellings of cancelled dismiss a pending review',()=>{
  for(const word of ['Cancel.', 'Cancelled.', 'Canceled.', 'Cancel it.'])assert.equal(decision(word),'cancel')
})
