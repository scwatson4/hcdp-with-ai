import { useEffect, useState } from 'react'

// OS32 A (11 Nov 2026, "the first visit on a phone"): while the viewer's GeoTIFF and its two libraries download, a small
// server-rendered picture of the same map (GET /api/preview.webp, in the viewer's ramp and legend range, transparent off
// the data, a few tens of KB) is laid over the grid's bounds (its X-Map-Bounds header), so the colours show seconds
// before the exact layer is parsed. Pictures are kept for the visit (eight at most); a failed one is simply not shown.
const kept = new Map()   // request url -> { url (blob:), bounds: [[south, west], [north, east]] }
const KEEP = 8

export function previewRequestUrl({ dataset, period, date, extent }, rampName, domain, { reverse = false, log = false, width = 640 } = {}) {
  if (!dataset || !period || !date || !extent || !domain || !(domain.max > domain.min)) return null
  const q = new URLSearchParams({ dataset, period, date, extent, ramp: rampName || '', vmin: String(domain.min), vmax: String(domain.max), w: String(width) })
  if (reverse) q.set('reverse', '1')
  if (log) q.set('log', '1')
  return `/api/preview.webp?${q}`
}

export function parseBounds(header) {
  const n = String(header || '').split(',').map(Number)
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x)) || !(n[2] > n[0]) || !(n[3] > n[1])) return null
  return [[n[0], n[1]], [n[2], n[3]]]
}

/** { url, bounds } of the preview picture for `request` once it has arrived, else null. `enabled` false: nothing is fetched. */
export function usePreview(request, enabled = true) {
  const [shown, setShown] = useState(() => (request && kept.get(request)) || null)
  useEffect(() => {
    if (!request || !enabled) { setShown(null); return undefined }
    if (kept.has(request)) { setShown(kept.get(request)); return undefined }
    setShown(null)
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined
    const ac = new AbortController()
    fetch(request, { signal: ac.signal })
      .then(async (r) => {
        const bounds = r.ok ? parseBounds(r.headers.get('X-Map-Bounds')) : null
        if (!bounds) return
        const blob = await r.blob()
        if (ac.signal.aborted) return
        const entry = { url: URL.createObjectURL(blob), bounds }
        kept.set(request, entry)
        while (kept.size > KEEP) { const [k, old] = kept.entries().next().value; kept.delete(k); URL.revokeObjectURL?.(old.url) }
        setShown(entry)
      })
      .catch(() => {})
    return () => ac.abort()
  }, [request, enabled])
  return shown
}

/** Start downloading the map layer library now, alongside the data (it is otherwise asked for only after parsing). */
let layerLib = null
export function prefetchLayerLibrary() {
  if (!layerLib) layerLib = import('georaster-layer-for-leaflet').catch(() => { layerLib = null })
  return layerLib
}
