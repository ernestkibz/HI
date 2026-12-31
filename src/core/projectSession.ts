/**
 * Project session (M1 foundation).
 *
 * Glues the document host (command core) to a project folder: attach a
 * document, execute commands, autosave its state + journal, and reopen it
 * later at the same revision.
 *
 * Storage comes from a ProjectStorage implementation: the filesystem in Node,
 * or the Electron IPC bridge in the renderer.
 */

import {
  DocumentHost,
  type Actor,
  type CommandDefinition,
  type ExecuteRequest,
  type JournalEntry,
} from './documentHost';
import type { WorkMode } from './hwp';
import {
  PROJECT_FORMAT_VERSION,
  ProjectStoreError,
  type ProjectManifest,
  type RecoveryReport,
  type StoredDocument,
} from './projectFormat';
import type { ProjectStorage } from './projectStorage';
import {
  HandoffError,
  HwpHandoffLog,
  handoffParty,
  type HandoffRecord,
} from './hwpHandoff';
import {
  auditRecordsFromJournal,
  sortAuditRecords,
  type AuditRecord,
} from './audit';

export interface DocumentSpec<TState> {
  id: string;
  /** Which HI app owns it, e.g. `sheets`. */
  app: string;
  title: string;
  initialState: TState;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  commands: readonly CommandDefinition<TState, any>[];
  /** Optional upgrader for states saved by an older document schema. */
  migrate?: (saved: unknown) => TState;
}

export interface DocumentSummary {
  id: string;
  app: string;
  title: string;
  revision: number;
}

export interface ProjectSessionOptions {
  storage?: ProjectStorage;
  now?: () => string;
}

/**
 * Default storage is the Node filesystem, loaded lazily so the browser
 * renderer never imports Node APIs when it supplies its own storage.
 */
async function resolveStorage(options: ProjectSessionOptions): Promise<ProjectStorage> {
  if (options.storage) return options.storage;
  const { fsProjectStorage } = await import('./fsProjectStorage');
  return fsProjectStorage;
}

export class ProjectSession {
  readonly root: string;
  readonly manifest: ProjectManifest;
  /** Recovery findings captured when the project was opened. */
  recovery: RecoveryReport[];

  private readonly storage: ProjectStorage;
  private readonly hosts = new Map<string, DocumentHost<unknown>>();
  private readonly meta = new Map<string, { app: string; title: string }>();
  private readonly savedRevision = new Map<string, number>();
  private readonly pending = new Map<string, Promise<void>>();
  /** Work-mode audit and manifest writes queued by setWorkMode. */
  private readonly pendingWorkModeWrites: Promise<unknown>[] = [];
  /** Handoff audits must land in decision order when two writes overlap. */
  private handoffWrite: Promise<void> = Promise.resolve();
  private readonly saveErrors: unknown[] = [];
  private readonly now: () => string;
  /** Resolved HWP work mode for this session; hosts read it on every command. */
  private workModeValue: WorkMode = 'human-led';
  /** True after a human pressed pause: machine actors cannot write until resumed. */
  private pausedValue = false;
  /** Human–AI handoff records for this project (persisted in the hwp journal). */
  private readonly handoffLog: HwpHandoffLog;

  private constructor(
    root: string,
    manifest: ProjectManifest,
    recovery: RecoveryReport[],
    storage: ProjectStorage,
    now: () => string,
  ) {
    this.root = root;
    this.manifest = manifest;
    this.recovery = recovery;
    this.storage = storage;
    this.now = now;
    this.workModeValue = manifest.workMode ?? 'human-led';
    this.handoffLog = new HwpHandoffLog({ now });
  }

  static async create(
    root: string,
    name: string,
    options: { id?: string } & ProjectSessionOptions = {},
  ): Promise<ProjectSession> {
    const storage = await resolveStorage(options);
    const now = options.now ?? (() => new Date().toISOString());
    const manifest = await storage.createProject(root, { name, id: options.id, now: now() });
    return new ProjectSession(root, manifest, [], storage, now);
  }

  /** Bind to a project whose manifest the caller already loaded. */
  static hydrate(
    root: string,
    manifest: ProjectManifest,
    recovery: RecoveryReport[] = [],
    options: ProjectSessionOptions = {},
  ): ProjectSession {
    if (!options.storage) {
      throw new ProjectStoreError(
        'STORAGE_REQUIRED',
        'ProjectSession.hydrate needs a storage implementation; the renderer supplies the Electron IPC or browser storage',
      );
    }
    const storage = options.storage;
    const now = options.now ?? (() => new Date().toISOString());
    return new ProjectSession(root, manifest, recovery, storage, now);
  }

  static async open(root: string, options: ProjectSessionOptions = {}): Promise<ProjectSession> {
    const storage = await resolveStorage(options);
    const now = options.now ?? (() => new Date().toISOString());
    const manifest = await storage.openProject(root);
    const recovery = await storage.inspectRecovery(root);
    const session = new ProjectSession(root, manifest, recovery, storage, now);
    // Handoff records are replayed from the hwp journal, last state per id.
    const journal = await storage.readJournal(root, 'hwp');
    const byId = new Map<string, HandoffRecord>();
    for (const entry of journal.entries) {
      if (!entry.command.startsWith('hwp.handoff.')) continue;
      const record = entry.args as unknown as HandoffRecord | undefined;
      if (!record || typeof record !== 'object' || typeof record.id !== 'string') continue;
      byId.set(record.id, record);
    }
    session.handoffLog.restore([...byId.values()]);
    return session;
  }

  /** Attach a document, restoring its saved state and revision when present. */
  async attachDocument<TState>(spec: DocumentSpec<TState>): Promise<DocumentHost<TState>> {
    const stored = await this.storage.loadDocument<TState>(this.root, spec.id);
    const initialState = stored
      ? spec.migrate
        ? spec.migrate(stored.state)
        : stored.state
      : spec.initialState;
    const host = new DocumentHost<TState>(
      spec.id,
      initialState,
      spec.commands,
      {
        now: this.now,
        startRevision: stored?.revision ?? 0,
        // While paused, the host sees Human-led, so no machine actor can write.
        workMode: () => (this.pausedValue ? 'human-led' : this.workModeValue),
      },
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

  /** The resolved HWP work mode for this session (Human-led until changed). */
  get workMode(): WorkMode {
    return this.workModeValue;
  }

  /** A human changes the session's work mode; hosts enforce it from then on. */
  setWorkMode(mode: WorkMode): void {
    const previous = this.workModeValue;
    if (previous === mode) return;
    this.workModeValue = mode;

    // Audit trail for the change (actor, time, scope, previous and new mode).
    const entry: JournalEntry = {
      id: `hwp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      command: 'hwp.mode.change',
      args: { scope: 'session', previous, next: mode },
      actor: { id: 'local-human', kind: 'human', label: 'You' },
      baseRevision: 0,
      revision: 0,
      committedAt: this.now(),
      risk: 'system',
      reversible: false,
    };
    this.pendingWorkModeWrites.push(
      this.storage.appendJournalEntry(this.root, 'hwp', entry).catch(() => undefined),
      this.storage.setWorkMode(this.root, mode).catch(() => undefined),
    );
  }

  /** True when a human paused AI/automation writes for this session. */
  get aiPaused(): boolean {
    return this.pausedValue;
  }

  /**
   * A human pauses or resumes AI/automation work. A pause takes effect at the
   * next command boundary: every command is atomic here, so no machine write
   * lands while paused. The human can still edit; the pause is audited in the
   * HWP journal. It is remembered for this session only.
   */
  setAiPaused(paused: boolean, actor: Actor): void {
    if (actor.kind !== 'human') {
      throw new ProjectStoreError('HUMAN_ONLY', 'Only a human can pause or resume AI work');
    }
    if (this.pausedValue === paused) return;
    this.pausedValue = paused;
    const entry: JournalEntry = {
      id: `hwp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      command: paused ? 'hwp.pause' : 'hwp.resume',
      args: { scope: 'session' },
      actor,
      baseRevision: 0,
      revision: 0,
      committedAt: this.now(),
      risk: 'system',
      reversible: false,
    };
    this.pendingWorkModeWrites.push(
      this.storage.appendJournalEntry(this.root, 'hwp', entry).catch(() => undefined),
    );
  }

  /** All handoff records for this project, oldest first. */
  get handoffs(): readonly HandoffRecord[] {
    return this.handoffLog.all();
  }

  /** Handoffs offered and not yet accepted, declined or stale. */
  pendingHandoffs(): HandoffRecord[] {
    return this.handoffLog.pending();
  }

  /**
   * Offer a handoff for the document: a human offers the AI the work, or the
   * AI asks the human to take over. The record names the current revision.
   */
  offerHandoff(
    input: {
      scope: string;
      documentId: string;
      summary: string;
      openDecisions?: string[];
    },
    actor: Actor,
  ): HandoffRecord {
    const host = this.hosts.get(input.documentId);
    if (!host) {
      throw new ProjectStoreError('UNKNOWN_DOCUMENT', `Not attached: ${input.documentId}`);
    }
    const from = handoffParty(actor);
    const record = this.handoffLog.offer({
      from,
      to: from === 'human' ? 'ai' : 'human',
      scope: input.scope,
      documentId: input.documentId,
      baseRevision: host.revision,
      checkpointRevision: host.revision,
      summary: input.summary,
      openDecisions: input.openDecisions,
    });
    this.auditHandoff('hwp.handoff.offer', record, actor);
    return record;
  }

  /** The recipient accepts; refused as stale when the document has moved. */
  acceptHandoff(id: string, actor: Actor): HandoffRecord {
    const record = this.handoffLog.find(id);
    if (!record) throw new HandoffError('UNKNOWN_HANDOFF', `No handoff with id ${id}`);
    const host = this.hosts.get(record.documentId);
    if (!host) {
      throw new ProjectStoreError('UNKNOWN_DOCUMENT', `Not attached: ${record.documentId}`);
    }
    try {
      const accepted = this.handoffLog.accept(id, actor, host.revision);
      this.auditHandoff('hwp.handoff.accept', accepted, actor);
      return accepted;
    } catch (error) {
      if (error instanceof HandoffError && error.code === 'STALE') {
        this.auditHandoff('hwp.handoff.stale', record, actor);
      }
      throw error;
    }
  }

  /** The recipient declines; the work stays where it is. */
  declineHandoff(id: string, actor: Actor): HandoffRecord {
    const declined = this.handoffLog.decline(id, actor);
    this.auditHandoff('hwp.handoff.decline', declined, actor);
    return declined;
  }

  /**
   * A human takes over: immediate, unilateral, and the session returns to
   * Human-led (so no machine actor can keep writing).
   */
  takeover(scope: string, documentId: string, actor: Actor): HandoffRecord {
    const host = this.hosts.get(documentId);
    if (!host) throw new ProjectStoreError('UNKNOWN_DOCUMENT', `Not attached: ${documentId}`);
    const record = this.handoffLog.takeover(actor, {
      scope,
      documentId,
      baseRevision: host.revision,
    });
    this.auditHandoff('hwp.handoff.takeover', record, actor);
    this.setWorkMode('human-led');
    return record;
  }

  private auditHandoff(command: string, record: HandoffRecord, actor: Actor): void {
    const entry: JournalEntry = {
      id: `hwp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      command,
      args: { ...record, openDecisions: [...record.openDecisions] },
      actor,
      baseRevision: record.baseRevision,
      revision: 0,
      committedAt: this.now(),
      risk: 'system',
      reversible: false,
    };
    this.handoffWrite = this.handoffWrite
      .then(() => this.storage.appendJournalEntry(this.root, 'hwp', entry))
      .catch(() => undefined);
    this.pendingWorkModeWrites.push(this.handoffWrite);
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

  /** Read the stored document list without attaching the documents. */
  async storedDocuments(): Promise<StoredDocument<unknown>[]> {
    return this.storage.listDocuments(this.root);
  }

  /**
   * The project's full activity trail: project-level HWP entries and every
   * document journal, newest first. Pending autosave and HWP journal writes
   * are flushed first so the viewer never shows a stale history. Reading the
   * trail changes no document.
   */
  async auditTrail(): Promise<AuditRecord[]> {
    await this.flush();
    const hwpJournal = await this.storage.readJournal(this.root, 'hwp');
    const records = auditRecordsFromJournal(hwpJournal.entries, 'hwp', null);

    const documents = await this.storage.listDocuments(this.root);
    const titles = new Map<string, string>();
    for (const document of documents) {
      if (document.title) titles.set(document.id, document.title);
    }
    // A document can be attached before its first save; no journal exists for
    // it yet, so it contributes nothing to the trail.
    const ids = new Set<string>([...documents.map((document) => document.id), ...this.hosts.keys()]);
    for (const id of [...ids].sort()) {
      if (id === 'hwp') continue;
      const journal = await this.storage.readJournal(this.root, id);
      records.push(
        ...auditRecordsFromJournal(journal.entries, 'document', id, titles.get(id) ?? null),
      );
    }
    return sortAuditRecords(records);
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

  /** Undo the most recent undoable change on a document. */
  async undoLast(documentId: string, actor: Actor): Promise<JournalEntry | null> {
    const host = this.host(documentId);
    const entry = host.undoLast(actor);
    if (entry) this.scheduleSave(documentId);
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
      await this.storage.appendJournalEntry(this.root, documentId, entry);
    }
    const meta = this.meta.get(documentId);
    await this.storage.saveDocument(this.root, {
      formatVersion: PROJECT_FORMAT_VERSION,
      id: documentId,
      app: meta?.app,
      title: meta?.title,
      revision: host.revision,
      state: host.state,
      savedAt: this.now(),
    });
    this.savedRevision.set(documentId, host.revision);
  }

  /** Wait for every queued autosave, mode audit and manifest write to finish. */
  async flush(): Promise<void> {
    await Promise.all([...this.pending.values(), ...this.pendingWorkModeWrites]);
  }

  get lastSaveError(): unknown {
    return this.saveErrors[this.saveErrors.length - 1] ?? null;
  }
}
