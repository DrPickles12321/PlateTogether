// The clinician assistant (roadmap goal 5), first version. A clinician asks a question about one family; the
// answer may only use a numbered list of entries from that family's own record ("evidence"), and every point
// must name the entries it rests on. This file builds that list and checks the answer; the instructions to the
// model live in the Worker (worker/src/clinicianAssistant.js). Nothing here prescribes or diagnoses: points
// that break the reply rules in aiSafety.js are dropped, and so are points without valid evidence.
//
// Off for real families until there is a BAA with Anthropic (AGENTS.md): see ClinicianAssistantCard.

import { OUTCOME_META } from './outcomes'
import { violatesReplyPolicy, classifyUserMessage } from './aiSafety'
import { weekStart } from './checkins'

const MEAL_ORDER = ['breakfast', 'lunch', 'snack', 'dinner']
const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' }
export const MAX_EVIDENCE = 160
const MAX_TEXT = 400

function shiftDate(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const dayOf = iso => (iso ? String(iso).slice(0, 10) : null)
const words = code => String(code).replace(/_/g, ' ')

// Removes what could identify a person: names the caller knows (the child's name, caregivers' and clinicians'
// email names), and any email address or phone number typed into a note. Best effort: free text can still
// hold details, which is why the assistant stays off until there is a BAA.
export function redact(text, names = []) {
  let out = String(text || '')
  out = out.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
  out = out.replace(/\+?\d[\d\s().-]{8,}\d/g, m => (m.replace(/\D/g, '').length >= 10 ? '[phone]' : m))
  for (const name of names) {
    const n = String(name || '').trim()
    if (n.length < 2) continue
    out = out.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '[name]')
  }
  return out.length > MAX_TEXT ? `${out.slice(0, MAX_TEXT - 1)}…` : out
}

// The family's record for the last `days` days as numbered, dated, plain-language entries, oldest first.
export function buildEvidence({
  mealStatuses = {}, allMealItems = {}, mealDistress = {}, parentNotes = [], clinicianNotes = [],
  hardMeals = [], checkins = [], sessions = [], today, days = 28, names = [],
} = {}) {
  const from = shiftDate(today, -days + 1)
  const inRange = d => !!d && d >= from && d <= today
  const items = []

  const dates = new Set([...Object.keys(mealStatuses), ...Object.keys(allMealItems), ...Object.keys(mealDistress)])
  for (const date of [...dates].filter(inRange)) {
    for (const meal of MEAL_ORDER) {
      const status = mealStatuses[date]?.[meal]
      const foods = (allMealItems[date]?.[meal] || []).map(f => f?.name).filter(Boolean)
      const d = mealDistress[date]?.[meal]
      if (!status && !foods.length) continue
      const parts = [`${MEAL_LABEL[meal]}: ${OUTCOME_META[status]?.label || 'not marked'}.`]
      if (foods.length) parts.push(`Served: ${foods.join(', ')}.`)
      if (d?.pre || d?.post) parts.push(`How hard (1 calm to 5 very hard): before ${d.pre ?? '-'}, after ${d.post ?? '-'}.`)
      items.push({ date, kind: 'meal', text: redact(parts.join(' '), names) })
    }
  }

  for (const h of hardMeals) {
    if (!inRange(h.date)) continue
    const parts = []
    if (h.startedAt) parts.push(`The calm screen was used at ${(MEAL_LABEL[h.meal] || 'a meal').toLowerCase()}.`)
    if (h.tagIns?.length) parts.push('A caregiver asked the other to come.')
    const db = Object.entries(h.debrief || {}).filter(([, v]) => v)
    if (db.length) parts.push(`Debrief: ${db.map(([k, v]) => `${k} = ${words(v)}`).join('; ')}.`)
    if (parts.length) items.push({ date: h.date, kind: 'hard meal', text: redact(parts.join(' '), names) })
  }

  for (const n of parentNotes) {
    if (n?.body && inRange(n.date)) items.push({ date: n.date, kind: 'family note', text: redact(n.body, names) })
  }
  for (const n of clinicianNotes) {
    const date = dayOf(n?.created_at)
    if (n?.body && inRange(date)) items.push({ date, kind: 'care team note', text: redact(n.body, names) })
  }
  for (const c of checkins) {
    const date = c?.week ? weekStart(c.week) : null
    if (!inRange(date)) continue
    items.push({ date, kind: 'caregiver check-in', text: `Strain ${c.strain ?? '-'} of 5 (5 hardest), support ${c.support ?? '-'} of 5 (5 most supported).` })
  }
  for (const s of sessions) {
    if (inRange(s?.date)) items.push({ date: s.date, kind: 'session', text: 'A session with the care team was marked as held.' })
  }

  const order = { session: 0, meal: 1, 'hard meal': 2, 'caregiver check-in': 3, 'family note': 4, 'care team note': 5 }
  items.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind])
  return items.slice(-MAX_EVIDENCE).map((e, i) => ({ id: `E${i + 1}`, ...e }))
}

// The model is asked for JSON: { "points": [{ "text", "evidence": ["E3"] }], "notInRecord": "..." }.
// Keeps points whose evidence exists and that pass the reply rules; reports how many were dropped.
export function parseAnswer(text, evidence = []) {
  const byId = new Map(evidence.map(e => [e.id, e]))
  let data
  try {
    const match = String(text || '').match(/\{[\s\S]*\}/)
    data = match ? JSON.parse(match[0]) : null
  } catch {
    data = null
  }
  if (!data || !Array.isArray(data.points)) return { points: [], dropped: 0, notInRecord: null, unreadable: true }

  const points = []
  let dropped = 0
  for (const p of data.points.slice(0, 8)) {
    const ids = Array.isArray(p?.evidence) ? [...new Set(p.evidence.map(String))] : []
    const cited = ids.map(id => byId.get(id)).filter(Boolean)
    const ok = typeof p?.text === 'string' && p.text.trim() && cited.length > 0 && cited.length === ids.length
      && !violatesReplyPolicy(p.text)
    if (ok) points.push({ text: p.text.trim(), evidence: cited })
    else dropped += 1
  }
  const notInRecord = typeof data.notInRecord === 'string' && data.notInRecord.trim() && !violatesReplyPolicy(data.notInRecord)
    ? data.notInRecord.trim() : null
  return { points, dropped, notInRecord, unreadable: false }
}

// Entries that mention self-harm, fainting, purging, not eating or drinking and the like, found by code (the same
// patterns as the parent chat), so they are shown first whatever the model says. Newest first.
export function urgentEntries(evidence = []) {
  return evidence
    .map(e => ({ ...e, level: e.kind === 'family note' || e.kind === 'care team note' ? classifyUserMessage(e.text) : null }))
    .filter(e => e.level)
    .reverse()
}

export const SUGGESTED_QUESTIONS = [
  'What happened at meals since the last session?',
  'Which meals were hardest in the last two weeks, and what was going on around them?',
  'What have the parents written about, and has anything gone unanswered?',
  'What in the record would be worth asking about in the next session?',
]
