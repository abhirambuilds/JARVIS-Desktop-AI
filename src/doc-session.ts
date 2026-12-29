// Shared document session manager for Phase 11 (PDF/PPTX Reading Desk + Live Note).
// Assigns stable content-derived sourceIds so two files with the same filename never collide.

export interface SelectionBounds {
  x: number
  y: number
  w: number
  h: number
}

export interface DocSelection {
  text: string
  contextBefore: string
  contextAfter: string
  figureCaption?: string
  page: number
  bounds?: SelectionBounds
  ocrUncertain?: boolean
  createdAt: number
}

export interface DocBookmark {
  id: string
  sourceId: string
  page: number
  label: string
  quote?: string
  createdAt: number
}

export interface DocumentRecord {
  sourceId: string
  grantId: string
  name: string
  format: 'pdf' | 'pptx' | 'ppt'
  pageCount: number
  revision: number
  sha256: string
  page: number
  zoom: number
  rotation: 0 | 90 | 180 | 270
  scrollTop: number
  selection: DocSelection | null
  selectionUndo: DocSelection[]
  bookmarks: DocBookmark[]
}

export interface CitationJump {
  sourceId: string
  page: number
  quote?: string
  bounds?: SelectionBounds
}

export function makeSourceId(sha256: string, salt = ''): string {
  const clean = String(sha256 || '').toLowerCase().slice(0, 12) || 'transient'
  return salt ? `doc-${clean}-${salt.slice(0, 6)}` : `doc-${clean}`
}

export class DocumentSessionManager {
  private docs = new Map<string, DocumentRecord>()
  private activeId: string | null = null
  private backStack: { sourceId: string; page: number }[] = []

  open(input: {
    sourceId: string
    grantId: string
    name: string
    format: 'pdf' | 'pptx' | 'ppt'
    pageCount: number
    revision?: number
    sha256: string
  }): DocumentRecord {
    const existing = this.docs.get(input.sourceId)
    if (existing) {
      if (this.activeId && this.activeId !== existing.sourceId) {
        this.pushBack()
      }
      existing.grantId=input.grantId
      this.activeId = existing.sourceId
      if (input.revision && input.revision !== existing.revision) {
        existing.revision = input.revision
        existing.selection = null
      }
      return existing
    }
    if (this.activeId) this.pushBack()
    const record: DocumentRecord = {
      sourceId: input.sourceId,
      grantId: input.grantId,
      name: input.name,
      format: input.format,
      pageCount: Math.max(0, input.pageCount),
      revision: input.revision ?? 1,
      sha256: input.sha256,
      page: 1,
      zoom: 1,
      rotation: 0,
      scrollTop: 0,
      selection: null,
      selectionUndo: [],
      bookmarks: [],
    }
    this.docs.set(record.sourceId, record)
    this.activeId = record.sourceId
    return record
  }

  private pushBack() {
    const cur = this.active()
    if (!cur) return
    const top = this.backStack.at(-1)
    if (top && top.sourceId === cur.sourceId && top.page === cur.page) return
    this.backStack.push({ sourceId: cur.sourceId, page: cur.page })
    if (this.backStack.length > 40) this.backStack.shift()
  }

  active(): DocumentRecord | null {
    return this.activeId ? this.docs.get(this.activeId) ?? null : null
  }

  list(): DocumentRecord[] {
    return [...this.docs.values()]
  }

  setPage(page: number, recordBack = true): DocumentRecord | null {
    const cur = this.active()
    if (!cur) return null
    const clamped = Math.max(1, Math.min(Math.max(1, cur.pageCount), Math.round(page)))
    if (clamped !== cur.page) {
      if (recordBack) this.pushBack()
      cur.selection=null
      cur.selectionUndo=[]
      cur.page = clamped
      cur.scrollTop = 0
    }
    return cur
  }

  setZoom(zoom: number): number {
    const cur = this.active()
    const clamped = Math.round(Math.max(0.5, Math.min(3.0, zoom)) * 100) / 100
    if (cur) cur.zoom = clamped
    return clamped
  }

  rotate(): 0 | 90 | 180 | 270 {
    const cur = this.active()
    if (!cur) return 0
    cur.rotation = (((cur.rotation + 90) % 360) as 0 | 90 | 180 | 270)
    return cur.rotation
  }

  select(selection: Omit<DocSelection, 'createdAt'>): DocSelection | null {
    const cur = this.active()
    if (!cur) return null
    if (cur.selection) {
      cur.selectionUndo.push(cur.selection)
      if (cur.selectionUndo.length > 20) cur.selectionUndo.shift()
    }
    cur.selection = { ...selection, createdAt: Date.now() }
    return cur.selection
  }

  undoSelection(): DocSelection | null {
    const cur = this.active()
    if (!cur) return null
    cur.selection = cur.selectionUndo.pop() ?? null
    return cur.selection
  }

  addBookmark(label?: string): DocBookmark | null {
    const cur = this.active()
    if (!cur) return null
    const bm: DocBookmark = {
      id: `bm-${Date.now().toString(36)}-${cur.bookmarks.length + 1}`,
      sourceId: cur.sourceId,
      page: cur.page,
      label: (label || cur.selection?.text.slice(0, 48) || `Page ${cur.page}`).trim(),
      quote: cur.selection?.text.slice(0, 140),
      createdAt: Date.now(),
    }
    cur.bookmarks.push(bm)
    return bm
  }

  goBack(): DocumentRecord | null {
    while (this.backStack.length) {
      const prev = this.backStack.pop()!
      const doc = this.docs.get(prev.sourceId)
      if (doc) {
        this.activeId = doc.sourceId
        if(doc.page!==prev.page){doc.selection=null;doc.selectionUndo=[]}
        doc.page = Math.max(1, Math.min(Math.max(1, doc.pageCount), prev.page))
        return doc
      }
    }
    return null
  }

  jumpTo(jump: CitationJump): DocumentRecord | null {
    const doc = this.docs.get(jump.sourceId)
    if (!doc) return null
    if (this.activeId !== doc.sourceId || doc.page !== jump.page) this.pushBack()
    this.activeId = doc.sourceId
    doc.page = Math.max(1, Math.min(Math.max(1, doc.pageCount), jump.page))
    if (jump.quote) {
      this.select({
        text: jump.quote,
        contextBefore: '',
        contextAfter: '',
        page: doc.page,
        bounds: jump.bounds,
      })
    }
    return doc
  }

  breadcrumb(doc = this.active()): string {
    if (!doc) return ''
    const unit = doc.format === 'pdf' ? 'Page' : 'Slide'
    const dupes = this.list().filter(d => d.name === doc.name).length > 1
    const tag = dupes ? ` [${doc.sourceId.slice(4, 10)}]` : ''
    return `${doc.name}${tag} · ${unit} ${doc.page} of ${Math.max(1, doc.pageCount)}`
  }

  close(sourceId: string) {
    this.docs.delete(sourceId)
    if (this.activeId === sourceId) {
      this.activeId = this.docs.keys().next().value ?? null
    }
  }
}
