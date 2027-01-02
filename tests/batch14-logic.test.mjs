import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addBinarySigned,
  bstDelete,
  bstInorder,
  bstInsert,
  buildTruthTable,
  evaluateBoolean,
  findGridPath,
  kmapOrder,
  scheduleJobs,
  simulateCache,
  simulateDff,
  simulatePipeline,
  sortRace,
  twosComplement,
  verifySimplification,
} from '../src/studios/logic/engine.ts'

test('131/132/133/134: Boolean 8 rows, K-map equivalence, DFF reset & -5 = 11111011', () => {
  const rows = buildTruthTable('(A AND B) XOR C', ['A', 'B', 'C'])
  assert.equal(rows.length, 8)
  for (const r of rows) {
    assert.equal(r.out, (r.inputs.A && r.inputs.B) !== r.inputs.C)
  }
  assert.throws(() => evaluateBoolean('A AND UNKNOWN', {A: true}))
  assert.equal(kmapOrder(4).rows.length, 4)
  assert.equal(verifySimplification('(A AND B) OR (A AND NOT B)', 'A', ['A', 'B']), true)
  assert.deepEqual(simulateDff([1, 1, 0], [1, 0, 0]).map(s => s.q), ['0', '1', '0'])
  assert.equal(twosComplement(-5, 8), '11111011')
  const ov = addBinarySigned(127, 1, 8)
  assert.equal(ov.overflow, true)
  assert.equal(ov.carryOut, false)
})

test('135/136/137/138/139/140: pipeline load-use, cache locality, RR, sort race, Dijkstra & BST', () => {
  assert.equal(simulatePipeline([{op: 'LW', rd: 'x1'}, {op: 'ADD', rd: 'x2', rs1: 'x1'}], true).stalls, 1)
  assert.equal(simulatePipeline([{op: 'LW', rd: 'x1'}, {op: 'ADD', rd: 'x2', rs1: 'x1'}], false).stalls, 2)
  assert.ok(simulateCache([0, 4, 8, 12, 16, 20], 64, 16, 1).hits > simulateCache([0, 64, 128, 192], 64, 16, 1).hits)
  assert.equal(scheduleJobs([{id: 'P1', arrival: 0, burst: 4}], 'rr', 0).ok, false)
  assert.equal(scheduleJobs([{id: 'P1', arrival: 0, burst: 5}, {id: 'P2', arrival: 1, burst: 2}], 'sjf').ok, true)
  const race = sortRace([5, 3, 5, 1, 4])
  assert.deepEqual(race.insertion.sorted, [1, 3, 4, 5, 5])
  assert.deepEqual(race.merge.sorted, [1, 3, 4, 5, 5])
  // Weighted path goes around expensive center (weight 10)
  const path = findGridPath([[1, 10, 1], [1, 10, 1], [1, 1, 1]], [0, 0], [0, 2], 'dijkstra')
  assert.equal(path.found, true)
  assert.equal(path.cost, 6)
  // BST two-child root deletion preserves sorted invariant
  let root = null
  for (const v of [50, 30, 70, 20, 40, 60, 80]) root = bstInsert(root, v)
  assert.deepEqual(bstInorder(bstDelete(root, 50)), [20, 30, 40, 60, 70, 80])
})
