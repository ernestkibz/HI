import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppModuleId } from '../types/workspace';
import type { Actor } from '../core/documentHost';
import {
  AutopilotRun,
  autopilotPlanFromActions,
  type AutopilotPhaseStatus,
  type AutopilotPlan,
  type AutopilotRunStatus,
} from '../core/autopilot';
import { useSettings } from './useSettings';
import { useProject } from './ProjectContext';
import { ipcProjectStorage } from '../core/ipcProjectStorage';
import { localProjectStorage } from '../core/localProjectStorage';
import type { ProjectStorage } from '../core/projectStorage';
import type { AutopilotRunSnapshot } from '../core/autopilot';
import {
  activeDocumentCommandNames,
  activeDocumentTarget,
  executeOnActiveDocument,
  onActiveDocumentChange,
} from './activeDocument';
import {
  actionsFromToolCalls,
  checkSketchActions,
  extractSketchProposal,
  handoffRequestsFromToolCalls,
  handoffTool,
  sketchActionLabel,
  sketchTool,
} from '../core/suggestSketch';
import type { HandoffRecord } from '../core/hwpHandoff';
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_PRIVACY_CONTROLS,
  WORKSPACE_PROPOSALS,
  computeHudTelemetry,
  generateContextualPreviewReply,
  type AiPrivacyControls,
  type AiSettings,
  type GhostProposal,
  type HudTelemetryState,
  type ProposalStatus,
} from '../utils/aiAssistEngine';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
}

/** A document action suggested by the model and waiting for a human decision. */
export interface SketchProposalItem {
  id: string;
  appId: AppModuleId;
  command: string;
  args: unknown;
  summary: string;
  /** Set when the command does not exist on the open document. */
  blocked?: string;
}

export type AiPanelTab = 'chat' | 'proposals' | 'audit' | 'settings';

interface AiWorkspaceContextValue {
  activeApp: AppModuleId;
  settings: AiSettings;
  updateSettings: (patch: Partial<AiSettings>) => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  panelTab: AiPanelTab;
  setPanelTab: (tab: AiPanelTab) => void;
  proposals: GhostProposal[];
  proposalStatuses: Record<string, ProposalStatus>;
  editedPreviews: Record<string, string>;
  updateProposalPreview: (id: string, text: string) => void;
  updatePrivacy: (patch: Partial<AiPrivacyControls>) => void;
  acceptProposal: (id: string) => void;
  rejectProposal: (id: string) => void;
  resetAppProposals: (appId?: AppModuleId) => void;
  telemetry: HudTelemetryState;
  sketchProposals: SketchProposalItem[];
  acceptSketchProposal: (id: string) => void;
  rejectSketchProposal: (id: string) => void;
  messages: ChatMessage[];
  sendMessage: (prompt: string) => Promise<void>;
  isSending: boolean;
  clearMessages: () => void;
  lastActionNote: string | null;
  /** Human–AI handoff records for the open project. */
  handoffs: readonly HandoffRecord[];
  acceptHandoff: (id: string) => void;
  declineHandoff: (id: string) => void;
  /** Human delegates the active document's work to the AI (an offer). */
  delegateToAi: (summary: string) => void;
  /** The AI side accepts a handoff offered to it. */
  acceptHandoffAsAi: (id: string) => void;
  /** The human takes over the active document; the session returns to Human-led. */
  takeoverWork: () => void;
  /** The current Autopilot Review run, or null when none was started. */
  autopilot: AutopilotView | null;
  startAutopilotFromSuggestions: () => void;
  approveAutopilotPhase: () => void;
  approveAutopilotAction: () => void;
  runAutopilotPhase: () => void;
  acknowledgeAutopilotCheckpoint: () => void;
  discardAutopilot: () => void;
}

/** What the panel shows about an Autopilot Review run. */
export interface AutopilotView {
  planTitle: string;
  status: AutopilotRunStatus;
  currentPhase: number;
  phases: Array<{
    id: string;
    title: string;
    status: AutopilotPhaseStatus;
    appliedActions: number;
    totalActions: number;
    blockedReason: string | null;
    pendingAction: { index: number; command: string; summary?: string } | null;
  }>;
  events: Array<{ at: string; message: string }>;
}

const AUTOPILOT_HUMAN: Actor = { id: 'local-human', kind: 'human', label: 'You' };
const AUTOPILOT_AI: Actor = { id: 'hi-autopilot', kind: 'ai', label: 'Hi Autopilot' };

function autopilotView(run: AutopilotRun): AutopilotView {
  return {
    planTitle: run.plan.title,
    status: run.status,
    currentPhase: run.currentPhaseIndex(),
    phases: run.phases().map((phase) => ({
      id: phase.id,
      title: phase.title,
      status: phase.status,
      appliedActions: phase.appliedActions,
      totalActions: phase.actions.length,
      blockedReason: phase.blockedReason,
      pendingAction: phase.pendingAction ? { ...phase.pendingAction } : null,
    })),
    events: run.events().slice(-6).map((event) => ({ at: event.at, message: event.message })),
  };
}

const STORAGE_SETTINGS_KEY = 'hi_ai_assistant_settings_v1';
const STORAGE_STATUSES_KEY = 'hi_ai_ghost_statuses_v1';
const STORAGE_EDITS_KEY = 'hi_ai_ghost_edits_v1';

const AiWorkspaceContext = createContext<AiWorkspaceContextValue | null>(null);

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const AiWorkspaceProvider: React.FC<{
  activeApp: AppModuleId;
  children: React.ReactNode;
}> = ({ activeApp, children }) => {
  const [settings, setSettings] = useState<AiSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_AI_SETTINGS,
          ...parsed,
          privacy: { ...DEFAULT_PRIVACY_CONTROLS, ...(parsed?.privacy ?? {}) },
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_AI_SETTINGS;
  });

  const [proposalStatuses, setProposalStatuses] = useState<Record<string, ProposalStatus>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_STATUSES_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const [editedPreviews, setEditedPreviews] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_EDITS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const hiSettings = useSettings();
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<AiPanelTab>('chat');
  const [isSending, setIsSending] = useState(false);
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);
  const [sketchProposals, setSketchProposals] = useState<SketchProposalItem[]>([]);
  const autopilotRef = useRef<AutopilotRun | null>(null);
  const savedSnapshotRef = useRef<AutopilotRunSnapshot | null>(null);
  const [autopilot, setAutopilot] = useState<AutopilotView | null>(null);
  const [threads, setThreads] = useState<Partial<Record<AppModuleId, ChatMessage[]>>>({});
  const { root: projectRoot, session } = useProject();
  const [handoffs, setHandoffs] = useState<readonly HandoffRecord[]>([]);

  const refreshHandoffs = () => setHandoffs(session ? [...session.handoffs] : []);

  useEffect(() => {
    setHandoffs(session ? [...session.handoffs] : []);
  }, [session, projectRoot]);

  const autopilotStorage = (): ProjectStorage =>
    typeof window !== 'undefined' && window.hi?.project ? ipcProjectStorage : localProjectStorage;

  /** Save (or clear, with null) the remembered run in the project folder. */
  const persistAutopilot = (run: AutopilotRun | null): void => {
    if (!projectRoot) return;
    autopilotStorage()
      .saveAutopilotRun(projectRoot, run ? run.snapshot() : null)
      .catch(() => undefined);
  };

  // Restore a saved Autopilot Review run when its document becomes active,
  // including after switching workspaces or reopening the project.
  useEffect(() => {
    savedSnapshotRef.current = null;
    autopilotRef.current = null;
    setAutopilot(null);
    if (!projectRoot) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const tryRestore = (snapshot: AutopilotRunSnapshot) => {
      if (cancelled || autopilotRef.current) return;
      const target = activeDocumentTarget();
      if (!target || target.host.documentId !== snapshot.documentId) return;
      try {
        const run = AutopilotRun.restore(target.host, snapshot, {
          ai: AUTOPILOT_AI,
          execute: (change) => target.execute(change.command, change.args, change.actor),
        });
        autopilotRef.current = run;
        setAutopilot(autopilotView(run));
        setLastActionNote('Autopilot run restored from this project');
      } catch {
        savedSnapshotRef.current = null;
      }
    };
    autopilotStorage()
      .loadAutopilotRun(projectRoot)
      .then((snapshot) => {
        if (cancelled || !snapshot) return;
        savedSnapshotRef.current = snapshot;
        tryRestore(snapshot);
        unsubscribe = onActiveDocumentChange(() => {
          const saved = savedSnapshotRef.current;
          if (saved) tryRestore(saved);
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
    // The run is reloaded only when the project itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectRoot]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STATUSES_KEY, JSON.stringify(proposalStatuses));
    } catch {
      // ignore
    }
  }, [proposalStatuses]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EDITS_KEY, JSON.stringify(editedPreviews));
    } catch {
      // ignore
    }
  }, [editedPreviews]);

  const proposals = useMemo(() => WORKSPACE_PROPOSALS[activeApp] ?? [], [activeApp]);

  const telemetry = useMemo(
    () => computeHudTelemetry(proposals, proposalStatuses),
    [proposals, proposalStatuses],
  );

  const updateSettings = (patch: Partial<AiSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const updatePrivacy = (patch: Partial<AiPrivacyControls>) => {
    setSettings((prev) => ({
      ...prev,
      privacy: { ...(prev.privacy ?? DEFAULT_PRIVACY_CONTROLS), ...patch },
    }));
  };

  const updateProposalPreview = (id: string, text: string) => {
    setEditedPreviews((prev) => ({ ...prev, [id]: text }));
  };

  const acceptProposal = (id: string) => {
    setProposalStatuses((prev) => ({ ...prev, [id]: 'accepted' }));
    const item = proposals.find((p) => p.id === id);
    if (item) {
      const isEdited = editedPreviews[id] !== undefined && editedPreviews[id] !== item.previewText;
      setLastActionNote(`${isEdited ? 'Accepted (edited)' : 'Accepted'}: ${item.title}`);
    }
  };

  const rejectProposal = (id: string) => {
    setProposalStatuses((prev) => ({ ...prev, [id]: 'rejected' }));
    const item = proposals.find((p) => p.id === id);
    if (item) setLastActionNote(`Dismissed: ${item.title}`);
  };

  const resetAppProposals = (targetApp: AppModuleId = activeApp) => {
    const ids = new Set((WORKSPACE_PROPOSALS[targetApp] ?? []).map((p) => p.id));
    setProposalStatuses((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    });
    setEditedPreviews((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    });
    setLastActionNote('Ghost proposals reset to pending');
  };

  const messages = useMemo<ChatMessage[]>(() => {
    const existing = threads[activeApp];
    if (existing && existing.length > 0) return existing;
    return [
      {
        id: `welcome-${activeApp}`,
        role: 'system',
        content: `Assistant docked for ${activeApp.toUpperCase()}. Plug in a backend proxy route or local Hugging Face endpoint in Settings. Meanwhile, toggle or review the greyed-out draft proposals directly on the workspace canvas.`,
        timestamp: 'Ready',
      },
    ];
  }, [threads, activeApp]);

  const sendMessage = async (prompt: string) => {
    const clean = prompt.trim();
    if (!clean || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: nowTime(),
    };

    setThreads((prev) => ({
      ...prev,
      [activeApp]: [...(prev[activeApp] ?? messages), userMsg],
    }));

    setIsSending(true);
    let placeholderId: string | null = null;
    let streamedAssistantId: string | null = null;
    try {
      let replyText: string;
      let replyToolCalls: { name: string; arguments: string }[] = [];
      const provider = hiSettings.settings?.providers?.[0];

      if (typeof window !== 'undefined' && window.hi?.ai && provider) {
        // Desktop: the configured provider goes through the main-process
        // gateway, so API keys stay out of the page.
        const commandNames = activeDocumentCommandNames();
        const tools =
          commandNames.length > 0 ? [sketchTool(commandNames), handoffTool()] : [handoffTool()];
        const proposalHint =
          (commandNames.length > 0
            ? `\n\nTo suggest a change to the open document, call the ${tools[0].name} tool when the model supports tools; ` +
              'otherwise end your reply with a fenced block:\n' +
              '```hi-proposal\n{"actions":[{"command":"<name>","args":{...},"summary":"..."}]}\n```\n' +
              `Commands available on the open document: ${commandNames.join(', ')}. ` +
              'Only propose changes the user asked for; the human decides whether to apply them.'
            : '') +
          `\n\nIf the work needs a human decision or the human to take over, call the ${handoffTool().name} tool with a short summary and the open decisions. It only creates a handoff request; it changes no permissions.`;
        const conversation = [
          {
            role: 'system' as const,
            content: `You are the Hi assistant inside Hi ${activeApp}. Be concise and practical.${proposalHint}`,
          },
          { role: 'user' as const, content: clean },
        ];

        if (typeof window.hi.ai.chatStream === 'function') {
          const requestId = `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const assistantId = `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          placeholderId = assistantId;
          setThreads((prev) => ({
            ...prev,
            [activeApp]: [
              ...(prev[activeApp] ?? []),
              { id: assistantId, role: 'assistant', content: '', timestamp: nowTime() },
            ],
          }));
          const result = await window.hi.ai.chatStream(
            provider.id,
            conversation,
            requestId,
            (delta) => {
              setThreads((prev) => ({
                ...prev,
                [activeApp]: (prev[activeApp] ?? []).map((message) =>
                  message.id === assistantId
                    ? { ...message, content: message.content + delta }
                    : message,
                ),
              }));
            },
            tools,
          );
          if (result.ok === false) throw new Error((result as { ok: false; error: string }).error);
          placeholderId = null;
          streamedAssistantId = assistantId;
          replyText = result.text;
          replyToolCalls = result.toolCalls;
        } else {
          const result = await window.hi.ai.chat(provider.id, conversation, undefined, tools);
          if (result.ok === false) throw new Error((result as { ok: false; error: string }).error);
          replyText = result.text;
          replyToolCalls = result.toolCalls;
        }
      } else {
      const isLiveCustomEndpoint =
        settings.endpointUrl.startsWith('http://') || settings.endpointUrl.startsWith('https://');

      if (isLiveCustomEndpoint && settings.provider !== 'backend-proxy') {
        const res = await fetch(settings.endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: settings.hfModelRepo,
            temperature: settings.temperature,
            max_tokens: settings.maxTokens,
            messages: [
              {
                role: 'system',
                content: `Human Intelligence (${activeApp}) context scope: ${settings.contextScope}`,
              },
              { role: 'user', content: clean },
            ],
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        replyText =
          data?.choices?.[0]?.message?.content ??
          data?.message?.content ??
          data?.reply ??
          JSON.stringify(data, null, 2);
      } else {
        await new Promise((r) => setTimeout(r, 220));
        replyText = generateContextualPreviewReply(activeApp, clean, settings);
      }
      }

      // A reply may carry document actions: native tool calls from models that
      // support them, or a ```hi-proposal block in the text. Both become
      // reviewable suggestions — never applied until a human accepts.
      const sketch = extractSketchProposal(replyText);
      const toolActions = actionsFromToolCalls(replyToolCalls);
      const actions = [...toolActions.actions, ...(sketch?.actions ?? [])];
      const displayText = sketch && sketch.text ? sketch.text : replyText;
      if (actions.length > 0) {
        const checks = checkSketchActions(actions, activeDocumentCommandNames());
        setSketchProposals((prev) => [
          ...prev,
          ...checks.map((check) => ({
            id: `sk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            appId: activeApp,
            command: check.action.command,
            args: check.action.args,
            summary: sketchActionLabel(check.action),
            blocked: check.ok ? undefined : check.reason,
          })),
        ]);
        setLastActionNote(
          `${checks.length} suggestion${checks.length === 1 ? '' : 's'} ready in the Ghost tab`,
        );
      }
      if (toolActions.problems.length > 0) {
        setLastActionNote(toolActions.problems.join(' '));
      }

      // An AI handoff request: it becomes a reviewable offer; nothing moves
      // until the human accepts or declines it.
      const handoffResult = handoffRequestsFromToolCalls(replyToolCalls);
      const askedToHandOver: string[] = [];
      for (const request of handoffResult.requests) {
        const target = activeDocumentTarget();
        if (!session || !target) {
          handoffResult.problems.push('A handoff request arrived with no open project document');
          continue;
        }
        try {
          session.offerHandoff(
            {
              scope: activeApp,
              documentId: target.host.documentId,
              summary: request.summary,
              openDecisions: request.openDecisions,
            },
            { id: 'hi-ai', kind: 'ai', label: 'Hi AI' },
          );
          askedToHandOver.push(request.summary);
        } catch (error) {
          handoffResult.problems.push(error instanceof Error ? error.message : String(error));
        }
      }
      if (askedToHandOver.length > 0) {
        refreshHandoffs();
        setLastActionNote(`The assistant asked you to take over: ${askedToHandOver[0]}`);
      }
      if (handoffResult.problems.length > 0) {
        setLastActionNote(handoffResult.problems.join(' '));
      }

      if (streamedAssistantId) {
        const streamedId = streamedAssistantId;
        setThreads((prev) => ({
          ...prev,
          [activeApp]: (prev[activeApp] ?? []).map((message) =>
            message.id === streamedId ? { ...message, content: displayText } : message,
          ),
        }));
      } else {
        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: displayText,
          timestamp: nowTime(),
        };

        setThreads((prev) => ({
          ...prev,
          [activeApp]: [...(prev[activeApp] ?? [userMsg]), aiMsg],
        }));
      }
    } catch (err) {
      if (placeholderId) {
        const failedId = placeholderId;
        setThreads((prev) => ({
          ...prev,
          [activeApp]: (prev[activeApp] ?? []).filter(
            (message) => !(message.id === failedId && message.content.trim() === ''),
          ),
        }));
      }
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'system',
        content: `Endpoint unreachable (${err instanceof Error ? err.message : 'network error'}). Showing local preview guidance instead.\n\n${generateContextualPreviewReply(activeApp, clean, settings)}`,
        timestamp: nowTime(),
      };
      setThreads((prev) => ({
        ...prev,
        [activeApp]: [...(prev[activeApp] ?? [userMsg]), errMsg],
      }));
    } finally {
      setIsSending(false);
    }
  };

  const acceptSketchProposal = async (id: string) => {
    const item = sketchProposals.find((proposal) => proposal.id === id);
    if (!item) return;
    if (item.blocked) {
      setLastActionNote(`Cannot apply: ${item.blocked}`);
      return;
    }
    const result = await executeOnActiveDocument(item.command, item.args);
    setLastActionNote(result.ok ? `Applied: ${item.summary}` : `Could not apply: ${result.error}`);
    setSketchProposals((prev) => prev.filter((proposal) => proposal.id !== id));
  };

  const rejectSketchProposal = (id: string) => {
    setSketchProposals((prev) => prev.filter((proposal) => proposal.id !== id));
  };

  /**
   * Turn the current, unblocked document suggestions into one Autopilot Review
   * phase. Nothing runs yet: the human must approve the phase, then run it,
   * then acknowledge the checkpoint.
   */
  const startAutopilotFromSuggestions = () => {
    const target = activeDocumentTarget();
    if (!target) {
      setLastActionNote('Open a project document before starting an Autopilot run');
      return;
    }
    const ready = sketchProposals.filter((item) => !item.blocked);
    if (ready.length === 0) {
      setLastActionNote('There are no document suggestions to run');
      return;
    }
    const plan: AutopilotPlan = autopilotPlanFromActions({
      id: `plan-${Date.now().toString(36)}`,
      title: 'Document suggestions',
      goal: 'Apply the reviewed suggestions in approved phases, one checkpoint at a time',
      actions: ready.map((item) => ({
        command: item.command,
        args: item.args,
        summary: item.summary,
      })),
      phaseSize: 4,
    });
    const run = new AutopilotRun(target.host, plan, {
      ai: AUTOPILOT_AI,
      // Bound to the document the run was created on, so switching workspaces
      // cannot redirect an approved action into another document.
      execute: (change) => target.execute(change.command, change.args, change.actor),
    });
    autopilotRef.current = run;
    savedSnapshotRef.current = run.snapshot();
    setAutopilot(autopilotView(run));
    setSketchProposals((prev) => prev.filter((item) => item.blocked));
    persistAutopilot(run);
    setLastActionNote(
      `Autopilot plan ready — ${plan.phases.length} phase(s); review it, then approve`,
    );
  };

  const approveAutopilotPhase = () => {
    const run = autopilotRef.current;
    if (!run) return;
    try {
      run.approvePhase(run.currentPhaseIndex(), AUTOPILOT_HUMAN);
      setAutopilot(autopilotView(run));
      persistAutopilot(run);
      setLastActionNote('Phase approved. Run it when you are ready');
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
  };

  const approveAutopilotAction = () => {
    const run = autopilotRef.current;
    if (!run) return;
    try {
      run.approveAction(AUTOPILOT_HUMAN);
      setAutopilot(autopilotView(run));
      persistAutopilot(run);
      setLastActionNote('High-risk action approved. Run the phase to apply it');
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
  };

  const runAutopilotPhase = () => {
    const run = autopilotRef.current;
    if (!run) return;
    void (async () => {
      try {
        await run.runPhase();
      } catch (error) {
        setLastActionNote(error instanceof Error ? error.message : String(error));
      }
      setAutopilot(autopilotView(run));
      persistAutopilot(run);
      const phase = run.phases()[run.currentPhaseIndex()];
      if (run.status === 'blocked') {
        setLastActionNote(`Blocked: ${phase?.blockedReason ?? 'the phase could not run'}`);
      } else if (run.status === 'awaiting-action-approval') {
        setLastActionNote(
          `${phase?.pendingAction?.command ?? 'A high-risk action'} needs your approval before it can run`,
        );
      } else if (run.status === 'awaiting-review') {
        setLastActionNote(`Checkpoint at revision ${phase?.checkpointRevision ?? '?'} — review it`);
      }
    })();
  };

  const acknowledgeAutopilotCheckpoint = () => {
    const run = autopilotRef.current;
    if (!run) return;
    try {
      run.acknowledgeCheckpoint(run.currentPhaseIndex(), AUTOPILOT_HUMAN);
      setAutopilot(autopilotView(run));
      persistAutopilot(run);
      setLastActionNote(run.status === 'completed' ? 'Autopilot run complete' : 'Checkpoint acknowledged');
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
  };

  const discardAutopilot = () => {
    autopilotRef.current = null;
    savedSnapshotRef.current = null;
    setAutopilot(null);
    persistAutopilot(null);
  };

  const acceptHandoff = (id: string) => {
    if (!session) return;
    try {
      const record = session.acceptHandoff(id, AUTOPILOT_HUMAN);
      setLastActionNote(`Handoff accepted: ${record.summary}`);
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
    refreshHandoffs();
  };

  const declineHandoff = (id: string) => {
    if (!session) return;
    try {
      session.declineHandoff(id, AUTOPILOT_HUMAN);
      setLastActionNote('Handoff declined — nothing moved');
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
    refreshHandoffs();
  };

  const delegateToAi = (summary: string) => {
    const target = activeDocumentTarget();
    if (!session || !target) {
      setLastActionNote('Open a project document before delegating to the AI');
      return;
    }
    const text = summary.trim() || 'Human delegated this work to the AI';
    try {
      const record = session.offerHandoff(
        { scope: activeApp, documentId: target.host.documentId, summary: text },
        AUTOPILOT_HUMAN,
      );
      setLastActionNote(`Handoff offered to the AI: ${record.summary}`);
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
    refreshHandoffs();
  };

  const acceptHandoffAsAi = (id: string) => {
    if (!session) return;
    try {
      const record = session.acceptHandoff(id, AUTOPILOT_AI);
      setLastActionNote(`AI accepted the handoff: ${record.summary}`);
      if (session.workMode === 'human-led') {
        setLastActionNote(
          'AI accepted the handoff. The project is still Human-led — change the work mode for the AI to write',
        );
      }
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
    refreshHandoffs();
  };

  const takeoverWork = () => {
    const target = activeDocumentTarget();
    if (!session || !target) {
      setLastActionNote('Open a document to take over the work');
      return;
    }
    try {
      session.takeover(activeApp, target.host.documentId, AUTOPILOT_HUMAN);
      setLastActionNote('You took over — the session is back to Human-led');
    } catch (error) {
      setLastActionNote(error instanceof Error ? error.message : String(error));
    }
    refreshHandoffs();
  };

  const clearMessages = () => {
    setThreads((prev) => ({ ...prev, [activeApp]: [] }));
  };

  return (
    <AiWorkspaceContext.Provider
      value={{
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
        sketchProposals,
        acceptSketchProposal,
        rejectSketchProposal,
        messages,
        sendMessage,
        isSending,
        clearMessages,
        lastActionNote,
        handoffs,
        acceptHandoff,
        declineHandoff,
        delegateToAi,
        acceptHandoffAsAi,
        takeoverWork,
        autopilot,
        startAutopilotFromSuggestions,
        approveAutopilotPhase,
        approveAutopilotAction,
        runAutopilotPhase,
        acknowledgeAutopilotCheckpoint,
        discardAutopilot,
      }}
    >
      {children}
    </AiWorkspaceContext.Provider>
  );
};

export function useAiWorkspace(): AiWorkspaceContextValue {
  const ctx = useContext(AiWorkspaceContext);
  if (!ctx) {
    throw new Error('useAiWorkspace must be used inside AiWorkspaceProvider');
  }
  return ctx;
}
