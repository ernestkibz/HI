import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { backend, fileExt, isTauri } from '../lib/backend';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import { WORKSPACES, type FileEntry, type WorkspaceId } from '../lib/types';
import { Icon, type IconName } from './Icon';

export function fileIcon(path: string): IconName {
  const ext = fileExt(path);
  if (ext === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(ext)) return 'image';
  if (['csv', 'tsv', 'xlsx', 'ods'].includes(ext)) return 'table';
  if (['drawio', 'mmd', 'puml'].includes(ext)) return 'diagram';
  if (['ifc', '3dm', 'dxf', 'dwg', 'step'].includes(ext)) return 'cube';
  if (['bib', 'ris'].includes(ext)) return 'book';
  if (['json', 'sql', 'db', 'sqlite'].includes(ext)) return 'database';
  if (['md', 'txt', 'qmd', 'doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'file';
  if (['ts', 'tsx', 'js', 'jsx', 'py', 'rs', 'cs', 'go', 'java', 'html', 'css'].includes(ext)) return 'code';
  return 'file';
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

interface Props {
  workspace: string;
  onOpen: (path: string, tool?: string) => void;
  activePath?: string | null;
  fileFilter?: (entry: FileEntry) => boolean;
  title?: string;
}

export function FileExplorer({ workspace, onOpen, activePath, fileFilter, title = 'Workspace files' }: Props) {
  const { filesByWorkspace, refreshWorkspaceFiles, notify, addRecent } = useApp();
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [sendEntry, setSendEntry] = useState<FileEntry | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const creationInputRef = useRef<HTMLInputElement>(null);

  const files = filesByWorkspace[workspace];

  const refresh = async () => {
    try {
      await refreshWorkspaceFiles(workspace);
    } catch (err) {
      notify('error', 'Could not list workspace files', String(err));
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace]);

  useEffect(() => {
    if (creating) creationInputRef.current?.focus();
  }, [creating]);

  const visibleFiles = useMemo(() => {
    const list = files || [];
    if (!fileFilter) return list;
    // Keep folders and matching files. Hide folders with no matching files.
    const matching = list.filter((f) => !f.isDir && fileFilter(f));
    const folders = new Set<string>();
    for (const f of matching) {
      const parts = f.path.split('/');
      for (let i = 1; i < parts.length; i += 1) folders.add(parts.slice(0, i).join('/'));
    }
    return list.filter(
      (entry) => (entry.isDir && folders.has(entry.path)) || (!entry.isDir && fileFilter(entry)),
    );
  }, [files, fileFilter]);

  const isHiddenByCollapse = (path: string): boolean => {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      if (collapsed[parts.slice(0, i).join('/')]) return true;
    }
    return false;
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || !creating) return;
    if (/[\\:*?"<>|]/.test(name) || name.includes('..')) {
      notify('error', 'Invalid name', 'Use letters, numbers, spaces, dash, underscore or dot.');
      return;
    }
    try {
      if (creating === 'folder') {
        await workspaceStore.createFolder(workspace, name);
        notify('success', 'Folder created', name);
      } else {
        const fileName = name.includes('.') ? name : `${name}.md`;
        await workspaceStore.writeText(workspace, fileName, '', false);
        notify('success', 'File created', fileName);
        addRecent(workspace as never, fileName);
        onOpen(fileName, 'document');
      }
      setCreating(null);
      setNewName('');
      await refresh();
    } catch (err) {
      notify('error', 'Could not create item', String(err));
    }
  };

  const handleRename = async (path: string) => {
    const name = renameValue.trim();
    if (!name || name === path.split('/').pop()) {
      setRenaming(null);
      return;
    }
    const parent = path.split('/').slice(0, -1).join('/');
    const target = parent ? `${parent}/${name}` : name;
    try {
      await workspaceStore.renameEntry(workspace, path, target);
      setRenaming(null);
      await refresh();
      notify('success', 'Renamed', `${path} → ${target}`);
    } catch (err) {
      notify('error', 'Could not rename', String(err));
    }
  };

  const handleDelete = async (entry: FileEntry) => {
    const message = entry.isDir
      ? `Delete the folder "${entry.path}" and all files in it? This cannot be undone from the list.`
      : `Delete "${entry.path}"? Saved history for this file is also removed.`;
    if (!window.confirm(message)) return;
    try {
      await workspaceStore.deleteEntry(workspace, entry.path);
      if (selected === entry.path) setSelected(null);
      await refresh();
      notify('success', 'Deleted', entry.path);
    } catch (err) {
      notify('error', 'Could not delete', String(err));
    }
  };

  const handleImportNative = async () => {
    try {
      setBusy(true);
      const paths = await backend.pickFiles();
      if (!paths.length) return;
      const imported = await workspaceStore.importFiles(workspace, '', paths);
      await refresh();
      notify('success', 'Imported', imported.join(', '));
    } catch (err) {
      notify('error', 'Import failed', String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleBrowserImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const filesList = Array.from(event.target.files || []);
    event.target.value = '';
    if (!filesList.length) return;
    try {
      setBusy(true);
      for (const file of filesList) {
        const buffer = new Uint8Array(await file.arrayBuffer());
      await workspaceStore.writeBinary(workspace, file.name, bytesToBase64(buffer), false);
      }
      await refresh();
      notify('success', 'Imported', filesList.map((f) => f.name).join(', '));
    } catch (err) {
      notify('error', 'Import failed', String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (path: string) => {
    try {
      const name = path.split('/').pop() || 'file';
      if (isTauri) {
        const dest = await backend.saveDialog(name);
        if (!dest) return;
        await workspaceStore.exportFile(workspace, path, dest);
        notify('success', 'Exported', dest);
      } else {
        const b64 = await workspaceStore.readBinary(workspace, path);
        const binary = atob(b64);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        const blob = new Blob([bytes]);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
        URL.revokeObjectURL(url);
        notify('success', 'Exported', name);
      }
    } catch (err) {
      notify('error', 'Export failed', String(err));
    }
  };

  const sendToWorkspace = async (entry: FileEntry, target: WorkspaceId) => {
    setSending(true);
    try {
      const rel = await workspaceStore.transfer(workspace, entry.path, target);
      await refreshWorkspaceFiles(target);
      notify('success', 'Copied to workspace', `${entry.path} → ${WORKSPACES.find((w) => w.id === target)?.name}: ${rel}. The original file stays in place.`);
      setSendEntry(null);
    } catch (err) {
      notify('error', 'Could not copy file', String(err));
    } finally {
      setSending(false);
    }
  };

  const selectedEntry = (files || []).find((entry) => entry.path === selected);

  return (
    <>
    <aside className="explorer">
      <div className="explorer-head">
        <span className="eyebrow">{title}</span>
        <div className="explorer-actions">
          <button
            className="icon-btn"
            title="New file"
            onClick={() => {
              setCreating('file');
              setNewName('');
            }}
          >
            <Icon name="plus" size={15} />
          </button>
          <button
            className="icon-btn"
            title="New folder"
            onClick={() => {
              setCreating('folder');
              setNewName('');
            }}
          >
            <Icon name="folder" size={15} />
          </button>
          <button className="icon-btn" title="Import files" onClick={() => (isTauri ? handleImportNative() : fileInputRef.current?.click())} disabled={busy}>
            <Icon name="upload" size={15} />
          </button>
          <button
            className="icon-btn"
            title="Export selected file"
            disabled={!selectedEntry || selectedEntry.isDir}
            onClick={() => selectedEntry && handleExport(selectedEntry.path)}
          >
            <Icon name="download" size={15} />
          </button>
          <button className="icon-btn" title="Refresh list" onClick={refresh}>
            <Icon name="refresh" size={15} />
          </button>
        </div>
      </div>

      {!isTauri && (
        <input ref={fileInputRef} type="file" multiple hidden onChange={handleBrowserImport} />
      )}

      {creating && (
        <div className="explorer-create">
          <Icon name={creating === 'folder' ? 'folder' : 'file'} size={14} />
          <input
            ref={creationInputRef}
            className="inline-input"
            value={newName}
            placeholder={creating === 'folder' ? 'Folder name' : 'File name (for example notes.md)'}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleCreate();
              if (event.key === 'Escape') setCreating(null);
            }}
          />
          <button className="icon-btn" title="Create" onClick={handleCreate}>
            <Icon name="check" size={14} />
          </button>
          <button className="icon-btn" title="Cancel" onClick={() => setCreating(null)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      <div className="explorer-list" role="list">
        {visibleFiles.length === 0 && (
          <div className="explorer-empty">
            <p>No files yet.</p>
            <p className="muted">Use + to create a file, or import files from this device.</p>
          </div>
        )}
        {visibleFiles.map((entry) => {
          if (isHiddenByCollapse(entry.path)) return null;
          const depth = entry.path.split('/').length - 1;
          const isRenaming = renaming === entry.path;
          const isActive = activePath === entry.path;
          const isSelected = selected === entry.path;
          return (
            <div
              key={entry.path}
              role="listitem"
              className={`explorer-row ${isActive ? 'active' : ''} ${isSelected ? 'selected' : ''}`}
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={() => {
                setSelected(entry.path);
                if (entry.isDir) {
                  setCollapsed((c) => ({ ...c, [entry.path]: !c[entry.path] }));
                } else {
                  addRecent(workspace as never, entry.path);
                  onOpen(entry.path);
                }
              }}
              onDoubleClick={() => !entry.isDir && onOpen(entry.path)}
              title={entry.path}
            >
              {entry.isDir ? (
                <Icon name={collapsed[entry.path] ? 'chevron-right' : 'chevron-down'} size={12} className="explorer-caret" />
              ) : (
                <span className="explorer-caret" />
              )}
              <Icon name={entry.isDir ? (collapsed[entry.path] ? 'folder' : 'folder-open') : fileIcon(entry.path)} size={15} />
              {isRenaming ? (
                <input
                  className="inline-input"
                  autoFocus
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  onBlur={() => handleRename(entry.path)}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') handleRename(entry.path);
                    if (event.key === 'Escape') setRenaming(null);
                  }}
                />
              ) : (
                <span className="explorer-name">{entry.name}</span>
              )}
              <span className="explorer-row-actions">
                <button
                  className="icon-btn tiny"
                  title="Rename"
                  onClick={(event) => {
                    event.stopPropagation();
                    setRenaming(entry.path);
                    setRenameValue(entry.name);
                  }}
                >
                  <Icon name="edit" size={12} />
                </button>
                {!entry.isDir && (
                  <button
                    className="icon-btn tiny"
                    title="Copy to another workspace"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSendEntry(entry);
                    }}
                  >
                    <Icon name="external" size={12} />
                  </button>
                )}
                <button
                  className="icon-btn tiny"
                  title="Delete"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDelete(entry);
                  }}
                >
                  <Icon name="trash" size={12} />
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </aside>
    {sendEntry && (
      <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSendEntry(null)}>
        <div className="modal transfer-modal" role="dialog" aria-modal="true" aria-label="Copy file to workspace">
          <div className="pane-heading">
            <div>
              <div className="eyebrow">Cross-workspace copy</div>
              <h2 className="serif">Send “{sendEntry.name}” to a workspace</h2>
            </div>
            <button className="icon-btn" onClick={() => setSendEntry(null)} title="Close">
              <Icon name="close" size={16} />
            </button>
          </div>
          <p className="muted">HI copies the file into the target workspace and keeps the original where it is. The copy gets its own history from the first time it is saved there.</p>
          <div className="transfer-grid">
            {WORKSPACES.map((target) => (
              <button
                key={target.id}
                className="transfer-card"
                disabled={sending || target.id === workspace}
                onClick={() => sendToWorkspace(sendEntry, target.id)}
              >
                <strong>{target.name}</strong>
                <span className="muted small-text">{target.id === workspace ? 'Current workspace' : target.tagline}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    )}
    </>
  );
}
