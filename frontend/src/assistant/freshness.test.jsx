import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { forgetFreshness, freshnessLine, isRecentDataPath, readingTime, useFreshnessLine } from './freshness'

// OS6 / D2 A, the website's part (11 Nov 2026)
describe('the freshness line under a Mesonet answer', () => {
  beforeEach(() => forgetFreshness())
  afterEach(() => { vi.unstubAllGlobals() })
  it('knows which answers are about recent data', () => {
    expect(isRecentDataPath('/mesonet')).toBe(true)
    expect(isRecentDataPath('/mesonet?viewer=live&station=0115')).toBe(true)
    expect(isRecentDataPath('/mesonet-history')).toBe(false)
    expect(isRecentDataPath('/viewer/rainfall/day/2026-11-10/statewide')).toBe(false)
  })
  it('says nothing while the feed is current, and the D2 sentence once it is 2 hours old', () => {
    expect(freshnessLine({ newest: '2026-11-11T22:40:00Z', age_minutes: 5, stale: false })).toBeNull()
    expect(freshnessLine(null)).toBeNull()
    expect(readingTime('2026-11-06T22:40:00Z')).toBe('Fri 6 Nov 2026, 12:40 pm HST')
    expect(freshnessLine({ newest: '2026-11-06T22:40:00Z', age_minutes: 4000, stale: true })).toBe('Mesonet readings are current to Fri 6 Nov 2026, 12:40 pm HST; the statewide feed has sent nothing since.')
    expect(freshnessLine({ newest: null, stale: true })).toMatch(/at least seven days/)
  })
  it('asks the server once and only for Mesonet answers', async () => {
    const f = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ mesonet: { newest: '2026-11-06T22:40:00Z', age_minutes: 4000, stale: true } }) }))
    vi.stubGlobal('fetch', f)
    const a = renderHook(() => useFreshnessLine('/mesonet?viewer=live'))
    await waitFor(() => expect(a.result.current).toMatch(/^Mesonet readings are current to/))
    const b = renderHook(() => useFreshnessLine('/mesonet'))
    await waitFor(() => expect(b.result.current).toMatch(/^Mesonet readings/))
    const c = renderHook(() => useFreshnessLine('/data'))
    expect(c.result.current).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })
})
