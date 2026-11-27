// OCR confidence parsing and tiering.
import type { ConfidenceTier, ConfidenceWord } from "../types"

export const confidenceTierOf = (pct: number | null): ConfidenceTier =>
  pct === null ? 'none' : pct >= 90 ? 'high' : pct >= 70 ? 'medium' : 'low'

/**
 * Word confidence for a segment, whichever shape it actually arrived in:
 * image/audio answers carry a flat `confidence.words` list (ocrConfidenceWords),
 * video answers carry words nested inside each transcript segment instead.
 * Checked in that order since a segment should only ever populate one of them.
 */
export const getSegmentConfidenceWords = (segment: { ocrConfidenceWords?: ConfidenceWord[]; transcriptSegments?: Array<{ words?: ConfidenceWord[] }> }): ConfidenceWord[] | undefined =>
  segment.ocrConfidenceWords ?? segment.transcriptSegments?.flatMap(s => s.words ?? [])

/** A number in 0-100, read as 0-1 when it is at most 1 and has no "%" sign. */
const toPercent = (raw: unknown): number | null => {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null
  const text = String(raw).trim()
  const hasPercentSign = text.endsWith('%')
  const value = Number(hasPercentSign ? text.slice(0, -1).trim() : text)
  if (text === '' || !Number.isFinite(value) || value <= 0) return null
  const percent = !hasPercentSign && value <= 1 ? value * 100 : value
  return percent > 100 ? null : percent
}

/**
 * A candidate's average OCR word confidence as a percentage (one decimal), or
 * null when there is none. candidate-process-data's avgConfidenceScore is the
 * backend's summary.avgConfidenceScore: 0-1 (e.g. 0.9122), "N/A" when no word
 * was scored. 0 is also "none": OCR data saved before the backend started
 * computing the average comes back as 0, while a real average of 0 would need
 * every single word scored 0.
 */
export const ocrConfidencePercentOf = (raw: unknown): number | null => {
  const percent = toPercent(raw)
  return percent === null ? null : Math.round(percent * 10) / 10
}

/**
 * The OCR confidence cutoff (percentage) from get-config-info ocrConfig, or
 * null when none applies. Config Settings asks for it ("OCR threshold", 1-100)
 * only while "Depends on threshold scores" (ThresholdDependent) is on; with
 * that off, the saved Thresholds.ocr is just the default nobody chose.
 */
export const ocrConfidenceThresholdOf = (ocrConfig: unknown): number | null => {
  if (!ocrConfig || typeof ocrConfig !== 'object') return null
  const { ThresholdDependent, Thresholds } = ocrConfig as { ThresholdDependent?: unknown; Thresholds?: { ocr?: unknown } }
  const dependent = ThresholdDependent === true || ThresholdDependent === 1 || ['true', '1'].includes(String(ThresholdDependent).trim().toLowerCase())
  if (!dependent) return null
  return toPercent(Thresholds?.ocr)
}
