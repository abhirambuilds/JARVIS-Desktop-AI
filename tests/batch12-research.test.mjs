import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCitationTree,
  buildComparisonMatrix,
  checkEvidenceValidity,
  createSampleLibrary,
  detectDisagreements,
  exportDefensePackHtml,
  findResearchGaps,
  formatBibliography,
  inspectReportCitations,
  lookupDoi,
  mergePapers,
  parseBibliography,
} from '../src/studios/research/engine.ts'

test('111/112: BibTeX/RIS/CSL parse, dedupe keeps different years distinct, DOI rejects invalid & offline', async () => {
  const bib = `@article{p1, title={Motor Control}, author={A. One and B. Two}, journal={IEEE Demo}, year={2024}, doi={10.1000/abc}}
@article{p2, title={Motor Control}, author={A. One}, journal={IEEE Demo}, year={2025}}
@bad{broken`
  const r = parseBibliography(bib)
  assert.equal(r.papers.length, 2)
  assert.equal(r.skipped, 1)
  const merged = mergePapers(r.papers, r.papers)
  assert.equal(merged.added, 0)
  assert.equal(merged.duplicates, 2)

  const ris = `TY  - CONF\nTI  - Slip Study\nAU  - C. Three\nPY  - 2023\nER  -\n`
  assert.equal(parseBibliography(ris).papers[0].kind, 'conference')

  const badDoi = await lookupDoi('not-a-doi', {})
  assert.equal(badDoi.ok, false)
  const okDoi = await lookupDoi('https://doi.org/10.1000/xyz', {}, async d => ({title: 'Found', authors: ['X'], year: 2026}))
  assert.equal(okDoi.ok, true)
  assert.equal(okDoi.source, 'remote')
  const cached = await lookupDoi('10.1000/xyz', {'10.1000/xyz': okDoi.paper})
  assert.equal(cached.source, 'offline-cache')
})

test('113/114/115/116/117: cycle tree, source invalidation, unit block, numeric conflict & gap closure', () => {
  const papers = [
    {id: 'a', title: 'A', authors: [], venue: '', year: 2024, kind: 'journal', references: ['b', 'missing'], method: 'FOC', dataset: 'D1', rawFormat: 'manual'},
    {id: 'b', title: 'B', authors: [], venue: '', year: 2023, kind: 'journal', references: ['a'], method: 'EKF', dataset: 'D2', rawFormat: 'manual'},
  ]
  const tree = buildCitationTree(papers, 'a')
  assert.equal(tree.hasCycle, true)
  assert.deepEqual(tree.cited, ['b'])
  assert.deepEqual(tree.citing, ['b'])
  assert.deepEqual(tree.missingRefs, ['missing'])

  const card = {id: 'e1', paperId: 'a', page: 2, coords: {x: 0, y: 0, w: 1, h: 1}, quote: 'q', claim: 'c', metric: 'm', value: 100, unit: 'ms', condition: 'nom', sourceHash: 'h1', confidence: 'verified'}
  assert.equal(checkEvidenceValidity(card, {a: 'h1'}), 'valid')
  assert.equal(checkEvidenceValidity(card, {a: 'changed'}), 'source-changed')

  const {evidence} = createSampleLibrary()
  assert.equal(buildComparisonMatrix(evidence, 'settling').comparable, true)
  const mixed = [...evidence, {...evidence[0], id: 'e3', unit: 'dB'}]
  assert.equal(buildComparisonMatrix(mixed, 'settling').comparable, false)
  assert.equal(detectDisagreements(evidence)[0].kind, 'compatible-conversion')
  assert.equal(detectDisagreements([evidence[0], {...evidence[0], id: 'e4', value: 300}])[0].kind, 'conflict')

  const gaps0 = findResearchGaps(papers, ['FOC', 'EKF'], ['D1', 'D2'])
  assert.equal(gaps0.length, 2)
  const gaps1 = findResearchGaps([...papers, {id: 'c', title: 'C', authors: [], venue: '', year: 2025, kind: 'journal', references: [], method: 'FOC', dataset: 'D2', rawFormat: 'manual'}], ['FOC', 'EKF'], ['D1', 'D2'])
  assert.equal(gaps1.length, 1)
})

test('118/119/120: IEEE/APA reorder numbering, broken ref inspector & XSS-safe defense pack', () => {
  const {papers, evidence} = createSampleLibrary()
  const ieee = formatBibliography(papers, 'ieee')
  assert.match(ieee.entries[0], /^\[1\]/)
  const reordered = formatBibliography([...papers].reverse(), 'ieee')
  assert.equal(reordered.numberMap[papers[2].id], 1)

  const audit = inspectReportCitations('See [1] and [9]. [CLAIM: Unverified note]', papers, evidence)
  assert.deepEqual(audit.brokenNumeric, [9])
  assert.deepEqual(audit.unsourcedClaims, ['Unverified note'])
  assert.ok(audit.unusedIds.includes('kumar2022'))

  const pack = exportDefensePackHtml({title: '<script>x</script>', abstract: 'Safe', papers, evidence})
  assert.doesNotMatch(pack, /<script>/)
  assert.match(pack, /Source PDFs, unpublished notes and local absolute paths excluded/)
})
