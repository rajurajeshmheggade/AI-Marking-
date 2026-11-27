import React from "react"
import { Button } from "@/components/ui/button"
import { Loader2, StopCircle, Video } from "lucide-react"
import { toast } from "sonner"
import { formatRecordingClock, pickMp4RecordingMimeType } from "../utils/media"

/**
 * Camera + mic recorder that stands in for the video upload box: Start Camera
 * shows a live preview, Start Recording / Stop & Attach captures an MP4 and
 * hands it to `onRecorded`, after which it is attached exactly like a picked
 * file. Camera and mic are released after every take, when the panel is turned
 * off, and when it unmounts (another question, another source, dialog closed),
 * so the device light never stays on behind the user's back.
 */
export const LiveVideoRecorder = ({
  onRecorded,
  counterLabel,
  onBusyChange,
}: {
  onRecorded: (file: File) => void
  /** "(1/3 added)" - shown under the Start Camera button. */
  counterLabel: string
  /** True while a take is being recorded, so the parent can lock its source switch. */
  onBusyChange?: (busy: boolean) => void
}) => {
  const [phase, setPhase] = React.useState<'idle' | 'starting' | 'preview' | 'recording'>('idle')
  const [seconds, setSeconds] = React.useState(0)
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const recorderRef = React.useRef<MediaRecorder | null>(null)
  const chunksRef = React.useRef<Blob[]>([])
  const timerRef = React.useRef<number | null>(null)
  const mimeTypeRef = React.useRef<string | null>(null)
  const mountedRef = React.useRef(true)
  const onRecordedRef = React.useRef(onRecorded)
  onRecordedRef.current = onRecorded
  const onBusyChangeRef = React.useRef(onBusyChange)
  onBusyChangeRef.current = onBusyChange

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }
  const releaseCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }

  React.useEffect(() => {
    onBusyChangeRef.current?.(phase === 'recording' || phase === 'starting')
  }, [phase])

  // Unmounting mid-take drops the clip (onstop detached) and frees the devices.
  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const recorder = recorderRef.current
      if (recorder) {
        recorder.ondataavailable = null
        recorder.onstop = null
        if (recorder.state !== 'inactive') recorder.stop()
      }
      recorderRef.current = null
      chunksRef.current = []
      stopTimer()
      releaseCamera()
      onBusyChangeRef.current?.(false)
    }
  }, [])

  // The <video> only exists while previewing/recording, so the stream is
  // attached once it is on screen.
  React.useEffect(() => {
    const video = videoRef.current
    if (!video || !streamRef.current || (phase !== 'preview' && phase !== 'recording')) return
    if (video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current
      void video.play().catch(() => { /* autoplay of a muted preview can still be refused; the frame stays */ })
    }
  }, [phase])

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Live video recording is not supported in this browser. Please upload an MP4 file instead.')
      return
    }
    const mimeType = pickMp4RecordingMimeType()
    if (!mimeType) {
      toast.error('This browser cannot record MP4 video. Use Chrome, Edge or Safari, or upload an MP4 file instead.')
      return
    }
    mimeTypeRef.current = mimeType
    setPhase('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      })
      if (!mountedRef.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      streamRef.current = stream
      setPhase('preview')
    } catch (e: unknown) {
      if (!mountedRef.current) return
      setPhase('idle')
      const name = (e as { name?: string })?.name
      console.error('Failed to start the camera', e)
      toast.error(
        name === 'NotAllowedError'
          ? 'Camera or microphone access was blocked. Allow access to both in your browser to record.'
          : name === 'NotFoundError'
            ? 'No camera or microphone was found.'
            : 'Unable to start the camera. Check your camera and microphone, then try again.'
      )
    }
  }

  const finishRecording = (recordedType: string) => {
    stopTimer()
    recorderRef.current = null
    const chunks = chunksRef.current
    chunksRef.current = []
    releaseCamera()
    setPhase('idle')
    setSeconds(0)
    if (chunks.length === 0) {
      toast.error('Nothing was recorded. Please try again.')
      return
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const type = (recordedType || 'video/mp4').split(';')[0]
    onRecordedRef.current(new File(chunks, `recording-${stamp}.mp4`, { type }))
  }

  const startRecording = () => {
    const stream = streamRef.current
    const mimeType = mimeTypeRef.current
    if (!stream || !mimeType) return
    try {
      const recorder = new MediaRecorder(stream, { mimeType })
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => finishRecording(recorder.mimeType || mimeType)
      recorderRef.current = recorder
      // A timeslice keeps data flowing in, so a long take isn't one huge final blob.
      recorder.start(1000)
      setSeconds(0)
      setPhase('recording')
      timerRef.current = window.setInterval(() => setSeconds(s => s + 1), 1000)
    } catch (e) {
      console.error('Failed to start recording', e)
      toast.error('Unable to start recording. Please try again.')
    }
  }

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const turnOffCamera = () => {
    releaseCamera()
    setPhase('idle')
  }

  const showsCamera = phase === 'preview' || phase === 'recording'
  return (
    <div className="rounded-xl border-2 border-dashed border-rose-300 bg-slate-50/50 p-4" data-live-video-recorder={phase}>
      {showsCamera ? (
        <div className="space-y-3">
          <div className="relative mx-auto aspect-video w-full max-w-[560px] overflow-hidden rounded-lg bg-slate-900 shadow-inner">
            {/* Mirrored like a selfie camera; the recording itself is not. */}
            <video ref={videoRef} muted playsInline className="h-full w-full object-cover [transform:scaleX(-1)]" />
            {phase === 'recording' ? (
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-xs font-semibold text-white">
                <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
                REC <span className="tabular-nums">{formatRecordingClock(seconds)}</span>
              </span>
            ) : (
              <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white/90">
                Camera preview
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {phase === 'recording' ? (
              <Button type="button" onClick={stopRecording} className="h-9 bg-red-500 hover:bg-red-600 text-white">
                <StopCircle className="w-4 h-4 mr-1.5" />
                Stop &amp; Attach
              </Button>
            ) : (
              <>
                <Button type="button" onClick={startRecording} className="h-9 bg-rose-500 hover:bg-rose-600 text-white">
                  <span className="mr-2 h-2.5 w-2.5 rounded-full bg-white" aria-hidden="true" />
                  Start Recording
                </Button>
                <Button type="button" variant="outline" onClick={turnOffCamera} className="h-9 border-slate-300 text-slate-600">
                  Turn Off Camera
                </Button>
              </>
            )}
          </div>
          <p className="text-center text-xs text-slate-400">
            {phase === 'recording' ? 'Recording · answer now' : 'Check your framing, then start recording'}
          </p>
        </div>
      ) : (
        <div className="flex h-[140px] flex-col items-center justify-center gap-2.5">
          {phase === 'starting' ? (
            <>
              <Loader2 className="w-6 h-6 text-rose-500 animate-spin" />
              <p className="text-sm font-medium text-slate-700">Starting camera...</p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-center w-12 h-12 rounded-full bg-rose-100">
                <Video className="w-6 h-6 text-rose-600" />
              </div>
              <Button type="button" onClick={() => void startCamera()} className="h-9 bg-rose-500 hover:bg-rose-600 text-white">
                <Video className="w-4 h-4 mr-1.5" />
                Start Camera
              </Button>
              <p className="text-xs text-slate-400">Records video with sound · saved as MP4 {counterLabel}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
