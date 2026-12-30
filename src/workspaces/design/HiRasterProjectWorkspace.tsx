import React, { useEffect, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  RASTER_OP_KINDS,
  drawRasterDocument,
  makeRasterOp,
  rasterDocumentSpec,
  type RasterOp,
  type RasterOpKind,
} from '../../core/rasterDocument';

const NUMERIC_FIELDS = ['x', 'y', 'w', 'h'] as const;

/** Hi Raster on the real project document: paint operations rendered to canvas, PNG export. */
export const HiRasterProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(rasterDocumentSpec);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (canvas.width !== doc.state.width) canvas.width = doc.state.width;
    if (canvas.height !== doc.state.height) canvas.height = doc.state.height;
    drawRasterDocument(doc.state, context);
  }, [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Raster</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to paint a real, saved image.
          </p>
        </div>
      </div>
    );
  }

  const selected: RasterOp | undefined =
    doc.state.ops.find((op) => op.id === selectedId) ?? doc.state.ops[doc.state.ops.length - 1];

  const setField = async (field: string, raw: string, op: RasterOp) => {
    if (NUMERIC_FIELDS.includes(field as (typeof NUMERIC_FIELDS)[number])) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      await doc.execute('raster.updateOp', { id: op.id, patch: { [field]: value } });
    } else {
      await doc.execute('raster.updateOp', { id: op.id, patch: { [field]: raw } });
    }
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[`${op.id}:${field}`];
      return next;
    });
  };

  const exportPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = doc.state.width;
    canvas.height = doc.state.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    drawRasterDocument(doc.state, context);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${doc.state.title || 'raster'}.png`;
      link.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        <span className="font-bold text-sm">{doc.state.title}</span>
        {RASTER_OP_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={async () => {
              const id = `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
              await doc.execute('raster.addOp', {
                op: makeRasterOp(kind as RasterOpKind, id, doc.state.ops.length),
              });
              setSelectedId(id);
            }}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          >
            + {kind}
          </button>
        ))}
        <label className="flex items-center gap-1">
          <span className="opacity-60">Background</span>
          <input
            type="text"
            value={doc.state.background}
            onChange={(event) => void doc.execute('raster.setBackground', { color: event.target.value })}
            className="w-24 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
          />
        </label>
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
          Export PNG
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className="w-52 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1 text-xs">
          {doc.state.ops.length === 0 && <div className="opacity-50">No paint operations yet.</div>}
          {doc.state.ops.map((op, index) => (
            <button
              key={op.id}
              type="button"
              onClick={() => setSelectedId(op.id)}
              className={`w-full text-left px-2 py-1 border flex items-center gap-2 ${
                selected?.id === op.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
            >
              <span className="inline-block w-3 h-3 border border-black/20" style={{ background: op.color }} />
              <span className="truncate">
                {index + 1}. {op.kind}
              </span>
            </button>
          ))}
          {selected && (
            <button
              type="button"
              onClick={() => void doc.execute('raster.removeOp', { id: selected.id })}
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
              width={doc.state.width}
              height={doc.state.height}
              style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
            />
          </div>

          {selected && (
            <div className="flex flex-wrap items-end gap-3 text-xs">
              {NUMERIC_FIELDS.map((field) => (
                <label key={field} className="flex flex-col gap-1">
                  <span className="opacity-60">{field}</span>
                  <input
                    type="number"
                    value={drafts[`${selected.id}:${field}`] ?? String(selected[field])}
                    onChange={(event) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [`${selected.id}:${field}`]: event.target.value,
                      }))
                    }
                    onBlur={(event) => void setField(field, event.target.value, selected)}
                    className="w-24 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
              ))}
              <label className="flex flex-col gap-1">
                <span className="opacity-60">color</span>
                <input
                  type="text"
                  value={drafts[`${selected.id}:color`] ?? selected.color}
                  onChange={(event) =>
                    setDrafts((prev) => ({ ...prev, [`${selected.id}:color`]: event.target.value }))
                  }
                  onBlur={(event) => void setField('color', event.target.value, selected)}
                  className="w-28 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
