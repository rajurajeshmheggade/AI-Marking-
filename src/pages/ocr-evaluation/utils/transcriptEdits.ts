// Rebuilding OCR / transcript records after a reviewer edits the text.
import { splitSentenceTimeLine } from "@/lib/transcribeUpload"
import type { VideoTranscriptWord, VideoTranscriptSegment, ConfidenceWord } from "../types"

/**
 * Lines up a sentence's edited words against the original words at the same
 * sentence position, by longest common subsequence on word text. A word that
 * survives unchanged keeps the confidence the transcription service gave it;
 * one that does not match anything there before - because it was typed in or
 * changed - is scored 100%. A deleted word is simply absent from the result,
 * which is what removes its confidence.
 */
const alignEditedWordsWithOriginal = <W extends { text: string }>(
  newWords: string[],
  originalWords: W[],
  /** Builds the entry for a new/changed word: confidence 1, edited: true. */
  makeEditedWord: (text: string) => W,
): W[] => {
  const n = newWords.length
  const m = originalWords.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = newWords[i] === originalWords[j].text
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const result: W[] = []
  let i = 0, j = 0
  while (i < n || j < m) {
    if (i < n && j < m && newWords[i] === originalWords[j].text && dp[i][j] === dp[i + 1][j + 1] + 1) {
      // Unchanged word: carry its original confidence (and any earlier
      // "edited" mark) forward.
      result.push({ ...originalWords[j], text: newWords[i] })
      i++; j++
    } else if (i < n && (j >= m || dp[i + 1][j] >= dp[i][j + 1])) {
      // New or edited word: no prior score to inherit, so it is scored 100%.
      result.push(makeEditedWord(newWords[i]))
      i++
    } else {
      // Original word has no counterpart in the edited text: dropped, taking
      // its confidence with it.
      j++
    }
  }
  return result
}

/**
 * Rebuilds a video answer's `segments`/`words` from the hand-edited whole-text
 * Textarea Quick Approve saves. The textarea has no timing of its own, so the
 * edited text is re-split into sentences and each one is realigned against the
 * original segment at the same position (see `alignEditedWordsWithOriginal`)
 * rather than discarding every word's confidence on every edit.
 */
export const rebuildVideoSegmentsFromEditedText = (
  editedText: string,
  originalSegments: VideoTranscriptSegment[] | undefined,
): VideoTranscriptSegment[] => {
  const sentences = editedText.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean)
  if (sentences.length === 0) return []

  const fallbackTime = originalSegments?.[originalSegments.length - 1]?.end ?? 0

  // Align the WHOLE edited text against every original word at once (not
  // sentence n against segment n), so adding, merging or splitting a sentence
  // does not shift every later sentence onto the wrong segment and mark all of
  // its words as edited. Each original word remembers its segment, which gives
  // the rebuilt sentence its time. A segment without word data is matched on
  // its text.
  type TaggedWord = VideoTranscriptWord & { segIdx: number }
  const segs = originalSegments ?? []
  const originalWords: TaggedWord[] = segs.flatMap((seg, segIdx) => (
    seg.words?.length
      ? seg.words.map(w => ({ ...w, segIdx }))
      : String(seg.text ?? '').split(/\s+/).filter(Boolean).map(text => ({ text, start: seg.start, end: seg.end, segIdx }))
  ))
  const sentenceTokens = sentences.map(s => s.split(/\s+/).filter(Boolean))
  const aligned = alignEditedWordsWithOriginal<TaggedWord>(
    sentenceTokens.flat(),
    originalWords,
    text => ({ text, start: 0, end: 0, confidence: 1, edited: true, segIdx: -1 }),
  )

  let cursor = 0
  let previousEnd = segs[0]?.start ?? 0
  return sentences.map((sentenceText, idx) => {
    const words = aligned.slice(cursor, cursor + sentenceTokens[idx].length)
    cursor += sentenceTokens[idx].length
    const matchedSegs = words.map(w => w.segIdx).filter(i => i >= 0)
    const first = matchedSegs.length ? segs[Math.min(...matchedSegs)] : undefined
    const last = matchedSegs.length ? segs[Math.max(...matchedSegs)] : undefined
    // A wholly new sentence follows the one before it.
    const start = first?.start ?? (segs.length ? previousEnd : fallbackTime)
    const end = last?.end ?? start
    previousEnd = end
    return {
      text: sentenceText,
      start,
      end,
      speaker: first?.speaker,
      words: words.map(({ segIdx: _segIdx, ...w }) => w),
    }
  })
}

/**
 * The record to store after a Quick Approve edit of an untimed answer (image
 * OCR, or audio/video without timed segments). Keeps every other field of
 * the original record, replaces the text, and rebuilds confidence.words
 * against the original words - unchanged ones keep their score, new/changed
 * ones are scored 100% with edited: true (underlined green in the review).
 * A plain-string original is matched word by word against its own text.
 */
export const buildEditedOcrRecord = (current: unknown, editedText: string): Record<string, any> => {
  const isObj = current !== null && typeof current === 'object' && !Array.isArray(current)
  const base: Record<string, any> = isObj ? { ...(current as Record<string, any>) } : {}
  const originalText = isObj ? String(base.transcription ?? base.text ?? '') : String(current ?? '')
  const originalWords: ConfidenceWord[] = Array.isArray(base.confidence?.words) && base.confidence.words.length
    ? (base.confidence.words as ConfidenceWord[]).map(w => ({ ...w, text: String(w?.text ?? '') }))
    : originalText.split(/\s+/).filter(Boolean).map(text => ({ text }))
  const words = alignEditedWordsWithOriginal(
    editedText.split(/\s+/).filter(Boolean),
    originalWords,
    text => ({ text, confidence: 1, edited: true }),
  )
  const confidence: Record<string, any> = { ...(base.confidence && typeof base.confidence === 'object' ? base.confidence : {}), words }
  // Keep an existing overall figure in step with the words, on its own scale.
  const scores = words.map(w => w.confidence).filter((c): c is number => typeof c === 'number')
  if (typeof confidence.overall === 'number' && scores.length) {
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length
    confidence.overall = confidence.overall > 1 ? Math.round(mean * 100) : Number(mean.toFixed(4))
  }
  return {
    ...base,
    transcription: editedText,
    ...('text' in base ? { text: editedText } : {}),
    confidence,
  }
}

/**
 * The record to store after a Quick Approve edit of a recording saved by
 * transcribe-upload, whose `transcription` is sentence-wise ("0:02 - 0:07
 * text" per line - the editor keeps those timestamps locked). The record is
 * kept whole (provider, duration, speakers, every timing) and only the words
 * change: each edited line replaces the text of its sentence, and that
 * sentence's words are realigned against its original words - unchanged ones
 * keep their score and timing, new/changed ones are scored 100% with
 * edited: true and timed inside the sentence. `text`, `words`, `segments`,
 * `confidence.words`, the speakers' text and the counts are rebuilt from that.
 *
 * null when this isn't such a record (no sentences) or the edited text has no
 * timed lines, so the caller falls back to the generic rebuild.
 */
export const buildEditedRecordingRecord = (current: unknown, editedText: string): Record<string, unknown> | null => {
  if (!current || typeof current !== 'object' || Array.isArray(current)) return null
  type Rec = Record<string, unknown>
  const base = current as Rec
  const sentences: Rec[] = Array.isArray(base.sentences) ? (base.sentences as Rec[]) : []
  if (sentences.length === 0) return null
  const timedLines = editedText.split(/\r?\n/)
    .map(line => splitSentenceTimeLine(line))
    .filter((line): line is NonNullable<typeof line> => line !== null)
  if (timedLines.length === 0) return null

  type RecWord = Rec & { text: string }
  const allWords: RecWord[] = Array.isArray(base.words)
    ? (base.words as Rec[]).map(w => ({ ...w, text: String(w?.text ?? '') }))
    : []
  // Each word belongs to the sentence whose time span holds its start; one
  // starting exactly where a sentence ends and the next begins goes to the
  // later sentence. -1 = outside every sentence.
  const ownerOf = allWords.map(w => {
    const ws = Number(w.start)
    let owner = -1
    sentences.forEach((sentence, k) => {
      const ss = Number(sentence.start) || 0
      if (ws >= ss && ws <= (Number(sentence.end) || 0) && (owner < 0 || ss >= (Number(sentences[owner].start) || 0))) owner = k
    })
    return owner
  })
  // The transcription is written from the sentences in order, so line k is
  // sentence k; if the counts ever differ, match on the time label instead.
  const lineOf = (sentence: Rec, k: number) => (
    timedLines.length === sentences.length
      ? timedLines[k]
      : timedLines.find(line => `${line.start} - ${line.end}` === String(sentence.time ?? '').trim()) ?? null
  )
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

  const rebuilt = sentences.map((sentence, k) => {
    const start = Number(sentence.start) || 0
    const original = allWords.filter((_, i) => ownerOf[i] === k)
    const line = lineOf(sentence, k)
    if (!line) return { sentence, words: original }

    const text = line.text.trim()
    const aligned = alignEditedWordsWithOriginal<RecWord>(
      text.split(/\s+/).filter(Boolean),
      original,
      t => ({ text: t, confidence: 1, edited: true, __new: true, ...(sentence.speaker ? { speaker: sentence.speaker } : {}) }),
    )
    // A new word has no timing of its own: it takes the start of the word
    // before it, which keeps it inside this sentence.
    let previousStart = start
    const words = aligned.map(w => {
      if (!w.__new) { previousStart = Number(w.start) || previousStart; return w }
      const { __new: _new, ...rest } = w
      return { ...rest, start: previousStart, end: previousStart }
    })
    const scores = words.map(w => Number(w.confidence)).filter(Number.isFinite)
    return {
      sentence: {
        ...sentence,
        text,
        word_count: words.length,
        ...(scores.length ? { confidence: Number(mean(scores).toFixed(4)) } : {}),
      },
      words,
    }
  })

  // Words outside every sentence stay as they were.
  const words = [...rebuilt.flatMap(r => r.words), ...allWords.filter((_, i) => ownerOf[i] === -1)]
    .sort((a, b) => (Number(a.start) || 0) - (Number(b.start) || 0))
  const wordsBetween = (from: number, to: number) => words.filter(w => Number(w.start) >= from && Number(w.start) <= to)

  const record: Rec = {
    ...base,
    transcription: editedText,
    text: rebuilt.map(r => String(r.sentence.text ?? '').trim()).filter(Boolean).join(' '),
    sentences: rebuilt.map(r => r.sentence),
    words,
    confidence: {
      ...(base.confidence && typeof base.confidence === 'object' ? base.confidence : {}),
      words: words.map(w => ({ text: w.text, confidence: w.confidence, ...(w.edited ? { edited: true } : {}) })),
    },
  }
  if ('word_count' in base) record.word_count = words.length
  if (Array.isArray(base.segments)) {
    record.segments = (base.segments as Rec[]).map(seg => {
      const segWords = wordsBetween(Number(seg.start) || 0, Number(seg.end) || 0)
      return { ...seg, text: segWords.map(w => w.text).join(' '), words: segWords }
    })
  }
  if (Array.isArray(base.speakers)) {
    record.speakers = (base.speakers as Rec[]).map(sp => {
      const spWords = words.filter(w => w.speaker === sp.speaker)
      if (spWords.length === 0) return sp
      const spScores = spWords.map(w => Number(w.confidence)).filter(Number.isFinite)
      return {
        ...sp,
        text: spWords.map(w => w.text).join(' '),
        word_count: spWords.length,
        ...(spScores.length ? { confidence: Number(mean(spScores).toFixed(4)) } : {}),
      }
    })
  }
  return record
}
