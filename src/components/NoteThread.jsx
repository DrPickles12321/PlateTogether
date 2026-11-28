import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { useIsMobile } from '../hooks/useIsMobile'

// The Notes conversation: one timeline of family notes and care-team notes, the reader's side on the right,
// newest at the bottom, with a message box that stays in reach. Built by buildThread (lib/noteThread.js).
// A note is not a live chat: the page says the team reads them before sessions, and where to go when urgent.
export default function NoteThread({ days = [], viewer = 'family', maxLength = 2000, onSend, onEdit, onDelete, emptyText, composerHint, surface = 'var(--desk)' }) {
  const isMobile = useIsMobile()
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const endRef = useRef(null)
  const inputRef = useRef(null)
  const count = days.reduce((n, d) => n + d.messages.length, 0)
  const text = draft.trim()

  // Open at the newest note, and follow when one arrives.
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [count])

  function send(e) {
    e?.preventDefault()
    if (!text) return
    if (editing) onEdit(editing, text)
    else onSend(text)
    setDraft('')
    setEditing(null)
  }

  function startEdit(m) {
    setEditing(m.id)
    setDraft(m.body)
    setConfirmDelete(null)
    inputRef.current?.focus()
  }

  return (
    <div>
      {count === 0 ? (
        <p style={{ fontSize: 15, color: 'var(--text-mid)', lineHeight: 1.55, padding: '28px 4px', maxWidth: '52ch' }}>{emptyText}</p>
      ) : (
        <ol aria-label="Notes" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {days.map(day => (
            <li key={day.date || 'undated'}>
              <h3 style={dayDivider}>
                <span aria-hidden="true" style={{ flex: 1, height: 1, background: 'var(--rule)' }} />
                {dayLabel(day.date)}
                <span aria-hidden="true" style={{ flex: 1, height: 1, background: 'var(--rule)' }} />
              </h3>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14 }}>
                {day.messages.map(m => {
                  const right = m.side === 'right'
                  const team = m.kind === 'team'
                  return (
                    <li key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: right ? 'flex-end' : 'flex-start' }}>
                      <div style={{ fontSize: 13, color: 'var(--text-mid)', marginBottom: 4, padding: '0 2px' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-dark)' }}>{m.authorName}</span>
                        {team && viewer === 'family' && <span> · care team</span>}
                        {!team && viewer === 'team' && <span> · family</span>}
                        {m.at && <span> · {timeLabel(m.at)}</span>}
                      </div>
                      <div style={{
                        maxWidth: isMobile ? '86%' : '72%', padding: '10px 14px', borderRadius: 'var(--radius)',
                        fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--text-dark)',
                        ...(right
                          ? { background: 'var(--ink-light)', border: '1px solid var(--ink-mid)' }
                          : { background: 'white', border: '1px solid var(--rule-strong)' }),
                        outline: editing === m.id ? '2px solid var(--ink)' : 'none', outlineOffset: 2,
                      }}>{m.body}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', justifyContent: right ? 'flex-end' : 'flex-start', marginTop: 2 }}>
                        {m.kind === 'family' && viewer === 'family' && m.read && (
                          <span style={{ fontSize: 13, color: 'var(--ink)', display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 2px' }}>
                            <Icon name="tick" size={14} strokeWidth={2.4} />Seen by care team
                          </span>
                        )}
                        {m.edited && <span style={{ fontSize: 13, color: 'var(--text-light)', padding: '4px 2px' }}>Edited</span>}
                        {m.mine && confirmDelete !== m.id && (
                          <>
                            <button type="button" className="btn btn-link" style={smallLink} onClick={() => startEdit(m)}>Edit</button>
                            <button type="button" className="btn btn-link" style={smallLink} onClick={() => setConfirmDelete(m.id)}>Delete</button>
                          </>
                        )}
                        {m.mine && confirmDelete === m.id && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                            <span style={{ fontSize: 14, color: 'var(--text-dark)' }}>Delete this note?</span>
                            <button type="button" className="btn btn-danger-solid" onClick={() => { onDelete(m.id); setConfirmDelete(null) }}>Delete</button>
                            <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(null)}>Keep</button>
                          </span>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={send} style={{
        position: 'sticky', bottom: isMobile ? 'calc(62px + env(safe-area-inset-bottom))' : 0, zIndex: 5,
        marginTop: 18, padding: '10px 0 12px', background: surface, borderTop: '1px solid var(--rule)',
      }}>
        {editing && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>Editing your note</span>
            <button type="button" className="btn btn-link" style={smallLink} onClick={() => { setEditing(null); setDraft('') }}>Cancel</button>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <label htmlFor="note-draft" style={srOnly}>{viewer === 'family' ? 'Note to your care team' : 'Note to the family'}</label>
          <textarea
            id="note-draft" ref={inputRef} value={draft} maxLength={maxLength} rows={draft.includes('\n') || draft.length > 60 ? 3 : 1}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e) }}
            placeholder={viewer === 'family' ? 'Write to your care team' : 'Write to the family'}
            style={{
              flex: 1, minWidth: 0, minHeight: 48, maxHeight: 180, resize: 'none', boxSizing: 'border-box',
              padding: '12px 14px', fontSize: 16, lineHeight: 1.4, color: 'var(--text-dark)',
              border: '1.5px solid var(--border-mid)', borderRadius: 'var(--radius)', background: 'white',
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={!text} style={{ minHeight: 48 }}>
            {editing ? 'Save' : 'Send'}
          </button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-mid)', marginTop: 6, lineHeight: 1.45 }}>
          {draft.length > maxLength - 200 ? `${draft.length} of ${maxLength} characters. ` : ''}{composerHint}
        </p>
      </form>
      {/* Scrolled to so the newest note sits just above the message box, clear of the tab bar. */}
      <div ref={endRef} style={{ scrollMarginBottom: isMobile ? 'calc(70px + env(safe-area-inset-bottom))' : 0 }} />
    </div>
  )
}

function dayLabel(date) {
  if (!date) return 'Earlier'
  const d = new Date(date + 'T12:00:00')
  const same = (a, b) => a.toDateString() === b.toDateString()
  if (same(d, new Date())) return 'Today'
  if (same(d, new Date(Date.now() - 864e5))) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}

function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

const dayDivider = {
  display: 'flex', alignItems: 'center', gap: 12, margin: '22px 0 12px',
  fontSize: 13, fontWeight: 600, color: 'var(--text-mid)',
}
const smallLink = { fontSize: 14, padding: '0 6px' }
const srOnly = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }
