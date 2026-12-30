import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { AppModuleId } from '../types/workspace';
import { useSettings } from './useSettings';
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

interface AiWorkspaceContextValue {
  activeApp: AppModuleId;
  settings: AiSettings;
  updateSettings: (patch: Partial<AiSettings>) => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  panelTab: 'chat' | 'proposals' | 'settings';
  setPanelTab: (tab: 'chat' | 'proposals' | 'settings') => void;
  proposals: GhostProposal[];
  proposalStatuses: Record<string, ProposalStatus>;
  editedPreviews: Record<string, string>;
  updateProposalPreview: (id: string, text: string) => void;
  updatePrivacy: (patch: Partial<AiPrivacyControls>) => void;
  acceptProposal: (id: string) => void;
  rejectProposal: (id: string) => void;
  resetAppProposals: (appId?: AppModuleId) => void;
  telemetry: HudTelemetryState;
  messages: ChatMessage[];
  sendMessage: (prompt: string) => Promise<void>;
  isSending: boolean;
  clearMessages: () => void;
  lastActionNote: string | null;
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
  const [panelTab, setPanelTab] = useState<'chat' | 'proposals' | 'settings'>('chat');
  const [isSending, setIsSending] = useState(false);
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);
  const [threads, setThreads] = useState<Partial<Record<AppModuleId, ChatMessage[]>>>({});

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
    try {
      let replyText: string;
      const provider = hiSettings.settings?.providers?.[0];

      if (typeof window !== 'undefined' && window.hi?.ai && provider) {
        // Desktop: the configured provider goes through the main-process
        // gateway, so API keys stay out of the page.
        const conversation = [
          {
            role: 'system' as const,
            content: `You are the Hi assistant inside Hi ${activeApp}. Be concise and practical.`,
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
          const result = await window.hi.ai.chatStream(provider.id, conversation, requestId, (delta) => {
            setThreads((prev) => ({
              ...prev,
              [activeApp]: (prev[activeApp] ?? []).map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + delta }
                  : message,
              ),
            }));
          });
          if (!result.ok) throw new Error(result.error);
          setThreads((prev) => ({
            ...prev,
            [activeApp]: (prev[activeApp] ?? []).map((message) =>
              message.id === assistantId ? { ...message, content: result.text } : message,
            ),
          }));
          placeholderId = null;
          return;
        }

        const result = await window.hi.ai.chat(provider.id, conversation);
        if (!result.ok) throw new Error(result.error);
        replyText = result.text;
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

      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: replyText,
        timestamp: nowTime(),
      };

      setThreads((prev) => ({
        ...prev,
        [activeApp]: [...(prev[activeApp] ?? [userMsg]), aiMsg],
      }));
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
        messages,
        sendMessage,
        isSending,
        clearMessages,
        lastActionNote,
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
