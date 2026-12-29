import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { CAPABILITY_STATUS_LABELS } from '../lib/capabilityRegistry';
import {
  MODULE_SURFACE_LABELS,
  moduleCapabilities,
  moduleCapabilityStatus,
  WORKSPACE_MODULES,
  type ModuleSurface,
  type ProfessionalWorkspaceId,
  type WorkspaceModule,
} from '../lib/workspaceModules';
import type { WorkspaceId } from '../lib/types';

/**
 * Per-workspace module selection, persisted so a workspace reopens where the
 * user left it. The selection is interface state only; every module still
 * renders from the real backend contract.
 */
export function useWorkspaceModule(
  workspace: ProfessionalWorkspaceId,
  fallback?: string,
): [string, (id: string) => void] {
  const modules = WORKSPACE_MODULES[workspace];
  const first = fallback || modules[0]?.id || '';
  const [active, setActive] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(`hi.module.${workspace}.v1`);
      if (stored && modules.some((module) => module.id === stored)) return stored;
    } catch {
      /* storage unavailable */
    }
    return first;
  });

  const select = useCallback(
    (id: string) => {
      if (!modules.some((module) => module.id === id)) return;
      setActive(id);
      try {
        localStorage.setItem(`hi.module.${workspace}.v1`, id);
      } catch {
        /* storage unavailable */
      }
    },
    [modules, workspace],
  );

  return [active, select];
}

export function moduleSurface(module: WorkspaceModule): ModuleSurface {
  return module.surface;
}

const SURFACE_DOT: Record<ModuleSurface, string> = {
  available: 'ok',
  partial: 'part',
  none: 'none',
};

interface WorkspaceModuleBarProps {
  workspace: ProfessionalWorkspaceId;
  modules: WorkspaceModule[];
  active: string;
  onSelect: (id: string) => void;
  /** Workspace-specific context shown at the right of the bar. */
  meta?: ReactNode;
}

/**
 * Professional module bar: the discipline navigator shared by all six
 * workspaces. It also carries the honest surface state of each module so the
 * interface never presents a planned area as working.
 */
export function WorkspaceModuleBar({ workspace, modules, active, onSelect, meta }: WorkspaceModuleBarProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });

  const updateOverflow = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setOverflow({
      left: el.scrollLeft > 2,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    });
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    updateOverflow();
    el.addEventListener('scroll', updateOverflow, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateOverflow) : null;
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', updateOverflow);
      observer?.disconnect();
    };
  }, [updateOverflow]);

  useEffect(() => {
    const selected = listRef.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    updateOverflow();
  }, [active, updateOverflow]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index = modules.findIndex((module) => module.id === active);
    if (index < 0) return;
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % modules.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + modules.length) % modules.length;
    else if (event.key === 'Home') next = 0;
    else next = modules.length - 1;
    const target = modules[next];
    onSelect(target.id);
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[next]?.focus();
  };

  const scrollTabs = (direction: number) => {
    listRef.current?.scrollBy({ left: direction * 180, behavior: 'smooth' });
  };

  return (
    <div className="module-bar" data-workspace={workspace}>
      {overflow.left && (
        <button
          type="button"
          className="module-scroll-btn"
          aria-label="Scroll module tabs left"
          title="More modules to the left"
          onClick={() => scrollTabs(-1)}
        >
          <Icon name="chevron-left" size={14} />
        </button>
      )}
      <div className="module-tabs" role="tablist" aria-label="Workspace modules" onKeyDown={onKeyDown} ref={listRef}>
        {modules.map((module) => {
          const selected = module.id === active;
          const capability = moduleCapabilityStatus(module);
          return (
            <button
              key={module.id}
              type="button"
              role="tab"
              id={`module-tab-${workspace}-${module.id}`}
              aria-selected={selected}
              aria-controls={`module-panel-${workspace}-${module.id}`}
              tabIndex={selected ? 0 : -1}
              className={`module-tab ${selected ? 'active' : ''} surface-${module.surface}`}
              onClick={() => onSelect(module.id)}
              title={`${module.summary} — ${MODULE_SURFACE_LABELS[module.surface]} · capability status: ${
                capability === 'unknown' ? 'unknown' : CAPABILITY_STATUS_LABELS[capability]
              }`}
            >
              <Icon name={module.icon} size={15} />
              <span className="module-tab-label">{module.label}</span>
              <span className={`module-dot ${SURFACE_DOT[module.surface]}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      {overflow.right && (
        <button
          type="button"
          className="module-scroll-btn"
          aria-label="Scroll module tabs right"
          title="More modules to the right"
          onClick={() => scrollTabs(1)}
        >
          <Icon name="chevron-right" size={14} />
        </button>
      )}
      <div className="module-bar-meta">
        {meta}
        <span className="module-legend" aria-hidden="true">
          <span className="module-dot ok" /> Available
          <span className="module-dot part" /> Partial
          <span className="module-dot none" /> Not built
        </span>
      </div>
    </div>
  );
}

interface ModulePlaceholderProps {
  module: WorkspaceModule;
  /** Owning workspace, used to link the panel to its module tab. */
  workspace: string;
  /** Extra honest context, such as which sprint delivers the engine. */
  note?: ReactNode;
}

/**
 * Honest state for a module whose interface does not exist yet. It lists the
 * capability records and evidence from the generated manifest instead of
 * drawing fake controls or records.
 */
export function ModulePlaceholder({ module, workspace, note }: ModulePlaceholderProps) {
  const capabilities = moduleCapabilities(module);
  const panelId = `module-panel-${workspace}-${module.id}`;
  return (
    <div
      className="module-placeholder"
      id={panelId}
      role="tabpanel"
      aria-labelledby={`${panelId}-title`}
    >
      <div className="module-placeholder-head">
        <span className="module-placeholder-icon" aria-hidden="true">
          <Icon name={module.icon} size={26} />
        </span>
        <div>
          <div className="eyebrow">Not available in this build</div>
          <h2 id={`${panelId}-title`}>{module.label}</h2>
          <p>{module.summary}</p>
        </div>
        <span className={`module-status-badge surface-${module.surface}`}>
          {MODULE_SURFACE_LABELS[module.surface]}
        </span>
      </div>

      <div className="module-placeholder-grid">
        <section>
          <h3>Capability record</h3>
          <p className="muted small-text">
            The interface follows the recorded capability inventory. A module appears here once the
            HI-owned engine behind it is built and verified.
          </p>
          <table className="module-capability-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Capability</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {capabilities.length === 0 && (
                <tr>
                  <td colSpan={3} className="muted">No capability is recorded for this module yet.</td>
                </tr>
              )}
              {capabilities.map((capability) => (
                <tr key={capability.id}>
                  <td><code>{capability.id}</code></td>
                  <td>{capability.title}</td>
                  <td><span className={`capability-chip status-${capability.status}`}>{CAPABILITY_STATUS_LABELS[capability.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section>
          <h3>What the manifest records</h3>
          {capabilities.length === 0 && <p className="muted">Nothing recorded.</p>}
          <dl className="meta-list inline compact">
            {capabilities.slice(0, 4).map((capability) => (
              <div key={capability.id}>
                <dt>{capability.id}</dt>
                <dd>{capability.evidence}</dd>
              </div>
            ))}
          </dl>
          <div className="module-placeholder-note">
            <Icon name="lock" size={14} />
            <span>
              No editing controls, sample records or success states are shown for this area until the
              capability is implemented. Files already stored in this workspace stay accessible from the
              file explorer.
            </span>
          </div>
          {note}
        </section>
      </div>
    </div>
  );
}

/** Status summary for a workspace, derived from the generated manifest. */
export function workspaceStatusSummary(workspace: ProfessionalWorkspaceId): {
  total: number;
  available: number;
  capability: string;
} {
  const modules = WORKSPACE_MODULES[workspace];
  const statuses = modules
    .map(moduleCapabilityStatus)
    .filter((status): status is keyof typeof CAPABILITY_STATUS_LABELS => status !== 'unknown');
  const rank: (keyof typeof CAPABILITY_STATUS_LABELS)[] = ['implemented', 'partial', 'planned', 'unavailable'];
  const strongest = statuses.sort((a, b) => rank.indexOf(a) - rank.indexOf(b))[0];
  return {
    total: modules.length,
    available: modules.filter((module) => module.surface !== 'none').length,
    capability: strongest ? CAPABILITY_STATUS_LABELS[strongest] : 'Not recorded',
  };
}

/** Returns the module record for an id, or the first module as a fallback. */
export function resolveModule(workspace: ProfessionalWorkspaceId, id: string): WorkspaceModule {
  const modules = WORKSPACE_MODULES[workspace];
  return modules.find((module) => module.id === id) || modules[0];
}

export type WorkspaceModuleSelection = [string, (id: string) => void];

/** Keeps module selection in sync when a file outside the active module is opened. */
export function useModuleDefault(active: string, wanted: string | null, select: (id: string) => void) {
  useEffect(() => {
    if (wanted && wanted !== active) select(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
}

export type ModuleWorkspace = WorkspaceId;
