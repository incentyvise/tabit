import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/app-frame";
import { LoginPage } from "@/app/login/page";

export const Route = createFileRoute("/login")({
  component: () => (
    <AppFrame>
      <LoginPage />
    </AppFrame>
  ),
});
