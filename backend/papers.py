"""Paper search over the HCDP research archive (FB3 C, 12 Nov 2026).

"Find papers about the trade wind inversion" is answered here, without an AI call: a ranked search over every
research work and Cultural Resource in HCDP's Library (its public Zotero group), using the AI tool's library index
for the words inside each paper (full text where the tool holds it, otherwise the abstract, otherwise the title) and its
authors.

The index (backend/data/papers_index.json.gz, about 3 MB) is built by scripts/build_papers_index.py and ships with the site's own
data, like the catalog: the website runs on its own server and cannot reach the AI tool's private library, so the
search needs nothing but this file. It holds the citation of each work and, per field (title, abstract, text), how
often each word and each two-word phrase occurs. It never holds the text itself: restricted papers are counted,
not copied, and nothing from a paper's body is ever shown.

Ranking: BM25F over four fields (title 3, authors 2.5, abstract 2, text 1), two-word phrases count extra, and a work must
cover most of the topic's weight to be listed. `search()` returns the matching works by relevance; the visitor can
re-sort the same list newest first.
"""
from __future__ import annotations

import gzip
import json
import math
import re
import threading
import unicodedata
from pathlib import Path

INDEX_PATH = Path(__file__).resolve().parent / "data" / "papers_index.json.gz"
LIBRARY_PATH = "/library"
FIELDS = ("t", "a", "b", "p")                  # title, abstract, text, authors
FIELD_WEIGHT = {"t": 3.0, "a": 2.0, "b": 1.0, "p": 2.5}
PHRASE_WEIGHT = 1.5
K1, B = 1.2, 0.75
MAX_RESULTS = 30
MIN_COVERAGE = 0.6                             # share of the topic's word weight a listed work must contain (a long
                                               # question needs less: min(0.6, 3 / its content words))
MIN_RELATIVE = 0.25                            # and at least this share of the best work's score
MAX_TOPIC_CHARS = 120

STOPWORDS = frozenset(
    "a an and are as at be by can do does for from has have how i in into is it its me my of on or our over show some "
    "that the their them there these this those to was we were what when where which who why will with you your any "
    "about all also been being both but each than then they very via".split()
)
# Words that say "papers" rather than what the papers are about.
REQUEST_WORDS = frozenset(
    "paper papers article articles publication publications study studies research literature report reports journal "
    "journals find search list look looking need want give get recent latest new newest published publish peer reviewed "
    "scientific science academic hcdp library archive please".split()
)
_OKINA = dict.fromkeys(map(ord, "ʻʼ‘’`´'"), None)
_WORD = re.compile(r"[a-z0-9]+(?:[.-][a-z0-9]+)*")


def fold(text: str) -> str:
    """Lower case, ʻokina and apostrophes dropped, diacritics folded (Hawaiʻi → hawaii, Kōkua → kokua)."""
    text = unicodedata.normalize("NFKD", (text or "").translate(_OKINA).lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def stem(w: str) -> str:
    """A light plural fold, the same at build and at search time: inversions → inversion, studies → study."""
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 3 and w.endswith("s") and not w.endswith(("ss", "us", "is")):
        return w[:-1]
    return w


def tokens(text: str) -> list[str]:
    """Content words in order (stop words out, numbers of one or two digits out)."""
    out = []
    for w in _WORD.findall(fold(text)):
        w = w.strip(".-")
        if not w or w in STOPWORDS or (w.isdigit() and len(w) < 3) or len(w) > 40:
            continue
        out.append(stem(w))
    return out


def phrases(toks: list[str]) -> list[str]:
    return [f"{a} {b}" for a, b in zip(toks, toks[1:])]


# ----- recognising a paper request --------------------------------------------------------------------------------------
_LEAD = r"(?:please\s+|can you\s+|could you\s+|i(?:'d| would)? (?:like|want|need) to\s+|i(?:'m| am) looking for\s+|i need\s+|i want\s+)?"
_NOUN = r"(?:papers?|articles?|publications?|studies|study|research(?: papers?| articles?| studies)?|literature|journal articles?|peer[- ]reviewed (?:papers?|articles?|studies)|scientific (?:papers?|articles?|studies|literature))"
_PREP = r"(?:about|on|by|from|regarding|concerning|covering|into|of|for|related to|that (?:discuss|cover|study|look at|mention)|dealing with|that deal with)"
REQUEST_PATTERNS = [
    # find / search / show / list / give me / get … papers about X
    re.compile(rf"^{_LEAD}(?:find|search(?: for)?|show(?: me)?|list|give me|get(?: me)?|look up|pull up|recommend|suggest|point me to)\s+(?:me\s+)?(?:some\s+|any\s+|the\s+|a few\s+|recent\s+|hcdp\s+)*{_NOUN}\s+{_PREP}\s+(?P<topic>.+)$", re.I),
    # I'm looking for / I need / I want … papers about X
    re.compile(rf"^(?:i(?:'m| am) looking for|i(?:'d| would) like|i need|i want|looking for)\s+(?:some\s+|any\s+|the\s+|a few\s+|recent\s+)*{_NOUN}\s+{_PREP}\s+(?P<topic>.+)$", re.I),
    # are there / is there / do you have / does hcdp have … papers on X
    re.compile(rf"^(?:are there|is there|do you have|does (?:hcdp|the library) have|have you got|what|which)\s+(?:any\s+|some\s+)?(?:hcdp\s+)?{_NOUN}\s+(?:are there\s+|is there\s+|exist\s+)?{_PREP}\s+(?P<topic>.+)$", re.I),
    # what research is there on X / what has been published about X / what does the literature say about X
    re.compile(rf"^(?:what|which)\s+{_NOUN}\s+(?:is|are|exists?)\s+(?:there\s+)?{_PREP}\s+(?P<topic>.+)$", re.I),
    re.compile(rf"^what\s+(?:has been|was|is)\s+(?:written|published)\s+{_PREP}\s+(?P<topic>.+)$", re.I),
    re.compile(rf"^what does the (?:literature|research)\s+say\s+{_PREP}\s+(?P<topic>.+)$", re.I),
    # papers about X / research on X (the bare form)
    re.compile(rf"^(?:some\s+|any\s+|recent\s+)?{_NOUN}\s+{_PREP}\s+(?P<topic>.+)$", re.I),
    # X papers / X research papers / X studies  ("trade wind inversion papers")
    # (short, and not a question: "How do I cite HCDP in my publications" is not a request for papers)
    re.compile(r"^(?:find\s+|search\s+|show me\s+|list\s+)?(?!(?:how|what|why|where|when|who|which|can|could|do|does|did|is|are|should|will|would|my|our|your)\b)(?P<topic>(?:\S+\s+){0,4}?\S+?)\s+(?:research\s+)?(?:papers|articles|publications|studies|literature)$", re.I),
]
_TRAIL = re.compile(r"[\s?.!]+$")
_TOPIC_LEAD = re.compile(r"^(?:the|a|an)\s+", re.I)
_TOPIC_TAIL = re.compile(r"\s+(?:in (?:the )?(?:hcdp )?(?:library|archive)|from hcdp|by date|by relevance|please)$", re.I)


def paper_topic(message: str) -> str | None:
    """The topic of a request for papers ("Find papers about the trade wind inversion" → "trade wind inversion"), or
    None when the message is not one. Only clear requests count; anything else goes to the navigator as before."""
    text = _TRAIL.sub("", " ".join((message or "").split()))
    if not text or len(text) > 300:
        return None
    for rx in REQUEST_PATTERNS:
        m = rx.match(text)
        if not m:
            continue
        topic = _TRAIL.sub("", m.group("topic")).strip()
        for _ in range(2):
            topic = _TOPIC_TAIL.sub("", _TOPIC_LEAD.sub("", topic)).strip()
        if topic_words(topic):
            return topic[:MAX_TOPIC_CHARS]
    return None


def topic_words(topic: str) -> list[str]:
    return [w for w in tokens(topic) if w not in REQUEST_WORDS]


# ----- the index --------------------------------------------------------------------------------------------------------
class PaperIndex:
    """The loaded index: per work its citation and per field {term id: count}; the vocabulary maps a term to its id."""

    def __init__(self, data: dict):
        self.meta = {k: data.get(k) for k in ("built_at", "sources", "counts")}
        self.vocab = {t: i for i, t in enumerate(data.get("vocab") or [])}
        self.works = data.get("works") or []
        self.n = len(self.works)
        self.tf: list[dict[str, dict[int, int]]] = []
        self.flen: list[dict[str, int]] = []
        df: dict[int, int] = {}
        sums = {f: 0 for f in FIELDS}
        for w in self.works:
            fields, lens = {}, {}
            for f in FIELDS:
                flat = w.get(f) or []
                d = {flat[i]: flat[i + 1] for i in range(0, len(flat) - 1, 2)}
                fields[f] = d
                lens[f] = int((w.get("len") or {}).get(f) or sum(d.values()))
                sums[f] += lens[f]
            for t in set().union(*(fields[f].keys() for f in FIELDS)):
                df[t] = df.get(t, 0) + 1
            self.tf.append(fields)
            self.flen.append(lens)
        self.df = df
        self.avg = {f: (sums[f] / self.n if self.n else 1.0) or 1.0 for f in FIELDS}

    @classmethod
    def load(cls, path: Path = INDEX_PATH) -> "PaperIndex | None":
        try:
            raw = Path(path).read_bytes()
            return cls(json.loads(gzip.decompress(raw) if str(path).endswith(".gz") else raw))
        except (OSError, ValueError, EOFError):
            return None

    def idf(self, tid: int) -> float:
        d = self.df.get(tid, 0)
        return math.log(1 + (self.n - d + 0.5) / (d + 0.5))

    def _field_score(self, i: int, tid: int) -> tuple[float, dict]:
        s, hits = 0.0, {}
        for f in FIELDS:
            tf = self.tf[i][f].get(tid)
            if not tf:
                continue
            hits[f] = tf
            norm = tf * (K1 + 1) / (tf + K1 * (1 - B + B * self.flen[i][f] / self.avg[f]))
            s += FIELD_WEIGHT[f] * norm
        return s, hits

    def search(self, topic: str, limit: int = MAX_RESULTS) -> dict:
        """{"topic", "total", "items": [...]} by relevance (every work over the bar, the first `limit` of them). Each item: key, title, authors, year, venue, doi, url, score,
        why (one line on what matched, from counts only)."""
        words = topic_words(topic) or tokens(topic)
        uniq = list(dict.fromkeys(words))
        grams = list(dict.fromkeys(phrases(words)))
        terms = [(t, self.vocab[t], 1.0) for t in uniq if t in self.vocab] + [(g, self.vocab[g], PHRASE_WEIGHT) for g in grams if g in self.vocab]
        weight = {t: self.idf(self.vocab[t]) for t in uniq if t in self.vocab}
        need = sum(weight.values()) + sum(1.0 for t in uniq if t not in self.vocab) * math.log(1 + self.n)
        if not terms or need <= 0:
            return {"topic": topic, "total": 0, "items": []}
        cand = set()
        for _, tid, _ in terms:
            for i in range(self.n):
                if any(tid in self.tf[i][f] for f in FIELDS):
                    cand.add(i)
        scored = []
        for i in cand:
            total, got, hits = 0.0, 0.0, {}
            for t, tid, mult in terms:
                s, h = self._field_score(i, tid)
                if not s:
                    continue
                total += mult * self.idf(tid) * s
                hits[t] = h
                if t in weight:
                    got += weight[t]
            # one passing mention deep in a paper's text is not enough to list it
            if all(set(h) == {"b"} and h["b"] == 1 for h in hits.values()):
                continue
            # a phrase that occurs means its words do too: coverage counts the words
            if got / need < min(MIN_COVERAGE, 3.0 / max(1, len(uniq))):
                continue
            scored.append((total, i, hits))
        if not scored:
            return {"topic": topic, "total": 0, "items": []}
        scored.sort(key=lambda x: (-x[0], x[1]))
        best = scored[0][0]
        kept = [x for x in scored if x[0] >= MIN_RELATIVE * best]
        items = [self._item(i, s, hits, uniq, grams, topic) for s, i, hits in kept[:limit]]
        return {"topic": topic, "total": len(kept), "items": items}

    def _item(self, i: int, score: float, hits: dict, uniq: list, grams: list, topic: str) -> dict:
        w = self.works[i]
        return {"key": w.get("key"), "title": w.get("title") or "", "authors": w.get("authors") or "", "year": w.get("year") or "",
                "venue": w.get("venue") or "", "doi": w.get("doi") or "", "url": w.get("url") or "", "score": round(score, 3),
                "why": why_line(hits, uniq, grams, w.get("kind") or "", topic)}


def _display_words(topic: str) -> dict:
    """stem → the visitor's own spelling ("El Niño", "inversions"), so the line repeats their words."""
    out = {}
    for raw in (topic or "").split():
        clean = raw.strip(".,;:!?()[]\"“”'")
        for w in _WORD.findall(fold(clean)):
            out.setdefault(stem(w), clean if len(_WORD.findall(fold(clean))) == 1 else w)
    return out


def _and(words: list[str]) -> str:
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def why_line(hits: dict, uniq: list, grams: list, kind: str, topic: str) -> str:
    """One plain sentence on why a work is listed, from where and how often the topic's words occur. Never a quote."""
    show = _display_words(topic)
    say = lambda term: " ".join(show.get(p, p) for p in term.split())  # noqa: E731
    found = [t for t in uniq if t in hits]
    whole = found == uniq and (len(uniq) == 1 or all(g in hits for g in grams))
    if whole:
        label = " ".join((topic or "").split()) or " ".join(say(t) for t in uniq)
        keys = grams if len(uniq) > 1 else uniq
        h = {f: min(hits[k].get(f, 0) for k in keys) for f in FIELDS}
    else:
        label = _and([say(t) for t in found[:3]])
        h = {f: max((hits[t].get(f, 0) for t in found), default=0) for f in FIELDS}
    if h.get("p") and not h.get("t") and (whole or not h.get("a")):
        return f"{label} is an author." if len(found) == 1 else f"The authors include {label}."
    places = [n for f, n in (("t", "title"), ("a", "abstract")) if h.get(f)]
    body = h.get("b", 0)
    times = "once" if body == 1 else f"{body} times"
    if places:
        lead = f"The {' and '.join(places)} {'mentions' if len(places) == 1 else 'mention'} {label}"
        it = "it" if whole or len(found) == 1 else "them"
        return f"{lead}, and the full text has {it} {times}." if body else f"{lead}."
    if body:
        return f"The full text mentions {label} {times}."
    return f"Matches {label}."


_lock = threading.Lock()
_cached: dict = {}


def index() -> PaperIndex | None:
    """The shared index, loaded once (None when the file is missing: the site then answers with the Library link)."""
    with _lock:
        if "idx" not in _cached:
            _cached["idx"] = PaperIndex.load()
        return _cached["idx"]


def reply_for(result: dict) -> str:
    n, topic = result.get("total", 0), result.get("topic", "")
    if not n:
        return f"No paper in the HCDP Library matches “{topic}”. Try other words, or browse the publications list."
    shown = len(result.get("items") or [])
    if n > shown:
        return f"The {shown} closest of {n} papers in the HCDP Library that match “{topic}”."
    return f"{n} papers in the HCDP Library match “{topic}”." if n != 1 else f"1 paper in the HCDP Library matches “{topic}”."


def answer(topic: str, idx: PaperIndex | None = None) -> dict:
    """The navigator's reply for a paper request: intent "papers", the list under the bar, and the Library link."""
    idx = idx if idx is not None else index()
    if idx is None:
        return {"intent": "papers", "reply": "The paper search is not available right now. The publications list is on the Library page.",
                "actions": [], "alternatives": [{"title": "Library", "url": LIBRARY_PATH, "why": "every HCDP publication"}], "minimize": False,
                "papers": {"topic": topic, "total": 0, "items": [], "library": LIBRARY_PATH, "archive": 0}}
    res = idx.search(topic)
    papers = {"topic": res["topic"], "total": res["total"], "items": res["items"], "library": LIBRARY_PATH, "archive": idx.n}
    return {"intent": "papers", "reply": reply_for(res), "actions": [], "alternatives": [], "minimize": False, "papers": papers}
