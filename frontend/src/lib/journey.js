// OS41 (option A of the 4 Nov 2026 proposal, approved 11 Nov 2026): the site's own record of how it is used, read on
// the admin "Journeys" page. First party only: the events go to POST /api/events on this site, nowhere else.
// - A visit is a random id this tab makes for itself (sessionStorage `hcdp-visit`, a new one after 30 minutes idle). It is
//   not tied to a person: not to the feedback name or key, not to another tab, not to the next day's visit.
// - Nothing is sent while the server says recording is off (GET /api/events/config), or when the browser asks sites
//   not to track (Global Privacy Control or Do Not Track).
// - What is sent: the pages opened (path only), the questions asked and where Ask AI sent them, typeahead picks,
//   downloads, links to other sites, "Wrong page?" and the page-not-found. The admin pages are never recorded.
// - Events wait in memory and go in batches: every few seconds, and with sendBeacon when the tab is hidden or closed.
export const VISIT_KEY = 'hcdp-visit'
export const IDLE_MS = 30 * 60 * 1000
export const FLUSH_MS = 4000
const BATCH = 40
const QUEUE_MAX = 200

let config = null          // { recording, retention_days } once known
let configPromise = null
let queue = []
let timer = null
let memoryVisit = null      // when sessionStorage is not available
let installed = false
// Under vitest nothing is recorded unless a test sets the config itself (_resetJourney), so other tests' fetch mocks
// never see these calls.
const TEST = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test'

/** The browser asked sites not to track it. */
export function optedOut() {
  try {
    if (typeof navigator === 'undefined') return true
    return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || (typeof window !== 'undefined' && window.doNotTrack === '1')
  } catch { return false }
}

const adminPath = (p) => /^\/admin(\/|$)/.test(p || '')

function randomId() {
  const b = new Uint8Array(16)
  try { crypto.getRandomValues(b) } catch { for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256) }
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** This tab's visit id, renewed after IDLE_MS without an event. */
export function visitId(now = Date.now()) {
  let v = null
  try { v = JSON.parse(window.sessionStorage.getItem(VISIT_KEY) || 'null') } catch { v = memoryVisit }
  if (!v || typeof v.id !== 'string' || !/^[0-9a-f]{32}$/.test(v.id) || !(now - Number(v.last) < IDLE_MS)) v = { id: randomId(), last: now }
  v.last = now
  memoryVisit = v
  try { window.sessionStorage.setItem(VISIT_KEY, JSON.stringify(v)) } catch { /* memory only */ }
  return v.id
}

/** GET /api/events/config, once: { recording, retention_days }. A failure counts as "off". */
export function loadJourneyConfig() {
  if (!configPromise) {
    configPromise = fetch('/api/events/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { config = { recording: d?.recording === true && !optedOut(), retention_days: Number(d?.retention_days) || null }; return config })
      .catch(() => { config = { recording: false, retention_days: null }; return config })
  }
  return configPromise
}

export function journeyConfig() { return config }

/** Record one event: `type` page | ask | answer | pick | download | outbound | wrong_page | notfound. */
export function track(type, data = {}) {
  if (typeof window === 'undefined' || optedOut()) return
  if (config && !config.recording) return
  if (TEST && !config) return
  const path = typeof data.path === 'string' ? data.path : window.location?.pathname
  if (adminPath(path) || adminPath(window.location?.pathname)) return
  const now = Date.now()
  queue.push({ ...data, type, path, v: visitId(now), t: now })
  if (queue.length > QUEUE_MAX) queue = queue.slice(-QUEUE_MAX)
  if (!timer) timer = setTimeout(() => flush(), FLUSH_MS)
}

/** Send what is queued (`beacon`: the tab is going away, so sendBeacon first). */
export function flush(beacon = false) {
  clearTimeout(timer); timer = null
  if (!queue.length) return
  if (!config) { loadJourneyConfig().then(() => flush(beacon)); return }
  if (!config.recording) { queue = []; return }
  const now = Date.now()
  const pending = queue; queue = []
  const byVisit = new Map()
  for (const { v, t, ...e } of pending) { if (!byVisit.has(v)) byVisit.set(v, []); byVisit.get(v).push({ ...e, ago: Math.max(0, now - t) }) }
  for (const [visit, events] of byVisit) {
    for (let i = 0; i < events.length; i += BATCH) {
      const body = JSON.stringify({ visit, events: events.slice(i, i + BATCH) })
      let sent = false
      if (beacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        try { sent = navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' })) } catch { sent = false }
      }
      if (!sent) { try { fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {}) } catch { /* dropped */ } }
    }
  }
}

const FILE_RE = /\.(zip|csv|tiff?|nc|json|xlsx?|txt|png|pdf)(\?|#|$)/i

/** A click on a link: a download (a `download` attribute, or a data file) or a link to another site. */
export function onLinkClick(e) {
  const a = e.target?.closest?.('a[href]')
  if (!a) return
  const href = a.getAttribute('href') || ''
  const here = window.location.pathname
  if (a.hasAttribute('download') || FILE_RE.test(href) || /^\/api\/(export|raster|download)/.test(href)) {
    const name = a.getAttribute('download') || ''
    track('download', { path: here, to: /^blob:|^data:/.test(href) ? null : a.href, what: name || (FILE_RE.exec(href)?.[1] || 'file').toLowerCase() })
    return
  }
  if (/^https?:/i.test(a.href) && a.origin !== window.location.origin) track('outbound', { path: here, to: a.href })
}

/** Once per page load: the config, the link listener, and the beacon when the tab is hidden or closed. */
export function installJourney() {
  if (installed || typeof window === 'undefined' || (TEST && !config)) return
  installed = true
  loadJourneyConfig()
  document.addEventListener('click', onLinkClick, true)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true) })
  window.addEventListener('pagehide', () => flush(true))
}

export const deviceClass = () => (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches ? 'phone' : 'wide')

/** Tests only. */
export function _resetJourney(next = null) {
  clearTimeout(timer); timer = null; queue = []; config = next; configPromise = next ? Promise.resolve(next) : null; memoryVisit = null; installed = false
}
export function _queued() { return queue.slice() }
