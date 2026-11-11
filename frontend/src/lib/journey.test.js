import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FLUSH_MS, IDLE_MS, VISIT_KEY, _queued, _resetJourney, flush, onLinkClick, track, visitId } from './journey'

// OS41: the browser side of the Journeys page — what is sent, when, and when nothing is.
const ON = { recording: true, retention_days: 90 }
let calls
beforeEach(() => {
  vi.useFakeTimers()
  calls = []
  vi.stubGlobal('fetch', vi.fn((url, init) => { calls.push({ url, body: init?.body ? JSON.parse(init.body) : null }); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }) }))
  window.sessionStorage.clear()
  Object.defineProperty(navigator, 'doNotTrack', { value: null, configurable: true })
  Object.defineProperty(navigator, 'globalPrivacyControl', { value: undefined, configurable: true })
  window.history.replaceState(null, '', '/')
  _resetJourney(ON)
})
afterEach(() => { _resetJourney(null); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('the journey recorder', () => {
  it('batches events to POST /api/events under one random visit id, with ages instead of clock times', async () => {
    track('page', { path: '/', device: 'wide' })
    track('ask', { path: '/', text: 'rainfall map for Kauai', via: 'typed' })
    expect(calls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(FLUSH_MS + 10)
    expect(calls).toHaveLength(1)
    const { url, body } = calls[0]
    expect(url).toBe('/api/events')
    expect(body.visit).toMatch(/^[0-9a-f]{32}$/)
    expect(body.events.map((e) => e.type)).toEqual(['page', 'ask'])
    expect(body.events[1]).toMatchObject({ text: 'rainfall map for Kauai', via: 'typed', path: '/' })
    for (const e of body.events) { expect(e.ago).toBeGreaterThanOrEqual(0); expect(e).not.toHaveProperty('t'); expect(e).not.toHaveProperty('v') }
  })

  it('keeps the visit id for the tab, and starts a new one after 30 minutes without an event', () => {
    const now = Date.now()
    const a = visitId(now)
    expect(visitId(now + 60000)).toBe(a)
    expect(JSON.parse(window.sessionStorage.getItem(VISIT_KEY)).id).toBe(a)
    expect(window.localStorage.getItem(VISIT_KEY)).toBeNull()                    // per tab, never across visits
    expect(visitId(now + 60000 + IDLE_MS + 1)).not.toBe(a)
  })

  it('sends nothing while recording is off, under Do Not Track or Global Privacy Control, or on the admin pages', async () => {
    _resetJourney({ recording: false, retention_days: 90 })
    track('page', { path: '/' })
    _resetJourney(ON)
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true })
    track('page', { path: '/' })
    Object.defineProperty(navigator, 'doNotTrack', { value: null, configurable: true })
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true })
    track('page', { path: '/' })
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: undefined, configurable: true })
    track('page', { path: '/admin/journeys' })
    expect(_queued()).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(FLUSH_MS + 10)
    expect(calls).toHaveLength(0)
  })

  it('uses sendBeacon when the tab goes away', () => {
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    track('page', { path: '/data' })
    flush(true)
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon.mock.calls[0][0]).toBe('/api/events')
    expect(calls).toHaveLength(0)
    delete navigator.sendBeacon
  })

  it('counts a click on a download link and on a link to another site', () => {
    const dl = document.createElement('a'); dl.href = 'blob:http://localhost/x'; dl.setAttribute('download', 'hcdp_rainfall.zip')
    const out = document.createElement('a'); out.href = 'https://www.hawaii.edu/climate-data-portal/'
    const inside = document.createElement('a'); inside.href = '/data'
    document.body.append(dl, out, inside)
    for (const a of [dl, out, inside]) onLinkClick({ target: a })
    expect(_queued().map((e) => [e.type, e.to, e.what])).toEqual([['download', null, 'hcdp_rainfall.zip'], ['outbound', 'https://www.hawaii.edu/climate-data-portal/', undefined]])
    dl.remove(); out.remove(); inside.remove()
  })
})
