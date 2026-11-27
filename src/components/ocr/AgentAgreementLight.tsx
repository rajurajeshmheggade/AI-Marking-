import * as React from "react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import type { AgentScore } from "@/lib/agentScore"

type AgreementTone = 'high' | 'medium' | 'low'

/** 90 % and above: green; 80 to under 90 %: orange; below 80 %: red. */
const toneOf = (percent: number): AgreementTone => (percent >= 90 ? 'high' : percent >= 80 ? 'medium' : 'low')

const TONE_STYLES: Record<AgreementTone, { dot: string; text: string; label: string }> = {
  high: { dot: 'bg-emerald-500 ring-emerald-200 shadow-[0_0_6px_rgba(16,185,129,0.65)]', text: 'text-emerald-700', label: 'High agreement' },
  medium: { dot: 'bg-orange-500 ring-orange-200 shadow-[0_0_6px_rgba(249,115,22,0.65)]', text: 'text-orange-700', label: 'Review suggested' },
  low: { dot: 'bg-red-500 ring-red-200 shadow-[0_0_6px_rgba(239,68,68,0.65)]', text: 'text-red-700', label: 'Needs review' },
}

/** 92.5 → "92.5", 90 → "90" */
const formatNumber = (value: number) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10))

/** Natural question order: Q1, Q2, ..., Q10. */
const byQuestionId = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

/**
 * A small status light shown after the evaluation score: how far the first
 * evaluation and the live evaluation agent's re-evaluation agree. Hovering (or
 * focusing) it shows both scores and the agreement per question.
 */
export const AgentAgreementLight = ({ score }: { score: AgentScore }) => {
  const percent = score.final_score
  const tone = toneOf(percent)
  const style = TONE_STYLES[tone]
  const questionEntries = Object.entries(score.questions ?? {}).sort(([a], [b]) => byQuestionId(a, b))
  const hasTotals = score.first_evaluation_score != null && score.re_evaluation_score != null
  const outOf = score.max_score != null ? ` / ${formatNumber(score.max_score)}` : ''
  const description = `Live-evaluation Agent agreement ${formatNumber(percent)}% - ${style.label}`

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="img"
            tabIndex={0}
            aria-label={description}
            data-agent-agreement={tone}
            className="inline-flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
          >
            <span className={`h-2.5 w-2.5 rounded-full ring-2 ${style.dot}`} aria-hidden="true" />
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="w-72 border border-slate-200 bg-white p-0 text-slate-700 shadow-lg">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-800">Live-evaluation Agent</span>
            </div>
            <span className={`text-xs font-semibold ${style.text}`}>{formatNumber(percent)}% agreement</span>
          </div>
          <div className="space-y-2 px-3 py-2 text-[11px] leading-relaxed">
            <p className={`font-medium ${style.text}`}>{style.label}</p>
            {hasTotals && (
              <p className="text-slate-600">
                First evaluation <span className="font-semibold text-slate-800">{formatNumber(score.first_evaluation_score!)}{outOf}</span>
                {' · '}
                Re-evaluation <span className="font-semibold text-slate-800">{formatNumber(score.re_evaluation_score!)}{outOf}</span>
              </p>
            )}
            {questionEntries.length > 0 && (
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {questionEntries.map(([qid, q]) => {
                  const qPercent = q.final_score
                  const qTone = qPercent != null ? TONE_STYLES[toneOf(qPercent)] : null
                  return (
                    <li key={qid} className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1">
                      <span className="flex items-center gap-1.5 font-medium text-slate-700">
                        <span className={`h-1.5 w-1.5 rounded-full ${qTone ? qTone.dot.split(' ')[0] : 'bg-slate-300'}`} aria-hidden="true" />
                        Q{qid}
                      </span>
                      <span className="tabular-nums text-slate-500">
                        {q.re_evaluated === false
                          ? 'Not re-evaluated'
                          : `${q.first_evaluation_marks != null ? formatNumber(q.first_evaluation_marks) : '–'} → ${q.re_evaluation_marks != null ? formatNumber(q.re_evaluation_marks) : '–'}${q.marks_max != null ? ` / ${formatNumber(q.marks_max)}` : ''}`}
                      </span>
                      <span className={`w-11 text-right font-semibold tabular-nums ${qTone ? qTone.text : 'text-slate-400'}`}>
                        {qPercent != null ? `${formatNumber(qPercent)}%` : '–'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="border-t border-slate-100 pt-1.5 text-[10px] text-slate-400">
              100% means both evaluations gave the same marks. Green 90%+ · Orange 80–89% · Red below 80%.
            </p>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export default AgentAgreementLight
