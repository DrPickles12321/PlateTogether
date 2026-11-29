import { useMemo, useState } from 'react'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { SectionCard } from '../pages/ClinicianView'
import { localIsoDate } from '../lib/constants'
import { buildEvidence, parseAnswer, urgentEntries, SUGGESTED_QUESTIONS } from '../lib/clinicianAssistant'
import { askAssistant } from '../lib/askAssistant'

// "Ask about this family" (roadmap goal 5, first version). Answers come only from this family's last four
// weeks in the app, each point with the entries behind it. Shown only when ASSISTANT_ON (lib/askAssistant.js).

const ERRORS = {
  'not-configured': 'The assistant is not set up on this build.',
  busy: 'Too many questions in a minute. Try again shortly.',
  unavailable: 'The assistant is not available right now. Nothing was lost.',
}

function dayLabel(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function Entry({ e }) {
  return (
    <li style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-dark)', padding: '6px 0', borderTop: '1px solid var(--rule)' }}>
      <span style={{ color: 'var(--text-mid)' }}>{dayLabel(e.date)} · {e.kind}</span><br />{e.text}
    </li>
  )
}

export default function ClinicianAssistantCard() {
  const {
    mealStatuses, allMealItems, mealDistress, parentNotesArray, clinicianNotes, hardMeals,
    checkins, familySessions, childProfile, noteMembers = [],
  } = useFirebaseData()
  const [question, setQuestion] = useState('')
  const [state, setState] = useState({ status: 'idle' })

  const evidence = useMemo(() => buildEvidence({
    mealStatuses, allMealItems, mealDistress, parentNotes: parentNotesArray, clinicianNotes, hardMeals,
    checkins, sessions: familySessions, today: localIsoDate(),
    names: [childProfile?.name, ...noteMembers.map(m => m.email?.split('@')[0])].filter(Boolean),
  }), [mealStatuses, allMealItems, mealDistress, parentNotesArray, clinicianNotes, hardMeals, checkins, familySessions, childProfile, noteMembers])
  const urgent = useMemo(() => urgentEntries(evidence), [evidence])

  async function ask(q) {
    const text = (q ?? question).trim()
    if (!text || state.status === 'asking') return
    setQuestion(text)
    setState({ status: 'asking' })
    try {
      const reply = await askAssistant({ question: text, evidence, phase: childProfile?.phase ? `Phase ${childProfile.phase}` : null })
      setState({ status: 'done', question: text, ...parseAnswer(reply, evidence) })
    } catch (err) {
      setState({ status: 'error', message: ERRORS[err.message] || ERRORS.unavailable })
    }
  }

  return (
    <SectionCard>
      <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-dark)' }}>Ask about this family</h3>
      <p style={{ fontSize: 13, color: 'var(--text-mid)', lineHeight: 1.5, margin: '2px 0 12px', maxWidth: '62ch' }}>
        Test version. It reads only this family's last four weeks in the app ({evidence.length} entries) and shows
        the entries behind each point. Suggestions to review, not a diagnosis or a plan.
      </p>

      {urgent.length > 0 && (
        <div role="alert" style={{ background: 'var(--highlight)', borderRadius: 'var(--radius)', padding: '10px 12px', marginBottom: 12 }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--highlight-ink)' }}>Notes that may need attention today</p>
          <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>{urgent.map(e => <Entry key={e.id} e={e} />)}</ul>
        </div>
      )}

      <div role="group" aria-label="Suggested questions" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {SUGGESTED_QUESTIONS.map(q => (
          <button key={q} type="button" className="btn btn-secondary" onClick={() => ask(q)} disabled={state.status === 'asking'}
            style={{ fontSize: 14, textAlign: 'left', justifyContent: 'flex-start', padding: '8px 12px' }}>
            {q}
          </button>
        ))}
      </div>
      <form onSubmit={e => { e.preventDefault(); ask() }} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <label htmlFor="assistant-q" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Your question</label>
        <input id="assistant-q" value={question} onChange={e => setQuestion(e.target.value)} maxLength={500} placeholder="Or ask your own question"
          style={{ flex: 1, minWidth: 0, minHeight: 48, padding: '0 12px', fontSize: 16, border: '1.5px solid var(--border-mid)', borderRadius: 'var(--radius)', background: 'white' }} />
        <button type="submit" className="btn btn-primary" disabled={!question.trim() || state.status === 'asking'} style={{ minHeight: 48 }}>Ask</button>
      </form>

      <div aria-live="polite" style={{ marginTop: 14 }}>
        {state.status === 'asking' && <p style={{ fontSize: 14, color: 'var(--text-mid)' }}>Reading the record…</p>}
        {state.status === 'error' && <p role="alert" style={{ fontSize: 14, color: 'var(--text-dark)' }}>{state.message}</p>}
        {state.status === 'done' && (
          <div>
            <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 6 }}>{state.question}</p>
            {state.unreadable || (state.points.length === 0 && !state.notInRecord) ? (
              <p style={{ fontSize: 14, color: 'var(--text-dark)' }}>No answer could be checked against the record. Try asking another way.</p>
            ) : (
              <ol style={{ listStyle: 'decimal', margin: 0, paddingLeft: 22, display: 'grid', gap: 10 }}>
                {state.points.map((p, i) => (
                  <li key={i} style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--text-dark)' }}>
                    {p.text}
                    <details style={{ marginTop: 4 }}>
                      <summary style={{ fontSize: 13, color: 'var(--ink)', cursor: 'pointer', minHeight: 32, display: 'flex', alignItems: 'center' }}>
                        Based on {p.evidence.length} {p.evidence.length === 1 ? 'entry' : 'entries'}
                      </summary>
                      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{p.evidence.map(e => <Entry key={e.id} e={e} />)}</ul>
                    </details>
                  </li>
                ))}
              </ol>
            )}
            {state.notInRecord && <p style={{ fontSize: 14, color: 'var(--text-mid)', marginTop: 10 }}>Not in the record: {state.notInRecord}</p>}
            {state.dropped > 0 && (
              <p style={{ fontSize: 13, color: 'var(--text-mid)', marginTop: 8 }}>
                {state.dropped} {state.dropped === 1 ? 'point was' : 'points were'} left out: no entry behind {state.dropped === 1 ? 'it' : 'them'}, or against the app's rules.
              </p>
            )}
            <p style={{ fontSize: 12, color: 'var(--text-light)', marginTop: 10 }}>Written by Claude from the entries shown. Check them before acting.</p>
          </div>
        )}
      </div>
    </SectionCard>
  )
}
