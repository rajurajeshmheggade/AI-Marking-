import React from "react"
import { CheckCircle, Clock, Loader2, StopCircle } from "lucide-react"

/**
 * Average OCR confidence beside the OCR status: green at or above the
 * configured threshold, red below it. Compared on the rounded value shown, so
 * the colour never contradicts it.
 */
export const OcrConfidenceBadge = ({ percent, threshold }: { percent: number; threshold: number }) => {
  const meets = percent >= threshold
  const tone = meets
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : 'bg-red-50 text-red-700 border-red-200'
  const description = `Average OCR confidence: ${percent}% (${meets ? 'meets' : 'below'} the ${threshold}% threshold)`
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] sm:text-xs font-semibold border ${tone}`}
      title={description}
      aria-label={description}
      data-ocr-confidence={meets ? 'meets' : 'below'}
    >
      {percent}%
    </span>
  )
}

export const StatusBadge = ({
  status,
  clickable = false,
  onClick,
  afterLabel
}: {
  status: string
  clickable?: boolean
  onClick?: () => void
  afterLabel?: React.ReactNode
}) => {
  const config = {
    "yet-to-segmentation": {
      icon: Clock,
      label: "Yet to Segment",
      className: "bg-slate-50 text-slate-600 border-slate-200"
    },
    "yet-to-ocr": {
      icon: Clock,
      label: "Yet to OCR",
      className: "bg-slate-50 text-slate-600 border-slate-200"
    },
    "yet-to-evaluation": {
      icon: Clock,
      label: "Yet to Evaluate",
      className: "bg-slate-50 text-slate-600 border-slate-200"
    },
    "in-progress": {
      icon: Loader2,
      label: "In Progress",
      className: "bg-blue-50 text-blue-700 border-blue-200",
      animate: true
    },
    pending: {
      icon: CheckCircle,
      label: "Approved",
      className: "bg-teal-50 text-teal-700 border-teal-200"
    },
    completed: {
      icon: CheckCircle,
      label: "Completed",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200"
    },
    approved: {
      icon: CheckCircle,
      label: "Approved",
      className: "bg-teal-50 text-teal-700 border-teal-200"
    },
    stopped: {
      icon: StopCircle,
      label: "Stopped",
      className: "bg-red-50 text-red-700 border-red-200"
    }
  }[status] || {
    icon: Clock,
    label: "Unknown",
    className: "bg-gray-50 text-gray-500 border-gray-200"
  }

  const Icon = config.icon
  // Only the running state carries an icon: a small spinner, so a stage that is
  // still working is obvious at a glance. The settled states stay text-only.
  const showSpinner = (config as { animate?: boolean }).animate === true

  const badge = (
    <button
      type="button"
      onClick={clickable ? onClick : undefined}
      disabled={!clickable}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${config.className} ${clickable ? 'cursor-pointer hover:ring-2 hover:ring-teal-300 transition-all' : 'cursor-not-allowed pointer-events-none'
        }`}
    >
      {showSpinner && <Icon className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />}
      <span>{config.label}</span>
      {afterLabel}
    </button>
  )

  if (clickable) return badge

  // A stage that has not finished has nothing to open. The cursor lives on this
  // wrapper because a disabled button swallows hover styling of its own, which is
  // the same reason the other blocked actions on this page are wrapped too.
  return (
    <span
      className="inline-flex cursor-not-allowed"
      title={`${config.label}: available once this stage is completed`}
    >
      {badge}
    </span>
  )
}
