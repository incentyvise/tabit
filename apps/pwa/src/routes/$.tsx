import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/app-frame";
import { NotFoundPage } from "@/app/not-found";

export const Route = createFileRoute("/$")({
  component: () => (
    <AppFrame>
      <NotFoundPage />
    </AppFrame>
  ),
});
