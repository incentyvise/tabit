import { Suspense, useEffect, useRef } from "react";
import {
  createFileRoute,
  Outlet,
  useRouter,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import { QueryErrorCard } from "@/components/query-error";
import { safeInternalPath } from "@/lib/navigation";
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
import { BottomNavbar, hasBottomNav } from "@/app/(app)/components/bottom-navbar";
import { LoadingScreen } from "@/app/(app)/components/loading-screen";
import { ConnectionBar } from "@/app/(app)/components/connection-bar";
import { UnfinishedBar } from "@/app/(app)/components/unfinished-bar";
import { useSessionCheck } from "@/lib/session-check";
import { ensureCacheOwner, hasSignedInBefore } from "@/lib/session-cache";
import { readSignIn } from "@/lib/sign-in-progress";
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
  const { session, isPending, unreachable, retry } = useSessionCheck();
  const router = useRouter();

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
      // The app was closed while they were getting the code from their email.
      const signingIn = pathname === "/" ? readSignIn() : null;
      if (signingIn) {
        void router.navigate({
          href: safeInternalPath(signingIn.page, "/login"),
          replace: true,
        });
        return;
      }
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

  if (unreachable) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <QueryErrorCard title="We can’t reach Tab" onRetry={retry} />
      </div>
    );
  }

  if (isPending) {
    return <LoadingScreen />;
  }

  if (!session?.user) {
    return null;
  }

  return (
    <div className="app-shell mx-auto flex max-w-xl flex-col">
      {pathname !== "/onboarding" && <ConnectionBar state={connectionState} />}
      <UnfinishedBar userId={session.user.id} pathname={pathname} />
      <main className="flex min-h-0 flex-1 flex-col">
        <Outlet />
      </main>
      {hasBottomNav(pathname) && <BottomNavbar />}
    </div>
  );
}
