import React, { useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Settings2,
  X,
  Send,
  Check,
  Ban,
  RotateCcw,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Cpu,
  Trash2,
  ChevronLeft,
  ShieldCheck,
  Lock,
  Pencil,
  History,
} from 'lucide-react';
import { useAiWorkspace } from '../context/AiWorkspaceContext';
import { AuditPanel } from './AuditPanel';
import {
  DEFAULT_PRIVACY_CONTROLS,
  LOCAL_HF_MODELS,
  buildAssistantEndpointLabel,
  clampGhostOpacity,
  summarizePrivacyScope,
  type AiProviderMode,
  type ContextScope,
  type GhostDisplayMode,
  type HudDensity,
} from '../utils/aiAssistEngine';
import type { AppModuleId } from '../types/workspace';

const DISCIPLINE_PROMPTS: Partial<Record<AppModuleId, string[]>> = {
  code: [
    'Review buffer backpressure in ingest()',
    'Draft unit tests for graceful shutdown',
    'Check strict TypeScript edge cases',
  ],
  vector: [
    'Verify golden-ratio logo clear space',
    'Refine Bezier tangent symmetry',
    'Prepare dark and light mono lockups',
  ],
  raster: [
    'Balance skylight highlights & navy shadows',
    'Recommend vertical keystone correction',
    'Inspect RGB clipping zones',
  ],
  arch: [
    'Verify 1,500 mm ADA turning clearance',
    'Propose south-entry solar canopy span',
    'Check studio acoustic baffle spacing',
  ],
  cad: [
    'Resolve HVAC riser clash at grid B',
    'Draft 120-min stair core revision cloud',
    'Format ISO 128 dimension chain',
  ],
  struct: [
    'Optimize IPE 360 to reduce tonnage',
    'Check eaves haunch shear stiffener',
    'Verify L/400 curtain-wall deflection',
  ],
  render: [
    'Rebalance blue-hour sun & 2900K glaze',
    'Compare Option B west terrace massing',
    'Check 24mm tilt-shift framing',
  ],
  writer: [
    'Draft ISO 9001 retention escalation clause',
    'Tighten rolling 30-day SLA language',
    'Summarize Section 2 inspection owners',
  ],
  sheets: [
    'Project Q1–Q4 2027 cost baseline',
    'Explain CAD licensing overrun delta',
    'Suggest dynamic variance formulas',
  ],
  slides: [
    'Tighten executive cover headline',
    'Add 3-metric KPI proof strip',
    'Suggest transition cues for Q4 board',
  ],
  clinical: [
    'Draft ACS rule-out SOAP assessment',
    'Project 0h/3h hs-Troponin assay delta',
    'Check medication contrast holds',
  ],
};

export const FloatingAiPanel: React.FC = () => {
  const {
    activeApp,
    settings,
    updateSettings,
    panelOpen,
    setPanelOpen,
    panelTab,
    setPanelTab,
    proposals,
    proposalStatuses,
    editedPreviews,
    updateProposalPreview,
    updatePrivacy,
    acceptProposal,
    rejectProposal,
    resetAppProposals,
    telemetry,
    lastActionNote,
    handoffs,
    acceptHandoff,
    declineHandoff,
    delegateToAi,
    acceptHandoffAsAi,
    takeoverWork,
    sketchProposals,
    acceptSketchProposal,
    rejectSketchProposal,
    messages,
    sendMessage,
    isSending,
    clearMessages,
    autopilot,
    startAutopilotFromSuggestions,
    approveAutopilotPhase,
    approveAutopilotAction,
    runAutopilotPhase,
    acknowledgeAutopilotCheckpoint,
    discardAutopilot,
  } = useAiWorkspace();

  const [draft, setDraft] = useState('');
  const [handoffDraft, setHandoffDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const privacy = settings.privacy ?? DEFAULT_PRIVACY_CONTROLS;
  const privacySummary = summarizePrivacyScope(privacy);

  const quickPrompts = useMemo(
    () =>
      DISCIPLINE_PROMPTS[activeApp] ?? [
        'Summarize active workspace context',
        'Review pending ghost draft items',
        'Verify backend proxy configuration',
      ],
    [activeApp],
  );

  const handleSend = async (text?: string) => {
    const value = (text ?? draft).trim();
    if (!value) return;
    if (!text) setDraft('');
    await sendMessage(value);
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    });
  };

  const endpointLabel = buildAssistantEndpointLabel(settings);

  return (
    <>
      {/* Sleek collapsed assistant dock pill at bottom-right so right-side inspectors stay unobstructed */}
      {!panelOpen && (
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          aria-label="Open assistant drawer"
          data-testid="floating-ai-trigger"
          className="fixed bottom-11 right-3 z-40 h-9 px-3 flex items-center gap-2 bg-[#071022]/95 text-[#edf2fa] border border-[#1d4ed8]/70 hover:bg-[#0f2c59] shadow-xl backdrop-blur-md transition-colors cursor-pointer"
        >
          <MessageSquare className="h-3.5 w-3.5 text-[#38bdf8] shrink-0" />
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] whitespace-nowrap tabular-nums">
            Assistant · {telemetry.progressPct}%
          </span>
          <ChevronLeft className="h-3.5 w-3.5 text-[#38bdf8] shrink-0" />
        </button>
      )}

      {/* Docked hovering side panel */}
      <aside
        aria-label="Workspace assistant panel"
        data-testid="floating-ai-panel"
        className={`fixed top-10 right-0 bottom-0 z-40 w-[370px] max-w-[92vw] flex flex-col bg-[#f8fafd]/95 dark:bg-[#080f1d]/95 backdrop-blur-md border-l border-[#c9d5e6] dark:border-[#1b2a47] shadow-2xl transition-transform duration-200 ${
          panelOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#c9d5e6] dark:border-[#1b2a47] flex items-center justify-between gap-2 bg-[#edf2f9] dark:bg-[#0b1324]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Cpu className="h-3.5 w-3.5 text-[#1d4ed8] dark:text-[#38bdf8] shrink-0" />
              <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#081224] dark:text-[#edf2fa] truncate">
                Hi Assistant
              </span>
              <span className="text-[10px] font-mono text-[#465a78] dark:text-[#8ea4c6] tabular-nums">
                {telemetry.phase}
              </span>
            </div>
            <div className="text-[10.5px] font-mono text-[#465a78] dark:text-[#8ea4c6] truncate mt-0.5">
              {endpointLabel} · {activeApp}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  ghostMode: settings.ghostMode === 'hidden' ? 'overlay' : 'hidden',
                })
              }
              title={settings.ghostMode === 'hidden' ? 'Show ghost layer' : 'Hide ghost layer'}
              aria-label={settings.ghostMode === 'hidden' ? 'Show ghost layer' : 'Hide ghost layer'}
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
              onClick={() => setPanelOpen(false)}
              aria-label="Close assistant panel"
              className="h-7 w-7 flex items-center justify-center border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#081224] dark:text-[#edf2fa] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Adaptive progress rail */}
        <div className="px-4 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] bg-white/70 dark:bg-[#060b16]">
          <div className="flex items-center justify-between text-[10px] font-mono text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
            <span>
              Phase: <strong className="text-[#0f2c59] dark:text-[#38bdf8]">{telemetry.phase}</strong>
            </span>
            <span className="tabular-nums">
              {telemetry.acceptedCount} accepted · {telemetry.rejectedCount} rejected · {telemetry.pendingCount} open
            </span>
          </div>
          <div className="h-1.5 w-full bg-[#dce5f2] dark:bg-[#162238] overflow-hidden">
            <div
              className="h-full bg-[#1d4ed8] dark:bg-[#38bdf8] transition-all duration-300"
              style={{ width: `${telemetry.progressPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[9.5px] font-mono text-[#465a78] dark:text-[#8ea4c6]">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-[#1d4ed8] dark:text-[#38bdf8]" />
              Context: {privacySummary.summary}
            </span>
            <button
              type="button"
              onClick={() => setPanelTab('settings')}
              className="text-[#1d4ed8] dark:text-[#38bdf8] hover:underline cursor-pointer"
            >
              Privacy
            </button>
          </div>
        </div>

        {/* Tab switcher */}
        <div className="grid grid-cols-4 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-[10.5px] font-bold uppercase tracking-[0.12em]">
          {(
            [
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'proposals', label: `Ghost (${telemetry.pendingCount})`, icon: SlidersHorizontal },
              { id: 'audit', label: 'Audit', icon: History },
              { id: 'settings', label: 'Settings', icon: Settings2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = panelTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPanelTab(id)}
                className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1d4ed8] dark:border-[#38bdf8] text-[#0f2c59] dark:text-[#edf2fa] bg-white dark:bg-[#0b1324]'
                    : 'border-transparent text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        {panelTab === 'chat' && (
          <div className="flex-1 flex flex-col min-h-0">
            <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3 text-[12px] leading-relaxed border ${
                    msg.role === 'user'
                      ? 'ml-6 bg-[#0f2c59] text-[#edf2fa] border-[#1d4ed8]'
                      : msg.role === 'assistant'
                        ? 'mr-3 bg-white dark:bg-[#0f182b] text-[#081224] dark:text-[#edf2fa] border-[#c9d5e6] dark:border-[#1b2a47]'
                        : 'bg-[#e8eef7] dark:bg-[#0c1425] text-[#465a78] dark:text-[#8ea4c6] border-dashed border-[#9fb2ce] dark:border-[#2c436f]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.14em] opacity-70 mb-1">
                    <span>{msg.role === 'user' ? 'You' : msg.role === 'assistant' ? 'Assistant' : 'Channel'}</span>
                    <span className="tabular-nums">{msg.timestamp}</span>
                  </div>
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                </div>
              ))}
              {isSending && (
                <div className="p-3 text-[11px] font-mono text-[#1d4ed8] dark:text-[#38bdf8] border border-dashed border-[#1d4ed8]/40 dark:border-[#38bdf8]/40">
                  Routing request to {endpointLabel}...
                </div>
              )}
            </div>

            <div className="px-4 py-2 border-t border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f1f5fb] dark:bg-[#0a1120]">
              <div className="flex flex-wrap gap-1.5 mb-2">
                {quickPrompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleSend(p)}
                    className="px-2 py-1 text-[10px] font-medium bg-white dark:bg-[#0f182b] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#0f2c59] dark:text-[#b9cde8] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] transition-colors cursor-pointer text-left"
                  >
                    {p}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${activeApp} assistant...`}
                  aria-label="Message assistant"
                  className="flex-1 h-9 px-3 text-[12px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa] placeholder:text-[#64748b] focus:outline-none focus:border-[#1d4ed8] dark:focus:border-[#38bdf8]"
                />
                <button
                  type="button"
                  onClick={clearMessages}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="h-9 w-9 flex items-center justify-center border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="submit"
                  disabled={isSending}
                  aria-label="Send message"
                  className="h-9 px-3 bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}

        {panelTab === 'proposals' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {lastActionNote && (
              <p className="text-[11px] text-[#1d4ed8] dark:text-[#38bdf8]">{lastActionNote}</p>
            )}
            {sketchProposals.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8] dark:text-[#38bdf8]">
                  Document suggestions ({sketchProposals.length})
                </div>
                {sketchProposals.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 border border-dashed border-[#64748b] dark:border-[#38bdf8]/45 bg-white dark:bg-[#0c1425]"
                  >
                    <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6]">
                      {item.command}
                    </div>
                    <p className="text-[11.5px] text-[#081224] dark:text-[#edf2fa] mt-1">
                      {item.summary}
                    </p>
                    {item.blocked && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">{item.blocked}</p>
                    )}
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(item.blocked)}
                        onClick={() => acceptSketchProposal(item.id)}
                        className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Check className="h-3 w-3" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => rejectSketchProposal(item.id)}
                        className="h-7 px-2.5 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Ban className="h-3 w-3" /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {autopilot ? (
              <div className="space-y-2 p-3 border border-[#0f2c59] dark:border-[#38bdf8]/45 bg-white dark:bg-[#0c1425]">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8] dark:text-[#38bdf8]">
                    Autopilot Review — {autopilot.planTitle}
                  </div>
                  <span className="text-[10px] font-mono uppercase text-[#465a78] dark:text-[#8ea4c6]">
                    {autopilot.status}
                  </span>
                </div>
                {autopilot.phases.map((phase, index) => (
                  <div key={phase.id} className="text-[11px] text-[#081224] dark:text-[#edf2fa]">
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        {index + 1}. {phase.title}
                      </span>
                      <span className="text-[10px] font-mono uppercase text-[#465a78] dark:text-[#8ea4c6]">
                        {phase.status}
                      </span>
                    </div>
                    {phase.status === 'awaiting-review' && (
                      <p className="mt-0.5 text-[10.5px] text-[#465a78] dark:text-[#8ea4c6]">
                        Checkpoint: {phase.appliedActions} of {phase.totalActions} actions applied. Review the
                        document, then acknowledge the checkpoint.
                      </p>
                    )}
                    {phase.status === 'awaiting-action-approval' && phase.pendingAction && (
                      <p className="mt-0.5 text-[10.5px] text-amber-700 dark:text-amber-400">
                        High-risk action {phase.pendingAction.index + 1} of {phase.totalActions}:{' '}
                        {phase.pendingAction.summary ?? phase.pendingAction.command} — needs your approval
                        before it can run.
                      </p>
                    )}
                    {phase.blockedReason && (
                      <p className="mt-0.5 text-[10.5px] text-red-600 dark:text-red-400">{phase.blockedReason}</p>
                    )}
                  </div>
                ))}
                <div className="flex items-center gap-1.5">
                  {autopilot.status === 'awaiting-approval' && (
                    <button
                      type="button"
                      onClick={approveAutopilotPhase}
                      className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white cursor-pointer"
                    >
                      Approve phase
                    </button>
                  )}
                  {autopilot.status === 'awaiting-action-approval' && (
                    <button
                      type="button"
                      onClick={approveAutopilotAction}
                      className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      Approve high-risk action
                    </button>
                  )}
                  {autopilot.status === 'ready' && (
                    <button
                      type="button"
                      onClick={runAutopilotPhase}
                      className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white cursor-pointer"
                    >
                      Run phase
                    </button>
                  )}
                  {autopilot.status === 'awaiting-review' && (
                    <button
                      type="button"
                      onClick={acknowledgeAutopilotCheckpoint}
                      className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white cursor-pointer"
                    >
                      Acknowledge checkpoint
                    </button>
                  )}
                  {autopilot.status === 'completed' && (
                    <button
                      type="button"
                      onClick={discardAutopilot}
                      className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6] cursor-pointer"
                    >
                      Close run
                    </button>
                  )}
                  {autopilot.status === 'blocked' && (
                    <>
                      <button
                        type="button"
                        onClick={discardAutopilot}
                        className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6] cursor-pointer"
                      >
                        Close run
                      </button>
                    </>
                  )}
                </div>
                {(autopilot.status === 'awaiting-approval' ||
                  autopilot.status === 'ready' ||
                  autopilot.status === 'awaiting-action-approval') && (
                  <p className="text-[10px] text-[#465a78] dark:text-[#8ea4c6]">
                    The project must be in a non-Human-led work mode for the AI to run the phase.
                  </p>
                )}
                {autopilot.events.length > 0 && (
                  <ul className="space-y-0.5 text-[10px] text-[#465a78] dark:text-[#8ea4c6]">
                    {autopilot.events.map((event, index) => (
                      <li key={`${event.at}-${index}`}>· {event.message}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              sketchProposals.some((item) => !item.blocked) && (
                <button
                  type="button"
                  onClick={startAutopilotFromSuggestions}
                  className="w-full h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#0f2c59] dark:border-[#38bdf8]/45 text-[#1d4ed8] dark:text-[#38bdf8] hover:bg-[#0f2c59] hover:text-white cursor-pointer"
                >
                  Start Autopilot Review ({sketchProposals.filter((item) => !item.blocked).length})
                </button>
              )
            )}
            <div className="space-y-2 p-3 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0c1425]">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8] dark:text-[#38bdf8]">
                  Handoffs
                </div>
                <button
                  type="button"
                  onClick={takeoverWork}
                  title="Take the work back now. The session returns to Human-led."
                  className="h-6 px-2 text-[10px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa] cursor-pointer"
                >
                  Take over
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="What should the AI do?"
                  value={handoffDraft}
                  onChange={(event) => setHandoffDraft(event.target.value)}
                  placeholder="Delegate to the AI: what should it do?"
                  className="min-w-0 flex-1 h-7 px-2 text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa] placeholder:text-[#64748b]"
                />
                <button
                  type="button"
                  onClick={() => {
                    delegateToAi(handoffDraft);
                    setHandoffDraft('');
                  }}
                  title="Offer this work to the AI at the document's current revision"
                  className="shrink-0 h-7 px-2 text-[10px] font-bold uppercase tracking-[0.1em] border border-[#0f2c59] dark:border-[#38bdf8]/45 text-[#1d4ed8] dark:text-[#38bdf8] hover:bg-[#0f2c59] hover:text-white cursor-pointer"
                >
                  Delegate
                </button>
              </div>
              {handoffs.filter((record) => record.status === 'offered').length === 0 && (
                <p className="text-[10.5px] text-[#465a78] dark:text-[#8ea4c6]">
                  No handoff waiting. The assistant can ask for one when it needs your decision.
                </p>
              )}
              {handoffs
                .filter((record) => record.status === 'offered')
                .map((record) => (
                  <div key={record.id} className="text-[11px] text-[#081224] dark:text-[#edf2fa]">
                    <p>
                      {record.from === 'ai' ? 'AI → you' : 'You → AI'}: {record.summary}
                    </p>
                    {record.openDecisions.length > 0 && (
                      <ul className="mt-0.5 space-y-0.5 text-[10.5px] text-[#465a78] dark:text-[#8ea4c6]">
                        {record.openDecisions.map((decision, index) => (
                          <li key={index}>· {decision}</li>
                        ))}
                      </ul>
                    )}
                    {record.to === 'human' ? (
                      <div className="mt-1 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => acceptHandoff(record.id)}
                          className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => declineHandoff(record.id)}
                          className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6] cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    ) : (
                      <div className="mt-1 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => acceptHandoffAsAi(record.id)}
                          title="The AI side accepts this offer at the same revision"
                          className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white cursor-pointer"
                        >
                          Accept as AI
                        </button>
                        <button
                          type="button"
                          onClick={() => declineHandoff(record.id)}
                          className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6] cursor-pointer"
                        >
                          Withdraw
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              {handoffs.filter((record) => record.status !== 'offered').length > 0 && (
                <ul className="space-y-0.5 text-[10px] text-[#465a78] dark:text-[#8ea4c6]">
                  {handoffs
                    .filter((record) => record.status !== 'offered')
                    .slice(-3)
                    .map((record) => (
                      <li key={record.id}>
                        · {record.status} — {record.summary}
                      </li>
                    ))}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#465a78] dark:text-[#8ea4c6]">
              <span>Greyed-out draft layers for this workbench</span>
              <button
                type="button"
                onClick={() => resetAppProposals(activeApp)}
                className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#1d4ed8] dark:text-[#38bdf8] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>

            {proposals.map((item) => {
              const status = proposalStatuses[item.id] ?? 'pending';
              const isEditing = editingId === item.id;
              const previewValue = editedPreviews[item.id] ?? item.previewText;
              const isModified = previewValue !== item.previewText;
              return (
                <div
                  key={item.id}
                  className={`p-3 border transition-colors ${
                    status === 'accepted'
                      ? 'bg-[#e8f0fe] dark:bg-[#0f2247]/70 border-[#1d4ed8] dark:border-[#38bdf8]'
                      : status === 'rejected'
                        ? 'opacity-55 bg-[#f1f5fb] dark:bg-[#0a0f1a] border-[#c9d5e6] dark:border-[#1b2a47]'
                        : 'bg-white dark:bg-[#0c1425] border-dashed border-[#64748b] dark:border-[#38bdf8]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6]">
                        {item.category} · {item.anchorLabel} · {item.confidence}%
                      </div>
                      <h4 className="text-[12.5px] font-bold text-[#081224] dark:text-[#edf2fa] mt-0.5">
                        {item.title}
                      </h4>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-[#1d4ed8] dark:text-[#38bdf8] shrink-0">
                      {status}{isModified ? ' · edited' : ''}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#465a78] dark:text-[#8ea4c6] mt-1.5 leading-relaxed">
                    {item.summary}
                  </p>
                  {isEditing ? (
                    <textarea
                      rows={3}
                      value={previewValue}
                      onChange={(e) => updateProposalPreview(item.id, e.target.value)}
                      aria-label={`Edit proposal ${item.title}`}
                      className="mt-2 w-full p-2 font-mono text-[10.5px] text-[#081224] dark:text-[#edf2fa] bg-white dark:bg-[#05080f] border border-[#1d4ed8] dark:border-[#38bdf8] focus:outline-none resize-y"
                    />
                  ) : (
                    <div className="mt-2 p-2 font-mono text-[10.5px] text-[#334155] dark:text-[#94a3b8] bg-[#f1f5fb] dark:bg-[#05080f] border border-[#dce5f2] dark:border-[#1b2a47] whitespace-pre-wrap">
                      {previewValue}
                    </div>
                  )}
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(isEditing ? null : item.id);
                      }}
                      className={`h-7 px-2 text-[10px] font-bold uppercase tracking-[0.08em] border flex items-center justify-center gap-1 cursor-pointer ${
                        isEditing
                          ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                          : 'border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#0f2c59] dark:text-[#b9cde8] hover:border-[#1d4ed8]'
                      }`}
                    >
                      <Pencil className="h-3 w-3" /> {isEditing ? 'Done' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        acceptProposal(item.id);
                      }}
                      className="flex-1 h-7 text-[10.5px] font-bold uppercase tracking-[0.1em] bg-[#0f2c59] hover:bg-[#1d4ed8] text-white flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Check className="h-3 w-3" /> {isModified ? 'Apply Edit' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        rejectProposal(item.id);
                      }}
                      className="h-7 px-2.5 text-[10.5px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0f182b] text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Ban className="h-3 w-3" /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {panelTab === 'audit' && <AuditPanel />}

        {panelTab === 'settings' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[12px]">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                Model Provider Route
              </label>
              <select
                value={settings.provider}
                onChange={(e) => {
                  const next = e.target.value as AiProviderMode;
                  const defaultUrl =
                    next === 'ollama'
                      ? 'http://localhost:11434/api/chat'
                      : next === 'vllm'
                        ? 'http://localhost:8000/v1/chat/completions'
                        : next === 'local-hf'
                          ? 'http://localhost:8080/v1/chat/completions'
                          : '/api/assistant/chat';
                  updateSettings({ provider: next, endpointUrl: defaultUrl });
                }}
                className="w-full h-9 px-2.5 bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa]"
              >
                <option value="backend-proxy">Server Backend Proxy (/api/*)</option>
                <option value="local-hf">Local Hugging Face Inference</option>
                <option value="ollama">Local Ollama Server</option>
                <option value="vllm">Local vLLM OpenAI-Compatible</option>
                <option value="custom-rest">Custom REST Endpoint</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                Endpoint URL
              </label>
              <input
                type="text"
                value={settings.endpointUrl}
                onChange={(e) => updateSettings({ endpointUrl: e.target.value })}
                className="w-full h-9 px-2.5 font-mono text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                Server Secret Env Slot (No Client Keys)
              </label>
              <input
                type="text"
                value={settings.envSlotName}
                onChange={(e) => updateSettings({ envSlotName: e.target.value })}
                placeholder="GEMINI_API_KEY"
                className="w-full h-9 px-2.5 font-mono text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa]"
              />
              <p className="text-[10.5px] text-[#465a78] dark:text-[#8ea4c6] mt-1">
                Store real API keys only in your server environment. The UI passes this slot name to your backend proxy.
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                Local Hugging Face Model Repo
              </label>
              <select
                value={settings.hfModelRepo}
                onChange={(e) => updateSettings({ hfModelRepo: e.target.value })}
                className="w-full h-9 px-2.5 bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa] mb-1.5"
              >
                {LOCAL_HF_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.specialty}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={settings.hfModelRepo}
                onChange={(e) => updateSettings({ hfModelRepo: e.target.value })}
                placeholder="org/custom-model-gguf"
                className="w-full h-8 px-2.5 font-mono text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa]"
              />
            </div>

            <div className="pt-2 border-t border-[#c9d5e6] dark:border-[#1b2a47] space-y-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                  Ghost Proposal Overlay Mode
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {(['overlay', 'split', 'hidden'] as GhostDisplayMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateSettings({ ghostMode: mode })}
                      className={`h-8 text-[10.5px] font-bold uppercase tracking-[0.1em] border cursor-pointer ${
                        settings.ghostMode === mode
                          ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                          : 'bg-white dark:bg-[#0f182b] border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[10.5px] font-mono mb-1">
                  <span className="uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6]">
                    Ghost Opacity
                  </span>
                  <span className="tabular-nums text-[#081224] dark:text-[#edf2fa]">
                    {Math.round(settings.ghostOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.9}
                  step={0.05}
                  value={settings.ghostOpacity}
                  onChange={(e) =>
                    updateSettings({ ghostOpacity: clampGhostOpacity(parseFloat(e.target.value)) })
                  }
                  className="w-full accent-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                  HUD Guide Density
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {(['minimal', 'adaptive', 'tactical'] as HudDensity[]).map((density) => (
                    <button
                      key={density}
                      type="button"
                      onClick={() => updateSettings({ hudDensity: density })}
                      className={`h-8 text-[10.5px] font-bold uppercase tracking-[0.1em] border cursor-pointer ${
                        settings.hudDensity === density
                          ? 'bg-[#0f2c59] border-[#1d4ed8] text-white'
                          : 'bg-white dark:bg-[#0f182b] border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6]'
                      }`}
                    >
                      {density}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6] mb-1">
                    Context Scope
                  </label>
                  <select
                    value={settings.contextScope}
                    onChange={(e) => updateSettings({ contextScope: e.target.value as ContextScope })}
                    className="w-full h-8 px-2 text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47]"
                  >
                    <option value="selection">Selection</option>
                    <option value="active-file">Active File</option>
                    <option value="workspace">Full Workspace</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6] mb-1">
                    Temperature ({settings.temperature.toFixed(2)})
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.temperature}
                    onChange={(e) => updateSettings({ temperature: parseFloat(e.target.value) })}
                    className="w-full accent-[#1d4ed8] mt-2"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-[#c9d5e6] dark:border-[#1b2a47] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0f2c59] dark:text-[#38bdf8] flex items-center gap-1.5">
                    <Lock className="h-3 w-3" /> AI Context &amp; Privacy Boundary
                  </span>
                  <span className="font-mono text-[9.5px] text-[#465a78] dark:text-[#8ea4c6]">
                    {privacySummary.summary}
                  </span>
                </div>
                <p className="text-[10.5px] text-[#465a78] dark:text-[#8ea4c6] leading-snug">
                  Simulated UI preview — original files are never overwritten without explicit review and acceptance.
                </p>
                <div className="space-y-1.5">
                  {(
                    [
                      ['shareSelection', 'Selected text / geometry', 'Used for inline previews & rewrites'],
                      ['shareActiveLayer', 'Active layer / sheet / slide', 'Drafting & structure context'],
                      ['shareFileMetadata', 'File name & schema metadata', 'Workspace naming & format hints'],
                      ['shareSensitiveRecords', 'Private / clinical records', 'Strictly local-only unless opted in'],
                    ] as const
                  ).map(([key, label, desc]) => {
                    const isShared = privacy[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updatePrivacy({ [key]: !isShared })}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#05080f] text-left cursor-pointer hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-[#081224] dark:text-[#edf2fa] truncate">{label}</div>
                          <div className="text-[9.5px] text-[#465a78] dark:text-[#8ea4c6] truncate">{desc}</div>
                        </div>
                        <span
                          className={`text-[9.5px] font-mono uppercase font-bold shrink-0 ${
                            isShared
                              ? 'text-[#1d4ed8] dark:text-[#38bdf8]'
                              : 'text-[#64748b] dark:text-[#8ea4c6]'
                          }`}
                        >
                          {isShared ? 'Shared' : 'Private'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};
