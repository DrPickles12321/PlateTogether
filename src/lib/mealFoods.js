// Editing the list of foods in one meal. Pure, so the meal sheet and the log page share it.
// A food is matched by its id, or by its name when it has none (older entries).

const keyOf = f => f?.id || String(f?.name || '').trim().toLowerCase()

// Adds foods that aren't in the meal yet, in order. Returns the same array when nothing changes.
export function addFoods(items = [], foods = []) {
  const have = new Set(items.map(keyOf))
  const fresh = []
  for (const f of foods) {
    const k = keyOf(f)
    if (!k || have.has(k)) continue
    have.add(k)
    fresh.push(f)
  }
  return fresh.length ? [...items, ...fresh] : items
}

export function removeFood(items = [], food) {
  const k = keyOf(food)
  const next = items.filter(f => keyOf(f) !== k)
  return next.length === items.length ? items : next
}

// Sets one field (status or portion) on one food; null clears it.
export function updateFood(items = [], food, field, value) {
  const k = keyOf(food)
  return items.map(f => {
    if (keyOf(f) !== k) return f
    const next = { ...f }
    if (value == null) delete next[field]
    else next[field] = value
    return next
  })
}

export const PORTIONS = [
  { value: 0.25, label: '¼' },
  { value: 0.5, label: '½' },
  { value: 0.75, label: '¾' },
  { value: 1, label: 'All' },
]
export const PORTION_LABEL = { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: 'all' }
