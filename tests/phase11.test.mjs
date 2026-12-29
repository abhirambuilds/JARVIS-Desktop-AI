import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { DocumentSessionManager, makeSourceId } from '../src/doc-session.ts'
import { findOccurrences, parseNumber, parseReaderCommand } from '../src/doc-voice.ts'
import { studyWarnings } from '../src/study-checks.ts'

test('11.01 DocumentSessionManager keeps same-named files distinct with bookmarks, undo & back stack', () => {
  const mgr = new DocumentSessionManager()
  const a = mgr.open({ sourceId: makeSourceId('aaaa11112222', '111111'), grantId: 'g1', name: 'notes.pdf', format: 'pdf', pageCount: 12, sha256: 'aaaa11112222' })
  mgr.setPage(4)
  mgr.select({ text: 'i = C dV/dt', contextBefore: 'Ideal capacitor', contextAfter: '', page: 4 })
  mgr.addBookmark('Cap eq')
  mgr.select({ text: 'tau = R C', contextBefore: '', contextAfter: '', page: 4 })
  assert.equal(mgr.undoSelection()?.text, 'i = C dV/dt')

  const b = mgr.open({ sourceId: makeSourceId('bbbb33334444', '222222'), grantId: 'g2', name: 'notes.pdf', format: 'pdf', pageCount: 8, sha256: 'bbbb33334444' })
  assert.notEqual(a.sourceId, b.sourceId)
  assert.match(mgr.breadcrumb(b), /notes\.pdf \[bbbb33\] · Page 1 of 8/)
  mgr.setPage(6)
  assert.equal(mgr.goBack()?.page, 1)
  assert.equal(mgr.goBack()?.sourceId, a.sourceId)
  assert.equal(mgr.active()?.bookmarks.length, 1)
})

test('11.08 voice navigation parser handles pages, slides, occurrences, zoom & controls', () => {
  assert.deepEqual(parseReaderCommand('page six'), { kind: 'goto', page: 6 })
  assert.deepEqual(parseReaderCommand('slide 12'), { kind: 'goto', page: 12 })
  assert.deepEqual(parseReaderCommand('next slide'), { kind: 'next' })
  assert.deepEqual(parseReaderCommand('find capacitance'), { kind: 'find', query: 'capacitance' })
  assert.deepEqual(parseReaderCommand('second occurrence'), { kind: 'occurrence', index: 2 })
  assert.deepEqual(parseReaderCommand('explain this line'), { kind: 'explain' })
  assert.deepEqual(parseReaderCommand('read aloud'), { kind: 'readAloud' })
  assert.deepEqual(parseReaderCommand('previous source'), { kind: 'prevSource' })
  assert.deepEqual(parseReaderCommand('close notes'), { kind: 'closeNotes' })
  assert.equal(parseNumber('twenty three'), 23)
})

test('11.10 evaluates all 20 labeled selection fixtures (≥18/20 + uncertainty warnings)', () => {
  const fixtures = JSON.parse(fs.readFileSync(path.resolve('tests/fixtures/phase11-selections.json'), 'utf8'))
  assert.equal(fixtures.length, 20)
  let correct = 0
  let uncertainCaught = 0
  let uncertainTotal = 0

  for (const fx of fixtures) {
    if (fx.kind === 'scan-ocr' || fx.kind === 'formula-lost-exp') {
      uncertainTotal++
      const warnings = studyWarnings(fx.text, fx.context || '')
      if (warnings.length > 0) { uncertainCaught++; correct++ }
      continue
    }
    const res = findOccurrences(fx.pages, fx.query)
    if (fx.duplicate) {
      if (res.hits.length > 1 && /which occurrence/i.test(res.clarification)) correct++
    } else if (fx.expectedPage === null) {
      if (res.hits.length === 0) correct++
    } else if (res.hits.length === 1 && res.hits[0].page === fx.expectedPage) {
      correct++
    }
  }

  console.log(`PHASE11_SELECTIONS=${correct}/20 UNCERTAIN=${uncertainCaught}/${uncertainTotal}`)
  assert.ok(correct >= 18, `expected ≥18/20, got ${correct}/20`)
  assert.ok(uncertainCaught >= uncertainTotal - 1)
})
