import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ref, onValue, set, update, get, query, orderByKey, startAt } from 'firebase/database'
import { deleteUser } from 'firebase/auth'
import { db, auth } from '../firebase'
import { useAuth } from './AuthContext'
import { fetchFoodInfo, hasFoodProxy, lookupForBackfill } from '../lib/foodData'
import { foodsNeedingNutrition, backfillPatch, BACKFILL_PER_VISIT } from '../lib/nutritionBackfill'
import { quickLogPatch } from '../lib/quickLog'
import { resolveViewingPatient, viewingStorageKey, visibleCareTeam } from '../lib/viewingPatient'
import { normalizeCarePlan } from '../lib/carePlan'
import { buildUsualMeal } from '../lib/usualMeals'
import { getWeekIsoDates } from '../lib/insights'
import { FirebaseDataContext, DEFAULT_TARGETS } from './dataContext'
import { onFirestore } from '../lib/backend'
import FirestoreDataProvider from './FirestoreDataProvider'



export const DEFAULT_MEAL_TIMES = { breakfast: '08:00', lunch: '13:00', snack: '15:30', dinner: '19:00' }

function fbToArr(val) {
  if (!val) return []
  if (Array.isArray(val)) return val
  return Object.values(val)
}

function normalizeMealData(val) {
  const result = {}
  for (const [date, meals] of Object.entries(val || {})) {
    result[date] = {}
    for (const [mealType, data] of Object.entries(meals || {})) {
      result[date][mealType] = {
        items:    fbToArr(data?.items),
        status:   data?.status || null,
        distress: data?.distress || null,
      }
    }
  }
  return result
}

function deriveMealItems(fbMealData) {
  const out = {}
  for (const [date, meals] of Object.entries(fbMealData)) {
    out[date] = {}
    for (const [mealType, data] of Object.entries(meals)) {
      out[date][mealType] = data.items || []
    }
  }
  return out
}

function deriveMealStatuses(fbMealData) {
  const out = {}
  for (const [date, meals] of Object.entries(fbMealData)) {
    out[date] = {}
    for (const [mealType, data] of Object.entries(meals)) {
      if (data.status) out[date][mealType] = data.status
    }
  }
  return out
}

// { [date]: { [mealType]: { pre?, post? } } } — only entries with a rating.
function deriveMealDistress(fbMealData) {
  const out = {}
  for (const [date, meals] of Object.entries(fbMealData)) {
    for (const [mealType, data] of Object.entries(meals)) {
      const d = data.distress
      if (d && (d.pre || d.post)) {
        if (!out[date]) out[date] = {}
        out[date][mealType] = d
      }
    }
  }
  return out
}

// The data layer for the app: Firestore after the switch-over (lib/backend.js), Realtime Database until then.
export function FirebaseDataProvider({ children }) {
  return onFirestore ? <FirestoreDataProvider>{children}</FirestoreDataProvider> : <RtdbDataProvider>{children}</RtdbDataProvider>
}

function RtdbDataProvider({ children }) {
  const { user } = useAuth()
  const uid = user?.uid || null

  // ── Own user data ──────────────────────────────────────────────────────────
  const [fbMealData, setFbMealData]                   = useState({})
  const [ownNutritionalTargets, setOwnNutritionalTargets] = useState(DEFAULT_TARGETS)
  const [parentNotesByDate, setParentNotesByDate]     = useState({})
  const [mealTimesByDate, setMealTimesByDate]         = useState({})
  const [supplementLog, setSupplementLog]             = useState({})
  const [clinicianNotesRead, setClinicianNotesRead]   = useState({})
  const [savedClinicianNotes, setSavedClinicianNotes] = useState([])
  const [hiddenClinicianNoteIds, setHiddenClinicianNoteIds] = useState([]) // dismissed-from-view, persisted
  const [hiddenParentNoteIdsTree, setHiddenParentNoteIdsTree] = useState({}) // clinician-side: { patientUid: [noteId] }
  const [ownClinicianNotes, setOwnClinicianNotes]     = useState([])
  const [foodItems, setFoodItems]                     = useState([])
  const [usualMeals, setUsualMeals]                   = useState({}) // { id: { id, name, mealType, foods, createdAt } }
  const [familyCode, setFamilyCode]                   = useState(null)
  const [mySos, setMySos]                             = useState([])   // parent's own SOS records
  const [careTeam, setCareTeam]                       = useState([])   // [{uid, email, active, addedAt}] — clinicians linked to me

  // ── Clinician patient management ──────────────────────────────────────────
  const [patients, setPatients]                       = useState([])   // [{uid, email}]
  const [viewingChoice, setViewingChoice]             = useState({ owner: null, patient: null })
  const [patientAccessDenied, setPatientAccessDenied] = useState(false) // true if the viewed patient revoked access
  const [patientRetryNonce, setPatientRetryNonce]     = useState(0)     // bump to re-attempt a denied subscription
  const [patientSos, setPatientSos]                   = useState([])   // viewed patient's SOS
  const [ownAssignedChallenges, setOwnAssignedChallenges]         = useState([]) // clinician-assigned challenge foods (own)
  const [patientAssignedChallenges, setPatientAssignedChallenges] = useState([]) // viewed patient's assigned challenges
  const [ownCarePlan, setOwnCarePlan]                 = useState(() => normalizeCarePlan(null)) // family's meal plan (parent view)
  const [patientCarePlan, setPatientCarePlan]         = useState(() => normalizeCarePlan(null)) // viewed patient's meal plan
  const [ownNutritionDisplay, setOwnNutritionDisplay] = useState(null) // clinician's number switch (parent view)
  const [patientNutritionDisplay, setPatientNutritionDisplay] = useState(null) // ...for the viewed family
  const [ownChildProfile, setOwnChildProfile]         = useState(null) // the child's name, age, start, phase (parent view)
  const [patientsWithOpenSos, setPatientsWithOpenSos] = useState({})   // { uid: true }
  const [patientWeekData, setPatientWeekData]         = useState({})   // { uid: { mealLogs, parentNotes } } this week, for the family list
  const [patientFbMealData, setPatientFbMealData]     = useState({})
  const [patientMealTimesByDate, setPatientMealTimesByDate] = useState({})
  const [patientNutritionalTargets, setPatientNutritionalTargets] = useState(null)
  const [ownPrescribedSupplements, setOwnPrescribedSupplements]       = useState([])
  const [patientPrescribedSupplements, setPatientPrescribedSupplements] = useState([])
  const [patientParentNotesByDate, setPatientParentNotesByDate] = useState({})
  const [patientClinicianNotes, setPatientClinicianNotes] = useState([])

  // ── Subscribe to own data ──────────────────────────────────────────────────
  useEffect(() => {
    if (!uid) {
      setFbMealData({})
      setOwnNutritionalTargets(DEFAULT_TARGETS)
      setParentNotesByDate({})
      setMealTimesByDate({})
      setSupplementLog({})
      setClinicianNotesRead({})
      setSavedClinicianNotes([])
      setHiddenClinicianNoteIds([])
      setHiddenParentNoteIdsTree({})
      setOwnClinicianNotes([])
      setFoodItems([])
      setUsualMeals({})
      setFamilyCode(null)
      setPatients([])
      setViewingChoice({ owner: null, patient: null })
      setOwnPrescribedSupplements([])
      setCareTeam([])
      setOwnChildProfile(null)
      return
    }

    const base = `users/${uid}`
    const unsubs = []

    unsubs.push(onValue(ref(db, `${base}/mealLogs`), snap => {
      setFbMealData(normalizeMealData(snap.val()))
    }))

    unsubs.push(onValue(ref(db, `${base}/careTeam`), snap => {
      const val = snap.val() || {}
      setCareTeam(visibleCareTeam(Object.entries(val).map(([cUid, v]) => ({ uid: cUid, ...v })), uid))
    }))

    unsubs.push(onValue(ref(db, `${base}/nutritionalTargets`), snap => {
      const val = snap.val()
      if (!val) {
        set(ref(db, `${base}/nutritionalTargets`), DEFAULT_TARGETS)
      } else {
        setOwnNutritionalTargets(val.breakfast ? DEFAULT_TARGETS : val)
      }
    }))

    unsubs.push(onValue(ref(db, `${base}/parentNotes`), snap => {
      setParentNotesByDate(snap.val() || {})
    }))

    unsubs.push(onValue(ref(db, `${base}/mealTimes`), snap => {
      setMealTimesByDate(snap.val() || {})
    }))

    unsubs.push(onValue(ref(db, `${base}/supplementLog`), snap => {
      const val = snap.val() || {}
      const normalized = {}
      for (const [date, items] of Object.entries(val)) normalized[date] = fbToArr(items)
      setSupplementLog(normalized)
    }))

    unsubs.push(onValue(ref(db, `${base}/prescribedSupplements`), snap => {
      const val = snap.val()
      setOwnPrescribedSupplements(Array.isArray(val) ? val : [])
    }))

    unsubs.push(onValue(ref(db, `${base}/clinicianNotesRead`), snap => {
      setClinicianNotesRead(snap.val() || {})
    }))

    unsubs.push(onValue(ref(db, `${base}/savedClinicianNotes`), snap => {
      const val = snap.val()
      setSavedClinicianNotes(val ? Object.values(val) : [])
    }))

    unsubs.push(onValue(ref(db, `${base}/hiddenClinicianNoteIds`), snap => {
      const val = snap.val()
      setHiddenClinicianNoteIds(val ? Object.keys(val) : [])
    }))

    unsubs.push(onValue(ref(db, `${base}/hiddenParentNoteIds`), snap => {
      const val = snap.val() || {}
      const out = {}
      for (const [patientUid, ids] of Object.entries(val)) out[patientUid] = Object.keys(ids || {})
      setHiddenParentNoteIdsTree(out)
    }))

    unsubs.push(onValue(ref(db, `${base}/clinicianNotes`), snap => {
      const val = snap.val()
      setOwnClinicianNotes(val ? Object.values(val).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')) : [])
    }))

    unsubs.push(onValue(ref(db, `${base}/foodItems`), snap => {
      const val = snap.val()
      setFoodItems(val ? Object.values(val) : [])
    }))

    unsubs.push(onValue(ref(db, `${base}/usualMeals`), snap => {
      setUsualMeals(snap.val() || {})
    }))

    unsubs.push(onValue(ref(db, `${base}/sos`), snap => {
      const val = snap.val() || {}
      setMySos(Object.entries(val).map(([id, v]) => ({ id, ...v })))
    }))

    unsubs.push(onValue(ref(db, `${base}/carePlan`), snap => {
      setOwnCarePlan(normalizeCarePlan(snap.val()))
    }))

    unsubs.push(onValue(ref(db, `${base}/nutritionDisplay`), snap => {
      setOwnNutritionDisplay(snap.val() || null)
    }))

    unsubs.push(onValue(ref(db, `${base}/childProfile`), snap => {
      setOwnChildProfile(snap.val() || null)
    }))

    unsubs.push(onValue(ref(db, `${base}/assignedChallenges`), snap => {
      const val = snap.val() || {}
      setOwnAssignedChallenges(Object.entries(val).map(([id, v]) => ({ id, ...v })))
    }))

    unsubs.push(onValue(ref(db, `${base}/familyCode`), snap => {
      setFamilyCode(snap.val() || null)
    }))

    unsubs.push(onValue(ref(db, `${base}/patients`), snap => {
      const val = snap.val() || {}
      setPatients(Object.entries(val).map(([pUid, data]) => ({
        uid:   pUid,
        email: typeof data === 'object' ? (data.email || pUid) : pUid,
        code:  typeof data === 'object' ? data.code : null,
        lastSessionAt: typeof data === 'object' ? (data.lastSessionAt || null) : null,
      })))
    }))

    return () => unsubs.forEach(u => u())
  }, [uid])

  // The clinician's open family belongs to whoever chose it (see lib/viewingPatient.js), and the
  // last choice on this device survives a reload.
  let storedPatient = null
  try { storedPatient = uid ? sessionStorage.getItem(viewingStorageKey(uid)) : null } catch { storedPatient = null }
  const viewingPatientUid = resolveViewingPatient({ viewing: viewingChoice, uid, patients, stored: storedPatient })
  const setViewingPatientUid = useCallback(patient => {
    setViewingChoice({ owner: uid, patient: patient || null })
    try {
      if (!uid) return
      if (patient) sessionStorage.setItem(viewingStorageKey(uid), patient)
      else sessionStorage.removeItem(viewingStorageKey(uid))
    } catch { /* storage unavailable: the choice just won't survive a reload */ }
  }, [uid])

  // Self-heal a missing careTeam entry for links created before this feature
  // existed, so the patient can see and revoke pre-existing clinician access
  // too. Proof is having an existing patients/ record for this patient at all
  // (rules check this server-side) — that link already grants access under the
  // grace clause, so materializing a careTeam entry from it doesn't grant
  // anything new. Includes the code when we have it (post-hardening links),
  // but doesn't require it — pre-hardening links never stored one. Kept as its
  // own effect and depends on `patients` too, so it retries once our own
  // patient list finishes loading rather than silently skipping if it raced
  // ahead of viewingPatientUid being set.
  useEffect(() => {
    if (!viewingPatientUid || !uid || viewingPatientUid === uid) return
    const myPatientRecord = patients.find(p => p.uid === viewingPatientUid)
    if (!myPatientRecord) return
    // A parent-only revoked flag outranks everything: never recreate a revoked link.
    Promise.all([
      get(ref(db, `users/${viewingPatientUid}/careTeam/${uid}`)),
      get(ref(db, `users/${viewingPatientUid}/revokedClinicians/${uid}`)),
    ]).then(([snap, revoked]) => {
      if (snap.exists() || revoked.exists()) return
      const payload = { addedAt: new Date().toISOString(), active: true, clinicianEmail: user?.email || uid }
      if (myPatientRecord.code) payload.code = myPatientRecord.code
      set(ref(db, `users/${viewingPatientUid}/careTeam/${uid}`), payload).catch(() => {})
    }).catch(() => {})
  }, [viewingPatientUid, patients, uid, user])

  // ── Subscribe to selected patient data (for clinician) ────────────────────
  useEffect(() => {
    if (!viewingPatientUid) {
      setPatientFbMealData({})
      setPatientMealTimesByDate({})
      setPatientNutritionalTargets(null)
      setPatientPrescribedSupplements([])
      setPatientParentNotesByDate({})
      setPatientClinicianNotes([])
      setPatientSos([])
      setPatientAccessDenied(false)
      return
    }
    setPatientAccessDenied(false)
    const unsubs = []
    // The error callback fires when the parent has revoked access — surfaced
    // explicitly rather than left to look like "no data yet" (permission_denied
    // reads otherwise resolve with an empty snapshot, indistinguishable from a
    // genuinely new patient).
    unsubs.push(onValue(
      ref(db, `users/${viewingPatientUid}/mealLogs`),
      snap => { setPatientFbMealData(normalizeMealData(snap.val())); setPatientAccessDenied(false) },
      err => { if (err?.code === 'PERMISSION_DENIED') setPatientAccessDenied(true) }
    ))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/mealTimes`), snap => {
      setPatientMealTimesByDate(snap.val() || {})
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/nutritionalTargets`), snap => {
      const val = snap.val()
      setPatientNutritionalTargets(val && !val.breakfast ? val : null)
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/prescribedSupplements`), snap => {
      const val = snap.val()
      setPatientPrescribedSupplements(Array.isArray(val) ? val : [])
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/parentNotes`), snap => {
      setPatientParentNotesByDate(snap.val() || {})
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/clinicianNotes`), snap => {
      const val = snap.val()
      setPatientClinicianNotes(val ? Object.values(val).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')) : [])
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/sos`), snap => {
      const val = snap.val() || {}
      setPatientSos(Object.entries(val).map(([id, v]) => ({ id, ...v })))
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/carePlan`), snap => {
      setPatientCarePlan(normalizeCarePlan(snap.val()))
    }))

    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/nutritionDisplay`), snap => {
      setPatientNutritionDisplay(snap.val() || null)
    }))
    unsubs.push(onValue(ref(db, `users/${viewingPatientUid}/assignedChallenges`), snap => {
      const val = snap.val() || {}
      setPatientAssignedChallenges(Object.entries(val).map(([id, v]) => ({ id, ...v })))
    }))
    return () => unsubs.forEach(u => u())
  }, [viewingPatientUid, patientRetryNonce])

  // ── Watch every linked patient for an open SOS (patient-list badge) ────────
  useEffect(() => {
    if (!patients.length) { setPatientsWithOpenSos({}); return }
    const unsubs = patients.map(p =>
      onValue(ref(db, `users/${p.uid}/sos`), snap => {
        const val = snap.val() || {}
        const hasOpen = Object.values(val).some(s => s.status === 'open')
        setPatientsWithOpenSos(prev => ({ ...prev, [p.uid]: hasOpen }))
      })
    )
    return () => unsubs.forEach(u => u())
  }, [patients])

  // ── This week's meals and parent notes for every linked family (clinician family list) ──
  // Only this week's meal logs are read (a query from Monday), so the extra reads stay small.
  // A family that removed access simply drops out of the list's reasons. Entries for families no
  // longer in `patients` are left in place; the list only looks up current families.
  useEffect(() => {
    if (!patients.length) return
    const monday = getWeekIsoDates(0)[0]
    const put = (pUid, key, value) => setPatientWeekData(prev => ({ ...prev, [pUid]: { ...(prev[pUid] || {}), [key]: value } }))
    const ignore = () => {}
    const unsubs = patients.flatMap(p => [
      onValue(query(ref(db, `users/${p.uid}/mealLogs`), orderByKey(), startAt(monday)), snap => put(p.uid, 'mealLogs', snap.val() || {}), ignore),
      onValue(ref(db, `users/${p.uid}/parentNotes`), snap => put(p.uid, 'parentNotes', snap.val() || {}), ignore),
      onValue(ref(db, `users/${p.uid}/childProfile`), snap => put(p.uid, 'profile', snap.val() || null), ignore),
    ])
    return () => unsubs.forEach(u => u())
  }, [patients])

  // ── Active data (patient's when clinician is viewing, own otherwise) ───────
  const activeFbMealData       = viewingPatientUid ? patientFbMealData : fbMealData
  const activeMealTimesByDate  = viewingPatientUid ? patientMealTimesByDate : mealTimesByDate
  const nutritionalTargets     = viewingPatientUid ? patientNutritionalTargets : ownNutritionalTargets
  const allMealItems           = deriveMealItems(activeFbMealData)
  const mealStatuses           = deriveMealStatuses(activeFbMealData)
  const mealDistress           = deriveMealDistress(activeFbMealData)
  const activeParentNotesByDate = viewingPatientUid ? patientParentNotesByDate : parentNotesByDate
  const parentNotesArray       = Object.values(activeParentNotesByDate)
  const hiddenParentNoteIds    = viewingPatientUid ? (hiddenParentNoteIdsTree[viewingPatientUid] || []) : []
  const prescribedSupplements  = viewingPatientUid ? patientPrescribedSupplements : ownPrescribedSupplements
  const clinicianNotes         = viewingPatientUid ? patientClinicianNotes : ownClinicianNotes
  const assignedChallenges     = viewingPatientUid ? patientAssignedChallenges : ownAssignedChallenges
  const carePlan               = viewingPatientUid ? patientCarePlan : ownCarePlan
  const nutritionDisplay       = viewingPatientUid ? patientNutritionDisplay : ownNutritionDisplay
  const childProfile           = viewingPatientUid ? (patientWeekData[viewingPatientUid]?.profile || null) : ownChildProfile

  // ── Write functions ────────────────────────────────────────────────────────

  function setMealItems(date, mealType, items) {
    if (!uid) return
    set(ref(db, `users/${uid}/mealLogs/${date}/${mealType}/items`), items.length ? items : null)
    setFbMealData(prev => ({
      ...prev,
      [date]: {
        ...(prev[date] || {}),
        [mealType]: { ...(prev[date]?.[mealType] || {}), items },
      },
    }))
  }

  function setMealStatus(date, mealType, status) {
    if (!uid) return
    if (fbMealData[date]?.[mealType]?.status === status) return
    set(ref(db, `users/${uid}/mealLogs/${date}/${mealType}/status`), status)
    setFbMealData(prev => ({
      ...prev,
      [date]: {
        ...(prev[date] || {}),
        [mealType]: { ...(prev[date]?.[mealType] || {}), status },
      },
    }))
  }

  // One tap of the quick log: writes status and/or the post-meal difficulty in a
  // single update. Works with no foods added (a refused meal has none).
  function quickLogMeal(date, mealType, { outcome, difficulty }) {
    if (!uid) return
    const patch = quickLogPatch({ outcome, difficulty })
    const updates = {}
    for (const [key, value] of Object.entries(patch)) {
      updates[`users/${uid}/mealLogs/${date}/${mealType}/${key}`] = value
    }
    if (!Object.keys(updates).length) return
    update(ref(db), updates)
    setFbMealData(prev => {
      const meal = prev[date]?.[mealType] || {}
      const next = { ...meal }
      if (patch.status) next.status = patch.status
      if (patch['distress/post'] != null) next.distress = { ...(meal.distress || {}), post: patch['distress/post'] }
      return { ...prev, [date]: { ...(prev[date] || {}), [mealType]: next } }
    })
  }

  // Clinician assigns challenge foods to the viewed patient (writes to the
  // patient's tree; rules allow linked clinicians). Parents read them only.
  function addAssignedChallenge(name) {
    const targetUid = viewingPatientUid || uid
    const clean = String(name || '').trim().slice(0, 80)
    if (!targetUid || !clean) return
    const id = crypto.randomUUID()
    set(ref(db, `users/${targetUid}/assignedChallenges/${id}`), {
      name: clean,
      createdAt: new Date().toISOString(),
    })
  }

  // The family's meal plan, written by the clinician (or the parent) for the viewed family.
  // Rules accept only these fields, lines up to 200 characters, and the writer's own uid.
  function saveCarePlan({ tableReminders = [], refusalSteps = [] }) {
    const targetUid = viewingPatientUid || uid
    if (!targetUid || !uid) return Promise.resolve()
    const next = normalizeCarePlan({ tableReminders, refusalSteps })
    return set(ref(db, `users/${targetUid}/carePlan`), {
      tableReminders: next.tableReminders,
      refusalSteps: next.refusalSteps,
      updatedAt: new Date().toISOString(),
      updatedBy: uid,
    })
  }

  // The clinician's switch for whether this family's parent sees nutrition numbers. Only a linked,
  // active clinician can write it (database.rules.json: nutritionDisplay); the parent can't.
  function setNutritionDisplay(showToParent) {
    if (!viewingPatientUid || !uid) return Promise.resolve()
    return set(ref(db, `users/${viewingPatientUid}/nutritionDisplay`), {
      showToParent: !!showToParent,
      updatedAt: new Date().toISOString(),
      updatedBy: uid,
    })
  }

  // The parent's part of the child profile (lib/childProfile.js cleans it first). An update, so the
  // phase a clinician set is kept; a null field is removed.
  function saveChildProfile({ name, birthYear, treatmentStart }) {
    if (!uid || viewingPatientUid) return Promise.resolve()
    return update(ref(db, `users/${uid}/childProfile`), {
      name, birthYear: birthYear ?? null, treatmentStart: treatmentStart ?? null, updatedAt: new Date().toISOString(),
    })
  }

  // The clinician's own "seen them" mark for the open family, on their own link (rules: patients).
  // The session summary then offers "since your last session".
  function markSessionDone(isoDate) {
    if (!viewingPatientUid || !uid) return Promise.resolve()
    return set(ref(db, `users/${uid}/patients/${viewingPatientUid}/lastSessionAt`), isoDate)
  }

  // The FBT phase is the clinician's call; only a linked, active clinician can write it.
  function setChildPhase(phase) {
    if (!viewingPatientUid || !uid) return Promise.resolve()
    return set(ref(db, `users/${viewingPatientUid}/childProfile/phase`), phase || null)
  }

  function removeAssignedChallenge(id) {
    const targetUid = viewingPatientUid || uid
    if (!targetUid || !id) return
    set(ref(db, `users/${targetUid}/assignedChallenges/${id}`), null)
  }

  // patch is { pre: 1-5|null } or { post: 1-5|null }; null clears a rating
  // (RTDB update() deletes keys set to null).
  function setMealDistress(date, mealType, patch) {
    if (!uid) return
    update(ref(db, `users/${uid}/mealLogs/${date}/${mealType}/distress`), patch)
    setFbMealData(prev => {
      const meal = prev[date]?.[mealType] || {}
      const merged = { ...(meal.distress || {}), ...patch }
      for (const k of Object.keys(merged)) if (merged[k] == null) delete merged[k]
      return {
        ...prev,
        [date]: {
          ...(prev[date] || {}),
          [mealType]: { ...meal, distress: Object.keys(merged).length ? merged : null },
        },
      }
    })
  }

  function saveNutritionalTargets(next) {
    // When clinician is viewing a patient, write targets to the patient's path
    const targetUid = viewingPatientUid || uid
    if (!targetUid) return
    set(ref(db, `users/${targetUid}/nutritionalTargets`), next)
    if (viewingPatientUid) setPatientNutritionalTargets(next)
    else setOwnNutritionalTargets(next)
  }

  function saveParentNote({ date, body, existingNoteId }) {
    if (!uid) return
    const note = existingNoteId
      ? { ...(parentNotesByDate[date] || {}), body, read_at: null }
      : { id: crypto.randomUUID(), date, body, read_at: null, created_at: new Date().toISOString() }
    set(ref(db, `users/${uid}/parentNotes/${date}`), note)
    setParentNotesByDate(prev => ({ ...prev, [date]: note }))
  }

  // Real delete — only the parent can call this, and only for their own note.
  // (A linked clinician's write access to parentNotes is locked to read_at-only
  // by the security rules, so the clinician can never alter or erase this record.)
  function deleteParentNote(noteId) {
    if (!uid) return
    const date = Object.keys(parentNotesByDate).find(d => parentNotesByDate[d]?.id === noteId)
    if (!date) return
    set(ref(db, `users/${uid}/parentNotes/${date}`), null)
    setParentNotesByDate(prev => {
      const next = { ...prev }
      delete next[date]
      return next
    })
  }

  function markParentNoteReadById(noteId) {
    if (!uid) return
    const date = Object.keys(parentNotesByDate).find(d => parentNotesByDate[d]?.id === noteId)
    if (!date) return
    const note = { ...parentNotesByDate[date], read_at: new Date().toISOString() }
    set(ref(db, `users/${uid}/parentNotes/${date}`), note)
    setParentNotesByDate(prev => ({ ...prev, [date]: note }))
  }

  function markPatientParentNoteReadById(noteId) {
    if (!viewingPatientUid) return
    const date = Object.keys(patientParentNotesByDate).find(d => patientParentNotesByDate[d]?.id === noteId)
    if (!date) return
    const note = { ...patientParentNotesByDate[date], read_at: new Date().toISOString() }
    set(ref(db, `users/${viewingPatientUid}/parentNotes/${date}`), note)
    setPatientParentNotesByDate(prev => ({ ...prev, [date]: note }))
  }

  function updateMealTime(date, mealType, value) {
    if (!uid) return
    set(ref(db, `users/${uid}/mealTimes/${date}/${mealType}`), value)
    setMealTimesByDate(prev => ({
      ...prev,
      [date]: { ...(prev[date] || {}), [mealType]: value },
    }))
  }

  function toggleSupplement(date, nutrient) {
    if (!uid) return
    const existing = new Set(supplementLog[date] || [])
    if (existing.has(nutrient)) existing.delete(nutrient)
    else existing.add(nutrient)
    const arr = Array.from(existing)
    set(ref(db, `users/${uid}/supplementLog/${date}`), arr.length ? arr : null)
    setSupplementLog(prev => ({ ...prev, [date]: arr }))
  }

  function markClinicianNoteRead(note) {
    if (!uid) return
    const readAt = new Date().toISOString()
    const noteDate = note.created_at?.slice(0, 10)
    update(ref(db), {
      [`users/${uid}/clinicianNotesRead/${note.id}`]: { readAt, noteCreatedAt: note.created_at, noteBody: note.body },
      [`users/${uid}/clinicianNotesRead/date:${noteDate}`]: { noteId: note.id, readAt, noteCreatedAt: note.created_at, noteBody: note.body },
    })
    setClinicianNotesRead(prev => ({
      ...prev,
      [note.id]: { readAt, noteCreatedAt: note.created_at, noteBody: note.body },
      ['date:' + noteDate]: { noteId: note.id, readAt, noteCreatedAt: note.created_at, noteBody: note.body },
    }))
  }

  function saveClinicianNote(note) {
    if (!uid || savedClinicianNotes.some(n => n.id === note.id)) return
    const saved = { id: note.id, body: note.body, created_at: note.created_at, savedAt: new Date().toISOString() }
    // The savedClinicianNotes onValue listener full-replaces the list from
    // Firebase's local cache during set(), so an optimistic append would dupe it.
    set(ref(db, `users/${uid}/savedClinicianNotes/${note.id}`), saved)
  }

  function unsaveClinicianNote(noteId) {
    if (!uid) return
    set(ref(db, `users/${uid}/savedClinicianNotes/${noteId}`), null)
    setSavedClinicianNotes(prev => prev.filter(n => n.id !== noteId))
  }

  function addFoodItem({ name, category, group, nutrition }) {
    if (!uid) return null
    const id = crypto.randomUUID()
    const food = { id, name, ...(category ? { category } : {}) }
    // The onValue listener on foodItems replaces the full list from Firebase's
    // local cache synchronously during set(), so an optimistic append here would
    // show the item twice. Let the listener be the single source of truth.
    set(ref(db, `users/${uid}/foodItems/${id}`), food)

    if (nutrition) {
      // Already enriched (e.g. picked from a USDA search result, which may be a
      // branded product) — persist its exact macros/group immediately.
      update(ref(db, `users/${uid}/foodItems/${id}`), { ...(group ? { group } : {}), usdaNutrition: nutrition })
    } else {
      // Enrich with USDA food group + macros in the background. Best-effort:
      // failures are ignored and the UI falls back to local estimates.
      fetchFoodInfo(name)
        .then(info => {
          if (!info) return
          const patch = {}
          if (info.group) patch.group = info.group
          if (info.nutrition) patch.usdaNutrition = info.nutrition
          if (Object.keys(patch).length) update(ref(db, `users/${uid}/foodItems/${id}`), patch)
        })
        .catch(() => {})
    }
    return food
  }

  // Fill in USDA data for older foods, at most BACKFILL_PER_VISIT per session (lib/nutritionBackfill.js).
  // One loop at a time: saving a food changes foodItems, which must not start a second loop. The date
  // tried is saved so a food USDA can't match isn't retried daily; failed lookups are retried later.
  const backfill = useRef({ uid: null, tried: new Set(), running: false })
  useEffect(() => {
    const state = backfill.current
    if (state.uid !== uid) Object.assign(state, { uid, tried: new Set(), running: false })
    if (!uid || !hasFoodProxy() || state.running) return
    const slots = BACKFILL_PER_VISIT - state.tried.size
    if (slots <= 0) return
    const todo = foodsNeedingNutrition(foodItems.filter(f => !state.tried.has(f.id)), { limit: slots })
    if (!todo.length) return
    state.running = true
    ;(async () => {
      for (const food of todo) {
        if (backfill.current.uid !== uid) return // signed out or switched account
        state.tried.add(food.id)
        const result = await lookupForBackfill(food.name)
        if (backfill.current.uid !== uid) return
        if (result.status === 'error') continue // offline or rate-limited: try again next visit
        update(ref(db, `users/${uid}/foodItems/${food.id}`), backfillPatch(result.status === 'found' ? result : null))
      }
      state.running = false
    })()
  }, [uid, foodItems])

  function deleteFoodItem(id) {
    if (!uid) return
    set(ref(db, `users/${uid}/foodItems/${id}`), null)
    setFoodItems(prev => prev.filter(f => f.id !== id))
  }

  // A meal the family serves often, saved so it can be added again in one tap. Parent-only data
  // (database.rules.json: usualMeals). Resolves to the saved record, or null if there was nothing to
  // save; rejects if the database refuses the write, so the screen can say so.
  async function saveUsualMeal({ name, mealType, foods }) {
    if (!uid) return null
    const meal = buildUsualMeal({ id: crypto.randomUUID(), name, mealType, foods })
    if (!meal) return null
    await set(ref(db, `users/${uid}/usualMeals/${meal.id}`), meal)
    return meal
  }

  function deleteUsualMeal(id) {
    if (!uid || !id) return
    set(ref(db, `users/${uid}/usualMeals/${id}`), null)
  }

  // ── SOS (parent → care team) ───────────────────────────────────────────────
  function sendSos({ note = '' }) {
    if (!uid) return null
    const id = crypto.randomUUID()
    const record = { createdAt: new Date().toISOString(), note: String(note).slice(0, 500), status: 'open' }
    set(ref(db, `users/${uid}/sos/${id}`), record)
    return { id, ...record }
  }

  function acknowledgeSos(sosId, responseText) {
    if (!viewingPatientUid) return
    update(ref(db, `users/${viewingPatientUid}/sos/${sosId}`), {
      status: 'acknowledged',
      response: { body: String(responseText || '').slice(0, 500), at: new Date().toISOString() },
    })
  }

  // Manually entered nutrition override for a food (overrides the estimated
  // values from the local DB). Pass null/use reset to clear it.
  function setFoodNutrition(id, nutrition) {
    if (!uid) return
    update(ref(db, `users/${uid}/foodItems/${id}`), { nutrition })
  }

  function resetFoodNutrition(id) {
    if (!uid) return
    update(ref(db, `users/${uid}/foodItems/${id}`), { nutrition: null })
  }

  function updateFoodItemCategory(id, category) {
    if (!uid) return
    set(ref(db, `users/${uid}/foodItems/${id}/category`), category)
    setFoodItems(prev => prev.map(f => f.id === id ? { ...f, category } : f))
  }

  function clearAllSavedNotes() {
    if (!uid) return
    set(ref(db, `users/${uid}/savedClinicianNotes`), null)
    setSavedClinicianNotes([])
  }

  // Parent-side dismissal of an old clinician note from their own view — not a
  // real delete (only the clinician can delete their own note), just hides it
  // from this family's history list. Persisted (own tree) so it survives reload.
  function hideClinicianNote(noteId) {
    if (!uid || !noteId) return
    set(ref(db, `users/${uid}/hiddenClinicianNoteIds/${noteId}`), true)
  }

  function unhideClinicianNote(noteId) {
    if (!uid || !noteId) return
    set(ref(db, `users/${uid}/hiddenClinicianNoteIds/${noteId}`), null)
  }

  // Clinician-side dismissal of a parent note from their own view — not a real
  // delete (the security rules already prevent a clinician from altering or
  // erasing a parent's note), just hides it from this clinician's list.
  // Persisted per-patient on the clinician's own tree so it survives reload.
  // Keyed by date, not note id — parentNotes are one-per-date in Firebase and
  // older/manually-seeded notes aren't guaranteed to have an id.
  function hideParentNote(noteDate) {
    if (!uid || !viewingPatientUid || !noteDate) return
    set(ref(db, `users/${uid}/hiddenParentNoteIds/${viewingPatientUid}/${noteDate}`), true)
  }

  function unhideParentNote(noteDate) {
    if (!uid || !viewingPatientUid || !noteDate) return
    set(ref(db, `users/${uid}/hiddenParentNoteIds/${viewingPatientUid}/${noteDate}`), null)
  }

  function writeClinicianNote({ body, existingNoteId }) {
    if (!viewingPatientUid) return
    // The patientClinicianNotes onValue listener full-replaces the list from
    // Firebase's local cache during set(), so we don't optimistically mutate
    // local state here — a new-note append would otherwise show it twice.
    // authorUid is enforced by database.rules.json: a clinician can only create notes as
    // themselves and only edit or delete their own. Older notes without one are claimed on edit.
    if (existingNoteId) {
      const existing = patientClinicianNotes.find(n => n.id === existingNoteId)
      if (existing?.authorUid && existing.authorUid !== uid) return
      const note = { ...existing, body, authorUid: uid }
      set(ref(db, `users/${viewingPatientUid}/clinicianNotes/${existingNoteId}`), note)
    } else {
      const note = { id: crypto.randomUUID(), body, created_at: new Date().toISOString(), authorUid: uid }
      set(ref(db, `users/${viewingPatientUid}/clinicianNotes/${note.id}`), note)
    }
  }

  function deleteClinicianNote(noteId) {
    if (!viewingPatientUid) return
    set(ref(db, `users/${viewingPatientUid}/clinicianNotes/${noteId}`), null)
    setPatientClinicianNotes(prev => prev.filter(n => n.id !== noteId))
  }

  function savePrescribedSupplements(supplements) {
    const targetUid = viewingPatientUid || uid
    if (!targetUid) return
    set(ref(db, `users/${targetUid}/prescribedSupplements`), supplements.length ? supplements : null)
    if (viewingPatientUid) setPatientPrescribedSupplements(supplements)
    else setOwnPrescribedSupplements(supplements)
  }

  async function addPatientByCode(code) {
    if (!uid) return { error: 'Not logged in' }
    const upper = code.toUpperCase().trim()
    if (!upper) return { error: 'Enter a family code' }
    const codeSnap = await get(ref(db, `familyCodes/${upper}`))
    if (!codeSnap.exists()) return { error: 'Family code not found' }
    const patientUid = codeSnap.val()
    if (patientUid === uid) return { error: "That's your own family code" }
    if (patients.some(p => p.uid === patientUid)) return { error: 'Patient already added' }
    // Store the family code on the link — security rules validate that it resolves
    // to this exact patient, so knowing the UID alone can't create a link.
    // The relationship must exist before the patient's email is readable, so we
    // set (code proves the link), read the email, then re-set the full record.
    // Both writes are full sets on the node so the .validate rule runs on each.
    const addedAt = new Date().toISOString()
    await set(ref(db, `users/${uid}/patients/${patientUid}`), { addedAt, code: upper })
    const emailSnap = await get(ref(db, `users/${patientUid}/email`))
    const email = emailSnap.val() || patientUid
    await set(ref(db, `users/${uid}/patients/${patientUid}`), { addedAt, code: upper, email })
    // Reverse-index entry on the patient's own tree so they can see and revoke
    // this link. Rules only allow this on first link (no prior record) and never
    // when the family revoked this clinician — the write is silently denied and
    // the revoke sticks, even though the `patients` link above re-added.
    set(ref(db, `users/${patientUid}/careTeam/${uid}`), {
      addedAt, code: upper, active: true, clinicianEmail: user?.email || uid,
    }).catch(() => {})
    return { success: true }
  }

  // Clinician unlinks a patient (removes only the link in the clinician's own
  // tree; the patient's data is untouched). Reversible by re-adding the code.
  function removePatient(patientUid) {
    if (!uid || !patientUid) return
    set(ref(db, `users/${uid}/patients/${patientUid}`), null)
    if (viewingPatientUid === patientUid) setViewingPatientUid(null)
  }

  // Parent revokes a clinician's access. Two writes in one atomic update: the
  // careTeam record (so the UI can list them) and a parent-only revokedClinicians
  // flag that every access rule checks. The flag is what makes the revoke stick:
  // a clinician can create a careTeam entry only once and can never delete one,
  // and none of their writes can touch the flag.
  function revokeCareTeamAccess(clinicianUid) {
    if (!uid || !clinicianUid) return
    update(ref(db), {
      [`users/${uid}/careTeam/${clinicianUid}/active`]: false,
      [`users/${uid}/revokedClinicians/${clinicianUid}`]: true,
    })
  }

  // Parent restores a previously-revoked clinician's access. Only the parent can
  // flip this back on (careTeam .write allows the owner), so it's a deliberate
  // re-grant. The clinician's existing patients/ link is untouched by revoke, so
  // flipping active back to true immediately re-opens read/write access (the
  // clinician may need to reselect the patient to re-establish their listeners).
  function reEnableCareTeamAccess(clinicianUid) {
    if (!uid || !clinicianUid) return
    update(ref(db), {
      [`users/${uid}/careTeam/${clinicianUid}/active`]: true,
      [`users/${uid}/revokedClinicians/${clinicianUid}`]: null,
    })
  }

  // Permanently delete the signed-in account: the family-code mapping, the whole
  // users/{uid} record, then the Firebase Auth user. Data-first so we still have
  // permission to delete it; the steps are idempotent, so a reauth retry is safe.
  async function deleteAccount() {
    if (!uid) return { error: 'Not signed in' }
    try {
      if (familyCode) await set(ref(db, `familyCodes/${familyCode}`), null)
      await set(ref(db, `users/${uid}`), null)
      await deleteUser(auth.currentUser)
      return { success: true }
    } catch (err) {
      if (err?.code === 'auth/requires-recent-login') {
        return { error: 'reauth' }
      }
      console.error('deleteAccount failed:', err)
      return { error: 'failed' }
    }
  }

  return (
    <FirebaseDataContext.Provider value={{
      allMealItems,
      mealStatuses,
      nutritionalTargets,
      saveNutritionalTargets,
      parentNotesByDate,
      parentNotesArray,
      saveParentNote,
      deleteParentNote,
      markParentNoteReadById,
      markPatientParentNoteReadById,
      hiddenParentNoteIds,
      hideParentNote,
      unhideParentNote,
      mealTimesByDate,
      activeMealTimesByDate,
      updateMealTime,
      supplementLog,
      toggleSupplement,
      // Hard meal mode records events on Firestore only; this old layer is the rollback path.
      startHardMeal: () => null,
      endHardMeal: () => {},
      saveDebrief: () => {},
      tagIn: () => {},
      syncPending: false,
      // Several caregivers need the Firestore family record; this old layer is the rollback path.
      familyId: null,
      // Clinic measurements need the Firestore family record; this old layer is the rollback path.
      measurements: [],
      familySessions: [],
      familyCaregivers: [],
      noteMembers: [],
      checkins: [],
      saveCheckin: async () => false,
      phaseHistory: [],
      earlyResponseSettings: null,
      saveEarlyResponseSettings: () => {},
      measurementsShared: false,
      isLeadClinician: false,
      addMeasurements: async () => false,
      setMeasurementsShared: () => {},
      caregivers: [],
      isFamilyCreator: true,
      openInvites: [],
      createInvite: async () => null,
      cancelInvite: () => {},
      removeCaregiver: () => {},
      setHousehold: () => {},
      mealLoggedBy: {},
      hardMeals: [],
      clinicianNotesRead,
      markClinicianNoteRead,
      savedClinicianNotes,
      saveClinicianNote,
      unsaveClinicianNote,
      clearAllSavedNotes,
      hiddenClinicianNoteIds,
      hideClinicianNote,
      unhideClinicianNote,
      clinicianNotes,
      writeClinicianNote,
      deleteClinicianNote,
      setMealItems,
      setMealStatus,
      quickLogMeal,
      mealDistress,
      setMealDistress,
      familyCode,
      patients,
      prescribedSupplements,
      savePrescribedSupplements,
      viewingPatientUid,
      setViewingPatientUid,
      patientAccessDenied,
      retryPatientAccess: () => setPatientRetryNonce(n => n + 1),
      addPatientByCode,
      removePatient,
      deleteAccount,
      foodItems,
      usualMeals,
      saveUsualMeal,
      deleteUsualMeal,
      addFoodItem,
      deleteFoodItem,
      updateFoodItemCategory,
      setFoodNutrition,
      resetFoodNutrition,
      assignedChallenges,
      carePlan,
      saveCarePlan,
      nutritionDisplay,
      setNutritionDisplay,
      childProfile,
      saveChildProfile,
      setChildPhase,
      markSessionDone,
      addAssignedChallenge,
      removeAssignedChallenge,
      careTeam,
      revokeCareTeamAccess,
      reEnableCareTeamAccess,
      mySos,
      sendSos,
      patientSos,
      patientsWithOpenSos,
      patientWeekData,
      acknowledgeSos,
    }}>
      {children}
    </FirebaseDataContext.Provider>
  )
}

export function useFirebaseData() {
  return useContext(FirebaseDataContext)
}
