import { useMemo } from 'react'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { SectionCard } from '../pages/ClinicianView'
import { relapseWatch, relapseWatchText } from '../lib/relapseWatch'

// Relapse watch for the clinician (roadmap F6): from phase 2 on, whether hard meals are coming back, with the
// counts behind it. Never shown to the family; it flags a change, it doesn't explain or advise.
export default function RelapseWatchCard() {
  const { mealStatuses = {}, childProfile } = useFirebaseData()
  const phase = childProfile?.phase ?? null
  const r = useMemo(() => relapseWatch({ mealStatuses, phase }), [mealStatuses, phase])
  const { headline, counts } = relapseWatchText(r)

  return (
    <SectionCard>
      <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-dark)', marginBottom: 2 }}>Relapse watch</div>
      <p style={{ fontSize: 12, color: 'var(--text-light)', margin: '0 0 12px' }}>
        From phase 2 on: the last two weeks of meals against the four weeks before. For the care team only.
      </p>
      <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45, color: r.status === 'watch' ? 'var(--st-refused)' : 'var(--text-dark)' }}>{headline}</p>
      {counts && <p style={{ fontSize: 13, color: 'var(--text-mid)', lineHeight: 1.5, marginTop: 6 }}>{counts}</p>}
      {r.status === 'watch' && (
        <p style={{ fontSize: 12, color: 'var(--text-light)', marginTop: 6 }}>
          It flags 3 or more hard meals with 2 or more not eaten, at least twice the earlier rate. A prompt to review, not a diagnosis.
        </p>
      )}
    </SectionCard>
  )
}
