import { ChevronRight } from "lucide-react";
import KeyedFragment from "@/components/KeyedFragment";

export interface DialogScopeSummaryProps { label: string; parts: (string | undefined | null)[] }

/** "ICME_Prod › 2026-27 › Quarterly › Cycle 1" - where a dialog will save to. */
export const DialogScopeSummary = ({ label, parts }: DialogScopeSummaryProps) => {
  const shown = parts.filter((p): p is string => !!p && p.trim() !== '');
  if (shown.length === 0) return <span />;
  return (
    <p className="hidden min-w-0 items-center gap-1.5 text-xs text-gray-500 sm:flex">
      <span className="shrink-0 font-medium">{label}</span>
      {shown.map((part, i) => (
        <KeyedFragment key={i}>
          {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-gray-300" aria-hidden="true" />}
          <span className="truncate font-semibold text-gray-700">{part}</span>
        </KeyedFragment>
      ))}
    </p>
  );
};
