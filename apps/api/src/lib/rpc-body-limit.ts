import { ORPCError } from "@orpc/server";
import { bodyLimit } from "hono/body-limit";

/** Room for importing a very long CSV, the biggest thing the app sends. */
export const MAX_RPC_BODY_BYTES = 10 * 1024 * 1024;

/** Refuses a huge body before it is read into memory, with an error the app can show. */
export const rpcBodyLimit = bodyLimit({
  maxSize: MAX_RPC_BODY_BYTES,
  onError: (c) => {
    const error = new ORPCError("PAYLOAD_TOO_LARGE", { message: "This is too much to send at once" });
    return c.json({ json: error.toJSON() }, 413);
  },
});
