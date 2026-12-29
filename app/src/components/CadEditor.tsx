import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import { bytesToBase64, fileExt } from '../lib/backend';
import { plotDrawingPdf, plotLayoutPdf } from '../lib/drawing-pdf';
import {
  addLayout,
  addViewport,
  createLayout,
  fitViewportToBounds,
  formatScale,
  paperSize,
  parseLayouts,
  parseScale,
  removeLayout,
  removeViewport,
  renameLayout,
  serializeLayouts,
  updateLayout,
  updateViewport,
  type CadLayout,
  type PaperName,
  type PaperOrientation,
} from '../lib/cad-layout';
import { renderLayoutSvg } from '../lib/cad-layout-svg';
import { workspaceStore } from '../lib/platform';
import { parseDxf, renderDxfSvg } from '../lib/dxf';
import { HATCH_PATTERNS } from '../lib/cad-hatch';
import {
  addDimStyle, addEntity, addLayer, createDrawing, defineBlock, deleteEntity, deleteLayer, flattenDrawing,
  importDrawing, insertBlock, moveEntity, previewDrawing, renameLayer, setCurrentDimStyle, setDimStyle,
  setLayerColor, setLayerVisible, writeDxf,
  type DrawingDocument, type DrawingEntity,
} from '../lib/drawing';
import {
  DEFAULT_DIMENSION_STYLE, DIMENSION_UNIT_FORMATS, type DimensionAxis, type DimensionKind,
  type DimensionUnitFormat,
} from '../lib/cad-dimension';
import {
  arrayEntity,
  mirrorEntity,
  offsetEntity,
  rotateEntity,
  scaleEntity,
  trimLine,
} from '../lib/cad-modify';
import {
  arcFromThreePoints,
  circleFromThreePoints,
  circleFromTwoPoints,
  collectSnapCandidates,
  offsetLine,
  orthoConstrain,
  parsePointInput,
  polarConstrain,
  polygonPoints,
  snapPoint,
  type Point,
} from '../lib/cad-geometry';

export function CadEditor() {
  const { filesByWorkspace, notify, refreshWorkspaceFiles } = useApp();
  const files = useMemo(() => (filesByWorkspace['architecture-drawing'] ?? [])
    .filter((entry) => !entry.isDir && fileExt(entry.path) === 'dxf')
    .map((entry) => entry.path), [filesByWorkspace]);
  const [drawing, setDrawing] = useState<DrawingDocument>(() => createDrawing());
  const [path, setPath] = useState('draft.dxf');
  const [selected, setSelected] = useState('');
  const [shape, setShape] = useState<
    'line' | 'circle' | 'circle2' | 'circle3' | 'arc3' | 'polygon' | 'text' | 'polyline' | 'dimension' | 'hatch' | 'parallel'
  >('line');
  const [a, setA] = useState('0,0');
  const [b, setB] = useState('10,0');
  const [label, setLabel] = useState('Room');
  const [dx, setDx] = useState('1');
  const [dy, setDy] = useState('0');
  const [layer, setLayer] = useState('0');
  const [snapOn, setSnapOn] = useState(true);
  const [orthoOn, setOrthoOn] = useState(false);
  const [polarOn, setPolarOn] = useState(false);
  const [gridSnap, setGridSnap] = useState(true);
  const [gridSize, setGridSize] = useState('5');
  const [sides, setSides] = useState('6');
  const [newLayerName, setNewLayerName] = useState('');
  const [renamingLayer, setRenamingLayer] = useState<string | null>(null);
  const [renameTo, setRenameTo] = useState('');
  const [blockName, setBlockName] = useState('BLOCK1');
  const [blockPoint, setBlockPoint] = useState('0,0');
  const [blockPick, setBlockPick] = useState('');
  const [modBase, setModBase] = useState('0,0');
  const [modAngle, setModAngle] = useState('90');
  const [modFactor, setModFactor] = useState('2');
  const [modMirror, setModMirror] = useState('10,0');
  const [modOffset, setModOffset] = useState('2');
  const [arrayRows, setArrayRows] = useState('2');
  const [arrayCols, setArrayCols] = useState('2');
  const [arrayX, setArrayX] = useState('10');
  const [arrayY, setArrayY] = useState('10');
  const [cutterId, setCutterId] = useState('');
  const [trimPick, setTrimPick] = useState('0,0');
  const [hatchPattern, setHatchPattern] = useState<'SOLID' | 'ANSI31' | 'ANSI37' | 'GRID' | 'DOTS'>('SOLID');
  const [hatchScale, setHatchScale] = useState('1');
  const [hatchAngle, setHatchAngle] = useState('0');
  const [dimStyleName, setDimStyleName] = useState('STANDARD');
  const [dimKind, setDimKind] = useState<DimensionKind>('aligned');
  const [dimAxis, setDimAxis] = useState<DimensionAxis>('y');
  const [newDimStyleName, setNewDimStyleName] = useState('');
  const [layouts, setLayouts] = useState<CadLayout[]>(() => [createLayout('Layout 1')]);
  const [activeLayoutId, setActiveLayoutId] = useState('');
  const [newLayoutName, setNewLayoutName] = useState('');
  const [viewportScale, setViewportScale] = useState('1:50');
  const [viewportWidth, setViewportWidth] = useState('150');
  const [viewportHeight, setViewportHeight] = useState('100');
  const activeLayout = layouts.find((item) => item.id === activeLayoutId) ?? layouts[0];

  useEffect(() => {
    const names = Object.keys(drawing.blocks);
    if (names.length && !names.includes(blockPick)) setBlockPick(names[0]);
    if (!names.length && blockPick) setBlockPick('');
  }, [drawing.blocks, blockPick]);

  useEffect(() => {
    if (!drawing.layers.some((item) => item.name === layer)) setLayer(drawing.layers[0]?.name ?? '0');
  }, [drawing.layers, layer]);

  useEffect(() => {
    if (!layouts.some((item) => item.id === activeLayoutId)) setActiveLayoutId(layouts[0]?.id ?? '');
  }, [layouts, activeLayoutId]);

  useEffect(() => {
    const names = Object.keys(drawing.dimStyles ?? {});
    if (names.length && !names.includes(dimStyleName)) setDimStyleName(names[0]);
  }, [drawing.dimStyles, dimStyleName]);

  const load = async (nextPath: string) => {
    try {
      const text = await workspaceStore.readText('architecture-drawing', nextPath);
      setDrawing(importDrawing(parseDxf(text)));
      setPath(nextPath);
      setSelected('');
      notify('success', 'DXF opened for editing', nextPath);
    } catch (error) {
      notify('error', 'Could not open DXF', String(error));
    }
  };

  const save = async () => {
    try {
      await workspaceStore.writeText('architecture-drawing', path, writeDxf(drawing));
      await refreshWorkspaceFiles('architecture-drawing');
      notify('success', 'DXF saved', path);
    } catch (error) {
      notify('error', 'Could not save DXF', String(error));
    }
  };

  const plot = async () => {
    try {
      const bytes = await plotDrawingPdf(flattenDrawing(drawing));
      const pdfPath = path.replace(/\.dxf$/i, '') + '.pdf';
      await workspaceStore.writeBinary('architecture-drawing', pdfPath, bytesToBase64(bytes));
      await refreshWorkspaceFiles('architecture-drawing');
      notify('success', 'DXF plot saved', pdfPath);
    } catch (error) {
      notify('error', 'Could not plot DXF', String(error));
    }
  };

  const mutateLayout = (mutator: (layout: CadLayout) => CadLayout) => {
    setLayouts((current) => current.map((item) => (item.id === activeLayout.id ? mutator(item) : item)));
  };

  const drawingBounds = () => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const entity of flattenDrawing(drawing).entities) {
      for (const [x, y] of entity.points) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      if (entity.type === 'circle' && entity.radius) {
        const [cx, cy] = entity.points[0] ?? [0, 0];
        minX = Math.min(minX, cx - entity.radius);
        minY = Math.min(minY, cy - entity.radius);
        maxX = Math.max(maxX, cx + entity.radius);
        maxY = Math.max(maxY, cy + entity.radius);
      }
    }
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    return { minX, minY, maxX, maxY };
  };

  const createNewLayout = () => {
    const next = addLayout(layouts, newLayoutName);
    setLayouts(next);
    setActiveLayoutId(next[next.length - 1].id);
    setNewLayoutName('');
  };

  const dropLayout = (id: string) => {
    const next = removeLayout(layouts, id);
    setLayouts(next);
    if (id === activeLayout.id) setActiveLayoutId(next[0]?.id ?? '');
  };

  const placeViewport = () => {
    const scale = parseScale(viewportScale);
    if (!scale) {
      notify('error', 'Bad plot scale', 'Use 1:50 or a bare denominator');
      return;
    }
    const bounds = drawingBounds();
    const width = Number(viewportWidth) || 150;
    const height = Number(viewportHeight) || 100;
    let next = addViewport(activeLayout, {
      x: 20,
      y: 20,
      width,
      height,
      centerX: (bounds.minX + bounds.maxX) / 2,
      centerY: (bounds.minY + bounds.maxY) / 2,
      scale,
      locked: false,
      layers: null,
    });
    const viewport = next.viewports[next.viewports.length - 1];
    if (viewport) next = fitViewportToBounds(next, viewport.id, bounds);
    setLayouts((current) => current.map((item) => (item.id === activeLayout.id ? next : item)));
  };

  const plotActiveLayout = async () => {
    try {
      const bytes = await plotLayoutPdf(flattenDrawing(drawing), activeLayout);
      const safeName = activeLayout.name.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase() || 'layout';
      const pdfPath = `${path.replace(/\.dxf$/i, '')}-${safeName}.pdf`;
      await workspaceStore.writeBinary('architecture-drawing', pdfPath, bytesToBase64(bytes));
      await refreshWorkspaceFiles('architecture-drawing');
      notify('success', 'Layout plotted', pdfPath);
    } catch (error) {
      notify('error', 'Could not plot layout', String(error));
    }
  };

  const exportSvg = async () => {
    try {
      const hidden = drawing.layers.filter((item) => item.visible === false).map((item) => item.name);
      const svg = renderDxfSvg(previewDrawing(flattenDrawing(drawing)), hidden);
      const svgPath = path.replace(/\.dxf$/i, '') + '.svg';
      await workspaceStore.writeText('architecture-drawing', svgPath, svg);
      await refreshWorkspaceFiles('architecture-drawing');
      notify('success', 'SVG exported', svgPath);
    } catch (error) {
      notify('error', 'Could not export SVG', String(error));
    }
  };

  const layoutFilePath = () => path.replace(/\.dxf$/i, '') + '.layouts.json';
  const layoutSlug = () => activeLayout.name.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase() || 'layout';

  const saveLayouts = async () => {
    try {
      const target = layoutFilePath();
      await workspaceStore.writeText('architecture-drawing', target, serializeLayouts(layouts));
      await refreshWorkspaceFiles('architecture-drawing');
      notify('success', 'Layouts saved', target);
    } catch (error) {
      notify('error', 'Could not save layouts', String(error));
    }
  };

  const loadLayouts = async () => {
    try {
      const text = await workspaceStore.readText('architecture-drawing', layoutFilePath());
      const restored = parseLayouts(text);
      if (!restored.length) {
        notify('error', 'No layouts in file', layoutFilePath());
        return;
      }
      setLayouts(restored);
      setActiveLayoutId(restored[0].id);
      notify('success', 'Layouts loaded', `${restored.length} layouts`);
    } catch (error) {
      notify('error', 'Could not load layouts', String(error));
    }
  };

  const exportLayoutSvg = async () => {
    try {
      const svg = renderLayoutSvg(flattenDrawing(drawing), activeLayout);
      const svgPath = `${path.replace(/\.dxf$/i, '')}-${layoutSlug()}.svg`;
      await workspaceStore.writeText('architecture-drawing', svgPath, svg);
      await refreshWorkspaceFiles('architecture-drawing');
      notify('success', 'Layout SVG exported', svgPath);
    } catch (error) {
      notify('error', 'Could not export layout SVG', String(error));
    }
  };

  const snapCandidates = useMemo(() => collectSnapCandidates(drawing), [drawing]);

  const resolveTokens = (text: string): Point[] => {
    const out: Point[] = [];
    for (const token of text.trim().split(/\s+/).filter(Boolean)) {
      const base = out[out.length - 1] ?? { x: 0, y: 0 };
      let point = parsePointInput(token, base);
      if (!point) throw new Error(`Bad coordinate "${token}" — use x,y, @dx,dy, dist<angle or @dist<angle`);
      if (out.length) {
        if (orthoOn) point = orthoConstrain(base, point);
        else if (polarOn) point = polarConstrain(base, point, 15);
      }
      if (snapOn) {
        const snapped = snapPoint(point, snapCandidates, {
          tolerance: 1.5,
          kinds: gridSnap ? ['endpoint', 'midpoint', 'center', 'intersection', 'grid'] : ['endpoint', 'midpoint', 'center', 'intersection'],
          grid: Number(gridSize) || 5,
        });
        if (snapped) point = snapped.point;
      }
      out.push(point);
    }
    return out;
  };

  const toPairs = (points: Point[]): [number, number][] => points.map((point) => [point.x, point.y]);

  const add = () => {
    let entity: Omit<DrawingEntity, 'id'> | null = null;
    const points = resolveTokens(a);
    const pair = (index: number): Point => {
      if (!points[index]) throw new Error(`Use at least ${index + 1} coordinates formatted x,y`);
      return points[index];
    };
    const numericB = (): number => {
      const value = Number(b);
      if (!Number.isFinite(value)) throw new Error('Enter a number in the second field');
      return value;
    };
    try {
      if (shape === 'circle') {
        const radius = numericB();
        if (radius <= 0) throw new Error('Circle needs a positive radius');
        entity = { type: 'circle', layer, points: toPairs([pair(0)]), radius };
      } else if (shape === 'circle2') {
        const circle = circleFromTwoPoints(pair(0), pair(1));
        entity = { type: 'circle', layer, points: toPairs([circle.center]), radius: circle.radius };
      } else if (shape === 'circle3') {
        const circle = circleFromThreePoints(pair(0), pair(1), pair(2));
        if (!circle) throw new Error('Those three points are collinear');
        entity = { type: 'circle', layer, points: toPairs([circle.center]), radius: circle.radius };
      } else if (shape === 'arc3') {
        const arc = arcFromThreePoints(pair(0), pair(1), pair(2));
        if (!arc) throw new Error('Those three points are collinear');
        entity = { type: 'polyline', layer, points: arc };
      } else if (shape === 'polygon') {
        const count = Number(sides);
        if (!Number.isInteger(count) || count < 3) throw new Error('Polygon needs 3 or more sides');
        const radius = points[1]
          ? Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
          : numericB();
        entity = { type: 'polyline', layer, points: polygonPoints(pair(0), count, radius), closed: true };
      } else if (shape === 'parallel') {
        const [p1, p2] = offsetLine(pair(0), pair(1), numericB());
        entity = { type: 'line', layer, points: toPairs([p1, p2]) };
      } else if (shape === 'text') {
        if (!label.trim()) throw new Error('Text needs content');
        entity = { type: 'text', layer, points: toPairs([pair(0)]), text: label, height: 2.5 };
      } else if (shape === 'dimension') {
        const needed = dimKind === 'angular' ? 3 : 2;
        const picked: Point[] = [];
        for (let index = 0; index < needed; index += 1) picked.push(pair(index));
        entity = {
          type: 'dimension', layer, points: toPairs(picked), offset: numericB(), text: label,
          dimStyle: dimStyleName, dimKind, dimAxis: dimKind === 'ordinate' ? dimAxis : undefined,
        };
      } else if (shape === 'hatch') {
        if (points.length < 3) throw new Error('Hatch needs at least three coordinates');
        entity = {
          type: 'hatch', layer, points: toPairs(points), closed: true,
          pattern: hatchPattern, patternScale: Number(hatchScale) || 1, patternAngle: Number(hatchAngle) || 0,
        };
      } else if (shape === 'line') {
        entity = { type: 'line', layer, points: toPairs([pair(0), pair(1)]) };
      } else {
        if (points.length < 2) throw new Error('Use at least 2 coordinates formatted x,y');
        entity = { type: 'polyline', layer, points: toPairs(points), closed: true };
      }
      setDrawing((current) => addEntity(current, entity!));
      notify('success', `${shape} added`, layer);
    } catch (error) {
      notify('error', 'Could not add entity', String(error));
    }
  };

  const move = () => {
    const x = Number(dx), y = Number(dy);
    if (!selected || !Number.isFinite(x) || !Number.isFinite(y)) return;
    setDrawing((current) => moveEntity(current, selected, x, y));
  };

  const remove = () => {
    if (!selected) return;
    setDrawing((current) => deleteEntity(current, selected));
    setSelected('');
  };

  const modifySelected = (kind: 'rotate' | 'scale' | 'mirror' | 'offset') => {
    if (!selected) {
      notify('info', 'Select an entity first', 'Choose an entity in the Edit selected list');
      return;
    }
    try {
      const base = resolveTokens(modBase)[0] ?? { x: 0, y: 0 };
      setDrawing((current) => {
        const entity = current.entities.find((item) => item.id === selected);
        if (!entity) return current;
        let patch = null;
        if (kind === 'rotate') patch = rotateEntity(entity, base, Number(modAngle));
        else if (kind === 'scale') patch = scaleEntity(entity, base, Number(modFactor));
        else if (kind === 'mirror') {
          const target = resolveTokens(modMirror)[0] ?? { x: 10, y: 0 };
          patch = mirrorEntity(entity, base, target);
        } else patch = offsetEntity(entity, Number(modOffset));
        if (!patch) throw new Error('This entity cannot be offset');
        return {
          ...current,
          entities: current.entities.map((item) => (item.id === selected ? { ...item, ...patch } : item)),
        };
      });
    } catch (error) {
      notify('error', `Could not ${kind}`, String(error));
    }
  };

  const applyArray = () => {
    if (!selected) {
      notify('info', 'Select an entity first', 'Choose an entity in the Edit selected list');
      return;
    }
    setDrawing((current) => {
      const entity = current.entities.find((item) => item.id === selected);
      if (!entity) return current;
      const copies = arrayEntity(entity, {
        rows: Number(arrayRows) || 1,
        columns: Number(arrayCols) || 1,
        spacingX: Number(arrayX) || 0,
        spacingY: Number(arrayY) || 0,
      });
      return copies.reduce((next, copy) => addEntity(next, copy), current);
    });
  };

  const trimSelected = () => {
    if (!selected || !cutterId) {
      notify('info', 'Choose the entity and a cutting entity', '');
      return;
    }
    try {
      const pick = resolveTokens(trimPick)[0] ?? { x: 0, y: 0 };
      setDrawing((current) => {
        const target = current.entities.find((item) => item.id === selected);
        const cutter = current.entities.find((item) => item.id === cutterId);
        if (!target || !cutter || target.type !== 'line' || cutter.type !== 'line') {
          throw new Error('Trim needs two line entities');
        }
        const [start, end] = target.points;
        const [cutStart, cutEnd] = cutter.points;
        const trimmed = trimLine(
          { x: start[0], y: start[1] },
          { x: end[0], y: end[1] },
          { x: cutStart[0], y: cutStart[1] },
          { x: cutEnd[0], y: cutEnd[1] },
          pick,
        );
        if (!trimmed) throw new Error('The lines do not intersect');
        return {
          ...current,
          entities: current.entities.map((item) =>
            item.id === selected
              ? { ...item, points: [[trimmed[0].x, trimmed[0].y], [trimmed[1].x, trimmed[1].y]] }
              : item,
          ),
        };
      });
    } catch (error) {
      notify('error', 'Could not trim', String(error));
    }
  };

  const addNewLayer = () => {
    const name = newLayerName.trim();
    if (!name) return;
    setDrawing((current) => addLayer(current, name, 7));
    setLayer(name);
    setNewLayerName('');
  };

  const makeBlock = () => {
    if (!selected) {
      notify('info', 'Select an entity first', 'Choose an entity in the Edit selected list');
      return;
    }
    if (!blockName.trim()) return;
    setDrawing((current) => defineBlock(current, blockName, [selected]));
    setSelected('');
  };

  const placeBlock = () => {
    if (!blockPick) return;
    try {
      const [point] = resolveTokens(blockPoint);
      if (!point) throw new Error('Enter an insertion point');
      setDrawing((current) => insertBlock(current, blockPick, [point.x, point.y], layer));
      notify('success', 'Block inserted', blockPick);
    } catch (error) {
      notify('error', 'Could not insert block', String(error));
    }
  };

  const hiddenLayers = new Set(drawing.layers.filter((item) => item.visible === false).map((item) => item.name));
  const document = previewDrawing({
    ...drawing,
    entities: drawing.entities.filter((entity) => !hiddenLayers.has(entity.layer)),
  });

  return (
    <div className="cad-editor">
      <div className="cad-toolbar">
        <select value={path} onChange={(event) => void load(event.target.value)}>
          <option value="draft.dxf">New draft.dxf</option>
          {files.map((item) => <option key={item} value={item}>{item.split('/').pop()}</option>)}
        </select>
        <button onClick={() => { setDrawing(createDrawing()); setSelected(''); }}>New drawing</button>
        <input value={path} onChange={(event) => setPath(event.target.value)} placeholder="Save as .dxf" />
        <button onClick={() => void save()}>Save DXF R2007</button>
        <button onClick={() => void plot()}>Plot PDF</button>
        <button onClick={() => void exportSvg()}>Export SVG</button>
      </div>

      <div className="cad-layoutbar">
        <div className="cad-tabs" role="tablist" aria-label="Layouts">
          {layouts.map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={item.id === activeLayout?.id}
              className={item.id === activeLayout?.id ? 'cad-tab active' : 'cad-tab'}
              onClick={() => setActiveLayoutId(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <input
          value={newLayoutName}
          onChange={(event) => setNewLayoutName(event.target.value)}
          placeholder="New layout name"
          aria-label="New layout name"
        />
        <button onClick={createNewLayout}>New layout</button>
        <select
          value={activeLayout?.paper ?? 'A4'}
          aria-label="Paper size"
          onChange={(event) =>
            mutateLayout((layout) => ({ ...layout, paper: event.target.value as PaperName }))
          }
        >
          {['A4', 'A3', 'A2', 'Letter'].map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select
          value={activeLayout?.orientation ?? 'landscape'}
          aria-label="Orientation"
          onChange={(event) =>
            mutateLayout((layout) => ({ ...layout, orientation: event.target.value as PaperOrientation }))
          }
        >
          <option value="landscape">Landscape</option>
          <option value="portrait">Portrait</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={activeLayout?.plotGreyscale ?? false}
            onChange={(event) => mutateLayout((layout) => ({ ...layout, plotGreyscale: event.target.checked }))}
          /> Greyscale
        </label>
        <span className="muted small-text">
          {activeLayout ? `${paperSize(activeLayout).width} x ${paperSize(activeLayout).height} mm` : ''}
        </span>
        {activeLayout && (
          <input
            value={activeLayout.name}
            aria-label="Layout name"
            onChange={(event) => setLayouts((current) => renameLayout(current, activeLayout.id, event.target.value))}
          />
        )}
        <button disabled={layouts.length <= 1} onClick={() => dropLayout(activeLayout.id)}>Delete layout</button>
        <button onClick={() => void plotActiveLayout()}>Plot layout PDF</button>
        <button onClick={() => void exportLayoutSvg()}>Layout SVG</button>
        <button onClick={() => void saveLayouts()}>Save layouts</button>
        <button onClick={() => void loadLayouts()}>Load layouts</button>
      </div>

      <div className="cad-viewportbar">
        <span className="eyebrow">Viewports</span>
        {activeLayout?.viewports.map((viewport, index) => (
          <div key={viewport.id} className="cad-inline">
            <span className="muted small-text">#{index + 1} {formatScale(viewport.scale)}</span>
            <input
              value={String(viewport.scale)}
              aria-label={`Viewport ${index + 1} scale`}
              onChange={(event) => {
                const scale = parseScale(event.target.value);
                if (scale) mutateLayout((layout) => updateViewport(layout, viewport.id, { scale }));
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={viewport.locked}
                onChange={(event) => mutateLayout((layout) => updateViewport(layout, viewport.id, { locked: event.target.checked }))}
              /> Lock
            </label>
            <input
              value={viewport.layers === null ? '' : viewport.layers.join(', ')}
              placeholder="All layers"
              aria-label={`Viewport ${index + 1} visible layers`}
              onChange={(event) => {
                const names = event.target.value.split(',').map((name) => name.trim()).filter(Boolean);
                mutateLayout((layout) => updateViewport(layout, viewport.id, { layers: names.length ? names : null }));
              }}
            />
            <button onClick={() => mutateLayout((layout) => fitViewportToBounds(layout, viewport.id, drawingBounds()))}>
              Fit
            </button>
            <button onClick={() => mutateLayout((layout) => removeViewport(layout, viewport.id))}>Remove</button>
          </div>
        ))}
        <div className="cad-inline">
          <input
            value={viewportScale}
            onChange={(event) => setViewportScale(event.target.value)}
            placeholder="1:50"
            aria-label="New viewport scale"
          />
          <input
            value={viewportWidth}
            onChange={(event) => setViewportWidth(event.target.value)}
            placeholder="Width mm"
            aria-label="Viewport width"
          />
          <input
            value={viewportHeight}
            onChange={(event) => setViewportHeight(event.target.value)}
            placeholder="Height mm"
            aria-label="Viewport height"
          />
          <button onClick={placeViewport}>Add viewport</button>
        </div>
        <div className="cad-inline">
          <span className="eyebrow">Plot window</span>
          <button onClick={() => mutateLayout((layout) => ({ ...layout, plotWindow: drawingBounds() }))}>
            Drawing extents
          </button>
          <button
            disabled={!activeLayout?.plotWindow}
            onClick={() => mutateLayout((layout) => ({ ...layout, plotWindow: null }))}
          >
            Clear window
          </button>
          {activeLayout?.plotWindow && (
            <span className="muted small-text">
              {Math.round(activeLayout.plotWindow.minX)}..{Math.round(activeLayout.plotWindow.maxX)},{' '}
              {Math.round(activeLayout.plotWindow.minY)}..{Math.round(activeLayout.plotWindow.maxY)}
            </span>
          )}
        </div>
      </div>

      <div className="cad-statusbar">
        <label>
          <input type="checkbox" checked={snapOn} onChange={(event) => setSnapOn(event.target.checked)} /> Object snap
        </label>
        <label>
          <input type="checkbox" checked={orthoOn} onChange={(event) => setOrthoOn(event.target.checked)} /> Ortho
        </label>
        <label>
          <input type="checkbox" checked={polarOn} onChange={(event) => setPolarOn(event.target.checked)} /> Polar 15°
        </label>
        <label>
          <input type="checkbox" checked={gridSnap} onChange={(event) => setGridSnap(event.target.checked)} /> Grid snap
        </label>
        <label>
          Grid
          <input
            className="cad-grid-input"
            value={gridSize}
            onChange={(event) => setGridSize(event.target.value)}
            aria-label="Grid size"
          />
          mm
        </label>
        <span className="muted small-text">
          Snaps to endpoints, midpoints, centres, intersections; {snapCandidates.length} snap points loaded
        </span>
      </div>

      <div className="cad-body">
        <aside className="cad-panel">
          <div className="eyebrow">Draw</div>
          <select value={shape} onChange={(event) => setShape(event.target.value as typeof shape)}>
            <option value="line">Line</option>
            <option value="polyline">Polyline</option>
            <option value="circle">Circle (centre + radius)</option>
            <option value="circle2">Circle (2-point diameter)</option>
            <option value="circle3">Circle (3-point)</option>
            <option value="arc3">Arc (3-point)</option>
            <option value="polygon">Polygon</option>
            <option value="parallel">Parallel line (offset)</option>
            <option value="text">Text</option>
            <option value="dimension">Dimension</option>
            <option value="hatch">Hatch</option>
          </select>
          <select value={layer} onChange={(event) => setLayer(event.target.value)}>
            {drawing.layers.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
          <input
            value={a}
            onChange={(event) => setA(event.target.value)}
            placeholder={shape === 'circle' ? 'cx,cy' : shape === 'text' ? 'x,y' : 'x,y @dx,dy dist<angle …'}
          />
          {shape === 'circle' ? (
            <input value={b} onChange={(event) => setB(event.target.value)} placeholder="radius" />
          ) : shape === 'text' || shape === 'dimension' ? (
            <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder={shape === 'text' ? 'Text' : 'Dimension override (optional)'} />
          ) : null}
          {shape === 'dimension' && (
            <>
              <select
                value={dimKind}
                aria-label="Dimension kind"
                onChange={(event) => setDimKind(event.target.value as DimensionKind)}
              >
                <option value="aligned">Aligned</option>
                <option value="linear">Linear</option>
                <option value="radius">Radius</option>
                <option value="diameter">Diameter</option>
                <option value="angular">Angular (3 points)</option>
                <option value="ordinate">Ordinate</option>
              </select>
              <input value={b} onChange={(event) => setB(event.target.value)} placeholder={dimKind === 'angular' ? 'Arc radius' : 'Offset'} />
              {dimKind === 'ordinate' && (
                <select
                  value={dimAxis}
                  aria-label="Ordinate axis"
                  onChange={(event) => setDimAxis(event.target.value as DimensionAxis)}
                >
                  <option value="y">Y ordinate</option>
                  <option value="x">X ordinate</option>
                </select>
              )}
              <span className="muted small-text">
                {dimKind === 'radius' || dimKind === 'diameter'
                  ? 'Coordinates: centre, point on curve'
                  : dimKind === 'angular'
                    ? 'Coordinates: vertex, first ray, second ray'
                    : dimKind === 'ordinate'
                      ? 'Coordinates: datum, feature'
                      : 'Coordinates: first point, second point'}
              </span>
            </>
          )}
          {shape === 'polygon' && (
            <>
              <input value={sides} onChange={(event) => setSides(event.target.value)} placeholder="Sides" aria-label="Polygon sides" />
              <input value={b} onChange={(event) => setB(event.target.value)} placeholder="Radius (or add a 2nd point)" />
            </>
          )}
          {shape === 'parallel' && (
            <input value={b} onChange={(event) => setB(event.target.value)} placeholder="Offset distance (left)" />
          )}
          {shape === 'hatch' && (
            <>
              <select
                value={hatchPattern}
                onChange={(event) => setHatchPattern(event.target.value as typeof hatchPattern)}
                aria-label="Hatch pattern"
              >
                {HATCH_PATTERNS.map((pattern) => (
                  <option key={pattern} value={pattern}>{pattern}</option>
                ))}
              </select>
              <input
                value={hatchScale}
                onChange={(event) => setHatchScale(event.target.value)}
                placeholder="Scale"
                aria-label="Hatch scale"
              />
              <input
                value={hatchAngle}
                onChange={(event) => setHatchAngle(event.target.value)}
                placeholder="Angle"
                aria-label="Hatch angle"
              />
            </>
          )}
          {shape === 'dimension' && (() => {
            const styles = drawing.dimStyles ?? { STANDARD: DEFAULT_DIMENSION_STYLE };
            const style = styles[dimStyleName] ?? DEFAULT_DIMENSION_STYLE;
            return (
              <>
                <select
                  value={dimStyleName}
                  aria-label="Dimension style"
                  onChange={(event) => {
                    setDimStyleName(event.target.value);
                    setDrawing((current) => setCurrentDimStyle(current, event.target.value));
                  }}
                >
                  {Object.keys(styles).map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
                <input
                  value={style.precision}
                  aria-label="Dimension precision"
                  onChange={(event) =>
                    setDrawing((current) => setDimStyle(current, dimStyleName, { precision: Number(event.target.value) }))
                  }
                />
                <select
                  value={style.unitFormat}
                  aria-label="Dimension unit format"
                  onChange={(event) =>
                    setDrawing((current) =>
                      setDimStyle(current, dimStyleName, { unitFormat: event.target.value as DimensionUnitFormat }),
                    )
                  }
                >
                  {DIMENSION_UNIT_FORMATS.map((format) => (
                    <option key={format} value={format}>{format}</option>
                  ))}
                </select>
                <label>
                  <input
                    type="checkbox"
                    checked={style.tolerance === 'symmetrical'}
                    onChange={(event) =>
                      setDrawing((current) =>
                        setDimStyle(current, dimStyleName, {
                          tolerance: event.target.checked ? 'symmetrical' : 'none',
                        }),
                      )
                    }
                  /> Tolerance
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={style.alternateUnits}
                    onChange={(event) =>
                      setDrawing((current) =>
                        setDimStyle(current, dimStyleName, { alternateUnits: event.target.checked }),
                      )
                    }
                  /> Alternate units
                </label>
                <input
                  value={newDimStyleName}
                  onChange={(event) => setNewDimStyleName(event.target.value)}
                  placeholder="New style name"
                  aria-label="New dimension style name"
                />
                <button
                  onClick={() => {
                    setDrawing((current) => addDimStyle(current, newDimStyleName));
                    setDimStyleName(newDimStyleName.trim().toUpperCase() || dimStyleName);
                    setNewDimStyleName('');
                  }}
                >
                  Add style
                </button>
              </>
            );
          })()}
          <button onClick={add}>Add {shape}</button>
          <div className="cad-hint muted small-text">
            Entry: <code>x,y</code> absolute, <code>@dx,dy</code> relative, <code>dist&lt;angle</code> polar,
            separate points with spaces. 1 unit = 1 mm.
          </div>

          <div className="eyebrow cad-gap">Edit selected</div>
          <div className="cad-inline">
            <input value={dx} onChange={(event) => setDx(event.target.value)} aria-label="Move X" />
            <input value={dy} onChange={(event) => setDy(event.target.value)} aria-label="Move Y" />
            <button disabled={!selected} onClick={move}>Move</button>
            <button disabled={!selected} onClick={remove}>Delete</button>
          </div>
          <select value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="">Choose entity</option>
            {drawing.entities.map((entity, index) => (
              <option key={entity.id} value={entity.id}>{entity.type} {index + 1} ({entity.layer})</option>
            ))}
          </select>

          <div className="eyebrow cad-gap">Modify selected</div>
          <div className="cad-inline">
            <input value={modBase} onChange={(event) => setModBase(event.target.value)} placeholder="Base x,y" aria-label="Modify base point" />
            <input value={modAngle} onChange={(event) => setModAngle(event.target.value)} aria-label="Rotation angle" />
            <button disabled={!selected} onClick={() => modifySelected('rotate')}>Rotate</button>
            <input value={modFactor} onChange={(event) => setModFactor(event.target.value)} aria-label="Scale factor" />
            <button disabled={!selected} onClick={() => modifySelected('scale')}>Scale</button>
          </div>
          <div className="cad-inline">
            <input value={modMirror} onChange={(event) => setModMirror(event.target.value)} placeholder="Axis 2nd point x,y" aria-label="Mirror axis second point" />
            <button disabled={!selected} onClick={() => modifySelected('mirror')}>Mirror</button>
            <input value={modOffset} onChange={(event) => setModOffset(event.target.value)} aria-label="Offset distance" />
            <button disabled={!selected} onClick={() => modifySelected('offset')}>Offset</button>
          </div>
          <div className="cad-inline">
            <span className="muted small-text">Array</span>
            <input value={arrayRows} onChange={(event) => setArrayRows(event.target.value)} aria-label="Array rows" />
            <input value={arrayCols} onChange={(event) => setArrayCols(event.target.value)} aria-label="Array columns" />
            <input value={arrayX} onChange={(event) => setArrayX(event.target.value)} aria-label="Column spacing" />
            <input value={arrayY} onChange={(event) => setArrayY(event.target.value)} aria-label="Row spacing" />
            <button disabled={!selected} onClick={applyArray}>Array</button>
          </div>
          <div className="cad-inline">
            <span className="muted small-text">Trim</span>
            <select value={cutterId} onChange={(event) => setCutterId(event.target.value)} aria-label="Cutting entity">
              <option value="">Cutting line</option>
              {drawing.entities
                .filter((entity) => entity.type === 'line' && entity.id !== selected)
                .map((entity, index) => (
                  <option key={entity.id} value={entity.id}>line {index + 1}</option>
                ))}
            </select>
            <input value={trimPick} onChange={(event) => setTrimPick(event.target.value)} placeholder="Remove side x,y" aria-label="Trim pick point" />
            <button disabled={!selected || !cutterId} onClick={trimSelected}>Trim</button>
          </div>
        </aside>

        <div className="cad-canvas" dangerouslySetInnerHTML={{ __html: renderDxfSvg(document) }} />

        <aside className="cad-panel cad-stats">
          <div className="eyebrow">Drawing</div>
          <p className="muted small-text">{drawing.entities.length} editable entities</p>
          <div className="eyebrow cad-gap">Layers</div>
          <div className="cad-inline">
            <input value={newLayerName} onChange={(event) => setNewLayerName(event.target.value)} placeholder="New layer name" />
            <button onClick={addNewLayer}>Add layer</button>
          </div>
          {drawing.layers.map((item) => (
            <div key={item.name} className="dxf-layer-row">
              <input
                type="checkbox"
                checked={item.visible !== false}
                onChange={(event) =>
                  setDrawing((current) => setLayerVisible(current, item.name, event.target.checked))
                }
                aria-label={`${item.name} visible`}
                title="Show layer"
              />
              <select
                value={item.color}
                onChange={(event) =>
                  setDrawing((current) => setLayerColor(current, item.name, Number(event.target.value)))
                }
                aria-label={`${item.name} colour`}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((index) => (
                  <option key={index} value={index}>{index}</option>
                ))}
              </select>
              {renamingLayer === item.name ? (
                <>
                  <input value={renameTo} onChange={(event) => setRenameTo(event.target.value)} aria-label="New layer name" />
                  <button
                    onClick={() => {
                      setDrawing((current) => renameLayer(current, item.name, renameTo));
                      setLayer(renameTo);
                      setRenamingLayer(null);
                    }}
                  >
                    Save
                  </button>
                  <button onClick={() => setRenamingLayer(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <span className={item.name === layer ? 'cad-layer-current' : undefined}>{item.name}</span>
                  <button
                    className="btn ghost small"
                    disabled={item.name === '0'}
                    onClick={() => {
                      setRenamingLayer(item.name);
                      setRenameTo(item.name);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    className="btn ghost small"
                    disabled={item.name === '0'}
                    onClick={() => {
                      setDrawing((current) => deleteLayer(current, item.name));
                      if (layer === item.name) setLayer('0');
                    }}
                    title="Delete layer; its entities move to layer 0"
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          ))}

          <div className="eyebrow cad-gap">Blocks</div>
          <div className="cad-inline">
            <input value={blockName} onChange={(event) => setBlockName(event.target.value)} placeholder="Block name" />
            <button onClick={makeBlock}>Create from selected</button>
          </div>
          {Object.keys(drawing.blocks).length ? (
            <div className="cad-inline">
              <select value={blockPick} onChange={(event) => setBlockPick(event.target.value)} aria-label="Block to insert">
                {Object.keys(drawing.blocks).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
              <input value={blockPoint} onChange={(event) => setBlockPoint(event.target.value)} placeholder="Insert x,y" aria-label="Block insertion point" />
              <button onClick={placeBlock}>Insert</button>
            </div>
          ) : (
            <p className="muted small-text">No blocks yet. Select an entity and create a block definition from it.</p>
          )}
          <p className="muted small-text">Export uses ASCII DXF AC1021 (R2007) with unit code 4 (mm). Lines, polylines, circles, text, aligned dimensions and solid hatch boundaries round-trip; arcs and ellipses import as polylines.</p>
        </aside>
      </div>
    </div>
  );
}
