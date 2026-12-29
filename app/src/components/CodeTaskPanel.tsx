import { useCallback, useEffect, useMemo, useState } from 'react';
import { backend } from '../lib/backend';
import { useApp } from '../lib/context';
import { engineAdapter } from '../lib/platform';
import { newTerminalOperationId } from '../lib/terminal';
import {
  detectTasks,
  parseProblems,
  parseTasks,
  taskCommand,
  type Problem,
  type TaskDefinition,
} from '../lib/tasks';

interface TaskRun {
  label: string;
  command: string;
  output: string;
  problems: Problem[];
  exitCode: number | null;
  durationMs: number | null;
  error: string | null;
}

/** Task runner and Problems surface (S8 CD-9). */
export function CodeTaskPanel({
  cwd,
  onOpenProblem,
}: {
  cwd: string;
  onOpenProblem: (file: string, line: number) => void;
}) {
  const { notify } = useApp();
  const [configured, setConfigured] = useState<TaskDefinition[] | null>(null);
  const [detected, setDetected] = useState<TaskDefinition[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [run, setRun] = useState<TaskRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!cwd || !backend.isDesktop) {
      setConfigured(null);
      setDetected([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const entries = await backend.listAbsDir(cwd);
      const names = entries.map((entry) => entry.name);
      let parsed: TaskDefinition[] | null = null;
      try {
        const json = await backend.readAbsText(`${cwd}/.hi/tasks.json`);
        parsed = parseTasks(json);
      } catch {
        // No task file is the normal case; detection below fills the list.
      }
      setConfigured(parsed && parsed.length > 0 ? parsed : null);
      setDetected(detectTasks(names));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [cwd]);

  useEffect(() => {
    void load();
  }, [load]);

  const tasks = useMemo(
    () => (configured && configured.length > 0 ? configured : detected),
    [configured, detected],
  );
  const source =
    configured && configured.length > 0 ? 'Configured in .hi/tasks.json' : 'Detected in this folder';

  const execute = async (task: TaskDefinition) => {
    if (!cwd) {
      setError('Open a project folder before running a task.');
      return;
    }
    const command = taskCommand(task);
    const opId = newTerminalOperationId();
    setRunning(task.label);
    setOperationId(opId);
    setError(null);
    setRun({
      label: task.label,
      command,
      output: 'Starting task…\n',
      problems: [],
      exitCode: null,
      durationMs: null,
      error: null,
    });
    try {
      const result = await engineAdapter.runCommand(
        task.cwd ? `${cwd}/${task.cwd}` : cwd,
        command,
        { operationId: opId, timeoutMs: 5 * 60 * 1000 },
      );
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
      setRun({
        label: task.label,
        command,
        output: output || '(no output)',
        problems: parseProblems(output, task.problemMatcher),
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        error: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setRun((current) =>
        current
          ? {
              ...current,
              output: `${current.output}\n${message}`,
              error: message,
            }
          : current,
      );
      notify('error', 'Task failed', message);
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

  return (
    <div className="task-panel">
      <div className="task-head">
        <div>
          <strong>Tasks</strong>
          <span className="muted small-text"> · {source}</span>
        </div>
        <button className="btn ghost small" onClick={() => void load()} disabled={loading || !!running}>
          {loading ? 'Detecting…' : 'Refresh'}
        </button>
      </div>

      {!cwd && (
        <p className="pane-message">Open a project folder to detect build and test tasks.</p>
      )}
      {cwd && !backend.isDesktop && (
        <p className="pane-message">Task execution runs in the HI desktop app.</p>
      )}
      {error && (
        <div className="error-card small" role="alert">
          {error}
        </div>
      )}
      {cwd && backend.isDesktop && !loading && tasks.length === 0 && (
        <p className="pane-message">
          No tasks were found. Add a <code>.hi/tasks.json</code> file with a label and command.
        </p>
      )}

      {tasks.length > 0 && (
        <div className="task-list">
          {tasks.map((task) => (
            <div className="task-row" key={`${task.label}-${task.command}`}>
              <div>
                <strong>{task.label}</strong>
                <div className="muted small-text">
                  {task.type} · {task.group} · {taskCommand(task)}
                </div>
              </div>
              <button
                className="btn ghost small"
                onClick={() => void execute(task)}
                disabled={!!running || !backend.isDesktop}
              >
                {running === task.label ? 'Running…' : 'Run'}
              </button>
            </div>
          ))}
        </div>
      )}

      {run && (
        <section className="task-run" aria-label="Task output">
          <div className="task-run-head">
            <strong>{run.label}</strong>
            <div className="toolbar-group">
              {run.exitCode === null && run.error === null && (
                <span className="muted small-text">running</span>
              )}
              {run.exitCode !== null && (
                <span className={`chip ${run.exitCode === 0 ? 'status-ok' : 'status-error'}`}>
                  exit {run.exitCode}
                </span>
              )}
              {run.durationMs !== null && (
                <span className="muted small-text">{run.durationMs} ms</span>
              )}
              {running && (
                <button className="btn ghost small" onClick={() => void stop()}>
                  Stop
                </button>
              )}
            </div>
          </div>
          <div className="task-command">
            <code>{run.command}</code>
          </div>
          {run.problems.length > 0 && (
            <div className="task-problems" aria-label="Problems">
              <div className="eyebrow">{run.problems.length} problems</div>
              {run.problems.map((problem, index) => (
                <button
                  key={`${problem.file}-${problem.line}-${index}`}
                  className={`problem-row is-${problem.severity}`}
                  onClick={() => onOpenProblem(problem.file, problem.line)}
                  disabled={!problem.file}
                >
                  <span className="problem-severity">{problem.severity}</span>
                  <span className="problem-message">{problem.message}</span>
                  <span className="problem-location">
                    {problem.file || problem.source}
                    {problem.line > 0 ? `:${problem.line}` : ''}
                    {problem.column > 0 ? `:${problem.column}` : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
          <pre className="task-output">{run.output}</pre>
        </section>
      )}
    </div>
  );
}
