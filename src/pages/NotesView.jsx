import { useEffect, useMemo, useRef } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAuth } from '../contexts/AuthContext'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import NoteThread from '../components/NoteThread'
import { buildThread, unreadForFamily } from '../lib/noteThread'
import { localIsoDate } from '../lib/constants'

// Notes, as a conversation between the family and the care team. Opening the page counts as reading the
// team's notes.
export default function NotesView() {
  const { clinicianNotes = [], parentNotes = [], clinicianNotesRead = {}, saveParentNote, deleteParentNote, markClinicianNoteRead } = useOutletContext()
  const { noteMembers = [] } = useFirebaseData()
  const { user } = useAuth()
  const uid = user?.uid || null
  const isMobile = useIsMobile()
  const marked = useRef(new Set())

  useEffect(() => { document.title = 'Notes · Plate Together' }, [])

  const days = useMemo(
    () => buildThread({ parentNotes, clinicianNotes, members: noteMembers, uid, viewer: 'family' }),
    [parentNotes, clinicianNotes, noteMembers, uid],
  )

  const unread = useMemo(() => unreadForFamily(clinicianNotes, clinicianNotesRead), [clinicianNotes, clinicianNotesRead])
  useEffect(() => {
    for (const n of unread) {
      const key = `${n.id}:${n.body}`
      if (marked.current.has(key)) continue
      marked.current.add(key)
      markClinicianNoteRead?.(n)
    }
  }, [unread, markClinicianNoteRead])

  return (
    <div style={{ padding: isMobile ? '6px 16px 0' : '24px 32px 0', maxWidth: 680, margin: '0 auto', width: '100%' }}>
      <h1 className="font-hand" style={{ fontSize: isMobile ? 30 : 32, fontWeight: 600, lineHeight: 1.1, marginTop: 6 }}>Notes</h1>
      <p style={{ fontSize: 15, color: 'var(--text-mid)', lineHeight: 1.5, margin: '6px 0 4px', maxWidth: '58ch' }}>
        Between your family and your care team. They read notes before sessions, not right away.
        If something is urgent, use Need help on Today.
      </p>

      <NoteThread
        days={days}
        viewer="family"
        maxLength={2000}
        onSend={body => saveParentNote({ date: localIsoDate(), body })}
        onEdit={(noteId, body) => saveParentNote({ date: localIsoDate(), body, existingNoteId: noteId })}
        onDelete={deleteParentNote}
        emptyText="No notes yet. Write how a meal went, a question for your next session, or anything you want the team to know."
        composerHint="Seen by your care team and the other caregivers in your family."
      />
    </div>
  )
}
