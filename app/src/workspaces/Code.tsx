import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CodeEditor, DiffEditor, languageFromPath } from '../components/CodeEditor';
import { NotebookViewer } from '../components/NotebookViewer';
import { EmptyState } from '../components/Common';
import { PaneResizer, usePersistedSize } from '../components/Workbench';
import { Icon } from '../components/Icon';
import { ModulePlaceholder, WorkspaceModuleBar, resolveModule, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES } from '../lib/workspaceModules';
import { backend } from '../lib/backend';
import { hasUnmergedChanges, hunkPatch, parseUnifiedDiff, type DiffHunk, type FileDiff } from '../lib/git-diff';
import { HttpPanel } from '../components/HttpPanel';
import { CodeTaskPanel } from '../components/CodeTaskPanel';
import { TestPanel } from '../components/TestPanel';
import { DotnetPanel } from '../components/DotnetPanel';
import { LanguagePanel } from '../components/LanguagePanel';
import { DapPanel } from '../components/DapPanel';
import { newTerminalOperationId, terminalErrorMessage } from '../lib/terminal';
import { engineAdapter } from '../lib/platform';
import { useApp } from '../lib/context';
import type { AbsEntry, GitInfo, GitStashEntry } from '../lib/types';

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
  const [sidebarWidth, setSidebarWidth, resetSidebarWidth] = usePersistedSize('code.sidebar', 300, 220, 520);
  const { paths, prefs, notify, addRecent, engines } = useApp();
  const [moduleId, setModuleId] = useWorkspaceModule('code', 'editor');
  const activeModule = resolveModule('code', moduleId);
  const [projectPath, setProjectPath] = useState<string>('');
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [reloadTree, setReloadTree] = useState(0);
  const [reveal, setReveal] = useState<{ path: string; line: number } | null>(null);
  const [cursor, setCursor] = useState({ line: 0, character: 0 });
  const dark = prefs.theme === 'obsidian' || prefs.theme === 'evening' || prefs.theme === 'night';
  const activeTab = tabs.find((tab) => tab.path === activePath) || null;
  const editorSurface = moduleId === 'editor' || moduleId === 'project' || moduleId === 'dotnet';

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

  const onTabStripKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!tabs.length) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.path === activePath);
    let next = index < 0 ? 0 : index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else next = tabs.length - 1;
    const target = tabs[next];
    if (!target) return;
    setActivePath(target.path);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons[next]?.focus();
  };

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

  const openProblem = useCallback(
    (file: string, line: number) => {
      if (!file) return;
      const absolute = /^[A-Za-z]:[\\/]|^[\\/]/.test(file)
        ? file
        : `${projectPath.replace(/[\\/]+$/, '')}/${file.replace(/\\/g, '/')}`;
      setModuleId('editor');
      setReveal({ path: absolute, line: Math.max(1, line) });
      void openFile(absolute);
    },
    [openFile, projectPath, setModuleId],
  );

  const dotnet = engines.find((engine) => engine.id === 'dotnet');

  return (
    <div className="workspace">
      <div className="ws-sidebar code-sidebar" style={{ width: sidebarWidth }}>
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
      <PaneResizer
        label="Resize project panel"
        value={sidebarWidth}
        min={220}
        max={520}
        onChange={setSidebarWidth}
        onReset={resetSidebarWidth}
      />
      <div className="ws-main code-main">
        <WorkspaceModuleBar
          workspace="code"
          modules={WORKSPACE_MODULES.code}
          active={moduleId}
          onSelect={setModuleId}
          meta={<span className="tool-tabs-info">{projectPath || 'No folder opened'}</span>}
        />
        <div className="code-toolbar">
          <div className="toolbar-group" role="tablist" aria-label="Open files" onKeyDown={onTabStripKeyDown}>
            {tabs.map((tab) => (
              <button
                key={tab.path}
                role="tab"
                aria-selected={activePath === tab.path}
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
                  aria-label={`Close ${tab.name}`}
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
              className={`btn ghost small ${moduleId === 'terminal' ? 'active' : ''}`}
              onClick={() => setModuleId(moduleId === 'terminal' ? 'editor' : 'terminal')}
              title="Integrated terminal"
            >
              <Icon name="terminal" size={14} /> Terminal
            </button>
            <button
              className={`btn ghost small ${moduleId === 'git' ? 'active' : ''}`}
              onClick={() => setModuleId(moduleId === 'git' ? 'editor' : 'git')}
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
          {/* The terminal panel stays mounted but hidden so shells survive module switches. */}
          <div className="module-dock" style={{ display: moduleId === 'terminal' ? undefined : 'none' }}>
            <TerminalPanel cwd={projectPath} />
          </div>
          {moduleId === 'git' && (
            <div className="module-dock">
              <GitPanel path={projectPath} />
            </div>
          )}
          {!editorSurface &&
            moduleId !== 'terminal' &&
            moduleId !== 'git' &&
            moduleId !== 'http' &&
            moduleId !== 'runner' &&
            moduleId !== 'tests' &&
            moduleId !== 'language' &&
            moduleId !== 'debug' && (
              <ModulePlaceholder workspace="code" module={activeModule} />
            )}
          {moduleId === 'http' && (
            <div className="module-dock">
              <HttpPanel />
            </div>
          )}
          {moduleId === 'runner' && (
            <div className="module-dock">
              <CodeTaskPanel cwd={projectPath} onOpenProblem={openProblem} />
            </div>
          )}
          {moduleId === 'tests' && (
            <div className="module-dock">
              <TestPanel cwd={projectPath} onOpenProblem={openProblem} />
            </div>
          )}
          {moduleId === 'language' && (
            <div className="module-dock">
              <LanguagePanel
                cwd={projectPath}
                filePath={activeTab?.path || null}
                content={activeTab?.content || ''}
                languageId={activeTab ? languageFromPath(activeTab.path) : 'plaintext'}
                cursor={cursor}
                onOpenProblem={openProblem}
              />
            </div>
          )}
          {moduleId === 'debug' && (
            <div className="module-dock">
              <DapPanel
                cwd={projectPath}
                filePath={activeTab?.path || null}
                cursor={cursor}
                onOpenProblem={openProblem}
              />
            </div>
          )}
          {editorSurface && moduleId === 'dotnet' && (
            <div className="module-dock">
              <DotnetPanel
                cwd={projectPath}
                sdkAvailable={!!dotnet?.available}
                sdkVersion={dotnet?.version}
                onOpenProblem={openProblem}
              />
            </div>
          )}
          {editorSurface && moduleId !== 'dotnet' && !activeTab && (
            <EmptyState
              icon="code"
              title="Open a file to edit"
              text="Choose a file from the project tree. Files open in the HI code editor (highlighting, find and replace, snippets) and save back to the project on this device."
            >
              <div className="chip-row">
                <span className="chip static">Project: {projectPath || '—'}</span>
                {dotnet && <span className="chip static">.NET SDK: {dotnet.available ? dotnet.version || 'detected' : 'not detected'}</span>}
              </div>
              <div className="document-create-actions">
                <button className="btn primary" onClick={openFolder}>
                  <Icon name="folder-open" size={14} /> Open folder
                </button>
              </div>
            </EmptyState>
          )}
          {editorSurface && moduleId !== 'dotnet' && activeTab && activeTab.loading && (
            <div className="pane-message">Opening {activeTab.name}…</div>
          )}
          {editorSurface && moduleId !== 'dotnet' && activeTab && !activeTab.loading && activeTab.error && (
            <div className="error-card">
              <strong>Could not open {activeTab.name}</strong>
              <p>{activeTab.error}</p>
            </div>
          )}
          {editorSurface && moduleId !== 'dotnet' && activeTab && !activeTab.loading && !activeTab.error &&
            (activeTab.path.toLowerCase().endsWith('.ipynb') ? (
              <NotebookViewer source={activeTab.content} />
            ) : (
              <CodeEditor
                value={activeTab.content}
                language={languageFromPath(activeTab.path)}
                dark={dark}
                fontSize={prefs.fontSize}
                revealLine={reveal?.path === activeTab.path ? reveal.line : undefined}
                onChange={(value) =>
                  setTabs((current) => current.map((tab) => (tab.path === activeTab.path ? { ...tab, content: value } : tab)))
                }
                onSave={() => saveTab(activeTab.path)}
                onCursor={setCursor}
              />
            ))}
        </div>
        <div className="editor-status">
          <span className="status-path" title={activeTab?.path || undefined}>
            {activeTab ? activeTab.name : 'No open file'}
          </span>
          {activeTab && (
            <>
              <span>{languageFromPath(activeTab.path)}</span>
              {cursor.line > 0 && <span>Ln {cursor.line}, Col {cursor.character}</span>}
              <span>{activeTab.content.split('\n').length} lines</span>
              <span className={activeTab.content !== activeTab.saved ? 'status-dirty' : ''}>
                {activeTab.content === activeTab.saved ? 'Saved' : 'Unsaved'}
              </span>
            </>
          )}
          <span className="wb-status-spacer" />
          <span>{projectPath || 'No folder'}</span>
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

interface TerminalTab {
  key: string;
  sessionId: string | null;
  title: string;
  shell: string;
  text: string;
  input: string;
  running: boolean;
  error: string | null;
}

const TERMINAL_SHELLS = [
  { id: 'cmd', label: 'Command Prompt' },
  { id: 'powershell', label: 'Windows PowerShell' },
  { id: 'pwsh', label: 'PowerShell 7' },
];

function TerminalPanel({ cwd }: { cwd: string }) {
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [shell, setShell] = useState('cmd');
  const tabsRef = useRef<TerminalTab[]>([]);
  const sessionIds = useRef<Set<string>>(new Set());
  const closedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  tabsRef.current = tabs;

  const openTab = useCallback(
    async (shellId: string) => {
      const key = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const label = TERMINAL_SHELLS.find((item) => item.id === shellId)?.label ?? shellId;
      setTabs((current) => [
        ...current,
        {
          key,
          sessionId: null,
          title: label,
          shell: shellId,
          text: `Starting ${label}…\n`,
          input: '',
          running: true,
          error: null,
        },
      ]);
      setActiveKey(key);
      try {
        const info = await backend.terminalOpen(cwd || null, shellId);
        if (closedRef.current) {
          // The folder changed or the panel closed while the shell was starting.
          void backend.terminalClose(info.id).catch(() => undefined);
          return;
        }
        sessionIds.current.add(info.id);
        setTabs((current) =>
          current.map((tab) =>
            tab.key === key
              ? {
                  ...tab,
                  sessionId: info.id,
                  title: `${label} · ${info.id.slice(-4)}`,
                  text: `${tab.text}${info.cwd}\n`,
                }
              : tab,
          ),
        );
      } catch (err) {
        setTabs((current) =>
          current.map((tab) =>
            tab.key === key
              ? { ...tab, running: false, error: terminalErrorMessage(err) }
              : tab,
          ),
        );
      }
    },
    [cwd],
  );

  // One fresh session per working folder; sessions are closed when the folder
  // changes or the panel unmounts. The Code workspace keeps this panel mounted
  // while other modules are shown, so shells survive navigation.
  useEffect(() => {
    if (backend.isDesktop === false || !cwd) return;
    closedRef.current = false;
    void openTab('cmd');
    return () => {
      closedRef.current = true;
      for (const id of sessionIds.current) {
        void backend.terminalClose(id).catch(() => undefined);
      }
      sessionIds.current.clear();
      setTabs([]);
      setActiveKey(null);
    };
  }, [cwd, openTab]);

  // Poll open sessions for new output.
  useEffect(() => {
    const timer = window.setInterval(() => {
      for (const tab of tabsRef.current) {
        if (!tab.sessionId) continue;
        void backend
          .terminalRead(tab.sessionId)
          .then((response) => {
            if (response.output || !response.running) {
              setTabs((current) =>
                current.map((item) =>
                  item.key === tab.key
                    ? {
                        ...item,
                        text: (item.text + response.output).slice(-200_000),
                        running: response.running,
                      }
                    : item,
                ),
              );
            }
          })
          .catch(() => undefined);
      }
    }, 320);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [tabs, activeKey]);

  const active = tabs.find((tab) => tab.key === activeKey) ?? null;

  const send = async () => {
    const tab = active;
    if (!tab || !tab.sessionId) return;
    const command = tab.input;
    if (!command.trim()) return;
    setTabs((current) =>
      current.map((item) =>
        item.key === tab.key
          ? { ...item, input: '', text: `${item.text}$ ${command}\n` }
          : item,
      ),
    );
    try {
      await backend.terminalWrite(tab.sessionId, `${command}\n`);
    } catch (err) {
      setTabs((current) =>
        current.map((item) =>
          item.key === tab.key ? { ...item, error: terminalErrorMessage(err) } : item,
        ),
      );
    }
    inputRef.current?.focus();
  };

  const closeTab = async (tab: TerminalTab) => {
    if (tab.sessionId) {
      sessionIds.current.delete(tab.sessionId);
      void backend.terminalClose(tab.sessionId).catch(() => undefined);
    }
    setTabs((current) => {
      const next = current.filter((item) => item.key !== tab.key);
      if (activeKey === tab.key) setActiveKey(next[next.length - 1]?.key ?? null);
      return next;
    });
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
          <select
            aria-label="Shell profile"
            value={shell}
            onChange={(event) => setShell(event.target.value)}
            disabled={backend.isDesktop === false}
          >
            {TERMINAL_SHELLS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <button
            className="btn ghost small"
            onClick={() => void openTab(shell)}
            disabled={backend.isDesktop === false || tabs.length >= 8}
          >
            New session
          </button>
        </div>
      </div>
      <div className="terminal-tabs" role="tablist" aria-label="Terminal sessions">
        {tabs.map((tab) => (
          <div
            key={tab.key}
            className={`terminal-tab${tab.key === activeKey ? ' is-active' : ''}${tab.running ? '' : ' is-ended'}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab.key === activeKey}
              className="terminal-tab-label"
              onClick={() => setActiveKey(tab.key)}
            >
              {tab.title}
            </button>
            <button
              type="button"
              aria-label={`Close ${tab.title}`}
              className="terminal-tab-close"
              onClick={() => void closeTab(tab)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="terminal-output" ref={scrollRef}>
        {!active && (
          <div className="muted small-text">
            {backend.isDesktop === false
              ? 'Terminal sessions are available in the HI desktop app.'
              : 'No session open. Choose a shell and press New session.'}
          </div>
        )}
        {active && <pre className="terminal-line out">{active.text}</pre>}
        {active?.error && <pre className="terminal-line err">{active.error}</pre>}
      </div>
      <div className="terminal-input-row">
        <span className="terminal-prompt">$</span>
        <input
          ref={inputRef}
          value={active?.input ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            setTabs((current) =>
              current.map((item) =>
                item.key === activeKey ? { ...item, input: value } : item,
              ),
            );
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void send();
          }}
          placeholder={
            !active
              ? 'No session open'
              : active.running
                ? 'Enter a command and press Enter'
                : 'This session has ended'
          }
          disabled={!active?.sessionId || !active.running}
          spellCheck={false}
        />
        <button
          className="btn small primary"
          onClick={() => void send()}
          disabled={!active?.sessionId || !active.running || !active.input.trim()}
        >
          Run
        </button>
        <button
          className="btn small ghost"
          onClick={() => active && void closeTab(active)}
          disabled={!active}
        >
          End session
        </button>
      </div>
    </div>
  );
}

/* Unified-diff parsing lives in lib/git-diff.ts so it can be unit-tested. */

function GitPanel({ path }: { path: string }) {
  const { prefs, notify } = useApp();
  const [info, setInfo] = useState<GitInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [branches, setBranches] = useState<string[]>([]);
  const [newBranch, setNewBranch] = useState('');
  const [stashes, setStashes] = useState<GitStashEntry[]>([]);
  const [stashMessage, setStashMessage] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');
  const [diff, setDiff] = useState<{ title: string; text: string; staged: boolean } | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState('');
  const [diffIndex, setDiffIndex] = useState(0);
  const dark = prefs.theme === 'obsidian' || prefs.theme === 'evening' || prefs.theme === 'night';
  const diffFiles = useMemo(() => parseUnifiedDiff(diff?.text || ''), [diff]);
  const shownDiff = diffFiles[Math.min(diffIndex, Math.max(0, diffFiles.length - 1))] || null;
  const hasConflicts = hasUnmergedChanges(info?.changes ?? []);

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError('');
    try {
      const [nextInfo, nextBranches, nextStashes] = await Promise.all([
        backend.gitInfo(path),
        backend.gitBranches(path).catch(() => [] as string[]),
        backend.gitStashList(path).catch(() => [] as GitStashEntry[]),
      ]);
      setInfo(nextInfo);
      setBranches(nextBranches);
      setStashes(nextStashes);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
    setDiff(null);
  }, [load]);

  const runAction = async (key: string, action: () => Promise<string>, done: (result: string) => void) => {
    if (busy) return;
    setBusy(key);
    try {
      const result = await action();
      done(result);
    } catch (err) {
      notify('error', 'Git action failed', String(err));
      // A failed merge/rebase can still leave conflicts in the working tree, so
      // reload the repository state before the user tries to recover.
      await load();
    } finally {
      setBusy('');
    }
  };

  const stageAll = () =>
    runAction(
      'stage',
      async () => {
        await backend.gitStageAll(path);
        return 'Staged all changes.';
      },
      async (result) => {
        notify('success', 'Changes staged', result);
        await load();
      },
    );

  const commit = () => {
    const text = message.trim();
    if (!text) {
      notify('error', 'Commit needs a message', 'Enter a short summary of the change.');
      return;
    }
    runAction(
      'commit',
      () => backend.gitCommit(path, text),
      async (line) => {
        setMessage('');
        setDiff(null);
        notify('success', 'Commit created', line || 'Committed.');
        await load();
      },
    );
  };

  const switchBranch = (name: string) => {
    if (!name || name === info?.branch) return;
    runAction(
      'branch',
      () => backend.gitSwitchBranch(path, name),
      async (current) => {
        notify('success', 'Branch switched', current);
        setDiff(null);
        await load();
      },
    );
  };

  const createBranch = () => {
    const name = newBranch.trim();
    if (!name) {
      notify('error', 'Branch needs a name', 'Enter a branch name first.');
      return;
    }
    runAction(
      'branch',
      () => backend.gitCreateBranch(path, name),
      async (current) => {
        setNewBranch('');
        setDiff(null);
        notify('success', 'Branch created', current);
        await load();
      },
    );
  };

  const showDiff = async (staged: boolean) => {
    setDiffLoading(true);
    setDiffError('');
    setDiffIndex(0);
    try {
      const text = await backend.gitDiff(path, staged);
      setDiff({
        title: staged ? 'Staged changes' : 'Working tree changes',
        text,
        staged,
      });
    } catch (err) {
      setDiffError(String(err));
      setDiff(null);
    } finally {
      setDiffLoading(false);
    }
  };

  const runMerge = (kind: 'merge' | 'rebase') =>
    runAction(
      kind,
      async () => {
        if (!mergeTarget) throw new Error('Choose a branch first.');
        const result =
          kind === 'merge'
            ? await backend.gitMerge(path, mergeTarget)
            : await backend.gitRebase(path, mergeTarget);
        return `${kind === 'merge' ? 'Merged' : 'Rebased onto'} ${mergeTarget}${result ? ` — ${result}` : ''}`;
      },
      async (result) => {
        setDiff(null);
        await load();
        notify('success', kind === 'merge' ? 'Merge finished' : 'Rebase finished', result);
      },
    );

  const abortIntegration = (kind: 'merge' | 'rebase') =>
    runAction(
      `abort-${kind}`,
      async () => {
        if (kind === 'merge') await backend.gitMergeAbort(path);
        else await backend.gitRebaseAbort(path);
        return kind === 'merge' ? 'Merge aborted.' : 'Rebase aborted.';
      },
      async (result) => {
        await load();
        notify('success', 'Recovered', result);
      },
    );

  const pushStash = () =>
    runAction(
      'stash',
      async () => {
        await backend.gitStashPush(path, stashMessage);
        setStashMessage('');
        setDiff(null);
        return 'Working changes stashed.';
      },
      async (result) => {
        await load();
        notify('success', 'Stashed', result);
      },
    );

  const stashAction = (reference: string, kind: 'apply' | 'pop' | 'drop') =>
    runAction(
      `stash-${kind}`,
      async () => {
        if (kind === 'apply') await backend.gitStashApply(path, reference);
        else if (kind === 'pop') await backend.gitStashPop(path, reference);
        else await backend.gitStashDrop(path, reference);
        return `Stash ${reference} ${kind === 'drop' ? 'dropped' : kind === 'apply' ? 'applied' : 'popped'}.`;
      },
      async (result) => {
        setDiff(null);
        await load();
        notify('success', 'Stash updated', result);
      },
    );

  const revertHunk = (file: FileDiff, hunk: DiffHunk) =>
    runAction(
      'revert',
      async () => {
        await backend.gitApplyPatch(path, hunkPatch(file, hunk), true);
        const text = await backend.gitDiff(path, false);
        setDiff({
          title: 'Working tree changes',
          text,
          staged: false,
        });
        const nextInfo = await backend.gitInfo(path);
        setInfo(nextInfo);
        return 'Hunk reverted in the working tree.';
      },
      (result) => notify('success', 'Hunk reverted', result),
    );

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
        <button className="btn ghost small" onClick={load} disabled={loading || !!busy}>
          <Icon name="refresh" size={13} /> {loading ? 'Reading…' : 'Refresh'}
        </button>
      </div>
      <div className="git-body">
        {error && <div className="error-card small">{error}</div>}
        {loading && !info && <div className="pane-message">Reading git status…</div>}
        {info && !info.isRepo && <div className="pane-message">This folder is not a Git repository.</div>}
        {info && info.isRepo && (
          <>
            <div className="git-branch-row">
              <label className="eyebrow" htmlFor="hi-git-branch">Branch</label>
              <select
                id="hi-git-branch"
                value={info.branch}
                onChange={(event) => switchBranch(event.target.value)}
                disabled={!!busy || backend.isDesktop === false}
              >
                {[...new Set([info.branch, ...branches].filter(Boolean))].map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                value={newBranch}
                onChange={(event) => setNewBranch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') createBranch();
                }}
                placeholder="New branch name"
                aria-label="New branch name"
                spellCheck={false}
              />
              <button className="btn ghost small" onClick={createBranch} disabled={!!busy || !newBranch.trim()}>
                {busy === 'branch' ? 'Working…' : 'New branch'}
              </button>
            </div>
            <div className="git-branch-row">
              <label className="eyebrow" htmlFor="hi-git-target">Integrate</label>
              <select
                id="hi-git-target"
                value={mergeTarget}
                onChange={(event) => setMergeTarget(event.target.value)}
                disabled={!!busy || backend.isDesktop === false}
              >
                <option value="">Choose branch…</option>
                {branches
                  .filter((name) => name !== info.branch)
                  .map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
              </select>
              <button
                className="btn ghost small"
                onClick={() => runMerge('merge')}
                disabled={!!busy || !mergeTarget}
              >
                {busy === 'merge' ? 'Merging…' : 'Merge into current'}
              </button>
              <button
                className="btn ghost small"
                onClick={() => runMerge('rebase')}
                disabled={!!busy || !mergeTarget}
              >
                {busy === 'rebase' ? 'Rebasing…' : 'Rebase onto'}
              </button>
              {hasConflicts && (
                <>
                  <button
                    className="btn ghost small"
                    onClick={() => abortIntegration('merge')}
                    disabled={!!busy}
                  >
                    Abort merge
                  </button>
                  <button
                    className="btn ghost small"
                    onClick={() => abortIntegration('rebase')}
                    disabled={!!busy}
                  >
                    Abort rebase
                  </button>
                </>
              )}
            </div>
            <div className="git-toolbar">
              <input
                className="grow"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commit();
                }}
                placeholder="Commit message"
                aria-label="Commit message"
              />
              <button className="btn ghost small" onClick={stageAll} disabled={!!busy || info.changes.length === 0}>
                {busy === 'stage' ? 'Staging…' : 'Stage all'}
              </button>
              <button className="btn primary small" onClick={commit} disabled={!!busy || !message.trim()}>
                {busy === 'commit' ? 'Committing…' : 'Commit'}
              </button>
              <button className="btn ghost small" onClick={() => showDiff(false)} disabled={diffLoading || info.changes.length === 0}>
                Working diff
              </button>
              <button className="btn ghost small" onClick={() => showDiff(true)} disabled={diffLoading}>
                Staged diff
              </button>
            </div>
            <div className="git-stash-row">
              <input
                value={stashMessage}
                onChange={(event) => setStashMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') pushStash();
                }}
                placeholder="Stash message (optional)"
                aria-label="Stash message"
              />
              <button
                className="btn ghost small"
                onClick={pushStash}
                disabled={!!busy || info.changes.length === 0}
              >
                {busy === 'stash' ? 'Stashing…' : 'Stash changes'}
              </button>
            </div>
            {stashes.length > 0 && (
              <div className="git-stashes">
                <div className="eyebrow">Stashes <span className="muted">({stashes.length})</span></div>
                <ul className="git-list">
                  {stashes.map((entry) => (
                    <li key={entry.reference}>
                      <span className="git-hash">{entry.reference}</span>
                      <span className="git-subject">{entry.message}</span>
                      <span className="toolbar-group">
                        <button
                          className="btn ghost small"
                          onClick={() => stashAction(entry.reference, 'apply')}
                          disabled={!!busy}
                        >
                          Apply
                        </button>
                        <button
                          className="btn ghost small"
                          onClick={() => stashAction(entry.reference, 'pop')}
                          disabled={!!busy}
                        >
                          Pop
                        </button>
                        <button
                          className="btn ghost small"
                          onClick={() => stashAction(entry.reference, 'drop')}
                          disabled={!!busy}
                        >
                          Drop
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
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
                  {info.commits.map((commitItem) => (
                    <li key={commitItem.hash}>
                      <span className="git-hash">{commitItem.hash}</span>
                      <span className="git-subject">{commitItem.subject}</span>
                      <span className="muted small-text">{commitItem.date}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {(diff || diffLoading || diffError) && (
              <div className="git-diff">
                <div className="git-diff-head">
                  <span className="eyebrow">
                    {diffLoading ? 'Loading diff…' : diff?.title || 'Diff'}
                    {diffFiles.length > 1 ? ` · ${diffFiles.length} files` : ''}
                  </span>
                  <div className="toolbar-group">
                    {diffFiles.length > 1 && (
                      <select
                        value={Math.min(diffIndex, diffFiles.length - 1)}
                        onChange={(event) => setDiffIndex(Number(event.target.value))}
                        aria-label="Diff file"
                      >
                        {diffFiles.map((file, index) => (
                          <option key={`${file.name}-${index}`} value={index}>
                            {file.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {diff && <span className="muted small-text">{shownDiff?.name}</span>}
                    <button className="btn ghost small" onClick={() => setDiff(null)}>
                      Close
                    </button>
                  </div>
                </div>
                {diffError && <div className="error-card small">{diffError}</div>}
                {diff && !shownDiff && <div className="muted small-text">No text changes to show.</div>}
                {shownDiff && (
                  <div className="git-diff-host">
                    <DiffEditor
                      original={shownDiff.original}
                      modified={shownDiff.modified}
                      language={languageFromPath(shownDiff.name)}
                      dark={dark}
                      fontSize={prefs.fontSize}
                    />
                  </div>
                )}
                {shownDiff && diff && !diff.staged && shownDiff.hunks.length > 0 && (
                  <div className="git-hunks">
                    {shownDiff.hunks.map((hunk, index) => (
                      <div className="git-hunk-row" key={`${hunk.header}-${index}`}>
                        <code className="git-hunk-title">{hunk.header}</code>
                        <button
                          className="btn ghost small"
                          onClick={() => revertHunk(shownDiff, hunk)}
                          disabled={!!busy}
                        >
                          {busy === 'revert' ? 'Reverting…' : 'Revert hunk'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
