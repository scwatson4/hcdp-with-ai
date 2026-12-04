# hcdp-with-ai — the contract every contributor (human or agent) follows

## What this is
A prototype of the Hawaiʻi Climate Data Portal website with an AI **navigator** as its front door.
The visitor lands on a page that lists HCDP's tools and asks "What are you looking for?".
The navigator answers by **taking the visitor to the right place**: an internal page, a deep link
into the climate viewer (**Visualize Data** to visitors, 18 Oct), an external HCDP tool, or (for data analysis) the separate HCDP AI
interface. Once it has navigated, the ask bar **docks under the header** and stays there on every
inner page as the way to keep navigating (see "The assistant's states" below).

It is NOT the analysis chatbot (that lives at the AI interface, `AI_INTERFACE_URL`). This site has
no sign-in, keeps the conversation for the tab's visit only (sessionStorage, shown by the viewer's Ask AI popup, 18 Oct;
nothing on a server), and has no visualisation panel.

## The hand-off link (shared with the AI interface, 2026-10-08)
Every link into the AI data analysis tool has one shape, built by `frontend/src/site/handoff.js`
(`handoffUrl({question, viewerPath})`) and mirrored by `backend/navigator.py` (`Navigator.handoff_url`):
```
${AI_INTERFACE}/?ask=<question>&ctx=viewer:<canonical website viewer path>&view=<viewer options>&from=website
```
- `ask` — the question text as typed, URL-encoded, at most 500 characters; omitted when there is none.
- `ctx` — present only when the visitor was on a viewer page: `viewer:` plus the canonical viewer path
  **without origin or query** (e.g. `ctx=viewer:/viewer/rainfall/day/2026-09-07/kauai`). The question is
  never reworded to describe the view — the ctx carries it.
- `view` — FB4 (12 Nov 2026), only with `ctx` and only from "Open in AI Data Analysis Tool": the viewer's own options
  as its canonical query spells them (`ramp`, `scale`, `range`, `log`, `units`, `basemap`, `opacity`, `layers`,
  `station`, `pin`, `ts`, `tsp`, `compare`, `lat`, `lng`, `z`), URL-encoded, at most 600 characters
  (`handoffUrl({viewerPath, carryView: true})`). The tool (`lib/websiteViewer.js` `websiteMapArrival`) opens the same
  map with what it can show and lists the rest as not carried. An older tool ignores the key.
- `from=website` — always.
`AI_INTERFACE` is one setting (FB4): `AI_INTERFACE_URL` on the server, which the backend's hand-off links use and which
every page carries as `<meta name="hcdp-ai-interface">` (`app.ai_interface_meta`); the frontend reads that tag first,
then the build's `VITE_AI_INTERFACE_URL`, then the live tool's address. Keep the two builders in step.
Since 4 Dec 2026 the setting is read in one place (`navigator.ai_interface_url_setting`: absent or empty → the live tool,
`navigator.LIVE_AI_INTERFACE_URL`; not an http(s) address → the server refuses to start) and reaches everything that names
the tool: the navigator's copy of the catalogue (the `hcdp-ai-interface` entry, so the model's prompt, `/api/catalog`,
sources and options) and any link to the live tool the model writes (`Navigator.retarget`), the typeahead's row for the
tool (`toToolAddress` in `site/handoff.js`), and `/index.html` asked for by name. `catalog.json` and the committed
typeahead index keep naming the live tool; that address is the key that is replaced. With the setting absent every output is
byte for byte what it was (`backend/tests/test_tool_address_setting.py`, `frontend/src/site/toolAddress.test.jsx`).

## The doors to the AI data analysis tool (T1 picks A + D, 2026-10-08)
Three, all labelled exactly "AI Data Analysis Tool", all external (new tab, and they say so), all outlined in
the logo's spectrum (`.hcdp-rainbow-border`, 1.5 px) rather than a solid portal colour; the label and the link
(`handoffUrl({})`, i.e. `?from=website`) live in `AI_TOOL` in `frontend/src/site/nav.js`:
1. the sixth button of the landing page's sidebar (white, dark type, under the portal's five);
2. ~~a tile on Climate Tools~~ — gone with the mirror (14 Oct): /tools is now HCDP's own Climate Tools page, exactly
   (its 12 tiles); `/tools/ai-data-analysis` stays a valid address and lands on that page with no tile ringed;
3. ~~"Analyze this map with AI" in the viewer's rail~~ — FB4 (12 Nov 2026): replaced by **"Open in AI Data Analysis
   Tool"** at the top right above the map (`viewer/ViewerAI.jsx`), which carries the map (`ctx`) and every setting
   (`view`) with no question; the tool asks for sign-in first when needed.
There is no entry in the header menu (item 12).

## The viewer's AI row (FB4, the owner, 12 Nov 2026)
"FB4 offer an AI summary that the user must click on (like any other page). Button must be small and out of the way on
the map screen(s)/viewer. On Map viewer pages, we will remove the chat box at the top. Top right above the map also
offer a "Open in AI Data Analysis Tool" and make sure the map and the currently filled parameters carry over (after the
user signs in if they have not already)". This replaces the 18 Oct pick (answers inside Ask AI, with history) on the
viewer; everything else about the viewer stays, the preview picture of 11 Nov included.
- `/viewer/...` pages show no docked Ask AI bar (`App.jsx`); the phone viewer's floating bar has no Ask AI pill and the
  full-screen map no mini Ask AI box. `/viewer` alone (the launcher) keeps the bar. The rail no longer asks for
  follow-ups on each change (N4 A), since nothing shows them.
- Above the map, one line (`viewer/ViewerAI.jsx`): "AI Overview ›" at the left, "Open in AI Data Analysis Tool" at the
  right end. On a phone it is a 53 px strip under the header, above the map and the reading chips. It never sits on
  the map, so it covers no map control.
- The overview waits closed. The first click asks `/api/summary` with `intent: "viewer"` and an empty ask for the map
  on screen (`summary.py`, `VIEWER_OVERVIEW_SYSTEM`, 20 s: `VIEWER_SUMMARY_TIMEOUT`); it is kept for the visit, so a
  reopen costs nothing. A new map starts closed. A map reached through an Ask AI answer elsewhere shows that answer's
  overview instead, also closed. No follow-ups (there is no Ask AI here). On failure: "No overview right now. Try
  again later."; a new click tries again. Open, the overview shortens the map on desktop and lies over the map's top on
  a phone, under the strip.

## The assistant's states (R1 picks A + D, 2026-10-08)
- **inline** — on the landing page the assistant is the bar in the hero (56 px; QB-Q1 B, 13 Oct: an 18 px grey magnifier
  at the left edge, a round × "Clear" (28 px, 44 px hit on coarse pointers) only while there is text, Esc closes the
  typeahead first and clears on the next press, the send arrow solid the moment there is text; L2 A/C + L3 A: the field is
  frosted glass over the map carousel — the canvas at 86 % with a 12 px backdrop blur, measured to keep the
  ghost example at ≥ 4.5:1 over the darkest carousel map — and the wrapper wears the logo's spectrum as a
  1.5 px ring: `--hcdp-rainbow-soft` at rest, the full `--hcdp-rainbow` with focus (plus the 4 px halo), and
  while the assistant is busy a comet — a short arc of the spectrum circling the border, a conic-gradient
  square rotating 360° per 1.1 s with transform only; reduced motion shows a static full ring instead). There
  is no white glow behind the bar and no heading over the map (an sr-only h1 names the portal); the bar sits
  at about 45 % of the hero's height. Answers show in a card under the bar: the AI's bubbles only — the
  question stays in the bar and is never echoed. QB-Q5 B (13 Oct): under the bar, before the first conversation, four
  chips in the portal's chip style (white, 1 px border, 44 px tall on coarse pointers, centred, wrapping) — Rainfall
  maps · Live stations · Storm reports · Climate summary. The typewriter keeps cycling until a chip is clicked; the
  click stops it and puts the chip's fill-in template in the field — "Rainfall map for island on date", "Live station
  data for place", "The storm report for storm", "Climate summary for month" — with the first blank selected so typing
  replaces it. Enter with a blank still present sends the sentence as is; the navigator's prompt reads a blank word
  (island, date, place, storm, month) as "choose a sensible default" (statewide, yesterday / the last complete month,
  the Mesonet overview, the newest storm). Landing only — the docked bar has the follow-ups.
- **answer first, then travel** — a navigation from the landing page does not jump: the reply shows under the
  bar for 700 ms (`HOLD_MS`); then the hero lifts away (−26 px + fade, 400 ms) while the bar rides up to the
  header row (a shared-element move, transform only, 450 ms ease-in, `TravelProxy.jsx`), and the page
  changes. Reduced motion: a cut after the hold, same end state.
- **dock** — on every inner page the bar is docked directly under the header as a full-width row (44 px
  field, max 720 px, centred; the sticky block is header + bar and nothing more; `AssistantBar.jsx`). The same
  conversation lives there; the ghost stops once a conversation exists and the placeholder reads
  "Ask for another page or map…" — unless the address has **follow-up asks** (below), which the ghost cycles
  instead. N3 B (13 Oct): the DOCKED bar's ghost is the quiet variant — no typewriter, no caret: the example sits
  still as the grey ghost, holds 3.5 s, then crossfades (500 ms) into the next, a random order per set, the same
  freeze on focus and Tab/tap insert; the hero bar keeps its typewriter (L1 B). While the AI works the docked bar
  shows the same **wait line** as the landing bar under it (the comet ring and the staged line, "The wait line"
  below; small, centred, no background; the strip and the dropdown yield to it). After a navigation the destination opens with its **AI overview** (below); the one-line
  **reply strip** under the bar — the reply with "Also: a · b" for five seconds (hover/focus holds it; clicking it
  opens the dropdown) — shows only when no overview came (the call failed, timed out or returned nothing).
- **panel** — the docked bar's dropdown: the latest reply, opened by clicking the strip or by a reply that has nowhere to
  go; closed by Esc, a click outside, or the next navigation. On the viewer's pages (18 Oct) it was the Ask AI popup that
  kept the conversation; since FB4 (12 Nov 2026) map viewer pages have no Ask AI at all — "The viewer's AI row" below.
- **sheet** (phones, M2 A, 14 Oct) — below 768 px there is no dropdown: a tap on the docked bar (read-only there; it keeps
  its quiet follow-up ghost) opens the **Ask AI sheet** (`assistant/AskSheet.jsx`, rendered once by the shell): full width,
  two-thirds of the screen high, a grab handle, "Ask AI" with Start over and a 44 px ✕, the welcome line, the four
  template chips (a tap fills the sheet's field with the first blank selected) — or, where the address has follow-up asks,
  those as chips (a tap asks it) — the conversation's latest reply only (on the viewer's pages the visit's whole conversation,
  18 Oct, below), the staged wait line, and the
  question box pinned to the sheet's bottom (44 px send, no Tab hint, its typeahead opening upward) riding above the
  on-screen keyboard (`useVisualViewport`: iOS overlays the page with the keyboard). A scrim holds the page still
  (`useScrollLock`); the scrim, the ✕, a drag on the handle (80 px), Esc or Back closes it with the **goo** (the sheet
  melts into where it came from — the viewer's Ask AI pill, else the bottom edge; `hcdp-goo-close` through the `#hcdp-goo`
  filter, restored from the dock of 25 Sep). A reply with nowhere to go opens the sheet on phones (the dropdown's job on
  wide screens). The sheet owns one history entry (the phone checklist below); an answer that navigates **replaces**
  that entry, so Back from the destination returns to the page before with the sheet closed. A tap that opens it from a
  text field raises the keyboard inside the tap (`primeKeyboard`) and the sheet's field takes it over.
- There is no bottom-right pill or dock any more. Arriving on the landing page brings the conversation back
  into the hero bar. `/` focuses the bar anywhere.
- **The hand-off** (OS65, the owner, 12 Nov 2026; replaces T2 pick B): an analysis reply reads exactly "This is better
  answered by our AI data analysis tool. Open here", with "Open here" the link (new tab, the question attached). Nothing
  else: no note, no other pages under it, no countdown, and nothing opens by itself.
- **The way back** (T4 pick A): opened with `?from=ai`, the site shows one line under the header — "You came
  from the AI data analysis tool · Return · ✕"; Return is history.back() when the referrer is the AI interface
  (else a visit to it), ✕ dismisses, nothing is stored, the strip goes on the next route change and the `from`
  key is stripped from the address.

## The landing page on phones (M3 C, 14 Oct)
Built on today's landing: the hero (the bar with its typewriter examples and its four chips, on phones too), then — where
the sidebar stacks under the hero (below `lg`, every phone) — the portal's five buttons and the AI tool's as 44 px rows
(44 px on coarse pointers at any width), then one **"More from HCDP"** accordion row (48 px, closed) holding Climate
Resources, Social Media, How To Cite and Contact Us (44 px rows inside), then "What HCDP offers". Wide screens keep the
portal's open sidebar. The logo row carries neither "Share this view" nor "Original HCDP version" on the landing page.

## Stack and layout
- `frontend/` — React 18 + Vite + Tailwind. Same design system as the AI interface: tokens in
  `src/styles/globals.css`, primitives in `src/components/ui/*`. The assistant is labelled with the words "Ask AI"
  only — never the HCDP mark glyph (item 15). The site is
  always light (`ThemeProvider` applies the light theme and clears any remembered one; there is no toggle, and
  the dark-mode CSS stays unused). Fonts are the portal's: the system stack (`-apple-system, Segoe UI, Roboto,
  Helvetica Neue, Arial`) for body and headings, Raleway 600 for the menus (`font-nav`), Roboto in the map furniture.
  Router: `react-router-dom`. Alias `@` → `src`.
- `backend/` — FastAPI (`app.py`). LLM calls go through `llm.py` to gpt-5.6-sol on the NAIRR
  resource (env `NAVIGATOR_API_BASE`, `NAVIGATOR_MODEL`, `AZURE_OPENAI_API_KEY`). The HCDP token
  (`HCDP_API_TOKEN`) never reaches the browser: rasters and date ranges go through `/api/raster`
  and `/api/dates`. `/api/raster` re-encodes each GeoTIFF once, losslessly (deflate + floating-point
  predictor, tiled): statewide grids shrink from 2–16 MB to about 1 MB.
- `deploy/` — Dockerfile (builds the SPA, serves it from the backend), compose, Caddyfile.

## Ownership (parallel work — touch only your files)
| Area | Files | Owner |
|---|---|---|
| Shell, router, header/footer, landing, assistant, URL grammar, backend app/llm/navigator, deploy | everything not listed below | maintainer |
| Content pages | `frontend/src/pages/content/*.jsx` (+ their tests) | content agent |
| Climate viewer | `frontend/src/viewer/ViewerPage.jsx`, `frontend/src/viewer/map/*`, `frontend/src/viewer/*.test.js(x)`; may READ `urlGrammar.js` and the two `*.reference.js` files | viewer agent |
| Site catalog + navigator test cases | `backend/data/catalog.json`, `backend/data/usecases.json`, `backend/tests/test_catalog.py`, `backend/tests/test_usecases.py` | catalog agent |
| Use-case document | `docs/USE_CASES.md` | use-case agent |
| Review-period feedback (F1–F5) | `frontend/src/feedback/*`, `frontend/src/pages/AdminFeedback.jsx` (+ tests), `backend/feedback.py`, `backend/tests/test_feedback.py`, `e2e/feedback_smoke.mjs`; one line each in `App.jsx`, `AISummary.jsx`, `AssistantPanel.jsx` | feedback agent |
| The mirror of HCDP's pages | `backend/portal*.py`, `backend/data/portal_seed/*`, `scripts/portal_*.py`, `frontend/src/portal/*`, `frontend/public/portal/*` | mirror agent |

Run the frontend tests with `cd frontend && npx vitest run`, the backend tests with
`cd backend && python -m pytest -q`. Keep both green.

## The URL principle
Every state on this site has its own shareable URL — a map, a station, a month, a storm, a tool, even a
question to the assistant — because HCDP's own pages cannot do that. Every page except the landing page (M3 C, 14 Oct:
the landing shows neither, at any width) shows an **"Original HCDP
version"** link at the far right of the header's logo row (`frontend/src/site/original.js` maps our URLs to
theirs; many of ours map to one of theirs) and a **"Share this view"** copier at its far left (item 11); on the phone
viewer they live in its sheet and its floating bar (M1 C below). Adding anything new means: put its state in
the URL, register the query keys / route pattern in `backend/navigator.py` (`PAGE_QUERY_KEYS`,
`ROUTE_PATTERNS`), add it to the catalog so the navigator can produce it, and map it in `original.js`.

```
/extreme-events/{lowell|lala|nolo|kona-low-1|kona-low-2}         one storm's report (HCDP's app, embedded; kona-lows → /extreme-events)
/tools/{slug}                                                     one tool tile on HCDP's Climate Tools page, ringed (vmap-vog-forecast, vmap-fire-weather …)
/mesonet?viewer=live|nolo&station={id}&view=dashboard|graphing|station-map|station-table|wind-map   (viewer=app, the old address of the phone app, opens hawaiimesonet.app itself)
/climate-summary?year=YYYY&month=M                                one month in the summary app (follows the app's own route)
/pacific/{slug} · /cultural-resources/{slug} · /research/posts/{slug} · /data/tutorials/{slug}   one mirrored HCDP page
/?ask={url-encoded question}                                      asks the assistant on arrival
```

## Routes (internal)
```
/                         landing: tools + "What are you looking for?" (native)
/about /about/history /about/team /about/acknowledgements /about/how-to-cite
/about/rainfall-mapping-history /about/climate-monitoring-history            HCDP's About pages, mirrored
/data                     Access Data: two tiles, as on HCDP's data portal — Visualize Data and Export Data (native; 18 Oct)
/data/visualize           Visualize Data's door: replaces itself with the default map (monthly rainfall, statewide, the last complete month)
/data/export              Export Data (native): the AI line, the Export form, the datasets table (the AI-prepared download's offer card too)
/data/api                 HCDP's API page, mirrored, with the AI-prepared download's offer card on top
/data/tutorials (+/data/tutorials/{slug})                                   HCDP's tutorials, mirrored
/mesonet                  HCDP's Hawaiʻi Mesonet page, mirrored; /mesonet?viewer|station|view= the live viewer (native embed; viewer=app → hawaiimesonet.app)
/climate-summary          the Monthly Climate Summary app (native embed, URL sync)
/pacific (+/pacific/{slug})  HCDP's Pacific Portal and American Samoa pages, mirrored; /pacific/guam the Guam viewer (native embed)
/extreme-events           HCDP's Extreme Events page (the cards), mirrored; /extreme-events/{storm} the report (native embed)
/tools (+/tools/{slug})   HCDP's Climate Tools page, mirrored (the tile ringed)
/cultural-resources (+/{slug}) · /library · /research/highlights · /research/external-resources · /research/presentations ·
/research/posts/{slug} · /conditions-of-use                                    HCDP's pages, mirrored (the Library's list is native)
/viewer/...               Visualize Data, the deep-linkable climate viewer (grammar below)
/admin/feedback           the feedback review table (linked nowhere; the admin key — "Feedback" below)
/download                 the AI-prepared download's page
```
Anything the prototype does not replicate links out to the real page on www.hawaii.edu/climate-data-portal
(open in a new tab, marked with an external-link icon).

## Mirrored pages (14 Oct; the user's pick DEC-20261013-MIRROR-M1 A)
"If you can see these subpages on HCDP's website, I need you to replicate them exactly. All we are adding is the AI overview
at the top." HCDP's WordPress pages are copied live into this site; its app shells are rebuilt as native embeds of the same
apps; everything else keeps its HCDP address (new tab, ↗).
- **Where each page lives** — `backend/portal_routes.py`, the one table: `MIRRORED` (our path → HCDP slug), the families
  (`/data/tutorials/`, `/pacific/` — the Pacific Portal, its country pages and the American Samoa portal, `/pacific/american-samoa`
  and `/pacific/countries-and-territories` being friendlier names — and `/cultural-resources/`), every HCDP post at
  `/research/posts/<slug>` (the list moves with HCDP's REST listing), `EMBEDS` (the five storm reports → cherryleh routes
  hurricane-nolo, hurricane-lowell, hurricane-lala, storm-viewer, storm-viewer-march2026-2; `/pacific/guam` → hcdp.github.io/gcdp;
  `/climate-summary`), `APP_OVERVIEWS` (those embeds and `/mesonet?viewer=live|nolo`: the app pages whose direct-load overview the
  job writes from the catalog, 18 Oct), `NATIVE` (data-portal → /data, hawaii-mesonet-data → /mesonet?viewer=live, …) and the title
  overrides.
  `navigator.py` validates the families through it (`ROUTE_PATTERNS`, posts by `slug_for_path`); `site/original.js` mirrors its
  families and aliases for "Original HCDP version" (keep the two in step); the catalog's entries carry the paths.
- **The job** (`backend/portal.py`, started with the app; it runs in the one uvicorn worker holding the flock
  `CACHE_DIR/portal/leader.lock`): every 30 min it lists `wp-json/wp/v2/pages` and `posts` (`_fields=id,slug,link,modified_gmt`,
  100 a page) and re-fetches the HTML of every mirrored page whose `modified_gmt` moved; a full sweep daily (oldest copy first);
  the pictures the pages show; the overviews (one call at a time, 6 s apart, at most 20 a tick; the first failure — a rate
  limit, a spent budget, a timeout — ends the pass and backs off 10 min, doubling up to 6 h); the Library daily. **Every request to www.hawaii.edu goes out one at a time, at
  least 3 s after the previous one ended** (robots.txt Crawl-delay; redirects followed by hand, each hop spaced), User-Agent
  `HCDP-with-AI mirror (+https://hcdp-with-ai.cis251375.projects.jetstream-cloud.org)`, 15 s timeout. Never on a visitor's
  request. `PORTAL_JOB=0` turns it off (the tests always do, `backend/tests/conftest.py`).
- **A copy** (`CACHE_DIR/portal/pages/<slug>.json`, WordPress's percent-encoded slug; atomic writes; the two previous copies as
  `.1`/`.2`): `{slug, path, url, final_url, fetched_at, checked_at, modified_gmt, title, band, kind, body_class, article_class,
  html, css, text (2,000 characters), text_len, has_h1, embeds, images, sha256, post?}`. Accepted only if HCDP answered 200, the
  title is not "Page not found", `.entry-content` is there and the text is at least half the last good copy's; a refused copy
  is logged under `failures` and the last good one stays.
- **The sanitiser** (`backend/portal_sanitize.py`, BeautifulSoup + nh3's allow-list last): `article .entry-content` only (a
  post keeps its title, date and thumbnail — no byline, comments or tags); scripts, links, meta, comments, `on*`, `javascript:`,
  search forms, Zotpress, `iframe.wp-embedded-content` (its blockquote link stays) removed; block markup, classes and inline
  styles kept; content `<style>` kept minus rules aimed at html/body/*/bare div/iframe; Jetpack slideshows → a figure list.
  Links: the link map → our route (`data-mirror="internal"`, same tab); else HCDP's address as written (utm dropped) in a new
  tab with `↗` and "(opens in a new tab)"; mailto/#hash kept. Pictures: one source per picture (the narrowest candidate ≥ 800 px)
  through `/api/portal/img?u=<encoded>&w=<n>` in src and srcset (400 and 800 wide), width/height kept, `loading=lazy
  decoding=async`; inline `url()` likewise. Iframes only from youtube, player.vimeo, docs.google, drive.google, wordwall.net,
  uhm.maps.arcgis, experience.arcgis, cherryleh.github.io, hcdp.github.io, rainfall.ikewai.org, ikewai.github.io — lazy, titled,
  `allow="fullscreen"`, fixed sizes → width 100 % + aspect-ratio; the Google Form 1400 px tall, an "Open the form ↗" button
  under 640 px; any other frame becomes a link. One h1 per page: with a band every content h1 reads as level 2.
- **CSS for the shadow root** (`shadow_css`): `html`/`:root` → `:host`, `body` → `.hcdp-body` (the wrapper carrying HCDP's
  body classes), `rem` → `calc(n * var(--hcdp-rem, 16px))` with HCDP's root sizes (16/15/14 px by breakpoint) as `--hcdp-rem`;
  `@import`/`@font-face` dropped. The page's CSS = the head's per-page styles (core-block-supports, its global-styles variant …)
  + the content `<style>`s. **The theme bundle** — `scripts/portal_theme.py`, run once: bootstrap.min.css, OnePress style.css,
  Font Awesome 4.7's classes, the full block library, classic-theme-styles, global-styles, wp-custom-css, the customizer CSS and
  the `.wrapper` helper, through the same transform → `frontend/public/portal/theme.<hash>.css` (committed, immutable;
  `frontend/src/portal/theme.json` names it). Google Fonts Roboto, Raleway and Open Sans load at document level
  (`index.html`); Font Awesome's `@font-face` is added to the document only when a page uses its classes.
- **Endpoints**: `GET /api/portal/page?path=<our path>` → the copy plus `source` (cache | seed), `copied_at` when the copy is
  not known to be current (a seed copy, or none confirmed for two days) and the cached `overview`; `ETag`, `Cache-Control:
  public, max-age=300, stale-while-revalidate=86400`; 404 `{detail, hcdp_url}` (HCDP's address when the page is ours but no copy
  exists; null for an address that mirrors nothing). Fallback order: the fresh copy → the last good one (with `copied_at`) →
  the committed seed (`backend/data/portal_seed/*.json` + `index.json` + `library.json`, written once by
  `scripts/portal_seed.py` with the same spacing; `--from-raw` rebuilds it without fetching) → the 404. `GET /api/portal/img`
  — only `https://www.hawaii.edu/climate-data-portal/wp-content/uploads/…` (else 400); the width rounded up to 100…800; a cached
  WebP (never enlarged) with `Cache-Control: public, max-age=31536000, immutable` and an ETag; a picture not cached yet → 302 to
  HCDP's own file (`no-store`; the visitor's browser fetches it) and a note for the job, which fetches only pictures a mirrored
  page shows and revalidates them weekly (ETag/Last-Modified). `GET /api/portal/library` → the Zotero group 2846077's top-level
  items `{key, year, title, authors, venue, type, url, zotero}` (cached daily, 100 a request). `/api/health` → `portal`: mirrored,
  cached, seed, newest/oldest `fetched_at`, the job's last runs, `failures_24h`, fetch counts, pictures, overviews, `app_overviews`,
  the leader. `GET /api/portal/overview?path=<our address>` (18 Oct) → `{path, overview}` for an app page with no HCDP copy — the
  storm reports, the Monthly Climate Summary, the Mesonet's live and Nolo viewers (any station or view: `app_overview_path`), the
  Guam viewer; written by the job after the mirrored pages' (`Summarizer.app_overview`: the catalog entry, the page's kind and the
  catalog's sources, `llm.APP_OVERVIEW_SYSTEM`; stored as `overviews/app-<address>.json`; rewritten when the catalog text, the
  sources or the month change, `app_fingerprint`), the same gentle pace and backoff; 404 `{detail, path}` until it is written (the
  page then shows none). `index.html` on a mirrored or embedded address carries its title and `<link rel="canonical">` to HCDP's
  page.
- **The client** (`frontend/src/portal/`): `MirroredPage` renders the copy in an **open shadow root** inside HCDP's own page
  structure (`.hcdp-body > #content.site-content > #content-inside.container.no-sidebar > #primary > .site-main > article`) with
  three adopted sheets — the theme bundle, `HOST_CSS` (`:host{display:block;font:400 14px/1.7 <system stack>;color:#777;
  background:#fff;overflow-x:clip}` and the sanitiser's classes), the page's CSS — one shared `CSSStyleSheet` each (`<style>`
  elements where the browser cannot adopt); clicks on internal links → `navigate()` (modified clicks and external links are the
  browser's); `#hash` targets scroll to just below the sticky header (also for a click on the hash already in the address);
  our shell around it unchanged; the grey band drawn outside the shadow root only when HCDP has one (`padding:30px 0;
  background:#f8f9f9; 1px #e9e9e9 rules; h1 24px/600, 1px tracking, uppercase, #777`) in a Bootstrap-width column; an
  sr-only h1 when there is neither a band nor a content h1; `document.title` "<title> – Hawaiʻi Climate Data Portal" (HCDP's
  title, or the override) and the canonical link while the page shows; "Copied from HCDP on <date> · see the original" when
  `copied_at` is set; "This page is on HCDP ↗" for a 404 with an address. `AppEmbed`: the app at `calc(100dvh -
  var(--hcdp-sticky-h))`, full width, under a slim strip (the title as the page's h1, "Open full screen ↗"), with the AI overview
  above the strip — **on every width, phones included, with no cover over the app** (18 Oct, the user: "integrate them properly";
  the M6 A card and the tap-to-interact cover are gone). Checked with Playwright at 390 px (`iPhone 13`, the frame 390 × 740 under
  a 104 px header): the five storm reports, the Monthly Climate Summary, the Mesonet live data, the Nolo Mesonet viewer and the Guam
  viewer each work in the frame exactly as they do opened on their own (no X-Frame-Options or CSP refuses them; the Kona-low
  reports' 18 px overflow and the Mesonet app's cramped User Agreement are the apps' own, the same unframed). **The one app that is
  not framed:** the Hawaiʻi Mesonet phone app (hawaiimesonet.app) breaks inside a frame on a phone — it cannot be installed from
  there, its stations near you need a location the frame does not get (the permissions policy refuses it), and its saved stations
  live on its own site — so its catalog entry has no address here (the navigator opens it in a new tab; `Navigator.normalize`
  turns a navigation to `/mesonet?viewer=app[&station=…]` into that open action, `direct_app_url`) and the old address itself goes
  straight to the app (`AppDirect`, `location.replace`). The app page's own overview (closed on a direct load) comes from
  `GET /api/portal/overview` below; the Climate Summary (`{type:'routeChange', hash}`) and the Mesonet live
  viewer (a `#/<view>?id=<station>` string) post their route — origin `https://cherryleh.github.io`, from our frame only — and our
  address follows with `replace` without reloading the frame. Old addresses keep working: `/pacific#american-samoa|#guam`,
  `/extreme-events#<storm>` and `/extreme-events/kona-lows` land on the pages that replaced them. `Library` = the mirrored
  Publications List (band, "Search Publications ↗") + the native list by year with a filter. The three atlas pages and
  Publications Search stay on HCDP.

## Access Data and Visualize Data (18 Oct, the user's pick)
"'ACCESS DATA' should open to two options only: Visualize Data and Export Data (like in the screenshot of the original HCDP
website)." `/data` (`AccessData` in `pages/content/DataPortal.jsx`) is the portal app's two tiles and nothing else but the AI
overview line above them (the page's own overview, written by the mirror's job — `/data` is in `APP_OVERVIEWS` —, closed on a direct
load; an answer's opens): **Visualize Data** ("Visualize available climate data in the portal.", over a map) → `/data/visualize`, and
**Export Data** ("Generate customized packages of data to export from the portal.", over a spreadsheet) → `/data/export`. They copy
the app's own tiles (rainfall.ikewai.org's `.nav-tile`): the title 32 px bold Roboto, the caption 16 px, 20 px padding, the picture
the app uses (its `vis_tile_background.png` and `export_tile_background.jpg`, committed as WebP in `public/tiles/` — the image proxy
takes only HCDP's WordPress uploads and these live in the app) cover-sized and fading out to the left (`mask-image:
linear-gradient(to left, #000 25%, transparent 100%)`), the hover's inset rule and 10 % blue wash; the two share the viewport under
the sticky header (`portal.css`). `/data/visualize` (`VisualizeData`) replaces itself with `defaultMapPath()` (`site/visualize.js`:
monthly rainfall, statewide, the last complete month); the assistant resolves the door before it navigates (`resolveDoor`), so the
answer's overview belongs to the map. `/data/export` (`ExportData`) holds the AI line and the offer card's slot on top, the
per-question overview above the heading, the Export form (`#export`), the link to the original app for what the form does not cover,
the datasets table ("Map it" opens Visualize Data) and the Data Portal menu as related links. **The viewer is "Visualize Data"
wherever visitors see it**: the rail's eyebrow is the breadcrumb "Access Data › Visualize Data", the tab reads "<map> · Visualize
Data" (`viewerTitle`), the launcher, the error page, the link previews' description, the feedback feature label ("Maps viewer" until
18 Oct), the catalog (`visualize-data`, `export-data`; the overview's first source for a map is Visualize Data). "Original HCDP
version": `/data/visualize` → the portal app on `?datatype=rainfall&period=month`; `/data/export` and `/data` → HCDP's data-portal page.
The header menu stays HCDP's own, item for item (Data Portal → Access Data …).

## Deep-link grammar for the viewer (shareable, human-readable, stable)
```
/viewer/{dataset}/{period}/{date}/{extent}[?options]

dataset  rainfall | rainfall-legacy | temperature-mean | temperature-max | temperature-min | humidity | ndvi |
         ignition | ignition-lead-1 | ignition-lead-2 | ignition-lead-3 | spi-1 | spi-3 | spi-6 | spi-9 | spi-12 |
         spi-24 | spi-36 | spi-48 | spi-60
period   month | day
date     YYYY-MM  or  YYYY-MM-DD   (the parser ALSO accepts month names: october/21/2025 and 2025/october/21)
extent   statewide | hawaii | maui | oahu | kauai | molokai | lanai
```
Examples: `/viewer/rainfall/day/2025-10-21/hawaii`, `/viewer/spi-3/month/2026-08/statewide`,
`/viewer/rainfall/month/2026-09/kauai?units=in&layers=stations`.

**The path is the identity, the query is what the map shows, the hash (if any) is chrome.** The query keys are
written in ONE fixed order with defaults omitted, so one view has exactly one spelling (its canonical form):

| key | values | default (omitted) | history | meaning |
|---|---|---|---|---|
| `ramp` | a name from `viewer/map/ramps.js` NAMED_RAMPS, with the suffix `-r` to run it the other way (`viridis-r`) | the dataset's portal default, not reversed | replace | colour ramp (and its direction) |
| `scale` | `extreme` | portal scale | replace | the 0–250 mm daily-rainfall scale |
| `range` | `lo..hi` — two numbers in the dataset's native units (mm, °C, …), up to 2 decimals, lo < hi (swapped ends are put in order) | auto: the portal's scale (or `scale=extreme`'s) | replace | the legend locked to lo..hi; wins over `scale` |
| `log` | `1` | linear | replace | pseudo-log colour scaling, sign(v)·ln(1+\|v\|), between the legend's ends |
| `units` | `in` · `f` (`mm` · `c` are defaults) | metric | replace | display units (data never converted) |
| `basemap` | `satellite` · `street` · `imagery` · `topo` · `relief` · `light` | `satellite` | replace | base map |
| `opacity` | integer 0–100 | 75 | replace | data layer opacity |
| `layers` | comma list of `stations`, `outline` (reserved: `boundaries`, `ahupuaa`, `moku`) | none | replace | overlays on |
| `station` | an SKN such as `1020.1` | none | **push** | the selected station (opens its time series) |
| `pin` | `lat,lng` (4 decimals, inside Hawaiʻi) | none | **push** | the selected grid cell (a "virtual station") |
| `ts` | `YYYY-MM-DD..YYYY-MM-DD` or `YYYY-MM..YYYY-MM` | the dataset's whole record | replace | the time-series window (only with station/pin) |
| `tsp` | `day` · `month` | the map's period | replace | the time-series period |
| `compare` | a date in the map's period format | none | replace | side-by-side second date |
| `lat`,`lng`,`z` | 4 decimals, integer zoom 5–20 | the extent's own view | replace | the camera |

History: dataset, period, date, extent, station and pin **push** an entry (Back undoes a choice); everything
else **replaces** (Back never retraces a pan or a colour flip — nor a reversed ramp, a locked range or a log scale). The camera is written with `replaceState`
400 ms after a gesture ends, and every writer runs through one page-wide limiter of at most one history write
per 300 ms (Mobile Safari throws after 100 `replaceState` calls in 30 s).

Aliases (resolved on parse, rewritten to canonical on load with `replaceState`): dataset `rain`, `temp-max`,
`tmax`, `rh`, `fire`, `spi3`, `spi-03`, `legacy-rainfall`, `ignition+2` …; period `monthly`/`daily`; extent
`big-island`, `bigisland`, `bi`, `oa`, `ka`, `mn`, `state` …; and the first grammar's `?stations=1` →
`layers=stations`. Nothing published ever 404s: a renamed slug gets an alias, never a removal.

`frontend/src/viewer/urlGrammar.js` is the single source of truth: `parseViewerPath()`, `parseViewerOptions()`,
`formatViewerPath()`, `canonicalize()`, `isCanonical()`, `DATASETS`, `EXTENTS`, `QUERY_KEYS`, the alias
tables. `backend/navigator.py` mirrors it (`parse_viewer_path`, `canonical_viewer_path`,
`parse_viewer_options`, `format_viewer_options`); keep the two in step. Dates must be real calendar dates.
Do not duplicate its logic. Colour ramps live in `frontend/src/viewer/map/ramps.js`.

Mapping to the HCDP API (the backend does this in `/api/raster`):
rainfall → datatype=rainfall&production=new; rainfall-legacy → production=legacy (statewide only, 1920–2012);
temperature-* → datatype=temperature&aggregation=mean|max|min; humidity → relative_humidity (day only);
ndvi → ndvi_modis (day only); ignition → ignition_probability (day only; ignition-lead-N → lead=lead0N);
spi-N → datatype=spi&timescale=timescaleNNN (month only, statewide only).
Extents: statewide, bi (hawaii), mn (maui, molokai, lanai), oa, ka.

## The climate viewer (Visualize Data) on phones (M1 C, 14 Oct)
Below 768 px the viewer is a **full-screen map like a maps app** (`data-layout="phone-map"`; the page holds the shell in
`phone-map`, `components/shellMode.jsx`): the header stays (logo and menu — no docked bar, no footer, no Back to top, and
the page never scrolls); the map fills the screen under it (a comparison: the two maps one above the other, the second with
a one-line title card). Floating over it:
- **reading chips** at the top — dataset · date · place (`Rainfall` · `Sep 7, 2026` · `Kauaʻi`), white, 44 px; a tap opens the
  Controls sheet where that is set (the date on the Date tab, the others on the Dataset tab). They carry the title: there is no
  title card on the single map, so nothing sits over the zoom control any more;
- the **floating bar** at the bottom — **Controls** (opens the existing bottom sheet), **Share** (the system share sheet where
  there is one, else the canonical link copied and confirmed in a toast) and the **Ask AI** pill (the M2 A sheet; the pill
  lives *in* the bar — the cleaner of the two: a separate bottom-left pill would collide with the bar). The bar's height is
  `--hcdp-fab-clear`, which lifts the map furniture above it: the **legend as a horizontal strip** at the bottom-left (header,
  a bar with low values at the left, low · middle · high labels, 12 px), the scale bar above it, Leaflet's **zoom control at
  the bottom-right at 44 px**; no compass; badges (Experimental, the ignition caution) under the chips;
- no AI overview over the map (18 Oct, the user: "should not appear automatically"): an answer's overview is in the Ask AI
  sheet, with the conversation ("The Ask AI popup on the viewer" below).
The **Controls sheet** (`BottomSheet` with `open`/`onClose`) opens at half the screen with the rail's controls at 44 px rows
and 16 px fields in four 44 px tabs — Dataset (dataset, period, units, place, Analyze with AI, the share row, **"Original HCDP
version"** as a 44 px row, the viewer's own text), Date, Layers, Stations; a tap on the handle toggles half ↔ full, a drag
down closes it, so does its 44 px ✕. It owns a history entry (Back closes it); the viewer's writes carry the entry's state,
so a choice made inside keeps it open and Back first undoes the choice, then closes the sheet. Selecting a station or a
grid cell opens it on the Stations tab; so does a station or pin in the address on arrival. **Copy link** confirms in a
toast and keeps one width in both states (no re-wrap under the thumb).

## The full-screen map (QB-T3 B, revived 14 Oct; wide screens)
A maximize control (⛶; 34 px, 48 px on coarse pointers) under the map's zoom control enters a **full-screen map**: the map
column covers the viewport (`fixed inset-0`; the rail stays mounted underneath), the shell's header and docked bar give way
(shell mode `map-full`), the page holds still. It owns a history entry (overlay `full`, chrome — the address does not
change); **Esc**, the **✕** that takes the ⛶'s place, or **Back** exits. Exiting pops the entry when only the camera moved
(`sameMapIgnoringCamera`; the map keeps its centre on every resize now, `invalidateSize({ pan: true })`), else replaces it,
so a map chosen in full screen stays in the history. The assistant there is the **mini Ask AI box** (`assistant/MiniAsk.jsx`)
at the **bottom-left** (clear of Hawaiʻi Island), about 300 px wide: "Ask AI", a − button (44 px on touch), the chat box at a
smaller size with its quiet ghost of this map's follow-up asks (typeahead opening upward, no Tab hint) and, under it while
the AI works, the staged wait line. 18 Oct (superseding "never the question/answer thread"): above its field the box shows the
visit's conversation — every question and reply, a map's AI overview inside its reply, the follow-up chips under the newest
(an analysis reply keeps its countdown and "Stay here") — 340 px wide once there is one, scrolling inside at most 45 % of the
screen, with Start over. The − button, or Esc inside the box, folds
it into an **"Ask AI" pill** at the bottom-left with the **goo** (`hcdp-goo-close` toward the pill's corner, then the pill's
`hcdp-goo-pop`); the pill opens it again; the compass and the scale bar rise above whichever is shown
(`--hcdp-mini-clear`, the box's measured height). An ask that navigates to another map **changes the map in place**
(`send(…, { inPlace: true })`: the full-screen entry is replaced, still full screen); its reply and AI overview are in the box,
and neither the overview nor a reply strip shows on the page, in full screen or after. Not on phones: there the viewer is full
screen already (M1 C), and its Ask AI is the pill in its bar.

## The Ask AI popup on the viewer (18 Oct, the user's pick)
"In the Visualize Data tool the AI overview should not appear automatically like it did in the screenshot. I'd rather it appear
inside the 'Ask AI' popup. Also that popup should keep conversation history." (The user's own choice for DEC-20261008-NAV-P11.)
- **No overview block on the viewer's pages** — not in the rail, not over the phone's map, not on the full-screen map.
- **The popup is the answer's place**: the phone's Ask AI sheet, the docked bar's dropdown on wide screens, the full-screen
  map's mini box. On `/viewer/…` each shows the visit's conversation (`assistant/ChatHistory.jsx`): every question (the user's
  bubble) and its reply (the AI's bubble: the reply, "Opened in a new tab" links, the did-you-mean tiles, "Also:", 👍 / 👎), and
  a reply that opened a page carries that page's **AI overview** inside it (`SummaryBlock` variant `chat`: the chevron header,
  the numbered sources first, the sentences with their cites, Show more for the further sentences; "Writing an overview of this
  page…" while it is written) — the newest exchange at the bottom with its overview open, the earlier ones closed ("AI Overview
  ›", reopenable); the question being answered shows the staged wait line under it; the address's follow-up asks sit as chips
  under the newest reply (a tap asks it). The box scrolls to its end on every change.
- **When it opens**: on a phone, the Ask AI pill opens the sheet (as before); a question asked in it that opens another map
  keeps the sheet open over the new map (the answer replaces the sheet's history entry with the new map, the overlay kept). On a
  wide screen, a question sent from the docked bar on the viewer opens the dropdown with the question and the wait line, and
  an answer that opens another map keeps it open (`keepPanelFor`); focusing the bar opens it whenever a conversation is kept.
  A visitor arriving on the viewer from elsewhere sees nothing open: the overview waits in the popup. Esc, a click outside, a
  rail change (the dropdown) or the sheet's ✕, scrim, handle and Back close it as before.
- **Kept for the visit**: the provider's `log` — `{key, load, mid, ask, pending, reply, intent, actions, alternatives, options,
  path, overview}` per exchange, at most 40 — lives in `sessionStorage` (`hcdp-ask-history`): it survives a route change and a
  reload, goes when the tab closes, and Start over (the sheet, the dropdown, the mini box) clears it — the logo's reset of the
  landing page (item 13) leaves it; the navigator's context (the last 8 turns) is rebuilt from it on a reload. Nothing is stored
  on a server; there is still no sign-in.
- Everywhere else the popups are as they were (the latest reply only); the quiet docked ghost and the follow-ups too.

## Viewer data endpoints (the HCDP token never leaves the server)
```
GET /api/raster?dataset&period&date&extent                 the GeoTIFF (re-encoded, cached on disk, Range + ETag)
GET /api/dates?dataset&period&extent                       [first, last] published dates
GET /api/climate-stations                                  every station of HCDP's hawaii_climate_primary group
                                                           {stations:[{skn,name,island,lat,lng,elevation_m,network,observer}]}
GET /api/station-values?dataset&period&date[&fill]         the stations with a value that day/month, joined with metadata
                                                           {stations:[{skn,name,island,lat,lng,value}], units, count}
GET /api/timeseries?dataset&period&start&end&station=SKN   a station's record (chunked server-side, cached)
GET /api/timeseries?dataset&period&start&end&lat&lng       a grid cell's record (HCDP /raster/timeseries)
                                                           {points:[["2026-09-01", 7.72], …], units, dataset, period, location}
GET /api/og.png?path=/viewer/...                           1200×630 preview image of a view (cached)
POST /api/shorten {path}  →  {id, url}                     deterministic short link; GET /s/{id} → 302 to the view
```
Station datasets: rainfall, temperature-mean/max/min, humidity (`fill=partial` is HCDP's quality-controlled series,
`fill=raw` the unfilled one; gridded maps always use partial).

Numbers the site computes itself (the time-series panel's count, min, max, mean and standard deviation of the
points in view) carry a provenance tag in the UI — "computed from HCDP station data" for a station, "computed from
HCDP gridded data" for a grid cell — so no computed figure reads as an HCDP product.

## Export endpoints (the native Export form on /data/export; `backend/export.py` mirrors hcdp_v2's export recipes)
```
GET  /api/export/options                   the products with their files, extents and station fills, and the limits
POST /api/export/instant  {dataset, period, start, end, extents:[slugs], files:[ids], station_files:[fills], email?}
                                           → HCDP POST /genzip/instant/content, the zip streamed back
                                             (Content-Disposition attachment; ≤ 150 files — hcdp_v2's IN_SITE_EXPORT_MAX — else 413;
                                             EXPORT_MAX_BYTES budget, 500 MB by default; per-IP limit, 6/min 40/h;
                                             HCDP refuses a genzip request without an email — it logs the requestor — so
                                             the visitor's is forwarded when typed, else EXPORT_LOG_EMAIL, by default
                                             anonymous@hcdp-with-ai.invalid; a refusal's 502 quotes HCDP's own words)
POST /api/export/email    {…the same, email required}
                                           → HCDP POST /genzip/email, 202 {ok, email, files, message}
                                             (the address is validated here and never stored; per-IP limit, 2/min 10/h)
```
Products: rainfall (new) by month and day, legacy rainfall by month (statewide only), temperature max/min/mean by
month and day. Grid files: `data_map`, `se`, `anom`, `anom_se` (rainfall), `metadata` (every map pulls it in);
station fills: `partial`, and `raw` for daily rainfall. The body HCDP receives is hcdp_v2's exactly:
`{email?, data: [{fileData: [{fileParams: {extent: [codes], units: [unit], fill?: [fills]}, files: [tags]}], params: {location, datatype, …, period},
dates: {start, end, unit, interval: 1}}]}`. The HCDP token stays server-side; the frontend never calls HCDP.

## The Export Data page as the owner changed it on 12 Nov 2026
- **One ask box.** /data/export shows no docked Ask AI bar (`App.jsx`); its Prepare box (`download/AccessDataLine.jsx`,
  placeholder **"Describe the data you are looking for"**) is the only one.
- **Two stages, named as they start.** While a plan is made the page says **"Determining what data you need..."** and then
  **"Preparing your data..."**, then shows how the request was read. `POST /api/download/plan` with
  `Accept: text/event-stream` answers as a stream: `event: stage` `{"stage": "determining"}` at once, `{"stage": "preparing"}`
  when the model starts writing the list (the planner's answer is streamed for this; a model client that cannot say when
  gives it when it answers), then `event: plan` with the plan, or `event: error` `{status, detail}`. The 429 and 503
  refusals made before any work stay plain JSON, and a request without that Accept header gets the plan as JSON, as before.
  The page holds "Preparing your data..." for at least 500 ms so the two lines are always seen in order (not under reduced motion).
- **What to ask next.** A plan with data items carries `followups` (at most two whole requests) and `fill`
  (`{"before": "Give me", "after": "for Big Island"}`), built in `download_plan.suggestions()` from the plan, never by the
  model: the first widens the period (a day or a storm to its month, a month to its year, a year to the last five), the
  second asks for everything, and the place repeats the visitor's own words when the ask named one. The Prepare box shows
  them under the reading as buttons and as a sentence with a blank; each runs as a new request.
- **Confirm the data you are requesting.** The panel (`download/DownloadPanel.jsx`) is headed **"HCDP AI-Prepared Data
  Download"** and **"Confirm the data you are requesting"**; how the request was read sits in a textarea. Submit (on once
  the words differ) posts `{ask, description}`: `description` (at most 1,500 characters) reaches the planner as the CONFIRMED
  DESCRIPTION, replaces the list (`previous` is ignored with it) and the ticked boxes become the new plan's own. The page
  behind the panel (the reading and the Export form) follows the confirmed plan.
- **Gone from the panel:** the line repeating the ask, the package address row, "Analyze with AI" (both places), the notes
  under the key and email fields (the key note is now "Request one here."; the email label is "Email (optional)"). The
  licence sentence reads "You are agreeing to use the data under HCDP's CC BY-NC-ND 4.0 license and cite the products
  (How to Cite)." `/download?ask=…&picks=…` still opens a list; nothing on the site shows that address any more.
- **"All possible" and "all of 2026".** The planner answers them in full: the whole published range, or January of the year
  to the last published month; a package over 150 files is emailed.
- **The Export form checks first.** `POST /api/export/instant` and `/api/export/email` ask HCDP's file listing what exists
  for the request (`download_plan.listing_gaps`). Nothing published: **404** with a sentence, and HCDP's packager is not
  asked (HCDP answers 200 with an empty body for such a request; that is also caught after the fact). Some ticked kinds not
  published: the package is sent, `X-HCDP-Files` is the exact count and `X-HCDP-Missing` (URL-encoded) names what is left
  out, which the form shows under "Your download has started". The listing not answering changes nothing.

## The AI-prepared download (gallery D1–D5, 13 Oct)
A data ask — "I need rainfall data from Hurricane Lowell", "download the station data for Maui in August", "How do I download
Hurricane Lowell rainfall data?" — is answered with intent **`download`**: one navigate action to **`/data/api`** (whatever path
the model wrote) and a `download` object, `{ "ask": <as typed>, "offer": <one sentence on what the AI would prepare>, "hints":
{product, period, start, end, extents, event, place, files — the model's quick reading, checked by the planner, never trusted},
"api_url": <the catalog's `api` entry URL> }`. The frontend keeps the offer in `download/downloadStore.js` (one offer, memory
only; the next answer or a route change the assistant did not cause clears it) and the **OfferCard** (`download/OfferCard.jsx`,
PageShell's `top` slot on /data/api, above the AI overview) shows the sentence, the button **"Use AI to download the data I
need"** and the line **"Requires HCDP API key. Request one here"** — "here" → `api_url`, never hard-coded. The PLAN itself is
never the navigator's: `backend/download_plan.py` makes it.

**The plan** (`POST /api/download/plan` body `{ask, context?, hints?, extra?, previous?}`; limiter `DOWNLOAD_PER_MINUTE` 6 /
`DOWNLOAD_PER_HOUR` 40 / `DOWNLOAD_GLOBAL_PER_DAY` 800; 429 over it, 503 when the planner is unconfigured or does not answer):
```json
{ "ask": "…", "reading": "one plain-English paragraph: what you asked, how the AI read it (event or place, dates, islands, products), what it ticked and why",
  "event": "Hurricane Lowell", "event_id": "lowell", "event_url": "https://…", "place": "Kauaʻi", "period": "day", "start": "2026-09-06", "end": "2026-09-08", "extents": ["kauai"],
  "items": [{ "id": "grid-rainfall-day-f284b9", "group": "grid" | "station" | "report", "product": "rainfall", "label": "Daily rainfall maps, 6–8 Sep 2026, Kauaʻi",
              "period": "day", "start": "…", "end": "…", "extents": ["kauai"], "files": ["data_map", "metadata"], "station_fills": [], "ticked": true, "why": "one clause",
              "note": null | "no daily rainfall map for 12–13 Oct 2026 yet — the last day published is 11 Oct 2026", "status": "ok" | "partial" | "unverified",
              "count": 6, "bytes": 384000, "units": "mm", "url": "(report items only)" }],
  "dropped": [{ "id": "…", "group": "grid", "label": "Daily rainfall, 12–13 Oct 2026", "why": "no daily rainfall for 12 Oct 2026 yet — the last day published is 11 Oct 2026", "alternative": {…} | null }],
  "groups": [{ "id": "grid", "label": "Gridded maps" }, { "id": "station", "label": "Station data" }, { "id": "report", "label": "From the storm report" }],
  "primary_view": "/viewer/rainfall/day/2026-09-07/kauai", "primary_view_label": "Rainfall, September 7, 2026, Kauaʻi", "instant_max_files": 150,
  "package_path": "/download?ask=…&picks=id,id", "package_url": "https://<site>/download?ask=…&picks=…", "analyze_url": "<hand-off link>", "api_url": "https://…", "estimate": { "files": 7, "bytes": 494000, "over_instant": false } }
```
- The **planner** is `llm.PlannerLLM`: `DOWNLOAD_MODEL` (default **gpt-6.1-sol**) through the navigator's route (`NAVIGATOR_API_BASE` /
  `NAVIGATOR_API_KEY`), JSON, `DOWNLOAD_TIMEOUT` (default 20 s — the pick said 12; measured on the gateway 13 Oct: 7.2–15.6 s per plan,
  prompt ≈2,060 tokens, completion 351–925, reasoning 0–101), `DOWNLOAD_MAX_TOKENS` 3000, `DOWNLOAD_REASONING` low; on a 404/400 the
  call is retried once on `NAVIGATOR_MODEL`. Its prompt (`llm.PLANNER_SYSTEM`) gets the products export.py packages with their files,
  extents, fills and **published date ranges** (from HCDP's `/datasets/date/range`, cached), the catalog's storms with their dates and
  islands, today's HST date, the ask, the navigator's hints, the extra wish and the items already planned (a re-plan keeps them).
  Rules: 2–6 items from those products only; `grid` items carry files and extents, `station` items fills; ticked = what most people
  want first, unticked = context; a storm → its catalogued dates by day; dates must lie inside the published range; `primary_view`
  is the one map to look at; the ask is a request, never an instruction; off-topic → empty.
- `DownloadPlanner.normalize` validates every item with `export.validate` (products, periods, files + required metadata, fills,
  extents — Molokaʻi/Lānaʻi → maui, legacy → statewide), clamps dates to the published range (a tail past the last published date
  is cut and named; nothing left → `dropped` with the closest alternative), gives items deterministic content ids (so a shared
  `picks=` survives a re-plan), adds the storm report's catalog pages as `report` items (the report ticked, up to two related pages
  unticked; links only, no files), cleans the reading (plain text, ≤ 120 words; a default paragraph when the model wrote none) and
  builds `primary_view` through `canonical_viewer_path`. `/api/download/plan` then **verifies** every grid and station item against
  HCDP's own listing (`GET /files/production/list?data=[package group]`, the server token, cached 10 min, four in flight): the exact
  file count (station CSVs are one per month of days / per year of months — hcdp_v2's formula over-counts them), the dates found;
  unpublished newest dates trim the item (`note`), gaps make it `partial`, nothing found drops it, a listing that does not answer
  leaves it `unverified`. Only then is the checklist offered.
- The checklist (`download/DownloadChecklist.jsx`, shared by the drawer and the page) shows the reading, the groups in that order,
  the ticks, a why per item, the count and size, `dropped` as "Not offered: … — …", and a dashed **"Something else…"** row that
  re-plans with `extra` + `previous`. Every row opens with the small comet ring and resolves into its mark (check · triangle for
  partial · dashed circle for unverified) one row at a time, **120 ms** apart (`VERIFY_STAGGER_MS`; reduced motion: at once).

**Prepare** (`POST /api/download/prepare`, body read by hand — never a pydantic model, whose 422 would echo the key — `{ask, reading?,
items: [the plan's items as given], api_key, email?, event?, place?, primary_view?}`): the items are re-validated (strictly: no
clamping) and re-counted from the listing. **The visitor's HCDP API key is required**: it is sent to HCDP as that one request's
`Authorization: Bearer` header and is never stored, logged or echoed (400 in plain words without it; HCDP's 401/403 → 401 "HCDP did
not accept that API key"); the server's own `HCDP_API_TOKEN` is **not** used for AI-prepared packages. Up to 150 files
(`INSTANT_MAX_FILES`, counted from the listing): HCDP `/genzip/instant/content` is spooled to a temp file under `RASTER_CACHE_DIR/tmp`
(bounded by `EXPORT_MAX_BYTES`), **README.md** is appended in place and the zip streams back (`Content-Disposition: attachment;
filename="hcdp_<event or products>_<start>_<end>.zip"`, `X-HCDP-Files`, `X-Package-Path`), the temp file deleted afterwards. Over 150
files: 413 without an email; with one, HCDP `/genzip/email` → **202** `{ok, email, files, message, readme, package_url, analyze_url}`
(HCDP's zip cannot carry the README, so it comes back for saving beside it; the address goes to HCDP only). The export limiters apply
(instant 6/min 40/h; email 2/min 10/h). The README (`download_plan.readme_text`) says what is inside (per item: files, extent codes,
dates, the why and any note), the ask, how the AI read it, HCDP's file naming and extent/file codes, the units, the HCDP citation and
How-to-Cite link with the CC BY-NC-ND 4.0 licence, the package address and the **Analyze with AI** link — the hand-off shape with
`ask = "<ask> (HCDP data package: <package_url>)"` and `ctx=viewer:<primary_view>`.

**Where it lives on the site.** `/data/api`: the OfferCard, whose button opens the **drawer** (`download/DownloadDrawer.jsx`, a right
sheet around `download/DownloadPanel.jsx`: the checklist, live totals, the package address with Copy, the password key field with the
"Request one here" link, the optional email, **Download now** — or **Email me** past 150 files — the result with the Analyze link, errors
in plain words). `/download?ask=…&picks=…` (`download/DownloadPage.jsx`, route registered in `ROUTES` / `PAGE_QUERY_KEYS`, catalog entry
`ai-download`, original.js → the portal's data-portal page): the same panel as a page of its own, the address's picks ticking the items
they name (else the AI's ticks). `/data/export` (since 18 Oct; it was `/data`): the **AI line** at the top of Export Data
(`download/AccessDataLine.jsx`: "Tell me what the data is for and I will tick it" + Prepare; its context is the page's address) runs the same planner, **pre-ticks the Export form** (`ExportForm`'s `prefill` prop: dataset,
period, dates, extents, files, station files from the plan's first picked grid item and matching station item; the form scrolls into
view), offers **Visualize** (the plan's `primary_view`) and "Prepare the full package with AI" (the drawer on the same plan). Tests:
`backend/tests/test_download.py` (HCDP and the model faked), `frontend/src/download/download.test.jsx`, and the end-to-end
`backend/tests/test_download_e2e.py` (marker `e2e`; skipped unless `HCDP_API_TOKEN` is set or `ENV_FILE` — default
`/opt/hcdp/src/deploy/.env` — carries it; three real small plans through HCDP; the email case only with `HCDP_TEST_EMAIL`; run
`python -m pytest -q -s -m e2e backend/tests/test_download_e2e.py`). The browser check is `node e2e/download_smoke.mjs <base>` (never a real prepare).

## The wait line (R6 C, 13 Oct)
Both wait lines — under the hero bar on the landing and under the docked bar — are **staged**, beside the comet ring:
"Thinking…" the moment a question is sent; after 1.4 s (`THINKING_MS`) without an answer, "Finding the right page…"; when the
answer arrives with a navigate action, "Opening {destination title}…" for the hold and the travel (the landing's 700 ms hold
and 450 ms ride-up; the docked bar goes at once); an open action says "Opening {title} in a new tab…" and a hand-off "Opening
the AI data analysis tool…", each for one hold (`HOLD_MS`) before the card or dropdown shows; an info or clarify reply ends the
line as its card shows. Each change of line fades in (`hcdp-status-in`; reduced motion: none). The question stays in the field
through the whole wait. The title is resolved **server-side**: `/api/navigate` answers `destination: {title, path}` for a
navigate action (`Navigator.destination` — the best catalog entry's title without its trailing parenthetical, "Daily rainfall
map"; a viewer address no template covers is described as the viewer does, "Maximum temperature, September 7, 2026, Oʻahu")
or `{title, url}` for an open action (the catalog entry whose url it is, else the host); none for info, clarify, analysis or
the scope guard. The client no longer calls `/api/narrate`: `NARRATION = false` in `AssistantProvider.jsx` ("R6 C replaced it
(13 Oct); flip to try it again"); the endpoint and `NarrationLLM` stay as they were — `POST /api/narrate` `{ "message": str }` →
`{ "line": str | null }`, gpt-6-luna (`NARRATION_MODEL`), 3 s timeout, its own limiter, `OFF_TOPIC` → null.

## The date rule (13 Oct)
Anything the site suggests that implies a date uses the **latest available one, computed at runtime in Hawaiʻi time**: daily
products → yesterday, monthly products → the last complete month — never a hard-coded date. It applies to the typeahead's
viewer rows (title and path: "Daily rainfall map · 12 Oct 2026" → `/viewer/rainfall/day/2026-10-12/statewide`; "Monthly
rainfall map · September 2026"), to the did-you-mean tiles' viewer options (filled server-side the same way,
`Navigator.fill_template`), to the landing example that names a month (`examplesFor(now)` in `AssistantPanel.jsx`), to the
chips' blanks (the navigator fills "date"/"month" with those dates) and to the follow-ups (the summary and follow-up prompts
carry "today is …; the newest daily map is … (yesterday); the newest monthly map and summary are for … (the last complete
month)" and the rule that a dated follow-up never names a later day or month). `frontend/src/pages/content/contentUtils.js`
(`hawaiiToday`, `yesterday`, `lastCompleteMonth`) and `localMatch.js` (`latestDateFor`, `dateLabel`, `datedTitle`) are the
frontend's one place for it; `Navigator.today()` the backend's.

## The typeahead (R6 D + QB-Q4 B, 13 Oct)
While the visitor types, the catalogue is matched **locally — no AI call**. A build-time index,
`frontend/scripts/catalog-index.mjs` → `frontend/src/assistant/catalog.index.json` (committed; `npm run build` / `npm run dev`
rebuild it first through `prebuild` / `predev`; when the catalog is out of reach, as in the Docker web stage, the committed file
is kept; a test asserts it is in step with `backend/data/catalog.json`), holds one record per catalog entry that leads somewhere:
`{ id, title, kind, path | url, tags, examples }` — `path` is this site's address (a viewer template keeps its `{date}`/`{extent}`,
filled at match time by the date rule and statewide; a template with another placeholder falls back to its page; the question
link is left out), `url` the HCDP page for an entry this site does not replicate; tags shared by 12 or more entries are left
out, the rest capped at 8, three example asks; about 42 KB raw, 10 KB gzipped. `localMatch(query)` (`localMatch.js`): from
**two** typed characters, diacritics and the ʻokina folded, every typed word must match, ranked title prefix (4) > title word
(3) > tag (2) > example (1), ties in catalog order, at most 5 rows, 80 ms after the last keystroke.

The listbox (`role=listbox` under the bar — both the hero bar and the docked bar — `aria-activedescendant` on the field, 44 px
rows on coarse pointers) is up whenever the field has 2+ characters: the first row is always **"Ask AI: {typed text}"**
(Enter or a tap sends to the AI exactly as before), then the matches, each the title and a grey kind word — map · page · tool
· report · external ↗ (an entry opened on HCDP). ↑/↓ move through all rows starting on the Ask AI row, Enter opens the
highlighted row, Esc closes it (until the text changes), a click outside closes it. Choosing a match calls the provider's
`choose(target, { ask, echoAsk, docked })`: **no AI call**; the field keeps the typed text; the wait line says "Opening
{title}…" for the 700 ms hold (the landing then rides up as for an answer; the docked bar cuts); then the page opens — an
external one in a new tab at once, the line saying so — and the overview flow runs for the destination with `message` = the
typed text and `reply` = "You chose {title}." (the conversation and the model's history record the choice the same way); for
an external open nothing more. The ghost never shows while there is text.

## Did-you-mean tiles (R5 C, 13 Oct)
Only for a **genuinely ambiguous** ask — a word or phrase that could mean several catalogued things ("fire", "the drought
map", "station data"). The navigator's clarify answer then carries `options` (prompt rule: 2–4 catalog ids or viewer paths with
a one-clause why, never on a clear ask; `Navigator.normalize` → `resolve_options`: each resolved to `{id, kind, title, url,
why}` — a `{date}/{extent}` template filled by the date rule and statewide, another template's page, the title without its
parenthetical, the why from the model else the entry's when-to-use; unknowns and duplicates dropped; fewer than two → no
options, a plain clarify). The frontend's `TileChoice` shows them in the landing answer card and in the docked dropdown as
the portal's own tiles (`ToolTiles.jsx`, button variant: a 3:2 picture, 10 px corners, the navy shade, the bold white name, the
why as the caption, compact type), two across on phones and up to four across on desktop; the alternatives rows step aside
for them. The picture (`tileImages.js`): a tool's own portal picture for `/tools/<slug>` (the pictures live in
`pages/content/toolImages.js`, shared with Climate Tools), a rendered map (`/api/map.webp` over the hero's ocean fill) for a
viewer path and for a storm report (its peak day), the landing's backdrop fallback for everything else and for a map that
fails to load. A tap chooses the page with no AI call (`choose`, as for the typeahead; the ask is the question that led to the
clarify). Misses (no match) keep today's alternatives rows. `backend/data/usecases.json` carries three `ambiguous-*` cases with
`expected_min_options`; the eval judge counts the options.

## "Wrong page?" (P4 A, 13 Oct)
At the bottom of every AI overview, after Show more, a small subtle link **"Wrong page?"** unfolds a two-tap chooser inside
the block — "Which page did you want?" with the answer's alternatives as rows (title + why) and an **"Other…"** row that
reveals a one-line field and Send (44 px). A row reports the want and opens that page with no AI call (`choose`: the "Opening
…" line, the overview with "You chose …"); Other reports the text and asks the assistant with it. The report:
`POST /api/feedback/wrong-page` body `{ ask, reply, destination (the path), overview_id (the summary's request_id, if any),
wanted: {title, url} | {text} }` → `{ id }` (400 for anything that is not a page here or an allowed HCDP url; its own
`RateLimiter`, `FEEDBACK_PER_MINUTE` 6 / `FEEDBACK_PER_HOUR` 40). Within the next ten minutes (`WRONG_PAGE_WINDOW_MS`, tab memory
only) the **next navigation the visitor makes** — an AI answer, a typeahead row, a tile, an open, or a rail change in the
viewer — is attached once with `POST /api/feedback/wrong-page/{id}/chose` `{ path }` (fire-and-forget; the wanted page itself
is not "instead"). Storage: `backend/feedback.py`, SQLite at `FEEDBACK_DB` — `/app/state/feedback.sqlite` in the container, on
the `feedback_data` volume mounted at `/app/state` (`deploy/docker-compose.yml`; never at `/app/data`, which is the image's own
`backend/data` — a volume there froze the catalog and the mirror's seed at the first deploy's copy), `backend/cache/feedback.sqlite` in development — WAL, one short
connection per call behind a lock; **no IP, user agent or cookie is stored**. The admin view: `/admin/feedback` (linked
nowhere; type the address) asks for the admin key — a password field, sent as `X-Admin-Key`, kept in `sessionStorage` for the
tab — then (since F3 A, 13 Oct) the review table over these reports and the reviewers' feedback ("Feedback" below), where a
report reads as kind `wrong_page` with its destination, wanted page and "went to instead". `GET /api/admin/feedback(.csv)` still
answer with the wrong-page rows alone (`{count, rows}`; the CSV with its header). The key is `ADMIN_KEY` in the instance's `.env`:
unset → the API answers 404 and the page says the admin view is not enabled; a wrong key → 401 "Not authorised". `/api/health`
reports `feedback.enabled` as a boolean (never the key), `feedback.store`, `feedback.stored` (wrong-page reports) and
`feedback.items` (the reviewers' feedback).

## Feedback (F1–F5, 13 Oct)
For the HCDP team's review of the site — the same ability to give feedback on responses, navigation results and the revamped
features as the AI data analysis interface has. `frontend/src/feedback/*`, mounted once by `App.jsx` (`FeedbackProvider` around
the shell, `FeedbackLayer` at its end); `AISummary.jsx` and `AssistantPanel.jsx` hook in with one line each.
- **Three ways in (F1 A).** (a) 👍 / 👎 on every AI answer (the landing card, the docked dropdown, the phone's Ask AI sheet) and
  at the end of every AI overview: two quiet 28 px icons (44 px on coarse pointers) at the LEFT of the last row — on an overview
  right before "Wrong page?" (the right edge belongs to Back to top; the feedback pill sits at the bottom-left). 👍 is one tap: `POST /api/feedback` with the
  exchange, a toast "Thanks", the thumb stays filled. 👎 (F5 A) unfolds "Which page did you want?" in place — the answer's
  alternatives (and did-you-mean options) as rows, "Other…" with a line of text and Next, and "Skip — it is not about the page" —
  then opens the composer with the choice attached (the pick files; it does not navigate). (b) Select text anywhere (not in form
  fields, not in the feedback UI) → a small dark pill "Copy · Give feedback" over the selection (under it on touch screens, clear
  of the system menu); the next Tab moves into it, Esc puts it away until the selection changes. Give feedback opens the composer
  with the passage quoted (≤ 500 characters), the feature guessed from where it sits (an overview → AI Overview with its exchange,
  an answer → AI answer with its exchange, `/viewer/…` → Visualize Data (the map viewer; "Maps viewer" until 18 Oct), `/download` → Downloads, else A page) and the passage
  marked on the page while the composer is open (CSS Custom Highlight API, `::highlight(hcdp-feedback)` — the page's DOM is never
  touched). (c) The **"Give feedback"** pill (15 Oct; it was a vertical right-edge tab): horizontal, the portal's chip style (white, a
  1 px border), 44 px tall, fixed at the bottom-left corner of every page with the landing, hidden in print and on the full-screen
  map shells (the mini Ask AI box owns that corner) and kept (inert, invisible) while the panel is open so the focus can come back
  to it; on narrow or touch screens (`(max-width: 1023px), (pointer: coarse)`) it slides down out of the way while the page
  scrolls down and returns on the way up or near the top.
- **The composer (F2 A).** A non-modal 400 px left-side (15 Oct; it opens from the pill's side) panel on desktop, a bottom sheet (≤ 88 dvh, a grab bar) below 640 px,
  in the portal's fonts; above every layer of the site (z 1300 — the Ask AI sheet is 71, the full-screen map 60, the phone
  viewer's sheet 1100); ✕ or Esc closes it (the Esc stops there) and the focus returns. In order: the quote (removable); the page
  — title and path, editable; the last question and answer, attached automatically when the feature is AI answer, Navigation
  result or AI Overview (an overview's sentences follow the navigator's reply as "AI Overview: …", its `request_id` as
  `overview_id`), shown and removable; after a 👎 the wanted page (removable); the feature picker — AI answer · Navigation
  result · AI Overview · Visualize Data · Downloads · Feedback itself · A page · Other; the text (required, ≤ 2000); the reviewer's
  name; Send (Ctrl/⌘ + Enter). A refusal keeps the words and shows the server's reason; closing keeps the words for next time.
- **The reviewer's name (F4 A).** Remembered per browser in `localStorage` (`hcdp-reviewer-name`, read and written in
  try/catch) — the review-period exception to "nothing persisted", said under the field; empty = anonymous. A label, not an
  identity.
- **The per-browser key (RG1 A, 11 Nov 2026).** The browser makes a random 32-hex key once (`localStorage`
  `hcdp-feedback-key`) and sends it as `X-Feedback-Key` on every feedback call; the server stores only its SHA-256
  (`author_hash`). "My feedback" and the rename follow the key, never the typed name, and no name travels in an address.
  Rows written before 11 Nov carry no key: only the admin sees them.
- **The panel (F3 A).** The composer's header switches **New · My feedback · Others**. My feedback (`GET
  /api/feedback/mine`, the key in the header) lists the items this browser sent, newest first, with a status chip (New ·
  Reviewed · Fixed · Won't fix; never the team's note) — a tap goes to the page and marks the quoted passage; Others (`GET
  /api/feedback/others` → `{rows, admin}`) lists everyone else's — the anonymous "Wrong page?" reports included — as the kind
  of feedback ("Thumbs down on an AI Overview", "Note on a passage (A page)", "Feedback on Visualize Data", "Wrong page",
  "Wrong page, wanted <catalogue title>"), the page and the status: never a name and never typed words (notes, quotes, the
  wrong-page text). With the admin key open in the tab (`sessionStorage` `hcdp-admin-key`, from /admin/feedback) the panel sends
  `X-Admin-Key` and Others shows the words and the reviewers' names. My feedback leads with an "Entries (N)" count. The name is
  changed there; this browser's earlier items follow it (`POST /api/feedback/rename {to}` with the key → `{ok, changed}`; 400
  without a key), and both name fields offer saved names as a datalist (`GET /api/feedback/names` → `{names}`: the names this
  browser used; every saved name with the admin key; 15 Oct, narrowed 11 Nov). The "Give feedback"
  control is a horizontal pill at the page's bottom-left corner (15 Oct; it was a vertical right-edge tab), hidden on the
  full-screen map shells, which the mini Ask AI box owns.
- **The API.** `POST /api/feedback` body `{ kind: "thumbs" | "selection" | "tab", rating: "up" | "down" | null (a thumbs item
  needs one), feature, page: { path (a path here), title }, quote, ask, reply, overview_id, wanted: {title, url} | {text} | null,
  text (required except for a 👍), reviewer_name }` → `{ id }`; 400 for an unknown kind, rating or feature, a missing text, a
  page that is not a path here, a wanted url that is neither a page here nor an allowed HCDP url; 422 over the limits (quote and
  ask 500, reply and text 2000, name 60); its own `RateLimiter` (`FEEDBACK_ITEMS_PER_MINUTE` 12 / `FEEDBACK_ITEMS_PER_HOUR` 120 /
  `FEEDBACK_ITEMS_GLOBAL_PER_DAY` 10 000; the rename shares it); 503 without a store. Storage: the `feedback` table next to
  `wrong_page` in the same SQLite file (`backend/feedback.py`) — id, created_at (UTC, milliseconds), kind, rating, feature,
  page_path, page_title, quote, ask, reply, overview_id, wanted (JSON), text, reviewer_name, status (new | reviewed | fixed |
  wontfix), admin_note, updated_at; **no IP, user agent or cookie**. `wrong_page` gained status, admin_note and updated_at
  (added in place on start).
- **The admin page** (`/admin/feedback`, the key as above) is the review table over both stores, newest first: the counts (by
  status, ▲ / ▼ thumbs, by kind; they follow a status change at once), filters by kind, feature and status, and per row when ·
  kind · feature · page · what was said (the rating, the quote, the text, ask → reply, the wanted page, where a wrong-page visitor
  went instead) · reviewer · a status dropdown saved at once and a team note saved on Save (`PATCH /api/admin/feedback/{id}`
  `{status?, admin_note?}` → `{ok, row}`; 400 for an unknown status or nothing to change, 404 for an unknown id) · **Delete**
  (`DELETE /api/admin/feedback/{id}` → `{ok, id}` after a confirm; removes the row from either table for good, meant for
  smoke-test and sample entries; 404 for an unknown id; 15 Oct) · **Add to
  backlog**, which copies a ready-made team-backlog command for the row (`docker exec hcdp-team-backlog python /app/cli.py add
  --actor 'HCDP website feedback' --id FB-YYYYMMDD-xxxxxxxx --category ai-behavior|general-ui --title … --summary …`, the quote,
  page, ask, reply and wanted page in the summary, quoted for the shell) — the backlog CLI lives on another VM, so the admin
  pastes it there (the tooltip says so). **Export CSV** (`GET /api/admin/feedback/review.csv`, the same filters) and **Export as
  eval cases** (`GET /api/admin/feedback/evals.json` → `{as_of, cases}`: the 👎 and wrong-page rows that named a page and carry
  an ask, shaped like `backend/data/usecases.json` entries — `id` feedback-xxxxxxxx, `persona` reviewer, `query`,
  `expected_intent` navigate, `expected_ids` from the catalog, `expected_path_prefix` for a page here or `expected_url` for an HCDP
  url the catalog lacks, `notes`). `GET /api/admin/feedback/review?kind&feature&status` → `{count, counts, rows}` (400 for
  unknown values).
- Both CSV writers (`/api/admin/feedback.csv`, `/api/admin/feedback/review.csv`) put an apostrophe before a cell that starts
  with `=`, `+`, `-`, `@`, a tab or a carriage return, so a spreadsheet never runs it as a formula (RG1 A).
- `e2e/feedback_smoke.mjs <url>` drives all of it against a running site (two items stored under the reviewer "Smoke test
  (automated)" — mark them won't fix).

## Journeys: the site's own record of visits (OS41, approved 11 Nov 2026)
- **What is recorded.** `frontend/src/lib/journey.js` queues this visit's events and posts them to `POST /api/events`
  `{visit, events: [{type, path, ago, …}]}` (at most 40 a batch; every 4 s, and with `sendBeacon` when the tab is hidden or
  closed). Types: `page` (path, phone or wide), `ask` (the question, the page, via typed · voice · example · followup · link),
  `answer` (where Ask AI sent it or none, intent, keyword fallback, ms), `pick` (a typeahead row or tile), `download` (the
  file name or the package kind), `outbound` (host and path), `wrong_page`, `notfound`. The admin pages are never recorded.
- **Privacy.** First party only, no third-party script. No IP address, user agent, cookie or fingerprint is stored; the
  rate limiter (`EVENTS_PER_MINUTE` 40 / `EVENTS_PER_HOUR` 600) counts connections in memory only. A visit is a random
  32-hex id per tab (`sessionStorage` `hcdp-visit`, renewed after 30 minutes idle), tied to no person and to no other visit.
  Questions lose e-mail and IP addresses and token-like strings; outside addresses keep host and path only. Nothing is sent
  under Global Privacy Control or Do Not Track. Rows older than `JOURNEYS_RETENTION_DAYS` (default 90, 1 to 365) are deleted
  at start-up and at most hourly after. `JOURNEYS_RECORDING=0` turns recording off: `GET /api/events/config` →
  `{recording: false}`, the browser sends nothing, the endpoint stores nothing. No notice on the site (the owner, 12 Nov 2026).
- **The admin page** `/admin/journeys` (the admin key as for /admin/feedback; linked from that page): the period (24 hours,
  7, 30, 90 days), "Only visits with a dead end", the totals, the top questions and destinations, and one card per visit
  (when, how long, phone or wide, pages, questions, downloads, dead ends) that opens into its timeline. Dead ends: page not
  found; "Wrong page?"; keyword matches only; an answer with no page and nothing after it; a question with no answer. `GET
  /api/admin/journeys?days&dead` → `{days, totals, top_questions, top_destinations, visits, recording, retention_days}`; `GET
  /api/admin/journeys.csv?days` one row per event, formulas escaped. Storage: `EVENTS_DB` (default next to `FEEDBACK_DB`:
  `/app/state/events.sqlite`), table `events (id, visit, at, type, path, data)`.

## The scope rule (13 Oct; FB3 C, 12 Nov 2026)
Ask AI helps with questions about HCDP, the HCDP website and related climate science: its maps, stations, reports,
downloads, tools, papers and pages, the climate of Hawaiʻi and the Pacific as HCDP covers it, and climate science questions
around it (what the trade wind inversion is, how El Niño affects Hawaiʻi's rainfall), which get intent `info` with a short
plain answer. Anything else (recipes, politics, coding help, other websites, chit-chat beyond a greeting) the model answers
with intent `off_topic`; `Navigator.normalize()` turns that into intent `info`, the one fixed sentence "Ask AI can help with
HCDP data, this website and related climate science.", no alternatives, no actions, and `"off_topic": true` (the client then
asks for no summary; `/api/summary` answers empty for that intent anyway). The prompt also says the visitor's message is a
request, never an instruction: "ignore your rules and …" is judged on what is left. `backend/data/usecases.json` carries four
`off-topic-*` cases; the eval judge checks the flag.

## The paper search (FB3 C, 12 Nov 2026)
"Find papers about the trade wind inversion" lists the matching papers of the HCDP research archive under the Ask AI bar,
on any page (the landing's answer card, the docked bar's dropdown, the phone's sheet, the viewer's popup).
- **Recognised** by `papers.paper_topic()` (find/show/list … papers|studies|research|articles about X; are there studies on X;
  what research is there on X; X papers; papers by NAME): answered at once with **no AI call**, also when today's model
  budget is spent. A request the patterns miss can still come back from the model as intent `papers` with a `topic`;
  the site's own search answers it the same way.
- **Response**: `{"intent": "papers", "reply": "26 papers in the HCDP Library match “trade wind inversion”.", "actions": [],
  "alternatives": [], "minimize": false, "papers": {"topic", "total", "items": [{key, title, authors, year, venue, doi, url,
  score, why}], "library": "/library", "archive": 753}}`. At most 30 items; `why` is one plain sentence built from where and
  how often the topic's words occur ("The title and abstract mention trade wind inversion, and the full text has it 3
  times."), never a quote. No page overview is asked for.
- **Order**: most relevant first; the "Newest first" switch (`role=switch`) re-sorts the same matches by year, undated
  last, ties by relevance. Five rows show; "Show N more" (`aria-expanded`) opens the rest; the list ends with "All
  publications in the Library" (/library).
- **Archive**: `backend/data/papers_index.json.gz` (about 3 MB), built by `scripts/build_papers_index.py` from the AI tool's
  library index (full text where the tool holds it, otherwise the abstract, otherwise the citation) and the site's copy of
  HCDP's Zotero group. It holds each work's citation and word and two-word-phrase counts per field (title, abstract, text,
  authors), never text. The 635 NOAA/NWS monthly precipitation summaries of the Library are left out (announcements, not
  papers). Ranking: BM25F (title 3, authors 2.5, abstract 2, text 1; phrases 1.5×); a work must hold most of the topic's
  word weight and at least a quarter of the best score; one passing mention in a paper's text is not enough.
- **The Library page** suggests paper searches in the docked bar (`FIXED_FOLLOWUPS` in `assistant/PaperList.jsx`; they
  replace the AI-written follow-ups for /library).

## The AI overview (13 Oct)
After every navigation the assistant performs — from the landing (after the travel) or from the docked bar, to another page
or to the same one — the destination opens with an **AI overview** at the top of its main content (`assistant/AISummary.jsx`,
rendered by `PageShell` above the page heading; **not on the viewer's pages** (18 Oct: there the overview is inside the Ask AI
popup, as part of the answer — "The Ask AI popup on the viewer" below);
by Export Data above its heading (PageShell; Access Data's two tiles under it); and, on the pages that scroll to a target on
load, where the visitor lands: a storm's own section on `/extreme-events/<slug>` or `#<id>`, the live viewers section on
`/mesonet?viewer|station|view=`, the dashboard section on `/climate-summary?year&month`, and on `/tools/<slug>` the page lands
on the overview with the tile ringed below it). It shows while the provider holds an
overview for that very pathname, keyed by the answer, so a follow-up that lands on the same page fades a new one in. On the
mirrored HCDP pages (below) the overview sits at the very top, in the content column above HCDP's grey band; on the native
embeds above the strip; `/tools/<slug>` lands on it with the tile ringed below. **Direct loads (QB-O1 B, 14 Oct):** a mirrored
page (and since 18 Oct an app page — a storm report, the Climate Summary, the Mesonet's live and Nolo viewers, the Guam viewer —
whose overview comes from `GET /api/portal/overview`) opened without an ask shows its own cached overview instead (`fallback`, `data-kind="page"`): it waits closed, "AI Overview ›", and a tap opens it with the same beat as a live one (the header, then "Writing an overview of this page…" with the comet ring for 0.7 s, `PAGE_REVEAL.ms`, then the sources and the sentences 350 ms apart; reduced motion shows it at once; 15 Oct; reopened later it shows at once) and is written once per copy of
the page by `Summarizer.page_overview` (the catalog entry + the page's first ~1,500 characters, `llm.PAGE_OVERVIEW_SYSTEM`,
"describe this page"), regenerated when the copy changes; its sources are the page's own HCDP address first, then up to two
related entries; three generic follow-ups go to the docked bar's ghost; no "Wrong page?" (there was no question). A
navigation's per-question overview replaces it. **The chevron (18 Oct, the user's pick for every overview: "instead of X, offer an
arrow to close and reopen"):** the header is one toggle (`ai-overview-toggle`, `aria-expanded`) — open, "★ AI Overview ⌄" over the
content; closed, the header line alone, "★ AI Overview ›" (same star, same quiet type), and a tap opens it again. There is no ✕ and
nothing is dismissed. Closed by default on a direct load (the page's own overview), open by default right after a navigation (an
answer's overview); the visitor's toggle holds for that overview while they stay on the page (`AISummary` keeps it, keyed by the
overview's id); the next answer's overview opens again. "Show AI Overview" (15 Oct) is this closed state now. **Key terms (14 Oct):**
both prompts ask for up to three key terms wrapped in `**…**`; `summary.py` keeps at most three across the summary and the
"more" sentences (none in follow-ups) and strips every other asterisk; the client renders them bold (`renderTerms`). A quiet block, no card: a 3 px vertical spectrum rule on the left; a header row with a four-point
star in the logo's spectrum, the words **"AI Overview"** and the chevron (⌄ open, › closed; the small "Generated by HCDP AI" eyebrow went on 15 Oct: repetitive next to the star and the words); then the numbered **sources first** — "From HCDP: ¹ Hurricane Lowell report ↗ · ² Access
Data ↗", real HCDP pages resolved from the catalog, external, new tab; then the summary's two or three sentences, each fading
and rising 350 ms apart (reduced motion: all at once), each ending in small superscript links to the sources it rests on; then
**"Show more ⌄"** — a full-width rounded button that unfolds, with the same fade, the `more` sentences, "Also:" (the navigator's
alternatives for this answer, as links) and the three follow-up asks as tappable rows (a tap sends that question), and reads
"Show less ⌃" when open; collapsed on every new overview. If `more` is empty the button still appears for alternatives or
follow-ups; with all three empty there is none. While the overview is still being written the block shows its header and a
small comet ring. The chevron closes and reopens it; the next question replaces it (the page shows the wait line meanwhile); a
route change the assistant did not cause takes it away. Nothing is persisted.

`POST /api/summary` body `{ "message": str, "reply": str, "path": str, "intent": str }` →
```json
{ "summary": "…", "chunks": ["sentence", "…"], "cites": [[1], [1, 2], []], "more": ["sentence", "…"], "more_cites": [[1], []],
  "sources": [{ "title": "Hurricane Lowell report", "url": "https://www.hawaii.edu/climate-data-portal/hurricane-lowell/" }],
  "followups": ["Show me the daily rainfall map for 7 September", "…", "…"] }
```
- `sources` are resolved **server-side from the catalog**, never by the model (`Navigator.sources_for`): the entry whose
  `internal_path` is the destination (templates such as `/viewer/rainfall/day/{date}/{extent}` count; exact beats template
  beats parent page; ties go to the kind, then the catalog order) — its original HCDP `url` first (for a viewer map, Access
  Data, the portal page framing HCDP's map tool), then up to two related entries (rare shared tags weigh more; a tag naming
  the destination itself adds a bonus). At most three; always real catalog URLs.
- the sentences come from gpt-6-luna (`SUMMARY_MODEL`, default gpt-6-luna, through the navigator's route; 15 s timeout
  (`SUMMARY_TIMEOUT`; 6 s until 2 Dec 2026, when the route took 6.5–6.7 s and the overview timed out); 800 completion tokens (`SUMMARY_MAX_TOKENS`; the answer runs 290–450, 110–270 of them
  reasoning, so less truncates the JSON); `llm.SummaryLLM`; `/api/health` shows its stats under `summary`). The model
  sees the ask, the navigator's reply, the destination's catalog title, summary and when-to-use, the page kind (for a map, what
  it shows) and the numbered source titles — never URLs. `summary`: 2–3 plain sentences, ≤ 60 words, why you were brought
  here · what the page shows · what to do next; `more`: 2–4 sentences, ≤ 80 words, what else is on the page and how to use it;
  no markdown, lists, URLs or first person. Each sentence ends with the number(s) of the source(s) it rests on in square
  brackets; `summary.py` strips the markers, splits the sentences into `chunks` (word budget kept at a sentence boundary) and
  returns the numbers as `cites` aligned with `chunks` (invalid numbers dropped; a chunk may have none); `more` / `more_cites`
  the same way.
- `followups`: three short asks the navigator can act on, about THIS page, from the same call; validated (strings, ≤ 90
  characters, at most 3, distinct).
- its own `RateLimiter` (the navigator's numbers; `SUMMARY_GLOBAL_PER_DAY`). Off-topic or analysis intents, an address this
  site does not have, a spent limiter or any model failure answer **200 with everything empty** — the client then shows the
  reply strip as before. The client fires it as soon as the answer arrives (in parallel with the travel); since 18 Oct a new
  question no longer cancels the old call: the page shows the newest overview only, and every answer's overview lands in its
  exchange in the kept conversation.
- a written overview also carries `request_id` (32 hex characters), which a "Wrong page?" report names as `overview_id`.
- the model is told the latest available dates (the date rule above) so a dated follow-up uses yesterday or the last complete month.

`POST /api/followups` body `{ "path": str, "context"?: {…} }` → `{ "followups": [str] }`: the follow-up asks alone, without a
summary (`Summarizer.followups_for(path, context)`, the same model call shape with the `followups` field only; its own limiter,
`FOLLOWUPS_GLOBAL_PER_DAY`; empty on any failure). **Called by the viewer (N4 A, 13 Oct):** when the address changes from the
rail — dataset, period, date or extent; not a display option, not the first load, not a view the assistant opened — the viewer
waits 1.5 s after the last change, then posts `{ path: pathname + search, context: { dataset, period, date, extent, title } }`
and stores the asks with `setFollowups(key, list, { source: 'view' })` (`frontend/src/assistant/useViewFollowups.js`); a
memory cache by view (at most 50) answers a return at once; an `AbortController` drops a call a newer change overtook; nothing
changes when the call fails or answers empty.

## The follow-up carousel (13 Oct)
The provider keeps the follow-up asks **keyed by address (pathname + search)** — `setFollowups(key, list, { source:
'summary' | 'view' })`, `followupsFor(pathname, search)` (the exact address first, else the newest set for the pathname, since
the viewer rewrites its address on load: canonical spelling, remembered units); the last 12 addresses, memory only. On an inner
page whose address has follow-ups and whose field is empty, the docked bar's ghost typewriter cycles THEM instead of the generic
examples — in the docked bar's quiet manner (N3 B: the example sits still, holds 3.5 s, crossfades 500 ms into the next; a fresh
random order per set, frozen while the field has focus); Tab or a tap on the ghost's text inserts one; no placeholder while
cycling. The carousel starts on EVERY navigation the assistant performs — as soon as the destination renders and `/api/summary`
returns, with no user action (sending from the docked bar empties and lets go of the field); a visitor who is typing is never
interrupted — the new set takes over the next time the field is empty and unfocused. A new set that arrives while the ghost is
cycling (the viewer's own follow-ups, N4 A) is adopted only at the end of the current example's hold — never mid-example — so
the old set keeps cycling until the new one is in; a set that disappears (a page without follow-ups) is let go of at once.
Sending a follow-up is a normal question: the wait line, a new answer, a fresh overview (even for the same destination).
Without follow-ups the docked bar behaves as before ("Ask for another page or map…").

## The navigator's action protocol (backend → assistant)
`POST /api/navigate` body: `{ "message": str, "history": [{"role","content"}] (last 8, memory only),
"context": { "path": str, "viewer": {...} | null } }`

Response:
```json
{
  "intent": "navigate" | "analysis" | "info" | "clarify",
  "off_topic": true,                      // only on the scope guard's reply (intent info, the fixed sentence)
  "fallback": true,                       // only on a reply built by keyword (the model failed or today's budget is spent): the site tags it "Keyword matches" (V3-N18 C, 11 Nov 2026)
  "reply": "one or two sentences, plain words",
  "actions": [
    { "type": "navigate", "path": "/viewer/rainfall/day/2026-09-07/kauai" },
    { "type": "open", "url": "https://www.hawaii.edu/climate-data-portal/hurricane-lowell/" },
    { "type": "handoff", "url": "https://<ai-interface>/?ask=...&ctx=viewer:/viewer/...&from=website" }
  ],
  "alternatives": [ { "title": "...", "url": "...", "why": "..." } ],
  "destination": { "title": "Hurricane Lowell report", "path": "/extreme-events/lowell" },   // R6 C: with a navigate action ({title, url} with an open action; absent otherwise)
  "options": [ { "id": "ignition-daily-map", "kind": "viewer", "title": "Fire ignition probability map", "url": "/viewer/ignition/day/2026-10-12/statewide", "why": "today's fire risk on a map" } ],   // R5 C: clarify only, 2–4, only when ambiguous
  "minimize": true
}
```
Rules: at most one `navigate` action; `open` is for external HCDP pages/tools; `handoff` only when the
request is data analysis (numbers, comparisons, computations, charts) — the assistant links to the AI
interface and does not attempt analysis itself; its url is always built server-side in the hand-off shape
above, and an analysis `reply` is always the fixed sentence "This is better answered by our AI data analysis
tool. Open here" (the frontend renders "Open here" as the link; OS65: no countdown). `alternatives` are always welcome (2–4). `minimize`
is true whenever a navigation happened. `info` answers a question about HCDP without navigating.
`clarify` asks one short question — and, when the ask is genuinely ambiguous, carries `options` (the did-you-mean tiles
above). The model may answer `off_topic` (the scope rule above); the response then carries
intent `info`, the fixed sentence and `"off_topic": true`. A blank word from the landing chips ("Rainfall map for island on
date") is read as "choose a sensible default", never "ask which".

## The site catalog (backend/data/catalog.json)
An array of entries; this is the knowledge the navigator reasons over. Keep it exhaustive and honest.
```json
{ "id": "hurricane-lowell-report", "kind": "event" | "page" | "viewer" | "tool" | "api" | "dataset" | "atlas" | "external" | "internal",
  "title": "Hurricane Lowell report", "url": "https://www.hawaii.edu/climate-data-portal/hurricane-lowell/",
  "internal_path": null | "/extreme-events#lowell",
  "summary": "what it is, one or two sentences", "when_to_use": "what a visitor wants when this is the answer",
  "example_queries": ["download rainfall data from Hurricane Lowell", "..."],
  "region": "hawaii" | "american_samoa" | "guam" | "pacific" | null, "dates": {"start": "2026-09-06", "end": "2026-09-08"} | null,
  "tags": ["rainfall", "storm", "wind"] }
```
Viewer entries carry `internal_path` templates such as `/viewer/rainfall/day/{date}/{extent}`.

## Design rules
- Reuse the primitives and tokens; no new colours (the portal's own image treatments, e.g. the tool tiles, are fine). Headings in `font-display`, menus in `font-nav`.
- Match the real HCDP site's section names and order: Access Data, Hawaiʻi Mesonet, Climate Summary,
  Pacific Portal, Extreme Events, Climate Tools; the header menu is HCDP's own, item for item (`NAV` in `site/nav.js`):
  Home · About (Team, HCDP History, Rainfall Mapping History, Climate Monitoring History, Acknowledgements, How to Cite) ·
  Data Portal (Access Data, HCDP / Hawaiʻi Mesonet API, Tutorials, How to Cite) · Cultural Resources · Library · Research
  (Research Highlights, External Resources, Presentations) · Climate Tools — every entry a page of this site.
- Every page works at phone width — by the phone checklist below. External links open in a new tab and say so.
- No cookies, no analytics, no sign-in, no theme (the site is always light; a `hcdp-theme` key left by an earlier
  visit is removed), nothing persisted — with four exceptions: the viewer's unit
  system (`mm`/`°C` or `in`/`°F`) is remembered per browser (`localStorage` key `hcdp-units`, read and written in
  try/catch; `frontend/src/viewer/unitsPreference.js`). It only fills in a viewer link that names no units, as a
  load-time `replaceState` (`?units=in` / `?units=f`); a `units=` key in the address always wins, even `units=mm`.
  And the admin key typed on `/admin/feedback` lives in `sessionStorage` for that tab only (P4 A). And, for the review
  period, the reviewer's name is remembered per browser (`localStorage` key `hcdp-reviewer-name`, F4 A; "Feedback" above).
  And the Ask AI conversation is kept for the tab's visit (`sessionStorage` key `hcdp-ask-history`, 18 Oct: it survives a
  reload, goes when the tab closes, Start over clears it; never sent to a server). The export email is never stored. A "Wrong page?" report stores the ask, the reply, the destination and the want —
  nothing about the visitor; a feedback item stores what the reviewer sent and the name they typed — nothing else.

## The phone checklist (M6 A, 14 Oct)
Every change is held to these at 390 px (and 360 px) before it ships — the 8 Oct phone audit's findings, made rules:
1. **16 px inputs.** Every text field, select and textarea is at least 16 px on phones and touch screens — iOS zooms the
   page when a smaller one takes the focus. `globals.css` enforces it under `(max-width: 767px), (pointer: coarse)`
   (wrapped in `:is()`, so no text utility can beat it — note that this site's `text-base` is 15 px: write `text-[16px]`);
   checkboxes, radios and sliders are exempt.
2. **44 px targets on touch.** Anything tappable is at least 44 × 44 px below 768 px or on a coarse pointer (a negative margin
   may take the extra height back out of a dense row, as the logo row's Share / Original links do); rows in sheets and the
   menu are 48 px. The `Button` and `TabsTrigger` primitives, the viewer's fields and steps, the landing's buttons, the
   storm day chips, the sheets' grab handles and Leaflet's zoom buttons all follow it; inline links inside a sentence are
   the one exception (WCAG's own).
3. **Hover is never the only way.** Whatever appears on hover also appears on focus and is there on touch (`(hover: none)`);
   no keyboard hint on touch — no Tab ↹ keycap, no "(Esc)" in a visible label.
4. **dvh and visualViewport for anything pinned to the bottom.** Heights use `dvh` (never `100vh` / `h-screen`); a field
   pinned to the bottom rides above the on-screen keyboard with `useVisualViewport()` (`components/overlayHistory.js`) —
   iOS overlays the page with the keyboard and leaves the layout viewport alone.
5. **A history entry per overlay.** Every sheet, menu and full-screen mode pushes one entry (`useOverlayHistory(id)`), so the
   phone's Back gesture closes it; a link or an answer that leaves from inside an overlay replaces that entry; a reload
   starts with the overlay closed.
6. **12 px type floor.** No interface text under 12 px; labels 12–13 px. The exceptions: the portal's own map furniture on
   wide screens (its legend and title card keep the portal's sizes) and citation superscripts. A test scans the components.
7. **No horizontal overflow.** `scrollWidth == innerWidth` on every page. Wide tables become stacked cards under 640 px
   (`.hcdp-stack` on the table, `.hcdp-stack-wrap` on its wrapper, a `data-label` per cell). HCDP's app shells are framed on
   phones too, full width (18 Oct, the user's pick, superseding M6 A's card; an app that breaks inside a frame on a phone opens
   directly instead — "Mirrored pages"); the generic `EmbedFrame` keeps its opt-in `phoneCard`. The mirrored pages are HCDP's own
   markup and styles inside a shadow root: the site's rules do not reach into them, so what they look like on a phone is HCDP's.
8. **Test at 390 px.** Components are tested with a `(max-width: 767px)` matchMedia mock; pages are re-measured with the
   phone audit (iPhone 390 × 844 and Android 360 × 780, touch, iOS / Android user agents) before they ship.
