import { createFileRoute } from "@tanstack/react-router";
import { WhatsNewPage } from "@/app/(app)/me/whats-new/page";

export const Route = createFileRoute("/_authenticated/me/whats-new")({
  component: WhatsNewPage,
});
