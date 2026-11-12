import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Download, Eye, Loader2, Sparkles } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { prefersReducedMotion } from '../assistant/AssistantProvider'
import { STAGE_TEXT, planWithStages, prefillFromPlan } from './planApi'
import DownloadDrawer from './DownloadDrawer'

// The AI line at the top of the Export Data page (gallery D1 D, 13 Oct; on /data/export since 18 Oct, when Access Data became
// its two tiles): one field, "Describe the data you are looking for", and Prepare. The sentence goes through the same
// planner as the drawer; the plan's product, period, dates, extents and files pre-tick the Export form below (onPrefill),
// "Visualize" opens the viewer on the plan's primary map, and "Prepare the full package with AI" opens the drawer on the
// same plan (no second planner call).
// 12 Nov 2026 (the owner): this is the page's only ask box (the docked Ask AI bar is not shown on /data/export). While it
// works it says "Determining what data you need..." and then "Preparing your data...", as the server starts each stage;
// then how the request was read. Under the reading: two requests one click away and a sentence with a blank to fill in
// ("Give me ____ for Big Island"), each of which runs as a new request.
export const ACCESS_PLACEHOLDER = 'Describe the data you are looking for'

/** "Determining what data you need..." / "Preparing your data...": the line shown while a plan is made. */
export function PlanStageLine({ stage, className, testid = 'plan-stage' }) {
  return (
    <p className={cn('flex items-center gap-2 text-sm text-subtle', className)} role="status" data-testid={testid} data-stage={stage}>
      <span className="hcdp-comet-ring hcdp-comet-ring-sm" aria-hidden="true" />{STAGE_TEXT[stage] || STAGE_TEXT.determining}
    </p>
  )
}

const CHIP = 'inline-flex min-h-9 max-w-full items-center rounded-full border border-border bg-card px-3 py-1 text-left text-[13px] text-foreground hover:border-border-strong hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [@media(pointer:coarse)]:min-h-11'

/** "Give me ____ for Big Island": a sentence with a blank; Enter (or the arrow) sends the whole sentence. */
export function FillInRequest({ fill, onSubmit, disabled = false }) {
  const [text, setText] = useState('')
  const before = (fill?.before || 'Give me').trim()
  const after = (fill?.after || '').trim()
  const whole = [before, text.trim(), after].filter(Boolean).join(' ')
  const label = `${before} … ${after}`.trim()
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && !disabled) { onSubmit(whole); setText('') } }}
      className={cn(CHIP, 'gap-1.5 py-0.5 pr-1 focus-within:border-border-strong max-sm:w-full')} data-testid="access-ai-fill">
      <span className="shrink-0">{before}</span>
      <input value={text} onChange={(e) => setText(e.target.value.slice(0, 200))} aria-label={`${label}: type what you want`} placeholder="type what you want" autoComplete="off" disabled={disabled}
        className="h-7 w-44 min-w-0 flex-1 border-0 border-b border-border-strong bg-transparent px-0.5 text-[13px] placeholder:text-subtle focus-visible:border-foreground focus-visible:outline-none max-sm:text-[16px]" data-testid="access-ai-fill-input" />
      {after && <span className="shrink-0">{after}</span>}
      <button type="submit" disabled={!text.trim() || disabled} aria-label={`Prepare: ${whole}`} data-testid="access-ai-fill-go"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-subtle hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9">
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </form>
  )
}

export default function AccessDataLine({ onPrefill, className }) {
  const { pathname } = useLocation()
  const [text, setText] = useState('')
  const [state, setState] = useState({ kind: 'idle' })   // idle | working | ready | error
  const [stage, setStage] = useState('determining')
  const [drawer, setDrawer] = useState(false)
  const working = state.kind === 'working'
  const run = async (request) => {
    const ask = String(request || '').trim().slice(0, 500)
    if (!ask || working) return
    setText(ask)
    setState({ kind: 'working', ask })
    try {
      const plan = await planWithStages({ ask, context: { path: pathname } }, setStage, prefersReducedMotion() ? { minMs: 0 } : undefined)
      const prefill = prefillFromPlan(plan)
      setState({ kind: 'ready', ask, plan, prefill })
      if (prefill) onPrefill?.({ ...prefill, key: Date.now(), ask })
    } catch (err) {
      setState({ kind: 'error', ask, message: err.message })
    }
  }
  const submit = (e) => { e?.preventDefault(); run(text) }
  // The panel's "Confirm the data you are requesting": an edited description re-plans there; the reading here and the
  // Export form below follow the confirmed plan, so the page and the panel never disagree.
  const adopt = (plan) => {
    const prefill = prefillFromPlan(plan)
    setState((s) => ({ ...s, kind: 'ready', plan, prefill }))
    if (prefill) onPrefill?.({ ...prefill, key: Date.now(), ask: plan.ask })
  }
  const next = state.kind === 'ready' ? { followups: (state.plan.followups || []).filter((f) => typeof f === 'string' && f.trim()), fill: state.plan.fill || null } : null
  return (
    <section aria-label="Describe the data you are looking for" data-testid="access-ai-line" className={cn('relative rounded-lg border border-border bg-card p-3 pl-5 shadow-sm', className)}>
      <span aria-hidden="true" className="hcdp-ai-summary-rule" />
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <input value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} placeholder={ACCESS_PLACEHOLDER} aria-label={ACCESS_PLACEHOLDER} autoComplete="off"
          className="h-10 min-w-0 flex-1 rounded-md border border-border bg-canvas px-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 [@media(pointer:coarse)]:h-11" data-testid="access-ai-input" />
        <Button type="submit" disabled={!text.trim() || working} className="[@media(pointer:coarse)]:h-11" data-testid="access-ai-prepare">
          {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />} Prepare
        </Button>
      </form>
      {working && <PlanStageLine stage={stage} className="mt-2" testid="access-ai-working" />}
      {state.kind === 'error' && (
        <Alert variant="destructive" className="mt-2" data-testid="access-ai-error">
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{state.message} The Export form below still works by hand.</AlertDescription>
        </Alert>
      )}
      {state.kind === 'ready' && (
        <div className="mt-3 space-y-2" data-testid="access-ai-result">
          <p className="text-sm leading-relaxed" data-testid="access-ai-reading">{state.plan.reading}</p>
          <p className="text-xs text-subtle" data-testid="access-ai-ticked">{state.prefill ? 'The Export form below is ticked to match. Change anything, then download.' : 'Nothing in the Export form matches this; it packages rainfall and temperature maps and their station data.'}</p>
          <div className="flex flex-wrap gap-2">
            {state.plan.primary_view && (
              <Button asChild variant="outline" size="sm"><Link to={state.plan.primary_view} data-testid="access-ai-visualize"><Eye className="h-3.5 w-3.5" aria-hidden="true" />Visualize</Link></Button>
            )}
            {state.plan.items?.some((i) => i.group !== 'report') && (
              <Button size="sm" onClick={() => setDrawer(true)} data-testid="access-ai-package"><Download className="h-3.5 w-3.5" aria-hidden="true" />Prepare the full package with AI</Button>
            )}
          </div>
          {(next.followups.length > 0 || next.fill) && (
            <div className="flex flex-wrap items-center gap-2 pt-1" role="group" aria-label="Suggestions" data-testid="access-ai-next">
              {next.followups.map((f) => (
                <button key={f} type="button" className={CHIP} onClick={() => run(f)} data-testid="access-ai-followup">{f}</button>
              ))}
              {next.fill && <FillInRequest fill={next.fill} onSubmit={run} />}
            </div>
          )}
        </div>
      )}
      <DownloadDrawer open={drawer} onOpenChange={setDrawer} ask={state.ask || text} context={{ path: pathname }} initialPlan={state.plan || null} onPlanChange={adopt} />
    </section>
  )
}
