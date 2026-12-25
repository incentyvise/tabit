import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { hasSignedInBefore } from "@/lib/session-cache";

/** Failures in a row before saying so: a server restart is over sooner. */
const TELL_AFTER = 3;
const MAX_WAIT_MS = 15_000;

/**
 * The server didn't say whether they're signed in: it was down, or there was
 * no connection. Only an answer without a user, or a 401, means signed out.
 */
export function isSessionUnknown(error: unknown): boolean {
  if (!error) return false;
  return (error as { status?: number }).status !== 401;
}

export function sessionRetryDelay(failures: number): number {
  return Math.min(1000 * 2 ** Math.max(0, failures - 1), MAX_WAIT_MS);
}

/**
 * The session, asking again for as long as the server can't be reached. Someone
 * who has used Tab here before isn't sent to log in because of a bad connection.
 */
export function useSessionCheck() {
  const { data: session, isPending, error, refetch } = authClient.useSession();
  const [failures, setFailures] = useState(0);

  const unknown =
    !isPending && !session?.user && isSessionUnknown(error) && hasSignedInBefore();

  // Each failed attempt has its own error object, so this counts every one.
  useEffect(() => {
    if (unknown) setFailures((n) => n + 1);
    else if (!isPending) setFailures(0);
  }, [unknown, isPending, error]);

  useEffect(() => {
    if (!unknown || failures === 0) return;
    const timer = window.setTimeout(() => void refetch(), sessionRetryDelay(failures));
    return () => window.clearTimeout(timer);
  }, [unknown, failures, refetch]);

  return {
    session,
    /** Not known yet whether they're signed in. */
    isPending: isPending || unknown,
    unreachable: !session?.user && failures >= TELL_AFTER,
    retry: () => void refetch(),
  };
}
