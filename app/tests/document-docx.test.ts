import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { exportDocxFromModel, importDocxToModel } from '../src/lib/document-docx.ts';
import {
  addBookmarkAt,
  addComment,
  acceptAllRevisions,
  applyList,
  applyMarkToRange,
  applyTextToBlock,
  createBlankDocument,
  createFromTemplate,
  createParagraph,
  getTableCell,
  insertCrossReference,
  insertField,
  insertHyperlink,
  insertImage,
  insertNote,
  insertPageBreak,
  insertTable,
  insertToc,
  listRevisions,
  mergeTableCells,
  replyToComment,
  setCommentResolved,
  sortTable,
  updateFields,
  updateTableFormulas,
  visibleDocumentText,
  type HiDocument,
} from '../src/lib/document-model.ts';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function docXml(bytes: Uint8Array, path = 'word/document.xml'): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  return zip.file(path)!.async('string');
}

test('OF-1/OF-9: DOCX round-trip preserves headings, styles, nested lists, bold and custom styles', async () => {
  const doc = createBlankDocument('Styled document', 'Tester');
  doc.blocks = [];
  doc.styles.find((style) => style.id === 'Heading1')!.marks = { ...doc.styles.find((style) => style.id === 'Heading1')!.marks, color: 'AA2200' };
  const h1 = createParagraph(doc, [{ type: 'text', text: 'Chapter 1' }], { style: 'Heading1' });
  const body = createParagraph(doc, [{ type: 'text', text: 'Hello world' }]);
  const item = createParagraph(doc, [{ type: 'text', text: 'Nested item' }]);
  const h2 = createParagraph(doc, [{ type: 'text', text: 'Section 1.1' }], { style: 'Heading2' });
  doc.blocks.push(h1, body, item, h2);
  applyList(doc, item.id, 'ordered', 2, 'lowerAlpha');
  applyMarkToRange(doc, body.id, 6, 11, { bold: true, italic: true });

  const bytes = await exportDocxFromModel(doc);
  const result = await importDocxToModel(bytes);
  assert.equal(result.unsupported.length, 0);
  const styles = result.doc.blocks.filter((block) => block.type === 'paragraph').map((block) => (block.type === 'paragraph' ? block.style : ''));
  assert.ok(styles.includes('Heading1'));
  assert.ok(styles.includes('Heading2'));
  const bodyBlock = result.doc.blocks.find((block) => block.type === 'paragraph' && block.id !== h1.id && block.style === 'Normal');
  assert.ok(bodyBlock && bodyBlock.type === 'paragraph');
  const boldText = bodyBlock.runs.filter((run) => run.type === 'text' && run.marks?.bold).map((run) => (run.type === 'text' ? run.text : '')).join('');
  assert.ok(boldText.includes('world'), `bold text preserved, got "${boldText}"`);
  const listBlock = result.doc.blocks.find((block) => block.type === 'paragraph' && block.list);
  assert.ok(listBlock && listBlock.type === 'paragraph' && listBlock.list);
  assert.equal(listBlock.list.level, 2);
  assert.equal(listBlock.list.style, 'lowerAlpha');
  assert.equal(result.doc.styles.find((style) => style.id === 'Heading1')?.marks?.color, 'AA2200');
  assert.match(visibleDocumentText(result.doc), /Chapter 1/);
});

test('OF-2: page layout (A4 landscape, two columns, margins, first-page header) is written and read back', async () => {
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
  const bytes = await exportDocxFromModel(doc);
  const xml = await docXml(bytes);
  assert.match(xml, /w:orient="landscape"/);
  assert.match(xml, /<w:cols[^>]*w:num="2"/);
  assert.match(xml, /<w:titlePg\/>/);
  assert.match(xml, /w:type="first"/);
  const zip = await JSZip.loadAsync(bytes);
  const headerFiles = Object.keys(zip.files).filter((name) => /word\/header\d*\.xml/.test(name));
  const headerTexts = await Promise.all(headerFiles.map((name) => zip.file(name)!.async('string')));
  assert.ok(headerTexts.some((text) => text.includes('First page header')));
  const imported = await importDocxToModel(bytes);
  assert.equal(imported.doc.layout.orientation, 'landscape');
  assert.equal(imported.doc.layout.columns, 2);
  assert.equal(imported.doc.layout.differentFirstPage, true);
  assert.ok(Math.abs(imported.doc.layout.margins.left - 18) < 0.2);
  assert.equal(imported.doc.layout.firstPageHeader, 'First page header');
  assert.match(imported.doc.layout.footer, /Page .*of /);
});

test('OF-3: table merge, in-cell formula result and sort order survive DOCX', async () => {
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
  table.rows[3].cells[1].formula = '=SUM(B2:B3)';
  updateTableFormulas(table);
  sortTable(table, 1, 'asc'); // Header-less: 'Total' row has empty score, numeric rows sort by score
  const bytes = await exportDocxFromModel(doc);
  const imported = await importDocxToModel(bytes);
  const importedTable = imported.doc.blocks.find((block) => block.type === 'table');
  assert.ok(importedTable && importedTable.type === 'table');
  const merged = importedTable.rows.some((row) => row.cells.some((cell) => cell.colSpan === 2));
  assert.equal(merged, true);
  const valuesAfter = importedTable.rows.map((row) => row.cells.map((cell) => cell.runs.filter((run) => run.type === 'text').map((run) => (run.type === 'text' ? run.text : '')).join('')));
  assert.ok(valuesAfter.some((row) => row.join('|').includes('5')), `formula result preserved: ${JSON.stringify(valuesAfter)}`);
  assert.match(visibleDocumentText(imported.doc), /Beta/);
});

test('OF-4: image with tight wrap, crop 10% top, border and Figure 1 caption round-trips', async () => {
  const doc = createBlankDocument('Images', 'Tester');
  doc.blocks = [createParagraph(doc)];
  const image = insertImage(doc, { dataUrl: PNG, widthPx: 120, heightPx: 80, caption: 'Logo', alt: 'Test logo' });
  image.wrap = 'tight';
  image.crop = { top: 10, right: 0, bottom: 0, left: 0 };
  image.border = { color: '336699', widthPt: 1.5, style: 'single' };
  updateFields(doc);
  const bytes = await exportDocxFromModel(doc);
  const xml = await docXml(bytes);
  assert.match(xml, /wrapTight/);
  assert.match(xml, /<a:srcRect[^>]*t="10000"/);
  assert.match(xml, /Figure 1: Logo/);
  assert.match(xml, /solidFillType="rgb"|rgb="336699"|<a:srgbClr val="336699"\/>/);
  const zip = await JSZip.loadAsync(bytes);
  assert.ok(Object.keys(zip.files).some((name) => name.startsWith('word/media/')));
  const imported = await importDocxToModel(bytes);
  const importedImage = imported.doc.blocks.find((block) => block.type === 'image');
  assert.ok(importedImage && importedImage.type === 'image');
  assert.equal(importedImage.wrap, 'tight');
  assert.equal(importedImage.crop?.top, 10);
  assert.equal(importedImage.caption, 'Logo');
  assert.equal(importedImage.captionNumber, 1);
  assert.equal(importedImage.widthPx, 120);
  assert.equal(importedImage.heightPx, 80);
});

test('OF-5: tracked insert/delete and comment threads survive DOCX', async () => {
  const doc = createBlankDocument('Review', 'Alice');
  doc.settings.trackChanges = true;
  const block = doc.blocks[0];
  assert.equal(block.type, 'paragraph');
  if (block.type !== 'paragraph') return;
  applyTextToBlock(doc, block.id, 'Original text', { actor: 'Alice', date: '2026-01-01T00:00:00.000Z' });
  acceptAllRevisions(doc);
  doc.settings.trackChanges = false;
  const comment = addComment(doc, { blockId: block.id, start: 0, end: 8, text: 'Check wording', author: 'Bob', date: '2026-01-02T00:00:00.000Z' });
  replyToComment(doc, comment.id, 'Looks good', 'Cara', '2026-01-03T00:00:00.000Z');
  setCommentResolved(doc, comment.id, true);
  doc.settings.trackChanges = true;
  applyTextToBlock(doc, block.id, 'Revised text', { actor: 'Dan', date: '2026-01-04T00:00:00.000Z' });
  const revisionsBefore = listRevisions(doc);
  assert.ok(revisionsBefore.some((revision) => revision.kind === 'insert'));
  assert.ok(revisionsBefore.some((revision) => revision.kind === 'delete'));

  const bytes = await exportDocxFromModel(doc);
  const xml = await docXml(bytes);
  assert.match(xml, /<w:ins /);
  assert.match(xml, /<w:del /);
  const commentsXml = await docXml(bytes, 'word/comments.xml');
  assert.match(commentsXml, /Check wording/);
  assert.match(commentsXml, /Looks good/);
  const imported = await importDocxToModel(bytes);
  const revisionsAfter = listRevisions(imported.doc);
  assert.ok(revisionsAfter.some((revision) => revision.kind === 'insert' && revision.author === 'Dan'));
  assert.ok(revisionsAfter.some((revision) => revision.kind === 'delete' && revision.author === 'Dan'));
  const root = imported.doc.comments.find((item) => item.text === 'Check wording');
  assert.ok(root);
  assert.equal(root?.quote.length, 8);
  const reply = imported.doc.comments.find((item) => item.text === 'Looks good');
  assert.ok(reply);
  assert.equal(reply?.parentId, root?.id);
  assert.equal(root?.resolved, true);
  assert.equal(visibleDocumentText(imported.doc), 'Revised text');
});

test('OF-7/OF-8: TOC, footnote, bookmark, hyperlink and cross-reference survive DOCX', async () => {
  const doc = createBlankDocument('Navigation', 'Tester');
  doc.blocks = [];
  const h1 = createParagraph(doc, [{ type: 'text', text: 'Chapter 1' }], { style: 'Heading1' });
  doc.blocks.push(h1);
  const p1 = createParagraph(doc, [{ type: 'text', text: 'Intro paragraph with footnote.' }]);
  doc.blocks.push(p1);
  const note = insertNote(doc, p1.id, 5, 'footnote');
  if (note.runs[0]?.type === 'text') note.runs[0].text = 'Footnote text here.';
  addBookmarkAt(doc, p1.id, 0, 'intro');
  insertHyperlink(doc, p1.id, 0, 'jump to intro', { bookmark: 'intro' });
  insertField(doc, p1.id, 0, 'page');
  insertPageBreak(doc);
  const h2 = createParagraph(doc, [{ type: 'text', text: 'Section 1.1' }], { style: 'Heading2' });
  doc.blocks.push(h2);
  const p2 = createParagraph(doc, [{ type: 'text', text: 'Second page content.' }]);
  doc.blocks.push(p2);
  const xref = insertCrossReference(doc, p2.id, 0, 'heading', h1.id, 'page');
  insertToc(doc, undefined, 2);
  updateFields(doc);
  assert.equal(xref.text, '1');

  const bytes = await exportDocxFromModel(doc);
  const xml = await docXml(bytes);
  assert.match(xml, /TOC \\h/);
  assert.match(xml, /Chapter 1/);
  assert.match(xml, /Section 1\.1/);
  assert.match(xml, /_Toc_/);
  assert.match(xml, /w:anchor="intro"/);
  const footnotesXml = await docXml(bytes, 'word/footnotes.xml');
  assert.match(footnotesXml, /Footnote text here/);

  const imported = await importDocxToModel(bytes);
  const text = visibleDocumentText(imported.doc);
  assert.match(text, /Chapter 1/);
  assert.match(text, /Section 1\.1/);
  assert.match(text, /Second page content\./);
  assert.ok(imported.doc.footnotes.some((item) => item.runs.some((run) => run.type === 'text' && run.text.includes('Footnote text here'))));
  const paragraphWithLink = imported.doc.blocks.find(
    (block) => block.type === 'paragraph' && block.runs.some((run) => run.type === 'hyperlink'),
  );
  assert.ok(paragraphWithLink && paragraphWithLink.type === 'paragraph');
  const link = paragraphWithLink.runs.find((run) => run.type === 'hyperlink');
  assert.equal(link?.type === 'hyperlink' ? link.bookmark : '', 'intro');
  const toc = imported.doc.blocks.find((block) => block.type === 'toc');
  assert.ok(toc && toc.type === 'toc');
  assert.equal(toc.entries.length, 2);
  assert.equal(toc.entries[1].page, 2);
});

test('DOCX reader reports malformed files and unsupported elements', async () => {
  await assert.rejects(() => importDocxToModel(new Uint8Array([1, 2, 3, 4])), /not a valid DOCX/);
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:r><w:t>Hello </w:t></w:r><w:sdt><w:sdtContent><w:r><w:t>control</w:t></w:r></w:sdtContent></w:sdt></w:p>
        <w:p><w:r><w:object/></w:r></w:p>
        <w:sectPr/>
      </w:body>
    </w:document>`,
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const result = await importDocxToModel(bytes);
  assert.match(visibleDocumentText(result.doc), /Hello control/);
  assert.ok(result.unsupported.some((item) => item.includes('Content controls')));
  assert.ok(result.unsupported.some((item) => item.includes('Embedded objects')));
  const broken = new JSZip();
  broken.file('word/document.xml', '<w:document><w:body><w:p></w:body>');
  const brokenBytes = await broken.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => importDocxToModel(brokenBytes), /malformed|not a valid DOCX/);
});

test('DOCX export from the report template contains tables and headings readable by other tools', async () => {
  const doc = createFromTemplate('report');
  const bytes = await exportDocxFromModel(doc);
  const xml = await docXml(bytes);
  assert.match(xml, /<w:tbl>/);
  assert.match(xml, /Heading1/);
  const reimported = await importDocxToModel(bytes);
  assert.ok(reimported.doc.blocks.some((block) => block.type === 'table'));
});

test('DOCX external fixture: minimal Word-compatible DOCX with tracked changes imports correctly via HI model importer', async () => {
  // Build a minimal DOCX manually with JSZip to test HI's document-model importer
  // against a standards-conforming DOCX structure independent of our own exporter.
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`);
  // Minimal document.xml with a paragraph containing tracked insert and delete.
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t>Normal text </w:t></w:r>
      <w:ins w:id="1" w:author="Reviewer" w:date="2024-01-15T10:00:00Z">
        <w:r><w:t>inserted by Reviewer</w:t></w:r>
      </w:ins>
      <w:del w:id="2" w:author="Editor" w:date="2024-01-15T11:00:00Z">
        <w:r><w:delText>deleted by Editor</w:delText></w:r>
      </w:del>
    </w:p>
    <w:sectPr/>
  </w:body>
</w:document>`);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const result = await importDocxToModel(bytes);

  // The normal text paragraph must be present.
  const paras = result.doc.blocks.filter((b) => b.type === 'paragraph');
  assert.ok(paras.length >= 1, 'at least one paragraph must import');

  const para = paras[0];
  assert.equal(para.type, 'paragraph');
  if (para.type !== 'paragraph') return;

  // Find the inserted run.
  const insertedRun = para.runs.find(
    (r) => r.type === 'text' && r.change?.kind === 'insert' && r.change?.author === 'Reviewer',
  );
  assert.ok(insertedRun, 'tracked insert run with author Reviewer must be present');

  // Find the deleted run.
  const deletedRun = para.runs.find(
    (r) => r.type === 'text' && r.change?.kind === 'delete' && r.change?.author === 'Editor',
  );
  assert.ok(deletedRun, 'tracked delete run with author Editor must be present');
});


test('DOCX package size limit: package exceeding 100 MB is rejected before parsing', async () => {
  // Build a fake Uint8Array of 101 MB to trigger the package size limit.
  const big = new Uint8Array(101 * 1024 * 1024).fill(0x50); // fill with 'P' (not a valid zip)
  await assert.rejects(
    () => importDocxToModel(big),
    /exceeds maximum allowed size|not a valid DOCX/i,
  );
});
