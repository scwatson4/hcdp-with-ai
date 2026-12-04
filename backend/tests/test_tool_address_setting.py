"""The AI data analysis tool's address is one setting, AI_INTERFACE_URL (4 Dec 2026).

A test copy of this website must hand off to a test copy of the tool, never to the live one. Two promises:
  1. with the setting pointing elsewhere, every hand-off link, every call into the tool and every catalogue or prompt
     entry that names the tool carries the new address, and the live address appears nowhere in what is served;
  2. with the setting absent, the output is byte for byte what it was before the setting existed (the golden file
     tests/data/tool_address_golden.json was written by `produce()` at 0d04ab2, the commit the live site runs).
"""
import copy
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as appmod  # noqa: E402
import download_plan as dl  # noqa: E402
import navigator as navmod  # noqa: E402
from navigator import Navigator, load_catalog  # noqa: E402

GOLDEN = Path(__file__).resolve().parent / "data" / "tool_address_golden.json"
TODAY = navmod.dt.date(2026, 10, 13)
OTHER = "https://tool.example.test:8443"          # a made-up address: no real host is ever written into this repository
LIVE_HOST = "hcdp-ai-interface.cis251375.projects.jetstream-cloud.org"

INDEX_FIXTURE = ('<!doctype html><html lang="en"><head><meta charset="UTF-8" />'
                 '<meta name="description" content="Hawaiʻi Climate Data Portal" /><title>Hawaiʻi Climate Data Portal</title>'
                 '</head><body><div id="root"></div></body></html>')
PAGES = ["/", "/data", "/mesonet", "/viewer/rainfall/day/2026-09-07/kauai", "/viewer/spi-12/month/2026-08/statewide?compare=2019-08",
         "/viewer/temperature-max/month/2026-08/oahu?units=f", "/extreme-events#lowell"]
HANDOFFS = [("what was the total rainfall at Hilo during Hurricane Lowell?", None),
            ("compare maui drought now vs 2019", {"path": "/viewer/spi-12/month/2026-08/statewide"}),
            ("which station recorded the most rain yesterday", {"path": "/data"}),
            ("", {"path": "/viewer/rainfall/day/2026-09-07/kauai?units=in"})]
ANSWERS = [  # (what the model wrote, the ask, the page)
    ({"intent": "analysis", "reply": "x", "actions": [{"type": "handoff"}], "alternatives": []}, "how much rain fell in Hilo during Lowell", None),
    ({"intent": "analysis", "reply": "x", "actions": [], "alternatives": [{"title": "HCDP AI interface", "url": f"https://{LIVE_HOST}", "why": "it computes"}]},
     "chart temperature trends since 1990 on Oahu", {"path": "/viewer/temperature-max/month/2026-08/oahu"}),
    ({"intent": "navigate", "reply": "Opening the tool.", "actions": [{"type": "open", "url": f"https://{LIVE_HOST}"}], "alternatives": []},
     "open the AI interface", None),
    ({"intent": "navigate", "reply": "Here is the map.", "actions": [{"type": "navigate", "path": "/viewer/rainfall/day/2026-09-07/kauai"}],
      "alternatives": [{"title": "Analysis assistant", "url": f"https://{LIVE_HOST}/", "why": "for totals"}]}, "rain on kauai on sept 7", None),
]


class _Portal:
    @staticmethod
    def head_for(store, path):
        return {"title": "Hawaiʻi Mesonet", "canonical": "https://www.hawaii.edu/climate-data-portal/hawaii-mesonet/"} if path.startswith("/mesonet") else None


def produce(ai_url: str, tmp_path: Path, monkeypatch) -> dict:
    """Everything the website serves that can name the tool: the pages' head, the navigator's prompt, its hand-off
    links and answers, the catalogue it serves, the sources and searches built from it, the download hand-off."""
    dist = tmp_path / "dist"
    dist.mkdir(exist_ok=True)
    (dist / "index.html").write_text(INDEX_FIXTURE, encoding="utf-8")
    monkeypatch.setattr(appmod, "DIST", dist)
    monkeypatch.setattr(appmod, "AI_INTERFACE_URL", ai_url)
    monkeypatch.setattr(appmod, "portal", _Portal)
    appmod._index_cache.clear()
    nav = Navigator(None, load_catalog(), ai_interface_url=ai_url, today=TODAY)
    entry = nav.entry("hcdp-ai-interface")
    return {
        "pages": {p: appmod.index_html_for(p, "example.test") for p in PAGES},
        "prompt": nav.fixed_prompt(),
        "handoffs": [nav.handoff_url(m, c) for m, c in HANDOFFS],
        "answers": [nav.normalize(copy.deepcopy(raw), m, c) for raw, m, c in ANSWERS],
        "catalog_entry": entry,
        "catalog_urls": sorted({e.get("url") for e in nav.catalog if isinstance(e.get("url"), str)}),
        "fallback": nav.fallback("chart temperature trends since 1990"),
        "sources": {p: nav.sources_for(p) for p in ["/viewer/rainfall/day/2026-09-07/kauai", "/data", "/extreme-events"]},
        "download_analyze": nav.handoff_url(dl.analyze_ask("monthly rainfall on Maui in 2026", "https://example.test/download?ask=x"),
                                            {"path": "/viewer/rainfall/month/2026-08/maui"}),
    }


def _settled(env: dict) -> str:
    return navmod.ai_interface_url_setting(env)


# ----- 1. with the setting absent: byte for byte as on the live site ----------------------------------------------
def test_the_default_is_exactly_todays_address():
    assert _settled({}) == f"https://{LIVE_HOST}"
    assert _settled({"AI_INTERFACE_URL": ""}) == f"https://{LIVE_HOST}"          # an empty line in .env is absent too
    assert _settled({"AI_INTERFACE_URL": f"https://{LIVE_HOST}/"}) == f"https://{LIVE_HOST}"
    assert navmod.LIVE_AI_INTERFACE_URL == f"https://{LIVE_HOST}"


def test_without_the_setting_everything_is_byte_for_byte_what_it_was(tmp_path, monkeypatch):
    golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
    got = json.loads(json.dumps(produce(_settled({}), tmp_path, monkeypatch)))
    assert set(got) == set(golden)
    for k in golden:
        assert got[k] == golden[k], k


def test_without_the_setting_the_navigator_keeps_the_very_catalog_it_was_given():
    cat = load_catalog()
    assert Navigator(None, cat, ai_interface_url=_settled({}), today=TODAY).catalog is cat
    assert Navigator(None, cat, today=TODAY).handoff_url("q") == f"https://{LIVE_HOST}/?ask=q&from=website"


# ----- 2. with the setting pointing elsewhere: the new address everywhere, the live one nowhere --------------------
def test_with_the_setting_elsewhere_every_link_call_and_entry_uses_it(tmp_path, monkeypatch):
    out = produce(_settled({"AI_INTERFACE_URL": OTHER + "/"}), tmp_path, monkeypatch)
    blob = json.dumps(out, ensure_ascii=False)
    assert LIVE_HOST not in blob                                                    # nowhere: pages, prompt, answers, catalogue
    for html in out["pages"].values():
        assert f'<meta name="hcdp-ai-interface" content="{OTHER}" />' in html
    assert f"url: {OTHER} " in out["prompt"] or f"url: {OTHER}." in out["prompt"]  # the model is told the new address
    for u in out["handoffs"] + [out["download_analyze"]]:
        assert u.startswith(OTHER + "/?") and u.endswith("from=website")
    for a in out["answers"]:
        for act in a["actions"]:
            if act["type"] in ("handoff", "open"):
                assert act["url"].startswith(OTHER), act
        for alt in a["alternatives"]:
            assert LIVE_HOST not in alt["url"]
    assert out["answers"][2]["actions"] == [{"type": "open", "url": OTHER}]        # the model named the live tool: retargeted
    assert any(alt["url"] == OTHER for alt in out["answers"][1]["alternatives"])
    assert out["catalog_entry"]["url"] == OTHER
    assert OTHER in out["catalog_urls"]


def test_the_retargeted_navigator_trusts_the_new_host_and_not_the_live_one():
    nav = Navigator(None, load_catalog(), ai_interface_url=OTHER, today=TODAY)
    assert nav.allowed_url(OTHER + "/?ask=q")
    assert LIVE_HOST not in nav.hosts                                               # trusted only as a link that is moved
    assert nav.resolve_option({"url": f"https://{LIVE_HOST}/", "why": "w"})["url"] == OTHER + "/"
    assert nav.resolve_option({"id": "hcdp-ai-interface"})["url"] == OTHER
    assert nav.retarget(f"https://{LIVE_HOST}/?ask=q&from=website") == OTHER + "/?ask=q&from=website"
    assert nav.retarget("https://www.hawaii.edu/climate-data-portal/") == "https://www.hawaii.edu/climate-data-portal/"
    assert nav.retarget(f"https://{LIVE_HOST}.evil.example/") == f"https://{LIVE_HOST}.evil.example/"   # a prefix is not the host
    assert load_catalog() == load_catalog()                                         # the file's catalogue is never changed in place
    assert any(e.get("url") == f"https://{LIVE_HOST}" for e in load_catalog())


def test_the_served_catalogue_and_every_page_route_carry_the_setting(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text(INDEX_FIXTURE, encoding="utf-8")
    monkeypatch.setattr(appmod, "DIST", dist)
    monkeypatch.setattr(appmod, "AI_INTERFACE_URL", OTHER)
    monkeypatch.setattr(appmod, "portal", _Portal)
    appmod._index_cache.clear()
    monkeypatch.setattr(appmod.app.state, "navigator", Navigator(None, load_catalog(), ai_interface_url=OTHER, today=TODAY))
    c = TestClient(appmod.app)
    for path in ["/", "/index.html", "/data", "/viewer/rainfall/day/2026-09-07/kauai"]:
        r = c.get(path)
        assert r.status_code == 200, path
        assert f'<meta name="hcdp-ai-interface" content="{OTHER}" />' in r.text, path   # /index.html too: the page never falls back
        assert LIVE_HOST not in r.text
    entries = c.get("/api/catalog").json()["entries"]
    assert [e["url"] for e in entries if e["id"] == "hcdp-ai-interface"] == [OTHER]
    assert LIVE_HOST not in json.dumps(entries)


@pytest.mark.parametrize("bad", ["javascript:alert(1)", "not a url", "ftp://tool.example.test"])
def test_a_setting_that_is_not_a_web_address_is_refused_at_start(bad):
    with pytest.raises(ValueError):
        _settled({"AI_INTERFACE_URL": bad})


if __name__ == "__main__":   # writes the golden file (run once at the live commit, with the setting absent)
    import tempfile

    class _MP:
        def setattr(self, obj, name, value):
            setattr(obj, name, value)

    with tempfile.TemporaryDirectory() as d:
        GOLDEN.write_text(json.dumps(produce(appmod.AI_INTERFACE_URL, Path(d), _MP()), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", GOLDEN)
