// Relapse watch (roadmap F6): in phase 2, phase 3 and after treatment, are hard meals creeping back? For the
// clinician only. Compares the last two weeks with the four weeks before, using the family's own logs, and
// shows the counts behind it. In phase 1 hard meals are expected, so it stays off (programs.js signals).
// It flags a change worth a look; it doesn't say why, and it suggests nothing.
import { programConfig } from './programs'
import { MEAL_KEYS } from './weekSummary'

const DAY = 86400000
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Thresholds: enough meals logged in both windows to compare, and a clear rise, not one bad day.
export const RELAPSE_WATCH = { recentDays: 14, earlierDays: 28, minLogged: 6, minRecentHard: 3, minRecentRefused: 2, ratio: 2 }

function count(mealStatuses, start, days) {
  const c = { logged: 0, hard: 0, refused: 0 }
  for (let i = 0; i < days; i++) {
    const date = iso(new Date(start.getTime() + i * DAY))
    for (const meal of MEAL_KEYS) {
      const s = mealStatuses[date]?.[meal]
      if (!s || s === 'skipped') continue
      c.logged++
      if (s === 'difficult' || s === 'refused') c.hard++
      if (s === 'refused') c.refused++
    }
  }
  return c
}

// status: 'off' (phase without relapse watch) | 'notEnough' | 'watch' | 'steady'
export function relapseWatch({ mealStatuses = {}, phase = null, program, today = new Date(), settings = RELAPSE_WATCH } = {}) {
  if (!programConfig(program, phase).signals.includes('relapseWatch') || phase == null) return { status: 'off', phase }
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const recentStart = new Date(t.getTime() - (settings.recentDays - 1) * DAY)
  const earlierStart = new Date(recentStart.getTime() - settings.earlierDays * DAY)
  const recent = count(mealStatuses, recentStart, settings.recentDays)
  const earlier = count(mealStatuses, earlierStart, settings.earlierDays)
  const base = { phase, recent, earlier, from: { recent: iso(recentStart), earlier: iso(earlierStart) } }
  if (recent.logged < settings.minLogged || earlier.logged < settings.minLogged) return { ...base, status: 'notEnough' }
  const rate = c => c.hard / c.logged
  const rising = recent.hard >= settings.minRecentHard && recent.refused >= settings.minRecentRefused
    && rate(recent) >= settings.ratio * rate(earlier) && rate(recent) > rate(earlier)
  return { ...base, status: rising ? 'watch' : 'steady' }
}

export function relapseWatchText(r) {
  const counts = r.recent && r.earlier
    ? `Hard meals: ${r.recent.hard} of ${r.recent.logged} in the last two weeks (${r.recent.refused} not eaten), against ${r.earlier.hard} of ${r.earlier.logged} in the four weeks before.`
    : null
  const headline = {
    off: r.phase == null ? 'Starts once the family is in phase 2.' : 'Not used in phase 1, where hard meals are expected.',
    notEnough: 'Not enough meals logged yet to compare the last two weeks with the four before.',
    watch: 'Hard meals are coming back: worth a look.',
    steady: 'No rise in hard meals.',
  }[r.status]
  return { headline, counts }
}
