"""OS6 / D2 A, the website's part (11 Nov 2026): /api/freshness reports how old the newest Mesonet reading is."""
import datetime as dt
import sys
from pathlib import Path

import httpx
import respx
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as appmod  # noqa: E402

URL = f"{appmod.HCDP_API_BASE}/mesonet/db/measurements"


def iso(minutes_ago):
    return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:00.000Z")


def get():
    appmod.app.state.freshness_cache = None
    return TestClient(appmod.app).get("/api/freshness")


@respx.mock
def test_fresh_feed():
    route = respx.get(URL).mock(return_value=httpx.Response(200, json=[{"station_id": "0235", "variable": "BattVolt", "timestamp": iso(12)}]))
    r = get()
    m = r.json()["mesonet"]
    assert r.status_code == 200 and m["stale"] is False and 11 <= m["age_minutes"] <= 13
    q = route.calls[0].request.url.params
    assert q["limit"] == "1" and q["location"] == "hawaii"


@respx.mock
def test_silent_feed_is_stale():
    respx.get(URL).mock(return_value=httpx.Response(200, json=[{"station_id": "0235", "timestamp": iso(60 * 50)}]))
    m = get().json()["mesonet"]
    assert m["stale"] is True and m["age_minutes"] >= 120 and m["newest"].endswith("Z")


@respx.mock
def test_nothing_in_seven_days():
    respx.get(URL).mock(return_value=httpx.Response(200, json=[]))
    assert get().json()["mesonet"] == {"newest": None, "age_minutes": None, "stale": True}


@respx.mock
def test_hcdp_failing_answers_null_and_is_cached():
    route = respx.get(URL).mock(side_effect=httpx.ConnectTimeout("slow"))
    assert get().json() == {"mesonet": None}
    TestClient(appmod.app).get("/api/freshness")
    assert route.call_count == 1          # the null is kept for a minute: no hammering a slow HCDP
