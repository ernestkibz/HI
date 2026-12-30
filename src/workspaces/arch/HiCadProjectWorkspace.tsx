import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  CAD_ENTITY_KINDS,
  cadDocumentSpec,
  cadToSvg,
  makeCadEntity,
  type CadEntity,
  type CadEntityKind,
  type CadSolidPatch,
} from '../../core/cadDocument';
import {
  CAD_SOLID_KINDS,
  cadSolidsToObj,
  cadSolidsToSvg,
  makeCadSolid,
  solidMassProperties,
  type CadSolid,
  type CadSolidKind,
} from '../../core/cadSolid';
import { parseDxf, writeDxf } from '../../core/dxfCodec';

function describe(entity: CadEntity): string {
  if (entity.kind === 'line') {
    return `line (${entity.start.x}, ${entity.start.y}) → (${entity.end.x}, ${entity.end.y})`;
  }
  if (entity.kind === 'circle') {
    return `circle c(${entity.center.x}, ${entity.center.y}) r ${entity.radius}`;
  }
  if (entity.kind === 'arc') {
    return `arc c(${entity.center.x}, ${entity.center.y}) r ${entity.radius} ${entity.startAngle}°→${entity.endAngle}°`;
  }
  return `polyline ${entity.points.length} pts${entity.closed ? ' closed' : ''}`;
}

function describeSolid(solid: CadSolid): string {
  if (solid.kind === 'box') return `box ${solid.w}×${solid.d}×${solid.h}`;
  if (solid.kind === 'cylinder') return `cylinder r ${solid.radius} h ${solid.height}`;
  return `extrusion ${solid.points.length} pts h ${solid.height}`;
}

function numericFieldsFor(solid: CadSolid): string[] {
  if (solid.kind === 'box') return ['x', 'y', 'z', 'w', 'd', 'h'];
  if (solid.kind === 'cylinder') return ['cx', 'cy', 'z', 'radius', 'height', 'segments'];
  return ['x', 'y', 'z', 'height'];
}

function pointsToText(points: { x: number; y: number }[]): string {
  return points.map((point) => `${point.x},${point.y}`).join(' ');
}

function textToPoints(text: string): { x: number; y: number }[] | null {
  const tokens = text.trim().split(/[\s;]+/).filter(Boolean);
  if (tokens.length < 3) return null;
  const points: { x: number; y: number }[] = [];
  for (const token of tokens) {
    const [xs, ys] = token.split(',');
    const x = Number(xs);
    const y = Number(ys);
    if (xs === undefined || ys === undefined || !Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    points.push({ x, y });
  }
  return points;
}

interface SolidEditorProps {
  solid: CadSolid;
  onUpdate: (patch: CadSolidPatch) => Promise<void>;
  onRemove: () => Promise<void>;
}

const SolidEditor: React.FC<SolidEditorProps> = ({ solid, onUpdate, onRemove }) => {
  const [name, setName] = useState(solid.name);
  const [color, setColor] = useState(solid.color);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [pointsText, setPointsText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(solid.name);
    setColor(solid.color);
    const next: Record<string, string> = {};
    for (const field of numericFieldsFor(solid)) {
      next[field] = String((solid as unknown as Record<string, unknown>)[field]);
    }
    setDraft(next);
    setPointsText(solid.kind === 'extrude' ? pointsToText(solid.points) : '');
    setError(null);
  }, [solid]);

  const apply = async () => {
    setError(null);
    const patch: CadSolidPatch = { name, color };
    for (const field of numericFieldsFor(solid)) {
      const value = Number(draft[field]);
      if (draft[field] === undefined || draft[field].trim() === '' || !Number.isFinite(value)) {
        setError(`${field} must be a number`);
        return;
      }
      (patch as Record<string, unknown>)[field] = value;
    }
    if (solid.kind === 'extrude') {
      const points = textToPoints(pointsText);
      if (!points) {
        setError('Profile points must be pairs like 0,0 100,0 100,50');
        return;
      }
      patch.points = points;
    }
    try {
      await onUpdate(patch);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const mass = solidMassProperties(solid);
  return (
    <div className="border border-[#c9d5e6] dark:border-[#1b2a47] p-2 space-y-2">
      <div className="flex items-center gap-1">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Solid name"
          className="flex-1 px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
        />
        <input
          type="color"
          value={color}
          onChange={(event) => setColor(event.target.value)}
          aria-label="Solid color"
          className="w-9 h-7 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
        />
      </div>
      <div className="grid grid-cols-3 gap-1">
        {numericFieldsFor(solid).map((field) => (
          <label key={field} className="flex flex-col gap-0.5 text-[10px] opacity-70">
            {field}
            <input
              type="number"
              step="any"
              value={draft[field] ?? ''}
              onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
              className="w-full px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs font-mono"
            />
          </label>
        ))}
      </div>
      {solid.kind === 'extrude' && (
        <label className="block text-[10px] opacity-70">
          Profile points (x,y pairs; simple polygon)
          <textarea
            value={pointsText}
            onChange={(event) => setPointsText(event.target.value)}
            rows={3}
            className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs font-mono"
          />
        </label>
      )}
      {error && <div className="text-red-500">{error}</div>}
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => void apply()}
          className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Update solid
        </button>
        <button
          type="button"
          onClick={() => void onRemove()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-red-600"
        >
          Remove
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] opacity-70 font-mono">
        <dt>Mesh volume</dt>
        <dd className="text-right">{(mass.volume / 1000).toFixed(2)} cm³</dd>
        <dt>Surface area</dt>
        <dd className="text-right">{(mass.surfaceArea / 100).toFixed(1)} cm²</dd>
        <dt>Centroid</dt>
        <dd className="text-right">
          {mass.centroid.x.toFixed(0)}, {mass.centroid.y.toFixed(0)}, {mass.centroid.z.toFixed(0)}
        </dd>
        <dt>Size</dt>
        <dd className="text-right">
          {mass.size.x.toFixed(0)}×{mass.size.y.toFixed(0)}×{mass.size.z.toFixed(0)}
        </dd>
        <dt>Triangles</dt>
        <dd className="text-right">{mass.triangleCount}</dd>
      </dl>
    </div>
  );
};

/** Hi CAD on the real project document: 2D entities with DXF, and 3D solids. */
export const HiCadProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(cadDocumentSpec);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSolidId, setSelectedSolidId] = useState<string | null>(null);
  const [dx, setDx] = useState('');
  const [dy, setDy] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const svg = useMemo(() => (doc ? cadToSvg(doc.state) : ''), [doc]);
  const solids = doc?.state.solids ?? [];
  const svg3d = useMemo(() => cadSolidsToSvg(solids), [solids]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi CAD</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to draw real, saved entities and solids.
          </p>
        </div>
      </div>
    );
  }

  const selected = doc.state.entities.find((entity) => entity.id === selectedId) ?? doc.state.entities[0];
  const selectedSolid = solids.find((solid) => solid.id === selectedSolidId) ?? solids[0];

  const download = (content: string, type: string, name: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  const moveSelected = async () => {
    if (!selected) return;
    const moveX = Number(dx);
    const moveY = Number(dy);
    if (!Number.isFinite(moveX) || !Number.isFinite(moveY)) return;
    if (moveX === 0 && moveY === 0) return;
    await doc.execute('cad.moveEntity', { id: selected.id, dx: moveX, dy: moveY });
    setDx('');
    setDy('');
  };

  const addSolid = async (kind: CadSolidKind) => {
    const id = `solid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    await doc.execute('cad.addSolid', { solid: makeCadSolid(kind, id, solids.length) });
    setSelectedSolidId(id);
  };

  const importDxfText = async (text: string) => {
    const result = parseDxf(text);
    let added = 0;
    for (let index = 0; index < result.entities.length; index += 1) {
      const entity = result.entities[index];
      const id = `imp-${Date.now().toString(36)}-${index}`;
      await doc.execute('cad.addEntity', { entity: { ...entity, id } });
      added += 1;
    }
    const skipped = result.skipped.length ? `, skipped ${result.skipped.length} unsupported` : '';
    setMessage(`Imported ${added} entities${skipped}.`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        <span className="font-bold text-sm">{doc.state.title}</span>
        <div className="flex">
          <button
            type="button"
            onClick={() => setView('2d')}
            className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] ${
              view === '2d' ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a]' : ''
            }`}
          >
            Plan 2D
          </button>
          <button
            type="button"
            onClick={() => setView('3d')}
            className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] ${
              view === '3d' ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a]' : ''
            }`}
          >
            3D Solids
          </button>
        </div>
        {view === '2d' &&
          CAD_ENTITY_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={async () => {
                const id = `ent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
                await doc.execute('cad.addEntity', {
                  entity: makeCadEntity(kind as CadEntityKind, id, doc.state.entities.length),
                });
                setSelectedId(id);
              }}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              + {kind}
            </button>
          ))}
        {view === '3d' &&
          CAD_SOLID_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => void addSolid(kind)}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              + {kind}
            </button>
          ))}
        <button
          type="button"
          onClick={() => void doc.undo()}
          disabled={!doc.canUndo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={() => void doc.redo()}
          disabled={!doc.canRedo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Redo
        </button>
        {view === '2d' ? (
          <>
            <button
              type="button"
              onClick={() =>
                download(writeDxf(doc.state), 'application/dxf', `${doc.state.title || 'drawing'}.dxf`)
              }
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              Export DXF
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              Import DXF
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={solids.length === 0}
              onClick={() =>
                download(cadSolidsToObj(solids), 'text/plain', `${doc.state.title || 'model'}.obj`)
              }
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
            >
              Export OBJ
            </button>
            <button
              type="button"
              disabled={solids.length === 0}
              onClick={() => download(svg3d, 'image/svg+xml;charset=utf-8', `${doc.state.title || 'model'}-3d.svg`)}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
            >
              Export 3D SVG
            </button>
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".dxf,text/plain"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              await importDxfText(await file.text());
            } catch (error) {
              setMessage(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
            }
          }}
        />
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      {message && (
        <div className="px-3 py-1 text-xs border-b border-[#c9d5e6] dark:border-[#1b2a47]">{message}</div>
      )}

      {view === '2d' ? (
        <div className="flex-1 min-h-0 flex">
          <aside className="w-64 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1 text-xs">
            {doc.state.entities.length === 0 && <div className="opacity-50">No entities yet.</div>}
            {doc.state.entities.map((entity) => (
              <button
                key={entity.id}
                type="button"
                onClick={() => setSelectedId(entity.id)}
                className={`w-full text-left px-2 py-1 border truncate ${
                  selected?.id === entity.id
                    ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                    : 'border-[#c9d5e6] dark:border-[#1b2a47]'
                }`}
                title={describe(entity)}
              >
                {describe(entity)}
              </button>
            ))}
            {selected && (
              <div className="pt-2 space-y-2">
                <div className="flex items-end gap-1">
                  <label className="flex flex-col gap-1">
                    <span className="opacity-60">dx</span>
                    <input
                      type="number"
                      value={dx}
                      onChange={(event) => setDx(event.target.value)}
                      className="w-16 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="opacity-60">dy</span>
                    <input
                      type="number"
                      value={dy}
                      onChange={(event) => setDy(event.target.value)}
                      className="w-16 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void moveSelected()}
                    className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
                  >
                    Move
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void doc.execute('cad.removeEntity', { id: selected.id })}
                  className="w-full px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
                >
                  Remove selected
                </button>
              </div>
            )}
          </aside>

          <div className="flex-1 min-w-0 overflow-auto p-4">
            <div
              className="border border-[#c9d5e6] dark:border-[#1b2a47] inline-block max-w-full"
              // SVG comes from our own serializer over document state.
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex">
          <aside className="w-72 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-2 text-xs">
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-wide">Solids</h3>
              {solids.length === 0 && (
                <p className="opacity-60 mt-1">
                  No 3D solids yet. Add a box, cylinder or extrusion from the toolbar.
                </p>
              )}
              <div className="space-y-1 mt-1">
                {solids.map((solid) => (
                  <button
                    key={solid.id}
                    type="button"
                    onClick={() => setSelectedSolidId(solid.id)}
                    className={`w-full text-left px-2 py-1 border truncate ${
                      selectedSolid?.id === solid.id
                        ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                        : 'border-[#c9d5e6] dark:border-[#1b2a47]'
                    }`}
                    title={describeSolid(solid)}
                  >
                    <span
                      className="inline-block w-2 h-2 mr-1 border border-black/20"
                      style={{ background: solid.color }}
                    />
                    {solid.name}
                    <span className="opacity-50"> · {describeSolid(solid)}</span>
                  </button>
                ))}
              </div>
            </div>
            {selectedSolid && (
              <SolidEditor
                key={selectedSolid.id}
                solid={selectedSolid}
                onUpdate={(patch) =>
                  doc.execute('cad.updateSolid', { id: selectedSolid.id, patch })
                }
                onRemove={() =>
                  doc.execute('cad.removeSolid', { id: selectedSolid.id })
                }
              />
            )}
            <p className="text-[10px] opacity-50">
              Isometric SVG viewport from HI's own solid kernel. Mass properties use the
              tessellated mesh (cylinders use 48 sides by default).
            </p>
          </aside>

          <div className="flex-1 min-w-0 overflow-auto p-4">
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg3d)}`}
              width={720}
              height={460}
              alt="3D solids isometric preview"
              className="max-w-full border border-[#c9d5e6] dark:border-[#1b2a47]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
