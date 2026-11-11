#!/usr/bin/env python3
"""Write frontend/src/portal/pageTitles.json: {our path: the page's grey title band} for every mirrored page whose HCDP
copy has a band (UI3 A, 11 Nov). A page that is still loading draws that band at once, so its title shows before the
copy arrives. Built from the committed seed (backend/data/portal_seed); no network.  Run:  python3 scripts/page_titles.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import portal_routes as routes  # noqa: E402


def main() -> int:
    seed = routes.SEED_DIR
    paths = list(routes.MIRRORED) + [prefix + s for prefix, slugs in routes.FAMILIES.items() for s in slugs] + list(routes.ALIASES)
    out: dict[str, str] = {}
    for path in paths:
        slug = routes.slug_for_path(path)
        f = seed / f"{routes.file_stem(slug)}.json" if slug else None
        if not f or not f.exists():
            continue
        band = (json.loads(f.read_text()).get("band") or "").strip()
        if band:
            out[path] = band
    dest = ROOT / "frontend" / "src" / "portal" / "pageTitles.json"
    dest.write_text(json.dumps(dict(sorted(out.items())), ensure_ascii=False, indent=0) + "\n")
    print(f"{len(out)} titles → {dest.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
