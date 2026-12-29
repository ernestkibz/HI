import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const STORAGE_PREFIX = 'hi.workbench.v1.';

/**
 * Panel size kept in local storage so a workspace reopens with the same
 * professional layout the user arranged. Sizes are clamped to the range the
 * current layout can survive.
 */
export function usePersistedSize(
  key: string,
  initial: number,
  min: number,
  max: number,
): [number, (next: number) => void, () => void] {
  const clamp = useCallback(
    (value: number) => Math.round(Math.min(max, Math.max(min, value))),
    [min, max],
  );
  const [value, setValue] = useState<number>(() => {
    try {
      const stored = Number(localStorage.getItem(STORAGE_PREFIX + key));
      if (Number.isFinite(stored) && stored > 0) return clamp(stored);
    } catch {
      /* storage unavailable */
    }
    return clamp(initial);
  });

  const update = useCallback(
    (next: number) => {
      const clamped = clamp(next);
      setValue(clamped);
      try {
        localStorage.setItem(STORAGE_PREFIX + key, String(clamped));
      } catch {
        /* storage unavailable */
      }
    },
    [clamp, key],
  );

  const reset = useCallback(() => update(initial), [initial, update]);

  return [value, update, reset];
}

interface PaneResizerProps {
  /** Accessible description, e.g. "Resize asset library". */
  label: string;
  value: number;
  min: number;
  max: number;
  /**
   * True when the resized pane sits on the right side of the handle, so
   * dragging left widens it.
   */
  invert?: boolean;
  step?: number;
  onChange: (next: number) => void;
  onReset?: () => void;
}

/**
 * Pointer-draggable, keyboard-operable splitter between two panes. Arrow keys
 * nudge the pane, Shift+Arrow moves further, Home/End jump to the limits and
 * double-click restores the default width.
 */
export function PaneResizer({
  label,
  value,
  min,
  max,
  invert = false,
  step = 16,
  onChange,
  onReset,
}: PaneResizerProps) {
  const drag = useRef<{ startX: number; startValue: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startValue: value };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const delta = (event.clientX - drag.current.startX) * (invert ? -1 : 1);
    onChange(drag.current.startValue + delta);
  };

  const stopDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const stride = event.shiftKey ? step * 3 : step;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onChange(value + (invert ? stride : -stride));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onChange(value + (invert ? -stride : stride));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onChange(min);
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(max);
    } else if (event.key === 'Enter' && onReset) {
      event.preventDefault();
      onReset();
    }
  };

  return (
    <div
      className="pane-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={`${label} — drag, or focus and use the arrow keys`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    >
      <span className="pane-resizer-grip" aria-hidden="true" />
    </div>
  );
}
