import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { fillPdfFormFields, initialPdfFormValues, readPdfFormFields } from '../src/lib/pdf-forms.ts';

async function formPdf(): Promise<string> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([420, 595]);
  const form = pdf.getForm();
  const approvalName = form.createTextField('approval.name');
  approvalName.setText('Ada Lovelace');
  approvalName.addToPage(page, { x: 40, y: 520, width: 180, height: 24 });
  const approved = form.createCheckBox('approval.approved');
  approved.check();
  approved.addToPage(page, { x: 40, y: 480, width: 16, height: 16 });
  const rating = form.createDropdown('approval.rating');
  rating.addOptions(['Low', 'Medium', 'High']);
  rating.select('Medium');
  rating.addToPage(page, { x: 40, y: 440, width: 120, height: 24 });
  const decision = form.createRadioGroup('approval.decision');
  decision.addOptionToPage('Approve', page, { x: 40, y: 400, width: 16, height: 16 });
  decision.addOptionToPage('Reject', page, { x: 120, y: 400, width: 16, height: 16 });
  decision.select('Approve');
  const colours = form.createOptionList('approval.colours');
  colours.addOptions(['Red', 'Green', 'Blue']);
  colours.select('Green');
  colours.addToPage(page, { x: 40, y: 330, width: 120, height: 50 });
  return Buffer.from(await pdf.save()).toString('base64');
}

test('detects AcroForm fields and their current values', async () => {
  const fields = await readPdfFormFields(await formPdf());
  assert.equal(fields.length, 5);
  const byName = Object.fromEntries(fields.map((field) => [field.name, field]));
  assert.equal(byName['approval.name'].kind, 'text');
  assert.equal(byName['approval.name'].text, 'Ada Lovelace');
  assert.equal(byName['approval.approved'].kind, 'checkbox');
  assert.equal(byName['approval.approved'].checked, true);
  assert.equal(byName['approval.rating'].kind, 'dropdown');
  assert.deepEqual(byName['approval.rating'].selected, ['Medium']);
  assert.deepEqual(byName['approval.rating'].options, ['Low', 'Medium', 'High']);
  assert.equal(byName['approval.decision'].kind, 'radio');
  assert.deepEqual(byName['approval.decision'].selected, ['Approve']);
  assert.equal(byName['approval.colours'].kind, 'optionlist');
  assert.deepEqual(byName['approval.colours'].selected, ['Green']);
  const initial = initialPdfFormValues(fields);
  assert.equal(initial['approval.name'], 'Ada Lovelace');
  assert.deepEqual(initial['approval.rating'], ['Medium']);
  assert.equal(initial['approval.approved'], true);
});

test('fills text, checkbox, radio, dropdown and option-list values and saves', async () => {
  const source = await formPdf();
  const filled = await fillPdfFormFields(source, {
    'approval.name': 'Grace Hopper',
    'approval.approved': false,
    'approval.rating': ['High'],
    'approval.decision': 'Reject',
    'approval.colours': ['Blue'],
  });
  assert.ok(filled instanceof Uint8Array);
  assert.ok(filled.length > 0);
  const fields = await readPdfFormFields(Buffer.from(filled).toString('base64'));
  const byName = Object.fromEntries(fields.map((field) => [field.name, field]));
  assert.equal(byName['approval.name'].text, 'Grace Hopper');
  assert.equal(byName['approval.approved'].checked, false);
  assert.deepEqual(byName['approval.rating'].selected, ['High']);
  assert.deepEqual(byName['approval.decision'].selected, ['Reject']);
  assert.deepEqual(byName['approval.colours'].selected, ['Blue']);
});

test('partial updates keep the untouched field values', async () => {
  const source = await formPdf();
  const filled = await fillPdfFormFields(source, { 'approval.name': 'Katherine Johnson' });
  const fields = await readPdfFormFields(Buffer.from(filled).toString('base64'));
  const byName = Object.fromEntries(fields.map((field) => [field.name, field]));
  assert.equal(byName['approval.name'].text, 'Katherine Johnson');
  assert.equal(byName['approval.approved'].checked, true);
  assert.deepEqual(byName['approval.rating'].selected, ['Medium']);
});

test('an empty text value clears the field', async () => {
  const source = await formPdf();
  const filled = await fillPdfFormFields(source, { 'approval.name': '' });
  const fields = await readPdfFormFields(Buffer.from(filled).toString('base64'));
  const name = fields.find((field) => field.name === 'approval.name');
  assert.ok(name);
  assert.equal(name.text ?? '', '');
});
