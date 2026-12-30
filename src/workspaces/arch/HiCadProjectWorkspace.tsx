import React, { useMemo, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  CAD_ENTITY_KINDS,
  cadDocumentSpec,
  cadToSvg,
  makeCadEntity,
  type CadEntity,
  type CadEntityKind,
} from '../../core/cadDocument';
import { parseDxf, writeDxf } from '../../core/dxfCodec';

function describe(entity: CadEntity): string {
  if (entity.kind === 'line') {
    return `line (${entity.start.x}, ${entity.start.y}) → (${entity.end.x}, ${entity.end.y})`;
  }
  if (entity.kind === 'circle') {
    return `circle c(${entity.center.x}, ${entity.center.y}) r ${entity.radius}`;
  }
  if (entity.kind === 'arc') {
    return `arc c(${entity.center.x}, ${entity.center.y}) r ${entity.radius} ${entity.startAngle}°→${entity.endAngle}°`;
  }
  return `polyline ${entity.points.length} pts${entity.closed ? ' closed' : ''}`;
}

/** Hi CAD on the real project document: 2D entities, plan preview, DXF import/export. */
export const HiCadProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(cadDocumentSpec);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dx, setDx] = useState('');
  const [dy, setDy] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const svg = useMemo(() => (doc ? cadToSvg(doc.state) : ''), [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi CAD</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to draw real, saved 2D entities.
          </p>
        </div>
      </div>
    );
  }

  const selected = doc.state.entities.find((entity) => entity.id === selectedId) ?? doc.state.entities[0];

  const download = (content: string, type: string, name: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  const moveSelected = async () => {
    if (!selected) return;
    const moveX = Number(dx);
    const moveY = Number(dy);
    if (!Number.isFinite(moveX) || !Number.isFinite(moveY)) return;
    if (moveX === 0 && moveY === 0) return;
    await doc.execute('cad.moveEntity', { id: selected.id, dx: moveX, dy: moveY });
    setDx('');
    setDy('');
  };

  const importDxfText = async (text: string) => {
    const result = parseDxf(text);
    let added = 0;
    for (let index = 0; index < result.entities.length; index += 1) {
      const entity = result.entities[index];
      const id = `imp-${Date.now().toString(36)}-${index}`;
      await doc.execute('cad.addEntity', { entity: { ...entity, id } });
      added += 1;
    }
    const skipped = result.skipped.length ? `, skipped ${result.skipped.length} unsupported` : '';
    setMessage(`Imported ${added} entities${skipped}.`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        <span className="font-bold text-sm">{doc.state.title}</span>
        {CAD_ENTITY_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={async () => {
              const id = `ent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
              await doc.execute('cad.addEntity', {
                entity: makeCadEntity(kind as CadEntityKind, id, doc.state.entities.length),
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
          onClick={() =>
            download(writeDxf(doc.state), 'application/dxf', `${doc.state.title || 'drawing'}.dxf`)
          }
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export DXF
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Import DXF
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".dxf,text/plain"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              await importDxfText(await file.text());
            } catch (error) {
              setMessage(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
            }
          }}
        />
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      {message && (
        <div className="px-3 py-1 text-xs border-b border-[#c9d5e6] dark:border-[#1b2a47]">{message}</div>
      )}

      <div className="flex-1 min-h-0 flex">
        <aside className="w-64 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1 text-xs">
          {doc.state.entities.length === 0 && <div className="opacity-50">No entities yet.</div>}
          {doc.state.entities.map((entity) => (
            <button
              key={entity.id}
              type="button"
              onClick={() => setSelectedId(entity.id)}
              className={`w-full text-left px-2 py-1 border truncate ${
                selected?.id === entity.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
              title={describe(entity)}
            >
              {describe(entity)}
            </button>
          ))}
          {selected && (
            <div className="pt-2 space-y-2">
              <div className="flex items-end gap-1">
                <label className="flex flex-col gap-1">
                  <span className="opacity-60">dx</span>
                  <input
                    type="number"
                    value={dx}
                    onChange={(event) => setDx(event.target.value)}
                    className="w-16 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="opacity-60">dy</span>
                  <input
                    type="number"
                    value={dy}
                    onChange={(event) => setDy(event.target.value)}
                    className="w-16 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void moveSelected()}
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
                >
                  Move
                </button>
              </div>
              <button
                type="button"
                onClick={() => void doc.execute('cad.removeEntity', { id: selected.id })}
                className="w-full px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
              >
                Remove selected
              </button>
            </div>
          )}
        </aside>

        <div className="flex-1 min-w-0 overflow-auto p-4">
          <div
            className="border border-[#c9d5e6] dark:border-[#1b2a47] inline-block max-w-full"
            // SVG comes from our own serializer over document state.
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>
    </div>
  );
};
