import { ORPCError } from "@orpc/server";
import { consumeRateLimit } from "queue";

function envLimit(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/**
 * Every AI call is paid for by the project, so each person gets a share.
 * Call before doing any work. Allows the call when Redis is down.
 */
export async function requireAiAllowance(userId: string): Promise<void> {
  const minute = await consumeRateLimit(
    `ai:min:${userId}`,
    envLimit("AI_RATE_LIMIT_PER_MIN", 10),
    60,
  );
  if (!minute.allowed) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: `That's a lot of expenses at once. Try again in ${minute.retryAfterSec} seconds, or add it in Manual.`,
    });
  }
  const day = await consumeRateLimit(
    `ai:day:${userId}`,
    envLimit("AI_RATE_LIMIT_PER_DAY", 100),
    24 * 60 * 60,
  );
  if (!day.allowed) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "You've reached today's limit for AI entry. You can still add expenses in Manual.",
    });
  }
}
