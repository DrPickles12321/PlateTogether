import { auth } from '../firebase'

// Sends a clinician's question and the evidence list to the Worker (worker/src/clinicianAssistant.js) and
// returns the model's raw reply; parseAnswer (lib/clinicianAssistant.js) checks it before anything is shown.
const AI_PROXY_URL = import.meta.env.VITE_AI_PROXY_URL

// The assistant is a test version: off unless the build sets VITE_CLINICIAN_ASSISTANT=on. Keep it off for real
// families until there is a BAA with Anthropic (AGENTS.md, COMPLIANCE.md).
export const ASSISTANT_ON = import.meta.env.VITE_CLINICIAN_ASSISTANT === 'on'

export async function askAssistant({ question, evidence, phase }) {
  if (!AI_PROXY_URL) throw new Error('not-configured')
  const user = auth.currentUser
  if (!user) throw new Error('signed-out')
  const res = await fetch(AI_PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify({ action: 'clinicianAsk', question, evidence, phase }),
  })
  if (res.status === 429) throw new Error('busy')
  if (!res.ok) throw new Error('unavailable')
  const data = await res.json()
  return typeof data?.text === 'string' ? data.text : ''
}
