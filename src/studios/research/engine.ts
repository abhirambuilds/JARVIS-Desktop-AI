// Batch 2 (111–120) — Major-Project Research Library engine.
// Pure local TypeScript: BibTeX/RIS/CSL-JSON parsing, citation graph, evidence cards,
// unit-safe comparison matrix, disagreement & gap detection, IEEE/APA formatting,
// report citation inspection, and portable XSS-safe evidence pack export.

export interface PaperRecord {
  id: string
  doi?: string
  title: string
  authors: string[]
  venue: string
  year: number
  kind: 'journal' | 'conference' | 'report'
  references: string[] // referenced paper IDs or DOIs
  method?: string
  dataset?: string
  condition?: string
  sourceHash?: string
  retrievedAt?: string
  rawFormat: 'bibtex' | 'ris' | 'csl' | 'manual'
}

export interface EvidenceCard {
  id: string
  paperId: string
  page: number
  coords: { x: number; y: number; w: number; h: number }
  quote: string
  claim: string
  metric?: string
  value?: number
  unit?: string
  condition?: string
  sourceHash: string
  confidence: 'verified' | 'tentative' | 'needs-review'
}

export interface CitationEdge {
  from: string
  to: string
  reason: 'reference-list' | 'citing-work' | 'one-hop-expansion'
}

export function normalizeDoi(raw?: string): string {
  if (!raw) return ''
  return raw.trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '').replace(/\s+/g, '')
}

function normTitle(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Prompt 111 — Deduplicate overlapping imports by DOI or normalized (title + year). */
export function mergePapers(existing: PaperRecord[], incoming: PaperRecord[]): {
  papers: PaperRecord[]
  added: number
  duplicates: number
} {
  const papers = [...existing]
  let added = 0
  let duplicates = 0
  for (const item of incoming) {
    const doi = normalizeDoi(item.doi)
    const tkey = `${normTitle(item.title)}::${item.year}`
    const dup = papers.some(p => (doi && normalizeDoi(p.doi) === doi) || `${normTitle(p.title)}::${p.year}` === tkey)
    if (dup) duplicates++
    else {
      papers.push({ ...item, ...(doi ? { doi } : {}) })
      added++
    }
  }
  return { papers, added, duplicates }
}

/** Prompt 111 — Parse BibTeX, RIS, or CSL-JSON; reject malformed records individually. */
export function parseBibliography(raw: string): { papers: PaperRecord[]; skipped: number } {
  const text = raw.trim()
  if (!text) return { papers: [], skipped: 0 }
  const papers: PaperRecord[] = []
  let skipped = 0

  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      for (let i = 0; i < list.length; i++) {
        const it = list[i]
        const year = Number(it?.issued?.['date-parts']?.[0]?.[0] ?? it?.year)
        if (!it || typeof it.title !== 'string' || !it.title.trim() || !Number.isInteger(year) || year < 1800) {
          skipped++; continue
        }
        const authors = Array.isArray(it.author)
          ? it.author.map((a: any) => typeof a === 'string' ? a : [a?.given, a?.family].filter(Boolean).join(' ').trim()).filter(Boolean)
          : []
        papers.push({
          id: String(it.id || `csl-${i + 1}`),
          doi: normalizeDoi(it.DOI ?? it.doi) || undefined,
          title: it.title.trim(),
          authors,
          venue: String(it['container-title'] ?? it.venue ?? '').trim(),
          year,
          kind: it.type === 'paper-conference' ? 'conference' : 'journal',
          references: Array.isArray(it.references) ? it.references.map(String) : [],
          rawFormat: 'csl',
        })
      }
      return { papers, skipped }
    } catch {
      return { papers: [], skipped: 1 }
    }
  }

  if (/^TY\s+-/m.test(text)) {
    for (const block of text.split(/\nER\s+-[^\n]*\n?/)) {
      if (!block.trim()) continue
      const getAll = (tag: string) => [...block.matchAll(new RegExp(`^${tag}\\s+-\\s*(.+)$`, 'gm'))].map(m => m[1].trim())
      const title = getAll('TI')[0] || getAll('T1')[0]
      const year = Number((getAll('PY')[0] || getAll('Y1')[0] || '').slice(0, 4))
      if (!title || !Number.isInteger(year) || year < 1800) { skipped++; continue }
      papers.push({
        id: getAll('ID')[0] || `ris-${papers.length + 1}`,
        doi: normalizeDoi(getAll('DO')[0]) || undefined,
        title,
        authors: getAll('AU'),
        venue: getAll('JO')[0] || getAll('T2')[0] || '',
        year,
        kind: (getAll('TY')[0] || '').toUpperCase() === 'CONF' ? 'conference' : 'journal',
        references: [],
        rawFormat: 'ris',
      })
    }
    return { papers, skipped }
  }

  // BibTeX entries
  const entries = text.match(/@[a-zA-Z]+\s*\{[\s\S]*?(?=\n@|\s*$)/g) ?? []
  if (!entries.length) return { papers: [], skipped: 1 }
  for (const entry of entries) {
    const head = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/.exec(entry)
    if (!head) { skipped++; continue }
    const field = (name: string) => {
      const m = new RegExp(`\\b${name}\\s*=\\s*(?:\\{([^}]*)\\}|"([^"]*)"|(\\d+))`, 'i').exec(entry)
      return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/\s+/g, ' ').trim()
    }
    const title = field('title')
    const year = Number(field('year'))
    if (!title || !Number.isInteger(year) || year < 1800) { skipped++; continue }
    const authors = field('author').split(/\s+and\s+/i).map(s => s.trim()).filter(Boolean)
    papers.push({
      id: head[2],
      doi: normalizeDoi(field('doi')) || undefined,
      title,
      authors,
      venue: field('journal') || field('booktitle') || '',
      year,
      kind: head[1].toLowerCase().includes('inproceedings') ? 'conference' : 'journal',
      references: field('references') ? field('references').split(',').map(s => s.trim()).filter(Boolean) : [],
      rawFormat: 'bibtex',
    })
  }
  return { papers, skipped }
}

/** Prompt 112 — Explicit DOI lookup with offline cache & zero fabricated authors. */
export async function lookupDoi(
  rawDoi: string,
  cache: Record<string, PaperRecord>,
  fetcher?: (doi: string) => Promise<Partial<PaperRecord> | null>,
  nowIso = new Date().toISOString(),
): Promise<{ ok: boolean; paper?: PaperRecord; source: 'offline-cache' | 'remote' | 'error'; error?: string }> {
  const doi = normalizeDoi(rawDoi)
  if (!/^10\.\d{4,9}\/[^\s]+$/.test(doi)) {
    return { ok: false, source: 'error', error: 'Invalid DOI format (expected 10.xxxx/...).' }
  }
  if (cache[doi]) return { ok: true, paper: cache[doi], source: 'offline-cache' }
  if (!fetcher) return { ok: false, source: 'error', error: 'Offline — DOI not in local library cache.' }
  try {
    const res = await fetcher(doi)
    if (!res || !res.title || !res.year) {
      return { ok: false, source: 'error', error: 'Metadata source returned no valid record.' }
    }
    const paper: PaperRecord = {
      id: res.id || doi.replace(/[^a-z0-9]/gi, '_'),
      doi,
      title: res.title,
      authors: Array.isArray(res.authors) ? res.authors : [],
      venue: res.venue || '',
      year: res.year,
      kind: res.kind || 'journal',
      references: res.references || [],
      retrievedAt: nowIso,
      rawFormat: 'csl',
    }
    return { ok: true, paper, source: 'remote' }
  } catch {
    return { ok: false, source: 'error', error: 'Metadata endpoint unavailable.' }
  }
}

/** Prompt 113 — Directed citation family tree handling cycles, disconnected nodes & coverage labels. */
export function buildCitationTree(papers: PaperRecord[], focusId: string): {
  cited: string[]
  citing: string[]
  edges: CitationEdge[]
  missingRefs: string[]
  hasCycle: boolean
} {
  const byId = new Map(papers.map(p => [p.id, p]))
  const edges: CitationEdge[] = []
  const missingRefs: string[] = []
  for (const p of papers) {
    for (const ref of p.references) {
      if (byId.has(ref)) edges.push({ from: p.id, to: ref, reason: 'reference-list' })
      else if (!missingRefs.includes(ref)) missingRefs.push(ref)
    }
  }
  const cited = edges.filter(e => e.from === focusId).map(e => e.to)
  const citing = edges.filter(e => e.to === focusId).map(e => e.from)
  // Cycle detection via DFS color marking
  const state = new Map<string, number>()
  let hasCycle = false
  const dfs = (id: string) => {
    state.set(id, 1)
    for (const e of edges) {
      if (e.from !== id) continue
      const st = state.get(e.to) ?? 0
      if (st === 1) { hasCycle = true; continue }
      if (st === 0) dfs(e.to)
    }
    state.set(id, 2)
  }
  for (const p of papers) if ((state.get(p.id) ?? 0) === 0) dfs(p.id)
  return { cited: [...new Set(cited)], citing: [...new Set(citing)], edges, missingRefs, hasCycle }
}

/** Prompt 114 — Evidence card jump validity check (flags modified source instead of jumping wrong). */
export function checkEvidenceValidity(card: EvidenceCard, currentSourceHashes: Record<string, string>): 'valid' | 'source-changed' | 'missing-source' {
  const hash = currentSourceHashes[card.paperId]
  if (!hash) return 'missing-source'
  return hash === card.sourceHash ? 'valid' : 'source-changed'
}

const UNIT_CONVERSIONS: Record<string, { base: string; scale: number }> = {
  '%': { base: 'ratio', scale: 0.01 },
  ratio: { base: 'ratio', scale: 1 },
  ms: { base: 's', scale: 0.001 },
  s: { base: 's', scale: 1 },
  ma: { base: 'A', scale: 0.001 },
  a: { base: 'A', scale: 1 },
  mv: { base: 'V', scale: 0.001 },
  v: { base: 'V', scale: 1 },
  f1: { base: 'f1', scale: 1 },
  db: { base: 'dB', scale: 1 },
}

/** Prompt 115 — Comparison matrix blocking misleading ranking across incompatible units. */
export function buildComparisonMatrix(cards: EvidenceCard[], metric: string): {
  rows: EvidenceCard[]
  comparable: boolean
  reason: string
} {
  const rows = cards.filter(c => (c.metric || '').toLowerCase() === metric.toLowerCase())
  const dims = new Set(rows.map(r => UNIT_CONVERSIONS[(r.unit || '').toLowerCase()]?.base ?? (r.unit || 'unknown')))
  const comparable = rows.length > 0 && dims.size === 1 && !dims.has('unknown')
  return {
    rows,
    comparable,
    reason: comparable ? 'Compatible units — sorting allowed.' : 'Incompatible or missing units — ranking blocked.',
  }
}

/** Prompt 116 — Distinguish real numeric conflict vs compatible conversion vs incomparable pair. */
export function detectDisagreements(cards: EvidenceCard[]): Array<{
  a: string
  b: string
  kind: 'conflict' | 'compatible-conversion' | 'incomparable'
  detail: string
}> {
  const out: Array<{ a: string; b: string; kind: 'conflict' | 'compatible-conversion' | 'incomparable'; detail: string }> = []
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const ca = cards[i], cb = cards[j]
      if (!ca.metric || ca.metric !== cb.metric || ca.value === undefined || cb.value === undefined) continue
      const ua = UNIT_CONVERSIONS[(ca.unit || '').toLowerCase()]
      const ub = UNIT_CONVERSIONS[(cb.unit || '').toLowerCase()]
      if (!ua || !ub || ua.base !== ub.base || (ca.condition && cb.condition && ca.condition !== cb.condition)) {
        out.push({ a: ca.id, b: cb.id, kind: 'incomparable', detail: 'Different units or experimental conditions.' })
        continue
      }
      const va = ca.value * ua.scale
      const vb = cb.value * ub.scale
      const rel = Math.abs(va - vb) / Math.max(Math.abs(va), Math.abs(vb), 1e-9)
      if (rel <= 0.02) {
        out.push({ a: ca.id, b: cb.id, kind: 'compatible-conversion', detail: `Agree within 2% after unit conversion (${ca.value} ${ca.unit} ≈ ${cb.value} ${cb.unit}).` })
      } else {
        out.push({ a: ca.id, b: cb.id, kind: 'conflict', detail: `Numeric conflict: ${ca.value} ${ca.unit} vs ${cb.value} ${cb.unit} under ${ca.condition || 'same condition'}.` })
      }
    }
  }
  return out
}

/** Prompt 117 — Unexplored method × dataset combinations scoped strictly to local library. */
export function findResearchGaps(papers: PaperRecord[], methods: string[], datasets: string[]): Array<{
  method: string
  dataset: string
  question: string
}> {
  const seen = new Set(papers.filter(p => p.method && p.dataset).map(p => `${p.method}::${p.dataset}`))
  const gaps: Array<{ method: string; dataset: string; question: string }> = []
  for (const m of methods) {
    for (const d of datasets) {
      if (!seen.has(`${m}::${d}`)) {
        gaps.push({
          method: m,
          dataset: d,
          question: `Within this imported collection, how does ${m} perform on ${d}?`,
        })
      }
    }
  }
  return gaps
}

/** Prompt 118 — Local IEEE and APA formatter with consistent numbering on reorder. */
export function formatBibliography(papers: PaperRecord[], style: 'ieee' | 'apa'): { entries: string[]; numberMap: Record<string, number> } {
  const numberMap: Record<string, number> = {}
  const entries = papers.map((p, idx) => {
    numberMap[p.id] = idx + 1
    const authors = p.authors.length ? p.authors.join(', ') : 'Unknown author'
    if (style === 'ieee') {
      return `[${idx + 1}] ${authors}, "${p.title}," ${p.venue || 'unpublished'}, ${p.year}.${p.doi ? ` doi:${p.doi}.` : ''}`
    }
    return `${authors} (${p.year}). ${p.title}. ${p.venue || 'Unpublished'}.${p.doi ? ` https://doi.org/${p.doi}` : ''}`
  })
  return { entries, numberMap }
}

/** Prompt 119 — Report citation inspector separating deterministic broken refs from claim checks. */
export function inspectReportCitations(reportText: string, papers: PaperRecord[], evidence: EvidenceCard[]): {
  brokenNumeric: number[]
  unusedIds: string[]
  unsourcedClaims: string[]
} {
  const usedIndices = new Set<number>()
  const brokenNumeric: number[] = []
  for (const m of reportText.matchAll(/\[(\d+)(?:\s*[-–]\s*(\d+))?\]/g)) {
    const start = Number(m[1])
    const end = m[2] ? Number(m[2]) : start
    if (end < start || start < 1 || end > papers.length) {
      brokenNumeric.push(start)
    } else {
      for (let i = start; i <= end; i++) usedIndices.add(i)
    }
  }
  const unusedIds = papers.filter((_, i) => !usedIndices.has(i + 1)).map(p => p.id)
  const linkedClaims = new Set(evidence.map(e => e.claim.toLowerCase()))
  const unsourcedClaims = [...reportText.matchAll(/\[CLAIM:\s*([^\]]+)\]/gi)]
    .map(m => m[1].trim())
    .filter(c => !linkedClaims.has(c.toLowerCase()))
  return { brokenNumeric: [...new Set(brokenNumeric)], unusedIds, unsourcedClaims }
}

function esc(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/** Prompt 120 — Portable defense evidence pack (excludes PDFs, unpublished notes & personal paths). */
export function exportDefensePackHtml(options: {
  title: string
  abstract: string
  papers: PaperRecord[]
  evidence: EvidenceCard[]
  style?: 'ieee' | 'apa'
}): string {
  const bib = formatBibliography(options.papers, options.style ?? 'ieee')
  const evHtml = options.evidence
    .map(e => `<div class="card"><strong>${esc(e.claim)}</strong><p>“${esc(e.quote)}”</p><small>Paper: ${esc(e.paperId)}, p.${e.page} · Confidence: ${esc(e.confidence)}</small></div>`)
    .join('\n')
  const bibHtml = bib.entries.map(line => `<li>${esc(line)}</li>`).join('\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(options.title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#111}.card{border:1px solid #cbd5e1;border-radius:6px;padding:10px;margin:8px 0}</style></head>
<body><h1>${esc(options.title)}</h1><p>${esc(options.abstract)}</p><h2>Evidence Index</h2>${evHtml || '<p>None selected.</p>'}<h2>References</h2><ol>${bibHtml}</ol><p><small>Source PDFs, unpublished notes and local absolute paths excluded by default.</small></p></body></html>`
}

export function createSampleLibrary(): { papers: PaperRecord[]; evidence: EvidenceCard[] } {
  const papers: PaperRecord[] = [
    { id: 'patel2024', doi: '10.1000/demo.101', title: 'Adaptive FOC for Induction Motors', authors: ['A. Patel', 'R. Nair'], venue: 'IEEE Trans. Demo', year: 2024, kind: 'journal', references: ['kumar2022'], method: 'FOC', dataset: 'LabBench-A', sourceHash: 'h1', rawFormat: 'manual' },
    { id: 'kumar2022', doi: '10.1000/demo.102', title: 'Sensorless Slip Estimation Baseline', authors: ['V. Kumar'], venue: 'Proc. ICEM Demo', year: 2022, kind: 'conference', references: [], method: 'EKF', dataset: 'LabBench-A', sourceHash: 'h2', rawFormat: 'manual' },
    { id: 'rao2025', title: 'Thermal Limits in Compact Inverters', authors: ['S. Rao'], venue: 'Power Electron. Demo', year: 2025, kind: 'journal', references: ['patel2024'], method: 'FOC', dataset: 'HighTemp-B', sourceHash: 'h3', rawFormat: 'manual' },
  ]
  const evidence: EvidenceCard[] = [
    { id: 'ev-1', paperId: 'patel2024', page: 4, coords: {x: 0.1, y: 0.2, w: 0.6, h: 0.1}, quote: 'Step settling time averaged 120 ms at nominal load.', claim: 'FOC settles faster at nominal load', metric: 'settling', value: 120, unit: 'ms', condition: 'nominal', sourceHash: 'h1', confidence: 'verified' },
    { id: 'ev-2', paperId: 'kumar2022', page: 7, coords: {x: 0.1, y: 0.3, w: 0.6, h: 0.1}, quote: 'Baseline response settled in 0.12 s under identical torque.', claim: 'EKF baseline matches settling time', metric: 'settling', value: 0.12, unit: 's', condition: 'nominal', sourceHash: 'h2', confidence: 'verified' },
  ]
  return { papers, evidence }
}

export function parseResearchVoice(text: string): { kind: string; value?: string } | null {
  const c = text.toLowerCase().replace(/[.,!?]+$/g, '').trim()
  if (/ieee/.test(c)) return { kind: 'style', value: 'ieee' }
  if (/apa/.test(c)) return { kind: 'style', value: 'apa' }
  if (/disagree|conflict/.test(c)) return { kind: 'disagreements' }
  if (/unexplored|none of these papers|gap/.test(c)) return { kind: 'gaps' }
  if (/evidence pack|defense pack/.test(c)) return { kind: 'export' }
  if (/need a source|citation inspector/.test(c)) return { kind: 'inspect' }
  return null
}
