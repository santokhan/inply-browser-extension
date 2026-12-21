from __future__ import annotations

import json
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DIST_DIR = ROOT / "dist"
MANIFEST_PATH = DIST_DIR / "manifest.json"


def main() -> int:
    if not MANIFEST_PATH.is_file():
        raise FileNotFoundError("Build the extension before packaging it. Run npm run build.")

    with MANIFEST_PATH.open(encoding="utf-8") as manifest_file:
        manifest = json.load(manifest_file)
    version = str(manifest.get("version", "")).strip()
    if not version:
        raise ValueError("The built manifest does not contain a version.")

    zip_path = ROOT / f"tenddoo-{version}.zip"
    files = [path for path in DIST_DIR.rglob("*") if path.is_file()]
    temporary_zip = ROOT / f".tenddoo-{version}.tmp.zip"

    try:
        with zipfile.ZipFile(temporary_zip, "w", zipfile.ZIP_DEFLATED) as archive:
            for file_path in files:
                archive.write(file_path, file_path.relative_to(DIST_DIR).as_posix())
        temporary_zip.replace(zip_path)
    finally:
        if temporary_zip.exists():
            temporary_zip.unlink()

    print(f"Packaged {len(files)} files into {zip_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
