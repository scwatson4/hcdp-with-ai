// The reviewer side of the feedback API (backend/app.py, CONTRACT.md "Feedback"). The admin side lives with the admin page.
// RG1 A (11 Nov 2026): every call carries this browser's feedback key in the X-Feedback-Key header; nothing about the
// reviewer travels in an address. When the admin key is open in this tab (sessionStorage, from /admin/feedback),
// "Others" and the name picker send it too and get the names and the words.
import { feedbackKey } from './reviewer'

const ADMIN_KEY_STORAGE = 'hcdp-admin-key'   // pages/AdminFeedback.jsx KEY_STORAGE

async function body(r) { try { return await r.json() } catch { return null } }

function failure(r, d, fallback) {
  const e = new Error(typeof d?.detail === 'string' ? d.detail : fallback)
  e.status = r.status
  return e
}

export function adminKeyInTab() {
  try { return window.sessionStorage.getItem(ADMIN_KEY_STORAGE) || '' } catch { return '' }
}

function headers({ json = false, admin = false } = {}) {
  const h = { 'X-Feedback-Key': feedbackKey() }
  if (json) h['Content-Type'] = 'application/json'
  const a = admin ? adminKeyInTab() : ''
  if (a) h['X-Admin-Key'] = a
  return h
}

/** POST /api/feedback → { id }. Throws with the server's words on a refusal (429 says to wait a minute). */
export async function postFeedback(item) {
  const r = await fetch('/api/feedback', { method: 'POST', headers: headers({ json: true }), body: JSON.stringify(item) })
  const d = await body(r)
  if (!r.ok || !d || typeof d.id !== 'string') throw failure(r, d, 'Your feedback could not be sent. Try again in a moment.')
  return d
}

/** GET /api/feedback/mine → the items this browser sent, newest first. */
export async function fetchMine() {
  const r = await fetch('/api/feedback/mine', { cache: 'no-store', headers: headers() })
  const d = await body(r)
  if (!r.ok) throw failure(r, d, 'Your feedback could not be loaded.')
  return Array.isArray(d?.rows) ? d.rows : []
}

/** GET /api/feedback/others → { rows, admin }: everyone else's items; names and words only for the admin. */
export async function fetchOthers() {
  const r = await fetch('/api/feedback/others', { cache: 'no-store', headers: headers({ admin: true }) })
  const d = await body(r)
  if (!r.ok) throw failure(r, d, 'The others’ feedback could not be loaded.')
  return { rows: Array.isArray(d?.rows) ? d.rows : [], admin: d?.admin === true }
}

/** GET /api/feedback/names → the names this browser has used (every saved name for the admin), newest first. */
export async function fetchNames() {
  const r = await fetch('/api/feedback/names', { cache: 'no-store', headers: headers({ admin: true }) })
  const d = await body(r)
  if (!r.ok) throw failure(r, d, 'The saved names could not be loaded.')
  return Array.isArray(d?.names) ? d.names.filter((n) => typeof n === 'string' && n.trim()) : []
}

/** POST /api/feedback/rename {to} → how many of this browser's items now carry the new name. */
export async function renameReviewer(to) {
  const r = await fetch('/api/feedback/rename', { method: 'POST', headers: headers({ json: true }), body: JSON.stringify({ to }) })
  const d = await body(r)
  if (!r.ok) throw failure(r, d, 'The name could not be changed.')
  return Number(d?.changed) || 0
}
