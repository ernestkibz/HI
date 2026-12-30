import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDOFF_TOOL_NAME,
  SKETCH_TOOL_NAME,
  actionsFromToolCalls,
  checkSketchActions,
  extractSketchProposal,
  handoffRequestsFromToolCalls,
  handoffTool,
  sketchActionLabel,
  sketchTool,
} from './suggestSketch';

const reply = [
  'Sure — I can tighten the sheet.',
  '```hi-proposal',
  '{"actions":[{"command":"sheet.setCell","args":{"cell":"A1","value":"Total"},"summary":"Set A1 to Total"}]}',
  '```',
].join('\n');

test('extractSketchProposal reads actions and strips the block from the reply', () => {
  const block = extractSketchProposal(
    'Sure.\n```hi-proposal\n{"actions":[{"command":"sheet.setCell","args":{"cell":"A1"},"summary":"Set A1"}]}\n```\nDone.',
  );
  assert.ok(block);
  assert.equal(block!.actions.length, 1);
  assert.equal(block!.actions[0].command, 'sheet.setCell');
  assert.deepEqual(block!.actions[0].args, { cell: 'A1' });
  assert.equal(block!.actions[0].summary, 'Set A1');
  assert.ok(!block!.text.includes('hi-proposal'));
  assert.match(block!.text, /Sure\./);
});

test('extractSketchProposal rejects malformed blocks and non-actions', () => {
  assert.equal(extractSketchProposal('no block here'), null);
  assert.equal(extractSketchProposal('```hi-proposal\nnot json\n```'), null);
  assert.equal(extractSketchProposal('```hi-proposal\n{"actions":[]}\n```'), null);
  assert.equal(extractSketchProposal('```hi-proposal\n{"actions":[{"args":{}}]}\n```'), null);
});

test('checkSketchActions flags commands the open document does not have', () => {
  const checks = checkSketchActions(
    [
      { command: 'sheet.setCell', args: { cell: 'A1' } },
      { command: 'sheet.deleteAll' },
    ],
    ['sheet.setCell', 'sheet.rename'],
  );
  assert.equal(checks[0].ok, true);
  assert.equal(checks[1].ok, false);
  assert.match(checks[1].reason ?? '', /sheet\.deleteAll/);
});

test('checkSketchActions accepts only names the document registered', () => {
  const checks = checkSketchActions(
    [{ command: ' cad.addEntity ', args: { kind: 'line' } }],
    ['cad.addEntity', 'cad.removeEntity'],
  );
  assert.equal(checks[0].ok, true);
  assert.equal(checks[0].action.command, 'cad.addEntity');
});

test('sketchActionLabel falls back to the command name', () => {
  assert.equal(sketchActionLabel({ command: 'sheet.setCell', summary: 'Set A1' }), 'Set A1');
  assert.equal(sketchActionLabel({ command: 'sheet.setCell' }), 'sheet.setCell');
});

test('the sample reply parses into one sheet command', () => {
  const block = extractSketchProposal(reply);
  assert.ok(block);
  assert.equal(block!.actions.length, 1);
  assert.equal(block!.actions[0].command, 'sheet.setCell');
});

test('sketchTool describes hi_command and limits it to the open document commands', () => {
  const tool = sketchTool(['sheet.setCell', 'sheet.rename']);
  assert.equal(tool.name, SKETCH_TOOL_NAME);
  const parameters = tool.parameters as {
    properties: { command: { enum: string[] }; args: { type: string } };
    required: string[];
  };
  assert.deepEqual(parameters.properties.command.enum, ['sheet.setCell', 'sheet.rename']);
  assert.equal(parameters.properties.args.type, 'object');
  assert.deepEqual(parameters.required, ['command']);
});

test('actionsFromToolCalls turns hi_command calls into sketch actions', () => {
  const result = actionsFromToolCalls([
    {
      name: 'hi_command',
      arguments: JSON.stringify({
        command: 'sheet.setCell',
        args: { cell: 'A1', value: 'Total' },
        summary: 'Set A1 to Total',
      }),
    },
  ]);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.actions, [
    { command: 'sheet.setCell', args: { cell: 'A1', value: 'Total' }, summary: 'Set A1 to Total' },
  ]);
});

test('actionsFromToolCalls reports unsupported tools and bad arguments', () => {
  const result = actionsFromToolCalls([
    { name: 'other_tool', arguments: '{}' },
    { name: 'hi_command', arguments: 'not json' },
    { name: 'hi_command', arguments: '{"args":{}}' },
  ]);
  assert.equal(result.actions.length, 0);
  assert.equal(result.problems.length, 3);
  assert.match(result.problems[0], /other_tool/);
});

test('handoffTool describes hi_handoff and needs a summary', () => {
  const tool = handoffTool();
  assert.equal(tool.name, HANDOFF_TOOL_NAME);
  assert.deepEqual(tool.parameters.required, ['summary']);
});

test('handoffRequestsFromToolCalls reads requests and reports bad ones', () => {
  const result = handoffRequestsFromToolCalls([
    {
      name: HANDOFF_TOOL_NAME,
      arguments: '{"summary":"Pick a currency","openDecisions":["USD or EUR?",3,"Keep totals?"]}',
    },
    { name: HANDOFF_TOOL_NAME, arguments: 'not json' },
    { name: HANDOFF_TOOL_NAME, arguments: '{"summary":"  "}' },
    { name: 'hi_command', arguments: '{}' },
  ]);
  assert.deepEqual(result.requests, [
    { summary: 'Pick a currency', openDecisions: ['USD or EUR?', 'Keep totals?'] },
  ]);
  assert.equal(result.problems.length, 2);
});

test('a handoff tool call is not mistaken for a document command suggestion', () => {
  const result = actionsFromToolCalls([
    { name: HANDOFF_TOOL_NAME, arguments: '{"summary":"Your call"}' },
    { name: SKETCH_TOOL_NAME, arguments: '{"command":"sheet.setCell","args":{"cell":"A1","value":"1"}}' },
  ]);
  assert.equal(result.actions.length, 1);
  assert.equal(result.problems.length, 0);
});
