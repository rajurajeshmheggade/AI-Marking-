import axios, { type AxiosProgressEvent } from 'axios'

/**
 * POST {API_BASE}/transcribe-upload - transcribes ONE audio/video answer for a
 * candidate's question and saves the result with the candidate's OCR data
 * (ocr_extracted_text[qid][savedKey]). The 200 body has the same shape for
 * both providers; the stored copy carries the same fields plus
 * transcription / transcription_latex / interpretation / confidence.
 */

export interface TranscriptWord {
  text: string
  /** Seconds. */
  start: number
  /** Seconds. */
  end: number
  /** 0..1, unrounded. */
  confidence: number
  /** "Speaker A", "Speaker B", ...; null when diarization is off. */
  speaker: string | null
  /** Typed in or changed in a Quick Approve edit (scored 100%, shown in green). */
  edited?: boolean
}

export interface TranscriptSegment {
  text: string
  start: number
  end: number
  confidence: number
  speaker: string | null
  words: TranscriptWord[]
}

export interface TranscribeUploadResponse {
  provider: string
  model: string
  /** Full transcript. */
  text: string
  /** Recording length. */
  duration_sec: number
  /** Processing time. */
  latency_sec: number
  /** AssemblyAI cost estimate. */
  estimated_cost_usd: number
  word_count: number
  /** Every word with its timing and confidence. */
  words: TranscriptWord[]
  /** Speaker turns in time order. */
  segments: TranscriptSegment[]
  /** The transcript sentence by sentence with start/end time (backend 2026-11-19+). */
  sentences: TranscriptSentence[]
  /** One summary per speaker ("Speaker A", "Speaker B", ...) in order of first
   *  speech; [] when speaker detection (diarization) was off. */
  speakers: TranscriptSpeaker[]
  warnings: string[]
}

/** Everything one speaker said, e.g. Speaker A = examiner, Speaker B = candidate. */
export interface TranscriptSpeaker {
  speaker: string
  /** Their turns joined in time order. */
  text: string
  word_count: number
  /** Number of turns they took. */
  segment_count: number
  /** Seconds: first time they speak. */
  start: number
  /** Seconds: last time they stop. */
  end: number
  /** Seconds spent speaking. */
  talk_time_sec: number
  /** Average word confidence, 0..1. */
  confidence: number
}

export interface TranscriptSentence {
  /** Seconds. */
  start: number
  /** Seconds. */
  end: number
  /** "0:02 - 0:07". */
  time: string
  text: string
  speaker: string | null
  word_count: number
  confidence: number
}

/** AssemblyAI is the only transcription provider (Whisper was removed 2026-11-20). */
export type TranscribeProvider = 'assemblyai'

export const TRANSCRIBE_PROVIDERS: { value: TranscribeProvider; label: string }[] = [
  { value: 'assemblyai', label: 'AssemblyAI (Universal-3.5 Pro, speakers)' },
]

export const TRANSCRIBE_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.webm']
export const TRANSCRIBE_VIDEO_EXTENSIONS = ['.mp4', '.mov', '.avi', '.mkv', '.m4v']
export const TRANSCRIBE_ACCEPTED_EXTENSIONS = [...TRANSCRIBE_AUDIO_EXTENSIONS, ...TRANSCRIBE_VIDEO_EXTENSIONS]
/** For the file input's `accept` attribute. */
export const TRANSCRIBE_ACCEPT_ATTR = TRANSCRIBE_ACCEPTED_EXTENSIONS.join(',')

/** Question numbers offered by the panel. */
export const TRANSCRIBE_QUESTION_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8]

/**
 * Transcription can run for several minutes on long videos, on top of the
 * upload itself - so well above the required 10 minutes.
 */
export const TRANSCRIBE_TIMEOUT_MS = 15 * 60 * 1000

export const fileExtensionOf = (name: string): string => {
  const match = /\.[^./\\]+$/.exec(String(name ?? '').toLowerCase())
  return match ? match[0] : ''
}

export const isAcceptedRecording = (file: File): boolean =>
  TRANSCRIBE_ACCEPTED_EXTENSIONS.includes(fileExtensionOf(file.name))

/**
 * Which player to use. .webm can hold either, so the browser's own MIME type
 * decides it; an audio-only file in a <video> element would still play, just
 * with an empty picture.
 */
export const recordingKindOf = (file: File): 'audio' | 'video' => {
  const ext = fileExtensionOf(file.name)
  if (TRANSCRIBE_VIDEO_EXTENSIONS.includes(ext)) return 'video'
  if (ext === '.webm') return file.type.startsWith('audio/') ? 'audio' : 'video'
  return 'audio'
}

/** Same rule for a stored recording, which is only known by its path/URL. */
export const recordingKindOfPath = (path: string): 'audio' | 'video' =>
  TRANSCRIBE_VIDEO_EXTENSIONS.includes(fileExtensionOf(String(path ?? '').split('?')[0])) ? 'video' : 'audio'

export interface TranscribeUploadParams {
  file: File
  provider: TranscribeProvider
  orgcode: string
  custcode: string
  usercode?: string
  registrationnumber: string
  workspaceid: number
  qid: number
  scriptpath?: string
  /** Label speaker turns (Speaker A, Speaker B, ...); default true. */
  diarization?: boolean
  /** Hint for the number of speakers. */
  speakers_expected?: number
  save_media: boolean
  run_evaluation: boolean
  subjectcode?: string
}

export interface TranscribeUploadOutcome {
  result: TranscribeUploadResponse
  /** Decoded `x-ocr-saved-as`: the key the transcript was saved under. */
  savedAs: string | null
  /** `x-ocr-save-status`: "S001" updated / "S002" inserted. */
  saveStatus: string | null
  /** `x-evaluation-queued` === "true". */
  evaluationQueued: boolean
}

/** Booleans go as "true"/"false" strings. */
export const buildTranscribeFormData = (p: TranscribeUploadParams): FormData => {
  const form = new FormData()
  form.append('file', p.file)
  form.append('provider', p.provider)
  form.append('orgcode', p.orgcode)
  form.append('custcode', p.custcode)
  form.append('usercode', p.usercode ?? '')
  form.append('registrationnumber', p.registrationnumber)
  form.append('workspaceid', String(p.workspaceid))
  form.append('qid', String(p.qid))
  form.append('scriptpath', p.scriptpath ?? '')
  form.append('diarization', p.diarization === false ? 'false' : 'true')
  if (p.speakers_expected != null && Number.isInteger(p.speakers_expected) && p.speakers_expected > 0) {
    form.append('speakers_expected', String(p.speakers_expected))
  }
  form.append('save_media', p.save_media ? 'true' : 'false')
  form.append('run_evaluation', p.run_evaluation ? 'true' : 'false')
  form.append('subjectcode', p.subjectcode ?? '')
  return form
}

const toNumber = (value: unknown, fallback = 0): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/** Untyped JSON from the API, read field by field. */
type Loose = Record<string, unknown>
const asLoose = (value: unknown): Loose => (value && typeof value === 'object' ? (value as Loose) : {})

const speakerOf = (value: unknown): string | null =>
  value != null && String(value).trim() !== '' ? String(value) : null

const normalizeWord = (raw: unknown): TranscriptWord => {
  const w = asLoose(raw)
  return {
    text: String(w.text ?? ''),
    start: toNumber(w.start),
    end: toNumber(w.end),
    // A word without a score is not flagged as doubtful.
    confidence: toNumber(w.confidence, 1),
    speaker: speakerOf(w.speaker),
    ...(w.edited === true ? { edited: true } : {}),
  }
}

/** Defensive copy of a response / stored object into the exact interface. */
export const normalizeTranscribeResult = (input: unknown): TranscribeUploadResponse => {
  const raw = asLoose(input)
  const words = Array.isArray(raw.words) ? raw.words.map(normalizeWord) : []
  const segments: TranscriptSegment[] = Array.isArray(raw.segments)
    ? raw.segments.map((item: unknown) => {
      const s = asLoose(item)
      return {
        text: String(s.text ?? ''),
        start: toNumber(s.start),
        end: toNumber(s.end),
        confidence: toNumber(s.confidence, 1),
        speaker: speakerOf(s.speaker),
        words: Array.isArray(s.words) ? s.words.map(normalizeWord) : [],
      }
    })
    : []
  const sentences: TranscriptSentence[] = Array.isArray(raw.sentences)
    ? raw.sentences.map((item: unknown) => {
      const s = asLoose(item)
      return {
        start: toNumber(s.start),
        end: toNumber(s.end),
        time: String(s.time ?? ''),
        text: String(s.text ?? ''),
        speaker: speakerOf(s.speaker),
        word_count: toNumber(s.word_count),
        confidence: toNumber(s.confidence, 1),
      }
    }).filter(s => s.text.trim() !== '')
    : []
  const speakers: TranscriptSpeaker[] = Array.isArray(raw.speakers)
    ? raw.speakers.map((item: unknown) => {
      const s = asLoose(item)
      return {
        speaker: String(s.speaker ?? '').trim(),
        text: String(s.text ?? ''),
        word_count: toNumber(s.word_count),
        segment_count: toNumber(s.segment_count),
        start: toNumber(s.start),
        end: toNumber(s.end),
        talk_time_sec: toNumber(s.talk_time_sec),
        confidence: toNumber(s.confidence, 1),
      }
    }).filter(s => s.speaker !== '')
    : []
  const text = String(raw.text ?? raw.transcription ?? '')
  return {
    provider: String(raw.provider ?? ''),
    model: String(raw.model ?? ''),
    text,
    duration_sec: toNumber(raw.duration_sec),
    latency_sec: toNumber(raw.latency_sec),
    estimated_cost_usd: toNumber(raw.estimated_cost_usd),
    word_count: toNumber(raw.word_count, words.length || (text.trim() ? text.trim().split(/\s+/).length : 0)),
    words,
    segments,
    sentences,
    speakers,
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map((w: unknown) => String(w ?? '')).filter(Boolean) : [],
  }
}

// Sentence rules - the same as the backend's split_sentences
// (ocr_stage/transcription.py): a word ending in . ! ? or an ellipsis ends a
// sentence (not initials / "e.g." / "U.S." / titles), so does a speaker
// change, and an unpunctuated run is cut every 50 words.
const SENTENCE_END_RE = /[.!?…]["'”’)\]]*$/
const SENTENCE_CLOSERS_RE = /["'”’)\]]+$/
const DOTTED_ABBREVIATION_RE = /^(?:[A-Za-z]\.)+$/
const TITLES = new Set(['mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'sr.', 'jr.', 'st.', 'vs.', 'no.', 'fig.'])
const MAX_SENTENCE_WORDS = 50

const endsSentence = (token: string): boolean => {
  const t = token.trim()
  if (!SENTENCE_END_RE.test(t)) return false
  const bare = t.replace(SENTENCE_CLOSERS_RE, '')
  return !(DOTTED_ABBREVIATION_RE.test(bare) || TITLES.has(bare.toLowerCase()))
}

/**
 * Sentences built from the timed words - for records saved before the
 * backend sent `sentences` (or by an older backend). [] without timings.
 */
export const sentencesFromWords = (words: TranscriptWord[]): TranscriptSentence[] => {
  const timed = words.filter(w => w.text.trim() !== '' && Number.isFinite(w.start) && w.end > 0)
  const sentences: TranscriptSentence[] = []
  let current: TranscriptWord[] = []
  timed.forEach((word, i) => {
    current.push(word)
    const next = timed[i + 1]
    if (!next || next.speaker !== word.speaker || endsSentence(word.text) || current.length >= MAX_SENTENCE_WORDS) {
      const start = current[0].start
      const end = current[current.length - 1].end
      sentences.push({
        start,
        end,
        time: `${formatClock(start)} - ${formatClock(end)}`,
        text: current.map(w => w.text.trim()).join(' '),
        speaker: current[0].speaker,
        word_count: current.length,
        confidence: current.reduce((sum, w) => sum + w.confidence, 0) / current.length,
      })
      current = []
    }
  })
  return sentences
}

/** One sentence of a recording in the evaluation JSON, with its words' confidence. */
export interface EvaluationRecordingSentence extends TranscriptSentence {
  words: Array<{ text: string; confidence: number }>
}

/**
 * eval_data[q].recordings[i] - the timed transcript of one audio / video
 * answer, saved with the evaluation (backend 2026-11-19+) so the evaluation
 * review can show it sentence by sentence with times and speakers.
 */
export interface EvaluationRecording {
  key: string
  file: string
  provider: string
  duration_sec: number
  speakers: TranscriptSpeaker[]
  sentences: EvaluationRecordingSentence[]
}

/** Defensive copy of eval_data[q].recordings; [] when absent or empty. */
export const normalizeEvaluationRecordings = (input: unknown): EvaluationRecording[] => {
  if (!Array.isArray(input)) return []
  return input
    .map((item: unknown) => {
      const r = asLoose(item)
      // Same normalising (and the same empty-text filter) as a full record.
      const base = normalizeTranscribeResult({ speakers: r.speakers, sentences: r.sentences })
      const rawSentences = (Array.isArray(r.sentences) ? r.sentences : [])
        .map(asLoose)
        .filter(s => String(s.text ?? '').trim() !== '')
      const key = String(r.key ?? '')
      return {
        key,
        file: String(r.file ?? '') || key.split(/[/\\]/).pop() || '',
        provider: String(r.provider ?? ''),
        duration_sec: toNumber(r.duration_sec),
        speakers: base.speakers,
        sentences: base.sentences.map((s, i) => ({
          ...s,
          words: (Array.isArray(rawSentences[i]?.words) ? (rawSentences[i].words as unknown[]) : []).map(w => {
            const word = asLoose(w)
            return { text: String(word.text ?? ''), confidence: toNumber(word.confidence, 1) }
          }),
        })),
      }
    })
    .filter(r => r.sentences.length > 0)
}

/**
 * The speakers of a recording: the backend's `speakers` list, or - for a
 * record that has speaker-labelled words but no list - one summary per
 * speaker built from those words. [] when no word has a speaker (speaker
 * detection was off).
 */
export const speakersOf = (result: TranscribeUploadResponse): TranscriptSpeaker[] => {
  if (result.speakers.length > 0) return result.speakers
  const bySpeaker = new Map<string, TranscriptWord[]>()
  result.words.forEach(w => {
    if (!w.speaker) return
    const list = bySpeaker.get(w.speaker) ?? []
    list.push(w)
    bySpeaker.set(w.speaker, list)
  })
  return Array.from(bySpeaker.entries())
    .map(([speaker, words]) => {
      // A turn = consecutive words of this speaker in the whole transcript.
      let turns = 0
      result.words.forEach((w, i) => {
        if (w.speaker === speaker && (i === 0 || result.words[i - 1].speaker !== speaker)) turns += 1
      })
      return {
        speaker,
        text: words.map(w => w.text.trim()).join(' '),
        word_count: words.length,
        segment_count: turns,
        start: Math.min(...words.map(w => w.start)),
        end: Math.max(...words.map(w => w.end)),
        talk_time_sec: words.reduce((sum, w) => sum + Math.max(0, w.end - w.start), 0),
        confidence: words.reduce((sum, w) => sum + w.confidence, 0) / words.length,
      }
    })
    .sort((a, b) => a.start - b.start)
}

/**
 * A recording's `transcription` is sentence-wise: "0:02 - 0:07 text" per
 * line ("0:02 - 0:07 Speaker A: text" with several speakers). This drops
 * those prefixes, giving the plain answer - e.g. for a passage view whose
 * word-confidence underlines must line up with the words.
 */
const SENTENCE_TIME_PREFIX_RE = /^[ \t]*\d+:\d{2}(?::\d{2})?[ \t]*-[ \t]*\d+:\d{2}(?::\d{2})?[ \t]+(?:Speaker [^:\n]{1,20}:[ \t]*)?/gm
export const stripSentenceTimes = (text: string): string => String(text ?? '').replace(SENTENCE_TIME_PREFIX_RE, '')

/** One line of a sentence-wise transcription, split at the end of its time prefix. */
export interface SentenceTimeLine {
  /** Everything before the spoken text, exactly as written ("0:02 - 0:07 ",
   *  or "0:02 - 0:07 Speaker A: ") - put back unchanged after an edit. */
  prefix: string
  start: string
  end: string
  speaker: string | null
  /** The spoken text after the prefix. */
  text: string
}

const SENTENCE_TIME_LINE_RE = /^([ \t]*(\d+:\d{2}(?::\d{2})?)[ \t]*-[ \t]*(\d+:\d{2}(?::\d{2})?)(?:[ \t]+|$)(?:(Speaker [^:\n]{1,20}):[ \t]*)?)(.*)$/

/**
 * Splits one line ("0:02 - 0:07 text", "0:02 - 0:07 Speaker A: text") into
 * its time prefix and its text, so an editor can lock the timestamp and let
 * only the words change. null for a line without a time prefix.
 */
export const splitSentenceTimeLine = (line: string): SentenceTimeLine | null => {
  const m = SENTENCE_TIME_LINE_RE.exec(String(line ?? ''))
  if (!m) return null
  return { prefix: m[1], start: m[2], end: m[3], speaker: m[4] ?? null, text: m[5] }
}

/**
 * The timed rows to show, one per sentence: the backend's `sentences`, or
 * sentences built from the timed words for older records; otherwise the
 * speaker turns (`segments`). Each row carries the words spoken in it.
 * [] when nothing is timed.
 */
export const timedRowsOf = (result: TranscribeUploadResponse): TranscriptSegment[] => {
  const sentences = result.sentences.length > 0 ? result.sentences : sentencesFromWords(result.words)
  if (sentences.length === 0) return result.segments
  return sentences.map(s => ({
    text: s.text,
    start: s.start,
    end: s.end,
    confidence: s.confidence,
    speaker: s.speaker,
    words: result.words.filter(w => w.start >= s.start && w.start <= s.end),
  }))
}

/**
 * True for a transcribe-upload result as stored in ocr_extracted_text - the
 * timed segments/words plus the provider metadata - as opposed to an image
 * extraction or an older transcript record without timings.
 */
export const isTranscribeUploadResult = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false
  const v = value as Loose
  const hasMeta = typeof v.provider === 'string' || typeof v.duration_sec === 'number'
  return hasMeta && (Array.isArray(v.segments) || Array.isArray(v.words))
}

const readHeader = (headers: unknown, name: string): string | null => {
  if (!headers || typeof headers !== 'object') return null
  const h = headers as Loose & { get?: (key: string) => unknown }
  const value = typeof h.get === 'function' ? h.get(name) : h[name]
  return value == null || value === '' ? null : String(value)
}

/**
 * Sends the recording and returns the transcript plus what the response
 * headers say about saving. Content-Type is left to the browser so the
 * multipart boundary is set correctly.
 *
 * Note: the browser only exposes the x-* headers if the API lists them in
 * Access-Control-Expose-Headers; otherwise they read as null here.
 */
export const transcribeUpload = async (
  endpoint: string,
  params: TranscribeUploadParams,
  onUploadProgress?: (event: AxiosProgressEvent) => void,
): Promise<TranscribeUploadOutcome> => {
  const res = await axios.post(endpoint, buildTranscribeFormData(params), {
    timeout: TRANSCRIBE_TIMEOUT_MS,
    onUploadProgress,
  })
  const rawSavedAs = readHeader(res.headers, 'x-ocr-saved-as')
  let savedAs: string | null = null
  if (rawSavedAs) {
    try { savedAs = decodeURIComponent(rawSavedAs) } catch { savedAs = rawSavedAs }
  }
  return {
    result: normalizeTranscribeResult(res.data),
    savedAs,
    saveStatus: readHeader(res.headers, 'x-ocr-save-status'),
    evaluationQueued: readHeader(res.headers, 'x-evaluation-queued') === 'true',
  }
}

/**
 * Message for a failed request. Handled errors carry
 * {"detail": {"status": "ERROR", "message": "..."}}; FastAPI's own 422 carries
 * detail as an array of {loc, msg}.
 */
export const getTranscribeErrorMessage = (error: unknown): string => {
  const err = error as {
    response?: { status?: number; data?: { detail?: unknown } }
    request?: unknown
    code?: string
    message?: string
  } | null
  const detail = err?.response?.data?.detail
  if (Array.isArray(detail)) {
    const joined = detail.map((d: unknown) => String(asLoose(d).msg ?? '').trim()).filter(Boolean).join('; ')
    if (joined) return joined
  } else if (detail && typeof detail === 'object') {
    const message = asLoose(detail).message
    if (typeof message === 'string' && message.trim()) return message
  } else if (typeof detail === 'string' && detail.trim()) {
    return detail
  }
  if (err?.code === 'ECONNABORTED') {
    return 'Transcription is taking longer than expected. Please check the candidate later or try a shorter recording.'
  }
  const status = Number(err?.response?.status)
  if (status === 400) return 'The recording or its settings were not accepted.'
  if (status === 422) return 'The recording could not be transcribed, or no speech was found.'
  if (status >= 500) return 'Unable to transcribe the uploaded file.'
  if (err?.request && !err?.response) return 'Could not reach the transcription service.'
  return err?.message || 'Unable to transcribe the uploaded file.'
}

/** 0:15, 12:03, 1:02:09. */
export const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export const formatConfidence = (confidence: number): string =>
  `${Math.round(Math.max(0, Math.min(1, toNumber(confidence, 1))) * 100)}%`
