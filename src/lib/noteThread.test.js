import { describe, it, expect } from 'vitest'
import { buildThread, authorNames, unreadForFamily, unreadForTeam } from './noteThread'

const members = [
  { id: 'p1', role: 'caregiver', email: 'sam.fake@example.test' },
  { id: 'p2', role: 'caregiver', email: 'alex.fake@example.test' },
  { id: 'c1', role: 'therapist', email: 'dr.fake@example.test' },
]
const parentNotes = [
  { id: 'n1', date: '2026-11-26', body: 'Dinner was hard.', by: 'p1', created_at: '2026-11-26T19:30:00.000Z', updated_at: '2026-11-26T19:30:00.000Z', read_at: '2026-11-27T09:00:00.000Z', readBy: ['c1'] },
  { id: 'n2', date: '2026-11-27', body: 'Better today.', by: 'p2', created_at: '2026-11-27T12:00:00.000Z', updated_at: '2026-11-27T12:05:00.000Z', read_at: null, readBy: [] },
  { id: 'n3', date: '2026-11-27', body: null, by: 'p1', created_at: '2026-11-27T13:00:00.000Z' },
]
const clinicianNotes = [
  { id: 'k1', body: 'Thanks for writing. Keep plates the same size.', created_at: '2026-11-27T10:00:00.000Z', authorUid: 'c1' },
]

describe('authorNames', () => {
  it('names the reader "You" and others by the start of their email', () => {
    expect(authorNames(members, 'p1')).toMatchObject({ p1: { name: 'You', team: false }, p2: { name: 'alex.fake' }, c1: { name: 'dr.fake', team: true } })
  })
})

describe('buildThread', () => {
  it('puts both kinds of note in one timeline, oldest first, grouped by day, without empty notes', () => {
    const days = buildThread({ parentNotes, clinicianNotes, members, uid: 'p1', viewer: 'family' })
    expect(days.map(d => d.messages.map(m => m.id))).toEqual([['n1'], ['k1', 'n2']])
  })

  it('puts the viewer\'s side on the right and marks their own notes', () => {
    const family = buildThread({ parentNotes, clinicianNotes, members, uid: 'p1', viewer: 'family' }).flatMap(d => d.messages)
    expect(family.map(m => [m.id, m.side, m.mine, m.authorName])).toEqual([
      ['n1', 'right', true, 'You'], ['k1', 'left', false, 'dr.fake'], ['n2', 'right', false, 'alex.fake'],
    ])
    const team = buildThread({ parentNotes, clinicianNotes, members, uid: 'c1', viewer: 'team' }).flatMap(d => d.messages)
    expect(team.map(m => [m.id, m.side, m.mine])).toEqual([['n1', 'left', false], ['k1', 'right', true], ['n2', 'left', false]])
  })

  it('shows read and edited states on family notes', () => {
    const msgs = buildThread({ parentNotes, members, uid: 'p1' }).flatMap(d => d.messages)
    expect(msgs.map(m => [m.id, m.read, m.edited])).toEqual([['n1', true, false], ['n2', false, true]])
  })
})

describe('unread', () => {
  it('a clinician note is unread for the family until seen, and again after an edit', () => {
    expect(unreadForFamily(clinicianNotes, {}).map(n => n.id)).toEqual(['k1'])
    expect(unreadForFamily(clinicianNotes, { k1: { noteBody: clinicianNotes[0].body } })).toEqual([])
    expect(unreadForFamily(clinicianNotes, { k1: { noteBody: 'older text' } }).map(n => n.id)).toEqual(['k1'])
  })
  it('a family note is unread for a clinician until that clinician reads it', () => {
    expect(unreadForTeam(parentNotes, 'c1').map(n => n.id)).toEqual(['n2'])
  })
})
