#!/usr/bin/env python3
"""Copy the generic profile files from templates/defaults/ to their real paths.

The real files (CLAUDE.md, the job-application-assistant profile files,
cv/main_example.tex) hold personal data and are git-ignored, so a fresh clone
(or CI) has none of them. By default only missing files are copied; an existing
personal file is never overwritten unless --force is given.

    python tools/restore_defaults.py            # fill in missing files
    python tools/restore_defaults.py --force    # overwrite with the defaults
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DEFAULTS = REPO / "templates" / "defaults"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--force", action="store_true", help="overwrite existing files")
    args = ap.parse_args()
    copied = kept = 0
    for src in sorted(p for p in DEFAULTS.rglob("*") if p.is_file()):
        rel = src.relative_to(DEFAULTS)
        if rel.as_posix() == "README.md":
            continue
        dst = REPO / rel
        if dst.exists() and not args.force:
            kept += 1
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        copied += 1
        print(f"restored {rel.as_posix()}")
    print(f"restore_defaults: {copied} copied, {kept} kept")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
