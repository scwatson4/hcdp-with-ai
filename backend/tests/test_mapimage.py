import io
import re
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ramps_data import DEFAULT_COLORMAP_BY_DATATYPE, NAMED_RAMPS  # noqa: E402
from mapimage import default_ramp, known_ramp, lut, pseudo_log, render_og, render_png  # noqa: E402

rasterio = pytest.importorskip("rasterio")
from rasterio.transform import from_origin  # noqa: E402

RAMPS_JS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "viewer" / "map" / "ramps.js"


def test_lut_ends_match_the_portal_ramp():
    v, r = lut("viridis"), lut("viridis_r")
    assert tuple(v[0]) == (0x44, 0x01, 0x54) and tuple(v[-1]) == (0xFD, 0xE7, 0x25)
    assert tuple(r[0]) == (0xFD, 0xE7, 0x25) and tuple(r[-1]) == (0x44, 0x01, 0x54)
    t, m = lut("turbo"), lut("magma")
    assert tuple(t[0]) == (0x7A, 0x04, 0x03) and tuple(t[-1]) == (0x30, 0x12, 0x3B)
    assert tuple(m[0]) == (0x00, 0x00, 0x04) and tuple(m[-1]) == (0xFC, 0xFD, 0xBF)
    assert lut("tacc3").shape == (256, 3)                       # repeated stops do not break the interpolation
    assert np.array_equal(lut("no-such-ramp"), lut("viridis"))
    assert known_ramp("turbo") and not known_ramp("rainbow") and not known_ramp("") and not known_ramp(None)
    assert default_ramp("rainfall") == "viridis_r" and default_ramp("temperature") == "viridis" and default_ramp("unknown") == "viridis_r"


def test_lut_reverse_and_pseudo_log_match_the_viewer():
    v, r = lut("viridis"), lut("viridis", reverse=True)
    assert np.array_equal(r, v[::-1]) and tuple(r[0]) == (0xFD, 0xE7, 0x25)
    assert np.array_equal(lut("turbo", 64, True), lut("turbo", 64)[::-1])
    assert pseudo_log(0) == 0 and pseudo_log(-3) == -pseudo_log(3) and abs(pseudo_log(np.e - 1) - 1) < 1e-12
    assert list(np.round(pseudo_log(np.array([0.0, 1.0, 9.0])), 6)) == [0.0, round(np.log(2), 6), round(np.log(10), 6)]


def test_render_og_honours_reverse_and_log(tmp_path):
    p = _grid(tmp_path)
    plain = np.array(Image.open(io.BytesIO(render_og(p, "viridis_r", (0, 300), "x", "y"))).convert("RGB"))[:500]
    reverse = np.array(Image.open(io.BytesIO(render_og(p, "viridis_r", (0, 300), "x", "y", reverse=True))).convert("RGB"))[:500]
    low, high = lut("viridis_r")[0], lut("viridis_r")[-1]
    near = lambda arr, col: (np.abs(arr.astype(int) - col).sum(axis=2) < 40)  # noqa: E731
    # the grid's 0 mm cells wear the low colour plainly and the high colour reversed; same picture otherwise
    zero_cells = near(plain, low)
    assert zero_cells.sum() > 100 and near(reverse, high)[zero_cells].mean() > 0.8 and near(plain, high)[zero_cells].mean() < 0.05   # (the resize blends edge pixels)
    # pseudo-log pushes the mid values up the ramp: more cells near the top colour than on the linear scale
    log = np.array(Image.open(io.BytesIO(render_og(p, "viridis_r", (0, 300), "x", "y", log=True))).convert("RGB"))[:500]
    assert near(log, high).sum() > near(plain, high).sum()


def _parse_ramps_js(text):
    """The same extraction that generated ramps_data.py: {name: [(pos, hex), …]}."""
    def block(name):
        m = re.search(rf"(?:export )?const {name} = \{{\n(.*?)\n\}}", text, re.S)
        out, current = {}, None
        for line in m.group(1).splitlines():
            head = re.match(r"^  ([a-z_0-9]+): \[\s*$", line)
            ref = re.match(r"^  ([a-z_0-9]+): CLIMATE_COLOR_RAMPS\.([a-z_0-9]+),\s*$", line)
            if head:
                current = head.group(1); out[current] = []
            elif ref:
                out[ref.group(1)] = ("ref", ref.group(2))
            elif re.match(r"^  \],?\s*$", line):
                current = None
            elif current:
                out[current] += [(float(p), h.lower()) for p, h in re.findall(r"\[\s*([0-9.]+)\s*,\s*'(#[0-9a-fA-F]{6})'\s*\]", line)]
        return out
    climate, named = block("CLIMATE_COLOR_RAMPS"), block("NAMED_RAMPS")
    return {k: (climate[v[1]] if isinstance(v, tuple) else v) for k, v in named.items()}


@pytest.mark.skipif(not RAMPS_JS.exists(), reason="frontend sources not present")
def test_ramp_table_is_in_step_with_the_frontend():
    js = RAMPS_JS.read_text(encoding="utf-8")
    assert _parse_ramps_js(js) == {k: [(float(p), h) for p, h in v] for k, v in NAMED_RAMPS.items()}, "regenerate backend/ramps_data.py from ramps.js"
    defaults = dict(re.findall(r"^  ([a-z_]+): '([a-z_]+)',\s*$", re.search(r"export const DEFAULT_COLORMAP_BY_DATATYPE = \{\n(.*?)\n\}", js, re.S).group(1), re.M))
    assert defaults == DEFAULT_COLORMAP_BY_DATATYPE


def _grid(tmp_path, name="g.tif"):
    data = np.full((1, 100, 200), -3.4e38, dtype="float32")
    data[0, 20:80, 50:150] = np.linspace(0, 300, 60 * 100, dtype="float32").reshape(60, 100)
    p = tmp_path / name
    with rasterio.open(p, "w", driver="GTiff", width=200, height=100, count=1, dtype="float32", crs="EPSG:4326", transform=from_origin(-160, 22, 0.01, 0.01), nodata=-3.4e38) as d:
        d.write(data)
    return p


def test_render_png_is_transparent_where_there_is_no_data(tmp_path):
    p = _grid(tmp_path)
    png = render_png(p, "viridis_r", width=400)
    im = Image.open(io.BytesIO(png)); assert im.mode == "RGBA" and im.size == (400, 200)
    a = np.array(im)
    assert a[10, 10, 3] == 0            # no data → transparent
    assert a[100, 200, 3] == 255        # data → opaque
    assert not np.array_equal(a[50, 110, :3], a[150, 290, :3])   # low and high values get different colours
    ocean = np.array(Image.open(io.BytesIO(render_png(p, "viridis_r", width=400, bg="bfe0f7"))))
    assert tuple(ocean[10, 10]) == (0xBF, 0xE0, 0xF7, 255)   # no data → the ocean colour, opaque
    with pytest.raises(ValueError):
        render_png(_all_nodata(tmp_path), "viridis")
    assert Image.open(io.BytesIO(render_png(p, "turbo", width=300))).size == (300, 150)   # any viewer ramp renders


def test_render_png_crops_a_shared_grid_to_the_island(tmp_path):
    # 2 Dec 2026: an SPI tile for Maui is cropped to Maui (the grid is statewide-only); a box with no data shows it all
    p = _grid(tmp_path)   # 200 x 100 cells of 0.01°, west -160, north 22
    assert Image.open(io.BytesIO(render_png(p, "viridis_r", width=400, crop_bounds=(-159.5, 21.4, -159.0, 21.7)))).size == (400, 240)
    assert Image.open(io.BytesIO(render_png(p, "viridis_r", width=400, crop_bounds=(-159.98, 21.0, -159.9, 21.1)))).size == (400, 200)


def test_render_og_card(tmp_path):
    p = _grid(tmp_path)
    png = render_og(p, "viridis_r", (0, 300), "Rainfall, September 2026, Kauaʻi", "Monthly Rainfall (mm)", ("0", "300+", "Rainfall (mm)"))
    im = Image.open(io.BytesIO(png)).convert("RGB")
    assert im.size == (1200, 630)
    assert im.getpixel((3, 3)) == (0xBF, 0xE0, 0xF7)            # ocean fills the corners
    assert im.getpixel((600, 610)) == (255, 255, 255)            # white title strip
    arr = np.array(im)
    assert (arr[520:630, 40:400] != 255).any()                   # text was drawn into the strip
    low, high = lut("viridis_r")[0], lut("viridis_r")[-1]
    assert (np.abs(arr[:500].astype(int) - low).sum(axis=2) < 40).any()       # 0 mm cells wear the ramp's low colour
    assert (np.abs(arr[:500].astype(int) - high).sum(axis=2) < 40).any()      # 300 mm cells (the domain's top) its high colour
    mid = render_og(p, "viridis_r", (0, 650), "x", "y")          # on the portal's 0–650 scale the same grid never reaches the top colour
    assert not (np.abs(np.array(Image.open(io.BytesIO(mid)).convert("RGB"))[:500].astype(int) - high).sum(axis=2) < 40).any()
    webp = render_og(p, "turbo", (0, 20), "x", "y", None, None, "webp")
    assert Image.open(io.BytesIO(webp)).format == "WEBP"
    cropped = render_og(p, "viridis", (0, 300), "x", "y", None, (-159.6, 21.4, -158.4, 21.9))   # crop to part of the grid
    assert Image.open(io.BytesIO(cropped)).size == (1200, 630)
    outside = render_og(p, "viridis", (0, 300), "x", "y", None, (-100.0, 10.0, -99.0, 11.0))     # a crop off the grid shows the whole grid
    assert Image.open(io.BytesIO(outside)).size == (1200, 630)
    with pytest.raises(ValueError):
        render_og(_all_nodata(tmp_path), "viridis", (0, 1), "x", "y")


def _all_nodata(tmp_path):
    p = tmp_path / "empty.tif"
    with rasterio.open(p, "w", driver="GTiff", width=10, height=10, count=1, dtype="float32", crs="EPSG:4326", transform=from_origin(-160, 22, 0.01, 0.01), nodata=-9999) as d:
        d.write(np.full((1, 10, 10), -9999, dtype="float32"))
    return p


def test_render_preview_uses_the_viewers_range_and_is_transparent_off_the_data(tmp_path):
    """OS32 A (11 Nov 2026): the viewer's first picture, in its own legend range, with the grid's bounds."""
    from mapimage import grid_bounds, render_preview
    p = _grid(tmp_path)
    im = Image.open(io.BytesIO(render_preview(p, "viridis_r", 200, 0, 300)))
    assert im.format == "WEBP" and im.size == (200, 100)
    a = np.array(im.convert("RGBA"))
    assert a[5, 5, 3] == 0 and a[50, 100, 3] == 255
    low = np.array(Image.open(io.BytesIO(render_preview(p, "viridis_r", 200, 0, 3000))).convert("RGB"))
    assert not np.array_equal(low[60, 100], a[60, 100, :3])        # a different legend range paints differently
    assert grid_bounds(p) == pytest.approx((21.0, -160.0, 22.0, -158.0))
    with pytest.raises(ValueError):
        render_preview(_all_nodata(tmp_path), "viridis", 200, 0, 1)


def test_preview_endpoint_says_where_the_picture_goes(tmp_path, monkeypatch):
    import app as appmod
    from fastapi.testclient import TestClient
    p = _grid(tmp_path)

    async def fake_fetch(dataset, period, date, extent):
        return p
    monkeypatch.setattr(appmod, "fetch_raster", fake_fetch)
    monkeypatch.setattr(appmod, "CACHE_DIR", tmp_path / "cache")
    c = TestClient(appmod.app)
    r = c.get("/api/preview.webp", params={"dataset": "rainfall", "period": "month", "date": "2026-09", "extent": "statewide", "ramp": "viridis_r", "vmin": 0, "vmax": 650})
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp"
    assert r.headers["x-map-bounds"] == "21.00000,-160.00000,22.00000,-158.00000"
    assert c.get("/api/preview.webp", params={"dataset": "rainfall", "period": "month", "date": "2026-09", "vmin": 5, "vmax": 1}).status_code == 400
    assert c.get("/api/preview.webp", params={"dataset": "rainfall", "period": "month", "date": "2026-09", "ramp": "nope", "vmin": 0, "vmax": 1}).status_code == 400
