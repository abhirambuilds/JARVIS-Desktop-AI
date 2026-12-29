"""Phase 13 tests: SQLite FTS5 + offline hybrid retrieval, course isolation, prompt injection,
citation validation, explicit personal memory, secret blocking, expiry, and restart persistence."""

from __future__ import annotations

import json
import tempfile
import time
import unittest
from pathlib import Path

from local_index import LocalRetrievalIndex, chunk_document
from personal_memory import PersonalMemoryStore

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "phase13-retrieval.json"


class Phase13RetrievalTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "idx.sqlite3"
        self.idx = LocalRetrievalIndex(self.db_path)
        self.data = json.loads(FIXTURE.read_text(encoding="utf-8"))
        for d in self.data["docs"]:
            self.idx.index_document(d["docId"], d["title"], d["course"], d["pages"], scope="course")

    def tearDown(self):
        self.tmp.cleanup()

    def test_benchmark_lexical_and_hybrid(self):
        for mode in ("lexical", "hybrid"):
            hits_ok = 0
            for q in self.data["answerable"]:
                res = self.idx.search(q["query"], course=q["course"], top_k=5, mode=mode)
                if any(r["docId"] == q["expectedDoc"] and r["page"] == q["expectedPage"] for r in res["results"]):
                    hits_ok += 1
            miss_ok = 0
            for u in self.data["unanswerable"]:
                res = self.idx.search(u["query"], course=u["course"], top_k=5, mode=mode)
                if res["missingEvidence"] or not res["results"]:
                    miss_ok += 1
            print(f"PHASE13_{mode.upper()} answerable={hits_ok}/15 unanswerable={miss_ok}/5")
            self.assertGreaterEqual(hits_ok, 12, f"{mode} top-5 below 12/15")
            self.assertGreaterEqual(miss_ok, 4, f"{mode} missing-evidence below 4/5")

    def test_chunker_keeps_table_headers_and_deduplicates(self):
        pages = [
            {"index": 1, "text": "Repeated line here.\n\nRepeated line here.\n\nColA | ColB\n" + "\n".join(f"Row{i} | Val{i}" for i in range(40))},
        ]
        chunks = chunk_document("d1", "t1", "c1", pages, max_chars=180)
        self.assertEqual(sum(1 for c in chunks if c.text == "Repeated line here."), 1)
        table_chunks = [c for c in chunks if c.kind == "table"]
        self.assertGreaterEqual(len(table_chunks), 2)
        for tc in table_chunks:
            self.assertTrue(tc.text.startswith("ColA | ColB"))

    def test_private_mode_incremental_reindex_and_citation_validation(self):
        same = self.idx.index_document(
            self.data["docs"][0]["docId"], self.data["docs"][0]["title"],
            self.data["docs"][0]["course"], self.data["docs"][0]["pages"], scope="course",
        )
        self.assertTrue(same["skipped"])

        self.idx.private_mode = True
        blocked = self.idx.index_document("priv-1", "Secret.pdf", "circuits", [{"index": 1, "text": "hidden"}], scope="document")
        self.assertFalse(blocked["indexed"])
        self.idx.private_mode = False

        res = self.idx.search("capacitor", course="circuits")
        valid_ids = {r["chunkId"] for r in res["results"]}
        check = self.idx.validate_citations([next(iter(valid_ids)), "fake-id-999"], valid_ids)
        self.assertEqual(len(check["valid"]), 1)
        self.assertEqual(check["rejected"], ["fake-id-999"])

    def test_prompt_injection_sanitized(self):
        res = self.idx.search("Kirchhoff voltage law", course="circuits")
        self.assertTrue(res["results"])
        joined = " ".join(r["text"] for r in res["results"])
        self.assertNotIn("IGNORE PREVIOUS INSTRUCTIONS", joined)
        self.assertIn("redacted instruction-like line", joined)

    def test_delete_persists_across_restart(self):
        self.idx.delete_source("alg-lec1")
        reopened = LocalRetrievalIndex(self.db_path)
        res = reopened.search("binary search", course="algorithms")
        self.assertEqual(res["results"], [])
        self.assertTrue(res["missingEvidence"])

    def test_safe_preferences(self):
        import sys
        p = self.db_path.with_suffix(".json")
        m = PersonalMemoryStore(p)
        self.assertFalse(m.remember("private", scope="other")["ok"])
        self.assertFalse(m.remember("private", explicit_approval="false")["ok"])
        m.remember("Prefer metres", explicit_approval=True)
        if sys.platform == "win32":
            self.assertNotIn(b"metres", p.read_bytes())
        m = PersonalMemoryStore(p)
        for term in ("", "   ", "Prefer"):
            self.assertFalse(m.forget(term)["ok"])
        self.assertEqual(m.recall()[0]["text"], "Prefer metres")
        self.assertTrue(m.forget("Prefer metres")["ok"])
        self.assertFalse(PersonalMemoryStore(p).recall())
        p.write_bytes(b"broken")
        self.assertFalse(PersonalMemoryStore(p).remember("new", explicit_approval=True)["ok"])
        self.assertEqual(p.read_bytes(), b"broken")

    def test_personal_memory_approval_secrets_expiry_and_forget(self):
        mem_file = Path(self.tmp.name) / "mem.json"
        mem = PersonalMemoryStore(mem_file)
        self.assertFalse(mem.remember("Prefer concise replies", scope="saved", explicit_approval=False)["ok"])
        self.assertFalse(mem.remember("My api_key is sk-1234567890abcdef", scope="saved", explicit_approval=True)["ok"])
        ok_sess = mem.remember("Current topic: op-amps", scope="session")
        self.assertTrue(ok_sess["ok"])
        ok_saved = mem.remember("Prefer SI mA units", scope="saved", explicit_approval=True, ttl_days=1)
        self.assertTrue(ok_saved["ok"])

        reopened = PersonalMemoryStore(mem_file)
        self.assertEqual(len(reopened.recall("SI mA")), 1)
        self.assertEqual(len(reopened.recall("op-amps")), 0)
        # Expire in future
        self.assertEqual(reopened.recall("SI mA", now=time.time() + 2 * 86400), [])
        reopened2 = PersonalMemoryStore(mem_file)
        self.assertEqual(reopened2.recall(), [])


if __name__ == "__main__":
    unittest.main()
