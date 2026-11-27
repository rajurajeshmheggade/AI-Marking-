/**
 * The live evaluation agent's agreement score, saved by the backend at the top
 * of the evaluation JSON as "reevaluation_agentscore" when the Live-evaluation
 * Agent is on (evaluation_stage/live_agent.py agent_score): final_score is how
 * closely the first evaluation and the agent's re-evaluation agree on the
 * final score, in percent (100 = the same marks).
 */
export interface AgentScoreQuestion {
  final_score?: number | null
  first_evaluation_marks?: number | null
  re_evaluation_marks?: number | null
  marks_max?: number | null
  re_evaluated?: boolean
}

export interface AgentScore {
  final_score: number
  first_evaluation_score?: number | null
  re_evaluation_score?: number | null
  max_score?: number | null
  questions?: Record<string, AgentScoreQuestion>
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** The agent score from an evaluation JSON, or null when it has none (agent off / older evaluation). */
export const readAgentScore = (evaluationJson: unknown): AgentScore | null => {
  if (!evaluationJson || typeof evaluationJson !== 'object') return null
  const raw = (evaluationJson as Record<string, unknown>).reevaluation_agentscore
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const finalScore = toNumber(r.final_score)
  if (finalScore === null) return null
  const questions: Record<string, AgentScoreQuestion> = {}
  if (r.questions && typeof r.questions === 'object') {
    Object.entries(r.questions as Record<string, unknown>).forEach(([qid, q]) => {
      if (!q || typeof q !== 'object') return
      const qr = q as Record<string, unknown>
      questions[qid] = {
        final_score: toNumber(qr.final_score),
        first_evaluation_marks: toNumber(qr.first_evaluation_marks),
        re_evaluation_marks: toNumber(qr.re_evaluation_marks),
        marks_max: toNumber(qr.marks_max),
        re_evaluated: qr.re_evaluated !== false,
      }
    })
  }
  return {
    final_score: Math.min(100, Math.max(0, finalScore)),
    first_evaluation_score: toNumber(r.first_evaluation_score),
    re_evaluation_score: toNumber(r.re_evaluation_score),
    max_score: toNumber(r.max_score),
    questions,
  }
}
