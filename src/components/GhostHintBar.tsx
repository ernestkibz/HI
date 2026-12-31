import React, { useEffect } from 'react';
import { CornerDownLeft, RefreshCw, Sparkles, X } from 'lucide-react';
import type { GhostSketchStatus } from '../hooks/useGhostSketch';

export interface GhostHintBarProps {
  suggestion: { summary: string } | null;
  status: GhostSketchStatus;
  isLocal?: boolean;
  onAccept: () => void | Promise<void>;
  onRefresh: () => void;
  onDismiss: () => void;
  /** Opacity applied to the whole inline hint. */
  opacity?: number;
  className?: string;
}

/**
 * Quiet inline continuation: one dashed line over the work surface, no card
 * wall. Tab or the apply control inks the suggestion through the workspace's
 * own document command. Escape dismisses it without touching the document.
 */
export const GhostHintBar: React.FC<GhostHintBarProps> = ({
  suggestion,
  status,
  isLocal = false,
  onAccept,
  onRefresh,
  onDismiss,
  opacity = 0.62,
  className = '',
}) => {
  useEffect(() => {
    if (!suggestion) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (editing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        void onAccept();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAccept, onDismiss, suggestion]);

  if (!suggestion && status !== 'thinking') return null;

  const ready = !!suggestion;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ opacity: ready ? opacity + 0.22 : Math.max(0.38, opacity) }}
      className={`pointer-events-auto flex max-w-[min(680px,calc(100%-24px))] items-center gap-2 border border-dashed border-current/45 bg-[var(--hi-surface)]/92 px-2.5 py-1.5 text-[11px] leading-none text-[var(--hi-text)] shadow-sm backdrop-blur-sm ${className}`}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--hi-navy-accent)]" aria-hidden="true" />
      <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--hi-text-muted)]">
        Ghost{isLocal && ready ? ' · local' : ''}
      </span>
      <span className="h-3 w-px shrink-0 bg-current/20" aria-hidden="true" />
      {ready ? (
        <span className="min-w-0 flex-1 truncate text-[11px]" title={suggestion.summary}>
          {suggestion.summary}
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--hi-text-muted)]">
          Reading the current work…
        </span>
      )}
      {ready && (
        <>
          <button
            type="button"
            onClick={() => void onAccept()}
            title="Apply this sketch (Tab)"
            aria-label="Apply Ghost suggestion"
            className="flex shrink-0 items-center gap-1 border-b border-current/50 pb-0.5 text-[10px] font-semibold text-[var(--hi-navy-accent)] hover:border-[var(--hi-navy-accent)]"
          >
            <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
            Ink
          </button>
          <button
            type="button"
            onClick={onRefresh}
            title="Ask for another sketch"
            aria-label="Refresh Ghost suggestion"
            className="shrink-0 p-1 text-[var(--hi-text-muted)] hover:text-[var(--hi-text)]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            title="Dismiss (Esc)"
            aria-label="Dismiss Ghost suggestion"
            className="shrink-0 p-1 text-[var(--hi-text-muted)] hover:text-[var(--hi-text)]"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
};
