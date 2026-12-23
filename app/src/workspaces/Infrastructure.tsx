import { useCallback, useEffect, useState } from 'react';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { backend } from '../lib/backend';
import { useApp } from '../lib/context';
import type { ProbeResult } from '../lib/types';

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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const text = await backend.readWorkspaceText('shared-infrastructure', SERVICES_FILE);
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
      await backend.writeWorkspaceText('shared-infrastructure', SERVICES_FILE, JSON.stringify(next, null, 2), true);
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
      const result = await backend.probeUrl(service.url.trim());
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
          <div className="tool-tab active">
            <Icon name="infra" size={15} /> Service registry
          </div>
          <div className="tool-tabs-info">{services.length} services · live status checks from the desktop app</div>
        </div>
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
      </div>
    </div>
  );
}
