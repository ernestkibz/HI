/**
 * Project folder storage (M1 foundation).
 *
 * A project is a normal folder with a `.hi/` directory:
 *
 *   <project>/.hi/project.json            project manifest
 *   <project>/.hi/autopilot.json          saved Autopilot Review run
 *   <project>/.hi/documents/<id>.json     last committed document state
 *   <project>/.hi/journal/<id>.jsonl      append-only command journal
 *
 * Document files are written atomically (temp file, then rename) so a crash
 * cannot leave a half-written document. Journal reads tolerate a torn last
 * line from a crash mid-append and report it instead of throwing.
 *
 * This module is plain Node (`node:fs/promises`); it is not wired into the UI
 * yet and holds no Electron imports.
 */

import { appendFile, mkdir, readFile, rename, rm, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { JournalEntry } from './documentHost';
import type { AutopilotRunSnapshot } from './autopilot';
import { WORK_MODES, type WorkMode } from './hwp';

export const PROJECT_FORMAT_VERSION = 1;

export const HI_DIR = '.hi';
export const DOCUMENTS_DIR = 'documents';
export const JOURNAL_DIR = 'journal';
export const AUTOPILOT_FILE = 'autopilot.json';

export interface ProjectManifest {
  formatVersion: number;
  id: string;
  name: string;
  createdAt: string;
  /** Resolved HWP work mode for the project; Human-led unless changed. */
  workMode: WorkMode;
}

const WORK_MODE_VALUES: readonly WorkMode[] = WORK_MODES;

/** Older manifests have no mode; an unknown value falls back to Human-led. */
export function normalizeProjectWorkMode(value: unknown): WorkMode {
  return WORK_MODE_VALUES.includes(value as WorkMode) ? (value as WorkMode) : 'human-led';
}

export interface StoredDocument<TState = unknown> {
  formatVersion: number;
  id: string;
  /** HI app that owns this document, e.g. `sheets`. */
  app?: string;
  /** Human-readable document title. */
  title?: string;
  revision: number;
  state: TState;
  savedAt: string;
}

export interface JournalReadResult {
  entries: JournalEntry[];
  /** True when a torn or unparseable trailing line was discarded. */
  discardedTrailingLine: boolean;
}

export type RecoveryIssue = 'ok' | 'journal-ahead' | 'document-ahead' | 'journal-missing';

export interface RecoveryReport {
  documentId: string;
  documentRevision: number;
  journalRevision: number | null;
  issue: RecoveryIssue;
}

export class ProjectStoreError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ProjectStoreError';
    this.code = code;
  }
}

/** Document ids are file names; keep them to a safe slug. */
export function assertSafeDocumentId(id: string): string {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id) || id.includes('..')) {
    throw new ProjectStoreError(
      'INVALID_DOCUMENT_ID',
      `Document id must be a simple slug: ${JSON.stringify(id)}`,
    );
  }
  return id;
}

export function projectPaths(root: string) {
  const hi = path.join(root, HI_DIR);
  return {
    hi,
    manifest: path.join(hi, 'project.json'),
    autopilot: path.join(hi, AUTOPILOT_FILE),
    documents: path.join(hi, DOCUMENTS_DIR),
    journal: path.join(hi, JOURNAL_DIR),
    document: (id: string) =>
      path.join(hi, DOCUMENTS_DIR, `${assertSafeDocumentId(id)}.json`),
    journalFile: (id: string) =>
      path.join(hi, JOURNAL_DIR, `${assertSafeDocumentId(id)}.jsonl`),
  };
}

async function writeFileAtomic(target: string, contents: string): Promise<void> {
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, contents, 'utf8');
  await rename(temp, target);
}

export async function createProject(
  root: string,
  input: { name: string; id?: string; now?: string },
): Promise<ProjectManifest> {
  const paths = projectPaths(root);
  const manifest: ProjectManifest = {
    formatVersion: PROJECT_FORMAT_VERSION,
    id: input.id ?? `project-${Date.now().toString(36)}`,
    name: input.name,
    createdAt: input.now ?? new Date().toISOString(),
    workMode: 'human-led',
  };
  await mkdir(paths.documents, { recursive: true });
  await mkdir(paths.journal, { recursive: true });
  await writeFileAtomic(paths.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export async function openProject(root: string): Promise<ProjectManifest> {
  const raw = await readFile(projectPaths(root).manifest, 'utf8');
  const manifest = JSON.parse(raw) as ProjectManifest;
  if (manifest.formatVersion !== PROJECT_FORMAT_VERSION) {
    throw new ProjectStoreError(
      'UNSUPPORTED_FORMAT',
      `Project format ${manifest.formatVersion} is not supported by this build`,
    );
  }
  return { ...manifest, workMode: normalizeProjectWorkMode(manifest.workMode) };
}

/** Persist the resolved HWP work mode on the project manifest. */
export async function setProjectWorkMode(
  root: string,
  mode: WorkMode,
): Promise<ProjectManifest> {
  if (!WORK_MODES.includes(mode)) {
    throw new ProjectStoreError('INVALID_WORK_MODE', `Unknown work mode: ${String(mode)}`);
  }
  const manifest = await openProject(root);
  const next: ProjectManifest = { ...manifest, workMode: mode };
  await writeFileAtomic(projectPaths(root).manifest, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

/** Atomically save the last committed state of one document. */
export async function saveDocument<TState>(
  root: string,
  document: StoredDocument<TState>,
): Promise<void> {
  const paths = projectPaths(root);
  await mkdir(paths.documents, { recursive: true });
  await writeFileAtomic(
    paths.document(document.id),
    `${JSON.stringify({ ...document, formatVersion: PROJECT_FORMAT_VERSION }, null, 2)}\n`,
  );
}

export async function loadDocument<TState>(
  root: string,
  id: string,
): Promise<StoredDocument<TState> | null> {
  try {
    const raw = await readFile(projectPaths(root).document(id), 'utf8');
    return JSON.parse(raw) as StoredDocument<TState>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Save (or, with null, clear) the Autopilot Review run of the project.
 * The snapshot is plain JSON; a malformed file is ignored by loadAutopilotRun.
 */
export async function saveAutopilotRun(
  root: string,
  snapshot: AutopilotRunSnapshot | null,
): Promise<void> {
  const paths = projectPaths(root);
  if (snapshot === null) {
    await rm(paths.autopilot, { force: true });
    return;
  }
  await mkdir(paths.hi, { recursive: true });
  await writeFileAtomic(paths.autopilot, `${JSON.stringify(snapshot, null, 2)}\n`);
}

export async function loadAutopilotRun(root: string): Promise<AutopilotRunSnapshot | null> {
  let raw: string;
  try {
    raw = await readFile(projectPaths(root).autopilot, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    return JSON.parse(raw) as AutopilotRunSnapshot;
  } catch {
    return null;
  }
}

export async function appendJournalEntry(
  root: string,
  documentId: string,
  entry: JournalEntry,
): Promise<void> {
  const paths = projectPaths(root);
  await mkdir(paths.journal, { recursive: true });
  await appendFile(paths.journalFile(documentId), `${JSON.stringify(entry)}\n`, 'utf8');
}

export async function readJournal(
  root: string,
  documentId: string,
): Promise<JournalReadResult> {
  let raw: string;
  try {
    raw = await readFile(projectPaths(root).journalFile(documentId), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { entries: [], discardedTrailingLine: false };
    }
    throw error;
  }

  const entries: JournalEntry[] = [];
  const lines = raw.split('\n');
  let discardedTrailingLine = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    try {
      entries.push(JSON.parse(line) as JournalEntry);
    } catch {
      // Only the final line may be torn by a crash mid-append.
      if (index === lines.length - 1) {
        discardedTrailingLine = true;
        continue;
      }
      throw new ProjectStoreError(
        'CORRUPT_JOURNAL',
        `Unreadable journal line ${index + 1} in ${documentId}`,
      );
    }
  }
  return { entries, discardedTrailingLine };
}

/**
 * Compare each stored document with its journal and report which ones need
 * attention. Never repairs silently.
 */
export async function inspectRecovery(root: string): Promise<RecoveryReport[]> {
  const paths = projectPaths(root);
  let files: string[];
  try {
    files = await readdir(paths.documents);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }

  const reports: RecoveryReport[] = [];
  for (const file of files.filter((name) => name.endsWith('.json')).sort()) {
    const documentId = file.slice(0, -'.json'.length);
    const document = await loadDocument<unknown>(root, documentId);
    if (!document) continue;

    const journal = await readJournal(root, documentId);
    if (journal.entries.length === 0) {
      reports.push({
        documentId,
        documentRevision: document.revision,
        journalRevision: null,
        issue: 'journal-missing',
      });
      continue;
    }

    const journalRevision = journal.entries.reduce(
      (max, entry) => Math.max(max, entry.revision),
      0,
    );
    const issue: RecoveryIssue =
      journalRevision === document.revision
        ? 'ok'
        : journalRevision > document.revision
          ? 'journal-ahead'
          : 'document-ahead';

    reports.push({
      documentId,
      documentRevision: document.revision,
      journalRevision,
      issue,
    });
  }
  return reports;
}

/** Read every stored document in the project. */
export async function listDocuments(root: string): Promise<StoredDocument<unknown>[]> {
  const paths = projectPaths(root);
  let files: string[];
  try {
    files = await readdir(paths.documents);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }

  const documents: StoredDocument<unknown>[] = [];
  for (const file of files.filter((name) => name.endsWith('.json')).sort()) {
    const document = await loadDocument(root, file.slice(0, -'.json'.length));
    if (document) documents.push(document);
  }
  return documents;
}
