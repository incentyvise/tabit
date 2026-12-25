import { afterEach, describe, expect, it } from "vitest";
import { getBackgroundMode, getBackgroundStatus, setBackgroundStatusProvider } from "./background-status.js";

const original = process.env.BACKGROUND_JOBS;

afterEach(() => {
  if (original === undefined) delete process.env.BACKGROUND_JOBS;
  else process.env.BACKGROUND_JOBS = original;
  setBackgroundStatusProvider(null);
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
