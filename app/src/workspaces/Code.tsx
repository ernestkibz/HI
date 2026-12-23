import { useCallback, useEffect, useRef, useState } from 'react';
import { CodeEditor, languageFromPath } from '../components/CodeEditor';
import { EmptyState } from '../components/Common';
import { Icon } from '../components/Icon';
import { backend } from '../lib/backend';
import { useApp } from '../lib/context';
import type { AbsEntry, GitInfo } from '../lib/types';

interface OpenTab {
  path: string;
  name: string;
  content: string;
  saved: string;
  loading: boolean;
  error?: string;
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

export default function Code() {
  const { paths, prefs, notify, addRecent, engines } = useApp();
  const [projectPath, setProjectPath] = useState<string>('');
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [dock, setDock] = useState<'terminal' | 'git' | null>(null);
  const [reloadTree, setReloadTree] = useState(0);
  const dark = prefs.theme === 'evening' || prefs.theme === 'night';
  const activeTab = tabs.find((tab) => tab.path === activePath) || null;

  useEffect(() => {
    if (projectPath) return;
    if (!backend.isDesktop) {
      setProjectPath('/preview');
      return;
    }
    if (paths?.repoRoot) setProjectPath(paths.repoRoot);
  }, [paths, projectPath]);

  const openFolder = async () => {
    try {
      const dir = await backend.pickDirectory();
      if (!dir) return;
      setProjectPath(dir);
      setTabs([]);
      setActivePath(null);
      setReloadTree((n) => n + 1);
    } catch (err) {
      notify('error', 'Could not open folder', String(err));
    }
  };

  const openFile = useCallback(
    async (path: string) => {
      setActivePath(path);
      const existing = tabs.find((tab) => tab.path === path);
      if (existing) {
        if (existing.error) {
          retryLoad(path);
        }
        return;
      }
      setTabs((current) => [
        ...current,
        { path, name: baseName(path), content: '', saved: '', loading: true },
      ]);
      try {
        const text = await backend.readAbsText(path);
        setTabs((current) =>
          current.map((tab) => (tab.path === path ? { ...tab, content: text, saved: text, loading: false } : tab)),
        );
        addRecent('code', path);
      } catch (err) {
        setTabs((current) =>
          current.map((tab) =>
            tab.path === path ? { ...tab, loading: false, error: String(err), name: baseName(path) } : tab,
          ),
        );
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [tabs, addRecent],
  );

  const retryLoad = async (path: string) => {
    setTabs((current) => current.map((tab) => (tab.path === path ? { ...tab, loading: true, error: undefined } : tab)));
    try {
      const text = await backend.readAbsText(path);
      setTabs((current) =>
        current.map((tab) => (tab.path === path ? { ...tab, content: text, saved: text, loading: false } : tab)),
      );
    } catch (err) {
      setTabs((current) =>
        current.map((tab) => (tab.path === path ? { ...tab, loading: false, error: String(err) } : tab)),
      );
    }
  };

  const saveTab = useCallback(
    async (path: string) => {
      const tab = tabs.find((item) => item.path === path);
      if (!tab || tab.loading || tab.error || tab.content === tab.saved) return;
      try {
        await backend.writeAbsText(path, tab.content);
        setTabs((current) => current.map((item) => (item.path === path ? { ...item, saved: item.content } : item)));
        notify('success', 'File saved', baseName(path));
      } catch (err) {
        notify('error', 'Save failed', String(err));
      }
    },
    [tabs, notify],
  );

  const closeTab = (path: string) => {
    const tab = tabs.find((item) => item.path === path);
    if (tab && tab.content !== tab.saved && !tab.error) {
      if (!window.confirm(`Close ${tab.name} without saving your changes?`)) return;
    }
    setTabs((current) => {
      const next = current.filter((item) => item.path !== path);
      if (activePath === path) setActivePath(next.length ? next[next.length - 1].path : null);
      return next;
    });
  };

  const dotnet = engines.find((engine) => engine.id === 'dotnet');
  const gitea = engines.find((engine) => engine.id === 'gitea');

  return (
    <div className="workspace">
      <div className="ws-sidebar code-sidebar">
        <div className="explorer-head">
          <span className="eyebrow">Project</span>
          <div className="explorer-actions">
            <button className="icon-btn" title="Refresh project tree" onClick={() => setReloadTree((n) => n + 1)}>
              <Icon name="refresh" size={15} />
            </button>
            <button className="icon-btn" title="Open folder" onClick={openFolder}>
              <Icon name="folder-open" size={15} />
            </button>
          </div>
        </div>
        <div className="project-path" title={projectPath}>
          {projectPath || 'No folder'}
        </div>
        {!backend.isDesktop && (
          <div className="preview-note">Preview sample. Open a real folder in the desktop app.</div>
        )}
        <div className="explorer-list project-tree">
          {projectPath && <TreeNode key={`${projectPath}-${reloadTree}`} entry={{ path: projectPath, name: baseName(projectPath), isDir: true, size: 0, modified: 0 }} depth={0} onOpenFile={openFile} activePath={activePath} root />}
        </div>
      </div>
      <div className="ws-main code-main">
        <div className="code-toolbar">
          <div className="toolbar-group">
            {tabs.map((tab) => (
              <button
                key={tab.path}
                className={`editor-tab ${activePath === tab.path ? 'active' : ''}`}
                onClick={() => setActivePath(tab.path)}
                title={tab.path}
              >
                <Icon name="file" size={13} />
                <span>{tab.name}</span>
                {tab.content !== tab.saved && !tab.error && <span className="dirty-dot" />}
                <span
                  className="tab-close"
                  role="button"
                  tabIndex={0}
                  onClick={(event) => {
                    event.stopPropagation();
                    closeTab(tab.path);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') closeTab(tab.path);
                  }}
                >
                  ×
                </span>
              </button>
            ))}
          </div>
          <div className="toolbar-group">
            <button
              className={`btn ghost small ${dock === 'terminal' ? 'active' : ''}`}
              onClick={() => setDock(dock === 'terminal' ? null : 'terminal')}
              title="Integrated terminal"
            >
              <Icon name="terminal" size={14} /> Terminal
            </button>
            <button
              className={`btn ghost small ${dock === 'git' ? 'active' : ''}`}
              onClick={() => setDock(dock === 'git' ? null : 'git')}
              title="Git status and history"
            >
              <Icon name="git" size={14} /> Source control
            </button>
            <button
              className="btn primary small"
              onClick={() => activePath && saveTab(activePath)}
              disabled={!activeTab || activeTab.loading || !!activeTab.error || activeTab.content === activeTab.saved}
              title="Save (Ctrl+S)"
            >
              <Icon name="save" size={14} /> Save
            </button>
          </div>
        </div>
        <div className="code-editor-area">
          {!activeTab && (
            <EmptyState
              icon="code"
              title="Open a file to edit"
              text="Choose a file from the project tree. Monaco provides syntax highlighting and language services. Edits save back to the file on this device."
            >
              <div className="chip-row">
                <span className="chip static">Project: {projectPath || '—'}</span>
                {dotnet && <span className="chip static">.NET SDK: {dotnet.available ? dotnet.version || 'detected' : 'not detected'}</span>}
                {gitea && <span className="chip static">Gitea: {gitea.available ? gitea.version || 'detected' : 'not detected'}</span>}
              </div>
            </EmptyState>
          )}
          {activeTab && activeTab.loading && <div className="pane-message">Opening {activeTab.name}…</div>}
          {activeTab && !activeTab.loading && activeTab.error && (
            <div className="error-card">
              <strong>Could not open {activeTab.name}</strong>
              <p>{activeTab.error}</p>
            </div>
          )}
          {activeTab && !activeTab.loading && !activeTab.error && (
            <CodeEditor
              value={activeTab.content}
              language={languageFromPath(activeTab.path)}
              dark={dark}
              fontSize={prefs.fontSize}
              onChange={(value) =>
                setTabs((current) => current.map((tab) => (tab.path === activeTab.path ? { ...tab, content: value } : tab)))
              }
              onSave={() => saveTab(activeTab.path)}
            />
          )}
        </div>
        {dock === 'terminal' && <TerminalPanel cwd={projectPath} />}
        {dock === 'git' && <GitPanel path={projectPath} />}
        <div className="editor-status">
          <span>{activeTab ? activeTab.path : 'No open file'}</span>
          <span>{projectPath}</span>
          <span>Monaco editor · terminal and git run locally in the desktop app</span>
        </div>
      </div>
    </div>
  );
}

function TreeNode({
  entry,
  depth,
  onOpenFile,
  activePath,
  root,
}: {
  entry: AbsEntry;
  depth: number;
  onOpenFile: (path: string) => void;
  activePath: string | null;
  root?: boolean;
}) {
  const [expanded, setExpanded] = useState(!!root);
  const [children, setChildren] = useState<AbsEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (children || loading) return;
    setLoading(true);
    setError('');
    try {
      setChildren(await backend.listAbsDir(entry.path));
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [children, loading, entry.path]);

  useEffect(() => {
    if (expanded) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  if (!entry.isDir) {
    return (
      <button
        className={`tree-row file ${activePath === entry.path ? 'active' : ''}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        onClick={() => onOpenFile(entry.path)}
        title={entry.path}
      >
        <Icon name="file" size={14} />
        <span className="tree-name">{entry.name}</span>
      </button>
    );
  }

  return (
    <>
      <button
        className="tree-row dir"
        style={{ paddingLeft: 10 + depth * 14 }}
        onClick={() => setExpanded((value) => !value)}
        title={entry.path}
      >
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={12} />
        <Icon name={expanded ? 'folder-open' : 'folder'} size={14} />
        <span className="tree-name">{entry.name}</span>
      </button>
      {expanded && (
        <div>
          {loading && <div className="tree-message" style={{ paddingLeft: 22 + depth * 14 }}>Loading…</div>}
          {error && <div className="tree-message error" style={{ paddingLeft: 22 + depth * 14 }}>{error}</div>}
          {children && children.length === 0 && (
            <div className="tree-message" style={{ paddingLeft: 22 + depth * 14 }}>Empty folder</div>
          )}
          {children &&
            children.map((child) => (
              <TreeNode key={child.path} entry={child} depth={depth + 1} onOpenFile={onOpenFile} activePath={activePath} />
            ))}
        </div>
      )}
    </>
  );
}

function TerminalPanel({ cwd }: { cwd: string }) {
  const [lines, setLines] = useState<{ kind: 'cmd' | 'out' | 'err'; text: string }[]>([]);
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lines]);

  const run = async () => {
    const cmd = command.trim();
    if (!cmd || running) return;
    setCommand('');
    setLines((current) => [...current, { kind: 'cmd', text: `$ ${cmd}` }]);
    setRunning(true);
    try {
      const result = await backend.runCommand(cwd, cmd);
      const next: { kind: 'cmd' | 'out' | 'err'; text: string }[] = [];
      if (result.stdout) next.push({ kind: 'out', text: result.stdout.replace(/\s+$/, '') });
      if (result.stderr) next.push({ kind: 'err', text: result.stderr.replace(/\s+$/, '') });
      next.push({ kind: result.exitCode === 0 ? 'out' : 'err', text: `[exit ${result.exitCode} · ${result.durationMs} ms]` });
      setLines((current) => [...current, ...next]);
    } catch (err) {
      setLines((current) => [...current, { kind: 'err', text: String(err) }]);
    } finally {
      setRunning(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="dock-panel">
      <div className="dock-head">
        <div className="toolbar-group">
          <Icon name="terminal" size={14} />
          <strong>Terminal</strong>
          <span className="muted small-text">{cwd}</span>
        </div>
        <div className="toolbar-group">
          <button className="btn ghost small" onClick={() => setLines([])}>Clear</button>
        </div>
      </div>
      <div className="terminal-output" ref={scrollRef}>
        {lines.length === 0 && <div className="muted small-text">Commands run in {cwd || 'the project folder'}. Try: git status</div>}
        {lines.map((line, index) => (
          <pre key={index} className={`terminal-line ${line.kind}`}>{line.text}</pre>
        ))}
      </div>
      <div className="terminal-input-row">
        <span className="terminal-prompt">$</span>
        <input
          ref={inputRef}
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') run();
          }}
          placeholder={running ? 'Running…' : 'Enter a command and press Enter'}
          disabled={running || !cwd}
          spellCheck={false}
        />
        <button className="btn small primary" onClick={run} disabled={running || !command.trim() || !cwd}>
          Run
        </button>
      </div>
    </div>
  );
}

function GitPanel({ path }: { path: string }) {
  const [info, setInfo] = useState<GitInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError('');
    try {
      setInfo(await backend.gitInfo(path));
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="dock-panel git-panel">
      <div className="dock-head">
        <div className="toolbar-group">
          <Icon name="git" size={14} />
          <strong>Source control</strong>
          {info && (
            <span className="pill">
              <span className="pill-dot" />
              {info.isRepo ? info.branch : 'Not a git repository'}
            </span>
          )}
        </div>
        <button className="btn ghost small" onClick={load} disabled={loading}>
          <Icon name="refresh" size={13} /> {loading ? 'Reading…' : 'Refresh'}
        </button>
      </div>
      <div className="git-body">
        {error && <div className="error-card small">{error}</div>}
        {loading && !info && <div className="pane-message">Reading git status…</div>}
        {info && !info.isRepo && <div className="pane-message">This folder is not a Git repository.</div>}
        {info && info.isRepo && (
          <div className="git-columns">
            <div>
              <div className="eyebrow">Working changes <span className="muted">({info.changes.length})</span></div>
              {info.changes.length === 0 ? (
                <div className="muted small-text">No tracked changes.</div>
              ) : (
                <ul className="git-list">
                  {info.changes.map((change, index) => (
                    <li key={`${change.path}-${index}`}>
                      <span className="git-status">{change.status}</span>
                      <span>{change.path}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="eyebrow">Recent commits</div>
              <ul className="git-list">
                {info.commits.map((commit) => (
                  <li key={commit.hash}>
                    <span className="git-hash">{commit.hash}</span>
                    <span className="git-subject">{commit.subject}</span>
                    <span className="muted small-text">{commit.date}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
