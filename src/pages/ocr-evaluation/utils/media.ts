// Media recording / playback helpers (clocks, MIME types, timed transcripts).
import type { VideoTranscriptSegment, ConfidenceWord } from "../types"
import { MP4_RECORDING_MIME_TYPES } from "../constants"

/** mm:ss for the live recording timer. */
export const formatRecordingClock = (totalSeconds: number) => {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export const pickMp4RecordingMimeType = (): string | null => {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return null
  return MP4_RECORDING_MIME_TYPES.find(type => MediaRecorder.isTypeSupported(type)) ?? null
}

/** Zero-padded media position for the video pane: 00:42, 06:12, 1:02:09. */
export const formatMediaClock = (totalSeconds: number) => {
  const t = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * One timed transcript for a recorded answer: the timed segments when the
 * record has them, else the whole text as a single row from 0:00 (so a plain
 * transcript still shows, with its word confidences, instead of "No data
 * found").
 */
export const timedTranscriptOf = (
  transcriptSegments: VideoTranscriptSegment[] | undefined,
  text: string,
  words?: ConfidenceWord[],
): VideoTranscriptSegment[] => {
  if (Array.isArray(transcriptSegments) && transcriptSegments.length > 0) return transcriptSegments
  if (!String(text ?? '').trim()) return []
  return [{
    text,
    start: 0,
    end: Number.MAX_SAFE_INTEGER,
    words: words?.map(w => ({ text: w.text, confidence: w.confidence, edited: w.edited, start: 0, end: 0 })),
  }]
}
