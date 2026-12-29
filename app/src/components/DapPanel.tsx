import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../lib/backend';
import {
  hexDump,
  parseDapConfig,
  pickDapAdapter,
  sourceBreakpoints,
  type DapAdapterConfig,
} from '../lib/dap-client';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: number;
}

interface Frame {
  id: number;
  name: string;
  source?: { path?: string };
  line: number;
}

interface Variable {
  name: string;
  value: string;
  type?: string;
  memoryReference?: string;
  scope: string;
}

interface Breakpoint {
  file: string;
  line: number;
  condition: string;
}

const MAX_MESSAGE = 4_000_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function splitArgs(value: string): string[] {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value))) args.push(match[1] ?? match[2] ?? match[3]);
  return args;
}

/** Debugger (S8 CD-8): a managed local DAP session with real stack, scope and memory reads. */
export function DapPanel({
  cwd,
  filePath,
  cursor,
  onOpenProblem,
}: {
  cwd: string;
  filePath: string | null;
  cursor: { line: number; character: number };
  onOpenProblem: (file: string, line: number) => void;
}) {
  const [adapters, setAdapters] = useState<DapAdapterConfig[]>([]);
  const [selected, setSelected] = useState('');
  const [program, setProgram] = useState('');
  const [programArgs, setProgramArgs] = useState('');
  const [condition, setCondition] = useState('');
  const [breakpoints, setBreakpoints] = useState<Breakpoint[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'stopped'>('idle');
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [threadId, setThreadId] = useState<number | null>(null);
  const [variables, setVariables] = useState<Variable[]>([]);
  const [watchExpressions, setWatchExpressions] = useState('');
  const [watchValues, setWatchValues] = useState<{ expression: string; value: string }[]>([]);
  const [memory, setMemory] = useState<{ variable: string; dump: string } | null>(null);
  const [output, setOutput] = useState('');
  const sessionRef = useRef<string | null>(null);
  const pendingRef = useRef(new Map<number, PendingRequest>());
  const nextSeqRef = useRef(1);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cwd || !backend.isDesktop) {
        if (!cancelled) setAdapters([]);
        return;
      }
      try {
        const json = await backend.readAbsText(`${cwd}/.hi/dap.json`);
        if (!cancelled) setAdapters(parseDapConfig(json));
      } catch {
        if (!cancelled) setAdapters([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cwd]);

  const activeAdapter = useMemo(
    () =>
      adapters.find(
        (adapter) =>
          `${adapter.language}:${adapter.type}:${adapter.command}` === selected,
      ) ||
      (filePath ? pickDapAdapter(adapters, filePath) : null),
    [adapters, filePath, selected],
  );

  useEffect(() => {
    if (activeAdapter?.program) setProgram(activeAdapter.program);
  }, [activeAdapter]);

  const rejectPending = useCallback((message: string) => {
    for (const pending of pendingRef.current.values()) {
      window.clearTimeout(pending.timer);
      pending.reject(new Error(message));
    }
    pendingRef.current.clear();
  }, []);

  const post = useCallback(async (payload: unknown) => {
    const id = sessionRef.current;
    if (!id) throw new Error('Start a debug session first.');
    const message = JSON.stringify(payload);
    if (message.length > MAX_MESSAGE) throw new Error('The debug adapter message is too large.');
    await backend.dapWrite(id, message);
  }, []);

  const request = useCallback(
    (command: string, args?: unknown) =>
      new Promise<unknown>((resolve, reject) => {
        const seq = nextSeqRef.current;
        nextSeqRef.current += 1;
        const timer = window.setTimeout(() => {
          pendingRef.current.delete(seq);
          reject(new Error(`Debug adapter did not answer ${command} in time.`));
        }, 20_000);
        pendingRef.current.set(seq, { resolve, reject, timer });
        void post({ seq, type: 'request', command, arguments: args }).catch((err) => {
          const pending = pendingRef.current.get(seq);
          if (!pending) return;
          window.clearTimeout(pending.timer);
          pendingRef.current.delete(seq);
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      }),
    [post],
  );

  const inspectFrame = useCallback(
    async (frameId: number) => {
      const scopesBody = asRecord(await request('scopes', { frameId }));
      const scopes = Array.isArray(scopesBody?.scopes) ? scopesBody.scopes : [];
      const all: Variable[] = [];
      for (const rawScope of scopes) {
        const scope = asRecord(rawScope);
        const reference = typeof scope?.variablesReference === 'number' ? scope.variablesReference : 0;
        if (!reference) continue;
        const body = asRecord(await request('variables', { variablesReference: reference }));
        const entries = Array.isArray(body?.variables) ? body.variables : [];
        for (const raw of entries) {
          const entry = asRecord(raw);
          if (!entry || typeof entry.name !== 'string') continue;
          all.push({
            name: entry.name,
            value: typeof entry.value === 'string' ? entry.value : String(entry.value ?? ''),
            type: typeof entry.type === 'string' ? entry.type : undefined,
            memoryReference:
              typeof entry.memoryReference === 'string' ? entry.memoryReference : undefined,
            scope: typeof scope?.name === 'string' ? scope.name : 'scope',
          });
        }
      }
      setVariables(all);
      const expressions = watchExpressions
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const values: { expression: string; value: string }[] = [];
      for (const expression of expressions) {
        try {
          const body = asRecord(
            await request('evaluate', { expression, frameId, context: 'watch' }),
          );
          values.push({
            expression,
            value: typeof body?.result === 'string' ? body.result : '(no result)',
          });
        } catch (err) {
          values.push({
            expression,
            value: err instanceof Error ? err.message : String(err),
          });
        }
      }
      setWatchValues(values);
    },
    [request, watchExpressions],
  );

  const refreshStopped = useCallback(async () => {
    const threadsBody = asRecord(await request('threads'));
    const threads = Array.isArray(threadsBody?.threads) ? threadsBody.threads : [];
    const first = asRecord(threads[0]);
    const uid = typeof first?.id === 'number' ? first.id : null;
    if (!uid) {
      setFrames([]);
      setVariables([]);
      return;
    }
    setThreadId(uid);
    const stackBody = asRecord(
      await request('stackTrace', { threadId: uid, startFrame: 0, levels: 40 }),
    );
    const stack = Array.isArray(stackBody?.stackFrames) ? stackBody.stackFrames : [];
    const parsed: Frame[] = stack
      .map((raw) => asRecord(raw))
      .filter((raw): raw is Record<string, unknown> => !!raw && typeof raw.id === 'number')
      .map((raw) => {
        const source = asRecord(raw.source);
        return {
          id: raw.id as number,
          name: typeof raw.name === 'string' ? raw.name : '(frame)',
          source: source && typeof source.path === 'string' ? { path: source.path } : undefined,
          line: typeof raw.line === 'number' ? raw.line : 1,
        };
      });
    setFrames(parsed);
    if (parsed[0]) await inspectFrame(parsed[0].id);
  }, [request, inspectFrame]);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    const tick = async () => {
      try {
        const response = await backend.dapRead(sessionId);
        if (!active) return;
        if (response.stderr.trim()) setError(response.stderr.trim());
        for (const raw of response.messages) {
          const message = asRecord(raw);
          if (!message) continue;
          if (message.type === 'response') {
            const seq = typeof message.request_seq === 'number' ? message.request_seq : -1;
            const pending = pendingRef.current.get(seq);
            if (!pending) continue;
            window.clearTimeout(pending.timer);
            pendingRef.current.delete(seq);
            if (message.success === false) {
              pending.reject(new Error(String(message.message || 'Debug adapter request failed')));
            } else {
              pending.resolve(message.body);
            }
          } else if (message.type === 'event') {
            const event = typeof message.event === 'string' ? message.event : '';
            const body = asRecord(message.body);
            if (event === 'stopped') {
              setPaused(true);
              setMemory(null);
              void refreshStopped().catch((err) =>
                setError(err instanceof Error ? err.message : String(err)),
              );
            } else if (event === 'continued' || event === 'resumed') {
              setPaused(false);
              setFrames([]);
              setVariables([]);
            } else if (event === 'output') {
              const text = typeof body?.output === 'string' ? body.output : '';
              if (text) setOutput((current) => (current + text).slice(-20_000));
            } else if (event === 'terminated' || event === 'exited') {
              setPaused(false);
              setStatus('stopped');
              rejectPending('The debug adapter ended the session.');
            }
          }
        }
        if (!response.running && active) {
          setStatus('stopped');
          rejectPending('The debug adapter process exited.');
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void tick();
    const interval = window.setInterval(() => void tick(), 200);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [sessionId, refreshStopped, rejectPending]);

  const breakpointsForFile = filePath
    ? breakpoints.filter((breakpoint) => breakpoint.file === filePath)
    : [];

  const syncBreakpoints = async (next: Breakpoint[]) => {
    if (!sessionRef.current || !filePath) return;
    await request('setBreakpoints', {
      source: { path: filePath },
      breakpoints: sourceBreakpoints(
        next.filter((breakpoint) => breakpoint.file === filePath),
      ),
      sourceModified: false,
    });
  };

  const addBreakpoint = async () => {
    if (!filePath) {
      setError('Open a source file before setting a breakpoint.');
      return;
    }
    const line = cursor.line + 1;
    const next = breakpoints.some((breakpoint) => breakpoint.file === filePath && breakpoint.line === line)
      ? breakpoints.map((breakpoint) =>
          breakpoint.file === filePath && breakpoint.line === line
            ? { ...breakpoint, condition }
            : breakpoint,
        )
      : [...breakpoints, { file: filePath, line, condition }];
    setBreakpoints(next);
    setError(null);
    try {
      await syncBreakpoints(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const removeBreakpoint = async (line: number) => {
    if (!filePath) return;
    const next = breakpoints.filter(
      (breakpoint) => !(breakpoint.file === filePath && breakpoint.line === line),
    );
    setBreakpoints(next);
    try {
      await syncBreakpoints(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const start = async () => {
    if (!backend.isDesktop) {
      setError('Debug adapters run as managed local processes in the HI desktop app.');
      return;
    }
    if (!activeAdapter) {
      setError('No debug adapter matches this file. Add one to .hi/dap.json.');
      return;
    }
    if (!program.trim()) {
      setError('Enter the executable or program the debug adapter should launch.');
      return;
    }
    setStatus('starting');
    setError(null);
    setOutput('');
    setFrames([]);
    setVariables([]);
    setWatchValues([]);
    setMemory(null);
    try {
      const info = await backend.dapOpen(cwd, activeAdapter.command, activeAdapter.args);
      sessionRef.current = info.id;
      setSessionId(info.id);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const init = asRecord(
        await request('initialize', {
          clientID: 'hi',
          clientName: 'HI',
          adapterID: activeAdapter.type,
          locale: 'en-US',
          linesStartAt1: true,
          columnsStartAt1: true,
          pathFormat: 'path',
          supportsMemoryReferences: true,
        }),
      );
      const supportsMemory = asRecord(init?.capabilities)?.supportsReadMemoryRequest === true;
      if (!supportsMemory) setMemory(null);
      if (filePath) {
        await request('setBreakpoints', {
          source: { path: filePath },
          breakpoints: sourceBreakpoints(breakpointsForFile),
          sourceModified: false,
        });
      }
      await request('launch', {
        program: program.trim(),
        args: splitArgs(programArgs),
        cwd,
        stopOnEntry: true,
      });
      try {
        await request('configurationDone');
      } catch {
        // Some adapters finish configuration as part of launch.
      }
      setStatus('running');
    } catch (err) {
      setStatus('stopped');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const resume = async (command: 'continue' | 'next' | 'stepIn' | 'stepOut') => {
    if (threadId === null) return;
    setError(null);
    try {
      await request(command, { threadId });
      setPaused(false);
      setFrames([]);
      setVariables([]);
      setMemory(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const readMemory = async (variable: Variable) => {
    if (!variable.memoryReference) return;
    try {
      const body = asRecord(
        await request('readMemory', {
          memoryReference: variable.memoryReference,
          count: 128,
        }),
      );
      const data = typeof body?.data === 'string' ? body.data : '';
      setMemory({
        variable: variable.name,
        dump: hexDump(data, (body?.address as number | string) || '0'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const stop = async () => {
    if (sessionId) {
      try {
        await backend.dapClose(sessionId);
      } catch {
        // The process may already be gone.
      }
    }
    sessionRef.current = null;
    setSessionId(null);
    setStatus('stopped');
    setPaused(false);
    setFrames([]);
    setVariables([]);
    setMemory(null);
    rejectPending('Debug session stopped.');
  };

  useEffect(
    () => () => {
      const id = sessionRef.current;
      pendingRef.current.forEach((pending) => window.clearTimeout(pending.timer));
      if (id) void backend.dapClose(id).catch(() => undefined);
    },
    [],
  );

  return (
    <div className="debug-panel">
      <div className="task-head">
        <div>
          <strong>Debug adapter</strong>
          <span className="muted small-text">
            {' '}
            · {status}
            {paused ? ' · paused' : ''}
          </span>
        </div>
        {status === 'running' ? (
          <button className="btn ghost small" onClick={() => void stop()}>
            Stop debug session
          </button>
        ) : (
          <button
            className="btn ghost small"
            onClick={() => void start()}
            disabled={status === 'starting' || !activeAdapter}
          >
            {status === 'starting' ? 'Starting…' : 'Start debugging'}
          </button>
        )}
      </div>

      {!backend.isDesktop && (
        <p className="pane-message">Debug adapters run as managed local processes in the HI desktop app.</p>
      )}
      {adapters.length > 0 ? (
        <select
          value={
            selected ||
            (activeAdapter
              ? `${activeAdapter.language}:${activeAdapter.type}:${activeAdapter.command}`
              : '')
          }
          onChange={(event) => setSelected(event.target.value)}
          aria-label="Debug adapter configuration"
        >
          {adapters.map((adapter) => (
            <option
              key={`${adapter.language}:${adapter.type}:${adapter.command}`}
              value={`${adapter.language}:${adapter.type}:${adapter.command}`}
            >
              {adapter.language} · {adapter.type} · {adapter.command}
            </option>
          ))}
        </select>
      ) : (
        <p className="pane-message">
          No debug adapter is configured. Add <code>.hi/dap.json</code> with a local adapter command,
          its type, language and file extensions. HI does not bundle adapters.
        </p>
      )}

      <div className="debug-launch">
        <input
          value={program}
          onChange={(event) => setProgram(event.target.value)}
          placeholder="Program or executable to launch"
          aria-label="Program or executable"
          spellCheck={false}
        />
        <input
          value={programArgs}
          onChange={(event) => setProgramArgs(event.target.value)}
          placeholder="Program arguments (optional)"
          aria-label="Program arguments"
          spellCheck={false}
        />
      </div>

      {error && (
        <div className="error-card small" role="alert">
          {error}
        </div>
      )}

      {filePath && (
        <section className="debug-breakpoints">
          <div className="task-head">
            <div className="eyebrow">Breakpoints in {filePath.split(/[\\/]/).pop()}</div>
            <span className="muted small-text">cursor line {cursor.line + 1}</span>
          </div>
          <div className="debug-launch">
            <input
              value={condition}
              onChange={(event) => setCondition(event.target.value)}
              placeholder="Condition (optional), e.g. count > 3"
              aria-label="Breakpoint condition"
              spellCheck={false}
            />
            <button className="btn ghost small" onClick={() => void addBreakpoint()}>
              Set breakpoint
            </button>
          </div>
          {breakpointsForFile.length === 0 && (
            <p className="muted small-text">No breakpoints in this file.</p>
          )}
          {breakpointsForFile.map((breakpoint) => (
            <div className="breakpoint-row" key={breakpoint.line}>
              <button className="test-file-row" onClick={() => onOpenProblem(filePath, breakpoint.line)}>
                {filePath}:{breakpoint.line}
              </button>
              {breakpoint.condition && <code>{breakpoint.condition}</code>}
              <button
                className="btn ghost small"
                onClick={() => void removeBreakpoint(breakpoint.line)}
              >
                Remove
              </button>
            </div>
          ))}
        </section>
      )}

      {paused && (
        <div className="toolbar-group">
          <button className="btn primary small" onClick={() => void resume('continue')}>
            Continue
          </button>
          <button className="btn ghost small" onClick={() => void resume('next')}>
            Step over
          </button>
          <button className="btn ghost small" onClick={() => void resume('stepIn')}>
            Step into
          </button>
          <button className="btn ghost small" onClick={() => void resume('stepOut')}>
            Step out
          </button>
        </div>
      )}

      {frames.length > 0 && (
        <section className="language-result">
          <div className="eyebrow">Call stack</div>
          {frames.map((frame) => (
            <button
              key={frame.id}
              className="test-file-row"
              onClick={() => {
                if (frame.source?.path) onOpenProblem(frame.source.path, frame.line);
                void inspectFrame(frame.id).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
            >
              {frame.name} · {frame.source?.path || 'unknown source'}:{frame.line}
            </button>
          ))}
        </section>
      )}

      {variables.length > 0 && (
        <section className="language-result">
          <div className="eyebrow">Variables</div>
          {variables.map((variable) => (
            <div className="variable-row" key={`${variable.scope}-${variable.name}`}>
              <span className="muted">{variable.scope}</span>
              <code>{variable.name}</code>
              <span>{variable.value}</span>
              {variable.memoryReference && (
                <button className="btn ghost small" onClick={() => void readMemory(variable)}>
                  Read memory
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {memory && (
        <section className="language-result">
          <div className="eyebrow">Memory · {memory.variable}</div>
          <pre>{memory.dump || 'The adapter returned no readable memory.'}</pre>
        </section>
      )}

      <section className="debug-watch">
        <div className="eyebrow">Watch expressions</div>
        <textarea
          value={watchExpressions}
          onChange={(event) => setWatchExpressions(event.target.value)}
          placeholder="One expression per line"
          rows={3}
          spellCheck={false}
        />
        {watchValues.map((watch) => (
          <div key={watch.expression} className="completion-row">
            <code>{watch.expression}</code>
            <span>{watch.value}</span>
          </div>
        ))}
      </section>

      {output && (
        <section className="language-result">
          <div className="eyebrow">Debug output</div>
          <pre>{output}</pre>
        </section>
      )}
    </div>
  );
}
