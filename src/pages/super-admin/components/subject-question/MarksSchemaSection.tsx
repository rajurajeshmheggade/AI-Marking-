import React from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  FolderOpen,
  ChevronDown,
  Upload,
  Loader2,
  CheckCircle2,
  Download,
  X,
  Save,
  Lock,
  Edit2,
  Check,
  ChevronRight,
  AlertCircle,
  FileText,
  Info,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import axios from 'axios';
import { parseMarkdownToQuestions } from '@/utils/mdQuestionParser';
import KeyedFragment from "@/components/KeyedFragment";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

import { MAX_BULK_SCHEME_FILES } from '../../constants';
import type { Subject, MarksSchemaCard, Organization, CycleScope } from '../../types';
import { buildQuestionsPayload } from '../../utils/questions';
import { CycleScopeFields } from '../dialogs/CycleScopeFields';
import { DialogSelectField } from '../dialogs/DialogSelectField';
import { DialogStep } from '../dialogs/DialogStep';
import { UploadingOverlay } from '../UploadingOverlay';
import { CUST_CODE } from "@/lib/customer";

export interface MarksSchemaSectionProps {
  API_BASE: string;
  API_BASE1: string;
  yearCode: string;
  cycleCode: string;
  yearCycleSelector: React.ReactNode;
  variant?: 'page' | 'upload';
  orgId?: string;
  /** The page's selected cycle type, so the embedded form opens on it. */
  cycleTypeId?: string;
  /** Fired after a scheme uploads, so a host dialog can close and refresh. */
  onUploaded?: () => void;
}

/**
 * Marking scheme upload.
 *
 * variant 'upload' is the embedded form: only the subject picker and the upload
 * flow, for hosting inside another page's dialog. It then follows that page's
 * organization through orgId rather than offering its own selector, so both show
 * the same subjects.
 */
export const MarksSchemaSection: React.FC<MarksSchemaSectionProps> = ({ API_BASE, API_BASE1, yearCode, cycleCode, yearCycleSelector, variant = 'page', orgId, cycleTypeId, onUploaded }) => {
  const isUploadOnly = variant === 'upload';
  const [subjects, setSubjects] = React.useState<Subject[]>([]);
  const [selectedSubject, setSelectedSubject] = React.useState<Subject | null>(null);
  const [loadingSubjects, setLoadingSubjects] = React.useState(true);
  const [mdFile, setMdFile] = React.useState<File | null>(null);
  // True when the preview is a .md the user supplied themselves. Downloading it
  // back would just hand them their own file, so that button is only offered for
  // markdown the PDF conversion produced.
  const [isDirectMdUpload, setIsDirectMdUpload] = React.useState(false);
  const [previewContent, setPreviewContent] = React.useState<string>('');
  const [showPreviewDialog, setShowPreviewDialog] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [cards, setCards] = React.useState<MarksSchemaCard[]>([]);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const pdfRef = React.useRef<HTMLInputElement>(null);
  // Bulk mode: upload a folder whose .md files are named after subjects, and
  // update each matching subject in one pass.
  const [bulkFolderMode, setBulkFolderMode] = React.useState(false);
  // Ticked in the preview footer: upload the scheme only, leave the subject's
  // existing questions alone instead of posting to save-questions.
  const [skipSaveQuestions, setSkipSaveQuestions] = React.useState(false);
  // The generated (or uploaded) markdown can be corrected in the preview before
  // it is sent, so the draft is held separately until the user saves it.
  const [isEditingMd, setIsEditingMd] = React.useState(false);
  const [mdDraft, setMdDraft] = React.useState('');
  const [bulkUploading, setBulkUploading] = React.useState(false);
  const folderRef = React.useRef<HTMLInputElement>(null);

  // Upload type chooser dialog
  const [showUploadTypeDialog, setShowUploadTypeDialog] = React.useState(false);

  // PDF → API → MD flow states
  const [pdfFile, setPdfFile] = React.useState<File | null>(null);
  const [pdfProcessing, setPdfProcessing] = React.useState(false);
  const [pdfStep, setPdfStep] = React.useState<'idle' | 'processing' | 'preview'>('idle');

  const [organizations, setOrganizations] = React.useState<Organization[]>([]);
  const [selectedCustomer, setSelectedCustomer] = React.useState(CUST_CODE);
  const [selectedOrg, setSelectedOrg] = React.useState<string>('');
  const [loadingOrgs, setLoadingOrgs] = React.useState(true);

  // Embedded, the Year, cycle type and cycle are picked here (CycleScopeFields,
  // opening on the host page's selection) rather than inherited from a header.
  const [localScope, setLocalScope] = React.useState<CycleScope | null>(null);
  const localYearCode = localScope?.yearCode || '';
  const localCycleCode = localScope?.cycleCode || '';

  // What the subject fetch actually runs on: the picked values when embedded,
  // the host page's otherwise.
  const effectiveYearCode = isUploadOnly ? localYearCode : yearCode;
  const effectiveCycleCode = isUploadOnly ? localCycleCode : cycleCode;

  React.useEffect(() => {
    const fetchOrganizations = async () => {
      setLoadingOrgs(true);
      try {
        const orgRes = await axios.get(`${API_BASE1}/organization-details?CustCode=${selectedCustomer || CUST_CODE}`, {
          headers: { 'accept': '*/*' }
        });
        const orgData = orgRes.data?.data || [];
        setOrganizations(orgData);
        if (orgData.length > 0) setSelectedOrg(String(orgData[0].organizationid));
      } catch (error) {
        console.error('Error fetching organizations:', error);
        toast.error('Unable to load organizations. Please try again.');
      } finally {
        setLoadingOrgs(false);
      }
    };
    fetchOrganizations();
  }, [selectedCustomer]);

  // Embedded: the host page already has an organization chosen, so follow it
  // instead of defaulting to the first one in the list.
  React.useEffect(() => {
    if (orgId) setSelectedOrg(orgId);
  }, [orgId]);

  // fetchSubjects uses yearCode/cycleCode passed from the parent header dropdowns.
  const fetchSubjects = React.useCallback(async () => {
    setLoadingSubjects(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgCodeToSend = org ? org.organizationcode : '';

      if (!effectiveYearCode || !effectiveCycleCode) {
        setSubjects([]);
        setCards([]);
        return;
      }
      const userCode = (sessionStorage.getItem('userCode') || sessionStorage.getItem('username') || '').replace(/\x00/g, '');

      const res = await axios.get(`${API_BASE1}/get-subject-data`, {
        params: {
          orgCode: orgCodeToSend,
          custCode: selectedCustomer || CUST_CODE,
          yearCode: effectiveYearCode,
          cycleCode: effectiveCycleCode,
          userCode,
        },
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0' }
      });
      const data = res?.data;
      const arr = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
      const mapped: Subject[] = arr.map((item: any) => ({
        value: item.subjectcode || item.subjectCode || '',
        label: item.subjectname || item.subjectName || '',
        code: item.subjectcode || item.subjectCode || '',
        workspaceCount: Number(item.workspacecount ?? item.workspaceCount ?? 0),
        status: Number(item.status ?? 1),
        guidelinepath: item.guidelinepath ?? item.guidelinePath ?? null,
      }));
      setSubjects(mapped);
      setCards(mapped.filter(s => s.guidelinepath).map(s => ({
        subjectCode: s.code,
        subjectName: s.label,
        guidelinepath: s.guidelinepath as string,
      })));
    } catch (e) {
      toast.error('Unable to load subjects. Please try again.');
    } finally {
      setLoadingSubjects(false);
    }
  }, [selectedOrg, organizations, API_BASE1, effectiveYearCode, effectiveCycleCode, selectedCustomer]);

  React.useEffect(() => {
    if (selectedOrg && organizations.length > 0) fetchSubjects();
  }, [fetchSubjects, selectedOrg, organizations]);

  const refreshSubjects = async () => { await fetchSubjects(); };

  /**
   * Matches a .md file name to a subject.
   *
   * Files arrive named after the subject - "AEP04.md", "Broadcast Journalism.md",
   * or the repo's own "<name>.docx.md" - so both extensions are stripped and the
   * comparison ignores case, spaces and punctuation.
   */
  const matchSubjectForFile = (fileName: string) => {
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const base = fileName.replace(/\.md$/i, '').replace(/\.docx?$/i, '');
    const key = normalize(base);
    if (!key) return null;
    return subjects.find(s => normalize(s.code) === key)
      || subjects.find(s => normalize(s.label) === key)
      || null;
  };

  /**
   * Uploads every .md in the chosen folder against the subject its name points
   * at. Files that match nothing are reported rather than guessed at.
   */
  const handleBulkFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    if (folderRef.current) folderRef.current.value = '';
    if (picked.length === 0) return;

    const mdFiles = picked.filter(f => /\.md$/i.test(f.name));
    if (mdFiles.length === 0) {
      toast.error('The selected folder contains no Markdown (.md) files.');
      return;
    }

    const matched: { file: File; subject: Subject }[] = [];
    const unmatched: string[] = [];
    mdFiles.forEach(file => {
      const subject = matchSubjectForFile(file.name);
      if (subject) matched.push({ file, subject });
      else unmatched.push(file.name);
    });

    if (matched.length === 0) {
      toast.error(`No file name matched a subject in this year and cycle. Name each file after its subject, e.g. "${subjects[0]?.code ?? 'AEP04'}.md".`, { duration: 6000 });
      return;
    }

    // One upload carries at most MAX_BULK_SCHEME_FILES schemes; the rest are left
    // for a second folder rather than being sent.
    const overCap = matched.length - MAX_BULK_SCHEME_FILES;
    const toUpload = overCap > 0 ? matched.slice(0, MAX_BULK_SCHEME_FILES) : matched;
    if (overCap > 0) {
      toast.error(
        `Only ${MAX_BULK_SCHEME_FILES} marking schemes can be uploaded at once. The first ${MAX_BULK_SCHEME_FILES} will be uploaded and the remaining ${overCap} skipped.`,
        { duration: 6000 }
      );
    }

    setBulkUploading(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgcode = org ? org.organizationcode : (sessionStorage.getItem('orgCode') || 'ICME01');
      const failed: string[] = [];

      const custcode = selectedCustomer || CUST_CODE;
      const blank: string[] = [];
      const questionWarnings: string[] = [];
      let succeeded = 0;

      for (const { file, subject } of toUpload) {
        try {
          const text = await file.text();
          if (!text.trim() || text.trim().length < 10) {
            blank.push(file.name);
            continue;
          }

          const fd = new FormData();
          fd.append('orgcode', orgcode);
          fd.append('custcode', custcode);
          fd.append('subjectcode', subject.code);
          fd.append('file', file, file.name);
          await axios.post(`${API_BASE}/upload-marking-scheme`, fd, {
            headers: { 'Content-Type': 'multipart/form-data' }
          });
          succeeded++;

          // Same second step as the single-subject upload: the parsed questions
          // go to save-questions, and a parser failure only warns.
          try {
            const parsedQuestions = parseMarkdownToQuestions(text, subject.code);
            if (parsedQuestions && parsedQuestions.length > 0) {
              await axios.post(`${API_BASE1}/save-questions`, {
                custcode,
                orgcode,
                subjectCode: subject.code,
                questions: buildQuestionsPayload(parsedQuestions),
              }, { headers: { 'Content-Type': 'application/json', 'accept': '*/*' } });
            }
          } catch (parserErr) {
            console.error(`Questions could not be saved for ${subject.code}`, parserErr);
            questionWarnings.push(subject.code);
          }
        } catch (err) {
          console.error(`Failed to upload marking scheme for ${subject.code}`, err);
          failed.push(subject.code);
        }
      }

      if (succeeded > 0) toast.success(`${succeeded} marking scheme${succeeded === 1 ? '' : 's'} updated`);
      if (failed.length > 0) toast.error(`Unable to upload marking schemes for ${failed.length} subject${failed.length === 1 ? '' : 's'}: ${failed.join(', ')}`);
      if (blank.length > 0) toast.error(`Skipped ${blank.length} blank file${blank.length === 1 ? '' : 's'}: ${blank.slice(0, 5).join(', ')}${blank.length > 5 ? '...' : ''}`, { duration: 6000 });
      if (questionWarnings.length > 0) {
        toast.warning(`Marking schemes uploaded, but questions could not be saved for: ${questionWarnings.join(', ')}`, { duration: 6000 });
      }
      if (unmatched.length > 0) {
        toast.error(`Skipped ${unmatched.length} file${unmatched.length === 1 ? '' : 's'} with no matching subject: ${unmatched.slice(0, 5).join(', ')}${unmatched.length > 5 ? '...' : ''}`, { duration: 6000 });
      }
      await refreshSubjects();
      if (succeeded > 0) onUploaded?.();
    } finally {
      setBulkUploading(false);
    }
  };

  const handleOpenUploadDialog = () => {
    if (!selectedSubject) { toast.error('Select a subject first.'); return; }
    setPdfFile(null);
    setMdFile(null);
    setPreviewContent('');
    setIsDirectMdUpload(false);
    setPdfStep('idle');
    setShowUploadTypeDialog(true);
  };

  // USE CASE 1: PDF -> API -> .md preview
  const handlePdfSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (pdfRef.current) pdfRef.current.value = '';
    if (!f) return;
    const nameLower = f.name.toLowerCase();
    if (!nameLower.endsWith('.pdf') && !nameLower.endsWith('.doc') && !nameLower.endsWith('.docx')) { 
      toast.error('Only PDF and Word documents are allowed.'); 
      return; 
    }
    setPdfFile(f);
    setPdfStep('processing');
    setPdfProcessing(true);
    try {
      const fd = new FormData();
      fd.append('file', f, f.name);
      const baseUrl = import.meta.env.VITE_ICMEPRODUCT_API_BASE || 'https://ailevate-poc.excelsoftcorp.com/aiapps/ICME_OCR';
      const res = await axios.post(`${baseUrl}/convert-markscheme-to-md`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const mdContent: string =
        typeof res.data === 'string'
          ? res.data
          : (res.data?.content || res.data?.markdown || JSON.stringify(res.data, null, 2));

      if (!mdContent || mdContent.trim().length < 5) {
        toast.error('The conversion returned no content. Please try again or upload a Markdown (.md) file instead.');
        setPdfStep('idle');
        return;
      }
      setPreviewContent(mdContent);
      const blob = new Blob([mdContent], { type: 'text/markdown' });
      const syntheticMd = new File([blob], `${f.name.replace(/\.pdf$/i, '')}.md`, { type: 'text/markdown' });
      setMdFile(syntheticMd);
      setIsDirectMdUpload(false);
      setPdfStep('preview');
    } catch (err: any) {
      console.error('PDF to MD API failed:', err);
      toast.error(err?.response?.data?.message || 'Unable to convert the document. Please try again or upload a Markdown (.md) file instead.');
      setPdfStep('idle');
    } finally {
      setPdfProcessing(false);
    }
  };

  // USE CASE 2: Direct .md upload
  const handleMdSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.md')) { toast.error('Only Markdown (.md) files are allowed.'); return; }
    const text = await f.text();
    if (!text.trim() || text.trim().length < 10) {
      toast.error('The file is empty or too short. Add the marking scheme content and try again.');
      return;
    }
    setMdFile(f);
    setPreviewContent(text);
    setIsDirectMdUpload(true);
    setPdfStep('preview');
  };

  /**
   * Commits the edited markdown to the preview and rebuilds mdFile from it, so
   * the upload sends what is on screen rather than the original text.
   */
  const applyMdEdits = () => {
    if (!mdDraft.trim() || mdDraft.trim().length < 10) {
      toast.error('The content is empty or too short to save.');
      return;
    }
    const name = mdFile?.name || 'marking_scheme.md';
    setPreviewContent(mdDraft);
    setMdFile(new File([new Blob([mdDraft], { type: 'text/markdown' })], name, { type: 'text/markdown' }));
    setIsEditingMd(false);
    toast.success('Changes applied. Click Confirm & Save to upload the file.');
  };

  const handleSubmit = async () => {
    if (!mdFile || !selectedSubject) { toast.error('Select a subject and a file.'); return; }
    const text = await mdFile.text();
    if (!text.trim() || text.trim().length < 10) {
      toast.error('The file is empty and cannot be uploaded.');
      setShowPreviewDialog(false);
      setMdFile(null);
      return;
    }
    setUploading(true);
    try {
      const org = organizations.find(o => String(o.organizationid) === selectedOrg);
      const orgcode = org ? org.organizationcode : (sessionStorage.getItem('orgCode') || 'ICME01');
      const custcode = CUST_CODE;

      // 1. Upload Markdown to the marking scheme API
      const fd = new FormData();
      fd.append('orgcode', orgcode);
      fd.append('custcode', custcode);
      fd.append('subjectcode', selectedSubject.code);
      fd.append('file', mdFile, mdFile.name);
      await axios.post(`${API_BASE}/upload-marking-scheme`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      // 2. Parse Markdown to Question JSON format and POST to save-questions API,
      //    unless the user ticked "Skip saving questions" in the preview footer.
      if (!skipSaveQuestions) {
        try {
          const parsedQuestions = parseMarkdownToQuestions(text, selectedSubject.code);
          if (parsedQuestions && parsedQuestions.length > 0) {

            // Build the questions array expected by the save-questions endpoint
            const questionsPayload = buildQuestionsPayload(parsedQuestions);

            // Build final payload using values from the selected dropdowns
            const saveQuestionsPayload = {
              custcode,
              orgcode,
              subjectCode: selectedSubject.code,
              questions: questionsPayload,
            };

            // TODO: Uncomment original import-subject-data call once backend issue is resolved
            // const qFd = new FormData();
            // qFd.append('File', csvFile);
            // qFd.append('IsType', '1');
            // qFd.append('OrgCode', orgcode);
            // await axios.post(`${API_BASE1}/import-subject-data`, qFd, { headers: { 'Content-Type': 'multipart/form-data' } });

            // Call the new save-questions API
            await axios.post(`${API_BASE1}/save-questions`, saveQuestionsPayload, {
              headers: { 'Content-Type': 'application/json', 'accept': '*/*' }
            });

            toast.success(
              `${questionsPayload.length} question${questionsPayload.length > 1 ? 's' : ''} saved for ${selectedSubject.code}`,
              { duration: 4000 }
            );
          }
        } catch (parserErr: any) {
          console.error('Failed to parse/save questions from markdown', parserErr);
          const errMsg = parserErr?.response?.data?.message || parserErr?.message || 'Unknown error';
          toast.warning(`Marking scheme uploaded, but questions could not be saved: ${errMsg}`);
        }
      }

      toast.success(skipSaveQuestions
        ? 'Marking scheme uploaded. Questions were not changed.'
        : 'Marking scheme and questions uploaded');
      setShowUploadTypeDialog(false);
      setShowPreviewDialog(false);
      setMdFile(null);
      setPdfFile(null);
      setPdfStep('idle');
      setSelectedSubject(null);
      await refreshSubjects();
      // Hosted in a dialog: the upload is done, so close it rather than leaving
      // the form open behind the toast.
      onUploaded?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  // Upload marking scheme dialog: the step shown, where the scheme goes, and a
  // summary of the Markdown being previewed.
  const uploadStepIndex = pdfStep === 'idle' ? 0 : pdfStep === 'processing' ? 1 : 2;
  const uploadScopeParts = [
    selectedCustomer,
    organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationname,
    isUploadOnly ? (localScope?.yearName || localYearCode) : yearCode,
    isUploadOnly ? localScope?.cycleTypeName : undefined,
    isUploadOnly ? (localScope?.cycleName || localCycleCode) : cycleCode,
  ].filter(Boolean) as string[];
  const previewLines = previewContent ? previewContent.split('\n') : [];
  const previewWordCount = previewContent ? (previewContent.match(/\S+/g) || []).length : 0;
  const previewHeadingCount = previewLines.filter(line => /^#{1,6}\s/.test(line)).length;

  const resetUploadDialog = () => {
    setShowUploadTypeDialog(false);
    setSkipSaveQuestions(false);
    setIsEditingMd(false);
    setMdDraft('');
    setPdfFile(null);
    setMdFile(null);
    setPreviewContent('');
    setIsDirectMdUpload(false);
    setPdfStep('idle');
  };

  return (
    // Embedded, this sits in a dialog that does its own scrolling, so it must not
    // stretch or scroll on its own the way the full page does.
    <div className={isUploadOnly ? 'space-y-5' : 'space-y-6 flex flex-col flex-1 min-h-0'}>
      {/* Same overlay the rest of this dashboard uses, and above the dialog this
          form may be hosted in. */}
      {/* Converting and saving only ever happen inside the Upload marking scheme
          dialog, which shows its own progress - drawn here they sat behind it. */}
      {pdfProcessing && !showUploadTypeDialog && <UploadingOverlay text={`Converting ${pdfFile?.name || 'document'} to Markdown...`} />}
      {uploading && !showUploadTypeDialog && <UploadingOverlay text={selectedSubject ? `Uploading the marking scheme for ${selectedSubject.label}...` : 'Uploading file...'} />}
      {bulkUploading && <UploadingOverlay text="Uploading marking schemes..." />}

      {/* Header - the embedded form inherits its host page's selectors instead. */}
      {!isUploadOnly && (
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Marking Scheme</h2>
          <p className="text-sm text-gray-500 mt-0.5">Upload and manage marking schemes for each subject.</p>
        </div>
        <div className="flex items-end gap-3">
                    <div className="flex flex-col w-48">
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Select Customer</label>
            <select
              value={selectedCustomer}
              onChange={(e) => setSelectedCustomer(e.target.value)} 
              className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-[#2563eb] focus:ring-1 focus:ring-[#2563eb]/30 cursor-pointer text-gray-700 font-medium"
            >
              <option value={CUST_CODE}>{CUST_CODE}</option>
            </select>
          </div>
          <div className="flex flex-col w-48">
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Select Organization</label>
            <select
              value={selectedOrg}
              onChange={(e) => setSelectedOrg(e.target.value)}
              disabled={loadingOrgs}
              className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg bg-white shadow-sm focus:outline-none focus:border-[#2563eb] focus:ring-1 focus:ring-[#2563eb]/30 cursor-pointer text-gray-700 font-medium disabled:opacity-60"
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
          </div>
          {yearCycleSelector}
        </div>
      </div>
      )}

      {/* Upload Card - numbered steps and controls sized to match Import Subject. */}
      <div className={isUploadOnly ? 'flex flex-col gap-4' : 'bg-white rounded-xl border border-gray-200 p-6 space-y-4'}>
        {!isUploadOnly && <h3 className="text-sm font-semibold text-gray-700">Upload Marking Scheme</h3>}

        {/* Embedded: the scope is chosen here, since there is no page header to
            inherit it from. Subjects are re-read whenever any of it changes. */}
        {isUploadOnly && (
          <>
            <DialogStep
              step={1}
              title="Destination"
              description="Select the customer, organization, year and cycle for this scheme."
              done={!!localYearCode && !!localCycleCode}
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DialogSelectField label="Customer" value={selectedCustomer} onChange={setSelectedCustomer}>
                    <option value={CUST_CODE}>{CUST_CODE}</option>
                  </DialogSelectField>
                  <DialogSelectField
                    label="Organization"
                    value={selectedOrg}
                    onChange={setSelectedOrg}
                    disabled={loadingOrgs || organizations.length === 0}
                  >
                    {loadingOrgs ? (
                      <option value="">Loading organizations...</option>
                    ) : organizations.length > 0 ? (
                      organizations.map(org => (
                        <option key={org.organizationid} value={org.organizationid}>{org.organizationname}</option>
                      ))
                    ) : (
                      <option value="">No organizations found</option>
                    )}
                  </DialogSelectField>
                </div>
                {/* Year · Select cycle · Cycle configuration - same choice as the
                    page; opens on the page's current selection. */}
                <CycleScopeFields
                  apiBase={API_BASE1}
                  orgCode={organizations.find(o => String(o.organizationid) === selectedOrg)?.organizationcode || ''}
                  custCode={selectedCustomer}
                  initialYearCode={yearCode}
                  initialCycleTypeId={cycleTypeId}
                  initialCycleCode={cycleCode}
                  onChange={setLocalScope}
                />
              </div>
            </DialogStep>
          </>
        )}

        {/* This whole block (subject/toggle, upload trigger, status message) is
            shared with the full Marks Schema page (`!isUploadOnly`), so each
            piece branches on isUploadOnly - the page variant's markup below is
            byte-for-byte what it was before; only the modal variant is redesigned. */}
        {isUploadOnly ? (
          <DialogStep
            step={2}
            title="Subject & Upload Mode"
            description="Select a subject, or upload a folder to update several subjects."
            done={bulkFolderMode || !!selectedSubject}
          >

            {!bulkFolderMode && (
              <div className="relative mb-3">
                <select
                  value={selectedSubject?.code || ''}
                  onChange={e => { const s = subjects.find(s => s.code === e.target.value) || null; setSelectedSubject(s); }}
                  className="w-full px-3 py-2.5 pr-9 text-sm border border-gray-200 rounded-lg bg-white hover:border-gray-300 focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15 transition-colors appearance-none cursor-pointer text-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={loadingSubjects}
                >
                  <option value="">{loadingSubjects ? 'Loading subjects...' : 'Select a subject'}</option>
                  {subjects.map((s, idx) => (
                    <option key={`${s.code}-${idx}`} value={s.code}>{s.label} ({s.code})</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              </div>
            )}

            {/* Same bulkFolderMode boolean and onChange as before - moved below
                the select and restyled as a switch row instead of floating
                beside the "Select Subject" label. */}
            <label className="flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg border border-gray-200 bg-gray-50/60 cursor-pointer select-none">
              <span>
                <span className="block text-sm font-medium text-gray-700">Upload a folder of schemes</span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {bulkFolderMode ? 'Each file is matched to a subject by its file name.' : 'Off: upload one scheme for the subject selected above.'}
                </span>
              </span>
              <span className="relative inline-flex items-center shrink-0 mt-0.5">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={bulkFolderMode}
                  checked={bulkFolderMode}
                  onChange={(e) => setBulkFolderMode(e.target.checked)}
                  className="sr-only peer"
                />
                <span className="w-9 h-5 rounded-full bg-gray-300 peer-checked:bg-[#2563eb] transition-colors" />
                <span className="absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
              </span>
            </label>

            {bulkFolderMode && (
              <p className="mt-2 text-xs text-gray-500 px-0.5">
                Each <strong>.md</strong> file updates the subject whose code or name matches its file name,
                so no single subject is needed.
                Up to {MAX_BULK_SCHEME_FILES} schemes per upload.
              </p>
            )}
          </DialogStep>
        ) : (
          <div className="relative group">
            <div className="flex items-center justify-between gap-3 mb-3">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#2563eb]/10 text-[#2563eb] flex items-center justify-center text-[10px]">1</span>
                Select Subject
              </p>
              {/* Bulk route: one folder of .md files, each named after its subject. */}
              <label className="flex items-center gap-2 text-xs font-medium text-gray-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bulkFolderMode}
                  onChange={(e) => setBulkFolderMode(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-[#2563eb] accent-[#2563eb] cursor-pointer"
                />
                Upload a folder of schemes
              </label>
            </div>
            {bulkFolderMode ? (
              <p className="px-4 py-3 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 text-xs text-gray-500">
                Each <strong>.md</strong> file updates the subject whose code or name matches its file name,
                so no single subject is needed.
                Up to {MAX_BULK_SCHEME_FILES} schemes per upload.
              </p>
            ) : (
              <div className="relative">
                <select
                  value={selectedSubject?.code || ''}
                  onChange={e => { const s = subjects.find(s => s.code === e.target.value) || null; setSelectedSubject(s); }}
                  className="w-full px-4 py-3 pr-10 text-sm border-2 border-gray-100 rounded-xl bg-white shadow-sm hover:border-[#2563eb]/50 focus:outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all appearance-none cursor-pointer text-gray-700 font-medium disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={loadingSubjects}
                >
                  <option value="">{loadingSubjects ? 'Loading subjects...' : 'Select a subject'}</option>
                  {subjects.map((s, idx) => (
                    <option key={`${s.code}-${idx}`} value={s.code}>{s.label} ({s.code})</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none group-hover:text-[#2563eb] transition-colors" />
              </div>
            )}
          </div>
        )}

        {isUploadOnly ? (
          <DialogStep
            step={3}
            title="Upload File"
            description={bulkFolderMode ? 'Choose a folder of .md files, one per subject.' : 'Upload the marking scheme as a PDF, Word or Markdown file.'}
          >
            {/* This card opens the existing "Choose upload method" dialog
                (AI Auto-Convert / Direct Upload) rather than a native file
                input directly - that nested flow is unchanged and out of
                scope for this UI-only pass. */}
            {bulkFolderMode ? (
              <>
                <input
                  ref={folderRef}
                  type="file"
                  multiple
                  accept=".md"
                  className="hidden"
                  onChange={handleBulkFolderSelect}
                  {...({ webkitdirectory: '', directory: '' } as any)}
                />
                <button
                  onClick={() => folderRef.current?.click()}
                  disabled={bulkUploading || loadingSubjects || subjects.length === 0}
                  aria-disabled={bulkUploading || loadingSubjects || subjects.length === 0}
                  className={`w-full border-2 border-dashed rounded-[10px] px-4 py-6 text-center transition-colors ${
                    bulkUploading || loadingSubjects || subjects.length === 0
                      ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                      : 'border-gray-300 bg-gray-50 hover:border-[#2563eb]/50 hover:bg-blue-50/30 cursor-pointer'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center mx-auto">
                    <FolderOpen className="w-5 h-5 text-[#2563eb]" />
                  </div>
                  <p className="text-sm font-medium text-gray-700 mt-2.5">
                    {bulkUploading ? 'Uploading...' : 'Click to choose a folder'}
                  </p>
                  <div className="flex items-center justify-center gap-1.5 mt-2">
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">MD</span>
                  </div>
                </button>
              </>
            ) : (
              <button
                onClick={handleOpenUploadDialog}
                disabled={!selectedSubject}
                aria-disabled={!selectedSubject}
                className={`w-full border-2 border-dashed rounded-[10px] px-4 py-6 text-center transition-colors ${
                  !selectedSubject
                    ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                    : 'border-gray-300 bg-gray-50 hover:border-[#2563eb]/50 hover:bg-blue-50/30 cursor-pointer'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center mx-auto">
                  {!selectedSubject ? <Lock className="w-5 h-5 text-gray-400" /> : <Upload className="w-5 h-5 text-[#2563eb]" />}
                </div>
                <p className="text-sm font-medium text-gray-700 mt-2.5">
                  {!selectedSubject ? 'Select a subject to enable upload' : 'Click to upload'}
                </p>
                {selectedSubject && (
                  <div className="flex items-center justify-center gap-1.5 mt-2">
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">PDF</span>
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">DOCX</span>
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">MD</span>
                  </div>
                )}
              </button>
            )}
          </DialogStep>
        ) : (
          <div>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3 flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#2563eb]/10 text-[#2563eb] flex items-center justify-center text-[10px]">2</span>
              Upload File
            </p>
            {bulkFolderMode ? (
              <>
                <input
                  ref={folderRef}
                  type="file"
                  multiple
                  accept=".md"
                  className="hidden"
                  onChange={handleBulkFolderSelect}
                  {...({ webkitdirectory: '', directory: '' } as any)}
                />
                <button
                  onClick={() => folderRef.current?.click()}
                  disabled={bulkUploading || loadingSubjects || subjects.length === 0}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl transition-all shadow-sm bg-[#2563eb] text-white hover:bg-blue-600 disabled:bg-gray-100 disabled:text-gray-400 disabled:shadow-none disabled:cursor-not-allowed"
                >
                  <FolderOpen className="w-4 h-4" />
                  {bulkUploading ? 'Uploading...' : 'Choose Folder'}
                </button>
              </>
            ) : (
              <button
                onClick={handleOpenUploadDialog}
                disabled={!selectedSubject}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl transition-all shadow-sm bg-[#2563eb] text-white hover:bg-blue-600 disabled:bg-gray-100 disabled:text-gray-400 disabled:shadow-none disabled:cursor-not-allowed"
              >
                <Upload className="w-4 h-4" />
                Upload Marking Scheme
              </button>
            )}
          </div>
        )}
        {isUploadOnly ? (
          bulkFolderMode ? (
            <div role="status" className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-blue-50 text-blue-700 text-[13px]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {loadingSubjects
                  ? 'Loading subjects...'
                  : subjects.length === 0
                    ? 'No subjects available. Select a customer, organization, year and cycle first.'
                    : `Choose the folder that contains your .md files. ${subjects.length} subject${subjects.length === 1 ? ' is' : 's are'} available for matching.`}
              </span>
            </div>
          ) : !selectedSubject ? (
            <div role="status" className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-gray-50 text-gray-600 text-[13px]">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-gray-400" />
              <span>Select a subject to continue.</span>
            </div>
          ) : cards.some(c => c.subjectCode === selectedSubject.code) ? (
            <div role="alert" className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 text-amber-700 text-[13px] font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span><strong>{selectedSubject.label}</strong> already has a marking scheme. Uploading will replace it.</span>
            </div>
          ) : (
            <div role="status" className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-teal-50 text-teal-700 text-[13px]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Ready to upload for <strong>{selectedSubject.label}</strong>.</span>
            </div>
          )
        ) : (
          bulkFolderMode ? (
            <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5">
              {loadingSubjects
                ? 'Loading subjects...'
                : subjects.length === 0
                  ? 'No subjects available. Select a customer, organization, year and cycle first.'
                  : `Choose the folder that contains your .md files. ${subjects.length} subject${subjects.length === 1 ? ' is' : 's are'} available for matching.`}
            </p>
          ) : !selectedSubject ? (
            <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5">
              Select a subject to continue.
            </p>
          ) : cards.some(c => c.subjectCode === selectedSubject.code) ? (
            <p className="text-xs text-amber-700 font-medium bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span><strong>{selectedSubject.label}</strong> already has a marking scheme. Uploading will replace it.</span>
            </p>
          ) : (
            <p className="text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2.5 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Ready to upload for <strong>{selectedSubject.label}</strong>.</span>
            </p>
          )
        )}
      </div>

      {/* Upload Type Chooser + Flow Dialog - Choose -> Process -> Preview. One
          fixed, roomy size for every step (it used to resize from step to step),
          with the editor taking most of it on Preview. Handlers are unchanged. */}
      <Dialog open={showUploadTypeDialog} onOpenChange={() => { }}>
        <DialogContent
          className="max-w-none w-[min(1120px,calc(100vw-32px))] h-[min(820px,calc(100vh-32px))] flex flex-col gap-0 p-0 overflow-hidden bg-white border border-gray-200 shadow-2xl sm:rounded-2xl"
          onInteractOutside={e => e.preventDefault()}
        >
          {/* Header - where the scheme goes, as chips, with the subject highlighted. */}
          <div className="flex items-start justify-between gap-4 px-7 py-5 border-b border-gray-200 bg-gradient-to-r from-blue-50/80 via-white to-white shrink-0">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#2563eb] flex items-center justify-center shrink-0 shadow-md shadow-blue-500/25">
                <Upload className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-[19px] font-semibold text-gray-900 leading-tight">Upload Marking Scheme</DialogTitle>
                <DialogDescription asChild>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-gray-500">
                    {uploadScopeParts.map((part, i) => (
                      <KeyedFragment key={`${part}-${i}`}>
                        {i > 0 && <ChevronRight className="w-3 h-3 text-gray-300 shrink-0" aria-hidden />}
                        <span className="px-2 py-0.5 rounded-md bg-white border border-gray-200 text-gray-600 font-medium">{part}</span>
                      </KeyedFragment>
                    ))}
                    {selectedSubject && (
                      <span className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#2563eb] font-semibold">
                        <BookOpen className="w-3 h-3" aria-hidden />
                        {selectedSubject.label}
                      </span>
                    )}
                  </div>
                </DialogDescription>
              </div>
            </div>
            <button
              onClick={resetUploadDialog}
              disabled={uploading || pdfProcessing}
              aria-label="Close"
              className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Overwrite warning - same condition as before. */}
          {selectedSubject && cards.some(c => c.subjectCode === selectedSubject.code) && (
            <div role="status" className="flex items-start gap-2 px-7 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-800 text-[13px] shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span><strong className="font-semibold">{selectedSubject.label}</strong> already has a marking scheme. Uploading will replace it.</span>
            </div>
          )}

          {/* Step indicator - label and a one-line hint beside each step, with the
              connector filling in as steps complete. */}
          <div className="px-7 py-4 border-b border-gray-200 bg-gray-50/70 shrink-0">
            <ol className="flex items-center gap-3 max-w-[820px] mx-auto">
              {[
                { label: 'Choose', hint: 'Choose an upload method' },
                // A .md upload goes straight to Preview - nothing to convert.
                { label: 'Process', hint: isDirectMdUpload && pdfStep === 'preview' ? 'Not needed for .md files' : 'AI converts to Markdown' },
                { label: 'Preview', hint: 'Review, edit and save' },
              ].map((s, i) => {
                const done = i < uploadStepIndex
                const active = i === uploadStepIndex
                return (
                  <KeyedFragment key={s.label}>
                    {i > 0 && (
                      <li role="presentation" className={`flex-1 h-0.5 min-w-[24px] rounded-full transition-colors duration-500 ${i <= uploadStepIndex ? 'bg-[#2563eb]' : 'bg-gray-200'}`} />
                    )}
                    <li aria-current={active ? 'step' : undefined} className="flex items-center gap-2.5 shrink-0">
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300 ${
                        done ? 'bg-[#2563eb] text-white shadow-sm'
                          : active ? 'bg-white text-[#2563eb] border-2 border-[#2563eb] ring-4 ring-blue-100'
                          : 'bg-white text-gray-400 border border-gray-200'
                      }`}>
                        {done ? <Check className="w-4 h-4" /> : i + 1}
                      </span>
                      <span className="flex flex-col leading-tight">
                        <span className={`text-[13px] font-semibold ${active ? 'text-[#2563eb]' : done ? 'text-gray-900' : 'text-gray-400'}`}>{s.label}</span>
                        <span className="text-[11px] text-gray-400 whitespace-nowrap">{s.hint}</span>
                      </span>
                    </li>
                  </KeyedFragment>
                )
              })}
            </ol>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto px-7 py-6 bg-white">
            {/* Step 1: Choose upload type */}
            {pdfStep === 'idle' && (
              <div className="flex-1 flex flex-col justify-center gap-7 w-full max-w-[940px] mx-auto">
                <div className="text-center">
                  <h3 className="text-[18px] font-semibold text-gray-900">How would you like to add the marking scheme?</h3>
                  <p className="text-[13px] text-gray-500 mt-1.5">
                    Either way, you can review and edit the Markdown before it is saved{selectedSubject ? <> for <strong className="font-semibold text-gray-700">{selectedSubject.label}</strong></> : null}.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {[
                    {
                      key: 'document',
                      onClick: () => pdfRef.current?.click(),
                      Icon: FileSpreadsheet,
                      title: 'Upload Document',
                      text: 'Upload a Word document and AI will convert it to structured Markdown automatically.',
                      badge: <><Sparkles className="w-3 h-3" /> AI Auto-Convert</>,
                      steps: ['Choose a .doc or .docx file', 'AI converts it to Markdown', 'Review, edit and save'],
                      types: ['DOC', 'DOCX'],
                      tone: {
                        card: 'hover:border-orange-300 focus-visible:ring-orange-500/20 focus-visible:border-orange-400',
                        tile: 'bg-orange-50 group-hover:bg-orange-100',
                        icon: 'text-orange-600',
                        badge: 'bg-orange-50 text-orange-700 border-orange-200',
                        num: 'bg-orange-50 text-orange-700',
                        cta: 'text-orange-600',
                      },
                    },
                    {
                      key: 'markdown',
                      onClick: () => fileRef.current?.click(),
                      Icon: BookOpen,
                      title: 'Upload .md File',
                      text: 'Already have the marking scheme in Markdown? Upload it directly and skip AI conversion.',
                      badge: <>Direct Upload</>,
                      steps: ['Choose a .md file', 'No conversion needed', 'Review, edit and save'],
                      types: ['MD'],
                      tone: {
                        card: 'hover:border-teal-300 focus-visible:ring-teal-500/20 focus-visible:border-teal-400',
                        tile: 'bg-teal-50 group-hover:bg-teal-100',
                        icon: 'text-teal-600',
                        badge: 'bg-teal-50 text-teal-700 border-teal-200',
                        num: 'bg-teal-50 text-teal-700',
                        cta: 'text-teal-600',
                      },
                    },
                  ].map(option => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={option.onClick}
                      className={`group relative flex flex-col text-left rounded-2xl border-2 border-gray-200 bg-white p-6 hover:shadow-lg hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 transition-all duration-200 ${option.tone.card}`}
                    >
                      <span className={`absolute top-5 right-5 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${option.tone.badge}`}>
                        {option.badge}
                      </span>
                      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-colors duration-200 ${option.tone.tile}`}>
                        <option.Icon className={`w-7 h-7 ${option.tone.icon}`} />
                      </div>
                      <p className="mt-5 text-[16px] font-semibold text-gray-900">{option.title}</p>
                      <p className="mt-1.5 text-[13px] text-gray-500 leading-relaxed">{option.text}</p>
                      <ol className="mt-5 space-y-2.5">
                        {option.steps.map((step, i) => (
                          <li key={step} className="flex items-center gap-2.5 text-[12.5px] text-gray-600">
                            <span className={`w-5 h-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 ${option.tone.num}`}>{i + 1}</span>
                            {step}
                          </li>
                        ))}
                      </ol>
                      <div className="mt-auto pt-6">
                        <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
                          <span className="flex items-center gap-1.5">
                            {option.types.map(type => (
                              <span key={type} className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">{type}</span>
                            ))}
                          </span>
                          <span className={`inline-flex items-center gap-1 text-[13px] font-semibold transition-all group-hover:gap-2 ${option.tone.cta}`}>
                            Choose File <ChevronRight className="w-4 h-4" />
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 2: converting - shown here, inside the dialog. (The page-level
                overlay used to sit behind this dialog, leaving this step blank.) */}
            {pdfStep === 'processing' && (
              <div className="flex-1 flex items-center justify-center">
                <div role="status" aria-live="polite" className="w-full max-w-[520px] text-center">
                  <div className="relative w-20 h-20 mx-auto">
                    <div className="absolute inset-0 rounded-full border-4 border-blue-100" />
                    <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#2563eb] border-r-[#2563eb] animate-spin" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Sparkles className="w-7 h-7 text-[#2563eb]" />
                    </div>
                  </div>
                  <h3 className="mt-6 text-[18px] font-semibold text-gray-900">Converting to Markdown...</h3>
                  <p className="mt-1.5 text-[13px] text-gray-500 leading-relaxed">
                    The AI is reading your document and structuring its questions and marks. The preview opens automatically when it is ready.
                  </p>
                  {pdfFile && (
                    <div className="mt-6 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-left">
                      <div className="w-9 h-9 rounded-lg bg-orange-50 flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-5 h-5 text-orange-600" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-gray-800 truncate">{pdfFile.name}</p>
                        <p className="text-[11px] text-gray-500">
                          {pdfFile.size >= 1024 * 1024 ? `${(pdfFile.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(pdfFile.size / 1024))} KB`}
                        </p>
                      </div>
                      <Loader2 className="w-4 h-4 text-[#2563eb] animate-spin shrink-0" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Step 3: Preview - editor plus a summary panel. */}
            {pdfStep === 'preview' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_270px] gap-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="min-h-[360px] lg:min-h-0 flex flex-col bg-[#0d1117] rounded-xl border border-slate-700 shadow-xl overflow-hidden">
                  {/* Editor toolbar - the .md is editable here before it is uploaded */}
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#161b22] border-b border-slate-700 shrink-0">
                    <p className="flex items-center gap-2 text-[12px] font-mono text-slate-400 min-w-0">
                      <span className="flex items-center gap-1.5 shrink-0" aria-hidden>
                        <span className="w-2.5 h-2.5 rounded-full bg-red-400/70" />
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400/70" />
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" />
                      </span>
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0 ml-2" />
                      <span className="truncate">{mdFile?.name || 'marking_scheme.md'}</span>
                      {isEditingMd && <span className="text-amber-400 font-semibold shrink-0">&bull; editing</span>}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isEditingMd ? (
                        <button
                          onClick={() => { setMdDraft(previewContent); setIsEditingMd(true); }}
                          disabled={uploading || !previewContent}
                          className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-slate-600 text-[12px] font-semibold text-slate-300 hover:border-teal-500 hover:text-teal-300 hover:bg-teal-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => { setIsEditingMd(false); setMdDraft(''); }}
                            disabled={uploading}
                            className="h-8 px-3 inline-flex items-center rounded-md border border-slate-600 text-[12px] font-medium text-slate-300 hover:bg-slate-700/50 transition-colors disabled:opacity-40"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={applyMdEdits}
                            disabled={uploading || mdDraft === previewContent}
                            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md bg-teal-500 text-[12px] font-bold text-white hover:bg-teal-400 transition-colors disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Save
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Editor content - line numbers, with headings and list items tinted. */}
                  {isEditingMd ? (
                    <textarea
                      value={mdDraft}
                      onChange={e => setMdDraft(e.target.value)}
                      spellCheck={false}
                      aria-label="Marking scheme Markdown"
                      className="flex-1 min-h-0 overflow-y-auto scrollbar-slim bg-[#0d1117] p-5 font-mono text-[13px] leading-relaxed text-slate-200 resize-none border-0 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-500/40 selection:bg-teal-500/30"
                    />
                  ) : (
                    <div className="flex-1 min-h-0 overflow-auto scrollbar-slim py-4 font-mono text-[13px] leading-relaxed selection:bg-teal-500/30">
                      {previewContent ? (
                        <table className="w-full border-collapse">
                          <tbody>
                            {previewLines.map((line, i) => (
                              <tr key={i} className="align-top hover:bg-white/[0.03]">
                                <td className="select-none w-14 pl-4 pr-4 text-right text-slate-600 tabular-nums">{i + 1}</td>
                                <td className={`pr-5 whitespace-pre-wrap break-words ${
                                  /^#{1,6}\s/.test(line) ? 'text-sky-300 font-semibold'
                                    : /^\s*([-*+]|\d+[.)])\s/.test(line) ? 'text-slate-200'
                                    : 'text-slate-400'
                                }`}>{line || ' '}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="px-5 text-slate-500">No content generated.</p>
                      )}
                    </div>
                  )}
                </div>

                <aside className="flex flex-col gap-4 min-h-0 lg:overflow-y-auto">
                  <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Summary</p>
                    <dl className="mt-3 space-y-2.5 text-[13px]">
                      {[
                        ['Source', isDirectMdUpload ? 'Uploaded .md file' : 'Converted from Word'],
                        ['File', mdFile?.name || 'marking_scheme.md'],
                        ['Headings', String(previewHeadingCount)],
                        ['Lines', String(previewLines.length)],
                        ['Words', String(previewWordCount)],
                      ].map(([label, value]) => (
                        <div key={label} className="flex items-start justify-between gap-3">
                          <dt className="text-gray-500 shrink-0">{label}</dt>
                          <dd className="font-semibold text-gray-800 text-right break-all">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-[12.5px] leading-relaxed">
                    <p className="flex items-center gap-1.5 font-semibold text-blue-900">
                      <Info className="w-4 h-4" /> Before You Save
                    </p>
                    <p className="mt-1.5 text-blue-800/90">
                      Check each question and its marks. Use <strong>Edit</strong> to fix any errors{isDirectMdUpload ? '' : ', or download the .md file to keep a copy'}.
                    </p>
                  </div>
                </aside>
              </div>
            )}
          </div>

          {/* Footer - Choose and Process: where you are, plus Cancel (disabled while
              converting, as before). */}
          {(pdfStep === 'idle' || pdfStep === 'processing') && (
            <div className="flex items-center justify-between gap-4 px-7 py-4 bg-gray-50/70 border-t border-gray-200 shrink-0">
              <p className="text-xs text-gray-500">
                {pdfStep === 'idle' ? 'Step 1 of 3 · Choose an upload method' : 'Step 2 of 3 · Converting your document'}
              </p>
              <button
                onClick={resetUploadDialog}
                disabled={uploading || pdfProcessing}
                className="px-5 py-2.5 text-sm font-semibold rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Footer - Preview */}
          {pdfStep === 'preview' && (
            <div className="flex flex-wrap items-center justify-between gap-4 px-7 py-4 bg-white border-t border-gray-200 shrink-0 shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.06)] z-10">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <label className="flex items-center gap-2 text-[13px] font-medium text-gray-700 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={skipSaveQuestions}
                    onChange={e => setSkipSaveQuestions(e.target.checked)}
                    disabled={uploading}
                    className="w-4 h-4 rounded border-gray-300 text-[#2563eb] accent-[#2563eb] cursor-pointer disabled:cursor-not-allowed"
                  />
                  Skip saving questions
                </label>
                <p className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap px-2.5 py-1 rounded-full border ${
                  isEditingMd ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-teal-50 text-teal-700 border-teal-200'
                }`}>
                  {isEditingMd ? <Edit2 className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  {isEditingMd
                    ? 'Save or cancel your edits to continue'
                    : skipSaveQuestions ? 'Scheme only, questions unchanged' : 'Scheme ready to save'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {/* Only the converted markdown is worth downloading; a .md the user
                    uploaded themselves would just be handed straight back. */}
                {!isDirectMdUpload && (
                <button
                  onClick={() => {
                    if (!previewContent) return;
                    const blob = new Blob([previewContent], { type: 'text/markdown' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = mdFile?.name || 'marking_scheme.md';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  }}
                  disabled={uploading || isEditingMd}
                  className="px-4 py-2.5 text-sm font-semibold rounded-xl border border-teal-200 text-teal-700 bg-teal-50 hover:bg-teal-100 disabled:opacity-50 transition-all shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" /> Download .md
                </button>
                )}
                <button
                  onClick={resetUploadDialog}
                  disabled={uploading}
                  className="px-5 py-2.5 text-sm font-semibold rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50 transition-all shadow-sm whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={uploading || isEditingMd}
                  className="px-6 py-2.5 text-sm font-bold rounded-xl bg-gradient-to-r from-teal-600 to-teal-500 text-white hover:from-teal-700 hover:to-teal-600 disabled:opacity-50 inline-flex items-center gap-2 shadow-md hover:shadow-lg hover:shadow-teal-500/20 transition-all whitespace-nowrap"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm & Save
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Hidden file inputs */}
      <input ref={pdfRef} type="file" accept=".doc,.docx" className="hidden" onChange={handlePdfSelect} />
      <input ref={fileRef} type="file" accept=".md" className="hidden" onChange={handleMdSelect} />

      {/* View Card Dialog */}
    </div>
  );
};
