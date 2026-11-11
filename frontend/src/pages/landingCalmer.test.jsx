import React from 'react'
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// UI8 A (11 Nov, "Same page, calmer"): same layout; flat coloured buttons; the map runs to the foot of the sidebar.
const src = readFileSync(join(__dirname, 'Landing.jsx'), 'utf8')

describe('the calmer landing page', () => {
  it('the coloured buttons have no dark outline and no shadow; the AI tool button keeps its spectrum border without a shadow', () => {
    expect(src).not.toContain('border-black/60')
    const cls = src.match(/const cls = '([^']+)'/)[1]
    expect(cls).toContain('border-transparent')
    expect(cls).not.toMatch(/(^|\s)shadow/)
    const ai = src.match(/data-testid="sidebar-ai-tool" className="([^"]+)"/)[1]
    expect(ai).toContain('hcdp-rainbow-border')
    expect(ai).not.toMatch(/(^|\s)shadow/)
  })
  it('the hero and the sidebar share the row’s height (no lg:items-start), so the map reaches the sidebar’s foot', () => {
    const grid = src.match(/className="(grid lg:grid-cols-[^"]+)" data-testid="landing-grid"/)[1]
    expect(grid).not.toContain('items-start')
  })
})
