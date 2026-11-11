import { useEffect, useLayoutEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { deviceClass, installJourney, journeyConfig, loadJourneyConfig, optedOut, track } from '../lib/journey'

// OS41: every page opened becomes one "page" event of this visit (the path only); links are watched by lib/journey.js.
export default function JourneyRecorder() {
  const { pathname } = useLocation()
  useEffect(() => { installJourney() }, [])
  // a layout effect, so the page is recorded before anything the page itself records (its own effects run later)
  useLayoutEffect(() => { track('page', { path: pathname, device: deviceClass() }) }, [pathname])
  return null
}

/** The notice wording (OS41): what is recorded and for how long. Shown only while recording is on for this browser. */
export const noticeText = (days) => `Visits and Ask AI questions are recorded, with no name or IP address, and deleted after ${days} days.`

/** The one plain line in the footer's copyright bar. */
export function JourneyNotice() {
  const [cfg, setCfg] = useState(journeyConfig)
  useEffect(() => {
    let live = true
    if (!optedOut()) loadJourneyConfig().then((c) => { if (live) setCfg(c) })
    return () => { live = false }
  }, [])
  if (!cfg?.recording || !cfg.retention_days || optedOut()) return null
  return <p className="mt-1 text-[13px] text-white/60" data-testid="journey-notice">{noticeText(cfg.retention_days)}</p>
}
