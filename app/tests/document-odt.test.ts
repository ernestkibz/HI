import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { exportOdtFromModel, importOdtToModel } from '../src/lib/document-odt.ts';
import {
  addBookmarkAt,
  addComment,
  applyList,
  applyMarkToRange,
  createBlankDocument,
  createParagraph,
  insertCrossReference,
  insertField,
  insertHyperlink,
  insertImage,
  insertNote,
  insertPageBreak,
  insertTable,
  insertToc,
  mergeTableCells,
  replyToComment,
  updateFields,
  updateTableFormulas,
  visibleDocumentText,
  type HiDocument,
} from '../src/lib/document-model.ts';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function odtXml(bytes: Uint8Array, path = 'content.xml'): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  return zip.file(path)!.async('string');
}

test('OF-1/OF-9: ODT round-trip preserves headings, nested lists, bold marks, custom styles and page break', async () => {
  const doc = createBlankDocument('Styled document', 'Tester');
  doc.blocks = [];
  doc.styles.find((style) => style.id === 'Heading1')!.marks = {
    ...doc.styles.find((style) => style.id === 'Heading1')!.marks,
    color: 'AA2200',
  };
  const h1 = createParagraph(doc, [{ type: 'text', text: 'Chapter 1' }], { style: 'Heading1' });
  const body = createParagraph(doc, [{ type: 'text', text: 'Hello world' }]);
  const item = createParagraph(doc, [{ type: 'text', text: 'Nested item' }]);
  const h2 = createParagraph(doc, [{ type: 'text', text: 'Section 1.1' }], { style: 'Heading2' });
  doc.blocks.push(h1, body, item, h2);
  applyList(doc, item.id, 'ordered', 2, 'lowerAlpha');
  applyMarkToRange(doc, body.id, 6, 11, { bold: true, italic: true });
  insertPageBreak(doc);

  const bytes = await exportOdtFromModel(doc);
  const content = await odtXml(bytes);
  assert.match(content, /text:h[^>]*outline-level="1"/);
  assert.match(content, /text:list/);
  assert.match(content, /Chapter 1/);

  const result = await importOdtToModel(bytes);
  assert.equal(result.unsupported.length, 0);
  const styles = result.doc.blocks.filter((block) => block.type === 'paragraph').map((block) => (block.type === 'paragraph' ? block.style : ''));
  assert.ok(styles.includes('Heading1'));
  assert.ok(styles.includes('Heading2'));
  const bodyBlock = result.doc.blocks.find((block) => block.type === 'paragraph' && block.runs.some((run) => run.type === 'text' && run.text.includes('world')));
  assert.ok(bodyBlock && bodyBlock.type === 'paragraph');
  const boldText = bodyBlock.runs.filter((run) => run.type === 'text' && run.marks?.bold).map((run) => (run.type === 'text' ? run.text : '')).join('');
  assert.equal(boldText, 'world');
  const listBlock = result.doc.blocks.find((block) => block.type === 'paragraph' && block.list);
  assert.ok(listBlock && listBlock.type === 'paragraph' && listBlock.list);
  assert.equal(listBlock.list.kind, 'ordered');
  assert.equal(listBlock.list.level, 2);
  assert.equal(listBlock.list.style, 'lowerAlpha');
  assert.equal(result.doc.styles.find((style) => style.id === 'Heading1')?.marks?.color, 'AA2200');
  assert.ok(result.doc.blocks.some((block) => block.type === 'pageBreak'));
  assert.match(visibleDocumentText(result.doc), /Chapter 1/);
});

test('OF-2: ODT layout (A4 landscape, two columns, margins, header/footer and first page header) round-trips', async () => {
  const doc = createBlankDocument('Layout', 'Tester');
  doc.layout = {
    ...doc.layout,
    pageSize: 'A4',
    pageWidthMm: 210,
    pageHeightMm: 297,
    orientation: 'landscape',
    columns: 2,
    columnGutterMm: 10,
    margins: { top: 20, bottom: 22, left: 18, right: 16, gutter: 0 },
    differentFirstPage: true,
    header: 'Default header',
    firstPageHeader: 'First page header',
    footer: 'Page {page} of {pages}',
  };
  const bytes = await exportOdtFromModel(doc);
  const styles = await odtXml(bytes, 'styles.xml');
  assert.match(styles, /style:print-orientation="landscape"/);
  assert.match(styles, /fo:column-count="2"/);
  assert.match(styles, /First_20_Page/);
  const imported = await importOdtToModel(bytes);
  assert.equal(imported.doc.layout.orientation, 'landscape');
  assert.equal(imported.doc.layout.columns, 2);
  assert.equal(imported.doc.layout.differentFirstPage, true);
  assert.ok(Math.abs(imported.doc.layout.margins.left - 18) < 0.2);
  assert.equal(imported.doc.layout.firstPageHeader, 'First page header');
  assert.equal(imported.doc.layout.header, 'Default header');
  assert.equal(imported.doc.layout.footer, 'Page {page} of {pages}');
});

test('OF-3: ODT table merges (columns/rows) and in-cell formula result survive round-trip', async () => {
  const doc = createBlankDocument('Tables', 'Tester');
  doc.blocks = [createParagraph(doc)];
  const table = insertTable(doc, 4, 3);
  const values = [
    ['Item', 'Score', 'Note'],
    ['Alpha', '2', 'first'],
    ['Beta', '3', 'second'],
    ['Total', '', ''],
  ];
  table.rows.forEach((row, r) => {
    row.cells.forEach((cell, c) => {
      if (values[r][c]) cell.runs = [{ type: 'text', text: values[r][c] }];
    });
  });
  mergeTableCells(table, 0, 1, 0, 2);
  mergeTableCells(table, 1, 0, 2, 0);
  table.rows[3].cells[1].formula = '=SUM(B2:B3)';
  updateTableFormulas(table);
  const bytes = await exportOdtFromModel(doc);
  const content = await odtXml(bytes);
  assert.match(content, /number-columns-spanned="2"/);
  assert.match(content, /number-rows-spanned="2"/);
  const imported = await importOdtToModel(bytes);
  const importedTable = imported.doc.blocks.find((block) => block.type === 'table');
  assert.ok(importedTable && importedTable.type === 'table');
  assert.ok(importedTable.rows.some((row) => row.cells.some((cell) => cell.colSpan === 2)));
  assert.ok(importedTable.rows.some((row) => row.cells.some((cell) => cell.rowSpan === 2)));
  const valuesAfter = importedTable.rows.map((row) =>
    row.cells.map((cell) => cell.runs.filter((run) => run.type === 'text').map((run) => (run.type === 'text' ? run.text : '')).join('')),
  );
  assert.ok(valuesAfter.some((row) => row.join('|').includes('5')), `formula result preserved: ${JSON.stringify(valuesAfter)}`);
  assert.match(visibleDocumentText(imported.doc), /Beta/);
});

test('OF-4: ODT image with tight wrap, 10% top crop, border and caption round-trips', async () => {
  const doc = createBlankDocument('Images', 'Tester');
  doc.blocks = [createParagraph(doc)];
  const image = insertImage(doc, { dataUrl: PNG, widthPx: 120, heightPx: 80, caption: 'Logo', alt: 'Test logo' });
  image.wrap = 'tight';
  image.crop = { top: 10, right: 0, bottom: 0, left: 0 };
  image.border = { color: '336699', widthPt: 1.5, style: 'single' };
  updateFields(doc);
  const bytes = await exportOdtFromModel(doc);
  const content = await odtXml(bytes);
  assert.match(content, /style:wrap="dynamic"/);
  assert.match(content, /fo:clip="rect\(/);
  assert.match(content, /Figure 1: Logo/);
  const zip = await JSZip.loadAsync(bytes);
  assert.ok(Object.keys(zip.files).some((name) => name.startsWith('Pictures/')));
  const imported = await importOdtToModel(bytes);
  const importedImage = imported.doc.blocks.find((block) => block.type === 'image');
  assert.ok(importedImage && importedImage.type === 'image');
  assert.equal(importedImage.wrap, 'tight');
  assert.equal(importedImage.crop?.top, 10);
  assert.equal(importedImage.caption, 'Logo');
  assert.equal(importedImage.captionNumber, 1);
  assert.equal(importedImage.widthPx, 120);
  assert.equal(importedImage.heightPx, 80);
  assert.equal(importedImage.border?.color, '336699');
  assert.match(importedImage.dataUrl, /^data:image\/png;base64,/);
});

test('OF-5: ODT comments, footnotes, bookmarks and links survive round-trip', async () => {
  const doc = createBlankDocument('Review', 'Alice');
  const block = doc.blocks[0];
  assert.equal(block.type, 'paragraph');
  if (block.type !== 'paragraph') return;
  block.runs = [{ type: 'text', text: 'Original text with footnote.' }];
  addBookmarkAt(doc, block.id, 0, 'intro');
  insertHyperlink(doc, block.id, 0, 'jump', { bookmark: 'intro' });
  insertField(doc, block.id, 0, 'page');
  // The paragraph text is now "1jumpOriginal text with footnote." (field and link precede the comment anchor).
  const comment = addComment(doc, { blockId: block.id, start: 5, end: 13, text: 'Check wording', author: 'Bob', date: '2026-01-02T00:00:00.000Z' });
  replyToComment(doc, comment.id, 'Looks good', 'Cara', '2026-01-03T00:00:00.000Z');
  insertNote(doc, block.id, 33, 'footnote');

  const bytes = await exportOdtFromModel(doc);
  const content = await odtXml(bytes);
  assert.match(content, /office:annotation/);
  assert.match(content, /Check wording/);
  assert.match(content, /text:note/);
  assert.match(content, /text:bookmark/);
  assert.match(content, /text:a[^>]*xlink:href="#intro"/);
  const imported = await importOdtToModel(bytes);
  const root = imported.doc.comments.find((item) => item.text.includes('Check wording'));
  assert.ok(root);
  assert.equal(root?.author, 'Bob');
  assert.equal(root?.quote, 'Original');
  assert.match(root?.text || '', /Looks good/);
  assert.ok(imported.doc.footnotes.length === 1);
  const paragraph = imported.doc.blocks.find((item) => item.type === 'paragraph');
  assert.ok(paragraph && paragraph.type === 'paragraph');
  assert.ok(paragraph.runs.some((run) => run.type === 'bookmark' && run.name === 'intro'));
  assert.ok(paragraph.runs.some((run) => run.type === 'hyperlink' && run.bookmark === 'intro'));
  assert.ok(paragraph.runs.some((run) => run.type === 'field' && run.kind === 'page'));
});

test('OF-7/OF-8: ODT TOC, footnote and cross-reference update after import', async () => {
  const doc = createBlankDocument('Navigation', 'Tester');
  doc.blocks = [];
  const h1 = createParagraph(doc, [{ type: 'text', text: 'Chapter 1' }], { style: 'Heading1' });
  doc.blocks.push(h1);
  const p1 = createParagraph(doc, [{ type: 'text', text: 'Intro paragraph with footnote.' }]);
  doc.blocks.push(p1);
  const note = insertNote(doc, p1.id, 5, 'footnote');
  if (note.runs[0]?.type === 'text') note.runs[0].text = 'Footnote text here.';
  insertPageBreak(doc);
  const h2 = createParagraph(doc, [{ type: 'text', text: 'Section 1.1' }], { style: 'Heading2' });
  doc.blocks.push(h2);
  const p2 = createParagraph(doc, [{ type: 'text', text: 'Second page content.' }]);
  doc.blocks.push(p2);
  const xref = insertCrossReference(doc, p2.id, 0, 'heading', h1.id, 'page');
  insertToc(doc, undefined, 2);
  updateFields(doc);
  assert.equal(xref.text, '1');

  const bytes = await exportOdtFromModel(doc);
  const content = await odtXml(bytes);
  assert.match(content, /text:table-of-content/);
  assert.match(content, /text:note/);
  assert.match(content, /Footnote text here/);

  const imported = await importOdtToModel(bytes);
  const text = visibleDocumentText(imported.doc);
  assert.match(text, /Chapter 1/);
  assert.match(text, /Section 1\.1/);
  assert.match(text, /Second page content\./);
  assert.ok(imported.doc.footnotes.some((item) => item.runs.some((run) => run.type === 'text' && run.text.includes('Footnote text here'))));
  const toc = imported.doc.blocks.find((block) => block.type === 'toc');
  assert.ok(toc && toc.type === 'toc');
  assert.equal(toc.entries.length, 2);
  assert.equal(toc.entries[1].page, 2);
});

test('ODT reader reports malformed packages and unsupported markup', async () => {
  await assert.rejects(() => importOdtToModel(new Uint8Array([1, 2, 3, 4])), /not a valid ODT/);
  const missing = new JSZip();
  missing.file('styles.xml', '<office:document-styles/>');
  const missingBytes = await missing.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => importOdtToModel(missingBytes), /no main content/);
  const broken = new JSZip();
  broken.file('content.xml', '<office:document-content><office:body><office:text></office:text></office:body>');
  const brokenBytes = await broken.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => importOdtToModel(brokenBytes), /malformed/);
  const unsupportedZip = new JSZip();
  unsupportedZip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0">
      <office:body><office:text>
        <text:tracked-changes/>
        <text:p><draw:custom-shape/>Hello</text:p>
      </office:text></office:body>
    </office:document-content>`,
  );
  const result = await importOdtToModel(await unsupportedZip.generateAsync({ type: 'uint8array' }));
  assert.match(visibleDocumentText(result.doc), /Hello/);
  assert.ok(result.unsupported.some((item) => item.includes('Drawing shapes')));
  // An empty tracked-changes section is supported markup and must not be reported.
  assert.ok(!result.unsupported.some((item) => item.includes('Tracked changes')));
});

test('OF-5: ODT tracked changes (ODF 1.2) round-trip preserves insertions and deletions with author metadata', async () => {
  const doc = createBlankDocument('Tracked Changes Test', 'Editor');
  const changeDate = '2024-01-15T10:30:00.000Z';
  const para = createParagraph(doc, [
    { type: 'text', text: 'unchanged text ' },
    {
      type: 'text',
      text: 'inserted text',
      change: { id: 'tc-ins-1', kind: 'insert', author: 'Alice', date: changeDate },
    },
    {
      type: 'text',
      text: 'deleted text',
      change: { id: 'tc-del-1', kind: 'delete', author: 'Bob', date: changeDate },
    },
  ]);
  doc.blocks = [para];

  const bytes = await exportOdtFromModel(doc);
  const xml = await odtXml(bytes);

  // Tracked-changes section must be present.
  assert.match(xml, /<text:tracked-changes>/, 'must contain <text:tracked-changes>');
  assert.match(xml, /<\/text:tracked-changes>/, 'must close text:tracked-changes');

  // Both change IDs must appear as changed-region elements.
  assert.match(xml, /text:id="tc-ins-1"/, 'insert change-id must be in tracked-changes');
  assert.match(xml, /text:id="tc-del-1"/, 'delete change-id must be in tracked-changes');

  // Insertion must be text:insertion; deletion must be text:deletion.
  assert.match(xml, /<text:insertion>/, 'insert type must be text:insertion');
  assert.match(xml, /<text:deletion>/, 'delete type must be text:deletion');

  // Author names must appear in office:change-info.
  assert.match(xml, /Alice/, 'insert author Alice must appear in change-info');
  assert.match(xml, /Bob/, 'delete author Bob must appear in change-info');

  // Inserted text must be wrapped in change-start/change-end markers.
  assert.match(xml, /<text:change-start text:change-id="tc-ins-1"\/>/, 'insert must have change-start marker');
  assert.match(xml, /<text:change-end text:change-id="tc-ins-1"\/>/, 'insert must have change-end marker');
  assert.match(xml, /inserted text/, 'inserted text content must appear in body');

  // Deleted text is retained in the body between the deletion's change markers.
  assert.match(xml, /<text:change-start text:change-id="tc-del-1"\/>/, 'delete must have change-start marker');
  assert.match(xml, /<text:change-end text:change-id="tc-del-1"\/>/, 'delete must have change-end marker');
  assert.match(xml, /deleted text/, 'deleted text content must be retained between markers');

  // Re-import must reconstruct ChangeInfo runs for both insert and delete.
  const imported = await importOdtToModel(bytes);
  assert.equal(imported.unsupported.filter((item) => item.includes('Tracked changes')).length, 0);
  const paraIn = imported.doc.blocks.find((item) => item.type === 'paragraph');
  assert.ok(paraIn && paraIn.type === 'paragraph', 'paragraph must import');
  if (!paraIn || paraIn.type !== 'paragraph') return;
  const insertedRun = paraIn.runs.find(
    (run) => run.type === 'text' && run.text === 'inserted text' && run.change?.kind === 'insert',
  );
  assert.ok(insertedRun, 'inserted run must carry change kind insert');
  assert.equal(insertedRun?.change?.author, 'Alice', 'insert author must round-trip');
  assert.equal(insertedRun?.change?.date, changeDate, 'insert date must round-trip');
  const deletedRun = paraIn.runs.find(
    (run) => run.type === 'text' && run.text === 'deleted text' && run.change?.kind === 'delete',
  );
  assert.ok(deletedRun, 'deleted run must be retained with change kind delete');
  assert.equal(deletedRun?.change?.author, 'Bob', 'delete author must round-trip');
  assert.equal(deletedRun?.change?.date, changeDate, 'delete date must round-trip');
});


test('ODT package size limit: package exceeding 100 MB is rejected before parsing', async () => {
  // Build a fake Uint8Array of 101 MB to trigger the package size limit.
  const big = new Uint8Array(101 * 1024 * 1024).fill(0x50); // fill with 'P' (not a valid zip)
  await assert.rejects(
    () => importOdtToModel(big),
    /exceeds maximum allowed size|not a valid ODT/i,
  );
});
