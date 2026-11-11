import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ProvenanceLine, { shortDate } from './ProvenanceLine'

const mount = () => render(<MemoryRouter><ProvenanceLine /></MemoryRouter>)
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('the provenance line under the Ask AI box (OS12)', () => {
  it('names the data, the last daily map from /api/dates, and links to How to cite', async () => {
    const f = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(['1990-01-01T10:00:00.000Z', '2026-11-10T10:00:00.000Z']) }))
    vi.stubGlobal('fetch', f)
    mount()
    expect(f.mock.calls[0][0]).toBe('/api/dates?dataset=rainfall&period=day')
    await waitFor(() => expect(screen.getByTestId('provenance-date')).toHaveTextContent('daily maps to 10 Nov 2026'))
    expect(screen.getByTestId('provenance-line')).toHaveTextContent('HCDP climate maps and Hawaiʻi Mesonet data')
    expect(screen.getByTestId('provenance-cite')).toHaveAttribute('href', '/about/how-to-cite')
    expect(screen.getByTestId('provenance-line').textContent).not.toMatch(/—/)
  })
  it('leaves the date out when the dates cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })))
    mount()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('provenance-date')).toBeNull()
    expect(screen.getByTestId('provenance-cite')).toHaveTextContent('How to cite')
  })
  it('shortDate rejects junk and dates in the future', () => {
    expect(shortDate('2026-11-10T10:00:00.000Z')).toBe('10 Nov 2026')
    expect(shortDate('nope')).toBeNull()
    expect(shortDate('2999-01-01')).toBeNull()
  })
})
