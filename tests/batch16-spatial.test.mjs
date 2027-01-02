import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAudiencePayload,
  convertSketchesToFlowchart,
  evalSurfaceGradient,
  explodeAssembly,
  exportStaticSvg,
  jarvisArchitectureDiagram,
  replayWalkthroughAt,
  runStoryboardTour,
  stepParticles,
} from '../src/studios/spatial/engine.ts'

test('151/152/154/155: sketch flowchart undo, script-free SVG, frozen particles, grad(1,2)=(2,4)', () => {
  const fc = convertSketchesToFlowchart([{x: 0, y: 0, w: 100, h: 40, label: 'Start'}, {x: 200, y: 0, w: 100, h: 40, label: 'End'}], [{fromIdx: 0, toIdx: 1}])
  assert.equal(fc.nodes.length, 2)
  assert.equal(fc.edges.length, 1)
  assert.equal(fc.rawBackup[0].w, 100)

  const arch = jarvisArchitectureDiagram()
  const svg = exportStaticSvg([...arch.nodes, {id: 'x', label: '<script>bad</script>', x: 10, y: 10}], arch.edges)
  assert.doesNotMatch(svg, /<script>/)
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/)

  assert.deepEqual(stepParticles([{x: 0, y: 0}], {x: 10, y: 10}, false), [{x: 0, y: 0}])
  const g = evalSurfaceGradient('paraboloid', 1, 2)
  assert.equal(g.gx, 2)
  assert.equal(g.gy, 4)
})

test('156/158/159/160: zero-drift reassembly, deterministic seek, private-note isolation & tour skip', () => {
  const fused = explodeAssembly([{name: 'One', origin: [0, 0, 0]}], 1)
  assert.equal(fused.supported, false)
  const parts = [{name: 'A', origin: [0, 0, 0]}, {name: 'B', origin: [2, 0, 0]}]
  assert.deepEqual(explodeAssembly(parts, 0).positions.map(p => p.pos), [[0, 0, 0], [2, 0, 0]])

  const ev = [{t: 20, kind: 'note', payload: 'C'}, {t: 5, kind: 'stroke', payload: 'A'}, {t: 12, kind: 'link', payload: 'B'}]
  assert.deepEqual(replayWalkthroughAt(ev, 12).map(e => e.payload), ['A', 'B'])

  const aud = buildAudiencePayload({boardObjects: ['Box'], slideTitle: 'Demo', blanked: false, presenterNotes: 'SECRET', cameraActive: true, privateChat: ['x']})
  assert.doesNotMatch(JSON.stringify(aud), /SECRET|cameraActive|privateChat/)

  assert.deepEqual(runStoryboardTour([{id: 's1', title: '1', assetAvailable: true}, {id: 's2', title: '2', assetAvailable: false}]), {playable: ['s1'], skipped: ['s2']})
})
