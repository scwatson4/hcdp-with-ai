import { useEffect } from 'react'

// UI3 A (11 Nov, "One moving line"): while an inner page is still on its way, the header's rainbow hairline dims and a
// brighter stretch of it moves from left to right (globals.css, html[data-page-loading]). The flag is a count, so two
// loaders never clear each other's. Only the mirrored pages set it: the landing page never shows a loading line, and the
// hairline sits in the header, never over a map.
let count = 0

function publish() {
  if (typeof document === 'undefined') return
  if (count > 0) document.documentElement.setAttribute('data-page-loading', 'true')
  else document.documentElement.removeAttribute('data-page-loading')
}

/** Mark the page as loading while `active` is true. */
export function usePageLoading(active) {
  useEffect(() => {
    if (!active) return undefined
    count += 1
    publish()
    return () => { count = Math.max(0, count - 1); publish() }
  }, [active])
}

/** For tests: forget every loader. */
export function resetPageLoading() { count = 0; publish() }
