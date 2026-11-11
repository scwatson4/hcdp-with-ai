import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AdminJourneys, { duration } from './AdminJourneys'

// OS41: the admin Journeys page — behind the admin key, each visit a card that opens into its timeline.
const DATA = {
  recording: true, retention_days: 90, days: 7,
  totals: { visits: 2, with_ask: 1, asks: 2, dead_ends: 1, downloads: 1, with_download: 1 },
  top_questions: [{ text: 'rainfall map for kauai', count: 1 }], top_destinations: [{ to: '/viewer/rainfall/day/2026-09-07/kauai', count: 1 }],
  visits: [
    { visit: 'a'.repeat(32), start: '2026-11-11T20:00:00.000Z', end: '2026-11-11T20:04:00.000Z', device: 'phone', count: 5, pages: 2, asks: 2, downloads: 1, dead_ends: 1, events: [
      { at: '2026-11-11T20:00:00.000Z', type: 'page', path: '/' },
      { at: '2026-11-11T20:00:05.000Z', type: 'ask', path: '/', text: 'rainfall map for Kauai', via: 'voice' },
      { at: '2026-11-11T20:00:07.000Z', type: 'answer', path: '/', to: '/viewer/rainfall/day/2026-09-07/kauai', intent: 'navigate', ms: 2100 },
      { at: '2026-11-11T20:01:00.000Z', type: 'download', path: '/viewer/rainfall/day/2026-09-07/kauai', what: 'GeoTIFF' },
      { at: '2026-11-11T20:04:00.000Z', type: 'ask', path: '/viewer/rainfall/day/2026-09-07/kauai', text: 'wettest place', dead: 'Left before the answer' },
    ] },
    { visit: 'b'.repeat(32), start: '2026-11-11T19:00:00.000Z', end: '2026-11-11T19:00:30.000Z', device: 'wide', count: 1, pages: 1, asks: 0, downloads: 0, dead_ends: 0, events: [{ at: '2026-11-11T19:00:00.000Z', type: 'page', path: '/about' }] },
  ],
}
let calls
const reply = (status, body) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body), blob: () => Promise.resolve(new Blob(['x'])) })
beforeEach(() => { calls = []; window.sessionStorage.clear() })
afterEach(() => { vi.unstubAllGlobals() })
const mount = () => render(<MemoryRouter initialEntries={['/admin/journeys']}><AdminJourneys /></MemoryRouter>)
const settle = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }

describe('the Journeys page', () => {
  it('asks for the admin key, then lists the visits with totals; a card opens into its timeline with the dead end marked', async () => {
    vi.stubGlobal('fetch', vi.fn((url, init) => { calls.push({ url, key: init?.headers?.['X-Admin-Key'] }); return reply(200, DATA) }))
    mount()
    expect(screen.getByTestId('journeys-key-form')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('journeys-key'), { target: { value: 'k-test' } })
    await act(async () => { fireEvent.submit(screen.getByTestId('journeys-key-form')) })
    await settle()
    expect(calls.at(-1)).toEqual({ url: '/api/admin/journeys?days=7', key: 'k-test' })
    expect(screen.getByTestId('journeys-totals')).toHaveTextContent('2 visits · 1 with a question · 2 questions · 1 dead end · 1 download · kept 90 days')
    expect(screen.getByTestId('journeys-top-questions')).toHaveTextContent('rainfall map for kauai')
    const cards = screen.getAllByTestId('journey-visit')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAttribute('data-dead', 'true')
    expect(cards[0]).toHaveTextContent('4 min · phone')
    const toggle = within(cards[0]).getByTestId('journey-toggle')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const rows = within(cards[0]).getAllByTestId('journey-event')
    expect(rows.map((r) => r.dataset.type)).toEqual(['page', 'ask', 'answer', 'download', 'ask'])
    expect(rows[1]).toHaveTextContent('Asked rainfall map for Kauai · spoken')
    expect(rows[2]).toHaveTextContent('Ask AI sent to /viewer/rainfall/day/2026-09-07/kauai · 2.1 s')
    expect(rows[3]).toHaveTextContent('Downloaded GeoTIFF')
    expect(within(rows[4]).getByTestId('journey-dead')).toHaveTextContent('Dead end: Left before the answer')
    fireEvent.click(screen.getByTestId('journeys-dead-only'))
    await settle()
    expect(calls.at(-1).url).toBe('/api/admin/journeys?days=7&dead=1')
  })

  it('says Not authorised for a wrong key and that recording is off when it is', async () => {
    vi.stubGlobal('fetch', vi.fn(() => reply(401, {})))
    mount()
    fireEvent.change(screen.getByTestId('journeys-key'), { target: { value: 'wrong' } })
    await act(async () => { fireEvent.submit(screen.getByTestId('journeys-key-form')) })
    await settle()
    expect(screen.getByTestId('journeys-unauthorised')).toHaveTextContent('Not authorised')
    vi.stubGlobal('fetch', vi.fn(() => reply(200, { ...DATA, recording: false, visits: [] })))
    fireEvent.change(screen.getByTestId('journeys-key'), { target: { value: 'k-test' } })
    await act(async () => { fireEvent.submit(screen.getByTestId('journeys-key-form')) })
    await settle()
    expect(screen.getByTestId('journeys-off')).toHaveTextContent('Recording is off')
    expect(screen.getByTestId('journeys-empty')).toBeInTheDocument()
  })

  it('writes durations plainly', () => {
    expect(duration('2026-11-11T20:00:00Z', '2026-11-11T20:00:42Z')).toBe('42 s')
    expect(duration('2026-11-11T20:00:00Z', '2026-11-11T21:05:00Z')).toBe('1 h 5 min')
  })
})
