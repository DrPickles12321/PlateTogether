import { describe, it, expect } from 'vitest'
import { addFoods, removeFood, updateFood } from './mealFoods'

const toast = { id: 'f1', name: 'Toast' }
const milk = { id: 'f2', name: 'Milk' }
const oldEgg = { name: 'Egg' }

describe('addFoods', () => {
  it('adds new foods in order', () => {
    expect(addFoods([toast], [milk, oldEgg])).toEqual([toast, milk, oldEgg])
  })
  it('skips foods already in the meal, by id or by name', () => {
    const items = [toast, oldEgg]
    expect(addFoods(items, [toast, { name: ' egg ' }])).toBe(items)
  })
  it('does not add the same food twice from one batch', () => {
    expect(addFoods([], [milk, milk])).toEqual([milk])
  })
})

describe('removeFood', () => {
  it('removes by id', () => {
    expect(removeFood([toast, milk], { id: 'f1' })).toEqual([milk])
  })
  it('removes an older food by name', () => {
    expect(removeFood([toast, oldEgg], { name: 'Egg' })).toEqual([toast])
  })
  it('returns the same list when the food is not there', () => {
    const items = [toast]
    expect(removeFood(items, milk)).toBe(items)
  })
})

describe('updateFood', () => {
  it('sets a field on one food only', () => {
    expect(updateFood([toast, milk], milk, 'portion', 0.5)).toEqual([toast, { ...milk, portion: 0.5 }])
  })
  it('clears a field with null', () => {
    expect(updateFood([{ ...toast, status: 'okay' }], toast, 'status', null)).toEqual([toast])
  })
})
