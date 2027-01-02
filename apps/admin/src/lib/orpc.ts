import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { InferRouterOutputs, RouterClient } from "@orpc/server";
import { createRouterUtils } from "@orpc/tanstack-query";
import type { AppRouter } from "rpc";

const link = new RPCLink({
  url: `${window.location.origin}/api/rpc`,
  fetch: (request, init) => globalThis.fetch(request, { ...init, credentials: "include" }),
});

const client: RouterClient<AppRouter> = createORPCClient(link);

/** Admin procedures only; the rest of the app router is irrelevant here. */
export const adminRpc = client.admin;
export const orpc = createRouterUtils(client).admin;

/** What each admin procedure returns. */
export type AdminData = InferRouterOutputs<AppRouter>["admin"];
export type Rows<T extends { items: unknown[] }> = T["items"][number];
