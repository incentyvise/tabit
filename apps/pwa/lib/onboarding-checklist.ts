import type { OnboardingIntent } from "models";
import type { DeviceStep } from "@/lib/device-setup";

type TabSummary = {
  id: string;
  memberUserIds?: string[];
  expenseCount?: number;
};

export type ChecklistItem = {
  id: "profile" | "tab" | "invite" | "expense" | DeviceStep;
  label: string;
  done: boolean;
  href: string;
};

/** Progress comes from what the account actually contains, so it's right on every device. */
export function buildChecklist({
  userId,
  tabs,
  friends,
  deviceSteps,
  intent,
}: {
  userId: string;
  tabs: TabSummary[];
  friends: TabSummary[];
  deviceSteps: DeviceStep[];
  intent?: OnboardingIntent;
}): ChecklistItem[] {
  const firstTab = tabs[0];
  const all = [...tabs, ...friends];
  const importing = intent === "splitwise" && firstTab;

  const items: ChecklistItem[] = [
    { id: "profile", label: "Create your profile", done: true, href: "/me/profile" },
    {
      id: "tab",
      label: "Start a tab or add a friend",
      done: all.length > 0,
      href: intent === "friend" ? "/friends/addFriend" : "/tabs/new",
    },
    {
      id: "invite",
      label: "Get someone else in",
      done:
        friends.length > 0 ||
        tabs.some((t) => t.memberUserIds?.some((id) => id !== userId)),
      href: firstTab ? `/tabs/${firstTab.id}/invite` : "/friends/addFriend",
    },
    {
      id: "expense",
      label: importing
        ? "Import your Splitwise expenses"
        : "Add your first expense",
      done: all.some((t) => (t.expenseCount ?? 0) > 0),
      href: importing
        ? `/tabs/${firstTab.id}/import`
        : all.length === 1
          ? `/expense/new?tabId=${all[0]!.id}`
          : "/expense/new",
    },
  ];
  if (deviceSteps.includes("install")) {
    items.push({
      id: "install",
      label: "Install Tab on this device",
      done: false,
      href: "/onboarding?step=install&returnTo=/tabs",
    });
  }
  if (deviceSteps.includes("notifications")) {
    items.push({
      id: "notifications",
      label: "Turn on notifications",
      done: false,
      href: "/onboarding?step=notifications&returnTo=/tabs",
    });
  }
  return items;
}
