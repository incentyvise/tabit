import type { MouseEvent, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Link, useLocation } from "@/lib/navigation";
import { ActivityIcon, SearchIcon, TabsIcon } from "@/components/nav-icons";
import { UserAvatar } from "@/components/user-avatar";
import { authClient } from "@/lib/auth-client";
import { useNeedsPushResubscription } from "@/app/(app)/context/push-resubscription-context";
import { pendingFriendRequestsQuery, pendingTabInviteRequestsQuery } from "@/lib/queries";
import { ADD_EXPENSE_FROM } from "@/lib/expense-added";
import { useWhatsNew } from "@/lib/whats-new";
import { rememberedQuery } from "@/lib/global-search";
import { cn } from "@/lib/utils";

/** The bar belongs to these pages only; every other page has its own footer. */
export function hasBottomNav(pathname: string): boolean {
  return /^\/(tabs|activity|search|me)\/?$/.test(pathname);
}

export function BottomNavbar() {
  const { pathname } = useLocation();
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id;
  const { data: friendRequests } = useQuery(pendingFriendRequestsQuery());
  const { data: tabInvites } = useQuery(pendingTabInviteRequestsQuery());
  const waiting = (friendRequests?.length ?? 0) + (tabInvites?.length ?? 0);
  const needsPush = useNeedsPushResubscription();
  const { unseen } = useWhatsNew();

  function onSearch(e: MouseEvent) {
    if (!pathname.startsWith("/search")) {
      rememberedQuery.set("");
      return;
    }
    // Already there: back to the text.
    e.preventDefault();
    document.getElementById("global-search")?.focus();
  }

  const item = (href: string, label: string, icon: ReactNode, badge?: number | "fix" | "new") => (
    <Link
      to={href}
      onClick={href === "/search" ? onSearch : undefined}
      aria-current={pathname.startsWith(href) ? "page" : undefined}
      className="group relative grid h-[52px] min-w-0 flex-1 place-content-center justify-items-center gap-0.5 rounded-2xl text-[13px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-link aria-[current=page]:text-foreground"
    >
      {icon}
      {label}
      {badge && (
        <span
          className={cn(
            "absolute left-1/2 top-0 ml-1 rounded-full text-center text-xs font-semibold leading-[18px] text-white",
            badge === "new" ? "bg-sunny" : "bg-[#d43f3f]",
            typeof badge === "number" ? "h-[18px] min-w-[18px] px-1" : "top-1 size-2.5",
          )}
        >
          <span className="sr-only">
            {badge === "fix"
              ? "Needs attention"
              : badge === "new"
                ? "Something new"
                : "Waiting for a reply:"}{" "}
          </span>
          {typeof badge === "string" ? null : badge > 9 ? "9+" : badge}
        </span>
      )}
    </Link>
  );

  return (
    <nav className="app-bottom-nav flex shrink-0 items-center border-t border-border bg-background px-2.5 pb-[max(0.5rem,calc(var(--safe-bottom)-0.75rem))] pt-2">
      {item("/tabs", "Tabs", <TabsIcon />, unseen ? "new" : undefined)}
      {item("/activity", "Activity", <ActivityIcon />, waiting || undefined)}
      {/* Remembered so saving can go back to this page instead of stacking a copy. */}
      <Link
        to="/expense/new"
        aria-label="Add an expense"
        state={{ [ADD_EXPENSE_FROM]: pathname } as object}
        className="mx-1 grid h-[52px] w-[60px] shrink-0 place-items-center rounded-full bg-primary text-white transition-transform active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
      >
        <Plus size={26} strokeWidth={2.6} aria-hidden />
      </Link>
      {item("/search", "Search", <SearchIcon />)}
      {item(
        "/me",
        "You",
        <span className="grid size-[25px] place-items-center">
          {userId ? (
            <UserAvatar
              userId={userId}
              style={{ width: 20, height: 20 }}
              className="opacity-70 ring-dot ring-offset-[1.5px] ring-offset-background group-aria-[current=page]:opacity-100 group-aria-[current=page]:ring-2"
            />
          ) : (
            <span className="size-5 rounded-full bg-quiet" />
          )}
        </span>,
        needsPush ? "fix" : undefined,
      )}
    </nav>
  );
}
