import { useCallback, useEffect, useState } from 'react';
import { JobCenter, type JobContext, type JobRecord, type StartJobOptions } from '../core/jobs';

/** One job center per app session. */
const center = new JobCenter();

export interface JobsHandle {
  jobs: JobRecord[];
  start(title: string, body: (context: JobContext) => Promise<void>, options?: StartJobOptions): JobRecord;
  cancel(id: string): void;
  clearFinished(): void;
}

export function useJobs(): JobsHandle {
  const [, setTick] = useState(0);

  useEffect(() => center.subscribe(() => setTick((value) => value + 1)), []);

  const start = useCallback(
    (title: string, body: (context: JobContext) => Promise<void>, options?: StartJobOptions) =>
      center.start(title, body, options),
    [],
  );

  const cancel = useCallback((id: string) => {
    center.cancel(id);
  }, []);

  const clearFinished = useCallback(() => center.clearFinished(), []);

  return { jobs: center.list(), start, cancel, clearFinished };
}
