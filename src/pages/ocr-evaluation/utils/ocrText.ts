// Reading OCR text, page metadata and struck text out of OCR records.
import type { TranscriptStats, OcrQuestionMeta } from "../types"
import { OCR_QUESTION_META_KEYS, STRUCK_SPAN_RE } from "../constants"

/** A positive finite number from a loosely typed record field, else undefined. */
const positiveNumberOf = (value: unknown): number | undefined => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined
}

/** word_count / duration_sec from a stored transcription record. */
export const transcriptStatsOf = (record: unknown): TranscriptStats | undefined => {
  if (!record || typeof record !== 'object') return undefined
  const r = record as Record<string, unknown>
  const stats: TranscriptStats = {
    wordCount: positiveNumberOf(r.word_count ?? r.wordCount),
    durationSec: positiveNumberOf(r.duration_sec ?? r.durationSec),
  }
  return stats.wordCount || stats.durationSec ? stats : undefined
}

/**
 * Reads the OCR text one question holds for one image.
 *
 * The same image may be tagged to several questions, and each question keeps its
 * own (independently edited) text for it. Callers that rebuild the per-question
 * OCR map must therefore read the question's own entry rather than a map keyed by
 * image path alone, which would copy one question's text onto every other
 * question sharing that image. Returns null when the question has no entry for
 * the image, so the caller can fall back for images it has no text for yet.
 */
export const readQuestionOcrText = (
  byQuestion: Record<string, Record<string, any>> | null | undefined,
  questionKey: string,
  imagePath: string,
): string | null => {
  const perQuestion = byQuestion?.[questionKey]
  if (!perQuestion || typeof perQuestion !== 'object') return null
  if (!Object.prototype.hasOwnProperty.call(perQuestion, imagePath)) return null
  const value = (perQuestion as Record<string, any>)[imagePath]
  return (value !== null && typeof value === 'object')
    // transcription: image OCR's ExtractionResult shape. text: video's
    // VideoTranscriptionResult shape (added for Video upload mode).
    ? String((value as any).transcription ?? (value as any).text ?? '')
    : String(value ?? '')
}

/** One question's ocr_extracted_text entry without its metadata keys: only its pages. */
export const ocrQuestionPages = (perQuestion: unknown): Record<string, unknown> => {
  if (!perQuestion || typeof perQuestion !== 'object' || Array.isArray(perQuestion)) return {}
  const pages: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(perQuestion)) {
    if (!OCR_QUESTION_META_KEYS.includes(key)) pages[key] = value
  }
  return pages
}

/**
 * The words of a question's page text, sorted - compared to tell whether the
 * text was edited. Sorted because saving can rebuild a question's pages in the
 * indexing mapping's order, which need not be the OCR data's order.
 */
const ocrQuestionWords = (perQuestion: unknown): string =>
  Object.values(ocrQuestionPages(perQuestion))
    .map((value) => (value !== null && typeof value === 'object')
      ? String((value as { transcription?: unknown; text?: unknown }).transcription ?? (value as { text?: unknown }).text ?? '')
      : String(value ?? ''))
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ')

/** Collects each question's metadata keys (subparts, ...) from an ocr_extracted_text as loaded. */
export const ocrQuestionMetaOf = (ocrExtractedText: unknown): OcrQuestionMeta => {
  const out: OcrQuestionMeta = {}
  if (!ocrExtractedText || typeof ocrExtractedText !== 'object') return out
  for (const [questionKey, perQuestion] of Object.entries(ocrExtractedText)) {
    if (!perQuestion || typeof perQuestion !== 'object' || Array.isArray(perQuestion)) continue
    const keys: Record<string, unknown> = {}
    for (const key of OCR_QUESTION_META_KEYS) {
      if (Object.prototype.hasOwnProperty.call(perQuestion, key)) keys[key] = (perQuestion as Record<string, unknown>)[key]
    }
    if (Object.keys(keys).length > 0) out[questionKey] = { keys, words: ocrQuestionWords(perQuestion) }
  }
  return out
}

/**
 * Puts each question's metadata keys back into an ocr_extracted_text about to
 * be saved, so evaluation still gets the question's subparts. A question whose
 * text was edited goes without them: subparts are the OCR stage's split of the
 * text before the edit, and evaluation would mark that instead of the edit.
 * Without them evaluation marks the whole edited text (the backend's fallback).
 */
export const withOcrQuestionMeta = <T extends Record<string, unknown>>(ocrExtractedText: T, meta: OcrQuestionMeta | null | undefined): T => {
  if (!meta || !ocrExtractedText || typeof ocrExtractedText !== 'object') return ocrExtractedText
  const out: Record<string, unknown> = { ...ocrExtractedText }
  for (const [questionKey, { keys, words }] of Object.entries(meta)) {
    const perQuestion = out[questionKey]
    if (!perQuestion || typeof perQuestion !== 'object' || Array.isArray(perQuestion)) continue
    if (ocrQuestionWords(perQuestion) !== words) continue
    out[questionKey] = { ...perQuestion, ...keys }
  }
  return out as T
}

/**
 * A question->pages mapping reduced to a stable string, so two mappings can be
 * compared regardless of the order their keys or page lists happen to be in.
 */
export const normalizeQuestionPageMapping = (mapping: any): string => {
  const source = (mapping && typeof mapping === 'object') ? mapping : {}
  const normalized: Record<string, unknown> = {}
  Object.keys(source).sort().forEach(key => {
    const value = (source as Record<string, unknown>)[key]
    normalized[key] = Array.isArray(value) ? [...value].map(String).sort() : value
  })
  return JSON.stringify(normalized)
}

/**
 * OCR text without its crossed-out words. The OCR wraps anything the
 * candidate struck through in ~~double tildes~~; that is not part of the
 * answer, so the backend drops it before marking (evaluation_stage
 * question_evaluator.strip_struck_text) and the review hides it the same way -
 * also for evaluations saved before that change. Only lines that had a span
 * change: the gap it leaves is closed up and a space before punctuation
 * dropped; indentation and every other line stay as they were.
 */
export const stripStruckText = (text: string): string => {
  if (!text || !text.includes('~~')) return text
  return text.split('\n').map(line => {
    STRUCK_SPAN_RE.lastIndex = 0
    if (!STRUCK_SPAN_RE.test(line)) return line
    const indent = line.slice(0, line.length - line.replace(/^[ \t]+/, '').length)
    const content = line.slice(indent.length)
      .replace(STRUCK_SPAN_RE, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim()
      .replace(/ ([.,;:!?)\]}])/g, '$1')
    return content ? indent + content : ''
  }).join('\n')
}
