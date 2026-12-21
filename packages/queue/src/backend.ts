import { createPostgresBackend, withBackend } from "bullmq";
import type { WorkerOptions, QueueOptions, PostgresConnectionOptions, Processor } from "bullmq";

/** Queue and Worker classes bound to BullMQ's PostgreSQL backend. */
const classes = withBackend(createPostgresBackend);

export function pgQueue<D>(name: string, opts: QueueOptions<PostgresConnectionOptions>) {
  return new classes.Queue<D>(name, opts);
}

export function pgWorker<D>(name: string, processor: Processor<D>, opts: WorkerOptions<PostgresConnectionOptions>) {
  return new classes.Worker<D>(name, processor, opts);
}

export type PgQueue<D> = ReturnType<typeof pgQueue<D>>;
export type PgWorker<D> = ReturnType<typeof pgWorker<D>>;
