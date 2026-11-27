// Static configuration and lookup tables for the OCR Evaluation page.
import React from "react"
import { FileText, Image, HelpCircle, Play, Video, Code, Gauge } from "lucide-react"
import { AudiotrackOutlinedIcon } from "@/components/icons/AudiotrackOutlinedIcon"
import type { OcrResultTabId, ConfidenceTier, WorkspaceKind, CandidateFileKind } from "./types"

export const OCR_STANDARDS_EVALUATION_CRITERIA: Array<{ key: string; text: string }> = [
  {
    key: 'standard_1',
    text: 'Ensure each answer in your answer booklet is clearly labelled with the question number as it appears on the exam paper.'
  },
  {
    key: 'standard_2',
    text: 'Use bullet points when making lists in your answers and do not use additional numbers or letters.'
  },
  {
    key: 'standard_3',
    text: 'Start every question on a new page in your answer booklet.'
  },
  {
    key: 'standard_4',
    text: 'Rewriting the question as it appears on the exam paper in your answer booklet is not required.'
  }
]

/**
 * Keys the backend's OCR stage writes beside a question's page paths in
 * ocr_extracted_text[question]. They are not pages, and the backend skips the
 * same keys when it reads pages (evaluation_stage/api.py question_page_texts,
 * ocr_stage/standards.py). "subparts" is the question's text split per
 * sub-question ({ "4a": text, "4b": text }), which evaluation marks each
 * sub-question against - kept for evaluation, never shown as a page.
 */
export const OCR_QUESTION_META_KEYS = ['subparts', 'page_confidence', 'word_confidence']

/** One ~~struck~~ span of OCR text; never crosses a line break. */
export const STRUCK_SPAN_RE = /~~(?:(?!~~)[^\n])+?~~/g

/**
 * MP4 recording types to try, best first (H.264 + AAC, then other MP4 audio).
 * Video answers travel the MP4 path end to end (upload-audios ->
 * transcribe-audio, and the review only plays .mp4 as video), so a live
 * recording is captured straight to MP4 rather than WebM.
 */
export const MP4_RECORDING_MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
]

/** `short` is used when the pane is too narrow for every full label. */
export const OCR_RESULT_TABS: { id: OcrResultTabId; label: string; short: string; icon: typeof FileText }[] = [
  { id: 'ocr', label: 'OCR Transcription', short: 'Transcription', icon: FileText },
  { id: 'latex', label: 'Raw LaTeX', short: 'LaTeX', icon: Code },
  { id: 'interpret', label: 'Interpretation', short: 'Interpretation', icon: HelpCircle },
  { id: 'confidence', label: 'Confidence Score', short: 'Confidence', icon: Gauge },
]

export const CONFIDENCE_TIER_STYLES: Record<ConfidenceTier, { chip: string; pct: string; dot: string; label: string }> = {
  high: { chip: 'border-emerald-200 bg-emerald-50', pct: 'text-emerald-600', dot: 'bg-emerald-500', label: 'High · 90%+' },
  medium: { chip: 'border-orange-200 bg-orange-50/70', pct: 'text-orange-600', dot: 'bg-orange-400', label: 'Medium · 70–89%' },
  low: { chip: 'border-red-200 bg-red-50', pct: 'text-red-600', dot: 'bg-red-500', label: 'Low · below 70%' },
  none: { chip: 'border-slate-200 bg-slate-50', pct: 'text-slate-400', dot: 'bg-slate-300', label: 'No score' },
}

/** Speeds offered by the recorded-answer player's settings (gear) menu. */
export const MEDIA_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2]

/** Bar heights (% of the stage's waveform strip) for the audio answer's stage. */
export const AUDIO_WAVE_BARS = Array.from({ length: 56 }, (_, i) =>
  Math.round(22 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43)) * 78))

// CapturedClipPreview (Live Capture clip playback) removed along with the
// Live Capture feature - audio upload is file-or-mic only now.

// How many questions a review falls back to when the subject has no question
// bank: Standalone Mode has no subject at all, and question-data can come back
// empty for one. Config Settings' Max Questions overrides it where it is set.
export const PREDEFINED_QUESTION_COUNT = 10

// One question in the per-question popup accepts at most this many images.
export const QFLOW_MAX_IMAGES_PER_QUESTION = 5

// One question in the per-question popup accepts at most this many recordings.
export const QFLOW_MAX_AUDIO_PER_QUESTION = 3

/** The upload dialog's Category cards, one per workspace kind. */
export const UPLOAD_CATEGORIES: { mode: WorkspaceKind; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { mode: 'image', label: 'Image', hint: 'Scanned scripts', Icon: Image },
  { mode: 'audio', label: 'Audio', hint: 'Recordings', Icon: AudiotrackOutlinedIcon },
  { mode: 'video', label: 'Video', hint: 'Recorded answers', Icon: Play },
]

export const CANDIDATE_FILE_KIND_META: Record<CandidateFileKind, { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }> = {
  pdf: { label: 'PDF', className: 'bg-teal-50 text-teal-700 border-teal-200', Icon: FileText },
  image: { label: 'Image', className: 'bg-sky-50 text-sky-700 border-sky-200', Icon: Image },
  audio: { label: 'Audio', className: 'bg-indigo-50 text-indigo-700 border-indigo-200', Icon: AudiotrackOutlinedIcon },
  video: { label: 'Video', className: 'bg-rose-50 text-rose-700 border-rose-200', Icon: Video },
}
