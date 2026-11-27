// Copy / download helpers for OCR and transcript text.
import { toast } from "sonner"

/** Copies text to the clipboard and toasts the result, same pattern used elsewhere on this page. */
export const copyTextToClipboard = (text: string, label: string) => {
  if (!text) { toast.error(`${label} is empty. There is nothing to copy.`); return }
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(`${label} copied to clipboard`))
    .catch(() => toast.error(`${label} could not be copied. Please try again.`))
}

/** Downloads a string as a file, same object-URL dance used for other exports on this page. */
export const downloadTextAsFile = (filename: string, content: string, mimeType: string) => {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** A safe-ish base filename from a page/segment label - strips the extension and anything that isn't filename-safe. */
export const toExportBaseName = (label?: string) =>
  (label || 'ocr-export').replace(/\.[^./\\]+$/, '').replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'ocr-export'
