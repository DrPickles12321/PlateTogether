import { useFirebaseData } from '../contexts/FirebaseDataContext'
import BottomSheet from './BottomSheet'
import MealFoods from './MealFoods'
import DistressScale from './DistressScale'
import Icon, { OutcomeMark } from './Icon'
import { OUTCOME_META, OUTCOME_ORDER } from '../lib/outcomes'

// Everything about one meal in one place, on phones and desktop alike: what was served, how it
// went, how hard it was, and the time. Each tap saves on its own, so "Done" only closes.
export default function MealSheet({ open, date, meal, time, title, onClose }) {
  const { mealStatuses = {}, setMealStatus, mealDistress = {}, setMealDistress, updateMealTime } = useFirebaseData()
  const status = meal ? mealStatuses[date]?.[meal.key] ?? null : null
  const distress = meal ? mealDistress[date]?.[meal.key] || null : null

  return (
    <BottomSheet
      open={open && !!meal}
      onClose={onClose}
      title={title}
      footer={<button type="button" className="btn btn-primary btn-block btn-lg" onClick={onClose}>Done</button>}
    >
      {meal && (
        <div style={{ display: 'grid', gap: 22, paddingBottom: 4 }}>
          <MealFoods date={date} mealKey={meal.key} mealLabel={meal.label} />

          <section aria-labelledby="meal-went">
            <h3 id="meal-went" style={heading3}>How did it go?</h3>
            <div role="group" aria-labelledby="meal-went" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {OUTCOME_ORDER.map(key => {
                const m = OUTCOME_META[key]
                const on = status === key
                return (
                  <button key={key} type="button" aria-pressed={on} onClick={() => setMealStatus(date, meal.key, on ? null : key)} style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4,
                    minHeight: 64, padding: '6px 2px', borderRadius: 'var(--radius)', cursor: 'pointer',
                    fontSize: 14, fontWeight: 700, lineHeight: 1.15, WebkitTapHighlightColor: 'transparent',
                    border: `2px solid ${on ? 'var(--ink)' : 'var(--border-mid)'}`,
                    background: on ? 'var(--ink-light)' : 'white', color: on ? 'var(--ink-hover)' : m.color,
                  }}><OutcomeMark mark={m.mark} size={20} color="currentColor" />{m.label}</button>
                )
              })}
            </div>
            <p role="status" style={{ fontSize: 14, color: 'var(--text-mid)', minHeight: 20, marginTop: 6 }}>
              {status ? 'Saved.' : ''}
            </p>
          </section>

          {status && status !== 'skipped' && (
            <DistressScale distress={distress} onSet={patch => setMealDistress(date, meal.key, patch)} />
          )}

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--text-dark)', fontWeight: 600 }}>
            <Icon name="clock" size={18} style={{ color: 'var(--ink)' }} />
            Time
            <input type="time" value={time || ''} onChange={e => e.target.value && updateMealTime(date, meal.key, e.target.value)} style={{
              minHeight: 44, border: '1.5px solid var(--border-mid)', background: 'white', borderRadius: 'var(--radius)',
              padding: '6px 10px', fontSize: 16, color: 'var(--text-dark)',
            }} />
          </label>
        </div>
      )}
    </BottomSheet>
  )
}

const heading3 = { fontSize: 16, fontWeight: 700, color: 'var(--text-dark)', marginBottom: 8 }
