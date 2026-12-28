import type { WorkboxPlugin } from "workbox-core";

/**
 * Aborts an install's downloads once none of them has received anything for `ms`.
 *
 * A request that never ends (iOS suspends the app mid-download) would keep the
 * worker installing forever, and no newer build can start until it's done. Failing
 * instead lets the next check try again; files already downloaded are kept.
 *
 * Measured over all downloads together and not per file: they share the connection,
 * so on a slow one a file can wait long for its turn while the others arrive.
 */
export function stallTimeout(ms: number): WorkboxPlugin {
  const running = new Set<{ controller: AbortController; signal: AbortSignal }>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const progressed = () => {
    clearTimeout(timer);
    timer = running.size === 0 ? undefined : setTimeout(abortAll, ms);
  };
  const abortAll = () => {
    for (const { controller } of running) controller.abort();
    running.clear();
  };

  return {
    requestWillFetch: async ({ request, event, state }) => {
      if (event?.type !== "install" || !state) return request;
      const controller = new AbortController();
      const limited = new Request(request, { signal: controller.signal });
      // WebKit forgets a request's signal when nothing refers to it, and then the
      // abort does nothing: keep it here (AbortSignal.timeout() isn't kept either).
      state.download = { controller, signal: limited.signal };
      running.add(state.download);
      progressed();
      return limited;
    },
    fetchDidSucceed: async ({ response, state }) => {
      if (state?.download) {
        // Reads a copy, so the response that gets cached is the browser's own.
        void readAll(response.clone(), progressed).then(() => {
          running.delete(state.download);
          progressed();
        });
      }
      return response;
    },
    fetchDidFail: async ({ state }) => {
      if (!state?.download) return;
      running.delete(state.download);
      progressed();
    },
  };
}

async function readAll(response: Response, onChunk: () => void): Promise<void> {
  try {
    const reader = response.body?.getReader();
    while (reader && !(await reader.read()).done) onChunk();
  } catch {
    // Aborted or lost: caching the response fails too, and reports it.
  }
}
