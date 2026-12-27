import { Hono } from "hono";
import { expect, it } from "vitest";
import { MAX_RPC_BODY_BYTES, rpcBodyLimit } from "./rpc-body-limit.js";

const app = new Hono();
app.use("/api/rpc/*", rpcBodyLimit);
app.post("/api/rpc/x", async (c) => c.text(String((await c.req.arrayBuffer()).byteLength)));

const post = (body: BodyInit) =>
  app.request("/api/rpc/x", { method: "POST", body, duplex: "half" } as RequestInit);

it("lets normal requests through", async () => {
  expect(await (await post("hello")).text()).toBe("5");
});

it("stops reading a body that never says how long it is", async () => {
  let sent = 0;
  const endless = new ReadableStream({
    pull(controller) {
      sent += 1024 * 1024;
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
  });
  const response = await post(endless);
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({ json: { code: "PAYLOAD_TOO_LARGE", status: 413 } });
  expect(sent).toBeLessThan(MAX_RPC_BODY_BYTES * 2);
});
