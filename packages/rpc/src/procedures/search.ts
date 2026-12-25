import { z } from "zod";
import { activity, searchDirectory } from "data";
import { authed } from "../auth-middleware.js";

const query = z.string().trim().min(1).max(200);

/** Search over everything the user can see (friends and tabs are searched in the app). */
export const searchProcedures = {
  /** Expenses, payments and merges in all tabs, newest first. */
  entries: authed
    .input(
      z.object({
        query,
        limit: z.number().int().min(1).max(50).default(20),
        offset: z.number().int().min(0).default(0),
      }),
    )
    .handler(async ({ context, input }) => {
      const result = await activity.getForUser(context.userId!, {
        limit: input.limit,
        offset: input.offset,
        search: input.query,
      });
      return Array.isArray(result) ? { items: result, total: result.length } : result;
    }),

  /** People in group tabs, and repeating expenses. */
  directory: authed
    .input(z.object({ query }))
    .handler(async ({ context, input }) => searchDirectory(context.userId!, input.query)),
};
