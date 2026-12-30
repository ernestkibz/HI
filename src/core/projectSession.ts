/**
 * Project session (M1 foundation).
 *
 * Glues the document host (command core) to the project folder store:
 * attach a document, execute commands, autosave its state + journal, and
 * reopen it later at the same revision.
 *
 * Plain Node; no Electron imports. The shell/UI talks to this through the
 * desktop bridge or the browser fallback.
 */

import { DocumentHost, type Actor, type CommandDefinition, type ExecuteRequest, type JournalEntry } from './documentHost';
import {
  PROJECT_FORMAT_VERSION,
  ProjectStoreError,
  appendJournalEntry,
  createProject,
  inspectRecovery,
  loadDocument,
  openProject,
  saveDocument,
  type ProjectManifest,
  type RecoveryReport,
} from './projectStore';

export interface DocumentSpec<TState> {
  id: string;
  /** Which HI app owns it, e.g. `sheets`. */
  app: string;
  title: string;
  initialState: TState;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  commands: readonly CommandDefinition<TState, any>[];
}

export interface DocumentSummary {
  id: string;
  app: string;
  title: string;
  revision: number;
}

export class ProjectSession {
  readonly root: string;
  readonly manifest: ProjectManifest;
  /** Recovery findings captured when the project was opened. */
  recovery: RecoveryReport[];

  private readonly hosts = new Map<string, DocumentHost<unknown>>();
  private readonly meta = new Map<string, { app: string; title: string }>();
  private readonly savedRevision = new Map<string, number>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly saveErrors: unknown[] = [];
  private readonly now: () => string;

  private constructor(
    root: string,
    manifest: ProjectManifest,
    recovery: RecoveryReport[],
    now: () => string,
  ) {
    this.root = root;
    this.manifest = manifest;
    this.recovery = recovery;
    this.now = now;
  }

  static async create(
    root: string,
    name: string,
    options: { id?: string; now?: () => string } = {},
  ): Promise<ProjectSession> {
    const now = options.now ?? (() => new Date().toISOString());
    const manifest = await createProject(root, { name, id: options.id, now: now() });
    return new ProjectSession(root, manifest, [], now);
  }

  static async open(
    root: string,
    options: { now?: () => string } = {},
  ): Promise<ProjectSession> {
    const now = options.now ?? (() => new Date().toISOString());
    const manifest = await openProject(root);
    const recovery = await inspectRecovery(root);
    return new ProjectSession(root, manifest, recovery, now);
  }

  /** Attach a document, restoring its saved state and revision when present. */
  async attachDocument<TState>(spec: DocumentSpec<TState>): Promise<DocumentHost<TState>> {
    const stored = await loadDocument<TState>(this.root, spec.id);
    const host = new DocumentHost<TState>(
      spec.id,
      stored?.state ?? spec.initialState,
      spec.commands,
      { now: this.now, startRevision: stored?.revision ?? 0 },
    );
    this.hosts.set(spec.id, host as DocumentHost<unknown>);
    this.meta.set(spec.id, { app: spec.app, title: spec.title });
    this.savedRevision.set(spec.id, stored?.revision ?? 0);
    return host;
  }

  host<TState>(documentId: string): DocumentHost<TState> {
    const host = this.hosts.get(documentId);
    if (!host) throw new ProjectStoreError('UNKNOWN_DOCUMENT', `Not attached: ${documentId}`);
    return host as DocumentHost<TState>;
  }

  hasDocument(documentId: string): boolean {
    return this.hosts.has(documentId);
  }

  documents(): DocumentSummary[] {
    return [...this.hosts.entries()].map(([id, host]) => {
      const meta = this.meta.get(id);
      return {
        id,
        app: meta?.app ?? 'unknown',
        title: meta?.title ?? id,
        revision: host.revision,
      };
    });
  }

  /** Execute a command and schedule an autosave of the result. */
  async execute(documentId: string, request: ExecuteRequest): Promise<JournalEntry> {
    const host = this.host(documentId);
    const entry = host.execute(request);
    this.scheduleSave(documentId);
    return entry;
  }

  async undo(documentId: string, entryId: string, actor: Actor): Promise<JournalEntry> {
    const host = this.host(documentId);
    const entry = host.undo(entryId, actor);
    this.scheduleSave(documentId);
    return entry;
  }

  async redo(documentId: string, actor: Actor): Promise<JournalEntry | null> {
    const host = this.host(documentId);
    const entry = host.redo(actor);
    if (entry) this.scheduleSave(documentId);
    return entry;
  }

  /** Queue a save for a document without changing it. */
  scheduleSave(documentId: string): void {
    const prior = this.pending.get(documentId) ?? Promise.resolve();
    const run = prior
      .then(() => this.persist(documentId))
      .catch((error: unknown) => {
        this.saveErrors.push(error);
      });
    this.pending.set(documentId, run);
  }

  /** Write the journal entries since the last save, then the state snapshot. */
  async persist(documentId: string): Promise<void> {
    const host = this.host(documentId);
    const saved = this.savedRevision.get(documentId) ?? 0;
    const fresh = host.journal().filter((entry) => entry.revision > saved);
    for (const entry of fresh) {
      await appendJournalEntry(this.root, documentId, entry);
    }
    await saveDocument(this.root, {
      formatVersion: PROJECT_FORMAT_VERSION,
      id: documentId,
      revision: host.revision,
      state: host.state,
      savedAt: this.now(),
    });
    this.savedRevision.set(documentId, host.revision);
  }

  /** Wait for every queued autosave to finish. */
  async flush(): Promise<void> {
    await Promise.all([...this.pending.values()]);
  }

  get lastSaveError(): unknown {
    return this.saveErrors[this.saveErrors.length - 1] ?? null;
  }
}
