import { useOutletContext } from 'react-router-dom'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { RevealSection } from './ClinicianView'
import WeeklyGrid from '../components/WeeklyGrid'
import SosAlert from '../components/SosAlert'
import WorthTalkingAbout from '../components/WorthTalkingAbout'
import ClinicianAssistantCard from '../components/ClinicianAssistantCard'
import { ASSISTANT_ON } from '../lib/askAssistant'
import { familyName } from '../lib/childProfile'

// What needs the clinician this week, and nothing else: a request for support, what is worth raising in the
// next session, and the week's meals. Progress over weeks lives in Progress; the parents and foods in Insights.
export default function ClinicianOverview() {
  const {
    parentNotesArray: parentNotes,
    allMealItems: parentMealItems,
    mealStatuses: parentMealStatuses,
    mealDistress: parentMealDistress,
    markPatientParentNoteReadById,
    patients,
    viewingPatientUid,
    patientSos,
    acknowledgeSos,
    patientsWithOpenSos,
    childProfile,
  } = useFirebaseData()
  const { setSelectedDay } = useOutletContext()

  return (
    <>
      <SosAlert
        sos={patientSos}
        patientEmail={familyName(childProfile, patients.find(p => p.uid === viewingPatientUid)?.email)}
        onAcknowledge={acknowledgeSos}
      />
      <div style={{ marginTop: 20 }}>
        <WorthTalkingAbout
          mealStatuses={parentMealStatuses}
          mealDistress={parentMealDistress}
          allMealItems={parentMealItems}
          parentNotes={parentNotes}
          sosOpen={!!patientsWithOpenSos[viewingPatientUid]}
        />
      </div>
      {ASSISTANT_ON && (
        <RevealSection eyebrow="Assistant (test version)">
          <ClinicianAssistantCard />
        </RevealSection>
      )}
      <RevealSection eyebrow="Week at a glance">
        <WeeklyGrid
          onDayClick={(day, date) => setSelectedDay({ key: day, date })}
          parentNotes={parentNotes}
          onMarkNoteRead={markPatientParentNoteReadById}
          parentMealItems={parentMealItems}
          mealStatuses={parentMealStatuses}
          mealDistress={parentMealDistress}
        />
      </RevealSection>
    </>
  )
}
