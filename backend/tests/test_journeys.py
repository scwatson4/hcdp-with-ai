"""OS41 (11 Nov 2026): the visit timelines behind the admin "Journeys" page, and the privacy rules they keep."""
import csv
import io
import sqlite3
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as appmod  # noqa: E402
import journeys as jr  # noqa: E402

V1, V2 = "a" * 32, "b" * 32
K = {"X-Admin-Key": "correct-horse"}


def client(tmp_path, recording=True, key="correct-horse", retention=90):
    appmod.app.state.journeys = jr.JourneyStore(tmp_path / "events.sqlite", retention)
    appmod.app.state.journeys_recording = recording
    appmod.app.state.journeys_retention = retention
    appmod.app.state.events_limiter = appmod.RateLimiter(per_minute=100, per_hour=1000, global_per_day=10000)
    appmod.app.state.admin_key = key
    return TestClient(appmod.app)


VISIT = [
    {"type": "page", "path": "/", "device": "phone", "ago": 9000},
    {"type": "ask", "path": "/", "text": "rainfall map for Kauai, mail me at ikaika@example.org", "via": "typed", "ago": 8000},
    {"type": "answer", "path": "/", "to": "/viewer/rainfall/day/2026-09-07/kauai", "intent": "navigate", "ms": 2100, "ago": 6000},
    {"type": "page", "path": "/viewer/rainfall/day/2026-09-07/kauai", "ago": 5000},
    {"type": "download", "path": "/viewer/rainfall/day/2026-09-07/kauai", "to": "https://ikeauth.its.hawaii.edu/files/v2/x.tif?token=SECRET#frag", "what": "GeoTIFF", "ago": 3000},
    {"type": "ask", "path": "/viewer/rainfall/day/2026-09-07/kauai", "text": "what is the wettest place", "via": "voice", "ago": 2000},
    {"type": "answer", "path": "/viewer/rainfall/day/2026-09-07/kauai", "to": None, "intent": "info", "ms": 1500, "ago": 1000},
]


def test_events_are_cleaned_stored_and_read_back_as_a_timeline_with_dead_ends(tmp_path):
    c = client(tmp_path)
    assert c.get("/api/events/config").json() == {"recording": True, "retention_days": 90}
    r = c.post("/api/events", json={"visit": V1, "events": VISIT + [{"type": "keylogger", "keys": "x"}, {"type": "ask", "text": "  "}]})
    assert r.status_code == 200 and r.json() == {"ok": True, "stored": 7}
    c.post("/api/events", json={"visit": V2, "events": [{"type": "page", "path": "/nope"}, {"type": "notfound", "path": "/nope"}, {"type": "ask", "path": "/nope", "text": "fire map"}]})
    assert c.get("/api/admin/journeys").status_code == 401 and c.get("/api/admin/journeys", headers={"X-Admin-Key": "x"}).status_code == 401
    d = c.get("/api/admin/journeys", headers=K).json()
    assert d["recording"] is True and d["retention_days"] == 90 and d["days"] == 7
    assert d["totals"] == {"visits": 2, "with_ask": 2, "asks": 3, "dead_ends": 3, "downloads": 1, "with_download": 1}
    v1 = next(v for v in d["visits"] if v["visit"] == V1)
    assert v1["device"] == "phone" and v1["asks"] == 2 and v1["downloads"] == 1 and v1["pages"] == 2
    types = [e["type"] for e in v1["events"]]
    assert types == ["page", "ask", "answer", "page", "download", "ask", "answer"]                 # oldest first, by the `ago` offsets
    ask = v1["events"][1]
    assert ask["text"] == "rainfall map for Kauai, mail me at [email]" and ask["via"] == "typed"   # no e-mail address kept
    dl = v1["events"][4]
    assert dl["to"] == "https://ikeauth.its.hawaii.edu/files/v2/x.tif" and "SECRET" not in str(d)  # outside addresses lose query and fragment
    assert v1["events"][6]["dead"] == "No page, then left" and "dead" not in v1["events"][2]
    v2 = next(v for v in d["visits"] if v["visit"] == V2)
    assert [e.get("dead") for e in v2["events"]] == [None, "Page not found", "Left before the answer"]
    assert d["top_questions"][0]["count"] == 1 and {q["text"] for q in d["top_questions"]} >= {"fire map"}
    assert d["top_destinations"] == [{"to": "/viewer/rainfall/day/2026-09-07/kauai", "count": 1}]
    only = c.get("/api/admin/journeys", params={"dead": 1}, headers=K).json()
    assert {v["visit"] for v in only["visits"]} == {V1, V2}


def test_nothing_about_the_connection_is_stored(tmp_path):
    c = client(tmp_path)
    c.post("/api/events", json={"visit": V1, "events": VISIT}, headers={"User-Agent": "Ikaika-Browser/1.0", "X-Forwarded-For": "198.51.100.7"})
    with sqlite3.connect(tmp_path / "events.sqlite") as db:
        cols = [r[1] for r in db.execute("PRAGMA table_info(events)").fetchall()]
        dump = "\n".join(str(r) for r in db.execute("SELECT * FROM events").fetchall())
    assert cols == ["id", "visit", "at", "type", "path", "data"]
    assert "198.51.100.7" not in dump and "testclient" not in dump and "Ikaika-Browser" not in dump and "ikaika@example.org" not in dump


def test_recording_off_stores_nothing_and_says_so(tmp_path):
    c = client(tmp_path, recording=False)
    assert c.get("/api/events/config").json()["recording"] is False
    r = c.post("/api/events", json={"visit": V1, "events": VISIT})
    assert r.status_code == 200 and r.json() == {"ok": True, "stored": 0, "recording": False}
    d = c.get("/api/admin/journeys", headers=K).json()
    assert d["recording"] is False and d["visits"] == []
    assert jr.recording_from_env("0") is False and jr.recording_from_env("off") is False and jr.recording_from_env(None) is True and jr.recording_from_env("1") is True


def test_validation_limits_and_the_admin_key(tmp_path):
    c = client(tmp_path)
    assert c.post("/api/events", json={"visit": "x" * 32, "events": VISIT}).status_code == 400
    assert c.post("/api/events", json={"visit": "a" * 31, "events": VISIT}).status_code == 422
    assert c.post("/api/events", json={"visit": V1, "events": [{"type": "page", "path": "/"}] * 41}).status_code == 422
    appmod.app.state.events_limiter = appmod.RateLimiter(per_minute=1, per_hour=10, global_per_day=100)
    assert c.post("/api/events", json={"visit": V1, "events": VISIT[:1]}).status_code == 200
    assert c.post("/api/events", json={"visit": V1, "events": VISIT[:1]}).status_code == 429
    c = client(tmp_path, key="")
    assert c.get("/api/admin/journeys", headers=K).status_code == 404 and c.get("/api/admin/journeys.csv", headers=K).status_code == 404


def test_a_visit_holds_at_most_its_cap(tmp_path):
    s = jr.JourneyStore(tmp_path / "e.sqlite")
    total = sum(s.add(V1, [{"type": "page", "path": f"/p{i}"} for i in range(40)]) for _ in range(20))
    assert total == jr.VISIT_EVENTS_MAX


def test_rows_older_than_the_retention_period_are_deleted(tmp_path):
    now = [time.time()]
    s = jr.JourneyStore(tmp_path / "e.sqlite", retention_days=30, clock=lambda: now[0])
    s.add(V1, [jr.clean_event({"type": "page", "path": "/"})])
    now[0] += 29 * 86400
    s.add(V2, [jr.clean_event({"type": "page", "path": "/data"})])
    assert s.prune() == 0
    now[0] += 2 * 86400                                                   # V1 is 31 days old, V2 two days
    assert s.prune() == 1
    with sqlite3.connect(tmp_path / "e.sqlite") as db:
        assert [r[0] for r in db.execute("SELECT visit FROM events")] == [V2]
    now[0] += 3601 + 40 * 86400                                          # a write after an hour prunes by itself
    s.add(V1, [jr.clean_event({"type": "page", "path": "/"})])
    with sqlite3.connect(tmp_path / "e.sqlite") as db:
        assert [r[0] for r in db.execute("SELECT visit FROM events")] == [V1]
    assert jr.retention_from_env("0") == 1 and jr.retention_from_env("9999") == 365 and jr.retention_from_env("x") == 90


def test_the_csv_escapes_spreadsheet_formulas(tmp_path):
    c = client(tmp_path)
    c.post("/api/events", json={"visit": V1, "events": [{"type": "ask", "path": "/", "text": "=HYPERLINK(\"http://evil.example\")"}, {"type": "ask", "path": "/", "text": "-1+1"}]})
    r = c.get("/api/admin/journeys.csv", headers=K)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv") and "hcdp-journeys.csv" in r.headers["content-disposition"]
    head, *rows = list(csv.reader(io.StringIO(r.text.lstrip("﻿"))))
    assert head[:4] == ["visit", "at", "type", "path"] and len(rows) == 2
    texts = [x[head.index("text")] for x in rows]
    assert texts == ["'=HYPERLINK(\"http://evil.example\")", "'-1+1"]
    assert jr.csv_cell("@x") == "'@x" and jr.csv_cell("ok") == "ok" and jr.csv_cell(None) == ""


def test_a_download_keeps_its_file_name():
    e = jr.clean_event({"type": "download", "path": "/data/export", "what": "hcdp_rainfall_month_2025-11_2026-10.zip"})
    assert e["what"] == "hcdp_rainfall_month_2025-11_2026-10.zip"


def test_clean_ref_keeps_site_paths_and_reduces_outside_addresses():
    assert jr.clean_ref("/viewer/rainfall/month/2026-09/statewide?ramp=x#a") == "/viewer/rainfall/month/2026-09/statewide?ramp=x"
    assert jr.clean_ref("https://www.hawaii.edu/climate-data-portal/x/?utm=1") == "https://www.hawaii.edu/climate-data-portal/x/"
    assert jr.clean_ref("//evil.example/x") is None and jr.clean_ref("javascript:alert(1)") is None and jr.clean_ref("") is None
