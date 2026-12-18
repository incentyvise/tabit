import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import {
  createFileRoute,
  Outlet,
  useRouter,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import { authClient } from "@/lib/auth-client";
import { needsProfileSetup } from "@/lib/profile";
import { useIdentifyUser } from "@/lib/use-identify-user";
import { useNotifications } from "@/lib/use-notifications";
import { useAppBadge } from "@/lib/use-app-badge";
import { usePeriodicSync } from "@/lib/use-periodic-sync";
import {
  PushResubscriptionProvider,
  useSetPushResubscriptionRequired,
} from "@/app/(app)/context/push-resubscription-context";
import { syncPush } from "@/lib/push";
import { TopNavbar } from "@/app/(app)/components/top-navbar";
import { BottomNavbar } from "@/app/(app)/components/bottom-navbar";
import { LoadingScreen } from "@/app/(app)/components/loading-screen";
import { OfflineBanner } from "@/app/(app)/components/offline-banner";
import type { ConnectionState } from "@/src/lib/realtime-manager";
import { useNavStore } from "@/lib/stores/nav-store";
import { ensureCacheOwner, hasSignedInBefore } from "@/lib/session-cache";
import { requestPersistentStorage } from "@/src/lib/sw-update";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return (
    <PushResubscriptionProvider>
      <Suspense fallback={<LoadingScreen />}>
        <AuthenticatedLayoutContent />
      </Suspense>
    </PushResubscriptionProvider>
  );
}

function AuthenticatedLayoutContent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useSearch({ strict: false }) as Record<string, string | undefined>;
  const { data: session, isPending } = authClient.useSession();
  const setDisplayPathname = useNavStore((s) => s.setDisplayPathname);
  const router = useRouter();

  useLayoutEffect(() => {
    setDisplayPathname(pathname);
  }, [pathname, setDisplayPathname]);

  const userId = session?.user?.id;
  const setNeedsResubscription = useSetPushResubscriptionRequired();
  useEffect(() => {
    if (!userId) return;
    void ensureCacheOwner(userId);
    void requestPersistentStorage();
    syncPush().then(
      () => setNeedsResubscription?.(false),
      (err: unknown) => console.error("Could not sync push subscription:", err),
    );
  }, [userId, setNeedsResubscription]);

  useIdentifyUser();
  const connectionState = useNotifications(!!session?.user);
  useAppBadge(!!session?.user);
  usePeriodicSync(!!session?.user);

  // This layout stays mounted while the redirect loads and sees the new path;
  // redirecting again would wrap /login in its own callbackURL.
  const signedOutRedirect = useRef(false);

  useEffect(() => {
    if (isPending) return;
    if (session?.user) signedOutRedirect.current = false;
    if (!session?.user) {
      if (signedOutRedirect.current) return;
      signedOutRedirect.current = true;
      // Opened the app itself, and never signed in here: introduce it first.
      if (pathname === "/" && !hasSignedInBefore()) {
        void router.navigate({
          href: `/welcome${window.location.search}`,
          replace: true,
        });
        return;
      }
      const searchStr = new URLSearchParams(
        Object.entries(search).filter(
          (entry): entry is [string, string] => entry[1] != null,
        ),
      ).toString();
      const returnTo = pathname + (searchStr ? `?${searchStr}` : "");
      const loginUrl = returnTo
        ? `/login?callbackURL=${encodeURIComponent(returnTo)}`
        : "/login";
      // Client-side redirect: keeps the in-memory cache and avoids a reload.
      void router.navigate({ href: loginUrl, replace: true });
      return;
    }
    if (needsProfileSetup(session.user) && pathname !== "/onboarding") {
      const searchStr = new URLSearchParams(
        Object.entries(search).filter(
          (entry): entry is [string, string] => entry[1] != null,
        ),
      ).toString();
      const returnTo = pathname + (searchStr ? `?${searchStr}` : "");
      void router.navigate({
        href: `/onboarding?returnTo=${encodeURIComponent(returnTo)}`,
        replace: true,
      });
    }
  }, [session, isPending, pathname, search, router]);

  if (isPending) {
    return <LoadingScreen />;
  }

  if (!session?.user) {
    return null;
  }

  const isOnboarding = pathname === "/onboarding";

  return (
    <AuthenticatedShell
      isOnboarding={isOnboarding}
      connectionState={connectionState}
    />
  );
}

function AuthenticatedShell({
  isOnboarding,
  connectionState,
}: {
  isOnboarding: boolean;
  connectionState: ConnectionState;
}) {
  return (
    <div className="app-shell fixed inset-0 flex flex-col">
      {!isOnboarding && <TopNavbar />}
      {!isOnboarding && <OfflineBanner />}
      <main
        data-scroll-restoration-id="app-main"
        className={
          isOnboarding
            ? "app-scroll-hide min-h-0 flex-1 overflow-y-auto overscroll-y-none"
            : "app-main app-scroll-hide min-h-0 flex-1 overflow-y-auto overscroll-y-none"
        }
      >
        <Outlet />
      </main>
      {!isOnboarding && <BottomNavbar connectionState={connectionState} />}
    </div>
  );
}
