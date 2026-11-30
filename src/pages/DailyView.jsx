import { Fragment, useEffect, useState, useMemo } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import SupplementChecklist from '../components/SupplementChecklist'
import MealSheet from '../components/MealSheet'
import { useIsMobile } from '../hooks/useIsMobile'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { getWeekDates, localIsoDate } from '../lib/constants'
import HelpSheet from '../components/HelpSheet'
import HardMomentCard from '../components/HardMomentCard'
import Icon, { OutcomeMark } from '../components/Icon'
import { sameAsYesterday } from '../lib/quickLog'
import { addFoods } from '../lib/mealFoods'
import { OUTCOME_META, justBecameHard, needsSupport, outcomeLabel } from '../lib/outcomes'
import { hardMealNote } from '../lib/supportCopy'
import { unreadForFamily } from '../lib/noteThread'

// Width of the margin on the Today page: meal times sit here, left of the hairline.
const MARGIN = 56
const DESK_MARGIN = 76

function shortDate(iso) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function NeedHelpButton({ onClick }) {
  return (
    <button type="button" className="btn btn-secondary" onClick={onClick} style={{ flexShrink: 0 }}>
      <Icon name="help" size={18} />Need help
    </button>
  )
}

function DayStepButton({ dir, onClick, label }) {
  return (
    <button type="button" className="btn btn-secondary btn-icon" onClick={onClick} aria-label={label}>
      <Icon name={dir < 0 ? 'left' : 'right'} size={20} />
    </button>
  )
}

const DAYS = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
]

const DEFAULT_MEAL_TIMES = {
  breakfast: '08:00',
  lunch: '13:00',
  snack: '15:30',
  dinner: '19:00',
}

const MEALS = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch',     label: 'Lunch' },
  { key: 'snack',     label: 'Snack' },
  { key: 'dinner',    label: 'Dinner' },
]

function getTodayKey() {
  const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  return days[new Date().getDay()]
}

const TODAY_ISO = localIsoDate()

function clockParts(value) {
  const [h = '08', m = '00'] = (value || '08:00').split(':')
  const hour = Number(h)
  return { hm: `${hour % 12 === 0 ? 12 : hour % 12}:${String(m).padStart(2, '0')}`, period: hour >= 12 ? 'PM' : 'AM' }
}

// ─── One meal line: time in the margin, what was served, and one clear action ───

function MealRow({ meal, items, status, time, margin, large, onOpen, onSkip, yesterdayItems, onRepeat }) {
  const outcome = OUTCOME_META[status]
  const { hm, period } = clockParts(time)
  const summary = items.length
    ? items.map(f => f.name).join(', ')
    : status === 'skipped' ? 'Not served' : status ? 'No foods added' : 'Not logged yet'

  return (
    <div style={{ borderBottom: '1px solid var(--rule)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: `${margin}px minmax(0, 1fr) auto`, alignItems: 'center', minHeight: large ? 72 : 64 }}>
        <span style={{ fontSize: 13, color: 'var(--text-mid)', textAlign: 'center', lineHeight: 1.2 }}>
          {hm}<br />{period}
        </span>

        <button type="button" onClick={onOpen} aria-label={`${meal.label}: ${summary}. Open`} style={{
          all: 'unset', boxSizing: 'border-box', cursor: 'pointer', padding: '12px 10px 12px 14px',
          minWidth: 0, minHeight: large ? 72 : 64, display: 'flex', flexDirection: 'column', justifyContent: 'center',
        }}>
          <span className="font-hand" style={{ fontSize: large ? 21 : 19, fontWeight: 600, color: 'var(--text-dark)', lineHeight: 1.25 }}>{meal.label}</span>
          <span style={{
            fontSize: 14, color: items.length ? 'var(--text-dark)' : 'var(--text-mid)', marginTop: 2,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{summary}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingRight: 12 }}>
          {status ? (
            <button type="button" className="btn btn-secondary" onClick={onOpen} aria-label={`${meal.label}: ${outcome?.label}. Change`}>
              <OutcomeMark mark={outcome?.mark} size={16} color="currentColor" />{outcome?.label}
            </button>
          ) : (
            <>
              {!items.length && (
                <button type="button" className="btn btn-quiet" onClick={onSkip} aria-label={`Skip ${meal.label}`}>Skip</button>
              )}
              <button type="button" className="btn btn-primary" onClick={onOpen} aria-label={`Log ${meal.label}`} style={{ paddingInline: 20 }}>Log</button>
            </>
          )}
        </div>
      </div>

      {/* One-tap repeat of yesterday's meal, without opening anything */}
      {!items.length && !status && yesterdayItems.length > 0 && (
        <div style={{ padding: `0 12px 12px ${margin + 14}px` }}>
          <button type="button" className="btn btn-quiet btn-block" onClick={onRepeat} style={{ justifyContent: 'flex-start', textAlign: 'left' }}>
            <Icon name="repeat" size={18} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Same as yesterday: {yesterdayItems.map(f => f.name).join(', ')}
            </span>
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Mobile supplements: collapsible "N of M" row ────────────────────────────

function MobileSupplements({ checkedSupplements, onToggleChecked, prescribedSupplements }) {
  const [open, setOpen] = useState(false)
  const total = prescribedSupplements.length
  const done = prescribedSupplements.filter(n => checkedSupplements.has(n)).length

  // When nothing is prescribed yet, still show the section (matches desktop)
  // rather than hiding supplements entirely.
  if (total === 0) {
    return (
      <div style={{ marginTop: 14 }}>
        <SupplementChecklist
          checkedSupplements={checkedSupplements}
          onToggleChecked={onToggleChecked}
          prescribedSupplements={prescribedSupplements}
        />
      </div>
    )
  }

  return (
    <div style={{ marginTop: 14 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 14px', minHeight: 48, borderRadius: 'var(--radius)',
          background: 'white', border: '1.5px solid var(--border)',
          cursor: 'pointer', fontFamily: "var(--font-ui)",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--coral)' }}>
          Supplements · {done} of {total}
        </span>
        <Icon name={open ? 'up' : 'down'} size={16} style={{ color: 'var(--text-mid)' }} />
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <SupplementChecklist
            checkedSupplements={checkedSupplements}
            onToggleChecked={onToggleChecked}
            prescribedSupplements={prescribedSupplements}
          />
        </div>
      )}
    </div>
  )
}

// ─── Desktop side panel: the newest note and a way into the conversation ─────

function NotesPeek({ clinicianNotes, parentNotes, clinicianNotesRead }) {
  const unread = unreadForFamily(clinicianNotes, clinicianNotesRead).length
  const latest = [
    ...clinicianNotes.filter(n => n.body).map(n => ({ body: n.body, at: n.created_at, team: true })),
    ...parentNotes.filter(n => n.body).map(n => ({ body: n.body, at: n.created_at, team: false })),
  ].sort((a, b) => (b.at || '').localeCompare(a.at || ''))[0]

  return (
    <section aria-labelledby="notes-peek" style={{ border: '1px solid var(--rule-strong)', borderRadius: 'var(--radius)', padding: '12px 14px' }}>
      <h2 id="notes-peek" style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>
        Notes{unread > 0 && <span style={{ color: 'var(--text-dark)', fontWeight: 600 }}> · {unread} new from your care team</span>}
      </h2>
      {latest ? (
        <>
          <p style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 2 }}>{latest.team ? 'Care team' : 'Your family'}</p>
          <p style={{ fontSize: 14, color: 'var(--text-dark)', lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{latest.body}</p>
        </>
      ) : (
        <p style={{ fontSize: 14, color: 'var(--text-mid)', lineHeight: 1.45 }}>No notes yet.</p>
      )}
      <Link to="/parent/notes" className="btn btn-secondary btn-block" style={{ marginTop: 10 }}>Open notes</Link>
    </section>
  )
}

// ─── Main view ────────────────────────────────────────────────────────────────

export default function DailyView() {
  const { clinicianNotes = [], parentNotes = [], clinicianNotesRead = {}, mealStatuses = {}, weekOffset = 0, setWeekOffset, setMealStatus } = useOutletContext()
  const [selectedDay, setSelectedDay] = useState(getTodayKey)
  const [sheetMealKey, setSheetMealKey] = useState(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const navigate = useNavigate()
  const [helpNote, setHelpNote] = useState('')
  // The hard-meal card answers a meal just logged here: opening a meal keeps how it stood, and closing its sheet
  // offers the card only if this edit made it hard (lib/outcomes.js justBecameHard). Old hard meals stay quiet.
  const [offered, setOffered] = useState(() => new Set())
  const [opened, setOpened] = useState(null)
  const isMobile = useIsMobile()

  const {
    supplementLog, toggleSupplement,
    allMealItems = {}, setMealItems,
    mealTimesByDate = {},
    prescribedSupplements,
    mealDistress,
  } = useFirebaseData()

  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset])
  const selectedDate = weekDates[selectedDay]
  const checkedSupplements = useMemo(() => new Set(supplementLog[selectedDate] || []), [supplementLog, selectedDate])
  const mealTimes = { ...DEFAULT_MEAL_TIMES, ...(mealTimesByDate[selectedDate] || {}) }
  const isToday = selectedDate === TODAY_ISO
  const dateObj = new Date(selectedDate + 'T12:00:00')
  const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' })
  const dateLabel = dateObj.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  const sheetMeal = MEALS.find(m => m.key === sheetMealKey) || null

  useEffect(() => { document.title = 'Today · Plate Together' }, [])

  function openHelp(note) {
    setHelpNote(note)
    setHelpOpen(true)
  }

  function goToToday() {
    setWeekOffset(0)
    setSelectedDay(getTodayKey())
  }

  function stepDay(direction) {
    const idx = DAYS.findIndex(d => d.key === selectedDay)
    let nextIdx = idx + direction
    if (nextIdx < 0) {
      setWeekOffset(o => o - 1)
      nextIdx = DAYS.length - 1
    } else if (nextIdx >= DAYS.length) {
      setWeekOffset(o => o + 1)
      nextIdx = 0
    }
    setSelectedDay(DAYS[nextIdx].key)
  }

  const mealState = (date, mealKey) => ({
    status: mealStatuses[date]?.[mealKey] ?? null,
    distress: mealDistress?.[date]?.[mealKey] || null,
  })
  function openMeal(mealKey) {
    setOpened({ date: selectedDate, mealKey, before: mealState(selectedDate, mealKey) })
    setSheetMealKey(mealKey)
  }
  function closeMeal() {
    if (opened && justBecameHard(opened.before, mealState(opened.date, opened.mealKey))) {
      setOffered(prev => new Set(prev).add(`${opened.date}-${opened.mealKey}`))
    }
    setOpened(null)
    setSheetMealKey(null)
  }

  function repeatYesterday(mealKey, foods) {
    const items = allMealItems[selectedDate]?.[mealKey] || []
    const next = addFoods(items, foods)
    if (next !== items) setMealItems(selectedDate, mealKey, next)
  }

  const meals = (
    <section aria-label="Meals" key={selectedDate} className="pt-rise" style={{
      background: 'white',
      ...(isMobile
        ? { borderTop: '1px solid var(--rule-strong)', borderBottom: '1px solid var(--rule-strong)' }
        : { border: '1px solid var(--rule-strong)', borderRadius: 'var(--radius)', overflow: 'hidden' }),
      backgroundImage: `linear-gradient(to right, transparent ${(isMobile ? MARGIN : DESK_MARGIN) - 1}px, var(--margin) ${(isMobile ? MARGIN : DESK_MARGIN) - 1}px, var(--margin) ${isMobile ? MARGIN : DESK_MARGIN}px, transparent ${isMobile ? MARGIN : DESK_MARGIN}px)`,
    }}>
      {MEALS.map(meal => {
        const status = mealStatuses[selectedDate]?.[meal.key] ?? null
        const distress = mealDistress?.[selectedDate]?.[meal.key] || null
        const supportKey = `${selectedDate}-${meal.key}`
        const showSupport = offered.has(supportKey) && needsSupport({ status, distress })
        const yesterdayItems = sameAsYesterday(allMealItems, selectedDate, meal.key)
        return (
          <Fragment key={meal.key}>
            <MealRow
              meal={meal}
              items={allMealItems[selectedDate]?.[meal.key] || []}
              status={status}
              time={mealTimes[meal.key]}
              margin={isMobile ? MARGIN : DESK_MARGIN}
              large={!isMobile}
              onOpen={() => openMeal(meal.key)}
              onSkip={() => setMealStatus(selectedDate, meal.key, 'skipped')}
              yesterdayItems={yesterdayItems}
              onRepeat={() => repeatYesterday(meal.key, yesterdayItems)}
            />
            {showSupport && (
              <div className="pt-unfold"><div style={{ padding: `8px 12px 12px ${(isMobile ? MARGIN : DESK_MARGIN) + 8}px`, borderBottom: '1px solid var(--rule)' }}>
                <HardMomentCard
                  onPlan={() => navigate(`/parent/next/refused/${selectedDate}/${meal.key}`)}
                  onMessage={() => openHelp(hardMealNote({ mealLabel: meal.label, dateLabel: shortDate(selectedDate), outcomeLabel: outcomeLabel(status) }))}
                  onHelp={() => openHelp('')}
                  onDismiss={() => setOffered(prev => { const next = new Set(prev); next.delete(supportKey); return next })}
                />
              </div></div>
            )}
          </Fragment>
        )
      })}
    </section>
  )

  const sheets = (
    <>
      <MealSheet
        open={sheetMeal != null}
        date={selectedDate}
        meal={sheetMeal}
        time={sheetMeal ? mealTimes[sheetMeal.key] : null}
        title={sheetMeal ? (isToday ? sheetMeal.label : `${sheetMeal.label}, ${shortDate(selectedDate)}`) : ''}
        onClose={closeMeal}
      />
      <HelpSheet key={helpNote} open={helpOpen} defaultNote={helpNote} onClose={() => setHelpOpen(false)} />
    </>
  )

  const disclaimer = (
    <p style={{ fontSize: 13, color: 'var(--text-mid)', lineHeight: 1.55, marginTop: 28, maxWidth: '60ch' }}>
      Plate Together helps families and their care team plan meals. It is not a substitute for medical advice.
    </p>
  )

  if (isMobile) {
    return (
      <>
        <div style={{ maxWidth: 560, margin: '0 auto', width: '100%', padding: '4px 0 32px' }}>
          <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '12px 16px 4px' }}>
            <div style={{ minWidth: 0 }}>
              <h1 className="font-hand" style={{ fontSize: 32, fontWeight: 600, lineHeight: 1.1 }}>{isToday ? 'Today' : dayName}</h1>
              <p style={{ fontSize: 15, color: 'var(--text-mid)', marginTop: 4 }}>{isToday ? `${dayName}, ${dateLabel}` : dateLabel}</p>
            </div>
            <NeedHelpButton onClick={() => openHelp('')} />
          </header>

          <nav aria-label="Change day" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 16px 12px' }}>
            <DayStepButton dir={-1} label="Previous day" onClick={() => stepDay(-1)} />
            <DayStepButton dir={1} label="Next day" onClick={() => stepDay(1)} />
            {!isToday && <button type="button" className="btn btn-link" onClick={goToToday} style={{ marginLeft: 6 }}>Back to today</button>}
          </nav>

          {meals}

          <div style={{ padding: '0 16px' }}>
            <MobileSupplements
              checkedSupplements={checkedSupplements}
              onToggleChecked={nutrient => toggleSupplement(selectedDate, nutrient)}
              prescribedSupplements={prescribedSupplements}
            />
            {disclaimer}
          </div>
        </div>
        {sheets}
      </>
    )
  }

  return (
    <>
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', maxWidth: 1120, margin: '0 auto', width: '100%' }}>
        <main style={{ flex: 1, minWidth: 0, padding: '24px 32px', overflowY: 'auto' }}>
          <div style={{ maxWidth: 720, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 14 }}>
              <div>
                <h1 className="font-hand" style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.1 }}>{isToday ? 'Today' : dayName}</h1>
                <p style={{ fontSize: 15, color: 'var(--text-mid)', marginTop: 4 }}>{`${dayName}, ${dateLabel}`}</p>
              </div>
              <NeedHelpButton onClick={() => openHelp('')} />
            </div>

            <div style={{ marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <DayStepButton dir={-1} label="Previous week" onClick={() => setWeekOffset(o => o - 1)} />
                <span style={{ fontSize: 14, color: 'var(--text-dark)', fontWeight: 600, minWidth: 90, textAlign: 'center' }}>
                  {weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : weekOffset === 1 ? 'Next week' : `${shortDate(weekDates.mon)} – ${shortDate(weekDates.sun)}`}
                </span>
                <DayStepButton dir={1} label="Next week" onClick={() => setWeekOffset(o => o + 1)} />
                {!isToday && <button type="button" className="btn btn-link" onClick={goToToday} style={{ marginLeft: 6 }}>Back to today</button>}
              </div>
              <div role="tablist" aria-label="Day" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', border: '1px solid var(--rule-strong)', borderRadius: 'var(--radius)', overflow: 'hidden', background: 'white' }}>
                {DAYS.map(day => {
                  const dateIso = weekDates[day.key]
                  const dayIsToday = dateIso === TODAY_ISO
                  const isSelected = day.key === selectedDay
                  return (
                    <button
                      key={day.key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedDay(day.key)}
                      style={{
                        padding: '8px 4px', minHeight: 52, border: 'none', cursor: 'pointer',
                        borderBottom: isSelected ? '3px solid var(--ink)' : '3px solid transparent',
                        background: isSelected ? 'var(--ink-light)' : 'transparent',
                        color: isSelected ? 'var(--ink-hover)' : 'var(--text-dark)',
                        fontWeight: isSelected || dayIsToday ? 700 : 500, fontSize: 14,
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                      }}
                    >
                      <span>{day.label}{dayIsToday ? ' (today)' : ''}</span>
                      <span style={{ fontSize: 13, color: 'var(--text-mid)', fontWeight: 400 }}>{new Date(dateIso + 'T12:00:00').getDate()}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {meals}

            {disclaimer}
          </div>
        </main>

        <aside style={{ width: 260, flexShrink: 0, borderLeft: '1px solid var(--border)', padding: '24px 18px', overflowY: 'auto', background: 'white' }}>
          <NotesPeek clinicianNotes={clinicianNotes} parentNotes={parentNotes} clinicianNotesRead={clinicianNotesRead} />
          <div style={{ marginTop: 22 }}>
            <SupplementChecklist
              checkedSupplements={checkedSupplements}
              onToggleChecked={nutrient => toggleSupplement(selectedDate, nutrient)}
              prescribedSupplements={prescribedSupplements}
            />
          </div>
        </aside>
      </div>
      {sheets}
    </>
  )
}
