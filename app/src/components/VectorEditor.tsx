import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import {
  DEFAULT_VECTOR_STYLE,
  booleanRectangles,
  deleteNode,
  documentToSvg,
  emptyVectorDocument,
  insertNode,
  makeNode,
  makeNodeCusp,
  makeNodeSymmetric,
  objectsToSvg,
  pathD,
  reversePath,
  svgToDocument,
  vectorBounds,
  vectorId,
  type BooleanOperation,
  type VectorDocument,
  type VectorNode,
  type VectorObject,
  type VectorPath,
  type VectorRect,
} from '../lib/vector';

type Tool = 'select' | 'node' | 'rectangle' | 'ellipse' | 'pen';

const STYLE_DEFAULTS = { ...DEFAULT_VECTOR_STYLE };

function distance(first: { x: number; y: number }, second: { x: number; y: number }): number {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

function newRectangle(x: number, y: number, width: number, height: number): VectorRect {
  return {
    id: vectorId('rect'),
    kind: 'rect',
    x: Math.min(x, x + width),
    y: Math.min(y, y + height),
    width: Math.abs(width),
    height: Math.abs(height),
    radius: 0,
    ...STYLE_DEFAULTS,
  };
}

function newPath(): VectorPath {
  return {
    id: vectorId('path'),
    kind: 'path',
    nodes: [],
    closed: false,
    ...STYLE_DEFAULTS,
  };
}

export function VectorEditor({ palette = [] }: { palette?: string[] } = {}) {
  const { filesByWorkspace, refreshWorkspaceFiles, notify } = useApp();
  const [document, setDocument] = useState<VectorDocument>(() => emptyVectorDocument());
  const [tool, setTool] = useState<Tool>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [nodeIndex, setNodeIndex] = useState<number | null>(null);
  const [penPath, setPenPath] = useState<VectorPath | null>(null);
  const [draftShape, setDraftShape] = useState<VectorObject | null>(null);
  const [text, setText] = useState('DESIGN');
  const [gradientFrom, setGradientFrom] = useState('#4f8cff');
  const [gradientTo, setGradientTo] = useState('#1b2540');
  const [gradientAngle, setGradientAngle] = useState(90);
  const [busy, setBusy] = useState(false);
  const [saveName, setSaveName] = useState('vector-design');
  const [importPath, setImportPath] = useState('');
  const svgRef = useRef<SVGSVGElement>(null);
  const shapeStart = useRef<{ x: number; y: number } | null>(null);
  const penDrag = useRef<number | null>(null);
  const nodeDrag = useRef<{ objectId: string; index: number } | null>(null);

  const svgFiles = useMemo(
    () => (filesByWorkspace.design || []).filter((file) => !file.isDir && file.path.toLowerCase().endsWith('.svg')),
    [filesByWorkspace.design],
  );
  const selectedObjects = document.objects.filter((object) => selectedIds.includes(object.id));
  const selectedPath =
    selectedObjects.length === 1 && selectedObjects[0].kind === 'path'
      ? (selectedObjects[0] as VectorPath)
      : null;
  const selectedRects = selectedObjects.filter((object): object is VectorRect => object.kind === 'rect');

  const updateObject = (id: string, change: (object: VectorObject) => VectorObject) => {
    setDocument((current) => ({
      ...current,
      objects: current.objects.map((object) => (object.id === id ? change(object) : object)),
    }));
  };

  const updateSelectedStyle = (patch: Partial<Pick<VectorObject, 'fill' | 'stroke' | 'strokeWidth' | 'opacity' | 'gradient'>>) => {
    setDocument((current) => ({
      ...current,
      objects: current.objects.map((object) =>
        selectedIds.includes(object.id) ? { ...object, ...patch } : object,
      ),
    }));
  };

  const pointFromEvent = (event: ReactPointerEvent<SVGSVGElement>): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const mapped = point.matrixTransform(matrix.inverse());
    return { x: Math.round(mapped.x), y: Math.round(mapped.y) };
  };

  const commitPenPath = (path = penPath) => {
    if (!path || path.nodes.length === 0) {
      setPenPath(null);
      return;
    }
    setDocument((current) => ({ ...current, objects: [...current.objects, { ...path, nodes: path.nodes.map((node) => ({ ...node })) }] }));
    setSelectedIds([path.id]);
    setNodeIndex(null);
    setPenPath(null);
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const point = pointFromEvent(event);
    if (tool === 'node') {
      return;
    }
    if (tool === 'pen') {
      if (!penPath) {
        const node = makeNode(point.x, point.y);
        penDrag.current = 0;
        setPenPath({ ...newPath(), nodes: [node] });
        return;
      }
      if (penPath.nodes.length >= 2 && distance(point, penPath.nodes[0]) < 9) {
        setPenPath({ ...penPath, closed: true });
        commitPenPath({ ...penPath, closed: true });
        return;
      }
      const node = makeNode(point.x, point.y);
      setPenPath({ ...penPath, nodes: [...penPath.nodes, node] });
      penDrag.current = penPath.nodes.length;
      return;
    }
    if (tool === 'rectangle' || tool === 'ellipse') {
      shapeStart.current = point;
      setDraftShape(
        tool === 'rectangle'
          ? newRectangle(point.x, point.y, 0, 0)
          : {
              id: vectorId('ellipse'),
              kind: 'ellipse',
              x: point.x,
              y: point.y,
              width: 0,
              height: 0,
              ...STYLE_DEFAULTS,
            },
      );
      return;
    }
    const hit = [...document.objects]
      .reverse()
      .find((object) => {
        const bounds = vectorBounds(object);
        return point.x >= bounds.x && point.y >= bounds.y && point.x <= bounds.x + bounds.width && point.y <= bounds.y + bounds.height;
      });
    setNodeIndex(null);
    setSelectedIds(hit ? [hit.id] : []);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = pointFromEvent(event);
    if (nodeDrag.current) {
      const { objectId, index } = nodeDrag.current;
      updateObject(objectId, (object) => {
        if (object.kind !== 'path') return object;
        return {
          ...object,
          nodes: object.nodes.map((node, position) => {
            if (position !== index) return node;
            const dx = point.x - node.x;
            const dy = point.y - node.y;
            return {
              ...node,
              x: point.x,
              y: point.y,
              inX: node.inX + dx,
              inY: node.inY + dy,
              outX: node.outX + dx,
              outY: node.outY + dy,
            };
          }),
        };
      });
      return;
    }
    if (penDrag.current !== null && penPath) {
      setPenPath((current) => {
        if (!current) return current;
        const nodes = current.nodes.map((node, index) => {
          if (index !== penDrag.current) return node;
          return {
            ...node,
            outX: point.x,
            outY: point.y,
            inX: node.x * 2 - point.x,
            inY: node.y * 2 - point.y,
          };
        });
        return { ...current, nodes };
      });
      return;
    }
    if (
      shapeStart.current &&
      draftShape &&
      (draftShape.kind === 'rect' || draftShape.kind === 'ellipse')
    ) {
      const start = shapeStart.current;
      const width = point.x - start.x;
      const height = point.y - start.y;
      setDraftShape({
        ...draftShape,
        x: Math.min(start.x, start.x + width),
        y: Math.min(start.y, start.y + height),
        width: Math.abs(width),
        height: Math.abs(height),
      });
    }
  };

  const onPointerUp = () => {
    if (nodeDrag.current) {
      nodeDrag.current = null;
      return;
    }
    if (penDrag.current !== null) {
      penDrag.current = null;
      return;
    }
    if (draftShape && (draftShape.kind === 'rect' || draftShape.kind === 'ellipse')) {
      if (draftShape.width >= 2 && draftShape.height >= 2) {
        setDocument((current) => ({ ...current, objects: [...current.objects, draftShape] }));
        setSelectedIds([draftShape.id]);
      }
      setDraftShape(null);
      shapeStart.current = null;
    }
  };

  const addText = () => {
    if (!text.trim()) return;
    const object: VectorObject = {
      id: vectorId('text'),
      kind: 'text',
      x: 80,
      y: 140,
      text,
      fontSize: 36,
      fontFamily: 'sans-serif',
      fontWeight: 400,
      letterSpacing: 0,
      ...STYLE_DEFAULTS,
    };
    setDocument((current) => ({ ...current, objects: [...current.objects, object] }));
    setSelectedIds([object.id]);
  };

  const deleteSelected = () => {
    setDocument((current) => ({
      ...current,
      objects: current.objects.filter((object) => !selectedIds.includes(object.id)),
    }));
    setSelectedIds([]);
    setNodeIndex(null);
  };

  const runBoolean = (operation: BooleanOperation) => {
    if (selectedRects.length !== 2) {
      notify('error', 'Select exactly two rectangles for a boolean operation');
      return;
    }
    const [first, second] = selectedRects;
    const result = booleanRectangles(first, second, operation);
    if (!result) {
      notify('error', 'The boolean result is empty');
      return;
    }
    setDocument((current) => ({
      ...current,
      objects: [...current.objects.filter((object) => object.id !== first.id && object.id !== second.id), result],
    }));
    setSelectedIds([result.id]);
    setNodeIndex(null);
  };

  const nodeAction = (action: 'midpoint' | 'delete' | 'cusp' | 'symmetric' | 'reverse' | 'toggle') => {
    if (!selectedPath || nodeIndex === null) {
      notify('error', 'Select a path node first');
      return;
    }
    updateObject(selectedPath.id, (object) => {
      if (object.kind !== 'path') return object;
      if (action === 'delete') return deleteNode(object, nodeIndex);
      if (action === 'cusp') return makeNodeCusp(object, nodeIndex);
      if (action === 'symmetric') return makeNodeSymmetric(object, nodeIndex);
      if (action === 'reverse') return reversePath(object);
      if (action === 'toggle') return { ...object, closed: !object.closed };
      return insertNode(object, nodeIndex, 0.5);
    });
  };

  const exportSvg = async () => {
    setBusy(true);
    try {
      const safe = saveName.trim().replace(/[^a-zA-Z0-9-_]+/g, '-') || 'vector-design';
      const target = `vector/${safe}.svg`;
      await workspaceStore.writeText('design', target, documentToSvg(document));
      await refreshWorkspaceFiles('design');
      notify('success', 'Vector SVG saved', target);
    } catch (error) {
      notify('error', 'Could not save vector SVG', String(error));
    } finally {
      setBusy(false);
    }
  };

  const importSvg = async () => {
    if (!importPath) return;
    setBusy(true);
    try {
      const source = await workspaceStore.readText('design', importPath);
      const imported = svgToDocument(source);
      setDocument(imported);
      setSelectedIds([]);
      setNodeIndex(null);
      setPenPath(null);
      notify('success', 'SVG imported', `${imported.objects.length} editable objects`);
    } catch (error) {
      notify('error', 'Could not import SVG', String(error));
    } finally {
      setBusy(false);
    }
  };

  const previewDocument = {
    ...document,
    objects: [...document.objects, ...(draftShape ? [draftShape] : []), ...(penPath ? [penPath] : [])],
  };
  const previewMarkup = objectsToSvg(previewDocument);

  return (
    <div className="vector-editor">
      <div className="vector-toolbar">
        {(['select', 'node', 'rectangle', 'ellipse', 'pen'] as Tool[]).map((entry) => (
          <button
            key={entry}
            className={tool === entry ? 'active' : ''}
            onClick={() => {
              setTool(entry);
              setPenPath(null);
              setDraftShape(null);
              setNodeIndex(null);
            }}
          >
            {entry === 'select' ? 'Select' : entry === 'node' ? 'Nodes' : entry === 'rectangle' ? 'Rectangle' : entry === 'ellipse' ? 'Ellipse' : 'Pen'}
          </button>
        ))}
        {penPath && (
          <button onClick={() => commitPenPath({ ...penPath, closed: true })}>Close path</button>
        )}
        {penPath && <button onClick={() => commitPenPath()}>Finish path</button>}
        <button onClick={deleteSelected} disabled={selectedIds.length === 0}>Delete selected</button>
      </div>

      <div className="vector-workspace">
        <div className="vector-canvas-wrap">
          <svg
            ref={svgRef}
            className={`vector-canvas tool-${tool}`}
            viewBox={`0 0 ${document.width} ${document.height}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            role="img"
            aria-label="Vector design canvas"
          >
            <rect width={document.width} height={document.height} fill="#f7f9fc" />
            <g dangerouslySetInnerHTML={{ __html: previewMarkup }} />
            {selectedObjects[0] && (
              <rect
                {...vectorBounds(selectedObjects[0])}
                fill="none"
                stroke="#ff6b6b"
                strokeWidth={1}
                strokeDasharray="5 4"
                pointerEvents="none"
              />
            )}
            {selectedPath &&
              selectedPath.nodes.map((node, index) => (
                <circle
                  key={`${selectedPath.id}-node-${index}`}
                  cx={node.x}
                  cy={node.y}
                  r={5}
                  className={nodeIndex === index ? 'vector-node selected' : 'vector-node'}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    setTool('node');
                    setNodeIndex(index);
                    nodeDrag.current = { objectId: selectedPath.id, index };
                  }}
                />
              ))}
            {selectedPath &&
              selectedPath.nodes.map((node, index) =>
                node.inX === node.x && node.inY === node.y && node.outX === node.x && node.outY === node.y ? null : (
                  <g key={`${selectedPath.id}-handles-${index}`} pointerEvents="none">
                    <line x1={node.inX} y1={node.inY} x2={node.x} y2={node.y} stroke="#7b61ff" strokeWidth={1} />
                    <line x1={node.outX} y1={node.outY} x2={node.x} y2={node.y} stroke="#7b61ff" strokeWidth={1} />
                  </g>
                ),
              )}
          </svg>
          <div className="muted small-text">
            {tool === 'pen'
              ? 'Click to add anchors; drag while clicking for a Bezier handle. Click the first anchor to close, or Finish path.'
              : tool === 'node'
                ? 'Select a path, then drag its anchors. Use the node actions below.'
                : 'Drag on the canvas with Rectangle or Ellipse. Select objects to edit their style.'}
          </div>
        </div>

        <aside className="vector-sidebar">
          <div className="eyebrow">Objects</div>
          <div className="vector-object-list">
            {document.objects.length === 0 && <p className="muted small-text">No objects yet.</p>}
            {document.objects.map((object) => (
              <label key={object.id}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(object.id)}
                  onChange={(event) =>
                    setSelectedIds((current) =>
                      event.target.checked
                        ? [...current, object.id]
                        : current.filter((id) => id !== object.id),
                    )
                  }
                />
                <span>
                  {object.kind}
                  {object.kind === 'text' ? `: ${object.text}` : ''}
                </span>
              </label>
            ))}
          </div>

          <div className="eyebrow">Style</div>
          <label>
            Fill
            <input
              type="color"
              value={selectedObjects[0]?.fill === 'none' ? '#ffffff' : selectedObjects[0]?.fill || '#4f8cff'}
              onChange={(event) => updateSelectedStyle({ fill: event.target.value })}
            />
          </label>
          <label>
            Stroke
            <input
              type="color"
              value={selectedObjects[0]?.stroke === 'none' ? '#000000' : selectedObjects[0]?.stroke || '#1b2540'}
              onChange={(event) => updateSelectedStyle({ stroke: event.target.value })}
            />
          </label>
          {palette.length > 0 && (
            <div className="palette-block">
              <div className="eyebrow">Palette swatches</div>
              <div className="swatches">
                {palette.map((swatch) => (
                  <button
                    key={`fill-${swatch}`}
                    className="swatch"
                    style={{ background: swatch }}
                    title={`Fill ${swatch}`}
                    aria-label={`Fill with ${swatch}`}
                    onClick={() => updateSelectedStyle({ fill: swatch })}
                  />
                ))}
              </div>
              <div className="raster-row">
                {palette.map((swatch) => (
                  <button
                    key={`stroke-${swatch}`}
                    className="btn ghost small"
                    title={`Stroke ${swatch}`}
                    onClick={() => updateSelectedStyle({ stroke: swatch })}
                  >
                    <span className="swatch" style={{ background: swatch }} />
                  </button>
                ))}
              </div>
              <div className="eyebrow">Gradient from two swatches</div>
              <div className="raster-row">
                <select
                  value={gradientFrom}
                  onChange={(event) => setGradientFrom(event.target.value)}
                  aria-label="Gradient start swatch"
                >
                  {[...new Set([gradientFrom, gradientTo, ...palette])].map((swatch) => (
                    <option key={`from-${swatch}`} value={swatch}>
                      {swatch}
                    </option>
                  ))}
                </select>
                <select
                  value={gradientTo}
                  onChange={(event) => setGradientTo(event.target.value)}
                  aria-label="Gradient end swatch"
                >
                  {[...new Set([gradientFrom, gradientTo, ...palette])].map((swatch) => (
                    <option key={`to-${swatch}`} value={swatch}>
                      {swatch}
                    </option>
                  ))}
                </select>
                <label className="raster-slider">
                  <span>Angle</span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={15}
                    value={gradientAngle}
                    onChange={(event) => setGradientAngle(Number(event.target.value))}
                  />
                </label>
                <button
                  className="btn ghost small"
                  onClick={() =>
                    updateSelectedStyle({
                      gradient: { from: gradientFrom, to: gradientTo, angle: gradientAngle },
                    })
                  }
                >
                  Apply gradient
                </button>
                <button className="btn ghost small" onClick={() => updateSelectedStyle({ gradient: undefined })}>
                  Clear gradient
                </button>
              </div>
            </div>
          )}
          <label className="raster-slider">
            <span>Width</span>
            <input
              type="range"
              min={0}
              max={20}
              value={selectedObjects[0]?.strokeWidth ?? 1}
              onChange={(event) => updateSelectedStyle({ strokeWidth: Number(event.target.value) })}
            />
          </label>
          <label className="raster-slider">
            <span>Opacity</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={selectedObjects[0]?.opacity ?? 1}
              onChange={(event) => updateSelectedStyle({ opacity: Number(event.target.value) })}
            />
          </label>

          {selectedPath && (
            <>
              <div className="eyebrow">Path nodes</div>
              <div className="vector-toolbar compact">
                <button onClick={() => nodeAction('midpoint')}>Add midpoint</button>
                <button onClick={() => nodeAction('cusp')}>Cusp</button>
                <button onClick={() => nodeAction('symmetric')}>Symmetric</button>
                <button onClick={() => nodeAction('reverse')}>Reverse</button>
                <button onClick={() => nodeAction('toggle')}>Close / open</button>
                <button onClick={() => nodeAction('delete')}>Delete node</button>
              </div>
            </>
          )}

          <div className="eyebrow">Rect booleans</div>
          <p className="muted small-text">Select exactly two axis-aligned rectangles.</p>
          <div className="vector-toolbar compact">
            {(['union', 'difference', 'intersection', 'exclusion'] as BooleanOperation[]).map((operation) => (
              <button key={operation} onClick={() => runBoolean(operation)}>{operation}</button>
            ))}
          </div>

          <div className="eyebrow">Text</div>
          <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Text label" />
          <button onClick={addText}>Add text object</button>

          <div className="eyebrow">SVG file</div>
          <label>
            Name
            <input value={saveName} onChange={(event) => setSaveName(event.target.value)} />
          </label>
          <button onClick={() => void exportSvg()} disabled={busy}>Save SVG to Design</button>
          <label>
            Existing SVG
            <select value={importPath} onChange={(event) => setImportPath(event.target.value)}>
              <option value="">Choose an SVG</option>
              {svgFiles.map((file) => (
                <option key={file.path} value={file.path}>{file.path}</option>
              ))}
            </select>
          </label>
          <button onClick={() => void importSvg()} disabled={busy || !importPath}>Load SVG</button>
          <p className="muted small-text">
            Exported SVG keeps editable paths, rectangles, ellipses and text. General curved-path
            booleans and text-on-path remain planned.
          </p>
        </aside>
      </div>
    </div>
  );
}
