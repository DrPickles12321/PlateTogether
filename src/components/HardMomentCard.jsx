import Icon from './Icon'
import { HARD_MEAL } from '../lib/supportCopy'

// Answers a hard meal in place, right under the meal the parent just logged: one steady line and
// the people who can help, one tap away. It never judges the meal or gives advice.
export default function HardMomentCard({ onPlan, onMessage, onHelp, onDismiss }) {
  return (
    <div
      role="status"
      className="nb-ink-settle"
      style={{
        padding: '12px 14px', borderRadius: 'var(--radius)',
        background: 'var(--ink-light)', border: '1px solid var(--ink-mid)',
      }}
    >
      <p className="font-hand" style={{ fontSize: 18, fontWeight: 600, color: 'var(--ink)', marginBottom: 4 }}>{HARD_MEAL.title}</p>
      <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--text-dark)', marginBottom: 12 }}>{HARD_MEAL.body}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={onPlan} className="btn btn-primary"><Icon name="notes" size={18} />{HARD_MEAL.planAction}</button>
        <button onClick={onMessage} className="btn btn-secondary"><Icon name="message" size={18} />{HARD_MEAL.messageAction}</button>
        <button onClick={onHelp} className="btn btn-secondary"><Icon name="help" size={18} />{HARD_MEAL.helpAction}</button>
        <button onClick={onDismiss} className="btn btn-quiet">{HARD_MEAL.dismiss}</button>
      </div>
    </div>
  )
}

