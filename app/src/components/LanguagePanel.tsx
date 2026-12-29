import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../lib/backend';
import { useApp } from '../lib/context';
import {
  applyTextEdits,
  completionLabels,
  hoverText,
  locationList,
  lspFileUri,
  parseLspConfig,
  pickServerForFile,
  workspaceEditChanges,
  type LspLocation,
  type LspPosition,
  type LspServerConfig,
} from '../lib/lsp-client';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: number;
}

interface DiagnosticsMap {
  [uri: string]: { severity?: number; message: string; range: { start: LspPosition } }[];
}

const MAX_MESSAGE = 4_000_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/** Language services (S8 CD-3): connects a configured local LSP server. */
export function LanguagePanel({
  cwd,
  filePath,
  content,
  languageId,
  cursor,
  onOpenProblem,
}: {
  cwd: string;
  filePath: string | null;
  content: string;
  languageId: string;
  cursor: LspPosition;
  onOpenProblem: (file: string, line: number) => void;
}) {
  const { notify } = useApp();
  const [configs, setConfigs] = useState<LspServerConfig[]>([]);
  const [selected, setSelected] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'stopped'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<Record<string, unknown>>({});
  const [completions, setCompletions] = useState<{ label: string; detail: string }[]>([]);
  const [hover, setHover] = useState('');
  const [references, setReferences] = useState<LspLocation[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsMap>({});
  const [renameTo, setRenameTo] = useState('');
  const [renameResult, setRenameResult] = useState('');
  const sessionRef = useRef<string | null>(null);
  const pendingRef = useRef(new Map<number, PendingRequest>());
  const nextIdRef = useRef(1);
  const openedRef = useRef<string | null>(null);
  const versionRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cwd || !backend.isDesktop) {
        if (!cancelled) setConfigs([]);
        return;
      }
      try {
        const json = await backend.readAbsText(`${cwd}/.hi/lsp.json`);
        if (!cancelled) setConfigs(parseLspConfig(json));
      } catch {
        if (!cancelled) setConfigs([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cwd]);

  const activeConfig = useMemo(
    () =>
      configs.find(
        (config) =>
          `${config.language}:${config.command}:${config.args.join(' ')}` === selected,
      ) ||
      (filePath ? pickServerForFile(configs, filePath) : null),
    [configs, filePath, selected],
  );

  const rejectPending = useCallback((message: string) => {
    for (const pending of pendingRef.current.values()) {
      window.clearTimeout(pending.timer);
      pending.reject(new Error(message));
    }
    pendingRef.current.clear();
  }, []);

  const post = useCallback(async (payload: unknown) => {
    const id = sessionRef.current;
    if (!id) throw new Error('Start a language server first.');
    const message = JSON.stringify(payload);
    if (message.length > MAX_MESSAGE) throw new Error('The language server message is too large.');
    await backend.lspWrite(id, message);
  }, []);

  const request = useCallback(
    (method: string, params: unknown) =>
      new Promise<unknown>((resolve, reject) => {
        const id = nextIdRef.current;
        nextIdRef.current += 1;
        const timer = window.setTimeout(() => {
          pendingRef.current.delete(id);
          reject(new Error(`Language server did not answer ${method} in time.`));
        }, 20_000);
        pendingRef.current.set(id, { resolve, reject, timer });
        void post({ jsonrpc: '2.0', id, method, params }).catch((err) => {
          const pending = pendingRef.current.get(id);
          if (!pending) return;
          window.clearTimeout(pending.timer);
          pendingRef.current.delete(id);
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      }),
    [post],
  );

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    const tick = async () => {
      try {
        const response = await backend.lspRead(sessionId);
        if (!active) return;
        if (response.stderr.trim()) setError(response.stderr.trim());
        for (const raw of response.messages) {
          const message = asRecord(raw);
          if (!message) continue;
          if (message.id !== undefined && message.method === undefined) {
            const id = typeof message.id === 'number' ? message.id : Number(message.id);
            const pending = pendingRef.current.get(id);
            if (!pending) continue;
            window.clearTimeout(pending.timer);
            pendingRef.current.delete(id);
            if (message.error) {
              const errorRecord = asRecord(message.error);
              pending.reject(new Error(String(errorRecord?.message || 'Language server error')));
            } else {
              pending.resolve(message.result);
            }
          } else if (message.method === 'textDocument/publishDiagnostics') {
            const params = asRecord(message.params);
            const uri = typeof params?.uri === 'string' ? params.uri : '';
            if (!uri) continue;
            const entries = Array.isArray(params?.diagnostics) ? params.diagnostics : [];
            const parsed = entries
              .map((entry) => asRecord(entry))
              .filter((entry): entry is Record<string, unknown> => !!entry)
              .map((entry) => ({
                severity: typeof entry.severity === 'number' ? entry.severity : undefined,
                message: typeof entry.message === 'string' ? entry.message : '',
                range: entry.range as { start: LspPosition },
              }))
              .filter((entry) => entry.message && entry.range?.start);
            setDiagnostics((current) => ({ ...current, [uri]: parsed }));
          }
        }
        if (!response.running && active) {
          setStatus('stopped');
          rejectPending('The language server exited.');
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
      }
    };
    void tick();
    const interval = window.setInterval(() => void tick(), 250);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [sessionId, rejectPending]);

  const start = async () => {
    if (!cwd || !filePath) {
      setError('Open a source file before starting a language server.');
      return;
    }
    if (!activeConfig) {
      setError('No language server matches this file. Add one to .hi/lsp.json.');
      return;
    }
    setStatus('starting');
    setError(null);
    try {
      const info = await backend.lspOpen(cwd, activeConfig.command, activeConfig.args);
      sessionRef.current = info.id;
      setSessionId(info.id);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const result = await request('initialize', {
        processId: null,
        rootUri: lspFileUri(cwd),
        capabilities: {
          textDocument: {
            synchronization: { dynamicRegistration: false },
            completion: { completionItem: { snippetSupport: true } },
            hover: { contentFormat: ['markdown', 'plaintext'] },
            definition: { linkSupport: true },
            references: {},
            rename: { prepareSupport: false },
            publishDiagnostics: {},
          },
          workspace: { workspaceFolders: true },
        },
        workspaceFolders: [{ uri: lspFileUri(cwd), name: 'project' }],
      });
      const resultRecord = asRecord(result);
      setCapabilities(asRecord(resultRecord?.capabilities) || {});
      await post({ jsonrpc: '2.0', method: 'initialized', params: {} });
      setStatus('running');
    } catch (err) {
      setStatus('stopped');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // Keep the language server's copy of the open file in sync with the editor.
  useEffect(() => {
    if (status !== 'running' || !filePath) return;
    const uri = lspFileUri(filePath);
    const change = async () => {
      if (openedRef.current !== uri) {
        await post({
          jsonrpc: '2.0',
          method: 'textDocument/didOpen',
          params: { textDocument: { uri, languageId, version: 1, text: content } },
        });
        openedRef.current = uri;
        versionRef.current = 1;
      } else {
        versionRef.current += 1;
        await post({
          jsonrpc: '2.0',
          method: 'textDocument/didChange',
          params: {
            textDocument: { uri, version: versionRef.current },
            contentChanges: [{ text: content }],
          },
        });
      }
      await post({
        jsonrpc: '2.0',
        method: 'textDocument/didSave',
        params: { textDocument: { uri } },
      });
    };
    const timer = window.setTimeout(() => {
      void change().catch((err) => setError(err instanceof Error ? err.message : String(err)));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [status, filePath, languageId, content, post]);

  const stop = async () => {
    if (sessionId) {
      try {
        await backend.lspClose(sessionId);
      } catch {
        // The process may already be gone.
      }
    }
    sessionRef.current = null;
    setSessionId(null);
    setStatus('stopped');
    setCapabilities({});
    setCompletions([]);
    setHover('');
    setReferences([]);
    setDiagnostics({});
    openedRef.current = null;
    rejectPending('Language server stopped.');
  };

  useEffect(
    () => () => {
      const id = sessionRef.current;
      pendingRef.current.forEach((pending) => window.clearTimeout(pending.timer));
      if (id) void backend.lspClose(id).catch(() => undefined);
    },
    [],
  );

  const position = filePath ? { textDocument: { uri: lspFileUri(filePath) }, position: cursor } : null;

  const askCompletions = async () => {
    if (!position) return;
    setError(null);
    try {
      const result = await request('textDocument/completion', position);
      setCompletions(completionLabels(result));
      if (!completionLabels(result).length) setError('The server returned no completions.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const askHover = async () => {
    if (!position) return;
    setError(null);
    try {
      setHover(hoverText(await request('textDocument/hover', position)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const askDefinition = async () => {
    if (!position) return;
    setError(null);
    try {
      const locations = locationList(await request('textDocument/definition', position));
      if (!locations.length) {
        setError('The server found no definition.');
        return;
      }
      onOpenProblem(locations[0].file, locations[0].line);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const askReferences = async () => {
    if (!position) return;
    setError(null);
    try {
      setReferences(
        locationList(
          await request('textDocument/references', {
            ...position,
            context: { includeDeclaration: true },
          }),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const rename = async () => {
    if (!position) return;
    if (!renameTo.trim()) {
      setError('Enter the new symbol name.');
      return;
    }
    setError(null);
    try {
      const edits = workspaceEditChanges(
        await request('textDocument/rename', { ...position, newName: renameTo.trim() }),
      );
      if (edits.length === 0) {
        setRenameResult('The server returned no workspace edits.');
        return;
      }
      let files = 0;
      for (const change of edits) {
        const text = await backend.readAbsText(change.file);
        const updated = applyTextEdits(text, change.edits);
        if (updated !== text) {
          await backend.writeAbsText(change.file, updated);
          files += 1;
        }
      }
      setRenameResult(`Renamed in ${files} file${files === 1 ? '' : 's'}. Reopen changed files to see the result.`);
      notify('success', 'Rename applied', `${files} file(s) updated by the language server.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const currentDiagnostics =
    filePath && diagnostics[lspFileUri(filePath)] ? diagnostics[lspFileUri(filePath)] : [];

  return (
    <div className="language-panel">
      <div className="task-head">
        <div>
          <strong>Language server</strong>
          <span className="muted small-text"> · {status}</span>
        </div>
        {status === 'running' ? (
          <button className="btn ghost small" onClick={() => void stop()}>
            Stop server
          </button>
        ) : (
          <button
            className="btn ghost small"
            onClick={() => void start()}
            disabled={status === 'starting' || !filePath || !activeConfig || !backend.isDesktop}
          >
            {status === 'starting' ? 'Starting…' : 'Start server'}
          </button>
        )}
      </div>

      {!backend.isDesktop && (
        <p className="pane-message">Language servers run as managed local processes in the HI desktop app.</p>
      )}
      {configs.length > 0 && (
        <select
          value={
            selected ||
            (activeConfig
              ? `${activeConfig.language}:${activeConfig.command}:${activeConfig.args.join(' ')}`
              : '')
          }
          onChange={(event) => setSelected(event.target.value)}
          aria-label="Language server configuration"
        >
          {configs.map((config) => (
            <option
              key={`${config.language}:${config.command}:${config.args.join(' ')}`}
              value={`${config.language}:${config.command}:${config.args.join(' ')}`}
            >
              {config.language} · {config.command}
            </option>
          ))}
        </select>
      )}
      {configs.length === 0 && (
        <p className="pane-message">
          No language server is configured. Add <code>.hi/lsp.json</code> with a local command and its
          language, for example a TypeScript server started with <code>--stdio</code>.
        </p>
      )}
      {error && (
        <div className="error-card small" role="alert">
          {error}
        </div>
      )}
      {!filePath && <p className="pane-message">Open a file to provide a document position.</p>}

      {status === 'running' && filePath && (
        <>
          <div className="language-status">
            {languageId} · line {cursor.line + 1}, column {cursor.character + 1}
          </div>
          <div className="toolbar-group">
            <button className="btn ghost small" onClick={() => void askCompletions()}>
              Completions
            </button>
            <button className="btn ghost small" onClick={() => void askHover()}>
              Hover
            </button>
            <button className="btn ghost small" onClick={() => void askDefinition()}>
              Go to definition
            </button>
            <button className="btn ghost small" onClick={() => void askReferences()}>
              References
            </button>
          </div>
          <div className="language-rename">
            <input
              value={renameTo}
              onChange={(event) => setRenameTo(event.target.value)}
              placeholder="New symbol name"
              aria-label="New symbol name"
            />
            <button className="btn ghost small" onClick={() => void rename()}>
              Rename symbol
            </button>
          </div>
          {renameResult && <p className="muted small-text">{renameResult}</p>}

          {hover && (
            <section className="language-result">
              <div className="eyebrow">Hover</div>
              <pre>{hover}</pre>
            </section>
          )}

          {completions.length > 0 && (
            <section className="language-result">
              <div className="eyebrow">{completions.length} completions</div>
              <div className="completion-list">
                {completions.map((item) => (
                  <div key={item.label} className="completion-row">
                    <code>{item.label}</code>
                    {item.detail && <span className="muted small-text">{item.detail}</span>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {references.length > 0 && (
            <section className="language-result">
              <div className="eyebrow">{references.length} references</div>
              {references.map((reference) => (
                <button
                  key={`${reference.file}-${reference.line}-${reference.column}`}
                  className="test-file-row"
                  onClick={() => onOpenProblem(reference.file, reference.line)}
                >
                  {reference.file}:{reference.line}:{reference.column}
                </button>
              ))}
            </section>
          )}

          {Object.keys(capabilities).length > 0 && (
            <div className="chip-row">
              {Object.keys(capabilities)
                .slice(0, 8)
                .map((key) => (
                  <span key={key} className="chip static">
                    {key}
                  </span>
                ))}
            </div>
          )}
        </>
      )}

      {currentDiagnostics.length > 0 && (
        <section className="language-result">
          <div className="eyebrow">{currentDiagnostics.length} diagnostics</div>
          {currentDiagnostics.map((diagnostic, index) => (
            <button
              key={index}
              className="problem-row is-error"
              onClick={() => filePath && onOpenProblem(filePath, diagnostic.range.start.line + 1)}
            >
              <span className="problem-severity">
                {diagnostic.severity === 2 ? 'warning' : diagnostic.severity === 3 ? 'info' : 'error'}
              </span>
              <span className="problem-message">{diagnostic.message}</span>
              <span className="problem-location">line {diagnostic.range.start.line + 1}</span>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
