"""Opaque-grant document store & PDF/PPTX validator for Phase 11.

Safety invariants:
  - Renderer never receives or sends arbitrary filesystem paths for granted docs.
  - Validates magic-byte signatures (%PDF-, PK\\x03\\x04, OLE .ppt), size (50 MiB),
    page count (300), encryption, and archive integrity.
  - Same-named files receive distinct sourceIds (content SHA-256 prefix + grant id).
  - Read-only access; never executes macros or fetches remote links.
"""

from dataclasses import dataclass, field
import hashlib
import io
import os
from pathlib import Path
import threading
import time
import uuid

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from doc_convert import convert_to_pdf_isolated, converter_status
from pptx_reader import parse_pptx

ALLOWED_EXTENSIONS = frozenset({".pdf", ".pptx", ".pptm", ".ppt"})
MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_PDF_PAGES = 300
PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"
OLE_MAGIC = b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1"


@dataclass
class GrantedDoc:
    grant_id: str
    source_id: str
    path: Path
    name: str
    ext: str
    size: int
    sha256: str
    revision: int
    converted: bytes | None = None
    opened_at: float = field(default_factory=time.time)


def validate_bytes(data: bytes, ext: str) -> dict:
    """Validate signature, encryption, corruption, and size limits before parsing."""
    if not data:
        raise ValueError("Selected document is empty.")
    if len(data) > MAX_FILE_BYTES:
        raise ValueError(f"Document exceeds the {MAX_FILE_BYTES // (1024 * 1024)} MiB limit.")
    low = ext.lower()
    if low not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported format '{ext}'. Choose a PDF, PPTX, or PPT file.")
    if low == ".pdf":
        if not data.startswith(PDF_MAGIC):
            raise ValueError("Invalid PDF signature (file header is not %PDF-).")
        try:
            reader = PdfReader(io.BytesIO(data), strict=False)
            if reader.is_encrypted:
                raise ValueError("Encrypted PDFs are not supported. Unlock a copy before opening.")
            pages = len(reader.pages)
            if pages <= 0:
                raise ValueError("PDF contains no pages.")
            if pages > MAX_PDF_PAGES:
                raise ValueError(f"PDF has too many pages ({pages} > {MAX_PDF_PAGES}).")
            page_texts = []
            for idx, page in enumerate(reader.pages, start=1):
                try:
                    txt = (page.extract_text() or "").strip()
                except Exception:
                    txt = ""
                page_texts.append({
                    "index": idx,
                    "text": txt,
                    "imageOnly": len(txt) < 12,
                })
            return {"format": "pdf", "pageCount": pages, "pages": page_texts, "warnings": []}
        except ValueError:
            raise
        except (PdfReadError, Exception) as exc:
            raise ValueError("Corrupt or unreadable PDF document.") from exc

    if low in {".pptx", ".pptm"}:
        if not data.startswith(ZIP_MAGIC):
            raise ValueError("Invalid PPTX signature (not a valid OOXML archive).")
        parsed = parse_pptx(data)
        if low == ".pptm":
            parsed["warnings"].insert(0, "Macro-enabled .pptm opened read-only. Macros are ignored.")
        return parsed

    # Legacy binary .ppt (OLE compound document).
    if not data.startswith(OLE_MAGIC):
        raise ValueError("Invalid legacy .ppt signature.")
    return {
        "format": "ppt",
        "slideCount": 0,
        "slides": [],
        "warnings": [converter_status()["guidance"]],
        "needsConversion": True,
    }


class DocumentStore:
    """In-memory registry of explicit user-granted documents keyed by opaque UUIDs."""

    def __init__(self):
        self._lock = threading.RLock()
        self._docs: dict[str, GrantedDoc] = {}
        self._cache: dict[str, dict] = {}

    def register_path(self, raw_path: str) -> dict:
        if not isinstance(raw_path, str) or not raw_path.strip():
            raise ValueError("Invalid file selection.")
        path = Path(raw_path).expanduser().resolve()
        ext = path.suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise ValueError(f"Unsupported format '{ext}'. Choose a PDF, PPTX, or PPT file.")
        if not path.is_file():
            raise FileNotFoundError("Selected file was moved or deleted.")
        size = path.stat().st_size
        if size > MAX_FILE_BYTES:
            raise ValueError(f"Document exceeds the {MAX_FILE_BYTES // (1024 * 1024)} MiB limit.")
        data = path.read_bytes()
        parsed = validate_bytes(data, ext)
        sha = hashlib.sha256(data).hexdigest()

        # Optional isolated conversion for legacy .ppt when LibreOffice is installed.
        converted_pdf = False
        if ext == ".ppt" and parsed.get("needsConversion"):
            pdf_bytes, err = convert_to_pdf_isolated(path)
            if pdf_bytes:
                parsed = validate_bytes(pdf_bytes, ".pdf")
                parsed["warnings"].append("Legacy .ppt rendered via isolated local PDF copy. Original unchanged.")
                converted_pdf = True
            else:
                parsed["conversionMessage"] = err

        grant_id = uuid.uuid4().hex
        # Stable across reopen, independent of the short-lived file capability.
        source_id = f"doc-{sha}"
        doc = GrantedDoc(
            grant_id=grant_id,
            source_id=source_id,
            path=path,
            name=path.name,
            ext=ext,
            size=size,
            sha256=sha,
            revision=1,
            converted=pdf_bytes if converted_pdf else None,
        )
        with self._lock:
            self._docs[grant_id] = doc
            self._cache[grant_id] = parsed
        return {
            "grantId": grant_id,
            "sourceId": source_id,
            "name": doc.name,
            "format": parsed["format"],
            "extension": ext,
            "sizeBytes": size,
            "sha256": sha,
            "revision": doc.revision,
            "convertedFromLegacy": converted_pdf,
            "pageCount": parsed.get("pageCount", parsed.get("slideCount", 0)),
            "warnings": parsed.get("warnings", []),
            "conversionMessage": parsed.get("conversionMessage", ""),
            "converter": converter_status(),
        }

    def get_bytes(self, grant_id: str) -> tuple[GrantedDoc, bytes]:
        with self._lock:
            doc = self._docs.get(grant_id)
        if not doc:
            raise KeyError("Document grant expired or invalid.")
        if not doc.path.is_file():
            raise FileNotFoundError("Document was moved or deleted.")
        with doc.path.open("rb") as handle:
            data = handle.read(MAX_FILE_BYTES + 1)
        if hashlib.sha256(data).hexdigest() != doc.sha256:
            self.release(grant_id)
            raise KeyError("Document changed. Reopen it to refresh the selection.")
        return doc, doc.converted or data

    def get_parsed(self, grant_id: str) -> dict:
        with self._lock:
            doc = self._docs.get(grant_id)
            parsed = self._cache.get(grant_id)
        if not doc or not parsed:
            raise KeyError("Document grant expired or invalid.")
        return {
            "grantId": doc.grant_id,
            "sourceId": doc.source_id,
            "name": doc.name,
            "revision": doc.revision,
            "sha256": doc.sha256,
            **parsed,
        }

    def list_docs(self) -> list[dict]:
        with self._lock:
            return [
                {
                    "grantId": d.grant_id,
                    "sourceId": d.source_id,
                    "name": d.name,
                    "extension": d.ext,
                    "sizeBytes": d.size,
                    "revision": d.revision,
                }
                for d in self._docs.values()
            ]

    def release(self, grant_id: str) -> None:
        with self._lock:
            self._docs.pop(grant_id, None)
            self._cache.pop(grant_id, None)
