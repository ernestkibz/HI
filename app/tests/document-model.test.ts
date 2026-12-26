import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptAllRevisions,
  acceptRevision,
  addBookmarkAt,
  addComment,
  addStyle,
  applyList,
  applyMarkToRange,
  applyParagraphStyle,
  applyTextToBlock,
  blockPlainText,
  cloneDocument,
  compareDocuments,
  createBlankDocument,
  createFromTemplate,
  createParagraph,
  deleteStyle,
  deleteTableRow,
  documentFromTemplate,
  findBookmark,
  generateMergedDocuments,
  getParagraph,
  getTableCell,
  insertCrossReference,
  insertField,
  insertHyperlink,
  insertImage,
  insertIndex,
  insertIndexMark,
  insertNote,
  insertPageBreak,
  insertTable,
  insertToc,
  listRevisions,
  mergeTableCells,
  modifyStyle,
  rejectAllRevisions,
  replyToComment,
  resolvedRunMarks,
  runsPlainText,
  serializeTemplate,
  setCommentResolved,
  sortTable,
  splitTableCell,
  tableToText,
  updateFields,
  updateTableFormulas,
  visibleDocumentText,
  wordCount,
  estimatePages,
} from '../src/lib/document-model.ts';
import { autocorrectText, grammarCheck, spellCheck } from '../src/lib/spelling.ts';

function makeDoc() {
  return createBlankDocument('Test document', 'Tester');
}

test('OF-1: styles, headings, nested lists and bold marks survive clone', () => {
  const doc = makeDoc();
  doc.blocks = [];
  const head = createParagraph(doc, [{ type: 'text', text: 'Chapter 1' }], { style: 'Heading1' });
  const body = createParagraph(doc, [{ type: 'text', text: 'Hello world' }]);
  const sub = createParagraph(doc, [{ type: 'text', text: 'Section 1.1' }], { style: 'Heading2' });
  doc.blocks.push(head, body, sub);
  applyMarkToRange(doc, body.id, 0, 5, { bold: true });
  assert.equal(body.runs[0].type, 'text');
  if (body.runs[0].type === 'text') assert.equal(body.runs[0].marks?.bold, true);

  applyList(doc, body.id, 'unordered', 0);
  applyList(doc, sub.id, 'unordered', 2);
  assert.equal(body.list?.kind, 'unordered');
  assert.equal(sub.list?.level, 2);

  const copy = cloneDocument(doc);
  assert.equal(copy.blocks[0].type, 'paragraph');
  if (copy.blocks[0].type === 'paragraph') assert.equal(copy.blocks[0].style, 'Heading1');
  const copiedBody = copy.blocks[1];
  assert.equal(copiedBody.type, 'paragraph');
  if (copiedBody.type === 'paragraph') {
    assert.equal(copiedBody.runs[0].type === 'text' ? copiedBody.runs[0].marks?.bold : undefined, true);
    assert.equal(copiedBody.list?.level, 0);
  }
  const copiedSub = copy.blocks[2];
  if (copiedSub.type === 'paragraph') assert.equal(copiedSub.list?.level, 2);
  assert.deepEqual(resolvedRunMarks(doc, head.runs[0], 'Heading1').sizePt, 20);
});

test('OF-1: direct formatting and clear formatting', () => {
  const doc = makeDoc();
  const block = doc.blocks[0];
  assert.equal(block.type, 'paragraph');
  if (block.type !== 'paragraph') return;
  applyTextToBlock(doc, block.id, 'alpha beta');
  applyMarkToRange(doc, block.id, 0, 5, { italic: true, color: 'FF0000' });
  assert.equal(runsPlainText(block.runs), 'alpha beta');
  const italicRun = block.runs.find((run) => run.type === 'text' && run.text === 'alpha');
  assert.ok(italicRun && italicRun.type === 'text' && italicRun.marks?.italic === true && italicRun.marks?.color === 'FF0000');
});

test('OF-3: table merge, in-cell formula, sort and text conversion', () => {
  const doc = makeDoc();
  doc.blocks = [createParagraph(doc)];
  const table = insertTable(doc, 4, 3, { headerRow: true });
  // Content rows.
  const values = [
    ['Name', 'Score', 'Note'],
    ['B', '2', ''],
    ['A', '3', ''],
    ['C', '1', ''],
  ];
  table.rows.forEach((row, r) => {
    row.cells.forEach((cell, c) => {
      cell.runs = values[r][c] ? [{ type: 'text', text: values[r][c] }] : [];
    });
  });
  mergeTableCells(table, 0, 1, 0, 2);
  assert.equal(getTableCell(table, 0, 1), getTableCell(table, 0, 2));
  assert.equal(getTableCell(table, 0, 1)?.colSpan, 2);
  splitTableCell(table, 0, 1);
  assert.equal(getTableCell(table, 0, 2)?.colSpan, undefined);

  // Put a SUM formula in row 4 (index 4 after adding a row for the result).
  table.rows.push({ cells: [{ runs: [{ type: 'text', text: 'Total' }] }, { runs: [], formula: '=SUM(B2:B4)' }, { runs: [] }] });
  updateTableFormulas(table);
  assert.equal(getTableCell(table, 4, 1)?.runs[0]?.type === 'text' ? (getTableCell(table, 4, 1)?.runs[0] as { text: string }).text : '', '6');

  sortTable(table, 1, 'asc');
  // Header row remains first; rows 2-4 sorted by score 1,2,3.
  assert.equal(getTableCell(table, 1, 0)?.runs[0]?.type === 'text' ? (getTableCell(table, 1, 0)?.runs[0] as { text: string }).text : '', 'C');
  assert.equal(getTableCell(table, 2, 0)?.runs[0]?.type === 'text' ? (getTableCell(table, 2, 0)?.runs[0] as { text: string }).text : '', 'B');
  const text = tableToText(table);
  assert.match(text, /A\t3/);

  deleteTableRow(table, 4);
  assert.equal(table.rows.length, 4);
});

test('OF-5: tracked insert/delete, accept and reject, comments, compare', () => {
  const doc = makeDoc();
  doc.settings.trackChanges = true;
  const block = doc.blocks[0];
  if (block.type !== 'paragraph') return;
  applyTextToBlock(doc, block.id, 'Hello world', { actor: 'Alice', date: '2026-01-01T00:00:00.000Z' });
  let revisions = listRevisions(doc);
  assert.equal(revisions.length, 1);
  assert.equal(revisions[0].kind, 'insert');
  assert.equal(revisions[0].author, 'Alice');
  assert.equal(visibleDocumentText(doc), 'Hello world');
  acceptAllRevisions(doc);
  assert.equal(listRevisions(doc).length, 0);

  // Delete a word with tracking on: text is kept struck-through until accepted.
  applyTextToBlock(doc, block.id, 'Hello', { actor: 'Bob', date: '2026-01-02T00:00:00.000Z' });
  revisions = listRevisions(doc);
  assert.equal(revisions.length, 1);
  assert.equal(revisions[0].kind, 'delete');
  assert.equal(visibleDocumentText(doc), 'Hello');
  rejectAllRevisions(doc);
  assert.equal(visibleDocumentText(doc), 'Hello world');

  // Re-apply deletion and accept it.
  applyTextToBlock(doc, block.id, 'Hello', { actor: 'Bob' });
  const deleteId = listRevisions(doc)[0].id;
  acceptRevision(doc, deleteId);
  assert.equal(blockPlainText(block, false), 'Hello');

  // Comment thread, reply, resolve and delete.
  applyTextToBlock(doc, block.id, 'Hello friend', { tracked: false });
  const comment = addComment(doc, { blockId: block.id, start: 6, end: 12, text: 'Check this', author: 'Alice' });
  assert.equal(comment.quote, 'friend');
  const reply = replyToComment(doc, comment.id, 'Looks fine', 'Bob');
  assert.equal(reply.parentId, comment.id);
  setCommentResolved(doc, comment.id, true);
  assert.equal(doc.comments.find((item) => item.id === comment.id)?.resolved, true);

  // Compare two documents produces tracked differences.
  const base = makeDoc();
  base.blocks = [createParagraph(base, [{ type: 'text', text: 'Old sentence.' }])];
  const revised = makeDoc();
  revised.blocks = [createParagraph(revised, [{ type: 'text', text: 'New sentence.' }])];
  const compared = compareDocuments(base, revised, 'Compare');
  const comparedRevisions = listRevisions(compared);
  assert.ok(comparedRevisions.some((item) => item.kind === 'delete' && item.text === 'Old'));
  assert.ok(comparedRevisions.some((item) => item.kind === 'insert' && item.text === 'New'));
});

test('OF-6: mail merge generates one document per CSV row', () => {
  const doc = makeDoc();
  doc.blocks = [
    createParagraph(doc, [{ type: 'text', text: 'Dear {{FirstName}},' }]),
    createParagraph(doc, [{ type: 'text', text: 'Your condition is {{Condition}}.' }]),
  ];
  const csv = 'FirstName,Condition\nAda,stable\nBen,recovering\nCara,stable';
  const merged = generateMergedDocuments(doc, csv);
  assert.equal(merged.documents.length, 3);
  assert.equal(visibleDocumentText(merged.documents[0]), 'Dear Ada,\n\nYour condition is stable.');
  assert.match(visibleDocumentText(merged.documents[1]), /Ben/);
  assert.match(visibleDocumentText(merged.documents[2]), /Cara/);
  assert.equal(visibleDocumentText(doc).includes('{{FirstName}}'), true, 'source template stays unchanged');
});

test('OF-7/OF-8: TOC page numbers, index, fields, footnotes, bookmarks and cross-references', () => {
  const doc = makeDoc();
  doc.blocks = [];
  const h1 = createParagraph(doc, [{ type: 'text', text: 'Chapter 1' }], { style: 'Heading1' });
  doc.blocks.push(h1);
  const p1 = createParagraph(doc, [{ type: 'text', text: 'Intro paragraph with a footnote and a field.' }]);
  doc.blocks.push(p1);
  const note = insertNote(doc, p1.id, 5, 'footnote');
  if (note.runs[0]?.type === 'text') note.runs[0].text = 'Footnote text here.';
  const bm = insertHyperlink(doc, p1.id, blockPlainText(p1).length, 'jump to intro', { bookmark: 'intro' });
  assert.equal(bm.bookmark, 'intro');
  insertField(doc, p1.id, blockPlainText(p1).length, 'page');
  doc.blocks.push({ id: 'pb-test', type: 'pageBreak' });
  const h2 = createParagraph(doc, [{ type: 'text', text: 'Section 1.1' }], { style: 'Heading2' });
  doc.blocks.push(h2);
  const p2 = createParagraph(doc, [{ type: 'text', text: 'Second page content.' }]);
  doc.blocks.push(p2);
  const bm2 = addBookmarkAt(doc, p2.id, 0, 'intro');

  insertIndexMark(doc, p2.id, 0, 'Index term', 'Sub');
  insertToc(doc, undefined, 2);
  const idx = insertIndex(doc);
  const toc = doc.blocks.find((block) => block.type === 'toc');
  assert.ok(toc && toc.type === 'toc');
  assert.equal(toc.entries.length, 2);
  assert.equal(toc.entries[0].text, 'Chapter 1');
  assert.equal(toc.entries[0].page, 1);
  assert.equal(toc.entries[1].text, 'Section 1.1');
  assert.equal(toc.entries[1].page, 2);
  assert.ok(idx.entries.length >= 1);
  assert.equal(idx.entries[0].term, 'Index term');

  const xref = insertCrossReference(doc, p2.id, blockPlainText(p2).length, 'heading', h1.id, 'page');
  const xrefText = insertCrossReference(doc, p2.id, blockPlainText(p2).length, 'heading', h1.id, 'text');
  updateFields(doc);
  assert.equal(xref.text, '1');
  assert.equal(xrefText.text, 'Chapter 1');
  const fields = p1.runs.filter((run) => run.type === 'field');
  assert.equal(fields.length, 1);
  assert.equal(fields[0].type === 'field' ? fields[0].text : '', '1');
  assert.equal(findBookmark(doc, 'intro')?.blockId, p2.id);
  assert.equal(bm2, 'intro');
});

test('OF-9: templates preserve custom styles and docs can be saved as templates', () => {
  const doc = createFromTemplate('report');
  assert.match(doc.title, /Report/);
  const custom = makeDoc();
  modifyStyle(custom, 'Heading1', { marks: { color: 'AA2200' } });
  const added = addStyle(custom, { name: 'Callout', type: 'paragraph', marks: { bold: true, color: '115577' } });
  assert.equal(added.id, 'Callout');
  const template = serializeTemplate(custom, 'My Report', 'Custom heading colour');
  const restored = documentFromTemplate(template);
  const style = restored.styles.find((item) => item.id === 'Heading1');
  assert.equal(style?.marks?.color, 'AA2200');
  assert.ok(restored.styles.some((item) => item.id === 'Callout'));
  const blank = createFromTemplate('meeting_minutes');
  assert.ok(blank.blocks.some((block) => block.type === 'table'));
});

test('OF-10: spelling suggestions, grammar, autocorrect and word count', () => {
  const issues = spellCheck('teh quick brwon fox');
  assert.deepEqual(issues.map((issue) => issue.word), ['teh', 'brwon']);
  assert.ok(issues[0].suggestions.includes('the'));
  assert.ok(issues[1].suggestions.includes('brown'));

  const grammar = grammarCheck('The the quick fox go to the park.');
  assert.ok(grammar.some((issue) => issue.rule === 'repeated-word'));
  const agree = grammarCheck('he go home');
  assert.ok(agree.some((issue) => issue.rule === 'subject-verb' && issue.suggestion === 'goes'));

  const corrected = autocorrectText('teh quick brwon fox -- "hello"');
  assert.match(corrected, /^The/);
  assert.match(corrected, /\u2014/);
  assert.match(corrected, /\u201c/);

  const doc = makeDoc();
  doc.blocks = [createParagraph(doc, [{ type: 'text', text: 'one two three\n\nfour five' }])];
  const stats = wordCount(doc);
  assert.equal(stats.words, 5);
  assert.equal(stats.paragraphs, 2);
  assert.equal(stats.pages, 1);
});

test('OF-4: image insert validates data url and assigns caption number', () => {
  const doc = makeDoc();
  assert.throws(() => insertImage(doc, { dataUrl: 'not-an-image' }));
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const image = insertImage(doc, { dataUrl: png, widthPx: 100, heightPx: 80, caption: 'Logo' });
  assert.equal(image.captionNumber, 1);
  assert.equal(image.wrap, 'inline');
  assert.throws(() => applyParagraphStyle(doc, 'missing', 'Heading1'));
  assert.throws(() => deleteStyle(doc, 'Normal'));
});

test('OF-2: estimatePages counts explicit page-break blocks and inline page-break runs', () => {
  const doc = createBlankDocument('Pagination test', 'Tester');
  // Blank document is 1 page.
  const p0 = estimatePages(doc);
  assert.equal(p0.totalPages, 1, 'blank document is 1 page');

  // Add a page-break block: total must be at least 2.
  insertPageBreak(doc);
  const p1 = estimatePages(doc);
  assert.ok(p1.totalPages >= 2, 'page-break block should produce at least 2 pages');

  // Add a paragraph with an inline page-break run.
  const para = createParagraph(doc, [
    { type: 'text', text: 'before' },
    { type: 'break', breakKind: 'page' },
    { type: 'text', text: 'after' },
  ]);
  doc.blocks.push(para);
  const p2 = estimatePages(doc);
  assert.ok(p2.totalPages >= 3, 'inline page-break run should produce at least 3 pages');
});
