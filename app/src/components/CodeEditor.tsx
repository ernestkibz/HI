/**
 * CodeEditor — unavailable state.
 *
 * monaco-editor is a prohibited reference-project dependency
 * (VS Code / microsoft/vscode). It has been removed in Sprint S0.
 * The HI-owned code editor is planned for Sprint S7.
 *
 * Both named exports are kept so existing imports compile without change.
 */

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
}

export function CodeEditor({ value, onChange, onSave }: EditorProps) {
  return (
    <div className="engine-unavailable">
      <strong>Code editor — not yet available</strong>
      <p>
        The HI-owned code editor is planned for Sprint S7. <code>monaco-editor</code>{' '}
        (VS Code / microsoft/vscode) is a prohibited reference-project dependency and
        has been removed in Sprint S0.
      </p>
      <textarea
        className="doc-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            onSave?.();
          }
        }}
        spellCheck={false}
      />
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

export function DiffEditor({ original, modified }: DiffProps) {
  return (
    <div className="engine-unavailable">
      <strong>Diff editor — not yet available</strong>
      <p>
        The HI-owned code editor (including diff view) is planned for Sprint S7.
        <code>monaco-editor</code> is a prohibited reference-project dependency and
        has been removed in Sprint S0.
      </p>
      <div className="diff-unavailable-columns">
        <pre className="diff-pane original">{original}</pre>
        <pre className="diff-pane modified">{modified}</pre>
      </div>
    </div>
  );
}
