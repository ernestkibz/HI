import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isTestFile,
  parseTestOutput,
  shouldSkipDir,
  summariseTests,
} from '../src/lib/test-explorer.ts';

test('test-file and ignored-directory detection', () => {
  assert.equal(isTestFile('src/app.test.ts'), true);
  assert.equal(isTestFile('tests/workspace.spec.tsx'), true);
  assert.equal(isTestFile('src/app.ts'), false);
  assert.equal(shouldSkipDir('node_modules'), true);
  assert.equal(shouldSkipDir('src'), false);
});

test('Node TAP output becomes pass/fail test items', () => {
  const items = parseTestOutput(
    [
      'TAP version 13',
      'ok 1 - adds numbers (2ms)',
      'not ok 2 - rejects zero',
      'ok 3 - skips slow case # SKIP',
    ].join('\n'),
  );
  assert.equal(items.length, 3);
  assert.equal(items[0].status, 'passed');
  assert.equal(items[0].durationMs, 2);
  assert.equal(items[1].status, 'failed');
  assert.equal(items[2].status, 'skipped');
});

test('Cargo and pytest output become test items', () => {
  const cargo = parseTestOutput(
    ['test parser::accepts_value ... ok', 'test parser::rejects_value ... FAILED'].join('\n'),
  );
  assert.equal(cargo.length, 2);
  assert.equal(cargo[0].status, 'passed');
  assert.equal(cargo[1].status, 'failed');

  const pytest = parseTestOutput(
    ['tests/test_api.py::test_health PASSED', 'tests/test_api.py::test_create FAILED'].join('\n'),
  );
  assert.equal(pytest.length, 2);
  assert.equal(pytest[1].status, 'failed');
  assert.equal(pytest[0].file, 'tests/test_api.py');
});

test('Jest JSON and TRX output are parsed', () => {
  const jest = JSON.stringify({
    testResults: [
      {
        name: 'src/example.test.ts',
        assertionResults: [
          { title: 'works', status: 'passed', duration: 4 },
          { title: 'fails', status: 'failed' },
          { title: 'skipped', status: 'pending' },
        ],
      },
    ],
  });
  const jestItems = parseTestOutput(jest);
  assert.deepEqual(
    jestItems.map((item) => item.status),
    ['passed', 'failed', 'skipped'],
  );
  assert.equal(jestItems[0].file, 'src/example.test.ts');

  const trx = '<UnitTestResult testName="A &amp; B" outcome="Passed" duration="00:00:00.123" />';
  const trxItems = parseTestOutput(trx);
  assert.equal(trxItems[0].name, 'A & B');
  assert.equal(trxItems[0].status, 'passed');
});

test('test run summaries count only observed results', () => {
  assert.deepEqual(
    summariseTests([
      { id: '1', name: 'a', suite: '', file: '', status: 'passed' },
      { id: '2', name: 'b', suite: '', file: '', status: 'failed' },
      { id: '3', name: 'c', suite: '', file: '', status: 'skipped' },
    ]),
    { total: 3, passed: 1, failed: 1, skipped: 1, unknown: 0 },
  );
});
