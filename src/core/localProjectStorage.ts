/**
 * Browser (non-Electron) fallback project storage backed by localStorage.
 *
 * Used by `bun run dev` outside the desktop shell so the app still has real
 * persistence. Desktop builds always use the Electron IPC storage instead.
 */

import type { JournalEntry } from './documentHost';
import type { AutopilotRunSnapshot } from './autopilot';
import type { ProjectStorage } from './projectStorage';
import type {
  JournalReadResult,
  ProjectManifest,
  RecoveryReport,
  StoredDocument,
} from './projectStore';

interface LocalProject {
  manifest: ProjectManifest;
  documents: Record<string, StoredDocument<unknown>>;
  journals: Record<string, JournalEntry[]>;
  autopilot?: AutopilotRunSnapshot | null;
}

function keyFor(root: string): string {
  return `hi.project.${root}`;
}

function readProject(root: string): LocalProject {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(keyFor(root)) : null;
  if (!raw) throw new Error(`No HI project stored at ${root}`);
  return JSON.parse(raw) as LocalProject;
}

function writeProject(root: string, project: LocalProject): void {
  localStorage.setItem(keyFor(root), JSON.stringify(project));
}

export const localProjectStorage: ProjectStorage = {
  async createProject(root, input) {
    const manifest: ProjectManifest = {
      formatVersion: 1,
      id: input.id ?? `project-${Date.now().toString(36)}`,
      name: input.name,
      createdAt: input.now ?? new Date().toISOString(),
      workMode: 'human-led',
    };
    writeProject(root, { manifest, documents: {}, journals: {} });
    return manifest;
  },

  async openProject(root) {
    return readProject(root).manifest;
  },

  async saveDocument(root, document) {
    const project = readProject(root);
    project.documents[document.id] = document;
    writeProject(root, project);
  },

  async loadDocument(root, id) {
    const project = readProject(root);
    return (project.documents[id] ?? null) as never;
  },

  async appendJournalEntry(root, documentId, entry) {
    const project = readProject(root);
    project.journals[documentId] = [...(project.journals[documentId] ?? []), entry];
    writeProject(root, project);
  },

  async readJournal(root, documentId): Promise<JournalReadResult> {
    const project = readProject(root);
    return { entries: project.journals[documentId] ?? [], discardedTrailingLine: false };
  },

  async inspectRecovery(root): Promise<RecoveryReport[]> {
    let project: LocalProject;
    try {
      project = readProject(root);
    } catch {
      return [];
    }
    return Object.entries(project.documents).map(([documentId, document]) => {
      const entries = project.journals[documentId] ?? [];
      const journalRevision = entries.length
        ? entries.reduce((max, entry) => Math.max(max, entry.revision), 0)
        : null;
      return {
        documentId,
        documentRevision: document.revision,
        journalRevision,
        issue:
          journalRevision === null
            ? 'journal-missing'
            : journalRevision === document.revision
              ? 'ok'
              : journalRevision > document.revision
                ? 'journal-ahead'
                : 'document-ahead',
      };
    });
  },

  async listDocuments(root) {
    return Object.values(readProject(root).documents);
  },

  async setWorkMode(root, mode) {
    const project = readProject(root);
    project.manifest = { ...project.manifest, workMode: mode };
    writeProject(root, project);
    return project.manifest;
  },

  async saveAutopilotRun(root, snapshot) {
    const project = readProject(root);
    project.autopilot = snapshot;
    writeProject(root, project);
  },

  async loadAutopilotRun(root) {
    return readProject(root).autopilot ?? null;
  },
};
