import { createPostgresBackend, withBackend } from "bullmq";
import type { WorkerOptions, QueueOptions, PostgresConnectionOptions, Processor } from "bullmq";
import { log } from "otel";

/** Queue and Worker classes bound to BullMQ's PostgreSQL backend. */
const classes = withBackend(createPostgresBackend);

// Queues and workers are EventEmitters. An "error" with no listener is thrown
// as an uncaught exception, which would take the whole api process down over
// a dropped Postgres connection. BullMQ reconnects on its own; just log it.

export function pgQueue<D>(name: string, opts: QueueOptions<PostgresConnectionOptions>) {
  const queue = new classes.Queue<D>(name, opts);
  queue.on("error", (err: Error) => {
    log("error", "Queue error", { queue: name, error: err.message });
  });
  return queue;
}

/**
 * Created with `autorun: false`: call `waitUntilReady()` and then `run()`.
 * BullMQ 6.9 caches a failed first connect, and a worker that autoruns on it
 * retries with no delay until the process runs out of memory. Start workers
 * through a supervisor that only calls `run()` once the connection is ready
 * and builds a fresh worker otherwise (apps/api/src/background).
 */
export function pgWorker<D>(name: string, processor: Processor<D>, opts: WorkerOptions<PostgresConnectionOptions>) {
  const worker = new classes.Worker<D>(name, processor, { ...opts, autorun: false });
  worker.on("error", (err: Error) => {
    log("error", "Queue worker error", { queue: name, error: err.message });
  });
  return worker;
}

export type PgQueue<D> = ReturnType<typeof pgQueue<D>>;
export type PgWorker<D> = ReturnType<typeof pgWorker<D>>;
