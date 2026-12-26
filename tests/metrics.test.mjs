import test from 'node:test'
import assert from 'node:assert/strict'
import {createSample, summarize} from '../src/metrics.ts'

function series(misses=5) {
  const s=createSample('Scene', 1, 'High', false)
  s.system.push({cpu:22,usedGiB:12.5,plugged:true})
  s.frames=Array(100-misses).fill(33).concat(Array(misses).fill(34))
  return s
}
test('target includes frames at exactly 33 ms',()=>{
  const result=summarize(series())
  assert.equal(result.p95,33)
  assert.equal(result.within,95)
  assert.equal(result.status,'On target')
  assert.equal(summarize(series(6)).status,'Below target')
})
test('quick or incomplete runs cannot pass',()=>{
  assert.equal(summarize({...series(),quick:true}).status,'Quick')
  assert.equal(summarize({...series(),system:[]}).status,'Incomplete')
  assert.equal(summarize({...series(),engine:'CPU'}).status,'Incomplete')
  assert.equal(summarize({...series(),seconds:300}).status,'Incomplete')
})
test('timings use the full frame series and preserve raw order',()=>{
  const s=series()
  s.frames=[40,10,...Array(95).fill(10)]
  const result=summarize(s)
  assert.equal(result.fps,97)
  assert.equal(result.frames[0],40)
  assert.equal(result.total,97)
  assert.equal(result.tps,null)
})
