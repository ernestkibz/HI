import React, { useMemo, useRef, useState } from 'react';
import { Grid2X2, DoorOpen, Square, Ruler, Layers, Plus, Minus, Download, Undo2, Redo2 } from 'lucide-react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  archProDocumentSpec,
  archProToCsv,
  archProToIfc,
  archProToSvg,
  buildingTotals,
  makeEntityId,
  makeStory,
  nearestWall,
  placeOpening,
  rectFromDrag,
  snapPoint,
  storyTotals,
  wallLength,
  type ArchOpening,
  type ArchPoint,
  type ArchProRoom,
  type ArchProState,
  type ArchStory,
  type ArchWall,
} from '../../core/archProEngine';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';

type ArchTool = 'select' | 'wall' | 'door' | 'window' | 'room';
type ArchSelection = { kind: 'room' | 'wall' | 'opening' | 'story'; id: string } | null;
const SCALE = 70;
const VIEW_W = 1000;
const VIEW_H = 680;

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

const TOOL_INFO: Array<{ id: ArchTool; label: string; key: string }> = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'wall', label: 'Wall', key: 'W' },
  { id: 'door', label: 'Door', key: 'D' },
  { id: 'window', label: 'Window', key: 'N' },
  { id: 'room', label: 'Room', key: 'R' },
];

/** Hi Arch: an editable multi-story plan on the real saved project document. */
export const HiArchWorkbench: React.FC = () => {
  const doc = useProjectDocument(archProDocumentSpec);
  const [tool, setTool] = useState<ArchTool>('select');
  const [mode, setMode] = useState<'plan' | 'schedule'>('plan');
  const [selection, setSelection] = useState<ArchSelection>(null);
  const [storyId, setStoryId] = useState('story-1');
  const [gridStep, setGridStep] = useState(0.5);
  const [snap, setSnap] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<ArchPoint>({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ kind: 'pan' | 'draw'; start: ArchPoint; startClient?: ArchPoint; panStart?: ArchPoint } | null>(null);
  const [preview, setPreview] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const ghost = useGhostSketch({
    workspace: 'arch',
    prompt: 'Propose the next useful room for this plan, respecting occupied space and keeping the room rectangular.',
    context: {
      title: doc?.state.title ?? '',
      story: storyId,
      rooms: (doc?.state.rooms ?? []).map((room) => ({ id: room.id, name: room.name, x: room.x, y: room.y, w: room.w, h: room.h, storyId: room.storyId })),
      totals: doc ? storyTotals(doc.state, storyId) : null,
    },
    enabled: !!doc,
    onAccept: async (suggestion) => {
      if (!doc || suggestion.workspace !== 'arch') return;
      const room = suggestion.data.room as { name?: string; x?: number; y?: number; w?: number; h?: number } | undefined;
      if (!room) return;
      const id = makeEntityId('room');
      await doc.execute('arch.addRoom', {
        room: {
          id,
          name: room.name ?? 'Studio',
          x: room.x ?? 0,
          y: room.y ?? 0,
          w: room.w ?? 4,
          h: room.h ?? 3,
          storyId,
        },
      });
      setSelection({ kind: 'room', id });
    },
  });

  const activeStory = doc?.state.stories.find((story) => story.id === storyId) ?? doc?.state.stories[0];
  const rooms = useMemo(
    () => (doc?.state.rooms ?? []).filter((room) => (room.storyId ?? storyId) === storyId),
    [doc, storyId],
  );
  const walls = useMemo(
    () => (doc?.state.walls ?? []).filter((wall) => wall.storyId === storyId),
    [doc, storyId],
  );
  const openings = useMemo(() => {
    const ids = new Set(walls.map((wall) => wall.id));
    return (doc?.state.openings ?? []).filter((opening) => ids.has(opening.wallId));
  }, [doc, walls]);

  if (!doc) return null;

  const state = doc.state;
  const totals = storyTotals(state, storyId);
  const building = buildingTotals(state);
  const selectedRoom = selection?.kind === 'room' ? state.rooms.find((room) => room.id === selection.id) : undefined;
  const selectedWall = selection?.kind === 'wall' ? state.walls.find((wall) => wall.id === selection.id) : undefined;
  const selectedOpening = selection?.kind === 'opening' ? state.openings.find((opening) => opening.id === selection.id) : undefined;
  const selectedStory = selection?.kind === 'story' ? state.stories.find((story) => story.id === selection.id) : undefined;

  const worldPoint = (event: React.PointerEvent): ArchPoint => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const pointer = svg.createSVGPoint();
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const local = pointer.matrixTransform(ctm.inverse());
    const point = { x: (local.x - pan.x) / zoom / SCALE, y: (local.y - pan.y) / zoom / SCALE };
    return snap ? snapPoint(point, gridStep) : { x: Math.max(0, point.x), y: Math.max(0, point.y) };
  };

  const addStory = async () => {
    const id = makeEntityId('story');
    const last = state.stories[state.stories.length - 1];
    await doc.execute('arch.addStory', {
      story: makeStory(id, `Level ${state.stories.length + 1}`, last ? last.level + last.height : 0, activeStory?.height ?? 3),
    });
    setStoryId(id);
  };

  const exportSvg = () => download(`${state.title}.svg`, archProToSvg(state, { storyId }), 'image/svg+xml');
  const exportIfc = () => download(`${state.title}.ifc`, archProToIfc(state), 'model/ifc');
  const exportCsv = () => download(`${state.title}.csv`, archProToCsv(state), 'text/csv');

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--hi-surface)]" data-arch-workbench="true">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--hi-border)] px-2 py-1.5 text-xs">
        <button type="button" className="font-semibold" title="Rename project" onClick={async () => {
          const title = window.prompt('Floor plan name', state.title);
          if (title?.trim()) await doc.execute('arch.rename', { title });
        }}>{state.title}</button>
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        <div className="flex border border-[var(--hi-border)]">
          <button type="button" onClick={() => setMode('plan')} className={`px-2 py-1 ${mode === 'plan' ? 'bg-[#dbeafe] font-semibold dark:bg-[#13284a]' : ''}`}>Floor Plan</button>
          <button type="button" onClick={() => setMode('schedule')} className={`px-2 py-1 ${mode === 'schedule' ? 'bg-[#dbeafe] font-semibold dark:bg-[#13284a]' : ''}`}>Schedule</button>
        </div>
        <div className="ml-1 flex items-center gap-1">
          {state.stories.map((story) => (
            <button key={story.id} type="button" onClick={() => { setStoryId(story.id); setSelection(null); }} className={`border px-2 py-0.5 ${storyId === story.id ? 'border-[var(--hi-navy-accent)] font-semibold text-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)] opacity-70'}`}>
              {story.name}
            </button>
          ))}
          <button type="button" title="Add story" aria-label="Add story" onClick={() => void addStory()} className="border border-[var(--hi-border)] p-1"><Plus className="h-3 w-3" /></button>
        </div>
        <span className="ml-auto" />
        <button type="button" title="Undo" aria-label="Undo" disabled={!doc.canUndo} onClick={() => void doc.undo()} className="border border-[var(--hi-border)] p-1 disabled:opacity-30"><Undo2 className="h-3.5 w-3.5" /></button>
        <button type="button" title="Redo" aria-label="Redo" disabled={!doc.canRedo} onClick={() => void doc.redo()} className="border border-[var(--hi-border)] p-1 disabled:opacity-30"><Redo2 className="h-3.5 w-3.5" /></button>
        <button type="button" className="flex items-center gap-1 border border-[var(--hi-border)] px-2 py-1" onClick={exportSvg}><Download className="h-3 w-3" />SVG</button>
        <button type="button" className="flex items-center gap-1 border border-[var(--hi-border)] px-2 py-1" onClick={exportIfc}><Download className="h-3 w-3" />IFC</button>
        <button type="button" className="flex items-center gap-1 border border-[var(--hi-border)] px-2 py-1" onClick={exportCsv}><Download className="h-3 w-3" />CSV</button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-[var(--hi-border)] py-2">
          {TOOL_INFO.map((item) => (
            <button
              key={item.id}
              type="button"
              title={`${item.label} (${item.key})`}
              aria-label={item.label}
              onClick={() => setTool(item.id)}
              className={`flex h-9 w-9 flex-col items-center justify-center border text-[9px] ${tool === item.id ? 'border-[var(--hi-navy-accent)] bg-[#dbeafe] text-[var(--hi-navy-accent)] dark:bg-[#13284a]' : 'border-[var(--hi-border)]'}`}
            >
              {item.id === 'select' ? <Ruler className="h-3.5 w-3.5" /> : item.id === 'wall' ? <Grid2X2 className="h-3.5 w-3.5" /> : item.id === 'door' ? <DoorOpen className="h-3.5 w-3.5" /> : item.id === 'window' ? <Square className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
              {item.label}
            </button>
          ))}
          <span className="my-1 h-px w-7 bg-[var(--hi-border)]" />
          <button type="button" title="Zoom in" aria-label="Zoom in" className="flex h-8 w-8 items-center justify-center border border-[var(--hi-border)]" onClick={() => setZoom((value) => Math.min(3, value * 1.15))}><Plus className="h-3.5 w-3.5" /></button>
          <button type="button" title="Zoom out" aria-label="Zoom out" className="flex h-8 w-8 items-center justify-center border border-[var(--hi-border)]" onClick={() => setZoom((value) => Math.max(0.35, value / 1.15))}><Minus className="h-3.5 w-3.5" /></button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {mode === 'plan' ? (
            <ArchPlanCanvas
              svgRef={svgRef}
              rooms={rooms}
              walls={walls}
              openings={openings}
              story={activeStory}
              tool={tool}
              selection={selection}
              gridStep={gridStep}
              zoom={zoom}
              pan={pan}
              preview={preview}
              ghostRoom={ghost.suggestion?.workspace === 'arch' ? (ghost.suggestion.data.room as { x: number; y: number; w: number; h: number; name: string } | undefined) : undefined}
              onSelect={setSelection}
              onWorld={worldPoint}
              onPointerDown={(event) => {
                if (event.button === 1 || event.altKey) {
                  dragRef.current = { kind: 'pan', start: { x: event.clientX, y: event.clientY }, panStart: pan };
                  return;
                }
                const point = worldPoint(event);
                if (tool === 'select') {
                  setSelection(null);
                  return;
                }
                if (tool === 'door' || tool === 'window') {
                  const wall = nearestWall(walls, point, 0.8);
                  if (!wall) return;
                  const placed = placeOpening(wall, point, tool === 'door' ? 0.9 : 1.2);
                  if (!placed) return;
                  const id = makeEntityId(tool);
                  void doc.execute('arch.addOpening', {
                    opening: { id, wallId: wall.id, kind: tool, offset: placed.offset, width: placed.width, sill: tool === 'door' ? 0 : 0.9, height: tool === 'door' ? 2.05 : 1.2 },
                  });
                  setSelection({ kind: 'opening', id });
                  return;
                }
                if (tool === 'wall') {
                  dragRef.current = { kind: 'draw', start: point };
                  setPreview({ x1: point.x, y1: point.y, x2: point.x, y2: point.y });
                  return;
                }
                if (tool === 'room') {
                  dragRef.current = { kind: 'draw', start: point };
                  setPreview({ x1: point.x, y1: point.y, x2: point.x, y2: point.y });
                }
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag) return;
                if (drag.kind === 'pan' && drag.panStart) {
                  setPan({ x: drag.panStart.x + event.clientX - drag.start.x, y: drag.panStart.y + event.clientY - drag.start.y });
                  return;
                }
                const point = worldPoint(event);
                setPreview({ x1: drag.start.x, y1: drag.start.y, x2: point.x, y2: point.y });
              }}
              onPointerUp={(event) => {
                const drag = dragRef.current;
                dragRef.current = null;
                if (!drag || drag.kind !== 'draw') return;
                const point = worldPoint(event);
                if (tool === 'wall') {
                  if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) >= 0.2) {
                    void doc.execute('arch.addWall', {
                      wall: { id: makeEntityId('wall'), storyId, x1: drag.start.x, y1: drag.start.y, x2: point.x, y2: point.y, thickness: state.wallThickness },
                    });
                  }
                } else if (tool === 'room') {
                  const rect = rectFromDrag(drag.start, point);
                  const id = makeEntityId('room');
                  void doc.execute('arch.addRoom', { room: { id, name: `Room ${state.rooms.length + 1}`, ...rect, storyId } });
                  setSelection({ kind: 'room', id });
                }
                setPreview(null);
              }}
            />
          ) : (
            <ArchSchedule rooms={rooms} walls={walls} openings={openings} stories={state.stories} storyId={storyId} totals={totals} onSelect={setSelection} />
          )}
          <div className="flex h-9 shrink-0 items-center gap-2 border-t border-[var(--hi-border)] px-2 text-[10px]">
            <span>{totals.rooms} rooms</span><span>·</span>
            <span>{totals.roomArea.toFixed(1)} m²</span><span>·</span>
            <span>{totals.wallLength.toFixed(1)} m walls</span><span>·</span>
            <span>{totals.doors} doors / {totals.windows} windows</span><span>·</span>
            <span>{building.roomArea.toFixed(1)} m² all stories</span>
            <GhostHintBar suggestion={ghost.suggestion} status={ghost.status} isLocal={ghost.isLocal} onAccept={() => void ghost.accept()} onRefresh={ghost.refresh} onDismiss={ghost.dismiss} className="ml-auto" />
          </div>
        </div>

        <aside className="w-64 shrink-0 overflow-y-auto border-l border-[var(--hi-border)] pb-16">
          <div className="flex items-center justify-between border-b border-[var(--hi-border)] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">
            <span>Inspector</span>
            <span>{selection?.kind ?? 'plan'}</span>
          </div>
          <ArchInspector
            doc={doc}
            state={state}
            storyId={storyId}
            activeStory={activeStory}
            selection={selection}
            room={selectedRoom}
            wall={selectedWall}
            opening={selectedOpening}
            story={selectedStory}
            onSelect={setSelection}
            onDeleteStory={(id) => { void doc.execute('arch.removeStory', { id }); setStoryId(state.stories.find((story) => story.id !== id)?.id ?? storyId); }}
          />
          <div className="border-t border-[var(--hi-border)] px-3 py-2">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Plan controls</div>
            <label className="flex items-center justify-between py-1 text-[11px]">Snap to grid
              <input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-2 py-1 text-[11px]">Grid step
              <select value={gridStep} onChange={(event) => setGridStep(Number(event.target.value))} className="border border-[var(--hi-border)] bg-transparent px-1 py-0.5">
                {[0.25, 0.5, 1, 2].map((step) => <option key={step} value={step}>{step} m</option>)}
              </select>
            </label>
            <button type="button" className="mt-1 w-full border border-[var(--hi-border)] px-2 py-1 text-[11px]" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Reset view</button>
          </div>
        </aside>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Plan canvas                                                        */
/* ------------------------------------------------------------------ */

interface ArchPlanCanvasProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  rooms: ArchProRoom[];
  walls: ArchWall[];
  openings: ArchOpening[];
  story: ArchStory | undefined;
  tool: ArchTool;
  selection: ArchSelection;
  gridStep: number;
  zoom: number;
  pan: ArchPoint;
  preview: { x1: number; y1: number; x2: number; y2: number } | null;
  ghostRoom: { x: number; y: number; w: number; h: number; name: string } | undefined;
  onSelect: (value: ArchSelection) => void;
  onWorld: (event: React.PointerEvent) => ArchPoint;
  onPointerDown: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: React.PointerEvent<SVGSVGElement>) => void;
}

const gridLines = (step: number) => {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let value = 0; value <= 30; value += step) xs.push(value);
  for (let value = 0; value <= 24; value += step) ys.push(value);
  return { xs, ys };
};

const ArchPlanCanvas: React.FC<ArchPlanCanvasProps> = ({
  svgRef,
  rooms,
  walls,
  openings,
  story,
  tool,
  selection,
  gridStep,
  zoom,
  pan,
  preview,
  ghostRoom,
  onSelect,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}) => {
  const grid = gridLines(gridStep);
  const passive = tool === 'select' ? 'auto' : 'none';
  return (
    <div className="relative min-h-0 flex-1 bg-[#f8fafc] dark:bg-[#0b1220]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        className="h-full w-full cursor-crosshair touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => undefined}
        onWheel={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <rect width={VIEW_W} height={VIEW_H} fill="transparent" />
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          {grid.xs.map((value) => (
            <line key={`x-${value}`} x1={value * SCALE} y1={0} x2={value * SCALE} y2={24 * SCALE} stroke="var(--hi-border)" strokeWidth={0.6} opacity={0.55} />
          ))}
          {grid.ys.map((value) => (
            <line key={`y-${value}`} x1={0} y1={value * SCALE} x2={30 * SCALE} y2={value * SCALE} stroke="var(--hi-border)" strokeWidth={0.6} opacity={0.55} />
          ))}
          {grid.xs.filter((_, index) => index % 2 === 0).map((value) => (
            <text key={`lx-${value}`} x={value * SCALE + 3} y={13} fontSize={9} fill="var(--hi-text-muted)">{value}m</text>
          ))}

          {rooms.map((room) => {
            const selected = selection?.kind === 'room' && selection.id === room.id;
            return (
              <g key={room.id} pointerEvents={passive} onPointerDown={(event) => { event.stopPropagation(); onSelect({ kind: 'room', id: room.id }); }}>
                <rect
                  x={room.x * SCALE}
                  y={room.y * SCALE}
                  width={room.w * SCALE}
                  height={room.h * SCALE}
                  fill={selected ? 'rgba(37,99,235,0.16)' : 'rgba(148,163,184,0.10)'}
                  stroke={selected ? '#2563eb' : '#94a3b8'}
                  strokeWidth={selected ? 1.6 : 0.9}
                />
                <text x={room.x * SCALE + 7} y={room.y * SCALE + 18} fontSize={11} fontWeight={600} fill="var(--hi-text)">{room.name}</text>
                <text x={room.x * SCALE + 7} y={room.y * SCALE + 32} fontSize={9.5} fill="var(--hi-text-muted)">{(room.w * room.h).toFixed(1)} m²</text>
              </g>
            );
          })}

          {walls.map((wall) => {
            const selected = selection?.kind === 'wall' && selection.id === wall.id;
            const angle = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
            const midX = ((wall.x1 + wall.x2) / 2) * SCALE;
            const midY = ((wall.y1 + wall.y2) / 2) * SCALE;
            return (
              <g key={wall.id} pointerEvents={passive} onPointerDown={(event) => { event.stopPropagation(); onSelect({ kind: 'wall', id: wall.id }); }}>
                <line x1={wall.x1 * SCALE} y1={wall.y1 * SCALE} x2={wall.x2 * SCALE} y2={wall.y2 * SCALE} stroke={selected ? '#2563eb' : '#1e293b'} strokeWidth={Math.max(3, wall.thickness * SCALE)} strokeLinecap="square" />
                {selected && (
                  <g transform={`translate(${midX} ${midY}) rotate(${(angle * 180) / Math.PI})`}>
                    <rect x={-22} y={-15} width={44} height={13} fill="#ffffff" stroke="#2563eb" strokeWidth={0.6} />
                    <text x={0} y={-5} textAnchor="middle" fontSize={8.5} fill="#1d4ed8">{wallLength(wall).toFixed(2)} m</text>
                  </g>
                )}
              </g>
            );
          })}

          {openings.map((opening) => {
            const wall = walls.find((item) => item.id === opening.wallId);
            if (!wall) return null;
            const length = wallLength(wall);
            const ux = (wall.x2 - wall.x1) / length;
            const uy = (wall.y2 - wall.y1) / length;
            const cx = (wall.x1 + ux * opening.offset) * SCALE;
            const cy = (wall.y1 + uy * opening.offset) * SCALE;
            const selected = selection?.kind === 'opening' && selection.id === opening.id;
            const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
            const w = opening.width * SCALE;
            const h = Math.max(4, wall.thickness * SCALE + 2);
            return (
              <g key={opening.id} transform={`translate(${cx} ${cy}) rotate(${angle})`} pointerEvents={passive} onPointerDown={(event) => { event.stopPropagation(); onSelect({ kind: 'opening', id: opening.id }); }}>
                <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={opening.kind === 'door' ? '#f8fafc' : '#e0f2fe'} stroke={selected ? '#2563eb' : opening.kind === 'door' ? '#0f172a' : '#0369a1'} strokeWidth={selected ? 1.8 : 0.9} />
                {opening.kind === 'door' ? (
                  <path d={`M ${-w / 2} ${-h / 2} A ${w} ${w} 0 0 1 ${w / 2} ${w - h / 2}`} fill="none" stroke="#64748b" strokeWidth={0.8} strokeDasharray="3 2" />
                ) : (
                  <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke="#0369a1" strokeWidth={0.9} />
                )}
              </g>
            );
          })}

          {ghostRoom && (
            <g pointerEvents="none">
              <rect x={ghostRoom.x * SCALE} y={ghostRoom.y * SCALE} width={ghostRoom.w * SCALE} height={ghostRoom.h * SCALE} fill="rgba(8,145,178,0.05)" stroke="#0891b2" strokeWidth={1.2} strokeDasharray="5 4" opacity={0.7} />
              <text x={ghostRoom.x * SCALE + 7} y={ghostRoom.y * SCALE + 17} fontSize={10} fill="#0891b2" opacity={0.8}>{ghostRoom.name} · {(ghostRoom.w * ghostRoom.h).toFixed(1)} m²</text>
            </g>
          )}

          {preview && tool === 'wall' && (
            <line x1={preview.x1 * SCALE} y1={preview.y1 * SCALE} x2={preview.x2 * SCALE} y2={preview.y2 * SCALE} stroke="#2563eb" strokeWidth={2} strokeDasharray="5 4" />
          )}
          {preview && tool === 'room' && (() => {
            const rect = rectFromDrag({ x: preview.x1, y: preview.y1 }, { x: preview.x2, y: preview.y2 });
            return <rect x={rect.x * SCALE} y={rect.y * SCALE} width={rect.w * SCALE} height={rect.h * SCALE} fill="rgba(37,99,235,0.08)" stroke="#2563eb" strokeWidth={1.6} strokeDasharray="5 4" />;
          })()}
        </g>
      </svg>
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 border border-[var(--hi-border)] bg-[var(--hi-surface)]/90 px-2 py-1 text-[10px]">
        <span>{story?.name ?? 'Ground floor'}</span><span>·</span><span>{Math.round(zoom * 100)}%</span><span>·</span><span>{tool}</span>
        {tool !== 'select' && <span className="text-[var(--hi-text-muted)]">{tool === 'wall' ? 'drag to draw' : tool === 'room' ? 'drag a room' : 'click a wall'}</span>}
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 border border-[var(--hi-border)] bg-[var(--hi-surface)]/90 px-2 py-1 text-[10px] text-[var(--hi-text-muted)]">Alt / middle-drag pan · wheel-free zoom buttons · {zoom.toFixed(2)}×</div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Schedule                                                           */
/* ------------------------------------------------------------------ */

const ArchSchedule: React.FC<{
  rooms: ArchProRoom[];
  walls: ArchWall[];
  openings: ArchOpening[];
  stories: ArchStory[];
  storyId: string;
  totals: ReturnType<typeof storyTotals>;
  onSelect: (value: ArchSelection) => void;
}> = ({ rooms, walls, openings, stories, storyId, totals, onSelect }) => (
  <div className="min-h-0 flex-1 overflow-auto p-4 text-xs">
    <div className="mb-4 flex flex-wrap gap-4">
      <Metric label="Floor" value={stories.find((story) => story.id === storyId)?.name ?? '—'} />
      <Metric label="Rooms" value={String(totals.rooms)} />
      <Metric label="Floor area" value={`${totals.roomArea.toFixed(2)} m²`} />
      <Metric label="Wall length" value={`${totals.wallLength.toFixed(2)} m`} />
      <Metric label="Doors / Windows" value={`${totals.doors} / ${totals.windows}`} />
    </div>
    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Room schedule</h3>
    <table className="mb-6 w-full border-collapse text-left">
      <thead><tr className="border-b border-[var(--hi-border)] text-[10px] uppercase text-[var(--hi-text-muted)]"><th className="py-1.5">Room</th><th>Width</th><th>Depth</th><th>Area</th><th>Perimeter</th></tr></thead>
      <tbody>
        {rooms.map((room) => (
          <tr key={room.id} className="border-b border-[var(--hi-border)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]" onClick={() => onSelect({ kind: 'room', id: room.id })}>
            <td className="py-1.5">{room.name}</td><td>{room.w.toFixed(2)} m</td><td>{room.h.toFixed(2)} m</td><td>{Math.round(room.w * room.h * 100) / 100} m²</td><td>{(2 * (room.w + room.h)).toFixed(2)} m</td>
          </tr>
        ))}
        {rooms.length === 0 && <tr><td colSpan={5} className="py-3 text-[var(--hi-text-muted)]">No rooms on this floor.</td></tr>}
      </tbody>
    </table>
    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Doors & windows</h3>
    <table className="w-full border-collapse text-left">
      <thead><tr className="border-b border-[var(--hi-border)] text-[10px] uppercase text-[var(--hi-text-muted)]"><th className="py-1.5">Type</th><th>Wall</th><th>Offset</th><th>Width</th><th>Sill</th><th>Height</th></tr></thead>
      <tbody>
        {openings.map((opening) => (
          <tr key={opening.id} className="border-b border-[var(--hi-border)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]" onClick={() => onSelect({ kind: 'opening', id: opening.id })}>
            <td className="py-1.5 capitalize">{opening.kind}</td><td>{opening.wallId}</td><td>{opening.offset.toFixed(2)} m</td><td>{opening.width.toFixed(2)} m</td><td>{opening.sill.toFixed(2)} m</td><td>{opening.height.toFixed(2)} m</td>
          </tr>
        ))}
        {openings.length === 0 && <tr><td colSpan={6} className="py-3 text-[var(--hi-text-muted)]">No openings on this floor.</td></tr>}
      </tbody>
    </table>
    <p className="mt-4 text-[10px] text-[var(--hi-text-muted)]">{walls.length} wall segments · schedule derives from the same document as the plan.</p>
  </div>
);

const Metric: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div><div className="text-[9px] uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">{label}</div><div className="text-sm font-semibold tabular-nums">{value}</div></div>
);

/* ------------------------------------------------------------------ */
/* Inspector                                                          */
/* ------------------------------------------------------------------ */

const NumInput: React.FC<{ value: number; step?: number; min?: number; onCommit: (value: number) => void; label: string }> = ({ value, step = 0.1, min, onCommit, label }) => (
  <input
    aria-label={label}
    type="number"
    value={value}
    step={step}
    min={min}
    onChange={(event) => { const next = Number(event.target.value); if (Number.isFinite(next)) onCommit(next); }}
    className="w-24 border border-[var(--hi-border)] bg-transparent px-1.5 py-0.5 text-right text-[11px] tabular-nums"
  />
);

const ArchInspector: React.FC<{
  doc: { execute: (name: string, args: unknown) => Promise<unknown> };
  state: ArchProState;
  storyId: string;
  activeStory: ArchStory | undefined;
  selection: ArchSelection;
  room: ArchProRoom | undefined;
  wall: ArchWall | undefined;
  opening: ArchOpening | undefined;
  story: ArchStory | undefined;
  onSelect: (value: ArchSelection) => void;
  onDeleteStory: (id: string) => void;
}> = ({ doc, state, storyId, activeStory, room, wall, opening, story, onDeleteStory }) => {
  if (room) {
    return (
      <div className="space-y-2 p-3 text-[11px]">
        <Field label="Name"><input value={room.name} onChange={(event) => void doc.execute('arch.updateRoom', { id: room.id, patch: { name: event.target.value } })} className="w-full border border-[var(--hi-border)] bg-transparent px-1.5 py-0.5" /></Field>
        <Field label="X (m)"><NumInput label="Room X" value={room.x} min={0} onCommit={(value) => void doc.execute('arch.updateRoom', { id: room.id, patch: { x: value } })} /></Field>
        <Field label="Y (m)"><NumInput label="Room Y" value={room.y} min={0} onCommit={(value) => void doc.execute('arch.updateRoom', { id: room.id, patch: { y: value } })} /></Field>
        <Field label="Width"><NumInput label="Room width" value={room.w} min={0.5} onCommit={(value) => void doc.execute('arch.updateRoom', { id: room.id, patch: { w: value } })} /></Field>
        <Field label="Depth"><NumInput label="Room depth" value={room.h} min={0.5} onCommit={(value) => void doc.execute('arch.updateRoom', { id: room.id, patch: { h: value } })} /></Field>
        <div className="border-t border-[var(--hi-border)] pt-2 text-[10px] text-[var(--hi-text-muted)]">Area {(room.w * room.h).toFixed(2)} m² · Perimeter {(2 * (room.w + room.h)).toFixed(2)} m</div>
        <button type="button" onClick={() => void doc.execute('arch.removeRoom', { id: room.id })} className="w-full border border-[#dc2626]/40 px-2 py-1 text-[11px] text-[#b91c1c]">Delete room</button>
      </div>
    );
  }
  if (wall) {
    return (
      <div className="space-y-2 p-3 text-[11px]">
        <div className="text-[10px] text-[var(--hi-text-muted)]">Wall {wall.id} · {wallLength(wall).toFixed(2)} m</div>
        <Field label="X1"><NumInput label="Wall X1" value={wall.x1} min={0} onCommit={(value) => void doc.execute('arch.updateWall', { id: wall.id, patch: { x1: value } })} /></Field>
        <Field label="Y1"><NumInput label="Wall Y1" value={wall.y1} min={0} onCommit={(value) => void doc.execute('arch.updateWall', { id: wall.id, patch: { y1: value } })} /></Field>
        <Field label="X2"><NumInput label="Wall X2" value={wall.x2} min={0} onCommit={(value) => void doc.execute('arch.updateWall', { id: wall.id, patch: { x2: value } })} /></Field>
        <Field label="Y2"><NumInput label="Wall Y2" value={wall.y2} min={0} onCommit={(value) => void doc.execute('arch.updateWall', { id: wall.id, patch: { y2: value } })} /></Field>
        <Field label="Thickness"><NumInput label="Wall thickness" value={wall.thickness} step={0.05} min={0.05} onCommit={(value) => void doc.execute('arch.updateWall', { id: wall.id, patch: { thickness: value } })} /></Field>
        <button type="button" onClick={() => void doc.execute('arch.removeWall', { id: wall.id })} className="mt-2 w-full border border-[#dc2626]/40 px-2 py-1 text-[11px] text-[#b91c1c]">Delete wall</button>
      </div>
    );
  }
  if (opening) {
    return (
      <div className="space-y-2 p-3 text-[11px]">
        <div className="text-[10px] capitalize text-[var(--hi-text-muted)]">{opening.kind} · on {opening.wallId}</div>
        <Field label="Offset (m)"><NumInput label="Opening offset" value={opening.offset} min={0} onCommit={(value) => void doc.execute('arch.updateOpening', { id: opening.id, patch: { offset: value } })} /></Field>
        <Field label="Width (m)"><NumInput label="Opening width" value={opening.width} min={0.3} onCommit={(value) => void doc.execute('arch.updateOpening', { id: opening.id, patch: { width: value } })} /></Field>
        <Field label="Sill (m)"><NumInput label="Opening sill" value={opening.sill} min={0} onCommit={(value) => void doc.execute('arch.updateOpening', { id: opening.id, patch: { sill: value } })} /></Field>
        <Field label="Height (m)"><NumInput label="Opening height" value={opening.height} min={0.3} onCommit={(value) => void doc.execute('arch.updateOpening', { id: opening.id, patch: { height: value } })} /></Field>
        <button type="button" onClick={() => void doc.execute('arch.removeOpening', { id: opening.id })} className="mt-2 w-full border border-[#dc2626]/40 px-2 py-1 text-[11px] text-[#b91c1c]">Delete opening</button>
      </div>
    );
  }
  if (story) {
    return (
      <div className="space-y-2 p-3 text-[11px]">
        <Field label="Name"><input value={story.name} onChange={(event) => void doc.execute('arch.updateStory', { id: story.id, patch: { name: event.target.value } })} className="w-full border border-[var(--hi-border)] bg-transparent px-1.5 py-0.5" /></Field>
        <Field label="Level (m)"><NumInput label="Story level" value={story.level} step={0.1} onCommit={(value) => void doc.execute('arch.updateStory', { id: story.id, patch: { level: value } })} /></Field>
        <Field label="Height (m)"><NumInput label="Story height" value={story.height} step={0.1} min={2} onCommit={(value) => void doc.execute('arch.updateStory', { id: story.id, patch: { height: value } })} /></Field>
        <button type="button" onClick={() => onDeleteStory(story.id)} disabled={state.stories.length <= 1} className="mt-2 w-full border border-[#dc2626]/40 px-2 py-1 text-[11px] text-[#b91c1c] disabled:opacity-30">Delete story</button>
      </div>
    );
  }
  return (
    <div className="space-y-2 p-3 text-[11px]">
      <p className="text-[var(--hi-text-muted)]">Select a room, wall, door or window on the plan to edit it. Choose a tool on the left and draw directly.</p>
      {activeStory && (
        <div className="border-t border-[var(--hi-border)] pt-2">
          <div className="text-[10px] uppercase tracking-[0.1em] text-[var(--hi-text-muted)]">Active story</div>
          <div className="mt-1 font-semibold">{activeStory.name}</div>
          <div className="text-[10px] text-[var(--hi-text-muted)]">Level {activeStory.level.toFixed(2)} m · Height {activeStory.height.toFixed(2)} m</div>
        </div>
      )}
      <div className="border-t border-[var(--hi-border)] pt-2 text-[10px] text-[var(--hi-text-muted)]">Story {storyId}</div>
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex items-center justify-between gap-2 text-[11px] text-[var(--hi-text-muted)]"><span>{label}</span>{children}</label>
);
