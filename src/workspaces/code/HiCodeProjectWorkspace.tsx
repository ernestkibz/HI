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

      {findOpen && (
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
        {view === 'edit' ? (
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
      </div>
    </div>
  );
};
