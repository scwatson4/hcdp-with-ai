"""Website navigation tracking (OS41, option A of the 4 Nov 2026 proposal; approved 11 Nov 2026).

A first-party record of how the site is used, read on the admin "Journeys" page (/admin/journeys, behind ADMIN_KEY):
each visit as a timeline of the pages it opened, the questions it asked Ask AI, where Ask AI sent it, the dead ends,
and the downloads.

Privacy is part of the design:
- First party only: the browser posts its own events to POST /api/events on this site. No third-party script.
- No IP address, no user agent, no cookie and no fingerprint is stored. The connection's address is only counted in
  memory by the rate limiter, as on every other endpoint.
- A visit is a random id the tab makes for itself (sessionStorage, 30 minutes idle → a new one). It is not tied to a
  person, to the feedback name, or to any other visit of the same browser.
- Questions are stored as typed, with e-mail addresses, IP addresses and token-like strings replaced. Addresses outside
  the site keep their host and path only (no query, no fragment).
- Rows older than JOURNEYS_RETENTION_DAYS (default 90) are deleted: at start-up and then at most once an hour.
- JOURNEYS_RECORDING=0 turns recording off: the endpoint stores nothing, the browser sends nothing, and the site's
  one-line notice is not shown.

SQLite at EVENTS_DB (/app/state/events.sqlite in the container, next to the feedback store on the feedback_data
volume; backend/cache/events.sqlite in development). One short-lived connection per call behind a lock.
"""
from __future__ import annotations

import csv
import datetime as dt
import io
import json
import re
import sqlite3
import threading
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

VISIT_RE = re.compile(r"^[0-9a-f]{32}$")
# What a browser may record, and the fields each kind of event keeps (everything else is dropped).
TYPES = {
    "page": ("path", "device"),             # a page opened (pathname only; the viewer's address carries its map state)
    "ask": ("path", "text", "via"),         # a question sent to Ask AI, from `path`; via typed | voice | example | followup
    "answer": ("path", "to", "intent", "fallback", "ms"),  # where Ask AI sent it (`to`, or none), keyword fallback, latency
    "pick": ("path", "to", "text"),         # a typeahead row or a did-you-mean tile chosen (no AI call)
    "download": ("path", "to", "what"),     # a file or package downloaded (or ordered by e-mail)
    "outbound": ("path", "to"),             # a link to another site followed
    "wrong_page": ("path",),                # "Wrong page?" reported under an overview (the report itself is feedback)
    "notfound": ("path",),                  # the site's page-not-found
}
VIA = ("typed", "voice", "example", "followup", "chip", "link")
INTENTS = ("navigate", "info", "clarify", "analysis", "download", "open", "off_topic")
DEVICES = ("phone", "wide")
TEXT_MAX = 500
PATH_MAX = 300
WHAT_MAX = 80
BATCH_MAX = 40
VISIT_EVENTS_MAX = 600
MAX_AGE_MS = 15 * 60 * 1000  # an event may arrive up to 15 minutes late (a batch held by a hidden tab)
DEFAULT_RETENTION_DAYS = 90

_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
_IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
_TOKENISH = re.compile(r"\b(?:sk-|pk_|rk_|xox[abprs]-|ghp_|gho_|github_pat_|eyJ)[-_A-Za-z0-9.]{12,}|\b(?=[A-Za-z0-9_]*\d)(?=[A-Za-z0-9_]*[A-Za-z])[A-Za-z0-9_]{24,}\b")
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


def recording_from_env(value: str | None) -> bool:
    return (value or "1").strip().lower() not in ("0", "off", "false", "no")


def retention_from_env(value: str | None) -> int:
    try:
        n = int(str(value or DEFAULT_RETENTION_DAYS).strip())
    except ValueError:
        n = DEFAULT_RETENTION_DAYS
    return max(1, min(n, 365))


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _iso(t: dt.datetime) -> str:
    return t.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def clean_text(s, limit: int = TEXT_MAX, scrub: bool = True) -> str:
    """A question as typed, minus what could name or reach a person: e-mail and IP addresses, token-like strings.
    (`scrub` False for the site's own labels, such as a download's file name.)"""
    s = _CTRL.sub(" ", str(s or ""))
    if not scrub:
        return re.sub(r"\s+", " ", _EMAIL.sub("[email]", s)).strip()[:limit]
    s = _EMAIL.sub("[email]", s)
    s = _IPV4.sub("[address]", s)
    s = _TOKENISH.sub("[hidden]", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s[:limit]


def clean_ref(s) -> str | None:
    """A place: a path on this site (kept with its query; cut to 300 characters), or an outside address reduced to
    scheme, host and path. Anything else is None."""
    s = _CTRL.sub("", str(s or "")).strip()
    if not s:
        return None
    if s.startswith("/") and not s.startswith("//"):
        return s.split("#", 1)[0][:PATH_MAX]
    if re.match(r"^https?://", s, re.I):
        try:
            u = urlsplit(s)
        except ValueError:
            return None
        if not u.hostname:
            return None
        return f"{u.scheme.lower()}://{u.hostname.lower()}{u.path or ''}"[:PATH_MAX]
    return None


def clean_event(e: dict) -> dict | None:
    """One browser event reduced to the fields its type keeps; None for an unknown type or a malformed event."""
    if not isinstance(e, dict):
        return None
    kind = e.get("type")
    if kind not in TYPES:
        return None
    keep = TYPES[kind]
    out: dict = {"type": kind}
    path = clean_ref(e.get("path"))
    out["path"] = path if path and path.startswith("/") else None
    if "text" in keep:
        t = clean_text(e.get("text"))
        if kind == "ask" and not t:
            return None
        out["text"] = t or None
    if "to" in keep:
        out["to"] = clean_ref(e.get("to"))
        if kind in ("download", "outbound") and not out["to"] and not e.get("what"):
            return None
    if "via" in keep:
        out["via"] = e.get("via") if e.get("via") in VIA else "typed"
    if "intent" in keep:
        out["intent"] = e.get("intent") if e.get("intent") in INTENTS else None
    if "fallback" in keep:
        out["fallback"] = e.get("fallback") is True
    if "ms" in keep:
        try:
            out["ms"] = max(0, min(int(e.get("ms")), 600000))
        except (TypeError, ValueError):
            out["ms"] = None
    if "what" in keep:
        out["what"] = clean_text(e.get("what"), WHAT_MAX, scrub=False) or None
    if "device" in keep:
        out["device"] = e.get("device") if e.get("device") in DEVICES else None
    return out


def dead_ends(events: list[dict]) -> list[str | None]:
    """For each event of one visit (oldest first), the dead end it marks, or None:
    - "Page not found" (the site's 404);
    - "Wrong page" (the visitor said the overview's page was not the one);
    - "Keyword matches only" (Ask AI was not answering, so the server matched pages by keyword);
    - "No page, then left" (Ask AI answered without a page and the visit went nowhere after it);
    - "Left before the answer" (the last thing the visit did was ask)."""
    moved = ("page", "pick", "download", "outbound")
    out: list[str | None] = []
    for i, e in enumerate(events):
        t = e.get("type")
        why = None
        if t == "notfound":
            why = "Page not found"
        elif t == "wrong_page":
            why = "Wrong page"
        elif t == "answer" and e.get("fallback"):
            why = "Keyword matches only"
        elif t == "answer" and not e.get("to") and e.get("intent") != "analysis":
            if not any(x.get("type") in moved for x in events[i + 1:]):
                why = "No page, then left"
        elif t == "ask" and i == len(events) - 1:
            why = "Left before the answer"
        out.append(why)
    return out


def csv_cell(v) -> str:
    """A spreadsheet-safe cell: text that a spreadsheet would read as a formula (= + - @, a tab or a carriage return
    first) gets a leading apostrophe."""
    s = "" if v is None else str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


class JourneyStore:
    def __init__(self, path: str | Path, retention_days: int = DEFAULT_RETENTION_DAYS, clock=time.time):
        self.path = Path(path)
        self.retention_days = retention_from_env(str(retention_days))
        self.clock = clock
        self._lock = threading.Lock()
        self._pruned_at = 0.0
        with self._lock, self._connect() as c:
            c.execute("PRAGMA journal_mode=WAL")
            c.execute("CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, visit TEXT NOT NULL, at TEXT NOT NULL, type TEXT NOT NULL, "
                      "path TEXT, data TEXT)")
            c.execute("CREATE INDEX IF NOT EXISTS events_visit ON events (visit, at)")
            c.execute("CREATE INDEX IF NOT EXISTS events_at ON events (at)")
        self.prune()

    def _connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        c = sqlite3.connect(self.path, timeout=5)
        c.row_factory = sqlite3.Row
        return c

    def _utcnow(self) -> dt.datetime:
        return dt.datetime.fromtimestamp(self.clock(), dt.timezone.utc)

    # ----- retention -------------------------------------------------------------
    def prune(self) -> int:
        """Delete every row older than the retention period; returns how many went."""
        cutoff = _iso(self._utcnow() - dt.timedelta(days=self.retention_days))
        with self._lock, self._connect() as c:
            n = c.execute("DELETE FROM events WHERE at < ?", (cutoff,)).rowcount
        self._pruned_at = self.clock()
        return n

    def _maybe_prune(self) -> None:
        if self.clock() - self._pruned_at >= 3600:
            self.prune()

    # ----- writes ------------------------------------------------------------------
    def add(self, visit: str, events: list[dict]) -> int:
        """Store one batch of a visit's events (already cleaned); each may carry `ago` (ms before now). Returns how
        many were stored (a visit holds at most VISIT_EVENTS_MAX)."""
        if not VISIT_RE.match(visit or ""):
            return 0
        self._maybe_prune()
        now = self._utcnow()
        rows = []
        for e in events[:BATCH_MAX]:
            ago = e.pop("ago", 0)
            try:
                ago = max(0, min(int(ago), MAX_AGE_MS))
            except (TypeError, ValueError):
                ago = 0
            at = _iso(now - dt.timedelta(milliseconds=ago))
            data = {k: v for k, v in e.items() if k not in ("type", "path") and v not in (None, False, "")}
            rows.append((visit, at, e["type"], e.get("path"), json.dumps(data, ensure_ascii=False) if data else None))
        if not rows:
            return 0
        with self._lock, self._connect() as c:
            have = int(c.execute("SELECT COUNT(*) FROM events WHERE visit = ?", (visit,)).fetchone()[0])
            room = max(0, VISIT_EVENTS_MAX - have)
            rows = rows[:room]
            if rows:
                c.executemany("INSERT INTO events (visit, at, type, path, data) VALUES (?, ?, ?, ?, ?)", rows)
        return len(rows)

    # ----- reads (the admin) -----------------------------------------------------------
    def _events_since(self, since: str) -> list[dict]:
        with self._lock, self._connect() as c:
            cur = c.execute("SELECT visit, at, type, path, data FROM events WHERE at >= ? ORDER BY visit, at, id", (since,))
            out = []
            for r in cur.fetchall():
                d = {"visit": r["visit"], "at": r["at"], "type": r["type"], "path": r["path"]}
                try:
                    d.update(json.loads(r["data"]) if r["data"] else {})
                except ValueError:
                    pass
                out.append(d)
            return out

    def journeys(self, days: int = 7, dead_only: bool = False, limit: int = 200) -> dict:
        """The visits that started in the last `days` days, newest first, each a timeline with its dead ends marked,
        and the totals, top questions and top destinations over them."""
        days = max(1, min(int(days), self.retention_days))
        since = _iso(self._utcnow() - dt.timedelta(days=days))
        by_visit: dict[str, list[dict]] = {}
        for e in self._events_since(since):
            by_visit.setdefault(e.pop("visit"), []).append(e)
        visits = []
        for vid, evs in by_visit.items():
            marks = dead_ends(evs)
            for e, why in zip(evs, marks):
                if why:
                    e["dead"] = why
            device = next((e.get("device") for e in evs if e.get("device")), None)
            visits.append({
                "visit": vid, "start": evs[0]["at"], "end": evs[-1]["at"], "device": device, "count": len(evs),
                "pages": sum(1 for e in evs if e["type"] == "page"), "asks": sum(1 for e in evs if e["type"] == "ask"),
                "downloads": sum(1 for e in evs if e["type"] == "download"), "dead_ends": sum(1 for m in marks if m),
                "events": evs,
            })
        visits.sort(key=lambda v: v["start"], reverse=True)
        asks = [e for v in visits for e in v["events"] if e["type"] == "ask" and e.get("text")]
        dests = [e["to"] for v in visits for e in v["events"] if e["type"] in ("answer", "pick") and e.get("to")]
        totals = {
            "visits": len(visits), "with_ask": sum(1 for v in visits if v["asks"]), "asks": len(asks),
            "dead_ends": sum(v["dead_ends"] for v in visits), "downloads": sum(v["downloads"] for v in visits),
            "with_download": sum(1 for v in visits if v["downloads"]),
        }
        top_q = Counter(" ".join(a["text"].lower().split()) for a in asks).most_common(10)
        top_d = Counter(d.split("?", 1)[0] for d in dests).most_common(10)
        shown = [v for v in visits if v["dead_ends"]] if dead_only else visits
        return {"days": days, "totals": totals, "top_questions": [{"text": t, "count": n} for t, n in top_q],
                "top_destinations": [{"to": t, "count": n} for t, n in top_d], "visits": shown[: max(1, min(int(limit), 1000))]}

    def csv(self, days: int = 7) -> str:
        """Every event of the period, one row each (oldest first within a visit), for a spreadsheet; formulas escaped."""
        data = self.journeys(days, limit=1000)
        out = io.StringIO()
        out.write("﻿")
        w = csv.writer(out, lineterminator="\r\n")
        cols = ["visit", "at", "type", "path", "text", "to", "via", "intent", "fallback", "ms", "what", "device", "dead_end"]
        w.writerow(cols)
        for v in data["visits"]:
            for e in v["events"]:
                row = {**e, "visit": v["visit"], "dead_end": e.get("dead")}
                w.writerow([csv_cell(row.get(k)) for k in cols])
        return out.getvalue()
