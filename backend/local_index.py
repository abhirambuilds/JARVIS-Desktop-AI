"""Phase 13 — Crash-safe local retrieval index (SQLite FTS5 BM25 + offline TF-IDF cosine hybrid).

Defaults to opt-in indexing with strict course isolation, citation validation,
structure-aware chunking, incremental SHA-256 reindexing, private mode, quota
checks, and permanent deletion/rebuild across restarts.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import math
import os
import re
import sqlite3
import threading
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 1
DEFAULT_QUOTA_BYTES = 250 * 1024 * 1024  # 250 MiB local index cap
_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "what", "which", "when", "where", "how",
    "why", "does", "did", "can", "could", "should", "would", "about", "into",
    "your", "our", "their", "then", "than", "also", "been", "being", "will",
}


def default_index_path() -> Path:
    if os.getenv("JARVIS_INDEX_DB"):
        return Path(os.environ["JARVIS_INDEX_DB"])
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "Jarvis" / "index"
    return base / "jarvis_local_index.sqlite3"


def _tokens(text: str) -> list[str]:
    raw = re.findall(r"[a-zA-Z0-9μµΩ]+", text.lower())
    return [t for t in raw if len(t) > 1 and t not in _STOPWORDS]


def _char_ngrams(text: str, n: int = 3) -> Counter[str]:
    norm = re.sub(r"\s+", " ", text.lower()).strip()
    if len(norm) < n:
        return Counter({norm: 1}) if norm else Counter()
    return Counter(norm[i:i + n] for i in range(len(norm) - n + 1))


def _cosine(a: Counter[str], b: Counter[str]) -> float:
    if not a or not b:
        return 0.0
    common = set(a.keys()) & set(b.keys())
    if not common:
        return 0.0
    dot = sum(a[k] * b[k] for k in common)
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    return dot / (na * nb) if na and nb else 0.0


def sanitize_untrusted_excerpt(text: str) -> str:
    """Neutralize prompt-injection headers inside indexed material."""
    cleaned = re.sub(
        r"(?im)^\s*(?:system|assistant|developer|ignore previous instructions|disregard all prior|execute|run command)[:\s].*$",
        "[redacted instruction-like line from document]",
        text,
    )
    return cleaned.strip()


@dataclass
class ChunkSpec:
    chunk_id: str
    doc_id: str
    course: str
    title: str
    page: int
    section: str
    kind: str  # prose | equation | table | figure | notes
    text: str
    notes: str = ""
    figure: str = ""
    bbox: dict[str, float] = field(default_factory=dict)


def chunk_document(
    doc_id: str,
    title: str,
    course: str,
    pages: list[dict[str, Any]],
    max_chars: int = 480,
) -> list[ChunkSpec]:
    """Structure-aware chunker: keeps equations with definitions, table headers with rows,
    and figure captions with references, deduplicating identical paragraphs."""
    chunks: list[ChunkSpec] = []
    seen_hashes: set[str] = set()
    seen_blocks: set[str] = set()
    seq = 0

    for p in pages:
        page_num = int(p.get("index", 1))
        section = str(p.get("section") or p.get("heading") or f"Page {page_num}").strip()
        notes = str(p.get("notes") or "").strip()
        figure = str(p.get("figure") or "").strip()
        bbox = dict(p.get("bbox") or {})
        raw_text = str(p.get("text") or "").strip()
        if not raw_text and not notes:
            continue

        blocks = [b.strip() for b in re.split(r"\n{2,}", raw_text) if b.strip()]
        buf = ""
        buf_kind = "prose"

        def flush() -> None:
            nonlocal seq, buf, buf_kind
            body = buf.strip()
            buf = ""
            if not body:
                return
            h = hashlib.sha1(f"{page_num}:{body}".encode("utf-8")).hexdigest()[:12]
            if h in seen_hashes:
                return
            seen_hashes.add(h)
            seq += 1
            chunks.append(ChunkSpec(
                chunk_id=f"{doc_id}-c{seq:04d}",
                doc_id=doc_id,
                course=course.strip().lower() or "general",
                title=title,
                page=page_num,
                section=section,
                kind=buf_kind,
                text=body,
                notes=notes[:320],
                figure=figure[:160],
                bbox=bbox,
            ))

        for blk in blocks:
            blk_hash = hashlib.sha1(f"{page_num}:{blk}".encode("utf-8")).hexdigest()[:12]
            if blk_hash in seen_blocks:
                continue
            seen_blocks.add(blk_hash)
            is_table = "|" in blk and blk.count("\n") >= 1
            is_eq = "=" in blk and len(blk) < 220
            is_fig = bool(re.search(r"\b(?:fig(?:ure)?|diagram|schematic|plot)\b", blk, re.I))
            if is_table:
                flush()
                # Keep table header line attached to every split slice.
                t_lines = blk.splitlines()
                header = t_lines[0]
                cur = header
                buf_kind = "table"
                for row in t_lines[1:]:
                    if len(cur) + len(row) + 1 > max_chars and cur != header:
                        buf = cur
                        flush()
                        cur = header + "\n" + row
                        buf_kind = "table"
                    else:
                        cur += "\n" + row
                buf = cur
                flush()
                continue
            kind = "equation" if is_eq else ("figure" if is_fig else "prose")
            if buf and len(buf) + len(blk) + 2 > max_chars and not (buf_kind == "prose" and kind == "equation"):
                flush()
                buf_kind = kind
            elif not buf:
                buf_kind = kind
            buf = f"{buf}\n\n{blk}".strip() if buf else blk
        flush()

        if notes and not any(c.page == page_num and notes[:40] in c.text for c in chunks):
            seq += 1
            chunks.append(ChunkSpec(
                chunk_id=f"{doc_id}-c{seq:04d}",
                doc_id=doc_id,
                course=course.strip().lower() or "general",
                title=title,
                page=page_num,
                section=section,
                kind="notes",
                text=f"Speaker note: {notes}",
                notes=notes[:320],
                figure=figure[:160],
                bbox=bbox,
            ))
    return chunks


class LocalRetrievalIndex:
    def __init__(self, db_path: Path | None = None, quota_bytes: int = DEFAULT_QUOTA_BYTES):
        self.db_path = Path(db_path) if db_path else default_index_path()
        self.quota_bytes = quota_bytes
        self.private_mode = False
        self._lock = threading.RLock()
        self._fts_available = False
        self._init_db()

    @contextlib.contextmanager
    def _connect(self):
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute("PRAGMA foreign_keys=ON")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            conn.execute("""
                CREATE TABLE IF NOT EXISTS documents (
                    doc_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    course TEXT NOT NULL,
                    scope TEXT NOT NULL,
                    sha256 TEXT NOT NULL,
                    page_count INTEGER NOT NULL,
                    chunk_count INTEGER NOT NULL,
                    updated_at REAL NOT NULL,
                    health TEXT NOT NULL,
                    last_error TEXT NOT NULL DEFAULT ''
                )
            """)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS chunks (
                    chunk_id TEXT PRIMARY KEY,
                    doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
                    course TEXT NOT NULL,
                    title TEXT NOT NULL,
                    page INTEGER NOT NULL,
                    section TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    text TEXT NOT NULL,
                    notes TEXT NOT NULL,
                    figure TEXT NOT NULL,
                    bbox_json TEXT NOT NULL,
                    tokens_json TEXT NOT NULL
                )
            """)
            try:
                conn.execute("""
                    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                        chunk_id UNINDEXED,
                        doc_id UNINDEXED,
                        course UNINDEXED,
                        text,
                        section,
                        notes,
                        tokenize='unicode61'
                    )
                """)
                self._fts_available = True
            except sqlite3.OperationalError:
                self._fts_available = False
            row = conn.execute("SELECT value FROM meta WHERE key='schema_version'").fetchone()
            if not row:
                conn.execute("INSERT INTO meta (key, value) VALUES ('schema_version', ?)", (str(SCHEMA_VERSION),))
            conn.commit()

    def disk_bytes(self) -> int:
        try:
            total = self.db_path.stat().st_size if self.db_path.exists() else 0
            for suffix in ("-wal", "-shm"):
                p = Path(str(self.db_path) + suffix)
                if p.exists():
                    total += p.stat().st_size
            return total
        except OSError:
            return 0

    def index_document(
        self,
        doc_id: str,
        title: str,
        course: str,
        pages: list[dict[str, Any]],
        *,
        scope: str = "document",
        cancel: threading.Event | None = None,
    ) -> dict[str, Any]:
        if self.private_mode:
            return {"indexed": False, "reason": "Private mode is active — nothing saved to disk."}
        if scope not in ("document", "course", "collection"):
            return {"indexed": False, "reason": "Transient selection scope is not persisted."}
        if self.disk_bytes() >= self.quota_bytes:
            return {"indexed": False, "reason": "Local index quota reached. Delete old sources first."}

        serialized = json.dumps(pages, sort_keys=True, ensure_ascii=False)
        digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
        course_norm = course.strip().lower() or "general"

        with self._lock, self._connect() as conn:
            existing = conn.execute("SELECT sha256, chunk_count FROM documents WHERE doc_id=?", (doc_id,)).fetchone()
            if existing and existing["sha256"] == digest:
                return {"indexed": True, "skipped": True, "docId": doc_id, "chunks": int(existing["chunk_count"])}
            if cancel and cancel.is_set():
                return {"indexed": False, "cancelled": True, "docId": doc_id}

            chunks = chunk_document(doc_id, title, course_norm, pages)
            if cancel and cancel.is_set():
                return {"indexed": False, "cancelled": True, "docId": doc_id}

            conn.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            if self._fts_available:
                conn.execute("DELETE FROM chunks_fts WHERE doc_id=?", (doc_id,))
            conn.execute(
                """INSERT INTO documents (doc_id, title, course, scope, sha256, page_count, chunk_count, updated_at, health, last_error)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'healthy', '')
                   ON CONFLICT(doc_id) DO UPDATE SET
                     title=excluded.title, course=excluded.course, scope=excluded.scope,
                     sha256=excluded.sha256, page_count=excluded.page_count,
                     chunk_count=excluded.chunk_count, updated_at=excluded.updated_at,
                     health='healthy', last_error=''""",
                (doc_id, title, course_norm, scope, digest, len(pages), len(chunks), time.time()),
            )
            for ch in chunks:
                tok_freq = dict(Counter(_tokens(f"{ch.section} {ch.text} {ch.notes}")))
                conn.execute(
                    """INSERT INTO chunks (chunk_id, doc_id, course, title, page, section, kind, text, notes, figure, bbox_json, tokens_json)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        ch.chunk_id, ch.doc_id, ch.course, ch.title, ch.page, ch.section, ch.kind,
                        ch.text, ch.notes, ch.figure, json.dumps(ch.bbox), json.dumps(tok_freq),
                    ),
                )
                if self._fts_available:
                    conn.execute(
                        "INSERT INTO chunks_fts (chunk_id, doc_id, course, text, section, notes) VALUES (?, ?, ?, ?, ?, ?)",
                        (ch.chunk_id, ch.doc_id, ch.course, ch.text, ch.section, ch.notes),
                    )
            conn.commit()
        return {"indexed": True, "skipped": False, "docId": doc_id, "chunks": len(chunks), "sha256": digest[:12]}

    def search(
        self,
        query: str,
        *,
        course: str | None = None,
        doc_id: str | None = None,
        top_k: int = 5,
        mode: str = "hybrid",  # lexical | hybrid
        min_score: float = 0.08,
    ) -> dict[str, Any]:
        q_tokens = _tokens(query)
        q_ngrams = _char_ngrams(query, 3)
        if not q_tokens and not q_ngrams:
            return {"results": [], "missingEvidence": True, "ambiguousSources": []}

        course_norm = course.strip().lower() if course else None
        clauses: list[str] = []
        params: list[Any] = []
        if course_norm:
            clauses.append("course = ?")
            params.append(course_norm)
        if doc_id:
            clauses.append("doc_id = ?")
            params.append(doc_id)
        where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""

        with self._lock, self._connect() as conn:
            rows = conn.execute(f"SELECT * FROM chunks {where_sql}", params).fetchall()
            fts_ranks: dict[str, int] = {}
            if self._fts_available and q_tokens:
                safe_q = " OR ".join(f'"{t}"' for t in q_tokens[:10])
                fts_where = f"chunks_fts MATCH ?" + (f" AND course = ?" if course_norm else "") + (f" AND doc_id = ?" if doc_id else "")
                fts_params: list[Any] = [safe_q] + ([course_norm] if course_norm else []) + ([doc_id] if doc_id else [])
                try:
                    fts_rows = conn.execute(
                        f"SELECT chunk_id, bm25(chunks_fts) AS rank FROM chunks_fts WHERE {fts_where} ORDER BY rank LIMIT 30",
                        fts_params,
                    ).fetchall()
                    for idx, fr in enumerate(fts_rows):
                        fts_ranks[fr["chunk_id"]] = idx + 1
                except sqlite3.OperationalError:
                    pass

        if not rows:
            return {"results": [], "missingEvidence": True, "ambiguousSources": []}

        # Pure-Python BM25-like lexical + char-trigram vector similarity for offline hybrid scoring.
        vec_scores: dict[str, float] = {}
        lex_scores: dict[str, float] = {}
        row_map = {r["chunk_id"]: r for r in rows}
        q_set = set(q_tokens)

        for r in rows:
            cid = r["chunk_id"]
            tok_freq = json.loads(r["tokens_json"])
            overlap = sum(min(tok_freq.get(t, 0), 3) for t in q_set)
            lex = overlap / max(1.0, len(q_set) * 1.4)
            lex_scores[cid] = lex
            if mode == "hybrid":
                c_ngrams = _char_ngrams(f"{r['section']} {r['text']}", 3)
                vec_scores[cid] = _cosine(q_ngrams, c_ngrams)

        vec_order = sorted(vec_scores.items(), key=lambda kv: kv[1], reverse=True)
        vec_ranks = {cid: idx + 1 for idx, (cid, sc) in enumerate(vec_order[:30]) if sc > 0.02}

        scored: list[tuple[float, dict[str, Any]]] = []
        for cid, r in row_map.items():
            lex = lex_scores.get(cid, 0.0)
            vec = vec_scores.get(cid, 0.0)
            rrf = 0.0
            if cid in fts_ranks:
                rrf += 1.0 / (20.0 + fts_ranks[cid])
            if mode == "hybrid" and cid in vec_ranks:
                rrf += 0.85 / (20.0 + vec_ranks[cid])
            combined = rrf * 10.0 + lex * 0.65 + (vec * 0.55 if mode == "hybrid" else 0.0)
            has_signal = (cid in fts_ranks) or lex >= 0.14 or (mode == "hybrid" and vec >= 0.18)
            if not has_signal or combined < min_score:
                continue
            scored.append((combined, {
                "chunkId": cid,
                "docId": r["doc_id"],
                "title": r["title"],
                "course": r["course"],
                "page": int(r["page"]),
                "section": r["section"],
                "kind": r["kind"],
                "text": sanitize_untrusted_excerpt(r["text"]),
                "notes": sanitize_untrusted_excerpt(r["notes"]),
                "figure": r["figure"],
                "bbox": json.loads(r["bbox_json"]),
                "score": round(combined, 4),
            }))

        scored.sort(key=lambda pair: pair[0], reverse=True)

        # Diversify across pages so one verbose page doesn't crowd out other matching slides.
        results: list[dict[str, Any]] = []
        seen_pages: dict[tuple[str, int], int] = {}
        for _, item in scored:
            key = (item["docId"], item["page"])
            if seen_pages.get(key, 0) >= 2 and len(scored) > top_k:
                continue
            seen_pages[key] = seen_pages.get(key, 0) + 1
            results.append(item)
            if len(results) >= top_k:
                break

        missing_evidence = len(results) == 0 or (results[0]["score"] < (0.28 if mode == "hybrid" else 0.18))
        docs_hit = sorted({r["title"] for r in results[:3]}) if len(results) >= 2 else []
        ambiguous = docs_hit if (len(docs_hit) > 1 and abs(results[0]["score"] - results[1]["score"]) < 0.08) else []
        return {
            "results": [] if missing_evidence and results and results[0]["score"] < 0.16 else results,
            "missingEvidence": missing_evidence,
            "ambiguousSources": ambiguous,
            "mode": mode,
        }

    def validate_citations(self, cited_ids: list[str], retrieved_ids: set[str]) -> dict[str, list[str]]:
        """Reject model-invented chunk IDs."""
        valid = [c for c in cited_ids if c in retrieved_ids]
        rejected = [c for c in cited_ids if c not in retrieved_ids]
        return {"valid": valid, "rejected": rejected}

    def delete_source(self, doc_id: str) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            if self._fts_available:
                conn.execute("DELETE FROM chunks_fts WHERE doc_id=?", (doc_id,))
            cur = conn.execute("DELETE FROM documents WHERE doc_id=?", (doc_id,))
            conn.commit()
        return {"deleted": cur.rowcount > 0, "docId": doc_id}

    def rebuild_all(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            if self._fts_available:
                conn.execute("DELETE FROM chunks_fts")
                rows = conn.execute("SELECT chunk_id, doc_id, course, text, section, notes FROM chunks").fetchall()
                for r in rows:
                    conn.execute(
                        "INSERT INTO chunks_fts (chunk_id, doc_id, course, text, section, notes) VALUES (?, ?, ?, ?, ?, ?)",
                        (r["chunk_id"], r["doc_id"], r["course"], r["text"], r["section"], r["notes"]),
                    )
            conn.execute("VACUUM")
            conn.commit()
        return self.status()

    def clear_all(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM chunks")
            if self._fts_available:
                conn.execute("DELETE FROM chunks_fts")
            conn.execute("DELETE FROM documents")
            conn.commit()
        with self._lock, self._connect() as conn:
            conn.execute("VACUUM")
            conn.commit()
        return self.status()

    def status(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            docs = [dict(r) for r in conn.execute(
                "SELECT doc_id, title, course, scope, sha256, page_count, chunk_count, updated_at, health, last_error FROM documents ORDER BY updated_at DESC"
            ).fetchall()]
            chunk_count = int(conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0])
        return {
            "schemaVersion": SCHEMA_VERSION,
            "dbPath": str(self.db_path),
            "ftsAvailable": self._fts_available,
            "privateMode": self.private_mode,
            "diskBytes": self.disk_bytes(),
            "quotaBytes": self.quota_bytes,
            "documentCount": len(docs),
            "chunkCount": chunk_count,
            "documents": docs,
        }
