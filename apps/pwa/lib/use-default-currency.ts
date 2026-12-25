import { authClient } from "@/lib/auth-client";

/** The currency the user picked for new tabs. */
export function useDefaultCurrency(): string {
  const { data: session } = authClient.useSession();
  const user = session?.user as { defaultCurrency?: string | null } | undefined;
  return user?.defaultCurrency ?? "USD";
}
