import { Edit2 } from "lucide-react"
import type { ConfidenceTier, ConfidenceWord } from "../types"
import { CONFIDENCE_TIER_STYLES } from "../constants"
import { confidenceTierOf } from "../utils/confidence"

/**
 * The Confidence score tab: every recognised word as a chip with its
 * confidence underneath, coloured by band (see CONFIDENCE_TIER_STYLES), with a
 * legend counting the words in each band. A word edited in Quick Approve shows
 * its 100% with a pencil.
 */
export const WordConfidenceGrid = ({ words, emptyClassName }: { words?: ConfidenceWord[]; emptyClassName: string }) => {
  const items = (words ?? [])
    .filter(word => String(word?.text ?? '').trim())
    .map(word => {
      const pct = word.confidence != null
        ? Math.round(word.confidence * 100)
        : word.edited ? 100 : null
      return { word, pct, tier: confidenceTierOf(pct) }
    })
  if (items.length === 0) {
    return <p className={emptyClassName}>No word-level confidence data for this page</p>
  }
  const counts: Record<ConfidenceTier, number> = { high: 0, medium: 0, low: 0, none: 0 }
  items.forEach(item => { counts[item.tier] += 1 })
  return (
    <div className="flex flex-col gap-2.5 min-h-[180px] sm:min-h-[210px] md:min-h-[240px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
        <span className="font-semibold text-slate-700">{items.length} words</span>
        {(['high', 'medium', 'low', 'none'] as const)
          .filter(tier => tier !== 'none' || counts.none > 0)
          .map(tier => (
            <span key={tier} className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${CONFIDENCE_TIER_STYLES[tier].dot}`} aria-hidden />
              {CONFIDENCE_TIER_STYLES[tier].label}
              <span className="font-semibold text-slate-700">{counts[tier]}</span>
            </span>
          ))}
      </div>
      <div className="flex flex-wrap content-start gap-1.5 rounded-lg border border-slate-200 bg-white p-3">
        {items.map(({ word, pct, tier }, i) => (
          <span
            key={i}
            data-confidence-tier={tier}
            title={pct === null ? `${word.text}: no confidence score` : `${word.text}: ${pct}% confidence${word.edited ? ' (edited)' : ''}`}
            className={`inline-flex min-w-[3rem] flex-col items-center justify-center rounded-lg border px-2.5 py-1.5 ${CONFIDENCE_TIER_STYLES[tier].chip}`}
          >
            <span className="text-xs sm:text-[13px] leading-tight text-slate-800">{word.text}</span>
            <span className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold leading-none ${CONFIDENCE_TIER_STYLES[tier].pct}`}>
              {pct === null ? '—' : `${pct}%`}
              {word.edited && <Edit2 className="h-2.5 w-2.5" aria-label="Edited" />}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
