import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { parseBounds, previewRequestUrl, usePreview } from './preview'

// OS32 A (11 Nov 2026): the viewer's preview picture while the GeoTIFF loads
describe('the map preview', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('asks for the map in the viewer ramp and legend range', () => {
    const u = previewRequestUrl({ dataset: 'rainfall', period: 'month', date: '2026-09', extent: 'statewide' }, 'viridis_r', { min: 0, max: 650 }, { reverse: true })
    expect(u).toBe('/api/preview.webp?dataset=rainfall&period=month&date=2026-09&extent=statewide&ramp=viridis_r&vmin=0&vmax=650&w=640&reverse=1')
    expect(previewRequestUrl({ dataset: 'rainfall', period: 'month', date: '2026-09', extent: 'statewide' }, 'viridis_r', { min: 5, max: 5 })).toBeNull()
  })
  it('reads the bounds header and refuses a bad one', () => {
    expect(parseBounds('18.84,-159.82,22.27,-154.75')).toEqual([[18.84, -159.82], [22.27, -154.75]])
    expect(parseBounds('1,2,3')).toBeNull()
    expect(parseBounds('5,5,1,1')).toBeNull()
    expect(parseBounds(null)).toBeNull()
  })
  it('fetches once, keeps the picture, and shows nothing when disabled or failing', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview-1')
    const f = vi.fn(() => Promise.resolve({ ok: true, headers: { get: () => '18.8,-159.8,22.3,-154.7' }, blob: () => Promise.resolve(new Blob(['x'])) }))
    vi.stubGlobal('fetch', f)
    const req = '/api/preview.webp?dataset=rainfall&period=day&date=2026-11-01&extent=kauai&ramp=viridis_r&vmin=0&vmax=100&w=640'
    const a = renderHook(() => usePreview(req, true))
    await waitFor(() => expect(a.result.current).toEqual({ url: 'blob:preview-1', bounds: [[18.8, -159.8], [22.3, -154.7]] }))
    const b = renderHook(() => usePreview(req, true))
    expect(b.result.current?.url).toBe('blob:preview-1')
    expect(f).toHaveBeenCalledTimes(1)
    expect(renderHook(() => usePreview(req, false)).result.current).toBeNull()
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 404, headers: { get: () => null } })))
    const c = renderHook(() => usePreview(req.replace('kauai', 'maui'), true))
    await new Promise((r) => setTimeout(r, 20))
    expect(c.result.current).toBeNull()
  })
})
