import { useState } from 'react';
import { backend } from '../lib/backend';
import { useApp } from '../lib/context';
import type { HistorySnapshot } from '../lib/types';
import { Icon } from './Icon';

interface Props {
  workspace: string;
  path: string;
  onRestored: () => void;
}

export function HistoryMenu({ workspace, path, onRestored }: Props) {
  const { notify } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<HistorySnapshot[] | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setItems(await backend.listWorkspaceHistory(workspace, path));
    } catch (err) {
      notify('error', 'Could not load history', String(err));
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) load();
  };

  const restore = async (id: string) => {
    try {
      await backend.restoreWorkspaceSnapshot(workspace, path, id);
      notify('success', 'Version restored', 'The previous current version was kept in history.');
      setOpen(false);
      onRestored();
    } catch (err) {
      notify('error', 'Restore failed', String(err));
    }
  };

  return (
    <div className="history-menu">
      <button className="btn ghost small" onClick={toggle} title="Saved versions">
        <Icon name="history" size={14} /> History
      </button>
      {open && (
        <div className="popover history-popover">
          <div className="popover-title">Saved versions</div>
          {loading && <div className="popover-empty">Loading…</div>}
          {!loading && items && items.length === 0 && (
            <div className="popover-empty">No earlier versions yet. Each save keeps the previous version.</div>
          )}
          {!loading &&
            items?.map((item) => (
              <div className="history-row" key={item.id}>
                <div>
                  <div className="history-time">{new Date(item.modified).toLocaleString()}</div>
                  <div className="muted small-text">{item.size} bytes</div>
                </div>
                <button className="btn small" onClick={() => restore(item.id)}>
                  Restore
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
