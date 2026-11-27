import { TableCell } from "@/components/ui/table"
import { CANDIDATE_FILE_KIND_META } from "../constants"
import { candidateFileKindOf } from "../utils/candidates"

export const CandidateFileCells = ({ fileType, fileCount }: { fileType?: string; fileCount?: number }) => {
  const kind = candidateFileKindOf(fileType)
  const meta = kind ? CANDIDATE_FILE_KIND_META[kind] : null
  const rawType = String(fileType ?? '').trim()
  const hasCount = typeof fileCount === 'number' && Number.isFinite(fileCount)
  return (
    <>
      <TableCell className="py-3 sm:py-4 text-center">
        {meta ? (
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${meta.className}`}>
            <meta.Icon className="h-3.5 w-3.5" />
            {meta.label}
          </span>
        ) : rawType ? (
          // A value the API sent that isn't one of the known kinds: shown as-is.
          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap">
            {rawType.toUpperCase()}
          </span>
        ) : (
          <span className="text-xs sm:text-sm text-slate-400">—</span>
        )}
      </TableCell>
      <TableCell className="py-3 sm:py-4 text-center">
        {hasCount
          ? <span className="text-xs sm:text-sm font-semibold text-slate-700">{fileCount}</span>
          : <span className="text-xs sm:text-sm text-slate-400">—</span>}
      </TableCell>
    </>
  )
}
