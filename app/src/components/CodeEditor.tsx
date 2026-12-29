/**
 * HI-owned code editor (S7 CD-1) and line diff editor (S7 CD-4).
 * Uses a plain textarea over a highlighted overlay — no external editor engine.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { highlightCode } from '../lib/code-highlight';
import { findAllMatches, replaceAllMatches, replaceMatchAt } from '../lib/code-search';
import { expandSnippet } from '../lib/code-snippets';
import { diffSummary, lineDiff } from '../lib/line-diff';

export function languageFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    mjs: 'javascript', cjs: 'javascript', json: 'json', md: 'markdown',
    markdown: 'markdown', html: 'html', htm: 'html', css: 'css', scss: 'scss',
    py: 'python', rs: 'rust', cs: 'csharp', go: 'go', java: 'java',
    cpp: 'cpp', c: 'c', h: 'c', sql: 'sql', yml: 'yaml', yaml: 'yaml',
    xml: 'xml', svg: 'xml', sh: 'shell', bash: 'shell', ps1: 'powershell',
    toml: 'ini', ini: 'ini', txt: 'plaintext',
  };
  return map[ext] || 'plaintext';
}

interface EditorProps {
  value: string;
  language: string;
  dark: boolean;
  fontSize: number;
  onChange: (value: string) => void;
  onSave?: () => void;
  readOnly?: boolean;
  /** One-based source line requested by the Problems panel. */
  revealLine?: number;
  /** Zero-based LSP cursor position, reported as the user moves the caret. */
  onCursor?: (position: { line: number; character: number }) => void;
}

export function CodeEditor({ value, language, dark, fontSize, onChange, onSave, readOnly, revealLine, onCursor }: EditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [matchIndex, setMatchIndex] = useState(0);
  const [tabIndent, setTabIndent] = useState(true);

  const html = useMemo(() => highlightCode(value, language), [value, language]);
  const matches = useMemo(() => findAllMatches(value, query, { matchCase }), [value, query, matchCase]);

  useEffect(() => {
    setMatchIndex(0);
  }, [query, matchCase]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || !revealLine || revealLine < 1) return;
    const lines = value.split('\n');
    const lineIndex = Math.min(revealLine, lines.length) - 1;
    const start = lines.slice(0, lineIndex).reduce((total, line) => total + line.length + 1, 0);
    const lineHeight = Math.max(14, fontSize * 1.6);
    textarea.focus();
    textarea.setSelectionRange(start, start + (lines[lineIndex]?.length ?? 0));
    textarea.scrollTop = Math.max(0, lineIndex * lineHeight - textarea.clientHeight / 3);
    if (preRef.current) preRef.current.scrollTop = textarea.scrollTop;
  }, [revealLine, value, fontSize]);

  const selectMatch = (index: number) => {
    const textarea = textareaRef.current;
    if (!textarea || matches.length === 0) return;
    const safe = ((index % matches.length) + matches.length) % matches.length;
    setMatchIndex(safe);
    const start = matches[safe];
    textarea.focus();
    textarea.setSelectionRange(start, start + query.length);
    const line = value.slice(0, start).split('\n').length - 1;
    const lineHeight = Math.max(14, fontSize * 1.6);
    textarea.scrollTop = Math.max(0, line * lineHeight - textarea.clientHeight / 2);
    if (preRef.current) preRef.current.scrollTop = textarea.scrollTop;
  };

  const reportCursor = () => {
    const textarea = textareaRef.current;
    if (!textarea || !onCursor) return;
    const before = value.slice(0, textarea.selectionStart);
    const lines = before.split('\n');
    onCursor({ line: lines.length - 1, character: lines[lines.length - 1].length });
  };

  const syncScroll = () => {
    if (preRef.current && textareaRef.current) {
      preRef.current.scrollTop = textareaRef.current.scrollTop;
      preRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const replaceCurrent = () => {
    if (!matches.length) return;
    const offset = matches[Math.min(matchIndex, matches.length - 1)];
    const result = replaceMatchAt(value, query, replacement, offset, { matchCase });
    if (result.replaced) onChange(result.text);
  };

  const replaceEvery = () => {
    const result = replaceAllMatches(value, query, replacement, { matchCase });
    if (result.replaced) onChange(result.text);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      setFindOpen(true);
      requestAnimationFrame(() => queryRef.current?.focus());
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!readOnly) onSave?.();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'm') {
      // Ctrl+M releases the Tab key so keyboard focus can leave the editor.
      event.preventDefault();
      setTabIndent((current) => !current);
      return;
    }
    if (event.key === 'Escape') {
      setFindOpen(false);
      return;
    }
    if (
      event.key === 'Tab' &&
      tabIndent &&
      !readOnly &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const textarea = textareaRef.current;
      if (!textarea) return;
      event.preventDefault();
      const start = textarea.selectionStart;
      const expansion = expandSnippet(value, start, language);
      if (expansion.expanded) {
        onChange(expansion.value);
        requestAnimationFrame(() => {
          textarea.setSelectionRange(expansion.caret, expansion.caret);
        });
      } else {
        const next = `${value.slice(0, start)}  ${value.slice(textarea.selectionEnd)}`;
        onChange(next);
        requestAnimationFrame(() => {
          textarea.setSelectionRange(start + 2, start + 2);
        });
      }
    }
  };

  return (
    <div className={`code-editor${dark ? ' is-dark' : ''}`}>
      {findOpen && (
        <div className="code-find-bar">
          <input
            ref={queryRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                selectMatch(event.shiftKey ? matchIndex - 1 : matchIndex + 1);
              } else if (event.key === 'Escape') {
                setFindOpen(false);
                textareaRef.current?.focus();
              }
            }}
            placeholder="Find"
            aria-label="Find in file"
            spellCheck={false}
          />
          <span className="muted small-text" aria-live="polite">
            {matches.length === 0
              ? 'No matches'
              : `${Math.min(matchIndex, matches.length - 1) + 1} of ${matches.length}`}
          </span>
          <button className="btn ghost small" type="button" onClick={() => selectMatch(matchIndex - 1)} disabled={matches.length === 0}>
            Prev
          </button>
          <button className="btn ghost small" type="button" onClick={() => selectMatch(matchIndex + 1)} disabled={matches.length === 0}>
            Next
          </button>
          <label className="small-text">
            <input type="checkbox" checked={matchCase} onChange={(event) => setMatchCase(event.target.checked)} /> Aa
          </label>
          <input
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
            placeholder="Replace"
            aria-label="Replace with"
            spellCheck={false}
          />
          <button className="btn ghost small" type="button" onClick={replaceCurrent} disabled={matches.length === 0}>
            Replace
          </button>
          <button className="btn ghost small" type="button" onClick={replaceEvery} disabled={matches.length === 0}>
            All
          </button>
          <button className="btn ghost small" type="button" onClick={() => setFindOpen(false)}>
            Close
          </button>
        </div>
      )}
      <div className="code-editor-surface" style={{ fontSize }}>
        <pre
          ref={preRef}
          className="code-highlight"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <textarea
          ref={textareaRef}
          className="code-input"
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onSelect={reportCursor}
          onScroll={syncScroll}
        />
      </div>
    </div>
  );
}

interface DiffProps {
  original: string;
  modified: string;
  language: string;
  dark: boolean;
  fontSize: number;
}

export function DiffEditor({ original, modified, fontSize }: DiffProps) {
  const rows = useMemo(() => lineDiff(original, modified), [original, modified]);
  const summary = useMemo(() => diffSummary(rows), [rows]);
  return (
    <div className="line-diff" style={{ fontSize }}>
      <div className="line-diff-head">
        <span className="tok-string">+{summary.added}</span>
        <span className="tok-keyword">−{summary.removed}</span>
      </div>
      <div className="line-diff-body">
        {rows.map((row, index) => (
          <div key={index} className={`line-diff-row is-${row.kind}`}>
            <span className="line-diff-no">{row.oldLine ?? ''}</span>
            <span className="line-diff-no">{row.newLine ?? ''}</span>
            <span className="line-diff-sign">{row.kind === 'add' ? '+' : row.kind === 'del' ? '−' : ' '}</span>
            <code>{row.text || ' '}</code>
          </div>
        ))}
      </div>
    </div>
  );
}
