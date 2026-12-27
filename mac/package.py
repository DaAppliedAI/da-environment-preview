"""Package a clean workspace without local build products, user state or signing material."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import subprocess
import sys

if len(sys.argv) != 2:
    sys.exit("Usage: python3 mac/package.py NEW.zip")
with TemporaryDirectory() as work:
    root = Path(work) / "Da-Environment-Mac"
    subprocess.run(["node", str(Path(__file__).with_name("build.mjs")), str(root)], check=True)
    with ZipFile(sys.argv[1], "x") as bundle:
        for src in sorted(root.rglob("*")):
            if not src.is_file() or src.name.startswith("."):
                continue
            entry = ZipInfo(src.relative_to(work).as_posix(), (2026, 12, 27, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (0o100755 if src.name == "build.sh" else 0o100644) << 16
            bundle.writestr(entry, src.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
