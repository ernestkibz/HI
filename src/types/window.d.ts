import type { JournalEntry } from '../core/documentHost';
import type {
  JournalReadResult,
  ProjectManifest,
  RecoveryReport,
  StoredDocument,
} from '../core/projectStore';
import type { HiSettings, SecretStatus } from '../core/settings';
import type { ChatMessage, ChatTool, ToolCall } from '../core/aiGateway';

interface HiProjectApi {
  pickCreate(): Promise<{
    ok: boolean;
    canceled?: boolean;
    root?: string;
    manifest?: ProjectManifest;
    error?: string;
  }>;
  pickOpen(): Promise<{
    ok: boolean;
    canceled?: boolean;
    root?: string;
    manifest?: ProjectManifest;
    recovery?: RecoveryReport[];
    documents?: StoredDocument<unknown>[];
    error?: string;
  }>;
  create(root: string, input: { name: string; id?: string }): Promise<ProjectManifest>;
  open(root: string): Promise<ProjectManifest>;
  saveDocument(root: string, document: StoredDocument<unknown>): Promise<void>;
  loadDocument(root: string, id: string): Promise<StoredDocument<unknown> | null>;
  appendJournalEntry(root: string, documentId: string, entry: JournalEntry): Promise<void>;
  readJournal(root: string, documentId: string): Promise<JournalReadResult>;
  inspectRecovery(root: string): Promise<RecoveryReport[]>;
  listDocuments(root: string): Promise<StoredDocument<unknown>[]>;
  setWorkMode(root: string, mode: string): Promise<ProjectManifest>;
  saveAutopilot(root: string, snapshot: unknown): Promise<void>;
  loadAutopilot(root: string): Promise<unknown>;
}

declare global {
  interface Window {
    /** Present only when running inside the HI desktop shell. */
    hi?: {
      appInfo: () => Promise<{
        name: string;
        version: string;
        platform: string;
        electron: string;
      }>;
      isDesktop: true;
      project: HiProjectApi;
      settings: {
        get(): Promise<HiSettings>;
        update(patch: Partial<HiSettings>): Promise<HiSettings>;
        secretsStatus(ids: string[]): Promise<SecretStatus[]>;
        setSecret(id: string, value: string): Promise<void>;
        deleteSecret(id: string): Promise<void>;
      };
      ai: {
        chat(
          providerId: string,
          messages: ChatMessage[],
          requestId?: string,
          tools?: ChatTool[],
        ): Promise<
          { ok: true; text: string; toolCalls: ToolCall[] } | { ok: false; error: string }
        >;
        chatStream(
          providerId: string,
          messages: ChatMessage[],
          requestId: string,
          onDelta: (delta: string) => void,
          tools?: ChatTool[],
        ): Promise<
          { ok: true; text: string; toolCalls: ToolCall[] } | { ok: false; error: string }
        >;
        cancel(requestId: string): Promise<void>;
        listModels(
          providerId: string,
        ): Promise<{ ok: true; models: string[] } | { ok: false; error: string }>;
      };
    };
  }
}

export {};
