"""Safe-copy local office & structured-file preview helpers (Open Skydive parity).

Safety invariants:
  - Strictly operates on explicit user-selected paths inside allowed extensions.
  - NEVER overwrites or modifies original files; any generated summary/copy is
    written to a new timestamped sibling file (`*.jarvis-copy.*`).
  - Zero external uploads, zero arbitrary code/formula execution.
  - Does NOT implement Phase 11 PDF/PPT side-by-side reading desk.
"""

import csv
import json
from pathlib import Path
import time
from zipfile import ZipFile, BadZipFile

SUPPORTED_EXTENSIONS = frozenset({".csv", ".tsv", ".json", ".txt", ".md", ".xlsx"})
MAX_PREVIEW_BYTES = 8 * 1024 * 1024
MAX_ROWS = 40


def _validate_path(raw_path: str) -> Path:
    if not isinstance(raw_path, str) or not raw_path.strip():
        raise ValueError("Provide a valid local file path.")
    path = Path(raw_path).expanduser().resolve()
    if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported extension '{path.suffix}'. Allowed: {', '.join(sorted(SUPPORTED_EXTENSIONS))}.")
    if not path.is_file():
        raise FileNotFoundError("Selected file does not exist.")
    if path.stat().st_size > MAX_PREVIEW_BYTES:
        raise ValueError("File exceeds the 8 MiB safe preview limit.")
    return path


def _bounded_rows(source):
    rows = []
    cells = 0
    for row in source:
        cells += len(row)
        if cells > 300000 or len(row) > 1024 or len(rows) >= 50001:
            raise ValueError("Table too large. Limit to 50,000 rows, 1,024 columns and 300,000 cells.")
        rows.append(["" if v is None else str(v) for v in row])
    return rows


def _literal(row):
    return ["'" + c if c.lstrip().startswith(("=", "+", "-", "@")) and not c.replace(".", "", 1).lstrip("+-").isdigit() else c for c in row]


def _read_tabular(path: Path) -> tuple[list[str], list[list[str]], int]:
    ext = path.suffix.lower()
    if ext in {".csv", ".tsv"}:
        delim = "\t" if ext == ".tsv" else ","
        with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as handle:
            reader = csv.reader(handle, delimiter=delim)
            rows = _bounded_rows(reader)
        if not rows:
            return [], [], 0
        headers = [str(c) for c in rows[0]]
        data = [[str(c) for c in r] for r in rows[1:]]
        return headers, data, len(data)
    if ext == ".xlsx":
        try:
            import openpyxl
        except ImportError as exc:
            raise ValueError("Install openpyxl to preview .xlsx files, or export as .csv.") from exc
        try:
            with ZipFile(path) as book:
                if len(book.infolist()) > 2048 or sum(i.file_size for i in book.infolist()) > 32 * 1024**2:
                    raise ValueError("Expanded workbook exceeds preview limits.")
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True, keep_links=False)
        except (BadZipFile, KeyError) as exc:
            raise ValueError("Invalid workbook.") from exc
        try:
            ws = wb.active
            all_rows = _bounded_rows(ws.iter_rows(values_only=True))
        finally:
            wb.close()
        if not all_rows:
            return [], [], 0
        return all_rows[0], all_rows[1:], len(all_rows) - 1
    raise ValueError("Not a tabular file.")


def preview_file(raw_path: str, filter_text: str = "") -> dict:
    """Inspect a local CSV/TSV/XLSX/JSON/TXT/MD file read-only without changing it."""
    path = _validate_path(raw_path)
    ext = path.suffix.lower()
    needle = (filter_text or "").strip().lower()

    if ext in {".csv", ".tsv", ".xlsx"}:
        headers, rows, total_rows = _read_tabular(path)
        matched = (
            [r for r in rows if any(needle in cell.lower() for cell in r)]
            if needle else rows
        )
        return {
            "kind": "table",
            "name": path.name,
            "extension": ext,
            "headers": headers,
            "rows": matched[:MAX_ROWS],
            "totalRows": total_rows,
            "matchedRows": len(matched),
            "readOnly": True,
        }

    text = path.read_text(encoding="utf-8-sig", errors="replace")
    if ext == ".json":
        parsed = json.loads(text)
        preview = json.dumps(parsed, indent=2)[:4000]
        return {
            "kind": "json",
            "name": path.name,
            "extension": ext,
            "preview": preview,
            "topType": type(parsed).__name__,
            "count": len(parsed) if isinstance(parsed, (list, dict)) else 1,
            "readOnly": True,
        }

    lines = text.splitlines()
    matched_lines = [ln for ln in lines if needle in ln.lower()] if needle else lines
    return {
        "kind": "text",
        "name": path.name,
        "extension": ext,
        "preview": "\n".join(matched_lines[:MAX_ROWS])[:4000],
        "totalLines": len(lines),
        "matchedLines": len(matched_lines),
        "readOnly": True,
    }


def export_safe_copy(raw_path: str, filter_text: str = "") -> dict:
    """Write a filtered summary copy beside the original (NEVER modifies original)."""
    path = _validate_path(raw_path)
    stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{time.time_ns()}"
    ext = path.suffix.lower()
    needle = (filter_text or "").strip().lower()

    if ext in {".csv", ".tsv", ".xlsx"}:
        headers, rows, total_rows = _read_tabular(path)
        matched = [r for r in rows if any(needle in c.lower() for c in r)] if needle else rows
        out_path = path.with_name(f"{path.stem}.jarvis-copy-{stamp}.csv")
        with out_path.open("x", encoding="utf-8", newline="") as handle:
            writer = csv.writer(handle)
            if headers:
                writer.writerow(_literal(headers))
            writer.writerows(map(_literal, matched))
        return {
            "saved": True,
            "sourceName": path.name,
            "copyPath": str(out_path),
            "copyName": out_path.name,
            "rowsWritten": len(matched),
            "totalRows": total_rows,
            "originalTouched": False,
        }

    text = path.read_text(encoding="utf-8-sig", errors="replace")
    lines = text.splitlines()
    kept = [ln for ln in lines if needle in ln.lower()] if needle else lines
    out_ext = ".txt" if needle and ext == ".json" else ext
    out_path = path.with_name(f"{path.stem}.jarvis-copy-{stamp}{out_ext}")
    with out_path.open("x", encoding="utf-8") as handle:
        handle.write("\n".join(kept))
    return {
        "saved": True,
        "sourceName": path.name,
        "copyPath": str(out_path),
        "copyName": out_path.name,
        "linesWritten": len(kept),
        "totalLines": len(lines),
        "originalTouched": False,
    }
