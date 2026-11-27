import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Award,
  FileSpreadsheet,
  FolderOpen,
  Search,
  ChevronDown,
  Upload,
  Send,
  Loader2,
  Trash2,
  Plus,
  Copy,
  CheckCircle2,
  Download,
  Eye,
  X,
  RotateCcw,
  Save,
  Edit2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import axios from 'axios';
import { PageLoader } from "@/components/ui/loader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { API_BASE1, API_BASE } from '../../constants';
import { useCycleInstances } from '../../hooks/useCycleInstances';
import { SETTINGS_CARD_CLASS } from '../../styles';
import type { SubjectRow, MarksSchemaCard, CycleScope, Organization, CycleInstanceOption, QuestionEntry, SubQuestionEntry } from '../../types';
import { loadXlsx } from '../../utils/xlsx';
import { AdminDialogHeader } from '../dialogs/AdminDialogHeader';
import { CycleScopeFields } from '../dialogs/CycleScopeFields';
import { DialogScopeSummary } from '../dialogs/DialogScopeSummary';
import { DialogSelectField } from '../dialogs/DialogSelectField';
import { DialogStep } from '../dialogs/DialogStep';
import { SettingsSectionHeader } from '../settings/SettingsSectionHeader';
import { UploadingOverlay } from '../UploadingOverlay';
import { MarkingSchemePreviewDialog } from './MarkingSchemePreviewDialog';
import { MarksSchemaSection } from './MarksSchemaSection';
import { CUST_CODE } from "@/lib/customer";

export interface SubjectQuestionPanelProps {
  yearCode: string;
  /** Numeric cycletypeid of the header's "Select Cycle" (a cycle TYPE). The
   *  actual cycle is then picked in this page's Cycle Configuration card. */
  selectedCycleTypeId: string;
  yearCycleSelector: React.ReactNode;
  /** The organization (organizationid) and actual cycle (cyclecode) last
   *  picked here or on Config Settings: this page opens on them when its lists
   *  have them (else the first entry), and reports every change back, so both
   *  pages show the same selection. */
  sharedOrgId?: string;
  onSharedOrgChange?: (organizationId: string) => void;
  sharedCycleCode?: string;
  onSharedCycleCodeChange?: (cycleCode: string) => void;
}

export const SubjectQuestionPanel: React.FC<SubjectQuestionPanelProps> = ({ yearCode, selectedCycleTypeId, yearCycleSelector, sharedOrgId, onSharedOrgChange, sharedCycleCode, onSharedCycleCodeChange }) => {
  // ── Subject table state ──
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deletingSubjects, setDeletingSubjects] = useState(false);
  const [statusToggleSubject, setStatusToggleSubject] = useState<{ code: string, name: string, newStatus: number } | null>(null);
  // Marking schemes are uploaded from here now, in a dialog, rather than from a
  // page of their own.
  const [showMarkingSchemeDialog, setShowMarkingSchemeDialog] = useState(false);
  // Scheme opened from the Guideline Path column, for preview and editing.
  const [previewScheme, setPreviewScheme] = useState<MarksSchemaCard | null>(null);
  // Bulk Active / Inactive for the checked rows: 1 activates, 0 deactivates.
  const [bulkStatusTarget, setBulkStatusTarget] = useState<0 | 1 | null>(null);
  const [bulkStatusSaving, setBulkStatusSaving] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  // Subject code whose activation is waiting on the workflow-config lookup.
  const [checkingActivationConfig, setCheckingActivationConfig] = useState<string | null>(null);

  // ── Question Preview state ──
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewSubjectCode, setPreviewSubjectCode] = useState('');
  // Editing the previewed questions. editedQuestions is a working copy, so
  // Cancel falls back to what the API returned.
  const [isEditingPreview, setIsEditingPreview] = useState(false);
  const [editedQuestions, setEditedQuestions] = useState<any[]>([]);
  const [savingPreview, setSavingPreview] = useState(false);

  // ── Import Dialog state ──
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  type ImportTab = 'subject' | 'questions';
  const [importTab, setImportTab] = useState<ImportTab>('subject');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [importRows, setImportRows] = useState<Record<string, any>[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);

  // ── Import Dialog: Year / Cycle (import-subject-data-v2 requires both) ──
  // Picked in the dialog with CycleScopeFields (Year · Select cycle · Cycle
  // configuration), which reports here; it opens on the page's selection.
  const [importScope, setImportScope] = useState<CycleScope | null>(null);
  const importSelectedYearCode = importScope?.yearCode || '';
  const importSelectedCycleCode = importScope?.cycleCode || '';

  // ── Organization state ──
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedCustomer, setSelectedCustomer] = React.useState(CUST_CODE);
  const [selectedOrg, setSelectedOrg] = useState<string>('');
  const [loadingOrgs, setLoadingOrgs] = useState<boolean>(true);
  // Organization chosen on Config Settings (or earlier here); read when the
  // list arrives, not a reason to reload it.
  const sharedOrgIdRef = React.useRef(sharedOrgId);
  sharedOrgIdRef.current = sharedOrgId;
  useEffect(() => {
    if (selectedOrg) onSharedOrgChange?.(selectedOrg);
  }, [selectedOrg, onSharedOrgChange]);

  // -- Role --
  const loggedInRole = typeof window !== 'undefined' ? (sessionStorage.getItem('userRole') || 'superadmin').toLowerCase() : 'superadmin';
  const isAdmin = loggedInRole === 'admin';

  // ── Cycle Configuration ──
  // Same as Config Settings: the header picks the year and cycle TYPE, and the
  // Cycle Configuration card picks the actual cycle of that type. `cycleCode`
  // is that actual cycle, so every call on this page that is scoped to a cycle
  // (get-subject-data, delete-subject, the marking scheme upload) uses it -
  // never the cycle type's code. Empty while the cycle list is still loading.
  const subjectCycleOrgCode = organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationcode || '';
  const {
    cycleInstances,
    cycleInstancesLoading,
    cycleInstancesError,
    selectedCycleInstanceCode,
    setSelectedCycleInstanceCode,
    cycleInstancesReady,
  } = useCycleInstances(API_BASE1, subjectCycleOrgCode, selectedCustomer, yearCode, selectedCycleTypeId, sharedCycleCode);
  useEffect(() => {
    if (selectedCycleInstanceCode) onSharedCycleCodeChange?.(selectedCycleInstanceCode);
  }, [selectedCycleInstanceCode, onSharedCycleCodeChange]);
  const cycleCode = cycleInstancesReady ? (selectedCycleInstanceCode || '') : '';
  const selectedCycleName = cycleInstances.find(c => c.cyclecode === selectedCycleInstanceCode)?.cyclename || '';

  useEffect(() => {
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
            // The shared organization when the list has it, else the first.
            const shared = sharedOrgIdRef.current;
            setSelectedOrg(shared && orgData.some((o: Organization) => String(o.organizationid) === shared)
              ? shared
              : String(orgData[0].organizationid));
          }
        }
      } catch (error) {
        console.error('Error fetching organizations:', error);
        toast.error('Unable to load organizations. Please try again.');
      } finally {
        setLoadingOrgs(false);
      }
    };
    fetchOrganizations();
  }, []);

  // (The Import dialog's year / cycle lists are loaded by CycleScopeFields
  // inside the dialog, so each opening starts from the page's selection.)

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    // CSV only: the accept filter can be bypassed in the file dialog, so the
    // extension is checked here too rather than trusting the picker.
    if (!/\.csv$/i.test(f.name)) {
      toast.error('Only CSV files are allowed. Please use the CSV template.');
      e.target.value = '';
      return;
    }
    setImportFile(f);
    setShowPreview(false);
    setImportHeaders([]);
    setImportRows([]);

    // Auto-preview logic
    try {
      const buf = await f.arrayBuffer();
      const XLSX = await loadXlsx();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheetName = wb.SheetNames[0];
      const wsData: any[] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName]);
      const headers = wsData.length > 0 ? Object.keys(wsData[0]) : [];
      setImportHeaders(headers);
      setImportRows(wsData);
      setShowPreview(true);
    } catch {
      toast.error('Unable to read the file. Make sure it is a valid Excel or CSV file.');
    }

    if (importFileRef.current) importFileRef.current.value = '';
  };

  // ── Expected headers per tab (matches template sheets) ──
  const IMPORT_SCHEMA: Record<string, { sheet: string; headers: string[] }> = {
    subject: { sheet: 'Subject', headers: ['Subject Code', 'Subject Name'] },
    questions: { sheet: 'Subject_Question', headers: ['Subject Code', 'Question Label', 'Question JSON', 'Max Score'] },

  };

  const IMPORT_IS_TYPE: Record<string, number> = { subject: 0, questions: 1 };

  const validateImportHeaders = async (file: File): Promise<boolean> => {
    try {
      const schema = IMPORT_SCHEMA[importTab];
      if (!schema) return true;

      const buf = await file.arrayBuffer();
      const XLSX = await loadXlsx();
      const wb = XLSX.read(buf, { type: 'array' });

      // For CSV files use first sheet; for xlsx check named sheet
      const isCsv = file.name.toLowerCase().endsWith('.csv');
      const sheetName = isCsv ? wb.SheetNames[0] : (wb.SheetNames.includes(schema.sheet) ? schema.sheet : null);
      if (!sheetName) {
        toast.error(`Sheet "${schema.sheet}" not found. Please use the correct template.`);
        return false;
      }

      const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1 });
      const fileHeaders: string[] = (rows[0] || []).map((h: any) => String(h).trim());

      const missing = schema.headers.filter(h => !fileHeaders.includes(h));
      const extra = fileHeaders.filter(h => !schema.headers.includes(h));

      if (missing.length > 0) {
        toast.error(`The "${schema.sheet}" sheet is missing these columns: ${missing.join(', ')}.`);
        return false;
      }
      if (extra.length > 0) {
        toast.error(`The "${schema.sheet}" sheet has unexpected columns: ${extra.join(', ')}. Please use the downloaded template.`);
        return false;
      }

      return true;
    } catch {
      toast.error('Unable to read the column headers. Make sure the file is a valid CSV template.');
      return false;
    }
  };

  const handleImportSubmit = async () => {
    // ── Year / Cycle are required by import-subject-data-v2 ──
    if (!importSelectedYearCode || !importSelectedCycleCode) {
      toast.error('Select a year and cycle before importing.');
      return;
    }

    // ── Header validation before upload ──
    const isValid = await validateImportHeaders(importFile);
    if (!isValid) return;

    // Validations for questions import
    if (importTab === 'questions') {
      // 1. Subject Code must exist
      const fileSubjectCodes = Array.from(new Set(importRows.map(row => String(row['Subject Code'] || '').trim().toLowerCase()).filter(Boolean)));
      const existingCodes = subjects.map(s => String(s.subjectcode || '').trim().toLowerCase());
      const missing = fileSubjectCodes.filter(code => !existingCodes.includes(code));
      if (missing.length > 0) {
        toast.error(`These subject codes were not found: ${missing.join(', ')}. Add the subjects first.`);
        return;
      }

      // 2. Max Score must be 1-99
      const invalidScores = importRows
        .map((row, i) => ({ row: i + 2, score: Number(row['Max Score']) }))
        .filter(({ score }) => !Number.isFinite(score) || score < 1 || score > 99);
      if (invalidScores.length > 0) {
        toast.error(`Max Score must be between 1 and 99. Check rows: ${invalidScores.map(r => r.row).join(', ')}.`);
        return;
      }

      // 3. Duplicate Subject Code + Question Label
      const seen = new Map<string, number>();
      const duplicates: string[] = [];
      importRows.forEach((row, i) => {
        const key = `${String(row['Subject Code'] || '').trim().toLowerCase()}::${String(row['Question Label'] || '').trim().toLowerCase()}`;
        if (seen.has(key)) {
          duplicates.push(`Row ${i + 2}: subject "${row['Subject Code']}", question label "${row['Question Label']}"`);
        } else { seen.set(key, i); }
      });
      if (duplicates.length > 0) {
        toast.error(`Duplicate subject code and question label pairs: ${duplicates.slice(0, 3).join('; ')}${duplicates.length > 3 ? ` and ${duplicates.length - 3} more` : ''}`);
        return;
      }

      // 4. Question JSON must be valid JSON
      const invalidJson: number[] = [];
      importRows.forEach((row, i) => {
        const jsonStr = String(row['Question JSON'] || '').trim();
        if (!jsonStr) { invalidJson.push(i + 2); return; }
        try { JSON.parse(jsonStr); } catch { invalidJson.push(i + 2); }
      });
      if (invalidJson.length > 0) {
        toast.error(`Invalid JSON in the "Question JSON" column at rows: ${invalidJson.slice(0, 5).join(', ')}${invalidJson.length > 5 ? ` and ${invalidJson.length - 5} more` : ''}. Fix these rows and upload the file again.`);
        return;
      }
    }

    // Validations for subject import
    if (importTab === 'subject') {
      const existingSubjectCodes = subjects.map(s => String(s.subjectcode || '').trim().toLowerCase());
      const existingSubjectNames = subjects.map(s => String(s.subjectname || '').trim().toLowerCase());

      // 1. Duplicate Subject Code within file (case-insensitive)
      const seenCodes = new Map<string, number>();
      const dupCodes: string[] = [];
      importRows.forEach((row, i) => {
        const code = String(row['Subject Code'] || '').trim().toLowerCase();
        if (!code) return;
        if (seenCodes.has(code)) {
          dupCodes.push(`Row ${i + 2}: "${row['Subject Code']}" (duplicate of row ${seenCodes.get(code)! + 2})`);
        } else { seenCodes.set(code, i); }
      });
      if (dupCodes.length > 0) {
        toast.error(`Duplicate subject codes in the file: ${dupCodes.slice(0, 3).join('; ')}${dupCodes.length > 3 ? ` and ${dupCodes.length - 3} more` : ''}`);
        return;
      }

      // 2. Duplicate Subject Name within file (case-insensitive)
      const seenNames = new Map<string, number>();
      const dupNames: string[] = [];
      importRows.forEach((row, i) => {
        const name = String(row['Subject Name'] || '').trim().toLowerCase();
        if (!name) return;
        if (seenNames.has(name)) {
          dupNames.push(`Row ${i + 2}: "${row['Subject Name']}" (duplicate of row ${seenNames.get(name)! + 2})`);
        } else { seenNames.set(name, i); }
      });
      if (dupNames.length > 0) {
        toast.error(`Duplicate subject names in the file: ${dupNames.slice(0, 3).join('; ')}${dupNames.length > 3 ? ` and ${dupNames.length - 3} more` : ''}`);
        return;
      }

      // 3. Subject Code already exists in system (case-insensitive)
      const alreadyExistCodes = importRows
        .filter(row => existingSubjectCodes.includes(String(row['Subject Code'] || '').trim().toLowerCase()))
        .map(row => String(row['Subject Code'] || ''));
      if (alreadyExistCodes.length > 0) {
        toast.error(`These subject codes already exist: ${[...new Set(alreadyExistCodes)].join(', ')}. Use a different code.`);
        return;
      }

      // 4. Subject Name already exists in system (case-insensitive)
      const alreadyExistNames = importRows
        .filter(row => existingSubjectNames.includes(String(row['Subject Name'] || '').trim().toLowerCase()))
        .map(row => String(row['Subject Name'] || ''));
      if (alreadyExistNames.length > 0) {
        toast.error(`These subject names already exist: ${[...new Set(alreadyExistNames)].join(', ')}. Use a different name.`);
        return;
      }
    }

    setImporting(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';

      let res: any;

      if (importTab === 'subject') {
        // Subject import no longer uploads the file itself - the sheet is
        // parsed client-side (already done, into importRows, for the
        // validations above) and sent as JSON instead of multipart. The
        // uploaded Excel's only job now is to get its text extracted into
        // this payload; it's not sent to the backend at all.
        const subjectsJson = importRows.map(row => ({
          subjectCode: String(row['Subject Code'] ?? '').trim(),
          subjectName: String(row['Subject Name'] ?? '').trim(),
        }));

        res = await axios.post(
          `${API_BASE1}/import-subject-data-v2`,
          {
            isType: IMPORT_IS_TYPE.subject,
            orgCode: orgCodeToSend,
            yearCode: importSelectedYearCode,
            cycleCode: importSelectedCycleCode,
            json: { subjects: subjectsJson },
          },
          { headers: { Accept: '*/*', 'Content-Type': 'application/json' } }
        );
      } else {
        // Questions import is unchanged - still a multipart file upload.
        const buf = await importFile.arrayBuffer();
        const XLSX = await loadXlsx();
        const wb = XLSX.read(buf, { type: 'array' });

        // Sanitize all strings in all sheets
        wb.SheetNames.forEach(sheetName => {
          const ws = wb.Sheets[sheetName];
          if (!ws) return;
          Object.keys(ws).forEach(cell => {
            if (cell.startsWith('!')) return;
            const c = ws[cell];
            if (c && c.t === 's' && typeof c.v === 'string') {
              c.v = c.v.replace(/\x00/g, '');
              if (c.w) c.w = c.w.replace(/\x00/g, '');
            }
          });
        });

        let sanitizedFile: File;
        const isCsv = importFile.name.toLowerCase().endsWith('.csv');

        if (isCsv) {
          // Use XLSX to write CSV to ensure proper quoting/escaping
          const csvString = XLSX.write(wb, { bookType: 'csv', type: 'string' });
          sanitizedFile = new File([csvString], importFile.name, { type: 'text/csv' });
        } else {
          const sanitizedBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
          sanitizedFile = new File([sanitizedBuf], importFile.name, { type: importFile.type });
        }

        const formData = new FormData();
        formData.append('File', sanitizedFile);
        formData.append('IsType', String(IMPORT_IS_TYPE[importTab] ?? 0));
        formData.append('OrgCode', orgCodeToSend);
        // -v2 use case is otherwise identical; it only adds these two.
        formData.append('YearCode', importSelectedYearCode);
        formData.append('CycleCode', importSelectedCycleCode);

        res = await axios.post(
          `${API_BASE1}/import-subject-data-v2`,
          formData,
          { headers: { 'Content-Type': 'multipart/form-data' } }
        );
      }

      const status = res?.data?.status;
      const message = res?.data?.message || '';
      if (status === 'S001') {
        toast.success('Subjects imported');
        fetchSubjects();
        resetImportDialog(); setImportDialogOpen(false);
      } else if (status === 'S002') {
        toast.info('Existing subjects updated');
        fetchSubjects();
        resetImportDialog(); setImportDialogOpen(false);
      } else if (status && String(status).startsWith('F')) {
        toast.error(`Import failed: ${message || 'Please check the file and try again.'}`);
      } else {
        toast.success('Import complete');
        fetchSubjects();
        resetImportDialog(); setImportDialogOpen(false);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Import failed. Please try again.';
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  };

  const resetImportDialog = () => {
    setImportFile(null);
    setImportHeaders([]);
    setImportRows([]);
    setShowPreview(false);
    setImporting(false);
    // Re-reported by the dialog's CycleScopeFields as soon as it opens.
    setImportScope(null);
    if (importFileRef.current) importFileRef.current.value = '';
  };
  const [jsonDialogOpen, setJsonDialogOpen] = useState(false);
  const makeId = () => Date.now() + Math.random();
  const getInitialQuestions = (): QuestionEntry[] => [
    { id: makeId(), text: '', marks: 0, rubrics: [{ text: '', score: 0 }], subQuestions: [] }
  ];
  const [questions, setQuestions] = useState<QuestionEntry[]>(getInitialQuestions());
  const [copied, setCopied] = useState(false);
  const [questionFormat, setQuestionFormat] = useState<'main-rubric' | 'main-sub-rubric' | 'sub-only'>('main-rubric');

  // fetchSubjects uses the yearCode/cycleCode received from the parent header
  // dropdowns so the user can switch year/cycle without re-opening any dialog.
  const fetchSubjects = React.useCallback(async () => {
    setLoadingSubjects(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';

      if (!yearCode || !cycleCode) {
        setSubjects([]);
        toast.error('Select a year and cycle to load subjects.');
        return;
      }
      const userCode = (sessionStorage.getItem('userCode') || sessionStorage.getItem('username') || '').replace(/\x00/g, '');

      const res = await axios.get(`${API_BASE1}/get-subject-data`, {
        params: {
          orgCode: orgCodeToSend,
          custCode: CUST_CODE,
          yearCode,
          cycleCode,
          userCode,
        },
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'Expires': '0',
        }
      });
      const data = res?.data;
      let rawRows: any[] = [];
      if (Array.isArray(data)) rawRows = data;
      else if (Array.isArray(data?.data)) rawRows = data.data;
      else if (Array.isArray(data?.subjects)) rawRows = data.subjects;
      const rows: SubjectRow[] = rawRows.map((item: any) => ({
        subjectid: Number(item.subjectid ?? item.subjectId ?? 0),
        subjectcode: String(item.subjectcode ?? item.subjectCode ?? ''),
        subjectname: String(item.subjectname ?? item.subjectName ?? ''),
        kbpath: item.kbpath ?? null,
        guidelinepath: item.guidelinepath ?? null,
        workspacecount: Number(item.workspacecount ?? item.workspaceCount ?? 0),
        status: Number(item.status ?? 1),
        isReady: item.isReady,
      }));
      setSubjects(rows);
    } catch (e) {
      console.error('Failed to fetch subjects', e);
      toast.error('Unable to load subjects. Please try again.');
    } finally {
      setLoadingSubjects(false);
    }
  }, [selectedOrg, organizations, yearCode, cycleCode]);

  // ── Fetch subjects when selected organization changes ──
  // Waits for the Cycle Configuration list, so subjects load once for the
  // cycle actually selected rather than for a half-switched year/cycle.
  useEffect(() => {
    if (selectedOrg && organizations.length > 0 && cycleInstancesReady) {
      fetchSubjects();
    }
  }, [fetchSubjects, selectedOrg, organizations, cycleInstancesReady]);

  // ── Filtered rows ──
  const filtered = subjects.filter(s =>
    s.subjectname?.toLowerCase().includes(search.toLowerCase()) ||
    s.subjectcode?.toLowerCase().includes(search.toLowerCase())
  );

  const selectableFiltered = filtered.filter(s => Number(s.workspacecount ?? 0) === 0);
  const selectedSubjectRows = filtered.filter(
    s => selectedRows.has(s.subjectid) && Number(s.workspacecount ?? 0) === 0
  );
  const selectedDeletableCount = selectedSubjectRows.length;
  // Bulk status only offers the direction that would actually change something:
  // already-active rows cannot be activated again, and vice versa.
  const selectedInactiveRows = selectedSubjectRows.filter(s => Number(s.status ?? 0) !== 1);
  const selectedActiveRows = selectedSubjectRows.filter(s => Number(s.status ?? 0) === 1);

  // ── Row selection ──
  const toggleRow = (id: number) => {
    const row = subjects.find(s => s.subjectid === id);
    if (!row || Number(row.workspacecount ?? 0) > 0) return;
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAll = () => {
    const selectableIds = selectableFiltered.map(s => s.subjectid);
    if (selectableIds.length === 0) {
      setSelectedRows(new Set());
      return;
    }
    const allSelectableSelected = selectableIds.every(id => selectedRows.has(id));
    if (allSelectableSelected) {
      setSelectedRows(prev => {
        const next = new Set(prev);
        selectableIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedRows(prev => {
        const next = new Set(prev);
        selectableIds.forEach(id => next.add(id));
        return next;
      });
    }
  };

  useEffect(() => {
    setSelectedRows(prev => {
      const next = new Set<number>();
      prev.forEach(id => {
        const row = subjects.find(s => s.subjectid === id);
        if (row && Number(row.workspacecount ?? 0) === 0) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [subjects]);

  // ── Download Template ──
  const downloadSubjectTemplate = () => {
    const csvContent = 'Subject Code,Subject Name\nS1,Broadcast Journalism';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Subject_Template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Subject template downloaded');
  };


  // ── JSON Creator helpers ──
  const resetJsonDialog = () => setQuestions(getInitialQuestions());

  const removeQuestion = (id: number) => setQuestions(prev => prev.filter(q => q.id !== id));
  const updateQuestion = (id: number, patch: Partial<QuestionEntry>) =>
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, ...patch } : q));

  const addMainRubric = (id: number) =>
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, rubrics: [...q.rubrics, { text: '', score: 0 }] } : q));
  const removeMainRubric = (id: number, ri: number) =>
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, rubrics: q.rubrics.filter((_, i) => i !== ri) } : q));
  const updateMainRubric = (id: number, ri: number, patch: { text?: string; score?: number }) =>
    setQuestions(prev => prev.map(q => q.id === id ? {
      ...q, rubrics: q.rubrics.map((r, i) => i === ri ? { ...r, ...patch } : r)
    } : q));

  const addSubQuestion = (qId: number) =>
    setQuestions(prev => prev.map(q => q.id === qId ? {
      ...q, subQuestions: [...q.subQuestions, { id: makeId(), text: '', marks: 0, rubrics: [{ text: '', score: 0 }] }]
    } : q));
  const removeSubQuestion = (qId: number, sqId: number) =>
    setQuestions(prev => prev.map(q => q.id === qId ? {
      ...q, subQuestions: q.subQuestions.filter(sq => sq.id !== sqId)
    } : q));
  const updateSubQuestion = (qId: number, sqId: number, patch: Partial<SubQuestionEntry>) =>
    setQuestions(prev => prev.map(q => q.id === qId ? {
      ...q, subQuestions: q.subQuestions.map(sq => sq.id === sqId ? { ...sq, ...patch } : sq)
    } : q));

  const addRubric = (qId: number, sqId: number) =>
    setQuestions(prev => prev.map(q => q.id === qId ? {
      ...q, subQuestions: q.subQuestions.map(sq => sq.id === sqId ? { ...sq, rubrics: [...sq.rubrics, { text: '', score: 0 }] } : sq)
    } : q));
  const removeRubric = (qId: number, sqId: number, ri: number) =>
    setQuestions(prev => prev.map(q => q.id === qId ? {
      ...q, subQuestions: q.subQuestions.map(sq => sq.id === sqId ? { ...sq, rubrics: sq.rubrics.filter((_, i) => i !== ri) } : sq)
    } : q));
  const updateRubric = (qId: number, sqId: number, ri: number, patch: { text?: string; score?: number }) =>
    setQuestions(prev => prev.map(q => q.id === qId ? {
      ...q, subQuestions: q.subQuestions.map(sq => sq.id === sqId ? {
        ...sq, rubrics: sq.rubrics.map((r, i) => i === ri ? { ...r, ...patch } : r)
      } : sq)
    } : q));

  const totalMarks = questions.reduce((sum, q) => {
    if (questionFormat === 'main-rubric') {
      return sum + (Number(q.marks) || 0);
    }
    if (q.subQuestions.length > 0) {
      return sum + q.subQuestions.reduce((s, sq) => s + (Number(sq.marks) || 0), 0);
    }
    return sum + (Number(q.marks) || 0);
  }, 0);

  const generatedJson = JSON.stringify(
    questionFormat === 'sub-only'
      ? questions.flatMap(q =>
        q.subQuestions.length > 0
          ? q.subQuestions.map(sq => ({
            text: sq.text,
            marks: Number(sq.marks),
            rubric: sq.rubrics.filter(r => r.text.trim()).map(r => ({ text: r.text, score: Number(r.score) }))
          }))
          : [{
            text: q.text,
            marks: Number(q.marks),
            rubric: q.rubrics.filter(r => r.text.trim()).map(r => ({ text: r.text, score: Number(r.score) }))
          }]
      )
      : questionFormat === 'main-sub-rubric'
        ? questions.flatMap(q => [
          { text: q.text },
          ...q.subQuestions.map(sq => ({
            text: sq.text,
            marks: Number(sq.marks),
            rubric: sq.rubrics.filter(r => r.text.trim()).map(r => ({ text: r.text, score: Number(r.score) }))
          }))
        ])
        : questions.map(q => ({
          text: q.text,
          marks: Number(q.marks),
          rubric: q.rubrics.filter(r => r.text.trim()).map(r => ({ text: r.text, score: Number(r.score) }))
        })),
    null, 4
  );

  const handleCopy = () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(generatedJson).then(() => {
          setCopied(true);
          toast.success('JSON copied');
          setTimeout(() => setCopied(false), 2000);
        }).catch(() => fallbackCopy());
      } else {
        fallbackCopy();
      }
    } catch {
      fallbackCopy();
    }
  };

  const fallbackCopy = () => {
    const ta = document.createElement('textarea');
    ta.value = generatedJson;
    // Position off-screen but still part of the DOM to allow focus/selection
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      const successful = document.execCommand('copy');
      if (successful) {
        setCopied(true);
        toast.success('JSON copied');
        setTimeout(() => setCopied(false), 2000);
      } else {
        throw new Error('execCommand failed');
      }
    } catch (err) {
      console.error('Fallback copy failed', err);
      toast.error('Unable to copy. Please copy the JSON from the output box manually.');
    }
    document.body.removeChild(ta);
  };

  /** The questions as the preview shows them, whichever shape the API used. */
  const readPreviewQuestions = (data: any): any[] =>
    Array.isArray(data) ? data : (Array.isArray(data?.ref1Data) ? data.ref1Data : []);

  /** Replaces one field deep in the working copy, leaving everything else as-is. */
  const updateEditedQuestion = (qi: number, mutate: (question: any) => void) => {
    setEditedQuestions(prev => {
      const next = prev.map((q, i) => (i === qi ? JSON.parse(JSON.stringify(q)) : q));
      mutate(next[qi]);
      return next;
    });
  };

  /**
   * A question's total marks are whatever its parts add up to, never typed in:
   * a part split into a. / b. sub-questions counts as the sum of those, and any
   * other part counts as its own marks, so nothing is counted twice.
   */
  const sumQuestionMarks = (question: any): number => {
    const list = question?.questionText ?? question?.questiontext;
    if (!Array.isArray(list)) return 0;
    return list.reduce((total: number, part: any) => {
      const subs = Array.isArray(part?.subQuestions) ? part.subQuestions : [];
      if (subs.length > 0) {
        return total + subs.reduce((sum: number, sq: any) => sum + (Number(sq?.marks) || 0), 0);
      }
      return total + (Number(part?.marks) || 0);
    }, 0);
  };

  /** A blank sub-question, shaped like the ones the API returns. */
  const makeBlankSubQuestion = () => ({ text: '', marks: 0, rubric: [] as any[] });

  /** Appends a main question, labelled after the highest number already used. */
  const addEditedQuestion = () => {
    setEditedQuestions(prev => {
      const highest = prev.reduce((max, q) => {
        const n = parseInt(String(q.questionLabel ?? q.questionlabel ?? ''), 10);
        return Number.isFinite(n) ? Math.max(max, n) : max;
      }, 0);
      return [...prev, {
        questionLabel: String(highest + 1),
        marks: 0,
        questionText: [makeBlankSubQuestion()],
      }];
    });
  };

  /** a., b., c. ... for the sub-questions under a main question. */
  const subQuestionLabel = (index: number) => String.fromCharCode(97 + (index % 26));

  /**
   * Appends a sub-question under one main question, so Q1's stem can carry
   * a. / b. parts of its own.
   */
  const addEditedNestedSubQuestion = (qi: number, pi: number) => {
    updateEditedQuestion(qi, (question) => {
      const list = question.questionText ?? question.questiontext;
      if (!Array.isArray(list) || !list[pi]) return;
      list[pi].subQuestions = [...(list[pi].subQuestions ?? []), makeBlankSubQuestion()];
    });
  };

  /** Appends a main question part, whichever key holds them. */
  const addEditedSubQuestion = (qi: number) => {
    updateEditedQuestion(qi, (question) => {
      if (Array.isArray(question.questiontext) && !Array.isArray(question.questionText)) {
        question.questiontext.push(makeBlankSubQuestion());
      } else {
        question.questionText = [...(question.questionText ?? []), makeBlankSubQuestion()];
      }
    });
  };

  const handleSaveQuestions = async () => {
    setSavingPreview(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgcode = org ? org.organizationcode : (sessionStorage.getItem('orgCode') || 'ICME01');

      // Same contract the import flow posts, but the rubric is carried through
      // rather than stripped - it is on screen and editable here.
      const payload = {
        custcode: selectedCustomer || CUST_CODE,
        orgcode,
        subjectCode: previewSubjectCode,
        questions: editedQuestions.map((q: any) => ({
          questionLabel: String(q.questionLabel ?? q.questionlabel ?? ''),
          questionText: Array.isArray(q.questionText) ? q.questionText
            : Array.isArray(q.questiontext) ? q.questiontext : [],
          // Sent as the sum of the parts, matching the read-only total on screen.
          marks: sumQuestionMarks(q),
        })),
      };
      await axios.post(`${API_BASE1}/save-questions`, payload, {
        headers: { 'Content-Type': 'application/json', 'accept': '*/*' }
      });

      // Reopening should show what was just saved.
      setPreviewData(Array.isArray(previewData) ? editedQuestions : { ...(previewData as any), ref1Data: editedQuestions });
      setIsEditingPreview(false);
      toast.success('Questions saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Unable to save questions. Please try again.');
    } finally {
      setSavingPreview(false);
    }
  };

  const handleOpenQuestionPreview = async (subjectCode: string) => {
    setPreviewSubjectCode(subjectCode);
    setPreviewDialogOpen(true);
    setPreviewLoading(true);
    setPreviewData(null);
    setIsEditingPreview(false);
    setEditedQuestions([]);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';

      const res = await axios.get(`${API_BASE1}/question-data`, {
        params: {
          OrgCode: orgCodeToSend,
          CustCode: CUST_CODE,
          SubjectCode: subjectCode
        },
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'Expires': '0',
        }
      });
      setPreviewData(res.data);
    } catch (e) {
      console.error('Failed to fetch question data', e);
      toast.error('Unable to load the question preview. Please try again.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmDeleteSubject = async () => {
    if (selectedRows.size === 0) return;

    // Check if user is superadmin before allowing deletion
    const userRole = sessionStorage.getItem('userRole') || '';
    const isSuperAdmin = userRole.toLowerCase() === 'superadmin';
    if (!isSuperAdmin) {
      toast.error('Only a Super Admin can delete subjects.');
      setShowDeleteDialog(false);
      return;
    }

    const selectedSubjects = subjects.filter(s => selectedRows.has(s.subjectid));
    const blocked = selectedSubjects.filter(s => (s.workspacecount ?? 0) > 0);
    const deletable = selectedSubjects.filter(s => (s.workspacecount ?? 0) === 0);

    if (blocked.length > 0) {
      toast.error('Deselect subjects that have active workspaces before deleting.');
      setShowDeleteDialog(false);
      return;
    }

    if (deletable.length === 0) {
      toast.error('None of the selected subjects can be deleted.');
      setShowDeleteDialog(false);
      return;
    }

    setDeletingSubjects(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';

      const failed: { subjectCode: string; message: string }[] = [];
      for (const sub of deletable) {
        const payload = {
          subjectCode: sub.subjectcode,
          orgCode: orgCodeToSend,
          yearCode,
          cycleCode,
        };
        const res = await axios.post(`${API_BASE1}/delete-subject`, payload);
        if (res?.data?.status !== 'S001') {
          failed.push({ subjectCode: sub.subjectcode, message: res?.data?.message || 'Unknown error' });
          console.warn(`Failed to delete subject ${sub.subjectcode}: ${res?.data?.message}`);
        }
      }

      const succeededCount = deletable.length - failed.length;
      if (succeededCount > 0) {
        toast.success(
          failed.length > 0
            ? `${succeededCount} subject${succeededCount === 1 ? '' : 's'} deleted, ${failed.length} failed`
            : `${succeededCount} subject${succeededCount === 1 ? '' : 's'} deleted`
        );
      }
      if (failed.length > 0) {
        toast.error(
          failed.length === 1
            ? `Unable to delete ${failed[0].subjectCode}: ${failed[0].message}`
            : `Unable to delete ${failed.length} subjects: ${failed.map(f => f.subjectCode).join(', ')}`
        );
      }
      setSelectedRows(new Set());
      await fetchSubjects();
    } catch (e) {
      console.error('Failed to delete subjects', e);
      toast.error('Unable to delete subjects. Please try again.');
    } finally {
      setDeletingSubjects(false);
      setShowDeleteDialog(false);
    }
  };

  /**
   * Reads the org's saved workflow configuration to find out whether the
   * Evaluation stage is part of the pipeline.
   *
   * Activation only needs an MD/guideline file when Evaluation runs, so this is
   * checked on every activation rather than cached - a change made in Config
   * Settings then takes effect without a reload.
   *
   * Only an explicit `false` relaxes the requirement: an unreachable or
   * unreadable config keeps the stricter existing behaviour rather than letting
   * subjects go active on the back of a failed request.
   */
  const isEvaluationStageEnabled = async (): Promise<boolean> => {
    const org = organizations.find(o => String(o.organizationid) === selectedOrg);
    const orgCodeToSend = org ? org.organizationcode : '';
    try {
      const res = await axios.get(`${API_BASE1}/get-config-info`, {
        params: { OrgCode: orgCodeToSend, CustCode: selectedCustomer, AppCode: 'AImarking' },
      });
      const data = res.data;
      // The endpoint answers as an array of records, but tolerate a bare object.
      const config = Array.isArray(data) ? data[0]?.configSetting : (data?.configSetting ?? data);
      return config?.workflowStages?.evaluation !== false;
    } catch (e) {
      console.error('Failed to read workflow configuration', e);
      return true;
    }
  };

  const handleToggleStatus = async () => {
    if (!statusToggleSubject) return;
    setTogglingStatus(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';

      const payload = {
        subjectCode: statusToggleSubject.code,
        isActive: statusToggleSubject.newStatus,
        orgCode: orgCodeToSend
      };
      await axios.post(`${API_BASE1}/update-subject-data`, payload);
      toast.success('Subject status updated');
      await fetchSubjects();
    } catch (e) {
      console.error('Failed to update status', e);
      toast.error('Unable to update the subject status. Please try again.');
    } finally {
      setTogglingStatus(false);
      setStatusToggleSubject(null);
    }
  };

  /**
   * Applies Active / Inactive to every checked row.
   *
   * update-subject-data takes one subject per call, so the rows are posted in
   * turn and the outcome reported together. The same rules the single-row toggle
   * enforces apply here: a subject with workspaces can never be deactivated (it
   * cannot be checked at all), and activation needs a guideline file whenever
   * Evaluation is part of the workflow.
   */
  const handleBulkStatusUpdate = async () => {
    const target = bulkStatusTarget;
    if (target === null) return;
    const rows = target === 1 ? selectedInactiveRows : selectedActiveRows;
    if (rows.length === 0) {
      setBulkStatusTarget(null);
      return;
    }

    setBulkStatusSaving(true);
    try {
      let eligible = rows;
      let notReady: typeof rows = [];
      if (target === 1) {
        const evaluationEnabled = await isEvaluationStageEnabled();
        if (evaluationEnabled) {
          notReady = rows.filter(s => !(s.guidelinepath ?? '').toString().trim());
          eligible = rows.filter(s => (s.guidelinepath ?? '').toString().trim());
        }
      }

      if (eligible.length === 0) {
        toast.error(`None of the selected subjects can be activated${notReady.length ? '. Upload a marking scheme first.' : '.'}`);
        return;
      }

      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';
      const failed: string[] = [];

      for (const subject of eligible) {
        try {
          await axios.post(`${API_BASE1}/update-subject-data`, {
            subjectCode: subject.subjectcode,
            isActive: target,
            orgCode: orgCodeToSend,
          });
        } catch (e) {
          console.error(`Failed to update status for ${subject.subjectcode}`, e);
          failed.push(subject.subjectcode);
        }
      }

      const succeeded = eligible.length - failed.length;
      const label = target === 1 ? 'active' : 'inactive';
      if (succeeded > 0) {
        toast.success(`${succeeded} subject${succeeded === 1 ? '' : 's'} marked ${label}`);
      }
      if (failed.length > 0) {
        toast.error(`Unable to update ${failed.length} subject${failed.length === 1 ? '' : 's'}: ${failed.join(', ')}`);
      }
      if (notReady.length > 0) {
        toast.error(`Skipped ${notReady.length} subject${notReady.length === 1 ? '' : 's'} without a marking scheme: ${notReady.map(s => s.subjectcode).join(', ')}`);
      }

      setSelectedRows(new Set());
      await fetchSubjects();
    } catch (e) {
      console.error('Bulk status update failed', e);
      toast.error('Unable to update subject status. Please try again.');
    } finally {
      setBulkStatusSaving(false);
      setBulkStatusTarget(null);
    }
  };

  return (
    // Scrolls as a whole only on short screens; otherwise the Subjects card
    // fills the remaining height and its table scrolls inside it.
    <div className="flex flex-col h-full gap-5 overflow-y-auto pb-1">
      {loadingOrgs && <PageLoader />}
      {/* ── Full-page loader overlay ── */}
      {(importing || deletingSubjects) && (
        <UploadingOverlay text={deletingSubjects ? 'Deleting subjects...' : 'Uploading file...'} />
      )}
      {/* ── ROW 1: Three action buttons ── */}
      {/* ─── Header: Customer / Organization / Year / Cycle, laid out like
          Config Settings. No in-page title: the top bar already shows
          "Subject & Question". ─── */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          {/* Dropdowns — hidden for admin */}
          {!isAdmin && (
            <>
              <div className="w-52">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Select Customer</label>
                <div className="relative group">
                  <select
                    value={selectedCustomer}
                    onChange={(e) => setSelectedCustomer(e.target.value)}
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
                    onChange={(e) => setSelectedOrg(e.target.value)}
                    disabled={loadingOrgs}
                    className="w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium disabled:opacity-60"
                  >
                    {loadingOrgs ? (
                      <option value="">Loading...</option>
                    ) : organizations.length > 0 ? (
                      organizations.map(org => (
                        <option key={org.organizationid} value={org.organizationid}>
                          {org.organizationname}
                        </option>
                      ))
                    ) : (
                      <option value="">No organizations found</option>
                    )}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none group-hover:text-blue-500 transition-colors" />
                </div>
              </div>
            </>
          )}
          {yearCycleSelector}
          {/* Cycle Configuration, right after Select Cycle: the actual cycle of
              the selected cycle type (same useCycleInstances data and default
              as Config Settings' card, shown as a dropdown to keep the subject
              table high on the page). */}
          <div className="w-52">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Cycle Configuration</label>
            <div className="relative group">
              <select
                value={selectedCycleInstanceCode ?? ''}
                onChange={(e) => setSelectedCycleInstanceCode(e.target.value || null)}
                disabled={cycleInstancesLoading || cycleInstances.length === 0}
                aria-label="Cycle Configuration"
                className="w-full px-4 py-2 pr-8 text-sm border border-gray-200 rounded-lg bg-white shadow-sm hover:border-blue-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all appearance-none cursor-pointer text-gray-700 font-medium disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {cycleInstancesLoading ? (
                  <option value="">Loading...</option>
                ) : cycleInstancesError ? (
                  <option value="">{cycleInstancesError}</option>
                ) : cycleInstances.length === 0 ? (
                  <option value="">No cycles</option>
                ) : (
                  cycleInstances.map(cycle => (
                    <option key={cycle.cycleid || cycle.cyclecode} value={cycle.cyclecode}>
                      {cycle.cyclename}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none group-hover:text-blue-500 transition-colors" />
            </div>
          </div>
        </div>
      </div>

      {/* ─── Subjects card: actions in its header, then search + bulk
          actions, then the table ─── */}
      <div className={`${SETTINGS_CARD_CLASS} flex min-h-[420px] flex-1 flex-col overflow-hidden`}>
        <SettingsSectionHeader
          icon={BookOpen}
          accent="indigo"
          title="Subjects"
          description={selectedCycleName ? `Subjects in ${selectedCycleName}${yearCode ? ` · ${yearCode}` : ''}.` : 'Subjects for the selected cycle.'}
          actions={
            <>
              {/* Import File — opens dialog */}
              <button
                onClick={() => { resetImportDialog(); setImportDialogOpen(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium hover:border-[#2563eb] hover:text-[#2563eb] hover:bg-blue-50 transition-all shadow-sm"
              >
                <Upload className="w-4 h-4" />
                Import Subjects
              </button>

              {/* Upload Marking Schema — opens the marking scheme flow in a dialog */}
              <button
                onClick={() => setShowMarkingSchemeDialog(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium hover:border-[#2563eb] hover:text-[#2563eb] hover:bg-blue-50 transition-all shadow-sm"
              >
                <Award className="w-4 h-4" />
                Upload Marking Scheme
              </button>

              {/* JSON Creator — hidden for now */}
              {/* <button
                onClick={() => setJsonDialogOpen(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium hover:border-[#2563eb] hover:text-[#2563eb] hover:bg-blue-50 transition-all shadow-sm"
              >
                <Database className="w-4 h-4" />
                Question JSON Creator
              </button> */}
            </>
          }
        />

      {/* ─── Search + bulk actions ─── */}
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-6 py-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by subject name or code..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/10 transition-all placeholder:text-gray-400"
          />
        </div>
        <span className="text-xs text-gray-500 whitespace-nowrap">
          {loadingSubjects ? 'Loading...' : `${filtered.length} subject${filtered.length === 1 ? '' : 's'}`}
        </span>

        {/* Bulk Active / Inactive for the checked rows, beside Delete. */}
        <div className="ml-auto flex items-center gap-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={selectedInactiveRows.length === 0 || bulkStatusSaving}
                    onClick={() => setBulkStatusTarget(1)}
                    className="h-9 px-4 gap-2 text-teal-700 border-teal-100 bg-teal-50 hover:bg-teal-100 hover:border-teal-200 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Activate ({selectedInactiveRows.length})</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="bg-gray-900 text-white border-none text-[10px]">
                {selectedInactiveRows.length === 0
                  ? 'Select inactive subjects to activate'
                  : `Activate ${selectedInactiveRows.length} selected subject${selectedInactiveRows.length === 1 ? '' : 's'}`}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={selectedActiveRows.length === 0 || bulkStatusSaving}
                    onClick={() => setBulkStatusTarget(0)}
                    className="h-9 px-4 gap-2 text-gray-600 border-gray-200 bg-gray-50 hover:bg-gray-100 hover:border-gray-300 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <X className="w-4 h-4" />
                    <span>Deactivate ({selectedActiveRows.length})</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="bg-gray-900 text-white border-none text-[10px]">
                {selectedActiveRows.length === 0
                  ? 'Select active subjects to deactivate'
                  : `Deactivate ${selectedActiveRows.length} selected subject${selectedActiveRows.length === 1 ? '' : 's'}`}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={selectedDeletableCount === 0 || deletingSubjects}
                    onClick={() => setShowDeleteDialog(true)}
                    className="h-9 px-4 gap-2 text-red-600 border-red-100 bg-red-50 hover:bg-red-100 hover:border-red-200 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete ({selectedDeletableCount})</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="bg-gray-900 text-white border-none text-[10px]">
                {selectedDeletableCount === 0 ? "Select subjects to delete" : `Delete ${selectedDeletableCount} selected subject${selectedDeletableCount === 1 ? '' : 's'}`}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {/* ── Subject Table ── */}
      <div className="flex flex-col flex-1 overflow-hidden">
        <div className="flex-1 overflow-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 sticky top-0 z-10">
              <tr>
                <th className="w-10 px-3 py-3 border-b border-gray-200">
                  <input
                    type="checkbox"
                    checked={selectableFiltered.length > 0 && selectedDeletableCount === selectableFiltered.length}
                    onChange={toggleAll}
                    disabled={selectableFiltered.length === 0}
                    className="w-4 h-4 rounded border-gray-300 text-[#2563eb] accent-[#2563eb] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">#</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">SUBJECT CODE</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">SUBJECT NAME</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">MARKING SCHEME</th>
                <th className="px-3 py-3 text-center text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">WORKSPACES</th>
                <th className="px-3 py-3 text-center text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">QUESTIONS</th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">STATUS</th>
              </tr>
            </thead>
            <tbody>
              {loadingSubjects ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                    {Array.from({ length: 8 }).map((_, j) => (
                      <td key={j} className="px-3 py-3 border-b border-gray-100">
                        <div className="h-4 bg-gray-200 rounded animate-pulse" style={{ width: j === 3 ? '140px' : j === 0 ? '16px' : '80px' }} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center">
                    <FolderOpen className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                    <p className="text-sm text-gray-400 font-medium">No subjects found</p>
                    <p className="text-xs text-gray-300">Try a different search term.</p>
                  </td>
                </tr>
              ) : (
                filtered.map((s, i) => (
                  <tr
                    key={s.subjectid}
                    className={`transition-colors cursor-pointer ${selectedRows.has(s.subjectid)
                      ? 'bg-blue-50'
                      : i % 2 === 0 ? 'bg-white hover:bg-gray-50' : 'bg-gray-50/50 hover:bg-gray-100/60'
                      }`}
                    onClick={() => toggleRow(s.subjectid)}
                  >
                    <td className="px-3 py-3 border-b border-gray-100" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedRows.has(s.subjectid)}
                        onChange={() => toggleRow(s.subjectid)}
                        disabled={(s.workspacecount ?? 0) > 0}
                        className="w-4 h-4 rounded border-gray-300 text-[#2563eb] accent-[#2563eb] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        title={(s.workspacecount ?? 0) > 0 ? 'Subjects with active workspaces cannot be selected' : ''}
                      />
                    </td>
                    <td className="px-3 py-3 border-b border-gray-100 text-xs text-gray-400 font-mono">{i + 1}</td>
                    <td className="px-3 py-3 border-b border-gray-100">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-[#2563eb] text-xs font-semibold border border-blue-100">
                        {s.subjectcode}
                      </span>
                    </td>
                    <td className="px-3 py-3 border-b border-gray-100 text-sm font-medium text-gray-800 whitespace-nowrap">{s.subjectname || '—'}</td>

                    <td className="px-3 py-3 border-b border-gray-100">
                      {s.guidelinepath ? (
                        // Opens the scheme for preview and editing; the row's own
                        // click selects the subject, so it must not also fire.
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewScheme({
                              subjectCode: s.subjectcode,
                              subjectName: s.subjectname,
                              guidelinepath: String(s.guidelinepath),
                            });
                          }}
                          title={`Preview or edit ${s.guidelinepath}`}
                          className="inline-flex items-center gap-1 text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded px-2 py-0.5 max-w-[180px] hover:bg-teal-100 hover:border-teal-400 hover:underline transition-colors cursor-pointer"
                        >
                          <Award className="w-3 h-3 shrink-0" />
                          {/* truncate belongs on the text itself; on the flex row the name is
                              cut off with no trailing ellipsis. */}
                          <span className="truncate min-w-0">{String(s.guidelinepath).split(/[\\/]/).pop()}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-gray-300">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3 border-b border-gray-100 text-center">
                      <span className="text-gray-900 font-bold text-xs uppercase tracking-tighter">{s.workspacecount ?? 0}</span>
                    </td>

                    <td className="px-3 py-3 border-b border-gray-100 text-center">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleOpenQuestionPreview(s.subjectcode); }} aria-label={`Preview questions for ${s.subjectname || s.subjectcode}`}
                              className="w-7 h-7 inline-flex items-center justify-center rounded-lg hover:bg-blue-50 text-[#2563eb] transition-all cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="bg-gray-900 text-white border-none text-[10px]">Preview questions</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </td>

                    <td className="px-3 py-3 border-b border-gray-100">
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          const newStatus = Number(s.status ?? 0) === 1 ? 0 : 1;
                          const guidelinepath = (s.guidelinepath ?? '').toString().trim();
                          const workspaceCount = Number(s.workspacecount ?? 0);

                          // Deactivation is unchanged.
                          if (newStatus === 0) {
                            if (workspaceCount > 0) {
                              toast.error('This subject has active workspaces and cannot be deactivated.');
                              return;
                            }
                            setStatusToggleSubject({
                              code: s.subjectcode,
                              name: s.subjectname,
                              newStatus
                            });
                            return;
                          }

                          // Activating: ask the workflow configuration first, because the
                          // MD/guideline file is only mandatory when Evaluation is enabled.
                          if (checkingActivationConfig) return;
                          setCheckingActivationConfig(s.subjectcode);
                          let evaluationEnabled = true;
                          try {
                            evaluationEnabled = await isEvaluationStageEnabled();
                          } finally {
                            setCheckingActivationConfig(null);
                          }

                          if (evaluationEnabled && !guidelinepath) {
                            toast.error('Upload a marking scheme before activating this subject.');
                            return;
                          }

                          setStatusToggleSubject({
                            code: s.subjectcode,
                            name: s.subjectname,
                            newStatus
                          });
                        }}
                        disabled={checkingActivationConfig === s.subjectcode}
                        className="cursor-pointer hover:opacity-80 transition-opacity focus:outline-none disabled:opacity-60 disabled:cursor-wait"
                        title={`Mark as ${Number(s.status ?? 0) === 1 ? 'Inactive' : 'Active'}`}
                      >
                        {Number(s.status ?? 0) === 1 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-50 text-teal-600 border border-teal-100">Active</span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-400 border border-blue-100">Inactive</span>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Table footer */}
        {!loadingSubjects && filtered.length > 0 && (
          <div className="px-4 py-2 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              {selectedDeletableCount > 0 ? `${selectedDeletableCount} row${selectedDeletableCount === 1 ? '' : 's'} selected` : `Total subjects: ${filtered.length}`}
            </span>
          </div>
        )}
      </div>
      {/* end Subjects card */}
      </div>

      {/* Status Toggle Confirmation Dialog */}
      {statusToggleSubject && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden border border-gray-100">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <h3 className="text-base font-bold text-gray-900">Change Subject Status?</h3>
              <button onClick={() => setStatusToggleSubject(null)} aria-label="Close" className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-400 transition-colors cursor-pointer focus:outline-none">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <p className="text-sm text-gray-600 mb-6">
                Mark <strong>{statusToggleSubject.name}</strong> as <strong>{statusToggleSubject.newStatus === 1 ? 'Active' : 'Inactive'}</strong>?
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setStatusToggleSubject(null)} className="px-4 py-2 text-sm font-medium rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer focus:outline-none">Cancel</button>
                <button
                  disabled={togglingStatus}
                  onClick={handleToggleStatus}
                  className="px-4 py-2 text-sm font-medium rounded-xl bg-gradient-to-r from-[#2563eb] to-blue-500 hover:from-blue-600 hover:to-blue-700 text-white shadow-md flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none"
                >
                  {togglingStatus ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {statusToggleSubject.newStatus === 1 ? 'Activate' : 'Deactivate'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Marking scheme upload, hosted here now that it has no page of its own.
          Mounted only while open so its subject fetch runs fresh each time. */}
      <Dialog open={showMarkingSchemeDialog} onOpenChange={setShowMarkingSchemeDialog}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className="flex flex-col gap-0 overflow-hidden rounded-2xl border border-gray-200 p-0 shadow-2xl [&>button]:hidden"
          style={{
            maxWidth: '800px', width: 'calc(100vw - 32px)',
            height: 'auto', maxHeight: 'calc(100vh - 64px)',
          }}
        >
          {/* Same shell as the Import Subjects dialog, so the two read as one family. */}
          <AdminDialogHeader
            icon={Award}
            title="Upload Marking Scheme"
            description="Select the scope and subject, then upload a PDF, Word or Markdown file."
            onClose={() => setShowMarkingSchemeDialog(false)}
          />

          <div className="overflow-y-auto bg-slate-50/70 px-6 py-5">
            {showMarkingSchemeDialog && (
              <MarksSchemaSection
                variant="upload"
                orgId={selectedOrg}
                API_BASE={API_BASE}
                API_BASE1={API_BASE1}
                yearCode={yearCode}
                cycleCode={cycleCode}
                cycleTypeId={selectedCycleTypeId}
                yearCycleSelector={null}
                onUploaded={() => {
                  setShowMarkingSchemeDialog(false);
                  // The subject table shows the guideline path, so it is stale now.
                  void fetchSubjects();
                }}
              />
            )}
          </div>

          {/* Footer: Cancel only. The actual upload is submitted from inside the
              nested "Upload Marking Scheme" method-choice dialog (Choose -> Process
              -> Preview, opened by the "Upload Marking Scheme" card below) or, in
              folder mode, fires as soon as a folder is picked - neither is a single
              top-level submit this shell can wire a primary button to without
              changing that flow, which is out of scope for a UI-only pass. Flagging
              rather than adding a button with no handler to call. */}
          <div className="flex shrink-0 items-center justify-end border-t border-gray-200 bg-white px-6 py-4">
            <button
              onClick={() => setShowMarkingSchemeDialog(false)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Marking scheme preview / editor, opened from the Guideline Path column. */}
      <MarkingSchemePreviewDialog
        card={previewScheme}
        orgCode={organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationcode || ''}
        onClose={() => setPreviewScheme(null)}
        onSaved={() => { void fetchSubjects(); }}
      />

      {/* Bulk Status Confirmation Dialog */}
      {bulkStatusTarget !== null && (() => {
        const rows = bulkStatusTarget === 1 ? selectedInactiveRows : selectedActiveRows;
        const label = bulkStatusTarget === 1 ? 'Active' : 'Inactive';
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden border border-gray-100">
              <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                <h3 className="text-base font-bold text-gray-900">Change Subject Status?</h3>
                <button
                  onClick={() => setBulkStatusTarget(null)} aria-label="Close"
                  disabled={bulkStatusSaving}
                  className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-400 transition-colors cursor-pointer focus:outline-none disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5">
                <p className="text-sm text-gray-600 mb-3">
                  Mark <strong>{rows.length}</strong> selected subject{rows.length === 1 ? '' : 's'} as <strong>{label}</strong>?
                </p>
                <div className="max-h-40 overflow-auto rounded-lg border border-gray-100 bg-gray-50 p-2 mb-4">
                  <ul className="space-y-1 text-xs text-gray-700">
                    {rows.map(s => (
                      <li key={s.subjectid} className="truncate">
                        <span className="font-mono text-[#2563eb]">{s.subjectcode}</span> - {s.subjectname || '-'}
                      </li>
                    ))}
                  </ul>
                </div>
                {bulkStatusTarget === 1 && (
                  <p className="text-xs text-gray-500 mb-4">
                    Subjects without a marking scheme are skipped when Evaluation is part of the workflow.
                  </p>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    onClick={() => setBulkStatusTarget(null)}
                    disabled={bulkStatusSaving}
                    className="px-4 py-2 text-sm font-medium rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer focus:outline-none disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={bulkStatusSaving}
                    onClick={handleBulkStatusUpdate}
                    className="px-4 py-2 text-sm font-medium rounded-xl bg-gradient-to-r from-[#2563eb] to-blue-500 hover:from-blue-600 hover:to-blue-700 text-white shadow-md flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none"
                  >
                    {bulkStatusSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {bulkStatusTarget === 1 ? 'Activate' : 'Deactivate'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete Confirmation Dialog */}
      {showDeleteDialog && (() => {
        const toDelete = filtered.filter(s => selectedRows.has(s.subjectid));
        const blocked = toDelete.filter(s => (s.workspacecount ?? 0) > 0);
        const deletable = toDelete.filter(s => (s.workspacecount ?? 0) === 0);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center"><Trash2 className="w-5 h-5 text-red-600" /></div>
                  <div><h3 className="text-base font-bold text-gray-900">Delete Subject{toDelete.length > 1 ? 's' : ''}?</h3><p className="text-xs text-gray-500">{toDelete.length} selected</p></div>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button onClick={() => setShowDeleteDialog(false)} aria-label="Close" className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400 cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="bg-gray-900 text-white border-none text-[10px]">
                      Close
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              {blocked.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1">
                  <p className="text-xs font-semibold text-amber-700">Subjects with active workspaces cannot be deleted. Deselect these to continue:</p>
                  {blocked.map(s => (<div key={s.subjectid} className="flex items-center justify-between text-xs text-amber-700 bg-amber-100 rounded px-2 py-1"><span className="font-medium">{s.subjectname}</span><span>{s.workspacecount} workspace{(s.workspacecount ?? 0) > 1 ? 's' : ''}</span></div>))}
                </div>
              )}
              {deletable.length > 0 && blocked.length === 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
                  <p className="text-xs font-semibold text-red-700">These subjects will be permanently deleted:</p>
                  {deletable.map(s => (<div key={s.subjectid} className="text-xs text-red-700 bg-red-100 rounded px-2 py-1 font-medium">{s.subjectname} ({s.subjectcode})</div>))}
                </div>
              )}
              {deletable.length === 0 && blocked.length === 0 && <p className="text-sm text-gray-500 text-center py-2">No subjects can be deleted from the current selection.</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button onClick={() => setShowDeleteDialog(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
                {deletable.length > 0 && blocked.length === 0 && (
                  <button
                    disabled={deletingSubjects}
                    onClick={handleConfirmDeleteSubject}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    {deletingSubjects && <Loader2 className="w-4 h-4 animate-spin" />}
                    {deletingSubjects ? 'Deleting...' : `Delete ${deletable.length} Subject${deletable.length > 1 ? 's' : ''}`}
                  </button>
                )}

              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Question Preview Dialog (Evaluation Rubric Design) ── */}
      <Dialog open={previewDialogOpen} onOpenChange={setPreviewDialogOpen}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className="flex flex-col p-0 overflow-hidden border-none bg-[#f8fafc]"
          style={{
            maxWidth: '900px', width: '96vw',
            maxHeight: '85vh',
            borderRadius: '24px',
            boxShadow: '0 40px 100px -20px rgba(0,0,0,0.3)',
          }}
        >
          {/* Header Area */}
          <div className="px-8 pt-8 pb-6 bg-white shrink-0 relative">
            <div className="flex items-start justify-between">
              <div className="flex gap-4">
                <div className="w-12 h-12 rounded-full border-2 border-teal-500/20 flex items-center justify-center bg-teal-50/30">
                  <div className="w-6 h-6 rounded-full border-2 border-teal-500 flex items-center justify-center text-teal-600 font-serif font-black italic text-xs">i</div>
                </div>
                <div>
                  <DialogTitle className="text-2xl font-bold text-[#1e293b] tracking-tight">Questions & Rubrics</DialogTitle>
                  <DialogDescription className="text-sm text-gray-500 mt-1 font-medium">
                    {isEditingPreview ? 'Edit question text, marks and rubrics, then save.' : 'Review the questions, marks and rubrics for this subject.'}
                  </DialogDescription>
                </div>
              </div>

              <div className="flex items-center gap-2 mr-12">
                {!previewLoading && readPreviewQuestions(previewData).length > 0 && !isEditingPreview && (
                  <button
                    onClick={() => {
                      // Deep copy, so edits never touch what the API returned.
                      setEditedQuestions(JSON.parse(JSON.stringify(readPreviewQuestions(previewData))));
                      setIsEditingPreview(true);
                    }}
                    className="h-9 px-4 inline-flex items-center gap-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:border-teal-500 hover:text-teal-700 hover:bg-teal-50 transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
                {isEditingPreview && (
                  <>
                    <button
                      onClick={() => { setIsEditingPreview(false); setEditedQuestions([]); }}
                      disabled={savingPreview}
                      className="h-9 px-4 inline-flex items-center rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveQuestions}
                      disabled={savingPreview}
                      className="h-9 px-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 text-xs font-bold text-white hover:bg-teal-700 transition-colors disabled:bg-gray-100 disabled:text-gray-400"
                    >
                      {savingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      {savingPreview ? 'Saving...' : 'Save'}
                    </button>
                  </>
                )}
              </div>
              {/* {previewData && (
                <div className="px-3 py-1 rounded-full bg-teal-50 border border-teal-100 text-[11px] font-bold text-teal-600 flex items-center gap-1.5 shadow-sm">
                  {(() => {
                    const data = (previewData as any)?.ref1Data || (Array.isArray(previewData) ? previewData : [previewData]);
                    const marks = data.reduce((sum: number, q: any) => sum + (Number(q.totalMarks ?? q.marks ?? 0)), 0);
                    const label = data[0]?.questionLabel || data[0]?.label || '1';
                    return `Q${label} Â· ${marks} marks`;
                  })()}
                </div>
              )} */}
            </div>

            <button
              onClick={() => setPreviewDialogOpen(false)}
              title="Close"
              className="absolute top-6 right-6 w-8 h-8 rounded-full flex items-center justify-center text-gray-300 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-all border border-transparent cursor-pointer group"
            >
              <X className="w-4 h-4" />
              <span className="absolute -bottom-7 right-0 bg-gray-800 text-white text-xs rounded px-2 py-0.5 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">Close</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-8 pb-8 space-y-6 mt-4">
            {previewLoading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <Loader2 className="w-8 h-8 animate-spin text-teal-500" />
                <p className="text-xs font-bold text-teal-600 uppercase tracking-widest animate-pulse">Loading questions...</p>
              </div>
            ) : !previewData ? (
              <div className="text-center py-16 text-gray-400 text-sm">No data available.</div>
            ) : (() => {
              // While editing, the working copy is what's on screen.
              const arr: any[] = isEditingPreview ? editedQuestions : readPreviewQuestions(previewData);

              if (arr.length === 0) return <div className="text-center py-16 text-gray-400 text-sm">No questions found.</div>;

              return arr.map((q: any, qi: number) => {
                const qLabel = q.questionLabel ?? q.questionlabel ?? String(qi + 1);
                const qMarks = Number(q.marks ?? q.totalMarks ?? 0);
                const parts: any[] = Array.isArray(q.questionText) ? q.questionText
                  : Array.isArray(q.questiontext) ? q.questiontext : [];

                return (
                  <div key={qi} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    {/* Question Header */}
                    <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-teal-50 to-white border-b border-gray-100">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-full bg-teal-500 text-white text-xs font-bold flex items-center justify-center">{qLabel}</span>
                        <span className="text-xs font-semibold text-teal-700 uppercase tracking-wide">Question {qLabel}</span>
                      </div>
                      {isEditingPreview ? (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => addEditedSubQuestion(qi)}
                            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white text-[11px] font-bold text-teal-700 hover:bg-teal-50 hover:border-teal-400 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Main Question
                          </button>
                          {/* Read-only: it is the sum of the marks entered against the
                              parts and sub-questions below. */}
                          <span
                            title="Total of the marks entered below"
                            className="text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded-full px-3 py-0.5 whitespace-nowrap"
                          >
                            {sumQuestionMarks(q)} marks
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-teal-600 bg-teal-50 border border-teal-200 rounded-full px-3 py-0.5">{qMarks} mark{qMarks === 1 ? '' : 's'}</span>
                      )}
                    </div>

                    <div className="p-5 space-y-4">
                      {parts.length === 0 ? (
                        <div className="text-center py-8 text-gray-400 text-sm">No question parts available.</div>
                      ) : (
                        parts.map((part: any, pi: number) => {
                          const partText = String(part.text ?? '');
                          const partMarks = part.marks != null ? Number(part.marks) : null;
                          const rubric: any[] = Array.isArray(part.rubric) ? part.rubric : [];
                          const hasMarks = partMarks != null;

                          return (
                            <div key={pi} className={hasMarks ? 'border border-gray-100 rounded-xl overflow-hidden' : ''}>
                              {/* Part text */}
                              <div className={`flex items-start justify-between gap-2 ${hasMarks ? 'px-4 py-3 bg-gray-50 border-b border-gray-100' : 'pb-2'}`}>
                                {isEditingPreview ? (
                                  <textarea
                                    value={partText}
                                    rows={Math.min(6, Math.max(2, partText.split('\n').length))}
                                    onChange={(e) => updateEditedQuestion(qi, (question) => {
                                      const list = question.questionText ?? question.questiontext;
                                      if (Array.isArray(list)) list[pi].text = e.target.value;
                                    })}
                                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-teal-400/30 resize-y"
                                  />
                                ) : (
                                  <p className={`text-sm whitespace-pre-wrap ${hasMarks ? 'font-semibold text-gray-800' : 'text-gray-500 italic'}`}>{partText}</p>
                                )}
                                {hasMarks && (
                                  isEditingPreview ? (
                                    <label className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-blue-600">
                                      <input
                                        type="number"
                                        min={0}
                                        value={partMarks ?? 0}
                                        onChange={(e) => updateEditedQuestion(qi, (question) => {
                                          const list = question.questionText ?? question.questiontext;
                                          if (Array.isArray(list)) list[pi].marks = Number(e.target.value) || 0;
                                        })}
                                        className="w-20 px-2 py-1 rounded-lg border border-blue-200 bg-white text-right focus:outline-none focus:ring-2 focus:ring-blue-400/30"
                                      />
                                      marks
                                    </label>
                                  ) : (
                                    <span className="shrink-0 text-xs font-bold text-blue-600 bg-blue-50 border border-blue-200 rounded-full px-2 py-0.5 whitespace-nowrap">{partMarks} mark{partMarks === 1 ? '' : 's'}</span>
                                  )
                                )}
                              </div>

                              {/* Rubric items */}
                              {rubric.length > 0 && (
                                <div className="divide-y divide-gray-50">
                                  {rubric.map((r: any, ri: number) => (
                                    <div key={ri} className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-gray-50/50 transition-colors">
                                      <div className="flex items-start gap-2 min-w-0 flex-1">
                                        <span className="w-5 h-5 rounded-full bg-teal-100 text-teal-700 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">{ri + 1}</span>
                                        {isEditingPreview ? (
                                          <textarea
                                            value={String(r.text ?? '')}
                                            rows={Math.min(5, Math.max(2, String(r.text ?? '').split('\n').length))}
                                            onChange={(e) => updateEditedQuestion(qi, (question) => {
                                              const list = question.questionText ?? question.questiontext;
                                              if (Array.isArray(list) && Array.isArray(list[pi]?.rubric)) list[pi].rubric[ri].text = e.target.value;
                                            })}
                                            className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-teal-400/30 resize-y"
                                          />
                                        ) : (
                                          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{String(r.text ?? '')}</p>
                                        )}
                                      </div>
                                      {isEditingPreview ? (
                                        <label className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-emerald-600">
                                          <input
                                            type="number"
                                            min={0}
                                            value={Number(r.score ?? 0)}
                                            onChange={(e) => updateEditedQuestion(qi, (question) => {
                                              const list = question.questionText ?? question.questiontext;
                                              if (Array.isArray(list) && Array.isArray(list[pi]?.rubric)) list[pi].rubric[ri].score = Number(e.target.value) || 0;
                                            })}
                                            className="w-20 px-2 py-1 rounded-lg border border-emerald-200 bg-white text-right focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
                                          />
                                          marks
                                        </label>
                                      ) : (
                                        <span className="shrink-0 text-xs font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5 whitespace-nowrap">{Number(r.score ?? 0)} mark{Number(r.score ?? 0) !== 1 ? 's' : ''}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Sub-questions of this main question: Q1's stem
                                  followed by its a. / b. parts. */}
                              {(() => {
                                const subs: any[] = Array.isArray(part.subQuestions) ? part.subQuestions : [];
                                if (subs.length === 0 && !isEditingPreview) return null;
                                return (
                                  <div className={`${hasMarks ? 'px-4 pb-3 pt-1' : 'pt-1 pb-2'} space-y-2`}>
                                    {subs.map((sq: any, si: number) => (
                                      <div key={si} className="flex items-start gap-2 pl-3 border-l-2 border-teal-100">
                                        <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-bold flex items-center justify-center shrink-0 mt-1.5">
                                          {subQuestionLabel(si)}
                                        </span>
                                        {isEditingPreview ? (
                                          <>
                                            <textarea
                                              value={String(sq.text ?? '')}
                                              rows={Math.min(5, Math.max(1, String(sq.text ?? '').split('\n').length))}
                                              onChange={(e) => updateEditedQuestion(qi, (question) => {
                                                const list = question.questionText ?? question.questiontext;
                                                if (Array.isArray(list) && Array.isArray(list[pi]?.subQuestions)) list[pi].subQuestions[si].text = e.target.value;
                                              })}
                                              placeholder={`Sub-question ${subQuestionLabel(si)}`}
                                              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-teal-400/30 resize-y"
                                            />
                                            <label className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-blue-600">
                                              <input
                                                type="number"
                                                min={0}
                                                value={Number(sq.marks ?? 0)}
                                                onChange={(e) => updateEditedQuestion(qi, (question) => {
                                                  const list = question.questionText ?? question.questiontext;
                                                  if (Array.isArray(list) && Array.isArray(list[pi]?.subQuestions)) list[pi].subQuestions[si].marks = Number(e.target.value) || 0;
                                                })}
                                                className="w-20 px-2 py-1 rounded-lg border border-blue-200 bg-white text-right focus:outline-none focus:ring-2 focus:ring-blue-400/30"
                                              />
                                              marks
                                            </label>
                                          </>
                                        ) : (
                                          <>
                                            <p className="flex-1 text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{String(sq.text ?? '')}</p>
                                            {sq.marks != null && (
                                              <span className="shrink-0 text-xs font-bold text-blue-600 bg-blue-50 border border-blue-200 rounded-full px-2 py-0.5 whitespace-nowrap">{Number(sq.marks)} mark{Number(sq.marks) === 1 ? '' : 's'}</span>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    ))}
                                    {isEditingPreview && (
                                      <button
                                        onClick={() => addEditedNestedSubQuestion(qi, pi)}
                                        className="ml-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-500 hover:text-teal-700 transition-colors"
                                      >
                                        <Plus className="w-3 h-3" />
                                        Add Sub-question ({subQuestionLabel(subs.length)})
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              });
            })()}

            {/* Adding a whole question sits under the list, where the next one
                would appear. */}
            {isEditingPreview && !previewLoading && (
              <button
                onClick={addEditedQuestion}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-dashed border-teal-200 text-sm font-bold text-teal-700 hover:border-teal-400 hover:bg-teal-50/50 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Question
              </button>
            )}
          </div>

          <div className="px-8 py-5 bg-white border-t border-gray-50 flex justify-end shrink-0">
            <Button
              variant="outline"
              disabled={savingPreview}
              className="h-11 rounded-xl px-10 font-bold text-gray-800 hover:text-gray-900 border-gray-200 bg-gray-50/50 hover:bg-gray-100/80 transition-all shadow-sm"
              onClick={() => {
                // Closing mid-edit would drop the changes without a word.
                if (isEditingPreview && !window.confirm('Close without saving your question changes?')) return;
                setIsEditingPreview(false);
                setEditedQuestions([]);
                setPreviewDialogOpen(false);
              }}
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Import File Dialog ──
          UI-only redesign: container size/radius/shadow, header, section
          headings, select/dropzone/table styling and the footer are all
          restyled. No API call, handler, prop, field id or the CSV parsing
          flow changed - every onClick/onChange below still calls exactly the
          function it called before.
          Not done: a drag-over dropzone state and a file-level error state,
          since neither exists in the current data/handlers (there is no
          onDragOver/onDrop wiring or import-error state to style against),
          and adding either would be new behavior rather than a restyle. Flagging
          rather than inventing fake state - say if you want those added. */}
      <Dialog open={importDialogOpen} onOpenChange={(open) => { if (!open) resetImportDialog(); setImportDialogOpen(open); }}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className="flex flex-col gap-0 overflow-hidden rounded-2xl border border-gray-200 p-0 shadow-2xl [&>button]:hidden"
          style={{
            maxWidth: '800px', width: 'calc(100vw - 32px)',
            height: 'auto', maxHeight: 'calc(100vh - 64px)',
          }}
        >
          <AdminDialogHeader
            icon={Upload}
            title="Import Subjects"
            description="Select the scope, then upload a CSV file based on the template."
            onClose={() => { resetImportDialog(); setImportDialogOpen(false); }}
          />

          {/* Body - the only scrolling region. */}
          <div className="flex flex-col gap-4 overflow-y-auto bg-slate-50/70 px-6 py-5">
            {/* Category selection removed - Subject is the only import type
                offered (Question import is disabled above), so choosing
                between them no longer applies. importTab stays fixed at
                'subject' and everything that reads it is unaffected. */}

            {/* ── Section A: Import destination ── */}
            <div>
              <DialogStep
                step={1}
                title="Import Destination"
                description="Select the customer, organization, year and cycle to import into."
                done={!!importSelectedYearCode && !!importSelectedCycleCode}
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <DialogSelectField label="Customer" value={selectedCustomer} onChange={setSelectedCustomer}>
                      <option value={CUST_CODE}>{CUST_CODE}</option>
                    </DialogSelectField>
                    <DialogSelectField label="Organization" value={selectedOrg} onChange={setSelectedOrg} disabled={loadingOrgs}>
                      {loadingOrgs ? (
                        <option value="">Loading organizations...</option>
                      ) : organizations.length > 0 ? (
                        organizations.map(org => (
                          <option key={org.organizationid} value={org.organizationid}>
                            {org.organizationname}
                          </option>
                        ))
                      ) : (
                        <option value="">No organizations found</option>
                      )}
                    </DialogSelectField>
                  </div>
                  {/* Year · Select cycle · Cycle configuration - same choice as
                      the page; opens on the page's current selection. */}
                  <CycleScopeFields
                    apiBase={API_BASE1}
                    orgCode={subjectCycleOrgCode}
                    custCode={selectedCustomer}
                    initialYearCode={yearCode}
                    initialCycleTypeId={selectedCycleTypeId}
                    initialCycleCode={cycleCode}
                    onChange={setImportScope}
                  />
                </div>
              </DialogStep>
            </div>

            {/* ── Section B: Upload file ── */}
            <DialogStep
              step={2}
              title="Upload File"
              description="Upload a CSV file based on the subject template."
              done={!!importFile}
              action={
                <button
                  type="button"
                  onClick={downloadSubjectTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Template
                </button>
              }
            >
              <input ref={importFileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportFileChange} />
              <div
                onClick={() => importFileRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                  importFile ? 'border-[#2563eb] bg-blue-50/40' : 'border-gray-200 bg-gray-50/40 hover:border-gray-300 hover:bg-gray-50'
                }`}
              >
                {importFile ? (
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-10 h-10 rounded-lg bg-white border border-blue-100 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5 text-[#2563eb]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-900 truncate">{importFile.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{(importFile.size / 1024).toFixed(1)} KB · click to choose a different file</p>
                    </div>
                    {showPreview && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 text-[11px] font-medium border border-teal-200">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {importRows.length} row{importRows.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="py-1">
                    <div className="w-10 h-10 bg-white border border-gray-200 rounded-lg flex items-center justify-center mx-auto">
                      <Upload className="w-5 h-5 text-gray-400" />
                    </div>
                    <p className="text-sm font-medium text-gray-700 mt-2.5">Click to choose a file</p>
                    <p className="text-xs text-gray-400 mt-0.5">CSV files only</p>
                  </div>
                )}
              </div>
            </DialogStep>

            {/* ── Section C: Preview (shown automatically) ── */}
            {showPreview && importRows.length > 0 && (
              <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                <DialogStep
                  step={3}
                  title="Data Preview"
                  description={`${importHeaders.length} columns · ${importRows.length} rows`}
                  done
                >
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <div className="overflow-auto max-h-56">
                    <table className="min-w-full text-xs">
                      <thead className="bg-gray-50 sticky top-0 z-10">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-medium text-gray-500 border-b border-gray-200 w-10">#</th>
                          {importHeaders.map(h => (
                            <th key={h} className="px-4 py-2.5 text-left font-medium text-gray-600 border-b border-gray-200 whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {importRows.map((row, ri) => (
                          <tr key={ri} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-2.5 text-gray-400 font-mono text-[11px]">{ri + 1}</td>
                            {importHeaders.map(h => (
                              <td key={h} className="px-4 py-2.5 text-gray-600 whitespace-nowrap max-w-[200px] truncate">
                                {row[h] !== undefined && row[h] !== null ? String(row[h]) : <span className="text-gray-300">—</span>}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                </DialogStep>
              </div>
            )}
          </div>

          {/* Footer - where the file goes, then the actions. */}
          <div className="flex shrink-0 items-center justify-between gap-4 border-t border-gray-200 bg-white px-6 py-4">
            <DialogScopeSummary
              label="Importing into"
              parts={[
                organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationname,
                importScope?.yearName,
                importScope?.cycleTypeName,
                importScope?.cycleName,
              ]}
            />
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => { resetImportDialog(); setImportDialogOpen(false); }}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50"
              >
                Cancel
              </button>
              {/* The disabled reason is spelled out in the tooltip rather than left
                  for the user to guess - the condition itself is unchanged. */}
              <button
                onClick={handleImportSubmit}
                disabled={!importFile || importing || !importSelectedYearCode || !importSelectedCycleCode}
                title={
                  !importFile ? 'Choose a CSV file to import'
                    : !importSelectedYearCode ? 'Select a year'
                    : !importSelectedCycleCode ? 'Select a cycle configuration'
                    : undefined
                }
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 px-6 py-2 text-sm font-semibold text-white shadow-md shadow-blue-500/25 transition-all hover:from-blue-700 hover:to-blue-600 disabled:cursor-not-allowed disabled:from-gray-200 disabled:to-gray-200 disabled:text-gray-400 disabled:shadow-none"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{importing ? 'Importing...' : 'Import'}</span>
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={jsonDialogOpen} onOpenChange={(open) => { setJsonDialogOpen(open); if (!open) resetJsonDialog(); }}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className="flex flex-col overflow-hidden"
          style={{
            maxWidth: '1200px',
            width: '95vw',
            height: '90vh',
            maxHeight: '90vh',
            borderRadius: '16px',
            boxShadow: '0 25px 60px -10px rgba(0,0,0,0.25)',
            background: 'linear-gradient(to bottom, #ffffff, #f8faff)',
          }}
        >
          <DialogHeader className="border-b border-gray-100 pb-4 flex-shrink-0">
            <DialogTitle className="text-xl font-bold bg-gradient-to-r from-[#2563eb] to-blue-400 bg-clip-text text-transparent">
              Question JSON Creator
            </DialogTitle>
            <div className="flex items-center justify-between">
              <DialogDescription className="text-gray-500 text-sm">
                Add parent questions and sub-questions with marks & rubrics. Copy the generated JSON when done.
              </DialogDescription>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700 shrink-0">
                Total Marks: <span className="text-blue-900">{totalMarks}</span>
              </div>
            </div>
            {/* Format Selection Buttons */}
            <div className="flex items-center gap-2 mt-3">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Format:</span>
              <button
                onClick={() => { setQuestionFormat('main-rubric'); setQuestions(getInitialQuestions()); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${questionFormat === 'main-rubric'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
              >
                Main Question + Rubrics
              </button>
              <button
                onClick={() => { setQuestionFormat('main-sub-rubric'); setQuestions(getInitialQuestions()); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${questionFormat === 'main-sub-rubric'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
              >
                Main + Sub-Questions + Rubrics
              </button>
              <button
                onClick={() => { setQuestionFormat('sub-only'); setQuestions(getInitialQuestions()); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${questionFormat === 'sub-only'
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
              >
                Sub-Questions Only
              </button>
            </div>
          </DialogHeader>

          <div className="flex flex-1 gap-4 overflow-hidden pt-4">
            {/* LEFT — question builder */}
            <div className="flex-1 overflow-y-auto pr-2 space-y-4 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:bg-blue-300 [&::-webkit-scrollbar-track]:bg-blue-50/50 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-[#2563eb]">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500"> Question(s)</span>

              </div>

              {questions.map((q, qi) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-blue-100 bg-white p-4 space-y-4 transition-all shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2">
                    <span className="text-xs font-bold text-gray-700 bg-gray-100 px-2 py-1 rounded">Question {qi + 1}</span>
                    <Button variant="ghost" size="icon" className="h-6 w-6 text-gray-400 hover:text-red-500"
                      title={qi === 0 ? "Clear Content" : "Delete Question"}
                      onClick={() => {
                        if (qi === 0 && questions.length === 1) {
                          setQuestions([{ id: makeId(), text: '', marks: 0, rubrics: [{ text: '', score: 0 }], subQuestions: [] }]);
                        } else if (qi === 0) {
                          updateQuestion(q.id, { text: '', marks: 0, rubrics: [{ text: '', score: 0 }], subQuestions: [] });
                        } else {
                          removeQuestion(q.id);
                        }
                      }}>
                      {qi === 0 ? <RotateCcw className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                    </Button>
                  </div>

                  {questionFormat !== 'sub-only' && (
                    <Textarea
                      placeholder="e.g. Expand on the following concepts..."
                      value={q.text}
                      onChange={e => updateQuestion(q.id, { text: e.target.value })}
                      style={{ minHeight: '56px', resize: 'none' }}
                      className="text-sm bg-gray-50"
                    />
                  )}

                  {questionFormat === 'main-rubric' && q.subQuestions.length === 0 && (
                    <div className="bg-amber-50/50 border border-amber-100 rounded-lg p-3 space-y-3">
                      <div className="flex items-center gap-3">
                        <Label className="text-[10px] text-gray-500 font-semibold uppercase">Marks</Label>
                        <Input
                          type="number" value={q.marks} min={1} max={99} className="w-20 h-8 text-sm bg-white border-amber-200"
                          onBlur={e => {
                            const v = Math.min(99, Math.max(1, Number(e.target.value) || 1));
                            updateQuestion(q.id, { marks: v });
                          }}
                          onChange={e => {
                            const val = e.target.value;
                            if (val === '') {
                              updateQuestion(q.id, { marks: '' as any });
                              return;
                            }
                            let v = parseInt(val, 10);
                            if (isNaN(v)) return;
                            if (v > 99) v = 99;
                            if (v < 0) v = 1; // Prevent negative but allow typing
                            updateQuestion(q.id, { marks: v });
                          }}
                        />
                      </div>

                      <div className="space-y-2 pt-2 border-t border-amber-200/50">
                        <div className="flex items-center justify-between">
                          <Label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Main Question Rubrics</Label>
                          <Button variant="ghost" size="sm" className="h-5 text-[10px] text-amber-600 hover:bg-amber-100 px-1.5"
                            onClick={() => addMainRubric(q.id)}>
                            <Plus className="w-2.5 h-2.5 mr-0.5" />Add
                          </Button>
                        </div>
                        {q.rubrics.map((r, ri) => (
                          <div key={ri} className="flex gap-2 items-center">
                            <Input
                              placeholder="Rubric requirement..."
                              value={r.text}
                              className="flex-1 h-7 text-xs bg-white border-amber-200"
                              onChange={e => updateMainRubric(q.id, ri, { text: e.target.value })}
                            />
                            <Input
                              type="number" value={r.score} min={1} max={99}
                              className="w-16 h-7 text-xs bg-white border-amber-200 px-2"
                              onBlur={e => {
                                const v = Math.min(99, Math.max(1, Number(e.target.value) || 1));
                                updateMainRubric(q.id, ri, { score: v });
                              }}
                              onChange={e => {
                                const val = e.target.value;
                                if (val === '' || val === '0') {
                                  updateMainRubric(q.id, ri, { score: 0 as any });
                                  return;
                                }
                                let v = parseInt(val, 10);
                                if (isNaN(v)) return;
                                if (v > 99) v = 99;
                                if (v < 0) v = 1;
                                updateMainRubric(q.id, ri, { score: v });
                              }}
                            />
                            <Button variant="ghost" size="icon"
                              className="h-6 w-6 text-gray-400 hover:text-red-500 flex-shrink-0"
                              disabled={q.rubrics.length === 1}
                              onClick={() => removeMainRubric(q.id, ri)}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SUBQUESTIONS */}
                  {(questionFormat === 'main-sub-rubric' || questionFormat === 'sub-only') && (
                    <div className="space-y-3 pl-4 border-l-2 border-blue-200">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-gray-500">Sub-Questions</Label>
                        <Button variant="ghost" size="sm" className="h-6 text-[10px] text-[#2563eb] hover:bg-blue-50 px-2"
                          onClick={() => addSubQuestion(q.id)}>
                          <Plus className="w-3 h-3 mr-1" />Add Sub-Question
                        </Button>
                      </div>

                      {q.subQuestions.map((sq, sqi) => (
                        <div key={sq.id} className="bg-blue-50/50 border border-blue-100 rounded-lg p-3 space-y-3">
                          <div className="flex gap-2">
                            <Textarea
                              placeholder={`e.g. (${String.fromCharCode(97 + sqi)}) Detail part one`}
                              value={sq.text}
                              onChange={e => updateSubQuestion(q.id, sq.id, { text: e.target.value })}
                              style={{ minHeight: '44px', resize: 'none' }}
                              className="text-sm bg-white flex-1"
                            />
                            <div className="w-20 flex-shrink-0">
                              <Label className="text-[10px] text-gray-500 mb-1 block">Marks (1-99)</Label>
                              <Input
                                type="number" value={sq.marks} min={1} max={99} className="h-8 text-sm bg-white px-2"
                                onBlur={e => {
                                  const v = Math.min(99, Math.max(1, Number(e.target.value) || 1));
                                  updateSubQuestion(q.id, sq.id, { marks: v });
                                }}
                                onChange={e => {
                                  const val = e.target.value;
                                  if (val === '') {
                                    updateSubQuestion(q.id, sq.id, { marks: '' as any });
                                    return;
                                  }
                                  let v = parseInt(val, 10);
                                  if (isNaN(v)) return;
                                  if (v > 99) v = 99;
                                  if (v < 0) v = 1;
                                  updateSubQuestion(q.id, sq.id, { marks: v });
                                }}
                              />
                            </div>
                            <Button variant="ghost" size="icon" className="h-7 w-7 mt-5 text-gray-400 hover:text-red-500"
                              onClick={() => removeSubQuestion(q.id, sq.id)}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>

                          <div className="space-y-2 pt-2 border-t border-blue-100/50">
                            <div className="flex items-center justify-between">
                              <Label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Rubrics</Label>
                              <Button variant="ghost" size="sm" className="h-5 text-[10px] text-teal-600 hover:bg-teal-50 px-1.5"
                                onClick={() => addRubric(q.id, sq.id)}>
                                <Plus className="w-2.5 h-2.5 mr-0.5" />Add
                              </Button>
                            </div>
                            {sq.rubrics.map((r, ri) => (
                              <div key={ri} className="flex gap-2 items-center">
                                <Input
                                  placeholder="Rubric requirement..."
                                  value={r.text}
                                  className="flex-1 h-7 text-xs bg-white border-blue-100"
                                  onChange={e => updateRubric(q.id, sq.id, ri, { text: e.target.value })}
                                />
                                <Input
                                  type="number" value={r.score} min={1} max={99}
                                  className="w-16 h-7 text-xs bg-white border-blue-100 px-2"
                                  onBlur={e => {
                                    const v = Math.min(99, Math.max(1, Number(e.target.value) || 1));
                                    updateRubric(q.id, sq.id, ri, { score: v });
                                  }}
                                  onChange={e => {
                                    const val = e.target.value;
                                    if (val === '' || val === '0') {
                                      updateRubric(q.id, sq.id, ri, { score: 0 as any });
                                      return;
                                    }
                                    let v = parseInt(val, 10);
                                    if (isNaN(v)) return;
                                    if (v > 99) v = 99;
                                    if (v < 0) v = 1;
                                    updateRubric(q.id, sq.id, ri, { score: v });
                                  }}
                                />
                                <Button variant="ghost" size="icon"
                                  className="h-6 w-6 text-gray-400 hover:text-red-500 flex-shrink-0"
                                  disabled={sq.rubrics.length === 1}
                                  onClick={() => removeRubric(q.id, sq.id, ri)}>
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* RIGHT — JSON output */}
            <div
              className="flex flex-col rounded-xl overflow-hidden border border-gray-200"
              style={{ width: '380px', flexShrink: 0, background: '#0d1117' }}
            >
              <div
                className="flex items-center justify-between px-4 py-2.5 flex-shrink-0"
                style={{ background: '#161b22', borderBottom: '1px solid #30363d' }}
              >
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-500/80" />
                  <span className="w-3 h-3 rounded-full bg-yellow-400/80" />
                  <span className="w-3 h-3 rounded-full bg-green-500/80" />
                  <span className="text-xs font-mono text-gray-400 ml-2">output.json</span>
                </div>
                <Button
                  size="sm"
                  className="h-7 text-xs px-3"
                  style={{ background: copied ? '#238636' : '#21262d', color: copied ? '#fff' : '#c9d1d9', border: '1px solid #30363d' }}
                  onClick={handleCopy}
                >
                  {copied ? <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                  {copied ? 'Copied!' : 'Copy'}
                </Button>
              </div>
              <pre
                className="flex-1 overflow-auto p-4 text-xs font-mono [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:bg-blue-500/50 [&::-webkit-scrollbar-track]:bg-transparent hover:[&::-webkit-scrollbar-thumb]:bg-blue-400/80 [&::-webkit-scrollbar-thumb]:rounded-full"
                style={{ color: '#79c0ff', lineHeight: '1.6' }}
              >
                {generatedJson}
              </pre>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-gray-100 flex-shrink-0">
            <Button variant="outline" onClick={() => { setJsonDialogOpen(false); resetJsonDialog(); }}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
