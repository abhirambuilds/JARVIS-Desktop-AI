"""Phase 11 tests for opaque-grant document store, PDF validation, PPTX OOXML parser, and converter fallback."""

import io
from pathlib import Path
import tempfile
import unittest
import zipfile

from pypdf import PdfWriter

from doc_convert import converter_status
from doc_store import DocumentStore, validate_bytes
from pptx_reader import parse_pptx


def _make_pdf(pages: int = 2) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=400, height=600)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _make_pptx(include_hidden: bool = True, include_macro: bool = False, bad_dtd: bool = False) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        zf.writestr(
            "ppt/presentation.xml",
            (
                '<!DOCTYPE x [<!ENTITY a "b">]>' if bad_dtd else ""
            )
            + '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<p:sldSz cx="12192000" cy="6858000"/>'
            '<p:sldIdLst>'
            '<p:sldId id="256" r:id="rId2"/>'
            '<p:sldId id="257" r:id="rId1"/>'
            '</p:sldIdLst></p:presentation>',
        )
        zf.writestr(
            "ppt/_rels/presentation.xml.rels",
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>'
            '</Relationships>',
        )
        # Note reversed slide order in sldIdLst: slide2 appears FIRST, slide1 SECOND!
        zf.writestr(
            "ppt/slides/slide1.xml",
            f'<p:sld {"show=\"0\"" if include_hidden else ""} '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
            '<p:cSld><p:spTree>'
            '<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>'
            '<p:txBody><a:p><a:r><a:t>Hidden Appendix</a:t></a:r></a:p></p:txBody></p:sp>'
            '</p:spTree></p:cSld></p:sld>',
        )
        zf.writestr(
            "ppt/slides/slide2.xml",
            '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
            '<p:cSld><p:spTree>'
            '<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>'
            '<p:spPr><a:xfrm><a:off x="1000000" y="500000"/><a:ext cx="8000000" cy="1000000"/></a:xfrm></p:spPr>'
            '<p:txBody><a:p><a:r><a:t>Capacitor Law</a:t></a:r></a:p></p:txBody></p:sp>'
            '<p:graphicFrame><a:tbl>'
            '<a:tr><a:tc><a:txBody><a:p><a:r><a:t>C</a:t></a:r></a:p></a:txBody></a:tc>'
            '<a:tc><a:txBody><a:p><a:r><a:t>10 uF</a:t></a:r></a:p></a:txBody></a:tc></a:tr>'
            '</a:tbl></p:graphicFrame>'
            '</p:spTree></p:cSld></p:sld>',
        )
        zf.writestr(
            "ppt/slides/_rels/slide2.xml.rels",
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>'
            '</Relationships>',
        )
        zf.writestr(
            "ppt/notesSlides/notesSlide1.xml",
            '<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
            '<p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr/></p:nvSpPr>'
            '<p:txBody><a:p><a:r><a:t>Steady DC implies dV/dt = 0.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>',
        )
        if include_macro:
            zf.writestr("ppt/vbaProject.bin", b"FAKE_MACRO")
    return buf.getvalue()


class Phase11DocsTests(unittest.TestCase):
    def test_pptx_order_tables_notes_hidden_and_macros(self):
        parsed = parse_pptx(_make_pptx(include_hidden=True, include_macro=True))
        self.assertEqual(parsed["slideCount"], 2)
        self.assertTrue(parsed["hasMacros"])
        # Reordered in presentation.xml: slide2 is index 1, slide1 (hidden) is index 2.
        self.assertEqual(parsed["slides"][0]["heading"], "Capacitor Law")
        self.assertFalse(parsed["slides"][0]["hidden"])
        self.assertEqual(parsed["slides"][0]["tables"][0]["rows"], [["C", "10 uF"]])
        self.assertIn("dV/dt = 0", parsed["slides"][0]["notes"])
        self.assertEqual(parsed["slides"][1]["heading"], "Hidden Appendix")
        self.assertTrue(parsed["slides"][1]["hidden"])
        self.assertTrue(any("Macros detected" in w for w in parsed["warnings"]))

    def test_rejects_dtd_corrupt_wrong_signature_and_path_traversal(self):
        with self.assertRaises(ValueError):
            parse_pptx(_make_pptx(bad_dtd=True))
        with self.assertRaises(ValueError):
            validate_bytes(b"not a pdf", ".pdf")
        with self.assertRaises(ValueError):
            validate_bytes(b"not a pptx", ".pptx")
        with self.assertRaises(ValueError):
            validate_bytes(b"", ".pdf")
        with self.assertRaises(ValueError):
            validate_bytes(b"exe", ".exe")

        # Zip traversal entry rejected.
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr("../evil.xml", "<x/>")
        with self.assertRaises(ValueError):
            parse_pptx(buf.getvalue())

    def test_document_store_same_name_distinct_source_ids_and_deleted_file(self):
        store = DocumentStore()
        with tempfile.TemporaryDirectory() as tmp:
            d1 = Path(tmp) / "a"
            d2 = Path(tmp) / "b"
            d1.mkdir()
            d2.mkdir()
            f1 = d1 / "lecture.pdf"
            f2 = d2 / "lecture.pdf"
            f1.write_bytes(_make_pdf(1))
            f2.write_bytes(_make_pdf(2))

            g1 = store.register_path(str(f1))
            g2 = store.register_path(str(f2))
            self.assertNotEqual(g1["sourceId"], g2["sourceId"])
            self.assertEqual(g1["pageCount"], 1)
            self.assertEqual(g2["pageCount"], 2)

            reopened = store.register_path(str(f1))
            self.assertEqual(g1["sourceId"], reopened["sourceId"])
            self.assertNotEqual(g1["grantId"], reopened["grantId"])
            f1.write_bytes(_make_pdf(2))
            with self.assertRaises(KeyError):
                store.get_bytes(reopened["grantId"])
            f1.unlink()
            with self.assertRaises(FileNotFoundError):
                store.get_bytes(g1["grantId"])

            store.release(g2["grantId"])
            with self.assertRaises(KeyError):
                store.get_parsed(g2["grantId"])

    def test_legacy_ppt_signature_and_converter_status(self):
        parsed = validate_bytes(b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1" + b"\x00" * 64, ".ppt")
        self.assertEqual(parsed["format"], "ppt")
        self.assertTrue(parsed["needsConversion"])
        status = converter_status()
        self.assertIn("guidance", status)


if __name__ == "__main__":
    unittest.main()
