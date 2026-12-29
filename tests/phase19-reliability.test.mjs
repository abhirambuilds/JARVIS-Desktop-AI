import test from 'node:test'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { TelemetryRing } from '../src/telemetry.ts'
import { RoutineEngine } from '../src/routines.ts'
import { DocumentSessionManager } from '../src/doc-session.ts'
import { evaluateWithUnits } from '../src/engineering-math.ts'
import { ContextResolver, TaskOrchestrator } from '../src/orchestrator.ts'
import { fromFEN, perft } from '../src/games/chess.ts'
import { ApprovalEngine } from '../src/approval.ts'

test('Phase 19.01/19.04/19.09 mixed workload soak keeps bounded memory and measures median/p95', async () => {
  const ring = new TelemetryRing(100)
  const routines = new RoutineEngine()
  const docs = new DocumentSessionManager()
  const ctx = new ContextResolver()
  const approvals = new ApprovalEngine()

  docs.open({ grantId: 'g1', sourceId: 'doc-a', name: 'notes.pdf', format: 'pdf', pageCount: 20 })
  ctx.set({ kind: 'selection', id: 's1', label: 'i = C dV/dt', version: 1 })

  // 200 mixed cycles: routine parse, math check, doc jump, context resolve, approval replay block
  for (let i = 0; i < 200; i++) {
    const t0 = performance.now()
    const m = routines.matchUtterance(i % 2 === 0 ? 'electric vehicles on Google' : 'same thing on YouTube')
    assert.equal(m.kind, 'routine')
    const res = evaluateWithUnits('10 uF * 2 V / 2 ms', 'mA')
    assert.equal(res.formatted, '10 mA')
    docs.setPage((i % 20) + 1)
    assert.equal(ctx.resolve('this').status, 'resolved')
    ring.record('mixed-cycle', performance.now() - t0, true)
  }

  // Telemetry ring strictly caps retention at 100 samples (no unbounded growth)
  assert.equal(ring.samples.length, 100)
  const stats = ring.summary('mixed-cycle')
  assert.equal(stats.failureCount, 0)
  assert.ok(stats.p95Ms < 50, `Expected fast warm local cycle, got p95=${stats.p95Ms}ms`)

  // Approval replay & untrusted source defense check
  const req = approvals.request({ actionType: 'ai_prompt', target: 'ChatGPT', parameters: { prompt: 'hi' }, summary: 'Share hi?' })
  assert.equal(approvals.respond('yes confirm', { source: 'document', expectedId: req.id }).outcome, 'untrusted_source')
  assert.equal(approvals.respond('yes confirm', { source: 'user_voice', expectedId: req.id }).outcome, 'approved')
  assert.notEqual(approvals.respond('yes confirm', { source: 'user_voice', expectedId: req.id }).outcome, 'approved')

  // Orchestrator stop / stale callback drop
  const orch = new TaskOrchestrator()
  const slow = orch.execute({
    id: 'slow', title: 'Slow', owner: 'jarvis',
    steps: [{ id: 's1', title: 'Wait', dependsOn: [], run: () => new Promise(r => setTimeout(() => r({ ok: true }), 80)), verify: () => true }],
  }, {})
  orch.stop()
  const stopped = await slow
  assert.equal(stopped.status, 'cancelled')

  // Chess PERFT sanity latency
  const tc = performance.now()
  assert.equal(perft(fromFEN(), 2), 400)
  const chessMs = performance.now() - tc
  console.log(`PHASE19_SOAK mixedMedian=${stats.medianMs}ms mixedP95=${stats.p95Ms}ms chessPerft2=${chessMs.toFixed(2)}ms`)
})

test('separate speech and text samples, correct even median, finite values and reset',()=>{
  const ring=new TelemetryRing()
  ring.record('voice-audio',3000);ring.record('voice-audio',1000)
  ring.record('voice-text',200);ring.record('voice-text',NaN)
  assert.equal(ring.summary('voice-audio').medianMs,2000)
  assert.equal(ring.summary('voice-text').failureCount,1)
  ring.clear()
  assert.equal(ring.summary().count,0)
})
