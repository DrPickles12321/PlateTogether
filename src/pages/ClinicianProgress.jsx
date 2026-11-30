import { useMemo } from 'react'
import { useFirebaseData } from '../contexts/FirebaseDataContext'
import { RevealSection, SectionCard } from './ClinicianView'
import EarlyResponseCard from '../components/EarlyResponseCard'
import RelapseWatchCard from '../components/RelapseWatchCard'
import MeasurementsCard from '../components/MeasurementsCard'
import TrendChart from '../components/TrendChart'
import { computeWeeklyTrend } from '../lib/trends'

// How the family is doing over weeks, for the care team: early response, clinic visits, relapse watch and the
// six-week trend. Kept off the Overview so the Overview answers only "what needs me this week".
export default function ClinicianProgress() {
  const { mealStatuses } = useFirebaseData()
  const trend = useMemo(() => computeWeeklyTrend({ mealStatuses }), [mealStatuses])

  return (
    <>
      <RevealSection eyebrow="Early response">
        <EarlyResponseCard />
      </RevealSection>
      <RevealSection eyebrow="Clinic visits">
        <MeasurementsCard />
      </RevealSection>
      <RevealSection eyebrow="Last six weeks">
        <SectionCard>
          <p style={{ fontSize: 13, color: 'var(--text-light)', margin: '0 0 12px' }}>Meals logged and how many went okay, week by week.</p>
          {trend.some(w => w.logged > 0)
            ? <TrendChart trend={trend} />
            : <p style={{ fontSize: 14, color: 'var(--text-mid)', margin: 0 }}>No logged weeks yet.</p>}
        </SectionCard>
      </RevealSection>
      <RevealSection eyebrow="Relapse watch">
        <RelapseWatchCard />
      </RevealSection>
    </>
  )
}
