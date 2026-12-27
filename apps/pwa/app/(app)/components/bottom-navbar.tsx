import type { MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Plus, ReceiptText, Search, User, type LucideIcon } from "lucide-react";
import { Link, useLocation } from "@/lib/navigation";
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

  const item = (href: string, label: string, Icon: LucideIcon, badge?: number | "fix" | "new") => (
    <Link
      to={href}
      onClick={href === "/search" ? onSearch : undefined}
      aria-current={pathname.startsWith(href) ? "page" : undefined}
      className="relative grid h-[52px] min-w-0 flex-1 place-content-center justify-items-center gap-0.5 rounded-2xl text-[13px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-link aria-[current=page]:text-foreground"
    >
      <Icon size={23} aria-hidden />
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
      {item("/tabs", "Tabs", ReceiptText, unseen ? "new" : undefined)}
      {item("/activity", "Activity", Activity, waiting || undefined)}
      {/* Remembered so saving can go back to this page instead of stacking a copy. */}
      <Link
        to="/expense/new"
        aria-label="Add an expense"
        state={{ [ADD_EXPENSE_FROM]: pathname } as object}
        className="mx-1 grid h-[52px] w-[60px] shrink-0 place-items-center rounded-full bg-primary text-white transition-transform active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
      >
        <Plus size={26} aria-hidden />
      </Link>
      {item("/search", "Search", Search)}
      {item("/me", "You", User, needsPush ? "fix" : undefined)}
    </nav>
  );
}
