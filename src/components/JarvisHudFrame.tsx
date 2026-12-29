import React from 'react';
import { Check, Ban, Eye, EyeOff, RotateCcw } from 'lucide-react';
import { useAiWorkspace } from '../context/AiWorkspaceContext';

interface JarvisHudOverlayProps {
  /** Compact mode for narrow panels or dense canvases */
  compact?: boolean;
  /** Optional callback triggered when the active workspace wants to react to accepting a proposal */
  onAcceptProposal?: (proposalId: string) => void;
}

/**
 * Adaptive Iron Man / JARVIS-style precision vector HUD overlay.
 * Renders subtle corner targeting brackets, a curved progress ring that shifts geometry
 * across Concept → Drafting → Refining → Review → Final, and a single crisp leader-line
 * suggestion node for the current pending greyed-out ghost proposal.
 */
export const JarvisHudOverlay: React.FC<JarvisHudOverlayProps> = ({
  compact = false,
  onAcceptProposal,
}) => {
  const {
    settings,
    updateSettings,
    proposals,
    proposalStatuses,
    acceptProposal,
    rejectProposal,
    resetAppProposals,
    telemetry,
  } = useAiWorkspace();

  const [collapsed, setCollapsed] = React.useState(false);

  if (settings.ghostMode === 'hidden' && settings.hudDensity === 'minimal') {
    return null;
  }

  const pendingProposal = proposals.find(
    (p) => (proposalStatuses[p.id] ?? 'pending') === 'pending',
  );

  const ringRadius = 17;
  const ringCirc = 2 * Math.PI * ringRadius;
  const dashOffset = ringCirc * (1 - telemetry.progressPct / 100);

  const handleAccept = (id: string) => {
    acceptProposal(id);
    onAcceptProposal?.(id);
  };

  if (collapsed) {
    return (
      <div className="pointer-events-none fixed inset-0 z-30" aria-hidden="false">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          data-testid="jarvis-hud-bar"
          title="Expand adaptive ghost HUD"
          aria-label="Expand adaptive ghost HUD"
          className="pointer-events-auto fixed bottom-11 right-[188px] z-30 h-9 flex items-center gap-2 px-2.5 border bg-[#f8fafd]/95 dark:bg-[#070d19]/95 backdrop-blur-md border-[#9fb2ce] dark:border-[#1d4ed8]/60 shadow-md text-[10px] font-mono uppercase tracking-[0.1em] text-[#081224] dark:text-[#edf2fa] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] cursor-pointer"
        >
          <span className="font-bold text-[#1d4ed8] dark:text-[#38bdf8] tabular-nums">{telemetry.progressPct}%</span>
          <span>{telemetry.phase}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-30" aria-hidden="false">
      {/* Subtle tactical corner brackets framing the active workspace */}
      {settings.hudDensity !== 'minimal' && (
        <svg
          className="pointer-events-none fixed inset-0 w-full h-full opacity-35 dark:opacity-45"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* Adaptive leader line connecting bottom-right phase node to pending target */}
          {pendingProposal && settings.hudDensity === 'tactical' && (
            <>
              <polyline
                points={`86,88 ${pendingProposal.anchorX * 0.45 + 40},${pendingProposal.anchorY + 8} ${pendingProposal.anchorX},${pendingProposal.anchorY}`}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="0.14"
                className="hi-hud-flow"
              />
              <circle
                cx={pendingProposal.anchorX}
                cy={pendingProposal.anchorY}
                r="0.85"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="0.16"
              />
              <circle
                cx={pendingProposal.anchorX}
                cy={pendingProposal.anchorY}
                r="0.25"
                fill="#38bdf8"
              />
            </>
          )}
        </svg>
      )}

      {/* Adaptive bottom-right predictive HUD pill docked beside assistant trigger (clears left rails, CAD command line, and terminal prompts) */}
      <div
        className={`pointer-events-auto fixed bottom-11 right-[188px] z-30 flex items-center gap-2 px-2.5 py-1 border bg-[#f8fafd]/95 dark:bg-[#070d19]/95 backdrop-blur-md border-[#9fb2ce] dark:border-[#1d4ed8]/60 shadow-lg transition-all ${
          compact ? 'max-w-[75vw]' : 'max-w-[490px]'
        }`}
        data-testid="jarvis-hud-bar"
      >
        {/* Morphing SVG Phase Ring */}
        <div className="relative h-9 w-9 flex items-center justify-center shrink-0">
          <svg
            className="h-9 w-9 -rotate-90"
            viewBox="0 0 42 42"
            aria-hidden="true"
          >
            <circle
              cx="21"
              cy="21"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray={`${(ringCirc / telemetry.ringSegments) * 0.72} ${(ringCirc / telemetry.ringSegments) * 0.28}`}
              className="text-[#c9d5e6] dark:text-[#1e3257]"
            />
            <circle
              cx="21"
              cy="21"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeDasharray={ringCirc}
              strokeDashoffset={dashOffset}
              className="text-[#1d4ed8] dark:text-[#38bdf8] transition-all duration-300"
            />
          </svg>
          <span className="absolute text-[9px] font-mono font-bold tabular-nums text-[#081224] dark:text-[#edf2fa]">
            {telemetry.progressPct}%
          </span>
        </div>

        {/* Active suggestion or completion state */}
        <div className="min-w-0 max-w-[230px]">
          <div className="flex items-center gap-1.5 text-[9px] font-mono uppercase tracking-[0.12em] text-[#1d4ed8] dark:text-[#38bdf8]">
            <span>{telemetry.phase}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {pendingProposal ? pendingProposal.anchorLabel : `${telemetry.acceptedCount}/${telemetry.totalCount} APPLIED`}
            </span>
          </div>
          <div className="text-[11px] font-semibold text-[#081224] dark:text-[#edf2fa] truncate">
            {pendingProposal
              ? pendingProposal.title
              : 'All ghost proposals reviewed'}
          </div>
        </div>

        {/* Accept / Ignore / Reset / Toggle Ghost / Collapse actions */}
        <div className="flex items-center gap-1 shrink-0">
          {pendingProposal ? (
            <>
              <button
                type="button"
                onClick={() => handleAccept(pendingProposal.id)}
                className="h-7 px-2 bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-[9.5px] font-bold uppercase tracking-[0.08em] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Check className="h-3 w-3" /> Accept
              </button>
              <button
                type="button"
                onClick={() => rejectProposal(pendingProposal.id)}
                className="h-7 px-2 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa] text-[9.5px] font-bold uppercase tracking-[0.08em] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Ban className="h-3 w-3" /> Reject
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => resetAppProposals()}
              className="h-7 px-2 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#0f2c59] dark:text-[#38bdf8] text-[9.5px] font-bold uppercase tracking-[0.08em] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" /> Replay
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              updateSettings({
                ghostMode: settings.ghostMode === 'hidden' ? 'overlay' : 'hidden',
              })
            }
            title={settings.ghostMode === 'hidden' ? 'Show AI ghost layer' : 'Hide AI ghost layer'}
            aria-label={settings.ghostMode === 'hidden' ? 'Show AI ghost layer' : 'Hide AI ghost layer'}
            className="h-7 w-7 flex items-center justify-center border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#081224] dark:text-[#edf2fa] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] cursor-pointer"
          >
            {settings.ghostMode === 'hidden' ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-[#1d4ed8] dark:text-[#38bdf8]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Minimize HUD pill"
            aria-label="Minimize HUD pill"
            className="h-7 w-5 flex items-center justify-center border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa] text-[12px] font-mono leading-none cursor-pointer"
          >
            −
          </button>
        </div>
      </div>
    </div>
  );
};
