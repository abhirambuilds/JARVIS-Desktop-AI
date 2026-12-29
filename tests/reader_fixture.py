"""Synthetic reader inputs for Electron smoke tests only."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from test_phase11_docs import _make_pdf, _make_pptx

if __name__ == "__main__":
    Path("tmp/reader-audit.pdf").write_bytes(_make_pdf())
    Path("tmp/reader-audit.pptx").write_bytes(_make_pptx())
