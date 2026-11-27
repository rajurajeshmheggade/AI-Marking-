import { USER_STATUS } from '../constants';
import { parseUserDateOnly } from './dates';

/**
 * Derives the status from the validity window rather than trusting the stored
 * flag, which goes stale the moment a date passes without the record being
 * touched.
 *
 *   before From Date        -> Yet to be Active
 *   From Date .. To Date    -> Active   (both ends inclusive)
 *   after To Date           -> Inactive
 *
 * Compared by calendar day, so the To Date counts in full regardless of the
 * time component the API appends. With no usable dates it falls back to the
 * stored flag, preserving the old behaviour.
 */
export const resolveUserStatus = (fromDate: unknown, toDate: unknown, storedActive: unknown): string => {
  const from = parseUserDateOnly(fromDate);
  const to = parseUserDateOnly(toDate);
  if (!from && !to) {
    return String(storedActive ?? '') === '1' ? USER_STATUS.active : USER_STATUS.inactive;
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (from && today < from) return USER_STATUS.yetToBeActive;
  if (to && today > to) return USER_STATUS.inactive;
  return USER_STATUS.active;
};
