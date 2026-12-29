import test from 'node:test'
import assert from 'node:assert/strict'
import { ContextResolver, TaskOrchestrator } from '../src/orchestrator.ts'

test('ContextResolver resolves unique references and flags ambiguity', () => {
  const cr = new ContextResolver()
  cr.set({ kind: 'selection', id: 's1', label: 'i = C dV/dt', version: 1 })
  assert.equal(cr.resolve('this').status, 'resolved')
  cr.set({ kind: 'selection', id: 's2', label: 'V = I R', version: 1 })
  assert.equal(cr.resolve('this').status, 'ambiguous')
  assert.equal(cr.resolve('that file').status, 'missing')
})

test('Workflow 1 (coding demo): rejected patch leaves files untouched, email needs fresh approval', async () => {
  const files = { 'app.js': 'original' }
  let emailsSent = 0
  const orch = new TaskOrchestrator()
  const plan = {
    id: 'coding-demo',
    title: 'Note -> AI Handoff -> Patch -> Tests -> Email Draft',
    owner: 'jarvis',
    steps: [
      { id: 'note', title: 'Read fictional note', dependsOn: [], safeRead: true, run: async () => ({ ok: true, evidence: 'Note loaded' }), verify: () => true },
      { id: 'handoff', title: 'AI handoff', dependsOn: ['note'], requiresFreshApproval: true, externalSideEffect: true, run: async () => ({ ok: true, evidence: 'Draft prepared' }), verify: () => true },
      { id: 'patch', title: 'Apply patch', dependsOn: ['handoff'], requiresFreshApproval: true, undo: () => { files['app.js'] = 'original'; return { ok: true } }, run: async () => { files['app.js'] = 'patched'; return { ok: true, evidence: 'Patched' } }, verify: () => files['app.js'] === 'patched' },
      { id: 'tests', title: 'Run tests', dependsOn: ['patch'], requiresFreshApproval: true, run: async () => ({ ok: true, evidence: 'Tests passed' }), verify: () => true },
      { id: 'email', title: 'Submit email', dependsOn: ['tests'], requiresFreshApproval: true, externalSideEffect: true, run: async () => { emailsSent++; return { ok: true, evidence: 'Sent' } }, verify: () => emailsSent === 1 },
    ],
  }

  // Stop before patch approval -> file untouched, email never sent
  const r1 = await orch.execute(plan, {}, { approvals: { handoff: true } })
  assert.equal(r1.status, 'blocked')
  assert.equal(files['app.js'], 'original')
  assert.equal(emailsSent, 0)

  // Approve patch & tests, withhold email approval -> email still needs fresh independent approval!
  const r2 = await orch.execute(plan, {}, { approvals: { handoff: true, patch: true, tests: true } })
  assert.equal(r2.status, 'blocked')
  assert.equal(files['app.js'], 'patched')
  assert.equal(emailsSent, 0)

  // Undo local test step (no-op handler) or patch cleanly — verify tests step reports no undo handler safely
  assert.equal(orch.undoLastLocal().ok, false)
  assert.equal(orch.undoLastLocal().ok, true)
  assert.equal(files['app.js'], 'original')
})

test('Workflows 2 & 3 (study & search->share) + fault injection (retries, duplicate, checkpoint, external undo block)', async () => {
  const orch = new TaskOrchestrator()
  let readTries = 0
  let sends = 0

  const studyPlan = {
    id: 'study-flow',
    title: 'Slide -> Explain -> Similar -> Score -> Flashcard -> Schedule',
    owner: 'friday',
    steps: [
      { id: 'slide', title: 'Read slide', dependsOn: [], safeRead: true, run: async () => { readTries++; return readTries === 1 ? { ok: false, error: 'transient' } : { ok: true, evidence: 'Slide 3' } }, verify: () => true },
      { id: 'explain', title: 'Explain', dependsOn: ['slide'], run: async () => ({ ok: true, evidence: 'Explained' }), verify: () => true },
      { id: 'similar', title: 'Similar problem', dependsOn: ['explain'], optional: true, run: async () => ({ ok: true }), verify: () => true },
      { id: 'card', title: 'Save flashcard', dependsOn: ['explain'], run: async () => ({ ok: true, evidence: 'Saved' }), verify: () => true },
      { id: 'share', title: 'Send summary draft', dependsOn: ['card'], externalSideEffect: true, requiresFreshApproval: true, run: async () => { sends++; return { ok: true, evidence: 'Sent' } }, verify: () => sends === 1 },
    ],
  }

  const r = await orch.execute(studyPlan, {}, { approvals: { share: true }, skipOptional: ['similar'], eventKey: 'evt-1' })
  assert.equal(r.status, 'completed')
  assert.equal(readTries, 2) // safeRead retried once cleanly!
  assert.equal(sends, 1)

  // Duplicate event blocked
  assert.equal((await orch.execute(studyPlan, {}, { eventKey: 'evt-1' })).status, 'duplicate')

  // External send cannot be undone
  const undoRes = orch.undoLastLocal()
  assert.equal(undoRes.ok, false)
  assert.match(undoRes.reason, /cannot be undone/i)

  // Checkpoint strips approval/token fields & refuses expired restore + skips completed external step
  const cp = orch.checkpoint('study-flow', { slideId: 's3', approvalToken: 'SECRET_TOKEN' }, 5000, 1000)
  assert.equal('approvalToken' in cp.refs, false)
  assert.equal(orch.restoreCheckpoint(cp, 9999).ok, false)

  const orch2 = new TaskOrchestrator()
  assert.equal(orch2.restoreCheckpoint(cp, 1500).ok, true)
  await orch2.execute(studyPlan, {}, { approvals: {} })
  assert.equal(sends, 1) // never duplicated across restart!

  // Independent verification mismatch yields 'unknown'
  const badVerify = new TaskOrchestrator()
  const rv = await badVerify.execute({
    id: 'bad-v', title: 'Bad verify', owner: 'jarvis',
    steps: [{ id: 'click', title: 'Click submit', dependsOn: [], run: async () => ({ ok: true }), verify: () => false }],
  }, {})
  assert.equal(rv.status, 'failed')
  assert.equal(rv.statuses.click, 'unknown')
})

test('a timeout or interruption cannot repeat an uncertain effect, even after recovery',async()=>{
  let calls=0
  const plan={id:'demo',steps:[{id:'open',dependsOn:[],externalSideEffect:true,safeRead:true,timeoutMs:10,
    run:()=>{calls++;return new Promise(()=>{})},verify:()=>true}]}
  const session=new TaskOrchestrator()
  const first=session.execute(plan,{})
  assert.equal((await session.execute(plan,{})).status,'duplicate')
  assert.equal((await first).statuses.open,'unknown')
  assert.equal((await session.execute(plan,{})).status,'blocked')
  const recovered=new TaskOrchestrator()
  recovered.restoreCheckpoint(session.checkpoint('demo',{body:'private',fileId:'abc'}))
  assert.equal((await recovered.execute(plan,{})).status,'blocked')
  assert.equal(calls,1)
})
