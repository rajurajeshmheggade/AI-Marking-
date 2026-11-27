import React from 'react';
import { Check } from "lucide-react";

export interface DialogStepProps {
  step: number;
  title: string;
  description?: React.ReactNode;
  done?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}

/** A numbered step card inside an admin dialog; the number turns into a tick when done. */
export const DialogStep = ({
  step,
  title,
  description,
  done,
  action,
  children,
}: DialogStepProps) => (
  <section className="rounded-xl border border-gray-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-5">
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm transition-colors ${
            done ? 'bg-emerald-500 shadow-emerald-500/30' : 'bg-blue-600 shadow-blue-600/30'
          }`}
          aria-label={done ? `Step ${step}, done` : `Step ${step}`}
        >
          {done ? <Check className="h-3.5 w-3.5" /> : step}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-gray-500">{description}</p>}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
    {children}
  </section>
);
