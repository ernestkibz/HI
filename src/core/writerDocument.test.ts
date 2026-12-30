import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  initialWriterState,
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
