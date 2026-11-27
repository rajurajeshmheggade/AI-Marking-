import * as React from "react"
import { AudioLines, FileAudio, FileVideo, Loader2, Mic, UploadCloud, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import {
  TRANSCRIBE_ACCEPT_ATTR,
  TRANSCRIBE_ACCEPTED_EXTENSIONS,
  TRANSCRIBE_PROVIDERS,
  TRANSCRIBE_QUESTION_NUMBERS,
  formatClock,
  getTranscribeErrorMessage,
  isAcceptedRecording,
  recordingKindOf,
  transcribeUpload,
  type TranscribeProvider,
  type TranscribeUploadOutcome,
} from "@/lib/transcribeUpload"
import { TranscriptResultView } from "./TranscriptResultView"

/**
 * "Transcribe Recording": uploads ONE audio/video answer for a candidate's
 * question to POST {API_BASE}/transcribe-upload and shows the transcript.
 * The candidate/workspace context comes from the page; the user picks the
 * file, question and provider options.
 */
export interface TranscribeRecordingPanelProps {
  /** Full URL of the transcribe-upload endpoint. */
  endpoint: string
  orgcode: string
  custcode: string
  usercode?: string
  registrationnumber: string
  workspaceid: number | string | null | undefined
  /** Preselected question (1-8); falls back to 1. */
  defaultQid?: number
  /** Candidate's script path - required when "store the recording" is on. */
  scriptpath?: string
  /** Required when "start marking" is on. */
  subjectcode?: string
  /** Called after a successful transcription. */
  onTranscribed?: (outcome: TranscribeUploadOutcome & { qid: number }) => void
  className?: string
}

type Phase = "idle" | "uploading" | "transcribing"
type FieldErrors = Partial<Record<"file" | "qid" | "workspaceid" | "speakers" | "scriptpath" | "subjectcode" | "context", string>>

const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024 * 1024 ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : bytes >= 1024 * 1024 ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`

const ToggleRow = ({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
  children,
}: {
  id: string
  label: string
  hint?: React.ReactNode
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
  children?: React.ReactNode
}) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="cursor-pointer text-sm font-medium text-slate-700">{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="data-[state=checked]:bg-teal-600" />
    </div>
    {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    {children}
  </div>
)

const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="mt-1 text-xs font-medium text-red-600">{message}</p> : null

export function TranscribeRecordingPanel({
  endpoint,
  orgcode,
  custcode,
  usercode,
  registrationnumber,
  workspaceid,
  defaultQid,
  scriptpath,
  subjectcode,
  onTranscribed,
  className,
}: TranscribeRecordingPanelProps) {
  const initialQid = defaultQid && TRANSCRIBE_QUESTION_NUMBERS.includes(defaultQid) ? defaultQid : 1

  const [file, setFile] = React.useState<File | null>(null)
  const [mediaUrl, setMediaUrl] = React.useState<string | null>(null)
  const [isDragging, setIsDragging] = React.useState(false)
  // AssemblyAI is the only transcription provider (Whisper was removed).
  const provider: TranscribeProvider = TRANSCRIBE_PROVIDERS[0].value
  const [qid, setQid] = React.useState<number>(initialQid)
  const [diarization, setDiarization] = React.useState(true)
  const [speakersExpected, setSpeakersExpected] = React.useState("")
  const [saveMedia, setSaveMedia] = React.useState(false)
  const [runEvaluation, setRunEvaluation] = React.useState(false)
  const [errors, setErrors] = React.useState<FieldErrors>({})

  const [phase, setPhase] = React.useState<Phase>("idle")
  const [uploadPct, setUploadPct] = React.useState(0)
  const [elapsed, setElapsed] = React.useState(0)
  const [outcome, setOutcome] = React.useState<(TranscribeUploadOutcome & { qid: number }) | null>(null)
  const runningRef = React.useRef(false)
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const isRunning = phase !== "idle"
  const scriptPathValue = String(scriptpath ?? "").trim()
  const subjectCodeValue = String(subjectcode ?? "").trim()
  const mediaKind = file ? recordingKindOf(file) : "audio"

  // Player source for the chosen file; revoked when the file changes or the
  // panel unmounts.
  React.useEffect(() => {
    if (!file) { setMediaUrl(null); return }
    const url = URL.createObjectURL(file)
    setMediaUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  // Elapsed time while the server transcribes.
  React.useEffect(() => {
    if (phase !== "transcribing") return
    setElapsed(0)
    const started = Date.now()
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(id)
  }, [phase])

  const pickFile = (picked: File | null | undefined) => {
    if (!picked || isRunning) return
    if (!isAcceptedRecording(picked)) {
      const message = `Unsupported file type. Supported formats: ${TRANSCRIBE_ACCEPTED_EXTENSIONS.join(", ")}.`
      setErrors(prev => ({ ...prev, file: message }))
      toast.error(message)
      return
    }
    setErrors(prev => ({ ...prev, file: undefined }))
    setOutcome(null)
    setFile(picked)
  }

  const validate = (): FieldErrors => {
    const next: FieldErrors = {}
    if (!file) next.file = "Select an audio or video file."
    else if (!isAcceptedRecording(file)) next.file = `Unsupported file type. Supported formats: ${TRANSCRIBE_ACCEPTED_EXTENSIONS.join(", ")}.`
    if (!Number.isInteger(qid) || qid < 1) next.qid = "Select a question number."
    const ws = Number(workspaceid)
    if (workspaceid === null || workspaceid === undefined || String(workspaceid).trim() === "" || !Number.isInteger(ws) || ws < 0) {
      next.workspaceid = "This candidate has no valid workspace ID."
    }
    if (!String(orgcode ?? "").trim() || !String(custcode ?? "").trim() || !String(registrationnumber ?? "").trim()) {
      next.context = "Organization, customer, or candidate details are missing. Reopen the candidate and try again."
    }
    if (provider === "assemblyai" && diarization && speakersExpected.trim() !== "") {
      const n = Number(speakersExpected)
      if (!Number.isInteger(n) || n < 1) next.speakers = "Enter a whole number of speakers (1 or more), or leave the field blank."
    }
    if (saveMedia && !scriptPathValue) next.scriptpath = "No script path is available for this candidate, so the recording cannot be stored with the script."
    if (runEvaluation && !subjectCodeValue) next.subjectcode = "No subject code is available, so marking cannot be started."
    return next
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (runningRef.current) return
    const found = validate()
    setErrors(found)
    const first = Object.values(found).find(Boolean)
    if (first || !file) {
      toast.error(first || "Select an audio or video file.")
      return
    }

    runningRef.current = true
    setOutcome(null)
    setUploadPct(0)
    setPhase("uploading")
    try {
      const result = await transcribeUpload(
        endpoint,
        {
          file,
          provider,
          orgcode: String(orgcode).trim(),
          custcode: String(custcode).trim(),
          usercode: String(usercode ?? "").trim(),
          registrationnumber: String(registrationnumber).trim(),
          workspaceid: Number(workspaceid),
          qid,
          scriptpath: scriptPathValue,
          diarization,
          speakers_expected: provider === "assemblyai" && diarization && speakersExpected.trim() !== "" ? Number(speakersExpected) : undefined,
          save_media: saveMedia,
          run_evaluation: runEvaluation,
          subjectcode: subjectCodeValue,
        },
        event => {
          const fraction = typeof event.progress === "number" ? event.progress : event.total ? event.loaded / event.total : 0
          const pct = Math.min(100, Math.round(fraction * 100))
          setUploadPct(pct)
          // Once the bytes are sent the wait is the server transcribing.
          if (pct >= 100) setPhase("transcribing")
        },
      )
      const done = { ...result, qid }
      setOutcome(done)
      toast.success("Transcribed and saved")
      onTranscribed?.(done)
    } catch (err) {
      toast.error(getTranscribeErrorMessage(err))
    } finally {
      runningRef.current = false
      setPhase("idle")
    }
  }

  return (
    <div className={cn("grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]", className)}>
      {/* ── Form ─────────────────────────────────────────────────────────── */}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Context */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Candidate</p>
            <p className="truncate font-semibold text-slate-800" title={registrationnumber}>{registrationnumber || "—"}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Workspace</p>
            <p className="truncate font-semibold text-slate-800">{workspaceid ?? "—"}</p>
          </div>
          {(errors.context || errors.workspaceid) && (
            <p className="col-span-2 text-xs font-medium text-red-600">{errors.context || errors.workspaceid}</p>
          )}
        </div>

        {/* File */}
        <div>
          <Label className="mb-1.5 block text-sm font-medium text-slate-700">Recording</Label>
          {file ? (
            <div className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-teal-600 ring-1 ring-teal-200">
                {mediaKind === "video" ? <FileVideo className="h-5 w-5" /> : <FileAudio className="h-5 w-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800" title={file.name}>{file.name}</p>
                <p className="text-xs text-slate-500">{mediaKind === "video" ? "Video" : "Audio"} · {formatBytes(file.size)}</p>
              </div>
              <button
                type="button"
                onClick={() => { setFile(null); setOutcome(null) }}
                disabled={isRunning}
                aria-label="Remove recording"
                className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white hover:text-slate-700 disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label
              onDragOver={e => { e.preventDefault(); if (!isRunning) setIsDragging(true) }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={e => { e.preventDefault(); setIsDragging(false); pickFile(e.dataTransfer.files?.[0]) }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors",
                isDragging ? "border-teal-400 bg-teal-50" : "border-slate-200 bg-white hover:border-teal-300 hover:bg-teal-50/40",
                errors.file && "border-red-300",
              )}
            >
              <UploadCloud className="h-7 w-7 text-teal-500" />
              <span className="text-sm font-medium text-slate-700">Drop a recording or <span className="text-teal-700 underline">browse</span></span>
              <span className="text-[11px] leading-4 text-slate-400">{TRANSCRIBE_ACCEPTED_EXTENSIONS.join(" ")}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept={TRANSCRIBE_ACCEPT_ATTR}
                className="sr-only"
                disabled={isRunning}
                onChange={e => { pickFile(e.target.files?.[0]); e.target.value = "" }}
              />
            </label>
          )}
          <FieldError message={errors.file} />
        </div>

        {/* Question + provider */}
        <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
          <div>
            <Label className="mb-1.5 block text-sm font-medium text-slate-700">Question</Label>
            <Select value={String(qid)} onValueChange={v => setQid(Number(v))} disabled={isRunning}>
              <SelectTrigger aria-label="Question number"><SelectValue /></SelectTrigger>
              <SelectContent className="z-[200]">
                {TRANSCRIBE_QUESTION_NUMBERS.map(n => <SelectItem key={n} value={String(n)}>Q{n}</SelectItem>)}
              </SelectContent>
            </Select>
            <FieldError message={errors.qid} />
          </div>
          <div className="min-w-0">
            <Label className="mb-1.5 block text-sm font-medium text-slate-700">Provider</Label>
            {/* Only one provider: shown, not chosen. */}
            <div
              aria-label="Transcription provider"
              className="flex h-10 items-center truncate rounded-md border border-input bg-slate-50 px-3 text-sm text-slate-700"
            >
              {TRANSCRIBE_PROVIDERS[0].label}
            </div>
          </div>
        </div>

        {/* Speakers */}
        <ToggleRow
            id="transcribe-diarization"
            label="Label speakers"
            hint="Splits the transcript into turns per speaker."
            checked={diarization}
            onChange={setDiarization}
            disabled={isRunning}
          >
            <div className="mt-2 flex items-center gap-2">
              <Label htmlFor="transcribe-speakers" className="text-xs text-slate-600">Expected speakers</Label>
              <Input
                id="transcribe-speakers"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                placeholder="Auto"
                value={speakersExpected}
                onChange={e => setSpeakersExpected(e.target.value)}
                disabled={isRunning || !diarization}
                className="h-8 w-24 text-sm"
              />
              <span className="text-[11px] text-slate-400">Optional, e.g., 2</span>
            </div>
            <FieldError message={errors.speakers} />
          </ToggleRow>

        {/* Saving */}
        <ToggleRow
          id="transcribe-save-media"
          label="Also store the recording with the script"
          checked={saveMedia}
          onChange={setSaveMedia}
          disabled={isRunning}
          hint={saveMedia ? (
            scriptPathValue
              ? <span className="break-all">Script path: <span className="font-mono text-slate-600">{scriptPathValue}</span></span>
              : <span className="text-red-600">No script path is available for this candidate.</span>
          ) : undefined}
        />
        <ToggleRow
          id="transcribe-run-evaluation"
          label="Start marking after transcription"
          checked={runEvaluation}
          onChange={setRunEvaluation}
          disabled={isRunning}
          hint={runEvaluation ? (
            subjectCodeValue
              ? <>Subject: <span className="font-semibold text-slate-600">{subjectCodeValue}</span></>
              : <span className="text-red-600">No subject code is available for this workspace.</span>
          ) : undefined}
        />

        {/* Submit + progress */}
        <div className="space-y-2">
          <Button type="submit" disabled={isRunning || !file} className="h-10 w-full gap-2 bg-teal-600 text-white hover:bg-teal-700">
            {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
            {phase === "uploading" ? `Uploading... ${uploadPct}%` : phase === "transcribing" ? "Transcribing..." : "Transcribe"}
          </Button>
          {phase === "uploading" && <Progress value={uploadPct} className="h-1.5" aria-label="Upload progress" />}
          {phase === "transcribing" && (
            <p className="text-center text-xs text-slate-500">
              Transcribing for {formatClock(elapsed)} · Long recordings can take several minutes. Keep this window open.
            </p>
          )}
        </div>
      </form>

      {/* ── Result ───────────────────────────────────────────────────────── */}
      <div className="min-w-0">
        {outcome ? (
          <TranscriptResultView
            result={outcome.result}
            mediaSrc={mediaUrl}
            mediaKind={mediaKind}
            savedQid={outcome.savedAs ? outcome.qid : null}
            savedAs={outcome.savedAs}
            evaluationQueued={outcome.evaluationQueued}
            downloadName={`transcript-${registrationnumber}-q${outcome.qid}`}
          />
        ) : (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
            {isRunning ? (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-teal-500" />
                <p className="text-sm font-semibold text-slate-700">{phase === "uploading" ? `Uploading recording... ${uploadPct}%` : "Transcribing..."}</p>
                <p className="max-w-xs text-xs text-slate-500">The transcript will appear here as soon as it is ready.</p>
              </>
            ) : (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-teal-500 shadow-sm ring-1 ring-slate-200">
                  <AudioLines className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">No transcript yet</p>
                <p className="max-w-xs text-xs text-slate-500">Select a recording and a question, then click Transcribe. The transcript will appear here.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default TranscribeRecordingPanel
