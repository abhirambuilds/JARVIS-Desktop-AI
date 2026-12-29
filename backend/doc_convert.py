"""Safe local fidelity fallback for complex slides and legacy .ppt files (Phase 11.05).

Uses an installed LibreOffice/soffice binary ONLY when present, inside an isolated
temporary directory with read-only input, timeout, and automatic cleanup.
Never modifies the original file and gives explicit export instructions when unavailable.
"""

from pathlib import Path
import shutil
import subprocess
import tempfile


def find_converter() -> str | None:
    for candidate in ("soffice", "libreoffice"):
        found = shutil.which(candidate)
        if found:
            return found
    for win_path in (
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ):
        if Path(win_path).is_file():
            return win_path
    return None


def converter_status() -> dict:
    binary = find_converter()
    return {
        "available": bool(binary),
        "tool": Path(binary).name if binary else None,
        "guidance": (
            "Local slide converter ready (isolated temp conversion)."
            if binary
            else "LibreOffice is not installed. For legacy .ppt files or complex SmartArt/charts, "
                 "export a copy as .pptx or .pdf from PowerPoint (File → Save As) and open that copy here. "
                 "Your original file stays untouched."
        ),
    }


def convert_to_pdf_isolated(source_path: Path, timeout_sec: int = 45) -> tuple[bytes | None, str]:
    """Convert .ppt/.pptx to PDF bytes inside an isolated temp dir (never modifies original)."""
    binary = find_converter()
    if not binary:
        return None, converter_status()["guidance"]
    if not source_path.is_file():
        return None, "Source file no longer exists."
    with tempfile.TemporaryDirectory(prefix="jarvis-convert-") as tmp:
        out_dir = Path(tmp) / "out"
        profile_dir = Path(tmp) / "profile"
        out_dir.mkdir(parents=True, exist_ok=True)
        profile_dir.mkdir(parents=True, exist_ok=True)
        # Copy source into temp dir so converter never writes lock files next to original.
        staged = Path(tmp) / ("input" + source_path.suffix.lower())
        shutil.copyfile(source_path, staged)
        try:
            proc = subprocess.run(
                [
                    binary,
                    f"-env:UserInstallation=file:///{profile_dir.as_posix()}",
                    "--headless",
                    "--norestore",
                    "--nolockcheck",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    str(out_dir),
                    str(staged),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=timeout_sec,
                check=False,
            )
        except subprocess.TimeoutExpired:
            return None, "Slide conversion timed out."
        except OSError:
            return None, "Could not launch the local converter."
        produced = out_dir / "input.pdf"
        if proc.returncode != 0 or not produced.is_file():
            return None, "Local conversion failed. Export as PDF from PowerPoint manually."
        return produced.read_bytes(), ""
