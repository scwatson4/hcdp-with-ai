import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { AssistantProvider, useAssistant } from './AssistantProvider'
import AssistantBar from './AssistantBar'
import SiteHeader from '../components/SiteHeader'
import { ThemeProvider } from '../components/ThemeProvider'
import { TooltipProvider } from '../components/ui/tooltip'
import { PageShell } from '../pages/content/PageShell'
import PaperList, { FIRST_ROWS, LIBRARY_ASKS, cleanPapers, shortAuthors, sortPapers } from './PaperList'

// FB3 C (12 Nov 2026): a paper request lists the matching papers under the Ask AI bar, most relevant first, with a
// "Newest first" switch, and ends with the link to the publications list.
const row = (i, year, extra = {}) => ({ key: `K${i}`, title: `Paper ${i}`, authors: `Author ${i}`, year: String(year), venue: 'Journal of Climate', doi: `10.1175/p${i}`, url: `https://doi.org/10.1175/p${i}`, why: `The title mentions trade wind inversion.`, score: 10 - i, ...extra })
const PAPERS = { topic: 'trade wind inversion', total: 7, library: '/library', archive: 753, items: [row(1, 2007), row(2, 2016), row(3, 1999), row(4, 2020), row(5, ''), row(6, 2011), row(7, 2024)] }
const REPLY = { intent: 'papers', reply: '7 papers in the HCDP Library match “trade wind inversion”.', actions: [], alternatives: [], minimize: false, papers: PAPERS }
const json = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) })
const titles = () => screen.getAllByTestId('paper-title').map((n) => n.textContent.replace(' (opens in a new tab)', ''))

describe('PaperList', () => {
  const wrap = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)
  it('shows the first rows by relevance with authors, year, venue, DOI and the reason', () => {
    wrap(<PaperList papers={PAPERS} />)
    expect(titles()).toEqual(['Paper 1', 'Paper 2', 'Paper 3', 'Paper 4', 'Paper 5'])
    expect(FIRST_ROWS).toBe(5)
    const first = screen.getAllByTestId('paper-row')[0]
    expect(within(first).getByTestId('paper-meta').textContent).toBe('Author 1 · 2007 · Journal of Climate · doi:10.1175/p1 (opens in a new tab)')
    expect(within(first).getByTestId('paper-doi').getAttribute('href')).toBe('https://doi.org/10.1175/p1')
    expect(within(first).getByTestId('paper-why').textContent).toBe('The title mentions trade wind inversion.')
    expect(screen.getByTestId('paper-order').textContent).toBe('Most relevant first')
    expect(screen.getByTestId('paper-library').getAttribute('href')).toBe('/library')
    expect(screen.getByTestId('paper-library').textContent).toBe('All publications in the Library')
  })
  it('the switch sorts newest first, undated last, and back', () => {
    wrap(<PaperList papers={PAPERS} />)
    const sw = screen.getByTestId('paper-sort')
    expect(sw.getAttribute('role')).toBe('switch'); expect(sw.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(sw)
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('paper-order').textContent).toBe('By year')
    expect(titles()).toEqual(['Paper 7', 'Paper 4', 'Paper 2', 'Paper 6', 'Paper 1'])
    fireEvent.click(screen.getByTestId('paper-more'))
    expect(titles()).toEqual(['Paper 7', 'Paper 4', 'Paper 2', 'Paper 6', 'Paper 1', 'Paper 3', 'Paper 5'])
    fireEvent.click(sw)
    expect(titles()[0]).toBe('Paper 1')
  })
  it('"Show 2 more" opens the rest and says so with aria-expanded', () => {
    wrap(<PaperList papers={PAPERS} />)
    const more = screen.getByTestId('paper-more')
    expect(more.textContent).toBe('Show 2 more'); expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(screen.getAllByTestId('paper-row')).toHaveLength(7)
    expect(more.getAttribute('aria-expanded')).toBe('true'); expect(more.textContent).toBe('Show fewer')
  })
  it('an empty result keeps only the Library link; unsafe links are dropped', () => {
    wrap(<PaperList papers={{ topic: 'x', total: 0, items: [], library: '/library' }} />)
    expect(screen.queryByTestId('paper-row')).toBeNull(); expect(screen.queryByTestId('paper-sort')).toBeNull()
    expect(screen.getByTestId('paper-library')).toBeTruthy()
    const c = cleanPapers({ items: [{ title: 'T', url: 'javascript:alert(1)', doi: 'nope' }], library: 'https://evil.example' })
    expect(c.items[0].url).toBe(''); expect(c.items[0].doi).toBe(''); expect(c.library).toBe('/library')
  })
  it('long author lists are shortened to the first author et al.', () => {
    expect(shortAuthors('Cao, G.; Giambelluca, T. W.; Stevens, D. E.')).toBe('Cao, G. et al.')
    expect(shortAuthors('Cao, G.; Giambelluca, T. W.')).toBe('Cao, G.; Giambelluca, T. W.')
    expect(shortAuthors('')).toBe('')
  })
  it('sortPapers keeps the relevance order for ties', () => {
    expect(sortPapers([row(1, 2020), row(2, 2020), row(3, 2021)], true).map((x) => x.key)).toEqual(['K3', 'K1', 'K2'])
    expect(sortPapers([row(1, 2020), row(2, 2021)], false).map((x) => x.key)).toEqual(['K1', 'K2'])
  })
})

describe('paper requests from the docked Ask AI bar', () => {
  let replies
  function Page() { return <PageShell title="Page"><p>body</p></PageShell> }
  function Probe() { const a = useAssistant(); return <span data-testid="probe">{JSON.stringify(a.followupsFor('/library') || null)}</span> }
  function Shell() { return <><SiteHeader /><AssistantBar /><Probe /><Outlet /></> }
  const renderApp = (path = '/data') => render(
    <ThemeProvider><TooltipProvider><MemoryRouter initialEntries={[path]}><AssistantProvider>
      <Routes><Route element={<Shell />}><Route path="*" element={<Page />} /></Route></Routes>
    </AssistantProvider></MemoryRouter></TooltipProvider></ThemeProvider>,
  )
  const tick = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
  const ask = async (q) => { const input = screen.getAllByTestId('assistant-input')[0]; fireEvent.change(input, { target: { value: q } }); fireEvent.keyDown(input, { key: 'Enter' }); await tick(30) }
  beforeEach(() => {
    vi.useFakeTimers(); replies = []
    vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve(json(url === '/api/navigate' ? replies.shift() : { items: [] }))))
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

  it('lists the papers under the bar on any page and asks for no page overview', async () => {
    replies.push(REPLY)
    renderApp('/data')
    await ask('Find papers about the trade wind inversion')
    await tick(2000)
    expect(screen.getAllByText('7 papers in the HCDP Library match “trade wind inversion”.').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('paper-list').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('paper-row').length).toBeGreaterThanOrEqual(5)
    expect(fetch.mock.calls.some(([u]) => u === '/api/summary')).toBe(false)
  })
  it('the Library page suggests paper searches worded like a person would ask', () => {
    renderApp('/data')
    expect(JSON.parse(screen.getByTestId('probe').textContent)).toEqual(LIBRARY_ASKS)
    for (const q of LIBRARY_ASKS) expect(q).not.toMatch(/—/)
  })
})
