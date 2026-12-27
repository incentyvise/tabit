import { ORPCError } from "@orpc/server";
import { consumeRateLimit } from "queue";
import { z } from "zod";
import { pictureService, userService } from "services";
import { authed } from "../auth-middleware.js";
import { unwrap } from "../utils.js";

/** Every change writes up to 500 KB. */
const PICTURES_PER_HOUR = 30;

const profileUpdateSchema = z.object({
  name: z.string().nullable().optional(),
  defaultCurrency: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
});

export const profileProcedures = {
  update: authed.input(profileUpdateSchema).handler(async ({ context, input }) => {
    const updates: {
      name?: string | null;
      defaultCurrency?: string | null;
      timezone?: string | null;
    } = {};
    if ("name" in input) {
      updates.name =
        input.name === null || input.name === undefined
          ? null
          : input.name.trim() || null;
    }
    if ("defaultCurrency" in input) {
      updates.defaultCurrency =
        input.defaultCurrency === null || input.defaultCurrency === undefined
          ? null
          : input.defaultCurrency.trim() || null;
    }
    if ("timezone" in input) {
      updates.timezone =
        input.timezone === null || input.timezone === undefined
          ? null
          : input.timezone.trim() || null;
    }
    unwrap(await userService.updateProfile(context.userId!, updates));
    return {};
  }),

  /** Picture ids of the people asked for who have one, by user id. */
  pictures: authed
    .input(z.object({ userIds: z.array(z.string()).max(200) }))
    .handler(async ({ input }) => ({ pictures: await pictureService.getIds(input.userIds) })),

  setPicture: authed
    .input(z.object({ picture: z.instanceof(Blob) }))
    .handler(async ({ context, input }) => {
      const limit = await consumeRateLimit(`picture:${context.userId}`, PICTURES_PER_HOUR, 3600);
      if (!limit.allowed) {
        const minutes = Math.max(1, Math.ceil(limit.retryAfterSec / 60));
        throw new ORPCError("TOO_MANY_REQUESTS", {
          message: `You’ve changed your picture a lot. Try again in ${minutes} min.`,
        });
      }
      return { pictureId: unwrap(await pictureService.set(context.userId!, input.picture)) };
    }),

  removePicture: authed.handler(async ({ context }) => {
    unwrap(await pictureService.remove(context.userId!));
    return {};
  }),
};
