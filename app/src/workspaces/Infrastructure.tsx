import { useCallback, useEffect, useState } from 'react';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { backend } from '../lib/backend';
import { serviceAdapter, workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { WORKSPACES, type ProbeResult } from '../lib/types';

interface ServiceEntry {
  id: string;
  name: string;
  project: string;
  url: string;
  note: string;
}

const SERVICES_FILE = 'services.json';

const DEFAULT_SERVICES: ServiceEntry[] = [
  { id: 'nextcloud', name: 'Nextcloud', project: 'Nextcloud', url: 'http://localhost:8080', note: 'Files, calendars, contacts and collaboration.' },
  { id: 'keycloak', name: 'Keycloak', project: 'Keycloak', url: 'http://localhost:8090', note: 'Accounts, roles and single sign-on.' },
  { id: 'node-red', name: 'Node-RED', project: 'Node-RED', url: 'http://localhost:1880', note: 'Workflow automation and integrations.' },
  { id: 'syncthing', name: 'Syncthing', project: 'Syncthing', url: 'http://localhost:8384', note: 'Device-to-device sync.' },
  { id: 'orthanc', name: 'Orthanc', project: 'Orthanc', url: 'http://localhost:8042', note: 'Medical imaging and DICOM.' },
  { id: 'gitea', name: 'Gitea', project: 'Gitea', url: 'http://localhost:3000', note: 'Repositories, issues and code review.' },
  { id: 'onlyoffice', name: 'ONLYOFFICE DocumentServer', project: 'ONLYOFFICE', url: 'http://localhost:8000', note: 'Collaborative document editing.' },
  { id: 'grist', name: 'Grist', project: 'Grist', url: 'http://localhost:8484', note: 'Relational spreadsheets and reporting.' },
];

type ProbeState = { state: 'idle' | 'checking' | 'done'; result?: ProbeResult };

export default function Infrastructure() {
  const { notify, refreshWorkspaceFiles, engines, refreshEngines, enginesLoading } = useApp();
  const [services, setServices] = useState<ServiceEntry[]>(DEFAULT_SERVICES);
  const [saved, setSaved] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [probes, setProbes] = useState<Record<string, ProbeState>>({});
  const [newService, setNewService] = useState({ name: '', url: '' });
  const [infraTool, setInfraTool] = useState<'services' | 'backups'>('services');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupLog, setBackupLog] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const text = await workspaceStore.readText('shared-infrastructure', SERVICES_FILE);
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length) {
        setServices(parsed);
        setSaved(JSON.stringify(parsed));
      }
    } catch {
      setServices(DEFAULT_SERVICES);
      setSaved(JSON.stringify(DEFAULT_SERVICES));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const persist = async (next: ServiceEntry[]) => {
    setServices(next);
    try {
      await workspaceStore.writeText('shared-infrastructure', SERVICES_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles('shared-infrastructure');
      setSaved(JSON.stringify(next));
      notify('success', 'Service addresses saved', SERVICES_FILE);
    } catch (err) {
      notify('error', 'Could not save services', String(err));
    }
  };

  const checkOne = async (service: ServiceEntry) => {
    if (!service.url.trim()) {
      notify('error', 'No address', `Add an address for ${service.name}.`);
      return;
    }
    setProbes((current) => ({ ...current, [service.id]: { state: 'checking' } }));
    try {
      const result = await serviceAdapter.probe(service.url.trim());
      setProbes((current) => ({ ...current, [service.id]: { state: 'done', result } }));
    } catch (err) {
      setProbes((current) => ({
        ...current,
        [service.id]: { state: 'done', result: { ok: false, status: 0, latencyMs: 0, error: String(err) } },
      }));
    }
  };

  const checkAll = async () => {
    for (const service of services) {
      // Sequential to keep local services responsive.
      // eslint-disable-next-line no-await-in-loop
      await checkOne(service);
    }
  };

  const updateUrl = (id: string, url: string) => {
    setServices((current) => current.map((service) => (service.id === id ? { ...service, url } : service)));
  };

  const addService = () => {
    const name = newService.name.trim();
    const url = newService.url.trim();
    if (!name || !url) {
      notify('error', 'Name and address are required', 'Add a name and an http address.');
      return;
    }
    if (!/^https?:\/\//.test(url)) {
      notify('error', 'Invalid address', 'Use an address that starts with http:// or https://');
      return;
    }
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `service-${Date.now()}`;
    persist([...services, { id, name, project: name, url, note: 'Custom local service.' }]);
    setNewService({ name: '', url: '' });
  };

  const createBackup = async () => {
    if (!backend.isDesktop) {
      notify('error', 'Backups need the desktop app', 'Open HI as a desktop app to create or restore a workspace backup.');
      return;
    }
    setBackupBusy(true);
    try {
      const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
      const dest = await backend.saveDialog(`hi-workspace-backup-${stamp}.zip`);
      if (!dest) return;
      const result = await backend.createBackup(dest);
      const line = `${new Date().toLocaleString()} · Backup created: ${result.files} files (${(result.bytes / 1024).toFixed(1)} KB) → ${result.path}`;
      setBackupLog((current) => [line, ...current].slice(0, 10));
      await refreshWorkspaceFiles('shared-infrastructure');
      notify('success', 'Backup created', `${result.files} files saved to ${result.path}`);
    } catch (err) {
      notify('error', 'Backup failed', String(err));
      setBackupLog((current) => [`${new Date().toLocaleString()} · Backup failed: ${String(err)}`, ...current].slice(0, 10));
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreBackup = async () => {
    if (!backend.isDesktop) {
      notify('error', 'Restore needs the desktop app', 'Open HI as a desktop app to restore a workspace backup.');
      return;
    }
    setBackupBusy(true);
    try {
      const archive = await backend.pickArchive();
      if (!archive) return;
      const ok = window.confirm(
        'Restore workspace files from this backup?\n\nHI first copies all current workspace data to a safety folder. Files with the same path are replaced. Files that exist only now stay in place. No file is deleted silently.',
      );
      if (!ok) return;
      const result = await backend.restoreBackup(archive);
      for (const ws of WORKSPACES) {
        // Refresh each workspace so open explorers show the restored files.
        // eslint-disable-next-line no-await-in-loop
        await refreshWorkspaceFiles(ws.id).catch(() => undefined);
      }
      const line = `${new Date().toLocaleString()} · Restored ${result.files} files from ${archive}. Safety copy: ${result.safetyBackup}`;
      setBackupLog((current) => [line, ...current].slice(0, 10));
      await refreshWorkspaceFiles('shared-infrastructure');
      notify('success', 'Backup restored', `${result.files} files restored. Safety copy kept at ${result.safetyBackup}`);
    } catch (err) {
      notify('error', 'Restore failed', String(err));
      setBackupLog((current) => [`${new Date().toLocaleString()} · Restore failed: ${String(err)}`, ...current].slice(0, 10));
    } finally {
      setBackupBusy(false);
    }
  };

  const infraEngines = engines.filter((engine) => engine.workspace === 'shared-infrastructure');
  const dirty = JSON.stringify(services) !== saved;

  if (loading) return <div className="pane-message padded">Loading service registry…</div>;

  return (
    <div className="workspace">
      <div className="ws-sidebar">
        <div className="explorer-head">
          <span className="eyebrow">Shared services</span>
          <button className="icon-btn" title="Reload registry" onClick={load}>
            <Icon name="refresh" size={15} />
          </button>
        </div>
        <div className="ws-sidebar-note top">
          <p>HI shares these local services across its workspaces. Point each entry at a running service, then check its status.</p>
          <p className="muted small-text">Registry file: {SERVICES_FILE}</p>
        </div>
        <div className="infra-side-section">
          <div className="eyebrow">Add a service</div>
          <input
            placeholder="Name"
            value={newService.name}
            onChange={(event) => setNewService({ ...newService, name: event.target.value })}
          />
          <input
            placeholder="http://localhost:port"
            value={newService.url}
            onChange={(event) => setNewService({ ...newService, url: event.target.value })}
            onKeyDown={(event) => event.key === 'Enter' && addService()}
          />
          <button className="btn small" onClick={addService}>
            <Icon name="plus" size={13} /> Add service
          </button>
        </div>
        <div className="ws-sidebar-note">
          <div className="eyebrow">Shared infrastructure tools</div>
          {infraEngines.map((engine) => (
            <div className="mini-engine" key={engine.id}>
              <div>
                <strong>{engine.name}</strong>
                <span className="engine-project">{engine.project}</span>
              </div>
              <StatusPill ok={engine.available} label={engine.available ? (engine.version || 'Detected') : 'Not detected'} />
            </div>
          ))}
          {infraEngines.length === 0 && <p className="muted small-text">No infrastructure tools detected yet.</p>}
          <button className="btn ghost small" onClick={refreshEngines} disabled={enginesLoading}>
            <Icon name="refresh" size={12} /> Re-check tools
          </button>
        </div>
      </div>
      <div className="ws-main">
        <div className="tool-tabs">
          <button className={`tool-tab ${infraTool === 'services' ? 'active' : ''}`} onClick={() => setInfraTool('services')}>
            <Icon name="infra" size={15} /> Service registry
          </button>
          <button className={`tool-tab ${infraTool === 'backups' ? 'active' : ''}`} onClick={() => setInfraTool('backups')}>
            <Icon name="save" size={15} /> Backup & restore
          </button>
          <div className="tool-tabs-info">
            {infraTool === 'services' ? `${services.length} services · live status checks` : 'Workspace archives with safety copies'}
          </div>
        </div>
        {infraTool === 'backups' ? (
          <div className="tool-surface infra-surface backups-surface">
            <div className="backup-hero">
              <div>
                <div className="eyebrow">Local data protection</div>
                <h2 className="serif">Backup all workspace files</h2>
                <p className="muted">
                  A backup is a standard zip archive of every workspace folder, including saved versions in <code>.history</code>.
                  Restore replaces matching paths and keeps the current data in a safety folder first. Backup files contain user data: store them securely.
                </p>
              </div>
              <div className="toolbar-group">
                <button className="btn primary small" onClick={createBackup} disabled={backupBusy}>
                  <Icon name="download" size={13} /> {backupBusy ? 'Working…' : 'Create backup…'}
                </button>
                <button className="btn small" onClick={restoreBackup} disabled={backupBusy}>
                  <Icon name="upload" size={13} /> Restore backup…
                </button>
              </div>
            </div>
            {!backend.isDesktop && (
              <div className="banner info"><div>Backup and restore run in the HI desktop app. Browser preview can edit workspace files but cannot write archives to disk.</div></div>
            )}
            <div className="backup-notes">
              <div className="model-section">
                <h3>How restore works</h3>
                <ul className="help-steps">
                  <li>HI checks that the archive has a valid HI backup manifest before changing anything.</li>
                  <li>It copies all current workspace data to <code>restore-safety/&lt;timestamp&gt;</code> in the HI data folder.</li>
                  <li>It restores only paths under <code>workspaces/&lt;workspace-id&gt;/</code>. Unsafe archive paths are skipped.</li>
                  <li>Files that exist only in the current data are not deleted.</li>
                </ul>
              </div>
              <div className="model-section">
                <h3>Backup tools detected</h3>
                <p className="muted small-text">Restic is detected as an optional external tool. HI's built-in archive works without any extra install. Restic runs stay external for now.</p>
              </div>
            </div>
            <div className="model-section">
              <h3>Activity</h3>
              {backupLog.length === 0 && <p className="muted">No backups or restores in this session yet.</p>}
              {backupLog.map((line, index) => (
                <div key={index} className="backup-log-row">{line}</div>
              ))}
            </div>
          </div>
        ) : (
        <div className="tool-surface infra-surface">
          <div className="infra-toolbar">
            <button className="btn primary small" onClick={checkAll}>
              <Icon name="refresh" size={13} /> Check all statuses
            </button>
            <button className="btn small" onClick={() => persist(services)} disabled={!dirty}>
              <Icon name="save" size={13} /> Save addresses
            </button>
            {!backend.isDesktop && <span className="muted small-text">Status checks need the HI desktop app.</span>}
          </div>
          {services.length === 0 && <EmptyState icon="globe" title="No services configured" text="Add a local service in the sidebar." />}
          <div className="service-grid">
            {services.map((service) => {
              const probe = probes[service.id];
              const result = probe?.state === 'done' ? probe.result : undefined;
              const online = !!result?.ok;
              let statusLabel = 'Not checked';
              if (probe?.state === 'checking') statusLabel = 'Checking…';
              if (result) statusLabel = online ? `Online · HTTP ${result.status} · ${result.latencyMs} ms` : 'Offline';
              return (
                <div className="service-card" key={service.id}>
                  <div className="service-head">
                    <div>
                      <span className="eyebrow">{service.project}</span>
                      <h3>{service.name}</h3>
                    </div>
                    <span className={`pill ${online ? 'ok' : 'off'}`}>
                      <span className="pill-dot" />
                      {statusLabel}
                    </span>
                  </div>
                  <p className="service-note">{service.note}</p>
                  <div className="service-url-row">
                    <input
                      value={service.url}
                      onChange={(event) => updateUrl(service.id, event.target.value)}
                      placeholder="http://localhost:port"
                      spellCheck={false}
                    />
                    <button className="btn small" onClick={() => checkOne(service)} disabled={probe?.state === 'checking'}>
                      Check
                    </button>
                  </div>
                  {result && !online && (
                    <div className="probe-error" title={result.error}>
                      {result.error || 'No response'}
                    </div>
                  )}
                  {result && online && result.status >= 400 && (
                    <div className="muted small-text">The service answered, but the request returned HTTP {result.status}. Check the address or sign-in.</div>
                  )}
                  <div className="service-foot">
                    <span className="muted small-text">id: {service.id}</span>
                    {!DEFAULT_SERVICES.some((item) => item.id === service.id) && (
                      <button
                        className="btn ghost small danger"
                        onClick={() => persist(services.filter((item) => item.id !== service.id))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
