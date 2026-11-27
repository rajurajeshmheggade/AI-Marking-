import { REPO_BASE } from '../constants';

/**
 * Repo URL for a stored guideline path.
 *
 * The path is saved Windows-style and unencoded - "ICME\ICME01\AEP04\Broadcast
 * Journalism (BJ05) Mark Scheme.docx.md" - so the separators are flipped and the
 * spaces escaped. encodeURI is used rather than encodeURIComponent: it leaves the
 * slashes and the parentheses in the file name alone.
 */
export const buildSchemeFileUrl = (guidelinePath: string) => {
  const raw = String(guidelinePath ?? '').trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const normalized = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  return `${REPO_BASE.replace(/\/+$/, '')}/${encodeURI(normalized)}`;
};
