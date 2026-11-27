import { useState, useEffect } from "react"
import { Trash2 } from "lucide-react"
import { AudiotrackOutlinedIcon } from "@/components/icons/AudiotrackOutlinedIcon"

/**
 * The recording attached to a question, played in place of the upload box.
 *
 * The object URL lives and dies with this component, so switching questions or
 * removing the file never leaks it.
 */
export const AttachedAudioPreview = ({ file, onRemove }: { file: File; onRemove: () => void }) => {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <AudiotrackOutlinedIcon className="w-5 h-5 text-indigo-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-800 truncate" title={file.name}>{file.name}</p>
            <p className="text-[11px] text-slate-500">{(file.size / 1024).toFixed(1)} KB</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          title="Remove this recording"
          aria-label={`Remove ${file.name}`}
          className="shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-red-200 bg-white text-xs font-medium text-red-600 hover:bg-red-50 hover:border-red-300 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Remove
        </button>
      </div>
      {url && (
        <audio
          src={url}
          controls
          controlsList="nodownload noplaybackrate"
          onContextMenu={(e) => e.preventDefault()}
          className="w-full"
        />
      )}
    </div>
  )
}
