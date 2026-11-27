import React from 'react';
import { ChevronDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export interface YearCycleDropdownsProps {
  years: { yearcode: string; yearname: string }[];
  yearCode: string;
  onYearChange: (code: string) => void;
  yearsLoading: boolean;
  cycles: { cyclecode: string; cyclename: string }[];
  cycleCode: string;
  onCycleChange: (code: string) => void;
  cyclesLoading: boolean;
  // 'compact' matches the Subject & Question / Marks Schema rows, 'settings' the Config Settings row.
  variant: 'compact' | 'settings';
  /** Forces the "Select Cycle" dropdown disabled, independent of
   *  cyclesLoading/cycles.length - true while get-config-info returns a
   *  saved config for the selection in Config Settings (Delete Config is
   *  enabled on the same condition), false once it answers null. Shared
   *  across all three sections since this is one shared dropdown instance. */
  cycleDisabled?: boolean;
}

// Year + Cycle dropdowns shown right after the Organization dropdown on Config Settings,
// Subject & Question and Marks Schema. State lives in the dashboard so all three stay in sync.
const YearCycleDropdowns: React.FC<YearCycleDropdownsProps> = ({
  years, yearCode, onYearChange, yearsLoading, cycles, cycleCode, onCycleChange, cyclesLoading, variant, cycleDisabled,
}) => {
  const isSettings = variant === 'settings';
  const labelClass = isSettings
    ? 'block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2'
    : 'text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1';
  const selectClass = isSettings
    ? 'w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium disabled:opacity-50'
    : 'w-full px-3 py-1.5 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-[#2563eb] focus:ring-1 focus:ring-[#2563eb]/30 appearance-none cursor-pointer text-gray-700 font-medium disabled:opacity-60';
  const wrapperClass = isSettings ? 'w-40' : 'flex flex-col w-40';
  const chevronClass = isSettings
    ? 'absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none'
    : 'absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none';
  return (
    <>
      <div className={wrapperClass}>
        <label className={labelClass}>Select Year</label>
        <div className="relative">
          <select
            id="header-year-select"
            value={yearCode}
            onChange={e => onYearChange(e.target.value)}
            disabled={yearsLoading}
            className={selectClass}
          >
            {yearsLoading
              ? <option>Loading...</option>
              : years.map(y => (
                  <option key={y.yearcode} value={y.yearcode}>{y.yearname || y.yearcode}</option>
                ))}
          </select>
          <ChevronDown className={chevronClass} />
        </div>
      </div>
      <div className={wrapperClass}>
        <label className={labelClass}>Select Cycle</label>
        {cycleDisabled ? (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                {/* Disabled <select>s don't reliably fire hover events in
                   every browser - wrapping the relative container (not the
                   select itself) in the trigger keeps hover detection
                   working regardless. */}
                <div className="relative">
                  <select
                    id="header-cycle-select"
                    value={cycleCode}
                    onChange={e => onCycleChange(e.target.value)}
                    disabled
                    className={selectClass}
                  >
                    {cycles.map(c => (
                      <option key={c.cyclecode} value={c.cyclecode}>{c.cyclename || c.cyclecode}</option>
                    ))}
                  </select>
                  <ChevronDown className={chevronClass} />
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="bg-gray-900 text-white border-none text-[10px]">
                A configuration is saved for this cycle. Delete it to choose a different cycle.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          <div className="relative">
            <select
              id="header-cycle-select"
              value={cycleCode}
              onChange={e => onCycleChange(e.target.value)}
              disabled={cyclesLoading || cycles.length === 0}
              className={selectClass}
            >
              {cyclesLoading
                ? <option>Loading...</option>
                : cycles.length === 0
                  ? <option value="">No cycles</option>
                  : cycles.map(c => (
                      <option key={c.cyclecode} value={c.cyclecode}>{c.cyclename || c.cyclecode}</option>
                    ))}
            </select>
            <ChevronDown className={chevronClass} />
          </div>
        )}
      </div>
    </>
  );
};

/**
 * Memoized: every prop is dashboard state or a state setter, so the dropdowns
 * re-render only when what they show changes, not on every dashboard render.
 */
const MemoizedYearCycleDropdowns = React.memo(YearCycleDropdowns);
export { MemoizedYearCycleDropdowns as YearCycleDropdowns };
