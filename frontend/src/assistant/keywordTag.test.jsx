import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { AssistantProvider } from './AssistantProvider'
import AssistantBar from './AssistantBar'
import SiteHeader from '../components/SiteHeader'
import { ThemeProvider } from '../components/ThemeProvider'
import { TooltipProvider } from '../components/ui/tooltip'
import { PageShell } from '../pages/content/PageShell'

// V3-N18 C (11 Nov 2026): a keyword-only fallback reply carries a "Keyword matches" tag; an AI reply does not.
const ALTS = [{ title: 'Access Data', url: '/data', why: 'maps and downloads' }, { title: 'Hawaiʻi Mesonet', url: '/mesonet', why: 'live station readings' }]
const FALLBACK = { intent: 'info', reply: 'The navigator is not answering right now, so here are the closest matches by keyword.', actions: [], alternatives: ALTS, minimize: false, fallback: true }
const AI = { intent: 'info', reply: 'HCDP has rainfall maps from 1920.', actions: [], alternatives: ALTS, minimize: false }
const json = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) })
let replies
function Page() { return <PageShell title="Page"><p>body</p></PageShell> }
function Shell() { return <><SiteHeader /><AssistantBar /><Outlet /></> }
const renderApp = () => render(
  <ThemeProvider><TooltipProvider><MemoryRouter initialEntries={['/data']}><AssistantProvider>
    <Routes><Route element={<Shell />}><Route path="*" element={<Page />} /></Route></Routes>
  </AssistantProvider></MemoryRouter></TooltipProvider></ThemeProvider>,
)
const tick = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const ask = async (q) => { const input = screen.getAllByTestId('assistant-input')[0]; fireEvent.change(input, { target: { value: q } }); fireEvent.keyDown(input, { key: 'Enter' }); await tick(30) }

beforeEach(() => {
  vi.useFakeTimers(); replies = []
  vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve(json(url === '/api/navigate' ? replies.shift() : { items: [] }))))
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('Keyword matches tag (V3-N18 C)', () => {
  it('tags a fallback reply and explains it on hover', async () => {
    replies.push(FALLBACK)
    renderApp()
    await ask('rainfall map')
    await tick(2000)
    const tag = screen.getAllByTestId('keyword-tag')[0]
    expect(tag.textContent).toBe('Keyword matches')
    expect(tag.getAttribute('title')).toMatch(/not written by AI/)
  })
  it('leaves an AI reply untagged', async () => {
    replies.push(AI)
    renderApp()
    await ask('how old are the maps')
    await tick(2000)
    expect(screen.getAllByText('HCDP has rainfall maps from 1920.').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('keyword-tag')).toBeNull()
  })
})
