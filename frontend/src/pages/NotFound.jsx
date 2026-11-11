import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { track } from '../lib/journey'
export default function NotFound() {
  const { pathname } = useLocation()
  useEffect(() => { track('notfound', { path: pathname }) }, [pathname])   // OS41: a dead end on the Journeys page
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center">
      <h1 className="font-display text-3xl">That page is not here.</h1>
      <p className="mt-2 text-subtle">Ask the assistant on the <Link className="underline" to="/">home page</Link> and it will find the right place.</p>
    </div>
  )
}
