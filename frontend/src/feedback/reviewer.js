// F4 A (13 Oct): the reviewer's name, remembered in this browser for the review period — the one review-period exception
// to "nothing persisted" (localStorage key `hcdp-reviewer-name`; read and written in try/catch, so a private window
// still sends feedback, just without remembering the name). It labels the reviewer's own feedback; it is not an identity.
import { LIMITS } from './features'

export const NAME_KEY = 'hcdp-reviewer-name'

export function readReviewerName() {
  try { return (window.localStorage.getItem(NAME_KEY) || '').slice(0, LIMITS.name) } catch { return '' }
}

export function writeReviewerName(name) {
  const v = String(name ?? '').trim().slice(0, LIMITS.name)
  try { if (v) window.localStorage.setItem(NAME_KEY, v); else window.localStorage.removeItem(NAME_KEY) } catch { /* no storage */ }
  return v
}

// RG1 A (the 10 Nov review, approved 11 Nov 2026): "My feedback" and renaming follow a key this browser makes for
// itself, not the typed name, so typing someone else's name opens nothing. A random 32-hex key, made once and kept in
// localStorage `hcdp-feedback-key`; it travels only in the X-Feedback-Key header (never in an address) and the server
// keeps only its hash. Without storage (a private window) the key lasts for this page load.
export const FEEDBACK_KEY = 'hcdp-feedback-key'
let memoryKey = null

function newKey() {
  const b = new Uint8Array(16)
  try { crypto.getRandomValues(b) } catch { for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256) }
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

export function feedbackKey() {
  try {
    const k = window.localStorage.getItem(FEEDBACK_KEY)
    if (k && /^[0-9a-f]{32,64}$/.test(k)) return k
    const fresh = memoryKey || newKey()
    window.localStorage.setItem(FEEDBACK_KEY, fresh)
    memoryKey = fresh
    return fresh
  } catch {
    if (!memoryKey) memoryKey = newKey()
    return memoryKey
  }
}
