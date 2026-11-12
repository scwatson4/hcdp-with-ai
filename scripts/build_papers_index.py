#!/usr/bin/env python3
"""Build backend/data/papers_index.json, the paper search's index (FB3 C, 12 Nov 2026).

Inputs (read only):
  --library-dir  the AI tool's library index (services/jetstream2/library_sync.py builds it; on the tool's server
                 /media/volume/hcdp_postgres_db_2/library/index): papers/*.md and culture/*.md, one file per Zotero
                 item, with full text where the tool may hold it, otherwise the abstract, otherwise the citation.
  --zotero       the website's copy of HCDP's Zotero group (backend/data/portal_seed/library.json, or the live
                 job's library.json): the citation shown for each work, and the works the tool has not indexed.

Output (gzipped JSON): per work its citation (title, authors, year, venue, DOI, link) and, per field (title, abstract,
text, authors), how
often each word and each two-word phrase occurs. No text is written: a restricted paper's words are counted, never
copied. The NOAA/NWS monthly precipitation summaries are left out (they are announcements, not papers).

Run:  python3 scripts/build_papers_index.py --library-dir /media/volume/hcdp_postgres_db_2/library/index
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import papers as P  # noqa: E402

HEADER = re.compile(r"<!--\s*hcdp-library\s+(\{.*?\})\s*-->", re.S)
PAGE = re.compile(r"<!--\s*page\s+\d+\s*-->")
NOTE = re.compile(r"^_(?:Full text|Library entry)[^\n]*_\s*$", re.M)
CITATION = re.compile(r"^\*\*Citation:\*\*[^\n]*$", re.M)
FIELD_LINE = re.compile(r"^\*\*[A-Za-z ]+:\*\*[^\n]*$", re.M)
TAG = re.compile(r"</?[a-zA-Z][^>]*>")
DOI_IN_URL = re.compile(r"(?:doi\.org/|doi:)(10\.\d{4,9}/[^\s?#]+)", re.I)
# Per work and field, at most this many two-word phrases (the most frequent; title and abstract keep all of theirs).
MAX_BODY_PHRASES = 800
MIN_BODY_PHRASE_TF = 2
MAX_ABSTRACT_CHARS = 2500


def is_nws(it: dict) -> bool:
    return (it.get("venue") or "").startswith("National Weather Service") or (it.get("authors") or "").startswith("NOAA/NWS")


def split_doc(text: str) -> tuple[str, str, str]:
    """(title, abstract, text) of one library file."""
    m = re.search(r"^# (.+)$", text, re.M)
    title = m.group(1).strip() if m else ""
    body = HEADER.sub("", text)
    if m:
        body = body.replace(m.group(0), "", 1)
    body = PAGE.sub(" ", NOTE.sub(" ", CITATION.sub(" ", FIELD_LINE.sub(" ", body))))
    abstract = ""
    am = re.search(r"^##\s+Abstract\s*$(.*?)(?=^##\s|\Z)", body, re.M | re.S)
    if am:
        # The abstract is the section's opening paragraphs, up to MAX_ABSTRACT_CHARS: a converted paper often has no
        # later "##" heading, and the rest of its text then belongs to the text field, not the abstract.
        paras, size = [], 0
        rest = [x for x in re.split(r"\n\s*\n", am.group(1)) if x.strip()]
        while rest and (not paras or size + len(rest[0]) <= MAX_ABSTRACT_CHARS):
            size += len(rest[0])
            paras.append(rest.pop(0))
        abstract = "\n\n".join(paras)
        body = body[:am.start()] + " " + "\n\n".join(rest) + " " + body[am.end():]
    return title, abstract, body


def counts(toks: list[str], cap_phrases: int | None) -> collections.Counter:
    c = collections.Counter(toks)
    grams = collections.Counter(P.phrases(toks))
    if cap_phrases is not None:
        grams = collections.Counter(dict(g for g in grams.most_common(cap_phrases) if g[1] >= MIN_BODY_PHRASE_TF))
    c.update(grams)
    return c


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--library-dir", required=True, type=Path)
    ap.add_argument("--zotero", type=Path, default=ROOT / "backend" / "data" / "portal_seed" / "library.json")
    ap.add_argument("--out", type=Path, default=P.INDEX_PATH)
    a = ap.parse_args()

    zot = json.loads(a.zotero.read_text(encoding="utf-8"))
    zitems = {it["key"]: it for it in zot.get("items") or [] if it.get("key")}
    works, kinds = [], collections.Counter()
    seen = set()
    for source in ("papers", "culture"):
        for f in sorted((a.library_dir / source).glob("*.md")):
            text = f.read_text(encoding="utf-8", errors="replace")
            hm = HEADER.search(text)
            head = json.loads(hm.group(1)) if hm else {}
            key = head.get("key") or f.stem
            title, abstract, body = split_doc(text)
            z = zitems.get(key, {})
            has_body = len(P.tokens(body)) >= 200
            kind = "fulltext" if has_body else ("abstract" if abstract.strip() else "citation")
            kinds[kind] += 1
            works.append(dict(key=key, source=source, z=z, head=head, title=z.get("title") or title, kind=kind,
                              fields={"t": z.get("title") or title, "a": abstract, "b": body if has_body else "", "p": z.get("authors") or ""}))
            seen.add(key)
    extra = 0
    for key, z in zitems.items():
        if key in seen or is_nws(z):
            continue
        works.append(dict(key=key, source="zotero", z=z, head={}, title=z.get("title") or "", kind="citation", fields={"t": z.get("title") or "", "a": "", "b": "", "p": z.get("authors") or ""}))
        kinds["citation"] += 1
        extra += 1

    per_work = []
    for w in works:
        fc, lens = {}, {}
        for f in P.FIELDS:
            toks = P.tokens(TAG.sub(" ", w["fields"][f]))
            lens[f] = len(toks)
            fc[f] = counts(toks, MAX_BODY_PHRASES if f == "b" else None)
        per_work.append((fc, lens))
    vocab: dict[str, int] = {}
    out_works = []
    for w, (fc, lens) in zip(works, per_work):
        z, head = w["z"], w["head"]
        rec = {}
        for f in P.FIELDS:
            flat = []
            for term, n in sorted(fc[f].items()):
                tid = vocab.setdefault(term, len(vocab))
                flat += [tid, n]
            rec[f] = flat
        url = (z.get("url") or head.get("url") or "").strip()
        doi = (head.get("doi") or "").strip()
        if not doi:
            m = DOI_IN_URL.search(url)
            doi = m.group(1) if m else ""
        if not url and doi:
            url = f"https://doi.org/{doi}"
        if not url:
            url = z.get("zotero") or ""
        year = str(z.get("year") or head.get("year") or "")
        out_works.append({"key": w["key"], "title": TAG.sub("", w["title"]).strip(), "authors": z.get("authors") or "", "year": year if re.fullmatch(r"\d{4}", year) else "",
                          "venue": z.get("venue") or "", "doi": doi, "url": url, "kind": w["kind"], "len": lens, **rec})
    inv = sorted(vocab, key=vocab.get)
    data = {
        "built_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "sources": {"library_dir": str(a.library_dir), "zotero": str(a.zotero), "zotero_fetched_at": zot.get("fetched_at")},
        "counts": {"works": len(out_works), "fulltext": kinds["fulltext"], "abstract": kinds["abstract"], "citation": kinds["citation"],
                   "zotero_items": len(zitems), "nws_left_out": sum(1 for z in zitems.values() if is_nws(z)), "not_in_tool_index": extra},
        "vocab": inv,
        "works": out_works,
    }
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    # mtime=0: the same inputs give the same bytes, so a rebuild with nothing new leaves git with nothing to commit
    a.out.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0) if a.out.suffix == ".gz" else raw)
    print(json.dumps(data["counts"]), f"{a.out.stat().st_size / 1e6:.1f} MB", f"{len(inv)} terms")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
