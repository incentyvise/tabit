import { Link, useLocation } from "@/lib/navigation";
import { useQuery } from "@tanstack/react-query";
import { Users, Activity, User, ReceiptText } from "lucide-react";
import { useUpdateBanner } from "@/app/(app)/context/update-banner-context";
import { useNeedsPushResubscription } from "@/app/(app)/context/push-resubscription-context";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { AddExpenseButton } from "@/app/(app)/components/add-expense-button";
import type { ConnectionState } from "@/src/lib/realtime-manager";
import { pendingFriendRequestsQuery, pendingTabInviteRequestsQuery } from "@/lib/queries";
import { useKeyboardOpen } from "@/lib/use-keyboard-open";

type BottomNavbarProps = {
  connectionState: ConnectionState;
};

const tabs = [
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/tabs", label: "Tabs", icon: ReceiptText },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/me", label: "Me", icon: User },
] as const;

export function BottomNavbar({ connectionState }: BottomNavbarProps) {
  const { pathname } = useLocation();
  const { data: session } = authClient.useSession();
  const { data: friendRequestsData } = useQuery(pendingFriendRequestsQuery());
  const { data: tabInvitesData } = useQuery(pendingTabInviteRequestsQuery());
  const friendInviteCount = friendRequestsData?.length ?? 0;
  const tabInviteCount = tabInvitesData?.length ?? 0;
  const needsPushResubscription = useNeedsPushResubscription();
  const { needRefresh } = useUpdateBanner();
  const keyboardOpen = useKeyboardOpen();

  const isReconnecting = connectionState === "reconnecting";

  const navbarContent = (
    <div
      className={`frosted-glass grid grid-cols-5 h-14 w-full max-w-sm items-center justify-evenly overflow-visible rounded-full bg-background/70 px-1 py-2 shadow-lg ${!isReconnecting ? "ring-1 ring-border-subtle" : ""}`}
    >
      {tabs.slice(0, 2).map(({ href, label, icon: Icon }) => {
        const isActive =
          pathname === href || pathname.startsWith(`${href}/`);
        const showBadge =
          (href === "/friends" && friendInviteCount > 0) ||
          (href === "/tabs" && tabInviteCount > 0) ||
          (href === "/activity" && needRefresh) ||
          (href === "/me" && needsPushResubscription);
        const badgeCount =
          href === "/friends"
            ? friendInviteCount
            : href === "/tabs"
              ? tabInviteCount
              : 0;
        const isMeTab = href === "/me";
        const isUpdateBadge = href === "/activity" && needRefresh;
        const showAvatar = isMeTab && session?.user?.id;

        return (
          <Button
            key={href}
            variant="ghost"
            size="sm"
            className={`flex w-full h-full flex-col gap-1 px-4 py-1 text-xs font-normal hover:bg-transparent ${
              isActive ? "text-foreground font-medium" : "text-muted-foreground"
            }`}
            asChild
          >
            <Link to={href}>
              <span className="relative inline-block">
                {showAvatar ? (
                  <UserAvatar
                    userId={session.user.id}
                    size="sm"
                    className="h-8 w-8"
                  />
                ) : (
                  <Icon className="h-5 w-5" />
                )}
                {showBadge && (
                  <span
                    className={`absolute -right-2 -top-2 flex items-center justify-center rounded-full bg-destructive text-[10px] font-medium text-foreground ${
                      (href === "/me" && needsPushResubscription) ||
                      isUpdateBadge
                        ? "h-2 w-2 min-w-2"
                        : "h-4 min-w-4 px-1"
                    }`}
                  >
                    {(href === "/me" && needsPushResubscription) ||
                    isUpdateBadge
                      ? null
                      : badgeCount > 9
                        ? "9+"
                        : badgeCount}
                  </span>
                )}
              </span>
              {!isMeTab && label}
            </Link>
          </Button>
        );
      })}
      <AddExpenseButton />
      {tabs.slice(2).map(({ href, label, icon: Icon }) => {
        const isActive =
          pathname === href || pathname.startsWith(`${href}/`);
        const showBadge =
          (href === "/friends" && friendInviteCount > 0) ||
          (href === "/tabs" && tabInviteCount > 0) ||
          (href === "/activity" && needRefresh) ||
          (href === "/me" && needsPushResubscription);
        const badgeCount =
          href === "/friends"
            ? friendInviteCount
            : href === "/tabs"
              ? tabInviteCount
              : 0;
        const isMeTab = href === "/me";
        const isUpdateBadge = href === "/activity" && needRefresh;
        const showAvatar = isMeTab && session?.user?.id;

        return (
          <Button
            key={href}
            variant="ghost"
            size="sm"
            className={`flex w-full h-full flex-col gap-1 px-4 py-1 text-xs font-normal hover:bg-transparent ${
              isActive ? "text-foreground font-medium" : "text-muted-foreground"
            }`}
            asChild
          >
            <Link to={href}>
              <span className="relative inline-block">
                {showAvatar ? (
                  <UserAvatar
                    userId={session.user.id}
                    size="sm"
                    className="h-8 w-8"
                  />
                ) : (
                  <Icon className="h-5 w-5" />
                )}
                {showBadge && (
                  <span
                    className={`absolute -right-2 -top-2 flex items-center justify-center rounded-full bg-destructive text-[10px] font-medium text-foreground ${
                      (href === "/me" && needsPushResubscription) ||
                      isUpdateBadge
                        ? "h-2 w-2 min-w-2"
                        : "h-4 min-w-4 px-1"
                    }`}
                  >
                    {(href === "/me" && needsPushResubscription) ||
                    isUpdateBadge
                      ? null
                      : badgeCount > 9
                        ? "9+"
                        : badgeCount}
                  </span>
                )}
              </span>
              {!isMeTab && label}
            </Link>
          </Button>
        );
      })}
    </div>
  );

  const wrapperClass = isReconnecting
    ? "navbar-ring-reconnecting w-full max-w-sm overflow-visible rounded-full"
    : "w-full max-w-sm overflow-visible rounded-full";

  return (
    // The keyboard pushes the bar up over the field being typed in.
    <nav
      className={`app-bottom-nav bottom-nav-safe fixed bottom-4 left-0 right-0 z-40 justify-center overflow-visible px-4 pt-2 ${keyboardOpen ? "hidden" : "flex"}`}
    >
      <div className={wrapperClass}>{navbarContent}</div>
    </nav>
  );
}
