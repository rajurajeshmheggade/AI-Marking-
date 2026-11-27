import type { TranscriptSpeaker } from '@/lib/transcribeUpload'

/**
 * Speaker colours, in order of first speech (Speaker A, Speaker B, ...).
 * Shared by the speaker list and the transcript rows so a speaker keeps the
 * same colour everywhere.
 */
export const SPEAKER_STYLES = [
  { chip: 'bg-sky-50 text-sky-700 border-sky-200', bar: 'bg-sky-400' },
  { chip: 'bg-violet-50 text-violet-700 border-violet-200', bar: 'bg-violet-400' },
  { chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-400' },
  { chip: 'bg-amber-50 text-amber-800 border-amber-200', bar: 'bg-amber-400' },
  { chip: 'bg-rose-50 text-rose-700 border-rose-200', bar: 'bg-rose-400' },
  { chip: 'bg-cyan-50 text-cyan-700 border-cyan-200', bar: 'bg-cyan-400' },
]

/** Colour of one speaker, by their position in `speakers`. */
export const speakerStyleOf = (speakers: TranscriptSpeaker[], speaker?: string | null) => {
  const index = speaker ? speakers.findIndex(s => s.speaker === speaker) : -1
  return SPEAKER_STYLES[(index >= 0 ? index : 0) % SPEAKER_STYLES.length]
}
