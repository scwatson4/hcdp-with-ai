// The one builder of links into the HCDP AI interface (the data-analysis tool).
// The contract, shared with the AI interface:
//   ${AI_INTERFACE}/?ask=<question>&ctx=viewer:<canonical viewer path>&view=<the viewer's options>&from=website
// `ask`  — the question text, URL-encoded, at most 500 characters; omitted when empty.
// `ctx`  — present only when the visitor was on a viewer page: `viewer:` plus the
//          canonical website viewer path (no origin, no query), e.g.
//          ctx=viewer:/viewer/rainfall/day/2026-09-07/kauai
// `view` — FB4 (12 Nov 2026), only with `ctx` and only from "Open in AI Data Analysis Tool": the viewer's own
//          options, as its canonical query spells them (ramp, scale, range, log, units, basemap, opacity, layers,
//          station, pin, ts, tsp, compare, lat, lng, z), URL-encoded. The tool reads what it can show and lists the
//          rest as not carried. An older tool ignores the key.
// `from` — always `website`.
// backend/navigator.py (`Navigator.handoff_url`) emits the same shape for the ask and ctx; keep the two in step.
//
// FB4: the tool's address is a setting (AI_INTERFACE_URL on the server). The server writes it into every page it serves
// (index.html included, 4 Dec 2026) as <meta name="hcdp-ai-interface">; a build-time VITE_AI_INTERFACE_URL and then the
// live tool's address are the fallbacks, for a page the server did not write (the Vite dev server, the tests).
// DEFAULT_AI_INTERFACE is also the key toToolAddress() replaces in catalogue links (the typeahead's row for the tool).
export const DEFAULT_AI_INTERFACE = 'https://hcdp-ai-interface.cis251375.projects.jetstream-cloud.org'

/** The tool's address: the page's meta tag (the server's setting), else the build's, else the live tool. */
export function readAiInterface(doc = typeof document !== 'undefined' ? document : null, built = import.meta.env.VITE_AI_INTERFACE_URL) {
  const ok = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && Boolean(x.host) } catch { return false } }
  const meta = doc?.querySelector?.('meta[name="hcdp-ai-interface"]')?.getAttribute('content') || ''
  const pick = [meta, built, DEFAULT_AI_INTERFACE].find((u) => u && ok(u))
  return String(pick).replace(/\/+$/, '')
}

export const AI_INTERFACE = readAiInterface()

export const ASK_MAX = 500
export const VIEW_MAX = 600

/** A catalogue link with the live tool's address swapped for the setting's (the typeahead's index is built from
 *  backend/data/catalog.json, which names the live tool): same path and query; any other link is returned as it is. */
export function toToolAddress(url) {
  if (typeof url !== 'string' || AI_INTERFACE === DEFAULT_AI_INTERFACE) return url
  if (url === DEFAULT_AI_INTERFACE) return AI_INTERFACE
  for (const sep of ['/', '?', '#']) if (url.startsWith(DEFAULT_AI_INTERFACE + sep)) return AI_INTERFACE + url.slice(DEFAULT_AI_INTERFACE.length)
  return url
}

/** The hostname of the AI interface (for "did the visitor come from there?"). */
export function aiInterfaceHost() {
  try { return new URL(AI_INTERFACE).host } catch { return '' }
}

/**
 * Build a hand-off link. `question` is optional; `viewerPath` is a website viewer
 * address (path, or path + query). The path becomes `ctx`; the query is dropped unless
 * `carryView` is set (FB4's "Open in AI Data Analysis Tool"), when it rides as `view`.
 */
export function handoffUrl({ question = '', viewerPath = null, carryView = false } = {}) {
  const parts = []
  const ask = String(question || '').trim().slice(0, ASK_MAX)
  if (ask) parts.push(`ask=${encodeURIComponent(ask)}`)
  const raw = typeof viewerPath === 'string' ? viewerPath.split('#')[0] : ''
  const [path, query = ''] = raw.split('?')
  if (path.startsWith('/viewer/')) {
    parts.push(`ctx=${encodeURIComponent(`viewer:${path}`)}`)
    if (carryView && query && query.length <= VIEW_MAX) parts.push(`view=${encodeURIComponent(query)}`)
  }
  parts.push('from=website')
  return `${AI_INTERFACE}/?${parts.join('&')}`
}
