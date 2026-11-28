import { Fragment, useEffect, useState, useMemo } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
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
import { OUTCOME_META, needsSupport, outcomeLabel } from '../lib/outcomes'
import { hardMealNote } from '../lib/supportCopy'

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

// ─── Notes ───────────────────────────────────────────────────────────────────

export function ParentNoteSection({ note, selectedDate, onSave, onDelete }) {
  const [body, setBody] = useState(note?.body || '')
  const [isSaving, setIsSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState('idle')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    setBody(note?.body || '')
    setSaveStatus('idle')
    setConfirmDelete(false)
  }, [selectedDate])

  const isDirty = body.trim() !== (note?.body?.trim() || '')
  const isRead = !!note?.read_at

  async function handleSave() {
    if (!isDirty || isSaving) return
    setIsSaving(true)
    setSaveStatus('idle')
    try {
      await onSave(body.trim())
      setSaveStatus('saved')
    } catch {
      setSaveStatus('error')
    } finally {
      setIsSaving(false)
    }
  }

  function handleDelete() {
    onDelete?.(note.id)
    setBody('')
    setSaveStatus('idle')
    setConfirmDelete(false)
  }

  return (
    <div style={{ marginTop: 24, position: 'relative', paddingTop: 14 }}>

      {/* Notebook card */}
      <div style={{
        background: 'white', border: '1px solid var(--border)',
        borderRadius: 'var(--radius)', overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          padding: '12px 20px 8px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          borderBottom: '1px solid var(--border)',
        }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--coral)', fontFamily: 'inherit' }}>
            Parent Note
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {isRead && (
              <span style={{ fontSize: 13, color: 'var(--mint)', fontWeight: 500 }}><Icon name="tick" size={15} style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 4 }} />Clinician read</span>
            )}
            {onDelete && note?.id && (
              confirmDelete ? (
                <span style={{ fontSize: 13, color: 'var(--text-light)', whiteSpace: 'nowrap' }}>
                  Delete this note?{' '}
                  <button
                    onClick={handleDelete}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--pink)', fontWeight: 700, fontSize: 13, padding: 0, fontFamily: 'inherit' }}
                  >Yes</button>
                  {' / '}
                  <button
                    onClick={() => setConfirmDelete(false)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-light)', fontSize: 13, padding: 0, fontFamily: 'inherit' }}
                  >Cancel</button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-light)', fontSize: 13, padding: 0, fontFamily: 'inherit' }}
                >Delete note</button>
              )
            )}
          </div>
        </div>

        <div style={{ padding: '12px 16px' }}>
          <div>
            <label htmlFor="parent-note-body" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Note for your care team</label>
            <textarea
              id="parent-note-body"
              value={body}
              onChange={e => { setBody(e.target.value); setSaveStatus('idle') }}
              placeholder="Write a note for your care team..."
              rows={4}
              maxLength={1000}
              style={{
                width: '100%', border: '1.5px solid var(--border-mid)', borderRadius: 'var(--radius)', background: 'white',
                resize: 'vertical', fontSize: 15, fontFamily: 'inherit',
                color: 'var(--text-dark)', lineHeight: 1.5,
                padding: '10px 12px', boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        {/* Footer */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 20px 12px',
          borderTop: '1px solid var(--border)',
        }}>
          <span style={{ fontSize: 13, color: 'var(--text-light)' }}>{body.length} / 1000</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {saveStatus === 'saved' && !isDirty && (
              <span style={{ fontSize: 13, color: 'var(--mint)', fontWeight: 500 }}><Icon name="tick" size={15} style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 4 }} />Saved</span>
            )}
            {saveStatus === 'error' && (
              <span style={{ fontSize: 13, color: 'var(--pink)', fontWeight: 500 }}>Failed to save</span>
            )}
            <button
              onClick={handleSave}
              disabled={!isDirty || isSaving}
              style={{
                background: !isDirty || isSaving ? 'rgba(35,64,142,0.15)' : 'var(--ink)',
                color: !isDirty || isSaving ? 'var(--text-light)' : 'white',
                border: 'none', borderRadius: 'var(--radius)', padding: '6px 18px', minHeight: 44,
                fontSize: 14, fontWeight: 600,
                cursor: (!isDirty || isSaving) ? 'default' : 'pointer',
                fontFamily: 'inherit', transition: 'all 0.15s',

              }}
            >
              {isSaving ? 'Saving…' : note?.id ? 'Update note' : 'Save note'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Daily progress panel ─────────────────────────────────────────────────────

export function ClinicianNotesSidebar({
  clinicianNotes, clinicianNotesRead, markClinicianNoteRead, savedClinicianNotes, saveClinicianNote, unsaveClinicianNote, clearAllSavedNotes,
  hiddenNoteIds = [], onHideNote, onUnhideNote,
}) {
  const [showSaved, setShowSaved] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [expandedNoteId, setExpandedNoteId] = useState(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmHideLatest, setConfirmHideLatest] = useState(false)

  useEffect(() => {
    if (savedClinicianNotes.length === 0) { setShowSaved(false); setConfirmClear(false) }
  }, [savedClinicianNotes.length])

  const today = localIsoDate()
  // Hidden notes never surface as "latest" — otherwise dismissing the
  // featured note would leave it right back on screen.
  const visibleNotes = clinicianNotes.filter(n => !hiddenNoteIds.includes(n.id))
  const todayNote = visibleNotes.find(n => n.created_at && localIsoDate(new Date(n.created_at)) === today)
  const latest = todayNote || visibleNotes[0] || null

  useEffect(() => { setConfirmHideLatest(false) }, [latest?.id])

  const noteDate = latest?.created_at?.slice(0, 10)
  const directRead = latest ? clinicianNotesRead[latest.id] : null
  const dateKeyRead = noteDate ? clinicianNotesRead['date:' + noteDate] : null
  const readBodyMatches = !!directRead && directRead.noteBody !== undefined && directRead.noteBody === latest?.body
  const isRead = readBodyMatches
  const isUpdated = (!!directRead && !readBodyMatches) || (!directRead && !!dateKeyRead)
  const isSaved = latest ? savedClinicianNotes.some(n => n.id === latest.id) : false

  const olderNotes = clinicianNotes.filter(n => n.id !== latest?.id)
  // Derived once so the "Removed (N)" count and the list it expands to can
  // never drift apart (e.g. if a hidden id no longer matches a real note).
  const removedNotes = clinicianNotes.filter(n => hiddenNoteIds.includes(n.id))

  return (
    <div style={{ marginBottom: 22, position: 'relative', paddingTop: 14 }}>

      <div style={{
        background: 'white', border: '1px solid var(--border)',
        borderRadius: 'var(--radius)', overflow: 'hidden',
      }}>
        <div style={{ padding: '10px 12px 6px' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--coral)', fontFamily: 'inherit' }}>
            Clinician Notes
          </span>
        </div>

        <div style={{ minHeight: 84 }}>
          <div style={{ padding: '10px 12px' }}>
            {!latest ? (
              <div style={{ display: 'flex', gap: 5, alignItems: 'flex-start' }}>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-light)', lineHeight: 1.5 }}>No notes yet.</p>
              </div>
            ) : (
              <>
                {isUpdated && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--st-some)', flexShrink: 0, display: 'block' }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--st-some)' }}>Updated</span>
                  </div>
                )}
                {!isRead && !isUpdated && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--st-some)', flexShrink: 0, display: 'block' }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--st-some)' }}>Unread</span>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 5, alignItems: 'flex-start' }}>
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--text-dark)', lineHeight: 1.5 }}>{latest.body}</p>
                </div>
                {latest.created_at && (
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-light)' }}>
                    {new Date(latest.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Action row */}
        {latest && (
          <div style={{
            padding: '7px 10px', borderTop: '1px solid var(--border)',
            display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center',
          }}>
            {isRead && !isUpdated ? (
              <span style={{ fontSize: 12, color: 'var(--mint)', fontWeight: 500 }}><Icon name="tick" size={15} style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 4 }} />Read</span>
            ) : (
              <button
                onClick={() => markClinicianNoteRead?.(latest)}
                style={{
                  background: 'none', border: '1px solid var(--border-mid)',
                  borderRadius: 'var(--radius)', padding: '6px 12px', minHeight: 44, fontSize: 14, fontWeight: 600,
                  color: isUpdated ? 'var(--st-some)' : 'var(--coral)', cursor: 'pointer',
                  fontFamily: 'inherit',
                  borderColor: isUpdated ? 'var(--st-some)' : 'var(--border-mid)',
                }}
              >Mark as read</button>
            )}
            <button
              onClick={() => isSaved ? unsaveClinicianNote?.(latest.id) : saveClinicianNote?.(latest)}
              style={{
                background: isSaved ? 'var(--peach-light)' : 'none',
                border: `1px solid ${isSaved ? 'var(--peach-mid)' : 'var(--border-mid)'}`,
                borderRadius: 'var(--radius)', padding: '6px 12px', minHeight: 44, fontSize: 14, fontWeight: 600,
                color: isSaved ? 'var(--peach)' : 'var(--text-light)', cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >{isSaved ? 'Saved' : 'Save'}</button>
            {onHideNote && (
              confirmHideLatest ? (
                <span style={{ fontSize: 12, color: 'var(--text-light)', whiteSpace: 'nowrap' }}>
                  Hide?{' '}
                  <button
                    onClick={() => { onHideNote(latest.id); setConfirmHideLatest(false) }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--pink)', fontWeight: 700, fontSize: 14, padding: '0 6px', minHeight: 44, fontFamily: 'inherit' }}
                  >Yes</button>
                  {' / '}
                  <button
                    onClick={() => setConfirmHideLatest(false)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-light)', fontSize: 14, padding: '0 6px', minHeight: 44, fontFamily: 'inherit' }}
                  >Cancel</button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmHideLatest(true)}
                  title="Remove from this list"
                  style={{
                    background: 'none', border: '1px solid var(--border-mid)',
                    borderRadius: 'var(--radius)', padding: '6px 12px', minHeight: 44, fontSize: 14, fontWeight: 600,
                    color: 'var(--text-light)', cursor: 'pointer', fontFamily: 'inherit',
                  }}
                >Hide</button>
              )
            )}
          </div>
        )}

        {/* Saved Notes section */}
        <div style={{ borderTop: '1px solid var(--border)' }}>
          <button
            onClick={() => savedClinicianNotes.length > 0 && setShowSaved(s => !s)}
            style={{
              width: '100%', padding: '7px 12px', background: 'none', border: 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              cursor: savedClinicianNotes.length > 0 ? 'pointer' : 'default',
              fontFamily: 'inherit',
              opacity: savedClinicianNotes.length > 0 ? 1 : 0.4,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--peach)' }}>{savedClinicianNotes.length} saved</span>
            {savedClinicianNotes.length > 0 && (
              <Icon name={showSaved ? 'up' : 'down'} size={16} style={{ color: 'var(--text-mid)' }} />
            )}
          </button>
          {showSaved && savedClinicianNotes.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)' }}>
              {[...savedClinicianNotes].reverse().map((note, i) => (
                <div key={`${note.id}-${i}`} style={{ display: 'flex', borderBottom: '1px solid var(--border)', position: 'relative' }}>
                  <div style={{ flex: 1, padding: '10px 36px 10px 12px' }}>
                    <p style={{ margin: '0 0 3px', fontSize: 14, color: 'var(--text-dark)', lineHeight: 1.5 }}>{note.body}</p>
                    <span style={{ fontSize: 12, color: 'var(--text-light)' }}>
                      {new Date(note.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                  <button
                    onClick={() => unsaveClinicianNote?.(note.id)}
                    onMouseEnter={e => { e.currentTarget.style.color = 'var(--pink)' }}
                    onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-light)' }}
                    style={{
                      position: 'absolute', top: 6, right: 8,
                      background: 'none', border: 'none', cursor: 'pointer',
                      color: 'var(--text-light)', fontSize: 14, lineHeight: 1, padding: 0,
                      fontFamily: 'inherit', transition: 'color 0.15s',
                    }}
                  ><Icon name="close" size={18} /></button>
                </div>
              ))}
              {/* Clear all */}
              <div style={{ padding: '7px 12px', display: 'flex', justifyContent: 'flex-end' }}>
                {confirmClear ? (
                  <span style={{ fontSize: 12, color: 'var(--text-mid)', fontFamily: 'inherit' }}>
                    Sure?{' '}
                    <button
                      onClick={() => { clearAllSavedNotes?.(); setShowSaved(false); setConfirmClear(false) }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--pink)', fontSize: 12, fontWeight: 600, padding: 0, fontFamily: 'inherit' }}
                    >Yes</button>
                    {' / '}
                    <button
                      onClick={() => setConfirmClear(false)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-light)', fontSize: 14, padding: '0 6px', minHeight: 44, fontFamily: 'inherit' }}
                    >Cancel</button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmClear(true)}
                    onMouseEnter={e => { e.currentTarget.style.color = 'var(--pink)' }}
                    onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-light)' }}
                    style={{
                      background: 'none', border: 'none', cursor: 'pointer',
                      fontSize: 12, color: 'var(--text-light)', padding: 0,
                      fontFamily: 'inherit', transition: 'color 0.15s',
                    }}
                  >Clear all saved</button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* All Notes section */}
        {olderNotes.filter(n => !hiddenNoteIds.includes(n.id)).length > 0 && (
          <div style={{ borderTop: '1px solid var(--border)' }}>
            <button
              onClick={() => setShowAll(s => !s)}
              style={{
                width: '100%', padding: '7px 12px', background: 'none', border: 'none',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-mid)' }}>History ({olderNotes.filter(n => !hiddenNoteIds.includes(n.id)).length})</span>
              <Icon name={showAll ? 'up' : 'down'} size={16} style={{ color: 'var(--text-mid)' }} />
            </button>
            {showAll && (
              <div style={{ borderTop: '1px solid var(--border)' }}>
                {olderNotes.filter(n => !hiddenNoteIds.includes(n.id)).map((note, i) => {
                  const isExpanded = expandedNoteId === note.id
                  const preview = note.body?.length > 50 ? note.body.slice(0, 50) + '…' : note.body
                  return (
                    <div
                      key={`${note.id}-${i}`}
                      onClick={() => setExpandedNoteId(isExpanded ? null : note.id)}
                      style={{
                        position: 'relative', padding: '8px 28px 8px 12px',
                        borderBottom: '1px solid var(--border)',
                        cursor: 'pointer', background: isExpanded ? 'var(--surface-warm)' : 'white',
                      }}
                    >
                      <button
                        onClick={e => { e.stopPropagation(); onHideNote?.(note.id) }}
                        title="Remove from this list"
                        aria-label="Remove from this list"
                        style={{
                          position: 'absolute', top: 6, right: 8,
                          background: 'none', border: 'none', cursor: 'pointer',
                          color: 'var(--text-light)', fontSize: 14, lineHeight: 1, padding: 0,
                          fontFamily: 'inherit',
                        }}
                      ><Icon name="close" size={18} /></button>
                      <div style={{ fontSize: 12, color: 'var(--text-light)', marginBottom: 3 }}>
                        {new Date(note.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </div>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-mid)', lineHeight: 1.5 }}>
                        {isExpanded ? note.body : preview}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Removed notes — reversible, so nothing is ever truly lost from this view */}
        {removedNotes.length > 0 && (
          <div style={{ borderTop: '1px solid var(--border)' }}>
            <button
              onClick={() => setShowHidden(s => !s)}
              style={{
                width: '100%', padding: '7px 12px', background: 'none', border: 'none',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-light)' }}>Removed ({removedNotes.length})</span>
              <Icon name={showHidden ? 'up' : 'down'} size={16} style={{ color: 'var(--text-mid)' }} />
            </button>
            {showHidden && (
              <div style={{ borderTop: '1px solid var(--border)' }}>
                {removedNotes.map(note => (
                  <div key={note.id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                    padding: '8px 12px', borderBottom: '1px solid var(--border)',
                  }}>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-light)', lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {note.body}
                    </p>
                    <button
                      onClick={() => onUnhideNote?.(note.id)}
                      style={{
                        flexShrink: 0, background: 'none', border: '1px solid var(--border-mid)',
                        borderRadius: 'var(--radius)', padding: '6px 12px', minHeight: 44, fontSize: 14, fontWeight: 600,
                        color: 'var(--mint)', cursor: 'pointer', fontFamily: 'inherit',
                      }}
                    >Restore</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Main view ────────────────────────────────────────────────────────────────

export default function DailyView() {
  const { clinicianNotes = [], parentNotes = [], clinicianNotesRead = {}, mealStatuses = {}, savedClinicianNotes = [], weekOffset = 0, setWeekOffset, saveParentNote, deleteParentNote, markClinicianNoteRead, saveClinicianNote, unsaveClinicianNote, clearAllSavedNotes, setMealStatus } = useOutletContext()
  const [selectedDay, setSelectedDay] = useState(getTodayKey)
  const [sheetMealKey, setSheetMealKey] = useState(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const navigate = useNavigate()
  const [helpNote, setHelpNote] = useState('')
  const [dismissedSupport, setDismissedSupport] = useState(() => new Set())
  const isMobile = useIsMobile()

  const {
    supplementLog, toggleSupplement,
    allMealItems = {}, setMealItems,
    mealTimesByDate = {},
    prescribedSupplements,
    mealDistress,
    hiddenClinicianNoteIds, hideClinicianNote, unhideClinicianNote,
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

  function repeatYesterday(mealKey, foods) {
    const items = allMealItems[selectedDate]?.[mealKey] || []
    const next = addFoods(items, foods)
    if (next !== items) setMealItems(selectedDate, mealKey, next)
  }

  const meals = (
    <section aria-label="Meals" style={{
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
        const showSupport = !dismissedSupport.has(supportKey) && needsSupport({ status, distress })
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
              onOpen={() => setSheetMealKey(meal.key)}
              onSkip={() => setMealStatus(selectedDate, meal.key, 'skipped')}
              yesterdayItems={yesterdayItems}
              onRepeat={() => repeatYesterday(meal.key, yesterdayItems)}
            />
            {showSupport && (
              <div style={{ padding: `8px 12px 12px ${(isMobile ? MARGIN : DESK_MARGIN) + 8}px`, borderBottom: '1px solid var(--rule)' }}>
                <HardMomentCard
                  onPlan={() => navigate(`/parent/next/refused/${selectedDate}/${meal.key}`)}
                  onMessage={() => openHelp(hardMealNote({ mealLabel: meal.label, dateLabel: shortDate(selectedDate), outcomeLabel: outcomeLabel(status) }))}
                  onHelp={() => openHelp('')}
                  onDismiss={() => setDismissedSupport(prev => new Set(prev).add(supportKey))}
                />
              </div>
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
        onClose={() => setSheetMealKey(null)}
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

            <ParentNoteSection
              note={parentNotes.find(n => n.date === selectedDate) || null}
              selectedDate={selectedDate}
              onSave={body => {
                const existing = parentNotes.find(n => n.date === selectedDate)
                return saveParentNote({ date: selectedDate, body, existingNoteId: existing?.id || null })
              }}
              onDelete={deleteParentNote}
            />

            {disclaimer}
          </div>
        </main>

        <aside style={{ width: 260, flexShrink: 0, borderLeft: '1px solid var(--border)', padding: '24px 18px', overflowY: 'auto', background: 'white' }}>
          <ClinicianNotesSidebar
            clinicianNotes={clinicianNotes}
            clinicianNotesRead={clinicianNotesRead}
            markClinicianNoteRead={markClinicianNoteRead}
            savedClinicianNotes={savedClinicianNotes}
            saveClinicianNote={saveClinicianNote}
            unsaveClinicianNote={unsaveClinicianNote}
            clearAllSavedNotes={clearAllSavedNotes}
            hiddenNoteIds={hiddenClinicianNoteIds}
            onHideNote={hideClinicianNote}
            onUnhideNote={unhideClinicianNote}
          />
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
