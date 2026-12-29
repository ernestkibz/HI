import { useCallback, useEffect, useMemo, useState } from 'react';
import { backend } from '../lib/backend';
import { engineAdapter } from '../lib/platform';
import { newTerminalOperationId } from '../lib/terminal';
import { detectTasks, parseTasks, taskCommand, type TaskDefinition } from '../lib/tasks';
import {
  isTestFile,
  parseTestOutput,
  shouldSkipDir,
  summariseTests,
  type TestItem,
} from '../lib/test-explorer';
import type { AbsEntry } from '../lib/types';

const MAX_FILES = 3000;

async function discoverTestFiles(cwd: string): Promise<string[]> {
  const found: string[] = [];
  const queue: { path: string; relative: string; depth: number }[] = [{ path: cwd, relative: '', depth: 0 }];
  let visited = 0;
  while (queue.length > 0 && visited < MAX_FILES) {
    const current = queue.shift();
    if (!current) break;
    if (current.depth > 7) continue;
    let entries: AbsEntry[];
    try {
      entries = await backend.listAbsDir(current.path);
    } catch {
      continue;
    }
    for (const entry of entries) {
      visited += 1;
      if (visited > MAX_FILES) break;
      const relative = current.relative ? `${current.relative}/${entry.name}` : entry.name;
      if (entry.isDir) {
        if (!shouldSkipDir(entry.name)) {
          queue.push({ path: entry.path, relative, depth: current.depth + 1 });
        }
      } else if (isTestFile(relative)) {
        found.push(relative);
      }
    }
  }
  return found.sort();
}

/** Test Explorer (S8 CD-10): discovery, test-task execution and result parsing. */
export function TestPanel({
  cwd,
  onOpenProblem,
}: {
  cwd: string;
  onOpenProblem: (file: string, line: number) => void;
}) {
  const [files, setFiles] = useState<string[]>([]);
  const [tasks, setTasks] = useState<TaskDefinition[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [items, setItems] = useState<TestItem[]>([]);
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!cwd || !backend.isDesktop) {
      setFiles([]);
      setTasks([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setFiles(await discoverTestFiles(cwd));
      const entries = await backend.listAbsDir(cwd);
      let parsed: TaskDefinition[] | null = null;
      try {
        parsed = parseTasks(await backend.readAbsText(`${cwd}/.hi/tasks.json`));
      } catch {
        // No task file is normal.
      }
      const available = parsed && parsed.length > 0 ? parsed : detectTasks(entries.map((entry) => entry.name));
      setTasks(available.filter((task) => task.group === 'test'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [cwd]);

  useEffect(() => {
    void load();
  }, [load]);

  const execute = async (task: TaskDefinition) => {
    const opId = newTerminalOperationId();
    setRunning(task.label);
    setOperationId(opId);
    setError(null);
    setItems([]);
    setOutput('Starting test run…\n');
    try {
      const result = await engineAdapter.runCommand(cwd, taskCommand(task), {
        operationId: opId,
        timeoutMs: 10 * 60 * 1000,
      });
      const text = [result.stdout, result.stderr].filter(Boolean).join('\n');
      setOutput(text || '(no output)');
      setItems(parseTestOutput(text));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      setOutput((current) => `${current}\n${message}`);
    } finally {
      setRunning(null);
      setOperationId(null);
    }
  };

  const stop = async () => {
    if (!operationId) return;
    try {
      await engineAdapter.cancel(operationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const summary = useMemo(() => summariseTests(items), [items]);
  const grouped = useMemo(() => {
    const map = new Map<string, TestItem[]>();
    for (const item of items) {
      const key = item.file || item.suite || 'Test run';
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [items]);

  return (
    <div className="test-panel">
      <div className="task-head">
        <div>
          <strong>Tests</strong>
          <span className="muted small-text"> · {files.length} test files discovered</span>
        </div>
        <button className="btn ghost small" onClick={() => void load()} disabled={loading || !!running}>
          {loading ? 'Discovering…' : 'Refresh'}
        </button>
      </div>

      {!cwd && <p className="pane-message">Open a project folder to discover tests.</p>}
      {cwd && !backend.isDesktop && <p className="pane-message">Test runs use the HI desktop app.</p>}
      {error && (
        <div className="error-card small" role="alert">
          {error}
        </div>
      )}

      <section className="test-run-controls" aria-label="Run tests">
        <div className="eyebrow">Test tasks</div>
        {tasks.length === 0 && cwd && backend.isDesktop && !loading && (
          <p className="muted small-text">
            No test task was detected. Add a test-group task to <code>.hi/tasks.json</code>.
          </p>
        )}
        {tasks.map((task) => (
          <div className="task-row" key={`${task.label}-${task.command}`}>
            <div>
              <strong>{task.label}</strong>
              <div className="muted small-text">{taskCommand(task)}</div>
            </div>
            <button
              className="btn ghost small"
              onClick={() => void execute(task)}
              disabled={!!running || !backend.isDesktop}
            >
              {running === task.label ? 'Running…' : 'Run tests'}
            </button>
          </div>
        ))}
        {running && (
          <button className="btn ghost small" onClick={() => void stop()}>
            Stop test run
          </button>
        )}
      </section>

      {files.length > 0 && (
        <section className="test-files" aria-label="Discovered test files">
          <div className="eyebrow">Test files</div>
          {files.map((file) => (
            <button
              key={file}
              className="test-file-row"
              onClick={() => onOpenProblem(file, 1)}
              title={`Open ${file}`}
            >
              {file}
            </button>
          ))}
        </section>
      )}

      {items.length > 0 && (
        <section className="test-results" aria-label="Test results">
          <div className="test-summary">
            {summary.passed} passed · {summary.failed} failed · {summary.skipped} skipped
            {summary.unknown > 0 ? ` · ${summary.unknown} unknown` : ''}
          </div>
          {grouped.map(([file, group]) => (
            <div className="test-group" key={file}>
              <div className="test-group-head">
                <strong>{file}</strong>
                <span className="muted small-text">{group.length}</span>
              </div>
              {group.map((item) => (
                <button
                  key={item.id}
                  className={`test-item is-${item.status}`}
                  onClick={() => item.file && onOpenProblem(item.file, 1)}
                  disabled={!item.file}
                >
                  <span className="test-status" aria-label={item.status}>
                    {item.status === 'passed' ? '✓' : item.status === 'failed' ? '✕' : item.status === 'skipped' ? '–' : '?'}
                  </span>
                  <span>{item.name}</span>
                  {item.durationMs !== undefined && (
                    <span className="muted small-text">{item.durationMs} ms</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </section>
      )}

      {output && (
        <section className="test-output-section">
          <div className="eyebrow">Output</div>
          <pre className="task-output">{output}</pre>
        </section>
      )}
    </div>
  );
}
