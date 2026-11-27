/**
 * The Top N / Total field starts life holding just the separator, so the
 * Numerator/Denominator shape is visible before anything is typed.
 */
export const TOP_Q_DEFAULT = '/';

/** A blank field, or one still holding only the bare separator, means 'not set'. */
export const isTopQUnset = (raw: unknown): boolean => {
  const value = String(raw ?? '').trim();
  return value === '' || value === TOP_Q_DEFAULT;
};

/** The three ways a Top N / Total entry can be wrong, phrased for the user. */
const TOP_Q_MESSAGES = {
  format: 'Enter Top N / Total as two numbers, e.g. 2/6.',
  positive: 'Top N and Total must both be greater than zero.',
  order: 'Total cannot be less than Top N.',
};

/**
 * Validates a "Top N / Total" entry, which must read as Numerator/Denominator
 * (e.g. 2/6). Both parts have to be greater than zero and the denominator may
 * not be smaller than the numerator - equal values such as 5/5 are fine, while
 * 6/2, 0/1, 1/0, 0/0, a bare number and anything non-numeric are rejected.
 *
 * An empty string means "not set" rather than "invalid": the caller clears the
 * stored override instead of blocking on it.
 *
 * Returns the message to show, or null when the value is acceptable.
 */
export const validateTopQValue = (raw: string): string | null => {
  const value = (raw || '').trim();
  if (isTopQUnset(value)) return null;

  const match = value.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return TOP_Q_MESSAGES.format;

  const numerator = parseInt(match[1], 10);
  const denominator = parseInt(match[2], 10);
  if (numerator <= 0 || denominator <= 0) return TOP_Q_MESSAGES.positive;
  // Equal values are allowed (5/5): only a denominator smaller than the numerator is wrong.
  if (denominator < numerator) return TOP_Q_MESSAGES.order;
  return null;
};
