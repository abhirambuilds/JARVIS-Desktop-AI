import test from 'node:test'
import assert from 'node:assert/strict'
import {
  alignTeleprompter,
  analyzeRehearsalSpeech,
  buildDemoShotList,
  checkPitchBudget,
  mapSkillsToEvidence,
  threeWayMerge,
  validateResumeBullet,
} from '../src/studios/portfolio/engine.ts'

test('183-190: evidence bullets, skill gaps, WPM coach, teleprompter, pitch, 3-way merge & demo list', () => {
  assert.equal(validateResumeBullet('Improved latency 78%', [], new Set(['b1'])).ok, false)
  assert.equal(validateResumeBullet('Improved latency 78%', ['b1'], new Set(['b1'])).ok, true)
  assert.equal(validateResumeBullet('Improved latency 78%', ['deleted'], new Set(['b1'])).stale, true)

  const sk = mapSkillsToEvidence(['TypeScript', 'Kubernetes'], 'Used TypeScript and Python')
  assert.deepEqual(sk.matched, ['TypeScript'])
  assert.deepEqual(sk.gaps, ['Kubernetes'])

  const c = analyzeRehearsalSpeech('um one two three four five six', 6, 2)
  assert.equal(c.fillerCount, 1)
  assert.equal(c.speakingSec, 4)
  assert.equal(c.wpm, 105)

  assert.equal(alignTeleprompter(['Welcome everyone', 'Now look at the circuit diagram', 'Thank you'], 'look circuit diagram', 0), 1)
  assert.deepEqual(checkPitchBudget([{name: 'Intro', budgetSec: 20, actualSec: 25}]).overrunSegments, ['Intro'])
  assert.equal(threeWayMerge('a\nb', 'a\nours', 'a\ntheirs').conflict, true)
  assert.equal(threeWayMerge('a\nb', 'a\nours', 'a\nb').conflict, false)
  assert.deepEqual(buildDemoShotList([{name: 'Public', durationSec: 10}, {name: 'Bank', durationSec: 5, usesPrivateData: true}]).excluded, ['Bank'])
})
