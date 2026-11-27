import { useState, useEffect, useRef } from 'react';
import axios from 'axios';

import type { CycleInstanceOption } from '../types';

/**
 * Cycle Configuration data, shared by Config Settings and Subject & Question so
 * both pick a cycle the same way. The header's "Select Cycle" holds a cycle
 * TYPE (Annual / Semi-Annual / Quarterly); get-cycle-info with that non-zero
 * CycleTypeId returns the actual cycles of the type. When a list loads,
 * `preferredCode` is selected if the list has it (so a page opens on the cycle
 * chosen on the other page), otherwise the first cycle.
 *
 * `cycleInstancesReady` is true only once the list for the current
 * org/customer/year/type has finished loading, so a caller can wait for it
 * instead of acting on the previous selection mid-switch.
 */
export const useCycleInstances = (apiBase: string, orgCode: string, custCode: string, yearCode: string, cycleTypeId: string, preferredCode?: string) => {
  // Read when a list arrives, not a reason to reload it.
  const preferredCodeRef = useRef(preferredCode);
  preferredCodeRef.current = preferredCode;
  const [cycleInstances, setCycleInstances] = useState<CycleInstanceOption[]>([]);
  const [cycleInstancesLoading, setCycleInstancesLoading] = useState(false);
  const [cycleInstancesError, setCycleInstancesError] = useState<string | null>(null);
  // The selected cycle card - defaults to the first one returned.
  const [selectedCycleInstanceCode, setSelectedCycleInstanceCode] = useState<string | null>(null);
  const requestKey = `${orgCode}|${custCode}|${yearCode}|${cycleTypeId}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    const key = `${orgCode}|${custCode}|${yearCode}|${cycleTypeId}`;
    // OrgCode is required by get-cycle-info; an empty one (organizations
    // still loading) would only get a 400, so wait for it like the year/type.
    if (!orgCode || !yearCode || !cycleTypeId) {
      setCycleInstances([]);
      setSelectedCycleInstanceCode(null);
      setCycleInstancesLoading(false);
      setLoadedKey(key);
      return;
    }
    let cancelled = false;
    const fetchCycleInstances = async () => {
      setCycleInstancesLoading(true);
      setCycleInstancesError(null);
      try {
        const res = await axios.get(`${apiBase}/get-cycle-info`, {
          params: { OrgCode: orgCode, CustCode: custCode, YearCode: yearCode, CycleTypeId: cycleTypeId },
        });
        const data = res?.data;
        const arr: any[] = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        const mapped: CycleInstanceOption[] = arr
          .filter(item => item && typeof item === 'object')
          .map((item: any) => ({
            cycleid: String(item.cycleid ?? item.cycleId ?? ''),
            cyclename: String(item.cyclename ?? item.cycleName ?? ''),
            cyclecode: String(item.cyclecode ?? item.cycleCode ?? ''),
            yearcode: String(item.yearcode ?? item.yearCode ?? yearCode),
            cycletypeid: String(item.cycletypeid ?? item.cycleTypeId ?? ''),
          }))
          .filter(c => c.cyclecode && c.cyclename);
        if (!cancelled) {
          const preferred = preferredCodeRef.current;
          setCycleInstances(mapped);
          setSelectedCycleInstanceCode(
            preferred && mapped.some(c => c.cyclecode === preferred)
              ? preferred
              : (mapped.length > 0 ? mapped[0].cyclecode : null),
          );
        }
      } catch (error) {
        console.error('Error fetching cycles for the selected cycle type:', error);
        if (!cancelled) {
          setCycleInstances([]);
          setSelectedCycleInstanceCode(null);
          setCycleInstancesError('Unable to load cycles');
        }
      } finally {
        if (!cancelled) {
          setCycleInstancesLoading(false);
          setLoadedKey(key);
        }
      }
    };
    fetchCycleInstances();
    return () => { cancelled = true; };
  }, [apiBase, orgCode, custCode, yearCode, cycleTypeId]);

  return {
    cycleInstances,
    cycleInstancesLoading,
    cycleInstancesError,
    selectedCycleInstanceCode,
    setSelectedCycleInstanceCode,
    cycleInstancesReady: !cycleInstancesLoading && loadedKey === requestKey,
  };
};
