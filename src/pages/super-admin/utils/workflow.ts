import type { WorkflowCombination } from '../types';

/**
 * What a combination's Create Workspace dialog actually asks for, following
 * the same pipeline order `getUploadPolicy` and `questionFlowMode` check:
 * Segmentation always wins the dialog shape (PDF/ZIP of PDFs) even alongside
 * Indexing/OCR/Evaluation; Indexing on its own takes a ZIP of images; OCR
 * with neither of those takes images (plus Audio/Video when `audio` is set);
 * Evaluation on its own takes typed text with no file at all. Kept in sync
 * with docs/frontend/workflows/workflow-stage-combinations.md §3-4.
 */
export const getCombinationInputType = (combo: WorkflowCombination): string => {
  if (combo.stages.segmentation) return 'PDF';
  if (combo.stages.indexing) return 'Images';
  if (combo.stages.ocr) return combo.audio ? 'Images, Audio, Video' : 'Images';
  if (combo.stages.evaluation) return 'Text';
  return '\u2014';
};
