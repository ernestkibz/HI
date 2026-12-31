import React, { useMemo, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  CODE_LANGUAGES,
  codeDocumentSpec,
  codeLanguageFromFileName,
  findCodeMatches,
  replaceCodeMatches,
  type CodeLanguage,
} from '../../core/codeDocument';
import {
  caretPosition,
  highlightCodeHtml,
  highlightLanguageFor,
} from '../../core/codeHighlight';
import {
  API_METHODS,
  analyzeCode,
  countIssues,
  parseApiHeaders,
  prettyJson,
  validateApiPath,
  type ApiMethod,
} from '../../core/codeProEngine';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';

/**
 * Hi Code on the real project document: one source file, saved and undoable,
 * with file import, language detection, literal find/replace and a read-only
 * syntax-highlight view from HI's original tokenizer.
 */
export const HiCodeProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(codeDocumentSpec);
  const [contentDraft, setContentDraft] = useState<string | null>(null);
  const [fileNameDraft, setFileNameDraft] = useState<string | null>(null);
  const [view, setView] = useState<'edit' | 'highlight'>('edit');
  const [mode, setMode] = useState<'editor' | 'checks' | 'api'>('editor');
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [caret, setCaret] = useState({ line: 1, column: 1 });
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const contentNow = contentDraft ?? doc?.state.content ?? '';
  const language = doc?.state.language ?? 'typescript';
  const matches = useMemo(
    () => findCodeMatches(contentNow, query, { matchCase }),
    [contentNow, query, matchCase],
  );
  const highlighted = useMemo(
    () => highlightCodeHtml(contentNow, language),
    [contentNow, language],
  );
  const issues = useMemo(() => analyzeCode(contentNow, language), [contentNow, language]);
  const issueCounts = useMemo(() => countIssues(issues), [issues]);

  const ghost = useGhostSketch({
    workspace: 'code',
    prompt: 'Propose a small, safe next code block for the open source file. Keep it idiomatic and self-contained.',
    context: {
      fileName: doc?.state.fileName ?? '',
      language: doc?.state.language ?? 'typescript',
      content: contentNow.slice(-6000),
      issues: issues.slice(0, 8).map((issue) => ({ line: issue.line, message: issue.message })),
    },
    enabled: !!doc,
    onAccept: async (suggestion) => {
      if (!doc || suggestion.workspace !== 'code') return;
      const code = typeof suggestion.data.code === 'string' ? suggestion.data.code : '';
      if (!code.trim()) return;
      await ensureCommitted();
      const base = doc.state.content.replace(/\s*$/, '');
      await doc.execute('code.setContent', { content: `${base}\n\n${code}` });
      setContentDraft(null);
      setMode('editor');
    },
  });

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Code</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to edit a real, saved source file.
          </p>
        </div>
      </div>
    );
  }

  const commitContent = async () => {
    if (contentDraft === null || contentDraft === doc.state.content) return;
    await doc.execute('code.setContent', { content: contentDraft });
    setContentDraft(null);
  };

  const ensureCommitted = async () => {
    if (contentDraft !== null && contentDraft !== doc.state.content) {
      await doc.execute('code.setContent', { content: contentDraft });
      setContentDraft(null);
    }
  };

  const runReplace = async (all: boolean) => {
    if (!query) {
      setNote('Enter search text first.');
      return;
    }
    await ensureCommitted();
    try {
      const result = replaceCodeMatches(doc.state.content, query, replacement, { matchCase, all });
      if (result.replaced === 0) {
        setNote(`No matches for "${query}".`);
        return;
      }
      await doc.execute('code.replaceText', { query, replacement, matchCase, all });
      setNote(`Replaced ${result.replaced} match${result.replaced === 1 ? '' : 'es'}.`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    }
  };

  const importFile = async (file: File) => {
    try {
      const content = await file.text();
      const nextLanguage = codeLanguageFromFileName(file.name);
      await doc.execute('code.replaceFile', {
        fileName: file.name,
        language: nextLanguage,
        content,
      });
      setContentDraft(null);
      setView('edit');
      setCaret({ line: 1, column: 1 });
      setNote(`Imported ${file.name} as ${nextLanguage}.`);
    } catch (error) {
      setNote(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const lines = contentNow.split('\n');

  const exportFile = () => {
    const blob = new Blob([contentNow], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.state.fileName || 'source.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-stretch gap-0 overflow-x-auto border-b border-[#c9d5e6] bg-[#f5f8fd] text-[11px] dark:border-[#1b2a47] dark:bg-[#0b1426]">
        {(doc.state.files ?? []).map((file) => (
          <div key={file.id} className={`flex shrink-0 items-stretch border-r border-[#c9d5e6] dark:border-[#1b2a47] ${doc.state.activeFileId === file.id ? 'bg-white font-bold dark:bg-[#12203a]' : 'opacity-65'}`}>
            <button
              type="button"
              title={`Open ${file.fileName}`}
              className="px-3 py-1.5"
              onClick={() => {
                if (file.id === doc.state.activeFileId) return;
                void (async () => {
                  await ensureCommitted();
                  await doc.execute('code.selectFile', { id: file.id });
                  setView('edit');
                })();
              }}
            >
              {file.fileName}
            </button>
            {(doc.state.files?.length ?? 0) > 1 && (
              <button
                type="button"
                title={`Close ${file.fileName}`}
                aria-label={`Close ${file.fileName}`}
                className="px-1 text-[10px] opacity-45 hover:opacity-100"
                onClick={() => void (async () => {
                  await ensureCommitted();
                  await doc.execute('code.removeFile', { id: file.id });
                })()}
              >
                ×
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          title="New file tab"
          aria-label="New file tab"
          className="shrink-0 px-3 py-1.5 text-[var(--hi-navy-accent)]"
          onClick={() => {
            const taken = new Set((doc.state.files ?? []).map((file) => file.fileName));
            let index = (doc.state.files?.length ?? 0) + 1;
            let fileName = `untitled-${index}.ts`;
            while (taken.has(fileName)) fileName = `untitled-${++index}.ts`;
            void (async () => {
              await ensureCommitted();
              await doc.execute('code.createFile', {
                id: `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                fileName,
                language: 'typescript',
              });
              setView('edit');
              setMode('editor');
            })();
          }}
        >
          + New tab
        </button>
      </div>

      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        {fileNameDraft === null ? (
          <button
            type="button"
            className="font-bold text-sm hover:underline"
            onClick={() => setFileNameDraft(doc.state.fileName)}
            title="Rename file"
          >
            {doc.state.fileName}
          </button>
        ) : (
          <input
            autoFocus
            value={fileNameDraft}
            onChange={(event) => setFileNameDraft(event.target.value)}
            onBlur={() => setFileNameDraft(null)}
            onKeyDown={async (event) => {
              if (event.key === 'Enter') {
                await doc.execute('code.rename', { fileName: fileNameDraft });
                setFileNameDraft(null);
              }
              if (event.key === 'Escape') setFileNameDraft(null);
            }}
            className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm font-bold"
          />
        )}
        <select
          value={doc.state.language}
          onChange={(event) =>
            void doc.execute('code.setLanguage', { language: event.target.value as CodeLanguage })
          }
          aria-label="Language"
          className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs"
        >
          {CODE_LANGUAGES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void doc.undo()}
          disabled={!doc.canUndo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={() => void doc.redo()}
          disabled={!doc.canRedo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Redo
        </button>
        <button
          type="button"
          onClick={() => void commitContent()}
          disabled={contentDraft === null}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Save edit
        </button>
        <div className="flex">
          {([['editor', 'Editor'], ['checks', 'Checks'], ['api', 'API Client']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] ${mode === key ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a]' : ''}`}
            >
              {label}{key === 'checks' && issues.length > 0 ? ` ${issues.length}` : ''}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setFindOpen((open) => !open)}
          className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] ${
            findOpen ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a]' : ''
          }`}
          title="Find and replace (Ctrl+F)"
        >
          Find/Replace
        </button>
        <div className="flex">
          <button
            type="button"
            onClick={() => setView('edit')}
            className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] ${
              view === 'edit' ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a]' : ''
            }`}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setView('highlight')}
            className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] ${
              view === 'highlight' ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a]' : ''
            }`}
          >
            Highlight
          </button>
        </div>
        <button
          type="button"
          onClick={() => void commitContent().then(exportFile)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export file
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Import file
        </button>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importFile(file);
          }}
        />
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      {findOpen && mode === 'editor' && (
        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setFindOpen(false);
              if (event.key === 'Enter') void runReplace(false);
            }}
            placeholder="Find"
            aria-label="Find text"
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent font-mono w-40"
          />
          <input
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
            placeholder="Replace with"
            aria-label="Replacement text"
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent font-mono w-40"
          />
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={matchCase}
              onChange={(event) => setMatchCase(event.target.checked)}
            />
            Match case
          </label>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => void runReplace(false)}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
          >
            Replace next
          </button>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => void runReplace(true)}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
          >
            Replace all
          </button>
          <span className="opacity-60">
            {query ? `${matches.length} match${matches.length === 1 ? '' : 'es'}` : 'Literal search'}
          </span>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            className="ml-auto px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          >
            Close
          </button>
        </div>
      )}

      {note && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-3 py-1 text-[11px] border-b border-[#c9d5e6] dark:border-[#1b2a47] bg-[#eef4fd] dark:bg-[#0c1730]"
        >
          <span>{note}</span>
          <button
            type="button"
            onClick={() => setNote(null)}
            className="text-[10px] uppercase tracking-[0.1em] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto font-mono text-[13px]">
        {mode === 'checks' ? (
          <div className="p-4 font-sans text-xs">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <span className="font-semibold">Source checks</span>
              <span>{issueCounts.errors} errors · {issueCounts.warnings} warnings · {issueCounts.infos} notes</span>
              <button type="button" className="ml-auto border border-[var(--hi-border)] px-2 py-1" onClick={() => setMode('editor')}>Back to editor</button>
            </div>
            {issues.length === 0 ? (
              <p className="border border-dashed border-[var(--hi-border)] p-4 text-[var(--hi-text-muted)]">No structural issues found in the open buffer. These are offline syntax and style checks, not a compiler or security scan.</p>
            ) : (
              <ul className="divide-y divide-[var(--hi-border)] border border-[var(--hi-border)]">
                {issues.map((issue, index) => (
                  <li key={`${issue.line}-${issue.column}-${index}`} className="flex gap-3 p-2">
                    <span className={`w-14 shrink-0 uppercase ${issue.severity === 'error' ? 'text-red-600' : 'text-[var(--hi-text-muted)]'}`}>{issue.severity}</span>
                    <span className="w-20 shrink-0">L{issue.line}:{issue.column}</span>
                    <span className="flex-1">{issue.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : mode === 'api' ? (
          <CodeApiClient />
        ) : view === 'edit' ? (
          <div className="flex min-h-full">
            <div className="select-none px-2 py-3 text-right opacity-30 border-r border-[#c9d5e6] dark:border-[#1b2a47] leading-6">
              {lines.map((_, index) => (
                <div key={index}>{index + 1}</div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              rows={lines.length}
              value={contentNow}
              onChange={(event) => {
                setContentDraft(event.target.value);
                setCaret(caretPosition(event.target.value, event.target.selectionStart));
              }}
              onSelect={(event) =>
                setCaret(
                  caretPosition(event.currentTarget.value, event.currentTarget.selectionStart),
                )
              }
              onBlur={() => void commitContent()}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
                  event.preventDefault();
                  setFindOpen(true);
                  return;
                }
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void commitContent();
                }
                if (event.key === 'Tab') {
                  event.preventDefault();
                  const target = event.currentTarget;
                  const start = target.selectionStart;
                  const end = target.selectionEnd;
                  const next = `${target.value.slice(0, start)}  ${target.value.slice(end)}`;
                  setContentDraft(next);
                  setCaret(caretPosition(next, start + 2));
                  requestAnimationFrame(() => {
                    target.selectionStart = target.selectionEnd = start + 2;
                  });
                }
              }}
              spellCheck={false}
              aria-label="Source code editor"
              className="flex-1 resize-none bg-transparent outline-none p-3 leading-6 whitespace-pre"
            />
          </div>
        ) : (
          <div className="min-h-full bg-[#1e1e1e]">
            {highlightLanguageFor(language) === null && (
              <div className="px-3 py-1 text-[11px] text-[#cbd5e1] border-b border-[#334155]">
                Highlighting is not available for {language}; showing escaped plain text.
              </div>
            )}
            <pre
              className="p-3 leading-6 whitespace-pre text-[#d4d4d4]"
              // Tokens come from HI's tokenizer and are HTML-escaped.
              dangerouslySetInnerHTML={{ __html: highlighted }}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-3 py-1 text-[11px] border-t border-[#c9d5e6] dark:border-[#1b2a47] opacity-70">
        <span>
          Ln {caret.line}, Col {caret.column}
        </span>
        <span>
          {lines.length} line{lines.length === 1 ? '' : 's'}
        </span>
        <span>{contentNow.length} chars</span>
        <span className="ml-auto">{doc.state.language}</span>
        <GhostHintBar
          suggestion={ghost.suggestion}
          status={ghost.status}
          isLocal={ghost.isLocal}
          onAccept={() => void ghost.accept()}
          onRefresh={ghost.refresh}
          onDismiss={ghost.dismiss}
          className="max-w-[42%]"
        />
      </div>
    </div>
  );
};

/** Same-origin API console. It never sends credentials or arbitrary hosts. */
const CodeApiClient: React.FC = () => {
  const [method, setMethod] = useState<ApiMethod>('GET');
  const [path, setPath] = useState('/api/health');
  const [headers, setHeaders] = useState('Accept: application/json');
  const [body, setBody] = useState('');
  const [response, setResponse] = useState<{ status: number; headers: string; body: string; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const validation = validateApiPath(path);
    if (!validation.ok) {
      setError(validation.reason);
      return;
    }
    const parsed = parseApiHeaders(headers);
    if (parsed.errors.length > 0) {
      setError(parsed.errors.join(' '));
      return;
    }
    setBusy(true);
    setError(null);
    const started = performance.now();
    try {
      const result = await fetch(validation.path, {
        method,
        headers: parsed.headers,
        body: method === 'GET' ? undefined : body,
        credentials: 'same-origin',
      });
      const text = await result.text();
      const pretty = prettyJson(text);
      const responseHeaders = Array.from(result.headers.entries())
        .map(([key, value]) => `${key}: ${value}`)
        .join('\n');
      setResponse({ status: result.status, headers: responseHeaders, body: pretty.ok ? pretty.text : text, ms: Math.round(performance.now() - started) });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col p-3 font-sans text-xs">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <select value={method} onChange={(event) => setMethod(event.target.value as ApiMethod)} className="border border-[var(--hi-border)] bg-transparent px-2 py-1 font-mono" aria-label="HTTP method">
          {API_METHODS.map((item) => <option key={item}>{item}</option>)}
        </select>
        <input value={path} onChange={(event) => setPath(event.target.value)} placeholder="/api/..." className="min-w-[240px] flex-1 border border-[var(--hi-border)] bg-transparent px-2 py-1 font-mono" aria-label="Same-origin API path" />
        <button type="button" disabled={busy} onClick={() => void send()} className="border border-[var(--hi-navy-accent)] px-3 py-1 font-semibold text-[var(--hi-navy-accent)] disabled:opacity-40">
          {busy ? 'Sending…' : 'Send'}
        </button>
      </div>
      <p className="mb-2 text-[10px] text-[var(--hi-text-muted)]">Requests are restricted to same-origin /api/* paths. The console sends no credentials and never calls an external host.</p>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2">
        <div className="flex min-h-0 flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Headers</span>
            <textarea value={headers} onChange={(event) => setHeaders(event.target.value)} rows={4} spellCheck={false} className="min-h-[72px] resize-y border border-[var(--hi-border)] bg-transparent p-2 font-mono text-[11px]" />
          </label>
          <label className="flex min-h-0 flex-1 flex-col gap-1">
            <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Request body</span>
            <textarea value={body} onChange={(event) => setBody(event.target.value)} spellCheck={false} placeholder={method === 'GET' ? 'GET requests have no body' : '{ }'} disabled={method === 'GET'} className="min-h-[120px] flex-1 resize-none border border-[var(--hi-border)] bg-transparent p-2 font-mono text-[11px] disabled:opacity-40" />
          </label>
        </div>
        <div className="flex min-h-0 flex-col border border-[var(--hi-border)]">
          <div className="flex items-center gap-2 border-b border-[var(--hi-border)] px-2 py-1 text-[10px]">
            <span className="uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Response</span>
            {response && <span className={`font-mono font-bold ${response.status >= 400 ? 'text-red-600' : 'text-emerald-700'}`}>{response.status} · {response.ms} ms</span>}
            {error && <span className="text-red-600">{error}</span>}
          </div>
          {response ? (
            <div className="min-h-0 flex-1 overflow-auto">
              <pre className="border-b border-[var(--hi-border)] p-2 text-[10px] leading-4 text-[var(--hi-text-muted)]">{response.headers}</pre>
              <pre className="whitespace-pre-wrap break-words p-2 font-mono text-[11px] leading-5">{response.body}</pre>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-center text-[11px] text-[var(--hi-text-muted)]">Send a same-origin request to inspect its status, headers, and JSON response.</div>
          )}
        </div>
      </div>
    </div>
  );
};
