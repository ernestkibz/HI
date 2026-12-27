import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import type { WorkspaceDefinition, WorkspaceId } from '../lib/types';
import { Icon, WORKSPACE_ICONS } from './Icon';

/** Abstract CSS-only artwork field, one composition per workspace discipline. */
export function AtlasArtwork({
  workspaceId,
  index,
}: {
  workspaceId: WorkspaceId;
  index: number;
}) {
  return (
    <div className={`atlas-art atlas-art--${workspaceId}`} aria-hidden="true">
      <span className="atlas-art-axis" />
      <span className="atlas-art-orb" />
      <span className="atlas-art-index">{String(index + 1).padStart(2, '0')}</span>
    </div>
  );
}

export interface WorkspaceAtlasProps {
  workspaces: WorkspaceDefinition[];
  flipped: Record<string, boolean>;
  onFlip: (id: WorkspaceId) => void;
  onEnter: (id: WorkspaceId) => void;
  onInspect: (id: WorkspaceId) => void;
}

/**
 * Data-driven atlas of workspace cards. Each card has a 3D flip face and two
 * separate controls for flip and inspect, so nothing nests interactive elements.
 */
export function WorkspaceAtlas({
  workspaces,
  flipped,
  onFlip,
  onEnter,
  onInspect,
}: WorkspaceAtlasProps) {
  const flipAndFocus = (
    event: ReactMouseEvent<HTMLButtonElement>,
    id: WorkspaceId,
    wasFlipped: boolean,
  ) => {
    const card = event.currentTarget.closest<HTMLElement>('.atlas-card');
    onFlip(id);
    // The hidden face is removed from the tab order. Move focus to the face
    // that becomes visible so a keyboard flip never leaves an invisible focus.
    window.requestAnimationFrame(() => {
      const selector = wasFlipped ? '.atlas-face-front' : '.atlas-face-back';
      card?.querySelector<HTMLButtonElement>(`${selector} button`)?.focus();
    });
  };

  return (
    <div className="atlas-grid">
      {workspaces.map((item, index) => {
        const isFlipped = Boolean(flipped[item.id]);
        const icon = WORKSPACE_ICONS[item.id];
        return (
          <article
            key={item.id}
            className={`atlas-card atlas-card--${index + 1} ${index < 3 ? 'atlas-card--tall' : ''} ${
              isFlipped ? 'is-flipped' : ''
            }`}
          >
            <div className="atlas-card-inner">
              <section
                className="atlas-face atlas-face-front"
                aria-hidden={isFlipped}
                aria-label={`${item.name} workspace`}
              >
                <div className="atlas-face-top">
                  <span className="atlas-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="atlas-code">{item.short}</span>
                </div>

                <AtlasArtwork workspaceId={item.id} index={index} />

                <div className="atlas-face-body">
                  <h3 className="atlas-title">{item.name}</h3>
                  <p className="atlas-tagline">{item.tagline}</p>
                </div>

                <div className="atlas-face-foot">
                  <span className="atlas-meta">
                    <span className="atlas-meta-icon">
                      <Icon name={icon} size={13} />
                    </span>
                    {item.capabilities.length} capabilities
                  </span>
                  <span className="atlas-controls">
                    <button
                      type="button"
                      className="atlas-icon-btn"
                      onClick={(event) => flipAndFocus(event, item.id, false)}
                      aria-label={`Flip ${item.name} card to see its description`}
                      aria-expanded={isFlipped}
                      tabIndex={isFlipped ? -1 : 0}
                      title="Flip card"
                    >
                      <Icon name="history" size={15} />
                    </button>
                    <button
                      type="button"
                      className="atlas-icon-btn"
                      onClick={() => onInspect(item.id)}
                      aria-label={`Inspect ${item.name} workspace`}
                      tabIndex={isFlipped ? -1 : 0}
                      title="Quick review"
                    >
                      <Icon name="external" size={15} />
                    </button>
                  </span>
                </div>
              </section>

              <section
                className="atlas-face atlas-face-back"
                aria-hidden={!isFlipped}
                aria-label={`${item.name} workspace details`}
              >
                <div className="atlas-face-top">
                  <span className="atlas-code">{item.short}</span>
                  <span className="atlas-flip-hint">DETAIL</span>
                </div>
                <h3 className="atlas-title atlas-title--back">{item.name}</h3>
                <p className="atlas-back-copy">{item.description}</p>
                <ul className="atlas-capabilities">
                  {item.capabilities.map((capability) => (
                    <li key={capability}>{capability}</li>
                  ))}
                </ul>
                <div className="atlas-face-foot atlas-face-foot--back">
                  <button
                    type="button"
                    className="hi-btn hi-btn--ghost hi-btn--small"
                    onClick={(event) => flipAndFocus(event, item.id, true)}
                    aria-label={`Flip ${item.name} card back to the front`}
                    aria-expanded={isFlipped}
                    tabIndex={isFlipped ? 0 : -1}
                  >
                    <Icon name="history" size={14} /> Front
                  </button>
                  <button
                    type="button"
                    className="hi-btn hi-btn--primary hi-btn--small"
                    onClick={() => onEnter(item.id)}
                    aria-label={`Enter ${item.name} workspace`}
                    tabIndex={isFlipped ? 0 : -1}
                  >
                    Enter workspace <Icon name="chevron-right" size={14} />
                  </button>
                </div>
              </section>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export interface WorkspaceInspectorProps {
  workspace: WorkspaceDefinition;
  fileCount: number | 'loading' | 'unavailable';
  onClose: () => void;
  onEnter: (id: WorkspaceId) => void;
  onNavigate: (direction: -1 | 1) => void;
}

/** Out-of-grid inspector modal with focus management and arrow-key traversal. */
export function WorkspaceInspector({
  workspace,
  fileCount,
  onClose,
  onEnter,
  onNavigate,
}: WorkspaceInspectorProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);

    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onNavigate(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onNavigate(-1);
      } else if (event.key === 'Tab') {
        const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (!nodes || nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
      previous?.focus?.();
    };
  }, [onClose, onNavigate]);

  return (
    <div
      className="hi-inspector-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        className="hi-inspector"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hi-inspector-title"
      >
        <div className="hi-inspector-head">
          <div>
            <div className="hi-kicker">
              <span>{workspace.short}</span> · {workspace.capabilities.length} capabilities
            </div>
            <h2 id="hi-inspector-title" className="hi-inspector-title">
              {workspace.name}
            </h2>
          </div>
          <button
            type="button"
            ref={closeRef}
            className="atlas-icon-btn"
            onClick={onClose}
            aria-label="Close workspace inspector"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <p className="hi-inspector-copy">{workspace.description}</p>

        <div className="hi-inspector-grid">
          <div>
            <h3 className="hi-inspector-label">Capabilities</h3>
            <ul className="hi-inspector-list">
              {workspace.capabilities.map((capability) => (
                <li key={capability}>
                  <Icon name="check" size={13} /> {capability}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="hi-inspector-label">Workspace facts</h3>
            <dl className="hi-inspector-facts">
              <div>
                <dt>Discipline code</dt>
                <dd>{workspace.short}</dd>
              </div>
              <div>
                <dt>Loaded files</dt>
                <dd>
                  {fileCount === 'loading'
                    ? 'Checking…'
                    : fileCount === 'unavailable'
                      ? 'Unavailable'
                      : fileCount}
                </dd>
              </div>
              <div>
                <dt>Reference projects</dt>
                <dd>{workspace.projects.length}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="hi-inspector-actions">
          <span className="hi-inspector-hint">
            <kbd>←</kbd> <kbd>→</kbd> browse · <kbd>Esc</kbd> close
          </span>
          <span className="hi-inspector-buttons">
            <button type="button" className="hi-btn hi-btn--ghost hi-btn--small" onClick={() => onNavigate(-1)}>
              <Icon name="chevron-right" size={14} className="hi-flip-x" /> Previous
            </button>
            <button type="button" className="hi-btn hi-btn--ghost hi-btn--small" onClick={() => onNavigate(1)}>
              Next <Icon name="chevron-right" size={14} />
            </button>
            <button
              type="button"
              className="hi-btn hi-btn--primary hi-btn--small"
              onClick={() => onEnter(workspace.id)}
            >
              Open workspace <Icon name="external" size={14} />
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
