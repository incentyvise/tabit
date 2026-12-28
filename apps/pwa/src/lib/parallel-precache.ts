import { PrecacheController } from "workbox-precaching";

/**
 * Files downloaded at once. Workbox does one at a time, so a build of small files
 * took minutes: right after a deploy Cloudflare has none of them, and each waits
 * about a second for the server. Bounded, because Chrome fails requests when
 * hundreds start together (GoogleChrome/workbox#2528).
 */
const DOWNLOADS_AT_ONCE = 8;

/** Workbox's precache, downloading several files at once. */
export class ParallelPrecacheController extends PrecacheController {
  constructor(options?: ConstructorParameters<typeof PrecacheController>[0]) {
    super(options);
    // Workbox binds its own `install` to the instance, which would hide this one.
    this.install = (event) => {
      // Workbox's own pass then finds every file already cached.
      const done = this.download(event).then(() =>
        PrecacheController.prototype.install.call(this, event),
      );
      event.waitUntil(done);
      return done;
    };
  }

  private async download(event: ExtendableEvent): Promise<void> {
    const queue = [...this.getURLsToCacheKeys()];
    const downloadNext = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [url, cacheKey] = next;
        const request = new Request(url, {
          integrity: this.getIntegrityForCacheKey(cacheKey),
          // As Workbox does: a file without a hash in its name has a revision in
          // its cache key, and the HTTP cache may still hold the old version.
          cache: cacheKey === url ? "default" : "reload",
          credentials: "same-origin",
          // The screen being loaded or used goes first.
          priority: "low",
        });
        try {
          await Promise.all(
            this.strategy.handleAll({ params: { cacheKey }, request, event }),
          );
        } catch (err) {
          // The install has failed: don't start the rest.
          queue.length = 0;
          throw err;
        }
      }
    };
    // Lets running downloads finish even when one has failed: the browser may stop
    // this worker as soon as the install fails, and what is cached by then doesn't
    // have to be downloaded again.
    const results = await Promise.allSettled(
      Array.from({ length: DOWNLOADS_AT_ONCE }, downloadNext),
    );
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }
}
