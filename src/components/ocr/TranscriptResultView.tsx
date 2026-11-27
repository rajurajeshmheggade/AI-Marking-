import * as React from "react"
import { AlertTriangle, CheckCircle2, Copy, Download, Gauge, PlayCircle, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  formatClock,
  formatConfidence,
  speakersOf,
  timedRowsOf,
  type TranscribeUploadResponse,
  type TranscriptSegment,
  type TranscriptWord,
} from "@/lib/transcribeUpload"
import { SpeakerList } from "@/components/ocr/SpeakerList"
import KeyedFragment from "@/components/KeyedFragment"

/**
 * Shows one transcribe-upload result: a summary bar, warnings, the recording,
 * and the transcript with click-to-seek words that highlight while playing.
 * Used right after a transcription (TranscribeRecordingPanel) and for a
 * recording already saved with the candidate (OCR review).
 */
export interface TranscriptResultViewProps {
  result: TranscribeUploadResponse
  /** Local object URL or the stored recording's URL. No player when absent. */
  mediaSrc?: string | null
  mediaKind: "audio" | "video"
  /** Shows "Saved to Question {n}" when set. */
  savedQid?: number | null
  /** Decoded x-ocr-saved-as, shown as the saved badge's tooltip. */
  savedAs?: string | null
  /** Shows "Marking started". */
  evaluationQueued?: boolean
  /** File name for "Download JSON" (".json" is added). */
  downloadName?: string
  className?: string
}

// ── Confidence ──────────────────────────────────────────────────────────────
// ≥ 0.85 normal; 0.60–0.85 amber underline; < 0.60 red underline.
const confidenceClass = (confidence: number) =>
  confidence < 0.6
    ? "underline decoration-red-500 decoration-2 underline-offset-[5px]"
    : confidence < 0.85
      ? "underline decoration-amber-400 decoration-2 underline-offset-[5px]"
      : ""

// ── Speaker colours, in order of first appearance ──────────────────────────
const SPEAKER_STYLES = [
  "bg-sky-50 text-sky-700 border-sky-200",
  "bg-violet-50 text-violet-700 border-violet-200",
  "bg-emerald-50 text-emerald-700 border-emerald-200",
  "bg-amber-50 text-amber-800 border-amber-200",
  "bg-rose-50 text-rose-700 border-rose-200",
  "bg-cyan-50 text-cyan-700 border-cyan-200",
]

const formatSeconds = (seconds: number) =>
  seconds >= 60 ? formatClock(seconds) : `${(Math.round(seconds * 10) / 10).toFixed(1)} s`

const formatCost = (usd: number) => {
  if (!usd) return "Free"
  return usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`
}

/** One clickable word. */
const WordSpan = ({
  word,
  active,
  clickable,
  onClick,
}: {
  word: TranscriptWord
  active: boolean
  clickable: boolean
  onClick: () => void
}) => (
  <span
    onClick={clickable ? onClick : undefined}
    title={`Confidence: ${formatConfidence(word.confidence)}`}
    data-active={active || undefined}
    className={cn(
      "rounded-[3px] px-[1px] transition-colors duration-100",
      confidenceClass(word.confidence),
      clickable && "cursor-pointer hover:bg-sky-100",
      active && "bg-yellow-200 text-slate-900 shadow-[0_0_0_2px_rgb(254,240,138)]",
    )}
  >
    {word.text}
  </span>
)

const WordRun = ({
  words,
  activeIndex,
  clickable,
  onWordClick,
}: {
  words: TranscriptWord[]
  /** Index within `words`, or -1. */
  activeIndex: number
  clickable: boolean
  onWordClick: (word: TranscriptWord) => void
}) => (
  <p className="text-sm leading-7 text-slate-800">
    {words.map((word, i) => (
      <KeyedFragment key={i}>
        {i > 0 && " "}
        <WordSpan word={word} active={i === activeIndex} clickable={clickable} onClick={() => onWordClick(word)} />
      </KeyedFragment>
    ))}
  </p>
)

/**
 * One segment card. Memoised and given only its own active index, so moving
 * the highlight re-renders just the card(s) it moves between.
 */
const SegmentCard = React.memo(function SegmentCard({
  segment,
  activeIndex,
  speakerClass,
  clickable,
  onWordClick,
}: {
  segment: TranscriptSegment
  activeIndex: number
  speakerClass: string
  clickable: boolean
  onWordClick: (word: TranscriptWord) => void
}) {
  const isCurrent = activeIndex >= 0
  return (
    <div
      className={cn(
        "rounded-xl border bg-white p-4 transition-colors",
        isCurrent ? "border-sky-300 ring-2 ring-sky-100" : "border-slate-200",
      )}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        {segment.speaker && (
          <span className={cn("rounded-full border px-2.5 py-0.5 font-semibold", speakerClass)}>{segment.speaker}</span>
        )}
        <span className="font-medium tabular-nums text-slate-500">
          {formatClock(segment.start)} – {formatClock(segment.end)}
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-slate-500" title="Segment confidence">
          <Gauge className="h-3.5 w-3.5" />
          {formatConfidence(segment.confidence)}
        </span>
      </div>
      {segment.words.length > 0 ? (
        <WordRun words={segment.words} activeIndex={activeIndex} clickable={clickable} onWordClick={onWordClick} />
      ) : (
        <p className="text-sm leading-7 text-slate-800">{segment.text}</p>
      )}
    </div>
  )
})

const Stat = ({ label, value, title }: { label: string; value: React.ReactNode; title?: string }) => (
  <div className="min-w-0" title={title}>
    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
    <p className="truncate text-sm font-semibold text-slate-800">{value}</p>
  </div>
)

export function TranscriptResultView({
  result,
  mediaSrc,
  mediaKind,
  savedQid,
  savedAs,
  evaluationQueued,
  downloadName = "transcript",
  className,
}: TranscriptResultViewProps) {
  const mediaRef = React.useRef<HTMLMediaElement | null>(null)
  // One row per sentence ("0:02 - 0:07") when the backend sent sentences,
  // otherwise one per speaker turn.
  const rows = React.useMemo(() => timedRowsOf(result), [result])
  const hasSegments = rows.length > 0

  // Every word in playback order, with the segment it belongs to, so the
  // current one can be found by binary search on its start time.
  const timeline = React.useMemo(() => {
    const entries: { word: TranscriptWord; segment: number; index: number }[] = []
    if (hasSegments) {
      rows.forEach((segment, segmentIdx) =>
        segment.words.forEach((word, index) => entries.push({ word, segment: segmentIdx, index })))
    } else {
      result.words.forEach((word, index) => entries.push({ word, segment: -1, index }))
    }
    return entries
  }, [result, rows, hasSegments])

  // Position in `timeline` of the word being spoken, or -1.
  const [activePos, setActivePos] = React.useState(-1)

  const updateActive = React.useCallback(() => {
    const media = mediaRef.current
    if (!media || timeline.length === 0) return
    const t = media.currentTime
    // Last word starting at or before t; it is active only while t < its end.
    let lo = 0
    let hi = timeline.length - 1
    let found = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (timeline[mid].word.start <= t) { found = mid; lo = mid + 1 } else { hi = mid - 1 }
    }
    const next = found >= 0 && t < timeline[found].word.end ? found : -1
    setActivePos(prev => (prev === next ? prev : next))
  }, [timeline])

  // Follow playback with requestAnimationFrame while playing (smoother than
  // timeupdate's ~4 Hz); a seek while paused updates once.
  React.useEffect(() => {
    const media = mediaRef.current
    if (!media) return
    let frame = 0
    const loop = () => { updateActive(); frame = requestAnimationFrame(loop) }
    const start = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(loop) }
    const stop = () => { cancelAnimationFrame(frame); updateActive() }
    media.addEventListener("play", start)
    media.addEventListener("pause", stop)
    media.addEventListener("ended", stop)
    media.addEventListener("seeked", updateActive)
    if (!media.paused) start()
    return () => {
      cancelAnimationFrame(frame)
      media.removeEventListener("play", start)
      media.removeEventListener("pause", stop)
      media.removeEventListener("ended", stop)
      media.removeEventListener("seeked", updateActive)
    }
    // mediaKind too: switching <audio>/<video> swaps the element the listeners sit on.
  }, [updateActive, mediaSrc, mediaKind])

  const seekTo = React.useCallback((seconds: number) => {
    const media = mediaRef.current
    if (!media) return
    media.currentTime = seconds
    void media.play().catch(() => { /* autoplay can be refused; the seek still happened */ })
  }, [])

  const handleWordClick = React.useCallback((word: TranscriptWord) => seekTo(word.start), [seekTo])

  // Speaker A / Speaker B ...: the record's list, or built from labelled words.
  const speakers = React.useMemo(() => speakersOf(result), [result])

  const clickable = !!mediaSrc

  const speakerClassFor = React.useMemo(() => {
    const order = new Map<string, string>()
    rows.forEach(s => {
      if (s.speaker && !order.has(s.speaker)) order.set(s.speaker, SPEAKER_STYLES[order.size % SPEAKER_STYLES.length])
    })
    return (speaker: string | null) => (speaker ? order.get(speaker) ?? SPEAKER_STYLES[0] : "")
  }, [rows])

  const active = activePos >= 0 ? timeline[activePos] : null

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(result.text)
      toast.success("Transcript copied")
    } catch {
      toast.error("Unable to copy the transcript. Please try again.")
    }
  }

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${downloadName.replace(/[^\w.-]+/g, "_")}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className={cn("space-y-4", className)}>
      {/* 1. Summary bar */}
      <div className="rounded-xl border border-slate-200 bg-gradient-to-b from-white to-slate-50/70 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {savedQid != null && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"
                title={savedAs ? `Saved as ${savedAs}` : undefined}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved to Question {savedQid}
              </span>
            )}
            {evaluationQueued && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                <Sparkles className="h-3.5 w-3.5" />
                Marking Started
              </span>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <Button type="button" size="sm" variant="outline" onClick={copyText} className="h-8 gap-1.5">
              <Copy className="h-3.5 w-3.5" /> Copy Text
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={downloadJson} className="h-8 gap-1.5">
              <Download className="h-3.5 w-3.5" /> Download JSON
            </Button>
          </div>
        </div>
        {/* Provider and model get a wide row of their own (they are the long
            values); the four short figures share the row below. */}
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <div className="col-span-2"><Stat label="Provider" value={result.provider || "—"} title={result.provider} /></div>
          <div className="col-span-2"><Stat label="Model" value={result.model || "—"} title={result.model} /></div>
          <Stat label="Duration" value={formatClock(result.duration_sec)} />
          <Stat label="Processing" value={formatSeconds(result.latency_sec)} />
          <Stat label="Words" value={result.word_count.toLocaleString()} />
          <Stat label="Cost" value={formatCost(result.estimated_cost_usd)} />
        </div>
      </div>

      {/* 1b. Speakers (Speaker A, Speaker B, ...) */}
      <SpeakerList speakers={speakers} onSeek={mediaSrc ? seekTo : undefined} />

      {/* 2. Warnings */}
      {result.warnings.length > 0 && (
        <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          {result.warnings.map((warning, i) => (
            <p key={i} className="flex items-start gap-2 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>{warning}</span>
            </p>
          ))}
        </div>
      )}

      {/* 3. Player */}
      {mediaSrc && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          {mediaKind === "video" ? (
            <video
              ref={el => { mediaRef.current = el }}
              src={mediaSrc}
              controls
              preload="metadata"
              className="max-h-[360px] w-full rounded-lg bg-black"
            />
          ) : (
            <audio ref={el => { mediaRef.current = el }} src={mediaSrc} controls preload="metadata" className="w-full" />
          )}
          {timeline.length > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <PlayCircle className="h-3.5 w-3.5 text-sky-500" />
              Click any word to play from there.
              {active && (
                <span className="ml-auto tabular-nums">
                  Now: <span className="font-semibold text-slate-700">“{active.word.text}”</span> at {formatClock(active.word.start)}
                </span>
              )}
            </p>
          )}
        </div>
      )}

      {/* 4. Transcript */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-800">Transcript</h4>
          {timeline.length > 0 && (
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span>Confidence:</span>
              <span>≥ 85% plain</span>
              <span className="underline decoration-amber-400 decoration-2 underline-offset-4">60–85%</span>
              <span className="underline decoration-red-500 decoration-2 underline-offset-4">&lt; 60%</span>
            </div>
          )}
        </div>

        {hasSegments ? (
          <div className="space-y-3">
            {rows.map((segment, segmentIdx) => (
              <SegmentCard
                key={segmentIdx}
                segment={segment}
                activeIndex={active && active.segment === segmentIdx ? active.index : -1}
                speakerClass={speakerClassFor(segment.speaker)}
                clickable={clickable}
                onWordClick={handleWordClick}
              />
            ))}
          </div>
        ) : result.words.length > 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <WordRun words={result.words} activeIndex={active ? active.index : -1} clickable={clickable} onWordClick={handleWordClick} />
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">{result.text || "No transcript text available."}</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default TranscriptResultView
