import React from 'react';
import { Loader2, X, Save, Edit2, FileText } from "lucide-react";
import { toast } from "sonner";
import axios from 'axios';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

import { API_BASE } from '../../constants';
import type { MarksSchemaCard } from '../../types';
import { buildSchemeFileUrl } from '../../utils/markingScheme';
import { CUST_CODE } from "@/lib/customer";

export interface MarkingSchemePreviewDialogProps {
  card: MarksSchemaCard | null;
  orgCode: string;
  onClose: () => void;
  onSaved?: () => void;
}

/**
 * Reads a subject's marking scheme and lets it be edited in place.
 *
 * The file is read straight from the repo, and saving reuses the upload
 * endpoint - it takes a file, so the edited text is wrapped back into a .md
 * under the original filename.
 */
export const MarkingSchemePreviewDialog: React.FC<MarkingSchemePreviewDialogProps> = ({ card, orgCode, onClose, onSaved }) => {
  const [content, setContent] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [isEditing, setIsEditing] = React.useState(false);
  const [editedContent, setEditedContent] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const hasUnsavedEdits = isEditing && editedContent !== content;
  // The scheme's file name, shown in the header (the path is stored Windows-style).
  const schemeFileName = card ? (String(card.guidelinepath ?? '').split(/[\\/]/).pop() || '') : '';

  React.useEffect(() => {
    if (!card) return;
    let cancelled = false;
    setContent('');
    setEditedContent('');
    setIsEditing(false);
    setConfirmDiscard(false);
    setLoading(true);

    const load = async () => {
      try {
        // Read the file straight from the repo. get-marking-scheme answers the
        // same content but without CORS headers, so the browser blocks it.
        // A "simple" GET: no Cache-Control (or any other non-safelisted)
        // request header, so the browser sends no CORS preflight and the repo
        // only has to answer with Access-Control-Allow-Origin. The `_`
        // timestamp still keeps a cached copy from being shown after a save;
        // IIS ignores the query string for a static file.
        const res = await axios.get(buildSchemeFileUrl(card.guidelinepath), {
          responseType: 'text',
          headers: { 'Accept': 'text/markdown, text/plain, */*' },
          params: { _: Date.now() },
        });
        if (!cancelled) setContent(res.data || 'No content available.');
      } catch {
        if (!cancelled) setContent('Unable to load the marking scheme. Please contact your administrator.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [card]);

  const requestClose = (force = false) => {
    if (!force && hasUnsavedEdits) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  const handleSave = async () => {
    if (!card) return;
    setSaving(true);
    try {
      const fileName = String(card.guidelinepath).split(/[\\/]/).pop() || `${card.subjectCode}.md`;
      const fd = new FormData();
      fd.append('orgcode', orgCode || sessionStorage.getItem('orgCode') || 'ICME01');
      fd.append('custcode', CUST_CODE);
      fd.append('subjectcode', card.subjectCode);
      fd.append('file', new File([editedContent], fileName, { type: 'text/markdown' }), fileName);
      await axios.post(`${API_BASE}/upload-marking-scheme`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      // Reopening should show what was just saved, without refetching.
      setContent(editedContent);
      setIsEditing(false);
      toast.success('Marking scheme saved');
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Unable to save the marking scheme. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!card} onOpenChange={() => { }}>
      <DialogContent
        className="flex flex-col overflow-hidden"
        style={{ maxWidth: '1100px', width: '95vw', height: '90vh', maxHeight: '90vh' }}
        onInteractOutside={e => e.preventDefault()}
      >
        <DialogHeader className="space-y-0 border-b border-gray-100 pb-4">
          <div className="flex items-start justify-between gap-4">
            {/* Icon tile, "Marking Scheme" eyebrow, the subject as the title,
                then chips for the subject code, the scheme file and edit mode. */}
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm shadow-blue-200">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">Marking Scheme</p>
                <DialogTitle className="mt-0.5 truncate text-lg font-semibold leading-tight tracking-normal text-gray-900" title={card?.subjectName}>
                  {card?.subjectName}
                </DialogTitle>
                <DialogDescription asChild>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-gray-500">
                      Subject code
                      <span className="font-mono font-semibold text-gray-800">{card?.subjectCode}</span>
                    </span>
                    {schemeFileName && (
                      <span
                        className="inline-flex min-w-0 max-w-[26rem] items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2 py-0.5 text-gray-600"
                        title={schemeFileName}
                      >
                        <FileText className="h-3 w-3 shrink-0 text-gray-400" />
                        <span className="truncate">{schemeFileName}</span>
                      </span>
                    )}
                    {isEditing && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
                        <Edit2 className="h-3 w-3" />
                        Editing
                      </span>
                    )}
                  </div>
                </DialogDescription>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!loading && !isEditing && (
                <button
                  onClick={() => { setEditedContent(content); setIsEditing(true); }}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:border-[#2563eb] hover:text-[#2563eb] hover:bg-blue-50 transition-colors"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Edit
                </button>
              )}
              {isEditing && (
                <>
                  <button
                    onClick={() => { setIsEditing(false); setEditedContent(''); }}
                    disabled={saving}
                    className="h-8 px-3 inline-flex items-center rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving || editedContent === content}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] text-xs font-semibold text-white hover:bg-blue-600 transition-colors disabled:bg-gray-100 disabled:text-gray-400"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                </>
              )}
              <div className="relative group">
                <button
                  onClick={() => requestClose()}
                  aria-label="Close"
                  disabled={saving}
                  className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-600 hover:border-red-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
                <span className="absolute -bottom-7 right-0 bg-gray-800 text-white text-xs rounded px-2 py-0.5 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">Close</span>
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Closing on top of a part-finished edit would lose it silently. */}
        {confirmDiscard && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <p className="text-xs text-amber-800 font-medium">Close without saving your changes?</p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setConfirmDiscard(false)}
                className="h-7 px-2.5 rounded-md border border-amber-300 bg-white text-xs font-medium text-amber-800 hover:bg-amber-100 transition-colors"
              >
                Keep Editing
              </button>
              <button
                onClick={() => requestClose(true)}
                className="h-7 px-2.5 rounded-md bg-red-600 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* min-h-0 is what lets these scroll inside the flex column rather than
            stretching the dialog past its height. */}
        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center gap-2 text-gray-400 bg-gray-50 rounded-lg border border-gray-200">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading...
          </div>
        ) : isEditing ? (
          <textarea
            value={editedContent}
            onChange={(e) => setEditedContent(e.target.value)}
            spellCheck={false}
            className="flex-1 min-h-0 overflow-y-auto scrollbar-slim bg-white rounded-lg p-4 text-sm font-mono leading-relaxed text-gray-700 border border-[#2563eb]/40 focus:outline-none focus:ring-4 focus:ring-[#2563eb]/10 resize-none"
          />
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-slim bg-gray-50 rounded-lg p-4 text-sm font-mono leading-relaxed whitespace-pre-wrap text-gray-700 border border-gray-200">
            {content || 'No content available.'}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
