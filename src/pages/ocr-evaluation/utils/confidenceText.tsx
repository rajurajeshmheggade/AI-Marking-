// Renders text with per-word OCR confidence highlighting.
import React from "react"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import { renderMathText } from "@/lib/mathText"
import KeyedFragment from "@/components/KeyedFragment"
import type { ConfidenceWord } from "../types"

/**
 * Renders OCR/transcript text with low-confidence words (<80%) underlined in
 * light orange, and words changed in Quick Approve editing (scored 100%)
 * underlined in green; hovering either shows its confidence as a tooltip. Used by
 * every answer type (image OCR text and both transcript views). Words are matched
 * to the confidence list positionally - the same order the OCR/ASR service
 * returned them in - so plain text with no word-confidence data (most image
 * pages) just renders unchanged.
 */
export const renderTextWithConfidence = (text: string, words?: ConfidenceWord[]): React.ReactNode => {
  if (!text) return text
  // Vectors ("a⃗", "OP⃗") are drawn with a CSS arrow - see lib/mathText.
  if (!words || words.length === 0) return renderMathText(text)

  // Keep whitespace runs as their own tokens so line breaks/spacing survive;
  // each non-whitespace token consumes the next confidence entry in order.
  const tokens = text.split(/(\s+)/)
  let wordIdx = 0
  return (
    <TooltipProvider>
      {tokens.map((token, i) => {
        if (token === '' || /^\s+$/.test(token)) return token
        const match = words[wordIdx]
        wordIdx += 1
        // Compared against the raw (unrounded) confidence, not the rounded
        // display percentage - e.g. a raw 79.6% rounds to 80% and was
        // wrongly skipping the underline even though it is genuinely below
        // the 80% threshold. Rounding is only for what's shown in the tooltip.
        const rawPct = match?.confidence != null ? match.confidence * 100 : null
        const pct = rawPct != null ? Math.round(rawPct) : null
        if (match?.edited) {
          return (
            <Tooltip key={i}>
              <TooltipTrigger asChild>
                <span data-edited-word="" className="underline underline-offset-2 decoration-emerald-500 decoration-2 cursor-help">
                  {renderMathText(token)}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                {pct ?? 100}% confidence <span className="text-emerald-600">· edited</span>
              </TooltipContent>
            </Tooltip>
          )
        }
        if (rawPct === null || rawPct >= 80) return <KeyedFragment key={i}>{renderMathText(token)}</KeyedFragment>
        return (
          <Tooltip key={i}>
            <TooltipTrigger asChild>
              <span className="underline underline-offset-2 decoration-dotted decoration-orange-400 decoration-2 cursor-help">
                {renderMathText(token)}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">{pct}% confidence</TooltipContent>
          </Tooltip>
        )
      })}
    </TooltipProvider>
  )
}
