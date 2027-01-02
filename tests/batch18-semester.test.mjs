import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeTaskDependencies,
  classesNeededForTarget,
  computeWeightedGrade,
  dedupeEvents,
  extractSyllabusDeadlines,
  findCampusRoute,
  findCommonSlot,
  totalMergedMinutes,
  weekRotation,
} from '../src/studios/semester/engine.ts'

test('171-180: B-week, 7/10@80%->5, grades, ambiguous syllabus, accessible route, deps, slot & merge', () => {
  assert.equal(weekRotation(new Date(2027, 0, 4), new Date(2027, 0, 11)), 'B')
  assert.equal(dedupeEvents([{uid: '1', start: 'a', title: 'X'}, {uid: '1', start: 'a', title: 'X'}]).length, 1)
  assert.equal(classesNeededForTarget(7, 10, 80).needed, 5)
  assert.equal(classesNeededForTarget(7, 10, 100).impossible, true)
  assert.equal(computeWeightedGrade([{score: 50, weight: 1}, {score: 90, weight: 1}], true).weightedAvg, 90)
  assert.equal(extractSyllabusDeadlines('HW1: 03/04/2027')[0].ambiguous, true)
  assert.equal(findCampusRoute([{from: 'L1', to: 'L2', minutes: 4, accessible: false}, {from: 'L1', to: 'L2', minutes: 7, accessible: true}], 'L1', 'L2', true).minutes, 7)
  assert.equal(analyzeTaskDependencies([{id: 'A', deps: ['B'], done: false}, {id: 'B', deps: ['A'], done: false}]).hasCycle, true)
  assert.deepEqual(findCommonSlot([[[540, 600]], [[570, 630]]], 540, 720, 40), [630, 670])
  assert.equal(totalMergedMinutes([[60, 120], [90, 150], [200, 260]]), 150)
})
