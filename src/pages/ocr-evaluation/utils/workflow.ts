// Workflow-stage and workspace-kind rules (upload policy, file-type codes).
import { TRANSCRIBE_AUDIO_EXTENSIONS, TRANSCRIBE_VIDEO_EXTENSIONS, fileExtensionOf } from "@/lib/transcribeUpload"
import type { WorkspaceKind, CandidateFileTypeCode, WorkflowStageFlags, UploadPolicy } from "../types"

/**
 * True when this workflow runs against the fixed 'generic' subject. Only
 * workflows without Evaluation do - Segmentation, Indexing and OCR have no
 * subject step. Evaluation marks against a subject, so where it runs the
 * selected subject is compulsory and its own code is sent, Standalone Mode or
 * not (Config Settings turns Standalone on for any single stage, Evaluation-only
 * included).
 *
 * Read from the cached configuration at call time - the Cycle page and this
 * page's own config fetch keep it current - so a request sent before this
 * page's config has answered still carries the right subject. With nothing
 * cached it falls back to the old rule, Standalone Mode meaning generic.
 */
export const isGenericSubjectWorkflow = (): boolean => {
  try {
    const stages = JSON.parse(localStorage.getItem('workflowStages') || 'null')
    if (stages && typeof stages === 'object') return !stages.evaluation
    return localStorage.getItem('standalone_mode') === '1'
  } catch {
    return false
  }
}

export const workspaceKindOf = (standardCount?: number | string | null): WorkspaceKind => {
  const value = Number(standardCount ?? 0)
  return value === 2 ? 'video' : value === 1 ? 'audio' : 'image'
}

export const standardCountForMode = (mode: WorkspaceKind) =>
  mode === 'video' ? 2 : mode === 'audio' ? 1 : 0

/** The code an upload mode implies, for when there are no file names to read. */
export const candidateFileTypeCodeForMode = (mode: WorkspaceKind): CandidateFileTypeCode =>
  mode === 'video' ? '2' : mode === 'audio' ? '1' : '3'

/**
 * The code for a candidate's uploaded files, read from their extensions. One
 * kind per upload in practice; a mixed set takes the first that applies -
 * video, audio, PDF, then images. No files -> `fallback`.
 */
export const candidateFileTypeCodeOf = (fileNames: string[], fallback: CandidateFileTypeCode): CandidateFileTypeCode => {
  const extensions = fileNames.map(fileExtensionOf).filter(Boolean)
  if (extensions.length === 0) return fallback
  if (extensions.some(ext => TRANSCRIBE_VIDEO_EXTENSIONS.includes(ext))) return '2'
  if (extensions.some(ext => TRANSCRIBE_AUDIO_EXTENSIONS.includes(ext))) return '1'
  if (extensions.includes('.pdf')) return '0'
  return '3'
}

/**
 * Resolves the active upload rules from the workflowStages configuration.
 *
 * Stages are checked in pipeline order - Segmentation, Indexing, OCR, then
 * Evaluation - so when several are enabled the earliest one owns the upload
 * step, matching the order the existing endpoints already run in.
 */
export const getUploadPolicy = (stages: WorkflowStageFlags): UploadPolicy => {
  if (stages.segmentation) {
    return {
      mode: 'files',
      accept: '.pdf,.zip',
      allowedExts: ['pdf'],
      zipOnly: ['pdf'],
      allowFolder: true,
      allowZip: true,
      hint: 'Supports PDF files, ZIP archives, or folders containing PDFs',
      expected: 'PDF files, a folder of PDFs, or a ZIP containing only PDFs',
      buttonLabel: 'Upload PDF / ZIP Files',
      allowedStructures: ['Single PDF', 'Folder containing PDFs', 'ZIP archive (folders → PDFs)'],
    }
  }

  if (stages.indexing) {
    return {
      mode: 'files',
      accept: '.zip',
      allowedExts: [],
      zipOnly: ['png', 'jpg' ],
      allowFolder: false,
      allowZip: true,
      hint: 'Supports a ZIP archive of folders containing only PNG and JPG images',
      expected: 'a ZIP containing only PNG or JPG images',
      buttonLabel: 'Upload ZIP File',
      allowedStructures: ['Single ZIP archive (folders → PNG or JPG images only)'],
    }
  }

  if (stages.ocr) {
    return {
      mode: 'files',
      accept: '.png,.jpg ',
      allowedExts: ['png', 'jpg'],
      zipOnly: [],
      allowFolder: false,
      allowZip: false,
      hint: 'Supports one or more PNG or JPG images',
      expected: 'PNG or JPG images',
      buttonLabel: 'Upload Images',
      allowedStructures: ['Images (PNG/JPG/JPEG)'],
    }
  }

  if (stages.evaluation) {
    return {
      mode: 'text',
      accept: '',
      allowedExts: [],
      zipOnly: [],
      allowFolder: false,
      allowZip: false,
      hint: 'Paste the extracted OCR text to be evaluated',
      expected: 'OCR text',
      buttonLabel: '',
      allowedStructures: [],
    }
  }

  // No stage configured yet - fall back to the page's historical behaviour.
  return {
    mode: 'files',
    accept: '.pdf,.zip',
    allowedExts: ['pdf'],
    zipOnly: ['pdf'],
    allowFolder: true,
    allowZip: true,
    hint: 'Supports PDF files, ZIP archives, or folders containing PDFs',
    expected: 'PDF files',
    buttonLabel: 'Upload PDF / ZIP Files',
    allowedStructures: ['Single PDF', 'Folder containing PDFs', 'ZIP archive (folders → PDFs)'],
  }
}

/**
 * Checks one loose file against the active policy. ZIPs are judged by their
 * contents elsewhere, so they only need to be permitted here.
 */
export const isFileAllowedByPolicy = (fileName: string, policy: UploadPolicy): boolean => {
  const parts = String(fileName || '').split('.')
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : ''
  if (ext === 'zip') return policy.allowZip
  return policy.allowedExts.includes(ext)
}
