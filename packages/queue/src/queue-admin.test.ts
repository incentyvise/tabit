import { expect, it } from "vitest";
import { describeJob } from "./queue-admin.js";

const job = {
  id: "7",
  data: { userId: "u1", traceContext: { traceparent: "00-abc" }, payload: { type: "poke", tabId: "t1" } },
  opts: { attempts: 3 },
  attemptsMade: 1,
  failedReason: "",
  stacktrace: ["first", "latest"],
  timestamp: 1000,
  finishedOn: undefined,
  delay: 500,
} as unknown as Parameters<typeof describeJob>[0];

it("describes who and what a job is about, without the trace context", () => {
  expect(describeJob(job)).toEqual({
    id: "7",
    userId: "u1",
    tabId: "t1",
    type: "poke",
    attemptsMade: 1,
    maxAttempts: 3,
    failedReason: null,
    stack: "latest",
    createdAt: 1000,
    finishedAt: null,
    runsAt: 1500,
    data: { userId: "u1", payload: { type: "poke", tabId: "t1" } },
  });
});

it("copes with a job that has no data", () => {
  expect(describeJob({ ...job, data: undefined, opts: {}, stacktrace: [], delay: 0 } as unknown as typeof job)).toMatchObject({
    userId: null,
    type: null,
    maxAttempts: 1,
    runsAt: null,
    data: {},
  });
});
