import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, LogOut, ChevronDown, ChevronLeft, Settings, ShieldCheck } from "lucide-react";
import axios from 'axios';
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { RoleManagementSection } from './super-admin/components/role-management/RoleManagementSection';
import { SettingsSection } from './super-admin/components/settings/SettingsSection';
import { SubjectQuestionPanel } from './super-admin/components/subject-question/SubjectQuestionPanel';
import { YearCycleDropdowns } from './super-admin/components/YearCycleDropdowns';
import { API_BASE1 } from './super-admin/constants';
import type { ActiveSection, Organization } from './super-admin/types';
import { CUST_CODE } from "@/lib/customer";

const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  // Lands on the first menu entry, since Dashboard is no longer in the menu.
  const [activeSection, setActiveSection] = useState<ActiveSection>('role-management');
  // Subject & Question is hidden by default and only offered once the Evaluation
  // stage is selected in Config Settings, which reports every change through
  // onStagesChange. Nothing is remembered from an earlier visit, so a fresh load
  // starts hidden until Config Settings shows Evaluation selected.
  const [isEvaluationStageOn, setIsEvaluationStageOn] = useState(false);
  // Drop the flag older builds remembered, so it can't linger in the browser.
  useEffect(() => {
    try { localStorage.removeItem('stage_evaluation_on'); } catch { /* storage unavailable */ }
  }, []);
  const handleStagesChange = React.useCallback(
    (stages: { evaluation: boolean }) => setIsEvaluationStageOn(!!stages.evaluation),
    []
  );
  // Collapsed sidebar: icons only, and the panel name next to the logo is dropped.
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(false);
  
  const loggedInRole = typeof window !== 'undefined' ? (sessionStorage.getItem('userRole') || 'superadmin').toLowerCase() : 'superadmin';
  const loggedInCustomer = typeof window !== 'undefined' ? sessionStorage.getItem('customerCode') || CUST_CODE : CUST_CODE;
  const loggedInOrg = typeof window !== 'undefined' ? sessionStorage.getItem('orgCode') || '' : '';
  const isAdmin = loggedInRole === 'admin';

  const [selectedCustomer, setSelectedCustomer] = useState(isAdmin ? loggedInCustomer : CUST_CODE);
  const [selectedOrg, setSelectedOrg] = useState(isAdmin ? loggedInOrg : '');
  // The organization (organizationid) and actual cycle (cyclecode) picked on
  // Config Settings or Subject & Question, so switching between the two keeps
  // the same selection. Year and cycle type already live here (header).
  const [sharedOrgId, setSharedOrgId] = useState('');
  const [sharedCycleCode, setSharedCycleCode] = useState('');

  // ── Year / Cycle state for the header dropdowns (used by Subject & Question) ──
  const [headerYears, setHeaderYears] = useState<{ yearid: string; yearname: string; yearcode: string }[]>([]);
  const [headerSelectedYearCode, setHeaderSelectedYearCode] = useState('');
  const [headerYearsLoading, setHeaderYearsLoading] = useState(false);
  const [headerCycles, setHeaderCycles] = useState<{ cycleid: string; cyclename: string; cyclecode: string }[]>([]);
  const [headerSelectedCycleCode, setHeaderSelectedCycleCode] = useState('');
  const [headerCyclesLoading, setHeaderCyclesLoading] = useState(false);
  // Mirrors SettingsSection's get-cycletype-config-info result: the numeric
  // cycletypeid of the cycle-type config found for the current org/year, or
  // null if none exists. When set, the matching entry in headerCycles is
  // pre-selected (it does not lock the dropdown - see headerConfigFound).
  const [headerCycleTypeConfigId, setHeaderCycleTypeConfigId] = useState<string | null>(null);
  // Whether get-config-info returned a saved config for the year/cycle
  // selected in Config Settings (reported through onConfigPresenceChange).
  // "Select Cycle" is locked exactly while this is true, and Delete Config is
  // enabled on the same condition; a null response (e.g. after a delete)
  // unlocks the dropdown and disables Delete Config.
  const [headerConfigFound, setHeaderConfigFound] = useState(false);

  // Once both the configured cycletypeid and the header's cycle-type list
  // are available, select the matching cycle type. headerCycles may still be
  // loading when headerCycleTypeConfigId resolves (both depend on the same
  // year change but via separate effects), so this only selects once a match
  // is actually found - never on a stale/empty list.
  useEffect(() => {
    if (headerCycleTypeConfigId === null) return;
    const match = headerCycles.find(c => c.cycleid === headerCycleTypeConfigId);
    if (match) setHeaderSelectedCycleCode(match.cyclecode);
  }, [headerCycleTypeConfigId, headerCycles]);

  // Fetch years once on mount
  useEffect(() => {
    const fetchHeaderYears = async () => {
      setHeaderYearsLoading(true);
      try {
        const res = await axios.get(`${API_BASE1}/get-year-data`);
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
        setHeaderYears(mapped);
        if (mapped.length > 0) setHeaderSelectedYearCode(mapped[0].yearcode);
      } catch (error) {
        console.error('Error fetching years for header:', error);
      } finally {
        setHeaderYearsLoading(false);
      }
    };
    fetchHeaderYears();
  }, []);

  // get-cycle-info powers the shared "Select Cycle" dropdown: YearCode comes
  // from the Select Year dropdown right above it (headerSelectedYearCode),
  // CycleTypeId is always 0 (list every type for the year). The response's
  // cycletypename is what's shown; cycletypecode is the option value kept in
  // headerSelectedCycleCode. headerCycles/headerSelectedCycleCode keep their
  // existing {cycleid, cyclename, cyclecode} shape - reusing the exact same
  // state and the same YearCycleDropdowns rendering (~L586) that used to
  // show specific cycles, so nothing else needs to change to show cycle
  // types there instead.
  // Admin users skip the organization-details fetch below (pre-scoped to
  // their own org), so selectedOrg already holds their org CODE directly
  // rather than an organizationid to look up. Empty until organization-details
  // has answered.
  const headerOrgCode = isAdmin
    ? selectedOrg
    : (organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationcode || '');
  useEffect(() => {
    // Picking a different year means the previous year's lock no longer
    // applies - clear it so the dropdown isn't left stuck disabled/locked
    // while the new year's get-config-info result is pending (Config
    // Settings reports it again once that answers).
    setHeaderCycleTypeConfigId(null);
    setHeaderConfigFound(false);
    // OrgCode is required by get-cycle-info (400 "The OrgCode field is
    // required" without it), and the years usually load before the
    // organizations - wait for the org instead of sending OrgCode=.
    if (!headerSelectedYearCode || !headerOrgCode) {
      setHeaderCycles([]);
      setHeaderSelectedCycleCode('');
      return;
    }
    let cancelled = false;
    const fetchHeaderCycleTypes = async () => {
      setHeaderCyclesLoading(true);
      setHeaderCycles([]);
      setHeaderSelectedCycleCode('');
      try {
        const res = await axios.get(`${API_BASE1}/get-cycle-info`, {
          params: { OrgCode: headerOrgCode, CustCode: selectedCustomer, YearCode: headerSelectedYearCode, CycleTypeId: 0 },
        });
        const data = res?.data;
        const arr: any[] = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        const mapped = arr
          .filter(item => item && typeof item === 'object')
          .map((item: any) => ({
            cycleid: String(item.cycletypeid ?? item.cycleTypeId ?? ''),
            cyclename: String(item.cycletypename ?? item.cycleTypeName ?? ''),
            cyclecode: String(item.cycletypecode ?? item.cycleTypeCode ?? ''),
          }))
          .filter(c => c.cyclecode && c.cyclename);
        if (!cancelled) {
          setHeaderCycles(mapped);
          if (mapped.length > 0) setHeaderSelectedCycleCode(mapped[0].cyclecode);
        }
      } catch (error) {
        console.error('Error fetching cycle types for header:', error);
        if (!cancelled) setHeaderCycles([]);
      } finally {
        if (!cancelled) setHeaderCyclesLoading(false);
      }
    };
    fetchHeaderCycleTypes();
    return () => { cancelled = true; };
  }, [headerSelectedYearCode, headerOrgCode, selectedCustomer]);

  React.useEffect(() => {
    // Admin users are pre-scoped to their org — no need to load all orgs
    if (isAdmin) return;

    const fetchOrganizations = async () => {
      try {
        setLoadingOrgs(true);
        const orgRes = await axios.get(
          `${API_BASE1}/organization-details?CustCode=${CUST_CODE}`,
          { headers: { 'accept': '*/*' } }
        );
        const orgData = orgRes.data?.data;
        if (orgData && Array.isArray(orgData)) {
          setOrganizations(orgData);
          if (orgData.length > 0) {
            setSelectedOrg(String(orgData[0].organizationid));
          }
        }
      } catch (error) {
        console.error('Error fetching organizations:', error);
      } finally {
        setLoadingOrgs(false);
      }
    };
    fetchOrganizations();
  }, [isAdmin]);

  // headerSelectedCycleCode (bound to the "Select Cycle" dropdown) holds a
  // cycletypecode (e.g. "QTR"); the Cycles card grid in SettingsSection
  // needs the matching numeric cycletypeid for its own get-cycle-info call.
  const headerSelectedCycleTypeId = headerCycles.find(c => c.cyclecode === headerSelectedCycleCode)?.cycleid || '';

  const renderYearCycle = (variant: 'compact' | 'settings') => (
    <YearCycleDropdowns
      years={headerYears}
      yearCode={headerSelectedYearCode}
      onYearChange={setHeaderSelectedYearCode}
      yearsLoading={headerYearsLoading}
      cycles={headerCycles}
      cycleCode={headerSelectedCycleCode}
      onCycleChange={setHeaderSelectedCycleCode}
      cyclesLoading={headerCyclesLoading || (!headerOrgCode && loadingOrgs)}
      cycleDisabled={headerConfigFound}
      variant={variant}
    />
  );


  const displayName = (() => {
    try {
      const raw = sessionStorage.getItem('userInfo');
      if (raw) {
        const info = JSON.parse(raw);
        const name = (info?.username || '').toString().trim();
        if (name) return name;
      }
    } catch { /* unreadable userInfo: fall back to the stored username */ }
    return sessionStorage.getItem('username') || 'Super Admin';
  })();

  const handleLogout = () => {
    ['isLogin', 'userInfo', 'username', 'password', 'userCode', 'orgCode', 'customerCode', 'userRole']
      .forEach(k => sessionStorage.removeItem(k));
    navigate('/login');
  };

  // Menu order: Role Management, Config Settings, Subject & Question, Marks Schema.
  // Dashboard is no longer offered in the menu; Admin additionally loses the
  // subject and marks sections.
  // `description` is the sidebar's second line (and its collapsed tooltip).
  const allNavItems: { key: ActiveSection; label: string; description: string; icon: React.ReactNode }[] = [
    { key: 'role-management', label: isAdmin ? 'User Management' : 'Role Management', description: isAdmin ? 'Users and access' : 'Roles, users and access', icon: <ShieldCheck className="w-5 h-5" /> },
    { key: 'settings', label: 'Config Settings', description: 'Stages, OCR and evaluation', icon: <Settings className="w-5 h-5" /> },
    // Marking schemes are uploaded from Subject & Question now, so they no longer
    // need a page of their own.
    { key: 'subject-question', label: 'Subject & Question', description: 'Subjects, marking schemes', icon: <BookOpen className="w-5 h-5" /> },
  ];
  const navItems = allNavItems.filter(item => {
    // Hidden from admins, and from everyone while Evaluation is not selected.
    if (item.key === 'subject-question') return !isAdmin && isEvaluationStageOn;
    return true;
  });

  // The item can disappear while its own page is open, so don't leave a page up
  // that the menu no longer offers.
  useEffect(() => {
    if (activeSection === 'subject-question' && (isAdmin || !isEvaluationStageOn)) {
      setActiveSection('settings');
    }
  }, [activeSection, isAdmin, isEvaluationStageOn]);


  return (

    <div className="h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/30 flex overflow-hidden">
      {/* Left Sidebar. Below lg it is always the narrow icon rail (labels and
          the toggle are lg-only), exactly as before; from lg up the toggle
          switches between the full menu and the icon rail. */}
      {/* z-40: the collapse toggle sticks out over the page, so the sidebar
          must sit above the page's sticky bars (Config Settings' filter bar is
          z-30) or they hide the toggle's right half; dialogs, dropdowns and
          tooltips are z-50, so they still cover it. */}
      <aside
        aria-label="Admin navigation"
        className={`relative z-40 flex shrink-0 flex-col border-r border-gray-200/70 bg-gradient-to-b from-white via-white to-blue-50/40 shadow-[4px_0_24px_-12px_rgba(16,24,40,0.12)] transition-[width] duration-300 ease-in-out motion-reduce:transition-none ${isSidebarCollapsed ? 'w-20' : 'w-16 lg:w-60'}`}
      >
        {/* Brand row */}
        <div className={`flex h-16 shrink-0 items-center border-b border-gray-100 ${isSidebarCollapsed ? 'justify-center px-2' : 'justify-center px-2 lg:justify-start lg:px-4'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/lovable-uploads/b5b0f5a8-9552-4635-8c44-d5e6f994179c.png"
              alt="AI-Levate"
              className={`h-7 w-auto object-contain ${isSidebarCollapsed ? 'max-w-[48px]' : ''}`}
            />
            <div className={`${isSidebarCollapsed ? 'hidden' : 'hidden lg:block'} min-w-0`}>
              <p className="truncate text-sm font-bold text-gray-900">Admin Panel</p>
              <p className="truncate text-[11px] font-medium text-blue-600">{isAdmin ? 'Admin' : 'Super Admin'}</p>
            </div>
          </div>
        </div>

        {/* Collapse/expand toggle: round chevron pinned on the right border,
            half outside the sidebar, level with the "MENU" label just below
            the brand row: 64px brand row + 16px nav padding + half the label
            row ≈ 88px centre, minus half the 28px button = 74px. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(prev => !prev)}
              aria-label={isSidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
              aria-expanded={!isSidebarCollapsed}
              className="absolute -right-3.5 top-[74px] z-30 hidden h-7 w-7 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-600 shadow-md shadow-blue-900/10 transition-colors duration-200 hover:border-blue-600 hover:bg-blue-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 lg:flex"
            >
              <ChevronLeft className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${isSidebarCollapsed ? 'rotate-180' : ''}`} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8} className="border-gray-800 bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg">
            {isSidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
          </TooltipContent>
        </Tooltip>

        <nav aria-label="Admin sections" className={`flex-1 overflow-y-auto overflow-x-hidden py-4 ${isSidebarCollapsed ? 'px-3' : 'px-2 lg:px-3'}`}>
          {/* Collapsed, the label keeps its row (invisible) so the toggle beside
              it has its own lane and the icons don't shift when toggling. */}
          <p className={`${isSidebarCollapsed ? 'invisible' : 'hidden lg:block'} px-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400`}>Menu</p>
          <ul className="space-y-1">
            {navItems.map(item => {
              const isActive = activeSection === item.key;
              return (
                <li key={item.key}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setActiveSection(item.key)}
                        aria-current={isActive ? 'page' : undefined}
                        // The text is hidden on the icon rail, so the name lives here.
                        aria-label={item.label}
                        className={`group relative flex w-full items-center rounded-xl text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${isSidebarCollapsed ? 'justify-center p-1.5' : 'justify-center p-1.5 lg:justify-start lg:gap-3 lg:px-2 lg:py-2'} ${isActive ? 'bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-md shadow-blue-500/25' : 'text-gray-600 hover:bg-blue-50/80 hover:text-blue-700'}`}
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${isActive ? 'bg-white/15 text-white' : 'bg-white text-gray-500 ring-1 ring-inset ring-gray-200 group-hover:text-blue-600 group-hover:ring-blue-200'}`}>
                          {item.icon}
                        </span>
                        <span className={`${isSidebarCollapsed ? 'hidden' : 'hidden lg:block'} min-w-0 flex-1`}>
                          <span className="block truncate text-sm font-semibold leading-5">{item.label}</span>
                          <span className={`block truncate text-[11px] leading-4 ${isActive ? 'text-blue-100' : 'text-gray-400 group-hover:text-blue-500'}`}>{item.description}</span>
                        </span>
                      </button>
                    </TooltipTrigger>
                    {/* Needed only while the labels are hidden: always on the
                        collapsed rail, and below lg on the expanded one. */}
                    <TooltipContent
                      side="right"
                      sideOffset={10}
                      className={`border-gray-800 bg-gray-900 px-3 py-2 text-white shadow-lg ${isSidebarCollapsed ? '' : 'lg:hidden'}`}
                    >
                      <p className="text-xs font-semibold">{item.label}</p>
                      <p className="text-[11px] text-gray-300">{item.description}</p>
                    </TooltipContent>
                  </Tooltip>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      {/* Main Content */}
      <div className={`flex-1 flex flex-col overflow-hidden`}>
        {/* Top bar - visible for all roles. Exactly h-16 like the sidebar's
            brand row, so the two bottom borders line up into one bar. */}
        {(() => {
          const activeNavItem = navItems.find(n => n.key === activeSection);
          const roleLabel = isAdmin ? 'Admin' : 'Super Admin';
          const initial = displayName.charAt(0).toUpperCase();
          return (
            <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-gray-100 bg-white/90 px-6 backdrop-blur supports-[backdrop-filter]:bg-white/80">
              {/* Current section */}
              <div className="flex min-w-0 items-center gap-3">
                {activeNavItem && (
                  <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100 sm:flex">
                    {activeNavItem.icon}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400">
                    Admin Panel
                  </p>
                  <h1 className="truncate text-lg font-bold leading-tight tracking-tight text-gray-900">
                    {activeNavItem?.label}
                  </h1>
                </div>
              </div>

              {/* Account: name and avatar open a small menu with Logout. */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="group flex shrink-0 items-center gap-3 rounded-full border border-gray-200 bg-white py-1 pl-1 pr-3 shadow-sm outline-none transition-all duration-200 hover:border-blue-200 hover:shadow-md focus-visible:ring-2 focus-visible:ring-blue-300 data-[state=open]:border-blue-300 data-[state=open]:ring-2 data-[state=open]:ring-blue-100"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-500 text-sm font-bold text-white shadow-sm ring-2 ring-white">
                      {initial}
                    </span>
                    <span className="hidden text-left sm:block">
                      <span className="block max-w-[160px] truncate text-sm font-semibold leading-tight text-gray-800">{displayName}</span>
                      <span className="mt-0.5 inline-flex rounded-full bg-blue-50 px-2 py-px text-[10px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-100">{roleLabel}</span>
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={8} className="w-64 rounded-xl p-1.5 shadow-lg">
                  <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2 font-normal">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-500 text-sm font-bold text-white">
                      {initial}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-800">{displayName}</span>
                      <span className="block text-xs font-medium text-blue-600">{roleLabel}</span>
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={handleLogout}
                    className="cursor-pointer rounded-lg text-red-600 focus:bg-red-50 focus:text-red-600"
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </header>
          );
        })()}

        <main className={`flex-1 overflow-hidden ${activeSection === 'subject-question' ? 'flex flex-col p-4' : activeSection === 'settings' ? 'flex flex-col p-0' : activeSection === 'role-management' ? 'flex flex-col p-0' : 'overflow-auto p-6'}`}>
          {activeSection === 'subject-question' && (
            <div className="flex flex-col flex-1 overflow-hidden">
              <SubjectQuestionPanel
                yearCode={headerSelectedYearCode}
                // The header cycle is a cycle TYPE; the panel's own Cycle
                // Configuration card picks the actual cycle, as in Settings.
                selectedCycleTypeId={headerSelectedCycleTypeId}
                yearCycleSelector={renderYearCycle('settings')}
                sharedOrgId={sharedOrgId}
                onSharedOrgChange={setSharedOrgId}
                sharedCycleCode={sharedCycleCode}
                onSharedCycleCodeChange={setSharedCycleCode}
              />
            </div>
          )}


          {activeSection === 'settings' && (
            <div className="flex flex-col flex-1 overflow-hidden bg-slate-50/50">
              <SettingsSection
                API_BASE1={API_BASE1}
                yearCode={headerSelectedYearCode}
                cycleCode={headerSelectedCycleCode}
                selectedCycleTypeId={headerSelectedCycleTypeId}
                yearCycleSelector={renderYearCycle('settings')}
                onStagesChange={handleStagesChange}
                onCycleTypeConfigResolved={setHeaderCycleTypeConfigId}
                onConfigPresenceChange={setHeaderConfigFound}
                sharedOrgId={sharedOrgId}
                onSharedOrgChange={setSharedOrgId}
                sharedCycleCode={sharedCycleCode}
                onSharedCycleCodeChange={setSharedCycleCode}
              />
            </div>
          )}

          {activeSection === 'role-management' && (
            <div className="flex flex-col flex-1 overflow-hidden">
              <RoleManagementSection />
            </div>
          )}
        </main>

        <footer className="bg-white border-t border-gray-100 px-6 py-3 shrink-0">
          <p className="text-center text-xs text-gray-400">Copyright &copy; 2026 | Excelsoft Technologies Ltd. | Version: V.1.0.0</p>
        </footer>
      </div>
    </div>

  );
};

export default SuperAdminDashboard;
