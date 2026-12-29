import assert from 'node:assert/strict';
import test from 'node:test';
import { detectTasks, parseProblems, parseTasks, taskCommand } from '../src/lib/tasks.ts';

test('parseTasks keeps valid tasks, clamps malformed fields and ignores unsafe shapes', () => {
  const tasks = parseTasks(
    JSON.stringify({
      tasks: [
        {
          label: ' build app ',
          command: 'npm',
          args: ['run', 'build', 3],
          group: 'build',
          env: { NODE_ENV: 'production', BAD: 7 },
        },
        { label: '', command: 'echo' },
        { label: 'no command' },
        { label: 'test', command: 'npm', args: ['test'], group: 'test', type: 'npm' },
      ],
    }),
  );
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].label, 'build app');
  assert.deepEqual(tasks[0].args, ['run', 'build']);
  assert.deepEqual(tasks[0].env, { NODE_ENV: 'production' });
  assert.equal(tasks[1].type, 'npm');
  assert.equal(tasks[1].group, 'test');
  assert.deepEqual(parseTasks('not json'), []);
});

test('detectTasks reads only manifests that actually exist', () => {
  assert.deepEqual(detectTasks([]), []);
  const labels = detectTasks(['Cargo.toml', 'package.json', 'App.csproj', 'main.py', 'README.md']).map(
    (task) => task.label,
  );
  assert.ok(labels.includes('cargo: build'));
  assert.ok(labels.includes('npm: test'));
  assert.ok(labels.includes('dotnet: build App.csproj'));
  assert.ok(labels.includes('python: main.py'));
  assert.ok(!labels.some((label) => label.includes('sln')));
});

test('taskCommand quotes arguments containing shell metacharacters', () => {
  assert.equal(
    taskCommand({
      label: 'run',
      type: 'shell',
      command: 'node',
      args: ['scripts/my file.js', 'a&b'],
      group: 'run',
    }),
    'node "scripts/my file.js" "a&b"',
  );
});

test('parseProblems extracts TypeScript, Rust and generic diagnostics', () => {
  const output = [
    'src/app.ts(12,5): error TS2322: Type string is not assignable to number',
    'error[E0308]: mismatched types',
    '  --> src/main.rs:42:9',
    'src/lib.rs:7:2: warning: unused variable',
  ].join('\n');
  const problems = parseProblems(output);
  assert.equal(problems.length, 3);
  assert.deepEqual(problems[0], {
    file: 'src/app.ts',
    line: 12,
    column: 5,
    severity: 'error',
    message: 'Type string is not assignable to number',
    source: 'tsc',
  });
  assert.equal(problems[1].file, 'src/main.rs');
  assert.equal(problems[1].line, 42);
  assert.equal(problems[1].severity, 'error');
  assert.equal(problems[2].severity, 'warning');
});
