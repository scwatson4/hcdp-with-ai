import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip'
import { Badge } from '../components/ui/badge'
import { cn } from '../lib/utils'

// P3 A (11 Nov 2026, "three kinds of content"): what HCDP publishes carries no mark; a number this site works out from
// HCDP's data carries this small grey "computed" tag, whose hover (or keyboard focus) says how and when it was worked
// out; text written by AI sits under "AI Overview" and in Ask AI's answers. The About page says so in one line.
export const CONTENT_KINDS_LINE = 'Three kinds of content on this site: what HCDP publishes, with no mark; numbers this site works out from HCDP data, tagged “computed”; and text written by AI, under “AI Overview” and in Ask AI answers.'

export default function ComputedTag({ label = 'computed', how, className, testid = 'computed-tag' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="shrink-0 whitespace-nowrap rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${label}: ${how}`} data-testid={testid}>
          <Badge variant="muted" className={cn('cursor-help px-1.5 py-0 text-[12px] font-normal', className)}>{label}</Badge>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[18rem] text-[12px] leading-snug" data-testid={`${testid}-how`}>{how}</TooltipContent>
    </Tooltip>
  )
}

/** The About page's one line (rendered under HCDP's copy, as this site's own note). */
export function ContentKinds() {
  return <p className="hcdp-mirror-container hcdp-mirror-copied" data-testid="content-kinds">{CONTENT_KINDS_LINE}</p>
}
