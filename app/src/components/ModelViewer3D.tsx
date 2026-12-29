import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/context';
import { fileExt } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { parseModelFile, type ModelScene } from '../lib/model-io';
import { parse3dm, RhinocerosModelUnits, type Parsed3dm } from '../lib/model-3dm';
import { DEFAULT_MODEL_VIEW, renderSceneSvg, sceneBounds, sceneStats, type SectionAxis } from '../lib/model-view';

const MESH_EXTENSIONS = ['obj', 'stl', 'ply', 'glb', 'gltf', '3dm'];

const UNIT_NAMES: Record<number, string> = {
  [RhinocerosModelUnits.None]: 'None',
  [RhinocerosModelUnits.Millimeters]: 'Millimeters',
  [RhinocerosModelUnits.Centimeters]: 'Centimeters',
  [RhinocerosModelUnits.Meters]: 'Meters',
  [RhinocerosModelUnits.Inches]: 'Inches',
  [RhinocerosModelUnits.Feet]: 'Feet',
  [RhinocerosModelUnits.Miles]: 'Miles',
  [RhinocerosModelUnits.Microinches]: 'Microinches',
  [RhinocerosModelUnits.Mils]: 'Mils',
  [RhinocerosModelUnits.Micrometers]: 'Micrometers',
  [RhinocerosModelUnits.Yards]: 'Yards',
  [RhinocerosModelUnits.Custom]: 'Custom',
};
const BACKGROUNDS = ['#0f172a', '#1e293b', '#111111', '#f8fafc'];

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function ModelViewer3D() {
  const { filesByWorkspace, notify } = useApp();
  const available = useMemo(
    () => (filesByWorkspace['architecture-drawing'] ?? [])
      .filter((entry) => !entry.isDir && MESH_EXTENSIONS.includes(fileExt(entry.path)))
      .map((entry) => entry.path),
    [filesByWorkspace],
  );
  const [path, setPath] = useState('');
  const [scene, setScene] = useState<ModelScene | null>(null);
  const [model3dm, setModel3dm] = useState<Parsed3dm | null>(null);
  const [hiddenLayers, setHiddenLayers] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState(DEFAULT_MODEL_VIEW);
  const [loading, setLoading] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setPath((current) => (current && available.includes(current) ? current : available[0] ?? ''));
  }, [available]);

  useEffect(() => {
    if (!path) {
      setScene(null);
      setModel3dm(null);
      setSelected(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    workspaceStore.readBinary('architecture-drawing', path)
      .then((base64) => {
        if (cancelled) return;
        const bytes = base64ToBytes(base64);
        if (path.toLowerCase().endsWith('.3dm')) {
          const model = parse3dm(bytes);
          setModel3dm(model);
          setScene(model.scene);
        } else {
          setModel3dm(null);
          setScene(parseModelFile(path, bytes));
        }
        setSelected(null);
        setHiddenLayers(new Set());
        setView((current) => ({ ...current, zoom: 0, panX: 0, panY: 0 }));
      })
      .catch((error) => {
        if (!cancelled) {
          setScene(null);
          setModel3dm(null);
          notify('error', 'Model could not be opened', String(error));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [path, notify]);

  const visibleScene = useMemo(() => {
    if (!scene || !model3dm || hiddenLayers.size === 0) return scene;
    return {
      ...scene,
      objects: scene.objects.map((object, index) => ({
        ...object,
        visible: object.visible !== false &&
          !hiddenLayers.has(model3dm.objects[index]?.attributes.layerId ?? ''),
      })),
    };
  }, [scene, model3dm, hiddenLayers]);
  const bounds = useMemo(() => (visibleScene ? sceneBounds(visibleScene) : null), [visibleScene]);
  const stats = useMemo(() => (visibleScene ? sceneStats(visibleScene) : null), [visibleScene]);
  const svg = useMemo(() => (visibleScene ? renderSceneSvg(visibleScene, view) : ''), [visibleScene, view]);

  const toggleLayer = (layerId: string) => {
    setHiddenLayers((current) => {
      const next = new Set(current);
      if (next.has(layerId)) next.delete(layerId); else next.add(layerId);
      return next;
    });
  };

  const toggleObject = (index: number) => {
    setScene((current) => {
      if (!current) return current;
      return {
        ...current,
        objects: current.objects.map((object, objectIndex) =>
          objectIndex === index ? { ...object, visible: object.visible === false } : object),
      };
    });
  };

  const saveView = async () => {
    if (!scene || !svg) return;
    const name = path.split('/').pop()?.replace(/\.[^.]+$/, '') || 'model';
    try {
      await workspaceStore.writeText('architecture-drawing', `exports/${name}.view.svg`, svg);
      notify('success', 'View saved', `exports/${name}.view.svg`);
    } catch (error) {
      notify('error', 'View could not be saved', String(error));
    }
  };

  return (
    <div className="model-viewer">
      <div className="dxf-toolbar">
        <select value={path} onChange={(event) => setPath(event.target.value)} aria-label="Model file">
          <option value="">Choose a mesh file</option>
          {available.map((item) => (
            <option key={item} value={item}>{item.split('/').pop()}</option>
          ))}
        </select>
        <select
          value={view.mode}
          aria-label="Render mode"
          onChange={(event) => setView((current) => ({ ...current, mode: event.target.value as typeof current.mode }))}
        >
          <option value="shaded">Shaded</option>
          <option value="wireframe">Wireframe</option>
          <option value="overlay">Shaded + wireframe</option>
        </select>
        <select
          value={view.background}
          aria-label="Background"
          onChange={(event) => setView((current) => ({ ...current, background: event.target.value }))}
        >
          {BACKGROUNDS.map((color) => <option key={color} value={color}>{color}</option>)}
        </select>
        <label className="muted small-text">
          <input
            type="checkbox"
            checked={view.showBoundingBox}
            onChange={(event) => setView((current) => ({ ...current, showBoundingBox: event.target.checked }))}
          /> Bounds
        </label>
        <button className="btn ghost small" onClick={() => setView((current) => ({ ...current, yaw: -35, pitch: 25, zoom: 0, panX: 0, panY: 0 }))}>
          Fit
        </button>
        <button className="btn ghost small" onClick={saveView} disabled={!scene}>Save view SVG</button>
      </div>

      {!path ? (
        <div className="viewer-empty">
          <div className="viewer-empty-card">
            <strong>No mesh file in this workspace</strong>
            <p>Choose a mesh above, or import an OBJ, STL, PLY, GLB or 3DM file from the workspace panel.</p>
            <div className="viewer-empty-formats">
              <span>OBJ</span>
              <span>STL</span>
              <span>PLY</span>
              <span>GLB</span>
              <span>3DM</span>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="viewer-empty">
          <div className="viewer-empty-card">
            <strong>Reading mesh…</strong>
            <p>The model appears in the viewport when it has been read.</p>
          </div>
        </div>
      ) : scene ? (
        <div className="model-body">
          <div
            className="model-canvas"
            style={{ width: view.width, height: view.height }}
            onPointerDown={(event) => {
              drag.current = { x: event.clientX, y: event.clientY };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!drag.current) return;
              const dx = event.clientX - drag.current.x;
              const dy = event.clientY - drag.current.y;
              drag.current = { x: event.clientX, y: event.clientY };
              if (event.shiftKey) {
                setView((current) => ({ ...current, panX: current.panX + dx, panY: current.panY + dy }));
                return;
              }
              setView((current) => ({
                ...current,
                yaw: current.yaw + dx * 0.6,
                pitch: Math.max(-90, Math.min(90, current.pitch + dy * 0.6)),
              }));
            }}
            onPointerUp={() => { drag.current = null; }}
            onWheel={(event) => {
              event.preventDefault();
              setView((current) => {
                const base = current.zoom > 0 ? current.zoom : 300;
                const next = Math.max(10, base * (event.deltaY < 0 ? 1.12 : 0.89));
                return { ...current, zoom: next };
              });
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <aside className="model-panel">
            <p className="muted small-text">Drag to orbit · Shift-drag to pan · wheel to zoom</p>
            <div className="eyebrow">View</div>
            <label className="model-row">
              Yaw <input type="range" min={-180} max={180} value={view.yaw} onChange={(event) => setView((current) => ({ ...current, yaw: Number(event.target.value) }))} />
              <span>{Math.round(view.yaw)}°</span>
            </label>
            <label className="model-row">
              Pitch <input type="range" min={-90} max={90} value={view.pitch} onChange={(event) => setView((current) => ({ ...current, pitch: Number(event.target.value) }))} />
              <span>{Math.round(view.pitch)}°</span>
            </label>
            <label className="model-row">
              Zoom <input type="range" min={0} max={2000} value={view.zoom} onChange={(event) => setView((current) => ({ ...current, zoom: Number(event.target.value) }))} />
            </label>
            <div className="eyebrow">Section plane</div>
            <div className="model-row">
              <select
                aria-label="Section axis"
                value={view.section?.axis ?? ''}
                onChange={(event) => {
                  const axis = event.target.value as SectionAxis | '';
                  setView((current) => ({
                    ...current,
                    section: axis ? { axis, offset: current.section?.offset ?? 0 } : null,
                  }));
                }}
              >
                <option value="">Off</option>
                <option value="x">X</option>
                <option value="y">Y</option>
                <option value="z">Z</option>
              </select>
              <input
                type="range"
                aria-label="Section offset"
                disabled={!view.section}
                min={bounds ? Math.min(bounds.min[view.section?.axis ?? 'z'], 0) : -10}
                max={bounds ? bounds.max[view.section?.axis ?? 'z'] : 10}
                step={bounds ? Math.max(bounds.maxExtent / 100, 0.01) : 0.1}
                value={view.section?.offset ?? 0}
                onChange={(event) => setView((current) => ({
                  ...current,
                  section: current.section ? { ...current.section, offset: Number(event.target.value) } : null,
                }))}
              />
            </div>

            {model3dm && (
              <>
                <div className="eyebrow">3DM model</div>
                <dl className="model-stats">
                  <dt>Archive</dt><dd>v{model3dm.metadata.majorVersion} ({model3dm.metadata.archiveVersion})</dd>
                  <dt>Producer</dt><dd>{model3dm.metadata.productName} {model3dm.metadata.productVersion}</dd>
                  <dt>Units</dt><dd>{UNIT_NAMES[model3dm.metadata.units] ?? 'Unknown'}</dd>
                  <dt>Layers</dt><dd>{model3dm.layers.length}</dd>
                </dl>
                <div className="eyebrow">Layers</div>
                {model3dm.layers.length === 0 && <p className="muted small-text">No layers in this file.</p>}
                {model3dm.layers.map((layer) => (
                  <label key={layer.id} className="dxf-layer-row">
                    <input
                      type="checkbox"
                      checked={!hiddenLayers.has(layer.id)}
                      onChange={() => toggleLayer(layer.id)}
                      aria-label={`Layer ${layer.name}`}
                    />
                    <span
                      aria-hidden="true"
                      style={{
                        display: 'inline-block', width: 10, height: 10, borderRadius: 2,
                        background: `rgb(${layer.color[0]}, ${layer.color[1]}, ${layer.color[2]})`,
                      }}
                    />
                    <span>{layer.name}</span>
                    <small>{layer.visible ? '' : 'hidden '}{layer.locked ? 'locked' : ''}</small>
                  </label>
                ))}
              </>
            )}

            <div className="eyebrow">Objects</div>
            {scene.objects.map((object, index) => (
              <label key={`${object.name}-${index}`} className="dxf-layer-row">
                <input
                  type="checkbox"
                  checked={object.visible !== false}
                  onChange={() => toggleObject(index)}
                />
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setSelected(selected === index ? null : index)}
                >
                  {object.name}
                </button>
                <small>
                  {object.mesh.triangles.length > 0
                    ? `${object.mesh.triangles.length} tris`
                    : `${object.polylines?.[0]?.length ?? 0} pts`}
                </small>
              </label>
            ))}

            {selected !== null && scene.objects[selected] && model3dm && model3dm.objects[selected] && (
              <div className="model-inspector">
                <div className="eyebrow">Object inspector</div>
                <dl className="model-stats">
                  <dt>Name</dt><dd>{model3dm.objects[selected].attributes.name}</dd>
                  <dt>Type</dt><dd>{model3dm.objects[selected].typeName}</dd>
                  <dt>Layer</dt>
                  <dd>
                    {model3dm.layers.find((layer) => layer.id === model3dm.objects[selected].attributes.layerId)?.name
                      ?? model3dm.objects[selected].attributes.layerId}
                  </dd>
                  <dt>Vertices</dt><dd>{scene.objects[selected].mesh.vertices.length}</dd>
                  <dt>Triangles</dt><dd>{scene.objects[selected].mesh.triangles.length}</dd>
                  <dt>Bounds</dt>
                  <dd>
                    {(model3dm.objects[selected].bounds.max.x - model3dm.objects[selected].bounds.min.x).toFixed(2)} × {(model3dm.objects[selected].bounds.max.y - model3dm.objects[selected].bounds.min.y).toFixed(2)} × {(model3dm.objects[selected].bounds.max.z - model3dm.objects[selected].bounds.min.z).toFixed(2)}
                  </dd>
                </dl>
              </div>
            )}

            {stats && bounds && (
              <dl className="model-stats">
                <dt>Objects</dt><dd>{stats.objects}</dd>
                <dt>Vertices</dt><dd>{stats.vertices}</dd>
                <dt>Triangles</dt><dd>{stats.triangles}</dd>
                <dt>Size</dt>
                <dd>{bounds.size.x.toFixed(2)} × {bounds.size.y.toFixed(2)} × {bounds.size.z.toFixed(2)}</dd>
              </dl>
            )}
          </aside>
        </div>
      ) : (
        <div className="engine-unavailable">Choose a mesh file to inspect.</div>
      )}
    </div>
  );
}
