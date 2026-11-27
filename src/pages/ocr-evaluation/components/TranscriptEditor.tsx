import React from "react"
import { Button } from "@/components/ui/button"
import { Lock, Edit2, Save } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { splitSentenceTimeLine, stripSentenceTimes } from "@/lib/transcribeUpload"
import type { TranscriptEditControl } from "../types"

/** Edit, or Cancel + Save while editing - for a pane's header row. */
export const TranscriptEditActions = ({ edit }: { edit: TranscriptEditControl }) => (
  edit.isEditing ? (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={edit.onCancel}
        className="h-7 shrink-0 px-2.5 text-xs border-slate-300"
      >
        Cancel
      </Button>
      <Button
        size="sm"
        onClick={edit.onSave}
        // A timed transcript always keeps its "0:02 - 0:07" prefixes, so only
        // the words count towards "is there anything to save".
        disabled={!stripSentenceTimes(edit.value).trim()}
        className="h-7 shrink-0 px-2.5 text-xs bg-teal-600 hover:bg-teal-700 text-white disabled:bg-slate-300 disabled:cursor-not-allowed"
      >
        <Save className="w-3 h-3 mr-1" />
        Save
      </Button>
    </>
  ) : (
    <Button
      size="sm"
      variant="outline"
      onClick={edit.onStart}
      title="Edit the transcription"
      className="h-7 shrink-0 px-2.5 text-xs border-slate-300 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
    >
      <Edit2 className="w-3 h-3 mr-1" />
      Edit
    </Button>
  )
)

/** A one-row textarea that grows with its text (no inner scrollbar). */
const AutoGrowTextarea = ({ registerRef, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  registerRef?: (el: HTMLTextAreaElement | null) => void
}) => {
  const ref = React.useRef<HTMLTextAreaElement | null>(null)
  const fit = React.useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [])
  React.useLayoutEffect(fit, [fit, props.value])
  // Re-wrap when the pane changes width (window resize, sidebar, zoom).
  React.useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])
  return (
    <textarea
      rows={1}
      {...props}
      ref={el => { ref.current = el; registerRef?.(el) }}
    />
  )
}

/**
 * Editor for a recording's sentence-wise transcription ("0:02 - 0:07 text"
 * per line, "0:02 - 0:07 Speaker A: text" with several speakers). Each line's
 * time - and speaker - is a fixed label and only the words after it can be
 * changed, so an edit can never alter or drop a timestamp: every line is put
 * back with its prefix exactly as it was. Lines can't be added or removed
 * (Enter moves to the next line; pasted line breaks become spaces), which
 * keeps every sentence on its own time.
 */
const TimedTranscriptLineEditor = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => {
  const lines = value.split(/\r?\n/)
  // Which lines get a row is fixed when editing starts: blank untimed lines
  // stay hidden, and a row emptied while editing doesn't vanish under the caret.
  const [rowIndexes] = React.useState(() =>
    lines.flatMap((line, index) => (splitSentenceTimeLine(line) || line.trim() !== '' ? [index] : [])))
  const inputRefs = React.useRef<Array<HTMLTextAreaElement | null>>([])

  const updateLine = (index: number, text: string) => {
    const next = [...lines]
    const parsed = splitSentenceTimeLine(next[index] ?? '')
    const singleLine = text.replace(/\s*\r?\n\s*/g, ' ')
    next[index] = parsed ? parsed.prefix + singleLine : singleLine
    onChange(next.join('\n'))
  }

  return (
    <div
      role="group"
      aria-label="Edit transcription"
      className="min-h-[200px] sm:min-h-[240px] max-h-[420px] overflow-y-auto scrollbar-slim rounded-md border border-teal-300 bg-white divide-y divide-slate-100 focus-within:ring-2 focus-within:ring-teal-400/60"
    >
      {rowIndexes.map((lineIndex, rowPosition) => {
        const line = lines[lineIndex] ?? ''
        const parsed = splitSentenceTimeLine(line)
        return (
          <div key={lineIndex} className="flex items-start gap-3 px-3 py-2 transition-colors focus-within:bg-teal-50/60">
            {parsed ? (
              <span
                title="Timestamps can't be edited"
                className="mt-[3px] inline-flex min-w-[96px] shrink-0 select-none items-center justify-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-500 ring-1 ring-slate-200"
              >
                <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                {parsed.start} – {parsed.end}
              </span>
            ) : (
              <span className="min-w-[96px] shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              {parsed?.speaker && (
                <span className="mb-0.5 block select-none text-[11px] font-semibold text-slate-500">{parsed.speaker}</span>
              )}
              <AutoGrowTextarea
                autoFocus={rowPosition === 0}
                aria-label={parsed ? `Transcript ${parsed.start} to ${parsed.end}` : 'Transcript line'}
                value={parsed ? parsed.text : line}
                spellCheck
                registerRef={el => { inputRefs.current[rowPosition] = el }}
                onChange={e => updateLine(lineIndex, e.target.value)}
                onKeyDown={e => {
                  // No new lines: Enter moves on to the next sentence instead.
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  const nextInput = inputRefs.current[rowPosition + 1]
                  if (nextInput) {
                    nextInput.focus()
                    nextInput.setSelectionRange(0, 0)
                  }
                }}
                className="block w-full resize-none overflow-hidden bg-transparent text-sm leading-relaxed text-slate-800 outline-none placeholder:text-slate-400"
                placeholder="(no words)"
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The editor shown in place of the transcription while editing it. A
 * recording's timed transcript ("0:02 - 0:07 text" lines) gets the line editor
 * with the timestamps locked; anything else - image OCR text, untimed
 * transcripts - stays one free text box.
 */
export const TranscriptEditor = ({ edit, placeholder }: { edit: TranscriptEditControl; placeholder?: string }) => {
  // Decided once when editing starts, so typing a time into a plain box never
  // switches editors mid-edit.
  const [isTimedTranscript] = React.useState(() =>
    edit.value.split(/\r?\n/).some(line => splitSentenceTimeLine(line) !== null))
  return (
    <div className="space-y-2">
      {isTimedTranscript ? (
        <TimedTranscriptLineEditor value={edit.value} onChange={edit.onChange} />
      ) : (
        <Textarea
          autoFocus
          aria-label="Edit transcription"
          value={edit.value}
          onChange={(e) => edit.onChange(e.target.value)}
          className="min-h-[200px] sm:min-h-[240px] text-sm leading-relaxed bg-white border-teal-300 focus-visible:ring-teal-400 resize-y"
          placeholder={placeholder ?? 'Enter the transcription...'}
        />
      )}
      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
        <span className="mt-[7px] inline-block h-0.5 w-3 shrink-0 rounded bg-emerald-500" aria-hidden="true" />
        <span>
          Words you add or change are scored 100% and underlined in green; unchanged words keep their confidence.
          {isTimedTranscript && ' Timestamps are fixed; only the words can be changed.'}
        </span>
      </p>
    </div>
  )
}
