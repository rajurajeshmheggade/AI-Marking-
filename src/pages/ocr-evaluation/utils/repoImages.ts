// Answer-sheet image URLs: repo / blob storage locations and the dev CORS proxies.

// Base URL where repo image paths are hosted (append relative paths returned by API)
const IMAGE_BASE = import.meta.env.VITE_REPO_BASE ? `${import.meta.env.VITE_REPO_BASE}/` : 'https://icmeprod.excelsoftcorp.com/ICME/ICME_repo/'

// Pages can be read from Azure blob storage with a SAS token instead of the repo
// host. VITE_BLOB_ENABLED is the switch; VITE_BLOB_REPO_CYCLE then narrows it to
// one cycle, or serves every cycle from blob when left blank. With the switch off
// nothing else here matters and every image comes from IMAGE_BASE.
const BLOB_REPO_ENABLED = /^(1|true|yes|on)$/i.test(String(import.meta.env.VITE_BLOB_ENABLED ?? '').trim())

const BLOB_REPO_CYCLE = String(import.meta.env.VITE_BLOB_REPO_CYCLE || '').trim()

const BLOB_REPO_BASE = String(import.meta.env.VITE_BLOB_REPO_BASE || '').trim().replace(/\/+$/, '')

const BLOB_REPO_PREFIX = String(import.meta.env.VITE_BLOB_REPO_PREFIX || '').trim().replace(/^\/+|\/+$/g, '')

const BLOB_REPO_SAS = String(import.meta.env.VITE_BLOB_REPO_SAS || '').trim().replace(/^\?/, '')

/**
 * Downloads have to read an image's bytes, which the repo / blob hosts block
 * for cross-origin pages (no Access-Control-Allow-Origin header) even though
 * <img> displays them. In development, vite.config.ts proxies both hosts under
 * these same-origin prefixes; this maps an image URL onto the matching one.
 * Null in a production build, or for a URL on neither host.
 */
const DEV_REPO_PROXY_PREFIX = '/__repo-proxy'

const DEV_BLOB_PROXY_PREFIX = '/__blob-proxy'

const originOfUrl = (url: string) => {
  try { return new URL(url).origin } catch { return '' }
}

export const devImageProxyUrl = (imageUrl: string): string | null => {
  if (!import.meta.env.DEV) return null
  let parsed: URL
  try { parsed = new URL(imageUrl) } catch { return null }
  const rest = `${parsed.pathname}${parsed.search}`
  const repoOrigin = originOfUrl(IMAGE_BASE)
  const blobOrigin = originOfUrl(BLOB_REPO_BASE)
  if (repoOrigin && parsed.origin === repoOrigin) return `${DEV_REPO_PROXY_PREFIX}${rest}`
  if (blobOrigin && parsed.origin === blobOrigin) return `${DEV_BLOB_PROXY_PREFIX}${rest}`
  return null
}

/** Shown when the browser refuses to read an image because of CORS. */
export const IMAGE_CORS_BLOCKED_MESSAGE =
  'Download blocked: the image server does not allow this site to read its files (CORS). Ask the administrator to allow this site on the image server.'

/**
 * The Year and Cycle the Home page stored when the subject was picked. Uploads
 * are scoped by them, so they travel with the file rather than being inferred
 * from the workspace server-side.
 */
export const getActiveYearCycle = () => {
  try {
    return {
      year: (sessionStorage.getItem('yearcode') || sessionStorage.getItem('yearCode') || '').trim(),
      cycle: (sessionStorage.getItem('cyclecode') || sessionStorage.getItem('cycleCode') || '').trim(),
    }
  } catch {
    return { year: '', cycle: '' }
  }
}

/** True when this page's images should come from blob storage rather than the repo. */
const isBlobRepoCycle = () => {
  if (!BLOB_REPO_ENABLED || !BLOB_REPO_BASE) return false
  // No cycle named: blob serves them all.
  if (!BLOB_REPO_CYCLE) return true
  try {
    const active = (sessionStorage.getItem('cyclecode') || sessionStorage.getItem('cycleCode') || '').trim()
    return active.toLowerCase() === BLOB_REPO_CYCLE.toLowerCase()
  } catch {
    return false
  }
}

/**
 * Turns a repo-relative page path into a URL the browser can load.
 *
 * The API answers with "ICME/ICME_Prod/<subject>/<workspace>/<reg>/1.png". The
 * repo host takes that path appended to its base as-is. Blob storage needs two
 * adjustments: blob names are case-sensitive and the upload wrote that root
 * folder lowercase, so the leading segment is replaced with the spelling that
 * actually exists (VITE_BLOB_REPO_PREFIX); and the SAS has to follow the blob
 * path as the query string rather than sit in the middle of the URL.
 *
 * Only spaces and the like are escaped - encodeURI leaves '&' alone, which
 * matters because subject folders are named "Economics & Hospitality".
 */
export const buildRepoImageUrl = (relativePath: string) => {
  const cleaned = String(relativePath ?? '').replace(/^\/+/, '')
  if (!isBlobRepoCycle()) {
    return `${IMAGE_BASE.replace(/\/+$/, '')}/${encodeURI(cleaned)}`
  }
  const segments = cleaned.split('/')
  if (BLOB_REPO_PREFIX) {
    if (segments[0]?.toLowerCase() === BLOB_REPO_PREFIX.toLowerCase()) segments.shift()
    segments.unshift(BLOB_REPO_PREFIX)
  }
  const blobUrl = `${BLOB_REPO_BASE}/${encodeURI(segments.join('/'))}`
  return BLOB_REPO_SAS ? `${blobUrl}?${BLOB_REPO_SAS}` : blobUrl
}

export const toDisplayableImageUrl = (rawPath: string): string => {
  const path = String(rawPath ?? '').trim()
  if (!path) return ''

  // Already a usable URL
  if (/^(https?:\/\/|data:|blob:)/i.test(path)) return path

  // Windows absolute path -> file URL
  // Example: C:\Users\x\file.png -> file:///C:/Users/x/file.png
  if (/^[a-zA-Z]:\\/.test(path)) {
    const normalized = path.replace(/\\/g, '/')
    return `file:///${encodeURI(normalized)}`
  }

  // UNC path -> file URL
  // Example: \\server\share\file.png -> file://server/share/file.png
  if (/^\\\\/.test(path)) {
    const withoutLeading = path.replace(/^\\\\/, '')
    const normalized = withoutLeading.replace(/\\/g, '/')
    return `file://${encodeURI(normalized)}`
  }

  // If the API returned a relative repo path (for example: "ICME/.../1.png"),
  // prepend the public IMAGE_BASE so the browser can load it over HTTP.
  // Avoid prepending when the path already has a protocol or is a file/UNC path.
  if (!/^(https?:\/\/|data:|blob:|file:\/\/|[a-zA-Z]:\\\\|\\\\)/i.test(path)) {
    return buildRepoImageUrl(path)
  }

  // Fallback: return as-is
  return path
}
