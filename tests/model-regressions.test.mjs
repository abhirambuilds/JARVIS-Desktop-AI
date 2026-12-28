import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BUILD_VOLUME_MM,
  MAX_FILE_BYTES,
  MAX_TRIANGLES,
  parseAsciiStl,
  parseBinaryStl,
  parseModelFile,
  parseObj,
  parseStl,
} from '../src/phase09/mesh.ts'
import {
  cancelPrint,
  estimatePrintJob,
  previewPrint,
  startSimulation,
  tickSimulation,
} from '../src/phase09/simulator.ts'

function makeBinStl(triangles, headerText = 'regression') {
  const buf = new ArrayBuffer(84 + triangles.length * 50)
  new Uint8Array(buf).set(new TextEncoder().encode(headerText).slice(0, 80), 0)
  const view = new DataView(buf)
  view.setUint32(80, triangles.length, true)
  let off = 84
  for (const tri of triangles) {
    off += 12
    for (const [x, y, z] of tri) {
      view.setFloat32(off, x, true)
      view.setFloat32(off + 4, y, true)
      view.setFloat32(off + 8, z, true)
      off += 12
    }
    off += 2
  }
  return buf
}

test('wrong headers, garbage bytes, and truncated STL/OBJ files fail safely', () => {
  // Random garbage bytes with .stl extension.
  const garbage = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 1, 2, 3, 4]).buffer
  assert.equal(parseModelFile('garbage.stl', garbage).ok, false)

  // Text file claiming .stl extension without facet keyword.
  assert.equal(parseModelFile('fake.stl', new TextEncoder().encode('solid fake\nhello world\nendsolid').buffer).ok, false)

  // Binary STL header starts with "solid " AND body is valid binary -> succeeds.
  const validSolidHeaderBin = makeBinStl([[[0, 0, 0], [10, 0, 0], [0, 10, 0]]], 'solid NOT ascii!')
  const okRes = parseStl(validSolidHeaderBin, 'solid-bin')
  assert.equal(okRes.ok, true)
  assert.equal(okRes.mesh.format, 'stl-binary')

  // Binary STL claiming triangle limit + 1 with tiny payload -> rejected immediately.
  const overLimit = new ArrayBuffer(84)
  new DataView(overLimit).setUint32(80, MAX_TRIANGLES + 1, true)
  const overRes = parseBinaryStl(overLimit, 'too-many')
  assert.equal(overRes.ok, false)
  assert.match(overRes.error, /limit/i)

  // Binary STL claiming 0 triangles.
  const zeroTri = new ArrayBuffer(84)
  new DataView(zeroTri).setUint32(80, 0, true)
  assert.equal(parseBinaryStl(zeroTri, 'zero').ok, false)

  // Oversized file buffer rejected.
  assert.equal(parseModelFile('giant.obj', { byteLength: MAX_FILE_BYTES + 1 }).ok, false)

  // ASCII STL truncated mid-facet (2 vertices instead of 3).
  const truncatedAscii = 'solid t\n facet normal 0 0 0\n  outer loop\n   vertex 0 0 0\n   vertex 1 0 0\n  endloop\n endfacet\nendsolid'
  assert.equal(parseAsciiStl(truncatedAscii, 'trunc').ok, false)
})

test('negative OBJ indices, zero indices, degenerate faces, and extreme dimensions', () => {
  // Valid negative relative indices (referencing last 3 vertices).
  const negValid = 'v 0 0 0\nv 10 0 0\nv 0 10 0\nf -3 -2 -1'
  const okNeg = parseObj(negValid, 'neg-ok')
  assert.equal(okNeg.ok, true)
  assert.equal(okNeg.mesh.metrics.triangleCount, 1)

  // Out-of-range negative index and zero index MUST fail.
  assert.equal(parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf -99 -2 -1', 'neg-oob').ok, false)
  assert.equal(parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 0 1 2', 'zero-idx').ok, false)

  // Completely coincident degenerate triangle (0,0,0 -> 0,0,0 -> 0,0,0) rejected.
  const zeroSize = parseObj('v 0 0 0\nv 0 0 0\nv 0 0 0\nf 1 2 3', 'zero-size')
  assert.equal(zeroSize.ok, false)

  // A line segment has length but no printable surface.
  const collinear = parseObj('v 0 0 0\nv 5 0 0\nv 10 0 0\nf 1 2 3', 'collinear')
  assert.equal(collinear.ok, false)
  assert.match(collinear.error, /no nonzero-area faces/i)

  // Extreme dimensions: > 10,000 mm MUST be rejected.
  const huge = parseObj('v 0 0 0\nv 10001 0 0\nv 0 10 0\nf 1 2 3', 'huge-mm')
  assert.equal(huge.ok, false)
  assert.match(huge.error, /10,000 mm/i)

  // Off-origin shifted tiny valid part grounds cleanly at y = 0.
  const shifted = parseObj('v 500 -300 400\nv 500.5 -300 400\nv 500 -299.5 400\nf 1 2 3', 'micro')
  assert.equal(shifted.ok, true)
  let minY = Infinity
  for (let i = 1; i < shifted.mesh.positions.length; i += 3) {
    if (shifted.mesh.positions[i] < minY) minY = shifted.mesh.positions[i]
  }
  assert.ok(Math.abs(minY) < 1e-6)
})

test('simulator cancellation, restart, and oversized-part protection', () => {
  const normalMetrics = {
    triangleCount: 12,
    widthMm: 40,
    depthMm: 40,
    heightMm: 20,
    volumeMm3: 32000,
    surfaceAreaMm2: 6400,
    centerMm: { x: 0, y: 10, z: 0 },
  }
  const est = estimatePrintJob(normalMetrics, 1, { layerHeightMm: 0.2, infillPercent: 20 })
  assert.equal(est.fitsBuildVolume, true)

  // Start -> advance -> cancel -> tick (must NOT move) -> cancel again (idempotent).
  let sim = startSimulation(est)
  sim = tickSimulation(sim, 4500, 9000)
  assert.equal(sim.status, 'simulating')
  const midLayer = sim.currentLayer
  const cancelled = cancelPrint(sim)
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.cancelledAtLayer, midLayer)
  assert.deepEqual(tickSimulation(cancelled, 4000, 9000), cancelled)
  assert.equal(cancelPrint(cancelled).cancelledAtLayer, midLayer)

  // Restart after cancellation starts fresh from layer 0 and completes cleanly.
  let restarted = startSimulation(est)
  assert.equal(restarted.status, 'simulating')
  assert.equal(restarted.progress, 0)
  assert.equal(restarted.currentLayer, 0)
  assert.equal(restarted.cancelledAtLayer, null)
  restarted = tickSimulation(restarted, 9500, 9000)
  assert.equal(restarted.status, 'complete')
  assert.equal(restarted.isSimulated, true)
  assert.equal(restarted.printerConnected, false)

  // Oversized along X, Y, or Z (including via scale factor) is blocked in preview AND start.
  for (const [label, metrics, scale] of [
    ['width>220', { ...normalMetrics, widthMm: BUILD_VOLUME_MM.width + 0.1 }, 1],
    ['depth>220', { ...normalMetrics, depthMm: BUILD_VOLUME_MM.depth + 0.1 }, 1],
    ['height>250', { ...normalMetrics, heightMm: BUILD_VOLUME_MM.height + 0.1 }, 1],
    ['scaled>220', { ...normalMetrics, widthMm: 120 }, 2.0],
  ]) {
    const bigEst = estimatePrintJob(metrics, scale)
    assert.equal(bigEst.fitsBuildVolume, false, label)
    assert.equal(previewPrint(bigEst).status, 'cancelled', `preview ${label}`)
    assert.equal(startSimulation(bigEst).status, 'cancelled', `start ${label}`)
  }
})
