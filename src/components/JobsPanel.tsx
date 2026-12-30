import React from 'react';
import { useJobs } from '../context/JobsContext';

interface JobsPanelProps {
  open: boolean;
  onClose: () => void;
}

const STATUS_CLASS: Record<string, string> = {
  running: 'text-[#1d4ed8] dark:text-[#38bdf8]',
  succeeded: 'text-emerald-600 dark:text-emerald-400',
  failed: 'text-red-500',
  cancelled: 'opacity-60',
  queued: 'opacity-60',
};

/** Jobs drawer: long-running work with progress and cancel. */
export const JobsPanel: React.FC<JobsPanelProps> = ({ open, onClose }) => {
  const jobs = useJobs();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label="Jobs"
    >
      <div className="w-full max-w-md h-full overflow-auto bg-[#f8fafd] dark:bg-[#0b1324] border-l border-[#c9d5e6] dark:border-[#1b2a47] p-4 text-xs text-[#081224] dark:text-[#edf2fa]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold uppercase tracking-[0.12em]">Jobs</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={jobs.clearFinished}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              Clear finished
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              Close
            </button>
          </div>
        </div>

        {jobs.jobs.length === 0 && <p className="opacity-60">No jobs yet.</p>}

        <div className="space-y-2">
          {jobs.jobs.map((job) => (
            <div key={job.id} className="p-2.5 border border-[#c9d5e6] dark:border-[#1b2a47] space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="font-bold">{job.title}</span>
                <span className={`ml-auto uppercase tracking-[0.08em] ${STATUS_CLASS[job.status] ?? ''}`}>
                  {job.status}
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#e6edf7] dark:bg-[#10192c] overflow-hidden">
                <div
                  className="h-full bg-[#1d4ed8] dark:bg-[#38bdf8] transition-all"
                  style={{ width: `${Math.round(job.progress * 100)}%` }}
                />
              </div>
              {job.message && <div className="opacity-70">{job.message}</div>}
              {job.error && <div className="text-red-500">{job.error}</div>}
              {job.status === 'running' && (
                <button
                  type="button"
                  onClick={() => jobs.cancel(job.id)}
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
                >
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
