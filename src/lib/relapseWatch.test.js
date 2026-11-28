import { describe, it, expect } from 'vitest'
import { relapseWatch, relapseWatchText } from './relapseWatch'

const TODAY = new Date(2026, 10, 28)
const dayIso = back => { const d = new Date(2026, 10, 28 - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
// Two meals a day for 42 days: breakfast and dinner, with the given dinner outcome per day.
function log(dinner) {
  const out = {}
  for (let back = 0; back < 42; back++) out[dayIso(back)] = { breakfast: 'okay', dinner: dinner(back) }
  return out
}

describe('relapse watch', () => {
  it('is off in phase 1 and before a phase is set', () => {
    expect(relapseWatch({ mealStatuses: log(() => 'refused'), phase: 1, today: TODAY }).status).toBe('off')
    expect(relapseWatch({ mealStatuses: {}, phase: null, today: TODAY }).status).toBe('off')
  })

  it('flags hard meals coming back in the last two weeks', () => {
    const r = relapseWatch({ mealStatuses: log(back => (back < 14 && back % 3 === 0 ? 'refused' : back === 20 ? 'difficult' : 'okay')), phase: 2, today: TODAY })
    expect(r.status).toBe('watch')
    expect(r.recent).toEqual({ logged: 28, hard: 5, refused: 5 })
    expect(r.earlier).toEqual({ logged: 56, hard: 1, refused: 0 })
    expect(relapseWatchText(r).counts).toBe('Hard meals: 5 of 28 in the last two weeks (5 not eaten), against 1 of 56 in the four weeks before.')
  })

  it('stays steady when the rate holds, and says when there is too little to compare', () => {
    expect(relapseWatch({ mealStatuses: log(back => (back % 7 === 0 ? 'refused' : 'okay')), phase: 3, today: TODAY }).status).toBe('steady')
    expect(relapseWatch({ mealStatuses: { [dayIso(1)]: { lunch: 'refused' } }, phase: 'maintenance', today: TODAY }).status).toBe('notEnough')
  })

  it('suggests nothing', () => {
    const all = ['off', 'notEnough', 'watch', 'steady'].map(status => relapseWatchText({ status, phase: 2 }).headline).join(' ')
    expect(all).not.toMatch(/should|must|increase|calorie|plan|relapse(d|s)? is/i)
  })
})
