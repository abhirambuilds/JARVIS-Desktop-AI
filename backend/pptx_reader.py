"""Strict, read-only pure-Python PPTX (OOXML) parser for Phase 11.

Safety invariants:
  - Zip-bomb & path-traversal limits (entry count, entry size, total bytes).
  - Uses stdlib xml.etree.ElementTree (rejects DTD/ENTITY declarations explicitly).
  - Never executes macros (vbaProject.bin flagged & ignored), never fetches linked assets.
  - Preserves slide order from ppt/presentation.xml, slide IDs, hidden flag,
    headings, shapes, text runs, tables, image relationships, speaker notes,
    and normalized bounding boxes [0..1].
"""

import base64
import posixpath
import re
import xml.etree.ElementTree as ET
import zipfile

NS = {
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}

MAX_ENTRIES = 2000
MAX_ENTRY_BYTES = 25 * 1024 * 1024
MAX_TOTAL_BYTES = 120 * 1024 * 1024
MAX_SLIDES = 300
MAX_INLINE_IMAGE_BYTES = 4 * 1024 * 1024
_SAFE_IMG_EXT = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}


def _safe_xml(data: bytes) -> ET.Element:
    if len(data) > MAX_ENTRY_BYTES:
        raise ValueError("XML entry exceeds safe size limit.")
    # Reject DTD/entity declarations to eliminate entity-expansion (billion laughs) risks.
    head = data[:4096].lower()
    if b"<!doctype" in head or b"<!entity" in head:
        raise ValueError("XML contains disallowed DTD or entity declaration.")
    return ET.fromstring(data)


def _check_archive(zf: zipfile.ZipFile) -> dict:
    infos = zf.infolist()
    if len(infos) > MAX_ENTRIES:
        raise ValueError(f"Presentation archive has too many entries ({len(infos)} > {MAX_ENTRIES}).")
    total = 0
    has_macros = False
    for info in infos:
        name = info.filename.replace("\\", "/")
        if name.startswith("/") or ".." in name.split("/"):
            raise ValueError("Archive contains unsafe path entry.")
        if info.file_size > MAX_ENTRY_BYTES:
            raise ValueError(f"Archive entry '{name}' exceeds safe size limit.")
        total += info.file_size
        if total > MAX_TOTAL_BYTES:
            raise ValueError("Presentation uncompressed size exceeds safe limit.")
        if "vbaproject.bin" in name.lower():
            has_macros = True
    names = {i.filename.replace("\\", "/") for i in infos}
    if "[Content_Types].xml" not in names or "ppt/presentation.xml" not in names:
        raise ValueError("Invalid PPTX archive: missing presentation metadata.")
    return {"hasMacros": has_macros, "entryCount": len(infos), "totalBytes": total, "names": names}


def _read_rels(zf: zipfile.ZipFile, names: set[str], rel_path: str) -> dict[str, dict]:
    if rel_path not in names:
        return {}
    root = _safe_xml(zf.read(rel_path))
    rels: dict[str, dict] = {}
    for el in root.findall("rel:Relationship", NS):
        rid = el.attrib.get("Id", "")
        target = el.attrib.get("Target", "")
        rtype = el.attrib.get("Type", "")
        mode = el.attrib.get("TargetMode", "Internal")
        if rid:
            rels[rid] = {"target": target, "type": rtype, "external": mode.lower() == "external"}
    return rels


def _resolve_part(base_part: str, target: str) -> str:
    if target.startswith("/"):
        return posixpath.normpath(target.lstrip("/"))
    return posixpath.normpath(posixpath.join(posixpath.dirname(base_part), target))


def _shape_box(sp: ET.Element, slide_w: int, slide_h: int) -> dict[str, float]:
    xfrm = sp.find(".//a:xfrm", NS)
    if xfrm is None:
        return {"x": 0.0, "y": 0.0, "w": 0.0, "h": 0.0}
    off = xfrm.find("a:off", NS)
    ext = xfrm.find("a:ext", NS)
    if off is None or ext is None:
        return {"x": 0.0, "y": 0.0, "w": 0.0, "h": 0.0}
    try:
        x = max(0.0, min(1.0, int(off.attrib.get("x", 0)) / max(1, slide_w)))
        y = max(0.0, min(1.0, int(off.attrib.get("y", 0)) / max(1, slide_h)))
        w = max(0.0, min(1.0 - x, int(ext.attrib.get("cx", 0)) / max(1, slide_w)))
        h = max(0.0, min(1.0 - y, int(ext.attrib.get("cy", 0)) / max(1, slide_h)))
        return {"x": round(x, 4), "y": round(y, 4), "w": round(w, 4), "h": round(h, 4)}
    except ValueError:
        return {"x": 0.0, "y": 0.0, "w": 0.0, "h": 0.0}


def _extract_runs(parent: ET.Element) -> list[dict]:
    paragraphs: list[dict] = []
    for p_el in parent.findall(".//a:p", NS):
        runs = [t.text for t in p_el.findall(".//a:t", NS) if t.text]
        text = "".join(runs).strip()
        if text:
            paragraphs.append({"text": text})
    return paragraphs


def _extract_tables(slide_el: ET.Element, slide_w: int, slide_h: int) -> list[dict]:
    tables: list[dict] = []
    for gf in slide_el.findall(".//p:graphicFrame", NS):
        tbl = gf.find(".//a:tbl", NS)
        if tbl is None:
            continue
        rows: list[list[str]] = []
        for tr in tbl.findall("a:tr", NS):
            row = []
            for tc in tr.findall("a:tc", NS):
                cell_text = " ".join(p["text"] for p in _extract_runs(tc)).strip()
                row.append(cell_text)
            if any(row):
                rows.append(row)
        if rows:
            tables.append({"rows": rows, "bounds": _shape_box(gf, slide_w, slide_h)})
    return tables


def _extract_notes(zf: zipfile.ZipFile, names: set[str], slide_rels: dict[str, dict], slide_part: str) -> str:
    for info in slide_rels.values():
        if info["external"] or "notesSlide" not in info["type"]:
            continue
        notes_part = _resolve_part(slide_part, info["target"])
        if notes_part not in names:
            continue
        try:
            notes_el = _safe_xml(zf.read(notes_part))
            texts = []
            for sp in notes_el.findall(".//p:sp", NS):
                ph = sp.find(".//p:ph", NS)
                if ph is not None and ph.attrib.get("type") in {"sldNum", "hdr", "ftr", "dt"}:
                    continue
                for para in _extract_runs(sp):
                    texts.append(para["text"])
            return "\n".join(texts).strip()
        except (ET.ParseError, ValueError):
            return ""
    return ""


def parse_pptx(data: bytes) -> dict:
    """Parse PPTX bytes safely and return structured slides, notes, figures, and warnings."""
    import io

    try:
        zf = zipfile.ZipFile(io.BytesIO(data), mode="r")
    except zipfile.BadZipFile as exc:
        raise ValueError("Corrupt or unreadable PPTX file.") from exc

    with zf:
        meta = _check_archive(zf)
        names: set[str] = meta["names"]
        pres = _safe_xml(zf.read("ppt/presentation.xml"))
        pres_rels = _read_rels(zf, names, "ppt/_rels/presentation.xml.rels")

        sz = pres.find("p:sldSz", NS)
        slide_w = int(sz.attrib.get("cx", 12192000)) if sz is not None else 12192000
        slide_h = int(sz.attrib.get("cy", 6858000)) if sz is not None else 6858000

        sld_ids = pres.findall("p:sldIdLst/p:sldId", NS)
        if len(sld_ids) > MAX_SLIDES:
            raise ValueError(f"Presentation has too many slides ({len(sld_ids)} > {MAX_SLIDES}).")

        slides: list[dict] = []
        warnings: list[str] = []
        if meta["hasMacros"]:
            warnings.append("Macros detected and ignored (macros are never executed).")

        for idx, sld_ref in enumerate(sld_ids, start=1):
            slide_uid = sld_ref.attrib.get("id", str(idx))
            rid = sld_ref.attrib.get(f"{{{NS['r']}}}id", "")
            rel = pres_rels.get(rid)
            if not rel or rel["external"]:
                warnings.append(f"Slide {idx}: missing or external slide relationship.")
                continue
            slide_part = _resolve_part("ppt/presentation.xml", rel["target"])
            if slide_part not in names:
                warnings.append(f"Slide {idx}: referenced slide file '{slide_part}' is missing.")
                continue

            slide_el = _safe_xml(zf.read(slide_part))
            hidden = slide_el.attrib.get("show", "1") == "0"
            slide_rel_path = posixpath.join(posixpath.dirname(slide_part), "_rels", posixpath.basename(slide_part) + ".rels")
            slide_rels = _read_rels(zf, names, slide_rel_path)

            heading = ""
            blocks: list[dict] = []
            unsupported: list[str] = []

            for sp in slide_el.findall(".//p:sp", NS):
                ph = sp.find(".//p:ph", NS)
                ph_type = ph.attrib.get("type", "") if ph is not None else ""
                paras = _extract_runs(sp)
                if not paras:
                    continue
                text = "\n".join(p["text"] for p in paras)
                bounds = _shape_box(sp, slide_w, slide_h)
                if not heading and ph_type in {"title", "ctrTitle"}:
                    heading = text.splitlines()[0][:140]
                blocks.append({
                    "kind": "title" if ph_type in {"title", "ctrTitle"} else "text",
                    "text": text,
                    "bounds": bounds,
                })

            if not heading and blocks:
                heading = blocks[0]["text"].splitlines()[0][:140]

            tables = _extract_tables(slide_el, slide_w, slide_h)

            images: list[dict] = []
            for pic in slide_el.findall(".//p:pic", NS):
                blip = pic.find(".//a:blip", NS)
                if blip is None:
                    continue
                embed_id = blip.attrib.get(f"{{{NS['r']}}}embed", "")
                link_id = blip.attrib.get(f"{{{NS['r']}}}link", "")
                if link_id and not embed_id:
                    unsupported.append("External linked image skipped (local-only safety).")
                    continue
                img_rel = slide_rels.get(embed_id)
                if not img_rel or img_rel["external"]:
                    unsupported.append("Missing image relationship.")
                    continue
                img_part = _resolve_part(slide_part, img_rel["target"])
                if img_part not in names:
                    unsupported.append(f"Missing embedded image '{posixpath.basename(img_part)}'.")
                    continue
                ext = posixpath.splitext(img_part)[1].lower()
                mime = _SAFE_IMG_EXT.get(ext)
                raw_img = zf.read(img_part)
                if mime and len(raw_img) <= MAX_INLINE_IMAGE_BYTES:
                    data_url = f"data:{mime};base64,{base64.b64encode(raw_img).decode('ascii')}"
                else:
                    data_url = ""
                    unsupported.append(f"Image '{posixpath.basename(img_part)}' format/size skipped.")
                images.append({
                    "name": posixpath.basename(img_part),
                    "bounds": _shape_box(pic, slide_w, slide_h),
                    "dataUrl": data_url,
                })

            # Flag unsupported complex visuals explicitly (charts, SmartArt, OLE, audio/video).
            raw_xml = zf.read(slide_part)
            if b"drawingml/2006/chart" in raw_xml:
                unsupported.append("Embedded chart (export slide as PDF/image for full visual fidelity).")
            if b"drawingml/2006/diagram" in raw_xml:
                unsupported.append("SmartArt diagram (layout may differ from PowerPoint).")
            if b"oleObj" in raw_xml:
                unsupported.append("Embedded OLE object (not executed or rendered).")
            if b"videoFile" in raw_xml or b"audioFile" in raw_xml:
                unsupported.append("Embedded media clip (skipped in reader).")
            if unsupported:
                for u in set(unsupported):
                    warnings.append(f"Slide {idx}: {u}")

            notes = _extract_notes(zf, names, slide_rels, slide_part)
            full_text_parts = [b["text"] for b in blocks]
            for tbl in tables:
                for r in tbl["rows"]:
                    full_text_parts.append(" | ".join(r))
            full_text = "\n".join(full_text_parts).strip()

            slides.append({
                "index": idx,
                "slideId": f"s-{slide_uid}",
                "heading": heading or f"Slide {idx}",
                "hidden": hidden,
                "text": full_text,
                "blocks": blocks,
                "tables": tables,
                "images": images,
                "notes": notes,
                "unsupported": sorted(set(unsupported)),
                "widthEmu": slide_w,
                "heightEmu": slide_h,
            })

        return {
            "format": "pptx",
            "slideCount": len(slides),
            "hasMacros": meta["hasMacros"],
            "warnings": warnings,
            "slides": slides,
            "aspect": round(slide_w / max(1, slide_h), 4),
        }
