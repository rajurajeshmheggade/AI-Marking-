import React from 'react';

export interface UploadingOverlayProps { text: string }

/**
 * The blocking overlay these dashboard pages use while a long action runs.
 * Shared so an upload started from a dialog looks the same as one started from
 * the toolbar behind it, and sits above both.
 */
const UploadingOverlay: React.FC<UploadingOverlayProps> = ({ text }) => (
  <div
    className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-4"
    style={{ background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(4px)' }}
  >
    <div className="relative w-20 h-20">
      <div className="absolute inset-0 rounded-full border-4 border-white/10" />
      <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#2563eb] border-r-[#2563eb] animate-spin" />
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full bg-[#2563eb]/20 animate-pulse" />
      </div>
    </div>
    <p className="text-white font-semibold text-sm tracking-wide animate-pulse">{text}</p>
  </div>
);

/**
 * Memoized: its only prop is the message, so a busy parent re-rendering during
 * an upload does not re-render the overlay while the message stays the same.
 */
const MemoizedUploadingOverlay = React.memo(UploadingOverlay);
export { MemoizedUploadingOverlay as UploadingOverlay };
