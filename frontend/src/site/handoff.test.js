import { describe, it, expect } from 'vitest'
import { AI_INTERFACE, DEFAULT_AI_INTERFACE, VIEW_MAX, aiInterfaceHost, handoffUrl, readAiInterface } from './handoff'

// The hand-off contract shared with the AI interface: ask + ctx + from (see CONTRACT.md).
describe('handoffUrl', () => {
  it('always says where the visitor came from, even with nothing to ask', () => {
    expect(handoffUrl({})).toBe(`${AI_INTERFACE}/?from=website`)
    expect(handoffUrl()).toBe(`${AI_INTERFACE}/?from=website`)
  })

  it('carries the question as typed, URL-encoded, at most 500 characters', () => {
    expect(handoffUrl({ question: 'Compare September 2026 rainfall on Kauaʻi with the 30-year normal' }))
      .toBe(`${AI_INTERFACE}/?ask=Compare%20September%202026%20rainfall%20on%20Kaua%CA%BBi%20with%20the%2030-year%20normal&from=website`)
    const long = 'x'.repeat(600)
    expect(new URL(handoffUrl({ question: long })).searchParams.get('ask')).toHaveLength(500)
    expect(handoffUrl({ question: '   ' })).toBe(`${AI_INTERFACE}/?from=website`)
  })

  it('adds ctx=viewer:<canonical path> only for a viewer address, without its query', () => {
    expect(handoffUrl({ question: 'q', viewerPath: '/viewer/rainfall/day/2026-09-07/kauai?units=in&layers=stations' }))
      .toBe(`${AI_INTERFACE}/?ask=q&ctx=viewer%3A%2Fviewer%2Frainfall%2Fday%2F2026-09-07%2Fkauai&from=website`)
    expect(handoffUrl({ viewerPath: '/viewer/spi-3/month/2026-08/statewide' })).toBe(`${AI_INTERFACE}/?ctx=viewer%3A%2Fviewer%2Fspi-3%2Fmonth%2F2026-08%2Fstatewide&from=website`)
    expect(handoffUrl({ question: 'q', viewerPath: '/data' })).toBe(`${AI_INTERFACE}/?ask=q&from=website`)
    expect(handoffUrl({ question: 'q', viewerPath: null })).toBe(`${AI_INTERFACE}/?ask=q&from=website`)
  })

  it('knows the AI interface host and has no trailing slash on the base', () => {
    expect(AI_INTERFACE.endsWith('/')).toBe(false)
    expect(aiInterfaceHost()).toBe(new URL(AI_INTERFACE).host)
  })
})

// FB4 (12 Nov 2026): "Open in AI Data Analysis Tool" carries the viewer's options as `view`; the tool's address is a setting.
describe('the map and its settings (FB4)', () => {
  it('carries the viewer query as view= only when asked, and only with a viewer ctx', () => {
    const u = new URL(handoffUrl({ viewerPath: '/viewer/rainfall/day/2026-09-07/kauai?units=in&layers=stations,outline&ramp=turbo-r', carryView: true }))
    expect(u.searchParams.get('ctx')).toBe('viewer:/viewer/rainfall/day/2026-09-07/kauai')
    expect(u.searchParams.get('view')).toBe('units=in&layers=stations,outline&ramp=turbo-r')
    expect(u.searchParams.get('ask')).toBeNull()
    expect(handoffUrl({ viewerPath: '/viewer/rainfall/day/2026-09-07/kauai?units=in' })).not.toContain('view=')   // a question hand-off keeps the old shape
    expect(handoffUrl({ viewerPath: '/data?units=in', carryView: true })).toBe(`${AI_INTERFACE}/?from=website`)
    expect(handoffUrl({ viewerPath: '/viewer/rainfall/day/2026-09-07/kauai', carryView: true })).not.toContain('view=')
    expect(handoffUrl({ viewerPath: `/viewer/rainfall/day/2026-09-07/kauai?${'x'.repeat(VIEW_MAX + 1)}`, carryView: true })).not.toContain('view=')
  })

  it('reads the address from the page meta tag first, then the build, then the live tool; only http(s)', () => {
    const doc = (content) => ({ querySelector: () => (content == null ? null : { getAttribute: () => content }) })
    expect(readAiInterface(doc('https://dev.example.org:8443/'), 'https://built.example.org')).toBe('https://dev.example.org:8443')
    expect(readAiInterface(doc(null), 'https://built.example.org/')).toBe('https://built.example.org')
    expect(readAiInterface(doc('javascript:alert(1)'), '')).toBe(DEFAULT_AI_INTERFACE)
    expect(readAiInterface(doc('not a url'), undefined)).toBe(DEFAULT_AI_INTERFACE)
    expect(readAiInterface(null, undefined)).toBe(DEFAULT_AI_INTERFACE)
  })
})
