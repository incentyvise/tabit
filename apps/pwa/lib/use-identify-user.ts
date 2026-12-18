import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { identifyUser } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { getPlatform } from "@/lib/platform";
import { friendsQuery, preferencesQuery, tabsQuery } from "@/lib/queries";

/** Identifies the signed-in user in analytics and keeps their traits current. */
export function useIdentifyUser(): void {
  const { data: session } = authClient.useSession();
  // Only what other screens have already loaded: analytics never fetches.
  const { data: tabs } = useQuery({ ...tabsQuery(), enabled: false });
  const { data: friends } = useQuery({ ...friendsQuery(), enabled: false });
  const { data: preferences } = useQuery({ ...preferencesQuery(), enabled: false });

  const user = session?.user as
    | (NonNullable<typeof session>["user"] & { defaultCurrency?: string | null })
    | undefined;
  // An admin impersonating someone must not be counted as that person.
  const impersonating = !!(
    session?.session as { impersonatedBy?: string | null } | undefined
  )?.impersonatedBy;

  useEffect(() => {
    if (!user || impersonating) return;
    identifyUser(user.email, {
      // Rybbit shows username, or else name, with the email below it.
      username: user.username || undefined,
      name: user.name || undefined,
      email: user.email,
      signed_up_at: new Date(user.createdAt).toISOString().slice(0, 10),
      default_currency: user.defaultCurrency || undefined,
      timezone: preferences?.timezone || undefined,
      onboarding_intent: preferences?.onboarding?.intent,
      add_expense_mode: preferences?.addExpensePreference || undefined,
      group_tabs: tabs?.length,
      friends: friends?.length,
      // Only ever set, so opening the website later doesn't undo it.
      uses_installed_app: getPlatform().standalone || undefined,
    });
  }, [user, impersonating, tabs, friends, preferences]);
}
