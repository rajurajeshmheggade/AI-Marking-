// Shared types for the OCR Evaluation page.
import type { EvaluationRecording, TranscribeUploadResponse } from "@/lib/transcribeUpload"

/**
 * Shape of POST ${VITE_ICMEPRODUCT_API_BASE}/transcribe-upload's `result` field - the same
 * {transcription, transcription_latex, interpretation, confidence.words}
 * rich-object shape every other OCR source (image/audio) already saves into
 * ocr_extracted_text, so this slots into that structure unchanged.
 */
export interface VideoTranscriptionResult {
  transcription: string
  transcription_latex: string
  interpretation: string
  confidence?: { words?: Array<{ text: string; confidence: number }> }
}

export type ListWorkspaceSharedRequest = {
  key: string
  startedAt: number
  promise: Promise<any[]>
}

export interface AnswerSheetPage {
  pageNumber: number
  imageUrl: string
  label?: string
  sourcePath?: string
  isLocal?: boolean
  reason?: string
}

export interface SegmentImage {
  id: number
  imageUrl: string
  label: string
  ocrText: string
  // Rich metadata - present when the API returned the object format
  // ({ transcription, transcription_latex, interpretation, ... }) rather than
  // a plain string. Populated for image, audio and video segments alike so
  // the OCR review pane can show the same three tabs for every answer type.
  ocrTranscriptionLatex?: string
  ocrInterpretation?: string
  /** Word-level confidence straight from the rich object's own
   *  `confidence.words` - this is how image/audio answers carry it (a flat
   *  list, no segment grouping). Video answers carry words nested inside
   *  `transcriptSegments` instead; see getSegmentConfidenceWords below for
   *  the helper that reads whichever of the two a segment actually has. */
  ocrConfidenceWords?: Array<{ text: string; confidence?: number }>
  /** Video answers only: the transcription service's own segment-by-segment
   *  breakdown, carried through so the review UI can show a timestamped
   *  transcript instead of just the flattened `ocrText`. */
  transcriptSegments?: Array<{
    text: string
    start: number
    end: number
    speaker?: string
    words?: Array<{ text: string; start: number; end: number; confidence?: number; speaker?: string }>
  }>
  /** A recording saved by transcribe-upload (the "Transcribe recording"
   *  panel): the full result, shown with the recorded-answer pane in the review. */
  recording?: TranscribeUploadResponse
  /** Recorded answers: the transcription's own word_count / duration_sec,
   *  shown on the "Normal transcription" tab when present. */
  transcriptStats?: TranscriptStats
}

/** Summary numbers a transcription record may carry; each optional. */
export interface TranscriptStats {
  wordCount?: number
  durationSec?: number
}

// Value is usually a string, but can also be a rich object: an image's
// ExtractionResult ({ transcription, ... }), a video's VideoTranscriptionResult
// ({ transcription, transcription_latex, interpretation, confidence }, or the
// older { text, segments } shape from records saved before that contract was
// corrected) / edited-segments shape. Kept loose rather than a union of every
// shape, matching how call sites already read it with `as any`.
export type OcrExtractedTextByQuestion = Record<string, Record<string, any>>

export type OcrSaveMeta = {
  candidateid?: number
  workspaceid?: number
  remainingcount?: number
  remainingCount?: number
  totalcandidatecount?: number
  totalCandidateCount?: number
  scriptpath?: string
  scriptPath?: string
}

export type QuestionPageMapping = {
  [key: string]: unknown
  "blank_pages"?: string[]
  "pages_to_review"?: string[]
  "noqMarker"?: string[]
  "auto_mapped_pages"?: number
  "total_pages"?: number
  "status"?: string
  "indexed_at"?: string
}

export interface SegmentationIndexingApiRecord {
  "registration_number": string
  "orgcode": string
  "custcode": string
  "subjectcode": string
  "workspace": number
  "question_page_mapping": QuestionPageMapping
  "unanswered_questions": string[]
  "questions_answered": number
  "pages_to_review_data"?: any[]
}

export interface EvaluationData {
  questionTitle: string
  maxScore: number
  extractedInfo: string
  /** Audio / video answers: the timed transcript saved with the evaluation
   *  (eval_data[q].recordings), shown sentence by sentence in the OCR Data card. */
  recordings?: EvaluationRecording[]
  keypoints: string[]
  evaluationScore: number
  missing: string[]
  rational: string
}

export type PhaseStatus = "yet-to-segmentation" | "yet-to-ocr" | "yet-to-evaluation" | "in-progress" | "completed" | "pending" | "approved"

export interface UploadedFolder {
  id: string
  name: string
  fileCount: number
  totalCandidateCount?: number
  size: number
  type: "folder" | "zip" | "pdf"
  uploadedAt: string
}

/** Per question: its metadata keys, and the words of the text they were made from. */
export type OcrQuestionMeta = Record<string, { keys: Record<string, unknown>; words: string }>

/** `edited`: typed in or changed in Quick Approve editing - scored 100%. */
export interface VideoTranscriptWord { text: string; start: number; end: number; confidence?: number; speaker?: string; edited?: boolean }

export interface VideoTranscriptSegment { text: string; start: number; end: number; speaker?: string; words?: VideoTranscriptWord[] }

export type OcrResultTabId = 'ocr' | 'latex' | 'interpret' | 'confidence'

/** Confidence bands for the Confidence score tab's word chips (by rounded %). */
export type ConfidenceTier = 'high' | 'medium' | 'low' | 'none'

/** A single recognized word plus the service's confidence in it (0-1). */
export interface ConfidenceWord {
  text: string
  confidence?: number
  /** Typed in or changed in Quick Approve editing (scored 100%). */
  edited?: boolean
}

/**
 * Quick Approve editing of one answer's OCR / transcript text, driven by the
 * review card (which owns the state and the save). Handed to OcrResultTabs or
 * VideoAnswerWithTranscript, which show Edit - then Save / Cancel and the
 * editor - in their own header, beside the text being edited.
 */
export interface TranscriptEditControl {
  isEditing: boolean
  value: string
  onChange: (value: string) => void
  onStart: () => void
  onSave: () => void
  onCancel: () => void
}

/**
 * The kind of answers a workspace holds: 0 PDF (page images), 1 audio, 2 video.
 * list-workspace returns it as mediaType (older builds: standardCount);
 * create-workspace still sends it as standardCount. Internally it is kept on
 * Workspace.standardCount and read and written only through the two helpers
 * below, so the numbers live in one place.
 */
export type WorkspaceKind = 'image' | 'audio' | 'video'

/**
 * save-candidate-info `fileType` (uspsavecandidateinfo par_filetype): what
 * this candidate uploaded - "0" PDF, "1" audio, "2" video, "3" images. Sent
 * as a string, as the API types it. The candidate table's File type column
 * reads the same codes back (candidateFileKindOf).
 */
export type CandidateFileTypeCode = '0' | '1' | '2' | '3'

export interface Workspace {
  id: string
  name: string
  createdAt: string
  fileCount: number
  totalSize: number
  candidateCount: number
  /** Media type: 0 = PDF, 1 = audio, 2 = video (list-workspace mediaType). See workspaceKindOf. */
  standardCount?: number
  totalTokenUsage?: number
  userCode?: string
  status: "active" | "completed" | "archived"
  uploadedFolders?: UploadedFolder[]
}

export interface CandidateData {
  id: string
  candidateName: string
  registrationName: string
  centreName: string
  centreAddress: string
  phase1: PhaseStatus
  phase2: PhaseStatus
  phase3: PhaseStatus
  // Raw backend flags/fields used for UI decisions
  rawSegmentationStatus?: number
  rawApprovedStatus?: number
  rawOcrStatus?: number
  rawMarkingStatus?: number
  isReview?: number
  noqMarker?: number
  multiqMarker?: number
  segmentData?: string
  ocrData?: string
  answerSheets?: AnswerSheetPage[]
  segmentImages?: SegmentImage[]
  evaluationData?: EvaluationData
  evaluationMarks?: number
  maxMarks?: number
  quickApprove?: boolean
  standardsMet?: { met: number; total: number }
  orgCode?: string
  subjectCode?: string
  category?: string
  userCode?: string
  /** Kind of files this candidate uploaded (candidate-process-data `fileType`,
   *  see API_Change_Requests.md #3). Shown in the "File type" column. */
  fileType?: string
  /** Number of files this candidate uploaded (candidate-process-data `fileCount`).
   *  Shown in the "Count" column. */
  fileCount?: number
  /** Average OCR word confidence, 0-100 (candidate-process-data
   *  `avgConfidenceScore`, see ocrConfidencePercentOf); null when there is none. */
  ocrConfidencePercent?: number | null
}

/**
 * Candidate table "File type" + "Count" columns, shown for every workspace kind
 * and workflow configuration. Values come from candidate-process-data
 * (`fileType` / `fileCount`); until the API sends them each cell shows "—".
 *
 * fileType is read leniently so binding the API needs no UI change: the planned
 * words ("image" | "audio" | "video"), "pdf", common extensions, and the same
 * 0/1/2 codes list-workspace uses for mediaType (0 PDF, 1 audio, 2 video).
 * Type 0 is PDF, so its planned word "image" also reads as PDF; only actual
 * image extensions (png/jpg/jpeg) read as Image.
 */
export type CandidateFileKind = 'pdf' | 'image' | 'audio' | 'video'

export interface WorkflowStageFlags {
  segmentation: boolean
  indexing: boolean
  ocr: boolean
  evaluation: boolean
}

/**
 * What the Create Workspace dialog will accept right now.
 *
 * `zipOnly` lists the extensions a ZIP archive may contain - the stricter rule
 * the configuration asks for, e.g. a Segmentation ZIP holding anything but PDFs
 * is rejected rather than silently filtered. Empty means ZIPs are not accepted.
 */
export interface UploadPolicy {
  /** 'text' means the stage takes typed OCR text instead of files. */
  mode: 'files' | 'text'
  /** Value for an <input type="file"> accept attribute. */
  accept: string
  /** Loose-file extensions allowed, without the dot. */
  allowedExts: string[]
  /** The only extension permitted inside a ZIP, or null when ZIPs are not accepted. */
  zipOnly: string[]
  allowFolder: boolean
  allowZip: boolean
  /** Shown under the dropzone; mirrors the wording already used on this page. */
  hint: string
  /** Used in rejection messages so they name what was expected. */
  expected: string
  /** Label for the single file-picker button. */
  buttonLabel: string
  /** The upload shapes listed under the dialog title. */
  allowedStructures: string[]
}
