import { z } from "zod";
import { paymentReminderRequestSchema } from "models";
import { MAX_POKES_PER_PUSH } from "shared";
import { friendService } from "services";
import { authed, base } from "../auth-middleware.js";
import { unwrap } from "../utils.js";

/** How many quick pokes this stands for. */
const pokeCount = z.number().int().min(1).max(MAX_POKES_PER_PUSH).default(1);

export const friendsProcedures = {
  getPendingRequests: authed.handler(async ({ context }) => {
    const result = await friendService.getPendingRequests(context.userId!);
    return { requests: unwrap(result).requests };
  }),

  sendRequest: authed
    .input(z.object({ username: z.string() }))
    .handler(async ({ context, input }) => {
      unwrap(await friendService.sendRequest(context.userId!, input.username));
      return {};
    }),

  acceptRequest: authed
    .input(z.object({ requestId: z.string() }))
    .handler(async ({ context, input }) => {
      const data = unwrap(
        await friendService.acceptRequest(input.requestId, context.userId!),
      );
      return { friendTabId: data.friendTabId };
    }),

  rejectRequest: authed
    .input(z.object({ requestId: z.string() }))
    .handler(async ({ context, input }) => {
      unwrap(await friendService.rejectRequest(input.requestId, context.userId!));
      return {};
    }),

  getToken: authed.handler(async ({ context }) => {
    const data = unwrap(await friendService.getInviteToken(context.userId!));
    return { token: data.token, url: data.url };
  }),

  resetToken: authed.handler(async ({ context }) => {
    const data = unwrap(await friendService.resetInviteToken(context.userId!));
    return { token: data.token, url: data.url };
  }),

  previewToken: base
    .input(z.object({ token: z.string() }))
    .handler(async ({ input }) => {
      return unwrap(await friendService.previewToken(input.token.trim()));
    }),

  addByToken: authed
    .input(z.object({ token: z.string() }))
    .handler(async ({ context, input }) => {
      const data = unwrap(
        await friendService.addByToken(context.userId!, input.token),
      );
      return {
        friendTabId: data.friendTabId,
        alreadyFriends: data.alreadyFriends,
      };
    }),

  search: authed
    .input(
      z.object({
        q: z.string(),
        includeFriends: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const users = unwrap(
        await friendService.searchUsers(
          context.userId!,
          input.q,
          input.includeFriends ?? false,
        ),
      );
      return { users };
    }),

  list: authed.handler(async ({ context }) => {
    const data = unwrap(await friendService.getFriends(context.userId!));
    return { friends: data.friends };
  }),

  poke: authed
    .input(
      z.object({
        friendTabId: z.string(),
        count: pokeCount,
      }),
    )
    .handler(async ({ context, input }) => {
      unwrap(await friendService.poke(context.userId!, input.friendTabId, input.count));
      return {};
    }),

  getPerson: authed
    .input(z.object({ userId: z.string().min(1) }))
    .handler(async ({ context, input }) => {
      return { person: unwrap(await friendService.getPerson(context.userId!, input.userId)) };
    }),

  pokePerson: authed
    .input(z.object({ userId: z.string().min(1), count: pokeCount }))
    .handler(async ({ context, input }) => {
      unwrap(await friendService.pokePerson(context.userId!, input.userId, input.count));
      return {};
    }),

  sendPaymentReminder: authed
    .input(paymentReminderRequestSchema)
    .handler(async ({ context, input }) => {
      unwrap(
        await friendService.sendPaymentReminder(
          context.userId!,
          input.friendTabId,
          input.tone,
          input.groupTabId,
        ),
      );
      return {};
    }),
};
