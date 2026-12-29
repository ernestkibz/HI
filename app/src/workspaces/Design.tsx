import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileExplorer, formatSize } from '../components/FileExplorer';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { ModulePlaceholder, WorkspaceModuleBar, resolveModule, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES } from '../lib/workspaceModules';
import { backend, base64ToBytes, bytesToBase64, fileExt, isTauri } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import type { FileEntry } from '../lib/types';
import { RasterEditor } from '../components/RasterEditor';
import { PaintEditor } from '../components/PaintEditor';
import { AnimationEditor } from '../components/AnimationEditor';
import { VectorEditor } from '../components/VectorEditor';
import { LayoutEditor } from '../components/LayoutEditor';
import { InterfaceDesignEditor } from '../components/InterfaceDesignEditor';
import { SolidModelEditor } from '../components/SolidModelEditor';
import { PenpotPanel } from '../components/PenpotPanel';
import { describeSwatch, paletteExport, paletteFileName, paletteImport, paletteToAse, parseAse, type PaletteFormat } from '../lib/palette';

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

function swatchTitle(hex: string): string {
  const detail = describeSwatch(hex);
  if (!detail) return `${hex} — click to copy`;
  return `${detail.hex} · ${detail.rgb} · ${detail.hsl} · ${detail.hsv} — click to copy`;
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
  const tab: 'assets' | 'solid' | 'penpot' | 'raster' | 'paint' | 'animation' | 'vector' | 'layout' | 'interface' | 'none' =
    moduleId === 'modeling'
      ? 'solid'
      : moduleId === 'penpot'
        ? 'penpot'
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

  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string>('');
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [paletteInfo, setPaletteInfo] = useState<{ sampledPixels: number; transparentPixels: number } | null>(null);
  const [paletteFormat, setPaletteFormat] = useState<PaletteFormat>('json');
  const [paletteName, setPaletteName] = useState('');
  const [selectedPalette, setSelectedPalette] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const paletteRequest = useRef(0);

  const files = filesByWorkspace.design || [];
  const assets = useMemo(
    () => files.filter((f) => !f.isDir && VISUAL_EXTENSIONS.includes(fileExt(f.path))),
    [files],
  );

  const selectedEntry = assets.find((asset) => asset.path === selected) || null;

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'design') {
      const path = openRequest.path;
      if (path && VISUAL_EXTENSIONS.includes(fileExt(path))) {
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
    setPaletteInfo(null);
    setSelectedPalette(null);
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
    const request = ++paletteRequest.current;
    const path = selected;
    setDimensions({ w: img.naturalWidth, h: img.naturalHeight });
    setPaletteInfo(null);
    if (path && fileExt(path) !== 'svg' && isTauri) {
      setPalette([]);
      backend
        .extractImagePalette('design', path, 8)
        .then((result) => {
          if (paletteRequest.current !== request) return;
          setPalette(result.colors);
          setPaletteInfo({ sampledPixels: result.sampledPixels, transparentPixels: result.transparentPixels });
        })
        .catch((err) => {
          if (paletteRequest.current !== request) return;
          notify('error', 'Palette extraction failed', String(err));
          setPalette(extractPalette(img));
        });
    } else if (path && fileExt(path) !== 'svg') {
      setPalette(extractPalette(img));
    } else {
      setPalette([]);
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

  const paletteFiles = useMemo(
    () => files.filter((file) => !file.isDir && /(^|\/)\.hi\/palettes\//.test(file.path) && /\.(json|ase)$/i.test(file.path)),
    [files],
  );

  const paletteBaseName = (path: string) => (path.split('/').pop() ?? '').replace(/\.(json|ase)$/i, '');

  const savePaletteAs = async () => {
    if (palette.length === 0) return;
    const name = paletteName.trim() || 'palette';
    try {
      const target = paletteFileName(name, paletteFormat);
      if (paletteFiles.some((file) => file.path === target)) {
        const overwrite = window.confirm(`A palette named "${name}" already exists. Overwrite it?`);
        if (!overwrite) return;
      }
      if (paletteFormat === 'ase') {
        await workspaceStore.writeBinary('design', target, bytesToBase64(paletteToAse(name, palette)));
      } else {
        await workspaceStore.writeText('design', target, paletteExport(palette, name, paletteFormat));
      }
      setSelectedPalette(target);
      notify('success', 'Palette saved', target);
      void refreshWorkspaceFiles('design');
    } catch (err) {
      notify('error', 'Could not save palette', String(err));
    }
  };

  const renamePalette = async (path: string) => {
    const name = paletteName.trim();
    if (!name) return;
    const ext: PaletteFormat = path.toLowerCase().endsWith('.ase') ? 'ase' : 'json';
    const target = paletteFileName(name, ext);
    if (target === path) return;
    try {
      if (paletteFiles.some((file) => file.path === target)) {
        const replace = window.confirm(`A palette named "${name}" already exists. Replace it?`);
        if (!replace) return;
        await workspaceStore.deleteEntry('design', target);
      }
      await workspaceStore.renameEntry('design', path, target);
      setSelectedPalette(target);
      notify('success', 'Palette renamed', target);
      void refreshWorkspaceFiles('design');
    } catch (err) {
      notify('error', 'Could not rename palette', String(err));
    }
  };

  const deletePalette = async (path: string) => {
    const name = paletteBaseName(path);
    if (!window.confirm(`Delete the palette "${name}"? This cannot be undone from the library.`)) return;
    try {
      await workspaceStore.deleteEntry('design', path);
      setSelectedPalette(null);
      notify('success', 'Palette deleted', path);
      void refreshWorkspaceFiles('design');
    } catch (err) {
      notify('error', 'Could not delete palette', String(err));
    }
  };

  const openPaletteFile = async (path: string) => {
    try {
      if (path.toLowerCase().endsWith('.ase')) {
        const bytes = base64ToBytes(await workspaceStore.readBinary('design', path));
        setPalette(parseAse(bytes));
        setPaletteFormat('ase');
      } else {
        setPalette(paletteImport(await workspaceStore.readText('design', path)));
        setPaletteFormat('json');
      }
      setPaletteInfo(null);
      setSelectedPalette(path);
      setPaletteName(paletteBaseName(path));
      notify('success', 'Palette loaded', path);
    } catch (err) {
      notify('error', 'Could not open palette', String(err));
    }
  };

  useEffect(() => {
    if (selectedEntry) setPaletteName(selectedEntry.name.replace(/\.[^.]+$/, ''));
  }, [selectedEntry]);

  const openFromExplorer = (path: string) => {
    if (VISUAL_EXTENSIONS.includes(fileExt(path))) {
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
          activePath={selected}
          fileFilter={(entry: FileEntry) => !entry.isDir && VISUAL_EXTENSIONS.includes(fileExt(entry.path))}
          title="Creative assets"
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Design engines</div>
          <p>HI-owned raster, paint, animation, vector, layout, interface-design and solid-modelling surfaces are available. Remaining gaps are recorded per capability in the feature inventory. Reference suites are study material only.</p>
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
                    : tab === 'solid'
                      ? 'Solid modeller'
                    : tab === 'penpot'
                      ? 'External service'
                    : `${assets.length} assets`}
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
            <VectorEditor palette={palette} />
          </div>
        ) : tab === 'layout' ? (
          <div className="tool-surface layout-surface">
            <LayoutEditor />
          </div>
        ) : tab === 'interface' ? (
          <div className="tool-surface interface-surface">
            <InterfaceDesignEditor />
          </div>
        ) : tab === 'solid' ? (
          <div className="tool-surface solid-surface">
            <SolidModelEditor />
          </div>
        ) : tab === 'penpot' ? (
          <div className="tool-surface penpot-surface">
            <PenpotPanel />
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
                        <dd>{dimensions.w} Ã— {dimensions.h}</dd>
                      </div>
                    )}
                  </dl>

                  {palette.length > 0 && (
                    <div className="palette-block">
                      <div className="eyebrow">Palette from image</div>
                      {paletteInfo && (
                        <div className="muted small-text">
                          {paletteInfo.sampledPixels.toLocaleString()} pixels sampled
                          {paletteInfo.transparentPixels > 0
                            ? `; ${paletteInfo.transparentPixels.toLocaleString()} transparent skipped`
                            : ''}
                        </div>
                      )}
                      <div className="swatches">
                        {palette.map((hex) => (
                          <button
                            key={hex}
                            className="swatch"
                            title={swatchTitle(hex)}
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
                      <div className="swatch-labels">{palette.slice(0, 5).join(' Â· ')}</div>
                      <div className="raster-row">
                        <input
                          value={paletteName}
                          onChange={(event) => setPaletteName(event.target.value)}
                          placeholder="Palette name"
                          aria-label="Palette name"
                        />
                        <select
                          value={paletteFormat}
                          onChange={(event) => setPaletteFormat(event.target.value as PaletteFormat)}
                          aria-label="Palette export format"
                        >
                          <option value="json">JSON</option>
                          <option value="css">CSS variables</option>
                          <option value="scss">SCSS variables</option>
                          <option value="ase">Adobe Swatch Exchange</option>
                        </select>
                        <button className="btn ghost small" onClick={() => void savePaletteAs()}>
                          Save palette as
                        </button>
                      </div>
                      {selectedPalette && (
                        <div className="raster-row">
                          <span className="muted small-text">Library palette: {paletteBaseName(selectedPalette)}</span>
                          <button
                            className="btn ghost small"
                            onClick={() => void renamePalette(selectedPalette)}
                            disabled={!paletteName.trim()}
                          >
                            Rename
                          </button>
                          <button className="btn ghost small" onClick={() => void deletePalette(selectedPalette)}>
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {paletteFiles.length > 0 && (
                    <div className="palette-block">
                      <div className="eyebrow">Colour library</div>
                      <div className="raster-row">
                        {paletteFiles.slice(0, 12).map((file) => (
                          <button
                            key={file.path}
                            className={`btn ghost small${selectedPalette === file.path ? ' active' : ''}`}
                            title={file.path}
                            onClick={() => void openPaletteFile(file.path)}
                          >
                            {file.name.replace(/\.(json|ase)$/i, '')}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="sidecar-block">
                    <div className="eyebrow">Design engines â€” planned</div>
                    <div className="sidecar-row">
                      <div>
                        <strong>HI solid modeller</strong>
                        <span className="engine-project">DS-15 Â· Sprint S10</span>
                        <span className="engine-detail">3D modelling is not yet available. The Sculta CLI integration was a prohibited reference-project dependency and has been removed in Sprint S0.</span>
                      </div>
                      <StatusPill ok={false} label="Not yet available" />
                    </div>
                    <div className="sidecar-row">
                      <div>
                        <strong>HI raster and paint engines</strong>
                        <span className="engine-project">DS-1..DS-5 Â· Raster and Paint modules</span>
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

