import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { RevealSection, SectionCard, ClinicianSupplementEditor } from './ClinicianView'
import ChallengeAssigner from '../components/ChallengeAssigner'
import FamilyPlanEditor from '../components/FamilyPlanEditor'
import NutritionDisplaySwitch from '../components/NutritionDisplaySwitch'
import WeeklyGoals from '../components/WeeklyGoals'
import NutritionalTargets from '../components/NutritionalTargets'
import PhasePicker from '../components/PhasePicker'
import { useIsMobile } from '../hooks/useIsMobile'
import { useState } from 'react'

// Where the family is in treatment and what the team has asked of them. The phase lives here rather than in
// the family header, which keeps only who the family is and what needs attention.
export default function ClinicianCarePlan() {
  const {
    allMealItems: parentMealItems,
    prescribedSupplements,
    savePrescribedSupplements,
    assignedChallenges,
    addAssignedChallenge,
    removeAssignedChallenge,
    carePlan,
    saveCarePlan,
    viewingPatientUid,
    nutritionDisplay,
    setNutritionDisplay,
    childProfile,
    removePatient,
  } = useFirebaseData()
  const isMobile = useIsMobile()
  const [confirmUnlink, setConfirmUnlink] = useState(false)

  return (
    <>
      <RevealSection eyebrow="Treatment phase">
        <SectionCard>
          <PhasePicker key={viewingPatientUid} phase={childProfile?.phase || null} />
        </SectionCard>
      </RevealSection>

      <RevealSection eyebrow="Family's meal plan">
        <SectionCard>
          <FamilyPlanEditor key={`${viewingPatientUid}-${carePlan?.updatedAt || ''}`} plan={carePlan} onSave={saveCarePlan} />
        </SectionCard>
      </RevealSection>

      <RevealSection eyebrow="Nutrition numbers">
        <SectionCard>
          <NutritionDisplaySwitch key={viewingPatientUid} setting={nutritionDisplay} onChange={setNutritionDisplay} />
        </SectionCard>
      </RevealSection>

      <RevealSection eyebrow="Challenge foods">
        <SectionCard>
          <ChallengeAssigner
            challenges={assignedChallenges}
            onAdd={addAssignedChallenge}
            onRemove={removeAssignedChallenge}
          />
        </SectionCard>
      </RevealSection>

      <RevealSection eyebrow="Weekly goals" delay={1}>
        <SectionCard>
          <WeeklyGoals allMealItems={parentMealItems} />
        </SectionCard>
      </RevealSection>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 16, marginTop: 32 }}>
        <RevealSection eyebrow="Supplements" style={{ marginTop: 0 }}>
          <SectionCard style={{ height: '100%' }}>
            <ClinicianSupplementEditor
              prescribedSupplements={prescribedSupplements}
              onSave={savePrescribedSupplements}
            />
          </SectionCard>
        </RevealSection>
        <RevealSection eyebrow="Nutritional targets" delay={1} style={{ marginTop: 0 }}>
          <SectionCard style={{ height: '100%' }}>
            <NutritionalTargets />
          </SectionCard>
        </RevealSection>
      </div>

      <RevealSection eyebrow="Your access" style={{ marginTop: 32 }}>
        <SectionCard>
          <p style={{ fontSize: 14, color: 'var(--text-mid)', marginBottom: 10 }}>
            Unlinking removes this family from your list. They can link you again with their family code.
          </p>
          {confirmUnlink ? (
            <div className="pt-unfold"><div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Unlink this family?</span>
              <button type="button" className="btn btn-danger-solid" onClick={() => { removePatient(viewingPatientUid); setConfirmUnlink(false) }}>Yes, unlink</button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirmUnlink(false)}>Cancel</button>
            </div></div>
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmUnlink(true)}>Unlink family</button>
          )}
        </SectionCard>
      </RevealSection>
    </>
  )
}
