import { useEffect, useState } from "react";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Providers } from "../providers";
import { Toaster } from "@/components/ui/sonner";
import { LeaveForNotificationDialog } from "@/components/leave-for-notification-dialog";
import { useAppViewport } from "@/lib/use-app-viewport";
import { useWhatsNew } from "@/lib/whats-new";
import { registerOfflineSyncListeners } from "@/lib/offline-sync";
import { onAppUpdated } from "../lib/updated-notice";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
});

function RootComponent() {
  useAppViewport();
  useEffect(() => registerOfflineSyncListeners(), []);
  const [updated, setUpdated] = useState(false);
  useEffect(() => onAppUpdated(() => setUpdated(true)), []);

  return (
    <Providers>
      <div className="h-full overflow-hidden bg-background font-sans text-foreground">
        <Outlet />
      </div>
      <LeaveForNotificationDialog />
      {updated && <UpdatedToast onDone={() => setUpdated(false)} />}
      <Toaster />
    </Providers>
  );
}

/** Says the app was updated, unless a card on the Tabs page is about to say what's new. */
function UpdatedToast({ onDone }: { onDone: () => void }) {
  const { loaded, unseen } = useWhatsNew();
  useEffect(() => {
    if (!loaded) return;
    if (!unseen) toast.success("App updated to the latest version");
    onDone();
  }, [loaded, unseen, onDone]);
  return null;
}
