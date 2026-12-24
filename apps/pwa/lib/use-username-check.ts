import { useEffect, useState } from "react";
import { usernameSchema } from "models";
import { api } from "@/lib/api-client";

export type UsernameState = "idle" | "checking" | "available" | "taken";

/** Whether a username is free, checked while typing. `own` is never "taken". */
export function useUsernameCheck(username: string, own?: string | null): UsernameState {
  const value = username.trim().toLowerCase();
  const worthChecking =
    value !== (own ?? "").toLowerCase() && usernameSchema.safeParse(value).success;
  /** The answer and the name it belongs to; an older one doesn't count. */
  const [answer, setAnswer] = useState<{ value: string; available: boolean | null } | null>(null);

  useEffect(() => {
    if (!worthChecking) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { available } = await api.username.check(value);
      if (!cancelled) setAnswer({ value, available });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, worthChecking]);

  if (!worthChecking) return "idle";
  if (answer?.value !== value) return "checking";
  // null: couldn't check. Saving reports a clash.
  if (answer.available === null) return "idle";
  return answer.available ? "available" : "taken";
}
