import { useQuery } from "@tanstack/react-query";
import { Activity, House, Plus, User, type LucideIcon } from "lucide-react";
import { Link, useLocation } from "@/lib/navigation";
import { useNeedsPushResubscription } from "@/app/(app)/context/push-resubscription-context";
import { pendingFriendRequestsQuery, pendingTabInviteRequestsQuery } from "@/lib/queries";
import { ADD_EXPENSE_FROM } from "@/lib/expense-added";
import { cn } from "@/lib/utils";

/** The bar belongs to these pages only; every other page has its own footer. */
export function hasBottomNav(pathname: string): boolean {
  return /^\/(tabs|activity|me)\/?$/.test(pathname);
}

export function BottomNavbar() {
  const { pathname } = useLocation();
  const { data: friendRequests } = useQuery(pendingFriendRequestsQuery());
  const { data: tabInvites } = useQuery(pendingTabInviteRequestsQuery());
  const waiting = (friendRequests?.length ?? 0) + (tabInvites?.length ?? 0);
  const needsPush = useNeedsPushResubscription();

  const item = (href: string, label: string, Icon: LucideIcon, badge?: number | true) => (
    <Link
      to={href}
      aria-current={pathname.startsWith(href) ? "page" : undefined}
      className="relative grid h-[52px] w-[72px] place-content-center justify-items-center gap-0.5 rounded-2xl text-[13px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-link aria-[current=page]:text-foreground"
    >
      <Icon size={23} aria-hidden />
      {label}
      {badge && (
        <span
          className={cn(
            "absolute right-3.5 top-0 rounded-full bg-[#d43f3f] text-center text-xs font-semibold leading-[18px] text-white",
            badge === true ? "right-[22px] top-1 size-2.5" : "h-[18px] min-w-[18px] px-1",
          )}
        >
          <span className="sr-only">
            {badge === true ? "Needs attention" : "Waiting for a reply:"}{" "}
          </span>
          {badge === true ? null : badge > 9 ? "9+" : badge}
        </span>
      )}
    </Link>
  );

  return (
    <nav className="app-bottom-nav flex shrink-0 items-center gap-1 border-t border-border bg-background px-4 pb-[max(0.5rem,calc(var(--safe-bottom)-0.75rem))] pt-2">
      {item("/tabs", "Home", House, waiting || undefined)}
      {item("/activity", "Activity", Activity)}
      {item("/me", "You", User, needsPush || undefined)}
      {/* Remembered so saving can go back to this page instead of stacking a copy. */}
      <Link
        to="/expense/new"
        state={{ [ADD_EXPENSE_FROM]: pathname } as object}
        className="ml-auto flex h-[50px] items-center gap-1.5 rounded-full bg-primary pl-[18px] pr-6 text-[17px] font-semibold text-white transition-transform active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
      >
        <Plus size={20} aria-hidden />
        Add
      </Link>
    </nav>
  );
}
