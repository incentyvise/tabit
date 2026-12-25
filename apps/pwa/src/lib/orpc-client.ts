import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import type { AppRouter } from "rpc";

// The API serves the app, so oRPC is on the same origin (Vite proxies it in dev).
function getRpcUrl(): string {
  if (typeof window !== "undefined") {
    return `${window.location.origin}/api/rpc`;
  }
  return "http://localhost:3003/api/rpc";
}

const link = new RPCLink({
  url: getRpcUrl(),
  fetch: (request, init) =>
    globalThis.fetch(request, {
      ...init,
      credentials: "include",
    }),
});

export const orpcClient: RouterClient<AppRouter> = createORPCClient(link);
