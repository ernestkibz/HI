import React, { useMemo, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  archDocumentSpec,
  archToScheduleCsv,
  archToSvg,
  makeArchRoom,
  roomArea,
  totalFloorArea,
  totalPerimeter,
  type ArchRoom,
} from '../../core/archDocument';

const NUMERIC_FIELDS = ['x', 'y', 'w', 'h'] as const;

/** Hi Arch on the real project document: rooms, plan preview, area schedule export. */
export const HiArchProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(archDocumentSpec);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const svg = useMemo(() => (doc ? archToSvg(doc.state) : ''), [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Arch</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to plan a real, saved layout.
          </p>
        </div>
      </div>
    );
  }

  const selected: ArchRoom | undefined =
    doc.state.rooms.find((room) => room.id === selectedId) ?? doc.state.rooms[0];

  const setField = async (field: string, raw: string, room: ArchRoom) => {
    if (NUMERIC_FIELDS.includes(field as (typeof NUMERIC_FIELDS)[number])) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      await doc.execute('arch.updateRoom', { id: room.id, patch: { [field]: value } });
    } else if (raw.trim()) {
      await doc.execute('arch.updateRoom', { id: room.id, patch: { [field]: raw } });
    }
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[`${room.id}:${field}`];
      return next;
    });
  };

  const download = (content: string, type: string, name: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs flex-wrap">
        <span className="font-bold text-sm">{doc.state.title}</span>
        <button
          type="button"
          onClick={async () => {
            const id = `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
            await doc.execute('arch.addRoom', { room: makeArchRoom(id, doc.state.rooms.length) });
            setSelectedId(id);
          }}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          + Room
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
          onClick={() => download(svg, 'image/svg+xml;charset=utf-8', `${doc.state.title || 'plan'}.svg`)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export plan SVG
        </button>
        <button
          type="button"
          onClick={() =>
            download(archToScheduleCsv(doc.state), 'text/csv;charset=utf-8', 'area-schedule.csv')
          }
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export schedule CSV
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className="w-52 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1 text-xs">
          {doc.state.rooms.length === 0 && <div className="opacity-50">No rooms yet.</div>}
          {doc.state.rooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => setSelectedId(room.id)}
              className={`w-full text-left px-2 py-1 border ${
                selected?.id === room.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
            >
              <div className="truncate">{room.name}</div>
              <div className="opacity-60">{roomArea(room).toFixed(1)} m²</div>
            </button>
          ))}
          {selected && (
            <button
              type="button"
              onClick={() => void doc.execute('arch.removeRoom', { id: selected.id })}
              className="w-full px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
            >
              Remove selected
            </button>
          )}
          <div className="pt-2 mt-2 border-t border-[#c9d5e6] dark:border-[#1b2a47] space-y-0.5">
            <div>Total area: <b>{totalFloorArea(doc.state).toFixed(1)} m²</b></div>
            <div>Total perimeter: <b>{totalPerimeter(doc.state).toFixed(1)} m</b></div>
            <div>Wall: <b>{doc.state.wallThickness} m</b></div>
            <div>Ceiling: <b>{doc.state.ceilingHeight} m</b></div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 overflow-auto p-4 space-y-4">
          <div
            className="border border-[#c9d5e6] dark:border-[#1b2a47] inline-block max-w-full"
            // SVG comes from our own serializer over document state.
            dangerouslySetInnerHTML={{ __html: svg }}
          />

          {selected && (
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="opacity-60">name</span>
                <input
                  type="text"
                  value={drafts[`${selected.id}:name`] ?? selected.name}
                  onChange={(event) =>
                    setDrafts((prev) => ({ ...prev, [`${selected.id}:name`]: event.target.value }))
                  }
                  onBlur={(event) => void setField('name', event.target.value, selected)}
                  className="w-36 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                />
              </label>
              {NUMERIC_FIELDS.map((field) => (
                <label key={field} className="flex flex-col gap-1">
                  <span className="opacity-60">{field} (m)</span>
                  <input
                    type="number"
                    step={0.1}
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
