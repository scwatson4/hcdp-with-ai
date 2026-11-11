"""VW-V7 A (11 Nov 2026): the server reads every published viewer link (frontend/src/viewer/publishedLinks.json) as the
frontend does, so the canonical tag and the link-preview card of an old link name the same view."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from navigator import parse_viewer_path  # noqa: E402

LINKS = json.loads((Path(__file__).resolve().parents[2] / "frontend" / "src" / "viewer" / "publishedLinks.json").read_text(encoding="utf-8"))
ALL = {**LINKS["published"], **LINKS["legacy"]}


@pytest.mark.parametrize("link,canonical", sorted(ALL.items()))
def test_published_link_reads_the_same_on_the_server(link, canonical):
    v = parse_viewer_path(link)
    assert v is not None, link
    assert v["canonical"].partition("?")[0] == canonical.partition("?")[0]
