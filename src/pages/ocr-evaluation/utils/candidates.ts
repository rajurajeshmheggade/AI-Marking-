// Candidate-table helpers (ownership, file kind, score chip colours).
import type { CandidateData, CandidateFileKind } from "../types"

export const isUserCodeMismatch = (apiUserCode?: string | null) => {
  if (!apiUserCode || apiUserCode.trim() === '') return true; // Require an explicit match to enable

  const possibleCodes = [
    sessionStorage.getItem('userCode'),
    sessionStorage.getItem('usercode'),
    sessionStorage.getItem('username'),
    sessionStorage.getItem('UserNameDetails'),
    sessionStorage.getItem('displayName')
  ];

  try {
    const raw = sessionStorage.getItem('userInfo')
    if (raw) {
      const info = JSON.parse(raw)
      if (info?.username) possibleCodes.push(info.username)
      if (info?.UserNameDetails) possibleCodes.push(info.UserNameDetails)
      if (info?.userName) possibleCodes.push(info.userName)
      if (info?.userCode) possibleCodes.push(info.userCode)
      if (info?.usercode) possibleCodes.push(info.usercode)
    }
  } catch (e) { }

  const normalizedApiUserCode = apiUserCode.trim().toLowerCase();

  // If apiUserCode matches ANY of our known user identifiers, it's NOT a mismatch
  const isMatch = possibleCodes.some(code => code && code.toString().trim().toLowerCase() === normalizedApiUserCode);

  return !isMatch;
}

export const candidateFileKindOf = (raw: unknown): CandidateFileKind | null => {
  const value = String(raw ?? '').trim().toLowerCase().replace(/^\./, '')
  if (!value) return null
  // Codes as saved by save-candidate-info (par_filetype): 0 PDF, 1 audio,
  // 2 video, 3 images. "image" was the API's planned word for type 0 (PDF).
  if (['0', 'pdf', 'image', 'images', 'img'].includes(value)) return 'pdf'
  if (['3', 'png', 'jpg', 'jpeg'].includes(value)) return 'image'
  if (value === '1' || ['audio', 'mp3', 'wav'].includes(value)) return 'audio'
  if (value === '2' || ['video', 'mp4'].includes(value)) return 'video'
  return null
}

/**
 * Colours the evaluation score chip.
 *
 * The pass mark comes solely from the configuration API - the subject override
 * when one exists, otherwise the global threshold; both are resolved by the
 * caller. localStorage and the old hardcoded 40 are deliberately not consulted,
 * so the colour always reflects the configured value and nothing else.
 *
 * With no configured threshold there is nothing to judge the score against, so
 * the chip stays neutral rather than guessing.
 */
export const getEvaluationScoreChipClasses = (marks: number, maxMarks?: number, apiThreshold?: number | null) => {
  if (typeof apiThreshold !== 'number' || isNaN(apiThreshold)) {
    return 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
  }

  const denomRaw = Number(maxMarks ?? 100)
  const denom = denomRaw > 0 ? denomRaw : 100
  const percent = (Number(marks) / denom) * 100

  // Green at or above the threshold, red below it.
  return percent >= apiThreshold
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
    : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
}

/**
 * Evaluation status 4 = stopped. The backend stops evaluation when the
 * candidate's OCR confidence is below ocrConfig.Thresholds.ocr, so the table
 * shows it as Stopped (with Rerun) only while the confidence really is below
 * the threshold. A status-4 candidate whose confidence meets the threshold
 * is not treated as stopped: it shows Yet to Evaluate with an Evaluate button
 * (the same run-evaluation call). With no threshold configured, or no score,
 * there is nothing to compare, so Stopped stays.
 */
export const isEvaluationStoppedShownFor = (candidate: CandidateData, ocrConfidenceThreshold: number | null) => {
  if (Number((candidate as { rawMarkingStatus?: unknown }).rawMarkingStatus) !== 4) return false
  if (ocrConfidenceThreshold === null || candidate.ocrConfidencePercent == null) return true
  return candidate.ocrConfidencePercent < ocrConfidenceThreshold
}

/** The evaluation status as the table shows (and filters) it - see isEvaluationStoppedShownFor. */
export const evaluationDisplayStatusFor = (candidate: CandidateData, ocrConfidenceThreshold: number | null): string =>
  isEvaluationStoppedShownFor(candidate, ocrConfidenceThreshold) ? 'stopped' : candidate.phase3

/** Tooltip for the Rerun / Evaluate button of a status-4 candidate. */
export const evaluationRunTitleFor = (candidate: CandidateData, ocrConfidenceThreshold: number | null) => {
  if (!isEvaluationStoppedShownFor(candidate, ocrConfidenceThreshold)) return 'Not evaluated yet. Click to run evaluation.'
  if (ocrConfidenceThreshold !== null && candidate.ocrConfidencePercent != null) {
    return `Evaluation stopped: OCR confidence ${candidate.ocrConfidencePercent}% is below the ${ocrConfidenceThreshold}% threshold. Check the OCR, then click to re-run evaluation.`
  }
  return 'Evaluation stopped. Click to re-run evaluation.'
}
