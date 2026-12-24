import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileExplorer, formatSize } from '../components/FileExplorer';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { backend, fileExt, isTauri } from '../lib/backend';
import { createOperationId, engineAdapter, IntegrationFailure, workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import type { EngineInfo, FileEntry, ScultaResult, SidecarEngineId } from '../lib/types';

const VISUAL_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'];
const SCRIPT_EXTENSION = 'sculta';

const SCULTA_TEMPLATE = `# HI 3D model — Sculta-Pipe script
# Run builds <name>.glb and <name>.png next to this file.
flange = box(4, 2, 0.4)
  | mat("brushed_steel", color=(0.55, 0.68, 0.85), metallic=0.9, roughness=0.25)
  | cut(cyl(0.5, 1))
  | cut(cyl(0.25, 1), at=[(-1.4, -0.5, 0), (-1.4, 0.5, 0), (1.4, -0.5, 0), (1.4, 0.5, 0)])
`;

function mimeFor(path: string): string {
  const ext = fileExt(path);
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'application/octet-stream';
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function extractPalette(img: HTMLImageElement): string[] {
  try {
    const canvas = document.createElement('canvas');
    const size = 80;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const counts = new Map<string, { count: number; r: number; g: number; b: number }>();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 40) continue;
      const r = Math.round(data[i] / 24) * 24;
      const g = Math.round(data[i + 1] / 24) * 24;
      const b = Math.round(data[i + 2] / 24) * 24;
      const rr = Math.min(255, r);
      const gg = Math.min(255, g);
      const bb = Math.min(255, b);
      const key = `${rr},${gg},${bb}`;
      const entry = counts.get(key) || { count: 0, r: rr, g: gg, b: bb };
      entry.count += 1;
      counts.set(key, entry);
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((c) => rgbToHex(c.r, c.g, c.b));
  } catch {
    return [];
  }
}

function uniqueScriptName(files: FileEntry[]): string {
  const taken = new Set(files.filter((f) => !f.isDir).map((f) => f.path));
  if (!taken.has('model.sculta')) return 'model.sculta';
  for (let i = 2; i < 500; i += 1) {
    const name = `model-${i}.sculta`;
    if (!taken.has(name)) return name;
  }
  return `model-${Date.now()}.sculta`;
}

export default function Design() {
  const { filesByWorkspace, openRequest, consumeOpenRequest, notify, engines, refreshWorkspaceFiles } = useApp();
  const [tab, setTab] = useState<'assets' | 'studio'>('assets');
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedScript, setSelectedScript] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string>('');
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const files = filesByWorkspace.design || [];
  const assets = useMemo(
    () => files.filter((f) => !f.isDir && VISUAL_EXTENSIONS.includes(fileExt(f.path))),
    [files],
  );
  const scripts = useMemo(
    () => files.filter((f) => !f.isDir && fileExt(f.path) === SCRIPT_EXTENSION),
    [files],
  );
  const selectedEntry = assets.find((asset) => asset.path === selected) || null;
  const designEngines = engines.filter((engine) => engine.workspace === 'design');
  const scultaEngine = designEngines.find((engine) => engine.id === 'sculta');

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'design') {
      const path = openRequest.path;
      if (path && fileExt(path) === SCRIPT_EXTENSION) {
        setTab('studio');
        setSelectedScript(path);
      } else if (path && VISUAL_EXTENSIONS.includes(fileExt(path))) {
        setTab('assets');
        setSelected(path);
      }
      consumeOpenRequest();
    }
  }, [openRequest, consumeOpenRequest]);

  // Load thumbnails for the asset grid.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const asset of assets.slice(0, 48)) {
        if (thumbs[asset.path]) {
          next[asset.path] = thumbs[asset.path];
          continue;
        }
        try {
          const b64 = await workspaceStore.readBinary('design', asset.path);
          next[asset.path] = `data:${mimeFor(asset.path)};base64,${b64}`;
        } catch {
          /* skip unreadable assets */
        }
        if (cancelled) return;
      }
      if (!cancelled) setThumbs((current) => ({ ...current, ...next }));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets]);

  const loadPreview = useCallback(async (path: string) => {
    setDimensions(null);
    setPalette([]);
    try {
      const b64 = await workspaceStore.readBinary('design', path);
      setPreview(`data:${mimeFor(path)};base64,${b64}`);
    } catch (err) {
      notify('error', 'Could not open asset', String(err));
    }
  }, [notify]);

  useEffect(() => {
    if (tab === 'assets' && selected) loadPreview(selected);
    else if (tab !== 'assets') setPreview('');
  }, [selected, loadPreview, tab]);

  useEffect(() => {
    if (!selected && assets.length) setSelected(assets[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, selected]);

  const onImageLoad = () => {
    const img = imgRef.current;
    if (!img) return;
    setDimensions({ w: img.naturalWidth, h: img.naturalHeight });
    if (selected && fileExt(selected) !== 'svg') setPalette(extractPalette(img));
    else setPalette([]);
  };

  const launch = async (engineId: SidecarEngineId, label: string) => {
    const target = selected;
    if (!target) return;
    try {
      await engineAdapter.launchSidecar(engineId, 'design', target);
      notify('success', `${label} started`, target);
    } catch (err) {
      notify('error', `Could not start ${label}`, String(err));
    }
  };

  const exportAsset = async () => {
    if (!selectedEntry) return;
    const name = selectedEntry.name;
    try {
      setBusy(true);
      if (isTauri) {
        const dest = await backend.saveDialog(name);
        if (!dest) return;
        await workspaceStore.exportFile('design', selectedEntry.path, dest);
        notify('success', 'Asset exported', dest);
      } else {
        const link = document.createElement('a');
        link.href = preview;
        link.download = name;
        link.click();
        notify('success', 'Asset exported', name);
      }
    } catch (err) {
      notify('error', 'Export failed', String(err));
    } finally {
      setBusy(false);
    }
  };

  const isVector = selected ? fileExt(selected) === 'svg' : false;
  const gimp = designEngines.find((e) => e.id === 'gimp');
  const krita = designEngines.find((e) => e.id === 'krita');
  const inkscape = designEngines.find((e) => e.id === 'inkscape');
  const sidecars: { id: SidecarEngineId; label: string; engine: EngineInfo | undefined }[] = isVector
    ? [{ id: 'inkscape', label: 'Inkscape', engine: inkscape }]
    : [
        { id: 'gimp', label: 'GIMP', engine: gimp },
        { id: 'krita', label: 'Krita', engine: krita },
      ];

  const openFromExplorer = (path: string) => {
    if (fileExt(path) === SCRIPT_EXTENSION) {
      setTab('studio');
      setSelectedScript(path);
    } else if (VISUAL_EXTENSIONS.includes(fileExt(path))) {
      setTab('assets');
      setSelected(path);
    }
  };

  return (
    <div className="workspace">
      <div className="ws-sidebar">
        <FileExplorer
          workspace="design"
          onOpen={openFromExplorer}
          activePath={tab === 'studio' ? selectedScript : selected}
          fileFilter={(entry: FileEntry) => !entry.isDir && (VISUAL_EXTENSIONS.includes(fileExt(entry.path)) || fileExt(entry.path) === SCRIPT_EXTENSION)}
          title="Creative assets"
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Publishing</div>
          <p>Use Scribus for page layout and Penpot for interface design. HI manages the assets and the 3D studio; the upstream suites handle export and print.</p>
        </div>
      </div>
      <div className="ws-main">
        <div className="tool-tabs">
          <button className={`tool-tab ${tab === 'assets' ? 'active' : ''}`} onClick={() => setTab('assets')}>
            <Icon name="palette" size={15} /> Asset library
          </button>
          <button className={`tool-tab ${tab === 'studio' ? 'active' : ''}`} onClick={() => setTab('studio')}>
            <Icon name="cube" size={15} /> 3D studio
          </button>
          <div className="tool-tabs-info">
            {tab === 'assets'
              ? `${assets.length} visual assets · colour, preview and handoff`
              : `${scripts.length} model script${scripts.length === 1 ? '' : 's'} · Sculta engine`}
          </div>
        </div>

        {tab === 'studio' ? (
          <div className="tool-surface studio-surface">
            <ModelStudio
              scripts={scripts}
              files={files}
              active={selectedScript}
              onActive={setSelectedScript}
              onChanged={() => refreshWorkspaceFiles('design')}
              notify={notify}
              engine={scultaEngine}
            />
          </div>
        ) : (
          <div className="design-layout tool-surface">
            <div className="asset-grid-pane">
              {assets.length === 0 ? (
                <EmptyState
                  icon="image"
                  title="No visual assets yet"
                  text="Import PNG, JPEG, WebP, GIF, BMP or SVG files with the upload button in the asset list. They appear here with previews and colour analysis."
                />
              ) : (
                <div className="asset-grid">
                  {assets.map((asset) => (
                    <button
                      key={asset.path}
                      className={`asset-card ${selected === asset.path ? 'active' : ''}`}
                      onClick={() => setSelected(asset.path)}
                      title={asset.path}
                    >
                      <div className="asset-thumb">
                        {thumbs[asset.path] ? (
                          <img src={thumbs[asset.path]} alt={asset.name} />
                        ) : (
                          <Icon name="image" size={22} />
                        )}
                      </div>
                      <span className="asset-name">{asset.name}</span>
                      <span className="asset-meta">{formatSize(asset.size)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="asset-inspector">
              {!selectedEntry && (
                <EmptyState icon="palette" title="Asset inspector" text="Select an asset to preview it, inspect its palette and hand it to a creative suite." />
              )}
              {selectedEntry && (
                <>
                  <div className="asset-preview">
                    <img ref={imgRef} src={preview} alt={selectedEntry.name} onLoad={onImageLoad} />
                  </div>
                  <div className="pane-heading compact">
                    <div>
                      <h3>{selectedEntry.name}</h3>
                      <span className="muted small-text">{selected}</span>
                    </div>
                    <button className="btn ghost small" onClick={exportAsset} disabled={busy}>
                      <Icon name="download" size={13} /> Export
                    </button>
                  </div>
                  <dl className="meta-list inline compact">
                    <div>
                      <dt>Format</dt>
                      <dd>{fileExt(selectedEntry.path).toUpperCase()}</dd>
                    </div>
                    <div>
                      <dt>File size</dt>
                      <dd>{formatSize(selectedEntry.size)}</dd>
                    </div>
                    {dimensions && (
                      <div>
                        <dt>Dimensions</dt>
                        <dd>{dimensions.w} × {dimensions.h}</dd>
                      </div>
                    )}
                  </dl>

                  {palette.length > 0 && (
                    <div className="palette-block">
                      <div className="eyebrow">Palette from image</div>
                      <div className="swatches">
                        {palette.map((hex) => (
                          <button
                            key={hex}
                            className="swatch"
                            title={`${hex} — click to copy`}
                            style={{ background: hex }}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(hex);
                                notify('success', 'Colour copied', hex);
                              } catch {
                                notify('info', 'Colour', hex);
                              }
                            }}
                          />
                        ))}
                      </div>
                      <div className="swatch-labels">{palette.slice(0, 5).join(' · ')}</div>
                    </div>
                  )}

                  <div className="sidecar-block">
                    <div className="eyebrow">Send to creative suite</div>
                    {sidecars.map(({ id, label, engine }) => (
                      <div className="sidecar-row" key={id}>
                        <div>
                          <strong>{label}</strong>
                          <span className="engine-project">{engine?.project}</span>
                          <span className="engine-detail">{engine?.available ? 'Detected on this device.' : engine?.detail}</span>
                        </div>
                        {engine?.available ? (
                          <button className="btn small" onClick={() => launch(id, label)}>
                            <Icon name="external" size={12} /> Open
                          </button>
                        ) : (
                          <StatusPill ok={false} label="Not detected" />
                        )}
                      </div>
                    ))}
                    <p className="muted small-text">Open in page layout (Scribus) and interface design (Penpot) are on the next integration increment.</p>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ModelStudio({
  scripts,
  files,
  active,
  onActive,
  onChanged,
  notify,
  engine,
}: {
  scripts: FileEntry[];
  files: FileEntry[];
  active: string | null;
  onActive: (path: string | null) => void;
  onChanged: () => Promise<unknown> | void;
  notify: (kind: 'success' | 'info' | 'error', title: string, detail?: string) => void;
  engine: EngineInfo | undefined;
}) {
  const [text, setText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeOperationId, setActiveOperationId] = useState<string | null>(null);
  const [result, setResult] = useState<ScultaResult | null>(null);
  const [render, setRender] = useState('');

  const pngPathFor = (path: string) => path.replace(/\.sculta$/i, '.png');

  const loadRender = useCallback(async (path: string) => {
    try {
      const b64 = await workspaceStore.readBinary('design', pngPathFor(path));
      setRender(`data:image/png;base64,${b64}`);
    } catch {
      setRender('');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    if (!active) {
      setText('');
      setDirty(false);
      setRender('');
      return;
    }
    (async () => {
      try {
        const content = await workspaceStore.readText('design', active);
        if (cancelled) return;
        setText(content);
        setDirty(false);
      } catch (err) {
        if (!cancelled) notify('error', 'Could not open Sculta script', String(err));
      }
      if (!cancelled) await loadRender(active);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, loadRender]);

  useEffect(() => {
    if (!active && scripts.length) onActive(scripts[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scripts, active]);

  const createScript = async () => {
    const name = uniqueScriptName(files);
    try {
      await workspaceStore.writeText('design', name, SCULTA_TEMPLATE, false);
      await onChanged();
      onActive(name);
      setText(SCULTA_TEMPLATE);
      setDirty(false);
      setResult(null);
      setRender('');
      notify('success', 'Sculta script created', name);
    } catch (err) {
      notify('error', 'Could not create script', String(err));
    }
  };

  const save = async (): Promise<boolean> => {
    if (!active) return false;
    try {
      await workspaceStore.writeText('design', active, text);
      setDirty(false);
      await onChanged();
      return true;
    } catch (err) {
      notify('error', 'Save failed', String(err));
      return false;
    }
  };

  const run = async () => {
    if (!active) return;
    const operationId = createOperationId('sculta');
    setActiveOperationId(operationId);
    setBusy(true);
    try {
      if (dirty) {
        const saved = await save();
        if (!saved) return;
      }
      const res = await engineAdapter.runSculta(active, operationId);
      setResult(res);
      await loadRender(active);
      await onChanged();
      if (res.exitCode === 0) {
        notify('success', 'Model built', res.outputs.length ? `Outputs: ${res.outputs.join(', ')}` : 'Sculta finished with no output files.');
      } else {
        notify('error', 'Sculta reported an error', res.stderr.trim().split('\n').slice(-1)[0] || `Exit code ${res.exitCode}`);
      }
    } catch (err) {
      setResult(null);
      if (err instanceof IntegrationFailure && err.code === 'cancelled') {
        notify('info', 'Sculta build cancelled', 'The active build process was stopped.');
      } else {
        notify('error', 'Sculta failed', String(err));
      }
    } finally {
      setBusy(false);
      setActiveOperationId(null);
    }
  };

  const cancelBuild = async () => {
    if (!activeOperationId) return;
    try {
      const cancelled = await engineAdapter.cancel(activeOperationId);
      if (!cancelled) notify('info', 'Build is finishing', 'No active Sculta process was available to cancel.');
    } catch (err) {
      notify('error', 'Could not cancel build', String(err));
    }
  };

  return (
    <div className="studio-layout">
      <div className="studio-list">
        <div className="pane-heading compact">
          <div>
            <h3>Model scripts</h3>
            <span className="muted small-text">Sculta-Pipe · .sculta</span>
          </div>
          <button className="btn small" onClick={createScript} title="Create a new Sculta script">
            <Icon name="plus" size={12} /> New
          </button>
        </div>
        {scripts.length === 0 ? (
          <p className="muted small-text">Create a script to start modelling. The template makes a flanged plate and renders a preview.</p>
        ) : (
          <div className="studio-scripts">
            {scripts.map((script) => (
              <button
                key={script.path}
                className={`studio-script ${active === script.path ? 'active' : ''}`}
                onClick={() => onActive(script.path)}
                title={script.path}
              >
                <Icon name="cube" size={13} />
                <span>{script.path}</span>
              </button>
            ))}
          </div>
        )}
        <div className="studio-engine">
          <div className="eyebrow">Engine</div>
          <div className="sidecar-row">
            <div>
              <strong>Sculta</strong>
              <span className="engine-project">{engine?.project || 'wrong-nebula/sculta'}</span>
              <span className="engine-detail">
                {engine?.available ? `Sculta CLI detected${engine.version ? ` · ${engine.version}` : ''}.` : engine?.detail || 'Sculta is detected in the desktop app.'}
              </span>
            </div>
            {engine?.available ? <StatusPill ok label="Ready" /> : <StatusPill ok={false} label="Not ready" />}
          </div>
        </div>
      </div>

      <div className="studio-work">
        {!active ? (
          <EmptyState
            icon="cube"
            title="3D studio"
            text="Write a Sculta-Pipe script, then press Build. Sculta creates a GLB model and a studio PNG preview in the Design workspace."
          />
        ) : (
          <>
            <div className="pane-heading compact">
              <div>
                <h3>{active}</h3>
                <span className="muted small-text">{dirty ? 'Unsaved changes' : 'Saved in the Design workspace'}</span>
              </div>
              <div className="studio-actions">
                <button className="btn ghost small" onClick={save} disabled={busy || !dirty}>
                  <Icon name="save" size={13} /> Save
                </button>
                <button className="btn primary small" onClick={run} disabled={busy}>
                  <Icon name="play" size={13} /> {busy ? 'Building…' : 'Build model'}
                </button>
                {busy && <button className="btn ghost small" onClick={cancelBuild}>Cancel build</button>}
              </div>
            </div>
            <div className="studio-columns">
              <div className="studio-editor">
                <textarea
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    setDirty(true);
                  }}
                  spellCheck={false}
                  aria-label="Sculta-Pipe script"
                />
              </div>
              <div className="studio-output">
                <div className="eyebrow">Render preview</div>
                {render ? (
                  <div className="studio-render">
                    <img src={render} alt={`Studio render of ${active}`} />
                  </div>
                ) : (
                  <p className="muted small-text">No render yet. Press Build model to run Sculta and write a PNG preview and GLB file next to the script.</p>
                )}
                {result && (
                  <div className="studio-result">
                    <div className="studio-result-head">
                      <StatusPill ok={result.exitCode === 0} label={result.exitCode === 0 ? 'Build succeeded' : `Exit code ${result.exitCode}`} />
                      {result.outputs.length > 0 && <span className="muted small-text">{result.outputs.join(' · ')}</span>}
                    </div>
                    {(result.stderr.trim() || result.stdout.trim()) && (
                      <pre className="studio-log">{[result.stderr.trim(), result.stdout.trim()].filter(Boolean).join('\n\n')}</pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
