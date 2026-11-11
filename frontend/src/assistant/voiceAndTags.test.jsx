import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AssistantProvider } from './AssistantProvider'
import { AskBar, EXAMPLES, EXAMPLE_TAGS } from './AssistantPanel'

// QB-Q7 B (the mic in the bar) and QB-Q12 B (a one-word tag before each example), both 11 Nov 2026.
const tick = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const mount = (docked = false) => render(<MemoryRouter initialEntries={[docked ? '/data' : '/']}><AssistantProvider><AskBar docked={docked} /></AssistantProvider></MemoryRouter>)
let recs, calls
class FakeRecognition {
  constructor() { recs.push(this); this.started = false }
  start() { this.started = true }
  stop() { this.onend?.() }
  abort() { this.onend?.() }
  say(t, final = false) { this.onresult?.({ results: [Object.assign([{ transcript: t }], { isFinal: final })] }) }
}
beforeEach(() => {
  vi.useFakeTimers()
  recs = []; calls = []
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('fetch', vi.fn((url, init) => { calls.push({ url, body: init?.body ? JSON.parse(init.body) : null }); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ intent: 'info', reply: 'ok', actions: [], alternatives: [] }) }) }))
})
afterEach(() => { delete window.webkitSpeechRecognition; vi.unstubAllGlobals(); vi.useRealTimers() })

describe('voice input (QB-Q7 B)', () => {
  it('shows no mic where the browser has no speech recognition', () => {
    mount()
    expect(screen.queryByTestId('ask-mic')).toBeNull()
  })

  it('a tap listens with a red ring, the words type themselves in, and a pause sends them', async () => {
    window.webkitSpeechRecognition = FakeRecognition
    mount()
    const mic = screen.getByTestId('ask-mic')
    expect(mic).toHaveAttribute('aria-label', 'Speak your question')
    expect(mic).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(mic)
    expect(recs).toHaveLength(1); expect(recs[0].started).toBe(true); expect(recs[0].lang).toBe('en-US')
    expect(screen.getByTestId('ask-mic')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('ask-mic').className).toContain('hcdp-mic-live')
    expect(screen.getByTestId('assistant-input')).toHaveAttribute('placeholder', 'Listening…')
    expect(screen.queryByTestId('composer-ghost')).toBeNull()                        // no example while listening
    act(() => recs[0].say('is it raining in Hilo'))
    expect(screen.getByTestId('assistant-input')).toHaveValue('is it raining in Hilo')
    act(() => recs[0].say('is it raining in Hilo right now', true))
    await act(async () => { recs[0].onend() })                                       // the pause
    await tick(20)
    expect(calls.find((c) => c.url === '/api/navigate').body.message).toBe('is it raining in Hilo right now')
  })

  it('a second tap stops and keeps the words in the box to edit, without sending', async () => {
    window.webkitSpeechRecognition = FakeRecognition
    mount()
    fireEvent.click(screen.getByTestId('ask-mic'))
    act(() => recs[0].say('rainfall on Maui'))
    await act(async () => { fireEvent.click(screen.getByTestId('ask-mic')) })
    await tick(20)
    expect(screen.getByTestId('assistant-input')).toHaveValue('rainfall on Maui')
    expect(calls.some((c) => c.url === '/api/navigate')).toBe(false)
  })

  it('a blocked microphone says so in the box for a few seconds', async () => {
    window.webkitSpeechRecognition = FakeRecognition
    mount()
    fireEvent.click(screen.getByTestId('ask-mic'))
    act(() => { recs[0].onerror({ error: 'not-allowed' }); recs[0].onend() })
    expect(screen.getByTestId('assistant-input')).toHaveAttribute('placeholder', 'The microphone is blocked for this site.')
    await tick(5100)
    expect(screen.getByTestId('assistant-input').getAttribute('placeholder')).not.toBe('The microphone is blocked for this site.')
  })
})

describe('whose examples (QB-Q12 B)', () => {
  it('each example comes after its one-word tag, and Tab inserts the example alone', async () => {
    expect(EXAMPLE_TAGS).toHaveLength(EXAMPLES.length)
    expect(EXAMPLE_TAGS.every((t) => /^[A-Z][a-z]+$/.test(t))).toBe(true)        // one word each
    mount(false)                                                                    // the landing's hero bar
    await tick(400)
    const partial = screen.getByTestId('composer-ghost-text').textContent
    const tag = screen.getByTestId('example-tag').textContent
    fireEvent.keyDown(screen.getByTestId('assistant-input'), { key: 'Tab' })
    const example = screen.getByTestId('assistant-input').value
    expect(example.startsWith(partial) && EXAMPLES.includes(example)).toBe(true)     // the example alone, no tag
    expect(tag).toBe(EXAMPLE_TAGS[EXAMPLES.indexOf(example)])
  })

  it('the docked bar shows its examples without tags', async () => {
    mount(true)
    await tick(10)
    expect(screen.getByTestId('composer-ghost-text').textContent.length).toBeGreaterThan(3)
    expect(screen.queryByTestId('example-tag')).toBeNull()
  })
})
