/** Test discovery and result parsing for the HI Test Explorer (S8 CD-10). */

export type TestStatus = 'passed' | 'failed' | 'skipped' | 'unknown';

export interface TestItem {
  id: string;
  name: string;
  suite: string;
  file: string;
  status: TestStatus;
  durationMs?: number;
  message?: string;
}

const TEST_FILE_PATTERN =
  /(?:^|[._-])(test|tests|spec|specs)\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|cs)$|(?:^|\/)(?:test|tests)\/.*\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|cs)$/i;

const IGNORED_DIRS = new Set([
  'node_modules',
  'target',
  'dist',
  'build',
  'bin',
  'obj',
  '.git',
  '.next',
  '.tmp',
  'coverage',
]);

/** True when a relative path looks like a test source file. */
export function isTestFile(relativePath: string): boolean {
  const normalised = relativePath.replace(/\\/g, '/');
  return TEST_FILE_PATTERN.test(normalised);
}

/** True when a directory should not be walked while discovering tests. */
export function shouldSkipDir(name: string): boolean {
  return IGNORED_DIRS.has(name.toLowerCase());
}

function normaliseStatus(value: string): TestStatus {
  const lower = value.toLowerCase();
  if (/(fail|not ok|error)/.test(lower)) return 'failed';
  if (/(skip|ignored|pending|todo)/.test(lower)) return 'skipped';
  if (/(pass|ok|success)/.test(lower)) return 'passed';
  return 'unknown';
}

function durationFrom(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = /([\d.]+)\s*ms/.exec(value);
  return match ? Math.round(Number(match[1])) : undefined;
}

function add(items: TestItem[], name: string, suite: string, file: string, status: string, extra?: Partial<TestItem>) {
  if (!name) return;
  items.push({
    id: `${file}:${suite}:${name}`,
    name: name.trim(),
    suite: suite.trim(),
    file,
    status: normaliseStatus(status),
    ...extra,
  });
}

function parseJestJson(output: string): TestItem[] {
  const start = output.indexOf('{');
  if (start < 0) return [];
  const json = output.slice(start);
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  if (!data || typeof data !== 'object') return [];
  const results = (data as { testResults?: unknown }).testResults;
  if (!Array.isArray(results)) return [];
  const items: TestItem[] = [];
  for (const suite of results) {
    if (!suite || typeof suite !== 'object') continue;
    const suiteRecord = suite as Record<string, unknown>;
    const file = typeof suiteRecord.name === 'string' ? suiteRecord.name : '';
    const assertions = Array.isArray(suiteRecord.assertionResults) ? suiteRecord.assertionResults : [];
    for (const assertion of assertions) {
      if (!assertion || typeof assertion !== 'object') continue;
      const record = assertion as Record<string, unknown>;
      add(
        items,
        typeof record.title === 'string' ? record.title : '',
        typeof record.ancestorTitles === 'string'
          ? record.ancestorTitles
          : Array.isArray(record.ancestorTitles)
            ? record.ancestorTitles.filter((title): title is string => typeof title === 'string').join(' › ')
            : '',
        file,
        typeof record.status === 'string' ? record.status : 'unknown',
        typeof record.duration === 'number' ? { durationMs: record.duration } : undefined,
      );
    }
  }
  return items;
}

function parseTrx(output: string): TestItem[] {
  const items: TestItem[] = [];
  const regex = /<UnitTestResult\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output))) {
    const attrs = match[1];
    const name = /\btestName="([^"]*)"/i.exec(attrs)?.[1] || '';
    const outcome = /\boutcome="([^"]*)"/i.exec(attrs)?.[1] || '';
    const duration = /duration="([^"]*)"/i.exec(attrs)?.[1];
    add(items, decodeXml(name), '', '', outcome, { durationMs: durationFrom(duration) });
  }
  return items;
}

function parseXunit(output: string): TestItem[] {
  const items: TestItem[] = [];
  const regex = /<test\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output))) {
    const attrs = match[1];
    const name = /\bname="([^"]*)"/i.exec(attrs)?.[1] || '';
    const result = /\bresult="([^"]*)"/i.exec(attrs)?.[1] || '';
    const time = /\btime="([^"]*)"/i.exec(attrs)?.[1];
    add(items, decodeXml(name), '', '', result, { durationMs: time ? Math.round(Number(time) * 1000) : undefined });
  }
  return items;
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Parse the supported test-runner output formats. The function is
 * deliberately tolerant: unknown lines are ignored rather than invented.
 */
export function parseTestOutput(output: string): TestItem[] {
  const jest = parseJestJson(output);
  if (jest.length > 0) return jest;

  const trx = parseTrx(output);
  if (trx.length > 0) return trx;

  const xunit = parseXunit(output);
  if (xunit.length > 0) return xunit;

  const items: TestItem[] = [];
  let suite = '';
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    const node =
      /^(ok|not ok)\s+(\d+)\s+-\s+(.+?)(?:\s+\(([\d.]+)ms\))?(?:\s+#\s+(SKIP|TODO).*)?$/i.exec(line);
    if (node) {
      const status = node[5] ? 'skipped' : node[1];
      add(items, node[3], suite, '', status, node[4] ? { durationMs: Math.round(Number(node[4])) } : undefined);
      continue;
    }

    const cargo = /^test\s+(.+?)\s+\.\.\.\s+(ok|FAILED|ignored)(?:\s+\(([^)]*)\))?$/.exec(line);
    if (cargo) {
      add(items, cargo[1], suite, '', cargo[2], { durationMs: durationFrom(cargo[3]) });
      continue;
    }

    const pytest = /^(.+?)::(.+?)\s+(PASSED|FAILED|SKIPPED|ERROR)(?:\s+\[.*\])?$/.exec(line);
    if (pytest) {
      add(items, pytest[2], '', pytest[1], pytest[3]);
      continue;
    }

    const suiteLine = /^(?:# Subtest:|PASS|FAIL)\s*(.+)$/.exec(line);
    if (suiteLine && !node) {
      // Node test files print the test name in TAP comments without a path.
      if (/^# Subtest: /.test(suiteLine[0])) suite = suiteLine[1].trim();
    }
  }
  return items;
}

export function summariseTests(items: TestItem[]) {
  return {
    total: items.length,
    passed: items.filter((item) => item.status === 'passed').length,
    failed: items.filter((item) => item.status === 'failed').length,
    skipped: items.filter((item) => item.status === 'skipped').length,
    unknown: items.filter((item) => item.status === 'unknown').length,
  };
}
