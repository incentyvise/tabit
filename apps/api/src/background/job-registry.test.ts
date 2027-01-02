import { expect, it, vi } from "vitest";
import { createJobRegistry } from "./job-registry.js";

it("keeps the last error when a run is skipped, and clears it when one works", async () => {
  const work = vi.fn<() => Promise<boolean>>();
  const jobs = createJobRegistry();
  jobs.register("fx-warm", "daily", work);

  work.mockRejectedValueOnce(new Error("offline"));
  await expect(jobs.run("fx-warm")).rejects.toThrow("offline");
  const failed = jobs.statuses();
  expect(failed[0]).toMatchObject({ lastError: "Error: offline", lastOkAt: null });

  work.mockResolvedValueOnce(false);
  expect(await jobs.run("fx-warm")).toBe(false);
  expect(jobs.statuses()).toEqual(failed);

  work.mockResolvedValueOnce(true);
  expect(await jobs.run("fx-warm")).toBe(true);
  expect(jobs.statuses()[0]).toMatchObject({ lastError: null, lastOkAt: expect.any(Number) });
});
