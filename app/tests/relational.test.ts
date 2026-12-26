import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import {
  createDatabase,
  createRelationalTable,
  addRelationalColumn,
  updateRelationalColumn,
  deleteRelationalColumn,
  reorderRelationalColumns,
  addRelationalRow,
  updateRelationalRow,
  deleteRelationalRow,
  duplicateRelationalRow,
  exportTableToCsv,
  importTableFromCsv,
  getEffectiveRows,
  getAccessLevel,
  canAccess,
  assertPermission,
  setAccessRule,
  removeAccessRule,
  createView,
  deleteView,
  resolveView,
  createForm,
  buildFormField,
  isFormFieldVisible,
  visibleFormFields,
  submitForm,
  buildPublicFormDescriptor,
  createReport,
  buildReport,
  renderBarChartSvg,
  exportReportPdf,
  evaluateRelationalExpression,
  getReferenceDisplay,
  serializeRelationalDb,
  deserializeRelationalDb,
  undoRelational,
  redoRelational,
  PermissionDeniedError,
  RelationalValidationError,
  type RelationalDb,
  type RelationalTable,
} from '../src/lib/spreadsheet/relational.ts';

function buildClinic(): { db: RelationalDb; doctors: RelationalTable; patients: RelationalTable } {
  const db = createDatabase();
  const doctors = createRelationalTable(db, 'Doctors', [
    { name: 'Name', type: 'text', required: true },
    { name: 'Specialty', type: 'choice', choices: ['Cardiology', 'General', 'Neurology'] },
    { name: 'Years', type: 'integer' },
  ]);
  const patients = createRelationalTable(db, 'Patients', [
    { name: 'FirstName', type: 'text', required: true },
    { name: 'LastName', type: 'text', required: true },
    { name: 'Age', type: 'integer', defaultValue: 0 },
    { name: 'Score', type: 'decimal' },
    { name: 'Status', type: 'choice', choices: ['Active', 'Urgent', 'Inactive'], defaultValue: 'Active' },
    { name: 'VisitDate', type: 'date' },
    { name: 'Tags', type: 'choiceList', choices: ['new', 'follow-up', 'vip'] },
    { name: 'Doctor', type: 'reference', referenceTableId: doctors.id },
  ]);
  return { db, doctors, patients };
}

test('OF-27: typed relational tables validate, coerce, reference, duplicate, undo and redo', () => {
  const { db, doctors, patients } = buildClinic();
  const doc1 = addRelationalRow(db, doctors.id, { Name: 'Dr. House', Specialty: 'Cardiology', Years: '15' });
  assert.equal(doc1.Name ?? doc1[doctors.columns[0].id], 'Dr. House');
  assert.equal(typeof doc1[doctors.columns[2].id], 'number');

  // Missing required field.
  assert.throws(() => addRelationalRow(db, patients.id, { LastName: 'Smith' }), RelationalValidationError);
  // Bad numeric type.
  assert.throws(() => addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Age: 'forty' }), /expects an integer/);
  // Bad choice.
  assert.throws(() => addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Status: 'Paused' }), /must be one of/);
  // Bad date.
  assert.throws(() => addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', VisitDate: '15/01/2026' }), /expects a date/);
  // Bad reference id.
  assert.throws(() => addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Doctor: 'row-missing' }), /references a row that does not exist/);

  const p1 = addRelationalRow(db, patients.id, {
    FirstName: 'Alice',
    LastName: 'Smith',
    Age: '34',
    Score: '88.5',
    Status: 'Urgent',
    VisitDate: '2026-01-15',
    Tags: 'new,vip',
    Doctor: doc1.id,
  });
  const p2 = addRelationalRow(db, patients.id, {
    FirstName: 'Bob',
    LastName: 'Jones',
    Score: 40,
    Status: 'Inactive',
    Tags: ['follow-up'],
    Doctor: 'Dr. House', // display name is accepted and resolved to the row id
  });
  assert.equal(p1[patients.columns[2].id], 34, 'integer coercion');
  assert.equal(p1[patients.columns[3].id], 88.5, 'decimal coercion');
  assert.deepEqual(p1[patients.columns[6].id], ['new', 'vip']);
  const refCol = patients.columns[7];
  assert.equal(p2[refCol.id], doc1.id, 'reference by display name resolves to id');
  // Defaults apply for omitted fields.
  const p3 = addRelationalRow(db, patients.id, { FirstName: 'Cara', LastName: 'Lee' });
  assert.equal(p3[patients.columns[2].id], 0, 'integer default applies');
  assert.equal(p3[patients.columns[4].id], 'Active', 'choice default applies');
  assert.deepEqual(p3[patients.columns[6].id], [], 'choiceList defaults to an empty list');
  assert.equal(patients.rows.length, 3);

  // Update / duplicate / delete.
  updateRelationalRow(db, patients.id, p2.id, { Status: 'Active', Score: '55.5' });
  assert.equal(p2[patients.columns[4].id], 'Active');
  assert.equal(p2[patients.columns[3].id], 55.5);
  assert.throws(() => updateRelationalRow(db, patients.id, p2.id, { FirstName: '' }), RelationalValidationError);
  const dup = duplicateRelationalRow(db, patients.id, p1.id);
  assert.notEqual(dup.id, p1.id);
  assert.equal(dup[patients.columns[0].id], 'Alice');
  assert.equal(patients.rows.length, 4);
  assert.equal(deleteRelationalRow(db, patients.id, dup.id), true);
  assert.equal(deleteRelationalRow(db, patients.id, 'missing'), false);
  assert.equal(patients.rows.length, 3);

  // Column add/update/reorder/delete.
  const fullName = addRelationalColumn(db, patients.id, { name: 'FullName', type: 'formula', formula: 'CONCAT($FirstName, " ", $LastName)' });
  assert.throws(() => addRelationalColumn(db, patients.id, { name: 'fullname', type: 'text' }), /already exists/);
  updateRelationalColumn(db, patients.id, fullName.id, { name: 'Patient Name' });
  assert.equal(fullName.name, 'Patient Name');
  reorderRelationalColumns(db, patients.id, [fullName.id, patients.columns[0].id]);
  assert.equal(patients.columns[0].id, fullName.id);
  const tempCol = addRelationalColumn(db, patients.id, { name: 'Temp', type: 'text' });
  deleteRelationalColumn(db, patients.id, tempCol.id);
  assert.ok(!patients.columns.some((c) => c.id === tempCol.id));

  // Formula column evaluation.
  const effective = getEffectiveRows(db, patients.id);
  const alice = effective.find((r) => r.id === p1.id)!;
  const bob = effective.find((r) => r.id === p2.id)!;
  assert.equal(alice[fullName.id], 'Alice Smith');
  assert.equal(bob[fullName.id], 'Bob Jones');
  // Original stored rows are not polluted with stale formula output.
  assert.equal(p1[fullName.id], undefined);

  // Undo/redo restores table state.
  const beforeUndo = patients.rows.length;
  addRelationalRow(db, patients.id, { FirstName: 'Dan', LastName: 'Crew' });
  assert.equal(patients.rows.length, beforeUndo + 1);
  assert.equal(undoRelational(db), true);
  assert.equal(patients.rows.length, beforeUndo);
  assert.equal(redoRelational(db), true);
  assert.equal(patients.rows.length, beforeUndo + 1);
  assert.equal(undoRelational(db), true);
  let undoGuard = 0;
  while (undoRelational(db) && undoGuard < 200) undoGuard += 1;
  assert.ok(undoGuard > 0);
  assert.equal(db.tables.length, 0, 'undo history returns to the empty database');
  assert.equal(undoRelational(db), false, 'no more history to undo');
});

test('OF-27: CSV export resolves references and formulas; CSV import is validated and atomic', () => {
  const { db, doctors, patients } = buildClinic();
  const doc = addRelationalRow(db, doctors.id, { Name: 'Dr. House', Specialty: 'Cardiology' });
  addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Age: 34, Score: 88.5, Status: 'Urgent', VisitDate: '2026-01-15', Tags: 'new,vip', Doctor: doc.id });
  addRelationalRow(db, patients.id, { FirstName: 'Bob', LastName: 'Jones', Age: 40, Score: 40, Status: 'Inactive', Tags: 'follow-up', Doctor: doc.id });
  const fullName = addRelationalColumn(db, patients.id, { name: 'FullName', type: 'formula', formula: 'CONCAT($FirstName, " ", $LastName)' });

  const csv = exportTableToCsv(db, patients.id);
  const lines = csv.split(/\r?\n/);
  assert.ok(lines[0].includes('FirstName') && lines[0].includes('Doctor') && lines[0].includes('FullName'));
  assert.ok(csv.includes('Dr. House'), 'reference exported as display value');
  assert.ok(csv.includes('Alice Smith'));
  assert.ok(csv.includes('new; vip') || csv.includes('new,vip'));

  // Import into a separate referrals table.
  const refs = createRelationalTable(db, 'Referrals', [
    { name: 'Label', type: 'text', required: true },
    { name: 'Doctor', type: 'reference', referenceTableId: doctors.id },
    { name: 'Points', type: 'integer' },
    { name: 'Reason', type: 'text' },
  ]);
  const input = 'Label,Doctor,Points\nAlice,Dr. House,10\nBob,Dr. House,20\n';
  const imported = importTableFromCsv(db, refs.id, input);
  assert.equal(imported.imported, 2);
  assert.deepEqual(imported.createdColumns, []);
  assert.equal(refs.rows.length, 2);
  assert.equal(refs.rows[0][refs.columns[1].id], doc.id, 'import resolves doctor display name to row id');
  assert.equal(refs.rows[0][refs.columns[2].id], 10);
  // Import can create missing columns.
  const input2 = 'Label,Doctor,Points,Notes\nCara,Dr. House,30,Follow up\n';
  const imported2 = importTableFromCsv(db, refs.id, input2, { createColumns: true });
  assert.deepEqual(imported2.createdColumns, ['Notes']);
  assert.equal(refs.rows.length, 3);
  // Atomic failure: a bad reference must not leave earlier rows from the same import behind.
  const before = refs.rows.length;
  const bad = 'Label,Doctor,Points\nDan,Dr. House,5\nEve,Dr. Nobody,7\n';
  assert.throws(() => importTableFromCsv(db, refs.id, bad), RelationalValidationError);
  assert.equal(refs.rows.length, before, 'failed import rolls back all rows');
  // Empty CSV.
  assert.deepEqual(importTableFromCsv(db, refs.id, ''), { imported: 0, createdColumns: [] });
  void fullName;
});

test('OF-28: expression language, lookup FIND/LIST, saved views (grid, card, gallery, link) and filters', () => {
  const { db, doctors, patients } = buildClinic();
  const house = addRelationalRow(db, doctors.id, { Name: 'Dr. House', Specialty: 'Cardiology', Years: 15 });
  const wilson = addRelationalRow(db, doctors.id, { Name: 'Dr. Wilson', Specialty: 'General', Years: 12 });
  const p1 = addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Age: 34, Score: 88.5, Status: 'Urgent', Doctor: house.id });
  const p2 = addRelationalRow(db, patients.id, { FirstName: 'Bob', LastName: 'Jones', Age: 40, Score: 40, Status: 'Active', Doctor: wilson.id });
  addRelationalRow(db, patients.id, { FirstName: 'Cara', LastName: 'Lee', Age: 29, Score: 70, Status: 'Inactive', Doctor: house.id });

  // Direct expression evaluation.
  const ev = (expr: string, row: Record<string, unknown>) => evaluateRelationalExpression(expr, { row, db, table: patients });
  assert.equal(ev('CONCAT($FirstName, " ", $LastName)', { FirstName: 'Alice', LastName: 'Smith' }), 'Alice Smith');
  assert.equal(ev('$Age + 1', { Age: 34 }), 35);
  assert.equal(ev('IF($Status = "Urgent", "high", "normal")', { Status: 'Urgent' }), 'high');
  assert.equal(ev('IF(AND($Age >= 18, $Score > 50), "ok", "no")', { Age: 20, Score: 60 }), 'ok');
  assert.equal(ev('IF(OR($Status = "Active", $Status = "Urgent"), 1, 0)', { Status: 'Inactive' }), 0);
  assert.equal(ev('COALESCE($Missing, "fallback")', {}), 'fallback');
  assert.equal(ev('UPPER(LEFT($FirstName, 2)) & "-" & LEN($LastName)', { FirstName: 'Alice', LastName: 'Smith' }), 'AL-5');
  assert.equal(ev('$Score / 100', { Score: 50 }), 0.5);
  assert.throws(() => ev('$Score / 0', { Score: 5 }), /#DIV\/0!/);
  assert.equal(ev('FIND(Doctors, $Name = "Dr. House", Years)', { Name: 'Dr. Wilson' }), 15, 'FIND looks up another table field');
  assert.equal(ev('FIND(Doctors, $Name = "Dr. Wilson")', {}), 'Dr. Wilson', 'FIND without field returns display value');
  assert.deepEqual(ev('LIST(Doctors, $Specialty = "Cardiology", Name)', {}), ['Dr. House']);
  assert.deepEqual(ev('LIST(Doctors, $Years >= 12, Name)', {}), ['Dr. House', 'Dr. Wilson']);

  // Saved views.
  const grid = createView(db, patients.id, { name: 'Urgent patients', type: 'grid', filter: 'OR($Status = "Urgent", $Score >= 70)', visibleColumns: ['FirstName', 'Status', 'Score'] });
  const card = createView(db, patients.id, { name: 'All cards', type: 'card' });
  const gallery = createView(db, patients.id, { name: 'Gallery', type: 'gallery', visibleColumns: ['FirstName', 'Age'] });
  const link = createView(db, patients.id, { name: 'House patients', type: 'link', linkColumnId: patients.columns.find((c) => c.name === 'Doctor')!.id, linkRowId: house.id });
  const resolvedGrid = resolveView(db, patients.id, grid.id);
  assert.equal(resolvedGrid.view.type, 'grid');
  assert.deepEqual(resolvedGrid.columns.map((c) => c.name), ['FirstName', 'Status', 'Score']);
  assert.deepEqual(resolvedGrid.rows.map((r) => r.FirstName ?? r[patients.columns[0].id]), ['Alice', 'Cara']);
  assert.equal(resolveView(db, patients.id, card.id).rows.length, 3);
  assert.deepEqual(resolveView(db, patients.id, card.id).columns.map((c) => c.name), patients.columns.map((c) => c.name));
  assert.deepEqual(resolveView(db, patients.id, gallery.id).columns.map((c) => c.name), ['FirstName', 'Age']);
  const linked = resolveView(db, patients.id, link.id);
  assert.deepEqual(linked.rows.map((r) => r.FirstName ?? r[patients.columns[0].id]), ['Alice', 'Cara']);
  assert.equal(deleteView(db, patients.id, card.id), true);
  assert.equal(deleteView(db, patients.id, card.id), false);
  assert.throws(() => resolveView(db, patients.id, 'missing'), /View not found/);

  // Link display through reference helper.
  const docCol = patients.columns.find((c) => c.name === 'Doctor')!;
  assert.equal(getReferenceDisplay(db, patients, docCol, house.id), 'Dr. House');
  void p1; void p2;
});

test('OF-28: forms support conditional visibility, validation, public descriptors and row creation', () => {
  const { db, doctors, patients } = buildClinic();
  addRelationalRow(db, doctors.id, { Name: 'Dr. House', Specialty: 'Cardiology' });
  const reason = addRelationalColumn(db, patients.id, { name: 'UrgentReason', type: 'text' });
  const statusCol = patients.columns.find((c) => c.name === 'Status')!;
  const firstCol = patients.columns.find((c) => c.name === 'FirstName')!;
  const lastCol = patients.columns.find((c) => c.name === 'LastName')!;
  const scoreCol = patients.columns.find((c) => c.name === 'Score')!;
  const doctorCol = patients.columns.find((c) => c.name === 'Doctor')!;
  const fields = [
    buildFormField(patients, firstCol, { label: 'First name', required: true }),
    buildFormField(patients, lastCol, { required: true }),
    buildFormField(patients, statusCol, { label: 'Status' }),
    buildFormField(patients, scoreCol),
    buildFormField(patients, doctorCol, { helpText: 'Choose a doctor' }),
    buildFormField(patients, reason, { label: 'Why urgent?', required: true, visibleWhen: { columnId: statusCol.id, operator: 'equals', value: 'Urgent' } }),
  ];
  const form = createForm(db, patients.id, 'Patient intake', fields);

  // Visibility operators.
  const vis = (field: typeof fields[number], values: Record<string, unknown>) => isFormFieldVisible(patients, field, values);
  const reasonField = fields[5];
  assert.equal(vis(reasonField, { Status: 'Urgent' }), true);
  assert.equal(vis(reasonField, { Status: 'Active' }), false);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: statusCol.id, operator: 'notEquals', value: 'Active' } }, { Status: 'Urgent' }), true);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: reason.id, operator: 'contains', value: 'pain' } }, { UrgentReason: 'chest pain' }), true);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: scoreCol.id, operator: 'gt', value: '50' } }, { Score: '60' }), true);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: scoreCol.id, operator: 'lt', value: '50' } }, { Score: '60' }), false);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: scoreCol.id, operator: 'gte', value: '60' } }, { Score: '60' }), true);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: scoreCol.id, operator: 'lte', value: '60' } }, { Score: '60' }), true);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: reason.id, operator: 'empty' } }, { UrgentReason: '' }), true);
  assert.equal(isFormFieldVisible(patients, { columnId: reason.id, visibleWhen: { columnId: reason.id, operator: 'notEmpty' } }, { UrgentReason: 'x' }), true);

  // Visible fields depend on values.
  assert.deepEqual(visibleFormFields(patients, form, { Status: 'Active' }).map((f) => f.columnId), [firstCol.id, lastCol.id, statusCol.id, scoreCol.id, doctorCol.id]);
  assert.deepEqual(visibleFormFields(patients, form, { Status: 'Urgent' }).map((f) => f.columnId).slice(-1), [reason.id]);

  // Required visible conditional field and base required fields.
  assert.throws(() => submitForm(db, patients.id, form.id, { Status: 'Urgent', FirstName: 'Ada', LastName: 'Lovelace' }), (err: unknown) => err instanceof RelationalValidationError && /Why urgent\?/.test(err.message));
  assert.throws(() => submitForm(db, patients.id, form.id, { Status: 'Active', LastName: 'Lovelace' }), /First name/);
  // Active submission ignores hidden UrgentReason.
  const activeRow = submitForm(db, patients.id, form.id, { Status: 'Active', FirstName: 'Ada', LastName: 'Lovelace', Age: 36, UrgentReason: 'should be ignored' });
  assert.equal(patients.rows.length, 1);
  assert.equal(activeRow[reason.id], '', 'hidden field is ignored on submit');
  // Urgent submission with reason.
  const urgentRow = submitForm(db, patients.id, form.id, { Status: 'Urgent', FirstName: 'Grace', LastName: 'Hopper', UrgentReason: 'Fever' });
  assert.equal(patients.rows.length, 2);
  assert.equal(urgentRow[reason.id], 'Fever');

  // Public descriptor.
  const descriptor = buildPublicFormDescriptor(patients, form);
  assert.equal(descriptor.formId, form.id);
  assert.equal(descriptor.tableId, patients.id);
  assert.equal(descriptor.title, 'Patient intake');
  assert.equal(descriptor.fields.length, 6);
  const reasonDesc = descriptor.fields.find((f) => f.columnId === reason.id)!;
  assert.equal(reasonDesc.required, true);
  assert.equal(reasonDesc.label, 'Why urgent?');
  assert.deepEqual(reasonDesc.visibleWhen, { columnId: statusCol.id, operator: 'equals', value: 'Urgent' });
  const statusDesc = descriptor.fields.find((f) => f.columnId === statusCol.id)!;
  assert.deepEqual(statusDesc.choices, ['Active', 'Urgent', 'Inactive']);
  assert.throws(() => submitForm(db, patients.id, 'missing-form', {}), /Form not found/);
});

test('OF-29: reports resolve text, metric, summary and chart widgets and export PDF', async () => {
  const { db, patients } = buildClinic();
  addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Score: 88.5, Status: 'Urgent' });
  addRelationalRow(db, patients.id, { FirstName: 'Bob', LastName: 'Jones', Score: 40, Status: 'Inactive' });
  addRelationalRow(db, patients.id, { FirstName: 'Cara', LastName: 'Lee', Score: 70, Status: 'Urgent' });
  const report = createReport(db, patients.id, 'Patient report', [
    { id: 'w-text', type: 'text', text: 'Summary of patients' },
    { id: 'w-count', type: 'metric', label: 'Patients', columnId: 'FirstName', aggregate: 'count' },
    { id: 'w-sum', type: 'metric', label: 'Total score', columnId: 'Score', aggregate: 'sum' },
    { id: 'w-avg', type: 'metric', label: 'Average score', columnId: 'Score', aggregate: 'average' },
    { id: 'w-summary', type: 'summary', label: 'By status', groupBy: 'Status', valueColumn: 'Score', aggregate: 'sum' },
    { id: 'w-chart', type: 'chart', label: 'Score by status', groupBy: 'Status', valueColumn: 'Score', aggregate: 'sum' },
    { id: 'w-count-chart', type: 'chart', label: 'Count by status', groupBy: 'Status', aggregate: 'count' },
  ]);
  const resolved = buildReport(db, patients.id, report.id);
  assert.equal(resolved.tableName, 'Patients');
  assert.equal(resolved.widgets.length, 7);
  assert.equal(resolved.widgets[0].type, 'text');
  assert.equal(resolved.widgets[0].text, 'Summary of patients');
  assert.equal(resolved.widgets[1].value, 3);
  assert.equal(resolved.widgets[2].value, 198.5);
  assert.ok(Math.abs(resolved.widgets[3].value! - 198.5 / 3) < 1e-9);
  const summary = resolved.widgets[4];
  assert.equal(summary.type, 'summary');
  assert.deepEqual(summary.rows, [
    { group: 'Urgent', value: 158.5 },
    { group: 'Inactive', value: 40 },
  ]);
  const chart = resolved.widgets[5];
  assert.equal(chart.type, 'chart');
  assert.deepEqual(chart.chart?.labels, ['Urgent', 'Inactive']);
  assert.deepEqual(chart.chart?.values, [158.5, 40]);
  assert.ok(chart.chart?.svg.startsWith('<svg'));
  assert.ok(chart.chart?.svg.includes('class="report-chart"'));
  assert.ok(chart.chart?.svg.includes('report-bar'));
  assert.ok(chart.chart?.svg.includes('Urgent'));
  assert.equal(chart.chart?.svg, renderBarChartSvg(['Urgent', 'Inactive'], [158.5, 40], 'Score by status'));
  const countChart = resolved.widgets[6];
  assert.deepEqual(countChart.chart?.values, [2, 1]);

  // PDF export.
  const pdfBytes = await exportReportPdf(db, patients.id, report.id);
  assert.equal(new TextDecoder().decode(pdfBytes.slice(0, 5)), '%PDF-');
  const pdf = await PDFDocument.load(pdfBytes);
  assert.ok(pdf.getPageCount() >= 1);
  assert.throws(() => buildReport(db, patients.id, 'missing-report'), /Report not found/);
});

test('OF-29: access rules enforce read-write, read-only and no-access across rows, CSV, views, forms and reports', async () => {
  const { db, patients } = buildClinic();
  const row = addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Score: 90, Status: 'Urgent' });
  createView(db, patients.id, { name: 'All', type: 'grid' });
  const form = createForm(db, patients.id, 'Intake', [buildFormField(patients, 'FirstName'), buildFormField(patients, 'LastName')]);
  const report = createReport(db, patients.id, 'Report', [{ id: 'm', type: 'metric', label: 'Count', columnId: 'FirstName', aggregate: 'count' }]);

  // Default access is read-write.
  assert.equal(getAccessLevel(patients, 'owner'), 'read-write');
  assert.equal(canAccess(patients, 'owner', 'delete'), true);
  // Read-only role.
  setAccessRule(patients, 'guest', 'read-only');
  assert.equal(getAccessLevel(patients, 'guest'), 'read-only');
  assert.equal(getAccessLevel(patients, 'GUEST'), 'read-only', 'role names are case-insensitive');
  assert.equal(canAccess(patients, 'guest', 'read'), true);
  assert.equal(canAccess(patients, 'guest', 'write'), false);
  assert.throws(() => addRelationalRow(db, patients.id, { FirstName: 'Bob', LastName: 'Jones' }, { role: 'guest' }), (err: unknown) => err instanceof PermissionDeniedError && err.code === 'permission-denied' && err.role === 'guest');
  assert.throws(() => updateRelationalRow(db, patients.id, row.id, { FirstName: 'Changed' }, { role: 'guest' }), PermissionDeniedError);
  assert.throws(() => deleteRelationalRow(db, patients.id, row.id, { role: 'guest' }), PermissionDeniedError);
  // Guest can read rows, views, forms metadata and reports/PDF.
  assert.equal(getEffectiveRows(db, patients.id, { role: 'guest' }).length, 1);
  assert.equal(resolveView(db, patients.id, 'All', { role: 'guest' }).rows.length, 1);
  assert.equal(buildReport(db, patients.id, report.id, { role: 'guest' }).widgets[0].value, 1);
  const guestPdf = await exportReportPdf(db, patients.id, report.id, { role: 'guest' });
  assert.equal(new TextDecoder().decode(guestPdf.slice(0, 5)), '%PDF-');
  assert.throws(() => submitForm(db, patients.id, form.id, { FirstName: 'Bob', LastName: 'Jones' }, { role: 'guest' }), PermissionDeniedError);

  // No-access role (specific rule beats wildcard).
  setAccessRule(patients, '*', 'read-only');
  setAccessRule(patients, 'intern', 'no-access');
  assert.equal(getAccessLevel(patients, 'intern'), 'no-access');
  assert.equal(getAccessLevel(patients, 'anyone'), 'read-only', 'wildcard applies to unlisted roles');
  setAccessRule(patients, 'owner', 'read-write');
  assert.equal(getAccessLevel(patients, 'owner'), 'read-write', 'explicit rule wins over wildcard');
  assert.throws(() => getEffectiveRows(db, patients.id, { role: 'intern' }), (err: unknown) => err instanceof PermissionDeniedError && err.code === 'permission-denied' && err.table === 'Patients');
  assert.throws(() => exportTableToCsv(db, patients.id, { role: 'intern' }), PermissionDeniedError);
  assert.throws(() => resolveView(db, patients.id, 'All', { role: 'intern' }), PermissionDeniedError);
  assert.throws(() => buildReport(db, patients.id, report.id, { role: 'intern' }), PermissionDeniedError);
  await assert.rejects(() => exportReportPdf(db, patients.id, report.id, { role: 'intern' }), PermissionDeniedError);
  assert.throws(() => assertPermission(patients, 'intern', 'read'), PermissionDeniedError);
  assert.equal(removeAccessRule(patients, 'intern'), true);
  assert.equal(removeAccessRule(patients, 'intern'), false);
  assert.equal(getAccessLevel(patients, 'intern'), 'read-only', 'wildcard applies after specific rule is removed');
  assert.equal(removeAccessRule(patients, '*'), true);
  assert.equal(getAccessLevel(patients, 'intern'), 'read-write');
});

test('OF-27..OF-29: persistence round-trip and malformed relational data are handled safely', () => {
  const { db, doctors, patients } = buildClinic();
  const doc = addRelationalRow(db, doctors.id, { Name: 'Dr. House', Specialty: 'Cardiology' });
  addRelationalRow(db, patients.id, { FirstName: 'Alice', LastName: 'Smith', Score: 90, Status: 'Urgent', Doctor: doc.id });
  addRelationalColumn(db, patients.id, { name: 'FullName', type: 'formula', formula: 'CONCAT($FirstName, " ", $LastName)' });
  createView(db, patients.id, { name: 'Urgent', type: 'grid', filter: '$Status = "Urgent"' });
  createForm(db, patients.id, 'F', [buildFormField(patients, 'FirstName')]);
  createReport(db, patients.id, 'R', [{ id: 'm', type: 'metric', label: 'Count', columnId: 'FirstName', aggregate: 'count' }]);
  setAccessRule(patients, 'guest', 'read-only');

  const json = serializeRelationalDb(db);
  const back = deserializeRelationalDb(json);
  assert.equal(back.tables.length, 2);
  const bPatients = back.tables.find((t) => t.name === 'Patients')!;
  assert.equal(bPatients.rows.length, 1);
  assert.equal(bPatients.views.length, 1);
  assert.equal(bPatients.forms.length, 1);
  assert.equal(bPatients.reports.length, 1);
  assert.equal(getAccessLevel(bPatients, 'guest'), 'read-only');
  // Formulas, views, forms and reports still work after reload.
  const effective = getEffectiveRows(back, bPatients.id);
  const formulaCol = bPatients.columns.find((c) => c.name === 'FullName')!;
  assert.equal(effective[0][formulaCol.id], 'Alice Smith');
  assert.equal(resolveView(back, bPatients.id, 'Urgent').rows.length, 1);
  assert.equal(buildReport(back, bPatients.id, 'R').widgets[0].value, 1);
  // Persisted data can be mutated and re-serialized.
  addRelationalRow(back, bPatients.id, { FirstName: 'Bob', LastName: 'Jones' }, { role: 'owner' });
  assert.equal(deserializeRelationalDb(serializeRelationalDb(back)).tables.find((t) => t.name === 'Patients')!.rows.length, 2);

  // Malformed inputs.
  assert.throws(() => deserializeRelationalDb('not json'), /invalid JSON/);
  assert.throws(() => deserializeRelationalDb('{}'), /missing tables/);
  assert.throws(() => deserializeRelationalDb('{"version":2,"tables":[]}'), /Unsupported relational data version/);
  assert.throws(() => deserializeRelationalDb('{"version":1,"tables":[{"id":1,"name":"Bad","rows":[]}]}'), /invalid table/);
  assert.throws(() => deserializeRelationalDb('{"version":1,"tables":[null]}'), /invalid table/);
  assert.throws(() => createRelationalTable(db, 'Patients'), /already exists/);
  assert.throws(() => createRelationalTable(db, '   '), /cannot be empty/);
  assert.throws(() => getEffectiveRows(db, 'missing-table'), /Table not found/);
  assert.throws(() => buildReport(db, patients.id, 'missing'), /Report not found/);
});
