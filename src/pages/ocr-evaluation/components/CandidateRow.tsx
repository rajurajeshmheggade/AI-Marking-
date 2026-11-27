import React from "react"
import { RotateCcw, Loader2, HelpCircle, Combine, Play } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { TableCell, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import type { CandidateData } from "../types"
import { getEvaluationScoreChipClasses } from "../utils/candidates"
import { CandidateFileCells } from "./CandidateFileCells"
import { OcrConfidenceBadge, StatusBadge } from "./StatusBadges"

/**
 * The four places the candidate table renders a row:
 * - `inFolders`: folders exist but no candidate carries a category (flat list).
 * - `folderChild`: a candidate inside an expanded folder group (indented).
 * - `unfiled`: a candidate with no folder, listed after the folder groups.
 * - `flat`: the plain list when the workspace has no folders.
 */
export type CandidateRowLayout = 'inFolders' | 'folderChild' | 'unfiled' | 'flat'

/** Row actions. Passed as one stable object so rows can stay memoised. */
export interface CandidateRowActions {
  selectCandidate: (id: string, checked: boolean) => void
  openCandidateDetails: (candidate: CandidateData) => unknown
  openPhase1Review: (candidate: CandidateData) => unknown
  openOcrReview: (candidate: CandidateData) => unknown
  openEvaluationReview: (candidate: CandidateData) => unknown
  runOcr: (candidate: CandidateData) => unknown
  restartEvaluation: (candidate: CandidateData) => unknown
  runEvaluation: (candidate: CandidateData) => unknown
  quickApproveChange: (candidateId: string, checked: boolean) => void
}

export interface CandidateRowProps {
  candidate: CandidateData
  layout: CandidateRowLayout
  isSelected: boolean
  isSelectable: boolean
  isCandidateInfoEnabled: boolean
  showCandidateFileColumns: boolean
  /** effectiveWorkflowStages.segmentation || effectiveWorkflowStages.indexing */
  showSegmentationColumn: boolean
  showOcrColumn: boolean
  showEvaluationColumn: boolean
  /** apiConfig.ocrConfig.StandardsMetCount is not switched off. */
  showStandardsMetCount: boolean
  hideQuickApproveColumn: boolean
  ocrConfidenceThreshold: number | null
  isOcrRunning: boolean
  isEvaluationRunning: boolean
  isRestarting: boolean
  isStalled: boolean
  /** The evaluation status as the table shows (and filters) it. */
  evaluationStatus: string
  isEvaluationStoppedShown: boolean
  evaluationRunTitle: string
  /** Pass mark for the score chip colours; only resolved when the chip is shown. */
  passMarkThreshold: number | undefined
  actions: CandidateRowActions
}

// Shown once OCR has finished, after the OCR status and the standards-met
// count (all four row layouts) - and only while get-config-info ocrConfig
// has a threshold: with "Depends on threshold scores" off in Config
// Settings, or no ocrConfig at all, there is nothing to measure it against.
const renderOcrConfidence = (candidate: CandidateData, ocrConfidenceThreshold: number | null) => {
  if (ocrConfidenceThreshold === null) return null
  if (!(['completed', 'approved', 'pending'] as string[]).includes(candidate.phase2)) return null
  if (Number(candidate.noqMarker ?? 0) === 1) return null
  if (candidate.ocrConfidencePercent == null) return null
  return <OcrConfidenceBadge percent={candidate.ocrConfidencePercent} threshold={ocrConfidenceThreshold} />
}

const renderQuickApproveToggle = (
  candidate: any,
  stages: { segmentationOrIndexing: boolean; ocr: boolean; evaluation: boolean },
  isRerunning: boolean,
  onQuickApproveChange: (candidateId: string, checked: boolean) => void,
) => {
  const isNoq = Number((candidate as any).noqMarker ?? 0) === 1;
  const isReview = Number((candidate as any).isReview ?? 0) === 1;
  const incompleteStatuses = ['yet-to-segmentation', 'yet-to-ocr', 'yet-to-evaluation', 'in-progress'];
  const hasIncomplete1 = stages.segmentationOrIndexing && incompleteStatuses.includes(candidate.phase1 as any);
  const hasIncomplete2 = stages.ocr && incompleteStatuses.includes(candidate.phase2 as any);
  const hasIncomplete3 = stages.evaluation && incompleteStatuses.includes(candidate.phase3 as any);
  const hasIncompletePhase = hasIncomplete1 || hasIncomplete2 || hasIncomplete3;
  // Indexing has finished but left pages without a question (Pages to Review /
  // No Question Marker - when no page is tagged to any question, every page is
  // there). Those pages are tagged by hand in the review, which needs Quick
  // Approve, and the later stages cannot finish until then (OCR has no question
  // pages to read), so their status must not lock the switch.
  const awaitingPageTagging = stages.segmentationOrIndexing
    && (candidate.phase1 === 'completed' || candidate.phase1 === 'pending')
    && (isNoq || isReview);
  const disableForIncomplete = hasIncompletePhase && !awaitingPageTagging;
  const finalDisabled = disableForIncomplete || isRerunning;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="inline-block">
            <Switch
              checked={candidate.quickApprove || false}
              onCheckedChange={(checked) => onQuickApproveChange(candidate.id, checked)}
              disabled={finalDisabled}
              className="data-[state=checked]:bg-teal-600 disabled:opacity-50 disabled:cursor-not-allowed"
            />
          </div>
        </TooltipTrigger>
        {disableForIncomplete && !isRerunning && (
          <TooltipContent side="bottom" className="text-xs py-1 px-2 bg-white border border-slate-200 rounded-md shadow-sm z-50">
            Not available until all stages are complete
          </TooltipContent>
        )}
        {isRerunning && (
          <TooltipContent side="bottom" className="text-xs py-1 px-2 bg-white border border-slate-200 rounded-md shadow-sm z-50">
            Not available while a re-run is in progress
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
};

/**
 * One candidate in the Evaluation Results table. Memoised: it re-renders only
 * when one of its own values changes, not on every render of the page (search
 * typing, filter changes, dialogs opening, the refresh countdown).
 */
const CandidateRowComponent = ({
  candidate,
  layout,
  isSelected,
  isSelectable,
  isCandidateInfoEnabled,
  showCandidateFileColumns,
  showSegmentationColumn,
  showOcrColumn,
  showEvaluationColumn,
  showStandardsMetCount,
  hideQuickApproveColumn,
  ocrConfidenceThreshold,
  isOcrRunning,
  isEvaluationRunning,
  isRestarting,
  isStalled,
  evaluationStatus,
  isEvaluationStoppedShown,
  evaluationRunTitle,
  passMarkThreshold,
  actions,
}: CandidateRowProps) => {
  const isFlat = layout === 'flat'
  return (
    <TableRow
      className={`border-b border-slate-100 last:border-b-0 ${isSelected ? 'bg-teal-50/50' : ''
        }`}
    >
      <TableCell className={layout === 'folderChild' ? "py-3 sm:py-4 pl-6" : "py-3 sm:py-4"}>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              {layout === 'unfiled' ? (
                <div className="inline-block">
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={(checked) => { if (!isSelectable) return; actions.selectCandidate(candidate.id, checked as boolean) }}
                    disabled={!isSelectable}
                    className="data-[state=checked]:bg-teal-600 data-[state=checked]:border-teal-600 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              ) : (
                <div className={`inline-block ${!isSelectable ? 'cursor-not-allowed' : ''}`}>
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={(checked) => { if (!isSelectable) return; actions.selectCandidate(candidate.id, checked as boolean) }}
                    disabled={!isSelectable}
                    className={`data-[state=checked]:bg-teal-600 data-[state=checked]:border-teal-600 ${!isSelectable ? 'opacity-50 pointer-events-none' : ''}`}
                  />
                </div>
              )}
            </TooltipTrigger>
            {!isSelectable && (
              <TooltipContent side="bottom" className="text-xs py-1 px-2 bg-white border border-slate-200 rounded-md shadow-sm z-50">
                This workspace belongs to another user
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>
      </TableCell>
      <TableCell className="py-3 sm:py-4 text-center">
        <button
          onClick={isCandidateInfoEnabled ? () => actions.openCandidateDetails(candidate) : undefined}
          disabled={!isCandidateInfoEnabled}
          className={`text-center text-xs sm:text-sm ${isCandidateInfoEnabled ? 'font-medium text-teal-700 hover:text-teal-800 hover:underline cursor-pointer' : 'font-medium text-slate-700 cursor-default'}`}
        >
          {candidate.candidateName}
        </button>
      </TableCell>
      {showCandidateFileColumns && <CandidateFileCells fileType={candidate.fileType} fileCount={candidate.fileCount} />}
      {showSegmentationColumn && (
        <TableCell className="py-3 sm:py-4 text-center">
          <div className="flex items-center justify-center gap-2">
            <StatusBadge
              status={candidate.phase1}
              clickable={candidate.phase1 === "completed" || candidate.phase1 === "pending" || candidate.phase1 === "approved"}
              afterLabel={(() => {
                const isRev = Number((candidate as any).isReview ?? 0) === 1;
                const isNoq = Number((candidate as any).noqMarker ?? 0) === 1;
                const isMultiq = Number((candidate as any).multiqMarker ?? 0) === 1;
                const isEligiblePhase = candidate.phase1 === 'completed' || candidate.phase1 === 'pending' || candidate.phase1 === 'approved';
                if (!isEligiblePhase || (!isRev && !isNoq && !isMultiq)) return undefined;
                return (
                  <div className="flex items-center gap-1 ml-1">
                    {isRev && <span className="inline-block w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[8px] border-t-red-500" title="Review Required" />}
                    {isNoq && <span title="No Question Marker" className="flex items-center"><HelpCircle className="w-3.5 h-3.5 text-orange-500 font-bold" /></span>}
                    {isMultiq && <span title="Multi Question Marker" className="flex items-center"><Combine className="w-3.5 h-3.5 text-indigo-500" /></span>}
                  </div>
                );
              })()}
              onClick={() => actions.openPhase1Review(candidate)}
            />
          </div>
        </TableCell>
      )}
      {showOcrColumn && (
        <TableCell className="py-3 sm:py-4 text-center">
          <div className="flex items-center justify-center gap-2">
            {Number((candidate as any).noqMarker ?? 0) === 1 ? (
              <StatusBadge
                status="stopped"
                clickable={false}
              />
            ) : (
              <StatusBadge
                status={candidate.phase2}
                clickable={candidate.phase2 === "completed" || candidate.phase2 === "pending" || candidate.phase2 === "approved"}
                onClick={() => actions.openOcrReview(candidate)}
              />
            )}
            {(['completed', 'approved', 'pending'] as string[]).includes(candidate.phase2) && candidate.standardsMet && showStandardsMetCount ? (() => {
              const met = Number(candidate.standardsMet?.met ?? 0)
              const rawTotal = Number(candidate.standardsMet?.total ?? 0)
              const total = rawTotal
              const text = `${met}/${total}`
              return (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] sm:text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {text}
                </span>
              )
            })() : null}
            {renderOcrConfidence(candidate, ocrConfidenceThreshold)}
            {(candidate as any).rawOcrStatus === 4 && Number((candidate as any).noqMarker ?? 0) !== 1 && (
              <button
                onClick={() => actions.runOcr(candidate)}
                disabled={isOcrRunning}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-600 border border-blue-300 hover:bg-blue-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="OCR stopped. Click to re-run OCR."
              >
                {isOcrRunning ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                {isOcrRunning ? 'Running...' : 'Re-run'}
              </button>
            )}
          </div>
        </TableCell>
      )}
      {showEvaluationColumn && (
        <TableCell className="py-3 sm:py-4 text-center">
          <div className={isFlat ? "flex items-center justify-center gap-2" : "flex items-center justify-center gap-2 flex-wrap"}>
            {Number((candidate as any).noqMarker ?? 0) === 1 ? (
              <StatusBadge
                status="stopped"
                clickable={false}
              />
            ) : (
              <StatusBadge
                status={evaluationStatus}
                clickable={candidate.phase3 === "completed" || candidate.phase3 === "pending" || candidate.phase3 === "approved"}
                onClick={() => actions.openEvaluationReview(candidate)}
              />
            )}
            {!isFlat && isStalled && candidate.phase3 === 'in-progress' && Number((candidate as any).noqMarker ?? 0) !== 1 && (
              <button
                onClick={() => actions.restartEvaluation(candidate)}
                disabled={isRestarting}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-orange-50 text-orange-700 border border-orange-300 hover:bg-orange-100 transition-colors disabled:opacity-50"
                title="Stalled for 30+ minutes. Click to restart."
              >
                {isRestarting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                {isRestarting ? 'Restarting...' : 'Stalled'}
              </button>
            )}
            {(candidate as any).rawMarkingStatus === 4 && Number((candidate as any).noqMarker ?? 0) !== 1 && (
              <button
                onClick={() => actions.runEvaluation(candidate)}
                disabled={isEvaluationRunning}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-600 border border-blue-300 hover:bg-blue-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title={evaluationRunTitle}
              >
                {isEvaluationRunning ? <Loader2 className="w-3 h-3 animate-spin" /> : isEvaluationStoppedShown ? <RotateCcw className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {isEvaluationRunning ? 'Running...' : isEvaluationStoppedShown ? 'Re-run' : 'Evaluate'}
              </button>
            )}
            {candidate.evaluationMarks !== undefined && Number((candidate as any).noqMarker ?? 0) !== 1 ? (
              isFlat ? (
                <div
                  // onClick={() => handleOpenEvaluationReview(candidate)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${getEvaluationScoreChipClasses(candidate.evaluationMarks, candidate.maxMarks, passMarkThreshold)}`}
                >
                  {candidate.evaluationMarks}/{candidate.maxMarks ?? 100}
                </div>
              ) : (
                <button
                  onClick={() => actions.openEvaluationReview(candidate)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${getEvaluationScoreChipClasses(candidate.evaluationMarks, candidate.maxMarks, passMarkThreshold)}`}
                >
                  {candidate.evaluationMarks}/{candidate.maxMarks || 100}
                </button>
              )
            ) : null}
          </div>
        </TableCell>
      )}
      {/* Paired with the Quick Approve header: both hide together so the
          column count stays aligned. */}
      {!hideQuickApproveColumn && (
        <TableCell className="py-3 sm:py-4 text-center">
        {renderQuickApproveToggle(
          candidate,
          { segmentationOrIndexing: showSegmentationColumn, ocr: showOcrColumn, evaluation: showEvaluationColumn },
          isOcrRunning || isEvaluationRunning,
          actions.quickApproveChange,
        )}
        </TableCell>
      )}
    </TableRow>
  )
}

export const CandidateRow = React.memo(CandidateRowComponent)
