import React, { useMemo, useRef, useState } from 'react';
import {
  Files,
  Search,
  GitBranch,
  Play,
  Blocks,
  Settings,
  ChevronRight,
  ChevronDown,
  FilePlus,
  Trash2,
  X,
  Columns2,
  Terminal as TerminalIcon,
  AlertTriangle,
  CheckCircle2,
  Save,
  RotateCcw,
  Folder,
  FolderOpen,
  FileCode2,
  FileJson,
  FileText,
  Database,
  PanelBottom,
  PanelLeft,
  Check,
  Replace,
  Command,
  Bug,
  Star,
  Download,
  Globe,
  RefreshCw,
  FlaskConical,
  Send,
  Container,
  Sparkles,
} from 'lucide-react';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';
import { predictCodeGhostLine } from '../../utils/dynamicSketchEngine';
import { INITIAL_CODE_FILES, INITIAL_EXTENSIONS, type CodeFile } from './vfsSeed';
import { tokenizeLine, TOKEN_COLORS } from '../../utils/syntaxHighlight';

type ActivityTab = 'explorer' | 'search' | 'git' | 'debug' | 'extensions' | 'api' | 'database' | 'testing' | 'devops' | 'settings';
type BottomTab = 'problems' | 'output' | 'debug-console' | 'terminal';

interface TerminalLine {
  type: 'cmd' | 'out' | 'err';
  text: string;
}

function getFileIcon(lang: CodeFile['language']) {
  if (lang === 'json') return <FileJson className="h-3.5 w-3.5 text-[#f5b942] shrink-0" />;
  if (lang === 'sql') return <Database className="h-3.5 w-3.5 text-[#4fc1ff] shrink-0" />;
  if (lang === 'markdown') return <FileText className="h-3.5 w-3.5 text-[#519aba] shrink-0" />;
  return <FileCode2 className="h-3.5 w-3.5 text-[#3178c6] shrink-0" />;
}

export const HiCodeWorkspace: React.FC = () => {
  const [files, setFiles] = useState<CodeFile[]>(INITIAL_CODE_FILES);
  const [openTabs, setOpenTabs] = useState<string[]>([
    'telemetry-gateway',
    'auth-middleware',
    'schema-sql',
    'package-json',
  ]);
  const [activeFileId, setActiveFileId] = useState<string>('telemetry-gateway');
  const [splitView, setSplitView] = useState(false);
  const [secondaryFileId, setSecondaryFileId] = useState<string>('auth-middleware');

  const [activity, setActivity] = useState<ActivityTab>('explorer');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>('terminal');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');

  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    'src/core': true,
    'src/db': true,
    'src/config': true,
  });

  // Search & Replace
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [findTerm, setFindTerm] = useState('');

  // Git & Diff view
  const [commitMessage, setCommitMessage] = useState('');
  const [diffFileId, setDiffFileId] = useState<string | null>(null);
  const [commits, setCommits] = useState<Array<{ hash: string; message: string; author: string; time: string }>>([
    { hash: 'a4f92c1', message: 'Add flush batch cap to telemetry gateway', author: 'E. Kibz', time: '2 hrs ago' },
    { hash: '7d13b08', message: 'Add revision index on project schema', author: 'R. Patel', time: 'Yesterday' },
    { hash: '3e8a112', message: 'Enforce role-based scope check in middleware', author: 'E. Kibz', time: '3 days ago' },
  ]);

  // Debug
  const [breakpoints, setBreakpoints] = useState<number[]>([22, 30]);
  const [selectedLaunchConfig, setSelectedLaunchConfig] = useState('Attach Telemetry Gateway');
  const [debugActive, setDebugActive] = useState(false);
  const [debugLogs, setDebugLogs] = useState<string[]>([
    'Debugger attached to hi-platform-core workspace.',
    'Ready to start launch configuration.',
  ]);

  // Extensions
  const [extensions, setExtensions] = useState(INITIAL_EXTENSIONS);

  // Settings
  const [fontSize, setFontSize] = useState(13);
  const [tabSize, setTabSize] = useState(2);
  const [wordWrap, setWordWrap] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [compactDensity, setCompactDensity] = useState(false);

  // VS Code 1.15x Smart Diff & Integrated Browser
  const [diffLayout, setDiffLayout] = useState<'side-by-side' | 'inline'>('side-by-side');
  const [browserPreviewOpen, setBrowserPreviewOpen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState('http://localhost:3000/health');
  const [submoduleSyncTime, setSubmoduleSyncTime] = useState('Synced 4m ago');

  // Cursor & scroll sync
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Terminal
  const [terminalInput, setTerminalInput] = useState('');
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([
    { type: 'out', text: 'Hi Code Integrated Terminal · bash 5.2' },
    { type: 'out', text: 'Workspace: /workspace/hi-platform-core (branch: main)' },
    { type: 'out', text: 'Type "help" for available commands.' },
  ]);

  // Inline new file
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [ghostAltIdx, setGhostAltIdx] = useState(0);
  const [ghostDismissed, setGhostDismissed] = useState(false);
  const [apiMethod, setApiMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  const [apiUrl, setApiUrl] = useState('https://api.local/v1/telemetry/health');
  const [apiSubTab, setApiSubTab] = useState<'headers' | 'body' | 'auth'>('headers');
  const [apiHeaders, setApiHeaders] = useState('Accept: application/json\nX-HI-Env: staging');
  const [apiBody, setApiBody] = useState('{\n  "node": "edge-eu-1",\n  "intervalMs": 1000\n}');
  const [apiToken, setApiToken] = useState('demo-bearer-token-preview');
  const [apiStatus, setApiStatus] = useState<string | null>('200 OK · 14 ms · JSON');
  const [apiResponseBody, setApiResponseBody] = useState('{\n  "ok": true,\n  "node": "edge-eu-1",\n  "uptime": "99.96%"\n}');
  const [apiHistory, setApiHistory] = useState<Array<{ method: string; url: string; status: string; time: string }>>([
    { method: 'GET', url: '/v1/telemetry/health', status: '200', time: '14:02' },
    { method: 'POST', url: '/v1/auth/verify', status: '200', time: '13:55' },
  ]);
  const [selectedTable, setSelectedTable] = useState<'telemetry_events' | 'users' | 'workspaces'>('telemetry_events');
  const [sqlQuery, setSqlQuery] = useState('SELECT id, node, status FROM telemetry_events LIMIT 5;');
  const [sqlMeta, setSqlMeta] = useState('3 rows · 2.1 ms (simulated)');
  const [sqlResultRows, setSqlResultRows] = useState<Array<Record<string, string>>>([
    { id: '1', node: 'edge-eu-1', status: 'ONLINE' },
    { id: '2', node: 'edge-us-4', status: 'ONLINE' },
    { id: '3', node: 'cad-gpu-2', status: 'BUSY' },
  ]);
  const [testProfile, setTestProfile] = useState<'all' | 'unit' | 'integration' | 'e2e'>('all');
  const [testFilter, setTestFilter] = useState<'all' | 'pass' | 'fail'>('all');
  const [testSuites, setTestSuites] = useState<Array<{ id: string; name: string; profile: 'unit' | 'integration' | 'e2e'; cov: number; status: 'idle' | 'pass' | 'fail'; ms: number }>>([
    { id: 't1', name: 'telemetry.spec.ts', profile: 'unit', cov: 94, status: 'pass', ms: 42 },
    { id: 't2', name: 'auth.middleware.spec.ts', profile: 'integration', cov: 98, status: 'pass', ms: 118 },
    { id: 't3', name: 'cadParser.test.ts', profile: 'unit', cov: 100, status: 'pass', ms: 19 },
    { id: 't4', name: 'structuralMath.test.ts', profile: 'unit', cov: 96, status: 'pass', ms: 31 },
    { id: 't5', name: 'workspace.smoke.e2e.ts', profile: 'e2e', cov: 84, status: 'fail', ms: 840 },
  ]);
  const [containers, setContainers] = useState<Array<{ id: string; name: string; port: string; status: 'Running' | 'Stopped' | 'Standby' }>>([
    { id: 'c1', name: 'hi-api-gateway', port: ':3000', status: 'Running' },
    { id: 'c2', name: 'hi-postgres-16', port: ':5432', status: 'Running' },
    { id: 'c3', name: 'hf-inference-local', port: 'GPU', status: 'Standby' },
  ]);
  const [pipelineStages, setPipelineStages] = useState<Array<{ name: string; status: 'Passed' | 'Running' | 'Queued'; dur: string }>>([
    { name: 'Build', status: 'Passed', dur: '28s' },
    { name: 'Lint', status: 'Passed', dur: '11s' },
    { name: 'Test', status: 'Passed', dur: '44s' },
    { name: 'Deploy', status: 'Passed', dur: '19s' },
  ]);

  const activeFile = files.find((f) => f.id === activeFileId) ?? files[0];
  const secondaryFile = files.find((f) => f.id === secondaryFileId) ?? files[1] ?? files[0];
  const diffFile = diffFileId ? files.find((f) => f.id === diffFileId) ?? null : null;
  const codeGhost = predictCodeGhostLine(activeFile.name, activeFile.content);
  const activeCodeGhost =
    ghostAltIdx === 0 ? codeGhost.ghostText : codeGhost.alternates[(ghostAltIdx - 1) % codeGhost.alternates.length];

  const modifiedFiles = useMemo(
    () => files.filter((f) => f.content !== f.savedContent),
    [files]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const matches: Array<{ file: CodeFile; line: number; text: string }> = [];
    for (const file of files) {
      file.content.split('\n').forEach((lineText, idx) => {
        if (lineText.toLowerCase().includes(q)) {
          matches.push({ file, line: idx + 1, text: lineText.trim() });
        }
      });
    }
    return matches;
  }, [files, searchQuery]);

  const outlineSymbols = useMemo(() => {
    if (!activeFile) return [];
    const syms: Array<{ name: string; kind: string; line: number }> = [];
    activeFile.content.split('\n').forEach((ln, i) => {
      const mClass = /class\s+([A-Za-z0-9_]+)/.exec(ln);
      const mIface = /interface\s+([A-Za-z0-9_]+)/.exec(ln);
      const mFn = /(?:function\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\([^)]*\)\s*(?::\s*[^{]+)?\{/.exec(ln);
      if (mClass) syms.push({ name: mClass[1], kind: 'class', line: i + 1 });
      else if (mIface) syms.push({ name: mIface[1], kind: 'interface', line: i + 1 });
      else if (mFn && !['if', 'for', 'while', 'switch', 'catch'].includes(mFn[1])) {
        syms.push({ name: `${mFn[1]}()`, kind: 'method', line: i + 1 });
      }
    });
    return syms;
  }, [activeFile]);

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2400);
  };

  const openFile = (id: string) => {
    setDiffFileId(null);
    setBrowserPreviewOpen(false);
    setActiveFileId(id);
    if (!openTabs.includes(id)) setOpenTabs((prev) => [...prev, id]);
  };

  const jumpToLine = (lineNum: number, fileId?: string) => {
    if (fileId && fileId !== activeFileId) openFile(fileId);
    setDiffFileId(null);
    setBrowserPreviewOpen(false);
    setCursorPos({ line: lineNum, col: 1 });
    showToast(`Jumped to line ${lineNum}`);
  };

  const closeTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextTabs = openTabs.filter((t) => t !== id);
    setOpenTabs(nextTabs);
    if (activeFileId === id && nextTabs.length > 0) {
      setActiveFileId(nextTabs[nextTabs.length - 1]);
    }
  };

  const updateFileContent = (id: string, content: string) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, content } : f)));
  };

  const saveActiveFile = () => {
    if (!activeFile) return;
    setFiles((prev) =>
      prev.map((f) => (f.id === activeFile.id ? { ...f, savedContent: f.content } : f))
    );
    showToast(`Saved ${activeFile.name}`);
  };

  const formatActiveFile = () => {
    if (!activeFile) return;
    const formatted = activeFile.content
      .split('\n')
      .map((l) => l.replace(/\s+$/, ''))
      .join('\n');
    updateFileContent(activeFile.id, formatted);
    showToast(`Formatted ${activeFile.name} (Prettier)`);
  };

  const revertActiveFile = () => {
    if (!activeFile) return;
    setFiles((prev) =>
      prev.map((f) => (f.id === activeFile.id ? { ...f, content: f.savedContent } : f))
    );
    showToast(`Reverted ${activeFile.name}`);
  };

  const replaceAllInWorkspace = () => {
    if (!searchQuery.trim()) return;
    let count = 0;
    const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    setFiles((prev) =>
      prev.map((f) => {
        const matches = f.content.match(re);
        if (!matches) return f;
        count += matches.length;
        return { ...f, content: f.content.replace(re, replaceQuery) };
      })
    );
    showToast(`Replaced ${count} occurrence(s)`);
  };

  const createNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFileName.trim();
    if (!clean) return;
    const ext = clean.split('.').pop()?.toLowerCase();
    const language: CodeFile['language'] =
      ext === 'json' ? 'json' : ext === 'sql' ? 'sql' : ext === 'md' ? 'markdown' : ext === 'css' ? 'css' : 'typescript';
    const id = `file-${Date.now()}`;
    const newFile: CodeFile = {
      id,
      path: `src/core/${clean}`,
      name: clean,
      folder: 'src/core',
      language,
      content: `// ${clean}\nexport function main(): void {\n  \n}\n`,
      savedContent: '',
    };
    setFiles((prev) => [...prev, newFile]);
    setOpenTabs((prev) => [...prev, id]);
    setActiveFileId(id);
    setNewFileName('');
    setCreatingFile(false);
    showToast(`Created ${clean}`);
  };

  const deleteFile = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (files.length <= 1) return;
    const remaining = files.filter((f) => f.id !== id);
    setFiles(remaining);
    setOpenTabs((prev) => prev.filter((t) => t !== id));
    if (activeFileId === id) setActiveFileId(remaining[0].id);
  };

  const handleCursorUpdate = (el: HTMLTextAreaElement) => {
    const uptoCursor = el.value.slice(0, el.selectionStart);
    const lines = uptoCursor.split('\n');
    setCursorPos({ line: lines.length, col: lines[lines.length - 1].length + 1 });
  };

  const handleCommit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMessage.trim() || modifiedFiles.length === 0) return;
    const hash = Math.random().toString(16).slice(2, 9);
    setCommits((prev) => [{ hash, message: commitMessage.trim(), author: 'E. Kibz', time: 'Just now' }, ...prev]);
    setFiles((prev) => prev.map((f) => ({ ...f, savedContent: f.content })));
    setCommitMessage('');
    setDiffFileId(null);
    showToast(`Committed ${hash}`);
  };

  const runDebugConfig = () => {
    setDebugActive(true);
    setBottomOpen(true);
    setBottomTab('debug-console');
    setDebugLogs((prev) => [
      ...prev,
      `[${new Date().toLocaleTimeString()}] Launching "${selectedLaunchConfig}"...`,
      `Breakpoints bound: ${breakpoints.map((b) => `${activeFile?.name}:${b}`).join(', ') || 'none'}`,
      `Process paused at ${activeFile?.name}:22 — inspect locals in Run & Debug panel.`,
    ]);
  };

  const runTerminalCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = terminalInput.trim();
    if (!raw) return;
    setTerminalInput('');
    const parts = raw.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ');
    const push = (out: TerminalLine[]) =>
      setTerminalLines((prev) => [...prev, { type: 'cmd', text: `$ ${raw}` }, ...out]);

    if (cmd === 'clear') { setTerminalLines([]); return; }
    if (cmd === 'help') {
      push([{ type: 'out', text: 'Commands: help, ls, pwd, cat <file>, git status, git log, npm test, npm run build, date, echo <text>, clear' }]);
      return;
    }
    if (cmd === 'pwd') { push([{ type: 'out', text: '/workspace/hi-platform-core' }]); return; }
    if (cmd === 'ls') { push([{ type: 'out', text: files.map((f) => f.path).join('   ') }]); return; }
    if (cmd === 'cat') {
      const t = files.find((f) => f.name.toLowerCase() === arg.toLowerCase() || f.path.toLowerCase() === arg.toLowerCase());
      push(t ? [{ type: 'out', text: t.content.trimEnd() }] : [{ type: 'err', text: `cat: ${arg}: No such file` }]);
      return;
    }
    if (cmd === 'git' && arg === 'status') {
      push([{ type: 'out', text: modifiedFiles.length === 0 ? 'On branch main\nnothing to commit, working tree clean' : `On branch main\nChanges not staged:\n${modifiedFiles.map((f) => `  modified: ${f.path}`).join('\n')}` }]);
      return;
    }
    if (cmd === 'git' && arg === 'log') {
      push([{ type: 'out', text: commits.map((c) => `${c.hash} ${c.message} (${c.author}, ${c.time})`).join('\n') }]);
      return;
    }
    if (raw === 'npm test') {
      push([{ type: 'out', text: '> node --test dist/**/*.test.js\n✔ TelemetryGateway flushes batches (3.2ms)\n✔ AuthMiddleware enforces scope (1.1ms)\nTests: 2 passed, 0 failed' }]);
      return;
    }
    if (raw === 'npm run build') {
      push([{ type: 'out', text: '> tsc -p src/config/tsconfig.json\nCompiled 4 files with 0 errors.' }]);
      return;
    }
    if (cmd === 'date') { push([{ type: 'out', text: new Date().toString() }]); return; }
    if (cmd === 'echo') { push([{ type: 'out', text: arg }]); return; }
    push([{ type: 'err', text: `bash: ${cmd}: command not found` }]);
  };

  const toggleBreakpoint = (ln: number) => {
    setBreakpoints((prev) => (prev.includes(ln) ? prev.filter((l) => l !== ln) : [...prev, ln].sort((a, b) => a - b)));
  };

  const codeLines = activeFile ? activeFile.content.split('\n') : [];
  const folders = ['src/core', 'src/db', 'src/config'];
  const rootFiles = files.filter((f) => f.folder === '');

  const commandPaletteItems = [
    { label: 'File: Save Active File', shortcut: 'Ctrl+S', action: saveActiveFile },
    { label: 'File: New File', shortcut: 'Ctrl+N', action: () => { setActivity('explorer'); setSidebarOpen(true); setCreatingFile(true); } },
    { label: 'Format Document (Prettier)', shortcut: 'Shift+Alt+F', action: formatActiveFile },
    { label: 'View: Toggle Primary Side Bar', shortcut: 'Ctrl+B', action: () => setSidebarOpen((s) => !s) },
    { label: 'View: Toggle Terminal Panel', shortcut: 'Ctrl+`', action: () => setBottomOpen((b) => !b) },
    { label: 'View: Split Editor Right', shortcut: 'Ctrl+\\', action: () => setSplitView((v) => !v) },
    { label: 'View: Toggle Integrated Browser Preview', shortcut: '', action: () => setBrowserPreviewOpen((b) => !b) },
    { label: 'View: Toggle Compact Layout Density', shortcut: '', action: () => setCompactDensity((d) => !d) },
    { label: 'Git: Toggle Diff Layout (Side by Side / Inline)', shortcut: '', action: () => setDiffLayout((l) => (l === 'side-by-side' ? 'inline' : 'side-by-side')) },
    { label: 'Edit: Find in Active File', shortcut: 'Ctrl+F', action: () => setShowFindBar((f) => !f) },
    { label: 'Debug: Start Debugging', shortcut: 'F5', action: runDebugConfig },
    ...files.map((f) => ({ label: `Open File: ${f.path}`, shortcut: '', action: () => openFile(f.id) })),
  ].filter((c) => c.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  const diffRows = useMemo(() => {
    if (!diffFile) return [];
    const oldLines = diffFile.savedContent.split('\n');
    const newLines = diffFile.content.split('\n');
    const maxLen = Math.max(oldLines.length, newLines.length);
    const out: Array<{ num: number; kind: 'same' | 'del' | 'add'; oldText: string; newText: string }> = [];
    for (let i = 0; i < maxLen; i++) {
      const o = oldLines[i] ?? '';
      const n = newLines[i] ?? '';
      if (o === n) out.push({ num: i + 1, kind: 'same', oldText: o, newText: n });
      else out.push({ num: i + 1, kind: o && !n ? 'del' : 'add', oldText: o, newText: n });
    }
    return out;
  }, [diffFile]);

  const menuItems: Record<string, Array<{ label: string; action: () => void }>> = {
    File: [
      { label: 'New File...', action: () => { setActivity('explorer'); setSidebarOpen(true); setCreatingFile(true); } },
      { label: 'Save', action: saveActiveFile },
      { label: 'Revert File', action: revertActiveFile },
    ],
    Edit: [
      { label: 'Find', action: () => setShowFindBar((s) => !s) },
      { label: 'Find in Files', action: () => { setActivity('search'); setSidebarOpen(true); } },
      { label: 'Format Document', action: formatActiveFile },
      { label: 'Toggle Word Wrap', action: () => setWordWrap((w) => !w) },
    ],
    View: [
      { label: 'Command Palette...', action: () => setPaletteOpen(true) },
      { label: 'Toggle Side Bar', action: () => setSidebarOpen((s) => !s) },
      { label: 'Toggle Panel', action: () => setBottomOpen((b) => !b) },
      { label: 'Split Editor Right', action: () => setSplitView((v) => !v) },
      { label: 'Toggle Integrated Browser', action: () => setBrowserPreviewOpen((b) => !b) },
      { label: 'Toggle Compact Density', action: () => setCompactDensity((d) => !d) },
      { label: 'Toggle Minimap', action: () => setShowMinimap((m) => !m) },
    ],
    Go: files.map((f) => ({ label: f.path, action: () => openFile(f.id) })),
    Run: [
      { label: 'Start Debugging (F5)', action: runDebugConfig },
      { label: 'Stop Debugging', action: () => setDebugActive(false) },
    ],
    Terminal: [
      { label: 'New Terminal', action: () => { setBottomOpen(true); setBottomTab('terminal'); } },
      { label: 'Clear Terminal', action: () => setTerminalLines([]) },
    ],
  };

  return (
    <div
      className="h-full flex flex-col bg-[#1e1e1e] text-[#cccccc] select-none overflow-hidden font-sans"
      onClick={() => openMenu && setOpenMenu(null)}
    >
      {/* Authentic VS Code Title & Menu Bar */}
      <div className="h-8 bg-[#0c1425] border-b border-[#1c2f52] flex items-center justify-between px-2.5 text-xs shrink-0">
        <div className="flex items-center gap-0.5">
          {Object.keys(menuItems).map((menu) => (
            <div key={menu} className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenu(openMenu === menu ? null : menu);
                }}
                className={`px-2 py-1 rounded text-[#cccccc] hover:bg-[#454546] transition-colors whitespace-nowrap ${
                  openMenu === menu ? 'bg-[#454546]' : ''
                }`}
              >
                {menu}
              </button>
              {openMenu === menu && (
                <div className="absolute left-0 top-full mt-0.5 z-50 min-w-[200px] rounded bg-[#252526] border border-[#454545] py-1 shadow-2xl">
                  {menuItems[menu].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => { item.action(); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 text-xs text-[#cccccc] hover:bg-[#094771] hover:text-white truncate"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Center Command Search Box (Authentic modern VS Code) */}
        <button
          type="button"
          onClick={() => { setPaletteQuery(''); setPaletteOpen(true); }}
          className="hidden md:flex items-center gap-2 px-10 py-0.5 rounded bg-[#252526] border border-[#454545] hover:bg-[#2d2d30] text-[11px] text-[#9d9d9d]"
        >
          <Command className="h-3 w-3" />
          <span>hi-platform-core — Search commands & files</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            aria-label="Toggle primary side bar"
            className={`p-1 rounded hover:bg-[#454546] ${sidebarOpen ? 'text-white' : 'text-[#858585]'}`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setBottomOpen((b) => !b)}
            aria-label="Toggle bottom panel"
            className={`p-1 rounded hover:bg-[#454546] ${bottomOpen ? 'text-white' : 'text-[#858585]'}`}
          >
            <PanelBottom className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Middle Area */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Activity Bar */}
        <aside aria-label="IDE activity bar" className="w-12 bg-[#0a1120] border-r border-[#1c2f52] flex flex-col items-center justify-between py-1 shrink-0">
          <div className="flex flex-col items-center gap-0.5 w-full">
            {(
              [
                { id: 'explorer', icon: Files, label: 'Explorer' },
                { id: 'search', icon: Search, label: 'Search' },
                { id: 'git', icon: GitBranch, label: 'Source Control' },
                { id: 'debug', icon: Bug, label: 'Run and Debug' },
                { id: 'testing', icon: FlaskConical, label: 'Test Explorer' },
                { id: 'api', icon: Send, label: 'API Client' },
                { id: 'database', icon: Database, label: 'SQL Explorer' },
                { id: 'devops', icon: Container, label: 'Containers & CI/CD' },
                { id: 'extensions', icon: Blocks, label: 'Extensions' },
              ] as const
            ).map(({ id, icon: Icon, label }) => {
              const active = activity === id && sidebarOpen;
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    if (activity === id && sidebarOpen) setSidebarOpen(false);
                    else { setActivity(id); setSidebarOpen(true); }
                  }}
                  className={`relative w-full h-11 flex items-center justify-center transition-colors border-l-2 ${
                    active
                      ? 'text-white border-white bg-[#2c2c2c]'
                      : 'text-[#858585] border-transparent hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {id === 'git' && modifiedFiles.length > 0 && (
                    <span className="absolute right-1.5 bottom-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#007acc] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {modifiedFiles.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="Editor Settings"
            title="Settings"
            onClick={() => { setActivity('settings'); setSidebarOpen(true); }}
            className={`w-full h-11 flex items-center justify-center border-l-2 ${
              activity === 'settings' && sidebarOpen ? 'text-white border-white' : 'text-[#858585] border-transparent hover:text-white'
            }`}
          >
            <Settings className="h-5 w-5" />
          </button>
        </aside>

        {/* Side Bar */}
        {sidebarOpen && (
          <aside className="w-60 bg-[#252526] border-r border-[#1a1a1a] flex flex-col min-h-0 shrink-0 hidden sm:flex">
            <div className="h-8 px-3 flex items-center justify-between text-[11px] font-semibold tracking-wider text-[#bbbbbb] border-b border-[#1e1e1e]">
              <span>
                {activity === 'explorer' && 'EXPLORER'}
                {activity === 'search' && 'SEARCH'}
                {activity === 'git' && 'SOURCE CONTROL'}
                {activity === 'debug' && 'RUN AND DEBUG'}
                {activity === 'testing' && 'TEST EXPLORER'}
                {activity === 'api' && 'API CLIENT'}
                {activity === 'database' && 'SQL EXPLORER'}
                {activity === 'devops' && 'CONTAINERS & CI/CD'}
                {activity === 'extensions' && 'EXTENSIONS'}
                {activity === 'settings' && 'SETTINGS'}
              </span>
              {activity === 'explorer' && (
                <button
                  type="button"
                  onClick={() => setCreatingFile(true)}
                  aria-label="New file"
                  className="p-1 rounded hover:bg-[#37373d] text-[#cccccc]"
                >
                  <FilePlus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto text-xs flex flex-col">
              {activity === 'explorer' && (
                <>
                  <div className="py-1 flex-1">
                    <div className="px-2 py-1 text-[11px] font-bold text-[#e2e2e2] flex items-center gap-1">
                      <ChevronDown className="h-3.5 w-3.5" />
                      HI-PLATFORM-CORE
                    </div>

                    {creatingFile && (
                      <form onSubmit={createNewFile} className="px-3 py-1">
                        <input
                          type="text"
                          autoFocus
                          value={newFileName}
                          onChange={(e) => setNewFileName(e.target.value)}
                          onBlur={() => setCreatingFile(false)}
                          placeholder="service.ts"
                          aria-label="New file name"
                          className="w-full px-2 py-1 bg-[#3c3c3c] border border-[#007acc] text-white text-xs rounded-sm focus:outline-none"
                        />
                      </form>
                    )}

                    {folders.map((folder) => {
                      const folderFiles = files.filter((f) => f.folder === folder);
                      const open = expandedFolders[folder] ?? true;
                      return (
                        <div key={folder}>
                          <button
                            type="button"
                            onClick={() => setExpandedFolders((prev) => ({ ...prev, [folder]: !open }))}
                            className="w-full flex items-center gap-1.5 px-3 py-0.5 hover:bg-[#2a2d2e] text-left text-[#cccccc]"
                          >
                            {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                            {open ? <FolderOpen className="h-3.5 w-3.5 text-[#c09553] shrink-0" /> : <Folder className="h-3.5 w-3.5 text-[#c09553] shrink-0" />}
                            <span className="truncate">{folder}</span>
                          </button>
                          {open && folderFiles.map((file) => {
                            const dirty = file.content !== file.savedContent;
                            const isActive = file.id === activeFileId && !diffFileId;
                            return (
                              <div
                                key={file.id}
                                className={`group flex items-center justify-between pr-2 pl-7 py-0.5 cursor-pointer ${
                                  isActive ? 'bg-[#04395e] text-white' : 'hover:bg-[#2a2d2e] text-[#cccccc]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openFile(file.id)}
                                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                                >
                                  {getFileIcon(file.language)}
                                  <span className={`truncate ${dirty ? 'text-[#e2c08d]' : ''}`}>{file.name}</span>
                                  {dirty && <span className="text-[#e2c08d] font-bold ml-auto">M</span>}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => deleteFile(file.id, e)}
                                  aria-label={`Delete ${file.name}`}
                                  className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-red-400"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}

                    <div className="mt-1">
                      {rootFiles.map((file) => {
                        const dirty = file.content !== file.savedContent;
                        const isActive = file.id === activeFileId && !diffFileId;
                        return (
                          <button
                            key={file.id}
                            type="button"
                            onClick={() => openFile(file.id)}
                            className={`w-full flex items-center gap-1.5 px-4 py-0.5 text-left ${
                              isActive ? 'bg-[#04395e] text-white' : 'hover:bg-[#2a2d2e] text-[#cccccc]'
                            }`}
                          >
                            {getFileIcon(file.language)}
                            <span className="truncate">{file.name}</span>
                            {dirty && <span className="text-[#e2c08d] font-bold ml-auto">M</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Outline Section */}
                  <div className="border-t border-[#333333] p-2">
                    <div className="text-[11px] font-bold text-[#bbbbbb] mb-1">OUTLINE</div>
                    {outlineSymbols.length === 0 ? (
                      <div className="text-[11px] text-[#777777]">No symbols in active file.</div>
                    ) : (
                      <div className="space-y-0.5 max-h-32 overflow-y-auto">
                        {outlineSymbols.map((s) => (
                          <button
                            key={`${s.name}-${s.line}`}
                            type="button"
                            onClick={() => jumpToLine(s.line)}
                            className="w-full flex items-center justify-between px-1 py-0.5 hover:bg-[#2a2d2e] rounded-sm text-[11px] text-left"
                          >
                            <span className={s.kind === 'class' || s.kind === 'interface' ? 'text-[#4ec9b0]' : 'text-[#dcdcaa]'}>
                              {s.name}
                            </span>
                            <span className="font-mono text-[#6e7681]">:{s.line}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {activity === 'search' && (
                <div className="p-2.5 space-y-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search across files..."
                    aria-label="Search across workspace files"
                    className="w-full px-2 py-1 bg-[#3c3c3c] border border-[#555] focus:border-[#007acc] text-white rounded-sm text-xs focus:outline-none"
                  />
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={replaceQuery}
                      onChange={(e) => setReplaceQuery(e.target.value)}
                      placeholder="Replace..."
                      aria-label="Replace text"
                      className="flex-1 min-w-0 px-2 py-1 bg-[#3c3c3c] border border-[#555] focus:border-[#007acc] text-white rounded-sm text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={replaceAllInWorkspace}
                      title="Replace All"
                      className="px-2 bg-[#3c3c3c] hover:bg-[#4e4e4e] rounded-sm text-white"
                    >
                      <Replace className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-[11px] text-[#9d9d9d] tabular-nums">
                    {searchQuery.trim() ? `${searchResults.length} result(s)` : 'Type a symbol to search'}
                  </div>
                  <div className="space-y-1">
                    {searchResults.map((res, idx) => (
                      <button
                        key={`${res.file.id}-${res.line}-${idx}`}
                        type="button"
                        onClick={() => openFile(res.file.id)}
                        className="w-full text-left px-2 py-1 rounded hover:bg-[#2a2d2e]"
                      >
                        <div className="text-[11px] text-[#e2e2e2] font-medium flex justify-between">
                          <span>{res.file.name}</span>
                          <span className="text-[#858585] font-mono">:{res.line}</span>
                        </div>
                        <div className="text-[11px] text-[#9d9d9d] font-mono truncate">{res.text}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activity === 'git' && (
                <div className="p-2.5 space-y-3">
                  <form onSubmit={handleCommit} className="space-y-2">
                    <textarea
                      rows={2}
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      placeholder="Message (Ctrl+Enter to commit on main)"
                      aria-label="Git commit message"
                      className="w-full px-2 py-1.5 bg-[#3c3c3c] border border-[#555] focus:border-[#007acc] text-white rounded-sm text-xs focus:outline-none resize-none"
                    />
                    <button
                      type="submit"
                      disabled={modifiedFiles.length === 0 || !commitMessage.trim()}
                      className="w-full py-1.5 bg-[#0e639c] hover:bg-[#1177bb] disabled:opacity-40 text-white font-medium rounded-sm text-xs"
                    >
                      Commit ({modifiedFiles.length})
                    </button>
                  </form>

                  <div>
                    <div className="text-[11px] font-bold text-[#9d9d9d] mb-1">CHANGES ({modifiedFiles.length})</div>
                    {modifiedFiles.length === 0 ? (
                      <div className="text-[11px] text-[#858585]">No unstaged changes.</div>
                    ) : (
                      modifiedFiles.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setDiffFileId(f.id)}
                          className={`w-full flex items-center justify-between px-2 py-1 rounded-sm text-left ${
                            diffFileId === f.id ? 'bg-[#04395e] text-white' : 'hover:bg-[#2a2d2e]'
                          }`}
                        >
                          <span className="truncate">{f.name}</span>
                          <span className="text-[#e2c08d] font-mono text-[10px]">M</span>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#333333]">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-bold text-[#9d9d9d]">SUBMODULES</span>
                      <button
                        type="button"
                        onClick={() => { setSubmoduleSyncTime('Synced just now'); showToast('Synced git submodules'); }}
                        className="text-[10px] text-[#4fc1ff] hover:underline flex items-center gap-0.5"
                      >
                        <RefreshCw className="h-2.5 w-2.5" /> Sync
                      </button>
                    </div>
                    <div className="text-[11px] space-y-1">
                      <div className="flex items-center justify-between px-1.5 py-1 rounded bg-[#1e1e1e]">
                        <span className="font-mono text-[#cccccc] truncate">vendor/hi-protocol</span>
                        <span className="text-[10px] text-emerald-400">v2.4</span>
                      </div>
                      <div className="text-[10px] text-[#777777]">{submoduleSyncTime}</div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#333333]">
                    <div className="text-[11px] font-bold text-[#9d9d9d] mb-1.5">COMMIT GRAPH</div>
                    <div className="space-y-2">
                      {commits.map((c) => (
                        <button
                          key={c.hash}
                          type="button"
                          onClick={() => showToast(`Inspecting commit ${c.hash}: ${c.message}`)}
                          className="w-full text-left text-[11px] px-1 py-0.5 rounded hover:bg-[#2a2d2e]"
                        >
                          <div className="text-[#e2e2e2] leading-snug">{c.message}</div>
                          <div className="text-[#858585] font-mono">{c.hash} · {c.author} · {c.time}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activity === 'debug' && (
                <div className="p-2.5 space-y-3 text-xs">
                  <div>
                    <select
                      value={selectedLaunchConfig}
                      onChange={(e) => setSelectedLaunchConfig(e.target.value)}
                      aria-label="Debug launch configuration"
                      className="w-full px-2 py-1.5 bg-[#3c3c3c] text-white border border-[#555] rounded-sm text-xs focus:outline-none"
                    >
                      <option>Attach Telemetry Gateway</option>
                      <option>Run Unit Suite</option>
                      <option>Build Production Bundle</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={runDebugConfig}
                    className="w-full py-1.5 bg-[#16825d] hover:bg-[#19996d] text-white font-medium rounded-sm text-xs flex items-center justify-center gap-1.5"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Debugging
                  </button>

                  <div className="pt-2 border-t border-[#333333]">
                    <div className="text-[11px] font-bold text-[#9d9d9d] mb-1">VARIABLES</div>
                    <div className="font-mono text-[11px] space-y-0.5 text-[#9cdcfe]">
                      <div>this: <span className="text-[#4ec9b0]">TelemetryGateway</span></div>
                      <div>flushIntervalMs: <span className="text-[#b5cea8]">2000</span></div>
                      <div>buffer.length: <span className="text-[#b5cea8]">{debugActive ? '14' : '0'}</span></div>
                      <div>state: <span className="text-[#ce9178]">"{debugActive ? 'paused' : 'idle'}"</span></div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#333333]">
                    <div className="text-[11px] font-bold text-[#9d9d9d] mb-1">BREAKPOINTS</div>
                    {breakpoints.map((line) => (
                      <div key={line} className="flex items-center justify-between py-0.5 text-[11px]">
                        <span className="font-mono text-[#cccccc]">{activeFile?.name}:{line}</span>
                        <button type="button" onClick={() => toggleBreakpoint(line)} className="text-[#858585] hover:text-red-400">×</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activity === 'extensions' && (
                <div className="divide-y divide-[#333333]">
                  {extensions.map((ext) => (
                    <div key={ext.id} className="p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">{ext.name}</span>
                        <span className="text-[10px] font-mono text-[#858585]">{ext.version}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-[#9d9d9d] mt-0.5">
                        <span>{ext.publisher}</span>
                        <span className="inline-flex items-center gap-0.5"><Star className="h-2.5 w-2.5 text-amber-400 fill-amber-400" />4.9</span>
                        <span className="inline-flex items-center gap-0.5"><Download className="h-2.5 w-2.5" />12M</span>
                      </div>
                      <p className="text-[11px] text-[#9d9d9d] mt-1 leading-snug">{ext.desc}</p>
                      <button
                        type="button"
                        onClick={() => setExtensions((prev) => prev.map((it) => it.id === ext.id ? { ...it, installed: !it.installed } : it))}
                        className={`mt-2 px-2.5 py-0.5 text-[11px] rounded-sm font-medium ${
                          ext.installed ? 'bg-[#3c3c3c] text-[#cccccc]' : 'bg-[#0e639c] text-white'
                        }`}
                      >
                        {ext.installed ? 'Uninstall' : 'Install'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activity === 'testing' && (() => {
                const visibleSuites = testSuites.filter((s) => {
                  if (testProfile !== 'all' && s.profile !== testProfile) return false;
                  if (testFilter === 'pass' && s.status !== 'pass') return false;
                  if (testFilter === 'fail' && s.status !== 'fail') return false;
                  return true;
                });
                const passCount = testSuites.filter((s) => s.status === 'pass').length;
                const failCount = testSuites.filter((s) => s.status === 'fail').length;
                return (
                  <div className="p-3 space-y-2.5 text-[11px] font-mono">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#38bdf8] uppercase">Test Explorer</span>
                      <span className="tabular-nums text-[#cccccc]">
                        <span className="text-emerald-400">{passCount}✓</span> · <span className={failCount > 0 ? 'text-rose-400' : 'text-[#858585]'}>{failCount}✗</span>
                      </span>
                    </div>
                    <select
                      aria-label="Test run configuration"
                      value={testProfile}
                      onChange={(e) => setTestProfile(e.target.value as typeof testProfile)}
                      className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] text-white text-[10.5px]"
                    >
                      <option value="all">Config: All Suites</option>
                      <option value="unit">Config: Unit Tests</option>
                      <option value="integration">Config: Integration</option>
                      <option value="e2e">Config: E2E Smoke</option>
                    </select>
                    <div className="grid grid-cols-3 gap-1 text-[10px]">
                      {(['all', 'pass', 'fail'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setTestFilter(f)}
                          className={`py-0.5 uppercase border cursor-pointer ${testFilter === f ? 'bg-[#0f2c59] border-[#38bdf8] text-white' : 'bg-[#1e1e1e] border-[#333] text-[#9d9d9d]'}`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTestSuites((prev) => prev.map((s) => (testProfile === 'all' || s.profile === testProfile ? { ...s, status: 'pass', ms: 18 + Math.floor(Math.random() * 60) } : s)));
                        showToast(`Executed ${testProfile} suites (simulated)`);
                      }}
                      className="w-full py-1.5 bg-[#0f2c59] hover:bg-[#1d4ed8] border border-[#38bdf8]/60 text-white font-bold cursor-pointer"
                    >
                      Run Selected Config
                    </button>
                    <div className="space-y-1.5">
                      {visibleSuites.map((suite) => (
                        <div key={suite.id} className="p-2 bg-[#1e1e1e] border border-[#333] space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`truncate ${suite.status === 'pass' ? 'text-emerald-400' : suite.status === 'fail' ? 'text-rose-400' : 'text-[#cccccc]'}`}>
                              {suite.status === 'pass' ? '✓' : suite.status === 'fail' ? '✗' : '○'} {suite.name}
                            </span>
                            <button
                              type="button"
                              aria-label={`Run ${suite.name}`}
                              onClick={() => {
                                setTestSuites((prev) => prev.map((x) => (x.id === suite.id ? { ...x, status: 'pass', ms: 20 + Math.floor(Math.random() * 45) } : x)));
                                showToast(`${suite.name} passed`);
                              }}
                              className="px-1.5 py-0.5 bg-[#2d2d30] hover:bg-[#0e639c] text-[9px] text-white cursor-pointer shrink-0"
                            >
                              Run
                            </button>
                          </div>
                          <div className="flex items-center justify-between text-[9.5px] text-[#858585] tabular-nums">
                            <span>{suite.profile} · {suite.ms}ms</span>
                            <span className="text-[#38bdf8]">{suite.cov}% cov</span>
                          </div>
                          <div className="h-1 bg-[#2d2d30] overflow-hidden">
                            <div className={suite.status === 'fail' ? 'h-full bg-rose-500' : 'h-full bg-emerald-500'} style={{ width: `${suite.cov}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {activity === 'api' && (
                <div className="p-3 space-y-2 text-[11px] font-mono">
                  <div className="text-[10px] text-[#38bdf8] uppercase">API Client · Collections</div>
                  <div className="flex flex-wrap gap-1 text-[9.5px]">
                    {[
                      { label: 'Health', method: 'GET' as const, url: 'https://api.local/v1/telemetry/health' },
                      { label: 'Auth', method: 'POST' as const, url: 'https://api.local/v1/auth/verify' },
                      { label: 'Sync', method: 'PUT' as const, url: 'https://api.local/v1/projects/sync' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => { setApiMethod(preset.method); setApiUrl(preset.url); }}
                        className="px-1.5 py-0.5 bg-[#1e1e1e] hover:bg-[#2d2d30] border border-[#3c3c3c] text-[#cccccc] cursor-pointer"
                      >
                        {preset.method} {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    <select
                      aria-label="HTTP Method"
                      value={apiMethod}
                      onChange={(e) => setApiMethod(e.target.value as typeof apiMethod)}
                      className="px-1.5 py-1 bg-[#1e1e1e] border border-[#3c3c3c] text-[#38bdf8] text-[10px] font-bold"
                    >
                      {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <input
                      value={apiUrl}
                      onChange={(e) => setApiUrl(e.target.value)}
                      aria-label="API Request URL"
                      className="flex-1 min-w-0 px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] text-white text-[10px]"
                    />
                  </div>
                  <div className="grid grid-cols-3 border border-[#333] text-[9.5px]">
                    {(['headers', 'body', 'auth'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setApiSubTab(tab)}
                        className={`py-1 uppercase cursor-pointer ${apiSubTab === tab ? 'bg-[#0f2c59] text-white' : 'bg-[#1e1e1e] text-[#9d9d9d]'}`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                  {apiSubTab === 'headers' && (
                    <textarea
                      rows={3}
                      value={apiHeaders}
                      onChange={(e) => setApiHeaders(e.target.value)}
                      aria-label="HTTP Headers"
                      className="w-full p-1.5 bg-[#1e1e1e] border border-[#3c3c3c] text-[#9cdcfe] text-[10px] resize-none"
                    />
                  )}
                  {apiSubTab === 'body' && (
                    <textarea
                      rows={4}
                      value={apiBody}
                      onChange={(e) => setApiBody(e.target.value)}
                      aria-label="HTTP Request Body"
                      className="w-full p-1.5 bg-[#1e1e1e] border border-[#3c3c3c] text-[#ce9178] text-[10px] resize-none"
                    />
                  )}
                  {apiSubTab === 'auth' && (
                    <div className="space-y-1">
                      <div className="text-[9.5px] text-[#9d9d9d]">Bearer Token (Preview Placeholder)</div>
                      <input
                        value={apiToken}
                        onChange={(e) => setApiToken(e.target.value)}
                        aria-label="Bearer Token"
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] text-[#cccccc] text-[10px]"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const ms = 11 + Math.floor(Math.random() * 24);
                      const status = apiMethod === 'DELETE' ? '204' : '200';
                      const label = apiMethod === 'DELETE' ? '204 No Content' : '200 OK';
                      setApiStatus(`${label} · ${ms} ms · Simulated`);
                      setApiResponseBody(
                        apiMethod === 'DELETE'
                          ? '// No content returned'
                          : JSON.stringify({ ok: true, method: apiMethod, url: apiUrl, simulated: true, latencyMs: ms }, null, 2),
                      );
                      const now = new Date();
                      const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                      setApiHistory((prev) => [{ method: apiMethod, url: apiUrl.replace('https://api.local', ''), status, time: stamp }, ...prev.slice(0, 4)]);
                    }}
                    className="w-full py-1.5 bg-[#0f2c59] hover:bg-[#1d4ed8] text-white font-bold cursor-pointer"
                  >
                    Send {apiMethod}
                  </button>
                  {apiStatus && (
                    <div className="p-2 bg-[#1e1e1e] border border-emerald-700/60 text-emerald-400 text-[10px]">
                      <div className="tabular-nums">{apiStatus}</div>
                      <pre className="text-[#9cdcfe] mt-1 overflow-x-auto">{apiResponseBody}</pre>
                    </div>
                  )}
                  <div className="space-y-1 pt-1 border-t border-[#333]">
                    <div className="text-[9.5px] uppercase text-[#858585]">Recent History</div>
                    {apiHistory.map((h, i) => (
                      <button
                        key={`${h.url}-${i}`}
                        type="button"
                        onClick={() => { setApiMethod(h.method as typeof apiMethod); setApiUrl(`https://api.local${h.url}`); }}
                        className="w-full flex items-center justify-between gap-1 px-1.5 py-1 bg-[#1e1e1e] hover:bg-[#2d2d30] text-[9.5px] cursor-pointer text-left"
                      >
                        <span className="truncate"><strong className="text-[#38bdf8]">{h.method}</strong> {h.url}</span>
                        <span className="text-emerald-400 tabular-nums shrink-0">{h.status} · {h.time}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activity === 'database' && (() => {
                const TABLE_SEEDS: Record<typeof selectedTable, Array<Record<string, string>>> = {
                  telemetry_events: [
                    { id: '1', node: 'edge-eu-1', status: 'ONLINE' },
                    { id: '2', node: 'edge-us-4', status: 'ONLINE' },
                    { id: '3', node: 'cad-gpu-2', status: 'BUSY' },
                  ],
                  users: [
                    { id: 'u1', email: 'e.kibz@hi.local', role: 'ADMIN' },
                    { id: 'u2', email: 'r.patel@hi.local', role: 'ENG' },
                    { id: 'u3', email: 'h.sato@hi.local', role: 'CLINICAL' },
                  ],
                  workspaces: [
                    { id: 'w1', name: 'North Wing BIM', rev: 'r4.2' },
                    { id: 'w2', name: 'Core API Platform', rev: 'r8.0' },
                    { id: 'w3', name: 'Cardiology Ward', rev: 'r2.1' },
                  ],
                };
                const runSql = () => {
                  const q = sqlQuery.toLowerCase();
                  const target: typeof selectedTable = q.includes('users') ? 'users' : q.includes('workspaces') ? 'workspaces' : 'telemetry_events';
                  setSelectedTable(target);
                  const rows = TABLE_SEEDS[target];
                  setSqlResultRows(rows);
                  setSqlMeta(`${rows.length} rows · ${(1.4 + Math.random() * 2.5).toFixed(1)} ms (simulated)`);
                  showToast(`Returned ${rows.length} rows from public.${target}`);
                };
                const cols = sqlResultRows.length > 0 ? Object.keys(sqlResultRows[0]) : [];
                return (
                  <div className="p-3 space-y-2 text-[11px] font-mono">
                    <div className="text-[10px] text-[#38bdf8] uppercase">SQL Explorer · public</div>
                    <div className="border border-[#333] divide-y divide-[#333] text-[10px]">
                      {(['telemetry_events', 'users', 'workspaces'] as const).map((tbl) => (
                        <button
                          key={tbl}
                          type="button"
                          onClick={() => {
                            setSelectedTable(tbl);
                            setSqlQuery(`SELECT * FROM public.${tbl} LIMIT 10;`);
                            setSqlResultRows(TABLE_SEEDS[tbl]);
                            setSqlMeta(`${TABLE_SEEDS[tbl].length} rows · 1.2 ms (simulated)`);
                          }}
                          className={`w-full flex items-center justify-between px-2 py-1 text-left cursor-pointer ${selectedTable === tbl ? 'bg-[#0f2c59] text-white' : 'bg-[#1e1e1e] text-[#cccccc] hover:bg-[#2d2d30]'}`}
                        >
                          <span className="inline-flex items-center gap-1.5"><Database className="h-3 w-3 text-[#4fc1ff]" />public.{tbl}</span>
                          <span className="text-[#858585] tabular-nums">{TABLE_SEEDS[tbl].length}r</span>
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      value={sqlQuery}
                      onChange={(e) => setSqlQuery(e.target.value)}
                      aria-label="SQL query"
                      className="w-full p-2 bg-[#1e1e1e] border border-[#3c3c3c] text-[#9cdcfe] text-[10px] resize-none"
                    />
                    <button
                      type="button"
                      onClick={runSql}
                      className="w-full py-1.5 bg-[#0f2c59] hover:bg-[#1d4ed8] text-white font-bold cursor-pointer"
                    >
                      Execute Query
                    </button>
                    <div className="text-[9.5px] text-emerald-400 tabular-nums">{sqlMeta}</div>
                    <div className="overflow-x-auto border border-[#333]">
                      <table className="w-full text-[9.5px] border-collapse">
                        <thead className="bg-[#252526] text-[#858585]">
                          <tr>
                            {cols.map((c) => <th key={c} className="px-1.5 py-1 text-left border-b border-[#333]">{c}</th>)}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#333] bg-[#1e1e1e]">
                          {sqlResultRows.map((row, idx) => (
                            <tr key={idx}>
                              {cols.map((c) => (
                                <td key={c} className={`px-1.5 py-1 truncate ${row[c] === 'ONLINE' ? 'text-emerald-400' : row[c] === 'BUSY' ? 'text-amber-400' : 'text-[#cccccc]'}`}>
                                  {row[c]}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {activity === 'devops' && (
                <div className="p-3 space-y-2.5 text-[11px] font-mono">
                  <div className="text-[10px] text-[#38bdf8] uppercase">Containers · Remote · CI/CD</div>
                  <div className="space-y-1.5">
                    {containers.map((ctr) => (
                      <div key={ctr.id} className="p-2 bg-[#1e1e1e] border border-[#333] space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-white truncate">{ctr.name}</span>
                          <span className="text-[9.5px] text-[#858585] tabular-nums">{ctr.port}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className={`text-[9.5px] ${ctr.status === 'Running' ? 'text-emerald-400' : ctr.status === 'Standby' ? 'text-amber-400' : 'text-rose-400'}`}>
                            {ctr.status}
                          </span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus = ctr.status === 'Running' ? 'Stopped' : 'Running';
                                setContainers((prev) => prev.map((x) => (x.id === ctr.id ? { ...x, status: nextStatus } : x)));
                                showToast(`${ctr.name} → ${nextStatus}`);
                              }}
                              className="px-1.5 py-0.5 bg-[#2d2d30] hover:bg-[#0e639c] text-[9px] text-white cursor-pointer"
                            >
                              {ctr.status === 'Running' ? 'Stop' : 'Start'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setContainers((prev) => prev.map((x) => (x.id === ctr.id ? { ...x, status: 'Running' } : x)));
                                showToast(`Restarted ${ctr.name}`);
                              }}
                              className="px-1.5 py-0.5 bg-[#2d2d30] hover:bg-[#0e639c] text-[9px] text-[#cccccc] cursor-pointer"
                            >
                              Restart
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-[#333] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#38bdf8] uppercase">CI/CD Pipeline</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPipelineStages((prev) => prev.map((st, idx) => ({ ...st, status: idx === 0 ? 'Running' : 'Queued' })));
                          showToast('Re-running main pipeline (simulated)');
                          setTimeout(() => {
                            setPipelineStages([
                              { name: 'Build', status: 'Passed', dur: '26s' },
                              { name: 'Lint', status: 'Passed', dur: '10s' },
                              { name: 'Test', status: 'Passed', dur: '41s' },
                              { name: 'Deploy', status: 'Passed', dur: '17s' },
                            ]);
                          }, 900);
                        }}
                        className="px-2 py-0.5 bg-[#0f2c59] hover:bg-[#1d4ed8] text-white text-[9.5px] cursor-pointer"
                      >
                        Re-run
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[9.5px]">
                      {pipelineStages.map((st) => (
                        <div key={st.name} className="p-1.5 bg-[#1e1e1e] border border-[#333] flex items-center justify-between">
                          <span className={st.status === 'Passed' ? 'text-emerald-400' : st.status === 'Running' ? 'text-[#38bdf8]' : 'text-[#858585]'}>
                            {st.status === 'Passed' ? '✓' : st.status === 'Running' ? '●' : '○'} {st.name}
                          </span>
                          <span className="text-[#858585] tabular-nums">{st.dur}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activity === 'settings' && (
                <div className="p-3 space-y-4">
                  <div>
                    <label className="block text-[11px] text-[#cccccc] mb-1">Font Size ({fontSize}px)</label>
                    <input type="range" min={11} max={18} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-full accent-[#007acc]" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#cccccc] mb-1">Tab Size</label>
                    <select value={tabSize} onChange={(e) => setTabSize(Number(e.target.value))} className="w-full px-2 py-1 bg-[#3c3c3c] text-white rounded-sm text-xs">
                      <option value={2}>2 Spaces</option>
                      <option value={4}>4 Spaces</option>
                    </select>
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Word Wrap</span>
                    <input type="checkbox" checked={wordWrap} onChange={(e) => setWordWrap(e.target.checked)} className="accent-[#007acc]" />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Show Minimap</span>
                    <input type="checkbox" checked={showMinimap} onChange={(e) => setShowMinimap(e.target.checked)} className="accent-[#007acc]" />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Line Numbers</span>
                    <input type="checkbox" checked={showLineNumbers} onChange={(e) => setShowLineNumbers(e.target.checked)} className="accent-[#007acc]" />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Compact Density</span>
                    <input type="checkbox" checked={compactDensity} onChange={(e) => setCompactDensity(e.target.checked)} className="accent-[#007acc]" />
                  </label>
                  <button
                    type="button"
                    onClick={() => { setFontSize(13); setTabSize(2); setWordWrap(false); setShowMinimap(true); setShowLineNumbers(true); setCompactDensity(false); showToast('Settings reset to defaults'); }}
                    className="w-full py-1 bg-[#3c3c3c] hover:bg-[#4c4c4c] rounded-sm text-xs text-white"
                  >
                    Reset Defaults
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Editor & Bottom Panel Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Open Tabs Bar */}
          <div className="h-9 bg-[#252526] border-b border-[#1e1e1e] flex items-center justify-between shrink-0 overflow-x-auto">
            <div className="flex items-center h-full min-w-0">
              {openTabs.map((tabId) => {
                const file = files.find((f) => f.id === tabId);
                if (!file) return null;
                const isActive = file.id === activeFileId && !diffFileId;
                const dirty = file.content !== file.savedContent;
                return (
                  <div
                    key={file.id}
                    className={`group h-full flex items-center gap-2 px-3 border-r border-[#1e1e1e] text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive ? 'bg-[#1e1e1e] text-white border-t border-t-[#007acc]' : 'bg-[#2d2d2d] text-[#969696] hover:text-[#e2e2e2]'
                    }`}
                  >
                    <button type="button" onClick={() => openFile(file.id)} className="flex items-center gap-1.5">
                      {getFileIcon(file.language)}
                      <span className={dirty ? 'text-[#e2c08d]' : ''}>{file.name}</span>
                    </button>
                    <button type="button" onClick={(e) => closeTab(file.id, e)} aria-label={`Close ${file.name}`} className="p-0.5 rounded hover:bg-[#3c3c3c]">
                      {dirty ? <span className="block h-2 w-2 rounded-full bg-[#e2c08d]" /> : <X className="h-3 w-3" />}
                    </button>
                  </div>
                );
              })}
              {diffFile && (
                <div className="h-full flex items-center gap-2 px-3 bg-[#1e1e1e] text-white border-t border-t-[#e2c08d] border-r border-[#1e1e1e] text-xs whitespace-nowrap">
                  <span>{diffFile.name} (Diff)</span>
                  <button type="button" onClick={() => setDiffFileId(null)} className="p-0.5 hover:bg-[#3c3c3c] rounded">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 px-2 shrink-0">
              {diffFile && (
                <button
                  type="button"
                  onClick={() => setDiffLayout((l) => (l === 'side-by-side' ? 'inline' : 'side-by-side'))}
                  className="px-2 py-0.5 mr-1 rounded bg-[#37373d] hover:bg-[#45454b] text-[10px] text-white whitespace-nowrap"
                >
                  {diffLayout === 'side-by-side' ? 'Inline Diff' : 'Side-by-Side'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setBrowserPreviewOpen((b) => !b)}
                title="Integrated Browser Preview"
                aria-label="Toggle integrated browser preview"
                className={`p-1.5 rounded hover:bg-[#37373d] ${browserPreviewOpen ? 'bg-[#37373d] text-sky-400' : ''}`}
              >
                <Globe className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={saveActiveFile} title="Save" aria-label="Save file" className="p-1.5 rounded hover:bg-[#37373d]">
                <Save className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={revertActiveFile} title="Revert" aria-label="Revert file" className="p-1.5 rounded hover:bg-[#37373d]">
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setSplitView((v) => !v)} title="Split Editor" aria-label="Split editor" className={`p-1.5 rounded hover:bg-[#37373d] ${splitView ? 'bg-[#37373d] text-white' : ''}`}>
                <Columns2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Breadcrumb + Inline Find Bar */}
          <div className="h-6 px-4 bg-[#1e1e1e] border-b border-[#2a2a2a] flex items-center justify-between text-[11px] text-[#9d9d9d] shrink-0">
            <div className="flex items-center gap-1.5">
              <span>hi-platform-core</span>
              <ChevronRight className="h-3 w-3" />
              <span className="text-[#cccccc]">{diffFile ? `${diffFile.path} (Working Tree Diff)` : activeFile?.path}</span>
            </div>
            {statusNotice && (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <Check className="h-3 w-3" />
                {statusNotice}
              </span>
            )}
          </div>

          <div className="px-2 py-1 bg-[#070d19] border-b border-[#1c2f52] shrink-0">
            <WorkspaceGhostBanner compact />
          </div>

          {showFindBar && (
            <div className="bg-[#252526] border-b border-[#3c3c3c] px-4 py-1.5 flex items-center gap-2 text-xs shrink-0">
              <Search className="h-3.5 w-3.5 text-[#9d9d9d]" />
              <input
                type="text"
                autoFocus
                value={findTerm}
                onChange={(e) => setFindTerm(e.target.value)}
                placeholder="Find in active file..."
                className="w-56 px-2 py-0.5 bg-[#3c3c3c] border border-[#007acc] text-white rounded-sm focus:outline-none"
              />
              <span className="text-[11px] text-[#9d9d9d] tabular-nums">
                {findTerm ? `${activeFile.content.split(findTerm).length - 1} match(es)` : ''}
              </span>
              <button type="button" onClick={() => setShowFindBar(false)} className="ml-auto p-1 hover:bg-[#3c3c3c] rounded">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Code Editor Surface OR Source Control Diff Viewer OR Integrated Browser */}
          {browserPreviewOpen ? (
            <div className="flex-1 flex flex-col bg-[#1e1e1e] min-h-0">
              <div className="h-9 bg-[#252526] border-b border-[#333333] px-3 flex items-center gap-2 text-xs">
                <Globe className="h-3.5 w-3.5 text-sky-400" />
                <span className="text-[#9d9d9d]">Integrated Browser</span>
                <input
                  type="text"
                  value={browserUrl}
                  onChange={(e) => setBrowserUrl(e.target.value)}
                  className="flex-1 px-2 py-0.5 bg-[#3c3c3c] border border-[#555] rounded text-white font-mono text-[11px]"
                />
                <button type="button" onClick={() => showToast(`Refreshed ${browserUrl}`)} className="px-2 py-0.5 bg-[#0e639c] text-white rounded text-[11px]">Reload</button>
                <button type="button" onClick={() => setBrowserPreviewOpen(false)} className="p-1 hover:bg-[#3c3c3c] rounded"><X className="h-3.5 w-3.5" /></button>
              </div>
              <div className="flex-1 overflow-auto p-6 bg-[#f8fafc] text-slate-900 font-sans">
                <div className="max-w-xl mx-auto border border-slate-200 rounded-lg bg-white p-5 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">hi-platform-core Local Preview</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">200 OK</span>
                  </div>
                  <div className="text-xs font-mono bg-slate-950 text-emerald-400 p-3 rounded">
                    {`{\n  "service": "telemetry-gateway",\n  "status": "healthy",\n  "flushIntervalMs": 2000,\n  "uptimeSec": 14820\n}`}
                  </div>
                </div>
              </div>
            </div>
          ) : diffFile ? (
            <div className="flex-1 overflow-auto bg-[#1e1e1e] font-mono text-xs select-text">
              {diffRows.map((row) =>
                diffLayout === 'inline' ? (
                  <div
                    key={row.num}
                    className={`border-b border-[#252526] px-3 py-0.5 ${
                      row.kind === 'add' ? 'bg-[#233a27]/45 text-[#89d185]' : row.kind === 'del' ? 'bg-[#4b1818]/45 text-[#f48771]' : 'text-[#d4d4d4]'
                    }`}
                  >
                    <span className="inline-block w-8 text-[#6e7681] select-none">{row.num}</span>
                    <span className="inline-block w-4 select-none">{row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' '}</span>
                    <span className="whitespace-pre">{row.kind === 'del' ? row.oldText : row.newText}</span>
                  </div>
                ) : (
                  <div
                    key={row.num}
                    className={`grid grid-cols-2 border-b border-[#252526] ${
                      row.kind === 'add' ? 'bg-[#233a27]/40' : row.kind === 'del' ? 'bg-[#4b1818]/40' : ''
                    }`}
                  >
                    <div className="flex px-2 py-0.5 border-r border-[#333333]">
                      <span className="w-8 text-[#6e7681] select-none">{row.num}</span>
                      <span className={`whitespace-pre ${row.kind !== 'same' ? 'text-[#f48771]' : 'text-[#9d9d9d]'}`}>
                        {row.oldText}
                      </span>
                    </div>
                    <div className="flex px-2 py-0.5">
                      <span className="w-8 text-[#6e7681] select-none">{row.num}</span>
                      <span className={`whitespace-pre ${row.kind !== 'same' ? 'text-[#89d185]' : 'text-[#d4d4d4]'}`}>
                        {row.newText}
                      </span>
                    </div>
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="flex-1 flex min-h-0 overflow-hidden bg-[#1e1e1e]">
              {/* Primary Syntax-Highlighted Editor */}
              <div className="flex-1 flex min-w-0 min-h-0 overflow-auto">
                <div className="flex min-h-full w-full items-start relative">
                  {showLineNumbers && (
                    <div className="py-3 pl-2 pr-3 text-right font-mono select-none bg-[#1e1e1e] text-[#6e7681] shrink-0">
                      {codeLines.map((_, idx) => {
                        const ln = idx + 1;
                        const hasBp = breakpoints.includes(ln);
                        const isCur = cursorPos.line === ln;
                        return (
                          <button
                            key={ln}
                            type="button"
                            onClick={() => toggleBreakpoint(ln)}
                            title={`Toggle breakpoint at line ${ln}`}
                            style={{ fontSize: `${fontSize}px`, lineHeight: '1.6' }}
                            className={`flex items-center justify-end gap-1.5 w-full hover:text-white tabular-nums ${
                              isCur ? 'text-[#e2e2e2]' : ''
                            }`}
                          >
                            <span className={`inline-block h-2 w-2 rounded-full ${hasBp ? 'bg-[#e51400]' : 'bg-transparent'}`} />
                            <span>{ln}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Synchronized Syntax Layer + Transparent Editable Textarea */}
                  <div className="relative flex-1 min-w-0 py-3 px-2">
                    {/* Active line highlight */}
                    <div
                      aria-hidden="true"
                      style={{
                        top: `calc(12px + ${(cursorPos.line - 1) * fontSize * 1.6}px)`,
                        height: `${fontSize * 1.6}px`,
                      }}
                      className="absolute left-0 right-0 bg-[#2a2d2e]/70 pointer-events-none"
                    />
                    <pre
                      aria-hidden="true"
                      style={{ fontSize: `${fontSize}px`, lineHeight: '1.6', tabSize }}
                      className={`relative z-10 m-0 font-mono pointer-events-none ${
                        wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                      }`}
                    >
                      {codeLines.map((ln, idx) => (
                        <div key={idx}>
                          {ln.length === 0 ? ' ' : tokenizeLine(ln, activeFile.language).map((tok, ti) => (
                            <span key={ti} style={{ color: TOKEN_COLORS[tok.type] }}>
                              {tok.value}
                            </span>
                          ))}
                        </div>
                      ))}
                    </pre>
                    <textarea
                      ref={textareaRef}
                      rows={Math.max(26, codeLines.length + 2)}
                      value={activeFile?.content ?? ''}
                      onChange={(e) => {
                        if (activeFile) updateFileContent(activeFile.id, e.target.value);
                        handleCursorUpdate(e.target);
                      }}
                      onClick={(e) => handleCursorUpdate(e.currentTarget)}
                      onKeyUp={(e) => handleCursorUpdate(e.currentTarget)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveActiveFile(); }
                        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); setShowFindBar(true); }
                      }}
                      spellCheck={false}
                      aria-label={`Code editor for ${activeFile?.name ?? 'file'}`}
                      style={{ fontSize: `${fontSize}px`, lineHeight: '1.6', tabSize }}
                      className={`absolute inset-0 py-3 px-2 w-full h-full bg-transparent text-transparent caret-white font-mono focus:outline-none resize-none overflow-hidden ${
                        wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                      }`}
                    />
                  </div>
                </div>

                {/* Color-coded Minimap */}
                {showMinimap && (
                  <div aria-hidden="true" className="hidden lg:block w-24 py-3 px-2 bg-[#1e1e1e] border-l border-[#2a2a2a] overflow-hidden shrink-0">
                    {codeLines.slice(0, 64).map((line, i) => {
                      const trimmed = line.trim();
                      const col = trimmed.startsWith('import') || trimmed.startsWith('export')
                        ? '#569cd6'
                        : trimmed.startsWith('//')
                          ? '#6a9955'
                          : trimmed.includes("'") || trimmed.includes('"')
                            ? '#ce9178'
                            : '#9cdcfe';
                      return (
                        <div
                          key={i}
                          className="h-[2px] mb-[2px] rounded-full"
                          style={{
                            backgroundColor: col,
                            width: `${Math.min(100, Math.max(8, trimmed.length * 1.8))}%`,
                            opacity: trimmed ? 0.55 : 0.06,
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              {splitView && secondaryFile && (
                <div className="flex-1 hidden md:flex flex-col min-w-0 border-l border-[#333333] bg-[#1e1e1e]">
                  <div className="h-7 px-3 bg-[#252526] border-b border-[#1e1e1e] flex items-center justify-between text-[11px]">
                    <select
                      value={secondaryFileId}
                      onChange={(e) => setSecondaryFileId(e.target.value)}
                      className="bg-transparent text-[#cccccc] focus:outline-none"
                    >
                      {files.map((f) => <option key={f.id} value={f.id} className="bg-[#252526]">{f.name}</option>)}
                    </select>
                    <button type="button" onClick={() => setSplitView(false)} className="text-[#858585] hover:text-white"><X className="h-3 w-3" /></button>
                  </div>
                  <div className="flex-1 overflow-auto p-3 font-mono text-xs whitespace-pre leading-[1.6]">
                    {secondaryFile.content.split('\n').map((ln, idx) => (
                      <div key={idx}>
                        {ln.length === 0 ? ' ' : tokenizeLine(ln, secondaryFile.language).map((tok, ti) => (
                          <span key={ti} style={{ color: TOKEN_COLORS[tok.type] }}>{tok.value}</span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live Inline Ghost Code Suggestion Strip */}
          {!ghostDismissed && activeFile && (
            <div className="w-full shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 bg-[#0a1324] border-t border-[#1e3256] font-mono text-[11px]">
              <span className="inline-flex items-center gap-1 text-[9.5px] uppercase font-bold text-[#38bdf8] shrink-0">
                <Sparkles className="h-3 w-3" /> {codeGhost.label} ({codeGhost.confidence}%)
              </span>
              <code className="text-[#9cdcfe]/80 italic truncate flex-1 min-w-[180px]">{activeCodeGhost}</code>
              <button
                type="button"
                onClick={() => {
                  updateFileContent(activeFile.id, `${activeFile.content.trimEnd()}\n${activeCodeGhost}\n`);
                  showToast(`Inserted ${codeGhost.label}`);
                }}
                className="px-2 py-0.5 bg-[#1d4ed8] text-white text-[9.5px] font-bold cursor-pointer"
              >
                Insert Line
              </button>
              <button
                type="button"
                onClick={() => setGhostAltIdx((i) => i + 1)}
                className="px-1.5 py-0.5 border border-[#38bdf8]/40 text-[#8ea4c6] text-[9.5px] cursor-pointer"
              >
                Alt
              </button>
              <button
                type="button"
                onClick={() => setGhostDismissed(true)}
                className="px-1.5 py-0.5 border border-[#333] text-[#858585] text-[9.5px] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Bottom Panel */}
          {bottomOpen && (
            <div className="h-44 bg-[#1e1e1e] border-t border-[#333333] flex flex-col shrink-0">
              <div className="h-8 px-3 border-b border-[#2a2a2a] flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-4">
                  {(
                    [
                      { id: 'problems', label: 'PROBLEMS' },
                      { id: 'output', label: 'OUTPUT' },
                      { id: 'debug-console', label: 'DEBUG CONSOLE' },
                      { id: 'terminal', label: 'TERMINAL' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBottomTab(t.id)}
                      className={`h-8 border-b transition-colors whitespace-nowrap ${
                        bottomTab === t.id ? 'border-[#007acc] text-white' : 'border-transparent text-[#858585] hover:text-[#cccccc]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setBottomOpen(false)} aria-label="Close panel" className="p-1 text-[#858585] hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-xs select-text">
                {bottomTab === 'problems' && (
                  <div className="space-y-1">
                    {modifiedFiles.length > 0 ? (
                      modifiedFiles.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => jumpToLine(1, f.id)}
                          className="w-full flex items-center gap-2 text-left px-1.5 py-0.5 rounded hover:bg-[#2a2d2e] text-[#e2c08d]"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>{f.path}:1 — Unsaved working tree modification</span>
                        </button>
                      ))
                    ) : (
                      <div className="flex items-center gap-2 text-[#9d9d9d]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        No problems have been detected in the workspace.
                      </div>
                    )}
                  </div>
                )}
                {bottomTab === 'output' && (
                  <div className="space-y-1 text-[#9d9d9d]">
                    <div>[TypeScript] Using workspace compiler (ES2022 strict)</div>
                    <div>[ESLint] 0 errors, 0 warnings</div>
                    <div>[Prettier] Default formatter ready</div>
                  </div>
                )}
                {bottomTab === 'debug-console' && (
                  <div className="space-y-1 text-[#d4d4d4]">
                    {debugLogs.map((l, i) => <div key={i}>{l}</div>)}
                  </div>
                )}
                {bottomTab === 'terminal' && (
                  <div className="space-y-1">
                    {terminalLines.map((line, i) => (
                      <div key={i} className={`whitespace-pre-wrap ${line.type === 'cmd' ? 'text-[#4fc1ff]' : line.type === 'err' ? 'text-[#f48771]' : 'text-[#d4d4d4]'}`}>
                        {line.text}
                      </div>
                    ))}
                    <form onSubmit={runTerminalCommand} className="flex items-center gap-2 pt-1">
                      <span className="text-[#89d185] shrink-0 flex items-center gap-1">
                        <TerminalIcon className="h-3 w-3" />
                        hi-code:core$
                      </span>
                      <input
                        type="text"
                        value={terminalInput}
                        onChange={(e) => setTerminalInput(e.target.value)}
                        placeholder="ls | git status | git log | npm test | help"
                        aria-label="Terminal command input"
                        className="flex-1 bg-transparent text-white focus:outline-none placeholder:text-[#555555]"
                      />
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Command Palette Overlay */}
        {paletteOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 bg-black/40" onClick={() => setPaletteOpen(false)}>
            <div className="w-full max-w-lg bg-[#252526] border border-[#454545] rounded-md shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
              <div className="p-2 border-b border-[#3c3c3c]">
                <input
                  type="text"
                  autoFocus
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder="Type a command or file name..."
                  className="w-full px-2.5 py-1.5 bg-[#3c3c3c] text-white text-xs rounded-sm border border-[#007acc] focus:outline-none"
                />
              </div>
              <div className="max-h-72 overflow-y-auto py-1">
                {commandPaletteItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => { item.action(); setPaletteOpen(false); }}
                    className="w-full px-3 py-1.5 text-xs flex items-center justify-between text-[#cccccc] hover:bg-[#094771] hover:text-white"
                  >
                    <span>{item.label}</span>
                    {item.shortcut && <span className="text-[10px] font-mono opacity-75">{item.shortcut}</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Authentic VS Code Status Bar */}
      <footer className={`${compactDensity ? 'h-5' : 'h-6'} bg-[#007acc] text-white text-[11px] flex items-center justify-between px-3 shrink-0 font-sans`}>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => { setActivity('git'); setSidebarOpen(true); }} className="inline-flex items-center gap-1 hover:bg-white/15 px-1 rounded"><GitBranch className="h-3 w-3" />main*</button>
          <button type="button" onClick={() => { setBottomOpen(true); setBottomTab('problems'); }} className="inline-flex items-center gap-1 tabular-nums hover:bg-white/15 px-1 rounded"><AlertTriangle className="h-3 w-3" />0 · {modifiedFiles.length} modified</button>
          {debugActive && <button type="button" onClick={() => setDebugActive(false)} className="bg-[#cc6633] px-1.5 rounded-sm font-medium">Stop Debugging</button>}
        </div>
        <div className="flex items-center gap-3 tabular-nums">
          <button type="button" onClick={() => setPaletteOpen(true)} className="hover:underline">Ln {cursorPos.line}, Col {cursorPos.col}</button>
          <button type="button" onClick={() => setTabSize((s) => (s === 2 ? 4 : 2))} className="hidden sm:inline hover:underline">Spaces: {tabSize}</button>
          <button type="button" onClick={() => showToast('Encoding: UTF-8')} className="hidden sm:inline hover:underline">UTF-8</button>
          <button type="button" onClick={() => showToast('End of Line Sequence: LF')} className="hidden sm:inline hover:underline">LF</button>
          <button type="button" onClick={formatActiveFile} className="hidden sm:inline hover:underline">Prettier</button>
          <span className="capitalize">{activeFile?.language ?? 'typescript'}</span>
        </div>
      </footer>
    </div>
  );
};
