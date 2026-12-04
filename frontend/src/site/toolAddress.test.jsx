// The AI data analysis tool's address is one setting on the server, AI_INTERFACE_URL, which every page carries as
// <meta name="hcdp-ai-interface"> (4 Dec 2026). With the meta pointing elsewhere every hand-off link, the header's door,
// the return strip and the typeahead's row for the tool use the new address; without it, the output is exactly what it
// was before (the live tool's address, the very same strings).
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const LIVE = 'https://hcdp-ai-interface.cis251375.projects.jetstream-cloud.org'
const OTHER = 'https://tool.example.test:8443'   // made up: no real host is written into this repository

function setMeta(content) {
  document.head.querySelectorAll('meta[name="hcdp-ai-interface"]').forEach((m) => m.remove())
  if (content == null) return
  const m = document.createElement('meta')
  m.setAttribute('name', 'hcdp-ai-interface')
  m.setAttribute('content', content)
  document.head.appendChild(m)
}

// The modules read the meta once, when first imported: load them fresh after the page's head is set.
async function load(content) {
  setMeta(content)
  vi.resetModules()
  return {
    handoff: await import('./handoff'),
    nav: await import('./nav'),
    match: await import('../assistant/localMatch'),
    ReturnStrip: (await import('../components/ReturnStrip')).default,
  }
}

const NOW = new Date('2026-10-13T20:00:00Z')
const outputs = ({ handoff, nav, match }) => ({
  base: handoff.AI_INTERFACE,
  host: handoff.aiInterfaceHost(),
  door: nav.AI_TOOL.href,
  links: [
    handoff.handoffUrl({}),
    handoff.handoffUrl({ question: 'how much rain fell in Hilo during Lowell' }),
    handoff.handoffUrl({ question: 'q', viewerPath: '/viewer/rainfall/day/2026-09-07/kauai' }),
    handoff.handoffUrl({ viewerPath: '/viewer/rainfall/day/2026-09-07/kauai?units=in', carryView: true }),
  ],
  typeahead: ['ai interface', 'data analysis assistant', 'rainfall'].map((q) => match.localMatch(q, { now: NOW })),
})

afterEach(() => { cleanup(); setMeta(null); vi.resetModules() })

describe('the tool address setting', () => {
  it('without the setting, every output is exactly what it was (the live tool)', async () => {
    for (const head of [null, LIVE]) {      // no meta (a page the server did not write) and the server's default
      const out = outputs(await load(head))
      expect(out.base).toBe(LIVE)
      expect(out.host).toBe('hcdp-ai-interface.cis251375.projects.jetstream-cloud.org')
      expect(out.door).toBe(`${LIVE}/?from=website`)
      expect(out.links).toEqual([
        `${LIVE}/?from=website`,
        `${LIVE}/?ask=how%20much%20rain%20fell%20in%20Hilo%20during%20Lowell&from=website`,
        `${LIVE}/?ask=q&ctx=viewer%3A%2Fviewer%2Frainfall%2Fday%2F2026-09-07%2Fkauai&from=website`,
        `${LIVE}/?ctx=viewer%3A%2Fviewer%2Frainfall%2Fday%2F2026-09-07%2Fkauai&view=units%3Din&from=website`,
      ])
      const tool = out.typeahead[0].find((r) => r.id === 'hcdp-ai-interface')
      expect(tool).toEqual({ id: 'hcdp-ai-interface', title: 'HCDP AI interface (data analysis assistant)', kind: 'internal', kindWord: 'external', url: LIVE })
    }
  })

  it('with the setting elsewhere, every link, the door, the return strip and the typeahead row use it', async () => {
    const mods = await load(`${OTHER}/`)
    const out = outputs(mods)
    expect(out.base).toBe(OTHER)
    expect(out.host).toBe('tool.example.test:8443')
    expect(out.door).toBe(`${OTHER}/?from=website`)
    for (const u of out.links) expect(u.startsWith(`${OTHER}/?`)).toBe(true)
    expect(JSON.stringify(out)).not.toContain('jetstream-cloud.org')
    expect(out.typeahead[0].find((r) => r.id === 'hcdp-ai-interface').url).toBe(OTHER)
    expect(out.typeahead[1].find((r) => r.id === 'hcdp-ai-interface').url).toBe(OTHER)

    const { ReturnStrip } = mods
    render(<MemoryRouter initialEntries={['/data?from=ai']}><ReturnStrip /></MemoryRouter>)
    expect(screen.getByTestId('return-link')).toHaveAttribute('href', OTHER)
  })

  it('leaves other catalogue links alone', async () => {
    const { handoff } = await load(OTHER)
    expect(handoff.toToolAddress('https://www.hawaii.edu/climate-data-portal/')).toBe('https://www.hawaii.edu/climate-data-portal/')
    expect(handoff.toToolAddress(`${LIVE}/?ask=q`)).toBe(`${OTHER}/?ask=q`)
    expect(handoff.toToolAddress(`${LIVE}.evil.example/`)).toBe(`${LIVE}.evil.example/`)
    expect(handoff.toToolAddress(undefined)).toBe(undefined)
  })
})
