/** API bases and fixed configuration values shared by the admin panel. */

import type { WorkflowCombination, WorkflowStageKey } from './types';

export const API_BASE = import.meta.env.VITE_ICMEPRODUCT_API_BASE || 'https://icmeprod.excelsoftcorp.com/icmeproduct';

export const API_BASE1 = import.meta.env.VITE_AIMARKING_API_BASE || 'https://icmeprod.excelsoftcorp.com/AIMarkingAPI/api';

export const REPO_BASE = import.meta.env.VITE_REPO_BASE || 'https://icmeprod.excelsoftcorp.com/ICME/icme_repo';

/** One folder upload sends at most this many marking schemes. */
export const MAX_BULK_SCHEME_FILES = 300;

/** Both threshold scores start here, and fall back to it when left blank. */
export const DEFAULT_THRESHOLD = '80';

/** Message shown when a date earlier than today is entered. */
export const PAST_DATE_MESSAGE = 'Select today or a future date. Past dates are not allowed.';

/** The four workflow stages, in pipeline order. */
export const INDIVIDUAL_STAGES = ['segmentation', 'indexing', 'ocr', 'evaluation'] as const;

/** The status labels shown in the Role Management table. */
export const USER_STATUS = {
  yetToBeActive: 'Yet to Be Active',
  active: 'Active',
  inactive: 'Inactive',
} as const;

/**
 * Every stage combination an organization may run, in pipeline order. The stage
 * checkboxes validate against this list and the "View combinations" dialog lists
 * it, so what is allowed and what is shown can never drift apart.
 */
export const WORKFLOW_COMBINATIONS: WorkflowCombination[] = [
  {
    label: 'Segmentation only',
    stages: { segmentation: true, indexing: false, ocr: false, evaluation: false },
    standalone: true,
  },
  {
    label: 'Segmentation + Indexing',
    stages: { segmentation: true, indexing: true, ocr: false, evaluation: false },
  },
  {
    label: 'Segmentation + Indexing + OCR',
    stages: { segmentation: true, indexing: true, ocr: true, evaluation: false },
  },
  {
    label: 'Segmentation + Indexing + OCR + Evaluation',
    stages: { segmentation: true, indexing: true, ocr: true, evaluation: true },
  },
  {
    label: 'Indexing only',
    stages: { segmentation: false, indexing: true, ocr: false, evaluation: false },
    standalone: true,
  },
  {
    label: 'Indexing + OCR',
    stages: { segmentation: false, indexing: true, ocr: true, evaluation: false },
  },
  {
    label: 'Indexing + OCR + Evaluation',
    stages: { segmentation: false, indexing: true, ocr: true, evaluation: true },
  },
  {
    label: 'OCR only',
    stages: { segmentation: false, indexing: false, ocr: true, evaluation: false },
    standalone: true,
    audio: true,
  },
  {
    label: 'OCR + Evaluation',
    stages: { segmentation: false, indexing: false, ocr: true, evaluation: true },
    audio: true,
  },
  {
    label: 'Evaluation only',
    stages: { segmentation: false, indexing: false, ocr: false, evaluation: true },
    standalone: true,
  },
];

export const WORKFLOW_STAGE_ORDER: WorkflowStageKey[] = ['segmentation', 'indexing', 'ocr', 'evaluation'];

export const WORKFLOW_STAGE_STYLE: Record<WorkflowStageKey, { label: string; chip: string }> = {
  segmentation: { label: 'Segmentation', chip: 'bg-orange-50 text-orange-700 border-orange-200' },
  indexing: { label: 'Indexing', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  ocr: { label: 'OCR', chip: 'bg-purple-50 text-purple-700 border-purple-200' },
  evaluation: { label: 'Evaluation', chip: 'bg-teal-50 text-teal-700 border-teal-200' },
};

export const CONFIG_PRIVILEGES = [
  { id: 'all', label: 'All (Full Access)' },
  { id: 'config:stages', label: 'Workflow Stages' },
  { id: 'config:answerScript', label: 'Answer Script Structure' },
  { id: 'config:standardsMet', label: 'Standards Met Count' },
  { id: 'config:passFail', label: 'Pass/Fail Mark Threshold' },
  { id: 'config:topN', label: 'Top N Questions' },
  { id: 'config:liveEval', label: 'Live-evaluation Agent' },
];
