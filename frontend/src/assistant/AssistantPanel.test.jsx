import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AssistantProvider, HOLD_MS } from './AssistantProvider'
import AssistantPanel, { HANDOFF_SENTENCE } from './AssistantPanel'

// OS65 (12 Nov 2026): the hand-off is one sentence with "Open here" as the link; no countdown.
const HREF = 'https://ai.example.org/?ask=Compare%20September&from=website'
const analysis = () => ({ ok: true, status: 200, json: () => Promise.resolve({ intent: 'analysis', reply: HANDOFF_SENTENCE, actions: [{ type: 'handoff', url: HREF }], alternatives: [] }) })

const renderBar = (path = '/') => render(<MemoryRouter initialEntries={[path]}><AssistantProvider><AssistantPanel bar /></AssistantProvider></MemoryRouter>)

const ask = async (question = 'Compare September 2026 rainfall on Kauaʻi with the 30-year normal') => {
  const input = screen.getByTestId('assistant-input')
  fireEvent.change(input, { target: { value: question } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await act(async () => { await vi.advanceTimersByTimeAsync(30) })
  await act(async () => { await vi.advanceTimersByTimeAsync(HOLD_MS) })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(analysis())))
  vi.spyOn(window, 'open').mockImplementation(() => ({ opener: 'x' }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('the ask field', () => {
  it('is a wrapper with the ring element (the border) and a borderless field inside', () => {
    renderBar()
    const wrap = screen.getByTestId('ask-field')
    expect(wrap.className).toContain('hcdp-ask')
    expect(wrap.className).not.toMatch(/border-border|bg-canvas/)
    expect(wrap.querySelector('.hcdp-ask-ring')).toHaveAttribute('aria-hidden', 'true')
    const field = wrap.querySelector('.hcdp-ask-field')
    expect(field).toContainElement(screen.getByTestId('assistant-input'))
    expect(field.className).not.toMatch(/border/)
  })

  it('wears the busy class (the comet) from send until the reply arrives', async () => {
    let resolve
    fetch.mockImplementation(() => new Promise((r) => { resolve = r }))
    renderBar()
    const wrap = screen.getByTestId('ask-field')
    expect(wrap.className).not.toContain('hcdp-ask-busy')
    expect(wrap).toHaveAttribute('data-busy', 'false')
    await ask()
    expect(wrap.className).toContain('hcdp-ask-busy')
    expect(wrap).toHaveAttribute('data-busy', 'true')
    await act(async () => { resolve(analysis()); await vi.advanceTimersByTimeAsync(10) })
    expect(wrap.className).not.toContain('hcdp-ask-busy')
    expect(wrap).toHaveAttribute('data-busy', 'false')
  })
})

describe('the hand-off (analysis replies, OS65)', () => {
  it('shows the card at once, with no wait line about opening the tool', async () => {
    renderBar()
    const input = screen.getByTestId('assistant-input')
    fireEvent.change(input, { target: { value: 'Compare September' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await act(async () => { await vi.advanceTimersByTimeAsync(30) })
    expect(screen.queryByTestId('landing-working')).toBeNull()
    expect(screen.getByTestId('handoff-reply')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Opening the AI data analysis tool/)
  })

  it('says exactly "This is better answered by our AI data analysis tool. Open here" with "Open here" the link', async () => {
    renderBar()
    await ask()
    expect(HANDOFF_SENTENCE).toBe('This is better answered by our AI data analysis tool. Open here')
    const bubble = screen.getByTestId('handoff-reply')
    expect(screen.getByTestId('handoff-sentence').textContent).toBe(HANDOFF_SENTENCE)
    const link = within(bubble).getByRole('link', { name: 'Open here' })
    expect(link).toHaveAttribute('href', HREF)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toMatch(/noopener/)
    expect(bubble.textContent.replace(' (opens in a new tab)', '')).toBe(HANDOFF_SENTENCE)
  })

  it('never counts down and never opens anything by itself', async () => {
    renderBar()
    await ask()
    await act(async () => { await vi.advanceTimersByTimeAsync(20000) })
    expect(window.open).not.toHaveBeenCalled()
    expect(screen.queryByTestId('handoff-countdown')).toBeNull()
    expect(screen.queryByTestId('handoff-stay')).toBeNull()
    expect(document.body.textContent).not.toMatch(/Opening in|Stay here|Opens in a new tab ·/)
  })

  it('builds the link with the question when the server sent none', async () => {
    fetch.mockImplementation(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ intent: 'analysis', reply: HANDOFF_SENTENCE, actions: [], alternatives: [] }) }))
    renderBar()
    await ask('Which island was wettest in August?')
    const href = screen.getByRole('link', { name: 'Open here' }).getAttribute('href')
    expect(href).toContain('ask=Which%20island%20was%20wettest%20in%20August%3F')
    expect(href).toContain('from=website')
  })

  it('shows no other pages under the sentence, even when the server suggested some', async () => {
    fetch.mockImplementation(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ intent: 'analysis', reply: HANDOFF_SENTENCE, actions: [{ type: 'handoff', url: HREF }], alternatives: [{ title: 'September 2026 Monthly Climate Summary', url: '/climate-summary', why: 'the month' }] }) }))
    renderBar()
    await ask()
    expect(screen.queryByText(/September 2026 Monthly Climate Summary/)).toBeNull()
  })

  it('every analysis reply keeps its own link', async () => {
    renderBar()
    await ask('first')
    await ask('second')
    expect(screen.getAllByTestId('handoff-reply')).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: 'Open here' })).toHaveLength(2)
  })
})
