// API bases, endpoint map and stand-alone API helpers for the OCR Evaluation page.
import axios from "axios"
import { isTranscribeUploadResult, normalizeTranscribeResult } from "@/lib/transcribeUpload"
import type { VideoTranscriptionResult } from "./types"

// Recursively remove null bytes from all string values to prevent WIN1252 encoding errors
export const sanitizePayload = (obj: any): any => {
  if (typeof obj === 'string') return obj.replace(/\x00/g, '')
  if (Array.isArray(obj)) return obj.map(sanitizePayload)
  if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, sanitizePayload(v)]))
  return obj
}

export const API_BASE = import.meta.env.VITE_ICMEPRODUCT_API_BASE || 'https://icmeprod.excelsoftcorp.com/icmeproduct'

export const API_BASE1 = import.meta.env.VITE_AIMARKING_API_BASE || 'https://icmeprod.excelsoftcorp.com/AIMarkingAPI/api'

export const API_ENDPOINTS = {
  subjectList: `${API_BASE1}/subject-list`,
  yearData: `${API_BASE1}/get-year-data`,
  cycleData: `${API_BASE1}/get-cycle-data`,
  subjectData: `${API_BASE1}/get-subject-data`,
  listWorkspace: `${API_BASE1}/list-workspace`,
  workspaces: `${API_BASE1}/create-workspace`,
  uploadPdfs: `${API_BASE}/upload-pdfs`,
  candidateProcessData: `${API_BASE1}/candidate-process-data`,
  questionList: `${API_BASE1}/question-data`,
  candidateInfo: `${API_BASE1}/get-candidate-info`,
  saveCandidateInfo: `${API_BASE1}/save-candidate-info`,
  getProcessData: `${API_BASE1}/get-process-data`,
  runEvaluation: `${API_BASE}/run-evaluation`,
  saveOcrData: `${API_BASE}/save-ocr-data`,
  uploadPngs: `${API_BASE}/upload-pngs`,
  uploadAudios: `${API_BASE}/upload-audios`,
  transcribeAudio: `${API_BASE}/transcribe-audio`,
  recalculateStandards: `${API_BASE}/recalculate-standards`,
  saveEvaluationData: `${API_BASE}/save-evaluation-data`,
  saveIndexingInfo: `${API_BASE}/save-indexing-info`,
  updateStatus: `${API_BASE}/update-status`,
  // optional endpoint to persist updated mappings; backend may implement this
  updateQuestionMapping: `${API_BASE}/update-question-mapping`,
  // delete candidate
  deleteCandidate: `${API_BASE1}/delete-candidate`,
  // delete workspace
  deleteWorkspace: `${API_BASE1}/delete-workspace`,
  // run OCR for a specific candidate
  runOcr: `${import.meta.env.VITE_ICMEPRODUCT_API_BASE || 'https://icmeprod.excelsoftcorp.com/icmeproduct'}/run-ocr`,
  ocrImage: `${import.meta.env.VITE_ICMEPRODUCT_API_BASE || 'https://icmeprod.excelsoftcorp.com/icmeproduct'}/ocr-image`,
  evaluateText: `${import.meta.env.VITE_ICMEPRODUCT_API_BASE || 'https://icmeprod.excelsoftcorp.com/icmeproduct'}/evaluate-text`,
  aiTranscription: `${import.meta.env.VITE_AIAPPS_API_BASE || 'https://ailevate-poc.excelsoftcorp.com/aiapps'}/AITranscription/extract`,
  // Video answers only: transcribeAudio (above) is the product's own
  // transcribe-audio and persists the transcript itself for audio, but for
  // video it leaves ocr_extracted_text empty server-side. Sent to the same
  // Python product API (API_BASE = VITE_ICMEPRODUCT_API_BASE) as upload-pngs -
  // POST ${API_BASE}/transcribe-upload - not a separate service (there is no
  // VITE_VIDEO_TRANSCRIBE_API_BASE).
  transcribeAudioDirect: `${API_BASE}/transcribe-upload`,
}

/**
 * Sends one recorded/uploaded video straight to transcribeAudioDirect
 * (POST ${API_BASE}/transcribe-upload) and returns its `result` field.
 *
 * Transcribed by AssemblyAI (the only provider); speaker detection is
 * requested explicitly (diarization=true).
 */
export const transcribeVideoFile = async (
  file: File,
  params: {
    orgcode: string
    custcode: string
    usercode?: string
    registrationnumber: string
    workspaceid: number | string
    qid: string | number
    scriptpath?: string
  }
): Promise<VideoTranscriptionResult> => {
  const form = new FormData()
  form.append('file', file)
  form.append('orgcode', params.orgcode)
  form.append('custcode', params.custcode)
  if (params.usercode) form.append('usercode', params.usercode)
  form.append('registrationnumber', params.registrationnumber)
  form.append('workspaceid', String(params.workspaceid))
  form.append('qid', String(params.qid))
  if (params.scriptpath) form.append('scriptpath', params.scriptpath)
  // Speaker detection (Speaker A / Speaker B). Sent explicitly: older
  // backends read a missing flag as false and returned no speakers.
  form.append('diarization', 'true')
  const res = await axios.post(API_ENDPOINTS.transcribeAudioDirect, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  // transcribe-upload now answers 200 with the transcript object itself
  // ({provider, text, segments, words, ...} - see TranscribeUploadResponse);
  // older deployments wrapped it as {status: 'SUCCESS', result: {...}}.
  // Accept both, so this video flow keeps working across the change.
  if (res && res.status >= 200 && res.status < 300 && res.data?.status !== 'SUCCESS' && isTranscribeUploadResult(res.data)) {
    const upload = normalizeTranscribeResult(res.data)
    // The response is the full record the backend saved: word timings,
    // `sentences` and a sentence-wise `transcription` ("0:02 - 0:07 ..."
    // per line). save-ocr-data REPLACES the stored record, so keep every
    // field - picking only text/confidence here threw the timings away.
    const record = res.data as Record<string, unknown>
    return {
      ...record,
      transcription: typeof record.transcription === 'string' && record.transcription.trim()
        ? record.transcription
        : upload.text,
      transcription_latex: typeof record.transcription_latex === 'string' ? record.transcription_latex : '',
      interpretation: typeof record.interpretation === 'string' ? record.interpretation : '',
      confidence: upload.words.length > 0 ? { words: upload.words.map(w => ({ text: w.text, confidence: w.confidence })) } : undefined,
    }
  }
  if (!res || res.status < 200 || res.status >= 300 || res.data?.status !== 'SUCCESS') {
    throw new Error(res?.data?.message || `Unable to transcribe ${file.name}.`)
  }
  const result = res.data?.result || {}
  return {
    transcription: String(result.transcription ?? ''),
    transcription_latex: String(result.transcription_latex ?? ''),
    interpretation: String(result.interpretation ?? ''),
    confidence: Array.isArray(result.confidence?.words) ? { words: result.confidence.words } : undefined,
  }
}
