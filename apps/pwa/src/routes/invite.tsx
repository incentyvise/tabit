import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/app-frame";
import { InvitePage } from "@/app/invite/page";

export const Route = createFileRoute("/invite")({
  component: () => (
    <AppFrame>
      <InvitePage />
    </AppFrame>
  ),
});
