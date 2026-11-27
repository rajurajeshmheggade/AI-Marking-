import { useState, useEffect, useRef } from 'react';
import { toast } from "sonner";
import axios from 'axios';

import { useCycleInstances } from '../../hooks/useCycleInstances';
import type { CycleScope, CycleInstanceOption } from '../../types';
import { DialogSelectField } from './DialogSelectField';

export interface CycleScopeFieldsProps {
  apiBase: string;
  /** Organization CODE, as get-cycle-info expects. Empty = none chosen yet. */
  orgCode: string;
  custCode: string;
  initialYearCode?: string;
  initialCycleTypeId?: string;
  initialCycleCode?: string;
  onChange: (scope: CycleScope) => void;
}

/**
 * Academic year · Select cycle · Cycle configuration - the same three-step
 * choice the page header and its Cycle Configuration make, for use inside a
 * dialog:
 *   - years from get-year-data;
 *   - cycle types from get-cycle-info (CycleTypeId=0), locked to the
 *     organization's configured type when get-cycletype-config-info has one,
 *     exactly like the page's "Select Cycle";
 *   - the actual cycles of that type via useCycleInstances, as on the page.
 * Opens on the page's current year / type / cycle (initial*) when they exist.
 * Every change is reported through onChange. Mount it only while its dialog is
 * open, so each opening starts again from the page's selection.
 */
export const CycleScopeFields = ({
  apiBase,
  orgCode,
  custCode,
  initialYearCode = '',
  initialCycleTypeId = '',
  initialCycleCode = '',
  onChange,
}: CycleScopeFieldsProps) => {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // ── Years ──
  const [years, setYears] = useState<{ yearid: string; yearname: string; yearcode: string }[]>([]);
  const [yearsLoading, setYearsLoading] = useState(true);
  const [yearCode, setYearCode] = useState('');
  useEffect(() => {
    let cancelled = false;
    const fetchYears = async () => {
      setYearsLoading(true);
      try {
        const res = await axios.get(`${apiBase}/get-year-data`);
        const data = res?.data;
        const arr: any[] = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        const mapped = arr
          .filter(item => item && typeof item === 'object')
          .map((item: any) => ({
            yearid: String(item.yearid ?? item.yearId ?? ''),
            yearname: String(item.yearname ?? item.yearName ?? ''),
            yearcode: String(item.yearcode ?? item.yearCode ?? ''),
          }))
          .filter(y => y.yearcode);
        if (cancelled) return;
        setYears(mapped);
        setYearCode(mapped.some(y => y.yearcode === initialYearCode) ? initialYearCode : (mapped[0]?.yearcode ?? ''));
      } catch (error) {
        console.error('Error fetching years:', error);
        if (!cancelled) toast.error('Unable to load years. Please try again.');
      } finally {
        if (!cancelled) setYearsLoading(false);
      }
    };
    fetchYears();
    return () => { cancelled = true; };
    // initialYearCode is only the opening default.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  // ── Cycle types (+ the organization's configured type, which locks it) ──
  const [cycleTypes, setCycleTypes] = useState<{ cycletypeid: string; cycletypename: string }[]>([]);
  const [cycleTypesLoading, setCycleTypesLoading] = useState(false);
  const [cycleTypesError, setCycleTypesError] = useState<string | null>(null);
  const [cycleTypeId, setCycleTypeId] = useState('');
  const [lockedCycleTypeId, setLockedCycleTypeId] = useState<string | null>(null);
  // The page's type is wanted only for the first list that loads.
  const pendingTypeRef = useRef(initialCycleTypeId);
  useEffect(() => {
    setCycleTypes([]);
    setCycleTypeId('');
    setLockedCycleTypeId(null);
    setCycleTypesError(null);
    setCycleTypesLoading(!!(yearCode && orgCode));
    if (!yearCode || !orgCode) return;
    let cancelled = false;
    const fetchCycleTypes = async () => {
      const [typesRes, configRes] = await Promise.allSettled([
        axios.get(`${apiBase}/get-cycle-info`, { params: { OrgCode: orgCode, CustCode: custCode, YearCode: yearCode, CycleTypeId: 0 } }),
        axios.get(`${apiBase}/get-cycletype-config-info`, { params: { OrgCode: orgCode, CustCode: custCode, AppCode: 'AImarking', YearCode: yearCode } }),
      ]);
      if (cancelled) return;
      if (typesRes.status === 'rejected') {
        console.error('Error fetching cycle types:', typesRes.reason);
        setCycleTypesError('Unable to load cycles');
      }
      const data = typesRes.status === 'fulfilled' ? typesRes.value?.data : null;
      const arr: any[] = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
      const types = arr
        .filter(item => item && typeof item === 'object')
        .map((item: any) => ({
          cycletypeid: String(item.cycletypeid ?? item.cycleTypeId ?? ''),
          cycletypename: String(item.cycletypename ?? item.cycleTypeName ?? ''),
        }))
        .filter(t => t.cycletypeid && t.cycletypename);
      const rows = configRes.status === 'fulfilled' ? configRes.value?.data?.data : null;
      const configured = Array.isArray(rows) && rows.length > 0 && rows[0]?.cycletypeid != null ? String(rows[0].cycletypeid) : null;
      const locked = configured && types.some(t => t.cycletypeid === configured) ? configured : null;
      const preferred = pendingTypeRef.current;
      pendingTypeRef.current = '';
      setCycleTypes(types);
      setLockedCycleTypeId(locked);
      setCycleTypeId(locked ?? (types.some(t => t.cycletypeid === preferred) ? preferred : (types[0]?.cycletypeid ?? '')));
      setCycleTypesLoading(false);
    };
    fetchCycleTypes();
    return () => { cancelled = true; };
  }, [apiBase, orgCode, custCode, yearCode]);

  // ── Actual cycles of the type (same data as the page's Cycle Configuration) ──
  const {
    cycleInstances,
    cycleInstancesLoading,
    cycleInstancesError,
    selectedCycleInstanceCode,
    setSelectedCycleInstanceCode,
    cycleInstancesReady,
  } = useCycleInstances(apiBase, orgCode, custCode, yearCode, cycleTypeId);
  // The page's cycle, applied once to the first list that loads, before the
  // selection is reported - so a caller never sees a different cycle first.
  const [pendingCycleCode, setPendingCycleCode] = useState(initialCycleCode);
  useEffect(() => {
    if (!pendingCycleCode || !cycleTypeId || !cycleInstancesReady) return;
    if (cycleInstances.some(c => c.cyclecode === pendingCycleCode)) setSelectedCycleInstanceCode(pendingCycleCode);
    setPendingCycleCode('');
  }, [pendingCycleCode, cycleTypeId, cycleInstancesReady, cycleInstances, setSelectedCycleInstanceCode]);

  const cycleCode = cycleTypeId && cycleInstancesReady && !pendingCycleCode ? (selectedCycleInstanceCode || '') : '';
  const yearName = years.find(y => y.yearcode === yearCode)?.yearname || yearCode;
  const cycleTypeName = cycleTypes.find(t => t.cycletypeid === cycleTypeId)?.cycletypename || '';
  const cycleName = cycleInstances.find(c => c.cyclecode === cycleCode)?.cyclename || '';
  useEffect(() => {
    onChangeRef.current({ yearCode, yearName, cycleTypeId, cycleTypeName, cycleCode, cycleName });
  }, [yearCode, yearName, cycleTypeId, cycleTypeName, cycleCode, cycleName]);

  const instancesBusy = !!cycleTypeId && (cycleInstancesLoading || !cycleInstancesReady);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <DialogSelectField
        label="Academic Year"
        value={yearCode}
        onChange={setYearCode}
        disabled={yearsLoading || years.length === 0}
      >
        {yearsLoading ? (
          <option value="">Loading...</option>
        ) : years.length === 0 ? (
          <option value="">No years found</option>
        ) : (
          years.map(y => <option key={y.yearid || y.yearcode} value={y.yearcode}>{y.yearname}</option>)
        )}
      </DialogSelectField>

      <DialogSelectField
        label="Select Cycle"
        value={cycleTypeId}
        onChange={setCycleTypeId}
        disabled={!orgCode || cycleTypesLoading || cycleTypes.length === 0 || !!lockedCycleTypeId}
        locked={!!lockedCycleTypeId}
        hint={lockedCycleTypeId ? "Set by this organization's configuration." : undefined}
      >
        {!orgCode ? (
          <option value="">Select an organization</option>
        ) : cycleTypesLoading ? (
          <option value="">Loading...</option>
        ) : cycleTypesError ? (
          <option value="">{cycleTypesError}</option>
        ) : cycleTypes.length === 0 ? (
          <option value="">No cycles for this year</option>
        ) : (
          cycleTypes.map(t => <option key={t.cycletypeid} value={t.cycletypeid}>{t.cycletypename}</option>)
        )}
      </DialogSelectField>

      <DialogSelectField
        label="Cycle Configuration"
        value={selectedCycleInstanceCode ?? ''}
        onChange={v => setSelectedCycleInstanceCode(v || null)}
        disabled={!cycleTypeId || instancesBusy || cycleInstances.length === 0}
      >
        {!cycleTypeId ? (
          <option value="">—</option>
        ) : instancesBusy ? (
          <option value="">Loading...</option>
        ) : cycleInstancesError ? (
          <option value="">{cycleInstancesError}</option>
        ) : cycleInstances.length === 0 ? (
          <option value="">No cycles</option>
        ) : (
          cycleInstances.map(c => <option key={c.cycleid || c.cyclecode} value={c.cyclecode}>{c.cyclename}</option>)
        )}
      </DialogSelectField>
    </div>
  );
};
