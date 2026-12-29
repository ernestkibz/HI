import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { FileExplorer, formatSize } from '../components/FileExplorer';
import { EmptyState } from '../components/Common';
import { Icon } from '../components/Icon';
import { PaneResizer, usePersistedSize } from '../components/Workbench';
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
  const [assetQuery, setAssetQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [sidebarWidth, setSidebarWidth, resetSidebarWidth] = usePersistedSize('design.sidebar', 268, 200, 420);
  const [libraryWidth, setLibraryWidth, resetLibraryWidth] = usePersistedSize('design.library', 264, 196, 440);
  const [inspectorWidth, setInspectorWidth, resetInspectorWidth] = usePersistedSize('design.inspector', 336, 280, 560);

  const files = filesByWorkspace.design || [];
  const assets = useMemo(
    () => files.filter((f) => !f.isDir && VISUAL_EXTENSIONS.includes(fileExt(f.path))),
    [files],
  );

  const selectedEntry = assets.find((asset) => asset.path === selected) || null;

  const visibleAssets = useMemo(() => {
    const query = assetQuery.trim().toLowerCase();
    if (!query) return assets;
    return assets.filter(
      (asset) =>
        asset.name.toLowerCase().includes(query) ||
        asset.path.toLowerCase().includes(query) ||
        fileExt(asset.path).toLowerCase() === query,
    );
  }, [assetQuery, assets]);

  useEffect(() => {
    setZoom(1);
  }, [selected]);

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

  const stepZoom = (factor: number) => {
    setZoom((current) => Math.min(8, Math.max(0.25, current * factor)));
  };

  const onStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      stepZoom(1.25);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      stepZoom(0.8);
    } else if (event.key === '0') {
      event.preventDefault();
      setZoom(1);
    }
  };

  const onLibraryKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const cards = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.asset-card'));
    const index = cards.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = Math.min(cards.length - 1, index + 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else next = cards.length - 1;
    const target = cards[next];
    target?.focus();
    const path = target?.dataset.path;
    if (path) setSelected(path);
  };

  return (
    <div className="workspace">
      <div className="ws-sidebar" style={{ width: sidebarWidth }}>
        <FileExplorer
          workspace="design"
          onOpen={openFromExplorer}
          activePath={selected}
          fileFilter={(entry: FileEntry) => !entry.isDir && VISUAL_EXTENSIONS.includes(fileExt(entry.path))}
          title="Creative assets"
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Design engines</div>
          <p>Raster, paint, animation, vector, layout, interface-design and solid-modelling engines are available. Remaining gaps are recorded per capability in the feature inventory.</p>
        </div>
      </div>
      <PaneResizer
        label="Resize file sidebar"
        value={sidebarWidth}
        min={200}
        max={420}
        onChange={setSidebarWidth}
        onReset={resetSidebarWidth}
      />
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
          <div className="design-studio tool-surface">
            <section className="wb-pane asset-library-pane" style={{ width: libraryWidth }} aria-label="Asset library">
              <div className="wb-pane-head">
                <div>
                  <div className="eyebrow">Library</div>
                  <strong>Assets</strong>
                </div>
                <span className="wb-count">{visibleAssets.length}</span>
              </div>
              <div className="wb-search">
                <Icon name="search" size={13} />
                <input
                  value={assetQuery}
                  onChange={(event) => setAssetQuery(event.target.value)}
                  placeholder="Filter assets"
                  aria-label="Filter assets"
                />
              </div>
              <div className="wb-library-scroll">
                {assets.length === 0 ? (
                  <EmptyState
                    icon="image"
                    title="No visual assets yet"
                    text="Import PNG, JPEG, WebP, GIF, BMP or SVG files with the upload button in the file list. They appear here with previews and colour analysis."
                  />
                ) : visibleAssets.length === 0 ? (
                  <div className="design-stage-empty">
                    <strong>No match</strong>
                    <span className="muted small-text">Nothing in the library matches “{assetQuery}”.</span>
                  </div>
                ) : (
                  <div
                    className="asset-grid"
                    role="listbox"
                    aria-label="Assets"
                    onKeyDown={onLibraryKeyDown}
                  >
                    {visibleAssets.map((asset) => (
                      <button
                        key={asset.path}
                        role="option"
                        aria-selected={selected === asset.path}
                        data-path={asset.path}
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
                        <span className="asset-meta">
                          {fileExt(asset.path).toUpperCase()} · {formatSize(asset.size)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
            <PaneResizer
              label="Resize asset library"
              value={libraryWidth}
              min={196}
              max={440}
              onChange={setLibraryWidth}
              onReset={resetLibraryWidth}
            />
            <section className="wb-pane wb-stage" aria-label="Preview stage">
              {!selectedEntry ? (
                <div className="wb-viewport wb-viewport-empty">
                  <EmptyState
                    icon="palette"
                    title="Nothing on the stage"
                    text="Select an asset from the library to preview it here and inspect its colour palette."
                  />
                </div>
              ) : (
                <>
                  <div className="wb-stage-toolbar">
                    <span className="wb-stage-name" title={selected || undefined}>{selectedEntry.name}</span>
                    <span className="wb-stage-meta">{selected?.split('/').slice(0, -1).join(' / ')}</span>
                    <div className="wb-stage-actions">
                      <button
                        type="button"
                        className="wb-icon-btn"
                        onClick={() => stepZoom(0.8)}
                        title="Zoom out (-)"
                        aria-label="Zoom out"
                      >
                        −
                      </button>
                      <span className="wb-zoom">{Math.round(zoom * 100)}%</span>
                      <button
                        type="button"
                        className="wb-icon-btn"
                        onClick={() => stepZoom(1.25)}
                        title="Zoom in (+)"
                        aria-label="Zoom in"
                      >
                        +
                      </button>
                      <button type="button" className="btn ghost small" onClick={() => setZoom(1)} title="Fit to the stage (0)">
                        Fit
                      </button>
                    </div>
                  </div>
                  <div
                    className="wb-viewport"
                    tabIndex={0}
                    onKeyDown={onStageKeyDown}
                    aria-label="Image preview. Use plus and minus to zoom and 0 to fit."
                  >
                    <div className="wb-artboard" style={{ transform: `scale(${zoom})` }}>
                      <img ref={imgRef} src={preview} alt={selectedEntry.name} onLoad={onImageLoad} />
                    </div>
                  </div>
                  <footer className="wb-statusbar">
                    <span>{fileExt(selectedEntry.path).toUpperCase()}</span>
                    {dimensions && (
                      <span>
                        {dimensions.w} × {dimensions.h} px
                      </span>
                    )}
                    <span>{formatSize(selectedEntry.size)}</span>
                    <span className="wb-status-spacer" />
                    <span>{palette.length} swatches</span>
                    <span>{Math.round(zoom * 100)}%</span>
                  </footer>
                </>
              )}
            </section>
            <PaneResizer
              label="Resize inspector"
              value={inspectorWidth}
              min={280}
              max={560}
              invert
              onChange={setInspectorWidth}
              onReset={resetInspectorWidth}
            />
            <aside className="wb-pane asset-inspector" style={{ width: inspectorWidth }} aria-label="Asset inspector">
              {!selectedEntry && (
                <EmptyState icon="palette" title="Nothing selected" text="The inspector shows details and colours for the selected asset." />
              )}
              {selectedEntry && (
                <>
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
                      <div className="swatch-labels">{palette.slice(0, 5).join(' · ')}</div>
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

                </>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

