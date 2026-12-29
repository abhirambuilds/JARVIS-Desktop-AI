import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {verifyProblem} from '../src/quantity-tutor.ts'
const bank=JSON.parse(readFileSync(new URL('./fixtures/phase12-numericals.json',import.meta.url)))
test('Local checker computes values and units independently of the model',()=>{
  for(const item of bank.complete){
    const out=verifyProblem(item.question)
    assert.equal(out?.unit,item.unit,item.id)
    assert.ok(Math.abs(item.expected-out.value)<=item.tol*Math.max(1,Math.abs(item.expected)),item.id)
  }
  for(const item of bank.incomplete)assert.ok(verifyProblem(item.question)?.missing,item.id)
})
test('Changing quantities changes the calculation. Unsupported problems stay open.',()=>{
  assert.equal(verifyProblem('Kinetic energy of 0.5 kg at 6 m/s in J?').value,9)
  assert.equal(verifyProblem('Power for a 20 V source and 5 ohm resistor in W?').value,80)
  assert.equal(verifyProblem('A 4 uF capacitor has a linear rise from 2 V to 8 V over 3 ms. Find current in mA.').value,8)
  assert.equal(verifyProblem('Find kinetic energy of 2 kg and 3 kg at 5 m/s'),null)
  assert.equal(verifyProblem('Find kinetic energy of 2 kg at 5 m/s in N'),null)
  assert.equal(verifyProblem('Explain a feedback loop.'),null)
})
