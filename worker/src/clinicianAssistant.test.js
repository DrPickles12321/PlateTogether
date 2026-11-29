import { describe, it, expect } from 'vitest'
import { askProblem, buildAskRequest, replyText, SYSTEM_PROMPT, ASSISTANT_MODEL } from './clinicianAssistant'

const evidence = [
  { id: 'E1', date: '2026-11-26', kind: 'meal', text: "Dinner: Didn't eat." },
  { id: 'E2', date: '2026-11-27', kind: 'family note', text: '[name] left the table.' },
]

describe('askProblem', () => {
  it('accepts a question with well-formed evidence', () => {
    expect(askProblem({ question: 'How were dinners?', evidence })).toBeNull()
    expect(askProblem({ question: 'Anything?', evidence: [] })).toBeNull()
  })
  it('rejects a missing or long question, and malformed or oversized evidence', () => {
    expect(askProblem({ evidence })).toMatch(/question/)
    expect(askProblem({ question: 'x'.repeat(501), evidence })).toMatch(/too long/)
    expect(askProblem({ question: 'q', evidence: [{ ...evidence[0], id: 'X1' }] })).toMatch(/malformed/)
    expect(askProblem({ question: 'q', evidence: [{ ...evidence[0], text: 'x'.repeat(401) }] })).toMatch(/malformed/)
    expect(askProblem({ question: 'q', evidence: Array.from({ length: 161 }, (_, i) => ({ ...evidence[0], id: `E${i + 1}` })) })).toMatch(/160/)
  })
})

describe('buildAskRequest', () => {
  const req = buildAskRequest({ question: '  How were dinners? ', evidence, phase: 'Phase 1' })

  it('uses the assistant model at low effort, with the system prompt', () => {
    expect(req).toMatchObject({ model: ASSISTANT_MODEL, max_tokens: 2000, output_config: { effort: 'low' }, system: SYSTEM_PROMPT })
    expect(req.thinking).toBeUndefined()
  })
  it('puts the numbered record and the question in one user message', () => {
    expect(req.messages).toEqual([{
      role: 'user',
      content: "Treatment phase: Phase 1\n\nRecord:\nE1 (2026-11-26, meal): Dinner: Didn't eat.\nE2 (2026-11-27, family note): [name] left the table.\n\nQuestion: How were dinners?",
    }])
  })
  it('says so when there are no entries', () => {
    expect(buildAskRequest({ question: 'q', evidence: [] }).messages[0].content).toContain('(no entries)')
  })
})

describe('SYSTEM_PROMPT', () => {
  it('keeps the rules the app relies on', () => {
    for (const rule of ['Use only the entries', 'cites the entries', 'Do not diagnose', 'calories, weights', 'may need attention today', 'JSON only']) {
      expect(SYSTEM_PROMPT).toContain(rule)
    }
  })
})

describe('replyText', () => {
  it('reads text blocks and skips thinking blocks', () => {
    expect(replyText({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: ' {"points":[]} ' }] })).toBe('{"points":[]}')
    expect(replyText({})).toBe('')
  })
})
