import type { KeyboardEvent } from 'react';

/**
 * Keeps a whole-number count input digits-only. A `type="number"` input still
 * lets the user type signs and exponent characters (-, +, e, .), and reports an
 * empty value for them, so they are blocked at the key press and stripped from
 * pasted or dropped text before the value reaches state.
 */
const NON_DIGIT_COUNT_KEYS = ['-', '+', 'e', 'E', '.', ','];

export const blockNonDigitCountKeys = (e: KeyboardEvent<HTMLInputElement>) => {
  if (NON_DIGIT_COUNT_KEYS.includes(e.key)) e.preventDefault();
};

const toDigitsOnly = (raw: string) => raw.replace(/\D/g, '');

/** Max Questions / Max Images hold a two-digit count, so 1-99. */
const MAX_COUNT_DIGITS = 2;

/** Keeps a threshold a whole 1-100, or empty while it is being typed. */
export const toThresholdValue = (raw: string) => {
  const digits = toDigitsOnly(raw).slice(0, 3);
  if (digits === '') return '';
  const value = Number(digits);
  return value > 100 ? '100' : String(value);
};

export const toCountValue = (raw: string) => toDigitsOnly(raw).slice(0, MAX_COUNT_DIGITS);
