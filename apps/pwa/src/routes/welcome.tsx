import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/app-frame";
import { WelcomePage } from "@/app/welcome/page";

export const Route = createFileRoute("/welcome")({
  component: () => (
    <AppFrame>
      <WelcomePage />
    </AppFrame>
  ),
});
