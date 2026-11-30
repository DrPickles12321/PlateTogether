import { useState } from 'react'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { PHASES } from '../lib/childProfile'
import { phaseMove } from '../lib/programs'

// The family's treatment phase, in the clinician's family header (roadmap E1). Moving forward asks the lead
// therapist to confirm the new phase's short checklist; moving back says plainly that it is common. Every change
// is kept in the family's record, with what was ticked. Only the lead therapist changes it (firestore.rules).
const phaseName = p => (p == null ? 'Not set' : (PHASES[p] || `Phase ${p}`).split(':')[0])
const day = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export default function PhasePicker({ phase }) {
  const { setChildPhase, isLeadClinician, phaseHistory = [] } = useFirebaseData()
  const [pending, setPending] = useState(null) // { to, move }
  const [ticked, setTicked] = useState([])
  const [busy, setBusy] = useState(false)
  const latest = phaseHistory[phaseHistory.length - 1]

  function choose(e) {
    const to = e.target.value === '' ? null : Number(e.target.value)
    const move = phaseMove(phase ?? null, to)
    if (move.direction === 'same') return
    if (move.direction === 'forward' && !move.checklist.length) { apply(to, []); return }
    if (move.direction === 'clear') { apply(null, []); return }
    setTicked([])
    setPending({ to, move })
  }

  async function apply(to, checked) {
    setBusy(true)
    await setChildPhase(to, { from: phase ?? null, checked }).catch(() => {})
    setBusy(false)
    setPending(null)
  }

  const toggle = id => setTicked(t => (t.includes(id) ? t.filter(x => x !== id) : [...t, id]))
  const allTicked = pending && pending.move.checklist.every(([id]) => ticked.includes(id))

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <label htmlFor="family-phase" style={{ fontSize: 14, color: 'var(--text-mid)' }}>Treatment phase</label>
        {isLeadClinician ? (
          <select id="family-phase" value={pending ? String(pending.to ?? '') : String(phase || '')} onChange={choose} disabled={busy}
            style={{ minHeight: 44, padding: '6px 10px', borderRadius: 'var(--radius)', border: '1.5px solid var(--border-mid)', background: 'white', color: 'var(--text-dark)', fontSize: 15, cursor: 'pointer', maxWidth: '100%' }}>
            <option value="">Not set</option>
            {Object.entries(PHASES).map(([n, text]) => <option key={n} value={n}>{text}</option>)}
          </select>
        ) : (
          <span id="family-phase" style={{ fontSize: 15, color: 'var(--text-dark)' }}>{phase ? PHASES[phase] : 'Not set'} <span style={{ color: 'var(--text-light)' }}>(the lead therapist sets this)</span></span>
        )}
      </div>

      {pending && (
        <div role="group" aria-label="Confirm the phase change" className="pt-unfold" style={{ marginTop: 12 }}>
        <div style={{ padding: '12px 14px', background: 'var(--ink-light)', maxWidth: 560 }}>
          {pending.move.direction === 'forward' ? (
            <>
              <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>Before moving to {phaseName(pending.to)}, confirm:</p>
              {pending.move.checklist.map(([id, text]) => (
                <label key={id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', fontSize: 14, cursor: 'pointer', lineHeight: 1.4 }}>
                  <input type="checkbox" checked={ticked.includes(id)} onChange={() => toggle(id)} style={{ width: 18, height: 18, marginTop: 1, flex: 'none' }} />
                  {text}
                </label>
              ))}
            </>
          ) : (
            <p style={{ fontSize: 15, lineHeight: 1.45 }}>Move back to {phaseName(pending.to)}? Moving back is common in treatment and isn't a failure.</p>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" disabled={busy || (pending.move.direction === 'forward' && !allTicked)} onClick={() => apply(pending.to, ticked)}>
              {busy ? 'Saving…' : `Move to ${phaseName(pending.to)}`}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
        </div>
      )}

      {latest && !pending && (
        <details style={{ marginTop: 6, fontSize: 13, color: 'var(--text-mid)' }}>
          <summary style={{ cursor: 'pointer', minHeight: 32, display: 'flex', alignItems: 'center' }}>
            {latest.at ? `${phaseName(latest.to)} since ${day(latest.at)}, set by ${latest.byName}` : `${phaseName(latest.to)}, set by ${latest.byName}`} · phase history
          </summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
            {[...phaseHistory].reverse().map((c, i) => (
              <li key={i}>
                {c.at ? `${day(c.at)}: ` : ''}{phaseName(c.from)} → {phaseName(c.to)}
                {c.checked.length > 0 && ` (${c.checked.length} item${c.checked.length === 1 ? '' : 's'} confirmed)`}, by {c.byName}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
