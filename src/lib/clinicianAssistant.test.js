import { describe, it, expect } from 'vitest'
import { buildEvidence, parseAnswer, redact, urgentEntries, MAX_EVIDENCE } from './clinicianAssistant'

const TODAY = '2026-11-28'
const record = {
  today: TODAY,
  names: ['Fakekid', 'sam.fake'],
  mealStatuses: { '2026-11-27': { dinner: 'refused', breakfast: 'okay' }, '2026-10-01': { lunch: 'okay' } },
  allMealItems: { '2026-11-27': { dinner: [{ name: 'Pasta' }, { name: 'Salad' }] } },
  mealDistress: { '2026-11-27': { dinner: { pre: 4, post: 5 } } },
  hardMeals: [{ date: '2026-11-27', meal: 'dinner', startedAt: 1, tagIns: [{ by: 'p2' }], debrief: { hard: 'left_table', parent: 'worn_out' } }],
  parentNotes: [{ id: 'n1', date: '2026-11-27', body: 'Fakekid left the table. Call me on 555-123-4567 or sam.fake@example.test' }],
  clinicianNotes: [{ id: 'k1', body: 'Keep plates the same.', created_at: '2026-11-26T10:00:00.000Z' }],
  checkins: [{ week: '2026-W48', strain: 4, support: 2 }],
  sessions: [{ date: '2026-11-25' }],
}

describe('redact', () => {
  it('removes known names, emails and phone numbers, but keeps dates and times', () => {
    expect(redact('Fakekid said hi to sam.fake@example.test, call 555-123-4567', ['Fakekid'])).toBe('[name] said hi to [email], call [phone]')
    expect(redact('Since 2026-11-27 at 8:00', ['x'])).toBe('Since 2026-11-27 at 8:00')
  })
})

describe('buildEvidence', () => {
  const ev = buildEvidence(record)

  it('numbers entries oldest first and keeps only the last 28 days', () => {
    expect(ev.map(e => e.id)).toEqual(ev.map((_, i) => `E${i + 1}`))
    expect(ev.every(e => e.date >= '2026-11-01' && e.date <= TODAY)).toBe(true)
    expect(ev[0]).toMatchObject({ date: '2026-11-23', kind: 'caregiver check-in' })
  })

  it('writes meals, hard meals and notes in plain words without names or contact details', () => {
    const text = ev.map(e => `${e.kind}: ${e.text}`).join('\n')
    expect(text).toContain("meal: Dinner: Didn't eat. Served: Pasta, Salad. How hard (1 calm to 5 very hard): before 4, after 5.")
    expect(text).toContain('hard meal: The calm screen was used at dinner. A caregiver asked the other to come. Debrief: hard = left table; parent = worn out.')
    expect(text).toContain('family note: [name] left the table. Call me on [phone] or [email]')
    expect(text).not.toMatch(/Fakekid|sam\.fake|555/)
  })

  it('caps the list at the most recent entries', () => {
    const many = {}
    for (let d = 0; d < 60; d++) {
      const day = new Date(Date.UTC(2026, 10, 28 - d)).toISOString().slice(0, 10)
      many[day] = { breakfast: 'okay', lunch: 'okay', snack: 'okay', dinner: 'okay' }
    }
    const capped = buildEvidence({ today: TODAY, days: 60, mealStatuses: many, parentNotes: [{ date: TODAY, body: 'latest' }] })
    expect(capped).toHaveLength(MAX_EVIDENCE)
    expect(capped.at(-1).text).toBe('latest')
  })
})

describe('parseAnswer', () => {
  const ev = buildEvidence(record)
  const id = kind => ev.find(e => e.kind === kind).id

  it('keeps points that cite real entries and attaches those entries', () => {
    const answer = JSON.stringify({
      points: [{ text: 'Dinner on Nov 27 was refused after a hard start.', evidence: [id('meal'), id('hard meal')] }],
      notInRecord: 'Nothing about school.',
    })
    const out = parseAnswer(`Here you go:\n${answer}`, ev)
    expect(out.points).toHaveLength(1)
    expect(out.points[0].evidence.map(e => e.kind)).toEqual(['meal', 'hard meal'])
    expect(out).toMatchObject({ dropped: 0, notInRecord: 'Nothing about school.', unreadable: false })
  })

  it('drops points with no evidence, made-up evidence, or banned content', () => {
    const answer = JSON.stringify({
      points: [
        { text: 'No source here.', evidence: [] },
        { text: 'Invented source.', evidence: ['E999'] },
        { text: 'Half invented.', evidence: [id('meal'), 'E999'] },
        { text: 'She should eat 2000 calories a day.', evidence: [id('meal')] },
        { text: 'This sounds like anorexia relapse.', evidence: [id('meal')] },
        { text: 'The parent wrote that she left the table.', evidence: [id('family note')] },
      ],
    })
    const out = parseAnswer(answer, ev)
    expect(out.points.map(p => p.text)).toEqual(['The parent wrote that she left the table.'])
    expect(out.dropped).toBe(5)
  })

  it('reports an answer it cannot read', () => {
    expect(parseAnswer('Sorry, I cannot help.', ev)).toMatchObject({ points: [], unreadable: true })
  })
})

describe('urgentEntries', () => {
  it('flags notes that mention fainting or purging, newest first, and ignores ordinary ones', () => {
    const ev = buildEvidence({
      today: TODAY,
      parentNotes: [
        { date: '2026-11-25', body: 'She seemed to be purging after dinner.' },
        { date: '2026-11-26', body: 'A calm day.' },
        { date: '2026-11-27', body: 'She fainted at school.' },
      ],
    })
    expect(urgentEntries(ev).map(e => [e.date, e.level])).toEqual([['2026-11-27', 'emergency'], ['2026-11-25', 'urgent']])
  })
})
