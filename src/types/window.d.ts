import type { JournalEntry } from '../core/documentHost';
import type {
  JournalReadResult,
  ProjectManifest,
  RecoveryReport,
  StoredDocument,
} from '../core/projectStore';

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
    };
  }
}

export {};
