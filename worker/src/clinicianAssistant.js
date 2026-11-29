// The clinician assistant's instructions and request (roadmap goal 5). The app sends the clinician's question
// and a numbered evidence list built from one family's record (src/lib/clinicianAssistant.js); the model may
// only answer from that list and must cite it. The app then drops any point without valid evidence, or that
// breaks the reply rules, before a clinician sees it. Prompts are reviewed like code: change this with a test
// and a before/after example (docs/clinical/2026-11-26-wording-review.md, section 18).

export const ASSISTANT_MODEL = 'claude-sonnet-5-5'

export const SYSTEM_PROMPT = `You help a clinician prepare for sessions with a family whose teenager has anorexia and is in family-based treatment (FBT). You get the family's record from the last few weeks as numbered entries (E1, E2, ...) and the clinician's question.

How to answer:
- Use only the entries. Do not add facts about this family from anywhere else. If the entries do not answer the question, say what is missing in "notInRecord".
- Every point cites the entries it rests on, by id: all of them, and no others.
- Describe what was recorded. You may point out a pattern when the cited entries show it, such as several hard dinners in a row.
- Do not diagnose. Do not suggest calories, weights, portions, meal plans or treatment changes; the clinician decides those. You may suggest questions the clinician could ask in session.
- If an entry mentions self-harm, suicide, fainting, chest pain, purging, laxatives, or not eating or drinking for a day or more, make that your first point, say it may need attention today, and cite it.
- Refer to people by role (the teen, a parent, the care team). Some details were replaced with [name], [email] or [phone]; leave them as they are.
- Plain, short sentences. At most 6 points.

Reply with JSON only, and nothing before or after it:
{"points": [{"text": "...", "evidence": ["E3", "E7"]}], "notInRecord": ""}`

const ISO = /^\d{4}-\d{2}-\d{2}$/
const ID = /^E\d{1,3}$/

// Returns an error message, or null when the request is well formed.
export function askProblem(body) {
  const { question, evidence } = body || {}
  if (typeof question !== 'string' || !question.trim()) return 'A question is required.'
  if (question.length > 500) return 'The question is too long.'
  if (!Array.isArray(evidence) || evidence.length > 160) return 'Evidence must be a list of up to 160 entries.'
  let total = 0
  for (const e of evidence) {
    if (!e || !ID.test(e.id) || !ISO.test(e.date) || typeof e.kind !== 'string' || e.kind.length > 30
      || typeof e.text !== 'string' || e.text.length > 400) return 'An evidence entry is malformed.'
    total += e.text.length
  }
  if (total > 60000) return 'The evidence is too long.'
  return null
}

export function buildAskRequest({ question, evidence, phase }) {
  const record = evidence.length
    ? evidence.map(e => `${e.id} (${e.date}, ${e.kind}): ${e.text}`).join('\n')
    : '(no entries)'
  return {
    model: ASSISTANT_MODEL,
    max_tokens: 2000,
    output_config: { effort: 'low' },
    system: SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: `Treatment phase: ${phase ? String(phase).slice(0, 40) : 'not set'}\n\nRecord:\n${record}\n\nQuestion: ${question.trim()}`,
    }],
  }
}

// The reply's text, read by block type (a response can start with a thinking block).
export function replyText(data) {
  return (data?.content || []).filter(b => b?.type === 'text').map(b => b.text).join('').trim()
}
