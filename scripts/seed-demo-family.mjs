#!/usr/bin/env node
// Fake families for pitches and demos. Every name, email and entry here is made up; no real person is in it.
// Dates are relative to today, so the story always looks current. Re-running resets the demo families to the
// same story (it clears and rewrites only the families below; nothing else is touched).
//
//   node scripts/seed-demo-family.mjs --emulator                     # local emulators (demo-plate)
//   node scripts/seed-demo-family.mjs --project <id> --live          # the real project
//   node scripts/seed-demo-family.mjs --project <id> --live --set-password
//       asks for one password (not shown) and sets it on the four demo accounts. The script never stores it.
//
// The real project needs Google application-default credentials as a project owner
// (`gcloud auth application-default login`), as for scripts/migrate-to-firestore.mjs.
//
// The story, for "Sam": four weeks into family-based treatment, phase 1. Two good weeks, then dinners get
// harder, mostly at the second home; three hard dinners used the calm screen; the parents wrote about it and the
// last two notes are unread; the main parent's check-in says last week was hard. Nothing has been logged for the
// last two days, so the clinician's list shows the family as quiet. A second family ("Riley") is steady, for
// contrast.
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { randomUUID, randomInt } from 'node:crypto'
import { createInterface } from 'node:readline'

const args = process.argv.slice(2)
const emulator = args.includes('--emulator')
const live = args.includes('--live')
const projectArg = args.includes('--project') ? args[args.indexOf('--project') + 1] : null
if (emulator === live || (live && (!projectArg || projectArg.startsWith('--')))) {
  console.error('usage: seed-demo-family.mjs --emulator | --project <id> --live [--set-password]')
  process.exit(2)
}
if (emulator) {
  process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099'
}
const project = emulator ? 'demo-plate' : projectArg
initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) })
const auth = getAuth()
const fs = getFirestore()

const A = { uid: 'demo-parent-a', email: 'demo.parent@example.com', name: 'Jamie (demo parent)' }
const B = { uid: 'demo-parent-b', email: 'demo.partner@example.com', name: 'Chris (demo parent)' }
const C = { uid: 'demo-parent-c', email: 'demo.steady@example.com', name: 'Ngozi (demo parent)' }
const DOC = { uid: 'demo-clinician', email: 'demo.clinician@example.com', name: 'Dr. Demo' }
const ACCOUNTS = [A, B, C, DOC]
const SAM = `fam_${A.uid}`
const RILEY = `fam_${C.uid}`

// ── Passwords: typed by the person running this, never stored or printed ──────
if (args.includes('--set-password')) {
  const password = await askHidden('Password for the four demo accounts (at least 8 characters): ')
  if (password.length < 8) { console.error('Too short.'); process.exit(2) }
  for (const a of ACCOUNTS) await auth.updateUser(a.uid, { password })
  console.log(`Password set on ${ACCOUNTS.map(a => a.email).join(', ')}.`)
  process.exit(0)
}

// ── Dates ─────────────────────────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0')
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
function daysAgo(n, hh = 12, mm = 0) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(hh, mm, 0, 0)
  return d
}
const dateOf = n => isoOf(daysAgo(n))
const ts = (n, hh, mm = 0) => Timestamp.fromDate(daysAgo(n, hh, mm))
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return `${d.getUTCFullYear()}-W${pad(Math.ceil(((d - yearStart) / 86400000 + 1) / 7))}`
}

// ── Accounts ──────────────────────────────────────────────────────────────────
async function ensureUser({ uid, email, name }) {
  try {
    await auth.getUser(uid)
    await auth.updateUser(uid, { email, displayName: name })
  } catch (err) {
    if (err.code !== 'auth/user-not-found') throw err
    await auth.createUser({ uid, email, displayName: name })
  }
}

// Clears one demo family's subcollections, so a re-run starts from the same story.
const SUBCOLLECTIONS = ['events', 'members', 'revoked', 'plan', 'planHistory', 'foods', 'usualMeals', 'clinicianNotes',
  'measurements', 'sessions', 'checkins', 'teamNotes']
async function clearFamily(fid) {
  for (const sub of SUBCOLLECTIONS) {
    const snap = await fs.collection(`families/${fid}/${sub}`).get()
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = fs.batch()
      snap.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref))
      await batch.commit()
    }
  }
  const codes = await fs.collection('familyCodes').where('familyId', '==', fid).get()
  for (const d of codes.docs) await d.ref.delete()
}

const newCode = () => Array.from({ length: 8 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('')

async function writeFamily({ fid, owner, profile, phaseDaysAgo }) {
  const code = newCode()
  await fs.doc(`families/${fid}`).set({
    createdBy: owner.uid, createdAt: ts(phaseDaysAgo, 10), program: 'anorexia-fbt', profile,
    phase: { value: 1, since: ts(phaseDaysAgo, 11), setBy: DOC.uid },
  })
  await fs.doc(`familyCodes/${code}`).set({ familyId: fid, createdBy: owner.uid })
  await fs.doc(`users/${owner.uid}/private/settings`).set({ consent: { agreedAt: daysAgo(phaseDaysAgo, 10).toISOString(), version: 1 }, familyCode: code })
}

async function member(fid, who, role, extra = {}) {
  await fs.doc(`families/${fid}/members/${who.uid}`).set({ role, active: true, addedAt: ts(28, 10), addedBy: who.uid, email: who.email, ...extra })
}

// ── Events ────────────────────────────────────────────────────────────────────
const MEAL_HOUR = { breakfast: [7, 40], lunch: [12, 30], snack: [15, 45], dinner: [19, 10] }
function eventsWriter(fid) {
  const list = []
  const add = (n, hh, mm, e) => list.push({ v: 1, ...e, date: dateOf(n), at: ts(n, hh, mm) })
  return {
    list,
    meal(n, meal, status, by, { foods, distress } = {}) {
      const [hh, mm] = MEAL_HOUR[meal]
      if (foods) add(n, hh, mm + 20, { type: 'meal.foods', meal, by: by.uid, value: foods.map(name => ({ id: foodId(fid, name), name })) })
      add(n, hh, mm + 25, { type: 'meal.outcome', meal, by: by.uid, value: status })
      if (distress) add(n, hh, mm + 26, { type: 'meal.distress', meal, by: by.uid, value: distress })
    },
    hardMeal(n, meal, by, { tagIn, debrief }) {
      const [hh, mm] = MEAL_HOUR[meal]
      const ref = randomUUID()
      add(n, hh, mm + 5, { type: 'hardMeal.start', meal, by: by.uid, value: null, ref })
      if (tagIn) add(n, hh, mm + 9, { type: 'hardMeal.tagIn', meal, by: by.uid, value: null, ref })
      add(n, hh, mm + 22, { type: 'hardMeal.end', meal, by: by.uid, value: null, ref })
      add(n, hh, mm + 30, { type: 'debrief', meal, by: by.uid, value: debrief, ref })
    },
    note(n, hh, by, body) {
      const noteId = randomUUID()
      add(n, hh, 0, { type: 'note.caregiver', by: by.uid, value: { noteId, body } })
      return noteId
    },
    read(n, hh, noteId, noteDaysAgo) {
      list.push({ v: 1, type: 'note.read', date: dateOf(noteDaysAgo), at: ts(n, hh), by: DOC.uid, value: null, ref: noteId })
    },
    phase(n) {
      add(n, 11, 5, { type: 'phase.change', by: DOC.uid, value: { from: null, to: 1, checked: [] } })
    },
  }
}

// Foods the family uses, so "Last time" and suggestions have something to show.
const FOODS = {
  'Oatmeal with berries': 'familiar', 'Toast with peanut butter': 'familiar', 'Whole milk': 'familiar', 'Banana': 'familiar',
  'Turkey sandwich': 'familiar', 'Apple': 'familiar', 'Greek yogurt': 'working_on', 'Granola bar': 'working_on',
  'Cheese stick': 'familiar', 'Chicken stir-fry': 'familiar', 'Rice': 'familiar', 'Pasta with meat sauce': 'working_on',
  'Garden salad': 'familiar', 'Garlic bread': 'working_on', 'Salmon': 'working_on', 'Roast potatoes': 'working_on',
  'Pizza': 'challenge', 'Ice cream': 'challenge', 'Tacos': 'familiar', 'Trail mix': 'working_on',
}
const foodIds = new Map()
function foodId(fid, name) {
  const key = `${fid}|${name}`
  if (!foodIds.has(key)) foodIds.set(key, randomUUID())
  return foodIds.get(key)
}
const MENU = {
  breakfast: [['Oatmeal with berries', 'Whole milk'], ['Toast with peanut butter', 'Banana', 'Whole milk']],
  lunch: [['Turkey sandwich', 'Apple', 'Greek yogurt'], ['Turkey sandwich', 'Cheese stick']],
  snack: [['Granola bar', 'Whole milk'], ['Cheese stick', 'Apple'], ['Trail mix']],
  dinner: [['Chicken stir-fry', 'Rice'], ['Pasta with meat sauce', 'Garden salad', 'Garlic bread'], ['Salmon', 'Roast potatoes'], ['Tacos']],
}
const menu = (meal, n) => MENU[meal][n % MENU[meal].length]

// ── Sam: the family that needs attention ──────────────────────────────────────
// Days ago → [breakfast, lunch, snack, dinner]. Days 2 and 1 are empty on purpose (the quiet stretch); today is
// left for the live demo.
const SAM_DAYS = {
  20: ['okay', 'okay', 'okay', 'difficult'], 19: ['okay', 'okay', 'okay', 'okay'], 18: ['okay', 'difficult', 'okay', 'okay'],
  17: ['okay', 'okay', 'okay', 'okay'], 16: ['okay', 'okay', 'skipped', 'difficult'], 15: ['okay', 'okay', 'okay', 'okay'],
  14: ['okay', 'okay', 'okay', 'okay'], 13: ['okay', 'okay', 'okay', 'okay'], 12: ['okay', 'okay', 'okay', 'difficult'],
  11: ['okay', 'okay', 'okay', 'okay'], 10: ['okay', 'difficult', 'okay', 'difficult'], 9: ['okay', 'okay', 'okay', 'difficult'],
  8: ['okay', 'okay', 'difficult', 'refused'], 7: ['okay', 'okay', 'okay', 'difficult'], 6: ['okay', 'difficult', 'okay', 'difficult'],
  5: ['okay', 'okay', 'okay', 'refused'], 4: ['okay', 'okay', 'difficult', 'difficult'], 3: ['okay', 'difficult', 'okay', 'refused'],
}
// Sam is at the second home on these days (dinner logged by Chris).
const AT_SECOND_HOME = new Set([16, 15, 9, 8, 5])
const DINNER_DISTRESS = { 20: { pre: 3, post: 2 }, 16: { pre: 3, post: 3 }, 12: { pre: 3, post: 2 }, 10: { pre: 4, post: 3 },
  9: { pre: 4, post: 4 }, 8: { pre: 5, post: 5 }, 7: { pre: 3, post: 3 }, 6: { pre: 4, post: 3 }, 5: { pre: 5, post: 4 },
  4: { pre: 4, post: 4 }, 3: { pre: 5, post: 5 } }

function samEvents() {
  const ev = eventsWriter(SAM)
  ev.phase(28)
  for (const [nStr, statuses] of Object.entries(SAM_DAYS)) {
    const n = Number(nStr)
    ;['breakfast', 'lunch', 'snack', 'dinner'].forEach((meal, i) => {
      const status = statuses[i]
      const by = meal === 'dinner' && AT_SECOND_HOME.has(n) ? B : A
      const foods = status === 'skipped' ? undefined
        : meal === 'dinner' && n === 10 ? ['Pizza', 'Garden salad'] : menu(meal, n)
      const distress = meal === 'dinner' ? DINNER_DISTRESS[n] : status === 'difficult' ? { post: 3 } : undefined
      ev.meal(n, meal, status, by, { foods, distress })
    })
  }
  ev.hardMeal(8, 'dinner', B, { tagIn: false, debrief: { hard: 'bargaining', helped: 'staying_calm', parent: 'worn_out' } })
  ev.hardMeal(5, 'dinner', B, { tagIn: true, debrief: { hard: 'left_table', helped: 'plan_lines', parent: 'need_support' } })
  ev.hardMeal(3, 'dinner', A, { tagIn: false, debrief: { hard: 'wouldnt_start', helped: 'more_time', parent: 'worn_out' } })

  const n1 = ev.note(17, 21, A, 'Good week. Sam finished every breakfast without much fuss, and lunch at school seems to be going okay.')
  const n2 = ev.note(9, 21, A, 'Dinners are getting harder again. Sam says the portions are "too much". We held the line but it took a long time.')
  ev.note(5, 22, B, "Weekend at my place was rough. Sam wouldn't eat dinner on Saturday and left the table. I used the lines from the plan and stayed calm, but I'm not sure what to do next time.")
  ev.note(3, 21, A, "Another dinner refused tonight. Honestly I'm worn out and not sure we're doing this right. Can we talk about dinners at the next session?")
  ev.read(16, 9, n1, 17)
  ev.read(8, 9, n2, 9)
  return ev.list
}

// ── Riley: a steady family, for contrast in the clinician's list ──────────────
function rileyEvents() {
  const ev = eventsWriter(RILEY)
  ev.phase(42)
  for (let n = 13; n >= 1; n--) {
    for (const meal of ['breakfast', 'lunch', 'snack', 'dinner']) {
      const status = (n === 11 && meal === 'dinner') || (n === 6 && meal === 'lunch') ? 'difficult' : 'okay'
      ev.meal(n, meal, status, C, { foods: menu(meal, n + 1) })
    }
  }
  ev.note(6, 20, C, 'Lunch was hard today but dinner went well. Riley tried pizza with friends on Friday!')
  return ev.list
}

// Writes documents into one subcollection. A document may carry its id as `docId`.
async function writeAll(fid, docs, sub) {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = fs.batch()
    for (const { docId, ...data } of docs.slice(i, i + 400)) {
      batch.set(fs.collection(`families/${fid}/${sub}`).doc(docId || randomUUID()), data)
    }
    await batch.commit()
  }
}

async function plan(fid, kind, body) {
  await fs.doc(`families/${fid}/plan/${kind}`).set({ kind, body, ownerRole: 'therapist', version: 1, updatedAt: ts(21, 17), updatedBy: DOC.uid })
}

// ── Run ───────────────────────────────────────────────────────────────────────
console.log(`${emulator ? '[emulators] ' : ''}project ${project}: writing the demo families`)
for (const a of ACCOUNTS) await ensureUser(a)
await clearFamily(SAM)
await clearFamily(RILEY)

await fs.doc(`users/${A.uid}`).set({ email: A.email, accountType: 'family', families: { [SAM]: 'caregiver' } })
await fs.doc(`users/${B.uid}`).set({ email: B.email, accountType: 'family', families: { [SAM]: 'caregiver' } })
await fs.doc(`users/${B.uid}/private/settings`).set({ consent: { agreedAt: daysAgo(27, 10).toISOString(), version: 1 } })
await fs.doc(`users/${C.uid}`).set({ email: C.email, accountType: 'family', families: { [RILEY]: 'caregiver' } })
await fs.doc(`users/${DOC.uid}`).set({ email: DOC.email, accountType: 'clinician', families: { [SAM]: 'therapist', [RILEY]: 'therapist' } })
await fs.doc(`users/${DOC.uid}/private/settings`).set({ consent: { agreedAt: daysAgo(30, 10).toISOString(), version: 1 } })

await writeFamily({ fid: SAM, owner: A, profile: { name: 'Sam (demo)', birthYear: new Date().getFullYear() - 14, treatmentStart: dateOf(28) }, phaseDaysAgo: 28 })
await member(SAM, A, 'caregiver', { household: 'main' })
await member(SAM, B, 'caregiver', { household: 'second' })
await member(SAM, DOC, 'therapist')
await writeAll(SAM, samEvents(), 'events')
await writeAll(SAM, Object.entries(FOODS).map(([name, category]) => ({ docId: foodId(SAM, name), id: foodId(SAM, name), name, category })), 'foods')
await plan(SAM, 'tableLines', [
  'Stay at the table with Sam until the meal is over.',
  "Keep your voice calm and even. Don't discuss portions or numbers.",
  'Talk about something else: the weekend, a show, the dog.',
  'If Sam gets up, wait a minute, then calmly ask them to come back.',
])
await plan(SAM, 'refusalSteps', [
  "Stay calm. Don't argue about the food.",
  'Give Sam some time, then offer the meal again.',
  'If it is still refused, follow the backup plan we agreed in session.',
  'Write down what happened and let us know.',
])
await plan(SAM, 'challenges', [
  { id: randomUUID(), name: 'Pizza', createdAt: daysAgo(14, 17).toISOString() },
  { id: randomUUID(), name: 'Ice cream', createdAt: daysAgo(14, 17).toISOString() },
])
// Weekly sessions with readings at each visit (team only; not shared with the parents).
const visits = [[21, 41.0, 48], [14, 41.8, 50], [7, 42.3, 52]]
await writeAll(SAM, visits.map(([n]) => ({ kind: 'session', by: DOC.uid, at: ts(n, 16) })), 'sessions')
await writeAll(SAM, visits.flatMap(([n, kg, bpm]) => [
  { kind: 'weight', value: kg, unit: 'kg', date: dateOf(n), by: DOC.uid, at: ts(n, 16, 10) },
  { kind: 'heartRate', value: bpm, unit: 'bpm', date: dateOf(n), by: DOC.uid, at: ts(n, 16, 11) },
]), 'measurements')
await writeAll(SAM, [{ body: 'Session 3: the parents are more confident at breakfast and lunch. Dinner is still the hardest meal, especially at the second home. Next time: plan dinners for weekends at Home 2.', by: DOC.uid, at: ts(7, 17) }], 'clinicianNotes')
// Weekly check-ins: Jamie's got harder; Chris's last week was hard too.
const checkin = (who, n, strain, support) => ({ docId: `${who.uid}_${isoWeek(daysAgo(n))}`, by: who.uid, week: isoWeek(daysAgo(n)), strain, support })
await writeAll(SAM, [checkin(A, 21, 2, 4), checkin(A, 14, 3, 3), checkin(A, 7, 4, 2), checkin(B, 14, 3, 4), checkin(B, 7, 4, 3)], 'checkins')

await writeFamily({ fid: RILEY, owner: C, profile: { name: 'Riley (demo)', birthYear: new Date().getFullYear() - 15, treatmentStart: dateOf(42) }, phaseDaysAgo: 42 })
await member(RILEY, C, 'caregiver', { household: 'main' })
await member(RILEY, DOC, 'therapist')
await writeAll(RILEY, rileyEvents(), 'events')
await writeAll(RILEY, [35, 28, 21, 14, 7].map(n => ({ kind: 'session', by: DOC.uid, at: ts(n, 15) })), 'sessions')

console.log('Done. Accounts:', ACCOUNTS.map(a => a.email).join(', '))
console.log('If these accounts have no password yet, run again with --set-password.')
process.exit(0)

function askHidden(prompt) {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = s => { if (s.includes(prompt)) rl.output.write(prompt) }
    rl.question(prompt, answer => { rl.close(); process.stdout.write('\n'); resolve(answer) })
  })
}
