import {test} from 'node:test'
import assert from 'node:assert/strict'
import {FocusClock,missionCommand,duration,percentile,skills} from '../src/mission.ts'
import {OrbitGesture} from '../src/orbit-gesture.ts'

test('All advertised skills round trip and keep task content literal',()=>{
  for(const [kind,title] of skills)assert.equal(missionCommand(title)?.kind,kind)
  assert.deepEqual(missionCommand('Please add task Open Calculator.'),{kind:'add',title:'Open Calculator'})
  assert.equal(missionCommand('Start a timer for 25 hours'),null)
  assert.equal(missionCommand('Start a timer for 0 seconds'),null)
  assert.equal(missionCommand('Set a timer for five minutes').ms,300000)
  assert.equal(missionCommand('Set a 15-minute timer.').ms,900000)
  assert.equal(missionCommand('what is a timer'),null)
})
test('Counting survives long gaps, pausing, resuming and duplicate start requests',()=>{
  const timer=new FocusClock()
  timer.run(missionCommand('start a study session'),5000)
  timer.run(missionCommand('take a break'),10000)
  assert.equal(duration(timer.left(10000)),'24:55')
  timer.run({kind:'pause'},10000)
  assert.equal(duration(timer.left(100000)),'24:55')
  timer.run({kind:'resume'},100000)
  assert.equal(timer.expire(1594999),false)
  assert.equal(timer.expire(1595000),true)
  assert.equal(timer.expire(1595001),false)
  assert.equal(percentile([300,2500,1100],.5),'1.10 s')
  assert.equal(percentile([],.9),'—')
})
test('Orbit reanchors after time gaps, lost hands, grip transitions and crossing',()=>{
  const o=new OrbitGesture()
  const p=(x,y=300)=>({x,y})
  const send=(t,...points)=>o.sample(points,1200,600,t)
  assert.equal(send(0,p(100)),null)
  assert.ok(send(60,p(150,350)).yaw<0)
  assert.equal(send(120,p(200),p(500)),null)
  const zoom=send(160,p(550),p(150))
  assert.equal(zoom.zoom,.75)
  assert.ok(Math.abs(zoom.roll)<1e-6)
  const twist=send(200,p(190),p(590,340))
  assert.ok(twist.roll>0&&twist.panX<0&&twist.panY>0)
  assert.equal(send(230,p(200),p(201)),null)
  assert.equal(send(250,p(300)),null)
  assert.equal(send(600,p(300)),null)
  assert.equal(send(620),null)
  assert.equal(send(640,p(350)),null)
})


import {convertUnits} from '../src/conversions.ts'
import {deskAction,deskCommands} from '../src/desk-commands.ts'
test('Engineering conversions are local, dimension-aware and preserve fractions',()=>{
  for(const [input,expected] of [
    ['Convert 72 km/h to m/s','20 meters per second'],
    ['Convert 5 miles to kilometers','8.04672 kilometers'],
    ['Convert 32 degrees Fahrenheit to Celsius','0 Celsius'],
    ['What is 180 degrees in radians?','3.14159265 radians'],
    ['Convert 2 kWh to joules','7200000 joules'],
    ['Convert 5 volts to millivolts','5000 millivolts'],
    ['Convert 2 feet to inches','24 inches'],
    ['convert 1000 grams to kilograms','1 kilograms']
  ])assert.ok(convertUnits(input)?.endsWith(expected+'.'),input)
  assert.match(convertUnits('5 volts to feet'),/different/)
  assert.equal(convertUnits('please open calculator'),null)
})
test('Gesture voice tool names resolve to their registered tools',()=>{
  for(const [action,phrases] of Object.entries(deskCommands)){
    if(action.startsWith('gesture'))for(const phrase of phrases)assert.equal(deskAction(phrase),action,phrase)
  }
  for(const cmd of ["They're Canvas.","They are canvas","Their canvas"]){
    assert.equal(deskAction(cmd,true),'gestureInk')
    assert.equal(deskAction(cmd),undefined)
  }
  assert.equal(deskAction('They are synced.',true),'gestureSynth')
  assert.equal(deskAction('Their mouse.',true),'gestureMouse')
  assert.equal(deskAction('Their mouse.'),undefined)
  assert.equal(deskAction('their computer'),undefined)
})
