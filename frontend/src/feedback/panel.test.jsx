import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, within } from '@testing-library/react'
import { FEEDBACK_KEY, NAME_KEY } from './reviewer'
import { click, posts, renderApp, setup, state, teardown, tick } from './harness.test-utils'

// F3 A + F4 A: the panel's "My feedback" and "Others", and the rename. RG1 A (11 Nov 2026): "My feedback" and the rename
// follow this browser's feedback key (a header, never the address); "Others" shows names and words only to the admin.
const MINE = [
  { id: '1'.repeat(32), created_at: '2026-10-13T20:05:00.000Z', kind: 'selection', rating: null, feature: 'page', page_path: '/data', page_title: 'Access Data', quote: 'HCDP was founded in 2019',
    ask: null, reply: null, overview_id: null, wanted: null, text: 'The year is wrong — 2020.', reviewer_name: 'Ikaika', status: 'fixed', title: 'The year is wrong — 2020.' },
  { id: '2'.repeat(32), created_at: '2026-10-13T19:00:00.000Z', kind: 'thumbs', rating: 'up', feature: 'answer', page_path: '/mesonet', quote: null, text: null, reviewer_name: 'Ikaika', status: 'new', title: 'Thumbs up on an AI answer' },
]
const OTHERS = [
  { id: '3'.repeat(32), created_at: '2026-10-13T18:00:00.000Z', kind: 'tab', rating: null, feature: 'viewer', page_path: '/viewer/rainfall/day/2026-09-07/kauai', title: 'Feedback on Visualize Data', status: 'reviewed' },
  { id: '4'.repeat(32), created_at: '2026-10-13T17:00:00.000Z', kind: 'wrong_page', rating: null, feature: 'navigation', page_path: '/data', title: 'Wrong page, wanted Access Data', status: 'new' },
]
beforeEach(() => { setup(); state.mine = MINE; state.others = OTHERS })
afterEach(teardown)

const gets = (prefix) => state.calls.filter((c) => c.url.startsWith(prefix))

describe('My feedback and Others', () => {
  it('"My feedback" lists the items sent under this browser’s name with their status; a tap goes to the page', async () => {
    window.localStorage.setItem(NAME_KEY, 'Ikaika')
    renderApp('/mesonet')
    await click(screen.getByTestId('feedback-tab'))
    await click(screen.getByTestId('feedback-view-mine'))
    const panel = screen.getByTestId('feedback-panel')
    expect(panel).toHaveAttribute('data-view', 'mine')
    expect(within(panel).getByTestId('feedback-panel-title')).toHaveTextContent('My feedback')
    const call = gets('/api/feedback/mine').at(-1)
    expect(call.url).toBe('/api/feedback/mine')                                         // no name in the address
    expect(call.headers['X-Feedback-Key']).toMatch(/^[0-9a-f]{32}$/)
    expect(call.headers['X-Feedback-Key']).toBe(window.localStorage.getItem(FEEDBACK_KEY))  // the same key every time
    expect(within(panel).getByTestId('reviewer-name')).toHaveTextContent('Ikaika')
    const items = within(panel).getAllByTestId('mine-item')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('“HCDP was founded in 2019”')
    expect(items[0]).toHaveTextContent('The year is wrong — 2020.')
    expect(within(items[0]).getByTestId('status-chip')).toHaveTextContent('Fixed')
    expect(items[0]).toHaveTextContent('A page'); expect(items[0]).toHaveTextContent('/data')
    expect(within(items[1]).getByTestId('status-chip')).toHaveTextContent('New')
    await click(items[0])
    expect(screen.getByTestId('probe')).toHaveTextContent('/data')
    expect(screen.queryByTestId('feedback-panel')).toBeNull()
  })

  it('"Others" shows everyone else’s kind of feedback and status, never a name, and sends no admin key without one', async () => {
    window.localStorage.setItem(NAME_KEY, 'Ikaika')
    renderApp('/data')
    await click(screen.getByTestId('feedback-tab'))
    await click(screen.getByTestId('feedback-view-others'))
    const panel = screen.getByTestId('feedback-panel')
    const call = gets('/api/feedback/others').at(-1)
    expect(call.url).toBe('/api/feedback/others')
    expect(call.headers['X-Admin-Key']).toBeUndefined()
    const items = within(panel).getAllByTestId('others-item')
    expect(items.map((i) => within(i).getByTestId('item-title').textContent)).toEqual(['Feedback on Visualize Data', 'Wrong page, wanted Access Data'])
    expect(items.map((i) => within(i).getByTestId('status-chip').textContent)).toEqual(['Reviewed', 'New'])
    expect(panel).toHaveTextContent('Feedback given by other team members')
    expect(within(panel).queryByTestId('reviewer-line')).toBeNull()
    expect(within(panel).queryByTestId('others-admin')).toBeNull()
    expect(within(panel).queryAllByTestId('item-reviewer')).toHaveLength(0)
  })

  it('with the admin key open in this tab, "Others" sends it and shows the names and words', async () => {
    window.sessionStorage.setItem('hcdp-admin-key', 'k-test')
    state.othersAdmin = true
    state.others = [{ ...OTHERS[0], title: 'The legend hides the compass on my phone.', reviewer_name: 'Leilani' }]
    renderApp('/data')
    await click(screen.getByTestId('feedback-tab'))
    await click(screen.getByTestId('feedback-view-others'))
    const panel = screen.getByTestId('feedback-panel')
    expect(gets('/api/feedback/others').at(-1).headers['X-Admin-Key']).toBe('k-test')
    expect(within(panel).getByTestId('others-admin')).toBeInTheDocument()
    expect(within(panel).getByTestId('item-reviewer')).toHaveTextContent('Leilani')
    expect(within(panel).getByTestId('item-title')).toHaveTextContent('The legend hides the compass on my phone.')
  })

  it('the name can be changed there; earlier feedback follows it (rename), and the browser remembers the new one', async () => {
    window.localStorage.setItem(NAME_KEY, 'Ikaika')
    renderApp('/data')
    await click(screen.getByTestId('feedback-tab'))
    await click(screen.getByTestId('feedback-view-mine'))
    await click(screen.getByTestId('reviewer-rename'))
    const input = screen.getByTestId('reviewer-input')
    expect(input).toHaveValue('Ikaika')
    fireEvent.change(input, { target: { value: 'Ikaika K.' } })
    await click(screen.getByTestId('reviewer-save'))
    const rename = state.calls.find((c) => c.url === '/api/feedback/rename')
    expect(rename.body).toEqual({ to: 'Ikaika K.' })                                      // the key says whose items; no old name sent
    expect(rename.headers['X-Feedback-Key']).toMatch(/^[0-9a-f]{32}$/)
    expect(window.localStorage.getItem(NAME_KEY)).toBe('Ikaika K.')
    expect(screen.getByTestId('reviewer-name')).toHaveTextContent('Ikaika K.')
    expect(gets('/api/feedback/mine').at(-1).url).toBe('/api/feedback/mine')
    // the composer uses the new name too
    await click(screen.getByTestId('feedback-view-compose'))
    expect(screen.getByTestId('composer-name')).toHaveValue('Ikaika K.')
  })

  it('without a name, "My feedback" still lists this browser’s items and shows the name form (no rename for a first name)', async () => {
    state.mine = []
    renderApp('/data')
    await click(screen.getByTestId('feedback-tab'))
    await click(screen.getByTestId('feedback-view-mine'))
    expect(screen.getByTestId('mine-count')).toHaveTextContent('Entries (0)')
    expect(gets('/api/feedback/mine')).toHaveLength(1)
    fireEvent.change(screen.getByTestId('reviewer-input'), { target: { value: 'Leilani' } })
    await click(screen.getByTestId('reviewer-save'))
    expect(state.calls.some((c) => c.url === '/api/feedback/rename')).toBe(false)
    expect(window.localStorage.getItem(NAME_KEY)).toBe('Leilani')
    expect(gets('/api/feedback/mine').at(-1).url).toBe('/api/feedback/mine')
  })

  it('after a send, the toast’s "My feedback" opens the list', async () => {
    window.localStorage.setItem(NAME_KEY, 'Ikaika')
    renderApp('/data')
    await click(screen.getByTestId('feedback-tab'))
    fireEvent.change(screen.getByTestId('composer-text'), { target: { value: 'Nice page.' } })
    await click(screen.getByTestId('composer-send'))
    expect(posts()).toHaveLength(1)
    await click(screen.getByTestId('feedback-toast-action'))
    expect(screen.getByTestId('feedback-panel')).toHaveAttribute('data-view', 'mine')
    await tick(10)
    expect(screen.getAllByTestId('mine-item')).toHaveLength(2)
  })
})
