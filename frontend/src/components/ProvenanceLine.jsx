import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SIDEBAR } from '../site/nav'

// OS12 (LM7 B, approved 11 Nov): one quiet line under the landing's Ask AI box: the data the box draws on, how recent it
// is, and a link to "How to cite". The date is real: the last day of HCDP's daily rainfall maps, from GET /api/dates
// (HCDP's own /datasets/date/range, cached an hour by the backend). If that fails or looks wrong, the date is left out.
// Frosted like the chips (UI8 A), so it reads over the map without a shadow. On touch screens the link's tap area is
// 44 px tall by padding that does not push the line apart.
export const PROVENANCE_DATASET = { dataset: 'rainfall', period: 'day' }

/** "2026-11-10T10:00:00.000Z" → "10 Nov 2026" (UTC day, as HCDP dates it); null for anything unusable. */
export function shortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1990 || d.getTime() > Date.now() + 2 * 86400000) return null
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export default function ProvenanceLine() {
  const [last, setLast] = useState(null)
  useEffect(() => {
    const ac = new AbortController()
    fetch(`/api/dates?dataset=${PROVENANCE_DATASET.dataset}&period=${PROVENANCE_DATASET.period}`, { signal: ac.signal, headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!ac.signal.aborted && Array.isArray(d) && d.length === 2) setLast(shortDate(d[1])) })
      .catch(() => {})
    return () => ac.abort()
  }, [])
  return (
    <p className="mt-3 flex justify-center px-2" data-testid="provenance-line">
      <span className="hcdp-ask-glass inline-flex flex-wrap items-center justify-center gap-x-1.5 rounded-2xl border border-white/80 px-3 py-1 text-center text-[12px] leading-snug text-foreground/80">
        <span>HCDP climate maps and Hawaiʻi Mesonet data</span>
        {last && <><span aria-hidden="true">·</span><span data-testid="provenance-date">daily maps to {last}</span></>}
        <span aria-hidden="true">·</span>
        <Link to={SIDEBAR.cite.to} className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:-my-3 [@media(pointer:coarse)]:inline-block [@media(pointer:coarse)]:py-3" data-testid="provenance-cite">How to cite</Link>
      </span>
    </p>
  )
}
