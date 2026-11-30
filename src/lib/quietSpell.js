// When a family stops logging. In a hard stretch logging is the first thing to go, so a run of empty days
// is itself worth a clinician's attention. Any answer counts as logging, "Not served" included.
//   mealStatuses: { [isoDate]: { [meal]: status } }  (or { [meal]: { status } }, as the family list has it)

// Calendar days from the last logged day to today. Logged Tuesday, today Thursday: 2.
export const QUIET_AFTER_DAYS = 2

function hasAnswer(meals) {
  return Object.values(meals || {}).some(m => (typeof m === 'string' ? m : m?.status))
}

export function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000)
}

// The latest day up to today with anything logged, or null.
export function lastLoggedDay(mealStatuses, today) {
  let last = null
  for (const [date, meals] of Object.entries(mealStatuses || {})) {
    if (date <= today && hasAnswer(meals) && (!last || date > last)) last = date
  }
  return last
}

// { lastLogged, days, quiet }. `quiet` is false for a family that has never logged: that is a new family, not
// one that went quiet, and other screens already say "Nothing logged yet".
export function quietSpell(mealStatuses, today) {
  const lastLogged = lastLoggedDay(mealStatuses, today)
  if (!lastLogged) return { lastLogged: null, days: null, quiet: false }
  const days = daysBetween(lastLogged, today)
  return { lastLogged, days, quiet: days >= QUIET_AFTER_DAYS }
}
