export type MeshUnit = 'mm' | 'cm' | 'in'

export type Vec3 = { x: number; y: number; z: number }

export type MeshMetrics = {
  triangleCount: number
  widthMm: number
  depthMm: number
  heightMm: number
  volumeMm3: number
  surfaceAreaMm2: number
  centerMm: Vec3
}

export type ParsedMesh = {
  id: string
  name: string
  source: 'sample' | 'file'
  format: 'sample' | 'stl-ascii' | 'stl-binary' | 'obj'
  /** Grounded centered positions in mm, Y-up (right-handed for Three.js). Length = triangleCount * 9. */
  positions: Float32Array
  /** Flat triangle normals aligned with positions. Length = triangleCount * 9. */
  normals: Float32Array
  metrics: MeshMetrics
  description?: string
}

export type ParseResult =
  | { ok: true; mesh: ParsedMesh }
  | { ok: false; error: string }

export const MAX_FILE_BYTES = 16 * 1024 * 1024
export const MAX_TRIANGLES = 250_000
export const MAX_VERTICES = 750_000
export const BUILD_VOLUME_MM = { width: 220, depth: 220, height: 250 }

export const UNIT_FACTORS: Record<MeshUnit, number> = {
  mm: 1,
  cm: 0.1,
  in: 1 / 25.4,
}

export function formatDimension(mm: number, unit: MeshUnit): string {
  const value = mm * UNIT_FACTORS[unit]
  const digits = unit === 'in' ? 2 : unit === 'cm' ? 2 : 1
  return `${value.toFixed(digits)} ${unit}`
}

export function convertDimensions(metrics: MeshMetrics, unit: MeshUnit): {
  width: number
  depth: number
  height: number
  unit: MeshUnit
} {
  const f = UNIT_FACTORS[unit]
  return {
    width: metrics.widthMm * f,
    depth: metrics.depthMm * f,
    height: metrics.heightMm * f,
    unit,
  }
}

export function extensionOf(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase()
  const idx = trimmed.lastIndexOf('.')
  return idx >= 0 ? trimmed.slice(idx) : ''
}

function finalizeGeometry(
  rawCoords: number[],
  id: string,
  name: string,
  source: 'sample' | 'file',
  format: ParsedMesh['format'],
  description?: string,
): ParseResult {
  const triCount = rawCoords.length / 9
  if (triCount === 0 || !Number.isInteger(triCount)) {
    return { ok: false, error: 'Model contains no valid triangles.' }
  }
  if (triCount > MAX_TRIANGLES) {
    return { ok: false, error: `Model exceeds triangle limit (${MAX_TRIANGLES.toLocaleString()}).` }
  }

  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (let i = 0; i < rawCoords.length; i += 3) {
    const x = rawCoords[i]
    const y = rawCoords[i + 1]
    const z = rawCoords[i + 2]
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return { ok: false, error: 'Model contains invalid non-finite vertex coordinates.' }
    }
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (z < minZ) minZ = z
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
    if (z > maxZ) maxZ = z
  }

  const widthMm = maxX - minX
  const heightMm = maxY - minY
  const depthMm = maxZ - minZ
  if (widthMm <= 0 && heightMm <= 0 && depthMm <= 0) {
    return { ok: false, error: 'Model geometry is degenerate (zero size).' }
  }
  if (Math.max(widthMm, heightMm, depthMm) > 10000) {
    return { ok: false, error: 'Model dimensions exceed 10,000 mm safety limit.' }
  }

  const cx = minX + widthMm / 2
  const cz = minZ + depthMm / 2
  const baseY = minY

  const positions = new Float32Array(rawCoords.length)
  const normals = new Float32Array(rawCoords.length)
  let signedVolume6 = 0
  let surfaceArea = 0
  let invalidFace = false

  for (let t = 0; t < rawCoords.length; t += 9) {
    const ax = rawCoords[t] - cx
    const ay = rawCoords[t + 1] - baseY
    const az = rawCoords[t + 2] - cz
    const bx = rawCoords[t + 3] - cx
    const by = rawCoords[t + 4] - baseY
    const bz = rawCoords[t + 5] - cz
    const dx = rawCoords[t + 6] - cx
    const dy = rawCoords[t + 7] - baseY
    const dz = rawCoords[t + 8] - cz

    positions[t] = ax
    positions[t + 1] = ay
    positions[t + 2] = az
    positions[t + 3] = bx
    positions[t + 4] = by
    positions[t + 5] = bz
    positions[t + 6] = dx
    positions[t + 7] = dy
    positions[t + 8] = dz

    // Edge vectors AB and AD
    const ux = bx - ax
    const uy = by - ay
    const uz = bz - az
    const vx = dx - ax
    const vy = dy - ay
    const vz = dz - az

    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const nLen = Math.hypot(nx, ny, nz)
    if (source === 'file' && (!Number.isFinite(nLen) || nLen <= 1e-10)) {
      invalidFace = true
    }
    surfaceArea += 0.5 * nLen
    const invLen = nLen > 1e-10 ? 1 / nLen : 0
    const fnx = nx * invLen
    const fny = ny * invLen
    const fnz = nz * invLen

    normals[t] = fnx
    normals[t + 1] = fny
    normals[t + 2] = fnz
    normals[t + 3] = fnx
    normals[t + 4] = fny
    normals[t + 5] = fnz
    normals[t + 6] = fnx
    normals[t + 7] = fny
    normals[t + 8] = fnz

    // Signed tetrahedron volume relative to origin (a . (b x d) / 6).
    const crossX = by * dz - bz * dy
    const crossY = bz * dx - bx * dz
    const crossZ = bx * dy - by * dx
    signedVolume6 += ax * crossX + ay * crossY + az * crossZ
  }

  if (invalidFace && surfaceArea !== 0) {
    return {ok:false,error:'Model contains a degenerate or zero-area face. Repair the mesh before importing.'}
  }
  if (surfaceArea === 0) {
    return { ok: false, error: 'Model geometry has no nonzero-area faces.' }
  }

  return {
    ok: true,
    mesh: {
      id,
      name: name.trim().slice(0, 64) || 'Part',
      source,
      format,
      positions,
      normals,
      metrics: {
        triangleCount: triCount,
        widthMm,
        depthMm,
        heightMm,
        volumeMm3: Math.abs(signedVolume6) / 6,
        surfaceAreaMm2: surfaceArea,
        centerMm: { x: 0, y: heightMm * 0.5, z: 0 },
      },
      description,
    },
  }
}

/** Convert Z-up CAD coordinates (STL convention) into Three.js Y-up coordinates. */
function zUpToYUp(x: number, y: number, z: number): [number, number, number] {
  return [x, z, -y]
}

export function parseBinaryStl(buffer: ArrayBuffer, name: string, id = 'stl-bin'): ParseResult {
  if (buffer.byteLength < 84) {
    return { ok: false, error: 'Binary STL file is too short.' }
  }
  if (buffer.byteLength > MAX_FILE_BYTES) {
    return { ok: false, error: `File exceeds ${MAX_FILE_BYTES / (1024 * 1024)} MiB limit.` }
  }
  const view = new DataView(buffer)
  const triCount = view.getUint32(80, true)
  if (triCount === 0) {
    return { ok: false, error: 'Binary STL contains zero triangles.' }
  }
  if (triCount > MAX_TRIANGLES) {
    return { ok: false, error: `STL exceeds triangle limit (${MAX_TRIANGLES.toLocaleString()}).` }
  }
  const expectedBytes = 84 + triCount * 50
  if (buffer.byteLength !== expectedBytes) {
    return { ok: false, error: 'Binary STL size does not match its triangle count.' }
  }
  const coords = new Array<number>(triCount * 9)
  let ptr = 0
  for (let i = 0; i < triCount; i++) {
    const base = 84 + i * 50 + 12 // skip 12-byte stored normal
    for (let v = 0; v < 3; v++) {
      const off = base + v * 12
      const x = view.getFloat32(off, true)
      const y = view.getFloat32(off + 4, true)
      const z = view.getFloat32(off + 8, true)
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        return { ok: false, error: 'Binary STL contains non-finite coordinates.' }
      }
      const [rx, ry, rz] = zUpToYUp(x, y, z)
      coords[ptr++] = rx
      coords[ptr++] = ry
      coords[ptr++] = rz
    }
  }
  return finalizeGeometry(coords, id, name, 'file', 'stl-binary')
}

export function parseAsciiStl(text: string, name: string, id = 'stl-ascii'): ParseResult {
  const coords: number[] = []
  const facetRe = /vertex\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g
  let match: RegExpExecArray | null
  while ((match = facetRe.exec(text)) !== null) {
    const x = Number(match[1])
    const y = Number(match[2])
    const z = Number(match[3])
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return { ok: false, error: 'ASCII STL contains invalid vertex coordinates.' }
    }
    const [rx, ry, rz] = zUpToYUp(x, y, z)
    coords.push(rx, ry, rz)
    if (coords.length / 9 > MAX_TRIANGLES) {
      return { ok: false, error: `STL exceeds triangle limit (${MAX_TRIANGLES.toLocaleString()}).` }
    }
  }
  if (coords.length === 0) {
    return { ok: false, error: 'ASCII STL contains no readable triangles.' }
  }
  if (coords.length % 9 !== 0) {
    return { ok: false, error: 'ASCII STL has incomplete triangle facet data.' }
  }
  return finalizeGeometry(coords, id, name, 'file', 'stl-ascii')
}

export function parseStl(buffer: ArrayBuffer, name: string, id = 'stl'): ParseResult {
  if (buffer.byteLength === 0) {
    return { ok: false, error: 'STL file is empty.' }
  }
  if (buffer.byteLength > MAX_FILE_BYTES) {
    return { ok: false, error: `File exceeds ${MAX_FILE_BYTES / (1024 * 1024)} MiB limit.` }
  }
  // Check exact binary STL length first (some binary STLs put "solid " in the 80-byte header).
  if (buffer.byteLength >= 84) {
    const triCount = new DataView(buffer).getUint32(80, true)
    if (triCount > 0 && triCount <= MAX_TRIANGLES && 84 + triCount * 50 === buffer.byteLength) {
      return parseBinaryStl(buffer, name, id)
    }
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
  if (/^\s*solid\b/i.test(text) && /\bfacet\b/i.test(text)) {
    return parseAsciiStl(text, name, id)
  }
  return { ok: false, error: 'Invalid or corrupted STL file.' }
}

export function parseObj(text: string, name: string, id = 'obj'): ParseResult {
  if (!text.trim()) {
    return { ok: false, error: 'OBJ file is empty.' }
  }
  const verts: number[] = []
  const coords: number[] = []
  const lines = text.split(/\r?\n/)

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const raw = lines[lineIdx].trim()
    if (!raw || raw.startsWith('#')) continue
    const parts = raw.split(/\s+/)
    const cmd = parts[0]

    if (cmd === 'v') {
      if (parts.length < 4) {
        return { ok: false, error: `Malformed vertex at OBJ line ${lineIdx + 1}.` }
      }
      const x = Number(parts[1])
      const y = Number(parts[2])
      const z = Number(parts[3])
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        return { ok: false, error: `Invalid coordinate at OBJ line ${lineIdx + 1}.` }
      }
      verts.push(x, y, z)
      if (verts.length / 3 > MAX_VERTICES) {
        return { ok: false, error: `OBJ exceeds vertex limit (${MAX_VERTICES.toLocaleString()}).` }
      }
    } else if (cmd === 'f') {
      if (parts.length < 4) {
        return { ok: false, error: `Malformed face at OBJ line ${lineIdx + 1}.` }
      }
      const vertexCount = verts.length / 3
      const faceIndices: number[] = []
      for (let i = 1; i < parts.length; i++) {
        const token = parts[i].split('/')[0]
        const rawIdx = Number(token)
        if (!Number.isInteger(rawIdx) || rawIdx === 0) {
          return { ok: false, error: `Invalid face index at OBJ line ${lineIdx + 1}.` }
        }
        const resolved = rawIdx > 0 ? rawIdx - 1 : vertexCount + rawIdx
        if (resolved < 0 || resolved >= vertexCount) {
          return { ok: false, error: `Out-of-range face index at OBJ line ${lineIdx + 1}.` }
        }
        faceIndices.push(resolved)
      }
      // Fan-triangulate polygon faces cleanly.
      for (let i = 1; i < faceIndices.length - 1; i++) {
        const a = faceIndices[0] * 3
        const b = faceIndices[i] * 3
        const c = faceIndices[i + 1] * 3
        coords.push(
          verts[a], verts[a + 1], verts[a + 2],
          verts[b], verts[b + 1], verts[b + 2],
          verts[c], verts[c + 1], verts[c + 2],
        )
        if (coords.length / 9 > MAX_TRIANGLES) {
          return { ok: false, error: `OBJ exceeds triangle limit (${MAX_TRIANGLES.toLocaleString()}).` }
        }
      }
    }
    // Intentionally ignore mtllib/usemtl/vt/vn/o/g/s — never load external files.
  }

  return finalizeGeometry(coords, id, name, 'file', 'obj')
}

export function parseModelFile(fileName: string, buffer: ArrayBuffer, id?: string): ParseResult {
  if (!fileName.trim()) {
    return { ok: false, error: 'Missing file name.' }
  }
  if (buffer.byteLength === 0) {
    return { ok: false, error: 'Selected file is empty.' }
  }
  if (buffer.byteLength > MAX_FILE_BYTES) {
    return { ok: false, error: `File exceeds ${MAX_FILE_BYTES / (1024 * 1024)} MiB limit.` }
  }
  const ext = extensionOf(fileName)
  const baseName = fileName.replace(/^.*[\\/]/, '').replace(/\.(stl|obj)$/i, '') || 'Imported part'
  const meshId = id ?? `file-${Date.now().toString(36)}`
  if (ext === '.stl') {
    return parseStl(buffer, baseName, meshId)
  }
  if (ext === '.obj') {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
    return parseObj(text, baseName, meshId)
  }
  return {
    ok: false,
    error: `Unsupported file format "${ext || 'unknown'}". Import a local .stl or .obj file.`,
  }
}

// === Original built-in procedural engineering sample parts (zero external assets) ===

function pushTri(coords: number[], a: Vec3, b: Vec3, c: Vec3): void {
  coords.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
}

function pushQuad(coords: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
  pushTri(coords, a, b, c)
  pushTri(coords, a, c, d)
}

function pushBox(coords: number[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  const p000 = { x: x0, y: y0, z: z0 }
  const p100 = { x: x1, y: y0, z: z0 }
  const p110 = { x: x1, y: y1, z: z0 }
  const p010 = { x: x0, y: y1, z: z0 }
  const p001 = { x: x0, y: y0, z: z1 }
  const p101 = { x: x1, y: y0, z: z1 }
  const p111 = { x: x1, y: y1, z: z1 }
  const p011 = { x: x0, y: y1, z: z1 }
  pushQuad(coords, p001, p101, p111, p011) // front (+Z)
  pushQuad(coords, p100, p000, p010, p110) // back (-Z)
  pushQuad(coords, p011, p111, p110, p010) // top (+Y)
  pushQuad(coords, p000, p100, p101, p001) // bottom (-Y)
  pushQuad(coords, p101, p100, p110, p111) // right (+X)
  pushQuad(coords, p000, p001, p011, p010) // left (-X)
}

function buildGearRing(): ParsedMesh {
  const coords: number[] = []
  const teeth = 12
  const segs = teeth * 4
  const innerR = 12
  const rootR = 19.5
  const tipR = 24
  const height = 10

  const outerRadius = (i: number) => {
    const phase = i % 4
    return phase === 1 || phase === 2 ? tipR : rootR
  }

  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs
    const a0 = (i / segs) * Math.PI * 2
    const a1 = (next / segs) * Math.PI * 2
    const r0 = outerRadius(i)
    const r1 = outerRadius(next)

    const ib0 = { x: Math.cos(a0) * innerR, y: 0, z: Math.sin(a0) * innerR }
    const ib1 = { x: Math.cos(a1) * innerR, y: 0, z: Math.sin(a1) * innerR }
    const it0 = { x: Math.cos(a0) * innerR, y: height, z: Math.sin(a0) * innerR }
    const it1 = { x: Math.cos(a1) * innerR, y: height, z: Math.sin(a1) * innerR }

    const ob0 = { x: Math.cos(a0) * r0, y: 0, z: Math.sin(a0) * r0 }
    const ob1 = { x: Math.cos(a1) * r1, y: 0, z: Math.sin(a1) * r1 }
    const ot0 = { x: Math.cos(a0) * r0, y: height, z: Math.sin(a0) * r0 }
    const ot1 = { x: Math.cos(a1) * r1, y: height, z: Math.sin(a1) * r1 }

    // Top, bottom, outer tooth wall, inner bore wall (outward winding)
    pushQuad(coords, it0, ot0, ot1, it1)
    pushQuad(coords, ib0, ib1, ob1, ob0)
    pushQuad(coords, ob0, ob1, ot1, ot0)
    pushQuad(coords, ib1, ib0, it0, it1)
  }

  const res = finalizeGeometry(
    coords,
    'sample-gear-ring',
    'Orbital Gear Ring',
    'sample',
    'sample',
    '12-tooth ring gear test part with central bore (48 × 48 × 10 mm).',
  )
  if (!res.ok) throw new Error(res.error)
  return res.mesh
}

function buildCalibrationBracket(): ParsedMesh {
  const coords: number[] = []
  // Base plate (50 x 6 x 32)
  pushBox(coords, -25, 25, 0, 6, -16, 16)
  // Upright wall (50 x 30 x 6) along back edge
  pushBox(coords, -25, 25, 6, 36, -16, -10)
  // Side gusset ribs
  for (const [x0, x1] of [[-25, -20], [20, 25]]) {
    const a = { x: x0, y: 6, z: -10 }
    const b = { x: x0, y: 6, z: 12 }
    const c = { x: x0, y: 28, z: -10 }
    const d = { x: x1, y: 6, z: -10 }
    const e = { x: x1, y: 6, z: 12 }
    const f = { x: x1, y: 28, z: -10 }
    pushTri(coords, a, c, b) // left face
    pushTri(coords, d, e, f) // right face
    pushQuad(coords, b, c, f, e) // sloped hypotenuse
  }
  // Small calibration step block on front center
  pushBox(coords, -8, 8, 6, 13, 2, 16)

  const res = finalizeGeometry(
    coords,
    'sample-bracket',
    'Calibration Bracket',
    'sample',
    'sample',
    'L-bracket with gusset ribs and dimensional step (50 × 32 × 36 mm).',
  )
  if (!res.ok) throw new Error(res.error)
  return res.mesh
}

function buildSensorPod(): ParsedMesh {
  const coords: number[] = []
  const sides = 6
  const layers = [
    { y: 0, outer: 21, inner: 13 },
    { y: 5, outer: 21, inner: 13 },
    { y: 6, outer: 18, inner: 13 },
    { y: 22, outer: 15.5, inner: 11.5 },
    { y: 28, outer: 12.5, inner: 9 },
  ]

  for (let l = 0; l < layers.length - 1; l++) {
    const low = layers[l]
    const high = layers[l + 1]
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides
      const a0 = (i / sides) * Math.PI * 2
      const a1 = (next / sides) * Math.PI * 2

      const ol0 = { x: Math.cos(a0) * low.outer, y: low.y, z: Math.sin(a0) * low.outer }
      const ol1 = { x: Math.cos(a1) * low.outer, y: low.y, z: Math.sin(a1) * low.outer }
      const oh0 = { x: Math.cos(a0) * high.outer, y: high.y, z: Math.sin(a0) * high.outer }
      const oh1 = { x: Math.cos(a1) * high.outer, y: high.y, z: Math.sin(a1) * high.outer }

      const il0 = { x: Math.cos(a0) * low.inner, y: low.y, z: Math.sin(a0) * low.inner }
      const il1 = { x: Math.cos(a1) * low.inner, y: low.y, z: Math.sin(a1) * low.inner }
      const ih0 = { x: Math.cos(a0) * high.inner, y: high.y, z: Math.sin(a0) * high.inner }
      const ih1 = { x: Math.cos(a1) * high.inner, y: high.y, z: Math.sin(a1) * high.inner }

      pushQuad(coords, ol0, ol1, oh1, oh0) // outer wall
      pushQuad(coords, il1, il0, ih0, ih1) // inner wall
      if (l === 0) pushQuad(coords, il0, il1, ol1, ol0) // bottom ring cap
      if (l === layers.length - 2) pushQuad(coords, ih0, oh0, oh1, ih1) // top ring cap
    }
  }

  const res = finalizeGeometry(
    coords,
    'sample-sensor-pod',
    'Hex Sensor Pod',
    'sample',
    'sample',
    'Tapered hexagonal enclosure shroud with base flange (42 × 36 × 28 mm).',
  )
  if (!res.ok) throw new Error(res.error)
  return res.mesh
}

export function createSampleParts(): ParsedMesh[] {
  return [buildGearRing(), buildCalibrationBracket(), buildSensorPod()]
}
