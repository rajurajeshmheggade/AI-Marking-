import * as React from "react"
import { Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { SPEAKER_STYLES } from "@/lib/speakerStyles"
import { formatClock, type TranscriptSpeaker } from "@/lib/transcribeUpload"

/**
 * The speakers of a recording - e.g. Speaker A (examiner) and Speaker B
 * (candidate): talk time and share, words, turns and confidence each, with
 * what they said on hover. Clicking a speaker plays from where they first
 * speak (`onSeek`). With no speakers it says why, instead of showing nothing.
 */
export function SpeakerList({
  speakers,
  onSeek,
  className,
}: {
  speakers: TranscriptSpeaker[]
  onSeek?: (seconds: number) => void
  className?: string
}) {
  const totalTalk = speakers.reduce((sum, s) => sum + Math.max(0, s.talk_time_sec), 0)

  return (
    <div className={cn("rounded-xl border border-slate-200 bg-white", className)}>
      <div className="flex items-center gap-1.5 border-b border-slate-100 px-3.5 py-2">
        <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-600">Speakers</span>
        {speakers.length > 0 && (
          <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-semibold tabular-nums text-slate-500">
            {speakers.length}
          </span>
        )}
      </div>

      {speakers.length === 0 ? (
        <p className="px-3.5 py-3 text-xs leading-5 text-slate-500">
          No speakers were detected because speaker labeling was off when this recording was
          transcribed. Transcribe it again with Label speakers turned on to identify Speaker A, Speaker B, and so on.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {speakers.map((s, i) => {
            const style = SPEAKER_STYLES[i % SPEAKER_STYLES.length]
            const share = totalTalk > 0 ? Math.round((s.talk_time_sec / totalTalk) * 100) : 0
            const confidencePct = Math.round(s.confidence * 100)
            return (
              <li key={s.speaker} className="px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <button
                    type="button"
                    disabled={!onSeek}
                    onClick={() => onSeek?.(s.start)}
                    title={onSeek ? `Play from ${formatClock(s.start)}` : undefined}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                      style.chip,
                      onSeek ? "cursor-pointer hover:brightness-95" : "cursor-default",
                    )}
                  >
                    {s.speaker}
                  </button>
                  <span className="text-[11px] tabular-nums text-slate-500">
                    {formatClock(s.start)} – {formatClock(s.end)}
                  </span>
                  <span className="ml-auto flex flex-wrap items-center gap-x-3 text-[11px] tabular-nums text-slate-600">
                    <span title="Time spent speaking">
                      <span className="font-semibold text-slate-800">{formatClock(s.talk_time_sec)}</span> talk ({share}%)
                    </span>
                    <span><span className="font-semibold text-slate-800">{s.word_count.toLocaleString()}</span> {s.word_count === 1 ? "word" : "words"}</span>
                    <span><span className="font-semibold text-slate-800">{s.segment_count}</span> {s.segment_count === 1 ? "turn" : "turns"}</span>
                    <span
                      title="Average word confidence"
                      className={confidencePct >= 80 ? "text-emerald-600" : confidencePct >= 60 ? "text-amber-600" : "text-red-600"}
                    >
                      {confidencePct}%
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  <div className={cn("h-full rounded-full", style.bar)} style={{ width: `${share}%` }} />
                </div>
                {s.text.trim() && (
                  <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-500" title={s.text}>
                    {s.text}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default SpeakerList
