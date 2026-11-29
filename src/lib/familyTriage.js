import { quietSpell } from './quietSpell'

// Which family needs the clinician first. Counts come from this week; the quiet check looks further back
// (the list loads two weeks), so a family that stopped on Friday still shows on Monday. Pure, so it is easy to test.
//   mealLogs:    { [isoDate]: { [meal]: { status } } }   (the last two weeks)
//   parentNotes: { [isoDate]: { body, read_at } }
export const sinceLabel = (iso, days) => new Date(iso + 'T12:00:00')
  .toLocaleDateString('en-US', days > 6 ? { month: 'short', day: 'numeric' } : { weekday: 'short' })

export function familySummary({ mealLogs = {}, parentNotes = {}, sosOpen = false, weekDates = [], today = '' } = {}) {
  const past = weekDates.filter(d => !today || d <= today)
  let refused = 0, partly = 0, logged = 0
  for (const date of past) {
    const meals = Object.values(mealLogs[date] || {})
    const statuses = meals.map(m => m?.status).filter(Boolean)
    logged += statuses.length
    refused += statuses.filter(s => s === 'refused').length
    partly += statuses.filter(s => s === 'difficult').length
  }
  const unread = Object.values(parentNotes || {}).filter(n => n && n.body && !n.read_at).length
  const spell = quietSpell(mealLogs, today || past[past.length - 1] || '')
  const lastLogged = spell.lastLogged
  const neverThisWeek = !lastLogged && past.length >= 2
  const quiet = spell.quiet || neverThisWeek

  const reasons = []
  if (sosOpen) reasons.push('Asked for support')
  if (refused) reasons.push(`${refused} ${refused === 1 ? 'meal' : 'meals'} not eaten this week`)
  if (unread) reasons.push(`${unread} unread ${unread === 1 ? 'note' : 'notes'}`)
  if (spell.quiet) reasons.push(`Nothing logged since ${sinceLabel(lastLogged, spell.days)}`)
  else if (neverThisWeek) reasons.push('Nothing logged this week')

  const priority = sosOpen ? 3 : refused ? 2 : (unread || quiet) ? 1 : 0
  return {
    sosOpen, refused, partly, unread, logged, lastLogged, priority,
    reasons,
    reason: reasons[0] || (logged ? 'A steady week' : 'Nothing logged yet'),
  }
}

// Most urgent first, then most meals not eaten, then by name.
export function sortFamilies(families = []) {
  return [...families].sort((a, b) =>
    b.summary.priority - a.summary.priority ||
    b.summary.refused - a.summary.refused ||
    String(a.name || '').localeCompare(String(b.name || '')))
}
