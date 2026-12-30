import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  findWriterMatches,
  initialWriterState,
  replaceLiteral,
  writerCommands,
  writerToMarkdown,
  type WriterDocumentState,
} from './writerDocument';

function newHost() {
  return new DocumentHost<WriterDocumentState>('writer-test', initialWriterState, writerCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('writer.setBlockText edits a block and records a revision', () => {
  const host = newHost();
  host.execute({ command: 'writer.setBlockText', args: { blockId: 'block-2', text: 'Hello world' }, actor: human });
  assert.equal(host.state.blocks[1].text, 'Hello world');
  assert.equal(host.revision, 1);
});

test('writer.addBlock inserts after the given block and rejects duplicates', () => {
  const host = newHost();
  host.execute({ command: 'writer.addBlock', args: { id: 'block-3', afterId: 'block-1', text: 'Intro' }, actor: human });
  assert.deepEqual(host.state.blocks.map((b) => b.id), ['block-1', 'block-3', 'block-2']);
  assert.throws(() =>
    host.execute({ command: 'writer.addBlock', args: { id: 'block-3' }, actor: human }),
  );
});

test('writer.removeBlock keeps at least one block', () => {
  const host = newHost();
  host.execute({ command: 'writer.removeBlock', args: { blockId: 'block-2' }, actor: human });
  assert.equal(host.state.blocks.length, 1);
  assert.throws(() =>
    host.execute({ command: 'writer.removeBlock', args: { blockId: 'block-1' }, actor: human }),
  );
});

test('writer.rename trims and rejects empty titles', () => {
  const host = newHost();
  host.execute({ command: 'writer.rename', args: { title: '  Quarterly report  ' }, actor: human });
  assert.equal(host.state.title, 'Quarterly report');
  assert.throws(() =>
    host.execute({ command: 'writer.rename', args: { title: '   ' }, actor: human }),
  );
});

test('writerToMarkdown renders headings, paragraphs and quotes', () => {
  const state: WriterDocumentState = {
    title: 'Doc',
    blocks: [
      { id: 'a', style: 'h2', text: 'Section' },
      { id: 'b', style: 'normal', text: 'Body text' },
      { id: 'c', style: 'quote', text: 'Line one\nLine two' },
    ],
  };
  assert.equal(writerToMarkdown(state), '## Section\n\nBody text\n\n> Line one\n> Line two');
});

test('writer undo restores the previous text and redo reapplies it', () => {
  const host = newHost();
  const entry = host.execute({ command: 'writer.setBlockText', args: { blockId: 'block-1', text: 'Edited' }, actor: human });
  host.undo(entry.id, human);
  assert.equal(host.state.blocks[0].text, 'Untitled document');
  host.redo(human);
  assert.equal(host.state.blocks[0].text, 'Edited');
});

test('writer.insertTable adds a rectangular table block after the anchor and rejects ragged grids', () => {
  const host = newHost();
  host.execute({
    command: 'writer.insertTable',
    args: { id: 't1', afterId: 'block-1', rows: [['Name', 'Qty'], ['Tea', '2']] },
    actor: human,
  });
  const table = host.state.blocks.find((block) => block.id === 't1');
  assert.deepEqual(table?.table?.rows, [['Name', 'Qty'], ['Tea', '2']]);
  assert.equal(host.state.blocks[1].id, 't1');
  assert.throws(() =>
    host.execute({
      command: 'writer.insertTable',
      args: { id: 't2', rows: [['a', 'b'], ['c']] },
      actor: human,
    }),
  );
});

test('table cells, rows and columns are edited through reversible commands', () => {
  const host = newHost();
  host.execute({
    command: 'writer.insertTable',
    args: { id: 't1', afterId: 'block-1', rows: [['A', 'B'], ['C', 'D']] },
    actor: human,
  });
  host.execute({
    command: 'writer.setTableCell',
    args: { blockId: 't1', row: 0, column: 1, text: 'B2' },
    actor: human,
  });
  host.execute({ command: 'writer.addTableRow', args: { blockId: 't1' }, actor: human });
  host.execute({ command: 'writer.addTableColumn', args: { blockId: 't1' }, actor: human });
  host.execute({ command: 'writer.removeTableColumn', args: { blockId: 't1', column: 2 }, actor: human });
  const removed = host.execute({
    command: 'writer.removeTableRow',
    args: { blockId: 't1', row: 2 },
    actor: human,
  });
  const table = host.state.blocks.find((block) => block.id === 't1');
  assert.deepEqual(table?.table?.rows, [['A', 'B2'], ['C', 'D']]);
  assert.throws(() =>
    host.execute({ command: 'writer.setBlockText', args: { blockId: 't1', text: 'x' }, actor: human }),
  );
  assert.throws(() =>
    host.execute({ command: 'writer.removeTableColumn', args: { blockId: 't1', column: 5 }, actor: human }),
  );
  host.undo(removed.id, human);
  assert.deepEqual(
    host.state.blocks.find((block) => block.id === 't1')?.table?.rows,
    [['A', 'B2'], ['C', 'D'], ['', '']],
  );
});

test('writerToMarkdown renders a table as a Markdown grid', () => {
  const markdown = writerToMarkdown({
    title: 'x',
    blocks: [{ id: 'b1', style: 'normal', text: '', table: { rows: [['A', 'B'], ['1', '2']] } }],
  });
  assert.equal(markdown, '| A | B |\n| --- | --- |\n| 1 | 2 |');
});

test('findWriterMatches scans paragraphs and table cells with case options', () => {
  const state: WriterDocumentState = {
    title: 'x',
    blocks: [
      { id: 'b1', style: 'normal', text: 'Tea and tea.' },
      { id: 'b2', style: 'normal', text: '', table: { rows: [['Tea', 'coffee'], ['tea', 'Tea']] } },
    ],
  };
  const insensitive = findWriterMatches(state, 'tea');
  assert.equal(insensitive.length, 5);
  assert.deepEqual(
    insensitive.map((match) => [match.blockId, match.row, match.column]),
    [
      ['b1', undefined, undefined],
      ['b1', undefined, undefined],
      ['b2', 0, 0],
      ['b2', 1, 0],
      ['b2', 1, 1],
    ],
  );
  assert.equal(findWriterMatches(state, 'tea', { matchCase: true }).length, 2);
  assert.deepEqual(findWriterMatches(state, ''), []);
  assert.equal(replaceLiteral('a.b a.b', 'a.b', 'x', false), 'x x');
  assert.equal(replaceLiteral('Tea tea', 'tea', 'coffee', false), 'coffee coffee');
});

test('writer.replaceAll replaces every literal match in one reversible command', () => {
  const host = newHost();
  host.execute(
    { command: 'writer.setBlockText', args: { blockId: 'block-2', text: 'Tea is tea.' }, actor: human },
  );
  host.execute({ command: 'writer.insertTable', args: { id: 't1', rows: [['tea', 'cake']] }, actor: human });
  const entry = host.execute({
    command: 'writer.replaceAll',
    args: { query: 'tea', replacement: 'coffee' },
    actor: human,
  });
  assert.equal(host.state.blocks.find((b) => b.id === 'block-2')?.text, 'coffee is coffee.');
  assert.deepEqual(host.state.blocks.find((b) => b.id === 't1')?.table?.rows, [['coffee', 'cake']]);
  host.undo(entry.id, human);
  assert.equal(host.state.blocks.find((b) => b.id === 'block-2')?.text, 'Tea is tea.');
  assert.deepEqual(host.state.blocks.find((b) => b.id === 't1')?.table?.rows, [['tea', 'cake']]);
  assert.throws(() =>
    host.execute({ command: 'writer.replaceAll', args: { query: '', replacement: 'x' }, actor: human }),
  );
});

test('writer.setPageSetup validates and merges into the document page setup', () => {
  const host = newHost();
  host.execute({
    command: 'writer.setPageSetup',
    args: { size: 'letter', orientation: 'landscape' },
    actor: human,
  });
  const entry = host.execute({
    command: 'writer.setPageSetup',
    args: { marginMm: 15 },
    actor: human,
  });
  assert.deepEqual(host.state.page, { size: 'letter', orientation: 'landscape', marginMm: 15 });
  assert.throws(() =>
    host.execute({ command: 'writer.setPageSetup', args: { marginMm: 2 }, actor: human }),
  );
  assert.throws(() =>
    host.execute({ command: 'writer.setPageSetup', args: { size: 'b5' as never }, actor: human }),
  );
  host.undo(entry.id, human);
  assert.equal(host.state.page?.marginMm, 20);
});

test('writer.setHeaderFooter stores header and footer text and is reversible', () => {
  const host = newHost();
  const entry = host.execute({
    command: 'writer.setHeaderFooter',
    args: { header: 'Confidential', footer: 'Page 1' },
    actor: human,
  });
  assert.equal(host.state.header, 'Confidential');
  assert.equal(host.state.footer, 'Page 1');
  const second = host.execute({
    command: 'writer.setHeaderFooter',
    args: { header: '' },
    actor: human,
  });
  assert.equal(host.state.header, '');
  assert.equal(host.state.footer, 'Page 1');
  host.undo(second.id, human);
  host.undo(entry.id, human);
  assert.equal(host.state.header, undefined);
  assert.throws(() =>
    host.execute({ command: 'writer.setHeaderFooter', args: {}, actor: human }),
  );
});

test('writer comments attach to a block, resolve and are reversible', () => {
  const host = newHost();
  const added = host.execute({
    command: 'writer.addComment',
    args: {
      id: 'c1',
      blockId: 'block-2',
      text: '  Tighten this paragraph  ',
      author: 'Ada',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    actor: human,
  });
  assert.deepEqual(host.state.comments, [
    {
      id: 'c1',
      blockId: 'block-2',
      text: 'Tighten this paragraph',
      author: 'Ada',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ]);
  const resolved = host.execute({
    command: 'writer.setCommentResolved',
    args: { commentId: 'c1', resolved: true },
    actor: human,
  });
  assert.equal(host.state.comments?.[0].resolved, true);
  host.undo(resolved.id, human);
  assert.equal(host.state.comments?.[0].resolved, undefined);
  const removed = host.execute({
    command: 'writer.removeComment',
    args: { commentId: 'c1' },
    actor: human,
  });
  assert.equal(host.state.comments?.length, 0);
  host.undo(removed.id, human);
  assert.equal(host.state.comments?.[0]?.id, 'c1');
  host.undo(added.id, human);
  assert.equal(host.state.comments, undefined);
  assert.throws(() =>
    host.execute({
      command: 'writer.addComment',
      args: { id: 'c2', blockId: 'missing', text: 'x' },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'writer.addComment',
      args: { id: 'c2', blockId: 'block-2', text: '   ' },
      actor: human,
    }),
  );
});

test('list blocks export as Markdown list items', () => {
  const listDoc: WriterDocumentState = {
    title: 'List',
    blocks: [
      { id: 'b1', style: 'bullet', text: 'First item' },
      { id: 'b2', style: 'numbered', text: 'Second item\nThird item' },
    ],
  };
  const markdown = writerToMarkdown(listDoc);
  assert.ok(markdown.includes('- First item'));
  assert.ok(markdown.includes('1. Second item'));
  assert.ok(markdown.includes('2. Third item'));
});
