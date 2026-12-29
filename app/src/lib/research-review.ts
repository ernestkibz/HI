/** HI-owned literature-review model: evidence tables and reading queue. */

export type EvidenceColumnType = 'text' | 'yesno' | 'rating' | 'notes' | 'reference';

export interface EvidenceColumn {
  id: string;
  name: string;
  type: EvidenceColumnType;
}

export interface EvidenceRow {
  id: string;
  values: Record<string, string>;
}

export interface EvidenceTable {
  columns: EvidenceColumn[];
  rows: EvidenceRow[];
}

export type ReadingPriority = 'high' | 'medium' | 'low';
export type ReadingStatus = 'unread' | 'reading' | 'read' | 'skipped';

export interface ReadingQueueItem {
  key: string;
  priority: ReadingPriority;
  status: ReadingStatus;
  note: string;
  added: number;
}

export interface ReviewState {
  evidence: EvidenceTable;
  queue: ReadingQueueItem[];
}

export const EMPTY_REVIEW_STATE: ReviewState = { evidence: { columns: [], rows: [] }, queue: [] };

const COLUMN_TYPES: EvidenceColumnType[] = ['text', 'yesno', 'rating', 'notes', 'reference'];
const PRIORITIES: ReadingPriority[] = ['high', 'medium', 'low'];
const STATUSES: ReadingStatus[] = ['unread', 'reading', 'read', 'skipped'];

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export const DEFAULT_EVIDENCE_COLUMNS: EvidenceColumn[] = [
  { id: 'study', name: 'Study', type: 'reference' },
  { id: 'sample', name: 'Sample size', type: 'text' },
  { id: 'effect', name: 'Effect', type: 'text' },
  { id: 'quality', name: 'Quality', type: 'rating' },
];

/** Accepts untrusted JSON for the review state file and returns a bounded model. */
export function normaliseReviewState(input: unknown): ReviewState {
  if (!input || typeof input !== 'object') return { evidence: { columns: [], rows: [] }, queue: [] };
  const raw = input as { evidence?: unknown; queue?: unknown };
  const table = raw.evidence && typeof raw.evidence === 'object' ? (raw.evidence as Partial<EvidenceTable>) : {};
  const columns: EvidenceColumn[] = [];
  const columnIds = new Set<string>();
  if (Array.isArray(table.columns)) {
    for (const item of table.columns) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<EvidenceColumn>;
      const name = clean(entry.name);
      const id = clean(entry.id);
      if (!name || !id || columnIds.has(id)) continue;
      columnIds.add(id);
      columns.push({
        id,
        name,
        type: COLUMN_TYPES.includes(entry.type as EvidenceColumnType) ? (entry.type as EvidenceColumnType) : 'text',
      });
      if (columns.length >= 40) break;
    }
  }
  const rows: EvidenceRow[] = [];
  if (Array.isArray(table.rows)) {
    for (const item of table.rows) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<EvidenceRow>;
      const id = clean(entry.id);
      if (!id) continue;
      const values: Record<string, string> = {};
      if (entry.values && typeof entry.values === 'object') {
        for (const column of columns) {
          const value = (entry.values as Record<string, unknown>)[column.id];
          if (typeof value === 'string') values[column.id] = value.slice(0, 10_000);
        }
      }
      rows.push({ id, values });
      if (rows.length >= 2_000) break;
    }
  }
  const queue: ReadingQueueItem[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.queue)) {
    for (const item of raw.queue) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<ReadingQueueItem>;
      const key = clean(entry.key);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      queue.push({
        key,
        priority: PRIORITIES.includes(entry.priority as ReadingPriority) ? (entry.priority as ReadingPriority) : 'medium',
        status: STATUSES.includes(entry.status as ReadingStatus) ? (entry.status as ReadingStatus) : 'unread',
        note: clean(entry.note),
        added: Number.isFinite(entry.added) ? Number(entry.added) : Date.now(),
      });
      if (queue.length >= 5_000) break;
    }
  }
  return { evidence: { columns, rows }, queue };
}

function nextId(prefix: string, taken: Set<string>): string {
  let index = 1;
  while (taken.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

export function addEvidenceColumn(state: ReviewState, name: string, type: EvidenceColumnType): ReviewState {
  const text = name.trim();
  if (!text) return state;
  const taken = new Set(state.evidence.columns.map((column) => column.id));
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'column';
  const id = taken.has(slug) ? nextId(slug, taken) : slug;
  return {
    ...state,
    evidence: {
      ...state.evidence,
      columns: [...state.evidence.columns, { id, name: text, type }],
    },
  };
}

export function deleteEvidenceColumn(state: ReviewState, id: string): ReviewState {
  return {
    evidence: {
      columns: state.evidence.columns.filter((column) => column.id !== id),
      rows: state.evidence.rows.map((row) => {
        const values = { ...row.values };
        delete values[id];
        return { ...row, values };
      }),
    },
    queue: state.queue,
  };
}

/** Adds a row; a `reference` column is filled with the reference key when provided. */
export function addEvidenceRow(state: ReviewState, referenceKey = ''): ReviewState {
  const taken = new Set(state.evidence.rows.map((row) => row.id));
  const id = nextId('row', taken);
  const values: Record<string, string> = {};
  const referenceColumn = state.evidence.columns.find((column) => column.type === 'reference');
  if (referenceColumn) values[referenceColumn.id] = referenceKey;
  return { ...state, evidence: { columns: state.evidence.columns, rows: [...state.evidence.rows, { id, values }] } };
}

export function setEvidenceCell(state: ReviewState, rowId: string, columnId: string, value: string): ReviewState {
  return {
    ...state,
    evidence: {
      columns: state.evidence.columns,
      rows: state.evidence.rows.map((row) =>
        row.id === rowId ? { ...row, values: { ...row.values, [columnId]: value } } : row,
      ),
    },
  };
}

export function deleteEvidenceRow(state: ReviewState, rowId: string): ReviewState {
  return { ...state, evidence: { ...state.evidence, rows: state.evidence.rows.filter((row) => row.id !== rowId) } };
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Exports the evidence table as CSV with a header row in column order. */
export function evidenceCsv(table: EvidenceTable): string {
  const lines = [table.columns.map((column) => csvCell(column.name)).join(',')];
  for (const row of table.rows) {
    lines.push(table.columns.map((column) => csvCell(row.values[column.id] ?? '')).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function addReadingQueueItem(
  state: ReviewState,
  key: string,
  priority: ReadingPriority = 'medium',
): ReviewState {
  const text = key.trim();
  if (!text || state.queue.some((item) => item.key === text)) return state;
  return {
    ...state,
    queue: [...state.queue, { key: text, priority, status: 'unread', note: '', added: Date.now() }],
  };
}

export function setReadingStatus(state: ReviewState, key: string, status: ReadingStatus): ReviewState {
  return {
    ...state,
    queue: state.queue.map((item) => (item.key === key ? { ...item, status } : item)),
  };
}

export function setReadingPriority(state: ReviewState, key: string, priority: ReadingPriority): ReviewState {
  return {
    ...state,
    queue: state.queue.map((item) => (item.key === key ? { ...item, priority } : item)),
  };
}

export function setReadingNote(state: ReviewState, key: string, note: string): ReviewState {
  return {
    ...state,
    queue: state.queue.map((item) => (item.key === key ? { ...item, note } : item)),
  };
}

export function removeReadingQueueItem(state: ReviewState, key: string): ReviewState {
  return { ...state, queue: state.queue.filter((item) => item.key !== key) };
}

/** Bulk marks every visible (filtered) item as read. */
export function bulkMarkRead(state: ReviewState, visibleKeys: string[]): ReviewState {
  const visible = new Set(visibleKeys);
  return {
    ...state,
    queue: state.queue.map((item) => (visible.has(item.key) ? { ...item, status: 'read' } : item)),
  };
}

const PRIORITY_ORDER: Record<ReadingPriority, number> = { high: 0, medium: 1, low: 2 };

/** Filters by status and sorts by priority or date added. */
export function filterQueue(
  queue: ReadingQueueItem[],
  filter: { status: ReadingStatus | 'all'; sort: 'priority' | 'added' },
): ReadingQueueItem[] {
  const visible = filter.status === 'all' ? queue : queue.filter((item) => item.status === filter.status);
  return [...visible].sort((a, b) =>
    filter.sort === 'priority'
      ? PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.added - b.added
      : b.added - a.added,
  );
}

export function queueCounts(queue: ReadingQueueItem[]): Record<ReadingStatus, number> {
  const counts: Record<ReadingStatus, number> = { unread: 0, reading: 0, read: 0, skipped: 0 };
  for (const item of queue) counts[item.status] += 1;
  return counts;
}
