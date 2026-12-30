/**
 * HI jobs center (M1/M2).
 *
 * Long-running work runs as a tracked job with progress, a cancellation signal
 * and a final state. Nothing here touches the network or the filesystem; the
 * job body decides what it does.
 */

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface JobRecord {
  id: string;
  title: string;
  status: JobStatus;
  /** 0..1 */
  progress: number;
  message: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface JobContext {
  signal: AbortSignal;
  report(progress: number, message?: string): void;
}

export interface StartJobOptions {
  /** If true (default), a cancel request aborts the signal the job body sees. */
  abortOnCancel?: boolean;
}

export class JobCancelledError extends Error {
  constructor() {
    super('Job cancelled');
    this.name = 'JobCancelledError';
  }
}

export class JobCenter {
  private readonly jobs = new Map<string, JobRecord>();
  private readonly controllers = new Map<string, AbortController>();
  private readonly listeners = new Set<() => void>();
  private counter = 0;
  private readonly now: () => string;

  constructor(options: { now?: () => string } = {}) {
    this.now = options.now ?? (() => new Date().toISOString());
  }

  /** Start a job and return its record immediately; the body runs detached. */
  start(
    title: string,
    body: (context: JobContext) => Promise<void>,
    options: StartJobOptions = {},
  ): JobRecord {
    this.counter += 1;
    const id = `job-${this.counter}`;
    const record: JobRecord = {
      id,
      title,
      status: 'running',
      progress: 0,
      message: null,
      error: null,
      createdAt: this.now(),
      finishedAt: null,
    };
    this.jobs.set(id, record);

    const controller = new AbortController();
    if (options.abortOnCancel !== false) this.controllers.set(id, controller);

    const context: JobContext = {
      signal: controller.signal,
      report: (progress, message) => {
        const current = this.jobs.get(id);
        if (!current || current.status !== 'running') return;
        this.jobs.set(id, {
          ...current,
          progress: Math.max(0, Math.min(1, progress)),
          message: message ?? current.message,
        });
        this.emit();
      },
    };

    this.emit();

    void body(context)
      .then(() => {
        this.finish(id, 'succeeded', 1);
      })
      .catch((error: unknown) => {
        const current = this.jobs.get(id);
        if (controller.signal.aborted || current?.status === 'cancelled') {
          this.finish(id, 'cancelled', current?.progress ?? 0);
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        const latest = this.jobs.get(id);
        if (latest) {
          this.jobs.set(id, { ...latest, status: 'failed', error: message, finishedAt: this.now() });
          this.emit();
        }
      });

    return { ...record };
  }

  cancel(id: string): boolean {
    const record = this.jobs.get(id);
    if (!record || record.status !== 'running') return false;
    this.jobs.set(id, { ...record, status: 'cancelled', finishedAt: this.now() });
    this.controllers.get(id)?.abort();
    this.controllers.delete(id);
    this.emit();
    return true;
  }

  get(id: string): JobRecord | undefined {
    const record = this.jobs.get(id);
    return record ? { ...record } : undefined;
  }

  list(): JobRecord[] {
    return [...this.jobs.values()].map((record) => ({ ...record }));
  }

  clearFinished(): void {
    for (const [id, record] of this.jobs) {
      if (record.status !== 'running') this.jobs.delete(id);
    }
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private finish(id: string, status: JobStatus, progress: number): void {
    const record = this.jobs.get(id);
    if (!record || record.status !== 'running') return;
    this.jobs.set(id, { ...record, status, progress, finishedAt: this.now() });
    this.controllers.delete(id);
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
