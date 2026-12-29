/** Project task definitions, detection and problem matchers (S8 CD-9). */

export type TaskGroup = 'build' | 'test' | 'run';

export interface TaskDefinition {
  label: string;
  type: 'shell' | 'npm' | 'cargo' | 'dotnet' | 'python';
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  group: TaskGroup;
  problemMatcher?: string;
}

export interface Problem {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  source: string;
}

const GROUPS: TaskGroup[] = ['build', 'test', 'run'];
const TYPES: TaskDefinition['type'][] = ['shell', 'npm', 'cargo', 'dotnet', 'python'];

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Read a `.hi/tasks.json` task list; malformed tasks are dropped. */
export function parseTasks(json: string): TaskDefinition[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { tasks?: unknown }).tasks)
      ? (data as { tasks: unknown[] }).tasks
      : [];
  const tasks: TaskDefinition[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const label = asString(record.label).trim();
    const command = asString(record.command).trim();
    if (!label || !command) continue;
    const type = TYPES.includes(record.type as TaskDefinition['type'])
      ? (record.type as TaskDefinition['type'])
      : 'shell';
    const args = Array.isArray(record.args)
      ? record.args.filter((arg): arg is string => typeof arg === 'string')
      : [];
    const group = GROUPS.includes(record.group as TaskGroup)
      ? (record.group as TaskGroup)
      : 'build';
    const env: Record<string, string> | undefined =
      record.env && typeof record.env === 'object'
        ? Object.fromEntries(
            Object.entries(record.env as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          )
        : undefined;
    tasks.push({
      label,
      type,
      command,
      args,
      group,
      cwd: asString(record.cwd) || undefined,
      env: env && Object.keys(env).length > 0 ? env : undefined,
      problemMatcher: asString(record.problemMatcher) || undefined,
    });
    if (tasks.length >= 100) break;
  }
  return tasks;
}

function hasFile(names: string[], wanted: string): boolean {
  return names.some((name) => name.toLowerCase() === wanted.toLowerCase());
}

function filesWithExt(names: string[], ext: string): string[] {
  return names.filter((name) => name.toLowerCase().endsWith(ext));
}

/**
 * Detect common build/test tasks from the project's top-level entries.
 * Nothing is invented when a manifest is absent.
 */
export function detectTasks(names: string[]): TaskDefinition[] {
  const tasks: TaskDefinition[] = [];

  if (hasFile(names, 'Cargo.toml')) {
    tasks.push(
      { label: 'cargo: build', type: 'cargo', command: 'cargo', args: ['build'], group: 'build', problemMatcher: 'rustc' },
      { label: 'cargo: check', type: 'cargo', command: 'cargo', args: ['check'], group: 'build', problemMatcher: 'rustc' },
      { label: 'cargo: test', type: 'cargo', command: 'cargo', args: ['test'], group: 'test', problemMatcher: 'rustc' },
    );
  }

  if (hasFile(names, 'package.json')) {
    tasks.push(
      { label: 'npm: build', type: 'npm', command: 'npm', args: ['run', 'build'], group: 'build', problemMatcher: 'tsc' },
      { label: 'npm: test', type: 'npm', command: 'npm', args: ['test'], group: 'test', problemMatcher: 'node-test' },
    );
  }

  const projects = [...filesWithExt(names, '.csproj'), ...filesWithExt(names, '.fsproj')];
  const solutions = filesWithExt(names, '.sln');
  for (const project of projects.slice(0, 4)) {
    tasks.push(
      {
        label: `dotnet: build ${project}`,
        type: 'dotnet',
        command: 'dotnet',
        args: ['build', project],
        group: 'build',
        problemMatcher: 'msbuild',
      },
      {
        label: `dotnet: test ${project}`,
        type: 'dotnet',
        command: 'dotnet',
        args: ['test', project],
        group: 'test',
        problemMatcher: 'dotnet',
      },
    );
  }
  for (const solution of solutions.slice(0, 2)) {
    tasks.push({
      label: `dotnet: build ${solution}`,
      type: 'dotnet',
      command: 'dotnet',
      args: ['build', solution],
      group: 'build',
      problemMatcher: 'msbuild',
    });
  }

  for (const script of filesWithExt(names, '.py').slice(0, 4)) {
    tasks.push({
      label: `python: ${script}`,
      type: 'python',
      command: 'python',
      args: [script],
      group: 'run',
      problemMatcher: 'python',
    });
  }

  return tasks;
}

/** Build the shell line for a task, quoting arguments that contain spaces. */
export function taskCommand(task: TaskDefinition): string {
  const quote = (value: string) => (/[\s"&|<>^]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);
  return [task.command, ...task.args].map(quote).join(' ');
}

const MAX_PROBLEMS = 400;

/**
 * Parse compiler/test output into problems. Known matchers are tsc/msbuild,
 * rustc/cargo, python, eslint and plain `file:line:col: error: message`.
 */
export function parseProblems(output: string, matcher?: string): Problem[] {
  const problems: Problem[] = [];
  const lines = output.split(/\r?\n/);
  let pendingRustError: string | null = null;
  let pendingEslintFile: string | null = null;

  const push = (problem: Problem) => {
    if (problems.length < MAX_PROBLEMS) problems.push(problem);
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;

    const rustError = /^(error|warning)(\[[A-Z0-9]+\])?:\s+(.+)$/.exec(line);
    if (rustError) {
      pendingRustError = `${rustError[1] === 'error' ? 'error' : 'warning'}: ${rustError[3]}`;
      continue;
    }
    const rustLocation = /^\s*-->\s+(.+?):(\d+):(\d+)\s*$/.exec(line);
    if (rustLocation && pendingRustError) {
      const [severity, ...rest] = pendingRustError.split(': ');
      push({
        file: rustLocation[1],
        line: Number(rustLocation[2]),
        column: Number(rustLocation[3]),
        severity: severity === 'error' ? 'error' : 'warning',
        message: rest.join(': '),
        source: 'rustc',
      });
      pendingRustError = null;
      continue;
    }

    // TypeScript: src/app.ts(12,5): error TS2322: message
    const tsc = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(?:TS\d+:\s+)?(.+)$/.exec(line);
    if (tsc) {
      push({
        file: tsc[1],
        line: Number(tsc[2]),
        column: Number(tsc[3]),
        severity: tsc[4] === 'error' ? 'error' : 'warning',
        message: tsc[5],
        source: 'tsc',
      });
      continue;
    }

    const python = /^File "(.+?)", line (\d+)/.exec(line);
    if (python) {
      push({
        file: python[1],
        line: Number(python[2]),
        column: 1,
        severity: 'error',
        message: 'Python traceback',
        source: 'python',
      });
      continue;
    }

    // ESLint header: /path/file.ts
    if (/^([A-Za-z]:)?[\\/].+\.[a-z]+$/i.test(line) && matcher === 'eslint') {
      pendingEslintFile = line;
      continue;
    }
    const eslint = /^\s*(\d+):(\d+)\s+(error|warning)\s+(.+)$/.exec(line);
    if (eslint && pendingEslintFile) {
      push({
        file: pendingEslintFile,
        line: Number(eslint[1]),
        column: Number(eslint[2]),
        severity: eslint[3] === 'error' ? 'error' : 'warning',
        message: eslint[4],
        source: 'eslint',
      });
      continue;
    }

    // Generic: file:line:col: error: message
    const generic = /^(.+?):(\d+):(\d+):\s+(error|warning|info):\s+(.+)$/.exec(line);
    if (generic) {
      push({
        file: generic[1],
        line: Number(generic[2]),
        column: Number(generic[3]),
        severity: generic[4] as Problem['severity'],
        message: generic[5],
        source: matcher ?? 'output',
      });
      continue;
    }

    // Test failure lines (node --test TAP): not ok 3 - name
    const failedTest = /^not ok \d+ - (.+)$/.exec(line.trim());
    if (failedTest) {
      push({
        file: '',
        line: 0,
        column: 0,
        severity: 'error',
        message: `Test failed: ${failedTest[1]}`,
        source: 'test',
      });
    }
  }

  return problems;
}
