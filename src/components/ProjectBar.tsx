import React from 'react';
import { useProject } from '../context/ProjectContext';
import { useJobs } from '../context/JobsContext';
import { useWorkMode, WORK_MODE_LABELS } from '../context/useWorkMode';
import { WORK_MODES, type WorkMode } from '../core/hwp';
import { useAiWorkspace } from '../context/AiWorkspaceContext';

/**
 * Project strip shown across the shell: create/open a real HI project folder,
 * see where it lives, and see recovery warnings reported on open.
 */
export const ProjectBar: React.FC<{ onOpenSettings: () => void; onOpenJobs: () => void }> = ({
  onOpenSettings,
  onOpenJobs,
}) => {
  const project = useProject();
  const jobs = useJobs();
  const workMode = useWorkMode();
  const { setPanelOpen, setPanelTab } = useAiWorkspace();
  const runningJobs = jobs.jobs.filter((job) => job.status === 'running').length;
  const session = project.session;
  const issues = session ? session.recovery.filter((report) => report.issue !== 'ok') : [];

  return (
    <div className="shrink-0 h-9 px-3 flex items-center gap-2 text-[11px] border-b border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f8fafd] dark:bg-[#070b14]">
      {session ? (
        <>
          <span className="font-bold uppercase tracking-[0.1em] truncate max-w-[220px]">
            {session.manifest.name}
          </span>
          <span className="opacity-50 truncate hidden md:inline max-w-[360px]" title={project.root ?? ''}>
            {project.root}
          </span>
          {issues.length > 0 && (
            <span
              className="px-1.5 py-0.5 border border-amber-500 text-amber-600 dark:text-amber-400"
              title={issues
                .map((report) => `${report.documentId}: ${report.issue}`)
                .join('\n')}
            >
              Recovered {issues.length}
            </span>
          )}
          <button
            type="button"
            onClick={project.closeProject}
            className="ml-auto px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]"
          >
            Close project
          </button>
        </>
      ) : (
        <>
          <span className="opacity-60">No project open</span>
          <button
            type="button"
            disabled={project.busy}
            onClick={() => void project.createProject()}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] disabled:opacity-40"
          >
            New project
          </button>
          <button
            type="button"
            disabled={project.busy}
            onClick={() => void project.openProject()}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] disabled:opacity-40"
          >
            Open project
          </button>
          {!project.canUseDesktopProject && (
            <span className="opacity-50">Preview mode: projects are stored in this browser</span>
          )}
        </>
      )}
      {project.error && <span className="text-red-500 truncate">{project.error}</span>}

      <label className="ml-auto flex items-center gap-1">
        <span className="opacity-50 uppercase tracking-[0.08em]">Mode</span>
        <select
          value={workMode.mode}
          onChange={(event) => workMode.setMode(event.target.value as WorkMode)}
          title={
            workMode.overridden
              ? 'Session override — resets to your saved default on restart'
              : 'Saved default from Settings (human can change it)'
          }
          aria-label="Work mode"
          className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
        >
          {WORK_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {WORK_MODE_LABELS[mode]}
            </option>
          ))}
        </select>
      </label>
      {session && (
        <button
          type="button"
          onClick={() => workMode.setPaused(!workMode.paused)}
          title="A pause takes effect at the next command boundary: no AI or automation writes while paused. You can still edit."
          className={
            workMode.paused
              ? 'px-2 py-1 border border-amber-500 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
              : 'px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]'
          }
        >
          {workMode.paused ? 'Resume AI' : 'Pause AI'}
        </button>
      )}
      {workMode.paused && (
        <span className="px-1.5 py-0.5 border border-amber-500 text-amber-600 dark:text-amber-400 uppercase tracking-[0.08em]">
          AI paused
        </span>
      )}
      {session && (
        <button
          type="button"
          onClick={() => {
            setPanelOpen(true);
            setPanelTab('audit');
          }}
          title="Open the project audit trail"
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]"
        >
          Audit
        </button>
      )}
      {runningJobs > 0 && (
        <button
          type="button"
          onClick={onOpenJobs}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]"
        >
          Jobs ({runningJobs})
        </button>
      )}
      <button
        type="button"
        onClick={onOpenSettings}
        className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]"
      >
        Settings
      </button>
    </div>
  );
};
