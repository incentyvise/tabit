/**
 * Health of the background jobs (queue consumers, crons, webhook sweep) that
 * run inside the api process. The api registers a provider when it starts
 * them; `/health` and the admin System page read it.
 */

export type BackgroundMode = "all" | "queues" | "off";

export type BackgroundWorkerStatus = { name: string; running: boolean };

export type BackgroundJobStatus = {
  name: string;
  schedule: string;
  lastRunAt: number | null;
  lastOkAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
};

export type BackgroundStatus = {
  mode: BackgroundMode;
  /** False when a consumer has stopped or a job's latest run failed. */
  ok: boolean;
  workers: BackgroundWorkerStatus[];
  jobs: BackgroundJobStatus[];
};

let provider: (() => BackgroundStatus) | null = null;

export function setBackgroundStatusProvider(fn: (() => BackgroundStatus) | null): void {
  provider = fn;
}

/** Reads `BACKGROUND_JOBS`: unset or `all` runs everything, `queues` skips the crons and sweep, `off` (or `0`/`false`) runs nothing. */
export function getBackgroundMode(): BackgroundMode {
  const raw = (process.env.BACKGROUND_JOBS ?? "").trim().toLowerCase();
  if (raw === "off" || raw === "0" || raw === "false" || raw === "no") return "off";
  if (raw === "queues") return "queues";
  return "all";
}

export function getBackgroundStatus(): BackgroundStatus {
  return provider?.() ?? { mode: getBackgroundMode(), ok: getBackgroundMode() === "off", workers: [], jobs: [] };
}
