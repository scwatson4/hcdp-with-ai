import React from 'react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, within, fireEvent, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { SummaryBlock, citedSources } from './AISummary'

// UI7 A (11 Nov, "Three tidy rows"): open, the overview is three rows: the label with only the cited sources beside it,
// the sentences in dark type, a small "Show more" with the thumbs beside it. Closed, a 44 px strip.
const A = { title: 'Extreme Events', url: 'https://www.hawaii.edu/climate-data-portal/extreme-events/' }
const B = { title: 'Hurricane Nolo report', url: 'https://www.hawaii.edu/climate-data-portal/hurricane-nolo/' }
const C = { title: 'Kona Low storm #1 viewer', url: 'https://www.hawaii.edu/climate-data-portal/kona-low-1/' }
const summary = (over = {}) => ({
  id: 's1', path: '/extreme-events', status: 'ready', page: true,
  chunks: ['This page lists HCDP storm reports.', 'You can open reports for **Hurricane Nolo**.'], cites: [[], [3]],
  more: ['Each report has maps.'], moreCites: [[1]], sources: [A, B, C], followups: ['Open the Nolo report'], alternatives: [], ...over,
})
const mount = (s, open = true) => render(<MemoryRouter><SummaryBlock summary={s} open={open} onToggle={() => {}} /></MemoryRouter>)

beforeEach(() => { window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
afterEach(() => cleanup())

describe('citedSources', () => {
  it('keeps only the sources a sentence cites (shown or "more"), in order, numbered again from 1', () => {
    const { list, number } = citedSources([A, B, C], [[], [3]], [[1]])
    expect(list.map((x) => [x.n, x.source.title])).toEqual([[1, 'Extreme Events'], [2, 'Kona Low storm #1 viewer']])
    expect([...number.entries()]).toEqual([[1, 1], [3, 2]])
    expect(citedSources([A], [[]], []).list).toEqual([])
    expect(citedSources([A], [[4]], []).list).toEqual([])   // a cite past the list counts for nothing
  })
})

describe('the open overview in three rows', () => {
  it('row one: the toggle with the cited sources beside it; an uncited source is not listed', () => {
    mount(summary())
    const header = screen.getByTestId('ai-summary-header')
    const sources = within(header).getByTestId('ai-summary-sources')
    expect(header.className).toContain('flex-wrap')
    expect(sources).toHaveTextContent('From HCDP:')
    const links = within(sources).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([A.url, C.url])
    expect(links[0]).toHaveTextContent('¹ Extreme Events')
    expect(links[1]).toHaveTextContent('² Kona Low storm #1 viewer')
    expect(sources).not.toHaveTextContent('Hurricane Nolo report')
  })

  it('row two: the sentences in dark type, their superscripts renumbered to match the list', () => {
    mount(summary())
    const text = screen.getByTestId('ai-summary-text')
    expect(text.className).toContain('text-foreground')
    const chunks = screen.getAllByTestId('ai-summary-chunk')
    expect(within(chunks[1]).getByTestId('ai-summary-cite')).toHaveTextContent('²')
    expect(within(chunks[1]).getByTestId('ai-summary-cite')).toHaveAttribute('href', C.url)
    fireEvent.click(screen.getByTestId('ai-summary-toggle'))
    expect(within(screen.getByTestId('ai-summary-more')).getByTestId('ai-summary-cite')).toHaveTextContent('¹')
  })

  it('row three: a small "Show more" (not full width) on one row with the thumbs and "Wrong page?"', () => {
    render(<MemoryRouter><SummaryBlock summary={summary({ page: false, alternatives: [{ title: 'Access Data', url: '/data' }] })} open onToggle={() => {}} reportWrongPage={() => {}} /></MemoryRouter>)
    const footer = screen.getByTestId('ai-summary-footer')
    const more = within(footer).getByTestId('ai-summary-toggle')
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(more.className).not.toContain('w-full')
    expect(more.className).toContain('h-[30px]')
    expect(within(footer).getByTestId('wrong-page-link')).toBeInTheDocument()
    expect(footer.className).toContain('flex')
  })

  it('no sources cited: no "From HCDP" line at all', () => {
    mount(summary({ cites: [[], []], moreCites: [[]] }))
    expect(screen.queryByTestId('ai-summary-sources')).toBeNull()
  })

  it('closed: the header alone, no sources and no footer', () => {
    mount(summary(), false)
    expect(screen.getByTestId('ai-summary')).toHaveAttribute('data-open', 'false')
    expect(screen.queryByTestId('ai-summary-sources')).toBeNull()
    expect(screen.queryByTestId('ai-summary-footer')).toBeNull()
  })
})

describe('the closed strip is 44 px', () => {
  it('portal.css pads a closed overview 8 + 8 around its 28 px header, and 0 on touch screens (the header is the 44 px target)', () => {
    const css = readFileSync(join(__dirname, '../portal/portal.css'), 'utf8')
    expect(css).toMatch(/\.hcdp-mirror-overview:has\(> \.hcdp-ai-summary\[data-open="false"\]\),\s*\.hcdp-embed-overview:has\(> \.hcdp-ai-summary\[data-open="false"\]\) \{ padding-top: 8px; padding-bottom: 8px; \}/)
    expect(css).toMatch(/@media \(pointer: coarse\) \{\s*\.hcdp-mirror-overview:has[^}]*padding-top: 0; padding-bottom: 0; \}/)
  })
})
