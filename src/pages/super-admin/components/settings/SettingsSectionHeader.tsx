import React from 'react';

import { SETTINGS_ACCENT_STYLES } from '../../styles';
import type { SettingsAccent } from '../../types';

export interface SettingsSectionHeaderProps {
  icon: React.ComponentType<{ className?: string }>;
  accent: SettingsAccent;
  title: React.ReactNode;
  description: React.ReactNode;
  /** Shown beside the title (e.g. a "Disabled" chip). */
  badge?: React.ReactNode;
  /** Right-aligned header controls. */
  actions?: React.ReactNode;
}

export const SettingsSectionHeader = ({
  icon: Icon,
  accent,
  title,
  description,
  badge,
  actions,
}: SettingsSectionHeaderProps) => {
  const a = SETTINGS_ACCENT_STYLES[accent];
  return (
    <div className="relative flex items-start justify-between gap-4 rounded-t-2xl border-b border-gray-100 bg-gradient-to-b from-white to-slate-50/70 px-6 py-5">
      <span aria-hidden="true" className={`absolute left-0 top-5 bottom-5 w-1 rounded-r-full ${a.bar}`} />
      <div className="flex min-w-0 items-start gap-4">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg ${a.tile}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 pt-0.5">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight text-gray-900">
            {title}
            {badge}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-gray-500">{description}</p>
        </div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
};
