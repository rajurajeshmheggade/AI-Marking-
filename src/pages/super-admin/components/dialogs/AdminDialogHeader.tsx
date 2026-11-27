import React from 'react';
import { X } from "lucide-react";
import { DialogTitle, DialogDescription } from "@/components/ui/dialog";

export interface AdminDialogHeaderProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: React.ReactNode;
  onClose: () => void;
}

/** Header bar shared by the admin dialogs: gradient icon tile, title, description, close. */
export const AdminDialogHeader = ({
  icon: Icon,
  title,
  description,
  onClose,
}: AdminDialogHeaderProps) => (
  <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 bg-gradient-to-b from-white to-slate-50/70 px-6 py-5">
    <div className="flex min-w-0 items-start gap-4">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/30">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 pt-0.5">
        <DialogTitle className="text-lg font-semibold tracking-tight text-gray-900">{title}</DialogTitle>
        <DialogDescription className="mt-0.5 text-sm text-gray-500">{description}</DialogDescription>
      </div>
    </div>
    <button
      type="button"
      onClick={onClose}
      aria-label="Close"
      title="Close"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
    >
      <X className="h-4 w-4" />
    </button>
  </div>
);
