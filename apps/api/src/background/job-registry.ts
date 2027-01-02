import type { BackgroundJobStatus } from "queue";

/** The scheduled jobs and how their last run went, for `/health` and the admin System page. */
export function createJobRegistry() {
  const jobs = new Map<string, { status: BackgroundJobStatus; work: () => Promise<boolean> }>();

  return {
    /** `work` resolves to false when another process holds the job's lock. */
    register(name: string, schedule: string, work: () => Promise<boolean>): void {
      jobs.set(name, {
        status: { name, schedule, lastRunAt: null, lastOkAt: null, lastError: null, lastErrorAt: null },
        work,
      });
    },

    has: (name: string): boolean => jobs.has(name),

    statuses: (): BackgroundJobStatus[] => [...jobs.values()].map((j) => ({ ...j.status })),

    /**
     * Runs a job and records the outcome. A skipped run changes nothing: it says
     * nothing about whether the job works. Rethrows so callers still log or alert.
     */
    async run(name: string): Promise<boolean> {
      const job = jobs.get(name);
      if (!job) throw new Error(`Unknown job: ${name}`);
      const { status, work } = job;
      const startedAt = Date.now();
      try {
        const ran = await work();
        if (ran) {
          status.lastRunAt = startedAt;
          status.lastOkAt = Date.now();
          status.lastError = null;
        }
        return ran;
      } catch (e) {
        status.lastRunAt = startedAt;
        status.lastError = String(e);
        status.lastErrorAt = Date.now();
        throw e;
      }
    },
  };
}
