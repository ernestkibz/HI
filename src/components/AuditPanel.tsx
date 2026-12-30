import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, RefreshCw, ScrollText, Search, User } from 'lucide-react';
import type { AuditRecord, AuditSource } from '../core/audit';
import { useProject } from '../context/ProjectContext';

type SourceFilter = 'all' | AuditSource;

const MAX_VISIBLE_RECORDS = 300;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatAuditTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Read-only view of the open project's activity: project-level HWP events and
 * every document's command journal, newest first. The trail is the persisted
 * history, not a separate log, so it can be reopened and checked later.
 */
export const AuditPanel: React.FC = () => {
  const { session, root } = useProject();
  const [records, setRecords] = useState<AuditRecord[]>([]);
  const [source, setSource] = useState<SourceFilter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!session) {
      setRecords([]);
      setError(null);
      setLoading(false);
      return;
    }
    const request = requestRef.current + 1;
    requestRef.current = request;
    setLoading(true);
    setError(null);
    try {
      const next = await session.auditTrail();
      if (requestRef.current === request) setRecords(next);
    } catch (err) {
      if (requestRef.current === request) setError(errorMessage(err));
    } finally {
      if (requestRef.current === request) setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
    return () => {
      requestRef.current += 1;
    };
    // Re-read whenever the project changes, and when this tab is mounted.
  }, [load, root]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return records.filter((record) => {
      if (source !== 'all' && record.source !== source) return false;
      if (!needle) return true;
      return [
        record.command,
        record.detail,
        record.actor,
        record.actorKind,
        record.documentId ?? '',
        record.documentTitle ?? '',
        record.risk,
      ].some((value) => value.toLowerCase().includes(needle));
    });
  }, [records, source, query]);

  const visible = filtered.slice(0, MAX_VISIBLE_RECORDS);
  const humanCount = records.filter((record) => record.actorKind === 'human').length;
  const machineCount = records.length - humanCount;

  if (!session) {
    return (
      <div className="flex-1 overflow-y-auto p-4 text-[11.5px] text-[#465a78] dark:text-[#8ea4c6]">
        <div className="p-3 border border-dashed border-[#c9d5e6] dark:border-[#1b2a47]">
          Open a project to see its audit trail. The trail is read from the project&apos;s HWP and
          document journals.
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-[12px]"
      data-testid="audit-panel"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8] dark:text-[#38bdf8]">
            <ScrollText className="h-3.5 w-3.5" /> Project audit trail
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-[#465a78] dark:text-[#8ea4c6]">
            Persisted HWP and document journals, newest first. Read-only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh audit trail"
          className="shrink-0 h-7 px-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.1em] border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <label className="block">
          <span className="sr-only">Filter audit entries by source</span>
          <select
            aria-label="Filter audit entries by source"
            value={source}
            onChange={(event) => setSource(event.target.value as SourceFilter)}
            className="w-full h-8 px-2 text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa]"
          >
            <option value="all">All sources</option>
            <option value="hwp">HWP events</option>
            <option value="document">Document commands</option>
          </select>
        </label>
        <label className="relative block">
          <span className="sr-only">Search audit trail</span>
          <Search className="pointer-events-none absolute left-2 top-2.5 h-3 w-3 text-[#64748b]" />
          <input
            type="search"
            aria-label="Search audit trail"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search command or actor"
            className="w-full h-8 pl-7 pr-2 text-[11px] bg-white dark:bg-[#05080f] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa] placeholder:text-[#64748b]"
          />
        </label>
      </div>

      <div
        className="flex items-center justify-between text-[10px] font-mono text-[#465a78] dark:text-[#8ea4c6]"
        aria-live="polite"
      >
        <span>
          {records.length} entr{records.length === 1 ? 'y' : 'ies'}
          {filtered.length !== records.length ? ` · ${filtered.length} shown` : ''}
        </span>
        <span>
          {humanCount} human · {machineCount} machine
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="p-2.5 border border-red-500/60 bg-red-500/5 text-[11px] text-red-600 dark:text-red-400"
        >
          The audit trail could not be read: {error}
        </div>
      )}

      {loading && records.length === 0 && !error && (
        <p className="p-3 text-[11px] text-[#465a78] dark:text-[#8ea4c6]">
          Reading the project journals…
        </p>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="p-3 border border-dashed border-[#c9d5e6] dark:border-[#1b2a47] text-[11px] text-[#465a78] dark:text-[#8ea4c6]">
          {records.length === 0
            ? 'No audited activity yet. Make a document change, change the work mode, pause AI, or record a handoff; it will appear here after it is journaled.'
            : 'No entries match these filters.'}
        </div>
      )}

      {visible.length > 0 && (
        <ol className="space-y-2">
          {visible.map((record) => {
            const machine = record.actorKind !== 'human';
            return (
              <li
                key={record.id}
                data-testid="audit-entry"
                className="p-2.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0c1425]"
              >
                <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#465a78] dark:text-[#8ea4c6]">
                  <span title={record.at}>{formatAuditTime(record.at)}</span>
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      machine
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-[#1d4ed8] dark:text-[#38bdf8]'
                    }`}
                  >
                    {machine ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
                    {record.actorKind}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-[11.5px] font-semibold text-[#081224] dark:text-[#edf2fa]">
                    {record.actor}
                  </span>
                  <span className="shrink-0 text-[9.5px] font-mono uppercase text-[#465a78] dark:text-[#8ea4c6]">
                    {record.source === 'hwp'
                      ? 'HWP'
                      : record.documentTitle ?? record.documentId ?? 'Document'}
                  </span>
                </div>
                <div className="mt-1.5 font-mono text-[10.5px] text-[#1e3a8a] dark:text-[#93c5fd] break-words">
                  {record.command}
                </div>
                {record.detail && (
                  <p className="mt-1 text-[11px] leading-snug text-[#081224] dark:text-[#edf2fa] break-words">
                    {record.detail}
                  </p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] font-mono text-[#465a78] dark:text-[#8ea4c6]">
                  <span>risk: {record.risk}</span>
                  <span>{record.reversible ? 'reversible' : 'not reversible'}</span>
                  {record.revision !== null && <span>revision {record.revision}</span>}
                  {record.documentId && record.source === 'document' && (
                    <span title={`Document ${record.documentId}`}>{record.documentId}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {filtered.length > MAX_VISIBLE_RECORDS && (
        <p className="text-[10px] text-[#465a78] dark:text-[#8ea4c6]">
          Showing the newest {MAX_VISIBLE_RECORDS} of {filtered.length} entries. Use the search or
          source filter to narrow the trail.
        </p>
      )}
    </div>
  );
};
