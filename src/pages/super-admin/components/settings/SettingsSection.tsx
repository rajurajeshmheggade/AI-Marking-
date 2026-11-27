import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import {
  Award,
  Users,
  Layers,
  ChevronDown,
  ChevronUp,
  Loader2,
  Trash2,
  CheckCircle2,
  Eye,
  X,
  Save,
  ListOrdered,
  Check,
  AlertTriangle,
  User,
  ChevronRight,
  ScanLine,
  AlertCircle,
  FileText,
  Image as ImageIcon,
  Video,
  Calendar,
  Network,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import axios from 'axios';
import { PageLoader } from "@/components/ui/loader";
import KeyedFragment from "@/components/KeyedFragment";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { DEFAULT_THRESHOLD, INDIVIDUAL_STAGES, WORKFLOW_STAGE_ORDER, WORKFLOW_COMBINATIONS, WORKFLOW_STAGE_STYLE } from '../../constants';
import { useCycleInstances } from '../../hooks/useCycleInstances';
import { SETTINGS_ACCENT_STYLES, SETTINGS_CARD_CLASS } from '../../styles';
import type { Organization, SaveConfigInfoRequest, DeleteConfigInfoRequest, SettingsAccent, WorkflowCombination } from '../../types';
import { blockNonDigitCountKeys, toCountValue, toThresholdValue } from '../../utils/numericInput';
import { sanitizePredefinedMapping } from '../../utils/predefinedMapping';
import { TOP_Q_DEFAULT, isTopQUnset, validateTopQValue } from '../../utils/topQuestions';
import { getCombinationInputType } from '../../utils/workflow';
import { CycleConfigurationCard } from './CycleConfigurationCard';
import { SettingsSectionHeader } from './SettingsSectionHeader';
import { TopQFractionInput } from './TopQFractionInput';
import { CUST_CODE } from "@/lib/customer";

export interface SettingsSectionProps {
  API_BASE1: string;
  yearCode: string;
  cycleCode: string;
  /** Numeric cycletypeid matching the "Select Cycle" dropdown's current
   *  selection (that dropdown's own value is a cycletypecode, not the id) -
   *  drives the Cycles card grid below, instead of a selector duplicated
   *  inside this section. */
  selectedCycleTypeId?: string;
  yearCycleSelector: React.ReactNode;
  /** Told about the workflow stages whenever they change, for the sidebar. */
  onStagesChange?: (stages: { segmentation: boolean; indexing: boolean; ocr: boolean; evaluation: boolean }) => void;
  /** Told every time get-cycletype-config-info resolves (on mount, whenever
   *  org/year change, and again after a delete via the loadSettings reload
   *  that follows it), with the found cycletypeid or null if the response's
   *  data array was empty/missing/unreachable. The shell uses a non-null
   *  value only to pre-select that cycle type in "Select Cycle"; whether the
   *  dropdown is locked comes from onConfigPresenceChange below. */
  onCycleTypeConfigResolved?: (cycletypeid: string | null) => void;
  /** Told every time get-config-info answers for the selected year/cycle:
   *  true when it returned a saved config, false when it came back null/empty
   *  (or failed) - including right after Delete Config and Save Settings,
   *  which both reload. The shell locks "Select Cycle" exactly while this is
   *  true, the mirror image of the Delete Config button. */
  onConfigPresenceChange?: (found: boolean) => void;
  /** The organization (organizationid) and actual cycle (cyclecode) last
   *  picked here or on Subject & Question: this page opens on them when its
   *  lists have them (else the first entry), and reports every change back,
   *  so both pages show the same selection. */
  sharedOrgId?: string;
  onSharedOrgChange?: (organizationId: string) => void;
  sharedCycleCode?: string;
  onSharedCycleCodeChange?: (cycleCode: string) => void;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({ API_BASE1, yearCode, selectedCycleTypeId, yearCycleSelector, onStagesChange, onCycleTypeConfigResolved, onConfigPresenceChange, sharedOrgId, onSharedOrgChange, sharedCycleCode, onSharedCycleCodeChange }) => {
  const loggedInRole = typeof window !== 'undefined' ? (sessionStorage.getItem('userRole') || 'superadmin').toLowerCase() : 'superadmin';
  const isAdmin = loggedInRole === 'admin';

  const [selectedCustomer, setSelectedCustomer] = React.useState(CUST_CODE);
  const [organizations, setOrganizations] = React.useState<Organization[]>([]);
  const [selectedOrg, setSelectedOrg] = React.useState<string>("");
  const [loadingOrgs, setLoadingOrgs] = React.useState(true);
  const [loadingSettings, setLoadingSettings] = React.useState(false);

  // Organization chosen on Subject & Question (or earlier here); read when the
  // list arrives, not a reason to reload it.
  const sharedOrgIdRef = React.useRef(sharedOrgId);
  sharedOrgIdRef.current = sharedOrgId;
  React.useEffect(() => {
    if (selectedOrg) onSharedOrgChange?.(selectedOrg);
  }, [selectedOrg, onSharedOrgChange]);

  // Subjects
  const [subjects, setSubjects] = React.useState<any[]>([]);
  const [loadingSubjects, setLoadingSubjects] = React.useState(false);

  React.useEffect(() => {
    const fetchOrganizations = async () => {
      setLoadingOrgs(true);
      try {
        const response = await fetch(`${API_BASE1}/organization-details?CustCode=${selectedCustomer || CUST_CODE}`);
        if (!response.ok) throw new Error('Failed to fetch organizations');
        const data = await response.json();
        const orgData = data.data || data || [];
        setOrganizations(orgData);
        if (orgData.length > 0) {
          // The shared organization when this customer has it, else the first.
          const shared = sharedOrgIdRef.current;
          const defaultOrg = shared && orgData.some((o: Organization) => String(o.organizationid) === shared)
            ? shared
            : String(orgData[0].organizationid);
          setSelectedOrg(defaultOrg);
          // Subjects and settings both load from effects keyed on the
          // selection (organization, year, cycle). Calling loadSettings here too
          // used this first render's loadSettings - before a cycle is picked -
          // and since it ran last its answer for "no cycle" won over the real
          // one, leaving Delete Config disabled for a saved config.
        }
      } catch (error) {
        console.error('Error fetching organizations:', error);
      } finally {
        setLoadingOrgs(false);
      }
    };
    fetchOrganizations();
  }, [API_BASE1, selectedCustomer]);

  // Settings states
  const [passMark, setPassMark] = React.useState<string>('');
  // While a subject pass-mark field is being edited it shows what the user typed,
  // including an empty field after Backspace. Outside editing it falls back to the
  // subject's own value, or to the global pass mark when it has none.
  const [passMarkDrafts, setPassMarkDrafts] = React.useState<Record<string, string>>({});
  const setPassMarkDraft = (subjectCode: string, value: string | null) =>
    setPassMarkDrafts(prev => {
      const next = { ...prev };
      if (value === null) delete next[subjectCode];
      else next[subjectCode] = value;
      return next;
    });
  const [topQuestionsCount, setTopQuestionsCount] = React.useState<string>(TOP_Q_DEFAULT);
  const [topQError, setTopQError] = React.useState<string | null>(null);
  // Per-subject Top N / Total state for the "Subject wise change" grid. Drafts
  // keep what was typed on screen even when it is too invalid to persist, so
  // the field never fights the user by snapping back to the stored value.
  const [topQSubjectErrors, setTopQSubjectErrors] = React.useState<Record<string, string>>({});
  const [topQSubjectDrafts, setTopQSubjectDrafts] = React.useState<Record<string, string>>({});
  const [standardsCount, setStandardsCount] = React.useState<string>('');

  // Subject toggles
  const [isPassMarkSubjectSpecific, setIsPassMarkSubjectSpecific] = React.useState(false);
  const [passMarkSubjectCode, setPassMarkSubjectCode] = React.useState<string>('');

  const [isTopQSubjectSpecific, setIsTopQSubjectSpecific] = React.useState(false);
  const [topQSubjectCode, setTopQSubjectCode] = React.useState<string>('');

  const [isStandardsSubjectSpecific, setIsStandardsSubjectSpecific] = React.useState(false);
  const [standardsSubjectCode, setStandardsSubjectCode] = React.useState<string>('');
  const [isStandardsGlobalOn, setIsStandardsGlobalOn] = React.useState(false);
  // Asked for once Standards Met Count is on: whether the Evaluation workflow is
  // gated on a threshold score, and the OCR threshold it is gated on. 80 unless
  // the organization changes it.
  const [isThresholdDependent, setIsThresholdDependent] = React.useState(false);
  const [ocrThreshold, setOcrThreshold] = React.useState<string>(DEFAULT_THRESHOLD);
  const [isStandardsSubjectOn, setIsStandardsSubjectOn] = React.useState(false);
  const [isStandardsExpanded, setIsStandardsExpanded] = React.useState(false);

  // Candidate Info Extraction (Indexing) state
  const [isCandidateInfoGlobalOn, setIsCandidateInfoGlobalOn] = React.useState(false);

  // OCR Config State
  // Metadata
  const [isMetadataSubjectSpecific, setIsMetadataSubjectSpecific] = React.useState(false);
  const [metadataSubjectCode, setMetadataSubjectCode] = React.useState<string>('');
  const [isMetadataGlobalOn, setIsMetadataGlobalOn] = React.useState(false);
  const [isMetadataSubjectOn, setIsMetadataSubjectOn] = React.useState(false);
  const [isMetadataExpanded, setIsMetadataExpanded] = React.useState(false);
  const [isMetadataAllSubjectsOn, setIsMetadataAllSubjectsOn] = React.useState(false);
  // Question Number Extraction
  const [isQNumSubjectSpecific, setIsQNumSubjectSpecific] = React.useState(false);
  const [qNumSubjectCode, setQNumSubjectCode] = React.useState<string>('');
  const [isQNumGlobalOn, setIsQNumGlobalOn] = React.useState(false);
  const [isQNumSubjectOn, setIsQNumSubjectOn] = React.useState(false);
  const [isQNumExpanded, setIsQNumExpanded] = React.useState(false);
  const [isQNumAllSubjectsOn, setIsQNumAllSubjectsOn] = React.useState(false);

  const [isPassMarkExpanded, setIsPassMarkExpanded] = React.useState(false);
  const [isTopQExpanded, setIsTopQExpanded] = React.useState(false);
  const [predefinedMapping, setPredefinedMapping] = React.useState<Record<string, number[]>>({});
  const [isPredefinedExpanded, setIsPredefinedExpanded] = React.useState(false);
  const [predefinedMaxQuestions, setPredefinedMaxQuestions] = React.useState<number | string>(8);
  const [predefinedMaxImages, setPredefinedMaxImages] = React.useState<number | string>(12);
  // Extension of the page images the predefined mapping refers to (1.png / 1.jpg).
  const [predefinedImageFormat, setPredefinedImageFormat] = React.useState<'png' | 'jpg'>('png');
  // A flexible script maps no pages in advance, so the only thing to ask for is
  // how many questions it can hold. Ten unless the organization changes it.
  const [flexibleMaxQuestions, setFlexibleMaxQuestions] = React.useState<number | string>(10);
  const [openDropdownQNum, setOpenDropdownQNum] = React.useState<number | null>(null);

  // Prompt Selection State
  const [isPromptSubjectSpecific, setIsPromptSubjectSpecific] = React.useState(false);
  const [promptSubjectCode, setPromptSubjectCode] = React.useState<string>('');
  const [selectedPrompt, setSelectedPrompt] = React.useState<string>('generic');
  const [isPromptExpanded, setIsPromptExpanded] = React.useState(false);

  const [isReevalAgentExpanded, setIsReevalAgentExpanded] = React.useState(false);
  const [isReevalAgentGlobalOn, setIsReevalAgentGlobalOn] = React.useState(false);
  const [isReevalAgentSubjectSpecific, setIsReevalAgentSubjectSpecific] = React.useState(false);
  const [isReevalAgentSubjectOn, setIsReevalAgentSubjectOn] = React.useState(false);
  const [isReevalAgentAllSubjectsOn, setIsReevalAgentAllSubjectsOn] = React.useState(false);
  const [reevalAgentSubjectCode, setReevalAgentSubjectCode] = React.useState<string>('');
  const [previewRefreshKey, setPreviewRefreshKey] = React.useState(0);

  const [answerScriptType, setAnswerScriptType] = React.useState<string>('flexible');
  // Default for an organization with nothing saved yet: Segmentation alone.
  const DEFAULT_STAGES = { segmentation: true, indexing: false, ocr: false, evaluation: false };
  const [selectedStages, setSelectedStages] = React.useState<{ segmentation: boolean, indexing: boolean, ocr: boolean, evaluation: boolean }>({ ...DEFAULT_STAGES });

  // This section is the only place the stages can be changed, and the sidebar
  // outside it keys the Subject & Question item off Evaluation, so every change
  // (the saved config loading in, or a checkbox click) is reported up.
  React.useEffect(() => {
    onStagesChange?.(selectedStages);
  }, [selectedStages, onStagesChange]);

  // Standalone Mode: hides Subject Dashboard, removes subject selectors/confirmation,
  // shows only Q1/Q2/Q3 labels, and suppresses the Evaluation workflow UI.
  const [isStandaloneMode, setIsStandaloneMode] = React.useState(false);
  // Standalone OCR only: whether evaluators upload answer images or audio recordings.
  const [standaloneInputType, setStandaloneInputType] = React.useState<'image' | 'audio' | 'video'>('image');
  // "View combinations" dialog in the Workflow Configuration header.
  const [showCombinationsDialog, setShowCombinationsDialog] = React.useState(false);

  // Cycle Configuration: how many cycles this organization's year is split
  // into - Annual (1), Semi-Annual (2) or Quarterly (4). An organization
  // with nothing saved yet defaults to whichever option is first (see the
  // cycleType state below), not hard-coded to Quarterly.
  // Starts on the fallback list's first entry (Annual) - the same "first
  // option selected by default" rule the two loaders below apply once an
  // org's saved cycleType turns out to be missing/invalid.
  const [cycleType, setCycleType] = React.useState<'annual' | 'semiannual' | 'quarterly'>('annual');

  // Cycle Type options, fetched from get-cycle-info for the selected year
  // (see the effect keyed on the `yearCode` prop below). `cycleType`
  // itself keeps its existing 'annual' | 'semiannual' | 'quarterly' value -
  // that's what's already saved/sent in configSetting - so the API's
  // cycletypecode/cycletypename are only used to drive what's shown and to
  // resolve the matching cycletypeid, kept separately in `cycleTypeId` for
  // whatever future call needs the numeric id. Nothing here is hardcoded by
  // this task.
  type CycleTypeApiOption = { cycletypeid: string; cycletypename: string; cycletypecode: string; cyclecount: string };
  const [cycleTypeApiOptions, setCycleTypeApiOptions] = React.useState<CycleTypeApiOption[]>([]);
  const [cycleTypeApiLoading, setCycleTypeApiLoading] = React.useState(false);
  const [cycleTypeApiError, setCycleTypeApiError] = React.useState<string | null>(null);
  const [cycleTypeId, setCycleTypeId] = React.useState<string | null>(null);

  const normalizeCycleTypeCode = (opt: { cycletypecode: string; cycletypename: string }): 'annual' | 'semiannual' | 'quarterly' | null => {
    const code = opt.cycletypecode.trim().toUpperCase();
    const name = opt.cycletypename.trim().toLowerCase();
    if (code === 'ANN' || name.startsWith('annual')) return 'annual';
    if (code === 'SEMI' || name.includes('semi')) return 'semiannual';
    if (code === 'QTR' || name.startsWith('quarter')) return 'quarterly';
    return null;
  };

  // No hard-coded fallback: the card only ever shows what get-cycle-info
  // actually returns. Empty while loading, on an empty response, or on
  // error - the loading/empty/error branches in the JSX below cover that.
  const cycleTypeDisplayOptions = cycleTypeApiOptions
    .map(opt => {
      const value = normalizeCycleTypeCode(opt);
      if (!value) return null;
      const count = Number(opt.cyclecount);
      const hint = Number.isFinite(count) && count > 0 ? `${count} cycle${count === 1 ? '' : 's'}` : '';
      return { value, label: opt.cycletypename || value, hint };
    })
    .filter((o): o is { value: 'annual' | 'semiannual' | 'quarterly'; label: string; hint: string } => !!o);

  // Cycle Type options (Annual / Semi-Annual / Quarterly) for the Cycle
  // Configuration card below, scoped to the same selected year as the cycle
  // list above it (the `yearCode` prop, same source as `yearCycleSelector`).
  // CycleTypeId is always 0 - this call lists every type for the year, not
  // one specific type. OrgCode/CustCode are required by the API (400 "The
  // OrgCode field is required" without OrgCode), so nothing is sent until
  // organization-details has answered and an organization is selected.
  // settingsCycleOrgCode is also what the cycle cards below use.
  const settingsCycleOrgCode = organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationcode || '';
  React.useEffect(() => {
    if (!yearCode || !settingsCycleOrgCode) {
      setCycleTypeApiOptions([]);
      setCycleTypeApiError(null);
      return;
    }
    let cancelled = false;
    const fetchCycleTypes = async () => {
      setCycleTypeApiLoading(true);
      setCycleTypeApiError(null);
      try {
        const res = await axios.get(`${API_BASE1}/get-cycle-info`, {
          params: {
            OrgCode: settingsCycleOrgCode,
            CustCode: selectedCustomer,
            YearCode: yearCode,
            CycleTypeId: 0,
          },
        });
        const data = res?.data;
        const arr: any[] = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        const mapped: CycleTypeApiOption[] = arr
          .filter(item => item && typeof item === 'object')
          .map((item: any) => ({
            cycletypeid: String(item.cycletypeid ?? item.cycleTypeId ?? ''),
            cycletypename: String(item.cycletypename ?? item.cycleTypeName ?? ''),
            cycletypecode: String(item.cycletypecode ?? item.cycleTypeCode ?? ''),
            cyclecount: String(item.cyclecount ?? item.cycleCount ?? ''),
          }))
          .filter(c => c.cycletypeid && c.cycletypename);
        if (!cancelled) setCycleTypeApiOptions(mapped);
      } catch (error) {
        console.error('Error fetching cycle type info:', error);
        if (!cancelled) {
          setCycleTypeApiOptions([]);
          setCycleTypeApiError('Could not load cycle types');
        }
      } finally {
        if (!cancelled) setCycleTypeApiLoading(false);
      }
    };
    fetchCycleTypes();
    return () => { cancelled = true; };
  }, [yearCode, settingsCycleOrgCode, selectedCustomer]);

  // Resolves the numeric id for whichever cycleType is currently selected,
  // once the API options are in - covers both the user clicking a card and
  // cycleType arriving pre-set from a saved config before options load.
  React.useEffect(() => {
    const match = cycleTypeApiOptions.find(opt => normalizeCycleTypeCode(opt) === cycleType);
    setCycleTypeId(match ? match.cycletypeid : null);
  }, [cycleTypeApiOptions, cycleType]);

  // Cards below the Annual/Semi-Annual/Quarterly cards, for the selected
  // year + cycle type. Calls get-cycle-info with CycleTypeId set to
  // whichever cycle type card is active - a non-zero CycleTypeId makes this
  // same endpoint return actual cycle instances (cycleid/cyclename/
  // cyclecode/yearcode/cycletypeid), not the type list CycleTypeId=0 above
  // returns.
  // Shared with Subject & Question (useCycleInstances), so both pages pick a
  // cycle the same way. The selected cycle card is the cycle last chosen on
  // either page when this list has it, else the first one.
  const {
    cycleInstances,
    cycleInstancesLoading,
    cycleInstancesError,
    selectedCycleInstanceCode,
    setSelectedCycleInstanceCode,
  } = useCycleInstances(API_BASE1, settingsCycleOrgCode, selectedCustomer, yearCode, selectedCycleTypeId, sharedCycleCode);
  React.useEffect(() => {
    if (selectedCycleInstanceCode) onSharedCycleCodeChange?.(selectedCycleInstanceCode);
  }, [selectedCycleInstanceCode, onSharedCycleCodeChange]);
  // Whether get-config-info found a saved config for the exact org/year/
  // cycleType/cycleCode combination currently selected - drives the Delete
  // Configuration button's enabled state (null/not-found response = nothing
  // to delete). Set in loadSettings, only once a year/cycleType/cycleCode
  // are all known - before that there's no specific selection to delete.
  const [configExistsForSelection, setConfigExistsForSelectionState] = React.useState(false);
  // Every answer is reported up as well (not just changes), so the shell's
  // "Select Cycle" lock is re-synced even when the value stays the same.
  const setConfigExistsForSelection = React.useCallback((found: boolean) => {
    setConfigExistsForSelectionState(found);
    onConfigPresenceChange?.(found);
  }, [onConfigPresenceChange]);
  // Drives the PageLoader overlay while handleDeleteConfigInfo's own
  // delete-config-info call is in flight (separate from loadingSettings,
  // which only covers the reload that follows a successful delete).
  const [isDeletingConfig, setIsDeletingConfig] = React.useState(false);
  // get-cycletype-config-info (a year-level lookup, no cycle type/cycle code)
  // is only passed up through onCycleTypeConfigResolved, so the shell can
  // pre-select the cycle type that already has a config. It doesn't lock the
  // dropdown or enable Delete Config - it can still name a type after that
  // config was deleted; both follow configExistsForSelection only.

  // (The cycle list for the selected year + cycle type is loaded by
  // useCycleInstances above.)

  // Standards Met Count and Candidate Info Extraction are both hidden in Standalone
  // Mode (it runs a single raw stage with no candidate-info page and no standards
  // scoring), so turning it on forces both off, the same way Candidate Info is
  // cleared when its stage is dropped.
  React.useEffect(() => {
    if (!isStandaloneMode) return;
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (isStandardsGlobalOn) {
      setIsStandardsGlobalOn(false);
      if (org) localStorage.setItem(`org_standards_count_${org.organizationcode}`, '0');
    }
    if (isCandidateInfoGlobalOn) {
      setIsCandidateInfoGlobalOn(false);
      if (org) localStorage.removeItem(`org_seg_candidateinfo_${org.organizationcode}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStandaloneMode, isStandardsGlobalOn, isCandidateInfoGlobalOn, selectedOrg]);

  // Candidate Info Extraction claims 1.png as the candidate information page, so
  // that image stops being taggable to a question. Everything downstream asks
  // firstTaggableImage() rather than hard-coding 1, so flipping the toggle
  // re-shapes the tagging UI immediately with no reload.
  // Predefined answer scripts fix the number of questions, so Top N counts out of
  // Max Questions: the Total box is read-only and follows that value.
  // Max Questions is only asked for on a flexible script, and not when the
  // Evaluation stage is selected.
  const showFlexibleMaxQuestions =
    selectedStages.indexing && answerScriptType === 'flexible' && !selectedStages.evaluation;

  const predefinedQuestionTotal =
    answerScriptType === 'predefined' && selectedStages.indexing
      ? String(parseInt(String(predefinedMaxQuestions)) || '')
      : '';

  // Keep the global Top N on that total, defaulting the numerator to it (all questions
  // counted) and never letting it exceed the total.
  React.useEffect(() => {
    if (!predefinedQuestionTotal) return;
    const total = Number(predefinedQuestionTotal);
    if (!Number.isFinite(total) || total <= 0) return;
    setTopQuestionsCount(prev => {
      const [rawNumerator = ''] = String(prev ?? '').split('/');
      const numerator = Number(rawNumerator);
      const nextNumerator = Number.isFinite(numerator) && numerator > 0 ? Math.min(numerator, total) : total;
      const next = `${nextNumerator}/${total}`;
      return next === prev ? prev : next;
    });
  }, [predefinedQuestionTotal]);

  // Same clamp for every subject's own Top N override: the Total box always
  // follows Max Questions (lockedTotal), so a numerator saved before Max
  // Questions shrank must come down to match rather than sit invalid.
  React.useEffect(() => {
    if (!predefinedQuestionTotal) return;
    const total = Number(predefinedQuestionTotal);
    if (!Number.isFinite(total) || total <= 0) return;
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    let changed = false;
    subjects.forEach(s => {
      const key = `org_top_questions_${org.organizationcode}_${s.subjectcode}`;
      const stored = localStorage.getItem(key);
      if (!stored) return;
      const [rawNumerator = ''] = stored.split('/');
      const numerator = Number(rawNumerator);
      if (Number.isFinite(numerator) && numerator > total) {
        localStorage.setItem(key, `${total}/${total}`);
        changed = true;
      }
    });
    if (changed) setSubjects([...subjects]);
  }, [predefinedQuestionTotal, subjects, organizations, selectedOrg]);

  // Standalone Mode does not tag pages to questions in advance, so its answer
  // script is Flexible and Predefined is not offered.
  const lockAnswerScriptToFlexible = isStandaloneMode && selectedStages.indexing;

  // Turning Standalone Mode on selects Flexible, so what is saved matches what
  // is shown even if the organization was on Predefined beforehand.
  React.useEffect(() => {
    if (lockAnswerScriptToFlexible && answerScriptType !== 'flexible') {
      setAnswerScriptType('flexible');
    }
  }, [lockAnswerScriptToFlexible, answerScriptType]);

  // Standalone Mode needs exactly one of Segmentation / Indexing / OCR / Evaluation;
  // any other selection hides the toggle entirely.
  const isSingleIndividualStage =
    INDIVIDUAL_STAGES.filter(stage => selectedStages[stage]).length === 1;

  // Standalone Mode is not a choice any more: a single stage runs standalone, and
  // anything else runs the standard flow. It follows the stage selection here,
  // which is why no toggle for it is offered anywhere in the UI.
  React.useEffect(() => {
    setIsStandaloneMode(isSingleIndividualStage);
    // Written straight away, not only on Save, so anything reading it
    // synchronously sees the current mode.
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (org) localStorage.setItem(`org_standalone_${org.organizationcode}`, isSingleIndividualStage ? '1' : '0');
    localStorage.setItem('standalone_mode', isSingleIndividualStage ? '1' : '0');
  }, [isSingleIndividualStage, organizations, selectedOrg]);

  // Candidate Info Extraction applies to Segmentation and to Indexing: it decides
  // whether the first page of a script is the candidate information page.
  const candidateInfoStageOn = selectedStages.segmentation || selectedStages.indexing;
  const candidateInfoActive = candidateInfoStageOn && isCandidateInfoGlobalOn;
  const firstTaggableImage = () => (candidateInfoActive ? 2 : 1);
  // With Candidate Info on, 1.png is the candidate information page, so a single
  // image would leave nothing to tag - Max Images then starts at 2.
  const minPredefinedImages = candidateInfoActive ? 2 : 1;
  const maxImagesError = (Number(predefinedMaxImages) || 0) > 0 && (Number(predefinedMaxImages) || 0) < minPredefinedImages
    ? 'Max Images must be at least 2 when Candidate Info Extraction is on, because 1.png is the Candidate Info page.'
    : '';

  // A Max Questions / Max Images change that would invalidate existing tags is
  // parked here until the user confirms the removal in the warning dialog.
  const [pendingPredefinedConfig, setPendingPredefinedConfig] = React.useState<{
    field: 'questions' | 'images';
    value: number;
    mapping: Record<string, number[]>;
    removedQuestions: number[];
    removedImages: number[];
  } | null>(null);

  /**
   * The mapping panel follows the structure choice: Predefined (the toggle in its
   * off position) opens it, Flexible closes it.
   *
   * This is driven off answerScriptType rather than the toggle's click handler so
   * it covers every route that sets the type - the toggle, the backend config load
   * and the localStorage load - which is why an org saved as Predefined now shows
   * its mapping immediately instead of waiting for a click.
   *
   * It keys on answerScriptType alone, so a manual "Hide Mapping Details" sticks
   * until the structure is switched again.
   */
  React.useEffect(() => {
    setIsPredefinedExpanded(answerScriptType === 'predefined');
  }, [answerScriptType]);

  const applyPredefinedConfig = (
    field: 'questions' | 'images',
    value: number,
    mapping: Record<string, number[]>
  ) => {
    if (field === 'questions') setPredefinedMaxQuestions(value);
    else setPredefinedMaxImages(value);
    setPredefinedMapping(mapping);
    setOpenDropdownQNum(null);
  };

  // Recalculates the mapping for a new Max Questions / Max Images value. Applies it
  // immediately when nothing is lost, otherwise parks it for confirmation so the
  // user is never silently stripped of tags they already made.
  const requestPredefinedConfigChange = (field: 'questions' | 'images', raw: string) => {
    if (raw === '') {
      // Allow the field to be cleared while typing; validation happens on the next value.
      if (field === 'questions') setPredefinedMaxQuestions('');
      else setPredefinedMaxImages('');
      return;
    }
    // Both fields accept any whole number from 1; a value the configuration does
    // not allow (Max Images 1 while Candidate Info is on) is kept on screen and
    // reported under the field instead of being raised behind the user's back.
    const value = Math.max(1, parseInt(raw, 10) || 1);
    const nextQ = field === 'questions' ? value : (parseInt(String(predefinedMaxQuestions)) || 1);
    const nextImg = field === 'images' ? value : (parseInt(String(predefinedMaxImages)) || 1);
    const result = sanitizePredefinedMapping(predefinedMapping, nextQ, nextImg, firstTaggableImage());
    if (!result.removedQuestions.length && !result.removedImages.length) {
      applyPredefinedConfig(field, value, result.mapping);
      return;
    }
    setPendingPredefinedConfig({ field, value, ...result });
  };

  const confirmPredefinedConfigChange = () => {
    if (!pendingPredefinedConfig) return;
    const { field, value, mapping, removedImages } = pendingPredefinedConfig;
    applyPredefinedConfig(field, value, mapping);
    setPendingPredefinedConfig(null);
    toast.success(`Configuration updated, ${removedImages.length} image tag${removedImages.length === 1 ? '' : 's'} removed`);
  };

  // Tags or untags one image on one question. The same image may be tagged to
  // any number of questions, so this only ever touches the question it was
  // clicked on and leaves every other question's tags alone.
  const toggleImageForQuestion = (qNum: number, imgNum: number) => {
    setPredefinedMapping(prev => {
      const key = `q${qNum}`;
      const current = prev[key] || [];
      const next: Record<string, number[]> = { ...prev };
      if (current.includes(imgNum)) {
        const remaining = current.filter(n => n !== imgNum);
        if (remaining.length) next[key] = remaining; else delete next[key];
      } else {
        next[key] = [...current, imgNum].sort((a, b) => a - b);
      }
      return next;
    });
  };

  // Turning Candidate Info on mid-session must drop every existing 1.png tag
  // right away - it can be held by several questions at once - so the grid never
  // shows a mapping the configuration no longer allows.
  React.useEffect(() => {
    if (!candidateInfoActive) return;
    const holders = Object.keys(predefinedMapping).filter(k => (predefinedMapping[k] || []).includes(1));
    if (!holders.length) return;
    setPredefinedMapping(prev => {
      const next = { ...prev };
      holders.forEach(key => {
        const remaining = (next[key] || []).filter(n => n !== 1);
        if (remaining.length) next[key] = remaining; else delete next[key];
      });
      return next;
    });
  }, [candidateInfoActive, predefinedMapping]);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!(event.target as Element).closest('.q-dropdown-container')) {
        setOpenDropdownQNum(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // The subjects of the per-subject lists (Pass Mark, Top N, Standards Met ...)
  // are those of the selected customer, organization, year and cycle - the
  // cycle picked in the Cycle Configuration card (e.g. CYCLE1), not the
  // header's cycle type. Only the newest request may apply its answer, so a
  // slow reply for an earlier selection never replaces the current list.
  const subjectsRequestSeqRef = React.useRef(0);
  const fetchSubjects = React.useCallback(async (
    { orgCode, custCode, year, cycle }: { orgCode: string; custCode: string; year: string; cycle: string },
  ) => {
    const requestSeq = ++subjectsRequestSeqRef.current;
    const isStale = () => requestSeq !== subjectsRequestSeqRef.current;
    const clearSubjects = () => {
      setSubjects([]);
      setPassMarkSubjectCode(''); setTopQSubjectCode(''); setStandardsSubjectCode(''); setMetadataSubjectCode(''); setQNumSubjectCode('');
    };
    if (!orgCode || !year || !cycle) {
      // Nothing to ask for until the year and cycle are picked (they load in turn).
      clearSubjects();
      setLoadingSubjects(false);
      return;
    }
    setLoadingSubjects(true);
    try {
      const userCode = (sessionStorage.getItem('userCode') || sessionStorage.getItem('username') || '').replace(/\x00/g, '');
      const params = new URLSearchParams({
        orgCode, custCode: custCode || CUST_CODE, yearCode: year, cycleCode: cycle, userCode,
      });
      const response = await fetch(`${API_BASE1}/get-subject-data?${params.toString()}`);
      if (isStale()) return;
      if (!response.ok) throw new Error('Failed to fetch subjects');
      const data = await response.json();
      if (isStale()) return;
      const subjectData = data.data || data || [];
      // Only subjects the API reports as active belong in these pickers: status 0
      // is inactive and must not be offered. A missing status counts as active,
      // the same assumption the other subject lists on this page make.
      const activeSubjects = Array.isArray(subjectData)
        ? subjectData.filter((item: any) => Number(item?.status ?? 1) === 1)
        : [];
      setSubjects(activeSubjects);

      if (activeSubjects.length > 0) {
        setPassMarkSubjectCode(activeSubjects[0].subjectcode);
        setTopQSubjectCode(activeSubjects[0].subjectcode);
        setStandardsSubjectCode(activeSubjects[0].subjectcode);
        setMetadataSubjectCode(activeSubjects[0].subjectcode);
        setQNumSubjectCode(activeSubjects[0].subjectcode);
      } else {
        setPassMarkSubjectCode('');
        setTopQSubjectCode('');
        setStandardsSubjectCode('');
        setMetadataSubjectCode('');
        setQNumSubjectCode('');
      }
    } catch (error) {
      if (isStale()) return;
      console.error('Error fetching subjects:', error);
      clearSubjects();
      toast.error('Unable to load subjects. Please try again.');
    } finally {
      if (!isStale()) setLoadingSubjects(false);
    }
  }, [API_BASE1]);

  // Reload the subjects whenever the customer, organization, year or cycle
  // (Cycle Configuration card) changes.
  React.useEffect(() => {
    fetchSubjects({
      orgCode: settingsCycleOrgCode,
      custCode: selectedCustomer,
      year: yearCode,
      cycle: selectedCycleInstanceCode || '',
    });
  }, [fetchSubjects, settingsCycleOrgCode, selectedCustomer, yearCode, selectedCycleInstanceCode]);

  // loadSettings runs several times while the selection settles on load (the
  // cycle card is auto-picked after the first call goes out), and the answers
  // can come back in any order. Only the latest call may apply its answer, or
  // an older one - e.g. sent before a cycle was picked - could overwrite it
  // and flip the Delete Config / "Select Cycle" state.
  const loadSettingsSeqRef = React.useRef(0);
  const loadSettings = React.useCallback(async (orgCode: string, passSubjCode?: string, topQSubjCode?: string, stdSubjCode?: string) => {
    const loadSeq = ++loadSettingsSeqRef.current;
    const isSuperseded = () => loadSeq !== loadSettingsSeqRef.current;
    setLoadingSettings(true);

    // Year-level check, independent of cycle type/cycle code: does a
    // cycle-type config already exist for this org/customer/year? AppCode
    // is hardcoded the same as every other config call; OrgCode/CustCode/
    // YearCode come from the selected dropdowns. A null/empty result falls
    // back to the existing configExistsForSelection flow below unchanged.
    try {
      if (yearCode) {
        const cycleTypeParams = new URLSearchParams({ OrgCode: orgCode, CustCode: selectedCustomer, AppCode: 'AImarking', YearCode: yearCode });
        const cycleTypeResponse = await fetch(`${API_BASE1}/get-cycletype-config-info?${cycleTypeParams.toString()}`);
        if (isSuperseded()) return;
        if (cycleTypeResponse.ok) {
          const cycleTypeData = await cycleTypeResponse.json();
          if (isSuperseded()) return;
          const rows = cycleTypeData?.data;
          const foundCycleTypeId = Array.isArray(rows) && rows.length > 0 && rows[0]?.cycletypeid != null
            ? String(rows[0].cycletypeid)
            : null;
          onCycleTypeConfigResolved?.(foundCycleTypeId);
        } else {
          onCycleTypeConfigResolved?.(null);
        }
      } else {
        onCycleTypeConfigResolved?.(null);
      }
    } catch (e) {
      if (isSuperseded()) return;
      console.error('Failed to fetch from get-cycletype-config-info API', e);
      onCycleTypeConfigResolved?.(null);
    }

    try {
      // yearCode/cycleTypeId/cycleCode narrow the lookup to the currently
      // selected year/cycle, same fields save-config-info now requires -
      // sent only once they resolve, so the very first load (before a
      // cycle is picked) still falls back to the org-level config.
      const configParams = new URLSearchParams({ OrgCode: orgCode, CustCode: selectedCustomer, AppCode: 'AImarking' });
      if (yearCode) configParams.set('YearCode', yearCode);
      if (selectedCycleTypeId) configParams.set('CycleTypeId', selectedCycleTypeId);
      if (selectedCycleInstanceCode) configParams.set('CycleCode', selectedCycleInstanceCode);
      const response = await fetch(`${API_BASE1}/get-config-info?${configParams.toString()}`);
      if (isSuperseded()) return;
      if (response.ok) {
        const data = await response.json();
        if (isSuperseded()) return;
        const foundConfigForSelection = !!(data && data.length > 0 && data[0].configSetting);
        // Only meaningful once a specific year/cycle is selected - the
        // mount-time call (before that) finding an org-level config isn't
        // "something to delete" for this (not yet chosen) selection.
        setConfigExistsForSelection(!!(yearCode && selectedCycleInstanceCode && foundConfigForSelection));
        if (data && data.length > 0 && data[0].configSetting) {
          const config = data[0].configSetting;
          
          if (config.ocrConfig) {
             setIsMetadataGlobalOn(!!config.ocrConfig.MetadataPresent);
             setIsStandardsGlobalOn(!!config.ocrConfig.StandardsMetCount);
             setIsQNumGlobalOn(!!config.ocrConfig.QuestionNumberExtraction);
             setIsThresholdDependent(!!config.ocrConfig.ThresholdDependent);
             setOcrThreshold(String(config.ocrConfig.Thresholds?.ocr ?? DEFAULT_THRESHOLD));
          }
          if (config.indexingConfig) {
             setAnswerScriptType(config.indexingConfig.type || 'flexible');
             setFlexibleMaxQuestions(
               Number(config.indexingConfig.flexibleSettings?.maxQuestions) || 10
             );
             if (config.indexingConfig.predefinedSettings) {
                const savedMaxQ = config.indexingConfig.predefinedSettings.maxQuestions || 1;
                const savedMaxImg = config.indexingConfig.predefinedSettings.maxImages || 1;
                setPredefinedMaxImages(savedMaxImg);
                setPredefinedMaxQuestions(savedMaxQ);
                setPredefinedImageFormat(config.indexingConfig.predefinedSettings.imageFormat === 'jpg' ? 'jpg' : 'png');
                // Drop anything the saved configuration can no longer accommodate.
                setPredefinedMapping(
                  sanitizePredefinedMapping(config.indexingConfig.predefinedSettings.mapping || {}, savedMaxQ, savedMaxImg).mapping
                );
             }
          }
          if (config.workflowStages) {
             setSelectedStages(config.workflowStages);
          }
          if (config.standalone !== undefined) {
             setIsStandaloneMode(!!config.standalone);
             localStorage.setItem('standalone_mode', config.standalone ? '1' : '0');
          }
          setCycleType(
            config.cycleType === 'annual' || config.cycleType === 'semiannual' || config.cycleType === 'quarterly'
              ? config.cycleType
              // No saved value for this org - default to whichever cycle
              // type is first (Annual, both in the API response and in the
              // hard-coded fallback), not hard-coded to Quarterly.
              : (cycleTypeDisplayOptions[0]?.value ?? 'annual')
          );
          // Always set, so a previous organization's choice never carries over.
          setStandaloneInputType(
            config.standaloneInputType === 'audio' || config.standaloneInputType === 'video'
              ? config.standaloneInputType
              : 'image'
          );
          if (config.evaluationConfig && config.evaluationConfig.globalThresholds) {
             setPassMark(config.evaluationConfig.globalThresholds.passMarkThreshold?.toString() || '40');
             setTopQuestionsCount(config.evaluationConfig.globalThresholds.topQuestionsCount?.toString() || '5/8');
             setSelectedPrompt(config.evaluationConfig.globalThresholds.selectedPrompt || 'generic');
             setIsReevalAgentGlobalOn(!!config.evaluationConfig.globalThresholds.liveEvaluationAgentEnabled);
          }
          if (config.segmentationConfig && config.segmentationConfig.CandidateInfo !== undefined) {
             setIsCandidateInfoGlobalOn(!!config.segmentationConfig.CandidateInfo);
          } else if (config.indexingConfig && config.indexingConfig.CandidateInfo !== undefined) {
             setIsCandidateInfoGlobalOn(!!config.indexingConfig.CandidateInfo);
          } else if (config.CandidateInfo !== undefined) {
             setIsCandidateInfoGlobalOn(!!config.CandidateInfo);
          }
          
          // Clear existing overrides for this org from localStorage before repopulating
          const keysToRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (
              key.startsWith(`org_pass_mark_${orgCode}_`) || 
              key.startsWith(`org_top_questions_${orgCode}_`) || 
              key.startsWith(`org_prompt_${orgCode}_`) || 
              key.startsWith(`org_reeval_agent_${orgCode}_`) ||
              key.startsWith(`org_standards_count_${orgCode}_`) ||
              key.startsWith(`org_ocr_metadata_${orgCode}_`) ||
              key.startsWith(`org_ocr_qnum_${orgCode}_`)
            )) {
                keysToRemove.push(key);
            }
          }
          keysToRemove.forEach(k => localStorage.removeItem(k));

          if (config.evaluationConfig && config.evaluationConfig.subjectOverrides) {
             config.evaluationConfig.subjectOverrides.forEach((override: any) => {
                 const sc = override.subjectCode;
                 if (!sc) return;
                 if (override.passMarkThreshold !== undefined) {
                     localStorage.setItem(`org_pass_mark_${orgCode}_${sc}`, override.passMarkThreshold.toString());
                 }
                 if (override.topQuestionsCount !== undefined) {
                     localStorage.setItem(`org_top_questions_${orgCode}_${sc}`, override.topQuestionsCount.toString());
                 }
                 if (override.selectedPrompt !== undefined) {
                     localStorage.setItem(`org_prompt_${orgCode}_${sc}`, override.selectedPrompt.toString());
                 }
                 if (override.liveEvaluationAgentEnabled !== undefined) {
                     localStorage.setItem(`org_reeval_agent_${orgCode}_${sc}`, override.liveEvaluationAgentEnabled ? '1' : '0');
                 }
             });
          }

          if (config.ocrConfig && config.ocrConfig.subjectOverrides) {
             config.ocrConfig.subjectOverrides.forEach((override: any) => {
                 const sc = override.subjectCode;
                 if (!sc) return;
                 if (override.StandardsMetCount !== undefined) {
                     localStorage.setItem(`org_standards_count_${orgCode}_${sc}`, override.StandardsMetCount ? '1' : '0');
                 }
                 if (override.MetadataPresent !== undefined) {
                     localStorage.setItem(`org_ocr_metadata_${orgCode}_${sc}`, override.MetadataPresent ? '1' : '0');
                 }
                 if (override.QuestionNumberExtraction !== undefined) {
                     localStorage.setItem(`org_ocr_qnum_${orgCode}_${sc}`, override.QuestionNumberExtraction ? '1' : '0');
                 }
             });
          }

          setSubjects(prev => [...prev]); // Force re-render

          // Return early so we don't overwrite with local storage if API succeeds
          setLoadingSettings(false);
          return;
        }
      } else {
        // Non-2xx response - nothing confirmed to exist for this selection.
        setConfigExistsForSelection(false);
      }
    } catch (e) {
      if (isSuperseded()) return;
      console.error('Failed to fetch from get-config-info API, falling back to local storage', e);
      setConfigExistsForSelection(false);
    }

    // Pass Mark Load
    const actualPassSubjCode = passSubjCode || passMarkSubjectCode;
    const passKey = isPassMarkSubjectSpecific && actualPassSubjCode ? `org_pass_mark_${orgCode}_${actualPassSubjCode}` : `org_pass_mark_${orgCode}`;
    setPassMark(localStorage.getItem(passKey) || '40');

    // Top Q Load
    const actualTopQSubjCode = topQSubjCode || topQSubjectCode;
    const topQKey = isTopQSubjectSpecific && actualTopQSubjCode ? `org_top_questions_${orgCode}_${actualTopQSubjCode}` : `org_top_questions_${orgCode}`;
    setTopQuestionsCount(localStorage.getItem(topQKey) || '5/8');

    // AI Prompt Load
    const promptKey = `org_prompt_${orgCode}`;
    setSelectedPrompt(localStorage.getItem(promptKey) || 'generic');

    // Standards Met Load Global
    const globalStdKey = `org_standards_count_${orgCode}`;
    setIsStandardsGlobalOn(localStorage.getItem(globalStdKey) === '1');

    // Threshold dependency + the OCR threshold score
    setIsThresholdDependent(localStorage.getItem(`org_threshold_dependent_${orgCode}`) === '1');
    setOcrThreshold(localStorage.getItem(`org_ocr_threshold_${orgCode}`) || DEFAULT_THRESHOLD);

    // Standards Met Load Subject Specific
    const actualStdSubjCode = stdSubjCode || standardsSubjectCode;
    const stdKey = isStandardsSubjectSpecific && actualStdSubjCode ? `org_standards_count_${orgCode}_${actualStdSubjCode}` : `org_standards_count_${orgCode}`;
    setIsStandardsSubjectOn(localStorage.getItem(stdKey) === '1');

    // Metadata OCR Load
    const globalMetaKey = `org_ocr_metadata_${orgCode}`;
    setIsMetadataGlobalOn(localStorage.getItem(globalMetaKey) === '1');
    const actualMetaSubjCode = metadataSubjectCode;
    const metaKey = isMetadataSubjectSpecific && actualMetaSubjCode ? `org_ocr_metadata_${orgCode}_${actualMetaSubjCode}` : `org_ocr_metadata_${orgCode}`;
    setIsMetadataSubjectOn(localStorage.getItem(metaKey) === '1');

    // Question Number Extraction OCR Load
    const globalQNumKey = `org_ocr_qnum_${orgCode}`;
    setIsQNumGlobalOn(localStorage.getItem(globalQNumKey) === '1');
    const actualQNumSubjCode = qNumSubjectCode;
    const qNumKey = isQNumSubjectSpecific && actualQNumSubjCode ? `org_ocr_qnum_${orgCode}_${actualQNumSubjCode}` : `org_ocr_qnum_${orgCode}`;
    setIsQNumSubjectOn(localStorage.getItem(qNumKey) === '1');

    // Candidate Info Extraction Load
    const globalCandidateInfoKey = `org_seg_candidateinfo_${orgCode}`;
    setIsCandidateInfoGlobalOn(localStorage.getItem(globalCandidateInfoKey) === '1');

    // Answer Script Load
    // Predefined Mapping Load
    const predefinedConfigRaw = localStorage.getItem(`org_predefined_mapping_${orgCode}`);
    if (predefinedConfigRaw) {
      try {
        const data = JSON.parse(predefinedConfigRaw);
        const savedMaxQ = data.maxQuestions || 1;
        const savedMaxImg = data.maxImages || 1;
        setPredefinedMaxQuestions(savedMaxQ);
        setPredefinedMaxImages(savedMaxImg);
        setPredefinedImageFormat(data.imageFormat === 'jpg' ? 'jpg' : 'png');
        // Drop anything the saved configuration can no longer accommodate.
        setPredefinedMapping(sanitizePredefinedMapping(data.mapping || {}, savedMaxQ, savedMaxImg).mapping);
      } catch (e) { /* unreadable saved mapping: keep the current values */ }
    } else {
      setPredefinedMapping({});
      setPredefinedMaxQuestions(8);
      setPredefinedMaxImages(12);
      setPredefinedImageFormat('png');
    }

    const scriptTypeKey = `org_answer_script_type_${orgCode}`;
    setAnswerScriptType(localStorage.getItem(scriptTypeKey) || 'flexible');

    const flexibleMaxQKey = `org_flexible_max_questions_${orgCode}`;
    setFlexibleMaxQuestions(parseInt(localStorage.getItem(flexibleMaxQKey) || '') || 10);

    // Selected Stages Load
    const stagesKey = `org_selected_stages_${orgCode}`;
    const storedStages = localStorage.getItem(stagesKey);
    if (storedStages) {
      try { setSelectedStages(JSON.parse(storedStages)); } catch (e) { /* unreadable saved stages: keep the current selection */ }
    } else {
      setSelectedStages({ ...DEFAULT_STAGES });
    }

    // Standalone Mode Load (localStorage fallback)
    const standaloneKey = `org_standalone_${orgCode}`;
    const storedStandalone = localStorage.getItem(standaloneKey);
    const standaloneVal = storedStandalone === '1';
    setIsStandaloneMode(standaloneVal);
    localStorage.setItem('standalone_mode', standaloneVal ? '1' : '0');
    setStandaloneInputType(localStorage.getItem(`org_standalone_input_${orgCode}`) === 'audio' ? 'audio' : 'image');

    // Cycle Type Load (localStorage fallback). Same first-option-by-default
    // rule as the config.cycleType fallback above - not hard-coded to
    // Quarterly when nothing has been stored yet for this org.
    const storedCycleType = localStorage.getItem(`org_cycle_type_${orgCode}`);
    setCycleType(
      storedCycleType === 'annual' || storedCycleType === 'semiannual' || storedCycleType === 'quarterly'
        ? storedCycleType
        : (cycleTypeDisplayOptions[0]?.value ?? 'annual')
    );

    setLoadingSettings(false);
  }, [isPassMarkSubjectSpecific, passMarkSubjectCode, isTopQSubjectSpecific, topQSubjectCode, isStandardsSubjectSpecific, standardsSubjectCode, yearCode, selectedCycleTypeId, selectedCycleInstanceCode, onCycleTypeConfigResolved, setConfigExistsForSelection]);

  React.useEffect(() => {
    if (selectedOrg && organizations.length > 0) {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      if (org) {
        loadSettings(org.organizationcode);
      }
    }
  }, [isPassMarkSubjectSpecific, passMarkSubjectCode, isTopQSubjectSpecific, topQSubjectCode, isStandardsSubjectSpecific, standardsSubjectCode, loadSettings, selectedOrg, organizations]);



  const handleOrgChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    // Subjects and settings reload from their effects keyed on the selection.
    setSelectedOrg(e.target.value);
  };

  const handleSavePassMark = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    const parsedMark = parseFloat(passMark);
    if (isNaN(parsedMark) || parsedMark < 0 || parsedMark > 100) {
      return;
    }
    const passKey = isPassMarkSubjectSpecific && passMarkSubjectCode ? `org_pass_mark_${org.organizationcode}_${passMarkSubjectCode}` : `org_pass_mark_${org.organizationcode}`;
    localStorage.setItem(passKey, parsedMark.toString());
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSaveTopQ = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    const topQKey = isTopQSubjectSpecific && topQSubjectCode ? `org_top_questions_${org.organizationcode}_${topQSubjectCode}` : `org_top_questions_${org.organizationcode}`;
    if (!isTopQUnset(topQuestionsCount)) {
      const val = topQuestionsCount.trim();
      // Only a valid Numerator/Denominator entry may be persisted.
      const validationError = validateTopQValue(val);
      if (validationError) {
        setTopQError(validationError);
        return;
      }
      localStorage.setItem(topQKey, val);
    } else {
      localStorage.removeItem(topQKey);
    }
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSaveReevalAgent = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    if (isReevalAgentSubjectSpecific) {
      if (isReevalAgentAllSubjectsOn) {
        subjects.forEach(s => {
          const subjKey = `org_reeval_agent_${org.organizationcode}_${s.subjectcode}`;
          localStorage.setItem(subjKey, '1');
        });
        setPreviewRefreshKey(prev => prev + 1);
        return;
      } else if (reevalAgentSubjectCode) {
        const subjKey = `org_reeval_agent_${org.organizationcode}_${reevalAgentSubjectCode}`;
        if (isReevalAgentSubjectOn) {
          localStorage.setItem(subjKey, '1');
        } else {
          localStorage.setItem(subjKey, '0');
        }
      }
    } else {
      const globalKey = `org_reeval_agent_${org.organizationcode}`;
      if (isReevalAgentGlobalOn) {
        localStorage.setItem(globalKey, '1');
      } else {
        localStorage.removeItem(globalKey);
      }
    }
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSaveStandards = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    if (isStandardsSubjectSpecific) {
      if (standardsSubjectCode) {
        const subjKey = `org_standards_count_${org.organizationcode}_${standardsSubjectCode}`;
        localStorage.setItem(subjKey, isStandardsSubjectOn ? '1' : '0');
      }
    } else {
      const globalStdKey = `org_standards_count_${org.organizationcode}`;
      if (isStandardsGlobalOn) {
        localStorage.setItem(globalStdKey, '1');
      } else {
        localStorage.removeItem(globalStdKey);
      }
    }
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSaveMetadata = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    if (isMetadataSubjectSpecific) {
      if (isMetadataAllSubjectsOn) {
        subjects.forEach(s => {
          localStorage.setItem(`org_ocr_metadata_${org.organizationcode}_${s.subjectcode}`, '1');
        });
        setPreviewRefreshKey(prev => prev + 1);
        return;
      } else if (metadataSubjectCode) {
        localStorage.setItem(`org_ocr_metadata_${org.organizationcode}_${metadataSubjectCode}`, isMetadataSubjectOn ? '1' : '0');
      }
    } else {
      const globalKey = `org_ocr_metadata_${org.organizationcode}`;
      if (isMetadataGlobalOn) {
        localStorage.setItem(globalKey, '1');
      } else {
        localStorage.removeItem(globalKey);
      }
    }
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSaveQNum = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    if (isQNumSubjectSpecific) {
      if (isQNumAllSubjectsOn) {
        subjects.forEach(s => {
          localStorage.setItem(`org_ocr_qnum_${org.organizationcode}_${s.subjectcode}`, '1');
        });
        setPreviewRefreshKey(prev => prev + 1);
        return;
      } else if (qNumSubjectCode) {
        localStorage.setItem(`org_ocr_qnum_${org.organizationcode}_${qNumSubjectCode}`, isQNumSubjectOn ? '1' : '0');
      }
    } else {
      const globalKey = `org_ocr_qnum_${org.organizationcode}`;
      if (isQNumGlobalOn) {
        localStorage.setItem(globalKey, '1');
      } else {
        localStorage.removeItem(globalKey);
      }
    }
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSavePrompt = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    const promptKey = isPromptSubjectSpecific && promptSubjectCode ? `org_prompt_${org.organizationcode}_${promptSubjectCode}` : `org_prompt_${org.organizationcode}`;
    localStorage.setItem(promptKey, selectedPrompt);
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSavePredefinedMapping = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    const data = {
      maxQuestions: parseInt(String(predefinedMaxQuestions)) || 1,
      maxImages: parseInt(String(predefinedMaxImages)) || 1,
      imageFormat: predefinedImageFormat,
      mapping: predefinedMapping
    };
    localStorage.setItem(`org_predefined_mapping_${org.organizationcode}`, JSON.stringify(data));
    setPreviewRefreshKey(prev => prev + 1);
  };

  const handleSaveAnswerScript = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    localStorage.setItem(`org_answer_script_type_${org.organizationcode}`, answerScriptType);
    localStorage.setItem(
      `org_flexible_max_questions_${org.organizationcode}`,
      String(parseInt(String(flexibleMaxQuestions)) || 10)
    );
    handleSavePredefinedMapping();
  };

  const handleSaveStages = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    localStorage.setItem(`org_selected_stages_${org.organizationcode}`, JSON.stringify(selectedStages));
  };

  const handleSaveStandalone = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    localStorage.setItem(`org_standalone_${org.organizationcode}`, isStandaloneMode ? '1' : '0');
    // Always keep the global 'standalone_mode' key in sync for Login and OCREvaluation to read
    localStorage.setItem('standalone_mode', isStandaloneMode ? '1' : '0');
    localStorage.setItem(`org_standalone_input_${org.organizationcode}`, standaloneInputType);
  };

  const handleSaveCycleType = () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    localStorage.setItem(`org_cycle_type_${org.organizationcode}`, cycleType);
  };

  const [isSavingToDB, setIsSavingToDB] = React.useState(false);

  // Nothing may be saved while a Top N / Total field holds an invalid entry -
  // neither the main field nor any per-subject override.
  const topQFieldError = validateTopQValue(topQuestionsCount);
  const topQSubjectErrorList = Object.entries(topQSubjectErrors);

  // Every question in the predefined mapping must carry at least one image.
  // Only meaningful while Indexing is on and the structure is Predefined -
  // Flexible has no mapping to check.
  const untaggedQuestions =
    selectedStages.indexing && answerScriptType === 'predefined'
      ? Array.from({ length: parseInt(String(predefinedMaxQuestions)) || 1 }, (_, i) => i + 1)
          .filter(qNum => !(predefinedMapping[`q${qNum}`] || []).length)
      : [];

  // And the other way round: every page in the taggable pool has to be claimed by
  // at least one question, or it would be uploaded and then never indexed. Same
  // pool the mapping grid shows, so 1.png is left out while Candidate Info owns it.
  const untaggedImages =
    selectedStages.indexing && answerScriptType === 'predefined'
      ? (() => {
          const firstImg = firstTaggableImage();
          const maxImg = parseInt(String(predefinedMaxImages)) || 1;
          const tagged = new Set<number>();
          Object.values(predefinedMapping).forEach(imgs => (imgs || []).forEach(n => tagged.add(n)));
          return Array.from({ length: Math.max(0, maxImg - firstImg + 1) }, (_, i) => i + firstImg)
            .filter(n => !tagged.has(n));
        })()
      : [];

  const handleSaveToDB = async () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) {
      toast.error("Select an organization first.");
      return;
    }

    // Top N Questions belongs to the Evaluation section, which is only hidden
    // (not unmounted) when Evaluation is off. Its errors must not block Save
    // for a section the user can't even see.
    if (selectedStages.evaluation) {
      if (topQFieldError) {
        setTopQError(topQFieldError);
        toast.error(topQFieldError);
        return;
      }
      if (topQSubjectErrorList.length > 0) {
        const [subjectCode, message] = topQSubjectErrorList[0];
        const subjectName = subjects.find(s => s.subjectcode === subjectCode)?.subjectname || subjectCode;
        toast.error(`Top N / Total for ${subjectName}: ${message}`);
        return;
      }
    }
    // A blank Max Questions / Max Images must be filled in rather than silently
    // saved as the fallback value of 1.
    if (isThresholdDependent && selectedStages.ocr && !isStandaloneMode) {
      if (String(ocrThreshold ?? '').trim() === '') {
        toast.error('Enter an OCR threshold between 1 and 100.');
        return;
      }
    }
    if (showFlexibleMaxQuestions && String(flexibleMaxQuestions ?? '').trim() === '') {
      toast.error('Enter a value for Max Questions (1–99).');
      return;
    }
    if (answerScriptType === 'predefined' && selectedStages.indexing) {
      const blankCountFields = [
        ['Max Questions', predefinedMaxQuestions],
        ['Max Images', predefinedMaxImages],
      ].filter(([, value]) => String(value ?? '').trim() === '').map(([label]) => label);
      if (blankCountFields.length > 0) {
        toast.error(`Enter a value for ${blankCountFields.join(' and ')} (1–99).`);
        setIsPredefinedExpanded(true);
        return;
      }
      if ((Number(predefinedMaxImages) || 0) < minPredefinedImages) {
        toast.error(candidateInfoActive
          ? 'Max Images must be at least 2 when Candidate Info Extraction is on, because 1.png is the Candidate Info page.'
          : 'Max Images must be at least 1.');
        setIsPredefinedExpanded(true);
        return;
      }
    }
    if (untaggedQuestions.length > 0) {
      toast.error(
        `Every question must have at least one image tagged. Missing: ${untaggedQuestions.map(n => `Q${n}`).join(', ')}`,
        { duration: 5000 }
      );
      setIsPredefinedExpanded(true);
      return;
    }
    if (untaggedImages.length > 0) {
      toast.error(
        `Every image must be tagged to a question. Untagged: ${untaggedImages.map(n => `${n}.${predefinedImageFormat}`).join(', ')}`,
        { duration: 5000 }
      );
      setIsPredefinedExpanded(true);
      return;
    }

    setIsSavingToDB(true);
    
    // Construct the payload. yearCode/cycleTypeId/cycleCode are new, required
    // top-level fields (cycleCode replaces the old numeric cycleId) - sourced
    // from the "Select Cycle" dropdown (yearCode, selectedCycleTypeId) and
    // the "Cycles" card grid's current selection (selectedCycleInstanceCode),
    // not a plain numeric id.
    const payload: SaveConfigInfoRequest = {
      orgCode: org.organizationcode,
      custCode: selectedCustomer,
      appCode: "AImarking",
      yearCode,
      cycleTypeId: selectedCycleTypeId ? Number(selectedCycleTypeId) : null,
      cycleCode: selectedCycleInstanceCode || '',
      configSetting: {
        OrgCode: org.organizationcode,
        CustCode: selectedCustomer,
        workflowStages: selectedStages,
        standalone: isStandaloneMode,
        // cycleType (the 'annual'|'semiannual'|'quarterly' string) removed -
        // CycleTypeId/cycleCode below are the ids SubjectDashboard reads back
        // via get-config-info to resolve which cycles to show.
        CycleTypeId: selectedCycleTypeId ? Number(selectedCycleTypeId) : null,
        cycleCode: selectedCycleInstanceCode || '',
        // Only meaningful for Standalone OCR; left out otherwise, like other inactive settings.
        ...(isStandaloneMode && selectedStages.ocr ? { standaloneInputType } : {}),
        // A stage that is off disables its section in the UI, so its settings are
        // left out of the payload entirely rather than sent as stale values.
        // Candidate Info belongs to Segmentation and Indexing but is saved once:
        // indexingConfig.CandidateInfo (below) when Indexing is on, so
        // segmentationConfig is sent only for Segmentation without Indexing. It
        // must still be sent then: with no CandidateInfo in either block the
        // backend treats it as on. The app and the backend read either block.
        ...(selectedStages.segmentation && !selectedStages.indexing ? {
        segmentationConfig: {
          CandidateInfo: isCandidateInfoGlobalOn
        },
        } : {}),
        ...(selectedStages.ocr ? {
        ocrConfig: {
          StandardsMetCount: isStandardsGlobalOn,
          // Its own switch: "OCR Threshold Scores" is independent of Standards
          // Met Count (see the settings card), so turning that off must not
          // silently save this as off too.
          ThresholdDependent: isThresholdDependent,
          Thresholds: {
            ocr: Number(ocrThreshold) || Number(DEFAULT_THRESHOLD),
          },
          MetadataPresent: isMetadataGlobalOn,
          QuestionNumberExtraction: isQNumGlobalOn,
          subjectOverrides: subjects.map(s => {
            const orgCode = org.organizationcode;
            const sc = s.subjectcode;
            
            const stdKey = `org_standards_count_${orgCode}_${sc}`;
            const metaKey = `org_ocr_metadata_${orgCode}_${sc}`;
            const qnumKey = `org_ocr_qnum_${orgCode}_${sc}`;

            const hasStd = localStorage.getItem(stdKey) !== null;
            const hasMeta = localStorage.getItem(metaKey) !== null;
            const hasQnum = localStorage.getItem(qnumKey) !== null;
            
            if (hasStd || hasMeta || hasQnum) {
              return {
                subjectCode: sc,
                ...(hasStd && { StandardsMetCount: localStorage.getItem(stdKey) === '1' }),
                ...(hasMeta && { MetadataPresent: localStorage.getItem(metaKey) === '1' }),
                ...(hasQnum && { QuestionNumberExtraction: localStorage.getItem(qnumKey) === '1' })
              };
            }
            return null;
          }).filter(Boolean)
        },
        } : {}),
        ...(selectedStages.indexing ? {
        indexingConfig: {
          type: answerScriptType,
          CandidateInfo: isCandidateInfoGlobalOn,
          flexibleSettings: {
            maxQuestions: Number(flexibleMaxQuestions) || 10,
          },
          predefinedSettings: {
            maxQuestions: Number(predefinedMaxQuestions) || 1,
            maxImages: Number(predefinedMaxImages) || 1,
            imageFormat: predefinedImageFormat,
            mapping: predefinedMapping
          }
        },
        } : {}),
        ...(selectedStages.evaluation ? {
        evaluationConfig: {
          globalThresholds: {
            passMarkThreshold: Number(passMark) || 40,
            selectedPrompt: selectedPrompt,
            topQuestionsCount: !isTopQUnset(topQuestionsCount) ? topQuestionsCount.trim() : '5',
            // The Live-evaluation Agent switch: true whenever it is ON.
            liveEvaluationAgentEnabled: isReevalAgentGlobalOn
          },
          subjectOverrides: subjects.map(s => {
            const orgCode = org.organizationcode;
            const sc = s.subjectcode;
            const passKey = `org_pass_mark_${orgCode}_${sc}`;
            const promptKey = `org_prompt_${orgCode}_${sc}`;
            const topQKey = `org_top_questions_${orgCode}_${sc}`;

            const hasPass = localStorage.getItem(passKey) !== null;
            const hasPrompt = localStorage.getItem(promptKey) !== null;
            const hasTopQ = localStorage.getItem(topQKey) !== null;

            // No per-subject liveEvaluationAgentEnabled: the card only has the
            // global switch, so every subject follows it. A leftover per-subject
            // value (from config or browser storage) could otherwise save a
            // subject as false while the switch shows ON.
            if (hasPass || hasPrompt || hasTopQ) {
               return {
                 subjectCode: sc,
                 ...(hasPass && { passMarkThreshold: Number(localStorage.getItem(passKey)) }),
                 ...(hasPrompt && { selectedPrompt: localStorage.getItem(promptKey) }),
                 ...(hasTopQ && { topQuestionsCount: localStorage.getItem(topQKey) }),
               }
            }
            return null;
          }).filter(Boolean)
        },
        } : {}),
      }
    };

    try {
      const response = await fetch(`${API_BASE1}/save-config-info`, {
        method: 'POST',
        headers: {
          'Accept': '*/*',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const result = await response.json();
        
        // Handle specific status codes
        const code = result?.code || result?.status || result;
        if (code === 's001' || result?.message?.includes('s001')) {
           toast.success('Settings saved');
        } else if (code === 's002' || result?.message?.includes('s002')) {
           toast.success('Settings updated');
        } else {
           toast.success(result?.message || 'Settings saved');
        }

        // Call GET API to refresh UI
        await loadSettings(org.organizationcode);
      } else {
        toast.error(`Unable to save settings (error ${response.status}). Please try again.`);
      }
    } catch (e) {
      console.error("Save API error", e);
      toast.error('Unable to save settings. Check your connection and try again.');
    } finally {
      setIsSavingToDB(false);

      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      if (org) {
        const globalKey = `org_seg_candidateinfo_${org.organizationcode}`;
        if (isCandidateInfoGlobalOn) {
          localStorage.setItem(globalKey, '1');
        } else {
          localStorage.removeItem(globalKey);
        }
      }
      
      // Fallback: save to local storage as backup just in case
      handleSavePassMark();
      handleSaveTopQ();
      handleSaveStandards();
      handleSaveReevalAgent();
      handleSavePrompt();
      handleSaveStages();
      handleSaveAnswerScript();
      handleSaveMetadata();
      handleSaveQNum();
      handleSaveStandalone();
      handleSaveCycleType();
    }
  };

  /**
   * delete-config-info now needs yearCode/cycleCode alongside
   * orgCode/custCode/appCode (previously sufficient on their own), scoping
   * the delete to one year+cycle's config rather than the whole org.
   * cycleTypeId is deliberately NOT sent - removed from the stored
   * procedure. Wired to the "Delete Config" button in the header row.
   */
  const handleDeleteConfigInfo = async () => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    if (!org) return;
    if (!yearCode || !selectedCycleInstanceCode) {
      toast.error('Select a year and cycle before deleting its configuration.');
      return;
    }
    const payload: DeleteConfigInfoRequest = {
      orgCode: org.organizationcode,
      custCode: selectedCustomer,
      appCode: 'AImarking',
      yearCode,
      cycleCode: selectedCycleInstanceCode,
    };
    setIsDeletingConfig(true);
    try {
      const response = await fetch(`${API_BASE1}/delete-config-info`, {
        method: 'POST',
        headers: { 'Accept': '*/*', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        const result = await response.json();
        toast.success(result?.message || 'Configuration deleted');
        setConfigExistsForSelection(false);
        // loadSettings re-runs get-config-info, and its null/empty answer
        // unlocks "Select Cycle" and disables Delete Config (via
        // onConfigPresenceChange) - no page refresh needed.
        // Its own loadingSettings/PageLoader also stays up through this
        // call so the overlay doesn't flicker off in between.
        await loadSettings(org.organizationcode);
      } else {
        toast.error(`Unable to delete the configuration (error ${response.status}). Please try again.`);
      }
    } catch (e) {
      console.error('Delete config API error', e);
      toast.error('Unable to delete the configuration. Check your connection and try again.');
    } finally {
      setIsDeletingConfig(false);
    }
  };

  // Enabled only while get-config-info returned a saved config for the
  // selected year/cycle; a null/empty response (e.g. right after a delete)
  // disables it. "Select Cycle" is locked on exactly the same condition.
  const deleteConfigEnabled = configExistsForSelection;

  // ── Section navigator (presentation only) ────────────────────────────────
  // Sticky pills that jump to each section below. They follow exactly the
  // same visibility rules as the sections themselves (Indexing only while
  // Indexing runs, OCR only while OCR runs outside Standalone Mode,
  // Evaluation only while Evaluation runs), and the one in view is highlighted.
  const settingsScrollRef = useRef<HTMLDivElement>(null);
  const settingsStickyRef = useRef<HTMLDivElement>(null);
  const settingsNavItems: { id: string; label: string; icon: React.ComponentType<{ className?: string }>; accent: SettingsAccent; meta?: string }[] = [
    { id: 'settings-section-cycle', label: 'Cycle', icon: Calendar, accent: 'blue' },
    {
      id: 'settings-section-workflow',
      label: 'Workflow',
      icon: Network,
      accent: 'indigo',
      meta: `${WORKFLOW_STAGE_ORDER.filter(stage => selectedStages[stage]).length}/${WORKFLOW_STAGE_ORDER.length}`,
    },
    ...(selectedStages.indexing ? [{ id: 'settings-section-indexing', label: 'Segmentation / Indexing', icon: Layers, accent: 'amber' as const }] : []),
    ...(selectedStages.ocr && !isStandaloneMode ? [{ id: 'settings-section-ocr', label: 'OCR', icon: ScanLine, accent: 'purple' as const }] : []),
    ...(selectedStages.evaluation ? [{ id: 'settings-section-evaluation', label: 'Evaluation', icon: Award, accent: 'teal' as const }] : []),
  ];
  const settingsNavKey = settingsNavItems.map(item => item.id).join('|');
  const [activeSettingsSectionId, setActiveSettingsSectionId] = useState('settings-section-cycle');

  useEffect(() => {
    const scroller = settingsScrollRef.current;
    if (!scroller) return;
    const ids = settingsNavKey.split('|');
    const update = () => {
      // A section is "in view" once its top passes under the sticky header.
      const line = scroller.getBoundingClientRect().top + (settingsStickyRef.current?.offsetHeight ?? 0) + 24;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      // At the very bottom the last section may never reach the line.
      if (scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) {
        current = ids[ids.length - 1];
      }
      // Same value -> React skips the re-render, so scrolling stays cheap.
      setActiveSettingsSectionId(prev => (prev === current ? prev : current));
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    return () => scroller.removeEventListener('scroll', update);
  }, [settingsNavKey, loadingOrgs]);

  const scrollToSettingsSection = (id: string) => {
    const scroller = settingsScrollRef.current;
    const el = document.getElementById(id);
    if (!scroller || !el) return;
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      - (settingsStickyRef.current?.offsetHeight ?? 0) - 16;
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  return (
    <div className="flex flex-col h-full w-full flex-1 bg-slate-50 relative">
      {loadingSettings && <PageLoader />}
      {isSavingToDB && <PageLoader />}
      {isDeletingConfig && <PageLoader />}
      <div ref={settingsScrollRef} className="p-6 flex-1 overflow-y-auto pb-24">
        {/* Sticky header: title + filters stay in view while scrolling, with the
            section navigator underneath. -mx/-mt cancel the scroll area's
            padding so the bar spans edge to edge; -top-6 because the browser
            pins sticky boxes inside that 24px padding, which would otherwise
            leave a strip of scrolling content showing above the bar. */}
        <div
          ref={settingsStickyRef}
          className="sticky -top-6 z-30 -mx-6 -mt-6 mb-6 border-b border-gray-200/80 bg-slate-50 px-6 pt-5 shadow-[0_6px_16px_-12px_rgba(16,24,40,0.25)] backdrop-blur supports-[backdrop-filter]:bg-slate-50/95"
        >
        {/* No in-page title here: the top bar already shows "Config Settings",
            so the filters lead the sticky bar. */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
          {/* Customer & Org dropdowns — hidden for admin; Year & Cycle follow them and stay visible */}
          <div className="flex items-end gap-3">
            {!isAdmin && (
            <>
              <div className="w-52">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Select Customer</label>
                <div className="relative group">
                  <select
                    value={selectedCustomer}
                    onChange={e => setSelectedCustomer(e.target.value)}
                    className="w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium"
                  >
                    <option value={CUST_CODE}>{CUST_CODE}</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none group-hover:text-blue-500 transition-colors" />
                </div>
              </div>
              <div className="w-64">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Select Organization</label>
                <div className="relative group">
                  <select
                    value={selectedOrg}
                    onChange={handleOrgChange}
                    className="w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium"
                  >
                    {organizations.map(org => (
                      <option key={org.organizationid} value={org.organizationid}>
                        {org.organizationname}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none group-hover:text-blue-500 transition-colors" />
                </div>
              </div>
            </>
            )}
            {yearCycleSelector}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!deleteConfigEnabled}
                      onClick={handleDeleteConfigInfo}
                      className="h-9 px-4 gap-2 text-red-600 border-red-100 bg-red-50 hover:bg-red-100 hover:border-red-200 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Config</span>
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="bg-gray-900 text-white border-none text-[10px]">
                  {deleteConfigEnabled
                    ? 'Delete the configuration saved for this year and cycle'
                    : 'No configuration is saved for this year and cycle'}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>

        {/* Section navigator - jumps to a section; the one in view is highlighted. */}
        {!loadingOrgs && (
          <nav aria-label="Settings sections" className="flex gap-2 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {settingsNavItems.map(item => {
              const isActive = item.id === activeSettingsSectionId;
              const accent = SETTINGS_ACCENT_STYLES[item.accent];
              const NavIcon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSettingsSection(item.id)}
                  aria-current={isActive ? 'true' : undefined}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 ${
                    isActive
                      ? `${accent.navActive} shadow-sm`
                      : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900 hover:shadow-sm'
                  }`}
                >
                  <NavIcon className={`h-4 w-4 ${isActive ? '' : accent.navIcon}`} />
                  {item.label}
                  {item.meta && (
                    <span className="rounded-full bg-white/80 px-1.5 text-[11px] font-semibold text-gray-500 ring-1 ring-gray-200">
                      {item.meta}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
        </div>

        {loadingOrgs ? (
          <div className="flex items-center justify-center p-8">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        ) : (
          <div className="w-full space-y-6">
            {/* Premium Settings Container */}
            {/* Cycle Configuration Container */}
            {/* Same card (and same useCycleInstances data) as Subject & Question. */}
            <CycleConfigurationCard
              id="settings-section-cycle"
              cycles={cycleInstances}
              loading={cycleInstancesLoading}
              error={cycleInstancesError}
              selectedCode={selectedCycleInstanceCode}
              onSelect={setSelectedCycleInstanceCode}
            />

            {/* Workflow Settings Container */}
            <div id="settings-section-workflow" className={`${SETTINGS_CARD_CLASS} overflow-visible`}>
              <SettingsSectionHeader
                icon={Network}
                accent="indigo"
                title="Workflow Configuration"
                description="Set up the stages each answer script goes through."
                actions={
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setShowCombinationsDialog(true)}
                        aria-label="View workflow combinations"
                        className="shrink-0 inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-indigo-200 bg-white text-sm font-medium text-indigo-700 shadow-sm transition-all hover:bg-indigo-50 hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200"
                      >
                        <Eye className="w-4 h-4" />
                        <span className="hidden sm:inline">Combinations</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="text-xs py-1 px-2 bg-white text-gray-800 border border-gray-200 rounded-md shadow-sm">
                      View all workflow combinations
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                }
              />

              {/* Every valid stage combination, what it takes in and what it produces. */}
              <Dialog open={showCombinationsDialog} onOpenChange={setShowCombinationsDialog}>
                <DialogContent
                  className="w-[95vw] max-w-[900px] max-h-[85vh] rounded-2xl border border-gray-100 bg-white shadow-2xl flex flex-col p-0 gap-0 overflow-hidden"
                  // Only the Close button (or Escape) closes it, never a click outside.
                  onPointerDownOutside={(e) => e.preventDefault()}
                  onInteractOutside={(e) => e.preventDefault()}
                >
                  {/* Header - fixed; only the list below scrolls. */}
                  <DialogHeader className="px-6 py-5 border-b border-gray-100 shrink-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563eb] flex items-center justify-center shrink-0">
                          <Network className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 pt-0.5">
                          <DialogTitle className="text-lg font-semibold text-gray-900">Workflow Combinations</DialogTitle>
                          <DialogDescription className="text-sm text-gray-500 mt-0.5">
                            Review the {WORKFLOW_COMBINATIONS.length} stage combinations an organization can run.
                          </DialogDescription>
                        </div>
                      </div>
                      <TooltipProvider delayDuration={200}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setShowCombinationsDialog(false)}
                              aria-label="Close"
                              className="shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-full border border-gray-200 bg-white text-gray-400 hover:bg-gray-50 hover:text-gray-700 hover:border-gray-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="text-xs py-1 px-2 bg-white text-gray-800 border border-gray-200 rounded-md shadow-sm z-[60]">
                            Close
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  </DialogHeader>

                  {/* List - the only scrollable region; header and footer stay fixed. */}
                  <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-2.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-gray-200 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-gray-300">
                    {WORKFLOW_COMBINATIONS.map((combination, index) => {
                      const isCurrent = WORKFLOW_STAGE_ORDER.every(stage => Boolean(selectedStages[stage]) === combination.stages[stage]);
                      const enabled = WORKFLOW_STAGE_ORDER.filter(stage => combination.stages[stage]);
                      return (
                        <div
                          key={combination.label}
                          className={`rounded-xl border px-4 py-3.5 transition-colors duration-150 ${
                            isCurrent
                              ? 'border-blue-300 bg-blue-50/50'
                              : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                            {/* Left: numbered indicator + stage sequence */}
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span
                                className={`inline-flex items-center justify-center h-6 w-6 rounded-full text-xs font-bold shrink-0 transition-colors ${
                                  isCurrent ? 'bg-[#2563eb] text-white' : 'bg-gray-100 text-gray-500'
                                }`}
                              >
                                {index + 1}
                              </span>
                              {enabled.map((stage, stageIndex) => (
                                <KeyedFragment key={stage}>
                                  {stageIndex > 0 && <ChevronRight className="w-3.5 h-3.5 text-gray-300 shrink-0" aria-hidden="true" />}
                                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-md border whitespace-nowrap ${WORKFLOW_STAGE_STYLE[stage].chip}`}>
                                    {WORKFLOW_STAGE_STYLE[stage].label}
                                  </span>
                                </KeyedFragment>
                              ))}
                            </div>

                            {/* Right: Standalone, file type, Current */}
                            <div className="flex items-center gap-1.5 flex-wrap sm:justify-end sm:shrink-0">
                              {combination.standalone && (
                                <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                                  Standalone
                                </span>
                              )}
                              {/* What the Create Workspace dialog actually asks for, for every
                                  combination - not just the ones that offer Audio/Video. */}
                              <span
                                title={`Create Workspace accepts: ${getCombinationInputType(combination)}`}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap"
                              >
                                {combination.stages.segmentation ? (
                                  <FileText className="w-3 h-3" aria-hidden="true" />
                                ) : combination.audio ? (
                                  <Video className="w-3 h-3" aria-hidden="true" />
                                ) : combination.stages.ocr || combination.stages.indexing ? (
                                  <ImageIcon className="w-3 h-3" aria-hidden="true" />
                                ) : (
                                  <FileText className="w-3 h-3" aria-hidden="true" />
                                )}
                                {getCombinationInputType(combination)}
                              </span>
                              {isCurrent && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#2563eb] text-white whitespace-nowrap">
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  Current
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </DialogContent>
              </Dialog>

              <div className="p-6 space-y-6">
                {/* Setting 5: Workflow Stages Selection */}
                <div className="p-5 rounded-lg border border-gray-100 hover:border-blue-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <ListOrdered className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Workflow Stages</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Select the stages to run; unchecked stages are skipped for every script.</p>
                        <p className="text-xs font-medium text-cyan-600 mt-1 italic">
                          • Note: Each stage has its own settings below. Turning a stage off hides its settings and leaves them out of the saved configuration.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-4 min-w-[280px]">
                      {(() => {
                        const stageOrder: (keyof typeof selectedStages)[] = ['segmentation', 'indexing', 'ocr', 'evaluation'];
                        const stageLabels: Record<keyof typeof selectedStages, string> = {
                          segmentation: 'Segmentation',
                          indexing: 'Indexing',
                          ocr: 'OCR',
                          evaluation: 'Evaluation',
                        };

                        // Only the combinations in WORKFLOW_COMBINATIONS are allowed; the same
                        // list feeds the "View combinations" dialog.
                        type StageCombo = { segmentation: boolean; indexing: boolean; ocr: boolean; evaluation: boolean };
                        const validCombinations: StageCombo[] = WORKFLOW_COMBINATIONS.map(combination => combination.stages);

                        const allowedMessage =
                          'Allowed combinations:\n' +
                          WORKFLOW_COMBINATIONS.map((combination, index) => `${index + 1}. ${combination.label}`).join('\n');

                        const isValidCombo = (combo: StageCombo) =>
                          validCombinations.some(v =>
                            v.segmentation === combo.segmentation &&
                            v.indexing    === combo.indexing &&
                            v.ocr         === combo.ocr &&
                            v.evaluation  === combo.evaluation
                          );

                        return (
                          <div className="grid grid-cols-2 gap-3 mb-2">
                            {stageOrder.map(stage => {
                              // Every stage stays selectable: the combination rules below are
                              // the only constraint, and the mode follows from what is chosen.
                              const isStageDisabled = false;
                              return (
                              // A whole-tile click target: the Label fills the tile and
                              // targets the checkbox, and the tile highlights while checked.
                              <div key={stage} className="relative flex items-center rounded-lg border border-gray-200 bg-white transition-colors hover:border-gray-300 has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50/70 has-[:checked]:shadow-sm">
                                <input
                                  type="checkbox"
                                  id={`stage-${stage}`}
                                  checked={selectedStages[stage]}
                                  disabled={isStageDisabled}
                                  onChange={(e) => {
                                    const isChecked = e.target.checked;
                                    const newStages: StageCombo = { ...selectedStages, [stage]: isChecked };
                                    if (!isValidCombo(newStages)) {
                                      toast.error(
                                        `This stage combination is not supported. ${allowedMessage}`,
                                        { duration: 5000, style: { whiteSpace: 'pre-line' } }
                                      );
                                      return;
                                    }
                                    setSelectedStages(newStages);
                                    // Candidate Info Extraction is reset once neither Segmentation
                                    // nor Indexing is left on.
                                    if ((stage === 'segmentation' || stage === 'indexing') && !isChecked
                                      && !(newStages.segmentation || newStages.indexing)) {
                                      setIsCandidateInfoGlobalOn(false);
                                      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                      if (org) {
                                        localStorage.removeItem(`org_seg_candidateinfo_${org.organizationcode}`);
                                      }
                                    }
                                  }}
                                  className={`absolute left-3 w-4 h-4 text-[#2563eb] rounded border-gray-300 focus:ring-[#2563eb] ${isStageDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                                />
                                <Label htmlFor={`stage-${stage}`} className={`flex-1 py-2.5 pl-9 pr-3 text-sm font-medium ${isStageDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700 cursor-pointer'}`}>
                                  {stageLabels[stage]}
                                </Label>
                              </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ─── OCR Input ──────────────────────────────────────────────── */}
            {/* DISABLED: OCR Input - Image / Audio / Video selection.
                Super Admin no longer restricts the upload type here; the user now
                picks Image / Audio / Video themselves in OCR Evaluation's Create
                Workspace dialog. Kept commented (not deleted) per the agreed plan,
                in case this admin-side override needs to come back.
            <div className={`bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden mt-6 ${isStandaloneMode && selectedStages.ocr ? '' : 'hidden'}`}>
              <div className="bg-gradient-to-r from-indigo-50/80 to-blue-50/60 px-6 py-4 border-b border-indigo-100/60 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 mr-1">
                      <ToggleRight className="w-4 h-4" />
                    </span>
                    OCR Input
                  </h3>
                  <p className="text-sm text-gray-500 mt-0.5">OCR runs on its own, so workspaces run against that single stage. Choose what evaluators upload.</p>
                </div>
              </div>

              <div className="p-6 space-y-6">
                [ Standalone OCR only: evaluators upload either answer images (the
                    existing image flow) or audio recordings that are transcribed. ]
                {isStandaloneMode && selectedStages.ocr && (
                  <div className="p-5 rounded-lg border border-gray-100 hover:border-indigo-100 hover:shadow-md transition-all duration-200 bg-white group">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                      <div className="flex gap-4">
                        <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                          {standaloneInputType === 'audio'
                            ? <AudioLines className="w-5 h-5" />
                            : standaloneInputType === 'video'
                              ? <Video className="w-5 h-5" />
                              : <ImageIcon className="w-5 h-5" />}
                        </div>
                        <div className="flex flex-col items-start">
                          <Label className="text-sm font-semibold text-gray-900 text-base">OCR Input Type</Label>
                          <p className="text-sm text-gray-500 mt-1 max-w-md">Choose what evaluators upload when creating a workspace.</p>
                          <p className="text-xs font-medium text-indigo-600 mt-1 italic">
                            {standaloneInputType === 'audio'
                              ? '• Audio: candidate recordings (MP3 / WAV) are uploaded and transcribed.'
                              : standaloneInputType === 'video'
                                ? '• Video: candidate answer videos (MP4 only) are uploaded and transcribed.'
                                : '• Image: answer script images (PNG / JPG) are uploaded and extracted.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-white border border-indigo-200 rounded-lg p-1 shadow-sm mt-2 md:mt-0 self-start">
                        {([
                          { value: 'image' as const, label: 'Image', Icon: ImageIcon },
                          { value: 'audio' as const, label: 'Audio', Icon: AudioLines },
                          { value: 'video' as const, label: 'Upload Video', Icon: Video },
                        ]).map(({ value, label, Icon }) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => {
                              setStandaloneInputType(value);
                              const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                              if (org) localStorage.setItem(`org_standalone_input_${org.organizationcode}`, value);
                            }}
                            aria-pressed={standaloneInputType === value}
                            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-semibold transition-all ${
                              standaloneInputType === value
                                ? 'bg-indigo-500 text-white shadow-sm'
                                : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            */}


            {/* ─── Indexing Config Section ─────────────────────────────── */}
            {/* overflow-visible so the per-question image dropdowns are not clipped. */}
            {/* Shown only when Indexing runs - Segmentation alone has nothing in here
                relevant to it (Candidate Info Extraction included), so Segmentation-only
                hides this whole card instead of showing it with nothing useful inside. */}
            <div id="settings-section-indexing" className={`${SETTINGS_CARD_CLASS} overflow-visible ${!selectedStages.indexing ? 'hidden' : ''}`}>
              <SettingsSectionHeader
                icon={Layers}
                accent="amber"
                title="Segmentation / Indexing Configuration"
                badge={!selectedStages.indexing && <span className="text-xs font-medium text-orange-500 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-100">Disabled</span>}
                description="Define how answer script pages map to questions."
              />

              <div className="p-6 space-y-6">
                {/* Candidate Info Extraction decides whether the first page of a script is
                    the candidate information page. It applies to Segmentation and to
                    Indexing, so it shows whenever either stage runs. */}
                <div className={`p-5 rounded-lg border border-gray-100 hover:border-blue-100 hover:shadow-md transition-all duration-200 bg-white group ${isStandaloneMode ? 'hidden' : ''}`}>
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <User className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Candidate Info Extraction</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Use the first page of each script for candidate details, not answers.</p>
                      </div>
                    </div>

                    {/* Simplified global control panel */}
                    <div className="flex flex-col gap-2 min-w-[280px] mt-2 md:mt-0">
                      <div className="flex items-center justify-between bg-white rounded-lg border border-amber-200 px-3 py-2.5 shadow-sm">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-gray-600">Global status</span>
                          <span className={`text-[10px] mt-0.5 font-semibold ${(candidateInfoStageOn && isCandidateInfoGlobalOn) ? 'text-amber-600' : 'text-red-400'}`}>
                            {(candidateInfoStageOn && isCandidateInfoGlobalOn) ? '● Active globally' : '○ Inactive globally'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${(candidateInfoStageOn && isCandidateInfoGlobalOn) ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-500'}`}>
                            {(candidateInfoStageOn && isCandidateInfoGlobalOn) ? 'ON' : 'OFF'}
                          </span>
                          <Switch 
                            disabled={!candidateInfoStageOn}
                            checked={candidateInfoStageOn && isCandidateInfoGlobalOn} 
                            onCheckedChange={(checked) => {
                              setIsCandidateInfoGlobalOn(checked);
                              const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                              if (org) {
                                const globalKey = `org_seg_candidateinfo_${org.organizationcode}`;
                                if (checked) {
                                  localStorage.setItem(globalKey, '1');
                                } else {
                                  localStorage.removeItem(globalKey);
                                }
                              }
                            }} 
                            className="data-[state=checked]:bg-amber-500" 
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* Answer Script is the Indexing stage's configuration, so it follows the
                    same rule as the Segmentation/OCR/Evaluation sections: unchecking the
                    Indexing stage disables it. pointer-events-none stops the mouse and the
                    disabled attributes below stop keyboard/tab editing. */}
                <div className={`p-5 rounded-lg border border-gray-100 hover:border-blue-100 hover:shadow-md transition-all duration-200 bg-white group ${!selectedStages.indexing ? 'hidden' : ''}`}>
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <Layers className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Answer Script Structure</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Choose whether pages are mapped to questions in advance or left flexible.</p>
                        {showFlexibleMaxQuestions && (
                          <p className="text-xs font-medium text-blue-600 mt-1 italic animate-in fade-in zoom-in-40 duration-300">
                            &bull; Note: Each flexible script holds up to {parseInt(String(flexibleMaxQuestions)) || 10} question{(parseInt(String(flexibleMaxQuestions)) || 10) === 1 ? '' : 's'}.
                          </p>
                        )}
                        {answerScriptType === 'predefined' && (
                          <>
                            <p className="text-xs font-medium text-orange-600 mt-1 italic animate-in fade-in zoom-in-40 duration-300">
                              • Note: This predefined mapping covers {parseInt(String(predefinedMaxQuestions)) || 1} question{(parseInt(String(predefinedMaxQuestions)) || 1) === 1 ? '' : 's'} and {parseInt(String(predefinedMaxImages)) || 1} image{(parseInt(String(predefinedMaxImages)) || 1) === 1 ? '' : 's'} per script.
                            </p>
                            <button
                              onClick={() => setIsPredefinedExpanded(!isPredefinedExpanded)}
                              disabled={!selectedStages.indexing}
                              className="text-[11px] font-medium text-gray-500 hover:text-orange-600 flex items-center gap-1 transition-colors mt-3 disabled:cursor-not-allowed"
                            >
                              {isPredefinedExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              {isPredefinedExpanded ? 'Hide' : 'Configure'} Mapping Details
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-4 min-w-[280px]">
                      <div className="flex items-center gap-4">
                        <div className="flex-1 flex items-center justify-center gap-3 bg-gray-50/80 p-2 rounded-lg border border-gray-100 shadow-inner">
                          <span
                            title={lockAnswerScriptToFlexible
                              ? 'Standalone Mode always uses a flexible answer script.'
                              : undefined}
                            className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-all ${(!selectedStages.indexing || lockAnswerScriptToFlexible) ? 'cursor-not-allowed' : 'cursor-pointer'} ${lockAnswerScriptToFlexible ? 'text-gray-300' : answerScriptType === 'predefined' ? 'bg-white shadow-sm text-gray-800 border border-gray-200' : 'text-gray-500 hover:text-gray-700'}`}
                            onClick={() => {
                              if (lockAnswerScriptToFlexible) return;
                              if (selectedStages.indexing) setAnswerScriptType('predefined');
                            }}
                          >
                            Predefined
                          </span>
                          <Switch
                            checked={answerScriptType === 'flexible'}
                            disabled={!selectedStages.indexing || lockAnswerScriptToFlexible}
                            title={lockAnswerScriptToFlexible
                              ? 'Standalone Mode always uses a flexible answer script.'
                              : undefined}
                            onCheckedChange={(checked) => {
                              if (lockAnswerScriptToFlexible) return;
                              setAnswerScriptType(checked ? 'flexible' : 'predefined');
                            }}
                            className="data-[state=checked]:bg-[#2563eb] disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                          <span
                            title={lockAnswerScriptToFlexible
                              ? 'Standalone Mode always uses a flexible answer script.'
                              : undefined}
                            className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-all ${(!selectedStages.indexing || lockAnswerScriptToFlexible) ? 'cursor-not-allowed' : 'cursor-pointer'} ${answerScriptType === 'flexible' ? 'bg-white shadow-sm text-blue-600 border border-blue-100' : 'text-gray-500 hover:text-gray-700'}`}
                            onClick={() => {
                              if (lockAnswerScriptToFlexible) return;
                              if (selectedStages.indexing) setAnswerScriptType('flexible');
                            }}
                          >
                            Flexible
                          </span>
                        </div>
                      </div>

                      {/* A flexible script needs no page mapping, so Max Questions
                          is the only thing worth asking for. */}
                      {showFlexibleMaxQuestions && (
                        <div className="bg-blue-50/60 border border-blue-100 rounded-lg p-3 animate-in fade-in slide-in-from-top-1 duration-300">
                          <Label className="text-xs font-semibold text-gray-700">Max Questions</Label>
                          <p className="text-[11px] text-gray-500 mt-0.5">
                            Maximum number of questions in a flexible script (default 10).
                          </p>
                          <Input
                            type="number"
                            min={1}
                            max={99}
                            step={1}
                            inputMode="numeric"
                            placeholder="Enter max questions (1–99)"
                            value={flexibleMaxQuestions}
                            disabled={!selectedStages.indexing}
                            onKeyDown={blockNonDigitCountKeys}
                            onChange={(e) => setFlexibleMaxQuestions(toCountValue(e.target.value))}
                            className="mt-1.5 bg-white disabled:cursor-not-allowed disabled:bg-gray-100"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {isPredefinedExpanded && answerScriptType === 'predefined' && (() => {
                  // ── Predefined tagging workflow ──────────────────────────────────
                  // "Max Questions" decides how many question slots are offered for
                  // tagging; "Max Images" decides the pool of images (1.png … N.png).
                  // Every image belongs to exactly one question, so the tagged total can
                  // never exceed the taggable pool, while one question may hold several.
                  // e.g. 8 questions / 12 images => 8 slots shown, with 4 spare images
                  // that can be attached to whichever question needs them.
                  //
                  // Candidate Info Extraction reserves 1.png as the candidate
                  // information page, so when it is ON the pool starts at 2.png.
                  const maxQ = parseInt(String(predefinedMaxQuestions)) || 1;
                  const maxImg = parseInt(String(predefinedMaxImages)) || 1;
                  const firstImg = firstTaggableImage();
                  const taggableImages = Array.from(
                    { length: Math.max(0, maxImg - firstImg + 1) },
                    (_, i) => i + firstImg
                  );

                  // Max Questions / Max Images is briefly empty while being retyped, and
                  // the math above falls back to 1 for that instant - it must not make
                  // this screen show a tag on some now out-of-range image (e.g. 4.png
                  // still shown once Max Images is cleared) as if it were still valid.
                  // predefinedMapping itself stays untouched here so nothing is lost;
                  // this view is filtered down to what the current count actually allows,
                  // and the real prune (with its removed-tags confirmation) only runs once
                  // a real number is committed, in requestPredefinedConfigChange.
                  const visibleMapping: Record<string, number[]> = {};
                  Object.entries(predefinedMapping).forEach(([key, imgs]) => {
                    const kept = (imgs || []).filter(n => taggableImages.includes(n));
                    if (kept.length) visibleMapping[key] = kept;
                  });

                  // image number -> every question currently holding it, since one
                  // image can be tagged to several questions at once.
                  const imageOwners: Record<number, number[]> = {};
                  Object.keys(visibleMapping).forEach(key => {
                    const qn = parseInt(key.replace(/^q/, ''), 10);
                    (visibleMapping[key] || []).forEach(img => {
                      if (!imageOwners[img]) imageOwners[img] = [];
                      if (!imageOwners[img].includes(qn)) imageOwners[img].push(qn);
                    });
                  });
                  Object.values(imageOwners).forEach(list => list.sort((a, b) => a - b));
                  // Counts distinct images, so an image on three questions still counts once.
                  const taggedCount = Object.keys(imageOwners).length;
                  const untaggedImages = taggableImages.filter(n => !imageOwners[n]);
                  const notEnoughImages = taggableImages.length < maxQ;

                  return (
                  <div className={`mt-5 pt-4 border-t border-gray-50 col-span-full w-full transition-opacity duration-300 ${!selectedStages.indexing ? 'hidden' : ''}`}>
                    <div className="flex gap-6 mb-4">
                      <div className="flex-1">
                        <Label className="text-xs font-medium text-gray-700">Max Questions</Label>
                        <Input type="number" min={1} max={99} step={1} inputMode="numeric" placeholder="Enter max questions (1–99)" value={predefinedMaxQuestions} disabled={!selectedStages.indexing} onKeyDown={blockNonDigitCountKeys} onChange={(e) => requestPredefinedConfigChange('questions', toCountValue(e.target.value))} className="mt-1 disabled:cursor-not-allowed disabled:bg-gray-100" />
                      </div>
                      <div className="flex-1">
                        <Label className="text-xs font-medium text-gray-700">Max Images</Label>
                        <Input type="number" min={1} max={99} step={1} inputMode="numeric" placeholder={`Enter max images (${minPredefinedImages}–99)`} value={predefinedMaxImages} disabled={!selectedStages.indexing} onKeyDown={blockNonDigitCountKeys} onChange={(e) => requestPredefinedConfigChange('images', toCountValue(e.target.value))} className={`mt-1 disabled:cursor-not-allowed disabled:bg-gray-100 ${maxImagesError ? 'border-red-400 focus-visible:ring-red-200' : ''}`} />
                        {maxImagesError && (
                          <p className="text-[11px] text-red-600 font-medium mt-1 leading-snug">{maxImagesError}</p>
                        )}
                      </div>
                      {/* Page image format: the tagging pool is 1.png … N.png or 1.jpg … N.jpg. */}
                      <div className="shrink-0">
                        <Label className="text-xs font-medium text-gray-700">Image Format</Label>
                        <div className="mt-1 flex w-max items-center gap-0.5 rounded-md border border-gray-200 bg-gray-50 p-0.5 h-10">
                          {(['png', 'jpg'] as const).map(format => (
                            <button
                              key={format}
                              type="button"
                              disabled={!selectedStages.indexing}
                              onClick={() => setPredefinedImageFormat(format)}
                              className={`px-3 h-9 rounded text-xs font-semibold uppercase transition-colors disabled:cursor-not-allowed ${predefinedImageFormat === format
                                ? 'bg-indigo-500 text-white shadow-sm'
                                : 'text-gray-500 hover:text-gray-700'
                                }`}
                            >
                              {format}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Live validation of the Candidate + Max Questions + Max Images combination */}
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">{maxQ} question{maxQ === 1 ? '' : 's'}</span>
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">{maxImg} image{maxImg === 1 ? '' : 's'}</span>
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-orange-100 text-orange-700">{taggedCount} / {taggableImages.length} tagged</span>
                      {/* Blue read as a neutral note rather than "this still needs attention" -
                          amber matches the "tagged" count beside it, and green is kept only for
                          the fully-resolved state, same as the badge below it. */}
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${untaggedImages.length ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {untaggedImages.length ? `${untaggedImages.length} untagged` : 'All images tagged'}
                      </span>
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${candidateInfoActive ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-500'}`}>
                        Candidate info: {candidateInfoActive ? 'ON' : 'OFF'}
                      </span>
                    </div>

                    {/* What the Candidate Info toggle does to the taggable page range */}
                    {candidateInfoActive ? (
                      <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200">
                        <User className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                        <p className="text-[11px] text-amber-700">
                          <span className="font-semibold">1.{predefinedImageFormat} is the Candidate Info page</span> — it is hidden from question tagging. Questions are tagged from 2.{predefinedImageFormat} … {maxImg}.{predefinedImageFormat}.
                        </p>
                      </div>
                    ) : (
                      <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-gray-50 border border-gray-200">
                        <User className="w-3.5 h-3.5 text-gray-400 mt-0.5 shrink-0" />
                        <p className="text-[11px] text-gray-500">
                          Candidate Info is off — no candidate information page is extracted, so <span className="font-semibold text-gray-600">1.{predefinedImageFormat} is available for question tagging</span>.
                        </p>
                      </div>
                    )}

                    {untaggedImages.length > 0 && (
                      <p className="text-[11px] text-gray-500 mb-3">
                        Free to tag against any question: <span className="font-medium text-gray-600">{untaggedImages.map(n => `${n}.${predefinedImageFormat}`).join(', ')}</span>
                      </p>
                    )}

                    {notEnoughImages && (
                      <div className="mb-4 flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                        <p className="text-[11px] text-amber-700">
                          Only {taggableImages.length} taggable image{taggableImages.length === 1 ? '' : 's'} for {maxQ} questions — {maxQ - taggableImages.length} question{maxQ - taggableImages.length === 1 ? '' : 's'} cannot receive an image.
                        </p>
                      </div>
                    )}

                    <TooltipProvider delayDuration={200}>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      {Array.from({ length: maxQ }).map((_, i) => {
                        const qNum = i + 1;
                        const assigned = visibleMapping[`q${qNum}`] || [];
                        return (
                          <div key={qNum} className="p-3 bg-gray-50 rounded-lg border border-gray-100 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <Label className="text-xs font-bold text-gray-700">Question {qNum}</Label>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${assigned.length ? 'bg-orange-100 text-orange-700' : 'bg-gray-200 text-gray-500'}`}>
                                {assigned.length} image{assigned.length === 1 || 0 ? '' : 's'}
                              </span>
                            </div>
                            <div className="relative q-dropdown-container">
                              {/* The closed selector truncates a long list, so hovering shows every
                                  image tagged to this question. */}
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div
                                    onClick={() => setOpenDropdownQNum(openDropdownQNum === qNum ? null : qNum)}
                                    className="w-full px-3 py-2 border border-gray-200 rounded-md bg-white flex justify-between items-center cursor-pointer text-xs min-h-[36px]"
                                  >
                                    <span className="truncate text-gray-700">
                                      {assigned.length > 0
                                        ? assigned.map(n => `${n}.${predefinedImageFormat}`).join(', ')
                                        : 'Select images...'}
                                    </span>
                                    <ChevronDown className="w-3 h-3 text-gray-400 shrink-0" />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="max-w-xs text-xs">
                                  {assigned.length > 0 ? (
                                    <>
                                      <p className="font-semibold mb-0.5">Question {qNum} - {assigned.length} image{assigned.length === 1 ? '' : 's'}</p>
                                      <p className="whitespace-pre-wrap break-words">{assigned.map(n => `${n}.${predefinedImageFormat}`).join(', ')}</p>
                                    </>
                                  ) : 'No images tagged to this question yet'}
                                </TooltipContent>
                              </Tooltip>
                              {openDropdownQNum === qNum && (
                                <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-gray-200 rounded-md shadow-lg py-1">
                                  {taggableImages.length === 0 && (
                                    <div className="px-3 py-2 text-[11px] text-gray-400">No images available to tag</div>
                                  )}
                                  {taggableImages.map(imgNum => {
                                    const owners = imageOwners[imgNum] || [];
                                    const isSelected = owners.includes(qNum);
                                    // Other questions sharing this image - shown for context only,
                                    // it never blocks tagging it here as well.
                                    const sharedWith = owners.filter(o => o !== qNum);
                                    return (
                                      <div
                                        key={imgNum}
                                        // The row only tags. Untagging is the Remove button's job
                                        // alone, so a stray click cannot drop an image.
                                        onClick={() => { if (!isSelected) toggleImageForQuestion(qNum, imgNum); }}
                                        title={sharedWith.length ? `Also tagged to Question${sharedWith.length === 1 ? '' : 's'} ${sharedWith.join(', ')}` : undefined}
                                        className={`px-3 py-1.5 text-xs flex items-center justify-between gap-2 ${isSelected ? 'cursor-default' : 'hover:bg-gray-50 cursor-pointer'}`}
                                      >
                                        <span className={isSelected ? 'font-medium text-orange-700' : 'text-gray-600'}>{imgNum}.{predefinedImageFormat}</span>
                                        <span className="flex items-center gap-1 shrink-0">
                                          {sharedWith.length > 0 && (
                                            <span className="text-[9px] font-bold text-gray-400">{sharedWith.map(o => `Q${o}`).join(' ')}</span>
                                          )}
                                          {/* Untags just this image. stopPropagation keeps the row's
                                              own toggle from firing straight after and re-adding it. */}
                                          {isSelected && (
                                            <Tooltip>
                                              <TooltipTrigger asChild>
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleImageForQuestion(qNum, imgNum);
                                                  }}
                                                  aria-label={`Remove ${imgNum}.${predefinedImageFormat} from Question ${qNum}`}
                                                  className="p-0.5 rounded text-orange-600 hover:text-red-600 hover:bg-red-50 transition-colors"
                                                >
                                                  <X className="w-3 h-3" />
                                                </button>
                                              </TooltipTrigger>
                                              <TooltipContent side="top" className="text-xs">
                                                Remove from Question {qNum}
                                              </TooltipContent>
                                            </Tooltip>
                                          )}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    </TooltipProvider>
                  </div>
                  );
                })()}

                {/* Confirm before a config change drops tags the user already made */}
                {pendingPredefinedConfig && (
                  <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                    <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl ring-1 ring-black/5 p-6 animate-in zoom-in-95 duration-200">
                      <div className="flex items-start gap-3 mb-4">
                        <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-gray-900">Remove Existing Tags?</h3>
                          <p className="text-xs text-gray-500 mt-1">
                            Setting <span className="font-semibold text-gray-700">Max {pendingPredefinedConfig.field === 'questions' ? 'Questions' : 'Images'}</span> to <span className="font-semibold text-gray-700">{pendingPredefinedConfig.value}</span> invalidates part of the current mapping.
                          </p>
                        </div>
                      </div>
                      <div className="space-y-2 mb-5">
                        {pendingPredefinedConfig.removedQuestions.length > 0 && (
                          <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-100">
                            <p className="text-[11px] font-semibold text-red-700">Questions removed</p>
                            <p className="text-[11px] text-red-600 mt-0.5">{pendingPredefinedConfig.removedQuestions.map(n => `Q${n}`).join(', ')}</p>
                          </div>
                        )}
                        {pendingPredefinedConfig.removedImages.length > 0 && (
                          <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-100">
                            <p className="text-[11px] font-semibold text-red-700">Image tags cleared</p>
                            <p className="text-[11px] text-red-600 mt-0.5">{pendingPredefinedConfig.removedImages.map(n => `${n}.${predefinedImageFormat}`).join(', ')}</p>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-end gap-3">
                        <button onClick={() => setPendingPredefinedConfig(null)}
                          className="px-5 py-2 text-sm border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50 font-bold transition-colors">
                          Cancel
                        </button>
                        <button onClick={confirmPredefinedConfigChange}
                          className="px-5 py-2 text-sm bg-amber-600 text-white font-bold rounded-lg hover:bg-amber-700 transition-colors">
                          Remove &amp; Apply
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ─── OCR Config Section ─────────────────────────────── */}
            <div id="settings-section-ocr" className={`${SETTINGS_CARD_CLASS} overflow-hidden transition-opacity duration-300 ${(!selectedStages.ocr || isStandaloneMode) ? 'hidden' : ''}`}>
              <SettingsSectionHeader
                icon={ScanLine}
                accent="purple"
                title="OCR Configuration"
                badge={!selectedStages.ocr && <span className="text-xs font-medium text-orange-500 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-100">Disabled</span>}
                description="Control how OCR output is produced, globally or per subject."
              />

              <div className="p-6 space-y-6">

                {/* OCR Setting 1: Standards Met Count, and OCR Setting 1b: Threshold Scores.
                    Independent settings, stacked one below the other (not side by side, and
                    not gated on each other) - Threshold Scores no longer depends on Standards
                    Met Count being on. */}
                <div className={`flex flex-col gap-4 ${isStandaloneMode ? 'hidden' : ''}`}>
                  <div className="p-5 rounded-lg border border-gray-100 hover:border-violet-100 hover:shadow-md transition-all duration-200 bg-white group">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Standards Met Count</Label>
                        <p className="text-sm text-gray-500 mt-1">Include the number of standards each candidate has met in the OCR output.</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between bg-white rounded-lg border border-violet-100 px-3 py-2.5">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium text-gray-600">Global status</span>
                        <span className={`text-[10px] mt-0.5 font-semibold ${isStandardsGlobalOn ? 'text-violet-600' : 'text-red-400'}`}>
                          {isStandardsGlobalOn ? '● Active for all subjects' : '○ Inactive globally'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${isStandardsGlobalOn ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-500'}`}>
                          {isStandardsGlobalOn ? 'ON' : 'OFF'}
                        </span>
                        <Switch checked={isStandardsGlobalOn} onCheckedChange={(val) => {
                          setIsStandardsGlobalOn(val);
                          const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                          if (org) {
                            const globalKey = `org_standards_count_${org.organizationcode}`;
                            localStorage.setItem(globalKey, val ? '1' : '0');
                          }
                        }} className="data-[state=checked]:bg-violet-600" />
                      </div>
                    </div>
                  </div>

                  {/* OCR Setting 1b: Threshold Scores - independent of Standards Met Count,
                      never disabled or dimmed by it. */}
                  <div className="p-5 rounded-lg border border-gray-100 hover:border-violet-100 hover:shadow-md transition-all duration-200 bg-white group">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">OCR Threshold Scores</Label>
                        <p className="text-sm text-gray-500 mt-1">Choose whether Evaluation depends on an OCR score, and set the cutoff.</p>
                      </div>
                    </div>
                    <div className="mt-4 space-y-2">
                      <div className="flex items-center justify-between gap-3 bg-white rounded-lg border border-violet-100 px-3 py-2.5">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-gray-600">Depends on threshold scores</span>
                          <span className="text-[10px] mt-0.5 text-gray-400">
                            Turn on to require a minimum OCR score for Evaluation.
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${isThresholdDependent ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-500'}`}>
                            {isThresholdDependent ? 'YES' : 'NO'}
                          </span>
                          <Switch
                            checked={isThresholdDependent}
                            onCheckedChange={(val) => {
                              setIsThresholdDependent(val);
                              const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                              if (org) {
                                localStorage.setItem(`org_threshold_dependent_${org.organizationcode}`, val ? '1' : '0');
                              }
                            }}
                            className="data-[state=checked]:bg-violet-600"
                          />
                        </div>
                      </div>

                      {isThresholdDependent && (
                        <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-300">
                          <div className="flex items-center justify-between bg-white rounded-lg border border-violet-100 px-3 py-2">
                            <span className="text-xs font-medium text-gray-600">OCR Threshold</span>
                            <div className="w-20">
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                step={1}
                                inputMode="numeric"
                                placeholder={DEFAULT_THRESHOLD}
                                value={ocrThreshold}
                                onKeyDown={blockNonDigitCountKeys}
                                onChange={(e) => {
                                  const val = toThresholdValue(e.target.value);
                                  setOcrThreshold(val);
                                  const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                  if (org) localStorage.setItem(`org_ocr_threshold_${org.organizationcode}`, val || DEFAULT_THRESHOLD);
                                }}
                                className="text-center font-bold text-violet-700 py-1.5 text-sm border-violet-200 focus:border-violet-500 focus:ring-violet-100"
                              />
                            </div>
                          </div>
                          <p className="text-[10px] text-gray-400 italic px-0.5">
                            * Score out of 100. Defaults to {DEFAULT_THRESHOLD}.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* OCR Setting 2: Metadata */}
                {/* DISABLED: OCR Setting 2 - Metadata Present
                <div className="p-5 rounded-lg border border-gray-100 hover:border-teal-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <Database className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Metadata Present</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Include the metadata OCR returns alongside the extracted text.</p>
                      </div>
                    </div>

                    [ Advanced unified control panel ]
                    <div className="flex flex-col gap-2 min-w-[300px]">
                      <div className="rounded-xl border border-teal-100 bg-gradient-to-br from-teal-50/60 to-white overflow-hidden shadow-sm">
                        <div className="p-3">
                          <div className="flex items-center justify-between bg-white rounded-lg border border-teal-100 px-3 py-2.5">
                            <div className="flex flex-col">
                              <span className="text-xs font-medium text-gray-600">Global status</span>
                              <span className={`text-[10px] mt-0.5 font-semibold ${isMetadataGlobalOn ? 'text-teal-600' : 'text-red-400'}`}>
                                {isMetadataGlobalOn ? '● Active for all subjects' : '○ Inactive globally'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${isMetadataGlobalOn ? 'bg-teal-100 text-teal-700' : 'bg-gray-100 text-gray-500'}`}>
                                {isMetadataGlobalOn ? 'ON' : 'OFF'}
                              </span>
                              <Switch checked={isMetadataGlobalOn} onCheckedChange={(val) => {
                                setIsMetadataGlobalOn(val);
                                const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                if (org) {
                                  const globalKey = `org_ocr_metadata_${org.organizationcode}`;
                                  localStorage.setItem(globalKey, val ? '1' : '0');
                                }
                              }} className="data-[state=checked]:bg-teal-600" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                */}

                {/* OCR Setting 3: Question Number Extraction */}
                {/* DISABLED: OCR Setting 3 - Question Number Extraction
                <div className="p-5 rounded-lg border border-gray-100 hover:border-cyan-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <ListOrdered className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Question Number Extraction</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Read the question number written on each page so answers are matched to questions automatically.</p>
                      </div>
                    </div>

                    [ Advanced unified control panel ]
                    <div className="flex flex-col gap-2 min-w-[300px]">
                      <div className="rounded-xl border border-cyan-100 bg-gradient-to-br from-cyan-50/60 to-white overflow-hidden shadow-sm">
                        <div className="p-3">
                          <div className="flex items-center justify-between bg-white rounded-lg border border-cyan-100 px-3 py-2.5">
                            <div className="flex flex-col">
                              <span className="text-xs font-medium text-gray-600">Global status</span>
                              <span className={`text-[10px] mt-0.5 font-semibold ${isQNumGlobalOn ? 'text-cyan-600' : 'text-red-400'}`}>
                                {isQNumGlobalOn ? '● Active for all subjects' : '○ Inactive globally'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${isQNumGlobalOn ? 'bg-cyan-100 text-cyan-700' : 'bg-gray-100 text-gray-500'}`}>
                                {isQNumGlobalOn ? 'ON' : 'OFF'}
                              </span>
                              <Switch checked={isQNumGlobalOn} onCheckedChange={(val) => {
                                setIsQNumGlobalOn(val);
                                const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                if (org) {
                                  const globalKey = `org_ocr_qnum_${org.organizationcode}`;
                                  localStorage.setItem(globalKey, val ? '1' : '0');
                                }
                              }} className="data-[state=checked]:bg-cyan-600" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                */}

              </div>
            </div>
            {/* ─── End OCR Config Section ──────────────────────────── */}

            <div id="settings-section-evaluation" className={`${SETTINGS_CARD_CLASS} overflow-hidden transition-opacity duration-300 ${!selectedStages.evaluation ? 'hidden' : ''}`}>
              <SettingsSectionHeader
                icon={Award}
                accent="teal"
                title="Evaluation Thresholds"
                badge={!selectedStages.evaluation && <span className="text-xs font-medium text-orange-500 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-100">Disabled</span>}
                description="Set the pass mark, Top N scoring and the Live-evaluation Agent."
              />

              <div className="p-6 space-y-6">
                {/* Setting 1: Pass Mark */}
                <div className="p-5 rounded-lg border border-gray-100 hover:border-emerald-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <Award className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Pass/Fail Mark Threshold</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Scores at or above this value are marked as pass and shown in <span className="font-medium text-emerald-600">green</span>.</p>
                        <button
                          onClick={() => setIsPassMarkExpanded(!isPassMarkExpanded)}
                          className="mt-3 px-3 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 border border-emerald-200 rounded flex items-center gap-1.5 transition-all w-fit shadow-sm"
                        >
                          {isPassMarkExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          {isPassMarkExpanded ? 'Hide' : 'View'} Per-Subject Values
                        </button>
                      </div>
                    </div>

                    {/* Advanced unified control panel */}
                    <div className="flex flex-col gap-2 min-w-[300px]">
                      <div className="rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50/60 to-white overflow-hidden shadow-sm">
                        {/* Scope selector tabs */}
                        <div className="flex border-b border-emerald-100">
                          <button
                            onClick={() => {
                              setIsPassMarkSubjectSpecific(false);
                              const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                              if (org) {
                                const globalKey = `org_pass_mark_${org.organizationcode}`;
                                setPassMark(localStorage.getItem(globalKey) || '40');
                              }
                            }}
                            className={`flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                              !isPassMarkSubjectSpecific
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'bg-transparent text-gray-500 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${!isPassMarkSubjectSpecific ? 'bg-white' : 'bg-gray-300'}`} />
                            Global
                          </button>

                        </div>

                        {/* Value control area */}
                        <div className="p-3">
                          {isPassMarkSubjectSpecific ? (
                            <div className="flex flex-col gap-2">
                              <div className="relative">
                                <select
                                  value={passMarkSubjectCode}
                                  onChange={(e) => {
                                    const newSubj = e.target.value;
                                    setPassMarkSubjectCode(newSubj);
                                    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                    if (org) {
                                      const subjKey = `org_pass_mark_${org.organizationcode}_${newSubj}`;
                                      const globalKey = `org_pass_mark_${org.organizationcode}`;
                                      const val = localStorage.getItem(subjKey) || localStorage.getItem(globalKey) || '40';
                                      setPassMark(val);
                                    }
                                  }}
                                  disabled={loadingSubjects}
                                  className="w-full px-3 py-2.5 pr-8 text-sm border border-emerald-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 appearance-none hover:border-emerald-300 transition-colors font-medium text-gray-700"
                                >
                                  {loadingSubjects ? <option value="">Loading...</option>
                                    : subjects.length > 0 ? subjects.map(s => <option key={s.subjectcode} value={s.subjectcode}>{s.subjectname}</option>)
                                    : <option value="">No subjects found</option>}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-400 pointer-events-none" />
                              </div>
                              <div className="flex items-center justify-between bg-white rounded-lg border border-emerald-100 px-3 py-2">
                                <span className="text-xs font-medium text-gray-600">Pass mark value</span>
                                <div className="w-20">
                                  <Input type="number" min="1" max="99" value={passMark} onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === '' || (Number(val) >= 1 && Number(val) <= 99 && !val.includes('.'))) {
                                      setPassMark(val);
                                      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                      if (org && passMarkSubjectCode) {
                                        const subjKey = `org_pass_mark_${org.organizationcode}_${passMarkSubjectCode}`;
                                        localStorage.setItem(subjKey, val || '40');
                                        setSubjects([...subjects]);
                                      }
                                    }
                                  }} placeholder="40"
                                    className="text-center font-bold text-emerald-700 py-1.5 text-sm border-emerald-200 focus:border-emerald-500 focus:ring-emerald-100" />
                                </div>
                              </div>
                              <p className="text-[10px] text-gray-400 italic px-0.5">* Applies to this subject only and overrides the global value.</p>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between bg-white rounded-lg border border-emerald-100 px-3 py-2.5">
                              <div className="flex flex-col">
                                <span className="text-xs font-medium text-gray-600">Global pass mark</span>
                                <span className="text-[10px] mt-0.5 font-semibold text-emerald-600">
                                  ● Applies to all subjects
                                </span>
                              </div>
                              <div className="w-20">
                                <Input type="number" min="1" max="99" value={passMark} onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === '' || (Number(val) >= 1 && Number(val) <= 99 && !val.includes('.'))) {
                                    setPassMark(val);
                                    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                    if (org) {
                                      const globalKey = `org_pass_mark_${org.organizationcode}`;
                                      localStorage.setItem(globalKey, val || '40');
                                      setSubjects([...subjects]);
                                    }
                                  }
                                }} placeholder="40"
                                  className="text-center font-bold text-emerald-700 py-1.5 text-sm border-emerald-200 focus:border-emerald-500 focus:ring-emerald-100" />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {isPassMarkExpanded && (
                    <div className="mt-5 pt-4 border-t border-gray-50">
                      <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 animate-in fade-in slide-in-from-top-2">
                        {(loadingSubjects || subjects.length === 0) && (
                          <p className="col-span-full rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500">
                            {loadingSubjects ? 'Loading subjects...' : 'No active subjects in the selected cycle.'}
                          </p>
                        )}
                        {!loadingSubjects && subjects.map(s => {
                          const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                          if (!org) return null;
                          const subjKey = `org_pass_mark_${org.organizationcode}_${s.subjectcode}`;
                          const subjVal = localStorage.getItem(subjKey);
                          const isOverride = !!subjVal;
                          return (
                            // A subject without its own value simply follows the global pass
                            // mark, so it shows that number plainly; only an override is highlighted.
                            // Indigo, not emerald/green, marks "this subject has an override" -
                            // green here is reserved for "this score passes" (see the heading
                            // above), and a card for a low override value showing green would
                            // read as if it were itself a passing score.
                            <div key={s.subjectcode} className={`p-3 rounded-lg border text-sm flex justify-between items-center transition-colors ${isOverride ? 'bg-indigo-50 border-indigo-300 ring-1 ring-indigo-200' : 'bg-gray-50 border-gray-100'}`}>
                              <div className="min-w-0 mr-2">
                                <span className={`font-medium truncate block text-xs ${isOverride ? 'text-indigo-900' : 'text-gray-700'}`} title={s.subjectname}>{s.subjectname}</span>
                                <span className={`text-[10px] ${isOverride ? 'text-indigo-600' : 'text-gray-400'}`}>
                                  {isOverride ? 'Subject override' : 'Global value'}
                                </span>
                              </div>
                              <div className="flex items-center shrink-0">
                                <input
                                  type="number"
                                  min="1"
                                  max="99"
                                  value={passMarkDrafts[s.subjectcode] ?? (isOverride ? subjVal : (passMark || '40'))}
                                  title={isOverride
                                    ? 'Clear this field to go back to the global pass mark'
                                    : 'Uses the global pass mark. Enter a value to override it for this subject.'}
                                  placeholder={passMark || '40'}
                                  onFocus={() => setPassMarkDraft(s.subjectcode, isOverride ? (subjVal || '') : '')}
                                  onBlur={() => setPassMarkDraft(s.subjectcode, null)}
                                  onChange={(e) => {
                                    const newVal = e.target.value;
                                    if (newVal === '' || (Number(newVal) >= 1 && Number(newVal) <= 99 && !newVal.includes('.'))) {
                                      // Backspacing to empty drops the override; the card shows the
                                      // global value again once the field loses focus.
                                      setPassMarkDraft(s.subjectcode, newVal);
                                      if (newVal === '') {
                                        localStorage.removeItem(subjKey);
                                      } else {
                                        localStorage.setItem(subjKey, newVal);
                                      }
                                      if (isPassMarkSubjectSpecific && passMarkSubjectCode === s.subjectcode) {
                                        setPassMark(newVal || passMark);
                                      }
                                      setSubjects([...subjects]);
                                    }
                                  }}
                                  className={`w-16 px-2 py-1 rounded text-xs font-bold text-center outline-none border transition-colors ${isOverride ? 'border-emerald-300 bg-emerald-100 text-emerald-700' : 'border-transparent bg-gray-200 text-gray-500'}`}
                                />
                                {/* Only a subject that carries its own value has anything to clear,
                                    so the button appears once a value is entered and disappears
                                    again when the subject is back on the global pass mark. */}
                                {isOverride && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      localStorage.removeItem(subjKey);
                                      setPassMarkDraft(s.subjectcode, null);
                                      setSubjects([...subjects]);
                                      toast.info(`${s.subjectname} now uses the global pass mark (${passMark || '40'}).`);
                                    }}
                                    title="Clear this value and use the global pass mark"
                                    aria-label={`Clear pass mark override for ${s.subjectname}`}
                                    className="ml-1 p-1 rounded text-emerald-600 hover:bg-emerald-100 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* DISABLED (hidden for now): Setting 1.5 - Prompt Selection ("Select AI Prompt").
                    Commented out like OCR Setting 2 above; remove this wrapper to bring it back.
                    The saved prompt (globalThresholds.selectedPrompt and any subject override)
                    is still sent unchanged on Save Settings.
                <div className="p-5 rounded-lg border border-gray-100 hover:border-purple-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-purple-50 text-purple-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <MessageSquare className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Select AI Prompt</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Choose the prompt the AI uses when evaluating answers. It is applied to every script processed for this organization.</p>
                        <button
                          onClick={() => setIsPromptExpanded(!isPromptExpanded)}
                          className="mt-3 px-3 py-1.5 text-xs font-semibold bg-purple-50 text-purple-700 hover:bg-purple-100 hover:text-purple-800 border border-purple-200 rounded flex items-center gap-1.5 transition-all w-fit shadow-sm"
                        >
                          {isPromptExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          {isPromptExpanded ? 'Hide' : 'View'} Subject wise change
                        </button>
                      </div>
                    </div>

                    [ Advanced unified control panel ]
                    <div className="flex flex-col gap-2 min-w-[300px]">
                      <div className="rounded-xl border border-purple-100 bg-gradient-to-br from-purple-50/60 to-white overflow-hidden shadow-sm">
                        <div className="flex border-b border-purple-100">
                          <button
                            onClick={() => setIsPromptSubjectSpecific(false)}
                            className={`flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                              !isPromptSubjectSpecific ? 'bg-purple-600 text-white shadow-sm' : 'bg-transparent text-gray-500 hover:bg-purple-50 hover:text-purple-700'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${!isPromptSubjectSpecific ? 'bg-white' : 'bg-gray-300'}`} />
                            Global
                          </button>

                        </div>
                        <div className="p-3">
                          {isPromptSubjectSpecific ? (
                            <div className="flex flex-col gap-2">
                              <div className="relative">
                                <select
                                  value={promptSubjectCode}
                                  onChange={(e) => setPromptSubjectCode(e.target.value)}
                                  disabled={loadingSubjects}
                                  className="w-full px-3 py-2.5 pr-8 text-sm border border-purple-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100 appearance-none hover:border-purple-300 transition-colors font-medium text-gray-700"
                                >
                                  {loadingSubjects ? <option value="">Loading...</option>
                                    : subjects.length > 0 ? subjects.map(s => <option key={s.subjectcode} value={s.subjectcode}>{s.subjectname}</option>)
                                    : <option value="">No subjects found</option>}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-purple-400 pointer-events-none" />
                              </div>
                              <div className="flex flex-row gap-1.5 mt-1">
                                {[
                                  { value: 'generic', label: 'Generic', icon: '✦', color: 'purple' },
                                  { value: 'math',    label: 'Math',    icon: '∑', color: 'blue'   },
                                  { value: 'chemistry', label: 'Chemistry', icon: '⚗', color: 'teal' },
                                ].map(p => (
                                  <button
                                    key={p.value}
                                    type="button"
                                    onClick={() => {
                                      setSelectedPrompt(p.value);
                                      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                      if (org && promptSubjectCode) {
                                        const subjKey = `org_prompt_${org.organizationcode}_${promptSubjectCode}`;
                                        localStorage.setItem(subjKey, p.value);
                                        setSubjects([...subjects]);
                                      }
                                    }}
                                    className={`flex flex-col items-center gap-1 px-2 py-2 rounded-lg border-2 text-center transition-all duration-200 flex-1 ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'border-purple-400 bg-purple-50 shadow-sm'
                                          : p.color === 'blue'   ? 'border-blue-400 bg-blue-50 shadow-sm'
                                          : 'border-teal-400 bg-teal-50 shadow-sm'
                                        : 'border-gray-100 bg-white hover:border-gray-300'
                                    }`}
                                  >
                                    <span className={`text-sm w-6 h-6 flex items-center justify-center rounded-full shrink-0 font-bold ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'bg-purple-100 text-purple-700'
                                          : p.color === 'blue'   ? 'bg-blue-100 text-blue-700'
                                          : 'bg-teal-100 text-teal-700'
                                        : 'bg-gray-100 text-gray-500'
                                    }`}>{p.icon}</span>
                                    <p className={`text-[10px] font-bold leading-tight ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'text-purple-800'
                                          : p.color === 'blue'   ? 'text-blue-800'
                                          : 'text-teal-800'
                                        : 'text-gray-600'
                                    }`}>{p.label}</p>
                                    <span className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-all duration-200 ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'border-purple-500 bg-purple-500'
                                          : p.color === 'blue'   ? 'border-blue-500 bg-blue-500'
                                          : 'border-teal-500 bg-teal-500'
                                        : 'border-gray-300 bg-white'
                                    }`}>
                                      {selectedPrompt === p.value && <span className="w-1.5 h-1.5 rounded-full bg-white block" />}
                                    </span>
                                  </button>
                                ))}
                              </div>
                              <p className="text-[10px] text-gray-400 italic px-0.5">* Applies to this subject only and overrides the global value.</p>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 bg-white rounded-xl border border-purple-100 px-3 py-3">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-medium text-gray-600">Global Prompt</span>
                                <span className="text-[10px] font-semibold text-purple-600">● Applies to all subjects</span>
                              </div>
                              <div className="flex flex-row gap-1.5">
                                {[
                                  { value: 'generic', label: 'Generic', icon: '✦', color: 'purple' },
                                  { value: 'math',    label: 'Math',    icon: '∑', color: 'blue'   },
                                  { value: 'chemistry', label: 'Chemistry', icon: '⚗', color: 'teal' },
                                ].map(p => (
                                  <button
                                    key={p.value}
                                    type="button"
                                    onClick={() => {
                                      setSelectedPrompt(p.value);
                                      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                      if (org) {
                                        const globalKey = `org_prompt_${org.organizationcode}`;
                                        localStorage.setItem(globalKey, p.value);
                                        setSubjects([...subjects]);
                                      }
                                    }}
                                    className={`flex flex-col items-center gap-1 px-2 py-2 rounded-lg border-2 text-center transition-all duration-200 flex-1 ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'border-purple-400 bg-purple-50 shadow-sm'
                                          : p.color === 'blue'   ? 'border-blue-400 bg-blue-50 shadow-sm'
                                          : 'border-teal-400 bg-teal-50 shadow-sm'
                                        : 'border-gray-100 bg-white hover:border-gray-300'
                                    }`}
                                  >
                                    <span className={`text-sm w-6 h-6 flex items-center justify-center rounded-full shrink-0 font-bold ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'bg-purple-100 text-purple-700'
                                          : p.color === 'blue'   ? 'bg-blue-100 text-blue-700'
                                          : 'bg-teal-100 text-teal-700'
                                        : 'bg-gray-100 text-gray-500'
                                    }`}>{p.icon}</span>
                                    <p className={`text-[10px] font-bold leading-tight ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'text-purple-800'
                                          : p.color === 'blue'   ? 'text-blue-800'
                                          : 'text-teal-800'
                                        : 'text-gray-600'
                                    }`}>{p.label}</p>
                                    <span className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-all duration-200 ${
                                      selectedPrompt === p.value
                                        ? p.color === 'purple' ? 'border-purple-500 bg-purple-500'
                                          : p.color === 'blue'   ? 'border-blue-500 bg-blue-500'
                                          : 'border-teal-500 bg-teal-500'
                                        : 'border-gray-300 bg-white'
                                    }`}>
                                      {selectedPrompt === p.value && <span className="w-1.5 h-1.5 rounded-full bg-white block" />}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {isPromptExpanded && (
                    <div className="mt-5 pt-4 border-t border-gray-50">
                      <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 animate-in fade-in slide-in-from-top-2">
                        {(loadingSubjects || subjects.length === 0) && (
                          <p className="col-span-full rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500">
                            {loadingSubjects ? 'Loading subjects...' : 'No active subjects in the selected cycle.'}
                          </p>
                        )}
                        {!loadingSubjects && subjects.map(s => {
                          const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                          if (!org) return null;
                          const subjKey = `org_prompt_${org.organizationcode}_${s.subjectcode}`;
                          const globalKey = `org_prompt_${org.organizationcode}`;
                          const val = localStorage.getItem(subjKey) || localStorage.getItem(globalKey) || 'generic';
                          const isOverride = !!localStorage.getItem(subjKey);
                          const promptMeta: Record<string, { label: string; icon: string; color: string }> = {
                            generic: { label: 'Generic', icon: '✦', color: 'bg-purple-100 text-purple-700' },
                            math:    { label: 'Math',    icon: '∑', color: 'bg-blue-100 text-blue-700' },
                            chemistry: { label: 'Chemistry', icon: '⚗', color: 'bg-teal-100 text-teal-700' },
                          };
                          const meta = promptMeta[val] ?? { label: val, icon: '', color: isOverride ? 'bg-purple-100 text-purple-700' : 'bg-gray-200 text-gray-600' };
                          return (
                            <div key={s.subjectcode} className={`p-3 rounded-lg border text-sm flex justify-between items-center transition-colors ${isOverride ? 'bg-purple-50/50 border-purple-100' : 'bg-gray-50 border-gray-100'}`}>
                              <span className="font-medium text-gray-700 truncate mr-2 text-xs" title={s.subjectname}>{s.subjectname}</span>
                              <div className="relative">
                                <select
                                  value={val}
                                  onChange={(e) => {
                                    const newVal = e.target.value;
                                    localStorage.setItem(subjKey, newVal);
                                    setSubjects(prev => [...prev]); // Force re-render to reflect new override
                                  }}
                                  className={`appearance-none cursor-pointer flex items-center gap-1 pl-2 pr-6 py-1 rounded text-xs font-bold outline-none transition-colors border ${isOverride ? 'border-purple-200' : 'border-transparent'} ${meta.color}`}
                                >
                                  <option value="generic">✦ Generic</option>
                                  <option value="math">∑ Math</option>
                                  <option value="chemistry">⚗ Chemistry</option>
                                </select>
                                <ChevronDown className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none ${isOverride ? 'text-purple-500' : 'text-gray-500'}`} />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
                */}

                {/* Setting 2: Top Q Count */}
                <div className="p-5 rounded-lg border border-gray-100 hover:border-blue-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <ListOrdered className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Top N Questions</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Count only the marks of the <span className="font-medium text-blue-600">N</span> highest-scoring questions for each candidate.</p>
                        <button
                          onClick={() => setIsTopQExpanded(!isTopQExpanded)}
                          className="mt-3 px-3 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800 border border-blue-200 rounded flex items-center gap-1.5 transition-all w-fit shadow-sm"
                        >
                          {isTopQExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          {isTopQExpanded ? 'Hide' : 'View'} Per-Subject Values
                        </button>
                      </div>
                    </div>

                    {/* Advanced unified control panel */}
                    <div className="flex flex-col gap-2 min-w-[300px]">
                      <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50/60 to-white overflow-hidden shadow-sm">
                        <div className="flex border-b border-blue-100">
                          <button
                            onClick={() => {
                              setIsTopQSubjectSpecific(false);
                              const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                              if (org) {
                                const globalKey = `org_top_questions_${org.organizationcode}`;
                                setTopQuestionsCount(localStorage.getItem(globalKey) || TOP_Q_DEFAULT);
                              }
                            }}
                            className={`flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                              !isTopQSubjectSpecific ? 'bg-blue-600 text-white shadow-sm' : 'bg-transparent text-gray-500 hover:bg-blue-50 hover:text-blue-700'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${!isTopQSubjectSpecific ? 'bg-white' : 'bg-gray-300'}`} />
                            Global
                          </button>

                        </div>
                        <div className="p-3">
                          {isTopQSubjectSpecific ? (
                            <div className="flex flex-col gap-2">
                              <div className="relative">
                                <select
                                  value={topQSubjectCode}
                                  onChange={(e) => {
                                    const newSubj = e.target.value;
                                    setTopQSubjectCode(newSubj);
                                    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                    if (org) {
                                      const subjKey = `org_top_questions_${org.organizationcode}_${newSubj}`;
                                      const globalKey = `org_top_questions_${org.organizationcode}`;
                                      const val = localStorage.getItem(subjKey) || localStorage.getItem(globalKey) || '';
                                      setTopQuestionsCount(val);
                                    }
                                  }}
                                  disabled={loadingSubjects}
                                  className="w-full px-3 py-2.5 pr-8 text-sm border border-blue-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 appearance-none hover:border-blue-300 transition-colors font-medium text-gray-700"
                                >
                                  {loadingSubjects ? <option value="">Loading...</option>
                                    : subjects.length > 0 ? subjects.map(s => <option key={s.subjectcode} value={s.subjectcode}>{s.subjectname}</option>)
                                    : <option value="">No subjects found</option>}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400 pointer-events-none" />
                              </div>
                                  <div className="flex items-center justify-between bg-white rounded-lg border border-blue-100 px-3 py-2">
                                <span className="text-xs font-medium text-gray-600">Top N / Total</span>
                                <div className="relative">
                                  <TopQFractionInput
                                    value={topQuestionsCount}
                                    invalid={!!topQError}
                                    lockedTotal={predefinedQuestionTotal || undefined}
                                    title="Top N / Total, e.g. 2/6"
                                    onChange={(val) => {
                                      // Accept every keystroke so the user can see what they typed,
                                      // then validate live and only persist a value that passes.
                                      setTopQuestionsCount(val);
                                      const validationError = validateTopQValue(val);
                                      setTopQError(validationError);
                                      if (validationError) return;
                                      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                      if (org && topQSubjectCode) {
                                        const subjKey = `org_top_questions_${org.organizationcode}_${topQSubjectCode}`;
                                        if (isTopQUnset(val)) localStorage.removeItem(subjKey);
                                        else localStorage.setItem(subjKey, val.trim());
                                        setSubjects([...subjects]);
                                      }
                                    }}
                                  />
                                </div>
                              </div>
                              {topQError && <p className="text-[11px] text-red-500 font-semibold px-0.5 mt-1">{topQError}</p>}
                              <p className="text-[10px] text-gray-400 italic px-0.5">* Applies to this subject only and overrides the global value.</p>
                            </div>
                          ) : (
                              <>
                                <div className="flex items-center justify-between bg-white rounded-lg border border-blue-100 px-3 py-2.5">
                                  <div className="flex flex-col">
                                    <span className="text-xs font-medium text-gray-600">Global Top N / Total</span>
                                    <span className="text-[10px] mt-0.5 font-semibold text-blue-600">● Applies to all subjects</span>
                                  </div>
                                  <div className="relative">
                                    <TopQFractionInput
                                      value={topQuestionsCount}
                                      invalid={!!topQError}
                                      lockedTotal={predefinedQuestionTotal || undefined}
                                      title="Top N / Total, e.g. 2/6"
                                      onChange={(val) => {
                                        // Same contract as the subject-specific field above:
                                        // show every keystroke, persist only a valid entry.
                                        setTopQuestionsCount(val);
                                        const validationError = validateTopQValue(val);
                                        setTopQError(validationError);
                                        if (validationError) return;
                                        const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                        if (org) {
                                          const globalKey = `org_top_questions_${org.organizationcode}`;
                                          if (isTopQUnset(val)) localStorage.removeItem(globalKey);
                                          else localStorage.setItem(globalKey, val.trim());
                                          setSubjects([...subjects]);
                                        }
                                      }}
                                    />
                                  </div>
                                </div>
                                {topQError && <p className="text-[11px] text-red-500 font-semibold px-0.5 mt-1">{topQError}</p>}
                              </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {isTopQExpanded && (
                    <div className="mt-5 pt-4 border-t border-gray-50">
                      <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 animate-in fade-in slide-in-from-top-2">
                        {(loadingSubjects || subjects.length === 0) && (
                          <p className="col-span-full rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500">
                            {loadingSubjects ? 'Loading subjects...' : 'No active subjects in the selected cycle.'}
                          </p>
                        )}
                        {!loadingSubjects && subjects.map(s => {
                          const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                          if (!org) return null;
                          const subjKey = `org_top_questions_${org.organizationcode}_${s.subjectcode}`;
                          const subjVal = localStorage.getItem(subjKey);
                          const isOverride = !!subjVal;
                          const draft = topQSubjectDrafts[s.subjectcode];
                          // An in-flight draft wins so a rejected entry stays on screen.
                          const displayValue = draft !== undefined ? draft : (isOverride ? subjVal : '');
                          const subjError = topQSubjectErrors[s.subjectcode];
                          return (
                            // A subject without its own entry simply follows the global Top N,
                            // so it shows that value plainly; only an override is highlighted.
                            <div key={s.subjectcode} className={`p-3 rounded-lg border text-sm transition-colors ${subjError ? 'bg-red-50/50 border-red-200' : isOverride ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-200' : 'bg-gray-50 border-gray-100'}`}>
                              <div className="flex justify-between items-center">
                                <div className="min-w-0 mr-2">
                                  <span className={`font-medium truncate block text-xs ${isOverride ? 'text-blue-900' : 'text-gray-700'}`} title={s.subjectname}>{s.subjectname}</span>
                                  <span className={`text-[10px] ${isOverride ? 'text-blue-600' : 'text-gray-400'}`}>
                                    {isOverride ? 'Subject override' : 'Global value'}
                                  </span>
                                </div>
                                <div className="flex items-center shrink-0">
                                <TopQFractionInput
                                  value={displayValue}
                                  invalid={!!subjError}
                                  compact
                                  showInherited
                                  lockedTotal={predefinedQuestionTotal || undefined}
                                  title={`Top N / Total (global value: ${isTopQUnset(topQuestionsCount) ? 'All' : topQuestionsCount})`}
                                  inherited={isTopQUnset(topQuestionsCount) ? '' : topQuestionsCount}
                                  onChange={(newVal) => {
                                    setTopQSubjectDrafts(prev => ({ ...prev, [s.subjectcode]: newVal }));
                                    const validationError = validateTopQValue(newVal);
                                    setTopQSubjectErrors(prev => {
                                      const next = { ...prev };
                                      if (validationError) next[s.subjectcode] = validationError;
                                      else delete next[s.subjectcode];
                                      return next;
                                    });
                                    if (validationError) return;
                                    if (isTopQUnset(newVal)) {
                                      localStorage.removeItem(subjKey);
                                    } else {
                                      localStorage.setItem(subjKey, newVal.trim());
                                    }
                                    if (isTopQSubjectSpecific && topQSubjectCode === s.subjectcode) {
                                      setTopQuestionsCount(newVal.trim() || topQuestionsCount);
                                    }
                                    setSubjects([...subjects]);
                                  }}
                                />
                                {/* Only a subject carrying its own entry has anything to clear. */}
                                {isOverride && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      localStorage.removeItem(subjKey);
                                      setTopQSubjectDrafts(prev => {
                                        const next = { ...prev };
                                        delete next[s.subjectcode];
                                        return next;
                                      });
                                      setTopQSubjectErrors(prev => {
                                        const next = { ...prev };
                                        delete next[s.subjectcode];
                                        return next;
                                      });
                                      setSubjects([...subjects]);
                                      toast.info(`${s.subjectname} now uses the global Top N (${isTopQUnset(topQuestionsCount) ? 'All' : topQuestionsCount}).`);
                                    }}
                                    title="Clear this value and use the global Top N"
                                    aria-label={`Clear Top N override for ${s.subjectname}`}
                                    className="ml-1 p-1 rounded text-blue-600 hover:bg-blue-100 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                </div>
                              </div>
                              {subjError && <p className="text-[10px] text-red-500 font-semibold mt-1.5 leading-snug">{subjError}</p>}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Setting 4: Re-evaluation Agent Validation */}
                <div className="p-5 rounded-lg border border-gray-100 hover:border-indigo-100 hover:shadow-md transition-all duration-200 bg-white group">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-start">
                        <Label className="text-sm font-semibold text-gray-900 text-base">Live-evaluation Agent</Label>
                        <p className="text-sm text-gray-500 mt-1 max-w-md">Have an evaluator review AI scores before results are finalized.</p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 min-w-[300px]">
                      <div className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/60 to-white overflow-hidden shadow-sm">
                        <div className="p-3">
                          <div className="flex items-center justify-between bg-white rounded-lg border border-indigo-100 px-3 py-2.5">
                            <div className="flex flex-col">
                              <span className="text-xs font-medium text-gray-600">Global status</span>
                              <span className={`text-[10px] mt-0.5 font-semibold ${isReevalAgentGlobalOn ? 'text-indigo-600' : 'text-red-400'}`}>
                                {isReevalAgentGlobalOn ? '● Active globally' : '○ Inactive globally'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${isReevalAgentGlobalOn ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-500'}`}>
                                {isReevalAgentGlobalOn ? 'ON' : 'OFF'}
                              </span>
                              <Switch checked={isReevalAgentGlobalOn} onCheckedChange={(val) => {
                                setIsReevalAgentGlobalOn(val);
                                const org = organizations.find(o => String(o.organizationid) === selectedOrg);
                                if (org) {
                                  const globalKey = `org_reeval_agent_${org.organizationcode}`;
                                  localStorage.setItem(globalKey, val ? '1' : '0');
                                }
                              }} className="data-[state=checked]:bg-indigo-600" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>

          </div>
        )}
      </div>
      {/* Save Settings floats at the bottom-right of the Settings pane and stays
          put while the cards scroll (the scroll area keeps pb-24 so the last
          card can scroll clear of it). No bar behind it. */}
      <div className="pointer-events-none absolute bottom-5 right-6 z-20">
        <Button
          onClick={handleSaveToDB}
          className="pointer-events-auto h-11 rounded-xl bg-[#2563eb] px-6 shadow-xl shadow-blue-600/30 ring-4 ring-white hover:bg-blue-600"
        >
          <Save className="w-4 h-4 mr-2" />
          Save Settings
        </Button>
      </div>
    </div>
  );
};
