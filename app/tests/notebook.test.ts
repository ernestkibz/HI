import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  notebookToMarkdown,
  parseNotebook,
  sanitiseNotebookHtml,
} from '../src/lib/notebook.ts';

function sampleNotebook(): string {
  return JSON.stringify({
    nbformat: 4,
    nbformat_minor: 5,
    metadata: { kernelspec: { language: 'python' } },
    cells: [
      { cell_type: 'markdown', metadata: {}, source: ['# Analysis\n', 'Some **bold** text'] },
      {
        cell_type: 'code',
        metadata: {},
        execution_count: 3,
        source: ['print("hi")\n', 'x = 1'],
        outputs: [
          { output_type: 'stream', name: 'stdout', text: 'hi\n' },
          { output_type: 'execute_result', data: { 'text/plain': '1' } },
          {
            output_type: 'display_data',
            data: {
              'image/png': 'iVBORw0KGgo=',
              'text/html': '<table><tr><td>cell</td></tr><tr><td>2</td></tr></table>',
            },
          },
          { output_type: 'error', ename: 'ValueError', evalue: 'bad value', traceback: ['Traceback line'] },
        ],
      },
      { cell_type: 'raw', metadata: {}, source: 'raw text' },
    ],
  });
}

test('parseNotebook reads markdown, code, raw cells and their outputs', () => {
  const document = parseNotebook(sampleNotebook());
  assert.equal(document.nbformat, 4);
  assert.equal(document.language, 'python');
  assert.equal(document.cells.length, 3);

  assert.equal(document.cells[0].kind, 'markdown');
  assert.match(document.cells[0].source, /# Analysis/);

  const code = document.cells[1];
  assert.equal(code.kind, 'code');
  assert.equal(code.executionCount, 3);
  assert.equal(code.outputs.length, 5);
  assert.equal(code.outputs[0].kind, 'stream');
  assert.equal(code.outputs[0].text, 'hi\n');
  assert.equal(code.outputs[1].kind, 'text');
  assert.equal(code.outputs[1].text, '1');
  assert.equal(code.outputs[2].kind, 'image');
  assert.equal(code.outputs[2].image?.mime, 'image/png');
  // display_data with an image and html emits both an image and an html output.
  assert.equal(code.outputs[3].kind, 'html');
  assert.equal(code.outputs[4].kind, 'error');
  assert.match(code.outputs[4].text ?? '', /ValueError/);

  assert.equal(document.cells[2].kind, 'raw');
  assert.equal(document.cells[2].outputs.length, 0);
});

test('parseNotebook rejects malformed and unsupported notebooks with clear errors', () => {
  assert.throws(() => parseNotebook('{not json'), /not valid notebook JSON/);
  assert.throws(() => parseNotebook('{"nbformat":4}'), /no cells array/);
  assert.throws(() => parseNotebook('"text"'), /not a notebook document/);
});

test('sanitiseNotebookHtml removes scripts, handlers and script URLs', () => {
  const dirty =
    '<table onclick="steal()"><tr><td><a href="javascript:alert(1)">x</a></td></tr></table>' +
    '<script>alert(1)</script><img src=x onerror="alert(2)">';
  const clean = sanitiseNotebookHtml(dirty);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onclick/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.match(clean, /<table>/);
});

test('notebookToMarkdown projects cells into a Markdown document', () => {
  const markdown = notebookToMarkdown(parseNotebook(sampleNotebook()));
  assert.match(markdown, /# Analysis/);
  assert.match(markdown, /```python/);
  assert.match(markdown, /print\("hi"\)/);
  assert.match(markdown, /data:image\/png;base64,iVBORw0KGgo=/);
});
