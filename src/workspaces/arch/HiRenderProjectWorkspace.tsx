import React, { useEffect, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  makeRenderSphere,
  renderDocumentSpec,
  renderScene,
  type RenderSphere,
} from '../../core/renderDocument';

const PREVIEW_W = 480;
const PREVIEW_H = 360;
const EXPORT_W = 960;
const EXPORT_H = 720;

const SPHERE_FIELDS = ['x', 'y', 'z', 'r'] as const;
const LIGHT_FIELDS = ['x', 'y', 'z'] as const;

/** Hi Render on the real project document: software ray-traced preview and PNG export. */
export const HiRenderProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(renderDocumentSpec);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.width = PREVIEW_W;
    canvas.height = PREVIEW_H;
    const pixels = renderScene(doc.state, PREVIEW_W, PREVIEW_H);
    context.putImageData(new ImageData(pixels, PREVIEW_W, PREVIEW_H), 0, 0);
  }, [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Render</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to render a real, saved scene.
          </p>
        </div>
      </div>
    );
  }

  const selected: RenderSphere | undefined =
    doc.state.spheres.find((sphere) => sphere.id === selectedId) ?? doc.state.spheres[0];

  const setSphereField = async (field: string, raw: string, sphere: RenderSphere) => {
    if (SPHERE_FIELDS.includes(field as (typeof SPHERE_FIELDS)[number])) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      await doc.execute('render.updateSphere', { id: sphere.id, patch: { [field]: value } });
    } else {
      await doc.execute('render.updateSphere', { id: sphere.id, patch: { [field]: raw } });
    }
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[`sphere:${sphere.id}:${field}`];
      return next;
    });
  };

  const setLightField = async (field: 'x' | 'y' | 'z', raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    await doc.execute('render.setLight', { ...doc.state.light, [field]: value });
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[`light:${field}`];
      return next;
    });
  };

  const exportPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    const context = canvas.getContext('2d');
    if (!context) return;
    const pixels = renderScene(doc.state, EXPORT_W, EXPORT_H);
    context.putImageData(new ImageData(pixels, EXPORT_W, EXPORT_H), 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${doc.state.title || 'render'}.png`;
      link.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        <span className="font-bold text-sm">{doc.state.title}</span>
        <button
          type="button"
          onClick={async () => {
            const id = `sphere-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
            await doc.execute('render.addSphere', {
              sphere: makeRenderSphere(id, doc.state.spheres.length),
            });
            setSelectedId(id);
          }}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          + Sphere
        </button>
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
        <button
          type="button"
          onClick={exportPng}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export PNG ({EXPORT_W}×{EXPORT_H})
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className="w-52 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1 text-xs">
          {doc.state.spheres.length === 0 && <div className="opacity-50">No spheres yet.</div>}
          {doc.state.spheres.map((sphere) => (
            <button
              key={sphere.id}
              type="button"
              onClick={() => setSelectedId(sphere.id)}
              className={`w-full text-left px-2 py-1 border flex items-center gap-2 ${
                selected?.id === sphere.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
            >
              <span
                className="inline-block w-3 h-3 rounded-full border border-black/20"
                style={{ background: sphere.color }}
              />
              <span className="truncate">
                r {sphere.r} @ ({sphere.x}, {sphere.y})
              </span>
            </button>
          ))}
          {selected && (
            <button
              type="button"
              onClick={() => void doc.execute('render.removeSphere', { id: selected.id })}
              className="w-full px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
            >
              Remove selected
            </button>
          )}
        </aside>

        <div className="flex-1 min-w-0 overflow-auto p-4 space-y-4">
          <div className="border border-[#c9d5e6] dark:border-[#1b2a47] inline-block max-w-full">
            <canvas
              ref={canvasRef}
              width={PREVIEW_W}
              height={PREVIEW_H}
              style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
            />
          </div>

          <div className="text-xs space-y-2">
            <div className="flex flex-wrap items-end gap-3">
              <span className="opacity-60 uppercase tracking-[0.08em]">Light</span>
              {LIGHT_FIELDS.map((field) => (
                <label key={field} className="flex flex-col gap-1">
                  <span className="opacity-60">{field}</span>
                  <input
                    type="number"
                    step={0.1}
                    value={drafts[`light:${field}`] ?? String(doc.state.light[field])}
                    onChange={(event) =>
                      setDrafts((prev) => ({ ...prev, [`light:${field}`]: event.target.value }))
                    }
                    onBlur={(event) => void setLightField(field, event.target.value)}
                    className="w-20 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
              ))}
            </div>

            {selected && (
              <div className="flex flex-wrap items-end gap-3">
                <span className="opacity-60 uppercase tracking-[0.08em]">Selected sphere</span>
                {SPHERE_FIELDS.map((field) => (
                  <label key={field} className="flex flex-col gap-1">
                    <span className="opacity-60">{field}</span>
                    <input
                      type="number"
                      step={0.1}
                      value={drafts[`sphere:${selected.id}:${field}`] ?? String(selected[field])}
                      onChange={(event) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [`sphere:${selected.id}:${field}`]: event.target.value,
                        }))
                      }
                      onBlur={(event) => void setSphereField(field, event.target.value, selected)}
                      className="w-20 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1">
                  <span className="opacity-60">color</span>
                  <input
                    type="text"
                    value={drafts[`sphere:${selected.id}:color`] ?? selected.color}
                    onChange={(event) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [`sphere:${selected.id}:color`]: event.target.value,
                      }))
                    }
                    onBlur={(event) => void setSphereField('color', event.target.value, selected)}
                    className="w-24 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
