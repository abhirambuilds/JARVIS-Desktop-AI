import test from 'node:test'
import assert from 'node:assert/strict'
import { ACCESSIBLE_GESTURE_MAP, analyzeChartTable, compareWindowSnapshots, parseCompilerDiagnostic, sanitizeRecordedWorkflow } from '../src/studios/showcase/engine.ts'

test('293-299: IDE error diff, chart uncertainty, window diff, workflow sanitizer & gesture map', () => {
  const ts = parseCompilerDiagnostic('src/voice.ts(42,5): error TS2345: Argument mismatch. curl http://bad')
  assert.equal(ts.kind, 'typescript')
  assert.equal(ts.line, 42)
  assert.equal(ts.unsafeCommandIgnored, true)

  const py = parseCompilerDiagnostic('Traceback\nFile "app.py", line 17, in run\n  x()\nValueError: bad int')
  assert.equal(py.kind, 'python')
  assert.equal(py.line, 17)

  const ch = analyzeChartTable([{ label: 'A', value: 10 }, { label: 'B', value: 25 }], 5, '1,250')
  assert.equal(ch.delta, 15)
  assert.equal(ch.truncatedAxisWarning, true)
  assert.equal(ch.decimalAmbiguityWarning, true)

  const diff = compareWindowSnapshots(
    [{ key: 'EE-301', value: 'R1' }, { key: 'OLD', value: 'R9' }],
    [{ key: 'EE-301', value: 'R2' }, { key: 'NEW', value: 'R3' }],
  )
  assert.equal(diff.changed.length, 1)
  assert.deepEqual(diff.removed, ['OLD'])
  assert.deepEqual(diff.added, ['NEW'])

  const wf = sanitizeRecordedWorkflow([
    { type: 'focus', target: 'Notes' },
    { type: 'keystroke', target: 'k' },
    { type: 'password', target: 'pw' },
    { type: 'approval', target: 'yes' },
  ])
  assert.equal(wf.kept.length, 1)
  assert.equal(wf.droppedCount, 3)
  assert.equal(ACCESSIBLE_GESTURE_MAP.open_palm_hold, 'stop')
})
