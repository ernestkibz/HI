import React, { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import type { CadEntity, CadSolidPatch } from '../../../core/cadDocument';
import {
  cadBounds,
  describeCadKind,
  measureCadEntity,
  mirrorEntity,
  offsetEntity,
  rotateEntity,
  transformCadEntity,
  type CadLayer,
} from '../../../core/cadProEngine';
import {
  solidMassProperties,
  type CadSolid,
  type CadSolidKind,
} from '../../../core/cadSolid';
import { StudioField, StudioSection, studioButton, studioInput } from '../../../components/studio/StudioKit';

function n(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const LayerManager: React.FC<{
  layers: CadLayer[];
  activeLayer: string;
  entityCounts: Record<string, number>;
  onLayers: (layers: CadLayer[]) => void;
  onActive: (id: string) => void;
}> = ({ layers, activeLayer, entityCounts, onLayers, onActive }) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const addLayer = () => {
    const name = newName.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
    if (!name || layers.some((layer) => layer.id === name)) return;
    onLayers([...layers, { id: name, name, color: '#94a3b8', lineWidth: 1.2, visible: true, locked: false }]);
    onActive(name);
    setNewName('');
    setAdding(false);
  };
  return (
    <StudioSection
      title="Layers"
      action={
        <button
          type="button"
          onClick={() => setAdding((value) => !value)}
          className="flex items-center gap-1 text-[9.5px] font-semibold text-[var(--hi-navy-accent)]"
          aria-label="Add layer"
        >
          <Plus className="h-3 w-3" /> Add
        </button>
      }
    >
      {adding && (
        <div className="flex gap-1">
          <input
            aria-label="New layer name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addLayer();
            }}
            placeholder="A-ANNO"
            className={studioInput}
          />
          <button type="button" onClick={addLayer} className={studioButton}>
            Create
          </button>
        </div>
      )}
      <div className="max-h-52 space-y-0.5 overflow-auto">
        {layers.map((layer) => (
          <div
            key={layer.id}
            className={`grid grid-cols-[18px_22px_minmax(0,1fr)_18px_18px] items-center gap-1 border px-1 py-0.5 ${
              activeLayer === layer.id
                ? 'border-[var(--hi-navy-accent)]/60 bg-[var(--hi-navy-accent)]/5'
                : 'border-transparent'
            }`}
          >
            <button
              type="button"
              onClick={() => onLayers(layers.map((item) => (item.id === layer.id ? { ...item, visible: !item.visible } : item)))}
              aria-label={`${layer.visible ? 'Hide' : 'Show'} layer ${layer.id}`}
              title={layer.visible ? 'Hide layer' : 'Show layer'}
              className="text-[var(--hi-text-muted)] hover:text-[var(--hi-text)]"
            >
              {layer.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </button>
            <input
              type="color"
              value={layer.color}
              aria-label={`Color for layer ${layer.id}`}
              onChange={(event) =>
                onLayers(layers.map((item) => (item.id === layer.id ? { ...item, color: event.target.value } : item)))
              }
              className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            />
            <button
              type="button"
              onClick={() => onActive(layer.id)}
              className="min-w-0 truncate text-left font-mono text-[10px] hover:text-[var(--hi-navy-accent)]"
              title={`Make ${layer.id} active`}
            >
              {layer.id}
              <span className="ml-1 text-[9px] text-[var(--hi-text-muted)]">
                {entityCounts[layer.id] ?? 0}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                onLayers(layers.map((item) => (item.id === layer.id ? { ...item, locked: !item.locked } : item)))
              }
              aria-label={`${layer.locked ? 'Unlock' : 'Lock'} layer ${layer.id}`}
              title={layer.locked ? 'Unlock layer' : 'Lock layer'}
              className={layer.locked ? 'text-amber-500' : 'text-[var(--hi-text-muted)] hover:text-[var(--hi-text)]'}
            >
              {layer.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
            <button
              type="button"
              disabled={layer.id === '0' || layer.id === activeLayer}
              onClick={() => onLayers(layers.filter((item) => item.id !== layer.id))}
              aria-label={`Delete layer ${layer.id}`}
              title={layer.id === '0' ? 'Layer 0 is required' : 'Delete layer'}
              className="text-[var(--hi-text-muted)] hover:text-red-500 disabled:opacity-20"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
      <p className="text-[9.5px] leading-snug text-[var(--hi-text-muted)]">
        Active layer {activeLayer}. Locked layers cannot be selected or edited.
      </p>
    </StudioSection>
  );
};

function numericFromEntity(entity: CadEntity): Record<string, string> {
  if (entity.kind === 'line') {
    return {
      x1: String(entity.start.x),
      y1: String(entity.start.y),
      x2: String(entity.end.x),
      y2: String(entity.end.y),
    };
  }
  if (entity.kind === 'circle') {
    return { cx: String(entity.center.x), cy: String(entity.center.y), radius: String(entity.radius) };
  }
  if (entity.kind === 'arc') {
    return {
      cx: String(entity.center.x),
      cy: String(entity.center.y),
      radius: String(entity.radius),
      startAngle: String(entity.startAngle),
      endAngle: String(entity.endAngle),
    };
  }
  return {};
}

export const EntityInspector: React.FC<{
  entity: CadEntity;
  layers: CadLayer[];
  onUpdate: (entity: CadEntity) => void;
  onRemove: () => void;
  onArray: (entity: CadEntity, quantity: number, dx: number, dy: number) => void;
}> = ({ entity, layers, onUpdate, onRemove, onArray }) => {
  const [draft, setDraft] = useState<Record<string, string>>(() => numericFromEntity(entity));
  const [dx, setDx] = useState('250');
  const [dy, setDy] = useState('0');
  const [angle, setAngle] = useState('90');
  const [offset, setOffset] = useState('250');
  const [quantity, setQuantity] = useState('3');
  const [arrayDx, setArrayDx] = useState('1000');
  const [arrayDy, setArrayDy] = useState('0');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(numericFromEntity(entity));
    setMessage(null);
  }, [entity.id, entity.kind, entity.layer]);

  const measurement = measureCadEntity(entity);
  const bounds = cadBounds([entity]);
  const applyDraft = () => {
    let next: CadEntity = entity;
    if (entity.kind === 'line') {
      next = {
        ...entity,
        start: { x: n(draft.x1, entity.start.x), y: n(draft.y1, entity.start.y) },
        end: { x: n(draft.x2, entity.end.x), y: n(draft.y2, entity.end.y) },
      };
    } else if (entity.kind === 'circle') {
      next = {
        ...entity,
        center: { x: n(draft.cx, entity.center.x), y: n(draft.cy, entity.center.y) },
        radius: Math.max(0.001, n(draft.radius, entity.radius)),
      };
    } else if (entity.kind === 'arc') {
      next = {
        ...entity,
        center: { x: n(draft.cx, entity.center.x), y: n(draft.cy, entity.center.y) },
        radius: Math.max(0.001, n(draft.radius, entity.radius)),
        startAngle: n(draft.startAngle, entity.startAngle),
        endAngle: n(draft.endAngle, entity.endAngle),
      };
    }
    onUpdate(next);
    setMessage('Geometry updated');
  };

  const transform = (kind: 'move' | 'rotate' | 'offset' | 'mirror-x' | 'mirror-y') => {
    if (kind === 'move') {
      onUpdate(transformCadEntity(entity, { kind: 'move', dx: n(dx, 0), dy: n(dy, 0) }));
    } else if (kind === 'rotate') {
      onUpdate(rotateEntity(entity, n(angle, 0)));
    } else if (kind === 'offset') {
      onUpdate(offsetEntity(entity, n(offset, 1)));
    } else {
      onUpdate(mirrorEntity(entity, kind === 'mirror-x' ? 'x' : 'y'));
    }
    setMessage('Geometry updated');
  };

  return (
    <StudioSection title="Entity">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold">{describeCadKind(entity)}</div>
          <div className="font-mono text-[9.5px] text-[var(--hi-text-muted)]">
            {measurement.label}
            {bounds.empty ? '' : ` · ${(bounds.maxX - bounds.minX).toFixed(0)}×${(bounds.maxY - bounds.minY).toFixed(0)}`}
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="flex h-7 w-7 items-center justify-center text-[var(--hi-text-muted)] hover:text-red-500"
          aria-label="Delete entity"
          title="Delete selected entity"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <StudioField label="Layer">
        <select
          value={entity.layer}
          onChange={(event) => onUpdate({ ...entity, layer: event.target.value })}
          className={studioInput}
          aria-label="Entity layer"
        >
          {layers.map((layer) => (
            <option key={layer.id} value={layer.id}>
              {layer.id}
            </option>
          ))}
          {!layers.some((layer) => layer.id === entity.layer) && <option value={entity.layer}>{entity.layer}</option>}
        </select>
      </StudioField>

      {entity.kind !== 'polyline' && (
        <div className="grid grid-cols-2 gap-1.5">
          {Object.keys(draft).map((key) => (
            <label key={key} className="block">
              <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">{key}</span>
              <input
                type="number"
                step="any"
                value={draft[key] ?? ''}
                onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') applyDraft();
                }}
                className={`${studioInput} font-mono`}
              />
            </label>
          ))}
        </div>
      )}

      {entity.kind === 'polyline' && (
        <div className="border border-[var(--hi-border)] px-2 py-1.5 font-mono text-[9.5px] text-[var(--hi-text-muted)]">
          {entity.points.length} vertices · {entity.closed ? 'closed' : 'open'} · edit by transform
        </div>
      )}

      {entity.kind !== 'polyline' && (
        <button type="button" onClick={applyDraft} className={`${studioButton} w-full`}>
          Apply geometry
        </button>
      )}

      <div className="grid grid-cols-2 gap-1">
        <label className="block">
          <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Move dx</span>
          <input type="number" value={dx} onChange={(event) => setDx(event.target.value)} className={studioInput} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Move dy</span>
          <input type="number" value={dy} onChange={(event) => setDy(event.target.value)} className={studioInput} />
        </label>
      </div>
      <button type="button" onClick={() => transform('move')} className={`${studioButton} w-full`}>
        Move by vector
      </button>

      <div className="grid grid-cols-2 gap-1">
        <label className="block">
          <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Rotate °</span>
          <input type="number" value={angle} onChange={(event) => setAngle(event.target.value)} className={studioInput} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Offset mm</span>
          <input type="number" value={offset} onChange={(event) => setOffset(event.target.value)} className={studioInput} />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-1">
        <button type="button" onClick={() => transform('rotate')} className={studioButton}>
          Rotate
        </button>
        <button type="button" onClick={() => transform('offset')} className={studioButton}>
          Offset
        </button>
        <button type="button" onClick={() => transform('mirror-x')} className={studioButton} title="Mirror across Y axis">
          Mir X
        </button>
      </div>
      <button type="button" onClick={() => transform('mirror-y')} className={`${studioButton} w-full`} title="Mirror across X axis">
        Mirror Y
      </button>

      <div className="border-t border-[var(--hi-border)] pt-2">
        <div className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">
          Linear array
        </div>
        <div className="grid grid-cols-3 gap-1">
          <label className="block">
            <span className="mb-1 block text-[9px] text-[var(--hi-text-muted)]">Qty</span>
            <input type="number" min={2} max={50} value={quantity} onChange={(event) => setQuantity(event.target.value)} className={studioInput} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9px] text-[var(--hi-text-muted)]">Δx</span>
            <input type="number" value={arrayDx} onChange={(event) => setArrayDx(event.target.value)} className={studioInput} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9px] text-[var(--hi-text-muted)]">Δy</span>
            <input type="number" value={arrayDy} onChange={(event) => setArrayDy(event.target.value)} className={studioInput} />
          </label>
        </div>
        <button
          type="button"
          onClick={() => onArray(entity, Math.max(2, Math.min(50, Math.round(n(quantity, 2)))), n(arrayDx, 0), n(arrayDy, 0))}
          className={`${studioButton} mt-1 w-full`}
        >
          <Copy className="h-3 w-3" /> Create array
        </button>
      </div>
      {message && <p className="text-[9.5px] text-[var(--hi-text-muted)]">{message}</p>}
    </StudioSection>
  );
};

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
    if (xs === undefined || ys === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    points.push({ x, y });
  }
  return points;
}

export const SolidInspector: React.FC<{
  solid: CadSolid;
  onUpdate: (patch: CadSolidPatch) => Promise<void>;
  onRemove: () => Promise<void>;
}> = ({ solid, onUpdate, onRemove }) => {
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
    <StudioSection title="3D Solid">
      <div className="flex items-center gap-1.5">
        <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Solid name" className={studioInput} />
        <input
          type="color"
          value={color}
          onChange={(event) => setColor(event.target.value)}
          aria-label="Solid color"
          className="h-7 w-8 border border-[var(--hi-border)] bg-transparent p-0"
        />
      </div>
      <div className="grid grid-cols-3 gap-1">
        {numericFieldsFor(solid).map((field) => (
          <label key={field} className="block">
            <span className="mb-1 block text-[9px] text-[var(--hi-text-muted)]">{field}</span>
            <input
              type="number"
              step="any"
              value={draft[field] ?? ''}
              onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
              className={`${studioInput} font-mono`}
            />
          </label>
        ))}
      </div>
      {solid.kind === 'extrude' && (
        <StudioField label="Profile points (x,y; simple polygon)">
          <textarea
            value={pointsText}
            onChange={(event) => setPointsText(event.target.value)}
            rows={3}
            className={`${studioInput} h-auto py-1 font-mono`}
          />
        </StudioField>
      )}
      {error && <div className="text-[10px] text-red-500">{error}</div>}
      <div className="flex gap-1">
        <button type="button" onClick={() => void apply()} className={`${studioButton} flex-1`}>
          Update solid
        </button>
        <button type="button" onClick={() => void onRemove()} className={`${studioButton} text-red-600`}>
          Remove
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[9.5px] text-[var(--hi-text-muted)]">
        <dt>Mesh volume</dt>
        <dd className="text-right">{(mass.volume / 1000).toFixed(2)} cm³</dd>
        <dt>Surface area</dt>
        <dd className="text-right">{(mass.surfaceArea / 100).toFixed(1)} cm²</dd>
        <dt>Centroid</dt>
        <dd className="text-right">
          {mass.centroid.x.toFixed(0)}, {mass.centroid.y.toFixed(0)}, {mass.centroid.z.toFixed(0)}
        </dd>
        <dt>Triangles</dt>
        <dd className="text-right">{mass.triangleCount}</dd>
      </dl>
    </StudioSection>
  );
};

export function nextSolidName(kind: CadSolidKind, index: number): string {
  return `${kind[0].toUpperCase()}${kind.slice(1)} ${index + 1}`;
}
