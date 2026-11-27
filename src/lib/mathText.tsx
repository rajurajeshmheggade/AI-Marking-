import * as React from "react"

/**
 * Vector arrows in OCR text.
 *
 * The OCR writes a vector as the letter followed by U+20D7 COMBINING RIGHT
 * ARROW ABOVE ("a⃗", "OP⃗"), sometimes U+20D1 (harpoon). Most UI fonts -
 * Consolas, the monospace font of the transcription panes, and Segoe UI -
 * have no glyph for it, so it showed as a box ("a▯"). These helpers draw the
 * arrow with CSS instead (the .ocr-vec class in index.css), over the right
 * letters, in any font:
 *   - two or three capitals (points: OP⃗, AB⃗, OA⃗) get one arrow over all of them;
 *   - otherwise only the letter right before the mark is a vector, so
 *     "mb⃗" is m times vector b (arrow over b only).
 */
const VECTOR_RE = /(?<!\p{L})(\p{Lu}{2,3})[⃗⃑]|([\p{L}\p{N}])[⃗⃑]/gu

const hasVector = (text: string) => /[⃗⃑]/u.test(text)

/** `text` with every vector as a <span class="ocr-vec">; the string itself when there is none. */
export const renderMathText = (text: string): React.ReactNode => {
  if (!text || !hasVector(text)) return text
  const nodes: React.ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(VECTOR_RE)) {
    const index = match.index ?? 0
    if (index > last) nodes.push(text.slice(last, index))
    const letters = match[1] ?? match[2]
    nodes.push(<span key={index} className="ocr-vec" title={`vector ${letters}`}>{letters}</span>)
    last = index + match[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

/** The same for an HTML string (e.g. Markdown already rendered by `marked`). */
export const vectorizeHtml = (html: string): string =>
  html && hasVector(html)
    ? html.replace(VECTOR_RE, (_m, run: string | undefined, single: string | undefined) =>
      `<span class="ocr-vec" title="vector ${run ?? single}">${run ?? single}</span>`)
    : html
