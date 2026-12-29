import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dotnetCreateCommand,
  findDotnetProjects,
  validateDotnetName,
} from '../src/lib/dotnet.ts';

test('validateDotnetName rejects empty, relative and shell-like names', () => {
  assert.equal(validateDotnetName('HiApp'), null);
  assert.equal(validateDotnetName('Hi.Core_2'), null);
  assert.ok(validateDotnetName(''));
  assert.ok(validateDotnetName('../escape'));
  assert.ok(validateDotnetName('bad name'));
  assert.ok(validateDotnetName('bad"name'));
});

test('dotnetCreateCommand validates name and template before interpolation', () => {
  assert.equal(
    dotnetCreateCommand('HiApp', 'console'),
    'dotnet new console --name "HiApp" --output "HiApp"',
  );
  assert.equal(dotnetCreateCommand('Bad Name', 'console'), null);
  assert.equal(dotnetCreateCommand('HiApp', 'web' as never), null);
});

test('findDotnetProjects lists solutions before projects and handles slnx', () => {
  const projects = findDotnetProjects([
    'App.csproj',
    'App.sln',
    'Lib.fsproj',
    'Next.slnx',
    'README.md',
  ]);
  assert.deepEqual(
    projects.map((project) => [project.name, project.kind, project.extension]),
    [
      ['App.sln', 'solution', '.sln'],
      ['Next.slnx', 'solution', '.slnx'],
      ['App.csproj', 'project', '.csproj'],
      ['Lib.fsproj', 'project', '.fsproj'],
    ],
  );
});
