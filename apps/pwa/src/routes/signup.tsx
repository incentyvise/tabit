import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/app-frame";
import { SignupPage } from "@/app/signup/page";

export const Route = createFileRoute("/signup")({
  component: () => (
    <AppFrame>
      <SignupPage />
    </AppFrame>
  ),
});
