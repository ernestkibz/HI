import { useEffect, useMemo, useState } from 'react';
import { backend } from '../lib/backend';
import { useApp } from '../lib/context';
import { serviceAdapter, workspaceStore } from '../lib/platform';
import {
  createPenpotFile,
  listPenpotFiles,
  listPenpotProjects,
  listPenpotTeams,
  penpotExternalLabel,
  penpotProjectUrl,
  uploadPenpotMedia,
  type PenpotFile,
  type PenpotProject,
  type PenpotTeam,
  type PenpotTransport,
} from '../lib/penpot';

function bytesFromBase64(encoded: string): Uint8Array {
  const binary = atob(encoded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function PenpotPanel() {
  const { notify } = useApp();
  const [baseUrl, setBaseUrl] = useState('https://design.penpot.app');
  const [token, setToken] = useState('');
  const [teams, setTeams] = useState<PenpotTeam[]>([]);
  const [teamId, setTeamId] = useState('');
  const [projects, setProjects] = useState<PenpotProject[]>([]);
  const [projectId, setProjectId] = useState('');
  const [files, setFiles] = useState<PenpotFile[]>([]);
  const [fileId, setFileId] = useState('');
  const [newFileName, setNewFileName] = useState('HI design');
  const [assetPaths, setAssetPaths] = useState<string[]>([]);
  const [assetPath, setAssetPath] = useState('');
  const [busy, setBusy] = useState(false);
  const config = useMemo(() => ({ baseUrl, token }), [baseUrl, token]);
  const transport = useMemo<PenpotTransport>(() => ({
    request: (method, url, headers, body) => serviceAdapter.request(method, url, headers, body),
    requestBinary: (method, url, headers, bodyBase64) =>
      serviceAdapter.requestBinary(method, url, headers, bodyBase64),
  }), []);

  useEffect(() => {
    workspaceStore.list('design')
      .then((entries) => setAssetPaths(entries
        .filter((entry) => !entry.isDir && /\.(svg|png)$/i.test(entry.path))
        .map((entry) => entry.path)))
      .catch(() => setAssetPaths([]));
  }, []);

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notify('error', `Penpot ${label} failed`, String(error));
    } finally {
      setBusy(false);
    }
  };

  const loadTeams = () => run('teams', async () => {
    const result = await listPenpotTeams(config, transport);
    setTeams(result);
    setProjects([]);
    setFiles([]);
    setTeamId(result[0]?.id ?? '');
    notify(result.length ? 'success' : 'error', result.length ? 'Penpot teams loaded' : 'No Penpot teams',
      result.length ? undefined : 'Check the URL and token.');
  });

  const loadProjects = (nextTeamId = teamId) => run('projects', async () => {
    const result = await listPenpotProjects(config, transport, nextTeamId);
    setProjects(result);
    setFiles([]);
    setProjectId(result[0]?.id ?? '');
    setFileId('');
  });

  const loadFiles = (nextProjectId = projectId) => run('files', async () => {
    const result = await listPenpotFiles(config, transport, nextProjectId);
    setFiles(result);
    setFileId(result[0]?.id ?? '');
  });

  const createFile = () => run('create file', async () => {
    const created = await createPenpotFile(config, transport, projectId, newFileName);
    notify('success', 'Penpot file created', created.name);
    await loadFiles(projectId);
  });

  const uploadAsset = () => run('upload', async () => {
    if (!assetPath) throw new Error('Choose a Design SVG or PNG asset');
    if (!fileId) throw new Error('Choose a Penpot file');
    const encoded = await workspaceStore.readBinary('design', assetPath);
    const mime = assetPath.toLowerCase().endsWith('.png') ? 'image/png' as const : 'image/svg+xml' as const;
    await uploadPenpotMedia(config, transport, fileId, assetPath.split('/').pop() ?? assetPath, mime, bytesFromBase64(encoded));
    notify('success', 'Asset uploaded to Penpot', fileId);
  });

  const openProject = async () => {
    if (!teamId || !projectId) return;
    try {
      await backend.openExternalUrl(penpotProjectUrl(config, teamId, projectId));
    } catch (error) {
      notify('error', 'Could not open Penpot externally', String(error));
    }
  };

  return (
    <div className="penpot-panel">
      <div className="penpot-banner">
        <strong>External service</strong>
        <span>
          Penpot is not embedded in HI. This connector uses its REST API and opens its UI in the
          system browser. The access token is held for this session only.
        </span>
      </div>

      <div className="penpot-config">
        <label>
          Penpot URL
          <input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://design.penpot.app" />
        </label>
        <label>
          Access token
          <input type="password" value={token} autoComplete="off" onChange={(event) => setToken(event.target.value)} />
        </label>
        <button disabled={busy} onClick={() => void loadTeams()}>Load teams</button>
      </div>

      <div className="penpot-grid">
        <section>
          <div className="eyebrow">Teams</div>
          <select
            value={teamId}
            onChange={(event) => {
              setTeamId(event.target.value);
              void loadProjects(event.target.value);
            }}
          >
            <option value="">Choose a team</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
          <div className="eyebrow">Projects</div>
          <select
            value={projectId}
            disabled={!teamId}
            onChange={(event) => {
              setProjectId(event.target.value);
              setFileId('');
              void loadFiles(event.target.value);
            }}
          >
            <option value="">Choose a project</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
          <button disabled={busy || !projectId} onClick={() => void openProject()}>
            {penpotExternalLabel()}
          </button>
        </section>

        <section>
          <div className="eyebrow">Files</div>
          <select value={fileId} disabled={!projectId} onChange={(event) => setFileId(event.target.value)}>
            <option value="">Choose a file</option>
            {files.map((file) => <option key={file.id} value={file.id}>{file.name}</option>)}
          </select>
          <div className="penpot-inline">
            <input value={newFileName} onChange={(event) => setNewFileName(event.target.value)} placeholder="New Penpot file" />
            <button disabled={busy || !projectId} onClick={() => void createFile()}>Create file</button>
          </div>
          <div className="eyebrow">Send an HI asset</div>
          <select value={assetPath} onChange={(event) => setAssetPath(event.target.value)}>
            <option value="">Choose a Design SVG/PNG</option>
            {assetPaths.map((path) => <option key={path} value={path}>{path}</option>)}
          </select>
          <button disabled={busy || !fileId || !assetPath} onClick={() => void uploadAsset()}>
            Upload to Penpot sample asset
          </button>
        </section>
      </div>

      <p className="muted small-text">
        Load teams → choose a project → list/create files. Media upload sends an HI-designed SVG
        or PNG into the selected Penpot file. This connector never renders through Penpot and the
        Design canvas works when Penpot is not configured.
      </p>
    </div>
  );
}
