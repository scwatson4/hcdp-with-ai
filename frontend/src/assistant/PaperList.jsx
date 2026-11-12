import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '../lib/utils'

// FB3 C (12 Nov 2026, the owner: "Find papers about the trade wind inversion" will do a RAG search over the entire HCDP
// research archive to find papers that match the description and then it lists them by date and relevance).
// The server's paper search (backend/papers.py) answers a paper request with `papers`: { topic, total, items, library,
// archive }; each item { key, title, authors, year, venue, doi, url, why }. This list shows under the Ask AI bar on any
// page (the landing's answer card, the docked bar's dropdown, the phone's sheet, the viewer's popup).
// Order: most relevant first; the "Newest first" switch re-sorts the same matches by year (ties keep relevance), so a
// weak match never jumps to the top only because it is recent.

/** The questions the Library page suggests in the docked bar (the owner's rule: worded like a person would ask). */
export const LIBRARY_ASKS = [
  'Find papers about the trade wind inversion',
  'Are there any studies on drought in Hawaii?',
  'What research is there on rainfall trends in Hawaii?',
]
/** Fixed follow-up asks by page: these replace the AI-written ones for that address. */
export const FIXED_FOLLOWUPS = { '/library': LIBRARY_ASKS }

export const FIRST_ROWS = 5

/** Relevance order as the server sent it, or newest first (undated last; ties keep relevance). */
export function sortPapers(items, newest) {
  const list = (Array.isArray(items) ? items : []).map((it, i) => ({ it, i }))
  if (newest) {
    const y = (x) => (/^\d{4}$/.test(String(x.it.year || '')) ? Number(x.it.year) : -1)
    list.sort((a, b) => y(b) - y(a) || a.i - b.i)
  }
  return list.map((x) => x.it)
}

/** The papers object from a reply, cleaned: only rows with a title and an http(s) link survive. */
export function cleanPapers(p) {
  if (!p || typeof p !== 'object') return null
  const items = (Array.isArray(p.items) ? p.items : []).filter((it) => it && typeof it.title === 'string' && it.title.trim())
    .map((it) => ({ ...it, url: typeof it.url === 'string' && /^https?:\/\//.test(it.url) ? it.url : '', doi: typeof it.doi === 'string' && /^10\.\d{4,9}\//.test(it.doi) ? it.doi : '' }))
  return { topic: String(p.topic || ''), total: Number.isFinite(p.total) ? p.total : items.length, items, library: typeof p.library === 'string' && p.library.startsWith('/') ? p.library : '/library' }
}

/** "Cao, G.; Giambelluca, T. W.; Stevens, D. E." → "Cao, G. et al." (two authors stay as they are). */
export function shortAuthors(a) {
  const names = String(a || '').split(/;\s*/).filter((x) => x && x !== '…')
  return names.length > 2 ? `${names[0]} et al.` : names.join('; ')
}

function PaperRow({ it }) {
  const href = it.url || (it.doi ? `https://doi.org/${it.doi}` : '')
  const title = href
    ? <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline-offset-2 hover:underline" data-testid="paper-title">{it.title}<span className="sr-only"> (opens in a new tab)</span></a>
    : <span className="font-medium text-foreground" data-testid="paper-title">{it.title}</span>
  const meta = [shortAuthors(it.authors), it.year, it.venue].filter(Boolean)
  return (
    <li className="py-1.5" data-testid="paper-row">
      <div className="leading-snug">{title}</div>
      {(meta.length > 0 || it.doi) && (
        <div className="mt-0.5 text-xs leading-snug text-subtle" data-testid="paper-meta">
          {meta.join(' · ')}
          {it.doi && <>{meta.length > 0 && ' · '}<a href={`https://doi.org/${it.doi}`} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2 hover:text-foreground" data-testid="paper-doi">doi:{it.doi}<span className="sr-only"> (opens in a new tab)</span></a></>}
        </div>
      )}
      {it.why && <div className="mt-0.5 text-xs leading-snug text-subtle" data-testid="paper-why">{it.why}</div>}
    </li>
  )
}

export default function PaperList({ papers, className }) {
  const p = useMemo(() => cleanPapers(papers), [papers])
  const [newest, setNewest] = useState(false)
  const [all, setAll] = useState(false)
  const listId = useId()
  const sorted = useMemo(() => sortPapers(p?.items, newest), [p, newest])
  if (!p) return null
  const shown = all ? sorted : sorted.slice(0, FIRST_ROWS)
  const more = sorted.length - shown.length
  return (
    <section className={cn('mt-2', className)} aria-label="Papers" data-testid="paper-list">
      {sorted.length > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-subtle">
          <span data-testid="paper-order">{newest ? 'By year' : 'Most relevant first'}</span>
          <button type="button" role="switch" aria-checked={newest} onClick={() => setNewest((v) => !v)} data-testid="paper-sort"
            className="inline-flex items-center gap-1.5 rounded-full px-1 py-0.5 font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11">
            <span aria-hidden="true" className={cn('relative inline-block h-4 w-7 rounded-full border transition-colors motion-reduce:transition-none', newest ? 'border-accent bg-accent' : 'border-border bg-canvas')}>
              <span className={cn('absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-[left] motion-reduce:transition-none', newest ? 'left-[0.8rem] bg-accent-foreground' : 'left-0.5 bg-subtle')} />
            </span>
            Newest first
          </button>
        </div>
      )}
      {shown.length > 0 && <ol id={listId} className="mt-1 divide-y divide-border" data-testid="paper-rows">{shown.map((it) => <PaperRow key={it.key || it.title} it={it} />)}</ol>}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        {(more > 0 || all) && sorted.length > FIRST_ROWS ? (
          <button type="button" aria-expanded={all} aria-controls={listId} onClick={() => setAll((v) => !v)} data-testid="paper-more"
            className="rounded font-medium text-foreground underline underline-offset-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11">
            {all ? 'Show fewer' : `Show ${more} more`}
          </button>
        ) : <span />}
        <Link to={p.library} className="font-medium text-foreground underline underline-offset-2 hover:text-accent [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:items-center" data-testid="paper-library">
          All publications in the Library
        </Link>
      </div>
    </section>
  )
}
