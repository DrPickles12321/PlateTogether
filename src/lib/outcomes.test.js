import { describe, it, expect } from 'vitest'
import { justBecameHard, needsSupport, outcomeLabel, OUTCOME_META, OUTCOME_ORDER } from './outcomes'
import { HARD_MEAL, hardMealNote, weekMessage, REFUSAL, CALM, timeAtTable } from './supportCopy'

describe('justBecameHard', () => {
  it('is true only when this edit made the meal hard', () => {
    expect(justBecameHard({ status: null }, { status: 'refused' })).toBe(true)
    expect(justBecameHard({ status: 'difficult', distress: { post: 3 } }, { status: 'difficult', distress: { post: 4 } })).toBe(true)
    expect(justBecameHard({ status: 'refused' }, { status: 'refused', distress: { post: 5 } })).toBe(false)
    expect(justBecameHard({ status: null }, { status: 'okay' })).toBe(false)
    expect(justBecameHard({ status: 'refused' }, { status: 'okay' })).toBe(false)
  })
})

describe('refusal screen wording', () => {
  const all = Object.values(REFUSAL).map(v => (typeof v === 'function' ? v('Dinner') : v)).join(' ')

  it('gives no numbers and no food or weight talk', () => {
    expect(all).not.toMatch(/\d/)
    expect(all).not.toMatch(/calor|weigh|burn|compensat|portion|diet/i)
  })

  it('does not put emergency numbers in front of every refusal', () => {
    expect(all).not.toMatch(/911|988/)
  })

  it('never invents steps when the clinician has not written any', () => {
    expect(REFUSAL.noPlan).toMatch(/clinician/)
  })
})

describe('weekMessage', () => {
  it('does not praise a week that had hard meals', () => {
    expect(weekMessage({ logged: 10, hard: 3 })).not.toMatch(/great|well done|amazing/i)
    expect(weekMessage({ logged: 10, hard: 3 })).toMatch(/hard meals/)
  })

  it('never puts a number in front of the parent', () => {
    for (const args of [{ logged: 0 }, { logged: 5, hard: 0 }, { logged: 5, hard: 2 }]) {
      expect(weekMessage(args)).not.toMatch(/\d/)
    }
  })
})

describe('needsSupport', () => {
  it('answers a refusal even with no distress rating', () => {
    expect(needsSupport({ status: 'refused' })).toBe(true)
  })

  it('answers distress at the hard end of the scale, before or after', () => {
    expect(needsSupport({ status: 'okay', distress: { post: 4 } })).toBe(true)
    expect(needsSupport({ status: 'difficult', distress: { pre: 5 } })).toBe(true)
  })

  it('stays quiet for an ordinary meal or a skipped one', () => {
    expect(needsSupport({ status: 'okay', distress: { pre: 3, post: 2 } })).toBe(false)
    expect(needsSupport({ status: 'skipped', distress: { post: 5 } })).toBe(false)
    expect(needsSupport({})).toBe(false)
  })
})

describe('outcome vocabulary', () => {
  it('has one word for each stored status', () => {
    expect(OUTCOME_ORDER.map(outcomeLabel)).toEqual(['Ate it all', 'Ate some', "Didn't eat", 'Not served'])
    expect(outcomeLabel('unknown')).toBe('')
  })

  it('pairs every outcome with a mark so colour is never the only signal', () => {
    for (const key of OUTCOME_ORDER) expect(OUTCOME_META[key].mark).toBeTruthy()
  })
})

describe('hard-meal wording', () => {
  const all = Object.values(HARD_MEAL).join(' ')

  it('gives no numbers except emergency lines', () => {
    expect(all.replace(/911|988/g, '')).not.toMatch(/\d/)
  })

  it('never talks about calories, weight or making up for food', () => {
    expect(all).not.toMatch(/calor|weigh|burn|compensat|portion|diet/i)
  })

  it('points to people, not advice', () => {
    expect(HARD_MEAL.messageAction).toMatch(/care team/)
    expect(HARD_MEAL.notMonitored).toMatch(/911/)
  })

  it('names the meal in the message to the clinician', () => {
    expect(hardMealNote({ mealLabel: 'Dinner', dateLabel: 'Thu, Nov 26', outcomeLabel: 'Refused' }))
      .toBe('Hard dinner on Thu, Nov 26 (refused).')
  })
})

describe('calm screen wording', () => {
  const all = Object.values(CALM).map(v => (typeof v === 'function' ? v('Dinner', 4) : v)).join(' ')

  it('gives no food or weight talk and no instruction to eat', () => {
    expect(all).not.toMatch(/calor|weigh|burn|compensat|portion|diet|finish|must|should/i)
  })

  it('counts time at the table up in whole minutes, with no target', () => {
    const start = Date.parse('2026-11-28T18:00:00Z')
    expect(timeAtTable(start, start)).toBe('Just sat down')
    expect(timeAtTable(start, start + 59_000)).toBe('Just sat down')
    expect(timeAtTable(start, start + 6 * 60_000 + 40_000)).toBe('At the table 6 min')
    expect(timeAtTable(start, start - 5000)).toBe('Just sat down')
  })

  it('shows the position among the clinician\'s lines from one', () => {
    expect(CALM.position(0, 3)).toBe('1 of 3')
  })
})
