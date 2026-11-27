/** Tailwind class tokens shared by the admin panel's cards and dialogs. */

import type { SettingsAccent } from './types';

/**
 * Config Settings - one visual language for every section card, its header
 * and the section navigator. Presentation only: no state or behaviour lives
 * here. Accents follow the workflow stage chips (WORKFLOW_STAGE_STYLE) so a
 * stage reads in the same colour everywhere. Full class strings on purpose -
 * Tailwind only generates classes it can see written out.
 */
export const SETTINGS_ACCENT_STYLES: Record<SettingsAccent, { tile: string; bar: string; navActive: string; navIcon: string }> = {
  blue: { tile: 'from-blue-500 to-blue-600 shadow-blue-500/30', bar: 'bg-blue-500', navActive: 'border-blue-200 bg-blue-50 text-blue-700', navIcon: 'text-blue-600' },
  indigo: { tile: 'from-indigo-500 to-violet-600 shadow-indigo-500/30', bar: 'bg-indigo-500', navActive: 'border-indigo-200 bg-indigo-50 text-indigo-700', navIcon: 'text-indigo-600' },
  amber: { tile: 'from-amber-400 to-orange-500 shadow-orange-500/30', bar: 'bg-orange-500', navActive: 'border-orange-200 bg-orange-50 text-orange-700', navIcon: 'text-orange-600' },
  purple: { tile: 'from-purple-500 to-fuchsia-600 shadow-purple-500/30', bar: 'bg-purple-500', navActive: 'border-purple-200 bg-purple-50 text-purple-700', navIcon: 'text-purple-600' },
  teal: { tile: 'from-teal-500 to-emerald-600 shadow-teal-500/30', bar: 'bg-teal-500', navActive: 'border-teal-200 bg-teal-50 text-teal-700', navIcon: 'text-teal-600' },
};

/** Shell shared by every Config Settings section card. */
export const SETTINGS_CARD_CLASS =
  'rounded-2xl border border-gray-200/70 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-12px_rgba(16,24,40,0.10)]';

/** The <select> inside DialogSelectField. */
export const DIALOG_SELECT_CLASS =
  'w-full appearance-none rounded-lg border border-gray-200 bg-white px-3 py-2.5 pr-9 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:border-gray-300 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500';
