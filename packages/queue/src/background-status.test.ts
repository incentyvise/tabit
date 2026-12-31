import { afterEach, describe, expect, it } from "vitest";
import {
  getBackgroundMode,
  getBackgroundStatus,
  runBackgroundJob,
  setBackgroundJobRunner,
  setBackgroundStatusProvider,
} from "./background-status.js";

const original = process.env.BACKGROUND_JOBS;

afterEach(() => {
  if (original === undefined) delete process.env.BACKGROUND_JOBS;
  else process.env.BACKGROUND_JOBS = original;
  setBackgroundStatusProvider(null);
  setBackgroundJobRunner(null);
});

describe("getBackgroundMode", () => {
  it("runs everything by default", () => {
    delete process.env.BACKGROUND_JOBS;
    expect(getBackgroundMode()).toBe("all");
    process.env.BACKGROUND_JOBS = "all";
    expect(getBackgroundMode()).toBe("all");
  });

  it("reads queues and the off spellings", () => {
    process.env.BACKGROUND_JOBS = " Queues ";
    expect(getBackgroundMode()).toBe("queues");
    for (const v of ["off", "0", "false", "no"]) {
      process.env.BACKGROUND_JOBS = v;
      expect(getBackgroundMode()).toBe("off");
    }
  });
});

describe("getBackgroundStatus", () => {
  it("is not ok before the api starts the jobs, unless they are off", () => {
    delete process.env.BACKGROUND_JOBS;
    expect(getBackgroundStatus()).toMatchObject({ mode: "all", ok: false, workers: [], jobs: [] });
    process.env.BACKGROUND_JOBS = "off";
    expect(getBackgroundStatus()).toMatchObject({ mode: "off", ok: true });
  });

  it("returns the registered provider's status", () => {
    setBackgroundStatusProvider(() => ({ mode: "queues", ok: true, workers: [{ name: "n", running: true }], jobs: [] }));
    expect(getBackgroundStatus().workers).toEqual([{ name: "n", running: true }]);
  });
});

describe("runBackgroundJob", () => {
  it("says so when this process runs no scheduled jobs", async () => {
    expect(await runBackgroundJob("fx-warm")).toBe("unavailable");
  });

  it("passes on the result, and the failure", async () => {
    setBackgroundJobRunner(async (name) => {
      if (name === "broken") throw new Error("no rates");
      return "busy";
    });
    expect(await runBackgroundJob("fx-warm")).toBe("busy");
    await expect(runBackgroundJob("broken")).rejects.toThrow("no rates");
  });
});
