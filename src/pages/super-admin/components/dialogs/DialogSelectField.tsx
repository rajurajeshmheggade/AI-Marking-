import React from 'react';
import { ChevronDown, Lock } from "lucide-react";

import { DIALOG_SELECT_CLASS } from '../../styles';

export interface DialogSelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Shows a lock beside the label (value fixed by configuration). */
  locked?: boolean;
  hint?: React.ReactNode;
  children: React.ReactNode;
}

/** A labelled dropdown in the admin dialogs' style. */
export const DialogSelectField = ({
  label,
  value,
  onChange,
  disabled,
  locked,
  hint,
  children,
}: DialogSelectFieldProps) => {
  const id = React.useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
        {label}
        {locked && <Lock className="h-3 w-3 text-gray-400" aria-hidden="true" />}
      </label>
      <div className="group relative">
        <select id={id} value={value} onChange={e => onChange(e.target.value)} disabled={disabled} className={DIALOG_SELECT_CLASS}>
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 transition-colors group-hover:text-blue-500" />
      </div>
      {hint && <p className="mt-1 text-[11px] leading-4 text-gray-500">{hint}</p>}
    </div>
  );
};
