import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { TooltipProvider } from '../components/ui/tooltip'
import ComputedTag, { CONTENT_KINDS_LINE, ContentKinds } from './ComputedTag'

// P3 A (11 Nov 2026): computed numbers carry a tag whose hover or focus says how they were worked out; About says the three kinds.
describe('the computed tag (P3 A)', () => {
  it('is a focusable tag whose explanation shows on focus and is in its accessible name', async () => {
    render(<TooltipProvider delayDuration={0}><ComputedTag how="Counted in this browser from HCDP's station values." /></TooltipProvider>)
    const tag = screen.getByTestId('computed-tag')
    expect(tag).toHaveTextContent('computed')
    expect(tag.getAttribute('aria-label')).toBe("computed: Counted in this browser from HCDP's station values.")
    await act(async () => { fireEvent.focus(tag) })
    expect((await screen.findAllByText("Counted in this browser from HCDP's station values.")).length).toBeGreaterThan(0)
  })
  it('the About line names the three kinds', () => {
    render(<ContentKinds />)
    expect(screen.getByTestId('content-kinds')).toHaveTextContent(CONTENT_KINDS_LINE)
    expect(CONTENT_KINDS_LINE).toMatch(/HCDP publishes/)
    expect(CONTENT_KINDS_LINE).toMatch(/computed/)
    expect(CONTENT_KINDS_LINE).toMatch(/written by AI/)
    expect(CONTENT_KINDS_LINE).not.toMatch(/—/)
  })
})
