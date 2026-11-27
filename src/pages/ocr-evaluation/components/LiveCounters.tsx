// Small displays for values that change every second. Each subscribes to its
// own store, so a tick re-renders only the text it shows.
import { useStoreValue, type ValueStore } from "../hooks/valueStore"
import { formatRecordingClock } from "../utils/media"

/** "The page refreshes in N seconds" under the open workspace's header. */
export const PollCountdownNotice = ({ store }: { store: ValueStore<number> }) => {
  const pollCountdown = useStoreValue(store)
  return (
    <p className="text-sm text-slate-500">The page refreshes in {pollCountdown} second{pollCountdown !== 1 ? 's' : ''}</p>
  )
}

/** The running mm:ss clock of a microphone recording. */
export const RecordingClock = ({ store }: { store: ValueStore<number> }) => {
  const recordingSeconds = useStoreValue(store)
  return <>{formatRecordingClock(recordingSeconds)}</>
}
