"""Slack notices for the website's own feedback (11 Nov 2026): thumbs on an AI Overview or an answer, "Wrong page?"
reports and notes from the feedback panel go to the same Slack channel as the AI tool's notices.

One incoming webhook, from the setting ``SLACK_WEBHOOK_URL``. With no address every notice is only logged (its kind
and length, never its text). A notice never fails or slows the request that raised it: ``notify()`` puts it on a
small queue and returns; one daemon thread posts it with a short timeout and one retry. A rate cap keeps a burst from
flooding the channel; what the cap holds back is counted and named in the next notice that goes out.

Every message starts with "Website · <kind>", so the channel tells the two tools apart at a glance. Text is scrubbed
before it leaves: values of settings whose names look secret, token-shaped strings, IP addresses, URLs to hosts that
are not public HCDP or site hosts, and e-mail addresses are replaced; long text is cut.

Settings (all optional except the address):
  SLACK_WEBHOOK_URL       the incoming-webhook address (unset = log only)
  SLACK_SITE_LABEL        a word added after "Website", e.g. "preview"
  SLACK_MAX_PER_MINUTE    rate cap, default 6
  SLACK_MAX_PER_HOUR      rate cap, default 40
"""
from __future__ import annotations

import ipaddress
import json
import logging
import os
import queue
import re
import threading
import time
import urllib.error
import urllib.request
from collections import deque
from urllib.parse import urlsplit

log = logging.getLogger("hcdp_with_ai.slack")

TIMEOUT_S = 3.0
RETRY_DELAY_S = 1.5
FIELD_MAX = 300
MESSAGE_MAX = 1800
QUEUE_MAX = 50
# Hosts a message may name in full: the site's own pages and HCDP's public ones. Anything else becomes "[link]".
PUBLIC_HOSTS = ("hawaii.edu", "ikewai.org", "hcdp.ikewai.org", "www.hawaii.edu", "hawaiiclimatedata.org", "weather.gov")


def _env_int(name: str, default: int) -> int:
    try:
        return max(0, int(os.environ.get(name, "") or default))
    except ValueError:
        return default


# ── scrubbing ────────────────────────────────────────────────────────────────
_SECRET_NAME = re.compile(r"(CODE|KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|_PASS$|_URI$|_DSN$|DATABASE_URL|WEBHOOK|SALT|HASH)")
_TOKENISH = re.compile(r"\b(?:sk-|pk_|rk_|xox[abprs]-|ghp_|gho_|github_pat_|eyJ)[-_A-Za-z0-9.]{12,}|\b(?=[A-Za-z0-9_]*\d)(?=[A-Za-z0-9_]*[A-Za-z])[A-Za-z0-9_]{24,}\b")
_IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b")
_IPV6 = re.compile(r"(?<![\w:])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?![\w:])")
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
_URL = re.compile(r"https?://[^\s<>|]+")
_LOCAL = re.compile(r"\b(?:localhost|[\w-]+\.(?:local|internal|lan|svc|cluster\.local))\b(?::\d+)?", re.I)


def _secret_values() -> list[str]:
    vals = {(v or "").strip() for k, v in os.environ.items() if _SECRET_NAME.search(k.upper())}
    return sorted((v for v in vals if len(v) >= 5), key=len, reverse=True)


def _public_host(host: str) -> bool:
    host = (host or "").lower()
    site = (os.environ.get("SITE_ADDRESS") or "").lower().strip()
    if site and host == site:
        return True
    return any(host == h or host.endswith("." + h) for h in PUBLIC_HOSTS)


def _url_sub(m: re.Match) -> str:
    u = m.group(0)
    try:
        host = urlsplit(u).hostname or ""
    except ValueError:
        return "[link]"
    try:
        ipaddress.ip_address(host)
        return "[link]"
    except ValueError:
        pass
    return u if _public_host(host) else "[link]"


def _ipv6_sub(m: re.Match) -> str:
    try:
        ipaddress.IPv6Address(m.group(0))
        return "[address]"
    except ValueError:
        return m.group(0)


def scrub(text, limit: int = FIELD_MAX) -> str:
    """One field, safe to post: secrets, tokens, addresses and private links replaced, whitespace folded, cut to
    `limit` characters with an ellipsis."""
    s = str(text or "")
    for v in _secret_values():
        s = s.replace(v, "[hidden]")
    s = _URL.sub(_url_sub, s)
    s = _EMAIL.sub("[email]", s)
    s = _IPV4.sub("[address]", s)
    s = _IPV6.sub(_ipv6_sub, s)
    s = _LOCAL.sub("[address]", s)
    s = _TOKENISH.sub("[hidden]", s)
    s = re.sub(r"\s+", " ", s).strip()
    # Slack's own markup characters would let a visitor's text ping a channel or forge a link.
    s = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    if len(s) > limit:
        s = s[: max(0, limit - 1)].rstrip() + "…"
    return s


# ── messages ─────────────────────────────────────────────────────────────────
def _head(kind: str) -> str:
    label = scrub(os.environ.get("SLACK_SITE_LABEL") or "", 20)
    return f"Website{(' ' + label) if label else ''} · {kind}"


def feedback_message(item: dict) -> str:
    """The text of one notice for a stored feedback item (the dict app.py hands to FeedbackStore.add)."""
    kind, rating, feature = item.get("kind"), item.get("rating"), item.get("feature") or "other"
    what = {"overview": "an AI Overview", "answer": "an Ask AI answer", "navigation": "a navigation result"}.get(feature, "the site")
    if kind == "thumbs":
        title = f"Thumbs-{'up' if rating == 'up' else 'down'} on {what}"
    elif kind == "selection":
        title = "Note on a selected passage"
    elif kind == "wrong_page":
        title = "Wrong page?"
    else:
        title = "Feedback panel note"
    lines = [f"*{_head(title)}*"]
    page = item.get("page_title") or item.get("page_path")
    if page:
        lines.append(f"Page: {scrub(item.get('page_title') or '', 120)}{' ' if item.get('page_title') and item.get('page_path') else ''}{('(' + scrub(item.get('page_path'), 160) + ')') if item.get('page_path') else ''}".rstrip())
    if kind == "tab" and feature:
        lines.append(f"About: {scrub(feature, 30)}")
    if item.get("ask"):
        lines.append(f"Ask: {scrub(item['ask'])}")
    if item.get("quote"):
        lines.append(f"Passage: {scrub(item['quote'])}")
    wanted = item.get("wanted") or {}
    if wanted:
        lines.append(f"Wanted: {scrub(wanted.get('title') or wanted.get('text') or wanted.get('url') or '', 200)}")
    if item.get("text"):
        lines.append(f"Says: {scrub(item['text'], 600)}")
    if item.get("reviewer_name"):
        lines.append(f"From: {scrub(item['reviewer_name'], 60)}")
    return "\n".join(x for x in lines if x)[:MESSAGE_MAX]


def wrong_page_message(ask: str, destination: str, wanted: dict) -> str:
    lines = [f"*{_head('Wrong page? report')}*"]
    if ask:
        lines.append(f"Ask: {scrub(ask)}")
    if destination:
        lines.append(f"Opened: {scrub(destination, 160)}")
    w = wanted or {}
    lines.append(f"Wanted: {scrub(w.get('title') or w.get('text') or w.get('url') or '', 200)}")
    return "\n".join(lines)[:MESSAGE_MAX]


# ── the sender ───────────────────────────────────────────────────────────────
class Notifier:
    def __init__(self, url: str | None = None, per_minute: int | None = None, per_hour: int | None = None,
                 timeout: float = TIMEOUT_S, retry_delay: float = RETRY_DELAY_S):
        self.url = (url if url is not None else os.environ.get("SLACK_WEBHOOK_URL", "")).strip()
        self.per_minute = per_minute if per_minute is not None else _env_int("SLACK_MAX_PER_MINUTE", 6)
        self.per_hour = per_hour if per_hour is not None else _env_int("SLACK_MAX_PER_HOUR", 40)
        self.timeout, self.retry_delay = timeout, retry_delay
        self._q: queue.Queue = queue.Queue(maxsize=QUEUE_MAX)
        self._sent: deque = deque()
        self._held = 0
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self.stats = {"queued": 0, "sent": 0, "failed": 0, "held": 0, "logged": 0}

    @property
    def configured(self) -> bool:
        return self.url.startswith("https://") or self.url.startswith("http://127.0.0.1") or self.url.startswith("http://localhost")

    def notify(self, text: str) -> None:
        """Queue one notice and return at once; never raises."""
        try:
            if not self.configured:
                self.stats["logged"] += 1
                log.info("slack notice (no webhook set): %s, %d characters", (text or "").split("\n", 1)[0][:60], len(text or ""))
                return
            self._ensure_thread()
            self._q.put_nowait(text)
            self.stats["queued"] += 1
        except queue.Full:
            with self._lock:
                self._held += 1
                self.stats["held"] += 1
        except Exception:  # noqa: BLE001 - a notice must never break the request
            log.warning("slack notice could not be queued", exc_info=False)

    def _ensure_thread(self) -> None:
        with self._lock:
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(target=self._run, name="slack-notify", daemon=True)
                self._thread.start()

    def _allowed(self) -> bool:
        now = time.monotonic()
        with self._lock:
            while self._sent and now - self._sent[0] > 3600:
                self._sent.popleft()
            last_minute = sum(1 for t in self._sent if now - t < 60)
            if last_minute >= self.per_minute or len(self._sent) >= self.per_hour:
                self._held += 1
                self.stats["held"] += 1
                return False
            self._sent.append(now)
            return True

    def _run(self) -> None:
        while True:
            text = self._q.get()
            try:
                if not self._allowed():
                    continue
                with self._lock:
                    held, self._held = self._held, 0
                if held:
                    text += f"\n_({held} earlier website notice{'s' if held != 1 else ''} held back by the rate cap)_"
                self._post(text)
            except Exception:  # noqa: BLE001
                self.stats["failed"] += 1
            finally:
                self._q.task_done()

    def _post(self, text: str) -> bool:
        body = json.dumps({"text": text}).encode()
        for attempt in (0, 1):
            try:
                req = urllib.request.Request(self.url, data=body, headers={"Content-Type": "application/json"}, method="POST")
                with urllib.request.urlopen(req, timeout=self.timeout) as r:  # noqa: S310 - the address is the owner's setting
                    if 200 <= r.status < 300:
                        self.stats["sent"] += 1
                        return True
            except urllib.error.HTTPError as e:
                if 400 <= e.code < 500 and e.code != 429:
                    break  # a bad request will not improve on a retry
            except Exception:  # noqa: BLE001 - timeouts, refused connections
                pass
            if attempt == 0:
                time.sleep(self.retry_delay)
        self.stats["failed"] += 1
        log.warning("slack notice not delivered")
        return False

    def drain(self, timeout: float = 10.0) -> None:
        """Tests: wait until the queue is empty."""
        end = time.monotonic() + timeout
        while self._q.unfinished_tasks and time.monotonic() < end:
            time.sleep(0.02)
