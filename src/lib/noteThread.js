// The Notes conversation between a family and its care team, built from the two kinds of note the record
// already has: caregivers' notes (note.caregiver events) and clinicians' notes to the family (clinicianNotes).
// Nothing new is stored; this only puts them in one timeline, oldest first, grouped by day.

const prefix = email => (email ? email.split('@')[0] : null)

// uid -> { name, team }. "You" for the person reading; otherwise the start of their email.
export function authorNames(members = [], uid) {
  const out = {}
  for (const m of members) {
    const team = !!m.role && m.role !== 'caregiver'
    out[m.id] = { name: m.id === uid ? 'You' : prefix(m.email) || (team ? 'Your clinician' : 'A caregiver'), team }
  }
  return out
}

// viewer: 'family' (a caregiver) or 'team' (a clinician). The viewer's side of the conversation is on the right.
export function buildThread({ parentNotes = [], clinicianNotes = [], members = [], uid = null, viewer = 'family' } = {}) {
  const names = authorNames(members, uid)
  const nameOf = (by, team) => (by && by === uid ? 'You' : names[by]?.name || (team ? 'Your clinician' : 'A caregiver'))
  const messages = [
    ...parentNotes.filter(n => n && n.body).map(n => ({
      id: n.id, kind: 'family', body: n.body, at: n.created_at || null, date: n.date || dayOf(n.created_at),
      edited: !!(n.updated_at && n.created_at && n.updated_at !== n.created_at),
      authorUid: n.by || null, authorName: nameOf(n.by, false), mine: !!uid && n.by === uid,
      read: !!n.read_at,
    })),
    ...clinicianNotes.filter(n => n && n.body).map(n => ({
      id: n.id, kind: 'team', body: n.body, at: n.created_at || null, date: dayOf(n.created_at),
      edited: false, authorUid: n.authorUid || null, authorName: nameOf(n.authorUid, true),
      mine: !!uid && n.authorUid === uid,
    })),
  ]
  for (const m of messages) m.side = (m.kind === 'family') === (viewer === 'family') ? 'right' : 'left'
  messages.sort((a, b) => (a.at || '').localeCompare(b.at || '') || a.id.localeCompare(b.id))

  const days = []
  for (const m of messages) {
    const last = days[days.length - 1]
    if (last && last.date === m.date) last.messages.push(m)
    else days.push({ date: m.date, messages: [m] })
  }
  return days
}

function dayOf(iso) {
  if (!iso) return null
  const d = new Date(iso)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Clinicians' notes a caregiver hasn't seen, or has seen only before the clinician edited them.
export function unreadForFamily(clinicianNotes = [], readMap = {}) {
  return clinicianNotes.filter(n => n && n.body && readMap[n.id]?.noteBody !== n.body)
}

// Caregivers' notes this clinician hasn't marked read.
export function unreadForTeam(parentNotes = [], uid) {
  return parentNotes.filter(n => n && n.body && !(n.readBy || []).includes(uid))
}
