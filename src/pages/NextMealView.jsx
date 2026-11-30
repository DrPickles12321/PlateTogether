import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { useIsMobile } from '../hooks/useIsMobile'
import { localIsoDate } from '../lib/constants'
import { JUST_HAPPENED_MINUTES, NEXT_MEALS, clockNow, pickNextMeal, shortTime, timeUntil } from '../lib/nextMeal'
import { sameAsYesterday, STATUS_TO_OUTCOME } from '../lib/quickLog'
import { OUTCOME_META, OUTCOME_ORDER } from '../lib/outcomes'
import { quietSpell } from '../lib/quietSpell'
import { loggerName } from '../lib/firestoreViews'
import { useAuth } from '../contexts/AuthContext'
import { CALM, QUICK_LOG } from '../lib/supportCopy'
import { OutcomeMark } from '../components/Icon'
import HelpSheet from '../components/HelpSheet'
import CheckinCard from '../components/CheckinCard'
import InstallCard from '../components/InstallCard'

// The parent's home: a forest band with the one meal that matters now and how the day has gone
// so far, then one tap to say how it went, with what the care plan says about it alongside. A busy
// parent should never need more than that; foods and how hard it was are optional, on LogMealView.
// On a phone it is one column; on a computer the band and the log sit on the left, the plan on the right.
const label13 = { fontSize: 13, fontWeight: 600, color: 'var(--ink)', padding: '18px 20px 6px' }

export default function NextMealView() {
  const { mealStatuses = {}, allMealItems = {}, setMealStatus } = useOutletContext()
  const { mealTimesByDate = {}, assignedChallenges = [], carePlan, mealLoggedBy = {}, caregivers = [], quickLogMeal } = useFirebaseData()
  const isMobile = useIsMobile()
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [justSaved, setJustSaved] = useState(() => location.state?.saved || null)
  const [helpOpen, setHelpOpen] = useState(false)

  // The "Saved" line arrives through navigation state; clear it so a reload doesn't show it again.
  useEffect(() => {
    if (location.state?.saved) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])

  const today = localIsoDate()
  const clock = clockNow()
  const statuses = mealStatuses[today] || {}
  const times = mealTimesByDate[today] || {}
  const next = pickNextMeal({ statuses, times, now: clock })
  const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const minutesPast = next ? toMin(clock) - toMin(next.time) : -1
  const nextWord = minutesPast < 0 ? 'Up next' : minutesPast <= JUST_HAPPENED_MINUTES ? 'Now' : 'Not logged yet'
  const missed = NEXT_MEALS.filter(m => !statuses[m.key]).map(m => m.label.toLowerCase())
  const missedList = missed.length > 1 ? `${missed.slice(0, -1).join(', ')} and ${missed[missed.length - 1]}` : missed[0]
  const lastTime = next ? sameAsYesterday(allMealItems, today, next.key) : []
  const challenges = (Array.isArray(assignedChallenges) ? assignedChallenges : []).map(c => c.name).filter(Boolean)
  const reminders = carePlan?.tableReminders || []
  const dateLabel = new Date(today + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })
  const soon = next ? timeUntil(next.time) : ''
  const edge = isMobile
    ? { borderTop: '1px solid var(--rule)', borderBottom: '1px solid var(--rule)' }
    : { border: '1px solid var(--rule)' }

  const away = quietSpell(mealStatuses, today).quiet

  function undo() {
    if (!justSaved) return
    setMealStatus(today, justSaved.key, null)
    setJustSaved(null)
  }

  // One tap saves. "Didn't eat" goes on to the family's refusal plan, as it does from the full log screen.
  function logNow(status) {
    if (!next) return
    if (status === 'skipped') setMealStatus(today, next.key, 'skipped')
    else quickLogMeal(today, next.key, { outcome: STATUS_TO_OUTCOME[status] })
    if (status === 'refused') navigate(`/parent/next/refused/${today}/${next.key}`)
    else setJustSaved({ key: next.key, label: next.label, status })
  }

  const band = (
    <section aria-labelledby="next-title" style={{ background: 'var(--ink)', color: 'var(--on-ink)', padding: isMobile ? '8px 20px 18px' : '14px 28px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 15, color: 'var(--on-ink-soft)' }}>{dateLabel}</span>
        <button onClick={() => setHelpOpen(true)} style={{
          minHeight: 44, padding: '0 2px', border: 'none', background: 'none', color: 'var(--on-ink)',
          fontSize: 15, fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer',
        }}>Get help</button>
      </div>
      <h1 id="next-title" style={{ fontSize: isMobile ? 34 : 42, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1, color: 'var(--on-ink)' }}>
        {next ? `${next.label} at ${shortTime(next.time)}` : "That's today done."}
      </h1>
      {soon && <p style={{ fontSize: 16, color: 'var(--on-ink-soft)', marginTop: 4 }}>{soon}</p>}

      <ol aria-label="Today's meals" style={{
        listStyle: 'none', margin: isMobile ? '18px 0 0' : '24px 0 0', padding: '14px 0 0', borderTop: '1px solid rgba(250,249,246,0.22)',
        display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4,
      }}>
        {NEXT_MEALS.map(m => {
          const status = statuses[m.key]
          const isNext = next?.key === m.key
          const meta = OUTCOME_META[status]
          const mark = meta ? meta.mark : isNext ? 'next' : 'later'
          const word = meta ? meta.label : isNext ? nextWord : shortTime(times[m.key] || m.defaultTime)
          return (
            <li key={m.key} aria-current={isNext ? 'step' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <span key={`${m.key}-${status || ''}`} className={justSaved?.key === m.key && status ? 'pt-mark-in' : undefined} style={{ display: 'inline-flex', alignSelf: 'flex-start' }}>
                <OutcomeMark mark={mark === 'later' ? 'none' : mark} size={18} color={mark === 'later' ? 'rgba(250,249,246,0.45)' : 'var(--on-ink)'} />
              </span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{m.label}</span>
              <span style={{ fontSize: 13, color: isNext ? 'var(--apricot)' : 'var(--on-ink-soft)', fontWeight: isNext ? 600 : 400 }}>{word}</span>
              {status && mealLoggedBy[today]?.[m.key] && mealLoggedBy[today][m.key] !== user?.uid && (
                <span style={{ fontSize: 12, lineHeight: 1.3, color: 'var(--on-ink-soft)', overflowWrap: 'anywhere' }}>
                  by {loggerName(mealLoggedBy[today][m.key], { uid: user?.uid, caregivers })}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )

  // A line under the band after a tap, or after days away. It opens in place rather than jumping in.
  const notice = justSaved ? (
    <div className="pt-unfold" key={`saved-${justSaved.key}`}>
      <div role="status" style={{ ...edge, borderTop: 'none', background: 'var(--ink-light)', padding: '6px 8px 6px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 15 }}>Saved: {justSaved.label}, {OUTCOME_META[justSaved.status]?.label.toLowerCase()}.</span>
        <span style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          {justSaved.status !== 'skipped' && (
            <Link to={`/parent/next/log/${justSaved.key}`} className="btn btn-link">{QUICK_LOG.addDetails}</Link>
          )}
          <button onClick={undo} className="btn btn-link">Undo</button>
        </span>
      </div>
    </div>
  ) : away ? (
    <div className="pt-unfold">
      <p role="status" style={{ ...edge, borderTop: 'none', background: 'var(--ink-light)', padding: '12px 20px', fontSize: 15, lineHeight: 1.45 }}>
        {QUICK_LOG.welcomeBack}
      </p>
    </div>
  ) : null

  const plate = next && (lastTime.length > 0 || challenges.length > 0) && (
    <section aria-labelledby="plate">
      <h2 id="plate" style={{ ...label13, paddingTop: isMobile ? 18 : 0 }}>For {next.label.toLowerCase()}</h2>
      <div style={{ ...edge, background: 'white', paddingLeft: 20 }}>
        {lastTime.length > 0 && (
          <p style={{ padding: '12px 20px 12px 0', fontSize: 17, lineHeight: 1.35, borderBottom: challenges.length ? '1px solid var(--rule)' : 'none' }}>
            <span style={{ display: 'block', fontSize: 13, color: 'var(--text-light)' }}>Last time</span>
            {lastTime.map(f => f.name).join(', ')}
          </p>
        )}
        {challenges.length > 0 && (
          <p style={{ padding: '12px 20px 12px 0', fontSize: 17, display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span>Trying this week</span>
            <span style={{ color: 'var(--text-light)', textAlign: 'right' }}>{challenges.join(', ')}</span>
          </p>
        )}
      </div>
    </section>
  )

  const table = next && (
    <section aria-labelledby="table" style={{ marginTop: isMobile || plate ? 18 : 0, background: 'var(--ink-light)', padding: '14px 20px 16px' }}>
      <h2 id="table" style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-hover)', marginBottom: 4 }}>At the table</h2>
      {reminders.length > 0 ? (
        <>
          {reminders.map((r, i) => (
            <p key={i} style={{ padding: '8px 0', fontSize: 16, lineHeight: 1.4, borderBottom: '1px solid rgba(52,91,75,0.18)' }}>{r}</p>
          ))}
          <p style={{ fontSize: 13, color: 'var(--text-mid)', paddingTop: 10 }}>Written by your clinician.</p>
        </>
      ) : (
        <p style={{ fontSize: 15, color: 'var(--text-mid)', lineHeight: 1.5, paddingTop: 4 }}>
          Your clinician can add a few lines here to read at meal times. Ask about it at your next session.
        </p>
      )}
    </section>
  )

  const log = next ? (
    <section aria-labelledby="log-now" style={isMobile ? { padding: '18px 20px 4px' } : { ...edge, borderTop: 'none', background: 'white', padding: '20px 28px 22px' }}>
      <h2 id="log-now" style={{ fontSize: isMobile ? 19 : 21, fontWeight: 700, letterSpacing: '-0.01em' }}>{QUICK_LOG.heading(next.label)}</h2>
      <p style={{ fontSize: 14, color: 'var(--text-mid)', margin: '2px 0 10px' }}>{QUICK_LOG.hint}</p>
      <div role="group" aria-labelledby="log-now" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {OUTCOME_ORDER.map(key => {
          const m = OUTCOME_META[key]
          return (
            <button key={key} type="button" className="pt-press pt-choice" onClick={() => logNow(key)} style={{
              display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '8px 12px',
              borderRadius: 'var(--radius)', border: '1.5px solid var(--ink-mid)', background: 'white',
              color: 'var(--text-dark)', fontSize: 16, fontWeight: 600, textAlign: 'left', cursor: 'pointer',
              WebkitTapHighlightColor: 'transparent',
            }}>
              <OutcomeMark mark={m.mark} size={20} color={m.color} />
              <span style={{ minWidth: 0 }}>{m.label}</span>
            </button>
          )
        })}
      </div>
      <Link to={`/parent/next/log/${next.key}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 4, fontSize: 15, fontWeight: 600 }}>
        {QUICK_LOG.details}
      </Link>
      <Link to={`/parent/next/hard/${next.key}`} className="pt-press" style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 56, marginTop: 10,
        borderRadius: 'var(--radius)', border: '1.5px solid var(--ink-mid)', background: 'white', color: 'var(--ink)', textDecoration: 'none',
      }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>{CALM.entry}</span>
        <span style={{ fontSize: 13, color: 'var(--text-mid)' }}>{CALM.entryHint}</span>
      </Link>
    </section>
  ) : (
    <p style={{ fontSize: 16, color: 'var(--text-mid)', lineHeight: 1.5, padding: isMobile ? '18px 20px 0' : '20px 28px', ...(isMobile ? {} : { ...edge, borderTop: 'none', background: 'white' }) }}>
      {missed.length
        ? `Nothing more to log today. ${missedList[0].toUpperCase()}${missedList.slice(1)} ${missed.length === 1 ? "wasn't" : "weren't"} written down; you can add ${missed.length === 1 ? 'it' : 'them'} from Today if you like.`
        : 'Every meal today has been written down. You can look back at the day or the week any time.'}
    </p>
  )

  const seeAll = (
    <Link to="/parent/daily" style={{ display: 'flex', alignItems: 'center', justifyContent: isMobile ? 'center' : 'flex-start', minHeight: 44, fontSize: 15, fontWeight: 600 }}>
      See all of today
    </Link>
  )

  const help = <HelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} />

  if (isMobile) {
    return (
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
        {band}
        {notice}
        {plate}
        {table}
        {log}
        {seeAll}
        <CheckinCard />
        <div style={{ padding: '0 16px' }}><InstallCard dismissible /></div>
        {help}
      </div>
    )
  }

  return (
    <div style={{
      maxWidth: 1080, margin: '0 auto', width: '100%', paddingTop: 12,
      display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: 28, alignItems: 'start',
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {band}
        {notice}
        {log}
      </div>
      <aside aria-label="For this meal" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {plate}
        {table}
        {seeAll}
        <CheckinCard flush />
      </aside>
      {help}
    </div>
  )
}
