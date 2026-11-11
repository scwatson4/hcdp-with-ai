import { describe, it, expect } from 'vitest'
import LINKS from './publishedLinks.json'
import { canonicalize, isCanonical, parseViewerPath } from './urlGrammar'

// VW-V7 A (11 Nov 2026): no published link ever breaks. Every viewer address the site has published, and every old
// spelling it accepts, still opens the same view under one canonical spelling. The list only grows.
const split = (link) => { const i = link.indexOf('?'); return i < 0 ? [link, ''] : [link.slice(0, i), link.slice(i)] }
const all = { ...LINKS.published, ...LINKS.legacy }

describe('published viewer links (VW-V7 A)', () => {
  it('the list is there and only grows', () => {
    expect(Object.keys(LINKS.published).length).toBeGreaterThanOrEqual(86)
    expect(Object.keys(LINKS.legacy).length).toBeGreaterThanOrEqual(3)
  })
  it.each(Object.entries(all))('%s keeps opening %s', (link, canonical) => {
    const [p, q] = split(link)
    expect(parseViewerPath(p, q).error).toBeUndefined()
    expect(canonicalize(p, q)).toBe(canonical)
    const [cp, cq] = split(canonical)
    expect(isCanonical(cp, cq)).toBe(true)
    expect(canonicalize(cp, cq)).toBe(canonical)        // one spelling: the canonical form is a fixed point
  })
  it('a copied link drops foreign keys (clean copied links)', () => {
    expect(canonicalize('/viewer/rainfall/day/2026-09-07/kauai', '?utm_source=x&ask=hi&units=in')).toBe('/viewer/rainfall/day/2026-09-07/kauai?units=in')
  })
})
