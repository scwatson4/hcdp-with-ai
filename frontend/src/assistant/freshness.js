import { useEffect, useState } from 'react'

// OS6 / D2 A, the website's part (11 Nov 2026): under an answer that opens the Mesonet's live data, one quiet line once
// the newest statewide reading is 2 hours old: "Mesonet readings are current to Fri 6 Nov 2026, 12:40 pm HST; the
// statewide feed has sent nothing since." Nothing shows while the feed is current or when the check fails.
// GET /api/freshness is asked once per five minutes per tab.
const TTL_MS = 5 * 60 * 1000
let cached = null   // { at, body }
let inflight = null

export const isRecentDataPath = (path) => typeof path === 'string' && /^\/mesonet(?:[/?#]|$)/.test(path)

export function readingTime(iso) {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Pacific/Honolulu' }).replace(',', '')
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Pacific/Honolulu' }).toLowerCase()
  return `${day}, ${time} HST`
}

/** The line's text for /api/freshness's mesonet object, or null when there is nothing to say. */
export function freshnessLine(m) {
  if (!m || m.stale !== true) return null
  if (!m.newest) return 'The statewide Mesonet feed has sent no readings for at least seven days.'
  return `Mesonet readings are current to ${readingTime(m.newest)}; the statewide feed has sent nothing since.`
}

export function forgetFreshness() { cached = null; inflight = null }

async function load() {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.body
  if (!inflight) {
    inflight = fetch('/api/freshness', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((body) => { cached = { at: Date.now(), body }; inflight = null; return body })
  }
  return inflight
}

/** The line for an answer that opened `path`, or null. */
export function useFreshnessLine(path, enabled = true) {
  const want = enabled && isRecentDataPath(path)
  const [line, setLine] = useState(null)
  useEffect(() => {
    if (!want) { setLine(null); return undefined }
    let live = true
    load().then((body) => { if (live) setLine(freshnessLine(body?.mesonet)) })
    return () => { live = false }
  }, [want])
  return line
}
