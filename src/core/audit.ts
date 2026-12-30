/**
 * Audit trail view (M2): reads the project's hwp journal and each document's
 * journal into one newest-first list of who did what, when. It only reads —
 * nothing in the viewer changes the project.
 */

import type { JournalEntry } from './documentHost';

export type AuditSource = 'hwp' | 'document';

export interface AuditRecord {
  id: string;
  /** When the entry was committed (ISO string). */
  at: string;
  source: AuditSource;
  /** The document the entry belongs to; null for project-level hwp entries. */
  documentId: string | null;
  /** Human-readable document title when the stored document has one. */
  documentTitle: string | null;
  command: string;
  /** Actor label when there is one, else the actor id. */
  actor: string;
  actorKind: string;
  risk: string;
  reversible: boolean;
  /** Human sentence for known HWP commands, otherwise empty. */
  detail: string;
  revision: number | null;
}

/** A short human sentence for the HWP journal commands. */
export function describeAuditEntry(command: string, args: unknown): string {
  const record = (
    args && typeof args === 'object' ? args : {}
  ) as Record<string, unknown>;
  switch (command) {
    case 'hwp.mode.change':
      return `Work mode ${String(record.previous ?? '?')} → ${String(record.next ?? '?')}`;
    case 'hwp.pause':
      return 'AI work paused';
    case 'hwp.resume':
      return 'AI work resumed';
    case 'hwp.handoff.offer':
      return `Handoff offered at revision ${String(record.baseRevision ?? '?')}: ${String(
        record.summary ?? '',
      )}`;
    case 'hwp.handoff.accept':
      return `Handoff accepted: ${String(record.summary ?? '')}`;
    case 'hwp.handoff.decline':
      return `Handoff declined: ${String(record.summary ?? '')}`;
    case 'hwp.handoff.stale':
      return `Handoff stale — the document moved: ${String(record.summary ?? '')}`;
    case 'hwp.handoff.takeover':
      return 'Human took over the work';
    default:
      return summarizeCommandArgs(args);
  }
}

const MAX_DETAIL_LENGTH = 180;

/**
 * A one-line summary of a document command's arguments. Audit entries must be
 * searchable by what actually changed (a cell value, a name), but never grow
 * with an entire file's contents.
 */
function summarizeCommandArgs(args: unknown): string {
  if (args === null || args === undefined) return '';
  if (typeof args === 'string') return truncate(args);
  if (typeof args === 'number' || typeof args === 'boolean') return String(args);
  if (Array.isArray(args)) return args.length ? truncate(JSON.stringify(args)) : '';
  if (typeof args === 'object') {
    return Object.keys(args as Record<string, unknown>).length
      ? truncate(JSON.stringify(args))
      : '';
  }
  return '';
}

function truncate(value: string): string {
  return value.length > MAX_DETAIL_LENGTH
    ? `${value.slice(0, MAX_DETAIL_LENGTH - 1)}…`
    : value;
}

export function auditRecordsFromJournal(
  entries: readonly JournalEntry[],
  source: AuditSource,
  documentId: string | null,
  documentTitle: string | null = null,
): AuditRecord[] {
  return entries.map((entry) => ({
    id: `${source}:${documentId ?? 'project'}:${entry.id}`,
    at: entry.committedAt,
    source,
    documentId,
    documentTitle,
    command: entry.command,
    actor: entry.actor.label ?? entry.actor.id,
    actorKind: entry.actor.kind,
    risk: entry.risk,
    reversible: entry.reversible,
    detail: describeAuditEntry(entry.command, entry.args),
    revision: source === 'document' ? entry.revision : null,
  }));
}

/** Newest first; entries with the same time keep their incoming order. */
export function sortAuditRecords(records: readonly AuditRecord[]): AuditRecord[] {
  return [...records].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
