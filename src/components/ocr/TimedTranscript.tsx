import * as React from "react"
import { FileAudio, Users } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { speakerStyleOf } from "@/lib/speakerStyles"
import type { EvaluationRecording } from "@/lib/transcribeUpload"
import KeyedFragment from "@/components/KeyedFragment"
import { renderMathText } from "@/lib/mathText"

/** 00:07, 12:05, 1:02:03 - the clock the recorded-answer pane uses. */
const formatClock = (totalSeconds: number) => {
  const t = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

/**
 * A sentence's text with words under 80% confidence underlined (hover shows
 * the score). Each non-space token takes the next word's score, in order -
 * the sentence text is its words joined, so they line up.
 */
const ConfidenceText = ({ text, words }: { text: string; words: Array<{ text: string; confidence: number }> }) => {
  if (!words.length) return <>{renderMathText(text)}</>
  let wordIdx = 0
  return (
    <>
      {text.split(/(\s+)/).map((token, i) => {
        if (token === "" || /^\s+$/.test(token)) return token
        const match = words[wordIdx]
        wordIdx += 1
        const pct = match ? Math.round(match.confidence * 100) : null
        if (pct === null || pct >= 80) return <KeyedFragment key={i}>{renderMathText(token)}</KeyedFragment>
        return (
          <Tooltip key={i}>
            <TooltipTrigger asChild>
              <span className="cursor-help underline decoration-dotted decoration-orange-400 decoration-2 underline-offset-2">
                {renderMathText(token)}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">{pct}% confidence</TooltipContent>
          </Tooltip>
        )
      })}
    </>
  )
}

/**
 * An audio / video answer sentence by sentence: who spoke (Speaker A,
 * Speaker B ... with their talk time) on top, then one row per sentence with
 * its "00:02 – 00:07" time, its speaker and its text - the same look as the
 * recorded-answer pane of the OCR review, without the player. Used where the
 * evaluation shows the answer it marked (eval_data[q].recordings).
 */
export function TimedTranscript({
  recording,
  showFileName = false,
  className,
}: {
  recording: EvaluationRecording
  /** Name the file above the rows (when a question has several recordings). */
  showFileName?: boolean
  className?: string
}) {
  const { speakers, sentences } = recording
  // Speaker chips on rows only when there is more than one person to tell apart.
  const showRowSpeakers = speakers.length > 1 || new Set(sentences.map(s => s.speaker).filter(Boolean)).size > 1

  return (
    <TooltipProvider>
      <div className={cn("rounded-xl border border-slate-200 bg-slate-50/80 p-1.5", className)}>
        {showFileName && recording.file && (
          <div className="mb-1 flex items-center gap-1.5 px-1 pt-0.5 text-[11px] font-medium text-slate-500" title={recording.key}>
            <FileAudio className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span className="truncate">{recording.file}</span>
          </div>
        )}
        {speakers.length > 0 && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1 pt-0.5">
            <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {speakers.map(s => (
              <span
                key={s.speaker}
                title={`${s.speaker}: ${s.word_count} ${s.word_count === 1 ? "word" : "words"}, ${s.segment_count} ${s.segment_count === 1 ? "turn" : "turns"}, ${Math.round(s.confidence * 100)}% confidence`}
                className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", speakerStyleOf(speakers, s.speaker).chip)}
              >
                {s.speaker}
                <span className="ml-1 font-normal tabular-nums opacity-80">{formatClock(s.talk_time_sec)}</span>
              </span>
            ))}
          </div>
        )}
        <div className="max-h-[340px] space-y-1 overflow-y-auto pr-1">
          {sentences.map((s, idx) => (
            <div key={idx} className="flex min-w-0 items-start gap-3 rounded-lg border border-transparent px-2.5 py-2 hover:border-slate-200 hover:bg-white">
              <span className="mt-0.5 shrink-0 rounded-full bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                {s.end > s.start ? `${formatClock(s.start)} – ${formatClock(s.end)}` : formatClock(s.start)}
              </span>
              <span className="min-w-0 font-mono text-[13px] leading-6 text-slate-700">
                {showRowSpeakers && s.speaker && (
                  <span className={cn("mr-1.5 rounded-full border px-1.5 py-px font-sans text-[10px] font-semibold", speakerStyleOf(speakers, s.speaker).chip)}>
                    {s.speaker}
                  </span>
                )}
                <ConfidenceText text={s.text} words={s.words} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </TooltipProvider>
  )
}

export default TimedTranscript
