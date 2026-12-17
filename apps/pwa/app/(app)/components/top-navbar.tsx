import { useGoBack, useLocation } from "@/lib/navigation";
import { Link } from "@/lib/navigation";
import {
  ArrowLeft,
  Plus,
  ReceiptText,
  Settings,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { appConfig } from "@/src/config";
import { useNavTitleConfig } from "../context/nav-title-context";
import { useNavStore } from "@/lib/stores/nav-store";
import { SignOutButton } from "./sign-out-button";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { quickTransition } from "@/lib/animations";

const navTitleVariants = {
  initial: { opacity: 0, y: -6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 6 },
};

export function TopNavbar() {
  const { pathname } = useLocation();
  const displayPathname = useNavStore((s) => s.displayPathname) || pathname;
  const goBack = useGoBack();
  const navPage = useNavTitleConfig();
  const isMePage = displayPathname === "/me";
  const isFriendsListPage =
    displayPathname === "/friends" || displayPathname === "/friends/";
  const isTabsListPage =
    displayPathname === "/tabs" || displayPathname === "/tabs/";
  const isTabPage =
    displayPathname.startsWith("/tabs/") &&
    !displayPathname.match(/^\/tabs\/?$/);
  const isTabsNewPage = displayPathname === "/tabs/new";
  const isMainTabPage =
    /^\/tabs\/[^/]+$/.test(displayPathname) && !isTabsNewPage;
  const mainTabId = isMainTabPage
    ? displayPathname.replace(/^\/tabs\//, "").split("/")[0]
    : null;

  return (
    <header className="app-top-nav top-nav-safe fixed left-0 right-0 top-0 z-40 border-b border-border bg-background">
      <div className="relative flex h-14 items-center justify-between px-4">
        {navPage ? (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="relative z-10 shrink-0"
              aria-label="Go back"
              onClick={() => goBack(navPage.backHref)}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-14">
              <div className="pointer-events-auto flex min-w-0 items-center justify-center gap-2 overflow-hidden">
                {navPage.icon ? (
                  <span className="shrink-0">{navPage.icon}</span>
                ) : isTabPage ? (
                  <ReceiptText className="h-5 w-5 shrink-0 text-tab-icon" />
                ) : null}
                {/* popLayout: swap titles without waiting for the exit to finish. */}
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.h1
                    key={navPage.title}
                    className="truncate text-lg font-semibold"
                    variants={navTitleVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={quickTransition}
                  >
                    {navPage.title}
                  </motion.h1>
                </AnimatePresence>
                {isTabPage &&
                  navPage.avatarUserIds &&
                  navPage.avatarUserIds.length > 0 && (
                    <div className="flex shrink-0 -space-x-2 items-center">
                      {navPage.avatarUserIds.slice(0, 2).map((userId) => (
                        <UserAvatar
                          key={userId}
                          userId={userId}
                          size="xs"
                          className="ring-2 ring-background"
                        />
                      ))}
                      {navPage.avatarUserIds.length > 3 && (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium ring-2 ring-background">
                          3+
                        </span>
                      )}
                    </div>
                  )}
              </div>
            </div>
            <div className="relative z-10 flex w-20 shrink-0 justify-end gap-1">
              {isMainTabPage && mainTabId && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Manage tab"
                  asChild
                >
                  <Link to={`/tabs/${mainTabId}/manage`}>
                    <Settings className="h-5 w-5" />
                  </Link>
                </Button>
              )}
              {isMePage && <SignOutButton />}
            </div>
          </>
        ) : (
          <>
            <Link to="/tabs" className="flex items-center gap-2">
              <img
                src={appConfig.icons.sm.src}
                alt="Tab It Logo"
                width={52}
                height={52}
              />
            </Link>
            {isMePage ? (
              <div className="relative z-10 flex shrink-0 justify-end">
                <SignOutButton />
              </div>
            ) : isFriendsListPage ? (
              <div className="relative z-10 flex shrink-0 justify-end">
                <Button
                  variant="default"
                  size="sm"
                  asChild
                  aria-label="Add friend"
                >
                  <Link to="/friends/addFriend">
                    <Plus className="h-5 w-5" />
                    <span>Friend</span>
                  </Link>
                </Button>
              </div>
            ) : isTabsListPage ? (
              <div className="relative z-10 flex shrink-0 justify-end">
                <Button variant="default" size="sm" asChild aria-label="New tab">
                  <Link to="/tabs/new">
                    <Plus className="h-5 w-5" />
                    <span>Tab</span>
                  </Link>
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </header>
  );
}
