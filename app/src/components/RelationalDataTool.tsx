import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import { HistoryMenu } from './HistoryMenu';
import { Icon } from './Icon';
import type { FileEntry } from '../lib/types';
import {
  PermissionDeniedError,
  addRelationalColumn,
  addRelationalRow,
  buildFormField,
  buildPublicFormDescriptor,
  buildReport,
  createDatabase,
  createForm,
  createId,
  createRelationalTable,
  createReport,
  createView,
  deleteRelationalColumn,
  deleteRelationalRow,
  deleteView,
  deserializeRelationalDb,
  duplicateRelationalRow,
  exportReportPdf,
  exportTableToCsv,
  getAccessLevel,
  getEffectiveRows,
  getReferenceDisplay,
  importTableFromCsv,
  redoRelational,
  removeAccessRule,
  resolveView,
  serializeRelationalDb,
  setAccessRule,
  submitForm,
  undoRelational,
  updateRelationalRow,
  visibleFormFields,
  type AccessLevel,
  type FormField,
  type FormSpec,
  type FormVisibility,
  type RelationalColumn,
  type RelationalColumnType,
  type RelationalDb,
  type RelationalTable,
  type ReportSpec,
  type ReportWidget,
  type ViewSpec,
} from '../lib/spreadsheet/relational.ts';
import '../styles/spreadsheet.css';

type DataTab = 'records' | 'structure' | 'views' | 'forms' | 'reports' | 'access';

const TABS: { id: DataTab; label: string }[] = [
  { id: 'records', label: 'Records' },
  { id: 'structure', label: 'Structure' },
  { id: 'views', label: 'Views' },
  { id: 'forms', label: 'Forms' },
  { id: 'reports', label: 'Reports' },
  { id: 'access', label: 'Access rules' },
];

const COLUMN_TYPES: RelationalColumnType[] = ['text', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'choice', 'choiceList', 'reference', 'attachment', 'formula'];
const AGGREGATES: Array<'count' | 'sum' | 'average' | 'min' | 'max'> = ['count', 'sum', 'average', 'min', 'max'];
const ACCESS_LEVELS: AccessLevel[] = ['read-write', 'read-only', 'no-access'];
const ROLE_PRESETS = ['owner', 'editor', 'guest', 'intern', 'viewer'];
const VISIBILITY_OPS: FormVisibility['operator'][] = ['equals', 'notEquals', 'contains', 'gt', 'lt', 'gte', 'lte', 'empty', 'notEmpty'];

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function errorText(err: unknown): string {
  if (err instanceof PermissionDeniedError) return `Access denied: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

function displayValue(text: string, column: RelationalColumn): string {
  if (column.type === 'formula') return text.replace(/^\$/, '');
  return text;
}

function parseCellInput(column: RelationalColumn, raw: string): unknown {
  if (column.type === 'boolean') return raw === 'true';
  if (column.type === 'integer') return raw.trim() === '' ? '' :Number(raw);
  if (column.type === 'decimal') return raw.trim() === '' ? '' : Number(raw);
  if (column.type === 'choiceList') return raw.split(',').map((v) => v.trim()).filter(Boolean);
  return raw;
}

function cellControlValue(value: unknown, column: RelationalColumn): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (column.type === 'date' && typeof value === 'string') return value.slice(0, 10);
  if (column.type === 'datetime' && typeof value === 'string') return value.slice(0, 16);
  return String(value);
}

function columnById(table: RelationalTable, id: string): RelationalColumn | undefined {
  return table.columns.find((c) => c.id === id || c.name.toLowerCase() === id.toLowerCase());
}

function FieldInput({
  column,
  value,
  onChange,
  table,
  db,
  role,
}: {
  column: RelationalColumn;
  value: unknown;
  onChange: (value: unknown) => void;
  table: RelationalTable;
  db: RelationalDb;
  role?: string;
}) {
  if (column.type === 'formula') return <span className="rd-sub">{column.formula || 'Formula'}</span>;
  if (column.type === 'boolean') {
    return (
      <select value={value === true || value === 'true' ? 'true' : 'false'} onChange={(e) => onChange(e.target.value === 'true')}>
        <option value="false">No</option>
        <option value="true">Yes</option>
      </select>
    );
  }
  if (column.type === 'choice') {
    return (
      <select value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {(column.choices || []).map((choice) => <option key={choice} value={choice}>{choice}</option>)}
      </select>
    );
  }
  if (column.type === 'reference') {
    const refTable = db.tables.find((t) => t.id === column.referenceTableId);
    let refRows: Array<Record<string, unknown> & { id: string }> = [];
    if (refTable) {
      try {
        refRows = getEffectiveRows(db, refTable.id, { role }) as Array<Record<string, unknown> & { id: string }>;
      } catch {
        refRows = [];
      }
    }
    const options = refTable ? refRows.map((row) => ({
      id: row.id,
      label: getReferenceDisplay(db, refTable, column, row.id) || row.id,
    })) : [];
    return (
      <select value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    );
  }
  const inputType = column.type === 'date' ? 'date' : column.type === 'datetime' ? 'datetime-local' : column.type === 'integer' || column.type === 'decimal' ? 'number' : 'text';
  return (
    <input
      type={inputType}
      step={column.type === 'decimal' ? 'any' : undefined}
      value={value === undefined || value === null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value)}
      placeholder={column.type === 'choiceList' ? 'Comma separated' : column.type === 'attachment' ? 'File name or URL' : column.name}
    />
  );
}

export function RelationalDataTool({
  workspace,
  files,
  path,
  onPick,
}: {
  workspace: string;
  files: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
}) {
  const { notify, refreshWorkspaceFiles, addRecent } = useApp();
  const [db, setDb] = useState<RelationalDb>(() => createDatabase());
  const [savedJson, setSavedJson] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState('owner');
  const [customRole, setCustomRole] = useState('');
  const [tableId, setTableId] = useState<string | null>(null);
  const [tab, setTab] = useState<DataTab>('records');
  const [error, setError] = useState('');
  const dbRef = useRef(db);
  const importRef = useRef<HTMLInputElement>(null);
  const csvImportRef = useRef<HTMLInputElement>(null);
  const loadingRef = useRef(false);

  // Structure drafts.
  const [newTableName, setNewTableName] = useState('');
  const [colDraft, setColDraft] = useState({
    name: '',
    type: 'text' as RelationalColumnType,
    required: false,
    choices: '',
    referenceTableId: '',
    formula: '',
  });
  // Row draft.
  const [draftRow, setDraftRow] = useState<Record<string, unknown>>({});
  const [rowFilter, setRowFilter] = useState('');
  // View draft.
  const [viewDraft, setViewDraft] = useState({
    name: '',
    type: 'grid' as ViewSpec['type'],
    filter: '',
    visibleColumns: '',
    linkColumnId: '',
    linkRowId: '',
  });
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  // Form draft.
  const [formName, setFormName] = useState('');
  const [formSelected, setFormSelected] = useState<Record<string, boolean>>({});
  const [formCondition, setFormCondition] = useState({
    fieldId: '',
    columnId: '',
    operator: 'equals' as FormVisibility['operator'],
    value: '',
  });
  const [activeFormId, setActiveFormId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  // Report draft.
  const [reportName, setReportName] = useState('');
  const [widgetDraft, setWidgetDraft] = useState({
    type: 'text' as ReportWidget['type'],
    text: '',
    label: '',
    columnId: '',
    groupBy: '',
    valueColumn: '',
    aggregate: 'count' as 'count' | 'sum' | 'average' | 'min' | 'max',
  });
  const [reportWidgets, setReportWidgets] = useState<ReportWidget[]>([]);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  // Access draft.
  const [accessRole, setAccessRole] = useState('guest');
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('read-only');

  const effectiveRole = customRole.trim() || role;
  const tables = db.tables;
  const table = tables.find((t) => t.id === tableId) || tables[0] || null;
  const accessLevelForRole = table ? getAccessLevel(table, effectiveRole) : 'read-write';
  const dirty = useMemo(() => JSON.stringify(tables) !== savedJson && savedJson !== '', [tables, savedJson, revision]);
  const canWrite = accessLevelForRole === 'read-write';

  const load = useCallback(async () => {
    if (!path) {
      const fresh = createDatabase();
      dbRef.current = fresh;
      setDb(fresh);
      setSavedJson('');
      setTableId(null);
      setError('');
      return;
    }
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const text = await workspaceStore.readText(workspace, path);
      const parsed = deserializeRelationalDb(text);
      dbRef.current = parsed;
      setDb(parsed);
      setSavedJson(JSON.stringify(parsed.tables));
      setTableId(parsed.tables[0]?.id || null);
      setError('');
    } catch (err) {
      notify('error', 'Could not open relational database', errorText(err));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [workspace, path, notify]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!table) {
      setDraftRow({});
      setFormSelected({});
      return;
    }
    setDraftRow((current) => {
      const next: Record<string, unknown> = {};
      for (const column of table.columns) next[column.id] = current[column.id] ?? (column.type === 'boolean' ? false : column.defaultValue ?? '');
      return next;
    });
    setFormSelected((current) => {
      const next: Record<string, boolean> = {};
      for (const column of table.columns) if (column.type !== 'formula') next[column.id] = current[column.id] ?? true;
      return next;
    });
  }, [tableId, table?.columns.length]);

  useEffect(() => {
    setActiveViewId(null);
    setActiveFormId(null);
    setActiveReportId(null);
    setFormValues({});
    setReportWidgets([]);
    setError('');
  }, [tableId]);

  const bump = () => setRevision((r) => r + 1);

  const run = (fn: () => void): boolean => {
    try {
      setError('');
      fn();
      bump();
      return true;
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify('error', 'Data operation failed', msg);
      return false;
    }
  };

  const save = useCallback(async () => {
    if (!path) return;
    setSaving(true);
    try {
      const clean = serializeRelationalDb(dbRef.current);
      await workspaceStore.writeText(workspace, path, clean, true);
      setSavedJson(JSON.stringify(dbRef.current.tables));
      addRecent(workspace as never, path);
      notify('success', 'Relational database saved', path);
    } catch (err) {
      notify('error', 'Save failed', errorText(err));
    } finally {
      setSaving(false);
    }
  }, [workspace, path, notify, addRecent]);

  useEffect(() => {
    if (!path) return;
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [path, save]);

  const createDatabaseFile = async () => {
    try {
      const names = new Set(files.map((f) => f.path.toLowerCase()));
      let base = 'Database';
      for (let i = 2; names.has(`${base}.hidb`.toLowerCase()); i += 1) base = `Database-${i}`;
      const name = `${base}.hidb`;
      const fresh = createDatabase();
      await workspaceStore.writeText(workspace, name, serializeRelationalDb(fresh), false);
      await refreshWorkspaceFiles(workspace);
      onPick(name);
      notify('success', 'Relational database created', name);
    } catch (err) {
      notify('error', 'Could not create database', errorText(err));
    }
  };

  const importDatabaseFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = deserializeRelationalDb(text);
      const names = new Set(files.map((f) => f.path.toLowerCase()));
      let base = (file.name.replace(/\.[^.]+$/, '') || 'Database').replace(/[^A-Za-z0-9_-]+/g, '-');
      for (let i = 2; names.has(`${base}.hidb`.toLowerCase()); i += 1) base = `${base}-${i}`;
      const name = `${base}.hidb`;
      await workspaceStore.writeText(workspace, name, serializeRelationalDb(parsed), false);
      await refreshWorkspaceFiles(workspace);
      onPick(name);
      notify('success', 'Database imported', name);
    } catch (err) {
      notify('error', 'Database import failed', errorText(err));
    }
  };

  /* ------------------------------- Structure ------------------------------ */

  const addTable = () => {
    const name = newTableName.trim();
    if (!name) return;
    const ok = run(() => {
      const created = createRelationalTable(db, name);
      setNewTableName('');
      setTableId(created.id);
    });
    if (ok) bump();
  };

  const addColumn = () => {
    if (!table || !colDraft.name.trim()) return;
    const ok = run(() => {
      addRelationalColumn(
        db,
        table.id,
        {
          name: colDraft.name.trim(),
          type: colDraft.type,
          required: colDraft.required,
          choices: colDraft.type === 'choice' || colDraft.type === 'choiceList' ? colDraft.choices.split(',').map((c) => c.trim()).filter(Boolean) : undefined,
          referenceTableId: colDraft.type === 'reference' ? colDraft.referenceTableId || undefined : undefined,
          formula: colDraft.type === 'formula' ? colDraft.formula.trim() : undefined,
        },
        { role: effectiveRole },
      );
      setColDraft({ name: '', type: 'text', required: false, choices: '', referenceTableId: '', formula: '' });
    });
    if (ok) bump();
  };

  const removeColumn = (column: RelationalColumn) => {
    if (!table) return;
    if (!window.confirm(`Delete column "${column.name}" and its values?`)) return;
    const ok = run(() => deleteRelationalColumn(db, table.id, column.id, { role: effectiveRole }));
    if (ok) bump();
  };

  /* -------------------------------- Records ------------------------------- */

  const referenceRows = useCallback((referenceTableId: string | undefined) => {
    if (!referenceTableId) return [];
    try {
      return getEffectiveRows(db, referenceTableId, { role: effectiveRole });
    } catch {
      return [];
    }
  }, [db, effectiveRole, revision]);

  const effectiveRows = useMemo(() => {
    if (!table) return [];
    try {
      return getEffectiveRows(db, table.id, { role: effectiveRole });
    } catch {
      return [];
    }
  }, [db, table, effectiveRole, revision]);

  const visibleRows = useMemo(() => {
    const query = rowFilter.trim().toLowerCase();
    if (!table || !query) return effectiveRows;
    return effectiveRows.filter((row) =>
      table.columns.some((column) => {
        const value = row[column.id];
        return String(value ?? '').toLowerCase().includes(query);
      }),
    );
  }, [effectiveRows, rowFilter, table]);

  const addRow = () => {
    if (!table) return;
    const ok = run(() => {
      const values: Record<string, unknown> = {};
      for (const column of table.columns) {
        if (column.type === 'formula') continue;
        values[column.id] = draftRow[column.id];
      }
      addRelationalRow(db, table.id, values, { role: effectiveRole });
      const cleared: Record<string, unknown> = {};
      for (const column of table.columns) cleared[column.id] = column.type === 'boolean' ? false : column.defaultValue ?? '';
      setDraftRow(cleared);
    });
    if (ok) bump();
  };

  const commitCell = (rowId: string, column: RelationalColumn, raw: string) => {
    if (!table) return;
    const value = parseCellInput(column, raw);
    const existing = table.rows.find((r) => r.id === rowId)?.[column.id];
    if (String(existing ?? '') === String(value ?? '')) return;
    const ok = run(() => updateRelationalRow(db, table.id, rowId, { [column.id]: value }, { role: effectiveRole }));
    if (ok) bump();
  };

  const removeRow = (rowId: string) => {
    if (!table) return;
    if (!window.confirm('Delete this row?')) return;
    const ok = run(() => deleteRelationalRow(db, table.id, rowId, { role: effectiveRole }));
    if (ok) bump();
  };

  const duplicateRow = (rowId: string) => {
    if (!table) return;
    const ok = run(() => duplicateRelationalRow(db, table.id, rowId, { role: effectiveRole }));
    if (ok) bump();
  };

  const exportCsv = () => {
    if (!table) return;
    run(() => {
      const csv = exportTableToCsv(db, table.id, { role: effectiveRole });
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${table.name}.csv`);
      notify('success', 'CSV exported', `${table.name}.csv`);
    });
  };

  const importCsvFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !table) return;
    try {
      const text = await file.text();
      setError('');
      const result = importTableFromCsv(dbRef.current, table.id, text, { role: effectiveRole });
      bump();
      notify('success', 'CSV imported', `${result.imported} row(s)${result.createdColumns.length ? `, ${result.createdColumns.length} new column(s)` : ''}`);
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify('error', 'CSV import failed', msg);
      bump();
    }
  };

  /* --------------------------------- Views -------------------------------- */

  const addView = () => {
    if (!table || !viewDraft.name.trim()) return;
    const ok = run(() => {
      const created = createView(db, table.id, {
        name: viewDraft.name.trim(),
        type: viewDraft.type,
        filter: viewDraft.filter.trim() || undefined,
        visibleColumns: viewDraft.visibleColumns.split(',').map((v) => v.trim()).filter(Boolean),
        linkColumnId: viewDraft.type === 'link' ? viewDraft.linkColumnId || undefined : undefined,
        linkRowId: viewDraft.type === 'link' ? viewDraft.linkRowId || undefined : undefined,
      });
      setActiveViewId(created.id);
      setViewDraft({ name: '', type: 'grid', filter: '', visibleColumns: '', linkColumnId: '', linkRowId: '' });
    });
    if (ok) bump();
  };

  const resolvedView = useMemo(() => {
    if (!table || !activeViewId) return null;
    try {
      return { data: resolveView(db, table.id, activeViewId, { role: effectiveRole }), error: '' };
    } catch (err) {
      return { data: null, error: errorText(err) };
    }
  }, [db, table, activeViewId, effectiveRole, revision]);

  /* --------------------------------- Forms -------------------------------- */

  const addForm = () => {
    if (!table || !formName.trim()) return;
    const columns = table.columns.filter((c) => c.type !== 'formula' && formSelected[c.id] !== false);
    if (!columns.length) {
      notify('error', 'Form needs fields', 'Select at least one field.');
      return;
    }
    const fields: FormField[] = columns.map((column) => {
      let visibleWhen: FormVisibility | undefined;
      if (formCondition.fieldId === column.id && formCondition.columnId) {
        visibleWhen = { columnId: formCondition.columnId, operator: formCondition.operator, value: formCondition.operator === 'empty' || formCondition.operator === 'notEmpty' ? undefined : formCondition.value };
      }
      return buildFormField(table, column, { required: Boolean(column.required), visibleWhen });
    });
    const ok = run(() => {
      const created = createForm(db, table.id, formName.trim(), fields);
      setFormName('');
      setActiveFormId(created.id);
      setFormValues({});
    });
    if (ok) bump();
  };

  const activeForm = table?.forms.find((f) => f.id === activeFormId) || null;
  const activeFormFields = table && activeForm ? visibleFormFields(table, activeForm, formValues) : [];
  const publicDescriptor = table && activeForm ? buildPublicFormDescriptor(table, activeForm) : null;

  const submitActiveForm = () => {
    if (!table || !activeForm) return;
    const ok = run(() => {
      submitForm(db, table.id, activeForm.id, formValues, { role: effectiveRole });
      setFormValues({});
      notify('success', 'Form submitted', 'A new row was added.');
    });
    if (ok) bump();
  };

  /* -------------------------------- Reports ------------------------------- */

  const addWidget = () => {
    if (!table) return;
    const widget: ReportWidget =
      widgetDraft.type === 'text'
        ? { id: createId('widget'), type: 'text', text: widgetDraft.text.trim() || 'Report notes' }
        : widgetDraft.type === 'metric'
          ? { id: createId('widget'), type: 'metric', label: widgetDraft.label.trim() || 'Metric', columnId: widgetDraft.columnId, aggregate: widgetDraft.aggregate }
          : widgetDraft.type === 'summary'
            ? { id: createId('widget'), type: 'summary', label: widgetDraft.label.trim() || 'Summary', groupBy: widgetDraft.groupBy, valueColumn: widgetDraft.valueColumn || undefined, aggregate: widgetDraft.aggregate }
            : { id: createId('widget'), type: 'chart', label: widgetDraft.label.trim() || 'Chart', groupBy: widgetDraft.groupBy, valueColumn: widgetDraft.valueColumn || undefined, aggregate: widgetDraft.aggregate };
    if (widget.type === 'metric' && !widget.columnId) {
      notify('error', 'Metric needs a column', 'Select a column for the metric.');
      return;
    }
    if ((widget.type === 'summary' || widget.type === 'chart') && !widget.groupBy) {
      notify('error', 'Widget needs a group column', 'Select a column to group by.');
      return;
    }
    setReportWidgets((items) => [...items, widget]);
  };

  const createReportDraft = () => {
    if (!table || !reportName.trim()) return;
    const widgets = reportWidgets.length ? reportWidgets : [{ id: createId('widget'), type: 'text' as const, text: reportName.trim() }];
    const ok = run(() => {
      const created = createReport(db, table.id, reportName.trim(), widgets);
      setReportName('');
      setReportWidgets([]);
      setActiveReportId(created.id);
    });
    if (ok) bump();
  };

  const activeReport: ReportSpec | null = table?.reports.find((r) => r.id === activeReportId) || null;
  const resolvedReport = useMemo(() => {
    if (!table || !activeReport) return null;
    try {
      return { data: buildReport(db, table.id, activeReport.id, { role: effectiveRole }), error: '' };
    } catch (err) {
      return { data: null, error: errorText(err) };
    }
  }, [db, table, activeReport, effectiveRole, revision]);

  const exportReport = async (report: ReportSpec) => {
    if (!table) return;
    try {
      const bytes = await exportReportPdf(db, table.id, report.id, { role: effectiveRole });
      const stem = report.name.replace(/[^A-Za-z0-9_-]+/g, '-') || 'report';
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: 'application/pdf' });
      downloadBlob(blob, `${stem}.pdf`);
      notify('success', 'Report exported', `${stem}.pdf`);
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify('error', 'Report export failed', msg);
    }
  };

  /* --------------------------------- Access ------------------------------- */

  const addAccessRule = () => {
    if (!table) return;
    const r = accessRole.trim();
    if (!r) return;
    const ok = run(() => setAccessRule(table, r, accessLevel));
    if (ok) bump();
  };

  const deleteAccessRule = (r: string) => {
    if (!table) return;
    const ok = run(() => { removeAccessRule(table, r); });
    if (ok) bump();
  };

  const undo = () => {
    run(() => { if (!undoRelational(db)) throw new Error('Nothing to undo'); });
    bump();
  };
  const redo = () => {
    run(() => { if (!redoRelational(db)) throw new Error('Nothing to redo'); });
    bump();
  };

  const roleOptions = Array.from(new Set([...ROLE_PRESETS, effectiveRole, ...(table?.accessRules.map((r) => r.role) || [])]));

  if (!path) {
    const databases = files.filter((file) => /\.(hidb|json)$/i.test(file.name));
    return (
      <div className="start-surface">
        <header className="start-head">
          <div>
            <div className="eyebrow">Office · Relational data</div>
            <h2>Start a relational database</h2>
            <p className="muted small-text">
              Create tables with typed columns, formulas, references, saved views, forms, reports and
              role-based access rules. Data is stored as a .hidb JSON file in this workspace.
            </p>
          </div>
        </header>
        <div className="start-grid">
          <section className="start-card">
            <div className="eyebrow">New or import</div>
            <div className="document-create-actions">
              <button className="btn primary" onClick={createDatabaseFile}><Icon name="plus" size={14} /> New database</button>
              <button className="btn ghost" onClick={() => importRef.current?.click()}><Icon name="upload" size={14} /> Import .hidb</button>
            </div>
            <input ref={importRef} type="file" accept=".hidb,.json" hidden onChange={importDatabaseFile} />
          </section>
          <section className="start-card">
            <div className="eyebrow">Databases in this workspace</div>
            {databases.length === 0 ? (
              <p className="muted small-text">No databases yet — create or import one.</p>
            ) : (
              <div className="start-list">
                {databases.map((file) => (
                  <button key={file.path} className="start-row" onClick={() => onPick(file.path)}>
                    <Icon name="database" size={14} />
                    <span className="start-row-name">{file.name}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="rd-tool">
      <div className="rd-topbar">
        <div className="doc-title"><Icon name="database" size={15} /><strong>{path}</strong>{dirty && <span className="dirty-dot" title="Unsaved changes" />}</div>
        <div className="rd-row">
          <button className="rd-btn" onClick={undo} title="Undo">Undo</button>
          <button className="rd-btn" onClick={redo} title="Redo">Redo</button>
          <button className="rd-btn" onClick={() => importRef.current?.click()} title="Import .hidb"><Icon name="upload" size={13} /> Import</button>
          <input ref={importRef} type="file" accept=".hidb,.json" hidden onChange={importDatabaseFile} />
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="rd-btn primary" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
        <div className="rd-row">
          <label className="rd-sub">Acting role
            <select className="rd-select" value={role} onChange={(e) => { setRole(e.target.value); setCustomRole(''); }}>
              {roleOptions.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <input className="rd-input" style={{ width: 90 }} placeholder="Custom role" value={customRole} onChange={(e) => setCustomRole(e.target.value)} />
          <span className={`rd-badge ${accessLevelForRole !== 'read-write' ? 'rd-access' : ''}`}>{table ? `${table.name}: ${accessLevelForRole}` : 'No table'}</span>
        </div>
      </div>

      {error && <div className="rd-error">{error}</div>}

      <div className="rd-row">
        <span className="rd-sub">Tables:</span>
        {tables.length === 0 && <span className="rd-sub">No tables yet. Add one in the Structure panel or below.</span>}
        {tables.map((t) => (
          <button key={t.id} className={`rd-tab ${table?.id === t.id ? 'active' : ''}`} onClick={() => { setTableId(t.id); setError(''); }}>
            {t.name} <span className="rd-badge">{t.rows.length}</span>
          </button>
        ))}
        <input className="rd-input" placeholder="New table name" value={newTableName} onChange={(e) => setNewTableName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addTable(); }} />
        <button className="rd-btn" onClick={addTable}><Icon name="plus" size={12} /> Add table</button>
      </div>

      {table && (
        <div className="rd-tabs">
          {TABS.map((item) => (
            <button key={item.id} className={`rd-tab ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>{item.label}</button>
          ))}
        </div>
      )}

      {!table && (
        <div className="rd-panel">
          <div className="rd-heading">Create your first table</div>
          <div className="rd-sub">Type a table name above and click Add table. Next, add columns in Structure, then add records.</div>
        </div>
      )}

      {table && tab === 'records' && (
        <div className="rd-panel">
          <div className="rd-heading">
            <span>{table.name} records</span>
            <span className="rd-badge">{visibleRows.length} of {effectiveRows.length} rows</span>
            {!canWrite && <span className="rd-badge rd-access">{accessLevelForRole === 'no-access' ? 'No access' : 'Read only'}</span>}
            <input className="rd-input" style={{ width: 160 }} placeholder="Filter rows…" value={rowFilter} onChange={(e) => setRowFilter(e.target.value)} />
            <button className="rd-btn" onClick={exportCsv} disabled={accessLevelForRole === 'no-access'}>Export CSV</button>
            <button className="rd-btn" onClick={() => csvImportRef.current?.click()} disabled={!canWrite}>Import CSV</button>
            <input ref={csvImportRef} type="file" accept=".csv,.tsv,.txt" hidden onChange={importCsvFile} />
          </div>
          {accessLevelForRole === 'no-access' ? (
            <div className="rd-error">Role "{effectiveRole}" cannot read {table.name}. Change the role or update the access rules.</div>
          ) : (
            <>
              <div className="rd-grid-wrap">
                <table className="rd-table">
                  <thead>
                    <tr>
                      {table.columns.map((column) => (
                        <th key={column.id} title={`${column.type}${column.required ? ' · required' : ''}`}>
                          {column.name} <span className="rd-badge">{column.type}</span>
                        </th>
                      ))}
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => (
                      <tr key={row.id}>
                        {table.columns.map((column) => (
                          <td key={column.id} className={column.type === 'formula' ? 'rd-readonly' : ''}>
                            {column.type === 'formula' ? (
                              cellControlValue(row[column.id], column)
                            ) : column.type === 'choice' ? (
                              <select key={`${row.id}:${column.id}:${revision}:${String(row[column.id] ?? '')}`} defaultValue={cellControlValue(row[column.id], column)} disabled={!canWrite} onChange={(e) => commitCell(row.id, column, e.target.value)}>
                                <option value="">—</option>
                                {(column.choices || []).map((c) => <option key={c} value={c}>{c}</option>)}
                              </select>
                            ) : column.type === 'reference' ? (
                              <select key={`${row.id}:${column.id}:${revision}:${String(row[column.id] ?? '')}`} defaultValue={cellControlValue(row[column.id], column)} disabled={!canWrite} onChange={(e) => commitCell(row.id, column, e.target.value)}>
                                <option value="">—</option>
                                {(() => {
                                  const refTable = db.tables.find((t) => t.id === column.referenceTableId);
                                  if (!refTable) return null;
                                  return referenceRows(column.referenceTableId).map((refRow) => (
                                    <option key={refRow.id} value={refRow.id}>{getReferenceDisplay(db, refTable, column, refRow.id) || refRow.id}</option>
                                  ));
                                })()}
                              </select>
                            ) : column.type === 'boolean' ? (
                              <select key={`${row.id}:${column.id}:${revision}:${String(row[column.id])}`} defaultValue={row[column.id] ? 'true' : 'false'} disabled={!canWrite} onChange={(e) => commitCell(row.id, column, e.target.value)}>
                                <option value="false">No</option>
                                <option value="true">Yes</option>
                              </select>
                            ) : (
                              <input
                                key={`${row.id}:${column.id}:${revision}:${String(row[column.id] ?? '')}`}
                                type={column.type === 'date' ? 'date' : column.type === 'datetime' ? 'datetime-local' : column.type === 'integer' || column.type === 'decimal' ? 'number' : 'text'}
                                step={column.type === 'decimal' ? 'any' : undefined}
                                defaultValue={cellControlValue(row[column.id], column)}
                                disabled={!canWrite}
                                onBlur={(e) => commitCell(row.id, column, e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                              />
                            )}
                          </td>
                        ))}
                        <td>
                          <button className="rd-btn" onClick={() => duplicateRow(row.id)} disabled={!canWrite} title="Duplicate row">Duplicate</button>{' '}
                          <button className="rd-btn danger" onClick={() => removeRow(row.id)} disabled={!canWrite} title="Delete row">Delete</button>
                        </td>
                      </tr>
                    ))}
                    {visibleRows.length === 0 && (
                      <tr><td colSpan={table.columns.length + 1} className="rd-sub">No rows. Add one below or import a CSV file.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="rd-heading" style={{ marginTop: 4 }}>Add a row {!canWrite && <span className="rd-badge rd-access">Write access required</span>}</div>
              <div className="rd-row" style={{ alignItems: 'flex-start' }}>
                {table.columns.filter((c) => c.type !== 'formula').map((column) => (
                  <div key={column.id} className="rd-form-field">
                    <label>{column.name}{column.required ? ' *' : ''} <span className="rd-badge">{column.type}</span></label>
                    <FieldInput column={column} value={draftRow[column.id]} onChange={(value) => setDraftRow((current) => ({ ...current, [column.id]: value }))} table={table} db={db} role={effectiveRole} />
                  </div>
                ))}
                <button className="rd-btn primary" onClick={addRow} disabled={!canWrite} style={{ alignSelf: 'flex-end' }}><Icon name="plus" size={12} /> Add row</button>
              </div>
            </>
          )}
        </div>
      )}

      {table && tab === 'structure' && (
        <div className="rd-split">
          <div className="rd-panel">
            <div className="rd-heading">Columns in {table.name}</div>
            <div className="rd-cols">
              {table.columns.map((column) => (
                <span key={column.id} className="rd-col-chip">
                  <strong>{column.name}</strong> <span className="rd-badge">{column.type}</span>
                  {column.required && <span className="rd-badge">required</span>}
                  {column.formula && <span className="rd-sub">{column.formula}</span>}
                  {column.choices?.length ? <span className="rd-sub">[{column.choices.join(', ')}]</span> : null}
                  <button className="rd-btn danger" onClick={() => removeColumn(column)} disabled={!canWrite} title="Delete column">×</button>
                </span>
              ))}
              {table.columns.length === 0 && <span className="rd-sub">No columns yet. Add a column on the right.</span>}
            </div>
            <div className="rd-sub">Rows are stored as key/value records. Formula columns are calculated on read. Reference columns link to rows in another table. Deleting a column removes its values from every row.</div>
          </div>
          <div className="rd-panel">
            <div className="rd-heading">Add column</div>
            <div className="rd-row">
              <input className="rd-input" placeholder="Column name" value={colDraft.name} onChange={(e) => setColDraft({ ...colDraft, name: e.target.value })} />
              <select className="rd-select" value={colDraft.type} onChange={(e) => setColDraft({ ...colDraft, type: e.target.value as RelationalColumnType })}>
                {COLUMN_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <label className="rd-sub"><input type="checkbox" checked={colDraft.required} onChange={(e) => setColDraft({ ...colDraft, required: e.target.checked })} /> Required</label>
            </div>
            {(colDraft.type === 'choice' || colDraft.type === 'choiceList') && (
              <input className="rd-input" style={{ width: '100%' }} placeholder="Choices separated by commas" value={colDraft.choices} onChange={(e) => setColDraft({ ...colDraft, choices: e.target.value })} />
            )}
            {colDraft.type === 'reference' && (
              <select className="rd-select" value={colDraft.referenceTableId} onChange={(e) => setColDraft({ ...colDraft, referenceTableId: e.target.value })}>
                <option value="">Choose a table…</option>
                {tables.filter((t) => t.id !== table.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            {colDraft.type === 'formula' && (
              <input className="rd-input" style={{ width: '100%' }} placeholder='Formula e.g. CONCAT($FirstName, " ", $LastName)' value={colDraft.formula} onChange={(e) => setColDraft({ ...colDraft, formula: e.target.value })} />
            )}
            <div className="rd-row">
              <button className="rd-btn primary" onClick={addColumn} disabled={!canWrite}><Icon name="plus" size={12} /> Add column</button>
            </div>
            <div className="rd-sub">Formula help: reference columns with $Name. Use IF(cond, a, b), AND, OR, NOT, CONCAT, UPPER, LOWER, LEN, ROUND, ABS, FIND(Table, filter, field), LIST(Table, filter, field), COUNT, SUM, AVERAGE, MIN, MAX, IFERROR.</div>
          </div>
        </div>
      )}

      {table && tab === 'views' && (
        <div className="rd-panel">
          <div className="rd-heading">Saved views</div>
          <div className="rd-row">
            <input className="rd-input" placeholder="View name" value={viewDraft.name} onChange={(e) => setViewDraft({ ...viewDraft, name: e.target.value })} />
            <select className="rd-select" value={viewDraft.type} onChange={(e) => setViewDraft({ ...viewDraft, type: e.target.value as ViewSpec['type'] })}>
              {(['grid', 'card', 'gallery', 'link'] as const).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input className="rd-input" style={{ width: 220 }} placeholder='Filter e.g. $Status = "Active"' value={viewDraft.filter} onChange={(e) => setViewDraft({ ...viewDraft, filter: e.target.value })} />
            <input className="rd-input" placeholder="Visible columns (comma)" value={viewDraft.visibleColumns} onChange={(e) => setViewDraft({ ...viewDraft, visibleColumns: e.target.value })} />
            {viewDraft.type === 'link' && (
              <>
                <select className="rd-select" value={viewDraft.linkColumnId} onChange={(e) => setViewDraft({ ...viewDraft, linkColumnId: e.target.value })}>
                  <option value="">Link column…</option>
                  {table.columns.filter((c) => c.type === 'reference').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select className="rd-select" value={viewDraft.linkRowId} onChange={(e) => setViewDraft({ ...viewDraft, linkRowId: e.target.value })}>
                  <option value="">Linked row…</option>
                  {(db.tables.find((t) => t.id === columnById(table, viewDraft.linkColumnId)?.referenceTableId)?.rows || []).map((r) => {
                    const refTable = db.tables.find((t) => t.id === columnById(table, viewDraft.linkColumnId)?.referenceTableId);
                    const col = columnById(table, viewDraft.linkColumnId);
                    return <option key={r.id} value={r.id}>{refTable && col ? getReferenceDisplay(db, refTable, col, r.id) || r.id : r.id}</option>;
                  })}
                </select>
              </>
            )}
            <button className="rd-btn primary" onClick={addView} disabled={accessLevelForRole === 'no-access'}><Icon name="plus" size={12} /> Create view</button>
          </div>
          <div className="rd-row">
            {table.views.map((view) => (
              <span key={view.id} className="rd-col-chip">
                <button className="rd-btn" style={{ border: 'none', background: 'transparent', padding: '0 2px' }} onClick={() => setActiveViewId(view.id)}>{view.name}</button>
                <span className="rd-badge">{view.type}</span>
                <button className="rd-btn danger" onClick={() => { run(() => deleteView(db, table.id, view.id)); setActiveViewId(null); }} title="Delete view">×</button>
              </span>
            ))}
            {table.views.length === 0 && <span className="rd-sub">No views yet. Create a grid, card, gallery or link view.</span>}
          </div>
          {resolvedView?.error && <div className="rd-error">{resolvedView.error}</div>}
          {resolvedView?.data && (() => {
            const { view, columns, rows } = resolvedView.data;
            if (view.type === 'card' || view.type === 'gallery') {
              return (
                <div className={view.type === 'gallery' ? 'rd-gallery' : 'rd-view-cards'}>
                  {rows.map((row) => (
                    <div key={row.id} className="rd-card">
                      {columns.map((column) => (
                        <div key={column.id}><span className="rd-sub">{column.name}:</span> {cellControlValue(row[column.id], column) || '—'}</div>
                      ))}
                    </div>
                  ))}
                  {rows.length === 0 && <span className="rd-sub">No matching rows.</span>}
                </div>
              );
            }
            return (
              <div className="rd-grid-wrap">
                <table className="rd-table">
                  <thead><tr>{columns.map((column) => <th key={column.id}>{column.name}</th>)}</tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>{columns.map((column) => <td key={column.id}>{cellControlValue(row[column.id], column) || ''}</td>)}</tr>
                    ))}
                    {rows.length === 0 && <tr><td colSpan={Math.max(1, columns.length)} className="rd-sub">No matching rows.</td></tr>}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      )}

      {table && tab === 'forms' && (
        <div className="rd-split">
          <div className="rd-panel">
            <div className="rd-heading">Forms</div>
            <div className="rd-row">
              <input className="rd-input" placeholder="Form name" value={formName} onChange={(e) => setFormName(e.target.value)} />
              <button className="rd-btn primary" onClick={addForm} disabled={!canWrite}><Icon name="plus" size={12} /> Create form</button>
            </div>
            <div className="rd-row">
              {table.columns.filter((c) => c.type !== 'formula').map((column) => (
                <label key={column.id} className="rd-sub">
                  <input type="checkbox" checked={formSelected[column.id] !== false} onChange={(e) => setFormSelected({ ...formSelected, [column.id]: e.target.checked })} /> {column.name}
                </label>
              ))}
            </div>
            <div className="rd-row">
              <span className="rd-sub">Show field</span>
              <select className="rd-select" value={formCondition.fieldId} onChange={(e) => setFormCondition({ ...formCondition, fieldId: e.target.value })}>
                <option value="">(no condition)</option>
                {table.columns.filter((c) => c.type !== 'formula').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <span className="rd-sub">only when</span>
              <select className="rd-select" value={formCondition.columnId} onChange={(e) => setFormCondition({ ...formCondition, columnId: e.target.value })}>
                <option value="">choose column…</option>
                {table.columns.filter((c) => c.type !== 'formula').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select className="rd-select" value={formCondition.operator} onChange={(e) => setFormCondition({ ...formCondition, operator: e.target.value as FormVisibility['operator'] })}>
                {VISIBILITY_OPS.map((op) => <option key={op} value={op}>{op}</option>)}
              </select>
              {formCondition.operator !== 'empty' && formCondition.operator !== 'notEmpty' && (
                <input className="rd-input" style={{ width: 80 }} placeholder="Value" value={formCondition.value} onChange={(e) => setFormCondition({ ...formCondition, value: e.target.value })} />
              )}
            </div>
            <div className="rd-row">
              {table.forms.map((form) => (
                <button key={form.id} className={`rd-tab ${activeFormId === form.id ? 'active' : ''}`} onClick={() => { setActiveFormId(form.id); setFormValues({}); }}>{form.name}</button>
              ))}
              {table.forms.length === 0 && <span className="rd-sub">No forms yet.</span>}
            </div>
            {activeForm && publicDescriptor && (
              <details>
                <summary className="rd-sub">Public form descriptor ({publicDescriptor.fields.length} fields)</summary>
                <pre style={{ fontSize: 10, overflow: 'auto', maxHeight: 120 }}>{JSON.stringify(publicDescriptor, null, 2)}</pre>
              </details>
            )}
          </div>
          <div className="rd-panel">
            <div className="rd-heading">Fill form {activeForm ? `— ${activeForm.name}` : ''}</div>
            {!activeForm && <div className="rd-sub">Create or select a form to preview and submit it. Required fields are checked on submit. Hidden fields do not post values.</div>}
            {activeForm && !canWrite && <div className="rd-error">Role "{effectiveRole}" cannot submit this form. Write access is required.</div>}
            {activeForm && (
              <>
                <div className="rd-row" style={{ alignItems: 'flex-start' }}>
                  {activeFormFields.map((field) => {
                    const column = columnById(table, field.columnId);
                    if (!column) return null;
                    return (
                      <div key={field.columnId} className="rd-form-field">
                        <label>{field.label || column.name}{field.required ? ' *' : ''}</label>
                        <FieldInput column={column} value={formValues[column.id]} onChange={(value) => setFormValues((current) => ({ ...current, [column.id]: value }))} table={table} db={db} role={effectiveRole} />
                        {field.helpText && <span className="rd-sub">{field.helpText}</span>}
                      </div>
                    );
                  })}
                  {activeFormFields.length === 0 && <span className="rd-sub">No fields are visible for the current values.</span>}
                </div>
                <div className="rd-row">
                  <button className="rd-btn primary" onClick={submitActiveForm} disabled={!canWrite}>Submit form</button>
                  <button className="rd-btn" onClick={() => setFormValues({})}>Clear</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {table && tab === 'reports' && (
        <div className="rd-panel">
          <div className="rd-heading">Reports</div>
          <div className="rd-row">
            <input className="rd-input" placeholder="Report name" value={reportName} onChange={(e) => setReportName(e.target.value)} />
            <select className="rd-select" value={widgetDraft.type} onChange={(e) => setWidgetDraft({ ...widgetDraft, type: e.target.value as ReportWidget['type'] })}>
              {(['text', 'metric', 'summary', 'chart'] as const).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {widgetDraft.type === 'text' && (
              <input className="rd-input" style={{ width: 240 }} placeholder="Text content" value={widgetDraft.text} onChange={(e) => setWidgetDraft({ ...widgetDraft, text: e.target.value })} />
            )}
            {widgetDraft.type !== 'text' && (
              <>
                <input className="rd-input" placeholder="Widget label" value={widgetDraft.label} onChange={(e) => setWidgetDraft({ ...widgetDraft, label: e.target.value })} />
                {widgetDraft.type === 'metric' ? (
                  <select className="rd-select" value={widgetDraft.columnId} onChange={(e) => setWidgetDraft({ ...widgetDraft, columnId: e.target.value })}>
                    <option value="">Column…</option>
                    {table.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                ) : (
                  <>
                    <select className="rd-select" value={widgetDraft.groupBy} onChange={(e) => setWidgetDraft({ ...widgetDraft, groupBy: e.target.value })}>
                      <option value="">Group by…</option>
                      {table.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select className="rd-select" value={widgetDraft.valueColumn} onChange={(e) => setWidgetDraft({ ...widgetDraft, valueColumn: e.target.value })}>
                      <option value="">Value column (optional)…</option>
                      {table.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </>
                )}
                <select className="rd-select" value={widgetDraft.aggregate} onChange={(e) => setWidgetDraft({ ...widgetDraft, aggregate: e.target.value as typeof widgetDraft.aggregate })}>
                  {AGGREGATES.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </>
            )}
            <button className="rd-btn" onClick={addWidget}>Add widget</button>
            <button className="rd-btn primary" onClick={createReportDraft} disabled={accessLevelForRole === 'no-access'}><Icon name="plus" size={12} /> Create report</button>
          </div>
          {reportWidgets.length > 0 && (
            <div className="rd-row">
              <span className="rd-sub">Draft widgets:</span>
              {reportWidgets.map((widget) => (
                <span key={widget.id} className="rd-col-chip">
                  {widget.type}{widget.type === 'text' ? `: ${widget.text.slice(0, 26)}` : `: ${widget.label || ''}`}
                  <button className="rd-btn danger" onClick={() => setReportWidgets((items) => items.filter((w) => w.id !== widget.id))}>×</button>
                </span>
              ))}
            </div>
          )}
          <div className="rd-row">
            {table.reports.map((report) => (
              <span key={report.id} className="rd-col-chip">
                <button className="rd-btn" style={{ border: 'none', background: 'transparent', padding: '0 2px' }} onClick={() => setActiveReportId(report.id)}>{report.name}</button>
                <span className="rd-badge">{report.widgets.length}</span>
              </span>
            ))}
            {table.reports.length === 0 && <span className="rd-sub">No reports yet. Choose widgets, then create a report.</span>}
          </div>
          {activeReport && (
            <div className="rd-panel" style={{ background: 'var(--bg)' }}>
              <div className="rd-heading">
                <span>{activeReport.name}</span>
                <button className="rd-btn primary" onClick={() => exportReport(activeReport)} disabled={accessLevelForRole === 'no-access'}><Icon name="download" size={12} /> Export PDF</button>
              </div>
              {resolvedReport?.error && <div className="rd-error">{resolvedReport.error}</div>}
              {resolvedReport?.data && resolvedReport.data.widgets.map((widget) => (
                <div key={widget.id} className="rd-widget">
                  {widget.type === 'text' && <p style={{ margin: 0 }}>{widget.text}</p>}
                  {widget.type === 'metric' && (
                    <>
                      <div className="rd-sub">{widget.label}</div>
                      <div className="rd-metric">{widget.value !== undefined ? Math.round(widget.value * 100) / 100 : '—'}</div>
                    </>
                  )}
                  {widget.type === 'summary' && (
                    <>
                      <div className="rd-heading">{widget.label}</div>
                      <table className="rd-table">
                        <thead><tr><th>Group</th><th>Value</th></tr></thead>
                        <tbody>
                          {(widget.rows || []).map((row, idx) => <tr key={idx}><td>{row.group}</td><td>{Math.round(row.value * 100) / 100}</td></tr>)}
                        </tbody>
                      </table>
                    </>
                  )}
                  {widget.type === 'chart' && (
                    <>
                      <div className="rd-heading">{widget.label}</div>
                      <div className="rd-chart" dangerouslySetInnerHTML={{ __html: widget.chart?.svg || '' }} />
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {table && tab === 'access' && (
        <div className="rd-split">
          <div className="rd-panel">
            <div className="rd-heading">Access rules — {table.name}</div>
            <div className="rd-sub">Default for roles without a rule is read-write. A wildcard role "*" applies to roles that have no explicit rule. "no-access" blocks records, views, forms, CSV and reports. "read-only" blocks writes, deletes and form submits.</div>
            <table className="rd-table">
              <thead><tr><th>Role</th><th>Level</th><th>Action</th></tr></thead>
              <tbody>
                {table.accessRules.map((rule) => (
                  <tr key={rule.role}>
                    <td><strong>{rule.role}</strong></td>
                    <td><span className={`rd-badge ${rule.level !== 'read-write' ? 'rd-access' : ''}`}>{rule.level}</span></td>
                    <td><button className="rd-btn danger" onClick={() => deleteAccessRule(rule.role)}>Remove</button></td>
                  </tr>
                ))}
                {table.accessRules.length === 0 && <tr><td colSpan={3} className="rd-sub">No rules. Every role has read-write access.</td></tr>}
              </tbody>
            </table>
            <div className="rd-row">
              <input className="rd-input" placeholder="Role or *" value={accessRole} onChange={(e) => setAccessRole(e.target.value)} />
              <select className="rd-select" value={accessLevel} onChange={(e) => setAccessLevel(e.target.value as AccessLevel)}>
                {ACCESS_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <button className="rd-btn primary" onClick={addAccessRule}>Save rule</button>
            </div>
            <div className="rd-row">
              <span className="rd-sub">Test role:</span>
              <select className="rd-select" value={role} onChange={(e) => { setRole(e.target.value); setCustomRole(''); }}>
                {roleOptions.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <span className={`rd-badge ${accessLevelForRole !== 'read-write' ? 'rd-access' : ''}`}>{effectiveRole}: {accessLevelForRole}</span>
            </div>
          </div>
          <div className="rd-panel">
            <div className="rd-heading">Permission checks</div>
            <div className="rd-sub">Use the acting role at the top of the page, then try records, views, forms, CSV export and report export to test enforcement. The current role has "{accessLevelForRole}" access to {table.name}.</div>
            <div className="rd-row">
              <button className="rd-btn" onClick={() => setTab('records')}>Open records</button>
              <button className="rd-btn" onClick={() => setTab('forms')}>Open forms</button>
              <button className="rd-btn" onClick={() => setTab('reports')}>Open reports</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RelationalDataTool;
