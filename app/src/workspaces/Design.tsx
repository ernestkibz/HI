import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileExplorer, formatSize } from '../components/FileExplorer';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { backend, fileExt, isTauri } from '../lib/backend';
import { useApp } from '../lib/context';
import type { FileEntry } from '../lib/types';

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
  const { filesByWorkspace, openRequest, consumeOpenRequest, notify, engines, refreshWorkspaceFiles } = useApp();
  const [selected, setSelected] = useState<string | null>(null);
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
  const selectedEntry = assets.find((asset) => asset.path === selected) || null;
  const designEngines = engines.filter((engine) => engine.workspace === 'design');

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'design') {
      const path = openRequest.path;
      if (path && VISUAL_EXTENSIONS.includes(fileExt(path))) setSelected(path);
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
          const b64 = await backend.readWorkspaceBinary('design', asset.path);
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
      const b64 = await backend.readWorkspaceBinary('design', path);
      setPreview(`data:${mimeFor(path)};base64,${b64}`);
    } catch (err) {
      notify('error', 'Could not open asset', String(err));
    }
  }, [notify]);

  useEffect(() => {
    if (selected) loadPreview(selected);
    else setPreview('');
  }, [selected, loadPreview]);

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

  const launch = async (command: string, label: string) => {
    const target = selected;
    if (!target) return;
    try {
      const abs = await backend.workspaceFilePath('design', target);
      await backend.launchApp(command, [abs]);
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
        await backend.exportFromWorkspace('design', selectedEntry.path, dest);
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
  const sidecars = isVector
    ? [{ id: 'inkscape', label: 'Inkscape', engine: inkscape }]
    : [
        { id: 'gimp', label: 'GIMP', engine: gimp },
        { id: 'krita', label: 'Krita', engine: krita },
      ];

  return (
    <div className="workspace">
      <div className="ws-sidebar">
        <FileExplorer
          workspace="design"
          onOpen={(path) => {
            if (VISUAL_EXTENSIONS.includes(fileExt(path))) setSelected(path);
          }}
          activePath={selected}
          fileFilter={(entry: FileEntry) => !entry.isDir && VISUAL_EXTENSIONS.includes(fileExt(entry.path))}
          title="Creative assets"
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Publishing</div>
          <p>Use Scribus for page layout and Penpot for interface design. HI manages the assets; the upstream suites handle export and print.</p>
        </div>
      </div>
      <div className="ws-main">
        <div className="tool-tabs">
          <div className="tool-tab active">
            <Icon name="palette" size={15} /> Asset library
          </div>
          <div className="tool-tabs-info">{assets.length} visual assets · colour, preview and handoff</div>
        </div>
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
                        <button className="btn small" onClick={() => launch(engine.command, label)}>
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
      </div>
    </div>
  );
}
