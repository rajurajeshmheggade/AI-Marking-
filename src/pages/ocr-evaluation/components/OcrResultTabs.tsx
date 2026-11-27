import React, { useState } from "react"
import { FileText, Edit2, Download, ChevronDown, Code, Braces, Gauge } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { OcrResultTabId, ConfidenceWord, TranscriptEditControl } from "../types"
import { OCR_RESULT_TABS, CONFIDENCE_TIER_STYLES } from "../constants"
import { confidenceTierOf } from "../utils/confidence"
import { copyTextToClipboard, downloadTextAsFile, toExportBaseName } from "../utils/exportText"
import { WordConfidenceGrid } from "./WordConfidenceGrid"
import { TranscriptEditActions, TranscriptEditor } from "./TranscriptEditor"

/**
 * OCR transcription / Raw LaTeX / Interpretation tabs for the OCR review
 * pane, plus an overall confidence badge and an Export menu in the tab bar.
 * Used for every answer type - image, audio and video - so OCR review always
 * shows the same three tabs instead of a one-off layout per type. Raw LaTeX
 * and Interpretation show a "No data found" placeholder when the segment
 * carries nothing for that tab; the OCR transcription tab's content is
 * supplied by the caller since it differs by answer type (plain OCR text for
 * image/audio, the player + transcript pane for video) - low-confidence
 * words within it are underlined by the caller via renderTextWithConfidence,
 * not by this component.
 */
export const OcrResultTabs = ({
  ocrContent,
  ocrText,
  transcriptionLatex,
  interpretation,
  confidenceWords,
  exportLabel,
  edit,
  hideLatexAndInterpretTabs,
}: {
  ocrContent: React.ReactNode
  /** Plain OCR/transcript text - separate from ocrContent (a rendered node
   *  with inline confidence underlines) because Export needs the raw string. */
  ocrText?: string
  transcriptionLatex?: string
  interpretation?: string
  /** Used for the overall % badge and for the JSON export; per-word
   *  highlighting in ocrContent is done by the caller via renderTextWithConfidence. */
  confidenceWords?: ConfidenceWord[]
  /** Base name for downloaded files, e.g. the page/recording's file name. */
  exportLabel?: string
  /** Quick Approve on: an Edit button in this tab bar; while editing, the
   *  transcription becomes a text box with Save / Cancel here. */
  edit?: TranscriptEditControl
  /** Audio/video answers: Raw LaTeX and Interpretation are always empty for
   *  them (the transcription service has no notion of either), so those two
   *  tabs are hidden rather than shown empty. OCR transcription and
   *  Confidence score stay, since both carry real data for a recording. */
  hideLatexAndInterpretTabs?: boolean
}) => {
  const [tab, setTab] = useState<OcrResultTabId>('ocr')
  const isEditing = !!edit?.isEditing
  const hasEdit = !!edit
  const visibleTabs = hideLatexAndInterpretTabs
    ? OCR_RESULT_TABS.filter(t => t.id !== 'latex' && t.id !== 'interpret')
    : OCR_RESULT_TABS

  // Keeps the tab bar on one line by picking the roomiest layout that fits:
  // 0 = full labels, 1 = short labels, 2 = icons only for inactive tabs (label
  // on hover) and an icon-only Export. Each layout's width is measured while it
  // is showing; the bar steps down when it overflows and back up once the pane
  // is wide enough for the roomier layout again.
  const barRef = React.useRef<HTMLDivElement>(null)
  const barWidthByLevelRef = React.useRef<number[]>([])
  const [barLevel, setBarLevel] = useState<0 | 1 | 2>(0)
  React.useLayoutEffect(() => {
    const bar = barRef.current
    if (!bar || typeof ResizeObserver === 'undefined') return
    const check = () => {
      // Layout widths (offsetWidth / clientWidth), not getBoundingClientRect():
      // the dialog opens with a zoom-in transform, and a transformed size
      // would make a layout that doesn't fit look as if it did.
      const available = bar.clientWidth
      const items = Array.from(bar.children) as HTMLElement[]
      const gap = parseFloat(getComputedStyle(bar).columnGap) || 0
      const needed = items.reduce((sum, el) => sum + el.offsetWidth, 0) + gap * Math.max(0, items.length - 1)
      barWidthByLevelRef.current[barLevel] = needed
      if (needed > available + 1 && barLevel < 2) {
        setBarLevel((barLevel + 1) as 1 | 2)
        return
      }
      const roomier = barLevel > 0 ? barWidthByLevelRef.current[barLevel - 1] : undefined
      if (roomier && available >= roomier + 8) setBarLevel((barLevel - 1) as 0 | 1)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [barLevel, isEditing, hasEdit])
  const compactBar = barLevel === 2
  const placeholderClass = "text-xs text-slate-400 bg-slate-50 p-3 rounded-lg border border-dashed border-slate-200 min-h-[180px] sm:min-h-[210px] md:min-h-[240px] flex items-center justify-center text-center"

  const scored = (confidenceWords ?? []).filter(w => w.confidence != null)
  const overallPct = scored.length > 0
    ? Math.round((scored.reduce((sum, w) => sum + (w.confidence ?? 0), 0) / scored.length) * 100)
    : null

  const exportJson = () => JSON.stringify({
    transcription: ocrText ?? '',
    transcription_latex: transcriptionLatex ?? '',
    interpretation: interpretation ?? '',
    confidence: { overall: overallPct, words: confidenceWords ?? [] },
  }, null, 2)
  const baseName = toExportBaseName(exportLabel)

  const overallTier = confidenceTierOf(overallPct)

  return (
    <div className="flex flex-col min-h-0">
      {/* One line, always: the tabs as a segmented control on the left, Edit /
          Export / overall confidence on the right. When the pane is too narrow
          for every label (see the ResizeObserver above), inactive tabs show
          just their icon (label on hover) and Export loses its word. */}
      <div ref={barRef} className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-2 mb-3 border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {isEditing ? (
          // Editing the transcription: the bar says so and holds Save / Cancel -
          // the tabs, Export and the badge come back afterwards.
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-700 ring-1 ring-inset ring-teal-200">
            <Edit2 className="w-3.5 h-3.5" />
            Editing Transcription
          </span>
        ) : (
          <div role="tablist" aria-label="OCR result views" className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200/80">
            {visibleTabs.map((t) => {
              const Icon = t.icon
              const active = tab === t.id
              const showLabel = !compactBar || active
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={t.label}
                  title={showLabel ? undefined : t.label}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ${showLabel ? 'px-2.5' : 'px-2'} ${
                    active
                      ? 'bg-white text-teal-700 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-500 hover:bg-white/70 hover:text-slate-800'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-teal-600' : ''}`} />
                  {showLabel && (barLevel === 0 ? t.label : t.short)}
                </button>
              )
            })}
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {edit && <TranscriptEditActions edit={edit} />}
        {!isEditing && (
        <>
        {/* Export - copy or download this page's OCR text, LaTeX or full JSON. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Export"
              title={compactBar ? 'Export' : undefined}
              className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-800 transition-colors ${compactBar ? 'px-2' : 'px-2.5'}`}
            >
              <Download className="w-3.5 h-3.5" />
              {!compactBar && 'Export'}
              <ChevronDown className="w-3 h-3" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => copyTextToClipboard(ocrText ?? '', 'OCR text')}>
              <FileText className="w-3.5 h-3.5 mr-2" /> Copy OCR Text
            </DropdownMenuItem>
            {/* Same reasoning as the Raw LaTeX tab - always empty for audio/video. */}
            {!hideLatexAndInterpretTabs && (
            <DropdownMenuItem onClick={() => copyTextToClipboard(transcriptionLatex ?? '', 'LaTeX')}>
              <Braces className="w-3.5 h-3.5 mr-2" /> Copy LaTeX
            </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => copyTextToClipboard(exportJson(), 'JSON')}>
              <Code className="w-3.5 h-3.5 mr-2" /> Copy JSON
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => downloadTextAsFile(`${baseName}.txt`, ocrText ?? '', 'text/plain;charset=utf-8')}>
              <Download className="w-3.5 h-3.5 mr-2" /> Download .txt
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => downloadTextAsFile(`${baseName}.json`, exportJson(), 'application/json;charset=utf-8')}>
              <Download className="w-3.5 h-3.5 mr-2" /> Download .json
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Overall confidence at a glance; the Confidence score tab has the
            per-word breakdown. Always rendered with explicit text (a %, or "N/A") rather than
            being silently omitted - an empty slot otherwise looks like a
            broken/blank box instead of "no data for this page". */}
        <span
          data-overall-confidence={overallTier}
          title={overallPct !== null ? `Overall confidence: ${overallPct}%` : 'No word-level confidence data for this page'}
          className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold ${CONFIDENCE_TIER_STYLES[overallTier].chip} ${CONFIDENCE_TIER_STYLES[overallTier].pct}`}
        >
          <Gauge className="w-3.5 h-3.5" />
          {overallPct !== null ? `${overallPct}%` : 'N/A'}
        </span>
        </>
        )}
        </div>
      </div>
      {isEditing && edit && <TranscriptEditor edit={edit} />}
      {!isEditing && tab === 'ocr' && ocrContent}
      {!isEditing && tab === 'latex' && (
        transcriptionLatex ? (
          <pre className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap font-mono leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 min-h-[180px] sm:min-h-[210px] md:min-h-[240px] overflow-auto">
            {transcriptionLatex}
          </pre>
        ) : (
          <p className={placeholderClass}>No LaTeX available</p>
        )
      )}
      {!isEditing && tab === 'interpret' && (
        interpretation ? (
          <div className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 min-h-[180px] sm:min-h-[210px] md:min-h-[240px] overflow-auto">
            {interpretation}
          </div>
        ) : (
          <p className={placeholderClass}>No interpretation available</p>
        )
      )}
      {!isEditing && tab === 'confidence' && (
        <WordConfidenceGrid words={confidenceWords} emptyClassName={placeholderClass} />
      )}
    </div>
  )
}
