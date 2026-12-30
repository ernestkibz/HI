import React, { useMemo, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  VECTOR_SHAPE_KINDS,
  makeShape,
  vectorDocumentSpec,
  vectorToSvg,
  type VectorShape,
  type VectorShapeKind,
} from '../../core/vectorDocument';

const NUMERIC_FIELDS = ['x', 'y', 'w', 'h', 'strokeWidth'] as const;
const COLOR_FIELDS = ['fill', 'stroke'] as const;

/** Hi Vector on the real project document: shapes, edit fields, SVG export. */
export const HiVectorProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(vectorDocumentSpec);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const svg = useMemo(() => (doc ? vectorToSvg(doc.state) : ''), [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Vector</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to draw on a real, saved canvas.
          </p>
        </div>
      </div>
    );
  }

  const selected: VectorShape | undefined =
    doc.state.shapes.find((shape) => shape.id === selectedId) ?? doc.state.shapes[0];

  const setField = async (field: string, raw: string, shape: VectorShape) => {
    if (NUMERIC_FIELDS.includes(field as (typeof NUMERIC_FIELDS)[number])) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      await doc.execute('vector.updateShape', { id: shape.id, patch: { [field]: value } });
    } else {
      await doc.execute('vector.updateShape', { id: shape.id, patch: { [field]: raw } });
    }
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[`${shape.id}:${field}`];
      return next;
    });
  };

  const exportSvg = () => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'vector'}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        <span className="font-bold text-sm">{doc.state.title}</span>
        {VECTOR_SHAPE_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={async () => {
              const id = `shape-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
              await doc.execute('vector.addShape', {
                shape: makeShape(kind as VectorShapeKind, id, doc.state.shapes.length),
              });
              setSelectedId(id);
            }}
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
        <button
          type="button"
          onClick={exportSvg}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export SVG
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className="w-52 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1 text-xs">
          {doc.state.shapes.length === 0 && <div className="opacity-50">No shapes yet.</div>}
          {doc.state.shapes.map((shape) => (
            <button
              key={shape.id}
              type="button"
              onClick={() => setSelectedId(shape.id)}
              className={`w-full text-left px-2 py-1 border ${
                selected?.id === shape.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
            >
              {shape.kind}
              {shape.text ? ` · ${shape.text}` : ''}
            </button>
          ))}
          {selected && (
            <button
              type="button"
              onClick={() => void doc.execute('vector.removeShape', { id: selected.id })}
              className="w-full px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
            >
              Remove selected
            </button>
          )}
        </aside>

        <div className="flex-1 min-w-0 overflow-auto p-4 space-y-4">
          <div
            className="border border-[#c9d5e6] dark:border-[#1b2a47] bg-white inline-block max-w-full"
            // SVG comes from our own escaped serializer over document state.
            dangerouslySetInnerHTML={{ __html: svg }}
          />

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
              {COLOR_FIELDS.map((field) => (
                <label key={field} className="flex flex-col gap-1">
                  <span className="opacity-60">{field}</span>
                  <input
                    type="text"
                    value={drafts[`${selected.id}:${field}`] ?? String(selected[field])}
                    onChange={(event) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [`${selected.id}:${field}`]: event.target.value,
                      }))
                    }
                    onBlur={(event) => void setField(field, event.target.value, selected)}
                    className="w-28 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
              ))}
              {selected.kind === 'text' && (
                <label className="flex flex-col gap-1">
                  <span className="opacity-60">text</span>
                  <input
                    type="text"
                    value={drafts[`${selected.id}:text`] ?? selected.text ?? ''}
                    onChange={(event) =>
                      setDrafts((prev) => ({ ...prev, [`${selected.id}:text`]: event.target.value }))
                    }
                    onBlur={(event) => void setField('text', event.target.value, selected)}
                    className="w-44 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
