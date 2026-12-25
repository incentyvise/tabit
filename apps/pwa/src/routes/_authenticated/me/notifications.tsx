import { createFileRoute } from "@tanstack/react-router";
import { NotificationsPage } from "@/app/(app)/me/notifications/page";

export const Route = createFileRoute("/_authenticated/me/notifications")({
  component: NotificationsPage,
});
