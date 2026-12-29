import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hunkPatch, parseUnifiedDiff } from '../src/lib/git-diff.ts';

const DIFF = [
  'diff --git a/src/app.ts b/src/app.ts',
  'index 1111111..2222222 100644',
  '--- a/src/app.ts',
  '+++ b/src/app.ts',
  '@@ -1,3 +1,3 @@',
  ' const a = 1;',
  '-const b = 2;',
  '+const b = 3;',
  ' const c = 4;',
  '@@ -10,2 +10,3 @@ function later() {',
  ' const d = 5;',
  '+const e = 6;',
  ' const f = 7;',
  'diff --git a/README.md b/README.md',
  '--- a/README.md',
  '+++ b/README.md',
  '@@ -1 +1 @@',
  '-old',
  '+new',
  '',
].join('\n');

test('parseUnifiedDiff keeps file text and hunk boundaries', () => {
  const files = parseUnifiedDiff(DIFF);
  assert.equal(files.length, 2);

  const app = files[0];
  assert.equal(app.name, 'src/app.ts');
  assert.equal(app.hunks.length, 2);
  assert.equal(app.hunks[0].header, '@@ -1,3 +1,3 @@');
  assert.deepEqual(app.hunks[0].lines, [' const a = 1;', '-const b = 2;', '+const b = 3;', ' const c = 4;']);
  assert.equal(app.hunks[1].header, '@@ -10,2 +10,3 @@ function later() {');
  assert.equal(app.hunks[1].lines.length, 3);
  assert.match(app.original, /const b = 2;/);
  assert.match(app.modified, /const b = 3;/);

  assert.equal(files[1].name, 'README.md');
  assert.equal(files[1].hunks.length, 1);
});

test('hunkPatch builds a patch containing only the requested hunk', () => {
  const [app] = parseUnifiedDiff(DIFF);
  const patch = hunkPatch(app, app.hunks[1]);
  const lines = patch.split('\n');
  assert.equal(lines[0], 'diff --git a/src/app.ts b/src/app.ts');
  assert.equal(lines[1], '--- a/src/app.ts');
  assert.equal(lines[2], '+++ b/src/app.ts');
  assert.equal(lines[3], '@@ -10,2 +10,3 @@ function later() {');
  assert.equal(lines[4], ' const d = 5;');
  assert.equal(lines[5], '+const e = 6;');
  assert.equal(lines[6], ' const f = 7;');
  // The other hunk and the other file never appear in a single-hunk patch.
  assert.doesNotMatch(patch, /const b = 2/);
  assert.doesNotMatch(patch, /README/);
});

test('parseUnifiedDiff keeps content lines that start with -- or ++ and real headers', () => {
  const diff = [
    'diff --git a/tricky.txt b/tricky.txt',
    '--- a/tricky.txt',
    '+++ b/tricky.txt',
    '@@ -1,2 +1,2 @@',
    ' keep',
    '--- removed line that starts with dashes',
    '+++ added line that starts with pluses',
    '',
  ].join('\n');
  const [file] = parseUnifiedDiff(diff);
  assert.equal(file.hunks.length, 1);
  assert.deepEqual(file.hunks[0].lines, [
    ' keep',
    '--- removed line that starts with dashes',
    '+++ added line that starts with pluses',
  ]);

  const added = [
    'diff --git a/new.txt b/new.txt',
    'new file mode 100644',
    '--- /dev/null',
    '+++ b/new.txt',
    '@@ -0,0 +1 @@',
    '+hello',
    '',
  ].join('\n');
  const [created] = parseUnifiedDiff(added);
  assert.equal(created.originalHeader, '/dev/null');
  assert.equal(created.modifiedHeader, 'b/new.txt');
  const patch = hunkPatch(created, created.hunks[0]);
  assert.match(patch, /--- \/dev\/null/);
  assert.match(patch, /\+\+\+ b\/new\.txt/);
});

test('a single hunk patch reverts one change and leaves the other in place', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hi-hunk-'));
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'HI Test');
    const file = join(dir, 'sample.txt');
    const base = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`).join('\n') + '\n';
    writeFileSync(file, base);
    git('add', 'sample.txt');
    git('commit', '-q', '-m', 'base');

    const changed = base.replace('line 2', 'line two').replace('line 18', 'line eighteen');
    writeFileSync(file, changed);
    const diff = git('diff', '--no-color');

    const files = parseUnifiedDiff(diff);
    assert.equal(files.length, 1);
    assert.equal(files[0].hunks.length, 2);

    const patchFile = join(dir, 'one-hunk.patch');
    writeFileSync(patchFile, hunkPatch(files[0], files[0].hunks[0]));
    git('apply', '--reverse', patchFile);

    const reverted = readFileSync(file, 'utf8');
    assert.match(reverted, /^line 2$/m);
    assert.match(reverted, /^line eighteen$/m);
    assert.doesNotMatch(reverted, /line two/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
