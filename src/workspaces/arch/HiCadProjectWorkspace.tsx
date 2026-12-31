import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Circle,
  Download,
  Grid3X3,
  Hand,
  Layers,
  Maximize,
  MousePointer2,
  Minus,
  Redo2,
  Ruler,
  Square,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { cadDocumentSpec, makeCadEntity, type CadEntity, type CadSolidPatch } from '../../core/cadDocument';
import {
  CAD_SOLID_KINDS,
  cadSolidsToObj,
  cadSolidsToSvg,
  makeCadSolid,
  type CadSolid,
} from '../../core/cadSolid';
import {
  cadBounds,
  collectOsnapPoints,
  distance2,
  angleDeg,
  hitTestCadEntity,
  offsetEntity,
  parseProCadCommand,
  sampleArc,
  solveSnap,
  transformCadEntity,
  type CadLayer,
  type OsnapPoint,
  type Point2,
} from '../../core/cadProEngine';
import { DEFAULT_CAD_LAYERS } from '../../core/cadProEngine';
import { parseDxf, writeDxf } from '../../core/dxfCodec';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';
import {
  StudioEmpty,
  StudioSection,
  StudioSegmented,
  StudioStatusBar,
  StudioToolButton,
  studioButton,
  studioPrimaryButton,
} from '../../components/studio/StudioKit';
import { EntityInspector, LayerManager, SolidInspector } from './cad/CadInspectors';

type CadTool = 'select' | 'line' | 'polyline' | 'rect' | 'circle' | 'arc' | 'measure' | 'pan';
type CadView = '2d' | '3d';

const SNAP_STEPS = [50, 100, 200, 500];

function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function entityId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatPoint(point: Point2): string {
  return `${point.x.toFixed(0)}, ${point.y.toFixed(0)} mm`;
}

const CadShape: React.FC<{
  entity: CadEntity;
  stroke: string;
  width: number;
  dash?: string;
  opacity?: number;
}> = ({ entity, stroke, width, dash, opacity = 1 }) => {
  const common = {
    stroke,
    strokeWidth: width,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeDasharray: dash,
    opacity,
    vectorEffect: 'non-scaling-stroke' as const,
  };
  if (entity.kind === 'line') {
    return <line x1={entity.start.x} y1={entity.start.y} x2={entity.end.x} y2={entity.end.y} {...common} />;
  }
  if (entity.kind === 'circle') {
    return <circle cx={entity.center.x} cy={entity.center.y} r={entity.radius} {...common} />;
  }
  if (entity.kind === 'arc') {
    const points = sampleArc(entity, 56);
    return (
      <polyline
        points={points.map((point) => `${point.x},${point.y}`).join(' ')}
        {...common}
      />
    );
  }
  const points = entity.points.map((point) => `${point.x},${point.y}`).join(' ');
  return entity.closed ? <polygon points={points} {...common} /> : <polyline points={points} {...common} />;
};

export function HiCadProjectWorkspace() {
  const projectDoc = useProjectDocument(cadDocumentSpec);
  const doc = projectDoc ? { state: projectDoc.state, spec: cadDocumentSpec } : null;
  const canUndo = projectDoc?.canUndo ?? false;
  const canRedo = projectDoc?.canRedo ?? false;
  const execute = projectDoc?.execute ?? (async () => undefined);
  const undo = projectDoc?.undo ?? (async () => undefined);
  const redo = projectDoc?.redo ?? (async () => undefined);
  const [view, setView] = useState<CadView>('2d');
  const [tool, setTool] = useState<CadTool>('select');
  const [layers, setLayers] = useState<CadLayer[]>(() => [...DEFAULT_CAD_LAYERS]);
  const [activeLayer, setActiveLayer] = useState('0');
  const [showGrid, setShowGrid] = useState(true);
  const [ortho, setOrtho] = useState(true);
  const [osnap, setOsnap] = useState(true);
  const [snapStep, setSnapStep] = useState(100);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSolidId, setSelectedSolidId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Point2[]>([]);
  const [hover, setHover] = useState<Point2 | null>(null);
  const [zoom, setZoom] = useState(1);
  const [viewCenter, setViewCenter] = useState<Point2>({ x: 1500, y: 900 });
  const [snapIndicator, setSnapIndicator] = useState<{ point: Point2; kind: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState('Ready');
  const [measurement, setMeasurement] = useState<string | null>(null);
  const [command, setCommand] = useState('');
  const [commandLog, setCommandLog] = useState<string[]>(['Type HELP for command syntax.']);
  const [plotBackground, setPlotBackground] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const panRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  const entities = doc?.state.entities ?? [];
  const solids = doc?.state.solids ?? [];
  const selected = entities.find((entity) => entity.id === selectedId) ?? null;
  const selectedSolid = solids.find((solid) => solid.id === selectedSolidId) ?? null;
  const layerMap = useMemo(() => new Map(layers.map((layer) => [layer.id, layer])), [layers]);
  const visibleEntities = entities.filter((entity) => layerMap.get(entity.layer)?.visible !== false);
  const activeLayerLocked = layerMap.get(activeLayer)?.locked === true;

  const bounds = useMemo(() => cadBounds(entities), [entities]);
  const fit = () => {
    if (bounds.empty) {
      setViewCenter({ x: 1500, y: 900 });
      setZoom(1);
      return;
    }
    const width = Math.max(400, bounds.maxX - bounds.minX);
    const height = Math.max(300, bounds.maxY - bounds.minY);
    setViewCenter({ x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 });
    setZoom(Math.max(0.05, Math.min(20, Math.min(1000 / width, 700 / height))));
  };

  const appendEntities = async (list: CadEntity[]) => {
    if (!doc || list.length === 0) return;
    await execute('cad.addEntities', { entities: list });
    setSelectedId(list[list.length - 1]?.id ?? null);
    setStatusMessage(`${list.length} entit${list.length === 1 ? 'y' : 'ies'} added`);
  };

  const updateEntity = async (entity: CadEntity) => {
    await execute('cad.updateEntity', { entity });
  };

  const removeSelected = async () => {
    if (!selected) return;
    await execute('cad.removeEntity', { id: selected.id });
    setSelectedId(null);
    setStatusMessage('Entity deleted');
  };

  const currentTool = tool === 'select' || tool === 'measure' || tool === 'pan' ? tool : tool;

  const ghostContext = useMemo(
    () => ({
      entityCount: entities.length,
      layer: activeLayer,
      tool,
      selected: selected ? { kind: selected.kind, layer: selected.layer } : null,
      bounds: bounds.empty ? null : { x: bounds.minX, y: bounds.minY, w: bounds.maxX - bounds.minX, h: bounds.maxY - bounds.minY },
      entities: entities.slice(-18).map((entity) => ({ kind: entity.kind, layer: entity.layer })),
    }),
    [entities, activeLayer, tool, selected?.kind, selected?.layer, bounds],
  );

  const ghost = useGhostSketch({
    workspace: 'cad',
    prompt:
      tool === 'select'
        ? 'Propose the next precise 2D CAD entity near the current selection. Keep millimetre coordinates inside the view.'
        : `Continue the drawing with 1-3 precise CAD entities for the ${tool} tool. No overlaps, use existing layers.`,
    context: ghostContext,
    enabled: view === '2d' && !activeLayerLocked,
    onAccept: async (suggestion) => {
      if (suggestion.workspace !== 'cad' || !Array.isArray(suggestion.data.entities)) return;
      const next = (suggestion.data.entities as Array<Omit<CadEntity, 'id'>>).map(
        (entity) => ({ ...entity, id: entityId('ghost') }) as CadEntity,
      );
      await appendEntities(next);
    },
  });

  const ghostEntities = useMemo(() => {
    if (!ghost.suggestion || ghost.suggestion.workspace !== 'cad') return [];
    const raw = ghost.suggestion.data.entities;
    if (!Array.isArray(raw)) return [];
    return (raw as Array<Record<string, unknown>>).map((entry, index) => {
      const kind = entry.kind;
      if (kind === 'line' || kind === 'circle' || kind === 'arc' || kind === 'polyline') {
        return { ...entry, id: `ghost-${index}` } as unknown as CadEntity;
      }
      return null;
    }).filter(Boolean) as CadEntity[];
  }, [ghost.suggestion]);

  useEffect(() => {
    fit();
    // Fit only when the document becomes available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.spec.id]);

  const osnapPoints = useMemo(() => collectOsnapPoints(visibleEntities), [visibleEntities]);
  const layerCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entity of entities) counts[entity.layer] = (counts[entity.layer] ?? 0) + 1;
    return counts;
  }, [entities]);

  const toWorld = (event: React.PointerEvent<SVGSVGElement> | React.WheelEvent<SVGSVGElement>): Point2 | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, y: -local.y };
  };

  const snapForTool = (point: Point2, origin: Point2 | null): { point: Point2; kind: string } => {
    if (tool === 'pan' || tool === 'select') return { point, kind: 'free' };
    const orthogonal = ortho && tool !== 'circle' && tool !== 'measure';
    return solveSnap(point, {
      grid: snapStep,
      ortho: orthogonal,
      origin: orthogonal && origin ? origin : undefined,
      osnap: osnap && tool !== 'measure',
      tolerance: 12 / zoom,
      snapPoints: osnapPoints,
    });
  };

  const makeShape = (overrides: Partial<CadEntity> & { kind: CadEntity['kind'] }): CadEntity =>
    ({ ...overrides, id: entityId(overrides.kind), layer: activeLayer }) as CadEntity;

  const handleLayers = (next: CadLayer[]) => {
    const removed = layers.filter((layer) => !next.some((item) => item.id === layer.id));
    for (const entity of entities) {
      if (removed.some((layer) => layer.id === entity.layer)) {
        void updateEntity({ ...entity, layer: '0' });
      }
    }
    setLayers(next);
    const active = next.find((layer) => layer.id === activeLayer);
    if (!active || !active.visible || active.locked) {
      setActiveLayer('0');
    }
    if (removed.some((layer) => layer.id === '0')) {
      setLayers([...next, { id: '0', name: '0', color: '#94a3b8', lineWidth: 1.2, visible: true, locked: false }]);
    }
  };

  const arraySelected = async (entity: CadEntity, quantity: number, dx: number, dy: number) => {
    const copies: CadEntity[] = [];
    for (let index = 1; index < quantity; index += 1) {
      const copy = transformCadEntity(entity, { kind: 'move', dx: dx * index, dy: dy * index });
      copies.push({ ...copy, id: entityId('array') });
    }
    await appendEntities(copies);
  };

  const commitDrawing = async (point: Point2) => {
    if (tool === 'line') {
      if (draft.length === 0) {
        setDraft([point]);
        return;
      }
      await appendEntities([makeShape({ kind: 'line', start: draft[0], end: point })]);
      setDraft([]);
      return;
    }
    if (tool === 'circle') {
      if (draft.length === 0) {
        setDraft([point]);
        return;
      }
      const radius = Math.max(1, distance2(draft[0], point));
      await appendEntities([makeShape({ kind: 'circle', center: draft[0], radius })]);
      setDraft([]);
      return;
    }
    if (tool === 'rect') {
      if (draft.length === 0) {
        setDraft([point]);
        return;
      }
      const origin = draft[0];
      await appendEntities([
        makeShape({
          kind: 'polyline',
          points: [
            origin,
            { x: point.x, y: origin.y },
            point,
            { x: origin.x, y: point.y },
          ],
          closed: true,
        }),
      ]);
      setDraft([]);
      return;
    }
    if (tool === 'arc') {
      if (draft.length === 0) {
        setDraft([point]);
        return;
      }
      if (draft.length === 1) {
        if (distance2(draft[0], point) < 1) return;
        setDraft([draft[0], point]);
        return;
      }
      const center = draft[0];
      const radius = distance2(center, draft[1]);
      let startAngle = angleDeg(center, draft[1]);
      let endAngle = angleDeg(center, point);
      if (endAngle <= startAngle) endAngle += 360;
      await appendEntities([makeShape({ kind: 'arc', center, radius, startAngle, endAngle })]);
      setDraft([]);
      return;
    }
    if (tool === 'polyline') {
      setDraft((current) => {
        const previous = current[current.length - 1];
        if (previous && distance2(previous, point) < 0.001) return current;
        return [...current, point];
      });
      return;
    }
    if (tool === 'measure') {
      if (draft.length === 0) {
        setDraft([point]);
        return;
      }
      const distance = distance2(draft[0], point);
      let angle = angleDeg(draft[0], point);
      if (angle > 180) angle -= 360;
      setMeasurement(`${distance.toFixed(0)} mm · ${angle.toFixed(1)}° · Δ ${(point.x - draft[0].x).toFixed(0)}, ${(point.y - draft[0].y).toFixed(0)}`);
      setDraft([]);
    }
  };

  const completePolyline = async (close: boolean) => {
    if (tool !== 'polyline' || draft.length < 2) {
      setDraft([]);
      return;
    }
    await appendEntities([makeShape({ kind: 'polyline', points: draft, closed: close })]);
    setDraft([]);
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button === 1 || tool === 'pan') {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panRef.current = { x: event.clientX, y: event.clientY, cx: viewCenter.x, cy: viewCenter.y };
      return;
    }
    if (event.button !== 0) return;
    const raw = toWorld(event);
    if (!raw) return;
    const point = snapForTool(raw, draft[draft.length - 1] ?? draft[0] ?? null).point;
    if (tool === 'select') {
      const tolerance = 12 / zoom;
      let found: CadEntity | null = null;
      for (let index = visibleEntities.length - 1; index >= 0; index -= 1) {
        const entity = visibleEntities[index];
        if (layerMap.get(entity.layer)?.locked) continue;
        if (hitTestCadEntity(entity, point, tolerance)) {
          found = entity;
          break;
        }
      }
      setSelectedId(found?.id ?? null);
      setDraft([]);
      return;
    }
    if (activeLayerLocked) {
      setStatusMessage(`Layer ${activeLayer} is locked`);
      return;
    }
    void commitDrawing(point);
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const scale = rect.width / (1000 / zoom) || 1;
      setViewCenter({
        x: panRef.current.cx - (event.clientX - panRef.current.x) / scale,
        y: panRef.current.cy + (event.clientY - panRef.current.y) / scale,
      });
      return;
    }
    const raw = toWorld(event);
    if (!raw) return;
    const snapped = snapForTool(raw, draft[draft.length - 1] ?? draft[0] ?? null);
    setHover(snapped.point);
    setSnapIndicator({ point: snapped.point, kind: snapped.kind });
  };

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const raw = toWorld(event);
    if (!raw) return;
    const nextZoom = Math.max(0.05, Math.min(20, zoom * (event.deltaY < 0 ? 1.14 : 1 / 1.14)));
    const ratio = zoom / nextZoom;
    setViewCenter({ x: raw.x + (viewCenter.x - raw.x) * ratio, y: raw.y + (viewCenter.y - raw.y) * ratio });
    setZoom(nextZoom);
  };

  const runCommand = async () => {
    const parsed = parseProCadCommand(command);
    const echo = `> ${command.trim()}`;
    const pushLog = (line: string) => setCommandLog((current) => [...current.slice(-4), line]);
    setCommand('');
    if (command.trim()) pushLog(echo);
    if (parsed.type === 'invalid') {
      pushLog(parsed.reason);
      setStatusMessage(parsed.reason);
      return;
    }
    if (parsed.type === 'help') {
      setCommandLog([
        'LINE 0,0 2000,0 · CIRCLE 1200,800 350 · RECT 400,300 2400,1800',
        'PLINE 0,0 500,0 500,300 CLOSE · OFFSET 250 · MEASURE',
        'FIT · UNDO · REDO · ERASE · HELP',
      ]);
      return;
    }
    if (parsed.type === 'fit') { fit(); setStatusMessage('Zoomed to drawing extents'); return; }
    if (parsed.type === 'undo') { await undo(); return; }
    if (parsed.type === 'redo') { await redo(); return; }
    if (parsed.type === 'erase') { await removeSelected(); return; }
    if (parsed.type === 'measure') { setTool('measure'); setStatusMessage('Measure: click two points'); return; }
    if (parsed.type === 'offset') {
      if (!selected) { setStatusMessage('Select an entity before OFFSET'); return; }
      if (layerMap.get(selected.layer)?.locked) { setStatusMessage('That layer is locked'); return; }
      await updateEntity(offsetEntity(selected, parsed.amount));
      setStatusMessage(`Offset by ${parsed.amount} mm`);
      return;
    }
    if (parsed.type === 'line') {
      await appendEntities([makeShape({ kind: 'line', start: parsed.start, end: parsed.end })]);
      pushLog(`Line created · ${parsed.start.x},${parsed.start.y} → ${parsed.end.x},${parsed.end.y}`);
      return;
    }
    if (parsed.type === 'circle') {
      await appendEntities([makeShape({ kind: 'circle', center: parsed.center, radius: parsed.radius })]);
      pushLog(`Circle created · r ${parsed.radius}`);
      return;
    }
    if (parsed.type === 'rect') {
      const { corner, width, height } = parsed;
      await appendEntities([
        makeShape({
          kind: 'polyline',
          points: [
            corner,
            { x: corner.x + width, y: corner.y },
            { x: corner.x + width, y: corner.y + height },
            { x: corner.x, y: corner.y + height },
          ],
          closed: true,
        }),
      ]);
      pushLog(`Rect created · ${width} × ${height} mm`);
      return;
    }
    if (parsed.type === 'polyline') {
      await appendEntities([makeShape({ kind: 'polyline', points: parsed.points, closed: parsed.closed })]);
      pushLog(`Polyline created · ${parsed.points.length} vertices`);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (editing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) void redo();
        else void undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        void redo();
        return;
      }
      if (event.key === 'Escape') {
        if (ghost.suggestion) return;
        setDraft([]);
        if (tool !== 'select') setTool('select');
        return;
      }
      if (event.key === 'Enter' && tool === 'polyline') {
        event.preventDefault();
        void completePolyline(false);
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (!selected) return;
        event.preventDefault();
        if (layerMap.get(selected.layer)?.locked) {
          setStatusMessage('The selected layer is locked');
          return;
        }
        void removeSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const viewWidth = 1000 / zoom;
  const viewHeight = 700 / zoom;
  const minX = viewCenter.x - viewWidth / 2;
  const maxX = viewCenter.x + viewWidth / 2;
  const minY = viewCenter.y - viewHeight / 2;
  const maxY = viewCenter.y + viewHeight / 2;
  const gridStep = zoom > 2 ? 100 : zoom > 0.7 ? 500 : 1000;
  const gridLines: React.ReactNode[] = [];
  if (showGrid) {
    for (let x = Math.ceil(minX / gridStep) * gridStep; x <= maxX; x += gridStep) {
      gridLines.push(<line key={`gx-${x}`} x1={x} y1={minY} x2={x} y2={maxY} stroke="#1e2d46" strokeWidth={1 / zoom} vectorEffect="non-scaling-stroke" />);
    }
    for (let y = Math.ceil(minY / gridStep) * gridStep; y <= maxY; y += gridStep) {
      gridLines.push(<line key={`gy-${y}`} x1={minX} y1={y} x2={maxX} y2={y} stroke="#1e2d46" strokeWidth={1 / zoom} vectorEffect="non-scaling-stroke" />);
    }
  }

  const previewPoint = hover;
  const preview = (() => {
    if (!previewPoint) return null;
    if (tool === 'line' && draft.length === 1) {
      return <line x1={draft[0].x} y1={draft[0].y} x2={previewPoint.x} y2={previewPoint.y} stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />;
    }
    if (tool === 'polyline' && draft.length > 0) {
      const points = [...draft, previewPoint];
      return <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />;
    }
    if (tool === 'rect' && draft.length === 1) {
      return (
        <polygon
          points={`${draft[0].x},${draft[0].y} ${previewPoint.x},${draft[0].y} ${previewPoint.x},${previewPoint.y} ${draft[0].x},${previewPoint.y}`}
          fill="rgba(34,211,238,0.04)"
          stroke="#67e8f9"
          strokeWidth={1}
          strokeDasharray="5 4"
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    if (tool === 'circle' && draft.length === 1) {
      return <circle cx={draft[0].x} cy={draft[0].y} r={Math.max(0.01, distance2(draft[0], previewPoint))} fill="none" stroke="#67e8f9" strokeWidth={1} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />;
    }
    if (tool === 'arc' && draft.length === 1) {
      return <line x1={draft[0].x} y1={draft[0].y} x2={previewPoint.x} y2={previewPoint.y} stroke="#67e8f9" strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />;
    }
    if (tool === 'arc' && draft.length === 2) {
      const center = draft[0];
      const radius = distance2(center, draft[1]);
      let startAngle = angleDeg(center, draft[1]);
      let endAngle = angleDeg(center, previewPoint);
      if (endAngle <= startAngle) endAngle += 360;
      return <CadShape entity={{ id: 'preview-arc', layer: activeLayer, kind: 'arc', center, radius, startAngle, endAngle }} stroke="#67e8f9" width={1} dash="5 4" />;
    }
    if (tool === 'measure' && draft.length === 1) {
      return <line x1={draft[0].x} y1={draft[0].y} x2={previewPoint.x} y2={previewPoint.y} stroke="#fbbf24" strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />;
    }
    return null;
  })();

  if (!doc) {
    return (
      <div className="flex h-full flex-col bg-[var(--hi-surface)] text-[var(--hi-text)]">
        <StudioEmpty title="No drawing loaded">Create or open a CAD project to start drafting.</StudioEmpty>
      </div>
    );
  }

  const ghostBar = (
    <GhostHintBar
      suggestion={ghost.suggestion}
      status={ghost.status}
      isLocal={ghost.isLocal}
      onAccept={() => void ghost.accept()}
      onRefresh={ghost.refresh}
      onDismiss={ghost.dismiss}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--hi-surface)] text-[var(--hi-text)]">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[var(--hi-border)] px-3">
        <span className="text-[11px] font-bold uppercase tracking-[0.16em]">Hi CAD</span>
        <span className="truncate text-[10px] text-[var(--hi-text-muted)]">{doc.state.title}</span>
        <StudioSegmented
          ariaLabel="CAD view"
          value={view}
          onChange={(value) => setView(value as CadView)}
          options={[
            { id: '2d', label: 'Plan 2D' },
            { id: '3d', label: '3D Solids' },
          ]}
        />
        <div className="ml-auto flex items-center gap-1">
          <StudioToolButton title="Undo" onClick={() => void undo()} disabled={!canUndo}>
            <Undo2 className="h-3.5 w-3.5" />
          </StudioToolButton>
          <StudioToolButton title="Redo" onClick={() => void redo()} disabled={!canRedo}>
            <Redo2 className="h-3.5 w-3.5" />
          </StudioToolButton>
          <button
            type="button"
            className={studioButton}
            onClick={() => download('drawing.dxf', writeDxf(doc.state), 'application/dxf')}
          >
            <Download className="h-3 w-3" /> DXF
          </button>
          <button type="button" className={studioButton} onClick={() => fileRef.current?.click()}>
            <Upload className="h-3 w-3" /> Import
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".dxf,text/plain"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file.text().then((text) => {
                const result = parseDxf(text);
                if (result.entities.length === 0) {
                  setStatusMessage('No supported DXF entities found');
                  return;
                }
                void appendEntities(result.entities);
                setStatusMessage(`Imported ${result.entities.length} entities${result.skipped.length ? `; skipped ${result.skipped.join(', ')}` : ''}`);
              });
              event.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-[var(--hi-border)] py-2">
          <StudioToolButton title="Select (Esc)" active={tool === 'select'} onClick={() => { setTool('select'); setDraft([]); }}>
            <MousePointer2 className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Line" active={tool === 'line'} onClick={() => { setTool('line'); setDraft([]); }}>
            <Minus className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Polyline" active={tool === 'polyline'} onClick={() => { setTool('polyline'); setDraft([]); }}>
            <Layers className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Rectangle" active={tool === 'rect'} onClick={() => { setTool('rect'); setDraft([]); }}>
            <Square className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Circle" active={tool === 'circle'} onClick={() => { setTool('circle'); setDraft([]); }}>
            <Circle className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Arc" active={tool === 'arc'} onClick={() => { setTool('arc'); setDraft([]); }}>
            <Box className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Measure" active={tool === 'measure'} onClick={() => { setTool('measure'); setDraft([]); }}>
            <Ruler className="h-4 w-4" />
          </StudioToolButton>
          <StudioToolButton title="Pan (middle drag)" active={tool === 'pan'} onClick={() => setTool('pan')}>
            <Hand className="h-4 w-4" />
          </StudioToolButton>
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden" style={{ backgroundColor: view === '2d' && plotBackground ? '#f4f7fb' : '#0b1320' }}>
          {view === '2d' && (
            <>
              <div className="absolute left-3 top-3 z-20 flex items-center gap-1">
                <label className="sr-only" htmlFor="cad-active-layer">Active layer</label>
                <select
                  id="cad-active-layer"
                  value={activeLayer}
                  onChange={(event) => setActiveLayer(event.target.value)}
                  className="h-7 border border-[#2b3e5e] bg-[#0b1320]/90 px-1.5 font-mono text-[10px] text-[#dbe7f7] outline-none focus:border-[#38bdf8]"
                >
                  {layers.filter((layer) => layer.visible).map((layer) => (
                    <option key={layer.id} value={layer.id}>{layer.id}</option>
                  ))}
                </select>
                <button type="button" title="Zoom to fit" aria-label="Zoom to fit" onClick={fit} className="flex h-7 w-7 items-center justify-center border border-[#2b3e5e] bg-[#0b1320]/90 text-[#94a3b8] hover:text-[#38bdf8]">
                  <Maximize className="h-3.5 w-3.5" />
                </button>
                <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(20, value * 1.2))} className="flex h-7 w-7 items-center justify-center border border-[#2b3e5e] bg-[#0b1320]/90 text-[#94a3b8] hover:text-[#38bdf8]">
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(0.05, value / 1.2))} className="flex h-7 w-7 items-center justify-center border border-[#2b3e5e] bg-[#0b1320]/90 text-[#94a3b8] hover:text-[#38bdf8]">
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button type="button" title="Toggle dark/plot background" onClick={() => setPlotBackground((value) => !value)} className="h-7 border border-[#2b3e5e] bg-[#0b1320]/90 px-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#94a3b8] hover:text-[#38bdf8]">
                  {plotBackground ? 'Plot' : 'Dark'}
                </button>
              </div>
              <div className="pointer-events-none absolute right-3 top-3 z-20 border border-[#2b3e5e] bg-[#0b1320]/85 px-2 py-1 font-mono text-[9.5px] text-[#94a3b8]">
                {hover ? `${hover.x.toFixed(0)}, ${hover.y.toFixed(0)} mm` : 'X 0 · Y 0'}
              </div>
              {measurement && (
                <div className="pointer-events-none absolute left-3 top-12 z-20 border border-amber-500/40 bg-[#0b1320]/90 px-2 py-1 font-mono text-[10px] text-amber-200">
                  {measurement}
                </div>
              )}
              <svg
                ref={svgRef}
                className="h-full w-full touch-none select-none"
                viewBox={`${minX} ${-maxY} ${viewWidth} ${viewHeight}`}
                preserveAspectRatio="xMidYMid meet"
                style={{ cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={() => { panRef.current = null; }}
                onPointerCancel={() => { panRef.current = null; }}
                onPointerLeave={() => { if (!panRef.current) { setHover(null); setSnapIndicator(null); } }}
                onWheel={handleWheel}
                onDoubleClick={(event) => {
                  if (tool === 'polyline') {
                    event.preventDefault();
                    void completePolyline(false);
                  }
                }}
                aria-label="CAD drafting viewport. Draw with the selected tool; wheel zooms, middle-drag pans."
              >
                <rect x={minX} y={-maxY} width={viewWidth} height={viewHeight} fill={plotBackground ? '#f4f7fb' : '#0b1320'} />
                <g transform="scale(1,-1)">
                  {gridLines}
                  <line x1={0} y1={minY} x2={0} y2={maxY} stroke="#31527d" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                  <line x1={minX} y1={0} x2={maxX} y2={0} stroke="#31527d" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                  {visibleEntities.map((entity) => {
                    const layer = layerMap.get(entity.layer);
                    const isSelected = entity.id === selectedId;
                    const stroke = isSelected ? '#38bdf8' : plotBackground ? '#17233a' : layer?.color ?? '#dbe7f7';
                    return (
                      <CadShape
                        key={entity.id}
                        entity={entity}
                        stroke={stroke}
                        width={(layer?.lineWidth ?? 1.2) + (isSelected ? 1 : 0)}
                        opacity={layer?.locked ? 0.5 : 1}
                      />
                    );
                  })}
                  {ghostEntities.map((entity) => (
                    <CadShape
                      key={`ghost-${entity.id}`}
                      entity={entity}
                      stroke="#67e8f9"
                      width={1.1}
                      dash="8 6"
                      opacity={0.52}
                    />
                  ))}
                  {preview}
                  {snapIndicator && snapIndicator.kind !== 'free' && tool !== 'select' && (
                    <g>
                      <circle cx={snapIndicator.point.x} cy={snapIndicator.point.y} r={7 / zoom} fill="none" stroke={snapIndicator.kind === 'grid' ? '#64748b' : '#fbbf24'} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      {snapIndicator.kind !== 'grid' && (
                        <>
                          <line x1={snapIndicator.point.x - 9 / zoom} y1={snapIndicator.point.y} x2={snapIndicator.point.x + 9 / zoom} y2={snapIndicator.point.y} stroke="#fbbf24" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                          <line x1={snapIndicator.point.x} y1={snapIndicator.point.y - 9 / zoom} x2={snapIndicator.point.x} y2={snapIndicator.point.y + 9 / zoom} stroke="#fbbf24" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                        </>
                      )}
                    </g>
                  )}
                </g>
                {draft.length === 1 && tool === 'measure' && hover && (
                  <text x={draft[0].x + 8 / zoom} y={-((draft[0].y + hover.y) / 2) - 8 / zoom} fill="#fde68a" fontSize={11 / zoom} fontFamily="monospace">
                    {distance2(draft[0], hover).toFixed(0)} mm
                  </text>
                )}
              </svg>
              <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col gap-1">
                <div className="pointer-events-none w-fit max-w-full border border-[#22324f] bg-[#08111f]/90 px-2 py-1 font-mono text-[9.5px] leading-relaxed text-[#7f95b3]">
                  {commandLog.slice(-2).map((line, index) => <div key={`${index}-${line}`} className="truncate">{line}</div>)}
                </div>
                <label className="flex h-8 items-center gap-2 border border-[#2b3e5e] bg-[#08111f]/95 px-2 font-mono text-[10px] text-[#67e8f9] focus-within:border-[#38bdf8]">
                  <span aria-hidden="true">COMMAND</span>
                  <input
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void runCommand();
                    }}
                    aria-label="CAD command line"
                    placeholder="RECT 400,300 2400,1800 · LINE 0,0 2000,0 · HELP"
                    className="h-full flex-1 bg-transparent font-mono text-[10px] text-[#dbe7f7] outline-none placeholder:text-[#526782]"
                  />
                </label>
              </div>
              <div className="absolute bottom-[92px] right-3 z-20">{ghostBar}</div>
            </>
          )}
          {view === '3d' && (
            <div className="flex h-full min-h-0">
              <div className="w-44 shrink-0 space-y-1 overflow-y-auto border-r border-[#22324f] p-2">
                <div className="mb-2 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#7f95b3]">3D Solids</div>
                {solids.length === 0 && <p className="text-[10px] leading-relaxed text-[#7f95b3]">Add a primitive or an extruded profile.</p>}
                {solids.map((solid) => (
                  <button
                    key={solid.id}
                    type="button"
                    onClick={() => setSelectedSolidId(solid.id)}
                    className={`flex w-full items-center gap-2 border px-1.5 py-1 text-left text-[10px] ${
                      selectedSolidId === solid.id ? 'border-[#38bdf8]/70 bg-[#12243b] text-[#dbe7f7]' : 'border-transparent text-[#94a3b8] hover:border-[#2b3e5e]'
                    }`}
                  >
                    <span className="h-2 w-2 shrink-0" style={{ backgroundColor: solid.color }} />
                    <span className="truncate">{solid.name}</span>
                    <span className="ml-auto text-[9px] text-[#64748b]">{solid.kind}</span>
                  </button>
                ))}
                <div className="mt-3 grid grid-cols-1 gap-1 border-t border-[#22324f] pt-2">
                  {CAD_SOLID_KINDS.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className="flex h-7 items-center gap-2 border border-[#2b3e5e] px-2 text-[10px] text-[#dbe7f7] hover:border-[#38bdf8]"
                      onClick={() => {
                        const id = entityId('solid');
                        const solid = makeCadSolid(kind, id, solids.length);
                        void execute('cad.addSolid', { solid });
                        setSelectedSolidId(id);
                      }}
                    >
                      <Box className="h-3 w-3" /> {kind}
                    </button>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 border-t border-[#22324f] pt-2">
                  <button
                    type="button"
                    className="h-7 border border-[#2b3e5e] text-[10px] text-[#dbe7f7] hover:border-[#38bdf8]"
                    onClick={() => download('solids.svg', cadSolidsToSvg(solids, 1200, 800, '#0b1320'), 'image/svg+xml')}
                  >
                    3D SVG
                  </button>
                  <button
                    type="button"
                    className="h-7 border border-[#2b3e5e] text-[10px] text-[#dbe7f7] hover:border-[#38bdf8]"
                    onClick={() => download('solids.obj', cadSolidsToObj(solids), 'text/plain')}
                  >
                    OBJ
                  </button>
                </div>
              </div>
              <div className="relative min-w-0 flex-1">
                <div className="absolute inset-0 flex items-center justify-center p-5" dangerouslySetInnerHTML={{ __html: cadSolidsToSvg(solids, 1200, 800, '#0b1320') }} />
                {solids.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <p className="text-[11px] text-[#7f95b3]">Add a box, cylinder or extrusion from the left.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="w-72 shrink-0 overflow-y-auto border-l border-[var(--hi-border)] pb-16">
          {view === '2d' ? (
            <>
              {selected ? (
                <EntityInspector
                  entity={selected}
                  layers={layers}
                  onUpdate={(entity) => {
                    if (layerMap.get(selected.layer)?.locked) {
                      setStatusMessage('The selected layer is locked');
                      return;
                    }
                    void updateEntity(entity);
                    setStatusMessage('Geometry updated');
                  }}
                  onRemove={() => void removeSelected()}
                  onArray={(entity, quantity, dx, dy) => void arraySelected(entity, quantity, dx, dy)}
                />
              ) : (
                <StudioSection title="Drawing">
                  <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">
                    Select an entity to measure and transform it. Use the tool rail to draft, or type a precise command.
                  </p>
                  <button
                    type="button"
                    className={`${studioPrimaryButton} w-full`}
                    onClick={() => { setTool('select'); setStatusMessage('Select tool active'); }}
                  >
                    <MousePointer2 className="h-3 w-3" /> Select tool
                  </button>
                </StudioSection>
              )}
              <LayerManager
                layers={layers}
                activeLayer={activeLayer}
                entityCounts={layerCounts}
                onLayers={handleLayers}
                onActive={setActiveLayer}
              />
            </>
          ) : selectedSolid ? (
            <SolidInspector
              solid={selectedSolid}
              onUpdate={async (patch: CadSolidPatch) => {
                await execute('cad.updateSolid', { id: selectedSolid.id, patch });
                setStatusMessage('Solid updated');
              }}
              onRemove={async () => {
                await execute('cad.removeSolid', { id: selectedSolid.id });
                setSelectedSolidId(null);
                setStatusMessage('Solid removed');
              }}
            />
          ) : (
            <StudioSection title="Solid properties">
              <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">
                Pick a solid from the list to edit its dimensions, profile and material color.
              </p>
            </StudioSection>
          )}
        </aside>
      </div>

      <StudioStatusBar
        right={<span className="pr-20 font-mono">{entities.length} entities · {solids.length} solids · {Math.round(zoom * 100)}%</span>}
      >
        <button type="button" aria-pressed={showGrid} onClick={() => setShowGrid((value) => !value)} className={showGrid ? 'font-semibold text-[var(--hi-navy-accent)]' : ''}>GRID</button>
        <button type="button" aria-pressed={ortho} onClick={() => setOrtho((value) => !value)} className={ortho ? 'font-semibold text-[var(--hi-navy-accent)]' : ''}>ORTHO</button>
        <button type="button" aria-pressed={osnap} onClick={() => setOsnap((value) => !value)} className={osnap ? 'font-semibold text-[var(--hi-navy-accent)]' : ''}>OSNAP</button>
        <select
          aria-label="Snap step"
          value={snapStep}
          onChange={(event) => setSnapStep(Number(event.target.value))}
          className="h-4 border-0 bg-transparent p-0 font-mono text-[10px] text-[var(--hi-text-muted)] outline-none"
        >
          {SNAP_STEPS.map((step) => <option key={step} value={step}>{step} mm</option>)}
        </select>
        <span className="h-3 w-px bg-[var(--hi-border)]" />
        <span className="truncate">{statusMessage}</span>
      </StudioStatusBar>
    </div>
  );
}

export default HiCadProjectWorkspace;
