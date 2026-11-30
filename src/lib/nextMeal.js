// Which meal the parent should see on the Next meal screen. Null when every meal today has an outcome.
// Without `now`: the earliest meal with no outcome. With `now` ('HH:MM'): the meal that matters at that moment,
// so the screen never says "Breakfast at 8:00" at nine at night: a meal that has just happened and isn't logged
// (up to JUST_HAPPENED_MINUTES ago), else the next one coming up, else the latest one that was missed. Earlier
// missed meals still show in the day's marks.
export const NEXT_MEALS = [
  { key: 'breakfast', label: 'Breakfast', defaultTime: '08:00' },
  { key: 'lunch',     label: 'Lunch',     defaultTime: '13:00' },
  { key: 'snack',     label: 'Snack',     defaultTime: '15:30' },
  { key: 'dinner',    label: 'Dinner',    defaultTime: '19:00' },
]

export const JUST_HAPPENED_MINUTES = 180

const minutesOf = hhmm => {
  const [h, m] = String(hhmm).split(':').map(Number)
  return h * 60 + m
}

export function pickNextMeal({ statuses = {}, times = {}, now = null } = {}) {
  const open = NEXT_MEALS
    .map(m => ({ ...m, time: times[m.key] || m.defaultTime }))
    .filter(m => !statuses[m.key])
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time))
  if (!now || !open.length) return open[0] || null
  const at = minutesOf(now)
  // Once a later meal is logged, the day has moved past the earlier ones: they stay in the marks, not the headline.
  const loggedTimes = NEXT_MEALS.filter(m => statuses[m.key]).map(m => minutesOf(times[m.key] || m.defaultTime))
  const after = loggedTimes.length ? Math.max(...loggedTimes) : -1
  const past = open.filter(m => minutesOf(m.time) <= at && minutesOf(m.time) > after)
  const recent = past[past.length - 1]
  if (recent && at - minutesOf(recent.time) <= JUST_HAPPENED_MINUTES) return recent
  return open.find(m => minutesOf(m.time) > at) || recent || null
}

// The time now as 'HH:MM', for pickNextMeal.
export function clockNow(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

// '18:30' -> '6:30'; '08:00' -> '8:00'. The screen says "Dinner, 6:30", so AM/PM is left out.
export function shortTime(hhmm = '') {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return ''
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}:${String(m).padStart(2, '0')}`
}

// "In about 40 minutes" under the next meal's time. Empty when the time has passed or is
// more than four hours away, so the screen never nags about a meal that is late.
export function timeUntil(hhmm = '', now = new Date()) {
  if (!/^\d{1,2}:\d{2}$/.test(hhmm)) return ''
  const [h, m] = hhmm.split(':').map(Number)
  const diff = h * 60 + m - (now.getHours() * 60 + now.getMinutes())
  if (diff <= 0 || diff >= 240) return ''
  if (diff < 10) return 'In a few minutes'
  if (diff < 60) return `In about ${Math.round(diff / 5) * 5} minutes`
  const hours = Math.round(diff / 60)
  return `In about ${hours} hour${hours === 1 ? '' : 's'}`
}

export function loggedCount(statuses = {}) {
  return NEXT_MEALS.filter(m => statuses[m.key]).length
}
