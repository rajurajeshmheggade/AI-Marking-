import { memo } from 'react';
import { CheckCircle2, Calendar } from "lucide-react";

import { SETTINGS_CARD_CLASS } from '../../styles';
import type { CycleInstanceOption } from '../../types';
import { SettingsSectionHeader } from './SettingsSectionHeader';

export interface CycleConfigurationCardProps {
  id?: string;
  cycles: CycleInstanceOption[];
  loading: boolean;
  error: string | null;
  selectedCode: string | null;
  onSelect: (cycleCode: string) => void;
}

/** The Cycle Configuration card: one selectable card per actual cycle. */
const CycleConfigurationCard = ({
  id,
  cycles,
  loading,
  error,
  selectedCode,
  onSelect,
}: CycleConfigurationCardProps) => (
  <div id={id} className={`${SETTINGS_CARD_CLASS} overflow-visible`}>
    <SettingsSectionHeader
      icon={Calendar}
      accent="blue"
      title="Cycle Configuration"
      description={'Select the cycle these settings apply to.'}
    />
    <div className="p-6">
      {/* Cycles for the selected year + cycle type - the type itself comes from
          the "Select Cycle" dropdown above, not a selector duplicated here. */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 rounded-xl bg-gray-100 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <p className="text-sm text-gray-500">{error}</p>
      ) : cycles.length === 0 ? (
        <p className="text-sm text-gray-500">No cycles for this year and cycle type.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cycles.map(cycle => {
            const cycleActive = selectedCode === cycle.cyclecode;
            return (
              <button
                key={cycle.cycleid || cycle.cyclecode}
                type="button"
                onClick={() => onSelect(cycle.cyclecode)}
                aria-pressed={cycleActive}
                className={`relative flex flex-col items-start gap-1 rounded-xl px-4 py-4 text-left transition-all duration-200 ${
                  cycleActive
                    ? 'border-2 border-[#2563eb] bg-blue-50/60 shadow-sm hover:shadow-md'
                    : 'border border-gray-200 bg-white hover:-translate-y-0.5 hover:border-gray-300 hover:shadow-md'
                }`}
              >
                {cycleActive && (
                  <CheckCircle2 className="absolute top-3 right-3 w-5 h-5 text-[#2563eb]" />
                )}
                <span className={`text-sm font-semibold pr-6 ${cycleActive ? 'text-blue-800' : 'text-gray-800'}`}>{cycle.cyclename}</span>
                <span className={`text-xs font-medium ${cycleActive ? 'text-blue-600' : 'text-gray-500'}`}>Code: {cycle.cyclecode}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  </div>
);

/**
 * Memoized: its props come from useCycleInstances state and its stable setter, so
 * Config Settings' frequent re-renders (every edit) skip the cycle grid.
 */
const MemoizedCycleConfigurationCard = memo(CycleConfigurationCard);
export { MemoizedCycleConfigurationCard as CycleConfigurationCard };
