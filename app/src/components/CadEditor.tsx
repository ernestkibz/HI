import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import { bytesToBase64, fileExt } from '../lib/backend';
import { plotDrawingPdf } from '../lib/drawing-pdf';
import { workspaceStore } from '../lib/platform';
import { parseDxf, renderDxfSvg } from '../lib/dxf';
import {
  addEntity, createDrawing, deleteEntity, flattenDrawing, importDrawing, moveEntity, previewDrawing, writeDxf,
  type DrawingDocument, type DrawingEntity,
} from '../lib/drawing';

export function CadEditor() {
  const { filesByWorkspace, notify, refreshWorkspaceFiles } = useApp();
  const files = useMemo(() => (filesByWorkspace['architecture-drawing'] ?? [])
    .filter((entry) => !entry.isDir && fileExt(entry.path) === 'dxf')
    .map((entry) => entry.path), [filesByWorkspace]);
  const [drawing, setDrawing] = useState<DrawingDocument>(() => createDrawing());
  const [path, setPath] = useState('draft.dxf');
  const [selected, setSelected] = useState('');
  const [shape, setShape] = useState<'line' | 'circle' | 'text' | 'polyline' | 'dimension' | 'hatch'>('line');
  const [a, setA] = useState('0,0');
  const [b, setB] = useState('10,0');
  const [label, setLabel] = useState('Room');
  const [dx, setDx] = useState('1');
  const [dy, setDy] = useState('0');
  const [layer, setLayer] = useState('0');

  useEffect(() => {
    if (!drawing.layers.some((item) => item.name === layer)) setLayer(drawing.layers[0]?.name ?? '0');
  }, [drawing.layers, layer]);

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

  const add = () => {
    let entity: Omit<DrawingEntity, 'id'> | null = null;
    try {
      if (shape === 'circle') {
        const [cx, cy] = a.split(',').map(Number);
        const radius = Number(b);
        if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(radius) || radius <= 0) throw new Error('Circle needs cx,cy and a positive radius');
        entity = { type: 'circle', layer, points: [[cx, cy]], radius };
      } else if (shape === 'text') {
        const [x, y] = a.split(',').map(Number);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !label.trim()) throw new Error('Text needs x,y and content');
        entity = { type: 'text', layer, points: [[x, y]], text: label, height: 2.5 };
      } else if (shape === 'dimension') {
        const points = a.split(/\s+/).filter(Boolean).map((pair) => pair.split(',').map(Number) as [number, number]);
        const offset = Number(b);
        if (points.length !== 2 || !Number.isFinite(offset) || points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) throw new Error('Dimension needs two x,y points and a numeric offset');
        entity = { type: 'dimension', layer, points, offset, text: label };
      } else {
        const points = a.split(/\s+/).filter(Boolean).map((pair) => pair.split(',').map(Number) as [number, number]);
        const minimum = shape === 'hatch' ? 3 : 2;
        if (points.length < minimum || points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) throw new Error(`Use at least ${minimum} coordinates formatted x,y`);
        entity = { type: shape, layer, points, closed: shape !== 'line' };
      }
      setDrawing((current) => addEntity(current, entity!));
      notify('success', `${shape} added` , layer);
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

  const document = previewDrawing(drawing);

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
      </div>

      <div className="cad-body">
        <aside className="cad-panel">
          <div className="eyebrow">Draw</div>
          <select value={shape} onChange={(event) => setShape(event.target.value as typeof shape)}>
            <option value="line">Line</option>
            <option value="polyline">Polyline</option>
            <option value="circle">Circle</option>
            <option value="text">Text</option>
            <option value="dimension">Dimension</option>
            <option value="hatch">Hatch</option>
          </select>
          <select value={layer} onChange={(event) => setLayer(event.target.value)}>
            {drawing.layers.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
          <input value={a} onChange={(event) => setA(event.target.value)} placeholder={shape === 'circle' ? 'cx,cy' : shape === 'text' ? 'x,y' : 'x,y x,y'} />
          {shape === 'circle' ? (
            <input value={b} onChange={(event) => setB(event.target.value)} placeholder="radius" />
          ) : shape === 'text' || shape === 'dimension' ? (
            <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder={shape === 'text' ? 'Text' : 'Dimension override (optional)'} />
          ) : null}
          <button onClick={add}>Add {shape}</button>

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
        </aside>

        <div className="cad-canvas" dangerouslySetInnerHTML={{ __html: renderDxfSvg(document) }} />

        <aside className="cad-panel cad-stats">
          <div className="eyebrow">Drawing</div>
          <p className="muted small-text">{drawing.entities.length} editable entities</p>
          {drawing.layers.map((item) => (
            <div key={item.name} className="dxf-layer-row">
              <span className="dxf-swatch" style={{ background: item.color <= 7 ? ['#000000', '#e53935', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#d81b60', '#263238'][item.color] : '#78909c' }} />
              <span>{item.name}</span>
            </div>
          ))}
          <p className="muted small-text">Export uses ASCII DXF AC1021 (R2007) with unit code 4 (mm). Lines, polylines, circles, text, aligned dimensions and solid hatch boundaries round-trip; arcs and ellipses import as polylines.</p>
        </aside>
      </div>
    </div>
  );
}
