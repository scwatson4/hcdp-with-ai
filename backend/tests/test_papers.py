"""The paper search over the HCDP research archive (FB3 C, 12 Nov 2026): recognising a request, ranking, the one-line
reason, the navigator's quick path (no AI call) and the shipped index."""
import datetime as dt
import gzip
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import papers as P  # noqa: E402
from navigator import Navigator, SEED_CATALOG  # noqa: E402


@pytest.mark.parametrize("message,topic", [
    ("Find papers about the trade wind inversion", "trade wind inversion"),
    ("find papers on the trade wind inversion?", "trade wind inversion"),
    ("Are there any studies on drought in Hawaii?", "drought in Hawaii"),
    ("What research is there on rainfall trends in Hawaii?", "rainfall trends in Hawaii"),
    ("Show me research on El Niño and rainfall", "El Niño and rainfall"),
    ("papers about fog interception", "fog interception"),
    ("Kona low papers", "Kona low"),
    ("Is there research on fog drip in the library?", "fog drip"),
    ("find papers by Giambelluca", "Giambelluca"),
    ("I'm looking for studies about wildfire on Maui", "wildfire on Maui"),
    ("what has been published about vog", "vog"),
])
def test_paper_requests_are_recognised(message, topic):
    assert P.paper_topic(message) == topic


@pytest.mark.parametrize("message", [
    "What is the trade wind inversion?", "Rainfall map for Kauai yesterday", "Take me to the HCDP Library", "Find papers",
    "How do I cite HCDP in my publications?", "give me a cookie recipe", "Which stations are on Kauai?", "",
])
def test_other_messages_are_not_paper_requests(message):
    assert P.paper_topic(message) is None


def tiny_index():
    works = [
        {"key": "A", "title": "Trade wind inversion variability in Hawaii", "authors": "Cao, G.; Giambelluca, T. W.", "year": "2007", "venue": "J. Climate", "doi": "10.1175/x1", "url": "https://doi.org/10.1175/x1",
         "fields": {"t": "Trade wind inversion variability in Hawaii", "a": "We study the trade wind inversion.", "b": "inversion " * 20 + "trade wind inversion " * 4, "p": "Cao, G.; Giambelluca, T. W."}},
        {"key": "B", "title": "Rainfall atlas of Hawaii", "authors": "Giambelluca, T. W.", "year": "2013", "venue": "BAMS", "doi": "", "url": "",
         "fields": {"t": "Rainfall atlas of Hawaii", "a": "Mean rainfall maps; the trade wind inversion caps clouds.", "b": "", "p": "Giambelluca, T. W."}},
        {"key": "C", "title": "Soil iron isotopes", "authors": "Thompson, A.", "year": "2020", "venue": "Chem. Geol.", "doi": "", "url": "",
         "fields": {"t": "Soil iron isotopes", "a": "", "b": "an inversion once", "p": "Thompson, A."}},
        {"key": "D", "title": "Drought in Hawaii", "authors": "Frazier, A.", "year": "2022", "venue": "Sustainability", "doi": "", "url": "",
         "fields": {"t": "Drought in Hawaii", "a": "A century of drought.", "b": "", "p": "Frazier, A."}},
    ]
    vocab, out = {}, []
    for w in works:
        rec = {k: w[k] for k in ("key", "title", "authors", "year", "venue", "doi", "url")}
        rec["kind"] = "fulltext"
        rec["len"] = {}
        for f in P.FIELDS:
            toks = P.tokens(w["fields"][f])
            rec["len"][f] = len(toks)
            from collections import Counter
            c = Counter(toks) + Counter(P.phrases(toks))
            flat = []
            for t, n in sorted(c.items()):
                flat += [vocab.setdefault(t, len(vocab)), n]
            rec[f] = flat
        out.append(rec)
    return P.PaperIndex({"vocab": sorted(vocab, key=vocab.get), "works": out})


def test_search_ranks_by_relevance_and_explains_each_match():
    res = tiny_index().search("trade wind inversion")
    keys = [it["key"] for it in res["items"]]
    assert keys[0] == "A" and "D" not in keys
    assert "C" not in keys                       # one passing mention deep in the text is not enough
    a = res["items"][0]
    assert a["why"] == "The title and abstract mention trade wind inversion, and the full text has it 4 times."
    b = tiny_index().search("rainfall atlas inversion")["items"]
    assert b[0]["key"] == "B"
    assert set(a) == {"key", "title", "authors", "year", "venue", "doi", "url", "score", "why"}   # never any text


def test_author_search_and_no_match():
    idx = tiny_index()
    res = idx.search("Giambelluca")
    assert {it["key"] for it in res["items"]} == {"A", "B"} and res["items"][0]["why"] == "Giambelluca is an author."
    none = P.answer("unicorn migration", idx)
    assert none["intent"] == "papers" and none["papers"]["items"] == [] and none["reply"].startswith("No paper in the HCDP Library matches")
    assert "—" not in none["reply"]


def test_answer_shape_and_reply():
    out = P.answer("drought in Hawaii", tiny_index())
    assert out["intent"] == "papers" and out["actions"] == [] and out["minimize"] is False
    assert out["papers"]["library"] == "/library" and out["papers"]["archive"] == 4
    assert out["reply"] == "1 paper in the HCDP Library matches “drought in Hawaii”."
    assert out["papers"]["items"][0]["why"] == "The title mentions drought in Hawaii."


class FakeLLM:
    def __init__(self, payload=None):
        self.payload, self.calls = payload, []

    def complete_json(self, system, messages):
        self.calls.append((system, messages))
        return self.payload


def test_navigator_answers_a_paper_request_without_the_model(monkeypatch):
    monkeypatch.setitem(P._cached, "idx", tiny_index())
    llm = FakeLLM({"intent": "navigate", "reply": "Taking you to the HCDP Library", "actions": [{"type": "navigate", "path": "/library"}]})
    nav = Navigator(llm, SEED_CATALOG, today=dt.date(2026, 11, 12))
    out = nav.respond("Find papers about the trade wind inversion", [], {"path": "/library"})
    assert llm.calls == [] and out["intent"] == "papers" and out["papers"]["items"][0]["key"] == "A"


def test_navigator_uses_the_search_when_the_model_says_papers(monkeypatch):
    monkeypatch.setitem(P._cached, "idx", tiny_index())
    nav = Navigator(FakeLLM({"intent": "papers", "topic": "trade wind inversion", "reply": "x"}), SEED_CATALOG, today=dt.date(2026, 11, 12))
    out = nav.respond("anything written on how the inversion caps the clouds over the islands", [], {"path": "/"})
    assert out["intent"] == "papers" and out["papers"]["topic"] == "trade wind inversion" and out["papers"]["items"]
    assert "papers" in nav.fixed_prompt() and "related climate science" in nav.fixed_prompt()


def test_missing_index_still_answers_with_the_library_link(monkeypatch):
    monkeypatch.setitem(P._cached, "idx", None)
    out = P.answer("trade wind inversion")
    assert out["intent"] == "papers" and out["alternatives"][0]["url"] == "/library" and "—" not in out["reply"]


def test_the_shipped_index_covers_the_archive_and_holds_no_text():
    raw = P.INDEX_PATH.read_bytes()
    assert len(raw) < 5_000_000
    data = json.loads(gzip.decompress(raw))
    c = data["counts"]
    assert c["works"] == len(data["works"]) >= 700 and c["zotero_items"] >= c["works"] + c["nws_left_out"]
    assert c["fulltext"] >= 200
    allowed = {"key", "title", "authors", "year", "venue", "doi", "url", "kind", "len", "t", "a", "b", "p"}
    for w in data["works"]:
        assert set(w) <= allowed
        assert all(isinstance(x, int) for x in w["b"][:50])          # counts, never words
    idx = P.PaperIndex(data)
    res = idx.search("trade wind inversion")
    assert len(res["items"]) >= 5 and all(it["why"] and it["title"] for it in res["items"])
    assert any("inversion" in it["title"].lower() for it in res["items"][:3])
