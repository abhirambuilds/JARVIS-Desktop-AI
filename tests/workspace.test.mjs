import test from 'node:test'
import assert from 'node:assert/strict'
import {PanelGrab,aim,initialPanels} from '../src/workspace.ts'
const finger=(x,y,pinched=true)=>({x,y,pinched})
test('ten shuffled drops snap correctly and visible release commits',()=>{
  for(const lane of [.5,.77,.23,.77,.5,.23,.77,.23,.5,.77]){
    const g=new PanelGrab(),p=initialPanels()
    const sample=(x,pinch)=>g.update(p,'study',[finger(x,300,pinch)],1000,700,12)
    sample(220,false);sample(220,true);sample(lane*1000-16,true);sample(lane*1000,false)
    assert.equal(p.study.x,lane)
  }
})
test('lost hand restores the pre-grab layout and held reacquisition cannot grab',()=>{
  const g=new PanelGrab(),p=initialPanels()
  const frame=(...f)=>g.update(p,'study',f,1000,700,25)
  frame(finger(220,300,false));frame(finger(220,300));frame(finger(450,340))
  frame(finger(450,340),finger(550,340));frame(finger(430,310),finger(570,380))
  assert.ok(p.study.angle>0 && p.study.size>1)
  frame(finger(430,310))
  assert.deepEqual(p,initialPanels())
  frame(finger(630,350));assert.equal(g.active,undefined)
  p.study.locked=true
  frame(finger(100,100,false));frame(finger(100,100));assert.equal(g.active,undefined)
})
test('calibrated reach is mirrored and bounded',()=>{
  assert.equal(aim({x:50,y:50},'left',2,1000,800).x,0)
  assert.equal(aim({x:950,y:50},'right',2,1000,800).x,1000)
})
