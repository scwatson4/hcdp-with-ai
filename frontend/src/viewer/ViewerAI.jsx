// FB4 (the owner, 12 Nov 2026), and 3 Dec 2026: the Ask AI bar is back on map pages (docked under the header; the phone's Ask AI pill). Above the map sit two small things:
//   - "AI Overview", the page's AI summary as on any other page, opened only by a click. A viewer map has no overview
//     written in advance (there is one map for every dataset, date and place), so the first click asks the server for
//     one about the map on screen (/api/summary, intent "viewer"); a map the visitor reached through an Ask AI answer
//     already has the answer's overview, and that one is shown instead. Either way it waits closed.
//   - "Open in AI Data Analysis Tool", top right: the tool in a new tab with this map and every setting the viewer
//     holds (site/handoff.js: ctx = the map, view = its options). The tool asks for sign-in first when needed.
// The row sits above the map, never on it, so it covers no map control. This replaces the 18 Oct pick (answers
// inside Ask AI, with history) on the viewer only.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { SummaryBlock } from '../assistant/AISummary'
import { useAssistantOptional } from '../assistant/AssistantProvider'
import { handoffUrl } from '../site/handoff'
import { cn } from '../lib/utils'

export const OPEN_IN_TOOL_LABEL = 'Open in AI Data Analysis Tool'
export const OPEN_IN_TOOL_TITLE = 'Opens in a new tab with this map and its settings'

// Overviews written this visit, by map address (pathname), so reopening or coming back costs nothing.
const written = new Map()
const WRITTEN_KEEP = 24
export function forgetViewerOverviews() { written.clear() }

function shapeOverview(path, d) {
  const chunks = Array.isArray(d?.chunks) ? d.chunks.filter((c) => typeof c === 'string' && c.trim()) : []
  if (!chunks.length) return null
  const sources = Array.isArray(d.sources) ? d.sources.filter((x) => x && typeof x.url === 'string' && /^https?:\/\//.test(x.url) && typeof x.title === 'string' && x.title.trim()) : []
  const citesOf = (list, n) => Array.from({ length: n }, (_, i) => (Array.isArray(list?.[i]) ? list[i].filter((k) => Number.isInteger(k) && k >= 1 && k <= sources.length) : []))
  const more = Array.isArray(d.more) ? d.more.filter((c) => typeof c === 'string' && c.trim()) : []
  return {
    id: `viewer:${path}`, path, page: true, status: 'ready', requestId: typeof d.request_id === 'string' ? d.request_id : null,
    chunks, cites: citesOf(d.cites, chunks.length), more, moreCites: citesOf(d.more_cites, more.length), sources, followups: [], alternatives: [],
  }
}

/** The map's AI Overview: closed until clicked; the first click writes it. */
export function ViewerOverview({ className, headerClassName, headerEnd = null }) {
  const { pathname } = useLocation()
  const assistant = useAssistantOptional()
  const answer = assistant?.summary && assistant.summary.path === pathname ? assistant.summary : null
  const [state, setState] = useState(() => ({ path: pathname, open: false, summary: written.get(pathname) || null }))
  // A new map (another date, dataset or place) starts closed again: each overview is one click.
  const cur = state.path === pathname ? state : { path: pathname, open: false, summary: written.get(pathname) || null }
  useEffect(() => { if (state.path !== pathname) setState(cur) }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const write = useCallback((path) => {
    setState((s) => (s.path === path ? { ...s, summary: { id: `viewer:${path}:pending`, path, page: true, status: 'pending' } } : s))
    fetch('/api/summary', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: '', reply: '', path, intent: 'viewer' }) })
      .then((r) => (r && r.ok ? r.json() : null))
      .catch(() => null)
      .then((d) => {
        const ready = shapeOverview(path, d)
        if (ready) {
          written.set(path, ready)
          while (written.size > WRITTEN_KEEP) written.delete(written.keys().next().value)
        }
        if (!alive.current) return
        setState((s) => (s.path === path ? { ...s, summary: ready || { id: `viewer:${path}:failed`, path, page: true, status: 'failed' } } : s))
      })
  }, [])
  const summary = answer
    ? { ...answer, followups: [], alternatives: [] }
    : (cur.summary || { id: `viewer:${pathname}:idle`, path: pathname, page: true, status: 'idle' })
  const toggle = () => {
    const opening = !cur.open
    setState({ ...cur, open: opening })
    if (opening && !answer && (!cur.summary || cur.summary.status === 'failed')) write(pathname)
  }
  return (
    <SummaryBlock summary={summary} open={cur.open} onToggle={toggle} className={className} headerClassName={headerClassName} headerEnd={headerEnd} variant="viewer" />
  )
}

/** "Open in AI Data Analysis Tool": the tool in a new tab with this map and its settings (`path` is the canonical
 *  address, what Copy link copies). */
export function OpenInTool({ path, className, compact = false }) {
  const href = handoffUrl({ viewerPath: path, carryView: true })
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={OPEN_IN_TOOL_TITLE} data-testid="open-in-tool"
      className={cn('hcdp-rainbow-border inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full text-[13px]', compact ? 'gap-1 px-2.5' : 'gap-1.5 px-3', 'font-medium text-foreground hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-11', className)}>
      {OPEN_IN_TOOL_LABEL}<ExternalLink className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

/** The row above the map: the overview's toggle at the left, the tool's door at the right end of the same line. The
 *  overview's sources and sentences open under that line, across the row's whole width. */
export function ViewerAIRow({ path, phone = false, className }) {
  return (
    <div className={cn('min-w-0', className)} data-testid="viewer-ai-row" data-phone={phone ? 'true' : undefined}>
      <ViewerOverview headerClassName={phone ? 'min-h-11 gap-x-2' : 'min-h-10 [@media(pointer:coarse)]:min-h-11'} headerEnd={<OpenInTool path={path} compact={phone} />} />
    </div>
  )
}
