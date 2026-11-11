import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, CircleAlert, Download, ExternalLink, FileText, Flag, KeyRound, MessageSquare, MousePointerClick } from 'lucide-react'
import { readAdminKey, writeAdminKey } from './AdminFeedback'
import { cn } from '../lib/utils'

// OS41 (option A of the 4 Nov 2026 proposal, approved 11 Nov 2026): the admin "Journeys" page. Not linked for visitors —
// type /admin/journeys (the feedback review page links here). The same admin key as /admin/feedback (X-Admin-Key, kept
// in sessionStorage for this tab). Each visit is one card, newest first: when, how long, phone or wide screen, how many
// pages, questions and downloads, and its dead ends; opened, it is a timeline of what the visit did. Above the list:
// the totals, the top questions and the top destinations of the period. Export CSV gives one row per event.
const PERIODS = [{ days: 1, label: 'Last 24 hours' }, { days: 7, label: 'Last 7 days' }, { days: 30, label: 'Last 30 days' }, { days: 90, label: 'Last 90 days' }]

const time = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { timeZone: 'Pacific/Honolulu', hour: 'numeric', minute: '2-digit', second: '2-digit' }) }
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso || '' : d.toLocaleString('en-US', { timeZone: 'Pacific/Honolulu', dateStyle: 'medium', timeStyle: 'short' }) }
export function duration(a, b) {
  const s = Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000))
  if (!Number.isFinite(s)) return ''
  if (s < 60) return `${s} s`
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const VIA = { voice: 'spoken', example: 'an example', followup: 'a follow-up', link: 'from a link', chip: 'a chip' }

/** One timeline row's icon and words. */
export function describe(e) {
  switch (e.type) {
    case 'page': return { Icon: FileText, text: <>Opened <Ref to={e.path} /></> }
    case 'ask': return { Icon: MessageSquare, text: <>Asked <q className="font-medium">{e.text}</q>{VIA[e.via] && <span className="text-subtle"> · {VIA[e.via]}</span>}</> }
    case 'answer': return {
      Icon: ArrowRight,
      text: <>{e.to ? <>Ask AI sent to <Ref to={e.to} /></> : 'Ask AI answered without a page'}{e.intent === 'analysis' && <span className="text-subtle"> · hand-off to the AI tool</span>}{e.fallback && <span className="text-subtle"> · keyword matches</span>}{Number.isFinite(e.ms) && <span className="text-subtle"> · {(e.ms / 1000).toFixed(1)} s</span>}</>,
    }
    case 'pick': return { Icon: MousePointerClick, text: <>Picked <Ref to={e.to} />{e.text && <span className="text-subtle"> · after typing “{e.text}”</span>}</> }
    case 'download': return { Icon: Download, text: <>Downloaded {e.what || 'a file'}{e.to && <> · <Ref to={e.to} /></>}</> }
    case 'outbound': return { Icon: ExternalLink, text: <>Left for <Ref to={e.to} /></> }
    case 'wrong_page': return { Icon: Flag, text: <>Said “Wrong page?” on <Ref to={e.path} /></> }
    case 'notfound': return { Icon: CircleAlert, text: <>Page not found: <Ref to={e.path} /></> }
    default: return { Icon: FileText, text: e.type }
  }
}

function Ref({ to }) {
  return <span className="break-words font-mono text-[12px] [overflow-wrap:anywhere]">{to || '—'}</span>
}

function Visit({ v, open, onToggle }) {
  const bodyId = `visit-${v.visit}`
  return (
    <li className={cn('rounded-lg border bg-card', v.dead_ends ? 'border-[#e8b84b]' : 'border-border')} data-testid="journey-visit" data-dead={v.dead_ends ? 'true' : 'false'}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={bodyId} data-testid="journey-toggle"
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2.5 text-left text-[13px] hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11">
        <span className="font-medium">{day(v.start)}</span>
        <span className="text-subtle">{duration(v.start, v.end)} · {v.device === 'phone' ? 'phone' : v.device === 'wide' ? 'wide screen' : 'screen unknown'}</span>
        <span className="text-subtle">{plural(v.pages, 'page')} · {plural(v.asks, 'question')} · {plural(v.downloads, 'download')}</span>
        {v.dead_ends > 0 && <span className="rounded-full border border-[#e8b84b] px-2 py-px text-[12px] font-medium" data-testid="journey-dead-count">{plural(v.dead_ends, 'dead end')}</span>}
        <ChevronDown className={cn('ml-auto h-4 w-4 text-subtle transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <ol id={bodyId} className="space-y-1 border-t border-border px-3 py-2" aria-label="Timeline" data-testid="journey-timeline">
          {v.events.map((e, i) => {
            const { Icon, text } = describe(e)
            return (
              <li key={i} className={cn('grid grid-cols-[4.75rem_1rem_minmax(0,1fr)] items-start gap-2 py-1 text-[13px] max-sm:grid-cols-[1rem_minmax(0,1fr)]', e.dead && 'rounded-md bg-[#e8b84b]/10')} data-testid="journey-event" data-type={e.type}>
                <span className="pt-px text-[12px] tabular-nums text-subtle max-sm:hidden">{time(e.at)}</span>
                <Icon className="mt-0.5 h-4 w-4 text-subtle" aria-hidden="true" />
                <span className="min-w-0">
                  {text}
                  {e.dead && <span className="ml-1 whitespace-nowrap text-[12px] font-semibold" data-testid="journey-dead">· Dead end: {e.dead}</span>}
                  <span className="block text-[12px] text-subtle sm:hidden">{time(e.at)}</span>
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </li>
  )
}

function Top({ title, rows, render, testid }) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-card p-3" data-testid={testid}>
      <h2 className="text-[12px] font-medium uppercase tracking-wide text-subtle">{title}</h2>
      {rows.length === 0 ? <p className="mt-1 text-[13px] text-subtle">None yet.</p> : (
        <ol className="mt-1 space-y-0.5 text-[13px]">
          {rows.slice(0, 5).map((r, i) => <li key={i} className="flex gap-2"><span className="w-6 shrink-0 text-right tabular-nums text-subtle">{r.count}</span><span className="min-w-0 break-words [overflow-wrap:anywhere]">{render(r)}</span></li>)}
        </ol>
      )}
    </section>
  )
}

export default function AdminJourneys() {
  const [key, setKey] = useState(readAdminKey)
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState('idle')   // 'idle' | 'loading' | 'ready' | 'unauthorised' | 'disabled' | 'error'
  const [days, setDays] = useState(7)
  const [deadOnly, setDeadOnly] = useState(false)
  const [data, setData] = useState(null)
  const [open, setOpen] = useState(() => new Set())

  const load = useCallback(async (k, d, dead) => {
    if (!k) { setStatus('idle'); return }
    setStatus((s) => (s === 'ready' ? s : 'loading'))
    try {
      const r = await fetch(`/api/admin/journeys?days=${d}${dead ? '&dead=1' : ''}`, { headers: { 'X-Admin-Key': k }, cache: 'no-store' })
      if (!r.ok) { setStatus(r.status === 401 ? 'unauthorised' : r.status === 404 ? 'disabled' : 'error'); if (r.status === 401) writeAdminKey(''); return }
      setData(await r.json())
      setStatus('ready')
      writeAdminKey(k)
    } catch { setStatus('error') }
  }, [])
  useEffect(() => { load(key, days, deadOnly) }, [key, days, deadOnly, load])

  const exportCsv = async () => {
    try {
      const r = await fetch(`/api/admin/journeys.csv?days=${days}`, { headers: { 'X-Admin-Key': key }, cache: 'no-store' })
      if (!r.ok) return
      const url = URL.createObjectURL(await r.blob())
      const a = document.createElement('a'); a.href = url; a.download = 'hcdp-journeys.csv'
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { /* nothing to save */ }
  }
  const toggle = (id) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const askKey = status === 'idle' || status === 'unauthorised' || status === 'error'
  const t = data?.totals
  return (
    <article className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10" data-testid="admin-journeys">
      <header>
        <h1 className="font-display text-2xl sm:text-3xl">Journeys</h1>
        <p className="mt-2 max-w-3xl text-sm text-subtle">Each visit as a timeline: the questions, where Ask AI sent the visitor, the dead ends and the downloads. A visit is a random id with no name, no IP address and no link to other visits. Admin only. <Link to="/admin/feedback" className="underline underline-offset-2 hover:text-foreground">Feedback review</Link></p>
      </header>
      {status === 'disabled' && <p className="mt-6 rounded-md border border-border bg-surface p-4 text-sm" role="status" data-testid="journeys-disabled">The admin view is not enabled on this instance (no ADMIN_KEY is set).</p>}
      {askKey && (
        <form className="mt-6 flex max-w-md flex-col gap-2" onSubmit={(e) => { e.preventDefault(); setKey(draft.trim()) }} data-testid="journeys-key-form">
          <label htmlFor="journeys-key" className="text-sm font-medium">Admin key</label>
          <div className="flex gap-2">
            <input id="journeys-key" type="password" value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="journeys-key" />
            <button type="submit" className="hcdp-send inline-flex min-h-11 items-center gap-1.5 rounded-md px-4 text-sm font-medium text-accent-foreground" data-testid="journeys-key-submit"><KeyRound className="h-4 w-4" aria-hidden="true" /> Open</button>
          </div>
          {status === 'unauthorised' && <p className="text-sm text-destructive" role="alert" data-testid="journeys-unauthorised">Not authorised</p>}
          {status === 'error' && <p className="text-sm text-destructive" role="alert">The journeys could not be loaded. Try again.</p>}
        </form>
      )}
      {status === 'loading' && <p className="mt-6 text-sm text-subtle" role="status">Loading…</p>}
      {status === 'ready' && data && (
        <section className="mt-6 space-y-4" aria-label="Journeys">
          {!data.recording && <p className="rounded-md border border-border bg-surface p-3 text-sm" role="status" data-testid="journeys-off">Recording is off (JOURNEYS_RECORDING=0). Visits already recorded stay until they are {data.retention_days} days old.</p>}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-wide text-subtle">
                Period
                <select value={days} onChange={(e) => setDays(Number(e.target.value))} data-testid="journeys-days"
                  className="min-h-9 rounded-md border border-border bg-card px-2 text-[13px] normal-case tracking-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11">
                  {PERIODS.filter((p) => p.days <= (data.retention_days || 90)).map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
                </select>
              </label>
              <label className="flex min-h-9 items-center gap-2 text-[13px] [@media(pointer:coarse)]:min-h-11">
                <input type="checkbox" checked={deadOnly} onChange={(e) => setDeadOnly(e.target.checked)} className="h-4 w-4" data-testid="journeys-dead-only" />
                Only visits with a dead end
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={exportCsv} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-muted [@media(pointer:coarse)]:min-h-11" data-testid="journeys-export"><Download className="h-4 w-4" aria-hidden="true" /> Export CSV</button>
              <button type="button" onClick={() => { writeAdminKey(''); setKey(''); setDraft(''); setData(null); setStatus('idle') }} className="min-h-9 rounded-md px-2 text-sm text-subtle hover:text-foreground [@media(pointer:coarse)]:min-h-11" data-testid="journeys-forget">Forget key</button>
            </div>
          </div>
          <p className="text-[13px]" data-testid="journeys-totals">
            <span className="font-medium">{plural(t.visits, 'visit')}</span>
            <span className="text-subtle"> · {t.with_ask} with a question · {plural(t.asks, 'question')} · {plural(t.dead_ends, 'dead end')} · {plural(t.downloads, 'download')} · kept {data.retention_days} days</span>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Top title="Top questions" rows={data.top_questions} render={(r) => `“${r.text}”`} testid="journeys-top-questions" />
            <Top title="Top destinations" rows={data.top_destinations} render={(r) => <Ref to={r.to} />} testid="journeys-top-destinations" />
          </div>
          {data.visits.length === 0 ? <p className="text-sm text-subtle" data-testid="journeys-empty">No visits in this period.</p> : (
            <ul className="space-y-2" aria-label="Visits">
              {data.visits.map((v) => <Visit key={v.visit} v={v} open={open.has(v.visit)} onToggle={() => toggle(v.visit)} />)}
            </ul>
          )}
        </section>
      )}
    </article>
  )
}
