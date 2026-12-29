import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import {
  blueprintSvg,
  buildPlateMesh,
  createSolidModel,
  glbToStl,
  inspectMesh,
  meshToGlb,
  type SolidModel,
  type TriangleMesh,
} from '../lib/solid';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
}

function drawPreview(canvas: HTMLCanvasElement, mesh: TriangleMesh, model: SolidModel): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#f5f8fd';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const projected = mesh.vertices.map((vertex) => ({
    x: (vertex.x - vertex.y) * 0.866,
    y: (vertex.x + vertex.y) * 0.5 - vertex.z,
    depth: vertex.x + vertex.y + vertex.z,
  }));
  const minX = Math.min(...projected.map((point) => point.x));
  const maxX = Math.max(...projected.map((point) => point.x));
  const minY = Math.min(...projected.map((point) => point.y));
  const maxY = Math.max(...projected.map((point) => point.y));
  const scale = Math.min((canvas.width - 120) / Math.max(1, maxX - minX), (canvas.height - 90) / Math.max(1, maxY - minY));
  const offsetX = (canvas.width - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = (canvas.height - (maxY - minY) * scale) / 2 - minY * scale;
  const faces = mesh.triangles
    .map((triangle) => ({
      triangle,
      depth: (projected[triangle[0]].depth + projected[triangle[1]].depth + projected[triangle[2]].depth) / 3,
    }))
    .sort((a, b) => a.depth - b.depth);
  for (const { triangle } of faces) {
    context.beginPath();
    triangle.forEach((index, position) => {
      const point = projected[index];
      const x = offsetX + point.x * scale;
      const y = offsetY + point.y * scale;
      if (position === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
    context.fillStyle = '#6f97ee';
    context.fill();
    context.strokeStyle = 'rgba(24, 46, 86, 0.28)';
    context.lineWidth = 0.7;
    context.stroke();
  }
  context.fillStyle = '#344766';
  context.font = '13px sans-serif';
  context.fillText(`${model.name} · ${model.width}×${model.depth}×${model.height} mm`, 24, 28);
}

export function SolidModelEditor() {
  const { notify, refreshWorkspaceFiles } = useApp();
  const [model, setModel] = useState<SolidModel>(() => createSolidModel());
  const [segments, setSegments] = useState(12);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mesh = useMemo(() => buildPlateMesh(model, segments), [model, segments]);
  const inspection = useMemo(() => inspectMesh(mesh, model), [mesh, model]);
  const glb = useMemo(() => meshToGlb(mesh, model.name), [mesh, model.name]);
  const solid = inspection.manifold;

  useEffect(() => {
    if (canvasRef.current) drawPreview(canvasRef.current, mesh, model);
  }, [mesh, model]);

  const patch = (key: 'width' | 'depth' | 'height' | 'cornerRadius', raw: string) => {
    const value = Math.max(0.5, Number(raw) || 0.5);
    setModel((current) => {
      const next = { ...current, [key]: value };
      if (key === 'cornerRadius') next.cornerRadius = Math.min(next.cornerRadius, next.width / 2, next.depth / 2);
      if (key === 'width' || key === 'depth') {
        next.cornerRadius = Math.min(next.cornerRadius, next.width / 2, next.depth / 2);
      }
      return next;
    });
  };

  const saveBinary = async (path: string, bytes: Uint8Array, label: string) => {
    try {
      await workspaceStore.writeBinary('design', path, bytesToBase64(bytes));
      await refreshWorkspaceFiles('design');
      notify('success', `${label} saved to Design/${path}`);
    } catch (error) {
      notify('error', `Could not save ${label}`, String(error));
    }
  };

  const exportPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] ?? '';
    try {
      await workspaceStore.writeBinary('design', `model/${slug(model.name)}-preview.png`, base64);
      await refreshWorkspaceFiles('design');
      notify('success', 'Preview PNG saved');
    } catch (error) {
      notify('error', 'Could not save preview', String(error));
    }
  };

  const exportBlueprint = async () => {
    try {
      await workspaceStore.writeText('design', `model/${slug(model.name)}-blueprint.svg`, blueprintSvg(model));
      await refreshWorkspaceFiles('design');
      notify('success', 'Blueprint SVG saved');
    } catch (error) {
      notify('error', 'Could not save blueprint', String(error));
    }
  };

  const exportStl = async () => {
    try {
      await saveBinary(`model/${slug(model.name)}.stl`, glbToStl(glb), 'STL');
    } catch (error) {
      notify('error', 'GLB to STL conversion failed', String(error));
    }
  };

  return (
    <div className="solid-editor">
      <div className="solid-parameters">
        <label>
          Width (mm)
          <input type="number" min={1} value={model.width} onChange={(event) => patch('width', event.target.value)} />
        </label>
        <label>
          Depth (mm)
          <input type="number" min={1} value={model.depth} onChange={(event) => patch('depth', event.target.value)} />
        </label>
        <label>
          Height (mm)
          <input type="number" min={1} value={model.height} onChange={(event) => patch('height', event.target.value)} />
        </label>
        <label>
          Corner cylinder r (mm)
          <input
            type="number"
            min={0}
            step={0.5}
            value={model.cornerRadius}
            onChange={(event) => patch('cornerRadius', event.target.value)}
          />
        </label>
        <label>
          Arc segments
          <input
            type="number"
            min={4}
            max={48}
            value={segments}
            onChange={(event) => setSegments(Math.min(48, Math.max(4, Number(event.target.value) || 4)))}
          />
        </label>
      </div>

      <div className="solid-grid">
        <section className="solid-preview">
          <canvas ref={canvasRef} width={800} height={430} />
          <div className="muted small-text">
            Parametric plate builder · four corner cylinders subtracted through the full height.
            This slice does not yet implement a modelling script or general CSG kernel.
          </div>
        </section>
        <aside className="solid-inspector">
          <div className="eyebrow">Inspection</div>
          <dl className="solid-stats">
            <dt>Manifold</dt>
            <dd className={solid.manifold ? 'good' : 'bad'}>{solid.manifold ? 'PASS' : 'FAIL'}</dd>
            <dt>Volumes</dt>
            <dd>{inspection.volume.toFixed(2)} mm³</dd>
            <dt>Surface area</dt>
            <dd>{inspection.surfaceArea.toFixed(2)} mm²</dd>
            <dt>Bounding box</dt>
            <dd>
              {inspection.boundingBox.max.x - inspection.boundingBox.min.x} ×{' '}
              {inspection.boundingBox.max.y - inspection.boundingBox.min.y} ×{' '}
              {inspection.boundingBox.max.z - inspection.boundingBox.min.z} mm
            </dd>
            <dt>Vertices / faces</dt>
            <dd>{inspection.vertices} / {inspection.triangles}</dd>
            <dt>Edges</dt>
            <dd>{inspection.edges}</dd>
            <dt>Boundary / non-manifold</dt>
            <dd>{solid.boundaryEdges} / {solid.nonManifoldEdges}</dd>
            <dt>Degenerate faces</dt>
            <dd>{solid.degenerateTriangles}</dd>
            <dt>Shells</dt>
            <dd>{solid.shells}</dd>
          </dl>
          <div className="solid-actions">
            <button onClick={() => void exportPng()}>Save PNG preview</button>
            <button onClick={() => void saveBinary(`model/${slug(model.name)}.glb`, glb, 'GLB')}>Save GLB</button>
            <button onClick={() => void exportStl()}>Convert GLB → STL</button>
            <button onClick={() => void exportBlueprint()}>Save blueprint SVG</button>
          </div>
          <p className="muted small-text">
            GLB is generated by HI's serializer. STL conversion reads the GLB bytes back and writes
            a binary STL. Blueprint SVG contains top/front/side projections and mm dimensions. General
            primitives, CSG operations, subdivision, materials, lighting controls, scripting and
            additional mesh formats remain.
          </p>
        </aside>
      </div>
    </div>
  );
}
