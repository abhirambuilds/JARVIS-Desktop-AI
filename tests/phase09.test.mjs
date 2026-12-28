import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  BUILD_VOLUME_MM,
  convertDimensions,
  createSampleParts,
  formatDimension,
  MAX_FILE_BYTES,
  parseAsciiStl,
  parseBinaryStl,
  parseModelFile,
  parseObj,
} from '../src/phase09/mesh.ts'
import {
  cancelPrint,
  createSimState,
  estimatePrintJob,
  parseModelCommand,
  previewPrint,
  startSimulation,
  tickSimulation,
} from '../src/phase09/simulator.ts'

function encodeText(text) {
  return new TextEncoder().encode(text).buffer
}

function makeCubeTriangles(size) {
  const s = size
  const v = [
    [0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0],
    [0, 0, s], [s, 0, s], [s, s, s], [0, s, s],
  ]
  const quads = [
    [0, 3, 2, 1], // z=0 (-Z)
    [4, 5, 6, 7], // z=s (+Z)
    [0, 1, 5, 4], // y=0 (-Y)
    [2, 3, 7, 6], // y=s (+Y)
    [1, 2, 6, 5], // x=s (+X)
    [0, 4, 7, 3], // x=0 (-X)
  ]
  const tris = []
  for (const [a, b, c, d] of quads) {
    tris.push([v[a], v[b], v[c]], [v[a], v[c], v[d]])
  }
  return tris
}

function makeBinaryStl(triangles, headerText = 'JARVIS synthetic cube') {
  const buf = new ArrayBuffer(84 + triangles.length * 50)
  const bytes = new Uint8Array(buf)
  const header = new TextEncoder().encode(headerText)
  bytes.set(header.slice(0, 80), 0)
  const view = new DataView(buf)
  view.setUint32(80, triangles.length, true)
  let off = 84
  for (const tri of triangles) {
    off += 12 // normal zeroed (parser computes normals from geometry)
    for (const [x, y, z] of tri) {
      view.setFloat32(off, x, true)
      view.setFloat32(off + 4, y, true)
      view.setFloat32(off + 8, z, true)
      off += 12
    }
    off += 2 // attribute byte count
  }
  return buf
}

function makeAsciiStl(triangles) {
  const lines = ['solid cube']
  for (const tri of triangles) {
    lines.push('  facet normal 0 0 0', '    outer loop')
    for (const [x, y, z] of tri) {
      lines.push(`      vertex ${x} ${y} ${z}`)
    }
    lines.push('    endloop', '  endfacet')
  }
  lines.push('endsolid cube')
  return lines.join('\n')
}

test('built-in sample parts are valid, grounded, non-empty, and have positive volume', () => {
  const parts = createSampleParts()
  assert.equal(parts.length, 3)
  for (const part of parts) {
    assert.equal(part.source, 'sample')
    assert.ok(part.metrics.triangleCount > 20, `${part.name} triangles`)
    assert.ok(part.metrics.widthMm > 10 && part.metrics.depthMm > 10 && part.metrics.heightMm > 5, `${part.name} dims`)
    assert.ok(part.metrics.volumeMm3 > 1000, `${part.name} volume=${part.metrics.volumeMm3}`)
    // Verify grounded at y = 0 with finite coordinates.
    let minY = Infinity
    for (let i = 0; i < part.positions.length; i += 3) {
      assert.ok(Number.isFinite(part.positions[i]))
      assert.ok(Number.isFinite(part.positions[i + 1]))
      assert.ok(Number.isFinite(part.positions[i + 2]))
      if (part.positions[i + 1] < minY) minY = part.positions[i + 1]
    }
    assert.ok(Math.abs(minY) < 1e-4, `${part.name} minY=${minY}`)
  }
})

test('parses ASCII STL, binary STL (including solid-prefixed header), and OBJ with exact dimensions', () => {
  const cube = makeCubeTriangles(20)

  const ascii = parseAsciiStl(makeAsciiStl(cube), 'cube-ascii')
  assert.equal(ascii.ok, true)
  assert.equal(ascii.mesh.format, 'stl-ascii')
  assert.equal(ascii.mesh.metrics.triangleCount, 12)
  assert.ok(Math.abs(ascii.mesh.metrics.widthMm - 20) < 1e-3)
  assert.ok(Math.abs(ascii.mesh.metrics.depthMm - 20) < 1e-3)
  assert.ok(Math.abs(ascii.mesh.metrics.heightMm - 20) < 1e-3)
  assert.ok(Math.abs(ascii.mesh.metrics.volumeMm3 - 8000) < 1e-1)

  // Binary STL whose 80-byte header starts with "solid " must still parse as binary!
  const binBuf = makeBinaryStl(cube, 'solid binary header trap')
  const bin = parseModelFile('cube.stl', binBuf)
  assert.equal(bin.ok, true)
  assert.equal(bin.mesh.format, 'stl-binary')
  assert.equal(bin.mesh.metrics.triangleCount, 12)
  assert.ok(Math.abs(bin.mesh.metrics.volumeMm3 - 8000) < 1e-1)

  // Unit conversions (mm -> cm -> in).
  const inCm = convertDimensions(bin.mesh.metrics, 'cm')
  const inInches = convertDimensions(bin.mesh.metrics, 'in')
  assert.ok(Math.abs(inCm.width - 2.0) < 1e-4)
  assert.ok(Math.abs(inInches.width - 20 / 25.4) < 1e-4)
  assert.equal(formatDimension(25.4, 'in'), '1.00 in')
  assert.equal(formatDimension(25, 'cm'), '2.50 cm')
  assert.equal(formatDimension(25, 'mm'), '25.0 mm')

  // Wavefront OBJ with quad faces, v/vt/vn indices, negative indices, and ignored mtllib.
  const objText = [
    '# Synthetic 10x10x10 cube',
    'mtllib external-should-be-ignored.mtl',
    'v 0 0 0', 'v 10 0 0', 'v 10 10 0', 'v 0 10 0',
    'v 0 0 10', 'v 10 0 10', 'v 10 10 10', 'v 0 10 10',
    'f 1/1/1 4/2/1 3/3/1 2/4/1',
    'f 5//2 6//2 7//2 8//2',
    'f -8 -7 -3 -4',
    'f 3 4 8 7',
    'f 2 3 7 6',
    'f 1 5 8 4',
  ].join('\n')
  const obj = parseObj(objText, 'obj-cube')
  assert.equal(obj.ok, true)
  assert.equal(obj.mesh.format, 'obj')
  assert.equal(obj.mesh.metrics.triangleCount, 12)
  assert.ok(Math.abs(obj.mesh.metrics.widthMm - 10) < 1e-3)
  assert.ok(Math.abs(obj.mesh.metrics.heightMm - 10) < 1e-3)
  assert.ok(Math.abs(obj.mesh.metrics.volumeMm3 - 1000) < 1e-1)
})

test('rejects unsupported extensions, empty, truncated, oversized, and malformed files safely', () => {
  assert.equal(parseModelFile('job.gcode', encodeText('G28')).ok, false)
  assert.equal(parseModelFile('part.3mf', encodeText('PK')).ok, false)
  assert.equal(parseModelFile('empty.stl', new ArrayBuffer(0)).ok, false)
  assert.equal(parseModelFile('short.stl', new ArrayBuffer(40)).ok, false)

  // Oversized buffer rejected before parsing.
  assert.equal(parseModelFile('huge.stl', { byteLength: MAX_FILE_BYTES + 1 }).ok, false)

  // Truncated binary STL (declares 12 triangles, contains 1).
  const badBin = makeBinaryStl(makeCubeTriangles(10).slice(0, 1))
  new DataView(badBin).setUint32(80, 12, true)
  assert.equal(parseBinaryStl(badBin, 'truncated').ok, false)

  // Non-finite NaN coordinate in binary STL.
  const nanBuf = makeBinaryStl(makeCubeTriangles(10).slice(0, 1))
  new DataView(nanBuf).setFloat32(96, Number.NaN, true)
  assert.equal(parseBinaryStl(nanBuf, 'nan').ok, false)

  // Malformed OBJ with out-of-range face index.
  assert.equal(parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 99', 'bad-idx').ok, false)
  assert.equal(parseObj('v 0 NaN 0\nv 1 0 0\nv 0 1 0\nf 1 2 3', 'nan-obj').ok, false)
  assert.equal(parseObj('   \n  # comment only', 'empty-obj').ok, false)
})

test('voice commands, print estimation, oversized guard, simulation playback, and cancellation', () => {
  assert.deepEqual(parseModelCommand('sample part'), { kind: 'sample' })
  assert.deepEqual(parseModelCommand('Next part.'), { kind: 'next' })
  assert.deepEqual(parseModelCommand('rotate left'), { kind: 'rotate', deltaRad: -Math.PI / 4 })
  assert.deepEqual(parseModelCommand('rotate right'), { kind: 'rotate', deltaRad: Math.PI / 4 })
  assert.deepEqual(parseModelCommand('reset model'), { kind: 'reset' })
  assert.deepEqual(parseModelCommand('preview print'), { kind: 'preview' })
  assert.deepEqual(parseModelCommand('start simulation'), { kind: 'start' })
  assert.deepEqual(parseModelCommand('cancel print'), { kind: 'cancel' })
  assert.equal(parseModelCommand('send to physical printer'), null)

  const sample = createSampleParts()[0]
  const est = estimatePrintJob(sample.metrics, 1, { layerHeightMm: 0.2, infillPercent: 20 })
  assert.equal(est.layerCount, 50)
  assert.equal(est.fitsBuildVolume, true)
  assert.ok(est.estimatedGrams > 0 && est.estimatedFilamentMeters > 0)

  const idle = createSimState(est.layerCount)
  assert.equal(idle.isSimulated, true)
  assert.equal(idle.printerConnected, false)

  const preview = previewPrint(est)
  assert.equal(preview.status, 'preview')
  assert.equal(preview.isSimulated, true)
  assert.equal(preview.printerConnected, false)

  let sim = startSimulation(est)
  assert.equal(sim.status, 'simulating')
  sim = tickSimulation(sim, 3000, 9000)
  assert.equal(sim.status, 'simulating')
  assert.ok(sim.progress > 0.3 && sim.progress < 0.4)
  assert.ok(sim.currentLayer > 10 && sim.currentLayer < 25)

  const stopped = cancelPrint(sim)
  assert.equal(stopped.status, 'cancelled')
  assert.equal(stopped.cancelledAtLayer, sim.currentLayer)
  // Ticking a cancelled simulation must NOT advance progress.
  assert.deepEqual(tickSimulation(stopped, 5000, 9000), stopped)

  // Oversized part cannot start simulation.
  const hugeEst = estimatePrintJob({
    ...sample.metrics,
    widthMm: BUILD_VOLUME_MM.width + 20,
  }, 1)
  assert.equal(hugeEst.fitsBuildVolume, false)
  assert.equal(startSimulation(hugeEst).status, 'cancelled')

  // Completing simulation marks virtual completion explicitly.
  let run = startSimulation(est)
  run = tickSimulation(run, 10000, 9000)
  assert.equal(run.status, 'complete')
  assert.equal(run.progress, 1)
  assert.equal(run.printerConnected, false)
})

test('phase09 modules contain no networking, hardware access, or automatic file access', () => {
  const dir = path.resolve('src/phase09')
  const files = fs.readdirSync(dir)
  assert.ok(files.includes('ModelDesk.tsx'))
  const forbidden = [
    /\bfetch\s*\(/,
    /XMLHttpRequest/i,
    /\bWebSocket\b/i,
    /getUserMedia/i,
    /window\.jarvis/i,
    /navigator\.serial/i,
    /navigator\.usb/i,
    /node:fs/i,
    /\bspawn\s*\(/,
  ]
  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8')
    for (const pattern of forbidden) {
      assert.equal(pattern.test(content), false, `${file} matched forbidden pattern ${pattern}`)
    }
  }
  const source = fs.readFileSync(path.join(dir, 'ModelDesk.tsx'), 'utf8')
  assert.match(source, /export function ModelDesk\s*\(/)
})

test('invalid faces cannot inflate print dimensions alongside a valid triangle',()=>{
  const result=parseModelFile('mixed.obj', encodeText('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 200 0 0\nf 1 2 3\nf 1 2 4\n'))
  assert.equal(result.ok,false)
  assert.match(result.error,/zero-area/)
})
