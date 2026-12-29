import React, { useState } from 'react';
import { Check, Ban, RotateCcw, Layers, Pencil, Lock } from 'lucide-react';
import { useAiWorkspace } from '../context/AiWorkspaceContext';
import { DEFAULT_PRIVACY_CONTROLS, summarizePrivacyScope } from '../utils/aiAssistEngine';

interface WorkspaceGhostBannerProps {
  /** Optional custom heading override */
  title?: string;
  /** Optional compact inline placement */
  compact?: boolean;
  /** Optional extra visual preview rendered inside the translucent ghost container */
  children?: React.ReactNode;
}

/**
 * Translucent greyed-out "AI Draft Layer" banner rendered directly inside each workspace.
 * Professionals can inspect and edit the proposed drawing revision, code refactor,
 * structural optimization, paragraph continuation, forecast cell range, or lab assay
 * projection — then Accept or Reject it without overwriting originals automatically.
 */
export const WorkspaceGhostBanner: React.FC<WorkspaceGhostBannerProps> = ({
  title,
  compact = false,
  children,
}) => {
  const {
    settings,
    proposals,
    proposalStatuses,
    editedPreviews,
    updateProposalPreview,
    acceptProposal,
    rejectProposal,
    resetAppProposals,
    setPanelOpen,
    setPanelTab,
  } = useAiWorkspace();

  const [editing, setEditing] = useState(false);

  if (settings.ghostMode === 'hidden') return null;

  const activeProposal = proposals.find(
    (p) => (proposalStatuses[p.id] ?? 'pending') === 'pending',
  );
  const privacySummary = summarizePrivacyScope(settings.privacy ?? DEFAULT_PRIVACY_CONTROLS);

  if (!activeProposal) {
    return (
      <div className="px-3 py-1.5 border border-[#1d4ed8]/35 dark:border-[#38bdf8]/35 bg-[#e8f0fe]/65 dark:bg-[#0b1930]/65 flex items-center justify-between gap-2 text-[10.5px] font-mono text-[#0f2c59] dark:text-[#b9cde8]">
        <span>All simulated draft proposals reviewed for this workspace.</span>
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            resetAppProposals();
          }}
          className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#1d4ed8] dark:text-[#38bdf8] hover:underline cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" /> Replay Ghost Layer
        </button>
      </div>
    );
  }

  const previewText = editedPreviews[activeProposal.id] ?? activeProposal.previewText;
  const isEdited = previewText !== activeProposal.previewText;

  return (
    <div
      className={`hi-ghost-hatch border border-dashed border-[#64748b] dark:border-[#38bdf8]/55 bg-[#f1f5fb]/85 dark:bg-[#081224]/82 transition-opacity ${
        compact ? 'px-3 py-2' : 'p-3'
      }`}
      style={{ opacity: Math.max(0.6, settings.ghostOpacity + 0.25) }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="h-3.5 w-3.5 text-[#475569] dark:text-[#38bdf8] shrink-0" />
          <span className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#475569] dark:text-[#38bdf8] shrink-0">
            {title ??
              (activeProposal.category.toLowerCase() === activeProposal.anchorLabel.toLowerCase()
                ? `AI Preview · ${activeProposal.category}`
                : `AI Preview · ${activeProposal.category} · ${activeProposal.anchorLabel}`)}
          </span>
          <span className="text-[11.5px] font-semibold text-[#1e293b] dark:text-[#cbd5e1] truncate">
            {activeProposal.title}
          </span>
          <span className="text-[10px] font-mono text-[#64748b] dark:text-[#8ea4c6] tabular-nums hidden sm:inline">
            {activeProposal.confidence}% conf.{isEdited ? ' · edited' : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPanelTab('settings');
              setPanelOpen(true);
            }}
            title="Review what context is shared with AI vs local-only"
            className="hidden md:inline-flex h-6 px-2 border border-[#94a3b8]/60 dark:border-[#2c436f] bg-white/75 dark:bg-[#0b1324] text-[#475569] dark:text-[#8ea4c6] hover:text-[#0f2c59] dark:hover:text-[#38bdf8] text-[9.5px] font-mono items-center gap-1 cursor-pointer"
          >
            <Lock className="h-2.5 w-2.5" /> {privacySummary.summary}
          </button>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className={`h-6 px-2 border text-[9.5px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer ${
              editing
                ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                : 'border-[#94a3b8] dark:border-[#2c436f] bg-white/80 dark:bg-[#0b1324] text-[#0f2c59] dark:text-[#b9cde8] hover:border-[#1d4ed8]'
            }`}
          >
            <Pencil className="h-3 w-3" /> {editing ? 'Done' : 'Edit'}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              acceptProposal(activeProposal.id);
            }}
            className="h-6 px-2 bg-[#0f2c59] dark:bg-[#1d4ed8] hover:bg-[#1d4ed8] dark:hover:bg-[#3b82f6] text-white text-[9.5px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer"
          >
            <Check className="h-3 w-3" /> {isEdited ? 'Apply' : 'Accept'}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              rejectProposal(activeProposal.id);
            }}
            className="h-6 px-2 border border-[#94a3b8] dark:border-[#2c436f] bg-white/80 dark:bg-[#0b1324] text-[#475569] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-white text-[9.5px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer"
          >
            <Ban className="h-3 w-3" /> Reject
          </button>
        </div>
      </div>

      {(!compact || editing) && (
        editing ? (
          <textarea
            rows={3}
            value={previewText}
            onChange={(e) => updateProposalPreview(activeProposal.id, e.target.value)}
            aria-label={`Edit proposed change for ${activeProposal.title}`}
            className="mt-2 w-full p-2 font-mono text-[10.5px] text-[#081224] dark:text-[#edf2fa] bg-white dark:bg-[#05080f] border border-[#1d4ed8] dark:border-[#38bdf8] focus:outline-none resize-y"
          />
        ) : (
          <div className="mt-2 font-mono text-[10.5px] text-[#475569] dark:text-[#94a3b8] leading-relaxed whitespace-pre-wrap">
            {previewText}
          </div>
        )
      )}

      {children && <div className="mt-2">{children}</div>}
    </div>
  );
};
