import { describe, it, expect } from 'vitest'
import { daysBetween, lastLoggedDay, quietSpell } from './quietSpell'

const today = '2026-11-26' // a Thursday

describe('daysBetween', () => {
  it('counts calendar days, across a month and a daylight-saving change', () => {
    expect(daysBetween('2026-11-24', today)).toBe(2)
    expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3)
    expect(daysBetween(today, today)).toBe(0)
  })
})

describe('lastLoggedDay', () => {
  it('finds the latest day with an answer, ignoring empty days and days after today', () => {
    const statuses = {
      '2026-11-20': { lunch: 'okay' },
      '2026-11-23': { dinner: 'skipped' },
      '2026-11-25': {},
      '2026-11-28': { lunch: 'okay' },
    }
    expect(lastLoggedDay(statuses, today)).toBe('2026-11-23')
  })
  it('reads the family list shape, where each meal is { status }', () => {
    expect(lastLoggedDay({ '2026-11-24': { dinner: { status: 'refused' } }, '2026-11-25': { lunch: {} } }, today)).toBe('2026-11-24')
  })
})

describe('quietSpell', () => {
  it('is quiet from two days after the last entry', () => {
    expect(quietSpell({ '2026-11-25': { lunch: 'okay' } }, today)).toEqual({ lastLogged: '2026-11-25', days: 1, quiet: false })
    expect(quietSpell({ '2026-11-24': { lunch: 'okay' } }, today)).toEqual({ lastLogged: '2026-11-24', days: 2, quiet: true })
  })
  it('crosses week boundaries', () => {
    expect(quietSpell({ '2026-11-19': { lunch: 'okay' } }, today)).toMatchObject({ days: 7, quiet: true })
  })
  it('does not call a family that never logged quiet', () => {
    expect(quietSpell({}, today)).toEqual({ lastLogged: null, days: null, quiet: false })
  })
})
