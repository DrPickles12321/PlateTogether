import { useEffect, useRef, useState } from 'react'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import AddFoodSheet from './AddFoodSheet'
import Icon, { OutcomeMark } from './Icon'
import { sameAsYesterday, recentFoods } from '../lib/quickLog'
import { addFoods, removeFood, updateFood, PORTIONS, PORTION_LABEL } from '../lib/mealFoods'
import { OUTCOME_META } from '../lib/outcomes'

// "What was served" for one meal: the foods in it, one-tap repeats (yesterday's meal, recent foods)
// and the full add-food search. Everything is a tap; nothing is dragged.
const FOOD_OUTCOMES = ['okay', 'difficult', 'refused']
const keyOf = f => f.id || f.name
const NONE = []

export default function MealFoods({ date, mealKey, mealLabel, heading = 'What was served' }) {
  const { allMealItems = {}, setMealItems, mealStatuses = {}, setMealStatus } = useFirebaseData()
  const items = allMealItems[date]?.[mealKey] || NONE
  const [adding, setAdding] = useState(false)
  const [openKey, setOpenKey] = useState(null)
  const yesterday = items.length ? [] : sameAsYesterday(allMealItems, date, mealKey)
  const recent = recentFoods(allMealItems, { date, mealType: mealKey, exclude: items, limit: 6 })

  // Each change builds on the list as last written, not as last rendered: two quick taps would
  // otherwise both start from the same list and the second would drop the first.
  const latest = useRef(items)
  useEffect(() => { latest.current = items }, [items])

  function write(change) {
    const current = latest.current
    const next = change(current)
    if (next === current) return
    latest.current = next
    setMealItems(date, mealKey, next)
    // Adding food to a meal marked "Not served" means it was served after all.
    if (next.length > current.length && mealStatuses[date]?.[mealKey] === 'skipped') setMealStatus(date, mealKey, null)
  }

  return (
    <section aria-labelledby={`foods-${mealKey}`}>
      <h3 id={`foods-${mealKey}`} style={heading3}>{heading}</h3>

      {items.length === 0 ? (
        <p style={{ fontSize: 15, color: 'var(--text-mid)', marginBottom: 10 }}>Nothing added yet.</p>
      ) : (
        <ul style={list}>
          {items.map((food, i) => {
            const k = keyOf(food)
            const open = openKey === k
            const outcome = OUTCOME_META[food.status]
            const detail = [food.portion != null && food.portion < 1 ? `Ate ${PORTION_LABEL[food.portion]}` : null, outcome?.label].filter(Boolean).join(' · ')
            return (
              <li key={k} style={{ borderBottom: i === items.length - 1 ? 'none' : '1px solid var(--rule)' }}>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <button type="button" onClick={() => setOpenKey(open ? null : k)} aria-expanded={open} style={rowButton}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 16, overflowWrap: 'anywhere' }}>{food.name}</span>
                      <span style={{ display: 'block', fontSize: 13, color: 'var(--text-mid)' }}>{detail || 'How much was eaten?'}</span>
                    </span>
                    <Icon name={open ? 'up' : 'down'} size={18} style={{ color: 'var(--ink)', flexShrink: 0 }} />
                  </button>
                  <button type="button" onClick={() => write(cur => removeFood(cur, food))} aria-label={`Remove ${food.name}`} className="btn btn-icon" style={{ color: 'var(--text-mid)', background: 'none' }}>
                    <Icon name="close" size={18} />
                  </button>
                </div>
                {open && (
                  <div style={{ padding: '2px 12px 14px', display: 'grid', gap: 6 }}>
                    <p style={caption}>How much was eaten</p>
                    <div role="group" aria-label={`How much ${food.name} was eaten`} style={choiceRow}>
                      {PORTIONS.map(p => {
                        const on = food.portion === p.value
                        return (
                          <button key={p.value} type="button" aria-pressed={on} style={chip(on)}
                            onClick={() => write(cur => updateFood(cur, food, 'portion', on ? null : p.value))}
                          >{p.label}</button>
                        )
                      })}
                    </div>
                    <p style={caption}>How it went</p>
                    <div role="group" aria-label={`How ${food.name} went`} style={choiceRow}>
                      {FOOD_OUTCOMES.map(key => {
                        const m = OUTCOME_META[key]
                        const on = food.status === key
                        return (
                          <button key={key} type="button" aria-pressed={on} style={chip(on)}
                            onClick={() => write(cur => updateFood(cur, food, 'status', on ? null : key))}
                          ><OutcomeMark mark={m.mark} size={14} color="currentColor" />{m.label}</button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {yesterday.length > 0 && (
        <button type="button" className="btn btn-quiet btn-block" onClick={() => write(cur => addFoods(cur, yesterday))}
          style={{ justifyContent: 'flex-start', textAlign: 'left', marginBottom: 8 }}>
          <Icon name="repeat" size={18} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Same as yesterday: {yesterday.map(f => f.name).join(', ')}
          </span>
        </button>
      )}

      {recent.length > 0 && (
        <div role="group" aria-label="Recent foods" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {recent.map(food => (
            <button key={keyOf(food)} type="button" onClick={() => write(cur => addFoods(cur, [food]))} aria-label={`Add ${food.name}`} style={{ ...chip(false), gap: 4 }}>
              <Icon name="plus" size={14} />{food.name}
            </button>
          ))}
        </div>
      )}

      <button type="button" className="btn btn-secondary btn-block" onClick={() => setAdding(true)}>
        <Icon name="plus" size={18} />{items.length ? 'Add another food' : 'Add food'}
      </button>

      <AddFoodSheet
        open={adding}
        onClose={() => setAdding(false)}
        mealLabel={mealLabel}
        mealKey={mealKey}
        date={date}
        allMealItems={allMealItems}
        mealItems={items}
        onAddToMeal={food => write(cur => addFoods(cur, [food]))}
        onAddManyToMeal={foods => write(cur => addFoods(cur, foods))}
        onRemoveFromMeal={food => write(cur => removeFood(cur, food))}
      />
    </section>
  )
}

const heading3 = { fontSize: 16, fontWeight: 700, color: 'var(--text-dark)', marginBottom: 8 }
const list = { listStyle: 'none', margin: '0 0 10px', padding: 0, border: '1px solid var(--rule-strong)', borderRadius: 'var(--radius)', background: 'white' }
const rowButton = {
  flex: 1, minWidth: 0, minHeight: 52, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 4px 6px 12px',
  border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', color: 'var(--text-dark)',
}
const choiceRow = { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }
const caption = { fontSize: 13, fontWeight: 600, color: 'var(--text-mid)' }
function chip(on) {
  return {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, minWidth: 48, padding: '0 12px',
    borderRadius: 'var(--radius)', fontSize: 15, fontWeight: 600, cursor: 'pointer',
    border: `1.5px solid ${on ? 'var(--ink)' : 'var(--border-mid)'}`,
    background: on ? 'var(--ink-light)' : 'white', color: on ? 'var(--ink-hover)' : 'var(--text-dark)',
  }
}
