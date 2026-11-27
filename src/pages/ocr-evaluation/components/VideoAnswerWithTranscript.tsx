import React, { useState, useEffect } from "react"
import { Clock, Users, FileText, Edit2, Play, ListOrdered, MoreVertical, Pause, AudioLines, Braces, Copy, Settings as SettingsIcon, AlignLeft, Hash, Gauge, Volume1, Volume2, VolumeX, Maximize, Minimize } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { toast } from "sonner"
import { stripSentenceTimes, type TranscriptSpeaker } from "@/lib/transcribeUpload"
import { SpeakerList } from "@/components/ocr/SpeakerList"
import { speakerStyleOf } from "@/lib/speakerStyles"
import type { TranscriptStats, TranscriptEditControl } from "../types"
import { MEDIA_PLAYBACK_RATES, AUDIO_WAVE_BARS } from "../constants"
import { formatMediaClock } from "../utils/media"
import { renderTextWithConfidence } from "../utils/confidenceText"
import { copyTextToClipboard, downloadTextAsFile, toExportBaseName } from "../utils/exportText"
import { TranscriptEditActions, TranscriptEditor } from "./TranscriptEditor"
import { OcrResultTabs } from "./OcrResultTabs"

/**
 * The OCR review pane for a recorded (video or audio) answer: a custom player
 * on the left with a tick on its progress bar for every transcript segment
 * ("key point"), and the timestamped transcript on the right (inside the
 * shared OCR transcription / Raw LaTeX / Interpretation tabs when the record
 * has those). Clicking a tick or a transcript row seeks the recording there;
 * the segment under the current playhead highlights automatically. Video and
 * audio share this one layout - audio just shows a waveform in the player
 * frame where video shows the picture. Renders both grid cells of the review
 * card's "Side-by-side Content" row, in place of the image + OCR text pair.
 */
export const VideoAnswerWithTranscript = ({
  src,
  label,
  segments,
  transcriptionLatex,
  interpretation,
  kind = 'video',
  fullText,
  stats,
  speakers,
  edit,
}: {
  src: string
  label: string
  segments: Array<{
    text: string
    start: number
    end: number
    speaker?: string
    words?: Array<{ text: string; confidence?: number; edited?: boolean }>
  }>
  transcriptionLatex?: string
  interpretation?: string
  /** Which player sits in the frame; everything else is identical. */
  kind?: 'video' | 'audio'
  /** The complete transcription text (falls back to the segments joined). */
  fullText?: string
  /** word_count / duration_sec from the record, when it has them. */
  stats?: TranscriptStats
  /** Recordings saved by transcribe-upload: who spoke (Speaker A, Speaker B,
   *  ...). [] = none detected (the list says so); undefined = not a recording
   *  record, so no Speakers section. */
  speakers?: TranscriptSpeaker[]
  /** Quick Approve on: Edit in the transcript header; while editing, the
   *  transcript becomes a text box (the player stays, to listen while fixing). */
  edit?: TranscriptEditControl
}) => {
  // One ref for whichever element plays - <video> and <audio> share the
  // HTMLMediaElement API this pane uses (play/pause/currentTime).
  const videoRef = React.useRef<HTMLMediaElement | null>(null)
  const transcriptRef = React.useRef<HTMLDivElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  // Every word across every segment, in order - for the average confidence,
  // the shared tabs' Export, and the Normal transcription's underlines.
  const allWords = React.useMemo(
    () => segments.flatMap(seg => seg.words ?? []),
    [segments]
  )

  // Averaged across every word in every segment, not just the active one, so
  // it reads as one quality signal for the whole transcript.
  const averageConfidencePct = React.useMemo(() => {
    const confidences = segments.flatMap(seg => (seg.words ?? []).map(w => w.confidence).filter((c): c is number => typeof c === 'number'))
    if (confidences.length === 0) return null
    return Math.round((confidences.reduce((sum, c) => sum + c, 0) / confidences.length) * 100)
  }, [segments])

  const activeIndex = segments.findIndex(seg => currentTime >= seg.start && currentTime < seg.end)

  // Keeps the active row in view as the video plays, without fighting a user
  // who is scrolling the list themselves at that moment.
  useEffect(() => {
    if (activeIndex < 0) return
    const row = transcriptRef.current?.querySelector(`[data-segment-index="${activeIndex}"]`)
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeIndex])

  // Playback speed from the gear menu. Loading a new source resets the
  // element's rate to 1, so it is applied again on loadedmetadata too.
  const [playbackRate, setPlaybackRate] = useState(1)
  const applyPlaybackRate = (rate: number) => {
    setPlaybackRate(rate)
    const media = videoRef.current
    if (!media) return
    media.defaultPlaybackRate = rate
    media.playbackRate = rate
  }

  // Volume (0-1) and mute from the speaker button + slider. Mute keeps the
  // level, so unmuting returns to it; at 0 the speaker shows as muted.
  const [volume, setVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)
  const applyVolume = (level: number, muted: boolean) => {
    const v = Math.min(1, Math.max(0, level))
    setVolume(v)
    setIsMuted(muted)
    const media = videoRef.current
    if (!media) return
    media.volume = v
    media.muted = muted
  }
  const toggleMute = () => {
    if (isMuted || volume === 0) applyVolume(volume === 0 ? 0.5 : volume, false)
    else applyVolume(volume, true)
  }
  const shownVolume = isMuted ? 0 : volume
  const shownVolumePct = Math.round(shownVolume * 100)
  const VolumeIcon = shownVolume === 0 ? VolumeX : shownVolume < 0.5 ? Volume1 : Volume2

  // Fullscreen takes the whole dark frame (picture/waveform + this control
  // bar), so the custom controls - key points, volume, speed - stay usable.
  // Esc, or the button again, exits.
  const playerFrameRef = React.useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const canFullscreen = typeof document !== 'undefined' && !!(
    document.fullscreenEnabled
    || (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled
    || kind === 'video' // iOS: no element fullscreen, but <video> has its own (below)
  )
  useEffect(() => {
    const sync = () => {
      const d = document as Document & { webkitFullscreenElement?: Element | null }
      const el = document.fullscreenElement ?? d.webkitFullscreenElement ?? null
      setIsFullscreen(!!el && el === playerFrameRef.current)
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [])
  const toggleFullscreen = () => {
    type WebkitDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void }
    type WebkitEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
    const d = document as WebkitDoc
    const frame = playerFrameRef.current as WebkitEl | null
    if (!frame) return
    const current = document.fullscreenElement ?? d.webkitFullscreenElement ?? null
    if (current) {
      void (document.exitFullscreen ? document.exitFullscreen() : d.webkitExitFullscreen?.())
      return
    }
    if (frame.requestFullscreen) {
      frame.requestFullscreen().catch(() => toast.error('Full screen is not available here.'))
    } else if (frame.webkitRequestFullscreen) {
      void frame.webkitRequestFullscreen()
    } else {
      // iOS Safari: only the video element itself can go full screen (with
      // the system player's controls).
      const video = videoRef.current as (HTMLMediaElement & { webkitEnterFullscreen?: () => void }) | null
      video?.webkitEnterFullscreen?.()
    }
  }

  const seekTo = (seconds: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    setCurrentTime(seconds)
    void video.play()
  }

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play()
    else video.pause()
  }

  const transcriptText = segments.map(seg => seg.text).join(' ')
  // Raw LaTeX / Interpretation only exist on some records, and most audio
  // answers have neither - but the shared tabs are also what carries the
  // Confidence score tab, Export menu and overall % badge, and per-word
  // confidence (allWords, from the provider's word-level data) is the common
  // case for audio even without LaTeX/Interpretation. Without this, a plain
  // audio answer fell back to the bare transcript panel with no Confidence
  // score tab, Export, or badge at all, even though the data for it exists.
  const hasExtraTabs = !!(transcriptionLatex?.trim() || interpretation?.trim() || allWords.length > 0)

  // "Timestamped" (one row per segment, click to seek) or "Normal
  // transcription" (the complete text as one passage, with its numbers).
  const [transcriptView, setTranscriptView] = useState<'timestamped' | 'normal'>('timestamped')
  // A recording's saved transcription is sentence-wise ("0:02 - 0:07 text"
  // per line); the passage view shows the words only, so the confidence
  // underlines (one score per word, in order) stay on the right words.
  const plainText = stripSentenceTimes((fullText ?? '').trim()).trim() || transcriptText.trim()
  const plainWordCount = stats?.wordCount ?? (plainText ? plainText.split(/\s+/).length : 0)
  // The record's own length, else the player's, else where the last timed
  // segment ends (a single untimed row ends at MAX_SAFE_INTEGER - skipped).
  const lastTimedEnd = segments.length ? Number(segments[segments.length - 1]?.end) : 0
  const plainDurationSec = stats?.durationSec
    || duration
    || (Number.isFinite(lastTimedEnd) && lastTimedEnd > 0 && lastTimedEnd < Number.MAX_SAFE_INTEGER ? lastTimedEnd : 0)
  // Words the underline flags - same rounding and 80% cut-off as
  // renderTextWithConfidence, so the count matches what is underlined.
  const scoredWordCount = allWords.filter(w => typeof w.confidence === 'number').length
  const lowConfidenceWordCount = allWords.filter(w => typeof w.confidence === 'number' && Math.round(w.confidence * 100) < 80).length
  const confidenceTone = averageConfidencePct === null
    ? 'text-slate-500 bg-slate-50 ring-slate-200'
    : averageConfidencePct >= 80
      ? 'text-emerald-600 bg-emerald-50 ring-emerald-100'
      : averageConfidencePct >= 60
        ? 'text-amber-600 bg-amber-50 ring-amber-100'
        : 'text-red-600 bg-red-50 ring-red-100'
  const transcriptStatCards = [
    {
      key: 'words',
      Icon: Hash,
      label: 'Words',
      value: plainWordCount ? plainWordCount.toLocaleString() : '—',
      hint: plainWordCount && plainDurationSec ? `${Math.round(plainWordCount / (plainDurationSec / 60))} words/min` : 'Total words',
      tone: 'text-indigo-600 bg-indigo-50 ring-indigo-100',
    },
    {
      key: 'duration',
      Icon: Clock,
      label: 'Duration',
      value: plainDurationSec ? formatMediaClock(plainDurationSec) : '—',
      hint: plainDurationSec ? `${plainDurationSec.toFixed(1)} s recorded` : 'Recording length',
      tone: 'text-teal-600 bg-teal-50 ring-teal-100',
    },
    {
      key: 'confidence',
      Icon: Gauge,
      label: 'Avg. Confidence',
      value: averageConfidencePct !== null ? `${averageConfidencePct}%` : '—',
      hint: scoredWordCount === 0
        ? 'No word scores'
        : lowConfidenceWordCount === 0
          ? 'All words 80% or above'
          : `${lowConfidenceWordCount} word${lowConfidenceWordCount === 1 ? '' : 's'} below 80%`,
      tone: confidenceTone,
    },
  ]
  const isNormalView = transcriptView === 'normal'

  // What the ⋮ menu copies / downloads.
  const exportBaseName = toExportBaseName(label)
  // "0:02 – 0:07" for a timed row; just the start for an untimed one (it
  // ends at MAX_SAFE_INTEGER).
  const segmentTimeLabel = (seg: { start: number; end: number }) => {
    const end = Number(seg.end)
    return Number.isFinite(end) && end < Number.MAX_SAFE_INTEGER && end > seg.start
      ? `${formatMediaClock(seg.start)} – ${formatMediaClock(end)}`
      : formatMediaClock(seg.start)
  }
  // Speaker names only when more than one person speaks (examiner / candidate).
  const showSpeakers = (speakers?.length ?? 0) > 1 || new Set(segments.map(seg => seg.speaker).filter(Boolean)).size > 1
  const timestampedText = segments
    .filter(seg => seg.text?.trim())
    .map(seg => `[${segmentTimeLabel(seg)}] ${showSpeakers && seg.speaker ? `${seg.speaker}: ` : ''}${seg.text.trim()}`)
    .join('\n')
  // An untimed transcript is one row ending at MAX_SAFE_INTEGER; its end is
  // written as null rather than a made-up time.
  const timeOrNull = (s: number) => (Number.isFinite(s) && s < Number.MAX_SAFE_INTEGER ? Number(s.toFixed(3)) : null)
  const buildTranscriptJson = () => JSON.stringify({
    file: label,
    transcription: plainText,
    word_count: plainWordCount,
    duration_sec: plainDurationSec ? Number(plainDurationSec.toFixed(3)) : null,
    average_confidence: averageConfidencePct,
    low_confidence_words: lowConfidenceWordCount,
    segments: segments.map(seg => ({
      start: timeOrNull(seg.start),
      end: timeOrNull(seg.end),
      text: seg.text,
      ...(seg.speaker ? { speaker: seg.speaker } : {}),
      ...(seg.words?.length ? { words: seg.words.map(w => ({ text: w.text, confidence: w.confidence ?? null })) } : {}),
    })),
  }, null, 2)

  // With Raw LaTeX / Interpretation the shared tabs own Edit (and show the
  // editor themselves); otherwise the transcript header does.
  const ownEdit = hasExtraTabs ? undefined : edit
  const isEditingHere = !!ownEdit?.isEditing

  const transcriptPanel = isEditingHere && ownEdit ? (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 ring-1 ring-teal-200">
          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          Editing Transcription
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <TranscriptEditActions edit={ownEdit} />
        </div>
      </div>
      <TranscriptEditor edit={ownEdit} placeholder={`Enter the ${kind} transcript...`} />
    </>
  ) : (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <div role="tablist" aria-label="Transcript view" className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 ring-1 ring-slate-200/70">
          {([
            { id: 'timestamped', label: 'Timestamped', Icon: ListOrdered },
            { id: 'normal', label: 'Normal Transcription', Icon: AlignLeft },
          ] as const).map(({ id, label: tabLabel, Icon }) => {
            const active = transcriptView === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTranscriptView(id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                  active
                    ? 'bg-white text-teal-700 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tabLabel}
              </button>
            )
          })}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {/* The Normal tab has its own Avg confidence card, so the figure
              shows here for the Timestamped view only. */}
          {averageConfidencePct !== null && !isNormalView && (
            <span className="text-[11px] font-medium text-slate-500">Avg. confidence {averageConfidencePct}%</span>
          )}
          {ownEdit && <TranscriptEditActions edit={ownEdit} />}
          {/* ⋮ menu: copy / download the transcript as plain text, with
              timestamps, or as JSON. With Raw LaTeX / Interpretation present
              the outer tabs' Export menu does this instead. */}
          {!hasExtraTabs && (plainText || segments.length > 0) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="More options"
                  aria-label="Transcript options"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 data-[state=open]:bg-slate-100 data-[state=open]:text-slate-700"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className="w-60">
                <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Copy</DropdownMenuLabel>
                <DropdownMenuItem disabled={!plainText} onClick={() => copyTextToClipboard(plainText, 'Transcript')} className="text-xs">
                  <Copy className="mr-2 h-3.5 w-3.5 text-slate-500" /> Copy Transcript
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!timestampedText} onClick={() => copyTextToClipboard(timestampedText, 'Transcript with timestamps')} className="text-xs">
                  <ListOrdered className="mr-2 h-3.5 w-3.5 text-slate-500" /> Copy with Timestamps
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Download</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={!plainText}
                  onClick={() => downloadTextAsFile(`${exportBaseName}-transcript.txt`, plainText, 'text/plain;charset=utf-8')}
                  className="text-xs"
                >
                  <FileText className="mr-2 h-3.5 w-3.5 text-slate-500" /> Transcript
                  <span className="ml-auto pl-3 font-mono text-[10px] text-slate-400">.txt</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!timestampedText}
                  onClick={() => downloadTextAsFile(`${exportBaseName}-transcript-timestamps.txt`, timestampedText, 'text/plain;charset=utf-8')}
                  className="text-xs"
                >
                  <ListOrdered className="mr-2 h-3.5 w-3.5 text-slate-500" /> With Timestamps
                  <span className="ml-auto pl-3 font-mono text-[10px] text-slate-400">.txt</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => downloadTextAsFile(`${exportBaseName}-transcript.json`, buildTranscriptJson(), 'application/json;charset=utf-8')}
                  className="text-xs"
                >
                  <Braces className="mr-2 h-3.5 w-3.5 text-slate-500" /> Full Details
                  <span className="ml-auto pl-3 font-mono text-[10px] text-slate-400">.json</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      {isNormalView ? (
        <div role="tabpanel" aria-label="Normal transcription" className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
            {transcriptStatCards.map(({ key, Icon, label: statLabel, value, hint, tone }) => (
              <div key={key} className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
                <div className="flex items-center gap-1.5">
                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md ring-1 ${tone}`}>
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{statLabel}</span>
                </div>
                <div className="mt-1.5 text-lg font-semibold tabular-nums leading-none text-slate-800">{value}</div>
                <div className="mt-1 truncate text-[11px] text-slate-400" title={hint}>{hint}</div>
              </div>
            ))}
          </div>
          {speakers && <SpeakerList speakers={speakers} onSeek={seekTo} className="shadow-sm" />}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2">
              <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-600">Complete Transcription</span>
              {allWords.length > 0 && plainText && (
                <span className="ml-auto inline-flex items-center gap-2.5 text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-0.5 w-3 rounded bg-orange-300" aria-hidden="true" />
                    Low confidence
                  </span>
                  {allWords.some(w => w.edited) && (
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-0.5 w-3 rounded bg-emerald-500" aria-hidden="true" />
                      Edited
                    </span>
                  )}
                </span>
              )}
            </div>
            {plainText ? (
              <p className="max-h-[260px] overflow-y-auto whitespace-pre-wrap px-3.5 py-3 text-sm leading-7 text-slate-700 sm:max-h-[280px]">
                {renderTextWithConfidence(plainText, allWords.length ? allWords : undefined)}
              </p>
            ) : (
              <div className="p-3 text-xs text-slate-500">No transcript available</div>
            )}
          </div>
        </div>
      ) : (
      <div role="tabpanel" aria-label="Timestamped transcript" className="rounded-xl border border-slate-200 bg-slate-50/80 p-1.5">
        {/* Who spoke, in the colours the rows use; click to play from their first words. */}
        {speakers && speakers.length > 0 && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1 pt-0.5">
            <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {speakers.map(s => (
              <button
                key={s.speaker}
                type="button"
                onClick={() => seekTo(s.start)}
                title={`${s.speaker}: ${s.word_count} words, ${s.segment_count} ${s.segment_count === 1 ? 'turn' : 'turns'} · play from ${formatMediaClock(s.start)}`}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold hover:brightness-95 ${speakerStyleOf(speakers, s.speaker).chip}`}
              >
                {s.speaker}
                <span className="ml-1 font-normal tabular-nums opacity-80">{formatMediaClock(s.talk_time_sec)}</span>
              </button>
            ))}
          </div>
        )}
        {segments.length === 0 ? (
          <div className="p-3 text-xs text-slate-500">No transcript available</div>
        ) : (
          <div ref={transcriptRef} className="max-h-[300px] space-y-1 overflow-y-auto pr-1 sm:max-h-[340px]">
            {segments.map((seg, idx) => {
              const isActive = idx === activeIndex
              return (
                <div
                  key={idx}
                  data-segment-index={idx}
                  className={`rounded-lg border transition-colors duration-150 ${
                    isActive
                      ? 'border-emerald-400 bg-emerald-50 shadow-sm'
                      : 'border-transparent hover:border-slate-200 hover:bg-white'
                  }`}
                >
                  {/* Clicking a row plays from its start. Words under 80%
                      confidence are underlined; hovering one shows its score
                      (the same treatment as the Normal transcription tab). The
                      "Play from" hint sits on the time chip only, so it never
                      covers a word's confidence tooltip. */}
                  <button
                    type="button"
                    onClick={() => seekTo(seg.start)}
                    className="flex w-full min-w-0 items-start gap-3 px-2.5 py-2 text-left"
                  >
                    <span
                      title={seg.speaker ? `${seg.speaker} · Play from ${formatMediaClock(seg.start)}` : `Play from ${formatMediaClock(seg.start)}`}
                      className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
                        isActive ? 'bg-emerald-100 font-semibold text-emerald-700' : 'bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {segmentTimeLabel(seg)}
                    </span>
                    <span className="min-w-0 font-mono text-[13px] leading-6 text-slate-700">
                      {showSpeakers && seg.speaker && (
                        <span className={`mr-1.5 rounded-full border px-1.5 py-px font-sans text-[10px] font-semibold ${speakerStyleOf(speakers ?? [], seg.speaker).chip}`}>
                          {seg.speaker}
                        </span>
                      )}
                      {renderTextWithConfidence(seg.text, seg.words)}
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
      )}
    </>
  )

  // Shared by <video> and <audio>. Some streamed recordings report an
  // Infinity duration, which would break the clock and the tick positions.
  const mediaEvents = {
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => setCurrentTime(e.currentTarget.currentTime),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const d = e.currentTarget.duration
      setDuration(Number.isFinite(d) ? d : 0)
      e.currentTarget.defaultPlaybackRate = playbackRate
      e.currentTarget.playbackRate = playbackRate
      e.currentTarget.volume = volume
      e.currentTarget.muted = isMuted
    },
    onPlay: () => setIsPlaying(true),
    onPause: () => setIsPlaying(false),
    onEnded: () => setIsPlaying(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  }
  const progressRatio = duration ? Math.min(1, currentTime / duration) : 0

  return (
    <>
      {/* Left: the recording and its controls, one dark frame */}
      <div className="p-3 sm:p-4">
        <div className="mb-2 flex items-center gap-1.5">
          <Play className="h-3 w-3 fill-slate-500 text-slate-500" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-600">{kind === 'audio' ? 'Answer Audio' : 'Answer Video'}</span>
        </div>
        <div
          ref={playerFrameRef}
          className={isFullscreen
            // The browser stretches the fullscreen element to the screen; the
            // picture/waveform then takes all height above the control bar.
            ? 'flex h-full w-full flex-col overflow-hidden bg-slate-950'
            : 'overflow-hidden rounded-xl bg-slate-900 shadow-sm ring-1 ring-slate-900/10'}
        >
          {kind === 'audio' ? (
            <>
              {/* No picture for audio: the frame shows a waveform that fills
                  in as it plays, so it sits at the same size as a video. */}
              <audio
                ref={(el) => { videoRef.current = el }}
                src={src}
                preload="metadata"
                controlsList="nodownload"
                className="hidden"
                {...mediaEvents}
              />
              <div
                role="button"
                tabIndex={0}
                aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
                onClick={togglePlay}
                onDoubleClick={canFullscreen ? toggleFullscreen : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePlay() }
                }}
                className={`flex w-full cursor-pointer select-none flex-col items-center justify-center gap-4 bg-gradient-to-b from-slate-800 to-slate-900 px-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 ${
                  isFullscreen ? 'min-h-0 flex-1' : 'aspect-video'
                }`}
              >
                <div className={`flex h-14 w-14 items-center justify-center rounded-full ring-1 transition-colors sm:h-16 sm:w-16 ${
                  isPlaying ? 'bg-emerald-400/15 ring-emerald-400/40' : 'bg-white/10 ring-white/15'
                }`}>
                  <AudioLines className={`h-7 w-7 ${isPlaying ? 'text-emerald-300' : 'text-slate-300'}`} aria-hidden="true" />
                </div>
                <div className={`flex w-full items-center gap-[3px] ${isFullscreen ? 'h-24 max-w-3xl' : 'h-10 max-w-sm sm:h-12'}`} aria-hidden="true">
                  {AUDIO_WAVE_BARS.map((h, i) => (
                    <span
                      key={i}
                      className={`flex-1 rounded-full transition-colors ${
                        (i + 0.5) / AUDIO_WAVE_BARS.length <= progressRatio ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
                <p className="max-w-full truncate text-[11px] text-slate-400" title={label}>{label}</p>
              </div>
            </>
          ) : (
            <video
              ref={(el) => { videoRef.current = el }}
              src={src}
              className={`block w-full cursor-pointer object-contain ${isFullscreen ? 'min-h-0 flex-1 bg-black' : 'aspect-video bg-slate-900'}`}
              onClick={togglePlay}
              onDoubleClick={canFullscreen ? toggleFullscreen : undefined}
              controlsList="nodownload"
              {...mediaEvents}
            />
          )}
          <div className={`flex shrink-0 items-center gap-3 ${isFullscreen ? 'px-5 pb-5 pt-3' : 'px-3 pb-3 pt-2'}`}>
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="h-4 w-4 fill-white" /> : <Play className="h-4 w-4 fill-white" />}
            </button>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-200">
              {formatMediaClock(currentTime)} / {formatMediaClock(duration)}
            </span>
            {/* Progress bar with one tick per transcript segment start ("key point") */}
            <div
              className="relative h-1.5 flex-1 cursor-pointer rounded-full bg-slate-600/80"
              onClick={(e) => {
                if (!duration) return
                const rect = e.currentTarget.getBoundingClientRect()
                const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
                seekTo(ratio * duration)
              }}
            >
              <div
                className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-emerald-400"
                style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
              />
              {duration > 0 && segments.map((seg, idx) => (
                <div
                  key={idx}
                  title={`Key point at ${formatMediaClock(seg.start)}`}
                  className="absolute top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-sm bg-amber-400 transition-transform hover:scale-y-125"
                  style={{ left: `${Math.min(100, (seg.start / duration) * 100)}%` }}
                  onClick={(e) => { e.stopPropagation(); seekTo(seg.start) }}
                />
              ))}
            </div>
            {/* Volume: the speaker mutes/unmutes; the slider sets the level
                (arrow keys step it 5%). Always shown from sm up; on a narrow
                screen it slides open while the control is hovered or focused. */}
            <div className="group/vol flex shrink-0 items-center">
              <button
                type="button"
                onClick={toggleMute}
                title={shownVolume === 0 ? 'Unmute' : 'Mute'}
                aria-label={shownVolume === 0 ? 'Unmute' : 'Mute'}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <VolumeIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              {/* h-7 leaves room for the 12px thumb - overflow-hidden (for the
                  slide-open) would otherwise clip it to the 4px track. */}
              <div className="flex h-7 w-0 items-center overflow-hidden opacity-0 transition-all duration-200 group-hover/vol:w-[72px] group-hover/vol:opacity-100 group-focus-within/vol:w-[72px] group-focus-within/vol:opacity-100 sm:w-[72px] sm:opacity-100">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={shownVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    applyVolume(v, v === 0)
                  }}
                  title={`Volume ${shownVolumePct}%`}
                  aria-label="Volume"
                  aria-valuetext={`${shownVolumePct}%`}
                  className="mx-1.5 block h-1 w-[60px] cursor-pointer appearance-none rounded-full bg-transparent focus:outline-none [&:focus-visible::-moz-range-thumb]:bg-emerald-200 [&:focus-visible::-moz-range-thumb]:shadow-[0_0_0_3px_rgba(52,211,153,0.55)] [&:focus-visible::-webkit-slider-thumb]:bg-emerald-200 [&:focus-visible::-webkit-slider-thumb]:shadow-[0_0_0_3px_rgba(52,211,153,0.55)] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow"
                  style={{ background: `linear-gradient(to right, rgb(52 211 153) ${shownVolumePct}%, rgb(71 85 105 / 0.8) ${shownVolumePct}%)` }}
                />
              </div>
            </div>
            {/* Settings: playback speed (0.5x - 2x). The current speed shows
                beside the gear whenever it isn't Normal. */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="Settings"
                  aria-label={`Settings, playback speed ${playbackRate === 1 ? 'Normal' : `${playbackRate}x`}`}
                  className="group inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-1.5 text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 data-[state=open]:bg-white/10"
                >
                  <SettingsIcon className="h-4 w-4 transition-transform duration-200 group-data-[state=open]:rotate-45" aria-hidden="true" />
                  {playbackRate !== 1 && (
                    <span className="rounded bg-emerald-400/20 px-1 font-mono text-[10px] font-semibold tabular-nums text-emerald-300">
                      {playbackRate}x
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                // In fullscreen only the frame's subtree is painted, so the
                // menu is portalled into it rather than into <body>.
                container={isFullscreen ? playerFrameRef.current : undefined}
                align="end"
                side="top"
                sideOffset={8}
                className="w-44 border-slate-700 bg-slate-900/95 text-slate-100 shadow-xl backdrop-blur"
              >
                <DropdownMenuLabel className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <SettingsIcon className="h-3 w-3" aria-hidden="true" />
                  Playback Speed
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-slate-700" />
                <DropdownMenuRadioGroup
                  value={String(playbackRate)}
                  onValueChange={(v) => applyPlaybackRate(Number(v))}
                >
                  {MEDIA_PLAYBACK_RATES.map(rate => (
                    <DropdownMenuRadioItem
                      key={rate}
                      value={String(rate)}
                      className="text-xs text-slate-200 focus:bg-white/10 focus:text-white data-[state=checked]:font-semibold data-[state=checked]:text-emerald-300"
                    >
                      {rate === 1 ? 'Normal (1x)' : `${rate}x`}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {/* Full screen (also: double-click the picture). Esc exits. */}
            {canFullscreen && (
              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
                aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                {isFullscreen ? <Minimize className="h-4 w-4" aria-hidden="true" /> : <Maximize className="h-4 w-4" aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
          <span className="inline-block h-3 w-[3px] rounded-sm bg-amber-400" aria-hidden="true" />
          = key point found (click to jump)
        </p>
      </div>

      {/* Right: the transcript. Records that also carry Raw LaTeX /
          Interpretation keep the shared tabs (with Export) around it. */}
      <div className="p-3 sm:p-4">
        {hasExtraTabs ? (
          <OcrResultTabs
            ocrText={transcriptText}
            exportLabel={label}
            transcriptionLatex={transcriptionLatex}
            interpretation={interpretation}
            confidenceWords={allWords}
            ocrContent={transcriptPanel}
            edit={edit}
            hideLatexAndInterpretTabs
          />
        ) : transcriptPanel}
      </div>
    </>
  )
}
