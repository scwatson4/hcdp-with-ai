import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Eye, FileText, KeyRound, Loader2, Mail, Sparkles } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { prefersReducedMotion } from '../assistant/AssistantProvider'
import { isEmail } from '../pages/content/ExportForm'
import { PlanStageLine } from './AccessDataLine'
import DownloadChecklist from './DownloadChecklist'
import { estimateFor, formatBytes, pickedIds, planWithStages, prepareBody, preparePackage, saveBlob } from './planApi'

// The body of the AI-prepared download, shared by the drawer (DownloadDrawer) and the /download page (DownloadPage):
// loads the plan for an ask (or takes one already made), keeps the picks, shows the checklist, the live totals, the HCDP
// API key field (required; it travels with the prepare request only), the email field, and Download now — or, past 150
// files, Email me (gallery D3 A + D5 A, 13 Oct). The result names the file; the emailed package gets its README back for
// saving beside it.
// 12 Nov 2026 (the owner): the panel is headed "HCDP AI-Prepared Data Download" and "Confirm the data you are
// requesting". How the request was read sits in a box the visitor can edit; Submit re-plans from the edited words and
// refreshes the ticked boxes below. The package address, the Analyze with AI link and the notes under the key and email
// fields are gone.
const FIELD = 'h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [@media(pointer:coarse)]:h-11'
const LABEL = 'mb-1 block font-mono text-[12px] font-medium uppercase tracking-wide text-subtle'
export const PANEL_TITLE = 'HCDP AI-Prepared Data Download'
export const CONFIRM_HEADING = 'Confirm the data you are requesting'
export const DESCRIPTION_MAX = 1500

/** How the request was read, in a box the visitor can edit; Submit (enabled once the words differ) sends the edit. */
export function ConfirmRequest({ reading, busy = false, onSubmit }) {
  const id = useId()
  const [text, setText] = useState(reading || '')
  useEffect(() => { setText(reading || '') }, [reading])
  const changed = text.trim() !== String(reading || '').trim() && text.trim().length >= 8
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (changed && !busy) onSubmit(text.trim()) }} data-testid="download-confirm">
      <label htmlFor={`${id}-reading`} className="sr-only">The data you are requesting, in words you can edit</label>
      <textarea id={`${id}-reading`} value={text} onChange={(e) => setText(e.target.value.slice(0, DESCRIPTION_MAX))} disabled={busy}
        rows={Math.min(12, Math.max(4, Math.ceil(text.length / 58)))} spellCheck
        className="block w-full resize-y rounded-md border border-border bg-card px-3 py-2 text-[15px] leading-relaxed text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        data-testid="download-reading" />
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="submit" size="sm" disabled={!changed || busy} className="[@media(pointer:coarse)]:h-11" data-testid="download-confirm-submit">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null} Submit
        </Button>
        <span className="text-xs text-subtle" data-testid="download-confirm-hint">Edit the text, then Submit to update the ticked boxes below.</span>
      </div>
    </form>
  )
}

export default function DownloadPanel({ ask, hints = {}, context = {}, initialPicks = null, initialPlan = null, apiUrl = null, page = false, onPlanChange = null, className }) {
  const [plan, setPlan] = useState(initialPlan && initialPlan.ask === (ask || '').trim() ? initialPlan : null)
  const [status, setStatus] = useState(plan ? 'ready' : 'loading')   // 'loading' | 'ready' | 'error' | 'replanning' | 'confirming'
  const [stage, setStage] = useState('determining')
  const [error, setError] = useState(null)
  const [picked, setPicked] = useState(() => (plan ? pickedIds(plan, initialPicks) : new Set()))
  const [apiKey, setApiKey] = useState('')
  const [email, setEmail] = useState('')
  const [prep, setPrep] = useState({ kind: 'idle' })   // idle | working | zip | email | error
  const abortRef = useRef(null)
  const stageOpts = () => (prefersReducedMotion() ? { minMs: 0 } : undefined)

  // the plan for this ask (unless one came along)
  useEffect(() => {
    const q = (ask || '').trim()
    if (!q || (plan && plan.ask === q)) return undefined
    const ac = new AbortController()
    abortRef.current?.abort()
    abortRef.current = ac
    setStatus('loading'); setError(null); setPrep({ kind: 'idle' })
    planWithStages({ ask: q, hints, context, signal: ac.signal }, (s) => { if (!ac.signal.aborted) setStage(s) }, stageOpts())
      .then((p) => { if (ac.signal.aborted) return; setPlan(p); setPicked(pickedIds(p, initialPicks)); setStatus('ready') })
      .catch((e) => { if (ac.signal.aborted || e?.name === 'AbortError') return; setError(e.message); setStatus('error') })
    return () => ac.abort()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask])

  const toggle = useCallback((id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n }), [])

  /** "Something else…": re-plan with the extra wish, keeping what is already planned and ticked. */
  const somethingElse = useCallback(async (extra) => {
    if (!plan) return
    setStatus('replanning'); setError(null)
    try {
      const previous = plan.items.filter((i) => i.group === 'grid' || i.group === 'station')
      const next = await planWithStages({ ask: plan.ask, hints, context, extra, previous }, setStage, stageOpts())
      setPlan(next)
      setPicked((s) => {
        const ids = new Set(next.items.map((i) => i.id))
        const keep = new Set([...s].filter((id) => ids.has(id)))
        for (const it of next.items) if (it.ticked && !plan.items.some((o) => o.id === it.id)) keep.add(it.id)
        return keep
      })
      setStatus('ready')
    } catch (e) {
      setError(e.message); setStatus('ready')
    }
  }, [plan, hints, context])

  /** "Confirm the data you are requesting": the visitor edited how the request was read and pressed Submit. The plan is
   *  made again from the edited words and the ticked boxes are the new plan's own. */
  const confirm = useCallback(async (description) => {
    if (!plan) return
    setStatus('confirming'); setError(null); setPrep({ kind: 'idle' })
    try {
      const next = await planWithStages({ ask: plan.ask, hints, context, description }, setStage, stageOpts())
      setPlan(next)
      setPicked(pickedIds(next, null))
      setStatus('ready')
      onPlanChange?.(next)      // the page behind the panel (the Prepare box and the Export form) follows the confirmed plan
    } catch (e) {
      setError(e.message); setStatus('ready')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, hints, context, onPlanChange])

  const totals = useMemo(() => (plan ? estimateFor(plan.items, picked) : { files: 0, bytes: 0, overInstant: false }), [plan, picked])
  const dataPicked = plan ? plan.items.some((i) => picked.has(i.id) && (i.group === 'grid' || i.group === 'station')) : false
  const keyOk = apiKey.trim().length >= 8
  const emailOk = isEmail(email)
  const working = prep.kind === 'working'
  const canDownload = dataPicked && keyOk && !working && !totals.overInstant && status === 'ready'
  const canEmail = dataPicked && keyOk && emailOk && !working && status === 'ready'
  const keyLink = plan?.api_url || apiUrl

  const prepare = async () => {
    if (!plan) return
    setPrep({ kind: 'working' })
    try {
      const out = await preparePackage(prepareBody(plan, picked, apiKey.trim(), totals.overInstant || email.trim() ? email : ''))
      if (out.kind === 'email') { setPrep({ kind: 'email', ...out }); return }
      const saved = saveBlob(out.blob, out.filename)
      setPrep({ kind: 'zip', filename: out.filename, size: out.blob.size, files: out.files, saved })
    } catch (e) {
      setPrep({ kind: 'error', message: e.message })
    }
  }
  const saveReadme = () => { if (prep.readme) saveBlob(new Blob([prep.readme], { type: 'text/markdown' }), 'README.md') }

  return (
    <div className={cn('space-y-5', className)} data-testid="download-panel" data-status={status} aria-busy={status === 'loading' || working}>
      <div className={page ? undefined : 'pr-8'}>
        {!page && <p className="flex items-center gap-1.5 text-[12px] text-subtle" data-testid="download-kicker"><Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" /><span><span className="hcdp-ai-words">HCDP AI</span>{PANEL_TITLE.slice('HCDP AI'.length)}</span></p>}
        <h2 className={cn('font-display text-xl', !page && 'mt-1')} data-testid="download-title">{CONFIRM_HEADING}</h2>
      </div>

      {status === 'loading' && <PlanStageLine stage={stage} testid="download-loading" />}
      {status === 'error' && (
        <Alert variant="destructive" data-testid="download-error">
          <AlertTitle>The plan could not be made</AlertTitle>
          <AlertDescription>{error} <Link to="/data#export" className="underline">Tick the Export form yourself</Link> if it keeps failing.</AlertDescription>
        </Alert>
      )}
      {plan && status !== 'loading' && (
        <>
          <ConfirmRequest reading={plan.reading || ''} busy={status === 'confirming'} onSubmit={confirm} />
          {status === 'confirming' && <PlanStageLine stage={stage} testid="download-confirming" />}
          <DownloadChecklist plan={plan} picked={picked} onToggle={toggle} onSomethingElse={somethingElse} replanning={status === 'replanning'} stage={stage} />
          {error && status === 'ready' && <p className="text-xs text-destructive" data-testid="download-replan-error">{error}</p>}

          <div className="rounded-md bg-inset px-3 py-2 text-sm" data-testid="download-totals">
            <span className="font-medium">{totals.files.toLocaleString('en-US')} file{totals.files === 1 ? '' : 's'} · about {formatBytes(totals.bytes)}.</span>{' '}
            <span className="text-subtle">{totals.overInstant ? `More than the ${plan.instant_max_files || 150} HCDP zips for a direct download — HCDP will email the package.` : `Up to ${plan.instant_max_files || 150} files download at once; larger packages are emailed.`}</span>
            {plan.primary_view && (
              <span className="block pt-1 text-xs">
                <Link to={plan.primary_view} className="inline-flex items-center gap-1 text-accent hover:underline" data-testid="download-view"><Eye className="h-3.5 w-3.5" aria-hidden="true" />Open the map: {plan.primary_view_label || plan.primary_view}</Link>
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="download-key" className={LABEL}><KeyRound className="mr-1 inline h-3 w-3 align-[-1px]" aria-hidden="true" />HCDP API key (required)</label>
              <input id="download-key" type="password" autoComplete="off" spellCheck={false} className={FIELD} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="paste your HCDP API key" data-testid="download-key" />
              <p className="mt-1 text-xs text-subtle" data-testid="download-key-note">
                Request one{' '}
                {keyLink ? <a href={keyLink} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground" data-testid="download-key-link">here<span className="sr-only"> (opens in a new tab)</span></a> : 'on HCDP’s API page'}.
              </p>
            </div>
            <div>
              <label htmlFor="download-email" className={LABEL}>Email {totals.overInstant ? '(needed: HCDP emails this package)' : '(optional)'}</label>
              <input id="download-email" type="email" autoComplete="email" inputMode="email" className={FIELD} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ikaika@hawaii.edu" data-testid="download-email" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {totals.overInstant ? (
              <Button type="button" onClick={prepare} disabled={!canEmail} className="[@media(pointer:coarse)]:h-11" data-testid="download-email-me">
                {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Mail className="h-4 w-4" aria-hidden="true" />} Email me
              </Button>
            ) : (
              <Button type="button" onClick={prepare} disabled={!canDownload} className="[@media(pointer:coarse)]:h-11" data-testid="download-now">
                {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />} Download now
              </Button>
            )}
            {!dataPicked && <span className="text-xs text-subtle" data-testid="download-problem">Tick at least one map or station file.</span>}
            {dataPicked && !keyOk && <span className="text-xs text-subtle" data-testid="download-problem">Paste your HCDP API key first.</span>}
            {dataPicked && keyOk && totals.overInstant && !emailOk && <span className="text-xs text-subtle" data-testid="download-problem">Add the email address HCDP should send the package to.</span>}
          </div>
          <p className="text-xs text-subtle" data-testid="download-license">
            You are agreeing to use the data under HCDP's <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY-NC-ND 4.0 license</a> and cite the products (<Link to="/about/how-to-cite" className="underline">How to Cite</Link>).
          </p>

          {prep.kind === 'zip' && (
            <Alert role="status" data-testid="download-result">
              <AlertTitle>Downloading</AlertTitle>
              <AlertDescription>
                {prep.saved ? `Your download has started: ${prep.filename} (${formatBytes(prep.size)}${prep.files ? `, ${prep.files.toLocaleString('en-US')} data files` : ''}), with README.md inside.` : 'The package arrived but this browser would not save it.'}
              </AlertDescription>
            </Alert>
          )}
          {prep.kind === 'email' && (
            <Alert role="status" data-testid="download-result">
              <AlertTitle>Request sent</AlertTitle>
              <AlertDescription>
                {prep.message || `HCDP will email a download link to ${prep.email}.`}{' '}
                {prep.readme && <Button type="button" size="sm" variant="outline" className="ml-1 align-middle" onClick={saveReadme} data-testid="download-save-readme"><FileText className="h-3.5 w-3.5" aria-hidden="true" />Save the README</Button>}
              </AlertDescription>
            </Alert>
          )}
          {prep.kind === 'error' && (
            <Alert variant="destructive" data-testid="download-result">
              <AlertTitle>That did not work</AlertTitle>
              <AlertDescription>{prep.message}</AlertDescription>
            </Alert>
          )}
        </>
      )}
    </div>
  )
}
