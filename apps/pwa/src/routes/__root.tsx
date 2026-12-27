import { useEffect } from "react";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Providers } from "../providers";
import { Toaster } from "@/components/ui/sonner";
import { LeaveForNotificationDialog } from "@/components/leave-for-notification-dialog";
import { useAppViewport } from "@/lib/use-app-viewport";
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
  useEffect(
    () => onAppUpdated(() => toast.success("App updated to the latest version")),
    [],
  );

  return (
    <Providers>
      <div className="h-full overflow-hidden bg-background font-sans text-foreground">
        <Outlet />
      </div>
      <LeaveForNotificationDialog />
      <Toaster />
    </Providers>
  );
}
