"""FB4 (12 Nov 2026): the map viewer's own AI overview (written on a click, intent "viewer"), OS65's sentence, and the
AI data analysis tool's address as one setting written into every page."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as appmod  # noqa: E402
from llm import SUMMARY_SYSTEM, VIEWER_OVERVIEW_SYSTEM  # noqa: E402
from navigator import ANALYSIS_REPLY, Navigator, load_catalog  # noqa: E402
from summary import VIEWER_INTENT, Summarizer, empty_summary  # noqa: E402


class FakeLLM:
    configured = True

    def __init__(self, payload):
        self.payload, self.calls = payload, []

    def complete(self, system, user, max_completion_tokens=None, timeout=None):
        self.calls.append((system, user))
        self.timeout = timeout
        return self.payload


OUT = {"summary": "This map shows daily rainfall on Kauaʻi. [1] You can pick another day or island.", "more": "Turn on stations to see the gauges. [1]",
       "followups": ["Show me Oʻahu instead"]}


def make(payload=OUT):
    llm = FakeLLM(payload)
    return Summarizer(Navigator(None, load_catalog()), llm), llm


def test_os65_sentence_is_exact():
    assert ANALYSIS_REPLY == "This is better answered by our AI data analysis tool. Open here"


def test_viewer_overview_describes_the_map_with_no_ask_and_no_followups():
    s, llm = make()
    out = s.summarize("", "", "/viewer/rainfall/day/2026-09-07/kauai", VIEWER_INTENT)
    assert out["chunks"][0].startswith("This map shows daily rainfall")
    assert out["followups"] == []                                         # the viewer has no Ask AI to send them to
    system, user = llm.calls[0]
    assert system == VIEWER_OVERVIEW_SYSTEM and system != SUMMARY_SYSTEM
    assert "Visitor's ask" not in user and "Navigator's reply" not in user
    assert "The map shows:" in user and "Kaua" in user
    assert llm.timeout == 20.0                                            # the visitor waits for it: more than 6 s


def test_viewer_overview_only_for_a_map_and_empty_on_a_failed_model():
    s, llm = make()
    assert s.summarize("", "", "/data", VIEWER_INTENT) == empty_summary()
    assert llm.calls == []
    s2, _ = make(None)
    assert s2.summarize("", "", "/viewer/rainfall/day/2026-09-07/kauai", VIEWER_INTENT) == empty_summary()


def test_the_prompt_never_lets_the_model_state_values():
    assert "never state what the map's values are" in VIEWER_OVERVIEW_SYSTEM


def test_every_page_carries_the_tool_address_as_a_meta_tag(monkeypatch):
    monkeypatch.setattr(appmod, "AI_INTERFACE_URL", "https://dev.example.org:8443")
    html = appmod.ai_interface_meta("<html><head><title>x</title></head><body></body></html>")
    assert '<meta name="hcdp-ai-interface" content="https://dev.example.org:8443" /></head>' in html
    assert appmod.ai_interface_meta(html) == html                          # written once
    monkeypatch.setattr(appmod, "AI_INTERFACE_URL", 'javascript:alert("x")')
    assert "hcdp-ai-interface" not in appmod.ai_interface_meta("<head></head>")
    monkeypatch.setattr(appmod, "AI_INTERFACE_URL", 'https://a.example.org/"><script>')
    assert "<script>" not in appmod.ai_interface_meta("<head></head>")
