import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileExplorer, formatSize } from '../components/FileExplorer';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { ModulePlaceholder, WorkspaceModuleBar, resolveModule, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES } from '../lib/workspaceModules';
import { backend, fileExt, isTauri } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import type { FileEntry } from '../lib/types';
import { RasterEditor } from '../components/RasterEditor';
import { PaintEditor } from '../components/PaintEditor';
import { AnimationEditor } from '../components/AnimationEditor';
import { VectorEditor } from '../components/VectorEditor';
import { LayoutEditor } from '../components/LayoutEditor';
import { InterfaceDesignEditor } from '../components/InterfaceDesignEditor';
import { paletteExport, paletteFileName, type PaletteFormat } from '../lib/palette';

const VISUAL_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'];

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

export default function Design() {
  const { filesByWorkspace, openRequest, consumeOpenRequest, notify, refreshWorkspaceFiles } = useApp();
  const [moduleId, setModuleId] = useWorkspaceModule('design', 'assets');
  const activeModule = resolveModule('design', moduleId);
  const tab: 'assets' | 'studio' | 'raster' | 'paint' | 'animation' | 'vector' | 'layout' | 'interface' | 'none' =
    moduleId === 'modeling'
      ? 'studio'
      : moduleId === 'assets'
        ? 'assets'
        : moduleId === 'raster'
          ? 'raster'
          : moduleId === 'paint'
            ? 'paint'
            : moduleId === 'animation'
              ? 'animation'
              : moduleId === 'vector'
                ? 'vector'
                : moduleId === 'layout'
                  ? 'layout'
                  : moduleId === 'interface'
                    ? 'interface'
                    : 'none';
  const setTab = (id: 'assets' | 'studio') => setModuleId(id === 'studio' ? 'modeling' : 'assets');
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedScript, setSelectedScript] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string>('');
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [paletteFormat, setPaletteFormat] = useState<PaletteFormat>('json');
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const files = filesByWorkspace.design || [];
  const assets = useMemo(
    () => files.filter((f) => !f.isDir && VISUAL_EXTENSIONS.includes(fileExt(f.path))),
    [files],
  );
  const scripts = useMemo(
    () => files.filter((f) => !f.isDir && fileExt(f.path) === 'sculta'),
    [files],
  );
  const selectedEntry = assets.find((asset) => asset.path === selected) || null;

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'design') {
      const path = openRequest.path;
      if (path && fileExt(path) === 'sculta') {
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

  const savePalette = async () => {
    if (!selectedEntry || palette.length === 0) return;
    try {
      const target = paletteFileName(selectedEntry.name, paletteFormat);
      await workspaceStore.writeText(
        'design',
        target,
        paletteExport(palette, selectedEntry.name, paletteFormat),
      );
      notify('success', 'Palette saved', target);
      void refreshWorkspaceFiles('design');
    } catch (err) {
      notify('error', 'Could not save palette', String(err));
    }
  };

  const openFromExplorer = (path: string) => {
    if (fileExt(path) === 'sculta') {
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
          fileFilter={(entry: FileEntry) => !entry.isDir && (VISUAL_EXTENSIONS.includes(fileExt(entry.path)) || fileExt(entry.path) === 'sculta')}
          title="Creative assets"
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Design engines</div>
          <p>HI-owned raster operations run in the Raster module. Painting, vector, page-layout, interface-design and 3D engines remain in progress. Reference suites are study material only.</p>
        </div>
      </div>
      <div className="ws-main">
        <WorkspaceModuleBar
          workspace="design"
          modules={WORKSPACE_MODULES.design}
          active={moduleId}
          onSelect={setModuleId}
          meta={
            <span className="tool-tabs-info">
              {tab === 'assets'
                ? `${assets.length} visual assets`
                : tab === 'raster'
                  ? selected || 'Select an asset in Assets'
                  : tab === 'paint'
                    ? selected || 'Blank painting'
                    : tab === 'animation'
                      ? selected || 'Blank animation'
                    : tab === 'vector'
                      ? 'Editable SVG'
                    : tab === 'layout'
                      ? 'A3 layout'
                    : tab === 'interface'
                      ? 'Components'
                  : tab === 'studio'
                    ? `${scripts.length} model script${scripts.length === 1 ? '' : 's'}`
                    : `${assets.length} assets · ${scripts.length} scripts`}
            </span>
          }
        />

        {tab === 'none' ? (
          <div className="tool-surface">
            <ModulePlaceholder workspace="design" module={activeModule} />
          </div>
        ) : tab === 'raster' ? (
          <div className="tool-surface raster-surface">
            <RasterEditor
              assetPath={selected}
              onSaved={() => void refreshWorkspaceFiles('design')}
            />
          </div>
        ) : tab === 'paint' ? (
          <div className="tool-surface raster-surface">
            <PaintEditor
              assetPath={selected}
              onSaved={() => void refreshWorkspaceFiles('design')}
            />
          </div>
        ) : tab === 'animation' ? (
          <div className="tool-surface raster-surface">
            <AnimationEditor
              assetPath={selected}
              onSaved={() => void refreshWorkspaceFiles('design')}
            />
          </div>
        ) : tab === 'vector' ? (
          <div className="tool-surface vector-surface">
            <VectorEditor />
          </div>
        ) : tab === 'layout' ? (
          <div className="tool-surface layout-surface">
            <LayoutEditor />
          </div>
        ) : tab === 'interface' ? (
          <div className="tool-surface interface-surface">
            <InterfaceDesignEditor />
          </div>
        ) : tab === 'studio' ? (
          <div className="tool-surface studio-surface">
            <ModelStudio scripts={scripts} active={selectedScript} onActive={setSelectedScript} />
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
                <EmptyState icon="palette" title="Asset inspector" text="Select an asset to preview it and inspect its colour palette." />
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
                    <div className="toolbar-group">
                      <button className="btn ghost small" onClick={() => setModuleId('raster')}>
                        Edit in raster
                      </button>
                      <button className="btn ghost small" onClick={() => setModuleId('paint')}>
                        Paint
                      </button>
                      <button className="btn ghost small" onClick={exportAsset} disabled={busy}>
                        <Icon name="download" size={13} /> Export
                      </button>
                    </div>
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
                      <div className="raster-row">
                        <select
                          value={paletteFormat}
                          onChange={(event) => setPaletteFormat(event.target.value as PaletteFormat)}
                          aria-label="Palette export format"
                        >
                          <option value="json">JSON</option>
                          <option value="css">CSS variables</option>
                          <option value="scss">SCSS variables</option>
                        </select>
                        <button className="btn ghost small" onClick={() => void savePalette()}>
                          Save palette
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="sidecar-block">
                    <div className="eyebrow">Design engines — planned</div>
                    <div className="sidecar-row">
                      <div>
                        <strong>HI solid modeller</strong>
                        <span className="engine-project">DS-15 · Sprint S10</span>
                        <span className="engine-detail">3D modelling is not yet available. The Sculta CLI integration was a prohibited reference-project dependency and has been removed in Sprint S0.</span>
                      </div>
                      <StatusPill ok={false} label="Not yet available" />
                    </div>
                    <div className="sidecar-row">
                      <div>
                        <strong>HI raster and paint engines</strong>
                        <span className="engine-project">DS-1..DS-5 · Raster and Paint modules</span>
                        <span className="engine-detail">Raster adjustments, transforms, fill-layer compositing and export are available, along with brush/eraser painting and cached presets. Selections, filters, vector and layout engines remain in progress.</span>
                      </div>
                      <StatusPill ok label="Available" />
                    </div>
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
  active,
  onActive,
}: {
  scripts: FileEntry[];
  active: string | null;
  onActive: (path: string | null) => void;
}) {
  const [text, setText] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!active) {
      setText('');
      setDirty(false);
      return;
    }
    (async () => {
      try {
        const content = await workspaceStore.readText('design', active);
        if (cancelled) return;
        setText(content);
        setDirty(false);
      } catch {
        if (!cancelled) {
          setText('');
          setDirty(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    if (!active && scripts.length) onActive(scripts[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scripts, active]);

  const save = async () => {
    if (!active) return;
    try {
      await workspaceStore.writeText('design', active, text);
      setDirty(false);
    } catch {
      /* the unavailable state below explains the engine status */
    }
  };

  return (
    <div className="studio-layout">
      <div className="studio-list">
        <div className="pane-heading compact">
          <div>
            <h3>Model scripts</h3>
            <span className="muted small-text">3D studio · .sculta</span>
          </div>
        </div>
        {scripts.length === 0 ? (
          <p className="muted small-text">No model scripts in this workspace yet.</p>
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
              <strong>HI solid modeller</strong>
              <span className="engine-project">DS-15 · Sprint S10</span>
              <span className="engine-detail">
                3D modelling is not yet available. The Sculta CLI integration was a prohibited
                reference-project dependency and has been removed in Sprint S0.
              </span>
            </div>
            <StatusPill ok={false} label="Not yet available" />
          </div>
        </div>
      </div>

      <div className="studio-work">
        {!active ? (
          <EmptyState
            icon="cube"
            title="3D studio"
            text="3D modelling is not yet available. The HI-owned solid modeller (DS-15) is planned for Sprint S10."
          />
        ) : (
          <>
            <div className="pane-heading compact">
              <div>
                <h3>{active}</h3>
                <span className="muted small-text">{dirty ? 'Unsaved changes' : 'Saved in the Design workspace'}</span>
              </div>
              <div className="studio-actions">
                <button className="btn ghost small" onClick={save} disabled={!dirty}>
                  <Icon name="save" size={13} /> Save
                </button>
              </div>
            </div>
            <div className="engine-unavailable">
              <strong>3D modelling — not yet available</strong>
              <p>
                The HI-owned solid modeller (DS-15) is planned for Sprint S10. The Sculta CLI
                build integration was a prohibited reference-project dependency and has been
                removed in Sprint S0. Existing script files remain readable above.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
