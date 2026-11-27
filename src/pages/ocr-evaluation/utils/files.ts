// Local file handling: ZIP scanning, image conversion, WAV encoding, de-duplication.
import { scanZipEntries, type ZipEntry, type ZipScanResult } from "@/lib/zipCandidates"
import { loadJSZip } from "./lazyLibs"

/** Files the audio flow handles; anything else stays on the image path. */
export const isAudioFileName = (name: string) => /\.(mp3|wav)$/i.test(String(name ?? ''))

/** Files the video flow handles; anything else stays on the image/audio path. */
export const isVideoFileName = (name: string) => /\.mp4$/i.test(String(name ?? ''))

/**
 * Top-level folder names inside a ZIP, one per candidate.
 *
 * Standalone + Indexing takes its candidates from the ZIP itself: every
 * top-level folder is one candidate, named by that folder. Archive noise
 * (__MACOSX, dot-folders) and loose files at the ZIP root are ignored.
 */
/**
 * Reads a ZIP's entry names and works out the candidates it holds. Only the
 * listing is read - the archive itself is still what gets uploaded, so nothing is
 * extracted to disk here.
 */
export const scanZipFileForCandidates = async (file: File): Promise<ZipScanResult> => {
  try {
    const zip = await (await loadJSZip()).loadAsync(file)
    const entries: ZipEntry[] = []
    zip.forEach((path, entry) => entries.push({ path, dir: entry.dir }))
    return scanZipEntries(entries)
  } catch (e: any) {
    const message = String(e?.message ?? '').toLowerCase()
    return {
      ok: false,
      error: message.includes('password') || message.includes('encrypted')
        ? 'Password-protected ZIP files are not supported.'
        : 'The ZIP file could not be read. It may be corrupted.',
    }
  }
}

/**
 * Top-level folders of a candidate ZIP (one per candidate), in natural order,
 * with how many files each holds - the candidate's page images, sent to
 * save-candidate-info as fileCount.
 */
export const readZipCandidateFolders = async (file: File): Promise<{ names: string[]; fileCounts: Map<string, number> }> => {
  const zip = await (await loadJSZip()).loadAsync(file)
  const fileCounts = new Map<string, number>()
  zip.forEach((relativePath, entry) => {
    const path = String(relativePath ?? '')
    if (!path.includes('/')) return
    const parts = path.split('/').filter(Boolean)
    const top = parts[0]
    if (!top || top === '__MACOSX' || top.startsWith('.')) return
    if (!fileCounts.has(top)) fileCounts.set(top, 0)
    const leaf = parts[parts.length - 1] ?? ''
    if (!entry.dir && parts.length > 1 && !leaf.startsWith('.')) {
      fileCounts.set(top, (fileCounts.get(top) ?? 0) + 1)
    }
  })
  const names = Array.from(fileCounts.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return { names, fileCounts }
}

/**
 * Same picked file as one already attached? Name, size and timestamp together
 * identify it, so the same page cannot be added to a question twice.
 */
const isSameSelectedFile = (a: File, b: File) =>
  a.name === b.name && a.size === b.size && a.lastModified === b.lastModified

/**
 * Splits a picked list into the files that are new for this question and the ones
 * already attached (including repeats inside the same selection).
 */
export const splitAlreadyAttached = (picked: File[], attached: File[]) => {
  const fresh: File[] = []
  const duplicates: File[] = []
  picked.forEach(file => {
    const seen = attached.some(existing => isSameSelectedFile(existing, file))
      || fresh.some(existing => isSameSelectedFile(existing, file))
    if (seen) duplicates.push(file)
    else fresh.push(file)
  })
  return { fresh, duplicates }
}

/**
 * Re-encodes a page to the format picked for a download.
 *
 * JPEG carries no alpha, so the canvas is painted white first - without that a
 * transparent PNG converts to black rather than to white paper. `Image` is the
 * lucide icon in this file, hence window.Image for the DOM one.
 */
export const convertImageBlob = (blob: Blob, target: 'png' | 'jpg'): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const image = new window.Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) {
        URL.revokeObjectURL(url)
        reject(new Error('Canvas is unavailable'))
        return
      }
      if (target === 'jpg') {
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      context.drawImage(image, 0, 0)
      URL.revokeObjectURL(url)
      canvas.toBlob(
        result => (result ? resolve(result) : reject(new Error('Could not convert image'))),
        target === 'jpg' ? 'image/jpeg' : 'image/png',
        target === 'jpg' ? 0.92 : undefined
      )
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read image'))
    }
    image.src = url
  })

/** The two image families that must not be mixed; .jpeg counts as .jpg. */
const imageFormatOf = (file: File) => (/\.png$/i.test(file.name) ? 'png' : 'jpg')

/**
 * Holds one upload to a single image format. The pages are read back as
 * 1.png … N.png or 1.jpg … N.jpg, never a mix, so the format is fixed by whatever
 * is already attached - or by the first file of a fresh selection - and anything
 * in the other format is refused rather than quietly added.
 */
export const splitMixedImageFormats = (picked: File[], attached: File[]) => {
  const format = attached.length > 0
    ? imageFormatOf(attached[0])
    : picked.length > 0 ? imageFormatOf(picked[0]) : null
  if (!format) return { matching: [] as File[], rejected: [] as File[], format: null, wasAlreadySet: false }

  const matching: File[] = []
  const rejected: File[] = []
  picked.forEach(file => {
    if (imageFormatOf(file) === format) matching.push(file)
    else rejected.push(file)
  })
  return { matching, rejected, format, wasAlreadySet: attached.length > 0 }
}

/**
 * Writes decoded audio out as a 16-bit PCM WAV file.
 *
 * MediaRecorder hands back WebM/Opus (or MP4 on Safari), but upload-audios and
 * transcribe-audio take WAV, so a live recording is decoded and re-encoded here
 * rather than sent in whatever container the browser happened to choose.
 */
export const encodeWavFile = (buffer: AudioBuffer, fileName: string): File => {
  const channelCount = Math.min(buffer.numberOfChannels, 2)
  const blockAlign = channelCount * 2
  const dataSize = buffer.length * blockAlign
  const bytes = new ArrayBuffer(44 + dataSize)
  const view = new DataView(bytes)
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channelCount, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  writeAscii(36, 'data')
  view.setUint32(40, dataSize, true)

  const channels: Float32Array[] = []
  for (let c = 0; c < channelCount; c++) channels.push(buffer.getChannelData(c))

  let offset = 44
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < channelCount; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }

  return new File([bytes], fileName, { type: 'audio/wav' })
}
