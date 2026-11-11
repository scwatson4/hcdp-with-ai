"""Slack notices for the website's feedback (11 Nov 2026), tested against a fake webhook server on 127.0.0.1 only."""
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import slack_notify  # noqa: E402
from slack_notify import Notifier, feedback_message, scrub, wrong_page_message  # noqa: E402
from test_feedback import DOWN, REPORT, SEL, TAB, UP, client  # noqa: E402


class _Hook:
    """A fake incoming webhook: records each body; `status` and `delay` script its replies."""

    def __init__(self, statuses=None, delay=0.0):
        self.bodies, self.statuses, self.delay, self.hits = [], list(statuses or []), delay, 0
        hook = self

        class H(BaseHTTPRequestHandler):
            def do_POST(self):  # noqa: N802
                n = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(n)
                hook.hits += 1
                if hook.delay:
                    time.sleep(hook.delay)
                code = hook.statuses.pop(0) if hook.statuses else 200
                if code == 200:
                    hook.bodies.append(json.loads(raw))
                self.send_response(code)
                self.end_headers()
                self.wfile.write(b"ok")

            def log_message(self, *a):
                pass

        self.server = HTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.server.server_port}/hook"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()


@pytest.fixture
def hook():
    h = _Hook()
    yield h
    h.close()


def test_no_address_logs_only(monkeypatch):
    monkeypatch.delenv("SLACK_WEBHOOK_URL", raising=False)
    n = Notifier()
    assert not n.configured
    n.notify("Website · Thumbs-down on an AI Overview")
    assert n.stats["logged"] == 1 and n.stats["queued"] == 0


def test_posts_and_starts_with_kind_and_website(hook):
    n = Notifier(url=hook.url)
    n.notify(feedback_message({"kind": "thumbs", "rating": "down", "feature": "overview", "page_title": "Hawaiʻi Mesonet", "page_path": "/mesonet", "text": "Wrong stations."}))
    n.drain()
    assert hook.bodies and hook.bodies[0]["text"].startswith("*Website · Thumbs-down on an AI Overview*")
    assert "Page: Hawaiʻi Mesonet (/mesonet)" in hook.bodies[0]["text"]


def test_kinds_name_themselves():
    assert feedback_message({"kind": "thumbs", "rating": "up", "feature": "answer"}).startswith("*Website · Thumbs-up on an Ask AI answer*")
    assert feedback_message({"kind": "selection", "feature": "page", "quote": "q", "text": "t"}).startswith("*Website · Note on a selected passage*")
    assert feedback_message({"kind": "tab", "feature": "viewer", "text": "t"}).startswith("*Website · Feedback panel note*")
    assert wrong_page_message("fire", "/data", {"title": "Access Data"}).startswith("*Website · Wrong page? report*")


def test_label(monkeypatch):
    monkeypatch.setenv("SLACK_SITE_LABEL", "preview")
    assert feedback_message({"kind": "tab", "text": "x"}).startswith("*Website preview · Feedback panel note*")


def test_scrub_removes_secrets_addresses_and_cuts(monkeypatch):
    monkeypatch.setenv("SOME_API_KEY", "verysecretvalue123")
    s = scrub("key verysecretvalue123 from 10.1.2.3:8010 and fe80::1:2:3:4 mail ikaika@example.com "
              "see http://10.0.0.5/admin and http://hcdp-ai-api.internal:8000/x and https://www.hawaii.edu/climate-data-portal/ "
              "token sk-abcdefghijklmnopqrstuv and Bearer eyJhbGciOiJIUzI1NiJ9.abcdefghijkl and <!channel>")
    assert "verysecretvalue123" not in s and "10.1.2.3" not in s and "10.0.0.5" not in s and "fe80" not in s
    assert "ikaika@example.com" not in s and "internal" not in s and "sk-abc" not in s and "eyJhbGci" not in s
    assert "https://www.hawaii.edu/climate-data-portal/" in s
    assert "<!channel>" not in s and "&lt;!channel&gt;" in s
    long = scrub("word " * 500, limit=100)
    assert len(long) <= 100 and long.endswith("…")
    # ordinary words and long page slugs survive
    assert scrub("/research/posts/climate-adaptation-for-tropical-island-land-stewardship") == "/research/posts/climate-adaptation-for-tropical-island-land-stewardship"


def test_whole_message_is_capped():
    m = feedback_message({"kind": "tab", "text": "x" * 10000, "ask": "y" * 10000, "quote": "z" * 10000})
    assert len(m) <= slack_notify.MESSAGE_MAX


def test_one_retry_then_success():
    h = _Hook(statuses=[500, 200])
    try:
        n = Notifier(url=h.url, retry_delay=0.05)
        n.notify("Website · Feedback panel note")
        n.drain()
        assert h.hits == 2 and n.stats["sent"] == 1 and n.stats["failed"] == 0
    finally:
        h.close()


def test_gives_up_after_one_retry():
    h = _Hook(statuses=[500, 500, 500])
    try:
        n = Notifier(url=h.url, retry_delay=0.05)
        n.notify("Website · Feedback panel note")
        n.drain()
        assert h.hits == 2 and n.stats["failed"] == 1
    finally:
        h.close()


def test_rate_cap_holds_back_and_counts(hook):
    n = Notifier(url=hook.url, per_minute=2, per_hour=40)
    for i in range(5):
        n.notify(f"Website · note {i}")
    n.drain()
    assert len(hook.bodies) == 2 and n.stats["held"] == 3


def test_slow_webhook_never_slows_the_request(tmp_path):
    h = _Hook(delay=2.5)
    try:
        c = client(tmp_path)
        c.app.state.slack = Notifier(url=h.url, timeout=0.5, retry_delay=0.05)
        t0 = time.monotonic()
        r = c.post("/api/feedback", json=DOWN)
        assert r.status_code == 200 and time.monotonic() - t0 < 1.0
    finally:
        h.close()


def test_dead_webhook_never_fails_the_request(tmp_path):
    c = client(tmp_path)
    c.app.state.slack = Notifier(url="http://127.0.0.1:9/none", timeout=0.2, retry_delay=0.01)
    for item in (UP, DOWN, SEL, TAB):
        assert c.post("/api/feedback", json=item).status_code == 200
    assert c.post("/api/feedback/wrong-page", json=REPORT).status_code == 200
    c.app.state.slack.drain()


def test_every_feedback_route_sends_one_notice(tmp_path, hook):
    c = client(tmp_path)
    c.app.state.slack = Notifier(url=hook.url, per_minute=50)
    for item in (UP, DOWN, SEL, TAB):
        assert c.post("/api/feedback", json=item).status_code == 200
    assert c.post("/api/feedback/wrong-page", json=REPORT).status_code == 200
    c.app.state.slack.drain()
    heads = [b["text"].split("\n", 1)[0] for b in hook.bodies]
    assert heads == ["*Website · Thumbs-up on an Ask AI answer*", "*Website · Thumbs-down on an AI Overview*", "*Website · Note on a selected passage*",
                     "*Website · Feedback panel note*", "*Website · Wrong page? report*"]
    assert "testclient" not in json.dumps(hook.bodies)   # nothing about the connection
