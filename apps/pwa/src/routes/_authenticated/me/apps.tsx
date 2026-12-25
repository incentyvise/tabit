import { createFileRoute } from "@tanstack/react-router";
import { ConnectedAppsPage } from "@/app/(app)/me/apps/page";

export const Route = createFileRoute("/_authenticated/me/apps")({
  component: ConnectedAppsPage,
});
