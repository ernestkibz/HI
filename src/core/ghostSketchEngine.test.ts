import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GHOST_WORKSPACES,
  buildGhostPrompt,
  buildLocalGhostSuggestion,
  extractJsonObject,
  ghostEnabled,
  normalizeGhostSuggestion,
  parseGhostSuggestion,
} from './ghostSketchEngine';

test('ghost is available in all eleven working workspaces and respects hidden mode', () => {
  assert.equal(GHOST_WORKSPACES.length, 11);
  assert.equal(ghostEnabled('cad', { ghostMode: 'overlay' }), true);
  assert.equal(ghostEnabled('cad', { ghostMode: 'hidden' }), false);
  assert.equal(ghostEnabled('overview', { ghostMode: 'overlay' }), false);
});

test('prompt asks for one JSON object and carries the current context', () => {
  const prompt = buildGhostPrompt({
    workspace: 'vector',
    prompt: 'balance the lockup',
    context: { width: 1200, shapes: [{ kind: 'rect' }] },
  });
  assert.match(prompt.system, /return only one json object/i);
  assert.match(prompt.system, /"summary"/);
  assert.equal(prompt.expectJson, true);
  assert.match(prompt.user, /balance the lockup/);
  assert.match(prompt.user, /"width":1200/);
});

test('fences and leading prose are tolerated when parsing', () => {
  assert.deepEqual(extractJsonObject('```json\n{"summary":"ok"}\n```'), { summary: 'ok' });
  const parsed = parseGhostSuggestion('slides', 'Here you go:\n{"summary":"Tighten","bullets":["One"]}');
  assert.equal(parsed?.summary, 'Tighten');
  assert.equal(parsed?.workspace, 'slides');
});

test('malformed output is rejected rather than guessed', () => {
  assert.equal(parseGhostSuggestion('writer', 'not json at all'), null);
  assert.equal(parseGhostSuggestion('writer', '[1,2,3]'), null);
  assert.equal(parseGhostSuggestion('writer', ''), null);
});

test('CAD geometry is clamped and unsupported kinds become lines', () => {
  const result = normalizeGhostSuggestion('cad', {
    summary: 'Add a marker',
    entities: [
      { kind: 'circle', center: { x: 20, y: 30 }, radius: 900000 },
      { kind: 'unknown', start: { x: 1e9, y: 0 }, end: { x: 'oops', y: 2500 } },
      { kind: 'polyline', points: [{ x: 0, y: 0 }] },
    ],
  });
  const entities = result.data.entities as Array<Record<string, unknown>>;
  assert.equal(entities.length, 2);
  assert.equal((entities[0] as { radius: number }).radius, 100000);
  assert.equal(entities[1].kind, 'line');
  assert.equal((entities[1] as { start: { x: number } }).start.x, 100000);
  assert.equal((entities[1] as { end: { x: number } }).end.x, 400);
});

test('vector colors stay valid and shapes fit their limits', () => {
  const result = normalizeGhostSuggestion('vector', {
    summary: 'Accent',
    shapes: [
      {
        kind: 'rect',
        x: -20,
        y: 20,
        w: 99999,
        h: 0,
        fill: 'expression(alert(1))',
        stroke: '#0b1a33',
        strokeWidth: 100,
      },
      { kind: 'text', text: 'x'.repeat(500), fill: '#fff' },
    ],
  });
  const shapes = result.data.shapes as Array<Record<string, unknown>>;
  assert.equal(shapes[0].fill, '#1d4ed8');
  assert.equal(shapes[0].w, 4000);
  assert.equal(shapes[0].strokeWidth, 40);
  assert.equal((shapes[1].text as string).length, 120);
});

test('architectural rooms remain positive and bounded', () => {
  const result = normalizeGhostSuggestion('arch', {
    summary: 'Next wing',
    room: { name: '  Library  ', x: 999, y: -20, w: -1, h: 200 },
  });
  const room = result.data.room as { name: string; x: number; y: number; w: number; h: number };
  assert.equal(room.name, 'Library');
  assert.equal(room.x, 400);
  assert.equal(room.y, 0);
  assert.equal(room.w, 0.6);
  assert.equal(room.h, 80);
});

test('clinical suggestions cannot smuggle in citation fields or patient details', () => {
  const result = normalizeGhostSuggestion('clinical', {
    summary: 'draft',
    text: 'De-identified note',
    citation: { title: 'Made up trial', year: '2027', doi: '10.0/example' },
    patientName: 'Do Not Keep',
  });
  assert.deepEqual(Object.keys(result.data).sort(), ['citation', 'text']);
  assert.equal((result.data.citation as { title: string }).title, 'Made up trial');
  assert.equal('patientName' in result.data, false);
});

test('offline ghost still returns a workspace-valid suggestion', () => {
  for (const workspace of GHOST_WORKSPACES) {
    const suggestion = buildLocalGhostSuggestion(workspace, {
      prompt: 'make the next move',
      width: 1000,
      rooms: [{ x: 0, y: 0, w: 4, h: 3 }],
      anchorCell: 'B2',
    });
    assert.equal(suggestion.workspace, workspace);
    assert.ok(suggestion.summary.length > 0);
  }
});
