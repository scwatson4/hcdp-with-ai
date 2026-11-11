import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { JourneyNotice, noticeText } from './JourneyRecorder'
import { _resetJourney } from '../lib/journey'

// OS41: one plain line in the footer's copyright bar says what is recorded and for how long, only while recording is on.
afterEach(() => _resetJourney(null))

describe('the recording notice', () => {
  it('says what is recorded and for how long', async () => {
    _resetJourney({ recording: true, retention_days: 90 })
    render(<JourneyNotice />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('journey-notice')).toHaveTextContent('Visits and Ask AI questions are recorded, with no name or IP address, and deleted after 90 days.')
    expect(noticeText(30)).toContain('after 30 days')
  })
  it('is not shown while recording is off', async () => {
    _resetJourney({ recording: false, retention_days: 90 })
    render(<JourneyNotice />)
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByTestId('journey-notice')).toBeNull()
  })
})
