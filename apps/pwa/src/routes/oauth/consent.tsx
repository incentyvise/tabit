import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/app-frame";
import { OAuthConsentPage } from "@/app/oauth/consent/page";

export const Route = createFileRoute("/oauth/consent")({
  component: () => (
    <AppFrame>
      <OAuthConsentPage />
    </AppFrame>
  ),
});
