import { useEffect, useMemo, useRef } from 'react'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { useAuth } from '../contexts/AuthContext'
import { RevealSection, SectionCard } from './ClinicianView'
import NoteThread from '../components/NoteThread'
import { buildThread, unreadForTeam } from '../lib/noteThread'

// The same Notes conversation the family sees, from the care team's side. Opening it marks the family's
// notes as read by this clinician (the family sees "Seen by care team"); a clinician can only add that mark,
// never change or remove a family's note.
export default function ClinicianNotesView() {
  const {
    parentNotesArray: parentNotes = [],
    markPatientParentNoteReadById,
    clinicianNotes = [],
    writeClinicianNote,
    deleteClinicianNote,
    noteMembers = [],
  } = useFirebaseData()
  const { user } = useAuth()
  const uid = user?.uid || null
  const marked = useRef(new Set())

  const days = useMemo(
    () => buildThread({ parentNotes, clinicianNotes, members: noteMembers, uid, viewer: 'team' }),
    [parentNotes, clinicianNotes, noteMembers, uid],
  )

  const unread = useMemo(() => unreadForTeam(parentNotes, uid), [parentNotes, uid])
  useEffect(() => {
    for (const n of unread) {
      if (marked.current.has(n.id)) continue
      marked.current.add(n.id)
      markPatientParentNoteReadById?.(n.id)
    }
  }, [unread, markPatientParentNoteReadById])

  return (
    <RevealSection eyebrow="Notes with the family">
      <SectionCard>
        <p style={{ fontSize: 14, color: 'var(--text-mid)', lineHeight: 1.5, maxWidth: '62ch' }}>
          Everything here is shared with the family's caregivers. Families are told the team reads notes
          before sessions, not right away.
        </p>
        <NoteThread
          days={days}
          viewer="team"
          maxLength={4000}
          onSend={body => writeClinicianNote({ body })}
          onEdit={(noteId, body) => writeClinicianNote({ body, existingNoteId: noteId })}
          onDelete={deleteClinicianNote}
          emptyText="No notes yet. A note you write here goes to the family."
          composerHint="Visible to the family's caregivers."
          surface="white"
        />
      </SectionCard>
    </RevealSection>
  )
}
