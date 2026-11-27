/**
 * Today as yyyy-mm-dd for <input type="date"> min/value comparisons.
 * Built from the local calendar fields rather than toISOString(), which reports
 * UTC and would name yesterday or tomorrow depending on the timezone offset.
 */
export const getTodayISO = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * Formats a stored date for display as DD/MM/YYYY. Display only - the value
 * sent to the API is never passed through here.
 *
 * The API answers in more than one shape, so each is read textually rather than
 * through `new Date(...)`: parsing "2026-09-08" yields UTC midnight, which is
 * the previous day in any timezone behind UTC and would show 07/09/2026.
 *   "2026-09-08"                -> 08/09/2026   (ISO, optionally with a time)
 *   "7/18/2024 11:26:35 AM"     -> 18/07/2024   (M/D/YYYY, US order)
 * Anything unrecognised falls back to Date parsing, and failing that is
 * returned untouched rather than shown as "Invalid Date".
 */
export const formatDateDDMMYYYY = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  if (raw === '') return '';

  const pad = (n: string | number) => String(n).padStart(2, '0');

  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${pad(iso[3])}/${pad(iso[2])}/${iso[1]}`;

  const slashed = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashed) return `${pad(slashed[2])}/${pad(slashed[1])}/${slashed[3]}`;

  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    return `${pad(parsed.getDate())}/${pad(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
  }
  return raw;
};

/**
 * Parses the dates the user API returns into a local calendar date, dropping the
 * time. Read textually for the same reason as formatDateDDMMYYYY: "2026-09-08"
 * through Date() is UTC midnight, which is the previous day west of UTC.
 *   "7/18/2026 11:26:35 AM" -> 18 July 2026   (M/D/YYYY, as the API sends it)
 *   "2026-09-08"            -> 8 September 2026
 */
export const parseUserDateOnly = (value: unknown): Date | null => {
  const raw = String(value ?? '').trim();
  if (raw === '') return null;

  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));

  const slashed = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashed) return new Date(Number(slashed[3]), Number(slashed[1]) - 1, Number(slashed[2]));

  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

/** Formats a stored date as yyyy-mm-dd for an <input type="date"> value. */
export const toDateInputValue = (value: unknown): string => {
  const parsed = parseUserDateOnly(value);
  if (!parsed) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
};
