import { useEffect, useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { deviceClass, installJourney, track } from '../lib/journey'

// OS41: every page opened becomes one "page" event of this visit (the path only); links are watched by lib/journey.js.
export default function JourneyRecorder() {
  const { pathname } = useLocation()
  useEffect(() => { installJourney() }, [])
  // a layout effect, so the page is recorded before anything the page itself records (its own effects run later)
  useLayoutEffect(() => { track('page', { path: pathname, device: deviceClass() }) }, [pathname])
  return null
}

